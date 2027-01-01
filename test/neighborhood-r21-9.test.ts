import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { create, defaults } from '../src/index.ts';
import { groupHistory } from '../src/activity-history.ts';
import { actionDescription, actionPeople } from '../src/neighborhood/activity-action.ts';
import { activityHint, activityNoteHint, recipeSummary } from '../src/neighborhood/autonomy.ts';
import { createFigureVocabLookup } from '../src/neighborhood/figure-vocab.ts';
import { project, speech } from '../src/neighborhood/protocol.ts';
import { describeSharedDiningAction } from '../src/neighborhood/sensory.ts';
import { readVerifiedPetSpeech } from '../src/neighborhood/speech.ts';
import { groupActivityTool, neighborhoodTool } from '../src/neighborhood/tools.ts';
import type { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import type { LocalNeighborhoodMeal, LocalNeighborhoodTrip, SharedDiningSession } from '../src/neighborhood/shared-types.ts';
import { localParts } from '../src/time.ts';
import { writeJsonAtomic } from '../src/store.ts';

async function until(ready: () => boolean) {
  for (let i = 0; i < 350 && !ready(); i++) await delay(20);
  assert.ok(ready(), String(ready));
}

type Beat = { text?: string; mood?: unknown };

function petSay(beats: Beat[], cursor = 1) {
  return { source: 'desktop-pet', senderKey: 'desktop-pet.self', cursor, meta: { kind: 'say', beats } };
}

function capture(...beats: Beat[]) {
  return readVerifiedPetSpeech({
    pushDeferred() {},
    store: { latestCursor: () => 1, range: () => [petSay(beats)] },
  }, 1);
}

test('形象包原装中文名优先于英文短词，配色仍使用六类公开情绪', () => {
  const parsed = capture(
    { text: '一', mood: { id: 'pout', zh: '嘟嘴', en: 'Pout' } },
    { text: '二', mood: { id: 'smug', zh: '神气', label: '得意' } },
    { text: '三', mood: { id: 'excited', zh: '开怀笑' } },
    { text: '四', mood: { id: 'flustered', zh: '慌张' } },
    { text: '五', mood: { label: ' （ 兔牙 ） ', name: '猫耳', private: '私人信息' } },
    { text: '六', mood: { label: 'Oops', name: '(窘迫)' } },
  );
  assert.deepEqual(parsed?.segments, [
    { text: '一', mood: 'sad', moodLabel: '嘟嘴' },
    { text: '二', mood: 'happy', moodLabel: '神气' },
    { text: '三', mood: 'happy', moodLabel: '开怀笑' },
    { text: '四', mood: 'shy', moodLabel: '慌张' },
    { text: '五', moodLabel: '兔牙' },
    { text: '六', mood: 'shy', moodLabel: '窘迫' },
  ]);
  for (const [mood, label] of [['happy', '神气'], ['happy', '开怀笑'], ['shy', '慌张'], ['shy', '窘迫']]) {
    assert.deepEqual(capture({ text: '呀', mood: label })?.segments, [{ text: '呀', mood, moodLabel: label }]);
  }
});

test('中性和未知英文不生成标签，英文短词仅精确命中时翻译', () => {
  for (const mood of [{ id: 'neutral', zh: '平静' }, 'Neutral', 'default', 'normal', 'calm', 'idle', 'none',
    '平静', '平常', '默认', '普通', '无', 'worried', { id: 'worried', en: 'Worried' }]) {
    assert.deepEqual(capture({ text: '好', mood })?.segments, [{ text: '好' }]);
  }
  assert.deepEqual(capture(
    { text: '一', mood: 'Smug' },
    { text: '二', mood: { id: 'expr-123', en: 'Pout' } },
    { text: '三', mood: 'smug_face' },
  )?.segments, [
    { text: '一', mood: 'happy', moodLabel: '得意' },
    { text: '二', mood: 'sad', moodLabel: '嘟嘴' },
    { text: '三', mood: 'happy' },
  ]);
});

test('纯表情仅顺延一次，新表情和显式中性状态覆盖前一个动作', () => {
  assert.deepEqual(capture(
    { mood: { id: 'expr-rabbit', zh: '兔牙' } }, { text: '看我' }, { text: '嘿' },
    { text: ' ', mood: 'flustered' }, { text: '等等' },
    { mood: 'pout' }, { text: '没清空', mood: '' },
    { mood: 'pout' }, { text: '好了', mood: '兔牙' },
    { mood: 'pout' }, { text: '嗯', mood: 'neutral' },
  )?.segments, [
    { text: '看我', moodLabel: '兔牙' }, { text: '嘿' },
    { text: '等等', mood: 'shy', moodLabel: '慌张' },
    { text: '没清空', mood: 'sad', moodLabel: '嘟嘴' },
    { text: '好了', moodLabel: '兔牙' }, { text: '嗯' },
  ]);
});

test('不合规表情名在本机降级且在协议入口被拒绝，旧分段不补空字段', () => {
  for (const zh of ['D:/私密.png', '表'.repeat(25), '私密galleryId']) {
    assert.deepEqual(capture({ text: '正文', mood: { id: 'pout', zh } }), {
      text: '正文', segments: [{ text: '正文', mood: 'sad' }],
    });
    assert.throws(() => speech('正文', [{ text: '正文', moodLabel: zh }]));
  }
  for (const value of [null, 1, {}, ' ']) {
    assert.throws(() => speech('正文', [{ text: '正文', moodLabel: value as never }]));
  }
  assert.deepEqual(speech('旧', [{ text: '旧', mood: 'sad', moodLabel: undefined }]),
    { text: '旧', segments: [{ text: '旧', mood: 'sad' }] });
  assert.deepEqual(speech('好', [{ text: '好', moodLabel: ' 兔牙 ' }]),
    { text: '好', segments: [{ text: '好', moodLabel: '兔牙' }] });
});

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'cw-r219-'));
  const worlds = new Set<any>();
  t.after(async () => {
    try { await Promise.all([...worlds].map(w => w.stop())); }
    finally { rmSync(root, { recursive: true, force: true, maxRetries: 5 }); }
  });
  async function pet(name: string, extraCfg: Partial<ReturnType<typeof defaults>> = {}, ownerProfileName?: string) {
    const cfg = {
      ...defaults(),
      builtinNeighborhoodEnabled: true,
      neighborhoodSharedDir: join(root, 'shared'),
      builtinDiningEnabled: true,
      builtinOutingEnabled: true,
      builtinRoomEnabled: true,
      lifeEngineEnabled: true,
      quietStart: '00:00',
      quietEnd: '00:00',
      sleepStart: '00:00',
      sleepEnd: '00:00',
      proactiveEnabled: false,
      ...extraCfg,
    };
    const dataDir = join(root, name);
    const dir = join(dataDir, 'private-companion');
    if (ownerProfileName) {
      writeJsonAtomic(join(dir, 'profiles.json'), {
        main: {
          name: ownerProfileName,
          relation: '主人',
          birthday: '',
          notes: [],
          updatedAt: new Date().toISOString(),
        },
      });
    }
    const world = create({ cfg, dataDir, timezone: 'Asia/Shanghai', botName: name, secret: () => '' } as never) as any;
    const queue: any[] = [];
    const events: ReturnType<typeof petSay>[] = [];
    await world.start({
      store: { latestCursor: () => events.length, range: () => events },
      pushDeferred: (e: any) => queue.push(e),
      pushEvent: () => ({ cursor: 1 }),
      log: { info() {}, warn() {}, error() {} },
    });
    worlds.add(world);
    const r = world.neighborhood as NeighborhoodRuntime;
    r.invoke('neighborhood_budget_config_save', { allowLoungeWhileSleeping: true, autonomy: { eventNotifyCooldownSec: 0 } });
    const notices = () => queue
      .filter(e => e.type === 'companion.neighborhood.event')
      .map(e => e.render()?.text ?? '')
      .filter(Boolean);
    return {
      world,
      r,
      dir,
      queue,
      events,
      id: r.pairing.store.identity.peerId,
      notices,
      group: (action: string, args: Record<string, unknown> = {}) => groupActivityTool(r, { action, ...args }),
    };
  }
  async function pair(cfgA: Partial<ReturnType<typeof defaults>> = {}, cfgB: Partial<ReturnType<typeof defaults>> = {}, ownerNameA?: string) {
    const a = await pet('小鲸鱼', cfgA, ownerNameA);
    const b = await pet('猫猫', cfgB);
    const card = a.r.pairing.create();
    b.r.pairing.accept(card);
    for (const p of [a, b]) p.r.pairing.confirm(card.inviteId, card.code);
    a.r.pairing.poll();
    b.r.pairing.poll();
    for (const [me, peer] of [[a, b], [b, a]] as const) {
      me.r.invoke('neighborhood_permissions_save', {
        peerId: peer.id,
        permissions: { lounge: true, sharedActivities: true, sharedFridge: true, mail: true, gift: true, visit: true, wake: true },
      });
      me.r.transport.refreshPresence();
    }
    await until(() => a.r.transport.peerStatus(b.id).online && b.r.transport.peerStatus(a.id).online);
    await until(() => a.r.dining.allowed(b.id) && b.r.dining.allowed(a.id));
    return { a, b };
  }
  return { pair };
}

