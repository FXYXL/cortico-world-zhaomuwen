import { randomUUID } from 'node:crypto';
import { readMilestones, upsertMilestone } from '../life/milestones.ts';
import { readOutingState } from '../outing/store.ts';
import { readGalleryRecords } from '../studio/imggen-store.ts';
import { localParts } from '../time.ts';
import { catalog, clean, cleanDish, creativeDish, locked, lookup, sortMenu, unavailable, words, type Args } from './catalog.ts';
import { seasonalMenu } from './seasonal.ts';
import { dishStatistics, tasteRadars } from './taste-profile.ts';
import { diningWeather, toRef } from './kitchen.ts';
import { findIngredient } from './ingredients.ts';
import { availableLeftovers, consume, isNeighborhoodLeftover, missing, names, refreshMarket, rankDishes, rollPicks, rollTableCombo } from './market.ts';
import { collectMarketOuting, normalizeMarket, savedMarkets } from './nearby-market.ts';
import { diningStickerUrls, removeDiningDishFromRoom } from './room-bridge.ts';
import { SECRET_DISHES, secretVariant } from './secrets.ts';
import { mealAt, type DiningToolContext } from './service.ts';
import {
  ingredientIndex, normalizeIngredients, readCustomIngredients, writeCustomIngredients,
  readCustomDishes, readDiningProfile, readDiningState, readPantry, writeCustomDishes, writeDiningProfile,
  writeDiningState, writePantry,
} from './store.ts';
import { isDrinkName, TASTE_AXES, type Pantry, type DiningLeftover, type DiningSession, type DiningState, type TasteAxis } from './types.ts';

