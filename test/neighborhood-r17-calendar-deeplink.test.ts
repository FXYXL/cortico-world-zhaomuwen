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
import { groupActivityTool } from '../src/neighborhood/tools.ts';
import { create, defaults } from '../src/index.ts';
import { COMPANION_WORLD } from '../src/definition.ts';
import { writePantry, readPantry } from '../src/dining/store.ts';
import { readOutingKeepsakes, writeOutingKeepsakes } from '../src/outing/store.ts';
import { placeKeepsakeInRoom } from '../src/outing/room-bridge.ts';
import { saveGalleryImage } from '../src/studio/imggen-store.ts';
import { buildMonthMemoryBook } from '../src/life/month-book.ts';
import type { CalendarDayDetailPayload, CalendarDaySummary, CalendarMonthPayload } from '../src/life/types.ts';
import type {
  LocalNeighborhoodMeal, LocalNeighborhoodTrip, NeighborhoodMemoriesResult,
} from '../src/neighborhood/shared-types.ts';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function makeWorld(t: TestContext, dataDir: string, cfgPatch: Record<string, unknown> = {}) {
  mkdirSync(dataDir, { recursive: true });
  const world = create({
    id: 'companion',
    dataDir,
    timezone: 'Asia/Shanghai',
    cfg: { ...defaults, ...cfgPatch },
    persist: () => {},
  });
  t.after(async () => {
    await world.stop?.();
  });
  return world;
}

function rpc<T = unknown>(world: ReturnType<typeof create>, method: string, args: unknown[] = []): Promise<T> {
  return Promise.resolve(world.webUi().invoke!('life', method, args)) as Promise<T>;
}

function makeHost() {
  return {
    log: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
    store: { latestCursor: () => 0, range: () => [] },
    pushEvent: async () => ({ delivered: true }),
    pushDeferred: () => {},
  };
}

async function waitUntil(cond: () => boolean, ms = 4000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (cond()) return;
    await new Promise(r => setTimeout(r, 25));
  }
  assert.ok(cond(), '等待条件超时');
}

