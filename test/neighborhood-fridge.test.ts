import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { createSnapshotBackup, restoreSnapshotBackup } from '../src/backup.ts';
import { createPantryBridge } from '../src/dining/fridge-bridge.ts';
import { readPantry, writePantry } from '../src/dining/store.ts';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { project, type WireEvent } from '../src/neighborhood/protocol.ts';
import type { NeighborhoodSnapshot, SharedFridgeOffer, SharedFridgeTransfer, SharedWarmMeal } from '../src/neighborhood/shared-types.ts';

const leftover = { id: 'private', dishName: '主人专属留饭', note: '私密留言', by: '我', createdAt: 100 };
function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'cw-fridge-'));
  const instances = new Set<NeighborhoodRuntime>();
  const errors: unknown[] = [];
  const notices: any[] = [];
  function make(displayName: string, enabled = true) {
    const dir = join(root, displayName, 'private');
    const pantry = createPantryBridge(dir, () => enabled);
    const runtime = new NeighborhoodRuntime({
      displayName, privateDir: dir, sharedDir: join(root, 'shared'), pantry,
      busy: () => false, error: err => errors.push(err),
      host: { store: { latestCursor: () => 0, range: () => [] }, pushDeferred(event) { notices.push(event); } },
    });
    runtime.invoke('neighborhood_budget_config_save', { autonomy: { eventNotifyEnabled: false } });
    instances.add(runtime);
    runtime.pairing.store.announce(31000 + instances.size);
    const peerId = runtime.pairing.store.identity.peerId;
    const read = () => readPantry(dir);
    return {
      dir, peerId, pantry, runtime, state: () => runtime.snapshot().fridge, read,
      count: () => read().items.reduce((n, i) => n + i.qty, 0),
      seed(qty: number) {
        writePantry(dir, {
          items: [{ id: 'egg1', ingredientId: 'egg', name: '鸡蛋', zone: 'fridge', qty, boughtAt: 1, sourceMarket: '秘密菜场' }],
          favoriteMarket: { name: '秘密菜场', address: '私密地址', photos: [] },
          marketCache: { date: '2026-01-10', signature: '私有缓存', name: '秘密菜场', ingredientIds: ['egg'] },
          leftovers: [leftover],
        });
      },
      offer(quantity = 1) {
        return runtime.invoke('neighborhood_fridge_offer', { ingredientId: 'egg', quantity, note: '今天刚买的' }) as SharedFridgeOffer;
      },
      take(o: SharedFridgeOffer) {
        return runtime.invoke('neighborhood_fridge_take', { ownerPeerId: o.ownerPeerId, offerId: o.offerId,
          quantity: 1, expectedRevision: o.revision }) as SharedFridgeTransfer;
      },
      scan: () => runtime.transport.scan(),
      allow: (peerId: string, sharedFridge: boolean) => runtime.invoke('neighborhood_permissions_save', { peerId, permissions: { sharedFridge } }),
      async restart() {
        await runtime.stop();
        instances.delete(runtime);
        return make(displayName, enabled);
      },
    };
  }
  function pair(a: ReturnType<typeof make>, b: ReturnType<typeof make>, enable = true) {
    const card = a.runtime.pairing.create();
    b.runtime.pairing.accept(card);
    for (const pet of [a, b]) pet.runtime.pairing.confirm(card.inviteId, card.code);
    a.runtime.pairing.poll();
    assert.equal(a.runtime.pairing.get(b.peerId).sharedFridge, false);
    if (enable) {
      a.allow(b.peerId, true);
      b.allow(a.peerId, true);
      a.scan();
      b.scan();
      a.scan();
    }
  }
  t.after(async () => {
    try {
      for (const runtime of instances) {
        await runtime.stop();
        assert.equal(runtime.lounge.rooms.size, 0);
      }
      assert.equal(notices.length, 0);
      assert.deepEqual(errors, []);
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });
  return { make, pair, notices };
}

