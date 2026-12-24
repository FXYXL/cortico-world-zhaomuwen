import { findIngredient, ingredientsById, type IngredientIndex } from './ingredients.ts';
import { TASTE_AXES, TASTE_LABELS, type DiningDish, type DiningDishRef, type RecipeDetail, type TasteScores } from './types.ts';

type Serving = DiningDishRef & Partial<DiningDish>;

export function creativeDish(name: string, ids: string[], id: string, index: IngredientIndex = ingredientsById, together = false): DiningDishRef {
  const sweet = ids.length && ids.every(key => ['fruit', 'flavor', 'dairy'].includes(findIngredient(key, index)?.group ?? ''))
    && ids.some(key => findIngredient(key, index)?.group === 'fruit');
  const main = ids.length ? findIngredient(ids[0], index)?.name : '';
  return {
    name, id, ingredients: ids, temp: sweet ? '凉' : '温', flavors: [sweet ? '果甜' : '鲜香'],
    aroma: main ? main + '的香气先冒了头' : '一阵香气扑过来',
    texture: sweet ? '清爽细腻' : '越嚼越香', bite: together ? '第一口留给同桌的你' : '热乎乎的第一口先犒劳自己',
  };
}

export function tasteScores(d: Serving, index: IngredientIndex = ingredientsById): TasteScores {
  const tags = d.flavors.join(' ');
  const text = [d.name, tags, d.aroma, d.texture].join(' ');
  const has = (...ids: string[]) => ids.some(id => d.ingredients.includes(id));
  const group = (g: string) => d.ingredients.some(id => index.get(id)?.group === g);
  const dessert = d.category === 'dessert' || /汤圆|蛋糕|大福|布丁|奶冻|甜品/.test(d.name);
  const drink = d.category === 'drink' || /奶茶|咖啡|奶昔|拿铁/.test(d.name);
  const sweet = dessert || drink || group('fruit') && !group('meat') && !group('veg');
  const cold = d.temp === '冰' || d.temp === '凉';
  const meat = group('meat');
  const seafood = has('fish', 'shrimp', 'crab', 'shellfish', 'squid', 'oyster', 'cod', 'scallop', 'salmon', 'eel');
  const broth = /汤|粥|羹|炖|煲|火锅|烫|关东煮/.test(d.name);
  const fat = has('cheese', 'butter', 'cream', 'nuts', 'peanutButter', 'sesamePaste', 'coconutCream');
  const pepper = /麻辣|麻婆|花椒|藤椒|椒麻|酥麻|微麻|麻香/.test(text.replaceAll('芝麻', ''));
  const hot = /辣|红油|剁椒|泡椒|水煮牛|麻婆|毛血旺/.test(text);
  const values: TasteScores = {
    salty: (sweet ? 0 : 2) + (/咸|酱|卤|盐|豉|腊/.test(text) ? 2 : 0) + (meat ? .5 : 0),
    umami: (sweet ? 0 : 1) + (seafood ? 2.5 : meat ? 1.5 : 0) + (has('mushroom', 'egg', 'tomato', 'kelp') ? 1 : 0)
      + (/鲜|蚝油|高汤/.test(text) ? 1.5 : 0) + (broth && !sweet ? .5 : 0),
    sweet: (dessert ? 2.5 : drink ? .5 : 0) + (/微甜/.test(tags) ? .5 : /甜|蜜|糖/.test(text) ? 2 : 0)
      + (group('fruit') || has('honey', 'brownSugar', 'condensed') ? 1 : 0) + (has('corn', 'pumpkin', 'milk') ? .5 : 0),
    sour: (/酸|醋|柠檬|青柠/.test(text) ? 3.5 : 0) + (has('tomato', 'yogurt', 'pineapple', 'citrus', 'lemon', 'strawberry') ? 1 : 0),
    spicy: (/微辣|姜汤圆/.test(text) ? 1 : hot ? 3.5 : has('spicy', 'douban') ? 2 : /辛|黑椒|咖喱/.test(text) ? 1 : 0)
      + (hot && /川|湘|重庆/.test(d.cuisine ?? '') ? .5 : 0) + (hot && has('spicy') ? 1 : 0),
    numbing: pepper ? (/微麻/.test(text) ? 2 : 3.5) + (has('spicy') ? 1 : 0) : 0,
    rich: (meat ? 2 : .5) + (fat ? 2 : 0) + (/醇|浓|厚|焖|炖|卤|红烧|奶|黄油|酱/.test(text) ? 2 : 0)
      + (has('pork', 'beef', 'ribs', 'curry', 'cocoa') ? .5 : 0),
    fresh: (cold ? 2 : .5) + (group('veg') || group('fruit') ? 1 : 0) + (/清|爽|凉拌|沙拉|气泡|薄荷/.test(text) ? 2 : 0),
    crispy: (/酥|脆|咔|焦边/.test(text) ? 3 : 0) + (/煎|炸|烙|烤|锅贴|干煸|曲奇/.test(d.name) ? 1.5 : 0) + (fat && /脆/.test(text) ? .5 : 0),
    warm: cold ? 0 : (d.temp === '温' ? 2 : 3) + (broth ? 1.5 : 0) + (/姜|羊|辣|胡椒|红糖/.test(text) ? .5 : 0),
  };
  for (const key of TASTE_AXES) values[key] = Math.min(5, values[key]);
  return values;
}

