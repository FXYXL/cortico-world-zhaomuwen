import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { createSnapshotBackup, exportAssetBundle } from '../src/backup.ts';
import { companionDefaults } from '../src/config.ts';
import { buildLettersEnvLine, type LetterView } from '../src/life/letters.ts';
import { appendJournal, journalPath, writeJsonAtomic } from '../src/store.ts';
import { studioGalleryDir, studioGalleryIndexPath } from '../src/studio/imggen-store.ts';
import { TOOL_SPECS, TOOL_SUMMARIES } from '../src/tools.ts';
import { CompanionWorld } from '../src/world.ts';

const now = Date.parse('2026-03-08T04:50:00Z');
const midnight = Date.parse('2026-03-09T04:00:00Z');
const ts = new Date(now).toISOString();
const draft = { title: '初春', body: '私信正文\n第二段', paper: 'sakura', seal: 'heart', photoGalleryIds: ['private-photo'] };
const capsule = { ...draft, kind: 'capsule', unlockDate: '2026-03-09', unlockHint: '第一场春雨' };

function fixture(t: TestContext, enabled = true) {
  t.mock.timers.enable({ apis: ['Date'], now });
  const root = mkdtempSync(join(tmpdir(), 'cw-letters-'));
  const cfg = { ...companionDefaults(), lifeEngineEnabled: false, idleActivitiesEnabled: false, proactiveEnabled: false };
  assert.equal(cfg.builtinLettersEnabled, false);
  cfg.builtinLettersEnabled = enabled;
  const world = new CompanionWorld({ dataDir: root, timezone: 'America/New_York', cfg } as never);
  const internal = world as unknown as {
    dataDir: string;
    tick(force: boolean): Promise<void>;
    pushInternalEvent(type: string, text: string, meta: unknown): Promise<boolean>;
  };
  const dir = internal.dataDir;
  const events: { type: string; text: string; meta: unknown }[] = [];
  t.mock.method(internal, 'pushInternalEvent', async (type: string, text: string, meta: unknown) => {
    events.push({ type, text, meta });
    return true;
  });
  t.after(async () => {
    await world.stop();
    rmSync(root, { recursive: true, force: true });
  });
  const tool = () => world.tools().find(s => s.name === 'companion_letter');
  const call = async (action: string, p = {}) => {
    const result = await tool()!.handler({ ...p, action }, {} as never);
    return typeof result === 'string' ? result : result.text;
  };
  const rpc = async (method: string, arg?: unknown): Promise<any> =>
    world.webUi().invoke('life', method, arg === undefined ? [] : [arg]);
  const env = () => world.envPromptVars()['companion.lifeSummary'];
  return { dir, cfg, tool, call, rpc, env, events, tick: () => internal.tick(true), world };
}

test('慢邮局默认关闭，热切换后旧工具、面板、环境、仪表盘和周期任务均遵循开关', async t => {
  const { dir, cfg, tool, env, rpc, tick, world } = fixture(t, false);
  const path = join(dir, 'life', 'letters.json');
  assert.equal(tool(), undefined);
  assert.equal(env(), '');
  assert.equal((await rpc('dashboard')).builtins.letters, false);
  assert.equal((await rpc('dashboard')).lettersUnreadCount, 0);
  const fields = await world.webUi().invoke('settings', 'fields', []) as { key: string }[];
  assert.ok(fields.some(f => f.key === 'builtinLettersEnabled'));
  await assert.rejects(rpc('letters_list'), /未开启/);
  await tick();
  assert.ok(!existsSync(path));
  cfg.builtinLettersEnabled = true;
  const old = tool()!;
  assert.ok(old);
  assert.equal(env(), '');
  assert.deepEqual((await rpc('letters_list')).letters, []);
  assert.ok(!existsSync(path));
  const published = JSON.parse(readFileSync(new URL('../describe.json', import.meta.url), 'utf8'));
  for (const name of ['companion_letter', 'companion_dining', 'companion_outing']) {
    const spec = TOOL_SPECS.find(s => s.name === name)!;
    const tool = published.tools.find((item: { name: string }) => item.name === name);
    assert.deepEqual(tool, { ...spec, summary: TOOL_SUMMARIES[name] });
    assert.ok(JSON.stringify(tool).length <= (name === 'companion_letter' ? 1500 : 2200));
  }
  cfg.builtinLettersEnabled = false;
  assert.match(String(await old.handler({ action: 'write', ...draft }, {} as never)), /未开启/);
  assert.ok(!existsSync(path));
  mkdirSync(join(dir, 'life'), { recursive: true });
  writeFileSync(path, '损坏的文件');
  assert.equal(env(), '');
  assert.equal((await rpc('dashboard')).lettersUnreadCount, 0);
  await tick();
  cfg.builtinLettersEnabled = true;
  assert.equal(env(), '');
  assert.equal((await rpc('dashboard')).lettersUnreadCount, 0);
  await assert.rejects(rpc('letter_send', draft), /保留原文件/);
  assert.equal(readFileSync(path, 'utf8'), '损坏的文件');
});

