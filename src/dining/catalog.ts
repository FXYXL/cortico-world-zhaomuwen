import { randomUUID } from 'node:crypto';
import { localParts } from '../time.ts';
import { BUILTIN_DISHES } from './dishes.ts';
import { creativeDish, enrichDish, mergePartialTasteScores, tasteScores } from './enrichment.ts';
import { findIngredient, ingredientsById, type IngredientIndex } from './ingredients.ts';
import { missing, names, rankDishes, rollPicks, ingredientTerms, type RollOptions } from './market.ts';
import { containsLockedSecret, SECRET_DISHES, secretVariant } from './secrets.ts';
import { seasonalMenu } from './seasonal.ts';
import { dishStatistics } from './taste-profile.ts';
import {
  ingredientIndex, normalizeDishTags, readCustomDishes, readCustomIngredients, readDiningProfile,
  writeCustomDishes, writeCustomIngredients, writeDiningProfile,
} from './store.ts';
import { CATEGORIES, type DishStats, type DiningDish, type DiningDishRef, type DiningState, type Ingredient, type Pantry } from './types.ts';

export type Args = Record<string, unknown>;
export const clean = (value: unknown, limit = 80) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : '';
export const cleanDish = (value: unknown, limit = 200) =>
  typeof value === 'string' ? clean(value.replace(/^[\s「『《]+|[\s」』》]+$/g, ''), limit) : '';
export const list = (value: unknown) => Array.isArray(value) ? value.map(v => clean(v)).filter(Boolean) : [];
export const words = (value: unknown) => clean(value).split(/[,，、；;]/).map(v => v.trim()).filter(Boolean);
export const unavailable = '没有找到这道菜，换个菜名试试吧。';

export function ingredientIds(value: unknown, index: IngredientIndex = ingredientsById) {
  if (!Array.isArray(value) || !value.length) return null;
  const ids: string[] = [];
  for (const item of value) {
    const ingredient = findIngredient(clean(item), index);
    if (!ingredient) return null;
    ids.push(ingredient.id);
  }
  return ids;
}

function matches(d: DiningDish, key: string) {
  return d.id === key || d.name === key || d.aliases.includes(key);
}

export function locked(state: DiningState, key: string) {
  return containsLockedSecret(state.unlockedSecrets, key);
}

const ingredientGroups: Record<Ingredient['group'], string> = {
  veg: '蔬菜菌菇', meat: '肉禽水产', dairy: '蛋奶豆制品', staple: '主食', fruit: '水果', flavor: '灵魂料',
};
const zoneLabels = { fridge: '冷藏', freezer: '冷冻', pantry: '常温' };

export function searchIngredients(query: string, index: IngredientIndex, pantry: Pantry) {
  const keyword = query.toLowerCase();
  const matches = [...index.values()].filter(i => [i.name, ...i.aliases].some(s => s.toLowerCase().includes(keyword)));
  if (!matches.length) return '未找到匹配的食材，可用 shop 带 category 自定义建档并买进冰箱。';
  const counts = new Map<string, number>();
  for (const i of pantry.items) counts.set(i.ingredientId, (counts.get(i.ingredientId) ?? 0) + i.qty);
  return matches.slice(0, 24).map(i =>
    i.name + '（' + ingredientGroups[i.group] + ' · ' + zoneLabels[i.defaultZone] + '）库存×' + (counts.get(i.id) ?? 0)).join('\n');
}

function similarIngredients(word: string, index: IngredientIndex) {
  const query = word.toLowerCase();
  const chars = new Set(query);
  const score = (term: string) => {
    const key = term.toLowerCase();
    const letters = new Set(key);
    const shared = [...letters].filter(c => chars.has(c)).length;
    return Number(key.includes(query) || query.includes(key)) + 2 * shared / (chars.size + letters.size);
  };
  return [...index.values()].map(i => ({ name: i.name, score: Math.max(...[i.name, ...i.aliases].map(score)) }))
    .filter(i => i.score > 0).sort((a, b) => b.score - a.score).slice(0, 3).map(i => i.name);
}

/** 解析「牛肉×3 / 鸡蛋*2 / 苹果 x 4」等快捷份数写法，单条最多展开 20 份。 */
function parseShopItem(raw: string, index: Map<string, Ingredient>) {
  if (findIngredient(raw, index)) return { word: raw, qty: 1 };
  const match = /^(.+?)\s*[×xX*]\s*(\d+)$/.exec(raw);
  if (!match) return { word: raw, qty: 1 };
  const word = match[1].trim();
  const qty = Math.max(1, Math.min(20, Number(match[2]) || 1));
  return word ? { word, qty } : { word: raw, qty: 1 };
}

