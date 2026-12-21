import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { createSnapshotBackup, exportAssetBundle, restoreSnapshotBackup } from '../src/backup.ts';
import { companionDefaults } from '../src/config.ts';
import { buildPlanInvitationText } from '../src/life/planner.ts';
import { readCapabilities, readDayTypes } from '../src/life/store.ts';
import {
  clearNearbyCache, collectNearbyPlace, fetchAmapPoiPhotos, fetchAmapStaticMap, fetchNearbyPhotoDataUrl, findCachedNearbyPlace,
  parseBusinessHours, resolveNearbyAnchor, searchNearbyPlaces,
} from '../src/outing/nearby.ts';
import { getKeepsakeMemoryDetail, placeKeepsakeInRoom } from '../src/outing/room-bridge.ts';
import { handleCompanionOutingTool } from '../src/outing/service.ts';
import {
  getOutingAmapKeyStatus, readOutingKeepsakes, readOutingNearbySecrets, readOutingPlacesFile,
  readOutingState, saveOutingAmapKey,
} from '../src/outing/store.ts';
import type { OutingActionResult, OutingNearbyMapResult, OutingNearbySearchResult, OutingOverviewPayload } from '../src/outing/types.ts';
import { listRoomSpaces, readRoomState, saveRoomAsset } from '../src/room/store.ts';
import { readCustomRefDataUrl, readCustomRefs } from '../src/studio/ref-library.ts';
import { TOOL_SPECS } from '../src/tools.ts';
import type { DashboardData, OutingNearbySaveRefResult, RoomSnapshot } from '../src/webui/api/types.ts';
import { CompanionWorld } from '../src/world.ts';

const weather = { latitude: 31, longitude: 121, city: '上海' };
const options = { outingNearbyEnabled: true, weatherSnapshot: weather };
const cafe = {
  type: 'node', id: 1, lat: 31.001, lon: 121,
  tags: { amenity: 'cafe', name: 'Morning', 'name:zh': '晨光', 'addr:city': '上海市', 'addr:district': '静安区',
    'addr:street': '江宁路', 'addr:housenumber': '12号' },
};
const elements = [
  { ...cafe, id: 2, lat: 31.01 }, cafe,
  { ...cafe, id: 3, tags: { amenity: 'cafe' } },
  { ...cafe, id: 4, tags: { name: '银行', amenity: 'bank' } },
  { ...cafe, id: 5, lat: 31.2 },
  { type: 'way', id: 1, center: { lat: 31, lon: 121.002 }, tags: { leisure: 'park', name: '小公园' } },
  { ...cafe, id: 6, lat: 31.003, tags: { shop: 'books', name: '山间书屋' } },
  { ...cafe, id: 7, lat: 31.004, tags: { amenity: 'marketplace', name: '晨光' } },
  { ...cafe, id: 8, lat: 31.005, tags: { leisure: 'amusement_arcade', name: '星光街机' } },
];
const fetchPlaces = async () => Response.json({ elements });
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';

function setup(t: TestContext) {
  clearNearbyCache();
  for (const name of ['CORTICO_OVERPASS_URLS', 'CORTICO_NOMINATIM_URL']) {
    const prev = process.env[name];
    delete process.env[name];
    t.after(() => {
      if (prev === undefined) delete process.env[name];
      else process.env[name] = prev;
    });
  }
  const base = mkdtempSync(join(tmpdir(), 'cw-nearby-'));
  const cfg = { ...companionDefaults(), builtinOutingEnabled: true, builtinRoomEnabled: true };
  const world = new CompanionWorld({ dataDir: base, cfg, timezone: 'Asia/Shanghai' } as never);
  t.after(async () => {
    await world.stop();
    rmSync(base, { recursive: true, force: true });
    clearNearbyCache();
  });
  const dir = join(base, 'private-companion');
  const rpc = async <T = unknown>(method: string, ...args: unknown[]) => await world.webUi().invoke!('life', method, args) as T;
  return { dir, cfg, world, rpc };
}

test('天气坐标直接复用，临时商圈优先，中文解析缓存与天气城市回退', async (t) => {
  setup(t);
  const urls: URL[] = [];
  const fetchImpl: typeof fetch = async (input) => {
    const url = new URL(String(input));
    urls.push(url);
    return url.hostname.includes('nominatim')
      ? Response.json([{ lat: '23.12', lon: '113.32', display_name: '天河区' }])
      : Response.json({ results: [{ ...weather, name: '上海' }] });
  };
  const params = { ...options, weatherCity: '上海', fetchImpl };
  assert.deepEqual(await resolveNearbyAnchor(params), { latitude: 31, longitude: 121, label: '上海' });
  assert.equal(urls.length, 0);
  const point = await resolveNearbyAnchor({ ...params, area: '广州天河', outingNearbyAnchor: '北京' });
  assert.deepEqual(point, { latitude: 23.12, longitude: 113.32, label: '天河区' });
  assert.equal(urls[0].searchParams.get('accept-language'), 'zh-CN');
  assert.equal(urls[0].searchParams.get('q'), '广州天河');
  assert.deepEqual(await resolveNearbyAnchor({ ...params, outingNearbyAnchor: '广州天河' }), point);
  assert.equal(urls.length, 1);
  const later = Date.now() + 1001;
  t.mock.method(Date, 'now', () => later);
  const fallback = await resolveNearbyAnchor({
    ...params, weatherSnapshot: { latitude: 91, longitude: 0 },
    fetchImpl: async (url) => String(url).includes('nominatim') ? Response.json([]) : fetchImpl(url),
  });
  assert.equal(urls.at(-1)?.searchParams.get('name'), '上海');
  assert.deepEqual(fallback, { latitude: 31, longitude: 121, label: '上海' });
});

