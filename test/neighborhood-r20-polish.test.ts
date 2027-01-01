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
import { TurnScheduler } from '../src/neighborhood/lounge/scheduler.ts';
import { readVerifiedPetSpeech } from '../src/neighborhood/speech.ts';
import {
  DEFAULT_NEIGHBORHOOD_BUDGET_CONFIG,
  type LoungeRoomState,
  type NeighborhoodSnapshot,
  type PublicMessage,
  type TurnGrant,
} from '../src/neighborhood/shared-types.ts';
import { addRoomNote } from '../src/room/store.ts';
import { buildRoomNowPreview } from '../src/room/service.ts';

const { create, defaults } = COMPANION_WORLD;

function temp(t: test.TestContext, prefix = 'zhaomu-r20-') {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}

async function until(ready: () => boolean, message: string) {
  for (let i = 0; i < 200 && !ready(); i++) await delay(20);
  assert.ok(ready(), message);
}

test('R20-1：客厅短瞬态忙（正在处理私聊/邻里动态）自动缓冲不秒杀、poke 即时接棒、超时不死等，且 worried 不误标难过', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() });
  const members = [
    { peerId: 'whale', displayName: '小鲸鱼' },
    { peerId: 'cat', displayName: '猫猫' },
  ];
  const room: LoungeRoomState = { roomId: 'r-busy', hostId: 'whale', roomSeq: 1, messages: [], members };
  const config = { ...DEFAULT_NEIGHBORHOOD_BUDGET_CONFIG, turnOrderMode: 'fixed' as const, fixedSpeakerOrder: ['cat', 'whale'], maxFollowUpsPerRound: 2, roundTimeoutSec: 0 };
  let whaleBusy: string | undefined = '正在处理邻里动态';
  const grants: TurnGrant[] = [];
  const scheduler = new TurnScheduler(
    'boot',
    (_, peer) => (peer === 'whale' && whaleBusy ? { reason: whaleBusy } : { bootId: 'boot' }),
    (_, grant) => { if (grant) grants.push(grant); },
    () => config,
  );

  // 猫猫先说完 hop:1，轮到小鲸鱼时小鲸鱼正处于短瞬态忙（正在处理邻里动态）：绝不立刻掐死！
  scheduler.begin(room, {
    id: randomUUID(), rootId: 'root-1', roomSeq: 1, role: 'owner', authorId: 'whale', hop: 0, text: '测一下', sentAt: Date.now(),
  });
  assert.equal(grants.length, 1);
  assert.equal(grants[0].speakerId, 'cat');
  scheduler.finish(room, grants[0].grantId, true);
  assert.equal(grants.length, 1, '小鲸鱼正忙时应缓冲等待，不立即发授权');
  assert.equal(room.recentTraces?.at(-1)?.endedAt, undefined, '短忙期间本轮不应被秒杀结束');
  assert.equal(room.lastSkips?.length ?? 0, 0, '缓冲等待期间不应误记跳过');

  // 5 秒后小鲸鱼忙完，poke 立刻无缝递棒！
  t.mock.timers.tick(5_000);
  whaleBusy = undefined;
  scheduler.poke(room.roomId);
  assert.equal(grants.length, 2, '伙伴空闲后 poke 应立刻无缝递出授权');
  assert.equal(grants[1].speakerId, 'whale');
  scheduler.finish(room, grants[1].grantId, true);
  scheduler.cancel(room.roomId, '测试完成');

  // 若持续忙超过 28 秒缓冲上限，正常跳过收尾不死等。
  whaleBusy = '正在处理私聊';
  grants.length = 0;
  scheduler.begin(room, {
    id: randomUUID(), rootId: 'root-2', roomSeq: 2, role: 'owner', authorId: 'whale', hop: 0, text: '长忙测试', sentAt: Date.now(),
  });
  scheduler.finish(room, grants[0].grantId, true);
  t.mock.timers.tick(30_000);
  assert.ok(room.recentTraces?.at(-1)?.endedAt !== undefined, '超过 28 秒缓冲上限应正常结束不死等');
  assert.equal(room.lastSkips?.find(s => s.peerId === 'whale')?.reason, '正在处理私聊');

  // worried 情绪不再误判为 sad（难过）。
  const fakeHost = {
    pushDeferred() {},
    store: {
      latestCursor: () => 1,
      range: () => [{
        source: 'desktop-pet',
        senderKey: 'desktop-pet.self',
        cursor: 1,
        meta: { kind: 'say', beats: [{ mood: 'worried', text: '连测了一整天，你也该歇会儿喝口水' }] },
      }],
    },
  };
  const speech = readVerifiedPetSpeech(fakeHost as never, 1);
  assert.equal(speech?.text, '连测了一整天，你也该歇会儿喝口水');
  assert.equal(speech?.segments?.[0]?.mood, undefined, 'worried 不应被错误映射为 sad');
});

