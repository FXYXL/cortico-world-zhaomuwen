import assert from 'node:assert/strict';
import { after, test, type TestContext } from 'node:test';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { Pairing } from '../src/neighborhood/pairing.ts';
import { roomStatePath } from '../src/room/store.ts';

const server = await createServer({
  root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
  configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
  ssr: { external: ['react', 'react-dom'] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => server.close());
const load = (name: string) => server.ssrLoadModule('/src/webui/features/room/' + name);
const { capturePhoto, photoPose } = await load('diorama/photo.ts');
const { captureSvgPhoto } = await load('dioramaSvg/photo.ts');

function studio(t: TestContext) {
  const calls: unknown[][] = [];
  const ctx = {
    globalAlpha: 1, createLinearGradient: () => ({ addColorStop() {} }), fillRect() {}, save() {}, restore() {},
    translate(x: number, y: number) { calls.push(['foot', x, y]); },
    scale(x: number, y: number) { calls.push(['scale', x, y]); },
    drawImage(image: { name: string }, ...args: number[]) { calls.push([image.name, this.globalAlpha, ...args]); },
    beginPath() {}, roundRect() {}, stroke() {}, fill() {}, measureText: (s: string) => ({ width: s.length * 12 }),
    fillText(text: string) { calls.push(['text', text]); },
    get canvas() { return photo; },
  };
  const photo = { width: 0, height: 0, getContext: () => ctx, toDataURL: (mime: string) => mime };
  const globals = {
    document: { createElement: () => photo }, getComputedStyle: (node: unknown) => node,
    DOMMatrixReadOnly: class {
      a: number;
      d: number;
      constructor(scale = 1) { this.a = this.d = scale; }
    },
  };
  Object.assign(globalThis, globals);
  t.after(() => { for (const name of Object.keys(globals)) Reflect.deleteProperty(globalThis, name); });
  const actor = (name: string, depth: number, top: number, zIndex: number, allow = true) => ({
    dataset: { peerId: name, visitId: name, depth: String(depth), allowPhoto: String(allow) }, width: '100px', transform: 2,
    opacity: '.7', top: top + 'px', left: '150px', zIndex,
    querySelector: () => ({ name, complete: true, naturalWidth: 60, naturalHeight: 120, transform: 1.05, opacity: '.5' }),
  });
  const self = actor('self', 60, 230, 30);
  const guests = [actor('near', 90, 100, 1), actor('hidden', 20, 120, 1, false), actor('far', 10, 400, 99)];
  const bubbles = ['self', 'hidden', 'far', 'note'].map(peerId => ({
    dataset: { public: String(peerId !== 'note'), peerId: peerId === 'note' ? 'self' : peerId },
    textContent: peerId === 'note' ? '私人便签' : peerId, top: '100px', left: '80px',
  }));
  const host = { clientWidth: 800, clientHeight: 600, parentElement: {
    querySelector: () => self, querySelectorAll: (selector: string) => selector.includes('bubble') ? bubbles : guests,
  } };
  let ratio = 1;
  const renderer = { domElement: { name: 'room', width: 1600, height: 1200 },
    getPixelRatio: () => ratio, setPixelRatio: (v: number) => { ratio = v; } };
  const draw = (includeBubbles?: boolean, guestVisitIds?: string[]) =>
    capturePhoto(host, renderer, ['a', 'b'], () => {}, undefined, { includeBubbles, guestVisitIds });
  const pictures = () => calls.filter(c => !['scale', 'foot', 'text'].includes(String(c[0]))).map(c => c[0]);
  return { calls, host, guests, draw, pictures, renderer, ctx, photo, actor };
}

test('3D 远近分层、脚底与呼吸、双重透明度、默认纯净照、公开气泡授权和失败复原', t => {
  const { calls, draw, pictures, guests, ctx, actor, renderer } = studio(t);
  assert.equal(draw(), 'image/png');
  assert.deepEqual(pictures(), ['room', 'far', 'self', 'near']);
  assert.deepEqual(calls.slice(1, 5), [['scale', 2, 2], ['foot', 150, 400], ['scale', 2.1, 2.1], ['far', .35, -25, -94, 50, 100]]);
  assert.ok(!calls.some(c => c[0] === 'text'));
  calls.length = 0;
  draw(true);
  assert.deepEqual(calls.filter(c => c[0] === 'text'), [['text', 'self'], ['text', 'far']]);
  calls.length = 0;
  draw(false, ['far']);
  assert.deepEqual(pictures(), ['room', 'far', 'self']);
  const image = guests[0].querySelector();
  guests[0].querySelector = () => ({ ...image, complete: false });
  assert.throws(() => draw(false, ['near']), /贴纸尚未就绪/);
  assert.equal(renderer.getPixelRatio(), 1);
  calls.length = 0;
  guests.splice(0, guests.length, actor('low', 60, 400, 29), actor('high', 60, 100, 31), actor('same', 60, 200, 30));
  draw();
  assert.deepEqual(pictures(), ['room', 'low', 'same', 'self', 'high']);
  calls.length = guests.length = 0;
  draw();
  assert.deepEqual(pictures(), ['room', 'self']);
  ctx.drawImage = image => { if (image.name === 'self') throw new Error('贴纸失败'); };
  assert.throws(() => draw(), /贴纸失败/);
  assert.equal(renderer.getPixelRatio(), 1);
});

test('2.5D 离线 SVG 清洗外链、交互与文本，保留局部引用和图片，随后同序叠加角色', async t => {
  const { host, pictures, photo } = studio(t);
  function element(localName: string, props: Record<string, string> = {}) {
    return {
      localName, removed: false, attributes: Object.entries(props).map(([name, value]) => ({ name, value })),
      remove() { this.removed = true; },
      removeAttributeNode(attr: { name: string }) { this.attributes = this.attributes.filter(a => a.name !== attr.name); },
      setAttribute(name: string, value: string) { this.attributes.push({ name, value }); },
    };
  }
  const nodes = [element('script'), element('foreignObject'), element('animate'), element('text'),
    element('use', { href: '#sky', onload: 'alert()', 'aria-label': '私人便签' }),
    element('image', { href: 'https://example.org/secret', 'xlink:href': 'javascript:alert()' }),
    element('image', { href: 'data:image/png;base64,AA==' }),
    element('path', { fill: 'url(#sky)', stroke: 'url(https://example.org)', style: 'background:url(secret)' })];
  const copy = { ...element('svg', { onclick: 'prompt()' }), querySelectorAll: () => nodes };
  let source = '';
  Object.assign(globalThis, {
    XMLSerializer: class {
      serializeToString() { return JSON.stringify([copy, ...nodes].filter(n => !n.removed)); }
    },
    Image: class {
      name = 'svg';
      set src(url: string) { source = decodeURIComponent(url); }
      async decode() { assert.match(source, /^data:image\/svg\+xml/); }
    },
  });
  t.after(() => { Reflect.deleteProperty(globalThis, 'XMLSerializer'); Reflect.deleteProperty(globalThis, 'Image'); });
  assert.equal(await captureSvgPhoto({ ...host, cloneNode: () => copy }, ['a', 'b']), 'image/png');
  assert.doesNotMatch(source, /https|script|onload|onclick|foreignObject|私人|animate|secret|prompt|text/);
  assert.match(source, /url\(#sky\)/);
  assert.match(source, /image\/png/);
  assert.deepEqual([photo.width, photo.height], [1600, 1200]);
  assert.deepEqual(pictures(), ['svg', 'far', 'self', 'near']);
});

test('贴贴预览与四主题 SSR · 两种画面、多人快捷条、静态贴标、单宠直拍', async () => {
  const { RoomSceneSvg } = await load('RoomSceneSvg.tsx');
  const { GuestLayer } = await load('GuestLayer.tsx');
  const { VisitActions } = await load('LoungeDrawer.tsx');
  const { GroupPhotoMenu } = await load('GroupPhotoMenu.tsx');
  const { WalkingStand } = await load('WalkingStand.tsx');
  for (let n = 1; n <= 4; n++) {
    const poses = Array.from({ length: n }, (_, i) => photoPose(i, n, 2.65));
    for (const p of poses) assert.ok(p.x - p.scale * 9 > 0 && p.x + p.scale * 9 < 100 && p.y - p.scale * 23 > 0 && p.y < 98);
    assert.equal(poses.reduce((sum, p) => sum + p.x, 0) / n, 50);
  }
  const guests = ['小雪', '小雨'].map((peerId, i) => ({
    peerId, displayName: peerId, hostRoomId: 'main', visitId: peerId, groupPhoto: !i, seatId: 'guest-' + (i + 1),
    sprite: { kind: 'preset', preset: 'cat' }, action: 'sitting',
  }));
  const point = Object.freeze({ x: 12, y: 78, scale: 1 });
  const project = (p: unknown) => p;
  for (const skin of ['cream', 'starlight', 'sea', 'sakura']) {
    const now = Date.now();
    const data = { guests, bindings: [], online: ['小雪', '小雨'], identity: { peerId: 'self' },
      visitEmotes: [{ emoteId: '1', visitId: '小雪', kind: 'heart', at: now, expiresAt: now + 3500 }] };
    const render = (view: ComponentType, props: object) => renderToStaticMarkup(createElement('div',
      { className: 'cw-root', 'data-skin': skin, 'data-theme': skin === 'starlight' ? 'dark' : 'light' }, createElement(view, props)));
    const menu = render(GroupPhotoMenu, { guests, closer: false });
    for (const text of ['原生站位合影', '靠近贴贴合影', '带上当前公开气泡', '小雨已关闭同框合影权限，将不入镜']) assert.ok(menu.includes(text));
    assert.doesNotMatch(menu, /checked/);
    const soloMenu = render(GroupPhotoMenu, { guests: guests.map(g => ({ ...g, groupPhoto: false })), closer: false });
    assert.match(soloMenu, /拍摄单宠拍立得/);
    assert.doesNotMatch(soloMenu, /靠近贴贴合影/);
    const actions = render(VisitActions, { data, roomId: 'main', photo() {} });
    for (const text of ['挥挥手', '靠过来贴贴', '递杯热茶', '一起比心', '举杯干杯', '同框拍立得']) assert.ok(actions.includes(text));
    assert.doesNotMatch(render(VisitActions, { data: { ...data, guests: [] }, roomId: 'main' }), /button|轻互动/);
    const layer = { roomId: 'main', layout: 'diorama_living', spatial: true, data, main: point, project, cache: new Map(),
      messages: ['verified_bubble', 'lounge_only'].map((status, i) => ({ status, role: 'companion', authorId: guests[i].peerId,
        text: 'hello', sentAt: now, id: status })), lineup: ['self', '小雪'] };
    const html = render(GuestLayer, { ...layer, motion: false });
    assert.match(html, /data-motion="false".*一起比心/);
    assert.match(html, /data-allow-photo="false"/);
    assert.match(html, /left:56\.5%/);
    assert.equal(html.match(/data-public="true"/g)?.length, 1);
    assert.match(render(GuestLayer, { ...layer, motion: true }), /data-motion="true"/);
    assert.match(render(WalkingStand, { point, project, preview: photoPose(0, 2, 1), three: true }), /left:43\.5%/);
    assert.match(render(WalkingStand, { point, project, three: true }), /left:12%/);
    for (const enable3d of [true, false]) {
      const solo = render(RoomSceneSvg, { enable3d, layoutPreset: 'diorama_living', phase: 'day', theme: 'cream',
        weatherKind: 'clear', captureRef: { current: null }, onCapture() {}, neighborhoodEnabled: false });
      assert.equal(solo.match(/cw-room-shutter/g)?.length, 1);
      assert.doesNotMatch(solo, /cw-group-photo|cw-visit-actions|cw-visit-emote/);
    }
  }
});

test('真实双端串门 · 双向权限、轻互动实时推送、节流过期、离房清空，无发件文件、无轮次、无房间写入', async t => {
  const root = mkdtempSync(join(tmpdir(), 'cw-photo-'));
  const original = JSON.stringify({ spot: { x: 8, y: 72, scale: 1 }, notes: ['不能入镜'] });
  const errors: unknown[] = [];
  let wakes = 0;
  const make = (displayName: string) => {
    const privateDir = join(root, displayName);
    mkdirSync(dirname(roomStatePath(privateDir)), { recursive: true });
    writeFileSync(roomStatePath(privateDir), original);
    return new NeighborhoodRuntime({
      privateDir, sharedDir: join(root, 'shared'), displayName, busy: () => false,
      error: error => errors.push(error),
      host: { store: { latestCursor: () => 0, range: () => [] }, pushDeferred: () => { wakes++; } },
    });
  };
  const a = make('甲'), b = make('乙');
  for (const pet of [a, b]) pet.invoke('neighborhood_budget_config_save', { autonomy: { eventNotifyEnabled: false } });
  t.after(async () => {
    await Promise.all([a.stop(), b.stop()]);
    rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });
  const until = async (ready: () => boolean) => {
    for (let i = 0; i < 160 && !ready(); i++) await delay(40);
    assert.ok(ready());
  };
  await Promise.all([a.start(), b.start()]);
  const aid = a.snapshot().identity.peerId, bid = b.snapshot().identity.peerId;
  const card = a.pairing.create();
  b.pairing.accept(card);
  for (const r of [a, b]) r.pairing.confirm(card.inviteId, card.code);
  a.pairing.poll();
  await until(() => a.transport.online().includes(bid) && b.transport.online().includes(aid));
  b.pairing.store.local.write('permissions.json', { [aid]: { visit: true } });
  assert.equal(new Pairing(b.pairing.store).get(aid).groupPhoto, true);
  const permission = (r: NeighborhoodRuntime, groupPhoto: boolean) => r.invoke('neighborhood_permissions_save',
    { peerId: r === a ? bid : aid, permissions: { groupPhoto } });
  permission(b, false);
  const { visitId } = a.visits.invite(bid);
  const send = (r: NeighborhoodRuntime, kind: string) => r.invoke('neighborhood_visit_emote', { visitId, kind });
  assert.throws(() => send(a, 'wave'));
  await until(() => !!b.snapshot().visitInvites.length);
  b.visits.accept(visitId);
  await until(() => !!a.snapshot().guests.length);
  assert.equal(a.snapshot().guests[0].groupPhoto, false);
  assert.equal(a.visits.canPhotograph('main', visitId), false);
  permission(b, true);
  await until(() => a.visits.canPhotograph('main', visitId));
  assert.equal(a.visits.canPhotograph('other', visitId), false);
  permission(a, false);
  assert.equal(a.snapshot().guests[0].groupPhoto, false);
  permission(a, true);
  const files = () => readdirSync(join(root, 'shared', 'channels'), { recursive: true }).filter(f => f.toString().endsWith('.evt'));
  // 先等串门邀请与权限事件完成累计清理，再验证轻互动连业务序号都不占用。
  await until(() => files().length === 0);
  const sequences = () => [a, b].map(side =>
    side.pairing.store.local.read('outbox/' + card.inviteId + '.json', { seq: 0 }).seq);
  const initialSequences = sequences();
  const before = files();
  const frames: string[] = [];
  b.stream('life', { send(data) { frames.push(data); } });
  assert.throws(() => send(a, 'invented'));
  const event = send(a, 'wave');
  assert.throws(() => send(a, 'heart'), /慢一点/);
  await until(() => b.snapshot().visitEmotes.length === 1);
  const received = b.snapshot().visitEmotes[0];
  assert.deepEqual(received, event);
  assert.equal(received.fromPeerId, aid);
  assert.equal(received.toPeerId, bid);
  assert.equal(received.expiresAt - received.at, 3500);
  assert.ok(frames.some(frame => frame.includes(received.emoteId)));
  await delay(1205);
  send(a, 'tea');
  await until(() => b.snapshot().visitEmotes.length === 2);
  await until(() => b.snapshot().visitEmotes.length === 0 && a.snapshot().visitEmotes.length === 0);
  send(b, 'cheer');
  await until(() => a.snapshot().visitEmotes[0]?.kind === 'cheer');
  assert.deepEqual(files(), before);
  assert.deepEqual(sequences(), initialSequences);
  b.visits.leave(visitId);
  assert.deepEqual(b.snapshot().visitEmotes, []);
  await until(() => !a.snapshot().guests.length);
  assert.deepEqual(a.snapshot().visitEmotes, []);
  assert.throws(() => send(a, 'wave'));
  a.invoke('neighborhood_pause');
  assert.throws(() => send(a, 'wave'));
  for (const r of [a, b]) {
    assert.deepEqual(r.snapshot().rooms, []);
    assert.equal(r.snapshot().budget.wakes, 0);
    const path = roomStatePath(join(root, r.snapshot().identity.displayName));
    const { spot } = JSON.parse(readFileSync(path, 'utf8'));
    const pose = photoPose(1, 3, spot.scale);
    assert.ok(Math.abs(pose.x - 50) < Math.abs(spot.x - 50));
    assert.equal(readFileSync(path, 'utf8'), original);
  }
  assert.equal(wakes, 0);
  assert.deepEqual(errors, []);
});
