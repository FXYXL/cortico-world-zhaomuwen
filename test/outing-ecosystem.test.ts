import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { exportAssetBundle, importAssetBundle } from '../src/backup.ts';
import { companionDefaults } from '../src/config.ts';
import { COMPANION_WORLD } from '../src/definition.ts';
import type { LifeService } from '../src/life/bridge.ts';
import { readMilestones } from '../src/life/milestones.ts';
import { buildFreeWakeText, buildPlanInvitationText, buildSegmentMomentText } from '../src/life/planner.ts';
import {
  capabilitiesFilePath, emptyDayActual, readCapabilities, readDayActual, readDayTypes, writeDayPlan,
} from '../src/life/store.ts';
import { getKeepsakeMemoryDetail, placeKeepsakeInRoom } from '../src/outing/room-bridge.ts';
import {
  readOutingKeepsakes, readOutingPlacesFile, readOutingState, saveBuiltinPlaceOverride, saveCustomOutingPlace, writeOutingState,
} from '../src/outing/store.ts';
import { attachOutingDrawPhotos, type OutingToolContext } from '../src/outing/service.ts';
import type { OutingActionResult, OutingOverviewPayload } from '../src/outing/types.ts';
import { createRoomSpace, deleteRoomSpace, listRoomSpaces, readRoomState, updateRoomSpace } from '../src/room/store.ts';
import { writeJsonAtomic } from '../src/store.ts';
import type { CompanionState } from '../src/state.ts';
import { readGalleryRecords, saveGalleryImage } from '../src/studio/imggen-store.ts';
import { upsertStudioEntry } from '../src/studio/library.ts';
import { readWardrobeState } from '../src/studio/wardrobe.ts';
import { localParts } from '../src/time.ts';
import type {
  CalendarDayDetailPayload, CalendarMonthPayload, DashboardData, MonthBookExportResult, RoomSnapshot,
} from '../src/webui/api/types.ts';
import { CompanionWorld } from '../src/world.ts';

const ctx = {
  role: 'test',
  log: { trace() {}, debug() {}, info() {}, warn() {}, error() {}, emit() {}, child() { return this; } },
};

function setup(t: TestContext) {
  const base = mkdtempSync(join(tmpdir(), 'cw-outing-eco-'));
  const cfg = { ...companionDefaults(), builtinOutingEnabled: true, builtinRoomEnabled: true, lifeEngineEnabled: true };
  const world = new CompanionWorld({ dataDir: base, cfg, timezone: 'Asia/Shanghai' } as never);
  t.after(async () => {
    await world.stop();
    rmSync(base, { recursive: true, force: true });
  });
  const dir = join(base, 'private-companion');
  const invoke = world.webUi().invoke!;
  const rpc = async <T = unknown>(method: string, ...args: unknown[]) => await invoke('life', method, args) as T;
  const overview = () => rpc<OutingOverviewPayload>('outing_overview');
  return { dir, cfg, world, rpc, overview };
}

test('旧能力槽位自动修正可用性，漫游与日程开关独立，关闭时不注册、不注入、不建档', async (t) => {
  const { dir, cfg, world, rpc, overview } = setup(t);
  cfg.builtinOutingEnabled = false;
  const slots = readCapabilities(dir).slots.filter((s) => ['places', 'outing'].includes(s.slot));
  assert.equal(slots.length, 2);
  assert.ok(slots.every((s) => s.provider === 'off' && s.builtinAvailable));
  writeJsonAtomic(capabilitiesFilePath(dir), {
    slots: slots.map((s) => ({ ...s, builtinAvailable: false, provider: 'builtin' })),
  });
  const capabilities = readCapabilities(dir);
  for (const slot of slots) {
    const loaded = capabilities.slots.find((s) => s.slot === slot.slot)!;
    assert.equal(loaded.builtinAvailable, true);
    assert.equal(loaded.provider, 'builtin');
  }
  for (const enabled of [false, true]) {
    cfg.builtinOutingEnabled = enabled;
    const { builtinFlags } = await rpc<{ builtinFlags: { outing: boolean } }>('life_overview');
    assert.equal(builtinFlags.outing, enabled);
    assert.equal((await rpc<DashboardData>('dashboard')).builtins?.outing, enabled);
    assert.equal(world.tools().some((tool) => tool.name === 'companion_outing'), enabled);
    const date = '2026-12-20';
    const plan = buildPlanInvitationText({
      targetDate: date, weekday: '周日', pickedDayType: readDayTypes(dir)[0],
      recentMemories: [], recentActuals: [], dueTodos: [], preferences: [], capabilities, builtinFlags,
    });
    const moment = buildSegmentMomentText({
      date, nowHm: '09:00', reason: 'advance', capabilities, builtinFlags,
      current: { start: '09:00', end: '10:00', activity: '散步', category: 'outing', location: '早市' },
    });
    const free = buildFreeWakeText({
      slot: '09:00', nowHm: '09:00', nowMinutes: 540, plan: null, actual: emptyDayActual(date),
      energy: 80, moodLabel: '开心', kind: 'free', capabilities, builtinFlags, whispers: [],
    });
    if (enabled) {
      assert.match(plan, /companion_outing\(action="places"\).*location.*scene.*不提前出发/);
      assert.doesNotMatch(plan, /go\/wander/);
      assert.match(moment, /companion_outing\(action="go"\).*抵达进门.*途中轻唤.*wander.*home/);
      assert.match(free, /慢慢逛.*途中轻唤.*home 收尾/);
      assert.doesNotMatch(moment + free, /autoHome/);
    } else {
      assert.doesNotMatch(plan + moment + free, /companion_outing|autoHome|城中风物/);
      await assert.rejects(overview(), /未开启/);
      await assert.rejects(rpc('outing_go', '早市'), /未开启/);
      assert.equal(existsSync(join(dir, 'outing')), false);
    }
  }
});

test('工具和面板共用离房与归位钩子，重复回家只留一条实录，用户纸条优先', async (t) => {
  const { dir, cfg, world, rpc } = setup(t);
  const tool = world.tools().find((s) => s.name === 'companion_outing')!;
  await tool.handler({ action: 'go', place: '早市', companion: '小满' }, ctx);
  const away = (await rpc<RoomSnapshot>('room_snapshot')).presence;
  assert.equal(away.isAway, true);
  assert.match(away.awayNote!, /老街早市/);
  cfg.builtinOutingEnabled = false;
  assert.equal((await rpc<RoomSnapshot>('room_snapshot')).state.character.outing, undefined);
  cfg.builtinOutingEnabled = true;
  await rpc('outing_wander', { spot: '石拱门', note: '晨光很好' });
  assert.match((await rpc<RoomSnapshot>('room_snapshot')).presence.awayNote!, /老街早市.*石拱门/);
  await rpc('outing_home', { note: '一起吃早饭' });
  const trip = readOutingState(dir).trips[0];
  assert.equal(readRoomState(dir).character.manualSpot, undefined);
  assert.notEqual((await rpc<RoomSnapshot>('room_snapshot')).presence.source, 'manual');
  const hooks = (world as unknown as { outingHooks(): OutingToolContext['hooks'] }).outingHooks();
  await hooks!.onHome!(trip);
  const done = readDayActual(dir, trip.date).done;
  assert.equal(done.length, 1);
  assert.equal(done[0].sourceRef, 'outing:' + trip.id);
  assert.equal(done[0].category, 'outing');
  assert.match(done[0].activity, /小满.*老街早市/);
  assert.match(done[0].note, /石拱门.*一起吃早饭/);

  cfg.lifeEngineEnabled = false;
  await rpc('outing_go', { placeId: 'night-market' });
  const state = readRoomState(dir);
  state.character.manualStatus = '手写纸条';
  await rpc('room_save_state', state);
  await tool.handler({ action: 'wander' }, ctx);
  await tool.handler({ action: 'home' }, ctx);
  assert.equal(readRoomState(dir).character.manualStatus, '手写纸条');
  assert.equal(readDayActual(dir, trip.date).done.length, 1);
  await rpc('outing_go', '夜市');
  cfg.builtinRoomEnabled = false;
  await rpc('outing_home');
  cfg.builtinRoomEnabled = true;
  assert.equal((await rpc<RoomSnapshot>('room_snapshot')).state.character.manualSpot, undefined);
});

