import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { create, defaults } from '../src/index.ts';
import { handleCompanionDiningTool, recordDiningSpeech } from '../src/dining/service.ts';
import { readDiningState, readPantry, writePantry } from '../src/dining/store.ts';
import { appendMilestoneEntry, readMilestones, upsertMilestone } from '../src/life/milestones.ts';
import { DEFAULT_YEARBOOK_INVITE_CONFIG, buildYearBookInviteText } from '../src/life/year-book-invite.ts';
import { PublicationGate, hasConversationSince, retainRecentMessages } from '../src/neighborhood/lounge/speaker.ts';
import { describeSharedOutingAction, spotDetail } from '../src/neighborhood/sensory.ts';
import type { LocalGrant, LoungeRoomState, SharedOutingSession } from '../src/neighborhood/shared-types.ts';
import { BUILTIN_OUTING_PLACES } from '../src/outing/presets.ts';
import { handleCompanionOutingTool } from '../src/outing/service.ts';
import { readOutingState, recordOutingSpeech } from '../src/outing/store.ts';
import { addRoomNote, readRoomState, writeRoomState } from '../src/room/store.ts';
import { appendJournal, writeJsonAtomic } from '../src/store.ts';
import {
  deleteGalleryRecord, readGalleryRecords, studioGalleryDir, studioGalleryIndexPath, withGalleryVisibility,
} from '../src/studio/imggen-store.ts';

function fixture(t: TestContext) {
  const dataDir = mkdtempSync(join(tmpdir(), 'cw-r2110-'));
  const dir = join(dataDir, 'private-companion');
  const cfg = { ...defaults(), memoryEnabled: true, builtinNeighborhoodEnabled: false, builtinDiningEnabled: true,
    builtinOutingEnabled: true, builtinRoomEnabled: true, lifeEngineEnabled: true, proactiveEnabled: false, memoryCapture: false,
    builtinLettersEnabled: true, builtinWardrobeEnabled: true, builtinImggenEnabled: true, exposeMaintenanceTools: true,
    idleActivitiesEnabled: true, screenEnabled: true, webSearchEnabled: true, neighborhoodSharedDir: join(dataDir, 'shared') };
  const world = create({ dataDir, cfg, timezone: 'Asia/Shanghai', botName: '鲸鱼', secret: () => '' } as never) as any;
  const rpc = (method: string, ...args: unknown[]) => world.webUi().invoke('life', method, args);
  const rows: object[] = [], events: any[] = [];
  const start = () => world.start({
    store: { latestCursor: () => rows.length, range: () => rows },
    pushEvent: (event: object) => ({ cursor: events.push(event), contextDelivery: 'deliver' }),
    log: { info() {}, warn() {}, error() {} },
  });
  t.after(async () => {
    try { await world.stop(); }
    finally { rmSync(dataDir, { recursive: true, force: true, maxRetries: 5 }); }
  });
  return { dir, dataDir, world, cfg, rpc, start, events, rows };
}

