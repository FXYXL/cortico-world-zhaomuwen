import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { exportAssetBundle, importAssetBundle } from '../src/backup.ts';
import { companionDefaults } from '../src/config.ts';
import { COMPANION_WORLD } from '../src/definition.ts';
import { buildRoomNowPreview, buildRoomSnapshot } from '../src/room/service.ts';
import {
  createRoomSpace, defaultIsoSpotsForLayout, defaultRoomObjects, defaultRoomSpots, defaultSpaceObjects, defaultSpaceSpots, listRoomSpaces, normalizeRoomState,
  readRoomState, sanitizeIsoConfig, updateRoomSpace,
} from '../src/room/store.ts';
import type { RoomInteractionResult, RoomIsoConfig, RoomSnapshot } from '../src/room/types.ts';
import { CompanionWorld } from '../src/world.ts';

function temp(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'cw-iso-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  return dir;
}

const isoConfig: RoomIsoConfig = {
  wallStyle: 'stripe', floorStyle: 'herringbone', rugStyle: 'star', windowStyle: 'arch',
  hiddenFurniture: ['plant', 'lamp'], seasonalDecor: 'festive', ambientMotion: false, parallax: true,
};

test('夜间与黄昏主顶灯自动照明、日程就寝与强制模式同步到橱窗', t => {
  const dataDir = temp(t);
  const input = { dataDir, tz: 'Asia/Shanghai', sleeping: false, activity: '喝茶', location: '家',
    journal: [], weather: null, openTodosCount: 0, openPromisesCount: 0, now: new Date('2026-04-05T22:00:00+08:00') };
  assert.equal(readRoomState(dataDir).ceilingLightMode, 'auto');
  for (const [hour, lit] of [[12, false], [17, true], [20, true], [23, true]] as const) {
    const ctx = { ...input, now: new Date('2026-04-05T' + hour + ':00:00+08:00') };
    assert.equal(buildRoomSnapshot(ctx).env.ceilingLightOn, lit);
    assert.equal(buildRoomNowPreview(ctx).ceilingLightOn, lit);
  }
  assert.equal(buildRoomNowPreview({ ...input, sleeping: true }).ceilingLightOn, false);
  assert.equal(buildRoomNowPreview({ ...input, activity: '就寝' }).ceilingLightOn, false);
  assert.equal(buildRoomNowPreview({ ...input, activity: '穿睡衣看剧' }).ceilingLightOn, true);
  assert.equal(buildRoomNowPreview({ ...input, currentSegment: { activity: '休息', category: 'sleep',
    location: '卧室', start: '22:00', end: '24:00' } }).ceilingLightOn, false);
  const room = createRoomSpace(dataDir, { name: '阅读', layoutPreset: 'diorama_living', ceilingLightMode: 'off' }).room;
  assert.equal(buildRoomSnapshot({ ...input, viewingRoomId: room.id }).env.ceilingLightOn, false);
  updateRoomSpace(dataDir, 'main', { ceilingLightMode: 'on' });
  assert.equal(buildRoomNowPreview({ ...input, sleeping: true }).ceilingLightOn, true);
  updateRoomSpace(dataDir, 'main', { ceilingLightMode: 'off' });
  assert.equal(buildRoomNowPreview(input).ceilingLightOn, false);
});

test('书房只含沙发、原木书桌、茶角和窗边，删除内置点位后回读不再补回', t => {
  const dir = temp(t);
  const study = createRoomSpace(dir, { name: '书房', layoutPreset: 'diorama_living' }).room;
  assert.deepEqual(study.spots.map(s => s.id), ['desk', 'sofa', 'window', 'tea', 'away']);
  assert.ok(!study.spots.some(s => s.label.includes('软床')));
  for (const room of [study, listRoomSpaces(readRoomState(dir))[0]]) {
    for (const spot of room.spots.filter(s => !s.isAway)) {
      updateRoomSpace(dir, room.id, { spots: room.spots.filter(s => s.id !== spot.id) });
      assert.ok(!listRoomSpaces(readRoomState(dir)).find(r => r.id === room.id)!.spots.some(s => s.id === spot.id));
    }
    const restored = updateRoomSpace(dir, room.id, { resetIsoSpots: true }).room;
    assert.deepEqual(restored.spots, room.spots);
  }
});

