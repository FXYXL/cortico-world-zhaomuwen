import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { create, defaults } from '../src/index.ts';
import { groupHistory, readHistory } from '../src/activity-history.ts';
import { TOOL_SPECS } from '../src/tools.ts';
import { readDiningState, writeDiningState } from '../src/dining/store.ts';
import { readOutingState, writeOutingState } from '../src/outing/store.ts';
import { writeDayPlan } from '../src/life/store.ts';
import { localParts } from '../src/time.ts';
import { outingTimePhaseLabel, resolveOutingTimePhase } from '../src/outing/service.ts';
import { describeSharedOutingSpot } from '../src/neighborhood/sensory.ts';
import { groupActivityTool, neighborhoodTool } from '../src/neighborhood/tools.ts';
import { diningActionInput, fridgeNote, mailContent, maxDiningActions, maxOutingActions, outingAction,
  outingText, plain, project, speech, visitNote } from '../src/neighborhood/protocol.ts';
import type { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { PUBLIC_OUTING_PLACES, type SharedOutingSession } from '../src/neighborhood/shared-types.ts';
import { saveGalleryImage } from '../src/studio/imggen-store.ts';

const long = '晴'.repeat(200);
const title = '花'.repeat(60);
const reflection = '🍒'.repeat(600);

test('同游放行日常标点，先校验字数，再拦截定位、门牌、路径、密钥和邀请卡', () => {
  for (const s of ['走这么快干嘛啦~包工头还要向监考官报告呢~小笨猫...哎，不是说你们这些猫啦..',
    '等 3、5 分钟：好呀；1+2=3; 50%... :) 🐾', '12:30，3.14，12345', long]) assert.equal(outingText(s, 200), s);
  for (const s of ['-31.1234，121.4567', '31.123 -121.123', '幸福路28号', '三栋二单元', '123456',
    '../tmp', '..\\tmp', 'C:\\private', '/abc/def', 'file://home', 'gallery_id', 'token=abc',
    'a'.repeat(28), 'API Key: xyz', 'sk-abcdefghijklmnop', '{"inviteId":"x","token":"y","code":"z"}']) {
    assert.throws(() => outingText(s, 200), s);
  }
  assert.throws(() => outingText(long + '定位', 200), /不超过200字的纯文本/);
});

test('两类动作、串门、冰箱、信件、气泡和中途加入的字数边界按码点计算', () => {
  const row = { action: 'custom' as const, peerId: randomUUID(), at: Date.now(), revision: 1, note: long, customLabel: '揉'.repeat(40) };
  for (const check of [outingAction, diningActionInput]) {
    assert.equal(check(row).note, long);
    assert.throws(() => check({ ...row, note: long + '啊' }));
    assert.throws(() => check({ ...row, customLabel: row.customLabel + '呀' }));
  }
  assert.equal(visitNote(long).note, long);
  assert.equal(fridgeNote(long), long);
  for (const check of [fridgeNote, visitNote]) assert.throws(() => check(long + '多'));
  const mail = { kind: 'note', id: randomUUID(), paper: 'cream', seal: 'star', title, body: reflection, createdAt: Date.now() } as const;
  assert.equal(mailContent(mail).body, reflection);
  assert.throws(() => mailContent({ ...mail, body: reflection + '啊' }));
  const words = '猫'.repeat(500);
  assert.equal(speech(words, [{ text: words }]).text, words);
  assert.throws(() => speech(words + '!'));
  assert.throws(() => plain(words));
  const joinEvent = { kind: 'activity_control', activity: 'outing', op: 'owner_join', requestId: randomUUID(),
    activityId: randomUUID(), text: '风'.repeat(240) } as const;
  assert.deepEqual(project(joinEvent), joinEvent);
  assert.throws(() => project({ ...joinEvent, text: joinEvent.text + '呀' }));
  for (const name of ['companion_group_activity', 'companion_neighborhood', 'companion_lounge_publish']) {
    const properties = (TOOL_SPECS.find(s => s.name === name)!.parameters as any).properties;
    assert.equal((properties.say ?? properties.text).maxLength, 500);
  }
});

async function until(ready: () => boolean) {
  for (let i = 0; i < 350 && !ready(); i++) await delay(20);
  assert.ok(ready(), String(ready));
}

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'cw-r218-'));
  const worlds = new Set<any>();
  t.after(async () => {
    try { await Promise.all([...worlds].map(w => w.stop())); }
    finally { rmSync(root, { recursive: true, force: true, maxRetries: 5 }); }
  });
  async function pet(name: string, enabled = true) {
    const cfg = { ...defaults(), builtinNeighborhoodEnabled: enabled, neighborhoodSharedDir: join(root, 'shared'),
      builtinDiningEnabled: true, builtinOutingEnabled: true, builtinRoomEnabled: true, builtinWardrobeEnabled: true,
      builtinImggenEnabled: true, builtinLettersEnabled: true, memoryEnabled: true, exposeMaintenanceTools: true,
      screenEnabled: true, webSearchEnabled: true, lifeEngineEnabled: true, idleActivitiesEnabled: true,
      quietStart: '00:00', quietEnd: '00:00', sleepStart: '00:00', sleepEnd: '00:00', proactiveEnabled: false };
    const dataDir = join(root, name), dir = join(dataDir, 'private-companion');
    const world = create({ cfg, dataDir, timezone: 'Asia/Shanghai', botName: name, secret: () => '' } as never) as any;
    const queue: any[] = [];
    const pushed: any[] = [];
    await world.start({
      pushDeferred: (e: any) => queue.push(e),
      pushEvent: (e: any) => { pushed.push(e); return { cursor: pushed.length }; },
      store: { latestCursor: () => 0, range: () => [] }, log: { info() {}, warn() {}, error() {} },
    });
    worlds.add(world);
    clearInterval(world.timer);
    world.state.sleeping = false;
    const r: NeighborhoodRuntime = world.neighborhood;
    r?.invoke('neighborhood_budget_config_save', { autonomy: { activityStepPaceSec: 0, eventNotifyCooldownSec: 0 } });
    return { world, cfg, dir, r, id: r?.pairing.store.identity.peerId, queue, pushed,
      call: (name: string, action: string, args = {}) => world.tools().find((s: any) => s.name === 'companion_' + name).handler({ action, ...args }),
      group: (action: string, args = {}) => groupActivityTool(r, { action, ...args }),
      notices: () => queue.splice(0).filter(e => e.type === 'companion.neighborhood.event').map(e => e.render()?.text).filter(Boolean).join('\n'),
      async stop() { await world.stop(); worlds.delete(world); } };
  }
  async function pair() {
    const a = await pet('小雪'), b = await pet('猫猫');
    const card = a.r.pairing.create();
    b.r.pairing.accept(card);
    for (const p of [a, b]) p.r.pairing.confirm(card.inviteId, card.code);
    a.r.pairing.poll();
    b.r.pairing.poll();
    for (const [p, q] of [[a, b], [b, a]]) {
      p.r.invoke('neighborhood_permissions_save', { peerId: q.id, permissions: { sharedActivities: true, sharedFridge: true, lounge: true, wake: true } });
      p.r.transport.refreshPresence();
    }
    await until(() => a.r.transport.peerStatus(b.id).online && b.r.transport.peerStatus(a.id).online);
    async function start(kind: 'outing' | 'dining') {
      await a.group(kind + '_create', { peerId: b.id, title: '小队' + kind, mode: 'delivery', dishes: ['番茄炒蛋'],
        deliveryNote: long, placeName: kind === 'outing' ? PUBLIC_OUTING_PLACES[0].name : title });
      const activityId = a.r[kind].active!.activityId;
      await until(() => b.r[kind].snapshot().invites.some(i => i.activityId === activityId));
      await b.group(kind + '_accept', { activityId });
      await until(() => a.r[kind].active?.participants.filter(p => p.status === 'joined').length === 2);
      await a.group(kind === 'outing' ? 'outing_depart' : 'dining_step');
      await until(() => b.r[kind].active?.stage === (kind === 'outing' ? 'exploring' : 'dining'));
      return activityId;
    }
    return { a, b, start };
  }
  return { pet, pair };
}

