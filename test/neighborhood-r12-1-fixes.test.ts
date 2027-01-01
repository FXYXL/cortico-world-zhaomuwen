import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { CompanionWorld } from '../src/world.ts';
import { createPantryBridge } from '../src/dining/fridge-bridge.ts';
import { catalog } from '../src/dining/catalog.ts';
import { readCustomDishes, readDiningState, readPantry } from '../src/dining/store.ts';
import { getKeepsakeMemoryDetail } from '../src/outing/room-bridge.ts';
import { readOutingKeepsakes, saveCustomOutingPlace } from '../src/outing/store.ts';
import { studioGalleryDir, studioGalleryIndexPath } from '../src/studio/imggen-store.ts';
import { resolveLocalOutingPlace, saveNeighborhoodDishAsCustom } from '../src/neighborhood/assets.ts';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { neighborhoodSpecs, neighborhoodTool } from '../src/neighborhood/tools.ts';
import { project, type WireEvent } from '../src/neighborhood/protocol.ts';
import { NEIGHBOR_GIFT_CATALOG, PUBLIC_OUTING_PLACES, type SharedPlanKind } from '../src/neighborhood/shared-types.ts';
import { localParts } from '../src/time.ts';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
const tz = 'Asia/Shanghai';
const today = () => localParts(new Date(), tz).date;

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'nb-r121-'));
  const pets = new Set<NeighborhoodRuntime>();
  const errors: unknown[] = [];
  const settings = { dining: true, conflict: '' };
  function spawn(displayName: string) {
    const privateDir = join(root, displayName);
    const queue: any[] = [];
    const r = new NeighborhoodRuntime({
      privateDir, sharedDir: join(root, 'shared'), displayName, timezone: () => tz,
      host: { store: { latestCursor: () => 0, range: () => [] }, pushDeferred(e) { queue.push(e); } },
      error: e => errors.push(e), pantry: createPantryBridge(privateDir, () => true),
      diningEnabled: () => settings.dining, outingEnabled: () => true, lifeEngineEnabled: () => true,
      singleActivityConflict: kind => settings.conflict === kind ? '单宠活动冲突' : undefined,
    });
    pets.add(r);
    r.pairing.store.announce(32000 + pets.size);
    const rpc = (key: string, args: Record<string, unknown> = {}): any => r.invoke('neighborhood_' + key, args);
    rpc('budget_config_save', { autonomy: { eventNotifyEnabled: false } });
    return { r, rpc, id: r.pairing.store.identity.peerId, dir: privateDir, queue, local: r.pairing.store.local };
  }
  t.after(async () => {
    for (const r of pets) await r.stop();
    rmSync(root, { recursive: true, force: true });
    assert.deepEqual(errors, []);
  });
  const a = spawn('朝朝'), b = spawn('暮暮'), c = spawn('小雪');
  function pair(x: typeof a, y: typeof a) {
    const card = x.r.pairing.create();
    y.r.pairing.accept(card);
    for (const p of [x, y]) p.r.pairing.confirm(card.inviteId, card.code);
    for (const p of [x, y]) {
      p.r.pairing.poll();
      p.r.pairing.save(p === x ? y.id : x.id, { sharedActivities: true, sharedFridge: true, lounge: true,
        visit: true, wake: true, mail: true, gift: true, publishMode: 'trusted_auto' });
    }
  }
  function scan() {
    for (let i = 0; i < 3; i++) for (const p of [a, b, c]) p.r.transport.scan();
  }
  pair(a, b);
  pair(a, c);
  pair(b, c);
  scan();
  function plan(kind: SharedPlanKind, title = '一起去玩') {
    const p = a.r.plans.propose({ date: today(), startHm: '12:00', endHm: '13:00', title, kind });
    scan();
    for (const guest of [b, c]) guest.r.plans.rsvp({ planId: p.planId, status: 'accepted' });
    scan();
    return p.planId;
  }
  function joinActivity(kind: 'dining' | 'outing', activityId: string) {
    scan();
    for (const guest of [b, c]) guest.r[kind].respond(activityId, true);
    scan();
    return () => ({ activityId, expectedRevision: a.r[kind].active!.revision });
  }
  return { a, b, c, settings, scan, plan, joinActivity, spawn };
}