export function readDiningPanel(ctx: DiningToolContext, method: string, p: Args) {
  if (ctx.builtinDiningEnabled === false) throw new Error('朝暮小灶未开启');
  const dir = ctx.dataDir;
  const state = readDiningState(dir);
  const index = ingredientIndex(dir);
  const pantry = readPantry(dir, index);
  const profile = readDiningProfile(dir);
  const now = ctx.now ?? new Date();
  const { date, hour } = localParts(now, ctx.tz ?? 'Asia/Shanghai');
  const mealSlot = mealAt(hour);
  const weather = diningWeather(ctx.weather);
  const customDishes = readCustomDishes(dir, index, state.unlockedSecrets);
  const all = catalog(dir, state, index, customDishes).map(d => secretVariant(d, state.unlockedSecrets[d.id]?.dishName));
  const seasonal = seasonalMenu(date, all, state.unlockedSecrets);
  const radars = tasteRadars(profile, state.meals, all);
  if (method === 'dining_roll') {
    const options = {
      pantry, profile, state, date, index, seasonal, radars, now: now.getTime(),
      mealSlot: clean(p.mealSlot) || mealSlot, weather: weather.weather,
      forWho: p.forWho === 'owner' || p.forWho === 'companion' ? p.forWho : 'both',
    } as const;
    const ranked = rankDishes(all, options);
    const timely = seasonal && { ...seasonal, dishes: seasonal.dishes.filter(d => ranked.some(r => r.d.id === d.id)) };
    return { seasonal: timely, picks: rollPicks(ranked), combos: rollTableCombo(all, options, ranked) };
  }
  const dishStats = dishStatistics(all, profile, state.meals, radars);
  const query = clean(p.query ?? p.keyword).toLowerCase();
  const category = clean(p.category);
  const slot = clean(p.mealSlot);
  const ingredient = findIngredient(clean(p.ingredient), index);
  const selected = sortMenu(all.filter(d =>
    (p.collection !== 'public' || (!d.secret && !d.id.startsWith('custom-')))
    && (p.collection !== 'private' || d.id.startsWith('custom-'))
    && (!category || (category === 'secret' ? d.secret : d.category === category))
    && d.cuisine.includes(clean(p.cuisine)) && (!slot || d.mealSlots.includes(slot))
    && (!p.temp || d.temp === p.temp) && (!p.flavor || d.flavors.some(f => f.includes(clean(p.flavor))))
    && (!p.inFridge || (d.ingredients.length && !missing(pantry, d.ingredients).length))
    && (!p.tasteAxis || d.tasteScores[p.tasteAxis as TasteAxis] >= 3)
    && (!p.ingredient || (ingredient && d.ingredients.includes(ingredient.id)))
    && (p.status !== 'untried' || !dishStats[d.id].eatCount)
    && (p.status !== 'tried' || dishStats[d.id].eatCount)
    && (p.status !== 'liked' || dishStats[d.id].likedByOwner || dishStats[d.id].likedByCompanion)
    && (p.status !== 'wished' || profile.wishes.some(w => !w.done && (w.dishId === d.id || w.dishName === d.name)))
    && (p.status !== 'in_fridge' || !missing(pantry, d.ingredients).length)
    && (p.status !== 'seasonal' || seasonal?.dishes.includes(d))), dishStats, query, index, p.sort, pantry);
  const page = Number.isSafeInteger(p.page) ? Math.max(1, Number(p.page)) : 1;
  const pageSize = Number.isSafeInteger(p.pageSize) ? Math.max(1, Math.min(100, Number(p.pageSize))) : 24;
  const start = (page - 1) * pageSize;
  const dishes = selected.slice(start, start + pageSize).map(d => ({ ...d, dishStats: dishStats[d.id], missing: missing(pantry, d.ingredients) }));
  const stickerIds = method === 'dining_menu' ? dishes.map(d => d.id) : undefined;
  const menu = { dishes, page, pageSize, total: selected.length, seasonal, stickerUrls: diningStickerUrls(dir, state.stickers, stickerIds) };
  if (method === 'dining_menu') return { ...menu, dishStats: Object.fromEntries(dishes.map(d => [d.id, d.dishStats])) };
  const trip = readOutingState(dir).session;
  const activeMarketTrip = trip?.place.usage === 'market' ? {
    tripId: trip.id, placeName: trip.placeName, spot: trip.currentSpot || trip.visited.at(-1)?.spot,
    companion: trip.companion || undefined, startedAt: trip.startedAt,
  } : null;
  const market = refreshMarket(pantry, date, weather.weather, weather.text || weather.weather,
    ctx.diningNearbyMarketEnabled === false ? '' : pantry.favoriteMarket?.name || ctx.nearbyMarket, index);
  const secretCatalog = SECRET_DISHES.map(d => {
    const group = /漫游|摩天轮|探店/.test(d.clue!) ? '漫游' : /递|分享|对方|让给/.test(d.clue!) ? '分享' : '厨房';
    const found = state.unlockedSecrets[d.id];
    return found ? { ...secretVariant(d, found.dishName), group } : { id: d.id, clue: d.clue, group };
  });
  const stats = {
    total: all.length, cuisines: [...new Set(all.map(d => d.cuisine))], flavors: [...new Set(all.flatMap(d => d.flavors))],
    categories: Object.fromEntries([...new Set(all.map(d => d.category))].map(c => [c, all.filter(d => d.category === c).length])),
  };
  const visiblePantry = ctx.neighborhoodEnabled === false
    ? { ...pantry, leftovers: pantry.leftovers.filter(item => !isNeighborhoodLeftover(item)) }
    : pantry;
  return {
    ...state, ...menu, stats, dishStats, radars, pantry: visiblePantry, market, savedMarkets: savedMarkets(dir), ingredients: [...index.values()], profile, wishes: profile.wishes,
    secretCatalog, customDishes, cookPace: ctx.diningCookPace ?? 'light', weather, mealSlot, activeMarketTrip,
  };
}

function preferenceList(value: unknown, state: DiningState) {
  const values = typeof value === 'string' ? words(value) : value;
  if (!Array.isArray(values) || values.some(v => !clean(v) || locked(state, clean(v)))) throw new Error('请填写有效的口味词');
  return [...new Set(values.map(v => clean(v)))];
}

function filterVisiblePantry(pantry: Pantry, includeNeighborhood: boolean): Pantry {
  return includeNeighborhood
    ? pantry
    : { ...pantry, leftovers: pantry.leftovers.filter(item => !isNeighborhoodLeftover(item)) };
}