test('Overpass 过滤无名和越界节点，按直线距离保留同类最近项，支持中心点和本地筛选', async (t) => {
  setup(t);
  let body = '';
  const fetchImpl: typeof fetch = async (url, init) => {
    assert.match(String(url), /overpass/);
    assert.equal(new Headers(init?.headers).get('user-agent'), 'CorticoZhaomuwen/1.0');
    assert.ok(init?.signal instanceof AbortSignal);
    body = (init.body as URLSearchParams).get('data')!;
    return fetchPlaces();
  };
  const params = { ...options, fetchImpl };
  const { candidates } = await searchNearbyPlaces(params);
  assert.match(body, /^\[out:json\]\[timeout:11\];\(nwr.*around:3000,31,121.*out center 80;$/);
  assert.deepEqual(candidates.map((p) => p.theme), ['cozy', 'nature', 'culture', 'street', 'joy']);
  assert.deepEqual(candidates[0].geoMeta, {
    latitude: 31.001, longitude: 121, distanceM: 111, osmId: 'node/1', providerId: 'node/1',
    city: '上海市', district: '静安区', address: '上海市静安区江宁路12号',
  });
  assert.equal(candidates[1].geoMeta.osmId, 'way/1');
  assert.equal(candidates[1].geoMeta.distanceM, 191);
  assert.equal(candidates[1].weatherFit, 'outdoor');
  assert.ok(candidates.every((p) => p.source === 'nearby' && p.keepsakes.length === 2 && p.spots.length >= 3 && p.photoAngles.length >= 3));
  const filtered = await searchNearbyPlaces({ ...params, category: 'cozy', query: '晨光 咖啡馆', outingNearbyRadiusKm: 99 });
  assert.deepEqual(filtered.candidates.map((p) => p.name), ['晨光']);
  assert.match(body, /around:15000/);
  assert.doesNotMatch(body, /晨光|park/);
  const missing = await searchNearbyPlaces({ ...params, query: '天文台', outingNearbyRadiusKm: -2 });
  assert.equal(missing.ok, false);
  assert.match(missing.message, /关键词/);
  assert.match(body, /around:1000/);
});

test('缓存按目录、坐标、半径、类目和关键词区分，满 15 分钟过期', async (t) => {
  const { dir } = setup(t);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const fetchImpl = t.mock.fn(fetchPlaces);
  const params = { ...options, dataDir: dir, fetchImpl };
  assert.equal((await searchNearbyPlaces(params)).cached, false);
  now += 899_999;
  assert.equal((await searchNearbyPlaces({ ...params, weatherSnapshot: { ...weather, latitude: 31.000001 } })).cached, true);
  assert.equal(fetchImpl.mock.callCount(), 1);
  assert.ok(findCachedNearbyPlace(dir, '晨光'));
  assert.equal(findCachedNearbyPlace(dir + '2', '晨光'), undefined);
  now++;
  assert.equal(findCachedNearbyPlace(dir, '晨光'), undefined);
  for (const extra of [{}, { category: 'cozy' }, { query: '晨光' }, { outingNearbyRadiusKm: 2 }, { dataDir: '另一个目录' }] as const) {
    assert.equal((await searchNearbyPlaces({ ...params, ...extra })).cached, false);
  }
  assert.equal(fetchImpl.mock.callCount(), 6);
  clearNearbyCache();
  assert.equal(findCachedNearbyPlace(dir, '晨光'), undefined);
});

test('地图超时、断网、限流与空结果均返回可读提示', async (t) => {
  setup(t);
  for (const [fetchImpl, hint] of [
    [async () => { throw new DOMException('timeout', 'TimeoutError'); }, /超时/],
    [async () => { throw new TypeError('fetch failed'); }, /网络/],
    [async () => new Response('', { status: 429 }), /限流/],
    [async () => Response.json({ elements: [] }), /没找到/],
  ] as const) {
    const result = await searchNearbyPlaces({ ...options, fetchImpl });
    assert.equal(result.ok, false);
    assert.deepEqual(result.candidates, []);
    assert.match(result.message, hint);
    assert.equal(result.message.includes('高德地图 Web 服务 Key'), result.provider === undefined);
  }
});

test('默认关闭时工具和面板均不联网，规划提示没有额外字符，完整工具定义不超过 2200 字符', async (t) => {
  const { cfg, world, rpc, dir } = setup(t);
  assert.deepEqual([cfg.outingNearbyEnabled, cfg.outingNearbyAnchor, cfg.outingNearbyRadiusKm], [false, '', 3]);
  const fetchImpl = t.mock.method(globalThis, 'fetch', fetchPlaces);
  const tool = () => world.tools().find((s) => s.name === 'companion_outing')!;
  assert.doesNotMatch(JSON.stringify(tool()), /nearby/);
  const message = '附近实景探索未开启，可继续用 places 查看城中图鉴';
  const args = { action: 'nearby', area: '上海', save: true };
  assert.equal(await tool().handler(args), message);
  assert.equal((await rpc<OutingNearbySearchResult>('outing_nearby_search', args)).message, message);
  assert.equal((await rpc<OutingActionResult>('outing_nearby_collect', { id: '不存在' })).message, message);
  assert.equal(fetchImpl.mock.callCount(), 0);
  assert.deepEqual(readOutingPlacesFile(dir).custom, []);
  const capabilities = readCapabilities(dir);
  capabilities.slots.find((s) => s.slot === 'places')!.provider = 'builtin';
  const plan = (outingNearby?: boolean) => buildPlanInvitationText({
    targetDate: '2026-12-20', weekday: '周日', pickedDayType: readDayTypes(dir)[0],
    recentMemories: [], recentActuals: [], dueTodos: [], preferences: [], capabilities, builtinFlags: { outing: true, outingNearby },
  });
  assert.equal(plan(), plan(false));
  assert.doesNotMatch(plan(false), /nearby/);
  assert.match(plan(true), /action="nearby"/);
  cfg.outingNearbyEnabled = true;
  assert.equal((await rpc<DashboardData>('dashboard')).builtins?.outingNearby, true);
  const schema = JSON.stringify(TOOL_SPECS.find((s) => s.name === 'companion_outing'));
  assert.equal(JSON.stringify(tool()), schema);
  assert.match(schema, /"nearby"/);
  assert.ok(schema.length <= 2200, String(schema.length));
});

test('候选最多 12 个，聊天最多 6 个，按缓存名出发和主动收录都按编号或名称去重', async (t) => {
  const { dir } = setup(t);
  const rows = Array.from({ length: 18 }, (_, i) => ({
    ...cafe, id: i + 1, lat: 31 + i / 1000, tags: { ...cafe.tags, 'name:zh': '晨光' + i },
  }));
  const fetchImpl = t.mock.fn(async () => Response.json({ elements: rows }));
  const ctx = { dataDir: dir, weather, outingNearbyEnabled: true, fetchImpl };
  const args = { action: 'nearby', query: '咖啡馆' };
  const reply = await handleCompanionOutingTool(ctx, args);
  assert.match(reply, /© OpenStreetMap 贡献者/);
  assert.equal(reply.split('\n').length, 7);
  assert.match(reply, /晨光1 · 111m · 上海市静安区江宁路12号/);
  assert.deepEqual(readOutingPlacesFile(dir).custom, []);
  const go = { action: 'go', place: '晨光1' };
  await handleCompanionOutingTool({ ...ctx, outingNearbyEnabled: false }, go);
  assert.equal(readOutingState(dir).session, null);
  await handleCompanionOutingTool(ctx, go);
  assert.equal(readOutingState(dir).session?.place.source, 'nearby');
  const result = await searchNearbyPlaces({ ...options, dataDir: dir, fetchImpl, query: args.query });
  assert.equal(result.candidates.length, 12);
  const place = result.candidates[1];
  assert.equal(collectNearbyPlace(dir, { ...place, name: '新名字' }).id, place.id);
  assert.equal(collectNearbyPlace(dir, { ...result.candidates[0], name: place.name }).id, place.id);
  assert.equal(readOutingPlacesFile(dir).custom.length, 1);
  await handleCompanionOutingTool(ctx, { ...args, save: true });
  assert.equal(readOutingPlacesFile(dir).custom.length, 6);
  assert.equal(fetchImpl.mock.callCount(), 1);
});

test('面板按拖动中心重搜，覆盖配置与临时商圈，坐标校验和缓存均在查询前生效', async (t) => {
  const { cfg, rpc } = setup(t);
  cfg.outingNearbyEnabled = true;
  cfg.outingNearbyAnchor = '北京';
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    requests.push(init?.body?.get('data'));
    return fetchPlaces();
  });
  const search = (coords: object) => rpc<OutingNearbySearchResult>('outing_nearby_search', {
    area: '广州', radiusKm: 5, category: 'cozy', ...coords,
  });
  const center = { latitude: 31.001, longitude: 121 };
  const first = await search(center);
  assert.deepEqual(first.anchor, { ...center, label: '地图中心' });
  assert.equal(first.candidates[0].geoMeta.distanceM, 0);
  assert.match(requests[0], /around:5000,31\.001,121\)/);
  assert.equal((await search(center)).cached, true);
  assert.equal((await search({ ...center, latitude: 31.002 })).cached, false);
  assert.equal((await search({ latitude: 31 })).ok, false);
  assert.equal((await search({ ...center, longitude: 181 })).ok, false);
  assert.equal(requests.length, 2);
});