test('P1-01 内存握手只认 join，自动占位重连复核静音、暂停及期限，主动加入独立', t => {
  const { a, b, c } = fixture(t);
  const sent: WireEvent[] = [];
  t.mock.method(a.r.transport, 'send', (_peer: string, event: WireEvent) => sent.push(event));
  const room = a.r.lounge.openPublic([b.id, c.id]);
  assert.deepEqual(room.members.map(m => m.peerId), [a.id]);
  assert.deepEqual(sent.map(e => e.kind), ['room_invite', 'room_invite']);
  a.r.lounge.receive(b.id, { kind: 'join', roomId: room.roomId });
  assert.deepEqual(room.members.map(m => m.peerId), [a.id, b.id]);
  sent.length = 0;
  const invite = () => {
    const roomId = randomUUID(), expiresAt = Date.now() + 20_000;
    a.r.lounge.receive(b.id, { kind: 'room_invite', roomId, expiresAt });
    const saved = a.local.read<any>('rooms/' + roomId + '/room.json', null);
    assert.equal(saved.autoInvited, true);
    assert.equal(saved.inviteExpiresAt, expiresAt);
    return roomId;
  };
  const first = invite();
  a.r.lounge.pause(true);
  a.r.lounge.onPeerOnline(b.id);
  a.r.lounge.pause(false);
  a.r.pairing.save(b.id, { muted: true });
  a.r.lounge.onPeerOnline(b.id);
  assert.ok(!a.r.lounge.rooms.has(first));
  a.r.pairing.save(b.id, { muted: false });
  const second = invite();
  a.r.lounge.rooms.get(second)!.inviteExpiresAt = Date.now() - 1;
  a.r.lounge.onPeerOnline(b.id);
  assert.ok(!a.r.lounge.rooms.has(second));
  const manual = a.r.lounge.join(randomUUID(), b.id);
  a.r.lounge.tick(Date.now() + 40_000);
  a.r.lounge.onPeerOnline(b.id);
  assert.equal(sent.filter(e => e.kind === 'join').length, 4);
  assert.equal(manual.autoInvited, undefined);
});

test('P1-01 / P1-02 真实三实例，拒收时不抢座，合影先于入座，补邀和重连不外泄', async t => {
  const { a, b, c, scan } = fixture(t);
  for (const p of [a, b, c]) await p.r.start();
  for (const p of [a, b, c]) p.r.transport.refreshPresence();
  for (let i = 0; i < 100 && a.r.onlinePeers().length < 2; i++) await new Promise(resolve => setTimeout(resolve, 50));
  c.r.pairing.save(a.id, { muted: true });
  const reply = await neighborhoodTool(a.r, { action: 'lounge_chat', peerId: c.id, text: '晚安' });
  assert.match(reply, /已新建客厅并向小雪发出邀请，等待对方确认入座后再聊/);
  const empty = a.r.snapshot().rooms[0];
  assert.equal(empty.members.length, 1);
  assert.equal(empty.messages.length, 0);
  c.r.pairing.save(a.id, { muted: false });
  const { roomId } = a.rpc('room_create', { peerIds: [b.id], autoInvite: true });
  const images = [{ kind: 'upload', dataUrl: 'data:image/png;base64,' + png.toString('base64') }];
  const msg = a.rpc('send', { roomId, images, text: '限定合影' });
  scan();
  const mediaId = msg.images[0].mediaId;
  assert.ok(b.r.media.has(mediaId));
  a.rpc('send', { roomId, images, text: '复用客厅合影' });
  a.rpc('room_invite', { roomId, peerIds: [c.id] });
  scan();
  a.r.lounge.onPeerOnline(c.id);
  scan();
  const later = c.r.lounge.rooms.get(roomId)!;
  assert.equal(later.roomSeq, 2);
  assert.doesNotMatch(JSON.stringify(later.messages), /合影|mediaId/);
  assert.equal(c.r.media.has(mediaId), false);
  const channel = a.r.pairing.binding(c.id).channelId;
  assert.equal(a.r.pairing.store.shared.stat('blobs/' + channel + '/img-' + mediaId + '.bin'), null);
  assert.throws(() => a.r.lounge.sendOwner(roomId, '限定', undefined, msg.images, [b.id]), /成员已变化/);
  a.rpc('send', { roomId, text: '大家好' });
  scan();
  assert.equal(later.messages.at(-1)?.text, '大家好');

  const partial = a.r.lounge.create([b.id, c.id], true);
  b.r.transport.scan();
  a.r.transport.scan();
  assert.equal(partial.members.length, 2);
  a.r.lounge.sendOwner(partial.roomId, '两位都能收到', undefined, msg.images);
  scan();
  assert.equal(c.r.lounge.rooms.get(partial.roomId)?.messages[0].images?.[0].mediaId, mediaId);
});

