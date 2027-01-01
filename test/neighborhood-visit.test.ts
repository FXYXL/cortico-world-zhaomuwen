import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { Pairing } from '../src/neighborhood/pairing.ts';
import { project, visitGesture } from '../src/neighborhood/protocol.ts';
import { staticSprite } from '../src/neighborhood/sprites.ts';
import { roomStatePath } from '../src/room/store.ts';
import { guestSeatsForRoom, roomComposition } from '../src/room/diorama.ts';
import type { DioramaLayout, RoomVector } from '../src/room/types.ts';

function chunk(type: string, data: Buffer) {
  const result = Buffer.alloc(12 + data.length);
  result.writeUInt32BE(data.length);
  result.write(type, 4);
  data.copy(result, 8);
  result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4);
  return result;
}

function png(w = 12, h = 9, extra = Buffer.alloc(0), rgba = Buffer.alloc((1 + 4 * w) * h)) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), extra,
    chunk('IDAT', deflateSync(rgba)), chunk('IEND', Buffer.alloc(0))]);
}

async function pair(t: TestContext, live = false) {
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-visit-'));
  const errors: unknown[] = [];
  const notices: any[] = [];
  const original = JSON.stringify({ character: { private: '绝密人设' }, notes: ['私人纸条'] });
  const source = { dir: join(root, '乙', 'chibi'), file: 'sit.png' };
  mkdirSync(source.dir, { recursive: true });
  const make = (displayName: string) => {
    const privateDir = join(root, displayName);
    mkdirSync(dirname(roomStatePath(privateDir)), { recursive: true });
    writeFileSync(roomStatePath(privateDir), original);
    return new NeighborhoodRuntime({
      privateDir, sharedDir: join(root, 'shared'), displayName, busy: () => false,
      error: error => errors.push(error),
      host: { store: { latestCursor: () => 0, range: () => [] }, pushDeferred: event => notices.push(event) },
      visitProvider: {
        room: (id = 'main') => ['main', 'garden'].includes(id) ? { id, name: id === 'main' ? '主卧' : '小院' } : undefined,
        card: share => ({ displayName, preset: 'whale', source: share ? source : undefined, private: original }),
      },
    });
  };
  const a = make('甲'), b = make('乙');
  for (const pet of [a, b]) pet.invoke('neighborhood_budget_config_save', { autonomy: { eventNotifyEnabled: false } });
  const aid = a.snapshot().identity.peerId, bid = b.snapshot().identity.peerId;
  t.after(async () => {
    try {
      await Promise.all([a.stop(), b.stop()]);
      for (const name of ['甲', '乙']) assert.equal(readFileSync(roomStatePath(join(root, name)), 'utf8'), original);
      assert.equal(notices.length, 0);
      assert.deepEqual(errors, []);
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });
  if (live) await Promise.all([a.start(), b.start()]);
  else {
    a.pairing.store.announce(10001);
    b.pairing.store.announce(10002);
  }
  const card = a.pairing.create();
  b.pairing.accept(card);
  a.pairing.confirm(card.inviteId, card.code);
  b.pairing.confirm(card.inviteId, card.code);
  a.pairing.poll();
  const invite = () => {
    a.invoke('neighborhood_visit_invite', { peerId: bid, roomId: 'garden', roomName: '伪造名称' });
    b.transport.scan();
    return b.snapshot().visitInvites[0]?.visitId;
  };
  const accept = (visitId = invite()) => {
    b.invoke('neighborhood_visit_accept', { visitId });
    a.transport.scan();
    return a.snapshot().guests[0];
  };
  const sendHome = (visitId: string) => {
    a.invoke('neighborhood_visit_leave', { visitId });
    b.transport.scan();
  };
  const permissions = (permissions: object) => b.invoke('neighborhood_permissions_save', { peerId: aid, permissions });
  return { a, b, aid, bid, invite, accept, sendHome, permissions, source, root, notices };
}

test('双向串门邀请、婉拒、接受、送客、回家及房间失效不污染单宠存档', async t => {
  const { a, b, bid, invite, accept, sendHome } = await pair(t);
  assert.throws(() => a.visits.invite(bid, 'private'));
  const id = invite();
  assert.equal(b.snapshot().visitInvites[0].roomName, '小院');
  assert.throws(() => a.visits.accept(id));
  assert.throws(() => invite());
  b.invoke('neighborhood_visit_decline', { visitId: id });
  a.transport.scan();
  assert.deepEqual(a.snapshot().visitInvites, []);
  assert.throws(() => b.visits.accept(id));
  const g = accept();
  assert.equal(g.hostRoomId, 'garden');
  assert.equal(g.seatId, 'guest-1');
  assert.equal(g.sprite.kind, 'preset');
  assert.equal(b.snapshot().visiting?.visitId, g.visitId);
  assert.equal(g.action, 'entering');
  a.visits.tick(Date.now() + 1500);
  assert.equal(a.snapshot().guests[0].action, 'sitting');
  sendHome(g.visitId);
  assert.equal(b.snapshot().visiting, null);
  assert.equal(a.snapshot().guests.length, 0);
  b.invoke('neighborhood_visit_leave', { visitId: accept().visitId });
  a.transport.scan();
  assert.equal(a.snapshot().guests.length, 0);
  accept();
  a.visits.closeRoom('main');
  assert.equal(a.snapshot().guests.length, 1);
  a.visits.closeRoom('garden');
  b.transport.scan();
  assert.equal(b.snapshot().visiting, null);
  assert.deepEqual(a.snapshot().rooms, []);
  assert.doesNotMatch(JSON.stringify(a.snapshot()), /绝密人设|私人纸条/);
});

test('兼容旧权限，双方串门开关、暂停、超时、伪造回执与白名单', async t => {
  const { a, b, aid, bid, invite, accept, permissions } = await pair(t);
  b.pairing.store.local.write('permissions.json', { [aid]: { lounge: false } });
  const old = new Pairing(b.pairing.store).get(aid);
  assert.equal(old.visit, true);
  assert.equal(old.shareSprite, false);
  assert.equal(old.lounge, false);
  permissions({ visit: false });
  assert.throws(() => b.visits.invite(aid));
  assert.equal(invite(), undefined);
  a.transport.scan();
  assert.equal(a.snapshot().visitInvites.length, 0);
  permissions({ visit: true });
  const id = invite();
  const event = project({ kind: 'visit', op: 'accept', displayName: '甲', visitId: id,
    sprite: { kind: 'asset', sha256: '../secret', width: 2, height: 2, size: 10 }, snapshot: '绝密人设' } as never);
  assert.doesNotMatch(JSON.stringify(event), /secret|绝密人设/);
  a.visits.receive(randomUUID(), { kind: 'visit', op: 'leave', visitId: id });
  assert.equal(a.snapshot().visitInvites.length, 1);
  b.visits.tick(Date.now() + 121000);
  assert.throws(() => b.visits.accept(id));
  a.visits.tick(Date.now() + 121000);
  accept();
  permissions({ visit: false });
  a.transport.scan();
  assert.equal(a.snapshot().guests.length, 0);
  a.invoke('neighborhood_pause');
  assert.throws(() => a.visits.invite(bid));
});

test('真实 TCP 连接续约、断线暂留、到期清除、停止清空投影', async t => {
  const { a, b, bid, accept } = await pair(t, true);
  for (let i = 0; i < 100 && !a.transport.online().includes(bid); i++) await delay(60);
  assert.ok(a.transport.online().includes(bid));
  const g = accept();
  await delay(40);
  const before = a.snapshot().guests[0].leaseUntil;
  assert.ok(before >= g.leaseUntil);
  a.visits.renew(bid, ['wrong']);
  assert.equal(a.snapshot().guests[0].leaseUntil, before);
  await delay(10);
  a.visits.renew(bid, b.visits.ids(a.snapshot().identity.peerId));
  assert.ok(a.snapshot().guests[0].leaseUntil > before);
  await b.stop();
  assert.equal(b.snapshot().visiting, null);
  for (let i = 0; i < 50 && a.transport.online().length; i++) await delay(40);
  a.visits.tick();
  const offline = a.snapshot().guests[0];
  assert.equal(offline.offline, true);
  a.visits.tick(offline.leaseUntil);
  assert.deepEqual(a.snapshot().guests, []);
});

test('透明 PNG 边界、CRC、静态、元数据、跨端加密、哈希和解绑缓存', async t => {
  const { a, b, bid, source, accept, permissions } = await pair(t);
  const bytes = png(512, 512);
  const hash = createHash('sha256').update(bytes).digest('hex');
  assert.equal(staticSprite(png(512, 512, chunk('tEXt', Buffer.from('私密提示词')))).ref.sha256, hash);
  writeFileSync(join(source.dir, source.file), bytes);
  permissions({ shareSprite: true });
  const g = accept();
  assert.deepEqual(g.sprite, { kind: 'asset', fallbackPreset: 'whale', width: 512, height: 512, size: bytes.length, sha256: hash });
  const path = a.pairing.store.shared.path('blobs/' + a.pairing.binding(bid).channelId + '/' + hash + '.png');
  assert.ok(existsSync(path));
  assert.ok(!readFileSync(path).includes(bytes));
  const get = (sha256: string) => a.invoke('neighborhood_sprite_get', { peerId: bid, sha256 });
  assert.equal(get(hash), 'data:image/png;base64,' + bytes.toString('base64'));
  for (const key of ['../secret', 'a'.repeat(64), 'http://bad']) assert.throws(() => get(key));
  permissions({ shareSprite: false });
  a.transport.scan();
  assert.deepEqual(a.snapshot().guests[0].sprite, { kind: 'preset', preset: 'whale' });
  assert.throws(() => get(hash));
  assert.ok(!existsSync(path));
  b.visits.leave(g.visitId);
  a.transport.scan();
  permissions({ shareSprite: true });
  accept();
  a.invoke('neighborhood_binding_remove', { peerId: bid });
  b.transport.scan();
  assert.deepEqual(a.snapshot().guests, []);
  assert.throws(() => get(hash));
  assert.ok(!existsSync(path));
});

test('损坏、伪造、超限、路径穿越、目录链接、密文篡改和哈希不符均降级', async t => {
  const { a, b, bid, source, invite, accept, sendHome, permissions, root } = await pair(t);
  permissions({ shareSprite: true });
  const damaged = png();
  damaged[42] ^= 1;
  for (const bytes of [damaged, png(1, 1, Buffer.alloc(0), Buffer.from([0, 0, 0, 0, 255])),
    png(513), png(1, 513), Buffer.alloc(524289), Buffer.from('<svg/>'),
    Buffer.from('<html>'), png(1, 1, chunk('acTL', Buffer.alloc(8))), png().subarray(0, 40)]) {
    writeFileSync(join(source.dir, 'sit.png'), bytes);
    const guest = accept();
    assert.equal(guest.sprite.kind, 'preset');
    sendHome(guest.visitId);
  }
  writeFileSync(join(source.dir, 'sit.png'), png());
  for (const file of ['../chibi/sit.png', 'https://host/sit.png', 'sit.svg']) {
    source.file = file;
    const guest = accept();
    assert.equal(guest.sprite.kind, 'preset');
    sendHome(guest.visitId);
  }
  source.file = 'sit.png';
  const original = source.dir;
  source.dir = join(root, 'unsafe');
  symlinkSync(original, source.dir, 'junction');
  const guest = accept();
  assert.equal(guest.sprite.kind, 'preset');
  sendHome(guest.visitId);
  source.dir = original;
  const hash = staticSprite(png()).ref.sha256;
  const path = a.pairing.store.shared.path('blobs/' + a.pairing.binding(bid).channelId + '/' + hash + '.png');
  for (const tamper of [() => Buffer.from('not png'), () => a.pairing.sealSprite(bid, hash, png(13))]) {
    const visitId = invite();
    b.visits.accept(visitId);
    writeFileSync(path, tamper());
    a.transport.scan();
    assert.deepEqual(a.snapshot().guests[0].sprite, { kind: 'preset', preset: 'whale' });
    sendHome(visitId);
  }
});

test('五套户型在紧凑、标准、大蓝图上均有三个独立客座，门口与客座不越界', () => {
  for (const layout of ['diorama_bedroom', 'diorama_living', 'diorama_lounge', 'diorama_terrace', 'diorama_tatami'] as DioramaLayout[]) {
    for (const size of [{ width: 4, depth: 4, height: 3 }, { width: 8.4, depth: 8, height: 4 }, { width: 12, depth: 10, height: 5 }]) {
      const { plan } = roomComposition(layout, { customBlueprint: { roomSize: size, items: [] } });
      for (const main of Object.values(plan.anchors)) {
        const seats = guestSeatsForRoom(layout, size, main);
        assert.equal(new Set(seats.map(s => s.seatId)).size, 3);
        const used: RoomVector[] = [main];
        for (const seat of seats) {
          for (const [x, y, z] of [seat.entryPos3d, seat.pos3d]) {
            assert.ok(Math.abs(x) < size.width / 2 && Math.abs(z) < size.depth / 2 && y >= 0 && y < size.height);
          }
          for (const v of [seat.x, seat.y, seat.entryX, seat.entryY]) assert.ok(v > 0 && v < 100);
          for (const p of used) assert.ok(Math.hypot(seat.pos3d[0] - p[0], seat.pos3d[2] - p[2]) >= 1);
          used.push(seat.pos3d);
        }
      }
    }
  }
});

test('四主题 SSR · 多访客、空房、同源投影、去重、气泡避让及串门工作台', async t => {
  const server = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] }, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => server.close());
  const load = (name: string) => server.ssrLoadModule('/src/webui/features/' + name + '.tsx');
  const { GuestLayer } = await load('room/GuestLayer');
  const { bubblePositions } = await load('room/GuestBubble');
  const { VisitPanel } = await load('neighborhood/VisitPanel');
  const { LoungeDrawer } = await load('room/LoungeDrawer');
  const { projector } = await load('room/RoomSceneSvg');
  const { homeView } = await server.ssrLoadModule('/src/room/diorama.ts');
  const positions = bubblePositions(['a','b','c','d'].map(peerId => ({ peerId, x: 50, y: 45 })));
  for (const p of positions) for (const q of positions) {
    if (p !== q) assert.ok(Math.abs(p.x - q.x) >= 30 || Math.abs(p.y - q.y) >= 17);
  }
  const guests = ['小雪', '小雨', '小风'].map((displayName, i) => ({
    displayName, visitId: displayName, peerId: displayName, hostRoomId: 'main', seatId: 'guest-' + (i + 1),
    sprite: { kind: 'preset', preset: i ? 'cat' : 'whale' }, action: 'sitting',
  }));
  const data = { identity: { peerId: '我' }, guests, rooms: [], bindings: [], online: [], drafts: [],
    visitInvites: [{ direction: 'incoming', displayName: '邻居', roomName: '露台', visitId: 'v' }] };
  const messages = ['我', '小雪', '小雨', '小风'].map(authorId => ({
    id: authorId, authorId, sentAt: Date.now(), text: '早安' + authorId, roomSeq: 1, role: 'companion',
  }));
  const ctx = {};
  for (const skin of ['cream', 'starlight', 'sea', 'sakura']) {
    const render = (view: any, props: object) => renderToStaticMarkup(createElement('div',
      { className: 'cw-root', 'data-skin': skin, 'data-theme': skin === 'starlight' ? 'dark' : 'light' },
      createElement(view, { ctx, ...props })));
    const panel = render(VisitPanel, { data, goToRoom() {} });
    for (const label of ['前往小房间同框', '💬 告诉她', '送客', '接受', '婉拒', '小雨']) assert.ok(panel.includes(label));
    assert.match(render(LoungeDrawer, { snapshot: data, roomId: 'main' }), /串门 \/ 客厅/);
    for (const svg of [true, false]) {
      const layout = 'diorama_terrace';
      const scene = { data, cache: new Map(), roomId: 'main', layout, spatial: true, motion: false,
        messages: [...messages, messages[1], { ...messages[1], id: 'old', sentAt: 0, text: '过期' }],
        project: projector({ layoutPreset: layout }, { ...homeView, yaw: 32 }, svg) };
      const html = render(GuestLayer, { ...scene, main: { x: 50, y: 65, scale: 1 }, spot: 'sofa' });
      assert.equal(html.match(/cw-room-guest-stand/g)?.length, 3);
      assert.equal(html.match(/cw-room-guest-bubble/g)?.length, 4);
      assert.doesNotMatch(html, /cw-room-stand|过期/);
      const empty = render(GuestLayer, { ...scene, main: null });
      assert.match(empty, /早安小雪/);
      assert.doesNotMatch(empty, /早安我/);
      assert.doesNotMatch(render(GuestLayer, { ...scene, main: null, roomId: 'other' }), /小雪/);
    }
  }
});

