import { randomUUID } from 'node:crypto';
import { localParts } from '../time.ts';
import { evaluateFreshness, ingredientsById, type IngredientIndex } from './ingredients.ts';
import { highlights } from './enrichment.ts';
import { seasonalMenu } from './seasonal.ts';
import { axisWords, matchScore, tasteRadars } from './taste-profile.ts';
import { TASTE_LABELS, type DiningDish, type DiningProfile, type DiningState, type ForWho, type Pantry, type Season, type Weather, type Zone } from './types.ts';

export const names = (ids: string[], index: IngredientIndex = ingredientsById) => ids.map(id => index.get(id)?.name ?? '自选食材').join('、');
export function missing(pantry: Pantry, ids: string[]) {
  const quantities = new Map<string, number>();
  for (const item of pantry.items) quantities.set(item.ingredientId, (quantities.get(item.ingredientId) ?? 0) + item.qty);
  return ids.filter(id => {
    const qty = quantities.get(id) ?? 0;
    if (!qty) return true;
    quantities.set(id, qty - 1);
    return false;
  });
}

export function refreshMarket(pantry: Pantry, date: string, weather: Weather, signature: string, nearby = pantry.favoriteMarket?.name, index: IngredientIndex = ingredientsById) {
  const month = Number(date.slice(5, 7));
  const season: Season = month < 3 || month === 12 ? 'winter' : month < 6 ? 'spring' : month < 9 ? 'summer' : 'autumn';
  const name = nearby || { spring: '春笋早市', summer: '荷风菜场', autumn: '桂香农贸铺', winter: '暖冬生鲜铺' }[season];
  const cache = pantry.marketCache;
  if (cache && cache.date === date && cache.signature === signature && cache.name === name) return cache;

  // 同日同天气即使重建缓存也保持摊位次序。
  const ranked = [...index.values()].map(i => {
    let seed = 0;
    for (const c of date + signature + i.id) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
    const score = (ingredientsById.has(i.id) ? 0 : 3) + (i.weatherBoost === weather ? 4 : 0) + (i.seasons.includes(season) ? 2 : i.seasons.includes('all') ? 1 : 0)
      + (seed % 997) / 997;
    return { id: i.id, score };
  }).sort((a, b) => b.score - a.score);
  return pantry.marketCache = { date, signature, name, ingredientIds: ranked.slice(0, 12).map(i => i.id) };
}

export function stock(pantry: Pantry, ids: string[], now: number, market: string, index: IngredientIndex = ingredientsById, tz = 'Asia/Shanghai') {
  const today = localParts(new Date(now), tz).date;
  for (const ingredientId of ids) {
    const i = index.get(ingredientId)!;
    // 冷藏按本地自然日分批，合并时保留首次购买时间。
    const existing = pantry.items.find(item => item.ingredientId === ingredientId && item.zone === i.defaultZone
      && (item.zone !== 'fridge' || localParts(new Date(item.boughtAt), tz).date === today));
    if (existing) {
      existing.qty++;
      existing.sourceMarket = market;
    } else {
      pantry.items.push({ id: randomUUID(), ingredientId, name: i.name, zone: i.defaultZone, qty: 1, boughtAt: now, sourceMarket: market });
    }
  }
}

function takeOldest(oldest: Pantry['items'], id: string, quantity: number) {
  for (const item of oldest) {
    if (item.ingredientId !== id || item.qty <= 0) continue;
    const used = Math.min(item.qty, quantity);
    item.qty -= used;
    quantity -= used;
    if (!quantity) break;
  }
  return quantity;
}

export function consumeQuantity(pantry: Pantry, id: string, quantity: number) {
  const oldest = [...pantry.items].sort((a, b) => a.boughtAt - b.boughtAt);
  if (oldest.reduce((sum, i) => i.ingredientId === id ? sum + i.qty : sum, 0) < quantity) {
    throw new Error('私人冰箱里的食材不够了，请刷新后再试。');
  }
  takeOldest(oldest, id, quantity);
  pantry.items = pantry.items.filter(i => i.qty > 0);
}

