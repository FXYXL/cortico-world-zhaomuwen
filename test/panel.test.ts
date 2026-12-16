import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { create, defaults } from '../src/index.ts';
import { COMPANION_CONFIG_GROUPS } from '../src/config.ts';
import { appendJournal } from '../src/store.ts';

function world(extraCfg: Record<string, unknown> = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'companion-panel-'));
  return create({
    id: 'chaomuwen-xishuwen',
    cfg: { ...defaults(), enabled: true, ...extraCfg },
    timezone: 'Asia/Shanghai',
    botName: 'coo',
    botDir: dataDir,
    packageDir: dataDir,
    dataDir,
    repoRoot: dataDir,
    secret: () => '',
    storeSecret: () => {},
    persist: () => {},
    restart: async () => {},
  } as never) as unknown as {
    memoryStore: { add: (input: Record<string, unknown>) => unknown };
    dataDir: string;
    invokeMemoryPanel: (panel: string, method: string, args: unknown[]) => Promise<Record<string, unknown>>;
    decideProactive: (...args: unknown[]) => Record<string, unknown>;
    webUi: () => { panels: Array<{ id: string; title: string }> };
    tools: () => Array<{ name: string; handler: (args: Record<string, unknown>) => Promise<{ text?: string; failed?: boolean }> }>;
  };
}

const person = {
  kind: 'person',
  text: '爸爸（父女）：称呼：主人；偏好：喜欢安静。',
  details: { personId: 'main', relationLabel: '父女', preferences: ['喜欢安静'], closeness: 0.8 },
  importance: 0.9,
};
const episode = {
  kind: 'episode',
  text: '今天一起看了《五分钟学会做白饭》。',
  details: { userEmotion: { label: '开心', intensity: 0.7 } },
  importance: 0.7,
};

test('dashboard 返回此刻/关系/模型/时间线', async () => {
  const w = world();
  w.memoryStore.add(person);
  w.memoryStore.add(episode);
  const dash = await w.invokeMemoryPanel('life', 'dashboard', []);
  assert.equal((dash.now as Record<string, unknown>).date.length, 10);
  assert.ok((dash.relationship as Record<string, unknown>).daysTogether >= 1);
  assert.ok(Array.isArray(dash.model));
  assert.ok((dash.model as unknown[]).length >= 1);
  const model = dash.model as Array<Record<string, unknown>>;
  const evidence = model.flatMap((item) => item.evidenceRecords as Array<Record<string, unknown>>);
  assert.ok(evidence.some((record) => record.text === person.text));
  assert.ok(Array.isArray(dash.timeline));
  assert.ok(Array.isArray(dash.mind));
  assert.ok(Array.isArray((dash.relationship as Record<string, unknown>).notes));
  assert.equal(typeof (dash.now as Record<string, unknown>).moodLabel, 'string');
  assert.equal((dash.memory as Record<string, unknown>).records, 2);
});

test('dashboard 不只返回前五篇日记，长正文完整保留', async () => {
  const w = world();
  const longText = `完整日记正文：${'这段文字不应被省略或裁短。'.repeat(25)}`;
  for (let i = 0; i < 7; i += 1) {
    appendJournal(w.dataDir, {
      ts: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(), kind: '日常', text: `${i}:${longText}`,
    });
  }
  const dash = await w.invokeMemoryPanel('life', 'dashboard', []);
  const journal = dash.journal as Array<Record<string, unknown>>;
  assert.equal(journal.length, 7);
  assert.equal(journal[0]?.text, `0:${longText}`);
  assert.equal(journal.at(-1)?.text, `6:${longText}`);
});