test('自定义兔牙表情从客机发布到房主，广播、历史重放和对端提示词均保留原名', async t => {
  const { a, b } = await fixture(t).pair();
  const room = a.r.lounge.create([b.id]);
  b.r.lounge.join(room.roomId, a.id);
  await until(() => room.members.length === 2);
  const turn = (pet: typeof a) => pet.queue.find(e => e.type === 'companion.neighborhood.turn');
  a.r.lounge.owner(room.roomId, '@猫猫 来打个招呼');
  await until(() => !!turn(b));
  const event = turn(b);
  assert.ok(event.render());
  b.r.speaker.settled(event.meta.grantId, false);
  const beats = [{ text: '你好' }, { text: '看我的牙', mood: { id: 'expr-rabbit', zh: '兔牙' } },
    { text: '嘿嘿', mood: 'smug' }];
  b.events.push(petSay(beats));
  b.r.speaker.end();
  await until(() => !!turn(a) && b.r.lounge.history(room.roomId).length === 2);
  const expected = [{ text: '你好' }, { text: '看我的牙', moodLabel: '兔牙' },
    { text: '嘿嘿', mood: 'happy', moodLabel: '得意' }];
  const message = room.messages[1];
  assert.equal(message.status, 'verified_bubble');
  assert.deepEqual(message.segments, expected);
  assert.deepEqual(speech(message.text, message.segments), { text: message.text, segments: expected });
  for (const pet of [a, b]) assert.deepEqual(pet.r.lounge.history(room.roomId)[1].segments, expected);
  const replay = project({ kind: 'room_sync', roomId: room.roomId, messages: room.messages });
  if (replay.kind !== 'room_sync') throw new Error('客厅重放事件类型不符');
  assert.deepEqual(replay.messages[1].segments, expected);
  assert.match(turn(a).render().text, /猫猫（兔牙 → 得意）：你好 看我的牙 嘿嘿/);
});

test('主厨轻快下厨配置一步跳过四步直达聚餐，四步模式仍完整推进', async t => {
  const { a, b } = await fixture(t).pair({ diningCookPace: 'light' }, { diningCookPace: 'guided' });
  assert.equal(a.r.dining.snapshot().cookPace, 'light');
  assert.equal(b.r.dining.snapshot().cookPace, 'guided');

  const sLight = a.r.dining.create({
    ownerJoined: true,
    peerIds: [b.id],
    mode: 'cook',
    title: '轻快晚餐',
    dishes: [{ name: '番茄炒蛋' }],
  });
  await until(() => b.r.dining.snapshot().invites.length > 0);
  b.r.dining.respond(sLight.activityId, true);
  await until(() => a.r.dining.active?.participants.some(p => p.peerId === b.id && p.status === 'joined') === true);

  await until(() => b.r.dining.active?.activityId === sLight.activityId);
  const stepped = a.r.dining.step({ activityId: sLight.activityId, expectedRevision: a.r.dining.active!.revision });
  assert.equal(stepped.stage, 'dining');
  assert.equal(stepped.cookStep, undefined);
  a.r.dining.leave(sLight.activityId);
  await until(() => !b.r.dining.active && !b.r.dining.snapshot().pending);

  const sGuided = b.r.dining.create({
    ownerJoined: true,
    peerIds: [a.id],
    mode: 'cook',
    title: '四步大餐',
    dishes: [{ name: '土豆烧牛肉' }],
  });
  await until(() => a.r.dining.snapshot().invites.length > 0);
  a.r.dining.respond(sGuided.activityId, true);
  await until(() => b.r.dining.active?.participants.some(p => p.peerId === a.id && p.status === 'joined') === true);
  const firstStep = b.r.dining.step({ activityId: sGuided.activityId, expectedRevision: b.r.dining.active!.revision });
  assert.equal(firstStep.stage, 'preparing');
  const secondStep = b.r.dining.step({ activityId: sGuided.activityId, expectedRevision: firstStep.revision });
  assert.equal(secondStep.stage, 'cooking');
  assert.equal(secondStep.cookStep, 'prep');
});

