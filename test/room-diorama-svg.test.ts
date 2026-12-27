import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Children, createElement, isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { Vector3 } from 'three';
import { defaultSize, itemKinds } from '../src/room/blueprint.ts';
import { anchorPercent, cameraFrame, dioramaHomeView, homeView, roomComposition } from '../src/room/diorama.ts';
import { roomModels, type DioramaLayout, type RoomVector } from '../src/room/types.ts';
import { homeFrame, project, surfaceMatrix } from '../src/webui/features/room/dioramaSvg/math.ts';

const layouts: Record<DioramaLayout, string[]> = {
  diorama_bedroom: ['bed', 'desk', 'sofa', 'bookshelf'],
  diorama_living: ['tea', 'sofa', 'desk', 'bookshelf'],
  diorama_lounge: ['media', 'kitchen', 'dining', 'sofa'],
  diorama_terrace: ['telescope', 'greenhouse', 'swing', 'dining'],
  diorama_tatami: ['kotatsu', 'shishiodoshi', 'desk'],
};
const presets = Object.keys(layouts) as DioramaLayout[];
const seasons = ['spring', 'summer', 'autumn', 'winter', 'festive', 'christmas', 'newyear', 'midautumn',
  'halloween', 'qingming', 'dragonboat', 'qixi', 'winter_solstice'];
const live = {
  dining: { active: true, stage: 'cooking', leftoverCount: 1 },
  letters: { unreadCount: 2, dueCapsuleCount: 1 },
  focus: { active: true, mode: 'focus' }, outing: { active: true, unplacedKeepsakeCount: 1 },
};
const scenes = ['auto', 'sakura_town', 'neon_city', 'sunset_sea', 'misty_forest', 'aurora_snow', 'cloud_sea'];
const defaults = { theme: 'cream', phase: 'day', weatherKind: 'clear', lampOn: true, layoutPreset: 'diorama_bedroom' };

test('贴面矩阵对齐墙面、桌面和斜面三个控制点，任意旋转均保留中心', () => {
  const f = cameraFrame();
  const pos: RoomVector = [1.02, .93, -2.34];
  const normals: RoomVector[] = [[1, 0, 0], [0, 0, 1], [0, 1, 0], [.4, .93, -.35]];
  for (const normal of normals) for (const angle of [-360, -36, 0, 45, 90, 173]) {
    const matrix = surfaceMatrix(f, pos, normal, 1.7, .8, angle);
    const values = matrix.slice(7, -1).split(' ').map(Number);
    assert.equal(values.length, 6);
    assert.ok(values.every(Number.isFinite));
    const [a, b, c, d, e, g] = values;
    const n = new Vector3(...normal).normalize();
    const right = new Vector3(...(n.y > .98 ? [0, 0, -1] : [0, 1, 0])).cross(n).normalize()
      .applyAxisAngle(n, -angle * Math.PI / 180);
    const up = n.clone().cross(right);
    for (const [u, v] of [[0, 0], [0, 1], [1, 0], [1, 1], [.5, .5]]) {
      const p = new Vector3(...pos).addScaledVector(right, 1.7 * (u - .5)).addScaledVector(up, .8 * (.5 - v));
      const [x, y] = project(f, p.toArray());
      assert.ok(Math.hypot(a * u + c * v + e - x, b * u + d * v + g - y) < 1e-8);
    }
  }
});

