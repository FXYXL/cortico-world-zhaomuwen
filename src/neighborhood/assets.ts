import { createHash, randomUUID } from 'node:crypto';
import { enrichDish } from '../dining/enrichment.ts';
import { catalog, cleanDish, locked, lookup, saveDish, creativeDish } from '../dining/catalog.ts';
import { findIngredient, ingredientsById } from '../dining/ingredients.ts';
import { SECRET_DISHES } from '../dining/secrets.ts';
import { seasonalMenu } from '../dining/seasonal.ts';
import {
  ingredientIndex, readCustomDishes, readDiningProfile, readDiningState, readPantry, writeCustomDishes, writeDiningProfile, writePantry,
} from '../dining/store.ts';
import { upsertMilestone, readMilestones } from '../life/milestones.ts';
import { appendDayActual } from '../life/store.ts';
import {
  fulfillMatchingWishes, listOutingPlaces, readOutingKeepsakes, readOutingState, readOutingWishes,
  writeOutingKeepsakes, writeOutingState,
} from '../outing/store.ts';
import type { OutingPlace } from '../outing/types.ts';
import { localParts } from '../time.ts';
import { diningLabel } from './activity-action.ts';
import { outingText, publicKeepsake, publicOutingPlace, publicRecipeCard } from './protocol.ts';
import {
  PUBLIC_OUTING_PLACES, type LocalNeighborhoodTrip, type NeighborhoodDiningCatalog, type NeighborhoodOutingCatalog,
  type NeighborhoodRecipeApplyResult, type NeighborhoodRecipePreview,
  type PublicOutingPlace, type PublicRecipeCard, type SharedMealResult, type SharedOutingVisitStep, type SharedTripResult,
} from './shared-types.ts';

export function diningCatalog(dir: string, tz = 'Asia/Shanghai'): NeighborhoodDiningCatalog {
  const state = readDiningState(dir);
  const index = ingredientIndex(dir);
  const data = readCustomDishes(dir, index, state.unlockedSecrets);
  const all = catalog(dir, state, index, data);
  const season = seasonalMenu(localParts(new Date(), tz).date, all, state.unlockedSecrets);
  const custom = new Set(data.custom.map(d => d.id));
  const dishes = all.map(({ id, name, category, flavors, aroma }) => ({
    id, name, category, flavor: flavors.join('、').slice(0, 24), desc: aroma,
    custom: custom.has(id), seasonal: !!season?.dishes.some(d => d.id === id),
  }));
  return { dishes, seasonalTitle: season?.title, seasonalDishes: season?.dishes.map(d => dishes.find(x => x.id === d.id)!) ?? [] };
}

export function leaveOwnerMeal(dir: string, result: SharedMealResult, dishName?: string) {
  const pantry = readPantry(dir);
  const id = 'nb-meal-' + result.activityId;
  if (!result.dishes.length) return false;
  if (pantry.leftovers.some(m => m.id === id)) return true;
  const chosen = dishName?.trim()
    ? result.dishes.find(d => d.name.trim() === dishName.trim())?.name ?? result.dishes[0].name
    : result.dishes[0].name;
  const names = result.participants.map(p => p.displayName).join('、');
  pantry.leftovers.push({
    id, dishName: chosen, target: 'owner', by: names,
    createdAt: result.finishedAt,
    note: names + '一起' + diningLabel(result) + '，特意给你留了这一份。忙完热一热，慢慢吃呀～',
  });
  writePantry(dir, pantry);
  return true;
}