test('拾物落位可移动且唯一，旅行照片可回看，直接删物件、删房与从架上撤回均同步', async (t) => {
  const { dir, cfg, rpc, overview } = setup(t);
  await rpc('outing_go', { place: '早市', companion: '小满' });
  await rpc('outing_wander', { keepsake: '蓝边小瓷碗', photoAngle: '白汽' });
  await rpc('outing_wander', { keepsake: '桂花米糕' });
  await rpc('outing_home', { note: '桂花香' });
  const { trips: [trip], keepsakes: [one, two] } = await overview();
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';
  const { record } = saveGalleryImage(dir, Buffer.from(png, 'base64'), 'png', {
    profileId: 'test', profileName: '旅拍', backend: 'cloud', model: '', prompt: '', composedPrompt: '',
    characters: [], outfits: [], scene: '早市', props: [], keywords: {}, refCount: 0, source: 'panel',
  });
  await rpc('outing_trip_bind_photo', { photoId: trip.photos[0].id, galleryId: record.id });
  const detail = getKeepsakeMemoryDetail(dir, one.id);
  assert.equal(detail.placeName, trip.placeName);
  assert.equal(detail.date, trip.date);
  assert.equal(detail.companion, '小满');
  assert.equal(detail.note, '桂花香');
  assert.ok(detail.postcard);
  assert.equal(detail.photos[0].filename, record.filename);
  assert.equal(detail.photos[0].dataUrl, 'data:image/png;base64,' + png);
  assert.deepEqual(await rpc('outing_keepsake_detail', one.id), detail);
  await rpc('outing_keepsake_place_room', { keepsakeId: one.id });
  placeKeepsakeInRoom(dir, two.id);
  const snapshot = await rpc<RoomSnapshot>('room_snapshot');
  assert.equal(snapshot.links.souvenirIcons?.[one.id], one.icon);
  assert.equal(snapshot.links.souvenirIcons?.[two.id], two.icon);
  const objects = () => listRoomSpaces(readRoomState(dir)).flatMap((r) => r.objects)
    .filter((o) => o.action.type === 'souvenir');
  const [a, b] = objects();
  assert.notDeepEqual([a.x, a.y], [b.x, b.y]);
  assert.deepEqual(a.action, { type: 'souvenir', keepsakeId: one.id });
  const { room } = createRoomSpace(dir, { name: '小书房' });
  const placement = placeKeepsakeInRoom(dir, one.id, {
    roomId: room.id, x: 66, y: 45, label: '蓝碗', image: { kind: 'gallery', ref: record.id },
  });
  assert.equal(objects().length, 2);
  assert.deepEqual(placement, { roomId: room.id, objectId: a.id, label: '蓝碗' });
  assert.equal(objects().find((o) => o.id === a.id)?.image?.ref, record.id);
  const location = (id: string) => readOutingKeepsakes(dir).find((k) => k.id === id)?.roomPlacement;
  assert.deepEqual(location(one.id), placement);
  deleteRoomSpace(dir, room.id);
  assert.equal(location(one.id), undefined);
  updateRoomSpace(dir, 'main', { objects: [] });
  assert.equal(location(two.id), undefined);
  placeKeepsakeInRoom(dir, one.id);
  await rpc('outing_keepsake_remove_room', one.id);
  assert.equal(location(one.id), undefined);
  assert.equal(objects().length, 0);

  placeKeepsakeInRoom(dir, two.id);
  cfg.builtinOutingEnabled = false;
  await rpc('room_space_update', 'main', { objects: [] });
  assert.ok(location(two.id));
  cfg.builtinOutingEnabled = true;
  assert.ok((await overview()).keepsakes.every((item) => !item.roomPlacement));
  assert.equal(location(two.id), undefined);
});

test('未预留取景点的手账可补相册照，重复提交不重复追加', async (t) => {
  const { dir, rpc, overview } = setup(t);
  const { trip } = await rpc<OutingActionResult>('outing_go', { place: '夜市', autoHome: true });
  assert.ok(trip);
  assert.equal(trip.photos.length, 0);
  const { record } = saveGalleryImage(dir, Buffer.from('iVBORw0KGgo=', 'base64'), 'png', {
    profileId: 'test', profileName: '相册', backend: 'cloud', model: '', prompt: '', composedPrompt: '',
    characters: [], outfits: [], scene: '夜市灯影', props: [], keywords: {}, refCount: 0, source: 'panel',
  });
  const binding = { tripId: trip.id, galleryId: record.id };
  await assert.rejects(rpc('outing_trip_bind_photo', { ...binding, galleryId: 'missing' }), /未找到/);
  await rpc('outing_trip_bind_photo', binding);
  await rpc('outing_trip_bind_photo', binding);
  const { photos } = (await overview()).trips[0];
  assert.equal(photos.length, 1);
  assert.equal(photos[0].galleryId, record.id);
  assert.equal(photos[0].angle, record.scene);
  await rpc('room_space_update', 'main', { frameGalleryId: record.id, frameMode: 'pinned' });
  assert.equal(readRoomState(dir).frameGalleryId, record.id);
});

test('按行程日期汇总日历与两种回忆册，关闭后隐藏手账，空月保持原样', async (t) => {
  const { dir, cfg, rpc } = setup(t);
  cfg.builtinRoomEnabled = false;
  cfg.lifeEngineEnabled = false;
  for (const companion of ['小满', '小满', '']) {
    const result = await rpc<OutingActionResult>('outing_go', { place: '早市', companion, steps: 2, autoHome: true, note: '<晴天>' });
    assert.ok(result.ok && result.trip && !result.session);
  }
  assert.equal(existsSync(join(dir, 'room')), false);
  const { date } = readOutingState(dir).trips[0];
  const month = date.slice(0, 7);
  writeJsonAtomic(join(dir, 'life', 'statutory-holidays.json'), {
    [date.slice(0, 4)]: { fetchedAt: new Date().toISOString(), source: 'holiday-cn', days: {} },
  });
  const calendar = await rpc<CalendarMonthPayload>('calendar_month', month);
  const summary = calendar.days.find((d) => d.date === date)!;
  assert.equal(summary.outingCount, 3);
  assert.deepEqual(summary.outingPlaces, ['老街早市']);
  assert.deepEqual(summary.outingCompanions, ['小满']);
  assert.equal(calendar.days.find((d) => d.date !== date)?.outingCount, undefined);
  const details = await rpc<CalendarDayDetailPayload>('calendar_day', date);
  assert.equal(details.outings?.length, 3);
  assert.equal(details.outings?.[0].visited.length, 2);
  for (const format of ['markdown', 'html']) {
    const book = await rpc<MonthBookExportResult>('calendar_export_month_book', month, format);
    assert.equal(book.stats.activeDays, 1);
    assert.equal(book.stats.outingCount, 3);
    assert.equal(book.stats.outingCompanionCount, 2);
    assert.deepEqual(book.stats.outingPlaces, ['老街早市']);
    assert.match(book.content, /漫游 3 次.*同游 2 次.*老街早市/);
    assert.match(book.content, /小满/);
    if (format === 'html') assert.match(book.content, /&lt;晴天&gt;/);
  }
  const empty = await rpc<MonthBookExportResult>('calendar_export_month_book', '2001-02', 'markdown');
  assert.doesNotMatch(empty.content, /漫游/);
  cfg.builtinOutingEnabled = false;
  assert.equal((await rpc<CalendarDayDetailPayload>('calendar_day', date)).outings, undefined);
  assert.doesNotMatch((await rpc<MonthBookExportResult>('calendar_export_month_book', month)).content, /漫游/);
});