test('32 位成员、48 条中文长附言、六站或六道菜，投影及带长度前缀的加密信封均低于 64 KiB', async t => {
  const { a, b } = await fixture(t).pair();
  assert.equal(maxOutingActions, 48);
  assert.equal(maxDiningActions, 48);
  const now = Date.now();
  const participants = Array.from({ length: 32 }, (_, i) => ({
    peerId: i === 0 ? a.id : i === 1 ? b.id : randomUUID(), displayName: '小猫' + i, status: 'joined' as const,
  }));
  const actions = Array.from({ length: 48 }, (_, i) => ({
    revision: i + 7, at: now, peerId: participants[i % 32].peerId, actorName: participants[i % 32].displayName,
    actorRole: 'companion' as const, action: 'custom' as const, customLabel: '揉'.repeat(40), note: long,
  }));
  const common = { participants, actions, revision: 55, activityId: randomUUID(), title, createdAt: now };
  const spots = Array.from({ length: 6 }, (_, i) => '木桥' + i);
  const outing: SharedOutingSession = { ...common, leaderId: a.id, leaderName: '小雪', stage: 'exploring',
    place: { ...PUBLIC_OUTING_PLACES[0], spots }, votes: [], keepsakes: [],
    visited: spots.map((spotName, i) => ({ spotName, revision: i + 1, at: now, moment: long })) };
  for (const payload of [
    project({ kind: 'outing', op: 'state', session: outing }),
    project({ kind: 'dining', op: 'state', session: { ...common, hostId: a.id, hostName: '小雪', stage: 'dining',
      mode: 'delivery', deliveryNote: long, placeName: title, dishes: spots.map(name => ({ name })) } }),
  ]) {
    const size = Buffer.byteLength(JSON.stringify(payload));
    const packet = a.r.pairing.seal(b.id, 1, payload);
    const bytes = Buffer.byteLength(JSON.stringify(packet)) + 4;
    assert.ok(size < 65536 && bytes < 65536, JSON.stringify({ size, bytes, kind: payload.kind }));
    assert.deepEqual(b.r.pairing.open(packet), JSON.parse(JSON.stringify(payload)));
  }
  const snapshot = a.r.snapshot();
  snapshot.outing.active = outing;
  snapshot.mails = Array.from({ length: 80 }, () => ({
    id: randomUUID(), fromPeerId: a.id, fromName: '小雪', toPeerId: b.id, toName: '猫猫',
    direction: 'out', kind: 'note', title, body: reflection, paper: 'cream', seal: 'star', createdAt: now,
  }));
  const frames: string[] = [];
  const mock = t.mock.method(a.r, 'snapshot', () => structuredClone(snapshot));
  const dispose = a.r.stream('life', { send: text => frames.push(text) });
  dispose?.();
  mock.mock.restore();
  assert.ok(frames.length && frames.every(data => Buffer.byteLength(data) < 65536));
  assert.equal(outing.actions.length, 48);
  const hour = [4, 5, 8, 9, 11, 12, 16, 17, 18, 19];
  assert.deepEqual(hour.map(outingTimePhaseLabel), ['夜晚', '清晨', '清晨', '上午', '上午', '午后', '午后', '黄昏', '黄昏', '夜晚']);
  assert.equal(resolveOutingTimePhase(10), 'morning');
  outing.visited.at(-1)!.at = Date.parse('2026-01-01T10:00:00+08:00');
  assert.match(describeSharedOutingSpot(outing), /上午/);
});

