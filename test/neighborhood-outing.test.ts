import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { createSnapshotBackup } from '../src/backup.ts';
import { BUILTIN_OUTING_PLACES } from '../src/outing/presets.ts';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { maxOutingActions, project, publicOutingPlace } from '../src/neighborhood/protocol.ts';
import { resolveLocalOutingPlace } from '../src/neighborhood/assets.ts';
import {
  PUBLIC_OUTING_PLACES, nextOutingSpots, type LocalNeighborhoodTrip, type NeighborhoodOutingState,
  type SharedOutingSession, type SharedTripResult,
} from '../src/neighborhood/shared-types.ts';

function fixture(t: TestContext, places: unknown = [{ address: '私人地点', key: '私人密钥' }], expectedWakes = 0) {
  const root = mkdtempSync(join(tmpdir(), 'cw-outing-'));
  const runtimes = new Set<NeighborhoodRuntime>();
  const errors: unknown[] = [];
  const privateFiles = new Map<string, string>();
  let wakes = 0;
  function pet(displayName: string) {
    const privateDir = join(root, displayName);
    const solo = join(privateDir, 'outing');
    if (!existsSync(solo)) {
      mkdirSync(solo, { recursive: true });
      const files = {
        'state.json': { session: { id: randomUUID(), companion: '只在本机' }, home: { lat: 11.223, lng: 44.556 } },
        'trips.json': Array.from({ length: 60 }, (_, i) => ({ id: i, note: '私人手账' })),
        'places.json': places,
      };
      for (const [name, data] of Object.entries(files)) {
        const file = join(solo, name);
        privateFiles.set(file, JSON.stringify(data));
        writeFileSync(file, JSON.stringify(data));
      }
    }
    const r = new NeighborhoodRuntime({
      privateDir, sharedDir: join(root, 'shared'), displayName, busy: () => false, error: e => errors.push(e),
      host: { store: { latestCursor: () => 0, range: () => [] }, pushDeferred() { wakes++; } },
    });
    r.invoke('neighborhood_budget_config_save', { autonomy: { eventNotifyEnabled: false } });
    runtimes.add(r);
    r.pairing.store.announce(31500 + runtimes.size);
    const peerId = r.pairing.store.identity.peerId;
    const state = () => r.snapshot().outing;
    const team = () => state().active!;
    const invoke = (method: string, args: Record<string, unknown> = {}) => r.invoke('neighborhood_outing_' + method, args);
    const change = (method: string, args: Record<string, unknown> = {}) =>
      invoke(method, { activityId: team().activityId, expectedRevision: team().revision, ...args });
    return {
      peerId, privateDir, r, state, team, invoke, change, scan: () => r.transport.scan(),
      file: join(privateDir, 'neighborhood/activities/trips.json'),
      list: () => invoke('trips') as LocalNeighborhoodTrip[],
      allow: (peerId: string, sharedActivities: boolean) => r.invoke('neighborhood_permissions_save', { peerId, permissions: { sharedActivities } }),
      async restart() {
        await r.stop();
        runtimes.delete(r);
        return pet(displayName);
      },
    };
  }
  type Pet = ReturnType<typeof pet>;
  function pair(a: Pet, b: Pet) {
    const card = a.r.pairing.create();
    b.r.pairing.accept(card);
    for (const p of [a, b]) p.r.pairing.confirm(card.inviteId, card.code);
    a.r.pairing.poll();
    assert.equal(a.r.pairing.get(b.peerId).sharedActivities, true);
  }
  function invite(a: Pet, ...guests: Pet[]) {
    const team = a.invoke('create', { title: '听海小队', place: PUBLIC_OUTING_PLACES[0], peerIds: guests.map(p => p.peerId) }) as SharedOutingSession;
    for (const p of guests) p.scan();
    return { activityId: team.activityId };
  }
  function joinTeam(a: Pet, b: Pet) {
    const id = invite(a, b);
    b.invoke('accept', id);
    a.scan();
    b.scan();
    return id;
  }
  t.after(async () => {
    try {
      for (const r of runtimes) {
        await r.stop();
        assert.equal(r.lounge.rooms.size, 0);
        assert.equal(r.speaker.budget.get().wakes, 0);
      }
      for (const [file, contents] of privateFiles) {
        assert.equal(readFileSync(file, 'utf8'), contents);
        assert.deepEqual(readdirSync(join(file, '..')).filter(name => name !== 'keepsakes.json').sort(),
          ['places.json', 'state.json', 'trips.json']);
      }
      assert.equal(wakes, expectedWakes);
      assert.deepEqual(errors, []);
    } finally {
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    }
  });
  const host = pet('朝朝'), a = pet('暮暮'), b = pet('小雪');
  pair(host, a);
  pair(host, b);
  return { host, a, b, invite, joinTeam };
}

