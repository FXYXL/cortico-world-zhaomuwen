import { enrichDish } from './enrichment.ts';
import { getSolarTerm } from '../life/chinese-calendar.ts';
import { decodeIngredients, ingredientsById } from './ingredients.ts';
import type { DiningDish, DiningState, Mode, Weather } from './types.ts';

export interface SecretContext {
  ingredients: string[];
  date: string;
  hour: number;
  minute?: number;
  weather?: Weather;
  rainy?: boolean;
  cold?: boolean;
  free?: boolean;
  together?: boolean;
  feeding?: boolean;
  spicy?: boolean;
  anniversary?: boolean;
  outing?: boolean;
  placeName?: string;
  note?: string;
  mode?: Mode;
  unlockedSecrets?: Record<string, unknown>;
}

function special(key: string, name: string, codes: string, taste: string, clue: string, story: string, temp: DiningDish['temp'] = '热'): DiningDish {
  const [flavor, aroma, texture, bite] = taste.split(' ');
  return enrichDish({
    id: 'secret-' + key, name, ingredients: decodeIngredients(codes), category: 'home', cuisine: '小灶彩蛋',
    mealSlots: ['breakfast', 'lunch', 'tea', 'dinner', 'supper'], temp, flavors: [flavor], aroma, texture, bite,
    weather: [], aliases: [], secret: true, clue, story,
  });
}

