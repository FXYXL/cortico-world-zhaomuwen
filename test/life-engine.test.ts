import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { create, defaults } from '../src/index.ts';
import { appendJournal } from '../src/store.ts';
import { TOOL_SPECS } from '../src/tools.ts';
import { buildContextText } from '../src/context.ts';
import { getChineseCalendarDay } from '../src/life/chinese-calendar.ts';
import { getStatutoryYearDays } from '../src/life/statutory-holidays.ts';
import { readWeatherHistory, recordWeatherSnapshot, resolveWeatherForDate } from '../src/life/weather-archive.ts';
import { listUpcomingMilestones, matchMilestonesForDate, upsertMilestone } from '../src/life/milestones.ts';
import { CompanionWorld } from '../src/world.ts';
import {
  DEFAULT_DAY_TYPES,
  computeDynamicDayTypeWeights,
  pickDynamicDayType,
} from '../src/life/day-types.ts';
import {
  applyPlanAdjust,
  applyPlanSplit,
  buildTemplateDayPlan,
  classifyPlanItem,
  normalizePlanItems,
} from '../src/life/schedule.ts';
import {
  buildPlanInvitationText,
  buildSegmentMomentText,
  evaluateFreeTick,
  selectSuggestedActions,
} from '../src/life/planner.ts';
import {
  normalizeCapabilities,
  readCapabilities,
  writeCapabilities,
} from '../src/life/store.ts';

function makeWorld(t: test.TestContext) {
  const dataDir = mkdtempSync(join(tmpdir(), 'companion-life-'));
  const cfg = { ...defaults(), enabled: true };
  const w = create({
    id: 'chaomuwen-xishuwen',
    cfg,
    timezone: 'Asia/Shanghai',
    botName: '猫猫',
    botDir: dataDir,
    packageDir: dataDir,
    dataDir,
    repoRoot: dataDir,
    secret: () => '',
    storeSecret: () => {},
    persist: (patch: Partial<typeof cfg>) => Object.assign(cfg, patch),
    restart: async () => {},
  } as never) as any;
  t.after(() => {
    w.memoryStore?.close?.();
    rmSync(dataDir, { recursive: true, force: true });
  });
  return { w, cfg, dataDir };
}

test('默认预设中上班日与居家办公日默认关闭', () => {
  const workday = DEFAULT_DAY_TYPES.find((d) => d.id === 'workday');
  const wfh = DEFAULT_DAY_TYPES.find((d) => d.id === 'wfh');
  const companion = DEFAULT_DAY_TYPES.find((d) => d.id === 'companion');
  assert.equal(workday?.enabled, false);
  assert.equal(wfh?.enabled, false);
  assert.equal(companion?.enabled, true);
});

test('动态日型权重：连着外出与坏天气会显著压低出门撒欢日，疲惫会提升窝家犯懒日', () => {
  const base = computeDynamicDayTypeWeights(DEFAULT_DAY_TYPES, {
    targetDate: '2026-12-06',
    recentDays: [],
  });
  const cooled = computeDynamicDayTypeWeights(DEFAULT_DAY_TYPES, {
    targetDate: '2026-12-06',
    recentDays: [
      { date: '2026-12-05', dayTypeId: 'outing', group: 'outdoor' },
      { date: '2026-12-04', dayTypeId: 'outing', group: 'outdoor' },
    ],
    badWeather: true,
    recentEmotion: '疲惫',
    energy: 28,
  });

  const baseOuting = base.find((e) => e.dayType.id === 'outing')!;
  const cooledOuting = cooled.find((e) => e.dayType.id === 'outing')!;
  const baseCozy = base.find((e) => e.dayType.id === 'cozy')!;
  const cooledCozy = cooled.find((e) => e.dayType.id === 'cozy')!;

  assert.ok(cooledOuting.effectiveWeight < baseOuting.effectiveWeight * 0.1);
  assert.ok(cooledOuting.reasons.some((r) => r.label.includes('强避重') || r.label.includes('天气')));
  assert.ok(cooledCozy.effectiveWeight > baseCozy.effectiveWeight);
});

test('连续日程规范化覆盖 00:00–24:00，局部调整支持覆盖与取消衔接', () => {
  const normalized = normalizePlanItems([
    { start: '09:00', end: '12:00', activity: '看书', location: '书桌' },
    { start: '14:00', end: '17:00', activity: '散步', location: '公园' },
  ]);
  assert.equal(normalized[0].start, '00:00');
  assert.equal(normalized.at(-1)?.end, '24:00');

  const adjusted = applyPlanAdjust(normalized, {
    start: '14:00',
    end: '16:00',
    activity: '画画',
    location: '画架前',
    outfit: '家居服',
  });
  assert.ok(adjusted.some((it) => it.activity === '画画' && it.outfit === '家居服'));

  const canceled = applyPlanAdjust(adjusted, {
    start: '14:00',
    end: '16:00',
    activity: '',
  });
  assert.ok(!canceled.some((it) => it.activity === '画画'));
  assert.equal(canceled[0].start, '00:00');
  assert.equal(canceled.at(-1)?.end, '24:00');
});

test('排除法活动分类正确区分睡觉、工作与空闲', () => {
  assert.equal(classifyPlanItem({ activity: '午觉', category: 'personal' }), 'asleep');
  assert.equal(classifyPlanItem({ activity: '睡前看会儿书', category: 'personal' }), 'free');
  assert.equal(classifyPlanItem({ activity: '上班开会', category: 'work' }), 'busy');
  assert.equal(classifyPlanItem({ activity: '窝着追剧', category: 'entertainment' }), 'free');
});

