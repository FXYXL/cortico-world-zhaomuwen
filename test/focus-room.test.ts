import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { createSnapshotBackup, exportAssetBundle } from '../src/backup.ts';
import { companionDefaults } from '../src/config.ts';
import type { LifeService } from '../src/life/bridge.ts';
import { buildCalendarDayDetail, buildCalendarMonth } from '../src/life/calendar.ts';
import {
  buildFocusEnvLine, finishFocusSession, pauseFocusSession, readFocusState, resumeFocusSession,
  settleExpiredFocus, startFocusSession, summarizeFocusByDate, writeFocusState,
} from '../src/life/focus.ts';
import { readDayActual, writeDayPlan } from '../src/life/store.ts';
import { readRoomState, writeRoomState } from '../src/room/store.ts';
import { CompanionWorld } from '../src/world.ts';

const tz = 'America/New_York';
const minute = 60_000;
const start = Date.parse('2026-01-01T04:50:00Z');

function fixture(t: TestContext, now = start) {
  t.mock.timers.enable({ apis: ['Date'], now });
  const root = mkdtempSync(join(tmpdir(), 'cw-focus-'));
  const cfg = {
    ...companionDefaults(), builtinRoomEnabled: true, builtinDiningEnabled: true, lifeEngineEnabled: false,
    lifeFreeSlots: '', lifePlanTime: '', lifeJournalReminderEnabled: false, idleActivitiesEnabled: false,
    proactiveEnabled: false, weatherEnabled: false, holidayEnabled: false,
  };
  const world = new CompanionWorld({ dataDir: root, timezone: tz, cfg } as never);
  const internal = world as unknown as {
    dataDir: string; life: LifeService; tick(force: boolean): Promise<void>;
    maybeProactive(now: Date): Promise<boolean>; maybeIdleScreenProbe(now: Date): Promise<boolean>;
    push(type: string, text: string, trigger: string): Promise<unknown>;
    pushInternalEvent(type: string, text: string, meta: unknown): Promise<boolean>;
  };
  const dir = internal.dataDir;
  const events: { type: string; text: string }[] = [];
  t.mock.method(internal, 'pushInternalEvent', async (type: string, text: string) => {
    events.push({ type, text });
    return true;
  });
  const rpc = async (method: string, arg?: unknown): Promise<any> =>
    world.webUi().invoke('life', method, arg === undefined ? [] : [arg]);
  t.after(async () => {
    await world.stop();
    rmSync(root, { recursive: true, force: true });
  });
  return { world, internal, cfg, dir, rpc, events, move: (minutes: number) => t.mock.timers.tick(minutes * minute) };
}

test('未使用不落盘，暂停冻结时间，恢复与提前结束只累计有效分钟，休息不记第二轮', async t => {
  const { dir, rpc, move, events, internal } = fixture(t);
  assert.equal((await rpc('focus_overview')).active, null);
  assert.equal((await rpc('dashboard')).focusNow, null);
  assert.equal(buildFocusEnvLine(dir), '');
  await internal.tick(true);
  for (const plannedMinutes of [4, 181, 5.5]) assert.throws(() => startFocusSession(dir, { plannedMinutes }), /5–180/);
  assert.ok(!existsSync(join(dir, 'life', 'focus.json')));
  const s = startFocusSession(dir, { taskTitle: '编写测试', plannedMinutes: 45, breakMinutes: 5 });
  assert.throws(() => startFocusSession(dir, {}), /先结束/);
  move(3);
  pauseFocusSession(dir);
  move(50);
  assert.equal(buildFocusEnvLine(dir), '');
  assert.equal(settleExpiredFocus(dir, tz), null);
  assert.equal((await rpc('dashboard')).focusNow.remainingMs, 42 * minute);
  const resumed = resumeFocusSession(dir);
  assert.equal(resumed.endsAt, s.endsAt + 50 * minute);
  assert.equal(resumed.pausedTotalMs, 50 * minute);
  move(4);
  const result = finishFocusSession(dir, tz, { startBreak: true, note: '收工' })!;
  assert.equal(result.record?.actualMinutes, 7);
  assert.equal(result.record?.note, '收工');
  assert.equal(result.record?.date, '2026-01-01');
  assert.match(buildFocusEnvLine(dir), /专注小憩中（剩5分）/);
  move(5);
  assert.equal(settleExpiredFocus(dir, tz)?.session.status, 'break');
  assert.equal(settleExpiredFocus(dir, tz), null);
  assert.equal(readFocusState(dir).history.length, 1);
  assert.equal(events.length, 0);
});