test('本机地点只公开六个角落和八条合规拾物提示，邀请、队伍和手账不携带私人字段', t => {
  const hint = { name: '紫藤书签', emoji: '🌸', story: '风吹落的花瓣' };
  const place = { id: 'garden', source: 'custom', name: '星园', theme: 'nature',
    spots: ['门口', '水池', '亭子', '山坡', '书亭', '紫藤架', '小桥'],
    keepsakes: [{ ...hint, story: '坐标 31.25,121.5' }, { ...hint, icon: '私人图标', galleryId: '私人照片' },
      ...Array.from({ length: 9 }, (_, i) => ({ name: '落叶' + i }))] };
  const { host, a } = fixture(t, { custom: [place], overrides: {} });
  const peerIds = [a.peerId];
  assert.throws(() => host.invoke('create', { peerIds, localPlaceId: 'unknown' }), /找不到/);
  const safe = resolveLocalOutingPlace(host.privateDir, place.id);
  assert.equal(safe.keepsakeHints?.length, 8);
  assert.deepEqual(safe.keepsakeHints?.[0], hint);
  assert.deepEqual(safe.spots, place.spots.slice(0, 6));
  assert.deepEqual(host.r.outingCatalog().places.find(p => p.placeId === place.id)?.keepsakeHints, safe.keepsakeHints);
  assert.throws(() => publicOutingPlace({ ...safe, keepsakeHints: Array(9).fill(hint) }), /8/);
  assert.throws(() => publicOutingPlace({ ...safe, keepsakeHints: [{ ...hint, story: '家庭住址' }] }));
  const { activityId } = host.invoke('create', { peerIds, localPlaceId: place.id }) as SharedOutingSession;
  a.scan();
  assert.deepEqual(a.state().invites[0].place, safe);
  a.invoke('accept', { activityId });
  host.scan();
  host.change('depart');
  a.scan();
  assert.deepEqual(a.team().place, safe);
  assert.deepEqual(a.team().keepsakes, []);
  host.change('finish');
  a.scan();
  assert.deepEqual(a.list()[0].publicResult.place, safe);
  assert.doesNotMatch(JSON.stringify(a.list()), /私人|坐标|31\.25|galleryId/);
});

test('实景来源或带地理信息的本机地点逐次检查开关，放行后用摘要编号且不传门牌坐标', t => {
  const places = [{ source: 'nearby', id: 'nearby-private' },
    { source: 'custom', id: 'hidden-geo', geoMeta: { latitude: 31.25, longitude: 121.5, address: '幸福路28号' } }]
    .map(p => ({ ...p, name: '花茶馆（幸福路28号店）', theme: 'cozy', spots: ['入口（幸福路28号）', '窗边'],
      keepsakes: [{ name: '茶签', story: '留着茶香' }, { name: '卡片', story: '31.25,121.5' }] }));
  const { host, a } = fixture(t, { custom: places, overrides: {} });
  for (const { id } of places) {
    host.r.invoke('neighborhood_budget_config_save', { allowNearbyOutingPlaces: false });
    const input = { peerIds: [a.peerId], localPlaceId: id, place: PUBLIC_OUTING_PLACES[0] };
    assert.throws(() => host.invoke('create', input), /请先开启「允许高德附近实景收藏地点参与多宠同游」开关后再邀请同游此实景地点。/);
    host.r.invoke('neighborhood_budget_config_save', { allowNearbyOutingPlaces: true });
    assert.throws(() => host.invoke('create', { ...input, title: '幸福路28号' }));
    const { activityId, place, title } = host.invoke('create', { ...input, title: id === places[0].id ? undefined : '   ' }) as SharedOutingSession;
    assert.equal(title, '一起逛花茶馆');
    assert.equal(place.placeId, 'local_n_' + createHash('sha256').update(id).digest('hex').slice(0, 10));
    assert.equal(place.name, '花茶馆');
    assert.deepEqual(place.spots, ['入口', '窗边']);
    assert.deepEqual(place.keepsakeHints, [{ name: '茶签' }, { name: '卡片' }]);
    a.scan();
    assert.deepEqual(a.state().invites[0].place, place);
    assert.equal(a.state().invites[0].title, '一起逛花茶馆');
    assert.doesNotMatch(JSON.stringify(a.state().invites), /geoMeta|latitude|longitude|31\.25|121\.5|幸福路|nearby-private|hidden-geo/);
    host.invoke('leave', { activityId });
    a.scan();
  }
});

