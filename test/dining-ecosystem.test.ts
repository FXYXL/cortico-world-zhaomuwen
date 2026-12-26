import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { exportAssetBundle, importAssetBundle } from '../src/backup.ts';
import { companionDefaults } from '../src/config.ts';
import { refreshMarket } from '../src/dining/market.ts';
import { searchNearbyMarkets } from '../src/dining/nearby-market.ts';
import { SECRET_DISHES } from '../src/dining/secrets.ts';
import { recordDiningSpeech, type DiningToolContext } from '../src/dining/service.ts';
import { buildDiningEnvLine, readCustomDishes, readCustomIngredients, readDiningProfile, readDiningState, readPantry, writePantry } from '../src/dining/store.ts';
import { computeTasteRadar, matchScore } from '../src/dining/taste-profile.ts';
import { TASTE_AXES, type Ingredient } from '../src/dining/types.ts';
import { readMilestones } from '../src/life/milestones.ts';
import { buildPlanInvitationText, buildSegmentMomentText } from '../src/life/planner.ts';
import { capabilitiesFilePath, readCapabilities, readDayActual, readDayTypes, writeDayPlan } from '../src/life/store.ts';
import { toGcj02 } from '../src/outing/gcj02.ts';
import { evaluateOutingPulse } from '../src/outing/service.ts';
import { readOutingState, saveOutingAmapKey, writeOutingState } from '../src/outing/store.ts';
import { readRoomState, writeRoomState } from '../src/room/store.ts';
import { writeJsonAtomic } from '../src/store.ts';
import type { StudioDrawRuntimeHooks } from '../src/studio/imggen-service.ts';
import { readGalleryImageDataUrl, saveGalleryImage } from '../src/studio/imggen-store.ts';
import type {
  CalendarDayDetailPayload, CalendarMonthPayload, DashboardData, DiningActionResult, DiningMenuResult,
  DiningNearbyMarketsResult, DiningOverviewPayload, DiningRollResult, LifeOverviewPayload, MonthBookExportResult, OutingDiningBiteResult,
  DiningPanelMethods, OutingOverviewPayload, RoomSnapshot,
} from '../src/webui/api/types.ts';
import { CompanionWorld } from '../src/world.ts';

function setup(t: TestContext) {
  const base = mkdtempSync(join(tmpdir(), 'cw-dining-eco-'));
  const cfg = {
    ...companionDefaults(), builtinDiningEnabled: true, lifeEngineEnabled: true,
    builtinRoomEnabled: true, builtinOutingEnabled: true,
  };
  const world = new CompanionWorld({ dataDir: base, cfg, timezone: 'Asia/Shanghai' } as never);
  t.after(async () => {
    await world.stop();
    rmSync(base, { recursive: true, force: true });
  });
  const dir = join(base, 'private-companion');
  const internal = world as unknown as {
    pushInternalEvent(type: string, text: string): Promise<boolean>;
    diningHooks(): NonNullable<DiningToolContext['hooks']>;
    studioDrawHooks(): StudioDrawRuntimeHooks;
  };
  const events: { type: string; text: string }[] = [];
  t.mock.method(internal, 'pushInternalEvent', async (type: string, text: string) => {
    events.push({ type, text });
    return true;
  });
  const rpc = async <T = DiningActionResult>(method: string, ...args: unknown[]) =>
    await world.webUi().invoke!('life', method, args) as T;
  const tool = (args: Record<string, unknown>) =>
    world.tools().find(s => s.name === 'companion_dining')!.handler(args, {} as never);
  const overview = () => rpc<DiningOverviewPayload>('dining_overview');
  const state = () => readDiningState(dir);
  const photo = () => saveGalleryImage(dir, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=', 'base64'), 'png', {
    profileId: 'test', profileName: '相册', backend: 'cloud', model: '', prompt: '', composedPrompt: '',
    characters: [], outfits: [], scene: '餐桌暖光', props: [], keywords: {}, refCount: 0, source: 'panel',
  }).record;
  return { cfg, dir, world, rpc, tool, state, events, internal, overview, photo };
}

test('快捷投喂与动作篮分开保存动作和附言，吃播只出现在伴侣收到的回执里', async t => {
  const { rpc, state, tool, events } = setup(t);
  const dish = '黑芝麻汤圆';
  await rpc('dining_eat', { mode: 'delivery', dish, notify: false });
  for (const [action, note] of [['喂她一口', ''], ['夹菜给她', '小心烫 · 慢一点'], ['分她一半', '好甜呀']]) {
    await rpc('dining_feed', { dish, note: [action, note].filter(Boolean).join(' · ') });
    const entry = state().session!.interactions.at(-1)!;
    assert.equal(entry.by, 'owner');
    assert.equal(entry.target, 'companion');
    assert.equal(entry.kind, 'feed');
    assert.equal(entry.action, action);
    assert.equal(entry.text, note || action);
    const event = events.at(-1)!;
    assert.equal(event.type, 'companion.dining.interact');
    assert.equal(event.text.split('\n')[0], '【朝暮小灶 · 餐桌投喂】主人对你做了「' + action + '」（黑芝麻汤圆）'
      + (note ? '，并说：「' + note + '」' : ''));
    assert.match(event.text, /这一口落进嘴里：[\s\S]*反喂/);
    assert.doesNotMatch(event.text, /主人在餐桌上/);
  }
  await rpc('dining_feed', { note: '夹了一口黑芝麻汤圆喂给你' });
  assert.doesNotMatch(events.at(-1)!.text, /并说/);
  await rpc('dining_feed');
  assert.equal(state().session!.interactions.at(-1)?.text, '喂她一口');
  await rpc('dining_interact', { kind: 'feed', action: '给她舀一颗', text: '张嘴' });
  assert.match(events.at(-1)!.text, /「给她舀一颗」.*并说：「张嘴」/);
  assert.doesNotMatch(String(await tool({ action: 'feed', note: '你也尝尝' })), /主人对你做了/);
  assert.equal(state().session!.interactions.at(-1)?.by, 'companion');
  assert.equal(state().session!.interactions.at(-1)?.target, 'owner');
});

test('留饭按收件人提示和收回，餐桌未收好时不重念也不消耗留饭', async t => {
  const { rpc, tool, dir, state } = setup(t);
  await rpc('dining_eat', { mode: 'delivery', dishes: ['拍黄瓜', '蛋炒饭', '番茄炒蛋'] });
  for (const dish of ['拍黄瓜', '蛋炒饭', '番茄炒蛋']) {
    await rpc('dining_interact', { dish, kind: 'leftover', target: 'companion', text: '给你' });
  }
  await tool({ action: 'feed', forOwner: true, dish: '番茄炒蛋', note: '带去上班' });
  const [first, second, third, owner] = readPantry(dir).leftovers;
  const before = state().session;
  const blocked = await rpc('dining_eat', { mode: 'leftover', leftoverId: owner.id });
  assert.equal(blocked.ok, false);
  assert.match(blocked.message, /餐桌上还有「拍黄瓜、蛋炒饭、番茄炒蛋」.*先调用 finish/);
  assert.deepEqual(state().session, before);
  assert.ok(readPantry(dir).leftovers.every(item => item.eatenAt === undefined));
  await assert.rejects(rpc('dining_leftover_remove', { leftoverId: owner.id }), /只能收回/);
  await rpc('dining_leftover_remove', { leftoverId: third.id });
  const fridge = String(await tool({ action: 'fridge' }));
  assert.match(fridge, /主人留给你的：拍黄瓜「给你」、蛋炒饭「给你」\n你留给主人的：番茄炒蛋「带去上班」/);
  await rpc('dining_finish');
  const claim = String(await tool({ action: 'eat', mode: 'leftover', dish: second.dishName }));
  assert.match(claim, /冰箱暖心格里还留着：拍黄瓜（下次可传 dish="菜名"/);
  assert.doesNotMatch(claim, /番茄炒蛋/);
  await assert.rejects(rpc('dining_leftover_remove', { leftoverId: second.id }), /未领/);
  const pantry = readPantry(dir);
  pantry.leftovers.find(i => i.id === owner.id)!.expiresAt = Date.now() - 1;
  writePantry(dir, pantry);
  await assert.rejects(rpc('dining_leftover_claim', { leftoverId: owner.id }), /已过期/);
  await rpc('dining_leftover_remove', { leftoverId: owner.id });
  assert.deepEqual(readPantry(dir).leftovers.map(i => i.id), [first.id, second.id]);
});