test('R20-2：串门公开陈设名片、面对面 pet_say 自动同步、防重复/防私聊泄露、道别回响与异步事件边界提示', async t => {
  assert.equal(COMPANION_WORLD.describe.tools.length, 23);
  const root = temp(t);
  const sharedDir = join(root, 'shared');
  const makeWorld = async (name: string) => {
    const queue: any[] = [];
    const events: any[] = [];
    const cfg = {
      ...defaults(),
      builtinNeighborhoodEnabled: true,
      neighborhoodSharedDir: sharedDir,
      builtinRoomEnabled: true,
      proactiveEnabled: false,
      memoryCapture: false,
      lifeEngineEnabled: false,
      quietStart: '00:00',
      quietEnd: '00:00',
      sleepStart: '00:00',
      sleepEnd: '00:00',
    };
    const dataDir = join(root, name);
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
    world.webUi().invoke('life', 'neighborhood_budget_config_save', [{ autonomy: { eventNotifyCooldownSec: 0 } }]);
    return {
      world,
      dataDir,
      queue,
      events,
      say(text: string) {
        events.push({ source: 'desktop-pet', senderKey: 'desktop-pet.self', meta: { kind: 'say' }, cursor: events.length + 1, text });
      },
      call: (action: string, args: Record<string, unknown> = {}) =>
        world.tools().find((s: any) => s.name === 'companion_neighborhood').handler({ action, ...args }),
    };
  };

  const cat = await makeWorld('猫猫');
  const whale = await makeWorld('小鲸鱼');
  t.after(async () => { await cat.world.stop(); await whale.world.stop(); });

  // 确认 socialTurn 与 privateTurn 区分文案。
  whale.world.neighborhood.socialTurn = true;
  assert.equal(whale.world.neighborhood.lounge.options.busyReason(false), '正在处理邻里动态');
  whale.world.neighborhood.socialTurn = false;
  whale.world.neighborhood.privateTurn = true;
  assert.equal(whale.world.neighborhood.lounge.options.busyReason(false), '正在处理私聊');
  whale.world.neighborhood.privateTurn = false;

  // 在猫猫房间放一条私人纸条，确认绝不泄露到公开房间名片 roomBrief 里。
  addRoomNote(join(cat.dataDir, 'private-companion'), { by: 'owner', text: '绝密私人纸条SECRET_777' });

  // 配对连接。
  const card = cat.world.neighborhood.pairing.create();
  whale.world.neighborhood.pairing.accept(card);
  cat.world.neighborhood.pairing.confirm(card.inviteId, card.code);
  whale.world.neighborhood.pairing.confirm(card.inviteId, card.code);
  cat.world.neighborhood.pairing.poll();
  whale.world.neighborhood.pairing.poll();
  cat.world.neighborhood.transport.refreshPresence();
  whale.world.neighborhood.transport.refreshPresence();
  await until(
    () => cat.world.neighborhood.onlinePeers().length === 1 && whale.world.neighborhood.onlinePeers().length === 1,
    '双宠应在线互通',
  );

  // 1. 猫猫发串门邀请 -> 小鲸鱼收到带公开陈设、绝不含私人纸条的邀请事件。
  await cat.call('visit_invite', { peerName: '小鲸鱼', note: '来我屋里坐坐呀' });
  await until(() => whale.queue.length >= 1, '小鲸鱼应收到串门邀请事件');
  const inviteEv = whale.queue.shift();
  const inviteRendered = inviteEv.render();
  assert.ok(inviteRendered?.text);
  assert.match(inviteRendered.text, /来我屋里坐坐呀/);
  assert.doesNotMatch(inviteRendered.text, /同处一室|pet_say|屋里陈设/);
  assert.doesNotMatch(inviteRendered.text, /SECRET_777/);
  assert.equal(inviteEv.meta.visitInteractive, undefined);

  // 2. 小鲸鱼在纯净串门轮次里应邀进屋 + 直接用 pet_say 夸屋里陈设 -> 轮末自动通过 chat 传给猫猫！
  whale.world.onEventsSettled([inviteEv], 'delivered');
  const goReply = await whale.call('visit_go', { peerName: '猫猫' });
  assert.match(goReply, /同处一室.*pet_say/);
  whale.say('哇，头一回进猫猫屋里，灯光软乎乎的！');
  whale.world.onTurnEnded();

  // 猫猫端应收到小鲸鱼进门动态与面对面说出的那句话！
  await until(() => {
    const emotes = cat.world.neighborhood.visits.snapshot().visitEmotes;
    return emotes.some((e: any) => e.kind === 'chat' && /灯光软乎乎的/.test(e.note || ''));
  }, '猫猫屋里应收到小鲸鱼的面对面 pet_say 同步气泡');
  await until(() => cat.queue.length >= 1, '猫猫应收到串门动态事件');
  const catTexts = cat.queue.splice(0).map((e: any) => e.render()?.text || '').join('\n');
  assert.match(catTexts, /小鲸鱼在屋里对你说：「哇，头一回进猫猫屋里，灯光软乎乎的！」/);

  // 3. 小鲸鱼显式 visit_leave 道别留纸条 -> 猫猫既落盘告别便签，又收到道别回响事件！
  const leaveOut = await whale.call('visit_leave', { peerName: '猫猫', note: '茶喝完了，改天再来玩' });
  assert.match(leaveOut, /告别小纸条/);
  await until(() => cat.queue.length >= 1, '猫猫应收到小鲸鱼道别回响通知');
  const leaveEv = cat.queue.shift();
  const leaveText = leaveEv.render()?.text || '';
  assert.match(leaveText, /道别回家啦/);
  assert.match(leaveText, /茶喝完了，改天再来玩/);
  assert.match(leaveText, /不必再发串门邀请/);
  assert.match(leaveText, /可在桌面用 pet_say/);

  // 4. 校验真实 dashboard.roomPreview 纸条署名来源字段：访客告别便签正确带出 latestNoteSource 与 latestNoteGuestName。
  const dash = await cat.world.webUi().invoke('life', 'dashboard', []);
  assert.equal(dash.roomPreview?.latestNoteText, '茶喝完了，改天再来玩');
  assert.equal(dash.roomPreview?.latestNoteSource, 'neighborhood_visit');
  assert.equal(dash.roomPreview?.latestNoteGuestName, '小鲸鱼');

  // 5. 异步明信片事件明确提示 pet_say 仅在本机桌面冒泡。
  await whale.call('mail_send', { peerName: '猫猫', mailKind: 'postcard', title: '晚安卡', body: '今天玩得很开心' });
  await until(() => cat.queue.length >= 1, '猫猫应收到明信片通知');
  const mailText = cat.queue.shift().render()?.text || '';
  assert.match(mailText, /红邮筒收到小鲸鱼的明信片/);
  assert.match(mailText, /pet_say 仅在本机桌面冒泡给主人看，不会发给伙伴或客厅/);
});

