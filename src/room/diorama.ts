import { getChineseCalendarDay } from '../life/chinese-calendar.ts';
import type { RoomIsoConfig, RoomTheme } from './types.ts';
import { defaultSize } from './blueprint.ts';
import type { DioramaLayout, RoomLayoutPreset, RoomVector } from './types.ts';

export function isDiorama(layout?: RoomLayoutPreset): layout is DioramaLayout {
  return layout === 'diorama_bedroom' || layout === 'diorama_living' || layout === 'diorama_lounge' || layout === 'diorama_terrace' || layout === 'diorama_tatami';
}

export function isIso(layout?: RoomLayoutPreset): layout is DioramaLayout | 'iso_bedroom' | 'iso_living' {
  return isDiorama(layout) || layout === 'iso_bedroom' || layout === 'iso_living';
}

export function exteriorTheme(theme: RoomTheme, scenic: RoomIsoConfig['windowScenic'] = 'auto') {
  return scenic === 'auto' ? theme : scenic;
}

// 后翼的原点、缩放和邮筒局部坐标由模型与屏幕热点共用。
export function exteriorFrame(size = defaultSize) {
  const w = size.width / 2, d = size.depth / 2;
  const unit = Math.min(1.16, Math.max(.6, Math.min(w, d) / 4), size.height / 3.8);
  return { w, d, unit, baseY: -.43, backZ: -d - .46, postX: w / unit - .19, postOut: .7, postTop: 1.15 };
}

export function mailboxHotspotPos3d(layoutPreset: RoomLayoutPreset | undefined, size = defaultSize,
  exteriorMode: RoomIsoConfig['exteriorMode'] | 'sky' = 'world', worldTheme: ReturnType<typeof exteriorTheme>): RoomVector | null {
  if (!isDiorama(layoutPreset) || exteriorMode !== 'world' || (worldTheme !== 'cream' && worldTheme !== 'sakura_town')) return null;
  const { unit, baseY, backZ, postX, postOut, postTop } = exteriorFrame(size);
  return [postX * unit, baseY + postTop * unit, backZ - postOut * unit];
}

export const homeView = { yaw: 45, pitch: 30, zoom: 1, panX: 0, panY: 0, panZ: 0 };

export function dioramaHomeView(cfg?: RoomIsoConfig) {
  if (cfg?.exteriorMode === 'ambient' || cfg?.exteriorMode === 'minimal') return { ...homeView };
  return { ...homeView, zoom: .89 };
}

export type CameraShot = 'home' | 'table' | 'window' | 'cabinet';
type CameraView = Pick<typeof homeView, 'yaw' | 'pitch' | 'zoom'> & Partial<typeof homeView>;
export const radians = Math.PI / 180;

/** 以地板中心为原点，两面墙在负轴端。按剖面包围盒拟合正交视锥。 */
export function cameraFrame(view: CameraView = homeView, size = defaultSize, aspect = 4 / 3) {
  const yaw = view.yaw * radians, pitch = view.pitch * radians;
  const sx = Math.sin(yaw), cx = Math.cos(yaw), sy = Math.sin(pitch), cy = Math.cos(pitch);
  const w = size.width + .56, d = size.depth + .56;
  const height = Math.max((w * cx + d * sx) / aspect, (w * sx + d * cx) * sy + (size.height + .58) * cy) * 1.045 / view.zoom;
  const width = height * aspect;
  const center = (size.height - .36) / 2;
  const origin: RoomVector = [view.panX ?? 0, center + (view.panY ?? 0), view.panZ ?? 0];
  const direction: RoomVector = [sx * cy, sy, cx * cy];
  function project([x, y, z]: RoomVector): [number, number] {
    x -= origin[0];
    y -= origin[1];
    z -= origin[2];
    return [50 + 100 * (cx * x - sx * z) / width, 50 + 100 * ((sx * x + cx * z) * sy - y * cy) / height];
  }
  return { width, height, center, origin, direction, project };
}

/** 2.5D 的默认锚点也用于 WebGL 关闭或不可用时的临时映射。 */
export function isoAnchors(living: boolean): Record<string, [number, number]> {
  return {
    tea: [79, 62], kitchen: [40, 54], dining: [55, 66],
    desk: [52, 52], sofa: living ? [67, 58] : [65, 62], window: [63.5, 54], bed: [34, 57], away: [50, 50],
    frame: [24, 37], windowPane: [76, 38], lamp: [80, 51], desk_journal: [57, 40],
    wardrobe_rack: [37, 33], note_board: [51, 22],
  };
}

