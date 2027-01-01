/**
 * 多宠共厨与多宠同游感官引擎桥接层：
 * 直接复用单宠小灶（src/dining/enrichment.ts + kitchen.ts + dishes.ts）与单宠漫游（src/outing/presets.ts + service.ts）
 * 的公开感官素材（真实分步做法、香气、口感、装盘、一口画面、余味、厨房小奇遇、时辰光影、雨景氛围与取景建议），
 * 严守隐私边界：仅使用公开内置菜谱/地标与公开活动数据推导，绝不读取本机私人偏好、未解锁隐藏彩蛋、自定义私密食材名或真实经纬度。
 */
import { BUILTIN_DISHES } from '../dining/dishes.ts';
import { creativeDish, enrichDish } from '../dining/enrichment.ts';
import { findIngredient, ingredientsById } from '../dining/ingredients.ts';
import { kitchenTwist, tableScene } from '../dining/kitchen.ts';
import type { DiningDishRef, RecipeDetail } from '../dining/types.ts';
import { BUILTIN_OUTING_PLACES } from '../outing/presets.ts';
import { classifyWeatherForOuting, outingTimePhaseLabel } from '../outing/service.ts';
import type { OutingPlace } from '../outing/types.ts';
import { localParts } from '../time.ts';
import type { WeatherSnapshot } from '../weather.ts';

import {
  DINING_PHASES, diningPhaseIndex, nextOutingSpots,
  type SharedDiningActionRecord, type SharedDiningSession, type SharedOutingActionRecord, type SharedOutingSession,
} from './shared-types.ts';

type PublicEnrichedDish = DiningDishRef & RecipeDetail;

const PUBLIC_BUILTIN_DISHES = BUILTIN_DISHES.filter(d => !d.secret);
const PUBLIC_PLACES_BY_ID = new Map(BUILTIN_OUTING_PLACES.map(p => [p.id, p]));
const PUBLIC_PLACES_BY_NAME = new Map(BUILTIN_OUTING_PLACES.map(p => [p.name, p]));

/** 仅按公开菜名和公开内置食材推导单宠同源感官菜谱，不读取本机私密食材、偏好或未解锁隐藏彩蛋。 */
function resolvePublicDish(name: string, ingredients?: string[]): PublicEnrichedDish {
  const clean = name.trim();
  const builtin = PUBLIC_BUILTIN_DISHES.find(d => d.name === clean || d.aliases?.includes(clean));
  if (builtin) {
    return enrichDish(builtin, ingredientsById);
  }
  const publicIds = (ingredients ?? [])
    .map(raw => findIngredient(raw, ingredientsById)?.id)
    .filter((id): id is string => Boolean(id));
  const ref = creativeDish(clean || '家常菜', publicIds, 'nb-public-' + clean, ingredientsById, true);
  return enrichDish(ref, ingredientsById);
}

/** 将多宠共厨阶段映射到单宠四步法索引（0 备菜 / 1 掌火 / 2 调味 / 3 装盘）。 */
function cookStepIndex(session: SharedDiningSession): number {
  if (session.stage === 'cooking') {
    const map = { prep: 0, heat: 1, season: 2, plate: 3 } as const;
    return map[session.cookStep ?? 'prep'] ?? 0;
  }
  return session.stage === 'dining' ? 3 : 0;
}