export function consume(pantry: Pantry, ids: string[]) {
  const short: string[] = [];
  const oldest = [...pantry.items].sort((a, b) => a.boughtAt - b.boughtAt);
  for (const id of ids) {
    if (takeOldest(oldest, id, 1)) short.push(id);
  }
  pantry.items = pantry.items.filter(i => i.qty > 0);
  return short;
}

export function isNeighborhoodLeftover(item: { id: string; dishId?: string; source?: string }) {
  return item.id.startsWith('nb-meal-') || Boolean(item.dishId?.startsWith('nb-meal-'))
    || item.source === 'neighborhood' || item.source === 'neighborhood_meal';
}

export function availableLeftovers(pantry: Pantry, now: number, forCompanion?: boolean, includeNeighborhood = true) {
  return pantry.leftovers.filter(i => i.eatenAt === undefined && (i.expiresAt === undefined || i.expiresAt > now)
    && (includeNeighborhood || !isNeighborhoodLeftover(i))
    && (forCompanion === undefined || (i.target === 'companion') === forCompanion));
}

export function remainingLeftovers(pantry: Pantry, now: number, forCompanion: boolean, includeNeighborhood = true) {
  const dishes = availableLeftovers(pantry, now, forCompanion, includeNeighborhood).map(i => i.dishName);
  return dishes.length ? '冰箱暖心格里还留着：' + dishes.join('、') + '（下次可传 dish="菜名" 指定热哪一份）' : '';
}

export function fridgeText(pantry: Pantry, now: number, index: IngredientIndex = ingredientsById, includeNeighborhood = true) {
  const zones: Record<Zone, string[]> = { fridge: [], freezer: [], pantry: [] };
  const urgent: string[] = [];
  for (const i of pantry.items) {
    const freshness = evaluateFreshness(i, now);
    if (freshness === 'urgent') urgent.push(i.name);
    const tip = { fresh: '刚买很新鲜', steady: '安心保鲜', soon: '这两天最好吃掉', urgent: '快放不住啦' }[freshness];
    zones[i.zone].push(i.name + '×' + i.qty + '（' + tip + '）');
  }
  const cache = pantry.marketCache!;
  const portions = (forCompanion: boolean) => availableLeftovers(pantry, now, forCompanion, includeNeighborhood)
    .map(i => i.dishName + '「' + i.note + '」').join('、') || '暂无';
  return [
    '冷藏：' + (zones.fridge.join('、') || '空着'), '冷冻：' + (zones.freezer.join('、') || '空着'),
    '常温：' + (zones.pantry.join('、') || '空着'),
    urgent.length ? '今日清冰箱优先：' + [...new Set(urgent)].join('、') : '',
    '主人留给你的：' + portions(true), '你留给主人的：' + portions(false),
    '今日时令 · ' + cache.name + '：' + names(cache.ingredientIds, index),
  ].filter(Boolean).join('\n');
}

export function dislikes(profile: DiningProfile) {
  return [...new Set([...profile.owner.dislikes, ...profile.companion.dislikes])];
}

export function ingredientTerms(d: DiningDish, index: IngredientIndex = ingredientsById) {
  return d.ingredients.flatMap(id => {
    const i = index.get(id);
    return i ? [id, i.name, ...i.aliases] : [id];
  });
}

