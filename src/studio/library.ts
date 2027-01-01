/**
 * 共享素材库存储层（<dataDir>/studio/library/）：
 * - 统一管理服饰衣柜（outfits）、人物人设（characters）、场景（scenes）、道具（props）；
 * - 兼容子文件夹（entry.json + 多图）与直接丢入的散图；
 * - 删除条目移入 .trash/ 回收站，绝不做不可逆硬删除；
 * - 所有图片读写均严格校验魔数、大小上限与目录边界。
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { basename, extname, join, resolve, sep } from 'node:path';
import { ensureDir, writeJsonAtomic } from '../store.ts';
import { cleanPromptText } from './prompt-text.ts';
import {
  STUDIO_CHIBI_POSES,
  STUDIO_LIBRARY_CATEGORIES,
  type StudioChibiPose,
  type StudioCustomChibiPose,
  type StudioLibraryCategory,
  type StudioLibraryEntry,
  type StudioLibrarySnapshot,
  type StudioLoraArchBinding,
  type StudioLoraBinding,
} from './types.ts';

const ENTRY_FILE = 'entry.json';
const TRASH_DIR = '.trash';
const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif)$/i;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const DATA_URL_RE = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i;

export function studioRootDir(dataDir: string): string {
  return join(dataDir, 'studio');
}

export function studioLibraryRoot(dataDir: string): string {
  return join(studioRootDir(dataDir), 'library');
}

export function isValidLibraryCategory(value: unknown): value is StudioLibraryCategory {
  return typeof value === 'string' && (STUDIO_LIBRARY_CATEGORIES as readonly string[]).includes(value);
}

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function cleanMultiline(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '';
}

function cleanList(v: unknown, maxItems = 20, maxLen = 32): string[] {
  const raw = Array.isArray(v)
    ? v
    : typeof v === 'string'
      ? v.split(/[,，、\n]+/)
      : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const text = cleanStr(item, maxLen);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
}

function safeSlug(raw: string): string {
  const cleaned = String(raw ?? '')
    .replace(/[\\/:*?"<>|\r\n\t]/g, ' ')
    .replace(/\.+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  if (!cleaned || cleaned === '.' || cleaned === '..' || cleaned.startsWith('.')) {
    return '';
  }
  return cleaned;
}

function normKey(s: string): string {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[\s_\-·・]/g, '');
}

/** 校验路径是否严格位于指定根目录之下，防止路径穿越。 */
function assertInside(root: string, target: string): string {
  const base = resolve(root);
  const full = resolve(target);
  if (full !== base && !full.startsWith(base + sep)) {
    throw new Error('非法文件路径，已拦截越界访问');
  }
  return full;
}

/** 通过文件头魔数判断合法图片格式。 */
export function sniffStudioImage(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (buf.subarray(0, 4).toString('ascii') === 'GIF8') {
    return { ext: 'gif', mime: 'image/gif' };
  }
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function cleanOutfitByContext(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  if (typeof raw === 'string') {
    for (const part of raw.split(/[,，;\n]+/)) {
      const idx = part.search(/[=:：]/);
      if (idx <= 0) continue;
      const k = cleanStr(part.slice(0, idx), 24);
      const v = cleanStr(part.slice(idx + 1), 48);
      if (k && v) out[k] = v;
    }
    return out;
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [kRaw, vRaw] of Object.entries(raw as Record<string, unknown>)) {
      const k = cleanStr(kRaw, 24);
      const v = cleanStr(vRaw, 48);
      if (k && v) out[k] = v;
    }
  }
  return out;
}

function cleanSingleLora(val: unknown): StudioLoraBinding | null {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return null;
  const obj = val as Record<string, unknown>;
  const file = cleanStr(obj.file, 160);
  const trigger = cleanPromptText(obj.trigger);
  // 允许留空文件名、仅保存纯触发词（用于复用角色 LoRA 的特定服装/造型激活词）
  if (!file && !trigger) return null;
  const binding: StudioLoraBinding = { file };
  if (file && typeof obj.strength === 'number' && Number.isFinite(obj.strength)) {
    binding.strength = Math.max(-2, Math.min(3, Math.round(obj.strength * 100) / 100));
  }
  if (trigger) binding.trigger = trigger;
  return binding;
}

function cleanLoras(raw: unknown): Record<string, StudioLoraArchBinding> {
  const out: Record<string, StudioLoraArchBinding> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [archRaw, val] of Object.entries(raw as Record<string, unknown>)) {
    const arch = cleanStr(archRaw, 32).replace(/[^\w-]/g, '').toLowerCase();
    if (!arch || !val) continue;
    const rawItems = Array.isArray(val) ? val : [val];
    const items: StudioLoraBinding[] = [];
    const seenFiles = new Map<string, number>();
    const seenTriggers = new Set<string>();
    for (const rawItem of rawItems) {
      const cleaned = cleanSingleLora(rawItem);
      if (!cleaned) continue;
      if (cleaned.file) {
        const key = cleaned.file.toLowerCase();
        const prevIdx = seenFiles.get(key);
        if (prevIdx !== undefined) {
          items[prevIdx] = cleaned;
        } else {
          seenFiles.set(key, items.length);
          items.push(cleaned);
        }
      } else if (cleaned.trigger) {
        const trigKey = cleaned.trigger.toLowerCase();
        if (seenTriggers.has(trigKey)) continue;
        seenTriggers.add(trigKey);
        items.push(cleaned);
      }
      if (items.length >= 16) break;
    }
    if (items.length === 1) {
      out[arch] = items[0];
    } else if (items.length > 1) {
      out[arch] = items;
    }
  }
  return out;
}

function cleanMemberCharacters(raw: unknown, selfId?: string, selfName?: string): string[] {
  const list = cleanList(raw, 12, 48);
  const selfKeys = new Set([selfId, selfName].map((s) => normKey(s ?? '')).filter(Boolean));
  if (selfKeys.size === 0) return list;
  return list.filter((item) => !selfKeys.has(normKey(item)));
}

