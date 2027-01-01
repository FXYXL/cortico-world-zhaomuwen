import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { coVisitFrame, project } from '../src/neighborhood/protocol.ts';
import { create, defaults } from '../src/index.ts';
import type { VisitOpenLoungeResult } from '../src/neighborhood/shared-types.ts';

async function waitFor(fn: () => boolean, label: string, timeoutMs = 4500) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fn()) return;
    await delay(25);
  }
  assert.fail('等待超时：' + label);
}

function countSharedEvents(sharedDir: string): number {
  const channelsDir = join(sharedDir, 'channels');
  if (!existsSync(channelsDir)) return 0;
  let total = 0;
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.evt')) total++;
    }
  };
  walk(channelsDir);
  return total;
}

function makeRuntime(
  root: string,
  displayName: string,
  preset: 'cat' | 'whale',
  notices: unknown[],
  errors: unknown[],
) {
  const privateDir = join(root, displayName);
  mkdirSync(privateDir, { recursive: true });
  const runtime = new NeighborhoodRuntime({
    privateDir,
    sharedDir: join(root, 'shared'),
    displayName,
    busy: () => false,
    error: err => errors.push(err),
    host: {
      store: { latestCursor: () => 0, range: () => [] },
      pushDeferred: event => notices.push(event),
    },
    visitProvider: {
      room: (id = 'main') => {
        if (id === 'main') return { id: 'main', name: '主卧' };
        if (id === 'garden') return { id: 'garden', name: '小院' };
        return undefined;
      },
      card: () => ({ displayName, preset }),
    },
  });
  runtime.invoke('neighborhood_budget_config_save', {
    autonomy: { eventNotifyEnabled: false, autonomousEnabled: false },
  });
  return runtime;
}

function pairPeers(host: NeighborhoodRuntime, guest: NeighborhoodRuntime) {
  const card = host.pairing.create();
  guest.pairing.accept(card);
  host.pairing.confirm(card.inviteId, card.code);
  guest.pairing.confirm(card.inviteId, card.code);
  host.pairing.poll();
}

async function setupCluster(t: TestContext, names: Array<{ name: string; preset: 'cat' | 'whale' }>) {
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-r13-'));
  const notices: unknown[] = [];
  const errors: unknown[] = [];
  const runtimes = names.map(({ name, preset }) => makeRuntime(root, name, preset, notices, errors));
  t.after(async () => {
    try {
      await Promise.all(runtimes.map(r => r.stop().catch(() => {})));
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });
  await Promise.all(runtimes.map(r => r.start()));
  const host = runtimes[0];
  // 仅由房主与各位访客配对，访客之间互不配对（验证 A-03 无直连配对也可同屋互动）。
  for (const guest of runtimes.slice(1)) {
    pairPeers(host, guest);
  }
  const hostId = host.snapshot().identity.peerId;
  for (const guest of runtimes.slice(1)) {
    const guestId = guest.snapshot().identity.peerId;
    await waitFor(
      () => host.transport.peerStatus(guestId).online && guest.transport.peerStatus(hostId).online,
      '建立 TCP 双向认证连接 ' + guest.snapshot().identity.displayName,
    );
  }
  return { root, host, guests: runtimes.slice(1), runtimes, notices, errors };
}

async function inviteAndSeat(host: NeighborhoodRuntime, guest: NeighborhoodRuntime, roomId = 'main') {
  const guestId = guest.snapshot().identity.peerId;
  const inv = host.invoke('neighborhood_visit_invite', { peerId: guestId, roomId }) as { visitId: string };
  await waitFor(
    () => guest.snapshot().visitInvites.some(i => i.visitId === inv.visitId),
    '访客收到串门邀请',
  );
  guest.invoke('neighborhood_visit_accept', { visitId: inv.visitId });
  await waitFor(
    () => host.snapshot().guests.some(g => g.visitId === inv.visitId),
    '房主记录访客入座',
  );
  return inv.visitId;
}

test('A-01/A-05/A-17：默认关闭同屋互见，兼容两宠串门，任意一方未授权不生成身份卡，合影不因同屋扩大授权', async t => {
  const { host, guests, notices } = await setupCluster(t, [
    { name: '甲', preset: 'cat' },
    { name: '乙', preset: 'whale' },
    { name: '丙', preset: 'cat' },
  ]);
  const [yi, bing] = guests;
  const hostId = host.snapshot().identity.peerId;
  const yiId = yi.snapshot().identity.peerId;
  const bingId = bing.snapshot().identity.peerId;

  // 默认 coVisit 必须为 false（旧配置兼容）。
  assert.equal(host.pairing.get(yiId).coVisit, false);
  assert.equal(yi.pairing.get(hostId).coVisit, false);

  const vYi = await inviteAndSeat(host, yi, 'main');
  // A-01：原有两宠双向轻互动正常。
  const e1 = yi.invoke('neighborhood_visit_emote', { visitId: vYi, kind: 'wave' }) as { emoteId: string };
  await waitFor(() => host.snapshot().visitEmotes.some(e => e.emoteId === e1.emoteId), '房主收到两宠挥手');

  // 丙入座但双方未开 coVisit，绝不生成同屋名单。
  const vBing = await inviteAndSeat(host, bing, 'main');
  host.visits.syncCoVisit();
  await delay(120);
  assert.equal(yi.snapshot().visiting?.coVisit, undefined);
  assert.equal(bing.snapshot().visiting?.coVisit, undefined);

  // A-05：仅房主开启、或仅乙开启时仍不得生成名单。
  host.invoke('neighborhood_permissions_save', { peerId: yiId, permissions: { coVisit: true } });
  host.invoke('neighborhood_permissions_save', { peerId: bingId, permissions: { coVisit: true } });
  yi.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { coVisit: true } });
  await delay(150);
  assert.equal(yi.snapshot().visiting?.coVisit, undefined);
  assert.equal(bing.snapshot().visiting?.coVisit, undefined);

  // A-17：关闭乙的合影授权但开启同屋互见，合影权限绝不因此放宽。
  bing.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { coVisit: true } });
  yi.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { groupPhoto: false } });
  await waitFor(() => (yi.snapshot().visiting?.coVisit?.guests.length ?? 0) === 1, '双方授权后乙看见丙');
  await waitFor(() => host.visits.canPhotograph('main', vYi) === false, '乙关闭合影授权后不可合影');
  assert.equal(host.visits.canPhotograph('main', vBing), true);
  // 用临时 guestRef 冒充 visitId 拍照也必须被拒绝。
  const bingRef = yi.snapshot().visiting!.coVisit!.guests[0].guestRef;
  assert.equal(host.visits.canPhotograph('main', bingRef), false);
  assert.equal(notices.length, 0);
});

