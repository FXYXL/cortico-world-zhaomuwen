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
import type { StudioChibiPose } from '../studio/types.ts';
import type {
  RoomAction,
  RoomBadgeSource,
  RoomFrameMode,
  RoomLampMode,
  RoomLayoutPreset,
  RoomNote,
  RoomObject,
  RoomPresetCharacter,
  RoomSpace,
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
const VALID_LAYOUTS = new Set<RoomLayoutPreset>(['bedroom', 'living', 'blank']);
const VALID_FRAME_MODES = new Set<RoomFrameMode>(['pinned', 'latest', 'daily_shuffle', 'visit_shuffle', 'starred_shuffle']);
const VALID_LAMPS = new Set<RoomLampMode>(['auto', 'on', 'off']);
const VALID_PRESETS = new Set<RoomPresetCharacter>(['cat', 'whale']);
const VALID_BADGES = new Set<RoomBadgeSource>(['none', 'journal', 'outfit', 'todos', 'weather', 'note']);
const SPOT_ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const ROOM_ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const PRESETS_ROOT = resolve(MODULE_DIR, '..', '..', 'assets', 'room-presets');

const presetCache = new Map<string, string>();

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

/** 为用户新建的额外房间生成按户型壳定制的轻量默认热点（不塞卧室专属衣架等）。 */
export function defaultSpaceObjects(layoutPreset: RoomLayoutPreset): RoomObject[] {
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

function sanitizeSpots(raw: unknown): RoomSpotConfig[] {
  const defaults = defaultRoomSpots();
  if (!Array.isArray(raw) || raw.length === 0) return defaults;
  const out: RoomSpotConfig[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const rawId = cleanStr(r.id, 32).toLowerCase();
    const id = SPOT_ID_RE.test(rawId) ? rawId : `spot-${randomUUID().slice(0, 6)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const def = defaults.find((d) => d.id === id);
    const label = cleanStr(r.label, 24) || def?.label || '自定义角落';
    const rawPose = cleanStr(r.defaultPose, 32).toLowerCase();
    const defaultPose = isValidChibiPose(rawPose) ? rawPose : (def?.defaultPose ?? 'idle');
    const keywords = r.keywords !== undefined ? sanitizeSpotKeywords(r.keywords) : (def?.keywords ?? []);
    out.push({
      id,
      label,
      ...(def ? { builtin: true } : {}),
      isAway: def ? Boolean(def.isAway) : r.isAway === true,
      x: clamp(r.x, 4, 96, def?.x ?? 50),
      y: clamp(r.y, 8, 94, def?.y ?? 70),
      scale: clamp(r.scale, 0.45, 1.8, def?.scale ?? 1),
      defaultPose,
      keywords,
    });
    if (out.length >= 24) break;
  }
  for (const def of defaults) {
    if (!seen.has(def.id)) out.push(def);
  }
  return out;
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

function sanitizeObjects(raw: unknown): RoomObject[] {
  const defaults = defaultRoomObjects();
  if (!Array.isArray(raw) || raw.length === 0) return defaults;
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
    out.push({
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
  for (const def of defaults) {
    if (!seen.has(def.id)) out.push(def);
  }
  return out;
}

function sanitizeNotes(raw: unknown): RoomNote[] {
  if (!Array.isArray(raw)) return [];
  const out: RoomNote[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const text = cleanStr(r.text, 240);
    if (!text) continue;
    out.push({
      id: cleanStr(r.id, 64) || `note-${randomUUID().slice(0, 8)}`,
      by: r.by === 'companion' ? 'companion' : 'owner',
      text,
      at: Number(r.at) || Date.now(),
    });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, 24);
}

function sanitizeExtraSpaceSpots(raw: unknown, layoutPreset: RoomLayoutPreset): RoomSpotConfig[] {
  if (!Array.isArray(raw) || raw.length === 0) return defaultSpaceSpots(layoutPreset);
  const out: RoomSpotConfig[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const rawId = cleanStr(r.id, 32).toLowerCase();
    const id = SPOT_ID_RE.test(rawId) ? rawId : `spot-${randomUUID().slice(0, 6)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const label = cleanStr(r.label, 24) || '房间角落';
    const rawPose = cleanStr(r.defaultPose, 32).toLowerCase();
    const defaultPose = isValidChibiPose(rawPose) ? rawPose : 'idle';
    const keywords = sanitizeSpotKeywords(r.keywords);
    out.push({
      id,
      label,
      isAway: false,
      x: clamp(r.x, 4, 96, 50),
      y: clamp(r.y, 8, 94, 72),
      scale: clamp(r.scale, 0.45, 1.8, 1),
      defaultPose,
      keywords,
    });
    if (out.length >= 24) break;
  }
  return out.length > 0 ? out : defaultSpaceSpots(layoutPreset);
}

function sanitizeExtraSpaceObjects(raw: unknown, layoutPreset: RoomLayoutPreset): RoomObject[] {
  const defaults = defaultSpaceObjects(layoutPreset);
  if (!Array.isArray(raw)) return defaults;
  const out: RoomObject[] = [];
  const seen = new Set<string>();
  const allBuiltinDefs = defaultRoomObjects();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const id = cleanStr(r.id, 64) || `obj-${randomUUID().slice(0, 8)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const def = allBuiltinDefs.find((d) => d.id === id);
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
    out.push({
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
    out.push({
      id,
      name,
      layoutPreset,
      keywords: sanitizeSpotKeywords(r.keywords),
      theme: VALID_THEMES.has(r.theme as RoomTheme) ? (r.theme as RoomTheme) : 'cream',
      lampMode: VALID_LAMPS.has(r.lampMode as RoomLampMode) ? (r.lampMode as RoomLampMode) : 'auto',
      background: {
        mode: bg.mode === 'custom' ? 'custom' : 'svg',
        ...(cleanStr(bg.dayAsset, 120) ? { dayAsset: cleanStr(bg.dayAsset, 120) } : {}),
        ...(cleanStr(bg.nightAsset, 120) ? { nightAsset: cleanStr(bg.nightAsset, 120) } : {}),
      },
      ...(frameGalleryId ? { frameGalleryId } : {}),
      frameMode: resolveFrameMode(r.frameMode, frameGalleryId),
      objects: sanitizeExtraSpaceObjects(r.objects, layoutPreset),
      spots: sanitizeExtraSpaceSpots(r.spots, layoutPreset),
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
    keywords: Array.isArray(state.mainKeywords) ? state.mainKeywords : ['卧室', '主卧', '房间'],
    theme: state.theme,
    lampMode: state.lampMode,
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
      mainKeywords: updated.keywords,
      theme: updated.theme,
      lampMode: updated.lampMode,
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

  const spots = sanitizeSpots(r.spots);
  const extraRooms = sanitizeExtraRooms(r.extraRooms);
  const rawFrameId = cleanStr(r.frameGalleryId, 80) || undefined;
  const mainLayoutPreset: RoomLayoutPreset = VALID_LAYOUTS.has(r.mainLayoutPreset as RoomLayoutPreset)
    ? (r.mainLayoutPreset as RoomLayoutPreset)
    : 'bedroom';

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
    mainKeywords: r.mainKeywords !== undefined ? sanitizeSpotKeywords(r.mainKeywords) : ['卧室', '主卧', '房间'],
    notes: sanitizeNotes(r.notes),
    ...(typeof r.lastOwnerNotesReadAt === 'number' && Number.isFinite(r.lastOwnerNotesReadAt) && r.lastOwnerNotesReadAt >= 0
      ? { lastOwnerNotesReadAt: r.lastOwnerNotesReadAt }
      : {}),
    objects: sanitizeObjects(r.objects),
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
    theme?: RoomTheme;
    keywords?: string[] | string;
    background?: RoomSpace['background'];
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
    keywords: sanitizeSpotKeywords(input.keywords),
    theme,
    lampMode: 'auto',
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

/** 更新指定房间（主房或自建房）的属性、点位、摆件、相框或底图。 */
export function updateRoomSpace(
  dataDir: string,
  roomId: string,
  patch: Partial<Omit<RoomSpace, 'id' | 'builtin'>>,
  syncKeepsakes = true,
): { state: RoomState; room: RoomSpace } {
  const next = updateRoomState(dataDir, (prev) =>
    applySpacePatch(prev, roomId || MAIN_ROOM_ID, (cur) => ({
      ...cur,
      ...(patch.name !== undefined ? { name: cleanStr(patch.name, 24) || cur.name } : {}),
      ...(patch.layoutPreset !== undefined ? { layoutPreset: patch.layoutPreset } : {}),
      ...(patch.keywords !== undefined ? { keywords: sanitizeSpotKeywords(patch.keywords) } : {}),
      ...(patch.theme !== undefined ? { theme: patch.theme } : {}),
      ...(patch.lampMode !== undefined ? { lampMode: patch.lampMode } : {}),
      ...(patch.background !== undefined ? { background: patch.background } : {}),
      ...(patch.frameGalleryId !== undefined ? { frameGalleryId: patch.frameGalleryId || undefined } : {}),
      ...(patch.frameMode !== undefined ? { frameMode: patch.frameMode } : {}),
      ...(patch.objects !== undefined ? { objects: patch.objects } : {}),
      ...(patch.spots !== undefined ? { spots: patch.spots } : {}),
    })),
    syncKeepsakes,
  );
  return { state: next, room: getRoomSpace(next, roomId || MAIN_ROOM_ID) };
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

export function addRoomNote(
  dataDir: string,
  input: { by: 'owner' | 'companion'; text: string },
): { state: RoomState; note: RoomNote } {
  const text = cleanStr(input.text, 240);
  if (!text) throw new Error('小纸条内容不能为空');
  const note: RoomNote = {
    id: `note-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`,
    by: input.by,
    text,
    at: Date.now(),
  };
  const state = updateRoomState(dataDir, (prev) => ({
    ...prev,
    notes: [note, ...prev.notes].slice(0, 24),
  }));
  return { state, note };
}

export function countUnreadCompanionNotes(state: RoomState): number {
  const readAt = state.lastOwnerNotesReadAt ?? 0;
  return state.notes.filter((note) => note.by === 'companion' && note.at > readAt).length;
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