test('P1-03 附近拾物名移除分店，故事不带出原始地名', t => {
  const { a } = fixture(t);
  const place = saveCustomOutingPlace(a.dir, { name: '书店（南街分店）', source: 'nearby',
    keepsakes: [{ name: '书签（南街18号店）', icon: 'book', emoji: '📖', story: '在书店（南街18号店）的秘密柜台拾到' }] });
  const safe = resolveLocalOutingPlace(a.dir, place.id, true);
  assert.equal(safe.keepsakeHints?.[0].name, '书签');
  assert.doesNotMatch(JSON.stringify(safe), /南街|18号|秘密柜台/);
});

test('P1-04 老相册可用，本机宽限统计与清理一致，中转默认保留且至少三十天', t => {
  const { a, b } = fixture(t);
  mkdirSync(studioGalleryDir(a.dir), { recursive: true });
  writeFileSync(join(studioGalleryDir(a.dir), 'old.png'), png);
  writeFileSync(studioGalleryIndexPath(a.dir), JSON.stringify([{ id: 'old', relPath: 'old.png', createdAt: 1 }, { id: 'x', category: 'sprite' }]));
  assert.deepEqual(a.r.media.gallery(), [{ id: 'old', createdAt: 1 }]);
  const [image] = a.r.media.prepare([{ kind: 'gallery', galleryId: 'old' }], a.r.speaker.budget.getConfig())!;
  a.r.media.share(b.id, [image]);
  const key = 'blobs/' + a.r.pairing.binding(b.id).channelId + '/img-' + image.mediaId + '.bin';
  const path = join(a.r.pairing.store.shared.root, key);
  const now = Date.now();
  t.mock.method(Date, 'now', () => now);
  for (const age of [0, 60_000, 60_001]) {
    a.local.write('media/' + image.mediaId + '.json', { at: now - age });
    const stats = a.r.mediaStats(), n = Number(age > 60_000);
    assert.equal(stats.reclaimableCount, n);
    assert.equal(stats.reclaimableBytes, n * image.size);
    assert.equal(a.r.cleanupMedia().localRemoved, n);
  }
  const age = (days: number) => utimesSync(path, new Date(now), new Date(now - days * 86400_000));
  age(29);
  assert.equal(a.r.cleanupMedia({ cleanShared: true, maxAgeHours: 1 }).sharedRemoved, 0);
  age(31);
  assert.equal(a.r.cleanupMedia().sharedRemoved, 0);
  assert.equal(a.r.media.collectDetailed(new Set([image.mediaId]), now, { cleanShared: true }).sharedRemoved, 0);
  assert.equal(a.r.cleanupMedia({ cleanShared: true, maxAgeHours: 800 }).sharedRemoved, 0);
  assert.equal(a.r.cleanupMedia({ cleanShared: true }).sharedRemoved, 1);
});