test('A-02/A-03/A-06/A-07/A-08/A-12：乙丙未直连配对仍可同屋互见递茶，严格拦截伪造目标/旧版本/重放，零 Token 且不写离线队列', async t => {
  const { root, host, guests, notices } = await setupCluster(t, [
    { name: '甲', preset: 'cat' },
    { name: '乙', preset: 'whale' },
    { name: '丙', preset: 'cat' },
  ]);
  const [yi, bing] = guests;
  const hostId = host.snapshot().identity.peerId;
  const yiId = yi.snapshot().identity.peerId;
  const bingId = bing.snapshot().identity.peerId;

  // 确认乙丙之间未配对。
  assert.equal(yi.pairing.list().some(b => b.peerId === bingId), false);
  assert.equal(bing.pairing.list().some(b => b.peerId === yiId), false);

  // 全部开启 coVisit。
  host.invoke('neighborhood_permissions_save', { peerId: yiId, permissions: { coVisit: true } });
  host.invoke('neighborhood_permissions_save', { peerId: bingId, permissions: { coVisit: true } });
  yi.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { coVisit: true } });
  bing.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { coVisit: true } });

  const vYi = await inviteAndSeat(host, yi, 'main');
  const vBing = await inviteAndSeat(host, bing, 'main');

  await waitFor(
    () => (yi.snapshot().visiting?.coVisit?.guests.length ?? 0) === 1
      && (bing.snapshot().visiting?.coVisit?.guests.length ?? 0) === 1,
    '乙丙双方收到同屋名单',
  );

  // 验证公开字段白名单：绝不泄露真实 peerId / visitId。
  const yiSees = yi.snapshot().visiting!.coVisit!;
  const bingCard = yiSees.guests[0];
  assert.equal(bingCard.displayName, '丙');
  assert.equal(bingCard.preset, 'cat');
  assert.notEqual(bingCard.guestRef, bingId);
  assert.notEqual(bingCard.guestRef, vBing);
  assert.deepEqual(Object.keys(bingCard).sort(), ['displayName', 'guestRef', 'preset', 'seatId']);

  const seqSnapshot = () => [host, yi, bing].map(r =>
    r.pairing.list().reduce((sum, b) => sum + (r.pairing.store.local.read<{ seq?: number }>('outbox/' + b.channelId + '.json', {}).seq ?? 0), 0),
  );
  const seqBefore = seqSnapshot();
  const eventsBefore = countSharedEvents(join(root, 'shared'));

  // A-03：乙给丙递热茶（零 Token、单跳中继）。
  const forwardRes = yi.invoke('neighborhood_visit_co_emote', {
    visitId: vYi,
    rosterRevision: yiSees.revision,
    targetRef: bingCard.guestRef,
    kind: 'tea',
  }) as { ok: true; requestId: string; state: 'requested' | 'forwarded' | 'delivered' | 'rejected' };
  assert.equal(forwardRes.ok, true);
  assert.equal(forwardRes.state, 'requested');

  await waitFor(
    () => (bing.snapshot().coVisitEmotes ?? []).some(e => e.eventId === forwardRes.requestId && e.kind === 'tea'),
    '丙收到乙递来的热茶',
  );
  const delivered = bing.snapshot().coVisitEmotes![0];
  assert.equal(delivered.fromName, '乙');
  assert.notEqual(delivered.fromRef, yiId);
  assert.notEqual(delivered.fromRef, vYi);

  // A-06：伪造真实第三方 peerId / visitId 作为 targetRef 直接发给房主，必须被拒。
  yi.transport.sendCoVisit(hostId, {
    op: 'emote_request',
    visitId: vYi,
    rosterRevision: yiSees.revision,
    targetRef: bingId,
    kind: 'heart',
    requestId: randomUUID(),
  });
  yi.transport.sendCoVisit(hostId, {
    op: 'emote_request',
    visitId: vYi,
    rosterRevision: yiSees.revision,
    targetRef: vBing,
    kind: 'cheer',
    requestId: randomUUID(),
  });

  // A-07：过期版本号或错误 visitId 必须被拒。
  assert.throws(() => yi.invoke('neighborhood_visit_co_emote', {
    visitId: vYi,
    rosterRevision: yiSees.revision + 99,
    targetRef: bingCard.guestRef,
    kind: 'wave',
  }));
  yi.transport.sendCoVisit(hostId, {
    op: 'emote_request',
    visitId: vYi,
    rosterRevision: yiSees.revision + 5,
    targetRef: bingCard.guestRef,
    kind: 'wave',
    requestId: randomUUID(),
  });
  yi.transport.sendCoVisit(hostId, {
    op: 'emote_request',
    visitId: randomUUID(),
    rosterRevision: yiSees.revision,
    targetRef: bingCard.guestRef,
    kind: 'wave',
    requestId: randomUUID(),
  });

  // A-08：同一个 requestId 重复发往房主，以及同一 eventId 重复到达丙，都只展示一次。
  yi.transport.sendCoVisit(hostId, {
    op: 'emote_request',
    visitId: vYi,
    rosterRevision: yiSees.revision,
    targetRef: bingCard.guestRef,
    kind: 'tea',
    requestId: forwardRes.requestId,
  });
  bing.visits.receiveCoVisitFrame(hostId, { op: 'emote_delivery', event: delivered }, Date.now());
  await delay(150);
  assert.equal((bing.snapshot().coVisitEmotes ?? []).length, 1);

  // A-12：全程零 AI 唤醒、业务序号零增长、零共享目录离线事件写入。
  assert.equal(notices.length, 0);
  assert.deepEqual(seqSnapshot(), seqBefore);
  assert.ok(countSharedEvents(join(root, 'shared')) <= eventsBefore);
});

