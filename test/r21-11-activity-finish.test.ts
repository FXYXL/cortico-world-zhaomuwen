import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { create, defaults } from '../src/index.ts';
import { writeDayPlan } from '../src/life/store.ts';
import { activityHint } from '../src/neighborhood/autonomy.ts';
import { project, type WireEvent } from '../src/neighborhood/protocol.ts';
import type { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { groupActivityTool } from '../src/neighborhood/tools.ts';
import { localParts } from '../src/time.ts';

const eventType = 'companion.neighborhood.event';
const momentType = 'companion.life.moment';
const turnType = 'companion.neighborhood.turn';
type Kind = 'dining' | 'outing';

async function until(ready: () => boolean) {
  for (let i = 0; i < 400 && !ready(); i++) await delay(20);
  assert.ok(ready(), String(ready));
}

async function pair(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'cw-finish-'));
  const worlds: any[] = [];
  t.after(async () => {
    try { await Promise.all(worlds.map(w => w.stop())); }
    finally { rmSync(root, { recursive: true, force: true, maxRetries: 5 }); }
  });

  async function pet(name: string) {
    const dataDir = join(root, name);
    const cfg = { ...defaults(), builtinNeighborhoodEnabled: true, neighborhoodSharedDir: join(root, 'shared'),
      builtinRoomEnabled: true, builtinDiningEnabled: true, builtinOutingEnabled: true, diningCookPace: 'light',
      builtinWardrobeEnabled: true, builtinImggenEnabled: true, builtinLettersEnabled: true, memoryEnabled: true,
      exposeMaintenanceTools: true, screenEnabled: true, webSearchEnabled: true, idleActivitiesEnabled: true,
      lifeEngineEnabled: true, proactiveEnabled: false, quietStart: '00:00', quietEnd: '00:00', sleepStart: '00:00', sleepEnd: '00:00' };
    const world = create({ cfg, dataDir, timezone: 'Asia/Shanghai', botName: name, secret: () => '' } as never) as any;
    const queue: any[] = [], records: any[] = [];
    await world.start({
      pushDeferred: (e: any) => queue.push(e),
      pushEvent: (e: any) => ({ cursor: queue.push(e) }),
      store: { latestCursor: () => records.length, range: () => records },
      log: { info() {}, warn() {}, error() {} },
    });
    worlds.push(world);
    clearInterval(world.timer);
    world.state.sleeping = false;
    const r: NeighborhoodRuntime = world.neighborhood;
    r.invoke('neighborhood_budget_config_save', { turnOrderMode: 'mention_only', maxFollowUpsPerRound: 0,
      autonomy: { activityStepPaceSec: 0, eventNotifyCooldownSec: 45 } });
    return { world, cfg, r, queue, dir: join(dataDir, 'private-companion'), id: r.pairing.store.identity.peerId,
      group: (action: string, args = {}) => groupActivityTool(r, { action, ...args }),
      events: () => queue.filter(e => e.type === eventType),
      bubble: (text: string) => records.push({ cursor: records.length + 1, source: 'desktop-pet',
        senderKey: 'desktop-pet.self', meta: { kind: 'say', beats: [{ text }] } }),
    };
  }

  const a = await pet('小舟'), b = await pet('阿温');
  const card = a.r.pairing.create();
  b.r.pairing.accept(card);
  for (const p of [a, b]) p.r.pairing.confirm(card.inviteId, card.code);
  for (const [p, q] of [[a, b], [b, a]]) {
    p.r.pairing.poll();
    p.r.invoke('neighborhood_permissions_save', { peerId: q.id, permissions: { sharedActivities: true, lounge: true, wake: true } });
    p.r.transport.refreshPresence();
  }
  await until(() => !!a.r.transport.peerStatus(b.id).activityFarewellCap && !!b.r.transport.peerStatus(a.id).activityFarewellCap);

  async function start(kind: Kind) {
    const { activityId } = kind === 'dining'
      ? a.r.dining.create({ peerIds: [b.id], mode: 'cook', dishes: [{ name: '番茄炒蛋' }], ownerJoined: true })
      : a.r.outing.create({ peerIds: [b.id], place: { placeId: 'lantern-fair', name: '花灯集市', theme: 'joy', spots: ['灯廊', '谜台'] }, ownerJoined: true });
    await until(() => b.r[kind].snapshot().invites.some(i => i.activityId === activityId));
    b.r[kind].respond(activityId, true);
    await until(() => !!a.r[kind].active?.participants.some(p => p.peerId === b.id && p.status === 'joined'));
    await a.group(kind === 'dining' ? 'dining_step' : 'outing_depart');
    const binding = { kind, activityId };
    await until(() => !!b.r.lounge.activityRoom(binding) && b.r[kind].active?.stage === (kind === 'dining' ? 'dining' : 'exploring'));
    for (const p of [a, b]) p.queue.length = 0;
    return binding;
  }

  async function turn(kind: Kind) {
    const binding = await start(kind);
    const room = a.r.lounge.activityRoom(binding)!;
    a.r.lounge.owner(room.roomId, '@小舟 要回家了吗？');
    await until(() => a.queue.some(e => e.type === turnType));
    const event = a.queue.find(e => e.type === turnType);
    assert.ok(event.render()?.text);
    a.world.onEventsSettled([event], 'delivered');
    assert.equal(a.r.speaker.activeRoomId, room.roomId);
    return binding.activityId;
  }
  return { a, b, start, turn };
}