test('能力槽位规划前工具引导与动作库冷却生效', () => {
  const caps = normalizeCapabilities({
    slots: [
      {
        slot: 'wardrobe',
        provider: 'external',
        prepareTools: [{ toolName: 'my_wardrobe_list', purpose: '查可用服装' }],
        executeTools: [],
        promptNote: '每段填入正名',
      },
      {
        slot: 'dining',
        provider: 'builtin',
        prepareTools: [{ toolName: 'ignored_tool', purpose: '未内置时应降级关闭' }],
      },
    ],
    actions: [
      {
        id: 'act-a',
        name: '看番',
        category: 'entertainment',
        enabled: true,
        dayTypes: [],
        timeWindows: ['evening'],
        description: '追一集新番',
        tools: [{ toolName: 'video_play', purpose: '打开番剧' }],
        cooldownHours: 24,
        weight: 5,
      },
      {
        id: 'act-b',
        name: '听歌',
        category: 'entertainment',
        enabled: true,
        dayTypes: [],
        timeWindows: ['evening'],
        description: '放首轻音乐',
        tools: [],
        cooldownHours: 12,
        weight: 3,
      },
    ],
  });

  const diningSlot = caps.slots.find((s) => s.slot === 'dining');
  assert.equal(diningSlot?.provider, 'builtin');

  const nowMs = Date.now();
  const picked = selectSuggestedActions(caps.actions, {
    window: 'evening',
    recentActuals: [{ at: nowMs - 2 * 3_600_000, actionId: 'act-a', activity: '看番' }],
    nowMs,
  });
  assert.equal(picked.length, 1);
  assert.equal(picked[0].id, 'act-b');

  const invite = buildPlanInvitationText({
    targetDate: '2026-12-07',
    weekday: '周一',
    pickedDayType: DEFAULT_DAY_TYPES[0],
    recentMemories: ['昨晚一起调好了新前端（当时感受：特别有成就感）'],
    recentActuals: ['20:30 听歌'],
    dueTodos: [],
    preferences: ['晚上 11 点后放轻语气'],
    capabilities: caps,
    nowMs,
  });
  assert.match(invite, /my_wardrobe_list/);
  assert.match(invite, /昨晚一起调好了新前端/);
  assert.doesNotMatch(invite, /ignored_tool/);
});

test('自由时间评估：睡觉不唤、忙碌按配置跳过、空闲触发', () => {
  const plan = buildTemplateDayPlan('2026-12-06', DEFAULT_DAY_TYPES.find((d) => d.id === 'workday')!);
  const emptyActual = {
    date: '2026-12-06',
    done: [],
    firedSlots: {},
    skippedSlots: {},
    skippedFreeToday: false,
  };

  const atSleep = evaluateFreeTick(emptyActual, plan, { nowMinutes: 3 * 60, freeSlots: '03:00' });
  assert.equal(atSleep.action, 'none');

  const atBusy = evaluateFreeTick(emptyActual, plan, { nowMinutes: 10 * 60 + 5, freeSlots: '10:00', busyCall: false });
  assert.equal(atBusy.action, 'skip');

  const atFree = evaluateFreeTick(emptyActual, plan, { nowMinutes: 20 * 60 + 10, freeSlots: '20:00', busyCall: false });
  assert.equal(atFree.action, 'fire');
  assert.equal(atFree.slot, '20:00');
});

test('World 集成：三轨待办双向同步记忆 thread、实录沉淀记忆、全景日历聚合', async (t) => {
  const { w } = makeWorld(t);

  // 1. 新增共同约定与周期性个人待办
  await w.invokeMemoryPanel('life', 'todos_add', [{
    track: 'promise',
    text: '周末一起去吃火锅',
    dueDate: '2026-12-06',
    priority: 'high',
  }]);
  await w.invokeMemoryPanel('life', 'todos_add', [{
    track: 'personal',
    text: '记得给窗台绿植浇水',
    dueDate: '2026-12-06',
    repeat: 'weekly',
  }]);

  const listRes = await w.invokeMemoryPanel('life', 'todos_list', []);
  assert.equal(listRes.items.length, 2);
  const promiseItem = listRes.items.find((it: any) => it.track === 'promise');
  const personalItem = listRes.items.find((it: any) => it.track === 'personal');
  assert.ok(promiseItem?.memoryId);

  // 勾掉共同约定应同步关闭 memoryStore 里的 thread
  await w.invokeMemoryPanel('life', 'todos_update', [{
    id: promiseItem.id,
    track: 'promise',
    status: 'done',
  }]);
  assert.equal(w.memoryStore.openThreads(0).length, 0);

  // 勾掉每周重复待办应自动生成下周待办
  const afterDone = await w.invokeMemoryPanel('life', 'todos_update', [{
    id: personalItem.id,
    track: 'personal',
    status: 'done',
  }]);
  assert.ok(afterDone.items.some((it: any) => it.track === 'personal' && it.status === 'open' && it.dueDate === '2026-12-13'));

  // 2. 记录一条实录并沉淀进记忆
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
  const thisMonth = today.slice(0, 7);
  const logRes = await w.invokeMemoryPanel('life', 'life_log_actual', [{
    date: today,
    activity: '和主人一起逛书店',
    note: '翻到一本很漂亮的插画集',
    remember: true,
    howIFelt: '心里暖暖的',
  }]);
  assert.ok(logRes.record.rememberedId);
  const mem = w.memoryStore.read(logRes.record.rememberedId);
  assert.equal(mem?.details?.howIFelt, '心里暖暖的');

  // 3. 手记与日历聚合
  appendJournal(w.dataDir, { ts: `${today}T04:00:00.000Z`, kind: '日常', text: '今天晒了太阳。' });
  const monthRes = await w.invokeMemoryPanel('life', 'calendar_month', [thisMonth]);
  const dayHit = monthRes.days.find((d: any) => d.date === today);
  assert.ok(dayHit.actualCount >= 1);
  assert.ok(dayHit.memoryCount >= 1);
  assert.equal(dayHit.journalCount, 1);

  const dayDetail = await w.invokeMemoryPanel('life', 'calendar_day', [today]);
  assert.equal(dayDetail.actual.done.length, 1);
  assert.equal(dayDetail.journal.length, 1);
  assert.ok(dayDetail.memories.length >= 1);

  // 4. 能力槽位持久化读写
  const savedCaps = writeCapabilities(w.dataDir, {
    ...readCapabilities(w.dataDir),
  });
  assert.equal(savedCaps.slots.length, 7);
  assert.equal(pickDynamicDayType(DEFAULT_DAY_TYPES, { targetDate: '2026-12-06', recentDays: [] }).picked.enabled, true);
});

test('中国日历引擎：农历、24 节气、传统与现代节日及法定休班种子准确', () => {
  const eve2025 = getChineseCalendarDay('2025-01-28');
  assert.equal(eve2025?.lunarFestival, '除夕');

  const cny2025 = getChineseCalendarDay('2025-01-29');
  assert.equal(cny2025?.lunarFull, '正月初一');
  assert.equal(cny2025?.festival, '春节');

  const eve2026 = getChineseCalendarDay('2026-02-16');
  assert.equal(eve2026?.lunarFestival, '除夕');

  const cny2026 = getChineseCalendarDay('2026-02-17');
  assert.equal(cny2026?.lunarFull, '正月初一');
  assert.equal(cny2026?.festival, '春节');

  const qingming2026 = getChineseCalendarDay('2026-04-05');
  assert.equal(qingming2026?.solarTerm, '清明');
  assert.equal(qingming2026?.festival, '清明节');

  const duanwu2026 = getChineseCalendarDay('2026-06-19');
  assert.equal(duanwu2026?.festival, '端午节');

  const qixi2026 = getChineseCalendarDay('2026-08-19');
  assert.equal(qixi2026?.festival, '七夕');

  const midAutumn2026 = getChineseCalendarDay('2026-09-25');
  assert.equal(midAutumn2026?.festival, '中秋节');

  const mothersDay2026 = getChineseCalendarDay('2026-05-10');
  assert.equal(mothersDay2026?.festival, '母亲节');

  const dir = mkdtempSync(join(tmpdir(), 'companion-stat-'));
  const stat2026 = getStatutoryYearDays(dir, 2026);
  assert.equal(stat2026['2026-02-17']?.isOffDay, true);
  assert.equal(stat2026['2026-02-14']?.isOffDay, false);
});