test('先买先用、只投影内置食材、撤回剩余幂等，快照不能复活已转出的库存', t => {
  const { make, pair } = fixture(t);
  const a = make('朝朝'), b = make('暮暮');
  pair(a, b);
  a.seed(1);
  const p = a.read();
  p.items.unshift({ ...p.items[0], id: 'egg2', qty: 3, boughtAt: 2 });
  writePantry(a.dir, p);
  const backup = createSnapshotBackup(a.dir);
  assert.throws(() => a.runtime.invoke('neighborhood_fridge_offer', { ingredientId: 'ingredient-secret', quantity: 1 }), /自定义/);
  for (const n of [0, -1, 1.5, NaN, Infinity, 5]) assert.throws(() => a.offer(n));
  assert.equal(a.count(), 4);
  const o = a.offer(3);
  assert.equal(a.count(), 1);
  assert.equal(a.read().items[0].id, 'egg2');
  assert.deepEqual(a.read().leftovers, [leftover]);
  assert.doesNotMatch(JSON.stringify(a.runtime.invoke('neighborhood_fridge_state')), /秘密菜场|私密地址|私有缓存|主人专属|私密留言/);
  assert.doesNotMatch(JSON.stringify(project({ kind: 'fridge.sync', reply: false, enabled: true,
    offers: [{ ...o, ...p }] })), /秘密菜场|私密地址|私有缓存|主人专属|私密留言|ownerName/);
  b.scan();
  assert.equal(b.state().peerOffers[0].ownerName, '朝朝');
  b.take(o);
  a.scan();
  b.scan();
  a.scan();
  assert.equal(a.state().myOffers[0].quantity, 2);
  const recall = () => a.runtime.invoke('neighborhood_fridge_recall', { offerId: o.offerId });
  assert.deepEqual(recall(), recall());
  assert.equal(a.count(), 3);
  assert.equal(b.count(), 1);
  assert.equal(a.state().myOffers[0].revision, 3);
  b.scan();
  assert.deepEqual(b.state().peerOffers, []);
  restoreSnapshotBackup(a.dir, backup.id);
  assert.equal(a.count(), 3);
  assert.equal(a.state().myOffers[0].status, 'recalled');
  assert.equal(existsSync(join(a.dir, 'backups', createSnapshotBackup(a.dir).id, 'neighborhood')), false);
});

test('两位邻居抢最后一颗蛋，重放十次请求及提交只结算一次，陌生提交无效', t => {
  const { make, pair } = fixture(t);
  const a = make('甲'), b = make('乙'), c = make('丙');
  pair(a, b);
  pair(a, c);
  a.seed(1);
  const o = a.offer();
  b.scan();
  c.scan();
  const tx = b.take(o);
  c.take(o);
  assert.equal(b.take(o).transferId, tx.transferId);
  for (let i = 0; i < 10; i++) b.runtime.transport.send(a.peerId, { ...tx, kind: 'fridge.take.request' });
  a.scan();
  assert.equal(a.state().myOffers[0].revision, 2);
  assert.equal(a.state().myOffers[0].quantity, 0);
  assert.deepEqual(a.state().transfers.map(t => t.status).sort(), ['cancelled', 'committed']);
  a.runtime.transport.send(b.peerId, { ...tx, transferId: randomUUID(), kind: 'fridge.take.commit' });
  a.runtime.transport.send(b.peerId, { ...tx, quantity: 99, kind: 'fridge.take.commit' });
  b.scan();
  c.scan();
  a.scan();
  assert.equal(b.count() + c.count(), 1);
  assert.equal(b.count(), 1);
  assert.equal(c.state().transfers[0].status, 'cancelled');
  assert.equal(b.state().transfers[0].status, 'received');
  assert.equal(a.state().transfers.filter(t => t.status === 'received').length, 1);
  assert.equal(a.count(), 0);
});

test('提交后撤权只结算已经申请的一份，剩余可撤回，重复消息不增库存', t => {
  const { make, pair } = fixture(t);
  const a = make('甲'), b = make('乙');
  pair(a, b);
  a.seed(2);
  const o = a.offer(2);
  b.scan();
  const tx = b.take(o);
  a.scan();
  b.allow(a.peerId, false);
  a.scan();
  a.runtime.fridge.recall(o.offerId);
  a.runtime.transport.send(b.peerId, { ...tx, kind: 'fridge.take.commit' });
  b.scan();
  a.scan();
  assert.equal(a.count(), 1);
  assert.equal(b.count(), 1);
  assert.equal(a.state().transfers[0].status, 'received');
  assert.deepEqual(b.state().peerOffers, []);
  assert.throws(() => b.take(o), /开放共享/);
});