export function highlights(scores: TasteScores) {
  return [...TASTE_AXES].sort((a, b) => scores[b] - scores[a]);
}

const methods = {
  tea: ['冲泡', '用热水浸出茶香，滤去茶叶', '趁温调匀配料，沿杯壁缓缓注入', '留一指空隙，擦净杯口', '玻璃杯'],
  coffee: ['萃取', '萃出浓缩咖啡，接住表面的油脂', '按口味调入配料，让咖啡液缓缓沉下去', '端杯前轻晃两圈，保留细沫', '咖啡杯'],
  juice: ['调饮', '果肉去皮去核打细，滤去粗渣', '加入其余饮料轻轻搅匀', '留一片鲜果贴在杯壁', '高脚杯'],
  milk: ['温饮', '小火边搅边温热，锅边冒小泡就离火', '把配料搅到顺滑，滤去结块', '贴着杯壁倒入，撇去浮沫', '陶杯'],
  ice: ['冷冻', '打成细滑底浆，分装进浅盒', '冷冻至凝固，间隔取出翻搅打散冰晶', '用温勺刮出卷，放进冰过的小碗', '玻璃盏'],
  chill: ['冷制', '把熟制的内馅与奶霜分层铺好', '冷藏定型，脱模前用温巾轻捂外壁', '用擦干的温刀切出齐整边角', '白瓷碟'],
  bake: ['烘烤', '拌好面糊或面团，入模放进预热的烤箱', '烤至中心定型、边缘上色再出炉', '移到网架散热后分切', '浅瓷盘'],
  roast: ['烤制', '抹匀腌料，平铺进预热的烤箱', '中途翻面刷汁，烤透至边缘微焦', '静置片刻，焦面朝上码好', '长盘'],
  fry: ['油炸', '沥干水分，分批下油锅炸至熟透', '捞出升温，短暂复炸逼出余油', '架空沥油，撒料后摊开摆', '竹篮'],
  pan: ['香煎', '薄油热锅，铺平后先别急着翻动', '底部定型再翻面，小火煎透', '把金黄的一面朝上，避免叠放', '平盘'],
  steam: ['清蒸', '蒸锅水开再入屉，盖严蒸至中心熟透', '关火稍焖，揭盖时避开冷凝水', '连底碟端出，擦去盘沿水汽', '蒸笼'],
  salad: ['凉拌', '蔬果洗净切匀，需熟制的配料煮透晾凉', '临上桌才淋调汁，轻拌几下', '沥掉多余汁水，堆成小丘', '青瓷碗'],
  soup: ['煨汤', '加水煮开撇沫，转小火煨透主料', '易熟配料最后下，尝汤调味', '先盛料再沿碗边注汤', '深瓷碗'],
  stew: ['焖烧', '热锅煸出香味，加热水没过主料', '小火盖焖至软熟，揭盖收浓汤汁', '先码主料，再浇一勺亮汁', '砂锅'],
  noodle: ['煮面', '另锅煮熟浇头，面下沸水轻拨至断生', '捞出沥水，趁热和汤底或酱汁拌匀', '挑起面条顺势盘好，浇头铺在上面', '大海碗'],
  rice: ['焖饭', '淘米加水焖熟，另锅将配菜烹熟', '拌匀酱汁，米饭稍焖后拨松', '把配菜铺上饭面，淋入原汁', '陶碗'],
  dumpling: ['水煮', '包紧封口，水开下锅用勺背轻推', '浮起后转中火，煮到皮透馅熟', '用漏勺轻托，带少许原汤盛出', '青花碗'],
  wrap: ['卷制', '将馅料分别煮熟摊凉，平铺在底料上', '从近身一侧卷紧，收口向下压实', '刀面蘸水切段，露出彩色截面', '方盘'],
  assemble: ['组合', '分别烤热面包、煎熟夹馅', '抹酱后逐层叠起，轻轻压实', '斜切对半，切面相向摆放', '木盘'],
  wok: ['快炒', '热锅滑油，先下难熟的主料炒透', '添配菜转大火翻匀，沿锅边调味', '趁锅气正足滑进盘心', '浅口盘'],
};