test('天气去噪归档与明日预报叠加', () => {
  const dir = mkdtempSync(join(tmpdir(), 'companion-weather-'));
  const base = {
    at: '2026-12-06T01:00:00.000Z',
    city: '广州',
    latitude: 23.12,
    longitude: 113.25,
    temperature: 22.0,
    precipitation: 0,
    weatherCode: 2,
    windSpeed: 10,
    tomorrow: { weatherCode: 61, tempMax: 24, tempMin: 18, precipProb: 85 },
  };
  recordWeatherSnapshot(dir, base, 'Asia/Shanghai');
  // 同天气小幅温度波动（<3℃）不重复追加变化点
  recordWeatherSnapshot(dir, { ...base, at: '2026-12-06T02:00:00.000Z', temperature: 23.2 }, 'Asia/Shanghai');
  // 天气转小雨，应追加第 2 个变化点
  const latest = recordWeatherSnapshot(
    dir,
    { ...base, at: '2026-12-06T06:00:00.000Z', temperature: 20.5, weatherCode: 61 },
    'Asia/Shanghai',
  );
  assert.equal(latest.changes.length, 2);
  assert.equal(latest.minTemp, 20.5);
  assert.equal(latest.maxTemp, 23.2);

  const hist = readWeatherHistory(dir);
  const tomorrowWeather = resolveWeatherForDate(hist, '2026-12-07', '2026-12-06', base, 'Asia/Shanghai');
  assert.equal(tomorrowWeather?.isForecast, true);
  assert.equal(tomorrowWeather?.dominantText, '小雨');
  assert.equal(tomorrowWeather?.precipProb, 85);
});

test('生活引擎推送事件参数顺序、手记可调字数、定时提醒与纪念卡片闭环', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'companion-push-'));
  const cfg = {
    ...defaults(),
    enabled: true,
    lifeJournalReminderEnabled: true,
    lifeJournalReminderTime: '22:00',
    lifeJournalReminderPrompt: '多写写今天开心的小事',
    lifeJournalMaxChars: 900,
    lifeJournalContextChars: 240,
  };
  const pushedEvents: Array<{ e: any; opts: any }> = [];
  const world = new CompanionWorld({
    dataDir: dir,
    timezone: 'Asia/Shanghai',
    cfg,
    persist: (patch) => Object.assign(cfg, patch),
  } as any);
  const w = world as any;
  w.host = {
    pushEvent: async (e: any, opts: any) => {
      pushedEvents.push({ e, opts });
      return { cursor: pushedEvents.length, contextDelivery: 'deliver' };
    },
    log: { warn: () => {}, info: () => {}, debug: () => {}, error: () => {} },
    store: { readAfter: () => [] },
  };

  // 1. 邀请写日程：必须正确传 trigger='flush'，meta 是对象，且不能误塞 blobs
  const planRes = await w.invokeMemoryPanel('life', 'life_request_plan', ['2026-12-06']);
  assert.equal(planRes.delivered, true);
  assert.equal(pushedEvents[0].e.type, 'companion.life.plan');
  assert.equal(pushedEvents[0].opts.trigger, 'flush');
  assert.equal(pushedEvents[0].e.blobs, undefined);
  assert.equal(pushedEvents[0].e.meta?.date, '2026-12-06');

  // 2. 邀请写手记：支持可选提示词与字数配置
  const journalRes = await w.invokeMemoryPanel('life', 'life_request_journal', [{ prompt: '记录今天升级日历' }]);
  assert.equal(journalRes.delivered, true);
  assert.equal(pushedEvents[1].e.type, 'companion.life.journal');
  assert.equal(pushedEvents[1].opts.trigger, 'flush');
  assert.ok(String(pushedEvents[1].e.text).includes('记录今天升级日历'));
  assert.ok(String(pushedEvents[1].e.text).includes('900 字以内'));

  // 3. 写入超长手记遵循可调 lifeJournalMaxChars（600+ 字不再被截在 400）
  const longText = '记'.repeat(650);
  const writeReply = await w.toolJournal({ action: 'write', kind: '生活手记', text: longText });
  assert.ok(writeReply.includes('650 字'));

  // 上下文预览字数遵循 lifeJournalContextChars（不再硬截 80）
  const ctxText = buildContextText({
    state: w.state,
    profile: undefined,
    profileKey: 'main',
    journal: [{ ts: '2026-12-06T12:00:00.000Z', kind: '生活手记', text: longText }],
    cfg,
    tz: 'Asia/Shanghai',
    now: new Date('2026-12-06T12:05:00.000Z'),
  });
  assert.ok(ctxText.includes('记'.repeat(240)));

  // 4. 纪念卡片 CRUD、周年匹配、倒数日与模型工具补写寄语
  const card = upsertMilestone(w.dataDir, {
    date: '2025-12-10',
    title: '相识一周年',
    kind: 'anniversary',
    repeatYearly: true,
    userNote: '谢谢你一直陪着我',
  });
  const matchedNextYear = matchMilestonesForDate([card], '2026-12-10');
  assert.equal(matchedNextYear.length, 1);
  assert.equal(matchedNextYear[0].years, 1);
  assert.ok(matchedNextYear[0].occurrenceLabel.includes('第 1 周年'));

  const upcoming = listUpcomingMilestones([card], '2026-12-06', 30);
  assert.equal(upcoming.length, 1);
  assert.equal(upcoming[0].daysLeft, 4);

  const inviteRes = await w.invokeMemoryPanel('life', 'milestones_invite', [{ cardId: card.id }]);
  assert.equal(inviteRes.delivered, true);
  assert.equal(pushedEvents[2].e.type, 'companion.life.milestone');
  assert.match(pushedEvents[2].e.text, /一起翻看.*第一人称.*「你」/);
  assert.match(TOOL_SPECS.find(tool => tool.name === 'companion_milestone')!.description, /第一人称.*「你」/);
  assert.equal(pushedEvents[2].opts.trigger, 'flush');

  const toolReply = await w.dispatch('companion_milestone', {
    action: 'update',
    id: card.id,
    companionNote: '我也会一直陪着老大折腾各种好玩的东西！',
    companionMood: '暖暖的',
    remember: true,
  });
  assert.ok(String(toolReply).includes('写好寄语'));
  const listed = await w.invokeMemoryPanel('life', 'milestones_list', []);
  assert.equal(listed.items[0].author, 'both');
  assert.equal(listed.items[0].companionMood, '暖暖的');
});