const cherry = special('cake', '樱桃归你的那半块蛋糕', '樱油蛋粉', '酸甜 樱桃果香 奶霜轻软 半颗红樱桃沾着一圈奶油', '分蛋糕时，把顶上那颗红果子让给对方', '刀落得有点偏，樱桃那半边总要大一点。', '凉');
const specials = {
  banana: special('banana', '胶状微波炉香蕉', '蕉', '香甜 熟蕉糖香 果冻般轻颤 勺尖拨动一段绿色时间线', '深夜的香蕉，或一次自由实验', '叮的一声，香蕉先一步抵达了明天。', '温'),
  bunny: special('bunny', '青春猪头不会梦到爆炒兔肉', '胡猪青', '咸鲜 葱爆肉香 菜脆肉嫩 两片胡萝卜竖成兔耳', '把胡萝卜、肉和青菜自由拼盘', '只给同桌的人看见的兔耳，从青菜丛探了头。'),
  ramen: special('ramen', '一乐招牌浓郁叉烧拉面', '面猪蛋', '醇鲜 猪骨浓香 面筋肉酥 叉烧边上卧着半个蛋', '雨夜或深夜，给猪肉面加蛋', '掀开小店的帘子，老板又给你们多切了两片叉烧。'),
  gold: special('gold', '会发光的特级黄金炒饭', '饭蛋', '咸香 蛋黄锅香 米粒松弹 翻勺时洒落一盘金星', '两个人一起给米饭裹蛋', '锅盖掀开，金光把两张脸都照亮了。'),
  mapo: special('mapo', '红油滚烫的愉悦麻婆豆腐', '腐牛麻', '麻辣 花椒热香 滚嫩酥麻 红油在豆腐角上聚成一滴', '爱辣或深夜，豆腐遇见牛肉或麻辣底料', '辣得直吸气，筷子却谁也没停。'),
  midnight: special('midnight', '零点小巷厚蛋烧', '蛋', '甜咸 蛋卷煎香 层层软嫩 切面藏着金色年轮', '零点到四点开灶打蛋', '巷子只剩一盏灯，老板把蛋卷一分为二。'),
  ponyo: special('ponyo', '波妞最爱的厚切火腿热拉面', '面火蛋', '鲜咸 火腿汤香 卷面软弹 厚切火腿挤着半颗溏心蛋', '雨点敲窗，火腿蛋面盖好盖子', '闭眼数三下，热气里变出两片大火腿。'),
  ball: special('ball', '软糯到停不下来的神隐肉圆', '猪糯', '浓鲜 肉汁米香 软糯半透 一咬鼓鼓的外皮就瘪了', '漫游探店，或用糯米粉裹肉', '灯笼一盏盏亮起，我们约好吃完这一颗就回家。'),
  honey: special('honey', '应急储备粮·蜂蜜烤肉排', '排蜜', '蜜甜 炭火蜜香 焦边多汁 蜜汁沿骨头流到指节', '一起把蜂蜜刷到肉上', '还没走出营地，应急口粮就被分光了。'),
  udon: special('udon', '暖呼呼山药葱花乌冬', '山面', '鲜咸 葱花汤香 山药滑润 白面带从山药泥里探头', '冷天或夜里煮面', '玻璃蒙了雾，有人替你擦出一小块夜空。'),
  sun: special('sun', '哈尔的培根厚切太阳蛋', '火蛋', '咸香 培根烟香 边脆心嫩 蛋黄映着炉火晃动', '早餐让培根陪着鸡蛋', '炉火嘀咕了两声，还是替我们煎好了早餐。'),
  mochi: special('mochi', '藏着小秘密的草莓大福', '莓糯油', '酸甜 鲜莓乳香 雪皮软黏 红心在白雾里露面', '把草莓和糯米或奶油递到对方嘴边', '没说出口的那句话，悄悄包在草莓旁边。', '凉'),
  curry: special('curry', '咕噜咕噜魔法浓香咖喱锅', '喱土胡鸡', '辛香 咖喱暖香 浓厚挂勺 金色小泡接连破开', '自由下锅，咖喱块再加三样', '搅三圈，锅里的边角料变成了冒险晚餐。'),
  dusk: special('dusk', '夏目猫咪老师的炭烤秋刀鱼', '鱼', '鲜咸 炭火鱼香 皮焦肉细 烤裂的鱼皮透着油光', '傍晚、江边或自由烤鱼', '屋檐下多了一个圆滚滚的等饭背影。'),
  toast: special('toast', '会牵丝的魔导芝士披萨吐司', '吐芝番', '奶咸 吐司烤香 底脆面软 两角之间架起芝士桥', '吐司芝士顶上加番茄或火腿', '咒语念到一半，丝已经拉过了半张桌。'),
  coffee: special('coffee', '星穹特调·不会睡着的深夜冰美式', '咖', '苦甜 烘豆焦香 清冽微苦 冰块浮成几颗星球', '零点到四点的咖啡或可可', '末班列车驶过窗外，杯底还留着星光。', '冰'),
  instant: special('instant', '凌晨两点半溏心蛋泡面', '面蛋', '咸香 面汤葱香 卷面弹韧 蛋黄在面窝里流开', '两点半前后十分钟的蛋面', '窗外都睡了，只有两双筷子还醒着。'),
  moon: special('moon', '月亮掉进碗里的酒酿小圆子', '糯', '甜润 酒酿米香 糯软圆滑 勺子捞起一颗小月亮', '深夜里的一碗糯米甜汤', '分你半碗月色，另一半留给晚安。'),
  melon: special('melon', '偷吃被抓包的冰镇西瓜心', '西', '清甜 西瓜清香 冰沙脆甜 一勺挖进最红那块', '深夜打开西瓜', '冰箱灯亮起时，两把勺子碰在了一起。', '冰'),
  rain: special('rain', '听雨红糖姜撞奶', '糖奶', '辛甜 姜汁奶香 奶面微颤 红糖在奶面画出雨纹', '下雨时给牛奶化点红糖', '我们等雨停，也等这一碗凝起来。', '温'),
  mist: special('mist', '窗起雾时的街角关东煮', '丸萝', '鲜甜 萝卜汤香 丸弹汤热 竹签上挂着透亮汤珠', '天冷或落雨时的丸子', '在起雾的窗上画了两根并排的竹签。'),
  mulled: special('mulled', '冷风天热红酒（无酒精果香版）', '葡橙', '酸甜 柑橘暖香 果汁醇厚 葡萄汁里浮着橙片', '降温时煮葡萄和柑橘', '用两只搪瓷杯碰出冬天的第一声脆响。'),
  clear: special('clear', '初晴柚子气泡水', '橙', '清甜 柚皮清香 气泡细密 柚粒追着阳光往上浮', '晴天来一杯柚子饮料', '拉开窗帘，第一束光正好照进杯子。', '冰'),
  burnt: special('burnt', '焦边也很香的笨蛋煎蛋', '蛋', '咸香 焦脆蛋香 裙边酥薄 小花边轻轻一碰就碎', '自由煎一颗蛋，或煎出焦边', '翻面晚了半拍，倒多了一圈小蕾丝。'),
  dark: special('dark', '只有我们俩封神的暗黑芝士泡面', '面芝', '奶咸 芝士汤香 面卷浓滑 一筷挑起一张芝士网', '面和芝士一起冒险', '试吃前先约定，谁也不许笑。'),
  caramel: special('caramel', '差点糊锅救回来的焦糖布丁', '蛋奶糖', '焦甜 深糖乳香 蛋奶滑嫩 焦糖瀑布滑过勺背', '小灶里相遇的红糖、奶和蛋', '关火的那一秒，糖色刚好变成琥珀。', '温'),
  tomato: special('tomato', '厚重但配两碗饭的灵魂番茄蛋', '番蛋饭', '酸甜 熟番茄蛋香 厚汁裹蛋 最后一勺酱也被米饭吸走', '番茄和蛋多配一碗饭', '说好少吃一点，却同时把空碗递了过去。'),
  solstice: special('solstice', '藏了整颗花生的冬至饺子', '粉果猪', '咸鲜 花生肉香 皮韧馅脆 咬到一粒小小的好运', '冬至包饺子', '今天的福气一人一半。'),
  cake: special('cake', '偷藏大草莓的纪念日奶油蛋糕', '莓油蛋粉', '香甜 鲜莓奶香 轻软湿润 切面露出一整颗红心', '纪念日把草莓藏进奶油', '又多过了一个值得插蜡烛的日子。', '凉'),
  eve: special('eve', '平安夜肉桂烤苹果', '苹糖', '香甜 肉桂果香 果肉绵软 果皮裂开一道蜜缝', '十二月二十四日的苹果', '写着平安的纸条压在烤盘旁边。'),
  wheel: special('wheel', '化了一半的摩天轮棉花糖', '糖', '香甜 糖丝暖香 蓬松即化 一缕糖丝贴住嘴角', '摩天轮旁的一口甜', '转到最高处，云朵只剩半朵。', '温'),
  tea: special('tea', '偷喝最后一口的珍珠奶茶', '茶奶糯', '奶甜 红茶奶香 粉圆弹牙 吸管响起一串小气泡', '分享奶茶的最后一口', '两个人同时谦让，最后一颗珍珠却不见了。', '凉'),
};
specials.cake.aliases.push(cherry.name);
export const SECRET_DISHES = Object.values(specials);

