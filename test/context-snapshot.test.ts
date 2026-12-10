import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { create } from '../src/index.ts';
import type { MemoryStore } from '../src/memory-store.ts';
import { companionDefaults } from '../src/config.ts';
import { buildContextText, contextSignature, contextTransientKey, type ContextInput } from '../src/context.ts';
import { SnapshotPusher } from '../src/snapshot.ts';
import { createInitialState } from '../src/state.ts';

function example(): ContextInput {
  const now = new Date('2026-12-01T12:04:00+08:00');
  const tz = 'Asia/Shanghai';
  const cfg = { ...companionDefaults(), agendaEnabled: false };
  const state = createInitialState(now, tz, cfg);
  state.energy = 89;
  state.agenda = [{ time: '12:12', title: '拼模型', place: '书桌' }];
  return { state, cfg, tz, now, profile: undefined, profileKey: 'main', journal: [],
    memory: { rules: [], recent: ['之前的事', '另一件事'] } };
}

test('时间跨五分钟、日程切段、精力小幅波动、措辞和最近记忆顺序变化都不重推', async () => {
  const input = example();
  const messages: string[] = [];
  const sink = new SnapshotPusher({ push: async text => messages.push(text), withdraw: async () => false });
  const push = () => sink.maybePush(contextSignature(input), buildContextText(input));
  await push();
  input.now = new Date(input.now.getTime() + 60_000);
  input.state.energy = 87;
  input.state.activity = '看窗外';
  input.state.location = '窗边';
  input.memory!.recent.reverse();
  input.memory!.conversationStats = '今天有 3 条对话（12:01–12:05）';
  await push();
  assert.equal(messages.length, 1);
  // 跨入下一日程段不再单独触发 2000 字大上下文重推（改由生活引擎时段提醒负责）
  input.now = new Date('2026-12-01T12:12:00+08:00');
  await push();
  assert.equal(messages.length, 1);
  input.memory!.recent[0] = '修正后的记忆';
  await push();
  assert.equal(messages.length, 1);
  // 下次因规矩更新等真正稳定状态变化推送时，正文自动携带最新日程、精力与近期对话
  input.memory!.rules.push('新的约定');
  await push();
  assert.equal(messages.length, 2);
  assert.match(messages[1], /今日：.*拼模型.*现在/);
  assert.match(messages[1], /精力 87/);
  assert.match(messages[1], /今天有 3 条对话/);
  assert.match(messages[1], /修正后的记忆/);
});

test('世界实测：连续记事和切换输入来源后，桌宠随下次状态刷新，规则立即同步', async t => {
  const now = Date.parse('2026-12-01T12:00:00+08:00');
  t.mock.timers.enable({ apis: ['Date'], now });
  const dir = mkdtempSync(join(tmpdir(), 'companion-context-replay-'));
  const cfg = { ...companionDefaults(), enabled: true, agendaEnabled: false, proactiveEnabled: false };
  const world = create({ id: 'chaomuwen-xishuwen', cfg, timezone: 'Asia/Shanghai', dataDir: dir, botDir: dir } as never);
  const internal = world as unknown as { memoryStore: MemoryStore; pushContext(): Promise<void> };
  const messages: string[] = [];
  t.after(async () => { await world.stop(); rmSync(dir, { recursive: true, force: true }); });
  await world.start({
    log: { info() {}, warn() {}, error() {} },
    store: { latestCursor: () => 0, range: () => [] },
    pushEvent: async (e: { type: string; text: string }) => {
      if (e.type === 'companion.context') messages.push(e.text);
      return { cursor: messages.length, contextDelivery: 'deliver' };
    },
    withdrawPending: async () => false,
  } as never);
  assert.equal(messages.length, 1);
  for (let i = 1; i <= 18; i++) {
    t.mock.timers.tick(60_000);
    const scope = i % 2 ? 'external-chat:12345' : 'desktop-pet.text';
    internal.memoryStore.appendEvent({ scope, text: '聊天' + i, source: scope });
    internal.memoryStore.add({ kind: 'fact', scope, text: '新记下的事' + i });
    internal.memoryStore.add({ kind: 'episode', scope, text: '今天的经历' + i, importance: 0.85 });
    await internal.pushContext();
  }
  assert.equal(messages.length, 1, '18 次混合记忆更新后的累计推送数');
  internal.memoryStore.add({ kind: 'rule', text: '晚上记得戴耳机' });
  await internal.pushContext();
  await internal.pushContext();
  assert.equal(messages.length, 2);
  assert.match(messages[1], /晚上记得戴耳机/);
  assert.match(messages[1], /新记下的事18/);
});