test('主人定向动作与投票各播报一次，收尾审核通过后才保存感想，客机首次归档通知且重发只补回执', async t => {
  const { a, b, start } = await fixture(t).pair();
  const activityId = await start('outing');
  await a.r.invoke('neighborhood_outing_owner_join', { activityId, text: '来'.repeat(240) });
  const room = a.r.lounge.activityRoom({ kind: 'outing', activityId })!;
  const before = room.roomSeq;
  const act = (fields: object) => a.r.invoke('neighborhood_outing_action',
    { actorRole: 'owner', activityId, expectedRevision: a.r.outing.active!.revision, ...fields });
  await act({ action: 'custom', customLabel: '捏捏猫猫的脸', targetPeerId: b.id, note: '等等啦~' });
  assert.equal(room.roomSeq, before + 1);
  assert.deepEqual(room.messages.at(-1)?.mentionPeerIds, [b.id]);
  assert.match(room.messages.at(-1)!.text, /对@猫猫 捏捏猫猫的脸：“等等啦~”/);
  const targetSpot = a.r.outing.active!.place.spots[1];
  await act({ action: 'vote_spot', targetSpot });
  assert.equal(room.roomSeq, before + 2);
  assert.ok(room.messages.at(-1)?.text.includes(targetSpot));
  assert.equal(room.messages.at(-1)?.mentionPeerIds, undefined);
  const status = await a.group('status');
  assert.doesNotMatch(status, /同游地标|小灶推荐/);
  await a.group('outing_advance', { spotName: targetSpot, moment: long, keepsakeName: '贝壳', keepsakeStory: long });
  await a.group('outing_add_moment', { moment: long });
  const finish = t.mock.method(b.r.autonomy, 'activityFinished');
  a.r.pairing.save(b.id, { publishMode: 'manual_confirm' });
  assert.match(await a.group('outing_finish', { say: '海'.repeat(500), myNote: reflection }), /待审核/);
  assert.equal(a.r.outing.entry(activityId), undefined);
  const draft = a.r.speaker.drafts.find(d => d.text === '海'.repeat(500))!;
  await a.r.invoke('neighborhood_draft_approve', { grantId: draft.grantId });
  assert.equal(a.r.outing.entry(activityId)?.myNote, reflection);
  await until(() => !!b.r.outing.entry(activityId));
  assert.equal(b.r.outing.entry(activityId)?.myNote, '');
  assert.equal(finish.mock.callCount(), 1);
  const result = a.r.outing.entry(activityId)!.publicResult;
  assert.equal(result.visited.at(-1)?.notes?.[0].text, long);
  assert.equal(result.keepsakes[0].story, long);
  a.r.transport.send(b.id, { kind: 'outing', op: 'result', result });
  b.r.transport.scan();
  assert.equal(finish.mock.callCount(), 1);
  b.r.autonomy.flush();
  assert.match(b.notices(), /队长.*小队outing.*手账已存入本机.*贝壳.*outing_write_note/);
  const catalog = a.r.outingCatalog().places;
  const idle = await a.group('status');
  const landmarks = idle.split('同游地标：')[1].split('（共 ')[0].split('、');
  assert.equal(landmarks.length, 10);
  assert.ok(catalog.some(p => p.usage === 'market'));
  assert.ok(!catalog.some(p => p.usage === 'market' && landmarks.includes(p.name)));
  const snap = a.r.outing.snapshot();
  assert.ok(snap.noticeAt && snap.notice);
  assert.ok((await a.group('status')).includes(snap.notice!));
  for (const noticeAt of [undefined, Date.now() - 31 * 60_000]) {
    const mock = t.mock.method(a.r.outing, 'snapshot', () => ({ ...snap, noticeAt }));
    assert.ok(!(await a.group('status')).includes(snap.notice!));
    mock.mock.restore();
  }
});