test('日程×记忆联动：关闭旧模板兜底仍同步自主日程到此刻页，并打通夜间整理、小纸条、去年今天与情绪自适应', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'companion-sync-'));
  const cfg = {
    ...defaults(),
    enabled: true,
    agendaEnabled: false,
    lifeEngineEnabled: true,
  };
  const pushedEvents: Array<{ e: any; opts: any }> = [];
  const world = new CompanionWorld({
    dataDir: dir,
    timezone: 'Asia/Shanghai',
    cfg,
    persist: (patch) => Object.assign(cfg, patch),
  } as any);
  const w = world as any;
  w.host = {
    pushEvent: async (e: any, opts: any) => {
      pushedEvents.push({ e, opts });
      return { cursor: pushedEvents.length, contextDelivery: 'deliver' };
    },
    log: { warn: () => {}, info: () => {}, debug: () => {}, error: () => {} },
    store: { readAfter: () => [] },
  };

  // 1. 即使 agendaEnabled=false，猫猫自主提交今日日程后，状态与 dashboard.lifeNow 必须立即同步
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
  await w.dispatch('companion_life_plan', {
    action: 'plan',
    date: today,
    dayType: 'cozy',
    title: '窝家犯懒日',
    mood: '软乎乎',
    items: [
      { start: '00:00', end: '12:00', activity: '睡懒觉与听歌', category: 'personal', location: '星空小窝', outfit: '星光睡裙' },
      { start: '12:00', end: '24:00', activity: '屏幕边陪老大调试插件', category: 'entertainment', location: '书桌屏幕边', outfit: '星蓝舞台服', scene: '午后书桌' },
    ],
  });

  const dash = await w.invokeMemoryPanel('life', 'dashboard', []);
  assert.ok(dash.lifeNow);
  assert.equal(dash.lifeNow.title, '窝家犯懒日');
  assert.equal(dash.lifeNow.items.length, 2);
  assert.ok(dash.lifeNow.currentSegment);
  assert.equal(dash.now.activity, dash.lifeNow.currentSegment.activity);
  assert.equal(dash.now.location, dash.lifeNow.currentSegment.location);
  // 兼容旧 agenda 过滤掉睡眠段，完整 24h 由 dash.lifeNow.items 提供
  assert.equal(dash.agenda.length, 1);

  // 2. 记一条实录后，夜间整理文本必须自动带入「今日日程与实录对照」
  await w.invokeMemoryPanel('life', 'life_log_actual', [{
    date: today,
    activity: '临时改主意去喝了奶茶',
    note: '超好喝',
  }]);
  const consolidateText = w.consolidatePlanText();
  assert.ok(consolidateText.includes('今日日程与实录对照'));
  assert.ok(consolidateText.includes('临时改主意去喝了奶茶'));

  // 3. 写入一条去年同日回忆、一条近期疲惫情绪和一条临近纪念日，邀请写日程时应一并进入正文
  const lastYearDate = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  w.memoryStore.add({
    kind: 'episode',
    text: '去年今天一起看了一场超美的晚霞',
    scope: 'main',
    ts: `${lastYearDate}T10:00:00.000Z`,
    importance: 0.9,
    confidence: 0.95,
    source: 'manual',
  });
  w.memoryStore.add({
    kind: 'episode',
    text: '老大今天连着改代码有点累',
    scope: 'main',
    importance: 0.8,
    confidence: 0.9,
    source: 'manual',
    details: { userEmotion: { label: '疲惫', cause: '连着改代码' } },
  });
  upsertMilestone(w.dataDir, {
    date: today,
    title: '专属里程碑',
    kind: 'moment',
  });

  const planReq = await w.invokeMemoryPanel('life', 'life_request_plan', [
    today,
    '',
    '今天想让你多休息顺便看看窗外',
  ]);
  assert.equal(planReq.delivered, true);
  const body = String(pushedEvents.at(-1)?.e.text ?? '');
  assert.ok(body.includes('主人递来的小纸条：今天想让你多休息顺便看看窗外'));
  assert.ok(body.includes('快到的纪念日/倒数日'));
  assert.ok(body.includes('往年这一天留下的回忆'));
  assert.ok(body.includes('情绪留意：最近感受到对方有些「疲惫」'));

  // 4. 每晚定时规划：不依赖 agendaEnabled，且重复 tick 绝不重复提醒；投递失败时自动撤回空 pending 占位
  const tickTime = new Date('2099-06-15T13:35:00.000Z'); // Asia/Shanghai 21:35（远离真实 today 避免撞上当日日程段推进）
  const countBefore = pushedEvents.length;
  await w.life.tick(tickTime);
  assert.equal(pushedEvents.length, countBefore + 1);
  assert.equal(pushedEvents.at(-1)?.e.meta?.date, '2099-06-16');
  // 同一晚再次 tick 不应重复提醒
  await w.life.tick(new Date('2099-06-15T13:45:00.000Z'));
  assert.equal(pushedEvents.length, countBefore + 1);

  // 模拟投递失败时撤回 pending 占位，下一拍恢复后仍能正常发出
  let failOnce = true;
  const origPush = w.host.pushEvent;
  w.host.pushEvent = async (e: any, opts: any) => {
    if (failOnce) {
      failOnce = false;
      throw new Error('simulated disconnect');
    }
    return origPush(e, opts);
  };
  const failRes = await w.life.requestPlanForDate('2099-06-12', { now: tickTime });
  assert.equal(failRes.delivered, false);
  const retryRes = await w.life.requestPlanForDate('2099-06-12', { now: tickTime });
  assert.equal(retryRes.delivered, true);
});