test('交接期间正在推送的旧签名不会吞掉新会话的第一份快照', async () => {
  let complete!: (cursor: number) => void;
  let calls = 0;
  const sink = new SnapshotPusher({
    push: () => ++calls === 1 ? new Promise(resolve => { complete = resolve; }) : Promise.resolve(2),
    withdraw: async () => false,
  });
  const pushing = sink.maybePush('a', 'A');
  sink.invalidate();
  complete(1);
  await pushing;
  assert.equal(await sink.maybePush('a', 'A'), true);
  assert.equal(await sink.maybePush('a', 'A'), false);
});

test('入睡、低精力、规则更新和换日分别改变指纹', () => {
  const input = example();
  let previous = contextSignature(input);
  for (const change of [
    () => { input.state.sleeping = true; }, () => { input.state.energy = 24; },
    () => { input.memory!.rules.push('重要约定'); }, () => { input.now = new Date(input.now.getTime() + 86_400_000); },
  ]) {
    change();
    const signature = contextSignature(input);
    assert.notEqual(signature, previous);
    previous = signature;
  }
});

test('旧快照撤回成功但新快照投递失败，状态回到旧值也能重试', async () => {
  const sent: string[] = [];
  const sink = new SnapshotPusher({
    push: async text => text === 'B' ? null : sent.push(text),
    withdraw: async () => true,
  });
  await sink.maybePush('a', 'A');
  await sink.maybePush('b', 'B');
  await sink.maybePush('a', 'A');
  assert.deepEqual(sent, ['A', 'A']);
});

test('一次性情绪回声出现时推送、退场变空时不重推，且精力取整后不误判跨档', async () => {
  const input = example();
  input.state.energy = 80.02;
  const messages: string[] = [];
  const sink = new SnapshotPusher({ push: async text => messages.push(text), withdraw: async () => false });
  const push = () => sink.maybePush(contextSignature(input), buildContextText(input), false, contextTransientKey(input));

  await push();
  assert.equal(messages.length, 1);

  // 精力从 80.02 掉到 79.98，四舍五入均显示 80，不应误判跨档重推。
  input.state.energy = 79.98;
  await push();
  assert.equal(messages.length, 1);

  // 出现情绪回声触发一次推送；同一条回声重复检查不重推。
  input.memory!.echo = '他这次说「舒服」；上次是因为逛夜市';
  await push();
  assert.equal(messages.length, 2);
  await push();
  assert.equal(messages.length, 2);

  // 情绪回声自然退场变空，不触发二次重推。
  input.memory!.echo = undefined;
  await push();
  assert.equal(messages.length, 2);

  // 稍后出现新的待复核话头，仍能正常触发。
  input.memory!.followup = '记得问问猫猫新衣服合不合身';
  await push();
  assert.equal(messages.length, 3);
});

