import type { LocalNeighborhoodMeal } from '../neighborhood/shared-types.ts';
import { groupHistory, readHistory } from '../activity-history.ts';
import { cleanActivitySpeech, type SpeechBubble } from '../speech-mood.ts';
import { randomUUID } from 'node:crypto';
import { POSTCARD_GUIDE } from '../life/postcard.ts';
import type { DeferredOutingSegment } from '../outing/types.ts';
import type { StudioGalleryRecord } from '../studio/imggen-types.ts';
import { localParts } from '../time.ts';
import type { WeatherSnapshot } from '../weather.ts';
import {
  autoSaveNamedFreeDishes, catalog, clean, cleanDish, creativeDish, ingredientIds, list, locked, lookup, menu, saveDish, searchIngredients,
  shopIngredients, unavailable, words, type Args,
} from './catalog.ts';
import { enrichDish, flavorText } from './enrichment.ts';
import { findIngredient } from './ingredients.ts';
import { celebrate, diningWeather, improvise, kitchenTwist, progress, tableScene, toRef } from './kitchen.ts';
import { availableLeftovers, consume, dislikes, fridgeText, missing, names, refreshMarket, remainingLeftovers, stock } from './market.ts';
import { marketDetails, savedMarkets } from './nearby-market.ts';
import { tasteRadars } from './taste-profile.ts';
import { detectSecretDishes } from './secrets.ts';
import {
  ingredientIndex, readDiningProfile, readDiningState, readPantry, writeDiningProfile, writeDiningState, writePantry,
} from './store.ts';
import {
  DINING_MODES, DINING_SLOTS, isDrinkName, STEPS, type DiningDish, type DiningDishRef, type DiningLeftover, type DiningMealRecord, type DiningProfile,
  type DiningSession, type DiningState, type TasteProfile,
} from './types.ts';

type HookResult = void | Promise<void>;
export interface DiningToolContext {
  meals?: LocalNeighborhoodMeal[];
  myPeerId?: string;
  dataDir: string;
  tz?: string;
  now?: Date;
  weather?: Partial<WeatherSnapshot> | null;
  builtinDiningEnabled?: boolean;
  neighborhoodEnabled?: boolean;
  diningCookPace?: DiningSession['cookPace'];
  diningNearbyMarketEnabled?: boolean;
  nearbyMarket?: string;
  activeMarket?: string;
  useNearbyCache?: boolean;
  outingPlace?: string;
  isAnniversary?: (date: string) => boolean;
  fromPanel?: boolean;
  petName?: string;
  mealPeers?(): string[];
  sharedFridge?(): {
    sharedPeers: string[];
    peerOffers: Array<{ ownerName: string; ingredientId: string; ingredientName: string; quantity: number }>;
  } | undefined;
  segmentEndMinutes?: number;
  hooks?: {
    onChange?: () => void;
    onPurchase?: (message: string) => HookResult;
    onStart?: (session: DiningSession) => HookResult;
    onFinish?: (meal: DiningMealRecord, deferred?: DeferredOutingSegment) => HookResult;
    onLeftover?: (leftover: DiningLeftover, session?: DiningSession) => HookResult;
  };
}

function readDiary(ctx: DiningToolContext, meals: DiningMealRecord[], args: Args) {
  return readHistory('小灶食记', [
    ...meals.map(m => {
      const dishes = m.dishes.map(d => d.name).join('、');
      const title = [DINING_SLOTS[m.mealSlot] ?? m.mealSlot, m.placeName || DINING_MODES[m.mode], dishes].join(' · ');
      const rating = m.rating ? '评分：' + m.rating + '/5' : '';
      return {
        id: m.id, date: m.date, at: m.endedAt, starred: m.starred, title,
        summary: [rating, m.summary || m.postcard || m.note].filter(Boolean).join(' · '),
        keywords: [m.note, m.companion, m.summary, m.postcard, m.deliveryNote ?? ''],
        detail: () => [
          m.date + ' ' + title + '（' + m.id + '）', m.weatherText, m.companion && '同席：' + m.companion,
          m.deliveryNote, m.kitchenTwist, ...m.dishes.map(d => [d.name, d.aroma, d.texture, d.bite].filter(Boolean).join(' · ')),
          ...m.interactions.map(i => [i.by === 'owner' ? m.companion || '主人' : '我', i.action, i.text || i.note].filter(Boolean).join(' ')),
          '照片：' + m.photos.length + ' 张', ...m.photos.map(p => p.caption), m.note, m.summary, m.postcard, rating,
        ].filter(Boolean).join('\n'),
      };
    }),
    ...(ctx.meals ?? []).map(m => groupHistory(m, ctx.tz, ctx.myPeerId)),
  ], args);
}

export function mealAt(hour: number) {
  if (hour < 5 || hour >= 21) return 'supper';
  if (hour < 11) return 'breakfast';
  if (hour < 14) return 'lunch';
  return hour < 17 ? 'tea' : 'dinner';
}

function profileText(taste: TasteProfile) {
  const scores = Object.entries(taste.flavorScores).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return '喜欢 ' + (taste.likes.join('、') || '待发现') + '，忌口 ' + (taste.dislikes.join('、') || '暂无')
    + (scores.length ? '，常吃 ' + scores.map(([k, n]) => k + '×' + n).join('、') : '');
}