test('时段切换默认自然随心，三档开口引导不改变主人调整和入睡提醒', () => {
  const input = {
    date: '2026-12-20',
    nowHm: '14:00',
    reason: 'advance' as const,
    current: { start: '14:00', end: '15:00', activity: '听歌', category: 'personal', location: '窗边' },
    capabilities: normalizeCapabilities({}),
  };
  const natural = buildSegmentMomentText(input);
  assert.equal(natural, buildSegmentMomentText({ ...input, speakMode: 'natural' }));
  assert.match(natural, /自然地跟主人说一两句/);
  assert.match(natural, /也可以只在后台静静同步/);
  assert.doesNotMatch(natural, /不必专门向主人播报|不是主人找你聊天/);

  const chatty = buildSegmentMomentText({ ...input, speakMode: 'chatty' });
  assert.match(chatty, /顺口跟主人聊一两句/);
  assert.match(chatty, /别只闷头在后台办完/);
  assert.doesNotMatch(chatty, /不必专门向主人播报/);

  const quiet = buildSegmentMomentText({ ...input, speakMode: 'quiet' });
  assert.match(quiet, /在后台按需记实录、入记忆或调用对应工具/);
  assert.match(quiet, /不必专门向主人播报.*除非真有想分享的小由头/);

  const adjusted = { ...input, reason: 'owner_adjust' as const, note: '听听新歌' };
  const original = buildSegmentMomentText(adjusted);
  assert.match(original, /主人刚把你此刻的安排调整为/);
  assert.match(original, /主人补充说明：听听新歌/);
  assert.equal(buildSegmentMomentText({ ...adjusted, speakMode: 'chatty' }), original);
  const sleep = { ...input, current: { ...input.current, category: 'sleep', activity: '午睡' } };
  assert.match(buildSegmentMomentText({ ...sleep, speakMode: 'chatty' }), /收完尾就安心休息/);
});

test('日程节奏与设置页共享开口风格，兼容旧配置并忽略非法值', async (t) => {
  const { w, cfg } = makeWorld(t);
  const overview = () => w.invokeMemoryPanel('life', 'life_overview', []);
  const save = (lifeSegmentSpeakMode: string) => w.invokeMemoryPanel('life', 'life_apply_preset', [{ lifeSegmentSpeakMode }]);
  assert.equal(cfg.lifeSegmentSpeakMode, 'natural');
  Reflect.deleteProperty(cfg, 'lifeSegmentSpeakMode');
  assert.equal((await overview()).rhythmConfig.lifeSegmentSpeakMode, 'natural');
  for (const mode of ['chatty', 'natural', 'quiet']) {
    assert.equal((await save(mode)).rhythmConfig.lifeSegmentSpeakMode, mode);
    assert.equal(cfg.lifeSegmentSpeakMode, mode);
    assert.equal((await overview()).rhythmConfig.lifeSegmentSpeakMode, mode);
  }
  assert.equal((await save('flush')).rhythmConfig.lifeSegmentSpeakMode, 'quiet');

  const ui = w.webUi();
  const fields = await ui.invoke('settings', 'fields', []);
  const field = fields.find((f: { key: string }) => f.key === 'lifeSegmentSpeakMode');
  assert.deepEqual(field.schema.enum, ['natural', 'chatty', 'quiet']);
  assert.equal(field.value, 'quiet');
  const saveSetting = (value: string) => ui.invoke('settings', 'save', [[{ group: field.group, values: { [field.path]: value } }]]);
  assert.deepEqual(await saveSetting('chatty'), { saved: 1 });
  assert.deepEqual(await saveSetting('lively'), { saved: 0 });
  assert.equal((await overview()).rhythmConfig.lifeSegmentSpeakMode, 'chatty');
  assert.equal(cfg.lifeSegmentNotifyMode, 'flush');
});

