import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

import { companionDefaults } from '../src/config.ts';
import { buildContextBreakdown, buildContextText, type ContextInput } from '../src/context.ts';
import type { MemoryStore } from '../src/memory-store.ts';
import { createInitialState, type CompanionState } from '../src/state.ts';
import type { ContextPreviewPayload } from '../src/webui/api/types.ts';
import { CompanionWorld } from '../src/world.ts';

const tz = 'Asia/Shanghai';
const now = new Date('2026-12-01T12:04:00+08:00');

function expectedTokens(text: string) {
  const weight = Array.from(text, (char) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Hangul}]/u.test(char) ? 65 : 28);
  return Math.ceil(weight.reduce((sum, n) => sum + n, 0) / 100);
}

test('上下文拆分与投递正文一致，逐段统计字数和估算 token，全文计入换行', () => {
  const cfg = { ...companionDefaults(), agendaEnabled: false };
  const input: ContextInput = {
    cfg, tz, now, state: createInitialState(now, tz, cfg), profile: undefined, profileKey: 'main',
    journal: [{ ts: now.toISOString(), kind: '随笔', text: '今天读完了那本书。' }],
    memory: {
      rules: ['晚上轻声说话', '先问再安排'],
      model: '【我对他的理解】\n- 偏好：喜欢安静。',
      selfBeliefs: ['先听他说完'],
      working: '一起挑了新书',
      echo: '有点期待',
      recalled: ['上次也去了书店'],
      followup: '周五还去吗',
      recent: ['约在 A 区 12:30 见面', '练习了あ和한的读音'],
    },
  };
  const result = buildContextBreakdown(input);
  assert.equal(result.text, buildContextText(input));
  assert.deepEqual(result.sections.map((s) => s.key), [
    'header', 'rules', 'userModel', 'selfBeliefs', 'today', 'echo', 'recalled', 'followup', 'recent', 'journal',
  ]);
  assert.equal(result.sections.map((s) => s.text).join('\n'), result.text);
  for (const section of result.sections) {
    assert.ok(section.text.trim());
    assert.equal(section.chars, section.text.length, section.key);
    assert.equal(section.estTokens, expectedTokens(section.text), section.key);
  }
  assert.equal(result.totalChars, result.text.length);
  assert.equal(result.estTokens, expectedTokens(result.text));
  const minimal = buildContextBreakdown({ ...input, journal: [], memory: { rules: [], recent: [] } });
  assert.deepEqual(minimal.sections.map((s) => s.key), ['header']);
});

async function startWorld(t: TestContext) {
  t.mock.timers.enable({ apis: ['Date'], now: now.getTime() });
  const dir = mkdtempSync(join(tmpdir(), 'companion-preview-'));
  const cfg = {
    ...companionDefaults(), enabled: true, agendaEnabled: false, proactiveEnabled: false,
    memoryEnabled: true, userModelInPrompt: true, recentMemoryInPrompt: 2,
  };
  const world = new CompanionWorld({
    id: 'chaomuwen-xishuwen', cfg, timezone: tz, dataDir: dir, botDir: dir,
    persist: (patch: Record<string, unknown>) => Object.assign(cfg, patch),
  } as never);
  t.after(async () => {
    await world.stop();
    rmSync(dir, { recursive: true, force: true });
  });
  const events: string[] = [];
  await world.start({
    log: { info() {}, warn() {}, error() {} },
    store: { latestCursor: () => 0, range: () => [] },
    pushEvent: async (event: { type: string }) => {
      events.push(event.type);
      return { cursor: events.length, contextDelivery: 'deliver' };
    },
    withdrawPending: async () => false,
  } as never);
  const internal = world as unknown as {
    memoryStore: MemoryStore;
    state: CompanionState;
    userModelCache: unknown;
  };
  internal.memoryStore.add({ kind: 'rule', text: '晚上轻声说话' });
  internal.memoryStore.add({
    kind: 'person', text: '称呼：小林', details: { preferences: ['喜欢无糖红茶'] },
  });
  internal.memoryStore.add({ kind: 'fact', text: '新书放在了窗边' });
  const invoke = world.webUi().invoke!;
  const preview = async () => await invoke('life', 'context_preview', []) as ContextPreviewPayload;
  return { internal, events, invoke, preview };
}

