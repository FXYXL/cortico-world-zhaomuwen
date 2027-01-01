/**
 * 内置 2D 小房间存储模块：
 * 负责读写 <dataDir>/room/room-state.json、管理房间自定义图片资源（底图与去底贴纸），
 * 以及从插件包内 assets/room-presets/ 读取内置猫猫与小鲸鱼预设 Q 版透明贴纸。
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { ensureDir, readJson, writeJsonAtomic } from '../store.ts';
import { readOutingKeepsakes, writeOutingKeepsakes } from '../outing/store.ts';
import { isValidChibiPose } from '../studio/library.ts';
import { roomModels, type RoomPlacement3d, type RoomVector } from './types.ts';
import type { StudioChibiPose } from '../studio/types.ts';
import { defaultSize, parseBlueprint } from './blueprint.ts';
import { anchorPercent, isoAnchors, isDiorama, isIso, roomComposition } from './diorama.ts';
import type {
  DioramaLayout,
  RoomAction,
  RoomBadgeSource,
  RoomFrameMode,
  RoomIsoConfig,
  RoomIsoFurnitureKey,
  RoomLampMode,
  RoomLayoutPreset,
  RoomNote,
  RoomObject,
  RoomPresetCharacter,
  RoomSpace,
  RoomSpacePatch,
  RoomSpot,
  RoomSpotConfig,
  RoomState,
  RoomTheme,
} from './types.ts';

export const MAIN_ROOM_ID = 'main';
export const MAX_TOTAL_ROOMS = 8;

const ROOM_STATE_FILE = 'room-state.json';
const MAX_ROOM_ASSET_BYTES = 10 * 1024 * 1024;
const VALID_THEMES = new Set<RoomTheme>(['cream', 'starlight', 'sea']);
const VALID_LAYOUTS = new Set<RoomLayoutPreset>(['bedroom', 'living', 'blank', 'iso_bedroom', 'iso_living', 'diorama_bedroom', 'diorama_living', 'diorama_lounge', 'diorama_terrace', 'diorama_tatami']);
const VALID_FRAME_MODES = new Set<RoomFrameMode>(['pinned', 'latest', 'daily_shuffle', 'visit_shuffle', 'starred_shuffle']);
const VALID_LAMPS = new Set<RoomLampMode>(['auto', 'on', 'off']);
const VALID_PRESETS = new Set<RoomPresetCharacter>(['cat', 'whale']);
const VALID_BADGES = new Set<RoomBadgeSource>(['none', 'journal', 'outfit', 'todos', 'weather', 'note']);
const SPOT_ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const ROOM_ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const PRESETS_ROOT = resolve(MODULE_DIR, '..', '..', 'assets', 'room-presets');

const presetCache = new Map<string, string>();

const ISO_OPTIONS = {
  wallStyle: ['solid', 'stripe', 'wainscot', 'wood'],
  floorStyle: ['plank', 'herringbone', 'tile', 'stone'],
  rugStyle: ['round', 'woven', 'star', 'none'],
  windowStyle: ['bay', 'arch', 'grid'],
  exteriorMode: ['world', 'ambient', 'minimal'],
  windowScenic: ['auto', 'sakura_town', 'neon_city', 'sunset_sea', 'misty_forest', 'aurora_snow', 'cloud_sea'],
  seasonalDecor: ['auto', 'none', 'spring', 'summer', 'autumn', 'winter', 'festive', 'christmas', 'newyear', 'midautumn', 'halloween', 'qingming', 'dragonboat', 'qixi', 'winter_solstice'],
};
const FURNITURE = new Set<RoomIsoFurnitureKey>(['bed', 'desk', 'sofa', 'bookshelf', 'plant', 'lamp', 'cabinet', 'tea', 'dining', 'kitchen', 'media',
  'swing', 'telescope', 'greenhouse', 'kotatsu', 'shishiodoshi']);

export function sanitizeIsoConfig(raw: unknown): RoomIsoConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const config: RoomIsoConfig = {};
  for (const [key, values] of Object.entries(ISO_OPTIONS)) {
    const value = r[key];
    if (typeof value === 'string' && values.includes(value)) Object.assign(config, { [key]: value });
  }
  for (const key of ['ambientMotion', 'parallax'] as const) {
    if (typeof r[key] === 'boolean') config[key] = r[key];
  }
  if (Array.isArray(r.hiddenFurniture)) {
    const keys = r.hiddenFurniture.filter((k): k is RoomIsoFurnitureKey => FURNITURE.has(k));
    if (keys.length || !r.hiddenFurniture.length) config.hiddenFurniture = [...new Set(keys)];
  }
  if (r.customBlueprint !== undefined) {
    try {
      config.customBlueprint = parseBlueprint(r.customBlueprint);
    } catch {
      // 损坏的蓝图不影响同一间房里的材质与摆件。
    }
  }
  return Object.keys(config).length ? config : undefined;
}

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function clamp(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function assertInside(root: string, target: string): string {
  const r = resolve(root);
  const t = resolve(target);
  if (t !== r && !t.startsWith(`${r}${sep}`)) {
    throw new Error('非法房间资源路径');
  }
  return t;
}

export function roomRootDir(dataDir: string): string {
  return join(dataDir, 'room');
}

export function roomAssetsDir(dataDir: string): string {
  return join(roomRootDir(dataDir), 'assets');
}

export function roomStatePath(dataDir: string): string {
  return join(roomRootDir(dataDir), ROOM_STATE_FILE);
}

/** 6 个开箱即用的内置实时联动热点（支持改写点击行为与显隐）。 */
export function defaultRoomObjects(): RoomObject[] {
  return [
    {
      id: 'builtin-window',
      label: '落地窗 · 实时天色天气',
      builtinKey: 'window',
      visible: true,
      x: 24,
      y: 26,
      scale: 1,
      zIndex: 10,
      badge: 'weather',
      action: { type: 'navigate', target: 'calendar' },
    },
    {
      id: 'builtin-frame',
      label: '墙上相框 · 精选照片',
      builtinKey: 'frame',
      visible: true,
      x: 68,
      y: 24,
      scale: 1,
      zIndex: 12,
      badge: 'none',
      action: { type: 'open_lightbox' },
    },
    {
      id: 'builtin-wardrobe',
      label: '小衣架 · 今日穿搭',
      builtinKey: 'wardrobe_rack',
      visible: true,
      x: 84,
      y: 52,
      scale: 1,
      zIndex: 14,
      badge: 'outfit',
      action: { type: 'wear_outfit' },
    },
    {
      id: 'builtin-journal',
      label: '书桌手账本 · 生活手记',
      builtinKey: 'desk_journal',
      visible: true,
      x: 22,
      y: 62,
      scale: 1,
      zIndex: 18,
      badge: 'journal',
      action: { type: 'navigate', target: 'journal' },
    },
    {
      id: 'builtin-lamp',
      label: '暖光台灯 · 开关氛围',
      builtinKey: 'lamp',
      visible: true,
      x: 13,
      y: 51,
      scale: 1,
      zIndex: 19,
      badge: 'none',
      action: { type: 'toggle_lamp' },
    },
    {
      id: 'builtin-notes',
      label: '便利贴板 · 约定与纸条',
      builtinKey: 'note_board',
      visible: true,
      x: 47,
      y: 28,
      scale: 1,
      zIndex: 16,
      badge: 'note',
      action: { type: 'room_note' },
    },
  ];
}

