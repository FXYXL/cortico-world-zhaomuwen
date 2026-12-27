import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { companionDefaults } from '../src/config.ts';
import { readDiningState, readPantry, writeDiningState, writePantry } from '../src/dining/store.ts';
import { startFocusSession, pauseFocusSession } from '../src/life/focus.ts';
import { listLetters, sendLetter } from '../src/life/letters.ts';
import { writeOutingKeepsakes, writeOutingState } from '../src/outing/store.ts';
import { cameraFrame, cameraPreset, homeView, roomComposition } from '../src/room/diorama.ts';
import { buildRoomSnapshot } from '../src/room/service.ts';
import { createRoomSpace, listRoomSpaces, moveRoomObject, readRoomState, updateRoomSpace } from '../src/room/store.ts';
import type { RoomObject, RoomVector } from '../src/room/types.ts';
import { readGalleryImageDataUrl, readGalleryRecords } from '../src/studio/imggen-store.ts';
import { CompanionWorld } from '../src/world.ts';

function temp(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'cw-live-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('跨房搬家保留模型、大小和动作，转入平面房间后清除空间坐标', t => {
  const dir = temp(t);
  const obj: RoomObject = {
    id: 'record', label: '唱机', visible: true, x: 32, y: 66, scale: .8, zIndex: 19,
    model3d: 'vinyl_player_3d', placement3d: { mode: 'standee', pos: [2, 0, -1], scale: .61 },
    action: { type: 'send_cue', text: '来听唱片' },
  };
  const main = readRoomState(dir);
  updateRoomSpace(dir, 'main', { layoutPreset: 'bedroom', objects: [...main.objects, obj] });
  const target = createRoomSpace(dir, { name: '书房', layoutPreset: 'diorama_living' }).room;
  const before = readRoomState(dir);
  assert.throws(() => moveRoomObject(dir, 'main', target.id, main.objects[0].id), /内置/);
  assert.throws(() => moveRoomObject(dir, 'main', 'main', obj.id), /已经/);
  assert.throws(() => moveRoomObject(dir, 'main', 'unknown', obj.id), /不存在/);
  assert.deepEqual(readRoomState(dir), before);
  const moved = moveRoomObject(dir, 'main', target.id, obj.id);
  assert.equal(moved.targetRoomName, '书房');
  const [source, dest] = listRoomSpaces(readRoomState(dir));
  assert.equal(source.objects.some(o => o.id === obj.id), false);
  const copy = dest.objects.find(o => o.id === obj.id)!;
  assert.deepEqual(copy.action, obj.action);
  assert.equal(copy.model3d, obj.model3d);
  assert.deepEqual(copy.placement3d, { mode: 'cabinet', pos: [0, 0, 0], shelfIndex: 0, storedInCabinet: false, scale: .61 });
  moveRoomObject(dir, target.id, 'main', obj.id);
  const remaining = listRoomSpaces(readRoomState(dir)).flatMap(r => r.objects.filter(o => o.id === obj.id));
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].placement3d, undefined);
});

test('露台主副房日程与空间站位匹配，切换和重置只替换默认坐标', t => {
  const dataDir = temp(t), layoutPreset = 'diorama_terrace';
  const room = createRoomSpace(dataDir, { name: '花房', layoutPreset, isoConfig: {
    windowScenic: 'cloud_sea', hiddenFurniture: ['swing', 'greenhouse', 'telescope'],
  } }).room;
  const { plan } = roomComposition(layoutPreset);
  assert.deepEqual(room.spots.map(s => s.label), ['藤编吊椅', '下午茶桌', '观星望远镜', '花房窗边', '外出中']);
  assert.deepEqual(room.isoConfig, { windowScenic: 'cloud_sea', hiddenFurniture: ['swing', 'greenhouse', 'telescope'] });
  for (const p of [...room.objects, ...room.spots.filter(s => !s.isAway)]) {
    const key = 'action' in p ? (p.builtinKey === 'window' ? 'windowPane' : p.builtinKey!) : p.id;
    if (!('action' in p)) assert.deepEqual(p.pos3d, plan.anchors[key]);
    const [x, y] = cameraFrame().project(plan.anchors[key]);
    assert.ok(Math.hypot(x - p.x, y - p.y) < .001);
  }
  for (const [activity, key] of [['在阳台晒太阳', 'sofa'], ['去露台看星星', 'stargaze'], ['喝下午茶', 'tea'], ['种花', 'window']]) {
    const snap = buildRoomSnapshot({ dataDir, tz: 'Asia/Shanghai', now: new Date('2026-06-12T08:00:00Z'),
      sleeping: false, activity, location: '', weather: null, journal: [], openTodosCount: 0, openPromisesCount: 0 });
    assert.deepEqual(snap.presence.pos3d, plan.anchors[key]);
  }
  const main = updateRoomSpace(dataDir, 'main', { layoutPreset }).room;
  assert.deepEqual(main.spots, room.spots);
  const bedroom = updateRoomSpace(dataDir, 'main', { layoutPreset: 'diorama_bedroom' }).room;
  assert.equal(bedroom.spots.length, 5);
  assert.ok(bedroom.spots.every(s => !s.pos3d));
  const moved = { ...room.spots[0], pos3d: [1, .08, 1] as RoomVector };
  updateRoomSpace(dataDir, room.id, { spots: [moved, ...room.spots.slice(1)] });
  assert.deepEqual(updateRoomSpace(dataDir, room.id, { resetIsoSpots: true }).room.spots, room.spots);
});