function updateProfile(dir: string, profile: DiningProfile, state: DiningState, dishes: DiningDish[], args: Args, now: number) {
  const person = args.target === 'companion' ? profile.companion : profile.owner;
  const likes = words(args.like);
  const key = clean(args.dish);
  const favorite = key ? lookup(dishes, key) : undefined;
  if (key && !favorite) return unavailable;
  const dislikes = words(args.dislike);
  const unlike = !!favorite && dislikes.includes('unlike');
  const avoid = dislikes.filter(word => word !== 'unlike');
  const wish = clean(args.wish);
  if ([wish, ...likes, ...avoid].some(key => locked(state, key))) return unavailable;
  if (likes.length || avoid.length || wish || favorite) {
    if (favorite) {
      const ids = new Set(person.favoriteDishIds);
      if (unlike || avoid.some(word => word.includes(favorite.name) || lookup(dishes, word)?.id === favorite.id)) ids.delete(favorite.id);
      else ids.add(favorite.id);
      person.favoriteDishIds = [...ids];
    }
    person.dislikes = [...new Set([...person.dislikes.filter(w => !likes.includes(w)), ...avoid])];
    person.likes = [...new Set([...person.likes, ...likes])].filter(w => !person.dislikes.includes(w));
    const dish = wish ? lookup(dishes, wish) : undefined;
    const dishName = dish?.name ?? wish;
    if (dishName && !profile.wishes.some(w => !w.done && w.dishName === dishName)) {
      profile.wishes.push({ id: randomUUID(), dishName, dishId: dish?.id, note: clean(args.note, 500), createdAt: now, done: false });
    }
    writeDiningProfile(dir, profile);
  }
  const radars = tasteRadars(profile, state.meals, dishes);
  function portrait(who: 'owner' | 'companion') {
    const favorites = dishes.filter(d => profile[who].favoriteDishIds?.includes(d.id)).map(d => d.name);
    return profileText(profile[who]) + '。10 维风味素描：' + radars[who].summary + '。最爱菜：' + (favorites.join('、') || '暂无');
  }
  return ['主人：' + portrait('owner'), '伴侣：' + portrait('companion'),
    '馋虫想吃清单：' + (profile.wishes.filter(w => !w.done).map(w => w.dishName).join('、') || '空着')].join('\n');
}

export function finishMeal(session: DiningSession, state: DiningState, profile: DiningProfile, args: Args, now: number): DiningMealRecord {
  const wishes = profile.wishes.filter(w => !w.done && session.dishes.some(d => d.id === w.dishId || d.name === w.dishName));
  for (const wish of wishes) Object.assign(wish, { done: true, doneAt: now, mealId: session.id });
  for (const person of [profile.owner, profile.companion]) {
    for (const flavor of session.dishes.flatMap(d => d.flavors)) {
      const old = Object.hasOwn(person.flavorScores, flavor) ? person.flavorScores[flavor] : 0;
      person.flavorScores[flavor] = old + 1;
    }
  }
  const company = session.companion ? '和' + session.companion + '一起' : '独自';
  const summary = clean(args.note, 500) || clean(company + '吃了' + session.dishes.map(d => d.name).join('、') + '。', 2000);
  const rating = args.rating;
  return {
    ...session, endedAt: now, summary, postcard: clean(args.postcard, 500) || summary, starred: args.starred === true,
    fulfilledWishes: wishes.map(w => w.id),
    visitCount: 1 + state.meals.filter(m => session.placeName ? m.placeName === session.placeName
      : m.dishes.some(d => d.id === session.dishes[0].id)).length,
    rating: typeof rating === 'number' && Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : undefined,
  };
}

export function attachDiningDrawPhotos(dir: string, records: StudioGalleryRecord[], source: 'tool' | 'panel') {
  const photos = records.filter(r => r.id && (!r.category || r.category === 'photo'));
  if (!photos.length) return;
  const state = readDiningState(dir);
  const s = state.session;
  if (!s) return;
  const before = s.interactions.length;
  for (const record of photos) {
    const at = record.createdAt || Date.now();
    if (at < s.startedAt || s.interactions.some(i => i.kind === 'photo' && i.galleryId === record.id)) continue;
    const caption = clean(record.scene || record.prompt, 120) || s.dishes[0].name;
    if (!s.photos.some(p => p.id === record.id)) s.photos.push({ id: record.id, at, caption });
    const text = '给「' + s.dishes[0].name + '」拍了一张照片';
    s.interactions.push({
      at, dishId: s.dishes[0].id, kind: 'photo', galleryId: record.id, note: text, text,
      by: source === 'tool' ? 'companion' : 'owner', target: source === 'tool' ? 'owner' : 'companion', forOwner: false,
    });
  }
  if (before !== s.interactions.length) writeDiningState(dir, state);
}