test('提交与回执分别丢失，提供方重启后仅按原编号补发，不自动加回库存', async t => {
  const { make, pair } = fixture(t);
  let a = make('甲'), b = make('乙');
  pair(a, b);
  a.seed(1);
  const o = a.offer();
  b.scan();
  const { transferId } = b.take(o);
  function drop(runtime: NeighborhoodRuntime, kind: WireEvent['kind']) {
    const transport = runtime.transport;
    const send = transport.send.bind(transport);
    transport.send = (peer, e) => e.kind === kind ? undefined! : send(peer, e);
  }
  drop(a.runtime, 'fridge.take.commit');
  a.scan();
  b.scan();
  assert.equal(b.count(), 0);
  assert.equal(a.state().transfers[0].status, 'committed');
  a.runtime.invoke('neighborhood_fridge_recall', { offerId: o.offerId });
  assert.equal(a.count(), 0);
  a = await a.restart();
  drop(b.runtime, 'fridge.take.ack');
  a.runtime.fridge.tick(Date.now(), true);
  b.scan();
  a.scan();
  assert.equal(b.count(), 1);
  assert.equal(a.state().transfers[0].status, 'committed');
  b = await b.restart();
  a.runtime.fridge.tick(Date.now(), true);
  b.scan();
  a.scan();
  assert.equal(b.count(), 1);
  assert.equal(a.count(), 0);
  assert.equal(a.state().transfers[0].transferId, transferId);
  assert.equal(a.state().transfers[0].status, 'received');
});

test('私人库存已写入、账本尚未完成时崩溃，重启补记不重复扣款或入库', async t => {
  const { make, pair } = fixture(t);
  let a = make('甲'), b = make('乙');
  pair(a, b);
  a.seed(2);
  const take = a.pantry.takeFromLocalPantry;
  a.pantry.takeFromLocalPantry = (...args) => { take(...args); throw new Error('模拟断电'); };
  assert.throws(() => a.offer(2), /模拟断电/);
  assert.equal(a.count(), 0);
  a = await a.restart();
  a.runtime.fridge.tick(Date.now(), true);
  assert.equal(a.state().myOffers[0].quantity, 2);
  b.scan();
  const tx = b.take(a.state().myOffers[0]);
  a.scan();
  const put = b.pantry.putIntoLocalPantry;
  b.pantry.putIntoLocalPantry = (...args) => { put(...args); throw new Error('模拟断电'); };
  assert.throws(() => b.runtime.fridge.receive(a.peerId, { ...tx, kind: 'fridge.take.commit' }), /模拟断电/);
  assert.equal(b.count(), 1);
  writePantry(b.dir, b.read());
  b = await b.restart();
  b.scan();
  a.scan();
  assert.equal(b.count(), 1);
  assert.equal(a.state().transfers[0].status, 'received');
  const recall = { offerId: tx.offerId };
  const refund = a.pantry.putIntoLocalPantry;
  a.pantry.putIntoLocalPantry = (...args) => { refund(...args); throw new Error('模拟断电'); };
  assert.throws(() => a.runtime.invoke('neighborhood_fridge_recall', recall), /模拟断电/);
  a = await a.restart();
  a.runtime.invoke('neighborhood_fridge_recall', recall);
  assert.equal(a.count(), 1);
  assert.equal(a.state().myOffers[0].status, 'recalled');
});

