import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { readCustomDishes, readDiningProfile, readPantry, writeDiningProfile } from '../src/dining/store.ts';
import { readMilestones } from '../src/life/milestones.ts';
import { readDayActual, writeDayPlan } from '../src/life/store.ts';
import { getKeepsakeMemoryDetail, placeKeepsakeInRoom } from '../src/outing/room-bridge.ts';
import { addOutingWish, readOutingKeepsakes, readOutingState, readOutingWishes } from '../src/outing/store.ts';
import { PUBLIC_OUTING_PLACES } from '../src/neighborhood/shared-types.ts';
import type { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { localParts } from '../src/time.ts';
import { create, defaults } from '../src/index.ts';

type WorldPet = {
  id: string;
  name: string;
  dir: string;
  world: any;
  r: NeighborhoodRuntime;
  queue: any[];
  rpc: (method: string, input?: Record<string, unknown>) => any;
  panel: (method: string, input?: Record<string, unknown>) => Promise<any>;
};

function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'nb-r10-'));
  const shared = join(root, 'shared');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const pets: WorldPet[] = [];
  let port = 14800;

  return async function spawn(name: string): Promise<WorldPet> {
    const dir = join(root, name);
    const queue: any[] = [];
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
      pushEvent: (ev: any) => {
        queue.push(ev);
        return { cursor: events.length };
      },
      pushDeferred: (ev: any) => {
        queue.push(ev);
        return true;
      },
      store: { latestCursor: () => events.length, range: () => events },
      log: { info() {}, warn() {}, error() {} },
    });
    t.after(async () => { await world.stop(); });
    world.state.sleeping = false;
    const r: NeighborhoodRuntime = world.neighborhood;
    r.invoke('neighborhood_budget_config_save', { autonomy: { eventNotifyEnabled: false } });
    r.pairing.store.announce(port++);
    const ui = world.webUi();
    const pet: WorldPet = {
      id: r.pairing.store.identity.peerId,
      name,
      dir: r.dataDir,
      world,
      r,
      queue,
      rpc: (method, input = {}) => r.invoke(method.startsWith('neighborhood_') ? method : 'neighborhood_' + method, input),
      panel: (method, input = {}) => Promise.resolve(ui.invoke('life', method, [input])),
    };
    pets.push(pet);
    return pet;
  };
}

function scan(...pets: WorldPet[]) {
  for (let i = 0; i < 3; i++) {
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
      a.r.pairing.save(b.id, { sharedActivities: true, lounge: true, wake: true, sharedFridge: true });
      b.r.pairing.save(a.id, { sharedActivities: true, lounge: true, wake: true, sharedFridge: true });
    }
  }
  scan(...pets);
}