async function setupTwoRuntimes(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-r17-rt-'));
  const errors: unknown[] = [];
  const noticesA: Array<{ text?: string }> = [];
  const noticesB: Array<{ text?: string }> = [];
  const make = (displayName: string, folder: string, bucket: Array<{ text?: string }>) => {
    const privateDir = join(root, folder);
    mkdirSync(privateDir, { recursive: true });
    const rt = new NeighborhoodRuntime({
      privateDir,
      sharedDir: join(root, 'shared'),
      displayName,
      timezone: () => 'Asia/Shanghai',
      weather: () => ({
        at: new Date().toISOString(), city: '上海', latitude: 31.2, longitude: 121.4,
        temperature: 16, precipitation: 2, weatherCode: 61, windSpeed: 8,
      }),
      busy: () => false,
      error: err => errors.push(err),
      host: {
        store: { latestCursor: () => 0, range: () => [] },
        pushDeferred: ev => {
          const rendered = (ev as { render?: () => { text?: string } | null }).render?.();
          if (rendered?.text) bucket.push({ text: rendered.text });
        },
      },
    });
    rt.invoke('neighborhood_budget_config_save', {
      autonomy: {
        eventNotifyEnabled: true,
        eventNotifyCooldownSec: 15,
        autonomousEnabled: false,
        activityStepPaceSec: 0,
      },
    });
    return rt;
  };
  const a = make('小鲸鱼', 'whale', noticesA);
  const b = make('猫猫', 'cat', noticesB);
  t.after(async () => {
    try {
      await Promise.all([a.stop().catch(() => {}), b.stop().catch(() => {})]);
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });
  await a.start();
  await b.start();
  const card = a.pairing.create();
  b.pairing.accept(card);
  a.pairing.confirm(card.inviteId, card.code);
  b.pairing.confirm(card.inviteId, card.code);
  a.pairing.poll();
  a.transport.scan();
  b.transport.scan();
  await waitUntil(() => a.onlinePeers().length === 1 && b.onlinePeers().length === 1);
  return { root, a, b, noticesA, noticesB, errors };
}

test('R17-1：单宠感官引擎无缝接入多宠共厨与同游（步骤/香气/厨房小奇遇/雨景风物/取景建议）+ 进行中生图私有挂钩不泄密', async t => {
  const { a, b, noticesB } = await setupTwoRuntimes(t);
  const bId = b.snapshot().identity.peerId;

  // 在主机相册中写入一张常规照片，模拟共厨进行中画出的留影。
  const savedDiningPhoto = saveGalleryImage(a.dataDir, TINY_PNG, 'png', {
    prompt: '一起在厨房做番茄炒蛋的热气瞬间',
    category: 'photo',
    source: 'tool',
    profileName: '单宠常规',
    provider: 'comfyui',
    model: 'test',
  }).record;

  // 1. 多宠共厨感官回执 + 对端精炼感官进展 + 进行中留影私有挂钩
  await groupActivityTool(a, {
    action: 'dining_create',
    peerIds: [bId],
    title: '雨夜暖胃小灶',
    dishes: ['番茄炒蛋'],
  });
  await waitUntil(() => b.dining.snapshot().invites.length === 1);
  await groupActivityTool(b, { action: 'dining_accept' });
  await waitUntil(() => a.dining.active?.participants.filter(p => p.status === 'joined').length === 2 && Boolean(b.dining.active));

  // 模拟共厨进行中本机画图：挂钩到主机私有待归档列表，不发给邻居。
  a.attachLocalActivityPhotos([{ id: savedDiningPhoto.id, category: 'photo', createdAt: Date.now() }]);

  const stepPreparing = await groupActivityTool(a, { action: 'dining_step' });
  assert.match(stepPreparing, /厨房小奇遇|案板/);
  const stepPrep = await groupActivityTool(a, { action: 'dining_step' });
  assert.match(stepPrep, /厨房小奇遇|备菜/);
  const stepHeat = await groupActivityTool(a, { action: 'dining_step' });
  assert.match(stepHeat, /厨房小奇遇|热油|番茄|加热/);
  const actStir = await groupActivityTool(a, { action: 'dining_action', diningAction: 'stir_fry', dishName: '番茄炒蛋' });
  assert.match(actStir, /番茄炒蛋/);
  assert.match(actStir, /锅里的/);

  // 推进至调味、装盘、上桌阶段并分享一口，验证单宠 tableScene 与 eatingMoments 接入。
  await groupActivityTool(a, { action: 'dining_step' });
  await groupActivityTool(a, { action: 'dining_step' });
  const stepDining = await groupActivityTool(a, { action: 'dining_step' });
  assert.match(stepDining, /开饭啦/);
  const actShare = await groupActivityTool(a, { action: 'dining_action', diningAction: 'share_bite', dishName: '番茄炒蛋' });
  assert.match(actShare, /眼前这道「番茄炒蛋」/);

  // 对端收到的进展通知应附带精炼感官氛围。
  await waitUntil(() => b.dining.active?.stage === 'dining');
  b.autonomy.flush(Date.now() + 20_000);
  const bText = noticesB.map(n => n.text ?? '').join('\n');
  assert.match(bText, /番茄炒蛋/);

  // 收桌归档：主机私有 localGalleryIds 含该照片，客机零泄露。
  await groupActivityTool(a, { action: 'dining_finish' });
  await waitUntil(() => b.dining.list().length === 1);
  const aMeal = a.dining.list()[0];
  const bMeal = b.dining.list()[0];
  assert.ok(aMeal);
  assert.ok(bMeal);
  assert.deepEqual(aMeal.localGalleryIds, [savedDiningPhoto.id]);
  assert.equal(bMeal.localGalleryIds, undefined);
  assert.equal(bMeal.photos.some(p => p.mediaId === savedDiningPhoto.id), false);

  // 2. 多宠同游感官回执（时辰 + 雨景风物 + 旅拍取景建议）+ 留影私有挂钩
  const savedTripPhoto = saveGalleryImage(a.dataDir, TINY_PNG, 'png', {
    prompt: '雨中城南旧书巷并肩撑伞',
    category: 'photo',
    source: 'tool',
    profileName: '单宠常规',
    provider: 'comfyui',
    model: 'test',
  }).record;
  await groupActivityTool(a, {
    action: 'outing_create',
    peerIds: [bId],
    title: '雨中逛旧书街',
    placeName: '旧书店街',
  });
  await waitUntil(() => b.outing.snapshot().invites.length === 1);
  await groupActivityTool(b, { action: 'outing_accept' });
  await waitUntil(() => a.outing.active?.participants.filter(p => p.status === 'joined').length === 2 && Boolean(b.outing.active));

  a.attachLocalActivityPhotos([{ id: savedTripPhoto.id, category: 'photo', createdAt: Date.now() }]);

  const departReceipt = await groupActivityTool(a, { action: 'outing_depart' });
  assert.match(departReceipt, /眼前风物/);
  assert.match(departReceipt, /小雨/);
  assert.match(departReceipt, /想顺手留影的话/);

  const photoActReceipt = await groupActivityTool(a, { action: 'outing_action', outingAction: 'photo' });
  assert.match(photoActReceipt, /镜头咔嚓一声/);

  const advReceipt = await groupActivityTool(a, { action: 'outing_advance' });
  assert.match(advReceipt, /眼前风物/);

  await groupActivityTool(a, { action: 'outing_finish' });
  await waitUntil(() => b.outing.list().length === 1);
  const aTrip = a.outing.list()[0];
  const bTrip = b.outing.list()[0];
  assert.ok(aTrip);
  assert.ok(bTrip);
  assert.deepEqual(aTrip.localGalleryIds, [savedTripPhoto.id]);
  assert.equal(bTrip.localGalleryIds, undefined);
});

test('R17-2：P1-06 & P1-07 单宠关闭态彻底隔离历史邻里留饭、拾物、小房间摆件与月册合影且绝不删盘', async t => {
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-r17-iso-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const dataRoot = join(root, 'pet');
  const privateDir = join(dataRoot, 'private-companion');
  mkdirSync(privateDir, { recursive: true });
  const now = Date.now();

  // 写入单宠与邻里混合的冰箱暖心留饭（含给主人 target='owner' 与给伴侣 target='companion' 两种方向）。
  writePantry(privateDir, {
    items: [],
    leftovers: [
      {
        id: 'single-leftover-1',
        dishName: '玉米排骨汤',
        note: '单宠自己炖的汤',
        target: 'owner',
        by: 'companion',
        createdAt: now - 10_000,
        expiresAt: now + 3_600_000,
      },
      {
        id: 'single-leftover-for-pet',
        dishName: '桂花酒酿圆子',
        note: '主人单独留给你的甜汤',
        target: 'companion',
        by: 'owner',
        createdAt: now - 9_000,
        expiresAt: now + 3_600_000,
      },
      {
        id: 'nb-meal-leftover-1',
        dishName: '邻里秘制佛跳墙',
        note: '和猫猫一起做的聚餐留饭',
        target: 'owner',
        by: 'companion',
        createdAt: now - 5_000,
        expiresAt: now + 3_600_000,
      },
      {
        id: 'nb-meal-leftover-for-pet',
        dishName: '邻里捎饭红烧肉',
        note: '邻居捎来的暖心饭',
        target: 'companion',
        by: 'owner',
        createdAt: now - 4_000,
        expiresAt: now + 3_600_000,
      },
    ],
  });

  // 写入单宠与邻里混合的拾物架，并把邻里拾物摆进小房间。
  writeOutingKeepsakes(privateDir, [
    {
      id: 'ks-single-1',
      name: '单宠小贝壳',
      icon: '🐚',
      story: '独自散步捡到',
      placeId: 'seaside',
      placeName: '海边',
      tripId: 'trip-single-1',
      collectedAt: now - 20_000,
    },
    {
      id: 'ks-nb-1',
      name: '邻里双人车票',
      icon: '🎫',
      story: '和邻居一起同游收下的车票',
      placeId: 'old-alley',
      placeName: '城南旧书巷',
      tripId: 'nb-trip-act-1',
      collectedAt: now - 10_000,
    },
  ]);
  placeKeepsakeInRoom(privateDir, 'ks-nb-1', {});

  // 写入常规照片 + 邻里同框拍立得，验证月度回忆册关闭态不把食记/纪念卡里的邻里合影装订进去。
  const normalPic = saveGalleryImage(privateDir, TINY_PNG, 'png', {
    prompt: '单宠日常午后照片',
    category: 'photo',
    source: 'tool',
    profileName: '日常',
    provider: 'comfyui',
    model: 'test',
  }).record;
  const nbPic = saveGalleryImage(privateDir, TINY_PNG, 'png', {
    prompt: 'NEIGHBOR_GROUP_PHOTO_SECRET_999',
    category: 'photo',
    source: 'panel',
    profileName: '邻里同框拍立得',
    provider: 'comfyui',
    model: 'test',
  }).record;
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);

  // 关闭邻里挂载 World。
  const worldOff = makeWorld(t, dataRoot, {
    builtinDiningEnabled: true,
    builtinOutingEnabled: true,
    builtinRoomEnabled: true,
    lifeEngineEnabled: true,
    builtinNeighborhoodEnabled: false,
  });
  await worldOff.start?.(makeHost() as never);

  // 1. 环境行、小灶概览、此刻摘要与暖心格领取均隐藏邻里留饭。
  const env = worldOff.envPromptVars();
  assert.doesNotMatch(env['companion.lifeSummary'] ?? '', /邻里秘制佛跳墙|邻里捎饭红烧肉/);
  assert.match(env['companion.lifeSummary'] ?? '', /桂花酒酿圆子/);

  const diningOverview = await rpc<{
    pantry: { leftovers: Array<{ id: string }> };
  }>(worldOff, 'dining_overview');
  assert.deepEqual(diningOverview.pantry.leftovers.map(x => x.id), ['single-leftover-1', 'single-leftover-for-pet']);
  await assert.rejects(
    () => rpc(worldOff, 'dining_leftover_claim', [{ leftoverId: 'nb-meal-leftover-1' }]),
    /没有这份留饭/,
  );

  // 2. 漫游概览与拾物详情/贴纸/入房操作均隐藏或拒绝邻里拾物。
  const outingOverview = await rpc<{
    keepsakes: Array<{ id: string }>;
  }>(worldOff, 'outing_overview');
  assert.deepEqual(outingOverview.keepsakes.map(k => k.id), ['ks-single-1']);
  await assert.rejects(
    () => rpc(worldOff, 'outing_keepsake_detail', [{ id: 'ks-nb-1' }]),
    /已关闭朝暮邻里/,
  );
  await assert.rejects(
    () => rpc(worldOff, 'outing_keepsake_place_room', [{ id: 'ks-nb-1' }]),
    /拾物架上没有这件小物/,
  );

  // 3. 小房间快照视图层隐藏 nb-trip-* 摆件与图标、墙上相框与相册列表隐藏邻里同框拍立得，且关闭态写操作绝不删盘！
  const roomSnap = await rpc<{
    state: Record<string, unknown>;
    viewingRoom: { id: string; objects: Array<{ id: string; action: { type: string; keepsakeId?: string } }> };
    frame: { galleryId?: string };
    live: { outing: { unplacedKeepsakeCount: number }; dining: { leftoverCount: number } };
  }>(worldOff, 'room_snapshot');
  assert.equal(
    roomSnap.viewingRoom.objects.some(o => o.action.type === 'souvenir' && o.action.keepsakeId === 'ks-nb-1'),
    false,
  );
  assert.equal(roomSnap.live.dining.leftoverCount, 2);
  // 墙上相框（默认 latest 模式）与生图相册列表均不露出邻里同框拍立得。
  assert.notEqual(roomSnap.frame.galleryId, nbPic.id);
  const imggenOverviewOff = await rpc<{ gallery: Array<{ id: string }> }>(worldOff, 'studio_imggen_overview');
  assert.equal(imggenOverviewOff.gallery.some(g => g.id === nbPic.id), false);

  // 关闭态执行小房间写操作（招呼小人、保存房间状态、更新房间摆件）：磁盘上的 nb-trip-* 摆件与 roomPlacement 必须完好保留！
  await rpc(worldOff, 'room_character_interact', [{ roomId: roomSnap.viewingRoom.id, action: 'beckon' }]);
  await rpc(worldOff, 'room_save_state', [roomSnap.state, roomSnap.viewingRoom.id]);
  await rpc(worldOff, 'room_space_update', [roomSnap.viewingRoom.id, { objects: roomSnap.viewingRoom.objects }]);
  assert.ok(readOutingKeepsakes(privateDir).find(k => k.id === 'ks-nb-1')?.roomPlacement);

  // 关闭态执行小灶写操作：dining_leftover_remove 不可删盘邻里留饭，dining_leftover_add 返回值不泄露 nb-meal-*。
  await assert.rejects(
    () => rpc(worldOff, 'dining_leftover_remove', [{ leftoverId: 'nb-meal-leftover-for-pet' }]),
    /只能收回/,
  );
  const addRes = await rpc<{ pantry: { leftovers: Array<{ id: string }> } }>(
    worldOff,
    'dining_leftover_add',
    [{ dish: '红糖姜茶', note: '单宠暖胃', notify: false }],
  );
  assert.equal(addRes.pantry.leftovers.some(i => i.id.startsWith('nb-meal-')), false);

  // 关闭态调用 companion_room(action="frame", file=nbPic.id) 拒绝挂出邻里同框拍立得。
  const roomTool = worldOff.tools().find(tool => tool.name === 'companion_room');
  assert.ok(roomTool);
  const frameToolRes = await roomTool.handler({ action: 'frame', file: nbPic.id }, {} as never);
  assert.match(String(frameToolRes), /还没有找到/);

  // 4. 月度回忆册：即使食记配图与纪念卡封面引用了历史邻里合影 ID，关闭态过滤后的 gallery 集合也能阻止其内嵌或外露。
  const filteredGallery = [normalPic];
  const bookHtml = buildMonthMemoryBook({
    dataDir: privateDir,
    month,
    tz: 'Asia/Shanghai',
    format: 'html',
    journal: [],
    milestones: [{
      id: 'ms-1',
      date: today,
      title: '测试纪念卡',
      kind: 'moment',
      repeatYearly: false,
      theme: 'rose',
      userNote: '记一笔',
      companionNote: '',
      author: 'user',
      coverGalleryId: nbPic.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }],
    gallery: filteredGallery,
    meals: [{
      id: 'meal-single-with-nb-photo',
      date: today,
      slot: 'dinner',
      mode: 'cook',
      dishes: [{ id: 'd1', name: '番茄炒蛋', cuisine: '家常', category: '主菜', taste: {} }],
      companion: '',
      startedAt: now - 30_000,
      endedAt: now - 10_000,
      postcard: '热腾腾的一顿晚饭',
      photos: [{ id: nbPic.id, at: now - 15_000, caption: 'NEIGHBOR_MEAL_PHOTO_CAPTION_888' }],
    } as never],
  });
  assert.doesNotMatch(bookHtml.content, /NEIGHBOR_GROUP_PHOTO_SECRET_999/);
  assert.doesNotMatch(bookHtml.content, /NEIGHBOR_MEAL_PHOTO_CAPTION_888/);
  assert.equal(bookHtml.stats.embeddedImageCount, 1);

  const bookMd = buildMonthMemoryBook({
    dataDir: privateDir,
    month,
    tz: 'Asia/Shanghai',
    format: 'markdown',
    journal: [],
    milestones: [],
    gallery: filteredGallery,
    meals: [{
      id: 'meal-single-with-nb-photo',
      date: today,
      slot: 'dinner',
      mode: 'cook',
      dishes: [{ id: 'd1', name: '番茄炒蛋', cuisine: '家常', category: '主菜', taste: {} }],
      companion: '',
      startedAt: now - 30_000,
      endedAt: now - 10_000,
      postcard: '热腾腾的一顿晚饭',
      photos: [{ id: nbPic.id, at: now - 15_000, caption: 'NEIGHBOR_MEAL_PHOTO_CAPTION_888' }],
    } as never],
  });
  assert.doesNotMatch(bookMd.content, /NEIGHBOR_MEAL_PHOTO_CAPTION_888/);

  // 5. 磁盘原文件完好无损（加上刚单宠新增的 1 份共 5 份留饭）：重新以开启邻里挂载后，历史邻里留饭与拾物全部原样恢复可见！
  assert.equal(readPantry(privateDir).leftovers.length, 5);
  assert.equal(readOutingKeepsakes(privateDir).length, 2);
  await worldOff.stop?.();

  const worldOn = makeWorld(t, dataRoot, {
    builtinDiningEnabled: true,
    builtinOutingEnabled: true,
    builtinRoomEnabled: true,
    lifeEngineEnabled: true,
    builtinNeighborhoodEnabled: true,
    neighborhoodSharedDir: join(root, 'shared'),
  });
  await worldOn.start?.(makeHost() as never);
  const diningOn = await rpc<{
    pantry: { leftovers: Array<{ id: string }> };
  }>(worldOn, 'dining_overview');
  assert.equal(diningOn.pantry.leftovers.length, 5);
  const outingOn = await rpc<{
    keepsakes: Array<{ id: string }>;
  }>(worldOn, 'outing_overview');
  assert.equal(outingOn.keepsakes.length, 2);
});

