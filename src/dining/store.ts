import { join } from 'node:path';
import { readJson, writeJsonAtomic } from '../store.ts';
import { BUILTIN_DISHES } from './dishes.ts';
import { enrichDish, validTasteScores } from './enrichment.ts';
import { BUILTIN_INGREDIENTS, evaluateFreshness, ingredientsById, type IngredientIndex } from './ingredients.ts';
import { normalizeMarket } from './nearby-market.ts';
import { availableLeftovers, isNeighborhoodLeftover } from './market.ts';
import { containsLockedSecret, SECRET_DISHES } from './secrets.ts';
import { CATEGORIES, STEPS, TASTE_AXES, type Ingredient } from './types.ts';
import type {
  CustomDishes, DiningDish, DiningDishRef, DiningLeftover, DiningMealRecord, DiningProfile,
  DiningSession, DiningState, DiningWishItem, Pantry, PantryItem, TasteProfile,
} from './types.ts';

type Row = Record<string, unknown>;
const object = (x: unknown): x is Row => !!x && typeof x === 'object' && !Array.isArray(x);
const text = (x: unknown): x is string => typeof x === 'string' && x.length <= 2000;
const name = (x: unknown): x is string => text(x) && !!x.trim() && !/[\r\n]/.test(x);
const time = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const optional = (x: unknown, check = text as (x: unknown) => boolean) => x === undefined || check(x);
const oneOf = (x: unknown, values: readonly string[]) => text(x) && values.includes(x);
const strings = (x: unknown): x is string[] => Array.isArray(x) && x.every(name);
const customId = /^ingredient-[\w-]{1,64}$/;
const ingredients = (x: unknown) => strings(x) && x.every(id => ingredientsById.has(id) || customId.test(id));
const entries = (x: unknown) => object(x) ? Object.entries(x) : [];
function rows<T>(x: unknown, valid: (row: Row) => boolean): T[] {
  return Array.isArray(x) ? x.filter(r => object(r) && valid(r)) : [];
}
function file(dir: string, key: string) { return join(dir, 'dining', key + '.json'); }
function read(dir: string, key: string): Row {
  const data = readJson<unknown>(file(dir, key), null);
  return object(data) ? data : {};
}

export function normalizeIngredients(value: unknown): Ingredient[] {
  const taken = new Set(BUILTIN_INGREDIENTS.flatMap(i => [i.id, i.name, ...i.aliases]));
  return rows<Ingredient>(value, i => {
    if (!name(i.id) || !customId.test(i.id) || !name(i.name) || !strings(i.aliases)
      || !oneOf(i.group, ['veg', 'meat', 'dairy', 'staple', 'fruit', 'flavor'])
      || !oneOf(i.defaultZone, ['fridge', 'freezer', 'pantry'])) return false;
    const keys = [i.id, i.name, ...i.aliases];
    if (new Set(keys).size !== keys.length || keys.some(k => taken.has(k) || k.length > 80)) return false;
    for (const k of keys) taken.add(k);
    return true;
  }).map(({ id, name, group, aliases, defaultZone }) => ({ id, name, group, aliases, defaultZone, seasons: ['all'] }));
}

export function readCustomIngredients(dir: string) {
  return normalizeIngredients(read(dir, 'custom-ingredients').items);
}

export function listAllIngredients(dir: string) {
  return [...BUILTIN_INGREDIENTS, ...readCustomIngredients(dir)];
}

export function ingredientIndex(dir: string) {
  return new Map(listAllIngredients(dir).map(i => [i.id, i]));
}

export const writeCustomIngredients = (dir: string, items: Ingredient[]) =>
  writeJsonAtomic(file(dir, 'custom-ingredients'), { items });

function ref(d: unknown): d is DiningDishRef & Row {
  return object(d) && name(d.id) && name(d.name) && ingredients(d.ingredients) && strings(d.flavors)
    && d.flavors.length > 0 && oneOf(d.temp, ['热', '温', '凉', '冰']) && name(d.aroma) && name(d.texture) && name(d.bite)
    && optional(d.customNamed, v => typeof v === 'boolean');
}

