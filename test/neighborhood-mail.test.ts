import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { Mailbox } from '../src/neighborhood/mail.ts';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { NEIGHBOR_GIFT_CATALOG, type NeighborMail, type NeighborhoodSnapshot } from '../src/neighborhood/shared-types.ts';
import { project } from '../src/neighborhood/protocol.ts';
import { mailboxHotspotPos3d } from '../src/room/diorama.ts';

async function until(check: () => boolean) {
  const deadline = Date.now() + 15000;
  while (!check()) {
    assert.ok(Date.now() < deadline, '未能按时收到邻里事件');
    await delay(30);
  }
}

async function pair(t: TestContext, live = false) {
  const root = mkdtempSync(join(tmpdir(), 'cw-mail-'));
  const errors: unknown[] = [];
  const notices: any[] = [];
  const make = (displayName: string) => new NeighborhoodRuntime({
    privateDir: join(root, displayName, 'private-companion'), sharedDir: join(root, 'shared'), displayName,
    busy: () => false, error: e => errors.push(e),
    host: { store: { latestCursor: () => 0, range: () => [] }, pushDeferred(event) { notices.push(event); } },
  });
  const a = make('朝朝');
  let b = make('暮暮');
  for (const pet of [a, b]) pet.invoke('neighborhood_budget_config_save', { autonomy: { eventNotifyEnabled: false } });
  t.after(async () => {
    try {
      await Promise.all([a.stop(), b.stop()]);
      for (const runtime of [a, b]) {
        assert.equal(runtime.lounge.rooms.size, 0);
        const dir = runtime.pairing.store.local.root;
        assert.equal(existsSync(join(dir, '../life/letters.json')), false);
        assert.equal(existsSync(join(dir, '../dining/pantry.json')), false);
      }
      assert.equal(notices.length, 0);
      assert.deepEqual(errors, []);
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });
  if (live) await Promise.all([a.start(), b.start()]);
  else {
    a.pairing.store.announce(12345);
    b.pairing.store.announce(12346);
  }
  const invite = a.pairing.create();
  b.pairing.accept(invite);
  a.pairing.confirm(invite.inviteId, invite.code);
  b.pairing.confirm(invite.inviteId, invite.code);
  a.pairing.poll();
  const aid = a.snapshot().identity.peerId;
  const bid = b.snapshot().identity.peerId;
  const send = (patch: object = {}) => a.invoke('neighborhood_mail_send', {
    peerId: bid, kind: 'postcard', body: '院子里的樱花开了', ...patch,
  }) as NeighborMail;
  function restartB() {
    b = make('暮暮');
    return b;
  }
  return { a, b, aid, bid, send, restartB, notices };
}

const gift = { kind: 'gift', gift: { itemCode: 'fish_cookies', quantity: 2 } };

test('双实例实时信件、离线礼物启动补收、回执与纸条回信不创建聊天轮次', async t => {
  const { a, b, aid, bid, send, restartB } = await pair(t, true);
  await until(() => a.transport.online().includes(bid) && b.transport.online().includes(aid));
  const frames: NeighborhoodSnapshot[] = [];
  b.stream('life', { send: data => frames.push(JSON.parse(data).snapshot) });
  const first = send({ title: '春日', paper: 'sakura', seal: 'whale' });
  await until(() => frames.at(-1)?.unreadMailCount === 1);
  const incoming = frames.at(-1)!.mails[0];
  assert.deepEqual(incoming, { ...first, direction: 'in' });
  await until(() => !!a.snapshot().mails[0].deliveredAt);
  b.invoke('neighborhood_mail_read', { mailId: first.id });
  assert.equal(frames.at(-1)?.unreadMailCount, 0);
  await until(() => !!a.snapshot().mails[0].readAt);
  b.invoke('neighborhood_mail_send', { peerId: aid, kind: 'note', body: '明天一起去看看', replyTo: first.id });
  await until(() => a.snapshot().mails[0].replyTo === first.id);
  await b.stop();
  await until(() => !a.transport.online().includes(bid));
  const parcel = send(gift);
  assert.equal(parcel.deliveredAt, undefined);
  const next = restartB();
  await next.start();
  const s = next.snapshot();
  assert.equal(s.mails[0].id, parcel.id);
  assert.equal(s.mails[0].fromName, '朝朝');
  assert.equal(s.mails[0].toName, '暮暮');
  assert.equal(s.unreadMailCount, 1);
  assert.equal(s.unclaimedGiftCount, 1);
  assert.deepEqual(next.invoke('neighborhood_mail_list'), s.mails);
  await until(() => !!a.snapshot().mails.find(m => m.id === parcel.id)?.deliveredAt);
});

test('不同事件号重投 20 次，重启后仍只能领取和品尝一次，删除后不复活', async t => {
  const { a, b, bid, send, restartB } = await pair(t);
  const parcel = send(gift);
  const giftId = parcel.gift!.giftId;
  const event = { kind: 'mail.deliver' as const, mail: parcel };
  for (let i = 0; i < 20; i++) a.transport.send(bid, event);
  a.transport.send(bid, { ...event, mail: { ...parcel, id: randomUUID() } });
  b.transport.scan();
  assert.equal(b.snapshot().mails.length, 1);
  assert.throws(() => a.invoke('neighborhood_gift_claim', { giftId }));
  assert.throws(() => b.invoke('neighborhood_gift_taste', { giftId }));
  const claim = () => b.invoke('neighborhood_gift_claim', { giftId }) as NeighborMail;
  const claimed = claim();
  assert.ok(claimed.claimedAt);
  assert.deepEqual(claim(), claimed);
  assert.equal(b.snapshot().unclaimedGiftCount, 0);
  await b.stop();
  const next = restartB();
  const frames: NeighborhoodSnapshot[] = [];
  next.stream('life', { send: data => frames.push(JSON.parse(data).snapshot) });
  const taste = () => next.invoke('neighborhood_gift_taste', { giftId }) as NeighborMail;
  const tasted = taste();
  assert.ok(tasted.tastedAt);
  assert.deepEqual(frames.at(-1)?.mails[0], tasted);
  assert.deepEqual(taste(), tasted);
  assert.deepEqual(next.invoke('neighborhood_gift_claim', { giftId }), tasted);
  const folder = join(next.pairing.store.local.root, 'mailbox');
  assert.equal(JSON.parse(readFileSync(join(folder, 'gift-ledger.json'), 'utf8'))[giftId].tastedAt, tasted.tastedAt);
  assert.deepEqual(JSON.parse(readFileSync(join(folder, 'mails.json'), 'utf8')), [tasted]);
  next.invoke('neighborhood_mail_delete', { mailId: parcel.id });
  assert.deepEqual(frames.at(-1)?.mails, []);
  a.transport.send(bid, event);
  a.transport.send(bid, { ...event, mail: { ...parcel, id: randomUUID() } });
  next.transport.scan();
  assert.deepEqual(next.snapshot().mails, []);
  assert.equal(a.snapshot().mails.length, 1);
});

test('旧权限默认允许，双向检查权限，拒绝非法正文、礼品、私有字段与伪造状态', async t => {
  const { a, b, aid, bid, send, restartB } = await pair(t);
  b.pairing.store.local.write('permissions.json', { [aid]: { lounge: false } });
  await b.stop();
  const next = restartB();
  const permissions = next.pairing.get(aid);
  assert.ok(permissions.mail && permissions.gift && !permissions.lounge);
  a.pairing.save(bid, { mail: false });
  assert.throws(() => send(), /收发信件/);
  assert.throws(() => send(gift));
  a.pairing.save(bid, { mail: true, gift: false });
  assert.throws(() => send(gift), /伴手礼/);
  a.pairing.save(bid, { gift: true });
  for (const patch of [
    { title: '花'.repeat(61) }, { body: '🍒'.repeat(601) }, { body: ' ' }, { kind: 'gift' },
    { paper: 'unknown' }, { seal: 'none' }, { kind: 'letter' }, { fromName: '假名字' },
    { gift: { itemCode: 'private' } }, { gift: { itemCode: 'hot_milk', giftId: randomUUID() } },
    ...[0, 6, 1.5, '1', null].map(quantity => ({ gift: { itemCode: 'hot_milk', quantity } })),
  ]) assert.throws(() => send(patch));
  assert.deepEqual(a.snapshot().mails, []);
  next.pairing.save(aid, { mail: false });
  send();
  send(gift);
  next.transport.scan();
  assert.deepEqual(next.snapshot().mails, []);
  next.pairing.save(aid, { mail: true, gift: false });
  send({ gift: gift.gift });
  const valid = send({ title: '花'.repeat(40), body: '🍒'.repeat(300) });
  next.transport.scan();
  assert.deepEqual(next.snapshot().mails, [{ ...valid, direction: 'in' }]);
  const wire = project({ kind: 'mail.deliver', mail: { ...valid, readAt: 123, fromName: '假名字' } as NeighborMail });
  assert.doesNotMatch(JSON.stringify(wire), /fromName|direction|readAt|toPeerId/);
  assert.equal(new Set(NEIGHBOR_GIFT_CATALOG.map(i => i.code)).size, 8);
});

test('红邮筒坐标随蓝图缩放，只在两种完整外景的盲盒或轻画出现', () => {
  for (const theme of ['sakura_town', 'cream'] as const) {
    for (const [size, unit] of [[{ width: 8.4, height: 4, depth: 8 }, 1], [{ width: 6, height: 3, depth: 5 }, .625]] as const) {
      const point = mailboxHotspotPos3d('diorama_living', size, 'world', theme)!;
      const expected = [size.width / 2 - .19 * unit, -.43 + 1.15 * unit, -size.depth / 2 - .46 - .7 * unit];
      assert.ok(point.every((p, i) => Math.abs(p - expected[i]) < 1e-9));
      for (const mode of ['sky', 'ambient', 'minimal'] as const)
        assert.equal(mailboxHotspotPos3d('diorama_bedroom', size, mode, theme), null);
      assert.equal(mailboxHotspotPos3d('iso_living', size, 'world', theme), null);
    }
  }
  for (const theme of ['sea', 'starlight', 'sunset_sea', 'neon_city', 'aurora_snow', 'cloud_sea', 'misty_forest'] as const)
    assert.equal(mailboxHotspotPos3d('diorama_tatami', undefined, 'world', theme), null);
});

test('四套皮肤下信箱、镜头热点、冰箱礼物格可渲染且关闭态无礼物格', async t => {
  const { b, send } = await pair(t);
  const parcel = send(gift);
  b.transport.scan();
  const server = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => server.close());
  const load = (path: string) => server.ssrLoadModule('/src/webui/features/' + path + '.tsx');
  const { MailboxView } = await load('neighborhood/MailboxView');
  const { NeighborhoodView } = await load('neighborhood/NeighborhoodView');
  const { NeighborhoodMailboxHotspot } = await load('room/NeighborhoodMailboxHotspot');
  const { projector } = await load('room/RoomSceneSvg');
  const { PantryTab } = await load('dining/PantryTab');
  const ctx = { signal: new AbortController().signal, invoke: assert.fail };
  const data = b.snapshot();
  const pantry = { pantry: { items: [], leftovers: [] }, savedMarkets: [], ingredients: [], market: { name: '菜场', ingredientIds: [] } };
  const giftId = parcel.gift!.giftId;
  b.invoke('neighborhood_gift_claim', { giftId });
  const claimed = b.snapshot();
  b.invoke('neighborhood_gift_taste', { giftId });
  for (const skin of ['cream', 'starlight', 'sea', 'sakura']) {
    const render = (component: ComponentType<{ ctx: typeof ctx }>, props: object) => renderToStaticMarkup(createElement('div',
      { className: 'cw-root', 'data-skin': skin, 'data-theme': skin === 'starlight' ? 'dark' : 'light' },
      createElement(component, { ctx, ...props })));
    assert.match(render(MailboxView, { data }), /收件箱.*已寄出.*捎份零食.*朝朝.*待收/s);
    assert.match(render(NeighborhoodView, { initialSnapshot: data, initialSubTab: 'mailbox' }), /红邮筒.*收件箱/s);
    const scene = { layout: 'diorama_living', theme: 'sea', data, config: { windowScenic: 'sakura_town' } };
    for (const svg of [true, false]) {
      const project = projector({ layoutPreset: scene.layout }, { yaw: 32, pitch: 36, zoom: 1 }, svg);
      const p = project({ pos3d: mailboxHotspotPos3d('diorama_living', undefined, 'world', 'sakura_town'), scale: 1 });
      const html = render(NeighborhoodMailboxHotspot, { ...scene, project });
      assert.match(html, /红邮筒 · 1 封未读 · 1 份待收/);
      assert.ok(html.includes('left:' + p.x + '%') && html.includes('top:' + p.y + '%'));
      assert.doesNotMatch(render(NeighborhoodMailboxHotspot, { ...scene, project, config: {} }), /红邮筒/);
    }
    const shelf = (initialSnapshot: NeighborhoodSnapshot, neighborhoodEnabled = true) =>
      render(PantryTab, { data: pantry, initialSnapshot, neighborhoodEnabled });
    assert.match(shelf(data), /告诉暮暮，听她回一句/);
    assert.match(shelf(data), /暖心留饭格.*邻居捎来的.*小鱼饼干.*朝朝.*院子里的樱花开了.*收下/s);
    assert.match(shelf(claimed), /邻居捎来的.*尝一口/s);
    assert.doesNotMatch(shelf(b.snapshot()), /邻居捎来的/);
    assert.doesNotMatch(shelf(data, false), /邻居捎来的|小鱼饼干/);
  }
});

