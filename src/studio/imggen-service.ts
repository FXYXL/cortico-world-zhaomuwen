/**
 * 内置生图工坊统一业务服务 + companion_draw 工具实现。
 * 完整支持双后端：
 * - 云端多协议（火山 / GPT / OpenAI 中转 / Chat 多模态 / Gemini / 百炼 / 硅基流动 / 异步任务 / 自定义模板）；
 * - 本地 ComfyUI（wai_Illustrious / Anima / Krea2 / MOSS / Qwen-Image 2.1 + 任意自定义工作流 JSON + 多图参考 + 图生图重绘 + 单卡 FIFO 队列与异步完成通知）。
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, extname, isAbsolute, join, resolve } from 'node:path';
import type { ToolOutcome } from 'cortico/core/types.ts';
import { compressImageFileToJpeg, generateCloudImages } from './cloud-provider.ts';
import {
  fetchComfyObjectInfo,
  generateComfyImages,
  probeComfyServer,
} from './comfy-provider.ts';
import {
  resolveLocalLoraMetadata,
  resolveLoraTriggersBatch,
} from './comfy-lora-meta.ts';
import type { StudioComfyQueue } from './comfy-queue.ts';
import {
  COMFY_ARCH_PRESETS,
  comfyArchLabel,
  inferLoraArchFromName,
  normalizeComfyArch,
  parseImportedComfyWorkflow,
  type ComfyApiGraph,
} from './comfy-workflow.ts';
import {
  composeCloudDrawPrompt,
  composeLocalDrawPrompt,
  isDefaultLoraWeightPresetToken,
  resolveComfyLoraWeightPreset,
  type ComposeExtraRef,
} from './compose.ts';
import {
  findGalleryRecord, hiddenGalleryPath,
  readGalleryRecords,
  readImggenSecrets,
  readImggenSettings,
  readSavedComfyWorkflow,
  resolveGalleryImagePath,
  resolveProfileApiKey,
  saveGalleryImage,
  updateGalleryNote,
  updateGalleryQqNote,
  writeImggenSettings,
} from './imggen-store.ts';
import {
  STUDIO_REF_PURPOSE_LABELS,
  type ComfyLoraItem,
  type StudioExtraRefInput,
  type StudioGalleryCategory,
  type StudioGalleryRecord,
  type StudioImggenSettings,
  type StudioProfile,
  type StudioRefPurpose,
  type StudioStylePreset,
} from './imggen-types.ts';
import {
  addStudioEntryImage,
  isValidLibraryCategory,
  scanStudioLibrary,
  sniffStudioImage,
  upsertStudioEntry,
} from './library.ts';
import type { StudioLibraryCategory, StudioLibraryEntry } from './types.ts';
import { formatPresetsSummary, readStudioPresets } from './presets.ts';
import { cleanPromptText } from './prompt-text.ts';
import { deliverImagesToQq } from './qq-sender.ts';
import {
  addCustomRef,
  deleteCustomRef,
  findCustomRef,
  formatCustomRefDetail,
  formatCustomRefList,
  normalizeRefPurpose,
  readCustomRefs,
  resolveCustomRefImagePath,
} from './ref-library.ts';
import { readWardrobeState } from './wardrobe.ts';

export interface StudioDrawBlob {
  bytes: Buffer;
  mime: string;
  name: string;
  fallbackText: string;
}

export interface StudioDrawRuntimeHooks {
  onImagesSaved?: (records: StudioGalleryRecord[], ctx: { source: 'tool' | 'panel'; prompt: string }) => void;
  queue?: StudioComfyQueue;
  /** 后台异步本地生图完成或失败后的事件回推钩子（用于推送 companion.studio.draw_done 通知角色）。 */
  onAsyncDone?: (payload: {
    ok: boolean;
    jobId: string;
    text: string;
    blobs?: StudioDrawBlob[];
    meta?: Record<string, unknown>;
  }) => void | Promise<void>;
  /** 可选：将无损高清原图以 deliver:false 仅归档落库（绝不进 LLM 上下文），返回给 pet_say 展示给主人看高清图的句柄。 */
  registerHdBlob?: (blob: StudioDrawBlob) => Promise<string | null>;
  /** 可选：按聊天附件句柄（如 log:xxxx.png）读取原始字节，供伴侣直接收录或临时引用主人发来的图片。 */
  readChatBlob?: (handle: string) => { bytes: Buffer; mime: string } | null;
  /** 可选：工作区根目录，便于解析伴侣传入的相对工作区图片路径。 */
  workspaceDir?: string;
}

export interface StudioDrawRequest {
  prompt: string;
  profileId?: string;
  characters?: string[];
  outfits?: string[];
  scene?: string;
  props?: string[];
  situation?: string;
  expression?: string;
  pose?: string;
  shot?: string;
  light?: string;
  /** 可选：画风快捷包 ID 或名称（自动匹配当前档案架构的画风 LoRA、激活词与推荐角色权重）。 */
  style?: string;
  /** 可选：本地档案常驻 LoRA 权重快捷包 ID 或名称（传 "default" 显式回退档案基础默认权重）。 */
  loraWeightPreset?: string;
  size?: string;
  aspectRatio?: string;
  count?: number;
  /** 本地 ComfyUI 可选参数：额外叠加 LoRA（画风/光影等）。 */
  extraLoras?: ComfyLoraItem[];
  /** 云端作为避免项写入画面描述，本地追加到档案负面词。 */
  negative?: string;
  seed?: number;
  steps?: number;
  cfg?: number;
  /** 是否显式发起图生图重绘（用于防呆校验，避免在不支持重绘的档案上静默降级）。 */
  isRedraw?: boolean;
  /** 本地 ComfyUI 图生图重绘：支持相册记录 ID/文件名、自定义参考图、聊天句柄 log:...、本地/工作区路径，或直接传图片 dataUrl。 */
  sourceFile?: string;
  initImageDataUrl?: string;
  denoise?: number;
  /** 统一附加参考图列表（支持图库参考图、相册、本地上传、聊天句柄、工作区路径，每张均可指定用途与备注）。 */
  extraRefs?: StudioExtraRefInput[];
  /** 兼容旧入参：从工坊历史相册额外挑选的参考图 ID/文件名列表。 */
  extraRefGalleryIds?: string[];
  /** 兼容旧入参：直接随本次请求上传的临时参考图 dataUrl 列表。 */
  extraRefDataUrls?: string[];
  /** 未显式指定 outfits 时是否自动沿用衣柜当前穿着与默认穿搭（默认 true；画贴纸/摆件/底图可设为 false）。 */
  autoWardrobe?: boolean;
  /** 相册用途分类（缺省为 'photo' 常规出图；AI 现画弹窗会按来源打标 chibi / room_object / room_bg）。 */
  galleryCategory?: StudioGalleryCategory;
  /** 是否以后台异步模式返回（本地 ComfyUI 遵循 comfyAsyncTool；云端遵循 cloudAsyncTool）。 */
  asyncMode?: boolean;
  /** 是否发送 QQ（未传时工具调用遵循 settings.qq.autoSend；面板试画默认不发除非显式传 true）。 */
  sendQq?: boolean;
  qqTarget?: string;
  caption?: string;
  source?: 'tool' | 'panel';
}

export interface StudioDrawResponse {
  ok: boolean;
  queued?: boolean;
  jobId?: string;
  message: string;
  records: StudioGalleryRecord[];
  composedPrompt: string;
  qqNote: string;
  blobs?: StudioDrawBlob[];
}

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function cleanStrArr(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => cleanStr(x, 48)).filter(Boolean);
  if (typeof v === 'string') return v.split(/[,，、]+/).map((x) => cleanStr(x, 48)).filter(Boolean);
  return [];
}

/** 解析单次附加 LoRA 参数：支持对象数组或 "file.safetensors:0.8:trigger" 简写字符串。 */
export function parseExtraLoras(raw: unknown): ComfyLoraItem[] {
  if (!raw) return [];
  const items = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[,，;\n]+/).map((x) => x.trim()).filter(Boolean)
      : [];
  const out: ComfyLoraItem[] = [];
  for (const item of items) {
    if (typeof item === 'string') {
      // 支持 file.safetensors / file.safetensors:0.75 / file.safetensors:0.75:trigger_word
      const m = item.match(/^(.+?)(?::(-?\d+(?:\.\d+)?))?(?::([^:]+))?$/);
      const file = cleanStr(m?.[1], 200);
      if (!file) continue;
      const strength = m?.[2] ? Number(m[2]) : undefined;
      const trigger = cleanPromptText(m?.[3]) || undefined;
      out.push({
        file,
        ...(strength !== undefined && Number.isFinite(strength) ? { strength } : {}),
        ...(trigger ? { trigger } : {}),
      });
    } else if (item && typeof item === 'object') {
      const o = item as Record<string, unknown>;
      const file = cleanStr(o.file ?? o.name, 200);
      if (!file) continue;
      const strength = typeof o.strength === 'number' && Number.isFinite(o.strength) ? o.strength : undefined;
      const trigger = cleanPromptText(o.trigger) || undefined;
      out.push({ file, ...(strength !== undefined ? { strength } : {}), ...(trigger ? { trigger } : {}) });
    }
    if (out.length >= 6) break;
  }
  return out;
}

/** 为未显式填写触发词的 LoRA 自动从词典或本机文件头补齐激活词与默认权重。 */
function enrichLorasWithTriggers(
  dataDir: string,
  loras: readonly ComfyLoraItem[] | undefined,
  launchCommand?: string,
): ComfyLoraItem[] {
  if (!loras?.length) return [];
  return loras.map((item) => {
    if (!item.file?.trim()) return item;
    if (item.trigger?.trim() && item.strength !== undefined) return item;
    const meta = resolveLocalLoraMetadata(dataDir, item.file, { launchCommand });
    return {
      ...item,
      ...(item.strength === undefined && meta.strength !== undefined ? { strength: meta.strength } : {}),
      ...(!item.trigger?.trim() && meta.trigger ? { trigger: meta.trigger } : {}),
    };
  });
}

function pickProfile(settings: StudioImggenSettings, profileId?: string): StudioProfile {
  const target = cleanStr(profileId, 48);
  if (target) {
    const byId = settings.profiles.find((p) => p.id === target || p.name === target);
    if (byId) return byId;
  }
  return settings.profiles.find((p) => p.id === settings.activeProfileId) ?? settings.profiles[0];
}

function parseDataUrlBytes(dataUrl: string): { bytes: Buffer; filename: string } | null {
  const m = String(dataUrl ?? '').trim().match(/^data:image\/([a-z0-9.+-]+);base64,(.+)$/i);
  if (!m) return null;
  const ext = m[1].toLowerCase().includes('jpeg') ? 'jpg' : m[1].toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  return { bytes: Buffer.from(m[2], 'base64'), filename: `upload-init.${ext}` };
}