test('不开房间也可单存菜谱贴纸，菜单、总览按菜号返回图片，纪念墙区分独食与共餐', async t => {
  const { cfg, rpc, overview } = setup(t);
  cfg.builtinRoomEnabled = false;
  const dishId = 'dish-拍黄瓜';
  const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';
  assert.deepEqual((await overview()).stickerUrls, {});
  await rpc('dining_dish_set_sticker', { dishId, dataUrl, placeInRoom: false });
  const view = await overview();
  assert.deepEqual(view.placements, {});
  assert.deepEqual(view.stickerUrls, { [dishId]: dataUrl });
  // 分页菜单仅序列化当前页命中的贴纸，减少翻页读盘体积。
  assert.deepEqual((await rpc<DiningMenuResult>('dining_menu', { query: '拍黄瓜' })).stickerUrls, view.stickerUrls);
  await assert.rejects(rpc('dining_dish_set_sticker', { dishId, dataUrl, placeInRoom: true }), /未开启/);
  for (const together of [false, true]) {
    await rpc('dining_eat', { dish: dishId, mode: 'delivery', together });
    const mealId = (await rpc('dining_finish')).meal!.id;
    const { card } = await rpc<DiningPanelMethods['dining_meal_promote_milestone'][1]>('dining_meal_promote_milestone', { mealId });
    assert.equal(card.title, together ? '一起吃「拍黄瓜」' : '好好吃了一顿「拍黄瓜」');
  }
});

test('面板轻快下厨保留装盘入口，独食加入与双向留饭按收件人区分', async t => {
  const { rpc, overview, tool } = setup(t);
  await rpc('dining_cook', { dish: '拍黄瓜', step: 'prep', together: false, cookRole: 'companion_chef' });
  const session = (await overview()).session!;
  assert.equal(session.cookPace, 'light');
  assert.equal(session.stage, 'cooking');
  assert.equal(session.companion, '');
  const sessionId = session.id;
  await rpc('dining_interact', { sessionId, joinAs: '小满', action: '中途加入一起吃' });
  assert.equal((await overview()).session?.companion, '小满');
  await assert.rejects(rpc('dining_interact', { sessionId, joinAs: '小满', action: '再来' }), /独食/);
  await rpc('dining_cook', { sessionId, step: 'plate' });
  assert.equal((await overview()).session?.stage, 'dining');
  await rpc('dining_interact', { sessionId, kind: 'leftover', target: 'companion', text: '留给你' });
  const item = (await overview()).pantry.leftovers[0];
  assert.equal(item.target, 'companion');
  assert.equal(item.roomNoteId, undefined);
  await assert.rejects(rpc('dining_leftover_claim', { leftoverId: item.id }), /没有/);
  await rpc('dining_ask_finish', { sessionId });
  assert.equal((await overview()).session?.id, sessionId);
  await rpc('dining_finish', { sessionId });
  await tool({ action: 'eat', mode: 'leftover' });
  assert.ok((await overview()).pantry.leftovers[0].eatenAt);
});

test('旧能力配置按原文升级三餐、买菜和漫游提示，保留个性化约定', t => {
  const { dir } = setup(t);
  const slots = [
    { slot: 'dining', provider: 'builtin', promptNote: '规划三餐只查菜单，等饭点再开饭。' },
    { slot: 'places', provider: 'builtin', promptNote: '规划外出前查找营业中且适合当前天气的地点，将正名填入 location 与 scene，暂不出发。' },
    { slot: 'outing', provider: 'builtin', promptNote: '到外出时段或自由时间可按 go → wander → home 漫游。go 可设 steps（1–4）和 autoHome。' },
  ];
  const render = (saved: typeof slots) => {
    writeJsonAtomic(capabilitiesFilePath(dir), { slots: saved });
    const options = { capabilities: readCapabilities(dir), builtinFlags: { dining: true, outing: true } };
    const plan = buildPlanInvitationText({
      targetDate: '2026-12-22', weekday: '周二', pickedDayType: readDayTypes(dir)[0], recentMemories: [],
      recentActuals: [], dueTodos: [], preferences: [], ...options,
    });
    const moment = buildSegmentMomentText({
      date: '2026-12-22', nowHm: '09:00', reason: 'advance', ...options,
      current: { start: '09:00', end: '10:00', activity: '买菜', category: 'outing', location: '早市' },
    });
    return plan + moment;
  };
  const upgraded = render(slots);
  assert.match(upgraded, /fridge.*饭前安排一段外出买菜.*三餐时段/);
  assert.match(upgraded, /purpose="market".*at="HH:MM".*all=true/);
  assert.match(upgraded, /慢慢逛.*途中轻唤.*home 收尾/);
  for (const slot of slots) assert.ok(!upgraded.includes(slot.promptNote));
  const custom = slots.map(s => ({ ...s, promptNote: s.promptNote + '记得带上我们的蓝色小篮子。' }));
  const personalized = render(custom);
  for (const slot of custom) assert.ok(personalized.includes(slot.promptNote));
});

test('三餐可提前定菜单并规划买菜，也可留好时段到点再摇签', t => {
  const { dir } = setup(t);
  const capabilities = readCapabilities(dir);
  capabilities.slots.find(s => s.slot === 'places')!.provider = 'builtin';
  const plan = buildPlanInvitationText({
    targetDate: '2026-12-22', weekday: '周二', pickedDayType: readDayTypes(dir)[0], recentMemories: [],
    recentActuals: [], dueTodos: [], preferences: [], capabilities, builtinFlags: { dining: true, outing: true },
  });
  assert.match(plan, /提前定好明日菜单.*fridge.*饭前.*places\(purpose="market"\).*三餐时段.*摇签/);
  assert.match(plan, /purpose="market" 查已收录的菜市场和超市/);
});

test('餐桌捕获日程，手动和自动轻唤共享冷却，睡眠和勿扰不投递，尾声只提醒一次', async t => {
  const { cfg, dir, rpc, world, events, state } = setup(t);
  const now = new Date('2026-05-08T07:00:00Z');
  t.mock.timers.enable({ apis: ['Date'], now: now.getTime() });
  writeDayPlan(dir, {
    date: '2026-05-08', dayType: { id: 'free', name: '休息日' }, work: false, title: '下午茶', mood: '轻松',
    source: 'manual', by: '主人', generatedAt: now.getTime(), changes: [],
    items: [{ start: '15:00', end: '16:00', activity: '吃下午茶', category: 'meal', location: '家里' }],
  });
  const internal = world as unknown as { state: { sleeping: boolean }; tickDining(now: Date): Promise<void> };
  const tick = (min: number) => internal.tickDining(new Date(now.getTime() + min * 60_000));
  assert.equal((await rpc('dining_pulse')).ok, false);
  await rpc('dining_eat', { mode: 'delivery', dish: '花生汤圆', notify: false });
  const session = state().session!;
  assert.equal(session.segmentEndMinutes, 960);
  await assert.rejects(rpc('dining_pulse', { sessionId: '上一桌' }), /刷新/);
  await rpc('dining_pulse', { sessionId: session.id });
  assert.equal(events[0].type, 'companion.dining.pulse');
  assert.match(events[0].text, /尝下一口/);
  assert.equal(state().session?.pulseCount, 1);
  cfg.quietStart = '15:00';
  cfg.quietEnd = '15:29';
  await tick(28);
  internal.state.sleeping = true;
  await tick(29);
  assert.equal(events.length, 1);
  internal.state.sleeping = false;
  await tick(30);
  assert.equal(state().session?.pulseCount, 2);
  await tick(42);
  await tick(51);
  assert.equal(events.length, 3);
  assert.match(events[2].text, /收桌提醒/);
  assert.equal(state().session?.finishReminded, true);
  await rpc('dining_interact', { joinAs: '小满', action: '一起吃' });
  assert.equal((await rpc('dining_pulse')).ok, false);
});

test('买菜漫游从空冰箱到拎袋回家，摊位、库存、旅拍和双人静默提醒都能衔接', async t => {
  const { dir, rpc, overview, events, tool } = setup(t);
  const name = '晚风生鲜超市';
  await rpc('dining_market_collect_outing', { market: { name, kind: 'supermarket' } });
  const go = await rpc('outing_go', { place: name, companion: '小满' });
  assert.match(go.message, /超市采买[\s\S]*冰箱还空着[\s\S]*companion_dining\(action="shop", ingredients=\[\.\.\.\], marketName="晚风生鲜超市"\)/);
  const trip = readOutingState(dir).session!;
  const at = (min: number) => trip.startedAt + min * 60_000;
  const pulse = (min: number) => evaluateOutingPulse(trip, { now: new Date(at(min)) });
  assert.equal(pulse(24), null);
  assert.match(pulse(25)!.text, /菜篮.*shop/);
  trip.segmentEndMinutes = 0;
  assert.equal(pulse(14), null);
  assert.equal(pulse(15)?.returning, true);
  assert.match(pulse(15)!.text, /购物袋/);
  const wander = await rpc('outing_wander', { spot: '时蔬摊', photoAngle: '青菜上的水珠' });
  assert.match(wander.message, /菜篮[\s\S]*小满.*今晚.*shop/);
  assert.deepEqual((await overview()).activeMarketTrip, {
    tripId: trip.id, placeName: name, companion: '小满', spot: '时蔬摊', startedAt: trip.startedAt,
  });
  await tool({ action: 'shop', ingredients: ['黄瓜'] });
  assert.equal(readPantry(dir).items[0].sourceMarket, name);
  const home = await rpc('outing_home');
  assert.match(home.message, /拎着购物袋[\s\S]*手账[\s\S]*明信片[\s\S]*shop.*冰箱/);
  assert.match(events.at(-1)!.text, /还没入库/);
  assert.equal((await overview()).activeMarketTrip, null);
  const saved = readOutingState(dir).trips[0];
  assert.equal(saved.companion, '小满');
  assert.equal(saved.photos[0].angle, '青菜上的水珠');
  assert.ok(saved.postcard);
  assert.match((await rpc('outing_go', { place: name })).message, /冰箱还有：黄瓜×1/);
});

