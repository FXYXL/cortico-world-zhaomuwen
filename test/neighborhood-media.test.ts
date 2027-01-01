import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { create, defaults } from '../src/index.ts';
import { cleanImage, stripMetadata } from '../src/neighborhood/media.ts';
import { project } from '../src/neighborhood/protocol.ts';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { DEFAULT_IMAGE_CONFIG, MAX_MEDIA_BYTES, PUBLIC_OUTING_PLACES,
  type PublicMessage } from '../src/neighborhood/shared-types.ts';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const secret = Buffer.from('GPS:secret-workflow');
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function chunk(tag: string) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(secret.length);
  header.write(tag, 4);
  return Buffer.concat([header, secret, Buffer.alloc(4)]);
}
const original = Buffer.concat([png.subarray(0, 33), ...['tEXt', 'zTXt', 'iTXt', 'eXIf', 'iCCP', 'tIME'].map(chunk),
  png.subarray(33), secret]);
const upload = { kind: 'upload', dataUrl: 'data:image/png;base64,' + original.toString('base64') };


function widePhoto() {
  function block(tag: string, data: Buffer) {
    const body = Buffer.concat([Buffer.from(tag), data]);
    const result = Buffer.alloc(body.length + 8);
    result.writeUInt32BE(data.length);
    result.set(body, 4);
    result.writeUInt32BE(crc32(body), result.length - 4);
    return result;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1200);
  header.writeUInt32BE(600, 4);
  header[8] = 8;
  const pixels = Buffer.alloc(1201 * 600);
  for (let i = 0; i < pixels.length; i++) if (i % 1201) pixels[i] = i % 251;
  return Buffer.concat([png.subarray(0, 8), block('IHDR', header), block('IDAT', deflateSync(pixels)), block('IEND', Buffer.alloc(0))]);
}

test('展示与看图分别重绘，非图形环境仍保留脱敏图，单轮只取最新四张', t => {
  const { make } = fixture(t);
  const { r, queue } = make('甲');
  const config = r.speaker.budget.saveConfig({ displayMaxSide: 768, displayQuality: 92, visionMaxSide: 256, visionQuality: 55 });
  const photo = r.media.add(widePhoto(), config);
  const thumb = stripMetadata(Buffer.from(r.media.vision(photo, config).bytes));
  if (photo.mime === 'image/jpeg') {
    assert.deepEqual([photo.width, photo.height], [768, 384]);
    assert.deepEqual([thumb.width, thumb.height], [256, 128]);
    assert.ok(thumb.bytes.length < photo.size);
  } else {
    assert.deepEqual(thumb.bytes, widePhoto());
  }
  const live = r.lounge.create();
  const spy = t.mock.method(r.media, 'vision', () => ({ bytes: png, mime: 'image/png', name: '图.png', fallbackText: '[图片]' }));
  const images = Array.from({ length: 5 }, (_, i) => ({ ...photo, caption: String(i) }));
  r.speaker.budget.saveConfig({ turnOrderMode: 'mention_only' });
  r.lounge.owner(live.roomId, '', undefined, images.slice(0, 2));
  r.lounge.owner(live.roomId, '', undefined, images.slice(2, 4));
  r.lounge.owner(live.roomId, '@甲', undefined, images.slice(4));
  assert.equal(queue.shift().render().blobs.length, 4);
  assert.deepEqual(spy.mock.calls.map(call => call.arguments[0].caption), ['1', '2', '3', '4']);
});