test('同源轻画与实时盲盒', async t => {
  const server = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => server.close());
  const root = '/src/webui/features/room/';
  const { RoomDioramaSvg } = await server.ssrLoadModule(root + 'dioramaSvg/RoomDioramaSvg.tsx');
  const { RoomSceneSvg, projector } = await server.ssrLoadModule(root + 'RoomSceneSvg.tsx');
  const render = (props: object, entry = RoomDioramaSvg) =>
    renderToStaticMarkup(createElement(entry, { ...defaults, ...props }));

  await t.test('五套盲盒和非标准尺寸蓝图的脚底、热点、缩放对齐默认镜头', () => {
    for (const layoutPreset of presets) for (const roomSize of [defaultSize, { width: 6.7, depth: 9.1, height: 3.8 }])
    for (const exteriorMode of ['world', 'minimal', 'ambient', undefined] as const) {
      const props = { layoutPreset, isoConfig: { exteriorMode, customBlueprint: { roomSize, items: [] } } };
      const layout = roomComposition(layoutPreset, props.isoConfig);
      const home = dioramaHomeView(props.isoConfig);
      const frame = cameraFrame(home, roomSize, 4 / 3);
      const light = homeFrame(roomSize, props.isoConfig);
      const svg = projector(props, { ...homeView, yaw: 25, zoom: 1.9, aspect: 2 }, true);
      const webgl = projector(props, home, false);
      const sticker = { x: 21, y: 69, scale: 1.5 };
      assert.deepEqual(svg(sticker), webgl(sticker));
      assert.ok(Math.abs(svg(sticker).x - (50 - 29 * home.zoom)) < .01);
      for (const [key, pos3d] of Object.entries(layout.plan.anchors)) {
        const [x, y] = anchorPercent(layout.living, key, layout.lounge, layout.terrace, layout.tatami);
        const tuned = svg({ x: x + 3, y: y - 5, scale: 1 }, key);
        const [baseX, baseY] = frame.project(pos3d);
        assert.ok(Math.hypot((tuned.x - baseX) / home.zoom - 3, (tuned.y - baseY) / home.zoom + 5) < .01);
        for (const point of [{ x, y, scale: .7 }, { x: 18, y: 76, pos3d, scale: 1.28 }]) {
          const result = svg(point, key);
          const [sx, sy] = frame.project(pos3d);
          assert.deepEqual(result, webgl(point, key));
          assert.ok(Math.hypot(sx - result.x, sy - result.y) < .01);
          const [u, v] = project(light, pos3d);
          assert.ok(Math.hypot(u / 8 - sx, v / 6 - sy) < .01);
          assert.equal(result.scale, point.scale * home.zoom);
        }
      }
    }
  });

  await t.test('切换入口、独立等轴测、平面预设及自定义底图保持隔离', () => {
    const toggle = { onSwitch3d() {} };
    assert.match(render(toggle, RoomSceneSvg), /切为 2.5D 轻画/);
    assert.match(render({ ...toggle, enable3d: false }, RoomSceneSvg), /2.5D 同款轻画.*切回真 3D/);
    const bg = { customBgDataUrl: 'data:image/png;base64,YQ==' };
    for (const props of [bg, ...['iso_bedroom', 'iso_living', 'bedroom', 'living', 'blank'].map(layoutPreset => ({ layoutPreset }))]) {
      const html = render({ ...toggle, ...props }, RoomSceneSvg);
      assert.equal(render({ ...toggle, ...props, enable3d: false }, RoomSceneSvg), html);
      assert.doesNotMatch(html, /cw-room-diorama-svg|cw-room-3d/);
    }
  });

  await t.test('挂画、贴面、立牌、三层藏品与抽屉，首页不再生成重复图层', async () => {
    const src = 'data:image/png;base64,YQ==';
    const objects3d = ['surface', 'standee', 'cabinet', 'cabinet', 'cabinet', 'cabinet', 'cabinet'].map((mode, i) => ({
      id: 'o' + i, visible: true, label: '小熊', x: 19, y: 29, scale: 1, zIndex: 5,
      model3d: i === 1 ? 'plush_bear_3d' : undefined,
      placement3d: { mode, pos: [-4.17, 1.8, 1.2], normal: [1, 0, 0], rotY: 17, shelfIndex: i % 3, storedInCabinet: i === 6 },
    }));
    const html = render({ frameDataUrl: src, objects3d, objectImages: { o0: src } });
    assert.equal(html.split(src).length, 3);
    assert.match(html, /data-model="plush_bear_3d"/);
    assert.match(html, /transform="matrix\([^)]+\)" data-object="o0"/);
    for (const i of [0, 1, 2]) assert.ok(html.includes('data-shelf="' + i + '"'));
    assert.ok(html.lastIndexOf('data-glass="cabinet"') > html.lastIndexOf('data-mode="cabinet"'));
    assert.ok(!html.includes('data-object="o6"'));
    const { NowRoom } = await server.ssrLoadModule('/src/webui/features/now/NowRoom.tsx');
    const preview = { ...defaults, props: [{ ...objects3d[0], imageDataUrl: src }], spriteDataUrl: 'other' };
    const mini = render({ preview, enable3d: false }, NowRoom);
    assert.equal(mini.split(src).length, 2);
    assert.ok(mini.includes('data-object="o0"') && mini.includes('width:17%'));
  });

  const { props3d } = await server.ssrLoadModule(root + 'Room3dPropCatalog.ts');
  const models = roomModels.map((model3d, i) => ({
    ...props3d[i], model3d, visible: true, id: 'model-' + i,
    placement3d: { mode: 'standee', pos: [0, .06, 0], rotY: 35 },
  }));

  await t.test('28 款模型逐件投影，独立网格带物件标记，玻璃与发光材质保留', () => {
    assert.equal(models.length, 28);
    for (const obj of models) {
      const html = render({ objects3d: [obj], onPick3d() {}, isoConfig: {
        seasonalDecor: 'none', customBlueprint: { roomSize: defaultSize, items: [], basePreset: 'empty' },
      } });
      const tag = 'data-object="' + obj.id + '" data-model="' + obj.model3d + '"';
      const meshes = html.split(tag).slice(1);
      assert.ok(meshes.length >= 4, obj.model3d);
      assert.ok(meshes.filter((part: string) => /<(ellipse|path|polygon|polyline)\b/.test(part)).length >= 3, obj.model3d);
      assert.ok(!html.includes(obj.icon) && !html.includes('<text') && !/NaN|Infinity|fill="#000000"/.test(html), obj.model3d);
      assert.ok(meshes.some((part: string) => part.split('>')[0].includes('pointer-events:visiblePainted')));
      if (['snow_globe_3d', 'whale_tank_3d', 'moss_terrarium_3d', 'wish_jar_3d'].includes(obj.model3d)) {
        assert.ok(html.includes('data-glass="' + obj.model3d + '"'));
        assert.doesNotMatch(html, /data-glass="[^"]+"[^>]*visiblePainted/);
      }
      if (['neon_sign_3d', 'star_lamp_3d'].includes(obj.model3d)) assert.match(html, /data-emissive="true"/);
      if (obj.model3d === 'vinyl_player_3d') assert.match(html, /data-particle="note"/);
      if (obj.model3d === 'hotpot_table_3d' || obj.model3d === 'coffee_maker_3d') assert.match(html, /data-particle="steam"/);
    }
  });

  await t.test('五户型 × 十三时节同时展示七种活态道具，静态首帧保留粒子', () => {
    let count = 0;
    for (const layoutPreset of presets) for (const seasonalDecor of seasons) {
      const motion = count % 2 === 0;
      const html = render({ layoutPreset, live, phase: 'night', onPick3d() {},
        ceilingLightOn: count % 3 === 0, isoConfig: { seasonalDecor, ambientMotion: motion } });
      const context = layoutPreset + '/' + seasonalDecor;
      assert.ok(html.split('data-season="' + seasonalDecor + '"').length > 5, context);
      for (const key of [...layouts[layoutPreset], 'cabinet']) assert.ok(html.includes('data-furniture="' + key + '"'), context + key);
      for (const action of ['dining', 'letters', 'leftover', 'focus', 'outing', 'cabinet_new']) {
        assert.ok(html.includes('data-live="' + action + '"'), context + action);
      }
      for (const part of ['mail', 'capsule', 'stove']) assert.ok(html.includes('data-live-part="' + part + '"'), context + part);
      assert.match(html, /出门啦/);
      assert.match(html, /data-particle="steam"/);
      if (seasonalDecor === 'spring') assert.match(html, /data-particle="petal"/);
      if (seasonalDecor === 'festive') assert.match(html, />福<\/text>/);
      if (layoutPreset === 'diorama_terrace') assert.match(html, /data-particle="firefly"/);
      assert.ok(!/NaN|Infinity|url\(#[^)]*undefined\)/.test(html), context);
      if (!motion) assert.doesNotMatch(html, /<animate|class="cw-svg-|animation-delay/);
      else for (const name of ['flame', 'pulse', 'steam', 'float', 'sway']) assert.ok(html.includes('cw-svg-' + name), context + name);
      count++;
    }
    assert.equal(count, 65);
  });

  await t.test('真实网格点击归属与三维名牌一致，玻璃、阴影和禁用模式不拦截点击', async () => {
    const { rooms } = await server.ssrLoadModule(root + 'dioramaSvg/rooms.ts');
    const { hoverTip } = await server.ssrLoadModule(root + 'diorama/interaction.ts');
    const { resolveHit } = await server.ssrLoadModule(root + 'diorama/placement.ts');
    const objects3d = ['snow_globe_3d', 'guitar_3d', 'whale_tank_3d'].map((id, shelfIndex) => ({
      ...models.find(m => m.model3d === id), placement3d: { mode: 'cabinet', shelfIndex, pos: [0, 0, 0] },
    }));
    const props = { ...defaults, objects3d, live, isoConfig: { seasonalDecor: 'none' } };
    const both = { cabinet: true, furnitureKey: 'desk', liveAction: 'cabinet_new' };
    const surface = { pos: [0, 1, 0], normal: [0, 1, 0] };
    const target = (data: object) => resolveHit(data, surface.pos, surface.normal);
    assert.deepEqual(target({ ...both, objectId: '收藏' }), { ...surface, cabinet: false, objectId: '收藏' });
    assert.equal(target(both).liveAction, 'cabinet_new');
    assert.equal(target({ cabinet: true, furnitureKey: 'desk' }).furnitureKey, undefined);
    const names = new Set<string>();
    const onPick3d = (hit: object) => names.add(hoverTip(hit, props).join(' · '));
    function visit(nodes: ReactNode) {
      Children.forEach(nodes, node => {
        if (!isValidElement<Record<string, any>>(node)) return;
        const p = node.props;
        if (p['data-glass'] || p['data-particle'] || p.fill?.endsWith('shade)')) assert.ok(!p.onClick);
        if (p.onClick) {
          assert.equal(p.style.pointerEvents, 'visiblePainted');
          assert.equal(p.style.cursor, 'pointer');
          p.onClick();
        }
        visit(p.children);
      });
    }
    for (const state of [live, undefined]) visit(rooms({ ...props, live: state, onPick3d }, 'svg').nodes);
    for (const name of ['🔮 雪花水晶球 · 点击摇起漫天雪花 · 邀她赏雪', '💌 未读来信 · 点击拆阅未读来信',
      '⏳ 到期时光胶囊 · 点击查看到期胶囊', '🛏️ 软床 · 点击唤她过来小憩',
      '✨ 展示柜新拾物 · 点击打开珍藏展示柜', '✨ 珍藏展示柜 · 点击打开珍藏展示柜']) assert.ok(names.has(name), name);
    const html = render({ ...props, onPick3d });
    for (let i = 0; i < 3; i++) assert.ok(html.includes('data-mode="cabinet" data-shelf="' + i + '"'));
    assert.ok(html.indexOf('data-glass="cabinet"') > html.lastIndexOf('data-mode="cabinet"'));
    assert.match(html, /cw-room-tooltip/);
    for (const mode of [{ compact: true }, { disableOrbit: true }, { paused: true }, { aiming: 'surface' }]) {
      assert.doesNotMatch(render({ ...props, onPick3d, ...mode }), /visiblePainted|cw-room-tooltip|tabindex="0"/i);
    }
  });

  await t.test('蓝图全物件、家具隐藏、无动效与季节', () => {
    const customBlueprint = { roomSize: { width: 7, depth: 6, height: 4 }, basePreset: 'empty',
      palette: { skyTop: '#abcfed' }, items: itemKinds.map((kind, i) => ({
        kind, id: 'bp' + i, pos: [i % 5 - 2, 0, Math.floor(i / 5) - 2], rotY: 36, size: [.78, 1.2, .77],
      })) };
    const html = render({ isoConfig: { customBlueprint, ambientMotion: false, seasonalDecor: 'none' } });
    for (const kind of itemKinds) assert.ok(html.includes('data-blueprint="' + kind + '"'), kind);
    assert.ok(html.includes('#abcfed'));
    assert.doesNotMatch(html, /NaN|Infinity|<animate/);
    for (const layoutPreset of presets) {
      const hiddenFurniture = [...layouts[layoutPreset], 'cabinet', 'lamp', 'plant'];
      const off = render({ layoutPreset, phase: 'night', weatherKind: 'snow',
        isoConfig: { hiddenFurniture, seasonalDecor: 'christmas', ambientMotion: false } });
      assert.ok(off.includes('data-season="christmas"'));
      assert.doesNotMatch(off, /<animate/);
      for (const key of hiddenFurniture) assert.ok(!off.includes('data-furniture="' + key + '"'), layoutPreset + key);
    }
  });

  await t.test('屋外九种配色与三种模式分层，窗景和室内始终在后景之前', async () => {
    const { rooms } = await server.ssrLoadModule(root + 'dioramaSvg/rooms.ts');
    const { scenicSky } = await server.ssrLoadModule(root + 'diorama/scenic.ts');
    let count = 0;
    for (const layoutPreset of presets) for (const scene of ['cream', 'starlight', 'sea', ...scenes.slice(1)])
    for (const exteriorMode of ['world', 'ambient', 'minimal']) {
      const windowScenic = scene.includes('_') ? scene : 'auto';
      const props = { ...defaults, layoutPreset, theme: scene.includes('_') ? 'cream' : scene, phase: 'night',
        weatherKind: 'rain', isoConfig: { windowScenic, exteriorMode, ambientMotion: false, seasonalDecor: 'none' } };
      const view = rooms(props, 'test');
      assert.equal(view.backdrop.length > 0, exteriorMode === 'world');
      if (windowScenic !== 'auto' && exteriorMode !== 'minimal') {
        assert.deepEqual([view.skyTop, view.skyBottom], scenicSky(windowScenic, props));
      } else assert.deepEqual([view.skyTop, view.skyBottom], ['#212958', '#7c8ed4']);
      const html = render(props);
      assert.ok(html.includes('data-exterior-mode="' + exteriorMode + '"'));
      assert.equal(html.includes('data-background-dust'), exteriorMode !== 'minimal');
      assert.equal(html.includes('data-exterior-layer'), exteriorMode === 'world');
      if (exteriorMode === 'world') {
        assert.ok(html.indexOf('data-exterior-layer="back"') < html.indexOf('data-scenic='));
        assert.ok(html.includes('pointer-events="none" data-exterior-layer="back"'));
        assert.ok(html.includes('data-particle="rain"'));
      }
      assert.doesNotMatch(html, /NaN|Infinity|<animate|class="cw-svg-|animation-delay/);
      count++;
    }
    assert.equal(count, 135);
    const paused = render({ paused: true, isoConfig: { windowScenic: 'cloud_sea' } });
    assert.doesNotMatch(paused, /<animate|class="cw-svg-/);
    assert.match(render({ isoConfig: { windowScenic: 'cloud_sea' } }), /cw-svg-windmill/);
    assert.match(render({ isoConfig: { exteriorMode: 'minimal' } }), /data-beam="day"/);
  });

  await t.test('九套画幕 × 三档屋外 × 四时段 × 四天气，迷你橱窗和中秋满月同源', () => {
    let count = 0;
    for (const world of ['cream', 'starlight', 'sea', ...scenes.slice(1)])
    for (const exteriorMode of ['world', 'ambient', 'minimal'])
    for (const phase of ['morning', 'day', 'dusk', 'night']) for (const weatherKind of ['clear', 'cloudy', 'rain', 'snow']) {
      const windowScenic = world.includes('_') ? world : 'auto';
      const compact = weatherKind === 'rain';
      const paused = weatherKind === 'cloudy';
      const isoConfig = { windowScenic, exteriorMode, ambientMotion: weatherKind !== 'snow' };
      const html = render({ theme: windowScenic === 'auto' ? world : 'cream', phase, weatherKind, isoConfig,
        enable3d: false, compact, paused, roomDate: '2026-09-25' }, RoomSceneSvg);
      const context = [world, exteriorMode, phase, weatherKind].join('/');
      assert.ok(!/NaN|Infinity/.test(html), context);
      const start = html.indexOf('data-backdrop-scenic="' + world + '"');
      assert.equal(start >= 0, exteriorMode !== 'minimal', context);
      assert.equal(html.includes('data-full-moon="true"'), exteriorMode !== 'minimal', context);
      if (exteriorMode === 'minimal') assert.ok(!html.includes('data-backdrop-scenic'), context);
      else {
        const dust = html.indexOf('data-background-dust');
        assert.ok(dust > start && html.includes('pointer-events="none" data-backdrop-scenic'), context);
        if (exteriorMode === 'world') assert.ok(html.indexOf('data-exterior-layer="back"') > dust, context);
        const layer = html.slice(start, dust);
        assert.equal(/<animate|animation[-:]/.test(layer), !compact && !paused && isoConfig.ambientMotion, context);
      }
      count++;
    }
    assert.equal(count, 432);
  });

  await t.test('五户型 × 七窗景 × 四时段 × 四天气服务端渲染', () => {
    let count = 0;
    for (const layoutPreset of presets) for (const windowScenic of scenes)
      for (const phase of ['morning', 'day', 'dusk', 'night']) for (const weatherKind of ['clear', 'cloudy', 'rain', 'snow']) {
        const isoConfig = { windowScenic, seasonalDecor: 'none', windowStyle: ['arch', 'bay', 'grid'][count % 3] };
        const html = render({ layoutPreset, phase, weatherKind, isoConfig, ceilingLightOn: count % 2 === 0 });
        const context = [layoutPreset, windowScenic, phase, weatherKind].join('/');
        assert.ok(!/NaN|Infinity/.test(html) && html.includes('viewBox="0 0 800 600"'), context);
        assert.ok(html.includes('data-scenic="' + windowScenic + '"') && html.includes('<animate'), context);
        for (const key of [...layouts[layoutPreset], 'cabinet']) assert.ok(html.includes('data-furniture="' + key + '"'), context + '/' + key);
        count++;
      }
    assert.equal(count, 560);
  });
});
