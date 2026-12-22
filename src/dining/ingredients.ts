import type { Ingredient, PantryItem, Season, Zone } from './types.ts';

export const PANTRY_STAPLES = '盐 白糖 生抽 老抽 蚝油 米醋 料酒 食用油 香油 葱 姜 蒜 干辣椒 花椒 淀粉 胡椒粉 白芝麻'.split(' ');

// 每行依次是菜谱简写、编号、正名、别名、时令和偏好天气。
const codes = new Map<string, string>();
function group(group: Ingredient['group'], defaultZone: Zone, rows: string): Ingredient[] {
  return rows.trim().split('\n').map(row => {
    const [code, id, name, aliases, season = 'all', boost] = row.split(' ');
    if (codes.has(code)) throw new Error('重复的食材简写：' + code);
    codes.set(code, id);
    return {
      id, name, group, defaultZone, aliases: aliases.split('/'), seasons: season.split('/') as Season[],
      weatherBoost: boost as Ingredient['weatherBoost'],
    };
  });
}

export const BUILTIN_INGREDIENTS: Ingredient[] = [
  ...group('veg', 'fridge', `
薯 sweetPotato 红薯 地瓜/番薯/紫薯 autumn/winter cold
芋 taro 芋头 芋艿/芋泥 autumn
带 kelp 海带 海带丝/昆布 all
娃 babyCabbage 娃娃菜 小白菜心 winter
菜 spinach 菠菜 赤根菜 spring
葵 okra 秋葵 黄秋葵 summer
毛 edamame 毛豆 毛豆仁 summer
芹 celery 芹菜 香芹/西芹 spring
韭 chives 韭菜 韭黄 spring
冬 winterMelon 冬瓜 冬瓜片 summer
芽 sprouts 豆芽 绿豆芽/黄豆芽 spring
香 cilantro 香菜 芫荽 all
`),
  ...group('meat', 'freezer', `
血 duckBlood 鸭血 鸭血块 all
肋 lambChops 羊排 烤羊排 winter cold
卷 beefRoll 肥牛卷 肥牛片/肥牛 all cold
培 bacon 培根 烟肉 all
腊 sausage 腊肠 广式腊肠 winter
蚝 oyster 生蚝 牡蛎/蚵仔 winter
鳕 cod 鳕鱼 鳕鱼块 winter
鲑 salmon 三文鱼 鲑鱼 all
鳗 eel 鳗鱼 鳗鱼片 summer
`),
  ...group('meat', 'pantry', `
干 scallop 干贝 瑶柱 all
`),
  ...group('staple', 'freezer', `
圆 tangyuan 汤圆 元宵/糯米圆子 winter cold
饺 dumplings 水饺 饺子/速冻饺子 winter cold
抓 flatbread 手抓饼 手抓饼皮 all
`),
  ...group('staple', 'pantry', `
丝 glassNoodles 粉丝 龙口粉丝/粉条 all
螺 luosifen 螺蛳粉 柳州螺蛳粉 all
意 pasta 意面 意大利面/通心粉 all
粽 zongzi 粽子 肉粽/甜粽 summer
月 mooncake 月饼 广式月饼 autumn
绿 mungBean 绿豆 绿豆仁 summer hot
`),
  ...group('fruit', 'fridge', `
蓝 blueberry 蓝莓 蓝莓果 summer
荔 lychee 荔枝 妃子笑 summer
柚 pomelo 柚子 红柚/蜜柚 autumn
柠 lemon 柠檬 黄柠檬/青柠 summer
鳄 avocado 牛油果 鳄梨 all
枣 jujube 红枣 大枣 autumn
`),
  ...group('dairy', 'fridge', `
浓 coconutCream 椰浆 浓椰浆 summer
皮 beanSkin 豆皮 千张/豆腐皮 all
`),
  ...group('flavor', 'pantry', `
酿 fermentedRice 酒酿 醪糟/甜酒酿 winter
生 peanutButter 花生酱 花生泥 all
糊 sesamePaste 芝麻酱 麻酱 all
瓣 douban 豆瓣酱 郫县豆瓣酱 all
沙 shacha 沙茶酱 沙茶 all
桂 osmanthus 桂花 糖桂花 autumn
`),
  ...group('veg', 'fridge', `
青 greens 青菜 小白菜/油菜/菠菜/生菜/菜心/芥菜/空心菜/蔬菜/绿叶菜 spring
胡 carrot 胡萝卜 红萝卜/胡萝卜丁 autumn
番 tomato 番茄 西红柿/小番茄 summer hot
土 potato 土豆 马铃薯/洋芋 autumn cold
菇 mushroom 菌菇 香菇/平菇/蘑菇/金针菇/口蘑/杏鲍菇/木耳/松茸 autumn rain
瓜 cucumber 黄瓜 青瓜/小黄瓜 summer hot
椒 pepper 青椒 甜椒/辣椒/彩椒/尖椒/红椒/泡椒/小米辣 summer
茄 eggplant 茄子 紫茄/长茄 summer
白 cabbage 白菜 娃娃菜/酸菜/包菜/卷心菜/泡菜/甘蓝 winter cold
萝 radish 白萝卜 萝卜/萝卜干 winter cold
笋 bamboo 竹笋 春笋/冬笋/笋干/莴笋 spring/winter
藕 lotus 莲藕 藕片/藕带 autumn
豆 beans 豆角 四季豆/豇豆/豌豆/毛豆/豆芽/荷兰豆 summer
洋 onion 洋葱 紫洋葱/洋葱圈 all
南 pumpkin 南瓜 贝贝南瓜/冬瓜/丝瓜 autumn
山 yam 山药 芋头/芋泥/红薯/地瓜/紫薯 autumn/winter cold
玉 corn 玉米 玉米粒/玉米面 summer/autumn
花 broccoli 西兰花 菜花/花菜/西蓝花 spring
`),
  ...group('meat', 'freezer', `
猪 pork 猪肉 五花肉/里脊/肉末/肉丝/肉馅/瘦肉/叉烧/猪排/兔肉/肉类/肉 all
牛 beef 牛肉 肥牛/牛排/牛腩/牛柳/牛筋 all cold
鸡 chicken 鸡肉 鸡腿/鸡胸肉/鸡翅/鸡爪/鸡丁/鸡块 all
羊 lamb 羊肉 羊排/羊腿 winter cold
排 ribs 排骨 肋排/仔排/肉排 all rain
火 ham 火腿 培根/午餐肉/香肠/腊肠/腊肉/火腿肠 all
鸭 duck 鸭肉 鸭腿/鸭胸/烤鸭/鸭血 all
鱼 fish 鱼 鱼肉/鱼片/鲈鱼/鲫鱼/秋刀鱼/三文鱼/带鱼/鳕鱼/金枪鱼 all
虾 shrimp 虾 虾仁/大虾/虾米/龙虾/河虾 summer
蟹 crab 蟹 螃蟹/蟹黄/蟹棒 autumn
贝 shellfish 贝类 花甲/蛤蜊/生蚝/扇贝/海鲜 summer
鱿 squid 鱿鱼 墨鱼/章鱼/八爪鱼 summer
丸 balls 丸子 鱼丸/肉丸/牛肉丸/关东煮 all cold
肚 offal 内脏 肥肠/猪肝/毛肚/牛肚/猪肚/腰花 all
`),
  ...group('dairy', 'fridge', `
蛋 egg 鸡蛋 蛋/蛋液/皮蛋/咸蛋/鹌鹑蛋/鸭蛋 all
腐 tofu 豆腐 嫩豆腐/老豆腐/豆干/油豆腐/腐竹/豆皮/豆花 all rain
奶 milk 牛奶 鲜奶/奶/乳品/奶粉 all cold
芝 cheese 芝士 奶酪/奶油奶酪/起司 all
油 cream 淡奶油 奶油/鲜奶油/忌廉 all
酸 yogurt 酸奶 酸乳/希腊酸奶 summer hot
黄 butter 黄油 牛油/无盐黄油 all
浆 soy 豆浆 豆乳/黄豆/豆奶 all
椰 coconut 椰奶 椰浆/椰子/椰汁/椰蓉 summer hot
`),
  ...group('staple', 'pantry', `
饭 rice 米饭 米/大米/白饭/剩饭/粳米/白米饭 all
面 noodles 面条 面/拉面/挂面/乌冬/乌冬面/泡面/方便面/意面/意大利面 all rain
粉 flour 面粉 小麦粉/饺子皮/馄饨皮/面团/饼皮 all
糯 sticky 糯米粉 糯米/年糕/汤圆/麻薯/酒酿 all cold
吐 toast 吐司 面包/法棍/面包糠/汉堡胚 all
米 vermicelli 米粉 粉丝/河粉/米线/粉条/凉皮/米浆 all
麦 oats 燕麦 麦片/杂粮/小米/藜麦/大麦 all
红 redbean 红豆 豆沙/绿豆/薏米/黑豆 all
茶 tea 茶叶 红茶/绿茶/乌龙/茶/茉莉茶 all
咖 coffee 咖啡 浓缩咖啡/咖啡豆/咖啡粉/美式 all
`),
  ...group('fruit', 'fridge', `
蕉 banana 香蕉 芭蕉/冻香蕉 all
莓 strawberry 草莓 蓝莓/树莓/莓果 spring
苹 apple 苹果 青苹果/红苹果 autumn
橙 citrus 柑橘 橙子/柠檬/柚子/橘子/金桔/青柠 winter
西 watermelon 西瓜 西瓜心/哈密瓜 summer hot
芒 mango 芒果 芒果肉/百香果 summer
桃 peach 桃子 水蜜桃/黄桃/蜜桃 summer
梨 pear 雪梨 梨/香梨 autumn
葡 grape 葡萄 提子/葡萄干/葡萄汁 autumn
樱 cherry 樱桃 车厘子/樱桃酱 summer
菠 pineapple 菠萝 凤梨/菠萝片 summer
`),
  ...group('flavor', 'pantry', `
喱 curry 咖喱块 咖喱/咖喱粉 all rain
麻 spicy 麻辣底料 火锅底料/豆瓣酱/辣酱/红油/麻辣 all cold
酱 ketchup 番茄酱 茄汁/番茄沙司 all
黑 pepperSauce 黑椒酱 黑胡椒酱/黑椒汁 all
蜜 honey 蜂蜜 蜜糖/洋槐蜜 all
糖 brownSugar 红糖 黑糖/黄糖/糖浆 all cold
抹 matcha 抹茶粉 抹茶/绿茶粉 all
可 cocoa 可可粉 可可/巧克力/黑巧 all
炼 condensed 炼乳 炼奶/甜炼乳 all
果 nuts 坚果碎 花生/芝麻酱/杏仁/核桃/腰果/栗子/花生酱/芝麻/开心果/坚果 all
`),
];

export const ingredientsById = new Map(BUILTIN_INGREDIENTS.map(item => [item.id, item]));
export type IngredientIndex = ReadonlyMap<string, Ingredient>;
export function findIngredient(text: string, index: IngredientIndex = ingredientsById) {
  if (index.has(text)) return index.get(text);
  const all = [...index.values()];
  return all.find(i => i.name === text) ?? all.find(i => i.aliases.includes(text));
}
export function decodeIngredients(codesText: string): string[] {
  return [...codesText].map(code => {
    const id = codes.get(code);
    if (!id) throw new Error('未知食材：' + code);
    return id;
  });
}

export function evaluateFreshness(item: Pick<PantryItem, 'zone' | 'boughtAt'>, nowMs: number) {
  const days = Math.floor((nowMs - item.boughtAt) / 86400000);
  if (days < 3) return 'fresh';
  if (item.zone !== 'fridge') return 'steady';
  return days < 5 ? 'soon' : 'urgent';
}