test('宿主只在五分钟内附生图完成轻提示，面板只读邻里缓存，绝不把生成结果放进房间', async t => {
  const root = mkdtempSync(join(tmpdir(), 'cw-world-media-'));
  const cfg = { ...defaults(), builtinNeighborhoodEnabled: true, neighborhoodSharedDir: join(root, 'shared'),
    proactiveEnabled: false, memoryCapture: false };
  const world = create({ cfg, dataDir: join(root, 'user'), timezone: 'Asia/Shanghai', botName: '甲', secret: () => '' } as never) as any;
  const events: any[] = [];
  t.after(async () => {
    await world.stop();
    rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  });
  await world.start({
    pushEvent(event: any) { events.push(event); return { cursor: events.length }; },
    pushDeferred() {},
    store: { latestCursor: () => 0, range: () => [] },
    log: { info() {}, warn() {}, error() {} },
  });
  const panel = world.webUi();
  const done = world.studioDrawHooks().onAsyncDone;
  const payload = { ok: true, jobId: 'demo', text: '已画好', blobs: [{ bytes: png, mime: 'image/png' }] };
  await done(payload);
  assert.equal(events.at(-1).text, payload.text);
  const { roomId } = await panel.invoke('life', 'neighborhood_room_create', [{}]);
  const msg = await panel.invoke('life', 'neighborhood_lounge_send', [{ roomId, images: [upload] }]);
  const args = [{ mediaId: msg.images[0].mediaId }];
  await assert.rejects(() => panel.invoke('settings', 'neighborhood_media_read', args));
  assert.match((await panel.invoke('life', 'neighborhood_media_read', args)).dataUrl, /^data:image/);
  await done(payload);
  assert.match(events.at(-1).text, /图片未发往邻里.*邻里客厅/);
  await done({ ...payload, ok: false });
  assert.equal(events.at(-1).text, payload.text);
  world.recentNeighborhood.at -= 300_001;
  await done(payload);
  assert.equal(events.at(-1).text, payload.text);
  assert.equal((await panel.invoke('life', 'neighborhood_history', [{ roomId }])).length, 1);
});

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'cw-media-'));
  const peers: NeighborhoodRuntime[] = [];
  const errors: unknown[] = [];
  t.after(async () => {
    try {
      for (const peer of peers) await peer.stop();
      assert.deepEqual(errors, []);
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });
  function make(displayName: string) {
    const events: any[] = [];
    const queue: any[] = [];
    const privateDir = join(root, displayName);
    const reads: string[] = [];
    const r = new NeighborhoodRuntime({
      privateDir, sharedDir: join(root, 'shared'), displayName, error: e => errors.push(e),
      host: {
        blob(handle) { reads.push(handle); return { mime: 'image/png', bytes: original }; },
        store: { latestCursor: () => events.length, range: () => events },
        pushDeferred(event) { queue.push(event); },
      },
    });
    r.invoke('neighborhood_budget_config_save', { autonomy: { eventNotifyEnabled: false } });
    peers.push(r);
    r.pairing.store.announce(32300 + peers.length);
    const { peerId } = r.pairing.store.identity;
    t.mock.method(r.transport, 'peerStatus', (id: string) => ({
      online: true, lounge: true, bootId: peers.find(p => p.pairing.store.identity.peerId === id)?.pairing.store.identity.bootId,
    }));
    const gallery = join(privateDir, 'studio', 'gallery');
    const index = join(gallery, 'index.json');
    function album() {
      mkdirSync(gallery, { recursive: true });
      writeFileSync(join(gallery, 'pic.png'), original);
      const records = ['photo', 'chibi', 'photo'].map((category, i) => ({
        category, id: 'private-id-' + i, createdAt: i, relPath: 'pic.png', filename: 'pic.png', prompt: '私人提示词',
      }));
      const data = JSON.stringify(records);
      writeFileSync(index, data);
      return data;
    }
    return { r, queue, events, peerId, album, index, reads, scan: () => r.transport.scan() };
  }
  type Pet = ReturnType<typeof make>;
  function pair(a: Pet, b: Pet) {
    const card = a.r.pairing.create();
    b.r.pairing.accept(card);
    for (const p of [a, b]) p.r.pairing.confirm(card.inviteId, card.code);
    a.r.pairing.poll();
    return 'blobs/' + card.inviteId;
  }
  function room(a: Pet, ...guests: Pet[]) {
    const room = a.r.lounge.create(guests.map(p => p.peerId));
    for (const b of guests) b.r.lounge.join(room.roomId, a.peerId);
    a.scan();
    for (const b of guests) b.scan();
    assert.equal(room.members.length, 1 + guests.length);
    return room;
  }
  return { make, pair, room, errors };
}