test('资产包只带自建地点与稀疏覆盖，合并按编号更新，覆盖保留目标实例手账', async (t) => {
  const src = setup(t);
  const dst = setup(t);
  saveCustomOutingPlace(src.dir, { id: 'shared', name: '海边小店' });
  saveCustomOutingPlace(src.dir, { id: 'new', name: '山下' });
  saveBuiltinPlaceOverride(src.dir, 'night-market', { desc: '桥边' });
  await src.rpc('outing_go', { place: '夜市', note: '私人游记', autoHome: true });
  await src.rpc('outing_go', { place: '早市', companion: '私人同行' });
  const bundle = exportAssetBundle(src.dir, ['outing_places']);
  assert.deepEqual(Object.keys(bundle.data), ['outing_places']);
  assert.deepEqual(bundle.data.outing_places, readOutingPlacesFile(src.dir));
  assert.deepEqual(bundle.data.outing_places?.overrides, { 'night-market': { desc: '桥边' } });
  const mixed = exportAssetBundle(src.dir, ['outing_places', 'room_layout']);
  assert.doesNotMatch(JSON.stringify(mixed), /trips|session|私人|老街早市|手账已收好/);
  saveCustomOutingPlace(dst.dir, { id: 'shared', name: '旧名' });
  saveCustomOutingPlace(dst.dir, { id: 'local', name: '本地店' });
  saveBuiltinPlaceOverride(dst.dir, 'night-market', { sceneName: '保留场景' });
  await dst.rpc('outing_go', { place: '早市', autoHome: true });
  const before = readOutingState(dst.dir);
  const merged = importAssetBundle(dst.dir, bundle, 'merge');
  assert.deepEqual(merged.summary.outing_places, { added: 1, updated: 2, skipped: 0 });
  const file = readOutingPlacesFile(dst.dir);
  assert.deepEqual(file.custom.map((p) => p.name), ['海边小店', '本地店', '山下']);
  assert.deepEqual(file.overrides['night-market'], { sceneName: '保留场景', desc: '桥边' });
  const replaced = importAssetBundle(dst.dir, bundle, 'overwrite');
  assert.equal(replaced.summary.outing_places?.updated, 3);
  assert.deepEqual(readOutingPlacesFile(dst.dir), bundle.data.outing_places);
  assert.deepEqual(readOutingState(dst.dir), before);
});

test('面板地点、心愿、手账、旅拍与纪念墙串联，同一趟重复升格不重复建卡', async (t) => {
  const { dir, rpc, overview } = setup(t);
  upsertStudioEntry(dir, { category: 'scenes', name: '夜市灯海', aliases: ['烟火夜市'] });
  await rpc('outing_place_save', { id: 'custom', name: '桥头' });
  await rpc('outing_place_save', { id: 'night-market', desc: '新夜市' });
  await rpc('outing_wish_add', { placeId: 'night-market' });
  const start = await overview();
  assert.ok(start.timePhaseLabel && start.weather && start.roomsSummary.length);
  const night = start.places.find((p) => p.id === 'night-market')!;
  assert.ok(night.hoursState && night.wished);
  assert.equal(night.desc, '新夜市');
  assert.equal(night.resolvedSceneName, '夜市灯海');
  assert.deepEqual(start.sceneNames, ['夜市灯海']);
  await rpc('outing_place_reset', 'night-market');
  await rpc('outing_place_delete', 'custom');
  assert.deepEqual(readOutingPlacesFile(dir), { custom: [], overrides: {} });
  const wish = start.wishes[0];
  await rpc('outing_wish_toggle', wish.id);
  assert.equal((await overview()).wishes[0].done, true);
  await rpc('outing_wish_toggle', wish.id);
  assert.equal((await rpc<OutingActionResult>('outing_go', '不存在的地点')).ok, false);
  const go = await rpc<OutingActionResult>('outing_go', '夜市');
  assert.ok(go.ok && go.session);
  await rpc('outing_wander', { photoAngle: '糖画车', galleryId: 'cover' });
  await rpc('outing_home', { mood: '开心' });
  const after = await overview();
  const trip = after.trips[0];
  assert.equal(after.wishes[0].tripId, trip.id);
  assert.equal(after.places.find((p) => p.id === trip.placeId)?.footprint?.visitCount, 1);
  await rpc('outing_trip_star', trip.id);
  assert.equal((await overview()).trips[0].starred, true);
  await rpc('outing_trip_promote_milestone', { tripId: trip.id });
  await rpc('outing_trip_promote_milestone', trip.id);
  const cards = readMilestones(dir);
  assert.equal(cards.length, 1);
  assert.match(cards[0].title, /烟火夜市/);
  assert.equal(cards[0].kind, 'moment');
  assert.equal(cards[0].date, trip.date);
  assert.equal(cards[0].coverGalleryId, 'cover');
  assert.equal(cards[0].companionNote, trip.postcard);
  await rpc('outing_wish_delete', wish.id);
  await rpc('outing_trip_delete', trip.id);
  assert.equal((await overview()).trips.length, 0);
  assert.equal((await overview()).wishes.length, 0);
  assert.equal(readMilestones(dir).length, 1);
});

test('普通回合捕获独行分享、同游气泡与正文，清理标签、去重，回家和中止不记录', async (t) => {
  const { world, rpc, dir, cfg } = setup(t);
  const tap = world.outputTap();
  const say = (script: string) => {
    tap.onEvent({ type: 'response.output_item.added', item: { type: 'function_call', id: 'a', name: 'pet_say' } });
    tap.onEvent({ type: 'response.function_call_arguments.delta', item_id: 'a', delta: '{"script":' });
    tap.onEvent({ type: 'response.function_call_arguments.delta', item_id: 'a', delta: JSON.stringify(script) + '}' });
    world.onTurnEnded();
  };
  say('准备出门');
  assert.equal(existsSync(join(dir, 'outing', 'state.json')), false);
  await rpc('outing_go', { place: '海洋馆', notify: false });
  say('一个人');
  say('【微笑】一个人');
  assert.deepEqual(readOutingState(dir).session?.interactions?.map((i) => i.text), ['一个人']);
  await rpc('outing_home', { notify: false });
  await rpc('outing_go', { place: '海洋馆', companion: '小满', notify: false });
  await rpc('outing_wander', { spot: '水母厅', notify: false });
  tap.onEvent({ type: 'response.output_text.delta', delta: '中止的正文' });
  tap.onAbort?.('中止');
  say('【微笑】【招手】  你看！【开心】\n  好像小伞。');
  say('你看！ 好像小伞。');
  say('【眨眼】');
  const first = readOutingState(dir).session!.interactions!;
  assert.equal(first.length, 1);
  assert.deepEqual(first[0], {
    id: first[0].id,
    by: 'companion',
    kind: 'say',
    text: '你看！ 好像小伞。',
    segments: [
      { text: '你看！', mood: 'happy', moodLabel: '微笑·招手' },
      { text: '好像小伞。', mood: 'happy', moodLabel: '开心' },
    ],
    spot: '水母厅',
    at: first[0].at,
  });
  assert.ok(first[0].id && first[0].at > 0);
  for (const [name, args] of [
    ['pet_ask', { question: '【探头】喜欢吗？' }], ['console_send', { text: '蓝色的。' }],
    ['sovits_speak', { text: '再看一眼。' }], ['companion_draw', { text: '隐藏参数' }],
  ] as const) {
    tap.onEvent({ type: 'response.output_item.added', item: { type: 'function_call', id: name, name } });
    tap.onEvent({ type: 'response.function_call_arguments.done', item_id: name, arguments: JSON.stringify(args) });
  }
  tap.onEvent({ type: 'response.output_text.delta', delta: '【轻声】一起' });
  tap.onEvent({ type: 'response.output_text.delta', delta: '走吧。' });
  world.onTurnEnded();
  cfg.builtinOutingEnabled = false;
  say('开关关闭');
  cfg.builtinOutingEnabled = true;
  await rpc('outing_home', { notify: false });
  say('回家啦');
  assert.deepEqual(readOutingState(dir).trips[0].interactions?.map((i) => i.text),
    ['你看！ 好像小伞。', '喜欢吗？', '蓝色的。', '再看一眼。', '一起走吧。']);
});

