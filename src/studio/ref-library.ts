/**
 * 生图工坊 · 自定义参考图库磁盘存储（独立于衣柜，位于 <dataDir>/studio/refs/）。
 * 支持主人手动上传、伴侣从聊天附件/工作区/相册收录，以及按配置字段裁剪返回给伴侣查询。
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { ensureDir, writeJsonAtomic } from '../store.ts';
import { sniffStudioImage, studioRootDir } from './library.ts';
import { cleanPromptText } from './prompt-text.ts';
import {
  STUDIO_REF_PURPOSE_LABELS,
  STUDIO_REF_PURPOSES,
  type StudioRefItem,
  type StudioRefPurpose,
} from './imggen-types.ts';

const REFS_DIR = 'refs';
const REFS_INDEX_FILE = 'index.json';
const MAX_CUSTOM_REFS = 200;

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function cleanTags(v: unknown): string[] {
  const arr = Array.isArray(v)
    ? v
    : typeof v === 'string'
      ? v.split(/[,，、;；\s]+/)
      : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of arr) {
    const t = cleanStr(raw, 24);
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= 12) break;
  }
  return out;
}

export function normalizeRefPurpose(raw: unknown): StudioRefPurpose {
  const s = cleanStr(raw, 24).toLowerCase();
  if ((STUDIO_REF_PURPOSES as readonly string[]).includes(s)) {
    return s as StudioRefPurpose;
  }
  if (/姿势|动作|体态|站姿|坐姿|pose|action|posture/.test(s)) return 'pose';
  if (/服装|衣服|穿搭|衣着|服饰|裙|outfit|cloth|costume|dress/.test(s)) return 'outfit';
  if (/构图|视角|镜头|景别|机位|分镜|composition|camera|angle|framing/.test(s)) return 'composition';
  if (/画风|风格|光影|色调|渲染|上色|style|lighting|color/.test(s)) return 'style';
  if (/场景|背景|环境|房间|地点|scene|background|setting/.test(s)) return 'scene';
  return 'general';
}

function assertInside(root: string, target: string): string {
  const base = resolve(root);
  const full = resolve(target);
  if (full !== base && !full.startsWith(base + sep)) {
    throw new Error('非法参考图路径，已拦截越界访问');
  }
  return full;
}

export function studioRefsDir(dataDir: string): string {
  return join(studioRootDir(dataDir), REFS_DIR);
}

export function studioRefsIndexPath(dataDir: string): string {
  return join(studioRefsDir(dataDir), REFS_INDEX_FILE);
}

function normalizeRefItem(raw: unknown): StudioRefItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = cleanStr(o.id, 64).replace(/[^\w-]/g, '');
  const title = cleanStr(o.title, 60);
  const filename = cleanStr(o.filename, 120);
  if (!id || !title || !filename) return null;
  const ext = cleanStr(o.ext, 12).toLowerCase() || 'png';
  const source = o.source === 'companion' || o.source === 'gallery' ? o.source : 'owner';
  const width = typeof o.width === 'number' && Number.isFinite(o.width) && o.width > 0 ? Math.round(o.width) : undefined;
  const height = typeof o.height === 'number' && Number.isFinite(o.height) && o.height > 0 ? Math.round(o.height) : undefined;
  return {
    id,
    title,
    purpose: normalizeRefPurpose(o.purpose),
    desc: cleanPromptText(o.desc),
    tags: cleanTags(o.tags),
    filename,
    ext,
    bytes: Math.max(0, Math.round(Number(o.bytes) || 0)),
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
    createdAt: Number(o.createdAt) || 0,
    updatedAt: Number(o.updatedAt) || Number(o.createdAt) || 0,
    source,
  };
}

/** 读取自定义参考图库列表（按更新时间倒序）。 */
export function readCustomRefs(dataDir: string): StudioRefItem[] {
  const file = studioRefsIndexPath(dataDir);
  if (!existsSync(file)) return [];
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeRefItem)
      .filter((x): x is StudioRefItem => x !== null)
      .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
  } catch {
    return [];
  }
}

function writeCustomRefs(dataDir: string, items: StudioRefItem[]): void {
  ensureDir(studioRefsDir(dataDir));
  writeJsonAtomic(studioRefsIndexPath(dataDir), items.slice(0, MAX_CUSTOM_REFS));
}

/** 按 ID、精确标题、文件名或模糊标题查找自定义参考图。 */
export function findCustomRef(dataDir: string, query: string): StudioRefItem | null {
  const q = cleanStr(query, 120);
  if (!q) return null;
  const items = readCustomRefs(dataDir);
  const lower = q.toLowerCase();
  return (
    items.find((x) => x.id.toLowerCase() === lower)
    ?? items.find((x) => x.title.toLowerCase() === lower)
    ?? items.find((x) => x.filename.toLowerCase() === lower)
    ?? items.find((x) => x.title.toLowerCase().includes(lower))
    ?? null
  );
}

