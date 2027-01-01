import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { COMPANION_WORLD } from '../src/definition.ts';
import { classifyPlanItem, inferCategory } from '../src/life/schedule.ts';
import { TurnScheduler } from '../src/neighborhood/lounge/scheduler.ts';
import { describeSharedDiningAction, describeSharedOutingAction, describeSharedOutingSpot, spotDetail } from '../src/neighborhood/sensory.ts';
import {
  DEFAULT_NEIGHBORHOOD_BUDGET_CONFIG,
  PUBLIC_OUTING_PLACES,
  type LoungeRoomState,
  type NeighborhoodSnapshot,
  type TurnGrant,
} from '../src/neighborhood/shared-types.ts';
import { BUILTIN_OUTING_PLACES } from '../src/outing/presets.ts';
import { readGalleryRecords, saveGalleryImage, withGalleryVisibility } from '../src/studio/imggen-store.ts';

const { create, defaults } = COMPANION_WORLD;

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const TINY_PNG_2 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function temp(t: test.TestContext, prefix = 'zhaomu-r21-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

async function until(ready: () => boolean, message: string, maxTries = 250) {
  for (let i = 0; i < maxTries && !ready(); i++) await delay(20);
  assert.ok(ready(), message);
}

async function makePeerWorld(root: string, sharedDir: string, name: string, extraCfg: Record<string, unknown> = {}) {
  const queue: any[] = [];
  const events: any[] = [];
  const cfg = {
    ...defaults(),
    builtinNeighborhoodEnabled: true,
    neighborhoodSharedDir: sharedDir,
    builtinRoomEnabled: true,
    builtinDiningEnabled: true,
    builtinOutingEnabled: true,
    proactiveEnabled: false,
    memoryCapture: false,
    lifeEngineEnabled: false,
    quietStart: '00:00',
    quietEnd: '00:00',
    sleepStart: '00:00',
    sleepEnd: '00:00',
    ...extraCfg,
  };
  const dataDir = join(root, name);
  const storeDir = join(dataDir, 'private-companion');
  const world = create({ cfg, dataDir, timezone: 'Asia/Shanghai', botName: name, secret: () => '' } as never) as any;
  await world.start({
    pushEvent: () => ({ cursor: events.length, contextDelivery: 'deliver' }),
    pushDeferred: (ev: any) => queue.push(ev),
    store: {
      latestCursor: () => events.length,
      range: ({ fromCursor, toCursor }: any) => events.filter(e => e.cursor >= fromCursor && (toCursor === undefined || e.cursor <= toCursor)),
    },
    log: { info() {}, warn() {}, error() {} },
  });
  clearInterval(world.timer);
  world.state.sleeping = false;
  if (world.neighborhood) {
    await world.webUi().invoke('life', 'neighborhood_budget_config_save', [{ autonomy: { eventNotifyCooldownSec: 0 } }]);
  }
  return {
    world,
    dataDir,
    storeDir,
    queue,
    events,
    say(text: string) {
      events.push({ source: 'desktop-pet', senderKey: 'desktop-pet.self', meta: { kind: 'say' }, cursor: events.length + 1, text });
    },
    nbTool: (args: Record<string, unknown>) =>
      world.tools().find((s: any) => s.name === 'companion_neighborhood').handler(args),
    actTool: (args: Record<string, unknown>) =>
      world.tools().find((s: any) => s.name === 'companion_group_activity').handler(args),
    diningTool: (args: Record<string, unknown>) =>
      world.tools().find((s: any) => s.name === 'companion_dining').handler(args),
  };
}

async function pairWorlds(a: Awaited<ReturnType<typeof makePeerWorld>>, b: Awaited<ReturnType<typeof makePeerWorld>>) {
  const card = a.world.neighborhood.pairing.create();
  b.world.neighborhood.pairing.accept(card);
  a.world.neighborhood.pairing.confirm(card.inviteId, card.code);
  b.world.neighborhood.pairing.confirm(card.inviteId, card.code);
  a.world.neighborhood.pairing.poll();
  b.world.neighborhood.pairing.poll();
  a.world.neighborhood.transport.refreshPresence();
  b.world.neighborhood.transport.refreshPresence();
  await until(
    () => a.world.neighborhood.onlinePeers().length >= 1 && b.world.neighborhood.onlinePeers().length >= 1,
    '双宠应在线互通',
  );
}

test('R21-1：客厅轮次内误调 lounge_chat 友好引导与挂图、finish 瞬态忙缓冲、手动续聊防空正文、改名同步与 onRunPhase 忙感知', async t => {
  assert.equal(COMPANION_WORLD.describe.tools.length, 23);

  // 1. finish() 收到远端心跳滞后的短瞬态忙 decline 时不秒杀，进 28s 缓冲且 poke 立刻接棒。
  {
    const now = Date.now();
    const members = [{ peerId: 'whale', displayName: '小鲸鱼' }, { peerId: 'cat', displayName: '猫猫' }];
    const room: LoungeRoomState = { roomId: 'r-decline', hostId: 'whale', roomSeq: 1, messages: [], members };
    const config = { ...DEFAULT_NEIGHBORHOOD_BUDGET_CONFIG, turnOrderMode: 'fixed' as const, fixedSpeakerOrder: ['whale', 'cat'], maxFollowUpsPerRound: 2, roundTimeoutSec: 0 };
    const grants: TurnGrant[] = [];
    const scheduler = new TurnScheduler(
      'boot',
      () => ({ bootId: 'boot' }),
      (_, grant) => { if (grant) grants.push(grant); },
      () => config,
    );
    scheduler.begin(room, { id: randomUUID(), rootId: 'r1', roomSeq: 1, role: 'owner', authorId: 'whale', hop: 0, text: '聊聊', sentAt: now });
    assert.equal(grants.length, 1);
    scheduler.finish(room, grants[0].grantId, true);
    assert.equal(grants.length, 2);
    assert.equal(grants[1].speakerId, 'cat');
    // 猫猫因心跳滞后回发短瞬态忙 decline：不应立即记 skipped 或结束本轮！
    scheduler.finish(room, grants[1].grantId, false, '正在处理私聊');
    assert.equal(room.recentTraces?.at(-1)?.endedAt, undefined, '短瞬态忙 decline 不应秒杀本轮');
    assert.equal(room.lastSkips?.length ?? 0, 0, '缓冲期间不应误记跳过');
    scheduler.poke(room.roomId);
    assert.equal(grants.length, 3, 'poke 后应立刻重新发棒');
    assert.equal(grants[2].speakerId, 'cat');
    scheduler.cancel(room.roomId, '结束');
  }

  // 2. 真双实例：轮次内 lounge_chat 引导/挂图、手动续聊防空正文、房主改名同步、onRunPhase TTFT 忙感知。
  const root = temp(t);
  const sharedDir = join(root, 'shared');
  const whale = await makePeerWorld(root, sharedDir, '小鲸鱼');
  const cat = await makePeerWorld(root, sharedDir, '猫猫');
  t.after(async () => { await whale.world.stop(); await cat.world.stop(); });
  await pairWorlds(whale, cat);

  // onRunPhase 在首字前即置 privateTurn。
  whale.world.onRunPhase({ state: 'model' });
  assert.equal(whale.world.neighborhood.privateTurn, true);
  assert.equal(whale.world.neighborhood.lounge.options.busyReason(false), '正在处理私聊');
  whale.world.onTurnEnded();
  assert.equal(whale.world.neighborhood.privateTurn, false);

  const catId = cat.world.neighborhood.snapshot().identity.peerId;
  const room = whale.world.neighborhood.lounge.openPublic([catId]);
  await until(() => room.members.length === 2 && cat.world.neighborhood.lounge.rooms.get(room.roomId)?.members.length === 2, '双方入座客厅');

  // 房主自定义改名并同步到客机。
  await whale.world.webUi().invoke('life', 'neighborhood_room_rename', [{ roomId: room.roomId, name: '海风茶话间' }]);
  await until(() => cat.world.neighborhood.lounge.rooms.get(room.roomId)?.customName === '海风茶话间', '客机应同步客厅自定义名');

  // 存一张常规相册照供轮次内 lounge_chat 挂图测试。
  const { record: pic } = saveGalleryImage(whale.storeDir, TINY_PNG, 'png', {
    prompt: '茶话图', composedPrompt: '茶话图', keywords: {}, props: [], characters: [], outfits: [],
    model: 'local', backend: 'comfy', source: 'tool', refCount: 0, category: 'photo',
  });

  // 固定顺序让小鲸鱼先发言，并在轮次内故意调 lounge_chat。
  await whale.world.webUi().invoke('life', 'neighborhood_budget_config_save', [{
    deliveryMode: 'compact_incremental', turnOrderMode: 'fixed',
    fixedSpeakerOrder: [whale.world.neighborhood.snapshot().identity.peerId, catId],
    maxFollowUpsPerRound: 0,
  }]);
  await whale.world.webUi().invoke('life', 'neighborhood_send', [{ roomId: room.roomId, text: '今晚喝什么茶呀' }]);
  await until(() => whale.queue.length >= 1, '小鲸鱼应收到首轮授权');
  const firstEv = whale.queue.shift();
  const firstRendered = firstEv.render();
  assert.match(firstRendered.text, /今晚喝什么茶呀/);
  whale.world.onEventsSettled([firstEv], 'delivered');

  const textGuide = await whale.nbTool({ action: 'lounge_chat', roomId: room.roomId, text: '我想喝乌龙茶' });
  assert.match(textGuide, /正轮到你在「海风茶话间」发言.*pet_say/);
  const imgGuide = await whale.nbTool({ action: 'lounge_chat', roomId: room.roomId, text: '看看茶杯', galleryId: pic.id });
  assert.match(imgGuide, /图片已挂到本轮/);
  whale.say('我想喝乌龙茶，顺便拍了茶杯');
  whale.world.onTurnEnded();

  await until(() => room.messages.some((m: any) => /乌龙茶/.test(m.text)), '发言应带挂图落盘到客厅');
  const spokenMsg = room.messages.find((m: any) => /乌龙茶/.test(m.text));
  assert.equal(spokenMsg.images?.length, 1, '轮次内通过 lounge_chat 挂载的图片应随 pet_say 一并发布');

  // 猫猫作为第 2 位成员回应后首轮结束，再在增量模式下点击手动续聊（「再聊一句」），绝不能推送无正文的空事件！
  await until(() => cat.queue.length >= 1, '猫猫应收到本轮发言授权');
  const catEv = cat.queue.shift();
  catEv.render();
  cat.world.onEventsSettled([catEv], 'delivered');
  cat.say('我也想喝乌龙茶！');
  cat.world.onTurnEnded();
  await until(() => !room.thinking, '全员回应完首轮应结束');
  await whale.world.webUi().invoke('life', 'neighborhood_round_continue', [{ roomId: room.roomId }]);
  await until(() => whale.queue.length >= 1 || cat.queue.length >= 1, '手动续聊应唤醒成员');
  const contEv = (whale.queue.shift() ?? cat.queue.shift());
  const contText = contEv.render()?.text || '';
  assert.match(contText, /再聊一句/);
  assert.match(contText, /乌龙茶|喝什么茶/, '手动续聊在增量模式下必须保底回溯最近对话正文，绝不发空壳标题');
});

test('R21-2：串门去穿帮去 UI 提示、独立短冷却、错峰满时长提醒与并发离开优先于续杯', async t => {
  const root = temp(t);
  const sharedDir = join(root, 'shared');
  const whale = await makePeerWorld(root, sharedDir, '小鲸鱼');
  const cat = await makePeerWorld(root, sharedDir, '猫猫');
  t.after(async () => { await whale.world.stop(); await cat.world.stop(); });
  await pairWorlds(whale, cat);

  // 把小鲸鱼的全局事件冷却设为 45 秒，验证面对面串门 chat 走独立短冷却不被 45 秒卡住。
  await whale.world.webUi().invoke('life', 'neighborhood_budget_config_save', [{ autonomy: { eventNotifyCooldownSec: 45, visitDurationMin: 30 } }]);
  await cat.world.webUi().invoke('life', 'neighborhood_budget_config_save', [{ autonomy: { eventNotifyCooldownSec: 45, visitDurationMin: 30 } }]);

  await whale.nbTool({ action: 'visit_invite', peerName: '猫猫', note: '泡好红茶啦' });
  await until(() => cat.queue.length >= 1, '猫猫应收到串门邀请');
  const invEv = cat.queue.shift();
  const invText = invEv.render()?.text || '';
  assert.match(invText, /泡好红茶啦/);
  assert.doesNotMatch(invText, /同处一室|屋里陈设|lounge_chat|聊聊屋里陈设/);

  // 猫猫进屋，检查 roomBrief 已剥离 UI 功能说明后缀。
  cat.world.onEventsSettled([invEv], 'delivered');
  const goOut = await cat.nbTool({ action: 'visit_go', peerName: '小鲸鱼' });
  assert.doesNotMatch(goOut, /实时天色天气|开关氛围|精选照片/);
  await until(() => whale.queue.length >= 1, '房主收到入屋动态');
  const acceptText = whale.queue.shift().render()?.text || '';
  assert.doesNotMatch(acceptText, /聊聊屋里陈设|lounge_chat/);

  // 验证满时长错峰提醒：把当前串门模拟到刚好满时长（不越过心跳租约），仅房主先收到含 visit_extend 的提醒，客端错峰延后。
  const now = Date.now();
  const hostLiveGuest = [...whale.world.neighborhood.visits.guests.values()][0];
  const guestLiveVisit = cat.world.neighborhood.visits.visiting;
  assert.ok(hostLiveGuest && guestLiveVisit);
  hostLiveGuest.untilAt = now - 1000;
  guestLiveVisit.untilAt = now - 1000;
  whale.world.neighborhood.visits.tick(now);
  cat.world.neighborhood.visits.tick(now);
  assert.ok(whale.world.neighborhood.visits.snapshot().guests[0]?.remindedAt, '房主满时长应先收到提醒');
  assert.equal(cat.world.neighborhood.visits.snapshot().visiting?.remindedAt, undefined, '客端应错峰延后提醒防撞车');
  await until(() => whale.queue.length >= 1, '房主应收到续杯提醒事件');
  const remText = whale.queue.shift().render()?.text || '';
  assert.match(remText, /visit_extend/);

  // 面对面 visit.emote(chat) 走 2.5s 独立短冷却，不被 45s 全局冷却卡死。
  await cat.nbTool({ action: 'visit_emote', peerName: '小鲸鱼', emote: 'chat', note: '第一句面对面' });
  await until(() => whale.queue.length >= 1, '房主应立刻收到第一句面对面消息');
  assert.match(whale.queue.shift().render()?.text || '', /第一句面对面/);

  // AI 自主续杯成功 1 次、2 次，第 3 次被单场自主上限拦截；随后客宠离开后再次续杯必须失败且绝不复活串门。
  const ext1 = await whale.nbTool({ action: 'visit_extend', visitId: hostLiveGuest.visitId, addMinutes: 20 });
  assert.match(String(ext1), /热茶已续好/);
  const ext2 = await whale.nbTool({ action: 'visit_extend', visitId: hostLiveGuest.visitId, addMinutes: 20 });
  assert.match(String(ext2), /热茶已续好/);
  const ext3 = await whale.nbTool({ action: 'visit_extend', visitId: hostLiveGuest.visitId, addMinutes: 20 });
  assert.equal(ext3?.failed, true);
  assert.match(ext3?.text || '', /最多自主续杯两次/);

  // 并发/终态铁律：客宠离开后，房主尝试续杯必须明确失败且双方串门彻底结束。
  await cat.nbTool({ action: 'visit_leave', peerName: '小鲸鱼', note: '先回去啦' });
  await until(() => whale.world.neighborhood.visits.snapshot().guests.length === 0, '房主应同步收到客宠离开');
  const extAfterLeave = await whale.nbTool({ action: 'visit_extend', visitId: hostLiveGuest.visitId, addMinutes: 20 });
  assert.equal(extAfterLeave?.failed, true);
  assert.match(extAfterLeave?.text || '', /道别回家|已结束/);
  assert.equal(whale.world.neighborhood.visits.snapshot().guests.length, 0);
  assert.equal(cat.world.neighborhood.visits.snapshot().visiting, null);
});

test('R21-3：同框拍立得优先复用现有同成员客厅、加密按需原图收录邻里珍藏与单宠关闭态严格零露出且不删盘', async t => {
  const root = temp(t);
  const sharedDir = join(root, 'shared');
  const whale = await makePeerWorld(root, sharedDir, '小鲸鱼');
  const cat = await makePeerWorld(root, sharedDir, '猫猫');
  t.after(async () => { await whale.world.stop(); await cat.world.stop(); });
  await pairWorlds(whale, cat);

  const catId = cat.world.neighborhood.snapshot().identity.peerId;
  const whaleId = whale.world.neighborhood.snapshot().identity.peerId;

  // 在小鲸鱼相册准备两张图：一张分享，一张私密未分享（用于越权校验）。
  const { record: sharedPic } = saveGalleryImage(whale.storeDir, TINY_PNG, 'png', {
    prompt: '同框拍立得', composedPrompt: '同框拍立得', keywords: {}, props: [], characters: [], outfits: [],
    model: 'local', backend: 'comfy', source: 'panel', refCount: 0, category: 'photo',
  });
  const { record: secretPic } = saveGalleryImage(whale.storeDir, TINY_PNG_2, 'png', {
    prompt: '私密单人图', composedPrompt: '私密单人图', keywords: {}, props: [], characters: [], outfits: [],
    model: 'local', backend: 'comfy', source: 'panel', refCount: 0, category: 'photo',
  });

  // 已有同成员公共客厅 -> sharePhoto 优先复用该客厅而非新建。
  const existing = whale.world.neighborhood.lounge.openPublic([catId]);
  await until(() => existing.members.length === 2 && cat.world.neighborhood.lounge.rooms.get(existing.roomId)?.members.length === 2, '双方入座既有客厅');
  const shareRes = await whale.world.webUi().invoke('life', 'neighborhood_room_share_photo', [{
    galleryId: sharedPic.id, peerIds: [catId], caption: '今天的双人拍立得',
  }]);
  assert.equal(shareRes.roomId, existing.roomId, '已有成员完全一致的客厅时应优先复用');
  assert.equal(shareRes.reused, true);

  await until(() => {
    const r = cat.world.neighborhood.lounge.rooms.get(existing.roomId);
    return Boolean(r?.messages.some((m: any) => m.images?.length));
  }, '猫猫应收到共享的拍立得消息');
  const recvMsg = cat.world.neighborhood.lounge.rooms.get(existing.roomId).messages.find((m: any) => m.images?.length);
  const mediaId = recvMsg.images[0].mediaId;
  assert.equal(recvMsg.images[0].canFetchOriginal, true);

  // 猫猫通过 AI 工具 media_save 拉取加密无损原图到「邻里珍藏」（category: 'neighborhood'）。
  const saveReply = await cat.nbTool({ action: 'media_save', mediaId, roomId: existing.roomId });
  assert.match(String(saveReply), /原图已收录到「邻里珍藏」/);
  const catGallery = readGalleryRecords(cat.storeDir);
  const savedRec = catGallery.find(r => r.category === 'neighborhood' && r.neighborhoodMediaId === mediaId);
  assert.ok(savedRec, '应落盘到 category=neighborhood 邻里珍藏');
  assert.equal(savedRec.original, true);

  // 越权校验：发图方绝不向对端提供未发送过的相册原图，非法编号也直接拒绝。
  const fakeHash = 'a'.repeat(64);
  assert.equal(whale.world.neighborhood.transport.media.provide(catId, fakeHash, randomUUID()), undefined);
  assert.throws(() => whale.world.neighborhood.transport.media.provide(catId, secretPic.id, randomUUID()), /无效/);

  // 单宠关闭态红线：关闭朝暮邻里后重启猫猫，邻里珍藏在相册/工具/预览中零露出，保存新普通照片绝不抹掉隐藏记录！
  await cat.world.stop();
  const soloCat = await makePeerWorld(root, sharedDir, '猫猫', { builtinNeighborhoodEnabled: false });
  t.after(async () => { await soloCat.world.stop(); });
  assert.ok(!soloCat.world.tools().some((s: any) => /neighborhood|group_activity/.test(s.name)), '关闭朝暮邻里时不得注册任何邻里工具');
  const soloOverview = await soloCat.world.webUi().invoke('life', 'studio_imggen_overview', []);
  assert.ok(!soloOverview.gallery.some((g: any) => g.id === savedRec.id), '关闭邻里时相册概览不得露出邻里珍藏');
  const imgRead = await soloCat.world.webUi().invoke('life', 'studio_gallery_image', [savedRec.id, 'thumb', 300]);
  assert.equal(imgRead.ok, false, '关闭邻里时按 ID 读取邻里珍藏图片必须被拒绝');

  // 关闭态下保存一张新普通照，确认磁盘里隐藏的邻里珍藏完好无损。
  withGalleryVisibility(false, () => {
    saveGalleryImage(soloCat.storeDir, TINY_PNG_2, 'png', {
      prompt: '单宠普通照', composedPrompt: '单宠普通照', keywords: {}, props: [], characters: [], outfits: [],
      model: 'local', backend: 'comfy', source: 'panel', refCount: 0, category: 'photo',
    });
  });
  assert.ok(readGalleryRecords(soloCat.storeDir).some(r => r.id === savedRec.id), '关闭态保存新照片绝不能删掉或覆盖磁盘上的历史邻里珍藏');
  assert.ok(whaleId);
});

test('R21-4：共享冰箱 AI 自主上架撤回与小灶联动、手抄菜谱 AI 寄收、日程早点睡不误判睡眠', async t => {
  // 1. 日程睡眠误判修复验证。
  const seg = (category: 'personal' | 'sleep', activity: string) => ({ start: '21:10', end: '22:40', category, activity });
  assert.notEqual(classifyPlanItem(seg('personal', '躺下听东西，早点睡')), 'asleep');
  assert.notEqual(classifyPlanItem(seg('personal', '洗漱完准备早点睡觉')), 'asleep');
  assert.notEqual(classifyPlanItem(seg('personal', '打算晚点睡，先看会儿书')), 'asleep');
  assert.equal(classifyPlanItem(seg('personal', '午睡一会儿')), 'asleep');
  assert.equal(classifyPlanItem(seg('sleep', '准备睡觉')), 'asleep');
  assert.notEqual(inferCategory('躺下听东西，早点睡'), 'sleep');

  // 2. 共享冰箱 AI 自主 fridge_offer / fridge_remove 与小灶 fridge/shop/taste 联动 + 手抄菜谱 AI 自主寄收。
  const root = temp(t);
  const sharedDir = join(root, 'shared');
  const whale = await makePeerWorld(root, sharedDir, '小鲸鱼');
  const cat = await makePeerWorld(root, sharedDir, '猫猫');
  t.after(async () => { await whale.world.stop(); await cat.world.stop(); });
  await pairWorlds(whale, cat);

  const catId = cat.world.neighborhood.snapshot().identity.peerId;
  const whaleId = whale.world.neighborhood.snapshot().identity.peerId;
  await whale.world.webUi().invoke('life', 'neighborhood_permissions_save', [{ peerId: catId, permissions: { sharedFridge: true } }]);
  await cat.world.webUi().invoke('life', 'neighborhood_permissions_save', [{ peerId: whaleId, permissions: { sharedFridge: true } }]);
  whale.world.neighborhood.transport.refreshPresence();
  cat.world.neighborhood.transport.refreshPresence();
  await until(() => whale.world.neighborhood.fridge.snapshot().sharedPeers.length === 1, '共享冰箱权限应双端互通');

  // 小鲸鱼通过小灶真实买菜入库，并校验买菜回执包含共享冰箱 fridge_offer 联动提示。
  const shopOut = await whale.diningTool({ action: 'shop', dish: '番茄炒蛋' });
  assert.match(String(shopOut), /fridge_offer/);

  const offerReply = await whale.nbTool({ action: 'fridge_offer', ingredientName: '鸡蛋', quantity: 1, note: '刚买的新鲜鸡蛋' });
  assert.match(String(offerReply), /已放入共享冰箱：鸡蛋 × 1/);
  await until(() => cat.world.neighborhood.fridge.snapshot().peerOffers.some((o: any) => o.ingredientId === 'egg'), '猫猫应看到共享冰箱鸡蛋');

  // 猫猫查本机小灶冰箱和番茄炒蛋菜谱，应自然感知到共享冰箱里的鸡蛋！
  const catFridgeOut = await cat.diningTool({ action: 'fridge' });
  assert.match(String(catFridgeOut), /【共享冰箱】.*小鲸鱼的鸡蛋×1.*fridge_take/);
  const catTasteOut = await cat.diningTool({ action: 'taste', dish: '番茄炒蛋' });
  assert.match(String(catTasteOut), /邻居共享冰箱里有：小鲸鱼的鸡蛋×1/);

  // 小鲸鱼撤回未领完的共享食材。
  const removeReply = await whale.nbTool({ action: 'fridge_remove', ingredientName: '鸡蛋' });
  assert.match(String(removeReply), /已撤回剩余的鸡蛋 × 1/);

  // 手抄私房菜谱：小鲸鱼 AI 寄出，猫猫 AI 学做收进私房菜。
  const mailReply = await whale.nbTool({ action: 'mail_send', peerName: '猫猫', title: '手抄给你', body: '这道超下饭', recipeName: '番茄炒蛋' });
  assert.match(mailReply, /附手抄菜谱「番茄炒蛋」/);
  await until(() => cat.world.neighborhood.mailbox.snapshot().mails.some((m: any) => m.recipe?.name === '番茄炒蛋'), '猫猫应收到手抄菜谱信');
  const mail = cat.world.neighborhood.mailbox.snapshot().mails.find((m: any) => m.recipe?.name === '番茄炒蛋');
  const learnReply = await cat.nbTool({ action: 'mail_learn_recipe', mailId: mail.id, mode: 'save' });
  assert.match(learnReply, /番茄炒蛋/);
});

test('R21-5：多宠同游/共厨参与态、轮次内 say 不撞锁、find_keepsake 入拾物栏、感官不串台、收官带 say、受邀人改期与前端 SSR 校验', async t => {
  // 1. 感官与站点不串台校验。
  const boardwalk = BUILTIN_OUTING_PLACES.find(p => p.id === 'sea-boardwalk');
  assert.ok(boardwalk);
  assert.match(spotDetail(boardwalk, '白灯塔')[0], /塔身|海光|绳栏/);
  assert.doesNotMatch(spotDetail(boardwalk, '白灯塔')[0], /潮池|螃蟹/);
  assert.match(spotDetail(boardwalk, '潮池边')[0], /潮池|螃蟹|石缝/);
  assert.notEqual(spotDetail(boardwalk, '礁石弯道')[0], spotDetail(boardwalk, '海风邮筒')[0]);

  const mockOuting: any = {
    activityId: 'o1', leaderId: 'p1', leaderName: '猫猫', title: '看海', stage: 'exploring', revision: 4,
    createdAt: Date.now(), updatedAt: Date.now(), ownerJoined: false,
    place: PUBLIC_OUTING_PLACES[0],
    participants: [{ peerId: 'p1', displayName: '猫猫', status: 'joined' }, { peerId: 'p2', displayName: '小鲸鱼', status: 'joined' }],
    visited: [{ spotName: '白灯塔', moment: '白色塔身映着粼粼的海光', at: Date.now(), revision: 2 }],
    votes: [], actions: [], keepsakes: [],
  };
  assert.match(describeSharedOutingSpot(mockOuting), /白灯塔/);
  assert.match(describeSharedOutingAction(mockOuting, { peerId: 'p1', action: 'find_keepsake', keepsakeName: '海玻璃', at: Date.now(), revision: 3 }), /海玻璃/);
  assert.match(describeSharedOutingAction(mockOuting, { peerId: 'p1', action: 'vote_spot', targetSpot: '听浪亭', at: Date.now(), revision: 3 }), /听浪亭/);
  assert.match(describeSharedOutingAction(mockOuting, { peerId: 'p1', action: 'custom', customLabel: '对着大海喊了一声', at: Date.now(), revision: 3 }), /对着大海喊了一声/);

  const mockDining: any = {
    activityId: 'd1', hostId: 'p1', hostName: '猫猫', title: '晚饭', stage: 'dining', revision: 3,
    createdAt: Date.now(), updatedAt: Date.now(), dishes: [{ name: '番茄炒蛋' }],
    participants: [{ peerId: 'p1', displayName: '猫猫', status: 'joined' }], actions: [],
  };
  assert.match(describeSharedDiningAction(mockDining, { peerId: 'p1', action: 'set_table', at: Date.now(), revision: 2 }), /碗筷/);
  assert.match(describeSharedDiningAction(mockDining, { peerId: 'p1', action: 'custom', customLabel: '递上一杯气泡水', at: Date.now(), revision: 2 }), /递上一杯气泡水/);

  // 2. 双实例真跑：受邀人 plan_reschedule 自动路由、同游 AI 开局默认 ownerJoined=false、find_keepsake 真入拾物栏、finish(say) 不丢失、write_note 写感想。
  const root = temp(t);
  const sharedDir = join(root, 'shared');
  const cat = await makePeerWorld(root, sharedDir, '猫猫');
  const whale = await makePeerWorld(root, sharedDir, '小鲸鱼');
  t.after(async () => { await cat.world.stop(); await whale.world.stop(); });
  await pairWorlds(cat, whale);

  const whaleId = whale.world.neighborhood.snapshot().identity.peerId;
  await cat.world.webUi().invoke('life', 'neighborhood_permissions_save', [{ peerId: whaleId, permissions: { sharedActivities: true } }]);
  await whale.world.webUi().invoke('life', 'neighborhood_permissions_save', [{ peerId: cat.world.neighborhood.snapshot().identity.peerId, permissions: { sharedActivities: true } }]);

  // 受邀人误调 plan_reschedule 自动路由为改期建议。
  const today = new Date().toISOString().slice(0, 10);
  const planOut = await cat.nbTool({ action: 'plan_propose', date: today, startHm: '19:00', endHm: '20:00', kind: 'outing', title: '海边散步' });
  const planId = String(planOut).match(/planId:\s*([\da-f-]{36})/)?.[1] ?? '';
  assert.ok(planId, 'plan_propose 应返回带 planId 的清爽中文摘要');
  await until(() => whale.world.neighborhood.plans.list().some((p: any) => p.planId === planId), '小鲸鱼应收到共同约定');
  const reschedMsg = await whale.nbTool({ action: 'plan_reschedule', planId, startHm: '20:00', endHm: '21:00', note: '晚一小时出发' });
  assert.match(reschedMsg, /你是受邀人，已向发起人提交改期建议/);

  // AI 自主开局多宠同游默认 ownerJoined === false。
  await cat.actTool({ action: 'outing_create', peerName: '小鲸鱼', placeName: PUBLIC_OUTING_PLACES[0].name, title: '听海同行' });
  await until(() => whale.world.neighborhood.outing.snapshot().invites.length === 1, '小鲸鱼应收到同游邀请');
  const actId = whale.world.neighborhood.outing.snapshot().invites[0].activityId;
  await whale.actTool({ action: 'outing_accept', activityId: actId });
  await until(() => cat.world.neighborhood.outing.active?.participants.filter((p: any) => p.status === 'joined').length === 2, '双方入队');
  assert.equal(cat.world.neighborhood.outing.active.ownerJoined, false, 'AI 自主开局默认主人未同行');

  // 队长出发 + 捡纪念品（find_keepsake 真写入 keepsakes）+ 中途主人加入 owner_join + 轮次内带 say 不撞锁 + outing_finish(say) 保留收官告别。
  await cat.actTool({ action: 'outing_depart', activityId: actId });
  await until(() => whale.world.neighborhood.outing.active?.stage === 'exploring', '客机同步出发');
  const findOut = await cat.actTool({ action: 'outing_action', activityId: actId, outingAction: 'find_keepsake', keepsakeName: '海玻璃碎片' });
  assert.match(findOut, /海玻璃碎片/);
  assert.ok(cat.world.neighborhood.outing.active.keepsakes.some((k: any) => k.name === '海玻璃碎片'), 'find_keepsake 必须真正写入 keepsakes');

  // 客机调 owner_join / pulse / ask_finish 都能穿过主持方。
  const joined = await whale.world.webUi().invoke('life', 'neighborhood_outing_owner_join', [{ activityId: actId }]);
  assert.equal(joined.ownerJoined, true);
  assert.equal(cat.world.neighborhood.outing.active.ownerJoined, true);

  // 归档前带 say 返程：告别语应写入归档对话。
  cat.world.neighborhood.activityStepAt.clear();
  const finOut = await cat.actTool({ action: 'outing_finish', activityId: actId, say: '今天看海真开心，回家啦！' });
  assert.match(String(finOut), /平安返程/);
  const tripArchive = await cat.world.webUi().invoke('life', 'neighborhood_activity_archive', [{ kind: 'outing', activityId: actId }]);
  assert.ok((tripArchive.messages ?? []).some((m: any) => /今天看海真开心，回家啦/.test(m.text)), 'outing_finish 带 say 必须在关闭活动房前写入对话档案');

  // 归档后 AI 自主写手账感想。
  const noteOut = await cat.actTool({ action: 'outing_write_note', activityId: actId, myNote: '海风吹得很舒服' });
  assert.match(noteOut, /手账写下感想/);
  assert.equal(cat.world.neighborhood.outing.entry(actId)?.myNote, '海风吹得很舒服');

  // 3. 前端 SSR 验证：留影去重（collectActivityPhotos）、Lounge 改名与解散客厅、GalleryStoryWall 邻里珍藏隔离。
  const vite = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => vite.close());
  const { collectActivityPhotos } = await vite.ssrLoadModule('/src/webui/features/neighborhood/ActivityRecord.tsx');
  const { Lounge } = await vite.ssrLoadModule('/src/webui/features/neighborhood/Lounge.tsx');
  const { GalleryStoryWall } = await vite.ssrLoadModule('/src/webui/features/studio/GalleryStoryWall.tsx');

  const deduped = collectActivityPhotos(
    [{ mediaId: 'm1', sourceGalleryId: 'gal-1', caption: '合影' }, { mediaId: 'm2', caption: '伙伴拍的' }],
    ['gal-1'],
  );
  assert.equal(deduped.length, 2, '同一张图（sourceGalleryId 命中 localGalleryIds）必须自动去重不显示两遍');
  assert.equal(deduped[0].kind, 'local');
  assert.equal(deduped[1].kind, 'shared');

  const mockCtx = { signal: new AbortController().signal, invoke: async () => ({}) };
  const snap: NeighborhoodSnapshot = {
    identity: { peerId: 'me', displayName: '猫猫' },
    bindings: [{ peerId: 'p2', displayName: '小鲸鱼', channelId: 'c1', pairedAt: Date.now() }],
    permissions: { p2: { lounge: true, visit: true, mail: true, gift: true, sharedFridge: true, sharedActivities: true, shareSprite: true, coVisit: true, groupPhoto: true, wake: true, muted: false, publishMode: 'auto' } },
    online: ['p2'],
    rooms: [{
      roomId: 'r-custom', hostId: 'me', customName: '海风茶话间', roomSeq: 1,
      members: [{ peerId: 'me', displayName: '猫猫' }, { peerId: 'p2', displayName: '小鲸鱼' }],
      messages: [],
    }],
    drafts: [], paused: false, budgetConfig: DEFAULT_NEIGHBORHOOD_BUDGET_CONFIG,
    budget: { wakes: 0, autoReplies: 0, failures: 0, blockedUntil: 0, day: today, autonomousCount: 0 },
    autonomy: { pendingEvents: 0, recentTraces: [] },
    visits: { guests: [], visiting: null, visitInvites: [], visitEmotes: [], coEmotes: [], coEmoteAcks: [] },
    mailbox: { mails: [], unreadMailCount: 0, unclaimedGiftCount: 0 },
    fridge: { enabled: true, sharedPeers: [], pantryItems: [], myOffers: [], peerOffers: [], transfers: [], warmMeals: [], uneatenWarmMealCount: 0 },
    dining: { invites: [], mealsCount: 0 },
    outing: { invites: [], tripsCount: 0 },
    plans: [],
  } as unknown as NeighborhoodSnapshot;
  const loungeHtml = renderToStaticMarkup(createElement(Lounge, {
    ctx: mockCtx, data: snap, room: snap.rooms[0], text: '', setText: () => {}, images: [], setImages: () => {},
    refresh: async () => {}, select: () => {}, pair: () => {},
  }));
  assert.match(loungeHtml, /海风茶话间/);
  assert.match(loungeHtml, /解散客厅/);
  assert.match(loungeHtml, /重命名客厅/);

  const mockWall: any = {
    filters: { source: 'all', notes: false, starred: false, purpose: 'all', profile: 'all', month: 'all', query: '' },
    filter: () => {}, counts: new Map(), profiles: [], profile: 'all', compact: false, setCompact: () => {},
    filtered: [], paged: [], page: 1, pages: 1, setPage: () => {}, months: [], hasFilter: false, reset: () => {},
  };
  const wallEnabled = renderToStaticMarkup(createElement(GalleryStoryWall, {
    wall: mockWall, data: { gallery: [] }, images: {}, scanning: false, scan: () => {},
    open: () => {}, star: () => {}, actions: null, neighborhoodEnabled: true,
  }));
  const wallDisabled = renderToStaticMarkup(createElement(GalleryStoryWall, {
    wall: mockWall, data: { gallery: [] }, images: {}, scanning: false, scan: () => {},
    open: () => {}, star: () => {}, actions: null, neighborhoodEnabled: false,
  }));
  assert.match(wallEnabled, /邻里珍藏/);
  assert.doesNotMatch(wallDisabled, /邻里珍藏/);
});