function avoid(d: DiningDish, words: string[], index: IngredientIndex) {
  const text = [d.name, d.cuisine, ...d.flavors, ...d.aliases, d.aroma, d.bite, d.texture].join(' ').toLowerCase();
  const terms = [text, ...ingredientTerms(d, index)].join(' ').toLowerCase();
  return words.some(w => {
    const keyword = w.toLowerCase().replace(/^(不要|不吃|忌口|忌|免|不喜欢|怕)\s*/, '');
    const axes = axisWords(keyword);
    if (axes.length && keyword.length <= 3) {
      return axes.some(k => d.tasteScores[k] >= (k === 'spicy' || k === 'numbing' ? .5 : 3))
        || (!!keyword && terms.includes(keyword));
    }
    if (/^(肉|荤|荤菜)$/.test(keyword)) return d.ingredients.some(id => index.get(id)?.group === 'meat');
    if (keyword === '海鲜') return /海鲜|鱼|虾|贝|蟹|鱿|蛤|蚝|章鱼|鳗/.test(terms);
    return !!keyword && terms.includes(keyword);
  });
}

export interface RollOptions {
  pantry: Pantry; profile: DiningProfile; state: DiningState; now: number; mealSlot: string; weather: Weather;
  date?: string; tz?: string; forWho?: ForWho; index?: IngredientIndex; seasonal?: ReturnType<typeof seasonalMenu>;
  radars?: ReturnType<typeof tasteRadars>;
}

export function rankDishes(dishes: DiningDish[], options: RollOptions) {
  const { pantry, profile, state, now, mealSlot, weather, index = ingredientsById, forWho = 'both' } = options;
  const recent = new Set(state.meals.filter(m => now - m.endedAt < 3 * 86400000)
    .flatMap(m => m.dishes.flatMap(d => [d.id, d.name])));
  const people = forWho === 'both' ? [profile.owner, profile.companion] : [profile[forWho]];
  const taboo = people.flatMap(p => p.dislikes);
  const likes = people.flatMap(p => p.likes);
  const radars = options.radars ?? tasteRadars(profile, state.meals, dishes);
  const date = options.date ?? localParts(new Date(now), options.tz ?? 'Asia/Shanghai').date;
  const seasonal = options.seasonal ?? seasonalMenu(date, dishes, state.unlockedSecrets);
  const ranked = dishes.filter(d => (!d.secret || Object.hasOwn(state.unlockedSecrets, d.id))
    && !recent.has(d.id) && !recent.has(d.name) && !avoid(d, taboo, index)).map(d => {
    const need = missing(pantry, d.ingredients);
    const priority = pantry.items.reduce((best, i) => !d.ingredients.includes(i.ingredientId) ? best
      : Math.max(best, { urgent: 2, soon: 1, fresh: 0, steady: 0 }[evaluateFreshness(i, now)]), 0);
    const match = matchScore(d, radars, forWho);
    const timely = seasonal?.dishes.some(item => item.id === d.id);
    const slot = d.mealSlots.includes(mealSlot);
    const sky = d.weather.includes(weather);
    const liked = people.some(p => p.favoriteDishIds?.includes(d.id))
      || likes.some(l => [d.name, ...d.flavors, ...ingredientTerms(d, index)].some(s => s.includes(l)));
    const score = match * 1.5 + (slot ? 10 : 0) + (sky ? 5 : 0) + (timely ? 32 : 0) + (liked ? 12 : 0) + Math.random() * 4;
    const reason = [timely && seasonal!.tag + '应景', liked && '偏爱的味道', priority === 2 && '优先用临期食材',
      !need.length && '食材齐全', sky && '适合今天的天气', slot && '正合餐点', '口味契合 ' + match + ' 分'].filter(Boolean).join('，');
    return { d, score, matchScore: match, reason, missing: need, timely, priority,
      kitchen: score + priority * 100 + (need.length === 0 ? 40 : -need.length * 3) };
  });
  return ranked;
}