test('默认同行称呼只显示一次，自动回家的通知也带上出门前换好的衣服', async (t) => {
  const { world, cfg, rpc } = setup(t);
  cfg.builtinWardrobeEnabled = true;
  const messages: string[] = [];
  Object.assign(world, { host: {
    async pushEvent(event: { text: string }) {
      return { cursor: messages.push(event.text) };
    },
  } });
  const input = { placeId: 'aquarium', companion: '主人' };
  await rpc('outing_remind_dress', input);
  await rpc('outing_go', { ...input, steps: 1, autoHome: true, wearOutfit: '风衣', notify: true });
  assert.equal(messages.length, 2);
  assert.doesNotMatch(messages.join(''), /主人（主人）/);
  assert.match(messages[1], /换上了「风衣」/);
});

test('面板收录只采信本地候选，收录并出发走原有房间钩子', async (t) => {
  const { cfg, rpc, dir } = setup(t);
  cfg.outingNearbyEnabled = true;
  cfg.outingNearbyAnchor = '上海静安';
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (String(url).includes('overpass')) return fetchPlaces();
    if (String(url).includes('nominatim')) return Response.json([{ lat: '31', lon: '121', name: '静安' }]);
    return Response.json({ results: [{ ...weather, name: '静安' }] });
  });
  const search = () => rpc<OutingNearbySearchResult>('outing_nearby_search', { category: 'nature' });
  const result = await search();
  assert.equal(result.anchor?.label, '静安');
  assert.equal((await search()).cached, true);
  const id = result.candidates[0].id;
  const collect = (goNow: boolean) => rpc<OutingActionResult>('outing_nearby_collect', { id, goNow });
  assert.equal((await collect(false)).ok, true);
  assert.equal(readOutingState(dir).session, null);
  const { session } = await collect(true);
  assert.equal(session?.placeName, '小公园');
  assert.equal(readRoomState(dir).character.outing?.sessionId, session?.id);
  clearNearbyCache();
  assert.equal((await collect(false)).ok, false);
});

const mockKey = 'mock-nearby-offline-only';
const amapCafe = {
  id: 'B0001', name: '晨光咖啡', type: '餐饮服务;咖啡厅;咖啡厅', location: '121.004364,30.998850',
  cityname: '上海市', adname: '静安区', address: '江宁路12号', distance: '9999',
  biz_ext: { open_time: '周一至周五 09:00-18:00' },
};

test('营业时间取首个合法时间段，支持跨夜、全天和高德与 OSM 的星期前缀', () => {
  for (const [raw, open, close] of [
    ['09:00-21:00', '09:00', '21:00'], ['09:00–21:30', '09:00', '21:30'],
    ['周一至周日 10:00-22:30', '10:00', '22:30'], ['08:30-23:00; 周末 09:00-23:30', '08:30', '23:00'],
    ['25:00-27:00; Mo-Fr 9:00 - 24:00', '09:00', '00:00'], ['20:00至02:30', '20:00', '02:30'],
  ]) assert.deepEqual(parseBusinessHours(raw), { open, close });
  for (const raw of ['24小时', '全天', '00:00-24:00', '24/7']) {
    assert.deepEqual(parseBusinessHours(raw), { open: '00:00', close: '00:00' });
  }
  for (const raw of [undefined, '', '暂停营业', '09:60-21:00', '25:00-26:00', '12:00-24:01']) {
    assert.equal(parseBusinessHours(raw), null);
  }
});