test('纯 Node 丢弃 PNG 非像素块、JPEG 应用段、批注和尾随数据，覆盖渐进式扫描', () => {
  assert.deepEqual(stripMetadata(original).bytes, png);
  const apps = Array.from({ length: 16 }, (_, i) => Buffer.concat([
    Buffer.from([255, i === 15 ? 254 : 225 + i, 0, secret.length + 2]), secret,
  ]));
  const start = Buffer.from('ffd8ffc2000b080001000101011100', 'hex');
  const scan = Buffer.from('ffda0008010100003f0001ff0002ffd003', 'hex');
  const end = Buffer.from('ffd9', 'hex');
  const jpeg = Buffer.concat([start, ...apps, scan, ...apps, scan, end, secret]);
  assert.deepEqual(stripMetadata(jpeg).bytes, Buffer.concat([start, scan, scan, end]));
  assert.throws(() => stripMetadata(jpeg.subarray(0, -secret.length - 1)));
  assert.throws(() => stripMetadata(png.subarray(0, 50)));
  assert.throws(() => stripMetadata(secret));
  const clean = cleanImage(original, 512, 75);
  assert.ok(!clean.bytes.includes(secret));
  assert.equal(clean.width, 1);
  assert.equal(clean.height, 1);
});

test('图片设置独立截断、持久化和旧配置兼容，拒绝空消息和越界读取', async t => {
  const { make } = fixture(t);
  const { r } = make('甲');
  const { roomId } = r.lounge.create();
  for (const key of Object.keys(DEFAULT_IMAGE_CONFIG) as (keyof typeof DEFAULT_IMAGE_CONFIG)[]) {
    assert.equal(r.snapshot().budgetConfig[key], DEFAULT_IMAGE_CONFIG[key]);
  }
  const save = (patch: Record<string, unknown>) => r.invoke('neighborhood_budget_config_save', patch);
  assert.throws(() => save({ enableVisionInput: 'false' }));
  assert.throws(() => save({ visionQuality: NaN }));
  const next = save({ enableVisionInput: false, maxImagesPerMessage: 0, displayMaxSide: 4000, displayQuality: 10,
    visionMaxSide: 0, visionQuality: 110 }) as typeof DEFAULT_IMAGE_CONFIG;
  assert.deepEqual([next.maxImagesPerMessage, next.displayMaxSide, next.displayQuality, next.visionMaxSide, next.visionQuality],
    [1, 2048, 60, 256, 90]);
  for (const extra of [{}, { text: '  ', images: [] }, { images: [upload, upload] }, { images: [{ kind: 'upload', dataUrl: 'data:image/png;base64,QQ==' }] }]) {
    assert.throws(() => r.invoke('neighborhood_lounge_send', { roomId, ...extra }));
  }
  for (const mediaId of ['../identity.json', 'a'.repeat(63), hash(png) + '.bin', null, ['a'.repeat(64)]]) {
    assert.throws(() => r.invoke('neighborhood_media_read', { mediaId }), /编号无效/);
  }
  await r.stop();
  const other = make('甲');
  assert.deepEqual(other.r.snapshot().budgetConfig, next);
});

test('密文按邻里通道隔离，拒绝篡改、超限、魔数错配及携带元数据的图片', t => {
  const { make, pair } = fixture(t);
  const a = make('甲'), b = make('乙'), c = make('丙');
  const dir = pair(a, b);
  pair(a, c);
  const id = hash(png);
  const cipher = a.r.pairing.sealMedia(b.peerId, id, png);
  assert.deepEqual(b.r.pairing.openMedia(a.peerId, id, cipher), png);
  assert.throws(() => c.r.pairing.openMedia(a.peerId, id, cipher));
  assert.throws(() => b.r.pairing.openMedia(a.peerId, hash(secret), cipher));
  assert.throws(() => a.r.pairing.sealMedia(b.peerId, id, Buffer.alloc(MAX_MEDIA_BYTES + 1)));
  cipher[20] ^= 1;
  assert.throws(() => b.r.pairing.openMedia(a.peerId, id, cipher));
  for (const bytes of [secret, original]) {
    const sha256 = hash(bytes);
    const path = dir + '/img-' + sha256 + '.bin';
    a.r.pairing.store.shared.writeBytes(path, a.r.pairing.sealMedia(b.peerId, sha256, bytes));
    assert.throws(() => b.r.media.receive(a.peerId, [{ mediaId: sha256, sha256, mime: 'image/png', size: bytes.length }]));
    assert.throws(() => b.r.media.dataUrl(sha256));
  }
});