for (const kind of ['dining', 'outing'] as const) {
  const dining = kind === 'dining';
  const finish = kind + '_finish';
  const role = dining ? '主厨' : '队长';
  const farewell = dining ? '下次再一起做饭呀！' : '下次还来赏灯呀！';

  test(kind + ' 睡觉可聊时先送收尾再补推，主客均用最终归档，误操作有指引', async t => {
    const { a, b, start } = await pair(t);
    const { date } = localParts(new Date(), 'Asia/Shanghai');
    const plan = { date, source: 'manual' as const, generatedAt: Date.now(), dayType: { id: 'weekday', name: '平日' },
      by: '小舟', title: '闲暇时光', mood: '平静', work: false, changes: [],
      items: [
        { start: '00:00', end: '00:30', activity: '整理', category: 'personal', location: '房间' },
        { start: '00:30', end: '23:59', activity: '看书', category: 'hobby', location: '书桌' },
      ] };
    for (const p of [a, b]) {
      writeDayPlan(p.dir, plan);
      p.world.life.lastSegmentKey = null;
      await p.world.life.tick(new Date(date + 'T00:10:00+08:00'));
    }
    const { activityId } = await start(kind);
    assert.match(activityHint(a.r[kind].active!, a.id), new RegExp(finish + '.*say'));
    for (const args of [{}, { say: farewell }]) {
      await assert.rejects(b.group(finish, args), new RegExp(role + '「小舟」.*' + kind + '_write_note'));
    }
    assert.throws(() => b.r[kind].finish({ activityId, expectedRevision: b.r[kind].active!.revision }),
      new RegExp(role + '「小舟」.*' + kind + '_write_note'));
    for (const p of [a, b]) {
      await p.world.life.tick(new Date(date + 'T00:40:00+08:00'));
      assert.ok(!p.queue.some(e => e.type === momentType));
      const cached = p.world.life.deferredNeighborhood.get(kind + ':' + activityId);
      cached.companion = '栗子';
      if (!dining) cached.placeName = '旧街';
    }
    if (dining) await a.group('dining_add_dish', { dishName: '糖拌西红柿' });
    else await a.group('outing_advance', { spotName: '谜台' });
    await until(() => b.r[kind].active?.revision === a.r[kind].active?.revision);
    b.r.invoke('neighborhood_budget_config_save', { allowLoungeWhileSleeping: true });
    b.world.state.sleeping = true;
    b.queue.length = 0;
    await a.group(finish, { say: '  ' + farewell + '  ' });
    await until(() => b.queue.some(e => e.meta?.reason === 'deferred_' + kind));
    for (const p of [a, b]) {
      const moments = p.queue.filter(e => e.meta?.reason === 'deferred_' + kind);
      assert.equal(moments.length, 1);
      const [moment] = moments;
      assert.match(moment.text, dining ? /番茄炒蛋、糖拌西红柿/ : /花灯集市/);
      assert.equal((moment.meta.deferredDining ?? moment.meta.deferredOuting).companion, '小舟、阿温');
      assert.equal(p.r[kind].entry(activityId)?.publicResult.farewell, farewell);
    }
    const [event] = b.events();
    assert.ok(event && b.queue.indexOf(event) < b.queue.findIndex(e => e.type === momentType));
    const text = event.render().text;
    assert.match(text, new RegExp(role + '小舟.*' + farewell + '.*' + kind + '_write_note'));
    assert.equal(event.render(), null);
    const result = a.r[kind].entry(activityId)!.publicResult;
    const wire = (value?: string) => project({ kind, op: 'result', result: { ...result, farewell: value } } as WireEvent);
    const legacy = wire();
    assert.ok('result' in legacy && typeof legacy.result === 'object' && !('farewell' in legacy.result));
    assert.throws(() => wire('🍒'.repeat(301)), /300/);
    assert.throws(() => wire('file:///private.txt'), /路径/);
    a.r.transport.send(b.id, wire(farewell));
    b.r.transport.scan();
    assert.equal(b.events().length, 1);
  });

  test(kind + ' 睡眠免打扰，撞忙后私聊轮末立即重试，连续终态不受冷却影响', async t => {
    const { a, b, start } = await pair(t);
    const { activityId } = await start(kind);
    b.r.invoke('neighborhood_budget_config_save', { allowLoungeWhileSleeping: false });
    b.world.state.sleeping = true;
    await a.group(finish, { say: '🍒'.repeat(500) });
    await until(() => !!b.r[kind].entry(activityId));
    assert.equal(b.events().length, 0);
    b.world.state.sleeping = false;
    b.r.autonomy.flush();
    b.r.privateTurn = true;
    const [blocked] = b.events();
    assert.equal(blocked.render(), null);
    assert.ok(b.r.autonomy.status().pendingEvents);
    b.world.onTurnEnded();
    assert.equal(b.events().length, 2);
    assert.ok(b.events()[1].render().text.includes('🍒'.repeat(300)));
    const result = b.r[kind].entry(activityId)!.publicResult;
    assert.equal(result.farewell, '🍒'.repeat(300));
    b.r.autonomy.activityFinished(a.id, kind, result);
    assert.match(b.events()[2].render().text, /write_note/);
    for (const title of ['雪夜', '清晨']) {
      b.r.autonomy.activityClosed(a.id, kind, title);
      assert.ok(b.events().at(-1).render().text.includes(title));
    }
  });

  for (const before of [true, false]) {
    test(kind + (before ? ' 收尾前' : ' 关房后') + '同轮公开气泡只同步一次，重发不重结算', async t => {
      const { a, b, turn } = await pair(t);
      const activityId = await turn(kind);
      const notify = t.mock.method(b.r.autonomy, 'activityFinished');
      if (before) a.bubble(farewell);
      await a.group(finish);
      assert.equal(a.r[kind].active, null);
      await until(() => !!b.r[kind].entry(activityId));
      assert.equal(b.r[kind].entry(activityId)?.publicResult.farewell, before ? farewell : undefined);
      if (!before) a.bubble(farewell);
      a.world.onTurnEnded();
      a.world.onTurnEnded();
      await until(() => !!b.r[kind].entry(activityId)?.publicResult.farewell);
      a.r.transport.send(b.id, { kind, op: 'farewell', activityId, farewell: '重复告别' });
      b.r.transport.scan();
      for (const p of [a, b]) {
        assert.equal(p.r[kind].list().length, 1);
        assert.equal(p.r[kind].entry(activityId)?.publicResult.farewell, farewell);
      }
      assert.equal(notify.mock.callCount(), 1);
      const text = b.events().map(e => e.render()?.text).join('\n');
      assert.equal(text.split(farewell).length, 2);
      assert.doesNotMatch(text, /重复告别/);
    });
  }

  test(kind + ' 关房后混入私聊不会转发本机气泡', async t => {
    const { a, b, turn } = await pair(t);
    const activityId = await turn(kind);
    await a.group(finish);
    a.world.onEventsSettled([{ type: 'companion.life.moment', source: a.world.id }], 'delivered');
    a.bubble('只在本机说');
    a.world.onTurnEnded();
    await until(() => !!b.r[kind].entry(activityId));
    assert.equal(a.r[kind].entry(activityId)?.publicResult.farewell, undefined);
    assert.equal(b.r[kind].entry(activityId)?.publicResult.farewell, undefined);
  });

  test(kind + ' 显式告别优先，审核前不归档，关房后不覆盖', async t => {
    const { a, b, turn } = await pair(t);
    const activityId = await turn(kind);
    a.bubble('先尝一口');
    a.r.pairing.save(b.id, { publishMode: 'manual_confirm' });
    assert.match(await a.group(finish, { say: farewell }), /待审核/);
    assert.equal(a.r[kind].entry(activityId), undefined);
    assert.equal(b.r[kind].entry(activityId), undefined);
    const draft = a.r.speaker.drafts.find(row => row.text === farewell)!;
    await a.r.invoke('neighborhood_draft_approve', { grantId: draft.grantId });
    a.bubble('稍后再聊');
    a.world.onTurnEnded();
    await until(() => !!b.r[kind].entry(activityId));
    assert.equal(b.r[kind].entry(activityId)?.publicResult.farewell, farewell);
    assert.equal(b.events().length, 1);
    assert.match(b.events()[0].render().text, new RegExp(farewell));
  });

  test(kind + ' 关房后改为人工审核，不自动补发气泡', async t => {
    const { a, b, turn } = await pair(t);
    const activityId = await turn(kind);
    await a.group(finish);
    a.r.pairing.save(b.id, { publishMode: 'manual_confirm' });
    a.bubble(farewell);
    a.world.onTurnEnded();
    await until(() => !!b.r[kind].entry(activityId));
    assert.equal(a.r[kind].entry(activityId)?.publicResult.farewell, undefined);
    assert.equal(b.r[kind].entry(activityId)?.publicResult.farewell, undefined);
  });
}

test('普通动态撞忙回队没有脏冷却，成功推送后才冷却，关闭邻里保留二十个工具', async t => {
  const { a, b } = await pair(t);
  assert.equal(a.world.tools().length, 23);
  a.cfg.builtinNeighborhoodEnabled = false;
  assert.equal(a.world.tools().length, 20);
  a.cfg.builtinNeighborhoodEnabled = true;
  const send = () => b.r.autonomy.visitLeave(a.id, { role: 'guest_left', visitId: a.id, displayName: '小舟', roomName: '小屋' });
  send();
  b.r.privateTurn = true;
  assert.equal(b.events()[0].render(), null);
  b.r.privateTurn = false;
  b.r.autonomy.flush();
  assert.match(b.events()[1].render().text, /小舟/);
  send();
  assert.equal(b.events().length, 2);
  b.r.autonomy.flush(Date.now() + 46_000);
  assert.match(b.events()[2].render().text, /小舟/);
});