test('P1-05 / P2-02 改期版本独立于答复，拒绝旧时段的迟到确认并定向补发真实改期时间', t => {
  const { a, b, c, scan, plan } = fixture(t);
  const planId = plan('dining');
  const current = () => a.r.plans.list()[0];
  assert.equal(current().scheduleRevision, 1);
  const spy = t.mock.method(a.r.transport, 'send');
  a.r.plans.onPeerOnline(b.id);
  const sent = () => spy.mock.calls.map(call => call.arguments[1]);
  assert.ok(!sent().some(e => e.kind === 'plan' && e.op === 'reschedule'));
  assert.ok(sent().some(e => e.kind === 'plan' && e.op === 'rsvp' && e.scheduleRevision === 1));
  const p = a.r.plans.reschedule({ planId, date: today(), startHm: '15:00', endHm: '16:00' });
  assert.equal(p.scheduleRevision, 2);
  assert.ok(p.scheduleUpdatedAt! > p.createdAt);
  b.r.plans.rsvp({ planId, status: 'accepted', note: '上一时间' });
  const count = sent().length;
  a.r.transport.scan();
  assert.equal(current().status, 'proposed');
  const repair = spy.mock.calls.slice(count).find(call => call.arguments[0] === b.id);
  assert.ok(repair);
  assert.deepEqual(repair.arguments[1], { kind: 'plan', op: 'reschedule', planId, date: today(),
    startHm: '15:00', endHm: '16:00', detail: undefined, scheduleRevision: 2, updatedAt: p.scheduleUpdatedAt });
  a.r.plans.receive(c.id, { kind: 'plan', op: 'rsvp', planId, peerId: c.id, updatedAt: Date.now() + 10000, status: 'accepted' });
  assert.equal(current().status, 'proposed');
  scan();
  assert.equal(b.r.plans.list()[0].scheduleRevision, 2);
  b.r.plans.rsvp({ planId, status: 'accepted' });
  scan();
  assert.equal(current().status, 'confirmed');
  a.r.plans.onPeerOnline(b.id);
  scan();
  assert.equal(b.r.plans.list()[0].status, 'confirmed');
  assert.equal(b.r.plans.list()[0].scheduleUpdatedAt, p.scheduleUpdatedAt);
  assert.throws(() => project({ kind: 'plan', op: 'rsvp', planId, peerId: b.id, status: 'accepted', updatedAt: 1, scheduleRevision: 0 }));
});

test('P1-06 / P2-02 只有发起人能判定错过，客机超时后仍接收完成，终态与进行中拒绝改期', t => {
  const { a, b, plan, scan } = fixture(t);
  const change = { date: today(), startHm: '12:00', endHm: '13:00' };
  assert.throws(() => a.r.plans.propose({ ...change, kind: 'dining', title: '约'.repeat(61) }), /60/);
  const planId = plan('dining', '约'.repeat(40));
  const old = b.r.plans.list()[0];
  const late = Date.parse(today() + 'T14:00:00+08:00');
  b.r.plans.evaluateDue(late, tz);
  assert.deepEqual(b.r.plans.list()[0], old);
  const { activityId } = a.r.startPlan(planId);
  assert.throws(() => a.r.plans.reschedule({ ...change, planId }), /改期/);
  a.r.plans.markStatus(planId, 'completed', activityId);
  scan();
  assert.equal(b.r.plans.list()[0].status, 'completed');
  assert.throws(() => a.r.plans.reschedule({ ...change, planId }), /改期/);
  const another = plan('outing');
  a.r.plans.evaluateDue(late, tz);
  assert.equal(a.r.plans.list().find(p => p.planId === another)?.status, 'missed');
  a.r.plans.cancel(another);
  assert.throws(() => a.r.plans.reschedule({ ...change, planId: another }), /取消/);
});