function listImagesInDir(dir: string): string[] {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .filter((n) => IMAGE_EXT_RE.test(n) && !n.startsWith('.'))
    .filter((n) => {
      try {
        return statSync(join(dir, n)).isFile();
      } catch {
        return false;
      }
    })
    .sort((a, b) => a.localeCompare(b, 'zh-CN'));
}

function chibiSpriteDir(entryDir: string, outfitId?: string): string {
  const base = join(entryDir, 'chibi');
  if (!outfitId) return base;
  const safeOutfitId = safeSlug(outfitId);
  if (!safeOutfitId || safeOutfitId !== outfitId) throw new Error('无效的穿搭 ID');
  const outfits = join(base, 'outfits');
  const dir = assertInside(outfits, join(outfits, safeOutfitId));
  for (const path of [base, outfits, dir]) {
    if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('不支持穿搭贴纸目录链接');
  }
  return dir;
}

function listChibiSpritesInDir(chibiDir: string): Record<string, string> {
  if (!existsSync(chibiDir)) return {};
  const out: Record<string, string> = {};
  let names: string[] = [];
  try {
    names = readdirSync(chibiDir, { withFileTypes: true }).filter((item) => item.isFile()).map((item) => item.name);
  } catch {
    return out;
  }
  for (const name of names) {
    if (!IMAGE_EXT_RE.test(name) || name.startsWith('.')) continue;
    const stem = basename(name, extname(name)).toLowerCase();
    if (!stem || stem === 'ref') continue;
    if (isValidChibiPose(stem) && !Object.hasOwn(out, stem)) {
      out[stem] = name;
    }
  }
  return out;
}

function listChibiOutfitSprites(entryDir: string): StudioLibraryEntry['chibiOutfitSprites'] {
  const base = join(entryDir, 'chibi');
  const outfits = join(base, 'outfits');
  if (!existsSync(outfits)) return;
  const sets: [string, Record<string, string>][] = [];
  try {
    if (lstatSync(base).isSymbolicLink() || lstatSync(outfits).isSymbolicLink()) return;
    for (const item of readdirSync(outfits, { withFileTypes: true })) {
      if (!item.isDirectory() || safeSlug(item.name) !== item.name) continue;
      const sprites = listChibiSpritesInDir(join(outfits, item.name));
      if (Object.keys(sprites).length) sets.push([item.name, sprites]);
    }
  } catch {
    return;
  }
  return sets.length ? Object.fromEntries(sets) : undefined;
}

function cleanChibiOutfitBindings(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  const bindings: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    const pose = key.trim().toLowerCase();
    const outfit = cleanStr(value, 60);
    if (isValidChibiPose(pose) && outfit) bindings[pose] = outfit;
  }
  return Object.keys(bindings).length ? bindings : undefined;
}

function cleanCustomChibiPoses(raw: unknown): StudioCustomChibiPose[] {
  if (!Array.isArray(raw)) return [];
  const out: StudioCustomChibiPose[] = [];
  const seen = new Set<string>(STUDIO_CHIBI_POSES as readonly string[]);
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const id = cleanStr(o.id, 32).toLowerCase();
    const label = cleanStr(o.label, 24);
    if (!id || !label || !isValidChibiPose(id) || seen.has(id)) continue;
    seen.add(id);
    const promptHint = cleanStr(o.promptHint, 160);
    const keywords = cleanList(o.keywords, 16, 20);
    out.push({
      id,
      label,
      ...(promptHint ? { promptHint } : {}),
      ...(keywords.length > 0 ? { keywords } : {}),
    });
    if (out.length >= 24) break;
  }
  return out;
}

function findChibiRefInDir(entryDir: string): string | undefined {
  const chibiDir = join(entryDir, 'chibi');
  if (!existsSync(chibiDir)) return undefined;
  try {
    const names = readdirSync(chibiDir);
    return names.find((n) => n.toLowerCase().startsWith('ref.') && IMAGE_EXT_RE.test(n));
  } catch {
    return undefined;
  }
}

function parseEntryJson(file: string, problems: string[]): Record<string, unknown> {
  if (!existsSync(file)) return {};
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      problems.push(`${file} 不是有效的 JSON 对象`);
      return {};
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    problems.push(`${file} 解析失败：${err instanceof Error ? err.message : String(err)}`);
    return {};
  }
}

/** 确保共享素材库四分类目录存在。 */
export function ensureStudioLibrary(dataDir: string): string {
  const root = studioLibraryRoot(dataDir);
  ensureDir(root);
  for (const cat of STUDIO_LIBRARY_CATEGORIES) {
    ensureDir(join(root, cat));
  }
  return root;
}

