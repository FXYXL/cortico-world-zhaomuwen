import { enrichDish } from './enrichment.ts';
import { decodeIngredients } from './ingredients.ts';
import type { Category, DiningDish } from './types.ts';

// 同一小节共用菜系、餐段和温度。每行依次为菜名、食材、风味、香气、口感、一口画面、可选别名。
export function recipes(category: Category, cuisine: string, slots: string, temp: DiningDish['temp'], rows: string): DiningDish[] {
  return rows.trim().split('\n').map(row => {
    const [name, codes, flavors, aroma, texture, bite, aliases, ...extra] = row.trim().split(/\s+/);
    if (!bite || extra.length) throw new Error('请检查菜谱列：' + row);
    return enrichDish<Omit<DiningDish, keyof import('./types.ts').RecipeDetail>>({
      id: 'dish-' + name, name, category, cuisine, mealSlots: slots.split(' '), temp,
      flavors: flavors.split('/'), ingredients: decodeIngredients(codes), aroma, texture, bite,
      aliases: aliases?.split('/') ?? [], weather: temp === '热' ? ['cold', 'rain'] : temp === '温' ? ['mild'] : ['hot', 'sunny'],
    });
  });
}