/** 窗洞与家具共用放样数据，仅紧凑蓝图等比缩小家具。 */
export function roomPlan(living: boolean, size = defaultSize, showBed = !living, lounge = false, terrace = false, tatami = false) {
  const { width, depth, height } = size;
  const w = width / 2, d = depth / 2;
  const unit = Math.min(1, Math.min(width, depth) / Math.min(defaultSize.width, defaultSize.depth));
  const leftSofa = living && !showBed && !lounge && !terrace && !tatami;
  const paneWidth = width * (tatami ? .648 : living ? .59 : .43);
  const paneX = w - paneWidth / 2 - width * (tatami ? .026 : .092);
  const sill = tatami ? .32 * unit : living ? .2 : .65;
  const top = height - (tatami ? .29 : .41);
  const pane = terrace ? { width: width - .14, x: 0, sill: .26 * unit, top: height - .1, living, terrace, tatami }
    : { width: paneWidth, x: paneX, sill, top, living, terrace, tatami };
  const deskX = tatami ? -w + 1.56 * unit : -w + Math.min(2.05 * unit, (width - paneWidth - width * .092) / 2);
  const deskZ = -d + .73 * unit;
  const bedX = -w + 1.6 * unit, bedZ = d * .39;
  const sofaX = leftSofa ? -w + .77 * unit : w - 1.26 * unit;
  const sofaZ = leftSofa ? d * .32 : d - 2.26 * unit;
  const lampX = tatami ? -w + .65 * unit : w - .56 * unit;
  const lampZ = tatami ? d - 1.87 * unit : -d + (terrace ? .65 : 2.08) * unit;
  const frameZ = tatami ? .63 * unit : terrace ? 0 : lounge ? -d + 2.53 * unit : d * .46;
  const frameY = Math.min(terrace ? 2.62 : 2.35, height - .91);
  const rackZ = tatami ? -d + .94 * unit : terrace ? -d + .79 * unit : lounge ? -d + 1.29 * unit : -.055 * depth, rackY = frameY - .12;
  const boardY = frameY - .16;
  const anchors: Record<string, RoomVector> = {
    tea: [w - .66 * unit, .055, -.36 * d + 1.02 * unit],
    bed: [bedX + 1.86 * unit, .055, bedZ],
    desk: [deskX + 1.13 * unit, .055, deskZ + 1.29 * unit],
    window: [paneX - paneWidth * .18, .055, -d + 1.98 * unit],
    sofa: leftSofa ? [sofaX + 1.55 * unit, .055, Math.min(d - .36 * unit, sofaZ + 1.83 * unit)]
      : [sofaX - 1.18 * unit, .055, sofaZ + 1.68 * unit],
    frame: [-w + .16 * unit, frameY, frameZ],
    windowPane: [paneX + (living ? paneWidth * .21 : 0), sill + (top - sill) * .57, -d + .04],
    lamp: [lampX, 1.8 * unit, lampZ],
    desk_journal: [deskX + .154 * unit, 1.005 * unit, deskZ + .132 * unit],
    wardrobe_rack: [-w + .21 * unit, rackY, rackZ],
    note_board: [deskX, boardY, -d + .17 * unit],
  };
  const kitchenX = -w + 1.39 * unit, kitchenZ = -d + .63 * unit;
  const diningX = (terrace ? -.48 : .45) * unit, diningZ = terrace ? .53 * unit : -d + 1.42 * unit;
  const swingX = -w + 1.56 * unit, swingZ = d - 2.17 * unit;
  const scopeX = w - 1.65 * unit, scopeZ = -d + 1.34 * unit;
  const kotatsuX = -1.23 * unit, kotatsuZ = .87 * unit;
  if (tatami) {
    anchors.kotatsu = [kotatsuX - 1.24 * unit, .055, kotatsuZ + 1.98 * unit];
    anchors.engawa = [1.12 * unit, .055, .86 * unit];
    anchors.window = [w - 1.37 * unit, .055, .38 * unit];
    anchors.desk = [-1.19 * unit, .055, -d + 1.91 * unit];
    anchors.desk_journal = [deskX, .63 * unit, deskZ];
    anchors.windowPane = [paneX, height * .59, -d + .04];
  }
  if (terrace) {
    anchors.sofa = [swingX + .95 * unit, .055, swingZ + .71 * unit];
    anchors.tea = [diningX + .99 * unit, .055, diningZ + .96 * unit];
    anchors.stargaze = [scopeX + .36 * unit, .055, scopeZ + 1.09 * unit];
    anchors.window = [1.04 * unit, .055, -d + 2.18 * unit];
    anchors.desk_journal = [diningX, .96 * unit, diningZ];
    anchors.note_board = [-w + .17 * unit, frameY, -d + 2.04 * unit];
    anchors.windowPane = [.57 * unit, height * .56, -d + .04];
  }
  const cinemaX = -.24 * unit, cinemaZ = d - 2.04 * unit;
  if (lounge) {
    anchors.kitchen = [kitchenX - .19 * unit, .055, kitchenZ + 1.37 * unit];
    anchors.dining = [diningX + .6 * unit, .055, diningZ + 1.24 * unit];
    anchors.sofa = [cinemaX + .85 * unit, .055, cinemaZ + .66 * unit];
    anchors.window = [w - 1.64 * unit, .055, -d + 2.14 * unit];
    anchors.desk_journal = [diningX, .925 * unit, diningZ];
    anchors.note_board = [-w + .17 * unit, frameY, -d + 3.94 * unit];
  }
  return { kitchenX, kitchenZ, diningX, diningZ, cinemaX, cinemaZ, pane, unit, leftSofa, anchors, bedX, bedZ, deskX, deskZ, sofaX, sofaZ, lampX, lampZ,
    frameZ, frameY, rackZ, rackY, boardY, swingX, swingZ, scopeX, scopeZ, terrace, tatami, kotatsuX, kotatsuZ };
}

