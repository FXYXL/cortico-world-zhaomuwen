import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { create, defaults } from '../src/index.ts';
import { COMPANION_WORLD } from '../src/definition.ts';
import type {
  LocalNeighborhoodMeal, LocalNeighborhoodTrip, NeighborhoodMemoriesResult, SharedPlanAppointment,
  SharedPlanRebookDraft,
} from '../src/neighborhood/shared-types.ts';

function setupPeers(t: TestContext, names: string[]) {
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-r16-'));
  const errors: unknown[] = [];
  const notices: unknown[] = [];
  const make = (displayName: string, folder: string) => {
    const privateDir = join(root, folder);
    mkdirSync(privateDir, { recursive: true });
    const rt = new NeighborhoodRuntime({
      privateDir,
      sharedDir: join(root, 'shared'),
      displayName,
      timezone: () => 'Asia/Shanghai',
      busy: () => false,
      error: err => errors.push(err),
      host: { store: { latestCursor: () => 0, range: () => [] }, pushDeferred: ev => notices.push(ev) },
    });
    rt.invoke('neighborhood_budget_config_save', { autonomy: { eventNotifyEnabled: false, autonomousEnabled: false } });
    rt.pairing.store.announce(14000 + Math.floor(Math.random() * 5000));
    return rt;
  };
  const pets = names.map((name, idx) => make(name, `pet-${idx}-${name}`));
  t.after(async () => {
    try {
      await Promise.all(pets.map(p => p.stop().catch(() => {})));
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });
  const host = pets[0];
  for (const peer of pets.slice(1)) {
    const card = host.pairing.create();
    peer.pairing.accept(card);
    host.pairing.confirm(card.inviteId, card.code);
    peer.pairing.confirm(card.inviteId, card.code);
    host.pairing.poll();
  }
  return { root, host, pets, errors, notices, make };
}

test('R16-1：双宠与四宠从食记/手账生成只读再约草稿，支持同名不串人、改名保身份、离队重入验证与解绑不按同名追认', async t => {
  // 构造四宠：甲 + 两位同名「小雪」（雪A 与 雪B）+ 丙
  const { host, pets, notices, make } = setupPeers(t, ['甲', '小雪', '小雪', '丙']);
  const [, snowA, snowB, bing] = pets;
  const aid = host.snapshot().identity.peerId;
  const snowAId = snowA.snapshot().identity.peerId;
  const snowBId = snowB.snapshot().identity.peerId;
  const bingId = bing.snapshot().identity.peerId;

  // 写入一篇只有甲 + 雪A 参与的聚餐食记（含私人备注，验证绝不复制私人备注；雪B 未参与绝不误入！）
  const mealId = randomUUID();
  const now = Date.now();
  const meal: LocalNeighborhoodMeal = {
    id: 'meal-1',
    activityId: mealId,
    publicResult: {
      activityId: mealId, hostId: aid, hostName: '甲', title: '暖冬番茄锅',
      dishes: [{ name: '番茄牛腩锅' }], createdAt: now - 600_000, revision: 3, stage: 'finished', finishedAt: now,
      participants: [
        { peerId: aid, displayName: '甲', status: 'joined', joinedRevision: 1 },
        { peerId: snowAId, displayName: '小雪', status: 'joined', joinedRevision: 1 },
      ],
      actions: [],
    },
    myNote: '绝密私人餐后日记PRIVATE_NOTE_777',
    starred: false,
    savedAt: now,
  };
  (host.dining as unknown as { meals: LocalNeighborhoodMeal[] }).meals = [meal];

  // 雪A 改名为「冬雪」，验证再约草稿仍按稳定 peerId 精准命中雪A 并展示新昵称，绝不串到同名雪B！
  snowA.invoke('neighborhood_profile_save', { displayName: '冬雪' });
  host.transport.scan();
  const mealDraft = host.invoke('neighborhood_plan_rebook_draft', { kind: 'dining', activityId: mealId }) as SharedPlanRebookDraft;
  assert.equal(mealDraft.kind, 'dining');
  assert.equal(mealDraft.title, '再约聚餐 · 暖冬番茄锅');
  assert.doesNotMatch(JSON.stringify(mealDraft), /PRIVATE_NOTE_777/);
  assert.deepEqual(mealDraft.eligiblePeerIds, [snowAId]);
  assert.equal(mealDraft.candidates.length, 1);
  assert.equal(mealDraft.candidates[0].peerId, snowAId);
  assert.equal(mealDraft.candidates[0].displayName, '冬雪');
  // 打开草稿纯只读，绝不唤醒 AI 或写入约定。
  assert.equal(notices.length, 0);
  assert.equal(host.plans.list().length, 0);

  // 构造一篇四宠同游手账：雪A 离队重入（有效）、雪B 全程在队（有效）、丙 declined（必须排除！）
  const tripId = randomUUID();
  const trip: LocalNeighborhoodTrip = {
    id: 'trip-1',
    activityId: tripId,
    publicResult: {
      activityId: tripId, leaderId: aid, leaderName: '甲', title: '海风漫步',
      place: { placeId: 'sea-boardwalk', name: '临海栈道', theme: 'nature', spots: ['白灯塔', '潮池边', '听浪亭'] },
      createdAt: now - 900_000, revision: 6, stage: 'finished', finishedAt: now,
      participants: [
        { peerId: aid, displayName: '甲', status: 'joined', joinedRevision: 1 },
        { peerId: snowAId, displayName: '冬雪', status: 'joined', previousIntervals: [[1, 3]], joinedRevision: 5 },
        { peerId: snowBId, displayName: '小雪', status: 'joined', joinedRevision: 1 },
        { peerId: bingId, displayName: '丙', status: 'declined' },
      ],
      visited: [
        { spotName: '白灯塔', moment: '吹海风', at: now - 500_000, revision: 2 },
        { spotName: '听浪亭', moment: '看落日', at: now - 100_000, revision: 6 },
      ],
      keepsakes: [], votes: [], actions: [],
    },
    myNote: '绝密私人手账PRIVATE_TRIP_888',
    starred: false,
    savedAt: now,
  };
  (host.outing as unknown as { trips: LocalNeighborhoodTrip[] }).trips = [trip];

  // 将雪B 设为静音，同时解绑雪A 后再重新绑定一个同名叫「冬雪」的新宠，验证绝不按同名追认新绑定！
  host.invoke('neighborhood_permissions_save', { peerId: snowBId, permissions: { muted: true } });
  host.invoke('neighborhood_binding_remove', { peerId: snowAId });
  const imposter = make('冬雪', 'imposter-snow');
  t.after(async () => { await imposter.stop().catch(() => {}); });
  const card = host.pairing.create();
  imposter.pairing.accept(card);
  host.pairing.confirm(card.inviteId, card.code);
  imposter.pairing.confirm(card.inviteId, card.code);
  host.pairing.poll();

  const tripDraft = host.invoke('neighborhood_plan_rebook_draft', { kind: 'outing', activityId: tripId }) as SharedPlanRebookDraft;
  assert.equal(tripDraft.title, '再约同游 · 临海栈道');
  assert.doesNotMatch(JSON.stringify(tripDraft), /PRIVATE_TRIP_888/);
  // 丙（declined）不在候选里；新绑定的同名「冬雪」绝不混入候选！
  assert.equal(tripDraft.candidates.some(c => c.peerId === bingId), false);
  assert.equal(tripDraft.candidates.some(c => c.peerId === imposter.snapshot().identity.peerId), false);
  assert.equal(tripDraft.candidates.find(c => c.peerId === snowAId)?.eligible, false);
  assert.equal(tripDraft.candidates.find(c => c.peerId === snowAId)?.reason, '已解除绑定');
  assert.equal(tripDraft.candidates.find(c => c.peerId === snowBId)?.eligible, false);
  assert.equal(tripDraft.candidates.find(c => c.peerId === snowBId)?.reason, '已静音');
  assert.deepEqual(tripDraft.eligiblePeerIds, []);
  assert.ok(tripDraft.unavailableReason);

  // 归档删除后无法再打开草稿。
  (host.dining as unknown as { meals: LocalNeighborhoodMeal[] }).meals = [];
  assert.throws(() => host.invoke('neighborhood_plan_rebook_draft', { kind: 'dining', activityId: mealId }), /找不到/);
});

test('R16-2：发约幂等（响应丢失重试只生成一条约定且补投未送达收件人、换参冲突与权限重查）', async t => {
  const { host, pets } = setupPeers(t, ['甲', '乙', '丙']);
  const [, yi, bing] = pets;
  const yiId = yi.snapshot().identity.peerId;
  const bingId = bing.snapshot().identity.peerId;

  // 丙关闭共同活动权限时，服务端 propose 必须拦截聚餐/同游约会。
  host.invoke('neighborhood_permissions_save', { peerId: bingId, permissions: { sharedActivities: false } });
  assert.throws(() => host.invoke('neighborhood_plan_propose', {
    date: '2099-05-01', startHm: '18:30', endHm: '20:00', kind: 'dining', title: '周末火锅',
    peerIds: [yiId, bingId], clientRequestId: 'rebook-op-deny',
  }), /未开启共同聚餐与漫游权限/);
  host.invoke('neighborhood_permissions_save', { peerId: bingId, permissions: { sharedActivities: true } });

  // 模拟首次发约时对丙投递抛错（仅乙成功送达），随后客户端因响应丢失用同一 clientRequestId 重试！
  const origSend = host.transport.send.bind(host.transport);
  let failBingOnce = true;
  t.mock.method(host.transport, 'send', (peer: string, ev: Parameters<typeof origSend>[1]) => {
    if (peer === bingId && failBingOnce) {
      failBingOnce = false;
      throw new Error('模拟中转盘瞬断');
    }
    return origSend(peer, ev);
  });

  const first = host.invoke('neighborhood_plan_propose', {
    date: '2099-05-01', startHm: '18:30', endHm: '20:00', kind: 'dining', title: '再约聚餐 · 暖冬番茄锅',
    peerIds: [yiId, bingId], clientRequestId: 'rebook-op-1',
  }) as SharedPlanAppointment;
  assert.ok(first.deliveryWarning);
  assert.equal(host.plans.list().length, 1);

  // 重试同一 clientRequestId：复用同一 planId，不建第二条，并自动补投给丙！
  const retry = host.invoke('neighborhood_plan_propose', {
    date: '2099-05-01', startHm: '18:30', endHm: '20:00', kind: 'dining', title: '再约聚餐 · 暖冬番茄锅',
    peerIds: [yiId, bingId], clientRequestId: 'rebook-op-1',
  }) as SharedPlanAppointment;
  assert.equal(retry.planId, first.planId);
  assert.equal(host.plans.list().length, 1);
  assert.equal(retry.deliveryWarning, undefined);

  yi.transport.scan();
  bing.transport.scan();
  assert.equal(yi.plans.list().filter(p => p.planId === first.planId).length, 1);
  assert.equal(bing.plans.list().filter(p => p.planId === first.planId).length, 1);

  // 同一 clientRequestId 换参数必须报冲突。
  assert.throws(() => host.invoke('neighborhood_plan_propose', {
    date: '2099-05-02', startHm: '18:30', endHm: '20:00', kind: 'dining', title: '改期标题',
    peerIds: [yiId], clientRequestId: 'rebook-op-1',
  }), /冲突/);

  // R16.1 P1-2：同一 clientRequestId 仅格式差异（'9:00' vs '09:00' / 首尾空格 / 空 detail）应幂等命中而非误报冲突；含自己必拒。
  const hostId = host.snapshot().identity.peerId;
  assert.throws(() => host.invoke('neighborhood_plan_propose', {
    date: '2099-05-03', startHm: '9:00', endHm: '10:30', kind: 'dining', title: '晨茶',
    peerIds: [hostId, yiId], clientRequestId: 'rebook-self-reject',
  }), /不能邀请自己/);
  const normFirst = host.invoke('neighborhood_plan_propose', {
    date: '2099-05-03', startHm: '9:00', endHm: '10:30', kind: 'dining', title: '  早茶约会  ', detail: '   ',
    peerIds: [yiId], clientRequestId: 'rebook-norm-1',
  }) as SharedPlanAppointment;
  const normRetry = host.invoke('neighborhood_plan_propose', {
    date: '2099-05-03', startHm: '09:00', endHm: '10:30', kind: 'dining', title: '早茶约会',
    peerIds: [yiId], clientRequestId: 'rebook-norm-1',
  }) as SharedPlanAppointment;
  assert.equal(normRetry.planId, normFirst.planId);

  // R16.1 P0-1：对端单向关闭 sharedActivities 时，草稿/发约拦截；对端静音发起人时 receive 拒收不落盘。
  bing.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { sharedActivities: false } });
  host.transport.scan();
  assert.throws(() => host.invoke('neighborhood_plan_propose', {
    date: '2099-05-04', startHm: '18:00', endHm: '19:30', kind: 'dining', title: '对端关权验证',
    peerIds: [bingId], clientRequestId: 'rebook-remote-deny',
  }), /未开启共同聚餐与漫游权限/);
  bing.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { sharedActivities: true, muted: true } });
  host.transport.scan();
  const mutedPlan = host.invoke('neighborhood_plan_propose', {
    date: '2099-05-04', startHm: '18:00', endHm: '19:30', kind: 'lounge', title: '静音端拒收验证',
    peerIds: [bingId], clientRequestId: 'rebook-remote-muted',
  }) as SharedPlanAppointment;
  bing.transport.scan();
  assert.equal(bing.plans.list().some(p => p.planId === mutedPlan.planId), false);
  bing.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { muted: false } });

  // R16.1 P0-2：首次对丙投递失败后发起人取消该约定，再重放同 clientRequestId 绝不复活僵尸约定给丙！
  let failBingCancel = true;
  t.mock.method(host.transport, 'send', (peer: string, ev: Parameters<typeof origSend>[1]) => {
    if (peer === bingId && failBingCancel) {
      failBingCancel = false;
      throw new Error('模拟取消前瞬断');
    }
    return origSend(peer, ev);
  });
  const toCancel = host.invoke('neighborhood_plan_propose', {
    date: '2099-05-05', startHm: '18:30', endHm: '20:00', kind: 'dining', title: '待取消防复活',
    peerIds: [yiId, bingId], clientRequestId: 'rebook-cancel-no-zombie',
  }) as SharedPlanAppointment;
  host.invoke('neighborhood_plan_cancel', { planId: toCancel.planId });
  const afterCancelReplay = host.invoke('neighborhood_plan_propose', {
    date: '2099-05-05', startHm: '18:30', endHm: '20:00', kind: 'dining', title: '待取消防复活',
    peerIds: [yiId, bingId], clientRequestId: 'rebook-cancel-no-zombie',
  }) as SharedPlanAppointment;
  assert.equal(afterCancelReplay.status, 'cancelled');
  bing.transport.scan();
  assert.equal(bing.plans.list().some(p => p.planId === toCancel.planId && p.status !== 'cancelled'), false);

  // R16.1 P1-1：同游中甲早离队（走站 A）、丙晚加入（走站 B）无共同区间/共同站点，甲再约草稿严禁拉入丙！
  const tripNoOverlapId = randomUUID();
  const nowOverlap = Date.now();
  (host.outing as unknown as { trips: LocalNeighborhoodTrip[] }).trips = [{
    id: tripNoOverlapId, activityId: tripNoOverlapId, myNote: '', savedAt: nowOverlap, starred: false,
    publicResult: {
      activityId: tripNoOverlapId, title: '错峰海边', leaderId: yiId, leaderName: '乙',
      place: { placeId: 'seaside_boardwalk', name: '临海栈道', theme: 'nature', spots: ['海风长廊', '灯塔尽头'] },
      createdAt: nowOverlap - 5000, revision: 6, stage: 'finished', finishedAt: nowOverlap,
      participants: [
        { peerId: yiId, displayName: '乙', status: 'joined', joinedRevision: 1 },
        { peerId: hostId, displayName: '甲', status: 'left', joinedRevision: 1, leftRevision: 3 },
        { peerId: bingId, displayName: '丙', status: 'joined', joinedRevision: 4 },
      ],
      visited: [
        { spotName: '海风长廊', moment: '看海', revision: 2, at: nowOverlap - 2000 },
        { spotName: '灯塔尽头', moment: '吹风', revision: 5, at: nowOverlap - 1000 },
      ],
      actions: [], keepsakes: [], votes: [],
    },
  }];
  const overlapDraft = host.invoke('neighborhood_plan_rebook_draft', { kind: 'outing', activityId: tripNoOverlapId }) as SharedPlanRebookDraft;
  assert.deepEqual(overlapDraft.candidates.map(c => c.peerId), [yiId]);
});