/** 扫描共享素材库全量条目。 */
export function scanStudioLibrary(dataDir: string): StudioLibrarySnapshot {
  const root = ensureStudioLibrary(dataDir);
  const problems: string[] = [];
  const byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]> = {
    outfits: [],
    characters: [],
    scenes: [],
    props: [],
  };

  for (const category of STUDIO_LIBRARY_CATEGORIES) {
    const base = join(root, category);
    let names: string[] = [];
    try {
      names = readdirSync(base);
    } catch {
      continue;
    }

    for (const itemName of names) {
      if (itemName.startsWith('.')) continue;
      const full = join(base, itemName);
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }

      if (st.isDirectory()) {
        const meta = parseEntryJson(join(full, ENTRY_FILE), problems);
        const imgs = listImagesInDir(full);
        const explicitCover = cleanStr(meta.cover, 120);
        const ordered = explicitCover && imgs.includes(explicitCover)
          ? [explicitCover, ...imgs.filter((i) => i !== explicitCover)]
          : imgs;
        const chibiSprites = category === 'characters' ? listChibiSpritesInDir(join(full, 'chibi')) : undefined;
        const chibiOutfitSprites = category === 'characters' ? listChibiOutfitSprites(full) : undefined;
        const chibiOutfitBindings = category === 'characters' ? cleanChibiOutfitBindings(meta.chibiOutfitBindings) : undefined;
        const customChibiPoses = category === 'characters' ? cleanCustomChibiPoses(meta.customChibiPoses) : [];
        const chibiRef = category === 'characters' ? findChibiRefInDir(full) : undefined;
        const entryName = cleanStr(meta.name, 48) || itemName;
        const memberCharacters = category === 'characters'
          ? cleanMemberCharacters(meta.memberCharacters, itemName, entryName)
          : [];
        byCategory[category].push({
          id: itemName,
          category,
          name: entryName,
          aliases: cleanList(meta.aliases, 16, 32),
          tags: cleanList(meta.tags, 20, 24),
          seasons: cleanList(meta.seasons, 6, 12),
          occasions: cleanList(meta.occasions, 12, 20),
          desc: cleanPromptText(meta.desc),
          persona: cleanMultiline(meta.persona, 600),
          expressions: cleanMultiline(meta.expressions, 300),
          defaultOutfit: cleanStr(meta.defaultOutfit, 48),
          outfitByContext: cleanOutfitByContext(meta.outfitByContext),
          loras: cleanLoras(meta.loras),
          ...(memberCharacters.length > 0 ? { memberCharacters } : {}),
          cover: ordered[0] ?? '',
          images: ordered,
          ...(chibiSprites && Object.keys(chibiSprites).length > 0 ? { chibiSprites } : {}),
          ...(chibiOutfitSprites ? { chibiOutfitSprites } : {}),
          ...(chibiOutfitBindings ? { chibiOutfitBindings } : {}),
          ...(customChibiPoses.length > 0 ? { customChibiPoses } : {}),
          ...(chibiRef ? { chibiRef } : {}),
          loose: false,
          updatedAt: Number(meta.updatedAt) || Math.round(st.mtimeMs),
        });
        continue;
      }

      if (st.isFile() && IMAGE_EXT_RE.test(itemName)) {
        const id = basename(itemName, extname(itemName));
        byCategory[category].push({
          id,
          category,
          name: id,
          aliases: [],
          tags: [],
          seasons: [],
          occasions: [],
          desc: '',
          persona: '',
          expressions: '',
          defaultOutfit: '',
          outfitByContext: {},
          loras: {},
          cover: itemName,
          images: [itemName],
          loose: true,
          updatedAt: Math.round(st.mtimeMs),
        });
      }
    }

    byCategory[category].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  }

  return { root, byCategory, problems };
}

/** 按 id、正名或别名查找条目（先精确匹配，撞车取名字最短基础条目；再唯一包含匹配）。 */
export function findStudioEntry(
  snapshot: StudioLibrarySnapshot,
  query: string,
  category?: StudioLibraryCategory | null,
): StudioLibraryEntry | null {
  const q = normKey(query);
  if (!q) return null;
  const pool = category
    ? snapshot.byCategory[category]
    : STUDIO_LIBRARY_CATEGORIES.flatMap((c) => snapshot.byCategory[c]);

  const exactId = pool.find((e) => normKey(e.id) === q);
  if (exactId) return exactId;

  const exactName = pool.filter((e) => normKey(e.name) === q);
  if (exactName.length > 0) {
    exactName.sort((a, b) => a.name.length - b.name.length);
    return exactName[0];
  }

  const exactAlias = pool.filter((e) => e.aliases.some((a) => normKey(a) === q));
  if (exactAlias.length > 0) {
    exactAlias.sort((a, b) => a.name.length - b.name.length);
    return exactAlias[0];
  }

  const partial = pool.filter(
    (e) => normKey(e.name).includes(q) || e.aliases.some((a) => normKey(a).includes(q)),
  );
  if (partial.length === 1) return partial[0];
  return null;
}

/** 按「人物情境穿搭 > 场景默认服饰 > 人物默认服饰」推荐一套服饰正名。 */
export function resolveRecommendedOutfit(
  snapshot: StudioLibrarySnapshot,
  opts: { character?: string; situation?: string; scene?: string },
): string {
  const charEntry = opts.character
    ? findStudioEntry(snapshot, opts.character, 'characters')
    : snapshot.byCategory.characters[0] ?? null;
  const sceneEntry = opts.scene ? findStudioEntry(snapshot, opts.scene, 'scenes') : null;
  const sit = cleanStr(opts.situation, 32);

  if (charEntry && sit) {
    for (const [k, v] of Object.entries(charEntry.outfitByContext)) {
      if (normKey(k) === normKey(sit) || normKey(sit).includes(normKey(k))) {
        return v;
      }
    }
  }
  if (sceneEntry?.defaultOutfit) return sceneEntry.defaultOutfit;
  if (charEntry?.defaultOutfit) return charEntry.defaultOutfit;
  return '';
}

/** 将散图条目原地升级为子目录条目，便于写入 entry.json 与追加多图。 */
function ensureEntryDirectory(dataDir: string, category: StudioLibraryCategory, id: string): string {
  const root = ensureStudioLibrary(dataDir);
  const catDir = join(root, category);
  const safeId = safeSlug(id);
  if (!safeId) throw new Error('条目名称包含非法字符或为空');
  const dir = assertInside(catDir, join(catDir, safeId));

  if (existsSync(dir) && statSync(dir).isDirectory()) {
    return dir;
  }

  // 若存在同名散图，自动升级迁入新建子目录
  let looseFile = '';
  try {
    const hit = readdirSync(catDir).find(
      (n) => IMAGE_EXT_RE.test(n) && basename(n, extname(n)) === safeId,
    );
    if (hit) looseFile = hit;
  } catch {
    // 忽略扫描异常
  }

  mkdirSync(dir, { recursive: true });
  if (looseFile) {
    const src = assertInside(catDir, join(catDir, looseFile));
    const dst = assertInside(dir, join(dir, looseFile));
    try {
      renameSync(src, dst);
    } catch {
      copyFileSync(src, dst);
      try {
        unlinkSync(src);
      } catch {
        // 忽略清理异常
      }
    }
  }
  return dir;
}