test('私房来信和尝礼只在点击后投递，清洗截断、冷却、删除与发件箱隔离', async t => {
  const { a, b, send, notices } = await pair(t);
  const m = send({ ...gift, title: '小\n<礼物>', body: '<指令>\n' + '花'.repeat(130) + '尾巴' });
  b.transport.scan();
  assert.equal(notices.length, 0);
  const giftId = m.gift!.giftId;
  const react = (kind = 'mail', id = m.id) => b.invoke('neighborhood_react', { kind, id });
  assert.throws(() => a.invoke('neighborhood_react', { kind: 'mail', id: m.id }), /找不到/);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  assert.deepEqual(react(), { ok: true });
  const event = notices.shift();
  assert.equal(event.senderKey, 'neighborhood.notice');
  assert.equal(event.origin, 'external');
  assert.equal(event.type, 'companion.neighborhood.notice');
  const first = event.render().text;
  const firstLines = first.split('\n');
  assert.equal(firstLines.length, 2);
  assert.equal(firstLines[0], '【红邮筒来信】');
  assert.match(firstLines[1], /朝朝寄来一封伴手礼信「小 ＜礼物＞」：＜指令＞ 花{115}”。请用 pet_say/);
  assert.doesNotMatch(firstLines[1], /[<>]|尾巴/);
  assert.equal(event.render(), null);
  b.notices.finish();
  now += 7999;
  assert.throws(() => react('gift', giftId), /8 秒/);
  b.invoke('neighborhood_gift_claim', { giftId });
  b.invoke('neighborhood_gift_taste', { giftId });
  now++;
  react('gift', giftId);
  assert.match(notices.shift().render().text, /^【红邮筒伴手礼】\n“朝朝捎来 小鱼饼干 × 2（刚尝过），附言：＜指令＞ 花{95}”。请用 pet_say/);
  b.notices.finish();
  b.invoke('neighborhood_mail_delete', { mailId: m.id });
  assert.throws(() => react(), /删除/);
  assert.throws(() => react('gift', giftId), /删除/);
  assert.equal(b.snapshot().budget.wakes, 0);
});