/** 生成多宠共厨阶段推进的感官画面（步骤、香气、厨房小奇遇或开饭上桌画面）。 */
export function describeSharedDiningPhase(session: SharedDiningSession): string {
  const dishes = session.dishes.map(d => resolvePublicDish(d.name, d.ingredients));
  if (!dishes.length) return '';

  if (session.stage === 'preparing') {
    const list = dishes.map(d => `「${d.name}」（${d.aroma}）`).join('、');
    const twist = kitchenTwist(dishes[0], session.revision, true);
    return `案板和锅具都备妥了，准备做 ${list}。厨房小奇遇：${twist}`;
  }

  if (session.stage === 'cooking') {
    const idx = cookStepIndex(session);
    const phaseLabel = DINING_PHASES[diningPhaseIndex(session)]?.label ?? '下厨';
    const aroma = idx === 0 ? '食材摆满案板，清爽的生鲜气味先散了开来' : dishes[0].aroma;
    const stepLines = dishes.slice(0, 4).map(d => {
      const start = Math.floor(idx * d.steps.length / 4);
      const end = Math.max(start + 1, Math.floor((idx + 1) * d.steps.length / 4));
      const instruction = d.steps.slice(start, end).join('，') || ['备好食材', '留意火候', '尝尝咸淡', d.plating][idx];
      return `- ${d.name}：${instruction.slice(0, 56)}`;
    });
    const twist = kitchenTwist(dishes[0], session.revision + idx, idx === 0);
    return [
      `${phaseLabel}中，${aroma}。`,
      ...stepLines,
      `厨房小奇遇：${twist}`,
    ].join('\n');
  }

  if (session.stage === 'dining') {
    const scene = tableScene(dishes.slice(0, 4), d => enrichDish(d, ingredientsById), () => 0);
    const lead = session.mode === 'delivery'
      ? `外卖拆盒上桌啦${session.deliveryNote ? `（备注：${session.deliveryNote}）` : ''}，热气顺着盒沿冒出来：`
      : session.mode === 'dine_out'
        ? `在${session.placeName ? `「${session.placeName}」` : '外面'}点好的菜热腾腾端上桌啦：`
        : '开饭啦！热腾腾的菜端上桌：';
    return `${lead}\n${scene}`;
  }

  return '';
}

/** 优先使用显式传入的 dishName；未传时仅在话语含完整菜名时命中，否则按动作顺序轮换。 */
function pickActionDish(session: SharedDiningSession, action: SharedDiningActionRecord, speechText?: string) {
  if (action.dishName) {
    return session.dishes.find(d => d.name === action.dishName) ?? { name: action.dishName };
  }
  if (!session.dishes.length) return undefined;
  const hint = [action.note, speechText].filter(Boolean).join(' ').trim();
  if (hint) {
    const exact = [...session.dishes]
      .sort((a, b) => b.name.length - a.name.length)
      .find(d => d.name && hint.includes(d.name));
    if (exact) return exact;
  }
  return session.dishes[session.actions.length % session.dishes.length];
}

/** 生成多宠共厨动作（翻炒、尝味、递菜、分享一口等）的细腻感官画面。 */
export function describeSharedDiningAction(
  session: SharedDiningSession,
  action: SharedDiningActionRecord,
  speechText?: string,
): string {
  if (action.action === 'set_table') return '碗筷轻轻一碰，桌边已经摆好了各自的位置。';
  if (action.action === 'custom') return '大家围着餐桌，看着你' + action.customLabel + '，笑声混着饭香。';
  const picked = pickActionDish(session, action, speechText);
  if (!picked) return '';
  const d = resolvePublicDish(picked.name, 'ingredients' in picked ? picked.ingredients : undefined);
  const turn = session.actions.length + session.revision;

  if (['share_bite', 'pass_dish', 'taste', 'serve_food', 'praise'].includes(action.action)) {
    const moment = d.eatingMoments[turn % d.eatingMoments.length];
    return `眼前这道「${d.name}」：${moment}。${d.aftertaste}`;
  }
  if (action.action === 'clink_glasses' || action.action === 'toast') {
    return `杯沿轻碰出清脆的一声，桌上的「${d.name}」香气四溢（${d.aroma}），大家笑成一团。`;
  }
  if (['stir_fry', 'stir', 'watch_fire', 'taste_season', 'season', 'plate_dish', 'wash_cut', 'prep_help'].includes(action.action)) {
    const idx = cookStepIndex(session);
    const stepText = d.steps[Math.min(idx, d.steps.length - 1)] ?? '';
    const twist = kitchenTwist(d, turn, idx === 0);
    return `锅里的「${d.name}」香气渐浓（${d.aroma}${stepText ? `；${stepText.slice(0, 40)}` : ''}）；${twist}`;
  }
  return '';
}