export function shopIngredients(dir: string, state: DiningState, args: Args, index: Map<string, Ingredient>) {
  const parsed = list(args.ingredients).map(raw => parseShopItem(raw, index));
  const ids = new Map<string, string>();
  const unknown: string[] = [];
  for (const word of new Set(parsed.map(p => p.word))) {
    const item = findIngredient(word, index);
    if (item) ids.set(word, item.id);
    else if (locked(state, word)) return null;
    else unknown.push(word);
  }
  let note = '';
  const group = (Object.keys(ingredientGroups) as Ingredient['group'][]).find(g => g === args.category);
  if (unknown.length && group) {
    const added: Ingredient[] = unknown.map(name => ({
      id: 'ingredient-' + randomUUID(), name, group, aliases: [], seasons: ['all'],
      defaultZone: group === 'staple' || group === 'flavor' ? 'pantry' : 'fridge',
    }));
    writeCustomIngredients(dir, [...readCustomIngredients(dir), ...added]);
    for (const item of added) {
      index.set(item.id, item);
      ids.set(item.name, item.id);
    }
    note = '已自动建档：' + unknown.join('、') + '。';
  } else if (unknown.length) {
    const lines = unknown.map(word => {
      const similar = similarIngredients(word, index);
      return '未收录：' + word + (similar.length ? '，相近参考：' + similar.join('、') : '，暂无相近食材');
    });
    lines.push('可用 fridge(query="关键词") 查食材；若确认要新增为自定义食材并买进冰箱，再调 shop 并把 category 设为 veg/meat/dairy/staple/fruit/flavor 之一即可自动建档入库。');
    note = lines.join('\n');
  }
  // 同名食材只建档一次，按原清单顺序和份数采购。
  return {
    ids: parsed.flatMap(({ word, qty }) => {
      const id = ids.get(word);
      return id ? Array.from({ length: qty }, () => id) : [];
    }),
    note,
  };
}

export function catalog(dir: string, state: DiningState, index = ingredientIndex(dir), data = readCustomDishes(dir, index, state.unlockedSecrets)) {
  const { custom, overrides } = data;
  const visible = SECRET_DISHES.filter(d => Object.hasOwn(state.unlockedSecrets, d.id));
  return [
    ...BUILTIN_DISHES.map(d => overrides[d.id] ? enrichDish({
      ...d, tasteScores: undefined, steps: undefined, plating: undefined, aftertaste: undefined, eatingMoments: undefined,
      ...overrides[d.id],
    }, index) : d),
    ...custom, ...visible,
  ];
}

export function lookup(dishes: DiningDish[], key: string) {
  const dish = dishes.find(d => matches(d, key));
  return dish && secretVariant(dish, key);
}

export function taste(d: DiningDishRef, index: IngredientIndex = ingredientsById, moment = '') {
  const impression = [d.aroma, d.texture, d.bite].filter(part => !moment.includes(part));
  if (moment) impression.splice(moment.includes(d.texture) ? 1 : impression.length, 0, moment);
  return d.name + '（' + d.temp + '·' + d.flavors.join('/') + '）' + impression.join('，')
    + (d.ingredients.length ? '。食材：' + names(d.ingredients, index) : '');
}

export function relevance(d: DiningDish, query: string, index: IngredientIndex = ingredientsById) {
  if (!query) return 1;
  const name = d.name.toLowerCase();
  const aliases = d.aliases.map(a => a.toLowerCase());
  const includes = (s: string) => s.toLowerCase().includes(query);
  if (name === query || d.id.toLowerCase() === query) return 100;
  if (aliases.includes(query)) return 95;
  if (name.startsWith(query)) return 85;
  if (name.includes(query)) return 75;
  if (aliases.some(includes)) return 65;
  if (d.tags?.some(tag => tag.toLowerCase() === query)) return 60;
  if (d.tags?.some(includes)) return 50;
  if (includes(d.cuisine)) return 45;
  if (d.flavors.some(includes)) return 35;
  return [...ingredientTerms(d, index), ...d.steps].some(includes) ? 20 : 0;
}

export function sortMenu(dishes: DiningDish[], stats: Record<string, DishStats>, query: string,
  index: IngredientIndex = ingredientsById, sort?: unknown, pantry?: Parameters<typeof missing>[0]) {
  const weight = (d: DiningDish) => {
    const s = stats[d.id];
    if (sort === 'match') return s.matchScore;
    if (sort === 'most_eaten') return s.eatCount;
    if (sort === 'top_rated') return s.avgRating ?? 0;
    if (sort === 'fridge_ready' && pantry) return -missing(pantry, d.ingredients).length;
    return 0;
  };
  return dishes.map(d => ({ d, rank: relevance(d, query, index), score: weight(d),
    liked: Number(stats[d.id].likedByOwner) + Number(stats[d.id].likedByCompanion) }))
    .filter(r => r.rank).sort((a, b) => b.rank - a.rank || b.score - a.score || b.liked - a.liked
      || stats[b.d.id].eatCount - stats[a.d.id].eatCount).map(r => r.d);
}