test('R10-1 多宠聚餐成果全打通：馋虫心愿、生活实录、加菜署名与食材清理、客机补留热饭及存私房菜', async t => {
  const spawn = setup(t);
  const a = await spawn('朝朝'), b = await spawn('暮暮'), c = await spawn('小雪');
  await connect(a, b, c);

  // 给乙和甲各放一条馋虫心愿。
  for (const pet of [a, b]) {
    const profile = readDiningProfile(pet.dir);
    profile.wishes.push({
      id: 'wish-' + pet.name,
      dishName: '番茄牛腩锅',
      note: '天冷就想喝热汤',
      createdAt: Date.now() - 3600_000,
      done: false,
    });
    writeDiningProfile(pet.dir, profile);
  }

  // 甲发起共厨带初始自由乱炖食材，随后换菜验证旧食材清理（P1-14）。
  const created = a.rpc('dining_create', {
    peerIds: [b.id, c.id],
    title: '冬日暖锅夜',
    mode: 'cook',
    dishes: [{ name: '番茄鸡蛋面', ingredients: ['鸡蛋', '番茄'] }],
    freeCookIngredients: ['鸡蛋', '番茄'],
  });
  assert.deepEqual(created.freeCookIngredients, ['鸡蛋', '番茄']);
  const replaced = a.rpc('dining_set_dishes', {
    activityId: created.activityId,
    expectedRevision: created.revision,
    dishes: [{ name: '清炖排骨' }],
  });
  assert.equal(replaced.freeCookIngredients, undefined);

  scan(b, c);
  b.rpc('dining_accept', { activityId: created.activityId });
  c.rpc('dining_accept', { activityId: created.activityId });
  scan(a, b, c);

  // 客机乙在入席后添加带食材的自由菜「番茄牛腩锅」，检验署名和独立 ingredients。
  b.rpc('dining_add_dish', {
    activityId: created.activityId,
    expectedRevision: b.r.dining.active!.revision,
    dish: { name: '番茄牛腩锅', flavor: '浓郁', ingredients: ['牛肉', '番茄'] },
    freeCookIngredients: ['牛肉', '番茄'],
  });
  scan(a, b, c);
  const added = a.r.dining.active!.dishes.find(d => d.name === '番茄牛腩锅')!;
  assert.equal(added.addedBy, b.id);
  assert.equal(added.addedByName, '暮暮');
  assert.deepEqual(added.ingredients, ['牛肉', '番茄']);

  // 推进至聚餐并收桌（主厨收桌时不勾选留饭，测试客机事后补留热饭）。
  while (a.r.dining.active!.stage !== 'dining') {
    a.rpc('dining_step', { activityId: created.activityId, expectedRevision: a.r.dining.active!.revision });
    scan(b, c);
  }
  const finished = a.rpc('dining_finish', { activityId: created.activityId, expectedRevision: a.r.dining.active!.revision });
  scan(a, b, c);

  // 验证甲乙双方馋虫心愿都已自动勾销且记入本地食记与今日生活实录。
  const today = localParts(new Date(finished.finishedAt), 'Asia/Shanghai').date;
  for (const pet of [a, b]) {
    const meal = pet.rpc('dining_meals').find((m: any) => m.activityId === created.activityId);
    assert.ok(meal);
    assert.deepEqual(meal.settledWishes, ['番茄牛腩锅']);
    const wish = readDiningProfile(pet.dir).wishes.find(w => w.dishName === '番茄牛腩锅')!;
    assert.equal(wish.done, true);
    assert.equal(wish.mealId, 'nb-meal-' + created.activityId);
    const actual = readDayActual(pet.dir, today);
    assert.ok(actual.done.some(r => r.sourceRef === 'nb-dining:' + created.activityId));
  }

  // 客机乙一键给主人留热饭（指定番茄牛腩锅），验证进入乙的小灶暖心格且标记 ownerMealLeft。
  b.rpc('dining_leave_owner_meal', { activityId: created.activityId, dishName: '番茄牛腩锅' });
  const bPantry = readPantry(b.dir);
  const left = bPantry.leftovers.find(item => item.id === 'nb-meal-' + created.activityId);
  assert.ok(left);
  assert.equal(left.dishName, '番茄牛腩锅');
  assert.equal(b.rpc('dining_meals')[0].ownerMealLeft, true);

  // 客机丙把乙加的「番茄牛腩锅」一键存为本机私房菜。
  const saved = c.rpc('dining_save_custom_dish', { activityId: created.activityId, dishName: '番茄牛腩锅' });
  assert.equal(saved.ok, true);
  assert.ok(saved.dishId);
  const cCustom = readCustomDishes(c.dir);
  assert.ok(cCustom.custom.some(d => d.name === '番茄牛腩锅'));

  // 验证邀请写感言携带添菜详情与乱炖食材。
  a.rpc('dining_ask_note', { activityId: created.activityId });
  const deferred = a.queue.at(-1);
  const rendered = deferred.render();
  assert.match(rendered.text, /暮暮添菜/);
  assert.match(rendered.text, /牛肉、番茄/);
});