test('客机纯相册图经房主转发第三成员，房主保留缺图占位，重连补图不泄露本机字段', async t => {
  const { make, pair, room, errors } = fixture(t);
  const a = make('甲'), b = make('乙'), c = make('丙');
  const ab = pair(a, b), ac = pair(a, c);
  const gallery = b.album();
  const live = room(a, b, c);
  const { roomId } = live;
  assert.deepEqual(b.r.invoke('neighborhood_gallery_list'), [{ id: 'private-id-2', createdAt: 2 }, { id: 'private-id-0', createdAt: 0 }]);
  const send = (galleryId: string) => b.r.invoke('neighborhood_lounge_send', { roomId,
    images: [{ kind: 'gallery', galleryId, caption: '一起看雪' }] }) as Promise<unknown>;
  assert.throws(() => send('private-id-1'));
  const ack = send('private-id-0');
  a.scan(); b.scan(); c.scan();
  assert.deepEqual(await ack, { forwarded: true });
  const msg = live.messages[0];
  assert.equal(msg.ownerPeerId, b.peerId);
  assert.equal(msg.text, '');
  assert.doesNotMatch(JSON.stringify(msg), /gallery|private-id|pic.png|私人提示词/i);
  const image = msg.images![0];
  const { mediaId } = image;
  const path = '/img-' + mediaId + '.bin';
  const shared = a.r.pairing.store.shared;
  const one = shared.readBytes(ab + path, MAX_MEDIA_BYTES);
  const two = shared.readBytes(ac + path, MAX_MEDIA_BYTES);
  assert.notDeepEqual(one, two);
  assert.ok(!two.includes(secret));
  assert.throws(() => project({ kind: 'owner_request', roomId, text: 'gallery_id=private', images: [image] }));
  assert.throws(() => project({ kind: 'owner_request', roomId, text: '', images: [{ ...image, caption: 'C:\\secret\\pic.jpg' }] }));
  assert.throws(() => project({ kind: 'owner_request', roomId, text: '', images: [] }));
  for (const side of [a, b, c]) {
    assert.deepEqual(side.r.lounge.history(roomId)[0].images, msg.images);
    assert.deepEqual(side.r.invoke('neighborhood_media_read', { mediaId }), a.r.media.dataUrl(mediaId));
  }
  assert.equal(readFileSync(b.index, 'utf8'), gallery);
  assert.ok(!existsSync(a.index) && !existsSync(c.index));
  const local = c.r.lounge.rooms.get(roomId)!;
  local.messages = [];
  local.roomSeq = 0;
  c.r.pairing.store.local.remove('media/' + mediaId + '.bin');
  a.r.lounge.onPeerOnline(c.peerId);
  c.scan();
  assert.deepEqual(c.r.media.dataUrl(mediaId), a.r.media.dataUrl(mediaId));
  c.r.pairing.store.local.remove('media/' + mediaId + '.bin');
  a.r.lounge.onPeerOnline(c.peerId);
  c.scan();
  assert.deepEqual(c.r.media.dataUrl(mediaId), a.r.media.dataUrl(mediaId));
  const forwarded = send('private-id-2');
  one[0] ^= 1;
  shared.writeBytes(ab + path, one);
  a.scan(); b.scan();
  assert.deepEqual(await forwarded, { forwarded: true });
  // 房主接收原图与发件人接收回传消息时，都会校验同一条损坏的共享通道。
  assert.equal(errors.splice(0).length, 2);
  assert.equal(live.roomSeq, 2);
  assert.equal(live.messages[1].images?.[0].missing, true);
  one[0] ^= 1;
  shared.writeBytes(ab + path, one);
  assert.deepEqual(a.r.invoke('neighborhood_media_retry', { roomId, messageId: live.messages[1].id, mediaId }), { ok: true });
  assert.equal(live.messages[1].images?.[0].missing, undefined);
  assert.equal(a.r.collectMedia(Infinity), 0);
});