/** 解析 PNG / JPEG 字节的原始宽高，用于重绘未指定尺寸时自动沿用底图比例。 */
function sniffImageDims(buf: Buffer): { width: number; height: number } | null {
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) {
        i += 1;
        continue;
      }
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5) };
      }
      if (len < 2) break;
      i += 2 + len;
    }
  }
  return null;
}

/** 按原图宽高比等比适配到显存友好的重绘目标尺寸（面积 > 1.1MP 时等比缩放到 ~1MP，32 步长对齐）。 */
function fitRedrawSizeFromDims(w: number, h: number): string {
  const maxArea = 1_100_000;
  const targetArea = 1_048_576;
  const align = (v: number) => Math.max(512, Math.min(1536, Math.round(v / 32) * 32));
  if (w * h <= maxArea) {
    return `${align(w)}x${align(h)}`;
  }
  const scale = Math.sqrt(targetArea / (w * h));
  return `${align(w * scale)}x${align(h * scale)}`;
}

/** 判断某档案是否支持传入参考图（云端 refMode!=none 且 maxRefs>0；本地 comfyUseRefs 或 Qwen 默认支持）。 */
function profileSupportsRefImages(profile: StudioProfile): boolean {
  if (profile.backend === 'cloud') {
    return profile.refMode !== 'none' && (profile.maxRefs ?? 6) > 0;
  }
  const arch = normalizeComfyArch(profile.comfyArch);
  const allow = profile.comfyUseRefs ?? COMFY_ARCH_PRESETS[arch].supportsRefImages;
  return Boolean(allow) && (profile.maxRefs ?? 4) > 0;
}

/** 判断某档案是否支持本地图生图重绘。 */
function profileSupportsRedraw(profile: StudioProfile): boolean {
  return profile.backend === 'comfyui' && profile.comfyAllowRedraw !== false;
}

/** 清理伴侣传入的聊天 blob 句柄（兼容 `[blob log:xxx]`、`blob log:xxx`、`log:xxx` 等写法）。 */
function extractBlobHandle(raw: string): string | null {
  const s = raw.trim();
  const bracket = s.match(/^\[blob\s+([^\s\]]+)/i);
  if (bracket?.[1]) return bracket[1].trim();
  const bare = s.match(/^blob[:\s]+([^\s\]]+)/i);
  if (bare?.[1]) return bare[1].trim();
  if (/^(?:log|media|event|blob):/i.test(s)) return s;
  return null;
}

/** 统一解析灵活图片来源：支持聊天附件句柄 log:...、自定义参考图、相册记录、或工作区/本地图片路径。 */
function resolveFlexibleImageSource(
  dataDir: string,
  rawSource: string,
  hooks?: StudioDrawRuntimeHooks,
): {
  ok: true;
  bytes: Buffer;
  ext: string;
  filename: string;
  label: string;
  absPath?: string;
  sourceKind: 'ref_library' | 'gallery' | 'temp';
  entryId: string;
  defaultPurpose?: StudioRefPurpose;
  defaultNote?: string;
} | { ok: false; error: string } {
  const raw = rawSource.trim();
  if (!raw) return { ok: false, error: '图片来源不能为空' };

  // 1. 聊天附件句柄（如 log:xxxx.png 或 [blob log:xxxx.png]）
  const blobHandle = extractBlobHandle(raw);
  if (blobHandle) {
    if (!hooks?.readChatBlob) {
      return { ok: false, error: `当前环境无法直接读取聊天附件「${blobHandle}」` };
    }
    const blob = hooks.readChatBlob(blobHandle);
    if (!blob || blob.bytes.length === 0) {
      return { ok: false, error: `未找到聊天附件「${blobHandle}」，请确认句柄拼写是否正确` };
    }
    const sniff = sniffStudioImage(blob.bytes);
    if (!sniff) {
      return { ok: false, error: `聊天附件「${blobHandle}」不是受支持的图片格式` };
    }
    const ext = sniff.ext === 'jpeg' ? 'jpg' : sniff.ext;
    return {
      ok: true,
      bytes: blob.bytes,
      ext,
      filename: `chat-${blobHandle.replace(/[^\w.-]/g, '_')}.${ext}`,
      label: `聊天图片(${blobHandle})`,
      sourceKind: 'temp',
      entryId: `blob:${blobHandle}`,
    };
  }

  // 2. 自定义参考图库（按 ID 或标题）
  const customHit = findCustomRef(dataDir, raw);
  if (customHit) {
    const abs = resolveCustomRefImagePath(dataDir, customHit);
    if (!abs) return { ok: false, error: `自定义参考图「${customHit.title}」文件已不在磁盘上` };
    return {
      ok: true,
      bytes: readFileSync(abs),
      ext: customHit.ext || 'png',
      filename: customHit.filename,
      label: customHit.title,
      absPath: abs,
      sourceKind: 'ref_library',
      entryId: customHit.id,
      defaultPurpose: customHit.purpose,
      defaultNote: customHit.desc || undefined,
    };
  }

  // 3. 历史相册记录（按 ID 或文件名）
  const galleryHit = findGalleryRecord(dataDir, raw);
  if (galleryHit) {
    const abs = resolveGalleryImagePath(dataDir, galleryHit);
    if (!abs) return { ok: false, error: `相册图片文件 ${galleryHit.filename} 已不在磁盘上` };
    return {
      ok: true,
      bytes: readFileSync(abs),
      ext: galleryHit.ext || 'png',
      filename: galleryHit.filename,
      label: galleryHit.filename,
      absPath: abs,
      sourceKind: 'gallery',
      entryId: galleryHit.id,
    };
  }

  // 4. 工作区相对路径或本地绝对文件路径
  const candidates: string[] = [];
  if (isAbsolute(raw)) {
    candidates.push(raw);
  } else {
    if (hooks?.workspaceDir) candidates.push(resolve(hooks.workspaceDir, raw));
    candidates.push(resolve(dataDir, raw));
  }
  for (const cand of candidates) {
    if (!existsSync(cand) || hiddenGalleryPath(dataDir, cand)) continue;
    try {
      const bytes = readFileSync(cand);
      const sniff = sniffStudioImage(bytes);
      if (!sniff) {
        return { ok: false, error: `文件「${raw}」不是有效的图片格式（仅支持 PNG/JPG/WebP/GIF）` };
      }
      const ext = sniff.ext === 'jpeg' ? 'jpg' : sniff.ext;
      return {
        ok: true,
        bytes,
        ext,
        filename: basename(cand) || `local.${ext}`,
        label: basename(cand) || raw,
        absPath: cand,
        sourceKind: 'temp',
        entryId: `file:${basename(cand)}`,
      };
    } catch {
      return { ok: false, error: `无法读取本地图片文件「${raw}」` };
    }
  }

  return {
    ok: false,
    error: `未找到图片「${raw}」（支持自定义参考图标题/ID、相册文件名、聊天图片句柄 log:... 或本地/工作区图片路径）`,
  };
}

/** 合并自定义参考图库自带的详细描述与单次临时补充 note：保留库内详细描述不丢失，额外 note 自动追加去重。 */
function mergeRefNote(defaultDesc: string | undefined, extraNote: string | undefined): string | undefined {
  const base = (defaultDesc ?? '').trim();
  const extra = (extraNote ?? '').trim();
  if (!base) return extra || undefined;
  if (!extra) return base;
  if (base === extra || base.includes(extra)) return base;
  if (extra.includes(base)) return extra;
  return `${base}；本次补充：${extra}`;
}

/** 统一解析所有附加参考图（兼容新 extraRefs 与旧 extraRefGalleryIds / extraRefDataUrls），按需落盘临时字节并返回清理函数。 */
function resolveUnifiedExtraRefs(
  dataDir: string,
  req: Pick<StudioDrawRequest, 'extraRefs' | 'extraRefGalleryIds' | 'extraRefDataUrls'>,
  options: { materialize: boolean; hooks?: StudioDrawRuntimeHooks },
): {
  items: ComposeExtraRef[];
  missing: string[];
  cleanup: () => void;
} {
  const inputs: StudioExtraRefInput[] = [];
  if (Array.isArray(req.extraRefs) && req.extraRefs.length > 0) {
    inputs.push(...req.extraRefs);
  }
  // 兼容未迁移旧调用方传入的 extraRefGalleryIds 与 extraRefDataUrls
  if (Array.isArray(req.extraRefGalleryIds)) {
    const existingGallery = new Set(inputs.map((x) => x.galleryId).filter(Boolean));
    for (const id of req.extraRefGalleryIds) {
      const clean = cleanStr(id, 160);
      if (!clean || existingGallery.has(clean)) continue;
      inputs.push({ galleryId: clean, purpose: 'general' });
    }
  }
  if (Array.isArray(req.extraRefDataUrls)) {
    const existingUrls = new Set(inputs.map((x) => x.dataUrl).filter(Boolean));
    for (let i = 0; i < req.extraRefDataUrls.length; i += 1) {
      const url = req.extraRefDataUrls[i];
      if (typeof url !== 'string' || !url || existingUrls.has(url)) continue;
      inputs.push({ dataUrl: url, label: `本地上传参考图 #${i + 1}`, purpose: 'general' });
    }
  }

  if (inputs.length === 0) {
    return { items: [], missing: [], cleanup: () => {} };
  }

  let tempDir: string | null = null;
  let tempCounter = 0;
  const writeTempBytes = (bytes: Buffer, ext: string): string => {
    if (!tempDir) tempDir = mkdtempSync(join(tmpdir(), 'cw-extra-ref-'));
    tempCounter += 1;
    const file = join(tempDir, `ref-${tempCounter}.${ext || 'png'}`);
    writeFileSync(file, bytes);
    return file;
  };

  const items: ComposeExtraRef[] = [];
  const missing: string[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < inputs.length && items.length < 10; i += 1) {
    const raw = inputs[i];
    if (!raw || typeof raw !== 'object') continue;
    const explicitPurpose = raw.purpose ? normalizeRefPurpose(raw.purpose) : undefined;
    const explicitNote = cleanPromptText(raw.note);
    const explicitLabel = cleanStr(raw.label, 80);

    // 1. 前端上传 dataUrl
    if (typeof raw.dataUrl === 'string' && raw.dataUrl.trim()) {
      const key = `upload:${i}:${raw.dataUrl.slice(0, 64)}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      let path = '';
      if (options.materialize) {
        const parsed = parseDataUrlBytes(raw.dataUrl);
        if (!parsed || parsed.bytes.length === 0 || parsed.bytes.length > 10 * 1024 * 1024) {
          missing.push(explicitLabel || `本地上传参考图 #${i + 1}（格式或大小无效）`);
          continue;
        }
        const ext = parsed.filename.split('.').pop() || 'png';
        path = writeTempBytes(parsed.bytes, ext);
      }
      items.push({
        path,
        sourceKind: 'upload',
        entryId: `upload-${i + 1}`,
        label: explicitLabel || `本地上传参考图 #${i + 1}`,
        purpose: explicitPurpose ?? 'general',
        ...(explicitNote ? { note: explicitNote } : {}),
      });
      continue;
    }

    // 2. 自定义参考图库条目
    if (typeof raw.refId === 'string' && raw.refId.trim()) {
      const hit = findCustomRef(dataDir, raw.refId.trim());
      if (!hit) {
        missing.push(`参考图「${raw.refId.trim()}」`);
        continue;
      }
      const abs = resolveCustomRefImagePath(dataDir, hit);
      if (!abs) {
        missing.push(`参考图「${hit.title}」（文件缺失）`);
        continue;
      }
      if (seenKeys.has(abs)) continue;
      seenKeys.add(abs);
      const mergedNote = mergeRefNote(hit.desc, explicitNote);
      items.push({
        path: abs,
        sourceKind: 'ref_library',
        entryId: hit.id,
        label: explicitLabel || hit.title,
        purpose: explicitPurpose ?? hit.purpose,
        ...(mergedNote ? { note: mergedNote } : {}),
      });
      continue;
    }

    // 3. 历史相册条目
    if (typeof raw.galleryId === 'string' && raw.galleryId.trim()) {
      const rec = findGalleryRecord(dataDir, raw.galleryId.trim());
      if (!rec) {
        missing.push(`相册图「${raw.galleryId.trim()}」`);
        continue;
      }
      const abs = resolveGalleryImagePath(dataDir, rec);
      if (!abs) {
        missing.push(`相册图「${rec.filename}」（文件缺失）`);
        continue;
      }
      if (seenKeys.has(abs)) continue;
      seenKeys.add(abs);
      items.push({
        path: abs,
        sourceKind: 'gallery',
        entryId: rec.id,
        label: explicitLabel || rec.filename,
        purpose: explicitPurpose ?? 'general',
        ...(explicitNote ? { note: explicitNote } : {}),
      });
      continue;
    }

    // 4. 伴侣工具通用 source（支持自定义参考图、聊天句柄 log:...、相册文件名、本地/工作区路径）
    if (typeof raw.source === 'string' && raw.source.trim()) {
      const resolved = resolveFlexibleImageSource(dataDir, raw.source.trim(), options.hooks);
      if (!resolved.ok) {
        missing.push(resolved.error);
        continue;
      }
      const dedupeKey = resolved.absPath || resolved.entryId;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      let path = resolved.absPath || '';
      if (!path && options.materialize) {
        path = writeTempBytes(resolved.bytes, resolved.ext);
      }
      const mergedNote = mergeRefNote(resolved.defaultNote, explicitNote);
      items.push({
        path,
        sourceKind: resolved.sourceKind,
        entryId: resolved.entryId,
        label: explicitLabel || resolved.label,
        purpose: explicitPurpose ?? resolved.defaultPurpose ?? 'general',
        ...(mergedNote ? { note: mergedNote } : {}),
      });
    }
  }

  return {
    items,
    missing,
    cleanup: () => {
      if (!tempDir) return;
      try {
        rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // 忽略临时目录清理异常
      }
    },
  };
}