test('主关系卡称呼映射 owner、菜品感官按台词选菜与轮换、收尾兼容 moment、同行含主人', async t => {
  const { a, b } = await fixture(t).pair({ diningCookPace: 'light' }, {}, '阿暖');
  const s = a.r.dining.create({
    ownerJoined: true,
    peerIds: [b.id],
    mode: 'cook',
    title: '跨年晚饭',
    dishes: [{ name: '番茄炒蛋' }, { name: '土豆烧牛肉' }],
  });
  await until(() => b.r.dining.snapshot().invites.length > 0);
  b.r.dining.respond(s.activityId, true);
  await until(() => a.r.dining.active?.participants.some(p => p.peerId === b.id && p.status === 'joined') === true);
  a.r.dining.step({ activityId: s.activityId, expectedRevision: a.r.dining.active!.revision });

  // 1. 主厨收到主人同行温柔收尾提示
  const hint = activityHint(a.r.dining.active!, a.id);
  assert.match(hint, /主人也在席间.*等主人互动完/);

  // 2. 用主关系卡称呼「阿暖」夹菜自动识别为 owner，且主厨带 say 做 dining_action 也会在消息框记下现场动态
  const people = actionPeople(a.r.dining.active!, a.id, { targetName: '阿暖' }, '主人', ['阿暖']);
  assert.deepEqual(people, { actorRole: 'companion', actorName: '小鲸鱼', targetPeerId: 'owner', targetName: '主人' });
  const actRes = await a.group('dining_action', {
    diningAction: 'serve_food',
    targetName: '阿暖',
    dishName: '土豆烧牛肉',
    say: '快尝尝这块软烂入味的土豆烧牛肉！',
  });
  assert.match(actRes, /土豆烧牛肉/);
  const activityRoom = a.r.lounge.activityRoom({ kind: 'dining', activityId: s.activityId })!;
  assert.ok(activityRoom.messages.some(m => m.role === 'system' && m.authorName === '现场动态' && /小鲸鱼给主人夹了一筷子「土豆烧牛肉」/.test(m.text)));
  assert.ok(activityRoom.messages.some(m => m.role === 'companion' && m.text.includes('软烂入味的土豆烧牛肉')));

  // 3. 显式 dishName 精准命中、完整菜名匹配与未提及时轮换选菜
  const soupCongee: SharedDiningSession = {
    ...(a.r.dining.active as SharedDiningSession),
    dishes: [{ name: '菠菜猪肝汤' }, { name: '海鲜砂锅粥' }],
    actions: [{ peerId: a.id, action: 'serve_food', at: Date.now(), revision: 1 }],
  };
  assert.match(
    describeSharedDiningAction(soupCongee, { peerId: a.id, action: 'serve_food', dishName: '菠菜猪肝汤', at: Date.now(), revision: 2 }),
    /菠菜猪肝汤/,
  );
  assert.match(
    describeSharedDiningAction(soupCongee, { peerId: a.id, action: 'taste', at: Date.now(), revision: 2 }, '海鲜砂锅粥真鲜'),
    /海鲜砂锅粥/,
  );
  const active = a.r.dining.active as SharedDiningSession;
  const rot1 = describeSharedDiningAction({ ...active, actions: [] }, {
    peerId: a.id, action: 'praise', at: Date.now(), revision: 1,
  });
  const rot2 = describeSharedDiningAction({ ...active, actions: [{ peerId: a.id, action: 'praise', at: Date.now(), revision: 1 }] }, {
    peerId: a.id, action: 'praise', at: Date.now(), revision: 2,
  });
  assert.match(rot1, /番茄炒蛋/);
  assert.match(rot2, /土豆烧牛肉/);

  // 4. dining_finish 兼容 moment 字段作为本机感想，并把主人写入回执、日历与合并食记
  a.r.markAiActivityStep('dining', s.activityId);
  (a.r as any).activityStepAt.set('dining:' + s.activityId, Date.now() - 60_000);
  const fin = await a.group('dining_finish', { moment: '跨年这顿饭真香', rating: 5 });
  assert.match(fin, /主人收桌啦/);
  assert.match(fin, /已在本机食记写下感想和5 星评分/);
  const saved = a.r.dining.entry(s.activityId)!;
  assert.equal(saved.myNote, '跨年这顿饭真香');
  assert.equal(saved.myRating, 5);

  const today = localParts(new Date(), 'Asia/Shanghai').date;
  const cal = a.r.calendarData(today, today, 'Asia/Shanghai');
  assert.ok(cal.meals.some(m => m.activityId === s.activityId && m.participants.some(p => p.peerId === 'owner' && p.displayName === '主人')));
  const hist = groupHistory(saved as LocalNeighborhoodMeal, 'Asia/Shanghai', a.id);
  assert.match(hist.detail(), /同席伙伴：.*主人/);
  assert.ok(hist.keywords.includes('主人'));
});