test('R17-3：时光日历 × 邻里原生融合（月历徽标、日详情零泄露 myNote、日程防撞车条、关闭态零字段）', async t => {
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-r17-cal-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const sharedDir = join(root, 'shared');
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
  const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
  const month = today.slice(0, 7);

  const wA = makeWorld(t, join(root, 'pet-a'), {
    displayName: '小鲸鱼',
    lifeEngineEnabled: true,
    builtinDiningEnabled: true,
    builtinOutingEnabled: true,
    builtinNeighborhoodEnabled: true,
    neighborhoodSharedDir: sharedDir,
  });
  const wB = makeWorld(t, join(root, 'pet-b'), {
    displayName: '小雪',
    lifeEngineEnabled: true,
    builtinNeighborhoodEnabled: true,
    neighborhoodSharedDir: sharedDir,
  });
  const wC = makeWorld(t, join(root, 'pet-c'), {
    displayName: '小雪',
    lifeEngineEnabled: true,
    builtinNeighborhoodEnabled: true,
    neighborhoodSharedDir: sharedDir,
  });
  await wA.start?.(makeHost() as never);
  await wB.start?.(makeHost() as never);
  await wC.start?.(makeHost() as never);

  // 配对三宠：小鲸鱼 + 两位同名「小雪」
  const rtA = (wA as unknown as { neighborhood: NeighborhoodRuntime }).neighborhood;
  const rtB = (wB as unknown as { neighborhood: NeighborhoodRuntime }).neighborhood;
  const rtC = (wC as unknown as { neighborhood: NeighborhoodRuntime }).neighborhood;
  for (const peer of [rtB, rtC]) {
    const card = rtA.pairing.create();
    peer.pairing.accept(card);
    rtA.pairing.confirm(card.inviteId, card.code);
    peer.pairing.confirm(card.inviteId, card.code);
    rtA.pairing.poll();
  }
  const idA = rtA.snapshot().identity.peerId;
  const idB = rtB.snapshot().identity.peerId;
  const idC = rtC.snapshot().identity.peerId;

  // 1. 乙发起今日共同约定邀请甲（甲为 invited 待答复），甲发起明日共同约定。
  rtB.invoke('neighborhood_plan_propose', {
    date: today, startHm: '19:00', endHm: '20:30', kind: 'dining', title: '今晚火锅局',
    peerIds: [idA], clientRequestId: 'r17-cal-plan-today',
  });
  rtA.transport.scan();
  rtA.invoke('neighborhood_plan_propose', {
    date: tomorrow, startHm: '15:00', endHm: '17:00', kind: 'outing', title: '明午海风散步',
    peerIds: [idB, idC], clientRequestId: 'r17-cal-plan-tomorrow',
  });

  // 2. 写入一篇当日多宠共厨食记与一篇当日多宠同游手账（含绝密私人 myNote，且手账有离队站点验证交集）。
  const mealActId = randomUUID();
  const tripActId = randomUUID();
  const now = Date.now();
  (rtA.dining as unknown as { meals: LocalNeighborhoodMeal[] }).meals = [{
    id: 'm-r17',
    activityId: mealActId,
    publicResult: {
      activityId: mealActId, hostId: idA, hostName: '小鲸鱼', title: '三人寿喜锅', mode: 'cook',
      dishes: [{ name: '寿喜锅' }, { name: '玉子烧' }],
      createdAt: now - 600_000, revision: 4, stage: 'finished', finishedAt: now,
      participants: [
        { peerId: idA, displayName: '小鲸鱼', status: 'joined', joinedRevision: 1 },
        { peerId: idB, displayName: '小雪', status: 'joined', joinedRevision: 1 },
        { peerId: idC, displayName: '小雪', status: 'joined', joinedRevision: 1 },
      ],
      actions: [],
    },
    myNote: 'SECRET_MEAL_NOTE_R17_NEVER_LEAK',
    starred: false,
    savedAt: now,
  }];
  (rtA.outing as unknown as { trips: LocalNeighborhoodTrip[] }).trips = [{
    id: 't-r17',
    activityId: tripActId,
    publicResult: {
      activityId: tripActId, leaderId: idB, leaderName: '小雪', title: '旧书巷闲逛',
      place: { placeId: 'old-alley', name: '城南旧书巷', theme: 'culture', spots: ['老旧书摊', '阁楼猫咖', '桂花巷口'] },
      createdAt: now - 900_000, revision: 5, stage: 'finished', finishedAt: now,
      participants: [
        { peerId: idB, displayName: '小雪', status: 'joined', joinedRevision: 1 },
        { peerId: idA, displayName: '小鲸鱼', status: 'left', joinedRevision: 1, leftRevision: 3 },
      ],
      visited: [
        { spotName: '老旧书摊', moment: '淘旧书', at: now - 500_000, revision: 2 },
        { spotName: '桂花巷口', moment: '甲已离队后走的一站', at: now - 100_000, revision: 5 },
      ],
      keepsakes: [], votes: [], actions: [],
    },
    myNote: 'SECRET_TRIP_NOTE_R17_NEVER_LEAK',
    starred: false,
    savedAt: now,
  }];

  // 3. 验证 calendar_month、calendar_day 与 life_overview。
  const calMonth = await rpc<CalendarMonthPayload>(wA, 'calendar_month', [month]);
  const todayCell = calMonth.days.find(d => d.date === today);
  assert.ok(todayCell);
  assert.equal(todayCell.neighborhoodPlanCount, 1);
  assert.equal(todayCell.neighborhoodPendingRsvpCount, 1);
  assert.equal(todayCell.neighborhoodMealCount, 1);
  assert.equal(todayCell.neighborhoodTripCount, 1);

  const calDay = await rpc<CalendarDayDetailPayload>(wA, 'calendar_day', [today]);
  assert.ok(calDay.neighborhood);
  assert.equal(calDay.neighborhood.plans.length, 1);
  assert.equal(calDay.neighborhood.plans[0].myStatus, 'invited');
  assert.equal(calDay.neighborhood.meals.length, 1);
  assert.equal(calDay.neighborhood.trips.length, 1);
  // 站点严格按本机在场区间裁剪，不含离队后的「桂花巷口」。
  assert.deepEqual(calDay.neighborhood.trips[0].spots, ['老旧书摊']);
  // 零泄露私人 myNote。
  const rawDayJson = JSON.stringify(calDay);
  assert.doesNotMatch(rawDayJson, /SECRET_MEAL_NOTE_R17_NEVER_LEAK/);
  assert.doesNotMatch(rawDayJson, /SECRET_TRIP_NOTE_R17_NEVER_LEAK/);

  const overview = await rpc<{
    todayNeighborhoodPlans?: Array<{ title: string }>;
    tomorrowNeighborhoodPlans?: Array<{ title: string }>;
  }>(wA, 'life_overview');
  assert.equal(overview.todayNeighborhoodPlans?.some(p => p.title === '今晚火锅局'), true);
  assert.equal(overview.tomorrowNeighborhoodPlans?.some(p => p.title === '明午海风散步'), true);

  // 4. 关闭邻里重启同一个数据目录：calendar_month / calendar_day / life_overview 必须零邻里字段！
  await wA.stop?.();
  const wAOff = makeWorld(t, join(root, 'pet-a'), {
    displayName: '小鲸鱼',
    lifeEngineEnabled: true,
    builtinDiningEnabled: true,
    builtinOutingEnabled: true,
    builtinNeighborhoodEnabled: false,
    neighborhoodSharedDir: sharedDir,
  });
  await wAOff.start?.(makeHost() as never);
  const offMonth = await rpc<CalendarMonthPayload>(wAOff, 'calendar_month', [month]);
  const offCell = offMonth.days.find(d => d.date === today);
  assert.ok(offCell);
  assert.equal(offCell.neighborhoodPlanCount, undefined);
  assert.equal(offCell.neighborhoodMealCount, undefined);
  assert.equal(offCell.neighborhoodTripCount, undefined);

  const offDay = await rpc<CalendarDayDetailPayload>(wAOff, 'calendar_day', [today]);
  assert.equal(offDay.neighborhood, undefined);
  const offOverview = await rpc<Record<string, unknown>>(wAOff, 'life_overview');
  assert.equal(offOverview.todayNeighborhoodPlans, undefined);
  assert.equal(offOverview.tomorrowNeighborhoodPlans, undefined);
});