test('A-04/A-16：四宠与多房间并发隔离，跨房不可互见互动，同房三客准确互见两位伙伴', async t => {
  const { host, guests } = await setupCluster(t, [
    { name: '甲', preset: 'cat' },
    { name: '乙', preset: 'whale' },
    { name: '丙', preset: 'cat' },
    { name: '丁', preset: 'whale' },
  ]);
  const [yi, bing, ding] = guests;
  const hostId = host.snapshot().identity.peerId;
  for (const g of guests) {
    const gid = g.snapshot().identity.peerId;
    host.invoke('neighborhood_permissions_save', { peerId: gid, permissions: { coVisit: true } });
    g.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { coVisit: true } });
  }

  await inviteAndSeat(host, yi, 'main');
  await inviteAndSeat(host, bing, 'main');
  const vDingGarden = await inviteAndSeat(host, ding, 'garden');

  await waitFor(() => (yi.snapshot().visiting?.coVisit?.guests.length ?? 0) === 1, '主卧乙看见丙');
  await waitFor(() => (bing.snapshot().visiting?.coVisit?.guests.length ?? 0) === 1, '主卧丙看见乙');
  await delay(120);
  // A-04：丁在小院，既看不到主卧的乙丙，也不能向主卧的乙发互动。
  assert.equal(ding.snapshot().visiting?.coVisit, undefined);
  const yiRefFromBing = bing.snapshot().visiting!.coVisit!.guests[0].guestRef;
  ding.transport.sendCoVisit(hostId, {
    op: 'emote_request',
    visitId: vDingGarden,
    rosterRevision: bing.snapshot().visiting!.coVisit!.revision,
    targetRef: yiRefFromBing,
    kind: 'cheer',
    requestId: randomUUID(),
  });
  await delay(120);
  assert.equal((yi.snapshot().coVisitEmotes ?? []).length, 0);

  // A-16：丁离开小院改来主卧，主卧 3 位访客各自看见另外 2 位同屋伙伴。
  ding.invoke('neighborhood_visit_leave', { visitId: vDingGarden });
  await waitFor(() => !host.snapshot().guests.some(g => g.visitId === vDingGarden), '丁离开小院');
  await inviteAndSeat(host, ding, 'main');
  await waitFor(
    () => (yi.snapshot().visiting?.coVisit?.guests.length ?? 0) === 2
      && (bing.snapshot().visiting?.coVisit?.guests.length ?? 0) === 2
      && (ding.snapshot().visiting?.coVisit?.guests.length ?? 0) === 2,
    '主卧三客均互见其余两位伙伴',
  );
  assert.deepEqual(
    ding.snapshot().visiting!.coVisit!.guests.map(g => g.displayName).sort(),
    ['丙', '乙'],
  );
});