export function updateDiningCollection(dir: string, method: string, p: Args, includeNeighborhood = true) {
  const id = clean(p.id ?? p.wishId ?? p.itemId ?? p.dishId);
  if (method === 'dining_market_collect_outing') return collectMarketOuting(dir, p.market);
  if (method === 'dining_favorite_market_set') {
    const pantry = readPantry(dir);
    if (p.market === null || p.clear === true) delete pantry.favoriteMarket;
    else {
      const market = normalizeMarket(p.market ?? p);
      if (!market) throw new Error('请填写菜场名称');
      if (p.sceneRef !== undefined) market.sceneRef = clean(p.sceneRef) || undefined;
      pantry.favoriteMarket = market;
    }
    delete pantry.marketCache;
    writePantry(dir, pantry);
    return { ok: true, pantry: filterVisiblePantry(pantry, includeNeighborhood), favoriteMarket: pantry.favoriteMarket ?? null };
  }
  if (method === 'dining_leftover_remove') {
    const pantry = readPantry(dir);
    const index = pantry.leftovers.findIndex(i => i.id === clean(p.leftoverId) && i.eatenAt === undefined
      && (includeNeighborhood || !isNeighborhoodLeftover(i))
      && (i.target === 'companion' || (i.expiresAt !== undefined && i.expiresAt <= Date.now())));
    if (index < 0) throw new Error('只能收回自己留给她的未领留饭，或清理已过期的留饭');
    const [removed] = pantry.leftovers.splice(index, 1);
    writePantry(dir, pantry);
    return { ok: true, pantry: filterVisiblePantry(pantry, includeNeighborhood), removedRoomNoteId: removed?.roomNoteId };
  }
  if (method === 'dining_pantry_remove') {
    const pantry = readPantry(dir);
    const index = pantry.items.findIndex(i => i.id === id);
    if (index < 0) throw new Error('冰箱里没有这份食材');
    pantry.items.splice(index, 1);
    writePantry(dir, pantry);
    return { ok: true, pantry: filterVisiblePantry(pantry, includeNeighborhood) };
  }
  const state = readDiningState(dir);
  if (method === 'dining_ingredient_save' || method === 'dining_ingredient_delete') {
    const items = readCustomIngredients(dir);
    const key = id || clean(p.ingredientId);
    const prev = items.find(i => i.id === key);
    if (key && !prev) throw new Error('只能修改自定义食材');
    const remaining = items.filter(i => i !== prev);
    const pantry = readPantry(dir);
    if (method === 'dining_ingredient_delete') {
      if (!prev) throw new Error('请选择自定义食材');
      if (pantry.items.some(i => i.ingredientId === key) || catalog(dir, state).some(d => d.ingredients.includes(key))) {
        throw new Error('仍有库存或菜谱在使用这份食材，请先移除引用');
      }
    } else {
      const name = clean(p.name ?? prev?.name);
      const aliases = p.aliases === undefined ? prev?.aliases ?? [] : preferenceList(p.aliases, state);
      if (locked(state, name)) throw new Error(unavailable);
      const next = normalizeIngredients([...remaining, {
        id: key || 'ingredient-' + randomUUID(), name, aliases, group: p.group ?? prev?.group,
        defaultZone: p.defaultZone ?? prev?.defaultZone ?? 'fridge',
      }]);
      if (next.length !== remaining.length + 1) throw new Error('请检查食材分组、存放层、名称与别名是否有效或重名');
      remaining.push(next.at(-1)!);
    }
    writeCustomIngredients(dir, remaining);
    if (pantry.marketCache) {
      delete pantry.marketCache;
      writePantry(dir, pantry);
    }
    return { ok: true, ingredient: method === 'dining_ingredient_save' ? remaining.at(-1) : undefined,
      ingredients: [...ingredientIndex(dir).values()] };
  }
  if (method === 'dining_dish_delete') {
    const data = readCustomDishes(dir);
    const dish = lookup(catalog(dir, state), id || clean(p.dish));
    if (!dish || (!dish.id.startsWith('custom-') && !data.overrides[dish.id])) throw new Error('没有可删除的私房菜或修改记录');
    delete data.overrides[dish.id];
    data.custom = data.custom.filter(d => d.id !== dish.id);
    writeCustomDishes(dir, data);
    if (dish.id.startsWith('custom-')) {
      if (state.stickers && state.stickers[dish.id]) {
        delete state.stickers[dish.id];
        writeDiningState(dir, state);
      }
      removeDiningDishFromRoom(dir, dish.id);
      const profile = readDiningProfile(dir);
      let changed = false;
      for (const person of [profile.owner, profile.companion]) {
        if (!person.favoriteDishIds?.includes(dish.id)) continue;
        person.favoriteDishIds = person.favoriteDishIds.filter(id => id !== dish.id);
        changed = true;
      }
      if (changed) writeDiningProfile(dir, profile);
    }
    return { ok: true };
  }
  const profile = readDiningProfile(dir);
  if (method === 'dining_dish_like') {
    const dish = lookup(catalog(dir, state), id || clean(p.dish));
    if (!dish) throw new Error(unavailable);
    const person = p.target === 'companion' ? profile.companion : profile.owner;
    const ids = new Set(person.favoriteDishIds);
    const liked = p.liked ?? !ids.has(dish.id);
    if (typeof liked !== 'boolean') throw new Error('请指定是否喜欢');
    if (liked) ids.add(dish.id);
    else ids.delete(dish.id);
    person.favoriteDishIds = [...ids];
  } else if (method === 'dining_profile_update') {
    let changed = false;
    for (const key of ['owner', 'companion'] as const) {
      const input = p[key] ?? ((p.target ?? 'owner') === key ? p : undefined);
      if (!input || typeof input !== 'object' || Array.isArray(input)) continue;
      const { likes, dislikes, axisAcceptance, favoriteDishIds } = input as Args;
      if (likes === undefined && dislikes === undefined && axisAcceptance === undefined && favoriteDishIds === undefined) continue;
      const person = profile[key];
      if (axisAcceptance !== undefined) {
        if (!axisAcceptance || typeof axisAcceptance !== 'object' || Array.isArray(axisAcceptance)
          || Object.entries(axisAcceptance).some(([k, v]) => !TASTE_AXES.includes(k as TasteAxis)
            || !Number.isFinite(v) || v < 0 || v > 100)) throw new Error('接受度应为 0–100');
        person.axisAcceptance = Object.keys(axisAcceptance).length ? { ...person.axisAcceptance, ...axisAcceptance } : {};
      }
      if (favoriteDishIds !== undefined) {
        const visible = new Set(catalog(dir, state).map(d => d.id));
        if (!Array.isArray(favoriteDishIds) || favoriteDishIds.some(id => !visible.has(id))) throw new Error(unavailable);
        person.favoriteDishIds = [...new Set<string>(favoriteDishIds)];
      }
      if (dislikes !== undefined) person.dislikes = preferenceList(dislikes, state);
      if (likes !== undefined) person.likes = preferenceList(likes, state);
      person.likes = person.likes.filter(s => !person.dislikes.includes(s));
      changed = true;
    }
    if (!changed) throw new Error('请填写主人或伴侣的喜好与忌口');
  } else if (method === 'dining_wish_add') {
    const key = clean(p.dish ?? p.dishName ?? p.name ?? p.dishId);
    if (!key || locked(state, key)) throw new Error(unavailable);
    const dish = lookup(catalog(dir, state), key);
    const dishName = dish?.name ?? key;
    if (!profile.wishes.some(w => !w.done && w.dishName === dishName)) {
      profile.wishes.push({
        id: randomUUID(), dishName, dishId: dish?.id, note: clean(p.note, 500), createdAt: Date.now(), done: false,
      });
    }
  } else {
    const wish = profile.wishes.find(w => w.id === id);
    if (!wish) throw new Error('没有这条想吃清单记录');
    if (method === 'dining_wish_delete') profile.wishes = profile.wishes.filter(w => w !== wish);
    else if (method === 'dining_wish_toggle') {
      const done = p.done ?? !wish.done;
      if (typeof done !== 'boolean') throw new Error('请指定是否已赴约');
      wish.done = done;
      wish.doneAt = done ? wish.doneAt ?? Date.now() : undefined;
      if (!done) delete wish.mealId;
    } else throw new Error('未知的清单操作');
  }
  writeDiningProfile(dir, profile);
  return { ok: true, profile, wishes: profile.wishes, radars: tasteRadars(profile, state.meals, catalog(dir, state)) };
}