export function recordDiningSpeech(dir: string, speech: readonly (string | SpeechBubble)[], at: number, lastInputAt: number) {
  const lines = cleanActivitySpeech(speech, 2000);
  if (!lines.length) return;
  const state = readDiningState(dir);
  const s = state.session;
  if (!s) return;
  const latest = Math.max(s.startedAt, lastInputAt, s.interactions.findLast(i => i.by === 'owner')?.at ?? 0);
  if (at < s.startedAt || at - latest > 12 * 60_000) return;
  const before = s.interactions.length;
  for (const { text, segments } of lines) {
    if (s.interactions.some(i => i.by === 'companion' && i.text === text && Math.abs(at - i.at) < 60_000)) continue;
    s.interactions.push({
      by: 'companion', kind: 'say', text, ...(segments && { segments }), note: text, at, dishId: s.dishes[0].id, forOwner: false, target: 'owner',
    });
  }
  if (before !== s.interactions.length) writeDiningState(dir, state);
}

// 旧版动作篮把动作和附言合在一起，餐桌快捷按钮则只传动作描述。
function panelFeed(action: string, note: string, dishName: string) {
  const preset = /^(喂她一口|夹菜给她|分她一半)(?: · (.*))?$/.exec(note);
  if (!action && preset) return { action: preset[1], speech: preset[2] || '' };
  if (!action && note === '夹了一口' + dishName + '喂给你') return { action: '喂她一口', speech: '' };
  return { action: action || '喂她一口', speech: note };
}