test('年鉴关闭态更新可见精选、恢复邀请默认值时保留两种隐藏合影和原开关', async t => {
  const { dir, cfg, rpc } = fixture(t);
  const photos = [{ id: '旧' }, { id: '新' }, { id: '同框', category: 'neighborhood' },
    { id: '旧版同框', profileName: '邻里同框拍立得' }, { id: '未选', category: 'neighborhood' }];
  writeJsonAtomic(studioGalleryIndexPath(dir), photos.map(p => ({ ...p, date: '2025-03-12', createdAt: 0 })));
  const key = '2025';
  const file = join(dir, 'life', 'yearbooks', key + '.json');
  writeJsonAtomic(file, { key, selectedPhotoIds: ['旧', '同框', '旧版同框'], includeNeighborhoodInExport: true,
    inviteConfig: { includeNeighborhood: true, intro: '原稿' }, updatedAt: '2025-01-02T00:00:00Z' });
  const overview = () => rpc('life_year_book_overview', { year: key });
  assert.deepEqual((await overview()).selectedPhotoIds, ['旧']);
  const saved = await rpc('life_year_book_save', { key, selectedPhotoIds: ['新', '新', '未选'], includeNeighborhoodInInvite: false,
    includeNeighborhoodInExport: false, inviteConfig: DEFAULT_YEARBOOK_INVITE_CONFIG });
  assert.deepEqual(saved.notes.selectedPhotoIds, ['新']);
  await rpc('life_year_book_save', { key, ownerNote: '今年的信' });
  const disk = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(disk.selectedPhotoIds, ['新', '同框', '旧版同框']);
  assert.equal(disk.inviteConfig.includeNeighborhood, true);
  assert.equal(disk.inviteConfig.intro, DEFAULT_YEARBOOK_INVITE_CONFIG.intro);
  assert.equal(disk.includeNeighborhoodInInvite, true);
  assert.equal(disk.includeNeighborhoodInExport, true);
  writeJsonAtomic(file, { ...disk, includeNeighborhoodInInvite: false });
  await rpc('life_year_book_save', { key, inviteConfig: DEFAULT_YEARBOOK_INVITE_CONFIG });
  const legacy = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(legacy.inviteConfig.includeNeighborhood, true);
  assert.equal(legacy.includeNeighborhoodInInvite, false);
  cfg.builtinNeighborhoodEnabled = true;
  assert.deepEqual((await overview()).selectedPhotoIds, disk.selectedPhotoIds);
  const edited = await rpc('life_year_book_save', { key, selectedPhotoIds: [], inviteConfig: { includeNeighborhood: false } });
  assert.deepEqual(edited.notes.selectedPhotoIds, []);
  assert.equal(edited.notes.inviteConfig.includeNeighborhood, false);
});

test('纸条板新增和整板回写都独立保留最新 24/16 条，关闭时不能删除或替换隐藏便签', async t => {
  const { dir, rpc, cfg } = fixture(t);
  const state = readRoomState(dir);
  state.notes = Array.from({ length: 18 }, (_, at) => ({
    id: '访客' + at, text: '告别' + at, at: at + 1, by: 'companion', source: 'neighborhood_visit',
  }));
  writeRoomState(dir, state);
  for (let i = 0; i < 28; i++) addRoomNote(dir, { by: 'owner', text: '留饭' + i });
  const before = readRoomState(dir);
  assert.equal(before.notes.length, 40);
  assert.deepEqual(before.notes.slice(0, 24).map(n => n.text), Array.from({ length: 24 }, (_, i) => '留饭' + (27 - i)));
  assert.equal(before.notes.at(-1)?.id, '访客2');
  const snapshot = await rpc('room_save_state', { ...before, notes: [...before.notes.slice(0, 24),
    { id: '访客2', text: '替换', by: 'owner', at: Date.now() }] });
  assert.equal(snapshot.state.notes.length, 24);
  await assert.rejects(rpc('room_delete_note', '访客2'), /访客/);
  assert.deepEqual(readRoomState(dir).notes, before.notes);
  await rpc('room_delete_note', before.notes[0].id);
  assert.equal(readRoomState(dir).notes.length, 39);
  cfg.builtinNeighborhoodEnabled = true;
  await rpc('room_delete_note', '访客2');
  assert.equal(readRoomState(dir).notes.length, 38);
});

test('普通与邻里已领留饭按领取时间各留 12 条，未领不限量', t => {
  const { dir } = fixture(t);
  const meal = (id: string) => ({ id, createdAt: 1, dishName: '粥', note: '', by: '鲸鱼' });
  writePantry(dir, { items: [], leftovers: [
    ...Array.from({ length: 14 }, (_, i) => ({ ...meal('nb-meal-' + i), eatenAt: i + 1 })),
    { ...meal('来源标记'), source: 'neighborhood', eatenAt: 31 },
    { ...meal('旧版'), dishId: 'nb-meal-旧版', eatenAt: 30 }, meal('未领'), meal('nb-meal-未领'),
  ] });
  for (let i = 0; i < 16; i++) {
    const pantry = readPantry(dir);
    pantry.leftovers.push({ ...meal('普通' + i), eatenAt: 100 + i });
    writePantry(dir, pantry);
  }
  assert.deepEqual(readPantry(dir).leftovers.map(x => x.id), ['未领', 'nb-meal-未领',
    ...Array.from({ length: 12 }, (_, i) => '普通' + (15 - i)), '来源标记', '旧版',
    ...Array.from({ length: 10 }, (_, i) => 'nb-meal-' + (13 - i))]);
});