function bindPhotos(dir: string, target: DiningSession, p: Args) {
  const id = clean(p.galleryId ?? p.photoId, 160);
  if ([p.setCover, p.unbind, p.clearCover].filter(Boolean).length > 1) throw new Error('一次只能选择一种封面或解绑操作');
  if (p.clearCover === true) {
    target.coverHidden = true;
    return;
  }
  if (p.unbind === true || p.setCover === true) {
    const index = target.photos.findIndex(photo => photo.id === id);
    if (index < 0) throw new Error('没有找到这张餐桌照片');
    const [photo] = target.photos.splice(index, 1);
    if (p.unbind === true) {
      target.interactions = target.interactions.filter(i => i.kind !== 'photo' || i.galleryId !== id);
      for (const i of target.interactions) if (i.galleryId === id) delete i.galleryId;
      if (!target.photos.length) delete target.coverHidden;
    } else {
      target.photos.unshift(photo);
      target.coverHidden = false;
    }
    return;
  }
  const ids = Array.isArray(p.galleryIds) ? p.galleryIds.map(v => clean(v, 160)) : [id];
  if (!ids.length || ids.includes('')) throw new Error('请选择相册照片');
  const gallery = new Map(readGalleryRecords(dir).map(r => [r.id, r]));
  for (const galleryId of new Set(ids)) {
    if (target.photos.some(photo => photo.id === galleryId)) continue;
    const r = gallery.get(galleryId);
    if (!r || (r.category && r.category !== 'photo')) throw new Error('没有找到这张相册照片');
    target.photos.push({ id: galleryId, at: r.createdAt, caption: clean(r.scene || r.prompt, 120) });
  }
}

