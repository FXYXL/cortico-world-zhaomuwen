import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createConnection, Server } from 'node:net';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { create, defaults } from '../src/index.ts';
import { createSnapshotBackup, restoreSnapshotBackup } from '../src/backup.ts';
import { isHumanEvent } from '../src/event-filter.ts';
import { NeighborhoodStore, sharedDirectory } from '../src/neighborhood/store.ts';
import { Pairing } from '../src/neighborhood/pairing.ts';
import { project, plain } from '../src/neighborhood/protocol.ts';
import { Transport } from '../src/neighborhood/transport.ts';

function temp(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-core-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  return root;
}

test('关闭时无邻里资源、工具、流或提示增量', async t => {
  const root = temp(t);
  const cfg = { ...defaults(), neighborhoodSharedDir: join(root, 'share'), proactiveEnabled: false };
  assert.equal(cfg.builtinNeighborhoodEnabled, false);
  assert.equal(defaults().neighborhoodSharedDir, '');
  assert.match(sharedDirectory(), /zhaomuwen[\\/]neighborhood[\\/]v1$/i);
  const world = create({ cfg, dataDir: root, timezone: 'Asia/Shanghai', botName: 'coo', secret: () => '' } as never) as any;
  const listen = t.mock.method(Server.prototype, 'listen');
  const intervals = t.mock.method(globalThis, 'setInterval');
  const timeouts = t.mock.method(globalThis, 'setTimeout');
  const events: any[] = [];
  await world.start({
    pushEvent: (event: any) => { events.push(event); return { cursor: 1 }; },
    store: { latestCursor: () => 0, range: () => [] },
    log: { info() {}, error() {}, warn() {} },
  });
  try {
    assert.equal(world.neighborhood, undefined);
    assert.equal(world.tools().some((s: any) => s.name === 'companion_lounge_publish'), false);
    assert.equal('stream' in world.webUi(), false);
    assert.equal(existsSync(cfg.neighborhoodSharedDir), false);
    assert.equal(existsSync(join(root, 'private-companion/neighborhood')), false);
    assert.equal(listen.mock.callCount(), 0);
    assert.deepEqual(intervals.mock.calls.map(c => c.arguments[1]), [60_000]);
    assert.equal(timeouts.mock.callCount(), 0);
    assert.doesNotMatch(JSON.stringify(events), /neighborhood|companion_lounge|朝暮邻里/);
    for (const file of ['../ENV_PROMPT.md', '../src/context.ts']) {
      assert.doesNotMatch(readFileSync(new URL(file, import.meta.url), 'utf8'), /neighborhood|companion_lounge|朝暮邻里/);
    }
  } finally {
    await world.stop();
  }
});

test('备份与旧快照恢复均跳过邻里私有区，邻里外部事件永不视为主人输入', t => {
  const root = temp(t);
  mkdirSync(join(root, 'neighborhood'));
  const budget = join(root, 'neighborhood/budget.json');
  writeFileSync(budget, '40');
  writeFileSync(join(root, 'state.json'), '{}');
  const info = createSnapshotBackup(root);
  const dir = join(root, 'backups', info.id, 'neighborhood');
  assert.equal(existsSync(dir), false);
  mkdirSync(dir);
  writeFileSync(join(dir, 'budget.json'), '0');
  writeFileSync(join(dir, 'bindings.json'), '{}');
  restoreSnapshotBackup(root, info.id);
  assert.equal(readFileSync(budget, 'utf8'), '40');
  assert.equal(existsSync(join(root, 'neighborhood/bindings.json')), false);
  assert.equal(isHumanEvent({ origin: 'external', type: 'companion.neighborhood.any', text: '私聊？', meta: { role: 'user' } }), false);
});

test('原子发布不能覆盖，拒绝穿越路径和目录链接', t => {
  const root = temp(t);
  const { shared } = new NeighborhoodStore(join(root, 'a'), join(root, 'shared'), '甲');
  shared.write('channels/event.evt', 1, true);
  assert.throws(() => shared.write('channels/event.evt', 2, true));
  assert.equal(shared.read('channels/event.evt', 0), 1);
  assert.throws(() => shared.write('channels/../evil', 1));
  symlinkSync(join(root, 'a'), shared.path('channels/link'), 'junction');
  assert.throws(() => shared.write('channels/link/evil', 1));
});

