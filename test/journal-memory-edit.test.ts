import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { create, defaults } from '../src/index.ts';
import { readDayActual } from '../src/life/store.ts';
import { appendJournal, readJournal } from '../src/store.ts';
import { localParts } from '../src/time.ts';

function setupWorld(t: TestContext) {
  const dataDir = mkdtempSync(join(tmpdir(), 'cw-edit-tools-'));
  const dir = join(dataDir, 'private-companion');
  const cfg = {
    ...defaults(),
    memoryEnabled: true,
    lifeEngineEnabled: true,
    builtinLettersEnabled: true,
    proactiveEnabled: false,
    memoryCapture: false,
    builtinNeighborhoodEnabled: false,
  };
  const world = create({ dataDir, cfg, timezone: 'Asia/Shanghai', botName: '小舟', secret: () => '' } as never) as any;
  const rpc = (method: string, ...args: unknown[]) => world.webUi().invoke('life', method, args);
  t.after(async () => {
    try { await world.stop(); }
    finally { rmSync(dataDir, { recursive: true, force: true, maxRetries: 5 }); }
  });
  return { world, dir, rpc };
}

test('companion_journal 支持 write/read 带 ts、update 原地修订并保留批注关联及 WebUI 编辑', async (t) => {
  const { world, dir, rpc } = setupWorld(t);
  const ts1 = '2026-12-30T14:00:00.000Z';
  appendJournal(dir, { ts: ts1, kind: '日记', text: '旧日记正文' });

  const writeOut = await world.dispatch('companion_journal', {
    action: 'write',
    kind: '日记',
    text: '元旦。零点前四个人围着跨年大餐。',
  });
  const tsMatch = String(writeOut).match(/ts=([^\s）)]+)/);
  assert.ok(tsMatch?.[1], 'write 应返回手记 ts');
  const ts2 = tsMatch[1];

  // 先给第二篇留一条批注，确认修改正文后原 ts 不断链
  await rpc('journal_comment_add', { journalTs: ts2, text: '新年快乐！', notify: false });

  // 省略 ts 默认修改最新一篇
  const updateLatest = await world.dispatch('companion_journal', {
    action: 'update',
    text: '元旦。零点前三个人围着跨年大餐。',
  });
  assert.match(String(updateLatest), new RegExp(ts2.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  // 指定历史 ts 修改第一篇（同时可改分类）
  const updateOld = await world.dispatch('companion_journal', {
    action: 'update',
    ts: ts1,
    kind: '随笔',
    text: '修订后的旧日记',
  });
  assert.match(String(updateOld), /随笔/);

  // 面板 RPC 修改最新一篇
  const panelRes = await rpc('journal_update', {
    ts: ts2,
    kind: '元旦',
    text: '元旦。零点前三个人围着跨年大餐，暖融融的。',
  });
  assert.equal(panelRes.entry.ts, ts2);
  assert.equal(panelRes.entry.kind, '元旦');

  const rows = readJournal(dir, 10);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].ts, ts1);
  assert.equal(rows[0].kind, '随笔');
  assert.equal(rows[0].text, '修订后的旧日记');
  assert.equal(rows[1].ts, ts2);
  assert.equal(rows[1].kind, '元旦');
  assert.equal(rows[1].text, '元旦。零点前三个人围着跨年大餐，暖融融的。');

  // 批注仍然挂在原 ts 上
  const commentsRes = await rpc('journal_comments_list', { journalTs: ts2 });
  assert.equal(commentsRes.comments.length, 1);
  assert.equal(commentsRes.comments[0].text, '新年快乐！');

  // read 回执包含 ts
  const readOut = await world.dispatch('companion_journal', { action: 'read', limit: 2 });
  assert.ok(String(readOut).includes(`(ts=${ts2})`));
  assert.ok(String(readOut).includes(`(ts=${ts1})`));

  // 不存在的 ts 温和返回提示
  const miss = await world.dispatch('companion_journal', { action: 'update', ts: '1999-01-01T00:00:00.000Z', text: '无匹配' });
  assert.match(String(miss), /没找到/);
});

