import type { RoomObject } from '../../../../room/types.ts';
import { props3d } from '../Room3dPropCatalog';
import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import type { LiveAction, RoomHit } from './placement';
import type { RoomBurst } from './effects';

type Furniture = {
  name: string;
  hint: string;
  kind: RoomBurst['kind'];
  spots?: string[];
  message?: string;
};

export const furnitureActions: Record<string, Furniture> = {
  frame: { name: '🖼️ 墙上相框', hint: '挑选墙上挂画', kind: 'star' },
  wardrobe_rack: { name: '🧥 衣帽架', hint: '打开衣柜换装', kind: 'star' },
  note_board: { name: '📝 软木留言板', hint: '查看或留下小纸条', kind: 'heart' },
  lamp: { name: '💡 暖灯', hint: '点亮暖灯', kind: 'star' },
  bed: { name: '🛏️ 软床', hint: '唤她过来小憩', kind: 'heart', spots: ['bed'], message: '被窝已经暖好了，再赖一小会儿吧。' },
  desk: { name: '✍️ 书桌', hint: '唤她到书桌前', kind: 'star', spots: ['desk'] },
  sofa: { name: '🛋️ 沙发', hint: '唤她过来坐坐', kind: 'heart', spots: ['sofa'], message: '沙发上还给你留了个位置。' },
  bookshelf: { name: '📚 书架', hint: '翻开一本书 · 飘出星光', kind: 'star', message: '书页里夹着一片干花，是上次一起读到的地方。' },
  kitchen: { name: '🍳 开放厨房', hint: '前往朝暮小灶', kind: 'steam', spots: ['dining', 'kitchen'] },
  dining: { name: '🍽️ 餐桌', hint: '前往朝暮小灶', kind: 'steam', spots: ['dining', 'tea', 'kotatsu'] },
  media: { name: '🎮 影音游戏柜', hint: '点亮彩色星芒', kind: 'rainbow', message: '第二只手柄也准备好了，今晚玩双人游戏吧。' },
  tea: { name: '🍵 茶角单椅', hint: '唤她过来喝茶', kind: 'heart', spots: ['tea'], message: '茶还温着，一起坐一会儿吧。' },
  swing: { name: '🪶 藤编吊椅', hint: '唤她过来荡秋千', kind: 'heart', spots: ['swing', 'sofa'], message: '轻轻推一下，让晚风也坐进来。' },
  telescope: { name: '🔭 观星望远镜', hint: '唤她一起看星星', kind: 'star', spots: ['stargaze', 'telescope'], message: '又找到了一颗星星，快来许愿。' },
  greenhouse: { name: '🌷 多肉鲜花架', hint: '唤起萤火微光', kind: 'firefly', message: '叶尖上还挂着水珠，新芽又长高了一点。' },
  plant: { name: '🪴 盆栽', hint: '轻触叶片 · 浮起萤光', kind: 'firefly', message: '小叶子舒展开来，像在跟你招手。' },
  kotatsu: { name: '🍊 日式暖被炉', hint: '唤她来被炉边取暖', kind: 'heart', spots: ['kotatsu', 'tea', 'sofa'], message: '被炉里暖烘烘的，分你半只橘子。' },
  shishiodoshi: { name: '🎋 惊鹿流水庭院', hint: '轻敲竹筒 · 溅起水花', kind: 'splash', message: '咚——竹筒轻敲石面，水珠落回了小池里。' },
};

const liveTips: Record<LiveAction, [string, string]> = {
  dining: ['🍲 小灶热餐', '点击前往朝暮小灶'],
  leftover: ['🍱 留饭便利贴', '点击查看小灶留饭'],
  letters: ['💌 未读来信', '点击拆阅未读来信'],
  focus: ['🍅 番茄专注灯', '点击查看专注计时'],
  outing: ['🧳 出门便签', '点击查看漫游行程'],
  cabinet_new: ['✨ 展示柜新拾物', '点击打开珍藏展示柜'],
};

function objectTip(obj: RoomObject, motion: boolean): [string, string] {
  const prop = props3d.find(p => p.id === obj.model3d);
  const action = obj.action ?? prop?.action;
  if (!action) return ['🎁 ' + obj.label, '点击查看摆件'];
  const description = {
    souvenir: '翻看拾物记忆', navigate: '打开关联页面', open_lightbox: '查看挂画', room_note: '打开留言板',
    toggle_lamp: '切换暖灯', wear_outfit: '打开衣柜', invite: '发出邀请', open_url: '打开链接', send_cue: '发送轻互动',
  };
  const same = prop && action.type === prop.action.type && (action.type !== 'navigate' ||
    (prop.action.type === 'navigate' && action.target === prop.action.target && action.subTab === prop.action.subTab));
  return [(prop?.icon ?? '🎁') + ' ' + obj.label, same ? motion ? prop.hover : '点击' + prop.hint : '点击' + description[action.type]];
}

export function placeTooltip(tooltip: HTMLElement, x: number, y: number, width: number, height: number) {
  const w = tooltip.offsetWidth, h = tooltip.offsetHeight;
  const left = x + w + 20 > width ? x - w - 13 : x + 13;
  const top = y < h + 20 ? y + 14 : y - h - 14;
  tooltip.style.transform = 'translate(' + Math.max(6, Math.min(width - w - 6, left)) + 'px,'
    + Math.max(6, Math.min(height - h - 6, top)) + 'px)';
}

export function hoverTip(hit: RoomHit, props: RoomSceneSvgProps): [string, string] | undefined {
  if (hit.objectId) {
    const obj = props.objects3d?.find(o => o.id === hit.objectId);
    return obj && objectTip(obj, props.isoConfig?.ambientMotion !== false);
  }
  if (hit.liveAction) return hit.livePart === 'capsule' ? ['⏳ 到期时光胶囊', '点击查看到期胶囊'] : liveTips[hit.liveAction];
  if (hit.cabinet) return ['✨ 珍藏展示柜', '点击打开珍藏展示柜'];
  const key = hit.furnitureKey;
  if (!key || !furnitureActions[key]) return;
  let { name, hint, spots } = furnitureActions[key];
  const state = props.interactions;
  const motion = props.isoConfig?.ambientMotion !== false;
  if (!motion && furnitureActions[key].message) hint = '查看互动提示';
  if (key === 'frame' && (state?.hasFrame || props.frameDataUrl)) hint = '放大查看挂画';
  if (key === 'lamp' && props.lampOn) hint = '关掉暖灯';
  if (key === 'wardrobe_rack' && state && !state.wardrobe) hint = '查看今日穿搭或开启提示';
  if (key === 'desk' && props.layoutPreset === 'diorama_tatami') name = '🖋️ 茶室书案';
  if (key === 'dining' && props.layoutPreset === 'diorama_terrace') name = '🫖 下午茶桌';
  const kitchen = key === 'kitchen' || key === 'dining';
  if (state && spots && (!kitchen || !state.dining)) {
    const target = spots.find(id => state.spots.includes(id));
    if (!target) hint = kitchen ? '查看小灶开启提示' : '查看站位提示';
    else if (target === state.current) hint = key === 'desk' ? '打开生活手记' : kitchen ? '查看小灶开启提示' : !motion ? '看看她在做什么' : '送她一颗' + (key === 'telescope' ? '星星' : '爱心');
    else if (kitchen) hint = '唤她来用餐';
  }
  return [name, '点击' + hint];
}