export function readDiningDishDetail(dir: string, key: string) {
  const state = readDiningState(dir);
  const all = catalog(dir, state);
  const cleanKey = key.startsWith('dining:') ? key.slice(7) : key;
  const dish = lookup(all, cleanKey);
  if (!dish) return null;
  const profile = readDiningProfile(dir);
  const stats = dishStatistics([dish], profile, state.meals)[dish.id];
  const latestMeal = state.meals.find(m => m.dishes.some(d => d.id === dish.id || d.name === dish.name));
  const stickerUrl = diningStickerUrls(dir, state.stickers, [dish.id])[dish.id];
  return {
    dish,
    stats,
    stickerUrl,
    latestMeal: latestMeal ? {
      id: latestMeal.id,
      date: latestMeal.date,
      mode: latestMeal.mode,
      companion: latestMeal.companion,
      rating: latestMeal.rating,
      postcard: latestMeal.postcard,
      summary: latestMeal.summary,
    } : null,
  };
}

export function editDiningMeal(dir: string, method: string, p: Args) {
  const state = readDiningState(dir);
  const id = clean(p.mealId ?? p.id);
  const meal = state.meals.find(m => m.id === id);
  if (method === 'dining_meal_bind_photo') {
    const sessionId = clean(p.sessionId);
    const target = sessionId ? state.session : meal;
    if (!target || (sessionId && (id || target.id !== sessionId))) throw new Error('未找到这顿饭');
    bindPhotos(dir, target, p);
    writeDiningState(dir, state);
    return { ok: true, photos: target.photos, coverHidden: target.coverHidden };
  }
  if (!meal) throw new Error('未找到这篇食记');
  if (method === 'dining_meal_promote_milestone') {
    const cardId = 'dining:' + meal.id;
    const card = readMilestones(dir).find(c => c.id === cardId) ?? upsertMilestone(dir, {
      id: cardId, date: meal.date, kind: 'moment', theme: 'amber',
      title: clean(p.title) || clean((meal.companion ? '一起吃「' : '好好吃了一顿「') + meal.dishes.map(d => d.name).join('、') + '」'),
      companionNote: [...new Set([meal.postcard, meal.summary])].filter(Boolean).join('\n'),
      coverGalleryId: meal.coverHidden ? undefined : meal.photos[0]?.id,
    });
    return { ok: true, card };
  }
  if (method === 'dining_meal_delete') state.meals = state.meals.filter(m => m !== meal);
  else if (method === 'dining_meal_star') {
    if (p.starred !== undefined && typeof p.starred !== 'boolean') throw new Error('请指定是否珍藏');
    meal.starred = p.starred ?? !meal.starred;
  } else throw new Error('未知的食记操作');
  writeDiningState(dir, state);
  return { ok: true, meal };
}

