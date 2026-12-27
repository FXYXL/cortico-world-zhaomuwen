import type { RoomAction, RoomModel3d, RoomObject, RoomSpace, RoomVector } from '../../../room/types.ts';
import { cameraFrame, roomComposition } from '../../../room/diorama.ts';

type Prop = { id: RoomModel3d; label: string; icon: string; hint: string; hover: string; action: RoomAction };
const cue = (text: string): RoomAction => ({ type: 'send_cue', text });

export const props3d: Prop[] = [
  { id: 'vinyl_player_3d', label: '复古黑胶唱片机', icon: '🎶', hint: '一起听歌', hover: '点击飘出音符 · 发送轻互动', action: cue('我放上了黑胶唱片，今晚你想一起听什么？') },
  { id: 'cat_bed_3d', label: '毛绒猫窝', icon: '🐱', hint: '邀请小憩', hover: '点击冒出爱心 · 邀她小憩', action: cue('我把软乎乎的猫窝铺好啦，来一起打个盹吧。') },
  { id: 'star_lamp_3d', label: '四角星小夜灯', icon: '✨', hint: '开关暖灯', hover: '点击切换暖灯 · 点亮星芒', action: { type: 'toggle_lamp' } },
  { id: 'tea_cake_3d', label: '草莓奶油下午茶', icon: '🍰', hint: '邀约下午茶', hover: '点击冒出热气 · 邀她喝茶', action: cue('来分一块草莓奶油蛋糕吧，最大的草莓留给你。') },
  { id: 'camera_mini_3d', label: '复古拍立得', icon: '📸', hint: '打开生图工坊', hover: '点击闪出星光 · 打开生图工坊', action: { type: 'navigate', target: 'imggen', subTab: 'draw' } },
  { id: 'game_console_3d', label: '双摇杆掌机', icon: '🎮', hint: '约玩游戏', hover: '点击绽放星光 · 邀她玩一局', action: cue('我拿起了手柄，要不要一起玩一局双人游戏？') },
  { id: 'wish_jar_3d', label: '许愿星星瓶', icon: '🌠', hint: '一起许愿', hover: '点击点亮星星 · 一起许愿', action: cue('星星瓶亮起来了，我们各许一个愿望吧。') },
  { id: 'plush_bear_3d', label: '领结小熊', icon: '🧸', hint: '送个拥抱', hover: '点击飘出爱心 · 送个拥抱', action: cue('我让小熊捎了一个大大的拥抱给你。') },
  { id: 'aroma_diffuser_3d', label: '木纹香薰机', icon: '🫧', hint: '聊聊香气', hover: '点击升起薄雾 · 聊聊香气', action: cue('香薰机冒起了雾，今天想让房间闻起来像什么？') },
  { id: 'mini_books_3d', label: '羽毛笔与手账', icon: '📚', hint: '打开生活手记', hover: '点击闪出星光 · 打开生活手记', action: { type: 'navigate', target: 'journal' } },
  { id: 'hotpot_table_3d', label: '双人围炉小火锅', icon: '🍲', hint: '一起吃饭', hover: '点击冒出热气 · 邀她吃饭', action: cue('小火锅咕嘟咕嘟响了，一起来吃饭吧，你想先涮什么？') },
  { id: 'coffee_maker_3d', label: '手冲咖啡角', icon: '☕', hint: '为你手冲一杯', hover: '点击升起热气 · 邀她喝咖啡', action: cue('我磨好了咖啡豆，给你手冲一杯，想加点奶吗？') },
  { id: 'retro_tv_3d', label: '复古游戏电视', icon: '📺', hint: '一起看剧', hover: '点击闪出星光 · 邀她追剧', action: cue('电视打开啦，要不要窝在沙发一起追剧？') },
  { id: 'guitar_3d', label: '原木小吉他', icon: '🎸', hint: '一起弹唱', hover: '点击飘出音符 · 邀她弹唱', action: cue('我拿起了小吉他，今晚一起听歌弹唱吧。') },
  { id: 'whale_tank_3d', label: '星空小鲸生态缸', icon: '🐋', hint: '一起看鲸', hover: '点击闪出星光 · 邀她看鲸', action: cue('快看，小鲸鱼游进了一片蓝色星空。') },
  { id: 'flower_vase_3d', label: '奶油郁金香', icon: '🌷', hint: '送你一束花', hover: '点击闪出星光 · 送她一束花', action: cue('这束郁金香是给你的，陪我一起插花吧。') },
  { id: 'beanbag_3d', label: '云朵豆袋沙发', icon: '☁️', hint: '靠在一起', hover: '点击闪出星光 · 邀她靠一靠', action: cue('沙发软得像云朵，过来靠一会儿吧。') },
  { id: 'snack_cart_3d', label: '双层零食推车', icon: '🍿', hint: '挑份零食', hover: '点击闪出星光 · 邀她挑零食', action: cue('我把零食车推过来啦，要吃甜的还是咸的？') },
  { id: 'globe_3d', label: '黄铜地球仪', icon: '🌏', hint: '去漫游', hover: '点击闪出星光 · 打开漫游', action: { type: 'navigate', target: 'outing' } },
  { id: 'cat_tree_3d', label: '原木剑麻猫爬架', icon: '🐾', hint: '逗猫玩', hover: '点击闪出星光 · 邀她逗猫', action: cue('小猫在爬架上等我们，一起来逗猫玩吧！') },
  { id: 'snow_globe_3d', label: '雪花水晶球', icon: '🔮', hint: '一起赏雪', hover: '点击摇起漫天雪花 · 邀她赏雪', action: cue('我摇了摇水晶球，小屋又下雪啦，来一起看吧。') },
  { id: 'music_box_3d', label: '发条音乐盒', icon: '🎼', hint: '拧动发条', hover: '点击飘出金色音符 · 发送轻互动', action: cue('我拧动了音乐盒的发条，陪我转一圈好吗？') },
  { id: 'moss_terrarium_3d', label: '玻璃苔藓生态瓶', icon: '🍄', hint: '寻找萤火', hover: '点击浮起萤火 · 邀她来看', action: cue('苔藓深处亮起了小小的萤火，快靠近看。') },
  { id: 'sakura_bonsai_3d', label: '迷你樱花盆景', icon: '🌸', hint: '一起赏樱', hover: '点击飘落粉樱花瓣 · 邀她赏樱', action: cue('桌上的樱花落了一瓣，夹进我们的书里吧。') },
  { id: 'neon_sign_3d', label: '复古霓虹灯牌', icon: '💗', hint: '点亮彩光', hover: '点击绽放彩光星芒 · 送她一颗心', action: cue('给你点亮了一颗霓虹爱心，今天也喜欢你。') },
  { id: 'mini_toaster_3d', label: '热气吐司机', icon: '🍞', hint: '分享早餐', hover: '点击冒出香暖热气 · 邀她吃早餐', action: cue('吐司烤好啦，想抹黄油还是草莓酱？') },
  { id: 'lucky_cat_3d', label: '打盹招财猫', icon: '🐈', hint: '送上好运', hover: '点击绽放心形星芒 · 送她好运', action: cue('招财猫挥了挥爪子，把今天的好运分给你。') },
  { id: 'journal_kit_3d', label: '手账拼贴盒', icon: '📒', hint: '一起做手账', hover: '点击飘出四角星 · 邀她做手账', action: cue('我摊开了手账，今天想一起贴下哪段记忆？') },
];