test('重启防重推：内容不变不重复发上下文，会话交接或事件流重置后重新同步', async (t) => {
  const now = Date.parse('2026-12-01T12:00:00+08:00');
  t.mock.timers.enable({ apis: ['Date'], now });
  const dir = mkdtempSync(join(tmpdir(), 'companion-context-restart-'));
  t.after(() => { rmSync(dir, { recursive: true, force: true }); });
  const cfg = { ...companionDefaults(), enabled: true, agendaEnabled: false, proactiveEnabled: false };

  let cursor = 0;
  const messages: string[] = [];
  const makeHost = (withdraw = false) => ({
    log: { info() {}, warn() {}, error() {} },
    store: { latestCursor: () => cursor, range: () => [], get: () => undefined },
    pushEvent: async (e: { type: string; text: string }) => {
      cursor += 1;
      if (e.type === 'companion.context') messages.push(e.text);
      return { cursor, contextDelivery: 'deliver' };
    },
    withdrawPending: async () => withdraw,
  });

  // 首次启动：应推 1 次。
  const world1 = create({ id: 'chaomuwen-xishuwen', cfg, timezone: 'Asia/Shanghai', dataDir: dir, botDir: dir } as never);
  await world1.start(makeHost() as never);
  assert.equal(messages.length, 1);
  await world1.stop();

  // 内容无变化直接重启：不应重推。
  const world2 = create({ id: 'chaomuwen-xishuwen', cfg, timezone: 'Asia/Shanghai', dataDir: dir, botDir: dir } as never);
  await world2.start(makeHost() as never);
  assert.equal(messages.length, 1, '内容不变重启不应重复推送上下文');

  // 会话交接后重启：应重新推送首份上下文。
  world2.onHandoffEnded?.();
  await world2.stop();
  const world3 = create({ id: 'chaomuwen-xishuwen', cfg, timezone: 'Asia/Shanghai', dataDir: dir, botDir: dir } as never);
  await world3.start(makeHost() as never);
  assert.equal(messages.length, 2, '会话交接后应重新同步上下文');
  await world3.stop();

  // 模拟事件流被清空重置（latestCursor 归零）：重启应重新推送。
  cursor = 0;
  const world4 = create({ id: 'chaomuwen-xishuwen', cfg, timezone: 'Asia/Shanghai', dataDir: dir, botDir: dir } as never);
  await world4.start(makeHost(true) as never);
  assert.equal(messages.length, 3, '事件流游标回退后应重新同步上下文');
  // 退出时若刚入队的上下文被撤回（尚未送达会话），应回滚指纹并在下次启动补发。
  await world4.stop();
  const world5 = create({ id: 'chaomuwen-xishuwen', cfg, timezone: 'Asia/Shanghai', dataDir: dir, botDir: dir } as never);
  await world5.start(makeHost(false) as never);
  assert.equal(messages.length, 4, '退出时被撤回的未送达上下文应在下次启动补发');
  await world5.stop();
});

test('规矩、心底默契与最近记忆条数配置项均可精确控制进上下文内容', async (t) => {
  const now = Date.parse('2026-12-01T12:00:00+08:00');
  t.mock.timers.enable({ apis: ['Date'], now });
  const dir = mkdtempSync(join(tmpdir(), 'companion-context-cfg-'));
  t.after(() => { rmSync(dir, { recursive: true, force: true }); });
  const cfg = {
    ...companionDefaults(),
    enabled: true,
    agendaEnabled: false,
    proactiveEnabled: false,
    memoryNotesInPrompt: 0,
    selfBeliefsInPrompt: 0,
    recentMemoryInPrompt: 0,
  };
  const world = create({ id: 'chaomuwen-xishuwen', cfg, timezone: 'Asia/Shanghai', dataDir: dir, botDir: dir } as never);
  const internal = world as unknown as { memoryStore: MemoryStore };
  internal.memoryStore.add({ kind: 'rule', text: '晚上十一点后不要吵闹' });
  internal.memoryStore.add({ kind: 'self', text: '我是老大身边的靠谱小搭档', scope: 'main', importance: 0.9 });
  internal.memoryStore.add({ kind: 'fact', text: '老大喜欢喝冰美式', scope: 'main', importance: 0.8 });

  const messages: string[] = [];
  await world.start({
    log: { info() {}, warn() {}, error() {} },
    store: { latestCursor: () => messages.length, range: () => [] },
    pushEvent: async (e: { type: string; text: string }) => {
      if (e.type === 'companion.context') messages.push(e.text);
      return { cursor: messages.length, contextDelivery: 'deliver' };
    },
    withdrawPending: async () => false,
  } as never);
  await world.stop();

  assert.equal(messages.length, 1);
  assert.doesNotMatch(messages[0], /规则（必须遵守）/);
  assert.doesNotMatch(messages[0], /心底默契：/);
  assert.doesNotMatch(messages[0], /最近（按时间，可能跨天）：/);
});
