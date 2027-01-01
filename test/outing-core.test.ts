import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { COMPANION_CONFIG_GROUPS, companionDefaults } from '../src/config.ts';
import { BUILTIN_OUTING_PLACES } from '../src/outing/presets.ts';
import {
  buildOutingEnvLine, classifyWeatherForOuting, evaluateOutingPulse, evaluatePlaceHours, handleCompanionOutingTool,
  isLoungewearOutfit, isNextSegmentAway, rankOutingPlaces, resolveOutingTimePhase, resolvePlaceSceneName, type OutingToolContext,
} from '../src/outing/service.ts';
import {
  addOutingWish, bindOutingPhotoGalleryId, clearKeepsakeRoomPlacement, deleteCustomOutingPlace,
  deleteOutingTrip, findOutingPlace, listOutingPlaces, markOutingWishDone, readOutingKeepsakes,
  readOutingPlacesFile, readOutingState, readOutingWishes, recordOutingKeepsakes, recordOutingSpeech,
  resetAllPlaceOverrides, resetBuiltinPlaceOverride, saveBuiltinPlaceOverride, saveCustomOutingPlace,
  setKeepsakeRoomPlacement, toggleOutingTripStar, writeOutingState,
} from '../src/outing/store.ts';
import { OUTING_THEME_LABELS } from '../src/outing/types.ts';
import { upsertStudioEntry } from '../src/studio/library.ts';
import { wearOutfit } from '../src/studio/wardrobe.ts';
import { hmToMinutes } from '../src/time.ts';
import { TOOL_SPECS, TOOL_SUMMARIES } from '../src/tools.ts';
import { CompanionWorld } from '../src/world.ts';
import { matchesMilestoneKind } from '../src/webui/features/calendar/milestoneFilter.ts';