test('同游点名和自定义动作校验角色、在场状态与公开文本，离队后不能继续指定', t => {
  const { host, a, b, invite } = fixture(t, undefined, 1);
  host.r.invoke('neighborhood_profile_save', { ownerName: '小暖' });
  const id = invite(host, a, b);
  for (const guest of [a, b]) guest.invoke('accept', id);
  host.scan();
  assert.throws(() => host.change('action', { action: 'custom', customLabel: '牵手' }), /阶段/);
  host.change('depart');
  host.change('action', { action: 'photo', targetPeerId: 'all', actorRole: 'owner' });
  host.change('action', { action: 'share_snack', targetPeerId: 'owner' });
  a.scan();
  b.scan();
  assert.equal(a.team().actions[0].actorName, '小暖');
  assert.equal(a.team().actions[0].targetName, '大家');
  assert.equal(a.team().actions[1].targetName, '主人');
  for (const customLabel of ['', ' ', undefined, '花'.repeat(41), '地址在幸福路28号']) {
    assert.throws(() => a.change('action', { action: 'custom', customLabel }));
  }
  assert.throws(() => a.change('action', { action: 'photo', actorRole: 'leader' }), /身份/);
  assert.throws(() => host.change('action', { action: 'photo', targetPeerId: randomUUID() }), /在场/);
  a.r.outing.action({ ...id, expectedRevision: a.team().revision, action: 'custom', customLabel: '递了一朵花',
    targetPeerId: b.peerId, targetName: '冒名' }, false);
  host.scan();
  b.scan();
  assert.match(host.r.snapshot().rooms[0].messages.at(-1)!.text, /暮暮.*@小雪 .*递了一朵花/);
  assert.equal(b.team().actions.at(-1)?.targetName, '小雪');
  b.invoke('leave', id);
  host.scan();
  const expectedRevision = host.team().revision;
  assert.throws(() => host.change('action', { action: 'photo', targetPeerId: b.peerId }), /在场/);
  a.r.transport.send(host.peerId, { kind: 'outing', op: 'action', ...id, expectedRevision, action: 'photo', targetPeerId: b.peerId });
  host.scan();
  assert.equal(host.team().revision, expectedRevision);
  host.change('finish');
  a.scan();
  assert.deepEqual(a.list()[0].publicResult.actions, host.list()[0].publicResult.actions);
});