/** 解析自定义参考图在磁盘上的绝对路径。 */
export function resolveCustomRefImagePath(dataDir: string, item: StudioRefItem): string | null {
  try {
    const abs = assertInside(studioRefsDir(dataDir), join(studioRefsDir(dataDir), item.filename));
    return existsSync(abs) ? abs : null;
  } catch {
    return null;
  }
}

/** 读取自定义参考图为 dataUrl（供前端预览展示）。 */
export function readCustomRefDataUrl(
  dataDir: string,
  idOrTitle: string,
): { ok: true; dataUrl: string; mime: string } | { ok: false; error: string } {
  const item = findCustomRef(dataDir, idOrTitle);
  if (!item) return { ok: false, error: '未找到对应的自定义参考图' };
  const abs = resolveCustomRefImagePath(dataDir, item);
  if (!abs) return { ok: false, error: '参考图文件已不在磁盘上' };
  const bytes = readFileSync(abs);
  const mime = item.ext === 'jpg' || item.ext === 'jpeg' ? 'image/jpeg' : `image/${item.ext || 'png'}`;
  return { ok: true, dataUrl: `data:${mime};base64,${bytes.toString('base64')}`, mime };
}

/** 新增一条自定义参考图并落盘。 */
export function addCustomRef(
  dataDir: string,
  input: {
    title: string;
    purpose?: unknown;
    desc?: string;
    tags?: string[] | string;
    bytes: Buffer;
    source?: 'owner' | 'companion' | 'gallery';
  },
): StudioRefItem {
  const title = cleanStr(input.title, 60);
  if (!title) {
    throw new Error('自定义参考图标题不能为空');
  }
  const sniff = sniffStudioImage(input.bytes);
  if (!sniff) {
    throw new Error('参考图文件格式不支持（仅支持 PNG / JPG / WebP / GIF）');
  }
  const items = readCustomRefs(dataDir);
  if (items.length >= MAX_CUSTOM_REFS) {
    throw new Error(`自定义参考图已达上限（${MAX_CUSTOM_REFS} 张），请先清理不需要的参考图`);
  }
  const id = `ref-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
  const ext = sniff.ext === 'jpeg' ? 'jpg' : sniff.ext;
  const filename = `${id}.${ext}`;
  const dir = studioRefsDir(dataDir);
  mkdirSync(dir, { recursive: true });
  const abs = assertInside(dir, join(dir, filename));
  writeFileSync(abs, input.bytes);

  const now = Date.now();
  const item: StudioRefItem = {
    id,
    title,
    purpose: normalizeRefPurpose(input.purpose),
    desc: cleanPromptText(input.desc),
    tags: cleanTags(input.tags),
    filename,
    ext,
    bytes: input.bytes.length,
    ...(sniff.width ? { width: sniff.width } : {}),
    ...(sniff.height ? { height: sniff.height } : {}),
    createdAt: now,
    updatedAt: now,
    source: input.source ?? 'owner',
  };
  writeCustomRefs(dataDir, [item, ...items]);
  return item;
}

/** 更新自定义参考图的标题、用途、描述、标签，并支持原地替换图片文件。 */
export function updateCustomRef(
  dataDir: string,
  idOrTitle: string,
  patch: {
    title?: string;
    purpose?: unknown;
    desc?: string;
    tags?: string[] | string;
    bytes?: Buffer;
    source?: 'owner' | 'companion' | 'gallery';
  },
): StudioRefItem {
  const items = readCustomRefs(dataDir);
  const target = findCustomRef(dataDir, idOrTitle);
  if (!target) {
    throw new Error(`未找到自定义参考图「${idOrTitle}」`);
  }
  const nextTitle = patch.title !== undefined ? cleanStr(patch.title, 60) : target.title;
  if (!nextTitle) {
    throw new Error('自定义参考图标题不能为空');
  }
  let filePatch: Partial<StudioRefItem> = {};
  if (patch.bytes) {
    const sniff = sniffStudioImage(patch.bytes);
    if (!sniff) {
      throw new Error('参考图文件格式不支持（仅支持 PNG / JPG / WebP / GIF）');
    }
    const ext = sniff.ext === 'jpeg' ? 'jpg' : sniff.ext;
    const nextFilename = `${target.id}.${ext}`;
    const dir = studioRefsDir(dataDir);
    mkdirSync(dir, { recursive: true });
    const nextAbs = assertInside(dir, join(dir, nextFilename));
    const oldAbs = resolveCustomRefImagePath(dataDir, target);
    // 先落盘新图再清理旧扩展名文件，避免中途异常导致原图丢失。
    writeFileSync(nextAbs, patch.bytes);
    if (oldAbs && oldAbs !== nextAbs) {
      try {
        unlinkSync(oldAbs);
      } catch {
        // 忽略旧文件清理失败
      }
    }
    filePatch = {
      filename: nextFilename,
      ext,
      bytes: patch.bytes.length,
      width: sniff.width || undefined,
      height: sniff.height || undefined,
      ...(patch.source ? { source: patch.source } : {}),
    };
  }
  const updated: StudioRefItem = {
    ...target,
    ...filePatch,
    title: nextTitle,
    purpose: patch.purpose !== undefined ? normalizeRefPurpose(patch.purpose) : target.purpose,
    desc: patch.desc !== undefined ? cleanPromptText(patch.desc) : target.desc,
    tags: patch.tags !== undefined ? cleanTags(patch.tags) : target.tags,
    updatedAt: Date.now(),
  };
  if (patch.bytes && !filePatch.width) delete updated.width;
  if (patch.bytes && !filePatch.height) delete updated.height;
  const next = items.map((x) => (x.id === target.id ? updated : x));
  writeCustomRefs(dataDir, next);
  return updated;
}

/** 删除一条自定义参考图并清理磁盘文件。 */
export function deleteCustomRef(dataDir: string, idOrTitle: string): { removed: boolean; title?: string } {
  const items = readCustomRefs(dataDir);
  const target = findCustomRef(dataDir, idOrTitle);
  if (!target) return { removed: false };
  const abs = resolveCustomRefImagePath(dataDir, target);
  if (abs) {
    try {
      unlinkSync(abs);
    } catch {
      // 忽略磁盘清理失败
    }
  }
  writeCustomRefs(dataDir, items.filter((x) => x.id !== target.id));
  return { removed: true, title: target.title };
}

export interface CustomRefListOptions {
  purpose?: string;
  tag?: string;
  q?: string;
  limit?: number;
  includeTags?: boolean;
  includeDesc?: boolean;
}

/** 按衣柜同款可配置选项格式化自定义参考图清单给伴侣查看。 */
export function formatCustomRefList(items: StudioRefItem[], options: CustomRefListOptions): string {
  const purposeFilter = options.purpose?.trim() ? normalizeRefPurpose(options.purpose) : '';
  const tagFilter = cleanStr(options.tag, 32).toLowerCase();
  const qFilter = cleanStr(options.q, 60).toLowerCase();
  const limit = Math.max(1, Math.min(50, Math.round(options.limit ?? 20) || 20));
  const includeTags = options.includeTags !== false;
  const includeDesc = options.includeDesc === true;

  const filtered = items.filter((it) => {
    if (purposeFilter && it.purpose !== purposeFilter) return false;
    if (tagFilter && !it.tags.some((t) => t.toLowerCase().includes(tagFilter))) return false;
    if (qFilter) {
      const hay = `${it.title} ${it.desc} ${it.tags.join(' ')} ${STUDIO_REF_PURPOSE_LABELS[it.purpose]}`.toLowerCase();
      if (!hay.includes(qFilter)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    return items.length === 0
      ? '自定义参考图库目前为空。可用 companion_draw(action="refs_add", title="...", file="log:...或本地路径", purpose="pose/outfit/composition/style/scene/general") 收录参考图，或在生图工坊手动上传。'
      : '没有匹配筛选条件的自定义参考图。';
  }

  const shown = filtered.slice(0, limit);
  const header = `【自定义参考图库 · ${shown.length}/${filtered.length} 张】`;
  const lines = [header];
  for (const it of shown) {
    const purposeLabel = STUDIO_REF_PURPOSE_LABELS[it.purpose];
    const parts: string[] = [`- ${it.title} [id=${it.id}]`];
    if (includeTags) {
      const tagText = it.tags.length > 0 ? ` · 标签:${it.tags.join('/')}` : '';
      parts.push(`（用途:${purposeLabel}${tagText}）`);
    }
    if (includeDesc && it.desc) {
      parts.push(`：${it.desc.slice(0, 80)}${it.desc.length > 80 ? '…' : ''}`);
    }
    lines.push(parts.join(''));
  }
  if (filtered.length > shown.length) {
    lines.push(`（其余 ${filtered.length - shown.length} 张未展开，可加 purpose / tag / q 关键词筛选）`);
  }
  lines.push('用法：画图时在 companion_draw 的 refs 参数传入参考图标题/ID（或对象 {source, purpose, note}）即可带入；查完整说明用 action="refs_get"。');
  return lines.join('\n');
}

/** 格式化单条自定义参考图详情。 */
export function formatCustomRefDetail(item: StudioRefItem): string {
  const lines = [
    `【自定义参考图详情 · ${item.title}】`,
    `- ID：${item.id}`,
    `- 默认用途：${STUDIO_REF_PURPOSE_LABELS[item.purpose]}（${item.purpose}）`,
  ];
  if (item.tags.length > 0) lines.push(`- 标签：${item.tags.join('、')}`);
  if (item.desc) lines.push(`- 参考说明：${item.desc}`);
  if (item.width && item.height) lines.push(`- 尺寸：${item.width}×${item.height}`);
  lines.push(`- 文件名：${item.filename}`);
  lines.push('提示：画图时传入 refs=["' + item.title + '"] 或 refs=[{"source":"' + item.title + '","purpose":"' + item.purpose + '","note":"..."}] 即可自动编号并写入用途说明。');
  return lines.join('\n');
}