test('小方盒配置仅接受已知枚举、布尔值和去重的家具，旧户型与自定义底图照常回读', () => {
  for (const invalid of [null, 0, [], 'wood', { wallStyle: 'fake', floorStyle: 3, ambientMotion: 'true', parallax: 1 }]) {
    assert.equal(sanitizeIsoConfig(invalid), undefined);
  }
  assert.deepEqual(sanitizeIsoConfig({ ...isoConfig, hiddenFurniture: ['plant', 0, 'no', 'lamp', 'plant'], extra: 123 }), isoConfig);
  assert.deepEqual(sanitizeIsoConfig({ hiddenFurniture: [] }), { hiddenFurniture: [] });
  for (const mainLayoutPreset of ['bedroom', 'living', 'blank', 'other']) {
    const background = { mode: 'custom', dayAsset: 'day.png', nightAsset: 'night.png' };
    const state = normalizeRoomState({ mainLayoutPreset, background });
    assert.equal(state.mainLayoutPreset, mainLayoutPreset === 'other' ? 'bedroom' : mainLayoutPreset);
    assert.equal(state.mainIsoConfig, undefined);
    assert.deepEqual(state.background, background);
    assert.deepEqual(state.spots, defaultRoomSpots());
  }
  assert.deepEqual(normalizeRoomState({ mainLayoutPreset: 'iso_living' }).spots, defaultIsoSpotsForLayout('iso_living'));
});

test('主房和自建房保存、点位对齐、迷你橱窗与跨实例资产包都保留独立的小方盒配置', t => {
  const dir = temp(t);
  const main = updateRoomSpace(dir, 'main', { layoutPreset: 'iso_bedroom', isoConfig }).room;
  const extra = createRoomSpace(dir, {
    name: '林间书房', layoutPreset: 'iso_living', isoConfig: { ...isoConfig, hiddenFurniture: [], parallax: false },
  }).room;
  for (const room of [main, extra]) {
    const expected = defaultIsoSpotsForLayout(room.layoutPreset as 'iso_living' | 'iso_bedroom');
    assert.deepEqual(room.spots, expected);
    const custom = { ...expected[0], builtin: undefined, id: 'music', label: '唱片角', x: 32, y: 66, keywords: ['唱片'] };
    const edit = { ...expected[0], x: 8, y: 10, scale: 1.7, keywords: ['写信'], label: '手账桌' };
    const moved = updateRoomSpace(dir, room.id, { spots: [edit, ...expected.slice(1), custom] }).room;
    assert.equal(moved.spots[0].x, 8);
    const reset = updateRoomSpace(dir, room.id, { resetIsoSpots: true }).room;
    assert.deepEqual(reset.spots[0], { ...expected[0], label: '手账桌', keywords: ['写信'] });
    assert.deepEqual(reset.spots.at(-1), moved.spots.at(-1));
    assert.equal(reset.spots.find(s => s.id === 'away')?.isAway, true);
  }
  const state = readRoomState(dir);
  assert.deepEqual(state.mainIsoConfig, isoConfig);
  assert.deepEqual(state.extraRooms?.[0].isoConfig, extra.isoConfig);
  const preview = buildRoomNowPreview({
    dataDir: dir, tz: 'Asia/Shanghai', sleeping: true, journal: [], weather: null, openTodosCount: 0, openPromisesCount: 0,
  });
  assert.equal(preview.layoutPreset, 'iso_bedroom');
  assert.deepEqual(preview.isoConfig, isoConfig);
  const bundle = JSON.parse(JSON.stringify(exportAssetBundle(dir, ['room_layout'])));
  for (const mode of ['merge', 'overwrite'] as const) {
    const target = temp(t);
    importAssetBundle(target, bundle, mode);
    assert.deepEqual(listRoomSpaces(readRoomState(target)), listRoomSpaces(state));
  }
  const occupied = temp(t);
  updateRoomSpace(occupied, 'main', { layoutPreset: 'blank' });
  importAssetBundle(occupied, bundle, 'merge');
  assert.equal(readRoomState(occupied).mainLayoutPreset, 'blank');
});

test('切换户型时保留手调坐标和自定义角落，切回平视户型时不把外出点变成室内点', t => {
  const dir = temp(t);
  const original = createRoomSpace(dir, { name: '阅读角', layoutPreset: 'living' }).room;
  const edited = original.spots.map(s => s.id === 'desk' ? { ...s, x: 31, y: 69 } : s);
  const changed = updateRoomSpace(dir, original.id, { layoutPreset: 'iso_living', spots: edited }).room;
  const sofa = changed.spots.find(s => s.id === 'sofa')!;
  assert.equal(sofa.x, defaultIsoSpotsForLayout('iso_living').find(s => s.id === 'sofa')?.x);
  assert.equal(changed.spots.find(s => s.id === 'desk')?.x, 31);
  const flat = updateRoomSpace(dir, original.id, { layoutPreset: 'living', resetIsoSpots: true }).room;
  assert.ok(!flat.spots.some(s => s.id === 'away'));
  assert.equal(flat.spots.find(s => s.id === 'desk')?.x, 31);
  assert.equal(flat.spots.find(s => s.id === 'sofa')?.x, original.spots.find(s => s.id === 'sofa')?.x);
});