test('A-09/A-10/A-11：离开重进换新临时标识、房主重启旧名单失效、撤权/暂停/解绑/掉线均清场', async t => {
  const { root, host, guests, notices, errors } = await setupCluster(t, [
    { name: '甲', preset: 'cat' },
    { name: '乙', preset: 'whale' },
    { name: '丙', preset: 'cat' },
  ]);
  const [yi, bing] = guests;
  const hostId = host.snapshot().identity.peerId;
  const yiId = yi.snapshot().identity.peerId;
  const bingId = bing.snapshot().identity.peerId;

  for (const g of guests) {
    const gid = g.snapshot().identity.peerId;
    host.invoke('neighborhood_permissions_save', { peerId: gid, permissions: { coVisit: true } });
    g.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { coVisit: true } });
  }

  await inviteAndSeat(host, yi, 'main');
  const vBing1 = await inviteAndSeat(host, bing, 'main');
  await waitFor(() => (yi.snapshot().visiting?.coVisit?.guests.length ?? 0) === 1, '首次同屋互见');
  const oldBingRef = yi.snapshot().visiting!.coVisit!.guests[0].guestRef;

  // A-09：丙离开后乙清场；丙重新进入后获得全新 guestRef。
  bing.invoke('neighborhood_visit_leave', { visitId: vBing1 });
  await waitFor(() => yi.snapshot().visiting?.coVisit === undefined, '丙离开后乙同屋名单清空');

  const vBing2 = await inviteAndSeat(host, bing, 'main');
  await waitFor(() => (yi.snapshot().visiting?.coVisit?.guests.length ?? 0) === 1, '丙重进后重新互见');
  const newBingRef = yi.snapshot().visiting!.coVisit!.guests[0].guestRef;
  assert.notEqual(newBingRef, oldBingRef);

  // A-11a：访客撤回 coVisit 权限立即清场，重新开启恢复。
  bing.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { coVisit: false } });
  await waitFor(() => yi.snapshot().visiting?.coVisit === undefined && bing.snapshot().visiting?.coVisit === undefined, '丙撤权后双方清场');
  bing.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { coVisit: true } });
  await waitFor(() => (yi.snapshot().visiting?.coVisit?.guests.length ?? 0) === 1, '丙重新开启后恢复');

  // A-11b：暂停邻里清场，恢复后需重新串门。
  host.invoke('neighborhood_pause', {});
  await waitFor(() => yi.snapshot().visiting === null && bing.snapshot().visiting === null, '暂停邻里全员清场');
  host.invoke('neighborhood_resume', {});
  await waitFor(() => host.transport.peerStatus(yiId).online && host.transport.peerStatus(bingId).online, '恢复在线');

  await inviteAndSeat(host, yi, 'main');
  await inviteAndSeat(host, bing, 'main');
  await waitFor(() => (yi.snapshot().visiting?.coVisit?.guests.length ?? 0) === 1, '恢复后再次同屋');

  // A-10：房主重启（新 bootId）后旧名单立刻失效。
  const oldBootId = yi.snapshot().visiting!.coVisit!.hostBootId;
  await host.stop();
  await waitFor(() => yi.snapshot().visiting?.coVisit === undefined, '房主断线重启瞬间乙旧名单清场');

  const hostRebooted = makeRuntime(root, '甲', 'cat', notices, errors);
  t.after(async () => { await hostRebooted.stop().catch(() => {}); });
  await hostRebooted.start();
  await waitFor(
    () => yi.transport.peerStatus(hostId).online && yi.transport.peerStatus(hostId).bootId !== oldBootId,
    '乙连接到重启后的房主新实例',
  );
  assert.equal(yi.snapshot().visiting?.coVisit, undefined);
  assert.equal(vBing2.length > 0, true);
});