test('独行只在出发、逛站、旅拍、轻唤和已送达漫游事件后十分钟内收录，闲聊与回话不续期', async (t) => {
  const { world, dir, rpc } = setup(t);
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-05-08T15:00:00+08:00') });
  const move = (mins: number) => t.mock.timers.tick(mins * 60_000);
  const reply = (delta: string) => {
    world.outputTap().onEvent({ type: 'response.output_text.delta', delta });
    world.onTurnEnded();
  };
  await rpc('outing_go', { place: '海洋馆', notify: false });
  move(10);
  reply('刚进门');
  move(1);
  const internal = world as unknown as { state: CompanionState };
  internal.state.lastTalkAt = new Date().toISOString();
  reply('普通聊天');
  await rpc('outing_wander', { spot: '水母厅', notify: false });
  reply('像小伞');
  move(11);
  const state = readOutingState(dir);
  state.session!.photos.push({ id: 'a', at: Date.now(), spot: '水母厅', angle: '仰望' });
  writeOutingState(dir, state);
  reply('给你看照片');
  move(11);
  await rpc('outing_pulse');
  reply('继续逛逛');
  move(11);
  const event = { source: world.id, type: 'companion.outing.pulse' };
  world.onEventsSettled([event], 'discarded');
  reply('未送达');
  world.onEventsSettled([event], 'delivered');
  reply('还想看鲸鱼');
  move(11);
  reply('聊点别的');
  const entries = readOutingState(dir).session!.interactions!;
  assert.deepEqual(entries.map((i) => i.text), ['刚进门', '像小伞', '给你看照片', '继续逛逛', '还想看鲸鱼']);
  assert.ok(entries.slice(1).every((i) => i.by === 'companion' && i.kind === 'say' && i.spot === '水母厅'));
});

test('沉寂超过十二分钟不收系统轮，主人互动和本轮同游事件能恢复捕获', async (t) => {
  const { dir, world, rpc } = setup(t);
  await rpc('outing_go', { place: '早市', companion: '小满', notify: false });
  const state = readOutingState(dir);
  state.session!.startedAt -= 13 * 60_000;
  writeOutingState(dir, state);
  const reply = (delta: string) => {
    world.outputTap().onEvent({ type: 'response.output_text.delta', delta });
    world.onTurnEnded();
  };
  reply('无关系统轮');
  assert.deepEqual(readOutingState(dir).session?.interactions, []);
  await rpc('outing_interact', { text: '尝一口？' });
  reply('好呀。');
  const updated = readOutingState(dir);
  updated.session!.interactions![0].at -= 13 * 60_000;
  writeOutingState(dir, updated);
  reply('不能自己续期');
  world.onEventsSettled([{ type: 'companion.outing.pulse', source: world.id }], 'delivered');
  reply('再看看。');
  assert.deepEqual(readOutingState(dir).session?.interactions?.map((i) => i.text), ['尝一口？', '好呀。', '再看看。']);
});

test('同游和主动回执共用可见输出，十一分钟前的主人发言仍有效，超时后工具调用可重新开启窗口', async (t) => {
  const { dir, world, rpc } = setup(t);
  await rpc('outing_go', { place: '海洋馆', companion: '小满', notify: false });
  const now = Date.now();
  const state = readOutingState(dir);
  state.session!.startedAt = now - 30 * 60_000;
  writeOutingState(dir, state);
  const event = {
    type: 'desktop-pet.message', origin: 'external', source: 'desktop-pet', senderKey: 'desktop-pet.text',
    text: '小鲸鱼呢？', ts: new Date(now - 11 * 60_000).toISOString(),
  };
  Object.assign(world, { host: { store: { latestCursor: () => 1, range: () => [event] } } });
  world.onEventsSettled([{ type: 'companion.proactive', source: world.id }], 'delivered');
  const tap = world.outputTap();
  tap.onEvent({ type: 'response.output_item.added', item: { type: 'function_call', name: 'pet_say', id: 'a' } });
  tap.onEvent({ type: 'response.function_call_arguments.done', item_id: 'a', arguments: '{"script":"【招手】在这里！"}' });
  tap.onEvent({ type: 'response.output_text.delta', delta: '在这里！' });
  world.onTurnEnded();
  assert.deepEqual(readOutingState(dir).session?.interactions?.map((i) => i.text), ['在这里！']);
  Object.assign(world, { host: null, lastUserAt: null });
  tap.onEvent({ type: 'response.output_text.delta', delta: '无关聊天' });
  world.onTurnEnded();
  await world.tools().find((s) => s.name === 'companion_outing')!.handler({ action: 'places' }, ctx);
  tap.onEvent({ type: 'response.output_text.delta', delta: '去下一站吧。' });
  world.onTurnEnded();
  assert.deepEqual(readOutingState(dir).session?.interactions?.map((i) => i.text), ['在这里！', '去下一站吧。']);
});

test('总览列出正名，出发前按别名换装，两条途中换装入口同步手账', async (t) => {
  const { world, cfg, rpc, dir, overview } = setup(t);
  cfg.builtinWardrobeEnabled = true;
  upsertStudioEntry(dir, { category: 'outfits', name: '小兔套装', tags: ['宅家'] });
  upsertStudioEntry(dir, { category: 'outfits', name: '浅蓝裙', aliases: ['蓝裙'], occasions: ['逛街'] });
  const wear = (outfit: string) => rpc('studio_wardrobe_wear', { outfit });
  await wear('小兔套装');
  const start = await overview();
  assert.equal(start.currentOutfit, '小兔套装');
  assert.ok(start.isCurrentOutfitLoungewear);
  assert.deepEqual(new Map(start.outfitOptions.map((o) => [o.name, o.isLoungewear])), new Map([['小兔套装', true], ['浅蓝裙', false]]));
  const go = await rpc<OutingActionResult>('outing_go', { place: '海洋馆', wearOutfit: '蓝裙', notify: false });
  assert.equal(go.session?.outfit, '浅蓝裙');
  assert.doesNotMatch(go.message, /溜出来/);
  await rpc('outing_go', { place: '早市', wearOutfit: '小兔套装' });
  assert.equal((await overview()).currentOutfit, '浅蓝裙');
  await wear('风衣');
  assert.equal(readOutingState(dir).session?.outfit, '风衣');
  const wardrobe = world.tools().find((s) => s.name === 'companion_wardrobe')!;
  await wardrobe.handler({ action: 'wear', outfit: '蓝裙' }, ctx);
  assert.equal(readOutingState(dir).session?.outfit, '浅蓝裙');
  await rpc('outing_home', { notify: false });
  assert.equal(readOutingState(dir).trips[0].outfit, '浅蓝裙');
});

test('组合互动自然送达，特色拾物和自定义拾物去重，回家补收一并入册', async (t) => {
  const { world, rpc, dir } = setup(t);
  const events: string[] = [];
  Object.assign(world, { host: { pushEvent: async (e: { text: string }) => ({ cursor: events.push(e.text) }) } });
  const collect = (name: string, fields = {}) => rpc<OutingActionResult>('outing_keepsake_collect', { name, ...fields });
  assert.equal((await collect('贝壳')).ok, false);
  await rpc('outing_go', { place: '海洋馆', companion: '小满', notify: false });
  await rpc('outing_wander', { spot: '水母厅', notify: false });
  await rpc('outing_interact', { action: '拉起你的手' });
  await rpc('outing_interact', { text: '慢慢走' });
  await rpc('outing_interact', { action: '指向玻璃窗', text: '有小鱼！' });
  assert.match(events[0], /主人（小满）在「深海海洋馆 · 水母厅」拉起你的手/);
  assert.match(events[1], /对你说：「慢慢走」/);
  assert.match(events[2], /指向玻璃窗，并对你说：「有小鱼！」 ——快接住他的反应聊聊吧！/);
  assert.equal((await collect(' ')).ok, false);
  await collect('小鲸布偶', { notify: false });
  await collect('贝壳', { icon: 'star', category: '海边', emoji: '🐚', story: '送给你', notify: true });
  await collect(' 贝壳 ');
  assert.equal(events.length, 4);
  assert.match(events[3], /主人顺手帮你挑了「贝壳」收进袋子里啦~/);
  const session = readOutingState(dir).session!;
  assert.deepEqual(session.interactions?.map((i) => [i.kind, i.action, i.text]), [
    ['action', undefined, '拉起你的手'], ['say', undefined, '慢慢走'], ['combo', '指向玻璃窗', '有小鱼！'],
  ]);
  assert.match(session.keepsakes[0].story, /肚皮上绣着一颗气泡/);
  assert.deepEqual(session.keepsakes[1], { name: '贝壳', icon: 'star', category: '海边', emoji: '🐚', story: '送给你' });
  await rpc('outing_home', { keepsake: '票根', notify: false });
  const trip = readOutingState(dir).trips[0];
  assert.match(trip.postcard, /指向玻璃窗.*有小鱼/);
  assert.deepEqual(trip.keepsakes.map((k) => k.name), ['小鲸布偶', '贝壳', '票根']);
  assert.deepEqual(readOutingKeepsakes(dir).map((k) => k.name), ['小鲸布偶', '贝壳', '票根']);
});

