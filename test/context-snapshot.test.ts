import assert from 'node:assert/strict';
import { test } from 'node:test';
import { companionDefaults } from '../src/config.ts';
import { buildContextText, contextSignature, type ContextInput } from '../src/context.ts';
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

test('时间跨五分钟、精力小幅波动、措辞和最近记忆顺序变化都不重推', async () => {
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
  input.now = new Date('2026-12-01T12:12:00+08:00');
  await push();
  assert.equal(messages.length, 2);
  assert.match(messages[1], /今日：.*拼模型.*现在/);
  assert.match(messages[1], /精力 87/);
  assert.match(messages[1], /今天有 3 条对话/);
  input.memory!.recent[0] = '修正后的记忆';
  await push();
  assert.equal(messages.length, 3);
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