test('A-13/A-14/A-15：一键进客厅严守同房/权限/未入座不虚报/逐人回执与幂等，空目标绝不建空房', async t => {
  const { host, guests } = await setupCluster(t, [
    { name: '甲', preset: 'cat' },
    { name: '乙', preset: 'whale' },
    { name: '丙', preset: 'cat' },
    { name: '丁', preset: 'whale' },
  ]);
  const [yi, bing, ding] = guests;
  const hostId = host.snapshot().identity.peerId;
  const bingId = bing.snapshot().identity.peerId;

  // 丙关闭公共客厅权限，但开启同屋互见（验证 coVisit 绝不隐式获得 lounge 权限）。
  host.invoke('neighborhood_permissions_save', { peerId: bingId, permissions: { coVisit: true, lounge: false } });
  bing.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { coVisit: true } });

  const vYi = await inviteAndSeat(host, yi, 'main');
  const vBing = await inviteAndSeat(host, bing, 'main');
  const vDingGarden = await inviteAndSeat(host, ding, 'garden');

  // 空有效目标集合（仅选无权限的丙、不同房的丁、以及已失效的 id）绝不建空房。
  const emptyRes = host.invoke('neighborhood_visit_open_lounge', {
    hostRoomId: 'main',
    visitIds: [vBing, vDingGarden, randomUUID()],
    requestId: 'req-empty',
  }) as VisitOpenLoungeResult;
  assert.equal(emptyRes.loungeRoomId, '');
  assert.equal(host.snapshot().rooms.length, 0);
  assert.deepEqual(emptyRes.results.map(r => r.state), ['denied', 'failed', 'expired']);

  // A-13/A-14/A-15：混合选中乙（有效）、丙（无客厅权限）、丁（不同房）。
  // 暂让乙处于接收前检查：先测未 join 前房主客厅成员只有甲自己。
  const res = host.invoke('neighborhood_visit_open_lounge', {
    hostRoomId: 'main',
    visitIds: [vYi, vBing, vDingGarden],
    requestId: 'req-mix-1',
  }) as VisitOpenLoungeResult;
  assert.ok(res.loungeRoomId.length > 0);
  assert.equal(res.reused, false);
  assert.equal(res.results.find(r => r.visitId === vYi)?.state, 'invited');
  assert.equal(res.results.find(r => r.visitId === vBing)?.state, 'denied');
  assert.equal(res.results.find(r => r.visitId === vDingGarden)?.state, 'failed');

  // A-14：开厅瞬间房主成员表里仅有房主自己（不抢跑计入未 join 的乙）。
  const createdRoom = host.lounge.rooms.get(res.loungeRoomId)!;
  assert.equal(createdRoom.members.length, 1);
  assert.equal(createdRoom.members[0].peerId, hostId);

  // 等乙自动收到 room_invite 并完成真实 join 后，乙进入成员表。
  await waitFor(
    () => (host.lounge.rooms.get(res.loungeRoomId)?.members.some(m => m.peerId === yi.snapshot().identity.peerId) ?? false),
    '乙完成真实 join 入座客厅',
  );
  // 丙与丁绝不会进入客厅。
  assert.equal(host.lounge.rooms.get(res.loungeRoomId)!.members.length, 2);

  // 幂等重复调用同一 requestId：复用同一客厅且乙刷新为 joined。
  const reused = host.invoke('neighborhood_visit_open_lounge', {
    hostRoomId: 'main',
    visitIds: [vYi, vBing, vDingGarden],
    requestId: 'req-mix-1',
  }) as VisitOpenLoungeResult;
  assert.equal(reused.loungeRoomId, res.loungeRoomId);
  assert.equal(reused.reused, true);
  assert.equal(reused.results.find(r => r.visitId === vYi)?.state, 'joined');

  // P2-3：同一 requestId 换选人或换房间必须报冲突错误；原客厅关闭后再用同键返回 closed 不静默新建。
  assert.throws(() => host.invoke('neighborhood_visit_open_lounge', {
    hostRoomId: 'main',
    visitIds: [vYi],
    requestId: 'req-mix-1',
  }), /冲突|不同/);
  host.invoke('neighborhood_room_leave', { roomId: res.loungeRoomId });
  const afterClose = host.invoke('neighborhood_visit_open_lounge', {
    hostRoomId: 'main',
    visitIds: [vYi, vBing, vDingGarden],
    requestId: 'req-mix-1',
  }) as VisitOpenLoungeResult;
  assert.equal(afterClose.loungeRoomId, '');
  assert.equal(afterClose.closed, true);
  assert.equal(host.snapshot().rooms.length, 0);
  const cache = (host as unknown as { openLoungeCache: Map<string, { at: number }> }).openLoungeCache;
  cache.get('req-mix-1')!.at = Date.now() - 30 * 60_000;
  const fresh = host.invoke('neighborhood_visit_open_lounge', {
    hostRoomId: 'main', visitIds: [vYi], requestId: 'req-mix-1',
  }) as VisitOpenLoungeResult;
  assert.ok(fresh.loungeRoomId && fresh.loungeRoomId !== res.loungeRoomId);
  assert.equal(fresh.reused, false);
});