/** 解析伴侣工具传入的 refs 参数（支持字符串数组、对象数组或混合数组）。 */
export function parseToolExtraRefs(raw: unknown): StudioExtraRefInput[] {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : [raw];
  const out: StudioExtraRefInput[] = [];
  for (const item of arr) {
    if (typeof item === 'string') {
      const s = item.trim();
      if (s) out.push({ source: s });
      continue;
    }
    if (item && typeof item === 'object') {
      const o = item as Record<string, unknown>;
      const source = cleanStr(o.source ?? o.ref ?? o.file ?? o.id ?? o.title, 260);
      if (!source) continue;
      const purpose = o.purpose ? normalizeRefPurpose(o.purpose) : undefined;
      const note = cleanPromptText(o.note ?? o.desc) || undefined;
      const label = cleanStr(o.label ?? o.title, 80) || undefined;
      out.push({ source, ...(purpose ? { purpose } : {}), ...(note ? { note } : {}), ...(label ? { label } : {}) });
    }
    if (out.length >= 8) break;
  }
  return out;
}

/** 本地直写模式下给模型的服装写词短引导（不硬拼中文衣柜描述时按需查 get，非衣柜服装自由发挥）。 */
const DIRECT_OUTFIT_GUIDE = '想画衣柜里的某套衣服可先调 companion_wardrobe(action="get", name="...") 查阅外观详情再写进 prompt；非衣柜服装直接自由描写即可。';

/** 提取本地档案实际生效的提示词组装模式。 */
function resolveLocalPromptMode(profile: StudioProfile): 'direct' | 'append_desc' {
  if (profile.comfyPromptMode === 'direct' || profile.comfyPromptMode === 'append_desc') {
    return profile.comfyPromptMode;
  }
  return COMFY_ARCH_PRESETS[normalizeComfyArch(profile.comfyArch)].defaultPromptMode;
}

/** 提取本地档案给模型看的精简写词风格指引。 */
function resolveLocalPromptGuide(profile: StudioProfile): string {
  const custom = cleanPromptText(profile.comfyPromptGuide);
  if (custom) return custom;
  return COMFY_ARCH_PRESETS[normalizeComfyArch(profile.comfyArch)].defaultPromptGuide;
}

/** 按 ID 或名称查找已配置的画风快捷包，并自动从本地元数据词典补齐其绑定 LoRA 的激活词与推荐权重。 */
function resolveStylePreset(
  dataDir: string,
  settings: StudioImggenSettings,
  query: string | undefined,
  enrichLocal: boolean,
): StudioStylePreset | null {
  const q = cleanStr(query, 48).toLowerCase();
  if (!q) return null;
  const list = settings.stylePresets ?? [];
  const hit = list.find((s) => s.id.toLowerCase() === q || s.name.toLowerCase() === q)
    ?? list.find((s) => s.name.toLowerCase().includes(q));
  if (!hit) return null;
  if (!enrichLocal) return hit;
  const enrichedLoras: Record<string, ComfyLoraItem> = {};
  for (const [arch, item] of Object.entries(hit.loras ?? {})) {
    if (!item?.file) {
      enrichedLoras[arch] = item;
      continue;
    }
    const [enriched] = enrichLorasWithTriggers(dataDir, [item], settings.comfyLaunchCommand);
    enrichedLoras[arch] = enriched ?? item;
  }
  return { ...hit, loras: enrichedLoras };
}

/** 构造给环境背景的极简生图状态一句（不塞关键词表与参考库全量清单，省上下文）。 */
export function buildImggenEnvLine(dataDir: string): string {
  const settings = readImggenSettings(dataDir);
  const active = pickProfile(settings);
  const qqText = settings.qq.mode === 'off' ? '仅存相册' : settings.qq.mode === 'mirror' ? '可同步QQ图库' : '可直发QQ';
  const styleNames = (settings.stylePresets ?? []).map((s) => s.name).filter(Boolean);
  const styleTip = styleNames.length > 0
    ? ` 可用画风包：${styleNames.slice(0, 6).join('、')}${styleNames.length > 6 ? '等' : ''}。`
    : '';
  const customRefCount = readCustomRefs(dataDir).length;
  const refLibTip = customRefCount > 0 ? ` 参考图库 ${customRefCount} 张。` : '';
  if (active.backend === 'comfyui') {
    const guide = resolveLocalPromptGuide(active);
    const outfitTip = resolveLocalPromptMode(active) === 'direct'
      ? ' 画衣柜服装可先查 companion_wardrobe(action="get")，非衣柜服装直接自由描写。'
      : '';
    const weightPresets = active.comfyLoraWeightPresets ?? [];
    const weightTip = weightPresets.length > 0
      ? ` 常驻权重包：${weightPresets.slice(0, 6).map((w) => (w.id === active.comfyActiveLoraWeightPresetId ? `${w.name}(当前)` : w.name)).join('/')}${weightPresets.length > 6 ? '等' : ''}。`
      : '';
    return `生图工坊：「${active.name}」（本地·${comfyArchLabel(active.comfyArch)}，${qqText}）。写词：${guide} 激活词由系统按衣柜自动拼接。${outfitTip}${weightTip}${styleTip}${refLibTip}`;
  }
  return `生图工坊：「${active.name}」（云端·${active.model || '未填模型'}，${active.size || '1024x1024'}，${qqText}）。${styleTip}${refLibTip}`.replace(/\s+/g, ' ').trim();
}

/** 免费预览拼词（供试画工坊使用，云端与本地自动分流）。 */
export function previewStudioDrawPrompt(
  dataDir: string,
  req: Omit<StudioDrawRequest, 'sendQq' | 'qqTarget' | 'caption' | 'source' | 'asyncMode'>,
) {
  const settings = readImggenSettings(dataDir);
  const profile = pickProfile(settings, req.profileId);
  const library = scanStudioLibrary(dataDir);
  const presets = readStudioPresets(dataDir);
  const wardrobe = settings.autoWearFromWardrobe ? readWardrobeState(dataDir) : null;
  const stylePreset = resolveStylePreset(dataDir, settings, req.style, profile.backend === 'comfyui');
  const styleMissing = cleanStr(req.style, 48) && !stylePreset ? [`画风「${cleanStr(req.style, 48)}」`] : [];
  const rawWeightPreset = cleanStr(req.loraWeightPreset, 48);
  const weightResolved = profile.backend === 'comfyui'
    ? resolveComfyLoraWeightPreset(profile, rawWeightPreset || undefined)
    : { preset: null, explicitDefault: false };
  const weightMissing: string[] = [];
  if (rawWeightPreset && profile.backend !== 'comfyui' && !isDefaultLoraWeightPresetToken(rawWeightPreset)) {
    weightMissing.push(`常驻权重包「${rawWeightPreset}」（云端档案不支持本地常驻权重包，已忽略）`);
  } else if (weightResolved.missingName) {
    const avail = (profile.comfyLoraWeightPresets ?? []).map((w) => w.name);
    weightMissing.push(
      `常驻权重包「${weightResolved.missingName}」${avail.length ? `（当前档案可用：${avail.join('、')}）` : '（当前档案尚未配置常驻权重包）'}`,
    );
  }

  const previewExtra = resolveUnifiedExtraRefs(dataDir, req, { materialize: false });
  const prompt = cleanPromptText(req.prompt);
  const negative = cleanPromptText(req.negative);
  const hasInitPreview = Boolean(req.initImageDataUrl || req.sourceFile?.trim()) && profileSupportsRedraw(profile);

  if (profile.backend === 'comfyui') {
    const enrichedProfile: StudioProfile = {
      ...profile,
      comfyDefaultLoras: enrichLorasWithTriggers(dataDir, profile.comfyDefaultLoras, settings.comfyLaunchCommand),
    };
    const composed = composeLocalDrawPrompt({
      dataDir,
      library,
      presets,
      profile: enrichedProfile,
      prompt,
      characters: req.characters,
      outfits: req.outfits,
      scene: req.scene,
      props: req.props,
      situation: req.situation,
      expression: req.expression,
      pose: req.pose,
      shot: req.shot,
      light: req.light,
      currentWardrobeOutfit: req.autoWardrobe === false ? undefined : (wardrobe?.currentOutfit || undefined),
      disableAutoOutfit: req.autoWardrobe === false,
      stylePreset,
      loraWeightPreset: weightResolved.preset,
      extraRefs: previewExtra.items,
      hasInitImage: hasInitPreview,
      maxRefs: profile.maxRefs ?? 4,
      extraLoras: enrichLorasWithTriggers(dataDir, req.extraLoras, settings.comfyLaunchCommand),
      negative,
    });
    return {
      backend: 'comfyui' as const,
      arch: composed.arch,
      promptMode: composed.promptMode,
      promptGuide: composed.promptGuide,
      triggers: composed.triggers,
      prompt: composed.prompt,
      negative: composed.negative,
      loras: composed.loras,
      loraNotes: composed.loraNotes,
      stylePreset: stylePreset?.name,
      loraWeightPreset: weightResolved.preset?.name,
      loraWeightPresetId: weightResolved.preset?.id,
      refs: composed.refs.map((r) => ({
        category: r.category,
        entryId: r.entryId,
        name: r.name,
        note: r.note,
        ...(r.purpose ? { purpose: r.purpose } : {}),
      })),
      outfitNote: composed.outfitNote,
      missing: [...composed.missing, ...styleMissing, ...weightMissing, ...previewExtra.missing],
      noImage: composed.noImage,
    };
  }

  const composed = composeCloudDrawPrompt({
    dataDir,
    library,
    presets,
    prompt,
    negative,
    characters: req.characters,
    outfits: req.outfits,
    scene: req.scene,
    props: req.props,
    situation: req.situation,
    expression: req.expression,
    pose: req.pose,
    shot: req.shot,
    light: req.light,
    currentWardrobeOutfit: req.autoWardrobe === false ? undefined : (wardrobe?.currentOutfit || undefined),
    disableAutoOutfit: req.autoWardrobe === false,
    stylePreset,
    extraRefs: previewExtra.items,
    maxRefs: profile?.maxRefs ?? 6,
    redrawDiscipline: settings.redrawDiscipline,
  });
  return {
    backend: 'cloud' as const,
    prompt: composed.prompt,
    ...(negative ? { negative } : {}),
    stylePreset: stylePreset?.name,
    refs: composed.refs.map((r) => ({
      category: r.category,
      entryId: r.entryId,
      name: r.name,
      note: r.note,
      ...(r.purpose ? { purpose: r.purpose } : {}),
    })),
    outfitNote: composed.outfitNote,
    missing: [...composed.missing, ...styleMissing, ...weightMissing, ...previewExtra.missing],
    noImage: composed.noImage,
  };
}