test('R16-3：前端 SSR 渲染再约入口与小房间拾物跳多宠手账定位，单宠关闭态零入口零查询且工具总数保持 23', async t => {
  const vite = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => vite.close());
  const { NeighborMemoriesSection } = await vite.ssrLoadModule('/src/webui/features/bond/NeighborMemoriesSection.tsx');
  const { Trips } = await vite.ssrLoadModule('/src/webui/features/outing/Trips.tsx');
  const mockCtx = { signal: new AbortController().signal, invoke: async () => ({}) };
  const sample: NeighborhoodMemoriesResult = {
    summaries: [{
      peerId: 'p1', displayName: '猫猫', activeDays: 2,
      dailyCounts: [{ date: '2026-12-28', count: 1 }],
      sharedMeals: 1, sharedTrips: 1, commonSpots: 2,
      sentLetters: 0, receivedLetters: 0, completedPlans: 0, fridgeTransfers: 0, verifiedGroupPhotos: 0,
      highlights: [
        { kind: 'meal', sourceId: 'act-m1', at: Date.now(), date: '2026-12-28', title: '一起聚餐 · 暖冬火锅' },
        { kind: 'trip', sourceId: 'act-t1', at: Date.now(), date: '2026-12-29', title: '同游「临海栈道」' },
      ],
      partial: true,
    }],
    unattributedGroupPhotos: 0,
    coverage: { partial: true, reasons: [] },
  };
  const bondHtml = renderToStaticMarkup(createElement(NeighborMemoriesSection, {
    ctx: mockCtx, neighborhoodEnabled: true, mode: 'bond', initialResult: sample, defaultOpen: true,
  }));
  assert.match(bondHtml, /再约一次/);
  // 年鉴只读预览模式不渲染再约按钮。
  const ybHtml = renderToStaticMarkup(createElement(NeighborMemoriesSection, {
    ctx: mockCtx, neighborhoodEnabled: true, mode: 'yearbook', initialResult: sample, defaultOpen: true,
  }));
  assert.doesNotMatch(ybHtml, /再约一次/);

  // R16.1 回归：小房间共同拾物跳 `nb-trip-<id>` 到 Trips，不再误报“这趟手账已不在册”，并精准高亮多宠手账卡片。
  const sampleTrip: LocalNeighborhoodTrip = {
    id: 'nb-act-99', activityId: 'nb-act-99', myNote: '', savedAt: Date.now(), starred: false,
    publicResult: {
      activityId: 'nb-act-99', title: '灯海漫步', leaderId: 'p1', leaderName: '猫猫',
      place: { placeId: 'seaside_boardwalk', name: '临海栈道', theme: 'nature', spots: ['灯塔尽头'] },
      createdAt: Date.now() - 5000, revision: 2, stage: 'finished', finishedAt: Date.now(),
      participants: [{ peerId: 'p1', displayName: '猫猫', status: 'joined' }, { peerId: 'p2', displayName: '小鲸鱼', status: 'joined' }],
      visited: [{ spotName: '灯塔尽头', moment: '看灯', revision: 1, at: Date.now() }],
      actions: [], keepsakes: [], votes: [],
    },
  };
  const tripsHtml = renderToStaticMarkup(createElement(Trips, {
    ctx: mockCtx, petName: '小鲸鱼', busy: false, run: async () => {},
    data: { trips: [], keepsakes: [], spots: [], wishlist: [], customPlaces: [], footprints: [], nearby: [] },
    builtins: { neighborhood: true },
    targetId: 'nb-trip-nb-act-99',
    initialSnapshot: { outing: { recentTrips: [sampleTrip] } },
  }));
  assert.doesNotMatch(tripsHtml, /这趟手账已不在册/);
  assert.match(tripsHtml, /id="nb-trip-card-nb-act-99"/);
  assert.match(tripsHtml, /灯海漫步/);

  // 单宠关闭态（含重启）零入口、拒调 rebook_draft；全开启态显式断言顶层工具总数严守 23。
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-r16-off-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const world = create({
    cfg: { ...defaults(), builtinNeighborhoodEnabled: false, proactiveEnabled: false },
    dataDir: root, timezone: 'Asia/Shanghai', botName: 'coo', secret: () => '',
  } as never) as any;
  await world.start({
    pushEvent: () => ({ cursor: 1 }),
    store: { latestCursor: () => 0, range: () => [] },
    log: { info() {}, error() {}, warn() {} },
  });
  try {
    await assert.rejects(() => Promise.resolve(world.webUi().invoke('life', 'neighborhood_plan_rebook_draft', [{ kind: 'dining', activityId: 'a1' }])));
  } finally {
    await world.stop();
  }

  const rootAll = mkdtempSync(join(tmpdir(), 'zhaomu-r16-all-'));
  t.after(() => rmSync(rootAll, { recursive: true, force: true, maxRetries: 5 }));
  const worldOn = create({
    cfg: { ...defaults(), builtinNeighborhoodEnabled: true, proactiveEnabled: false },
    dataDir: rootAll, timezone: 'Asia/Shanghai', botName: 'coo', secret: () => '',
  } as never) as any;
  assert.equal(COMPANION_WORLD.describe?.tools.length, 23);
  assert.equal(worldOn.tools().length - world.tools().length, 3);
});

