import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { create, defaults } from '../src/index.ts';
import { TOOL_SPECS } from '../src/tools.ts';
import { createPantryBridge } from '../src/dining/fridge-bridge.ts';
import { readPantry } from '../src/dining/store.ts';
import { saveBuiltinPlaceOverride } from '../src/outing/store.ts';
import { captureRoomGallery } from '../src/room/capture.ts';
import { PUBLIC_OUTING_PLACES } from '../src/neighborhood/shared-types.ts';
import type { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';

type WorldPet = {
  id: string;
  name: string;
  dir: string;
  world: any;
  r: NeighborhoodRuntime;
  rpc: (method: string, input?: Record<string, unknown>) => any;
  tool: (name: string, args: Record<string, unknown>) => Promise<any>;
};

function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'nb-r11-'));
  const shared = join(root, 'shared');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  let port = 15200;

  return async function spawn(name: string): Promise<WorldPet> {
    const dir = join(root, name);
    const events: any[] = [];
    const cfg = {
      ...defaults(),
      builtinNeighborhoodEnabled: true,
      neighborhoodSharedDir: shared,
      builtinDiningEnabled: true,
      builtinOutingEnabled: true,
      builtinRoomEnabled: true,
      lifeEngineEnabled: true,
      proactiveEnabled: false,
      memoryCapture: false,
    };
    const world = create({ cfg, dataDir: dir, timezone: 'Asia/Shanghai', botName: name, secret: () => '' } as never) as any;
    await world.start({
      pushEvent: () => ({ cursor: events.length }),
      pushDeferred: () => true,
      store: { latestCursor: () => events.length, range: () => events },
      log: { info() {}, warn() {}, error() {} },
    });
    t.after(async () => { await world.stop(); });
    world.state.sleeping = false;
    const r: NeighborhoodRuntime = world.neighborhood;
    r.invoke('neighborhood_budget_config_save', { autonomy: { eventNotifyEnabled: false } });
    const tools = world.tools();
    return {
      id: r.pairing.store.identity.peerId,
      name,
      dir: r.dataDir,
      world,
      r,
      rpc: (method, input = {}) => r.invoke(method.startsWith('neighborhood_') ? method : 'neighborhood_' + method, input),
      tool: (name, args) => {
        const spec = tools.find((item: any) => item.name === name);
        if (!spec) throw new Error('missing tool ' + name);
        return Promise.resolve(spec.handler(args));
      },
    };
  };
}

function scan(...pets: WorldPet[]) {
  for (let i = 0; i < 4; i++) {
    for (const p of pets) p.r.transport.scan();
  }
}

async function connect(...pets: WorldPet[]) {
  for (let i = 0; i < pets.length; i++) {
    for (let j = i + 1; j < pets.length; j++) {
      const a = pets[i], b = pets[j];
      const inv = a.r.pairing.create();
      b.r.pairing.accept(inv);
      a.r.pairing.confirm(inv.inviteId, inv.code);
      b.r.pairing.confirm(inv.inviteId, inv.code);
      a.r.pairing.poll();
      b.r.pairing.poll();
      a.r.pairing.save(b.id, { sharedActivities: true, lounge: true, wake: true, sharedFridge: true, mail: true, gift: true });
      b.r.pairing.save(a.id, { sharedActivities: true, lounge: true, wake: true, sharedFridge: true, mail: true, gift: true });
    }
  }
  for (const p of pets) p.r.transport.refreshPresence();
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    scan(...pets);
    if (pets.every(p => p.r.onlinePeers().length === pets.length - 1)) break;
    await new Promise(resolve => setTimeout(resolve, 40));
  }
}

test('R11-1 公共客厅面板直邀在线邻居与事后补邀：仅在对方确认后才计入成员，静音不误加', async t => {
  const spawn = setup(t);
  const a = await spawn('朝朝'), b = await spawn('暮暮'), c = await spawn('小雪');
  await connect(a, b, c);

  // 丙先静音甲，检验直邀时不会被抢跑计入成员。
  c.r.pairing.save(a.id, { muted: true });
  const room = a.rpc('room_create', { peerIds: [b.id, c.id], autoInvite: true });
  assert.equal(room.members.length, 1);

  scan(a, b, c);
  const afterJoin = a.r.snapshot().rooms.find(r => r.roomId === room.roomId)!;
  assert.deepEqual(afterJoin.members.map(m => m.peerId).sort(), [a.id, b.id].sort());
  assert.equal(c.r.snapshot().rooms.some(r => r.roomId === room.roomId), false);

  // 丙解除静音后，甲事后调用 neighborhood_room_invite 补邀丙，丙自动加入。
  c.r.pairing.save(a.id, { muted: false });
  a.rpc('room_invite', { roomId: room.roomId, peerIds: [c.id] });
  scan(a, b, c);
  const finalRoom = a.r.snapshot().rooms.find(r => r.roomId === room.roomId)!;
  assert.equal(finalRoom.members.length, 3);
  assert.ok(c.r.snapshot().rooms.some(r => r.roomId === room.roomId));
});