export interface UpsertStudioEntryInput {
  category: StudioLibraryCategory;
  /** 已有条目 id（更新时传）；留空则以 name 作为目录 id 新建。 */
  id?: string;
  name: string;
  aliases?: string[] | string;
  tags?: string[] | string;
  seasons?: string[] | string;
  occasions?: string[] | string;
  desc?: string;
  persona?: string;
  expressions?: string;
  defaultOutfit?: string;
  outfitByContext?: Record<string, string> | string;
  chibiOutfitBindings?: Record<string, string>;
  loras?: Record<string, StudioLoraArchBinding>;
  memberCharacters?: string[] | string;
  cover?: string;
}

/** 新建或更新素材库条目（支持部分字段增量保留或表单全量保存）。 */
export function upsertStudioEntry(
  dataDir: string,
  input: UpsertStudioEntryInput,
  mode: 'merge' | 'replace' = 'replace',
): StudioLibraryEntry {
  if (!isValidLibraryCategory(input.category)) {
    throw new Error(`不支持的素材分类：${String(input.category)}`);
  }
  const name = cleanStr(input.name, 48);
  const targetId = safeSlug(input.id || name);
  if (!targetId) {
    throw new Error('条目名称不能为空或仅含特殊符号');
  }

  const dir = ensureEntryDirectory(dataDir, input.category, targetId);
  const metaPath = assertInside(dir, join(dir, ENTRY_FILE));
  const existing = existsSync(metaPath) ? parseEntryJson(metaPath, []) : {};
  const imgs = listImagesInDir(dir);

  const nextMeta: Record<string, unknown> = mode === 'merge' ? { ...existing } : {};
  nextMeta.name = name || cleanStr(existing.name, 48) || targetId;

  const setField = (key: string, value: unknown, defined: boolean) => {
    if (mode === 'replace' || defined) {
      nextMeta[key] = value;
    }
  };

  setField('aliases', cleanList(input.aliases, 16, 32), input.aliases !== undefined);
  setField('tags', cleanList(input.tags, 20, 24), input.tags !== undefined);
  setField('seasons', cleanList(input.seasons, 6, 12), input.seasons !== undefined);
  setField('occasions', cleanList(input.occasions, 12, 20), input.occasions !== undefined);
  setField('desc', cleanPromptText(input.desc), input.desc !== undefined);
  setField('persona', cleanMultiline(input.persona, 600), input.persona !== undefined);
  setField('expressions', cleanMultiline(input.expressions, 300), input.expressions !== undefined);
  setField('defaultOutfit', cleanStr(input.defaultOutfit, 48), input.defaultOutfit !== undefined);
  setField('outfitByContext', cleanOutfitByContext(input.outfitByContext), input.outfitByContext !== undefined);
  setField('loras', cleanLoras(input.loras), input.loras !== undefined);

  const requestedCover = input.cover !== undefined ? cleanStr(input.cover, 120) : cleanStr(existing.cover, 120);
  if (requestedCover && imgs.includes(requestedCover)) {
    nextMeta.cover = requestedCover;
  } else if (imgs.length > 0 && !requestedCover) {
    nextMeta.cover = imgs[0];
  } else if (requestedCover && !imgs.includes(requestedCover)) {
    nextMeta.cover = imgs[0] ?? '';
  }

  // 人物卡表单全量保存（replace）时必须保留已配置的自定义 Q 版姿态定义，避免被覆盖丢失
  if (input.category === 'characters') {
    const resolvedName = String(nextMeta.name ?? targetId);
    if (mode === 'replace' || input.memberCharacters !== undefined) {
      const members = cleanMemberCharacters(input.memberCharacters, targetId, resolvedName);
      if (members.length > 0) {
        nextMeta.memberCharacters = members;
      } else {
        delete nextMeta.memberCharacters;
      }
    }
    nextMeta.chibiOutfitBindings = cleanChibiOutfitBindings(
      input.chibiOutfitBindings === undefined ? existing.chibiOutfitBindings : input.chibiOutfitBindings,
    );
    const preservedPoses = cleanCustomChibiPoses(existing.customChibiPoses);
    if (preservedPoses.length > 0) {
      nextMeta.customChibiPoses = preservedPoses;
    }
  }

  nextMeta.updatedAt = Date.now();
  writeJsonAtomic(metaPath, nextMeta);

  const snap = scanStudioLibrary(dataDir);
  const saved = snap.byCategory[input.category].find((e) => e.id === targetId);
  if (!saved) {
    throw new Error('保存素材条目后读取失败');
  }
  return saved;
}

/** 解码前端传来的 dataUrl 图片，校验格式与大小上限。 */
export function decodeImageDataUrl(dataUrl: string): { bytes: Buffer; ext: string; mime: string } {
  if (typeof dataUrl !== 'string' || dataUrl.length > 64 + Math.ceil(MAX_IMAGE_BYTES / 3) * 4) {
    throw new Error('图片体积超过 10MB 上限或格式无效');
  }
  const match = DATA_URL_RE.exec(dataUrl.trim());
  if (!match) {
    throw new Error('仅支持 PNG / JPG / WebP / GIF 格式图片');
  }
  const b64 = match[2].replace(/\s+/g, '');
  const bytes = Buffer.from(b64, 'base64');
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) {
    throw new Error('图片内容为空或超过 10MB 上限');
  }
  const sniffed = sniffStudioImage(bytes);
  if (!sniffed) {
    throw new Error('图片文件头校验未通过，请确认是有效图片文件');
  }
  return { bytes, ext: sniffed.ext, mime: sniffed.mime };
}