test('三实例同游，队长唯一推进，成员投票改选，提前离队仍归档且重投十次不复写', async t => {
  const { host, a, b, invite } = fixture(t);
  const frames: NeighborhoodOutingState[] = [];
  a.r.stream('life', { send: s => frames.push(JSON.parse(s).snapshot.outing) });
  const id = invite(host, a, b);
  assert.equal(frames.at(-1)?.invites[0].title, '听海小队');
  assert.throws(() => host.change('depart'), /入队/);
  assert.throws(() => invite(host, a), /进行中/);
  a.invoke('accept', id);
  assert.equal(a.state().active, null);
  assert.throws(() => invite(a, host), /进行中/);
  b.invoke('decline', id);
  host.scan();
  a.scan();
  assert.deepEqual(host.team().participants.map(p => p.status), ['joined', 'joined', 'declined']);
  assert.equal(a.team().participants.length, 2);
  for (const method of ['depart', 'advance', 'finish']) assert.throws(() => a.change(method), /队长/);
  assert.throws(() => host.change('finish'), /出发/);
  assert.throws(() => host.change('action', { action: 'take_photo' }));
  host.change('depart');
  a.scan();
  assert.equal(a.team().visited[0].spotName, '白灯塔');
  assert.throws(() => a.change('action', { action: 'vote_spot', targetSpot: '白灯塔' }));
  const before = host.team().revision;
  for (const targetSpot of ['潮池边', '听浪亭']) {
    a.change('action', { action: 'vote_spot', targetSpot });
    assert.equal(a.team().revision, host.team().revision);
    host.scan();
    a.scan();
    assert.deepEqual(host.team().votes, [{ peerId: a.peerId, targetSpot }]);
  }
  host.change('action', { action: 'vote_spot', targetSpot: '听浪亭' });
  assert.deepEqual(nextOutingSpots(host.team())[0], { name: '听浪亭', count: 2 });
  assert.throws(() => host.change('advance', { spotName: '听浪亭', expectedRevision: before }), /版本/);
  assert.throws(() => host.change('advance', { spotName: '私人地点' }));
  host.change('advance', { spotName: '听浪亭', moment: '浪花扑了个满怀', keepsakeName: '海玻璃' });
  a.change('action', { action: 'take_photo' });
  host.scan();
  a.scan();
  assert.equal(a.state().notice, undefined);
  assert.equal(a.team().actions.at(-1)?.action, 'take_photo');
  assert.equal(a.team().votes.length, 0);
  assert.deepEqual(a.team().keepsakes, [{ spotName: '听浪亭', name: '海玻璃' }]);
  for (const action of ['take_photo', 'share_snack', 'point_view', 'rest_bench', 'find_keepsake']) {
    a.change('action', { action, note: '走走看看', keepsakeName: '风铃' });
    host.scan();
    a.scan();
  }
  const revision = host.team().revision;
  b.r.transport.send(host.peerId, { kind: 'outing', op: 'action', ...id, action: 'take_photo', expectedRevision: revision });
  host.scan();
  assert.equal(host.team().revision, revision);
  a.invoke('leave', id);
  host.scan();
  assert.equal(host.team().participants[1].status, 'left');
  host.change('advance', { spotName: '海风邮筒' });
  a.scan();
  assert.equal(a.state().active, null);
  assert.throws(() => host.change('finish', { expectedRevision: revision }), /版本/);
  const result = host.change('finish') as SharedTripResult;
  assert.equal(host.state().active, null);
  assert.equal(result.visited.length, 3);
  assert.deepEqual(result.keepsakes.map(k => k.name), ['海玻璃', '风铃']);
  a.scan();
  b.scan();
  for (const pet of [host, a]) {
    const shelf = JSON.parse(readFileSync(join(pet.privateDir, 'outing/keepsakes.json'), 'utf8'));
    assert.deepEqual(shelf.map((item: { name: string }) => item.name), ['海玻璃', '风铃']);
  }
  assert.equal(existsSync(join(b.privateDir, 'outing/keepsakes.json')), false);
  assert.deepEqual(result.participants.map(p => p.displayName), ['朝朝', '暮暮']);
  assert.equal(frames.at(-1)?.recentTrips.length, 1);
  assert.deepEqual(b.list(), []);
  assert.ok(!existsSync(b.file));
  assert.notEqual(a.list()[0].id, host.list()[0].id);
  host.invoke('trip_update', { ...id, myNote: '我的浪花', starred: true });
  a.invoke('trip_update', { ...id, myNote: '我的灯塔', publicResult: {} });
  assert.throws(() => a.invoke('trip_update', { ...id, myNote: '字'.repeat(1001) }));
  assert.throws(() => a.invoke('trip_update', { ...id, starred: 1 }));
  for (let i = 0; i < 10; i++) {
    const packet = host.r.transport.send(a.peerId, { kind: 'outing', op: 'result', result });
    assert.doesNotMatch(JSON.stringify(packet), /听海小队|海玻璃/);
  }
  const guest = await a.restart();
  guest.scan();
  const backup = createSnapshotBackup(guest.privateDir);
  assert.ok(!existsSync(join(guest.privateDir, 'backups', backup.id, 'neighborhood')));
  for (const [p, note, starred] of [[host, '我的浪花', true], [guest, '我的灯塔', false]] as const) {
    const rows = p.list();
    assert.equal(rows.length, 1);
    assert.deepEqual(JSON.parse(readFileSync(p.file, 'utf8')), rows);
    assert.deepEqual([rows[0].myNote, rows[0].starred], [note, starred]);
    assert.deepEqual(rows[0].publicResult, result);
  }
  guest.invoke('trip_delete', id);
  host.r.transport.send(guest.peerId, { kind: 'outing', op: 'result', result });
  const restarted = await guest.restart();
  restarted.scan();
  assert.deepEqual(restarted.list(), []);
  result.title = '修改返回值';
  assert.equal(host.list()[0].publicResult.title, '听海小队');
});

