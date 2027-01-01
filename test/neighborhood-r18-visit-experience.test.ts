import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { create, defaults } from '../src/index.ts';
import { COMPANION_WORLD } from '../src/definition.ts';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { neighborhoodTool } from '../src/neighborhood/tools.ts';
import { readRoomState } from '../src/room/store.ts';
import type { RoomSnapshot } from '../src/room/types.ts';
import type { NeighborhoodSnapshot } from '../src/neighborhood/shared-types.ts';

async function waitUntil(cond: () => boolean, ms = 4000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (cond()) return;
    await new Promise(r => setTimeout(r, 25));
  }
  assert.ok(cond(), '等待条件超时');
}

function makeHost() {
  return {
    log: { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} },
    store: { latestCursor: () => 0, range: () => [] },
    pushEvent: async () => ({ delivered: true }),
    pushDeferred: () => {},
  };
}

function rpc<T = unknown>(world: ReturnType<typeof create>, method: string, args: unknown[] = []): Promise<T> {
  return Promise.resolve(world.webUi().invoke!('life', method, args)) as Promise<T>;
}

test('R18-1：串门消除影分身（本家小房间自动离房+串门纸条）、访客告别便签落盘房主房间及单宠关闭态彻底隔离', async t => {
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-r18-room-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const sharedDir = join(root, 'shared');
  const dirA = join(root, 'whale');
  const dirB = join(root, 'cat');
  mkdirSync(dirA, { recursive: true });
  mkdirSync(dirB, { recursive: true });

  const wA = create({
    id: 'companion', dataDir: dirA, timezone: 'Asia/Shanghai',
    cfg: { ...defaults, displayName: '小鲸鱼', builtinRoomEnabled: true, builtinNeighborhoodEnabled: true, neighborhoodSharedDir: sharedDir },
    persist: () => {},
  });
  const wB = create({
    id: 'companion', dataDir: dirB, timezone: 'Asia/Shanghai',
    cfg: { ...defaults, displayName: '猫猫', builtinRoomEnabled: true, builtinNeighborhoodEnabled: true, neighborhoodSharedDir: sharedDir },
    persist: () => {},
  });
  t.after(async () => {
    await wA.stop?.();
    await wB.stop?.();
  });
  await wA.start?.(makeHost() as never);
  await wB.start?.(makeHost() as never);

  const rtA = (wA as unknown as { neighborhood: NeighborhoodRuntime }).neighborhood;
  const rtB = (wB as unknown as { neighborhood: NeighborhoodRuntime }).neighborhood;
  const card = rtA.pairing.create();
  rtB.pairing.accept(card);
  rtA.pairing.confirm(card.inviteId, card.code);
  rtB.pairing.confirm(card.inviteId, card.code);
  rtA.pairing.poll();
  rtA.transport.scan();
  rtB.transport.scan();
  await waitUntil(() => rtA.onlinePeers().length === 1 && rtB.onlinePeers().length === 1);

  const idA = rtA.snapshot().identity.peerId;
  const idB = rtB.snapshot().identity.peerId;

  // 1. 串门前猫猫正常在自己小房间内。
  const beforeSnap = await rpc<RoomSnapshot>(wB, 'room_snapshot');
  assert.equal(beforeSnap.presence.isAway, false);
  assert.equal(beforeSnap.presence.visiting, undefined);

  // 2. 小鲸鱼邀猫猫来串门并入座后，猫猫本家小房间自动切离房（无影分身）并展示串门纸条！
  rtA.invoke('neighborhood_visit_invite', { peerId: idB });
  await waitUntil(() => rtB.visits.snapshot().visitInvites.length === 1);
  const visitId = rtB.visits.snapshot().visitInvites[0].visitId;
  rtB.invoke('neighborhood_visit_accept', { visitId });
  await waitUntil(() => rtA.visits.snapshot().guests.length === 1 && Boolean(rtB.visits.snapshot().visiting));

  const awaySnap = await rpc<RoomSnapshot>(wB, 'room_snapshot');
  assert.equal(awaySnap.presence.isAway, true);
  assert.equal(awaySnap.presence.visiting?.visitId, visitId);
  assert.equal(awaySnap.presence.visiting?.peerId, idA);
  assert.match(awaySnap.presence.awayNote ?? '', /小鲸鱼/);

  const dashB = await rpc<{ roomPreview?: { isAway?: boolean; visiting?: { visitId: string } } }>(wB, 'dashboard');
  assert.equal(dashB.roomPreview?.isAway, true);
  assert.equal(dashB.roomPreview?.visiting?.visitId, visitId);

  // 工具侧 companion_room(action="look") 同步识别串门离房（不影分身）。
  const roomToolB = wB.tools().find(tool => tool.name === 'companion_room');
  assert.ok(roomToolB);
  const lookWhileVisiting = String(await roomToolB.handler({ action: 'look' }, {} as never));
  assert.match(lookWhileVisiting, /小鲸鱼.*串门中/);

  // 3. 猫猫带告别附言离场：猫猫立刻回到自己小房间，小鲸鱼小房间便签板自动收到「访客告别便签」！
  await rpc(wB, 'neighborhood_visit_leave', [{ visitId, note: '窗边太阳真舒服，茶也好喝，下次再约～' }]);
  await waitUntil(() => rtA.visits.snapshot().guests.length === 0 && !rtB.visits.snapshot().visiting);

  const backSnap = await rpc<RoomSnapshot>(wB, 'room_snapshot');
  assert.equal(backSnap.presence.isAway, false);
  assert.equal(backSnap.presence.visiting, undefined);

  const hostSnapOn = await rpc<RoomSnapshot>(wA, 'room_snapshot');
  const guestNote = hostSnapOn.state.notes.find(n => n.source === 'neighborhood_visit');
  assert.ok(guestNote);
  assert.equal(guestNote.guestPeerId, idB);
  assert.equal(guestNote.guestName, '猫猫');
  assert.equal(guestNote.text, '窗边太阳真舒服，茶也好喝，下次再约～');

  // 开启态下房主调 companion_room(action="look") 应正确标出「访客(猫猫)」而非误称「你」。
  const roomToolAOn = wA.tools().find(tool => tool.name === 'companion_room');
  assert.ok(roomToolAOn);
  const lookHostOn = String(await roomToolAOn.handler({ action: 'look' }, {} as never));
  assert.match(lookHostOn, /访客\(猫猫\)：「窗边太阳真舒服/);

  // 4. 小鲸鱼关闭邻里重启：视图层与 companion_room(look) 彻底隐藏访客告别便签，且写操作绝不删盘！
  await wA.stop?.();
  const wAOff = create({
    id: 'companion', dataDir: dirA, timezone: 'Asia/Shanghai',
    cfg: { ...defaults, displayName: '小鲸鱼', builtinRoomEnabled: true, builtinNeighborhoodEnabled: false, neighborhoodSharedDir: sharedDir },
    persist: () => {},
  });
  t.after(async () => { await wAOff.stop?.(); });
  await wAOff.start?.(makeHost() as never);

  const hostSnapOff = await rpc<RoomSnapshot>(wAOff, 'room_snapshot');
  assert.equal(hostSnapOff.state.notes.some(n => n.source === 'neighborhood_visit'), false);
  assert.equal(hostSnapOff.stats.unreadCompanionNotesCount, 0);
  const roomToolAOff = wAOff.tools().find(tool => tool.name === 'companion_room');
  assert.ok(roomToolAOff);
  const lookHostOff = String(await roomToolAOff.handler({ action: 'look' }, {} as never));
  assert.doesNotMatch(lookHostOff, /窗边太阳真舒服/);

  // 关闭态下执行招呼小人与保存房间状态，磁盘 room.json 中的访客告别便签必须完好无损！
  await rpc(wAOff, 'room_character_interact', [{ roomId: hostSnapOff.viewingRoomId, action: 'beckon' }]);
  await rpc(wAOff, 'room_save_state', [hostSnapOff.state, hostSnapOff.viewingRoomId]);
  assert.equal(readRoomState(join(dirA, 'private-companion')).notes.some(n => n.source === 'neighborhood_visit'), true);
});