test('双方核对、加密认证、抗重放、身份冲突与未认证连接拒绝', async t => {
  const root = temp(t);
  const shared = join(root, 'shared');
  const make = (name: string) => new Pairing(new NeighborhoodStore(join(root, name), shared, name));
  const a = make('甲'), b = make('乙'), c = make('丙');
  const ai = a.store.identity.peerId, bi = b.store.identity.peerId;
  const events: unknown[] = [];
  const hooks = { available: () => true, change() {}, receive: (_: string, data: unknown) => events.push(data), error: assert.fail };
  const ta = new Transport(a, hooks), tb = new Transport(b, hooks);
  await ta.start();
  await tb.start();
  try {
    const card = a.create();
    assert.match(card.code, /^\d{6}$/);
    assert.throws(() => b.accept({ ...card, expiresAt: 0 }));
    b.accept(card);
    assert.throws(() => c.accept(card));
    assert.throws(() => a.confirm(card.inviteId, '不匹配'));
    b.confirm(card.inviteId, card.code);
    assert.throws(() => b.seal(ai, 1, {}));
    a.confirm(card.inviteId, card.code);
    b.poll();
    assert.throws(() => a.confirm(card.inviteId, card.code));
    assert.equal(a.get(bi).publishMode, 'trusted_auto');
    const packet = a.seal(bi, 1, { text: '公开测试' });
    assert.doesNotMatch(JSON.stringify(packet), /公开测试/);
    assert.deepEqual(b.open(packet), { text: '公开测试' });
    assert.deepEqual(a.open(b.seal(ai, 1, { ok: true })), { ok: true });
    assert.throws(() => c.open(packet));
    for (const patch of [
      { version: 2 }, { senderId: randomUUID() }, { recipientId: randomUUID() }, { channelId: randomUUID() },
      { seq: 2 }, { eventId: randomUUID() }, { sentAt: 0 }, { payload: { ...packet.payload, data: 'AAAA' } },
    ]) assert.throws(() => b.open({ ...packet, ...patch } as never));
    const roomId = randomUUID();
    const evt = ta.send(bi, { kind: 'join', roomId, state: '绝密', apiKey: '隐私' } as never);
    for (let i = 0; i < 50; i++) tb.ingest(evt);
    tb.scan();
    assert.deepEqual(events, [{ kind: 'join', roomId }]);
    const delayed = ta.send(bi, { kind: 'leave', roomId });
    const later = ta.send(bi, { kind: 'join', roomId });
    assert.equal(tb.ingest(later), false);
    assert.equal(events.length, 1);
    assert.equal(tb.ingest(delayed), true);
    tb.scan();
    assert.deepEqual(events.map((e: any) => e.kind), ['join', 'leave', 'join']);
    const files = a.store.shared.list('discovery/' + ai);
    assert.equal(files.length, 1);
    const record = a.store.shared.read<any>('discovery/' + ai + '/' + files[0], null);
    assert.equal(record.host, '127.0.0.1');
    assert.equal(record.port, ta.port);
    assert.doesNotMatch(JSON.stringify(record), /token|key|secret/i);
    const socket = createConnection(ta.port, '127.0.0.1');
    await once(socket, 'connect');
    const bytes = Buffer.from(JSON.stringify({ ...evt, senderId: c.store.identity.peerId }));
    const prefix = Buffer.alloc(4);
    prefix.writeUInt32BE(bytes.length);
    socket.write(Buffer.concat([prefix, bytes]));
    await once(socket, 'close');
    c.store.local.write('identity.json', a.store.identity);
    const copy = new Transport(make('丙'), hooks);
    await assert.rejects(copy.start(), /重新生成身份/);
    assert.equal(copy.server.listening, false);
  } finally {
    await Promise.all([ta.stop(), tb.stop()]);
  }
});