test('日程单段定位/拆细、按需通知策略、自然时段推进与一键测口子轻唤', async () => {
  // 1. 纯函数 applyPlanSplit：把 13:00–18:00 原地细化为 3 小段并保持 00:00–24:00 连续
  const base = normalizePlanItems([
    { start: '00:00', end: '08:00', activity: '睡觉', category: 'sleep', location: '床' },
    { start: '08:00', end: '13:00', activity: '上午整理', category: 'personal', location: '房间里' },
    { start: '13:00', end: '18:00', activity: '下午自由安排', category: 'entertainment', location: '房间里' },
    { start: '18:00', end: '24:00', activity: '晚间休息', category: 'personal', location: '房间里' },
  ]);
  const split = applyPlanSplit(base, '13:00', '18:00', [
    { start: '13:00', end: '14:30', activity: '看番放松', category: 'entertainment', location: '书桌' },
    { start: '14:30', end: '16:00', activity: '拍一张日常自拍', category: 'entertainment', location: '窗边' },
    { start: '16:00', end: '18:00', activity: '听歌整理手账', category: 'personal', location: '书桌' },
  ]);
  assert.equal(split[0].start, '00:00');
  assert.equal(split.at(-1)?.end, '24:00');
  assert.ok(split.some((x) => x.start === '13:00' && x.end === '14:30' && x.activity === '看番放松'));
  assert.ok(split.some((x) => x.start === '14:30' && x.end === '16:00' && x.activity === '拍一张日常自拍'));
  assert.ok(split.some((x) => x.start === '16:00' && x.end === '18:00' && x.activity === '听歌整理手账'));

  // 2. 集成测试：开启一条外部生图执行期能力，验证工具 target=current/split、静默改不推、勾选改推、自然推进推与一键轻唤
  const dir = mkdtempSync(join(tmpdir(), 'companion-seg-'));
  const cfg = { ...defaults(), enabled: true, agendaEnabled: false, lifeFreeSlots: '' };
  const pushedEvents: Array<{ e: any; opts: any }> = [];
  const world = new CompanionWorld({
    dataDir: dir,
    timezone: 'Asia/Shanghai',
    cfg,
    persist: (patch) => Object.assign(cfg, patch),
  } as any);
  const w = world as any;
  w.host = {
    pushEvent: async (e: any, opts: any) => {
      pushedEvents.push({ e, opts });
      return { cursor: pushedEvents.length, contextDelivery: 'deliver' };
    },
    log: { warn: () => {}, info: () => {}, debug: () => {}, error: () => {} },
    store: { readAfter: () => [] },
  };

  // 配置一个外接生图执行期能力，便于检验推送正文是否自动携带指引
  const caps = readCapabilities(w.dataDir);
  caps.slots = caps.slots.map((s) => (
    s.slot === 'imggen'
      ? {
          ...s,
          provider: 'external',
          executeTools: [{ toolName: 'imggen_draw', purpose: '按此刻穿着与场景生成自拍' }],
        }
      : s
  ));
  writeCapabilities(w.dataDir, caps);

  // 先写今天的一整天日程（全天覆盖，确保任何系统时钟都能命中进行中时段）
  const overview = await w.invokeMemoryPanel('life', 'life_overview', []);
  const today = overview.today;
  await w.life.handleToolPlan({
    action: 'plan',
    date: today,
    dayType: 'companion',
    title: '测试细化日',
    mood: '开心',
    items: [
      { start: '00:00', end: '06:00', activity: '早间小憩', category: 'personal', location: '房间里' },
      { start: '06:00', end: '12:00', activity: '上午自由时光', category: 'entertainment', location: '书桌' },
      { start: '12:00', end: '18:00', activity: '下午自由时光', category: 'entertainment', location: '书桌' },
      { start: '18:00', end: '24:00', activity: '晚间自由时光', category: 'entertainment', location: '屏幕边' },
    ],
  });

  // 2a. 模型用 target="current" 修改此刻进行中时段，默认静默不推 moment
  const beforeAdjust = pushedEvents.length;
  const adjReply = await w.life.handleToolPlan({
    action: 'adjust',
    target: 'current',
    activity: '和老大联调插件',
    location: '屏幕边',
    roomPose: 'gaming',
  });
  assert.ok(adjReply.includes('和老大联调插件'));
  assert.equal(pushedEvents.length, beforeAdjust);

  // 2b. 面板单段修改：不勾选 notifyCompanion 时静默保存不推 moment
  const curPlan = (await w.invokeMemoryPanel('life', 'life_overview', [])).todayPlan;
  const nowMin = Number(overview.nowTime.slice(0, 2)) * 60 + Number(overview.nowTime.slice(3, 5));
  const curSeg = curPlan.items.find((it: any) => {
    const s = Number(it.start.slice(0, 2)) * 60 + Number(it.start.slice(3, 5));
    const e = it.end === '24:00' ? 1440 : Number(it.end.slice(0, 2)) * 60 + Number(it.end.slice(3, 5));
    return s <= nowMin && nowMin < e;
  });
  assert.ok(curSeg);

  const quietRes = await w.invokeMemoryPanel('life', 'life_adjust_segment', [{
    date: today,
    start: curSeg.start,
    end: curSeg.end,
    activity: '安静画画',
    location: '窗边',
    notifyCompanion: false,
  }]);
  assert.equal(quietRes.notified, false);
  assert.equal(pushedEvents.length, beforeAdjust);

  // 2c. 面板单段修改：勾选 notifyCompanion=true 且覆盖此刻，立即推 companion.life.moment 并携带执行期工具指引
  const loudRes = await w.invokeMemoryPanel('life', 'life_adjust_segment', [{
    date: today,
    start: curSeg.start,
    end: curSeg.end,
    activity: '窗边喝奶茶拍照',
    location: '阳台',
    outfit: '星光毛衣',
    notifyCompanion: true,
    notifyNote: '顺便测一下生图工具',
  }]);
  assert.equal(loudRes.notified, true);
  assert.equal(pushedEvents.at(-1)?.e.type, 'companion.life.moment');
  assert.equal(pushedEvents.at(-1)?.opts.trigger, 'flush');
  assert.ok(String(pushedEvents.at(-1)?.e.text).includes('imggen_draw'));
  assert.ok(String(pushedEvents.at(-1)?.e.text).includes('顺便测一下生图工具'));

  // 2d. 自然时间推进：默认 flush 模式，按场景精准分流能力口子 + 携带刚刚结束活动的可选实录引导 + 切入入睡轻推一次
  const caps2 = readCapabilities(w.dataDir);
  caps2.slots = caps2.slots.map((s) => {
    if (s.slot === 'dining') {
      return {
        ...s,
        provider: 'external',
        executeTools: [{ toolName: 'feast_eat', purpose: '吃一道想吃的菜' }],
        promptNote: '饭点自己挑喜欢的菜吃',
      };
    }
    if (s.slot === 'outing') {
      return {
        ...s,
        provider: 'external',
        executeTools: [{ toolName: 'fun_go', purpose: '出发去想去的地方' }],
        promptNote: '出门逛街记得带点好玩见闻回来',
      };
    }
    if (s.slot === 'room') {
      return {
        ...s,
        provider: 'external',
        executeTools: [{ toolName: 'fun_home_room', purpose: '同步房间姿势' }],
        promptNote: '切换活动时顺手更新一次姿势',
      };
    }
    return s;
  });
  writeCapabilities(w.dataDir, caps2);

  await w.life.handleToolPlan({
    action: 'plan',
    date: today,
    dayType: 'companion',
    title: '场景化切换测试日',
    mood: '开心',
    items: [
      { start: '00:00', end: '09:00', activity: '睡大觉', category: 'sleep', location: '床' },
      { start: '09:00', end: '12:00', activity: '上午整理书桌', category: 'personal', location: '房间里' },
      { start: '12:00', end: '13:30', activity: '吃午饭', category: 'meal', location: '饭桌' },
      { start: '13:30', end: '17:00', activity: '去公园散步逛展', category: 'outing', location: '公园' },
      { start: '17:00', end: '22:30', activity: '晚间放松看番', category: 'entertainment', location: '书桌' },
      { start: '22:30', end: '24:00', activity: '准备睡觉', category: 'sleep', location: '床' },
    ],
  });

  // 先在 10:00 对齐基线（personal）
  await w.life.tick(new Date(`${today}T02:00:00.000Z`));
  const countBeforeMeal = pushedEvents.length;
  // 推进到 12:15（meal 饭点）：应立刻 flush 唤醒，带刚刚结束的「上午整理书桌」与 dining 工具，且不混入 outing 工具
  await w.life.tick(new Date(`${today}T04:15:00.000Z`));
  assert.equal(pushedEvents.length, countBeforeMeal + 1);
  const mealEv = pushedEvents.at(-1)!;
  assert.equal(mealEv.e.type, 'companion.life.moment');
  assert.equal(mealEv.opts.trigger, 'flush');
  assert.ok(String(mealEv.e.text).includes('刚刚结束：09:00–12:00「上午整理书桌」'));
  assert.ok(String(mealEv.e.text).includes('companion_life_log'));
  assert.ok(String(mealEv.e.text).includes('到饭点了'));
  assert.match(mealEv.e.text, /自然地跟主人说一两句/);
  assert.ok(String(mealEv.e.text).includes('feast_eat'));
  assert.ok(String(mealEv.e.text).includes('饭点自己挑喜欢的菜吃'));
  assert.ok(!String(mealEv.e.text).includes('fun_go'));

  // 推进到 14:00（outing 外出）：应带 outing 工具和口子提示词，且不混入 dining 工具
  await w.invokeMemoryPanel('life', 'life_apply_preset', [{ lifeSegmentSpeakMode: 'chatty' }]);
  await w.life.tick(new Date(`${today}T06:00:00.000Z`));
  const outingEv = pushedEvents.at(-1)!;
  assert.equal(outingEv.e.type, 'companion.life.moment');
  assert.match(outingEv.e.text, /顺口跟主人聊一两句/);
  assert.ok(String(outingEv.e.text).includes('准备外出'));
  assert.ok(String(outingEv.e.text).includes('fun_go'));
  assert.ok(String(outingEv.e.text).includes('出门逛街记得带点好玩见闻回来'));
  assert.ok(!String(outingEv.e.text).includes('feast_eat'));

  // 推进到 22:40（从清醒切入 sleep 入睡）：轻推一次睡前提醒，带入睡姿势提示，不含外出/吃饭工具
  const countBeforeSleep = pushedEvents.length;
  await w.life.tick(new Date(`${today}T14:40:00.000Z`));
  const sleepEv = pushedEvents.slice(countBeforeSleep).find((x) => x.e.type === 'companion.life.moment');
  assert.ok(sleepEv);
  assert.ok(String(sleepEv.e.text).includes('准备休息'));
  assert.ok(String(sleepEv.e.text).includes('fun_home_room'));
  assert.ok(!String(sleepEv.e.text).includes('fun_go'));
  assert.ok(!String(sleepEv.e.text).includes('feast_eat'));

  // 切到 off 模式后，跨段不再推送 moment
  await w.invokeMemoryPanel('life', 'life_apply_preset', [{ lifeSegmentNotifyMode: 'off' }]);
  const countOff = pushedEvents.length;
  await w.life.tick(new Date(`${today}T10:00:00.000Z`));
  assert.equal(pushedEvents.length, countOff);
  // 恢复默认 flush，继续后续断言
  await w.invokeMemoryPanel('life', 'life_apply_preset', [{ lifeSegmentNotifyMode: 'flush' }]);

  // 2e. 面板「邀改」只针对单段发局部细化邀请
  const refineRes = await w.invokeMemoryPanel('life', 'life_request_segment_refine', [{
    date: today,
    start: '13:30',
    end: '17:00',
    prompt: '拆细成两件轻松小事',
  }]);
  assert.equal(refineRes.delivered, true);
  assert.equal(pushedEvents.at(-1)?.e.type, 'companion.life.plan');
  assert.equal(pushedEvents.at(-1)?.e.meta?.reason, 'segment-refine');
  assert.ok(String(pushedEvents.at(-1)?.e.text).includes('拆细成两件轻松小事'));

  // 2f. 面板「现在轻唤一次（测口子）」：立刻推 companion.life.free，携带小纸条与外部工具提示
  const freeNowRes = await w.invokeMemoryPanel('life', 'life_trigger_free_now', [{
    prompt: '帮我实测一下 imggen_draw 能不能调通',
  }]);
  assert.equal(freeNowRes.delivered, true);
  assert.equal(pushedEvents.at(-1)?.e.type, 'companion.life.free');
  assert.equal(pushedEvents.at(-1)?.e.meta?.manual, true);
  assert.ok(String(pushedEvents.at(-1)?.e.text).includes('帮我实测一下 imggen_draw 能不能调通'));
  assert.ok(String(pushedEvents.at(-1)?.e.text).includes('imggen_draw'));
});