function session(r: Row) {
  return name(r.id) && oneOf(r.stage, ['cooking', 'dining']) && oneOf(r.mode, ['cook', 'delivery', 'dine_out', 'leftover'])
    && oneOf(r.cookPace, ['light', 'guided']) && (r.cookStep === undefined || oneOf(r.cookStep, STEPS))
    && optional(r.segmentEndMinutes, v => time(v) && v <= 1440)
    && optional(r.lastPulseAt, time) && optional(r.pulseCount, time)
    && optional(r.finishReminded, v => typeof v === 'boolean')
    && (r.cookRole === undefined || oneOf(r.cookRole, ['owner_chef', 'companion_chef', 'together']))
    && name(r.date) && /^\d{4}-\d\d-\d\d$/.test(r.date) && name(r.mealSlot) && text(r.weatherText)
    && optional(r.outingTripId, name) && optional(r.placeName, name) && (name(r.companion) || r.companion === '') && time(r.startedAt) && Array.isArray(r.dishes)
    && r.dishes.length > 0 && r.dishes.every(ref) && ingredients(r.usedIngredients)
    && optional(r.deliveryNote) && optional(r.kitchenTwist) && strings(r.unlockedSecrets) && text(r.note)
    && Array.isArray(r.interactions) && r.interactions.every(i => object(i) && time(i.at) && name(i.dishId)
      && optional(i.text) && optional(i.action) && optional(i.galleryId, name)
      && optional(i.by, v => oneOf(v, ['owner', 'companion']))
      && optional(i.kind, v => oneOf(v, ['say', 'action', 'combo', 'photo', 'feed', 'leftover']))
      && text(i.note) && typeof i.forOwner === 'boolean' && oneOf(i.target, ['owner', 'companion']))
    && Array.isArray(r.photos) && r.photos.every(p => object(p) && name(p.id) && time(p.at) && text(p.caption))
    && (r.coverHidden === undefined || typeof r.coverHidden === 'boolean');
}

function activeSession(current: unknown) {
  return object(current) && session(current) ? current as unknown as DiningSession : null;
}

export function readActiveDiningSession(dir: string) {
  return activeSession(read(dir, 'state').session);
}

export function readDiningNow(dir: string, includeNeighborhood = true) {
  const stage = readActiveDiningSession(dir)?.stage;
  if (stage) return stage;
  return availableLeftovers(readPantry(dir), Date.now(), false, includeNeighborhood).length ? 'leftover' : undefined;
}

export function readDiningState(dir: string): DiningState {
  const data = read(dir, 'state');
  const unlockedSecrets: DiningState['unlockedSecrets'] = {};
  for (const [id, u] of entries(data.unlockedSecrets)) {
    const dish = SECRET_DISHES.find(d => d.id === id);
    if (dish && object(u) && id === u.dishId && name(u.dishName) && (dish.name === u.dishName || dish.aliases.includes(u.dishName))
      && time(u.unlockedAt) && name(u.triggerReason) && optional(u.mealId, name)) {
      unlockedSecrets[id] = u as DiningState['unlockedSecrets'][string];
    }
  }
  return {
    session: activeSession(data.session),
    meals: rows<DiningMealRecord>(data.meals, r => session(r) && time(r.endedAt) && text(r.summary) && text(r.postcard)
      && typeof r.starred === 'boolean' && strings(r.fulfilledWishes) && time(r.visitCount) && r.visitCount > 0
      && optional(r.rating, n => time(n) && n >= 1 && n <= 5)),
    unlockedSecrets,
    ...(object(data.stickers) && { stickers: Object.fromEntries(entries(data.stickers)
      .filter((row): row is [string, string] => name(row[1]) && /^[\w-]+\.(png|webp|jpe?g|gif)$/i.test(row[1]))) }),
  };
}