test('心理活动接口可返回完整保留范围内的500条记录', async () => {
  const w = world();
  const path = join(w.dataDir, 'mind.jsonl');
  const entries = Array.from({ length: 320 }, (_, i) => JSON.stringify({
    ts: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
    type: 'memory', summary: `事件${i}：${'完整心理活动正文。'.repeat(20)}`, refs: { index: i },
  }));
  writeFileSync(path, `${entries.join('\n')}\n`, 'utf8');
  const result = await w.invokeMemoryPanel('life', 'mind', [500]);
  const events = result.events as Array<Record<string, unknown>>;
  assert.equal(events.length, 320);
  assert.match(String(events[0]?.summary), /事件319：/);
  assert.match(String(events.at(-1)?.summary), /事件0：/);
  assert.equal((events[0]?.refs as Record<string, unknown>).index, 319);
});

test('心理记忆事件关联完整记忆原文，旧日志摘要截短也能补全', async () => {
  const w = world();
  const fullText = `一条完整的关系记忆：${'面板应从记忆 ID 展开完整正文。'.repeat(15)}`;
  const added = w.memoryStore.add({ ...person, text: fullText }) as { id: string };
  const event = {
    ts: new Date().toISOString(),
    type: 'memory',
    summary: `记住 person：${fullText.slice(0, 40)}`,
    refs: { memoryId: added.id, kind: 'person' },
  };
  writeFileSync(join(w.dataDir, 'mind.jsonl'), `${JSON.stringify(event)}\n`, 'utf8');
  const result = await w.invokeMemoryPanel('life', 'mind', [500]);
  const events = result.events as Array<Record<string, unknown>>;
  assert.equal(events[0]?.memoryText, fullText);
  assert.equal(events[0]?.memoryKind, 'person');
});

test('constellation 返回节点/边，并且包含人物节点', async () => {
  const w = world();
  w.memoryStore.add(person);
  w.memoryStore.add(episode);
  w.memoryStore.add({ ...episode, text: '第二件事', details: {}, tags: ['日常'] });
  const graph = await w.invokeMemoryPanel('life', 'constellation', []);
  const nodes = graph.nodes as Array<Record<string, unknown>>;
  const edges = graph.edges as Array<Record<string, unknown>>;
  assert.equal(nodes.length, 3);
  assert.ok(nodes.some((node) => node.kind === 'person'));
  assert.ok(Array.isArray(edges));
  assert.equal(graph.total, 3);
});

test('search 全库返回全文/标签/重要度，供新面板展示', async () => {
  const w = world();
  w.memoryStore.add({ ...episode, text: '今天一起加班到很晚，他说有点累。', tags: ['工作', '加班'], importance: 0.82 });
  const result = await w.invokeMemoryPanel('life', 'search', ['加班', '*', 50]);
  const hits = result.hits as Array<Record<string, unknown>>;
  assert.equal(hits.length, 1);
  assert.match(String(hits[0].text), /加班/);
  assert.equal(hits[0].importance, 0.82);
  assert.deepEqual(hits[0].tags, ['工作', '加班']);
});

test('records 按类型筛选并分页返回完整正文、感受、情绪与未完成约定', async () => {
  const w = world();
  const longText = `她自己想到的一段完整记录：${'这段内容应该在面板中完整显示。'.repeat(18)}`;
  w.memoryStore.add({ kind: 'episode', text: longText, tags: ['musing'], details: { howIFelt: '有一点想念，也觉得安心。' } });
  w.memoryStore.add({ kind: 'episode', text: '另一条胡思乱想。', tags: ['musing'] });
  w.memoryStore.add({ kind: 'episode', text: '用户今天很开心。', details: { userEmotion: { label: '开心', cause: '完成了一件事', intensity: 0.8 } } });
  w.memoryStore.add({ kind: 'thread', text: '答应一起看海', details: { what: '一起看海', status: 'open', due: '天气暖和时' } });

  const musings = await w.invokeMemoryPanel('life', 'records', [1, 0, 'musing']);
  assert.equal(musings.total, 2);
  assert.equal(musings.hasMore, true);
  const secondPage = await w.invokeMemoryPanel('life', 'records', [1, 1, 'musing']);
  assert.equal((secondPage.records as Array<Record<string, unknown>>).length, 1);
  const allMusings = await w.invokeMemoryPanel('life', 'records', [10, 0, 'musing']);
  const longRecord = (allMusings.records as Array<Record<string, unknown>>).find((record) => record.text === longText);
  assert.ok(longRecord);
  assert.equal((longRecord.details as Record<string, unknown>).howIFelt, '有一点想念，也觉得安心。');

  const feelings = await w.invokeMemoryPanel('life', 'records', [10, 0, 'felt']);
  assert.equal(feelings.total, 1);
  const emotions = await w.invokeMemoryPanel('life', 'records', [10, 0, 'user-emotion']);
  assert.equal(emotions.total, 1);
  const promises = await w.invokeMemoryPanel('life', 'records', [10, 0, 'promises']);
  assert.equal(promises.total, 1);
  assert.equal((promises.records as Array<Record<string, unknown>>)[0].kind, 'thread');
});