test('自定义事件分类、自建能力槽位、触发时机过滤、自由轻唤开关与老配置兼容', async () => {
  // 1. 老格式 capabilities（无 categories / triggerStages / triggerCategories）自动无损升级
  const migrated = normalizeCapabilities({
    slots: [
      {
        slot: 'dining',
        provider: 'external',
        executeTools: [{ toolName: 'feast_eat', purpose: '开吃' }],
        promptNote: '饭点开吃',
      },
    ],
  });
  assert.equal(migrated.categories.length, 7);
  const diningSlot = migrated.slots.find((s) => s.slot === 'dining');
  assert.equal(diningSlot?.provider, 'external');
  assert.deepEqual(diningSlot?.triggerCategories, ['meal']);
  assert.ok(diningSlot?.triggerStages.includes('moment'));

  // 2. 新建自建分类 bilibili（关闭自由时间轻唤）+ 自建槽位 slot_bili（仅在 moment 触发）
  const dir = mkdtempSync(join(tmpdir(), 'companion-custom-cat-'));
  const cfg = { ...defaults(), enabled: true, agendaEnabled: false, lifeFreeSlots: '15:00' };
  const pushedEvents: Array<{ e: any; opts: any }> = [];
  const world = new CompanionWorld({
    dataDir: dir,
    timezone: 'Asia/Shanghai',
    cfg,
    persist: (patch) => Object.assign(cfg, patch),
  } as any);
  const w = world as any;
  w.host = {
    pushEvent: async (e: any, opts: any) => {
      pushedEvents.push({ e, opts });
      return { cursor: pushedEvents.length, contextDelivery: 'deliver' };
    },
    log: { warn: () => {}, info: () => {}, debug: () => {}, error: () => {} },
    store: { readAfter: () => [] },
  };

  const baseCaps = readCapabilities(w.dataDir);
  const nextCaps = {
    ...baseCaps,
    categories: [
      ...baseCaps.categories,
      {
        id: 'bilibili',
        label: '追番刷B站',
        color: 'rose' as const,
        behavior: 'free' as const,
        allowFreeWake: false,
        keywords: ['B站', '追番'],
        momentIntro: '到追番时间啦！',
      },
    ],
    slots: [
      ...baseCaps.slots.map((s) => (
        s.slot === 'dining'
          ? {
              ...s,
              provider: 'external' as const,
              executeTools: [{ toolName: 'feast_eat', purpose: '开吃一道菜' }],
            }
          : s
      )),
      {
        slot: 'slot_bili',
        label: 'B站陪看',
        description: '到追番时段自动用 B 站工具挑视频',
        provider: 'external' as const,
        triggerStages: ['moment' as const],
        triggerCategories: ['bilibili'],
        priority: 'primary' as const,
        prepareTools: [],
        executeTools: [{ toolName: 'bili_watch_pick', purpose: '挑一集想看的番剧' }],
        promptNote: '打开B站挑一集想看的番剧一起看',
      },
    ],
  };
  await w.invokeMemoryPanel('life', 'life_save_capabilities', [nextCaps]);

  const overview = await w.invokeMemoryPanel('life', 'life_overview', []);
  const today = overview.today;
  // 写入日程时不显式传 category，验证关键词「追番」自动归类为 bilibili
  await w.life.handleToolPlan({
    action: 'plan',
    date: today,
    dayType: 'companion',
    title: '追番日',
    mood: '期待',
    items: [
      { start: '00:00', end: '09:00', activity: '睡觉', location: '床' },
      { start: '09:00', end: '14:00', activity: '上午整理', location: '房间里' },
      { start: '14:00', end: '17:00', activity: '下午去B站追番', location: '书桌' },
      { start: '17:00', end: '24:00', activity: '晚间休息', location: '房间里' },
    ],
  });
  const savedPlan = (await w.invokeMemoryPanel('life', 'life_overview', [])).todayPlan;
  const biliSeg = savedPlan.items.find((it: any) => it.start === '14:00');
  assert.equal(biliSeg?.category, 'bilibili');

  // 对齐 10:00 基线 → 推进到 14:10 进入 bilibili 时段：应触发 slot_bili + 开场导语 + 防重复 companion_state 提示，且不混入 feast_eat
  await w.life.tick(new Date(`${today}T02:00:00.000Z`));
  await w.life.tick(new Date(`${today}T06:10:00.000Z`));
  const momentEv = pushedEvents.at(-1)!;
  assert.equal(momentEv.e.type, 'companion.life.moment');
  const txt = String(momentEv.e.text);
  assert.ok(txt.includes('到追番时间啦！'));
  assert.ok(txt.includes('bili_watch_pick'));
  assert.ok(txt.includes('打开B站挑一集想看的番剧一起看'));
  assert.ok(txt.includes('无需额外调用 companion_state 重复更新'));
  assert.ok(!txt.includes('feast_eat'));

  // 推进到 15:05 撞上自由档位 15:00：因 bilibili 关闭了 allowFreeWake，必须静默跳过不推 companion.life.free
  const countBeforeFreeSlot = pushedEvents.length;
  await w.life.tick(new Date(`${today}T07:05:00.000Z`));
  const freeEvs = pushedEvents.slice(countBeforeFreeSlot).filter((x) => x.e.type === 'companion.life.free');
  assert.equal(freeEvs.length, 0);

  // slot_bili 未勾 env 与 free，常驻环境摘要里不应出现 B站陪看
  const envSummary = w.life.envSummary();
  assert.ok(!envSummary.includes('B站陪看'));
});