test('高德实景保留八张有效照片、评分和人均，合并招牌并将营业时间写入可编辑地点', async (t) => {
  const { dir, rpc } = setup(t);
  const photos = Array.from({ length: 9 }, (_, i) => ({ url: `https://store.is.autonavi.com/${i}.jpg`, title: '店景' + i }));
  const bakery = {
    ...amapCafe, name: '本味面包铺', type: '餐饮服务;糕点店;西式烘焙', typecode: '050800',
    tag: '美食,海盐可颂;海盐可颂；烘焙，栗子吐司;核桃欧包,绿豆糕,蛋挞',
    photos: [{ url: 'javascript:alert(1)' }, {}, { url: '坏地址' }, ...photos],
    biz_ext: { open_time: '周一至周日 09:00–21:30', rating: '4.9', cost: 28 },
  };
  const result = await searchNearbyPlaces({
    ...options, dataDir: dir, amapKey: mockKey,
    fetchImpl: async () => Response.json({ status: '1', pois: [bakery, { ...amapCafe, id: 'B2', tag: '咖啡馆;美食' }] }),
  });
  const [place, plain] = result.candidates;
  assert.deepEqual(place.hours, { open: '09:00', close: '21:30' });
  assert.deepEqual(place.geoMeta.photos, photos.slice(0, 8));
  assert.deepEqual(place.geoMeta.poiTags, ['美食', '海盐可颂', '烘焙', '栗子吐司', '核桃欧包', '绿豆糕']);
  assert.equal(place.geoMeta.rating, '4.9');
  assert.equal(place.geoMeta.cost, '28');
  assert.ok(place.tags.includes('海盐可颂'));
  assert.equal(place.tags.length, new Set(place.tags).size);
  assert.match(place.desc, /西式烘焙.*江宁路12号.*海盐可颂.*栗子吐司/);
  assert.deepEqual(place.keepsakes.slice(0, 2).map((g) => g.name), ['海盐可颂', '栗子吐司']);
  assert.match(place.keepsakes[0].story, /本味面包铺/);
  assert.match(plain.desc, /滤杯/);
  assert.equal(plain.keepsakes[0].name, '焦糖色杯垫');
  const saved = collectNearbyPlace(dir, place);
  await rpc('outing_place_save', { place: { ...saved, desc: '换个描述' } });
  const [edited] = readOutingPlacesFile(dir).custom;
  assert.deepEqual(edited.hours, place.hours);
  assert.deepEqual(edited.geoMeta, place.geoMeta);
});

test('实景代理在请求前拦截非白名单地址，禁止跳转并限制响应体和图片格式', async (t) => {
  const bytes = Buffer.from(png.split(',')[1], 'base64');
  const timeout = t.mock.method(AbortSignal, 'timeout');
  const fetchImpl = t.mock.fn(async (_url: unknown, init?: RequestInit) => {
    assert.equal(init?.redirect, 'error');
    assert.ok(init?.signal);
    return new Response(bytes, { headers: { 'content-type': 'image/png' } });
  });
  for (const url of [
    'file:///etc/hosts', 'ftp://store.is.autonavi.com/img', 'http://127.0.0.1', 'http://[::1]/', 'http://localhost/',
    'http://192.168.0.1/', 'https://a.amap.com@localhost/', 'https://user@a.amap.com/', 'https://evilamap.com/',
    'https://a.amap.com.evil.test/', 'https://a.amap.com:8080/', 'http://router.local/', 'bad url',
  ]) assert.equal((await fetchNearbyPhotoDataUrl(url, fetchImpl)).ok, false);
  assert.equal(fetchImpl.mock.callCount(), 0);
  assert.equal(timeout.mock.callCount(), 0);
  for (const url of ['https://store.is.autonavi.com/a', 'http://aos-comment.amap.com/b', 'https://img.alicdn.com/c']) {
    assert.deepEqual(await fetchNearbyPhotoDataUrl(url, fetchImpl), { ok: true, bytes, mime: 'image/png', dataUrl: png });
  }
  const url = 'https://store.is.autonavi.com/test';
  assert.equal(timeout.mock.calls[0].arguments[0], 6000);
  const max = 6 * 1024 * 1024;
  const boundary = await fetchNearbyPhotoDataUrl(url, async () => new Response(Buffer.concat([bytes], max)));
  assert.ok(boundary.ok && boundary.bytes.length === max);
  for (const bad of [
    async () => new Response('错误内容', { headers: { 'content-type': 'image/png' } }),
    async () => new Response(bytes, { headers: { 'content-type': 'image/jpeg' } }),
    async () => new Response(bytes, { headers: { 'content-length': String(max + 1) } }),
    async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
        controller.enqueue(Buffer.alloc(max));
        controller.close();
      },
    })),
    async () => Response.redirect('http://localhost/'),
    async () => { throw new Error('timeout'); },
  ]) {
    const failed = await fetchNearbyPhotoDataUrl(url, bad);
    assert.ok(!failed.ok && failed.message);
  }
});

test('面板实景预览不回传原始字节，场景参考图受三个开关约束且可读回', async (t) => {
  const { dir, cfg, rpc } = setup(t);
  const input = { url: 'https://store.is.autonavi.com/a.png', title: '面包铺', note: '暖光橱窗' };
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(Buffer.from(png.split(',')[1], 'base64'), {
    headers: { 'content-type': 'image/png' },
  }));
  const save = () => rpc<OutingNearbySaveRefResult>('outing_nearby_save_ref', input);
  cfg.builtinOutingEnabled = false;
  await assert.rejects(save(), /未开启/);
  await assert.rejects(rpc('outing_nearby_photo', input), /未开启/);
  cfg.builtinOutingEnabled = true;
  assert.equal((await save()).ok, false);
  assert.equal((await rpc<OutingActionResult>('outing_nearby_photo', input)).ok, false);
  cfg.outingNearbyEnabled = true;
  cfg.builtinImggenEnabled = false;
  assert.equal((await save()).ok, false);
  assert.equal(mock.mock.callCount(), 0);
  assert.deepEqual(await rpc('outing_nearby_photo', input), { ok: true, dataUrl: png });
  cfg.builtinImggenEnabled = true;
  const result = await save();
  assert.ok(result.ok);
  assert.equal(result.item.purpose, 'scene');
  assert.equal(result.item.title, input.title);
  assert.equal(result.item.desc, input.note);
  assert.deepEqual(readCustomRefs(dir), [result.item]);
  assert.deepEqual(readCustomRefDataUrl(dir, result.item.id), { ok: true, dataUrl: png, mime: 'image/png' });
});