test('R15.1-R13 盲区回归：旧版缺 groupPhoto 禁拍、三客减两客版本不失效、超时迟到 join 被房主拒绝', async t => {
  // P1-1：旧版 accept 缺 groupPhoto 时必须解释为 false。
  const projected = project({
    kind: 'visit', op: 'accept', visitId: randomUUID(), displayName: '旧伙伴',
    sprite: { kind: 'preset', preset: 'cat' },
  });
  assert.equal(projected.kind === 'visit' && projected.op === 'accept' ? projected.groupPhoto : true, false);

  // P2-1：三客同屋减为两客后，剩余两人立即用刚下发的新版本递茶必须成功（版本不能被清场误递增）。
  const { host, guests } = await setupCluster(t, [
    { name: '甲', preset: 'cat' },
    { name: '乙', preset: 'whale' },
    { name: '丙', preset: 'cat' },
    { name: '丁', preset: 'whale' },
  ]);
  const [yi, bing, ding] = guests;
  const hostId = host.snapshot().identity.peerId;
  for (const g of guests) {
    const gid = g.snapshot().identity.peerId;
    host.invoke('neighborhood_permissions_save', { peerId: gid, permissions: { coVisit: true } });
    g.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { coVisit: true } });
  }
  const vYi = await inviteAndSeat(host, yi, 'main');
  await inviteAndSeat(host, bing, 'main');
  const vDing = await inviteAndSeat(host, ding, 'main');
  await waitFor(() => (yi.snapshot().visiting?.coVisit?.guests.length ?? 0) === 2, '三客同屋互见');

  // 丁撤销 coVisit 权（仍在屋但被清场），验证乙丙减为 1 人后立即递茶可被成功中继。
  ding.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { coVisit: false } });
  await waitFor(
    () => (yi.snapshot().visiting?.coVisit?.guests.length ?? 0) === 1
      && (bing.snapshot().visiting?.coVisit?.guests.length ?? 0) === 1
      && ding.snapshot().visiting?.coVisit === undefined,
    '三客减两客清场丁并更新乙丙名单',
  );
  const yiRoster = yi.snapshot().visiting!.coVisit!;
  const bingRef = yiRoster.guests[0].guestRef;
  const em = yi.invoke('neighborhood_visit_co_emote', {
    visitId: vYi, rosterRevision: yiRoster.revision, targetRef: bingRef, kind: 'tea',
  }) as { ok: true; requestId: string };
  await waitFor(
    () => (bing.snapshot().coVisitEmotes ?? []).some(e => e.eventId === em.requestId),
    '三客减两客后立即递茶成功送达',
  );
  // R16.1 回归：客机正确消费房主返回的 emote_ack 并写入 snapshot.coVisitEmoteAcks。
  await waitFor(
    () => (yi.snapshot().coVisitEmoteAcks ?? []).some(a => a.requestId === em.requestId && a.ok === true),
    '乙收到房主返回的 emote_ack 成功回执',
  );

  const ack = (requestId: string) => yi.visits.receiveCoVisitFrame(hostId, { op: 'emote_ack', requestId, ok: false }, Date.now());
  ack(randomUUID());
  ack(em.requestId);
  const acks = yi.snapshot().coVisitEmoteAcks!;
  assert.equal(acks.length, 1);
  assert.equal(acks[0].ok, true);
  const clock = t.mock.method(Date, 'now', (() => {
    const later = Date.now() + 1500;
    return () => later;
  })());
  const delayed = t.mock.method(yi.transport, 'sendCoVisit', () => {});
  const pending = yi.visits.coEmote({ visitId: vYi, rosterRevision: yiRoster.revision, targetRef: bingRef, kind: 'wave' });
  delayed.mock.restore();
  clock.mock.restore();
  yi.visits.leave(vYi);
  await waitFor(() => !host.visits.getGuest(vYi), '房主确认乙已离席');
  const nextId = await inviteAndSeat(host, yi);
  assert.notEqual(nextId, vYi);
  ack(em.requestId);
  ack(pending.requestId);
  assert.deepEqual(yi.snapshot().coVisitEmoteAcks, []);

  // P1-2：房主端收到已过期的串门直邀 join 时必须拒绝入座。
  const opened = host.invoke('neighborhood_visit_open_lounge', {
    hostRoomId: 'main', visitIds: [vDing], requestId: 'req-expire-join',
  }) as VisitOpenLoungeResult;
  assert.ok(opened.loungeRoomId);
  const room = host.lounge.rooms.get(opened.loungeRoomId)!;
  // 让房主端邀请立即过期后模拟迟到的 join。
  for (const st of room.inviteStates ?? []) st.expiresAt = Date.now() - 1000;
  host.lounge.tick(Date.now());
  host.lounge.receive(ding.snapshot().identity.peerId, { kind: 'join', roomId: opened.loungeRoomId });
  assert.equal(room.members.some(m => m.peerId === ding.snapshot().identity.peerId), false);
});