test('旧权限默认关闭，单向授权、撤权和解绑隐藏投影，拒绝在途新申请，小灶未开启有提示', async t => {
  const { make, pair } = fixture(t);
  const a = make('甲'), off = make('未开启', false);
  let b = make('乙');
  pair(a, b, false);
  b.runtime.pairing.store.local.write('permissions.json', { [a.peerId]: { mail: true } });
  b = await b.restart();
  assert.equal(b.runtime.pairing.get(a.peerId).sharedFridge, false);
  assert.throws(() => off.offer(), /朝暮小灶/);
  assert.equal(off.state().enabled, false);
  a.allow(b.peerId, true);
  a.seed(1);
  const o = a.offer();
  b.scan();
  a.scan();
  assert.deepEqual(b.state().peerOffers, []);
  assert.throws(() => b.take(o), /开放共享/);
  assert.throws(() => a.runtime.invoke('neighborhood_warm_meal_send', { peerId: b.peerId, dishName: '饭' }), /开放共享/);
  b.allow(a.peerId, true);
  a.scan();
  b.scan();
  assert.equal(b.state().peerOffers.length, 1);
  b.take(o);
  a.allow(b.peerId, false);
  a.scan();
  b.scan();
  assert.deepEqual(b.state().peerOffers, []);
  assert.equal(a.state().myOffers[0].quantity, 1);
  assert.equal(b.state().transfers[0].status, 'cancelled');
  a.allow(b.peerId, true);
  b.scan();
  a.scan();
  b.scan();
  assert.equal(b.state().peerOffers.length, 1);
  a.runtime.invoke('neighborhood_binding_remove', { peerId: b.peerId });
  b.scan();
  assert.deepEqual(b.state().peerOffers, []);
  assert.equal(b.runtime.snapshot().bindings.length, 0);
});

test('跨宠捎饭离线加密补收、保鲜、推送、幂等品尝和本地删除，主人留饭文件原样保留', async t => {
  const { make, pair } = fixture(t);
  const a = make('甲');
  let b = make('乙');
  pair(a, b);
  b.seed(2);
  const pantryPath = join(b.dir, 'dining/pantry.json');
  const before = readFileSync(pantryPath);
  await b.runtime.stop();
  const send = (ttlHours?: number) => a.runtime.invoke('neighborhood_warm_meal_send',
    { peerId: b.peerId, dishName: '番茄炒蛋', note: '记得趁热吃', ttlHours }) as SharedWarmMeal;
  assert.throws(() => send(-2));
  const meal = send();
  assert.equal(meal.expiresAt - meal.createdAt, 86400_000);
  const { shareId } = meal;
  const packet = a.runtime.transport.send(b.peerId, { kind: 'fridge.meal', meal });
  assert.doesNotMatch(JSON.stringify(packet), /番茄炒蛋|记得趁热吃/);
  b = await b.restart();
  const frames: NeighborhoodSnapshot[] = [];
  b.runtime.stream('life', { send: s => frames.push(JSON.parse(s).snapshot) });
  b.scan();
  assert.equal(frames.at(-1)?.fridge.uneatenWarmMealCount, 1);
  assert.equal(b.state().warmMeals.length, 1);
  assert.equal(b.state().warmMeals[0].fromName, '甲');
  assert.ok(b.state().warmMeals[0].claimedAt);
  assert.ok(existsSync(join(b.dir, 'neighborhood/fridge/shared-meals.json')));
  const eat = () => b.runtime.invoke('neighborhood_warm_meal_eat', { shareId }) as SharedWarmMeal;
  const eaten = eat();
  assert.ok(eaten.eatenAt);
  assert.equal(frames.at(-1)?.fridge.uneatenWarmMealCount, 0);
  b = await b.restart();
  assert.deepEqual(eat(), eaten);
  b.runtime.invoke('neighborhood_warm_meal_delete', { shareId });
  a.runtime.transport.send(b.peerId, { kind: 'fridge.meal', meal });
  b.scan();
  assert.deepEqual(b.state().warmMeals, []);
  assert.equal(a.state().warmMeals.length, 1);
  const expired = { ...meal, shareId: randomUUID(), createdAt: Date.now() - 3600000, expiresAt: Date.now() - 1 };
  a.runtime.transport.send(b.peerId, { kind: 'fridge.meal', meal: expired });
  b.scan();
  assert.equal(b.state().uneatenWarmMealCount, 0);
  assert.throws(() => b.runtime.invoke('neighborhood_warm_meal_eat', { shareId: expired.shareId }), /保鲜期/);
  assert.deepEqual(readFileSync(pantryPath), before);
});