/** 5 个内置默认房间位置（坐标与关键词均可被用户自由调整，同时允许新增任意自定义位置）。 */
export function defaultRoomSpots(): RoomSpotConfig[] {
  return [
    {
      id: 'desk',
      label: '书桌前',
      builtin: true,
      isAway: false,
      x: 24,
      y: 74,
      scale: 1,
      defaultPose: 'sit',
      keywords: ['写', '学习', '工作', '画', '手账', '看书', '电脑', '整理', '代码', '读书', '复盘'],
    },
    {
      id: 'sofa',
      label: '懒人沙发',
      builtin: true,
      isAway: false,
      x: 49,
      y: 76,
      scale: 1.04,
      defaultPose: 'idle',
      keywords: ['沙发', '看剧', '听歌', '游戏', '追番', '放松', '喝茶', '吃零食'],
    },
    {
      id: 'window',
      label: '落地窗边',
      builtin: true,
      isAway: false,
      x: 35,
      y: 64,
      scale: 0.96,
      defaultPose: 'idle',
      keywords: ['窗', '阳台', '晒太阳', '看雨', '看天', '拉伸', '早起', '伸懒腰', '浇花'],
    },
    {
      id: 'bed',
      label: '软床上',
      builtin: true,
      isAway: false,
      x: 76,
      y: 69,
      scale: 0.96,
      defaultPose: 'sleep',
      keywords: ['睡觉', '午睡', '小睡', '入睡', '午休', '补觉', '入梦', '赖床', '晚安'],
    },
    {
      id: 'away',
      label: '出门在外',
      builtin: true,
      isAway: true,
      x: 50,
      y: 50,
      scale: 1,
      defaultPose: 'wave',
      keywords: ['外出', '出门', '散步', '逛街', '通勤', '买菜', '咖啡馆', '公园', '商场'],
    },
  ];
}

/** 坐标为等轴测画布上角色脚底的百分比，沙发在客厅更靠窗。 */
export function defaultIsoSpotsForLayout(layout: 'iso_bedroom' | 'iso_living' | DioramaLayout): RoomSpotConfig[] {
  const lounge = layout === 'diorama_lounge';
  const terrace = layout === 'diorama_terrace';
  const tatami = layout === 'diorama_tatami';
  const living = layout === 'iso_living' || layout === 'diorama_living' || lounge || terrace || tatami;
  const positions = isoAnchors(living);
  const scales: Record<string, number> = { desk: .82, sofa: .88, window: .77, bed: .9, away: 1 };
  const [desk, sofa, window, bed, away] = defaultRoomSpots();
  const anchors = (terrace || tatami) && roomComposition(layout).plan.anchors;
  const spots = tatami ? [
    { ...sofa, id: 'kotatsu', label: '暖被炉边', keywords: ['和室', '榻榻米', '被炉', '喝茶', '品茶', '取暖'] },
    { ...window, id: 'engawa', label: '缘侧廊下', keywords: ['缘侧', '廊下', '长廊', '赏枫', '吹风'] },
    { ...desk, label: '茶室书案', keywords: ['茶室', '书案', '写字', '手帐', '看书', '工作'] },
    { ...window, label: '枯山水庭院', keywords: ['庭院', '枯山水', '惊鹿', '听水', '石灯笼'] },
    { ...away, label: '外出中' },
  ] : terrace ? [
    { ...sofa, label: '藤编吊椅', keywords: ['吊椅', '摇椅', '晒太阳', '荡秋千'] },
    { ...desk, id: 'tea', label: '下午茶桌', keywords: ['喝下午茶', '下午茶', '喝茶', '品茶', '茶点'] },
    { ...window, id: 'stargaze', label: '观星望远镜', keywords: ['看星星', '观星', '望远镜', '星空', '看月亮'] },
    { ...window, label: '花房窗边', keywords: ['阳台', '露台', '花房', '种花', '赏花', '浇花', '吹风'] },
    { ...away, label: '外出中' },
  ] : lounge ? [
    { ...desk, id: 'dining', label: '餐桌旁', keywords: ['吃饭', '用餐', '早餐', '午餐', '晚餐', '餐桌', '宵夜'] },
    { ...desk, id: 'kitchen', label: '小灶台旁', defaultPose: 'idle', keywords: ['下厨', '做饭', '烹饪', '厨房', '烘焙', '煮'] },
    { ...sofa, label: '追剧沙发', keywords: ['沙发', '游戏', '看剧', '追剧', '追番', '电影', '电视'] }, window, away,
  ] : layout === 'diorama_living' ? [
    { ...desk, label: '原木书桌' },
    { ...sofa, label: '海景沙发', keywords: ['沙发', '海景', '听歌', '放松'] }, window,
    { ...desk, id: 'tea', label: '茶角单椅', keywords: ['喝茶', '茶角', '下午茶', '泡茶'] }, away,
  ] : [desk, sofa, window, bed, away];
  return spots.map(spot => {
    const [x, y] = isDiorama(layout) ? anchorPercent(living, spot.id, lounge, terrace, tatami) : positions[spot.id];
    return { ...spot, x, y, scale: isDiorama(layout) ? 1 : scales[spot.id],
      ...(anchors && !spot.isAway && { pos3d: anchors[spot.id] }) };
  });
}

/** 为用户新建的额外房间生成按户型壳定制的轻量默认热点（不塞卧室专属衣架等）。 */
export function defaultSpaceObjects(layoutPreset: RoomLayoutPreset): RoomObject[] {
  if (isIso(layoutPreset)) {
    const terrace = layoutPreset === 'diorama_terrace';
    const tatami = layoutPreset === 'diorama_tatami';
    const living = layoutPreset === 'iso_living' || layoutPreset === 'diorama_living' || layoutPreset === 'diorama_lounge' || terrace || tatami;
    const anchors = isoAnchors(living);
    return defaultRoomObjects().map((obj) => {
      const key = obj.builtinKey === 'window' ? 'windowPane' : obj.builtinKey!;
      const [x, y] = isDiorama(layoutPreset) ? anchorPercent(living, key, layoutPreset === 'diorama_lounge', terrace, tatami) : anchors[key];
      return { ...obj, x, y, ...(tatami && key === 'desk_journal' && { label: '茶室书案 · 生活手记' }),
        ...(terrace && key === 'desk_journal' && { label: '下午茶桌 · 生活手记' }) };
    });
  }
  if (layoutPreset === 'bedroom') return defaultRoomObjects();
  if (layoutPreset === 'living') {
    return [
      {
        id: 'builtin-window',
        label: '全景落地窗 · 实时天色天气',
        builtinKey: 'window',
        visible: true,
        x: 24,
        y: 26,
        scale: 1,
        zIndex: 10,
        badge: 'weather',
        action: { type: 'navigate', target: 'calendar' },
      },
      {
        id: 'builtin-frame',
        label: '墙上相框 · 精选照片',
        builtinKey: 'frame',
        visible: true,
        x: 68,
        y: 24,
        scale: 1,
        zIndex: 12,
        badge: 'none',
        action: { type: 'open_lightbox' },
      },
      {
        id: 'builtin-notes',
        label: '家庭留言板 · 约定与纸条',
        builtinKey: 'note_board',
        visible: true,
        x: 47,
        y: 28,
        scale: 1,
        zIndex: 16,
        badge: 'note',
        action: { type: 'room_note' },
      },
      {
        id: 'builtin-lamp',
        label: '氛围暖灯 · 开关灯光',
        builtinKey: 'lamp',
        visible: true,
        x: 13,
        y: 52,
        scale: 1,
        zIndex: 19,
        badge: 'none',
        action: { type: 'toggle_lamp' },
      },
    ];
  }
  // blank 极简留白画布：仅保留墙上相框与家庭留言板两个轻入口
  return [
    {
      id: 'builtin-frame',
      label: '墙上相框 · 精选照片',
      builtinKey: 'frame',
      visible: true,
      x: 72,
      y: 24,
      scale: 1,
      zIndex: 12,
      badge: 'none',
      action: { type: 'open_lightbox' },
    },
    {
      id: 'builtin-notes',
      label: '家庭留言板 · 约定与纸条',
      builtinKey: 'note_board',
      visible: true,
      x: 26,
      y: 24,
      scale: 1,
      zIndex: 16,
      badge: 'note',
      action: { type: 'room_note' },
    },
  ];
}