test('仅房主可转告当前访客，使用本机房名，送客后失效', async t => {
  const { a, b, accept, sendHome, notices } = await pair(t);
  const { visitId } = accept();
  const input = { kind: 'visit', id: visitId };
  assert.equal(notices.length, 0);
  assert.throws(() => b.invoke('neighborhood_react', input), /访客/);
  b.invoke('neighborhood_profile_save', { displayName: '小鲸鱼' });
  a.transport.scan();
  assert.equal(a.snapshot().guests[0].displayName, '小鲸鱼');
  a.invoke('neighborhood_react', input);
  assert.match(notices.shift().render().text, /^【小房间串门】\n“小鲸鱼正在咱们的「小院」做客”。请用 pet_say/);
  sendHome(visitId);
  assert.throws(() => a.invoke('neighborhood_react', input), /访客/);
});

test('邀请和实时贴标兼容无附言旧包，拒绝超长、空白、控制符及路径', async t => {
  const { a, bid, accept } = await pair(t);
  const visitId = randomUUID();
  const invite = { kind: 'visit' as const, op: 'invite' as const, visitId, roomName: '小院', hostRoomId: 'garden', expiresAt: Date.now() + 1000 };
  const gesture = { visitId, kind: 'tea' as const };
  assert.deepEqual(project(invite), invite);
  assert.deepEqual(visitGesture(gesture), gesture);
  assert.deepEqual(visitGesture({ ...gesture, note: ' 茶来了 ' }), { ...gesture, note: '茶来了' });
  const unsafe = ['茶'.repeat(201), ' ', '不安全\u0001', 'file:///home/private'];
  for (const note of unsafe) {
    assert.throws(() => project({ ...invite, note }));
    assert.throws(() => visitGesture({ ...gesture, note }));
    assert.throws(() => a.invoke('neighborhood_visit_invite', { peerId: bid, note }));
  }
  assert.deepEqual(a.snapshot().visitInvites, []);
  const guest = accept();
  for (const note of unsafe) assert.throws(() => a.visits.emote(guest.visitId, 'tea', note), /纯文本|路径/);
  assert.deepEqual(a.snapshot().visitEmotes, []);
});