test('公开地点和各层事件严格投影，敏感字段丢弃，异常值拒绝', t => {
  const { host, a } = fixture(t);
  for (const option of PUBLIC_OUTING_PLACES) {
    const { id, name, theme, spots } = BUILTIN_OUTING_PLACES.find(p => p.id === option.placeId)!;
    assert.deepEqual(option, { placeId: id, name, theme, spots });
  }
  const peerIds = [a.peerId];
  const place = { placeId: 'walk-1', name: '小花园', theme: 'nature', spots: ['水池', '长椅'] };
  const privateData = { home: '私人定位', lat: 12.345, longitude: 11.22, anchor: '私人锚点', address: '私人地址',
    amapKey: '私人密钥', raw: { response: '私人响应' }, galleryId: '私人原图', path: 'C:\\secret', myNote: '秘密', starred: true };
  for (const change of [
    { name: '' }, { name: '花'.repeat(25) }, { name: '31.23,121.55' }, { name: '幸福路28号' },
    { placeId: '../home' }, { placeId: 'bad id' }, { placeId: 'a'.repeat(49) }, { theme: '未知' },
    { placeId: 'nearby-B000ABC' }, { placeId: 'photo-1234' }, { name: '某市青山区月亮路' },
    { spots: [] }, { spots: Array(7).fill('池塘') }, { spots: ['门口', ' 门口 '] }, { spots: [null] },
    { spots: ['花'.repeat(25)] }, { spots: ['/Users/me'] }, { spots: ['C:\\user'] }, { name: 'amapKey=123' },
  ]) assert.throws(() => host.invoke('create', { peerIds, place: { ...place, ...change } }));
  const team = host.invoke('create', { peerIds, place: { ...place, ...privateData }, ...privateData }) as SharedOutingSession;
  const { activityId } = team;
  assert.deepEqual(team.place, place);
  a.scan();
  assert.deepEqual(a.state().invites[0].place, place);
  a.invoke('accept', { activityId });
  host.scan();
  host.change('depart');
  a.scan();
  assert.throws(() => a.change('action', { action: 'take_photo', note: 'api_key=SECRET' }));
  assert.throws(() => host.change('advance', { spotName: '长椅', moment: '住址在幸福路12号' }));
  assert.throws(() => host.change('advance', { spotName: '长椅', keepsakeName: 'C:\\photo' }));
  host.change('action', { action: 'take_photo', ...privateData });
  host.change('advance', { spotName: '长椅', keepsakeName: '树叶', ...privateData });
  const result = host.change('finish') as SharedTripResult;
  const extra = { ...result, ...privateData, place: { ...result.place, ...privateData },
    visited: result.visited.map(v => ({ ...v, ...privateData })), keepsakes: result.keepsakes.map(k => ({ ...k, ...privateData })),
    participants: result.participants.map(p => ({ ...p, ...privateData })), actions: result.actions.map(r => ({ ...r, ...privateData })) };
  assert.deepEqual(project({ kind: 'outing', op: 'result', result: extra }), { kind: 'outing', op: 'result', result });
  assert.throws(() => project({ kind: 'outing', op: 'result', result: { ...result, visited: [] } }));
  assert.throws(() => project({ kind: 'outing', op: 'result', result: { ...result, leaderName: '/home/me' } }));
  a.scan();
  assert.deepEqual(a.list()[0].publicResult, result);
});

test('撤权、暂停、解散和迟到的邀请均不能越权，离队凭据与新队分离', t => {
  const { host, a, b, invite, joinTeam } = fixture(t);
  a.allow(host.peerId, false);
  host.scan();
  assert.throws(() => invite(host, a), /权限/);
  a.allow(host.peerId, true);
  host.scan();
  const id = invite(host, a, b);
  a.invoke('accept', id);
  b.invoke('accept', id);
  host.scan();
  host.change('depart');
  a.scan();
  b.scan();
  b.invoke('leave', id);
  a.invoke('leave', id);
  host.scan();
  b.allow(host.peerId, false);
  host.scan();
  assert.equal(host.team().participants.length, 2);
  const newer = invite(a, host);
  const result = host.change('finish') as SharedTripResult;
  a.scan();
  b.scan();
  assert.equal(a.team().activityId, newer.activityId);
  assert.deepEqual(a.list()[0].publicResult, result);
  assert.deepEqual(b.list(), []);
  b.allow(host.peerId, true);
  host.scan();
  host.r.transport.send(b.peerId, { kind: 'outing', op: 'result', result: { ...result, participants: [
    ...result.participants, { peerId: b.peerId, displayName: '小雪', status: 'left' },
  ] } });
  b.scan();
  assert.deepEqual(b.list(), []);
  a.invoke('leave', newer);
  host.scan();
  const next = invite(host, a, b);
  a.invoke('accept', next);
  host.scan();
  host.change('depart');
  b.invoke('accept', next);
  host.scan();
  b.scan();
  assert.equal(b.state().pending, undefined);
  assert.equal(b.state().active, null);
  host.invoke('leave', next);
  a.scan();
  assert.equal(a.state().active, null);
  assert.match(a.state().notice!, /结束/);
  joinTeam(host, a);
  host.r.invoke('neighborhood_pause', { cancelActivities: true });
  a.scan();
  assert.equal(a.state().active, null);
  assert.throws(() => invite(host, a), /暂停/);
});

test('并发投票逐人采纳，撤权只清本人票，冒充队长不能改站或收官', t => {
  const { host, a, b, invite } = fixture(t);
  const id = invite(host, a, b);
  for (const pet of [a, b]) pet.invoke('accept', id);
  host.scan();
  host.change('depart');
  for (const pet of [a, b]) {
    pet.scan();
    pet.change('action', { action: 'vote_spot', targetSpot: '潮池边' });
  }
  host.scan();
  a.scan();
  b.scan();
  assert.equal(host.team().votes.length, 2);
  assert.equal(nextOutingSpots(host.team())[0].count, 2);
  assert.deepEqual(a.team(), b.team());
  const session = { ...a.team(), title: '伪造行程', revision: a.team().revision + 100 };
  a.r.transport.send(host.peerId, { kind: 'outing', op: 'state', session });
  a.r.transport.send(host.peerId, { kind: 'outing', op: 'result', result: { ...session, stage: 'finished', votes: [], finishedAt: Date.now() } });
  host.scan();
  assert.equal(host.team().title, '听海小队');
  assert.equal(host.list().length, 0);
  const [voter, other] = host.team().votes[0].peerId === a.peerId ? [a, b] : [b, a];
  host.allow(voter.peerId, false);
  voter.scan();
  other.scan();
  assert.equal(voter.state().active, null);
  assert.deepEqual(other.team().votes, [{ peerId: other.peerId, targetSpot: '潮池边' }]);
  assert.deepEqual(other.team().actions.map(a => a.peerId), [other.peerId]);
  host.change('finish');
  other.scan();
  voter.scan();
  assert.deepEqual(other.list()[0].publicResult, host.list()[0].publicResult);
  assert.deepEqual(voter.list(), []);
});