test('桌宠同轮纯图和图文均需审稿，丢弃前不向共享目录写图，批准后才发布', t => {
  const { make, pair, room } = fixture(t);
  const a = make('甲'), b = make('乙');
  const dir = pair(a, b);
  a.r.pairing.save(b.peerId, { publishMode: 'manual_confirm' });
  a.r.speaker.budget.saveConfig({ maxImagesPerMessage: 1, turnOrderMode: 'mention_only' });
  const live = room(a, b);
  function draft(text: string) {
    a.r.lounge.owner(live.roomId, '@甲 发图');
    const event = a.queue.shift();
    assert.ok(event.render());
    a.r.speaker.settled(event.meta.grantId, false);
    const row = { source: 'desktop-pet', senderKey: 'desktop-pet.self', text, meta: { kind: 'say', beats: text ? [{ text }] : [] },
      blobs: [{ handle: 'photo' }, { handle: 'extra' }] };
    a.events.push({ ...row, cursor: a.events.length + 1, senderKey: '其他' });
    a.events.push({ ...row, cursor: a.events.length + 1 });
    a.r.speaker.end();
    const pending = a.r.snapshot().drafts[0];
    assert.equal(pending.text, text);
    assert.equal(pending.images?.length, 1);
    assert.match(a.r.media.dataUrl(pending.images![0].mediaId).dataUrl, /^data:image/);
    assert.equal(a.r.collectMedia(Infinity), 0);
    assert.deepEqual(a.r.pairing.store.shared.list(dir), []);
    return pending;
  }
  a.r.invoke('neighborhood_draft_reject', draft('看看'));
  assert.deepEqual(a.r.pairing.store.shared.list(dir), []);
  assert.equal(a.r.collectMedia(Infinity), 1);
  a.r.invoke('neighborhood_draft_approve', draft(''));
  assert.equal(live.messages.at(-1)?.status, 'verified_bubble');
  assert.deepEqual(a.reads, ['photo', 'photo']);
  b.scan();
  assert.equal(b.r.lounge.history(live.roomId).at(-1)?.images?.length, 1);
  assert.equal(a.r.pairing.store.shared.list(dir).length, 1);
});

test('客机桌宠能看到本轮图，关闭时只给提示，已读图片不重复送入模型', t => {
  const { make, pair, room } = fixture(t);
  const a = make('甲'), b = make('乙');
  pair(a, b);
  const live = room(a, b);
  a.r.speaker.budget.saveConfig({ turnOrderMode: 'mention_only' });
  const send = (images?: unknown[]) => {
    a.r.invoke('neighborhood_lounge_send', { roomId: live.roomId, text: '@乙 看这里', images });
    b.scan();
    const event = b.queue.shift();
    const rendered = event.render();
    b.r.speaker.settled(event.meta.grantId, false);
    b.r.speaker.end();
    a.scan();
    return rendered;
  };
  const first = send([upload]);
  assert.match(first.text, /（附 1 张图）/);
  assert.equal(first.blobs.length, 1);
  assert.ok(!first.blobs[0].bytes.includes(secret));
  assert.equal(stripMetadata(first.blobs[0].bytes).mime, first.blobs[0].mime);
  b.r.speaker.budget.saveConfig({ deliveryMode: 'sliding_window' });
  assert.equal(send().blobs, undefined);
  b.r.speaker.budget.saveConfig({ enableVisionInput: false });
  const last = send([upload]);
  assert.match(last.text, /（附 1 张图，已关闭模型看图）/);
  assert.ok(!('blobs' in last));
});