test('R17-4：前端 SSR 验证月历徽标、日详情 2-N 重名消歧与深链入口、羁绊页原记录跳转及 23 工具守恒', async t => {
  const vite = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false,
    esbuild: { jsx: 'automatic' },
    optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => vite.close());

  const { NeighborhoodDayMark, DayNeighborhoodSection } = await vite.ssrLoadModule('/src/webui/features/calendar/CalendarView.tsx');
  const { NeighborMemoriesSection } = await vite.ssrLoadModule('/src/webui/features/bond/NeighborMemoriesSection.tsx');

  let calledCount = 0;
  const mockCtx = {
    signal: new AbortController().signal,
    invoke: async () => {
      calledCount += 1;
      return {};
    },
  };

  // 1. 月历徽标：关闭态无字段时不渲染，有字段时带精确 title。
  const emptyMark = renderToStaticMarkup(createElement(NeighborhoodDayMark, {
    cell: { date: '2026-12-30' } as CalendarDaySummary,
  }));
  assert.equal(emptyMark, '');
  const activeMark = renderToStaticMarkup(createElement(NeighborhoodDayMark, {
    cell: {
      date: '2026-12-30',
      neighborhoodPlanCount: 1,
      neighborhoodPendingRsvpCount: 1,
      neighborhoodMealCount: 2,
      neighborhoodTripCount: 1,
    } as CalendarDaySummary,
  }));
  assert.match(activeMark, /邻里约定 ×1（1 待答复）/);
  assert.match(activeMark, /多宠聚餐 ×2/);
  assert.match(activeMark, /多宠同游 ×1/);

  // 2. 日详情折叠节：2-N 同名「小雪」带 #peerId6 消歧 + 就地答应/婉拒 + 查看原食记/原手账 + 再约一次。
  const dayHtml = renderToStaticMarkup(createElement(DayNeighborhoodSection, {
    ctx: mockCtx,
    navigate: () => {},
    open: true,
    onToggle: () => {},
    builtins: { dining: true, outing: true },
    onChanged: () => {},
    neighborhood: {
      plans: [{
        planId: 'plan-1',
        date: '2026-12-30',
        startHm: '19:00',
        endHm: '20:30',
        kind: 'dining',
        title: '跨年火锅局',
        status: 'proposed',
        proposerId: 'peerA11111',
        proposerName: '小雪',
        isMine: false,
        myStatus: 'invited',
        members: [
          { peerId: 'peerA11111', displayName: '小雪', status: 'accepted' },
          { peerId: 'peerB22222', displayName: '小雪', status: 'invited' },
        ],
      }],
      meals: [{
        activityId: 'act-meal-1',
        title: '暖冬番茄锅',
        mode: 'cook',
        finishedAt: Date.now(),
        dishes: ['番茄牛腩锅'],
        participants: [
          { peerId: 'peerA11111', displayName: '小雪' },
          { peerId: 'peerB22222', displayName: '小雪' },
        ],
      }],
      trips: [{
        activityId: 'act-trip-1',
        title: '旧书巷散步',
        placeName: '城南旧书巷',
        finishedAt: Date.now(),
        spots: ['老旧书摊'],
        participants: [{ peerId: 'peerA11111', displayName: '小雪' }],
      }],
    },
  }));
  assert.match(dayHtml, /小雪#peerA1/);
  assert.match(dayHtml, /小雪#peerB2/);
  assert.match(dayHtml, /答应/);
  assert.match(dayHtml, /婉拒/);
  assert.match(dayHtml, /查看完整食记/);
  assert.match(dayHtml, /查看完整手账/);
  assert.match(dayHtml, /再约/);

  // 关闭态 neighborhood=undefined 时零渲染、零请求。
  const closedDayHtml = renderToStaticMarkup(createElement(DayNeighborhoodSection, {
    ctx: mockCtx,
    navigate: () => {},
    open: true,
    onToggle: () => {},
    onChanged: () => {},
    neighborhood: undefined,
  }));
  assert.equal(closedDayHtml, '');

  // 3. 羁绊页高光在 bond 模式展示「查看原记录」，yearbook 只读模式隐藏交互按钮，关闭态零渲染。
  const sampleMem: NeighborhoodMemoriesResult = {
    summaries: [{
      peerId: 'p1', displayName: '猫猫', activeDays: 2,
      dailyCounts: [{ date: '2026-12-30', count: 1 }],
      sharedMeals: 1, sharedTrips: 1, commonSpots: 2,
      sentLetters: 0, receivedLetters: 0, completedPlans: 0, fridgeTransfers: 0, verifiedGroupPhotos: 0,
      highlights: [
        { kind: 'meal', sourceId: 'act-m1', at: Date.now(), date: '2026-12-30', title: '一起聚餐 · 暖冬火锅' },
        { kind: 'trip', sourceId: 'act-t1', at: Date.now(), date: '2026-12-30', title: '同游「城南旧书巷」' },
      ],
    }],
    totalEvents: 2,
    range: { from: '2026-12-01', to: '2026-12-30' },
  };
  const bondHtml = renderToStaticMarkup(createElement(NeighborMemoriesSection, {
    ctx: mockCtx, neighborhoodEnabled: true, mode: 'bond', navigate: () => {}, initialResult: sampleMem, defaultOpen: true,
  }));
  assert.match(bondHtml, /查看原记录/);
  const yearbookHtml = renderToStaticMarkup(createElement(NeighborMemoriesSection, {
    ctx: mockCtx, neighborhoodEnabled: true, mode: 'yearbook', navigate: () => {}, initialResult: sampleMem, defaultOpen: true,
  }));
  assert.doesNotMatch(yearbookHtml, /查看原记录/);
  const closedBondHtml = renderToStaticMarkup(createElement(NeighborMemoriesSection, {
    ctx: mockCtx, neighborhoodEnabled: false, mode: 'bond', navigate: () => {}, initialResult: sampleMem, defaultOpen: true,
  }));
  assert.equal(closedBondHtml, '');
  assert.equal(calledCount, 0);

  // 4. 工具总数严守 23（开启邻里增量严格为 3）。
  assert.equal(COMPANION_WORLD.describe.tools.length, 23);
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-r17-tools-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const wOn = makeWorld(t, join(root, 'on'), { builtinNeighborhoodEnabled: true });
  const wOff = makeWorld(t, join(root, 'off'), { builtinNeighborhoodEnabled: false });
  assert.equal(wOn.tools().length - wOff.tools().length, 3);
});