/** 镜头和建模共用同一份家具布局，兼顾空白蓝图与用户隐藏的家具。 */
export function roomComposition(layout?: RoomLayoutPreset, cfg: RoomIsoConfig = {}) {
  const bp = cfg.customBlueprint;
  const size = bp?.roomSize ?? defaultSize;
  const lounge = layout === 'diorama_lounge' && !bp?.basePreset;
  const terrace = layout === 'diorama_terrace' && !bp?.basePreset;
  const tatami = layout === 'diorama_tatami' && !bp?.basePreset;
  const base = bp?.basePreset ?? (layout === 'diorama_living' || lounge || terrace || tatami ? 'living' : 'bedroom');
  const living = base === 'living';
  const hidden = new Set<string>(cfg.hiddenFurniture ?? (living ? ['bed'] : []));
  const plan = roomPlan(living, size, !hidden.has('bed'), lounge, terrace, tatami);
  const desk = base !== 'empty' && !lounge && !terrace && !hidden.has('desk');
  const dining = (lounge || terrace) && !hidden.has('dining');
  const customTable = bp?.items?.find(i => i.kind === 'desk') ?? bp?.items?.find(i => i.kind === 'table');
  const kotatsu = tatami && !hidden.has('kotatsu');
  const tea = !tatami && !desk && !customTable && living && !lounge && !terrace && !hidden.has('tea');
  const cabinet = bp?.items?.find(i => i.kind === 'cabinet');
  const cabinetPos: RoomVector = [-size.width / 2 + .42 * plan.unit, 0, tatami ? -1.51 * plan.unit : terrace ? -1.12 * plan.unit : -size.depth / 2 + (lounge ? 2.33 : 3.26) * plan.unit];
  return { size, lounge, terrace, tatami, kotatsu, base, living, hidden, plan, desk, dining, tea, customTable, cabinet, cabinetPos };
}

export function cameraPreset(shot: CameraShot, layout?: RoomLayoutPreset, cfg?: RoomIsoConfig) {
  if (shot === 'home') return dioramaHomeView(cfg);
  const { size, plan, desk, dining, kotatsu, customTable, tea, cabinet, cabinetPos, hidden } = roomComposition(layout, cfg);
  const { unit, pane } = plan;
  const aim = (yaw: number, pitch: number, zoom: number, x: number, y: number, z: number) =>
    ({ yaw, pitch, zoom, panX: x, panY: y - (size.height - .36) / 2, panZ: z });
  if (shot === 'window' && plan.tatami) return aim(27, 24, 1.82, size.width / 2 - 1.52 * unit, 1.24 * unit, -size.depth / 2 + 1.95 * unit);
  if (shot === 'window' && plan.terrace) return aim(22, 21, 1.69, plan.scopeX - 1.18 * unit, 1.65 * unit, plan.scopeZ - .24 * unit);
  if (shot === 'window') return aim(21, 22, 1.85, pane.x, (pane.sill + pane.top) * .5, -size.depth / 2 + .62 * unit);
  if (shot === 'cabinet') {
    const [x, y, z] = cabinet?.pos ?? cabinetPos;
    return hidden.has('cabinet') ? dioramaHomeView(cfg) :
      aim(cabinet ? Math.min(72, Math.max(18, cabinet.rotY ?? 0)) : 71, 23, 2.3,
        x, y + (cabinet?.size?.[1] ?? 2.16 * unit) / 2, z);
  }
  if (kotatsu) return aim(40, 38, 2.18, plan.kotatsuX, .76 * unit, plan.kotatsuZ);
  if (plan.terrace && dining) return aim(45, 34, 2.35, plan.diningX, 1.02 * unit, plan.diningZ);
  if (desk || dining) return aim(30, 37, 2, dining ? plan.diningX : plan.deskX,
    1.12 * unit, (dining ? plan.diningZ : plan.deskZ) + .28 * unit);
  if (customTable) {
    const [x, y, z] = customTable.pos;
    return aim(36, 36, 2, x, y + (customTable.size?.[1] ?? 1) * .8, z);
  }
  if (tea) return aim(41, 39, 2, size.width / 2 - 2.25 * unit, .74 * unit, -.18 * size.depth - .12 * unit);
  return dioramaHomeView(cfg);
}

