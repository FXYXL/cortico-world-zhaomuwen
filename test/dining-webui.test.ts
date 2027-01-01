import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { companionDefaults } from '../src/config.ts';
import { SECRET_DISHES } from '../src/dining/secrets.ts';
import { BUILTIN_SLOT_SPECS } from '../src/life/planner.ts';
import { readCapabilities } from '../src/life/store.ts';
import { writeJsonAtomic } from '../src/store.ts';
import type {
  CalendarDayDetailPayload, CalendarMonthPayload, DashboardData, DiningMenuResult, DiningOverviewPayload,
  OutingDiningBiteResult, OutingOverviewPayload,
} from '../src/webui/api/types.ts';
import { CompanionWorld } from '../src/world.ts';

const root = realpathSync.native(fileURLToPath(new URL('..', import.meta.url)));
const server = await createServer({
  root,
  configFile: false, esbuild: { jsx: 'automatic' }, optimizeDeps: { noDiscovery: true },
  ssr: { external: ['react', 'react-dom'] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
after(() => server.close());
const load = (path: string) => server.ssrLoadModule('/src/webui/features/' + path + '.tsx');
const render = (component: ComponentType, props: object) => renderToStaticMarkup(createElement(component, props));

function setup(t: TestContext) {
  const base = mkdtempSync(join(tmpdir(), 'cw-dining-ui-'));
  const cfg = { ...companionDefaults(), builtinDiningEnabled: true, builtinOutingEnabled: true, lifeEngineEnabled: true };
  const world = new CompanionWorld({ dataDir: base, cfg, timezone: 'Asia/Shanghai' } as never);
  t.after(async () => {
    await world.stop();
    rmSync(base, { recursive: true, force: true });
  });
  const rpc = async <T = unknown>(method: string, ...args: unknown[]) =>
    await world.webUi().invoke!('life', method, args) as T;
  return { rpc, cfg, dir: join(base, 'private-companion') };
}

test('小灶四个页签与餐桌、冰箱、食谱、食记均可渲染', async t => {
  const { rpc } = setup(t);
  const { DiningView } = await load('dining/DiningView');
  const data = await rpc<DiningOverviewPayload>('dining_overview');
  const shell = render(DiningView, {});
  for (const [component, title, ...labels] of [
    ['TableTab', '今日餐桌', '摇一签', '快捷开餐', '自由乱炖'],
    ['PantryTab', '冰箱与菜场', '冷藏鲜食', '冷冻囤货', '常温与灵魂料', '调料架'],
    ['MenuTab', '食谱与彩蛋', '公开食谱图鉴', '隐藏彩蛋墙 · 已解锁 0 / 32', '我的私房菜'],
    ['MealsTab', '食记与口味', '餐桌食记', '口味与忌口', '馋虫想吃清单'],
  ]) {
    assert.ok(shell.includes(title), title);
    const html = render((await load('dining/' + component))[component], { data });
    for (const label of labels) assert.ok(html.includes(label), label);
  }
});

test('彩蛋墙未解锁只显示线索，解锁后仅亮起有记录的菜', async t => {
  const { rpc } = setup(t);
  const { SecretWall } = await load('dining/MenuTab');
  const data = await rpc<DiningOverviewPayload>('dining_overview');
  const locked = render(SecretWall, { data });
  assert.equal(locked.match(/cw-dining-locked/g)?.length, 32);
  for (const dish of SECRET_DISHES) {
    assert.ok(locked.includes(dish.clue!), dish.id);
    for (const name of [dish.name, ...dish.aliases]) assert.ok(!locked.includes(name), name);
  }
  const first = SECRET_DISHES[0];
  const secretCatalog = [{ ...data.secretCatalog[0], ...first }];
  assert.ok(!render(SecretWall, { data: { ...data, secretCatalog } }).includes(first.name));
  const unlockedSecrets = { [first.id]: { unlockedAt: Date.now(), dishName: first.name } };
  assert.ok(render(SecretWall, { data: { secretCatalog, unlockedSecrets } }).includes(first.name));
});

test('投喂仅在开启小灶的双人同游中出现，默认折叠，尝鲜后气泡和食记共享风味', async t => {
  const { rpc } = setup(t);
  const { City, BiteForm } = await load('outing/City');
  await rpc('outing_go', { place: '摩天轮', companion: '小满', notify: false });
  const data = await rpc<OutingOverviewPayload>('outing_overview');
  const city = (dining?: boolean, companion = '小满') => render(City, {
    builtins: { dining }, data: { ...data, session: { ...data.session, companion } },
  });
  assert.match(city(true), /aria-expanded="false">🍡 顺手吃一口 \/ 投喂/);
  assert.doesNotMatch(city(true), /投喂方式|悄悄话/);
  for (const html of [city(false), city(), city(true, '')]) assert.doesNotMatch(html, /顺手吃一口|投喂方式/);
  const form = render(BiteForm, { data: { diningQuickPicks: [
    { name: '桃花糖', source: 'place' }, { name: '绿豆糕', source: 'menu' },
  ] } });
  assert.match(form, /当地风物.*桃花糖.*小灶当令.*绿豆糕/);
  assert.match(form, /placeholder="点选或自由输入任意小吃名…"/);
  assert.match(form, /菜名或小吃名.*悄悄话.*aria-pressed="true">喂她一口.*分她一半.*吃一口/);
  const result = await rpc<OutingDiningBiteResult>('outing_dining_bite', { dish: '棉花糖', note: '给你甜的这一边', notify: false });
  const live = render(City, { builtins: { dining: true }, data: { ...data, session: result.session } });
  assert.ok(live.includes(result.dish.bite));
  assert.match(live, /给你甜的这一边/);
  assert.match(live, /惊喜解锁彩蛋菜/);
  assert.equal((await rpc<DiningOverviewPayload>('dining_overview')).meals[0].id, result.meal.id);
});

test('月历标记显示菜名摘要，当日食记显示共餐人、整桌菜和寄语，支持折叠和空日', async t => {
  const { rpc, dir } = setup(t);
  const { DayMealsSection, DiningMark } = await load('calendar/CalendarView');
  await rpc('dining_eat', { mode: 'delivery', dishes: ['蛋炒饭', '拍黄瓜'], companion: '小满', notify: false });
  await rpc('dining_finish', { postcard: '一人一半', notify: false });
  const { date } = (await rpc<DiningOverviewPayload>('dining_overview')).meals[0];
  writeJsonAtomic(join(dir, 'life', 'statutory-holidays.json'), {
    [date.slice(0, 4)]: { fetchedAt: new Date().toISOString(), source: 'holiday-cn', days: {} },
  });
  const { days } = await rpc<CalendarMonthPayload>('calendar_month', date.slice(0, 7));
  const cell = days.find(d => d.date === date);
  assert.match(render(DiningMark, { cell }), /title="食记 ×1 · 蛋炒饭、拍黄瓜".*utensils-crossed/);
  assert.equal(render(DiningMark, { cell: { diningCount: 0 } }), '');
  const { meals } = await rpc<CalendarDayDetailPayload>('calendar_day', date);
  assert.match(render(DayMealsSection, { meals, open: true }), /当日食记.*外卖.*\d\d:\d\d.*和小满一起.*蛋炒饭、拍黄瓜.*一人一半.*翻看食记 →/);
  assert.doesNotMatch(render(DayMealsSection, { meals, open: false }), /一人一半|翻看食记/);
  assert.equal(render(DayMealsSection, { meals: [] }), '');
});

test('能力面板回显与规划器一致的内置备注，保留外接和手写备注', async t => {
  const { dir } = setup(t);
  const { capabilityDraft } = await load('schedule/CapabilitiesPanel');
  const capabilities = readCapabilities(dir);
  const old = {
    dining: '规划三餐只查菜单，等饭点再开饭。',
    places: '规划外出前查找营业中且适合当前天气的地点，将正名填入 location 与 scene，暂不出发。',
    outing: '到外出时段或自由时间可按 go → wander → home 漫游。go 可设 steps（1–4）和 autoHome。',
  };
  for (const [key, note] of Object.entries(old)) {
    const index = capabilities.slots.findIndex(slot => slot.slot === key);
    const slot = capabilities.slots[index];
    const preview = () => capabilityDraft(capabilities).slots[index].promptNote;
    slot.provider = 'builtin';
    for (const promptNote of [slot.promptNote, note, '']) {
      slot.promptNote = promptNote;
      assert.equal(preview(), BUILTIN_SLOT_SPECS[key].defaultNote);
      assert.equal(slot.promptNote, promptNote);
    }
    slot.prepareTools = [{ toolName: 'old_plugin', purpose: '旧工具' }];
    slot.promptNote = '先问 old_plugin';
    assert.equal(preview(), BUILTIN_SLOT_SPECS[key].defaultNote);
    slot.promptNote = '只去老街买菜';
    assert.equal(preview(), slot.promptNote);
    slot.provider = 'external';
    slot.promptNote = note;
    assert.equal(preview(), note);
  }
});

test('迁移第八项与日程内置槽位随小灶开关显示可用状态', async t => {
  const { dir } = setup(t);
  const { MigrationSection } = await load('settings/MigrationSection');
  const { CapabilitiesPanel } = await load('schedule/CapabilitiesPanel');
  const capabilities = readCapabilities(dir);
  for (const dining of [true, false]) {
    const migration = render(MigrationSection, { diningEnabled: dining });
    const boxes = migration.match(/<input type="checkbox"[^>]*value="[^"]+"[^>]*>/g)!;
    assert.equal(boxes.length, 8);
    assert.match(boxes[7], /value="dining_custom"/);
    assert.equal(boxes[7].includes('checked'), dining);
    assert.equal(boxes[7].includes('disabled'), !dining);
    assert.match(migration, /朝暮小灶私房菜与双人口味\/忌口.*不含私密食记与互动/);
    const slots = render(CapabilitiesPanel, { capabilities, builtinFlags: { dining, neighborhood: false } });
    assert.equal(slots.includes('朝暮小灶已接管'), dining);
    assert.equal(slots.includes('朝暮邻里'), false);
    const withNb = render(CapabilitiesPanel, { capabilities, builtinFlags: { dining, neighborhood: true } });
    assert.equal(withNb.includes('朝暮邻里已接管'), true);
  }
});

test('此刻只提示活跃餐桌或她留给我的饭，领取后、关闭时保持安静', async t => {
  const { rpc, cfg } = setup(t);
  const { NowView } = await load('now/NowView');
  const now = async () => render(NowView, { dashboard: await rpc<DashboardData>('dashboard') });
  assert.doesNotMatch(await now(), /去朝暮小灶/);
  await rpc('dining_cook', { dish: '拍黄瓜', step: 'prep', notify: false });
  assert.match(await now(), /厨房里正飘着香/);
  await rpc('dining_cook', { step: 'plate', notify: false });
  assert.match(await now(), /饭菜上桌啦/);
  for (const target of ['companion', 'owner']) await rpc('dining_interact', { kind: 'leftover', target, notify: false });
  await rpc('dining_finish', { notify: false });
  const dashboard = await rpc<DashboardData>('dashboard');
  assert.match(render(NowView, { dashboard }), /她给你留了饭/);
  assert.doesNotMatch(render(NowView, { dashboard: { ...dashboard, builtins: { dining: false } } }), /去朝暮小灶/);
  cfg.builtinDiningEnabled = false;
  assert.equal((await rpc<DashboardData>('dashboard')).diningNow, undefined);
  cfg.builtinDiningEnabled = true;
  const { pantry } = await rpc<DiningOverviewPayload>('dining_overview');
  await rpc('dining_leftover_claim', { leftoverId: pantry.leftovers.find(i => i.target === 'owner')!.id, notify: false });
  assert.doesNotMatch(await now(), /去朝暮小灶/);
});

test('v2 10 维风味雷达图与菜品详尽做法、摆盘、余韵、吃播画面正确渲染', async t => {
  const { rpc } = setup(t);
  const { TasteRadarChart, DishTaste } = await load('dining/Shared');
  const data = await rpc<DiningOverviewPayload>('dining_overview');
  const radarHtml = render(TasteRadarChart, { radars: data.radars, petName: '小满' });
  assert.match(radarHtml, /双人 10 维风味光谱.*<svg[^>]*cw-dining-radar/);
  for (const label of ['咸香', '鲜美', '甜润', '酸爽', '香辣', '麻香', '醇厚', '清爽', '焦脆', '暖胃']) {
    assert.ok(radarHtml.includes(label), label);
  }
  const sample = data.dishes[0];
  const dishHtml = render(DishTaste, { dish: sample });
  assert.match(dishHtml, /cw-dining-spectrum/);
  assert.match(dishHtml, /端上桌.*闻起来.*入口感.*余韵.*这一口/);
  assert.match(dishHtml, /吃起来的画面.*<ul>.*简明做法.*<ol>/);
});

test('v2 餐桌支持节令横幅、多菜菜篮、推荐偏向与折叠式随手投喂', async t => {
  const { rpc } = setup(t);
  const { TableTab } = await load('dining/TableTab');
  const data = await rpc<DiningOverviewPayload>('dining_overview');
  const sampleSeasonal = {
    tag: '冬至',
    title: '今日冬至 · 吃饺子还是汤圆呀？',
    greeting: '天冷添衣，今晚想热乎乎来一碗什么？',
    keywords: ['饺子', '汤圆'],
    dishes: data.dishes.slice(0, 3),
  };
  const html = render(TableTab, {
    data: { ...data, seasonal: sampleSeasonal },
    petName: '小满',
    basket: ['黑芝麻汤圆', '羊肉胡萝卜水饺'],
    addToBasket: () => undefined,
    removeFromBasket: () => undefined,
    clearBasket: () => undefined,
  });
  assert.match(html, /今日冬至 · 吃饺子还是汤圆呀/);
  assert.match(html, /摆一桌冬至菜/);
  assert.match(html, /两人合拍.*按小满口味.*按我口味/);
  assert.match(html, /待摆菜篮（2 \/ 6 道）.*黑芝麻汤圆.*羊肉胡萝卜水饺/);
  assert.match(html, /开灶（2 道菜）/);
  assert.match(html, /aria-expanded="false"[^>]*>.*随手递一口小零嘴/);
});

test('编辑器回填自定义标签，菜谱卡片与详情分别显示标签徽章和风味', async t => {
  const { rpc } = setup(t);
  const { DishForm } = await load('dining/DishEditor');
  const { DishCard } = await load('dining/MenuTab');
  const { DishTaste } = await load('dining/Shared');
  await rpc('dining_dish_save', {
    dish: '暖冬小汤', ingredients: ['tomato'], like: '酸甜', tags: ['冬至', '两人一起'], starred: true,
  });
  const data = await rpc<DiningOverviewPayload>('dining_overview');
  const menu = await rpc<DiningMenuResult>('dining_menu', { query: '两人一起', collection: 'private' });
  const dish = menu.dishes[0];
  assert.equal(dish.dishStats.likedByOwner, true);
  assert.equal(dish.dishStats.likedByCompanion, false);
  assert.match(render(DishForm, { data }), /自定义标签（选填）.*冬至、两人一起、纪念日/);
  assert.match(render(DishForm, { data, dish }), /value="冬至、两人一起"/);
  for (const html of [render(DishCard, { dish, controls: { data } }), render(DishTaste, { dish })]) {
    assert.match(html, /cw-dining-custom-tag">#冬至.*cw-dining-custom-tag">#两人一起/);
    assert.match(html, /酸甜/);
    assert.doesNotMatch(html, /#酸甜/);
  }
});

test('私房菜表单新建默认推算，编辑回填冷热、感官、步骤和十维滑杆', async t => {
  const { rpc } = setup(t);
  const { DishForm } = await load('dining/DishEditor');
  const data = await rpc<DiningOverviewPayload>('dining_overview');
  const initial = render(DishForm, { data });
  for (const label of ['基本信息', '冷热', '感官与画面', '端上桌摆盘', '闻起来', '入口感', '余韵', '一口画面',
    '简明做法步骤', '吃起来的画面', '自动推算，可拖动微调', '基础食材']) assert.ok(initial.includes(label), label);
  const scores = { ...data.dishes[0].tasteScores, salty: 4.5 };
  const dish = '夏夜冰碗';
  await rpc('dining_dish_save', { dish, ingredients: ['apple'], tasteScores: scores, temp: '冰', plating: '白瓷小盏',
    steps: ['切丁', '冷藏'], eatingMoments: ['冰凉一口'], aftertaste: '唇齿回甘', bite: '小小冰晶' });
  const saved = (await rpc<DiningOverviewPayload>('dining_overview', { query: dish })).dishes[0];
  const html = render(DishForm, { data, dish: saved });
  assert.equal(html.match(/type="range"/g)?.length, 10);
  assert.match(html, /type="range"[^>]*min="0"[^>]*max="5"[^>]*value="4.5"/);
  assert.match(html, /value="冰" selected/);
  for (const value of ['手动调节', '白瓷小盏', '切丁\n冷藏', '冰凉一口', '唇齿回甘', '小小冰晶']) assert.ok(html.includes(value), value);
});

test('菜场卡片显示实景、地址、距离和三个操作，收录后显示已收录状态', async t => {
  const { rpc } = setup(t);
  const { MarketCard } = await load('dining/PantryTab');
  const item = { name: '花园早市', address: '花园路1号', distanceM: 0, rating: '4.6', businessHours: '06:00-12:30',
    photos: ['https://store.is.autonavi.com/market.jpg'] };
  const card = async () => render(MarketCard, { item, data: await rpc('dining_overview') });
  const html = await card();
  for (const value of ['花园路1号', '0 m', '★ 4.6', '06:00-12:30', '查看实景 · 花园早市', '这次去这家', '★ 设为常去', '📍 收录到漫游买菜地点']) {
    assert.ok(html.includes(value), value);
  }
  await rpc('dining_market_collect_outing', { market: item });
  assert.match(await card(), /✓ 已收录买菜地点/);
});

test('收录后冰箱显示目的地胶囊，漫游首页有买菜筛选且不混入普通推荐', async t => {
  const { rpc } = setup(t);
  const { PantryTab } = await load('dining/PantryTab');
  const { City } = await load('outing/City');
  const market = { name: '林间生鲜超市', photos: [], businessHours: '24小时' };
  await rpc('dining_market_collect_outing', { market });
  const pantry = render(PantryTab, { data: await rpc('dining_overview'), nearbyEnabled: true });
  assert.match(pantry, /aria-haspopup="dialog".*探索附近真实菜市场/);
  assert.match(pantry, /已收录买菜地点.*林间生鲜超市/);
  assert.doesNotMatch(pantry, /菜场关键词/);
  const data = await rpc<OutingOverviewPayload>('outing_overview');
  const saved = data.places.find(p => p.usage === 'market')!;
  const city = render(City, { builtins: {}, data: { ...data, places: [{ ...saved, wished: true }] } });
  assert.match(city, /买菜地点/);
  assert.doesNotMatch(city, /林间生鲜超市/);
});

test('v2 冰箱与菜场支持自定义食材、常去菜场、附近菜场与喊她一起买菜', async t => {
  const { rpc } = setup(t);
  const { PantryTab } = await load('dining/PantryTab');
  await rpc('dining_favorite_market_set', {
    market: { name: '清河晨光菜市场', address: '清河路 18 号', businessHours: '06:30-19:30', photos: [] },
  });
  const data = await rpc<DiningOverviewPayload>('dining_overview');
  const html = render(PantryTab, {
    data,
    petName: '小满',
    nearbyEnabled: true,
    imggen: true,
  });
  assert.match(html, /自定义食材管理/);
  assert.match(html, /常去菜场 · 清河晨光菜市场/);
  assert.match(html, /探索附近真实菜市场 \/ 超市/);
  assert.match(html, /叫小满一起去买菜.*让小满去菜场买/);
});

const sticker = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';

test('v2.2 食记卡片和详情各显示一次评分，详情菜名前显示贴纸，未评分不显示徽章', async t => {
  const { rpc } = setup(t);
  const { MealsTab, MealReaderDialog } = await load('dining/MealsTab');
  await rpc('dining_eat', { mode: 'delivery', dish: '拍黄瓜', notify: false });
  await rpc('dining_finish', { rating: 4, notify: false });
  const data = await rpc<DiningOverviewPayload>('dining_overview');
  const meal = data.meals[0];
  data.stickerUrls = { [meal.dishes[0].id]: sticker };
  const card = render(MealsTab, { data });
  const detail = render(MealReaderDialog, { meal, controls: { data } });
  for (const html of [card, detail]) {
    assert.equal(html.match(/cw-dining-rating/g)?.length, 1);
    assert.match(html, /★ 4 \/ 5/);
  }
  assert.match(detail, /role="dialog".*<img[^>]*cw-dining-sticker[^>]*width="28".*拍黄瓜/);
  assert.doesNotMatch(render(MealReaderDialog, { meal: { ...meal, rating: undefined } }), /cw-dining-rating/);
});

test('v2.2 冰箱留饭格按收件人分组并隐藏已吃的份，买菜横幅区分独行与同行', async t => {
  const { rpc } = setup(t);
  const { PantryTab } = await load('dining/PantryTab');
  const empty = render(PantryTab, { data: await rpc('dining_overview') });
  assert.match(empty, /留饭格空着，平时也能随时单独给她留一份，或共餐时把好吃的留在这里/);
  assert.doesNotMatch(empty, /cw-dining-market-live/);
  await rpc('dining_eat', { mode: 'delivery', dishes: ['拍黄瓜', '蛋炒饭'], notify: false });
  await rpc('dining_interact', { kind: 'leftover', dish: '拍黄瓜', target: 'owner', text: '回来就能吃', notify: false });
  await rpc('dining_interact', { kind: 'leftover', dish: '蛋炒饭', target: 'companion', text: '记得热一热', notify: false });
  const data = await rpc<DiningOverviewPayload>('dining_overview');
  const first = data.pantry.leftovers[0];
  data.pantry.leftovers.push({ ...first, id: 'eaten', note: '已经吃过啦', eatenAt: Date.now() });
  data.stickerUrls = { [first.dishId!]: sticker };
  const trip = { tripId: 'trip', placeName: '清河早市', spot: '鲜蔬摊', startedAt: Date.now() };
  const pantry = (companion?: string) => render(PantryTab, { data: { ...data, activeMarketTrip: { ...trip, companion } } });
  const solo = pantry();
  assert.match(solo, /正在「清河早市」买菜.*鲜蔬摊 · 独行中.*去漫游现场陪她买菜 →.*家里的冰箱/);
  assert.match(pantry('小满'), /鲜蔬摊 · 同行中.*去漫游现场看看 →/);
  assert.match(solo, /暖心留饭格.*她留给我的.*cw-dining-sticker.*拍黄瓜.*回来就能吃.*吃掉她留的这一份/);
  assert.match(solo, /我留给她的.*蛋炒饭.*等她热着吃.*记得热一热.*>收回<\/button>/);
  assert.doesNotMatch(solo, /已经吃过啦/);
});

test('v2.2 菜谱卡片优先用菜单贴纸，详情可放大，无房间也可上传和绘制', async t => {
  const { rpc, cfg } = setup(t);
  cfg.builtinRoomEnabled = false;
  const { DishCard, DishDetail } = await load('dining/MenuTab');
  const result = await rpc<DiningMenuResult>('dining_menu', { query: '拍黄瓜', collection: 'public' });
  const dish = result.dishes[0];
  const before = await rpc<DiningOverviewPayload>('dining_overview');
  assert.doesNotMatch(render(DishCard, { dish, controls: { data: before } }), /cw-dining-sticker/);
  await rpc('dining_dish_set_sticker', { dishId: dish.id, dataUrl: sticker, placeInRoom: false });
  const data = await rpc<DiningOverviewPayload>('dining_overview');
  const menu = await rpc<DiningMenuResult>('dining_menu', { query: dish.name });
  for (const props of [{ controls: { data: before }, stickerUrls: menu.stickerUrls }, { controls: { data } }]) {
    const card = render(DishCard, { dish, ...props });
    assert.match(card, /<img[^>]*cw-dining-sticker[^>]*width="52"/);
    assert.ok(card.includes('src="' + sticker + '"'));
  }
  const detail = render(DishDetail, { dish, data, imggen: true });
  assert.match(detail, /role="dialog".*放大查看拍黄瓜美食贴纸.*<img[^>]*width="120"/);
  assert.ok(detail.includes('src="' + sticker + '"'));
  assert.match(detail, /上传美食贴纸.*AI 画美食贴纸.*移除菜谱贴纸/);
  assert.doesNotMatch(detail, /摆进小房间|摆放房间/);
  cfg.builtinRoomEnabled = true;
  const withRoom = render(DishDetail, { dish, data: await rpc('dining_overview') });
  assert.match(withRoom, /type="checkbox"[^>]*checked.*同时摆进小房间.*摆放房间.*>摆进小房间/);
});

test('v2.2 自由乱炖可以选填菜名，独食和独自下厨都能轻唤，双人投喂不重复动作', async t => {
  const { rpc } = setup(t);
  const { TableTab, FreeCookFields } = await load('dining/TableTab');
  const fields = render(FreeCookFields, { available: [], selected: [], name: '冬日暖胃杂烩锅' });
  assert.match(fields, /<input[^>]*placeholder="给这道乱炖起个名字（选填，如冬日暖胃杂烩锅）"[^>]*value="冬日暖胃杂烩锅"/);
  await rpc('dining_cook', { dish: '拍黄瓜', step: 'prep', together: false, notify: false });
  const table = async () => {
    const data = await rpc<DiningOverviewPayload>('dining_overview');
    data.stickerUrls = { [data.session!.dishes[0].id]: sticker };
    return render(TableTab, { data, petName: '小满' });
  };
  assert.match(await table(), /下厨中.*中途加入一起吃.*轻轻喊她（推进一口）/);
  await rpc('dining_cook', { step: 'plate', notify: false });
  assert.match(await table(), /独食中.*<img[^>]*cw-dining-sticker[^>]*width="24".*轻轻喊她（推进一口）/);
  await rpc('dining_interact', { joinAs: '小满', action: '中途加入一起吃', notify: false });
  for (const [action, text] of [['喂她一口', ''], ['夹菜给她', '小心烫'], ['分她一半', '一起尝尝']]) {
    await rpc('dining_feed', { dish: '拍黄瓜', action, text, notify: false });
  }
  const pair = await table();
  assert.match(pair, /🥢喂一口.*（喂她一口）<\/div>.*（夹菜给她）小心烫.*（分她一半）一起尝尝/);
  assert.doesNotMatch(pair, /轻轻喊她|投喂 · |（喂她一口）喂她一口/);
});

test('v2.2.1 自定义食材计入自定义食材管理，且含自定义 UUID 食材的乱炖可按 id 正常投喂', async t => {
  // 固定在午间，避免夜间糯米彩蛋替换乱炖的自定义菜名。
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-22T12:00:00+08:00') });
  const { rpc } = setup(t);
  const { PantryTab } = await load('dining/PantryTab');
  const saved = await rpc<{ ok: true; ingredient: { id: string } }>('dining_ingredient_save', {
    name: '星星糖霜', group: 'flavor', defaultZone: 'pantry', aliases: [],
  });
  await rpc('dining_shop', { ingredients: [saved.ingredient.id, 'sticky', 'nuts', 'strawberry'] });
  const data = await rpc<DiningOverviewPayload>('dining_overview');
  const pantryHtml = render(PantryTab, { data });
  assert.match(pantryHtml, /自定义食材管理（已有 1 种）/);
  assert.match(pantryHtml, /内置 117 种大类食材/);
  await rpc('dining_cook', {
    dish: '冬至星光草莓汤圆',
    ingredients: ['sticky', 'nuts', 'strawberry', saved.ingredient.id],
    together: true,
    step: 'prep',
    notify: false,
  });
  await rpc('dining_cook', { step: 'plate', notify: false });
  const live = await rpc<DiningOverviewPayload>('dining_overview');
  const dishId = live.session!.dishes[0].id;
  assert.ok(dishId.length <= 48);
  const fed = await rpc<{ ok: boolean; message: string }>('dining_feed', {
    sessionId: live.session!.id, dish: dishId, action: '喂她一口', text: '尝尝这颗', notify: false,
  });
  assert.equal(fed.ok, true);
  assert.match(fed.message, /冬至星光草莓汤圆/);
});

test('伴侣自己品尝显示为品尝前缀而非投喂，喂给主人保留投喂前缀', async t => {
  const { ConversationLine } = await load('dining/Shared');
  const selfHtml = render(ConversationLine, {
    petName: '小雪',
    entry: { at: Date.now(), by: 'companion', target: 'companion', kind: 'feed', dishId: 'd1', note: '端起青瓷碗抿了一口', text: '端起青瓷碗抿了一口', forOwner: false },
  });
  assert.match(selfHtml, /品尝 · 端起青瓷碗抿了一口/);
  assert.doesNotMatch(selfHtml, /投喂 · /);
  const feedHtml = render(ConversationLine, {
    petName: '小雪',
    entry: { at: Date.now(), by: 'companion', target: 'owner', kind: 'feed', dishId: 'd1', note: '递到你嘴边', text: '递到你嘴边', forOwner: false },
  });
  assert.match(feedHtml, /投喂 · 递到你嘴边/);
});

test('小灶餐桌、冰箱暖心格与菜谱详情均提供独立留饭入口及留饭表单', async t => {
  const { rpc } = setup(t);
  const { TableTab } = await load('dining/TableTab');
  const { PantryTab } = await load('dining/PantryTab');
  const { DishDetail } = await load('dining/MenuTab');
  const { LeaveLeftoverForm } = await load('dining/Shared');
  const data = await rpc<DiningOverviewPayload>('dining_overview');
  assert.match(render(TableTab, { data, petName: '小鲸鱼' }), /单独给小鲸鱼留一份饭进冰箱/);
  assert.match(render(PantryTab, { data, petName: '小鲸鱼' }), /暖心留饭格.*给她留一份/s);
  assert.match(render(DishDetail, { data, dish: data.dishes[0], petName: '小鲸鱼', close: () => {} }), /留一份给她/);
  const formHtml = render(LeaveLeftoverForm, { data, petName: '小鲸鱼' });
  assert.match(formHtml, /顺便告诉她一声.*静悄悄放冰箱/s);
  assert.doesNotMatch(formHtml, /同时在小房间留张便利贴/);
  assert.match(formHtml, /用家里冰箱食材现做/);
  assert.match(formHtml, /放进暖心格/);
  const roomFormHtml = render(LeaveLeftoverForm, {
    data: { ...data, roomsSummary: [{ id: 'main', name: '温馨主卧' }] },
    petName: '小鲸鱼',
  });
  assert.match(roomFormHtml, /同时在小房间留张便利贴/);
});

test('暖心留饭格领吃组件按饮品/菜品切换喝吃动词并带附言框，冰箱食材可点击展开操作', async t => {
  const { rpc } = setup(t);
  const { ClaimLeftoverAction } = await load('dining/Shared');
  const { PantryTab } = await load('dining/PantryTab');
  assert.match(render(ClaimLeftoverAction, { leftoverId: 'l1', dishName: '热牛奶' }), /喝完顺口跟她说一句.*喝掉她留的这一份/s);
  assert.match(render(ClaimLeftoverAction, { leftoverId: 'l2', dishName: '草莓奶油蛋糕' }), /吃完顺口跟她说一句.*吃掉她留的这一份/s);
  await rpc('dining_shop', { ingredients: ['牛奶'] });
  const pantryHtml = render(PantryTab, { data: await rpc<DiningOverviewPayload>('dining_overview'), petName: '小雪' });
  assert.match(pantryHtml, /aria-expanded="false"[^>]*>牛奶<\/button>/);
});