test('最近 120 篇外保留旧星标，重启恢复队伍，满员满时间线仍能装入 64 KiB', async t => {
  const { host, a, joinTeam } = fixture(t);
  const old = Array.from({ length: 121 }, (_, i) => {
    const activityId = randomUUID();
    return { id: randomUUID(), activityId, publicResult: { activityId }, savedAt: 1000 - i, starred: i === 120, myNote: '' };
  });
  host.r.pairing.store.local.write('activities/trips.json', old);
  const leader = await host.restart();
  joinTeam(leader, a);
  leader.change('depart');
  const resumed = await leader.restart();
  for (let i = 0; i <= maxOutingActions; i++) resumed.change('action', { action: 'take_photo', note: '📷'.repeat(40) });
  const session = resumed.team();
  assert.equal(session.actions.length, maxOutingActions);
  assert.equal(session.actions[0].revision, session.revision - maxOutingActions + 1);
  const participants = [...session.participants, ...Array.from({ length: 30 }, () => ({
    peerId: randomUUID(), displayName: '🐱'.repeat(32), status: 'joined' as const,
  }))];
  const spots = Array.from({ length: 6 }, (_, i) => '🌊'.repeat(15) + i);
  const targetSpot = spots[5];
  const full: SharedOutingSession = {
    ...session, participants, place: { ...session.place, spots },
    visited: spots.slice(0, 5).map((spotName, i) => ({ spotName, moment: '🌊'.repeat(80), at: Date.now(), revision: i + 1 })),
    keepsakes: spots.slice(0, 5).map((spotName, i) => ({ spotName, name: '🐚'.repeat(23) + i })),
    actions: session.actions.map(a => ({ ...a, action: 'vote_spot', targetSpot })),
    votes: participants.map(p => ({ peerId: p.peerId, targetSpot })),
  };
  const packet = resumed.r.pairing.seal(a.peerId, 1, project({ kind: 'outing', op: 'state', session: full }));
  assert.ok(Buffer.byteLength(JSON.stringify(packet)) < 65536);
  resumed.change('finish');
  a.scan();
  assert.equal(a.list()[0].publicResult.actions.length, maxOutingActions);
  assert.equal(resumed.list().length, 121);
  assert.equal(resumed.list()[120].id, old[120].id);
  resumed.invoke('trip_update', { activityId: old[120].activityId, starred: false });
  assert.equal(resumed.list().length, 120);
});