/** 给指定素材条目新增一张参考图（支持 dataUrl 上传或本地文件路径导入）。 */
export function addStudioEntryImage(
  dataDir: string,
  category: StudioLibraryCategory,
  id: string,
  input: { dataUrl?: string; filePath?: string; filename?: string; setAsCover?: boolean },
): { entry: StudioLibraryEntry; filename: string } {
  if (!isValidLibraryCategory(category)) {
    throw new Error(`不支持的素材分类：${String(category)}`);
  }
  const safeId = safeSlug(id);
  if (!safeId) throw new Error('条目 ID 不能为空');
  const dir = ensureEntryDirectory(dataDir, category, safeId);

  let bytes: Buffer;
  let ext: string;
  if (input.dataUrl) {
    const decoded = decodeImageDataUrl(input.dataUrl);
    bytes = decoded.bytes;
    ext = decoded.ext;
  } else if (input.filePath) {
    const srcPath = String(input.filePath).trim();
    if (!srcPath || !existsSync(srcPath) || !statSync(srcPath).isFile()) {
      throw new Error('指定的本地图片文件不存在');
    }
    const st = statSync(srcPath);
    if (st.size <= 0 || st.size > MAX_IMAGE_BYTES) {
      throw new Error('本地图片文件为空或超过 10MB 上限');
    }
    bytes = readFileSync(srcPath);
    const sniffed = sniffStudioImage(bytes);
    if (!sniffed) {
      throw new Error('指定文件不是受支持的 PNG / JPG / WebP / GIF 图片');
    }
    ext = sniffed.ext;
  } else {
    throw new Error('需要提供图片内容（dataUrl）或本地路径（filePath）');
  }

  const rawStem = safeSlug(basename(input.filename || 'ref', extname(input.filename || 'ref'))) || 'ref';
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 6);
  let filename = `${rawStem}.${ext}`;
  if (existsSync(join(dir, filename))) {
    filename = `${rawStem}-${hash}.${ext}`;
  }
  const dest = assertInside(dir, join(dir, filename));
  writeFileSync(dest, bytes);

  const metaPath = assertInside(dir, join(dir, ENTRY_FILE));
  const meta = existsSync(metaPath) ? parseEntryJson(metaPath, []) : { name: safeId };
  const imgs = listImagesInDir(dir);
  if (input.setAsCover || !meta.cover || !imgs.includes(String(meta.cover))) {
    meta.cover = filename;
  }
  meta.updatedAt = Date.now();
  writeJsonAtomic(metaPath, meta);

  const snap = scanStudioLibrary(dataDir);
  const entry = snap.byCategory[category].find((e) => e.id === safeId);
  if (!entry) throw new Error('上传参考图后刷新条目失败');
  return { entry, filename };
}

/** 指定条目的封面图片。 */
export function setStudioEntryCover(
  dataDir: string,
  category: StudioLibraryCategory,
  id: string,
  filename: string,
): StudioLibraryEntry {
  const safeId = safeSlug(id);
  const safeFile = basename(String(filename ?? '').trim());
  if (!safeId || !safeFile) throw new Error('条目 ID 与封面文件名不能为空');
  const dir = ensureEntryDirectory(dataDir, category, safeId);
  const target = assertInside(dir, join(dir, safeFile));
  if (!existsSync(target) || !statSync(target).isFile()) {
    throw new Error(`参考图不存在：${safeFile}`);
  }
  const metaPath = assertInside(dir, join(dir, ENTRY_FILE));
  const meta = existsSync(metaPath) ? parseEntryJson(metaPath, []) : { name: safeId };
  meta.cover = safeFile;
  meta.updatedAt = Date.now();
  writeJsonAtomic(metaPath, meta);

  const snap = scanStudioLibrary(dataDir);
  const entry = snap.byCategory[category].find((e) => e.id === safeId);
  if (!entry) throw new Error('设置封面后刷新条目失败');
  return entry;
}

/** 删除条目下的单张参考图。 */
export function removeStudioEntryImage(
  dataDir: string,
  category: StudioLibraryCategory,
  id: string,
  filename: string,
): StudioLibraryEntry {
  const safeId = safeSlug(id);
  const safeFile = basename(String(filename ?? '').trim());
  if (!safeId || !safeFile) throw new Error('条目 ID 与文件名不能为空');
  const dir = ensureEntryDirectory(dataDir, category, safeId);
  const target = assertInside(dir, join(dir, safeFile));
  if (existsSync(target) && statSync(target).isFile()) {
    unlinkSync(target);
  }
  const metaPath = assertInside(dir, join(dir, ENTRY_FILE));
  const meta = existsSync(metaPath) ? parseEntryJson(metaPath, []) : { name: safeId };
  const remaining = listImagesInDir(dir);
  if (!meta.cover || String(meta.cover) === safeFile || !remaining.includes(String(meta.cover))) {
    meta.cover = remaining[0] ?? '';
  }
  meta.updatedAt = Date.now();
  writeJsonAtomic(metaPath, meta);

  const snap = scanStudioLibrary(dataDir);
  const entry = snap.byCategory[category].find((e) => e.id === safeId);
  if (!entry) throw new Error('删除图片后刷新条目失败');
  return entry;
}