test('菜单外手填小吃按自定义食材别名补齐吃播与余韵', async t => {
  const { rpc } = setup(t);
  const { ingredient } = await rpc<DiningPanelMethods['dining_ingredient_save'][1]>('dining_ingredient_save', {
    name: '雪花青梨', aliases: ['雪梨球'], group: 'fruit',
  });
  await rpc('outing_go', { place: '摩天轮', companion: '小满', notify: false });
  const { dish, message } = await rpc<OutingDiningBiteResult>('outing_dining_bite', { dish: '雪梨球冰盏' });
  assert.ok(dish.ingredients.includes(ingredient.id));
  assert.match(message, /雪花青梨/);
  assert.ok(dish.eatingMoments.some(m => message.includes(m)));
  assert.ok(dish.aftertaste && message.includes(dish.aftertaste));
});

test('公开图鉴与私房菜按分栏过滤后再分页，编辑公开菜不混入我的私房菜', async t => {
  const { rpc } = setup(t);
  const list = (collection: string, page = 1) => rpc<DiningMenuResult>('dining_menu', { collection, page, pageSize: 12 });
  const initial = await list('public');
  assert.ok(initial.total >= 511);
  assert.equal(initial.dishes.length, 12);
  await rpc('dining_dish_save', { dish: '暖暖蛋饭', ingredients: ['egg', 'rice'] });
  await rpc('dining_dish_save', { dish: initial.dishes[0].id, flavors: ['暖香'] });
  const updatedPublic = await list('public');
  assert.equal(updatedPublic.total, initial.total);
  assert.deepEqual(updatedPublic.dishes.find(d => d.id === initial.dishes[0].id)?.flavors, ['暖香']);
  assert.equal((await list('private')).total, 1);
  const second = await list('public', 2);
  assert.ok(second.dishes.every(d => !initial.dishes.some(first => first.id === d.id)));
});

test('旧饮食槽位自动点亮，关闭时面板、日程、事件、相册和环境均休眠', async t => {
  const { cfg, dir, world, rpc, internal, events } = setup(t);
  writeJsonAtomic(capabilitiesFilePath(dir), { slots: [{ slot: 'dining', provider: 'off', builtinAvailable: false }] });
  const capabilities = readCapabilities(dir);
  const slot = capabilities.slots.find(s => s.slot === 'dining')!;
  assert.equal(slot.builtinTool, 'companion_dining');
  assert.equal(slot.provider, 'builtin');
  cfg.builtinOutingEnabled = false;
  for (const enabled of [true, false]) {
    cfg.builtinDiningEnabled = enabled;
    const { builtinFlags } = await rpc<LifeOverviewPayload>('life_overview');
    assert.equal(builtinFlags?.dining, enabled);
    assert.equal((await rpc<DashboardData>('dashboard')).builtins?.dining, enabled);
    const plan = buildPlanInvitationText({
      targetDate: '2026-12-22', weekday: '周二', pickedDayType: readDayTypes(dir)[0], recentMemories: [],
      recentActuals: [], dueTodos: [], preferences: [], capabilities, builtinFlags,
    });
    const moment = (category: string) => buildSegmentMomentText({
      date: '2026-12-22', nowHm: '12:00', reason: 'advance', capabilities, builtinFlags,
      current: { start: '12:00', end: '13:00', activity: '休息', category, location: '家里' },
    });
    assert.equal(plan.includes('companion_dining(action="menu")'), enabled);
    assert.equal(moment('meal').includes('companion_dining'), enabled);
    assert.doesNotMatch(moment('work'), /companion_dining/);
    assert.equal(!!internal.studioDrawHooks().onImagesSaved, enabled);
  }
  for (const method of ['dining_overview', 'dining_eat', 'dining_ask_finish', 'outing_dining_bite',
    'dining_nearby_markets', 'dining_favorite_market_set', 'dining_market_collect_outing', 'dining_ingredient_save', 'dining_dish_like',
    'dining_add_dish', 'dining_quick_bite']) {
    await assert.rejects(rpc(method), /未开启/);
  }
  await assert.rejects(rpc('asset_bundle_export', { modules: ['dining_custom'] }), /未开启/);
  assert.doesNotMatch(world.envPromptVars()['companion.lifeSummary'], /小灶|companion_dining/);
  assert.equal(existsSync(join(dir, 'dining')), false);
  assert.equal(events.length, 0);
});

test('面板开餐与工具收桌共用钩子，餐毕实录幂等，生活引擎关闭后不再追加', async t => {
  const { cfg, dir, rpc, tool, state, internal } = setup(t);
  await rpc('dining_eat', { mode: 'delivery', dishes: ['番茄炒蛋', '拍黄瓜'], companion: '小满', mealSlot: 'lunch' });
  await tool({ action: 'finish', note: '酸甜正好' });
  const meal = state().meals[0];
  await internal.diningHooks().onFinish!(meal);
  const done = readDayActual(dir, meal.date).done;
  assert.equal(done.length, 1);
  assert.equal(done[0].sourceRef, 'dining:' + meal.id);
  assert.equal(done[0].category, 'meal');
  assert.match(done[0].activity, /午餐.*外卖.*小满/);
  assert.match(done[0].note, /番茄炒蛋.*拍黄瓜.*酸甜正好/);
  cfg.lifeEngineEnabled = false;
  await tool({ action: 'cook', dish: '拍黄瓜' });
  await rpc('dining_finish');
  assert.equal(readDayActual(dir, meal.date).done.length, 1);
});

test('漫游现场按实景快选，双写口味与赴约，投喂解锁彩蛋，不覆盖家中餐桌或漫游离房纸条', async t => {
  const { cfg, dir, events, rpc, state } = setup(t);
  await assert.rejects(rpc('outing_dining_bite'), /出发/);
  await rpc('outing_go', { place: '摩天轮', companion: '小满', notify: false });
  const outing = readOutingState(dir);
  outing.session!.place.geoMeta = { poiTags: ['草莓雪媚娘', '棉花糖'] };
  writeOutingState(dir, outing);
  const picks = (await rpc<OutingOverviewPayload>('outing_overview')).diningQuickPicks!;
  assert.equal(picks[0].source, 'place');
  assert.equal(picks[0].name, '草莓雪媚娘');
  assert.equal(picks.filter(p => p.source === 'menu').length, 6);
  await rpc('dining_wish_add', { dish: '草莓雪媚娘' });
  await rpc('dining_cook', { dish: '拍黄瓜', notify: false });
  const active = state().session!;
  const result = await rpc<OutingDiningBiteResult>('outing_dining_bite', { note: '尝尝这颗' });
  assert.equal(events.at(-1)?.type, 'companion.outing.interact');
  assert.match(events.at(-1)!.text, /鲜莓奶香.*外糯内轻.*糯皮/);
  const text = readOutingState(dir).session!.interactions!.at(-1)!.text;
  assert.match(text, /神隐肉圆/);
  assert.match(text, /草莓大福/);
  assert.equal(result.meal.outingTripId, outing.session!.id);
  assert.equal(state().meals[0].placeName, '摩天轮乐园');
  assert.equal(state().meals[0].mode, 'dine_out');
  assert.equal(state().meals[0].companion, '小满');
  assert.equal(state().session!.id, active.id);
  assert.equal(readRoomState(dir).character.manualSpot, 'away');
  const profile = readDiningProfile(dir);
  assert.equal(profile.wishes[0].mealId, result.meal.id);
  assert.equal(profile.owner.flavorScores['酸甜'], 1);
  assert.deepEqual(profile.owner.flavorScores, profile.companion.flavorScores);
  const count = events.length;
  await rpc('outing_dining_bite', { dish: '棉花糖', mode: 'share', notify: false });
  assert.equal(events.length, count);
  assert.ok(state().unlockedSecrets['secret-wheel']);
  assert.equal(state().meals[0].visitCount, 2);
  cfg.builtinDiningEnabled = false;
  assert.equal((await rpc<OutingOverviewPayload>('outing_overview')).diningQuickPicks, undefined);
});