/** 为用户新建的额外房间生成按户型壳定制的初始落位点（均允许用户自由编辑、拖拽与删除）。 */
export function defaultSpaceSpots(layoutPreset: RoomLayoutPreset): RoomSpotConfig[] {
  if (isIso(layoutPreset)) return defaultIsoSpotsForLayout(layoutPreset);
  if (layoutPreset === 'bedroom') {
    return defaultRoomSpots().filter((s) => !s.isAway).map((s) => ({ ...s, builtin: false }));
  }
  if (layoutPreset === 'living') {
    return [
      {
        id: 'sofa',
        label: '休闲角',
        isAway: false,
        x: 50,
        y: 74,
        scale: 1.04,
        defaultPose: 'sit',
        keywords: [],
      },
      {
        id: 'desk',
        label: '长桌边',
        isAway: false,
        x: 26,
        y: 72,
        scale: 1,
        defaultPose: 'sit',
        keywords: [],
      },
      {
        id: 'window',
        label: '窗边',
        isAway: false,
        x: 74,
        y: 66,
        scale: 0.96,
        defaultPose: 'idle',
        keywords: [],
      },
    ];
  }
  return [
    {
      id: 'center',
      label: '房间中央',
      isAway: false,
      x: 50,
      y: 72,
      scale: 1,
      defaultPose: 'idle',
      keywords: [],
    },
  ];
}

export function defaultRoomState(): RoomState {
  return {
    theme: 'cream',
    lampMode: 'auto',
    ceilingLightMode: 'auto',
    background: { mode: 'svg' },
    character: {
      mode: 'library',
      presetId: 'cat',
    },
    frameMode: 'latest',
    mainRoomName: '温馨主卧',
    mainLayoutPreset: 'bedroom',
    mainKeywords: ['卧室', '主卧', '房间'],
    notes: [],
    objects: defaultRoomObjects(),
    spots: defaultRoomSpots(),
    extraRooms: [],
    updatedAt: Date.now(),
  };
}

function sanitizeSpotKeywords(raw: unknown): string[] {
  const parts = Array.isArray(raw)
    ? raw.map((x) => cleanStr(x, 20))
    : typeof raw === 'string'
      ? raw.split(/[,，、;\s]+/).map((x) => cleanStr(x, 20))
      : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const k of parts) {
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(k);
    if (out.length >= 20) break;
  }
  return out;
}

// 存档没有拖动标记，只认同一内置编号的完整历史坐标对，保留单轴微调和其他属性。
const oldDiorama: Record<string, [number, number]> = {
  bed: [44.039, 62.864], desk: [55.1, 58.194], window: [68.005, 62.537],
  frame: [23.146, 37.883], windowPane: [74.58, 38.786], lamp: [74.887, 52.249],
  desk_journal: [56.452, 42.143], wardrobe_rack: [32.917, 33.065], note_board: [59.586, 27.594],
};

const previousDefaults = [...VALID_LAYOUTS].flatMap(layout => [
  ...defaultSpaceObjects(layout), ...defaultSpaceSpots(layout),
]);

function migratePosition<T extends RoomSpotConfig | RoomObject>(item: T, def?: RoomSpotConfig | RoomObject) {
  if (!def || (def.x === item.x && def.y === item.y)) return item;
  const key = 'builtinKey' in def ? (def.builtinKey === 'window' ? 'windowPane' : def.builtinKey) : def.id;
  const legacy = key === 'sofa' ? [[32.794, 70.361], [49.754, 74.212]] : [oldDiorama[key ?? '']];
  const old = previousDefaults.find(p => p.id === item.id && p.x === item.x && p.y === item.y);
  if (!old && !legacy.some(p => p && p[0] === item.x && p[1] === item.y)) return item;
  return { ...item, x: def.x, y: def.y, scale: item.scale === old?.scale ? def.scale : item.scale };
}

function spotPosition(value: unknown, size = defaultSize): RoomVector | undefined {
  if (!Array.isArray(value) || value.length !== 3) return;
  const [x, y, z] = value;
  if (![x, y, z].every(Number.isFinite) || Math.abs(x) > size.width / 2 || Math.abs(z) > size.depth / 2
    || y < 0 || y > size.height) return;
  return [x, y, z];
}

function sanitizeSpots(raw: unknown, layout: RoomLayoutPreset, config?: RoomIsoConfig): RoomSpotConfig[] {
  const defaults = isIso(layout) ? defaultIsoSpotsForLayout(layout) : defaultRoomSpots();
  if (!Array.isArray(raw) || raw.length === 0) return defaults;
  const out: RoomSpotConfig[] = [];
  const seen = new Set<string>();
  const maxSpots = 24 + defaults.length;
  let customCount = 0;
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const rawId = cleanStr(r.id, 32).toLowerCase();
    const id = SPOT_ID_RE.test(rawId) ? rawId : `spot-${randomUUID().slice(0, 6)}`;
    if (seen.has(id)) continue;
    const def = defaults.find((d) => d.id === id);
    const pos3d = isDiorama(layout) ? spotPosition(r.pos3d, config?.customBlueprint?.roomSize) : undefined;
    // 早期书房误用卧室模板，仅替换没有被用户改造的软床。
    if (layout === 'diorama_living' && id === 'bed' && r.builtin && r.label === '软床上' && !pos3d
      && !raw.some(s => s?.id === 'tea') && (r.x === anchorPercent(true, 'bed')[0]
        || previousDefaults.some(p => p.id === id && p.x === r.x && p.y === r.y)
        || (r.x === oldDiorama.bed[0] && r.y === oldDiorama.bed[1]))) {
      out.push(defaults.find(s => s.id === 'tea')!);
      continue;
    }
    if (!def && ++customCount > 24) continue;
    seen.add(id);
    const label = cleanStr(r.label, 24) || def?.label || '自定义角落';
    const rawPose = cleanStr(r.defaultPose, 32).toLowerCase();
    const defaultPose = isValidChibiPose(rawPose) ? rawPose : (def?.defaultPose ?? 'idle');
    const keywords = r.keywords !== undefined ? sanitizeSpotKeywords(r.keywords) : (def?.keywords ?? []);
    out.push({
      id,
      label,
      ...(pos3d ? { pos3d } : {}),
      ...(def ? { builtin: true } : {}),
      isAway: def ? Boolean(def.isAway) : r.isAway === true,
      x: clamp(r.x, 4, 96, def?.x ?? 50),
      y: clamp(r.y, 8, 94, def?.y ?? 70),
      scale: clamp(r.scale, 0.45, 1.8, def?.scale ?? 1),
      defaultPose,
      keywords,
    });
    if (out.length >= maxSpots) break;
  }
  if (!out.some(s => !s.isAway)) out.unshift(defaults[0]);
  if (!seen.has('away')) out.push(defaults.find(d => d.isAway)!);
  if (!isDiorama(layout)) return out;
  return out.map(item => {
    const def = defaults.find(d => d.id === item.id);
    if (!def || item.pos3d) return item;
    const old = defaultRoomSpots().find(d => d.id === item.id);
    const aligned = migratePosition(item, def);
    if (!old || layout !== 'diorama_living' || !raw.some(s => s?.id === 'bed' && s?.builtin)) return aligned;
    return { ...aligned, label: item.label === old.label ? def.label : item.label,
      keywords: isDeepStrictEqual(item.keywords, old.keywords) ? def.keywords : item.keywords };
  });
}