test('P2-03 提醒渲染时复核改期版本、到点窗口、赴约人和状态', t => {
  const { b, plan } = fixture(t);
  plan('visit');
  const now = Date.parse(today() + 'T12:57:00+08:00');
  let at = now;
  t.mock.method(Date, 'now', () => at);
  b.rpc('budget_config_save', { autonomy: { eventNotifyEnabled: true, eventNotifyCooldownSec: 15 } });
  const original = b.r.plans.list()[0];
  let iteration = 0;
  for (const reason of ['revision', 'expired', 'declined', 'cancelled', 'valid']) {
    at = now + 20_000 * iteration++;
    b.local.write('plans.json', [original]);
    b.r.autonomy.planDue(original);
    const event = b.queue.shift();
    assert.ok(event);
    const row = structuredClone(original);
    if (reason === 'revision') row.scheduleRevision = 2;
    if (reason === 'expired') at = Date.parse(today() + 'T13:00:00+08:00');
    if (reason === 'declined') row.members.find(m => m.peerId === b.id)!.status = 'declined';
    if (reason === 'cancelled') row.status = 'cancelled';
    b.local.write('plans.json', [row]);
    if (reason === 'valid') assert.match(event.render().text, /共同约定到点/);
    else assert.equal(event.render(), null);
  }
});

test('P1-07 四种约定开局，客厅直邀、解散收口与主房逐人邀请', t => {
  const { a, b, c, scan, plan } = fixture(t);
  for (const kind of ['lounge', 'outing', 'dining'] as const) {
    const planId = plan(kind);
    const result = a.r.startPlan(planId);
    scan();
    if (kind === 'lounge') {
      assert.equal(a.r.lounge.rooms.get(result.roomId!)!.members.length, 3);
      a.r.lounge.leave(result.roomId!);
    } else a.r[kind].leave(result.activityId);
    scan();
    for (const p of [a, b, c]) assert.equal(p.r.plans.list().find(x => x.planId === planId)?.status, 'cancelled');
  }
  const visitPlan = plan('visit');
  const visits = a.r.startPlan(visitPlan);
  scan();
  assert.deepEqual(visits.results?.map(i => i.peerId).sort(), [b.id, c.id].sort());
  for (const p of [b, c]) assert.equal(p.r.visits.snapshot().visitInvites[0].direction, 'incoming');
  assert.throws(() => a.r.startPlan(plan('visit')), /已经受邀/);
  b.r.visits.accept(b.r.visits.snapshot().visitInvites[0].visitId);
  c.r.visits.leave(c.r.visits.snapshot().visitInvites[0].visitId, true);
  scan();
  const status = () => a.r.plans.list().find(p => p.planId === visitPlan)?.status;
  assert.equal(status(), 'active');
  b.r.visits.leave(b.r.visits.snapshot().visiting!.visitId);
  scan();
  assert.equal(status(), 'completed');
  const limited = t.mock.method(a.r.visits, 'availableSeats', () => 1);
  const limitedPlan = plan('visit');
  assert.equal(a.r.startPlan(limitedPlan).results?.length, 1);
  limited.mock.restore();
  a.r.visits.tick(Date.now() + 150_000);
  assert.equal(a.r.plans.list().find(p => p.planId === limitedPlan)?.status, 'cancelled');
});

test('P1-08 / P2-05 三人同游，补记有采纳及拒绝回执，撤权移除署名后仍可同步和归档', async t => {
  const { a, b, c, joinActivity, scan } = fixture(t);
  const { activityId } = a.r.outing.create({ peerIds: [b.id, c.id], place: PUBLIC_OUTING_PLACES[0] });
  const change = joinActivity('outing', activityId);
  const trip = a.r.outing.depart(change());
  scan();
  for (const p of [b, c]) {
    const requestId = randomUUID();
    const receipt = p.r.waitForActivity(a.id, requestId);
    p.rpc('outing_add_moment', { requestId, activityId, text: '海边' });
    scan();
    assert.equal(await receipt, 'recorded');
  }
  const requestId = randomUUID(), rejected = b.r.waitForActivity(a.id, requestId);
  b.r.transport.send(a.id, { kind: 'outing', op: 'add_moment', activityId, requestId, spotName: '不存在', text: '再来' });
  scan();
  assert.equal(await rejected, 'rejected');
  a.r.pairing.save(b.id, { sharedActivities: false });
  scan();
  assert.deepEqual(c.r.outing.active!.visited[0].notes?.map(n => n.peerId), [c.id]);
  a.r.outing.advance({ ...change(), spotName: trip.place.spots[1], keepsakeName: '贝壳' });
  a.r.outing.finish(change());
  scan();
  assert.equal(c.r.outing.list()[0].publicResult.visited.length, 2);
});