export function menu(dishes: DiningDish[], args: Args, options: RollOptions) {
  const input = (clean(args.query) || clean(args.dish)).toLowerCase();
  const query = /^(今天吃啥|今天吃什么|摇签|摇一摇)[？?]?$/.test(input) ? '' : input;
  const category = clean(args.category);
  const cuisine = clean(args.cuisine);
  const slot = clean(args.mealSlot);
  const seasonal = options.seasonal ?? seasonalMenu(options.date ?? localParts(new Date(options.now), options.tz ?? 'Asia/Shanghai').date,
    dishes, options.state.unlockedSecrets);
  const intro = (items: DiningDish[]) => !query && !category && !cuisine && !slot && !args.inFridge && seasonal && items.length
    ? seasonal.title + ' 推荐' + items.slice(0, 4).map(d => d.name).join('、') + '\n' : '';
  const filtered = dishes.filter(d =>
    (!category || (category === 'secret' ? d.secret : d.category === category))
    && (!cuisine || d.cuisine.includes(cuisine)) && (!slot || d.mealSlots.includes(slot))
    && (!args.inFridge || (d.ingredients.length && !missing(options.pantry, d.ingredients).length))
    && relevance(d, query, options.index));
  const roll = args.random === true || (args.random !== false && !query && !category && !cuisine && !slot && !args.inFridge);
  if (roll) {
    const ranked = rankDishes(filtered, { ...options, seasonal });
    const picks = rollPicks(ranked);
    if (!picks.length) return '避开双方忌口和近三天吃过的菜后，暂时没有合适的签。';
    const timely = seasonal?.dishes.filter(d => ranked.some(r => r.d.id === d.id)) ?? [];
    return intro(timely) + ['今天吃啥 · ' + options.mealSlot, ...picks.map(({ dish: d, missing: need }, i) => {
      const tip = i ? '' : need.length ? '（还差' + names(need, options.index) + '）' : '（食材齐了）';
      return ['冰箱现做', '懒人外卖', '出门探店'][i] + '：' + d.name + tip + ' · ' + d.bite;
    })].join('\n');
  }
  if (!filtered.length) return category === 'secret' ? '图鉴里还没有符合条件的已解锁菜。' : unavailable;
  const sorted = sortMenu(filtered, dishStatistics(filtered, options.profile, options.state.meals), query, options.index);
  const limit = category === 'secret' ? SECRET_DISHES.length : 20;
  return intro(seasonal?.dishes ?? []) + ['小灶菜单 · ' + sorted.length + ' 道', ...sorted.slice(0, limit)
    .map(d => secretVariant(d, query || options.state.unlockedSecrets[d.id]?.dishName))
    .map(d => d.name + ' · ' + d.cuisine + ' · ' + d.flavors.join('/') + (d.secret ? ' · ' + d.story : ''))].join('\n');
}

export { creativeDish };

function recipeLines(value: unknown) {
  if (value === undefined) return [];
  const lines = typeof value === 'string' ? value.split(/[\r\n]+/).filter(line => line.trim()) : value;
  if (!Array.isArray(lines) || lines.some(line => typeof line !== 'string' || !line.trim() || /[\r\n]/.test(line) || line.length > 2000)) return null;
  return lines.map(line => line.trim());
}