export function readPantry(dir: string, index = ingredientIndex(dir)): Pantry {
  const { items, leftovers, favoriteMarket, marketCache: m, inventoryOperationId } = read(dir, 'pantry');
  const market = normalizeMarket(favoriteMarket);
  return {
    ...(name(inventoryOperationId) && { inventoryOperationId }),
    ...(market && { favoriteMarket: market }),
    items: rows<PantryItem>(items, i => name(i.id) && name(i.ingredientId) && index.has(i.ingredientId)
      && name(i.name) && oneOf(i.zone, ['fridge', 'freezer', 'pantry'])
      && time(i.qty) && i.qty > 0 && time(i.boughtAt) && optional(i.sourceMarket, name))
      .map(i => ({ ...i, name: index.get(i.ingredientId)!.name })),
    leftovers: rows<DiningLeftover>(leftovers, i => name(i.id) && name(i.dishName) && optional(i.dishId, name) && text(i.note)
      && optional(i.target, v => oneOf(v, ['owner', 'companion']))
      && name(i.by) && time(i.createdAt) && optional(i.eatenAt, time) && optional(i.expiresAt, time)
      && optional(i.roomNoteId, name) && optional(i.dish, ref)),
    marketCache: object(m) && name(m.date) && name(m.signature) && name(m.name) && strings(m.ingredientIds) && m.ingredientIds.every(id => index.has(id))
      ? m as Pantry['marketCache'] : undefined,
  };
}

function taste(x: unknown): TasteProfile {
  const t = object(x) ? x : {};
  return {
    likes: strings(t.likes) ? t.likes : [], dislikes: strings(t.dislikes) ? t.dislikes : [],
    ...(strings(t.favoriteDishIds) && { favoriteDishIds: [...new Set(t.favoriteDishIds)] }),
    ...(object(t.axisAcceptance) && { axisAcceptance: Object.fromEntries(entries(t.axisAcceptance)
      .filter(([k, v]) => oneOf(k, TASTE_AXES) && typeof v === 'number' && v >= 0 && v <= 100)) }),
    flavorScores: Object.fromEntries(entries(t.flavorScores).filter((entry): entry is [string, number] =>
      name(entry[0]) && Number.isSafeInteger(entry[1]))),
  };
}
export function readDiningProfile(dir: string): DiningProfile {
  return normalizeDiningProfile(read(dir, 'profile'));
}
export function normalizeDiningProfile(data: Row): DiningProfile {
  return {
    owner: taste(data.owner), companion: taste(data.companion),
    wishes: rows<DiningWishItem>(data.wishes, w => name(w.id) && name(w.dishName) && optional(w.dishId, name)
      && text(w.note) && time(w.createdAt) && typeof w.done === 'boolean' && optional(w.doneAt, time) && optional(w.mealId, name)),
  };
}

const dishFields = ['category', 'cuisine', 'mealSlots', 'temp', 'flavors', 'ingredients', 'aroma', 'texture', 'bite', 'weather', 'aliases',
  'tasteScores', 'steps', 'plating', 'aftertaste', 'eatingMoments', 'tags'];

export function normalizeDishTags(value: unknown, unlocked: DiningState['unlockedSecrets']) {
  const items = typeof value === 'string' ? value.split(/[,，、]/) : value;
  const tags = new Set<string>();
  if (!Array.isArray(items)) return [];
  for (const item of items) {
    if (!name(item)) continue;
    const tag = item.trim().replace(/\s+/g, ' ');
    if ([...tag].length > 30 || containsLockedSecret(unlocked, tag)) continue;
    tags.add(tag);
    if (tags.size === 12) break;
  }
  return [...tags];
}

function recipeFields(row: unknown, unlocked: DiningState['unlockedSecrets']) {
  const fields = Object.fromEntries(entries(row).filter(([key, value]) => {
    if (key === 'tasteScores') return validTasteScores(value);
    if (key === 'steps' || key === 'eatingMoments') return strings(value) && value.length > 0 && (key === 'steps' || value.length <= 3);
    if (key === 'plating' || key === 'aftertaste') return name(value);
    return dishFields.includes(key);
  }));
  if (fields.tags !== undefined) fields.tags = normalizeDishTags(fields.tags, unlocked);
  return fields;
}

function validDish(d: Row, index: IngredientIndex) {
  return ref(d) && d.ingredients.every(id => index.has(id)) && oneOf(d.category, CATEGORIES) && name(d.cuisine) && strings(d.mealSlots) && d.mealSlots.length
    && strings(d.aliases) && strings(d.weather) && d.weather.every(w => ['rain', 'cold', 'hot', 'sunny', 'mild'].includes(w));
}