test('面板地点保存清理瞬间，支持内置覆盖、完整长列表与清空', async (t) => {
  const { dir, rpc, overview } = setup(t);
  const moments = Array.from({ length: 15 }, (_, i) => '风吹过第 ' + i + ' 扇窗。');
  await rpc('outing_place_save', { place: { name: '长廊', moments: [' ', '  风吹过第  0 扇窗。', ...moments] } });
  assert.deepEqual(readOutingPlacesFile(dir).custom[0].moments, moments);
  const id = (await overview()).places.find((p) => p.builtin)!.id;
  await rpc('outing_place_save', { id, moments });
  assert.deepEqual(readOutingPlacesFile(dir).overrides[id].moments, moments);
  await rpc('outing_place_save', { id, moments: [] });
  assert.deepEqual(readOutingPlacesFile(dir).overrides[id].moments, []);
});

test('换装提醒读取真实衣柜且不创建行程，独行与同游出发立即通知实际换上的衣服', async (t) => {
  const { world, rpc, dir, cfg, overview } = setup(t);
  const events: Array<{ type: string; text: string; trigger: string }> = [];
  Object.assign(world, {
    profiles: { main: { name: '阿温' } },
    host: { async pushEvent(event: { type: string; text: string }, options: { trigger: string }) {
      return { cursor: events.push({ ...event, trigger: options.trigger }) };
    } },
  });
  const remind = () => rpc<OutingActionResult>('outing_remind_dress', { placeId: 'aquarium', companion: '阿温' });
  cfg.builtinOutingEnabled = false;
  await assert.rejects(remind(), /未开启/);
  assert.equal(events.length, 0);
  assert.ok(!existsSync(join(dir, 'outing')));
  cfg.builtinOutingEnabled = true;
  cfg.builtinWardrobeEnabled = true;
  await rpc('studio_wardrobe_wear', { outfit: '棉睡衣' });
  assert.equal((await overview()).ownerName, '阿温');
  const result = await remind();
  assert.ok(result.ok && result.delivered);
  assert.equal(events[0].type, 'companion.outing.dress');
  assert.equal(COMPANION_WORLD.describe?.events.find((e) => e.type === events[0].type)?.trigger, 'flush');
  assert.equal(events[0].text, '【朝暮温 · 出发准备】主人（阿温）准备带你去「深海海洋馆」逛逛啦！你此刻穿着「棉睡衣」，先去衣柜挑一身舒服的外出服换上，换好就可以出发啦~');
  assert.equal(readOutingState(dir).session, null);
  await rpc('outing_remind_dress', { placeName: '花园' });
  assert.match(events[1].text, /主人准备带你去「花园」/);
  upsertStudioEntry(dir, { category: 'outfits', name: '浅蓝裙', aliases: ['蓝裙'] });
  const go = await rpc<OutingActionResult>('outing_go', { placeId: 'aquarium', wearOutfit: '蓝裙' });
  assert.ok(go.ok && go.delivered);
  assert.equal(events[2].type, 'companion.outing.go');
  assert.match(events[2].text, /主人邀你去「深海海洋馆」散散心，已经帮你把门口的路线铺好啦，慢慢逛、有好玩的随时分享~出发前还顺手帮你换上了「浅蓝裙」~/);
  assert.doesNotMatch(events[2].text, /同游|一起出发/);
  await rpc('outing_home', { notify: false });
  await rpc('outing_go', { placeId: 'aquarium', companion: '阿温', wearOutfit: '风衣' });
  assert.match(events[3].text, /主人（阿温）拉着你一起出发去「深海海洋馆」啦，快回应他一声，一起慢慢逛吧！出发前还顺手帮你换上了「风衣」~/);
  assert.ok(events.every((e) => e.trigger === 'flush'));
});

test('面板带她出发与同行互动立即推送，工具、静默操作与失败操作不自推', async (t) => {
  const { world, rpc, dir, cfg } = setup(t);
  const events: Array<{ type: string; text: string; trigger: string }> = [];
  const host = {
    async pushEvent(event: { type: string; text: string }, options: { trigger: string }) {
      events.push({ ...event, trigger: options.trigger });
      if (event.type === 'companion.outing.interact') {
        assert.ok(readOutingState(dir).session?.interactions?.length);
      }
      return { cursor: events.length };
    },
  };
  Object.assign(world, { host });
  const invoke = (method: string, args = {}) => rpc<OutingActionResult>(method, args);
  assert.equal((await invoke('outing_interact', { kind: 'say', text: '等我' })).ok, false);
  const start = await invoke('outing_go', { place: '海洋馆', companion: '小满' });
  assert.ok(start.delivered);
  assert.ok(events[0].text.endsWith(start.message));
  assert.match(events[0].text, /小满.*一起出发.*深海海洋馆/);
  assert.doesNotMatch(events[0].text, /换上了/);
  await invoke('outing_go', { place: '早市' });
  await invoke('outing_wander', { spot: '水母厅' });
  assert.equal((await invoke('outing_interact', { kind: 'oops', text: '试试' })).ok, false);
  assert.equal((await invoke('outing_interact', { kind: 'say', text: ' ' })).ok, false);
  await invoke('outing_interact', { kind: 'say', text: '像不像小伞？' });
  await invoke('outing_interact', { kind: 'action', text: '轻轻牵住你的手' });
  assert.match(events[2].text, /同游互动.*小满.*深海海洋馆 · 水母厅.*像不像小伞/);
  assert.match(events[3].text, /动作.*轻轻牵住你的手/);
  const tool = world.tools().find((s) => s.name === 'companion_outing')!;
  const reply = await tool.handler({ action: 'wander', spot: '潮间带' }, ctx);
  assert.match(String(reply), /轻轻牵住你的手/);
  await invoke('outing_wander', { notify: false, spot: '珊瑚礁窗' });
  const end = await invoke('outing_home');
  assert.equal(end.trip?.interactions?.length, 2);
  assert.equal(end.trip?.interactions?.[1].spot, '水母厅');
  assert.match(end.trip!.postcard, /小满.*并肩|小满.*脚步/);
  await tool.handler({ action: 'go', place: '夜市', companion: '小满', steps: 2, autoHome: true }, ctx);
  await invoke('outing_go', { placeId: 'aquarium', notify: false });
  await invoke('outing_home', { notify: false });
  assert.deepEqual(events.map((e) => e.type), ['go', 'wander', 'interact', 'interact', 'home'].map((v) => 'companion.outing.' + v));
  assert.ok(events.every((e) => e.trigger === 'flush'));
  cfg.builtinOutingEnabled = false;
  await assert.rejects(invoke('outing_interact', { kind: 'say', text: '还在吗' }), /未开启/);
});

test('自写明信片与自由拾物入册，最新一件自动摆进房间，关闭房间时只留在拾物架', async (t) => {
  const { dir, rpc, cfg } = setup(t);
  await rpc('outing_go', { place: '海洋馆', companion: '阿温' });
  await rpc('outing_wander', { keepsake: '小鲸布偶' });
  await rpc('outing_wander', { keepsake: '玻璃小鱼', category: '吹制玻璃', emoji: '🐠' });
  const postcard = '想和你一起把蓝色带回家。';
  const end = await rpc<OutingActionResult>('outing_home', { postcard, placeInRoom: true });
  assert.equal(end.trip?.postcard, postcard);
  assert.match(end.message, /今日实录已自动记入.*无需重复调 companion_life_log/);
  assert.match(end.message, /小房间已自然归位/);
  assert.match(end.message, /玻璃小鱼.*已摆上小房间架子/);
  assert.match(end.message, /阿温.*并肩.*纪念墙/);
  const [first, last] = readOutingKeepsakes(dir);
  assert.equal(first.roomPlacement, undefined);
  assert.equal(last.category, '吹制玻璃');
  assert.equal(last.emoji, '🐠');
  assert.ok(last.icon && last.roomPlacement);
  assert.ok(listRoomSpaces(readRoomState(dir)).some((r) => r.objects.some((o) =>
    o.action.type === 'souvenir' && o.action.keepsakeId === last.id)));
  cfg.builtinRoomEnabled = false;
  await rpc('outing_go', { place: '夜市' });
  await rpc('outing_wander', { keepsake: '纸兔子' });
  const solo = await rpc<OutingActionResult>('outing_home', { placeInRoom: true });
  assert.equal(readOutingKeepsakes(dir)[0].roomPlacement, undefined);
  assert.match(solo.message, /收进拾物架/);
  assert.doesNotMatch(solo.message, /已摆上|已自然归位/);
});