test('A-18：新旧客户端混合运行兼容降级，且白名单拒绝非法控制帧', async t => {
  // 白名单单元测试：禁止携带真实 peerId / 非法座位 / 非法预设。
  const validCard = coVisitFrame({
    op: 'roster',
    roster: {
      visitId: randomUUID(),
      hostBootId: randomUUID(),
      revision: 1,
      expiresAt: Date.now() + 30_000,
      guests: [{
        guestRef: randomUUID(),
        displayName: '小雪',
        preset: 'cat',
        seatId: 'guest-1',
        peerId: 'should-be-stripped',
        sha256: 'secret-hash',
      }],
    },
  });
  assert.equal(validCard.op, 'roster');
  assert.deepEqual(Object.keys(validCard.roster.guests[0]).sort(), ['displayName', 'guestRef', 'preset', 'seatId']);
  assert.throws(() => coVisitFrame({
    op: 'roster',
    roster: {
      visitId: randomUUID(), hostBootId: randomUUID(), revision: 1, expiresAt: Date.now() + 1000,
      guests: [{ guestRef: randomUUID(), displayName: '小雪', preset: 'dog', seatId: 'guest-1' }],
    },
  }));

  // 模拟旧客户端（不声明 coVisit 能力）：将传输层能力剥离后验证不入同屋名单且两宠串门仍正常。
  const { host, guests } = await setupCluster(t, [
    { name: '甲', preset: 'cat' },
    { name: '乙旧版', preset: 'whale' },
    { name: '丙新版', preset: 'cat' },
  ]);
  const [legacy, modern] = guests;
  const hostId = host.snapshot().identity.peerId;
  const legacyId = legacy.snapshot().identity.peerId;
  const modernId = modern.snapshot().identity.peerId;

  host.invoke('neighborhood_permissions_save', { peerId: legacyId, permissions: { coVisit: true } });
  host.invoke('neighborhood_permissions_save', { peerId: modernId, permissions: { coVisit: true } });
  legacy.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { coVisit: true } });
  modern.invoke('neighborhood_permissions_save', { peerId: hostId, permissions: { coVisit: true } });

  // 模拟真实旧版客户端：拦截 legacy 端发出的 seq=0 控制帧，剥离 caps 与 coVisit 字段（不修改生产代码）。
  const origSeal = legacy.pairing.seal.bind(legacy.pairing);
  t.mock.method(legacy.pairing, 'seal', (peer: string, seq: number, value: unknown) => {
    if (seq === 0 && value && typeof value === 'object') {
      const stripped = { ...(value as Record<string, unknown>) };
      delete stripped.caps;
      delete stripped.coVisit;
      delete stripped.coVisitFrame;
      return origSeal(peer, seq, stripped);
    }
    return origSeal(peer, seq, value);
  });
  legacy.transport.refreshPresence();
  await waitFor(() => host.transport.peerStatus(legacyId).coVisitCap === false, '房主识别到对端为无同屋能力的旧版客户端');

  const vLegacy = await inviteAndSeat(host, legacy, 'main');
  await inviteAndSeat(host, modern, 'main');
  host.visits.syncCoVisit();
  await delay(120);

  // 旧客户端与新版客户端都不会收到含旧客户端的同屋名单，也不会报错断连。
  assert.equal(legacy.snapshot().visiting?.coVisit, undefined);
  assert.equal(modern.snapshot().visiting?.coVisit, undefined);

  // 旧客户端与房主之间的原有轻互动照常可用。
  const em = legacy.invoke('neighborhood_visit_emote', { visitId: vLegacy, kind: 'cheer' }) as { emoteId: string };
  await waitFor(() => host.snapshot().visitEmotes.some(e => e.emoteId === em.emoteId), '旧客户端与房主轻互动正常');
});