test('高德按临时半径切换排序，综合排名不重排，分页和缓存各自独立', async (t) => {
  const { cfg, dir, world, rpc } = setup(t);
  cfg.outingNearbyEnabled = true;
  saveOutingAmapKey(dir, mockKey);
  Object.assign(world, { state: { weather } });
  const requests: URLSearchParams[] = [];
  const far = { ...amapCafe, id: 'far', name: '远方咖啡', location: '121.004364,31.097849' };
  const first = [far, ...Array.from({ length: 19 }, (_, i) => ({ ...amapCafe, name: '近处' + i, id: 'near' + i }))];
  t.mock.method(globalThis, 'fetch', async (input) => {
    const params = new URL(String(input)).searchParams;
    requests.push(params);
    return Response.json({ status: '1', count: '21', pois: params.get('page') === '2' ? [amapCafe] : first });
  });
  const search = (args = {}) => rpc<OutingNearbySearchResult>('outing_nearby_search', args);
  const wide = await search({ radiusKm: 15 });
  assert.deepEqual([wide.provider, wide.page, wide.hasMore, wide.candidates.length], ['amap', 1, true, 20]);
  assert.ok(wide.candidates[0].geoMeta.distanceM > 10_000);
  assert.equal((await search({ radiusKm: 15, sort: 'weight', page: 1 })).cached, true);
  const next = await search({ radiusKm: 15, page: 2 });
  assert.deepEqual([next.page, next.hasMore, next.candidates[0].name], [2, false, '晨光咖啡']);
  assert.equal((await search({ radiusKm: 15, page: 2 })).hasMore, false);
  const sorted = await search({ radiusKm: 15, sort: 'distance' });
  assert.equal(sorted.candidates.at(-1)?.name, '远方咖啡');
  const local = await search();
  assert.equal(local.candidates.some((p) => p.name === '远方咖啡'), false);
  await search({ radiusKm: 3, sort: 'weight' });
  assert.deepEqual(requests.map((p) => ['radius', 'sortrule', 'offset', 'page'].map((k) => p.get(k))), [
    ['15000', 'weight', '20', '1'], ['15000', 'weight', '20', '2'], ['15000', 'distance', '20', '1'],
    ['3000', 'distance', '20', '1'], ['3000', 'weight', '20', '1'],
  ]);
  assert.equal(cfg.outingNearbyRadiusKm, 3);
});

test('Overpass 大半径按距离区间均衡取样，翻页不重复，距离模式从近到远', async (t) => {
  setup(t);
  const rows = Array.from({ length: 25 }, (_, i) => ({
    ...cafe, id: i + 1, lat: 31 + (i < 24 ? i / 1000 : 0.12), tags: { ...cafe.tags, 'name:zh': '街角' + i },
  }));
  const params = { ...options, radiusKm: 15, fetchImpl: async () => Response.json({ elements: rows }) };
  const pages = await Promise.all([1, 2, 3].map((page) => searchNearbyPlaces({ ...params, page })));
  assert.ok(pages[0].candidates.some((p) => p.geoMeta.distanceM > 12_000));
  assert.deepEqual(pages.map((p) => p.hasMore), [true, true, false]);
  assert.equal(new Set(pages.flatMap((p) => p.candidates.map((c) => c.id))).size, 25);
  const nearest = await searchNearbyPlaces({ ...params, sort: 'distance' });
  assert.ok(nearest.candidates.every((p) => p.geoMeta.distanceM < 3000));
});

test('静态底图代理复用本机密钥，中心与标记转高德坐标，高清图边界按墨卡托反算', async (t) => {
  const { cfg, rpc, dir } = setup(t);
  const anchor = { latitude: 31, longitude: 121 };
  const markers = [{ ...anchor, id: 'a', label: 'A', latitude: 31.001 }];
  const input = { anchor, markers, zoom: 13 };
  const calls: URL[] = [];
  const timeouts: number[] = [];
  t.mock.method(AbortSignal, 'timeout', (ms: number) => {
    timeouts.push(ms);
    return new AbortController().signal;
  });
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push(new URL(String(url)));
    assert.equal(init.redirect, 'error');
    return new Response(Buffer.from(png.split(',')[1], 'base64'), { headers: { 'Content-Type': 'image/png' } });
  });
  const map = () => rpc<OutingNearbyMapResult>('outing_nearby_map', { ...input, amapKey: '面板不能注入密钥' });
  assert.equal((await map()).ok, false);
  cfg.outingNearbyEnabled = true;
  const missing = await map();
  assert.ok(!missing.ok && missing.message.includes('Key'));
  assert.equal(calls.length, 0);
  saveOutingAmapKey(dir, mockKey);
  const result = await map();
  assert.ok(result.ok);
  assert.deepEqual(result.center, anchor);
  assert.equal(result.zoom, 13);
  assert.equal(result.dataUrl, png);
  assert.ok(!JSON.stringify(result).includes(mockKey));
  assert.deepEqual(timeouts, [8000]);
  const [url] = calls;
  assert.equal(url.origin + url.pathname, 'https://restapi.amap.com/v3/staticmap');
  assert.deepEqual(['location', 'size', 'scale', 'zoom', 'key'].map((k) => url.searchParams.get(k)),
    ['121.004364,30.997849', '640*380', '2', '13', mockKey]);
  assert.match(url.searchParams.get('markers')!, /^mid,0x0000FF,中:121.004364,30.997849\|mid,0xFFA500,A:121.00436\d,30.99885\d$/);
  const { minLat, maxLat, minLon, maxLon } = result.bounds;
  assert.ok(minLat < 31 && maxLat > 31 && minLon < 121 && maxLon > 121);
  const plain = await fetchAmapStaticMap({ dataDir: dir, anchor: { latitude: 0, longitude: 0 }, markers: [], width: 512, height: 256, zoom: 10 });
  assert.ok(plain.ok);
  assert.equal(plain.bounds.maxLon, 180 / 512);
  assert.equal(plain.bounds.minLon, -180 / 512);
  const north = Math.atan(Math.sinh(Math.PI / 1024)) * 180 / Math.PI;
  assert.ok(Math.abs(plain.bounds.maxLat - north) < 1e-10 && Math.abs(plain.bounds.minLat + north) < 1e-10);
  const many = await fetchAmapStaticMap({
    dataDir: dir, anchor, markers: Array.from({ length: 12 }, (_, i) => ({
      ...markers[0], id: String(i), latitude: i === 11 ? 31.1 : 31.001,
    })),
  });
  assert.ok(many.ok && many.bounds.maxLat > 31.1);
  assert.equal(calls[2].searchParams.get('markers')!.split('|').length, 10);
});