test('餐桌姿态、暖心格留言与领取通知同步，美食贴纸可移动和撤下', async t => {
  const { dir, tool, rpc, events, state, overview } = setup(t);
  const room = readRoomState(dir);
  room.spots[1].keywords.push('餐桌');
  writeRoomState(dir, room);
  await tool({ action: 'cook', dish: '拍黄瓜' });
  assert.equal(readRoomState(dir).character.manualSpot, room.spots[1].id);
  assert.equal((await rpc<RoomSnapshot>('room_snapshot')).presence.pose, 'eating');
  await tool({ action: 'feed', forOwner: true, note: '记得回来吃呀' });
  const leftover = readPantry(dir).leftovers[0];
  assert.ok(leftover.roomNoteId);
  assert.match(readRoomState(dir).notes.find(n => n.id === leftover.roomNoteId)!.text, /拍黄瓜.*暖心格/);
  await rpc('dining_leftover_claim', { leftoverId: leftover.id });
  assert.equal(events.at(-1)?.type, 'companion.dining.leftover');
  await assert.rejects(rpc('dining_leftover_claim', { leftoverId: leftover.id }), /已领取/);
  const dishId = state().session!.dishes[0].id;
  await rpc('dining_finish');
  assert.equal(readRoomState(dir).character.manualPose, undefined);
  await rpc('dining_dish_set_sticker', { dishId, dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=', placeInRoom: true });
  await rpc('dining_dish_place_room', { dishId, x: 25 });
  const obj = readRoomState(dir).objects.filter(o => o.id === 'dining:' + dishId);
  assert.equal(obj.length, 1);
  assert.equal(obj[0].image?.kind, 'room_asset');
  assert.equal(obj[0].x, 25);
  assert.equal((await overview()).placements[dishId].roomId, 'main');
  await rpc('dining_dish_remove_room', { dishId });
  assert.ok(!readRoomState(dir).objects.some(o => o.id === obj[0].id));
  await assert.rejects(rpc('dining_dish_place_room', { dishId: 'secret-wheel' }), /没有找到/);
});

test('生图图卡与真实回话去重，拍照事件带满桌菜名，沉寂后不收无关回话', async t => {
  const { world, rpc, dir, cfg, photo, state, internal, events } = setup(t);
  cfg.builtinOutingEnabled = false;
  await rpc('dining_eat', { dishes: ['拍黄瓜', '蛋炒饭'], mode: 'delivery' });
  await rpc('dining_interact', { action: '拿出手机', text: '饭前拍一张！' });
  assert.match(events.at(-1)!.text, /companion_draw.*拍黄瓜.*蛋炒饭.*餐桌场景/);
  const record = photo();
  const hooks = internal.studioDrawHooks();
  hooks.onImagesSaved!([record, { ...record, id: 'skip', category: 'chibi' }], { source: 'tool', prompt: record.prompt });
  hooks.onImagesSaved!([record], { source: 'panel', prompt: record.prompt });
  assert.deepEqual(state().session!.photos.map(p => p.id), [record.id]);
  assert.equal(state().session!.interactions.filter(i => i.kind === 'photo').length, 1);
  for (let i = 0; i < 2; i++) {
    world.outputTap().onEvent({
      type: 'response.output_text.delta', delta: '【笑】好香呀！', sequence_number: i, item_id: 'dining-' + i,
      output_index: 0, content_index: 0, logprobs: [],
    });
    world.onTurnEnded();
  }
  const s = state().session!;
  assert.equal(s.interactions.filter(i => i.by === 'companion' && i.text === '好香呀！').length, 1);
  recordDiningSpeech(dir, ['无关闲聊'], Date.now() + 13 * 60_000, s.startedAt);
  assert.equal(state().session!.interactions.length, s.interactions.length);
  await rpc('dining_interact', { galleryId: record.id, text: '这张真好看' });
  assert.equal(state().session!.interactions.at(-1)?.galleryId, record.id);
  await rpc('dining_ask_finish');
  assert.match(events.at(-1)!.text, /companion_dining\(action="finish"\).*note.*postcard.*rating\(1-5\).*profile/);
  assert.match(events.at(-1)!.text, /一起翻看.*第一人称.*「你」/);
  assert.equal(state().session!.id, s.id);
  assert.equal(state().meals.length, 0);
  await rpc('dining_finish');
  assert.equal(state().meals[0].photos[0].id, record.id);
});

test('批量绑定、封面与解绑跨越活跃和归档，月历、回忆册、纪念墙使用同一份食记', async t => {
  const { dir, cfg, rpc, state, photo } = setup(t);
  const a = photo();
  const b = photo();
  const c = photo();
  await rpc('dining_eat', { dishes: ['蛋炒饭', '拍黄瓜', '番茄炒蛋', '双皮奶'], mode: 'delivery', companion: '小满' });
  const sessionId = state().session!.id;
  const bind = (args: object) => rpc('dining_meal_bind_photo', args);
  await assert.rejects(bind({ sessionId, galleryIds: [a.id, 'missing'] }), /相册/);
  assert.equal(state().session!.photos.length, 0);
  await bind({ sessionId, galleryIds: [a.id, b.id, a.id] });
  await bind({ sessionId, galleryId: b.id, setCover: true });
  assert.deepEqual(state().session!.photos.map(p => p.id), [b.id, a.id]);
  await bind({ sessionId, clearCover: true });
  await rpc('dining_finish', { postcard: '一桌<春光>' });
  const { date, id: mealId } = state().meals[0];
  assert.equal(state().meals[0].coverHidden, true);
  await bind({ mealId, galleryId: c.id });
  await bind({ mealId, galleryId: c.id, setCover: true });
  await bind({ mealId, galleryId: b.id, unbind: true });
  assert.equal(readGalleryImageDataUrl(dir, b.id).ok, true);
  assert.deepEqual(state().meals[0].photos.map(p => p.id), [c.id, a.id]);
  const month = date.slice(0, 7);
  writeJsonAtomic(join(dir, 'life', 'statutory-holidays.json'), {
    [date.slice(0, 4)]: { fetchedAt: new Date().toISOString(), source: 'holiday-cn', days: {} },
  });
  const calendar = await rpc<CalendarMonthPayload>('calendar_month', month);
  const day = calendar.days.find(d => d.date === date)!;
  assert.equal(day.diningCount, 1);
  assert.deepEqual(day.diningSummary, ['蛋炒饭', '拍黄瓜', '番茄炒蛋']);
  assert.deepEqual((await rpc<CalendarDayDetailPayload>('calendar_day', date)).meals, state().meals);
  for (const format of ['html', 'markdown']) {
    const book = await rpc<MonthBookExportResult>('calendar_export_month_book', month, format);
    assert.match(book.content, /当日食记/);
    assert.match(book.content, /外卖.*小满.*蛋炒饭/);
    assert.match(book.content, format === 'html' ? /一桌&lt;春光&gt;/ : /一桌<春光>/);
    assert.match(book.content, format === 'html' ? /data:image\/png/ : /!\[餐桌配图\]/);
  }
  for (let i = 0; i < 2; i++) await rpc('dining_meal_promote_milestone', { mealId });
  const cards = readMilestones(dir).filter(card => card.id === 'dining:' + mealId);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].coverGalleryId, c.id);
  assert.match(cards[0].companionNote!, /春光/);
  await rpc('dining_meal_star', { mealId });
  assert.equal(state().meals[0].starred, true);
  cfg.builtinDiningEnabled = false;
  assert.equal((await rpc<CalendarDayDetailPayload>('calendar_day', date)).meals, undefined);
  assert.doesNotMatch((await rpc<MonthBookExportResult>('calendar_export_month_book', month, 'markdown')).content, /当日食记/);
  cfg.builtinDiningEnabled = true;
  await rpc('dining_meal_delete', { mealId });
  assert.equal(state().meals.length, 0);
});

test('只读菜单筛选和摇签不写盘，彩蛋图鉴仅公开三项线索，解锁才显示配方', async t => {
  const { rpc, overview, dir, world } = setup(t);
  const panel = world.webUi().panels!.find(p => p.id === 'life')!;
  for (const name of ['dining_overview', 'dining_menu', 'dining_roll']) assert.ok(panel.getMethods?.includes(name));
  const data = await overview();
  assert.equal(data.secretCatalog.length, SECRET_DISHES.length);
  for (const d of SECRET_DISHES) {
    const entry = data.secretCatalog.find(s => s.id === d.id)!;
    assert.deepEqual(Object.keys(entry).sort(), ['clue', 'group', 'id']);
    assert.equal(JSON.stringify(data).includes(d.name), false);
  }
  assert.equal((await rpc<DiningMenuResult>('dining_menu', { category: 'secret' })).total, 0);
  const roll = await rpc<DiningRollResult>('dining_roll');
  assert.deepEqual(roll.picks.map(p => p.mode), ['cook', 'delivery', 'dine_out']);
  const first = data.dishes[0];
  const menu = await rpc<DiningMenuResult>('dining_menu', {
    cuisine: first.cuisine, mealSlot: first.mealSlots[0], category: first.category, temp: first.temp,
    flavor: first.flavors[0], query: first.name, pageSize: 1,
  });
  assert.equal(menu.dishes[0].id, first.id);
  assert.equal(existsSync(join(dir, 'dining')), false);
  await rpc('dining_eat', { dish: '草莓雪媚娘', mode: 'delivery' });
  await rpc('dining_feed', { dish: '草莓雪媚娘' });
  assert.ok((await overview()).secretCatalog.some(d => d.id === 'secret-mochi' && 'ingredients' in d));
  await rpc('dining_dish_place_room', { dishId: 'secret-mochi' });
  assert.ok((await overview()).placements['secret-mochi']);
});