/** 加载档案绑定的自定义 ComfyUI 工作流（支持工坊已导入工作流 ID 或磁盘 JSON 路径）。 */
async function resolveCustomWorkflowGraph(dataDir: string, profile: StudioProfile): Promise<ComfyApiGraph | null> {
  const raw = String(profile.comfyWorkflow ?? '').trim();
  if (!raw) return null;
  const saved = readSavedComfyWorkflow(dataDir, raw);
  if (saved) return saved.graph as ComfyApiGraph;
  if (existsSync(raw)) {
    const parsed = JSON.parse(readFileSync(raw, 'utf8'));
    const objectInfo = await fetchComfyObjectInfo(profile.comfyUrl);
    return parseImportedComfyWorkflow(parsed, {
      fileName: raw,
      templatize: false,
      objectInfo: objectInfo ?? undefined,
    }).graph;
  }
  throw new Error(`未找到档案绑定的自定义工作流「${raw}」，请在模型档案里重新选择或导入`);
}

/** 构造画完后的回执文案与审图 blobs（支持双通道：模型看压缩轻巧预览图，主人通过 archive-only 高清句柄在桌宠看无损原图）。 */
async function prepareCompletedOutcome(opts: {
  profile: StudioProfile;
  savedItems: Array<{ record: StudioGalleryRecord; absPath: string; bytes: Buffer; mime: string }>;
  refCount: number;
  outfitNote: string;
  missing: string[];
  noImage: string[];
  extraNotes?: string[];
  qqNote: string;
  shouldSendQq: boolean;
  settings: StudioImggenSettings;
  isAsyncEvent?: boolean;
  source?: 'tool' | 'panel';
  registerHdBlob?: StudioDrawRuntimeHooks['registerHdBlob'];
}): Promise<{ message: string; blobs?: StudioDrawBlob[] }> {
  const { profile, savedItems, refCount, outfitNote, missing, noImage, extraNotes, qqNote, shouldSendQq, settings } = opts;
  const lines: string[] = [];
  if (opts.isAsyncEvent) lines.push('【本地生图工坊 · 出图完成】');
  lines.push(
    `已画好 ${savedItems.length} 张图并存入工坊相册（档案：${profile.name}${refCount > 0 ? `，参考图 ${refCount} 张` : ''}）。`,
  );
  lines.push(`文件：${savedItems.map((it) => it.record.filename).join('、')}`);
  if (savedItems[0]?.record.loras?.length) {
    lines.push(`本次挂载 LoRA：${savedItems[0].record.loras.join('、')}。`);
  }
  if (outfitNote) lines.push(`穿搭联动：${outfitNote}。`);
  if (missing.length > 0) lines.push(`未在素材库命中的名字（按文字处理）：${missing.join('、')}。`);
  if (noImage.length > 0) lines.push(`以下条目尚无参考图：${noImage.join('、')}。`);
  for (const n of extraNotes ?? []) {
    if (n) lines.push(`说明：${n}`);
  }
  if (qqNote) lines.push(`QQ 通道：${qqNote}`);

  let blobs: StudioDrawBlob[] | undefined;
  const hdHandles: Array<{ filename: string; handle: string }> = [];
  let compressedPreviewCount = 0;

  if (settings.returnBlobToSession) {
    const needSessionBlobs = opts.source !== 'panel';
    const wantCompress = needSessionBlobs && settings.compressSessionBlob !== false;
    const maxEdge = settings.sessionBlobMaxEdge || 960;
    const outBlobs: StudioDrawBlob[] = [];

    for (const it of savedItems) {
      let previewBytes = it.bytes;
      let previewMime = it.mime;
      let previewName = it.record.filename;
      let didCompress = false;

      if (wantCompress) {
        const comp = await compressImageFileToJpeg(it.absPath, it.bytes, it.mime, {
          maxEdge,
          quality: 82,
          minBytes: 100 * 1024,
        });
        if (comp.compressed) {
          previewBytes = comp.bytes;
          previewMime = comp.mime;
          const stem = basename(it.record.filename, extname(it.record.filename)) || 'image';
          previewName = `${stem}-preview.jpg`;
          didCompress = true;
          compressedPreviewCount += 1;

          // 同步把无损高清原图以 deliver:false 归档落库（绝不进 LLM 上下文），换取给 pet_say 展示给主人看的高清句柄
          if (opts.registerHdBlob) {
            try {
              const handle = await opts.registerHdBlob({
                bytes: it.bytes,
                mime: it.mime,
                name: it.record.filename,
                fallbackText: `[工坊高清原图 ${it.record.filename}]`,
              });
              if (handle) hdHandles.push({ filename: it.record.filename, handle });
            } catch {
              // 归档失败时自动回退到预览句柄，不影响正常出图
            }
          }
        }
      }

      outBlobs.push({
        bytes: previewBytes,
        mime: previewMime,
        name: previewName,
        fallbackText: didCompress
          ? `[工坊生图预览 ${it.record.filename}]`
          : `[工坊生图 ${it.record.filename}]`,
      });
    }

    blobs = outBlobs;

    const fileHint = savedItems[0]?.record.filename ?? '';
    const qqHint = !shouldSendQq && settings.qq.mode !== 'off'
      ? `；若想发往 QQ 可调 companion_draw(action="resend", file="${fileHint}")`
      : '';
    if (hdHandles.length > 0) {
      const mapping = hdHandles.map((h) => `${h.filename} → ${h.handle}`).join('；');
      lines.push(
        `成图已附轻巧压缩预览供你先审看（防止长会话卡顿）。满意后若想在桌面端发给主人看【无损高清原图】，请务必把下面对应的高清原图句柄填进 pet_say 的 images 参数（不要填压缩预览句柄）：${mapping}${qqHint}；觉得画崩了或不满意就别发，改改描述重画即可。`,
      );
    } else if (compressedPreviewCount > 0) {
      lines.push(
        `成图已附压缩预览供你先审看（防止长会话卡顿）：满意后若想在桌面端本地聊天发给主人，请把回执里对应的 [blob ...] 句柄填进 pet_say 的 images 参数${qqHint}；觉得画崩了或不满意就别发，改改描述重画即可。`,
      );
    } else {
      lines.push(
        `成图已附在本次回执中供你先审看：满意后若想在桌面端本地聊天发给主人，请把回执里对应的 [blob ...] 句柄填进 pet_say 的 images 参数${qqHint}；觉得画崩了或不满意就别发，改改描述重画即可。`,
      );
    }
  }
  lines.push('画完随口自然聊一句即可，不必复述提示词或文件路径。');

  return { message: lines.join('\n'), blobs };
}