/** 主人不开启餐桌会话，直接往冰箱暖心格单独给伴侣留一份饭。 */
export function addStandaloneLeftover(ctx: DiningToolContext, p: Args) {
  if (ctx.builtinDiningEnabled === false) throw new Error('朝暮小灶未开启');
  const dir = ctx.dataDir;
  const now = (ctx.now ?? new Date()).getTime();
  const state = readDiningState(dir);
  const index = ingredientIndex(dir);
  const pantry = readPantry(dir, index);
  const raw = cleanDish(p.dish ?? p.dishId ?? p.name);
  if (!raw) throw new Error('请填写要留给她的菜名或点心');
  if (locked(state, raw)) throw new Error(unavailable);
  const includeNb = ctx.neighborhoodEnabled !== false;
  if (availableLeftovers(pantry, now, true, includeNb).length >= 20) {
    throw new Error('暖心留饭格里已经留了 20 份啦，先等她吃掉几份或收回一些吧');
  }
  const dishes = catalog(dir, state, index);
  const recipe = lookup(dishes, raw);
  const food = recipe ? undefined : findIngredient(raw, index);
  const serving = recipe
    ? toRef(recipe)
    : toRef(creativeDish(food?.name ?? raw, food ? [food.id] : [], 'leftover-' + randomUUID().slice(0, 8), index, false));
  const shortIds = p.consumePantry === true && serving.ingredients.length
    ? [...new Set(consume(pantry, serving.ingredients))]
    : [];
  const note = clean(p.note ?? p.text, 200) || '给你留了一份，想吃的时候热一下就好。';
  const leftover: DiningLeftover = {
    id: randomUUID(),
    dishName: serving.name,
    dishId: serving.id,
    dish: serving,
    by: '主人',
    target: 'companion',
    note,
    createdAt: now,
  };
  pantry.leftovers.push(leftover);
  writePantry(dir, pantry);
  const shortIngredients = shortIds.length ? names(shortIds, index).split('、').filter(Boolean) : [];
  return { leftover, pantry: filterVisiblePantry(pantry, includeNb), shortIngredients };
}

/** 主人从冰箱随手吃/喝掉 1 份食材，或喊伴侣帮忙把这份食材热/弄来吃喝。 */
export function usePantryItem(dir: string, p: Args, includeNeighborhood = true) {
  const index = ingredientIndex(dir);
  const pantry = readPantry(dir, index);
  const itemId = clean(p.itemId ?? p.id);
  const pos = pantry.items.findIndex(i => i.id === itemId);
  if (pos < 0) throw new Error('冰箱里没有这份食材，可能已经被用掉啦');
  const item = pantry.items[pos];
  const mode = p.mode === 'ask' ? 'ask' : 'eat';
  const note = clean(p.note ?? p.text, 200);
  const zoneLabel = { fridge: '冷藏层', freezer: '冷冻层', pantry: '常温层' }[item.zone] ?? '冰箱';
  const drink = isDrinkName(item.name);
  const sourceText = item.sourceMarket ? '从「' + item.sourceMarket + '」买回来的' : '';

  if (mode === 'eat') {
    const consumed = { ...item };
    if (item.qty > 1) item.qty -= 1;
    else pantry.items.splice(pos, 1);
    writePantry(dir, pantry);
    const verb = drink ? '倒来喝掉了' : '吃掉了';
    const eventText = '【朝暮小灶 · 翻冰箱】主人顺手从冰箱' + zoneLabel + '拿了 1 份' + sourceText + '「' + consumed.name + '」' + verb
      + (note ? '，还说：「' + note + '」' : '。') + '快自然接一句聊聊吧～';
    return {
      ok: true,
      mode,
      item: consumed,
      pantry: filterVisiblePantry(pantry, includeNeighborhood),
      eventText,
      message: '已随手' + (drink ? '喝' : '吃') + '掉 1 份「' + consumed.name + '」。',
    };
  }

  const suggestDish = drink && !/^(热|温|冰)/.test(item.name) ? '热' + item.name : item.name;
  const eventText = [
    '【朝暮小灶 · 翻冰箱求助】主人看了看冰箱' + zoneLabel + '里' + sourceText + '「' + item.name + '」，想请你帮他弄来' + (drink ? '喝' : '吃')
      + (note ? '，并说：「' + note + '」' : '。'),
    '可以直接调用 companion_dining(action="feed", forOwner=true, dish="' + suggestDish + '", note="...") 帮他备好放进冰箱暖心格（会自动用掉冰箱里的' + item.name + '），也可以用 cook(ingredients=["' + item.name + '"]) 一起开小灶，快回他一声吧～',
  ].join('\n');
  return {
    ok: true,
    mode,
    item,
    pantry: filterVisiblePantry(pantry, includeNeighborhood),
    eventText,
    message: '已喊她帮你把「' + item.name + '」弄来' + (drink ? '喝' : '吃') + '啦～',
  };
}