test('到点结算幂等，迟到的后台检查按部署时区截止日归档，跨年年鉴和日历汇总一致', async t => {
  const { dir, move, rpc } = fixture(t);
  const first = startFocusSession(dir, { plannedMinutes: 5, taskTitle: '年末整理' });
  move(15);
  assert.equal(settleExpiredFocus(dir, tz)?.record?.endedAt, first.endsAt);
  assert.equal(settleExpiredFocus(dir, tz), null);
  assert.equal(readFocusState(dir).history.length, 1);
  const day = '2025-12-31';
  const actual = readDayActual(dir, day).done;
  assert.equal(actual.length, 1);
  assert.equal(actual[0].sourceRef, 'focus:' + first.id);
  assert.equal(actual[0].hm, '23:55');
  startFocusSession(dir, { plannedMinutes: 25 });
  move(25);
  settleExpiredFocus(dir, tz);
  const src = { dataDir: dir, today: '2026-01-01', tz, records: [], journal: [], todos: [], holidays: {} };
  const detail = buildCalendarDayDetail(day, src);
  assert.equal(detail.focus?.totalMinutes, 5);
  assert.equal(detail.focus?.sessions[0].taskTitle, '年末整理');
  assert.equal(buildCalendarMonth('2025-12', src).days.at(-1)?.focusMinutes, 5);
  assert.equal(summarizeFocusByDate(dir, src.today).completedSessions, 1);
  const period = { from: day, to: src.today };
  const book = await rpc('life_year_book_overview', period);
  assert.equal(book.stats.focusMinutes, 30);
  assert.equal(book.stats.focusSessions, 2);
  assert.ok(book.availableYears.includes('2025'));
  assert.equal((await rpc('life_year_book_overview', { year: '2025' })).stats.focusMinutes, 5);
  const exportBook = (format: string, range = period) => rpc('life_year_book_export', { ...range, format });
  assert.match((await exportBook('html')).content, /<b>30<\/b>专注分钟.*<b>2<\/b>专注轮次/);
  assert.match((await exportBook('markdown')).content, /专注分钟\s+30\s+- 专注轮次\s+2/);
  assert.doesNotMatch((await exportBook('markdown', { from: day, to: day.replace('2025', '2026') })).content, /年末整理/);
  assert.doesNotMatch((await exportBook('html', { from: '2025-01-01', to: '2025-01-02' })).content, /专注分钟|专注轮次/);
  const { today, week } = await rpc('focus_overview');
  assert.equal(today.totalMinutes, 25);
  assert.equal(week.totalMinutes, 30);
});