test('一起生活与小灶轻卡四套主题 SSR，关闭邻里时无卡片', async t => {
  const { make, pair } = fixture(t);
  const a = make('朝朝'), b = make('暮暮');
  pair(a, b);
  a.seed(2);
  b.seed(1);
  a.offer(2);
  a.runtime.invoke('neighborhood_warm_meal_send', { peerId: b.peerId, dishName: '番茄炒蛋' });
  b.scan();
  const server = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => server.close());
  const load = (path: string) => server.ssrLoadModule('/src/webui/features/' + path + '.tsx');
  const { LivingView } = await load('neighborhood/LivingView');
  const { NeighborhoodView } = await load('neighborhood/NeighborhoodView');
  const { PantryTab } = await load('dining/PantryTab');
  const ctx = { signal: new AbortController().signal, invoke: assert.fail };
  const initialSnapshot = b.runtime.snapshot();
  const data = { pantry: { items: [], leftovers: [] }, savedMarkets: [], ingredients: [], market: { name: '菜场', ingredientIds: [] } };
  for (const skin of ['cream', 'starlight', 'sea', 'sakura']) {
    const render = (component: ComponentType, props: object) => renderToStaticMarkup(createElement('div',
      { className: 'cw-root', 'data-skin': skin, 'data-theme': skin === 'starlight' ? 'dark' : 'light' },
      createElement(component, { ctx, initialSnapshot, ...props })));
    assert.match(render(NeighborhoodView, { initialSubTab: 'living' }), /一起生活.*共享冰箱与暖心捎饭/s);
    assert.match(render(LivingView, { data: initialSnapshot }), /我的共享格.*放入共享格.*邻居的共享格.*取 1 份.*捎一份.*番茄炒蛋.*告诉暮暮/s);
    assert.match(render(PantryTab, { data, neighborhoodEnabled: true }), /邻里共享格.*朝朝.*今天刚买的.*取 1 份.*吃掉这一份/s);
    assert.doesNotMatch(render(PantryTab, { data, neighborhoodEnabled: false }), /邻里共享格|吃掉这一份|放入共享格/);
  }
});

test('捎饭轻反应只读本机收件，吃掉后可转告，删除失效', t => {
  const { make, pair, notices } = fixture(t);
  const a = make('甲'), b = make('乙');
  pair(a, b);
  const { shareId } = a.runtime.invoke('neighborhood_warm_meal_send',
    { peerId: b.peerId, dishName: '蛋炒饭', note: '趁热\n<吃>' }) as SharedWarmMeal;
  b.scan();
  b.runtime.invoke('neighborhood_warm_meal_eat', { shareId });
  assert.equal(notices.length, 0);
  const react = { kind: 'warm_meal', id: shareId };
  assert.throws(() => a.runtime.invoke('neighborhood_react', react), /找不到/);
  b.runtime.invoke('neighborhood_react', react);
  assert.match(notices.shift().render().text, /甲捎来热乎的「蛋炒饭」（已吃掉）.*趁热 ＜吃＞.*pet_say/);
  b.runtime.invoke('neighborhood_warm_meal_delete', { shareId });
  assert.throws(() => b.runtime.invoke('neighborhood_react', react), /删除/);
});

test('强制解绑保留双方悬账，重启及重新配对均不返还或重放已扣库存', async t => {
  const { make, pair } = fixture(t);
  const a = make('甲'), b = make('乙');
  pair(a, b);
  a.seed(2);
  const offer = a.offer(2);
  b.scan();
  const tx = b.take(offer);
  a.scan();
  assert.equal(a.runtime.fridge.unsettled(b.peerId)[0].status, 'committed');
  assert.equal(b.runtime.fridge.unsettled(a.peerId)[0].status, 'reserved');
  b.runtime.invoke('neighborhood_binding_remove', { peerId: a.peerId });
  a.scan();
  const owner = await a.restart(), guest = await b.restart();
  for (const side of [owner, guest]) {
    const row = side.state().transfers[0];
    assert.equal(row.transferId, tx.transferId);
    assert.equal(row.ingredientName, '鸡蛋');
    assert.ok(row.review?.at);
    assert.match(row.reason!, /人工核对/);
  }
  assert.equal(owner.state().transfers[0].status, 'committed');
  pair(owner, guest);
  assert.deepEqual(owner.runtime.fridge.unsettled(guest.peerId), []);
  assert.deepEqual(guest.runtime.fridge.unsettled(owner.peerId), []);
  owner.runtime.fridge.tick(Date.now(), true);
  guest.runtime.fridge.tick(Date.now(), true);
  owner.scan();
  guest.scan();
  owner.runtime.fridge.recall(offer.offerId);
  assert.equal(owner.count(), 1);
  assert.equal(guest.count(), 0);
});
