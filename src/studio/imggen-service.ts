/**
 * 内置生图工坊统一业务服务 + companion_draw 工具实现。
 * 完整支持双后端：
 * - 云端多协议（火山 / GPT / OpenAI 中转 / Chat 多模态 / Gemini / 百炼 / 硅基流动 / 异步任务 / 自定义模板）；
 * - 本地 ComfyUI（wai_Illustrious / Anima / Krea2 / MOSS / Qwen-Image 2.1 + 任意自定义工作流 JSON + 多图参考 + 图生图重绘 + 单卡 FIFO 队列与异步完成通知）。
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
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
import { composeCloudDrawPrompt, composeLocalDrawPrompt } from './compose.ts';
import {
  findGalleryRecord,
  readGalleryRecords,
  readImggenSecrets,
  readImggenSettings,
  readSavedComfyWorkflow,
  resolveGalleryImagePath,
  resolveProfileApiKey,
  saveGalleryImage,
  updateGalleryQqNote,
  writeImggenSettings,
} from './imggen-store.ts';
import type {
  ComfyLoraItem,
  StudioGalleryCategory,
  StudioGalleryRecord,
  StudioImggenSettings,
  StudioProfile,
  StudioStylePreset,
} from './imggen-types.ts';
import {
  addStudioEntryImage,
  isValidLibraryCategory,
  scanStudioLibrary,
  upsertStudioEntry,
} from './library.ts';
import type { StudioLibraryCategory, StudioLibraryEntry } from './types.ts';
import { formatPresetsSummary, readStudioPresets } from './presets.ts';
import { deliverImagesToQq } from './qq-sender.ts';
import { readWardrobeState } from './wardrobe.ts';

export interface StudioDrawBlob {
  bytes: Buffer;
  mime: string;
  name: string;
  fallbackText: string;
}

export interface StudioDrawRuntimeHooks {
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
  size?: string;
  count?: number;
  /** 本地 ComfyUI 可选参数：额外叠加 LoRA（画风/光影等）、负面词、种子、采样参数覆盖。 */
  extraLoras?: ComfyLoraItem[];
  negative?: string;
  seed?: number;
  steps?: number;
  cfg?: number;
  /** 本地 ComfyUI 图生图重绘：可传相册记录 ID/文件名或直接传图片 dataUrl。 */
  sourceFile?: string;
  initImageDataUrl?: string;
  denoise?: number;
  /** 可选：从工坊历史相册额外挑选的参考图 ID/文件名列表（用于 Qwen 2.1 多图或云端多参考图）。 */
  extraRefGalleryIds?: string[];
  /** 可选：直接随本次请求上传的临时参考图 dataUrl 列表（最多 3 张，支持云端与 ComfyUI 多图参考）。 */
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
      const trigger = cleanStr(m?.[3], 800) || undefined;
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
      const trigger = cleanStr(o.trigger, 800) || undefined;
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

/** 将前端直接传入的临时参考图 dataUrl 落盘到临时目录，供云端或本地 ComfyUI 统一作为 refPaths 使用，用完由调用方清理。 */
function materializeExtraRefDataUrls(
  dataUrls: string[] | undefined,
  budget: number,
): { paths: string[]; cleanup: () => void } {
  if (!Array.isArray(dataUrls) || dataUrls.length === 0 || budget <= 0) {
    return { paths: [], cleanup: () => {} };
  }
  const limit = Math.min(3, budget);
  const parsedItems: Array<{ bytes: Buffer; ext: string }> = [];
  for (const raw of dataUrls) {
    if (parsedItems.length >= limit) break;
    const parsed = parseDataUrlBytes(raw);
    if (!parsed || parsed.bytes.length === 0 || parsed.bytes.length > 10 * 1024 * 1024) continue;
    const ext = parsed.filename.split('.').pop() || 'png';
    parsedItems.push({ bytes: parsed.bytes, ext });
  }
  if (parsedItems.length === 0) {
    return { paths: [], cleanup: () => {} };
  }
  const dir = mkdtempSync(join(tmpdir(), 'cw-extra-ref-'));
  const paths: string[] = [];
  for (let i = 0; i < parsedItems.length; i += 1) {
    const file = join(dir, `ref-${i + 1}.${parsedItems[i].ext}`);
    writeFileSync(file, parsedItems[i].bytes);
    paths.push(file);
  }
  return {
    paths,
    cleanup: () => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // 忽略临时目录清理异常
      }
    },
  };
}