test('相册删除以完整索引判定共享文件，最后一条引用才物理删除', t => {
  const { dir } = fixture(t);
  const base = { filename: '同框.png', relPath: '同框.png' };
  writeJsonAtomic(studioGalleryIndexPath(dir), [{ ...base, id: '普通' },
    { ...base, id: '邻里', category: 'neighborhood' }, { ...base, filename: '别名.png', id: '别名' }]);
  const file = join(studioGalleryDir(dir), base.relPath);
  writeFileSync(file, '图片');
  withGalleryVisibility(false, () => {
    assert.equal(deleteGalleryRecord(dir, '邻里'), false);
    assert.equal(deleteGalleryRecord(dir, '普通'), true);
    assert.equal(deleteGalleryRecord(dir, '别名'), true);
  });
  assert.equal(readFileSync(file, 'utf8'), '图片');
  assert.deepEqual(readGalleryRecords(dir).map(r => r.id), ['邻里']);
  assert.equal(deleteGalleryRecord(dir, '邻里'), true);
  assert.equal(existsSync(file), false);
});

test('发布闸门忽略现场动态，真实插话仍拒绝未经核实的旧轮文本', () => {
  const gate = () => new PublicationGate({ pushDeferred() {}, store: { latestCursor: () => 0, range: () => [] } });
  const grant = { deliveredCursor: 0, contextThroughSeq: 1, ticket: '凭据' } as LocalGrant;
  const room = { roomSeq: 2, messages: [{ roomSeq: 2, role: 'system', authorName: '现场动态' }] } as LoungeRoomState;
  assert.equal(hasConversationSince(room, 1), false);
  assert.equal(gate().consume(grant, { text: '吃饭啦' }, room).verified, false);
  room.messages.push({ ...room.messages[0], role: 'owner', authorName: '主人', roomSeq: ++room.roomSeq });
  assert.throws(() => gate().consume(grant, { text: '旧轮发言' }, room), /插话/);
  retainRecentMessages(room, [...room.messages, ...Array.from({ length: 65 }, () => ({ ...room.messages[0], roomSeq: ++room.roomSeq }))]);
  assert.equal(room.messages.length, 64);
  assert.equal(hasConversationSince(room, 1), true);
  assert.equal(hasConversationSince(room, 3), false);
});

test('灯会五站各有专属取景，动词与名词取景都不会重叠拼接', () => {
  const fair = BUILTIN_OUTING_PLACES.find(p => p.id === 'lantern-fair')!;
  const angles = fair.spots.map(spot => spotDetail(fair, spot)[1]);
  assert.equal(new Set(angles).size, 5);
  for (const [index, spot] of fair.spots.entries()) {
    if (spot === '朱红小桥') assert.match(angles[index], /桥侧.*浮灯/);
    else assert.doesNotMatch(angles[index], /桥侧|浮灯/);
  }
  for (const place of [...BUILTIN_OUTING_PLACES, { id: 'private', name: '小花园', spots: ['秋千'] }]) {
    for (const spotName of place.spots) {
      const session = { place: { placeId: place.id, name: place.name }, visited: [{ spotName }] } as SharedOutingSession;
      const result = describeSharedOutingAction(session, { action: 'photo', at: Date.now() } as never);
      assert.ok(result.includes(spotName));
      assert.doesNotMatch(result, /(?:正好收进|拍下)(?:从|把|收进|拍下|留住|借着|俯拍|仰拍|隔着)|undefined/);
    }
  }
});