export function sceneAnchors(living: boolean, size = defaultSize, showBed = !living, lounge = false, terrace = false, tatami = false) {
  return roomPlan(living, size, showBed, lounge, terrace, tatami).anchors;
}

/** 优先在家具旁落座，其余候选点分布在地毯和前沿过道。客座编号与镜头无关。 */
export function guestSeatsForRoom(layout: RoomLayoutPreset, size = defaultSize, mainSpotPos?: RoomVector) {
  const { width, depth } = size;
  const lounge = layout === 'diorama_lounge', terrace = layout === 'diorama_terrace', tatami = layout === 'diorama_tatami';
  const living = lounge || terrace || tatami || layout === 'diorama_living' || layout === 'iso_living' || layout === 'living';
  const plan = roomPlan(living, size, !living, lounge, terrace, tatami);
  const keys = tatami ? ['kotatsu', 'engawa', 'window', 'desk']
    : terrace ? ['sofa', 'tea', 'stargaze', 'window']
    : lounge ? ['sofa', 'dining', 'kitchen', 'window']
    : living ? ['sofa', 'window', 'tea', 'desk'] : ['bed', 'sofa', 'window', 'desk'];
  const frame = cameraFrame(homeView, size);
  const candidates = keys.map(key => plan.anchors[key]);
  for (const [x, z] of [[0, .32], [-.33, .36], [.34, -.04], [-.22, .02], [.29, .36], [.14, -.24], [0, 0]]) {
    candidates.push([x * width, .055, z * depth]);
  }
  const taken = mainSpotPos ? [mainSpotPos] : [];
  const entryPos3d: RoomVector = [width * .43, .055, depth * .35];
  return [1, 2, 3].map(n => {
    let best = -Infinity, pos3d = candidates[0];
    for (const p of candidates) {
      if (Math.abs(p[0]) > width * .46 || Math.abs(p[2]) > depth * .46) continue;
      const [x, y] = frame.project(p);
      let score = 1;
      for (const q of taken) {
        const [u, v] = frame.project(q);
        score = Math.min(score, Math.hypot(p[0] - q[0], p[2] - q[2]) / 1.65,
          Math.hypot((x - u) / 14, (y - v) / 19));
      }
      if (score > best) {
        best = score;
        pos3d = p;
      }
    }
    taken.push(pos3d);
    const [x, y] = frame.project(pos3d);
    return { seatId: 'guest-' + n, pos3d, entryPos3d, x, y, entryX: 88, entryY: 80 };
  });
}

/** 存档以标准四比三镜头记录，前端按实际画幅和蓝图重新投影。 */
export function anchorPercent(living: boolean, key: string, lounge = false, terrace = false, tatami = false): [number, number] {
  if (key === 'away') return [50, 50];
  const [x, y] = cameraFrame().project(sceneAnchors(living, defaultSize, !living, lounge, terrace, tatami)[key]);
  return [+x.toFixed(3), +y.toFixed(3)];
}

export function resolveSeasonalDecor(decor: RoomIsoConfig['seasonalDecor'] = 'auto', date?: string) {
  if (decor !== 'auto') return decor;
  const now = new Date();
  const key = date ?? [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const [, month, day] = key.split('-').map(Number);
  const lunar = getChineseCalendarDay(key);
  if (lunar && !lunar.isLeapMonth) {
    const { lunarMonth: m, lunarDay: d } = lunar;
    if ((m === 12 && d >= 28) || (m === 1 && d <= 15)) return 'festive';
    if (m === 5 && d <= 6) return 'dragonboat';
    if (m === 7 && d >= 6 && d <= 8) return 'qixi';
    if (m === 8 && d >= 12 && d <= 17) return 'midautumn';
  }
  const md = month * 100 + day;
  if (md >= 213 && md <= 215) return 'qixi';
  if ((md >= 403 && md <= 407) || (md >= 419 && md <= 422)) return 'qingming';
  if (md >= 1220 && md <= 1223) return 'winter_solstice';
  if (md >= 1218 && md <= 1227) return 'christmas';
  if (md >= 1228 || md <= 103) return 'newyear';
  if (md >= 1026 && md <= 1102) return 'halloween';
  return month < 3 || month === 12 ? 'winter' : month <= 5 ? 'spring' : month <= 8 ? 'summer' : 'autumn';
}