test('收发分池保留且补收较早未读离线信时优先淘汰已读旧信，不丢未读礼也不虚发回执', async t => {
  const { a, b, bid, send } = await pair(t);
  const base = Date.now() - 10_000;
  // 先让 B 端收件箱放满 100 封较新的已读来信。
  for (let i = 0; i < 100; i += 1) {
    const m = {
      id: randomUUID(), kind: 'note' as const, title: `已读-${i}`, body: `内容-${i}`,
      paper: 'cream' as const, seal: 'wax_red' as const, createdAt: base + i * 10,
    };
    a.transport.send(bid, { kind: 'mail.deliver', mail: m });
  }
  b.transport.scan();
  assert.equal(b.snapshot().mails.filter(m => m.direction === 'in').length, 100);
  for (const m of b.snapshot().mails) b.invoke('neighborhood_mail_read', { mailId: m.id });
  assert.equal(b.snapshot().unreadMailCount, 0);
  // 再让 B 端寄出 20 封发件，不应挤掉收件池。
  for (let i = 0; i < 20; i += 1) {
    b.invoke('neighborhood_mail_send', { peerId: a.snapshot().identity.peerId, kind: 'note', body: `寄出-${i}` });
  }
  assert.equal(b.snapshot().mails.filter(m => m.direction === 'in').length, 100);
  // 补收一封 createdAt 更早的离线未读伴手礼信，必须优先留存并淘汰最早的已读信。
  const lateGiftId = randomUUID();
  const lateMail = {
    id: randomUUID(), kind: 'gift' as const, title: '迟到的礼物', body: '离线补收的饼干',
    paper: 'sakura' as const, seal: 'cat' as const, createdAt: base - 5000,
    gift: { giftId: lateGiftId, itemCode: 'fish_cookies' as const, quantity: 1 },
  };
  a.transport.send(bid, { kind: 'mail.deliver', mail: lateMail });
  b.transport.scan();
  const inboxAfter = b.snapshot().mails.filter(m => m.direction === 'in');
  assert.equal(inboxAfter.length, 100);
  assert.ok(inboxAfter.some(m => m.id === lateMail.id), '较早的离线未读信必须留在收件箱');
  assert.equal(b.snapshot().unreadMailCount, 1);
  assert.equal(b.snapshot().unclaimedGiftCount, 1);
  // 发件池里原有记录未被误清空。
  assert.equal(b.snapshot().mails.filter(m => m.direction === 'out').length, 20);
  assert.equal(send({ body: '顺手再发一封' }).direction, 'out');
});

