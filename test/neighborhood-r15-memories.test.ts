import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { create, defaults } from '../src/index.ts';
import { saveGalleryImage } from '../src/studio/imggen-store.ts';
import { appendDayActual } from '../src/life/store.ts';
import { writeOutingKeepsakes } from '../src/outing/store.ts';
import { deflateSync } from 'node:zlib';
import { crc32 } from 'node:zlib';
import type {
  LocalNeighborhoodMeal, LocalNeighborhoodTrip, NeighborhoodMemoriesResult, SharedPlanAppointment,
} from '../src/neighborhood/shared-types.ts';

function tinyPng(r = 255, g = 255, b = 255): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length);
    out.write(type, 4);
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, -4)), out.length - 4);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.from([0, r, g, b, 255]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function setupCluster(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-r15-'));
  const errors: unknown[] = [];
  const make = (name: string) => {
    const privateDir = join(root, name);
    mkdirSync(privateDir, { recursive: true });
    const rt = new NeighborhoodRuntime({
      privateDir,
      sharedDir: join(root, 'shared'),
      displayName: name,
      timezone: () => 'Asia/Shanghai',
      busy: () => false,
      error: err => errors.push(err),
      host: { store: { latestCursor: () => 0, range: () => [] }, pushDeferred: () => {} },
    });
    rt.invoke('neighborhood_budget_config_save', { autonomy: { eventNotifyEnabled: false, autonomousEnabled: false } });
    return rt;
  };
  const a = make('甲');
  const b = make('乙');
  const c = make('丙');
  t.after(async () => {
    try {
      await Promise.all([a.stop().catch(() => {}), b.stop().catch(() => {}), c.stop().catch(() => {})]);
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });
  a.pairing.store.announce(13001);
  b.pairing.store.announce(13002);
  c.pairing.store.announce(13003);
  for (const peer of [b, c]) {
    const card = a.pairing.create();
    peer.pairing.accept(card);
    a.pairing.confirm(card.inviteId, card.code);
    peer.pairing.confirm(card.inviteId, card.code);
    a.pairing.poll();
  }
  return {
    root, a, b, c,
    aid: a.snapshot().identity.peerId,
    bid: b.snapshot().identity.peerId,
    cid: c.snapshot().identity.peerId,
  };
}

test('R15-1：精准聚合食记去重、同游在队交集站点、邮筒脱敏、约定防重、冰箱终态与合影稳定 ID', async t => {
  const { a, b, aid, bid, cid } = setupCluster(t);
  const local = a.pairing.store.local;
  const day1 = Date.parse('2026-12-20T12:00:00+08:00');
  const day2 = Date.parse('2026-12-22T15:00:00+08:00');
  const day3 = Date.parse('2026-12-25T18:00:00+08:00');

  // 1. 食记：写入同一 activityId 重复两条，验证严格去重只计 1 次；且只有甲乙参与，不误计给丙。
  const mealActId = randomUUID();
  const meal: LocalNeighborhoodMeal = {
    id: 'm-1',
    activityId: mealActId,
    publicResult: {
      activityId: mealActId, hostId: aid, hostName: '甲', title: '冬至番茄炖牛腩',
      dishes: [{ name: '番茄炖牛腩' }], createdAt: day1 - 600_000, revision: 4, stage: 'finished', finishedAt: day1,
      participants: [
        { peerId: aid, displayName: '甲', status: 'joined', joinedRevision: 1 },
        { peerId: bid, displayName: '乙', status: 'joined', joinedRevision: 1 },
      ],
      actions: [],
    },
    myNote: '', starred: false, savedAt: day1,
  };
  local.write('dining/meals.json', [meal, { ...meal, id: 'm-dup' }]);
  // 重新读取 dining 内部缓存以匹配重启后的真实状态（或者直接新构造一次 runtime？此处通过直接覆盖 meals 缓存测公开路径）
  (a.dining as unknown as { meals: LocalNeighborhoodMeal[] }).meals = [meal, { ...meal, id: 'm-dup' }];

  // 2. 同游：甲乙丙同去临海栈道。甲走完 白灯塔(rev 2)、潮池边(rev 4)、听浪亭(rev 6)。
  // 乙在 rev 1 入队、rev 3 离队（错过潮池边 rev 4），rev 5 召回重入（赶上听浪亭 rev 6）。
  // 丙全程在线，走完 3 处。验证：甲乙共同站点 === 2，甲丙共同站点 === 3！
  const tripActId = randomUUID();
  const trip: LocalNeighborhoodTrip = {
    id: 't-1',
    activityId: tripActId,
    publicResult: {
      activityId: tripActId, leaderId: aid, leaderName: '甲', title: '海边冬日漫游',
      place: { placeId: 'sea-boardwalk', name: '临海栈道', theme: 'nature', spots: ['白灯塔', '潮池边', '听浪亭'] },
      createdAt: day2 - 900_000, revision: 7, stage: 'finished', finishedAt: day2,
      participants: [
        { peerId: aid, displayName: '甲', status: 'joined', joinedRevision: 1 },
        { peerId: bid, displayName: '乙', status: 'joined', previousIntervals: [[1, 3]], joinedRevision: 5 },
        { peerId: cid, displayName: '丙', status: 'joined', joinedRevision: 1 },
      ],
      visited: [
        { spotName: '白灯塔', moment: '看海', at: day2 - 600_000, revision: 2 },
        { spotName: '潮池边', moment: '捡贝壳', at: day2 - 300_000, revision: 4 },
        { spotName: '听浪亭', moment: '听风', at: day2 - 100_000, revision: 6 },
      ],
      keepsakes: [], votes: [], actions: [],
    },
    myNote: '', starred: false, savedAt: day2,
  };
  (a.outing as unknown as { trips: LocalNeighborhoodTrip[] }).trips = [trip];

  // 3. 红邮筒：甲寄给乙一封含私密正文的信，验证统计 + 绝不把私信正文放进 highlights！
  a.invoke('neighborhood_mail_send', {
    peerId: bid, kind: 'note', title: '冬日问候', body: '绝对不能出现在年鉴摘要里的秘密悄悄话XYZ999',
  });
  b.transport.scan();
  b.invoke('neighborhood_mail_send', {
    peerId: aid, kind: 'postcard', title: '回信明信片', body: '另一条不能外泄的私信内容ABC888',
  });
  a.transport.scan();

  // 4. 共同约定：1 条已关联 mealActId 的 completed（甲乙丙都答应，但只有甲乙实际入席，验证丙绝不被虚计完成约定！）；
  // 1 条未关联的 completed；1 条 missed（绝不计入）。
  const plans: SharedPlanAppointment[] = [
    {
      planId: randomUUID(), date: '2026-12-20', startHm: '11:30', endHm: '12:30', kind: 'dining',
      title: '约好做牛腩', proposerId: aid, proposerName: '甲', status: 'completed', linkedActivityId: mealActId,
      members: [
        { peerId: aid, displayName: '甲', status: 'accepted', updatedAt: day1 },
        { peerId: bid, displayName: '乙', status: 'accepted', updatedAt: day1 },
        { peerId: cid, displayName: '丙', status: 'accepted', updatedAt: day1 },
      ],
      revision: 2, createdAt: day1 - 3600_000, updatedAt: day1,
    },
    {
      planId: randomUUID(), date: '2026-12-25', startHm: '18:00', endHm: '19:00', kind: 'visit',
      title: '圣诞串门喝茶', proposerId: aid, proposerName: '甲', status: 'completed',
      members: [
        { peerId: aid, displayName: '甲', status: 'accepted', updatedAt: day3 },
        { peerId: bid, displayName: '乙', status: 'accepted', updatedAt: day3 },
      ],
      revision: 2, createdAt: day3 - 3600_000, updatedAt: day3,
    },
    {
      planId: randomUUID(), date: '2026-12-26', startHm: '10:00', endHm: '11:00', kind: 'lounge',
      title: '错过的约会', proposerId: aid, proposerName: '甲', status: 'missed',
      members: [
        { peerId: aid, displayName: '甲', status: 'accepted', updatedAt: day3 },
        { peerId: bid, displayName: '乙', status: 'accepted', updatedAt: day3 },
      ],
      revision: 2, createdAt: day3, updatedAt: day3,
    },
  ];
  local.write('plans.json', plans);

  // 5. 共享冰箱：仅 1 条 received 无 review 计入，reserved / committed / cancelled / 带 review 挂起全部剔除！
  local.write('fridge/ledger.json', {
    offers: [],
    transfers: [
      { transferId: 'tr-ok', ownerPeerId: aid, takerPeerId: bid, offerId: 'o1', ingredientId: 'egg', ingredientName: '鸡蛋', quantity: 2, expectedRevision: 1, status: 'received', createdAt: day2, updatedAt: day2 },
      { transferId: 'tr-res', ownerPeerId: aid, takerPeerId: bid, offerId: 'o1', ingredientId: 'egg', quantity: 1, expectedRevision: 1, status: 'reserved', createdAt: day2, updatedAt: day2 },
      { transferId: 'tr-com', ownerPeerId: aid, takerPeerId: bid, offerId: 'o1', ingredientId: 'egg', quantity: 1, expectedRevision: 1, status: 'committed', createdAt: day2, updatedAt: day2 },
      { transferId: 'tr-can', ownerPeerId: aid, takerPeerId: bid, offerId: 'o1', ingredientId: 'egg', quantity: 1, expectedRevision: 1, status: 'cancelled', createdAt: day2, updatedAt: day2 },
      { transferId: 'tr-rev', ownerPeerId: aid, takerPeerId: bid, offerId: 'o1', ingredientId: 'egg', quantity: 1, expectedRevision: 1, status: 'received', review: { peerName: '乙', at: day2 }, createdAt: day2, updatedAt: day2 },
    ],
  });

  // 6. 合影：1 张现存稳定 ID 合影（刻意重复写入两行验证 galleryId 去重）、1 张原图已删的历史索引合影、
  // 以及 1 张早期无稳定 ID 的相册同框合影（绝不按昵称猜测归属）。
  const savedVerified = saveGalleryImage(a.dataDir, tinyPng(), 'png', {
    profileId: 'room-capture', profileName: '邻里同框拍立得', backend: 'local', model: '',
    source: 'panel', category: 'photo', prompt: '现存合影', composedPrompt: '现存合影',
    scene: '主卧', characters: ['甲', '乙'], outfits: [], props: [], keywords: {}, refCount: 0,
  }).record;
  saveGalleryImage(a.dataDir, tinyPng(), 'png', {
    profileId: 'room-capture', profileName: '邻里同框拍立得', backend: 'local', model: '',
    source: 'panel', category: 'photo', prompt: '早期旧合影', composedPrompt: '早期旧合影',
    scene: '主卧', characters: ['甲', '乙'], outfits: [], props: [], keywords: {}, refCount: 0,
  });
  local.write('group-photos.json', {
    entries: [
      { galleryId: savedVerified.id, roomId: 'main', peerIds: [bid], peerNames: { [bid]: '乙' }, at: day3 },
      { galleryId: savedVerified.id, roomId: 'main', peerIds: [bid], peerNames: { [bid]: '乙' }, at: day3 },
      { galleryId: 'gal-deleted-1', roomId: 'main', peerIds: [bid], peerNames: { [bid]: '乙' }, at: day2 },
    ],
    evicted: 2,
  });

  const res = a.invoke('neighborhood_memories', {}) as NeighborhoodMemoriesResult;
  assert.equal(res.unattributedGroupPhotos, 1);
  assert.equal(res.evictedGroupPhotos, 2);
  assert.equal(res.coverage.partial, true);
  assert.ok(res.coverage.reasons.some(r => r.includes('淘汰过 2 条')));

  const sumYi = res.summaries.find(s => s.peerId === bid)!;
  const sumBing = res.summaries.find(s => s.peerId === cid)!;
  assert.equal(sumYi.sharedMeals, 1);
  assert.equal(sumYi.sharedTrips, 1);
  assert.equal(sumYi.commonSpots, 2);
  assert.equal(sumBing.sharedMeals, 0);
  assert.equal(sumBing.sharedTrips, 1);
  assert.equal(sumBing.commonSpots, 3);
  // P2-11：丙虽答应了餐约但未实际入席，completedPlans 必须为 0！
  assert.equal(sumBing.completedPlans, 0);
  assert.equal(sumYi.sentLetters, 1);
  assert.equal(sumYi.receivedLetters, 1);
  assert.equal(sumYi.completedPlans, 2);
  assert.equal(sumYi.fridgeTransfers, 1);
  // P2-10：重复行去重只计 1 张现存合影，原图已删单独计入 deletedGroupPhotos！
  assert.equal(sumYi.verifiedGroupPhotos, 1);
  assert.equal(sumYi.deletedGroupPhotos, 1);

  // 2026-12-20 只有 1 场食记，关联的 completed 约定绝不重复叠加成 2！
  const day1Count = sumYi.dailyCounts.find(d => d.date === '2026-12-20')?.count;
  assert.equal(day1Count, 1);

  // 私信正文绝不泄露到高光摘要中！
  const serialized = JSON.stringify(res);
  assert.doesNotMatch(serialized, /XYZ999|ABC888/);

  // 日期过滤、range 参数与单伙伴过滤精准生效。
  const ranged = a.invoke('neighborhood_memories', { from: '2026-12-21', to: '2026-12-23', peerId: bid }) as NeighborhoodMemoriesResult;
  assert.equal(ranged.summaries.length, 1);
  assert.equal(ranged.summaries[0].sharedMeals, 0);
  assert.equal(ranged.summaries[0].sharedTrips, 1);
  assert.equal(ranged.summaries[0].commonSpots, 2);

  const byRange = a.invoke('neighborhood_memories', { range: '30d' }) as NeighborhoodMemoriesResult;
  assert.equal(byRange.range, '30d');
  assert.ok(byRange.from && byRange.to);

  // P2-13 & P2-14：损坏单个账本降级不拖垮其他源；两位解绑无名伙伴显示不同短标记且带 unbound: true。
  const ghost1 = randomUUID();
  const ghost2 = randomUUID();
  local.write('group-photos.json', {
    entries: [
      { galleryId: savedVerified.id, roomId: 'main', peerIds: [ghost1], at: day3 },
      { galleryId: 'gal-ghost-2', roomId: 'main', peerIds: [ghost2], at: day3 },
    ],
    evicted: 0,
  });
  writeFileSync(local.path('fridge/ledger.json'), '{bad json!!!');
  const degraded = a.invoke('neighborhood_memories', {}) as NeighborhoodMemoriesResult;
  assert.ok(degraded.coverage.missingSources?.includes('共享冰箱账本'));
  assert.equal(degraded.summaries.find(s => s.peerId === bid)?.sharedMeals, 1);
  const g1 = degraded.summaries.find(s => s.peerId === ghost1)!;
  const g2 = degraded.summaries.find(s => s.peerId === ghost2)!;
  assert.equal(g1.unbound, true);
  assert.equal(g2.unbound, true);
  assert.notEqual(g1.displayName, g2.displayName);
});

test('R15-3（P1-4 & P1-5）：关闭邻里后重启，历史邻里合影/拾物/原生实录绝不进入年鉴导出或 AI 日程提示词', async t => {
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-r15-isolation-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const dataDir = join(root, 'private-companion');
  mkdirSync(dataDir, { recursive: true });
  const today = new Date().toISOString().slice(0, 10);

  // 预先植入真实历史邻里产出：1 张邻里同框拍立得、1 张单宠普通照、1 个 nb-trip 拾物、1 条 nb-dining 原生实录。
  const nbPhoto = saveGalleryImage(dataDir, tinyPng(255, 0, 128), 'png', {
    profileId: 'room-capture', profileName: '邻里同框拍立得', backend: 'local', model: '',
    source: 'panel', category: 'photo', prompt: '绝密邻里合影TOKEN_NB_PHOTO', composedPrompt: '绝密邻里合影TOKEN_NB_PHOTO',
    scene: '主卧', characters: ['甲', '邻里乙'], outfits: [], props: [], keywords: {}, refCount: 0,
  }).record;
  const soloPhoto = saveGalleryImage(dataDir, tinyPng(10, 120, 240), 'png', {
    profileId: 'room-capture', profileName: '3D 盲盒拍立得', backend: 'local', model: '',
    source: 'panel', category: 'photo', prompt: '单宠自拍TOKEN_SOLO', composedPrompt: '单宠自拍TOKEN_SOLO',
    scene: '主卧', characters: ['甲'], outfits: [], props: [], keywords: {}, refCount: 0,
  }).record;
  writeOutingKeepsakes(dataDir, [{
    id: 'nb-trip-hist-0', tripId: 'nb-trip-hist', name: '邻里贝壳', icon: '🐚',
    story: '一起捡的', placeId: 'sea-boardwalk', placeName: '临海栈道', collectedAt: Date.now(), date: today,
  }]);
  appendDayActual(dataDir, today, {
    sourceRef: 'nb-dining:hist-1', at: Date.now(), hm: '12:00', category: 'meal',
    activity: '甲、邻里乙一起下厨「SECRET_NB_MEAL_999」', note: '邻里聚餐笔记',
  });
  appendDayActual(dataDir, today, {
    sourceRef: 'manual:solo-1', at: Date.now(), hm: '09:00', category: 'daily',
    activity: '单宠晨读SOLO_BOOK_111', note: '',
  });

  // 关闭邻里启动 world，校验真实年鉴概览、HTML/Markdown 导出、日历和实际日程规划发给模型的事件全部严格隔离历史邻里数据！
  const pushedEvents: Array<{ text?: string }> = [];
  const world = create({
    cfg: { ...defaults(), builtinNeighborhoodEnabled: false, lifeEngineEnabled: true, proactiveEnabled: false },
    dataDir: root, timezone: 'Asia/Shanghai', botName: 'coo', secret: () => '',
  } as never) as any;
  await world.start({
    pushEvent: (ev: { text?: string }) => { pushedEvents.push(ev); return { cursor: pushedEvents.length, contextDelivery: 'deliver' }; },
    store: { latestCursor: () => 0, range: () => [] },
    log: { info() {}, error() {}, warn() {} },
  });
  try {
    const year = today.slice(0, 4);
    const overview = await world.webUi().invoke('life', 'life_year_book_overview', [{ year }]);
    assert.equal(overview.photos.some((p: { id: string }) => p.id === nbPhoto.id), false);
    assert.equal(overview.photos.some((p: { id: string }) => p.id === soloPhoto.id), true);
    assert.equal(overview.outing.keepsakeCount, 0);

    const exportedMd = await world.webUi().invoke('life', 'life_year_book_export', [{ year, format: 'markdown' }]);
    assert.doesNotMatch(exportedMd.content, new RegExp(nbPhoto.filename));
    assert.doesNotMatch(exportedMd.content, /TOKEN_NB_PHOTO|邻里乙/);

    const exportedHtml = await world.webUi().invoke('life', 'life_year_book_export', [{ year, format: 'html' }]);
    assert.doesNotMatch(exportedHtml.content, /TOKEN_NB_PHOTO|邻里乙/);

    // 校验日程规划预览、实际送出的日程规划事件及年度回信事件均不包含历史 nb-dining 实录与邻里合影，同时保留单宠实录。
    const planPreview = await world.webUi().invoke('life', 'life_preview_plan_context', [{ date: today }]);
    assert.doesNotMatch(planPreview.text, /SECRET_NB_MEAL_999|邻里乙/);
    assert.match(planPreview.text, /SOLO_BOOK_111/);
    await world.webUi().invoke('life', 'life_request_plan', [{ date: today }]);
    await world.webUi().invoke('life', 'life_year_book_invite', [{ key: year }]);
    const sentPrompt = pushedEvents.map(e => e.text ?? '').join('\n');
    assert.ok(sentPrompt.length > 0);
    assert.doesNotMatch(sentPrompt, /SECRET_NB_MEAL_999|邻里乙|TOKEN_NB_PHOTO/);
    assert.match(sentPrompt, /SOLO_BOOK_111/);

    // 校验日历详情关闭态也不露出历史邻里实录和邻里合影。
    const calDay = await world.webUi().invoke('life', 'calendar_day', [today]);
    assert.equal(calDay.actual.done.some((d: { sourceRef?: string }) => d.sourceRef === 'nb-dining:hist-1'), false);
    assert.equal(calDay.gallery.some((g: { id: string }) => g.id === nbPhoto.id), false);

    // R16.1 回归：月度回忆册导出在单宠关闭态同样严格过滤历史邻里合影。
    const month = today.slice(0, 7);
    const monthMd = await world.webUi().invoke('life', 'calendar_export_month_book', [month, 'markdown', { includeImages: true }]);
    assert.doesNotMatch(monthMd.content, new RegExp(nbPhoto.filename));
    assert.doesNotMatch(monthMd.content, /TOKEN_NB_PHOTO|邻里同框拍立得/);
    const monthHtml = await world.webUi().invoke('life', 'calendar_export_month_book', [month, 'html', { includeImages: true }]);
    assert.doesNotMatch(monthHtml.content, /TOKEN_NB_PHOTO|邻里同框拍立得/);
  } finally {
    await world.stop();
  }
});

test('R15-2：前端 SSR 渲染共同回忆档案与年鉴本机预览，单宠关闭态严格零渲染零请求，且年鉴导出不混入邻里内容', async t => {
  const vite = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => vite.close());
  const { NeighborMemoriesSection } = await vite.ssrLoadModule('/src/webui/features/bond/NeighborMemoriesSection.tsx');

  let invoked = 0;
  const mockCtx = { signal: new AbortController().signal, invoke: async () => { invoked++; return {}; } };

  // 单宠关闭态：零渲染、零占位、零请求。
  const disabledHtml = renderToStaticMarkup(createElement(NeighborMemoriesSection, {
    ctx: mockCtx, neighborhoodEnabled: false, mode: 'bond',
  }));
  assert.equal(disabledHtml, '');
  assert.equal(invoked, 0);

  // 开启态（含真实聚合数据）：渲染可解释自然摘要、留存边界说明，无虚构百分制亲密分。
  const sample: NeighborhoodMemoriesResult = {
    summaries: [{
      peerId: 'p1', displayName: '猫猫', activeDays: 5,
      dailyCounts: [{ date: '2026-12-28', count: 2 }],
      sharedMeals: 2, sharedTrips: 1, commonSpots: 3,
      sentLetters: 2, receivedLetters: 1, completedPlans: 1, fridgeTransfers: 1, verifiedGroupPhotos: 1,
      highlights: [{ kind: 'trip', sourceId: 't1', at: Date.now(), date: '2026-12-28', title: '同游「临海栈道」' }],
      partial: true,
    }],
    unattributedGroupPhotos: 0,
    coverage: { partial: true, reasons: ['食记与同游手账按本机留存策略保留最近 120 篇。'] },
  };
  const bondCollapsed = renderToStaticMarkup(createElement(NeighborMemoriesSection, {
    ctx: mockCtx, neighborhoodEnabled: true, mode: 'bond', initialResult: sample,
  }));
  assert.match(bondCollapsed, /朝暮邻里 · 共同回忆档案/);
  assert.match(bondCollapsed, /aria-expanded="false"/);

  const bondHtml = renderToStaticMarkup(createElement(NeighborMemoriesSection, {
    ctx: mockCtx, neighborhoodEnabled: true, mode: 'bond', initialResult: sample, defaultOpen: true,
  }));
  assert.match(bondHtml, /朝暮邻里 · 共同回忆档案/);
  assert.match(bondHtml, /猫猫/);
  assert.match(bondHtml, /共同活跃 5 天/);
  assert.match(bondHtml, /不设主观亲密分/);

  const ybHtml = renderToStaticMarkup(createElement(NeighborMemoriesSection, {
    ctx: mockCtx, neighborhoodEnabled: true, mode: 'yearbook', petName: '小鲸鱼', from: '2026-01-01', to: '2026-12-31',
    initialResult: sample, defaultOpen: true,
    includeInExport: false, onToggleIncludeInExport: () => {},
    includeInInvite: false, onToggleIncludeInInvite: () => {},
  }));
  assert.match(ybHtml, /朝暮邻里 · 同期共同回忆/);
  assert.match(ybHtml, /默认保持单宠年鉴纯净/);
  assert.match(ybHtml, /导出年鉴（HTML \/ Markdown）时纳入同期邻里回忆/);
  assert.match(ybHtml, /邀请小鲸鱼写年度回信时附带同期邻里回忆/);
  assert.doesNotMatch(ybHtml, /发给 AI/);

  // 确认单宠关闭态下 world.webUi() 不把 neighborhood_memories 放进 getMethods。
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-r15-world-'));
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
    const lifePanel = world.webUi().panels.find((p: { id: string }) => p.id === 'life');
    assert.equal(lifePanel.getMethods.includes('neighborhood_memories'), false);
    await assert.rejects(() => Promise.resolve(world.webUi().invoke('life', 'neighborhood_memories', [{}])));
  } finally {
    await world.stop();
  }
});