/** 将多宠聚餐的一道菜收入本机私房菜谱，优先沿用该菜自带或整桌的公开食材。 */
export function saveNeighborhoodDishAsCustom(dir: string, result: SharedMealResult, dishName: string): { dishId: string } {
  const key = dishName.trim();
  const dish = result.dishes.find(d => d.name.trim() === key);
  if (!dish) throw new Error('这顿食记里找不到这道菜。');
  const state = readDiningState(dir);
  const index = ingredientIndex(dir);
  const data = readCustomDishes(dir, index, state.unlockedSecrets);
  const all = catalog(dir, state, index, data);
  const name = cleanDish(dish.name);
  if (lookup(all, name)) throw new Error('同名或别名的私房菜或公开食谱已存在，请换一个菜名。');
  const rawIngredients = dish.ingredients?.length ? dish.ingredients : result.freeCookIngredients ?? [];
  const ingredients = [...new Set(rawIngredients.flatMap(label => {
    const hit = findIngredient(label.trim());
    return hit ? [hit.id] : [];
  }))];
  if (!ingredients.length) throw new Error('没有可识别的内置食材，请补充食材或先加入馋虫心愿。');
  const noteParts = [
    '来自多宠' + diningLabel(result) + '《' + result.title + '》',
    dish.addedByName ? '由' + dish.addedByName + '添菜' : '',
    rawIngredients.length ? '食材：' + rawIngredients.join('、') : '',
  ].filter(Boolean);
  const message = saveDish(dir, state, all, {
    dish: name,
    ingredients,
    like: dish.flavor,
    note: noteParts.join(' · '),
  });
  if (!message.startsWith('已收进私房菜谱')) throw new Error(message);
  const saved = lookup(catalog(dir, state, index), name);
  if (!saved) throw new Error('未找到保存后的私房菜。');
  return { dishId: saved.id };
}

function truncateChars(text: string, max: number) {
  const chars = Array.from(text.replace(/\s+/g, ' ').trim());
  return { value: chars.slice(0, max).join(''), clipped: chars.length > max };
}

/** 将本机菜谱安全投影为可供红邮筒寄出的公开手抄菜谱卡，过滤隐藏彩蛋、自定义食材与私人笔记。 */
export function previewRecipeCard(dir: string, dishId: string): NeighborhoodRecipePreview {
  const id = typeof dishId === 'string' ? dishId.trim() : '';
  if (!id) throw new Error('请选择一道要手抄分享的菜谱。');
  const state = readDiningState(dir);
  const index = ingredientIndex(dir);
  const data = readCustomDishes(dir, index, state.unlockedSecrets);
  const all = catalog(dir, state, index, data);
  const dish = all.find(d => d.id === id);
  if (!dish) throw new Error('找不到这道菜谱，请刷新菜谱后再试。');
  if (SECRET_DISHES.some(s => s.id === dish.id) || locked(state, dish.name)) {
    throw new Error('隐藏彩蛋菜谱属于私人惊喜，暂不支持直接手抄寄出。');
  }

  const warnings: string[] = [];
  const omittedCustom: string[] = [];
  const keptIds: string[] = [];
  const seenIds = new Set<string>();
  for (const ingId of dish.ingredients) {
    const builtinIng = ingredientsById.get(ingId);
    if (!builtinIng) {
      const localName = index.get(ingId)?.name ?? ingId;
      if (!omittedCustom.includes(localName)) omittedCustom.push(localName);
      continue;
    }
    if (seenIds.has(builtinIng.id)) continue;
    seenIds.add(builtinIng.id);
    if (keptIds.length < 12) keptIds.push(builtinIng.id);
  }
  if (omittedCustom.length) {
    warnings.push(`已自动略去 ${omittedCustom.length} 种本机自定义食材（${omittedCustom.slice(0, 4).join('、')}），寄出卡片仅保留公开内置食材。`);
  }
  if (seenIds.size > 12) {
    warnings.push('食材超过 12 种，已按顺序保留前 12 种内置食材。');
  }
  if (!keptIds.length) {
    throw new Error('这道菜没有可共享的内置食材，暂时无法生成手抄菜谱卡。');
  }

  const normalize = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s\p{Cf}]+/gu, '');
  const privateNames = [...new Set([...index.values()].filter(i => !ingredientsById.has(i.id))
    .flatMap(i => [i.name, ...i.aliases]).map(normalize).filter(Boolean))];
  const mentionsPrivate = (s: string) => privateNames.some(name => normalize(s).includes(name));
  if (mentionsPrivate(dish.name)) throw new Error('菜名含本机自定义食材名称，请改名后再分享。');
  const nameRes = truncateChars(dish.name, 24);
  if (nameRes.clipped) warnings.push('菜名超过 24 字，已自动截断为「' + nameRes.value + '」。');

  const flavors: string[] = [];
  for (const rawFlavor of dish.flavors ?? []) {
    if (mentionsPrivate(rawFlavor)) {
      warnings.push('已略去含本机自定义食材名称的风味。');
      continue;
    }
    const f = truncateChars(rawFlavor, 12).value;
    if (f && !flavors.includes(f) && flavors.length < 4) flavors.push(f);
  }
  if ((dish.flavors?.length ?? 0) > 4) warnings.push('风味标签超过 4 项，仅保留前 4 项。');

  const ingredientNames = keptIds.map(i => ingredientsById.get(i)!.name);
  const privateSteps = mentionsPrivate((dish.steps ?? []).join(''));
  if (privateSteps) warnings.push('步骤含本机自定义食材名称，已改为仅使用公开内置食材的简明做法。');
  const rawSteps = privateSteps ? [] : (dish.steps ?? []).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const steps: string[] = [];
  let stepClipped = false;
  for (const s of rawSteps.slice(0, 6)) {
    const tr = truncateChars(s, 80);
    if (tr.clipped) stepClipped = true;
    if (tr.value) steps.push(tr.value);
  }
  if (rawSteps.length > 6 || stepClipped) {
    warnings.push('做法步骤已精简为最多 6 步（每步不超过 80 字）。');
  }
  if (!steps.length) {
    steps.push(truncateChars(`备好${ingredientNames.slice(0, 4).join('、')}，按家常火候翻炒调味至熟即可出锅。`, 80).value);
  }
  warnings.push('寄出内容仅含公开菜名、风味、内置食材与简明步骤，不携带本机菜谱编号、贴纸或私人品尝记录。');

  const card = publicRecipeCard({
    version: 1,
    name: nameRes.value,
    flavors,
    ingredientIds: keptIds,
    steps,
  });
  return { card, ingredientNames, warnings, previewHash: createHash('sha256').update(JSON.stringify(card)).digest('hex').slice(0, 24) };
}

