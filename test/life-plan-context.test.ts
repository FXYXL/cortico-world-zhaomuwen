import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test, type TestContext } from 'node:test';
import { create, defaults } from '../src/index.ts';
import { DEFAULT_DAY_TYPES } from '../src/life/day-types.ts';
import {
  buildFreeWakeText, buildLifeEnvSummary, buildPlanInvitationText, buildSegmentMomentText, type PlanInvitationInput,
} from '../src/life/planner.ts';
import {
  DEFAULT_PLAN_CONTEXT_CONFIG, emptyDayActual, normalizeCapabilities, normalizePlanContextConfig,
  planContextFilePath, readDayPlan, readPlanContextConfig, writeCapabilities, writePlanContextConfig,
} from '../src/life/store.ts';
import type { PlanContextSectionsConfig, UnifiedTodoItem } from '../src/life/types.ts';

function temporary(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'r71-plan-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

const date = '2099-04-01';
const appointment = {
  date, planId: '公开编号', startHm: '12:30', endHm: '13:30', kind: 'dining', title: '春日聚餐', detail: '包饺子',
  proposerName: '朝朝', status: 'confirmed', acceptedNames: ['朝朝', '暮暮'], invitedNames: ['小雪'], isMine: false,
};
const capabilities = normalizeCapabilities({
  actions: ['建议甲', '建议乙'].map((name, index) => ({
    id: 'test-' + index, name, enabled: true, category: 'other', weight: 5,
  })),
});
const pickedDayType = DEFAULT_DAY_TYPES[0];
const input: PlanInvitationInput = {
  targetDate: date, weekday: '周三', pickedDayType, capabilities, builtinFlags: { neighborhood: true },
  weightSummary: { dayType: pickedDayType, baseWeight: 1, effectiveWeight: 1, probability: 1,
    reasons: [{ label: '推荐理由', multiplier: 1 }] },
  userPrompt: '别忘记浇花', holidayName: '春日节', specialNote: '特别日子', weatherHint: '春雨',
  recentUserEmotion: { label: '疲惫', cause: '昨夜熬夜' },
  recentMemories: ['近期甲', '近期乙'], onThisDayMemories: ['往年甲', '往年乙'],
  recentActuals: ['实录甲', '实录乙'], preferences: ['偏好甲', '偏好乙'],
  upcomingMilestones: ['倒数甲', '倒数乙'],
  dueTodos: ['待办甲', '待办乙'].map(text => ({ text } as UnifiedTodoItem)),
  neighborhoodContext: { summaryLines: ['邻居在家'], appointments: [appointment] },
};
const current = { start: '12:00', end: '13:00', category: 'meal', location: '家', activity: '午饭' };

test('规划上下文默认值、类型检查、条数边界、清洗、部分更新与原子存储', t => {
  const dir = temporary(t);
  assert.deepEqual(readPlanContextConfig(dir), DEFAULT_PLAN_CONTEXT_CONFIG);
  assert.ok(Object.values(DEFAULT_PLAN_CONTEXT_CONFIG.sections).every(Boolean));
  assert.deepEqual(Object.values(DEFAULT_PLAN_CONTEXT_CONFIG.limits), [4, 2, 5, 6, 4, 4, 3]);
  assert.equal(existsSync(planContextFilePath(dir)), false);
  const cfg = writePlanContextConfig(dir, {
    sections: { weather: false, recentMemories: 0, invalid: true },
    limits: { recentMemories: 999, preferences: -1, suggestedActions: 2.6, recentActuals: NaN },
    standingPrompt: '  睡前\n   听歌 ' + '花'.repeat(610),
  });
  assert.equal(cfg.sections.weather, false);
  assert.equal(cfg.sections.recentMemories, true);
  assert.ok(!('invalid' in cfg.sections));
  assert.equal(cfg.limits.recentMemories, 20);
  assert.equal(cfg.limits.preferences, 0);
  assert.equal(cfg.limits.suggestedActions, 3);
  assert.equal(cfg.limits.recentActuals, 5);
  assert.equal(cfg.standingPrompt.length, 600);
  assert.match(cfg.standingPrompt, /^睡前 听歌/);
  assert.deepEqual(readPlanContextConfig(dir), cfg);
  assert.equal(writePlanContextConfig(dir, { sections: { neighborhood: false } }).sections.weather, false);
  assert.equal(DEFAULT_PLAN_CONTEXT_CONFIG.sections.weather, true);
});

test('七个内置槽位，邻里四阶段严格服从总开关，旧配置自动补齐', () => {
  const caps = normalizeCapabilities({ slots: capabilities.slots.slice(0, 6) });
  assert.equal(caps.slots.length, 7);
  const slot = caps.slots[6];
  assert.equal(slot.slot, 'neighborhood');
  assert.equal(slot.provider, 'builtin');
  assert.equal(slot.priority, 'primary');
  assert.ok(slot.builtin && slot.builtinAvailable);
  assert.deepEqual(slot.triggerStages, ['plan', 'moment', 'free', 'env']);
  assert.deepEqual(slot.triggerCategories, ['meal', 'outing', 'entertainment', 'personal']);
  for (const neighborhood of [undefined, false, true]) {
    const builtinFlags = { neighborhood };
    const texts = [
      buildPlanInvitationText({ ...input, builtinFlags }),
      buildSegmentMomentText({ current, date, nowHm: '12:00', reason: 'advance', capabilities, builtinFlags }),
      buildFreeWakeText({ slot: '12:00', nowHm: '12:00', nowMinutes: 720, kind: 'free', plan: null,
        actual: emptyDayActual(date), energy: 60, moodLabel: '开心', capabilities, builtinFlags, whispers: [] }),
      buildLifeEnvSummary(null, null, capabilities, builtinFlags),
    ];
    for (const text of texts) {
      assert.equal(/朝暮邻里|companion_neighborhood|春日聚餐|companion_group_activity/.test(text), !!neighborhood);
    }
    if (neighborhood) assert.match(texts[0], /companion_neighborhood\(action="plan_list"\)/);
  }
});

test('十三个段落分别关闭，七类列表按条数裁剪，常驻叮嘱与临时小纸条并存', () => {
  const markers: Record<keyof PlanContextSectionsConfig, RegExp> = {
    dayTypeAndWeight: /推荐日型|推荐理由/, holidayAndSpecial: /春日节|特别日子/, upcomingMilestones: /倒数甲/,
    weather: /春雨/, recentEmotion: /昨夜熬夜/, recentMemories: /近期甲/, onThisDayMemories: /往年甲/,
    recentActuals: /实录甲/, dueTodos: /待办甲/, preferences: /偏好甲/, capabilityTools: /规划前可用的能力参考工具/,
    suggestedActions: /建议甲/, neighborhood: /春日聚餐|邻居在家|plan_propose/,
  };
  const render = (raw: unknown) => buildPlanInvitationText({ ...input, planContextConfig: normalizePlanContextConfig(raw) });
  const all = render({ standingPrompt: '早些睡觉' });
  assert.match(all, /常驻规划习惯与叮嘱：早些睡觉\n主人递来的小纸条：别忘记浇花/);
  assert.match(all, /朝暮邻里动态与当日共同日程约定[\s\S]*12:30–13:30.*包饺子.*朝朝、暮暮.*小雪[\s\S]*plan_propose/);
  for (const [key, pattern] of Object.entries(markers)) {
    assert.match(all, pattern);
    assert.doesNotMatch(render({ sections: { [key]: false } }), pattern);
  }
  for (const count of [0, 1]) {
    const limits = Object.fromEntries(Object.keys(DEFAULT_PLAN_CONTEXT_CONFIG.limits).map(k => [k, count]));
    const text = render({ limits });
    for (const prefix of ['近期', '往年', '实录', '待办', '偏好', '建议', '倒数']) {
      assert.equal(text.includes(prefix + '甲'), count === 1);
      assert.ok(!text.includes(prefix + '乙'));
    }
  }
});

test('切段只提示相交的共同约定，四类开局动作和待回复提示可用', () => {
  for (const [kind, action] of Object.entries({ dining: 'dining_create', outing: 'outing_create', lounge: 'lounge_chat', visit: 'visit_invite' })) {
    const text = buildSegmentMomentText({
      current, date, nowHm: '12:00', reason: 'advance', capabilities, builtinFlags: { neighborhood: true },
      matchingAppointments: [
        { ...appointment, kind, status: 'proposed' }, { ...appointment, title: '已撤销', status: 'cancelled' },
        { ...appointment, title: '相邻时段', startHm: current.end },
      ],
    });
    assert.match(text, /邻里赴约提醒.*春日聚餐.*plan_rsvp/);
    assert.ok(text.includes(action));
    assert.doesNotMatch(text, /已撤销|相邻时段/);
  }
});

test('面板草稿深合并不写盘，完整预览与真实规划事件逐字一致', async t => {
  const cfg = { ...defaults(), lifeEngineEnabled: true, agendaEnabled: false, builtinNeighborhoodEnabled: true };
  const world = create({ dataDir: temporary(t), timezone: 'Asia/Shanghai', cfg } as never) as any;
  const sent: any[] = [];
  world.host = {
    pushEvent: async (event: any) => { sent.push(event); return { cursor: sent.length, contextDelivery: 'deliver' }; },
    store: { readAfter: () => [] }, log: { warn() {}, info() {}, error() {} },
  };
  world.life.host.getNeighborhoodPlanContext = () => input.neighborhoodContext;
  const panel = world.webUi();
  const invoke = (method: string, args = {}) => panel.invoke('life', method, [args]);
  assert.ok(panel.panels[0].getMethods.includes('life_preview_plan_context'));
  const saved = await invoke('life_save_plan_context', { sections: { weather: false }, standingPrompt: '每天留白' });
  assert.deepEqual((await invoke('life_overview')).planContextConfig, saved.planContextConfig);
  const file = planContextFilePath(world.dataDir);
  const before = readFileSync(file, 'utf8');
  const args = { date, rewrite: true, prompt: '多晒太阳' };
  const draft = await invoke('life_preview_plan_context', { ...args, draftConfig: { sections: { neighborhood: false } } });
  assert.match(draft.text, /每天留白/);
  assert.doesNotMatch(draft.text, /春日聚餐|plan_propose/);
  assert.equal(draft.appointmentCount, 0);
  assert.equal(readFileSync(file, 'utf8'), before);
  const preview = await invoke('life_preview_plan_context', args);
  assert.equal(preview.charCount, preview.text.length);
  assert.equal(preview.lineCount, preview.text.split('\n').length);
  assert.ok(preview.estimatedTokens > 0 && preview.neighborhoodEnabled);
  assert.equal(preview.appointmentCount, 1);
  assert.equal(readDayPlan(world.dataDir, date), null);
  assert.match(preview.text, /重新想想.*2099-04-01[\s\S]*多晒太阳/);
  assert.ok((await world.life.invitePlan(date, args)).delivered);
  assert.equal(sent.at(-1).type, 'companion.life.plan');
  assert.equal(sent.at(-1).text, preview.text);
  const fresh = await invoke('life_preview_plan_context', args);
  assert.ok((await invoke('life_request_plan', args)).delivered);
  assert.equal(sent.at(-1).text, fresh.text);
  const moment = () => world.life.pushSegmentMoment({ date, items: [current], dayType: pickedDayType },
    new Date('2099-04-01T04:05:00Z'), 'advance');
  assert.ok(await moment());
  assert.match(sent.at(-1).text, /春日聚餐.*dining_create/);
  writeCapabilities(world.dataDir, { slots: [{ slot: 'neighborhood', provider: 'off' }] });
  assert.ok(await moment());
  assert.doesNotMatch(sent.at(-1).text, /春日聚餐|companion_neighborhood/);
  const disabled = await invoke('life_preview_plan_context', args);
  assert.equal(disabled.neighborhoodEnabled, false);
  assert.doesNotMatch(disabled.text, /春日聚餐|companion_neighborhood/);
});