test('R10-2 三宠同游离队/召回区间精准结算、客机共创瞬间、小房间回读与升格纪念墙', async t => {
  const spawn = setup(t);
  const a = await spawn('朝朝'), b = await spawn('暮暮'), c = await spawn('小雪');
  await connect(a, b, c);

  // 给甲和乙挂上「临海栈道」的想去心愿。
  for (const pet of [a, b]) {
    addOutingWish(pet.dir, { placeId: 'sea-boardwalk', placeName: '临海栈道', note: '想听听海浪' });
  }

  const place = PUBLIC_OUTING_PLACES[0];
  const session = a.rpc('outing_create', {
    peerIds: [b.id, c.id],
    title: '三宠听海行',
    place,
  });
  scan(b, c);
  b.rpc('outing_accept', { activityId: session.activityId });
  c.rpc('outing_accept', { activityId: session.activityId });
  scan(a, b, c);

  // 出发到第 1 站「白灯塔」。
  a.rpc('outing_depart', { activityId: session.activityId, expectedRevision: a.r.outing.active!.revision });
  scan(b, c);

  // 乙中途离队，甲和丙去第 2 站「潮池边」并拾取「小螃蟹贝壳」。
  b.rpc('outing_leave', { activityId: session.activityId });
  scan(a, c);
  a.rpc('outing_advance', {
    activityId: session.activityId,
    expectedRevision: a.r.outing.active!.revision,
    spotName: '潮池边',
    moment: '潮水退下去露出星点贝壳。',
    keepsakeName: '小螃蟹贝壳',
    keepsakeEmoji: '🐚',
    keepsakeStory: '甲和丙在潮池边捡到的亮晶晶贝壳。',
  });
  scan(a, b, c);

  // 甲召回乙重新入队，三宠一起走第 3 站「听浪亭」并拾取「海风明信片」。
  a.rpc('outing_invite_more', { activityId: session.activityId, peerIds: [b.id] });
  scan(b);
  b.rpc('outing_accept', { activityId: session.activityId });
  scan(a, b, c);
  a.rpc('outing_advance', {
    activityId: session.activityId,
    expectedRevision: a.r.outing.active!.revision,
    spotName: '听浪亭',
    moment: '三个人在亭子里一起听风。',
    keepsakeName: '海风明信片',
    keepsakeEmoji: '📮',
    keepsakeStory: '听浪亭邮筒旁盖章留念。',
  });
  scan(a, b, c);

  // 客机乙和丙在第 3 站各自补记署名瞬间（P1-05）。
  b.rpc('outing_add_moment', { activityId: session.activityId, spotName: '听浪亭', text: '赶回来吹风太值啦！' });
  scan(a, b, c);
  c.rpc('outing_add_moment', { activityId: session.activityId, spotName: '听浪亭', text: '海风把围巾吹得乱飘～' });
  scan(a, b, c);
  const step3 = a.r.outing.active!.visited.find(v => v.spotName === '听浪亭')!;
  assert.equal(step3.notes?.length, 2);
  assert.equal(step3.notes![0].displayName, '暮暮');
  assert.equal(step3.notes![1].displayName, '小雪');

  // 返程结算。
  a.rpc('outing_finish', { activityId: session.activityId, expectedRevision: a.r.outing.active!.revision });
  scan(a, b, c);

  // 验证甲和丙：走过全部 3 站，拾物架有 2 件拾物。
  for (const pet of [a, c]) {
    const trip = pet.rpc('outing_trips').find((x: any) => x.activityId === session.activityId);
    assert.deepEqual(trip.settledSpots, ['白灯塔', '潮池边', '听浪亭']);
    const keepsakes = readOutingKeepsakes(pet.dir).filter(k => k.tripId === 'nb-trip-' + session.activityId);
    assert.equal(keepsakes.length, 2);
  }

  // 核心断言：验证乙的离队区间结算（P1-12）——仅结算第 1 和第 3 站，不结算离队期间的第 2 站和第 2 站拾物！
  const bTrip = b.rpc('outing_trips').find((x: any) => x.activityId === session.activityId);
  assert.deepEqual(bTrip.settledSpots, ['白灯塔', '听浪亭']);
  const bKeepsakes = readOutingKeepsakes(b.dir).filter(k => k.tripId === 'nb-trip-' + session.activityId);
  assert.deepEqual(bKeepsakes.map(k => k.name), ['海风明信片']);

  // 验证想去清单与足迹点亮。
  assert.ok(bTrip.settledWishes?.includes('临海栈道'));
  assert.equal(readOutingWishes(b.dir)[0].done, true);
  assert.ok(readOutingState(b.dir).footprints['sea-boardwalk']?.spots.includes('听浪亭'));
  assert.ok(!readOutingState(b.dir).footprints['sea-boardwalk']?.spots.includes('潮池边'));

  // 验证共同拾物摆进小房间后，小房间详情可完整回读共同手账（P1-07）。
  const placed = placeKeepsakeInRoom(b.dir, bKeepsakes[0].id);
  assert.ok(placed.objectId);
  const detail = getKeepsakeMemoryDetail(b.dir, bKeepsakes[0].id, true);
  assert.equal(detail.placeName, '临海栈道');
  assert.match(detail.companion, /朝朝.*暮暮.*小雪/);
  assert.ok(detail.trip);
  assert.equal(detail.trip!.visited.length, 3);

  // 验证一键升格纪念墙且重复调用幂等（P1-07）。
  const m1 = b.rpc('outing_promote_milestone', { activityId: session.activityId, theme: 'sage' });
  const m2 = b.rpc('outing_promote_milestone', { activityId: session.activityId, title: '三宠海风纪念', theme: 'rose' });
  assert.equal(m1.milestoneId, m2.milestoneId);
  const cards = readMilestones(b.dir);
  const card = cards.find(item => item.id === m1.milestoneId)!;
  assert.equal(card.title, '三宠海风纪念');
  assert.match(card.userNote, /白灯塔 → 听浪亭/);
});

