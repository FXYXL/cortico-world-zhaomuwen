import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Box3, InstancedMesh, Matrix4, OrthographicCamera, Raycaster, Texture, Vector3, type Mesh, type Object3D } from 'three';
import { createServer } from 'vite';
import { createSnapshotBackup, exportAssetBundle, importAssetBundle, restoreSnapshotBackup } from '../src/backup.ts';
import { COMPANION_CONFIG_GROUP, companionDefaults } from '../src/config.ts';
import { defaultSize, itemKinds, parseBlueprint } from '../src/room/blueprint.ts';
import { resolveSeasonalDecor, anchorPercent, cameraFrame, cameraPreset, dioramaHomeView, homeView, isDiorama, isIso, roomComposition, sceneAnchors } from '../src/room/diorama.ts';
import { deleteRoomSpace, setMainRoomSpace, updateRoomState, createRoomSpace, listRoomSpaces, readRoomState, sanitizeIsoConfig, updateRoomSpace } from '../src/room/store.ts';
import { roomModels, type RoomObject, type Room3dBlueprint, type RoomSnapshot } from '../src/room/types.ts';
import type { DashboardData } from '../src/webui/api/types.ts';
import { CompanionWorld } from '../src/world.ts';

function temp(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'cw-room-3d-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  return dir;
}

const blueprint: Room3dBlueprint = {
  name: '晴日', roomSize: defaultSize, basePreset: 'living',
  palette: { accent: '#a45', skyTop: '#BBDDEE' },
  items: [{ id: 'one', kind: 'chair', pos: [1, 0, 2], rotY: -45, color: '#aaffaa', secondaryColor: '#efe',
    label: '沙发椅', size: [1, 1, 1], roughness: .6, metalness: 0, emissive: '#ccc', emissiveIntensity: .2 }],
};

const collectible: RoomObject = {
  id: 'dining:berry', label: '草莓', x: 53, y: 71, zIndex: 25, scale: .8, visible: true,
  image: { kind: 'builtin', ref: 'tea_cake' }, action: { type: 'send_cue', text: '一起吃蛋糕' },
};

test('主副房交换保留门牌顺序、点位、摆件、相框、手动停留和主房保护', async t => {
  const root = temp(t);
  const dir = join(root, 'private-companion');
  const main = readRoomState(dir);
  updateRoomSpace(dir, 'main', {
    name: '原主卧', theme: 'starlight', lampMode: 'off', background: { mode: 'custom', dayAsset: 'a.png', nightAsset: 'b.png' },
    frameGalleryId: 'photo', frameMode: 'pinned', keywords: ['睡觉'], isoConfig: { floorStyle: 'tile' },
    objects: [...main.objects, collectible], spots: [...main.spots, { ...main.spots[0], id: 'mine', builtin: false, x: 32 }],
  });
  const { room } = createRoomSpace(dir, { name: '小客厅', layoutPreset: 'diorama_living', theme: 'sea' });
  updateRoomSpace(dir, room.id, {
    keywords: ['读书'], frameMode: 'daily_shuffle', lampMode: 'on', isoConfig: { customBlueprint: blueprint },
    objects: [...room.objects, { ...collectible, id: 'my-star', model3d: 'star_lamp_3d', placement3d: { mode: 'standee', pos: [1, 0, 1] } }],
  });
  const blank = createRoomSpace(dir, { name: '画室', layoutPreset: 'blank' }).room;
  const before = updateRoomState(dir, state => ({ ...state, character: { ...state.character, manualSpot: 'mine' } }));
  const [old, target, other] = listRoomSpaces(before);
  const state = setMainRoomSpace(dir, room.id);
  assert.deepEqual(state, readRoomState(dir));
  const [promoted, demoted, last] = listRoomSpaces(state);
  assert.deepEqual(promoted, { ...target, id: 'main', builtin: true });
  const { builtin, ...fields } = old;
  assert.ok(builtin);
  assert.deepEqual(demoted, { ...fields, id: room.id });
  assert.deepEqual(last, other);
  assert.equal(state.character.manualRoomId, room.id);
  assert.equal(state.character.manualSpot, 'mine');
  assert.throws(() => deleteRoomSpace(dir, 'main'));
  for (const id of ['main', '', 'unknown']) assert.throws(() => setMainRoomSpace(dir, id));
  assert.deepEqual(readRoomState(dir), state);
  const restored = setMainRoomSpace(dir, room.id);
  assert.deepEqual(listRoomSpaces(restored), [old, target, other]);
  assert.equal(restored.character.manualRoomId, undefined);
  updateRoomState(dir, state => ({ ...state, character: { ...state.character, manualSpot: 'away' } }));
  const world = new CompanionWorld({ dataDir: root, cfg: { ...companionDefaults(), builtinRoomEnabled: true }, timezone: 'Asia/Shanghai' } as never);
  t.after(() => world.stop());
  const snap = await world.webUi().invoke!('life', 'room_set_main_space', [blank.id]) as RoomSnapshot;
  assert.equal(snap.viewingRoomId, 'main');
  assert.equal(snap.viewingRoom.name, blank.name);
  assert.deepEqual(snap.viewingRoom.objects, blank.objects);
  assert.deepEqual(snap.viewingRoom.spots.filter(p => p.id !== 'away'), blank.spots);
  assert.ok(snap.viewingRoom.spots.some(p => p.id === 'away' && p.isAway && p.builtin));
  assert.equal(snap.state.character.manualSpot, 'away');
  assert.equal(snap.state.character.manualRoomId, undefined);
});

test('空间贴面、立牌、柜架和抽屉在主副房均持久化，丢弃不合法的模型和坐标', t => {
  const dir = temp(t);
  const extra = createRoomSpace(dir, { name: '第二间', layoutPreset: 'diorama_bedroom' }).room;
  const placements: RoomObject['placement3d'][] = [
    { mode: 'surface', pos: [-4.18, 1, .11], normal: [1, 0, 0], rotY: -33, scale: .7 },
    { mode: 'standee', pos: [.3, 0, 1.2], normal: [0, 1, 0], scale: 2, rotY: 80 },
    { mode: 'cabinet', pos: [0, 0, 0], shelfIndex: 2, storedInCabinet: false },
    { mode: 'cabinet', pos: [0, 0, 0], storedInCabinet: true },
  ];
  const objects: RoomObject[] = [
    collectible, ...placements.map((placement3d, i) => ({ ...collectible, id: 'obj-' + i, placement3d })),
    ...roomModels.map(model3d => ({ ...collectible, id: model3d, model3d, placement3d: placements[1] })),
  ];
  for (const id of ['main', extra.id]) {
    updateRoomSpace(dir, id, { objects, isoConfig: { hiddenFurniture: ['cabinet'] } });
    const saved = listRoomSpaces(readRoomState(dir)).find(r => r.id === id)!;
    assert.deepEqual(saved.objects.filter(o => !o.builtinKey), objects.map(o => ({ ...o, badge: 'none' })));
    assert.deepEqual(saved.isoConfig?.hiddenFurniture, ['cabinet']);
  }
  const bad = [{ mode: 'illegal' }, { pos: [1, 2] }, { pos: [1, 2, 3, 4] }, { pos: [NaN, 0, 0] },
    { pos: ['1', 0, 0] }, { pos: [0, 199, 0] }, { normal: [0, 0, 0] }, { normal: [0, 1, Infinity] }];
  for (const patch of bad) {
    const wrong = { ...collectible, model3d: 'unknown', placement3d: { ...placements[0], ...patch } } as RoomObject;
    const result = updateRoomSpace(dir, 'main', { objects: [wrong] }).room.objects[0];
    assert.equal(result.placement3d, undefined);
    assert.equal(result.model3d, undefined);
    assert.deepEqual(result.image, collectible.image);
  }
  const invalid = { mode: 'cabinet', pos: [0, 0, 0], rotY: 999, scale: -1, shelfIndex: 9, storedInCabinet: 'true' };
  const result = updateRoomSpace(dir, 'main', { objects: [{ ...collectible, placement3d: invalid } as unknown as RoomObject] });
  assert.deepEqual(result.room.objects[0].placement3d, { mode: 'cabinet', pos: [0, 0, 0], rotY: 360, scale: .15 });
});