test('轻互动六种动作通过真实面板入口推送，手动落位与姿势即时生效', async t => {
  const dir = temp(t);
  assert.equal(COMPANION_WORLD.describe?.events?.find(event => event.type === 'companion.room.interact')?.trigger, 'flush');
  const cfg = { ...companionDefaults(), builtinRoomEnabled: true, builtinImggenEnabled: true };
  const world = new CompanionWorld({ dataDir: dir, cfg, timezone: 'Asia/Shanghai' } as never);
  const events: Array<{ type: string; text: string; trigger: string }> = [];
  Object.assign(world, { host: {
    pushEvent(event: { type: string; text: string }, options: { trigger: string }) {
      events.push({ ...event, trigger: options.trigger });
      return { cursor: events.length, contextDelivery: 'deliver' };
    },
  } });
  t.after(() => world.stop());
  const invoke = world.webUi().invoke!;
  const created = await invoke('life', 'room_space_create', [{
    name: '星星书房', layoutPreset: 'iso_living', isoConfig: { floorStyle: 'tile' },
  }]) as RoomSnapshot;
  const roomId = created.viewingRoomId;
  assert.equal(created.viewingRoom.isoConfig?.floorStyle, 'tile');
  const updated = await invoke('life', 'room_space_update', [roomId, { isoConfig, resetIsoSpots: true }]) as RoomSnapshot;
  assert.deepEqual(updated.viewingRoom.isoConfig, isoConfig);
  const interact = async (action: string, input = {}) =>
    await invoke('life', 'room_character_interact', [{ roomId, action, ...input }]) as RoomInteractionResult;
  const first = await interact('beckon');
  assert.equal(first.snapshot.presence.spot, created.viewingRoom.spots.find(s => !s.isAway)?.id);
  assert.equal(first.snapshot.occupiedRoomId, roomId);
  const moved = await interact('beckon', { spot: 'sofa' });
  assert.equal(moved.snapshot.state.character.manualSpot, 'sofa');
  const posed = await interact('pose', { pose: 'wave' });
  assert.equal(posed.snapshot.state.character.manualPose, 'wave');
  assert.equal(posed.snapshot.presence.pose, 'wave');
  assert.equal(posed.snapshot.presence.spot, 'sofa');
  for (const [action, pattern] of [['pet', /头/], ['tea', /热茶/], ['photo', /星星书房.*companion_draw/], ['custom', /我在这里/]] as const) {
    const result = await interact(action, { text: '我在这里' });
    assert.ok(result.ok && result.delivered && result.message);
    assert.deepEqual(result.snapshot.state.character, posed.snapshot.state.character);
    assert.match(events.at(-1)!.text, pattern);
  }
  cfg.builtinImggenEnabled = false;
  await interact('photo');
  assert.doesNotMatch(events.at(-1)!.text, /companion_draw/);
  await assert.rejects(interact('custom', { text: '  ' }));
  await assert.rejects(interact('beckon', { spot: 'away' }));
  await assert.rejects(interact('pose', { pose: 'missing' }));
  await assert.rejects(interact('unknown'));
  assert.equal(events.length, 8);
  assert.ok(events.every(e => e.type === 'companion.room.interact' && e.trigger === 'flush' && e.text.includes('我')));
});

