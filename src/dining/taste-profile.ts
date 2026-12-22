import { highlights, tasteScores } from './enrichment.ts';
import { TASTE_AXES, TASTE_LABELS, type DiningDish, type DiningMealRecord, type DiningProfile, type DishStats,
  type ForWho, type TasteAxis, type TasteProfile, type TasteRadar, type TasteScores } from './types.ts';

const patterns: Record<TasteAxis, RegExp> = {
  salty: /咸|重盐/, umami: /^(鲜|鲜美|鲜香|鲜味|咸鲜|清鲜|鲜甜)$/, sweet: /甜|糖分/, sour: /酸(?!奶|菜)/,
  spicy: /辣/, numbing: /(?<!芝)麻(?!酱|薯)|花椒|藤椒/, rich: /醇厚|浓郁|油腻|浓香/,
  fresh: /清爽|清淡|清新|清香/, crispy: /酥|脆|锅气/, warm: /暖|热乎|热食/,
};
export const axisWords = (word: string) => TASTE_AXES.filter(k => patterns[k].test(word));

export function computeTasteRadar(person: TasteProfile, meals: DiningMealRecord[], dishes: DiningDish[]): TasteRadar {
  const byId = new Map(dishes.map(d => [d.id, d]));
  const delta = Object.fromEntries(TASTE_AXES.map(k => [k, 0])) as TasteScores;
  function apply(scores: TasteScores, weight: number) {
    for (const k of TASTE_AXES) delta[k] += weight * scores[k] ** 2 / 25;
  }
  for (const meal of meals) {
    const weight = [1, -12, -6, 1, 7, 12][meal.rating ?? 0];
    for (const d of meal.dishes) apply(byId.get(d.id)?.tasteScores ?? tasteScores(d), weight);
  }
  for (const id of person.favoriteDishIds ?? []) {
    const d = byId.get(id);
    if (d) apply(d.tasteScores, 22);
  }
  for (const word of person.likes) {
    for (const k of axisWords(word)) delta[k] += 32;
    const dish = dishes.find(d => d.name === word || d.aliases.includes(word));
    if (dish) apply(dish.tasteScores, 24);
  }
  const banned = new Set(person.dislikes.flatMap(axisWords));
  const scores = {} as TasteScores;
  for (const k of TASTE_AXES) {
    const learned = Math.round(50 + 50 * Math.tanh(delta[k] / 44));
    scores[k] = banned.has(k) ? 0 : Math.min(100, Math.max(0, person.axisAcceptance?.[k] ?? learned));
  }
  const order = highlights(scores);
  const positive = order.filter(k => scores[k] > 50).slice(0, 3).map(k => TASTE_LABELS[k]);
  const avoid = order.reverse().filter(k => scores[k] < 40).slice(0, 3).map(k => TASTE_LABELS[k]);
  return { scores, summary: (positive.length ? '偏爱' + positive.join('、') : '口味还在慢慢探索')
    + (avoid.length ? '，不太吃' + avoid.join('、') + '的菜' : '') };
}

export function tasteRadars(profile: DiningProfile, meals: DiningMealRecord[], dishes: DiningDish[]) {
  return { owner: computeTasteRadar(profile.owner, meals, dishes), companion: computeTasteRadar(profile.companion, meals, dishes) };
}

export function matchScore(d: DiningDish, radars: ReturnType<typeof tasteRadars>, who: ForWho = 'both') {
  let total = 0;
  let sum = 0;
  for (const k of TASTE_AXES) {
    const weight = d.tasteScores[k] ** 2;
    const acceptance = who === 'both' ? (radars.owner.scores[k] + radars.companion.scores[k]) / 2 : radars[who].scores[k];
    total += weight;
    sum += weight * acceptance;
  }
  return total ? Math.round(sum / total) : 50;
}

export function dishStatistics(dishes: DiningDish[], profile: DiningProfile, meals: DiningMealRecord[],
  radars = tasteRadars(profile, meals, dishes)) {
  const customIds = new Map(dishes.filter(d => d.id.startsWith('custom-')).map(d => [d.name, d.id]));
  const history = new Map<string, { meals: Set<string>; last: number; sum: number; ratings: number }>();
  for (const meal of meals) {
    const ids = new Set<string>();
    for (const dish of meal.dishes) {
      ids.add(dish.id);
      const customId = customIds.get(dish.name);
      if (customId) ids.add(customId);
    }
    for (const id of ids) {
      const entry = history.get(id) ?? { meals: new Set<string>(), last: 0, sum: 0, ratings: 0 };
      if (entry.meals.has(meal.id)) continue;
      entry.meals.add(meal.id);
      entry.last = Math.max(entry.last, meal.endedAt);
      if (meal.rating) { entry.ratings++; entry.sum += meal.rating; }
      history.set(id, entry);
    }
  }
  const stats: Record<string, DishStats> = {};
  for (const d of dishes) {
    const entry = history.get(d.id);
    stats[d.id] = {
      eatCount: entry?.meals.size ?? 0, lastEatenAt: entry?.last ?? null,
      avgRating: entry?.ratings ? Number((entry.sum / entry.ratings).toFixed(2)) : null,
      likedByOwner: !!profile.owner.favoriteDishIds?.includes(d.id),
      likedByCompanion: !!profile.companion.favoriteDishIds?.includes(d.id),
      matchScore: matchScore(d, radars),
    };
  }
  return stats;
}