test('采购、分步下厨、留饭与乱炖共享小灶服务，错误输入不写入或误通知', async t => {
  const { cfg, rpc, dir, events, state } = setup(t);
  cfg.diningCookPace = 'guided';
  await rpc('dining_shop', { ingredientId: 'egg' });
  const itemId = readPantry(dir).items[0].id;
  await rpc('dining_pantry_remove', { itemId });
  assert.equal(readPantry(dir).items.length, 0);
  await rpc('dining_shop', { dish: '拍黄瓜' });
  const menu = await rpc<DiningMenuResult>('dining_menu', { inFridge: true });
  assert.ok(menu.dishes.some(d => d.name === '拍黄瓜'));
  await rpc('dining_cook', { dish: '拍黄瓜', step: 'prep', notify: false });
  assert.equal((await rpc('dining_cook', { step: 'plate' })).ok, false);
  assert.equal(events.length, 0);
  for (const step of ['heat', 'season', 'plate']) await rpc('dining_cook', { step });
  assert.equal(state().session?.stage, 'dining');
  await rpc('dining_interact', { kind: 'leftover', text: '留到晚上' });
  assert.equal(events.at(-1)?.type, 'companion.dining.leftover');
  await rpc('dining_finish');
  await rpc('dining_eat', { mode: 'leftover', leftoverId: readPantry(dir).leftovers[0].id });
  assert.equal(state().session?.mode, 'leftover');
  await rpc('dining_finish');
  await rpc('dining_cook', { ingredients: ['egg', 'rice'] });
  assert.deepEqual(state().session?.usedIngredients, ['egg', 'rice']);
});

test('迁移私房菜时按接收端的彩蛋解锁记录过滤标签', async t => {
  const a = setup(t);
  const b = setup(t);
  const unlock = async (user: ReturnType<typeof setup>) => {
    await user.tool({ action: 'cook', ingredients: ['胡萝卜', '牛肉', '青菜'] });
    await user.tool({ action: 'finish' });
  };
  await unlock(a);
  const tags = ['两人一起', a.state().unlockedSecrets['secret-bunny'].dishName];
  await a.rpc('dining_dish_save', { dish: '胡萝卜小碗', ingredients: ['carrot'], tags });
  assert.deepEqual(readCustomDishes(a.dir).custom[0].tags, tags);
  const bundle = exportAssetBundle(a.dir, ['dining_custom']);
  importAssetBundle(b.dir, bundle, 'merge');
  assert.deepEqual(readCustomDishes(b.dir).custom[0].tags, ['两人一起']);
  await unlock(b);
  assert.deepEqual(readCustomDishes(b.dir).custom[0].tags, ['两人一起']);
  importAssetBundle(b.dir, bundle, 'overwrite');
  assert.deepEqual(readCustomDishes(b.dir).custom[0].tags, tags);
});

test('私房菜与双人口味跨实例迁移，合并和覆盖均不携带食记、会话、常吃轨迹与互动', async t => {
  const a = setup(t);
  const b = setup(t);
  await a.rpc('dining_dish_save', { dish: '暖暖蛋饭', ingredients: ['egg', 'rice'], flavors: ['鲜香'] });
  await a.rpc('dining_profile_update', { owner: { likes: ['清甜'], dislikes: ['辣'] }, companion: { likes: ['酸'] } });
  await a.rpc('dining_wish_add', { dish: '暖暖蛋饭' });
  await a.rpc('dining_cook', { dish: '暖暖蛋饭' });
  await a.rpc('dining_interact', { text: '私密对话' });
  await a.rpc('dining_finish', { postcard: '私密寄语' });
  await a.rpc('dining_cook', { dish: '拍黄瓜', note: '私密开场' });
  const bundle = exportAssetBundle(a.dir, ['dining_custom']);
  const json = JSON.stringify(bundle);
  assert.doesNotMatch(json, /私密|meals|session|interactions|mealId|flavorScores|unlockedSecrets/);
  assert.equal(json.includes(a.state().meals[0].id), false);
  assert.equal(json.includes(a.state().session!.id), false);
  await b.rpc('dining_profile_update', { target: 'owner', likes: ['咸鲜'] });
  await b.rpc('dining_dish_save', { dish: '原来的菜', ingredients: ['egg'] });
  await b.rpc('dining_eat', { dish: '番茄炒蛋', mode: 'delivery' });
  await b.rpc('dining_finish', { note: '本机食记' });
  await b.rpc('dining_cook', { dish: '拍黄瓜' });
  const before = b.state();
  const scores = readDiningProfile(b.dir).owner.flavorScores;
  for (const mode of ['merge', 'overwrite'] as const) {
    const result = importAssetBundle(b.dir, JSON.parse(json), mode);
    assert.ok(result.summary.dining_custom);
    assert.deepEqual(b.state(), before);
    assert.equal(readCustomDishes(b.dir).custom.length, mode === 'merge' ? 2 : 1);
    const profile = readDiningProfile(b.dir);
    assert.deepEqual(profile.owner.likes, mode === 'merge' ? ['咸鲜', '清甜'] : ['清甜']);
    assert.deepEqual(profile.owner.dislikes, ['辣']);
    assert.deepEqual(profile.owner.flavorScores, scores);
    assert.deepEqual(profile.companion.likes, ['酸']);
    assert.equal(profile.wishes[0].dishName, '暖暖蛋饭');
    assert.equal(profile.wishes[0].mealId, undefined);
  }
  const wishId = readDiningProfile(b.dir).wishes[0].id;
  await b.rpc('dining_wish_toggle', { wishId, done: false });
  assert.equal(readDiningProfile(b.dir).wishes[0].done, false);
  await b.rpc('dining_wish_delete', { wishId });
  assert.equal(readDiningProfile(b.dir).wishes.length, 0);
  await b.rpc('dining_dish_delete', { dishId: readCustomDishes(b.dir).custom[0].id });
  assert.equal(readCustomDishes(b.dir).custom.length, 0);
});

test('汤圆按菜名优先，喜欢、想吃、食迹和冰箱筛选可叠加并先排序再分页', async t => {
  const { rpc, overview } = setup(t);
  const menu = (input: object) => rpc<DiningMenuResult>('dining_menu', input);
  const tangyuan = (await menu({ query: '汤圆' })).dishes;
  assert.ok(tangyuan.length > 3);
  assert.ok(tangyuan.slice(0, 3).every(d => d.name.includes('汤圆')));
  const other = tangyuan.find(d => !d.name.includes('汤圆'))!;
  await rpc('dining_dish_like', { dishId: other.id, target: 'companion', liked: true });
  for (const rating of [3, 5]) {
    await rpc('dining_eat', { dish: other.id, mode: 'delivery' });
    await rpc('dining_finish', { rating });
  }
  const first = await menu({ keyword: '汤圆', sort: 'most_eaten', pageSize: 3 });
  assert.ok(first.dishes.every(d => d.name.includes('汤圆')));
  assert.equal((await menu({ sort: 'most_eaten', pageSize: 1 })).dishes[0].id, other.id);
  assert.equal((await menu({ sort: 'top_rated', pageSize: 1 })).dishes[0].id, other.id);
  const tried = await menu({ status: 'tried' });
  assert.equal(tried.total, 1);
  const stats = tried.dishStats[other.id];
  assert.deepEqual(stats, tried.dishes[0].dishStats);
  assert.equal(stats.eatCount, 2);
  assert.equal(stats.avgRating, 4);
  assert.equal(stats.lastEatenAt, (await overview()).meals[0].endedAt);
  assert.ok(stats.likedByCompanion && !stats.likedByOwner);
  assert.equal((await menu({ status: 'liked' })).total, 1);
  await rpc('dining_dish_like', { dishId: other.id, target: 'companion' });
  assert.equal((await menu({ status: 'liked' })).total, 0);
  await rpc('dining_wish_add', { dish: '黑芝麻汤圆' });
  const filter = { category: 'dessert', ingredient: '糯米粉', tasteAxis: 'sweet', temp: '热', status: 'wished' };
  assert.equal((await menu(filter)).dishes[0].name, '黑芝麻汤圆');
  assert.equal((await menu({ ...filter, inFridge: true })).total, 0);
  await rpc('dining_shop', { dish: '黑芝麻汤圆' });
  assert.equal((await menu({ ...filter, inFridge: true })).total, 1);
  assert.equal((await menu({ sort: 'fridge_ready' })).dishes[0].missing.length, 0);
  assert.equal((await menu({ query: '三文鱼', ingredient: 'salmon' })).total, 2);
  assert.ok((await menu({ sort: 'match', status: 'untried' })).dishes.every((d, i, a) =>
    !d.dishStats.eatCount && (!i || d.dishStats.matchScore <= a[i - 1].dishStats.matchScore)));
});