export function technique(d: Serving): keyof typeof methods {
  const n = d.name;
  if (/咖啡|拿铁|美式|摩卡|澳白|卡布|玛奇朵|阿芙佳朵|冷萃/.test(n)) return 'coffee';
  if (/奶茶|乌龙|红茶|奶绿|茶$/.test(n) && !/茶叶蛋/.test(n)) return 'tea';
  if (d.category === 'drink' || /奶昔|果汁|热饮|牛奶|豆乳/.test(n)) return /冰|凉/.test(d.temp) ? 'juice' : 'milk';
  if (/冰淇淋|刨冰|雪葩|绵绵冰|圣代/.test(n)) return 'ice';
  if (/慕斯|提拉米苏|雪媚娘|大福|奶冻|班戟|千层$|奶油蛋糕|黑森林|半块蛋糕/.test(n)) return 'chill';
  if (/汤圆|圆子|水饺|馄饨|抄手/.test(n)) return 'dumpling';
  if (/沙拉|凉拌|拍黄瓜|糖拌|皮蛋拌|蒜泥白肉|水果捞|燕麦杯/.test(n)) return 'salad';
  if (/寿司|包饭|春卷$|饭团|鸡肉蔬菜卷|黄瓜卷/.test(n) && !n.includes('炸')) return 'wrap';
  if (/三明治|汉堡|肉夹馍|贝果|吐司$/.test(n)) return 'assemble';
  if (/炸|油条|油墩|酥肉|盐酥鸡|锅包肉|煎堆|臭豆腐/.test(n) && !n.includes('炸酱')) return 'fry';
  if (/煎|锅贴|烙|铁板|松饼|手抓饼|鸡蛋饼|葱油饼|牛排/.test(n)) return 'pan';
  if (/蒸|包子|烧卖|馒头|花卷|虾饺|肠粉|汤包|糯米鸡|肉包|菜包|流沙包|叉烧包|发糕|双皮奶|蒜蓉粉丝|粽子|青团/.test(n) && !n.includes('烤')) return 'steam';
  if (/蛋糕|蛋挞|曲奇|饼干|布朗尼|可颂|苹果派|舒芙蕾|马卡龙|泡芙|菠萝包|法棍|瓦片/.test(n)) return 'bake';
  if (/烤|串$|焗|披萨|蜜汁叉烧|烧鹅/.test(n)) return 'roast';
  if (/面$|拉面|米线|粉$|河粉|乌冬|凉皮|螺蛳粉/.test(n) && !/炒|千层面/.test(n)) return 'noodle';
  if (/汤|羹|粥|煮|卤水|火锅|麻辣烫|关东煮|部队锅|红豆沙|银耳|糊$|茶叶蛋/.test(n)) return 'soup';
  if (/饭$|丼$/.test(n) && !/炒饭/.test(n)) return 'rice';
  if (/焖|炖|烧|煲|卤|咖喱|可乐|糖醋|东坡肉|麻婆/.test(n)) return 'stew';
  if (/凉|冰/.test(d.temp)) return 'salad';
  return 'wok';
}