function sanitizeAction(raw: unknown, fallback: RoomAction): RoomAction {
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Record<string, unknown>;
  switch (r.type) {
    case 'souvenir': {
      const keepsakeId = cleanStr(r.keepsakeId, 100);
      return keepsakeId ? { type: 'souvenir', keepsakeId } : fallback;
    }
    case 'navigate': {
      const target = cleanStr(r.target, 32);
      if (!target) return fallback;
      const subTab = cleanStr(r.subTab, 32);
      return { type: 'navigate', target, ...(subTab ? { subTab } : {}) };
    }
    case 'open_lightbox': {
      const galleryId = cleanStr(r.galleryId, 80);
      return { type: 'open_lightbox', ...(galleryId ? { galleryId } : {}) };
    }
    case 'room_note':
      return { type: 'room_note' };
    case 'toggle_lamp':
      return { type: 'toggle_lamp' };
    case 'wear_outfit':
      return { type: 'wear_outfit' };
    case 'invite': {
      const kind = r.kind === 'plan' || r.kind === 'draw' ? r.kind : 'journal';
      const prompt = cleanStr(r.prompt, 200);
      return { type: 'invite', kind, ...(prompt ? { prompt } : {}) };
    }
    case 'open_url': {
      const url = cleanStr(r.url, 400);
      if (!/^https?:\/\//i.test(url)) return fallback;
      return { type: 'open_url', url };
    }
    case 'send_cue': {
      const text = cleanStr(r.text, 240);
      if (!text) return fallback;
      return { type: 'send_cue', text };
    }
    default:
      return fallback;
  }
}

function sanitizePlacement(raw: unknown): RoomPlacement3d | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  const { mode, pos, normal, rotY, scale, shelfIndex, storedInCabinet } = raw as RoomPlacement3d;
  if (mode !== 'surface' && mode !== 'standee' && mode !== 'cabinet') return;
  const vector = (v: unknown): v is RoomVector =>
    Array.isArray(v) && v.length === 3 && [v[0], v[1], v[2]].every(Number.isFinite);
  // 最大蓝图尺寸为十二米，预留墙沿和底座厚度。
  if (!vector(pos) || Math.abs(pos[0]) > 6.5 || Math.abs(pos[2]) > 6.5 || pos[1] < -.6 || pos[1] > 6.5) return;
  const out: RoomPlacement3d = { mode, pos: [...pos] };
  if (normal !== undefined) {
    if (!vector(normal) || Math.abs(Math.hypot(...normal) - 1) > .001) return;
    out.normal = [...normal];
  }
  if (Number.isFinite(rotY)) out.rotY = clamp(rotY, -360, 360, 0);
  if (Number.isFinite(scale)) out.scale = clamp(scale, .15, 3, 1);
  if (mode === 'cabinet') {
    if (shelfIndex === 0 || shelfIndex === 1 || shelfIndex === 2) out.shelfIndex = shelfIndex;
    if (typeof storedInCabinet === 'boolean') out.storedInCabinet = storedInCabinet;
  }
  return out;
}