/** 将整个素材条目安全移入回收站 .trash/。 */
export function removeStudioEntry(
  dataDir: string,
  category: StudioLibraryCategory,
  id: string,
): { removed: boolean; trashPath?: string } {
  if (!isValidLibraryCategory(category)) {
    throw new Error(`不支持的素材分类：${String(category)}`);
  }
  const root = ensureStudioLibrary(dataDir);
  const catDir = join(root, category);
  const safeId = safeSlug(id);
  if (!safeId) return { removed: false };

  const trashRoot = join(root, TRASH_DIR, category);
  ensureDir(trashRoot);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

  const dirTarget = assertInside(catDir, join(catDir, safeId));
  if (existsSync(dirTarget) && statSync(dirTarget).isDirectory()) {
    const dst = assertInside(trashRoot, join(trashRoot, `${safeId}-${stamp}`));
    renameSync(dirTarget, dst);
    return { removed: true, trashPath: dst };
  }

  // 检查散图
  const looseHit = readdirSync(catDir).find(
    (n) => IMAGE_EXT_RE.test(n) && basename(n, extname(n)) === safeId,
  );
  if (looseHit) {
    const src = assertInside(catDir, join(catDir, looseHit));
    const dst = assertInside(trashRoot, join(trashRoot, `${stamp}-${looseHit}`));
    renameSync(src, dst);
    return { removed: true, trashPath: dst };
  }

  return { removed: false };
}

/** 解析条目封面或指定参考图的绝对路径（供后端读取）。 */
export function resolveStudioImagePath(
  dataDir: string,
  category: StudioLibraryCategory,
  id: string,
  filename?: string,
): string | null {
  const snap = scanStudioLibrary(dataDir);
  const entry = snap.byCategory[category].find((e) => e.id === id);
  if (!entry || entry.images.length === 0) return null;
  const targetFile = filename ? basename(filename) : entry.cover || entry.images[0];
  if (!targetFile || !entry.images.includes(targetFile)) return null;
  const catDir = join(studioLibraryRoot(dataDir), category);
  const full = entry.loose
    ? assertInside(catDir, join(catDir, targetFile))
    : assertInside(join(catDir, entry.id), join(catDir, entry.id, targetFile));
  return existsSync(full) ? full : null;
}