export function saveDish(dir: string, state: DiningState, dishes: DiningDish[], args: Args, onSave?: () => void,
  profile = readDiningProfile(dir)) {
  const key = cleanDish(args.dish);
  if (!key || SECRET_DISHES.some(d => matches(d, key))
    || [key, clean(args.cuisine), clean(args.like), clean(args.note, 500)].some(text => locked(state, text))) return unavailable;
  const index = ingredientIndex(dir);
  const original = lookup(dishes, key);
  let current = state.session?.dishes.find(d => d.name === key);
  if (!original && !current && args.ingredients === undefined) {
    for (const meal of state.meals) {
      current = meal.dishes.find(d => d.id.startsWith('free-') && d.name === key && d.ingredients.every(id => index.has(id)));
      if (current) break;
    }
  }
  const ids = args.ingredients === undefined ? original?.ingredients ?? current?.ingredients : ingredientIds(args.ingredients, index);
  if (!ids?.length) return '请写上这道私房菜用到的大类食材。';
  const category = CATEGORIES.find(c => c === args.category);
  if (args.category && !category) return '请选择有效的菜品分类。';
  const flavors = words(args.like);
  const id = original?.id ?? 'custom-' + randomUUID();
  const base = original ?? current ?? creativeDish(key, ids, id, index);
  const patch: Partial<DiningDish> & Pick<DiningDish, 'category' | 'cuisine' | 'mealSlots'> = {
    category: category ?? original?.category ?? 'home',
    cuisine: clean(args.cuisine) || original?.cuisine || '私房菜',
    mealSlots: clean(args.mealSlot) ? [clean(args.mealSlot)] : original?.mealSlots ?? ['breakfast', 'lunch', 'tea', 'dinner', 'supper'],
    ingredients: ids, flavors: flavors.length ? flavors : base.flavors, bite: clean(args.note, 500) || base.bite,
  };
  if (args.tags !== undefined) patch.tags = normalizeDishTags(args.tags, state.unlockedSecrets);
  if (args.temp !== undefined) {
    if (args.temp !== '热' && args.temp !== '温' && args.temp !== '凉' && args.temp !== '冰') return '冷热请选择热、温、凉或冰。';
    patch.temp = args.temp;
  }
  if (args.tasteScores !== undefined) {
    const fallback = tasteScores({ ...base, ...patch }, index);
    const merged = mergePartialTasteScores(args.tasteScores, fallback);
    if (!merged) return '风味分值请填合法的 10 维键名及 0–5 的数字。';
    patch.tasteScores = merged;
  }
  for (const field of ['plating', 'aroma', 'texture', 'aftertaste', 'bite'] as const) {
    const value = args[field];
    if (value === undefined) continue;
    if (typeof value !== 'string' || value.length > 2000) return '感官描述请用 2000 字以内的文字。';
    if (value.trim()) patch[field] = clean(value, 2000);
  }
  const steps = recipeLines(args.steps);
  const moments = recipeLines(args.eatingMoments);
  if (!steps) return '简明做法请每行写一步。';
  if (!moments || moments.length > 3) return '吃起来的画面请写 1–3 条，每行一条。';
  if (steps.length) patch.steps = steps;
  if (moments.length) patch.eatingMoments = moments;
  if ([patch.plating, patch.aroma, patch.texture, patch.aftertaste, patch.bite, ...steps, ...moments]
    .some(text => text && locked(state, text))) return unavailable;
  const data = readCustomDishes(dir, index, state.unlockedSecrets);
  const isPublicOverride = Boolean(original && !original.id.startsWith('custom-'));
  if (isPublicOverride) data.overrides[original!.id] = { ...data.overrides[original!.id], ...patch };
  else {
    const dish: DiningDish = enrichDish({
      weather: ['mild'], aliases: [], ...base, ...patch, id,
    }, index);
    data.custom = [...data.custom.filter(d => d.id !== dish.id), dish];
  }
  writeCustomDishes(dir, data);
  if (args.starred === true) {
    const person = args.target === 'owner' ? profile.owner : profile.companion;
    person.favoriteDishIds = [...new Set(person.favoriteDishIds).add(id)];
    writeDiningProfile(dir, profile);
  }
  onSave?.();
  return (isPublicOverride ? '已更新公开食谱：' : '已收进私房菜谱：') + base.name + (args.starred === true ? '，并已标星收藏为最爱。' : '。');
}

/** 收桌时自动把起了自定义菜名的自由乱炖收入「我的私房菜」（跳过未起名拼盘、彩蛋及已有同名菜）。 */
export function autoSaveNamedFreeDishes(
  dir: string,
  state: DiningState,
  dishes: DiningDish[],
  mealDishes: DiningDishRef[],
  index: IngredientIndex = ingredientIndex(dir),
): string[] {
  const candidates = mealDishes.filter(d =>
    d.id.startsWith('free-')
    && d.customNamed === true
    && d.ingredients.length > 0
    && d.ingredients.every(id => index.has(id))
    && !SECRET_DISHES.some(s => matches(s, d.name))
    && !locked(state, d.name)
    && !lookup(dishes, d.name));
  if (!candidates.length) return [];
  const data = readCustomDishes(dir, index, state.unlockedSecrets);
  const existingNames = new Set(data.custom.map(d => d.name.toLowerCase()));
  const savedNames: string[] = [];
  for (const item of candidates) {
    const key = item.name.toLowerCase();
    if (existingNames.has(key)) continue;
    existingNames.add(key);
    const dish: DiningDish = enrichDish({
      id: 'custom-' + randomUUID(),
      name: item.name,
      category: 'home',
      cuisine: '私房菜',
      mealSlots: ['breakfast', 'lunch', 'tea', 'dinner', 'supper'],
      weather: ['mild'],
      aliases: [],
      ingredients: item.ingredients,
      flavors: item.flavors,
      temp: item.temp,
      aroma: item.aroma,
      texture: item.texture,
      bite: item.bite,
      tags: ['自创乱炖'],
    }, index);
    data.custom.push(dish);
    savedNames.push(item.name);
  }
  if (savedNames.length) writeCustomDishes(dir, data);
  return savedNames;
}