function sanitizeObjects(raw: unknown, layout: RoomLayoutPreset, fillDefaults = true): RoomObject[] {
  const defaults = isIso(layout) ? defaultSpaceObjects(layout) : defaultRoomObjects();
  if (!Array.isArray(raw)) return fillDefaults ? defaults : defaultSpaceObjects(layout);
  const out: RoomObject[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const id = cleanStr(r.id, 64) || `obj-${randomUUID().slice(0, 8)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const def = defaults.find((d) => d.id === id);
    const label = cleanStr(r.label, 48) || def?.label || '房间摆件';
    const badge: RoomBadgeSource = VALID_BADGES.has(r.badge as RoomBadgeSource)
      ? (r.badge as RoomBadgeSource)
      : (def?.badge ?? 'none');
    let image: RoomObject['image'];
    if (r.image && typeof r.image === 'object') {
      const im = r.image as Record<string, unknown>;
      const kind = im.kind === 'room_asset' || im.kind === 'gallery' ? im.kind : 'builtin';
      const ref = cleanStr(im.ref, 120);
      if (ref) image = { kind, ref };
    }
    const placement3d = sanitizePlacement(r.placement3d);
    const model3d = roomModels.find(key => key === r.model3d);
    out.push({
      ...(placement3d ? { placement3d } : {}),
      ...(model3d ? { model3d } : {}),
      id,
      label,
      ...(def?.builtinKey ? { builtinKey: def.builtinKey } : {}),
      visible: r.visible !== false,
      x: clamp(r.x, 4, 96, def?.x ?? 50),
      y: clamp(r.y, 6, 94, def?.y ?? 55),
      scale: clamp(r.scale, 0.35, 2.2, def?.scale ?? 1),
      zIndex: Math.round(clamp(r.zIndex, 1, 60, def?.zIndex ?? 20)),
      ...(image ? { image } : {}),
      badge,
      action: sanitizeAction(r.action, def?.action ?? { type: 'room_note' }),
    });
  }
  // 补齐缺失的内置热点，兼容未来版本升级
  if (fillDefaults) for (const def of defaults) {
    if (!seen.has(def.id)) out.push(def);
  }
  return isDiorama(layout) ? out.map(item => migratePosition(item, defaults.find(d => d.id === item.id))) : out;
}

function sanitizeNotes(raw: unknown): RoomNote[] {
  if (!Array.isArray(raw)) return [];
  const out: RoomNote[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const text = cleanStr(r.text, 240);
    if (!text) continue;
    const isVisitNote = r.source === 'neighborhood_visit';
    const guestPeerId = isVisitNote ? cleanStr(r.guestPeerId, 64) : '';
    const guestName = isVisitNote ? cleanStr(r.guestName, 32) : '';
    out.push({
      id: cleanStr(r.id, 64) || `note-${randomUUID().slice(0, 8)}`,
      by: r.by === 'companion' ? 'companion' : 'owner',
      text,
      at: Number(r.at) || Date.now(),
      ...(isVisitNote ? { source: 'neighborhood_visit' as const } : {}),
      ...(guestPeerId ? { guestPeerId } : {}),
      ...(guestName ? { guestName } : {}),
    });
  }
  let ordinary = 0, visits = 0;
  return out.sort((a, b) => b.at - a.at)
    .filter(note => note.source === 'neighborhood_visit' ? ++visits <= 16 : ++ordinary <= 24);
}

function sanitizeExtraSpaceSpots(raw: unknown, layoutPreset: RoomLayoutPreset, config?: RoomIsoConfig): RoomSpotConfig[] {
  if (isIso(layoutPreset)) return sanitizeSpots(raw, layoutPreset, config);
  if (!Array.isArray(raw) || raw.length === 0) return defaultSpaceSpots(layoutPreset);
  const out: RoomSpotConfig[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const rawId = cleanStr(r.id, 32).toLowerCase();
    const id = SPOT_ID_RE.test(rawId) ? rawId : `spot-${randomUUID().slice(0, 6)}`;
    if (seen.has(id) || (out.length >= 28 && !seen.has('away') && id !== 'away')) continue;
    seen.add(id);
    const label = cleanStr(r.label, 24) || '房间角落';
    const rawPose = cleanStr(r.defaultPose, 32).toLowerCase();
    const defaultPose = isValidChibiPose(rawPose) ? rawPose : 'idle';
    const keywords = sanitizeSpotKeywords(r.keywords);
    out.push({
      id,
      label,
      ...(r.builtin === true ? { builtin: true } : {}),
      isAway: r.isAway === true,
      x: clamp(r.x, 4, 96, 50),
      y: clamp(r.y, 8, 94, 72),
      scale: clamp(r.scale, 0.45, 1.8, 1),
      defaultPose,
      keywords,
    });
    if (out.length >= 29) break;
  }
  if (!out.some(s => !s.isAway)) out.unshift(defaultSpaceSpots(layoutPreset)[0]);
  return out;
}

function resolveFrameMode(rawMode: unknown, frameGalleryId?: string): RoomFrameMode {
  if (VALID_FRAME_MODES.has(rawMode as RoomFrameMode)) return rawMode as RoomFrameMode;
  return frameGalleryId ? 'pinned' : 'latest';
}

function sanitizeExtraRooms(raw: unknown): RoomSpace[] {
  if (!Array.isArray(raw)) return [];
  const out: RoomSpace[] = [];
  const seen = new Set<string>([MAIN_ROOM_ID]);
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const rawId = cleanStr(r.id, 32).toLowerCase();
    const id = ROOM_ID_RE.test(rawId) && !seen.has(rawId)
      ? rawId
      : `room-${randomUUID().slice(0, 6)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const name = cleanStr(r.name, 24) || '新房间';
    const layoutPreset: RoomLayoutPreset = VALID_LAYOUTS.has(r.layoutPreset as RoomLayoutPreset)
      ? (r.layoutPreset as RoomLayoutPreset)
      : 'living';
    const bg = (r.background && typeof r.background === 'object' ? r.background : {}) as Record<string, unknown>;
    const frameGalleryId = cleanStr(r.frameGalleryId, 80) || undefined;
    const isoConfig = sanitizeIsoConfig(r.isoConfig);
    out.push({
      id,
      name,
      layoutPreset,
      isoConfig,
      keywords: sanitizeSpotKeywords(r.keywords),
      theme: VALID_THEMES.has(r.theme as RoomTheme) ? (r.theme as RoomTheme) : 'cream',
      lampMode: VALID_LAMPS.has(r.lampMode as RoomLampMode) ? (r.lampMode as RoomLampMode) : 'auto',
      ceilingLightMode: VALID_LAMPS.has(r.ceilingLightMode as RoomLampMode) ? r.ceilingLightMode as RoomLampMode : 'auto',
      background: {
        mode: bg.mode === 'custom' ? 'custom' : 'svg',
        ...(cleanStr(bg.dayAsset, 120) ? { dayAsset: cleanStr(bg.dayAsset, 120) } : {}),
        ...(cleanStr(bg.nightAsset, 120) ? { nightAsset: cleanStr(bg.nightAsset, 120) } : {}),
      },
      ...(frameGalleryId ? { frameGalleryId } : {}),
      frameMode: resolveFrameMode(r.frameMode, frameGalleryId),
      objects: sanitizeObjects(r.objects, layoutPreset, isDiorama(layoutPreset)),
      spots: sanitizeExtraSpaceSpots(r.spots, layoutPreset, isoConfig),
    });
    if (out.length >= MAX_TOTAL_ROOMS - 1) break;
  }
  return out;
}

/** 将 RoomState 展开为统一有序的房间列表（第 0 项恒为主房 'main'）。 */
export function listRoomSpaces(state: RoomState): RoomSpace[] {
  const mainFrameId = state.frameGalleryId || undefined;
  const mainSpace: RoomSpace = {
    id: MAIN_ROOM_ID,
    name: state.mainRoomName || '温馨主卧',
    builtin: true,
    layoutPreset: state.mainLayoutPreset && VALID_LAYOUTS.has(state.mainLayoutPreset) ? state.mainLayoutPreset : 'bedroom',
    isoConfig: state.mainIsoConfig,
    keywords: Array.isArray(state.mainKeywords) ? state.mainKeywords : ['卧室', '主卧', '房间'],
    theme: state.theme,
    lampMode: state.lampMode,
    ceilingLightMode: state.ceilingLightMode ?? 'auto',
    background: state.background,
    ...(mainFrameId ? { frameGalleryId: mainFrameId } : {}),
    frameMode: resolveFrameMode(state.frameMode, mainFrameId),
    objects: state.objects,
    spots: state.spots,
  };
  return [mainSpace, ...(state.extraRooms ?? [])];
}

export function getRoomSpace(state: RoomState, roomId?: string): RoomSpace {
  const spaces = listRoomSpaces(state);
  if (!roomId) return spaces[0];
  return spaces.find((s) => s.id === roomId) ?? spaces[0];
}

/** 纯函数：对指定房间 ID 应用字段补丁，自动落到主房顶层或 extraRooms。 */
export function applySpacePatch(
  state: RoomState,
  roomId: string,
  updater: (space: RoomSpace) => RoomSpace,
): RoomState {
  const spaces = listRoomSpaces(state);
  const idx = spaces.findIndex((s) => s.id === roomId);
  if (idx < 0) return state;
  const updated = updater(spaces[idx]);
  if (idx === 0) {
    return {
      ...state,
      mainRoomName: updated.name || '温馨主卧',
      mainLayoutPreset: updated.layoutPreset,
      mainIsoConfig: updated.isoConfig,
      mainKeywords: updated.keywords,
      theme: updated.theme,
      lampMode: updated.lampMode,
      ceilingLightMode: updated.ceilingLightMode,
      background: updated.background,
      frameGalleryId: updated.frameGalleryId,
      frameMode: updated.frameMode,
      objects: updated.objects,
      spots: updated.spots,
    };
  }
  const extraIdx = idx - 1;
  const nextExtra = (state.extraRooms ?? []).map((s, i) => (i === extraIdx ? { ...updated, id: s.id, builtin: false } : s));
  return {
    ...state,
    extraRooms: nextExtra,
  };
}

export function normalizeRoomState(raw: unknown): RoomState {
  const base = defaultRoomState();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const bg = (r.background && typeof r.background === 'object' ? r.background : {}) as Record<string, unknown>;
  const ch = (r.character && typeof r.character === 'object' ? r.character : {}) as Record<string, unknown>;

  const extraRooms = sanitizeExtraRooms(r.extraRooms);
  const rawFrameId = cleanStr(r.frameGalleryId, 80) || undefined;
  const mainLayoutPreset: RoomLayoutPreset = VALID_LAYOUTS.has(r.mainLayoutPreset as RoomLayoutPreset)
    ? (r.mainLayoutPreset as RoomLayoutPreset)
    : 'bedroom';

  const custom = r.mainCustomLayout === true && !isDiorama(mainLayoutPreset);
  const mainIsoConfig = sanitizeIsoConfig(r.mainIsoConfig);
  const spots = custom ? sanitizeExtraSpaceSpots(r.spots, mainLayoutPreset) : sanitizeSpots(r.spots, mainLayoutPreset, mainIsoConfig);
  if (custom) {
    const away = spots.find(s => s.id === 'away');
    if (away) Object.assign(away, { builtin: true, isAway: true });
    else spots.push(defaultRoomSpots().find(s => s.id === 'away')!);
  }

  // 校验 manualRoomId 与 manualSpot（支持跨任意已存在房间）
  const rawManualRoomId = cleanStr(ch.manualRoomId, 32).toLowerCase();
  const targetRoom = rawManualRoomId
    ? extraRooms.find((rm) => rm.id === rawManualRoomId)
    : undefined;
  const resolvedManualRoomId = targetRoom ? targetRoom.id : MAIN_ROOM_ID;
  const targetSpots = targetRoom ? targetRoom.spots : spots;
  const validSpotIds = new Set<string>(targetSpots.map((s) => s.id));
  const rawManualSpot = cleanStr(ch.manualSpot, 32).toLowerCase();
  const rawManualPose = cleanStr(ch.manualPose, 32).toLowerCase();
  const hasValidManualSpot = Boolean(rawManualSpot && validSpotIds.has(rawManualSpot));
  const focus = ch.focus as RoomState['character']['focus'];
  const dining = ch.dining as RoomState['character']['dining'];
  const diningActive = dining && cleanStr(dining.sessionId, 64) && rawManualPose === 'eating'
    && dining.at === ch.manualSetAt && Number.isFinite(dining.at) && cleanStr(dining.status, 80) === ch.manualStatus;
  const outing = ch.outing as RoomState['character']['outing'];
  // 用户重新落位或改写纸条后，原行程不再拥有该状态。
  const outingActive = outing && cleanStr(outing.sessionId, 64) && rawManualSpot === 'away'
    && !targetRoom && !rawManualPose && Number.isFinite(outing.at) && outing.at === ch.manualSetAt
    && cleanStr(outing.status, 80) && outing.status === ch.manualStatus;

  return {
    theme: VALID_THEMES.has(r.theme as RoomTheme) ? (r.theme as RoomTheme) : base.theme,
    lampMode: VALID_LAMPS.has(r.lampMode as RoomLampMode) ? (r.lampMode as RoomLampMode) : base.lampMode,
    ceilingLightMode: VALID_LAMPS.has(r.ceilingLightMode as RoomLampMode) ? r.ceilingLightMode as RoomLampMode : 'auto',
    background: {
      mode: bg.mode === 'custom' ? 'custom' : 'svg',
      ...(cleanStr(bg.dayAsset, 120) ? { dayAsset: cleanStr(bg.dayAsset, 120) } : {}),
      ...(cleanStr(bg.nightAsset, 120) ? { nightAsset: cleanStr(bg.nightAsset, 120) } : {}),
    },
    character: {
      mode: ch.mode === 'preset' ? 'preset' : 'library',
      ...(cleanStr(ch.characterId, 80) ? { characterId: cleanStr(ch.characterId, 80) } : {}),
      presetId: VALID_PRESETS.has(ch.presetId as RoomPresetCharacter) ? (ch.presetId as RoomPresetCharacter) : 'cat',
      ...(hasValidManualSpot && resolvedManualRoomId !== MAIN_ROOM_ID ? { manualRoomId: resolvedManualRoomId } : {}),
      ...(hasValidManualSpot ? { manualSpot: rawManualSpot } : {}),
      ...(focus && cleanStr(focus.sessionId, 64) && Number.isFinite(focus.at) && cleanStr(focus.status, 160)
        ? { focus: { sessionId: cleanStr(focus.sessionId, 64), at: focus.at, status: cleanStr(focus.status, 160) } } : {}),
      ...(diningActive ? { dining: { sessionId: dining.sessionId, at: dining.at, status: dining.status } } : {}),
      ...(outingActive ? { outing: { sessionId: outing.sessionId, status: outing.status, at: outing.at } } : {}),
      ...(rawManualPose && isValidChibiPose(rawManualPose) ? { manualPose: rawManualPose } : {}),
      ...(cleanStr(ch.manualStatus, 80) ? { manualStatus: cleanStr(ch.manualStatus, 80) } : {}),
      ...(Number.isFinite(Number(ch.manualSetAt)) && Number(ch.manualSetAt) > 0
        ? { manualSetAt: Number(ch.manualSetAt) }
        : {}),
    },
    ...(rawFrameId ? { frameGalleryId: rawFrameId } : {}),
    frameMode: resolveFrameMode(r.frameMode, rawFrameId),
    mainRoomName: cleanStr(r.mainRoomName, 24) || '温馨主卧',
    mainLayoutPreset,
    mainIsoConfig,
    mainKeywords: r.mainKeywords !== undefined ? sanitizeSpotKeywords(r.mainKeywords) : ['卧室', '主卧', '房间'],
    notes: sanitizeNotes(r.notes),
    ...(typeof r.lastOwnerNotesReadAt === 'number' && Number.isFinite(r.lastOwnerNotesReadAt) && r.lastOwnerNotesReadAt >= 0
      ? { lastOwnerNotesReadAt: r.lastOwnerNotesReadAt }
      : {}),
    ...(custom ? { mainCustomLayout: true } : {}),
    objects: sanitizeObjects(r.objects, mainLayoutPreset, !custom),
    spots,
    ...(extraRooms.length > 0 ? { extraRooms } : {}),
    updatedAt: Number(r.updatedAt) || Date.now(),
  };
}

export function readRoomState(dataDir: string): RoomState {
  const raw = readJson<unknown>(roomStatePath(dataDir), null);
  return normalizeRoomState(raw);
}

function souvenirPlacements(state: RoomState) {
  const placements = new Map<string, { roomId: string; objectId: string; label: string }>();
  for (const room of listRoomSpaces(state)) {
    for (const obj of room.objects) {
      if (obj.action.type === 'souvenir') {
        placements.set(obj.action.keepsakeId, { roomId: room.id, objectId: obj.id, label: obj.label });
      }
    }
  }
  return placements;
}

/** 漫游关闭期间也能装修房间，重新查看拾物架时以实际摆件为准。 */
export function reconcileRoomKeepsakes(dataDir: string, state: RoomState) {
  const placements = souvenirPlacements(state);
  const items = readOutingKeepsakes(dataDir);
  let changed = false;
  for (const item of items) {
    const curr = placements.get(item.id);
    if (!isDeepStrictEqual(item.roomPlacement, curr)) {
      changed = true;
      item.roomPlacement = curr;
    }
  }
  if (changed) writeOutingKeepsakes(dataDir, items);
  return items;
}

function saveRoomState(dataDir: string, next: RoomState, before?: ReturnType<typeof souvenirPlacements>) {
  const clean = normalizeRoomState({ ...next, updatedAt: Date.now() });
  ensureDir(roomRootDir(dataDir));
  writeJsonAtomic(roomStatePath(dataDir), clean);
  if (before && !isDeepStrictEqual(before, souvenirPlacements(clean))) reconcileRoomKeepsakes(dataDir, clean);
  return clean;
}

export function writeRoomState(dataDir: string, next: RoomState, syncKeepsakes = true): RoomState {
  return saveRoomState(dataDir, next, syncKeepsakes ? souvenirPlacements(readRoomState(dataDir)) : undefined);
}

export function updateRoomState(
  dataDir: string,
  updater: (prev: RoomState) => RoomState,
  syncKeepsakes = true,
): RoomState {
  const prev = readRoomState(dataDir);
  const before = syncKeepsakes ? souvenirPlacements(prev) : undefined;
  return saveRoomState(dataDir, updater(prev), before);
}

/** 新建一间自定义房间（支持选择 SVG 户型壳、配色主题、房间关键词与可选自定义日/夜底图）。 */
export function createRoomSpace(
  dataDir: string,
  input: {
    name: string;
    layoutPreset?: RoomLayoutPreset;
    isoConfig?: RoomIsoConfig;
    theme?: RoomTheme;
    keywords?: string[] | string;
    background?: RoomSpace['background'];
    ceilingLightMode?: RoomLampMode;
  },
): { state: RoomState; room: RoomSpace } {
  const name = cleanStr(input.name, 24);
  if (!name) throw new Error('房间名称不能为空');
  const prev = readRoomState(dataDir);
  const existing = prev.extraRooms ?? [];
  if (existing.length >= MAX_TOTAL_ROOMS - 1) {
    throw new Error(`最多支持创建 ${MAX_TOTAL_ROOMS} 间房间（含主卧）`);
  }
  const layoutPreset: RoomLayoutPreset = VALID_LAYOUTS.has(input.layoutPreset as RoomLayoutPreset)
    ? (input.layoutPreset as RoomLayoutPreset)
    : 'living';
  const theme: RoomTheme = VALID_THEMES.has(input.theme as RoomTheme)
    ? (input.theme as RoomTheme)
    : prev.theme;
  const id = `room-${randomUUID().slice(0, 6)}`;
  const bg = input.background?.mode === 'custom'
    ? {
        mode: 'custom' as const,
        ...(cleanStr(input.background.dayAsset, 120) ? { dayAsset: cleanStr(input.background.dayAsset, 120) } : {}),
        ...(cleanStr(input.background.nightAsset, 120) ? { nightAsset: cleanStr(input.background.nightAsset, 120) } : {}),
      }
    : { mode: 'svg' as const };
  const room: RoomSpace = {
    id,
    name,
    layoutPreset,
    isoConfig: sanitizeIsoConfig(input.isoConfig),
    keywords: sanitizeSpotKeywords(input.keywords),
    theme,
    lampMode: 'auto',
    ceilingLightMode: input.ceilingLightMode ?? 'auto',
    background: bg,
    frameMode: 'latest',
    objects: defaultSpaceObjects(layoutPreset),
    spots: defaultSpaceSpots(layoutPreset),
  };
  const next = writeRoomState(dataDir, {
    ...prev,
    extraRooms: [...existing, room],
  });
  return { state: next, room: getRoomSpace(next, id) };
}

/** 切换户型只跟随原始坐标，手动对齐也保留改过的名字、关键词和姿态。 */
function alignLayout(cur: RoomSpace, patch: RoomSpacePatch) {
  const layout = patch.layoutPreset ?? cur.layoutPreset;
  const changed = layout !== cur.layoutPreset && (isIso(layout) || isIso(cur.layoutPreset));
  const reset = patch.resetIsoSpots === true && (!changed || isIso(layout));
  if (!changed && !reset) return {};
  const defaults = (key: RoomLayoutPreset) => cur.builtin && !isIso(key)
    ? { spots: defaultRoomSpots(), objects: defaultRoomObjects() }
    : { spots: defaultSpaceSpots(key), objects: defaultSpaceObjects(key) };
  const before = defaults(cur.layoutPreset);
  const after = defaults(layout);
  function align<T extends RoomSpotConfig | RoomObject>(item: T, from: T[], to: T[], force: boolean) {
    const next = to.find((s) => s.id === item.id);
    const old = from.find((s) => s.id === item.id);
    if (!next || (!force && (old?.x !== item.x || old.y !== item.y))) return item;
    const label = changed && 'builtinKey' in item && item.label === old?.label ? next.label : item.label;
    return { ...item, label, x: next.x, y: next.y, scale: force || item.scale === old?.scale ? next.scale : item.scale };
  }
  const current = patch.spots ?? cur.spots;
  const spots = after.spots.map(next => {
    const item = current.find(s => s.id === next.id);
    if (!item) return next;
    const old = before.spots.find(s => s.id === next.id);
    const aligned = align(item, before.spots, after.spots, reset);
    const result = { ...aligned, builtin: next.builtin, isAway: next.isAway,
      label: changed && old?.label === item.label ? next.label : item.label,
      keywords: changed && isDeepStrictEqual(old?.keywords, item.keywords) ? next.keywords : item.keywords };
    if (reset || (aligned !== item && isDeepStrictEqual(item.pos3d, old?.pos3d))) {
      if (next.pos3d) result.pos3d = next.pos3d;
      else delete result.pos3d;
    }
    return result;
  });
  for (const item of current) {
    if (after.spots.some(s => s.id === item.id)) continue;
    const old = before.spots.find(s => s.id === item.id);
    if (item.builtin && item.isAway && !cur.builtin && !isIso(layout)) continue;
    if (!old || !isDeepStrictEqual(item.pos3d, old.pos3d) || item.label !== old.label || item.x !== old.x || item.y !== old.y
      || item.scale !== old.scale || item.defaultPose !== old.defaultPose || !isDeepStrictEqual(item.keywords, old.keywords))
      spots.push(item);
  }
  return {
    spots,
    objects: (patch.objects ?? cur.objects).map((o) => changed ? align(o, before.objects, after.objects, false) : o),
  };
}

/** 更新指定房间（主房或自建房）的属性、点位、摆件、相框或底图。 */
export function updateRoomSpace(
  dataDir: string,
  roomId: string,
  patch: RoomSpacePatch,
  syncKeepsakes = true,
): { state: RoomState; room: RoomSpace } {
  const next = updateRoomState(dataDir, (prev) => {
    const target = listRoomSpaces(prev).find(room => room.id === roomId);
    if (!target) throw new Error('目标房间已不存在，请重新选择房间');
    if (patch.spots) {
      if (!patch.spots.some(s => s && !s.isAway && s.id !== 'away')) throw new Error('请至少保留一个室内站位');
      const missing = target.spots.filter(s => s.isAway && !patch.spots!.some(p => p.id === s.id && p.isAway));
      if (missing.length) patch = { ...patch, spots: [...missing, ...patch.spots] };
    }
    return applySpacePatch(prev, roomId, (cur) => ({
      ...cur,
      ...(patch.name !== undefined ? { name: cleanStr(patch.name, 24) || cur.name } : {}),
      ...(patch.layoutPreset !== undefined ? { layoutPreset: patch.layoutPreset } : {}),
      ...(patch.keywords !== undefined ? { keywords: sanitizeSpotKeywords(patch.keywords) } : {}),
      ...(patch.theme !== undefined ? { theme: patch.theme } : {}),
      ...(patch.ceilingLightMode !== undefined ? { ceilingLightMode: patch.ceilingLightMode } : {}),
      ...(patch.lampMode !== undefined ? { lampMode: patch.lampMode } : {}),
      ...(patch.background !== undefined ? { background: patch.background } : {}),
      ...(patch.frameGalleryId !== undefined ? { frameGalleryId: patch.frameGalleryId || undefined } : {}),
      ...(patch.frameMode !== undefined ? { frameMode: patch.frameMode } : {}),
      ...(patch.objects !== undefined ? { objects: patch.objects } : {}),
      ...(patch.spots !== undefined ? { spots: patch.spots } : {}),
      ...(patch.isoConfig !== undefined ? { isoConfig: patch.isoConfig } : {}),
      ...alignLayout(cur, patch),
    }));
  }, syncKeepsakes);
  return { state: next, room: getRoomSpace(next, roomId || MAIN_ROOM_ID) };
}

/** 一次原子写入互换两间房的内容，门牌顺序不变，手动停留随房间移动。 */
export function setMainRoomSpace(dataDir: string, roomId: string, syncKeepsakes = true): RoomState {
  return updateRoomState(dataDir, prev => {
    const target = prev.extraRooms?.find(room => room.id === roomId);
    if (!target) throw new Error('请选择一间存在的副房');
    const original = getRoomSpace(prev);
    const next = applySpacePatch(applySpacePatch(prev, MAIN_ROOM_ID, () => target), roomId, () => original);
    next.mainCustomLayout = !isDiorama(target.layoutPreset);
    const ch = prev.character;
    const current = ch.manualRoomId ?? MAIN_ROOM_ID;
    if (ch.manualSpot && ch.manualSpot !== 'away' && (current === roomId || current === MAIN_ROOM_ID)) {
      next.character = { ...ch, manualRoomId: current === roomId ? MAIN_ROOM_ID : roomId };
    }
    return next;
  }, syncKeepsakes);
}

/** 删除一间用户自建房间（主房不可删除；若角色当时手动停留在该房则自动切回自动跟随）。 */
export function deleteRoomSpace(dataDir: string, roomId: string, syncKeepsakes = true): RoomState {
  if (!roomId || roomId === MAIN_ROOM_ID) {
    throw new Error('主房间不可删除');
  }
  return updateRoomState(dataDir, (prev) => {
    const nextExtra = (prev.extraRooms ?? []).filter((r) => r.id !== roomId);
    const needClearManual = prev.character.manualRoomId === roomId;
    return {
      ...prev,
      extraRooms: nextExtra,
      ...(needClearManual
        ? {
            character: {
              ...prev.character,
              manualRoomId: undefined,
              manualSpot: undefined,
              manualPose: undefined,
              manualStatus: undefined,
              manualSetAt: undefined,
            },
          }
        : {}),
    };
  }, syncKeepsakes);
}

/** 调整自建房间门牌顺序（主房固定首位）。 */
export function reorderRoomSpaces(dataDir: string, orderedIds: string[]): RoomState {
  return updateRoomState(dataDir, (prev) => {
    const existing = prev.extraRooms ?? [];
    const byId = new Map(existing.map((r) => [r.id, r]));
    const nextExtra: RoomSpace[] = [];
    for (const id of orderedIds) {
      if (id === MAIN_ROOM_ID) continue;
      const hit = byId.get(id);
      if (hit) {
        nextExtra.push(hit);
        byId.delete(id);
      }
    }
    for (const rest of byId.values()) nextExtra.push(rest);
    return { ...prev, extraRooms: nextExtra };
  });
}

export function placeGalleryPhoto(
  dataDir: string, galleryId: string, roomId: string, mode: 'frame' | 'sticker', label?: string,
) {
  let roomName = '';
  updateRoomState(dataDir, state => {
    const target = listRoomSpaces(state).find(room => room.id === roomId);
    if (!target) throw new Error('目标房间不存在');
    roomName = target.name;
    return applySpacePatch(state, roomId, room => {
      if (mode === 'frame') return { ...room, frameGalleryId: galleryId, frameMode: 'pinned' };
      const id = 'gallery:' + galleryId;
      const previous = room.objects.find(item => item.id === id);
      const sticker: RoomObject = {
        id, x: 50, y: 55, scale: 1, zIndex: 25, badge: 'none',
        ...previous,
        label: cleanStr(label, 48) || previous?.label || '时光相册',
        image: { kind: 'gallery', ref: galleryId },
        action: { type: 'open_lightbox', galleryId },
        visible: true,
      };
      if (isDiorama(room.layoutPreset)) {
        const placement = previous?.placement3d;
        if (!placement) {
          sticker.placement3d = { mode: 'cabinet', pos: [0, 0, 0], shelfIndex: 0, storedInCabinet: false };
        } else if (placement.storedInCabinet) {
          sticker.placement3d = { ...placement, shelfIndex: placement.shelfIndex ?? 0, storedInCabinet: false };
        }
      }
      const objects = previous ? room.objects.map(item => item.id === id ? sticker : item) : [...room.objects, sticker];
      return { ...room, objects };
    });
  }, false);
  return { ok: true, roomId, roomName, mode };
}

/** 将房间内的单个自定义摆件跨房间搬移到另一间房，并按目标户型自动重置 3D 摆放位置。 */
export function moveRoomObject(
  dataDir: string,
  fromRoomId: string,
  toRoomId: string,
  objectId: string,
  syncKeepsakes = true,
): { state: RoomState; object: RoomObject; targetRoomName: string } {
  let moved: RoomObject | undefined;
  let targetRoomName = '';
  const next = updateRoomState(dataDir, (prev) => {
    const spaces = listRoomSpaces(prev);
    const source = spaces.find((r) => r.id === fromRoomId);
    const target = spaces.find((r) => r.id === toRoomId);
    if (!source) throw new Error('原房间不存在');
    if (!target) throw new Error('目标房间不存在');
    if (source.id === target.id) throw new Error('摆件已经在这间房里了');
    const found = source.objects.find((o) => o.id === objectId);
    if (!found) throw new Error('未在当前房间找到该摆件');
    if (found.builtinKey) throw new Error('内置场景热点不可跨房搬移');
    targetRoomName = target.name;
    const nextObj: RoomObject = {
      ...found,
      visible: true,
      placement3d: isDiorama(target.layoutPreset)
        ? {
            mode: 'cabinet',
            pos: [0, 0, 0],
            shelfIndex: 0,
            storedInCabinet: false,
            ...(found.placement3d?.scale !== undefined ? { scale: found.placement3d.scale } : {}),
          }
        : undefined,
    };
    moved = nextObj;
    const removed = applySpacePatch(prev, source.id, (cur) => ({
      ...cur,
      objects: cur.objects.filter((o) => o.id !== objectId),
    }));
    return applySpacePatch(removed, target.id, (cur) => ({
      ...cur,
      objects: [...cur.objects.filter((o) => o.id !== objectId), nextObj],
    }));
  }, syncKeepsakes);
  return { state: next, object: moved!, targetRoomName };
}

export function addRoomNote(
  dataDir: string,
  input: {
    by: 'owner' | 'companion';
    text: string;
    source?: 'neighborhood_visit';
    guestPeerId?: string;
    guestName?: string;
  },
): { state: RoomState; note: RoomNote } {
  const text = cleanStr(input.text, 240);
  if (!text) throw new Error('小纸条内容不能为空');
  const isVisit = input.source === 'neighborhood_visit';
  const guestPeerId = isVisit ? cleanStr(input.guestPeerId, 64) : '';
  const guestName = isVisit ? cleanStr(input.guestName, 32) : '';
  const note: RoomNote = {
    id: `note-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`,
    by: input.by,
    text,
    at: Date.now(),
    ...(isVisit ? { source: 'neighborhood_visit' as const } : {}),
    ...(guestPeerId ? { guestPeerId } : {}),
    ...(guestName ? { guestName } : {}),
  };
  const state = updateRoomState(dataDir, (prev) => ({
    ...prev,
    notes: [note, ...prev.notes],
  }));
  return { state, note };
}

export function countUnreadCompanionNotes(state: RoomState, includeNeighborhood = true): number {
  const readAt = state.lastOwnerNotesReadAt ?? 0;
  return state.notes.filter((note) =>
    note.by === 'companion'
    && note.at > readAt
    && (includeNeighborhood || note.source !== 'neighborhood_visit'),
  ).length;
}

export function markRoomNotesRead(dataDir: string, at = Date.now()): RoomState {
  return updateRoomState(dataDir, (state) => ({
    ...state,
    lastOwnerNotesReadAt: Math.max(state.lastOwnerNotesReadAt ?? 0, at),
  }));
}

export function deleteRoomNote(dataDir: string, id: string): RoomState {
  return updateRoomState(dataDir, (prev) => ({
    ...prev,
    notes: prev.notes.filter((n) => n.id !== id),
  }));
}

/** 保存房间自定义图片资源（底图或透明贴纸 PNG/WebP/JPG）。 */
export function saveRoomAsset(
  dataDir: string,
  dataUrl: string,
  prefix = 'asset',
): { filename: string; bytes: number; mime: string } {
  const m = String(dataUrl ?? '').trim().match(/^data:image\/([a-z0-9.+-]+);base64,(.+)$/i);
  if (!m) throw new Error('图片格式无效，请提供合法的 base64 图片数据');
  const rawType = m[1].toLowerCase();
  const ext = rawType.includes('png') ? 'png' : rawType.includes('webp') ? 'webp' : rawType.includes('gif') ? 'gif' : 'jpg';
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/jpeg';
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length <= 0 || bytes.length > MAX_ROOM_ASSET_BYTES) {
    throw new Error('房间图片大小为空或超过 10MB 限制');
  }
  const dir = roomAssetsDir(dataDir);
  mkdirSync(dir, { recursive: true });
  const safePrefix = prefix.replace(/[^a-z0-9_-]/gi, '').slice(0, 24) || 'asset';
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 8);
  const filename = `${safePrefix}-${Date.now().toString(36)}-${hash}.${ext}`;
  writeFileSync(assertInside(dir, join(dir, filename)), bytes);
  return { filename, bytes: bytes.length, mime };
}