test('双人十维雷达从收藏、评分和忌口学习，接受度按轴微调，三签和整桌按人匹配', async t => {
  const { rpc, overview } = setup(t);
  const initial = await overview();
  assert.deepEqual(Object.keys(initial.radars.owner.scores), [...TASTE_AXES]);
  assert.ok(Object.values(initial.radars.owner.scores).every(n => n === 50));
  const spicy = (await rpc<DiningMenuResult>('dining_menu', { query: '麻婆豆腐' })).dishes[0];
  await rpc('dining_dish_like', { dishId: spicy.id });
  const liked = await overview();
  assert.ok(liked.radars.owner.scores.spicy > 50);
  assert.equal(liked.radars.companion.scores.spicy, 50);
  await rpc('dining_eat', { dish: spicy.id, mode: 'delivery' });
  await rpc('dining_finish', { rating: 5 });
  const eaten = await overview();
  const learned = computeTasteRadar(eaten.profile.companion, eaten.meals, [spicy]);
  assert.ok(learned.scores.numbing > 50);
  assert.deepEqual(learned, eaten.radars.companion);
  await rpc('dining_profile_update', {
    owner: { likes: ['麻辣'], dislikes: ['甜'], axisAcceptance: { spicy: 99, sweet: 100 } },
    companion: { likes: ['甜'], dislikes: ['辣'], axisAcceptance: { sweet: 100 } },
  });
  await rpc('dining_profile_update', { target: 'owner', axisAcceptance: { sour: 85 } });
  await assert.rejects(rpc('dining_profile_update', { axisAcceptance: { sour: 101 } }), /接受度/);
  const { radars } = await overview();
  assert.equal(radars.owner.scores.spicy, 99);
  assert.equal(radars.owner.scores.sweet, 0);
  assert.equal(radars.owner.scores.sour, 85);
  assert.equal(radars.companion.scores.spicy, 0);
  assert.equal(radars.companion.scores.sweet, 100);
  assert.match(radars.owner.summary, /香辣/);
  for (const forWho of ['owner', 'companion', 'both'] as const) {
    const roll = await rpc<DiningRollResult>('dining_roll', { forWho, mealSlot: 'dinner' });
    assert.equal(roll.picks.length, 3);
    assert.ok(roll.combos.length >= 2);
    const used = new Set<string>();
    for (const { dish, matchScore: score, reason } of roll.picks) {
      assert.equal(score, matchScore(dish, radars, forWho));
      assert.ok(reason.includes('契合'));
    }
    for (const combo of roll.combos) {
      assert.ok(combo.dishes.length >= 2 && combo.dishes.length <= 6 && combo.reason);
      assert.equal(combo.matchScore, Math.round(combo.dishes.reduce((sum, d) => sum + matchScore(d, radars, forWho), 0) / combo.dishes.length));
      for (const dish of combo.dishes) {
        assert.ok(!used.has(dish.id));
        used.add(dish.id);
      }
    }
    const all = [...roll.picks.map(p => p.dish), ...roll.combos.flatMap(c => c.dishes)];
    assert.ok(all.every(d => d.id !== spicy.id && !d.secret));
    if (forWho !== 'owner') assert.ok(all.every(d => d.tasteScores.spicy === 0));
    if (forWho !== 'companion') assert.ok(all.every(d => d.tasteScores.sweet < 3));
  }
});

test('餐中加菜先校验整批和总数，再扣料，顺手投喂独立归档且不打断原餐桌', async t => {
  const { rpc, state, dir, events, tool } = setup(t);
  const extra = ['麻婆豆腐', '清蒸鲈鱼', '酸辣土豆丝'];
  assert.equal((await rpc('dining_add_dish', { dish: extra[0] })).ok, false);
  await rpc('dining_shop', { dishes: extra });
  const start = await rpc('dining_cook', { dishes: ['拍黄瓜', '番茄炒蛋'], notify: false });
  const sessionId = start.session!.id;
  const before = readPantry(dir);
  for (const dishes of [[extra[0], '拍黄瓜'], [...extra, '蛋炒饭'], ['未知菜品'], [extra[0], extra[0]]]) {
    assert.equal((await rpc('dining_add_dish', { sessionId, dishes })).ok, false);
    assert.deepEqual(readPantry(dir), before);
    assert.deepEqual(state().session, start.session);
  }
  assert.equal(events.length, 0);
  const added = await rpc('dining_add_dish', { sessionId, dishes: extra });
  assert.match(added.message, /加菜上桌.*麻婆豆腐/);
  assert.equal(added.session?.dishes.length, 5);
  assert.equal(readPantry(dir).items.length, 0);
  assert.equal(events.at(-1)?.type, 'companion.dining.meal');
  assert.match(String(await tool({ action: 'cook', dish: '蛋炒饭' })), /加菜上桌.*装盘/);
  const table = state().session;
  assert.equal(table?.dishes.length, 6);
  assert.equal((await rpc('dining_add_dish', { dish: '黑芝麻汤圆' })).ok, false);
  const bite = await rpc('dining_quick_bite', { ingredientId: 'blueberry', note: '第一口给你' });
  assert.ok(bite.ok && bite.delivered && bite.meal?.quickBite);
  assert.match(events.at(-1)!.text, /顺手投喂.*蓝莓.*第一口给你/);
  assert.equal(events.at(-1)?.type, 'companion.dining.interact');
  assert.deepEqual(state().session, table);
  assert.equal(state().meals[0].id, bite.meal.id);
  await rpc('dining_finish', { notify: false });
  assert.equal(state().meals[0].dishes.length, 6);
  const snack = await rpc('dining_quick_bite', { dish: 'dish-黑芝麻汤圆', notify: false });
  assert.equal(snack.meal?.dishes[0].name, '黑芝麻汤圆');
  assert.equal(snack.delivered, false);
  assert.equal(state().session, null);
  assert.equal((await rpc('dining_quick_bite', { dish: SECRET_DISHES[0].id })).ok, false);
});

test('自定义食材支持别名、改名、引用保护和跨实例迁移，随菜谱带走收藏与接受度', async t => {
  const a = setup(t);
  const b = setup(t);
  const saved = await a.rpc<{ ingredient: Ingredient }>('dining_ingredient_save', {
    name: '松子仁', aliases: ['松仁'], group: 'flavor', defaultZone: 'pantry',
  });
  const id = saved.ingredient.id;
  assert.ok(existsSync(join(a.dir, 'dining', 'custom-ingredients.json')));
  assert.equal((await a.overview()).ingredients.length, 118);
  await assert.rejects(a.rpc('dining_ingredient_save', { name: '松仁', group: 'veg' }), /重名/);
  await assert.rejects(a.rpc('dining_ingredient_delete', { ingredientId: 'egg' }), /自定义/);
  await a.rpc('dining_shop', { ingredients: ['松仁'] });
  await a.rpc('dining_ingredient_save', { id, name: '东北松子' });
  const item = readPantry(a.dir).items[0];
  assert.equal(item.name, '东北松子');
  assert.equal(item.zone, 'pantry');
  assert.equal(item.ingredientId, id);
  await assert.rejects(a.rpc('dining_ingredient_delete', { ingredientId: id }), /库存/);
  await a.rpc('dining_dish_save', { dish: '松仁小碗', ingredients: ['松仁', '玉米'] });
  const dish = readCustomDishes(a.dir).custom[0];
  assert.ok(dish.steps[0].includes('东北松子'));
  await a.rpc('dining_cook', { dish: dish.id });
  assert.equal(readPantry(a.dir).items.length, 0);
  await assert.rejects(a.rpc('dining_ingredient_delete', { ingredientId: id }), /菜谱/);
  await a.rpc('dining_dish_like', { dishId: dish.id, target: 'companion' });
  await a.rpc('dining_profile_update', { axisAcceptance: { rich: 75 } });
  const bundle = exportAssetBundle(a.dir, ['dining_custom']);
  for (const mode of ['merge', 'overwrite'] as const) {
    importAssetBundle(b.dir, JSON.parse(JSON.stringify(bundle)), mode);
    assert.deepEqual(readCustomIngredients(b.dir), readCustomIngredients(a.dir));
    assert.deepEqual(readCustomDishes(b.dir).custom[0], dish);
    const imported = await b.overview();
    assert.deepEqual(imported.profile.companion.favoriteDishIds, [dish.id]);
    assert.equal(imported.radars.owner.scores.rich, 75);
    assert.equal(imported.session, null);
  }
  await b.rpc('dining_dish_delete', { dishId: dish.id });
  assert.deepEqual(readDiningProfile(b.dir).companion.favoriteDishIds, []);
  await b.rpc('dining_ingredient_delete', { ingredientId: id });
  assert.equal((await b.overview()).ingredients.length, 117);
  assert.equal(readCustomIngredients(a.dir).length, 1);
});