test('merges 返回合并摘要，供新面板撤销', async () => {
  const w = world();
  const added = w.memoryStore.add({
    ...episode,
    text: '两条原文合并成的一条摘要。',
    tags: ['merge'],
    details: { merged: true, mergedCount: 2, mergedFrom: ['a', 'b'] },
  }) as { id: string };
  const result = await w.invokeMemoryPanel('life', 'merges', []);
  const merges = result.merges as Array<Record<string, unknown>>;
  assert.equal(merges.length, 1);
  assert.equal(merges[0].id, added.id);
  assert.equal(merges[0].count, 2);
});

test('WebUI 与工具只暴露本 fork 保留的生活和记忆功能', () => {
  const w = world();
  const panels = w.webUi().panels as Array<{ id: string; getMethods?: string[] }>;
  assert.deepEqual(panels.map((panel) => panel.id), ['life', 'settings']);
  assert.ok(panels.find((panel) => panel.id === 'life')?.getMethods?.includes('records'));
  assert.deepEqual((w.webUi() as { config?: unknown[] }).config, []);
  const names = w.tools().map((tool) => tool.name);
  assert.ok(names.includes('companion_state'));
  assert.ok(names.includes('companion_remember'));
  assert.ok(names.includes('companion_recall'));
  assert.ok(!names.includes('companion_memory'));
  assert.ok(!names.includes('companion_proactive'));
  const maintNames = world({ exposeMaintenanceTools: true }).tools().map((tool) => tool.name);
  assert.ok(maintNames.includes('companion_memory'));
  assert.ok(maintNames.includes('companion_proactive'));
});

test('decideProactive 返回效用 terms 和 threshold', () => {
  const w = world();
  const result = w.decideProactive(
    { key: 'thread', text: '答应过的事', salience: 0.8, source: 'thread' },
    new Date('2026-11-10T15:00:00+08:00'),
    { busy: false, minutesSinceUser: 300 },
  );
  assert.equal(result.mode, 'utility');
  assert.ok(Array.isArray(result.terms));
  assert.ok((result.terms as unknown[]).length >= 2);
  assert.equal(typeof result.threshold, 'number');
});


test('设置页只读取当前声明的字段', async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'coo-settings-'));
  const cfg = { ...defaults() };
  const w = create({ id: 'chaomuwen-xishuwen', cfg, timezone: 'Asia/Shanghai', botDir: dataDir, dataDir, repoRoot: dataDir,
    secret: () => '', persist: (patch: Partial<typeof cfg>) => Object.assign(cfg, patch) } as never) as any;
  t.after(() => { w.memoryStore.close(); rmSync(dataDir, { recursive: true, force: true }); });
  const fields = await w.webUi().invoke('settings', 'fields', []);
  const groups = COMPANION_CONFIG_GROUPS;
  const paths = groups.flatMap((g: any) => Object.keys(g.schema.properties));
  assert.deepEqual(fields.map((f: any) => f.path).sort(), paths.sort());
  assert.deepEqual(w.webUi().config, []);
  assert.equal(new Set(paths).size, paths.length);
});