test('独立文件监听可在没有 TCP 的情况下消费离线事件，发件箱重启恢复', async t => {
  const root = temp(t);
  const shared = join(root, 'shared');
  const make = (name: string) => new Pairing(new NeighborhoodStore(join(root, name), shared, name));
  const a = make('甲'), b = make('乙');
  const bid = b.store.identity.peerId;
  const received: unknown[] = [];
  const hooks = { available: () => true, change() {}, receive: (_: string, event: unknown) => received.push(event), error: assert.fail };
  const ta = new Transport(a, hooks), tb = new Transport(b, hooks);
  await ta.start();
  await tb.start();
  try {
    const card = a.create();
    b.accept(card);
    a.confirm(card.inviteId, card.code);
    b.confirm(card.inviteId, card.code);
    a.poll();
    await ta.stop();
    const sender = new Transport(make('甲'), hooks);
    const roomId = randomUUID();
    const event = { kind: 'join' as const, roomId };
    const pending = sender.pairing.seal(bid, 1, event);
    const key = 'outbox/' + card.inviteId + '.json';
    a.store.local.write(key, { seq: 1, pending });
    sender.scan();
    assert.deepEqual(a.store.local.read(key, null), { seq: 1 });
    for (let i = 0; i < 100 && !received.length; i++) await wait(20);
    assert.deepEqual(tb.online(), []);
    assert.deepEqual(received, [event]);
    assert.equal(sender.send(bid, { kind: 'leave', roomId }).seq, 2);
    tb.scan();
    assert.equal(received.length, 2);
  } finally {
    await ta.stop();
    await tb.stop();
  }
});

test('名片局部更新、重启与清空回退，主人称呼不进配对卡或名片广播', t => {
  const root = temp(t);
  const make = (name: string) => new NeighborhoodStore(join(root, '本机'), join(root, '共享'), name);
  const a = make('默认名');
  assert.equal(a.ownerName, '主人');
  a.updateProfile({ displayName: '  小雪  ', ownerName: '小暖' });
  a.updateProfile({ ownerName: '小雨' });
  assert.equal(a.identity.displayName, '小雪');
  assert.doesNotMatch(JSON.stringify(new Pairing(a).create()), /小雨/);
  assert.deepEqual(project({ kind: 'profile', displayName: '小雪', ownerName: '小雨' } as never),
    { kind: 'profile', displayName: '小雪' });
  for (const bad of [{ ownerName: '🌙'.repeat(25) }, { displayName: '甲'.repeat(33) }, { ownerName: 'api_key=私密' },
    { displayName: 9 }, { ownerName: null }]) assert.throws(() => a.updateProfile(bad as never));
  const b = make('新默认名');
  assert.equal(b.identity.displayName, '小雪');
  assert.equal(b.ownerName, '小雨');
  assert.equal(b.identity.peerId, a.identity.peerId);
  assert.deepEqual(b.updateProfile({ displayName: ' ', ownerName: '' }), { displayName: '新默认名', ownerName: '主人' });
  assert.equal(make('第三个名字').identity.displayName, '第三个名字');
});

test('客厅新增协议仅投影公开字段，校验长度、跳数和密钥', () => {
  const roomId = randomUUID(), grantId = randomUUID(), peerId = randomUUID();
  const request = { kind: 'owner_request' as const, roomId, ownerName: '阿暖', text: '问好' };
  assert.deepEqual(project({ ...request, peerId, roomSeq: 999, private: '隐私' } as never), request);
  assert.throws(() => project({ ...request, ownerName: '名'.repeat(25) }));
  assert.throws(() => project({ ...request, text: 'API_KEY=秘密' }));
  assert.throws(() => project({ kind: 'decline', grantId, roomId, reason: '错'.repeat(33) }));
  const skip = { peerId, displayName: '甲', at: Date.now(), reason: '已静音' };
  assert.throws(() => project({ kind: 'members', roomId, members: [], lastSkips: Array(9).fill(skip) }));
  const grant = { roomId, grantId, speakerId: peerId, rootId: randomUUID(), bootId: randomUUID(),
    hostBootId: randomUUID(), expiresAt: Date.now() + 120000, contextThroughSeq: 1, hop: 21 };
  for (const hop of [0, 1.5, 22]) assert.throws(() => project({ kind: 'grant', grant: { ...grant, hop } }));
  assert.deepEqual(project({ kind: 'grant', grant }), { kind: 'grant', grant });
  assert.equal(plain('🌙'.repeat(240)).length, 480);
  assert.throws(() => plain('甲'.repeat(241)));
});