export function rollPicks(ranked: ReturnType<typeof rankDishes>) {
  const pool = [...ranked];
  const result: typeof pool = [];
  for (const mode of ['cook', 'delivery', 'dine_out']) {
    const score = (r: typeof pool[number]) => {
      if (mode === 'cook') return r.kitchen;
      const preferred = mode === 'delivery' ? ['home', 'noodle_rice', 'breakfast'] : ['world', 'regional', 'street'];
      return r.score + (preferred.includes(r.d.category) ? 5 : 0)
        - (result.some(p => p.d.category === r.d.category) ? 8 : 0)
        - (result.some(p => p.d.flavors[0] === r.d.flavors[0]) ? 4 : 0);
    };
    pool.sort((a, b) => score(b) - score(a));
    const next = pool.shift();
    if (next) result.push(next);
  }
  return result.map(({ d: dish, matchScore, reason, missing }, i) =>
    ({ mode: ['cook', 'delivery', 'dine_out'][i], dish, matchScore, reason, missing }));
}

export function rollWhatToEat(dishes: DiningDish[], options: RollOptions) {
  return rollPicks(rankDishes(dishes, options)).map(p => p.dish);
}

export function rollTableCombo(dishes: DiningDish[], options: RollOptions, ranked = rankDishes(dishes, options)) {
  const { mealSlot, weather, index = ingredientsById } = options;
  const meat = (d: DiningDish) => d.ingredients.some(id => index.get(id)?.group === 'meat');
  const soup = (d: DiningDish) => /汤$|羹$|煲$/.test(d.name) && d.category !== 'dessert';
  const main = (d: DiningDish) => ['home', 'regional'].includes(d.category) && !soup(d);
  const veg = (d: DiningDish) => main(d) && !meat(d) && d.ingredients.some(id => index.get(id)?.group === 'veg');
  const drink = (d: DiningDish) => d.category === 'drink';
  const dessert = (d: DiningDish) => d.category === 'dessert';
  const breakfast = (d: DiningDish) => d.category === 'breakfast';
  const street = (d: DiningDish) => d.category === 'street';
  const used = new Set<string>();
  const menus: { title: string; dishes: DiningDish[]; reason: string; matchScore: number }[] = [];
  function table(title: string, ...roles: ((dish: DiningDish) => boolean)[]) {
    const chosen: typeof ranked = [];
    for (const role of roles) {
      const best = ranked.filter(r => !used.has(r.d.id) && role(r.d))
        .sort((a, b) => b.score + b.priority * 8 - a.score - a.priority * 8)[0];
      if (best) { chosen.push(best); used.add(best.d.id); }
    }
    if (chosen.length < 2) return;
    const dishes = chosen.map(r => r.d);
    const matchScore = Math.round(chosen.reduce((s, r) => s + r.matchScore, 0) / chosen.length);
    const flavors = new Set(dishes.map(d => highlights(d.tasteScores)[0]));
    const reason = [dishes.some(meat) && dishes.some(veg) && '荤素搭配',
      dishes.some(d => /冰|凉/.test(d.temp)) && dishes.some(d => /热|温/.test(d.temp)) ? '冷热相衬' : dishes.map(d => d.temp).join('、') + '食',
      [...flavors].map(k => TASTE_LABELS[k]).join('配'), '口味契合 ' + matchScore + ' 分'].filter(Boolean).join('，');
    menus.push({ title, dishes, matchScore, reason });
  }
  const seasonal = options.seasonal ?? seasonalMenu(options.date ?? localParts(new Date(options.now), options.tz ?? 'Asia/Shanghai').date,
    dishes, options.state.unlockedSecrets);
  if (seasonal && ranked.some(r => r.timely)) table(seasonal.tag + '应景桌', d => seasonal.dishes.includes(d), veg, soup);
  if (mealSlot === 'breakfast') table('早茶三件套', breakfast, breakfast, drink);
  else if (mealSlot === 'supper') table('夜市小桌', street, street, d => drink(d) && /凉|冰/.test(d.temp));
  else if (mealSlot === 'tea') table('午后甜点桌', dessert, drink);
  else table(weather === 'rain' ? '雨天暖汤配甜点' : '小馆尝鲜桌', d => d.category === 'world', soup, dessert);
  table('两菜一汤家常桌', d => main(d) && meat(d), veg, soup);
  if (menus.length < 3) table('小吃配饮品', street, drink);
  return menus;
}