test('小房间落位与原状恢复，面板和后台竞争结算只发送一次小灶提示，失活后自愈', async t => {
  const { dir, rpc, events, internal, move, world } = fixture(t);
  const room = readRoomState(dir);
  Object.assign(room.character, { manualSpot: 'sofa', manualSetAt: start, manualStatus: '翻书' });
  writeRoomState(dir, room);
  const { active } = await rpc('focus_start', { taskTitle: '读论文', plannedMinutes: 25 });
  assert.equal(active.shieldActive, true);
  assert.equal(events[0].type, 'companion.focus.start');
  assert.match(events[0].text, /25 分钟.*护盾已开启/);
  assert.match(world.envPromptVars()['companion.lifeSummary'], /专注中：「读论文」.*安静陪伴/);
  const snap = await rpc('room_snapshot');
  assert.equal(snap.state.character.focus.sessionId, active.id);
  assert.equal(snap.presence.spot, 'desk');
  assert.match(snap.presence.statusText, /安静陪你专注：读论文/);
  await rpc('focus_pause');
  assert.equal((await rpc('room_snapshot')).presence.spot, 'sofa');
  await rpc('focus_resume');
  move(25);
  await Promise.all([internal.tick(true), rpc('focus_overview'), rpc('focus_finish', { sessionId: active.id })]);
  assert.deepEqual(events.map(e => e.type), ['companion.focus.start', 'companion.focus.done']);
  assert.match(events[1].text, /companion_dining\(action="feed", forOwner=true.*热茶.*零嘴/);
  assert.equal(readFocusState(dir).history.length, 1);
  assert.equal(readDayActual(dir, '2026-01-01').done.length, 1);
  assert.equal(readRoomState(dir).character.focus, undefined);
  assert.equal((await rpc('room_snapshot')).presence.statusText, '翻书');
  await rpc('focus_start', { notifyOnStart: false });
  assert.ok(readRoomState(dir).character.focus);
  writeFocusState(dir, { ...readFocusState(dir), active: null });
  assert.equal((await rpc('room_snapshot')).state.character.focus, undefined);
  assert.equal(readRoomState(dir).character.focus, undefined);
});

for (const completed of [true, false]) {
  test(`护盾拦截主动联系与自由轻唤，跨段暂缓并在${completed ? '完成' : '放弃'}后补推`, async t => {
    const { world, cfg, dir, internal, move, events, rpc } = fixture(t, Date.parse('2026-05-08T19:55:00Z'));
    Object.assign(cfg, { lifeEngineEnabled: true, lifeFreeSlots: '16:00', lifeSegmentNotifyMode: 'flush', proactiveEnabled: true });
    const date = '2026-05-08';
    writeDayPlan(dir, {
      date, dayType: { id: 'free', name: '休息日' }, work: false, title: '午后', mood: '轻松',
      source: 'manual', by: '主人', generatedAt: Date.now(), changes: [],
      items: [
        { start: '15:00', end: '16:00', activity: '散步', category: 'outing', location: '街角' },
        { start: '16:00', end: '16:10', activity: '翻书', category: 'personal', location: '家' },
        { start: '16:10', end: '17:00', activity: '泡茶', category: 'personal', location: '厨房' },
      ],
    });
    Object.assign(world, { host: { async pushEvent(e: { type: string; text: string }) {
      events.push(e);
      return { cursor: events.length };
    } } });
    const probe = t.mock.method(internal, 'maybeIdleScreenProbe', async () => true);
    await internal.life.tick();
    await rpc('focus_start', { notifyOnStart: false });
    assert.equal(await internal.maybeProactive(new Date()), false);
    assert.equal(probe.mock.callCount(), 0);
    assert.equal(await internal.push('companion.proactive', '打个招呼', 'flush'), null);
    move(5);
    await internal.life.tick();
    assert.equal(readFocusState(dir).active?.deferredSegment?.current.activity, '翻书');
    assert.deepEqual(readDayActual(dir, date).firedSlots, {});
    move(10);
    await internal.life.tick();
    assert.equal(readFocusState(dir).active?.deferredSegment?.skipped[0].activity, '翻书');
    assert.equal(events.length, 0);
    await rpc('focus_finish', { completed });
    assert.deepEqual(events.map(e => e.type), [...(completed ? ['companion.focus.done'] : []), 'companion.life.moment']);
    assert.match(events.at(-1)!.text, /【这是之前的安排】.*泡茶.*翻书/);
    assert.equal(readRoomState(dir).character.focus, undefined);
    assert.equal(summarizeFocusByDate(dir, date).completedSessions, Number(completed));
    await internal.life.tick();
    assert.equal(events.at(-1)?.type, 'companion.life.free');
    assert.equal(await internal.maybeProactive(new Date()), true);
  });
}

test('三轨待办关联、结算后划勾与休息、删除历史和关闭小灶提示', async t => {
  const { cfg, rpc, move, events } = fixture(t);
  cfg.builtinDiningEnabled = false;
  for (const track of ['personal', 'whisper', 'promise']) {
    const { items } = await rpc('todos_add', { text: track, track });
    const todo = items.find((item: { track: string }) => item.track === track);
    const { active } = await rpc('focus_start', { todoId: todo.id, shieldActive: false, notifyOnStart: false });
    assert.equal(active.taskTitle, track);
    assert.equal(active.shieldActive, false);
    move(7);
    const { recent } = await rpc('focus_finish');
    assert.equal(recent[0].todoId, todo.id);
    assert.equal(recent[0].actualMinutes, 7);
    assert.equal((await rpc('todos_toggle', { id: todo.id, done: true })).items.find((x: { id: string }) => x.id === todo.id).status, 'done');
    assert.equal((await rpc('focus_finish', { startBreak: true, recordId: active.id })).active.status, 'break');
    assert.equal((await rpc('focus_end_break')).active, null);
    assert.equal((await rpc('focus_delete_record', { id: active.id })).recent.length, 0);
  }
  assert.equal(events.length, 3);
  assert.ok(events.every(e => e.type === 'companion.focus.done' && !e.text.includes('companion_dining')));
});

test('跨实例资产和房间布局无专注内容，本机快照保留完整记录', async t => {
  const { dir, rpc } = fixture(t);
  const { active } = await rpc('focus_start', { taskTitle: '私人专注标记' });
  const bundle = exportAssetBundle(dir, ['room_layout', 'imggen_profiles', 'style_presets', 'prompt_vocab',
    'wardrobe_library', 'custom_refs', 'outing_places', 'dining_custom']);
  assert.doesNotMatch(JSON.stringify(bundle), /focus\.json|私人专注标记/);
  assert.equal(bundle.data.room_layout?.state.character.focus, undefined);
  const backup = createSnapshotBackup(dir);
  const path = join(dir, 'backups', backup.id, 'life', 'focus.json');
  assert.equal(JSON.parse(readFileSync(path, 'utf8')).active.id, active.id);
});