export function containsLockedSecret(unlocked: DiningState['unlockedSecrets'], text: string) {
  return SECRET_DISHES.some(d => !Object.hasOwn(unlocked, d.id)
    && [d.name, d.id, ...d.aliases].some(token => text.includes(token)));
}

export function secretVariant(dish: DiningDish, name?: string) {
  return dish.id === cherry.id && name === cherry.name ? cherry : dish;
}

export function detectSecretDishes(ctx: SecretContext): DiningDish[] {
  const ids = new Set(ctx.ingredients);
  const families: Record<string, string> = {
    bacon: 'ham', sausage: 'ham', pomelo: 'citrus', lemon: 'citrus', duckBlood: 'duck', salmon: 'fish', cod: 'fish',
    lambChops: 'lamb', beefRoll: 'beef', dumplings: 'flour', tangyuan: 'sticky', douban: 'spicy',
  };
  for (const id of ctx.ingredients) if (families[id]) ids.add(families[id]);
  const has = (...codes: string[]) => codes.every(id => ids.has(id));
  const any = (...codes: string[]) => codes.some(id => ids.has(id));
  const meat = [...ids].some(id => ingredientsById.get(id)?.group === 'meat' && !['cod', 'salmon', 'oyster', 'scallop', 'eel', 'fish', 'shrimp', 'crab', 'squid', 'shellfish'].includes(id));
  const cook = !ctx.mode || ctx.mode === 'cook';
  const midnight = ctx.hour < 4;
  const late = midnight || ctx.hour >= 22;
  const rain = ctx.rainy || ctx.weather === 'rain';
  const cold = ctx.cold || ctx.weather === 'cold';
  const place = ctx.placeName ?? '';
  const note = ctx.note ?? '';
  const [y, m, d] = ctx.date.split('-').map(Number);
  const found: DiningDish[] = [];
  function add(dish: DiningDish, ok: unknown) {
    if (ok && !Object.hasOwn(ctx.unlockedSecrets ?? {}, dish.id)) found.push(dish);
  }
  const s = specials;
  add(s.banana, has('banana') && (late || ctx.free));
  add(s.bunny, ctx.free && meat && has('carrot', 'greens'));
  add(s.ramen, has('noodles', 'pork', 'egg') && (late || rain));
  add(s.gold, cook && ctx.together && has('rice', 'egg'));
  add(s.mapo, has('tofu') && any('beef', 'spicy') && (late || ctx.spicy));
  add(s.midnight, cook && midnight && has('egg'));
  add(s.ponyo, rain && has('noodles', 'ham', 'egg'));
  add(s.ball, (ctx.mode === 'dine_out' && (ctx.outing || /夜市|漫游/.test(place))) || (cook && meat && has('sticky')));
  add(s.honey, cook && ctx.together && meat && has('honey'));
  add(s.udon, has('noodles') && (cold || late || ctx.hour >= 18 || ctx.hour < 6));
  add(s.sun, ctx.hour >= 5 && ctx.hour < 11 && has('ham', 'egg'));
  add(s.mochi, ctx.feeding && has('strawberry') && any('sticky', 'cream'));
  add(s.curry, ctx.free && ctx.ingredients.length >= 4 && has('curry'));
  add(s.dusk, has('fish') && (ctx.free || (ctx.hour >= 17 && ctx.hour < 20) || /江|河畔/.test(place)));
  add(s.toast, has('toast', 'cheese') && any('ham', 'tomato'));
  add(s.coffee, midnight && any('coffee', 'cocoa'));
  add(s.instant, ctx.hour === 2 && Math.abs((ctx.minute ?? 0) - 30) <= 10 && has('noodles', 'egg'));
  add(s.moon, late && has('sticky') && !meat);
  add(s.melon, late && has('watermelon'));
  add(s.rain, rain && has('brownSugar', 'milk'));
  add(s.mist, (rain || cold) && has('balls'));
  add(s.mulled, cold && has('grape', 'citrus'));
  add(s.clear, ctx.weather === 'sunny' && has('citrus') && /柚|气泡/.test(note));
  add(s.burnt, cook && has('egg') && ((ctx.free && ids.size === 1) || /焦边|煎糊/.test(note)));
  add(s.dark, cook && has('noodles', 'cheese'));
  add(s.caramel, cook && has('brownSugar', 'milk', 'egg'));
  add(s.tomato, cook && has('tomato', 'egg', 'rice'));
  add(s.solstice, has('flour') && getSolarTerm(y, m, d) === '冬至' && /饺|花生/.test(note));
  if (ctx.feeding && has('cherry', 'cream')) add(cherry, true);
  else add(s.cake, (ctx.anniversary || /纪念日/.test(note)) && has('strawberry', 'cream'));
  add(s.eve, m === 12 && d === 24 && has('apple'));
  add(s.wheel, /摩天轮/.test(place) && (has('brownSugar') || /棉花糖/.test(note)));
  add(s.tea, ctx.feeding && has('tea', 'milk') && /珍珠|最后/.test(note));
  return found;
}
