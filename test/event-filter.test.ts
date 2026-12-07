import assert from 'node:assert/strict';
import test from 'node:test';

import { isHumanEvent, scopeOfEvent } from '../src/event-filter.ts';

const base = {
  origin: 'external',
  source: 'another-world',
  type: 'chat.message',
  senderKey: 'owner',
  text: '晚上好',
  meta: { role: 'user', direction: 'incoming' },
};

test('只放行有结构化凭据的人类输入', () => {
  assert.equal(isHumanEvent(base), true);
  assert.equal(isHumanEvent({ ...base, origin: 'internal' }), false);
  assert.equal(isHumanEvent({ ...base, senderKey: 'desktop-pet.self' }), false);
  assert.equal(isHumanEvent({ ...base, senderKey: 'desktop-pet.touch' }), false);
  assert.equal(isHumanEvent({ ...base, source: 'persona' }), false);
  assert.equal(isHumanEvent({ ...base, source: 'console' }), false);
  assert.equal(isHumanEvent({ ...base, text: '[系统] 已连接' }), false);
  assert.equal(isHumanEvent({ ...base, text: '[notice/notify/input_status] {"x":1}' }), false);
  assert.equal(isHumanEvent({ ...base, meta: { kind: 'activity' } }), false);
  assert.equal(isHumanEvent({ ...base, meta: { kind: 'delivered' } }), false);
  assert.equal(isHumanEvent({ ...base, meta: { role: 'assistant' } }), false);
  assert.equal(isHumanEvent({ ...base, type: 'clock.tick' }), false);
  assert.equal(isHumanEvent({ ...base, text: '   ' }), false);
});

test('桌宠世界只认打字/语音/聊天', () => {
  const pet = { origin: 'external', source: 'desktop-pet', text: '主人: 在吗' };
  assert.equal(isHumanEvent({ ...pet, senderKey: 'desktop-pet.text' }), true);
  assert.equal(isHumanEvent({ ...pet, senderKey: 'desktop-pet.voice' }), true);
  assert.equal(isHumanEvent({ ...pet, senderKey: 'desktop-pet.self' }), false);
  assert.equal(isHumanEvent({ ...pet, senderKey: '' }), false);
});

test('手机端真实输入仍能进入记忆', () => {
  const app = { origin: 'external', source: 'milkcoo-app', text: '记一下', meta: {} };
  assert.equal(isHumanEvent(app), true);
  assert.equal(isHumanEvent({ ...app, type: 'clock.tick' }), false);
});

test('跨插件通知、回执和时间戳不会变成人类消息', () => {
  const event = { origin: 'external', source: 'another-world', senderKey: 'operator', text: '[08:30] 有新的动态' };
  assert.equal(isHumanEvent({ ...event, type: 'clock.tick' }), false);
  assert.equal(isHumanEvent({ ...event, type: 'chat.message' }), false);
  assert.equal(isHumanEvent({ ...event, type: 'chat.message', meta: { role: 'user', direction: 'incoming' } }), true);
  assert.equal(isHumanEvent({ ...event, type: 'chat.message', meta: { role: 'user', direction: 'outgoing' } }), false);
  assert.equal(isHumanEvent({ ...event, type: 'chat.message', tags: ['speak'], meta: { role: 'user' } }), false);
});

test('不同输入端统一写入主人的记忆空间', () => {
  assert.equal(scopeOfEvent({ senderKey: 'owner', source: 'desktop-pet' }), 'main');
  assert.equal(scopeOfEvent({ source: 'another-world' }), 'main');
});