/** 将红邮筒收到的公开菜谱卡应用于本机小灶（收进私房菜或加入馋虫心愿），绝不覆盖已有菜谱。 */
export function applyReceivedRecipeCard(
  dir: string,
  card: PublicRecipeCard,
  fromName: string,
  action: 'save' | 'wish',
  newName?: string,
  source?: { dishId: string; name?: string; beforeSave(name: string): void },
): NeighborhoodRecipeApplyResult {
  const safe = publicRecipeCard(card);
  const state = readDiningState(dir);
  const index = ingredientIndex(dir);
  const data = readCustomDishes(dir, index, state.unlockedSecrets);
  const all = catalog(dir, state, index, data);
  const prior = source && data.custom.find(d => d.id === source.dishId);
  if (prior) return { state: 'already_applied', dishId: prior.id, savedName: prior.name };
  const desired = cleanDish(source?.name ?? (action === 'save' && lookup(all, safe.name) ? newName?.trim() || safe.name : safe.name));
  const targetName = Array.from(desired).slice(0, 24).join('');
  if (!targetName) throw new Error('请填写有效的菜名。');
  if (locked(state, targetName) || SECRET_DISHES.some(s => s.name === targetName || s.aliases.includes(targetName))) {
    throw new Error('该菜名命中隐藏彩蛋，请换一个菜名后再试。');
  }

  if (action === 'wish') {
    const profile = readDiningProfile(dir);
    const matched = lookup(all, targetName);
    const existing = profile.wishes.find(w => !w.done && (matched
      ? (w.dishId ?? lookup(all, w.dishName)?.id) === matched.id : w.dishName.trim() === targetName));
    if (existing) {
      return { state: 'wished', dishId: matched?.id, savedName: existing.dishName };
    }
    profile.wishes.push({
      id: randomUUID(),
      dishName: targetName,
      dishId: matched?.id,
      note: `来自邻居 ${fromName} 寄来的手抄菜谱卡`,
      createdAt: Date.now(),
      done: false,
    });
    writeDiningProfile(dir, profile);
    return { state: 'wished', savedName: targetName, message: `已把「${targetName}」记进你的馋虫心愿。` };
  }

  if (lookup(all, targetName)) {
    return {
      state: 'conflict',
      savedName: targetName,
      message: `本机菜谱库里已有同名或别名的「${targetName}」，请改个名字另存。`,
    };
  }
  const base = creativeDish(targetName, safe.ingredientIds, source?.dishId ?? 'custom-' + randomUUID(), index);
  const saved = enrichDish({ ...base, category: 'home' as const, cuisine: '私房菜',
    mealSlots: ['breakfast', 'lunch', 'tea', 'dinner', 'supper'], aliases: [], weather: ['mild' as const],
    flavors: safe.flavors.length ? safe.flavors : base.flavors, steps: safe.steps,
    bite: '来自邻居 ' + fromName + ' 通过红邮筒寄来的手抄菜谱卡' }, index);
  source?.beforeSave(targetName);
  writeCustomDishes(dir, { ...data, custom: [...data.custom, saved] });
  return { state: 'saved', dishId: saved.id, savedName: saved.name, message: `已把「${saved.name}」收进本机私房菜谱！` };
}