test('共厨收尾直接评分写感想，客机可单独打分，重复结果不会重复通知', async t => {
  const { a, b, start } = await fixture(t).pair();
  const activityId = await start('dining');
  assert.equal(b.r.dining.active?.deliveryNote, long);
  assert.equal(b.r.dining.active?.placeName, title);
  const finish = t.mock.method(b.r.autonomy, 'activityFinished');
  await assert.rejects(a.group('dining_finish', { rating: 6 }), /1 至 5/);
  await assert.rejects(a.group('dining_finish', { myNote: reflection + '啊' }), /600/);
  assert.match(await a.group('dining_finish', { note: long, rating: 5 }), /感想.*5 星/);
  const entry = a.r.dining.entry(activityId)!;
  assert.equal(entry.myNote, long);
  assert.equal(entry.myRating, 5);
  await until(() => !!b.r.dining.entry(activityId));
  assert.equal(b.r.dining.entry(activityId)?.myRating, undefined);
  a.r.transport.send(b.id, { kind: 'dining', op: 'result', result: entry.publicResult });
  b.r.transport.scan();
  assert.equal(finish.mock.callCount(), 1);
  assert.match(b.notices(), /主厨.*小队dining.*食记已存入本机.*番茄炒蛋.*dining_write_note.*rating=5/);
  await b.group('dining_write_note', { activityId, rating: 3 });
  await b.group('dining_write_note', { activityId, myNote: reflection });
  assert.equal(b.r.dining.entry(activityId)?.myRating, 3);
  assert.equal(b.r.dining.entry(activityId)?.myNote, reflection);
  assert.ok(b.r.dining.snapshot().noticeAt);
});

test('解散通知仅在实际关闭时产生，重新开局清空旧通知，未写感想的回执指向本次记录', async t => {
  const { a, b, start } = await fixture(t).pair();
  const close = t.mock.method(b.r.autonomy, 'activityClosed');
  for (const kind of ['outing', 'dining'] as const) {
    const id = await start(kind);
    a.r[kind].leave(id);
    await until(() => !b.r[kind].active);
    a.r.transport.send(b.id, { kind, op: 'close', activityId: id });
    b.r.transport.scan();
    assert.match(b.notices(), /已取消或结束《小队/);
    const activityId = await start(kind);
    assert.equal(a.r[kind].snapshot().noticeAt, undefined);
    const reply = await a.group(kind + '_finish');
    assert.ok(reply.includes(kind + '_write_note') && reply.includes(activityId));
    if (kind === 'dining') assert.match(reply, /rating=5/);
    await until(() => !!b.r[kind].entry(activityId));
  }
  assert.equal(close.mock.callCount(), 2);
});