test('附近菜场只读查询复用高德坐标和密钥，收藏后优先采购，通知仅在实际买到时发送', async t => {
  const { cfg, world, rpc, dir, overview, events, tool } = setup(t);
  const methods = world.webUi().panels!.find(p => p.id === 'life')!.getMethods!;
  assert.ok(methods.includes('dining_nearby_markets'));
  assert.ok(!methods.includes('dining_favorite_market_set'));
  const key = crypto.randomUUID().replaceAll('-', '');
  saveOutingAmapKey(dir, key);
  const photo = 'https://store.is.autonavi.com/market.jpg';
  const anchor = { latitude: 31.23, longitude: 121.47 };
  const gcj = toGcj02(anchor);
  const location = gcj.longitude.toFixed(6) + ',' + gcj.latitude.toFixed(6);
  const calls: Array<{ url: URL; redirect?: string }> = [];
  t.mock.method(globalThis, 'fetch', async (input: string, init?: RequestInit) => {
    calls.push({ url: new URL(input), redirect: init?.redirect });
    const base = { id: 'M1', name: '河畔农贸市场', location, address: '河畔路8号', typecode: '060700',
      biz_ext: { rating: 4.7, opentime_today: '06:00-20:00' }, photos: [{ url: photo }, { url: 'http://127.0.0.1/test' }] };
    return Response.json({ status: '1', pois: [
      base, { ...base, id: 'M2', name: '菜场二店', address: '路'.repeat(250) + key },
      { ...base, id: 'M3', name: '菜场三店', photos: [{ url: photo + '?key=' + key }] },
      { ...base, id: 'M4', name: '普通公园', typecode: '110000' },
      { ...base, id: 'M5', name: '圆角面包房', typecode: '050800' },
    ] });
  });
  const search = () => rpc<DiningNearbyMarketsResult>('dining_nearby_markets', { ...anchor, radiusKm: 2, amapKey: 'ignored' });
  assert.equal((await search()).ok, false);
  cfg.outingNearbyEnabled = true;
  cfg.diningNearbyMarketEnabled = false;
  assert.equal((await search()).ok, false);
  assert.equal(calls.length, 0);
  cfg.diningNearbyMarketEnabled = true;
  const result = await search();
  assert.equal(result.provider, 'amap');
  assert.equal(result.markets.length, 2);
  assert.equal(JSON.stringify(result).includes(key), false);
  const params = calls[0].url.searchParams;
  assert.ok(params.get('key') === key);
  assert.equal(calls[0].redirect, 'error');
  assert.equal(params.get('location'), location);
  assert.equal(params.get('radius'), '2000');
  assert.equal(params.get('types'), '060400|060700|060100|060200|050800');
  for (const word of ['农贸市场', '菜市场', '生鲜超市', '综合超市', '水果店', '烘焙', '甜品']) {
    assert.ok(params.get('keywords')?.includes(word));
  }
  assert.ok((await search()).cached);
  assert.equal(calls.length, 1);
  assert.equal(existsSync(join(dir, 'dining')), false);
  const market = result.markets[0];
  assert.equal(market.name, '河畔农贸市场');
  assert.equal(market.address, '河畔路8号');
  assert.equal(market.businessHours, '06:00-20:00');
  assert.equal(market.rating, '4.7');
  assert.ok(market.distanceM! < 2);
  assert.deepEqual(market.photos, [photo]);
  const favorite = { ...market, name: '桥头生鲜超市', sceneRef: '早市的暖灯' };
  await rpc('dining_favorite_market_set', { market: { ...favorite, photos: [photo, 'https://amap.com.example.org/img'], key } });
  const pantry = readPantry(dir);
  assert.deepEqual(pantry.favoriteMarket, favorite);
  assert.equal(refreshMarket(pantry, '2026-12-22', 'cold', '晴').name, favorite.name);
  assert.equal((await overview()).market.name, favorite.name);
  assert.match(String(await tool({ action: 'fridge' })), /桥头生鲜超市/);
  await rpc('dining_shop', { ingredientId: 'tomato' });
  await rpc('dining_shop', { ingredientId: 'egg', notify: false });
  const noPurchase = await rpc('dining_shop', { dish: '番茄炒蛋', notify: true });
  assert.equal(noPurchase.delivered, false);
  assert.equal(events.length, 0);
  await assert.rejects(rpc('dining_shop', { ingredientId: 'egg', tripMode: 'invalid', notify: true }), /菜场/);
  const trip = await rpc('dining_shop', { ingredients: ['牛奶', '蓝莓'], tripMode: 'companion', note: '记得挑甜的', notify: true });
  assert.ok(trip.ok && trip.delivered);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'companion.dining.shop');
  assert.equal(events[0].text, trip.message);
  assert.match(trip.message, /^【朝暮温 · 逛菜场买菜】你拎着.*桥头生鲜超市/);
  for (const word of ['06:00-20:00', '牛奶、蓝莓', '记得挑甜的', '早市的暖灯']) assert.ok(trip.message.includes(word));
  assert.ok(readPantry(dir).items.every(i => i.sourceMarket === favorite.name));
  const other = await rpc('dining_shop', { ingredientId: 'apple', tripMode: 'together', marketName: '街角水果店', notify: true });
  assert.match(other.message, /我们一起逛了街角水果店/);
  assert.doesNotMatch(other.message, /早市的暖灯|06:00-20:00/);
  assert.equal(readPantry(dir).items.at(-1)?.sourceMarket, '街角水果店');
  assert.equal((await overview()).market.name, favorite.name);
  assert.ok(!JSON.stringify([events, readPantry(dir)]).includes(key));
  await rpc('dining_favorite_market_set', { market: null });
  assert.equal(readPantry(dir).favoriteMarket, undefined);
  const cached = await rpc('dining_shop', { ingredientId: 'rice', marketName: market.name, notify: true });
  assert.match(cached.message, /河畔农贸市场[\s\S]*06:00-20:00/);
  assert.doesNotMatch(cached.message, /早市的暖灯/);
  const resultPlace = await rpc<DiningPanelMethods['dining_market_collect_outing'][1]>('dining_market_collect_outing', { market });
  assert.equal(resultPlace.place.geoMeta?.providerId, market.id);
  assert.equal(resultPlace.place.geoMeta?.distanceM, market.distanceM);
  assert.ok(Number.isFinite(resultPlace.place.geoMeta?.latitude));
  assert.deepEqual(resultPlace.place.hours, { open: '06:00', close: '20:00' });
  assert.ok(!JSON.stringify(resultPlace).includes(key));
});

test('无缓存收录买菜地点保留实景与场景，按同名或同编号更新并同步冰箱', async t => {
  const { rpc, overview, tool } = setup(t);
  const photo = 'https://store.is.autonavi.com/shelf.jpg';
  const market = { id: 'amap/F1', name: '巷口水果店', address: '沿河路8号', businessHours: '09:00-21:00',
    photos: [photo, 'http://127.0.0.1/test'], sceneRef: '水果摊' };
  const collect = (input: object) => rpc<DiningPanelMethods['dining_market_collect_outing'][1]>('dining_market_collect_outing', { market: input });
  const { ok, place, alreadySaved } = await collect(market);
  assert.ok(ok && !alreadySaved);
  assert.equal(place.usage, 'market');
  assert.equal(place.theme, 'street');
  assert.equal(place.customThemeLabel, '买菜与生鲜');
  assert.ok(place.spots.includes('现切水果角'));
  assert.equal(place.sceneName, market.sceneRef);
  assert.deepEqual(place.geoMeta?.photos, [{ url: photo }]);
  const name = '巷口新鲜水果店';
  assert.equal((await collect({ name: market.name, businessHours: '08:00-20:00' })).alreadySaved, true);
  const updated = await collect({ name, id: market.id });
  assert.equal(updated.place.id, place.id);
  assert.equal(updated.alreadySaved, true);
  assert.deepEqual(updated.place.hours, { open: '08:00', close: '20:00' });
  assert.deepEqual((await overview()).savedMarkets, [{
    id: place.id, name, address: market.address, businessHours: '08:00-20:00', sceneName: market.sceneRef, photos: [photo],
  }]);
  assert.match(String(await tool({ action: 'fridge' })), /已收录买菜地点：巷口新鲜水果店.*companion_outing/);
  const bakery = await collect({ name: '云朵小屋', kind: 'bakery' });
  assert.ok(bakery.place.spots.includes('现烤面包架'));
  const builtin = await collect({ name: '老街早市', businessHours: '07:00-12:00' });
  assert.equal(builtin.place.usage, 'market');
  assert.equal((await collect({ name: '老街早市' })).place.id, builtin.place.id);
  await assert.rejects(collect({ name: ' ' }), /名称/);
});