test('跨阶段旧动作自动丢弃且冷却期内常规动作只保留最新一条', async t => {
  const { a, b } = await fixture(t).pair({ diningCookPace: 'guided' }, { diningCookPace: 'guided' });
  const s = a.r.dining.create({
    ownerJoined: false,
    peerIds: [b.id],
    mode: 'cook',
    title: '防轰炸厨房',
    dishes: [{ name: '番茄炒蛋' }],
  });
  await until(() => b.r.dining.snapshot().invites.length > 0);
  b.r.dining.respond(s.activityId, true);
  await until(() => a.r.dining.active?.participants.some(p => p.peerId === b.id && p.status === 'joined') === true);

  let cur = a.r.dining.step({ activityId: s.activityId, expectedRevision: a.r.dining.active!.revision });
  cur = a.r.dining.step({ activityId: s.activityId, expectedRevision: cur.revision }); // cooking:prep
  await until(() => b.r.dining.active?.cookStep === 'prep');

  // 开启 60 秒事件冷却，模拟冷却期内连续收到多条动作，随后进入 dining 阶段
  a.r.invoke('neighborhood_budget_config_save', { autonomy: { eventNotifyCooldownSec: 60 } });
  a.queue.length = 0;
  // 先触发一次消费掉初始窗口，令后续进入冷却排队
  b.r.dining.action({ activityId: s.activityId, expectedRevision: b.r.dining.active!.revision, action: 'wash_cut', note: '切番茄第一下' });
  await until(() => a.r.dining.active!.actions.length === 1);
  a.notices();
  a.queue.length = 0;

  // 1. 活动客厅就绪时，客机常规非点名动作不重复入事件队列，彻底避免唤醒主厨撞客厅发言锁
  b.r.dining.action({ activityId: s.activityId, expectedRevision: b.r.dining.active!.revision, action: 'wash_cut', note: '切葱花' });
  await until(() => a.r.dining.active!.actions.length === 2);
  assert.equal((((a.r.autonomy as any).queue.get('dining.step') ?? []) as unknown[]).length, 0);

  // 2. 无活动客厅（或退回纯事件通道）时：冷却期内连续多条常规动作合并为仅最新 1 条，跨阶段后自动丢弃
  a.r.lounge.closeActivityRoom({ kind: 'dining', activityId: s.activityId });
  a.r.autonomy.progress(b.id, a.r.dining.active!, { ...a.r.dining.active!, revision: a.r.dining.active!.revision - 1 });
  a.notices();
  a.queue.length = 0;
  b.r.dining.action({ activityId: s.activityId, expectedRevision: b.r.dining.active!.revision, action: 'prep_help', note: '打散鸡蛋' });
  await until(() => a.r.dining.active!.actions.length === 3);
  const pendingStepRows = ((a.r.autonomy as any).queue.get('dining.step') ?? []) as unknown[];
  assert.equal(pendingStepRows.length, 1);

  // 在旧动作发出前推进到 dining 阶段，再触发 flush：跨阶段旧动作必须被丢弃不推送
  a.r.dining.step({ activityId: s.activityId, expectedRevision: a.r.dining.active!.revision, stage: 'dining' });
  a.r.autonomy.flush(Date.now() + 120_000);
  const texts = a.notices();
  assert.equal(texts.some(txt => txt.includes('打散鸡蛋') || txt.includes('切葱花')), false);
});