test('公开分段双向投影只保留白名单，拒绝错配、超限和分散的邀请卡', () => {
  const roomId = randomUUID(), id = randomUUID();
  const wire = (segments: unknown, text: string) => [
    { kind: 'publish', roomId, grantId: id, text, verified: true, segments },
    { kind: 'message', roomId, message: { id, roomSeq: 1, rootId: id, authorId: id, role: 'companion',
      hop: 1, sentAt: Date.now(), text, segments } },
  ];
  const rows = [{ text: '🌙'.repeat(498), mood: 'shy', secret: '禁止透传' }, { text: '好' }];
  for (const e of wire(rows, rows[0].text + '\n好')) {
    const value = project(e as never) as any;
    assert.deepEqual((value.message ?? value).segments, [{ text: rows[0].text, mood: 'shy' }, { text: '好' }]);
  }
  for (const parts of [[], [{ text: ' ' }], [{ text: '好', mood: '笑' }], Array(7).fill({ text: '好' }),
    [{ text: '🌙'.repeat(499) }, { text: '好' }], [{ text: '好' }, { text: 'api_key=secret' }],
    [{ text: '{"inviteId":"1",' }, { text: '"token":"2",' }, { text: '"code":"3"}' }]]) {
    for (const e of wire(parts, parts.map(p => p.text).join('\n'))) assert.throws(() => project(e as never));
  }
  for (const e of wire([{ text: '甲' }], '乙')) assert.throws(() => project(e as never));
});

test('旧端口拒绝连接时接管尚未过期的公告，存活实例仍受保护', async t => {
  const root = temp(t);
  const make = () => new NeighborhoodStore(join(root, '甲'), join(root, '共享'), '甲');
  const old = make();
  const server = new Server();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  old.announce(address.port);
  server.close();
  await once(server, 'close');
  const errors: unknown[] = [];
  let visits = 0, fridge = 0;
  const hooks = {
    change() {}, receive() {}, error(e: unknown) { errors.push(e); },
    tickVisits() { visits++; throw new Error('串门异常'); },
    tickFridge() { fridge++; throw new Error('冰箱异常'); },
  };
  const current = new Transport(new Pairing(make()), hooks);
  await current.start();
  t.after(() => current.stop());
  assert.deepEqual(old.discover(old.identity.peerId), [{ bootId: current.store.identity.bootId, port: current.port }]);
  const ad = t.mock.method(current.store, 'announce');
  (current as any).lastAd = 0;
  (current as any).tick();
  assert.equal(visits, 1);
  assert.equal(fridge, 1);
  assert.equal(errors.length, 2);
  assert.equal(ad.mock.callCount(), 1);
  await assert.rejects(new Transport(new Pairing(make()), hooks).start(), /相同 peerId/);
});

test('邻里目录异常只停用邻里，本机主计时器继续工作', async t => {
  const root = temp(t);
  const cfg = { ...defaults(), neighborhoodSharedDir: root, builtinNeighborhoodEnabled: true, proactiveEnabled: false };
  const world = create({ cfg, dataDir: root, timezone: 'Asia/Shanghai', botName: '甲', secret: () => '' } as never) as any;
  const warnings: string[] = [];
  await world.start({
    pushEvent: () => ({ cursor: 1 }), store: { latestCursor: () => 0, range: () => [] },
    log: { info() {}, warn(message: string) { warnings.push(message); }, error() {} },
  });
  t.after(() => world.stop());
  assert.equal(world.neighborhood, undefined);
  assert.ok(world.timer);
  assert.match(warnings.join(' '), /邻里启动失败/);
});