test('静态图超时、错误正文和密钥回显都安全降级', async (t) => {
  setup(t);
  for (const fetchImpl of [
    async (url: unknown) => { throw new Error('timeout ' + String(url)); },
    async () => Response.json({ status: '0', info: mockKey }),
    async () => new Response(Buffer.concat([Buffer.from(png.split(',')[1], 'base64'), Buffer.from(mockKey)])),
    async () => new Response(mockKey, { status: 403 }),
  ]) {
    const result = await fetchAmapStaticMap({ anchor: weather, markers: [], amapKey: mockKey, fetchImpl });
    assert.ok(!result.ok && result.message);
    assert.ok(!JSON.stringify(result).includes(mockKey));
  }
});

test('密钥仅单独落盘，本机快照可恢复，配置与跨实例资产均不携带密钥', async (t) => {
  const { dir, rpc, world, cfg } = setup(t);
  const settings = (method: string, ...args: unknown[]) => world.webUi().invoke!('settings', method, args);
  const cleared = { configured: false, masked: '' };
  const saved = { configured: true, masked: 'mock…only' };
  assert.deepEqual(getOutingAmapKeyStatus(dir), cleared);
  assert.deepEqual(await settings('outing_nearby_secret_set', { key: '  ' + mockKey + ' ' }), saved);
  assert.deepEqual(await settings('outing_nearby_secret_status'), saved);
  assert.deepEqual(await rpc('outing_nearby_secret_status'), saved);
  const path = join(dir, 'outing', 'nearby-secrets.json');
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), { amapKey: mockKey });
  assert.deepEqual(readOutingNearbySecrets(dir), { amapKey: mockKey });
  const overview = await rpc<OutingOverviewPayload>('outing_overview');
  assert.equal(overview.nearbyAmapConfigured, true);
  assert.equal(overview.nearbyAmapMasked, saved.masked);
  assert.deepEqual(await settings('save', [{ values: { 'worlds.chaomuwen-xishuwen.amapKey': mockKey } }]), { saved: 0 });
  const result = await searchNearbyPlaces({
    ...options, amapKey: mockKey, fetchImpl: async () => Response.json({ status: '1', pois: [amapCafe] }),
  });
  collectNearbyPlace(dir, result.candidates[0]);
  const bundle = exportAssetBundle(dir, ['outing_places', 'room_layout', 'imggen_profiles']);
  assert.equal(bundle.data.outing_places?.custom[0].geoMeta?.providerId, 'amap/B0001');
  const snapshot = createSnapshotBackup(dir);
  for (const value of [bundle, snapshot, result, cfg, overview, await settings('fields'), await rpc('dashboard')]) {
    assert.ok(!JSON.stringify(value).includes(mockKey));
    assert.doesNotMatch(JSON.stringify(value), /nearby-secrets\.json/);
  }
  assert.deepEqual(await rpc('outing_nearby_secret_set', ''), cleared);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), {});
  restoreSnapshotBackup(dir, snapshot.id);
  assert.deepEqual(getOutingAmapKeyStatus(dir), saved);
  assert.equal(saveOutingAmapKey(dir, 'a').masked, '••••');
  assert.deepEqual(saveOutingAmapKey(dir, '  '), cleared);
  assert.deepEqual(readOutingNearbySecrets(dir), {});
});

test('高德优先解析商圈，面板和聊天复用结果，收录保留真实营业时间与来源编号', async (t) => {
  const { cfg, world, rpc, dir } = setup(t);
  cfg.outingNearbyEnabled = true;
  cfg.outingNearbyAnchor = '上海静安';
  await rpc('outing_nearby_secret_set', { key: mockKey });
  const calls: URL[] = [];
  t.mock.method(globalThis, 'fetch', async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    if (url.pathname.endsWith('/geo')) {
      return Response.json({ status: '1', geocodes: [{ formatted_address: '上海市静安区', location: '121.004364,30.997849' }] });
    }
    return Response.json({ status: '1', pois: [
      amapCafe, { ...amapCafe, id: 'B2', name: '无坐标', location: [] },
      { ...amapCafe, id: 'B3', name: '回显咖啡', address: String(input) },
    ] });
  });
  const args = { action: 'nearby', category: 'cozy', query: '咖啡' };
  const result = await rpc<OutingNearbySearchResult>('outing_nearby_search', args);
  assert.equal(result.provider, 'amap');
  assert.equal(result.attribution, '高德地图');
  assert.equal(result.anchor?.label, '上海市静安区');
  assert.ok(Math.abs(result.anchor!.latitude - 31) < 0.000001);
  assert.equal(result.candidates.length, 1);
  const [place] = result.candidates;
  assert.equal(place.geoMeta.distanceM, 111);
  assert.equal(place.geoMeta.city, '上海市');
  assert.equal(place.geoMeta.district, '静安区');
  assert.equal(place.geoMeta.businessHours, amapCafe.biz_ext.open_time);
  const tool = world.tools().find((s) => s.name === 'companion_outing')!;
  const reply = await tool.handler({ ...args, save: true });
  assert.match(reply, /高德地图/);
  assert.match(reply, /晨光咖啡 · 111m · 江宁路12号 · 周一至周五 09:00-18:00/);
  assert.ok(!reply.includes(mockKey));
  assert.deepEqual(calls.map((url) => url.pathname), ['/v3/geocode/geo', '/v3/place/around']);
  assert.ok(calls.every((url) => url.hostname === 'restapi.amap.com' && url.searchParams.get('key') === mockKey));
  assert.equal(calls[0].searchParams.get('address'), '上海静安');
  const params = calls[1].searchParams;
  assert.equal(params.get('location'), '121.004364,30.997849');
  assert.equal(params.get('keywords'), '咖啡');
  assert.match(params.get('types')!, /050500/);
  assert.deepEqual(['radius', 'offset', 'extensions'].map((k) => params.get(k)), ['3000', '20', 'all']);
  assert.deepEqual(readOutingPlacesFile(dir).custom[0].geoMeta, place.geoMeta);
  assert.equal(collectNearbyPlace(dir, { ...place, name: '改名后' }).name, place.name);
  assert.equal(readOutingPlacesFile(dir).custom.length, 1);
});