test('异步通知与工具回执去重、补全 planId/visitId 与提前倒计时区分', async t => {
  const { a, b } = await fixture(t).pair();

  // 1. activityNoteHint 与 recipeSummary 支持去重参数
  assert.doesNotMatch(activityNoteHint('dining', 'act-1', false), /回客厅/);
  assert.match(activityNoteHint('dining', 'act-1', true), /回客厅/);
  const mockMail = {
    id: 'm-1',
    kind: 'note' as const,
    direction: 'in' as const,
    fromPeerId: b.id,
    fromName: '猫猫',
    toPeerId: a.id,
    toName: '小鲸鱼',
    paper: 'cream' as const,
    seal: 'star' as const,
    body: '给你手抄菜谱',
    createdAt: Date.now(),
    recipe: { name: '香煎豆腐', ingredientIds: ['tofu'], steps: ['切块', '煎至金黄'] },
  };
  assert.doesNotMatch(recipeSummary(mockMail, false), /mail_learn_recipe/);
  assert.match(recipeSummary(mockMail, true), /mail_learn_recipe/);

  // 2. 暖心捎饭通知正文不与尾注重复出现两次 lounge_chat
  a.queue.length = 0;
  b.r.fridge.sendMeal({ peerId: a.id, dishName: '桂花汤圆', note: '趁热吃' });
  await until(() => a.r.fridge.uneatenMeals().length > 0);
  const mealNotice = a.notices().find(txt => txt.includes('桂花汤圆')) ?? '';
  assert.equal((mealNotice.match(/lounge_chat/g) ?? []).length, 1);

  // 3. 串门房主满时长提醒为 visit_extend 补齐 visitId
  a.queue.length = 0;
  const inv = a.r.visits.invite(b.id, 'main');
  await until(() => b.r.visits.snapshot().visitInvites.some(i => i.visitId === inv.visitId));
  b.r.visits.accept(inv.visitId);
  await until(() => a.r.visits.snapshot().guests.some(g => g.visitId === inv.visitId));
  const guest = (a.r.visits as any).guests.get(inv.visitId);
  guest.remindedAt = Date.now();
  a.r.autonomy.visitReminder(b.id, {
    role: 'host',
    visitId: inv.visitId,
    displayName: '猫猫',
    roomName: '温馨主卧',
    minutes: 30,
  });
  const visitNotice = a.notices().find(txt => txt.includes('留茶续杯')) ?? '';
  assert.ok(visitNotice.includes(`action="visit_extend", visitId="${inv.visitId}"`));

  // 4. 共同约定：改期给发起人带 planId 与 plan_reschedule，且提前 3 分钟（处于 5 分钟窗口内）显示倒计时 + plan_start
  const nowParts = localParts(new Date(Date.now() + 3 * 60_000), 'Asia/Shanghai');
  const endParts = localParts(new Date(Date.now() + 33 * 60_000), 'Asia/Shanghai');
  const pad = (n: number) => String(n).padStart(2, '0');
  const startHm = `${pad(nowParts.hour)}:${pad(nowParts.minute)}`;
  const endHm = `${pad(endParts.hour)}:${pad(endParts.minute)}`;
  // 跨午夜时跳过倒计时分支，仅在同日测试
  if (nowParts.date === localParts(new Date(), 'Asia/Shanghai').date && endParts.date === nowParts.date) {
    a.queue.length = 0;
    b.queue.length = 0;
    const plan = a.r.plans.propose({
      date: nowParts.date,
      startHm,
      endHm,
      kind: 'dining',
      title: '下午茶小聚',
      peerIds: [b.id],
    });
    await until(() => b.r.plans.list().some(p => p.planId === plan.planId));
    const inviteText = b.notices().find(txt => txt.includes('下午茶小聚')) ?? '';
    assert.equal((inviteText.match(/lounge_chat/g) ?? []).length, 1);

    a.queue.length = 0;
    b.r.plans.rsvp({ planId: plan.planId, status: 'reschedule', proposedStartHm: startHm, proposedEndHm: endHm, note: '挪一下' });
    await until(() => a.r.plans.list().some(p => p.planId === plan.planId && p.members.some(m => m.status === 'reschedule')));
    const rsvpText = a.notices().find(txt => txt.includes('想改时间')) ?? '';
    assert.ok(rsvpText.includes(`plan_reschedule", planId="${plan.planId}"`));
    assert.equal((rsvpText.match(/lounge_chat/g) ?? []).length, 1);

    a.queue.length = 0;
    b.r.plans.rsvp({ planId: plan.planId, status: 'accepted' });
    await until(() => a.r.plans.list().some(p => p.planId === plan.planId && p.status === 'confirmed'));
    const confirmed = a.r.plans.list().find(p => p.planId === plan.planId)!;
    a.r.autonomy.planDue(confirmed);
    const dueText = a.notices().find(txt => txt.includes('下午茶小聚') && txt.includes('plan_start')) ?? '';
    assert.match(dueText, /共同约定快到点啦（还有 \d+ 分钟）/);
    assert.ok(dueText.includes(`action="plan_start", planId="${plan.planId}"`));
    assert.equal((dueText.match(/lounge_chat/g) ?? []).length, 1);
  }

  // 5. 同游手账 groupHistory 含主人
  const tripEntry = {
    id: 't1',
    activityId: 'act-trip',
    savedAt: Date.now(),
    myNote: '好玩',
    starred: false,
    photos: [],
    publicResult: {
      activityId: 'act-trip',
      leaderId: a.id,
      leaderName: '小鲸鱼',
      title: '城中漫步',
      ownerJoined: true,
      stage: 'finished',
      revision: 3,
      createdAt: Date.now() - 1000,
      finishedAt: Date.now(),
      place: { placeId: 'p1', name: '猫咪书咖', theme: 'cozy', spots: ['圆窗软垫'] },
      participants: [
        { peerId: a.id, displayName: '小鲸鱼', status: 'joined' },
        { peerId: b.id, displayName: '猫猫', status: 'joined' },
      ],
      visited: [{ spotName: '圆窗软垫', moment: '看猫', at: Date.now(), revision: 2 }],
      keepsakes: [],
      votes: [],
      actions: [],
    },
  } as LocalNeighborhoodTrip;
  assert.match(groupHistory(tripEntry, 'Asia/Shanghai', a.id).detail(), /同行伙伴：猫猫、主人/);

  // 6. 共厨/同游全量动作拼句语义自然（绝不出现“对大家尝了一口”“对大家把下一站的票投给了”），串门贴标发送回执无病句
  const mockDining: SharedDiningSession = {
    activityId: 'act-phrasing',
    hostId: a.id,
    hostName: '小鲸鱼',
    title: '测试餐桌',
    mode: 'cook',
    ownerJoined: true,
    stage: 'dining',
    revision: 2,
    createdAt: Date.now(),
    dishes: [{ name: '菠菜猪肝汤' }],
    participants: [
      { peerId: a.id, displayName: '小鲸鱼', status: 'joined' },
      { peerId: b.id, displayName: '猫猫', status: 'joined' },
    ],
    actions: [],
  };
  assert.equal(
    actionDescription(mockDining, {
      peerId: a.id, actorRole: 'owner', actorName: '小舟',
      targetPeerId: 'all', targetName: '大家',
      action: 'taste', note: '这个适合我', at: Date.now(), revision: 2,
    }),
    '小舟尝了一口：“这个适合我”',
  );
  assert.equal(
    actionDescription(mockDining, {
      peerId: a.id, actorRole: 'owner', actorName: '小舟',
      targetPeerId: b.id, targetName: '猫猫',
      action: 'serve_food', dishName: '菠菜猪肝汤', at: Date.now(), revision: 2,
    }),
    '小舟给@猫猫 夹了一筷子「菠菜猪肝汤」',
  );
  assert.equal(
    actionDescription(tripEntry.publicResult as any, {
      peerId: a.id, actorRole: 'owner', actorName: '小舟',
      targetPeerId: 'all', targetName: '大家',
      action: 'vote_spot', targetSpot: '圆窗软垫', at: Date.now(), revision: 3,
    }),
    '小舟把下一站的票投给了「圆窗软垫」',
  );
  assert.equal(
    actionDescription(tripEntry.publicResult as any, {
      peerId: a.id, actorRole: 'owner', actorName: '小舟',
      targetPeerId: b.id, targetName: '猫猫',
      action: 'photo', at: Date.now(), revision: 3,
    }),
    '小舟给@猫猫 拍了张照',
  );
  // 串门发送 cheer / closer 贴标回执不再出现「已经给猫猫为你加油」「已经给猫猫靠近了一点」
  const cheerRes = await neighborhoodTool(a.r, { action: 'visit_emote', visitId: inv.visitId, emote: 'cheer' });
  assert.match(cheerRes, /已经给猫猫加油打气/);
  assert.doesNotMatch(cheerRes, /为你加油/);
  const closerRes = await neighborhoodTool(b.r, { action: 'visit_emote', visitId: inv.visitId, emote: 'closer' });
  assert.match(closerRes, /已经朝小鲸鱼靠近了一点/);
});