test('R10-3 共同约定全生命周期：改期提案 → 改期重置 → 到点唯一提醒 → 按约开局仅邀应约者 → 收桌自动完成 & 超时 missed', async t => {
  const spawn = setup(t);
  const a = await spawn('朝朝'), b = await spawn('暮暮'), c = await spawn('小雪');
  await connect(a, b, c);

  const today = localParts(new Date(), 'Asia/Shanghai').date;
  const plan = a.rpc('plan_propose', {
    date: today,
    startHm: '12:00',
    endHm: '13:30',
    kind: 'dining',
    title: '中午一起煮火锅',
    detail: '自带最爱的丸子',
    peerIds: [b.id, c.id],
  });
  scan(b, c);

  // 乙答应，丙提议改到 18:00-19:30。
  b.rpc('plan_rsvp', { planId: plan.planId, status: 'accepted', note: '好耶！' });
  c.rpc('plan_rsvp', {
    planId: plan.planId,
    status: 'reschedule',
    proposedDate: today,
    proposedStartHm: '18:00',
    proposedEndHm: '19:30',
    note: '中午有课，晚上更有空',
  });
  scan(a, b, c);
  const cMember = a.rpc('plan_list')[0].members.find((m: any) => m.peerId === c.id);
  assert.equal(cMember.proposedStartHm, '18:00');
  assert.equal(cMember.proposedEndHm, '19:30');

  // 甲采纳改期，验证所有伙伴重置为 invited 且计划回到 proposed。
  a.rpc('plan_reschedule', {
    planId: plan.planId,
    date: today,
    startHm: '18:00',
    endHm: '19:30',
    detail: '改成晚上吃暖锅',
  });
  scan(a, b, c);
  for (const pet of [a, b, c]) {
    const row = pet.rpc('plan_list')[0];
    assert.equal(row.startHm, '18:00');
    assert.equal(row.status, 'proposed');
    assert.equal(row.members.find((m: any) => m.peerId === b.id).status, 'invited');
    assert.equal(row.members.find((m: any) => m.peerId === c.id).status, 'invited');
  }

  // 乙重新答应，丙婉拒。
  b.rpc('plan_rsvp', { planId: plan.planId, status: 'accepted' });
  c.rpc('plan_rsvp', { planId: plan.planId, status: 'declined', note: '临时加班' });
  scan(a, b, c);
  assert.equal(a.rpc('plan_list')[0].status, 'confirmed');

  // 模拟到点窗口（17:58）：全局仅触发一次 dueNotifiedAt。
  const dueMs = new Date(`${today}T17:58:00+08:00`).getTime();
  const due1 = a.r.plans.evaluateDue(dueMs, 'Asia/Shanghai');
  const due2 = a.r.plans.evaluateDue(dueMs + 60_000, 'Asia/Shanghai');
  assert.equal(due1.length, 1);
  assert.equal(due2.length, 0);
  assert.equal(a.rpc('plan_list')[0].dueNotifiedAt, dueMs);

  // 甲按约开局：只邀请已答应的乙，绝不邀婉拒的丙！
  const started = a.rpc('plan_start', { planId: plan.planId });
  assert.equal(started.ok, true);
  assert.ok(started.activityId);
  scan(a, b, c);
  assert.equal(a.r.dining.active!.participants.some(p => p.peerId === b.id), true);
  assert.equal(a.r.dining.active!.participants.some(p => p.peerId === c.id), false);
  assert.equal(b.rpc('plan_list')[0].status, 'active');
  assert.equal(b.rpc('plan_list')[0].linkedActivityId, started.activityId);

  // 乙入席、推进至聚餐并收桌，验证约定自动进入 completed。
  b.rpc('dining_accept', { activityId: started.activityId });
  scan(a, b);
  while (a.r.dining.active!.stage !== 'dining') {
    a.rpc('dining_step', { activityId: started.activityId, expectedRevision: a.r.dining.active!.revision });
    scan(b);
  }
  a.rpc('dining_finish', { activityId: started.activityId, expectedRevision: a.r.dining.active!.revision });
  scan(a, b, c);
  assert.equal(a.rpc('plan_list')[0].status, 'completed');
  assert.equal(b.rpc('plan_list')[0].status, 'completed');

  // 新建一条超时的约定，验证自动标记 missed 且不再进入 activeOn。
  const latePlan = a.rpc('plan_propose', {
    date: today,
    startHm: '08:00',
    endHm: '09:00',
    kind: 'lounge',
    title: '早茶闲聊',
    peerIds: [b.id],
  });
  scan(b);
  const afterMs = new Date(`${today}T10:00:00+08:00`).getTime();
  a.r.plans.evaluateDue(afterMs, 'Asia/Shanghai');
  scan(b);
  const missed = a.rpc('plan_list').find((p: any) => p.planId === latePlan.planId);
  assert.equal(missed.status, 'missed');
  assert.equal(a.r.plans.activeOn(today).some(p => p.planId === latePlan.planId), false);
});