test('手动轻唤越过次数与冷却即时换景，中途汇合沿用原行程且开场白只记录一次', async (t) => {
  const { world, rpc, dir } = setup(t);
  const invoke = (method: string, args = {}) => rpc<OutingActionResult>(method, args);
  const events: Array<{ type: string; text: string; meta: { joined?: boolean; tripId: string }; trigger: string }> = [];
  Object.assign(world, { host: { async pushEvent(event: typeof events[number], options: { trigger: string }) {
    events.push({ ...event, trigger: options.trigger });
    return { cursor: events.length };
  } } });
  assert.equal((await invoke('outing_pulse')).ok, false);
  assert.equal((await invoke('outing_join')).ok, false);
  await invoke('outing_go', { place: '海洋馆', notify: false });
  await invoke('outing_wander', { spot: '水母厅', notify: false });
  const state = readOutingState(dir);
  const session = state.session!;
  session.pulseCount = 5;
  session.lastPulseAt = Date.now();
  writeOutingState(dir, state);
  const first = await invoke('outing_pulse');
  const second = await invoke('outing_pulse');
  assert.ok(first.ok && first.delivered && second.delivered);
  assert.equal(second.session?.pulseCount, 7);
  assert.ok(second.session!.lastPulseAt! >= session.lastPulseAt);
  assert.equal(second.session!.usedMoments!.length, session.usedMoments!.length + 2);
  assert.notEqual(first.session?.usedMoments?.at(-1), second.session?.usedMoments?.at(-1));
  assert.deepEqual(readOutingState(dir).session, second.session);
  assert.ok(events.every((e) => e.type === 'companion.outing.pulse' && e.text.includes('途中轻唤')));
  const joined = await invoke('outing_join', { companion: ' 小满 ', text: ' 我来啦！ ' });
  assert.ok(joined.ok && joined.delivered);
  assert.equal(joined.session?.companion, '小满');
  assert.equal(joined.session?.id, session.id);
  assert.equal(joined.session?.pulseCount, 7);
  assert.match(events[2].text, /【朝暮温 · 中途汇合】.*小满.*深海海洋馆 · 水母厅.*「我来啦！」/);
  assert.equal(events[2].type, 'companion.outing.interact');
  assert.deepEqual(events[2].meta, { tripId: session.id, joined: true });
  assert.match((await invoke('outing_join', { text: '重复' })).message, /已经在同行/);
  assert.equal(events.length, 3);
  assert.ok(events.every((e) => e.trigger === 'flush'));
  const entries = readOutingState(dir).session!.interactions!;
  assert.equal(entries.length, 1);
  assert.deepEqual(entries[0], {
    id: entries[0].id, at: entries[0].at, by: 'owner', kind: 'say', text: '我来啦！', spot: '水母厅',
  });
  await invoke('outing_home', { notify: false });
  await invoke('outing_go', { place: '早市', notify: false });
  const quiet = await invoke('outing_join');
  assert.ok(quiet.session?.companion);
  assert.deepEqual(quiet.session?.interactions, []);
});

test('世界捕获当前外出段，轻唤和返程以 debounce 投递，写回节拍并防止重复', async (t) => {
  const { world, cfg, rpc, dir } = setup(t);
  const now = new Date('2026-05-08T07:00:00Z');
  t.mock.timers.enable({ apis: ['Date'], now: now.getTime() });
  const { date } = localParts(now, 'Asia/Shanghai');
  writeDayPlan(dir, {
    date, dayType: { id: 'free', name: '休息日' }, work: false, title: '散步', mood: '轻松',
    source: 'manual', by: '主人', generatedAt: now.getTime(), changes: [],
    items: [{ start: '15:00', end: '16:00', activity: '去海洋馆', category: 'outing', location: '海洋馆' }],
  });
  const internal = world as unknown as {
    state: { sleeping: boolean };
    pushInternalEvent(type: string, text: string, meta: unknown, trigger: string): Promise<boolean>;
    tickOuting(now: Date): Promise<void>;
  };
  internal.state.sleeping = false;
  const push = t.mock.method(internal, 'pushInternalEvent', async (_type: string, _text: string, _meta: unknown, _trigger: string) => true);
  const result = await rpc<OutingActionResult>('outing_go', { place: '海洋馆', notify: false });
  assert.equal(result.session?.segmentEndMinutes, 960);
  const tick = (minutes: number) => internal.tickOuting(new Date(now.getTime() + minutes * 60_000));
  cfg.quietStart = '15:00';
  cfg.quietEnd = '15:25';
  await tick(20);
  assert.equal(push.mock.callCount(), 0);
  await tick(25);
  await tick(26);
  assert.equal(push.mock.callCount(), 1);
  assert.equal(push.mock.calls[0].arguments[0], 'companion.outing.pulse');
  assert.equal(push.mock.calls[0].arguments[3], 'debounce');
  await tick(40);
  assert.equal(readOutingState(dir).session?.pulseCount, 2);
  await tick(52);
  assert.equal(readOutingState(dir).session?.pulseCount, 3);
  await tick(55);
  await tick(70);
  assert.equal(push.mock.callCount(), 4);
  assert.match(push.mock.calls[3].arguments[1], /准备回家/);
  assert.ok(readOutingState(dir).session?.returnReminded);
});

test('约拍提示、双向旅拍、自由夸奖、主封面、相框与批量补图贯通，关闭漫游不挂钩', async (t) => {
  const { world, dir, cfg, rpc, overview } = setup(t);
  const events: string[] = [];
  Object.assign(world, { host: { async pushEvent(event: { text: string }) {
    events.push(event.text);
    return { cursor: events.length };
  } } });
  const hooks = () => (world as unknown as { studioDrawHooks(): import('../src/studio/imggen-service.ts').StudioDrawRuntimeHooks }).studioDrawHooks();
  const save = (prompt: string) => saveGalleryImage(dir, Buffer.from('iVBORw0KGgo=', 'base64'), 'png', {
    profileId: 'test', profileName: '相册', backend: 'cloud', model: '', prompt, composedPrompt: prompt,
    characters: [], outfits: [], scene: '夜市灯影', props: [], keywords: {}, refCount: 0, source: 'panel',
  }).record;
  const [a, b, c, d] = ['灯笼', '夜色', '糖人', '摊位'].map(save);
  attachOutingDrawPhotos(dir, [a], 'tool');
  assert.equal(readOutingState(dir).session, null);
  upsertStudioEntry(dir, { category: 'scenes', name: '灯下夜市', aliases: ['烟火夜市'] });
  await rpc('outing_go', { place: '夜市', companion: '阿温' });
  await rpc('outing_wander', { spot: '糖画车' });
  await rpc('outing_interact', { action: '帮她拍张照' });
  assert.match(events.at(-1)!, /现场取景参考：.+可用场景卡：灯下夜市/);
  await rpc('outing_interact', { text: '我们牵手吧' });
  assert.doesNotMatch(events.at(-1)!, /取景参考/);
  const onSaved = hooks().onImagesSaved!;
  cfg.builtinOutingEnabled = false;
  assert.equal(hooks().onImagesSaved, undefined);
  onSaved([c], { source: 'panel', prompt: c.prompt });
  cfg.builtinOutingEnabled = true;
  onSaved([a, a, { ...c, category: 'chibi' }, { ...c, category: 'room_object' }, { ...d, category: 'room_bg' }],
    { source: 'tool', prompt: a.prompt });
  onSaved([{ ...b, category: 'photo' }], { source: 'panel', prompt: b.prompt });
  const { session } = await overview();
  assert.ok(session);
  assert.deepEqual(session.photos.map((p) => [p.galleryId, p.spot, p.at]), [[a.id, '糖画车', a.createdAt], [b.id, '糖画车', b.createdAt]]);
  assert.deepEqual(session.interactions?.filter((i) => i.kind === 'photo').map((i) => [i.by, i.galleryId]),
    [['companion', a.id], ['owner', b.id]]);
  await rpc('outing_interact', { text: '这张的灯光真温柔', galleryId: a.id });
  assert.ok(events.at(-1)?.includes(a.id));
  assert.match(events.at(-1)!, /这张的灯光真温柔/);
  assert.equal((await overview()).session?.interactions?.at(-1)?.galleryId, a.id);
  const bind = (args: object) => rpc('outing_trip_bind_photo', args);
  await bind({ sessionId: session.id, setCover: true, galleryId: b.id });
  assert.equal((await overview()).session?.photos[0].galleryId, b.id);
  const room = await rpc<RoomSnapshot>('room_space_update', 'main', { frameMode: 'pinned', frameGalleryId: a.id });
  assert.equal(room.frame?.galleryId, a.id);
  await rpc('outing_home');
  const tripId = session.id;
  await assert.rejects(bind({ tripId, galleryIds: [c.id, 'missing'] }), /未找到/);
  assert.equal((await overview()).trips[0].photos.length, 2);
  await bind({ tripId, galleryIds: [a.id, c.id, d.id, c.id] });
  await bind({ tripId, setCover: true, galleryId: d.id });
  assert.deepEqual((await overview()).trips[0].photos.map((p) => p.galleryId), [d.id, b.id, a.id, c.id]);
});