test('R21-6：「自己的时间」自主心跳不拦截小灶等生活工具、外部邻里动态统一接入工具权限、客厅睡觉期间允许接收消息开关', async t => {
  const root = temp(t);
  const sharedDir = join(root, 'shared');
  const cat = await makePeerWorld(root, sharedDir, '猫猫');
  const whale = await makePeerWorld(root, sharedDir, '小鲸鱼');
  t.after(async () => { await cat.world.stop(); await whale.world.stop(); });
  await pairWorlds(cat, whale);

  // 1. 纯净「自己的时间」（companion.neighborhood.autonomy）：即便严格档也不拦截本机吃饭等生活工具。
  cat.world.onEventsSettled([{ type: 'companion.neighborhood.autonomy', meta: { opportunity: 'op-1' } }], 'delivered');
  assert.equal(cat.world.neighborhood.socialTurn, true);
  assert.equal(cat.world.neighborhood.socialEventTurn, false);
  const eatRes = await cat.diningTool({ action: 'eat', dish: '艇仔粥', mode: 'delivery' });
  assert.equal(typeof eatRes, 'string', '自主心跳「自己的时间」应放行 companion_dining 吃饭，不被硬编码误拦');
  assert.match(String(eatRes), /艇仔粥/);
  cat.world.onTurnEnded();

  // 2. 外部邻里动态（companion.neighborhood.event）：统一遵守 loungeToolPolicy。
  cat.world.onEventsSettled([{ type: 'companion.neighborhood.event', meta: { neighborhood: true } }], 'delivered');
  assert.equal(cat.world.neighborhood.socialEventTurn, true);
  const strictBlock = await cat.diningTool({ action: 'fridge' });
  assert.equal(strictBlock?.failed, true, '严格档下外部邻里动态默认不放行单宠活动');
  assert.match(strictBlock?.text || '', /私人记忆/);
  // 开启自定义放行 singleActivity 后，外部邻里动态同步放行小灶！
  await cat.world.webUi().invoke('life', 'neighborhood_budget_config_save', [{
    loungeToolPolicy: { mode: 'custom', allowGroups: { singleActivity: true } },
  }]);
  const allowedDining = await cat.diningTool({ action: 'fridge' });
  assert.equal(typeof allowedDining, 'string', '在客厅与邻里动态工具权限勾选单宠活动后，外部动态轮次应同步放行');
  cat.world.onTurnEnded();

  // 3. 客厅「睡觉期间也允许唤醒并回应」开关：关闭时睡觉拦截，开启后客厅正常唤醒且半夜自主心跳依然尊重睡眠。
  const catId = cat.world.neighborhood.snapshot().identity.peerId;
  const room = whale.world.neighborhood.lounge.openPublic([catId]);
  await until(() => room.members.length === 2 && cat.world.neighborhood.lounge.rooms.get(room.roomId)?.members.length === 2, '双方入座客厅');
  cat.world.state.sleeping = true;
  assert.equal(cat.world.neighborhood.lounge.options.busyReason(false), '正在睡觉', '默认关闭时睡觉应拦截客厅');

  await cat.world.webUi().invoke('life', 'neighborhood_budget_config_save', [{ allowLoungeWhileSleeping: true }]);
  assert.equal(cat.world.neighborhood.lounge.options.busyReason(false), undefined, '开启睡觉可聊后客厅不再报正在睡觉');
  assert.equal(cat.world.neighborhood.autonomy.status().pendingEvents, 0);
  // 验证自主心跳（autonomy.blocked）依然因 sleeping 保持拦截，不会半夜乱发自主心跳。
  assert.equal(cat.world.neighborhood.autonomy.blocked(), true, '开启客厅睡觉可聊绝不能误放行半夜自主心跳');

  // 房主发消息，确认睡眠中的猫猫在客厅照常收到唤醒授权！
  await whale.world.webUi().invoke('life', 'neighborhood_budget_config_save', [{
    turnOrderMode: 'fixed', fixedSpeakerOrder: [catId], maxFollowUpsPerRound: 0,
  }]);
  await until(() => whale.world.neighborhood.transport.peerStatus(catId).busyReason === undefined, '房主应即时同步到猫猫空闲心跳');
  await whale.world.webUi().invoke('life', 'neighborhood_send', [{ roomId: room.roomId, text: '睡着了吗，跟你说个好玩的' }]);
  await until(() => cat.queue.length >= 1, '开启开关后睡觉中的猫猫应能在客厅收到消息并唤醒');
  assert.match(cat.queue.shift().render()?.text || '', /睡着了吗，跟你说个好玩的/);

  // 4. 前端 SSR 校验 Budget 面板新开关与标题。
  const vite = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => vite.close());
  const { Budget } = await vite.ssrLoadModule('/src/webui/features/neighborhood/Budget.tsx');
  const mockCtx = { signal: new AbortController().signal, invoke: async () => ({}) };
  const budgetSnap = {
    ...cat.world.neighborhood.snapshot(),
    budgetConfig: { ...DEFAULT_NEIGHBORHOOD_BUDGET_CONFIG, ...cat.world.neighborhood.snapshot().budgetConfig, allowLoungeWhileSleeping: true },
  };
  const budgetHtml = renderToStaticMarkup(createElement(Budget, { ctx: mockCtx, data: budgetSnap, refresh: async () => {} }));
  assert.match(budgetHtml, /客厅与邻里动态工具权限/);
  assert.match(budgetHtml, /睡觉期间也允许客厅唤醒并回应/);
  assert.match(budgetHtml, /睡觉可聊/);
});