test('四套主题渲染同游邀约、投票与手账，关闭时无邻里手账', async t => {
  const { host, a, b, invite } = fixture(t);
  const id = invite(host, a, b);
  const invitation = b.r.snapshot();
  a.invoke('accept', id);
  host.scan();
  host.change('depart');
  host.change('advance', { spotName: '潮池边', moment: '一只小螃蟹', keepsakeName: '小贝壳' });
  host.change('action', { action: 'vote_spot', targetSpot: '听浪亭' });
  const exploring = host.r.snapshot();
  const exploringWatching = {
    ...exploring,
    outing: { ...exploring.outing, active: exploring.outing.active ? { ...exploring.outing.active, ownerJoined: false } : null },
  };
  host.change('finish');
  a.scan();
  a.invoke('trip_update', { ...id, myNote: '明天还想来', starred: true });
  const initialSnapshot = a.r.snapshot();
  const server = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => server.close());
  const load = (name: string) => server.ssrLoadModule('/src/webui/features/' + name + '.tsx');
  const { LivingView } = await load('neighborhood/LivingView');
  const { Trips } = await load('outing/Trips');
  const ctx = { signal: new AbortController().signal, invoke: assert.fail, stream: assert.fail };
  for (const skin of ['cream', 'starlight', 'sea', 'sakura']) {
    const render = (component: ComponentType, props: object) => renderToStaticMarkup(createElement('div',
      { className: 'cw-root', 'data-skin': skin, 'data-theme': skin === 'starlight' ? 'dark' : 'light' },
      createElement(component, { ctx, initialSnapshot, ...props })));
    assert.match(render(LivingView, { data: invitation }), /多宠队长制共同漫游.*朝朝.*听海小队.*入队.*婉拒/s);
    const watchingHtml = render(LivingView, { data: exploringWatching });
    assert.ok(watchingHtml.includes('中途加入同行'), '未同行时应展示中途加入同行按钮');
    assert.ok(watchingHtml.includes('轻轻唤她们继续逛'), '未同行时应保留继续逛按钮');
    assert.ok(watchingHtml.includes('通知她们返程收尾'), '未同行时应保留通知返程按钮');
    assert.ok(!watchingHtml.includes('动作篮'), '未同行时应收起互动动作篮');
    assert.ok(!watchingHtml.includes('现场消息内容'), '未同行时应收起现场发言输入框');
    const html = render(LivingView, { data: exploring });
    for (const label of ['队长', '暮暮', '临海栈道', '潮池边', '听浪亭 · 1 票', '小贝壳', '一只小螃蟹', '拍张合影',
      '分享零食', '指给对方看', '歇歇脚', '逛下一处', '互动对象', '动作篮', '现场消息内容',
      '出发 / 换站点 / 互动时顺带同步到现场对话并喊伙伴回应', '返程收官', 'cw-outing-timeline']) {
      assert.ok(html.includes(label), label);
    }
    const data = { trips: [] };
    // 列表页：清爽原生融进原版漫游手账流（不再另起割裂区块堆砌感言框与完整实况）。
    const trips = render(Trips, { data, petName: '暮暮', builtins: { neighborhood: true } });
    for (const label of ['🏠 邻里同游', '朝朝', '暮暮', '小贝壳', '明天还想来', '翻看手账', '取消珍藏', '再约一次']) {
      assert.ok(trips.includes(label), label);
    }
    assert.doesNotMatch(trips, /✨ 请 暮暮 写感言|刷新同游手账/);
    // 点击/深链打开精装 OutingDialog 详情阅读弹窗，感想与默认展开的对话位于核心首屏位。
    const detail = render(Trips, { data, petName: '暮暮', builtins: { neighborhood: true }, targetId: 'nb-trip-' + id.activityId });
    for (const label of ['role="dialog"', '手账感想', '✨ 请 暮暮 写感言', '💬 那天她们聊了什么', '沿途站点与高光瞬间', '一只小螃蟹', '小贝壳', '删除本机副本']) {
      assert.ok(detail.includes(label), label);
    }
    assert.match(detail, /<details class="cw-nb-archive" open="">/);
    assert.ok(detail.indexOf('手账感想') < detail.indexOf('💬 那天她们聊了什么'));
    assert.ok(detail.indexOf('💬 那天她们聊了什么') < detail.indexOf('沿途站点与高光瞬间'));
    for (const builtins of [undefined, {}, { neighborhood: false }]) {
      assert.doesNotMatch(render(Trips, { data, builtins }), /邻里同游|明天还想来|删除本机副本/);
    }
  }
});

test('同游自动同步活动房，离队、解散、暂停、撤销与返程均关闭，迟到的成员事件不能复活', t => {
  const { host, a, joinTeam } = fixture(t);
  for (const action of ['离队', '解散', '返程', '暂停', '撤销']) {
    const id = joinTeam(host, a);
    const room = host.r.snapshot().rooms[0];
    assert.deepEqual(room.binding, { ...id, kind: 'outing' });
    assert.equal(a.r.snapshot().rooms[0].roomId, room.roomId);
    if (action === '离队') {
      a.invoke('leave', id);
      host.scan();
      assert.equal(host.r.lounge.rooms.size, 0);
      host.invoke('leave', id);
    } else if (action === '解散') host.invoke('leave', id);
    else if (action === '暂停') host.r.invoke('neighborhood_pause', { cancelActivities: true });
    else if (action === '撤销') host.allow(a.peerId, false);
    else {
      host.change('depart');
      host.change('finish');
    }
    a.scan();
    a.r.lounge.receive(host.peerId, { kind: 'members', binding: room.binding, roomId: room.roomId, members: room.members });
    assert.equal(host.r.lounge.rooms.size + a.r.lounge.rooms.size, 0, action);
    if (action === '暂停') {
      host.r.invoke('neighborhood_resume');
      a.scan();
    }
  }
});

test('同游昵称允许常见符号，队长和队员改名后两端同步', t => {
  const { host, a, joinTeam } = fixture(t);
  a.r.invoke('neighborhood_profile_save', { displayName: '小鲸鱼☆' });
  host.scan();
  joinTeam(host, a);
  assert.equal(host.team().participants[1].displayName, '小鲸鱼☆');
  host.r.invoke('neighborhood_profile_save', { displayName: '朝朝·晴' });
  a.scan();
  a.r.invoke('neighborhood_profile_save', { displayName: '暮暮♡' });
  host.scan();
  a.scan();
  for (const pet of [host, a]) {
    assert.equal(pet.team().leaderName, '朝朝·晴');
    assert.deepEqual(pet.team().participants.map(p => p.displayName), ['朝朝·晴', '暮暮♡']);
  }
});

