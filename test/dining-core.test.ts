import assert from 'node:assert/strict';
import fs, { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { companionDefaults, diningSettings } from '../src/config.ts';
import { relevance } from '../src/dining/catalog.ts';
import { BUILTIN_DISHES } from '../src/dining/dishes.ts';
import { BUILTIN_INGREDIENTS, evaluateFreshness, ingredientsById } from '../src/dining/ingredients.ts';
import { rollWhatToEat } from '../src/dining/market.ts';
import { readDiningPanel } from '../src/dining/panel.ts';
import { diningBudgetMinutes, evaluateDiningPulse } from '../src/dining/pulse.ts';
import { seasonalMenu } from '../src/dining/seasonal.ts';
import { SECRET_DISHES } from '../src/dining/secrets.ts';
import { handleCompanionDiningTool, recordDiningSpeech, type DiningToolContext } from '../src/dining/service.ts';
import { dishStatistics } from '../src/dining/taste-profile.ts';
import {
  buildDiningEnvLine, normalizeCustomDishes, readCustomDishes, readCustomIngredients, readDiningNow, readDiningProfile, readDiningState, readPantry,
} from '../src/dining/store.ts';
import { CATEGORIES, TASTE_AXES } from '../src/dining/types.ts';
import { getChineseCalendarDay } from '../src/life/chinese-calendar.ts';
import type { DiningOverviewPayload, DiningRollResult } from '../src/webui/api/types.ts';
import { TOOL_SPECS, TOOL_SUMMARIES } from '../src/tools.ts';
import { CompanionWorld } from '../src/world.ts';

const local = (time = '12:00', date = '2026-04-03') => new Date(date + 'T' + time + ':00+08:00');
const day = 86400000;

function setup(t: TestContext) {
  const dataDir = mkdtempSync(join(tmpdir(), 'cw-dining-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const ctx: DiningToolContext = { dataDir, now: local(), tz: 'Asia/Shanghai', builtinDiningEnabled: true };
  const call = (action: string, args = {}) => handleCompanionDiningTool(ctx, { action, ...args });
  const state = () => readDiningState(dataDir);
  const pantry = () => readPantry(dataDir);
  const profile = () => readDiningProfile(dataDir);
  return { dataDir, ctx, call, state, pantry, profile };
}

test('开餐后插话时间略晚于气泡不吞回话，开餐前和超窗回话仍被过滤', async t => {
  const { dataDir, call, state } = setup(t);
  await call('eat', { mode: 'delivery', dish: '糖拌西红柿' });
  const start = state().session!.startedAt;
  const input = start + 20 * 60_000;
  recordDiningSpeech(dataDir, ['餐前'], start - 1, input);
  recordDiningSpeech(dataDir, ['好香'], input - 10, input);
  recordDiningSpeech(dataDir, ['【笑】好香'], input, input);
  recordDiningSpeech(dataDir, ['好香'], input + 60_000, input);
  recordDiningSpeech(dataDir, ['窗内'], input + 12 * 60_000, input);
  recordDiningSpeech(dataDir, ['窗外'], input + 12 * 60_000 + 1, input);
  assert.deepEqual(state().session!.interactions.filter(i => i.kind === 'say').map(i => i.text), ['好香', '好香', '窗内']);
});

test('小灶默认关闭，热切换隐藏工具与环境行，旧句柄也不能写入', async t => {
  const { dataDir } = setup(t);
  const cfg = { ...companionDefaults(), lifeEngineEnabled: false };
  assert.deepEqual(diningSettings(cfg), { builtinDiningEnabled: false, diningCookPace: 'light', diningNearbyMarketEnabled: true });
  const world = new CompanionWorld({ dataDir, cfg, timezone: 'Asia/Shanghai' } as never);
  const tools = () => world.tools().filter(s => s.name === 'companion_dining');
  const summary = () => world.envPromptVars()['companion.lifeSummary'];
  try {
    assert.equal(tools().length, 0);
    assert.equal(summary(), '');
    cfg.builtinDiningEnabled = true;
    assert.equal(tools().length, 1);
    const tool = tools()[0];
    assert.ok(JSON.stringify(tool).length <= 2200);
    assert.equal(summary(), '');
    cfg.builtinDiningEnabled = false;
    assert.match(String(await tool.handler({ action: 'fridge' }, {} as never)), /未开启/);
    assert.equal(existsSync(join(dataDir, 'dining')), false);
    cfg.builtinDiningEnabled = true;
    cfg.diningCookPace = 'guided';
    await tool.handler({ action: 'cook', dish: '拍黄瓜' }, {} as never);
    assert.equal(summary(), '小灶：灶上·拍黄瓜');
    cfg.builtinDiningEnabled = false;
    assert.equal(tools().length, 0);
    assert.equal(summary(), '');
  } finally {
    await world.stop();
  }
});

test('发布工具与运行时共用十一个动作，含摘要也不超过 2200 字符', () => {
  const specs = TOOL_SPECS.filter(s => s.name === 'companion_dining');
  assert.equal(specs.length, 1);
  const description = JSON.parse(readFileSync(new URL('../describe.json', import.meta.url), 'utf8'));
  const tool = description.tools.find((s: { name: string }) => s.name === 'companion_dining');
  assert.deepEqual(tool.parameters.properties.action.enum,
    ['menu', 'taste', 'fridge', 'shop', 'cook', 'eat', 'feed', 'finish', 'profile', 'save_dish', 'diary']);
  assert.deepEqual(tool.parameters.properties.forWho.enum, ['both', 'owner', 'companion']);
  assert.equal(tool.parameters.properties.marketName.type, 'string');
  assert.deepEqual(tool.parameters.properties.tags, { type: 'array', items: { type: 'string' } });
  assert.equal(description.events.find((e: { type: string }) => e.type === 'companion.dining.pulse')?.trigger, 'debounce');
  assert.deepEqual(tool, { ...specs[0], summary: TOOL_SUMMARIES.companion_dining });
  assert.ok(JSON.stringify(tool).length <= 2200);
});

test('公开菜与彩蛋全局唯一，食材均来自 117 个大类', () => {
  assert.ok(BUILTIN_DISHES.length >= 500);
  assert.equal(SECRET_DISHES.length, 32);
  assert.equal(BUILTIN_INGREDIENTS.length, 117);
  assert.equal(ingredientsById.size, 117);
  assert.equal(new Set(BUILTIN_INGREDIENTS.map(i => i.name)).size, 117);
  const all = [...BUILTIN_DISHES, ...SECRET_DISHES];
  assert.equal(new Set(all.map(d => d.id)).size, all.length);
  assert.equal(new Set(all.map(d => d.name)).size, all.length);
  assert.deepEqual(new Set(BUILTIN_DISHES.map(d => d.category)), new Set(CATEGORIES));
  for (const d of all) {
    assert.ok(d.aroma && d.texture && d.bite && d.flavors.length && d.mealSlots.length, d.name);
    assert.deepEqual(Object.keys(d.tasteScores), [...TASTE_AXES]);
    assert.ok(Object.values(d.tasteScores).every(n => n >= 0 && n <= 5), d.name);
    assert.equal(d.steps.length, 4);
    assert.ok(d.steps.every(s => s.trim()) && d.plating && d.aftertaste, d.name);
    assert.equal(d.eatingMoments.length, 3);
    assert.equal(new Set(d.eatingMoments).size, 3);
    assert.ok(d.ingredients.length && d.ingredients.every(id => ingredientsById.has(id)), d.name);
    assert.equal(!!d.secret, SECRET_DISHES.includes(d));
    if (d.secret) assert.ok(d.clue && d.story);
  }
});

test('全年二十四节气和传统、现代节日都有应景菜，冬至同步到总览、菜单、三签和整桌', async t => {
  const { ctx, call } = setup(t);
  const terms = new Set<string>();
  for (let i = 1; i <= 365; i++) {
    const date = new Date(Date.UTC(2026, 0, i)).toISOString().slice(0, 10);
    const term = getChineseCalendarDay(date)?.solarTerm;
    if (!term) continue;
    terms.add(term);
    const menu = seasonalMenu(date, BUILTIN_DISHES);
    assert.equal(menu?.tag, term);
    assert.ok(menu?.dishes.length, term);
  }
  assert.equal(terms.size, 24);
  for (const [date, tag, food] of [
    ['02-14', '情人节', /草莓|巧克力/], ['02-17', '春节', /水饺|年糕/], ['03-03', '元宵节', /汤圆/],
    ['04-05', '清明', /青团/], ['06-19', '端午节', /粽子/], ['09-25', '中秋节', /月饼/], ['12-25', '圣诞节', /烤鸡/],
  ] as const) {
    const menu = seasonalMenu('2026-' + date, BUILTIN_DISHES);
    assert.equal(menu?.tag, tag);
    assert.match(menu!.dishes[0].name, food);
  }
  assert.equal(seasonalMenu('2026-04-03', BUILTIN_DISHES), null);
  ctx.now = local('12:00', '2026-12-22');
  const view = readDiningPanel(ctx, 'dining_overview', { status: 'seasonal' }) as DiningOverviewPayload;
  assert.equal(view.seasonal?.tag, '冬至');
  assert.ok(view.dishes.some(d => d.name.includes('汤圆')));
  assert.ok(view.dishes.some(d => d.name.includes('水饺')));
  assert.ok(view.dishes.every(d => !d.secret));
  assert.equal(view.total, view.seasonal!.dishes.length);
  const roll = readDiningPanel(ctx, 'dining_roll', {}) as DiningRollResult;
  assert.equal(roll.seasonal?.tag, '冬至');
  assert.ok(roll.picks.some(p => p.reason.includes('冬至应景')));
  assert.ok(roll.combos.some(c => c.title.includes('冬至') && c.dishes.some(d => view.dishes.some(v => v.id === d.id))));
  assert.match(await call('menu'), /冬至.*汤圆/);
  assert.match(await call('menu', { query: '汤圆' }), /^小灶菜单[^\n]*\n[^\n]*汤圆/);
});

test('试味、下厨、上桌和分享分别回执，连续吃同一道菜时轮换细节', async t => {
  const { call } = setup(t);
  const dish = '拍黄瓜';
  const recipe = BUILTIN_DISHES.find(d => d.name === dish)!;
  const taste = await call('taste', { dish });
  assert.match(taste, /食材：黄瓜.*\n做法：.*→.*\n吃过0次/);
  assert.doesNotMatch(taste, /厨房小奇遇|初尝/);
  const cooks = new Set<string>();
  const scenes = new Set<string>();
  for (let i = 0; i < 3; i++) {
    const cook = await call('cook', { dish });
    assert.match(cook, /装盘.*\n拍黄瓜：.*\n厨房小奇遇/);
    assert.doesNotMatch(cook, /undefined/);
    assert.ok(cook.includes(i ? '第' + (i + 1) + '次吃' : '初尝'));
    assert.ok(cook.includes(recipe.plating));
    cooks.add(cook);
    const eat = await call('eat');
    assert.ok(eat.includes(recipe.plating));
    assert.doesNotMatch(eat, /厨房小奇遇|做法/);
    scenes.add(eat);
    const bites = new Set<string>();
    for (let j = 0; j < 5; j++) {
      const feed = await call('feed', { dish });
      assert.ok(feed.includes(recipe.eatingMoments[(i + j) % 3]));
      assert.ok(feed.includes(recipe.aftertaste));
      assert.doesNotMatch(feed, /厨房小奇遇|做法|初尝/);
      bites.add(feed);
    }
    assert.equal(bites.size, 5);
    await call('finish');
  }
  assert.equal(cooks.size, 3);
  assert.equal(scenes.size, 3);
});

test('环境中只提示临期冷藏食材，关闭后不读小灶文件也不输出提示', async t => {
  const { dataDir } = setup(t);
  const cfg = { ...companionDefaults(), builtinDiningEnabled: true, lifeEngineEnabled: false };
  const world = new CompanionWorld({ dataDir, cfg, timezone: 'Asia/Shanghai' } as never);
  t.after(() => world.stop());
  const dir = join(dataDir, 'private-companion');
  const now = Date.now();
  await handleCompanionDiningTool({ dataDir: dir, now: new Date(now - 6 * day) },
    { action: 'shop', ingredients: ['鸡蛋', '鸡蛋', '虾', '番茄', '米饭'] });
  assert.equal(buildDiningEnvLine(dir, now - 2 * day), '');
  const reads = t.mock.method(fs, 'readFileSync');
  syncBuiltinESMExports();
  try {
    const summary = () => world.envPromptVars()['companion.lifeSummary'];
    const count = () => reads.mock.calls.filter(c => String(c.arguments[0]).startsWith(join(dir, 'dining'))).length;
    assert.equal(summary(), '小灶：冰箱临期：鸡蛋、番茄');
    assert.ok(count() > 0);
    reads.mock.resetCalls();
    cfg.builtinDiningEnabled = false;
    assert.equal(summary(), '');
    assert.equal(count(), 0);
  } finally {
    reads.mock.restore();
    syncBuiltinESMExports();
  }
});

test('未解锁菜名、编号与别名不出现在菜单、摇签和试味中，也不能借探店或私房菜绕过', async t => {
  const { call, state, dataDir, pantry, profile } = setup(t);
  for (const d of SECRET_DISHES) {
    for (const key of [d.name, d.id, ...d.aliases]) {
      assert.match(await call('menu', { query: key }), /没有找到/);
      assert.match(await call('taste', { dish: key }), /没有找到/);
      assert.match(await call('eat', { mode: 'dine_out', dish: key }), /没有找到/);
      assert.match(await call('save_dish', { dish: key, ingredients: ['米饭'] }), /没有找到/);
    }
  }
  assert.match(await call('menu', { category: 'secret' }), /还没有/);
  assert.deepEqual(rollWhatToEat(SECRET_DISHES, {
    pantry: pantry(), profile: profile(), state: state(), now: local().getTime(), mealSlot: 'lunch', weather: 'rain',
  }), []);
  assert.equal(existsSync(join(dataDir, 'dining')), false);
});

const triggers: [string, string, string, { rain?: boolean; temp?: number; sunny?: boolean; date?: string;
  together?: boolean; note?: string; dish?: string; feed?: string; place?: string; spicy?: boolean; anniversary?: boolean }?][] = [
  ['banana', '23:10', '', { dish: '香蕉牛奶' }],
  ['bunny', '12:00', '胡萝卜 肉 青菜'],
  ['ramen', '12:00', '面条 猪肉 鸡蛋', { rain: true }],
  ['gold', '12:00', '米饭 鸡蛋', { together: true }],
  ['mapo', '12:00', '豆腐 牛肉', { spicy: true }],
  ['midnight', '00:05', '', { dish: '煎荷包蛋' }],
  ['ponyo', '12:00', '火腿 面条 鸡蛋', { rain: true }],
  ['ball', '12:00', '', { place: '江边小铺', dish: '巷口招牌饭' }],
  ['honey', '12:00', '排骨 蜂蜜', { together: true }],
  ['udon', '12:00', '面条 山药', { temp: 3 }],
  ['sun', '07:30', '培根 鸡蛋'],
  ['mochi', '12:00', '', { dish: '草莓雪媚娘', feed: '分一口' }],
  ['curry', '12:00', '咖喱 土豆 胡萝卜 鸡肉'],
  ['dusk', '18:00', '', { dish: '清蒸鲈鱼' }],
  ['toast', '12:00', '面包 起司 西红柿'],
  ['coffee', '03:30', '咖啡'],
  ['instant', '02:30', '泡面 鸡蛋'],
  ['moon', '22:00', '糯米'],
  ['melon', '22:00', '西瓜'],
  ['rain', '12:00', '牛奶 红糖', { rain: true }],
  ['mist', '12:00', '丸子', { temp: 2 }],
  ['mulled', '12:00', '葡萄 橙子', { temp: 2 }],
  ['clear', '12:00', '柚子', { sunny: true }],
  ['burnt', '12:00', '鸡蛋'],
  ['dark', '12:00', '芝士 泡面'],
  ['caramel', '12:00', '鸡蛋 牛奶 红糖'],
  ['tomato', '12:00', '米饭 番茄 蛋'],
  ['solstice', '12:00', '面粉 猪肉', { date: '2026-12-22', note: '包饺子' }],
  ['cake', '12:00', '草莓 奶油', { anniversary: true }],
  ['eve', '12:00', '苹果', { date: '2026-12-24' }],
  ['wheel', '12:00', '', { place: '摩天轮乐园', dish: '棉花糖' }],
  ['tea', '12:00', '', { dish: '珍珠奶茶', feed: '最后一口给你' }],
];

for (const [key, time, ingredients, options = {}] of triggers) {
  const secret = SECRET_DISHES.find(d => d.id === 'secret-' + key)!;
  test('契机解锁并归档 · ' + secret.name, async t => {
    const { ctx, call, state } = setup(t);
    ctx.now = local(time, options.date);
    ctx.weather = { weatherCode: options.rain ? 61 : options.sunny ? 0 : 3, temperature: options.temp ?? 18 };
    ctx.outingPlace = options.place;
    ctx.isAnniversary = () => !!options.anniversary;
    if (options.spicy) await call('profile', { target: 'companion', like: '麻辣' });
    const response = await call(options.place ? 'eat' : 'cook', {
      mode: options.place ? 'dine_out' : 'cook', dish: options.dish, ingredients: ingredients ? ingredients.split(' ') : undefined,
      together: options.together, note: options.note,
    });
    if (options.feed) assert.deepEqual(state().unlockedSecrets, {});
    const receipt = options.feed ? await call('feed', { note: options.feed }) : response;
    assert.ok(receipt.includes('🎉') && receipt.includes(secret.name) && receipt.includes(secret.story!), receipt);
    const { session, unlockedSecrets } = state();
    assert.ok(session && session.unlockedSecrets.includes(secret.id));
    assert.equal(unlockedSecrets[secret.id].mealId, session.id);
    assert.equal(unlockedSecrets[secret.id].unlockedAt, ctx.now.getTime());
    assert.equal(unlockedSecrets[secret.id].triggerReason, secret.clue);
    assert.ok((await call('menu', { category: 'secret' })).includes(secret.name));
    assert.ok((await call('taste', { dish: secret.id })).includes(secret.bite));
    const shared = await call('feed');
    assert.ok(!shared.includes('惊喜解锁彩蛋菜「' + secret.name + '」'));
    if (key === 'cake') assert.ok(state().unlockedSecrets['secret-mochi']);
    assert.doesNotMatch(await call('feed'), /惊喜解锁/);
    const beforeFinish = state();
    await call('finish');
    assert.deepEqual(state().meals[0].unlockedSecrets, beforeFinish.session!.unlockedSecrets);
    assert.deepEqual(state().unlockedSecrets, beforeFinish.unlockedSecrets);
    assert.deepEqual(state().unlockedSecrets[secret.id], unlockedSecrets[secret.id]);
  });
}

test('白天与晴天不会误触发，跨菜的食材不能凑成一道彩蛋', async t => {
  const { call, ctx, state } = setup(t);
  ctx.weather = { weatherCode: 0, temperature: 22 };
  await call('cook', { dishes: ['香蕉牛奶', '火腿鸡蛋方便面', '猪油拌饭'], together: true });
  assert.deepEqual(state().unlockedSecrets, {});
  await call('finish');
  ctx.now = local('02:41');
  await call('cook', { dish: '荷包蛋清汤面' });
  assert.equal(state().unlockedSecrets['secret-instant'], undefined);
  assert.ok(state().unlockedSecrets['secret-midnight']);
});

test('分享樱桃蛋糕走同一图鉴编号，别名保留专属风味', async t => {
  const { call, state } = setup(t);
  const name = '樱桃归你的那半块蛋糕';
  await call('eat', { mode: 'delivery', dish: '樱桃黑森林' });
  assert.ok((await call('feed')).includes(name));
  assert.equal(state().unlockedSecrets['secret-cake'].dishName, name);
  assert.ok((await call('menu', { category: 'secret' })).includes(name));
  assert.match(await call('taste', { dish: name }), /樱桃果香/);
  assert.deepEqual(Object.keys(state().unlockedSecrets), ['secret-cake']);
});

test('三档冷藏鲜度按整天变化，冷冻常温安心保鲜，临期库存不会被清除', async t => {
  const { call, ctx, pantry } = setup(t);
  ctx.nearbyMarket = '桥头生鲜铺';
  assert.match(await call('shop', { ingredients: ['西红柿', '虾', '大米'] }), /桥头生鲜铺/);
  const { items, marketCache } = pantry();
  assert.equal(marketCache?.ingredientIds.length, 12);
  assert.match(await call('fridge'), /刚买很新鲜/);
  assert.deepEqual(pantry().marketCache, marketCache);
  for (const [days, expected] of [[2, 'fresh'], [3, 'soon'], [4, 'soon'], [5, 'urgent']] as const) {
    assert.equal(evaluateFreshness(items[0], local().getTime() + days * day), expected);
  }
  ctx.now = new Date(local().getTime() + 3 * day);
  assert.match(await call('fridge'), /这两天最好吃掉/);
  ctx.now = new Date(local().getTime() + 50 * day);
  ctx.diningNearbyMarketEnabled = false;
  const text = await call('fridge');
  assert.match(text, /今日清冰箱优先：番茄/);
  assert.match(text, /冷冻：虾×1（安心保鲜）/);
  assert.match(text, /常温：米饭×1（安心保鲜）/);
  assert.doesNotMatch(text, /桥头生鲜铺/);
  assert.deepEqual(pantry().items, items);
});

test('换市场跨天采购合并常温和冷冻，冷藏按配置时区的自然日分批保鲜', async t => {
  const { call, ctx, pantry } = setup(t);
  ctx.tz = 'America/Los_Angeles';
  const first = new Date('2026-04-03T00:10:00-07:00');
  const next = new Date('2026-04-04T00:10:00-07:00');
  const ingredients = ['糯米粉', '虾', '番茄'];
  ctx.now = first;
  await call('shop', { ingredients, marketName: '早市' });
  ctx.now = new Date('2026-04-03T23:55:00-07:00');
  await call('shop', { ingredients: ['西红柿'], marketName: '夜市' });
  ctx.now = next;
  await call('shop', { ingredients, marketName: '街角超市' });
  const items = pantry().items;
  assert.deepEqual(items.map(i => [i.name, i.zone, i.qty, i.sourceMarket]), [
    ['糯米粉', 'pantry', 2, '街角超市'], ['虾', 'freezer', 2, '街角超市'],
    ['番茄', 'fridge', 2, '夜市'], ['番茄', 'fridge', 1, '街角超市'],
  ]);
  const batches = items.filter(i => i.zone === 'fridge');
  assert.deepEqual(batches.map(i => i.boughtAt), [first.getTime(), next.getTime()]);
  assert.deepEqual(batches.map(i => evaluateFreshness(i, first.getTime() + 3 * day)), ['soon', 'fresh']);
  assert.match(await call('fridge', { query: ' 西红 ' }), /番茄（蔬菜菌菇 · 冷藏）库存×3/);
});

test('买菜遇到陌生词仍入库草莓和菜谱缺料，按词推荐并提示查找和建档', async t => {
  const { call, pantry, dataDir } = setup(t);
  const result = await call('shop', { dish: '番茄炒蛋', ingredients: ['草莓', '草莓果酱', '糯米粉团'] });
  assert.match(result, /已买好放进冰箱：番茄、鸡蛋、草莓/);
  assert.match(result, /未收录：草莓果酱，相近参考：.*草莓/);
  assert.match(result, /未收录：糯米粉团，相近参考：糯米粉/);
  for (const line of result.split('\n').filter(s => s.includes('相近参考'))) {
    assert.ok(line.split('相近参考：')[1].split('、').length <= 3);
  }
  assert.match(result, /fridge\(query="关键词"\).*shop.*category.*veg\/meat\/dairy\/staple\/fruit\/flavor/);
  assert.deepEqual(pantry().items.map(i => i.name), ['番茄', '鸡蛋', '草莓']);
  assert.match(await call('shop', { ingredients: ['糯米粉团'], category: 'home' }), /未收录.*糯米粉/);
  assert.match(await call('shop', { ingredients: [] }), /请给出菜名/);
  assert.deepEqual(readCustomIngredients(dataDir), []);
  assert.match(await call('fridge', { query: '糯米粉团' }), /未找到.*shop.*category/);
  assert.match(await call('fridge', { query: '虾仁' }), /虾（肉禽水产 · 冷冻）库存×0/);
});

test('按分组自动建档并入库，重复食材只建一档，后续可搜索和再买', async t => {
  const { call, pantry, dataDir } = setup(t);
  const receipt = await call('shop', { category: 'fruit', ingredients: ['草莓', '白玉莓', '红心莓', '白玉莓'] });
  assert.match(receipt, /已自动建档：白玉莓、红心莓/);
  assert.match(receipt, /放进冰箱：草莓、白玉莓、红心莓、白玉莓/);
  await call('shop', { ingredients: ['白玉莓'] });
  assert.match(await call('fridge', { query: '白玉' }), /白玉莓（水果 · 冷藏）库存×3/);
  assert.match(await call('shop', { ingredients: ['白玉莓干'] }), /相近参考：白玉莓/);
  for (const category of ['veg', 'meat', 'dairy', 'staple', 'flavor']) {
    await call('shop', { category, ingredients: ['私藏食材' + category] });
  }
  const custom = readCustomIngredients(dataDir);
  assert.deepEqual(custom.map(i => [i.group, i.defaultZone]), [
    ['fruit', 'fridge'], ['fruit', 'fridge'], ['veg', 'fridge'], ['meat', 'fridge'],
    ['dairy', 'fridge'], ['staple', 'pantry'], ['flavor', 'pantry'],
  ]);
  assert.deepEqual(pantry().items.slice(1).map(i => i.ingredientId), custom.map(i => i.id));
  await call('shop', { category: 'veg', ingredients: Array.from({ length: 25 }, (_, n) => '田园新品' + n) });
  assert.equal((await call('fridge', { query: '田园新品' })).split('\n').length, 24);
});

test('未解锁彩蛋词不会出现在采购回执、推荐或自定义档案中', async t => {
  const { call, pantry, dataDir } = setup(t);
  for (const category of [undefined, 'fruit']) {
    const result = await call('shop', { category, ingredients: ['草莓', '白玉莓', SECRET_DISHES[0].name] });
    assert.equal(result, '没有找到这道菜，换个菜名试试吧。');
  }
  assert.deepEqual(readCustomIngredients(dataDir), []);
  assert.deepEqual(pantry().items, []);
});

test('摇签综合餐段与天气，优先临期，排除双方忌口和近三天的菜', async t => {
  const { call, ctx, pantry, state, profile } = setup(t);
  await call('shop', { ingredients: ['番茄', '鸡蛋', '虾'] });
  ctx.now = new Date(local().getTime() + 5 * day);
  ctx.weather = { precipitation: 2, weatherCode: 3 };
  await call('profile', { dislike: '鸡蛋、辣' });
  await call('profile', { target: 'companion', dislike: '海鲜' });
  await call('eat', { mode: 'delivery', dish: '糖拌西红柿' });
  await call('finish');
  const options = { pantry: pantry(), profile: profile(), state: state(), now: ctx.now.getTime(), mealSlot: 'lunch', weather: 'rain' as const };
  const candidates = BUILTIN_DISHES.filter(d => ['糖拌西红柿', '番茄炒蛋', '油焖大虾', '麻婆豆腐', '蒜香西兰花'].includes(d.name));
  assert.deepEqual(rollWhatToEat(candidates, options).map(d => d.name), ['蒜香西兰花']);
  const after = rollWhatToEat(candidates, { ...options, now: options.now + 3 * day });
  assert.equal(after[0].name, '糖拌西红柿');
  const response = await call('menu', { query: '今天吃啥？' });
  const kitchen = response.match(/冰箱现做：([^（\n]+)/)?.[1];
  assert.ok(BUILTIN_DISHES.find(d => d.name === kitchen)?.ingredients.includes('tomato'), response);
  assert.match(response, /懒人外卖：.+\n出门探店：/);
  assert.doesNotMatch(response, /糖拌西红柿|鸡蛋|辣|虾|蟹/);
  const base = BUILTIN_DISHES.find(d => d.name === '蒜香西兰花')!;
  const ranked = rollWhatToEat([
    { ...base, id: 'a', mealSlots: ['lunch'], weather: ['rain'] },
    { ...base, id: 'b', mealSlots: ['tea'], weather: ['rain'] },
    { ...base, id: 'c', mealSlots: ['lunch'], weather: ['hot'] },
  ], options);
  assert.equal(ranked[0].id, 'a');
});

test('按菜补齐会合并多道菜的用量，先用旧批次，轻快下厨与开吃都不重复扣料', async t => {
  const { call, ctx, state, pantry } = setup(t);
  const dishes = ['西红柿炒鸡蛋', '蛋炒饭'];
  await call('shop', { ingredients: ['鸡蛋', '西红柿'] });
  ctx.now = new Date(local().getTime() + 4 * day);
  await call('shop', { dishes });
  assert.equal(pantry().items.length, 4);
  assert.match(await call('shop', { dishes }), /已经配齐/);
  assert.match(await call('menu', { inFridge: true, query: '西红柿炒鸡蛋' }), /番茄炒蛋/);
  await call('shop', { ingredients: ['鸡蛋', '番茄'] });
  const result = await call('cook', { dishes, cookRole: 'owner_chef' });
  assert.match(result, /厨房小奇遇/);
  assert.doesNotMatch(result, /临时补齐/);
  assert.equal(state().session?.stage, 'dining');
  assert.equal(state().session?.cookRole, 'owner_chef');
  assert.deepEqual(state().session?.usedIngredients, ['tomato', 'egg', 'rice', 'egg']);
  const remaining = pantry().items;
  assert.equal(remaining.length, 2);
  assert.ok(remaining.every(i => i.boughtAt === ctx.now!.getTime() && i.qty === 1));
  await call('eat', { mode: 'cook', dishes });
  await call('cook', { dishes });
  assert.deepEqual(pantry().items, remaining);
});

test('按菜和食材混合采购按首次顺序去重，重复缺料只报一次但保留每道菜的用量', async t => {
  const { call, state, pantry } = setup(t);
  const dishes = ['黑芝麻汤圆', '花生汤圆'];
  const receipt = await call('cook', { dishes });
  assert.match(receipt, /临时补齐了糯米粉/);
  assert.equal(receipt.split('\n').find(line => line.includes('临时补齐'))!.match(/糯米粉/g)?.length, 1);
  assert.equal(state().session!.usedIngredients.filter(id => id === 'sticky').length, 2);
  await call('finish');
  await call('shop', { dish: '番茄炒蛋', dishes: ['蛋炒饭'], ingredients: ['鸡蛋', '蛋', '牛奶', '番茄'] });
  assert.deepEqual(pantry().items.map(i => [i.ingredientId, i.qty]), [['tomato', 1], ['egg', 1], ['rice', 1], ['milk', 1]]);
  await call('shop', { dishes: ['番茄炒蛋', '蛋炒饭'], ingredients: ['咖啡'] });
  assert.equal(pantry().items.find(i => i.ingredientId === 'egg')?.qty, 1);
});

test('自主命名优先于同料食谱，仍保护未解锁彩蛋，独食与共餐各有自己的拼盘', async t => {
  const { call, state } = setup(t);
  const dish = '晚霞落进盘子里';
  const ingredients = ['番茄', '鸡蛋'];
  assert.match(await call('cook', { dish, ingredients }), /慢慢吃.*过会儿.*finish/);
  assert.equal(state().session?.dishes[0].name, dish);
  assert.equal(state().session?.dishes[0].bite, '热乎乎的第一口先犒劳自己');
  await call('finish');
  await call('cook', { dish: 'secret-bunny', ingredients });
  assert.equal(state().session, null);
  const special = ['胡萝卜', '牛肉', '青菜'];
  await call('cook', { dish, ingredients: special });
  assert.equal(state().session?.dishes[0].id, 'secret-bunny');
  await call('finish');
  await call('cook', { dish, ingredients: special });
  assert.equal(state().session?.dishes[0].name, dish);
  await call('finish');
  for (const companion of ['', '小满']) {
    const result = await call('cook', { ingredients: ['黄瓜', '咖啡', '芒果', '山药'], companion });
    assert.match(result, companion ? /两个人的.*小拼盘/ : /自创.*小拼盘/);
    assert.equal(state().session?.dishes[0].bite, companion ? '第一口留给同桌的你' : '热乎乎的第一口先犒劳自己');
    await call('finish');
  }
});

test('轻唤预算从备菜开始，按日程封顶，装盘后不重开计时，双人只在尾声长沉默时提醒', async t => {
  const { call, ctx, state } = setup(t);
  ctx.diningCookPace = 'guided';
  ctx.segmentEndMinutes = 900;
  assert.match(await call('cook', { dish: '拍黄瓜' }), /慢慢做/);
  const cooking = state().session!;
  const at = (mins: number) => cooking.startedAt + mins * 60_000;
  const options = (mins: number) => ({ now: new Date(at(mins)) });
  assert.equal(diningBudgetMinutes(cooking), 60);
  assert.equal(diningBudgetMinutes({ ...cooking, segmentEndMinutes: undefined }), 45);
  assert.equal(diningBudgetMinutes({ ...cooking, segmentEndMinutes: 725 }), 15);
  assert.equal(evaluateDiningPulse(cooking, options(5)), null);
  assert.match(evaluateDiningPulse(cooking, options(10))!.text, /cook.*heat/);
  assert.equal(evaluateDiningPulse(cooking, { ...options(11), lastUserAt: at(10) }), null);
  assert.equal(evaluateDiningPulse({ ...cooking, lastPulseAt: at(10) }, options(13)), null);
  ctx.now = new Date(at(28));
  for (const step of ['heat', 'season', 'plate']) await call('cook', { step });
  const dining = state().session!;
  assert.equal(dining.startedAt, cooking.startedAt);
  assert.equal(evaluateDiningPulse(dining, options(51))?.finishing, false);
  assert.match(evaluateDiningPulse(dining, options(52))!.text, /收桌提醒[\s\S]*食记.*明信片.*rating 1–5/);
  assert.match(evaluateDiningPulse(dining, options(52))!.text, /第一人称.*「你」/);
  assert.doesNotMatch(evaluateDiningPulse(dining, options(51))!.text, /第一人称/);
  assert.equal(evaluateDiningPulse({ ...dining, finishReminded: true }, options(80)), null);
  for (const mode of ['delivery', 'dine_out'] as const) {
    const meal = { ...dining, mode };
    assert.equal(diningBudgetMinutes(meal), 50);
    assert.equal(diningBudgetMinutes({ ...meal, segmentEndMinutes: undefined }), 35);
    assert.equal(evaluateDiningPulse(meal, options(10)), null);
    assert.match(evaluateDiningPulse(meal, options(14))!.text, /下一口.*拍张照.*留一份/);
    assert.equal(evaluateDiningPulse({ ...meal, pulseCount: 1, lastPulseAt: at(14) }, options(28))?.finishing, false);
    assert.equal(evaluateDiningPulse({ ...meal, pulseCount: 2 }, options(41)), null);
    assert.equal(evaluateDiningPulse(meal, options(42))?.finishing, true);
    const pair = { ...meal, companion: '小满' };
    assert.equal(evaluateDiningPulse(pair, options(40)), null);
    assert.equal(evaluateDiningPulse(pair, { ...options(50), lastUserAt: at(36) }), null);
    assert.match(evaluateDiningPulse(pair, { ...options(51), lastUserAt: at(36) })!.text, /问问身旁的他/);
  }
});

test('四步下厨可跨调用恢复，拦截重放、跳步及提前收桌，开灶仅一次', async t => {
  const { call, ctx, pantry, state, dataDir } = setup(t);
  let starts = 0;
  ctx.hooks = { onStart() { starts++; } };
  ctx.diningCookPace = 'guided';
  await call('shop', { ingredients: ['米饭', '鸡蛋', '鸡蛋', '米饭'] });
  await call('cook', { dish: '蛋炒饭', step: 'heat' });
  assert.equal(state().session, null);
  await call('cook', { dish: '蛋炒饭', step: 'prep', cookRole: 'together' });
  assert.equal(state().session?.cookStep, 'prep');
  assert.match(buildDiningEnvLine(dataDir), /灶上/);
  const afterPrep = pantry().items;
  assert.deepEqual(afterPrep.map(i => i.qty), [1, 1]);
  ctx.diningCookPace = 'light';
  for (const step of ['prep', 'plate', 'season']) await call('cook', { step });
  await call('finish');
  assert.equal(state().session?.cookStep, 'prep');
  for (const step of ['heat', 'season', 'plate']) {
    await call('cook', { step });
    assert.equal(state().session?.cookStep, step);
    assert.deepEqual(pantry().items, afterPrep);
  }
  assert.equal(state().session?.stage, 'dining');
  assert.equal(state().session?.cookPace, 'guided');
  assert.deepEqual(state().session?.unlockedSecrets, ['secret-gold']);
  assert.equal(starts, 1);
  assert.match(buildDiningEnvLine(dataDir), /共餐/);
});

test('自由搭配按彩蛋、标准菜、创意菜的顺序选择，不认识或超量的食材不会扣库存', async t => {
  const { call, state, pantry } = setup(t);
  await call('shop', { ingredients: ['鸡蛋', '米饭'] });
  const before = pantry();
  for (const ingredients of [[], ['鸡蛋', '蛋'], ['鸡蛋', '未知']]) {
    assert.match(await call('cook', { ingredients }), /至少 1 样/);
    assert.equal(state().session, null);
    assert.deepEqual(pantry(), before);
  }
  await call('cook', { ingredients: ['黄瓜', '咖啡', '芒果', '山药', '土豆'], together: true });
  assert.match(state().session!.dishes[0].name, /两个人的.*等5样大乱炖/);
  await call('finish');
  await call('cook', { ingredients: ['蛋', '大米'], together: true });
  assert.equal(state().session?.dishes[0].id, 'secret-gold');
  await call('finish');
  await call('cook', { ingredients: ['西红柿', '蛋'] });
  assert.equal(state().session?.dishes[0].name, '番茄炒蛋');
  await call('finish');
  const result = await call('cook', { ingredients: ['黄瓜', '咖啡', '芒果', '山药'] });
  assert.match(result, /厨房小奇遇/);
  const creative = state().session!.dishes[0];
  assert.match(creative.id, /^free-/);
  assert.ok(result.includes(creative.name));
  await call('save_dish', { dish: creative.name, note: '只给你尝的第一口' });
  await call('finish');
  assert.match(await call('taste', { dish: creative.name }), /只给你尝的第一口/);
  assert.match(await call('menu', { query: creative.name, random: true }), /近三天/);
});

test('收桌后按名收藏乱炖，私房菜继承食记次数和评分，同一顿只算一次', async t => {
  const { call, ctx, dataDir, state, profile } = setup(t);
  const dish = '围炉番茄青菜汤';
  const receipt = await call('cook', { dish, ingredients: ['番茄', '青菜'] });
  assert.match(receipt, /第一人称.*「你」/);
  await call('finish', { rating: 5 });
  const meal = state().meals[0];
  assert.match(meal.dishes[0].id, /^free-/);
  assert.match(await call('save_dish', { dish, starred: true }), /并已标星收藏为最爱/);
  const saved = readCustomDishes(dataDir).custom[0];
  assert.deepEqual(saved.ingredients, meal.dishes[0].ingredients);
  const stats = readDiningPanel(ctx, 'dining_menu', { query: dish, status: 'tried' }).dishes[0].dishStats;
  assert.equal(stats.eatCount, 1);
  assert.equal(stats.avgRating, 5);
  assert.equal(stats.lastEatenAt, meal.endedAt);
  assert.equal(stats.likedByCompanion, true);
  const repeat = { ...meal, id: 'another-meal', dishes: [saved, ...meal.dishes], rating: 2 };
  const combined = dishStatistics([saved], profile(), [meal, repeat, repeat])[saved.id];
  assert.equal(combined.eatCount, 2);
  assert.equal(combined.avgRating, 3.5);
  const builtin = BUILTIN_DISHES[0];
  const sameName = { ...meal, dishes: [{ ...meal.dishes[0], name: builtin.name }] };
  assert.equal(dishStatistics([builtin], profile(), [sameName])[builtin.id].eatCount, 0);
});

test('自由乱炖存成私房菜后，按原名反喂、留饭、收桌和热剩菜仍指向原菜', async t => {
  const { call, dataDir, state, pantry } = setup(t);
  const dish = '猫猫冬至番茄青菜汤';
  await call('cook', { dish, ingredients: ['番茄', '青菜'] });
  const serving = state().session!.dishes[0];
  assert.match(serving.id, /^free-/);
  assert.equal(serving.name, dish);
  assert.match(await call('save_dish', { dish }), /已收进私房菜谱/);
  const saved = readCustomDishes(dataDir).custom[0];
  assert.match(saved.id, /^custom-/);
  assert.ok((await call('feed', { dish: ' 「 ' + dish + ' 」 ' })).includes(dish));
  assert.equal(state().session!.interactions[0].dishId, serving.id);
  assert.match(await call('feed', { dish: '『' + dish + '』', forOwner: true }), /放进冰箱留饭格/);
  assert.equal(pantry().leftovers[0].dishId, serving.id);
  assert.match(await call('finish'), /已收桌归档/);
  assert.match(await call('eat', { mode: 'leftover', dish }), /领到了/);
  assert.equal(state().session!.dishes[0].id, serving.id);
  assert.ok(pantry().leftovers[0].eatenAt);
});

test('用私房菜编号也能通过菜名找到原桌菜和留饭', async t => {
  const { call, dataDir } = setup(t);
  const dish = '冬夜小暖汤';
  await call('cook', { dish, ingredients: ['番茄', '青菜'] });
  await call('save_dish', { dish: '《' + dish + '》' });
  const { id } = readCustomDishes(dataDir).custom[0];
  assert.match(await call('feed', { dish: id, forOwner: true }), /放进冰箱留饭格/);
  await call('finish');
  assert.match(await call('eat', { mode: 'leftover', dish: ' 《' + id + '》 ' }), /领到了/);
});

test('再次按相同组合下厨仍做出彩蛋菜，仅首次写入解锁记录并庆祝', async t => {
  const { call, state } = setup(t);
  const ingredients = ['胡萝卜', '牛肉', '青菜'];
  assert.match(await call('cook', { ingredients }), /惊喜解锁/);
  const first = state().unlockedSecrets;
  await call('finish');
  assert.doesNotMatch(await call('cook', { ingredients }), /惊喜解锁/);
  assert.equal(state().session?.dishes[0].id, 'secret-bunny');
  assert.deepEqual(state().session?.usedIngredients, ['carrot', 'beef', 'greens']);
  assert.deepEqual(state().session?.unlockedSecrets, []);
  assert.deepEqual(state().unlockedSecrets, first);
});

test('长外卖备注和多道菜归档后仍能完整读回餐桌记录', async t => {
  const { call, state } = setup(t);
  const dishes = Array.from({ length: 6 }, (_, i) => '本店限定' + '鲜'.repeat(70) + i);
  const note = '请放在门口'.repeat(100);
  await call('profile', { dislike: '香菜' });
  assert.match(await call('eat', { mode: 'delivery', dishes: [...dishes, '第七道'], note }), /1–6/);
  assert.equal(state().session, null);
  await call('eat', { mode: 'delivery', dishes, note });
  await call('finish');
  const meal = state().meals[0];
  assert.deepEqual(meal.dishes.map(d => d.name), dishes);
  assert.equal(meal.deliveryNote, note + '；双方忌口：香菜');
  assert.ok(meal.summary.length <= 2000);
});

test('不传 together 和 companion 默认独食，明确同行或共同掌勺才共餐', async t => {
  const { call, state, dataDir } = setup(t);
  const dish = '拍黄瓜';
  for (const action of ['eat', 'cook']) {
    const receipt = await call(action, { dish });
    assert.equal(state().session?.companion, '');
    assert.match(buildDiningEnvLine(dataDir), /独食/);
    assert.match(receipt, /feed\(forOwner=true\).*暖心格.*finish.*rating 1–5.*profile/);
    assert.match(await call('feed'), /finish.*rating 1–5.*profile/);
    await call('finish', { rating: 4 });
    assert.match(state().meals[0].summary, /独自/);
  }
  for (const args of [{ together: true }, { cookRole: 'together' }, { together: false, companion: ' 小满 ' }]) {
    assert.match(await call('cook', { dish, ...args }), /正一起吃着呢.*feed.*加菜.*finish.*rating 1–5.*profile/);
    assert.equal(state().session?.companion, args.companion?.trim() || '伴侣');
    await call('finish');
  }
  await call('eat', { dish, companion: '   ', mode: 'delivery' });
  assert.equal(state().session?.companion, '');
});

test('口味档案分人收藏最爱，支持别名、取消收藏和忌口', async t => {
  const { call, profile } = setup(t);
  const args = { target: 'companion', dish: '西红柿炒蛋' };
  const summary = await call('profile', { ...args, like: '清爽', wish: '拍黄瓜' });
  assert.match(summary, /主人：.*10 维风味素描.*最爱菜：暂无\n伴侣：.*10 维风味素描.*最爱菜：番茄炒蛋/);
  await call('profile', args);
  assert.deepEqual(profile().companion.favoriteDishIds, ['dish-番茄炒蛋']);
  assert.equal(profile().owner.favoriteDishIds, undefined);
  await call('profile', { ...args, dislike: 'unlike' });
  assert.deepEqual(profile().companion.favoriteDishIds, []);
  assert.deepEqual(profile().companion.dislikes, []);
  await call('profile', args);
  await call('profile', { ...args, dislike: '辣、番茄炒蛋' });
  assert.deepEqual(profile().companion.favoriteDishIds, []);
  assert.deepEqual(profile().companion.dislikes, ['辣', '番茄炒蛋']);
  assert.doesNotMatch(await call('profile', { dish: SECRET_DISHES[0].name }), /最爱菜/);
});

test('私房菜和内置做法保留手填风味、感官与可变长度步骤，缺失及损坏字段自动补全', async t => {
  const { call, ctx, dataDir } = setup(t);
  const tasteScores = Object.fromEntries(TASTE_AXES.map((axis, i) => [axis, i === 9 ? 5 : i / 2]));
  const detail = { tasteScores, temp: '冰', plating: '蓝色瓷盘', aroma: '薄荷叶香', texture: '凉丝丝',
    bite: '冰晶化开', aftertaste: '一点回甘', steps: ['切片', '装盘'], eatingMoments: ['轻轻一咬'] };
  for (const dish of ['薄荷小碗', '拍黄瓜']) {
    assert.match(await call('save_dish', { dish, ingredients: ['黄瓜'], ...detail,
      steps: ' 切片\r\n\n装盘 ', eatingMoments: '轻轻一咬' }), dish === '拍黄瓜' ? /已更新公开食谱/ : /已收进私房菜谱/);
    await call('save_dish', { dish, cuisine: '清凉一夏' });
    const menu = readDiningPanel(ctx, 'dining_menu', { query: dish });
    const saved = menu.dishes[0];
    for (const [field, value] of Object.entries(detail)) assert.deepEqual(saved[field as keyof typeof saved], value);
    assert.match(await call('cook', { dish }), /蓝色瓷盘.*薄荷叶香.*凉丝丝/);
    assert.match(await call('feed'), /轻轻一咬.*一点回甘/);
    await call('finish');
    assert.match(await handleCompanionDiningTool({ ...ctx, fromPanel: true }, { action: 'quick_bite', dish }), /轻轻一咬/);
    for (const invalid of [{ temp: '烫' }, { tasteScores: {} }, { tasteScores: { unknown: 3 } }, { steps: [1] }, { eatingMoments: ['一', '二', '三', '四'] },
      ...[-1, 6, NaN, Infinity, '1'].map(sweet => ({ tasteScores: { ...tasteScores, sweet } }))]) {
      assert.doesNotMatch(await call('save_dish', { dish, ...invalid }), /已收进|已更新公开食谱/);
    }
    // 仅传部分风味维度时自动与推导基准合并补全。
    assert.match(await call('save_dish', { dish, tasteScores: { sweet: 4 } }), dish === '拍黄瓜' ? /已更新公开食谱/ : /已收进私房菜谱/);
    const partialSaved = readDiningPanel(ctx, 'dining_menu', { query: dish }).dishes[0];
    assert.equal(partialSaved.tasteScores.sweet, 4);
    assert.ok(TASTE_AXES.every(k => Number.isFinite(partialSaved.tasteScores[k])));
  }
  const data = readCustomDishes(dataDir);
  const old = { ...data.custom[0], tasteScores: {}, steps: [], eatingMoments: [null], plating: '', aftertaste: undefined };
  const restored = normalizeCustomDishes({ custom: [old] }).custom[0];
  assert.equal(restored.steps.length, 4);
  assert.equal(restored.eatingMoments.length, 3);
  assert.ok(restored.plating && restored.aftertaste && TASTE_AXES.every(k => Number.isFinite(restored.tasteScores[k])));
});

test('私房菜标签独立于风味，兼容数组和分隔文本，按标签搜索并分别标星', async t => {
  const { call, ctx, dataDir, profile } = setup(t);
  const dish = '暖冬小盏';
  const secret = SECRET_DISHES[0];
  const tags = [' 冬至 ', '冬至', '', '两人一起', '纪念日', secret.id, '藏着' + secret.name, '长'.repeat(31), 1];
  assert.match(await call('save_dish', { dish, ingredients: ['牛奶'], like: '奶香', tags, starred: true }), /并已标星收藏为最爱/);
  await call('save_dish', { dish, starred: true, note: '暖暖的' });
  const saved = readCustomDishes(dataDir).custom[0];
  assert.deepEqual(saved.tags, ['冬至', '两人一起', '纪念日']);
  assert.deepEqual(saved.flavors, ['奶香']);
  assert.deepEqual(profile().companion.favoriteDishIds, [saved.id]);
  assert.deepEqual(profile().owner.favoriteDishIds ?? [], []);
  assert.equal(relevance(saved, '两人一起'), 60);
  assert.equal(relevance(saved, '两人'), 50);
  assert.match(await call('menu', { query: '两人一起' }), /暖冬小盏/);
  assert.equal(readDiningPanel(ctx, 'dining_menu', { query: '纪念', collection: 'private' }).dishes[0].id, saved.id);
  const raw = readFileSync(join(dataDir, 'dining', 'custom-dishes.json'), 'utf8');
  assert.ok(!raw.includes(secret.name) && !raw.includes(secret.id));
  await call('save_dish', { dish: '拍黄瓜', tags: '夏夜,初夏，清风、清风', target: 'owner', starred: true });
  const builtin = readDiningPanel(ctx, 'dining_menu', { query: '夏夜' }).dishes[0];
  assert.equal(builtin.name, '拍黄瓜');
  assert.deepEqual(readCustomDishes(dataDir).overrides[builtin.id].tags, ['夏夜', '初夏', '清风']);
  assert.deepEqual(profile().owner.favoriteDishIds, [builtin.id]);
  assert.equal(BUILTIN_DISHES.find(d => d.id === builtin.id)?.tags, undefined);
  const many = Array.from({ length: 14 }, (_, i) => '小签' + i);
  const restored = normalizeCustomDishes({
    custom: [{ ...saved, tags: [secret.name, ...many] }],
    overrides: { [builtin.id]: { tags } },
  });
  assert.deepEqual(restored.custom[0].tags, many.slice(0, 12));
  assert.deepEqual(restored.overrides[builtin.id].tags, saved.tags);
  await call('save_dish', { dish, tags: [] });
  assert.deepEqual(readCustomDishes(dataDir).custom[0].tags, []);
  assert.doesNotMatch(await call('menu', { query: '两人一起' }), /暖冬小盏/);
});

test('私房菜按名更新，内置覆盖只在当前数据目录生效，可按菜系和餐段查询', async t => {
  const { call, dataDir } = setup(t);
  const dish = '雨天小碗';
  await call('save_dish', { dish, cuisine: '自家', mealSlot: 'tea', ingredients: ['燕麦', '牛奶'], like: '奶香' });
  await call('save_dish', { dish, note: '一口奶香' });
  assert.equal(readCustomDishes(dataDir).custom.length, 1);
  assert.match(await call('menu', { cuisine: '自家', mealSlot: 'tea' }), /雨天小碗/);
  assert.doesNotMatch(await call('menu', { query: dish, mealSlot: 'lunch' }), /雨天小碗/);
  assert.match(await call('taste', { dish }), /一口奶香.*燕麦、牛奶/);
  await call('save_dish', { dish: '西红柿炒蛋', note: '这里多放一点糖' });
  assert.match(await call('taste', { dish: '番茄炒蛋' }), /这里多放一点糖/);
  assert.doesNotMatch(await setup(t).call('taste', { dish: '番茄炒蛋' }), /这里多放一点糖/);
});

test('外卖合并忌口，留饭只领一次，收桌归档、写入双人口味并精确赴约，联动均在落盘后触发', async t => {
  const { call, ctx, state, pantry, profile, dataDir } = setup(t);
  const hooks: string[] = [];
  ctx.hooks = {
    onStart(s) { assert.equal(state().session?.id, s.id); hooks.push(s.mode); },
    onLeftover(i, s) { assert.equal(pantry().leftovers[0].id, i.id); assert.equal(s.id, state().session?.id); hooks.push('留饭'); },
    async onFinish(m) { assert.equal(state().session, null); assert.equal(state().meals[0].id, m.id); hooks.push('收桌'); },
  };
  await call('profile', { target: 'owner', dislike: '香菜', wish: '西红柿炒鸡蛋' });
  await call('profile', { target: 'companion', dislike: '花生', wish: '蛋炒饭' });
  await call('profile', { wish: '番茄炒蛋' });
  assert.equal(profile().wishes.length, 2);
  await call('eat', { mode: 'delivery', dishes: ['番茄炒蛋', '拍黄瓜'], note: '少盐', companion: '阿温' });
  const session = state().session!;
  assert.match(session.deliveryNote!, /少盐.*香菜.*花生/);
  await call('feed', { target: 'companion', note: '尝尝' });
  await call('feed', { dish: '拍黄瓜', forOwner: true, note: '回家就能吃' });
  assert.match(await call('fridge'), /拍黄瓜「回家就能吃」/);
  await call('finish', { note: '晚饭吃得很开心', rating: 5, starred: true, postcard: '又是暖暖的一天' });
  const meal = state().meals[0];
  assert.equal(meal.id, session.id);
  assert.equal(meal.summary, '晚饭吃得很开心');
  assert.equal(meal.postcard, '又是暖暖的一天');
  assert.equal(meal.starred, true);
  assert.equal(meal.rating, 5);
  assert.equal(meal.interactions[0].target, 'companion');
  assert.equal(meal.interactions[1].forOwner, true);
  assert.deepEqual(meal.fulfilledWishes, [profile().wishes[0].id]);
  assert.equal(profile().wishes[0].mealId, session.id);
  assert.equal(profile().wishes[0].done, true);
  assert.equal(profile().wishes[1].done, false);
  assert.equal(profile().owner.flavorScores['酸甜'], 1);
  assert.deepEqual(profile().owner.flavorScores, profile().companion.flavorScores);
  assert.equal(buildDiningEnvLine(dataDir), '小灶：你留给主人1份');
  await call('finish');
  assert.equal(state().meals.length, 1);
  assert.match(await call('eat', { mode: 'leftover' }), /伴侣.*回家就能吃/);
  assert.deepEqual(state().session?.dishes, [session.dishes[1]]);
  assert.equal(pantry().leftovers[0].eatenAt, ctx.now!.getTime());
  await call('finish');
  assert.match(await call('eat', { mode: 'leftover' }), /没有可领取/);
  assert.equal(buildDiningEnvLine(dataDir), '');
  assert.equal(state().session, null);
  assert.deepEqual(hooks, ['delivery', '留饭', '收桌', 'leftover', '收桌']);
});

test('探店保留漫游地点和菜单外菜名，复访计数，未收录的想吃清单也能赴约', async t => {
  const { call, ctx, state, profile } = setup(t);
  ctx.outingPlace = '巷口咖啡馆';
  const dish = '巷口限定雪顶咖啡';
  await call('profile', { wish: dish });
  for (const visitCount of [1, 2]) {
    await call('eat', { mode: 'dine_out', dish });
    assert.equal(state().session?.placeName, ctx.outingPlace);
    assert.equal(state().session?.dishes[0].name, dish);
    await call('finish');
    assert.equal(state().meals[0].visitCount, visitCount);
    assert.equal(state().meals[0].fulfilledWishes.length, visitCount === 1 ? 1 : 0);
  }
  assert.ok(profile().wishes[0].done);
});

test('同一桌支持自由乱炖中途连加多道自创菜并正确扣除食材', async t => {
  const { call, state, pantry } = setup(t);
  await call('shop', { ingredients: ['羊肉', '白萝卜', '苹果', '桂花', '红糖'] });
  assert.match(await call('cook', { dish: '平安夜炖羊排', ingredients: ['羊肉', '白萝卜'], together: true }), /平安夜炖羊排/);
  assert.match(await call('cook', { dish: '肉桂热苹果', ingredients: ['苹果', '桂花', '红糖'] }), /加菜上桌.*肉桂热苹果/s);
  assert.deepEqual(state().session?.dishes.map(d => d.name), ['平安夜炖羊排', '肉桂热苹果']);
  assert.equal(pantry().items.length, 0);
  assert.match(await call('cook', { dish: '肉桂热苹果', ingredients: ['苹果', '桂花'] }), /已经在桌上了/);
});

test('共餐留饭归属伴侣名、跨午夜预算不误催、环境行区分留饭与菜数', async t => {
  const { call, ctx, state, pantry, dataDir } = setup(t);
  ctx.petName = '小鲸鱼';
  ctx.now = new Date('2026-12-24T23:30:00+08:00');
  ctx.segmentEndMinutes = 60;
  await call('eat', { mode: 'delivery', dishes: ['番茄炒蛋', '酸辣土豆丝'], companion: '老大' });
  assert.equal(diningBudgetMinutes(state().session!, 'Asia/Shanghai'), 50);
  assert.match(buildDiningEnvLine(dataDir), /共餐·番茄炒蛋等2道/);
  assert.match(await call('feed', { dish: '番茄炒蛋', forOwner: true, note: '宵夜留给你' }), /放进冰箱留饭格/);
  assert.equal(pantry().leftovers[0].by, '小鲸鱼');
  assert.equal(readDiningNow(dataDir), 'dining');
  assert.match(buildDiningEnvLine(dataDir), /你留给主人1份/);
  await call('finish');
  assert.equal(readDiningNow(dataDir), 'leftover');
  assert.match(await call('eat', { mode: 'leftover' }), /领到了小鲸鱼留的那一份/);
});

test('买菜支持牛肉×3、鸡蛋*2等快捷份数写法，新食材建档只建一次并按份数入库', async t => {
  const { call, pantry } = setup(t);
  const res = await call('shop', { ingredients: ['牛肉×3', '鸡蛋*2', '金橘 x 4'], category: 'fruit' });
  assert.match(res, /已自动建档：金橘/);
  const qtyOf = (name: string) => pantry().items.filter(i => i.name === name).reduce((s, i) => s + i.qty, 0);
  assert.equal(qtyOf('牛肉'), 3);
  assert.equal(qtyOf('鸡蛋'), 2);
  assert.equal(qtyOf('金橘'), 4);
});

test('方案A：起名自由乱炖收桌自动收入私房菜且同名不重复，未起名默认拼盘不自动污染私房菜', async t => {
  const { call, dataDir } = setup(t);
  await call('shop', { ingredients: ['羊肉', '白萝卜', '玉米', '胡萝卜'] });
  await call('cook', { dish: '暖冬清炖羊排锅', ingredients: ['羊肉', '白萝卜'], together: true });
  // 同桌加一道未起名的清冰箱乱炖。
  await call('cook', { ingredients: ['玉米', '胡萝卜'] });
  const finishText = await call('finish', { rating: 5, note: '羊排炖得好烂' });
  assert.match(finishText, /已自动收入私房菜：暖冬清炖羊排锅/);
  const saved = readCustomDishes(dataDir).custom;
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, '暖冬清炖羊排锅');
  assert.deepEqual(saved[0].tags, ['自创乱炖']);

  // 伴侣事后补充 save_dish 原地合并更新不生成重复菜，再做同名乱炖收桌也不重复建档。
  await call('save_dish', { dish: '暖冬清炖羊排锅', starred: true, note: '冬夜必炖', tags: ['平安夜'] });
  assert.equal(readCustomDishes(dataDir).custom.length, 1);
  assert.equal(readCustomDishes(dataDir).custom[0].id, saved[0].id);
  await call('shop', { ingredients: ['羊肉', '白萝卜'] });
  await call('cook', { dish: '暖冬清炖羊排锅', ingredients: ['羊肉', '白萝卜'] });
  const secondFinish = await call('finish');
  assert.doesNotMatch(secondFinish, /已自动收入私房菜/);
  assert.equal(readCustomDishes(dataDir).custom.length, 1);
});