test('和风庭院茶室主房匹配日程，内置热点、站位和家具开关可回读，入睡自动熄灯', t => {
  const dataDir = temp(t), layoutPreset = 'diorama_tatami';
  const room = updateRoomSpace(dataDir, 'main', { layoutPreset,
    isoConfig: { hiddenFurniture: ['shishiodoshi', 'kotatsu'], windowScenic: 'misty_forest' } }).room;
  const { plan } = roomComposition(layoutPreset);
  assert.deepEqual(room.spots.map(s => s.label), ['暖被炉边', '缘侧廊下', '茶室书案', '枯山水庭院', '外出中']);
  assert.deepEqual(listRoomSpaces(readRoomState(dataDir))[0].isoConfig?.hiddenFurniture, ['shishiodoshi', 'kotatsu']);
  for (const item of [...room.objects, ...room.spots.filter(s => !s.isAway)]) {
    const key = 'action' in item ? (item.builtinKey === 'window' ? 'windowPane' : item.builtinKey!) : item.id;
    if (!('action' in item)) assert.deepEqual(item.pos3d, plan.anchors[key]);
    const [x, y] = cameraFrame().project(plan.anchors[key]);
    assert.ok(Math.hypot(x - item.x, y - item.y) < .001, key);
  }
  const input = { dataDir, tz: 'Asia/Shanghai', now: new Date('2026-06-12T14:00:00Z'),
    sleeping: false, activity: '', location: '', weather: null, journal: [], openTodosCount: 0, openPromisesCount: 0 };
  for (const [activity, spot] of [['和室喝茶', 'kotatsu'], ['去榻榻米品茶', 'kotatsu'], ['缘侧赏枫', 'engawa'],
    ['茶室写字', 'desk'], ['庭院听水', 'window']]) {
    const snap = buildRoomSnapshot({ ...input, activity });
    assert.deepEqual(snap.presence.pos3d, plan.anchors[spot], activity);
    assert.equal(snap.env.ceilingLightOn, true);
  }
  assert.equal(buildRoomSnapshot({ ...input, sleeping: true }).env.ceilingLightOn, false);
  const old = updateRoomSpace(dataDir, 'main', { layoutPreset: 'diorama_bedroom' }).room;
  assert.equal(old.spots.length, 5);
  assert.ok(old.spots.every(s => !s.pos3d));
});

test('房间快照分离未读来信和到期胶囊，过滤失效留饭和已摆拾物，不改变信件状态', t => {
  const dataDir = temp(t), tz = 'Asia/Shanghai';
  const now = new Date('2026-06-12T08:00:00Z'), time = now.getTime();
  const context = { dataDir, tz, now, sleeping: false, activity: '', location: '', weather: null, journal: [],
    openTodosCount: 0, openPromisesCount: 0 };
  const active = { ...context, diningEnabled: true, lettersEnabled: true, outingEnabled: true };
  const earlier = time - 3 * 86400000;
  for (const unlockDate of ['2026-06-11', '2026-06-15']) {
    sendLetter(dataDir, 'owner', 'capsule', { title: '未来', body: '秘密', unlockDate }, earlier, tz);
  }
  sendLetter(dataDir, 'companion', 'letter', { title: '春天', body: '你好' }, time, tz);
  sendLetter(dataDir, 'owner', 'letter', { title: '回信', body: '早安' }, time, tz);
  const before = listLetters(dataDir, time, tz);
  const pantry = readPantry(dataDir);
  const portion = { dishName: '饭团', by: '主人', note: '', createdAt: earlier };
  pantry.leftovers = [
    { ...portion, id: 'new', createdAt: time - 100, dishName: '咖喱' }, { ...portion, id: 'old' },
    { ...portion, id: 'gone', eatenAt: time }, { ...portion, id: 'expired', expiresAt: time },
  ];
  writePantry(dataDir, pantry);
  const meal = readDiningState(dataDir);
  meal.session = {
    id: 'meal', stage: 'cooking', mode: 'cook', cookPace: 'light', date: '2026-06-12', mealSlot: '晚餐',
    weatherText: '晴', companion: '', startedAt: earlier, usedIngredients: [], unlockedSecrets: [], note: '',
    dishes: [{ id: 'soup', name: '热汤', ingredients: [], flavors: ['鲜'], temp: '热', texture: '软', aroma: '香', bite: '暖' }],
    interactions: [], photos: [],
  };
  writeDiningState(dataDir, meal);
  writeOutingState(dataDir, { session: { id: 'trip', placeName: '湖畔' } as never, trips: [], footprints: {} });
  writeOutingKeepsakes(dataDir, [{ id: 'a' }, { id: 'b', roomPlacement: { roomId: 'main' } }] as never);
  startFocusSession(dataDir, { taskTitle: '读书', plannedMinutes: 5 }, time - 100);
  const live = buildRoomSnapshot(active).live!;
  assert.deepEqual(live.dining, { active: true, stage: 'cooking', dishNames: ['热汤'], leftoverCount: 2, latestLeftoverDish: '咖喱' });
  assert.deepEqual(live.focus, { active: true, mode: 'work', label: '读书', remainingSec: 300 });
  assert.deepEqual(live.letters, { unreadCount: 1, dueCapsuleCount: 1, latestTitle: '春天' });
  assert.deepEqual(live.outing, { active: true, placeName: '湖畔', unplacedKeepsakeCount: 1 });
  meal.session.stage = 'dining';
  writeDiningState(dataDir, meal);
  assert.equal(buildRoomSnapshot(active).live?.dining?.stage, 'eating');
  pauseFocusSession(dataDir, time);
  assert.deepEqual(buildRoomSnapshot(context).live, {
    dining: { active: false, leftoverCount: 0 }, letters: { unreadCount: 0, dueCapsuleCount: 0 },
    outing: { active: false, unplacedKeepsakeCount: 0 }, focus: { active: false },
  });
  assert.deepEqual(listLetters(dataDir, time, tz), before);
});

