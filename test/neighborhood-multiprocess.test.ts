import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { PUBLIC_OUTING_PLACES } from '../src/neighborhood/shared-types.ts';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { createPantryBridge } from '../src/dining/fridge-bridge.ts';

function instance(root: string, name: string) {
  const requests: any[] = [];
  const errors: unknown[] = [];
  const state = { busy: '', recent: false };
  const bubbles: { source: string; senderKey: string; cursor: number; text: string; meta: Record<string, unknown> }[] = [];
  const privateDir = join(root, name, 'private-companion');
  const pantry = createPantryBridge(privateDir, () => true);
  const runtime = new NeighborhoodRuntime({
    privateDir, pantry, sharedDir: join(root, 'shared'), displayName: name,
    host: {
      store: { latestCursor: () => bubbles.length, range: () => bubbles },
      pushDeferred(event) { requests.push(event); },
    },
    busyReason: auto => state.busy || (auto && state.recent ? '刚在私聊中' : undefined), error: e => errors.push(String(e)),
  });
  runtime.invoke('neighborhood_budget_config_save', { autonomy: { eventNotifyEnabled: false } });
  return { runtime, pantry, requests, errors, bubbles, state };
}

function beginAnswer(node: ReturnType<typeof instance>) {
  const event = node.requests.shift();
  const rendered = event.render();
  node.runtime.speaker.settled(event.meta.grantId, false);
  assert.doesNotMatch(rendered.text, /ticket=|JSON/);
  return rendered.text;
}

function finishAnswer(node: ReturnType<typeof instance>, text: string) {
  node.bubbles.push({ source: 'desktop-pet', senderKey: 'desktop-pet.self', cursor: node.bubbles.length + 1, text,
    meta: { kind: 'say', beats: [{ text, mood: '笑', extra: '私有' }] } });
  node.runtime.speaker.end();
}

function answer(node: ReturnType<typeof instance>, text: string) {
  const prompt = beginAnswer(node);
  finishAnswer(node, text);
  return prompt;
}