for (const kind of ['dining', 'outing'] as const) {
  test('P2-01 ' + kind + ' 结算后写盘中断，重启不重复执行副作用并补完约定', async t => {
    const { a, plan, joinActivity, spawn } = fixture(t);
    const planId = plan(kind);
    const { activityId } = a.r.startPlan(planId);
    const change = joinActivity(kind, activityId!);
    if (kind === 'dining') {
      a.r.dining.step(change());
      a.r.dining.step({ ...change(), stage: 'dining' });
    } else a.r.outing.depart(change());
    let settlements = 0;
    const hooks: any = kind === 'dining' ? a.r.dining : (a.r.outing as any).hooks;
    const archive = hooks.onArchive;
    hooks.onArchive = (...args: any[]) => {
      settlements++;
      return { ...archive(...args), settledWishes: ['心愿'] };
    };
    const write = a.local.write.bind(a.local);
    const file = kind === 'dining' ? 'activities/meals.json' : 'activities/trips.json';
    const failure = t.mock.method(a.local, 'write', (key: string, data: unknown, unique?: boolean) => {
      if (key === file && settlements) throw new Error('模拟中断');
      write(key, data, unique);
    });
    assert.throws(() => a.r[kind].finish(change()), /模拟中断/);
    failure.mock.restore();
    assert.equal(settlements, 1);
    const first = a.local.read<any[]>(file, [])[0];
    await a.r.stop();
    const restarted = spawn('朝朝');
    assert.equal(restarted.r[kind].list().length, 1);
    assert.equal(restarted.r[kind].list()[0].id, first.id);
    assert.equal(restarted.r.plans.list()[0].status, 'completed');
    assert.equal(restarted.local.read<any>('activities/' + kind + '.json', null).pendingResults[0].archivePending, undefined);
  });
}

test('P2-04 / P1-10 换菜仅继承可信署名，食材超限不改桌，私房菜禁止覆盖和猜测食材', t => {
  const { a, b, c, settings, joinActivity, scan } = fixture(t);
  const { activityId } = a.r.dining.create({ peerIds: [b.id, c.id], dishes: [{ name: '白粥' }] });
  const change = joinActivity('dining', activityId);
  const name = '朝暮小番茄';
  b.r.dining.addDish({ ...change(), dish: { name, ingredients: ['番茄'] } });
  scan();
  const forged = { addedBy: randomUUID(), addedByName: '冒名' };
  const table = a.r.dining.setDishes({ ...change(), dishes: [
    { name, ingredients: ['番茄'], ...forged }, { name: '月亮羹', ingredients: ['月光'], ...forged },
  ] });
  assert.equal(table.dishes[0].addedBy, b.id);
  assert.equal(table.dishes[0].addedByName, '暮暮');
  assert.equal(table.dishes[1].addedBy, undefined);
  assert.throws(() => a.r.dining.setDishes({ ...change(), dishes: [
    { name: '甲', ingredients: Array.from({ length: 12 }, (_, i) => '料' + i) }, { name: '乙', ingredients: ['另加'] },
  ] }), /12/);
  assert.equal(change().expectedRevision, table.revision);
  a.r.dining.step(change());
  a.r.dining.step({ ...change(), stage: 'dining' });
  const result = a.r.dining.finish(change());
  const save = (dishName: string) => a.rpc('dining_save_custom_dish', { activityId, dishName });
  settings.dining = false;
  assert.throws(() => save(name), /开启.*小灶/);
  settings.dining = true;
  assert.throws(() => save('月亮羹'), /补充食材|馋虫心愿/);
  assert.ok(save(name).dishId);
  const before = readCustomDishes(a.dir);
  assert.deepEqual(before.custom[0].ingredients, ['tomato']);
  assert.throws(() => save(name), /已存在/);
  const builtin = catalog(a.dir, readDiningState(a.dir)).find(d => d.aliases.length)!;
  for (const key of [builtin.name, builtin.aliases[0], '「' + builtin.name + '」']) {
    assert.throws(() => saveNeighborhoodDishAsCustom(a.dir, { ...result, dishes: [{ name: key, ingredients: ['牛奶'] }] }, key), /已存在/);
  }
  assert.deepEqual(readCustomDishes(a.dir), before);
});