/** 执行一次完整生图（供面板试画与 companion_draw 工具共用，自动分发云端与本地 ComfyUI）。 */
export async function executeStudioDraw(
  dataDir: string,
  req: StudioDrawRequest,
  hooks?: StudioDrawRuntimeHooks,
): Promise<StudioDrawResponse> {
  const rawPrompt = cleanPromptText(req.prompt);

  function notifySaved(items: { record: StudioGalleryRecord }[]) {
    try {
      hooks?.onImagesSaved?.(items.map(({ record }) => record), { source: req.source ?? 'tool', prompt: rawPrompt });
    } catch {
      // 相册已经落盘，附加联动失败不影响出图和后续发送。
    }
  }

  const negative = cleanPromptText(req.negative);
  if (!rawPrompt) {
    return { ok: false, message: '缺少画面描述 prompt。', records: [], composedPrompt: '', qqNote: '' };
  }

  const settings = readImggenSettings(dataDir);
  const profile = pickProfile(settings, req.profileId);
  const library = scanStudioLibrary(dataDir);
  const presets = readStudioPresets(dataDir);
  const wardrobe = settings.autoWearFromWardrobe ? readWardrobeState(dataDir) : null;
  const stylePreset = resolveStylePreset(dataDir, settings, req.style, profile.backend === 'comfyui');
  const styleMissing = cleanStr(req.style, 48) && !stylePreset ? [`画风「${cleanStr(req.style, 48)}」`] : [];
  const rawWeightPreset = cleanStr(req.loraWeightPreset, 48);
  const weightResolved = profile.backend === 'comfyui'
    ? resolveComfyLoraWeightPreset(profile, rawWeightPreset || undefined)
    : { preset: null, explicitDefault: false };
  const weightMissing: string[] = [];
  if (rawWeightPreset && profile.backend !== 'comfyui' && !isDefaultLoraWeightPresetToken(rawWeightPreset)) {
    weightMissing.push(`常驻权重包「${rawWeightPreset}」（云端档案不支持本地常驻权重包，已忽略）`);
  } else if (weightResolved.missingName) {
    const avail = (profile.comfyLoraWeightPresets ?? []).map((w) => w.name);
    weightMissing.push(
      `常驻权重包「${weightResolved.missingName}」${avail.length ? `（当前档案可用：${avail.join('、')}）` : '（当前档案尚未配置常驻权重包）'}`,
    );
  }
  const explicitSize = cleanStr(req.aspectRatio, 32) || cleanStr(req.size, 32);
  const galleryParams = (size: string) => ({
    ...(/^[\d.]+\s*[:：]\s*[\d.]+$/.test(size) ? { aspectRatio: size } : {}),
    ...(stylePreset ? { stylePreset: stylePreset.name, stylePresetId: stylePreset.id } : {}),
    ...(weightResolved.preset ? { loraWeightPreset: weightResolved.preset.name, loraWeightPresetId: weightResolved.preset.id } : {}),
    ...(req.extraLoras?.length ? {
      extraLoras: req.extraLoras.map(({ file, strength, trigger }) =>
        file + (strength !== undefined ? `:${strength}` : '') + (trigger ? `:${trigger}` : '')),
    } : {}),
  });
  const count = Math.max(1, Math.min(4, Math.round(Number(req.count ?? 1)) || 1));
  const shouldSendQq = req.sendQq !== undefined
    ? req.sendQq
    : req.source === 'panel'
      ? false
      : settings.qq.mode !== 'off' && settings.qq.autoSend;

  // 防呆校验 1：请求了图生图重绘，但当前档案不支持重绘时直接明确拦截，不悄悄降级为纯文生图
  const wantsRedraw = req.isRedraw === true || Boolean(req.initImageDataUrl) || Boolean(req.sourceFile?.trim());
  if (wantsRedraw && !profileSupportsRedraw(profile)) {
    const redrawProfiles = settings.profiles.filter(profileSupportsRedraw).map((p) => `「${p.name}」(${p.id})`);
    const hint = redrawProfiles.length > 0
      ? `可切换到支持重绘的本地档案：${redrawProfiles.join('、')}`
      : '当前尚无开启图生图重绘的本地档案，请先在生图工坊档案设置中勾选「允许图生图重绘」';
    const reason = profile.backend === 'cloud'
      ? `当前档案「${profile.name}」为云端档案，不支持图生图重绘（云端请改用 draw 配合 refs 参数传入参考图）。${hint}。`
      : `当前本地档案「${profile.name}」未开启图生图重绘。${hint}。`;
    return { ok: false, message: reason, records: [], composedPrompt: '', qqNote: '' };
  }

  // 防呆校验 2：请求了附加参考图，但当前档案不支持传入参考图时直接明确拦截
  const hasRequestedExtraRefs = Boolean(
    (req.extraRefs && req.extraRefs.length > 0)
    || (req.extraRefGalleryIds && req.extraRefGalleryIds.length > 0)
    || (req.extraRefDataUrls && req.extraRefDataUrls.length > 0),
  );
  if (hasRequestedExtraRefs && !profileSupportsRefImages(profile)) {
    const refProfiles = settings.profiles.filter(profileSupportsRefImages).map((p) => `「${p.name}」(${p.id})`);
    const hint = refProfiles.length > 0
      ? `请切换到支持多图参考的档案：${refProfiles.join('、')}`
      : '请改用云端档案或在本地档案设置中开启「传入参考图」（如 Qwen-Image 2.1）';
    return {
      ok: false,
      message: `当前档案「${profile.name}」不支持传入参考图。${hint}，或移除参考图后纯文生图。`,
      records: [],
      composedPrompt: '',
      qqNote: '',
    };
  }

  // ── 分支 A：本地 ComfyUI ──
  if (profile.backend === 'comfyui') {
    const enrichedProfile: StudioProfile = {
      ...profile,
      comfyDefaultLoras: enrichLorasWithTriggers(dataDir, profile.comfyDefaultLoras, settings.comfyLaunchCommand),
    };

    // 先解析可选图生图底图（支持 dataUrl、相册文件、自定义参考图、聊天附件句柄 log:...、本地/工作区图片路径）
    let initImage: { bytes: Buffer; filename: string } | undefined;
    let initImageDims: { width: number; height: number } | null = null;
    if (wantsRedraw) {
      if (req.initImageDataUrl) {
        const parsed = parseDataUrlBytes(req.initImageDataUrl);
        if (!parsed) {
          return { ok: false, message: '上传的重绘底图格式无效。', records: [], composedPrompt: '', qqNote: '' };
        }
        initImage = parsed;
        initImageDims = sniffImageDims(parsed.bytes);
      } else if (req.sourceFile?.trim()) {
        const resolved = resolveFlexibleImageSource(dataDir, req.sourceFile.trim(), hooks);
        if (!resolved.ok) {
          return { ok: false, message: resolved.error, records: [], composedPrompt: '', qqNote: '' };
        }
        initImage = { bytes: resolved.bytes, filename: resolved.filename };
        initImageDims = sniffImageDims(resolved.bytes);
      }
    }

    const resolvedExtra = resolveUnifiedExtraRefs(dataDir, req, { materialize: true, hooks });
    const composed = composeLocalDrawPrompt({
      dataDir,
      library,
      presets,
      profile: enrichedProfile,
      prompt: rawPrompt,
      characters: req.characters,
      outfits: req.outfits,
      scene: req.scene,
      props: req.props,
      situation: req.situation,
      expression: req.expression,
      pose: req.pose,
      shot: req.shot,
      light: req.light,
      currentWardrobeOutfit: req.autoWardrobe === false ? undefined : (wardrobe?.currentOutfit || undefined),
      disableAutoOutfit: req.autoWardrobe === false,
      stylePreset,
      loraWeightPreset: weightResolved.preset,
      extraRefs: resolvedExtra.items,
      hasInitImage: Boolean(initImage),
      maxRefs: profile.maxRefs ?? 4,
      extraLoras: enrichLorasWithTriggers(dataDir, req.extraLoras, settings.comfyLaunchCommand),
      negative,
    });
    if (styleMissing.length) composed.missing.push(...styleMissing);
    if (weightMissing.length) composed.missing.push(...weightMissing);
    if (resolvedExtra.missing.length) composed.missing.push(...resolvedExtra.missing);

    const effectiveLocalRefPaths = composed.refs.map((r) => r.path).filter(Boolean);

    const size = explicitSize
      || (initImage && initImageDims ? fitRedrawSizeFromDims(initImageDims.width, initImageDims.height) : '')
      || profile.size
      || '1024x1024';

    const runCore = async (ctx?: { signal?: AbortSignal; setProgress?: (text: string) => void }) => {
      let gen: Awaited<ReturnType<typeof generateComfyImages>>;
      try {
        gen = await generateComfyImages({
          profile,
          prompt: composed.prompt,
          negative: composed.negative,
          size,
          count,
          seed: req.seed,
          steps: req.steps,
          cfg: req.cfg,
          loras: composed.loras.map((l) => ({ file: l.file, strength: l.strength })),
          disabledLoraKeys: composed.skippedLoraKeys,
          loadWorkflow: () => resolveCustomWorkflowGraph(dataDir, profile),
          autoStart: settings.comfyAutoStart,
          refPaths: effectiveLocalRefPaths,
          initImage,
          denoise: req.denoise,
          freeBeforeArchSwitch: settings.comfyFreeBeforeArchSwitch,
          restartOnArchSwitch: settings.comfyRestartOnArchSwitch,
          launchCommand: settings.comfyLaunchCommand,
          signal: ctx?.signal,
          onProgress: ctx?.setProgress,
        });
      } finally {
        resolvedExtra.cleanup();
      }

      const savedItems: Array<{ record: StudioGalleryRecord; absPath: string; bytes: Buffer; mime: string }> = [];
      for (const img of gen.images) {
        const { record, absPath } = saveGalleryImage(
          dataDir,
          img.bytes,
          img.ext,
          {
            profileId: profile.id,
            profileName: profile.name,
            backend: 'comfyui',
            model: profile.comfyDefaultModel || profile.comfyWorkflow || comfyArchLabel(gen.arch),
            prompt: rawPrompt,
            composedPrompt: composed.prompt,
            characters: composed.usedCharacters,
            outfits: composed.usedOutfits,
            scene: composed.usedScene,
            props: composed.usedProps,
            keywords: composed.keywords,
            refCount: effectiveLocalRefPaths.length + (initImage ? 1 : 0),
            seed: gen.seed,
            arch: gen.arch,
            loras: composed.loras.map((l) => `${l.file} (${l.strength})`),
            ...galleryParams(size),
            ...(initImage ? { denoise: req.denoise ?? 0.55 } : {}),
            source: req.source ?? 'tool',
            category: req.galleryCategory ?? 'photo',
          },
          settings.galleryDir || undefined,
        );
        savedItems.push({ record, absPath, bytes: img.bytes, mime: img.mime });
      }
      notifySaved(savedItems);

      let qqNote = '';
      if (shouldSendQq && settings.qq.mode !== 'off') {
        const secrets = readImggenSecrets(dataDir);
        const qqRes = await deliverImagesToQq({
          qq: settings.qq,
          onebotToken: secrets.onebotToken,
          targetRaw: req.qqTarget,
          caption: req.caption,
          images: savedItems.map((it) => ({ bytes: it.bytes, filePath: it.absPath })),
        });
        qqNote = qqRes.note;
        if (qqNote) {
          for (const it of savedItems) {
            updateGalleryQqNote(dataDir, it.record.id, qqNote);
            it.record.qqNote = qqNote;
          }
        }
      }

      return {
        savedItems,
        qqNote,
        notes: [...composed.loraNotes, ...gen.notes],
      };
    };

    const useAsync = hooks?.queue
      ? (req.asyncMode !== undefined ? req.asyncMode : req.source === 'tool' && settings.comfyAsyncTool)
      : false;

    // 统一走单卡 FIFO 队列防止多任务并发撞车
    if (hooks?.queue) {
      const task: { captured?: Awaited<ReturnType<typeof runCore>> } = {};
      const { job, position, wait } = hooks.queue.enqueue(
        {
          profileId: profile.id,
          profileName: profile.name,
          arch: composed.arch,
          prompt: rawPrompt,
          source: req.source ?? 'tool',
          isRedraw: Boolean(initImage),
          comfyUrl: profile.comfyUrl || 'http://127.0.0.1:8188',
        },
        async (qCtx) => {
          const captured = await runCore(qCtx);
          task.captured = captured;
          return {
            recordIds: captured.savedItems.map((it) => it.record.id),
            filenames: captured.savedItems.map((it) => it.record.filename),
          };
        },
        useAsync
          ? async (outcome) => {
              if (!hooks.onAsyncDone) return;
              const captured = task.captured;
              if (outcome.ok && captured) {
                const done = await prepareCompletedOutcome({
                  profile,
                  savedItems: captured.savedItems,
                  refCount: composed.refs.length,
                  outfitNote: composed.outfitNote,
                  missing: composed.missing,
                  noImage: composed.noImage,
                  extraNotes: captured.notes,
                  qqNote: captured.qqNote,
                  shouldSendQq,
                  settings,
                  isAsyncEvent: true,
                  source: req.source,
                  registerHdBlob: hooks.registerHdBlob,
                });
                await hooks.onAsyncDone({
                  ok: true,
                  jobId: outcome.job.id,
                  text: done.message,
                  blobs: done.blobs,
                  meta: { jobId: outcome.job.id, recordIds: outcome.result.recordIds, filenames: outcome.result.filenames },
                });
              } else if (!outcome.ok && !outcome.cancelled) {
                await hooks.onAsyncDone({
                  ok: false,
                  jobId: outcome.job.id,
                  text: `【本地生图工坊 · 生成失败】任务 ${outcome.job.id}（档案：${profile.name}）失败：${outcome.error}`,
                  meta: { jobId: outcome.job.id, error: outcome.error },
                });
              }
            }
          : undefined,
      );

      if (useAsync) {
        const loraHint = composed.loras.length
          ? `；已自动挂接 LoRA：${composed.loras.map((l) => l.file).join('、')}`
          : '';
        return {
          ok: true,
          queued: true,
          jobId: job.id,
          message:
            `已加入本地 ComfyUI 生图队列（任务 ${job.id}，第 ${position} 位，档案「${profile.name}」${loraHint}）。`
            + '现在可以先继续正常聊天，画完后系统会自动把成图和结果推给你审看；查进度可用 companion_draw(action="queue")。',
          records: [],
          composedPrompt: composed.prompt,
          qqNote: '',
        };
      }

      const settled = await wait;
      const captured = task.captured;
      if (!settled.ok || !captured) {
        return {
          ok: false,
          jobId: job.id,
          message: settled.ok ? '本地生成结果为空' : settled.error,
          records: [],
          composedPrompt: composed.prompt,
          qqNote: '',
        };
      }
      const done = await prepareCompletedOutcome({
        profile,
        savedItems: captured.savedItems,
        refCount: composed.refs.length,
        outfitNote: composed.outfitNote,
        missing: composed.missing,
        noImage: composed.noImage,
        extraNotes: captured.notes,
        qqNote: captured.qqNote,
        shouldSendQq,
        settings,
        source: req.source,
        registerHdBlob: hooks.registerHdBlob,
      });
      return {
        ok: true,
        jobId: job.id,
        message: done.message,
        records: captured.savedItems.map((it) => it.record),
        composedPrompt: composed.prompt,
        qqNote: captured.qqNote,
        blobs: done.blobs,
      };
    }

    // 无队列注入时（例如纯单测直调）直接同步跑
    const direct = await runCore();
    const done = await prepareCompletedOutcome({
      profile,
      savedItems: direct.savedItems,
      refCount: composed.refs.length,
      outfitNote: composed.outfitNote,
      missing: composed.missing,
      noImage: composed.noImage,
      extraNotes: direct.notes,
      qqNote: direct.qqNote,
      shouldSendQq,
      settings,
      source: req.source,
      registerHdBlob: hooks?.registerHdBlob,
    });
    return {
      ok: true,
      message: done.message,
      records: direct.savedItems.map((it) => it.record),
      composedPrompt: composed.prompt,
      qqNote: direct.qqNote,
      blobs: done.blobs,
    };
  }

  // ── 分支 B：云端多协议 ──
  const resolvedCloudExtra = resolveUnifiedExtraRefs(dataDir, req, { materialize: true, hooks });
  const composed = composeCloudDrawPrompt({
    dataDir,
    library,
    presets,
    prompt: rawPrompt,
    negative,
    characters: req.characters,
    outfits: req.outfits,
    scene: req.scene,
    props: req.props,
    situation: req.situation,
    expression: req.expression,
    pose: req.pose,
    shot: req.shot,
    light: req.light,
    currentWardrobeOutfit: req.autoWardrobe === false ? undefined : (wardrobe?.currentOutfit || undefined),
    disableAutoOutfit: req.autoWardrobe === false,
    stylePreset,
    extraRefs: resolvedCloudExtra.items,
    maxRefs: profile.maxRefs,
    redrawDiscipline: settings.redrawDiscipline,
  });
  if (styleMissing.length) composed.missing.push(...styleMissing);
  if (weightMissing.length) composed.missing.push(...weightMissing);
  if (resolvedCloudExtra.missing.length) composed.missing.push(...resolvedCloudExtra.missing);

  const apiKey = resolveProfileApiKey(dataDir, profile.id, profile.apiKeyEnv);
  const size = explicitSize || profile.size || '1024x1024';
  const cloudRefPaths = composed.refs.map((r) => r.path).filter(Boolean);
  const runCloudCore = async () => {
    let generated: Awaited<ReturnType<typeof generateCloudImages>>;
    try {
      generated = await generateCloudImages({
        profile,
        apiKey,
        prompt: composed.prompt,
        size,
        count,
        refPaths: cloudRefPaths,
        compressRefs: settings.compressRefs,
        compressRefMaxEdge: settings.compressRefMaxEdge,
      });
    } finally {
      resolvedCloudExtra.cleanup();
    }

    const savedItems: Array<{ record: StudioGalleryRecord; absPath: string; bytes: Buffer; mime: string }> = [];
    for (const img of generated) {
      const { record, absPath } = saveGalleryImage(
        dataDir,
        img.bytes,
        img.ext,
        {
          profileId: profile.id,
          profileName: profile.name,
          backend: profile.backend,
          model: profile.model,
          prompt: rawPrompt,
          composedPrompt: composed.prompt,
          characters: composed.usedCharacters,
          outfits: composed.usedOutfits,
          scene: composed.usedScene,
          props: composed.usedProps,
          keywords: composed.keywords,
          refCount: cloudRefPaths.length,
          ...galleryParams(size),
          ...(req.seed !== undefined ? { seed: req.seed } : {}),
          source: req.source ?? 'tool',
          category: req.galleryCategory ?? 'photo',
        },
        settings.galleryDir || undefined,
      );
      savedItems.push({ record, absPath, bytes: img.bytes, mime: img.mime });
    }
    notifySaved(savedItems);

    let qqNote = '';
    if (shouldSendQq && settings.qq.mode !== 'off') {
      const secrets = readImggenSecrets(dataDir);
      const qqRes = await deliverImagesToQq({
        qq: settings.qq,
        onebotToken: secrets.onebotToken,
        targetRaw: req.qqTarget,
        caption: req.caption,
        images: savedItems.map((it) => ({ bytes: it.bytes, filePath: it.absPath })),
      });
      qqNote = qqRes.note;
      if (qqNote) {
        for (const it of savedItems) {
          updateGalleryQqNote(dataDir, it.record.id, qqNote);
          it.record.qqNote = qqNote;
        }
      }
    }

    return { savedItems, qqNote };
  };

  const useCloudAsync = hooks?.onAsyncDone
    ? (req.asyncMode !== undefined ? req.asyncMode : req.source === 'tool' && settings.cloudAsyncTool)
    : false;

  if (useCloudAsync && hooks?.onAsyncDone) {
    const jobId = `cloud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    void (async () => {
      try {
        const res = await runCloudCore();
        const done = await prepareCompletedOutcome({
          profile,
          savedItems: res.savedItems,
          refCount: composed.refs.length,
          outfitNote: composed.outfitNote,
          missing: composed.missing,
          noImage: composed.noImage,
          qqNote: res.qqNote,
          shouldSendQq,
          settings,
          isAsyncEvent: true,
          source: req.source,
          registerHdBlob: hooks.registerHdBlob,
        });
        await hooks.onAsyncDone?.({
          ok: true,
          jobId,
          text: done.message,
          blobs: done.blobs,
          meta: {
            jobId,
            backend: 'cloud',
            recordIds: res.savedItems.map((it) => it.record.id),
            filenames: res.savedItems.map((it) => it.record.filename),
          },
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        await hooks.onAsyncDone?.({
          ok: false,
          jobId,
          text: `【云端生图失败】档案「${profile.name}」本次绘制未能完成：${errMsg}。本次未生成任何图片，请坦率告知对方失败原因（可询问是否重试或切换生图档案）。`,
          meta: { jobId, backend: 'cloud', error: errMsg },
        });
      }
    })();

    return {
      ok: true,
      queued: true,
      jobId,
      message: [
        `已提交云端后台生图任务 ${jobId}（档案：${profile.name} · ${profile.model || '云端'}），无需阻塞等待；画好或失败后都会立刻通过事件回调通知你。`,
        composed.outfitNote ? `穿搭：${composed.outfitNote}。` : '',
        '此刻可以先自然陪聊，切勿提前假装图片已经发出。',
      ].filter(Boolean).join('\n'),
      records: [],
      composedPrompt: composed.prompt,
      qqNote: '',
    };
  }

  const directCloud = await runCloudCore();
  const done = await prepareCompletedOutcome({
    profile,
    savedItems: directCloud.savedItems,
    refCount: composed.refs.length,
    outfitNote: composed.outfitNote,
    missing: composed.missing,
    noImage: composed.noImage,
    qqNote: directCloud.qqNote,
    shouldSendQq,
    settings,
    source: req.source,
    registerHdBlob: hooks?.registerHdBlob,
  });

  return {
    ok: true,
    message: done.message,
    records: directCloud.savedItems.map((it) => it.record),
    composedPrompt: composed.prompt,
    qqNote: directCloud.qqNote,
    blobs: done.blobs,
  };
}

/** 将相册中已有图片重发到 QQ（不重新生图、不花钱）。 */
export async function resendGalleryImageToQq(
  dataDir: string,
  input: { file?: string; to?: string; caption?: string },
): Promise<{ ok: boolean; note: string; record?: StudioGalleryRecord }> {
  const settings = readImggenSettings(dataDir);
  if (settings.qq.mode === 'off') {
    return { ok: false, note: '当前未开启 QQ 发送通道，请先在生图工坊的 QQ 设置中启用。' };
  }
  const hit = findGalleryRecord(dataDir, input.file);
  if (!hit) return { ok: false, note: '相册里还没有找到对应的图片记录。' };
  const absPath = resolveGalleryImagePath(dataDir, hit);
  if (!absPath) return { ok: false, note: `图片文件 ${hit.filename} 已不在磁盘上。` };

  const bytes = readFileSync(absPath);
  const secrets = readImggenSecrets(dataDir);
  const res = await deliverImagesToQq({
    qq: settings.qq,
    onebotToken: secrets.onebotToken,
    targetRaw: input.to,
    caption: input.caption,
    images: [{ bytes, filePath: absPath }],
  });
  if (res.note) updateGalleryQqNote(dataDir, hit.id, res.note);
  return { ok: res.ok, note: res.note || '已处理', record: hit };
}

export interface CollectGalleryToLibraryInput {
  galleryId: string;
  category: StudioLibraryCategory;
  targetId?: string;
  newName?: string;
  desc?: string;
  tags?: string[] | string;
  setAsCover?: boolean;
}

/** 将工坊相册图片直接收录进衣柜 / 素材库（支持追加到已有条目或新建条目）。 */
export function collectGalleryToLibrary(
  dataDir: string,
  input: CollectGalleryToLibraryInput,
): { entry: StudioLibraryEntry; filename: string; created: boolean } {
  if (!isValidLibraryCategory(input.category)) {
    throw new Error(`不支持的素材分类：${String(input.category)}`);
  }
  const rec = findGalleryRecord(dataDir, cleanStr(input.galleryId, 160));
  if (!rec) {
    throw new Error('未找到对应的相册照片');
  }
  const absPath = resolveGalleryImagePath(dataDir, rec);
  if (!absPath) {
    throw new Error(`相册图片文件 ${rec.filename} 已不在磁盘上`);
  }

  let entryId = cleanStr(input.targetId, 80);
  let created = false;
  if (!entryId) {
    const name = cleanStr(input.newName, 60);
    if (!name) {
      throw new Error('新建素材条目时请填写名称');
    }
    const entry = upsertStudioEntry(dataDir, {
      category: input.category,
      name,
      desc: cleanPromptText(input.desc) || cleanPromptText(rec.prompt),
      tags: input.tags,
    }, 'merge');
    entryId = entry.id;
    created = true;
  }

  const res = addStudioEntryImage(dataDir, input.category, entryId, {
    filePath: absPath,
    filename: rec.filename,
    setAsCover: input.setAsCover !== false,
  });
  return { entry: res.entry, filename: res.filename, created };
}

/** companion_draw 工具统一分发器。 */
export async function handleImggenTool(
  dataDir: string,
  args: Record<string, unknown>,
  hooks?: StudioDrawRuntimeHooks,
): Promise<string | ToolOutcome> {
  const action = cleanStr(args.action, 24) || 'draw';

  if (action === 'note_photo') {
    const id = typeof args.galleryId === 'string' ? args.galleryId.trim() : '';
    if (!id || typeof args.companionNote !== 'string' || !args.companionNote.trim()) {
      return '请提供照片 galleryId 和第一人称感想 companionNote。';
    }
    const saved = updateGalleryNote(dataDir, id, {
      companionNote: args.companionNote,
      companionMood: typeof args.companionMood === 'string' ? args.companionMood : undefined,
    });
    return saved ? '已把你的感想写进这张照片。' : '找不到这张相册照片。';
  }

  if (action === 'keywords') {
    const base = formatPresetsSummary(readStudioPresets(dataDir));
    const settings = readImggenSettings(dataDir);
    const styles = settings.stylePresets ?? [];
    const active = pickProfile(settings);
    const weightPresets = active.backend === 'comfyui' ? (active.comfyLoraWeightPresets ?? []) : [];
    const sections = [base];
    if (weightPresets.length > 0) {
      const weightLines = weightPresets.map((w) => {
        const mark = w.id === active.comfyActiveLoraWeightPresetId ? '（当前默认）' : '';
        const note = w.note ? ` — ${w.note}` : '';
        return `- ${w.name}${mark}${note}`;
      });
      sections.push(`【当前档案「${active.name}」常驻权重包（draw 传 lora_preset="包名" 按次切换，use_profile 设为默认，传 "default" 恢复基础权重）】\n${weightLines.join('\n')}`);
    }
    if (styles.length > 0) {
      const styleLines = styles.map((s) => {
        const archs = Object.keys(s.loras ?? {});
        const archTag = archs.length ? ` [本地架构: ${archs.join('/')}]` : '';
        const note = s.note ? ` — ${s.note}` : '';
        return `- ${s.name}${archTag}${note}`;
      });
      sections.push(`【可用画风快捷包（draw 时传 style="画风名" 自动联动对应架构画风 LoRA 与权重）】\n${styleLines.join('\n')}`);
    }
    return sections.join('\n\n');
  }

  if (action === 'profiles') {
    const settings = readImggenSettings(dataDir);
    const lines = ['【生图工坊后端档案】'];
    for (const p of settings.profiles) {
      const mark = p.id === settings.activeProfileId ? '（当前）' : '';
      const sizeText = `默认尺寸 ${p.size || '1024x1024'}`;
      const caps: string[] = [];
      if (profileSupportsRefImages(p)) caps.push('多图参考');
      if (profileSupportsRedraw(p)) caps.push('可重绘');
      const capTag = caps.length > 0 ? ` [${caps.join(' / ')}]` : '';
      const weightList = p.backend === 'comfyui' ? (p.comfyLoraWeightPresets ?? []) : [];
      const weightDesc = weightList.length > 0
        ? `；常驻权重包：${weightList.map((w) => {
          const cur = w.id === p.comfyActiveLoraWeightPresetId ? '(当前)' : '';
          const note = w.note ? `:${w.note}` : '';
          return `${w.name}${cur}${note}`;
        }).join('、')}`
        : '';
      const desc = p.backend === 'cloud'
        ? `云端 ${p.model || '未填模型'}，${sizeText}`
        : `本地 ComfyUI · ${comfyArchLabel(p.comfyArch)}，${sizeText}${weightDesc}（写词：${resolveLocalPromptGuide(p)}）`;
      lines.push(`- ${p.name} [id=${p.id}]${capTag}${mark}：${desc}`);
    }
    if ((settings.stylePresets ?? []).length > 0) {
      lines.push(`可用画风快捷包：${settings.stylePresets.map((s) => s.name).join('、')}（draw 时传 style="画风名" 即可一键叠加）。`);
    }
    lines.push('提示：以上所有云端与本地档案均可在 companion_draw 中通过 size 参数（如 16:9 / 3:4 / 9:16 / 1920x1080 / 横版 / 竖版）按次覆盖画幅；标有 [多图参考] 的档案支持传 refs 参数，标有 [可重绘] 的档案支持 action="redraw"；配了「常驻权重包」的本地档案可在 draw 传 lora_preset 按次切换，或用 use_profile(lora_preset=...) 设为默认。');
    lines.push(`提示（本地直写档案如 Krea2/MOSS/Anima/SDXL）：${DIRECT_OUTFIT_GUIDE}`);
    return lines.join('\n');
  }

  if (action === 'refs_list') {
    const settings = readImggenSettings(dataDir);
    const items = readCustomRefs(dataDir);
    const limit = typeof args.limit === 'number' && Number.isFinite(args.limit)
      ? Math.max(1, Math.min(50, Math.round(args.limit)))
      : settings.refListLimit;
    const includeDesc = typeof args.with_desc === 'boolean'
      ? args.with_desc
      : typeof args.withDesc === 'boolean'
        ? args.withDesc
        : settings.refListIncludeDesc;
    return formatCustomRefList(items, {
      purpose: cleanStr(args.purpose, 24) || undefined,
      tag: cleanStr(args.tag, 32) || undefined,
      q: cleanStr(args.q, 60) || undefined,
      limit,
      includeTags: settings.refListIncludeTags,
      includeDesc,
    });
  }

  if (action === 'refs_get') {
    const target = cleanStr(args.ref ?? args.title ?? args.id ?? args.name, 120);
    if (!target) return '查询参考图详情请提供 title / id / ref。';
    const hit = findCustomRef(dataDir, target);
    if (!hit) return `未找到自定义参考图「${target}」，可先用 action="refs_list" 查看清单。`;
    const detail = formatCustomRefDetail(hit);
    if (args.with_image === true || args.withImage === true) {
      const abs = resolveCustomRefImagePath(dataDir, hit);
      if (abs) {
        const bytes = readFileSync(abs);
        const mime = hit.ext === 'jpg' || hit.ext === 'jpeg' ? 'image/jpeg' : `image/${hit.ext || 'png'}`;
        return {
          text: detail,
          blobs: [{ bytes, mime, name: hit.filename, fallbackText: `[自定义参考图 ${hit.title}]` }],
        };
      }
    }
    return detail;
  }

  if (action === 'refs_add') {
    const title = cleanStr(args.title ?? args.name, 60);
    const fileRaw = cleanStr(args.file ?? args.source ?? args.source_file, 260);
    if (!title) return { text: '收录自定义参考图需要填写 title（标题，如「窗边抱膝坐姿」）。', failed: true };
    if (!fileRaw) return { text: '收录自定义参考图需要提供 file（聊天图片句柄 log:...、本地/工作区图片路径或相册文件名）。', failed: true };
    const resolved = resolveFlexibleImageSource(dataDir, fileRaw, hooks);
    if (!resolved.ok) return { text: `收录失败：${resolved.error}`, failed: true };
    try {
      const saved = addCustomRef(dataDir, {
        title,
        purpose: args.purpose,
        desc: cleanPromptText(args.desc ?? args.description ?? args.note),
        tags: (args.tags as string[] | string | undefined),
        bytes: resolved.bytes,
        source: resolved.sourceKind === 'gallery' ? 'gallery' : 'companion',
      });
      return `已将图片收录进自定义参考图库：「${saved.title}」[id=${saved.id}]（用途：${STUDIO_REF_PURPOSE_LABELS[saved.purpose]}）。以后画图时在 companion_draw 传入 refs=["${saved.title}"] 即可按此用途参考！`;
    } catch (err) {
      return { text: `收录失败：${err instanceof Error ? err.message : String(err)}`, failed: true };
    }
  }

  if (action === 'refs_remove') {
    const target = cleanStr(args.ref ?? args.title ?? args.id ?? args.name, 120);
    if (!target) return '删除自定义参考图需要提供 id 或 title。';
    const res = deleteCustomRef(dataDir, target);
    return res.removed ? `已从自定义参考图库删除「${res.title ?? target}」。` : `未找到自定义参考图「${target}」。`;
  }

  if (action === 'use_profile') {
    const target = cleanStr(args.profile ?? args.profileId, 48);
    const presetRaw = cleanStr(args.lora_preset ?? args.loraWeightPreset, 48);
    if (!target && !presetRaw) return '切换档案或常驻权重包需要提供 profile 或 lora_preset。';
    const settings = readImggenSettings(dataDir);
    const hit = target
      ? settings.profiles.find((p) => p.id === target || p.name === target)
      : pickProfile(settings);
    if (!hit) return `未找到生图档案「${target}」，可先用 action="profiles" 查看清单。`;

    let nextProfiles = settings.profiles;
    let weightNote = '';
    if (presetRaw) {
      if (hit.backend !== 'comfyui') {
        return `生图档案「${hit.name}」为云端档案，不支持本地常驻权重包。`;
      }
      const resolved = resolveComfyLoraWeightPreset(hit, presetRaw);
      if (resolved.missingName) {
        const avail = (hit.comfyLoraWeightPresets ?? []).map((w) => w.name);
        return `档案「${hit.name}」下未找到常驻权重包「${resolved.missingName}」${avail.length ? `，可用权重包：${avail.join('、')}（传 "default" 可恢复基础权重）` : '（该档案尚未配置常驻权重包）'}。`;
      }
      const nextActivePresetId = resolved.preset?.id;
      nextProfiles = settings.profiles.map((p) => (
        p.id === hit.id ? { ...p, comfyActiveLoraWeightPresetId: nextActivePresetId } : p
      ));
      weightNote = resolved.preset
        ? `，常驻权重包已设为「${resolved.preset.name}」`
        : '，常驻权重包已恢复为「基础默认」';
    }

    writeImggenSettings(dataDir, { ...settings, activeProfileId: hit.id, profiles: nextProfiles });
    const updatedHit = nextProfiles.find((p) => p.id === hit.id) ?? hit;
    if (updatedHit.backend === 'comfyui') {
      const curPreset = resolveComfyLoraWeightPreset(updatedHit).preset;
      const presetSummary = !weightNote && curPreset ? `，当前常驻权重包「${curPreset.name}」` : '';
      const outfitTip = resolveLocalPromptMode(updatedHit) === 'direct' ? ` ${DIRECT_OUTFIT_GUIDE}` : '';
      return `已切换生图档案为「${updatedHit.name}」（本地 ComfyUI · ${comfyArchLabel(updatedHit.comfyArch)}）${weightNote || presetSummary}。写词要求：${resolveLocalPromptGuide(updatedHit)}（人物与服饰 LoRA 及激活词会自动联动）。${outfitTip}`;
    }
    return `已切换生图档案为「${updatedHit.name}」（云端 ${updatedHit.model}）。`;
  }

  if (action === 'queue') {
    if (!hooks?.queue) return '当前未启用本地异步队列。';
    const snap = hooks.queue.snapshot();
    const lines = ['【本地 ComfyUI 生图队列】'];
    if (snap.running) {
      lines.push(`- 正在生成：${snap.running.id}（${snap.running.profileName}）· ${snap.running.progressText || '推理中'}`);
    } else {
      lines.push('- 当前空闲，没有正在运行的本地任务');
    }
    if (snap.queued.length > 0) {
      lines.push(`- 排队中（${snap.queued.length}）：${snap.queued.map((q) => `${q.id}(${q.profileName})`).join('、')}`);
    }
    if (snap.recent.length > 0) {
      lines.push('最近记录：');
      for (const r of snap.recent.slice(0, 5)) {
        lines.push(`  · ${r.id} [${r.status}] ${r.profileName}：${r.filenames?.join('、') || r.error || r.progressText || ''}`);
      }
    }
    return lines.join('\n');
  }

  if (action === 'cancel') {
    if (!hooks?.queue) return '当前未启用本地异步队列。';
    const res = hooks.queue.cancel(cleanStr(args.jobId ?? args.file, 64) || undefined);
    return res.note;
  }

  if (action === 'loras' || action === 'list') {
    const fallback = action === 'loras' ? 25 : 10;
    const requested = Math.round(Number(args.limit ?? fallback));
    const limit = Number.isFinite(requested) ? Math.max(1, Math.min(100, requested)) : fallback;
    const words = cleanStr(args.query, 200).toLowerCase().split(/\s+/).filter(Boolean);
    const matches = (fields: (string | undefined)[]) => {
      if (!words.length) return true;
      const haystack = fields.join(' ').toLowerCase();
      return words.every((word) => haystack.includes(word));
    };
    if (action === 'list') {
      const records = readGalleryRecords(dataDir)
        .filter((r) => (!r.category || r.category === 'photo') && matches([r.filename, r.prompt, r.scene, ...r.outfits]))
        .slice(0, limit);
      if (!records.length) return words.length ? '未匹配到照片，换个关键词试试吧。' : '工坊相册里还没有生成过常规照片。';
      const lines = [`【工坊相册 · 最近 ${records.length} 张】`];
      for (const r of records) {
        const tags = [r.outfits.length ? `穿着:${r.outfits.join('/')}` : '', r.scene ? `场景:${r.scene}` : ''].filter(Boolean);
        lines.push(`- ${r.filename}（${r.date}${tags.length ? ` · ${tags.join(' ')}` : ''}）：${r.prompt.slice(0, 50)}`);
      }
      return lines.join('\n');
    }

    const settings = readImggenSettings(dataDir);
    const profile = pickProfile(settings, cleanStr(args.profile ?? args.profileId, 48) || undefined);
    const comfyProfile = profile.backend === 'comfyui'
      ? profile
      : settings.profiles.find((p) => p.backend === 'comfyui');
    const url = comfyProfile?.comfyUrl || 'http://127.0.0.1:8188';
    const arch = comfyProfile ? normalizeComfyArch(comfyProfile.comfyArch) : 'custom';
    const probe = await probeComfyServer(url);
    if (!probe.online) return `本机 ComfyUI 未在线（${url}），无法读取 LoRA 列表。`;
    const compatible = probe.loras.filter((file) => {
      const a = inferLoraArchFromName(file);
      return !a || arch === 'custom' || a === arch;
    });
    const metaMap = resolveLoraTriggersBatch(dataDir, compatible, settings.comfyLaunchCommand);
    const matched = compatible.filter((file) => matches([file, metaMap[file]?.trigger, metaMap[file]?.note]));
    const list = matched.slice(0, limit);
    const header = `【本机 ComfyUI 可用 LoRA · 匹配架构：${comfyArchLabel(arch)}，命中 ${matched.length}/${compatible.length} 个（展示前 ${list.length} 个）】`;
    if (!list.length) return header + (words.length ? '\n未匹配到 LoRA，换个关键词试试吧。' : '\n当前架构暂无兼容的 LoRA。');
    return [
      header,
      ...list.map((f) => {
        const m = metaMap[f];
        const extras = [
          m?.trigger ? `激活词: ${m.trigger}` : '',
          m?.strength !== undefined ? `推荐权重: ${m.strength}` : '',
          m?.note ? m.note : '',
        ].filter(Boolean);
        return `- ${f}${extras.length ? `（${extras.join(' · ')}）` : ''}`;
      }),
      '提示：人物与服饰的专属 LoRA 会由衣柜/素材库自动联动；若想叠加画风或光影 LoRA，在 draw 时传 loras=["文件名:0.75"] 即可，已知激活词会自动拼入提示词无需手抄。',
      '若传入与人物/服饰/档案默认同名的 LoRA（如调权重 文件名:0.55），会自动覆盖默认权重而不会重复叠加。',
      ...(matched.length > list.length ? [`还有 ${matched.length - list.length} 个未展示，可用 query 缩小范围或调大 limit。`] : []),
    ].join('\n');
  }

  if (action === 'resend') {
    const toRaw = cleanStr(args.to, 48);
    const fileRaw = cleanStr(args.file, 120) || undefined;
    if (toRaw.toLowerCase() === 'local') {
      const hit = findGalleryRecord(dataDir, fileRaw);
      if (!hit) return '相册里还没有找到对应的图片记录。';
      const absPath = resolveGalleryImagePath(dataDir, hit);
      if (!absPath) return `图片文件 ${hit.filename} 已不在磁盘上。`;
      const bytes = readFileSync(absPath);
      const mime = hit.ext === 'jpg' ? 'image/jpeg' : `image/${hit.ext || 'png'}`;
      return {
        text: `已取回相册图片 ${hit.filename}，把回执里的 [blob ...] 句柄填进 pet_say 的 images 参数即可发到桌面端本地聊天。`,
        blobs: [{ bytes, mime, name: hit.filename, fallbackText: `[工坊相册 ${hit.filename}]` }],
      };
    }
    const res = await resendGalleryImageToQq(dataDir, {
      file: fileRaw,
      to: toRaw || undefined,
      caption: cleanStr(args.caption, 200) || undefined,
    });
    return res.ok ? `重发完成（${res.record?.filename ?? ''}）：${res.note}` : `重发未完成：${res.note}`;
  }

  // action === 'draw' 或 'redraw'
  try {
    const sourceFile = action === 'redraw'
      ? (cleanStr(args.source_file ?? args.file, 260) || readGalleryRecords(dataDir)[0]?.filename || '')
      : cleanStr(args.source_file, 260) || undefined;
    if (action === 'redraw' && !sourceFile) {
      return { text: '未指定底图且相册为空，请传入 source_file（相册文件名、聊天图片句柄 log:...、自定义参考图或本地图片路径）。', failed: true };
    }
    const extraRefs = parseToolExtraRefs(args.refs ?? args.extra_refs);
    const parsedOutfits = cleanStrArr(args.outfits);
    // 区分「省略不传 outfits（自动沿用衣柜此刻穿着）」与「显式传 outfits: [] / "" 或 auto_wardrobe: false（本次自由穿搭，不套衣柜服装）」
    const explicitFreeOutfit = args.auto_wardrobe === false
      || args.autoWardrobe === false
      || (Array.isArray(args.outfits) && parsedOutfits.length === 0)
      || (typeof args.outfits === 'string' && args.outfits.trim() === '');
    const res = await executeStudioDraw(
      dataDir,
      {
        prompt: cleanPromptText(args.prompt),
        profileId: cleanStr(args.profile ?? args.profileId, 48) || undefined,
        characters: cleanStrArr(args.characters),
        outfits: parsedOutfits,
        ...(explicitFreeOutfit ? { autoWardrobe: false } : {}),
        scene: cleanStr(args.scene, 48) || undefined,
        props: cleanStrArr(args.props),
        situation: cleanStr(args.situation, 32) || undefined,
        expression: cleanStr(args.expression, 32) || undefined,
        pose: cleanStr(args.pose, 32) || undefined,
        shot: cleanStr(args.shot, 32) || undefined,
        light: cleanStr(args.light, 32) || undefined,
        style: cleanStr(args.style, 48) || undefined,
        loraWeightPreset: cleanStr(args.lora_preset ?? args.loraWeightPreset, 48) || undefined,
        size: cleanStr(args.size, 32) || undefined,
        count: typeof args.count === 'number' ? args.count : undefined,
        extraLoras: parseExtraLoras(args.loras),
        negative: cleanPromptText(args.negative) || undefined,
        seed: typeof args.seed === 'number' ? args.seed : undefined,
        denoise: typeof args.denoise === 'number' ? args.denoise : undefined,
        isRedraw: action === 'redraw',
        sourceFile,
        ...(extraRefs.length > 0 ? { extraRefs } : {}),
        sendQq: typeof args.send === 'boolean' ? args.send : undefined,
        qqTarget: cleanStr(args.to, 48) || undefined,
        caption: cleanStr(args.caption, 200) || undefined,
        source: 'tool',
      },
      hooks,
    );
    if (!res.ok) {
      return {
        text: `生成失败：${res.message}（本次未生成任何图片，请如实告知对方失败原因，切勿假装已发图）`,
        failed: true,
      };
    }
    if (res.blobs?.length) {
      return { text: res.message, blobs: res.blobs };
    }
    return res.message;
  } catch (err) {
    return {
      text: `生成失败：${err instanceof Error ? err.message : String(err)}（本次未生成任何图片，请如实告知对方失败原因，切勿假装已发图）`,
      failed: true,
    };
  }
}