test('高德异常时只向 Overpass 发预设标签和坐标，无结果再以 Nominatim 限域兜底', async t => {
  const { dir } = setup(t);
  const key = crypto.randomUUID().replaceAll('-', '');
  const point = { latitude: 30.25, longitude: 120.15 };
  const calls: Array<{ url: URL; body: string }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const body = String(init?.body ?? '');
    calls.push({ url, body });
    if (url.hostname === 'restapi.amap.com') throw new Error(String(input));
    if (init?.method === 'POST') {
      const data = new URLSearchParams(body).get('data')!;
      return Response.json({ elements: data.includes('supermarket') ? [
        { type: 'way', id: 123, center: { lat: 30.251, lon: 120.151 },
          tags: { shop: 'supermarket', name: '巷口生鲜', 'addr:street': '桂花巷', opening_hours: '08:00-21:00' } },
        { type: 'node', id: 124, lat: 30.25, lon: 120.15, tags: { shop: 'clothes', name: '衣服店' } },
      ] : [] });
    }
    return Response.json([{ osm_type: 'node', osm_id: 99, category: 'shop', type: 'bakery', name: '树下烘焙',
      display_name: '树下烘焙, 湖滨路', lat: '30.25', lon: '120.15', extratags: { opening_hours: '09:00-19:00' } }]);
  };
  const options = { ...point, dataDir: dir, fetchImpl, outingNearbyEnabled: true };
  const first = await searchNearbyMarkets({ ...options, kind: 'supermarket', query: '巷口', amapKey: key });
  assert.equal(first.provider, 'overpass');
  assert.equal(first.markets.length, 1);
  assert.equal(first.markets[0].address, '桂花巷');
  assert.equal(first.markets[0].businessHours, '08:00-21:00');
  assert.deepEqual(first.markets[0].photos, []);
  assert.ok(first.markets[0].distanceM! > 0);
  const query = new URLSearchParams(calls[1].body).get('data')!;
  assert.match(query, /supermarket/);
  assert.doesNotMatch(query, /巷口|bakery/);
  const second = await searchNearbyMarkets({ ...options, kind: 'bakery' });
  assert.equal(second.provider, 'nominatim');
  assert.equal(second.markets[0].name, '树下烘焙');
  assert.equal(second.markets[0].businessHours, '09:00-19:00');
  assert.equal(calls.at(-1)?.url.searchParams.get('bounded'), '1');
  assert.equal(calls.at(-1)?.url.searchParams.get('q'), '烘焙');
  assert.ok(!JSON.stringify([first, second, calls.slice(1)]).includes(key));
  assert.equal(existsSync(join(dir, 'dining')), false);
});

test('无需开餐也能单独给伴侣留饭：支持通知/静悄悄、小房间纸条、可选扣料、上下文露菜名与收回清理', async t => {
  const { dir, rpc, tool, events, state } = setup(t);
  // 1. 静悄悄放一份自由手填的圣诞点心进冰箱，不推送通知，顺手在小房间留一张主人便利贴。
  const beforeEvents = events.length;
  const first = await rpc<{ ok: boolean; leftover: { id: string; roomNoteId?: string }; delivered: boolean; message: string }>(
    'dining_leftover_add',
    { dish: '圣诞草莓树根蛋糕', note: '圣诞快乐呀，醒来热杯奶配着吃~', notify: false, leaveRoomNote: true },
  );
  assert.equal(first.ok, true);
  assert.equal(first.delivered, false);
  assert.equal(events.length, beforeEvents);
  assert.match(first.message, /静悄悄/);
  assert.equal(state().session, null);
  assert.ok(first.leftover.roomNoteId);
  const ownerNote = readRoomState(dir).notes.find(n => n.id === first.leftover.roomNoteId);
  assert.equal(ownerNote?.by, 'owner');
  assert.match(ownerNote!.text, /圣诞草莓树根蛋糕.*暖心格/);
  assert.equal(buildDiningEnvLine(dir), '小灶：主人留饭「圣诞草莓树根蛋糕」');

  // 2. 买一份番茄和鸡蛋，开启扣库存再单独留一份食谱菜并顺便通知她。
  await rpc('dining_shop', { ingredients: ['番茄', '鸡蛋'] });
  assert.equal(readPantry(dir).items.length, 2);
  const second = await rpc<{ ok: boolean; leftover: { id: string; roomNoteId?: string }; delivered: boolean }>(
    'dining_leftover_add',
    { dish: '番茄炒蛋', note: '提前给你炒好啦', notify: true, consumePantry: true, leaveRoomNote: false },
  );
  assert.equal(second.ok, true);
  assert.equal(second.delivered, true);
  assert.equal(second.leftover.roomNoteId, undefined);
  assert.equal(readPantry(dir).items.length, 0);
  assert.equal(events.at(-1)?.type, 'companion.dining.leftover');
  assert.match(events.at(-1)!.text, /番茄炒蛋.*mode="leftover"/s);
  assert.equal(buildDiningEnvLine(dir), '小灶：主人留饭「番茄炒蛋」等2份');

  // 3. 未解锁彩蛋不可借单独留饭绕过。
  await assert.rejects(rpc('dining_leftover_add', { dish: SECRET_DISHES[0].name }), /没有找到/);

  // 4. 伴侣可以直接热走其中一份吃掉并记食记。
  const eatRes = await tool({ action: 'eat', mode: 'leftover', dish: '番茄炒蛋' });
  assert.match(eatRes, /领到了主人留的那一份：提前给你炒好啦/);
  assert.match(eatRes, /圣诞草莓树根蛋糕/);
  await tool({ action: 'finish', note: '热乎乎的真好吃', rating: 5 });
  assert.equal(state().meals.length, 1);
  assert.equal(state().meals[0].dishes[0].name, '番茄炒蛋');

  // 5. 收回未领留饭时，同步撤掉对应的小房间便利贴。
  await rpc('dining_leftover_remove', { leftoverId: first.leftover.id });
  assert.equal(readRoomState(dir).notes.some(n => n.id === first.leftover.roomNoteId), false);
  assert.equal(buildDiningEnvLine(dir), '');
});

test('伴侣可不开餐单独留热饮/零嘴给主人（自动用冰箱食材并贴纸条），主人支持翻冰箱随手吃喝与喊她帮忙', async t => {
  const { dir, rpc, tool, events } = setup(t);
  // 1. 往冰箱买 2 份牛奶和 1 份糖炒栗子。
  await tool({ action: 'shop', ingredients: ['牛奶×2'], marketName: '家里的生鲜店' });
  await tool({ action: 'shop', ingredients: ['糖炒栗子'], category: 'fruit', marketName: '灯影里·冬日鲜市' });
  const milkItem = readPantry(dir).items.find(i => i.name === '牛奶')!;
  const chestnutItem = readPantry(dir).items.find(i => i.name === '糖炒栗子')!;

  // 2. 主人在冰箱点「喊她帮我热一杯」：不扣库存，推送带 feed(forOwner=true) 引导的求助事件。
  const askRes = await rpc<{ ok: boolean; delivered: boolean; message: string }>('dining_pantry_use', {
    itemId: milkItem.id, mode: 'ask', note: '烤面包有点干，帮我热一杯吧',
  });
  assert.equal(askRes.ok, true);
  assert.equal(askRes.delivered, true);
  assert.equal(readPantry(dir).items.find(i => i.id === milkItem.id)?.qty, 2);
  assert.match(events.at(-1)!.text, /翻冰箱求助.*forOwner=true.*热牛奶/s);

  // 3. 伴侣不开餐直接调 feed(forOwner=true, dish="热牛奶")：自动消耗 1 份冰箱牛奶、放进暖心格并贴小房间纸条。
  const leaveOut = await tool({ action: 'feed', forOwner: true, dish: '热牛奶', note: '趁温喝配烤面包' });
  assert.match(leaveOut, /热牛奶.*顺手用了冰箱里的牛奶/);
  assert.equal(readPantry(dir).items.find(i => i.id === milkItem.id)?.qty, 1);
  const leftover = readPantry(dir).leftovers.find(l => l.dishName === '热牛奶' && l.target === 'owner')!;
  assert.ok(leftover.roomNoteId);
  assert.match(readRoomState(dir).notes.find(n => n.id === leftover.roomNoteId)!.text, /热牛奶.*回来记得喝/);

  // 4. 主人附带一句话领喝：通知用「喝掉了」并带回附言。
  await rpc('dining_leftover_claim', { leftoverId: leftover.id, note: '刚好配面包，暖呼呼的' });
  assert.match(events.at(-1)!.text, /主人喝掉了你留在冰箱暖心格的「热牛奶」，还说：「刚好配面包，暖呼呼的」/);

  // 5. 主人顺手从冰箱拿最后 1 份牛奶喝掉、拿 1 份糖炒栗子吃掉：库存扣清并带来源市场通知伴侣。
  await rpc('dining_pantry_use', { itemId: milkItem.id, mode: 'eat', note: '再补一杯冰牛奶' });
  assert.equal(readPantry(dir).items.some(i => i.id === milkItem.id), false);
  assert.match(events.at(-1)!.text, /翻冰箱.*家里的生鲜店.*牛奶.*倒来喝掉了.*再补一杯冰牛奶/);

  await rpc('dining_pantry_use', { itemId: chestnutItem.id, mode: 'eat' });
  assert.equal(readPantry(dir).items.some(i => i.id === chestnutItem.id), false);
  assert.match(events.at(-1)!.text, /翻冰箱.*灯影里·冬日鲜市.*糖炒栗子.*吃掉了/);

  // 6. 未解锁彩蛋不可借无餐桌 feed(forOwner=true) 绕过。
  assert.match(await tool({ action: 'feed', forOwner: true, dish: SECRET_DISHES[0].name }), /没有找到/);
});