const specific: Record<string, string[]> = {
  豆沙青团: ['糯米粉用温艾草汁揉匀，红豆沙分成小球', '面团分剂压扁，包入豆沙捏紧收口', '垫蒸纸，水开后上屉蒸至熟透', '薄刷一层熟油，稍晾再装碟'],
  红糖粽子: ['备好熟白粽，红糖碾散', '粽子隔水蒸至中心热透', '拆线剥叶，趁热撒上红糖', '粽叶折成小舟垫底，一人一只'],
  桂花烤月饼: ['月饼切成小瓣，干桂花用温水泡开', '饼瓣平铺，低温烘至饼皮回酥', '桂花沥干撒在饼面，焖一会儿留香', '沿盘心拼成满月，配一壶茶'],
  番茄炒蛋: ['番茄切块，鸡蛋加一点盐打散', '热油滑蛋，刚凝固就盛起', '炒软番茄压出红汁，倒回鸡蛋兜匀', '撒上葱花，留些汤汁拌饭'],
  蛋炒饭: ['米饭拨散，鸡蛋打匀，葱切末', '热锅滑蛋，趁半凝固倒入米饭', '大火压散翻炒，撒盐和葱花', '粒粒松开后扣进小碗再翻到盘里'],
  麻婆豆腐: ['豆腐切方丁焯水，牛肉剁碎', '炒酥牛肉，煸香豆瓣酱至出红油', '加汤滑入豆腐，小火煨透，分次勾芡', '推入深盘，撒现磨花椒粉'],
  拍黄瓜: ['黄瓜洗净去蒂，用刀背轻拍再切段', '撒少许盐静置，倒去渗出的水', '蒜末、醋与香油调汁，拌到裂缝里', '脆皮朝上，现拌现端'],
  清蒸鲈鱼: ['鲈鱼清理干净，两侧划刀垫姜葱', '水开上锅，大火蒸至最厚处熟透', '倒去腥水，淋蒸鱼豉油', '铺葱丝，浇热油激香'],
  酸辣土豆丝: ['土豆切丝，漂去淀粉沥干', '热油爆香干辣椒，下土豆丝大火快炒', '沿锅边烹醋，撒盐炒至断生', '夹起抖松，趁脆装盘'],
  草莓雪媚娘: ['糯米粉加奶调浆蒸熟，揉入黄油放凉', '奶油冷藏打发，草莓洗净擦干', '糯米皮擀薄，包入奶油和草莓', '捏紧收口朝下，冷藏定型'],
};

export function validTasteScores(value: unknown): value is TasteScores {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== TASTE_AXES.length) return false;
  return TASTE_AXES.every(axis => {
    const score = (value as TasteScores)[axis];
    return Number.isFinite(score) && score >= 0 && score <= 5;
  });
}

/** 支持仅提交部分风味维度，未填写维度自动以推导基准补全。 */
export function mergePartialTasteScores(value: unknown, fallback: TasteScores): TasteScores | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const keys = Object.keys(raw);
  if (!keys.length) return null;
  const merged: TasteScores = { ...fallback };
  for (const key of keys) {
    if (!TASTE_AXES.includes(key as keyof TasteScores)) return null;
    const score = raw[key];
    if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 5) return null;
    merged[key as keyof TasteScores] = score;
  }
  return merged;
}

function hasLines(lines?: string[]): lines is string[] {
  return Array.isArray(lines) && lines.length > 0 && lines.every(line => typeof line === 'string' && line.trim());
}