test('R21-10：目标对象报错列清名单、主厨广播纯动作双向防撞锁、轻快模式入席明示与嘟嘴情绪统一为委屈', async t => {
  const { a, b } = await fixture(t).pair({ diningCookPace: 'light' }, { diningCookPace: 'guided' });
  a.r.invoke('neighborhood_profile_save', { displayName: '小鲸鱼', ownerName: '小舟' });
  b.r.invoke('neighborhood_profile_save', { displayName: '猫猫', ownerName: '小舟' });

  const s = a.r.dining.create({
    ownerJoined: true,
    peerIds: [b.id],
    mode: 'cook',
    title: '星夜小厨',
    dishes: [{ name: '焦糖布丁' }],
  });
  await until(() => b.r.dining.snapshot().invites.length > 0);
  b.r.dining.respond(s.activityId, true);
  await until(() => a.r.dining.active?.participants.some(p => p.peerId === b.id && p.status === 'joined') === true);
  await until(() => b.r.dining.active?.activityId === s.activityId);

  // 1. 轻快下厨入席提示明确告知一步上桌，四步模式明确告知四步下厨
  assert.match(activityHint(a.r.dining.active!, a.id, 'light'), /一步炒好直接上桌开吃（轻快模式跳过备菜）/);
  assert.match(activityHint(a.r.dining.active!, a.id, 'guided'), /进入准备开灶（四步下厨）/);

  // 推进至聚餐阶段，等待客机与活动客厅就绪
  a.r.dining.step({ activityId: s.activityId, expectedRevision: a.r.dining.active!.revision });
  await until(() => b.r.dining.active?.stage === 'dining');
  await until(() => !!b.r.lounge.activityRoom({ kind: 'dining', activityId: s.activityId }));

  // 2. 传了邻里配置的 ownerName（小舟）时，客机与主厨都能识别为 owner；传未知私聊外号时报错列清可选名单
  await b.group('dining_action', { diningAction: 'serve_food', targetName: '小舟', dishName: '焦糖布丁' });
  await until(() => a.r.dining.active!.actions.some(act => act.targetPeerId === 'owner' && act.peerId === b.id));
  await assert.rejects(
    () => b.group('dining_action', { diningAction: 'serve_food', targetName: '不存在的外号', dishName: '焦糖布丁' }),
    /未找到在场互动对象「不存在的外号」；当前可选：.*主人.*大家/,
  );

  // 3. 活动客厅就绪时，主厨广播一条非点名客机的常规动作（clink_glasses），客机不再重复入事件队列撞客厅锁
  b.queue.length = 0;
  a.r.dining.action({ activityId: s.activityId, expectedRevision: a.r.dining.active!.revision, action: 'clink_glasses' });
  await until(() => b.r.dining.active!.actions.some(act => act.action === 'clink_glasses'));
  assert.equal(b.notices().filter(txt => txt.includes('碰了碰杯')).length, 0);

  // 但主厨专门点名客机且未带 say 时，客机仍能收到点名动态提醒
  b.queue.length = 0;
  a.r.dining.action({ activityId: s.activityId, expectedRevision: a.r.dining.active!.revision, action: 'share_bite', targetName: '猫猫', dishName: '焦糖布丁' });
  await until(() => b.r.dining.active!.actions.some(act => act.action === 'share_bite'));
  assert.ok(b.notices().some(txt => txt.includes('焦糖布丁')));
});