test('P1-09 暂停后主持进度和待入席都互斥，恢复前检测单宠冲突', t => {
  const { a, b, settings, scan } = fixture(t);
  const dining = a.r.dining.create({ peerIds: [b.id] });
  const outing = a.r.outing.create({ peerIds: [b.id], place: PUBLIC_OUTING_PLACES[0] });
  scan();
  b.r.dining.respond(dining.activityId, true);
  b.r.outing.respond(outing.activityId, true);
  for (const p of [a, b]) {
    p.rpc('pause');
    const world = { neighborhood: p.r, cfg: () => ({ builtinNeighborhoodEnabled: true }) };
    for (const kind of ['dining', 'outing']) {
      assert.match((CompanionWorld.prototype as any).activeNeighborhoodConflict.call(world, kind), /多宠/);
      settings.conflict = kind;
      assert.throws(() => p.rpc('resume'), /无法恢复.*单宠/);
      assert.equal(p.r.lounge.isPaused, true);
    }
  }
  settings.conflict = '';
  a.rpc('resume');
  assert.equal(a.r.lounge.isPaused, false);
});

test('P2-06 关闭或缺省时不回读邻里手账，开启时只取 bin 媒体', t => {
  const { a, b, c, joinActivity } = fixture(t);
  const { activityId } = a.r.outing.create({ peerIds: [b.id, c.id], place: PUBLIC_OUTING_PLACES[0] });
  const change = joinActivity('outing', activityId);
  const trip = a.r.outing.depart(change());
  a.r.outing.advance({ ...change(), spotName: trip.place.spots[1], keepsakeName: '幸运石' });
  a.r.outing.finish(change());
  const id = readOutingKeepsakes(a.dir)[0].id;
  const mediaId = 'a'.repeat(64);
  a.local.writeBytes('media/' + mediaId + '.bin', png);
  const rows = a.r.outing.list();
  a.local.write('activities/trips.json', [{ ...rows[0], photos: [{ mediaId, mime: 'image/png' }] }]);
  assert.equal(getKeepsakeMemoryDetail(a.dir, id).trip, null);
  assert.throws(() => getKeepsakeMemoryDetail(a.dir, id, false), /已关闭朝暮邻里/);
  assert.equal(getKeepsakeMemoryDetail(a.dir, id, true).photos[0].dataUrl, 'data:image/png;base64,' + png.toString('base64'));
});

test('P2-10 冰箱领取可超过五份，核验归属，重复领取显示实际预留份数，伴手礼仍有限额', async t => {
  const { a, b, c, scan } = fixture(t);
  assert.equal((neighborhoodSpecs[0].parameters as any).properties.quantity.maximum, 99);
  t.mock.method(b.r, 'onlinePeers', () => b.r.pairing.list());
  createPantryBridge(a.dir, () => true).putIntoLocalPantry('tomato', 12, '测试');
  const { offerId } = a.r.fridge.offer({ ingredientId: 'tomato', quantity: 12 });
  scan();
  const take = (args: Record<string, unknown>) => neighborhoodTool(b.r, { action: 'fridge_take', offerId, ...args });
  await assert.rejects(take({ peerId: c.id }), /所有者/);
  await assert.rejects(take({ peerId: a.id, peerName: '小雪' }), /所有者/);
  await assert.rejects(take({ peerName: '小雪' }), /所有者/);
  assert.match(await take({ peerId: a.id, quantity: 8 }), /× 8 份/);
  assert.match(await take({ peerName: '朝朝', quantity: 2 }), /× 8 份/);
  scan();
  assert.equal(readPantry(b.dir).items.find(i => i.ingredientId === 'tomato')?.qty, 8);
  await assert.rejects(neighborhoodTool(b.r, { action: 'mail_send', peerId: a.id, body: '你好',
    giftCode: NEIGHBOR_GIFT_CATALOG[0].code, quantity: 6 }), /5 份/);
});
