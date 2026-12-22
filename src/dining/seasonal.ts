import { getChineseCalendarDay as getChineseDayInfo } from '../life/chinese-calendar.ts';
import type { DiningDish, DiningState } from './types.ts';

const calendar: Record<string, string> = {
  小寒: '羊肉 暖锅 鸡汤 糯米 煲仔饭|手冷就先捧一碗热汤吧。',
  大寒: '八宝粥 牛腩 炖鸡 排骨 年糕|最冷的时候，把锅子炖得咕嘟响。',
  立春: '春卷 春饼 春笋 韭菜 盒子|一起咬一口春天。',
  雨水: '春笋 山药 菌菇 豆腐 鸡汤|窗边听雨，碗里尝鲜。',
  惊蛰: '雪梨 梨 核桃 春笋 鸡蛋|给你留了一盅清甜的梨。',
  春分: '鸡蛋 春笋 荠菜 韭菜 菠菜|今天试着把一枚鸡蛋立起来吧。',
  清明: '青团 艾草 荠菜 春笋 糯米 豆沙|踏青回来，尝尝这一口春绿。',
  谷雨: '龙井 春笋 香椿 乌龙 绿茶|最后一场春雨，配一杯新茶。',
  立夏: '茶叶蛋 鸡蛋 蚕豆 豌豆 米饭|碰个蛋，迎接夏天。',
  小满: '苦菜 黄瓜 小麦 凉面 豆花|清清爽爽，吃到刚好满足。',
  芒种: '梅子 酸梅 绿豆 麦 黄瓜|忙里偷闲，来点酸甜的。',
  夏至: '凉面 冷面 拌面 凉皮 西瓜|日头长，面条也长。',
  小暑: '莲藕 绿豆 西瓜 冰粉 凉面|给你切好冰凉的瓜。',
  大暑: '西瓜 冰粉 酸梅 绿豆 仙草 刨冰|蝉声正响，来碗碎冰吧。',
  立秋: '红烧肉 东坡肉 牛腩 排骨 西瓜|一起贴秋膘，分你一块最香的。',
  处暑: '鸭 雪梨 银耳 萝卜|夏天收尾了，慢慢煨一锅鸭。',
  白露: '桂花 酒酿 雪梨 银耳 龙眼|露水凉了，给你温一碗甜汤。',
  秋分: '蟹 桂花 莲藕 芋头 栗|秋色正好，分一只蟹吧。',
  寒露: '芝麻 菊花 蟹 山药 核桃|捧一碗芝麻香，看窗外秋色。',
  霜降: '柿子 萝卜 牛肉 栗 南瓜|霜落下来，砂锅该开盖了。',
  立冬: '水饺 饺子 羊肉 牛腩 锅|第一口冬天要热腾腾的。',
  小雪: '糍粑 腊肉 腊味 红糖 火锅|趁糍粑还软，蘸点红糖。',
  大雪: '羊肉 萝卜 砂锅 牛腩 排骨|雪天适合围着热锅慢慢聊。',
  冬至: '饺子 水饺 汤圆 羊肉 酒酿 圆子|夜最长，第一颗圆子留给你。',
  除夕: '饺子 水饺 清蒸鲈鱼 年糕 四喜丸子 虾|年夜饭开席，年年有余。',
  春节: '水饺 饺子 年糕 春卷 鱼 甜汤|新年第一餐，吃得热热闹闹。',
  元宵节: '汤圆 元宵 圆子 酒酿 芝麻|看灯回来，碗里的月亮还热着。',
  龙抬头: '春饼 面条 水饺 猪肉 炒豆|挑一筷龙须，讨个好彩头。',
  端午节: '粽子 糯米鸡 咸鸭蛋 糯米 茶叶蛋|粽叶香里，咸甜各留一份。',
  七夕: '巧果 巧克力 草莓 奶油蛋糕 樱桃|今天的甜点一人一半。',
  情人节: '巧克力 草莓 提拉米苏 牛排 红酒|喜欢的那一口，想先递给你。',
  中秋节: '月饼 桂花 芋头 蟹 柚子 汤圆|月亮圆了，桌边也坐满了。',
  重阳节: '重阳糕 菊花 萝卜糕 发糕 桂花 栗|登高回来，分一块松软的糕。',
  腊八节: '腊八粥 八宝粥 红豆 粥 糯米|粥熬开了，离年也近了。',
  平安夜: '苹果 肉桂 热可可 红酒 烤鸡|把平安和苹果一起递给你。',
  圣诞节: '烤鸡 姜饼 热可可 肉桂 蛋糕|烤箱叮的一声，礼物上桌啦。',
  小年: '饺子 水饺 糖 年糕|灶台收拾好了，尝块甜的。',
  南方小年: '年糕 汤圆 糍粑 糖|厨房里已经有年味了。',
  元旦: '年糕 汤圆 水饺 火锅|新的一年从热乎乎的早餐开始。',
  儿童节: '冰淇淋 蛋糕 可乐 布丁|今天一起当小朋友。',
  国庆节: '长寿面 牛肉面 烤鸭 红烧|长假第一餐，一起尝尝家乡味。',
  万圣夜: '南瓜 糖 巧克力 苹果|今晚的南瓜变成了点心。',
  母亲节: '鸡汤 蒸蛋 鲈鱼 蛋糕|把拿手的家常菜端给妈妈。',
  父亲节: '牛肉 排骨 鱼 虾|留一桌爸爸喜欢的菜。',
  感恩节: '烤鸡 南瓜 苹果派 土豆泥|谢谢你又陪我吃了一顿饭。',
};

export function seasonalMenu(date: string, dishes: DiningDish[], unlocked: DiningState['unlockedSecrets'] = {}) {
  const day = getChineseDayInfo(date);
  const tag = day && [day.lunarFestival, day.solarTerm, day.solarFestival].find(t => calendar[t]);
  if (!tag) return null;
  const [words, greeting] = calendar[tag].split('|');
  const keywords = words.split(' ');
  const match = (d: DiningDish) => keywords.reduce((best, k, i) => Math.max(best,
    d.name.includes(k) ? 100 - i : d.aliases.some(a => a.includes(k)) ? 60 - i
      : d.aroma.includes(k) || d.bite.includes(k) ? 30 - i : 0), 0);
  const ranked = dishes.filter(d => !d.secret || Object.hasOwn(unlocked, d.id))
    .map(d => ({ d, score: match(d) })).filter(r => r.score).sort((a, b) => b.score - a.score);
  const title = '今日' + tag + ' · ' + (tag === '冬至' ? '吃饺子还是汤圆呀？' : greeting);
  return { tag, title, greeting, keywords, dishes: ranked.slice(0, 6).map(r => r.d) };
}