test('同游先存接受意图，再发包。首投与回执丢失后重连按原结果结算一次', async t => {
  const { host, a, invite } = fixture(t);
  const id = invite(host, a);
  const file = 'activities/outing.json';
  const read = (p: typeof a) => p.r.transport.store.local.read<any>(file, null);
  const guestSend = a.r.transport.send.bind(a.r.transport);
  a.r.transport.send = (peer, event) => {
    if (event.kind === 'outing' && event.op === 'accept') {
      assert.equal(read(a).pending.activityId, id.activityId);
      return undefined!;
    }
    return guestSend(peer, event);
  };
  a.invoke('accept', id);
  const guest = await a.restart();
  guest.r.transport.hooks.onPeerOnline!(host.peerId);
  host.scan();
  guest.scan();
  assert.equal(guest.team().activityId, id.activityId);
  const send = host.r.transport.send.bind(host.r.transport);
  const failures = t.mock.method(host.r.transport.hooks, 'error', () => {});
  host.r.transport.send = (peer, event) => {
    if (event.kind === 'outing' && event.op === 'result') {
      assert.deepEqual(read(host).pendingResults[0].peers, [guest.peerId]);
      assert.deepEqual(read(host).pendingResults[0].result, JSON.parse(JSON.stringify(event.result)));
      throw new Error('模拟首次投递失败');
    }
    return send(peer, event);
  };
  host.change('depart');
  host.r.transport.hooks.onPeerOnline!(guest.peerId);
  guest.scan();
  assert.equal(guest.team().revision, host.team().revision);
  assert.equal(guest.r.snapshot().rooms.length, 1);
  const result = host.change('finish');
  assert.equal(failures.mock.callCount(), 1);
  assert.match(String(failures.mock.calls[0].arguments[0]), /首次投递失败/);
  guest.scan();
  assert.deepEqual(guest.list(), []);
  const resumed = await host.restart();
  const deliver = () => resumed.r.transport.hooks.onPeerOnline!(guest.peerId);
  const reply = guest.r.transport.send.bind(guest.r.transport);
  guest.r.transport.send = (peer, event) =>
    event.kind === 'outing' && event.op === 'result_ack' ? undefined! : reply(peer, event);
  deliver();
  guest.scan();
  assert.equal(guest.list().length, 1);
  const saved = guest.list()[0];
  assert.deepEqual(saved.publicResult, result);
  assert.equal(read(resumed).pendingResults.length, 1);
  guest.r.transport.send = reply;
  deliver();
  guest.scan();
  resumed.scan();
  assert.deepEqual(read(resumed).pendingResults, []);
  assert.deepEqual(guest.list(), [saved]);
  assert.equal(resumed.list().length, 1);
});

test('探索中并发投票和互动按成员合并，暂停后继续，召回和补邀均可中途入队', t => {
  const { host, a, b, joinTeam } = fixture(t);
  const id = joinTeam(host, a);
  host.change('depart');
  a.scan();
  a.change('action', { action: 'photo' });
  host.scan();
  a.invoke('leave', id);
  host.scan();
  host.invoke('invite_more', { ...id, peerIds: [a.peerId, b.peerId] });
  host.change('advance', { spotName: '听浪亭' });
  for (const p of [a, b]) {
    p.scan();
    p.invoke('accept', id);
  }
  host.scan();
  const before = host.team();
  host.r.invoke('neighborhood_pause');
  assert.deepEqual(host.team(), before);
  host.r.invoke('neighborhood_resume');
  const expectedRevision = before.revision;
  for (const p of [a, b, host]) {
    p.scan();
    assert.equal(p.team().stage, 'exploring');
    p.change('action', { action: 'vote_spot', targetSpot: '潮池边', expectedRevision });
    p.change('action', { action: 'share_snack', expectedRevision });
  }
  a.change('action', { action: 'vote_spot', targetSpot: '海风邮筒', expectedRevision });
  host.scan();
  a.scan();
  b.scan();
  assert.equal(host.team().actions.length, 8);
  assert.equal(host.team().votes.length, 3);
  assert.equal(host.team().votes.find(v => v.peerId === a.peerId)?.targetSpot, '海风邮筒');
  assert.deepEqual(b.team(), a.team());
  assert.deepEqual(a.team().actions, host.team().actions);
  assert.throws(() => host.change('action', { action: 'vote_spot', targetSpot: '听浪亭', expectedRevision }), /站点/);
  assert.throws(() => host.change('advance', { spotName: '潮池边', expectedRevision }), /版本/);
  assert.throws(() => host.change('finish', { expectedRevision }), /版本/);
});