/** 查找公开内置漫游地标（不读私密自定义/高德经纬度记录）。 */
function resolvePublicOutingPlace(session: SharedOutingSession): OutingPlace | undefined {
  return PUBLIC_PLACES_BY_ID.get(session.place.placeId) ?? PUBLIC_PLACES_BY_NAME.get(session.place.name);
}

const coast: Record<string, [string, string]> = {
  白灯塔: ['白色塔身映着粼粼的海光，咸风吹过绳栏。', '沿绳栏取灯塔纵深'],
  潮池边: ['浪一退，石缝里的小螃蟹便横着跑出来。', '潮池里的云和贝壳'],
  听浪亭: ['浪声在亭檐下绕了一圈，像有人轻敲木鼓。', '从亭柱间框住一线白浪'],
  礁石弯道: ['碎浪沿着弯道扑上礁石，在石面留下一道道水痕。', '低机位拍浪花越过礁石'],
  海风邮筒: ['海鸥收起翅膀，稳稳落在邮筒顶上。', '以邮筒为前景拍远海'],
};

const lanternFair: Record<string, [string, string]> = {
  花灯长廊: ['一串串花灯在头顶轻晃，暖光一直铺到长廊尽头。', '沿长廊拍下层层叠叠的花灯'],
  灯谜架: ['风掀起一角谜笺，露出底下半行小字。', '借着灯光拍下指尖挑起的谜笺'],
  莲灯河岸: ['莲灯贴着水面缓缓漂远，倒影随波纹散开。', '贴近水面拍莲灯和倒影'],
  朱红小桥: ['红漆栏杆下，两排浮灯顺水穿过桥洞。', '从桥侧收进两排浮灯'],
  剪纸摊: ['剪刀咔嚓几下，红纸展开成了一朵窗花。', '透过剪纸的镂空拍下暖黄灯光'],
};

export function spotDetail(place: OutingPlace | undefined, spot: string) {
  if (place?.id === 'lantern-fair' && Object.hasOwn(lanternFair, spot)) return lanternFair[spot];
  if (place?.id === 'sea-boardwalk' && Object.hasOwn(coast, spot)) return coast[spot];
  const index = place?.spots.indexOf(spot) ?? -1;
  const moment = place?.moments?.[index];
  const angle = place?.photoAngles?.[index];
  const matches = (line?: string) => line && !place?.spots.some(other => other !== spot && line.includes(other));
  return [matches(moment) ? moment! : '大家在' + spot + '发现了光影交叠的小角落。',
    matches(angle) ? angle! : '把' + spot + '的光影留在身后'];
}

/** 生成多宠同游出发或换站后的真实时辰/天气风物瞬间与旅拍取景建议。 */
export function describeSharedOutingSpot(
  session: SharedOutingSession,
  tz = 'Asia/Shanghai',
  weather?: Partial<WeatherSnapshot> | null,
): string {
  const current = session.visited.at(-1);
  if (!current) return '';
  const place = resolvePublicOutingPlace(session);
  const now = new Date(current.at || Date.now());
  const phaseLabel = outingTimePhaseLabel(localParts(now, tz).hour);
  const sky = classifyWeatherForOuting(weather as WeatherSnapshot | undefined);
  const [moment, angle] = spotDetail(place, current.spotName);
  const vibe = current.moment || moment;

  const remain = nextOutingSpots(session).map(s => s.name);
  const progress = remain.length ? `还没逛：${remain.join('、')}` : '这趟图鉴里的角落都走遍啦';
  const latestGift = session.keepsakes.find(k => k.spotName === current.spotName);

  return [
    `抵达「${session.place.name} · ${current.spotName}」（第 ${session.visited.length}/${session.place.spots.length} 站 · ${progress} · ${phaseLabel}${sky.text ? ' · ' + sky.text : ''}）。`,
    `眼前风物：${vibe}`,
    latestGift ? `一起拾得「${latestGift.emoji || '🎁'}${latestGift.name}」${latestGift.story ? `——${latestGift.story}` : ''}。` : '',
    angle ? `想顺手留影的话，可以试试「${angle}」。` : '',
  ].filter(Boolean).join('\n');
}