test('天气坐标转 GCJ-02 后周边搜，候选回到 WGS-84 正北约 111 米，缺失营业信息保持空白', async (t) => {
  setup(t);
  const calls: URL[] = [];
  const fetchImpl: typeof fetch = async (input) => {
    calls.push(new URL(String(input)));
    return Response.json({ status: '1', pois: [{ ...amapCafe, biz_ext: [] }] });
  };
  const params = { ...options, fetchImpl, amapKey: mockKey };
  const result = await searchNearbyPlaces(params);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].pathname, '/v3/place/around');
  assert.equal(calls[0].searchParams.get('location'), '121.004364,30.997849');
  assert.deepEqual(result.anchor, { latitude: 31, longitude: 121, label: '上海' });
  const { geoMeta } = result.candidates[0];
  assert.ok(Math.abs(geoMeta.longitude - 121) < 0.000001);
  assert.ok(Math.abs(geoMeta.latitude - 31.001) < 0.000001);
  assert.equal(geoMeta.distanceM, 111);
  assert.equal(geoMeta.businessHours, undefined);
  const cached = await searchNearbyPlaces(params);
  assert.ok(cached.cached);
  assert.equal(cached.provider, 'amap');
  assert.equal((await searchNearbyPlaces({ ...options, fetchImpl: fetchPlaces })).provider, 'overpass');
});

test('高德地理编码失败回退，周边限流或含密钥的异常降级 Overpass，免费通道和回执均不夹带密钥', async (t) => {
  setup(t);
  const free: string[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.hostname === 'restapi.amap.com') {
      if (url.pathname.endsWith('/geo')) throw new Error(String(input));
      return Response.json({ status: '0', info: mockKey, infocode: '10003' });
    }
    free.push(String(input) + String(init?.body));
    if (url.hostname.includes('nominatim')) return Response.json([{ lat: '31', lon: '121', name: '静安' }]);
    if (url.hostname.includes('open-meteo')) return Response.json({ results: [{ ...weather, name: '静安' }] });
    return fetchPlaces();
  };
  const result = await searchNearbyPlaces({ ...options, area: '静安', amapKey: mockKey, fetchImpl });
  assert.equal(result.provider, 'overpass');
  assert.equal(result.anchor?.label, '静安');
  assert.equal(free.length, 2);
  assert.ok(!JSON.stringify([free, result]).includes(mockKey));
  const failed = await searchNearbyPlaces({
    ...options, category: 'nature', amapKey: mockKey,
    fetchImpl: async (input) => { throw new Error(String(input)); },
  });
  assert.equal(failed.ok, false);
  assert.match(failed.message, /高德地图 Web 服务 Key/);
  assert.ok(!JSON.stringify(failed).includes(mockKey));
});

test('Overpass 主站超时切第二镜像，支持环境变量顺序，成功即停止并保留 OSM 营业时间', async (t) => {
  setup(t);
  const urls: string[] = [];
  const fetchImpl: typeof fetch = async (input) => {
    urls.push(String(input));
    if (urls.length === 1) throw new DOMException('timeout', 'TimeoutError');
    return Response.json({ elements: [{ ...cafe, tags: { ...cafe.tags, opening_hours: 'Mo-Fr 09:00-17:00' } }] });
  };
  const result = await searchNearbyPlaces({ ...options, fetchImpl });
  assert.deepEqual(urls, ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']);
  assert.equal(result.provider, 'overpass');
  assert.equal(result.candidates[0].geoMeta.businessHours, 'Mo-Fr 09:00-17:00');
  assert.deepEqual(result.candidates[0].hours, { open: '09:00', close: '17:00' });
  urls.length = 0;
  process.env.CORTICO_OVERPASS_URLS = 'https://one.invalid, https://two.invalid https://three.invalid';
  await searchNearbyPlaces({ ...options, category: 'cozy', fetchImpl });
  assert.deepEqual(urls, ['https://one.invalid', 'https://two.invalid']);
});

test('高德和 Overpass 分别使用 9 秒和 12 秒超时，异常镜像依次跳过，成功空集停止轮询', async (t) => {
  setup(t);
  const timeouts: number[] = [];
  t.mock.method(AbortSignal, 'timeout', (ms: number) => {
    timeouts.push(ms);
    return new AbortController().signal;
  });
  const calls: string[] = [];
  const fetchImpl: typeof fetch = async (input) => {
    const url = new URL(String(input));
    calls.push(url.hostname);
    if (url.hostname === 'restapi.amap.com') return new Response(null, { status: 429 });
    if (url.hostname === 'overpass-api.de') return Response.json({ elements: [], remark: 'timeout' });
    if (url.hostname === 'overpass.kumi.systems') return new Response('invalid');
    return Response.json({ elements: [] });
  };
  const result = await searchNearbyPlaces({ ...options, fetchImpl, amapKey: mockKey });
  assert.deepEqual(timeouts, [9000, 12000, 12000, 12000]);
  assert.deepEqual(calls, ['restapi.amap.com', 'overpass-api.de', 'overpass.kumi.systems', 'maps.mail.ru']);
  assert.equal(result.provider, 'overpass');
  assert.equal(result.ok, false);
  assert.match(result.message, /没找到/);
  assert.doesNotMatch(result.message, /高德地图 Web 服务 Key/);
});

test('三个镜像全部超时后按中文关键词检索 Nominatim Viewbox，圆形范围过滤、排序去重并复用 OSM 编号', async (t) => {
  const { dir } = setup(t);
  const calls: URL[] = [];
  const hit = {
    osm_type: 'node', osm_id: 12, name: '街角书店', type: 'books', lat: '31.002', lon: '121',
    display_name: '街角书店, 南京路, 上海市', address: { city: '上海市', city_district: '静安区' },
    extratags: { opening_hours: '09:00-19:00' },
  };
  const fetchImpl: typeof fetch = async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    if (!url.hostname.includes('nominatim')) throw new DOMException('timeout', 'TimeoutError');
    return Response.json([
      { ...hit, osm_id: 13, lat: '31.006' }, hit, { ...hit, osm_id: 14, name: '远处书店', lon: '121.03', lat: '31.025' },
      { ...hit, osm_id: 15, name: '小书房', lat: '31.001' }, { ...hit, name: '别名', lat: '31.004' },
    ]);
  };
  const result = await searchNearbyPlaces({ ...options, category: 'culture', fetchImpl });
  assert.deepEqual(calls.map((u) => u.hostname), [
    'overpass-api.de', 'overpass.kumi.systems', 'maps.mail.ru', 'nominatim.openstreetmap.org',
  ]);
  const params = calls[3].searchParams;
  assert.equal(params.get('q'), '书店');
  assert.equal(params.get('bounded'), '1');
  const [left, top, right, bottom] = params.get('viewbox')!.split(',').map(Number);
  assert.ok(Math.abs(left - 120.9685) < 0.0001 && Math.abs(right - 121.0315) < 0.0001);
  assert.ok(Math.abs(top - 31.027) < 0.0001 && Math.abs(bottom - 30.973) < 0.0001);
  assert.equal(result.provider, 'nominatim');
  assert.equal(result.attribution, '© OpenStreetMap 贡献者');
  assert.deepEqual(result.candidates.map((p) => p.name), ['小书房', '街角书店']);
  const place = result.candidates[1];
  assert.equal(place.geoMeta.distanceM, 222);
  assert.equal(place.geoMeta.district, '静安区');
  assert.equal(place.geoMeta.businessHours, '09:00-19:00');
  assert.equal(place.geoMeta.providerId, 'node/12');
  collectNearbyPlace(dir, { ...place, geoMeta: { ...place.geoMeta, providerId: undefined } });
  assert.equal(collectNearbyPlace(dir, { ...place, name: '新名字' }).name, '街角书店');
  await searchNearbyPlaces({ ...options, query: '街角书店', fetchImpl });
  assert.equal(calls.at(-1)?.searchParams.get('q'), '街角书店');
});