test('收发双方独立计数，只有收件人阅读才标记，一键回复关联原信', async t => {
  const { call, rpc, env, events } = fixture(t);
  const { letter } = await rpc('letter_send', { ...draft, notify: false, from: 'companion' });
  assert.equal(events.length, 0);
  assert.equal(letter.from, 'owner');
  assert.equal((await rpc('letter_read', { id: letter.id })).letter.readAt, undefined);
  assert.equal(env(), '慢邮局：1封未读来信');
  assert.equal(JSON.parse(await call('list'))[0].unread, true);
  assert.equal(JSON.parse(await call('read', { id: letter.id })).body, draft.body);
  assert.equal(env(), '');
  await call('write', { ...draft, replyToId: letter.id });
  const [reply, sent] = (await rpc('letters_list')).letters;
  assert.equal(reply.from, 'companion');
  assert.equal(reply.replyToId, sent.id);
  assert.equal(sent.readAt, now);
  assert.equal((await rpc('dashboard')).lettersUnreadCount, 1);
  assert.equal(env(), '');
  assert.equal((await rpc('letter_read', { id: reply.id })).letter.readAt, now);
  assert.equal((await rpc('dashboard')).lettersUnreadCount, 0);
  assert.equal((await rpc('letter_delete', { id: reply.id })).removed, true);
  assert.equal((await rpc('letters_list')).letters.length, 1);
  await assert.rejects(rpc('letter_send', { ...draft, replyToId: sent.id }), /不能给自己寄出的长信写回信/);
  await assert.rejects(rpc('letter_send', { ...draft, photoGalleryIds: ['1','2','3','4','5'] }), /4 张/);
  await rpc('letter_send', draft);
  assert.equal(events[0].type, 'companion.letter.received');
});

test('时光胶囊支持精确到分钟（YYYY-MM-DD HH:mm）并当天晚些时候精确到期', async t => {
  const { rpc, tick } = fixture(t);
  // 美国东部时区当前为 2026-03-07 23:50，尝试设置过去时刻被拦截，设置 5 分钟后成功封存。
  await assert.rejects(rpc('letter_send', { ...capsule, unlockDate: '2026-03-07 23:45' }), /晚于当前时刻/);
  const { letter } = await rpc('letter_send', { ...capsule, unlockDate: '2026-03-07 23:55' });
  assert.equal(letter.locked, true);
  assert.equal(letter.unlockDate, '2026-03-07 23:55');
  assert.match(letter.remainingText || '', /5 分钟/);
  t.mock.timers.tick(4 * 60_000);
  await assert.rejects(rpc('letter_open_capsule', { id: letter.id }), /尚未到期/);
  t.mock.timers.tick(60_000);
  await tick();
  const opened = (await rpc('letter_open_capsule', { id: letter.id, notify: false })).letter;
  assert.equal(opened.locked, false);
  assert.equal(opened.body, capsule.body);
});

test('时光胶囊跨夏令时按当地午夜到期，列表、详情、通知及工具守密，提醒与拆封仅一次', async t => {
  const { rpc, call, env, events, tick, dir } = fixture(t);
  for (const unlockDate of ['2026-03-07', '2026-02-30', '2026-04-31', '2026-3-9']) {
    await assert.rejects(rpc('letter_send', { ...capsule, unlockDate }), /拆封日期/);
  }
  const { letter } = await rpc('letter_send', { ...capsule, unlockedAt: now, unlockAt: now });
  const { id } = letter;
  const hidden = (l: LetterView) => {
    assert.equal(l.locked, true);
    assert.equal(l.body, '');
    assert.deepEqual(l.photoGalleryIds, []);
    assert.equal(l.unlockHint, capsule.unlockHint);
    assert.doesNotMatch(JSON.stringify(l), /私信正文|private-photo/);
  };
  hidden(letter);
  assert.equal(letter.daysLeft, 2);
  assert.equal(letter.unlockAt, midnight);
  assert.equal((await rpc('letters_list')).tomorrow, '2026-03-08');
  hidden((await rpc('letters_list')).letters[0]);
  hidden((await rpc('letter_read', { id })).letter);
  hidden(JSON.parse(await call('list'))[0]);
  hidden(JSON.parse(await call('read', { id })));
  const refusal = await call('open_capsule', { id });
  assert.match(refusal, /还有 2 天/);
  assert.doesNotMatch(refusal, /私信正文|private-photo/);
  assert.equal(env(), '');
  t.mock.timers.tick(midnight - now - 1);
  await assert.rejects(rpc('letter_open_capsule', { id }), /还有 1 天/);
  await tick();
  assert.equal(events.length, 1);
  t.mock.timers.tick(1);
  await tick();
  await tick();
  assert.deepEqual(events.map(e => e.type), ['companion.letter.received', 'companion.letter.capsule_due']);
  assert.doesNotMatch(JSON.stringify(events), /私信正文|private-photo/);
  assert.equal((await rpc('dashboard')).lettersUnreadCount, 1);
  assert.equal(buildLettersEnvLine(dir, Date.now()), '慢邮局：1个时光胶囊已到期可拆封');
  const due = (await rpc('letter_read', { id })).letter;
  hidden(due);
  assert.equal(due.due, true);
  const opened = (await rpc('letter_open_capsule', { id })).letter;
  assert.equal(opened.unlockedAt, midnight);
  assert.equal(opened.notifiedDueAt, midnight);
  assert.equal(opened.body, draft.body);
  assert.deepEqual(opened.photoGalleryIds, draft.photoGalleryIds);
  assert.equal(JSON.parse(await call('read', { id })).body, draft.body);
  await rpc('letter_open_capsule', { id });
  assert.equal(events.filter(e => e.type === 'companion.letter.capsule_opened').length, 1);
  assert.equal(env(), '');
  assert.equal((await rpc('dashboard')).lettersUnreadCount, 0);
});