test('同日改期补日期，共享冰箱在线终态与取消回执，本机发图无重复收录提示', async t => {
  const { a, b } = await fixture(t).pair();
  const date = new Date().toISOString().slice(0, 10);
  const plan = a.r.plans.propose({ date, title, kind: 'outing', detail: '星'.repeat(300), startHm: '15:00', endHm: '16:00', peerIds: [b.id] });
  await until(() => !!b.r.plans.list().length);
  const args = { action: 'plan_rsvp', planId: plan.planId, proposedStartHm: '17:00', proposedEndHm: '18:00', rsvpStatus: 'reschedule', note: long };
  assert.ok((await neighborhoodTool(b.r, args)).includes(date + ' 17:00–18:00'));
  await until(() => a.r.plans.list()[0].members.some(m => m.proposedDate === date));
  assert.match(a.notices(), /建议改到 .*17:00–18:00/);
  const direct = b.r.plans.rsvp({ planId: plan.planId, status: 'reschedule', proposedStartHm: '18:00', proposedEndHm: '19:00' });
  assert.equal(direct.members.find(m => m.peerId === b.id)?.proposedDate, date);
  await until(() => !!a.r.fridge.snapshot().sharedPeers.length);
  await a.call('dining', 'shop', { dish: '番茄炒蛋' });
  await neighborhoodTool(a.r, { action: 'fridge_offer', ingredientName: '鸡蛋', quantity: 1, note: long });
  await until(() => !!b.r.fridge.snapshot().peerOffers.length);
  const offerId = b.r.fridge.snapshot().peerOffers[0].offerId;
  const available = b.r.fridge.snapshot();
  const taken = await neighborhoodTool(b.r, { action: 'fridge_take', offerId });
  assert.match(taken, /已从 小雪 的共享冰箱领走「鸡蛋 × 1 份」并放入本机冰箱/);
  assert.doesNotMatch(taken, /等待/);
  const transfer = b.r.fridge.snapshot().transfers[0];
  t.mock.method(b.r.fridge, 'take', () => ({ ...transfer, status: 'reserved' }));
  t.mock.method(b.r.fridge, 'snapshot', () => available);
  t.mock.method(b.r.fridge, 'transfer', () => ({ ...transfer, status: 'cancelled', reason: '余量不足' }));
  assert.match(await neighborhoodTool(b.r, { action: 'fridge_take', offerId }), /已取消.*余量不足/);

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const photo = saveGalleryImage(a.dir, png, 'png', {
    category: 'photo', prompt: '本机发图', composedPrompt: '本机发图', keywords: {}, props: [], characters: [], outfits: [],
    model: 'local', backend: 'local', source: 'panel', refCount: 0, profileName: '本机', profileId: 'local', scene: '客厅',
  });
  const galleryId = photo.record.id;
  const room = a.r.invoke('neighborhood_room_create', {}) as any;
  await a.r.invoke('neighborhood_send', { roomId: room.roomId, text: '拍立得', images: [{ kind: 'gallery', galleryId }] });
  const msg = a.r.lounge.rooms.get(room.roomId)!.messages.at(-1)!;
  for (const mediaId of [galleryId, msg.images![0].mediaId]) {
    assert.match((await a.r.saveOriginal({ mediaId })).note, /自己的本机相册.*不用重复收录/);
  }
  msg.images!.push({ ...msg.images![0], mediaId: 'b'.repeat(64), sourcePeerId: a.id });
  const turn = a.queue.find(e => e.type === 'companion.neighborhood.turn');
  const prompt = turn.render().text;
  assert.match(prompt, /拍立得/);
  assert.doesNotMatch(prompt, /media_save/);
});