test('餐厨影音客厅切换、保存、删除和失效目标保护，精确站位限于房间边界', t => {
  const dir = temp(t);
  const layoutPreset = 'diorama_lounge';
  const room = createRoomSpace(dir, { name: '小灶', layoutPreset, ceilingLightMode: 'on',
    isoConfig: { hiddenFurniture: ['dining', 'kitchen', 'media'] } }).room;
  assert.deepEqual(room.spots.map(s => s.id), ['dining', 'kitchen', 'sofa', 'window', 'away']);
  assert.deepEqual(room.isoConfig?.hiddenFurniture, ['dining', 'kitchen', 'media']);
  assert.equal(room.ceilingLightMode, 'on');
  assert.deepEqual(updateRoomSpace(dir, 'main', { layoutPreset }).room.spots, room.spots);
  for (const id of [room.id, 'main']) {
    const pos3d: [number, number, number] = [1.224, .712, -.389];
    const spot = { ...room.spots[2], label: '电影之夜', pos3d };
    updateRoomSpace(dir, id, { spots: [spot] });
    const saved = listRoomSpaces(readRoomState(dir)).find(r => r.id === id)!;
    assert.deepEqual(saved.spots.filter(s => !s.isAway), [spot]);
    assert.equal(saved.spots.filter(s => s.isAway).length, 1);
    assert.throws(() => updateRoomSpace(dir, id, { spots: saved.spots.filter(s => s.isAway) }), /室内/);
    for (const bad of [[.2, 1], [NaN, .4, 1], [5, 1, 1], [1, -1, 0], [0, 4.1, 2], [1, 0, 5], ['1', 1, 1]]) {
      const result = updateRoomSpace(dir, id, { spots: [{ ...spot, pos3d: bad as typeof pos3d }] });
      assert.equal(result.room.spots.find(s => !s.isAway)?.pos3d, undefined);
    }
    const reset = updateRoomSpace(dir, id, { resetIsoSpots: true }).room;
    assert.equal(reset.spots.length, 5);
    assert.equal(reset.spots[2].label, '电影之夜');
  }
  deleteRoomSpace(dir, room.id);
  const before = readRoomState(dir);
  assert.throws(() => updateRoomSpace(dir, room.id, { name: '小灶', layoutPreset: 'blank' }), /不存在/);
  assert.deepEqual(readRoomState(dir), before);
});

test('跟随房间日期切换农历和公历节期，边界外回到四季，允许手动覆盖', () => {
  const dates = {
    christmas: ['2026-12-18', '2026-12-25', '2026-12-27'],
    newyear: ['2026-12-28', '2027-01-01', '2027-01-03'],
    festive: ['2025-01-27', '2026-02-15', '2026-02-17', '2026-03-03'],
    midautumn: ['2025-10-06', '2026-09-22', '2026-09-25', '2026-09-27'],
    halloween: ['2026-10-26', '2026-10-31', '2026-11-02'],
    spring: ['2026-03-04', '2026-04-02', '2026-04-08', '2026-04-18', '2026-04-23', '2026-05-31'],
    summer: ['2026-06-01', '2026-06-14', '2026-06-21', '2026-08-17', '2026-08-21', '2026-08-31'],
    autumn: ['2026-09-21', '2026-09-28', '2026-10-25', '2026-11-03'],
    winter: ['2026-01-04', '2026-02-12', '2026-12-17'],
    qingming: ['2026-04-03', '2026-04-07', '2026-04-19', '2026-04-22'],
    dragonboat: ['2026-06-15', '2026-06-19', '2026-06-20'],
    qixi: ['2026-02-13', '2026-02-14', '2026-08-18', '2026-08-20'],
    winter_solstice: ['2026-12-20', '2026-12-23'],
  };
  for (const [season, keys] of Object.entries(dates)) {
    assert.deepEqual(sanitizeIsoConfig({ seasonalDecor: season }), { seasonalDecor: season });
    for (const key of keys) {
      assert.equal(resolveSeasonalDecor('auto', key), season, key);
      assert.equal(resolveSeasonalDecor('none', key), 'none');
      assert.equal(resolveSeasonalDecor('summer', key), 'summer');
    }
  }
});

test('3D 配置默认值、可热更新 schema、dashboard 开关和预览随面板保存同步', async t => {
  const cfg = { ...companionDefaults(), builtinRoomEnabled: true, roomShowInNow: true };
  assert.equal(cfg.room3dEnabled, true);
  assert.equal(cfg.room3dInNow, false);
  for (const key of ['room3dEnabled', 'room3dInNow']) {
    const field = COMPANION_CONFIG_GROUP.schema.properties['worlds.chaomuwen-xishuwen.' + key];
    assert.equal(field.type, 'boolean');
    assert.equal(field['x-hot'], true);
  }
  const world = new CompanionWorld({ dataDir: temp(t), cfg, timezone: 'Asia/Shanghai',
    persist: (patch: Partial<typeof cfg>) => Object.assign(cfg, patch) } as never);
  t.after(() => world.stop());
  const invoke = world.webUi().invoke!;
  const patch = { layoutPreset: 'diorama_living', isoConfig: { floorStyle: 'tile', customBlueprint: blueprint } };
  const saved = await invoke('life', 'room_space_update', ['main', patch]) as RoomSnapshot;
  assert.deepEqual(saved.viewingRoom.isoConfig, patch.isoConfig);
  for (const [enabled, mini] of [[true, false], [false, true], [true, true]]) {
    await invoke('life', 'room_set_3d_enabled', [enabled]);
    assert.equal(cfg.room3dEnabled, enabled);
    cfg.room3dInNow = mini;
    const d = await invoke('life', 'dashboard', []) as DashboardData;
    assert.equal(d.builtins?.room3d, enabled);
    assert.equal(d.builtins?.room3dInNow, mini);
    assert.equal(d.roomPreview?.layoutPreset, patch.layoutPreset);
    assert.deepEqual(d.roomPreview.isoConfig, patch.isoConfig);
  }
  const reset = await invoke('life', 'room_space_update', ['main', { isoConfig: { floorStyle: 'tile' } }]) as RoomSnapshot;
  assert.deepEqual(reset.viewingRoom.isoConfig, { floorStyle: 'tile' });
});

test('两种 3D 户型创建与切换时，角色脚底和热点都对齐 4:3 正交相机，保留手调位置', t => {
  const dir = temp(t);
  const f = cameraFrame(homeView, defaultSize, 4 / 3);
  const camera = new OrthographicCamera(-f.width / 2, f.width / 2, f.height / 2, -f.height / 2, .1, 80);
  camera.position.set(...f.direction).multiplyScalar(32);
  camera.position.y += f.center;
  camera.lookAt(0, f.center, 0);
  camera.updateMatrixWorld();
  for (const layoutPreset of ['diorama_bedroom', 'diorama_living'] as const) {
    assert.ok(isIso(layoutPreset) && isDiorama(layoutPreset));
    const living = layoutPreset === 'diorama_living';
    const room = createRoomSpace(dir, { name: layoutPreset, layoutPreset }).room;
    const switched = updateRoomSpace(dir, 'main', { layoutPreset }).room;
    assert.deepEqual(switched.spots, room.spots);
    assert.deepEqual(switched.objects, room.objects);
    assert.equal(room.objects.length, 6);
    assert.equal(room.spots.length, 5);
    const check = (key: string, x: number, y: number) => {
      assert.deepEqual([x, y], anchorPercent(living, key));
      if (key === 'away') return;
      const p = new Vector3(...sceneAnchors(living)[key]).project(camera);
      assert.ok(Math.abs(x - (1 + p.x) * 50) < .001);
      assert.ok(Math.abs(y - (1 - p.y) * 50) < .001);
    };
    for (const s of room.spots) check(s.id, s.x, s.y);
    for (const o of room.objects) check(o.builtinKey === 'window' ? 'windowPane' : o.builtinKey!, o.x, o.y);
    const spots = room.spots.map(s => s.id === 'desk' ? { ...s, x: 10, y: 72 } : s);
    const next = living ? 'diorama_bedroom' : 'diorama_living';
    updateRoomSpace(dir, room.id, { layoutPreset: next, spots });
    const stored = readRoomState(dir).extraRooms!.find(r => r.id === room.id)!;
    assert.equal(stored.layoutPreset, next);
    assert.equal(stored.spots.find(s => s.id === 'desk')?.x, 10);
    assert.equal(stored.spots.find(s => s.id === 'sofa')?.x, anchorPercent(!living, 'sofa')[0]);
    const aligned = updateRoomSpace(dir, room.id, { resetIsoSpots: true }).room;
    assert.equal(aligned.spots.find(s => s.id === 'desk')?.x, anchorPercent(!living, 'desk')[0]);
  }
});

test('蓝图合法字段和全部模型可回读，按房间尺寸限制坐标、大小及材质', () => {
  assert.deepEqual(defaultSize, { width: 8.4, depth: 8, height: 4 });
  assert.deepEqual(parseBlueprint(blueprint), blueprint);
  const legacy = { roomSize: { width: 6, depth: 6, height: 3.6 }, items: [{ kind: 'box', pos: [-3, 3.6, 3] }] };
  assert.deepEqual(parseBlueprint(legacy), legacy);
  assert.deepEqual(parseBlueprint({ items: [], roomSize: { width: 16, depth: 3, height: -1 } }).roomSize,
    { width: 12, depth: 4, height: 3.2 });
  assert.deepEqual(parseBlueprint({ items: [{ kind: 'box', pos: [8, 7, -9] }] }).items[0].pos, [4.2, 4, -4]);
  const items = Array.from({ length: 60 }, (_, i) => ({ kind: itemKinds[i % itemKinds.length], pos: [0, 0, 0] }));
  assert.deepEqual(parseBlueprint({ items }), { items });
  const result = parseBlueprint({ roomSize: { width: -1, depth: 20, height: 9 }, items: [
    { kind: 'box', pos: [-9, 10, 7], size: [0, 9, 12], rotY: -500, roughness: 2, metalness: -1, emissiveIntensity: 7 },
  ] });
  assert.deepEqual(result.roomSize, { width: 4, depth: 12, height: 6 });
  assert.deepEqual(result.items[0], { kind: 'box', pos: [-2, 6, 6], size: [.02, 6, 12],
    rotY: -360, roughness: 1, metalness: 0, emissiveIntensity: 5 });
  assert.deepEqual(parseBlueprint(result), result);
});