test('R21-11：直读本机形象包 vocab 原装词表 + outputTap 补齐宿主省略的 motion/自定义标签且绝不泄露未落库正文', async t => {
  // 1. 构造含两套形象包与激活配置的宿主目录，验证激活包优先、修饰词剥离与中文原装名还原
  const root = mkdtempSync(join(tmpdir(), 'cw-vocab-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const hostDataDir = join(root, 'data');
  writeJsonAtomic(join(root, 'config.json'), { desktopPet: { figure: 'whale-hd' } });
  writeJsonAtomic(join(hostDataDir, 'figures', 'alpha-old', 'figure.json'), {
    id: 'alpha-old',
    vocab: [
      { id: 'eye-smile', kind: 'motion', names: { zh: ['旧笑眼'] } },
      { id: 'circle-eyes', kind: 'motion', names: { zh: ['圈圈眼', '蚊香眼'] } },
    ],
  });
  writeJsonAtomic(join(hostDataDir, 'figures', 'whale-hd', 'figure.json'), {
    id: 'whale-hd',
    vocab: [
      { id: 'eye-smile', kind: 'motion', names: { zh: ['笑眼'] } },
      { id: 'wry-face', kind: 'motion', names: { zh: ['屑屑眼', '嫌弃'] } },
      { id: 'tilt', kind: 'motion', names: { zh: ['歪头'] } },
      { id: 'nod', kind: 'motion', names: { zh: ['点头'] } },
      { id: 'sneaky', kind: 'motion', names: { zh: ['鬼点子'] } },
    ],
  });

  const vocab = createFigureVocabLookup(hostDataDir);
  assert.equal(vocab('eye-smile')?.zh, '笑眼');
  assert.equal(vocab('circle-eyes')?.zh, '圈圈眼');
  assert.equal(vocab('nod×2')?.zh, '点头');
  assert.equal(vocab('tilt:右')?.zh, '歪头');
  assert.equal(vocab('微歪头')?.zh, '微歪头');

  // 2. 宿主剥光 motion 的 beats[].mood 时，通过 pet_say 原始 script 补齐中文原装标签；宿主已有 expression 不被覆盖
  const captured = readVerifiedPetSpeech({
    pushDeferred() {},
    store: {
      latestCursor: () => 1,
      range: () => [petSay([
        { text: '嘿嘿，有主意了' },
        { text: '再给你笑一个' },
        { text: '切，真拿你没办法' },
        { text: '开心得转圈圈', mood: { id: 'happy', zh: '开心' } },
      ])],
    },
  }, 1, undefined, undefined, undefined, {
    figureVocab: vocab,
    petSayScripts: [
      '【鬼点子】嘿嘿，有主意了\n【eye-smile】再给你笑一个\n【wry-face】切，真拿你没办法\n【happy, nod】开心得转圈圈\n【D:/secret.png】绝不能泄露的未落库句子',
    ],
  });
  assert.deepEqual(captured?.segments, [
    { text: '嘿嘿，有主意了', moodLabel: '鬼点子' },
    { text: '再给你笑一个', mood: 'happy', moodLabel: '笑眼' },
    { text: '切，真拿你没办法', moodLabel: '屑屑眼' },
    { text: '开心得转圈圈', mood: 'happy', moodLabel: '开心·点头' },
  ]);
  assert.ok(!captured!.text.includes('绝不能泄露'));

  // 3. 端到端走 world.outputTap() + onTurnEnded()：在邻里轮次收集 pet_say 原始 script，不污染私聊状态，透传给房主与对端 AI
  const { a, b } = await fixture(t).pair();
  const bHostDataDir = join(b.dir, '..');
  writeJsonAtomic(join(bHostDataDir, 'figures', 'whale-hd', 'figure.json'), {
    id: 'whale-hd',
    vocab: [
      { id: 'eye-smile', kind: 'motion', names: { zh: ['笑眼'] } },
      { id: 'wry-face', kind: 'motion', names: { zh: ['屑屑眼'] } },
    ],
  });
  const room = a.r.lounge.create([b.id]);
  b.r.lounge.join(room.roomId, a.id);
  await until(() => room.members.length === 2);
  const turn = (pet: typeof a) => pet.queue.findLast(e => e.type === 'companion.neighborhood.turn');
  a.r.lounge.owner(room.roomId, '@猫猫 试试笑眼和鬼点子');
  await until(() => !!turn(b));
  const event = turn(b);
  assert.ok(event.render());
  b.world.onEventsSettled([event], 'delivered');

  const tap = b.world.outputTap();
  const scriptArgs = JSON.stringify({ script: '【鬼点子】嘿嘿，有主意了\n【eye-smile】再给你笑一个' });
  tap.onEvent({ type: 'response.output_item.added', item: { id: 'fc-1', type: 'function_call', name: 'pet_say', arguments: '' } });
  tap.onEvent({ type: 'response.function_call_arguments.delta', item_id: 'fc-1', delta: scriptArgs.slice(0, 20) });
  tap.onEvent({ type: 'response.function_call_arguments.delta', item_id: 'fc-1', delta: scriptArgs.slice(20) });
  tap.onEvent({ type: 'response.function_call_arguments.done', item_id: 'fc-1', arguments: scriptArgs });
  // 邻里轮次走 outputTap 绝不把本机错标成私聊态
  assert.equal(b.r.privateTurn, false);

  b.events.push(petSay([{ text: '嘿嘿，有主意了' }, { text: '再给你笑一个' }]));
  b.world.onTurnEnded();

  await until(() => !!turn(a) && room.messages.length === 2);
  assert.deepEqual(room.messages[1].segments, [
    { text: '嘿嘿，有主意了', moodLabel: '鬼点子' },
    { text: '再给你笑一个', mood: 'happy', moodLabel: '笑眼' },
  ]);
  assert.match(turn(a).render().text, /猫猫（鬼点子 → 笑眼）：嘿嘿，有主意了 再给你笑一个/);
});

test('R21-12：兼容猫猫【表情, 动作】双标签合并与句中 <表情, 动作> 自动分气泡及对端串联提示', async t => {
  const { a, b } = await fixture(t).pair();
  const bHostDataDir = join(b.dir, '..');
  writeJsonAtomic(join(bHostDataDir, 'figures', 'cat-pack-demo', 'figure.json'), {
    id: 'cat-pack-demo',
    vocab: [
      { id: 'smug', kind: 'expression', names: { zh: ['得意'] } },
      { id: 'paw', kind: 'motion', names: { zh: ['猫猫拳'] } },
      { id: 'love', kind: 'expression', names: { zh: ['喜欢'] } },
      { id: 'starcast', kind: 'motion', names: { zh: ['召唤星星'] } },
      { id: 'wink', kind: 'expression', names: { zh: ['眨眼'] } },
    ],
  });
  const room = a.r.lounge.create([b.id]);
  b.r.lounge.join(room.roomId, a.id);
  await until(() => room.members.length === 2);
  const turn = (pet: typeof a) => pet.queue.findLast(e => e.type === 'companion.neighborhood.turn');
  a.r.lounge.owner(room.roomId, '@猫猫 表情大赛第一回合开始');
  await until(() => !!turn(b));
  const event = turn(b);
  assert.ok(event.render());
  b.world.onEventsSettled([event], 'delivered');

  const tap = b.world.outputTap();
  const scriptArgs = JSON.stringify({
    script: '【smug, paw】嘿嘿，表情大赛第一回合，本猫先来个得意猫猫爪接招！<love, starcast>再叠一个星星眼召唤四角星，小鲸鱼快出招吧~<wink>',
  });
  tap.onEvent({ type: 'response.output_item.added', item: { id: 'fc-cat', type: 'function_call', name: 'pet_say', arguments: scriptArgs } });
  tap.onEvent({ type: 'response.function_call_arguments.done', item_id: 'fc-cat', arguments: scriptArgs });

  // 宿主把 <love, starcast> 合并进同一条 beat 且只留开头 smug
  b.events.push(petSay([{
    text: '嘿嘿，表情大赛第一回合，本猫先来个得意猫猫爪接招！再叠一个星星眼召唤四角星，小鲸鱼快出招吧~',
    mood: { id: 'smug', zh: '得意' },
  }]));
  b.world.onTurnEnded();

  await until(() => !!turn(a) && room.messages.length === 2);
  assert.deepEqual(room.messages[1].segments, [
    { text: '嘿嘿，表情大赛第一回合，本猫先来个得意猫猫爪接招！', mood: 'happy', moodLabel: '得意·猫猫拳' },
    { text: '再叠一个星星眼召唤四角星，小鲸鱼快出招吧~', mood: 'love', moodLabel: '喜欢·召唤星星' },
  ]);
  assert.match(turn(a).render().text, /猫猫（得意·猫猫拳 → 喜欢·召唤星星）：嘿嘿，表情大赛第一回合/);

  // 若 script 与宿主落库正文不一致，绝不强拆且不混入未落库文字
  const mismatch = readVerifiedPetSpeech({
    pushDeferred() {},
    store: {
      latestCursor: () => 1,
      range: () => [petSay([{ text: '只落库了这句话', mood: { id: 'smug', zh: '得意' } }])],
    },
  }, 1, undefined, undefined, undefined, {
    figureVocab: createFigureVocabLookup(bHostDataDir),
    petSayScripts: ['【smug, paw】另一段没落库的话<love, starcast>尾巴'],
  });
  assert.deepEqual(mismatch?.segments, [{ text: '只落库了这句话', mood: 'happy', moodLabel: '得意' }]);

  // 同一括号内 3 个及以上标签叠加（如 歪头 + 鼓腮 + 脸红）与 3 段 <...> 连续切换均完整保留不被硬截断
  const multi = readVerifiedPetSpeech({
    pushDeferred() {},
    store: {
      latestCursor: () => 1,
      range: () => [petSay([{ text: '第一段第二段第三段' }])],
    },
  }, 1, undefined, undefined, undefined, {
    figureVocab: createFigureVocabLookup(bHostDataDir),
    petSayScripts: ['【歪头 + 鼓腮 + 脸红】第一段<smug, paw, wink>第二段<love, starcast>第三段'],
  });
  assert.deepEqual(multi?.segments, [
    { text: '第一段', mood: 'shy', moodLabel: '歪头·鼓腮·脸红' },
    { text: '第二段', mood: 'happy', moodLabel: '得意·猫猫拳·眨眼' },
    { text: '第三段', mood: 'love', moodLabel: '喜欢·召唤星星' },
  ]);
});

async function activePair(t: TestContext, kind: 'dining' | 'outing') {
  const { a, b } = await fixture(t).pair({ diningCookPace: 'light' });
  a.r.invoke('neighborhood_budget_config_save', { turnOrderMode: 'mention_only', maxFollowUpsPerRound: 0 });
  const { activityId } = kind === 'dining'
    ? a.r.dining.create({ peerIds: [b.id], mode: 'cook', dishes: [{ name: '番茄炒蛋' }], ownerJoined: true })
    : a.r.outing.create({ peerIds: [b.id], place: { placeId: 'lantern-fair', name: '灯会集市', theme: 'joy',
      spots: ['花灯长廊', '灯谜架'] }, ownerJoined: true });
  await until(() => b.r[kind].snapshot().invites.some(i => i.activityId === activityId));
  b.r[kind].respond(activityId, true);
  await until(() => a.r[kind].active?.participants.some(p => p.peerId === b.id && p.status === 'joined') === true);
  await a.group(kind === 'dining' ? 'dining_step' : 'outing_depart');
  const binding = { kind, activityId };
  await until(() => !!b.r.lounge.activityRoom(binding) && b.r[kind].active?.stage === (kind === 'dining' ? 'dining' : 'exploring'));
  const room = a.r.lounge.activityRoom(binding)!;
  const next = async (p: typeof a) => {
    const index = () => p.queue.findIndex(e => e.type === 'companion.neighborhood.turn');
    await until(() => index() >= 0);
    const [event] = p.queue.splice(index(), 1);
    const rendered = event.render();
    assert.ok(rendered);
    p.r.speaker.settled(event.meta.grantId, false);
    return rendered.text;
  };
  return { a, b, room, next, binding };
}

test('活动房本轮夹菜、加菜后保留暂存发言，档案称呼和人物别名都可识别主人，真实插话仍打断', async t => {
  const { a, room, next } = await activePair(t, 'dining');
  await a.world.webUi().invoke('life', 'bond_profile_save', [{ name: '阿温' }]);
  a.world.memoryStore.add({ kind: 'person', scope: 'main', text: '主人习惯的称呼', details: { aliases: ['阿暖', '伙伴B', '阿暖'] } });
  for (const targetName of ['阿温', '阿暖', '伙伴B', '加菜']) {
    a.r.lounge.owner(room.roomId, '@小鲸鱼 试试' + targetName);
    await next(a);
    const say = targetName + '，尝尝看！';
    const status = targetName === '加菜'
      ? await a.group('dining_add_dish', { dishName: '糖拌西红柿', say })
      : await a.group('dining_action', { diningAction: 'serve_food', targetName, dishName: '番茄炒蛋', say });
    assert.match(status, /已暂存本轮发言/);
    assert.equal(room.messages.at(-1)?.role, 'system');
    if (targetName !== '加菜') assert.equal(a.r.dining.active?.actions.at(-1)?.targetPeerId, 'owner');
    a.r.speaker.end();
    assert.equal(room.messages.at(-1)?.text, say);
    assert.equal(room.messages.at(-1)?.status, 'lounge_only');
  }
  a.r.lounge.owner(room.roomId, '@小鲸鱼 再说一句');
  await next(a);
  await a.group('dining_action', { diningAction: 'toast', say: '这一句应当被打断' });
  a.r.lounge.owner(room.roomId, '@小鲸鱼 等一下');
  a.r.speaker.end();
  assert.ok(!room.messages.some(m => m.text === '这一句应当被打断'));
});

test('同游客机晚到授权和在途同步都能跨过现场动态，按原上下文结算拍照发言', async t => {
  const { a, b, room, next, binding } = await activePair(t, 'outing');
  const guest = b.r.lounge.activityRoom(binding)!;
  const receive = b.r.lounge.receive.bind(b.r.lounge);
  type Incoming = Parameters<typeof receive>[1];
  let pending: Extract<Incoming, { kind: 'grant' }> | undefined;
  t.mock.method(b.r.lounge, 'receive', (peer: string, event: Incoming) => {
    if (event.kind === 'grant') pending = event;
    else if (event.kind === 'message' && event.message.role === 'system') {
      receive(peer, { kind: 'room_sync', roomId: room.roomId, messages: [event.message] });
    } else receive(peer, event);
  });
  a.r.lounge.owner(room.roomId, '@猫猫 去拍照吗');
  await until(() => !!pending);
  a.r.lounge.activityUpdate(binding, a.id, '晚到授权前的动态', false);
  await until(() => guest.roomSeq === room.roomSeq);
  receive(a.id, pending!);
  const prompt = await next(b);
  assert.match(prompt, /去拍照吗/);
  assert.doesNotMatch(prompt, /晚到授权前的动态/);
  const say = '站在这里正好拍到灯光！';
  const result = await b.group('outing_action', { outingAction: 'photo', targetName: '大家', note: '看镜头', say });
  assert.match(result, /已暂存本轮发言/);
  await until(() => guest.roomSeq === room.roomSeq);
  assert.equal(guest.messages.at(-1)?.role, 'system');
  b.r.speaker.end();
  await until(() => room.messages.at(-1)?.text === say);
  assert.equal(room.messages.at(-1)?.authorId, b.id);
  assert.equal(room.messages.at(-1)?.rootId, pending!.grant.rootId);
});

test('自动接力只认最后一位真实发言者，授权发出后新增的系统条不会打断接话', async t => {
  const { a, b, room, next, binding } = await activePair(t, 'dining');
  a.r.invoke('neighborhood_budget_config_save', { turnOrderMode: 'round_robin', maxFollowUpsPerRound: 1 });
  a.r.lounge.owner(room.roomId, '@猫猫 说说今天的菜吧');
  await next(b);
  b.r.speaker.publish({ text: '我先尝一口' });
  b.r.speaker.end();
  b.r.transport.refreshPresence();
  await next(a);
  a.r.speaker.publish({ text: '我来盛汤' });
  a.r.speaker.end();
  await next(b);
  assert.equal(room.thinking, b.id);
  a.r.lounge.activityUpdate(binding, a.id, '碗筷摆好了', false);
  await until(() => b.r.lounge.activityRoom(binding)?.roomSeq === room.roomSeq);
  b.r.speaker.stage(room.roomId, undefined, '汤真香');
  b.r.speaker.end();
  await until(() => room.messages.at(-1)?.text === '汤真香');
  assert.equal(room.messages.at(-1)?.hop, 2);
  assert.equal(room.messages.at(-1)?.authorId, b.id);
});