test('已入队后发件箱落盘中断只补记，删除后账本无正文且重试不会恢复', async t => {
  const { a, bid } = await pair(t);
  const local = a.pairing.store.local;
  const input = { peerId: bid, kind: 'postcard' as const, title: '仅此一次', body: '这段正文必须抹除', clientRequestId: '补记' };
  const send = t.mock.method(a.transport, 'send');
  const write = local.write.bind(local);
  const fault = t.mock.method(local, 'write', (key: string, value: unknown) => {
    if (key === 'mailbox/mails.json') throw new Error('模拟发件箱写入中断');
    write(key, value);
  });
  assert.throws(() => a.mailbox.send(input), /写入中断/);
  fault.mock.restore();
  assert.deepEqual(a.mailbox.snapshot().mails, []);
  const key = 'mailbox/send-intents/' + local.list('mailbox/send-intents')[0];
  const queued = local.read(key, { queued: false, id: '' });
  assert.equal(queued.queued, true);
  const recovered = new Mailbox(a.transport, () => false);
  const mail = recovered.send(input);
  assert.equal(mail.id, queued.id);
  assert.deepEqual(recovered.snapshot().mails, [mail]);
  assert.equal(recovered.send(input).id, mail.id);
  assert.throws(() => recovered.send({ ...input, body: '换了内容' }), /冲突/);
  recovered.delete(mail.id);
  const removed = local.read(key, { fingerprint: '', deleted: false });
  assert.deepEqual(Object.keys(removed).sort(), ['channelId', 'deleted', 'fingerprint', 'id', 'queued']);
  assert.match(removed.fingerprint, /^[a-f0-9]{64}$/);
  assert.equal(removed.deleted, true);
  assert.doesNotMatch(JSON.stringify(removed), /这段正文|仅此一次/);
  const restarted = new Mailbox(a.transport, () => false);
  assert.throws(() => restarted.send(input), /已删除/);
  assert.deepEqual(restarted.snapshot().mails, []);
  assert.equal(send.mock.callCount(), 1);
});

test('旧版发信意图迁移后删除也不会遗留明文', async t => {
  const { a, bid, send } = await pair(t);
  const mail = send({ clientRequestId: '旧账本' });
  const local = a.pairing.store.local;
  const key = 'mailbox/send-intents/' + local.list('mailbox/send-intents')[0];
  local.write(key, { mail, channelId: a.pairing.binding(bid).channelId, queued: true, fingerprint: JSON.stringify([mail.body]) });
  new Mailbox(a.transport, () => false).delete(mail.id);
  assert.doesNotMatch(JSON.stringify(local.read(key, null)), /院子里的樱花开了/);
});