export function readCustomDishes(dir: string, index: IngredientIndex = ingredientIndex(dir), unlocked = readDiningState(dir).unlockedSecrets): CustomDishes {
  return normalizeCustomDishes(read(dir, 'custom-dishes'), index, unlocked);
}
export function normalizeCustomDishes(data: Row, index: IngredientIndex = ingredientsById,
  unlocked: DiningState['unlockedSecrets'] = {}): CustomDishes {
  const overrides: CustomDishes['overrides'] = {};
  for (const [id, patch] of entries(data.overrides)) {
    const base = BUILTIN_DISHES.find(d => d.id === id);
    const fields = recipeFields(patch, unlocked);
    if (base && validDish({ ...base, ...fields }, index)) overrides[id] = fields;
  }
  const reserved = new Set([...BUILTIN_DISHES, ...SECRET_DISHES].flatMap(d => [d.id, d.name, ...d.aliases]));
  const custom = rows<DiningDish>(data.custom, d => {
    if (!name(d.id) || !d.id.startsWith('custom-') || !name(d.name) || d.secret || !validDish(d, index)
      || reserved.has(d.id) || reserved.has(d.name) || (d.aliases as string[]).some(a => reserved.has(a))) return false;
    reserved.add(d.id);
    reserved.add(d.name);
    for (const alias of d.aliases as string[]) reserved.add(alias);
    return true;
  });
  return {
    custom: custom.map(d => enrichDish({ id: d.id, name: d.name, ...recipeFields(d, unlocked) } as DiningDish, index)),
    overrides,
  };
}

export const writeDiningState = (dir: string, s: DiningState) => writeJsonAtomic(file(dir, 'state'), s);
const MAX_EATEN_LEFTOVERS = 12;

export function writePantry(dir: string, p: Pantry) {
  // 未领取的留饭全部保留，两类已领记录分别计数。
  let ordinary = 0, neighborhood = 0;
  const active = p.leftovers.filter(item => item.eatenAt === undefined);
  const eaten = p.leftovers
    .filter(item => item.eatenAt !== undefined)
    .sort((a, b) => (b.eatenAt ?? 0) - (a.eatenAt ?? 0))
    .filter(item => (isNeighborhoodLeftover(item) ? ++neighborhood : ++ordinary) <= MAX_EATEN_LEFTOVERS);
  writeJsonAtomic(file(dir, 'pantry'), { ...p, leftovers: [...active, ...eaten] });
}
export const writeDiningProfile = (dir: string, p: DiningProfile) => writeJsonAtomic(file(dir, 'profile'), p);
export const writeCustomDishes = (dir: string, d: CustomDishes) => writeJsonAtomic(file(dir, 'custom-dishes'), d);

export function buildDiningEnvLine(dir: string, now = Date.now(), includeNeighborhood = true) {
  const s = readActiveDiningSession(dir);
  const pantry = readPantry(dir);
  const urgent = [...new Set(pantry.items.filter(i => evaluateFreshness(i, now) === 'urgent').map(i => i.name.slice(0, 10)))];
  const forCompanionItems = availableLeftovers(pantry, now, true, includeNeighborhood);
  const forOwner = availableLeftovers(pantry, now, false, includeNeighborhood).length;
  const forCompanionText = !forCompanionItems.length
    ? ''
    : forCompanionItems.length === 1
      ? '主人留饭「' + forCompanionItems[0].dishName.slice(0, 14) + '」'
      : '主人留饭「' + forCompanionItems.at(-1)!.dishName.slice(0, 14) + '」等' + forCompanionItems.length + '份';
  const tableLabel = s
    ? (s.stage === 'cooking' ? '灶上' : s.companion ? '共餐' : '独食') + '·'
      + (s.dishes.length > 1 ? s.dishes[0].name.slice(0, 14) + '等' + s.dishes.length + '道' : s.dishes[0].name.slice(0, 16))
    : '';
  const parts = [
    tableLabel,
    urgent.length ? '冰箱临期：' + urgent.slice(0, 3).join('、') : '',
    forCompanionText,
    forOwner ? '你留给主人' + forOwner + '份' : '',
  ];
  return parts.some(Boolean) ? '小灶：' + parts.filter(Boolean).join('，') : '';
}