test('拍立得接口只保存完整且大小合规的 PNG，照片和说明可从相册回读', async t => {
  const root = temp(t), dir = join(root, 'private-companion');
  const world = new CompanionWorld({ dataDir: root, timezone: 'Asia/Shanghai',
    cfg: { ...companionDefaults(), builtinRoomEnabled: true } } as never);
  t.after(() => world.stop());
  const capture = async (dataUrl: string) => world.webUi().invoke!('life', 'room_capture_gallery',
    [{ dataUrl, roomName: '窗边小屋', caption: '清晨 · 小雨' }]);
  const prefix = 'data:image/png;base64,';
  const png = prefix + 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  for (const invalid of [png.replace('png', 'jpeg'), prefix + 'YQ==', png.slice(0, -4), png + '!', prefix + 'A'.repeat(16 * 1024 * 1024 + 4)]) {
    await assert.rejects(capture(invalid), /PNG|12 MB/);
  }
  assert.equal(readGalleryRecords(dir).length, 0);
  const saved = await capture(png) as { ok: boolean; record: { id: string } };
  assert.equal(saved.ok, true);
  const [record] = readGalleryRecords(dir);
  assert.equal(record.id, saved.record.id);
  assert.equal(record.profileName, '3D 盲盒拍立得');
  assert.equal(record.category, 'photo');
  assert.match(record.prompt, /窗边小屋.*清晨.*小雨/);
  const photo = readGalleryImageDataUrl(dir, record.id);
  assert.ok(photo.ok);
  assert.equal(photo.dataUrl, png);
});

test('预设特写在五种户型和自定义蓝图中保持目标居中，归位还原全景', () => {
  for (const layout of ['diorama_bedroom', 'diorama_living', 'diorama_lounge', 'diorama_terrace', 'diorama_tatami'] as const) {
    const { plan, cabinetPos } = roomComposition(layout);
    assert.deepEqual(cameraPreset('home', layout), { ...homeView, zoom: .89 });
    assert.deepEqual(cameraPreset('home', layout, { exteriorMode: 'minimal' }), homeView);
    for (const shot of ['table', 'window', 'cabinet'] as const) {
      const view = cameraPreset(shot, layout);
      assert.ok(view.zoom > 1);
      const p: RoomVector = shot === 'window' ? (plan.tatami ? [2.96, 1, -2.03] : plan.terrace ? [1.52, 1.7, -3] : [plan.pane.x, 2, -4]) : shot === 'cabinet'
        ? [cabinetPos[0], 1, cabinetPos[2]] : plan.tatami ? [plan.kotatsuX, .75, plan.kotatsuZ] : plan.anchors.desk_journal;
      const [x, y] = cameraFrame(view).project(p);
      assert.ok(Math.hypot(x - 50, y - 50) < 11);
    }
  }
  const cfg = { customBlueprint: { basePreset: 'empty' as const, items: [
    { kind: 'desk' as const, pos: [2, 0, 1] as RoomVector }, { kind: 'cabinet' as const, pos: [1, 0, -2] as RoomVector },
  ] } };
  assert.equal(cameraPreset('table', 'diorama_living', cfg).panX, 2);
  assert.equal(cameraPreset('cabinet', 'diorama_living', cfg).panZ, -2);
});