test('连续预览返回完整区块和推导条目，不推送事件、不改变状态或缓存', async (t) => {
  const { internal, events, preview } = await startWorld(t);
  assert.ok(events.includes('companion.context'));
  const pushed = [...events];
  const state = structuredClone(internal.state);
  const records = structuredClone(internal.memoryStore.entries());
  const cache = internal.userModelCache;
  const result = await preview();
  assert.deepEqual(await preview(), result);
  assert.deepEqual(events, pushed);
  assert.deepEqual(internal.state, state);
  assert.deepEqual(internal.memoryStore.entries(), records);
  assert.equal(internal.userModelCache, cache);
  assert.equal(result.lastContextCursor, state.lastContextCursor);
  assert.deepEqual(result.sections.map((s) => s.key), ['header', 'rules', 'userModel', 'recent']);
  assert.equal(result.sections.map((s) => s.text).join('\n'), result.text);
  assert.match(result.text, /^【朝暮温 · 夕拾此刻】/);
  assert.match(result.text, /晚上轻声说话/);
  assert.match(result.text, /新书放在了窗边/);
  assert.equal(result.configSummary.recentMemoryInPrompt, 2);
  assert.deepEqual(result.ignoredUserModelKeys, []);
  assert.deepEqual(result.userModelItems.map((item) => item.key), ['identity', 'preference']);
  for (const item of result.userModelItems) {
    assert.equal(item.ignored, false);
    assert.ok(item.confidence > 0 && item.confidence <= 1);
    assert.ok(result.text.includes(item.text));
  }
});

test('忽略后正文立即移除对应条目，单项恢复和恢复全部均即时生效', async (t) => {
  const { invoke, preview } = await startWorld(t);
  const before = await preview();
  const item = before.userModelItems.find((entry) => entry.key === 'preference');
  assert.ok(item && before.text.includes(item.text));
  const toggle = (ignored: boolean) => invoke('life', 'user_model_toggle_ignore', [{ key: item.key, ignored }]);
  await toggle(true);
  const ignored = await preview();
  assert.ok(!ignored.text.includes(item.text));
  assert.deepEqual(ignored.ignoredUserModelKeys, [item.key]);
  assert.deepEqual(ignored.userModelItems.find((entry) => entry.key === item.key), { ...item, ignored: true });
  await toggle(false);
  assert.deepEqual(await preview(), before);
  await toggle(true);
  await invoke('life', 'user_model_toggle_ignore', [{ key: 'identity', ignored: true }]);
  const allIgnored = await preview();
  assert.ok(allIgnored.userModelItems.every((entry) => entry.ignored));
  assert.ok(!allIgnored.sections.some((section) => section.key === 'userModel'));
  await invoke('life', 'user_model_reset_ignores', []);
  assert.deepEqual(await preview(), before);
});

test('记忆库此刻上下文（life 面板）可直接调用 fields 和 save 读写上下文注入配置，且拦截非白名单设置', async (t) => {
  const { invoke, preview } = await startWorld(t);
  const all = await invoke('life', 'fields', []) as Array<{ key: string; group: string; path: string; value: unknown }>;
  const recentField = all.find((item) => item.key === 'recentMemoryInPrompt');
  const nbField = all.find((item) => item.key === 'builtinNeighborhoodEnabled');
  assert.ok(recentField && nbField);
  assert.equal(recentField.value, 2);
  const saved = await invoke('life', 'save', [[{
    group: recentField.group,
    values: { [recentField.path]: 4, [nbField.path]: true },
  }]]) as { saved: number };
  assert.equal(saved.saved, 1);
  assert.equal((await preview()).configSummary.recentMemoryInPrompt, 4);
  const refreshed = await invoke('life', 'fields', []) as Array<{ key: string; value: unknown }>;
  assert.equal(refreshed.find((item) => item.key === 'builtinNeighborhoodEnabled')?.value, false);
});
