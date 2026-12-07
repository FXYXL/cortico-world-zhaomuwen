import assert from 'node:assert/strict';
import test from 'node:test';
import { CompanionWorld } from '../src/world.ts';
import { evaluate } from '../src/proactive.ts';
import { companionDefaults } from '../src/config.ts';
import { createInitialState } from '../src/state.ts';

test('冷启动和增量扫描都能从密集插件通知中认出最后一次直接聊天', () => {
  const now = new Date('2026-12-01T12:00:00+08:00');
  const chatAt = +now - 5 * 60_000;
  const msg = { source: 'another-world', senderKey: 'owner', type: 'chat.message', origin: 'external', text: '你好',
    meta: { role: 'user' }, ts: new Date(chatAt).toISOString() };
  const events = [msg, ...Array.from({ length: 600 }, () => ({
    ...msg, source: 'clock', type: 'clock.tick', text: '[12:00] 定时更新', ts: now.toISOString(),
  }))].map((e, i) => ({ ...e, cursor: i + 1, contextDelivery: 'deliver' }));
  const world = Object.create(CompanionWorld.prototype);
  world.lastUserCursor = null;
  world.lastUserAt = null;
  world.host = { store: { latestCursor: () => events.length,
    range: ({ fromCursor = 1, toCursor = events.length, limit = Infinity }) =>
      events.filter(e => e.cursor >= fromCursor && e.cursor <= toCursor).slice(-limit) } };
  assert.equal(world.probeLastUser(+now), chatAt);
  const later = +now + 11 * 60_000;
  events.push({ ...msg, cursor: events.length + 1, ts: new Date(later).toISOString(),
    contextDelivery: 'archive-only', meta: { role: 'user', kind: 'notification' } } as typeof events[number]);
  const cfg = { ...companionDefaults(), proactiveEnabled: true, idleGateMin: 15 };
  const state = createInitialState(now, 'Asia/Shanghai', cfg);
  const gate = (at: number) => evaluate({ cfg, state: { ...state, proactiveDueAt: null }, now: new Date(at),
    tz: 'Asia/Shanghai', lastUserAt: world.probeLastUser(at), countToday: 0 });
  assert.equal(gate(+now).code, 'idle');
  assert.equal(gate(later).ok, true);
  events.push({ ...msg, cursor: events.length + 1, ts: new Date(later).toISOString(), contextDelivery: 'deliver' });
  assert.equal(gate(later).code, 'idle');
});