test('companion_remember 支持传 8 位 id 前缀原地订正记忆并记录版本历史', async (t) => {
  const { world } = setupWorld(t);
  const addOut = await world.dispatch('companion_remember', {
    kind: 'episode',
    text: '四个人一起吃了跨年饭',
    howIFelt: '热热闹闹的',
    tags: ['跨年'],
  });
  const m = String(addOut).match(/id\s+([0-9a-f-]{8})/i);
  assert.ok(m?.[1], '新建记忆应返回 8 位 id 前缀');
  const shortId = m[1];

  // 不必重复传 kind，直接按 8 位前缀订正正文与感受
  const editOut = await world.dispatch('companion_remember', {
    id: shortId,
    text: '三个人一起吃了跨年饭',
    howIFelt: '暖呼呼又踏实',
    tags: ['跨年', '聚餐'],
  });
  assert.match(String(editOut), /已修订记忆.*episode.*v2/);

  const entries = world.memoryStore.entries();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].text, '三个人一起吃了跨年饭');
  assert.equal(entries[0].kind, 'episode');
  assert.equal(entries[0].details?.howIFelt, '暖呼呼又踏实');
  assert.deepEqual(entries[0].tags, ['跨年', '聚餐']);
  assert.equal(entries[0].version, 2);
  assert.equal(entries[0].versions?.at(-1)?.reason, '伴侣工具修订');

  // 不存在的 id 返回失败对象
  const bad = await world.dispatch('companion_remember', { id: 'deadbeef', text: '不存在' });
  assert.equal(bad?.failed, true);
  assert.match(String(bad?.text || ''), /没找到/);
});

test('companion_life_log 支持 update 修订最新或指定实录并同步订正关联记忆', async (t) => {
  const { world, dir } = setupWorld(t);
  const today = localParts(new Date(), 'Asia/Shanghai').date;

  const rec1 = await world.dispatch('companion_life_log', {
    action: 'record',
    activity: '吃跨年大餐',
    note: '四个人围一桌碰杯',
    remember: true,
    howIFelt: '很开心',
  });
  const idMatch = String(rec1).match(/id\s+([0-9a-f-]{8})/i);
  assert.ok(idMatch?.[1], 'record 应返回 8 位 id');
  const id1 = idMatch[1];

  await world.dispatch('companion_life_log', {
    action: 'record',
    activity: '看窗外烟花',
    note: '零点倒数',
  });

  // 省略 id 修订当日最新一条（第二条）
  const upLatest = await world.dispatch('companion_life_log', {
    action: 'update',
    note: '零点一起倒数看烟花',
  });
  assert.match(String(upLatest), /已修订实录/);

  // 传 8 位 id 修订第一条，并同步更新关联记忆
  const upFirst = await world.dispatch('companion_life_log', {
    action: 'update',
    id: id1,
    note: '三个人围一桌碰杯',
    howIFelt: '特别温暖',
  });
  assert.match(String(upFirst), /关联记忆已同步更新/);

  const actual = readDayActual(dir, today);
  assert.equal(actual.done.length, 2);
  assert.equal(actual.done[0].note, '三个人围一桌碰杯');
  assert.equal(actual.done[1].note, '零点一起倒数看烟花');

  const linkedMem = world.memoryStore.read(actual.done[0].rememberedId!);
  assert.ok(linkedMem);
  assert.equal(linkedMem.text, '吃跨年大餐：三个人围一桌碰杯');
  assert.equal(linkedMem.details?.howIFelt, '特别温暖');

  // list 输出应带 8 位 id
  const listOut = await world.dispatch('companion_life_log', { action: 'list', date: today });
  assert.ok(String(listOut).includes(`id ${id1}`));
});