test('蓝图拒绝未知字段、非法颜色和模型、非有限数字、超限及原型污染，损坏数据不影响其他装修', () => {
  for (const bad of [
    { items: [], script: 1 }, { items: [], palette: { sky: '#fff' } }, { items: [], palette: { wall: 'red' } },
    { items: Array(61).fill(blueprint.items[0]) }, { items: [], basePreset: 'unknown' },
    ...[{ color: '#xyz' }, { secondaryColor: '#ffff' }, { emissive: 'url(x)' }, { kind: 'script' },
      { pos: [1, NaN, 1] }, { size: [1, 2] }, { rotY: Infinity }, { url: 'untrusted' },
    ].map(patch => ({ items: [{ ...blueprint.items[0], ...patch }] })),
    JSON.parse('{"items":[],"__proto__":{"polluted":true}}'),
    JSON.parse('{"items":[{"kind":"box","pos":[0,0,0],"constructor":{"prototype":{"polluted":true}}}]}'),
    JSON.parse('{"items":[],"palette":{"__proto__":{"wall":"#fff"}}}'),
    Object.assign(Object.create({ polluted: true }), { items: [] }),
  ]) {
    assert.throws(() => parseBlueprint(bad));
    assert.deepEqual(sanitizeIsoConfig({ customBlueprint: bad, wallStyle: 'wood' }), { wallStyle: 'wood' });
  }
  assert.equal(Object.hasOwn(Object.prototype, 'polluted'), false);
});

test('跨实例资产包合并、覆盖和本机快照还原保留主房、副房的独立 3D 蓝图', t => {
  const dir = temp(t);
  updateRoomSpace(dir, 'main', { layoutPreset: 'diorama_living', isoConfig: { customBlueprint: blueprint } });
  createRoomSpace(dir, { name: '云朵', layoutPreset: 'diorama_bedroom',
    isoConfig: { ambientMotion: false, customBlueprint: { basePreset: 'empty', items: [] } } });
  const expected = listRoomSpaces(readRoomState(dir));
  assert.deepEqual(expected[0].isoConfig?.customBlueprint, blueprint);
  assert.equal(expected[1].isoConfig?.customBlueprint?.basePreset, 'empty');
  const bundle = JSON.parse(JSON.stringify(exportAssetBundle(dir, ['room_layout'])));
  for (const mode of ['merge', 'overwrite'] as const) {
    const other = temp(t);
    importAssetBundle(other, bundle, mode);
    assert.deepEqual(listRoomSpaces(readRoomState(other)), expected);
  }
  const backup = createSnapshotBackup(dir);
  updateRoomSpace(dir, 'main', { layoutPreset: 'blank', isoConfig: {} });
  assert.equal(readRoomState(dir).mainIsoConfig, undefined);
  restoreSnapshotBackup(dir, backup.id);
  assert.deepEqual(listRoomSpaces(readRoomState(dir)), expected);
});