test('两本记录按日期倒序分页、按编号精读，关闭邻里后同目录无泄露且再次开启仍能读取', async t => {
  const { pet, pair } = fixture(t);
  const { a, b, start } = await pair();
  assert.equal(a.world.tools().length, 23);
  await a.call('outing', 'go', { place: '猫咪书咖' });
  await a.call('outing', 'wander', { note: '蓝色书签' });
  await a.call('outing', 'home', { note: '书架', postcard: '独行明信片' });
  await a.call('dining', 'eat', { mode: 'delivery', dish: '拍黄瓜' });
  await a.call('dining', 'finish', { note: '清脆爽口', postcard: '独食明信片', rating: 4 });
  const os = readOutingState(a.dir), ds = readDiningState(a.dir);
  assert.ok(os.trips[0] && ds.meals[0]);
  const base = Date.parse('2025-10-01T12:00:00+08:00');
  const dates = Array.from({ length: 7 }, (_, i) => ({
    id: randomUUID(), date: '2025-10-0' + (i + 1), endedAt: base + i * 86400000, starred: i === 2,
  }));
  writeOutingState(a.dir, { ...os, trips: dates.map(d => ({ ...os.trips[0], ...d, postcard: '独行明信片\n' + long })) });
  writeDiningState(a.dir, { ...ds, meals: dates.map(d => ({ ...ds.meals[0], ...d, postcard: '独食明信片\n' + long })) });
  const trip = await start('outing');
  await a.group('outing_add_moment', { moment: '站点补记' });
  await a.group('outing_action', { outingAction: 'find_keepsake', keepsakeName: '海边蓝宝石', keepsakeStory: '贝壳里的星星' });
  await a.group('outing_finish', { myNote: '珍贵记忆' });
  await until(() => !!b.r.outing.entry(trip));
  const meal = await start('dining');
  await a.group('dining_finish', { myNote: '珍贵记忆', rating: 4 });
  await until(() => !!b.r.dining.entry(meal));
  const copied = a.r.outing.entry(trip)!;
  const sameName = { peerId: randomUUID(), displayName: '猫猫', status: 'joined' as const };
  copied.publicResult.participants.push(sameName);
  const history = groupHistory(copied, 'Asia/Shanghai', a.id);
  assert.ok(history.title.includes(b.id) && history.title.includes(sameName.peerId));
  for (const invalid of [{ limit: 0 }, { limit: 51 }, { offset: -1 }, { from: '2025-02-30' }, { scope: 'other' }]) {
    assert.throws(() => readHistory('漫游手账', [history], invalid));
  }
  const queries = [['outing', 'journal', trip], ['dining', 'diary', meal]] as const;
  for (const [tool, action, id] of queries) {
    const read = (opts = {}) => a.call(tool, action, opts);
    const output = await read();
    const lines = output.split('\n');
    assert.equal(lines.length, 7);
    assert.match(lines[0], /共 8 篇.*1–6/);
    assert.match(lines[1], /多宠(同游|聚餐) · 猫猫/);
    assert.ok(lines[1].includes(id) && lines[2].includes(dates[6].id));
    for (const line of lines.slice(1)) assert.ok(Array.from(line.split('｜')[1] ?? '').length <= 45);
    assert.match(await read({ limit: 2, offset: 6 }), /当前展示 7–8/);
    assert.match(await read({ scope: 'solo', from: dates[1].date, to: dates[3].date, starredOnly: true }), /共 1 篇.*\n★2025-10-03/);
    assert.match(await read({ scope: 'group', query: '猫猫' }), /共 1 篇/);
    assert.match(await read({ query: '珍贵记忆' }), /共 1 篇/);
    assert.match(await read({ query: '明信片' }), /共 7 篇/);
    assert.match(await read({ id: dates[2].id }), /明信片/);
    const detail = await read({ id });
    assert.match(detail, /猫猫.*[\s\S]*照片：0 张[\s\S]*本机感想：珍贵记忆/);
    if (tool === 'outing') {
      assert.match(detail, /站点补记[\s\S]*海边蓝宝石[\s\S]*贝壳里的星星/);
      assert.match(await read({ query: '蓝宝石' }), /共 1 篇/);
    } else assert.match(detail, /番茄炒蛋[\s\S]*评分：4\/5/);
    assert.match(await read({ id, scope: 'solo' }), /未找到/);
  }
  await a.stop();
  const solo = await pet('小雪', false);
  assert.equal(solo.world.tools().length, 20);
  assert.equal(solo.world.neighborhood, undefined);
  for (const [tool, action, id] of queries) {
    assert.match(await solo.call(tool, action, { scope: 'group' }), /共 0 篇/);
    assert.match(await solo.call(tool, action, { id }), /未找到/);
    assert.doesNotMatch(await solo.call(tool, action, { limit: 50 }), /多宠|猫猫|珍贵记忆|蓝宝石/);
  }
  await solo.stop();
  const restored = await pet('小雪');
  for (const [tool, action, id] of queries) assert.match(await restored.call(tool, action, { id }), /珍贵记忆/);
});