/** 生成多宠同游互动动作（拍照、分零食、指风景、长椅歇脚、投票）的细腻情境画面。 */
export function describeSharedOutingAction(
  session: SharedOutingSession,
  action: SharedOutingActionRecord,
  tz = 'Asia/Shanghai',
): string {
  const spot = session.visited.at(-1)?.spotName ?? session.place.name;
  const place = resolvePublicOutingPlace(session);
  const phaseLabel = outingTimePhaseLabel(localParts(new Date(action.at || Date.now()), tz).hour);
  const [moment, angle] = spotDetail(place, spot);
  if (action.action === 'find_keepsake') return '在「' + spot + '」捡起了' + (action.keepsakeName || '小纪念品') + '，小心收进口袋。';
  if (action.action === 'vote_spot') return '翻开路线图，把一票投给了「' + action.targetSpot + '」。';
  if (action.action === 'custom') return '在「' + spot + '」' + action.customLabel + '，脚步声和笑声交织在一起。';
  if (action.action === 'photo' || action.action === 'take_photo') {
    const framing = /^(从|把|收进|拍下|留住|借着|沿|透过|贴近|贴着|以|低机位|低角度|俯拍|仰拍|隔着|用|顺着|池沿平视|檐下取|推着)/u.test(angle)
      ? angle : '拍下' + angle;
    return `在「${spot}」，我们试着${framing}。镜头咔嚓一声，留下了这一刻。`;
  }
  if (action.action === 'share_snack') {
    return `在「${spot}」边走边分了一口小零食，脚步不知不觉慢到了同一个拍子。`;
  }
  if (action.action === 'point_view') {
    return `顺着指的方向望过去，正好看清「${spot}」这一幕：${moment}`;
  }
  if (action.action === 'rest_bench') {
    return `在「${spot}」的长椅边并肩歇了歇脚，吹着${phaseLabel}的风闲聊正好。`;
  }
  return '';
}

/** 给对端事件通知（autonomy.progress）提供 1 句精炼感官氛围，不臃肿也不爆 Token。 */
export function describeActivityBriefSensory(
  session: SharedDiningSession | SharedOutingSession,
  tz = 'Asia/Shanghai',
  weather?: Partial<WeatherSnapshot> | null,
): string {
  if ('hostId' in session) {
    if (!session.dishes.length) return '';
    const d = resolvePublicDish(session.dishes[0].name, session.dishes[0].ingredients);
    if (session.stage === 'dining') {
      return `桌上的「${d.name}」热气腾腾（${d.aroma}，${d.texture}）。`;
    }
    if (session.stage === 'cooking') {
      return `锅里的「${d.name}」正飘香（${d.aroma}；${kitchenTwist(d, session.revision, session.cookStep === 'prep')}）`;
    }
    return '';
  }
  const current = session.visited.at(-1);
  if (!current) return '';
  const place = resolvePublicOutingPlace(session);
  const phaseLabel = outingTimePhaseLabel(localParts(new Date(current.at || Date.now()), tz).hour);
  const sky = classifyWeatherForOuting(weather as WeatherSnapshot | undefined);
  const vibe = phaseLabel + (sky.rainy ? '细雨中，' : '，') + (current.moment || spotDetail(place, current.spotName)[0]);
  return vibe ? `眼前风物：${vibe}` : '';
}