test('伴侣封存与拆封共用同一把锁，关闭后不催拆', async t => {
  const { call, rpc, cfg, events, tick } = fixture(t);
  assert.doesNotMatch(await call('seal_capsule', capsule), /私信正文|private-photo/);
  const [l] = (await rpc('letters_list')).letters;
  assert.equal(l.from, 'companion');
  assert.equal(l.body, '');
  cfg.builtinLettersEnabled = false;
  t.mock.timers.tick(midnight - now);
  await tick();
  assert.equal(events.length, 0);
  cfg.builtinLettersEnabled = true;
  assert.equal(JSON.parse(await call('open_capsule', { id: l.id })).body, capsule.body);
  assert.equal((await rpc('letter_read', { id: l.id })).letter.body, capsule.body);
});

test('关邮局也可写批注，按手记区分，双方回应和精确删除不改动手记原文', async t => {
  const { rpc, call, events, cfg, dir } = fixture(t, false);
  const latest = new Date(now + 1).toISOString();
  appendJournal(dir, { ts, kind: '日常', text: '等你回家' });
  appendJournal(dir, { ts: latest, kind: '日常', text: '吃汤圆' });
  const original = readFileSync(journalPath(dir));
  const input = { journalTs: ts, text: '我回来了' };
  for (const text of [' ', '字'.repeat(601)]) {
    await assert.rejects(rpc('journal_comment_add', { ...input, text }), /600/);
  }
  const { comment } = await rpc('journal_comment_add', input);
  assert.equal(events[0].type, 'companion.journal.comment');
  assert.match(events[0].text, /等你回家.*我回来了/);
  assert.doesNotMatch(events[0].text, /companion_letter/);
  cfg.builtinLettersEnabled = true;
  await call('comment_journal', { ...input, text: '等到你啦' });
  await call('comment_journal', { text: '甜的' });
  const group = () => rpc('journal_comments_list', { journalTs: ts });
  const { comments } = await group();
  assert.equal(comments.length, 2);
  assert.equal(comments[1].by, 'companion');
  assert.equal((await rpc('journal_comments_list', { journalTs: latest })).comments[0].text, '甜的');
  assert.equal((await rpc('journal_comment_delete', { journalTs: ts, id: comments[1].id })).removed, false);
  assert.equal((await rpc('journal_comment_delete', { journalTs: ts, id: comment.id })).removed, true);
  assert.deepEqual((await group()).comments, [comments[1]]);
  assert.deepEqual(readFileSync(journalPath(dir)), original);
});

test('相册删除级联清理长信和密封胶囊，私人文件仅保存在本机快照', async t => {
  const { rpc, dir } = fixture(t);
  appendJournal(dir, { ts, kind: '日常', text: '今天' });
  await rpc('journal_comment_add', { journalTs: ts, text: '仅本机批注' });
  const id = 'private-photo';
  const filename = id + '.png';
  const file = join(studioGalleryDir(dir), filename);
  mkdirSync(studioGalleryDir(dir), { recursive: true });
  writeFileSync(file, '原图');
  writeJsonAtomic(studioGalleryIndexPath(dir), [{ id, filename, relPath: filename, createdAt: now }]);
  await rpc('letter_send', draft);
  const sealed = await rpc('letter_send', { ...capsule, photoGalleryIds: [id, 'keep'] });
  const bundle = exportAssetBundle(dir, ['imggen_profiles', 'style_presets', 'prompt_vocab', 'wardrobe_library',
    'custom_refs', 'room_layout', 'outing_places', 'dining_custom']);
  assert.doesNotMatch(JSON.stringify(bundle), /letters\.json|journal-notes\.json|私信正文|仅本机批注|private-photo/);
  const backup = createSnapshotBackup(dir);
  for (const name of ['letters.json', 'journal-notes.json']) {
    assert.deepEqual(readFileSync(join(dir, 'backups', backup.id, 'life', name)), readFileSync(join(dir, 'life', name)));
  }
  assert.equal((await rpc('studio_gallery_delete', id)).removed, true);
  assert.doesNotMatch(readFileSync(join(dir, 'life', 'letters.json'), 'utf8'), /private-photo/);
  assert.ok(!existsSync(file));
  assert.deepEqual((await rpc('letters_list')).letters[1].photoGalleryIds, []);
  t.mock.timers.tick(midnight - now);
  assert.deepEqual((await rpc('letter_open_capsule', { id: sealed.letter.id, notify: false })).letter.photoGalleryIds, ['keep']);
});