test('R10-4 单/多宠同类活动互斥，且多宠活动期间日程切段静默避让不打扰', async t => {
  const spawn = setup(t);
  const a = await spawn('朝朝'), b = await spawn('暮暮');
  await connect(a, b);

  // 多宠聚餐进行中，拦截单宠小灶开灶，且 getActiveDining 返回 nb: 标识。
  const meal = a.rpc('dining_create', { peerIds: [b.id], title: '邻里宵夜', dishes: [{ name: '鸡蛋面' }] });
  assert.match(a.world.getActiveDining().id, /^nb:/);
  await assert.rejects(() => a.panel('dining_cook', { dish: '番茄炒蛋' }), /多宠聚餐/);

  // 写入今日日程并触发跨时段检查：验证多宠进行中静默避让不推送 companion.life.moment！
  const today = localParts(new Date(), 'Asia/Shanghai').date;
  writeDayPlan(a.dir, {
    date: today,
    dayType: { id: 'cozy', name: '宅家日', emoji: '🏠', desc: '慢节奏' },
    source: 'template',
    generatedAt: Date.now(),
    items: [
      { start: '09:00', end: '12:00', category: 'free', location: '书房', activity: '看书' },
      { start: '12:00', end: '14:00', category: 'meal', location: '餐厅', activity: '午饭' },
    ],
  });
  a.queue.length = 0;
  await a.world.life.tick(new Date(`${today}T11:30:00+08:00`));
  await a.world.life.tick(new Date(`${today}T12:10:00+08:00`));
  assert.equal(a.queue.some(ev => ev.type === 'companion.life.moment'), false);

  // 收掉多宠聚餐，开单宠小灶后反过来拦截多宠聚餐。
  a.rpc('dining_leave', { activityId: meal.activityId });
  await a.panel('dining_cook', { dish: '番茄炒蛋' });
  assert.throws(() => a.rpc('dining_create', { peerIds: [b.id], title: '冲突局', dishes: [{ name: '鸡蛋面' }] }), /单宠小灶/);

  // 多宠同游进行中，拦截单宠漫游出发，且 getActiveOuting 返回 nb: 标识。
  const trip = a.rpc('outing_create', { peerIds: [b.id], place: PUBLIC_OUTING_PLACES[0] });
  assert.match(a.world.getActiveOuting().id, /^nb:/);
  await assert.rejects(() => a.panel('outing_go', { place: 'sea-boardwalk' }), /多宠同游/);
  a.rpc('outing_leave', { activityId: trip.activityId });
});