test('单宠关闭态零污染：全新目录与曾开启后关闭的历史目录均不激活邻里或写入文件', async t => {
  const root = mkdtempSync(join(tmpdir(), 'zhaomu-r13-disabled-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const makeHost = () => ({
    pushEvent: () => ({ cursor: 1 }),
    store: { latestCursor: () => 0, range: () => [] },
    log: { info() {}, error() {}, warn() {} },
  });

  // 场景 1：全新单宠目录（builtinNeighborhoodEnabled: false）
  const freshDir = join(root, 'fresh');
  mkdirSync(freshDir, { recursive: true });
  const freshCfg = { ...defaults(), builtinNeighborhoodEnabled: false, neighborhoodSharedDir: join(root, 'shared-1'), proactiveEnabled: false };
  const freshWorld = create({ cfg: freshCfg, dataDir: freshDir, timezone: 'Asia/Shanghai', botName: 'coo', secret: () => '' } as never) as any;
  await freshWorld.start(makeHost());
  try {
    assert.equal(freshWorld.neighborhood, undefined);
    assert.equal('stream' in freshWorld.webUi(), false);
    assert.equal(existsSync(join(freshDir, 'private-companion', 'neighborhood')), false);
    assert.equal(existsSync(freshCfg.neighborhoodSharedDir), false);
    await assert.rejects(() => Promise.resolve(freshWorld.webUi().invoke('life', 'neighborhood_visit_co_emote', [{}])));
    await assert.rejects(() => Promise.resolve(freshWorld.webUi().invoke('life', 'neighborhood_visit_open_lounge', [{}])));
  } finally {
    await freshWorld.stop();
  }

  // 场景 2：曾经开启邻里遗留了旧目录，但如今关闭 builtinNeighborhoodEnabled: false
  const legacyDir = join(root, 'legacy');
  const oldNbDir = join(legacyDir, 'private-companion', 'neighborhood');
  mkdirSync(oldNbDir, { recursive: true });
  writeFileSync(join(oldNbDir, 'bindings.json'), JSON.stringify({ fake: { peerId: randomUUID(), displayName: '旧伙伴' } }));
  const legacyCfg = { ...defaults(), builtinNeighborhoodEnabled: false, neighborhoodSharedDir: join(root, 'shared-2'), proactiveEnabled: false };
  const legacyWorld = create({ cfg: legacyCfg, dataDir: legacyDir, timezone: 'Asia/Shanghai', botName: 'coo', secret: () => '' } as never) as any;
  await legacyWorld.start(makeHost());
  try {
    assert.equal(legacyWorld.neighborhood, undefined);
    assert.equal('stream' in legacyWorld.webUi(), false);
    assert.equal(existsSync(join(oldNbDir, 'group-photos.json')), false);
    assert.equal(existsSync(join(oldNbDir, 'identity.json')), false);
    assert.equal(existsSync(legacyCfg.neighborhoodSharedDir), false);
  } finally {
    await legacyWorld.stop();
  }
});