/** 多宠聚餐收桌时结算本机馋虫心愿与今日生活实录。 */
export function settleNeighborhoodMeal(
  dir: string,
  result: SharedMealResult,
  opts: { tz?: string; diningEnabled?: boolean; lifeEngineEnabled?: boolean } = {},
): { settledWishes: string[] } {
  const settledWishes: string[] = [];
  if (opts.diningEnabled) {
    try {
      const profile = readDiningProfile(dir);
      const dishNames = new Set(result.dishes.map(d => d.name.trim()).filter(Boolean));
      const all = catalog(dir, readDiningState(dir));
      const dishIds = new Set([...dishNames].flatMap(name => {
        const id = lookup(all, name)?.id;
        return id ? [id] : [];
      }));
      let changed = false;
      for (const wish of profile.wishes) {
        const id = wish.dishId ?? lookup(all, wish.dishName)?.id;
        if (!wish.done && (id ? dishIds.has(id) : dishNames.has(wish.dishName.trim()))) {
          wish.done = true;
          wish.doneAt = result.finishedAt;
          wish.mealId = 'nb-meal-' + result.activityId;
          settledWishes.push(wish.dishName);
          changed = true;
        }
      }
      if (changed) writeDiningProfile(dir, profile);
    } catch {
      // 小灶档案未初始化或损坏时不阻断食记归档。
    }
  }
  if (opts.lifeEngineEnabled) {
    try {
      const p = localParts(new Date(result.finishedAt), opts.tz ?? 'Asia/Shanghai');
      const hm = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
      const names = [
        ...result.participants.map(m => m.displayName),
        ...(result.ownerJoined === true ? ['主人'] : []),
      ].join('、');
      const note = [
        result.dishes.map(d => d.name).join('、'),
        result.placeName ? '地点：' + result.placeName : '',
        result.deliveryNote ? '备注：' + result.deliveryNote : '',
        settledWishes.length ? '圆梦馋虫：' + settledWishes.join('、') : '',
      ].filter(Boolean).join(' · ');
      appendDayActual(dir, p.date, {
        sourceRef: 'nb-dining:' + result.activityId,
        at: result.finishedAt,
        hm,
        category: 'meal',
        activity: `${names}一起${diningLabel(result)}「${result.title}」`,
        note,
      });
    } catch {
      // 生活实录写入失败不影响主流程。
    }
  }
  return { settledWishes };
}

/** 剥离店名/角落里偶发附带的门牌括号尾巴，仅用于用户主动放行附近实景地点时兜底脱敏。 */
function sanitizeNearbyLabel(raw: string, max: number): string {
  const cleaned = raw
    .replace(/[（(][^）)]*(?:路|街|巷|弄|号|栋|幢|室|楼|店|广场|中心)[^）)]*[）)]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(outingText(cleaned, 240)).slice(0, max).join('');
}