test('收饭动态明确引导 lounge_chat 道谢与 pet_say 边界，且多宠同游/共厨结束后自动补推被挡住的自然日程提醒', async t => {
  const { a, b, start } = await fixture(t).pair();
  // 1. 收到邻居热乎捎饭时，应同时提示 fridge_eat_meal、lounge_chat 去客厅道谢及 pet_say 仅本机边界
  await neighborhoodTool(a.r, { action: 'fridge_share_meal', peerName: '猫猫', dishName: '桂花酒酿小圆子', note: '趁热吃呀' });
  await until(() => b.r.fridge.uneatenMeals().some(m => m.dishName === '桂花酒酿小圆子'));
  const mealNotice = b.notices();
  assert.match(mealNotice, /桂花酒酿小圆子/);
  assert.match(mealNotice, /fridge_eat_meal/);
  assert.match(mealNotice, /lounge_chat/);
  assert.match(mealNotice, /pet_say 仅在本机桌面冒泡给主人看/);

  // 2. 多宠同游与共厨期间挡住的自然日程切换，在返程/收桌后应为主机和客机分别温和补推
  const now = new Date();
  const { date } = localParts(now, 'Asia/Shanghai');
  const plan = {
    date,
    dayType: { id: 'weekday', name: '平日', emoji: '☀️' },
    source: 'ai' as const,
    generatedAt: now.getTime(),
    items: [
      { start: '00:00', end: '00:30', activity: '早晨整理', category: 'personal', location: '房间' },
      { start: '00:30', end: '23:59', activity: '安静看会儿书', category: 'hobby', location: '书桌' },
    ],
  };
  for (const p of [a, b]) {
    writeDayPlan(p.dir, plan);
    p.world.life.lastSegmentKey = null;
    // 冷启动基线落在第一段 00:10
    await p.world.life.tick(new Date(`${date}T00:10:00+08:00`));
    p.pushed.splice(0);
  }

  // 多宠同游进行中：跨段到 00:40 应被暂缓不打断
  await start('outing');
  for (const p of [a, b]) {
    await p.world.life.tick(new Date(`${date}T00:40:00+08:00`));
    assert.equal(p.pushed.filter((e: any) => e.type === 'companion.life.moment').length, 0);
  }
  await a.group('outing_finish', { myNote: '慢游很开心' });
  await until(() => a.pushed.some((e: any) => e.type === 'companion.life.moment' && e.meta?.reason === 'deferred_outing'));
  await until(() => b.pushed.some((e: any) => e.type === 'companion.life.moment' && e.meta?.reason === 'deferred_outing'));
  assert.match(a.pushed.find((e: any) => e.meta?.reason === 'deferred_outing').text, /安静看会儿书/);
  assert.match(b.pushed.find((e: any) => e.meta?.reason === 'deferred_outing').text, /安静看会儿书/);

  // 多宠共厨进行中：重置基线再次跨段，收桌后同样为主客双方补推
  for (const p of [a, b]) {
    p.world.life.lastSegmentKey = null;
    await p.world.life.tick(new Date(`${date}T00:10:00+08:00`));
    p.pushed.splice(0);
  }
  await start('dining');
  for (const p of [a, b]) {
    await p.world.life.tick(new Date(`${date}T00:40:00+08:00`));
    assert.equal(p.pushed.filter((e: any) => e.type === 'companion.life.moment').length, 0);
  }
  await a.group('dining_finish', { myNote: '这顿饭真香', rating: 5 });
  await until(() => a.pushed.some((e: any) => e.type === 'companion.life.moment' && e.meta?.reason === 'deferred_dining'));
  await until(() => b.pushed.some((e: any) => e.type === 'companion.life.moment' && e.meta?.reason === 'deferred_dining'));
  assert.match(a.pushed.find((e: any) => e.meta?.reason === 'deferred_dining').text, /安静看会儿书/);
  assert.match(b.pushed.find((e: any) => e.meta?.reason === 'deferred_dining').text, /安静看会儿书/);
});