test('纪念卡片时光留言册：双人续写默认追加不覆盖，支持编辑删除与邀请续写提示', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'companion-milestone-append-'));
  const cfg = { ...defaults(), enabled: true };
  const pushedEvents: Array<{ e: any; opts: any }> = [];
  const world = new CompanionWorld({
    dataDir: dir,
    timezone: 'Asia/Shanghai',
    cfg,
    persist: (patch) => Object.assign(cfg, patch),
  } as any);
  const w = world as any;
  w.host = {
    pushEvent: async (e: any, opts: any) => {
      pushedEvents.push({ e, opts });
      return { cursor: pushedEvents.length, contextDelivery: 'deliver' };
    },
    log: { warn: () => {}, info: () => {}, debug: () => {}, error: () => {} },
    store: { readAfter: () => [] },
  };

  // 1. 主人创建卡片（初始寄语）
  const created = await w.invokeMemoryPanel('life', 'milestones_save', [{
    date: '2026-11-01',
    title: '“小雪”',
    kind: 'anniversary',
    theme: 'amber',
    userNote: '初雪的纪念留在这里。',
  }]);
  const cardId = created.item.id;
  assert.equal(created.item.userNote, '初雪的纪念留在这里。');

  // 2. 角色首次写寄语（填入 companionNote）
  await w.life.handleToolMilestone({
    action: 'update',
    id: cardId,
    companionNote: '这份纪念我留着。',
    companionMood: '有点不好意思',
    remember: true,
  });
  let listRes = await w.invokeMemoryPanel('life', 'milestones_list', []);
  assert.equal(listRes.items[0].companionNote, '这份纪念我留着。');
  assert.equal(listRes.items[0].entries, undefined);
  const firstCompanionAt = listRes.items[0].companionUpdatedAt;

  // 3. 角色再次续写（即便调 update 不传 overwrite，也绝不覆盖原 companionNote，也不应覆写首条 companionUpdatedAt）
  await new Promise((r) => setTimeout(r, 15));
  await w.life.handleToolMilestone({
    action: 'update',
    id: cardId,
    companionNote: '过了一年再看还是很喜欢这个名字。',
    companionMood: '暖暖的',
  });
  listRes = await w.invokeMemoryPanel('life', 'milestones_list', []);
  assert.equal(listRes.items[0].companionNote, '这份纪念我留着。');
  assert.equal(listRes.items[0].companionUpdatedAt, firstCompanionAt);
  assert.equal(listRes.items[0].entries?.length, 1);
  assert.equal(listRes.items[0].entries[0].author, 'companion');
  assert.equal(listRes.items[0].entries[0].text, '过了一年再看还是很喜欢这个名字。');
  assert.equal(listRes.items[0].entries[0].mood, '暖暖的');

  // 4. 主人通过 milestones_append_note 追加一条新寄语，绝不覆盖原 userNote
  const appended = await w.invokeMemoryPanel('life', 'milestones_append_note', [{
    id: cardId,
    text: '周年再来补一句，一直喜欢你。',
  }]);
  assert.equal(appended.item.userNote, '初雪的纪念留在这里。');
  assert.equal(appended.item.entries?.length, 2);
  const userEntryId = appended.item.entries[1].id;
  assert.equal(appended.item.entries[1].author, 'user');

  // 5. 编辑与删除单条续写记录
  const edited = await w.invokeMemoryPanel('life', 'milestones_entry_update', [{
    cardId,
    entryId: userEntryId,
    text: '周年再来补一句，永远喜欢你。',
  }]);
  assert.equal(edited.item.entries[1].text, '周年再来补一句，永远喜欢你。');

  const deleted = await w.invokeMemoryPanel('life', 'milestones_entry_delete', [{
    cardId,
    entryId: userEntryId,
  }]);
  assert.equal(deleted.item.entries?.length, 1);

  // 6. 再次点击「请她续写」时，邀请正文带出既有寄语且明确指示 action="append" 不覆盖原话
  await w.invokeMemoryPanel('life', 'milestones_invite', [{ cardId, date: '2026-11-01', title: '“小雪”' }]);
  const inviteText = String(pushedEvents.at(-1)?.e?.text ?? '');
  assert.ok(inviteText.includes('这份纪念我留着。'));
  assert.ok(inviteText.includes('action="append"'));
  assert.ok(inviteText.includes('绝不覆盖'));
  assert.match(inviteText, /第一人称.*「你」/);
});