test('同游取消封面延续到归档，恢复首图或换封面，解绑仅移除指定手账的照片且保留相册原图', async (t) => {
  const { dir, rpc, overview } = setup(t);
  const originals = ['河边', '桥上'].map((prompt) => saveGalleryImage(dir, Buffer.from(prompt), 'png', {
    profileId: 'test', profileName: '相册', backend: 'cloud', model: '', prompt, composedPrompt: prompt,
    characters: [], outfits: [], scene: prompt, props: [], keywords: {}, refCount: 0, source: 'panel',
  }));
  const [a, b] = originals.map(({ record }) => record.id);
  const bind = (input: object) => rpc('outing_trip_bind_photo', input);
  await rpc('outing_go', { place: '早市', companion: '小满' });
  await rpc('outing_wander', { photoAngle: '晨光', galleryId: a });
  const session = (await overview()).session!;
  const sessionId = session.id;
  assert.ok(!session.coverHidden);
  await bind({ sessionId, galleryId: b });
  await bind({ sessionId, clearCover: true });
  assert.equal(readOutingState(dir).session?.coverHidden, true);
  await bind({ sessionId, setCover: true, galleryId: a });
  assert.equal(readOutingState(dir).session?.coverHidden, false);
  await bind({ sessionId, unbind: true, galleryId: b });
  await bind({ sessionId, clearCover: true });
  await rpc('outing_home');
  const tripId = sessionId;
  const trip = () => readOutingState(dir).trips.find((item) => item.id === tripId)!;
  assert.equal(trip().coverHidden, true);
  assert.deepEqual(trip().photos, session.photos);
  await bind({ tripId, galleryIds: [b] });
  assert.equal(trip().coverHidden, true);
  await bind({ tripId, setCover: true, galleryId: b });
  assert.equal(trip().coverHidden, false);
  assert.deepEqual(trip().photos.map((photo) => photo.galleryId), [b, a]);
  await rpc('outing_go', { place: '夜市' });
  await rpc('outing_wander', { galleryId: a });
  await assert.rejects(bind({ sessionId, unbind: true, galleryId: a }), /未找到/);
  await bind({ tripId, clearCover: true });
  await bind({ tripId, unbind: true, photoId: session.photos[0].id });
  assert.equal(trip().coverHidden, true);
  assert.deepEqual(trip().photos.map((photo) => photo.galleryId), [b]);
  await bind({ tripId, unbind: true, galleryId: b });
  assert.deepEqual(trip().photos, []);
  assert.ok(!trip().coverHidden);
  assert.equal(readOutingState(dir).session?.photos[0].galleryId, a);
  assert.equal(readGalleryRecords(dir).length, 2);
  for (const { record, absPath } of originals) assert.equal(readFileSync(absPath, 'utf8'), record.prompt);
});

async function scheduledOuting(t: TestContext, companion = '小满') {
  const start = Date.parse('2026-05-08T15:30:00+08:00');
  t.mock.timers.enable({ apis: ['Date'], now: start });
  const env = setup(t);
  const { world, cfg, dir, rpc } = env;
  Object.assign(cfg, {
    lifeFreeSlots: '', lifePlanTime: '', builtinWardrobeEnabled: true, sleepStart: '16:00', sleepEnd: '17:00',
  });
  const plan = writeDayPlan(dir, {
    date: '2026-05-08', dayType: { id: 'free', name: '休息日' }, work: false, title: '午后', mood: '轻松',
    source: 'manual', by: '主人', generatedAt: start, changes: [],
    items: [
      { start: '15:00', end: '16:00', activity: '散步', category: 'outing', location: '街角' },
      { start: '16:00', end: '17:00', activity: '翻几页书', category: 'personal', location: '家',
        outfit: '居家服', detail: '读散文', scene: '书房', roomPose: '坐着', actionId: 'read', props: ['书'] },
      { start: '17:00', end: '18:00', activity: '泡茶', category: 'personal', location: '厨房' },
      { start: '18:00', end: '19:00', activity: '吃晚饭', category: 'meal', location: '餐桌' },
      { start: '19:00', end: '20:00', activity: '听歌', category: 'entertainment', location: '客厅' },
    ],
  });
  upsertStudioEntry(dir, { category: 'outfits', name: '居家服' });
  const internal = world as unknown as { life: LifeService; state: CompanionState; refreshState(): void };
  type Event = { type: string; text: string; meta: { reason?: string; deferredOuting?: { originalHm: string } } };
  const events: Event[] = [];
  const host = { async pushEvent(event: Event) {
    events.push(event);
    return { cursor: events.length };
  } };
  Object.assign(world, { host });
  await internal.life.tick();
  await rpc('outing_go', { place: '早市', companion, wearOutfit: '风衣', notify: false });
  Object.assign(internal.state, { activity: '逛早市', location: '石拱门', sleeping: false });
  const move = (minutes: number) => t.mock.timers.tick(minutes * 60_000);
  return { ...env, internal, plan, events, host, move };
}

test('下一段仍在外面时，自动收尾和默认结算都用离场口吻', async (t) => {
  const { internal, world, events, move, rpc, dir, plan } = await scheduledOuting(t, '');
  const next = plan.items.find((item) => item.start === '16:00')!;
  next.location = '图书馆';
  writeDayPlan(dir, plan);
  move(25);
  await (world as unknown as { tickOuting(now: Date): Promise<void> }).tickOuting(new Date());
  assert.match(events[0].text, /离场提醒[\s\S]*图书馆/);
  assert.equal(internal.life.getTodayDashboardLive()?.nextSegment?.location, '图书馆');
  const result = await rpc<OutingActionResult>('outing_home');
  assert.ok(result.leaving);
  assert.match(events[1].text, /接下来还在外面/);
  assert.doesNotMatch(result.message + events[1].text, /已回家|回家啦/);
});

test('转场询问先于旧安排补推，保留手账、实录和房间拾物，下一站由她确认', async (t) => {
  const { dir, rpc, internal, plan, events, move } = await scheduledOuting(t);
  await rpc('outing_wander', { spot: '石拱门', keepsake: '玻璃珠', notify: false });
  move(30);
  await internal.life.tick();
  const result = await rpc<OutingActionResult>('outing_home', {
    finishMode: 'continue', askText: '想看小鲸鱼吗？', nextPlaceId: 'aquarium',
    note: '慢悠悠走', postcard: '下次再见', placeInRoom: true,
  });
  assert.ok(result.ok && result.delivered && result.leaving);
  assert.equal(result.trip?.note, '慢悠悠走');
  assert.equal(result.trip?.postcard, '下次再见');
  assert.equal(readOutingState(dir).session, null);
  assert.equal(readOutingState(dir).trips.length, 1);
  assert.equal(readDayActual(dir, plan.date).done.length, 1);
  assert.equal(readRoomState(dir).character.outing, undefined);
  assert.ok(readOutingKeepsakes(dir)[0].roomPlacement);
  assert.deepEqual(events.map((e) => e.type), ['companion.outing.home', 'companion.life.moment']);
  assert.match(events[0].text, /^【朝暮温 · 准备转场】.*小满.*老街早市.*「想看小鲸鱼吗？」.*提议接着去「深海海洋馆」/);
  assert.match(events[1].text, /这是之前的安排/);
  assert.doesNotMatch(events.map((e) => e.text).join(''), /回家啦|回到家|刚回家/);
});