test('累计确认仅清理本方向，重启后补齐丢失与损坏的密文，缺少私有副本时不跳号', async t => {
  const root = temp(t);
  const make = (name: string) => new Pairing(new NeighborhoodStore(join(root, name), join(root, 'shared'), name));
  const a = make('甲'), b = make('乙');
  const aid = a.store.identity.peerId, bid = b.store.identity.peerId;
  a.store.announce(31001);
  const card = a.create();
  b.accept(card);
  a.confirm(card.inviteId, card.code);
  b.confirm(card.inviteId, card.code);
  a.poll();
  const events: string[] = [];
  const errors: unknown[] = [];
  const hooks = { change() {}, receive: (_: string, e: any) => events.push(e.displayName), error: (e: unknown) => errors.push(e) };
  const sender = new Transport(a, hooks), receiver = new Transport(b, hooks);
  const pending = 'outbox/pending/' + card.inviteId;
  const dir = 'channels/' + card.inviteId + '/' + aid;
  const packets = ['第一条', '第二条', '第三条', '第四条'].map(displayName => sender.send(bid, { kind: 'profile', displayName }));
  const paths = a.store.shared.list(dir).flatMap(day => a.store.shared.list(dir + '/' + day)
    .map(file => dir + '/' + day + '/' + file)).sort();
  assert.equal(paths.length, 4);
  assert.equal(a.store.local.list(pending).length, 4);
  assert.doesNotMatch(JSON.stringify(a.store.local.read(pending + '/000000000002.json', null)), /第二条/);
  a.store.shared.remove(paths[1]);
  a.store.shared.write(paths[2], { broken: true });
  receiver.scan();
  assert.deepEqual(events, ['第一条']);
  assert.match(receiver.warnings()[aid], /第 2 号/);
  assert.equal(receiver.ingest(packets[0]), false);
  await sender.stop();
  const resumed = new Transport(make('甲'), hooks);
  await resumed.start();
  await receiver.start();
  try {
    for (let i = 0; i < 180 && a.store.local.list(pending).length; i++) await wait(50);
    assert.deepEqual(events, ['第一条', '第二条', '第三条', '第四条']);
    assert.deepEqual(receiver.warnings(), {});
    assert.deepEqual(a.store.local.list(pending), []);
    for (const path of paths) assert.equal(a.store.shared.read(path, null), null);
    assert.equal(receiver.ingest(packets[2]), false);
    assert.deepEqual(errors, []);
    const lost = resumed.pairing.seal(bid, 5, { kind: 'profile', displayName: '遗失' });
    a.store.local.write('outbox/' + card.inviteId + '.json', { seq: lost.seq, ackedSeq: 4 });
    resumed.send(bid, { kind: 'profile', displayName: '不能越过缺口' });
    receiver.refreshPresence();
    for (let i = 0; i < 100 && (!resumed.warnings()[bid] || !receiver.warnings()[aid]); i++) await wait(30);
    assert.match(resumed.warnings()[bid], /没有本机补发副本/);
    assert.match(receiver.warnings()[aid], /第 5 号/);
    assert.equal(events.length, 4);
    assert.equal(a.store.local.list(pending).length, 1);
  } finally {
    await Promise.all([resumed.stop(), receiver.stop()]);
  }
});

test('配对双方在接受、单方确认后重启，沿用原核对码和截止时间', t => {
  const root = temp(t);
  const make = (name: string) => new Pairing(new NeighborhoodStore(join(root, name), join(root, '共享'), name));
  let a = make('甲'), b = make('乙');
  const card = a.create();
  a = make('甲');
  a.store.announce(31701);
  a.poll();
  b.accept(card);
  b = make('乙');
  assert.equal(b.poll()[0].confirmed, false);
  b.confirm(card.inviteId, card.code);
  b = make('乙');
  assert.equal(b.poll()[0].confirmed, true);
  a.confirm(card.inviteId, card.code);
  b.poll();
  assert.equal(a.list()[0].channelId, b.list()[0].channelId);
  assert.deepEqual(b.open(a.seal(b.store.identity.peerId, 1, { ok: true })), { ok: true });
  for (const side of [a, b]) assert.equal(side.store.local.read('pairing-pending.json', null), null);
  const expiring = a.create();
  const c = make('丙');
  c.accept(expiring);
  a.confirm(expiring.inviteId, expiring.code);
  t.mock.method(Date, 'now', () => expiring.expiresAt);
  assert.deepEqual(make('丙').poll(), []);
  assert.equal(c.store.local.read('pairing-pending.json', null), null);
  assert.throws(() => c.confirm(expiring.inviteId, expiring.code));
  assert.deepEqual(a.poll(), []);
  assert.equal(a.store.local.read('pairing-pending.json', null), null);
});