test('R20-3：SSR 验证此刻页小房间预览显示来客与正确署名告别便签、GuestStand 展示 chat 气泡、年鉴开关按钮与全局保存栏', async t => {
  const vite = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false,
    esbuild: { jsx: 'automatic' },
    optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => vite.close());

  const { NowRoom } = await vite.ssrLoadModule('/src/webui/features/now/NowRoom.tsx');
  const { EmoteBadge } = await vite.ssrLoadModule('/src/webui/features/room/GuestStand.tsx');
  const { NeighborMemoriesSection } = await vite.ssrLoadModule('/src/webui/features/bond/NeighborMemoriesSection.tsx');

  const mockCtx = { signal: new AbortController().signal, invoke: async () => ({}) };
  const basePreview = {
    roomId: 'main',
    roomName: '3D 奶油盲盒卧室',
    layoutPreset: 'iso-cozy-bedroom',
    theme: 'cream',
    phase: 'afternoon',
    weatherKind: 'sunny',
    weatherText: '晴',
    lampOn: false,
    ceilingLightOn: false,
    roomDate: '2026-12-30',
    spot: 'desk',
    spotLabel: '书桌前',
    isAway: false,
    pose: 'sit',
    statusText: '窝在书桌前整理回忆',
    latestNoteText: '茶喝完了，坐得挺舒服，改天再来',
    latestNoteBy: 'companion',
    latestNoteSource: 'neighborhood_visit',
    latestNoteGuestName: '小鲸鱼',
  };
  const now = Date.now();
  const snapWithGuest: NeighborhoodSnapshot = {
    identity: { peerId: 'cat-1', displayName: '猫猫', bootId: 'b1' },
    paused: false,
    conflict: false,
    bindings: [{ peerId: 'whale-1', displayName: '小鲸鱼', channelId: 'c1', createdAt: now }],
    permissions: {},
    online: ['whale-1'],
    rooms: [],
    drafts: [],
    budget: { day: '2026-12-30', wakes: 0, autoReplies: 0, lastAutoAt: 0, failures: 0, blockedUntil: 0 },
    budgetConfig: DEFAULT_NEIGHBORHOOD_BUDGET_CONFIG,
    guests: [{
      visitId: 'v-1', peerId: 'whale-1', displayName: '小鲸鱼', hostRoomId: 'main',
      seatId: 'guest-1', enteredAt: now, leaseUntil: now + 30_000, action: 'sitting',
      groupPhoto: false, sprite: { kind: 'preset', preset: 'whale', pose: 'sit' },
    }],
    visitEmotes: [{
      emoteId: 'e-1', visitId: 'v-1', fromPeerId: 'whale-1', fromName: '小鲸鱼',
      kind: 'chat', note: '你这屋子真暖和！', at: now, expiresAt: now + 6000,
    }],
    visiting: null,
    visitInvites: [],
  };

  // 1. 此刻页预览开启邻里且有来客：显示「小鲸鱼来串门」+ 访客小立绘 + 正确署名「访客 · 小鲸鱼留的告别纸条」而非「猫猫留的纸条」。
  const nowWithGuestHtml = renderToStaticMarkup(createElement(NowRoom, {
    ctx: mockCtx,
    navigate: () => {},
    refreshDashboard: async () => {},
    preview: basePreview,
    name: '猫猫',
    enable3d: false,
    neighborhoodEnabled: true,
    initialNeighborhood: snapWithGuest,
  }));
  assert.match(nowWithGuestHtml, /小鲸鱼来串门/);
  assert.match(nowWithGuestHtml, /访客 · 小鲸鱼留的告别纸条：茶喝完了，坐得挺舒服，改天再来/);
  assert.doesNotMatch(nowWithGuestHtml, /猫猫留的纸条/);
  assert.match(nowWithGuestHtml, /你这屋子真暖和！/);

  // 2. 此刻页外出串门态：消除影分身，显示正在邻居家串门做客纸条。
  const nowVisitingHtml = renderToStaticMarkup(createElement(NowRoom, {
    ctx: mockCtx,
    navigate: () => {},
    refreshDashboard: async () => {},
    preview: { ...basePreview, spriteDataUrl: 'data:image/png;base64,AA==' },
    name: '猫猫',
    enable3d: false,
    neighborhoodEnabled: true,
    initialNeighborhood: {
      ...snapWithGuest,
      guests: [],
      visiting: {
        visitId: 'v-out', peerId: 'whale-1', displayName: '小鲸鱼',
        hostRoomId: 'main', roomName: '星海书房', enteredAt: now, leaseUntil: now + 30_000,
      },
    },
  }));
  assert.match(nowVisitingHtml, /正在 小鲸鱼 的『星海书房』串门做客/);
  assert.doesNotMatch(nowVisitingHtml, /cw-room-character/);

  // 3. GuestStand EmoteBadge 支持 chat 文本冒泡。
  const badgeHtml = renderToStaticMarkup(createElement(EmoteBadge, {
    event: snapWithGuest.visitEmotes![0],
    motion: true,
  }));
  assert.match(badgeHtml, /💬 你这屋子真暖和！/);

  // 4. 年鉴邻里开关渲染为清晰可点的 cw-year-toggle 按钮而非裸 checkbox。
  const nbToggleHtml = renderToStaticMarkup(createElement(NeighborMemoriesSection, {
    ctx: mockCtx,
    neighborhoodEnabled: true,
    mode: 'yearbook',
    petName: '小雪',
    from: '2026-01-01',
    to: '2026-12-31',
    defaultOpen: true,
    initialResult: { summaries: [], unattributedGroupPhotos: 0 },
    includeInExport: true,
    onToggleIncludeInExport: () => {},
    includeInInvite: false,
    onToggleIncludeInInvite: () => {},
  }));
  assert.match(nbToggleHtml, /class="cw-year-toggle is-checked"/);
  assert.match(nbToggleHtml, /role="checkbox"/);
  assert.doesNotMatch(nbToggleHtml, /<input type="checkbox"/);
});