export function readRoomAssetDataUrl(dataDir: string, filename: string): string | null {
  const clean = cleanStr(filename, 120);
  if (!clean) return null;
  try {
    const full = assertInside(roomAssetsDir(dataDir), join(roomAssetsDir(dataDir), clean));
    if (!existsSync(full)) return null;
    const bytes = readFileSync(full);
    const ext = clean.toLowerCase().split('.').pop();
    const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/jpeg';
    return `data:${mime};base64,${bytes.toString('base64')}`;
  } catch {
    return null;
  }
}

export function removeRoomAsset(dataDir: string, filename: string): boolean {
  const clean = cleanStr(filename, 120);
  if (!clean) return false;
  try {
    const full = assertInside(roomAssetsDir(dataDir), join(roomAssetsDir(dataDir), clean));
    if (!existsSync(full)) return false;
    rmSync(full, { force: true });
    return true;
  } catch {
    return false;
  }
}

/** 读取插件内置的猫猫 / 小鲸鱼预设透明底 Q 版贴纸（按需回退到 idle）。 */
export function readBuiltinPresetSpriteDataUrl(
  presetId: RoomPresetCharacter,
  pose: StudioChibiPose,
): { pose: StudioChibiPose; dataUrl: string } | null {
  const order: StudioChibiPose[] = [pose, 'idle', 'sit', 'sleep', 'wave'];
  for (const p of order) {
    const cacheKey = `${presetId}/${p}`;
    const cached = presetCache.get(cacheKey);
    if (cached) return { pose: p, dataUrl: cached };
    const file = join(PRESETS_ROOT, presetId, `${p}.png`);
    if (existsSync(file)) {
      const dataUrl = `data:image/png;base64,${readFileSync(file).toString('base64')}`;
      presetCache.set(cacheKey, dataUrl);
      return { pose: p, dataUrl };
    }
  }
  return null;
}

/** 返回预设贴纸磁盘路径，供一键导入人物人设卡使用。 */
export function resolveBuiltinPresetSpritePath(
  presetId: RoomPresetCharacter,
  pose: StudioChibiPose,
): string | null {
  const file = join(PRESETS_ROOT, presetId, `${pose}.png`);
  return existsSync(file) ? file : null;
}