test('实景按细类分别生成角落和带分类的拾物', async (t) => {
  setup(t);
  const rows = ['amenity=cafe', 'shop=bakery', 'shop=books', 'amenity=library', 'tourism=museum',
    'leisure=park', 'leisure=garden', 'amenity=marketplace', 'amenity=restaurant', 'amenity=cinema',
    'leisure=amusement_arcade'].map((pair, i) => {
    const [tag, name] = pair.split('=');
    return { ...cafe, id: i + 1, tags: { [tag]: name, name } };
  });
  const { candidates } = await searchNearbyPlaces({ ...options, fetchImpl: async () => Response.json({ elements: rows }) });
  assert.equal(new Set(candidates.map((p) => p.spots.join())).size, rows.length);
  assert.equal(new Set(candidates.map((p) => p.keepsakes[0].name)).size, rows.length);
  assert.ok(candidates.every((p) => p.keepsakes.length >= 1 && p.keepsakes.length <= 2 && p.keepsakes.every((k) => k.category)));
});

test('拾物贴纸可先画再摆、摆后重画、随画落位与清除，架上、回忆和房间快照同步', async (t) => {
  const { rpc, dir } = setup(t);
  await rpc('outing_go', { place: '早市' });
  for (const keepsake of ['蓝边小瓷碗', '桂花米糕', '糖纸']) await rpc('outing_wander', { keepsake });
  await rpc('outing_home');
  const [first, second, third] = readOutingKeepsakes(dir);
  const object = (id: string) => listRoomSpaces(readRoomState(dir)).flatMap((r) => r.objects)
    .find((o) => o.action.type === 'souvenir' && o.action.keepsakeId === id)!;
  const save = (keepsakeId: string, payload: object) =>
    rpc<{ stickerAsset: string }>('outing_keepsake_set_sticker', { keepsakeId, ...payload });
  const placement = placeKeepsakeInRoom(dir, first.id, { x: 35, y: 42 });
  const { stickerAsset } = await save(first.id, { dataUrl: png });
  assert.deepEqual(object(first.id).image, { kind: 'room_asset', ref: stickerAsset });
  const next = saveRoomAsset(dir, png, 'second').filename;
  await save(first.id, { asset: next });
  assert.equal(object(first.id).image?.ref, next);
  assert.equal(object(first.id).id, placement.objectId);
  assert.equal(object(first.id).x, 35);
  assert.equal(object(first.id).y, 42);
  assert.equal(getKeepsakeMemoryDetail(dir, first.id).stickerDataUrl, png);
  const overview = await rpc<OutingOverviewPayload>('outing_overview');
  assert.equal(overview.keepsakes[0].stickerAsset, next);
  assert.equal(overview.keepsakes[0].stickerDataUrl, png);
  assert.equal(overview.keepsakes[1].stickerDataUrl, undefined);
  assert.equal((await rpc<RoomSnapshot>('room_snapshot')).links.customAssetDataUrls[next], png);
  await save(second.id, { asset: stickerAsset });
  placeKeepsakeInRoom(dir, second.id);
  assert.deepEqual(object(second.id).image, { kind: 'room_asset', ref: stickerAsset });
  await save(third.id, { asset: next, placeInRoom: true });
  assert.equal(object(third.id).image?.ref, next);
  await assert.rejects(save(first.id, { asset: '../state.json' }), /找不到/);
  await save(first.id, { asset: '' });
  assert.equal(object(first.id).image, undefined);
  assert.equal(getKeepsakeMemoryDetail(dir, first.id).stickerDataUrl, undefined);
  assert.equal(readOutingKeepsakes(dir)[0].stickerAsset, undefined);
});

test('高德详情补照仅认高德地点，并发共享、去重限八张，密钥与错误不回传', async (t) => {
  const { dir, cfg, world, rpc } = setup(t);
  const key = 'private-amap-test-key';
  saveOutingAmapKey(dir, key);
  const photos = Array.from({ length: 10 }, (_, i) => ({ url: 'https://store.is.autonavi.com/' + i + '.jpg' }));
  const calls: URL[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(new URL(url));
    if (url.includes('failure')) throw new Error(url);
    return Response.json({ status: '1', pois: [{ photos: [
      { url: 'file:///a' }, { url: photos[0].url + key }, { url: photos[9].url, title: key }, photos[0], ...photos,
    ] }] });
  });
  const load = () => rpc('outing_nearby_poi_photos', { providerId: 'amap/B001', amapKey: '忽略' });
  assert.deepEqual(await load(), { ok: false, photos: [] });
  cfg.outingNearbyEnabled = true;
  assert.ok(world.webUi().panels.some((p) => p.getMethods?.includes('outing_nearby_poi_photos')));
  assert.deepEqual(await fetchAmapPoiPhotos({ dataDir: dir }, 'osm/B001'), { ok: false, photos: [] });
  const results = await Promise.all([load(), load()]);
  assert.deepEqual(results[0], { ok: true, photos: photos.slice(0, 8) });
  assert.deepEqual(results[1], await load());
  assert.equal(calls.length, 1);
  assert.equal(calls[0].pathname, '/v3/place/detail');
  assert.deepEqual(Object.fromEntries(calls[0].searchParams), { id: 'B001', extensions: 'all', key });
  assert.deepEqual(await fetchAmapPoiPhotos({ dataDir: dir }, 'amap/failure'), { ok: false, photos: [] });
});
