/**
 * 内置 2D 小房间存储模块：
 * 负责读写 <dataDir>/room/room-state.json、管理房间自定义图片资源（底图与去底贴纸），
 * 以及从插件包内 assets/room-presets/ 读取内置猫猫与小鲸鱼预设 Q 版透明贴纸。
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureDir, readJson, writeJsonAtomic } from '../store.ts';
import { isValidChibiPose } from '../studio/library.ts';
import type { StudioChibiPose } from '../studio/types.ts';
import type {
  RoomAction,
  RoomBadgeSource,
  RoomLampMode,
  RoomNote,
  RoomObject,
  RoomPresetCharacter,
  RoomSpot,
  RoomSpotConfig,
  RoomState,
  RoomTheme,
} from './types.ts';

const ROOM_STATE_FILE = 'room-state.json';
const MAX_ROOM_ASSET_BYTES = 10 * 1024 * 1024;
const VALID_THEMES = new Set<RoomTheme>(['cream', 'starlight', 'sea']);
const VALID_LAMPS = new Set<RoomLampMode>(['auto', 'on', 'off']);
const VALID_PRESETS = new Set<RoomPresetCharacter>(['cat', 'whale']);
const VALID_BADGES = new Set<RoomBadgeSource>(['none', 'journal', 'outfit', 'todos', 'weather', 'note']);
const SPOT_ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;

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

export function defaultRoomState(): RoomState {
  return {
    theme: 'cream',
    lampMode: 'auto',
    background: { mode: 'svg' },
    character: {
      mode: 'library',
      presetId: 'cat',
    },
    notes: [],
    objects: defaultRoomObjects(),
    spots: defaultRoomSpots(),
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
      return { type: 'invite', kind };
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

export function normalizeRoomState(raw: unknown): RoomState {
  const base = defaultRoomState();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const bg = (r.background && typeof r.background === 'object' ? r.background : {}) as Record<string, unknown>;
  const ch = (r.character && typeof r.character === 'object' ? r.character : {}) as Record<string, unknown>;

  const spots = sanitizeSpots(r.spots);
  const validSpotIds = new Set<string>(spots.map((s) => s.id));
  const rawManualSpot = cleanStr(ch.manualSpot, 32).toLowerCase();
  const rawManualPose = cleanStr(ch.manualPose, 32).toLowerCase();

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
      ...(rawManualSpot && validSpotIds.has(rawManualSpot) ? { manualSpot: rawManualSpot } : {}),
      ...(rawManualPose && isValidChibiPose(rawManualPose) ? { manualPose: rawManualPose } : {}),
      ...(cleanStr(ch.manualStatus, 80) ? { manualStatus: cleanStr(ch.manualStatus, 80) } : {}),
      ...(Number.isFinite(Number(ch.manualSetAt)) && Number(ch.manualSetAt) > 0
        ? { manualSetAt: Number(ch.manualSetAt) }
        : {}),
    },
    ...(cleanStr(r.frameGalleryId, 80) ? { frameGalleryId: cleanStr(r.frameGalleryId, 80) } : {}),
    notes: sanitizeNotes(r.notes),
    objects: sanitizeObjects(r.objects),
    spots,
    updatedAt: Number(r.updatedAt) || Date.now(),
  };
}

export function readRoomState(dataDir: string): RoomState {
  const raw = readJson<unknown>(roomStatePath(dataDir), null);
  return normalizeRoomState(raw);
}

export function writeRoomState(dataDir: string, next: RoomState): RoomState {
  const clean = normalizeRoomState({ ...next, updatedAt: Date.now() });
  ensureDir(roomRootDir(dataDir));
  writeJsonAtomic(roomStatePath(dataDir), clean);
  return clean;
}

export function updateRoomState(
  dataDir: string,
  updater: (prev: RoomState) => RoomState,
): RoomState {
  const prev = readRoomState(dataDir);
  return writeRoomState(dataDir, updater(prev));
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