if (process.env.NEIGHBOR_TEST_CHILD) {
  const node = instance(process.env.NEIGHBOR_TEST_CHILD, '乙');
  const b = node.runtime;
  await b.start();
  process.on('message', async ({ op, args }) => {
    try {
      let result;
      if (op === 'answer') result = answer(node, args.text);
      else if (op === 'beginAnswer') result = beginAnswer(node);
      else if (op === 'finishAnswer') finishAnswer(node, args.text);
      else if (op === 'busy') {
        node.state.busy = args.reason;
        b.transport.refreshPresence();
      }
      else if (op === 'inspect') result = { ...b.snapshot(), errors: node.errors, requests: node.requests.length };
      else if (op === 'tcpOnly') (b.transport as any).watcher.close();
      else if (op === 'stop') await b.stop();
      else result = await b.invoke('neighborhood_' + op, args);
      process.send!({ result });
      if (op === 'stop') process.disconnect();
    } catch (e) {
      process.send!({ error: String(e) });
    }
  });
  process.send!({ ready: true });
} else {
  async function child(root: string) {
    const env = { ...process.env, NEIGHBOR_TEST_CHILD: root };
    delete env.NODE_TEST_CONTEXT;
    const proc = fork(new URL(import.meta.url), [], { env, execArgv: [] });
    const [ready] = await once(proc, 'message');
    assert.ok(ready.ready);
    return async (op: string, args?: unknown) => {
      const response = once(proc, 'message', { signal: AbortSignal.timeout(8000) });
      proc.send({ op, args });
      const [data] = await response;
      if (data.error) throw new Error(data.error);
      if (op === 'stop' && proc.exitCode === null) await once(proc, 'exit');
      return data.result;
    };
  }

  async function until(predicate: () => unknown) {
    for (let i = 0; i < 150; i++) {
      if (await predicate()) return;
      await wait(50);
    }
    assert.fail('等待跨进程事件超时');
  }

  test('两个独立进程经 TCP 取菜、捎饭，不创建客厅轮次', { timeout: 35_000 }, async () => {
    const root = mkdtempSync(join(tmpdir(), 'zhaomu-fridge-ipc-'));
    const node = instance(root, '甲');
    const a = node.runtime;
    await a.start();
    const rpc = await child(root);
    try {
      const invitation = a.pairing.create();
      const { inviteId, code } = invitation;
      await rpc('invite_accept', { invitation });
      await rpc('binding_confirm', { inviteId, code });
      a.invoke('neighborhood_binding_confirm', { inviteId, code });
      const bid = (await rpc('inspect')).identity.peerId;
      const aid = a.snapshot().identity.peerId;
      await until(async () => a.transport.online().includes(bid) && (await rpc('inspect')).online.includes(aid));
      await rpc('tcpOnly');
      (a.transport as any).watcher.close();
      a.pairing.save(bid, { sharedFridge: true });
      await rpc('permissions_save', { peerId: aid, permissions: { sharedFridge: true } });
      await until(() => a.snapshot().fridge.sharedPeers.length === 1);
      node.pantry.putIntoLocalPantry('egg', 1);
      const offer = a.fridge.offer({ ingredientId: 'egg', quantity: 1 });
      a.fridge.sendMeal({ peerId: bid, dishName: '热汤面' });
      await until(async () => (await rpc('fridge_state')).uneatenWarmMealCount === 1);
      await rpc('fridge_take', { ownerPeerId: aid, offerId: offer.offerId, expectedRevision: offer.revision, quantity: 1 });
      await until(() => a.snapshot().fridge.transfers[0]?.status === 'received');
      const b = await rpc('inspect');
      assert.deepEqual(a.snapshot().fridge.pantryItems, []);
      assert.equal(b.fridge.pantryItems[0].quantity, 1);
      assert.equal(b.fridge.pantryItems[0].id, 'egg');
      assert.equal(node.requests.length + b.requests + b.rooms.length + a.lounge.rooms.size, 0);
      assert.deepEqual([...node.errors, ...b.errors], []);
    } finally {
      await a.stop();
      await rpc('stop').catch(() => {});
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });

  test('独立进程共厨与同游双端现场发言，动态锚点、增量、气泡同步及撤权恢复', { timeout: 40_000 }, async () => {
    const root = mkdtempSync(join(tmpdir(), 'zhaomu-activity-'));
    const node = instance(root, '甲');
    const a = node.runtime;
    await a.start();
    const rpc = await child(root);
    try {
      const invitation = a.pairing.create();
      const { inviteId, code } = invitation;
      await rpc('invite_accept', { invitation });
      await rpc('binding_confirm', { inviteId, code });
      a.invoke('neighborhood_binding_confirm', { inviteId, code });
      const bid = (await rpc('inspect')).identity.peerId;
      const aid = a.snapshot().identity.peerId;
      await until(async () => a.transport.online().includes(bid) && (await rpc('inspect')).online.includes(aid));
      a.invoke('neighborhood_budget_config_save', { maxFollowUpsPerRound: 0 });
      const peerIds = [bid];
      for (const kind of ['dining', 'outing'] as const) {
        const dining = kind === 'dining';
        const { activityId } = dining
          ? a.dining.create({ peerIds, title: '围炉', dishes: [{ name: '栗子饭' }] })
          : a.outing.create({ peerIds, title: '寻海', place: PUBLIC_OUTING_PLACES[0] });
        await until(async () => (await rpc('inspect'))[kind].invites.length);
        await rpc(kind + '_accept', { activityId });
        await until(async () => (await rpc('inspect')).rooms.length === 1);
        const room = a.snapshot().rooms[0];
        const { roomId } = room;
        assert.deepEqual(room.binding, { kind, activityId });
        assert.equal((await rpc('inspect')).rooms[0].roomId, roomId);
        const change = () => ({ activityId, expectedRevision: a[kind].active!.revision });
        if (dining) {
          for (let i = 0; i < 3; i++) a.dining.step(change());
        } else {
          a.outing.depart(change());
          a.outing.advance({ ...change(), spotName: '潮池边', keepsakeName: '贝壳' });
        }
        const header = dining ? /^【共同下厨 · 围炉（阶段：加热 · 菜品：栗子饭）· 在场：甲(?:（你）)?、乙(?:（你）)?、主人 · \d\d:\d\d】\n/
          : /^【共同漫游 · 寻海 · 临海栈道（当前：潮池边 · 共同拾物：贝壳）· 在场：甲(?:（你）)?、乙(?:（你）)?、主人 · \d\d:\d\d】\n/;
        a.lounge.sendOwner(roomId, '@甲 先来聊聊');
        assert.match(answer(node, '好香呀'), header);
        await until(async () => (await rpc('inspect')).requests === 1);
        assert.match(await rpc('answer', { text: '我也闻到了' }), header);
        await until(() => room.roomSeq === 3);
        assert.equal(room.messages[2].status, 'verified_bubble');
        if (dining) a.dining.step(change());
        else a.outing.advance({ ...change(), spotName: '听浪亭', keepsakeName: '彩石' });
        const input = change();
        await until(async () => (await rpc('inspect'))[kind].active.revision === input.expectedRevision);
        await rpc(kind + '_action', { ...input, action: dining ? 'taste_season' : 'take_photo' });
        const activityRevision = input.expectedRevision + 1;
        assert.deepEqual(await rpc('send', { roomId, text: '@乙 再看一眼', activityRevision }), { forwarded: true });
        await until(async () => (await rpc('inspect')).requests === 1);
        const prompt = await rpc('answer', { text: '新的发现' });
        assert.match(prompt, dining ? /阶段：调味/ : /当前：听浪亭 · 共同拾物：贝壳、彩石/);
        assert.match(prompt, /@乙 再看一眼/);
        assert.doesNotMatch(prompt, /先来聊聊|好香呀/);
        await until(() => node.requests.length === 1);
        assert.doesNotMatch(answer(node, '真不错'), /先来聊聊/);
        await until(async () => (await rpc('inspect')).rooms[0].roomSeq === 6);
        assert.equal(room.messages[5].status, 'verified_bubble');
        assert.deepEqual(a.invoke('neighborhood_send', { roomId, text: '连点', activityRevision }), { skipped: true });
        assert.equal(room.roomSeq, 6);
        const mode = a.speaker.budget.getConfig().turnOrderMode;
        a.speaker.budget.saveConfig({ turnOrderMode: 'mention_only' });
        const before = (await rpc('inspect')).budget.wakes;
        const first = a.lounge.owner(roomId, '@乙 第一问');
        await until(async () => (await rpc('inspect')).requests === 1);
        assert.match(await rpc('beginAnswer'), /第一问/);
        const next = a.lounge.owner(roomId, '@乙 第二问');
        await until(async () => (await rpc('inspect')).rooms[0].roomSeq === 8);
        assert.equal((await rpc('inspect')).requests, 0);
        a.lounge.receive(bid, { kind: 'publish', roomId, grantId: next.id, text: '无效授权', verified: true });
        assert.equal(room.roomSeq, 8);
        await rpc('finishAnswer', { text: '刚才的回答' });
        await until(async () => (await rpc('inspect')).requests === 1);
        assert.equal(room.messages[8].rootId, first.rootId);
        assert.equal(room.messages[8].status, 'verified_bubble');
        a.lounge.receive(bid, { kind: 'publish', roomId, grantId: room.messages[8].id, text: '重复发布', verified: true });
        assert.equal(room.roomSeq, 9);
        assert.match(await rpc('answer', { text: '插话的回答' }), /第二问/);
        await until(async () => (await rpc('inspect')).rooms[0].roomSeq === 10);
        const guest = await rpc('inspect');
        assert.equal(guest.budget.wakes, before + 2);
        assert.equal(guest.requests, 0);
        assert.equal(room.messages[9].rootId, next.rootId);
        for (const view of [room, guest.rooms[0]]) {
          assert.deepEqual(view.messages.slice(-4).map((m: any) => m.text), ['@乙 第一问', '@乙 第二问', '刚才的回答', '插话的回答']);
        }
        a.speaker.budget.saveConfig({ turnOrderMode: mode });
        await rpc('permissions_save', { peerId: aid, permissions: { lounge: false } });
        await until(() => !a.lounge.rooms.size);
        assert.equal((await rpc('inspect')).rooms.length, 0);
        await rpc('permissions_save', { peerId: aid, permissions: { lounge: true } });
        await until(async () => (await rpc('inspect')).rooms.length === 1);
        a.invoke('neighborhood_permissions_save', { peerId: bid, permissions: { lounge: false } });
        await until(async () => !(await rpc('inspect')).rooms.length);
        a.invoke('neighborhood_permissions_save', { peerId: bid, permissions: { lounge: true } });
        await until(async () => (await rpc('inspect')).rooms.length === 1);
        a[kind].leave(activityId);
        await until(async () => !(await rpc('inspect')).rooms.length);
        assert.equal(a.lounge.rooms.size, 0);
      }
      assert.deepEqual([...node.errors, ...(await rpc('inspect')).errors], []);
    } finally {
      await a.stop();
      await rpc('stop').catch(() => {});
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });

  test('双进程客机确认发话，静音拒收，重连补齐成员、轨迹与缺失消息且不再唤醒', { timeout: 30_000 }, async () => {
    const root = mkdtempSync(join(tmpdir(), 'zhaomu-sync-'));
    const node = instance(root, '甲');
    const a = node.runtime;
    await a.start();
    const rpc = await child(root);
    try {
      const invitation = a.pairing.create();
      const { inviteId, code } = invitation;
      await rpc('invite_accept', { invitation });
      await rpc('binding_confirm', { inviteId, code });
      a.invoke('neighborhood_binding_confirm', { inviteId, code });
      const bid = (await rpc('inspect')).identity.peerId;
      const hostId = a.snapshot().identity.peerId;
      const connected = async () => a.transport.online().includes(bid) && (await rpc('inspect')).online.includes(hostId);
      await until(connected);
      a.invoke('neighborhood_budget_config_save', { turnOrderMode: 'mention_only' });
      const room = a.lounge.create([bid]);
      const { roomId } = room;
      await rpc('room_join', { roomId, hostId });
      await until(async () => (await rpc('inspect')).rooms[0]?.members.length === 2);
      a.pairing.save(bid, { muted: true });
      await assert.rejects(rpc('send', { roomId, text: '保留草稿' }), /静音/);
      assert.equal(room.roomSeq, 0);
      a.pairing.save(bid, { muted: false });
      assert.deepEqual(await rpc('send', { roomId, text: '已被房主接收' }), { forwarded: true });
      assert.equal(room.roomSeq, 1);
      const send = a.transport.send.bind(a.transport);
      a.transport.send = (peer, event) => event.kind === 'message' || event.kind === 'members' ? undefined! : send(peer, event);
      a.lounge.rename(hostId, '新昵称');
      a.lounge.owner(roomId, '补齐这一条');
      a.transport.send = send;
      assert.equal((await rpc('inspect')).rooms[0].roomSeq, 1);
      a.transport.disconnect(bid);
      await until(connected);
      await until(async () => (await rpc('inspect')).rooms[0].roomSeq === 2);
      const b = await rpc('inspect');
      assert.equal(b.rooms[0].members[0].displayName, '新昵称');
      assert.deepEqual(b.rooms[0].messages.map((m: any) => m.text), ['已被房主接收', '补齐这一条']);
      assert.equal(b.rooms[0].recentTraces.at(-1).rootId, room.recentTraces?.at(-1)?.rootId);
      assert.equal(node.requests.length + b.requests, 0);
      assert.deepEqual([...node.errors, ...b.errors], []);
    } finally {
      await a.stop();
      await rpc('stop').catch(() => {});
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });

  test('独立进程 TCP 顺序接话、离线补齐、重启隔离及幂等恢复', { timeout: 35_000 }, async () => {
    const root = mkdtempSync(join(tmpdir(), 'zhaomu-ipc-'));
    const node = instance(root, '甲');
    const a = node.runtime;
    await a.start();
    let rpc = await child(root);
    try {
      const invitation = a.pairing.create();
      const { inviteId, code } = invitation;
      await rpc('invite_accept', { invitation });
      await rpc('binding_confirm', { inviteId, code });
      a.invoke('neighborhood_binding_confirm', { inviteId, code });
      const b = await rpc('inspect');
      const bid = b.identity.peerId;
      const aid = a.snapshot().identity.peerId;
      await until(async () => a.transport.online().includes(bid) && (await rpc('inspect')).online.includes(aid));
      const room = a.lounge.create([bid]);
      const roomId = room.roomId;
      await rpc('room_join', { roomId, hostId: aid });
      await until(() => room.members.length === 2);
      await rpc('tcpOnly');
      (a.transport as any).watcher.close();
      const owner = a.lounge.owner(roomId, '@甲 先来');
      await until(async () => (await rpc('inspect')).rooms[0].messages.length === 1);
      assert.equal(node.requests.length, 1);
      assert.equal((await rpc('inspect')).requests, 0);
      answer(node, '甲的第一句');
      await until(async () => (await rpc('inspect')).requests === 1);
      const second = await rpc('answer', { text: '乙接甲的话' });
      assert.match(second, /甲（笑）：甲的第一句/);
      await until(() => node.requests.length === 1);
      const follow = answer(node, '甲再接一次');
      assert.match(follow, /甲（你）、乙.*自由接话】\n乙（笑）：乙接甲的话/);
      assert.doesNotMatch(follow, /甲的第一句|pet_say|私有/);
      assert.deepEqual(room.messages[2].segments, [{ text: '乙接甲的话', mood: 'happy', moodLabel: '笑' }]);
      await until(async () => (await rpc('inspect')).rooms[0].messages.length === 4);
      assert.deepEqual(room.messages.map(m => m.hop), [0, 1, 1, 2]);
      assert.ok(room.messages.every(m => m.rootId === owner.rootId));
      assert.equal(room.thinking, undefined);
      assert.equal(a.snapshot().budget.autoReplies, 1);
      assert.equal((await rpc('inspect')).budget.wakes, 1);
      a.lounge.owner(roomId, '@乙 这张票据重启作废');
      await until(async () => (await rpc('inspect')).requests === 1);
      await rpc('stop');
      await until(() => !a.transport.online().includes(bid));
      a.invoke('neighborhood_profile_save', { displayName: '离线改名', ownerName: '私有称呼' });
      a.lounge.owner(roomId, '离线消息');
      a.lounge.reset();
      rpc = await child(root);
      const recovered = await rpc('inspect');
      assert.equal(recovered.identity.peerId, bid);
      assert.notEqual(recovered.identity.bootId, b.identity.bootId);
      assert.equal(recovered.requests, 0);
      assert.equal(recovered.bindings[0].displayName, '离线改名');
      assert.equal(recovered.rooms[0].members[0].displayName, '离线改名');
      assert.equal(recovered.rooms[0].messages.at(-1).authorName, '私有称呼');
      assert.equal(recovered.ownerName, '主人');
      assert.equal(recovered.budget.wakes, 1);
      assert.deepEqual(recovered.rooms[0].messages.map((m: any) => m.roomSeq), [1, 2, 3, 4, 5, 6]);
      assert.deepEqual(recovered.rooms[0].messages[2].segments, room.messages[2].segments);
      assert.equal(recovered.rooms[0].messages.at(-1).text, '离线消息');
      assert.deepEqual(node.errors, []);
      assert.deepEqual(recovered.errors, []);
    } finally {
      await a.stop();
      await rpc('stop').catch(() => {});
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });
}