test('R11-2 工具总数守恒 23，共享冰箱 AI 支持 fridge_list/fridge_take 按份领取且全失败透出 failed', async t => {
  assert.equal(TOOL_SPECS.length, 23);
  const spawn = setup(t);
  const a = await spawn('朝朝'), b = await spawn('暮暮');
  await connect(a, b);

  // 给甲的私人冰箱放入 5 份番茄，上架共享格。
  createPantryBridge(a.dir, () => true).putIntoLocalPantry('tomato', 5, '测试入库');
  const offer = a.rpc('fridge_offer', { ingredientId: 'tomato', quantity: 5, note: '刚摘的番茄' });
  scan(a, b);

  // 乙用 AI 工具查询共享格并精确领取 3 份。
  const listed = await b.tool('companion_neighborhood', { action: 'fridge_list' });
  assert.equal(typeof listed, 'string');
  assert.match(listed, /番茄.*5 份/);
  assert.match(listed, new RegExp(offer.offerId));

  const taken = await b.tool('companion_neighborhood', { action: 'fridge_take', offerId: offer.offerId, quantity: 3 });
  assert.equal(typeof taken, 'string');
  assert.match(taken, /番茄 × 3 份/);
  scan(a, b);

  const aOffer = a.rpc('fridge_state').myOffers.find((o: any) => o.offerId === offer.offerId);
  assert.equal(aOffer.quantity, 2);
  const bTomato = readPantry(b.dir).items.find(i => i.ingredientId === 'tomato');
  assert.equal(bTomato?.qty, 3);

  // 全目标发送失败时，sendEach 应抛出异常使外层工具返回 failed: true。
  b.r.pairing.save(a.id, { visit: false });
  a.r.pairing.save(b.id, { visit: false });
  const failedRes = await a.tool('companion_neighborhood', { action: 'visit_invite', peerName: '暮暮' });
  assert.equal(failedRes.failed, true);
});

test('R11-3 companion_group_activity(status) 精准输出真实菜单、在场 peerId、离场名单、票数与主持在线状态', async t => {
  const spawn = setup(t);
  const a = await spawn('朝朝'), b = await spawn('暮暮'), c = await spawn('小雪');
  await connect(a, b, c);

  // 三宠聚餐：乙添菜后丙离席。
  const meal = a.rpc('dining_create', {
    peerIds: [b.id, c.id],
    title: '秋日鲜汤局',
    mode: 'dine_out',
    placeName: '老街汤馆',
    dishes: [{ name: '白粥' }],
  });
  scan(b, c);
  b.rpc('dining_accept', { activityId: meal.activityId });
  c.rpc('dining_accept', { activityId: meal.activityId });
  scan(a, b, c);
  b.rpc('dining_add_dish', {
    activityId: meal.activityId,
    expectedRevision: b.r.dining.active!.revision,
    dish: { name: '冬瓜丸子汤', ingredients: ['冬瓜'] },
  });
  scan(a, b, c);
  c.rpc('dining_leave', { activityId: meal.activityId });
  scan(a, b);

  const diningStatus = await b.tool('companion_group_activity', { action: 'status' });
  assert.match(diningStatus, /主持在线/);
  assert.match(diningStatus, /当前真实菜单：白粥、冬瓜丸子汤\(暮暮添菜\)\[冬瓜\] · 店名：老街汤馆/);
  assert.match(diningStatus, new RegExp(`朝朝\\(${a.id}\\)`));
  assert.match(diningStatus, /已离场：小雪/);

  // 三宠同游：出发后投票，核对票数与站点瞬间。
  const trip = a.rpc('outing_create', { peerIds: [b.id, c.id], title: '栈道散步', place: PUBLIC_OUTING_PLACES[0] });
  scan(b, c);
  b.rpc('outing_accept', { activityId: trip.activityId });
  scan(a, b);
  a.rpc('outing_depart', { activityId: trip.activityId, expectedRevision: a.r.outing.active!.revision });
  scan(b);
  b.rpc('outing_action', {
    activityId: trip.activityId,
    expectedRevision: b.r.outing.active!.revision,
    action: 'vote_spot',
    targetSpot: '潮池边',
  });
  scan(a, b);
  const outingStatus = await a.tool('companion_group_activity', { action: 'status' });
  assert.match(outingStatus, /当前站点「白灯塔」/);
  assert.match(outingStatus, /潮池边\(1票\)/);
});