export function newProp(room: RoomSpace, prop: Prop): RoomObject {
  const bp = room.isoConfig?.customBlueprint;
  const { size, plan, terrace, tatami } = roomComposition(room.layoutPreset, room.isoConfig);
  const { unit, leftSofa, sofaX, sofaZ } = plan;
  const slots = tatami ? [[.22, 3.36], [-1, 3.4], [-2.1, 3.32], [1.08, 2.5], [2.68, 2.33],
    [1.12, 1.48], [1.13, -.51], [1.13, -1.59], [-.53, -3.21], [1.17, -2.73]] : terrace ? [[.2, 3.2], [1.34, 2.81], [2.39, 2.83], [-.84, 3.27], [2.64, .51], [2.51, 1.68],
    [1.69, .63], [1.6, 1.73], [3.62, .22], [3.56, 1.67], [-1.27, -1.12], [-2.36, -.78]]
    : [[.2, 3.2], [1.12, 2.55], [-.9, 3.24], [.2, 2.27], [1.4, .5],
    [.28, -.95], [1.49, -.8], [-.7, .22], [.26, .24], [.46, 1.25], [-.76, 2.4], [-.8, -1.12]];
  const [x, z] = slots.map(([x, z]) => [x * unit, z * unit]).find(([x, z]) =>
    !room.objects.some(({ placement3d: p }) => p && p.mode !== 'cabinet' && Math.hypot(p.pos[0] - x, p.pos[2] - z) < .83 * unit))
    ?? [0, 0];
  const a = (x - (terrace ? plan.diningX : leftSofa ? sofaX + 1.78 * unit : .41)) / unit;
  const b = (z - (terrace ? plan.diningZ : leftSofa ? sofaZ : .82)) / unit;
  const dx = terrace ? (a - b) * Math.SQRT1_2 : a, dz = terrace ? (a + b) * Math.SQRT1_2 : b;
  const rug = room.isoConfig?.rugStyle ?? 'round';
  const onRug = bp?.basePreset !== 'empty' && rug !== 'none' && (rug === 'round'
    ? Math.hypot(dx, dz) < 1.452 : Math.abs(dx) < 1.427 && Math.abs(dz) < 1.082);
  const deck = terrace && (z > size.depth / 2 - 2.2 * unit || x > size.width / 2 - 2.2 * unit);
  const pos: RoomVector = [x, tatami ? (x > 1.68 * unit ? .018 : x > .54 * unit ? .033 : .029) : onRug ? .052 * unit : deck ? .008 : 0, z];
  const [px, py] = cameraFrame(undefined, size).project(pos);
  return {
    id: 'prop-' + prop.id + '-' + Date.now().toString(36), label: prop.label, model3d: prop.id,
    placement3d: { mode: 'standee', pos, normal: [0, 1, 0], scale: unit, rotY: 35 },
    action: prop.action, visible: true, x: px, y: py, scale: 1, zIndex: 24,
  };
}