test('共厨重入按不连续版本区间再约，错峰来客即使已配对也不会入选', t => {
  const { host, pets, errors } = setupPeers(t, ['甲', '乙', '丙']);
  const [, yi, bing] = pets;
  const pair = yi.pairing.create();
  bing.pairing.accept(pair);
  for (const p of [yi, bing]) p.pairing.confirm(pair.inviteId, pair.code);
  yi.pairing.poll();
  const id = (p: NeighborhoodRuntime) => p.pairing.store.identity.peerId;
  const { activityId } = host.dining.create({ mode: 'delivery', dishes: [{ name: '热汤' }], peerIds: [id(yi)] });
  function joinTable(p: NeighborhoodRuntime) {
    p.transport.scan();
    p.dining.respond(activityId, true);
    host.transport.scan();
    p.transport.scan();
    return host.dining.active!.revision;
  }
  function leave(p: NeighborhoodRuntime) {
    p.dining.leave(activityId);
    host.transport.scan();
    return host.dining.active!.revision;
  }
  const first = joinTable(yi);
  const left = leave(yi);
  host.dining.inviteMore({ activityId, peerIds: [id(bing)] });
  joinTable(bing);
  leave(bing);
  host.dining.inviteMore({ activityId, peerIds: [id(yi)] });
  const again = joinTable(yi);
  const member = yi.dining.active!.participants.find(p => p.peerId === id(yi))!;
  assert.deepEqual(member.previousIntervals, [[first, left]]);
  assert.equal(member.joinedRevision, again);
  host.dining.step({ activityId, expectedRevision: again });
  host.dining.finish({ activityId, expectedRevision: host.dining.active!.revision });
  yi.transport.scan();
  const draft = yi.invoke('neighborhood_plan_rebook_draft', { kind: 'dining', activityId }) as SharedPlanRebookDraft;
  assert.deepEqual(draft.candidates.map(p => p.peerId), [id(host)]);
  assert.deepEqual(errors, []);
});