test('R11-4 同框拍立得去双宠化文案（邻里同框拍立得）', t => {
  const dir = mkdtempSync(join(tmpdir(), 'nb-r11-cap-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // 合法的 1x1 透明 PNG。
  const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  const res = captureRoomGallery(dir, {
    roomName: '奶油盲盒卧室',
    dataUrl: png1x1,
    isGroupPhoto: true,
    characters: ['朝朝', '暮暮', '小雪'],
    quote: '大家一起贴贴拍一张～',
  }, '日常纪念');
  assert.equal(res.ok, true);
  assert.equal(res.record.profileName, '邻里同框拍立得');
  assert.match(res.record.prompt, /朝朝 × 暮暮 × 小雪 同框纪念/);
  assert.match(res.record.prompt, /大家一起贴贴拍一张～/);
});

test('R12-1 邻里媒体缓存体积统计与安全清理：保护被引用图片，只回收未引用与陈旧共享中转图', async t => {
  const spawn = setup(t);
  const a = await spawn('朝朝'), b = await spawn('暮暮');
  await connect(a, b);
  const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  const cfg = a.r.speaker.budget.getConfig();
  const kept = a.r.media.add(pngBytes, cfg);
  a.r.media.share(b.id, [kept]);

  // 制造一张“孤立未引用”且时间更早的假缓存文件（不同像素 -> 不同 sha256）。
  const png2Bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
  const orphan = a.r.media.add(png2Bytes, cfg);
  a.r.pairing.store.local.write('media/' + orphan.mediaId + '.json', {
    mime: orphan.mime, width: orphan.width, height: orphan.height, size: orphan.size, at: Date.now() - 48 * 3600_000,
  });

  // 把 kept 发进公共客厅，使其处于被引用状态。
  const room = a.rpc('room_create', { peerIds: [b.id], autoInvite: true });
  scan(a, b);
  a.rpc('send', { roomId: room.roomId, text: '留着这张图', images: [{ kind: 'upload', dataUrl: 'data:image/png;base64,' + pngBytes.toString('base64') }] });

  const statsBefore = a.rpc('media_stats');
  assert.equal(statsBefore.localCount, 2);
  assert.equal(statsBefore.reclaimableCount, 1);
  assert.ok(statsBefore.sharedCount >= 1);

  const cleaned = a.rpc('media_cleanup', { cleanShared: true, maxAgeHours: 1 });
  assert.equal(cleaned.localRemoved, 1);
  assert.ok(cleaned.localFreedBytes > 0);
  assert.equal(a.r.media.has(kept.mediaId), true);
  assert.equal(a.r.media.has(orphan.mediaId), false);
});

test('R12-2 本机修改内置地标同步至邻里公开目录，且 AI 缺省选点自动避开最近刚去过的地方', async t => {
  const spawn = setup(t);
  const a = await spawn('朝朝'), b = await spawn('暮暮');
  await connect(a, b);

  // 本机覆写 sea-boardwalk 名称和角落，验证邻里公开目录保持同步（P2-05）。
  saveBuiltinPlaceOverride(a.dir, 'sea-boardwalk', {
    name: '星光栈道',
    spots: ['灯塔露台', '观海阶梯'],
  });
  const cat = a.rpc('outing_catalog');
  const sea = cat.places.find((p: any) => p.placeId === 'sea-boardwalk');
  assert.equal(sea.name, '星光栈道');
  assert.deepEqual(sea.spots, ['灯塔露台', '观海阶梯']);

  // 先完整逛完一趟星光栈道。
  const first = a.rpc('outing_create', { peerIds: [b.id], place: sea });
  scan(b);
  b.rpc('outing_accept', { activityId: first.activityId });
  scan(a, b);
  a.rpc('outing_depart', { activityId: first.activityId, expectedRevision: a.r.outing.active!.revision });
  scan(b);
  a.rpc('outing_finish', { activityId: first.activityId, expectedRevision: a.r.outing.active!.revision });
  scan(a, b);

  // 第二次 AI 缺省选点，应避开刚去过的 sea-boardwalk，选出更有新鲜感的下一处地标。
  const msg = await a.tool('companion_group_activity', { action: 'outing_create', peerName: '暮暮' });
  assert.equal(typeof msg, 'string');
  assert.notEqual(a.r.outing.active!.place.placeId, 'sea-boardwalk');
});