test('关系档案按字段保存、清空、去重并刷新上下文，无效生日不会覆盖磁盘', async t => {
  const { dir, rpc, start, events } = fixture(t);
  await start();
  events.length = 0;
  const saved = await rpc('bond_profile_save', {
    name: '  阿暖  ', relation: '长期  搭档', birthday: '02-29', notes: [' 早睡 ', '', '早睡', '喜欢茶'],
  });
  assert.deepEqual(Object.keys(saved).sort(), ['ok', 'profile']);
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.profile, { name: '阿暖', relation: '长期 搭档', birthday: '02-29',
    notes: ['早睡', '喜欢茶'], updatedAt: saved.profile.updatedAt });
  assert.ok(events.some(e => e.type === 'companion.context' && e.text.includes('阿暖')));
  const second = await rpc('bond_profile_save', { relation: '', birthday: '2000-02-29' });
  assert.equal(second.profile.name, '阿暖');
  assert.equal(second.profile.relation, '');
  await assert.rejects(rpc('bond_profile_save', { name: '改名', birthday: '2025-02-29' }), /生日/);
  await assert.rejects(rpc('bond_profile_save', { notes: [null] }), /备注/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'profiles.json'), 'utf8')).main, second.profile);
});

test('记忆浏览按时区、重要度、类型、域和审核状态筛选，支持翻页与精读感受', async t => {
  const { world } = fixture(t);
  const add = (text: string, ts: string, importance: number, extra = {}) => world.memoryStore.add({
    kind: 'episode', scope: 'main', text, ts, importance, ...extra,
  }).id;
  const first = add('午夜去听钟声', '2024-12-31T16:00:00Z', 0.75, { details: { howIFelt: '我有点紧张，又很期待' } });
  add('去年散步', '2024-12-31T15:59:59Z', 1);
  add('一起放烟花', '2025-12-31T15:59:59Z', 0.9);
  add('明年的早餐', '2025-12-31T16:00:00Z', 1);
  add('记下一件小事', '2025-03-01', 0.1);
  add('另一域里的游泳', '2025-03-02', 1, { scope: 'group:other' });
  add('归档原文', '2025-03-04', 1, { archived: true });
  add('未审核导入', '2025-03-05', 1, { reviewStatus: 'pending' });
  add('爱喝茶', '2025-03-06', 1, { kind: 'fact' });
  const filters = { action: 'browse', from: '2025-01-01', to: '2025-12-31', kind: 'episode', minImportance: 0.75 };
  const browse = (args = {}) => world.dispatch('companion_recall', { ...filters, ...args });
  assert.match(await browse({ limit: 1 }), /共 2 条.*offset=1[\s\S]*2025-12-31.*0.90.*放烟花/);
  const second = await browse({ limit: 1, offset: 1 });
  assert.match(second, /2025-01-01.*episode.*午夜去听钟声.*howIFelt.*我有点紧张/);
  assert.ok(second.includes(first));
  assert.match(await world.dispatch('companion_recall', { action: 'read', id: first }), /我有点紧张/);
  assert.match(await browse({ sort: 'oldest' }), /听钟声[\s\S]*烟花/);
  assert.match(await browse({ sort: 'newest' }), /烟花[\s\S]*听钟声/);
  assert.match(await browse({ kind: 'fact' }), /共 1 条[\s\S]*爱喝茶/);
  const full = await browse({ scope: '*', includeArchived: true });
  assert.match(full, /共 4 条/);
  assert.match(full, /归档原文/);
  assert.match(full, /游泳/);
  assert.doesNotMatch(full, /未审核导入|去年散步|明年的早餐|爱喝茶/);
  for (const bad of [{ offset: -1 }, { sort: 'bad' }, { limit: 31 }, { minImportance: 2 }, { from: '2025-02-30' }]) {
    await assert.rejects(browse(bad));
  }
});