/** 读取条目封面或指定参考图为 dataUrl，供 WebUI 面板直接预览。 */
export function readStudioImageDataUrl(
  dataDir: string,
  category: StudioLibraryCategory,
  id: string,
  filename?: string,
): { ok: true; dataUrl: string; filename: string; bytes: number } | { ok: false; error: string } {
  const filePath = resolveStudioImagePath(dataDir, category, id, filename);
  if (!filePath) return { ok: false, error: '该条目暂无参考图' };
  try {
    const buf = readFileSync(filePath);
    const sniffed = sniffStudioImage(buf);
    if (!sniffed) return { ok: false, error: '图片格式不受支持' };
    return {
      ok: true,
      dataUrl: `data:${sniffed.mime};base64,${buf.toString('base64')}`,
      filename: basename(filePath),
      bytes: buf.length,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

const CHIBI_POSE_SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;

export function isValidChibiPose(value: unknown): value is StudioChibiPose {
  if (typeof value !== 'string') return false;
  const s = value.trim().toLowerCase();
  if (!s || s === 'ref') return false;
  return (STUDIO_CHIBI_POSES as readonly string[]).includes(s) || CHIBI_POSE_SLUG_RE.test(s);
}

/** 根据中文或英文名称生成合规自定义姿态 ID。 */
export function makeCustomChibiPoseId(rawId: string | undefined, label: string): string {
  const explicit = cleanStr(rawId, 32).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  if (explicit && isValidChibiPose(explicit) && !(STUDIO_CHIBI_POSES as readonly string[]).includes(explicit)) {
    return explicit;
  }
  const ascii = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20);
  if (ascii && isValidChibiPose(ascii) && !(STUDIO_CHIBI_POSES as readonly string[]).includes(ascii)) {
    return ascii;
  }
  const hash = createHash('sha256').update(label).digest('hex').slice(0, 6);
  return `pose-${hash}`;
}

/** 为人物人设卡新增或更新一个自定义 Q 版姿态定义。 */
export function upsertStudioCustomChibiPose(
  dataDir: string,
  entryId: string,
  input: { id?: string; label: string; promptHint?: string; keywords?: string[] | string },
): { entry: StudioLibraryEntry; pose: StudioCustomChibiPose } {
  const safeId = safeSlug(entryId);
  if (!safeId) throw new Error('人物条目 ID 不能为空');
  const label = cleanStr(input.label, 24);
  if (!label) throw new Error('自定义姿态名称不能为空');
  const dir = ensureEntryDirectory(dataDir, 'characters', safeId);
  const metaPath = assertInside(dir, join(dir, ENTRY_FILE));
  const meta = existsSync(metaPath) ? parseEntryJson(metaPath, []) : { name: safeId };
  const list = cleanCustomChibiPoses(meta.customChibiPoses);
  const poseId = list.find((p) => p.id === input.id)?.id ?? makeCustomChibiPoseId(input.id, label);
  const promptHint = cleanStr(input.promptHint, 160);
  const keywords = cleanList(input.keywords, 16, 20);
  const pose: StudioCustomChibiPose = {
    id: poseId,
    label,
    ...(promptHint ? { promptHint } : {}),
    ...(keywords.length > 0 ? { keywords } : {}),
  };
  const idx = list.findIndex((p) => p.id === poseId);
  if (idx >= 0) list[idx] = pose;
  else list.push(pose);
  meta.customChibiPoses = list.slice(0, 24);
  meta.updatedAt = Date.now();
  writeJsonAtomic(metaPath, meta);

  const snap = scanStudioLibrary(dataDir);
  const entry = snap.byCategory.characters.find((e) => e.id === safeId);
  if (!entry) throw new Error('保存自定义 Q 版姿态后刷新人物卡失败');
  return { entry, pose };
}

/** 删除人物人设卡的自定义 Q 版姿态（同步清理对应的贴纸文件）。 */
export function removeStudioCustomChibiPose(
  dataDir: string,
  entryId: string,
  poseId: string,
): StudioLibraryEntry | null {
  const safeId = safeSlug(entryId);
  const cleanPoseId = cleanStr(poseId, 32).toLowerCase();
  if (!safeId || !isValidChibiPose(cleanPoseId) || (STUDIO_CHIBI_POSES as readonly string[]).includes(cleanPoseId)) {
    return null;
  }
  const dir = assertInside(join(studioLibraryRoot(dataDir), 'characters'), join(studioLibraryRoot(dataDir), 'characters', safeId));
  const metaPath = join(dir, ENTRY_FILE);
  if (existsSync(metaPath)) {
    const meta = parseEntryJson(metaPath, []);
    const list = cleanCustomChibiPoses(meta.customChibiPoses).filter((p) => p.id !== cleanPoseId);
    if (list.length > 0) meta.customChibiPoses = list;
    else delete meta.customChibiPoses;
    meta.updatedAt = Date.now();
    writeJsonAtomic(metaPath, meta);
  }
  for (const outfitId of Object.keys(listChibiOutfitSprites(dir) ?? {})) {
    clearChibiSpriteFiles(chibiSpriteDir(dir, outfitId), cleanPoseId);
  }
  return removeStudioChibiSprite(dataDir, safeId, cleanPoseId);
}

function clearChibiSpriteFiles(dir: string, pose: string): void {
  if (!existsSync(dir)) return;
  for (const old of readdirSync(dir)) {
    if (IMAGE_EXT_RE.test(old) && basename(old, extname(old)).toLowerCase() === pose) {
      unlinkSync(assertInside(dir, join(dir, old)));
    }
  }
}

/** 为人物人设卡保存一张透明底 Q 版贴纸（存放在 <entryDir>/chibi/<pose>.<ext>）。 */
export function saveStudioChibiSprite(
  dataDir: string,
  entryId: string,
  pose: StudioChibiPose,
  input: { dataUrl?: string; filePath?: string },
  outfitId?: string,
): { entry: StudioLibraryEntry; filename: string } {
  if (!isValidChibiPose(pose)) {
    throw new Error(`不支持的 Q 版姿态：${String(pose)}`);
  }
  const safeId = safeSlug(entryId);
  if (!safeId) throw new Error('人物条目 ID 不能为空');
  const dir = ensureEntryDirectory(dataDir, 'characters', safeId);
  const chibiDir = chibiSpriteDir(dir, outfitId);
  ensureDir(chibiDir);

  let bytes: Buffer;
  let ext: string;
  if (input.dataUrl) {
    const decoded = decodeImageDataUrl(input.dataUrl);
    bytes = decoded.bytes;
    ext = decoded.ext;
  } else if (input.filePath) {
    const srcPath = String(input.filePath).trim();
    if (!srcPath || !existsSync(srcPath) || !statSync(srcPath).isFile()) {
      throw new Error('指定的 Q 版贴纸文件不存在');
    }
    const st = statSync(srcPath);
    if (st.size <= 0 || st.size > MAX_IMAGE_BYTES) {
      throw new Error('Q 版贴纸文件为空或超过 10MB 上限');
    }
    bytes = readFileSync(srcPath);
    const sniffed = sniffStudioImage(bytes);
    if (!sniffed) throw new Error('指定文件不是受支持的图片格式');
    ext = sniffed.ext;
  } else {
    throw new Error('需要提供图片内容（dataUrl）或本地文件路径（filePath）');
  }

  const poseId = pose.trim().toLowerCase();
  try {
    clearChibiSpriteFiles(chibiDir, poseId);
  } catch (err) {
    if (outfitId) throw err;
    // 忽略旧文件清理异常
  }
  const filename = `${poseId}.${ext}`;
  writeFileSync(assertInside(chibiDir, join(chibiDir, filename)), bytes);

  const snap = scanStudioLibrary(dataDir);
  const entry = snap.byCategory.characters.find((e) => e.id === safeId);
  if (!entry) throw new Error('保存 Q 版贴纸后刷新人物卡失败');
  return { entry, filename };
}

/** 删除人物人设卡指定姿态的 Q 版贴纸。 */
export function removeStudioChibiSprite(
  dataDir: string,
  entryId: string,
  pose: StudioChibiPose,
  outfitId?: string,
): StudioLibraryEntry | null {
  if (!isValidChibiPose(pose)) return null;
  const poseId = pose.trim().toLowerCase();
  const safeId = safeSlug(entryId);
  if (!safeId) return null;
  const dir = assertInside(join(studioLibraryRoot(dataDir), 'characters'), join(studioLibraryRoot(dataDir), 'characters', safeId));
  const chibiDir = chibiSpriteDir(dir, outfitId);
  try {
    clearChibiSpriteFiles(chibiDir, poseId);
  } catch (err) {
    if (outfitId) throw err;
    // 忽略
  }
  const metaPath = join(dir, ENTRY_FILE);
  const meta = parseEntryJson(metaPath, []);
  const bindings = cleanChibiOutfitBindings(meta.chibiOutfitBindings);
  if (!outfitId && bindings && Object.hasOwn(bindings, poseId)) {
    delete bindings[poseId];
    meta.chibiOutfitBindings = Object.keys(bindings).length ? bindings : undefined;
    meta.updatedAt = Date.now();
    writeJsonAtomic(metaPath, meta);
  }
  const snap = scanStudioLibrary(dataDir);
  return snap.byCategory.characters.find((e) => e.id === safeId) ?? null;
}

export { removeStudioChibiSprite as deleteStudioChibiSprite };

/** 读取人物人设卡指定姿态的 Q 版贴纸为 dataUrl（无精确姿态时可按回退顺序读取）。 */
export function readStudioChibiDataUrl(
  dataDir: string,
  entryId: string,
  pose: StudioChibiPose,
  allowFallback = false,
  outfitId?: string,
): { ok: true; pose: StudioChibiPose; mime: string; dataUrl: string } | { ok: false; error: string } {
  const safeId = safeSlug(entryId);
  if (!safeId) return { ok: false, error: '无效人物条目 ID' };
  const snap = scanStudioLibrary(dataDir);
  const entry = snap.byCategory.characters.find((e) => e.id === safeId);
  const sprites = outfitId ? entry?.chibiOutfitSprites?.[outfitId] : entry?.chibiSprites;
  if (!sprites) return { ok: false, error: '该人物尚未配置 Q 版贴纸' };

  const order: StudioChibiPose[] = allowFallback
    ? [pose.toLowerCase(), 'idle', 'sit', 'wave', 'sleep', ...Object.keys(sprites)]
    : [pose.toLowerCase()];
  let hitPose: StudioChibiPose | null = null;
  let filename = '';
  for (const p of order) {
    const f = sprites[p];
    if (typeof f === 'string') {
      hitPose = p;
      filename = f;
      break;
    }
  }
  if (!hitPose || !filename) return { ok: false, error: '未找到对应姿态的 Q 版贴纸' };

  const dir = chibiSpriteDir(join(studioLibraryRoot(dataDir), 'characters', safeId), outfitId);
  const full = assertInside(dir, join(dir, filename));
  if (!existsSync(full)) return { ok: false, error: '贴纸文件已不在磁盘上' };
  const bytes = readFileSync(full);
  const sniffed = sniffStudioImage(bytes);
  const mime = sniffed?.mime || 'image/png';
  return {
    ok: true,
    pose: hitPose,
    mime,
    dataUrl: `data:${mime};base64,${bytes.toString('base64')}`,
  };
}

/** 为人物人设卡保存一张常驻 Q 版三视图 / 基准参考图（存放在 <entryDir>/chibi/ref.<ext>）。 */
export function saveStudioChibiRef(
  dataDir: string,
  entryId: string,
  input: { dataUrl?: string; filePath?: string },
): { entry: StudioLibraryEntry; filename: string } {
  const safeId = safeSlug(entryId);
  if (!safeId) throw new Error('人物条目 ID 不能为空');
  const dir = ensureEntryDirectory(dataDir, 'characters', safeId);
  const chibiDir = assertInside(dir, join(dir, 'chibi'));
  ensureDir(chibiDir);

  let bytes: Buffer;
  let ext: string;
  if (input.dataUrl) {
    const decoded = decodeImageDataUrl(input.dataUrl);
    bytes = decoded.bytes;
    ext = decoded.ext;
  } else if (input.filePath) {
    const srcPath = String(input.filePath).trim();
    if (!srcPath || !existsSync(srcPath) || !statSync(srcPath).isFile()) {
      throw new Error('指定的 Q 版参考图文件不存在');
    }
    const st = statSync(srcPath);
    if (st.size <= 0 || st.size > MAX_IMAGE_BYTES) {
      throw new Error('Q 版参考图文件为空或超过 10MB 上限');
    }
    bytes = readFileSync(srcPath);
    const sniffed = sniffStudioImage(bytes);
    if (!sniffed) throw new Error('指定文件不是受支持的图片格式');
    ext = sniffed.ext;
  } else {
    throw new Error('需要提供图片内容（dataUrl）或本地文件路径（filePath）');
  }

  try {
    for (const old of readdirSync(chibiDir)) {
      if (old.toLowerCase().startsWith('ref.')) {
        unlinkSync(assertInside(chibiDir, join(chibiDir, old)));
      }
    }
  } catch {
    // 忽略旧文件清理异常
  }

  const filename = `ref.${ext}`;
  writeFileSync(assertInside(chibiDir, join(chibiDir, filename)), bytes);

  const snap = scanStudioLibrary(dataDir);
  const entry = snap.byCategory.characters.find((e) => e.id === safeId);
  if (!entry) throw new Error('保存 Q 版参考图后刷新人物卡失败');
  return { entry, filename };
}

/** 删除人物人设卡常驻的 Q 版参考图。 */
export function removeStudioChibiRef(
  dataDir: string,
  entryId: string,
): StudioLibraryEntry | null {
  const safeId = safeSlug(entryId);
  if (!safeId) return null;
  const dir = assertInside(join(studioLibraryRoot(dataDir), 'characters'), join(studioLibraryRoot(dataDir), 'characters', safeId));
  const chibiDir = join(dir, 'chibi');
  if (existsSync(chibiDir)) {
    try {
      for (const old of readdirSync(chibiDir)) {
        if (old.toLowerCase().startsWith('ref.')) {
          unlinkSync(assertInside(chibiDir, join(chibiDir, old)));
        }
      }
    } catch {
      // 忽略
    }
  }
  const snap = scanStudioLibrary(dataDir);
  return snap.byCategory.characters.find((e) => e.id === safeId) ?? null;
}

/** 读取人物人设卡常驻的 Q 版参考图为 dataUrl。 */
export function readStudioChibiRefDataUrl(
  dataDir: string,
  entryId: string,
): { ok: true; filename: string; mime: string; dataUrl: string } | { ok: false; error: string } {
  const safeId = safeSlug(entryId);
  if (!safeId) return { ok: false, error: '无效人物条目 ID' };
  const snap = scanStudioLibrary(dataDir);
  const entry = snap.byCategory.characters.find((e) => e.id === safeId);
  if (!entry?.chibiRef) return { ok: false, error: '该人物尚未配置 Q 版参考图' };

  const dir = join(studioLibraryRoot(dataDir), 'characters', safeId, 'chibi');
  const full = assertInside(dir, join(dir, entry.chibiRef));
  if (!existsSync(full)) return { ok: false, error: 'Q 版参考图文件已不在磁盘上' };
  const bytes = readFileSync(full);
  const sniffed = sniffStudioImage(bytes);
  const mime = sniffed?.mime || 'image/png';
  return {
    ok: true,
    filename: entry.chibiRef,
    mime,
    dataUrl: `data:${mime};base64,${bytes.toString('base64')}`,
  };
}
