import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { createSnapshotBackup, exportAssetBundle } from '../src/backup.ts';
import { SECRET_DISHES } from '../src/dining/secrets.ts';
import { defaults } from '../src/index.ts';
import { buildBondAnalytics } from '../src/life/bond-analytics.ts';
import type { BondPanelMethods } from '../src/life/bond-types.ts';
import { appendMilestoneEntry, readMilestones, upsertMilestone } from '../src/life/milestones.ts';
import { writeLocalTodos } from '../src/life/store.ts';
import type { MemoryStore } from '../src/memory-store.ts';
import { MindLog } from '../src/mind.ts';
import { appendJournal, writeJsonAtomic } from '../src/store.ts';
import { studioGalleryDir, studioGalleryIndexPath } from '../src/studio/imggen-store.ts';
import { localParts } from '../src/time.ts';
import { CompanionWorld } from '../src/world.ts';

const tz = 'America/New_York';
const ts = '2026-01-01T04:20:00.000Z';
const at = Date.parse(ts);
const key = '2025';
const year = { year: key };
const date = '2025-12-31';
const now = new Date('2026-01-03T12:00:00Z');

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'cw-year-'));
  const world = new CompanionWorld({ dataDir: dir, timezone: tz, cfg: { ...defaults(), enabled: true },
    persist() {} } as any) as any;
  const dataDir: string = world.dataDir;
  const memoryStore: MemoryStore = world.memoryStore;
  t.after(() => {
    memoryStore.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const rpc = <K extends keyof BondPanelMethods>(method: K, opts: BondPanelMethods[K][0]): Promise<BondPanelMethods[K][1]> =>
    world.invokeMemoryPanel('life', method, [opts]);
  return { dataDir, memoryStore, world, rpc };
}

function fill(dir: string) {
  appendJournal(dir, { ts, kind: '手记', text: '海边看日落，很开心。' });
  appendJournal(dir, { ts: '2026-01-01T06:00:00Z', kind: '手记', text: '今天有点难过。' });
  upsertMilestone(dir, { date, title: '跨年前夜', userNote: '海边的烟花', coverGalleryId: 'cover' });
  writeJsonAtomic(join(dir, 'life', 'weather-history.json'), {
    [date]: { dominantText: '阵雪' }, '2026-01-01': { dominantText: '晴' },
  });
  writeJsonAtomic(join(dir, 'outing', 'state.json'), { trips: [
    { id: 'walk', date, startedAt: at, endedAt: at + 1000, placeName: '海边', note: '去看海', companion: '你',
      photos: [{ galleryId: 'trip' }], keepsakes: [{ name: '贝壳' }] },
  ] });
  const secret = SECRET_DISHES[0];
  writeJsonAtomic(join(dir, 'dining', 'state.json'), {
    unlockedSecrets: { [secret.id]: { dishId: secret.id, dishName: secret.name, unlockedAt: at, triggerReason: '团圆' } },
    meals: [{
      id: 'meal', stage: 'dining', mode: 'cook', cookPace: 'light', date, mealSlot: 'dinner', weatherText: '',
      companion: '你', startedAt: at, endedAt: at + 2000, usedIngredients: [], unlockedSecrets: [], interactions: [],
      photos: [{ id: 'mealpic', at, caption: '晚餐' }], note: '', summary: '吃饭', postcard: '海边的晚餐',
      starred: false, fulfilledWishes: [], visitCount: 1, rating: 5,
      dishes: [{ id: 'cake', name: '草莓蛋糕', flavors: ['甜'], ingredients: [], aroma: '香', texture: '软', bite: '绵', temp: '凉' }],
    }],
  });
  writeJsonAtomic(join(dir, 'dining', 'profile.json'), {
    owner: { axisAcceptance: { sweet: 90 } }, companion: { axisAcceptance: { sweet: 80 } },
  });
  writeLocalTodos(dir, (['personal', 'whisper'] as const).map(track => ({
    id: track, track, text: '看日出', status: 'done', priority: 'normal', repeat: 'none', source: 'owner',
    shareWithCompanion: true, createdAt: ts, updatedAt: '2026-01-02T12:00:00Z', completedAt: ts,
  })));
  const gallery = ['ordinary', 'trip', 'cover', 'star', 'mealpic', 'chibi', 'room_bg', 'room_object',
    ...Array.from({ length: 20 }, (_, i) => 'extra' + i)].map(id => ({
    id, date: '2026-01-01', createdAt: at, starred: id === 'star', filename: id + '.png', relPath: id + '.png',
    category: ['chibi', 'room_bg', 'room_object'].includes(id) ? id : 'photo',
  }));
  writeJsonAtomic(studioGalleryIndexPath(dir), gallery);
  mkdirSync(studioGalleryDir(dir), { recursive: true });
  writeFileSync(join(studioGalleryDir(dir), 'star.png'), Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
}

test('画像按部署时区聚合情绪，过滤整理事件并保留真实凌晨互动、大事记和共同词', async t => {
  const { dataDir, memoryStore, rpc } = fixture(t);
  fill(dataDir);
  const early = '2026-01-01T08:30:00Z';
  memoryStore.add({ ts, text: '【系统】海边有烟花', kind: 'episode', details: { howIFelt: '幸福', pinned: true } });
  memoryStore.add({ ts: early, text: '整理旧事', source: 'consolidate', kind: 'episode', importance: 0.85 });
  memoryStore.add({ ts, text: '封存片段', archived: true, kind: 'episode', importance: 1 });
  memoryStore.appendEvents([{ ts: early, source: 'consolidate', text: '批处理' }, { ts: '2026-01-01T11:00:00Z', text: '早安' }]);
  new MindLog(join(dataDir, 'mind.jsonl')).append({ ts: early, type: 'thought', summary: '悲伤又失落' });
  const input = { dataDir, tz, now, memoryStore };
  const data = buildBondAnalytics({ ...input, range: '30d' });
  assert.deepEqual(data.emotionCurve.map(p => [p.date, p.count, p.highlight]), [[date, 2, 'high'], ['2026-01-01', 3, 'low']]);
  assert.equal(data.activeHours.length, 24);
  assert.equal(data.activeHours[3].count, 0);
  assert.equal(data.activeHours[6].count, 1);
  assert.equal(data.activeHours[23].count, 4);
  assert.ok(Math.abs(data.activeHours.reduce((n, h) => n + h.ratio, 0) - 1) < 1e-8);
  assert.equal(data.milestoneTimeline.length, 6);
  assert.equal(data.milestoneTimeline[0].title, '整理旧事');
  assert.deepEqual(new Set(data.milestoneTimeline.map(m => m.kind)), new Set(['milestone', 'episode', 'outing', 'dining', 'secret']));
  assert.ok(data.sharedWords.some(w => w.word === '海边' && w.count >= 4));
  assert.ok(!data.sharedWords.some(w => w.word === '系统'));
  memoryStore.appendEvent({ ts: early, text: '还醒着' });
  assert.equal(buildBondAnalytics({ ...input, range: '90d' }).activeHours[3].count, 1);
  assert.equal(buildBondAnalytics({ ...input, range: '365d' }).emotionCurve.length, 1);
  assert.equal((await rpc('bond_analytics', { range: 'all' })).activeHours[3].count, 1);
  assert.ok(!existsSync(join(dataDir, 'life', 'yearbooks')));
});

test('画像空态、跨期首次、纪念卡去重和大事记上限', t => {
  const { dataDir, memoryStore } = fixture(t);
  const input = { dataDir, memoryStore, now, tz };
  const empty = buildBondAnalytics(input);
  assert.deepEqual(empty.emotionCurve, []);
  assert.ok(empty.activeHours.every(h => h.count === 0 && h.ratio === 0));
  const { id } = memoryStore.add({ ts, kind: 'episode', text: '被纪念卡引用的往事', importance: 1 });
  upsertMilestone(dataDir, { date, title: '珍藏这天', memoryId: id });
  writeJsonAtomic(join(dataDir, 'outing', 'state.json'), { trips: [
    { id: 'new', startedAt: at, placeName: '冬天' },
    { id: 'first', startedAt: Date.parse('2025-11-01T22:00:00Z'), placeName: '秋天' },
  ] });
  assert.deepEqual(buildBondAnalytics(input).milestoneTimeline.map(m => m.title), ['珍藏这天']);
  assert.equal(buildBondAnalytics({ ...input, range: '90d' }).milestoneTimeline.at(-1)?.title, '首次漫游 · 秋天');
  for (let i = 1; i <= 31; i++) {
    upsertMilestone(dataDir, { date: '2025-10-' + String(i).padStart(2, '0'), title: '十月的回忆' + i });
  }
  const all = buildBondAnalytics({ ...input, range: 'all' });
  assert.equal(all.milestoneTimeline.length, 30);
  assert.equal(all.milestoneTimeline[0].title, '珍藏这天');
  assert.equal(all.milestoneTimeline.at(-1)?.date, '2025-10-04');
});

test('年鉴按自然年及自选周期归日，统计三轨待办、漫游、小灶、天气和相册优先级', async t => {
  const { dataDir, memoryStore, rpc } = fixture(t);
  fill(dataDir);
  memoryStore.add({ ts, kind: 'thread', text: '一起过年', details: { status: 'done' } });
  const book = await rpc('life_year_book_overview', year);
  assert.ok(book.availableYears.includes(localParts(new Date(), tz).date.slice(0, 4)));
  assert.ok(book.availableYears.includes('2025') && book.availableYears.includes('2026'));
  assert.deepEqual(book.stats, {
    activeDays: 1, daysTogether: 1, memoryCount: 1, journalCount: 1, milestoneCount: 1, fulfilledTodosCount: 3,
    weatherSummary: { recordedDays: 1, sunny: 0, cloudy: 0, rainy: 0, snowy: 1 },
  });
  assert.deepEqual(book.outing, { total: 1, together: 1, solo: 0, keepsakeCount: 1, photoCount: 1, topPlaces: [{ name: '海边', count: 1 }] });
  assert.deepEqual(book.dining.topRated, [{ name: '草莓蛋糕', rating: 5 }]);
  assert.equal(book.dining.tasteMatch, 99);
  assert.equal(book.dining.secretCount, 1);
  assert.equal(book.dining.cooked, 1);
  assert.equal(book.dining.together, 1);
  assert.equal(book.photos.length, 25);
  assert.equal(book.selectedPhotoIds.length, 18);
  assert.deepEqual(book.selectedPhotoIds.slice(0, 4), ['star', 'cover', 'trip', 'mealpic']);
  const both = await rpc('life_year_book_overview', { from: date, to: '2026-01-01' });
  assert.equal(both.stats.journalCount, 2);
  assert.equal(both.stats.daysTogether, 2);
  assert.equal(both.stats.weatherSummary.sunny, 1);
  assert.equal(both.key, '2025-12-31_2026-01-01');
  await rpc('life_year_book_save', { key: both.key, selectedPhotoIds: [] });
  assert.deepEqual((await rpc('life_year_book_overview', { from: date, to: '2026-01-01' })).selectedPhotoIds, []);
});

test('年度邀请推送统计，优先命中完整卡片 ID，双向寄语和追加回信自动同步', async t => {
  const { dataDir, world, rpc } = fixture(t);
  fill(dataDir);
  const events: any[] = [];
  world.host = { pushEvent: async (event: any, options: any) => {
    events.push({ event, options });
    return { cursor: 1, contextDelivery: 'deliver' };
  } };
  await rpc('life_year_book_save', { key, title: '一起看海', ownerNote: '等你', selectedPhotoIds: ['star', 'star', 'room_bg'] });
  const result = await rpc('life_year_book_invite', { key, prompt: '聊聊烟花' });
  assert.equal(result.delivered, true);
  assert.equal(events[0].event.type, 'companion.life.yearbook');
  assert.equal(events[0].options.trigger, 'flush');
  assert.match(events[0].event.text, /第一人称.*「你」/);
  assert.match(events[0].event.text, /companion_recall/);
  assert.match(events[0].event.text, /聊聊烟花[\s\S]*companion_milestone.*yearbook:2025/);
  assert.equal(events[0].event.meta.stats.journalCount, 1);
  assert.equal(readMilestones(dataDir).find(c => c.id === result.cardId)?.userNote, '等你');
  upsertMilestone(dataDir, { id: 'yearbook:2025-01-01_2026-01-01', date: '2026-01-01', title: '跨年' });
  await world.dispatch('companion_milestone', { id: result.cardId, action: 'update', companionNote: '给你的信', companionMood: '开心' });
  const first = await rpc('life_year_book_overview', year);
  assert.equal(first.companionNote, '给你的信');
  assert.equal(first.ownerNote, '等你');
  assert.equal(first.companionMood, '开心');
  assert.equal(first.title, '一起看海');
  assert.deepEqual(first.selectedPhotoIds, ['star']);
  appendMilestoneEntry(dataDir, { id: result.cardId, author: 'companion', text: '再给你一封' });
  appendMilestoneEntry(dataDir, { id: result.cardId, author: 'user', text: '我收到了' });
  const next = await rpc('life_year_book_overview', year);
  assert.equal(next.companionNote, '再给你一封');
  assert.equal(next.ownerNote, '我收到了');
  await new Promise(resolve => setTimeout(resolve, 5));
  await rpc('life_year_book_save', { key, ownerNote: '我也有新话要说' });
  assert.equal(readMilestones(dataDir).find(c => c.id === result.cardId)?.userNote, '我也有新话要说');
  await new Promise(resolve => setTimeout(resolve, 5));
  upsertMilestone(dataDir, { id: result.cardId, companionNote: '从纪念墙改好的回信' });
  const edited = await rpc('life_year_book_overview', year);
  assert.equal(edited.companionNote, '从纪念墙改好的回信');
  assert.equal(edited.ownerNote, '我也有新话要说');
  assert.equal(readMilestones(dataDir).find(c => c.id.startsWith('yearbook:2025-'))?.companionNote, '');
});

test('年鉴严格校验路径、非法日期及倒置区间', async t => {
  const { rpc } = fixture(t);
  for (const bad of ['../../2026', '2025/../../x', '..\\2025', '2025.json', '2025-02-29_2025-04-01', '2025-03-01_2025-02-01']) {
    await assert.rejects(rpc('life_year_book_save', { key: bad }), /非法年鉴/);
    await assert.rejects(rpc('life_year_book_invite', { key: bad }), /非法年鉴/);
  }
  await assert.rejects(rpc('life_year_book_overview', { from: '2026-03-04', to: '2026-01-01' }), /起止日期/);
  await assert.rejects(rpc('life_year_book_export', { year: '../2026', format: 'html' }), /非法年鉴/);
});

test('暖纸与星空年鉴支持分批装订、内嵌照片、打印和 Markdown，寄语安全转义', async t => {
  const { dataDir, rpc } = fixture(t);
  fill(dataDir);
  await rpc('life_year_book_save', { key, title: '我们的年鉴', ownerNote: '<script>坏</script>', companionNote: '一直陪着你', selectedPhotoIds: ['star'] });
  for (const theme of ['cream', 'starry'] as const) {
    const result = await rpc('life_year_book_export', { ...year, format: 'html', theme, deferImages: true });
    assert.deepEqual(result.pendingImageIds, ['star']);
    assert.ok(result.content.includes('data-theme="' + theme + '"'));
    assert.match(result.content, /__CW_BOOK_IMG_star__/);
    assert.match(result.content, /@media print/);
    assert.match(result.content, /showModal/);
    assert.match(result.content, /&lt;script&gt;坏/);
    assert.doesNotMatch(result.content, /<script>坏|data:image/);
  }
  const html = await rpc('life_year_book_export', { ...year, format: 'html' });
  assert.match(html.content, /data:image\/png;base64,/);
  const plain = await rpc('life_year_book_export', { ...year, format: 'html', includeImages: false });
  assert.doesNotMatch(plain.content, /data:image|__CW_BOOK_IMG/);
  const md = await rpc('life_year_book_export', { ...year, format: 'markdown' });
  assert.match(md.content, /# 我们的年鉴[\s\S]*草莓蛋糕[\s\S]*跨年前夜[\s\S]*star.png[\s\S]*给明年的我们[\s\S]*一直陪着你/);
});

test('年鉴私人寄语保存在整库快照中，跨实例全部资产模块均不包含年鉴', async t => {
  const { dataDir, rpc } = fixture(t);
  await rpc('life_year_book_save', { key, ownerNote: '本机私人年鉴标记' });
  const bundle = exportAssetBundle(dataDir, ['imggen_profiles', 'style_presets', 'prompt_vocab', 'wardrobe_library',
    'custom_refs', 'room_layout', 'outing_places', 'dining_custom']);
  assert.doesNotMatch(JSON.stringify(bundle), /本机私人年鉴标记|yearbooks/);
  const backup = createSnapshotBackup(dataDir);
  const file = join(dataDir, 'backups', backup.id, 'life', 'yearbooks', key + '.json');
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).ownerNote, '本机私人年鉴标记');
});


test('年鉴珍藏纪念与手记不截断原文，并支持自由勾选保存与导出', async t => {
  const { dataDir, rpc } = fixture(t);
  const longText = '这是一段超过三百字的珍贵回忆正文，'.repeat(22) + '结尾彩蛋标记。';
  appendJournal(dataDir, { ts, kind: '手记', text: longText });
  const card = upsertMilestone(dataDir, { date, title: '长文纪念卡', userNote: longText });
  const book = await rpc('life_year_book_overview', year);
  assert.equal(book.allJournals[0].text, longText);
  assert.equal(book.allMilestones[0].text, longText);
  assert.deepEqual(book.selectedMilestoneIds, [card.id]);
  assert.deepEqual(book.selectedJournalTs, [ts]);
  await rpc('life_year_book_save', { key, selectedMilestoneIds: [], selectedJournalTs: [ts] });
  const after = await rpc('life_year_book_overview', year);
  assert.deepEqual(after.selectedMilestoneIds, []);
  assert.deepEqual(after.selectedJournalTs, [ts]);
  const md = await rpc('life_year_book_export', { ...year, format: 'markdown' });
  assert.ok(md.content.includes('结尾彩蛋标记。'));
  assert.ok(!md.content.includes('长文纪念卡'));
});