test('小方盒和场景入口服务端渲染材质、相框矩阵、节气、家具、窗景与自定义底图', async t => {
  const server = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => server.close());
  const { RoomIsoSceneSvg } = await server.ssrLoadModule('/src/webui/features/room/RoomIsoSceneSvg.tsx');
  const { RoomSceneSvg } = await server.ssrLoadModule('/src/webui/features/room/RoomSceneSvg.tsx');
  const render = (props: object, direct = false) => renderToStaticMarkup(createElement(direct ? RoomIsoSceneSvg : RoomSceneSvg, {
    layoutPreset: 'iso_bedroom', theme: 'cream', phase: 'night', weatherKind: 'snow', lampOn: true, ...props,
  }));
  for (const props of [{ layoutPreset: 'bedroom' }, { layoutPreset: 'iso_bedroom' }, { customBgDataUrl: 'data:image/png;base64,YQ==' }]) {
    assert.match(render({ ...props, ceilingLightOn: true }), /cw-room-ceiling-glow/);
    assert.doesNotMatch(render({ ...props, ceilingLightOn: false }), /cw-room-ceiling-glow/);
  }
  const bedroom = render({ frameDataUrl: 'data:image/png;base64,YQ==' }, true);
  for (const key of ['bed', 'desk', 'sofa', 'bookshelf', 'plant', 'lamp']) assert.ok(bedroom.includes('data-furniture="' + key + '"'));
  assert.match(bedroom, /data-iso-frame="" transform="translate\([^)]+\) matrix\(0\.866[^)]+ -\.5 0 1 0 0\)"/);
  assert.match(bedroom, /href="data:image\/png;base64,YQ=="/);
  assert.match(bedroom, /cw-room-snow/);
  assert.match(bedroom, /cw-room-twinkle/);
  assert.match(bedroom, /data-season="(winter|festive|spring|summer|autumn)"/);
  const living = render({ layoutPreset: 'iso_living', isoConfig: { ...isoConfig, hiddenFurniture: undefined }, compact: true });
  assert.doesNotMatch(living, /data-furniture="bed"|cw-room-snow|cw-room-twinkle/);
  for (const key of ['wall="stripe"', 'floor="herringbone"', 'rug="star"', 'window="arch"', 'season="festive"']) {
    assert.ok(living.includes('data-' + key));
  }
  assert.match(render({ layoutPreset: 'iso_living', isoConfig: { hiddenFurniture: [] } }), /data-furniture="bed"/);
  const hidden = render({ isoConfig: { ...isoConfig, seasonalDecor: 'none', rugStyle: 'none' } });
  assert.doesNotMatch(hidden, /data-furniture="(plant|lamp)"|data-season|data-rug/);
  for (const [seasonalDecor, floorStyle, wallStyle, windowStyle] of [
    ['winter', 'plank', 'stripe', 'arch'], ['spring', 'tile', 'solid', 'bay'],
    ['summer', 'stone', 'wood', 'grid'], ['autumn', 'herringbone', 'wainscot', 'grid'],
  ]) {
    const svg = render({ weatherKind: 'rain', phase: 'day', theme: 'sea', isoConfig: { seasonalDecor, floorStyle, wallStyle, windowStyle } });
    assert.match(svg, /cw-room-rain/);
    assert.ok(svg.includes('data-season="' + seasonalDecor + '"'));
    assert.ok(svg.includes('data-floor="' + floorStyle + '"'));
    assert.ok(svg.includes('data-wall="' + wallStyle + '"'));
    assert.ok(svg.includes('data-window="' + windowStyle + '"'));
  }
  const custom = { customBgDataUrl: 'data:image/png;base64,YQ==', weatherKind: 'rain' };
  assert.match(render(custom), /cw-room-rain/);
  assert.doesNotMatch(render({ ...custom, isoConfig }), /cw-room-rain|data-furniture/);
  assert.doesNotMatch(render({ layoutPreset: 'bedroom' }), /data-furniture/);
});

test('已保存的三维主副房自动迁移旧热点与站位，切换时补齐六个入口并保留手调坐标', t => {
  const dir = temp(t);
  const objects = defaultRoomObjects().map(o => o.builtinKey === 'frame' ? { ...o, x: 23.146, y: 37.883 } : o);
  const spots = defaultRoomSpots().map(s => s.id === 'sofa' ? { ...s, x: 32.794, y: 70.361 } : s);
  const state = normalizeRoomState({
    mainLayoutPreset: 'diorama_living', spots, objects,
    extraRooms: [{ id: 'bedroom', name: '卧室', layoutPreset: 'diorama_bedroom',
      objects: defaultSpaceObjects('iso_bedroom'), spots: defaultSpaceSpots('iso_living') }],
  });
  for (const room of listRoomSpaces(state)) {
    const coords = ({ x, y }: { x: number; y: number }) => [x, y];
    assert.deepEqual(room.objects.map(coords), defaultSpaceObjects(room.layoutPreset).map(coords));
    assert.deepEqual(room.spots.map(coords), defaultSpaceSpots(room.layoutPreset).map(coords));
  }
  const original = createRoomSpace(dir, { name: '小屋', layoutPreset: 'living' }).room;
  const edited = original.objects.map(o => o.builtinKey === 'frame' ? { ...o, x: o.x + .1, label: '我的相框' } : o);
  const changed = updateRoomSpace(dir, original.id, { layoutPreset: 'diorama_living', objects: edited }).room;
  assert.equal(changed.objects.length, 6);
  assert.deepEqual(changed.objects.find(o => o.builtinKey === 'frame'), edited.find(o => o.builtinKey === 'frame'));
  assert.deepEqual(readRoomState(dir).extraRooms?.[0], changed);
});