function setup(t: TestContext) {
  const dataDir = mkdtempSync(join(tmpdir(), 'cw-outing-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const ctx: OutingToolContext = {
    dataDir, now: new Date('2026-04-03T07:00:00Z'), tz: 'Asia/Shanghai',
    weather: { weatherCode: 61, temperature: 16 },
  };
  const call = (action: string, args = {}) => handleCompanionOutingTool(ctx, { action, ...args });
  return { dataDir, ctx, call };
}

test('漫游只收出发后的气泡，乱序回执按一分钟窗口去重', async t => {
  const { dataDir, call } = setup(t);
  await call('go', { place: '猫咖', companion: '阿温' });
  const start = readOutingState(dataDir).session!.startedAt;
  const input = start + 20 * 60_000;
  recordOutingSpeech(dataDir, ['出发前'], start - 1, input);
  recordOutingSpeech(dataDir, ['小猫'], input, input);
  recordOutingSpeech(dataDir, ['【笑】小猫'], input - 1, input);
  recordOutingSpeech(dataDir, ['小猫'], input - 60_000, input);
  recordOutingSpeech(dataDir, ['窗外'], input + 12 * 60_000 + 1, input);
  assert.deepEqual(readOutingState(dataDir).session!.interactions!.map(i => i.text), ['小猫', '小猫']);
});

test('五个主题恰有 26 处原创漫游地标及 3 处内置买菜市集，各处时段、角落、取景与拾物齐全', (t) => {
  const { dataDir } = setup(t);
  const places = listOutingPlaces(dataDir);
  assert.equal(places.length, 29);
  assert.equal(new Set(places.map((p) => p.id)).size, 29);
  const outingPlaces = places.filter((p) => p.usage !== 'market');
  const marketPlaces = places.filter((p) => p.usage === 'market');
  assert.equal(outingPlaces.length, 26);
  assert.equal(marketPlaces.length, 3);
  const groups = {
    street: '老街早市、烟火夜市、旧书店街、复古黑胶店、花鸟市集、大学城小吃街',
    nature: '江畔长堤、银杏公园、城市植物园、临海栈道、城郊山径、屋顶露台',
    culture: '美术馆、城市图书馆、天文馆、独立影院',
    cozy: '巷口咖啡馆、猫咪书咖、书店咖啡馆、手作甜品铺、深夜拉面屋',
    joy: '摩天轮乐园、深海海洋馆、温泉旅宿、灯会集市、游乐电玩厅',
  };
  assert.deepEqual(Object.values(OUTING_THEME_LABELS), ['烟火与街巷', '风物与自然', '艺文与静谧', '慢食与暖灯', '欢聚与浪漫']);
  for (const [theme, names] of Object.entries(groups)) {
    assert.deepEqual(outingPlaces.filter((p) => p.theme === theme).map((p) => p.name).sort(), names.split('、').sort());
  }
  for (const p of places) {
    assert.ok(p.builtin && p.source === 'builtin' && p.aliases.length && p.tags.length && p.desc && p.rainVibe, p.name);
    assert.ok(['indoor', 'outdoor', 'all'].includes(p.weatherFit));
    for (const hm of Object.values(p.hours)) assert.notEqual(hmToMinutes(hm), null);
    const vibes = Object.values(p.timeVibes);
    assert.ok(vibes.length >= 2 && vibes.length <= 4 && vibes.every(Boolean));
    assert.ok(p.spots.length >= 4 && p.spots.length <= 6 && new Set(p.spots).size === p.spots.length);
    assert.ok(p.photoAngles.length >= 2 && p.photoAngles.length <= 3);
    assert.ok(p.keepsakes.length >= 2 && p.keepsakes.length <= 4);
    assert.ok(p.keepsakes.every((k) => k.name && k.story && k.icon && k.category));
    assert.ok(p.moments && p.moments.length >= 3 && p.moments.length <= 4);
    assert.equal(new Set(p.moments).size, p.moments.length);
    assert.equal(findOutingPlace(dataDir, p.aliases[0])?.id, p.id);
  }
  assert.equal(existsSync(join(dataDir, 'outing')), false);
});

test('按部署时间划分晨昏，营业区间左闭右开，支持跨午夜与全天', (t) => {
  const { dataDir } = setup(t);
  assert.deepEqual([4, 5, 11, 12, 16, 17, 18, 19].map(resolveOutingTimePhase),
    ['night', 'morning', 'morning', 'afternoon', 'afternoon', 'dusk', 'dusk', 'night']);
  for (const name of ['烟火夜市', '深夜拉面屋', '屋顶露台', '温泉旅宿']) {
    const hours = findOutingPlace(dataDir, name)!.hours;
    assert.ok(hours.open > hours.close);
    const start = hmToMinutes(hours.open)!;
    const end = hmToMinutes(hours.close)!;
    assert.equal(evaluatePlaceHours(hours, start - 1), 'closed');
    assert.equal(evaluatePlaceHours(hours, start), 'open');
    assert.equal(evaluatePlaceHours(hours, 1439), 'open');
    assert.equal(evaluatePlaceHours(hours, end - 30), 'closing_soon');
    assert.equal(evaluatePlaceHours(hours, end), 'closed');
  }
  assert.equal(evaluatePlaceHours({ open: '22:00', close: '00:10' }, 1439), 'closing_soon');
  assert.equal(evaluatePlaceHours({ open: '00:00', close: '00:00' }, 1439), 'open');
  assert.equal(evaluatePlaceHours({ open: '09:00', close: '18:00' }, 1080), 'closed');
  assert.equal(evaluatePlaceHours({ open: '25:00', close: '12:00' }, 0), 'closed');
});

test('推荐依次考虑待赴约心愿、天气、营业状态、自建地点与最近足迹', async (t) => {
  const { dataDir, ctx, call } = setup(t);
  const park = findOutingPlace(dataDir, '银杏公园')!;
  const museum = findOutingPlace(dataDir, '美术馆')!;
  const cafe = findOutingPlace(dataDir, '猫咖')!;
  const closing = saveCustomOutingPlace(dataDir, { name: '街角茶室', hours: { open: '12:00', close: '15:15' } });
  const closed = findOutingPlace(dataDir, '夜市')!;
  const custom = saveCustomOutingPlace(dataDir, { name: '琴房', weatherFit: 'indoor' });
  const pool = [closed, closing, park, museum, custom, cafe];
  const order = () => rankOutingPlaces(pool, {
    nowMinutes: 900, weather: ctx.weather, wishes: readOutingWishes(dataDir), footprints: readOutingState(dataDir).footprints,
  }).map((r) => r.place.name);
  await call('go', { place: museum.name, steps: 1, autoHome: true });
  await call('wish', { place: closed.name });
  assert.deepEqual(order(), ['烟火夜市', '琴房', '猫咪书咖', '美术馆', '街角茶室', '银杏公园']);
  markOutingWishDone(dataDir, readOutingWishes(dataDir)[0].id);
  const w = addOutingWish(dataDir, { placeName: '银杏园' });
  assert.equal(order()[0], park.name);
  markOutingWishDone(dataDir, w.id);
  assert.equal(order()[0], custom.name);
  ctx.weather = { weatherCode: 0, temperature: 22 };
  assert.equal(order()[0], park.name);
  assert.equal(classifyWeatherForOuting(null).preferred, 'all');
  assert.equal(classifyWeatherForOuting({ weatherCode: 71 }).preferred, 'indoor');
  assert.equal(classifyWeatherForOuting({ temperature: 36 }).preferred, 'indoor');
  assert.equal(classifyWeatherForOuting({ weatherCode: 3, precipitation: 2 }).text, '有雨');
});

test('从图鉴出发，记住衣柜、同行者、雨景、简称角落、旅拍，回家自动赴约并永久留存拾物', async (t) => {
  const { dataDir, call } = setup(t);
  const place = findOutingPlace(dataDir, '猫咖')!;
  wearOutfit(dataDir, { outfit: '杏色羊毛开衫' });
  await call('wish', { place: '猫咖', note: '等下雨再去' });
  const wish = readOutingWishes(dataDir)[0];
  assert.match(await call('places'), /^♡想去 猫咪书咖/);
  assert.ok((await call('places', { place: '猫咖' })).includes(place.rainVibe!));
  assert.equal(buildOutingEnvLine(dataDir), '');
  const start = await call('go', { place: '猫咖', companion: '阿温', note: '雨天约好来读书' });
  assert.match(start, /杏色羊毛开衫/);
  wearOutfit(dataDir, { outfit: '薄风衣' });
  assert.match(await call('go', { place: '天台' }), /还在猫咪书咖/);
  await call('wander', { spot: '圆窗', keepsake: place.keepsakes[0].name, photoAngle: '窗边逆光', galleryId: 'img-1' });
  assert.match(buildOutingEnvLine(dataDir), /猫咪书咖·圆窗软垫/);
  await call('wander', { keepsake: '手绘小鱼', note: '蓝墨水画的', photoAngle: '纸上的鱼' });
  await call('wander', { spot: '玻璃猫道' });
  await call('wander', { spot: '窗边新窝' });
  const pending = readOutingState(dataDir);
  assert.deepEqual(pending.session?.visited.map((v) => v.spot), ['圆窗软垫', '绘本架', '玻璃猫道', '窗边新窝']);
  assert.equal(readOutingWishes(dataDir)[0].done, false);
  assert.match(await call('home', { note: '带了伞', mood: '舒心' }), /明信片/);
  const state = readOutingState(dataDir);
  const trip = state.trips[0];
  assert.equal(state.session, null);
  assert.equal(buildOutingEnvLine(dataDir), '');
  assert.equal(trip.outfit, '杏色羊毛开衫');
  assert.equal(trip.companion, '阿温');
  assert.equal(trip.timePhase, 'afternoon');
  assert.equal(trip.weatherText, '小雨 16℃');
  assert.equal(trip.note, '雨天约好来读书\n带了伞');
  assert.equal(trip.mood, '舒心');
  assert.equal(trip.photos[0].galleryId, 'img-1');
  assert.equal(trip.photos[1].angle, '纸上的鱼');
  assert.match(trip.postcard, /手绘小鱼/);
  assert.deepEqual(trip.fulfilledWishIds, [wish.id]);
  assert.equal(readOutingWishes(dataDir)[0].tripId, trip.id);
  assert.match(await call('wish'), /已赴约/);
  assert.match(await call('journal', { id: trip.id }), /蓝墨水画的/);
  assert.match(await call('journal'), /猫咪书咖/);
  const bound = bindOutingPhotoGalleryId(state, trip.photos[1].id, 'img-2');
  assert.equal(trip.photos[1].galleryId, undefined);
  assert.equal(writeOutingState(dataDir, bound).trips[0].photos[1].galleryId, 'img-2');
  const items = readOutingKeepsakes(dataDir);
  assert.equal(items[0].story, place.keepsakes[0].story);
  assert.equal(items[1].name, '手绘小鱼');
  const placement = { roomId: 'main', objectId: 'desk', label: '小鱼' };
  setKeepsakeRoomPlacement(dataDir, items[1].id, placement);
  recordOutingKeepsakes(dataDir, trip);
  writeOutingState(dataDir, deleteOutingTrip(bound, trip.id));
  assert.equal(readOutingKeepsakes(dataDir).length, 2);
  assert.deepEqual(readOutingKeepsakes(dataDir)[1].roomPlacement, placement);
  clearKeepsakeRoomPlacement(dataDir, items[1].id);
  assert.equal(readOutingKeepsakes(dataDir)[1].roomPlacement, undefined);
  await call('go', { place: '猫咖', steps: 1, autoHome: true });
  const latest = readOutingState(dataDir);
  assert.equal(latest.trips[0].visitCount, 2);
  assert.deepEqual(latest.trips[0].fulfilledWishIds, []);
  assert.equal(latest.footprints[place.id].spots.length, 4);
  assert.deepEqual(readdirSync(join(dataDir, 'outing')).sort(), ['keepsakes.json', 'state.json', 'wishes.json']);
});

test('一键逛遵守步数范围，依序等待同步和异步钩子，跨夜按当地日期记录', async (t) => {
  const { ctx, call, dataDir } = setup(t);
  ctx.now = new Date('2026-04-03T16:15:00Z');
  const calls: string[] = [];
  ctx.hooks = {
    onGo: async (session) => {
      await Promise.resolve();
      assert.equal(readOutingState(dataDir).session?.id, session.id);
      calls.push('出发');
    },
    onWander: (s, v) => {
      assert.equal(s.visited.at(-1)?.spot, v.spot);
      calls.push(v.spot);
    },
    onHome: async (trip) => {
      assert.equal(readOutingState(dataDir).trips[0].id, trip.id);
      calls.push('回家');
    },
  };
  for (const steps of [0, 5, 1.5]) {
    assert.match(await call('go', { place: '夜市', steps }), /steps/);
    assert.equal(readOutingState(dataDir).session, null);
  }
  await call('go', { place: '夜市', steps: 4, autoHome: true, note: '走到桥边', starred: true });
  const { session, trips } = readOutingState(dataDir);
  assert.equal(session, null);
  assert.deepEqual(calls, ['出发', '炭烤摊', '糖画车', '桥洞灯串', '套圈摊', '回家']);
  assert.equal(trips[0].date, '2026-04-04');
  assert.equal(trips[0].timePhase, 'night');
  assert.equal(trips[0].starred, true);
  assert.equal(trips[0].note, '走到桥边');
  await call('home');
  assert.equal(readOutingState(dataDir).trips.length, 1);
});

test('只裁剪普通手账，永久保留珍藏与足迹', async (t) => {
  const { dataDir, call } = setup(t);
  await call('go', { place: '江边', autoHome: true });
  const state = readOutingState(dataDir);
  const trips = Array.from({ length: 65 }, (_, i) => ({
    ...state.trips[0], id: String(i), endedAt: i, starred: i === 0 || i === 63,
  }));
  writeOutingState(dataDir, { ...state, trips });
  const saved = readOutingState(dataDir);
  assert.equal(saved.trips.length, 62);
  assert.equal(saved.trips[0].id, '64');
  assert.deepEqual(saved.trips.slice(-2).map((t) => t.id), ['4', '0']);
  const unstarred = toggleOutingTripStar(saved, '0');
  assert.equal(saved.trips.at(-1)?.starred, true);
  assert.equal(writeOutingState(dataDir, unstarred).trips.length, 61);
  assert.deepEqual(readOutingState(dataDir).footprints, state.footprints);
});

test('稀疏覆盖保留原图鉴和其他时段，单项或全部恢复不影响自建地点', (t) => {
  const { dataDir } = setup(t);
  const base = BUILTIN_OUTING_PLACES[0];
  const other = BUILTIN_OUTING_PLACES[1];
  const custom = saveCustomOutingPlace(dataDir, { name: '小院' });
  saveBuiltinPlaceOverride(dataDir, base.id, { desc: '木门半开。', id: '伪造', source: 'custom' });
  saveBuiltinPlaceOverride(dataDir, base.id, { timeVibes: { morning: '窗纸微明。' } });
  saveBuiltinPlaceOverride(dataDir, other.id, { spots: ['河岸'] });
  const place = findOutingPlace(dataDir, base.id)!;
  assert.equal(place.overridden, true);
  assert.equal(place.source, 'builtin');
  assert.equal(place.timeVibes.night, base.timeVibes.night);
  assert.deepEqual(readOutingPlacesFile(dataDir).overrides[base.id],
    { desc: '木门半开。', timeVibes: { morning: '窗纸微明。' } });
  saveBuiltinPlaceOverride(dataDir, base.id, { ...place, timeVibes: base.timeVibes });
  assert.deepEqual(readOutingPlacesFile(dataDir).overrides[base.id], { desc: '木门半开。' });
  resetBuiltinPlaceOverride(dataDir, base.id);
  assert.equal(findOutingPlace(dataDir, base.name)?.desc, base.desc);
  assert.deepEqual(findOutingPlace(dataDir, other.name)?.spots, ['河岸']);
  resetAllPlaceOverrides(dataDir);
  assert.deepEqual(readOutingPlacesFile(dataDir), { custom: [custom], overrides: {} });
  assert.equal(listOutingPlaces(dataDir).length, 30);
  assert.equal(deleteCustomOutingPlace(dataDir, base.id), false);
  assert.throws(() => saveCustomOutingPlace(dataDir, { name: base.name }));
});

test('自建、更新、删除及清单管理，途中删除地点仍可凭出发快照回家', async (t) => {
  const { dataDir, call } = setup(t);
  await call('wish', { place: '旧钟楼' });
  await call('save_place', {
    place: '旧钟楼', theme: 'culture', aliases: ['钟楼'], spots: ['钟室', '石阶'], open: '10:00', close: '17:00',
  });
  await call('save_place', { place: '旧钟楼', desc: '铜钟旁有一架木梯。' });
  const custom = findOutingPlace(dataDir, '钟楼')!;
  assert.equal(custom.source, 'custom');
  assert.equal(custom.hours.close, '17:00');
  assert.equal(readOutingPlacesFile(dataDir).custom.length, 1);
  await call('go', { place: '钟楼' });
  assert.equal(deleteCustomOutingPlace(dataDir, custom.id), true);
  await call('wander', { photoAngle: '仰望' });
  const state = readOutingState(dataDir);
  const photo = state.session!.photos[0];
  writeOutingState(dataDir, bindOutingPhotoGalleryId(state, photo.id, 'photo-3'));
  await call('home');
  const trip = readOutingState(dataDir).trips[0];
  assert.equal(trip.visited[0].spot, '钟室');
  assert.equal(trip.photos[0].galleryId, 'photo-3');
  const wish = readOutingWishes(dataDir)[0];
  assert.equal(wish.done, true);
  await call('wish', { op: 'remove', id: wish.id });
  assert.deepEqual(readOutingWishes(dataDir), []);
});

test('动态探测素材库的场景正名和双方别名，显式指定优先，无匹配留空', (t) => {
  const { dataDir } = setup(t);
  const place = findOutingPlace(dataDir, '夜市')!;
  upsertStudioEntry(dataDir, { category: 'props', name: place.name });
  assert.equal(resolvePlaceSceneName(dataDir, place), '');
  upsertStudioEntry(dataDir, { category: 'scenes', name: '灯下小街', aliases: ['夜市'] });
  assert.equal(resolvePlaceSceneName(dataDir, place), '灯下小街');
  upsertStudioEntry(dataDir, { category: 'scenes', name: place.name });
  assert.equal(resolvePlaceSceneName(dataDir, place), place.name);
  assert.equal(resolvePlaceSceneName(dataDir, { ...place, sceneName: '已删除' }), place.name);
  upsertStudioEntry(dataDir, { category: 'scenes', name: '指定夜景' });
  assert.equal(resolvePlaceSceneName(dataDir, { ...place, sceneName: '指定夜景' }), '指定夜景');
});

test('世界默认禁用，开关热切换不残留工具或环境字数，启用时只注入一行', async (t) => {
  const { dataDir } = setup(t);
  const cfg = { ...companionDefaults(), lifeEngineEnabled: false };
  const world = new CompanionWorld({ dataDir, cfg, timezone: 'Asia/Shanghai' } as never);
  try {
    assert.equal(cfg.builtinOutingEnabled, false);
    assert.ok(COMPANION_CONFIG_GROUPS.some((g) => Object.hasOwn(g.schema.properties, 'worlds.chaomuwen-xishuwen.builtinOutingEnabled')));
    const tools = () => world.tools().filter((spec) => spec.name === 'companion_outing');
    const summary = () => world.envPromptVars()['companion.lifeSummary'];
    assert.equal(tools().length, 0);
    const original = summary();
    assert.equal(original, '');
    cfg.builtinOutingEnabled = true;
    assert.equal(tools().length, 1);
    assert.equal(summary(), original);
    const tool = tools()[0];
    const ctx = {
      role: 'test',
      log: { trace() {}, debug() {}, info() {}, warn() {}, error() {}, emit() {}, child() { return this; } },
    };
    await tool.handler({ action: 'go', place: '江边' }, ctx);
    assert.match(summary(), /江畔长堤/);
    assert.equal(summary().split('\n').length, 1);
    cfg.builtinOutingEnabled = false;
    assert.equal(tools().length, 0);
    assert.equal(summary(), original);
    await tool.handler({ action: 'home' }, ctx);
    cfg.builtinOutingEnabled = true;
    assert.match(summary(), /江畔长堤/);
    await tool.handler({ action: 'home' }, ctx);
    assert.equal(summary(), original);
  } finally {
    await world.stop();
  }
});

test('唯一聚合工具描述完整且整个 Schema 不超过 2200 字符', () => {
  const specs = TOOL_SPECS.filter((s) => s.name.startsWith('companion_outing'));
  assert.equal(specs.length, 1);
  assert.ok(TOOL_SUMMARIES.companion_outing);
  const size = JSON.stringify(specs[0]).length;
  assert.ok(size <= 2200, '工具定义共 ' + size + ' 字符');
  const description = JSON.parse(readFileSync(new URL('../describe.json', import.meta.url), 'utf8'));
  const published = description.tools.find((s: { name: string }) => s.name === 'companion_outing');
  assert.deepEqual(published, { ...specs[0], summary: TOOL_SUMMARIES.companion_outing });
  assert.ok(JSON.stringify(published).length <= 2200);
});

test('纪念墙旧循环卡片计入每年纪念日，倒数日仍按类型筛选', () => {
  const cards = [
    { kind: 'moment', repeatYearly: true }, { kind: 'moment', repeatYearly: false },
    { kind: 'anniversary', repeatYearly: false }, { kind: 'countdown', repeatYearly: true },
  ] as const;
  assert.deepEqual(cards.filter((c) => matchesMilestoneKind(c, 'anniversary')), [cards[0], cards[2], cards[3]]);
  assert.deepEqual(cards.filter((c) => matchesMilestoneKind(c, 'moment')), [cards[1]]);
  assert.deepEqual(cards.filter((c) => matchesMilestoneKind(c, 'countdown')), [cards[3]]);
});

test('places 按目标时点排序并切换光影，跨夜与零点按目标时间判断，出发仍取当前时刻', async t => {
  const { dataDir, ctx, call } = setup(t);
  ctx.now = new Date('2026-04-03T23:00:00+08:00');
  ctx.weather = null;
  const place = '午后茶屋';
  saveCustomOutingPlace(dataDir, { name: place, hours: { open: '10:00', close: '16:00' },
    timeVibes: { afternoon: '阳光晒暖茶席', night: '月色映茶杯' } });
  saveCustomOutingPlace(dataDir, { name: '深夜书屋', hours: { open: '22:00', close: '03:00' } });
  assert.match(await call('places', { place }), /已打烊.*月色映茶杯/);
  const afternoon = await call('places', { at: '14:00', all: true });
  assert.match(afternoon, /^按 14:00 的营业状态与光影排序\n午后茶屋.*营业中.*阳光晒暖茶席/);
  assert.match(afternoon, /深夜书屋.*已打烊/);
  assert.match(await call('places', { at: '15:40', place }), /即将打烊/);
  assert.match(await call('places', { at: '00:00' }), /^按 00:00 .*\n深夜书屋.*营业中/);
  assert.equal(await call('places', { at: '24:01' }), await call('places'));
  assert.match(await call('go', { place, at: '14:00' }), /已打烊/);
});

test('买菜地点只在专用列表和点查中出现，营业状态、地址与场景可查询并可出发', async t => {
  const { dataDir, call } = setup(t);
  const place = '柳林果店';
  saveCustomOutingPlace(dataDir, { name: place, usage: 'market', sceneName: '梨花灯', geoMeta: { address: '柳林街8号' } });
  await call('wish', { place });
  await call('wish', { place: '白沙滩' });
  for (const args of [{}, { all: true }, { theme: 'street' }, { purpose: 'outing' }]) {
    assert.doesNotMatch(await call('places', args), /柳林果店/);
  }
  const markets = await call('places', { purpose: 'market' });
  assert.match(markets, /柳林果店.*营业中.*柳林街8号.*梨花灯/);
  assert.doesNotMatch(markets, /白沙滩|老街早市/);
  assert.match(await call('places', { place }), /柳林果店.*柳林街8号/);
  assert.match(await call('go', { place }), /抵达柳林果店/);
});

test('地点精选八处，合并同地待赴约备注，过滤时仍列出自由心愿', async (t) => {
  const { dataDir, call } = setup(t);
  assert.equal((await call('places')).split('\n').length, 8);
  assert.equal((await call('places', { all: true })).split('\n').length, 26);
  await call('wish', { place: '海洋馆', note: '雨天想一起看水母' });
  addOutingWish(dataDir, { placeName: '水族馆', note: '记得看鲸歌' });
  const old = addOutingWish(dataDir, { placeName: '海洋馆', note: '已经去过啦' });
  markOutingWishDone(dataDir, old.id);
  await call('wish', { place: '小白塔', note: '等第一场雪' });
  const rows = (await call('places')).split('\n');
  assert.equal(rows.length, 9);
  assert.match(rows[0], /^♡想去 深海海洋馆（心愿备注：记得看鲸歌；雨天想一起看水母） · 欢聚与浪漫 · 营业中 09:00–18:00 .*初见/);
  assert.equal(rows.at(-1), '♡想去清单（未入册）：小白塔（备注：等第一场雪）');
  assert.doesNotMatch(rows.join(''), /已经去过啦/);
  assert.match(await call('places', { place: '小白塔' }), /等第一场雪/);
  for (let i = 0; i < 9; i++) saveCustomOutingPlace(dataDir, { name: '湖畔' + i, theme: 'nature' });
  const filtered = await call('places', { theme: 'nature' });
  assert.equal(filtered.split('\n').length, 16);
  assert.doesNotMatch(filtered, /水族馆|海洋馆/);
});

test('抵达后不空跑，独行、同行、衣柜和场景卡均跟随现场，重访排除已看角落', async (t) => {
  const { dataDir, call } = setup(t);
  wearOutfit(dataDir, { outfit: '居家·长裤卫衣' });
  const first = await call('go', { place: '海洋馆' });
  assert.match(first, /抵达深海海洋馆.*营业中.*第 1 次来 · 初见/);
  assert.match(first, /午后.*小雨 16℃/);
  assert.match(first, /居家·长裤卫衣.*换身.*外出服/);
  assert.match(first, /空间描写入画/);
  assert.match(first, /慢慢逛就好.*分享|慢慢逛就好.*发一句/);
  assert.deepEqual(readOutingState(dataDir).session?.visited, []);
  const step = await call('wander', { spot: '海底隧道' });
  assert.match(step, /拍照.*鳐鱼/);
  assert.match(step, /分享给对方/);
  const end = await call('home', { mood: '安心', note: '看见了一片蓝' });
  assert.match(end, /把路上的风收进手账/);
  const card = readOutingState(dataDir).trips[0].postcard;
  for (const word of ['安心', '看见了一片蓝', '午后', '小雨', '海底隧道']) assert.ok(card.includes(word));
  assert.doesNotMatch(card, /下次再来走走吧/);
  upsertStudioEntry(dataDir, { category: 'scenes', name: '幽蓝海底', aliases: ['水族馆'] });
  const second = await call('go', { place: '海洋馆', companion: '阿温' });
  assert.match(second, /场景卡「幽蓝海底」/);
  assert.match(second, /第 2 次来 · 渐渐熟悉/);
  assert.match(second, /还没逛过的角落：水母厅、珊瑚礁窗/);
  assert.match(second, /和「阿温」并肩.*听听他的反应/);
  await call('home');
  await call('go', { place: '海洋馆', autoHome: true });
  assert.equal(readOutingState(dataDir).trips[0].visited.length, 0);
});

test('按衣柜正名、别名和场合判断居家服，挑地点与直接出门分别提醒', async (t) => {
  const { dataDir, call } = setup(t);
  upsertStudioEntry(dataDir, { category: 'outfits', name: '奶油小熊', aliases: ['熊熊'], tags: ['绒面'], occasions: ['睡前'] });
  upsertStudioEntry(dataDir, { category: 'outfits', name: '棉花糖', tags: ['宅家'] });
  upsertStudioEntry(dataDir, { category: 'outfits', name: '居家风长裙', tags: ['卧室'], occasions: ['约会'] });
  assert.ok(isLoungewearOutfit(dataDir, '熊熊'));
  assert.ok(isLoungewearOutfit(dataDir, '棉花糖'));
  assert.ok(isLoungewearOutfit(dataDir, '临时睡裙'));
  assert.equal(isLoungewearOutfit(dataDir, '居家风长裙'), false);
  wearOutfit(dataDir, { outfit: '熊熊' });
  assert.match(await call('places'), /^你此刻穿着「奶油小熊」，挑好地方后记得先换身舒服的外出服再出发呀~\n/);
  assert.match(await call('go', { place: '海洋馆' }), /穿着「奶油小熊」就溜出来啦.*自动同步到这趟手账里~/);
  await call('home');
  wearOutfit(dataDir, { outfit: '居家风长裙' });
  assert.doesNotMatch(await call('places'), /先换身/);
});

test('真实瞬间用完后按天气、晨昏和同行情况变化，明信片保留原景与笔记', async (t) => {
  const { dataDir, call, ctx } = setup(t);
  const place = '旧钟楼';
  await call('save_place', { place, moments: ['铜钟响了一声。'] });
  await call('go', { place, companion: '阿温' });
  await call('wander', { spot: '南窗' });
  await call('wander', { spot: '北窗', note: '找到了燕子窝' });
  const { visited } = readOutingState(dataDir).session!;
  assert.ok(visited.every((v) => v.isFallbackMoment));
  assert.match(visited[0].moment!, /雨/);
  assert.match(visited[1].moment!, /两个人/);
  await call('home');
  const { postcard } = readOutingState(dataDir).trips[0];
  assert.match(postcard, /铜钟响了一声。.*找到了燕子窝/);
  assert.ok(!postcard.includes(visited[1].moment!));
  ctx.weather = null;
  ctx.now = new Date('2026-04-03T10:00:00Z');
  await call('go', { place });
  assert.match(await call('wander'), /路灯/);
  assert.match(await call('wander'), /给自己/);
});

test('同一趟折返合并笔记与拾物，保留首访顺序和最新位置，接纳现场新角落', async (t) => {
  const { dataDir, call } = setup(t);
  await call('go', { place: '海洋馆', companion: '阿温' });
  const first = await call('wander', { spot: '海底' });
  const next = await call('wander', { spot: '水母' });
  assert.match(next, /水母厅（本趟第 2 站 · 还没逛：珊瑚礁窗、潮间带、鲸歌放映室）/);
  assert.notEqual(first.split('\n')[1], next.split('\n')[1]);
  assert.match(next, /问问身旁的 阿温.*等他回应/);
  const args = { spot: '水母厅', note: '圆圆的', keepsake: '小鲸布偶', photoAngle: '抬头' };
  const extra = await call('wander', args);
  assert.match(extra, /小鲸布偶.*肚皮上绣着一颗气泡/);
  assert.match(extra, /旅拍取景已记下：抬头/);
  await call('wander', args);
  await call('wander', { spot: '海底隧道', note: '鳐鱼' });
  const session = readOutingState(dataDir).session!;
  assert.deepEqual(session.visited.map((v) => v.note), ['鳐鱼', '圆圆的']);
  assert.equal(session.keepsakes.length, 1);
  assert.equal(session.photos.length, 1);
  assert.match(buildOutingEnvLine(dataDir), /深海海洋馆·海底隧道/);
  assert.match(await call('wander', { spot: '鲸骨旁的玻璃窗' }), /鲸骨旁的玻璃窗.*第 3 站.*珊瑚礁窗/);
  await call('home');
  await call('save_place', { place: '钟楼', customThemeLabel: '旧城时光', spots: ['南窗'], moments: ['风吹动窗纸。'] });
  assert.match(await call('places', { place: '钟楼' }), /旧城时光.*风吹动窗纸/);
  await call('go', { place: '钟楼' });
  assert.match(await call('wander', { spot: '窗' }), /^窗（本趟第 1 站 · 还没逛：南窗/);
});

test('自由漫游按角落数决定步频和上限，逛完后只在静止三小时提醒收尾', async (t) => {
  const { dataDir, call } = setup(t);
  await call('go', { place: '海洋馆' });
  await call('wander', { spot: '海底' });
  const s = readOutingState(dataDir).session!;
  const at = (mins: number) => s.startedAt + mins * 60_000;
  const options = (minutes: number) => ({ now: new Date(at(minutes)) });
  assert.equal(evaluateOutingPulse(s, options(11)), null);
  assert.equal(evaluateOutingPulse(s, { ...options(12), lastUserAt: at(8) }), null);
  assert.equal(evaluateOutingPulse(s, { ...options(12), sleeping: true }), null);
  assert.equal(evaluateOutingPulse(s, { ...options(12), quiet: true }), null);
  const first = evaluateOutingPulse(s, { ...options(12), lastUserAt: at(7) })!;
  assert.equal(first.returning, false);
  assert.match(first.text, /深海海洋馆[\s\S]*已逛：海底隧道.*还没逛：水母厅/);
  assert.equal(evaluateOutingPulse({ ...s, pulseCount: 1, lastPulseAt: at(15) }, options(26)), null);
  assert.ok(evaluateOutingPulse({ ...s, pulseCount: 1, lastPulseAt: at(15) }, options(27)));
  assert.ok(evaluateOutingPulse({ ...s, pulseCount: 3 }, options(100)));
  assert.equal(evaluateOutingPulse({ ...s, pulseCount: 4 }, options(100)), null);
  s.place.spots = s.place.spots.slice(0, 2);
  assert.equal(evaluateOutingPulse(s, options(21)), null);
  assert.ok(evaluateOutingPulse(s, options(22)));
  assert.equal(evaluateOutingPulse({ ...s, pulseCount: 2 }, options(90)), null);
  s.visited.push({ spot: '水母厅', at: at(10), note: '' });
  assert.equal(evaluateOutingPulse(s, options(189)), null);
  assert.equal(evaluateOutingPulse(s, options(190))?.returning, true);
  assert.match(evaluateOutingPulse(s, options(190))!.text, /明信片.*第一人称.*「你」/);
  assert.equal(evaluateOutingPulse({ ...s, returnReminded: true }, options(200)), null);
});

test('日程轻唤按时长、角落和活动冷却排拍，返程只防三分钟内撞车', async (t) => {
  const { dataDir, call } = setup(t);
  await call('go', { place: '海洋馆' });
  const s = readOutingState(dataDir).session!;
  const at = (mins: number) => s.startedAt + mins * 60_000;
  const pulse = (mins: number, user?: number) => evaluateOutingPulse(s, {
    now: new Date(at(mins)), lastUserAt: user === undefined ? undefined : at(user),
  });
  s.segmentEndMinutes = 960;
  assert.equal(pulse(13), null);
  assert.equal(pulse(14, 9), null);
  assert.ok(pulse(14, 8));
  s.pulseCount = 1;
  s.lastPulseAt = at(22);
  assert.equal(pulse(27), null);
  assert.ok(pulse(28));
  s.pulseCount = 2;
  assert.equal(pulse(39), null);
  assert.ok(pulse(40));
  s.pulseCount = 3;
  assert.equal(pulse(52), null);
  assert.equal(pulse(53, 51), null);
  assert.match(pulse(53, 50)!.text, /返程提醒[\s\S]*准备回家/);
  s.interactions = [{ by: 'owner', id: 'a', kind: 'say', text: '等我', at: at(54) }];
  assert.equal(pulse(56), null);
  assert.ok(pulse(57)?.returning);

  s.interactions = [];
  s.lastPulseAt = undefined;
  s.pulseCount = 0;
  s.segmentEndMinutes = 910;
  assert.equal(pulse(4), null);
  assert.ok(pulse(5));
  assert.ok(pulse(10)?.returning);
  s.segmentEndMinutes = 1020;
  s.place.spots = s.place.spots.slice(0, 2);
  assert.equal(pulse(37), null);
  assert.ok(pulse(38));
  s.pulseCount = 2;
  assert.equal(pulse(111), null);
  assert.ok(pulse(112)?.returning);
});

test('离场提醒识别外出分类及非居家地点，写明下一段时间、活动与地点', async (t) => {
  const { dataDir, call } = setup(t);
  await call('go', { place: '海洋馆' });
  const s = readOutingState(dataDir).session!;
  const nextSegment = { start: '16:00', end: '17:00', activity: '读诗', category: 'personal', location: '图书馆' };
  assert.equal(isNextSegmentAway(null), false);
  for (const location of ['  ', '家里', ' 窗边的椅子', '房间里', '床边', '小窝', '客厅沙发']) {
    assert.equal(isNextSegmentAway({ ...nextSegment, location }), false);
  }
  assert.ok(isNextSegmentAway({ ...nextSegment, category: 'outing', location: '家门口' }));
  assert.ok(isNextSegmentAway(nextSegment));
  s.segmentEndMinutes = 960;
  const pulse = evaluateOutingPulse(s, { now: new Date(s.startedAt + 53 * 60_000), nextSegment })!;
  assert.ok(pulse.returning);
  assert.match(pulse.text, /【朝暮温 · 离场提醒】[\s\S]*16:00–17:00「读诗」 · 图书馆.*深海海洋馆.*companion_outing\(action="home"\)/);
  assert.match(pulse.text, /明信片.*第一人称.*「你」/);
  assert.doesNotMatch(pulse.text, /该准备回家/);
});

test('实景赴约回执列出未完成心愿、实景线索与取景点，光影去重且第五次到访变为老地方', async (t) => {
  const { dataDir, call } = setup(t);
  const place = saveCustomOutingPlace(dataDir, {
    name: '沿河茶楼', source: 'nearby', desc: '雨打芭蕉', timeVibes: { afternoon: '雨打芭蕉' },
    geoMeta: { address: '河岸路一号', businessHours: '09:00–18:00', poiTags: ['桂花茶', '乌龙'] },
    spots: ['沿河窗台', '廊下'], photoAngles: ['隔窗望桥'], keepsakes: [{ name: '茶包', icon: 'cup', story: '带一缕桂花香回家' }],
  });
  const done = addOutingWish(dataDir, { placeName: place.name, note: '已经去过' });
  markOutingWishDone(dataDir, done.id);
  addOutingWish(dataDir, { placeName: place.name, note: '坐在窗边听雨' });
  for (let i = 1; i <= 5; i++) {
    const result = await call('go', { place: place.id });
    assert.ok(result.includes(`第 ${i} 次来 · ${i === 1 ? '初见' : i === 5 ? '老地方' : '渐渐熟悉'}`));
    assert.equal(result.split('雨打芭蕉').length, 2);
    assert.doesNotMatch(result, /已经去过/);
    assert.equal(result.includes('♡ 赴约心愿：沿河茶楼 · 坐在窗边听雨'), i === 1);
    for (const word of ['河岸路一号', '09:00–18:00', '桂花茶、乌龙', '可逛角落：沿河窗台、廊下', '隔窗望桥', '茶包（带一缕桂花香回家）']) {
      assert.ok(result.includes(word), result);
    }
    await call('home');
  }
});

test('内置三处原创买菜市集开箱可用，跨午夜夜游不误催，删自建地点自动清心愿旧引用', async (t) => {
  const { dataDir, ctx, call } = setup(t);
  const marketText = await call('places', { purpose: 'market' });
  assert.match(marketText, /青砖鲜菜场/);
  assert.match(marketText, /街角鲜生超市/);
  assert.match(marketText, /灯影冬鲜市集/);

  assert.match(await call('save_place', { place: '巷口小果摊', purpose: 'market', spots: ['草莓篮', '橘子筐'] }), /已收录/);
  const savedMarket = findOutingPlace(dataDir, '巷口小果摊')!;
  assert.equal(savedMarket.usage, 'market');
  addOutingWish(dataDir, { placeId: savedMarket.id, placeName: savedMarket.name, note: '买两斤草莓' });
  assert.equal(deleteCustomOutingPlace(dataDir, savedMarket.id), true);
  const wishes = readOutingWishes(dataDir);
  assert.equal(wishes[0].placeName, '巷口小果摊');
  assert.equal(wishes[0].placeId, undefined);

  ctx.now = new Date('2026-12-24T23:30:00+08:00');
  ctx.segmentEndMinutes = 60;
  await call('go', { place: '烟火夜市' });
  const nightSession = readOutingState(dataDir).session!;
  // 跨午夜 90 分钟预算，12 分钟时不应被误催回家。
  const earlyPulse = evaluateOutingPulse(nightSession, { now: new Date(nightSession.startedAt + 12 * 60_000) });
  assert.equal(earlyPulse?.returning ?? false, false);
});