function localPlace(p: OutingPlace, allowNearby: boolean): PublicOutingPlace {
  const nearby = p.source === 'nearby' || Boolean(p.geoMeta);
  if (nearby && !allowNearby) throw new Error('请先开启「允许高德附近实景收藏地点参与多宠同游」开关后再邀请同游此实景地点。');
  const placeId = nearby ? 'local_n_' + createHash('sha256').update(p.id).digest('hex').slice(0, 10) : p.id;
  const name = nearby ? sanitizeNearbyLabel(p.name, 24) : p.name;
  const spots = new Set<string>();
  for (const spot of p.spots) {
    try {
      spots.add(nearby ? sanitizeNearbyLabel(spot, 16) : outingText(spot, 16));
      if (spots.size === 6) break;
    } catch {
      // 略过含门牌等私人信息的角落。
    }
  }
  const keepsakeHints = [];
  for (const hint of p.keepsakes ?? []) {
    try {
      keepsakeHints.push(nearby
        ? publicKeepsake(sanitizeNearbyLabel(hint.name, 24), hint.emoji)
        : publicKeepsake(hint.name, hint.emoji, hint.story));
      if (keepsakeHints.length === 8) break;
    } catch {
      // 单条拾物不适合公开时，保留地点及其他候选。
    }
  }
  return publicOutingPlace({ placeId, name, theme: p.theme, spots: spots.size ? [...spots] : ['入口', '逛逛'],
    ...(keepsakeHints.length && { keepsakeHints }) });
}

export function resolveLocalOutingPlace(dir: string, localPlaceId: string, allowNearby = false): PublicOutingPlace {
  const place = listOutingPlaces(dir).find(p => p.id === localPlaceId);
  if (!place) throw new Error('找不到该本机同游地点，请刷新地点图鉴后重试。');
  return localPlace(place, allowNearby);
}

export function outingCatalog(dir: string, allowNearby = false): NeighborhoodOutingCatalog {
  const places: NeighborhoodOutingCatalog['places'] = PUBLIC_OUTING_PLACES.map(p => ({ ...publicOutingPlace(p), source: 'preset' }));
  for (const p of listOutingPlaces(dir)) {
    const isNearby = p.source === 'nearby' || Boolean(p.geoMeta);
    if (isNearby && !allowNearby) continue;
    try {
      const place = localPlace(p, allowNearby);
      const existing = places.find(x => x.placeId === place.placeId);
      if (existing) {
        if (existing.source === 'preset') {
          if (p.usage === 'market') existing.usage = 'market';
          existing.name = place.name;
          existing.theme = place.theme;
          existing.spots = place.spots;
          if (place.keepsakeHints) existing.keepsakeHints = place.keepsakeHints;
        }
        continue;
      }
      let desc: string | undefined;
      if (p.desc) {
        try { desc = outingText(p.desc, 240).slice(0, 80); } catch { desc = undefined; }
      }
      places.push({ ...place, source: 'local', ...(p.usage === 'market' && { usage: p.usage }), ...(isNearby ? { nearby: true } : {}), desc });
    } catch {
      // 不把被拒绝的地点或错误原文带入公开目录。
    }
  }
  return { places };
}

function visitLabel(count: number) {
  return count === 1 ? '初见' : count < 5 ? '渐渐熟悉' : '老地方';
}

function memberIntervals(member: {
  status: string; joinedRevision?: number; leftRevision?: number; previousIntervals?: Array<[number, number]>;
}): Array<[number, number]> {
  if (member.status !== 'joined' && member.status !== 'left') return [];
  const intervals: Array<[number, number]> = [...(member.previousIntervals ?? [])];
  if (member.joinedRevision !== undefined) {
    if (member.status === 'left' && member.leftRevision !== undefined) {
      intervals.push([member.joinedRevision, member.leftRevision]);
    } else if (member.status === 'joined') {
      intervals.push([member.joinedRevision, Number.POSITIVE_INFINITY]);
    }
  } else if (!intervals.length) {
    if (member.status === 'left' && member.leftRevision !== undefined) {
      intervals.push([1, member.leftRevision]);
    } else {
      intervals.push([1, Number.POSITIVE_INFINITY]);
    }
  }
  return intervals.filter(([start, end]) => end > start);
}