test('共厨、同游各自结算活动房留影，两端归档保护缓存，补贴只修改本机', t => {
  const { make, pair } = fixture(t);
  const a = make('甲'), b = make('乙');
  pair(a, b);
  const gallery = b.album();
  const peerIds = [b.peerId];
  const meal = a.r.dining.create({ dishes: [{ name: '栗子饭' }], peerIds });
  const trip = a.r.outing.create({ place: PUBLIC_OUTING_PLACES[0], peerIds });
  b.scan();
  b.r.dining.respond(meal.activityId, true);
  b.r.outing.respond(trip.activityId, true);
  a.scan(); b.scan();
  const change = (kind: 'dining' | 'outing') => ({
    activityId: a.r[kind].active!.activityId, expectedRevision: a.r[kind].active!.revision,
  });
  for (const kind of ['dining', 'outing'] as const) {
    const room = [...a.r.lounge.rooms.values()].find(r => r.binding?.kind === kind)!;
    const message = a.r.invoke('neighborhood_lounge_send', { roomId: room.roomId, text: '留影',
      images: [{ ...upload, caption: kind }] }) as PublicMessage;
    assert.equal(message.images?.length, 1);
    b.scan();
    const rendered = a.queue.shift().render();
    assert.equal(rendered.blobs.length, 1);
    a.r.speaker.handoff();
    if (kind === 'dining') {
      for (let i = 0; i < 6; i++) a.r.dining.step(change(kind));
      a.r.dining.finish(change(kind));
    } else {
      a.r.outing.depart(change(kind));
      a.r.outing.advance({ ...change(kind), spotName: '潮池边' });
      a.r.outing.finish(change(kind));
    }
    b.scan();
    const entry = a.r[kind].list()[0];
    const { activityId, photos } = entry;
    assert.equal(photos?.length, 1);
    assert.equal(photos![0].caption, kind);
    assert.equal(photos![0].authorId, a.peerId);
    assert.deepEqual(b.r[kind].list()[0].photos, photos);
    assert.equal(a.r.collectMedia(Infinity), 0);
    const method = kind === 'dining' ? 'neighborhood_dining_meal_update' : 'neighborhood_outing_trip_update';
    const update = (localGalleryIds: string[]) => b.r.invoke(method, { activityId, localGalleryIds });
    const sent = t.mock.method(b.r.transport, 'send');
    update(['private-id-0']);
    assert.deepEqual(b.r[kind].entry(activityId)?.localGalleryIds, ['private-id-0']);
    assert.equal(a.r[kind].entry(activityId)?.localGalleryIds, undefined);
    assert.doesNotMatch(JSON.stringify(b.r[kind].entry(activityId)!.publicResult), /private-id/);
    assert.throws(() => update(['private-id-1']));
    update([]);
    assert.deepEqual(b.r[kind].entry(activityId)?.localGalleryIds, []);
    assert.equal(sent.mock.callCount(), 0);
    sent.mock.restore();
    assert.equal(readFileSync(b.index, 'utf8'), gallery);
    const archived = b.r.pairing.store.local.read<PublicMessage[]>('rooms/archive/' + kind + '-' + activityId + '.json', []);
    assert.deepEqual(archived[0].images, message.images);
  }
  b.r.dining.deleteMeal(meal.activityId);
  assert.equal(b.r.collectMedia(Infinity), 0);
  b.r.outing.deleteTrip(trip.activityId);
  assert.equal(b.r.collectMedia(Infinity), 1);
});

test('单张坏图不阻断正文、其余附件及后续普通回复，重试与重连均修复历史', t => {
  const { make, pair, room, errors } = fixture(t);
  const a = make('甲'), b = make('乙');
  const channel = pair(a, b);
  const live = room(a, b);
  const { roomId } = live;
  const guest = b.r.lounge.rooms.get(roomId)!;
  const config = a.r.speaker.budget.getConfig();
  const first = a.r.media.add(original, config);
  const second = a.r.media.add(widePhoto(), config);
  const path = channel + '/img-' + first.mediaId + '.bin';
  const message = a.r.lounge.owner(roomId, '今天的两张照片', '主人', [first, second]);
  a.r.pairing.store.shared.remove(path);
  const reply: PublicMessage = { ...message, id: crypto.randomUUID(), role: 'companion', hop: 1, roomSeq: 2,
    text: '我看到了第二张', images: undefined };
  a.r.transport.send(b.peerId, { kind: 'message', roomId, message: reply });
  b.scan();
  assert.equal(errors.splice(0).length, 1);
  assert.equal(guest.roomSeq, 2);
  assert.deepEqual(guest.messages.map(m => m.text), ['今天的两张照片', '我看到了第二张']);
  assert.equal(guest.messages[0].images?.[0].missing, true);
  assert.equal(guest.messages[0].images?.[1].missing, undefined);
  assert.ok(b.r.media.has(second.mediaId));
  a.r.media.share(b.peerId, [first]);
  const retry = { roomId, messageId: message.id, mediaId: first.mediaId };
  assert.deepEqual(b.r.invoke('neighborhood_media_retry', retry), { ok: true });
  assert.equal(b.r.lounge.history(roomId)[0].images?.[0].missing, undefined);
  assert.ok(b.r.media.has(first.mediaId));
  b.r.pairing.store.local.remove('media/' + first.mediaId + '.bin');
  guest.messages[0].images![0].missing = true;
  a.r.lounge.onPeerOnline(b.peerId);
  b.scan();
  assert.equal(guest.messages[0].images?.[0].missing, undefined);
  assert.ok(b.r.media.has(first.mediaId));
  assert.equal(guest.roomSeq, 2);
});