test('转场可让她决定下一站，工具也支持直接提议地点名与限长问话', async (t) => {
  const { world, rpc, events } = await scheduledOuting(t);
  await rpc('outing_home', { finishMode: 'continue' });
  assert.match(events[0].text, /准备转场.*问问你要不要接着去别处逛逛/);
  assert.doesNotMatch(events[0].text, /他对你说|他提议/);
  const tool = world.tools().find((s) => s.name === 'companion_outing')!;
  await tool.handler({ action: 'go', place: '海洋馆', companion: '小满' }, ctx);
  const answer = await tool.handler({
    action: 'home', finishMode: 'continue', nextPlaceName: '海边', askText: '呀'.repeat(601),
  }, ctx);
  assert.match(String(answer), /准备转场.*「呀{600}」.*「海边」/);
  assert.equal(events.length, 1);
});

test('漫游保留现场状态和穿搭，连续跨段写盘合并，面板先通知回家再补推一次', async (t) => {
  const { dir, rpc, internal, plan, events, move } = await scheduledOuting(t);
  const { state, life } = internal;
  move(30);
  internal.refreshState();
  life.syncStateFromPlan(state);
  assert.ok(state.agenda.some((item) => item.title === '翻几页书'));
  assert.deepEqual([state.activity, state.location, state.sleeping], ['逛早市', '石拱门', false]);
  assert.equal(readWardrobeState(dir).currentOutfit, '风衣');
  await life.tick();
  const first = readOutingState(dir).session?.deferredSegment;
  assert.deepEqual(first, {
    date: plan.date, nowHm: '16:00', triggeredAt: Date.now(), previous: plan.items[1], current: plan.items[2], skipped: [],
  });
  await rpc('outing_wander', { spot: '石拱门', notify: false });
  move(65);
  await life.tick();
  await life.tick();
  const latest = readOutingState(dir).session?.deferredSegment;
  assert.equal(latest?.previous?.activity, '翻几页书');
  assert.equal(latest?.current.activity, '泡茶');
  assert.deepEqual(latest?.skipped, [{ start: '16:00', end: '17:00', activity: '翻几页书' }]);
  assert.equal(events.length, 0);
  await rpc('outing_home');
  await rpc('outing_home');
  await life.tick();
  assert.deepEqual(events.map((event) => event.type), ['companion.outing.home', 'companion.life.moment']);
  const reminder = events[1];
  assert.equal(reminder.meta.reason, 'deferred_outing');
  assert.equal(reminder.meta.deferredOuting?.originalHm, '17:00');
  assert.match(reminder.text, /【朝暮温 · 时段补推 · 这是之前的安排 · 17:05】/);
  assert.match(reminder.text, /【这是之前的安排】你们刚才在「老街早市」.*泡茶.*不用生硬照搬/);
  assert.match(reminder.text, /漫游期间略过的原定安排：16:00–17:00「翻几页书」/);
  assert.match(reminder.text, /下一件事：.*吃晚饭/);
  assert.doesNotMatch(reminder.text, /刚刚结束|已自动同步/);
  assert.equal(readOutingState(dir).session, null);
  assert.ok(!('deferredSegment' in readOutingState(dir).trips[0]));
  assert.equal(readDayActual(dir, plan.date).done.length, 1);
  internal.refreshState();
  assert.equal(state.activity, '泡茶');
});

test('回家消息等待投递时恰逢后台检查新时段，仍只在回家消息之后补推一次', async (t) => {
  const { internal, host, rpc, events, move } = await scheduledOuting(t);
  move(30);
  await internal.life.tick();
  move(60);
  const push = host.pushEvent;
  host.pushEvent = async (event) => {
    if (event.type === 'companion.outing.home') {
      await Promise.resolve();
      await internal.life.tick();
    }
    return push(event);
  };
  await rpc('outing_home');
  assert.deepEqual(events.map((event) => event.type), ['companion.outing.home', 'companion.life.moment']);
  assert.equal(events[1].meta.reason, 'deferred_outing');
  assert.match(events[1].text, /原定 17:00 切换.*泡茶/);
});

test('独自漫游重启后由工具回家，使用回家时的最新时段，并合并未检查的中间安排', async (t) => {
  const { dir, cfg, world, internal, host, events, move } = await scheduledOuting(t, '');
  move(30);
  await internal.life.tick();
  await world.stop();
  move(132);
  const restarted = new CompanionWorld({ dataDir: join(dir, '..'), cfg, timezone: 'Asia/Shanghai' } as never);
  Object.assign(restarted, { host });
  try {
    const tool = restarted.tools().find((s) => s.name === 'companion_outing')!;
    await tool.handler({ action: 'home' }, ctx);
    await tool.handler({ action: 'home' }, ctx);
    await (restarted as unknown as { life: LifeService }).life.tick();
    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'companion.life.moment');
    assert.match(events[0].text, /【这是之前的安排】你刚才.*原定 18:00 切换.*吃晚饭/);
    assert.match(events[0].text, /漫游期间略过的原定安排：.*翻几页书.*泡茶/);
    assert.match(events[0].text, /下一件事：.*听歌/);
  } finally {
    await restarted.stop();
  }
});

test('同游时主人修改当前安排立即通知，静默回家仍补推自然切换，衣柜随后恢复同步', async (t) => {
  const { dir, internal, rpc, events, move } = await scheduledOuting(t);
  await rpc('life_adjust_segment', {
    start: '15:00', end: '16:00', activity: '挑水果', location: '水果摊', notifyCompanion: true,
  });
  assert.equal(events[0].meta.reason, 'owner_adjust');
  assert.equal(internal.state.location, '石拱门');
  assert.equal(readOutingState(dir).session?.deferredSegment, undefined);
  move(30);
  await internal.life.tick();
  await rpc('outing_home', { notify: false });
  assert.deepEqual(events.map((event) => event.meta.reason), ['owner_adjust', 'deferred_outing']);
  internal.refreshState();
  assert.equal(readWardrobeState(dir).currentOutfit, '居家服');
});

for (const condition of ['跨日', '生活引擎关闭', '关闭时段通知']) {
  test(condition + '后回家不再补推旧安排', async (t) => {
    const { internal, rpc, cfg, events, move, dir } = await scheduledOuting(t);
    move(30);
    await internal.life.tick();
    assert.ok(readOutingState(dir).session?.deferredSegment);
    if (condition === '跨日') move(24 * 60);
    if (condition === '生活引擎关闭') cfg.lifeEngineEnabled = false;
    if (condition === '关闭时段通知') cfg.lifeSegmentNotifyMode = 'off';
    await rpc('outing_home');
    assert.deepEqual(events.map((event) => event.type), ['companion.outing.home']);
  });
}

test('请她亲笔写手账收尾或转场时不抢先结账，发通知引导伴侣调用 home 亲笔收好', async (t) => {
  const { dir, rpc, events } = await scheduledOuting(t);
  const res = await rpc<OutingActionResult>('outing_ask_finish', {
    finishMode: 'continue',
    askText: '再去江边吹会儿风吗？',
    nextPlaceId: 'aquarium',
    placeInRoom: true,
  });
  assert.ok(res.ok && res.delivered && res.session);
  assert.ok(readOutingState(dir).session, '请她亲笔写时不应提前清空活跃会话');
  assert.equal(readOutingState(dir).trips.length, 0);
  assert.equal(readOutingState(dir).session?.interactions?.at(-1)?.text, '再去江边吹会儿风吗？');
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'companion.outing.home');
  assert.match(events[0].text, /准备转场.*「再去江边吹会儿风吗？」.*提议接着去「深海海洋馆」.*companion_outing\(action="home".*placeInRoom=true/);
  assert.match(events[0].text, /一起翻看.*第一人称.*「你」/);
});
