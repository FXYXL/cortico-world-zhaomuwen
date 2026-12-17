import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { companionDefaults } from '../src/config.ts';
import { buildContextText } from '../src/context.ts';
import { create, defaults } from '../src/index.ts';
import { createInitialState } from '../src/state.ts';

function makeWorld(extraCfg: Record<string, unknown> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'companion-budget-'));
  const w = create({
    id: 'chaomuwen-xishuwen',
    cfg: { ...defaults(), enabled: true, proactiveEnabled: false, memoryCapture: false, ...extraCfg },
    timezone: 'Asia/Shanghai',
    botName: 'coo',
    botDir: dir,
    packageDir: dir,
    dataDir: dir,
    repoRoot: dir,
    secret: () => '',
    storeSecret: () => {},
    persist: () => {},
    restart: async () => {},
  } as never) as unknown as {
    tools: () => Array<{ name: string; handler: (args: Record<string, unknown>) => Promise<unknown> }>;
    memoryStore: { add: (input: Record<string, unknown>) => { id: string } };
  };
  return { dir, w };
}

test('工具按静态配置开关暴露：维护工具默认隐藏，整理与空闲随对应模块开关稳定注册', (t) => {
  const { dir, w } = makeWorld();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const names = w.tools().map((x) => x.name);
  assert.ok(!names.includes('companion_memory'));
  assert.ok(!names.includes('companion_proactive'));
  assert.ok(!names.includes('companion_agenda'));
  assert.ok(!names.includes('companion_memory_read'));
  assert.ok(!names.includes('companion_memory_timeline'));
  assert.ok(names.includes('companion_consolidate'));
  assert.ok(names.includes('companion_idle_decide'));
  assert.ok(names.includes('companion_recall'));
  assert.ok(names.includes('companion_life_plan'));

  const { dir: dirOff, w: wOff } = makeWorld({
    memoryEnabled: false,
    lifeEngineEnabled: false,
    idleActivitiesEnabled: false,
  });
  t.after(() => rmSync(dirOff, { recursive: true, force: true }));
  const offNames = wOff.tools().map((x) => x.name);
  assert.ok(!offNames.includes('companion_recall'));
  assert.ok(!offNames.includes('companion_remember'));
  assert.ok(!offNames.includes('companion_consolidate'));
  assert.ok(!offNames.includes('companion_idle_decide'));
  assert.ok(!offNames.includes('companion_life_plan'));
  assert.ok(!offNames.includes('companion_todo'));
});

test('companion_recall 合并后同时支持 search、read 与 timeline', async (t) => {
  const { dir, w } = makeWorld();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const added = w.memoryStore.add({
    kind: 'fact',
    text: '老大喜欢喝无糖冰美式',
    scope: 'main',
    subjectKey: 'coffee-pref',
  });
  const recall = w.tools().find((x) => x.name === 'companion_recall');
  assert.ok(recall);

  const searchRes = String(await recall.handler({ query: '冰美式' }));
  assert.match(searchRes, /无糖冰美式/);

  const readRes = String(await recall.handler({ action: 'read', id: added.id }));
  assert.match(readRes, /版本历史/);
  assert.match(readRes, /无糖冰美式/);

  const timelineRes = String(await recall.handler({ action: 'timeline', subjectKey: 'coffee-pref' }));
  assert.match(timelineRes, /v1/);
  assert.match(timelineRes, /无糖冰美式/);
});

test('companion_life_plan 的 split 支持复用 items 参数', async (t) => {
  const { dir, w } = makeWorld();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const planTool = w.tools().find((x) => x.name === 'companion_life_plan');
  assert.ok(planTool);

  await planTool.handler({
    action: 'plan',
    date: '2026-12-20',
    items: [
      { start: '00:00', end: '08:00', activity: '睡觉', category: 'sleep' },
      { start: '08:00', end: '18:00', activity: '白天安排', category: 'personal' },
      { start: '18:00', end: '24:00', activity: '晚间休息', category: 'personal' },
    ],
  });
  const splitRes = String(await planTool.handler({
    action: 'split',
    date: '2026-12-20',
    start: '08:00',
    end: '18:00',
    items: [
      { start: '08:00', end: '12:00', activity: '上午看书', category: 'personal' },
      { start: '12:00', end: '18:00', activity: '下午散步', category: 'outing' },
    ],
  }));
  assert.match(splitRes, /拆细为 2 段/);
});

test('陪伴上下文精简前缀并按 contextRulesMaxChars 截断过长规则', () => {
  const longRules = [
    '规则一：'.padEnd(120, '甲'),
    '规则二：'.padEnd(120, '乙'),
    '规则三：'.padEnd(120, '丙'),
  ];
  const cfg = { ...companionDefaults(), contextRulesMaxChars: 150 };
  const now = new Date('2026-12-16T12:00:00+08:00');
  const text = buildContextText({
    state: createInitialState(now, 'Asia/Shanghai', cfg),
    profile: undefined,
    profileKey: 'main',
    journal: [],
    cfg,
    tz: 'Asia/Shanghai',
    now,
    memory: {
      rules: longRules,
      echo: '有点开心',
      recalled: ['上次聊过海边'],
      followup: '周末去不去逛街',
      recent: ['今天一起喝了奶茶'],
    },
  });
  const ruleLine = text.split('\n').find((line) => line.startsWith('规则：')) ?? '';
  assert.ok(ruleLine.length > 0);
  assert.ok(ruleLine.length <= 150 + '规则：'.length);
  assert.ok(ruleLine.endsWith('…'));
  assert.match(text, /情绪回声：有点开心/);
  assert.match(text, /相关旧事：上次聊过海边/);
  assert.match(text, /待复核话头：周末去不去逛街/);
  assert.match(text, /最近：今天一起喝了奶茶/);
});