/** 解析用户额外勾选的相册参考图 ID/文件名，去重并限制上限。 */
function resolveExtraGalleryRefs(
  dataDir: string,
  ids: string[] | undefined,
  existingPaths: string[],
  maxTotalRefs: number,
): Array<{ id: string; filename: string; path: string }> {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const seen = new Set<string>(existingPaths);
  const out: Array<{ id: string; filename: string; path: string }> = [];
  const budget = Math.max(0, maxTotalRefs - existingPaths.length);
  for (const raw of ids) {
    if (out.length >= budget) break;
    const key = cleanStr(raw, 160);
    if (!key) continue;
    const rec = findGalleryRecord(dataDir, key);
    if (!rec) continue;
    const absPath = resolveGalleryImagePath(dataDir, rec);
    if (!absPath || seen.has(absPath)) continue;
    seen.add(absPath);
    out.push({ id: rec.id, filename: rec.filename, path: absPath });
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
  const custom = cleanStr(profile.comfyPromptGuide, 260);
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
    ? ` 可用画风包：${styleNames.slice(0, 6).join('、')}${styleNames.length > 6 ? '等' : ''}（传 style="画风名" 生效）。`
    : '';
  if (active.backend === 'comfyui') {
    const guide = resolveLocalPromptGuide(active);
    const outfitTip = resolveLocalPromptMode(active) === 'direct' ? ` ${DIRECT_OUTFIT_GUIDE}` : '';
    return `内置生图工坊已启用：当前档案「${active.name}」（本地 ComfyUI · ${comfyArchLabel(active.comfyArch)}，${qqText}）。写词要求：${guide} 人物/服饰 LoRA 与激活词由系统按衣柜自动拼接，无需手写。${outfitTip}${styleTip}`;
  }
  return `内置生图工坊已启用：当前档案「${active.name}」（云端 · ${active.model || '未填模型'}，默认尺寸 ${active.size || '1024x1024'}，${qqText}）。拍照/画图用 companion_draw（云端同样支持传 size 参数如 16:9/3:4/横版/竖版 覆盖画幅），查关键词词表用 companion_draw(action="keywords")。${styleTip}`;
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
      prompt: cleanStr(req.prompt, 1200),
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
      maxRefs: profile.maxRefs ?? 4,
      extraLoras: enrichLorasWithTriggers(dataDir, req.extraLoras, settings.comfyLaunchCommand),
      negative: req.negative,
    });
    const extraGalleryRefs = resolveExtraGalleryRefs(
      dataDir,
      req.extraRefGalleryIds,
      composed.refs.map((r) => r.path),
      profile.maxRefs ?? 4,
    );
    const localUploadCount = Math.min(
      3,
      Math.max(0, (profile.maxRefs ?? 4) - composed.refs.length - extraGalleryRefs.length),
      Array.isArray(req.extraRefDataUrls) ? req.extraRefDataUrls.filter(Boolean).length : 0,
    );
    const uploadedRefPreview = Array.from({ length: localUploadCount }, (_, i) => ({
      category: 'upload',
      entryId: `upload-${i + 1}`,
      name: `本地上传参考图 #${i + 1}`,
      note: '临时上传参考图',
    }));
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
      refs: [
        ...composed.refs.map((r) => ({ category: r.category, entryId: r.entryId, name: r.name, note: r.note })),
        ...extraGalleryRefs.map((g) => ({ category: 'gallery', entryId: g.id, name: g.filename, note: '相册参考图' })),
        ...uploadedRefPreview,
      ],
      outfitNote: composed.outfitNote,
      missing: [...composed.missing, ...styleMissing],
      noImage: composed.noImage,
    };
  }

  const composed = composeCloudDrawPrompt({
    dataDir,
    library,
    presets,
    prompt: cleanStr(req.prompt, 1200),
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
    maxRefs: profile?.maxRefs ?? 6,
    redrawDiscipline: settings.redrawDiscipline,
  });
  const extraGalleryRefs = resolveExtraGalleryRefs(
    dataDir,
    req.extraRefGalleryIds,
    composed.refs.map((r) => r.path),
    profile?.maxRefs ?? 6,
  );
  const cloudUploadCount = Math.min(
    3,
    Math.max(0, (profile?.maxRefs ?? 6) - composed.refs.length - extraGalleryRefs.length),
    Array.isArray(req.extraRefDataUrls) ? req.extraRefDataUrls.filter(Boolean).length : 0,
  );
  const cloudUploadPreview = Array.from({ length: cloudUploadCount }, (_, i) => ({
    category: 'upload',
    entryId: `upload-${i + 1}`,
    name: `本地上传参考图 #${i + 1}`,
    note: '临时上传参考图',
  }));
  return {
    backend: 'cloud' as const,
    prompt: composed.prompt,
    stylePreset: stylePreset?.name,
    refs: [
      ...composed.refs.map((r) => ({ category: r.category, entryId: r.entryId, name: r.name, note: r.note })),
      ...extraGalleryRefs.map((g) => ({ category: 'gallery', entryId: g.id, name: g.filename, note: '相册参考图' })),
      ...cloudUploadPreview,
    ],
    outfitNote: composed.outfitNote,
    missing: [...composed.missing, ...styleMissing],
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
  const rawPrompt = cleanStr(req.prompt, 1200);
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
  const count = Math.max(1, Math.min(4, Math.round(Number(req.count ?? 1)) || 1));
  const shouldSendQq = req.sendQq !== undefined
    ? req.sendQq
    : req.source === 'panel'
      ? false
      : settings.qq.mode !== 'off' && settings.qq.autoSend;

  // ── 分支 A：本地 ComfyUI ──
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
      maxRefs: profile.maxRefs ?? 4,
      extraLoras: enrichLorasWithTriggers(dataDir, req.extraLoras, settings.comfyLaunchCommand),
      negative: req.negative,
    });
    if (styleMissing.length) composed.missing.push(...styleMissing);

    // 解析可选图生图底图（相册文件或直接上传的 dataUrl；若档案关闭了图生图重绘则自动跳过）
    let initImage: { bytes: Buffer; filename: string } | undefined;
    let initImageDims: { width: number; height: number } | null = null;
    if (profile.comfyAllowRedraw !== false) {
      if (req.initImageDataUrl) {
        const parsed = parseDataUrlBytes(req.initImageDataUrl);
        if (!parsed) {
          return { ok: false, message: '上传的重绘底图格式无效。', records: [], composedPrompt: composed.prompt, qqNote: '' };
        }
        initImage = parsed;
        initImageDims = sniffImageDims(parsed.bytes);
      } else if (req.sourceFile?.trim()) {
        const hit = findGalleryRecord(dataDir, req.sourceFile.trim());
        if (!hit) {
          return { ok: false, message: `未在相册中找到底图「${req.sourceFile.trim()}」。`, records: [], composedPrompt: composed.prompt, qqNote: '' };
        }
        const absPath = resolveGalleryImagePath(dataDir, hit);
        if (!absPath) {
          return { ok: false, message: `相册图片文件 ${hit.filename} 已不在磁盘上。`, records: [], composedPrompt: composed.prompt, qqNote: '' };
        }
        const rawBytes = readFileSync(absPath);
        initImage = { bytes: rawBytes, filename: hit.filename };
        initImageDims = (hit.width && hit.height)
          ? { width: hit.width, height: hit.height }
          : sniffImageDims(rawBytes);
      }
    }

    const extraGalleryRefs = resolveExtraGalleryRefs(
      dataDir,
      req.extraRefGalleryIds,
      composed.refs.map((r) => r.path),
      profile.maxRefs ?? 4,
    );
    const localRefPaths = [...composed.refs.map((r) => r.path), ...extraGalleryRefs.map((g) => g.path)];

    const customWorkflowGraph = await resolveCustomWorkflowGraph(dataDir, profile);
    const explicitSize = cleanStr(req.size, 32);
    const size = explicitSize
      || (initImage && initImageDims ? fitRedrawSizeFromDims(initImageDims.width, initImageDims.height) : '')
      || profile.size
      || '1024x1024';

    const runCore = async (ctx?: { signal?: AbortSignal; setProgress?: (text: string) => void }) => {
      const localMaxRefs = profile.maxRefs ?? 4;
      const uploadedRefs = materializeExtraRefDataUrls(
        req.extraRefDataUrls,
        Math.max(0, localMaxRefs - localRefPaths.length),
      );
      const effectiveLocalRefPaths = [...localRefPaths, ...uploadedRefs.paths];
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
          customWorkflowGraph,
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
        uploadedRefs.cleanup();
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
            ...(stylePreset ? { stylePreset: stylePreset.name } : {}),
            ...(initImage ? { denoise: req.denoise ?? 0.55 } : {}),
            source: req.source ?? 'tool',
            category: req.galleryCategory ?? 'photo',
          },
          settings.galleryDir || undefined,
        );
        savedItems.push({ record, absPath, bytes: img.bytes, mime: img.mime });
      }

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
      let captured: Awaited<ReturnType<typeof runCore>> | null = null;
      const { job, position, wait } = hooks.queue.enqueue(
        {
          profileId: profile.id,
          profileName: profile.name,
          arch: composed.arch,
          prompt: rawPrompt,
          source: req.source ?? 'tool',
          isRedraw: Boolean(initImage),
        },
        async (qCtx) => {
          captured = await runCore(qCtx);
          return {
            recordIds: captured.savedItems.map((it) => it.record.id),
            filenames: captured.savedItems.map((it) => it.record.filename),
          };
        },
        useAsync
          ? async (outcome) => {
              if (!hooks.onAsyncDone) return;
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
                  meta: { jobId: outcome.job.id, filenames: outcome.result.filenames },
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
  const composed = composeCloudDrawPrompt({
    dataDir,
    library,
    presets,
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
    maxRefs: profile.maxRefs,
    redrawDiscipline: settings.redrawDiscipline,
  });
  if (styleMissing.length) composed.missing.push(...styleMissing);

  const apiKey = resolveProfileApiKey(dataDir, profile.id, profile.apiKeyEnv);
  const size = cleanStr(req.size, 32) || profile.size || '1024x1024';
  const cloudMaxRefs = profile.maxRefs ?? 6;
  const extraGalleryRefs = resolveExtraGalleryRefs(
    dataDir,
    req.extraRefGalleryIds,
    composed.refs.map((r) => r.path),
    cloudMaxRefs,
  );
  const baseCloudRefPaths = [...composed.refs.map((r) => r.path), ...extraGalleryRefs.map((g) => g.path)];
  const runCloudCore = async () => {
    const uploadedCloudRefs = materializeExtraRefDataUrls(
      req.extraRefDataUrls,
      Math.max(0, cloudMaxRefs - baseCloudRefPaths.length),
    );
    const cloudRefPaths = [...baseCloudRefPaths, ...uploadedCloudRefs.paths];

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
      uploadedCloudRefs.cleanup();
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
          ...(stylePreset ? { stylePreset: stylePreset.name } : {}),
          source: req.source ?? 'tool',
          category: req.galleryCategory ?? 'photo',
        },
        settings.galleryDir || undefined,
      );
      savedItems.push({ record, absPath, bytes: img.bytes, mime: img.mime });
    }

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
          meta: { jobId, backend: 'cloud', filenames: res.savedItems.map((it) => it.record.filename) },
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
      desc: cleanStr(input.desc, 600) || rec.prompt.slice(0, 300),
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

  if (action === 'keywords') {
    const base = formatPresetsSummary(readStudioPresets(dataDir));
    const styles = readImggenSettings(dataDir).stylePresets ?? [];
    if (styles.length === 0) return base;
    const styleLines = styles.map((s) => {
      const archs = Object.keys(s.loras ?? {});
      const archTag = archs.length ? ` [本地架构: ${archs.join('/')}]` : '';
      const note = s.note ? ` — ${s.note}` : '';
      return `- ${s.name}${archTag}${note}`;
    });
    return `${base}\n\n【可用画风快捷包（draw 时传 style="画风名" 自动联动对应架构画风 LoRA 与权重）】\n${styleLines.join('\n')}`;
  }

  if (action === 'profiles') {
    const settings = readImggenSettings(dataDir);
    const lines = ['【生图工坊后端档案】'];
    for (const p of settings.profiles) {
      const mark = p.id === settings.activeProfileId ? '（当前）' : '';
      const sizeText = `默认尺寸 ${p.size || '1024x1024'}`;
      const desc = p.backend === 'cloud'
        ? `云端 ${p.model || '未填模型'}，${sizeText}`
        : `本地 ComfyUI · ${comfyArchLabel(p.comfyArch)}，${sizeText}（写词：${resolveLocalPromptGuide(p)}）`;
      lines.push(`- ${p.name} [id=${p.id}]${mark}：${desc}`);
    }
    if ((settings.stylePresets ?? []).length > 0) {
      lines.push(`可用画风快捷包：${settings.stylePresets.map((s) => s.name).join('、')}（draw 时传 style="画风名" 即可一键叠加）。`);
    }
    lines.push('提示：以上所有云端与本地档案均可在 companion_draw 中通过 size 参数（如 16:9 / 3:4 / 9:16 / 1920x1080 / 横版 / 竖版）按次覆盖画幅。');
    lines.push(`提示（本地直写档案如 Krea2/MOSS/Anima/SDXL）：${DIRECT_OUTFIT_GUIDE}`);
    return lines.join('\n');
  }

  if (action === 'use_profile') {
    const target = cleanStr(args.profile ?? args.profileId, 48);
    if (!target) return '切换档案需要提供 profile（档案 ID 或名称）。';
    const settings = readImggenSettings(dataDir);
    const hit = settings.profiles.find((p) => p.id === target || p.name === target);
    if (!hit) return `未找到生图档案「${target}」，可先用 action="profiles" 查看清单。`;
    writeImggenSettings(dataDir, { ...settings, activeProfileId: hit.id });
    if (hit.backend === 'comfyui') {
      const outfitTip = resolveLocalPromptMode(hit) === 'direct' ? ` ${DIRECT_OUTFIT_GUIDE}` : '';
      return `已切换生图档案为「${hit.name}」（本地 ComfyUI · ${comfyArchLabel(hit.comfyArch)}）。写词要求：${resolveLocalPromptGuide(hit)}（人物与服饰 LoRA 及激活词会自动联动）。${outfitTip}`;
    }
    return `已切换生图档案为「${hit.name}」（云端 ${hit.model}）。`;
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

  if (action === 'loras') {
    const settings = readImggenSettings(dataDir);
    const profile = pickProfile(settings, cleanStr(args.profile ?? args.profileId, 48) || undefined);
    const comfyProfile = profile.backend === 'comfyui'
      ? profile
      : settings.profiles.find((p) => p.backend === 'comfyui');
    const url = comfyProfile?.comfyUrl || 'http://127.0.0.1:8188';
    const arch = comfyProfile ? normalizeComfyArch(comfyProfile.comfyArch) : 'custom';
    const probe = await probeComfyServer(url);
    if (!probe.online) return `本机 ComfyUI 未在线（${url}），无法读取 LoRA 列表。`;
    const matched = probe.loras.filter((file) => {
      const a = inferLoraArchFromName(file);
      return !a || arch === 'custom' || a === arch;
    });
    const list = (matched.length ? matched : probe.loras).slice(0, 35);
    const metaMap = resolveLoraTriggersBatch(dataDir, list, settings.comfyLaunchCommand);
    return [
      `【本机 ComfyUI 可用 LoRA（当前匹配架构：${comfyArchLabel(arch)}，共 ${list.length}/${probe.loras.length} 个）】`,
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
    ].join('\n');
  }

  if (action === 'list') {
    const limit = Math.max(1, Math.min(30, Math.round(Number(args.limit ?? 10)) || 10));
    const records = readGalleryRecords(dataDir)
      .filter((r) => !r.category || r.category === 'photo')
      .slice(0, limit);
    if (records.length === 0) return '工坊相册里还没有生成过常规照片。';
    const lines = [`【工坊相册 · 最近 ${records.length} 张】`];
    for (const r of records) {
      const tags = [r.outfits.length ? `穿着:${r.outfits.join('/')}` : '', r.scene ? `场景:${r.scene}` : ''].filter(Boolean);
      lines.push(`- ${r.filename}（${r.date}${tags.length ? ` · ${tags.join(' ')}` : ''}）：${r.prompt.slice(0, 50)}`);
    }
    return lines.join('\n');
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
      ? (cleanStr(args.source_file ?? args.file, 120) || readGalleryRecords(dataDir)[0]?.filename || '')
      : cleanStr(args.source_file, 120) || undefined;
    if (action === 'redraw' && !sourceFile) {
      return { text: '相册里还没有可供重绘的底图。', failed: true };
    }
    const parsedOutfits = cleanStrArr(args.outfits);
    // 区分「省略不传 outfits（自动沿用衣柜此刻穿着）」与「显式传 outfits: [] / "" 或 auto_wardrobe: false（本次自由穿搭，不套衣柜服装）」
    const explicitFreeOutfit = args.auto_wardrobe === false
      || args.autoWardrobe === false
      || (Array.isArray(args.outfits) && parsedOutfits.length === 0)
      || (typeof args.outfits === 'string' && args.outfits.trim() === '');
    const res = await executeStudioDraw(
      dataDir,
      {
        prompt: cleanStr(args.prompt, 1200),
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
        size: cleanStr(args.size, 32) || undefined,
        count: typeof args.count === 'number' ? args.count : undefined,
        extraLoras: parseExtraLoras(args.loras),
        negative: cleanStr(args.negative, 600) || undefined,
        seed: typeof args.seed === 'number' ? args.seed : undefined,
        denoise: typeof args.denoise === 'number' ? args.denoise : undefined,
        sourceFile,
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