test('手记跨越末尾三十篇按关键词和时间翻页，纪念卡全文带双人续写、落款与关联标签', async t => {
  const { world, dir, rpc } = fixture(t);
  const journal = (args = {}) => world.dispatch('companion_journal', { action: 'read', ...args });
  appendJournal(dir, { ts: '2024-12-31T16:00:00Z', kind: '手记', text: '元旦的茶' });
  for (let i = 0; i < 36; i++) appendJournal(dir, { ts: new Date(Date.UTC(2025, 1, i + 1)).toISOString(),
    kind: '手记', text: '第' + i + '杯茶' });
  assert.match(await journal(), /共 37 篇.*offset=3[\s\S]*第35杯茶[\s\S]*第34杯茶[\s\S]*第33杯茶/);
  assert.match(await journal({ order: 'oldest', limit: 30, query: '茶' }), /offset=30[\s\S]*元旦的茶[\s\S]*第28杯茶/);
  assert.match(await journal({ offset: 36 }), /元旦的茶/);
  assert.match(await journal({ from: '2025-01-01', to: '2025-01-01' }), /共 1 篇[\s\S]*元旦/);
  assert.match(await journal({ query: '元旦' }), /共 1 篇/);
  await assert.rejects(journal({ from: '2025-12-31', to: '2025-01-01' }), /起始/);
  const memoryId = world.memoryStore.add({ text: '一起煮茶', kind: 'episode', tags: ['红茶'] }).id;
  const card = upsertMilestone(dir, { date: '2025-01-01', title: '茶会', kind: 'anniversary', memoryId,
    userNote: '主人原文', companionNote: '我'.repeat(120) + '的原文', companionMood: '开心' });
  upsertMilestone(dir, { date: '2024-12-31', title: '去年' });
  for (const [text, mood] of [['再来一杯', '期待'], ['甜甜的', '满足']]) {
    appendMilestoneEntry(dir, { id: card.id, author: 'companion', text, mood });
  }
  appendMilestoneEntry(dir, { id: card.id, author: 'user', text: '加点糖' });
  const list = await world.dispatch('companion_milestone', { action: 'list', from: card.date, to: card.date });
  assert.ok(list.includes(card.id));
  assert.doesNotMatch(list, /去年/);
  const read = await world.dispatch('companion_milestone', { action: 'read', id: card.id });
  for (const value of [card.title, card.kind, card.date, card.userNote, card.companionNote, '开心', '再来一杯', '期待', '甜甜的', '满足', '加点糖', '红茶']) {
    assert.ok(read.includes(value), value);
  }
  const preview = await rpc('life_year_book_invite_preview', { key: '2025' });
  assert.match(preview.text, /companion_recall\(action="browse".*2025-01-01.*2025-12-31.*companion_journal.*oldest.*companion_milestone\(action="read".*companion_dining.*companion_outing/);
});

test('单宠关闭邻里时双活动复用原装词表和切段，工具回执与宿主气泡去重且兼容旧调用', async t => {
  const { world, dir, dataDir, rows, start, cfg } = fixture(t);
  writeJsonAtomic(join(dataDir, 'figures', '鲸鱼', 'figure.json'), { vocab: [
    { id: 'paw', names: { zh: ['举爪'] } }, { id: 'cast', names: { zh: ['撒星星'] } },
  ] });
  await start();
  assert.ok(!world.neighborhood);
  assert.equal(world.tools().length, 20);
  assert.doesNotMatch(JSON.stringify(world.tools()), /companion_neighborhood|companion_lounge_publish|companion_group_activity/);
  assert.doesNotMatch(JSON.stringify(world.envPromptVars()), /邻里|neighborhood/);
  const ctx = { dataDir: dir, now: new Date(), tz: 'Asia/Shanghai' };
  await handleCompanionDiningTool(ctx, { action: 'eat', mode: 'delivery', dish: '糖拌西红柿' });
  await handleCompanionOutingTool(ctx, { action: 'go', place: '猫咖', companion: '小满' });
  const tool = (script: string) => world.outputTap().onEvent({ type: 'response.output_item.added',
    item: { type: 'function_call', name: 'pet_say', arguments: JSON.stringify({ script }) } });
  tool('【smug, paw】尝一口<love, cast>好甜<wink>');
  rows.push({ cursor: 1, source: 'desktop-pet', senderKey: 'desktop-pet.self',
    meta: { kind: 'say', beats: [{ mood: 'smug', text: '尝一口好甜' }] } });
  world.onTurnEnded();
  tool('【脸红】【paw】嘿嘿<思考>还想吃');
  world.onTurnEnded();
  tool('【smug】第一段<love, paw>第二段');
  rows.push({ cursor: 2, source: 'desktop-pet', senderKey: 'desktop-pet.self',
    meta: { kind: 'say', beats: [{ text: '第一段' }, { text: '第二段' }] } });
  world.onTurnEnded();
  const now = Date.now();
  const speech = ['【笑】旧气泡', { text: '新气泡', segments: [{ text: '新气泡', mood: 'happy' as const }] }];
  recordDiningSpeech(dir, speech, now, now);
  recordOutingSpeech(dir, speech, now, now);
  for (const interactions of [readDiningState(dir).session!.interactions, readOutingState(dir).session!.interactions!]) {
    const lines = interactions.filter(i => i.kind === 'say');
    assert.deepEqual(lines.map(i => i.text), ['尝一口好甜', '嘿嘿还想吃', '第一段 第二段', '旧气泡', '新气泡']);
    assert.deepEqual(lines[0].segments, [
      { text: '尝一口', mood: 'happy', moodLabel: '得意·举爪' }, { text: '好甜', mood: 'love', moodLabel: '撒星星' },
    ]);
    assert.deepEqual(lines[1].segments?.map(s => s.moodLabel), ['脸红·举爪', '思考']);
    assert.deepEqual(lines[2].segments?.map(s => s.moodLabel), ['得意', '举爪']);
    assert.deepEqual(lines[4].segments, [{ text: '新气泡', mood: 'happy' }]);
  }
  assert.equal(existsSync(cfg.neighborhoodSharedDir), false);
  assert.equal(existsSync(join(dir, 'neighborhood')), false);
});

test('工具描述总数、事件数和三个工具的大小守恒', () => {
  const d = JSON.parse(readFileSync(new URL('../describe.json', import.meta.url), 'utf8'));
  assert.equal(d.tools.length, 23);
  assert.equal(d.events.length, 36);
  for (const [name, max] of Object.entries({ companion_letter: 1500, companion_dining: 2200, companion_outing: 2200 })) {
    assert.ok(JSON.stringify(d.tools.find((tool: { name: string }) => tool.name === name)).length <= max);
  }
});

test('纪念卡片与时光年鉴支持万字长信不截断且邀请正文移除 800 字限制', async t => {
  const { world, dir, start } = fixture(t);
  await start();
  const longOwner = '岁'.repeat(10500);
  const longReply = '念'.repeat(11000);
  const longExtra = '续'.repeat(10200);
  const card = upsertMilestone(dir, {
    id: 'yearbook-2026',
    date: '2026-12-31',
    title: '2026 · 时光年鉴',
    kind: 'moment',
    userNote: longOwner,
  });
  await world.dispatch('companion_milestone', {
    action: 'update',
    id: card.id,
    companionNote: longReply,
    companionMood: '暖暖的',
  });
  appendMilestoneEntry(dir, { id: card.id, author: 'user', text: longExtra });
  const saved = readMilestones(dir).find(c => c.id === card.id)!;
  assert.equal(saved.userNote.length, 10500);
  assert.equal(saved.companionNote.length, 11000);
  assert.equal(saved.entries?.[0]?.text.length, 10200);
  const readOut = await world.dispatch('companion_milestone', { action: 'read', id: card.id });
  assert.ok(readOut.includes(longReply));
  const preview = buildYearBookInviteText({
    book: {
      key: '2026', from: '2026-01-01', to: '2026-12-31', title: '2026 · 时光年鉴',
      ownerNote: '', companionNote: '', companionMood: '', updatedAt: '',
      stats: { daysTogether: 100, activeDays: 80, memoryCount: 50, journalCount: 20, milestoneCount: 5 },
      outing: { total: 0, together: 0, topPlaces: [] },
      dining: { total: 0, together: 0, cooked: 0, topDishes: [], soulFlavor: '' },
      highlights: { milestones: [], journals: [] },
      allMilestones: [], allJournals: [], photos: [],
      selectedPhotoIds: [], selectedMilestoneIds: [], selectedJournalTs: [],
      includeNeighborhoodInExport: false, includeNeighborhoodInInvite: false,
    } as never,
    cardId: card.id,
    config: { guidance: '引'.repeat(1200) },
  });
  assert.doesNotMatch(preview, /800\s*字以内/);
  assert.ok(preview.includes('引'.repeat(1200)));
});
