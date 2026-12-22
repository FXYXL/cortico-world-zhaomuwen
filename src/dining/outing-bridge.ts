import { randomUUID } from 'node:crypto';
import { readOutingState, writeOutingState } from '../outing/store.ts';
import type { OutingOverviewPayload, OutingSession } from '../outing/types.ts';
import { localParts } from '../time.ts';
import { catalog, clean, creativeDish, locked, lookup, taste, unavailable, type Args } from './catalog.ts';
import { enrichDish } from './enrichment.ts';
import type { IngredientIndex } from './ingredients.ts';
import { celebrate, diningWeather, toRef } from './kitchen.ts';
import { detectSecretDishes } from './secrets.ts';
import { finishMeal, mealAt, type DiningToolContext } from './service.ts';
import { ingredientIndex, readDiningProfile, readDiningState, writeDiningProfile, writeDiningState } from './store.ts';
import type { DiningDish, DiningSession } from './types.ts';

export function diningQuickPicks(dir: string, session: OutingSession, hour: number) {
  const state = readDiningState(dir);
  const menu = catalog(dir, state);
  const picks: NonNullable<OutingOverviewPayload['diningQuickPicks']> = [];
  const place = session.place;
  const local = [...(place.geoMeta?.poiTags ?? []), ...place.spots.flatMap(spot => {
    const match = spot.match(/^(.{2,10})(?:铺|摊|车|店|小摊)$/);
    return match && /粉|面|糖|茶|糕|饼|串|汤|饭|粥|奶|包|咖啡/.test(match[1]) ? [match[1]] : [];
  }), ...place.keepsakes.filter(k => k.icon === 'snack').map(k => k.name)];
  for (const name of new Set(local.map(v => clean(v, 40)))) {
    if (name && !locked(state, name)) picks.push({ name, source: 'place', hint: session.placeName });
    if (picks.length === 5) break;
  }
  const slot = mealAt(hour);
  const snacks = menu.filter(d => (d.category === 'street' || d.category === 'dessert') && !local.includes(d.name))
    .sort((a, b) => Number(b.mealSlots.includes(slot)) - Number(a.mealSlots.includes(slot)));
  for (const d of snacks.slice(0, 6)) picks.push({ name: d.name, source: 'menu', hint: d.bite });
  return picks;
}

function streetDish(name: string, menu: DiningDish[], index: IngredientIndex, together: boolean) {
  const recipe = lookup(menu, name);
  if (recipe) return recipe;
  const base = menu.find(d => !d.secret && name.includes(d.name));
  const ids = [...index.values()].filter(i => [i.name, ...i.aliases].some(s => name.includes(s))).map(i => i.id);
  const dish = creativeDish(name, [...new Set([...(base?.ingredients ?? []), ...ids])], 'outside-' + name, index, together);
  if (base) Object.assign(dish, { aroma: base.aroma, texture: base.texture, bite: base.bite, flavors: base.flavors, temp: base.temp });
  if (/棉花糖|糖画/.test(name)) Object.assign(dish, {
    flavors: ['焦甜'], aroma: '熬糖的暖香绕着竹签打转',
    texture: name.includes('棉花糖') ? '糖丝碰到舌尖就化了' : '薄糖片咔嚓一声裂开', bite: '嘴角还粘着一星亮晶晶的糖',
  });
  else if (/烤|炸|串/.test(name)) Object.assign(dish, {
    flavors: ['焦香'], aroma: '热油裹着香料从纸袋口钻出来', texture: '边缘焦脆，里面还烫着',
    bite: together ? '吹了两口，才把最酥的那一角递过来' : '吹了两口，先咬下最酥的那一角',
  });
  else if (!base && /冰|凉|冻/.test(name)) Object.assign(dish, {
    temp: '冰', aroma: '一缕清香从杯口散开', texture: '凉丝丝的，抿开的瞬间滑过舌尖', bite: '冰凉的滋味让人眯起眼睛',
  });
  return enrichDish(dish, index);
}

export async function eatDuringOuting(ctx: DiningToolContext, args: Args) {
  if (ctx.builtinDiningEnabled !== true) throw new Error('朝暮小灶未开启');
  const dir = ctx.dataDir;
  const outing = readOutingState(dir);
  const session = outing.session;
  if (!session) throw new Error('先一起出发漫游吧');
  const mode = args.mode ?? 'feed';
  if (mode !== 'feed' && mode !== 'share' && mode !== 'eat') throw new Error('请选择吃一口、投喂或分享');
  const now = ctx.now ?? new Date();
  const at = now.getTime();
  const { date, hour, minute } = localParts(now, ctx.tz ?? 'Asia/Shanghai');
  const state = readDiningState(dir);
  const key = clean(args.dish) || diningQuickPicks(dir, session, hour)[0]?.name;
  if (!key || locked(state, key)) throw new Error(unavailable);
  const index = ingredientIndex(dir);
  const dish = streetDish(key, catalog(dir, state, index), index, !!session.companion);
  const note = clean(args.note, 500);
  const spot = session.currentSpot || session.visited.at(-1)?.spot || '';
  const where = [session.placeName, spot].filter(Boolean).join(' · ');
  const sky = diningWeather(ctx.weather);
  const action = { feed: '把第一口递到你嘴边', share: '和你分着吃', eat: '尝了一口' }[mode];
  const serving: DiningSession = {
    id: randomUUID(), outingTripId: session.id, date, startedAt: at, stage: 'dining', mode: 'dine_out',
    mealSlot: mealAt(hour), cookPace: 'light', placeName: session.placeName, companion: session.companion,
    weatherText: sky.text, dishes: [toRef(dish)], usedIngredients: [], note, interactions: [], photos: [], unlockedSecrets: [],
  };
  const surprise = celebrate(state, serving, detectSecretDishes({
    date, hour, minute, ...sky, outing: true, feeding: mode !== 'eat', mode: 'dine_out',
    placeName: where, ingredients: dish.ingredients, note: dish.name + ' ' + note, anniversary: ctx.isAnniversary?.(date),
  }), at);
  const moment = dish.eatingMoments[(session.interactions?.length ?? 0) % dish.eatingMoments.length];
  const message = [action + '：' + taste(dish, index, moment), dish.aftertaste, note, surprise].filter(Boolean).join('\n');
  serving.interactions.push({ by: 'owner', at, kind: 'feed', text: message, note, dishId: dish.id, forOwner: false,
    target: mode === 'eat' ? 'owner' : 'companion' });
  (session.interactions ??= []).push({ id: randomUUID(), by: 'owner', kind: 'action', at, spot, text: message });
  const profile = readDiningProfile(dir);
  const meal = finishMeal(serving, state, profile, { note: '在「' + where + '」' + action + '：' + dish.name, postcard: note || dish.bite }, at);
  state.meals.unshift(meal);
  writeOutingState(dir, outing);
  writeDiningProfile(dir, profile);
  writeDiningState(dir, state);
  await ctx.hooks?.onFinish?.(meal);
  return { ok: true, message, session, meal, dish, unlockedSecrets: meal.unlockedSecrets };
}