test('红邮筒收信不剧透正文且带直达 ID、replyTo 自动推导收件人、全插件列表分页防护与全文出口完备', async t => {
  const { a, b } = await fixture(t).pair();
  for (const [p, q] of [[a, b], [b, a]]) {
    p.r.invoke('neighborhood_permissions_save', { peerId: q.id, permissions: { mail: true, gift: true, visit: true, sharedFridge: true, sharedActivities: true, lounge: true, wake: true } });
    p.r.transport.refreshPresence();
  }
  await until(() => a.r.transport.peerStatus(b.id).online && b.r.transport.peerStatus(a.id).online);

  // 1. 红邮筒寄信（含伴手礼）：收信通知绝不剧透正文，直接带 mailId 与 giftId；回信只传 replyTo 自动推收件人
  const secretSentence = '绝不能提前在通知里剧透的秘密小纸条正文';
  await neighborhoodTool(a.r, { action: 'mail_send', peerName: '猫猫', mailKind: 'gift', giftCode: 'hot_milk', title: '冬日热牛奶', body: secretSentence });
  await until(() => b.r.mailbox.snapshot().mails.some(m => m.direction === 'in' && m.title === '冬日热牛奶'));
  const incomingMail = b.r.mailbox.snapshot().mails.find(m => m.direction === 'in' && m.title === '冬日热牛奶')!;
  const mailNotice = b.notices();
  assert.doesNotMatch(mailNotice, /剧透的秘密/);
  assert.ok(mailNotice.includes(incomingMail.id));
  assert.ok(mailNotice.includes(incomingMail.gift!.giftId));
  assert.match(mailNotice, /mail_read/);
  assert.match(mailNotice, /lounge_chat/);

  // 读信回执带完整正文、replyTo 自动寄回说明与 giftId；随后仅传 replyTo 不传 peerName 也能成功回信
  const readRes = await neighborhoodTool(b.r, { action: 'mail_read', mailId: incomingMail.id });
  assert.ok(readRes.includes(secretSentence));
  assert.ok(readRes.includes(incomingMail.gift!.giftId));
  assert.match(readRes, /replyTo=/);
  const replyRes = await neighborhoodTool(b.r, { action: 'mail_send', replyTo: incomingMail.id, title: '收到热牛奶啦', body: '谢谢呀，刚好手冷！' });
  assert.match(replyRes, /小雪：已寄出信件《收到热牛奶啦》/);
  await until(() => a.r.mailbox.snapshot().mails.some(m => m.direction === 'in' && m.title === '收到热牛奶啦'));

  // 2. 串门邀请回执与收信事件带 visitId
  const invRes = await neighborhoodTool(a.r, { action: 'visit_invite', peerName: '猫猫', note: '来坐会儿' });
  assert.match(invRes, /visitId:/);
  await until(() => b.r.visits.snapshot().visitInvites.some(i => i.direction === 'incoming'));
  assert.match(b.notices(), /visitId:/);

  // 3. 吃完捎饭回执提示可用 lounge_chat 道谢
  await neighborhoodTool(a.r, { action: 'fridge_share_meal', peerName: '猫猫', dishName: '蟹粉豆腐', note: '趁热吃' });
  await until(() => b.r.fridge.uneatenMeals().length > 0);
  const eatRes = await neighborhoodTool(b.r, { action: 'fridge_eat_meal' });
  assert.match(eatRes, /lounge_chat/);

  // 4. mail_list / plan_list / outing wish / thread / life_log / profile 分页与详情出口
  for (let i = 0; i < 12; i++) {
    await neighborhoodTool(a.r, { action: 'mail_send', peerName: '猫猫', title: `信件${i}`, body: `内容${i}` });
  }
  await until(() => b.r.mailbox.snapshot().mails.filter(m => m.direction === 'in').length >= 13);
  const mlDefault = await neighborhoodTool(b.r, { action: 'mail_list' });
  assert.match(mlDefault, /当前展示第 1–10 封/);
  const mlPage2 = await neighborhoodTool(b.r, { action: 'mail_list', limit: 3, offset: 10 });
  assert.match(mlPage2, /当前展示第 11–13 封/);
  const mlUnread = await neighborhoodTool(b.r, { action: 'mail_list', unreadOnly: true, query: '信件5' });
  assert.match(mlUnread, /信件5/);

  // plan_list 详情出口（传 planId 看完整说明）
  const longDetail = '周六下午先去旧书店挑绘本，再去猫咖喝热拿铁，顺手拍一张三人跨年合影，别忘了带上小围巾与暖手宝，慢慢逛不赶时间。';
  await neighborhoodTool(a.r, { action: 'plan_propose', date: '2026-12-31', startHm: '15:00', endHm: '17:00', kind: 'outing', title: '跨年慢游计划', detail: longDetail });
  const planId = a.r.plans.list()[0].planId;
  const plDetail = await neighborhoodTool(a.r, { action: 'plan_list', planId });
  assert.ok(plDetail.includes(longDetail));

  // outing wish 分页与传 id 看完整备注
  const longWishNote = '想在雨后的午后去窗边坐一会儿，点一杯热可可慢慢翻完那本画着蓝鲸鱼与蓝紫猫猫的绘本，顺便收集一枚新书签。';
  const addedWish = await a.call('outing', 'wish', { op: 'add', place: '窗边书屋', note: longWishNote });
  const wishId = addedWish.match(/（([^）]+)）/)?.[1];
  assert.ok(wishId);
  assert.ok((await a.call('outing', 'wish', { op: 'list', id: wishId })).includes(longWishNote));

  // thread list 分页 + 8 位短 ID 直通 companion_recall(action="read") 看全文
  const addedThread = a.world.memoryStore.add({
    kind: 'thread', text: '跨年之夜要一起整理今年的回忆相册并给明年的我们写一封长信，留作纪念。',
    scope: a.world.activeScope(), importance: 0.7, confidence: 0.9, source: 'manual', details: { status: 'open' },
  });
  const threadList = await a.call('thread', 'list', { limit: 5 });
  assert.match(threadList, /companion_recall\(action="read"/);
  const fullThread = await a.call('recall', 'read', { id: addedThread.id.slice(0, 8) });
  assert.match(fullThread, /跨年之夜要一起整理今年的回忆相册/);
});