export function enrichDish<T extends Serving>(d: T, index: IngredientIndex = ingredientsById): T & RecipeDetail {
  const scores = validTasteScores(d.tasteScores) ? d.tasteScores : tasteScores(d, index);
  const method = technique(d);
  const [, heat, season, plate, vessel] = methods[method];
  const names = d.ingredients.map(id => index.get(id)?.name).filter(Boolean).slice(0, 4).join('、') || d.name;
  const main = names.split('、')[0];
  const sweet = scores.sweet >= 3;
  const cold = /冰|凉/.test(d.temp);
  const drink = ['tea', 'coffee', 'milk', 'juice'].includes(method);
  const prep = method === 'dumpling' && /汤圆|圆子/.test(d.name)
    ? '糯米粉加温水揉软，分剂' + (/芝麻|花生/.test(d.name) ? '，备好' + d.name.replace('汤圆', '') + '馅' : '，搓成小圆')
    : drink || ['bake', 'chill', 'ice'].includes(method) ? '按份量备好' + names + '，器具擦干'
    : method === 'noodle' ? '备好' + names + '，浇头切成适口小块'
    : /炒饭/.test(d.name) ? '米饭拨散，配料切丁分别备好'
    : names + (/丝/.test(d.name) ? '分别切细丝' : /片/.test(d.name) ? '改刀成薄片' : '分开处理，按熟得快慢分盘');
  const steps = Object.hasOwn(specific, d.name) ? specific[d.name] : [prep, heat, season, plate];
  const hue = /番茄|西红柿/.test(d.name) ? '一抹番茄红' : scores.spicy >= 3 ? '红亮的油星' : scores.crispy >= 3 ? '金黄的边'
    : /黄瓜|青菜|菠菜|绿|抹茶|西兰花/.test(d.name) ? '一片翠色' : /汤圆|奶|豆腐/.test(d.name) ? '柔白的光泽'
    : /红烧|酱|卤|焖|咖啡|可可/.test(d.name) ? '深琥珀色' : sweet ? '透亮的糖光' : '细碎的亮光';
  const plating = vessel + '里映着' + hue + '，' + (cold ? '外壁凝着小水珠' : d.temp === '温' ? '薄雾贴着边沿' : '热气一缕缕升起');
  const finish = scores.numbing >= 3 ? '舌尖还在轻轻发麻，咽下去才回甘' : scores.spicy >= 3 ? '辣意慢慢退开，喉咙里还暖着'
    : scores.sour >= 3 ? '酸意一收，舌底又泛出一点甜' : sweet ? '甜意化开，喉间留了一线回甘'
    : scores.umami >= 3 ? '咽下去还有一口鲜，忍不住抿抿嘴' : '喉间还留着淡淡的香';
  const eatingMoments = drink ? [
    '贴着杯沿小抿一口，' + d.texture, '双手捧着杯子又喝了一口，' + d.aroma + '漫上来', '仰起脸接住最后一滴，' + d.bite,
  ] : [
    (cold ? '凑近尝了一小口，' : '轻吹两下送进嘴里，') + d.texture,
    '慢慢抿开这一口，' + d.bite,
    '接住递来的' + d.name + '，' + (scores.crispy >= 3 ? '咔嚓咬开，' : '细细一尝，') + d.aroma + '又从鼻尖绕回来',
  ];
  return {
    ...d, tasteScores: scores, steps: hasLines(d.steps) ? d.steps : steps,
    plating: d.plating?.trim() ? d.plating : plating,
    aftertaste: d.aftertaste?.trim() ? d.aftertaste : finish + '，是' + main + '的余香。',
    eatingMoments: hasLines(d.eatingMoments) ? d.eatingMoments : eatingMoments,
  };
}

export function flavorText(scores: TasteScores) {
  return highlights(scores).slice(0, 3).filter(k => scores[k] > 0).map(k => TASTE_LABELS[k] + scores[k]).join('、');
}