test('R18-2：串门可配置时长、到点温和二段提醒（不重复刷屏）、续杯同步延长双方及超时缓冲自动回家', async t => {
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-r18-dur-'));
  const noticesA: string[] = [];
  const noticesB: string[] = [];
  const farewellNotesA: Array<{ peer: string; note: string; displayName: string }> = [];
  let bSleeping = false;
  let bQuiet = false;

  const makeRt = (name: string, folder: string, bucket: string[], isHost: boolean) => {
    const privateDir = join(root, folder);
    mkdirSync(privateDir, { recursive: true });
    const rt = new NeighborhoodRuntime({
      privateDir,
      sharedDir: join(root, 'shared'),
      displayName: name,
      timezone: () => 'Asia/Shanghai',
      busy: () => false,
      quiet: () => !isHost && bQuiet,
      sleeping: () => !isHost && bSleeping,
      visitProvider: {
        room: (id = 'main') => id === 'main' ? { id: 'main', name: '奶油主卧' } : undefined,
        card: () => ({ displayName: name, preset: isHost ? 'whale' : 'cat' }),
        onGuestFarewellNote: (peer, info) => {
          if (isHost) farewellNotesA.push({ peer, note: info.note, displayName: info.displayName });
        },
      },
      error: () => {},
      host: {
        store: { latestCursor: () => 0, range: () => [] },
        pushDeferred: ev => {
          const rendered = (ev as { render?: () => { text?: string } | null }).render?.();
          if (rendered?.text) bucket.push(rendered.text);
        },
      },
    });
    rt.invoke('neighborhood_budget_config_save', {
      autonomy: {
        eventNotifyEnabled: true,
        eventNotifyCooldownSec: 15,
        autonomousEnabled: false,
        visitDurationMin: 15,
      },
    });
    return rt;
  };

  const a = makeRt('小鲸鱼', 'whale', noticesA, true);
  const b = makeRt('猫猫', 'cat', noticesB, false);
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

  const bId = b.snapshot().identity.peerId;
  const inv = a.visits.invite(bId);
  await waitUntil(() => b.visits.snapshot().visitInvites.length === 1);
  b.visits.accept(inv.visitId);
  await waitUntil(() => a.visits.snapshot().guests.length === 1 && Boolean(b.visits.snapshot().visiting));

  // 1. 入座即初始化 15 分钟截止时间。
  const g0 = a.visits.snapshot().guests[0];
  const v0 = b.visits.snapshot().visiting!;
  assert.ok(g0.untilAt && g0.untilAt - g0.enteredAt === 15 * 60_000);
  assert.ok(v0.untilAt && v0.untilAt - v0.enteredAt >= 15 * 60_000);

  // 2. 到达 15 分钟节点：先温和提醒一次、不粗暴踢人，连续 tick 不重复刷提醒。
  const dueAt = v0.untilAt + 1_000;
  // 保持 leaseUntil 未过期以模拟持续在线场景。
  (a.visits as unknown as { guests: Map<string, { leaseUntil: number }> }).guests.get(inv.visitId)!.leaseUntil = dueAt + 120_000;
  (b.visits as unknown as { visiting: { leaseUntil: number } }).visiting.leaseUntil = dueAt + 120_000;
  a.visits.tick(dueAt);
  b.visits.tick(dueAt);
  a.autonomy.flush(dueAt + 20_000);
  b.autonomy.flush(dueAt + 20_000);
  assert.equal(a.visits.snapshot().guests.length, 1);
  assert.equal(b.visits.snapshot().visiting?.remindedAt, undefined);
  assert.match(noticesA.join('\n'), /送客|续杯/);
  assert.doesNotMatch(noticesB.join('\n'), /告辞回家|visit_leave/);
  const remindCountBefore = noticesB.length;
  b.visits.tick(dueAt + 5_000);
  b.autonomy.flush(dueAt + 25_000);
  assert.equal(noticesB.length, remindCountBefore);

  // 3. 房主点续杯 +30 分钟：双方 untilAt 同步延长，remindedAt 清零。
  const ext = await a.invoke('neighborhood_visit_extend', { visitId: inv.visitId, addMinutes: 30 }) as { ok: true; untilAt: number };
  assert.equal(ext.ok, true);
  await waitUntil(() => (b.visits.snapshot().visiting?.untilAt ?? 0) >= ext.untilAt);
  assert.equal(b.visits.snapshot().visiting?.remindedAt, undefined);
  assert.equal(b.visits.snapshot().visiting?.extendedCount, 1);

  // 4. 续杯期再次到期 + 超过 10 分钟缓冲无人继续续杯：客宠自动礼貌回家并留告别纸条！
  const nextDue = ext.untilAt + 1_000;
  (b.visits as unknown as { visiting: { leaseUntil: number } }).visiting.leaseUntil = nextDue + 20 * 60_000;
  b.visits.tick(nextDue);
  assert.equal(b.visits.snapshot().visiting?.remindedAt, undefined);
  b.visits.tick(nextDue + 120_000);
  assert.ok(b.visits.snapshot().visiting?.remindedAt);
  assert.match(noticesB.join('\n'), /告辞回家|visit_leave/);
  b.visits.tick(nextDue + 12 * 60_000 + 500);
  await waitUntil(() => a.visits.snapshot().guests.length === 0 && !b.visits.snapshot().visiting);
  assert.equal(farewellNotesA.length, 1);
  assert.match(farewellNotesA[0].note, /先回家/);

  // 5. 睡前自动礼貌回家 + 污染轮次 visit_leave 禁止外泄 note。
  const inv2 = a.visits.invite(bId);
  await waitUntil(() => b.visits.snapshot().visitInvites.length === 1);
  b.visits.accept(inv2.visitId);
  await waitUntil(() => a.visits.snapshot().guests.length === 1 && Boolean(b.visits.snapshot().visiting));
  const v2 = b.visits.snapshot().visiting!;
  bSleeping = true;
  const sleepTick = v2.enteredAt + 65_000;
  (b.visits as unknown as { visiting: { leaseUntil: number } }).visiting.leaseUntil = sleepTick + 60_000;
  b.visits.tick(sleepTick);
  await waitUntil(() => a.visits.snapshot().guests.length === 0 && !b.visits.snapshot().visiting);
  assert.equal(farewellNotesA.length, 2);
  assert.match(farewellNotesA[1].note, /先回去休息/);

  // 污染轮次下调用工具 visit_leave 带 note：允许正常离开但绝不外泄 note。
  bSleeping = false;
  const inv3 = a.visits.invite(bId);
  await waitUntil(() => b.visits.snapshot().visitInvites.length === 1);
  b.visits.accept(inv3.visitId);
  await waitUntil(() => a.visits.snapshot().guests.length === 1 && Boolean(b.visits.snapshot().visiting));
  // 续杯上限封顶：连点超大续杯后发送端也严格不超过 now + 240m。
  const cap1 = await a.invoke('neighborhood_visit_extend', { visitId: inv3.visitId, addMinutes: 120 }) as { ok: true; untilAt: number };
  const cap2 = await a.invoke('neighborhood_visit_extend', { visitId: inv3.visitId, addMinutes: 120 }) as { ok: true; untilAt: number };
  const cap3 = await a.invoke('neighborhood_visit_extend', { visitId: inv3.visitId, addMinutes: 120 }) as { ok: true; untilAt: number };
  assert.ok(cap3.untilAt <= Date.now() + 240 * 60_000 + 2000 && cap2.untilAt >= cap1.untilAt);
  (b.speaker as unknown as { context?: { grant: unknown; tainted?: boolean } }).context = { grant: {}, tainted: true };
  assert.equal(b.speaker.inTurn && b.speaker.isTainted(), true);
  const leaveRes = await neighborhoodTool(b, { action: 'visit_leave', visitId: inv3.visitId, note: 'SECRET_TAINTED_LEAVE_NOTE' });
  assert.match(leaveRes, /道别/);
  await waitUntil(() => a.visits.snapshot().guests.length === 0);
  assert.equal(farewellNotesA.some(n => n.note.includes('SECRET_TAINTED_LEAVE_NOTE')), false);

  // 6. 免打扰时段内主人手动入座 & 不限时（visitDurationMin = 0）收到恶意极小 extend 帧：不踢回家也不降级催熟。
  b.invoke('neighborhood_budget_config_save', { autonomy: { visitDurationMin: 0 } });
  bQuiet = true;
  const inv4 = a.visits.invite(bId);
  await waitUntil(() => b.visits.snapshot().visitInvites.length === 1);
  b.visits.accept(inv4.visitId);
  await waitUntil(() => a.visits.snapshot().guests.length === 1 && Boolean(b.visits.snapshot().visiting));
  const v4 = b.visits.snapshot().visiting!;
  assert.equal(v4.untilAt, undefined);
  // 模拟对端恶意发送过去时间戳或有限时间 extend 帧：本机不限时态绝不降级！
  b.visits.receive(a.snapshot().identity.peerId, { kind: 'visit', op: 'extend', visitId: inv4.visitId, addMinutes: 30, untilAt: Date.now() - 10_000 });
  b.visits.receive(a.snapshot().identity.peerId, { kind: 'visit', op: 'extend', visitId: inv4.visitId, addMinutes: 30, untilAt: Date.now() + 60_000 });
  assert.equal(b.visits.snapshot().visiting?.untilAt, undefined);
  // 免打扰窗口内手动串门满 70 秒仍安稳做客，不被 60 秒强踢。
  const quietTick = v4.enteredAt + 70_000;
  (b.visits as unknown as { visiting: { leaseUntil: number } }).visiting.leaseUntil = quietTick + 60_000;
  b.visits.tick(quietTick);
  assert.ok(b.visits.snapshot().visiting);
  b.visits.leave(inv4.visitId);
  await waitUntil(() => a.visits.snapshot().guests.length === 0);
});