test('渲染入口区分实时 3D、迷你 SVG 和自定义底图，蓝图提示词示例及错误行可用', async t => {
  const server = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => server.close());
  const { RoomSceneSvg, projector } = await server.ssrLoadModule('/src/webui/features/room/RoomSceneSvg.tsx');
  const { blueprintPrompt, validateBlueprint } = await server.ssrLoadModule('/src/webui/features/room/RoomBlueprint.tsx');
  assert.match(blueprintPrompt, /8.4 × 8.0 × 4.0/);
  for (const living of [true, false]) {
    const layoutPreset = living ? 'diorama_living' : 'diorama_bedroom';
    for (const roomSize of [defaultSize, { width: 6, depth: 6, height: 3.6 }, { width: 12, depth: 5, height: 5 }]) {
      for (const view of [{ yaw: 18, pitch: 48, zoom: .82, aspect: 1.6 }, { yaw: 72, pitch: 20, zoom: 1.45, aspect: 4 / 3 }]) {
        const project = projector({ layoutPreset, isoConfig: { customBlueprint: { roomSize } } }, view, false);
        const frame = cameraFrame(view, roomSize, view.aspect);
        for (const [key, pos] of Object.entries(sceneAnchors(living, roomSize))) {
          const [x, y] = anchorPercent(living, key);
          const actual = project({ x, y, scale: 1 }, key);
          const [px, py] = frame.project(pos);
          assert.ok(Math.hypot(actual.x - px, actual.y - py) < .001, key);
          assert.equal(actual.scale, view.zoom);
        }
      }
    }
  }
  for (const view of [{ yaw: 18, pitch: 48, zoom: .82, aspect: 1.61 }, { yaw: 72, pitch: 20, zoom: 1.45, aspect: 1.33 }]) {
    const pos3d = [-1.24, .715, 1.665] as [number, number, number];
    const project = projector({ layoutPreset: 'diorama_lounge' }, view, false);
    const [x, y] = cameraFrame(view, defaultSize, view.aspect).project(pos3d);
    for (const key of ['sofa', 'custom']) assert.deepEqual(project({ x: 22, y: 50, scale: .9, pos3d }, key), { x, y, scale: .9 * view.zoom });
  }
  for (const kind of itemKinds) assert.ok(blueprintPrompt.includes(kind));
  assert.ok(validateBlueprint(blueprintPrompt.slice(blueprintPrompt.indexOf('{'))).blueprint);
  assert.match(validateBlueprint('{\n"items": [,\n]}').message, /第 2 行.*语法/);
  assert.match(validateBlueprint('{\n"items":[{"kind":"box","pos":[0,0,0]},\n{"kind":"lamp","pos":[0,0,0],\n"color":"red"}]}').message, /第 4 行.*items\[1\].color/);
  await t.test('窗景入口只在盲盒中展示，露台只列出对应家具', async () => {
    const { RoomStyleControls } = await server.ssrLoadModule('/src/webui/features/room/RoomControls.tsx');
    const render = (layoutPreset: string) => renderToStaticMarkup(createElement(RoomStyleControls, {
      room: { layoutPreset, background: {} }, saving: false, save: async () => true,
    }));
    for (const old of ['iso_bedroom', 'iso_living']) assert.doesNotMatch(render(old), /窗外与屋外风景|屋外景致|藤编吊椅/);
    for (const layout of ['bedroom', 'living', 'lounge', 'terrace', 'tatami']) {
      assert.match(render('diorama_' + layout), /窗外与屋外风景.*屋外景致.*微缩实景延展.*仅远景天幕.*纯净极简/);
    }
    assert.doesNotMatch(render('diorama_bedroom'), /藤编吊椅|多肉鲜花架|观星望远镜/);
    const tatami = render('diorama_tatami');
    assert.match(tatami, /日式暖被炉/);
    assert.match(tatami, /惊鹿流水庭院/);
    assert.doesNotMatch(tatami, /软床|藤编吊椅|开放厨房/);
    const stage = renderToStaticMarkup(createElement(RoomSceneSvg, {
      layoutPreset: 'diorama_tatami', theme: 'cream', phase: 'day', weatherKind: 'clear', lampOn: false,
    }));
    assert.match(stage, /全景.*被炉桌.*窗边庭院.*展示柜/);
    const terrace = render('diorama_terrace');
    for (const name of ['窗外与屋外风景', '跟随配色主题', '樱花坡道小镇', '霓虹天际都会', '海边日落灯塔', '雨雾森系木屋',
      '极光雪原星空', '浮空云海', '藤编吊椅', '多肉鲜花架', '观星望远镜', '下午茶圆桌椅', '珍藏展示柜', '盆栽', '落地灯']) {
      assert.ok(terrace.includes(name), name);
    }
    assert.doesNotMatch(terrace, /软床|原木书桌|影音游戏柜/);
  });
  await t.test('屋外模式白名单与缺省镜头不改动存档基准', () => {
    for (const exteriorMode of ['world', 'ambient', 'minimal'] as const) {
      assert.deepEqual(sanitizeIsoConfig({ exteriorMode }), { exteriorMode });
      assert.deepEqual(dioramaHomeView({ exteriorMode }), { ...homeView, zoom: exteriorMode === 'world' ? .89 : 1 });
    }
    for (const exteriorMode of ['auto', '__proto__', '', ['world'], false, null, 0]) {
      assert.deepEqual(sanitizeIsoConfig({ exteriorMode, windowScenic: 'auto' }), { windowScenic: 'auto' });
    }
    assert.equal(homeView.zoom, 1);
    assert.deepEqual(dioramaHomeView(), { ...homeView, zoom: .89 });
  });

  await t.test('独立窗景白名单与四时四天气全组合，静态模式不保留动画', async t => {
    const { Studio } = await server.ssrLoadModule('/src/webui/features/room/diorama/kit.ts');
    const { buildScene } = await server.ssrLoadModule('/src/webui/features/room/diorama/scene.ts');
    const { landscape } = await server.ssrLoadModule('/src/webui/features/room/diorama/landscape.ts');
    t.mock.method(Studio.prototype, 'map', () => new Texture());
    for (const bad of ['ocean', '', '__proto__', ['auto'], 1, null]) assert.equal(sanitizeIsoConfig({ windowScenic: bad }), undefined);
    for (const windowScenic of ['auto', 'sakura_town', 'neon_city', 'sunset_sea', 'misty_forest', 'aurora_snow', 'cloud_sea']) {
      assert.deepEqual(sanitizeIsoConfig({ windowScenic }), { windowScenic });
      for (const phase of ['morning', 'day', 'dusk', 'night']) for (const weatherKind of ['clear', 'cloudy', 'rain', 'snow']) {
        const studio = new Studio(() => {}, false);
        landscape(studio, { phase, theme: 'sea', weatherKind, isoConfig: { windowScenic, seasonalDecor: 'none' } }, '#aff', '#fff', 7);
        if (windowScenic !== 'auto') assert.ok(studio.exterior.getObjectByName(windowScenic));
        assert.ok(studio.animated.length > 0);
        for (const tick of studio.animated) tick(3.57);
        studio.exterior.updateMatrixWorld(true);
        studio.exterior.traverse((obj: Object3D) => assert.ok(obj.matrixWorld.elements.every(Number.isFinite)));
        studio.dispose();
      }
      for (const layoutPreset of ['diorama_terrace', 'diorama_tatami']) {
        const studio = new Studio(() => {}, true);
        buildScene(studio, { layoutPreset, phase: 'night', theme: 'sea', weatherKind: 'snow',
          isoConfig: { windowScenic, ambientMotion: false, seasonalDecor: 'christmas' } });
        assert.equal(studio.animated.length, 0);
        assert.ok(studio.windowTarget && studio.exterior.children.length);
        if (windowScenic !== 'auto') assert.ok(studio.exterior.getObjectByName(windowScenic));
        studio.dispose();
      }
    }
  });

  await t.test('屋外九种配色在五户型三模式的净距、合批、拾取和天气', async t => {
    const root = '/src/webui/features/room/diorama/';
    const { Studio } = await server.ssrLoadModule(root + 'kit.ts');
    const { buildScene } = await server.ssrLoadModule(root + 'scene.ts');
    const { scenicSky } = await server.ssrLoadModule(root + 'scenic.ts');
    const { pick } = await server.ssrLoadModule(root + 'placement.ts');
    t.mock.method(Studio.prototype, 'map', () => new Texture());
    let count = 0;
    const layouts = ['bedroom', 'living', 'lounge', 'terrace', 'tatami'];
    const scenes = ['cream', 'starlight', 'sea', 'sakura_town', 'neon_city', 'sunset_sea', 'misty_forest', 'aurora_snow', 'cloud_sea'];
    for (const layout of layouts) for (const scene of scenes) for (const exteriorMode of ['world', 'ambient', 'minimal']) {
      const theme = scene.includes('_') ? 'cream' : scene;
      const windowScenic = scene.includes('_') ? scene : 'auto';
      const weatherKind = layout === 'living' ? 'rain' : layout === 'tatami' ? 'snow' : 'clear';
      const props = { layoutPreset: 'diorama_' + layout, phase: layout === 'bedroom' ? 'day' : 'night',
        theme, weatherKind, compact: layout === 'lounge', isoConfig: { windowScenic, exteriorMode, seasonalDecor: 'none' } };
      const s = new Studio(() => {}, false);
      const colors = buildScene(s, props);
      const world = s.scene.getObjectByName('屋外微缩世界');
      assert.equal(!!world, exteriorMode === 'world');
      assert.equal(!!s.backgroundDust, exteriorMode !== 'minimal');
      if (layout === 'bedroom') assert.ok(s.scene.children.some((node: Object3D) => node.userData.part === 'window' && node.children.some(o => o instanceof InstancedMesh)));
      if (windowScenic !== 'auto' && exteriorMode !== 'minimal') {
        assert.deepEqual([colors.skyTop, colors.skyBottom], scenicSky(windowScenic, props));
      }
      if (world) {
        for (const time of [0, 2.47, 8.12]) {
          for (const tick of s.animated) tick(time);
          s.scene.updateMatrixWorld(true);
          check(world, defaultSize, scene);
        }
        if (scene === 'sakura_town') {
          const petals = world.getObjectByProperty('name', 'petal');
          assert.equal(petals.count, props.compact ? 18 : 36);
        }
      }
      for (const aiming of [true, false]) {
        const ray = new Raycaster(new Vector3(0, 10, 0), new Vector3(0, -1, 0));
        assert.ok(pick(s.scene, ray, aiming));
        ray.ray.origin.set(defaultSize.width / 2 + .42, 10, 0);
        assert.equal(pick(s.scene, ray, aiming), undefined);
      }
      count++;
      s.dispose();
    }
    assert.equal(count, 135);

    function check(world: Object3D, size: typeof defaultSize, scene: string) {
      const w = size.width / 2, d = size.depth / 2;
      let total = 0;
      const matrix = new Matrix4();
      world.traverse(o => {
        assert.equal(o.userData.part, 'exterior');
        assert.equal(o.userData.ignoreRay, true);
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        mesh.raycast = () => assert.fail('屋外实体不应进入射线索引');
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        const batch = mesh instanceof InstancedMesh ? mesh : undefined;
        for (let i = 0; i < (batch?.count ?? 1); i++) {
          if (batch) {
            batch.getMatrixAt(i, matrix);
            matrix.premultiply(mesh.matrixWorld);
          } else matrix.copy(mesh.matrixWorld);
          const { min, max } = new Box3().copy(mesh.geometry.boundingBox!).applyMatrix4(matrix);
          const info = [scene, mesh.geometry.type, ...min.toArray(), ...max.toArray()].join(' ');
          assert.ok(matrix.elements.every(Number.isFinite), info);
          assert.ok(max.y <= -.14 || max.x <= -w - .42 || max.z <= -d - .42, info);
          assert.ok(max.y <= -.06 || (max.x <= w + .15 && max.z <= d + .15), info);
          total++;
        }
      });
      assert.ok(total > 40);
    }
    for (const roomSize of [{ width: 4, depth: 4, height: 3.2 }, { width: 12, depth: 12, height: 6 },
      { width: 4, depth: 12, height: 6 }, { width: 12, depth: 5, height: 3.2 }]) for (const scene of scenes) {
      const s = new Studio(() => {}, false);
      const customBlueprint = { roomSize, items: [], basePreset: 'empty', palette: { skyTop: '#aabbcc' } };
      const props = { theme: scene.includes('_') ? 'sea' : scene, phase: 'night', weatherKind: 'snow',
        layoutPreset: 'diorama_terrace', isoConfig: { customBlueprint, windowScenic: scene.includes('_') ? scene : 'auto' } };
      const sky = buildScene(s, props);
      assert.equal(sky.skyTop, '#aabbcc');
      if (sky.windowSky) assert.equal(sky.skyBottom, sky.windowSky[1]);
      for (const tick of s.animated) tick(1.7);
      s.scene.updateMatrixWorld(true);
      check(s.scene.getObjectByName('屋外微缩世界'), roomSize, scene);
      s.dispose();
    }
  });

  const seasons = ['christmas', 'newyear', 'midautumn', 'halloween', 'summer', 'spring', 'winter',
    'autumn', 'festive', 'qingming', 'dragonboat', 'qixi', 'winter_solstice'];
  await t.test('五套户型四个站位在全部时节均留出视线，顶灯独立于窗景', async t => {
    const { Studio } = await server.ssrLoadModule('/src/webui/features/room/diorama/kit.ts');
    const { buildScene } = await server.ssrLoadModule('/src/webui/features/room/diorama/scene.ts');
    t.mock.method(Studio.prototype, 'map', () => new Texture());
    const blocked = new Set<string>();
    for (const layoutPreset of ['diorama_living', 'diorama_bedroom', 'diorama_lounge', 'diorama_terrace', 'diorama_tatami'] as const) {
      const { plan: { anchors }, terrace, living, lounge, tatami } = roomComposition(layoutPreset);
      const keys = tatami ? ['kotatsu', 'engawa', 'desk', 'window'] : terrace ? ['sofa', 'tea', 'stargaze', 'window'] : lounge
        ? ['dining', 'kitchen', 'sofa', 'window'] : ['desk', 'sofa', 'window', living ? 'tea' : 'bed'];
      for (const seasonalDecor of seasons) {
        const studio = new Studio(() => {}, false);
        buildScene(studio, { layoutPreset, phase: 'night', theme: 'cream', weatherKind: 'clear',
          ceilingLightOn: true, isoConfig: { seasonalDecor } });
        const lamp = studio.scene.children.find((o: Object3D) => o.type === 'PointLight');
        assert.ok(lamp.intensity > 0);
        studio.setCeiling(0);
        assert.equal(lamp.intensity, 0);
        for (const tick of studio.animated) tick(1.23);
        studio.scene.updateMatrixWorld(true);
        const solids: Mesh[] = [];
        studio.scene.traverse((o: Mesh) => {
          if (o.isMesh && !Array.isArray(o.material) && !o.material.transparent) solids.push(o);
        });
        for (const key of keys) for (let yaw = 18; yaw <= 72; yaw += 3) {
          const view = { yaw, pitch: 20, zoom: 1.45 };
          const { direction } = cameraFrame(view);
          const ray = new Raycaster(new Vector3(...anchors[key]), new Vector3(...direction), .002, 20);
          const hit = ray.intersectObjects(solids, false)[0];
          if (hit) blocked.add([layoutPreset, key, yaw, ...hit.point.toArray().map(x => x.toFixed(2))].join(' '));
        }
        studio.dispose();
      }
    }
    assert.deepEqual([...blocked], []);
  });

  await t.test('新旧尺寸的两种冬季户型在不同视角下均能看到四个站位的脚底', async t => {
    const { Studio } = await server.ssrLoadModule('/src/webui/features/room/diorama/kit.ts');
    const { buildScene } = await server.ssrLoadModule('/src/webui/features/room/diorama/scene.ts');
    t.mock.method(Studio.prototype, 'map', () => new Texture());
    for (const roomSize of [defaultSize, { width: 6, depth: 6, height: 3.6 }]) {
      for (const living of [true, false]) {
        const studio = new Studio(() => {}, false);
        t.after(() => studio.dispose());
        buildScene(studio, { layoutPreset: living ? 'diorama_living' : 'diorama_bedroom',
          isoConfig: { customBlueprint: { roomSize, items: [] }, seasonalDecor: 'winter' },
          phase: 'day', theme: 'sea', weatherKind: 'clear' });
        studio.scene.updateMatrixWorld(true);
        const solids: Object3D[] = [];
        studio.scene.traverse((obj: Mesh) => {
          if (obj.isMesh && !Array.isArray(obj.material) && !obj.material.transparent) solids.push(obj);
        });
        assert.ok(solids.length > 100);
        for (const key of ['desk', 'window', 'sofa', 'bed']) {
          const foot = new Vector3(...sceneAnchors(living, roomSize)[key]);
          for (const yaw of [18, 30, 45, 60, 68, 72]) for (const pitch of [20, 30, 36, 48]) {
            const { direction } = cameraFrame({ yaw, pitch, zoom: 1 }, roomSize);
            const ray = new Raycaster(foot, new Vector3(...direction), .002, 20);
            assert.equal(ray.intersectObjects(solids, false).length, 0, [key, yaw, pitch].join(' '));
          }
        }
      }
    }
  });
  await t.test('五套户型家具在合批后仍可拾取，瞄准时只返回表面，嵌套对象按优先级取最内层动作', async t => {
    const { Studio } = await server.ssrLoadModule('/src/webui/features/room/diorama/kit.ts');
    const { buildScene } = await server.ssrLoadModule('/src/webui/features/room/diorama/scene.ts');
    const { pick } = await server.ssrLoadModule('/src/webui/features/room/diorama/placement.ts');
    const { hoverTip } = await server.ssrLoadModule('/src/webui/features/room/diorama/interaction.ts');
    t.mock.method(Studio.prototype, 'map', () => new Texture());
    const samples: Record<string, Record<string, RoomVector>> = {
      diorama_bedroom: { bed: [-2.6, .6, 1.56], desk: [-2.18, .91, -3.2], bookshelf: [-3.7, 1.4, -2.01],
        lamp: [3.64, 1.8, -1.92], sofa: [2.94, .68, 1.74] },
      diorama_living: { tea: [2.96, .54, -1.44] },
      diorama_lounge: { kitchen: [-2.8, .95, -3.3], dining: [.45, .9, -2.58], media: [-3.72, 1.53, 1.51] },
      diorama_terrace: { swing: [-2.64, .85, 1.83], telescope: [2.55, 1.64, -2.66], greenhouse: [-2.08, .98, -3.329] },
      diorama_tatami: { kotatsu: [-1.23, .75, .87], shishiodoshi: [2.74, .79, -2.15],
        frame: [-4.05, 2.35, .63], wardrobe_rack: [-4, 2.08, -3.26], note_board: [-2.64, 2.19, -3.84] },
    };
    for (const [layoutPreset, targets] of Object.entries(samples)) {
      const s = new Studio(() => {}, true);
      const props = { layoutPreset, phase: 'day', theme: 'cream', weatherKind: 'clear', isoConfig: { seasonalDecor: 'none' } };
      buildScene(s, props);
      s.scene.updateMatrixWorld(true);
      for (const [key, point] of Object.entries(targets)) {
        const dir = new Vector3(...cameraFrame().direction);
        const ray = new Raycaster(new Vector3(...point).addScaledVector(dir, 20), dir.negate());
        const hit = pick(s.scene, ray);
        assert.equal(hit?.furnitureKey, key, [layoutPreset, key, hit?.furnitureKey, hit?.pos].join(' '));
        assert.match(hoverTip(hit, props)[1], /^点击/);
        const aim = pick(s.scene, ray, true);
        assert.deepEqual(aim.pos, hit.pos);
        assert.equal(aim.furnitureKey, undefined);
      }
      if (layoutPreset === 'diorama_tatami') {
        const tube = s.scene.getObjectByName('惊鹿竹筒');
        assert.ok(tube.children.length >= 5);
        for (const tick of s.animated) tick(4.5);
        assert.ok(tube.rotation.x > .5);
        for (const tick of s.animated) tick(5.4);
        assert.ok(tube.rotation.x < -.18);
      }
      s.dispose();
    }
    const s = new Studio(() => {}, false);
    const group = s.group(s.scene);
    group.userData.furnitureKey = 'desk';
    const target = s.box(group, 0, 0, 0, 1, 1, 1, '#fff');
    s.scene.updateMatrixWorld(true);
    const ray = new Raycaster(new Vector3(0, 2, 0), new Vector3(0, -1, 0));
    const shoot = () => pick(s.scene, ray);
    assert.equal(shoot().furnitureKey, 'desk');
    group.userData.cabinet = true;
    assert.equal(shoot().cabinet, true);
    assert.equal(shoot().furnitureKey, undefined);
    group.userData.liveAction = 'cabinet_new';
    assert.equal(shoot().liveAction, 'cabinet_new');
    assert.equal(shoot().cabinet, false);
    target.userData.objectId = '珍藏';
    assert.equal(shoot().objectId, '珍藏');
    assert.equal(shoot().liveAction, undefined);
    assert.equal(shoot().cabinet, false);
    s.dispose();
  });
  await t.test('全部摆件都有悬停说明，微动与点击粒子独立回收', async t => {
    const { Studio } = await server.ssrLoadModule('/src/webui/features/room/diorama/kit.ts');
    const { model } = await server.ssrLoadModule('/src/webui/features/room/diorama/props.ts');
    const { props3d } = await server.ssrLoadModule('/src/webui/features/room/Room3dPropCatalog.ts');
    const { hoverTip } = await server.ssrLoadModule('/src/webui/features/room/diorama/interaction.ts');
    const { propBurst, launchBurst } = await server.ssrLoadModule('/src/webui/features/room/diorama/effects.ts');
    assert.deepEqual(roomModels.slice(-8).map(propBurst), ['snow', 'note', 'firefly', 'petal', 'rainbow', 'steam', 'luck', 'star']);
    t.mock.method(Studio.prototype, 'map', function(this: { textures: Map<string, Texture> }, kind: string) {
      if (!this.textures.has(kind)) this.textures.set(kind, new Texture());
      return this.textures.get(kind);
    });
    for (const prop of props3d) {
      const tip = hoverTip({ objectId: prop.id }, { objects3d: [{ ...prop, model3d: prop.id }] });
      assert.equal(tip[0], prop.icon + ' ' + prop.label);
      assert.equal(tip[1], prop.hover);
      assert.match(prop.hover, /^点击.{4,}/);
      for (const motion of [true, false]) {
        const s = new Studio(() => {}, false);
        s.motion = motion;
        const g = s.group(s.scene);
        model(s, g, prop.id);
        if (!motion) assert.equal(s.animated.length, 0);
        else if (roomModels.slice(-8).includes(prop.id)) assert.ok(s.animated.length, prop.id);
        for (const tick of s.animated) tick(2.1);
        s.scene.updateMatrixWorld(true);
        const resources = new Set();
        const track = (resource: { addEventListener(type: 'dispose', listener: () => void): void }) => {
          if (!resource || resources.has(resource)) return;
          resources.add(resource);
          resource.addEventListener('dispose', () => resources.delete(resource));
        };
        g.traverse((o: Mesh) => {
          assert.ok(o.matrixWorld.elements.every(Number.isFinite));
          if (o.isMesh) track(o.geometry);
          if (o.material && !Array.isArray(o.material)) track(o.material);
        });
        assert.ok(resources.size > 2, prop.id);
        if (motion) {
          const burst = launchBurst(s, propBurst(prop.id), [0, 0, 0]);
          const sprites = s.scene.children.at(-1).children;
          sprites.forEach((o: Mesh) => { if (!Array.isArray(o.material)) track(o.material); });
          burst.tick(.5);
          assert.ok(sprites.every((o: Mesh) => o.position.toArray().every(Number.isFinite)));
          burst.dispose();
          assert.equal(s.scene.children.length, 1);
        }
        s.textures.forEach(track);
        s.dispose();
        assert.equal(resources.size, 0, prop.id);
        assert.equal(s.animated.length, 0);
      }
    }
  });
  await t.test('真实射线识别柜门、实体和层板，收纳件不入场，贴片跟随实例法线', async t => {
    const { Studio } = await server.ssrLoadModule('/src/webui/features/room/diorama/kit.ts');
    const { buildScene } = await server.ssrLoadModule('/src/webui/features/room/diorama/scene.ts');
    const { pick, alignSurface } = await server.ssrLoadModule('/src/webui/features/room/diorama/placement.ts');
    const { props3d, newProp } = await server.ssrLoadModule('/src/webui/features/room/Room3dPropCatalog.ts');
    assert.deepEqual(props3d.map((p: { id: string }) => p.id), [...roomModels]);
    t.mock.method(Studio.prototype, 'map', () => new Texture());
    const props = { layoutPreset: 'diorama_bedroom', phase: 'day', theme: 'sea', weatherKind: 'clear' };
    const studio = new Studio(() => {}, true);
    t.after(() => studio.dispose());
    const room = { ...props, objects: [] as RoomObject[] };
    for (const item of props3d) room.objects.push(newProp(room, item));
    const shelf = { ...room.objects[0], id: 'shelf', placement3d: { mode: 'cabinet', pos: [0, 0, 0], shelfIndex: 1 } };
    const stored = { ...shelf, id: 'drawer', placement3d: { ...shelf.placement3d, storedInCabinet: true } };
    buildScene(studio, { ...props, objects3d: [...room.objects, shelf, stored] });
    studio.scene.updateMatrixWorld(true);
    const ids = new Set();
    studio.scene.traverse((o: Object3D) => {
      if (!o.userData.objectId) return;
      ids.add(o.userData.objectId);
      assert.ok(o.children.length > 2, o.userData.objectId);
    });
    assert.equal(roomModels.length, 28);
    assert.equal(ids.size, 29);
    assert.ok(ids.has('shelf') && !ids.has('drawer'));
    const shoot = (origin: Vector3, direction: Vector3, aim = false) =>
      pick(studio.scene, new Raycaster(origin, direction), aim);
    const across = new Vector3(-1, 0, 0);
    assert.equal(shoot(new Vector3(-2.8, 1.54, -.74), across).cabinet, true);
    assert.equal(shoot(new Vector3(-2.8, .89, -.74), across).objectId, 'shelf');
    const wall = shoot(new Vector3(-2.8, 2.8, 2.9), across, true);
    assert.ok(new Vector3(...wall.normal).distanceTo(new Vector3(1, 0, 0)) < .001);
    const sticker = studio.group(studio.scene);
    alignSurface(sticker, wall.pos, wall.normal, 30);
    assert.ok(Math.abs(sticker.position.x - wall.pos[0] - .015) < .0001);
    assert.ok(sticker.getWorldDirection(new Vector3()).distanceTo(new Vector3(...wall.normal)) < .001);
    const onDesk = shoot(new Vector3(-2.62, 2, -3.08), new Vector3(0, -1, 0), true);
    assert.ok(Math.abs(onDesk.pos[1] - .918) < .001 && onDesk.normal[1] > .999);
    for (const seasonalDecor of ['christmas', 'newyear', 'midautumn', 'halloween', 'summer', 'spring', 'autumn', 'festive']) {
      const next = new Studio(() => {}, false);
      buildScene(next, { ...props, isoConfig: { seasonalDecor, hiddenFurniture: ['cabinet'] } });
      assert.equal(next.cabinet, undefined);
      next.dispose();
    }
  });
  await t.test('茶室与露台全景和特写直接拾取联动道具，柜门可贴面', async t => {
    const { Studio } = await server.ssrLoadModule('/src/webui/features/room/diorama/kit.ts');
    const { buildScene } = await server.ssrLoadModule('/src/webui/features/room/diorama/scene.ts');
    const { pick } = await server.ssrLoadModule('/src/webui/features/room/diorama/placement.ts');
    t.mock.method(Studio.prototype, 'map', () => new Texture());
    const live = { dining: { active: true, stage: 'cooking', leftoverCount: 1 },
      letters: { unreadCount: 1, dueCapsuleCount: 1 }, focus: { active: true, mode: 'work' },
      outing: { active: true, unplacedKeepsakeCount: 1 } };
    for (const layoutPreset of ['diorama_tatami', 'diorama_terrace'] as const) for (const seasonalDecor of seasons) {
      const studio = new Studio(() => {}, true);
      buildScene(studio, { layoutPreset, theme: 'starlight', phase: 'night', weatherKind: 'snow', live,
        isoConfig: { seasonalDecor, windowScenic: 'aurora_snow' } });
      for (const tick of studio.animated) tick(1.2);
      studio.scene.updateMatrixWorld(true);
      const actions: string[] = [];
      studio.scene.traverse((obj: Object3D) => {
        const action = obj.userData.liveAction;
        if (!action) return;
        actions.push(action);
        const shelf = action === 'cabinet_new';
        const center = shelf ? new Vector3(.18, 1.53, .25) : action === 'outing' ? new Vector3(0, .38, .18)
          : action === 'dining' ? new Vector3(0, .12, -.253) : new Vector3(0, obj.position.y === 0 ? .17 : 0, 0);
        obj.localToWorld(center);
        for (const shot of ['home', 'table', 'cabinet'] as const) {
          if (shot === 'table' && !['letters', 'focus', 'dining'].includes(action)) continue;
          if (shot === 'cabinet' && !shelf) continue;
          const dir = new Vector3(...cameraFrame(cameraPreset(shot, layoutPreset)).direction);
          const ray = new Raycaster(center.clone().addScaledVector(dir, 20), dir.negate());
          const hit = pick(studio.scene, ray);
          assert.equal(hit?.liveAction, action, [seasonalDecor, shot, action, center.toArray(), hit?.pos].join(' '));
          if (shelf) assert.equal(pick(studio.scene, ray, true).cabinet, true);
        }
      });
      assert.deepEqual(actions.sort(), ['cabinet_new', 'dining', 'focus', 'leftover', 'letters', 'letters', 'outing']);
      studio.dispose();
    }
  });
  await t.test('联动道具逐一命中，摆放穿透临时道具，粒子释放后不占拾取面', async t => {
    const { Studio } = await server.ssrLoadModule('/src/webui/features/room/diorama/kit.ts');
    const { buildScene } = await server.ssrLoadModule('/src/webui/features/room/diorama/scene.ts');
    const { pick } = await server.ssrLoadModule('/src/webui/features/room/diorama/placement.ts');
    const { launchBurst, propBurst } = await server.ssrLoadModule('/src/webui/features/room/diorama/effects.ts');
    const { liveSceneKey, liveBadges } = await server.ssrLoadModule('/src/webui/features/room/diorama/live.ts');
    const { stride } = await server.ssrLoadModule('/src/webui/features/room/WalkingStand.tsx');
    t.mock.method(Studio.prototype, 'map', () => new Texture());
    const studio = new Studio(() => {}, true);
    t.after(() => studio.dispose());
    const live = { dining: { active: true, stage: 'cooking', leftoverCount: 1 },
      letters: { unreadCount: 1, dueCapsuleCount: 1 }, focus: { active: true, mode: 'work', remainingSec: 30 },
      outing: { active: true, unplacedKeepsakeCount: 2 } };
    assert.equal(liveBadges(live).length, 6);
    assert.equal(liveSceneKey(live), liveSceneKey({ ...live, focus: { ...live.focus, remainingSec: 19 } }));
    assert.notEqual(liveSceneKey(live), liveSceneKey({ ...live, focus: { ...live.focus, mode: 'break' } }));
    buildScene(studio, { layoutPreset: 'diorama_lounge', theme: 'cream', phase: 'day', weatherKind: 'clear',
      isoConfig: { seasonalDecor: 'none' }, live });
    for (const animate of studio.animated) animate(2.7);
    studio.scene.updateMatrixWorld(true);
    const down = (x: number, z: number, aim = false) =>
      pick(studio.scene, new Raycaster(new Vector3(x, 3, z), new Vector3(0, -1, 0)), aim);
    assert.equal(down(.45, -2.36).liveAction, 'dining');
    assert.equal(down(.45, -2.36, true).liveAction, undefined);
    assert.equal(down(.849, -2.872).liveAction, 'letters');
    assert.equal(down(1.163, -2.817).liveAction, 'focus');
    assert.equal(down(3.41, 3.34).liveAction, 'outing');
    assert.equal(down(-3.78, -1.67).liveAction, 'cabinet_new');
    const front = (x: number, y: number) => pick(studio.scene,
      new Raycaster(new Vector3(x, y, -2.6), new Vector3(0, 0, -1)));
    assert.equal(front(-2.45, 2.48).liveAction, 'leftover');
    assert.equal(front(-3.61, 1.35).liveAction, 'dining');
    const size = studio.scene.children.length;
    const burst = launchBurst(studio, propBurst('guitar_3d'), [0, 0, 0]);
    burst.tick(.5);
    assert.equal(studio.scene.children.at(-1).children.length, 10);
    burst.dispose();
    assert.equal(studio.scene.children.length, size);
    assert.equal(propBurst('coffee_maker_3d'), 'steam');
    const a = { x: 2, y: 30, scale: 1 }, b = { x: 82, y: 30, scale: 1 };
    assert.deepEqual(stride(a, b, 0), a);
    assert.ok(Math.abs(stride(a, b, 475).x - 42) < 1);
    assert.ok(stride(a, b, 475).y < 30);
    assert.equal(stride(a, b, 950), b);
  });
  await t.test('实时盲盒与拍立得共用九套全景路径，三档屋外、四时四天气和中秋均可同步绘制', async t => {
    const { makeBackdrop, drawBackdrop, backdropOffset, backdropScale } =
      await server.ssrLoadModule('/src/webui/features/room/diorama/backdrop.ts');
    const saved = globalThis.Path2D;
    Object.assign(globalThis, { Path2D: class {
      d: string;
      constructor(d: string) { this.d = d; }
    } });
    t.after(() => {
      if (saved) globalThis.Path2D = saved;
      else Reflect.deleteProperty(globalThis, 'Path2D');
    });
    const paths: string[] = [], translations: number[][] = [];
    const gradient = () => ({ addColorStop() {} });
    const ctx = {
      save() {}, restore() {}, createLinearGradient: gradient, createRadialGradient: gradient,
      translate(...args: number[]) { translations.push(args); },
      scale(...args: number[]) { assert.ok(args.every(Number.isFinite)); },
      fill(path: { d: string }) { paths.push(path.d); },
    };
    const rotated = { yaw: 72, pitch: 48 };
    const offset = backdropOffset(rotated, {});
    assert.deepEqual(offset, { x: -3, y: -3 });
    for (const props of [{ compact: true }, { disableOrbit: true }, { paused: true }, { isoConfig: { ambientMotion: false } }])
      assert.deepEqual(backdropOffset(rotated, props), { x: 0, y: 0 });
    for (const yaw of [-100, 18, 45, 72, 100]) for (const pitch of [0, 20, 30, 48, 90]) {
      const { x, y } = backdropOffset({ yaw, pitch }, {});
      assert.ok(Math.max(Math.abs(x), Math.abs(y)) < (backdropScale - 1) * 50);
      assert.equal(Math.sign(x), Math.sign(45 - yaw));
      assert.equal(Math.sign(y), Math.sign(30 - pitch));
    }
    let count = 0;
    for (const world of ['cream', 'starlight', 'sea', 'sakura_town', 'neon_city', 'sunset_sea', 'misty_forest', 'aurora_snow', 'cloud_sea'])
    for (const exteriorMode of ['world', 'ambient', 'minimal'])
    for (const phase of ['morning', 'day', 'dusk', 'night']) for (const weatherKind of ['clear', 'cloudy', 'rain', 'snow']) {
      const windowScenic = world.includes('_') ? world : 'auto';
      const props = { layoutPreset: 'diorama_living', theme: windowScenic === 'auto' ? world : 'cream', phase, weatherKind,
        paused: weatherKind === 'rain', isoConfig: { windowScenic, exteriorMode, ambientMotion: weatherKind !== 'snow',
          seasonalDecor: phase === 'night' ? 'midautumn' : 'none' } };
      const html = renderToStaticMarkup(createElement(RoomSceneSvg, props));
      const context = [world, exteriorMode, phase, weatherKind].join('/');
      assert.ok(!/NaN|Infinity/.test(html), context);
      count++;
      if (exteriorMode === 'minimal') {
        assert.ok(!html.includes('data-backdrop-scenic'), context);
        continue;
      }
      assert.ok(html.includes('data-backdrop-scenic="' + world + '"'), context);
      assert.equal(html.includes('data-full-moon="true"'), phase === 'night', context);
      assert.equal(/<animate|animation[-:]/.test(html), !props.paused && props.isoConfig.ambientMotion, context);
      paths.length = translations.length = 0;
      drawBackdrop(ctx, 1600, 1200, makeBackdrop(props), offset, 13.72);
      assert.ok(translations.flat().every(Number.isFinite));
      assert.ok(Math.abs(translations[0][0] + 112) < 1e-6 && Math.abs(translations[0][1] + 84) < 1e-6);
      assert.ok(paths.length > 5);
      assert.deepEqual(paths, Array.from(html.matchAll(/<path d="([^"]+)"/g), m => m[1]), context);
    }
    assert.equal(count, 432);
  });

  await t.test('拍立得按脚底投影、呼吸比例和原图宽高合成，失败时还原渲染分辨率', async t => {
    const { capturePhoto } = await server.ssrLoadModule('/src/webui/features/room/diorama/photo.ts');
    const img = { complete: true, naturalWidth: 320, naturalHeight: 640, transform: '呼吸' };
    const stand = { width: '100px', left: '200px', top: '300px', opacity: '1', transform: '站位', querySelector: () => img };
    const host = { clientWidth: 800, clientHeight: 600, parentElement: { querySelector: () => stand } };
    let ratio = 1;
    const canvas = { width: 800, height: 600 };
    const renderer = {
      domElement: canvas, getPixelRatio: () => ratio,
      setPixelRatio(value: number) { ratio = value; canvas.width = 800 * ratio; canvas.height = 600 * ratio; },
    };
    const calls: unknown[][] = [];
    const photo = { width: 0, height: 0, toDataURL: (type: string) => type, getContext: () => context };
    const context = {
      canvas: photo, createLinearGradient: () => ({ addColorStop() {} }), fillRect() {}, save() {}, restore() {},
      drawImage(...args: unknown[]) { calls.push(args); },
      scale(...args: number[]) { calls.push(args); },
      translate(...args: number[]) { calls.push(args); },
    };
    const globals = {
      document: { createElement: () => photo }, getComputedStyle: (element: unknown) => element,
      DOMMatrixReadOnly: class {
        a: number;
        d: number;
        constructor(key: string) { this.a = key === '站位' ? 2 : 1; this.d = key === '站位' ? 2 : 1.01; }
      },
    };
    Object.assign(globalThis, globals);
    t.after(() => { for (const key of Object.keys(globals)) Reflect.deleteProperty(globalThis, key); });
    const frames: number[] = [];
    assert.equal(capturePhoto(host, renderer, ['#fff', '#abc'], () => frames.push(ratio)), 'image/png');
    assert.deepEqual(frames, [2, 1]);
    assert.equal(photo.width, 1600);
    assert.equal(photo.height, 1200);
    assert.deepEqual(calls, [[canvas, 0, 0], [2, 2], [200, 300], [2, 2.02], [img, -25, -94, 50, 100]]);
    calls.length = 0;
    context.fillRect = () => { calls.push(['天空']); };
    const shot = capturePhoto(host, renderer, ['#fff', '#abc'], () => {}, (ctx: unknown, width: number, height: number) => {
      assert.equal(ctx, context);
      calls.push(['画幕', width, height]);
    });
    assert.equal(shot, 'image/png');
    assert.deepEqual(calls.slice(0, 3), [['天空'], ['画幕', 1600, 1200], [canvas, 0, 0]]);
    assert.throws(() => capturePhoto(host, renderer, ['#fff', '#abc'], () => {}, () => { throw Error('画幕失败'); }));
    assert.equal(ratio, 1);
    assert.throws(() => capturePhoto(host, renderer, [], () => { if (ratio > 1) throw Error('渲染失败'); }));
    assert.equal(ratio, 1);
  });

  await t.test('静态雨雪每次失效仅绘一帧，开启动效才续帧', async t => {
    const { createStage } = await server.ssrLoadModule('/src/webui/features/room/Room3dDiorama.tsx');
    const { Studio } = await server.ssrLoadModule('/src/webui/features/room/diorama/kit.ts');
    t.mock.method(Studio.prototype, 'map', () => new Texture());
    let handle = 0, rendered = 0;
    const pending = new Map<number, FrameRequestCallback>();
    const timers = new Map<number, () => void>();
    const photoOps: (string | number[])[] = [];
    const gradient = () => ({ addColorStop() {} });
    const photo = {
      toDataURL: () => 'data:image/png',
      getContext: () => ({
        save() {}, restore() {}, scale() {}, createLinearGradient: gradient, createRadialGradient: gradient,
        translate(x: number, y: number) { photoOps.push([Math.round(x), Math.round(y)]); },
        fillRect() { photoOps.push('天空'); }, fill() { photoOps.push('画幕'); }, drawImage() { photoOps.push('盲盒'); },
      }),
    };
    const globals = {
      Path2D: class {},
      document: Object.assign(new EventTarget(), { createElement: () => photo }), window: Object.assign(new EventTarget(), {
        setTimeout(cb: () => void) { timers.set(++handle, cb); return handle; },
        clearTimeout(id: number) { timers.delete(id); },
      }),
      requestAnimationFrame: (cb: FrameRequestCallback) => { pending.set(++handle, cb); return handle; },
      cancelAnimationFrame: (id: number) => pending.delete(id),
    };
    Object.assign(globalThis, globals);
    const tooltip = { hidden: true, children: [{ textContent: '' }, { textContent: '' }], offsetWidth: 350, offsetHeight: 180, style: { transform: '' } };
    const canvas = Object.assign(new EventTarget(), {
      width: 1600, height: 1200, remove() {}, setPointerCapture() {}, style: { cursor: '' },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1080, height: 810 }),
    });
    const host = Object.assign(new EventTarget(), {
      style: {}, clientWidth: 1080, clientHeight: 810, appendChild() {}, querySelector: () => tooltip,
    });
    const renderer = {
      domElement: canvas, shadowMap: {}, getPixelRatio: () => 1, setPixelRatio() {}, setSize() {}, setRenderTarget() {}, dispose() {},
      render(_: unknown, camera: OrthographicCamera) { if (camera.far === 120) rendered++; },
    };
    function flush() {
      assert.equal(pending.size, 1);
      const [id, draw] = [...pending][0];
      pending.delete(id);
      draw(id * 16);
    }
    let current = { ...homeView };
    const config = { layoutPreset: 'diorama_living', phase: 'night', theme: 'sea', lampOn: true,
      onViewChange(view: typeof homeView) { current = view; },
      isoConfig: { ambientMotion: false }, onFallback: () => assert.fail('场景不应降级') };
    const backdrop = { current: { style: { transform: '' } } };
    const stage = createStage(host, renderer, config, () => {}, backdrop);
    t.after(() => {
      stage.dispose();
      for (const k of Object.keys(globals)) Reflect.deleteProperty(globalThis, k);
    });
    stage.init();
    const clicks: string[] = [];
    const tea = { ...config, layoutPreset: 'diorama_tatami', weatherKind: 'clear',
      onPick3d: (hit: { furnitureKey: string }) => clicks.push(hit.furnitureKey) };
    stage.update(tea);
    flush();
    assert.equal(current.zoom, .89);
    stage.update({ ...tea, isoConfig: { exteriorMode: 'ambient' } });
    flush();
    assert.ok(current.zoom > .89 && current.zoom < 1);
    const minimal = { ...tea, isoConfig: { exteriorMode: 'minimal', ambientMotion: false } };
    stage.update(minimal);
    flush();
    assert.equal(stage.capture(), 'data:image/png');
    assert.deepEqual(photoOps, ['天空', '盲盒']);
    photoOps.length = 0;
    assert.equal(current.zoom, 1);
    stage.reset('window');
    flush();
    const closeup = { ...current };
    stage.update(tea);
    flush();
    assert.deepEqual(current, closeup);
    for (const [deltaY, limit] of [[5000, .68], [-5000, 2.65]]) {
      host.dispatchEvent(Object.assign(new Event('wheel'), { deltaY, deltaMode: 0 }));
      flush();
      assert.equal(current.zoom, limit);
    }
    canvas.dispatchEvent(new Event('dblclick'));
    flush();
    assert.deepEqual(current, { ...dioramaHomeView(), aspect: 4 / 3 });
    const [x, y] = cameraFrame(dioramaHomeView()).project([-1.23, .75, .87]);
    const pointer = (type: string, offset = 0) => canvas.dispatchEvent(Object.assign(new Event(type), {
      clientX: 10.8 * x + offset, clientY: 8.1 * y, button: 0, pointerType: 'mouse', pointerId: 1, isPrimary: true,
    }));
    const hover = () => {
      pointer('pointermove');
      for (const [id, cb] of timers) { timers.delete(id); cb(); }
      assert.equal(canvas.style.cursor, 'pointer');
      assert.equal(tooltip.hidden, false);
      assert.match(tooltip.children[0].textContent, /暖被炉/);
      assert.match(tooltip.children[1].textContent, /^点击/);
      assert.match(tooltip.style.transform, /^translate/);
      assert.equal(pending.size, 0);
    };
    hover();
    pointer('pointerdown');
    assert.equal(tooltip.hidden, true);
    pointer('pointerup');
    assert.deepEqual(clicks, ['kotatsu']);
    hover();
    pointer('pointerleave');
    assert.equal(canvas.style.cursor, '');
    hover();
    stage.update({ ...tea, aiming: 'surface' });
    assert.equal(tooltip.hidden, true);
    flush();
    stage.update(tea);
    flush();
    hover();
    stage.update({ ...tea, interactiveDisabled: true });
    assert.equal(tooltip.hidden, true);
    flush();
    stage.update(tea);
    hover();
    pointer('pointerdown');
    pointer('pointermove', 12);
    pointer('pointerup', 12);
    assert.equal(tooltip.hidden, true);
    assert.deepEqual(clicks, ['kotatsu']);
    flush();
    const centered = 'translate3d(0%, 0%, 0) scale(1.08)';
    assert.equal(backdrop.current.style.transform, centered);
    stage.update({ ...tea, isoConfig: {} });
    pointer('pointerdown');
    canvas.dispatchEvent(Object.assign(new Event('pointermove'), { clientX: -900, clientY: 1300, pointerId: 1 }));
    pointer('pointerup');
    for (let i = 0; i < 45; i++) flush();
    assert.equal(current.yaw, 72);
    assert.equal(current.pitch, 48);
    assert.equal(backdrop.current.style.transform, 'translate3d(-3%, -3%, 0) scale(1.08)');
    assert.equal(stage.capture(), 'data:image/png');
    assert.deepEqual(photoOps.slice(0, 3), ['天空', [-112, -84], '画幕']);
    assert.equal(photoOps.at(-1), '盲盒');
    stage.update({ ...tea, isoConfig: {}, disableOrbit: true });
    assert.equal(backdrop.current.style.transform, centered);
    stage.update(tea);
    flush();
    assert.equal(backdrop.current.style.transform, centered);
    for (const weatherKind of ['rain', 'snow', 'clear']) {
      const props = weatherKind === 'clear'
        ? { ...config, weatherKind, layoutPreset: 'diorama_terrace', isoConfig: { ambientMotion: false, windowScenic: 'sakura_town' } }
        : { ...config, weatherKind };
      stage.update(props);
      const before = rendered;
      flush();
      assert.equal(rendered, before + 1);
      assert.equal(pending.size, 0);
      stage.update({ ...props });
      assert.equal(pending.size, 0);
      stage.reset('window');
      flush();
      assert.equal(pending.size, 0);
      stage.update({ ...props, burst: { id: 4, kind: 'heart', pos: [0, 1, 0] } });
      assert.equal(pending.size, 0);
      stage.update({ ...props, isoConfig: { ...props.isoConfig, ambientMotion: true } });
      flush();
      assert.equal(pending.size, 1);
      Object.assign(document, { hidden: true });
      document.dispatchEvent(new Event('visibilitychange'));
      assert.equal(pending.size, 0);
      Object.assign(document, { hidden: false });
      document.dispatchEvent(new Event('visibilitychange'));
      assert.equal(pending.size, 1);
      stage.update(props);
      flush();
      assert.equal(pending.size, 0);
    }
  });
  for (const type of ['bedroom', 'living']) {
    const render = (props: object) => renderToStaticMarkup(createElement(RoomSceneSvg, {
      layoutPreset: 'diorama_' + type, theme: 'sea', phase: 'morning', weatherKind: 'clear', lampOn: false, ...props,
    }));
    assert.match(render({}), /cw-room-3d is-interactive/);
    assert.doesNotMatch(render({ disableOrbit: true }), /is-interactive/);
    assert.doesNotMatch(render({ compact: true }), /is-interactive|3D 盲盒/);
    assert.ok(render({ enable3d: false, compact: true }).includes('data-layout="diorama_' + type + '"'));
    assert.doesNotMatch(render({ customBgDataUrl: 'data:image/png;base64,YQ==' }), /cw-room-3d|data-layout/);
  }
});