/** 校验两位成员在同一次多宠活动中是否存在实际同时在场的时间/版本区间重叠。 */
export function participantsOverlapInActivity(
  participants: Array<{
    peerId: string; status: string; joinedRevision?: number; leftRevision?: number; previousIntervals?: Array<[number, number]>;
  }>,
  peerA: string,
  peerB: string,
): boolean {
  const a = participants.find(p => p.peerId === peerA);
  const b = participants.find(p => p.peerId === peerB);
  if (!a || !b) return false;
  const ia = memberIntervals(a);
  const ib = memberIntervals(b);
  if (!ia.length || !ib.length) return false;
  return ia.some(([as, ae]) => ib.some(([bs, be]) => Math.max(as, bs) < Math.min(ae, be)));
}

/** 计算指定成员在本趟同游中实际在队期间走过的站点（支持中途离队与召回重入）。 */
export function participantVisitedInInterval(result: SharedTripResult, peerId: string): SharedOutingVisitStep[] {
  const member = result.participants.find(p => p.peerId === peerId);
  if (!member) return [];
  const intervals = memberIntervals(member);
  if (!intervals.length) return [];
  return result.visited.filter(step => intervals.some(([start, end]) => step.revision >= start && step.revision < end));
}

export function collectTrip(dir: string, result: SharedTripResult, tz = 'Asia/Shanghai', allowedSpots?: Set<string>) {
  const source = allowedSpots
    ? result.keepsakes.filter(k => allowedSpots.has(k.spotName))
    : result.keepsakes;
  if (!source.length) return;
  const items = readOutingKeepsakes(dir);
  const tripId = 'nb-trip-' + result.activityId;
  const added = source.map(k => {
    const idx = result.keepsakes.indexOf(k);
    return {
      id: tripId + '-' + (idx >= 0 ? idx : 0), tripId, name: k.name, emoji: k.emoji, icon: k.emoji || '🎁',
      story: k.story || '和邻居们在' + result.place.name + '的' + k.spotName + '一起拾到的纪念。',
      placeId: result.place.placeId, placeName: result.place.name, collectedAt: result.finishedAt,
      date: localParts(new Date(result.finishedAt), tz).date,
    };
  }).filter(k => !items.some(item => item.id === k.id));
  if (added.length) writeOutingKeepsakes(dir, [...added, ...items]);
}