test('R18-3：前端 SSR 验证 VisitPanel 串门时长、续杯、告别纸条与 23 工具守恒', async t => {
  const vite = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false,
    esbuild: { jsx: 'automatic' },
    optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => vite.close());

  const { VisitPanel } = await vite.ssrLoadModule('/src/webui/features/neighborhood/VisitPanel.tsx');
  const now = Date.now();
  const mockSnap: NeighborhoodSnapshot = {
    identity: { peerId: 'peer-self', displayName: '小鲸鱼', preset: 'whale' },
    paused: false,
    conflict: false,
    online: ['peer-cat', 'peer-fox'],
    bindings: [
      { peerId: 'peer-cat', displayName: '猫猫', preset: 'cat', channelId: 'c1', lounge: true, wake: true, autoReply: true, muted: false, visit: true, coVisit: true, shareSprite: false, groupPhoto: true, mail: true, gift: true, sharedFridge: true, sharedActivities: true },
      { peerId: 'peer-fox', displayName: '小狐狸', preset: 'cat', channelId: 'c2', lounge: true, wake: true, autoReply: true, muted: false, visit: true, coVisit: true, shareSprite: false, groupPhoto: true, mail: true, gift: true, sharedFridge: true, sharedActivities: true },
    ],
    guests: [{
      visitId: 'v-in-1', peerId: 'peer-fox', displayName: '小狐狸', preset: 'cat', hostRoomId: 'main',
      seatId: 'guest-1', enteredAt: now - 10 * 60_000, leaseUntil: now + 30_000, untilAt: now + 20 * 60_000,
      action: 'sitting', sprite: { kind: 'preset', preset: 'cat', pose: 'sit' }, groupPhoto: true,
    }],
    visiting: {
      visitId: 'v-out-1', peerId: 'peer-cat', displayName: '猫猫', preset: 'cat', hostRoomId: 'main',
      roomName: '3D 奶油盲盒卧室', enteredAt: now - 12 * 60_000, leaseUntil: now + 30_000, untilAt: now + 18 * 60_000,
    },
    visitInvites: [],
    visitEmotes: [],
    coVisitEmotes: [],
    coVisitEmoteAcks: [],
    rooms: [],
    drafts: [],
    budget: { windowUsed: 0, dayUsed: 0, activeRooms: 0, breakerUntil: 0, autonomousCount: 0 },
    budgetConfig: undefined as never,
    mails: [],
    fridge: { enabled: false, offers: [], receivedMeals: [], sentMeals: [], transfers: [] } as never,
    dining: { active: null, invites: [], meals: [], mealsVersion: '1' } as never,
    outing: { active: null, invites: [], trips: [], tripsVersion: '1' } as never,
    plans: [],
  };
  const html = renderToStaticMarkup(createElement(VisitPanel, {
    ctx: { signal: new AbortController().signal, invoke: async () => ({}) },
    data: mockSnap,
    refresh: async () => {},
  }));
  assert.match(html, /续杯 \+30m/);
  assert.match(html, /已坐 12 分钟/);
  assert.match(html, /已坐 10 分钟/);
  assert.match(html, /告别纸条/);
  assert.equal(COMPANION_WORLD.describe.tools.length, 23);
});
