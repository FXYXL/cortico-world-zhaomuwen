import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { companionDefaults } from '../src/config.ts';
import { companionSpan, earlierEntry, resolveCelebration } from '../src/life/celebration.ts';
import { upsertMilestone } from '../src/life/milestones.ts';
import { appendJournal } from '../src/store.ts';
import type { DashboardData } from '../src/webui/api/types.ts';
import { CompanionWorld } from '../src/world.ts';

test('公历、节气、农历大节与动效对应，大小月除夕只点亮最后一天', () => {
  for (const [date, label, particle] of [
    ['2026-01-01', '元旦', 'spark'], ['2026-12-31', '跨年夜', 'spark'],
    ['2026-12-24', '平安夜', 'snow'], ['2026-12-25', '圣诞节', 'snow'],
    ['2026-02-14', '情人节', 'petal'], ['2026-04-05', '清明', 'lantern'],
    ['2025-04-04', '清明', 'lantern'], ['2025-12-21', '冬至', 'snow'],
    ['2026-12-22', '冬至', 'snow'], ['2024-02-09', '除夕', 'petal'],
    ['2026-02-16', '除夕', 'petal'], ['2026-03-03', '元宵节', 'lantern'],
    ['2026-06-19', '端午节', 'lantern'], ['2026-08-19', '七夕', 'petal'],
    ['2026-09-25', '中秋节', 'lantern'],
  ]) {
    const hit = resolveCelebration(date);
    assert.equal(hit?.label, label, date);
    assert.equal(hit?.particle, particle, date);
  }
  for (let d = 17; d <= 23; d++) {
    const hit = resolveCelebration('2026-02-' + d);
    assert.match(hit!.label, /春节 · 正月初/);
    assert.equal(hit?.particle, 'petal');
  }
  for (const date of ['2024-02-08', '2026-02-24', '2026-12-21', '2025-12-22', '2025-04-05', '2026-02-30', '无效']) {
    assert.equal(resolveCelebration(date), null, date);
  }
  assert.deepEqual(resolveCelebration('2024-02-14')?.secondary, ['情人节']);
});

test('相伴节点、整周年与普通日，纪念卡优先，同日合并去重', () => {
  const date = '2026-06-20';
  for (const days of [30, 50, 100, 200, 300, 365, 500, 730, 1000, 1095, 3650]) {
    const hit = resolveCelebration(date, [], days);
    assert.equal(hit?.label, days % 365 ? `相伴第 ${days} 天` : `相伴 ${days / 365} 周年`);
    assert.equal(hit?.particle, 'spark');
  }
  for (const days of [-365, 0, 1, 29, 30.1, 99, 366, 400, NaN, Infinity]) {
    assert.equal(resolveCelebration(date, [{ label: '明天', daysLeft: 1 }], days), null);
  }
  const cards = [
    { title: '生日', daysLeft: 0 }, { label: '初遇', daysLeft: 0 },
    { title: '初遇', daysLeft: 0 }, { label: '昨天', daysLeft: -1 },
  ];
  const hit = resolveCelebration('2026-12-25', cards, 100);
  assert.equal(hit?.label, '生日');
  assert.equal(hit?.particle, 'petal');
  assert.deepEqual(hit?.secondary, ['初遇', '相伴第 100 天', '圣诞节']);
  assert.equal(resolveCelebration(date, cards.slice(1))?.particle, 'spark');
  assert.deepEqual(resolveCelebration('2026-12-31', [], 100)?.secondary, ['跨年夜']);
});

test('日期边界按自然日计，跨夏令时、无起点、非法与未来时间安全降级', () => {
  const tz = 'America/New_York';
  const today = '2026-03-09';
  const now = Date.parse('2026-03-09T04:01Z');
  for (const ts of ['bad', '2026-02-30T00:00Z', '2026-03-09T04:02Z']) {
    assert.equal(earlierEntry(Infinity, ts, now), Infinity);
  }
  assert.deepEqual(companionSpan(today, tz, Infinity, [
    { date: '2026-02-30', title: '无效' }, { date: '2026-03-10', title: '明天' },
    { date: '1992-01-12', title: '生日' },
  ]), { firstDate: null, companionDays: 0 });
  assert.deepEqual(companionSpan(today, tz, Date.parse('2026-03-08T04:59Z'), []),
    { firstDate: '2026-03-07', companionDays: 3 });
  assert.equal(companionSpan('bad', tz, now, []).companionDays, 0);
});

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'cw-celebration-'));
  const cfg = { ...companionDefaults(), builtinRoomEnabled: true, roomShowInNow: true,
    builtinDiningEnabled: true, builtinOutingEnabled: true, builtinWardrobeEnabled: true,
    builtinLettersEnabled: true, lifeEngineEnabled: false, weatherEnabled: false };
  const world = new CompanionWorld({ dataDir: root, cfg, timezone: 'Asia/Shanghai' } as never);
  t.after(async () => {
    await world.stop();
    rmSync(root, { recursive: true, force: true });
  });
  const rpc = (method: string, payload?: object) =>
    world.webUi().invoke('life', method, payload ? [payload] : []);
  return {
    dir: (world as unknown as { dataDir: string }).dataDir,
    rpc, dashboard: () => rpc('dashboard') as Promise<DashboardData>,
  };
}

