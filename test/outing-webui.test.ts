import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { BUILTIN_OUTING_PLACES } from '../src/outing/presets.ts';
import {
  actionBasketReducer, initialActionBasket,
  departureMode, editorHours, focusOutingDialog, giftCategories, mergePoiPhotos, interactionText, localDateTime, localMinute, mapOffset, mapPosition, mergeNearby, pageGroups, panCenter, postcardSummary,
  radarPosition, routeText, tripDay, tripTime,
} from '../src/webui/features/outing/presentation.ts';

test('城中实况按同行状态渲染，独行只读足迹和旅拍，汇合后开放面对面互动和续逛', async (t) => {
  const root = realpathSync.native(fileURLToPath(new URL('..', import.meta.url)));
  const server = await createServer({
    root,
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  t.after(() => server.close());
  const { City } = await server.ssrLoadModule('/src/webui/features/outing/City.tsx');
  const place = BUILTIN_OUTING_PLACES.find((p) => p.id === 'aquarium')!;
  const at = Date.now();
  const render = (companion: string) => renderToStaticMarkup(createElement(City, {
    builtins: { room: true }, petName: '小温',
    data: {
      places: [], roomsSummary: [{ id: 'main', name: '小屋' }], ownerName: '小满',
      session: {
        id: 'trip', place, placeName: place.name, companion, startedAt: at, timePhase: 'morning',
        visited: [{ spot: '水母厅', note: '一片小伞', at }], keepsakes: [{ name: '蓝玻璃珠' }],
        photos: [{ id: 'photo', galleryId: 'gallery', at, angle: '水母' }],
        interactions: [
          { id: 'a', kind: 'say', by: 'companion', at, text: '这里好漂亮' },
          { id: 'b', kind: 'photo', by: 'companion', at, galleryId: 'gallery', text: '水母' },
        ],
      },
    },
  }));
  const solo = render('');
  const pair = render('小满');
  for (const label of ['独行实况 · 深海海洋馆', '她正独自逛着', '她的沿途动态', '轻轻唤她继续逛', '中途加入同行', '请她亲笔写手账收尾', '直接代她收好手账']) {
    assert.ok(solo.includes(label) && !pair.includes(label), label);
  }
  for (const label of ['双人同游', '随手拾起', '逛逛角落', '动作篮', '对她说一句', '夸夸这张', '请她亲笔写手账感言和明信片', '请她收尾回家', '离开这站 · 问她接着逛']) {
    assert.ok(pair.includes(label) && !solo.includes(label), label);
  }
  for (const html of [solo, pair]) {
    for (const label of ['水母厅', '一片小伞', '蓝玻璃珠', '这里好漂亮', '取消封面', '挂小房间']) {
      assert.ok(html.includes(label), label);
    }
    assert.equal(html.match(/挂小房间/g)?.length, 1);
  }
});

test('动作篮默认收起，选择后收起并保留胶囊，连续管理自定义动作时保持展开', () => {
  assert.deepEqual(initialActionBasket, { open: false, action: '' });
  const opened = actionBasketReducer(initialActionBasket, { type: 'toggle' });
  assert.equal(opened.open, true);
  const selected = actionBasketReducer(opened, { type: 'select', item: '牵住她的手' });
  assert.deepEqual(selected, { open: false, action: '牵住她的手' });
  assert.deepEqual(actionBasketReducer(selected, { type: 'clear' }), initialActionBasket);
  const editing = actionBasketReducer(selected, { type: 'toggle' });
  assert.deepEqual(actionBasketReducer(editing, { type: 'close' }), selected);
  const saved = actionBasketReducer(editing, { type: 'save', item: '分一颗糖' });
  assert.deepEqual(saved, { open: true, action: '分一颗糖' });
  assert.deepEqual(actionBasketReducer(saved, { type: 'delete', item: '分一颗糖' }), opened);
  assert.deepEqual(actionBasketReducer(saved, { type: 'select', item: '分一颗糖' }), { open: false, action: '分一颗糖' });
});

test('旧实景只在开闭时间均为零时回填首个营业时段，不改动原记录', () => {
  const hours = { open: '00:00', close: '00:00' };
  const geoMeta = { businessHours: '每天 9：30–12：30，14:00-20:00' };
  assert.deepEqual(editorHours({ hours, geoMeta }), { open: '09:30', close: '12:30' });
  assert.deepEqual(editorHours({ hours, geoMeta: { businessHours: '暂停营业' } }), hours);
  for (const custom of [{ open: '00:00', close: '13:00' }, { open: '21:00', close: '00:00' }]) {
    assert.deepEqual(editorHours({ hours: custom, geoMeta }), custom);
  }
  assert.deepEqual(editorHours(), hours);
});

test('默认同游且一定通知，只有独行明确勾选静默才关闭通知', () => {
  assert.deepEqual(departureMode(' 阿温 '), { companion: '阿温', notify: true });
  assert.deepEqual(departureMode('', true, '  '), { companion: '主人', notify: true });
  assert.deepEqual(departureMode('阿温', true, ' 小满 ', true), { companion: '小满', notify: true });
  assert.deepEqual(departureMode('阿温', false, '小满'), { companion: '', notify: true });
  assert.deepEqual(departureMode('阿温', false, '', true), { companion: '', notify: false });
});

test('拖动底图反算墨卡托中心，缩放预览期间平移与逆向投影保持一致', () => {
  const bounds = { minLat: 30, maxLat: 32, minLon: 120, maxLon: 122 };
  const origin = { latitude: 31, longitude: 121 };
  const center = panCenter(origin, bounds, 0.25, 0.4, 2);
  assert.equal(center.longitude, 120.75);
  assert.ok(center.latitude > 31.39 && center.latitude < 31.41);
  const offset = mapOffset(origin, center, bounds);
  assert.equal(offset.x, 0.125);
  assert.ok(Math.abs(offset.y - 0.2) < 1e-10);
});

test('手账使用本地分钟和出发日分组，组合互动保留动作和话语', () => {
  const startedAt = new Date(2026, 11, 20, 22, 9, 1).getTime();
  const endedAt = new Date(2026, 11, 20, 22, 53, 59).getTime();
  const tomorrow = new Date(2026, 11, 21, 0, 7).getTime();
  const trip = { startedAt, endedAt, visitCount: 2 };
  assert.equal(localMinute(startedAt), '22:09');
  assert.equal(localDateTime(endedAt), '2026-12-20 22:53');
  assert.equal(tripTime(trip), '2026-12-20 22:09–22:53 · 第 2 次来');
  assert.equal(tripTime({ ...trip, endedAt: startedAt + 30000 }), '2026-12-20 22:09 · 第 2 次来');
  assert.equal(tripTime({ ...trip, endedAt: tomorrow }), '2026-12-20 22:09–2026-12-21 00:07 · 第 2 次来');
  assert.equal(interactionText({ kind: 'combo', action: '牵住她的手', text: '看那边' }), '牵住她的手 · 「看那边」');
  assert.equal(interactionText({ kind: 'action', text: '凑近一起看' }), '凑近一起看');
  assert.equal(interactionText({ kind: 'say', text: '看到了！' }), '「看到了！」');
  const items = [{ startedAt }, { startedAt: tomorrow }, { startedAt: endedAt }];
  assert.deepEqual(pageGroups(items, tripDay, 1, 8), [
    { label: '2026-12-20', rows: [items[0], items[2]], offset: 0, total: 2 },
    { label: '2026-12-21', rows: [items[1]], offset: 0, total: 1 },
  ]);
});

test('街区底图按边界定位，追加附近分页保留原有顺序且不重复', () => {
  const bounds = { minLat: -1, maxLat: 1, minLon: 100, maxLon: 102 };
  assert.deepEqual(mapPosition(bounds, { latitude: 1, longitude: 100 }), { left: '0%', top: '0%' });
  assert.deepEqual(mapPosition(bounds, { latitude: 0, longitude: 101 }), { left: '50%', top: '50%' });
  assert.equal(mapPosition(bounds, { latitude: -2, longitude: 101 }), undefined);
  const old = [{ id: 'b' }, { id: 'a' }];
  assert.deepEqual(mergeNearby(old, [{ id: 'a' }, { id: 'c' }, { id: 'c' }]), [...old, { id: 'c' }]);
});

test('漫游摘要按初次到访顺序保留真实角落，移除空行和重复感言', () => {
  const spots = [' 海底隧道 ', '水母厅', '海底隧道', '', '珊瑚礁窗'];
  assert.equal(routeText(spots.map((spot) => ({ spot }))), '海底隧道 → 水母厅 → 珊瑚礁窗');
  const note = '初雪\n一起回家。';
  assert.equal(postcardSummary('我写下了「一起回家。」。好喜欢今天。', note), '好喜欢今天。');
  assert.equal(postcardSummary('清晨\n我写下了「一起回家。」路灯亮了。', note), '清晨\n路灯亮了。');
  assert.equal(postcardSummary(note, note), '');
  assert.equal(postcardSummary('一起回家。\n\n清晨', note), '清晨');
  assert.equal(postcardSummary('给下次的我', ''), '给下次的我');
});

test('周边方位图北上东右，距离与半径成正比，锚点重合时仍可定位', () => {
  const anchor = { label: '起点', latitude: 0, longitude: 0 };
  const points = [
    [1, 0, 0, -66], [-1, 0, 0, 66], [0, 1, 66, 0], [0, -1, -66, 0],
  ];
  for (const [latitude, longitude, x, y] of points) {
    const point = radarPosition(anchor, { latitude, longitude, distanceM: 500 }, 1000);
    assert.ok(Math.abs(point.x - x) < 1e-8 && Math.abs(point.y - y) < 1e-8);
  }
  const center = radarPosition(anchor, { ...anchor, distanceM: 0 }, 1000);
  assert.equal(Math.hypot(center.x, center.y), 0);
});

test('分组分页在主题交错及跨页时不漏项、不重复，平铺保留原顺序', () => {
  const items = Array.from({ length: 27 }, (_, i) => i);
  const pages = [1, 2, 3].map((page) => pageGroups(items, (n) => String(n % 2), page, 12));
  assert.deepEqual(pages.map((groups) => groups.flatMap((g) => g.rows).length), [12, 12, 3]);
  assert.deepEqual(pages[1][0], { label: '0', rows: [24, 26], offset: 12, total: 14 });
  assert.deepEqual(pages.flat(1).flatMap((g) => g.rows).sort((a, b) => a - b), items);
  assert.deepEqual(pageGroups(items, () => '', 2, 8)[0].rows, items.slice(8, 16));
  assert.deepEqual(pageGroups([], () => '', 1, 12), []);
});

test('拾物分类合并自定义选项，空值和完整匹配不缩小候选', () => {
  const used = ['手作', ' 海边 ', '海边', '票夹', ''];
  const all = giftCategories(used, '');
  assert.equal(all.length, 12);
  assert.deepEqual(giftCategories(used, '海边'), all);
  assert.deepEqual(giftCategories(used, '票'), ['票根', '票夹']);
  assert.deepEqual(giftCategories(used, '全新分类'), []);
});

test('补照按地址去重并保留原图顺序，图注不加对话引号', () => {
  const photos = Array.from({ length: 10 }, (_, i) => ({ url: 'https://store.is.autonavi.com/' + i }));
  const first = photos.slice(0, 3);
  assert.deepEqual(mergePoiPhotos(first, []), first);
  assert.deepEqual(mergePoiPhotos(first, [{ ...first[0], title: '重复' }, ...photos]), photos.slice(0, 8));
  assert.equal(interactionText({ kind: 'photo', text: '拍下夜市' }), '拍下夜市');
});

test('灯箱依次归还弹窗和输入焦点，连续切换不滚动也不聚焦已卸载节点', () => {
  const focused: string[] = [];
  const ownerDocument = { activeElement: null as HTMLElement | null };
  function element(name: string) {
    return {
      ownerDocument, isConnected: true,
      focus(options: FocusOptions) {
        assert.equal(options?.preventScroll, true);
        focused.push(name);
        ownerDocument.activeElement = this as unknown as HTMLElement;
      },
    } as unknown as HTMLElement;
  }
  ownerDocument.activeElement = element('城市');
  const closeDetail = focusOutingDialog(element('详情'));
  const closeLightbox = focusOutingDialog(element('灯箱'));
  closeLightbox();
  closeDetail();
  const keyword = element('关键词');
  ownerDocument.activeElement = keyword;
  const closeEditor = focusOutingDialog(element('编辑'));
  Object.assign(keyword, { isConnected: false });
  closeEditor();
  assert.deepEqual(focused, ['详情', '灯箱', '详情', '城市', '编辑']);
});
