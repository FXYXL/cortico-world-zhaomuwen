import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { createPantryBridge } from '../src/dining/fridge-bridge.ts';
import { create, defaults } from '../src/index.ts';
import { NeighborhoodRuntime } from '../src/neighborhood/runtime.ts';
import { project } from '../src/neighborhood/protocol.ts';
import type {
  LocalNeighborhoodMeal, NeighborhoodDiningState, SharedDiningSession, SharedMealResult,
} from '../src/neighborhood/shared-types.ts';

function fixture(t: TestContext, expectedWakes = 0) {
  const root = mkdtempSync(join(tmpdir(), 'cw-dining-'));
  const runtimes = new Set<NeighborhoodRuntime>();
  const errors: unknown[] = [];
  const privateFiles = new Map<string, string>();
  let wakes = 0;
  function pet(displayName: string) {
    const privateDir = join(root, displayName);
    const kitchen = join(privateDir, 'dining');
    if (!existsSync(kitchen)) {
      mkdirSync(kitchen, { recursive: true });
      const files = {
        'state.json': { session: { id: randomUUID() }, wishes: ['私人愿望'], profile: { favorite: '草莓' } },
        'meals.json': [{ id: randomUUID(), note: '私人食记' }], 'pantry.json': { items: [], leftovers: [] },
      };
      for (const [name, data] of Object.entries(files)) {
        const file = join(kitchen, name);
        privateFiles.set(file, JSON.stringify(data));
        writeFileSync(file, JSON.stringify(data));
      }
    }
    const r = new NeighborhoodRuntime({
      privateDir, sharedDir: join(root, 'shared'), displayName, busy: () => false, error: e => errors.push(e),
      pantry: createPantryBridge(privateDir, () => true),
      host: { store: { latestCursor: () => 0, range: () => [] }, pushDeferred() { wakes++; } },
    });
    r.invoke('neighborhood_budget_config_save', { autonomy: { eventNotifyEnabled: false } });
    runtimes.add(r);
    r.pairing.store.announce(31500 + runtimes.size);
    const peerId = r.pairing.store.identity.peerId;
    const state = () => r.snapshot().dining;
    const table = () => state().active!;
    const invoke = (method: string, args: Record<string, unknown> = {}) => r.invoke('neighborhood_dining_' + method, args);
    const change = (method: string, args: Record<string, unknown> = {}) =>
      invoke(method, { activityId: table().activityId, expectedRevision: table().revision, ...args });
    return {
      privateDir, peerId, r, state, table, invoke, change, scan: () => r.transport.scan(),
      file: join(privateDir, 'neighborhood/activities/meals.json'),
      list: () => invoke('meals') as LocalNeighborhoodMeal[],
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
    const table = a.invoke('create', { title: '冬夜围炉', peerIds: guests.map(p => p.peerId) }) as SharedDiningSession;
    for (const p of guests) p.scan();
    return { activityId: table.activityId };
  }
  function joinTable(a: Pet, b: Pet) {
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
      }
      for (const [file, contents] of privateFiles) {
        assert.equal(readFileSync(file, 'utf8'), contents);
        assert.equal(readdirSync(join(file, '..')).length, 3);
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
  return { host, a, b, invite, joinTable };
}

const dishes = [{ name: '  番茄炒蛋  ', flavor: '酸甜', secret: '不该公开' }];

test('外卖和外出聚餐须有菜和在席邻居，一步开吃并完整同步邀请与食记', t => {
  const { host, a } = fixture(t);
  const peerIds = [a.peerId];
  for (const invalid of [{ mode: 'unknown' }, { placeName: '店'.repeat(61) }, { deliveryNote: '辣'.repeat(201) },
    { freeCookIngredients: Array(13).fill('番茄') }, { freeCookIngredients: [''] }]) {
    assert.throws(() => host.invoke('create', { peerIds, ...invalid }));
  }
  for (const mode of ['delivery', 'dine_out']) {
    const options = mode === 'delivery' ? { mode, deliveryNote: '少糖常温' } : { mode, placeName: '月亮餐厅' };
    const { activityId } = host.invoke('create', { peerIds, ...options }) as SharedDiningSession;
    assert.throws(() => host.change('step'), /选菜/);
    host.change('add_dish', { dish: dishes[0] });
    assert.throws(() => host.change('step'), /入席/);
    a.scan();
    const invite = a.state().invites[0];
    assert.deepEqual(invite.dishes, [{ name: '番茄炒蛋', flavor: '酸甜', addedBy: host.peerId, addedByName: '朝朝' }]);
    assert.equal(invite.mode, mode);
    assert.equal(invite.placeName, options.placeName);
    assert.equal(invite.deliveryNote, options.deliveryNote);
    a.invoke('accept', { activityId });
    host.scan();
    host.change('step');
    assert.equal(host.table().stage, 'dining');
    assert.equal(host.table().cookStep, undefined);
    a.scan();
    assert.equal(a.table().mode, mode);
    const result = host.change('finish') as SharedMealResult;
    a.scan();
    assert.deepEqual(a.list()[0].publicResult, result);
  }
});

test('主厨在准备和烹饪时可直接上桌，客机、空菜单及已离席邻居不能触发', t => {
  const { host, a, joinTable } = fixture(t);
  for (const cooking of [false, true]) {
    joinTable(host, a);
    assert.equal(host.table().mode, 'cook');
    host.change('step');
    assert.throws(() => host.change('step', { stage: 'dining' }), /选菜/);
    host.change('add_dish', { dish: dishes[0] });
    if (cooking) host.change('step');
    a.scan();
    assert.throws(() => a.change('step', { stage: 'dining' }), /主厨/);
    host.change('step', { stage: 'dining' });
    assert.equal(host.table().stage, 'dining');
    assert.equal(host.table().cookStep, undefined);
    host.change('finish');
    a.scan();
  }
  const id = joinTable(host, a);
  host.change('step');
  host.change('set_dishes', { dishes });
  a.invoke('leave', id);
  host.scan();
  assert.throws(() => host.change('step', { stage: 'dining' }), /入席/);
});

test('加菜由主厨按席位与版本确认，乱炖食材合并去重，整桌上限六道菜十二种食材', t => {
  const { host, a, b } = fixture(t);
  const { activityId } = host.invoke('create', { peerIds: [a.peerId, b.peerId], dishes, freeCookIngredients: ['鸡蛋'] }) as SharedDiningSession;
  const dish = { name: '暖锅', flavor: '微辣', path: '私人路径' };
  const send = () => b.r.transport.send(host.peerId, { kind: 'dining', op: 'add_dish', activityId,
    expectedRevision: host.table().revision, dish });
  send();
  host.scan();
  assert.equal(host.table().dishes.length, 1);
  for (const guest of [a, b]) {
    guest.scan();
    guest.invoke('accept', { activityId });
  }
  host.scan();
  a.scan();
  b.scan();
  a.change('add_dish', { dish, freeCookIngredients: ['鸡蛋', '豆腐'] });
  a.change('add_dish', { dish });
  assert.equal(a.table().dishes.length, 1);
  host.scan();
  a.scan();
  b.scan();
  assert.match(a.state().notice!, /版本/);
  assert.deepEqual(b.table().dishes[1], {
    name: '暖锅', flavor: '微辣', ingredients: ['鸡蛋', '豆腐'], addedBy: a.peerId, addedByName: '暮暮',
  });
  assert.deepEqual(b.table().freeCookIngredients, ['鸡蛋', '豆腐']);
  assert.throws(() => host.change('add_dish', { dish, freeCookIngredients: Array.from({ length: 11 }, (_, i) => '菜' + i) }), /12/);
  host.change('step');
  host.change('add_dish', { dish: { name: '沙拉' } });
  host.change('step');
  b.scan();
  b.change('add_dish', { dish: { name: '炖汤' }, freeCookIngredients: ['萝卜'] });
  host.scan();
  host.change('step', { stage: 'dining' });
  host.change('add_dish', { dish: { name: '米饭' } });
  a.scan();
  a.change('add_dish', { dish: { name: '果盘' } });
  host.scan();
  send();
  host.scan();
  a.scan();
  b.scan();
  assert.equal(host.table().dishes.length, 6);
  assert.deepEqual(a.table().dishes, host.table().dishes);
  assert.deepEqual(b.table().freeCookIngredients, ['鸡蛋', '豆腐', '萝卜']);
  assert.throws(() => a.change('add_dish', { dish }), /6/);
  assert.throws(() => host.change('add_dish', { dish }), /6/);
});

test('聚餐动作认实际席位和本机主人，点名、菜品和自定义文案同步到现场与食记', t => {
  const { host, a, b, invite } = fixture(t, 1);
  a.r.invoke('neighborhood_profile_save', { ownerName: '阿梨' });
  const id = invite(host, a, b);
  a.invoke('accept', id);
  host.scan();
  assert.throws(() => host.change('action', { action: 'custom', customLabel: '招手' }), /阶段/);
  host.change('set_dishes', { dishes });
  host.change('step');
  host.change('action', { action: 'prep_help', targetPeerId: 'all' });
  assert.equal(host.table().actions[0].targetName, '大家');
  host.change('step');
  host.change('action', { action: 'custom', customLabel: '系围裙', targetPeerId: 'owner' });
  assert.equal(host.table().actions[1].targetName, '主人');
  host.change('step', { stage: 'dining' });
  a.scan();
  for (const customLabel of [undefined, '  ', '花'.repeat(41)]) {
    assert.throws(() => a.change('action', { action: 'custom', customLabel }), /自定义/);
  }
  assert.throws(() => host.change('action', { action: 'toast', actorRole: 'guest' }), /身份/);
  assert.throws(() => host.change('action', { action: 'toast', targetPeerId: b.peerId }), /在场/);
  const expectedRevision = host.table().revision;
  a.r.transport.send(host.peerId, { kind: 'dining', op: 'action', ...id, expectedRevision, action: 'toast', targetPeerId: b.peerId });
  host.scan();
  assert.equal(host.table().revision, expectedRevision);
  a.r.dining.action({ ...id, expectedRevision, action: 'custom', actorRole: 'owner', targetPeerId: host.peerId,
    targetName: '冒名', dishName: '番茄炒蛋', customLabel: '夹了一筷子' }, false);
  host.scan();
  assert.match(host.r.snapshot().rooms[0].messages.at(-1)!.text, /阿梨.*@朝朝 .*夹了一筷子.*番茄炒蛋/);
  host.change('action', { action: 'pass_dish', targetName: '暮暮', dishName: '番茄炒蛋', actorName: '冒名' });
  const result = host.change('finish') as SharedMealResult;
  a.scan();
  assert.deepEqual(a.list()[0].publicResult.actions, result.actions);
  assert.equal(result.actions.at(-1)?.actorName, '朝朝');
  assert.equal(result.actions.at(-1)?.targetPeerId, a.peerId);
  assert.equal(result.actions.at(-2)?.actorRole, 'owner');
  assert.equal(result.actions.at(-2)?.targetName, '朝朝');
});

test('三实例合作，主厨校验阶段、席位与版本，离席仍收到独立食记，重复十次不复写', async t => {
  const { host, a, b, invite } = fixture(t);
  const frames: NeighborhoodDiningState[] = [];
  a.r.stream('life', { send: s => frames.push(JSON.parse(s).snapshot.dining) });
  const id = invite(host, a, b);
  assert.equal(frames.at(-1)?.invites[0].title, '冬夜围炉');
  assert.throws(() => invite(host, a), /进行中/);
  a.invoke('accept', id);
  assert.throws(() => invite(a, host), /进行中/);
  b.invoke('decline', id);
  host.scan();
  a.scan();
  b.scan();
  assert.deepEqual(host.table().participants.map(p => p.status), ['joined', 'joined', 'declined']);
  assert.throws(() => a.change('set_dishes', { dishes }), /主厨/);
  assert.throws(() => a.change('finish'), /主厨/);
  assert.throws(() => host.change('finish'), /聚餐阶段/);
  for (const rows of [[], Array(7).fill(dishes[0]), [{ name: ' ' }], [{ name: '菜'.repeat(25) }]]) {
    assert.throws(() => host.change('set_dishes', { dishes: rows }));
  }
  host.change('set_dishes', { dishes });
  assert.throws(() => host.change('step', { stage: 'dining' }), /顺序/);
  host.change('step', { stage: 'preparing' });
  host.change('action', { action: 'set_table' });
  for (const [cookStep, action] of [['prep', 'wash_cut'], ['heat', 'stir_fry'], ['season', 'taste_season'], ['plate', 'plate_dish']]) {
    host.change('step', { stage: 'cooking', cookStep });
    a.scan();
    const rev = host.table().revision;
    assert.throws(() => a.change('action', { action: 'clink_glasses' }), /阶段/);
    assert.throws(() => host.change('step', { expectedRevision: rev - 1 }), /版本/);
    host.change('action', { action, expectedRevision: rev - 1 });
    a.change('action', { action, note: '我来帮忙' });
    a.change('action', { action });
    b.r.transport.send(host.peerId, { kind: 'dining', op: 'action', ...id, expectedRevision: rev + 1, action: 'wash_cut' });
    host.scan();
    a.scan();
    assert.equal(host.table().revision, rev + 3);
    assert.equal(frames.at(-1)?.active?.actions.at(-1)?.action, action);
    assert.equal(a.state().notice, undefined);
    assert.deepEqual(a.table().actions, host.table().actions);
  }
  host.change('step', { stage: 'dining' });
  a.scan();
  a.change('action', { action: 'clink_glasses' });
  host.scan();
  a.invoke('leave', id);
  host.scan();
  assert.equal(a.state().active, null);
  assert.equal(host.table().participants[1].status, 'left');
  host.change('action', { action: 'serve_food' });
  const result = host.change('finish') as SharedMealResult;
  assert.equal(host.state().active, null);
  assert.equal(result.actions.length, 15);
  assert.deepEqual(result.dishes, [{ name: '番茄炒蛋', flavor: '酸甜' }]);
  assert.deepEqual(result.participants.map(p => p.displayName), ['朝朝', '暮暮']);
  a.scan();
  b.scan();
  assert.equal(frames.at(-1)?.recentMeals.length, 1);
  assert.equal(b.list().length, 0);
  assert.ok(!existsSync(b.file));
  assert.notEqual(host.list()[0].id, a.list()[0].id);
  host.invoke('meal_update', { ...id, myNote: '我的锅', myRating: 4, starred: true });
  a.invoke('meal_update', { ...id, myNote: '我的菜', myRating: 5, publicResult: {} });
  for (const myRating of [0, 6, 3.5, '4']) assert.throws(() => a.invoke('meal_update', { ...id, myRating }));
  assert.doesNotMatch(JSON.stringify(project({ kind: 'dining', op: 'result', result: Object.assign({}, result, host.list()[0]) })), /我的锅|myNote|starred|myRating|publicResult/);
  for (let i = 0; i < 10; i++) {
    const packet = host.r.transport.send(a.peerId, { kind: 'dining', op: 'result', result });
    assert.doesNotMatch(JSON.stringify(packet), /冬夜围炉|番茄炒蛋/);
  }
  const guest = await a.restart();
  guest.scan();
  for (const [p, note, rating, star] of [[guest, '我的菜', 5, false], [host, '我的锅', 4, true]] as const) {
    const rows = p.list();
    assert.equal(rows.length, 1);
    assert.deepEqual(JSON.parse(readFileSync(p.file, 'utf8')), rows);
    const [m] = rows;
    assert.deepEqual([m.myNote, m.myRating, m.starred], [note, rating, star]);
    assert.deepEqual(m.publicResult, result);
  }
  guest.invoke('meal_delete', id);
  host.r.transport.send(guest.peerId, { kind: 'dining', op: 'result', result });
  guest.scan();
  assert.deepEqual(guest.list(), []);
  assert.equal(host.list().length, 1);
});

test('双向权限、撤销、暂停与取消，其他邻居不能冒充主厨', t => {
  const { host, a, b, invite, joinTable } = fixture(t);
  host.allow(a.peerId, false);
  assert.throws(() => invite(host, a), /权限/);
  a.scan();
  assert.throws(() => invite(a, host), /权限/);
  host.allow(a.peerId, true);
  a.scan();
  a.allow(host.peerId, false);
  host.scan();
  assert.throws(() => invite(host, a), /权限/);
  a.allow(host.peerId, true);
  host.scan();
  const id = joinTable(host, a);
  b.r.transport.send(host.peerId, { kind: 'dining', op: 'close', ...id });
  host.scan();
  assert.equal(host.table().activityId, id.activityId);
  a.allow(host.peerId, false);
  assert.equal(a.state().active, null);
  host.scan();
  assert.equal(host.table().participants.length, 1);
  host.invoke('leave', id);
  a.allow(host.peerId, true);
  host.scan();
  const next = invite(host, a, b);
  a.invoke('accept', next);
  host.scan();
  a.scan();
  host.invoke('leave', next);
  a.scan();
  b.scan();
  assert.equal(a.state().active, null);
  assert.match(a.state().notice!, /结束/);
  assert.deepEqual(b.state().invites, []);
  assert.match(b.state().notice!, /结束/);
  joinTable(host, a);
  host.r.invoke('neighborhood_pause', { cancelActivities: true });
  a.scan();
  assert.equal(a.state().active, null);
  assert.throws(() => invite(host, a), /暂停/);
  host.r.invoke('neighborhood_resume');
  a.scan();
  joinTable(host, a);
  a.r.invoke('neighborhood_pause', { cancelActivities: true });
  host.scan();
  assert.equal(host.table().participants.length, 1);
  assert.equal(a.list().length + host.list().length, 0);
});

test('两位客人同时在席，跨桌邀请互斥，离席后旧桌结算不影响新桌', t => {
  const { host, a, b, invite } = fixture(t);
  const id = invite(host, a, b);
  a.invoke('accept', id);
  b.invoke('accept', id);
  host.scan();
  host.change('set_dishes', { dishes });
  host.change('step');
  host.change('step');
  a.scan();
  b.scan();
  a.change('action', { action: 'wash_cut' });
  b.change('action', { action: 'wash_cut' });
  host.scan();
  a.scan();
  b.scan();
  assert.equal(host.table().actions.length, 2);
  assert.deepEqual(new Set(host.table().actions.map(row => row.peerId)), new Set([a.peerId, b.peerId]));
  assert.deepEqual(a.table().actions, b.table().actions);
  assert.throws(() => a.invoke('create', { peerIds: [host.peerId] }), /进行中/);
  a.invoke('leave', id);
  host.scan();
  const other = invite(a, host);
  assert.throws(() => host.invoke('accept', other), /进行中/);
  for (let i = 0; i < 4; i++) host.change('step');
  b.scan();
  b.change('action', { action: 'share_bite' });
  host.scan();
  host.change('finish');
  a.scan();
  b.scan();
  assert.equal(a.table().activityId, other.activityId);
  assert.equal(b.state().active, null);
  assert.deepEqual(a.list()[0].publicResult, b.list()[0].publicResult);
  assert.equal(a.list()[0].publicResult.actions.at(-1)?.action, 'share_bite');
  host.invoke('accept', other);
  a.scan();
  host.scan();
  assert.equal(host.table().activityId, other.activityId);
  host.r.invoke('neighborhood_binding_remove', { peerId: a.peerId });
  a.scan();
  assert.equal(host.state().active, null);
  assert.equal(a.table().participants.length, 1);
});

test('旧权限默认开启，重启恢复餐桌，保留最近 120 份和旧星标，拒绝未入席的结果', async t => {
  const { host, a, b, joinTable } = fixture(t);
  const { local } = host.r.pairing.store;
  local.write('permissions.json', { [a.peerId]: { mail: false } });
  const old = Array.from({ length: 121 }, (_, i) => {
    const activityId = randomUUID();
    return { id: randomUUID(), activityId, publicResult: { activityId }, savedAt: 1000 - i, starred: i === 120, myNote: '' };
  });
  local.write('activities/meals.json', old);
  const chef = await host.restart();
  assert.equal(chef.r.pairing.get(a.peerId).sharedActivities, true);
  assert.equal(chef.r.pairing.get(a.peerId).mail, false);
  joinTable(chef, a);
  chef.change('set_dishes', { dishes });
  const guest = await a.restart();
  for (let i = 0; i < 6; i++) chef.change('step');
  const result = chef.change('finish') as SharedMealResult;
  guest.scan();
  assert.deepEqual(guest.list()[0].publicResult, result);
  chef.r.transport.send(b.peerId, { kind: 'dining', op: 'result', result: { ...result,
    participants: [...result.participants, { peerId: b.peerId, displayName: '小雪', status: 'joined' }] } });
  b.scan();
  assert.deepEqual(b.list(), []);
  assert.equal(chef.list().length, 121);
  assert.equal(chef.list()[119].id, old[118].id);
  assert.equal(chef.list()[120].id, old[120].id);
  chef.invoke('meal_update', { activityId: old[120].activityId, starred: false });
  assert.equal(chef.list().length, 120);
  result.title = '篡改返回值';
  assert.equal(chef.list()[0].publicResult.title, '冬夜围炉');
});

test('四套主题渲染邀约、厨房合作和独立食记，关闭时隐藏邻里分区', async t => {
  const { host, a, b, invite } = fixture(t);
  const id = invite(host, a, b);
  const invitation = b.r.snapshot();
  a.invoke('accept', id);
  host.scan();
  host.change('set_dishes', { dishes });
  host.change('step');
  host.change('step');
  host.change('action', { action: 'wash_cut', note: '洗得干干净净' });
  const cooking = host.r.snapshot();
  const cookingWatching = {
    ...cooking,
    dining: { ...cooking.dining, active: cooking.dining.active ? { ...cooking.dining.active, ownerJoined: false } : null },
  };
  for (let i = 0; i < 4; i++) host.change('step');
  host.change('finish');
  a.scan();
  a.invoke('meal_update', { ...id, myNote: '下次还要来', myRating: 5, starred: true });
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
  const { MealsTab } = await load('dining/MealsTab');
  const ctx = { signal: new AbortController().signal, invoke: assert.fail, stream: assert.fail };
  for (const skin of ['cream', 'starlight', 'sea', 'sakura']) {
    const render = (component: ComponentType, props: object) => renderToStaticMarkup(createElement('div',
      { className: 'cw-root', 'data-skin': skin, 'data-theme': skin === 'starlight' ? 'dark' : 'light' },
      createElement(component, { ctx, initialSnapshot, ...props })));
    assert.match(render(LivingView, { data: invitation }), /多宠共同下厨与聚餐.*朝朝.*冬夜围炉.*入席.*婉拒/s);
    const watchingHtml = render(LivingView, { data: cookingWatching });
    assert.ok(watchingHtml.includes('中途加入一起下厨'), '未同行时应展示中途加入按钮');
    assert.ok(watchingHtml.includes('轻轻喊她们推进下一步'), '未同行时应保留推进下一步按钮');
    assert.ok(!watchingHtml.includes('动作篮'), '未同行时应收起互动动作篮');
    assert.ok(!watchingHtml.includes('现场消息内容'), '未同行时应收起现场发言输入框');
    const html = render(LivingView, { data: cooking });
    for (const label of ['主厨', '暮暮', '番茄炒蛋', '备菜', '洗菜切菜', '洗得干干净净', '现场消息内容',
      '切阶段 / 做动作时顺带同步到现场对话并喊伙伴回应', '再加一道菜', '互动对象', '动作篮', 'cw-dining-steps']) {
      assert.ok(html.includes(label), label);
    }
    const data = { meals: [] };
    // 列表页：清爽原生融进原版食记流（不再另起割裂区块堆砌感言大框与评分墙）。
    const meals = render(MealsTab, { data, neighborhoodEnabled: true });
    for (const label of ['🏠 邻里聚餐', '朝朝', '暮暮', '番茄炒蛋', '下次还要来', '翻开食记', '★ 5 / 5', '取消珍藏', '再约一次']) {
      assert.ok(meals.includes(label), label);
    }
    assert.doesNotMatch(meals, /✨ 请她亲笔写感言|刷新聚餐食记/);
    // 点击/深链打开精装 OutingDialog 详情阅读弹窗，感想与默认展开的对话位于核心首屏位。
    const detail = render(MealsTab, { data, neighborhoodEnabled: true, targetId: 'nb-meal-' + id.activityId });
    for (const label of ['role="dialog"', '餐后感想', '✨ 请她亲笔写感言', '💬 那天她们聊了什么', '厨房合作高光', '5 星', '删除本机记录', '存私房菜']) {
      assert.ok(detail.includes(label), label);
    }
    assert.match(detail, /<details class="cw-nb-archive" open="">/);
    assert.ok(detail.indexOf('餐后感想') < detail.indexOf('💬 那天她们聊了什么'));
    assert.ok(detail.indexOf('💬 那天她们聊了什么') < detail.indexOf('厨房合作高光'));
    assert.doesNotMatch(render(MealsTab, { data, neighborhoodEnabled: false }), /邻里聚餐|下次还要来|删除本机记录/);
    assert.doesNotMatch(render(MealsTab, { data }), /邻里聚餐/);
  }
});

test('共厨按入席权限唯一建房，拒绝旁观加入，离席、撤权和收桌清除双方房间', t => {
  const { host, a, b, invite, joinTable } = fixture(t);
  const id = invite(host, a, b);
  assert.equal(host.r.lounge.rooms.size, 0);
  a.invoke('accept', id);
  host.scan();
  a.scan();
  const room = host.r.snapshot().rooms[0];
  assert.deepEqual(room.binding, { ...id, kind: 'dining' });
  assert.equal(a.r.snapshot().rooms[0].roomId, room.roomId);
  b.r.lounge.join(room.roomId, host.peerId);
  host.scan();
  b.scan();
  assert.equal(b.r.lounge.rooms.size, 0);
  b.invoke('accept', id);
  host.scan();
  b.scan();
  a.scan();
  assert.equal(host.r.lounge.rooms.size, 1);
  assert.equal(b.r.snapshot().rooms[0].roomId, room.roomId);
  assert.equal(a.r.snapshot().rooms[0].members.length, 3);
  a.invoke('leave', id);
  assert.equal(a.r.lounge.rooms.size, 0);
  host.scan();
  b.scan();
  assert.equal(b.r.snapshot().rooms[0].members.length, 2);
  b.r.invoke('neighborhood_permissions_save', { peerId: host.peerId, permissions: { lounge: false } });
  host.scan();
  assert.equal(host.r.lounge.rooms.size + b.r.lounge.rooms.size, 0);
  assert.ok(b.table());
  host.invoke('leave', id);
  b.scan();
  joinTable(host, b);
  assert.equal(host.r.lounge.rooms.size + b.r.lounge.rooms.size, 0);
  host.invoke('leave', { activityId: host.table().activityId });
  a.scan();
  joinTable(host, a);
  host.change('set_dishes', { dishes });
  for (let i = 0; i < 6; i++) host.change('step');
  host.change('finish');
  a.scan();
  assert.equal(host.r.lounge.rooms.size + a.r.lounge.rooms.size, 0);
});

test('宿主只回传通知自身时，从全源事件库捕获私聊，拒收转写和迟到的混批气泡', t => {
  const { host, a, joinTable } = fixture(t);
  const { activityId } = joinTable(host, a);
  a.r.invoke('neighborhood_profile_save', { displayName: '小鲸鱼' });
  host.scan();
  assert.equal(host.table().participants.find(p => p.peerId === a.peerId)?.displayName, '小鲸鱼');
  host.change('set_dishes', { dishes });
  for (let i = 0; i < 6; i++) host.change('step');
  host.change('finish');
  const runtime = host.r;
  const world = create({ cfg: { ...defaults(), builtinNeighborhoodEnabled: true }, dataDir: host.privateDir,
    timezone: 'Asia/Shanghai', botName: '甲', secret: () => '' } as never) as any;
  world.neighborhood = runtime;
  const events: any[] = [], queue: any[] = [];
  const store = {
    latestCursor: () => events.length,
    range: ({ origin, source, fromCursor, limit }: any) => events.filter(e =>
      (!origin || e.origin === origin) && (!source || e.source === source) && e.cursor >= fromCursor).slice(-limit),
  };
  const adapter = (runtime.notices as any).host;
  adapter.store = store;
  adapter.pushDeferred = (e: any) => queue.push(e);
  const add = (event: any) => events.push({ cursor: events.length + 1, origin: 'external', source: 'desktop-pet', ...event });
  const human = { type: 'desktop-pet.message', senderKey: 'desktop-pet.chat', text: '别发出去' };
  const speech = { senderKey: 'desktop-pet.self', meta: { kind: 'say' }, text: '仅供私聊' };
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  for (const timing of ['投递前', '轮末', '语音转写', '正常']) {
    now += 8000;
    runtime.notices.ask('dining', activityId);
    assert.equal(runtime.snapshot().noticeStatus.cooldownRemainingMs, 8000);
    const event = queue.shift();
    assert.ok(event.render());
    if (timing === '投递前') add(human);
    world.onEventsSettled([event], 'delivered');
    if (timing === '投递前') assert.equal(world.pendingNeighborhoodNote, undefined);
    if (timing === '轮末') add(human);
    add({ ...speech, meta: { kind: 'transcript' } });
    if (timing === '正常') {
      add({ ...human, contextDelivery: 'archive-only' });
      add({ type: 'companion.context' });
      add({ ...speech, meta: { kind: 'say', beats: [{ text: '好香' }, { text: '再来一碗' }] } });
    } else if (timing !== '语音转写') add(speech);
    world.onTurnEnded();
    assert.equal(host.list()[0].myNote, timing === '正常' ? '好香\n再来一碗' : '');
    assert.equal(runtime.privateTurn || runtime.snapshot().noticeStatus.pending, false);
  }
});

test('共厨先存接受意图，再发包。首投与回执丢失后重连按原结果结算一次', async t => {
  const { host, a, invite } = fixture(t);
  const id = invite(host, a);
  const file = 'activities/dining.json';
  const read = (p: typeof a) => p.r.transport.store.local.read<any>(file, null);
  const guestSend = a.r.transport.send.bind(a.r.transport);
  a.r.transport.send = (peer, event) => {
    if (event.kind === 'dining' && event.op === 'accept') {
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
  assert.equal(guest.table().activityId, id.activityId);
  const send = host.r.transport.send.bind(host.r.transport);
  const failures = t.mock.method(host.r.transport.hooks, 'error', () => {});
  host.r.transport.send = (peer, event) => {
    if (event.kind === 'dining' && event.op === 'result') {
      assert.deepEqual(read(host).pendingResults[0].peers, [guest.peerId]);
      assert.deepEqual(read(host).pendingResults[0].result, JSON.parse(JSON.stringify(event.result)));
      throw new Error('模拟首次投递失败');
    }
    return send(peer, event);
  };
  host.change('set_dishes', { dishes });
  for (let i = 0; i < 6; i++) host.change('step');
  host.r.transport.hooks.onPeerOnline!(guest.peerId);
  guest.scan();
  assert.equal(guest.table().revision, host.table().revision);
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
    event.kind === 'dining' && event.op === 'result_ack' ? undefined! : reply(peer, event);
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

test('收桌冻结后本机食记写入中断，重启只完成原结果，删除后补投不复活', async t => {
  const { host, a, joinTable } = fixture(t);
  const { activityId } = joinTable(host, a);
  host.change('set_dishes', { dishes });
  for (let i = 0; i < 6; i++) host.change('step');
  const local = host.r.transport.store.local;
  const write = local.write.bind(local);
  const failure = t.mock.method(local, 'write', (key: string, data: unknown, unique?: boolean) => {
    if (key === 'activities/meals.json') throw new Error('模拟归档中断');
    write(key, data, unique);
  });
  assert.throws(() => host.change('finish'), /模拟归档中断/);
  failure.mock.restore();
  const frozen = local.read<any>('activities/dining.json', null).pendingResults[0];
  assert.equal(frozen.archivePending, true);
  const resumed = await host.restart();
  assert.equal(resumed.state().active, null);
  assert.deepEqual(resumed.list()[0].publicResult, frozen.result);
  const deliver = () => resumed.r.transport.hooks.onPeerOnline!(a.peerId);
  deliver();
  a.scan();
  assert.deepEqual(a.list()[0].publicResult, frozen.result);
  a.invoke('meal_delete', { activityId });
  deliver();
  a.scan();
  resumed.scan();
  assert.deepEqual(a.list(), []);
  assert.deepEqual(local.read<any>('activities/dining.json', null).pendingResults, []);
});

test('三宠同时加菜与互动全部确认，重名、假菜和过期的流程操作不能混入', t => {
  const { host, a, b, invite } = fixture(t);
  const id = invite(host, a, b);
  for (const p of [a, b]) p.invoke('accept', id);
  host.scan();
  host.change('set_dishes', { dishes });
  host.change('step');
  a.scan();
  b.scan();
  const expectedRevision = host.table().revision;
  for (const [i, p] of [a, b, host].entries()) {
    p.change('add_dish', { expectedRevision, dish: { name: '家常菜' + i } });
    p.change('action', { expectedRevision, action: 'prep_help', dishName: '  番茄炒蛋  ' });
  }
  host.scan();
  a.scan();
  b.scan();
  for (const p of [host, a, b]) {
    assert.equal(p.table().revision, expectedRevision + 6);
    assert.deepEqual(p.table().dishes.map(d => d.name).sort(), ['家常菜0', '家常菜1', '家常菜2', '番茄炒蛋']);
    assert.equal(p.table().actions.length, 3);
    assert.ok(p.table().actions.every(row => row.dishName === '番茄炒蛋'));
    assert.throws(() => p.change('action', { action: 'prep_help', dishName: '藏起来的菜' }), /菜单/);
  }
  assert.throws(() => host.change('add_dish', { dish: { name: ' 家常菜1 ' } }), /重复/);
  assert.throws(() => host.change('set_dishes', { expectedRevision, dishes }), /版本/);
  assert.throws(() => host.change('step', { expectedRevision }), /版本/);
  a.r.transport.send(host.peerId, { ...id, kind: 'dining', op: 'action', action: 'prep_help', expectedRevision, dishName: '不存在' });
  host.scan();
  assert.equal(host.table().actions.length, 3);
});

test('暂停保留餐桌，最后客人离席后可召回并补邀，空桌收桌时仍为离席者补结算', t => {
  const { host, a, b, joinTable } = fixture(t);
  const id = joinTable(host, a);
  host.change('set_dishes', { dishes });
  host.change('step');
  a.scan();
  a.change('action', { action: 'prep_help' });
  host.scan();
  const before = host.table();
  host.r.invoke('neighborhood_pause');
  a.scan();
  assert.deepEqual(host.table(), before);
  assert.equal(a.table().revision, before.revision);
  assert.throws(() => host.change('step'), /暂停/);
  host.r.invoke('neighborhood_resume');
  assert.throws(() => a.invoke('invite_more', { ...id, peerIds: [b.peerId] }), /主厨/);
  a.invoke('leave', id);
  host.scan();
  assert.throws(() => host.change('step'), /入席/);
  host.invoke('invite_more', { ...id, peerIds: [a.peerId, b.peerId] });
  for (const p of [b, a]) {
    p.scan();
    p.invoke('accept', id);
    host.scan();
  }
  assert.equal(host.table().participants.filter(p => p.status === 'joined').length, 3);
  host.change('step', { stage: 'dining' });
  for (const p of [a, b]) {
    p.scan();
    assert.equal(p.table().actions.length, 1);
    p.invoke('leave', id);
  }
  host.scan();
  host.invoke('invite_more', { ...id, peerIds: [a.peerId] });
  a.scan();
  a.r.invoke('neighborhood_pause');
  assert.throws(() => host.change('finish', { expectedRevision: 1 }), /版本/);
  host.change('finish');
  a.scan();
  assert.equal(a.list().length, 0);
  a.r.invoke('neighborhood_resume');
  b.scan();
  assert.equal(a.state().invites.length, 0);
  for (const p of [a, b]) assert.deepEqual(p.list()[0].publicResult, host.list()[0].publicResult);
});

test('仅共享目录在线时仍遵守客人审核设置，暂停恢复保留原活动房和冷却', t => {
  const { host, a, joinTable } = fixture(t);
  const review = (publishMode: string) => a.r.invoke('neighborhood_permissions_save', { peerId: host.peerId, permissions: { publishMode } });
  review('manual_confirm');
  const id = joinTable(host, a);
  const room = host.r.snapshot().rooms[0];
  assert.equal(host.r.activityUpdate('dining', host.peerId, true), 'pending');
  assert.equal(room.messages.length, 0);
  const pending = host.r.snapshot().drafts[0];
  host.r.invoke('neighborhood_pause');
  assert.equal(host.r.snapshot().drafts.length, 0);
  assert.throws(() => host.r.invoke('neighborhood_draft_approve', { grantId: pending.grantId }), /失效/);
  host.r.invoke('neighborhood_resume');
  assert.equal(host.r.snapshot().rooms[0].roomId, room.roomId);
  review('trusted_auto');
  host.scan();
  assert.equal(host.r.activityUpdate('dining', host.peerId, true), 'cooldown');
  assert.equal(host.r.transport.requiresReview(a.peerId), false);
  assert.equal(host.table().activityId, id.activityId);
});