test('真实看板复用最早记忆、手记和纪念日期，统计当日未完成的待办与约定', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-06-19T16:01:00Z') });
  const { dir, rpc, dashboard } = fixture(t);
  assert.equal((await dashboard()).companionDays, 0);
  await rpc('todos_add', { track: 'promise', text: '一起吃饭', dueDate: '2026-06-20' });
  assert.equal((await dashboard()).companionDays, 1);
  await rpc('todos_add', { track: 'personal', text: '煮饭', dueDate: '2026-06-20' });
  await rpc('todos_add', { track: 'personal', text: '买花', dueDate: '2026-06-21' });
  appendJournal(dir, { ts: '2026-06-19T15:59:00Z', kind: '日常', text: '晚安' });
  upsertMilestone(dir, { date: '2026-12-31', title: '下一次旅行' });
  const day = await dashboard();
  assert.equal(day.todayTodos, 1);
  assert.equal(day.todayPromises, 1);
  assert.equal(day.firstDate, '2026-06-19');
  assert.equal(day.companionDays, 2);
  upsertMilestone(dir, { date: '2026-05-22', title: '相识' });
  upsertMilestone(dir, { date: '2025-06-20', title: '你的生日', kind: 'anniversary' });
  const result = await dashboard();
  assert.equal(result.firstDate, '2026-05-22');
  assert.equal(result.companionDays, 30);
  assert.equal(result.relationship.daysTogether, 30);
  assert.equal(result.upcomingMilestones?.[0]?.daysLeft, 0);
});

test('四主题服务端渲染，模块开关、跨午夜日程、合并欢迎与本地偏好', async t => {
  const { dashboard } = fixture(t);
  const server = await createServer({
    root: realpathSync.native(fileURLToPath(new URL('..', import.meta.url))),
    configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
    ssr: { external: ['react', 'react-dom'] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => server.close());
  const { NowView } = await server.ssrLoadModule('/src/webui/features/now/NowView.tsx');
  const { CelebrationBanner } = await server.ssrLoadModule('/src/webui/shell/CelebrationBanner.tsx');
  const base = await dashboard();
  const item = { start: '23:00', end: '01:00', activity: '看星星', outfit: '外套' };
  const data = {
    ...base, now: { ...base.now, date: '2026-12-25', time: '00:00', weatherText: '雪 0°C' },
    companionDays: 100, upcomingMilestones: [{ id: '1', daysLeft: 0, label: '你的生日' }],
    lifeNow: { currentSegment: item, items: [item] }, wardrobeNow: { currentOutfit: '围巾' },
    diningNow: 'cooking', diningNowDetail: { dishes: ['汤圆'], leftoversForOwner: 2 },
    outingNow: { placeName: '湖边' }, lettersUnreadCount: 3, dueCapsules: 1, todayTodos: 3, todayPromises: 2,
    focusNow: { status: 'running', taskTitle: '画画', remainingMs: 120000, endsAt: Date.now() + 120000 },
  };
  const prefs = new Map<string, string>();
  const memo = { get: (key: string, fallback: string) => prefs.get(key) ?? fallback };
  const banner = (d: object) => createElement(CelebrationBanner, { dashboard: d, memo });
  for (const skin of ['cream', 'sea', 'sakura', 'starlight']) {
    const theme = skin === 'starlight' ? 'dark' : 'light';
    const render = (d: object) => renderToStaticMarkup(createElement('div', {
      className: 'cw-root', 'data-skin': skin, 'data-theme': theme,
    }, banner(d), createElement(NowView, { dashboard: d, resolvedTheme: theme })));
    const html = render(data);
    assert.equal(html.match(/aria-label="今日纪念"/g)?.length, 1);
    assert.equal(html.match(/<i style=/g)?.length, 12);
    assert.match(html, /你的生日.*相伴第 100 天 · 圣诞节/);
    for (const word of ['摸摸头', '递杯热茶', '留张便签', '进大房间', '围巾', '雪 0°C', '日程进度 50%', '汤圆',
      '湖边', '未读信 2 封', '到期胶囊 1 枚', '待办 3 · 约定 2', '画画', '02:00', '点亮今日纪念卡']) {
      assert.ok(html.includes(word), word);
    }
    const quiet = render({ ...data, builtins: {}, focusNow: null, todayTodos: 0, todayPromises: 0 });
    assert.doesNotMatch(quiet, /cw-now-activity|摸摸头|围巾|湖边|汤圆|到期胶囊|衣柜与 Q 版贴纸/);
    assert.match(quiet, /穿着 · 外套/);
    assert.doesNotMatch(render({ ...data, builtins: { ...data.builtins, roomShowInNow: false } }), /进大房间/);
  }
  prefs.set('cw.celebration.motion', 'off');
  const still = renderToStaticMarkup(banner(data));
  assert.match(still, /开启飘落/);
  assert.doesNotMatch(still, /cw-falling/);
  prefs.set('cw.celebration.dismissed', data.now.date);
  assert.equal(renderToStaticMarkup(banner(data)), '');
  assert.match(renderToStaticMarkup(banner({ ...data, now: { date: '2026-12-31' } })), /跨年夜/);
  assert.equal(renderToStaticMarkup(banner({ ...base, now: { date: '2026-06-20' } })), '');
});
