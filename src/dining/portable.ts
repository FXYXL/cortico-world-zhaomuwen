import { BUILTIN_INGREDIENTS } from './ingredients.ts';
import type { AssetBundleMode, AssetBundlePayload } from '../backup-types.ts';
import {
  normalizeIngredients, readCustomIngredients, writeCustomIngredients, readPantry, readDiningState,
  normalizeCustomDishes, normalizeDiningProfile, readCustomDishes, readDiningProfile, writeCustomDishes, writeDiningProfile,
} from './store.ts';
import type { DiningWishItem, TasteProfile } from './types.ts';

type Portable = NonNullable<AssetBundlePayload['data']['dining_custom']>;

function preference({ likes, dislikes, axisAcceptance, favoriteDishIds }: TasteProfile) {
  return { likes, dislikes, axisAcceptance, favoriteDishIds: favoriteDishIds?.filter(id => !id.startsWith('secret-')) };
}

function portableWish({ id, dishName, dishId, note, createdAt, done, doneAt }: DiningWishItem) {
  return { id, dishName, dishId, note, createdAt, done, doneAt };
}

export function exportDiningCustom(dir: string): Portable {
  const { owner, companion, wishes } = readDiningProfile(dir);
  return {
    customIngredients: readCustomIngredients(dir),
    customDishes: readCustomDishes(dir),
    profile: { owner: preference(owner), companion: preference(companion), wishes: wishes.map(portableWish) },
  };
}

export function importDiningCustom(dir: string, input: Portable, mode: AssetBundleMode) {
  const { customDishes, profile } = input;
  const invalid = new Error('小灶资产包的菜谱或口味资料无效');
  if (!Array.isArray(customDishes?.custom) || !customDishes.overrides || typeof customDishes.overrides !== 'object'
    || Array.isArray(customDishes.overrides) || !Array.isArray(profile?.wishes)) throw invalid;
  const merge = mode === 'merge';
  const incomingItems = normalizeIngredients(input.customIngredients ?? []);
  if (input.customIngredients !== undefined && (!Array.isArray(input.customIngredients)
    || incomingItems.length !== input.customIngredients.length)) throw invalid;
  const existing = readCustomIngredients(dir);
  const retained = new Set(readPantry(dir).items.map(i => i.ingredientId));
  const items = new Map(existing.filter(i => merge || retained.has(i.id) || !input.customIngredients).map(i => [i.id, i]));
  for (const item of incomingItems) items.set(item.id, item);
  const normalizedItems = normalizeIngredients([...items.values()]);
  if (normalizedItems.length !== items.size) throw new Error('自定义食材名称或别名冲突');
  const index = new Map([...BUILTIN_INGREDIENTS, ...normalizedItems].map(i => [i.id, i]));
  const unlocked = readDiningState(dir).unlockedSecrets;
  const dishes = normalizeCustomDishes({ ...customDishes }, index, unlocked);
  const incoming = normalizeDiningProfile({ ...profile });
  if (dishes.custom.length !== customDishes.custom.length || incoming.wishes.length !== profile.wishes.length
    || Object.keys(dishes.overrides).length !== Object.keys(customDishes.overrides).length) throw invalid;
  const current = readDiningProfile(dir);
  const old = readCustomDishes(dir, undefined, unlocked);
  const counts = { added: 0, updated: 0, skipped: 0 };
  for (const item of incomingItems) {
    if (existing.some(i => i.id === item.id)) counts.updated++;
    else counts.added++;
  }
  const custom = new Map(old.custom.map(d => [d.id, d]));
  const wishes = new Map(current.wishes.map(w => [w.id, w]));
  const overrides = { ...old.overrides };
  for (const dish of dishes.custom) {
    if (custom.has(dish.id)) counts.updated++;
    else counts.added++;
    custom.set(dish.id, dish);
  }
  for (const [id, patch] of Object.entries(dishes.overrides)) {
    if (overrides[id]) counts.updated++;
    else counts.added++;
    overrides[id] = { ...overrides[id], ...patch };
  }
  for (const wish of incoming.wishes) {
    const prev = wishes.get(wish.id);
    if (prev) counts.updated++;
    else counts.added++;
    if (!merge || !prev?.done) wishes.set(wish.id, portableWish(wish));
  }
  for (const key of ['owner', 'companion'] as const) {
    const from = incoming[key];
    const to = current[key];
    for (const field of ['likes', 'dislikes'] as const) {
      if (!Array.isArray(profile[key]?.[field]) || profile[key][field].length !== from[field].length) throw invalid;
    }
    const dislikes = [...new Set([...(merge ? to.dislikes : []), ...from.dislikes])];
    const likes = [...new Set([...(merge ? to.likes : []), ...from.likes])].filter(s => !dislikes.includes(s));
    const axisAcceptance = { ...(merge && to.axisAcceptance), ...from.axisAcceptance };
    const favoriteDishIds = [...new Set([...(merge ? to.favoriteDishIds ?? [] : []),
      ...from.favoriteDishIds?.filter(id => !id.startsWith('secret-')) ?? []])];
    current[key] = { likes, dislikes, flavorScores: to.flavorScores, axisAcceptance, favoriteDishIds };
    counts.updated++;
  }
  current.wishes = merge ? [...wishes.values()] : incoming.wishes.map(portableWish);
  const next = merge ? { custom: [...custom.values()], overrides } : dishes;
  const normalized = normalizeCustomDishes({ ...next }, index, unlocked);
  if (normalized.custom.length !== next.custom.length) throw new Error('私房菜名称冲突，请先修改重名菜品');
  writeCustomIngredients(dir, normalizedItems);
  writeCustomDishes(dir, normalized);
  writeDiningProfile(dir, current);
  return counts;
}