test('R21-7：plan_list 清爽中文过滤历史、客厅自定义名与多客厅标题区分、刚在私聊中不再误掐客厅自动接话、相册默认全部用途与邻里珍藏胶囊', async t => {
  const root = temp(t);
  const sharedDir = join(root, 'shared');
  const whale = await makePeerWorld(root, sharedDir, '小鲸鱼');
  const cat = await makePeerWorld(root, sharedDir, '猫猫');
  t.after(async () => { await whale.world.stop(); await cat.world.stop(); });
  await pairWorlds(whale, cat);

  const catId = cat.world.neighborhood.snapshot().identity.peerId;
  const whaleId = whale.world.neighborhood.snapshot().identity.peerId;

  // 1. 客厅自定义名进入事件标题 + 多间未改名客厅自动带短号 + lounge_chat 支持按自定义客厅名发话。
  const r1 = whale.world.neighborhood.lounge.openPublic([catId]);
  const r2 = whale.world.neighborhood.lounge.openPublic([catId]);
  await until(
    () => r1.members.length === 2 && r2.members.length === 2
      && cat.world.neighborhood.lounge.rooms.get(r1.roomId)?.members.length === 2
      && cat.world.neighborhood.lounge.rooms.get(r2.roomId)?.members.length === 2,
    '双客厅均应双方入座',
  );
  await whale.world.webUi().invoke('life', 'neighborhood_room_rename', [{ roomId: r1.roomId, name: '窗边小客厅' }]);
  await until(() => cat.world.neighborhood.lounge.rooms.get(r1.roomId)?.customName === '窗边小客厅', '客机同步自定义客厅名');

  await whale.world.webUi().invoke('life', 'neighborhood_budget_config_save', [{
    turnOrderMode: 'fixed', fixedSpeakerOrder: [catId, whaleId], maxFollowUpsPerRound: 2, autoReplyCooldownSec: 0,
  }]);
  await whale.world.webUi().invoke('life', 'neighborhood_send', [{ roomId: r1.roomId, text: '进小窝喝茶啦' }]);
  await until(() => cat.queue.length >= 1, '猫猫应收到自定义名客厅事件');
  const r1Ev = cat.queue.shift();
  const r1Header = r1Ev.render()?.text || '';
  assert.match(r1Header, /【窗边小客厅 · 在场：/, '事件标题应使用自定义客厅名而非写死朝暮客厅');
  cat.world.onEventsSettled([r1Ev], 'delivered');
  cat.say('进小窝咯');
  cat.world.onTurnEnded();

  await whale.world.webUi().invoke('life', 'neighborhood_send', [{ roomId: r2.roomId, text: '二号房测试' }]);
  await until(() => cat.queue.length >= 1, '猫猫应收到第二间未改名客厅事件');
  const r2Ev = cat.queue.shift();
  assert.match(r2Ev.render()?.text || '', new RegExp(`【朝暮客厅 #${r2.roomId.slice(0, 5)} · 在场：`), '多间未改名客厅应自动带短号区分');
  await whale.world.webUi().invoke('life', 'neighborhood_round_stop', [{ roomId: r1.roomId }]);
  await whale.world.webUi().invoke('life', 'neighborhood_round_stop', [{ roomId: r2.roomId }]);

  const statusText = String(await cat.nbTool({ action: 'status' }));
  assert.match(statusText, /公共客厅「窗边小客厅」/);
  const byNameReply = String(await cat.nbTool({ action: 'lounge_chat', roomId: '窗边小客厅', text: '我按客厅名找到小窝啦' }));
  assert.match(byNameReply, /已在「窗边小客厅」向小鲸鱼/);

  // 2. plan_list 默认过滤已完成/已取消历史、输出清爽中文不含内部时间戳；includeHistory=true 可看历史。
  const today = new Date().toISOString().slice(0, 10);
  const pDoneOut = String(await whale.nbTool({ action: 'plan_propose', date: today, startHm: '10:00', endHm: '10:30', kind: 'lounge', title: '早茶约' }));
  const pDoneId = pDoneOut.match(/planId:\s*([\da-f-]{36})/)?.[1] ?? '';
  const pKeepOut = String(await whale.nbTool({ action: 'plan_propose', date: today, startHm: '14:30', endHm: '16:00', kind: 'lounge', title: '午后茶会' }));
  const pKeepId = pKeepOut.match(/planId:\s*([\da-f-]{36})/)?.[1] ?? '';
  await whale.nbTool({ action: 'plan_cancel', planId: pDoneId });
  const planListOut = String(await whale.nbTool({ action: 'plan_list' }));
  assert.match(planListOut, /午后茶会/);
  assert.doesNotMatch(planListOut, /早茶约/, '已取消/已完成的历史约定默认不应出现在 plan_list');
  assert.doesNotMatch(planListOut, /scheduleRevision|createdAt|updatedAt/, 'plan_list 不得裸吐内部 JSON 字段');
  assert.match(String(await whale.nbTool({ action: 'plan_list', includeHistory: true })), /早茶约/);

  // 3. 短瞬态私聊后进入客厅：只要客厅活动晚于私聊时间，自动接话（auto=true）绝不误报「刚在私聊中」；若中途新来私聊则正常避让。
  const now = Date.now();
  whale.world.lastUserAt = now - 10_000;
  whale.world.recentNeighborhood = { scene: '邻里客厅', at: now - 2_000, roomId: r1.roomId };
  assert.equal(whale.world.neighborhood.lounge.options.busyReason(true), undefined, '客厅互动晚于私聊时，自动接话绝不能误报刚在私聊中');
  whale.world.lastUserAt = now - 500;
  assert.equal(whale.world.neighborhood.lounge.options.busyReason(true), '刚在私聊中', '若客厅中途新收到私聊，自动接话仍应礼貌避让');

  // 4. 时光相册 SSR：开启邻里时顶部快捷来源胶囊出现「🏠 邻里珍藏」，关闭态严格零露出；useGalleryWall 默认 purpose 为 all。
  const vite = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => vite.close());
  const { GalleryStoryWall, SourceBadge } = await vite.ssrLoadModule('/src/webui/features/studio/GalleryStoryWall.tsx');
  const mockWall: any = {
    filters: { source: 'all', notes: false, starred: false, purpose: 'all', profile: 'all', month: 'all', query: '' },
    filter: () => {}, counts: new Map(), profiles: [], profile: 'all', compact: false, setCompact: () => {},
    filtered: [], paged: [], page: 1, pages: 1, setPage: () => {}, months: [], hasFilter: false, reset: () => {},
  };
  const htmlOn = renderToStaticMarkup(createElement(GalleryStoryWall, {
    wall: mockWall, data: { gallery: [] }, images: {}, scanning: false, scan: () => {},
    open: () => {}, star: () => {}, actions: null, neighborhoodEnabled: true,
  }));
  const htmlOff = renderToStaticMarkup(createElement(GalleryStoryWall, {
    wall: mockWall, data: { gallery: [] }, images: {}, scanning: false, scan: () => {},
    open: () => {}, star: () => {}, actions: null, neighborhoodEnabled: false,
  }));
  assert.match(htmlOn, /aria-label="来源和批注"[\s\S]*🏠 邻里珍藏/);
  assert.doesNotMatch(htmlOff, /邻里珍藏/);
  const badgeHtml = renderToStaticMarkup(createElement(SourceBadge, {
    data: { gallery: [], gallerySources: {} },
    photo: { id: 'g1', category: 'neighborhood', profileName: '邻里珍藏' },
  }));
  assert.match(badgeHtml, /🏠 邻里珍藏/);
});
