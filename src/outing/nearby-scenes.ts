import type { OutingKeepsakeSpec, OutingPlace, OutingTheme } from './types.ts';

function gift(name: string, icon: string, category: string, story: string): OutingKeepsakeSpec {
  return { name, icon, category, story };
}

interface Scene extends Pick<OutingPlace, 'theme' | 'weatherFit' | 'desc' | 'spots' | 'photoAngles' | 'keepsakes'> {
  osm: string[];
  amap: string;
  keywords: string;
  match: RegExp;
}

// 地图只提供地点信息，角落、取景和拾物是按细类创作的漫游参考。
export const scenes: Scene[] = [
  {
    theme: 'cozy', weatherFit: 'indoor', amap: '050500', osm: ['amenity=cafe'],
    keywords: '咖啡馆 咖啡厅 咖啡店 coffee', match: /咖啡|星巴克|瑞幸|coffee|café|cafe/i,
    desc: '等水从滤杯里滴完，窗外的车流也安静了一会儿。',
    spots: ['手冲吧台', '咖啡豆罐前', '临窗双人桌'], photoAngles: ['滤杯下的水滴', '奶泡上的叶子', '杯沿映出的窗格'],
    keepsakes: [
      gift('焦糖色杯垫', 'cup', '纸品', '杯底压出一圈深浅不一的月晕。'),
      gift('豆袋标签', 'bookmark', '收藏卡', '翻到背面，记下第一口尝出的果酸。'),
    ],
  },
  {
    theme: 'cozy', weatherFit: 'indoor', amap: '050800|050900', osm: ['shop=bakery', 'shop=pastry', 'shop=confectionery', 'amenity=ice_cream'],
    keywords: '甜品 烘焙 面包店 糕点店 蛋糕 冰淇淋', match: /烘焙|面包|糕|甜品|甜点|冰淇淋|冰激凌|西点|饼店|bakery/i,
    desc: '隔着玻璃挑了半天，还是想各选一份，切开来换着吃。',
    spots: ['甜点橱窗', '试吃小碟旁', '打包纸袋架'], photoAngles: ['糖霜的细纹', '并排的两只小叉', '纸袋上的折痕'],
    keepsakes: [
      gift('柠檬糖片', 'snack', '甜点', '透过薄薄的糖看过去，街灯也变黄了。'),
      gift('格纹缎带', 'charm', '包装', '拆开点心盒，顺手在腕间系了一圈。'),
    ],
  },
  {
    theme: 'culture', weatherFit: 'indoor', amap: '061205', osm: ['shop=books'],
    keywords: '书店 书屋 书局 艺文', match: /书店|书屋|书局|书城|书坊|书吧|图书音像|bookstore/i,
    desc: '在两排书架之间各挑一本，约好只念给对方听第一句。',
    spots: ['新书长桌', '店员推荐架', '靠墙的矮书梯'], photoAngles: ['错落的书脊', '扉页上的题字', '从书架空隙望过去'],
    keepsakes: [
      gift('烫金书签', 'bookmark', '文具', '夹住两个人恰好喜欢的那一页。'),
      gift('手写荐书卡', 'postcard', '纸品', '只有短短一行，没舍得剧透结尾。'),
    ],
  },
  {
    theme: 'culture', weatherFit: 'indoor', amap: '140500', osm: ['amenity=library'],
    keywords: '图书馆 阅览室 艺文', match: /图书馆|阅览室|自习室|library/i,
    desc: '把手机调成静音，摊开笔记本，用铅笔传几句悄悄话。',
    spots: ['检索台', '期刊阅览区', '窗下自习座'], photoAngles: ['索书号的特写', '台灯下的笔尖', '长桌尽头的光'],
    keepsakes: [
      gift('索书号便笺', 'bookmark', '便笺', '照着这串数字，还能走回同一排架子。'),
      gift('短铅笔', 'charm', '文具', '写到只剩半截，刚好收进笔袋。'),
    ],
  },
  {
    theme: 'culture', weatherFit: 'indoor', amap: '140100|140400', osm: ['tourism=museum', 'tourism=gallery'],
    keywords: '博物馆 美术馆 画廊 艺文', match: /博物|美术|艺术馆|展览|画廊|纪念馆|museum|gallery/i,
    desc: '沿着展线慢慢走，绕过隔墙，又回来多看了一眼。',
    spots: ['序厅导览图', '展签旁', '展厅转角长凳'], photoAngles: ['入口的展名字样', '层叠的门框', '掌心的纪念章'],
    keepsakes: [
      gift('展览折页', 'bookmark', '导览', '喜欢的展厅被偷偷圈了两遍。'),
      gift('素描明信片', 'postcard', '明信片', '背面留了半张，等你补上另一半。'),
    ],
  },
  {
    theme: 'nature', weatherFit: 'outdoor', amap: '110101', osm: ['leisure=park'],
    keywords: '公园 自然 绿地', match: /公园|绿地|森林|park/i,
    desc: '沿小径跟着树影走，走累了就找张长椅听风。',
    spots: ['林荫小径', '草坡边缘', '树下长椅'], photoAngles: ['从枝叶间仰拍', '贴近草尖的露珠', '小径尽头的光'],
    keepsakes: [
      gift('落叶拓印', 'leaf', '拓片', '蜡笔侧着一擦，叶脉就浮了起来。'),
      gift('松果挂件', 'charm', '手作', '走起路来，轻轻敲着背包的拉链。'),
    ],
  },
  {
    theme: 'nature', weatherFit: 'outdoor', amap: '110103', osm: ['leisure=garden'],
    keywords: '植物园 花园 自然', match: /植物园|花园|园艺|garden/i,
    desc: '对照小牌认了一路花名，回头考考谁还记得第一种。',
    spots: ['植物名牌旁', '蕨叶小径', '花圃转弯处'], photoAngles: ['逆光的叶脉', '花蕊上的小虫', '一层层卷起的新芽'],
    keepsakes: [
      gift('花期小历', 'postcard', '纸品', '下次来看花的日子已经画了星号。'),
      gift('蕨叶书签', 'leaf', '文具', '照着叶子的轮廓剪了一排小齿。'),
    ],
  },
  {
    theme: 'street', weatherFit: 'all', amap: '060700', osm: ['amenity=marketplace'],
    keywords: '集市 市场 街巷 美食', match: /市场|集市|夜市|街区|美食街|小吃街|步行街|market/i,
    desc: '顺着叫卖声挤进小巷，走几步就要停下来闻闻新出锅的香气。',
    spots: ['巷口灯牌', '冒汽的摊车', '棚下小板凳'], photoAngles: ['蒸笼的白汽', '一排手写价签', '摊前晃动的灯影'],
    keepsakes: [
      gift('麦芽糖兔', 'snack', '糖画', '长耳朵在纸袋里弯了一点。'),
      gift('汽水瓶盖', 'charm', '瓶盖', '两只瓶盖轻轻一碰，算是干杯。'),
    ],
  },
  {
    theme: 'street', weatherFit: 'indoor', amap: '050100|050200|050300|050700', osm: ['amenity=restaurant', 'amenity=fast_food', 'amenity=food_court'],
    keywords: '餐厅 美食 饭店 餐馆 小吃', match: /餐饮|美食|餐厅|饭店|小吃|餐馆|菜馆|面馆|火锅|restaurant/i,
    desc: '推过菜单，各点一道最想让对方尝尝的菜。',
    spots: ['门口菜牌', '出餐口', '靠墙小桌'], photoAngles: ['碗边的热气', '筷尖夹起的第一口', '桌上两双筷子'],
    keepsakes: [
      gift('小瓷碟', 'cup', '陶瓷', '蓝边上画着一朵小小的花。'),
      gift('薄荷糖', 'snack', '糖果', '结账时拿了一颗，留到回家的路上。'),
    ],
  },
  {
    theme: 'joy', weatherFit: 'indoor', amap: '080601', osm: ['amenity=cinema'],
    keywords: '电影院 影院 影城', match: /影院|电影院|影城|影剧院|cinema/i,
    desc: '预告片刚刚播完，捧着爆米花摸黑找到了相邻的座位。',
    spots: ['电影海报墙', '爆米花柜台', '放映厅入口'], photoAngles: ['并排的座位号', '灯箱里的片名', '散场后的走廊'],
    keepsakes: [
      gift('电影票根', 'ticket', '票据', '背面写着散场后还记得的一句台词。'),
      gift('迷你爆米花桶', 'cup', '纪念品', '最后一颗焦糖味的留给了你。'),
    ],
  },
  {
    theme: 'joy', weatherFit: 'indoor', amap: '080305', osm: ['leisure=amusement_arcade', 'leisure=arcade'],
    keywords: '游戏厅 游乐 电玩城 街机', match: /游戏|电玩|街机|游乐|抓娃娃|arcade/i,
    desc: '把最后两枚游戏币分了，约好这一局谁都不许让。',
    spots: ['换币机旁', '双人街机台', '抓娃娃机前'], photoAngles: ['发亮的按键', '并排的分数', '玻璃柜里的彩灯'],
    keepsakes: [
      gift('星星代币', 'ticket', '代币', '转了好几圈才倒在掌心。'),
      gift('迷你绒兔', 'plush', '玩偶', '第三次才抓到，耳朵还歪着。'),
    ],
  },
];