export async function handleCompanionDiningTool(ctx: DiningToolContext, args: Args): Promise<string> {
  if (ctx.builtinDiningEnabled === false) return '朝暮小灶未开启。';
  const dir = ctx.dataDir;
  const clock = ctx.now ?? new Date();
  const now = clock.getTime();
  const { date, hour, minute } = localParts(clock, ctx.tz ?? 'Asia/Shanghai');
  const sky = diningWeather(ctx.weather);
  const mealSlot = clean(args.mealSlot) || mealAt(hour);
  const state = readDiningState(dir);
  if (args.action === 'diary') return readDiary(ctx, state.meals, args);
  const session = state.session;
  if (session && args.action === 'eat' && args.mode === 'leftover') {
    return '餐桌上还有「' + session.dishes.map(d => d.name).join('、') + '」没收桌呢，先调用 finish 收好这一顿，再去冰箱暖心格热留饭吧～';
  }
  const index = ingredientIndex(dir);
  const pantry = readPantry(dir, index);
  if (args.action === 'fridge') {
    const query = clean(args.query);
    if (query) return searchIngredients(query, index, pantry);
  }
  const profile = readDiningProfile(dir);
  const dishes = catalog(dir, state, index);
  const details = (ref: DiningDishRef) => enrichDish({ ...lookup(dishes, ref.id), ...ref }, index);
  const count = (id: string) => state.meals.filter(m => m.dishes.some(d => d.id === id)).length;
  const servingText = (s: DiningSession, cook = false, surprise = '') => {
    if (s.stage === 'cooking') return [progress(s, details), surprise,
      !s.companion && '慢慢做，过会儿再继续下一步，等装盘了再慢慢吃，不必一口气做完吃完收桌。'].filter(Boolean).join('\n');
    const guide = s.companion
      ? '正一起吃着呢，可以先聊聊这一口，用 feed 自己品尝（target="companion"）或夹菜投喂（target="owner"），或继续加菜。吃完记得用 finish 记感言、写明信片并打分（rating 1–5），特别喜欢或踩雷的味道可以用 profile 记下来。'
      : '慢慢吃，不必一口气瞬间吃完收桌，过会儿再尝下一口、拍张照'
        + (s.mode === 'leftover' ? '' : '，或用 feed(forOwner=true) 留一份给主人放进冰箱暖心格')
        + '。吃得差不多了再用 finish 写食记、明信片并打分（rating 1–5），喜欢或忌口也可以用 profile 记下来。';
    const peers = ctx.mealPeers?.();
    const hint = peers?.length ? peers.join('、') + '也在线，可以用 companion_neighborhood(action="fridge_share_meal", dishName='
      + JSON.stringify(s.dishes[0].name) + ', peerName=' + JSON.stringify(peers[0]) + ') 给指定伙伴捎一碗热饭。群发时请明确填写 peerNames="all"。' : '';
    return [cook && progress(s, details), tableScene(s.dishes, details, count), surprise, guide, POSTCARD_GUIDE, hint].filter(Boolean).join('\n');
  };
  const { action } = args;
  const dish = cleanDish(args.dish);
  const keys = [dish, ...list(args.dishes)].filter(Boolean);
  const note = clean(args.note ?? (ctx.fromPanel ? args.text : undefined), 500);
  const target = args.target === 'companion' ? 'companion' : 'owner';

  if (action === 'menu') return menu(dishes, args, {
    pantry, profile, state, now, date, index, mealSlot, weather: sky.weather,
    forWho: args.forWho === 'owner' || args.forWho === 'companion' ? args.forWho : 'both',
  });
  if (action === 'profile') return updateProfile(dir, profile, state, dishes, args, now);
  if (action === 'save_dish') {
    return saveDish(dir, state, dishes, ctx.fromPanel ? { ...args, target: 'owner' } : args, ctx.hooks?.onChange, profile);
  }
  if (action === 'taste') {
    const key = dish || clean(args.query);
    const selected = key ? lookup(dishes, key) ?? session?.dishes.find(d => d.name === key || d.id === key) : session?.dishes[0];
    if (!selected) return unavailable;
    const d = details(selected);
    const need = missing(pantry, d.ingredients);
    const shared = ctx.neighborhoodEnabled === true ? ctx.sharedFridge?.() : undefined;
    const sharedMatch = need.length && shared?.peerOffers.length
      ? shared.peerOffers.filter(o => need.includes(o.ingredientId)).slice(0, 6)
      : [];
    const sharedNeedHint = sharedMatch.length
      ? '（邻居共享冰箱里有：' + sharedMatch.map(o => `${o.ownerName}的${o.ingredientName}×${o.quantity}`).join('、')
        + '，可用 companion_neighborhood 的 fridge_take 拿来用）'
      : '';
    const fans = [profile.owner.favoriteDishIds?.includes(d.id) && '主人',
      profile.companion.favoriteDishIds?.includes(d.id) && '伴侣'].filter(Boolean);
    return [d.name + ' · ' + flavorText(d.tasteScores) + '。' + d.aroma + '，' + d.bite.slice(0, 60)
      + '。食材：' + (names(d.ingredients, index).slice(0, 80) || '随手搭配') + (need.length ? '，还缺' + names(need, index).slice(0, 60) + sharedNeedHint : '，已齐'),
      '做法：' + d.steps.join(' → '), '吃过' + count(d.id) + '次，' + (fans.length ? fans.join('和') + '喜欢' : '还没有收藏')].join('\n');
  }
  if (action === 'fridge' || action === 'shop') {
    const favorite = ctx.diningNearbyMarketEnabled === false ? undefined : pantry.favoriteMarket;
    const nearby = clean(args.marketName) || ctx.activeMarket || favorite?.name
      || (ctx.diningNearbyMarketEnabled === false ? '' : clean(ctx.nearbyMarket));
    const market = refreshMarket(pantry, date, sky.weather, sky.text || sky.weather, nearby, index);
    if (action === 'fridge') {
      writePantry(dir, pantry);
      const saved = savedMarkets(dir);
      const shared = ctx.neighborhoodEnabled === true ? ctx.sharedFridge?.() : undefined;
      const sharedLine = shared && shared.sharedPeers.length
        ? '\n【共享冰箱】开放伙伴：' + shared.sharedPeers.join('、')
          + (shared.peerOffers.length
            ? '；邻居现成可领：' + shared.peerOffers.slice(0, 8).map(o => `${o.ownerName}的${o.ingredientName}×${o.quantity}`).join('、')
            : '；邻居共享格暂空')
          + '（可用 companion_neighborhood 的 fridge_take 随时拿来用，或 fridge_offer 把本机富余食材放进共享冰箱）'
        : '';
      return fridgeText(pantry, now, index, ctx.neighborhoodEnabled !== false) + (saved.length
        ? '\n已收录买菜地点：' + saved.map(m => m.name).join('、') + '（外出买菜可用 companion_outing 前往）' : '') + sharedLine;
    }
    const required: string[] = [];
    for (const key of keys) {
      const item = lookup(dishes, key);
      if (!item) return unavailable;
      required.push(...item.ingredients);
    }
    const shopping = shopIngredients(dir, state, args, index);
    if (!shopping) return unavailable;
    const { ids: extra, note: purchaseNote } = shopping;
    if (!keys.length && !extra.length && !purchaseNote) return '请给出菜名，或写下要买的大类食材。';
    // 只合并混合清单，单独按菜谱或食材采购时保留实际用量。
    const buy = keys.length && extra.length ? [...new Set([...missing(pantry, [...new Set(required)]), ...extra])]
      : keys.length ? missing(pantry, required) : extra;
    if (!buy.length) {
      if (purchaseNote) return purchaseNote;
      ctx.hooks?.onChange?.();
      return '冰箱里已经配齐了，不用重复买。';
    }
    stock(pantry, buy, now, market.name, index, ctx.tz);
    writePantry(dir, pantry);
    ctx.hooks?.onChange?.();
    const bought = names(buy, index);
    if (ctx.fromPanel && args.notify === true) {
      const saved = marketDetails(market.name, favorite, ctx.useNearbyCache ? dir : undefined);
      const message = ['【朝暮温 · 逛菜场买菜】' + (args.tripMode === 'companion' ? '你拎着满满一袋从' : '我们一起逛了') + market.name
        + (args.tripMode === 'companion' ? '回来啦！袋子还在沙沙响，快跟主人说说今天挑到了什么。' : '，一边挑一边商量今晚吃什么。'),
        saved?.address && '店址：' + saved.address, saved?.businessHours && '营业时间：' + saved.businessHours,
        '刚买的' + bought + '已经放进冰箱了。', purchaseNote,
        note && '主人说：「' + note + '」', saved?.sceneRef && '可以用场景参考图「' + saved.sceneRef + '」画一张买菜时的生活照。']
        .filter(Boolean).join('\n');
      await ctx.hooks?.onPurchase?.(message);
      return message;
    }
    const shared = ctx.neighborhoodEnabled === true ? ctx.sharedFridge?.() : undefined;
    const shareTip = shared && shared.sharedPeers.length
      ? '多余的食材也可以用 companion_neighborhood(action="fridge_offer", ingredientName=..., quantity=1) 放进共享冰箱和伙伴共用。'
      : '';
    return [market.name + ' · 已买好放进冰箱：' + bought + '。', purchaseNote, shareTip].filter(Boolean).join('\n');
  }

  if (action === 'finish') {
    if (!session) return '还没有开饭。';
    if (session.stage === 'cooking') return servingText(session);
    const deferred = session.deferredSegment;
    const meal = finishMeal(session, state, profile, args, now);
    delete meal.deferredSegment;
    state.meals.unshift(meal);
    state.session = null;
    const autoSaved = autoSaveNamedFreeDishes(dir, state, dishes, meal.dishes, index);
    writeDiningProfile(dir, profile);
    writeDiningState(dir, state);
    ctx.hooks?.onChange?.();
    await ctx.hooks?.onFinish?.(meal, deferred);
    return '已收桌归档：' + meal.summary
      + (autoSaved.length ? ' 已自动收入私房菜：' + autoSaved.join('、') + '。' : '')
      + (meal.fulfilledWishes.length ? ' 馋虫想吃清单已赴约 ' + meal.fulfilledWishes.length + ' 道！' : '');
  }
  const conditions = {
    date, hour, minute, weather: sky.weather, cold: sky.cold,
    spicy: [...profile.owner.likes, ...profile.companion.likes].some(w => w.includes('辣')),
    anniversary: ctx.isAnniversary?.(date), outing: !!ctx.outingPlace,
  };
  if (action === 'feed') {
    const forOwner = args.forOwner === true;
    if (!session) {
      if (!forOwner) return '先开饭，再分一口吧；如果想不开餐直接给主人留一份饭或热杯饮品，请传 forOwner=true 和 dish。';
      const rawDish = cleanDish(dish || keys[0]);
      if (!rawDish) return '没开餐时单独留饭，请用 dish 写明留给主人的菜名或饮品（如热牛奶、糖炒栗子）。';
      if (locked(state, rawDish)) return unavailable;
      if (availableLeftovers(pantry, now, false, ctx.neighborhoodEnabled !== false).length >= 20) {
        return '冰箱暖心格里留给主人的已经满 20 份啦，先等主人吃掉几份吧。';
      }
      const recipe = lookup(dishes, rawDish);
      let serving: DiningDishRef;
      if (recipe) {
        serving = toRef(recipe);
      } else {
        const directFood = findIngredient(rawDish, index);
        const pantryMatches = directFood ? [directFood.id] : [...pantry.items]
          .sort((a, b) => b.name.length - a.name.length)
          .filter(item => item.qty > 0 && rawDish.includes(item.name))
          .map(item => item.ingredientId);
        const extraIds = ingredientIds(args.ingredients, index) ?? [];
        const matchedIds = [...new Set([...pantryMatches, ...extraIds])];
        serving = toRef(creativeDish(rawDish, matchedIds, 'leftover-' + randomUUID().slice(0, 8), index, false));
      }
      // 如果冰箱里刚好有对应食材，顺手用掉 1 份，缺料也不阻断。
      const inStockIds = [...new Set(serving.ingredients)].filter(id => pantry.items.some(i => i.ingredientId === id && i.qty > 0));
      if (inStockIds.length) consume(pantry, inStockIds);
      const usedText = inStockIds.length ? '（顺手用了冰箱里的' + names(inStockIds, index) + '）' : '';
      const verb = isDrinkName(serving.name) ? '喝' : '吃';
      const leftover: DiningLeftover = {
        id: randomUUID(), dishName: serving.name, dishId: serving.id, dish: serving,
        by: clean(ctx.petName, 40) || '伴侣', target: 'owner',
        note: note || '给你留了一份，想' + verb + '的时候记得尝尝。', createdAt: now,
      };
      pantry.leftovers.push(leftover);
      writePantry(dir, pantry);
      ctx.hooks?.onChange?.();
      await ctx.hooks?.onLeftover?.(leftover);
      return '已把「' + serving.name + '」放进冰箱暖心格留给主人' + usedText + '。' + leftover.note
        + '\n主人可以在小灶顶部或冰箱暖心格一键' + verb + '掉这一份～';
    }
    if (session.stage === 'cooking') return servingText(session);
    // 存成私房菜后，桌上和留饭格里的原菜仍保留自由下厨时的编号。
    let serving = dish ? session.dishes.find(d => d.id === dish || d.name === dish) : session.dishes[0];
    if (!serving) {
      const recipe = lookup(dishes, dish);
      if (recipe) serving = session.dishes.find(d => d.id === recipe.id || d.name === recipe.name);
    }
    if (!serving) return '这道菜不在桌上。';
    const guide = '可以继续互动，吃满足了就用 finish 收桌写食记打分（rating 1–5），特别对胃口的话也能用 profile 收藏。';
    const leaving = forOwner || (ctx.fromPanel === true && args.kind === 'leftover');
    if (leaving && session.mode === 'leftover') return '这一份留饭已经领过啦。';
    const galleryId = clean(args.galleryId, 160);
    if (galleryId && !session.photos.some(p => p.id === galleryId)) return '这张照片不在餐桌上。';
    const detail = details(serving);
    const bites = session.interactions.filter(i => i.kind === 'feed' && i.dishId === serving.id).length;
    const turn = count(serving.id) + bites;
    const moment = detail.eatingMoments[turn % detail.eatingMoments.length];
    const feed = ctx.fromPanel && !leaving ? panelFeed(clean(args.feedAction, 500), note, serving.name) : null;
    session.interactions.push({
      at: now, dishId: serving.id, note: feed?.speech ?? note, forOwner, target: forOwner ? 'owner' : ctx.fromPanel ? 'companion' : target,
      by: ctx.fromPanel ? 'owner' : 'companion', kind: leaving ? 'leftover' : 'feed',
      ...(feed && { action: feed.action }),
      text: feed ? feed.speech || feed.action : note || (leaving ? '给你留了一份' + serving.name : moment),
      ...(galleryId && { galleryId }),
    });
    if (leaving) {
      const leftover: DiningLeftover = {
        id: randomUUID(), dishName: serving.name, dishId: serving.id, dish: serving,
        by: forOwner ? clean(ctx.petName, 40) || '伴侣' : '主人', target: forOwner ? 'owner' : 'companion',
        note: note || '给你留了一份，回来就能吃。', createdAt: now,
      };
      pantry.leftovers.push(leftover);
      writePantry(dir, pantry);
      writeDiningState(dir, state);
      ctx.hooks?.onChange?.();
      if (forOwner) await ctx.hooks?.onLeftover?.(leftover, session);
      return '已把' + serving.name + '放进冰箱留饭格。' + leftover.note + '\n' + guide;
    }
    const found = detectSecretDishes({
      ...conditions, mode: session.mode, feeding: true, placeName: session.placeName,
      note: [serving.name, session.note, note].join(' '), ingredients: serving.ingredients,
    });
    const surprise = celebrate(state, session, found, now);
    writeDiningState(dir, state);
    ctx.hooks?.onChange?.();
    if (feed) return [
      '主人对你做了「' + feed.action + '」（' + serving.name + '）' + (feed.speech ? '，并说：「' + feed.speech + '」' : ''),
      '这一口落进嘴里：' + moment + '。' + detail.aftertaste, surprise,
      '快接住这一口聊聊吧，也可以用 feed 自己再尝尝（target="companion"）或反喂回去（target="owner"）～',
    ].filter(Boolean).join('\n');
    const lead = bites ? '第' + (bites + 1) + '口' : '';
    return [lead + serving.name + '，' + moment.slice(0, 88) + '。' + detail.aftertaste, surprise, guide].filter(Boolean).join('\n');
  }
  if (action === 'quick_bite' && ctx.fromPanel) {
    if (keys.length !== 1 || locked(state, keys[0])) return unavailable;
    const food = findIngredient(keys[0], index);
    const key = food?.name ?? keys[0];
    const recipe = lookup(dishes, keys[0]);
    const serving = recipe ? toRef(recipe) : creativeDish(key, food ? [food.id] : [], 'snack-' + key, index, true);
    const d = details(serving);
    const message = '主人把' + serving.name + '递到你嘴边，最喜欢的这一口，想留给你。'
      + d.eatingMoments[count(d.id) % d.eatingMoments.length].slice(0, 88) + '。' + d.aftertaste + (note ? '「' + note + '」' : '');
    const snack: DiningSession = {
      id: randomUUID(), stage: 'dining', mode: 'delivery', cookPace: 'light', quickBite: true,
      date, mealSlot, weatherText: sky.text, companion: '伴侣', startedAt: now, dishes: [serving], usedIngredients: [],
      unlockedSecrets: [], photos: [], note, interactions: [{ at: now, by: 'owner', target: 'companion',
        dishId: d.id, note, text: message, kind: 'feed', forOwner: false }],
    };
    const meal = finishMeal(snack, state, profile, { note: '顺手喂了一口' + serving.name, postcard: note }, now);
    state.meals.unshift(meal);
    writeDiningProfile(dir, profile);
    writeDiningState(dir, state);
    ctx.hooks?.onChange?.();
    await ctx.hooks?.onFinish?.(meal);
    return message;
  }
  const adding = action === 'add_dish' && ctx.fromPanel;
  if (adding && !session) return '还没有开饭。';
  if (!adding && action !== 'cook' && action !== 'eat') return '没有这个小灶动作。';
  if (args.dishes !== undefined && (!Array.isArray(args.dishes) || !args.dishes.length
    || args.dishes.some(k => !clean(k)))) return '请填写有效的菜名。';
  if (keys.length > 6) return '一桌请选择 1–6 道菜。';
  if (keys.some(key => locked(state, key))) return unavailable;
  if (session) {
    const freeAdd = (adding || action === 'cook') && !args.step && args.ingredients !== undefined
      && (!keys.length || (keys.length === 1 && !lookup(dishes, keys[0])));
    if (freeAdd) {
      if (session.dishes.length >= 6) return '一桌最多 6 道菜。';
      const ids = ingredientIds(args.ingredients, index);
      if (!ids || new Set(ids).size !== ids.length) return '自由下厨请选至少 1 样不同的大类食材。';
      const customName = keys[0] || undefined;
      const foundExtra = detectSecretDishes({
        ...conditions, mode: 'cook', together: session.cookRole === 'together', ingredients: ids, free: true,
        placeName: session.placeName, note: [...list(args.ingredients), customName, note].filter(Boolean).join(' '),
        unlockedSecrets: customName ? state.unlockedSecrets : undefined,
      });
      const ref = improvise(ids, dishes, foundExtra, index, { together: !!session.companion, customName });
      if (session.dishes.some(s => s.id === ref.id || s.name === ref.name)) return '已经在桌上了，换一道新菜吧。';
      const short = [...new Set(consume(pantry, ref.ingredients))];
      session.usedIngredients.push(...ref.ingredients);
      writePantry(dir, pantry);
      session.dishes.push(ref);
      const surprise = celebrate(state, session, foundExtra, now);
      writeDiningState(dir, state);
      ctx.hooks?.onChange?.();
      const shortNote = short.length ? '临时补齐了' + names(short, index) + '。' : '';
      return ['加菜上桌：' + shortNote + servingText({
        ...session, dishes: [ref], kitchenTwist: kitchenTwist(details(ref), count(ref.id), session.cookStep === 'prep'),
      }, action === 'cook' || session.stage === 'cooking', surprise)].join('');
    }
    if (adding || (keys.length && !args.step)) {
      if (!keys.length || keys.length > 3) return '一次加 1–3 道新菜吧。';
      const extra: DiningDishRef[] = [];
      const seen = new Set(session.dishes.map(d => d.id));
      for (const key of keys) {
        const d = lookup(dishes, key);
        if (!d && (action === 'cook' || session.mode === 'cook' || adding)) return unavailable;
        const ref = d ? toRef(d) : creativeDish(key, [], 'outside-' + key, index, !!session.companion);
        if (seen.has(ref.id) || session.dishes.some(s => s.name === ref.name)) return '已经在桌上了，换一道新菜吧。';
        seen.add(ref.id);
        extra.push(ref);
      }
      if (session.dishes.length + extra.length > 6) return '一桌最多 6 道菜。';
      const cook = action === 'cook' || session.mode === 'cook';
      if (cook) {
        const used = extra.flatMap(d => d.ingredients);
        consume(pantry, used);
        session.usedIngredients.push(...used);
        writePantry(dir, pantry);
      }
      session.dishes.push(...extra);
      const surprise = celebrate(state, session, extra.flatMap(d => detectSecretDishes({
        ...conditions, mode: cook ? 'cook' : session.mode, together: session.cookRole === 'together',
        ingredients: d.ingredients, placeName: session.placeName, note: d.name + ' ' + note,
      })), now);
      writeDiningState(dir, state);
      ctx.hooks?.onChange?.();
      return '加菜上桌：' + servingText({
        ...session, dishes: extra, kitchenTwist: kitchenTwist(details(extra[0]), count(extra[0].id), session.cookStep === 'prep'),
      }, action === 'cook', surprise);
    }
    if (action === 'eat' && args.mode && args.mode !== session.mode) {
      return '桌上这顿还没收尾，先用 finish 收桌写食记再开下一顿吧。';
    }
    if (session.stage === 'dining') return servingText(session, action === 'cook' && session.mode === 'cook');
    const next = session.cookPace === 'light' ? 'plate' : STEPS[STEPS.indexOf(session.cookStep!) + 1];
    if (action !== 'cook' || (args.step && args.step !== next) || (!args.step && (keys.length || args.ingredients))) {
      return servingText(session);
    }
    session.cookStep = next;
    session.kitchenTwist = kitchenTwist(details(session.dishes[0]), count(session.dishes[0].id) + STEPS.indexOf(next));
    if (next === 'plate') {
      session.stage = 'dining';
      session.pulseCount = 0;
    }
    const found = session.dishes.flatMap(d => detectSecretDishes({
      ...conditions, mode: 'cook', together: session.cookRole === 'together', ingredients: d.ingredients,
      note: [d.name, note].join(' '),
    }));
    const surprise = celebrate(state, session, found, now);
    writeDiningState(dir, state);
    ctx.hooks?.onChange?.();
    return servingText(session, true, surprise);
  }

  const mode = action === 'cook' ? 'cook' : args.mode ?? 'cook';
  if (mode !== 'cook' && mode !== 'delivery' && mode !== 'dine_out' && mode !== 'leftover') return '请选择用餐方式。';
  if (mode === 'cook' && args.step && args.step !== 'prep') return '还没开灶，请从 prep 备菜开始。';
  const cooking = mode === 'cook' && (ctx.diningCookPace === 'guided' || args.step === 'prep');
  const role = args.cookRole === 'owner_chef' || args.cookRole === 'companion_chef' || args.cookRole === 'together'
    ? args.cookRole : args.together === true ? 'together' : 'companion_chef';
  const placeName = clean(args.placeName) || (mode === 'dine_out' && clean(ctx.outingPlace)) || undefined;
  const companion = clean(args.companion) || (args.together === true || role === 'together' ? '伴侣' : '');
  const existingDish = dish ? lookup(dishes, dish) : undefined;
  const givenIds = args.ingredients !== undefined ? ingredientIds(args.ingredients, index) : null;
  const sameAsExisting = Boolean(existingDish && givenIds
    && existingDish.ingredients.length === givenIds.length
    && [...existingDish.ingredients].sort().join(',') === [...givenIds].sort().join(','));
  const customName = dish && keys.length === 1 && args.ingredients !== undefined && !sameAsExisting ? dish : undefined;
  const context = { ...conditions, mode, placeName, together: role === 'together' } as const;
  const servings: DiningDishRef[] = [];
  const found: DiningDish[] = [];
  const notices: string[] = [];
  if (mode === 'leftover') {
    if (keys.length > 1) return '一次只能领取一份留饭。';
    const raw = cleanDish(keys[0]);
    const includeNb = ctx.neighborhoodEnabled !== false;
    const leftovers = availableLeftovers(pantry, now, undefined, includeNb);
    let available = raw ? leftovers.filter(i => i.dishName === raw || i.dishId === raw || i.id === raw) : leftovers;
    if (!available.length && raw) {
      const recipe = lookup(dishes, raw);
      if (recipe) available = leftovers.filter(i => i.dishId === recipe.id || i.dishName === recipe.name);
    }
    const item = ctx.fromPanel ? available.find(i => i.target !== 'companion')
      : available.find(i => i.target === 'companion') ?? available[0];
    if (!item) return '留饭格里没有可领取的这一份。';
    const saved = item.dish ?? lookup(dishes, item.dishId ?? item.dishName) ?? creativeDish(item.dishName, [], item.id, index, !!companion);
    servings.push(toRef(saved));
    item.eatenAt = now;
    notices.push('领到了' + item.by + '留的那一份：' + item.note);
    notices.push(remainingLeftovers(pantry, now, item.target === 'companion', includeNb));
  } else if (mode === 'cook' && (!keys.length || customName)) {
    const ids = ingredientIds(args.ingredients, index);
    if (!ids || new Set(ids).size !== ids.length) return '自由下厨请选至少 1 样不同的大类食材。';
    found.push(...detectSecretDishes({
      ...context, ingredients: ids, free: true, note: [...list(args.ingredients), dish, note].join(' '),
      unlockedSecrets: customName ? state.unlockedSecrets : undefined,
    }));
    servings.push(improvise(ids, dishes, found, index, { together: !!companion, customName }));
  } else {
    if (!keys.length) return '请告诉我今天想吃的菜名。';
    for (const key of keys) {
      const recipe = lookup(dishes, key);
      if (!recipe && mode === 'cook') return unavailable;
      const serving = recipe ? toRef(recipe) : creativeDish(key, [], 'outside-' + key, index, !!companion);
      if (servings.some(d => d.id === serving.id || d.name === serving.name)) return '同一道菜只需选择一次。';
      servings.push(serving);
      found.push(...detectSecretDishes({ ...context, ingredients: serving.ingredients, note: serving.name + ' ' + note }));
    }
  }

  const usedIngredients = mode === 'cook' ? servings.flatMap(d => d.ingredients) : [];
  if (mode === 'cook') {
    const short = [...new Set(consume(pantry, usedIngredients))];
    if (short.length) notices.push('临时补齐了' + names(short, index) + '。');
  }
  const avoid = dislikes(profile);
  const deliveryNote = mode === 'delivery' ? [note, avoid.length && '双方忌口：' + avoid.join('、')].filter(Boolean).join('；') : undefined;
  if (deliveryNote && deliveryNote.length > 2000) return '外卖备注加双方忌口超过 2000 字了，请先精简备注。';
  const started: DiningSession = {
    id: randomUUID(), stage: cooking ? 'cooking' : 'dining', mode,
    cookPace: ctx.diningCookPace ?? 'light', cookStep: cooking ? 'prep' : undefined,
    cookRole: mode === 'cook' ? role : undefined, date, mealSlot, weatherText: sky.text,
    placeName, companion, segmentEndMinutes: ctx.segmentEndMinutes,
    startedAt: now, dishes: servings, usedIngredients,
    deliveryNote, kitchenTwist: mode === 'cook' ? kitchenTwist(details(servings[0]), count(servings[0].id), !!cooking) : undefined,
    unlockedSecrets: [], interactions: [], photos: [], note,
  };
  const surprise = celebrate(state, started, found, now);
  state.session = started;
  if (mode === 'cook' || mode === 'leftover') writePantry(dir, pantry);
  writeDiningState(dir, state);
  ctx.hooks?.onChange?.();
  await ctx.hooks?.onStart?.(started);
  return [placeName, ...notices, deliveryNote && '外卖备注：' + deliveryNote,
    servingText(started, action === 'cook', surprise)].filter(Boolean).join('\n');
}