/** 多宠同游返程结算：按本机成员在队区间精准落位拾物、本机足迹、想去清单与今日生活实录。 */
export function settleNeighborhoodTrip(
  dir: string,
  result: SharedTripResult,
  peerId: string,
  opts: { localPlaceId?: string; tz?: string; outingEnabled?: boolean; lifeEngineEnabled?: boolean } = {},
): { settledSpots: string[]; settledWishes: string[] } {
  const tz = opts.tz ?? 'Asia/Shanghai';
  const myVisited = participantVisitedInInterval(result, peerId);
  const settledSpots = myVisited.map(v => v.spotName);
  const spotSet = new Set(settledSpots);
  const settledWishes: string[] = [];

  // 只收本机成员在队期间站点的共同拾物。
  collectTrip(dir, result, tz, spotSet);

  if (settledSpots.length && opts.outingEnabled) {
    try {
      const places = listOutingPlaces(dir);
      const local = (opts.localPlaceId ? places.find(p => p.id === opts.localPlaceId) : undefined)
        ?? places.find(p => p.id === result.place.placeId)
        ?? places.find(p => p.source !== 'nearby' && !p.geoMeta && (p.name === result.place.name || p.aliases.includes(result.place.name)));
      const tripId = 'nb-trip-' + result.activityId;
      if (local) {
        const state = readOutingState(dir);
        const prev = state.footprints[local.id];
        const visitCount = (prev?.visitCount ?? 0) + 1;
        const spots = [...new Set([...(prev?.spots ?? []), ...settledSpots])];
        state.footprints[local.id] = {
          placeId: local.id,
          placeName: local.name,
          visitCount,
          familiarity: visitLabel(visitCount),
          spots,
          firstVisitedAt: prev?.firstVisitedAt ?? result.createdAt,
          lastVisitedAt: result.finishedAt,
        };
        writeOutingState(dir, state);
        const fulfilledIds = fulfillMatchingWishes(dir, local, tripId, result.finishedAt);
        if (fulfilledIds.length) {
          const allWishes = readOutingWishes(dir);
          for (const id of fulfilledIds) {
            const w = allWishes.find(item => item.id === id);
            if (w && !settledWishes.includes(w.placeName)) settledWishes.push(w.placeName);
          }
        }
      } else {
        const matched = fulfillMatchingWishes(dir, {
          id: result.place.placeId,
          name: result.place.name,
          theme: result.place.theme,
          aliases: [],
          tags: [],
          desc: '',
          hours: { open: '00:00', close: '00:00' },
          weatherFit: 'all',
          timeVibes: {},
          spots: result.place.spots,
          photoAngles: [],
          keepsakes: [],
          source: 'custom',
        }, tripId, result.finishedAt);
        if (matched.length) {
          const allWishes = readOutingWishes(dir);
          for (const id of matched) {
            const w = allWishes.find(item => item.id === id);
            if (w && !settledWishes.includes(w.placeName)) settledWishes.push(w.placeName);
          }
        }
      }
    } catch {
      // 足迹与心愿写入异常时不阻断手账保存。
    }
  }

  if (settledSpots.length && opts.lifeEngineEnabled) {
    try {
      const p = localParts(new Date(result.finishedAt), tz);
      const hm = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
      const names = [
        ...result.participants.map(m => m.displayName),
        ...(result.ownerJoined === true ? ['主人'] : []),
      ].join('、');
      const kept = result.keepsakes.filter(k => spotSet.has(k.spotName)).map(k => k.name);
      const note = [
        settledSpots.join(' → '),
        kept.length ? '拾物：' + kept.join('、') : '',
        settledWishes.length ? '想去赴约：' + settledWishes.join('、') : '',
      ].filter(Boolean).join(' · ');
      appendDayActual(dir, p.date, {
        sourceRef: 'nb-outing:' + result.activityId,
        at: result.finishedAt,
        hm,
        category: 'outing',
        activity: `${names}一起同游「${result.place.name}」`,
        note,
      });
    } catch {
      // 今日实录写入失败不影响手账归档。
    }
  }

  return { settledSpots, settledWishes };
}

/** 将多宠同游手账升格为纪念墙卡片，重复调用时幂等更新同一张卡片。 */
export function promoteNeighborhoodTripToMilestone(
  dir: string,
  entry: LocalNeighborhoodTrip,
  opts: { title?: string; theme?: 'rose' | 'amber' | 'sage' | 'plum'; tz?: string } = {},
): { milestoneId: string } {
  const s = entry.publicResult;
  const date = localParts(new Date(s.finishedAt), opts.tz ?? 'Asia/Shanghai').date;
  const existingId = entry.milestoneId && readMilestones(dir).some(m => m.id === entry.milestoneId)
    ? entry.milestoneId : undefined;
  const names = [
    ...s.participants.map(p => p.displayName),
    ...(s.ownerJoined === true ? ['主人'] : []),
  ].join('、');
  const route = (entry.settledSpots?.length ? entry.settledSpots : s.visited.map(v => v.spotName)).join(' → ');
  const keepsakes = s.keepsakes.map(k => (k.emoji ? k.emoji + ' ' : '') + k.name).join('、');
  const userNote = [
    `同行伙伴：${names}`,
    route ? `路线：${route}` : '',
    keepsakes ? `共同拾物：${keepsakes}` : '',
    entry.myNote ? `手账记录：${entry.myNote}` : '',
  ].filter(Boolean).join('\n');
  const card = upsertMilestone(dir, {
    ...(existingId ? { id: existingId } : {}),
    date,
    title: opts.title?.trim() || `${s.place.name} · ${s.title}`,
    kind: 'moment',
    theme: opts.theme ?? 'amber',
    userNote,
    coverGalleryId: entry.localGalleryIds?.[0],
  });
  return { milestoneId: card.id };
}
