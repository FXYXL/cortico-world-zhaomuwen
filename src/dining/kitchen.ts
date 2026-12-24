import { createHash } from 'node:crypto';
import { isRain, weatherText, type WeatherSnapshot } from '../weather.ts';
import { technique } from './enrichment.ts';
import type { IngredientIndex } from './ingredients.ts';
import { creativeDish } from './catalog.ts';
import { names } from './market.ts';
import { STEPS, type DiningDish, type DiningDishRef, type DiningSession, type DiningState, type Weather } from './types.ts';

export function diningWeather(snapshot?: Partial<WeatherSnapshot> | null) {
  const { weatherCode: code, temperature: temp, precipitation = 0 } = snapshot ?? {};
  const measuredRain = precipitation > 0 && (code ?? 0) < 51;
  const rainy = isRain(code ?? -1) || measuredRain;
  const cold = (temp !== undefined && temp <= 10) || (code !== undefined && [71, 73, 75, 77, 85, 86].includes(code));
  const weather: Weather = rainy ? 'rain' : cold ? 'cold' : (temp ?? 0) >= 30 ? 'hot'
    : code === 0 || code === 1 ? 'sunny' : 'mild';
  const sky = measuredRain ? '有雨' : code === undefined ? '' : weatherText(code);
  const text = [sky, temp === undefined ? '' : temp + '℃'].filter(Boolean).join(' ');
  return { weather, rainy, cold, text };
}

export function toRef(dish: DiningDishRef): DiningDishRef {
  const { id, name, ingredients, flavors, temp, aroma, texture, bite, customNamed } = dish;
  return { id, name, ingredients, flavors, temp, aroma, texture, bite, ...(customNamed ? { customNamed: true } : {}) };
}

export function improvise(ids: string[], dishes: DiningDish[], found: DiningDish[], index?: IngredientIndex,
  { together, customName }: { together?: boolean; customName?: string } = {}) {
  const special = found.find(d => d.ingredients.length === ids.length && d.ingredients.every(id => ids.includes(id))) ?? found[0];
  if (special) return { ...toRef(special), ingredients: ids };
  const rawId = 'free-' + [...ids].sort().join('-') + (customName ? '-' + customName : '');
  const id = rawId.length <= 48 ? rawId : 'free-' + createHash('sha1').update(rawId).digest('hex').slice(0, 12);
  if (customName) return { ...creativeDish(customName, ids, id, index, together), customNamed: true };
  const standard = dishes.find(d => !d.secret && d.ingredients.length === ids.length && d.ingredients.every(id => ids.includes(id)));
  if (standard) return { ...toRef(standard), ingredients: ids };
  const label = ids.length > 4
    ? names(ids.slice(0, 3), index).replaceAll('、', '') + '等' + ids.length + '样大乱炖'
    : names(ids, index).replaceAll('、', '') + '小拼盘';
  const name = (together ? '两个人的' : '自创') + label;
  return creativeDish(name, ids, id, index, together);
}

export function celebrate(state: DiningState, session: DiningSession, found: DiningDish[], now: number) {
  const lines: string[] = [];
  for (const d of found) {
    if (Object.hasOwn(state.unlockedSecrets, d.id)) continue;
    state.unlockedSecrets[d.id] = {
      dishId: d.id, dishName: d.name, unlockedAt: now, triggerReason: d.clue!, mealId: session.id,
    };
    session.unlockedSecrets.push(d.id);
    lines.push('🎉 惊喜解锁彩蛋菜「' + d.name + '」！' + d.story);
  }
  return lines.join('\n');
}

const twists = {
  wok: ['锅铲一响，葱花蹦到了锅沿', '蒜末在油里跳起了小舞', '热气腾起来，把眼镜蒙白了', '翻锅时一粒金黄的小碎屑落回铲心', '锅边滋啦一声，香气追到门外'],
  boil: ['锅盖轻轻跳了两下', '小泡泡沿着锅边排成一圈', '水汽在窗上画出一朵云', '汤勺捞起一颗圆滚滚的气泡', '揭盖时一滴水正好落在手背旁'],
  dry: ['边角先卷起一圈金边', '油珠滋滋响，像一阵小雨', '香气先从厨房门缝里跑了出去', '翻面时露出一块心形焦斑', '计时器叮了一声，正好和你对视'],
  cold: ['碗沿凝了一圈水珠，顺手画了颗心', '小勺碰响了玻璃碗', '盘沿那一小滴酱恰好像逗号', '最后一点配料分成了对称的两半', '拌匀时一小片食材挂在勺背上'],
  drink: ['杯沿浮起一串小泡', '搅拌匙叮地碰了一下杯壁', '杯底漾开一个小旋涡', '两只杯子刚好倒得一样高', '最后一滴在杯面画了一个圆'],
  prep: ['菜板轻轻响了三下', '两只小碟碰出清脆的一声', '围裙的带子打成了双蝴蝶结', '不约而同伸手去拿同一只碗'],
};

export function kitchenTwist(dish: DiningDishRef, turn = 0, prep = false) {
  const method = technique(dish);
  const pool = prep ? twists.prep : ['juice', 'tea', 'milk', 'coffee'].includes(method) ? twists.drink
    : ['salad', 'chill', 'ice', 'wrap', 'assemble'].includes(method) ? twists.cold
    : ['roast', 'fry', 'bake', 'pan'].includes(method) ? twists.dry
    : method === 'wok' ? twists.wok : twists.boil;
  return pool[(turn + dish.name.charCodeAt(0)) % pool.length] + '。';
}

export function progress(session: DiningSession, details: (d: DiningDishRef) => DiningDishRef & import('./types.ts').RecipeDetail) {
  const step = session.cookStep ?? 'plate';
  const i = STEPS.indexOf(step);
  const next = session.stage === 'cooking' && session.cookPace === 'light' ? 'plate' : STEPS[i + 1];
  const dishes = session.dishes.map(details);
  const aroma = step === 'prep' ? '食材摆满案板' : dishes[0].aroma;
  return [
    step + ' · ' + ['备菜', '掌火', '调味', '装盘'][i] + '，' + aroma,
    ...dishes.map(d => {
      // 私房菜的步骤数不固定，按比例分配到四个下厨阶段。
      const start = Math.floor(i * d.steps.length / STEPS.length);
      const end = Math.floor((i + 1) * d.steps.length / STEPS.length);
      const instruction = d.steps.slice(start, end).join('，') || ['备好食材', '留意火候', '尝尝咸淡', d.plating][i];
      return d.name.slice(0, 30) + '：' + instruction.slice(0, 55);
    }),
    '厨房小奇遇：' + session.kitchenTwist,
    next ? '下一步请用 cook，step=' + next : '开饭啦！',
  ].join('\n');
}

export function tableScene(servings: DiningDishRef[], details: Parameters<typeof progress>[1], count: (id: string) => number) {
  return servings.map(ref => {
    const d = details(ref);
    const n = count(d.id);
    const mark = n ? '第' + (n + 1) + '次吃 · 熟悉的老味道' : '初尝';
    const views = ['闻到' + d.aroma + '，入口' + d.texture, d.aroma + '先扑过来，' + d.texture + '，' + d.bite,
      '凑近闻是' + d.aroma + '，慢慢尝，' + d.texture];
    return d.name.slice(0, 30) + '（' + mark + '）' + d.plating + '。' + views[n % views.length].slice(0, 50) + '。';
  }).join('\n');
}
