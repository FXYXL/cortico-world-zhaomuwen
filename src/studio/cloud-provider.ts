/**
 * 云端多协议生图适配引擎：
 * - 覆盖火山方舟 Seedream、OpenAI GPT Image、OpenAI 兼容中转站（images 与 chat 多模态）、
 *   Google Gemini 原生、阿里百炼 DashScope、硅基流动、异步任务接口，以及完全自定义 JSON 模板；
 * - 所有响应统一归一化为原始图片字节 + 魔数扩展名。
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { promisify } from 'node:util';
import { sniffStudioImage } from './library.ts';
import type { CloudRefMode, CloudRequestStyle, StudioProfile } from './imggen-types.ts';

const execFileAsync = promisify(execFile);

export class StudioGenError extends Error {}

export interface CloudGenImage {
  bytes: Buffer;
  ext: string;
  mime: string;
}

export interface CloudGenInput {
  profile: StudioProfile;
  apiKey: string;
  prompt: string;
  size?: string;
  count?: number;
  refPaths?: string[];
  /** 是否在内存中轻压大参考图（不修改磁盘原图）。 */
  compressRefs?: boolean;
  /** 轻压长边上限像素（默认 1280）。 */
  compressRefMaxEdge?: number;
  signal?: AbortSignal;
}

interface RefFile {
  path: string;
  uploadName: string;
  bytes: Buffer;
  mime: string;
  dataUri: string;
}

interface ProviderCap {
  ref: Exclude<CloudRefMode, 'auto'>;
  sizeSep: 'x' | '*' | null;
  defaultModel?: string;
}

const MAX_JSON_BYTES = 12 * 1024 * 1024;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_REF_BYTES = 8 * 1024 * 1024;
const COMPRESS_TRIGGER_BYTES = 500 * 1024;
const COMPRESSED_REF_CACHE_MAX = 32;
const CLOUD_MIN_AREA = 921600;

const COMPRESSED_REF_CACHE = new Map<string, { bytes: Buffer; mime: string }>();

function probeRefDimensions(buf: Buffer): { w: number; h: number } | null {
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50) {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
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
        return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      }
      i += 2 + len;
    }
  }
  return null;
}

/**
 * 在内存中轻压图片为高质量 JPEG（Windows 使用内置 .NET System.Drawing Bicubic + JPEG）；
 * 绝不修改磁盘原图，任何异常或体积未缩小均安全回退原图。
 */
export async function compressImageFileToJpeg(
  filePath: string,
  origBytes: Buffer,
  origMime: string,
  opts: { maxEdge: number; quality?: number; minBytes?: number; cacheKey?: string },
): Promise<{ bytes: Buffer; mime: string; compressed: boolean }> {
  const safeEdge = Math.max(512, Math.min(2048, Math.round(opts.maxEdge) || 960));
  const safeQuality = Math.max(60, Math.min(95, Math.round(opts.quality ?? 82)));
  const minBytes = Math.max(16 * 1024, Math.round(opts.minBytes ?? 100 * 1024));
  const dims = probeRefDimensions(origBytes);
  const exceedsSize = origBytes.length > minBytes;
  const exceedsDim = Boolean(dims && Math.max(dims.w, dims.h) > safeEdge);
  if (!exceedsSize && !exceedsDim) {
    return { bytes: origBytes, mime: origMime, compressed: false };
  }
  if (process.platform !== 'win32' || origMime === 'image/webp') {
    return { bytes: origBytes, mime: origMime, compressed: false };
  }

  const cacheKey = opts.cacheKey;
  if (cacheKey) {
    const cached = COMPRESSED_REF_CACHE.get(cacheKey);
    if (cached) {
      return { bytes: cached.bytes, mime: cached.mime, compressed: true };
    }
  }

  // 通过环境变量传路径、长边上限与 JPEG 质量，完全规避命令行注入或中文路径转义问题
  const scriptWithEnv = [
    'Add-Type -AssemblyName System.Drawing',
    '$src = $env:CW_REF_SRC',
    '$maxEdge = [int]$env:CW_REF_MAX_EDGE',
    '$quality = [long]$env:CW_REF_QUALITY',
    '$img = [System.Drawing.Image]::FromFile($src)',
    'try {',
    '  $w = $img.Width; $h = $img.Height',
    '  $scale = [Math]::Min(1.0, $maxEdge / [double][Math]::Max($w, $h))',
    '  $nw = [Math]::Max(1, [int][Math]::Round($w * $scale))',
    '  $nh = [Math]::Max(1, [int][Math]::Round($h * $scale))',
    '  $bmp = New-Object System.Drawing.Bitmap($nw, $nh)',
    '  try {',
    '    $g = [System.Drawing.Graphics]::FromImage($bmp)',
    '    try {',
    '      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic',
    '      $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality',
    '      $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality',
    '      $g.Clear([System.Drawing.Color]::White)',
    '      $g.DrawImage($img, 0, 0, $nw, $nh)',
    '    } finally { $g.Dispose() }',
    '    $ms = New-Object System.IO.MemoryStream',
    '    try {',
    '      $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" } | Select-Object -First 1',
    '      $ep = New-Object System.Drawing.Imaging.EncoderParameters(1)',
    '      $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, $quality)',
    '      $bmp.Save($ms, $codec, $ep)',
    '      [Console]::Out.Write([Convert]::ToBase64String($ms.ToArray()))',
    '    } finally { $ms.Dispose() }',
    '  } finally { $bmp.Dispose() }',
    '} finally { $img.Dispose() }',
  ].join('\n');

  try {
    const encodedEnvScript = Buffer.from(scriptWithEnv, 'utf16le').toString('base64');
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encodedEnvScript],
      {
        timeout: 12_000,
        maxBuffer: 12 * 1024 * 1024,
        windowsHide: true,
        env: {
          ...process.env,
          CW_REF_SRC: filePath,
          CW_REF_MAX_EDGE: String(safeEdge),
          CW_REF_QUALITY: String(safeQuality),
        },
      },
    );
    const b64 = String(stdout ?? '').trim();
    if (!b64) return { bytes: origBytes, mime: origMime, compressed: false };
    const outBuf = Buffer.from(b64, 'base64');
    const sniffed = sniffStudioImage(outBuf);
    if (!sniffed || outBuf.length >= origBytes.length) {
      return { bytes: origBytes, mime: origMime, compressed: false };
    }
    if (cacheKey) {
      if (COMPRESSED_REF_CACHE.size >= COMPRESSED_REF_CACHE_MAX) {
        const oldest = COMPRESSED_REF_CACHE.keys().next().value;
        if (oldest) COMPRESSED_REF_CACHE.delete(oldest);
      }
      COMPRESSED_REF_CACHE.set(cacheKey, { bytes: outBuf, mime: sniffed.mime });
    }
    return { bytes: outBuf, mime: sniffed.mime, compressed: true };
  } catch {
    return { bytes: origBytes, mime: origMime, compressed: false };
  }
}

/**
 * 在内存中轻压大参考图（Windows 使用内置 .NET System.Drawing 高质量 Bicubic + JPEG Q88）；
 * 绝不修改本地素材库原图，任何异常均安全回退原图。
 */
async function maybeCompressRefImage(
  filePath: string,
  origBytes: Buffer,
  origMime: string,
  mtimeMs: number,
  maxEdge: number,
): Promise<{ bytes: Buffer; mime: string; compressed: boolean }> {
  const safeEdge = Math.max(768, Math.min(2048, Math.round(maxEdge) || 1280));
  return compressImageFileToJpeg(filePath, origBytes, origMime, {
    maxEdge: safeEdge,
    quality: 88,
    minBytes: COMPRESS_TRIGGER_BYTES,
    cacheKey: `${filePath}|${mtimeMs}|${origBytes.length}|${safeEdge}`,
  });
}

const ENDPOINT_ALIASES: Record<string, string> = {
  ark: 'https://ark.cn-beijing.volces.com/api/v3',
  volces: 'https://ark.cn-beijing.volces.com/api/v3',
  火山: 'https://ark.cn-beijing.volces.com/api/v3',
  方舟: 'https://ark.cn-beijing.volces.com/api/v3',
  openai: 'https://api.openai.com/v1',
  gpt: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  dashscope: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  bailian: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  百炼: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  siliconflow: 'https://api.siliconflow.cn/v1',
  硅基流动: 'https://api.siliconflow.cn/v1',
};

const PROVIDER_CAPS: Array<{ match: RegExp; cap: ProviderCap }> = [
  {
    match: /volces\.com|ark\.cn-/i,
    cap: { ref: 'json', sizeSep: 'x', defaultModel: 'doubao-seedream-4-0-250828' },
  },
  {
    match: /dashscope\.aliyuncs\.com|maas\.aliyuncs\.com|compatible-mode/i,
    cap: { ref: 'json', sizeSep: '*' },
  },
  {
    match: /siliconflow/i,
    cap: { ref: 'json', sizeSep: null },
  },
];

export function expandCloudEndpoint(raw: string): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  return ENDPOINT_ALIASES[s.toLowerCase()] ?? s;
}

function providerCapFor(endpoint: string): ProviderCap | null {
  const url = expandCloudEndpoint(endpoint);
  return PROVIDER_CAPS.find((p) => p.match.test(url))?.cap ?? null;
}

export function resolveCloudStyle(profile: StudioProfile): Exclude<CloudRequestStyle, 'auto'> {
  if (profile.requestStyle && profile.requestStyle !== 'auto') {
    return profile.requestStyle;
  }
  const url = expandCloudEndpoint(profile.endpoint).toLowerCase();
  const model = String(profile.model ?? '').toLowerCase();
  if (/\/chat\/completions(\?|$)/.test(url)) return 'chat';
  if (url.includes('generativelanguage') || url.includes(':generatecontent') || model.startsWith('gemini')) {
    return 'gemini';
  }
  if (/\/tasks(\/|\?|$)/.test(url) || url.includes('65535')) return 'task';
  if (url.includes('siliconflow') || model.includes('kolors')) return 'siliconflow';
  return 'openai';
}

export function resolveCloudUrls(rawEndpoint: string): { generate: string; edits: string | null; chat: string } {
  const input = expandCloudEndpoint(rawEndpoint);
  if (!input) return { generate: '', edits: null, chat: '' };
  const qIdx = input.indexOf('?');
  const path = (qIdx >= 0 ? input.slice(0, qIdx) : input).replace(/\/+$/, '');
  const query = qIdx >= 0 ? input.slice(qIdx) : '';
  const withQ = (u: string) => u + query;

  if (/\/chat\/completions$/i.test(path)) {
    const base = path.replace(/\/chat\/completions$/i, '');
    return {
      generate: withQ(base + '/images/generations'),
      edits: withQ(base + '/images/edits'),
      chat: withQ(path),
    };
  }
  if (/\/images\/edits$/i.test(path)) {
    const base = path.replace(/\/images\/edits$/i, '');
    return {
      generate: withQ(base + '/images/generations'),
      edits: withQ(path),
      chat: withQ(base + '/chat/completions'),
    };
  }
  if (/\/images\/generations$/i.test(path)) {
    const base = path.replace(/\/images\/generations$/i, '');
    return {
      generate: withQ(path),
      edits: withQ(base + '/images/edits'),
      chat: withQ(base + '/chat/completions'),
    };
  }
  if (/\/images$/i.test(path)) {
    const base = path.replace(/\/images$/i, '');
    return {
      generate: withQ(path + '/generations'),
      edits: withQ(path + '/edits'),
      chat: withQ(base + '/chat/completions'),
    };
  }
  if (/\/compatible-mode\/v\d+$/i.test(path)) {
    return {
      generate: withQ(path + '/images/generations'),
      edits: null,
      chat: withQ(path + '/chat/completions'),
    };
  }
  const host = (path.match(/^https?:\/\/[^/]+/i) ?? [''])[0];
  if (/maas\.aliyuncs\.com$|dashscope\.aliyuncs\.com$/i.test(host)) {
    return {
      generate: withQ(host + '/compatible-mode/v1/images/generations'),
      edits: null,
      chat: withQ(host + '/compatible-mode/v1/chat/completions'),
    };
  }
  if (/\/(v\d+[a-z0-9]*|openai|api)$/i.test(path)) {
    return {
      generate: withQ(path + '/images/generations'),
      edits: withQ(path + '/images/edits'),
      chat: withQ(path + '/chat/completions'),
    };
  }
  if (host && host === path) {
    return {
      generate: withQ(path + '/v1/images/generations'),
      edits: withQ(path + '/v1/images/edits'),
      chat: withQ(path + '/v1/chat/completions'),
    };
  }
  return {
    generate: withQ(path),
    edits: null,
    chat: withQ(path),
  };
}

function baseOfEndpoint(rawEndpoint: string): string {
  const gen = resolveCloudUrls(rawEndpoint).generate;
  return gen.replace(/\/(images\/(generations|edits)|chat\/completions)$/i, '').replace(/\/+$/, '');
}

function ensureMinArea(size: string, isVolces: boolean): string {
  const raw = String(size ?? '').trim();
  if (!isVolces) return raw;
  const m = /^(\d+)\s*[x×*]\s*(\d+)$/i.exec(raw);
  if (!m) return raw;
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!w || !h || w * h >= CLOUD_MIN_AREA) return `${w}x${h}`;
  const k = Math.sqrt(CLOUD_MIN_AREA / (w * h));
  const q = (n: number) => Math.max(256, Math.round((n * k) / 64) * 64);
  return `${q(w)}x${q(h)}`;
}

function normalizeSize(size: string, cap: ProviderCap | null): string {
  const raw = String(size ?? '').trim();
  if (!raw || !cap?.sizeSep) return raw;
  if (cap.sizeSep === '*') return raw.replace(/[x×*]/gi, '*');
  return raw.replace(/[*×]/g, 'x');
}

const VOLCES_RATIO_MAP: Record<string, string> = {
  '16:9': '1920x1080',
  '9:16': '1080x1920',
  '4:3': '1664x1248',
  '3:4': '1248x1664',
  '3:2': '1800x1200',
  '2:3': '1200x1800',
  '1:1': '1440x1440',
};

const STANDARD_RATIO_MAP: Record<string, string> = {
  '16:9': '1344x768',
  '9:16': '768x1344',
  '4:3': '1152x896',
  '3:4': '896x1152',
  '3:2': '1216x832',
  '2:3': '832x1216',
  '1:1': '1024x1024',
};

const GEMINI_ASPECT_RATIOS: Array<{ label: string; value: number }> = [
  { label: '1:1', value: 1 },
  { label: '4:3', value: 4 / 3 },
  { label: '3:4', value: 3 / 4 },
  { label: '3:2', value: 3 / 2 },
  { label: '2:3', value: 2 / 3 },
  { label: '16:9', value: 16 / 9 },
  { label: '9:16', value: 9 / 16 },
];

function normalizeSizeAlias(raw: string): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^(横|横版|横图|横向|宽屏|landscape|wide)$/i.test(s)) return '16:9';
  if (/^(竖|竖版|竖图|竖向|手机壁纸|portrait|vertical)$/i.test(s)) return '9:16';
  if (/^(方|方图|正方形|头像|square)$/i.test(s)) return '1:1';
  return s;
}

function parseDimsOrRatio(raw: string): { kind: 'px' | 'ratio'; w: number; h: number } | null {
  const px = /^(\d+)\s*[x×*]\s*(\d+)$/i.exec(raw);
  if (px) {
    const w = Number(px[1]);
    const h = Number(px[2]);
    if (w > 0 && h > 0) return { kind: 'px', w, h };
  }
  const rt = /^(\d+(?:\.\d+)?)\s*[:：]\s*(\d+(?:\.\d+)?)$/.exec(raw);
  if (rt) {
    const w = Number(rt[1]);
    const h = Number(rt[2]);
    if (w > 0 && h > 0) return { kind: 'ratio', w, h };
  }
  return null;
}

function ratioToPixels(rw: number, rh: number, targetArea: number, step = 64): string {
  const scale = Math.sqrt(targetArea / (rw * rh));
  const q = (n: number) => Math.max(256, Math.round((n * scale) / step) * step);
  return `${q(rw)}x${q(rh)}`;
}

/**
 * 将用户或模型传入的尺寸/比例/口语（如 16:9、3:4、横版、1920x1080）
 * 自动适配为目标云端服务商与协议支持的合法尺寸参数。
 */
export function resolveCloudSize(
  rawSize: string,
  profile: StudioProfile,
  style: Exclude<CloudRequestStyle, 'auto'>,
): string {
  const aliased = normalizeSizeAlias(rawSize);
  if (!aliased) return '';

  const model = String(profile.model ?? '').trim();
  const isGptImage = /gpt-image/i.test(model);
  if (/^auto$/i.test(aliased)) {
    return isGptImage ? 'auto' : '';
  }

  const parsed = parseDimsOrRatio(aliased);

  // 1. Google Gemini 原生：只接收标准比例字符串（aspectRatio）
  if (style === 'gemini') {
    if (!parsed) return aliased;
    if (parsed.kind === 'ratio') {
      const exactKey = `${parsed.w}:${parsed.h}`;
      if (GEMINI_ASPECT_RATIOS.some((r) => r.label === exactKey)) return exactKey;
    }
    const target = parsed.w / parsed.h;
    let best = GEMINI_ASPECT_RATIOS[0];
    let minDiff = Math.abs(target - best.value);
    for (const item of GEMINI_ASPECT_RATIOS) {
      const diff = Math.abs(target - item.value);
      if (diff < minDiff) {
        minDiff = diff;
        best = item;
      }
    }
    return best.label;
  }

  // 2. OpenAI gpt-image-*（含中转站 /images/edits）：严格吸附到官方合法尺寸集合
  if (isGptImage) {
    if (!parsed) return aliased;
    if (parsed.kind === 'px') {
      const exact = `${parsed.w}x${parsed.h}`;
      if (exact === '1024x1024' || exact === '1536x1024' || exact === '1024x1536') return exact;
    }
    const ratio = parsed.w / parsed.h;
    if (ratio > 1.15) return '1536x1024';
    if (ratio < 0.87) return '1024x1536';
    return '1024x1024';
  }

  const cap = providerCapFor(profile.endpoint);
  const isVolces = /volces\.com|ark\.cn-/i.test(expandCloudEndpoint(profile.endpoint));

  // 3. 火山方舟 Seedream：支持 2K/4K 字面量，比例自动换算为高清晰像素，像素保证满足最小面积
  if (isVolces) {
    if (!parsed) return aliased;
    if (parsed.kind === 'ratio') {
      const key = `${parsed.w}:${parsed.h}`;
      const mapped = VOLCES_RATIO_MAP[key] ?? ratioToPixels(parsed.w, parsed.h, 2073600, 64);
      return normalizeSize(ensureMinArea(mapped, true), cap);
    }
    return normalizeSize(ensureMinArea(`${parsed.w}x${parsed.h}`, true), cap);
  }

  // 4. 通用 OpenAI / SiliconFlow / 百炼 / 异步任务：比例换算为标准像素并适配分隔符
  if (!parsed) return normalizeSize(aliased, cap);
  if (parsed.kind === 'ratio') {
    const key = `${parsed.w}:${parsed.h}`;
    const mapped = STANDARD_RATIO_MAP[key] ?? ratioToPixels(parsed.w, parsed.h, 1024 * 1024, 64);
    return normalizeSize(mapped, cap);
  }
  return normalizeSize(`${parsed.w}x${parsed.h}`, cap);
}

function parseJsonSafe(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function parseExtraHeaders(raw: string): Record<string, string> {
  const s = String(raw ?? '').trim();
  if (!s) return {};
  const parsed = parseJsonSafe(s);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new StudioGenError('「自定义请求头」不是合法的 JSON 对象。');
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    const key = k.trim();
    if (!key) continue;
    out[key] = String(v ?? '');
  }
  return out;
}

function brief(text: string, max = 260): string {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max) + '…' : s;
}

function stripDataUri(s: string): string {
  const idx = s.indexOf('base64,');
  return idx >= 0 ? s.slice(idx + 7) : s;
}

function withTimeout(timeoutMs: number, signal?: AbortSignal): AbortSignal {
  const list: AbortSignal[] = [AbortSignal.timeout(timeoutMs)];
  if (signal) list.push(signal);
  return AbortSignal.any(list);
}

function explainNetError(err: unknown, timeoutMs: number, url: string): StudioGenError {
  const e = err as Error & { cause?: { code?: string; message?: string } };
  if (e?.name === 'TimeoutError') {
    return new StudioGenError(`云端接口超时（超过 ${Math.round(timeoutMs / 1000)} 秒未返回）。`);
  }
  if (e?.name === 'AbortError') {
    return new StudioGenError('生图请求已取消。');
  }
  const code = e?.cause?.code || '';
  const map: Record<string, string> = {
    ENOTFOUND: '域名无法解析（请检查地址或网络）',
    ECONNREFUSED: '连接被拒绝（请检查地址或端口）',
    ECONNRESET: '连接被重置（网络抖动或代理中断）',
    ETIMEDOUT: '连接超时',
    UND_ERR_CONNECT_TIMEOUT: '连接超时',
    UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'TLS 证书校验失败',
  };
  const reason = (code && map[code]) || e?.cause?.message || e?.message || '未知网络错误';
  return new StudioGenError(`连不上接口（${url}）：${reason}`);
}

async function readLimited(res: Response, maxBytes: number): Promise<Buffer> {
  const reader = res.body?.getReader();
  if (!reader) return Buffer.from(await res.arrayBuffer());
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new StudioGenError(`响应体积超过上限（${Math.round(maxBytes / 1024 / 1024)}MB）。`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ ok: boolean; status: number; text: string }> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: withTimeout(timeoutMs, signal),
    });
  } catch (err) {
    throw explainNetError(err, timeoutMs, url);
  }
  const buf = await readLimited(res, MAX_JSON_BYTES);
  return { ok: res.ok, status: res.status, text: buf.toString('utf8') };
}

async function postForm(
  url: string,
  headers: Record<string, string>,
  form: FormData,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ ok: boolean; status: number; text: string }> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: form,
      signal: withTimeout(timeoutMs, signal),
    });
  } catch (err) {
    throw explainNetError(err, timeoutMs, url);
  }
  const buf = await readLimited(res, MAX_JSON_BYTES);
  return { ok: res.ok, status: res.status, text: buf.toString('utf8') };
}

async function fetchImageUrl(url: string, timeoutMs: number, signal?: AbortSignal): Promise<Buffer> {
  let res: Response;
  try {
    res = await fetch(url, { signal: withTimeout(timeoutMs, signal) });
  } catch (err) {
    throw explainNetError(err, timeoutMs, url);
  }
  if (!res.ok) {
    throw new StudioGenError(`下载结果图片失败（HTTP ${res.status}）。`);
  }
  return readLimited(res, MAX_IMAGE_BYTES);
}

async function readRefFiles(
  paths: readonly string[],
  opts: { compressRefs: boolean; maxEdge: number },
): Promise<{ refs: RefFile[]; skipped: string[] }> {
  const refs: RefFile[] = [];
  const skipped: string[] = [];
  for (const p of paths) {
    const clean = String(p ?? '').trim();
    if (!clean) continue;
    try {
      if (!existsSync(clean) || !statSync(clean).isFile()) {
        skipped.push(`${basename(clean)}（文件不存在）`);
        continue;
      }
      const st = statSync(clean);
      if (st.size <= 0 || st.size > MAX_REF_BYTES) {
        skipped.push(`${basename(clean)}（体积超 8MB 或为空）`);
        continue;
      }
      const rawBytes = readFileSync(clean);
      const sniffed = sniffStudioImage(rawBytes);
      if (!sniffed) {
        skipped.push(`${basename(clean)}（不支持的图片格式）`);
        continue;
      }
      const processed = opts.compressRefs
        ? await maybeCompressRefImage(clean, rawBytes, sniffed.mime, st.mtimeMs, opts.maxEdge)
        : { bytes: rawBytes, mime: sniffed.mime, compressed: false };
      const origName = basename(clean) || 'ref.png';
      const uploadName = processed.compressed
        ? `${basename(origName, extname(origName)) || 'ref'}.jpg`
        : origName;
      refs.push({
        path: clean,
        uploadName,
        bytes: processed.bytes,
        mime: processed.mime,
        dataUri: `data:${processed.mime};base64,${processed.bytes.toString('base64')}`,
      });
    } catch (err) {
      skipped.push(`${basename(clean)}（${err instanceof Error ? err.message : String(err)}）`);
    }
  }
  return { refs, skipped };
}

/** 从任意 JSON 响应或 markdown 文本中提取候选图片（base64 或 URL）。 */
function extractCandidates(json: unknown): Array<{ b64?: string; url?: string }> {
  const out: Array<{ b64?: string; url?: string }> = [];
  const seen = new Set<unknown>();
  const seenText = new Set<string>();

  const pushB64 = (raw: string) => {
    const clean = stripDataUri(raw).trim();
    if (clean.length < 64 || seenText.has(clean.slice(0, 64))) return;
    seenText.add(clean.slice(0, 64));
    out.push({ b64: clean });
  };

  const pushUrl = (raw: string) => {
    const clean = raw.trim();
    if (!/^https?:\/\//i.test(clean) || seenText.has(clean)) return;
    seenText.add(clean);
    out.push({ url: clean });
  };

  const scanStringForImages = (s: string) => {
    for (const m of s.matchAll(/data:image\/(?:png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]{64,})/gi)) {
      pushB64(m[1].replace(/\s+/g, ''));
    }
    for (const m of s.matchAll(/!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/gi)) {
      pushUrl(m[1]);
    }
  };

  const walk = (node: unknown) => {
    if (!node) return;
    if (typeof node === 'string') {
      scanStringForImages(node);
      return;
    }
    if (typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const r = node as Record<string, unknown>;
    // Gemini inlineData / inline_data
    const inline = (r.inlineData ?? r.inline_data) as Record<string, unknown> | undefined;
    if (inline && typeof inline.data === 'string') {
      pushB64(inline.data);
    }
    const b64Raw = [r.b64_json, r.b64, r.base64, r.image_base64, r.imageBase64].find(
      (v) => typeof v === 'string' && v.length > 64,
    );
    if (typeof b64Raw === 'string') pushB64(b64Raw);
    const urlRaw = [r.url, r.image_url, r.imageUrl, r.imageURL].find(
      (v) => typeof v === 'string' && /^https?:\/\//i.test(v),
    );
    if (typeof urlRaw === 'string') pushUrl(urlRaw);

    for (const v of Object.values(r)) walk(v);
  };

  walk(json);
  return out;
}

async function collectImagesFromText(
  text: string,
  count: number,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<CloudGenImage[]> {
  const json = parseJsonSafe(text);
  if (!json) {
    throw new StudioGenError(`接口返回的不是合法 JSON：${brief(text)}`);
  }
  const candidates = extractCandidates(json);
  if (candidates.length === 0) {
    throw new StudioGenError(`接口没有返回图片（可能触发风控、模型不支持出图或参数不兼容）：${brief(text)}`);
  }
  const out: CloudGenImage[] = [];
  for (const c of candidates) {
    if (out.length >= count) break;
    try {
      const bytes = c.b64 ? Buffer.from(c.b64, 'base64') : await fetchImageUrl(c.url!, timeoutMs, signal);
      const sniffed = sniffStudioImage(bytes);
      if (!sniffed || bytes.length > MAX_IMAGE_BYTES) continue;
      out.push({ bytes, ext: sniffed.ext, mime: sniffed.mime });
    } catch (err) {
      if (err instanceof StudioGenError && /取消|超时/.test(err.message)) throw err;
    }
  }
  if (out.length === 0) {
    throw new StudioGenError('接口返回了结果，但图片解码或下载失败（可能是外链不可达或格式不受支持）。');
  }
  return out;
}

function buildStandardBody(
  profile: StudioProfile,
  style: Exclude<CloudRequestStyle, 'auto'>,
  prompt: string,
  size: string,
  count: number,
  refs: RefFile[],
): Record<string, unknown> {
  const extra = String(profile.extraBody ?? '').trim();
  if (style === 'template') {
    if (!extra) {
      throw new StudioGenError('自定义模板（template）模式下，「额外请求参数 / 请求模板」不能为空。');
    }
    const filled = extra
      .replace(/\{\{prompt\}\}/g, JSON.stringify(prompt).slice(1, -1))
      .replace(/\{\{size\}\}/g, size)
      .replace(/\{\{n\}\}/g, String(count))
      .replace(/\{\{model\}\}/g, profile.model)
      .replace(/\{\{refs_json\}\}/g, JSON.stringify(refs.map((r) => r.dataUri)));
    const parsed = parseJsonSafe(filled);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new StudioGenError('template 模板替换后不是合法 JSON 对象，请检查语法。');
    }
    return parsed as Record<string, unknown>;
  }

  const cap = providerCapFor(profile.endpoint);
  const safeSize = resolveCloudSize(size, profile, style);

  let body: Record<string, unknown>;
  if (style === 'siliconflow') {
    body = {
      model: profile.model,
      prompt,
      image_size: safeSize || '1024x1024',
      batch_size: count,
    };
  } else {
    body = {
      model: profile.model.trim() || cap?.defaultModel || '',
      prompt,
      n: count,
      ...(safeSize ? { size: safeSize } : {}),
      response_format: 'b64_json',
      ...(profile.watermark === false ? { watermark: false } : {}),
    };
  }

  if (extra) {
    const parsed = parseJsonSafe(extra);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new StudioGenError('「额外请求参数」不是合法的 JSON 对象。');
    }
    Object.assign(body, parsed as Record<string, unknown>);
  }
  return body;
}

function decideRefMode(profile: StudioProfile, style: Exclude<CloudRequestStyle, 'auto'>): Exclude<CloudRefMode, 'auto'> {
  if (profile.refMode && profile.refMode !== 'auto') return profile.refMode;
  if (style === 'gemini' || style === 'task' || style === 'chat') return 'json';
  const cap = providerCapFor(profile.endpoint);
  if (cap) return cap.ref;
  if (style === 'openai') {
    return resolveCloudUrls(profile.endpoint).edits ? 'edits' : 'json';
  }
  return 'json';
}

function isHtmlBody(text: string): boolean {
  const head = String(text ?? '').trimStart().slice(0, 120).toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html');
}

export function formatCloudHttpError(url: string, status: number, text: string, isEdits = false): string {
  const html = isHtmlBody(text);
  if (status === 524) {
    return `中转站 / Cloudflare 网关超时（HTTP 524，${url}）：上游出图超过约 100 秒被 Cloudflare 提前断开。建议开启「云端发图前轻压参考图」、减少参考图张数、调小分辨率或稍后重试。`;
  }
  if (status === 504) {
    return `网关等待超时（HTTP 504，${url}）：上游生图耗时过长未及时返回，建议减少参考图张数或稍后重试。`;
  }
  if (status === 502 || status === 503) {
    return `上游服务暂不可用（HTTP ${status}，${url}）：中转站或上游节点当前繁忙或波动，请稍后重试。`;
  }
  if (status === 429) {
    return `触发限流或并发上限（HTTP 429，${url}）：请稍等几秒再试${html ? '' : `。返回：${brief(text)}`}`;
  }
  if (status === 413) {
    return `上传内容过大（HTTP 413，${url}）：参考图总体积超出接口限制，请开启「云端发图前轻压参考图」或减少参考图数量。`;
  }
  if (status === 401 || status === 403) {
    return `鉴权失败（HTTP ${status}，${url}）：请检查当前档案的 API Key、环境变量或模型权限${html ? '' : `。返回：${brief(text)}`}`;
  }
  if (status === 404) {
    return isEdits
      ? `参考图端点不存在（HTTP 404，${url}）：这家服务商可能不支持 /images/edits，请在档案里把「参考图发送方式」改为 json 或 none。`
      : `接口路径不存在（HTTP 404，POST ${url}）：可填到域名或 /v1 让系统自动补全，或确认请求体风格是否正确${html ? '' : `。返回：${brief(text)}`}`;
  }
  if (isEdits) {
    return `参考图上传失败（HTTP ${status}，${url}）：${html ? '网关返回了错误网页，请检查中转站状态或减少参考图。' : brief(text)}${status === 400 || status === 405 ? '。若这家服务商不支持 /images/edits，可把「参考图发送方式」改为 json 或 none。' : ''}`;
  }
  return `云端接口返回 HTTP ${status}（POST ${url}）：${html ? '网关返回了错误网页，请稍后重试。' : brief(text)}`;
}

function httpErrorText(url: string, status: number, text: string): string {
  return formatCloudHttpError(url, status, text, false);
}

/** OpenAI 兼容 /chat/completions 多模态出图（常见中转站封装 Gemini Image / GPT Image）。 */
async function generateByChat(
  profile: StudioProfile,
  apiKey: string,
  prompt: string,
  count: number,
  refs: RefFile[],
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<CloudGenImage[]> {
  const url = resolveCloudUrls(profile.endpoint).chat;
  const content: Array<Record<string, unknown>> = [{ type: 'text', text: prompt }];
  for (const r of refs) {
    content.push({ type: 'image_url', image_url: { url: r.dataUri } });
  }
  const body: Record<string, unknown> = {
    model: profile.model,
    messages: [{ role: 'user', content }],
    stream: false,
  };
  const extra = String(profile.extraBody ?? '').trim();
  if (extra) {
    const parsed = parseJsonSafe(extra);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new StudioGenError('「额外请求参数」不是合法的 JSON 对象。');
    }
    Object.assign(body, parsed as Record<string, unknown>);
  }
  const headers: Record<string, string> = {
    ...parseExtraHeaders(profile.extraHeaders),
    ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
  };
  const res = await postJson(url, headers, body, timeoutMs, signal);
  if (!res.ok) throw new StudioGenError(httpErrorText(url, res.status, res.text));
  return collectImagesFromText(res.text, count, timeoutMs, signal);
}

/** Google Gemini 原生 generateContent 出图。 */
async function generateByGemini(
  profile: StudioProfile,
  apiKey: string,
  prompt: string,
  size: string,
  count: number,
  refs: RefFile[],
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<CloudGenImage[]> {
  const base = baseOfEndpoint(profile.endpoint);
  const hasAction = /:generatecontent/i.test(base);
  const url = hasAction
    ? `${base}${base.includes('?') ? '&' : '?'}key=${encodeURIComponent(apiKey)}`
    : `${base}/models/${encodeURIComponent(profile.model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  for (const r of refs) {
    parts.push({ inline_data: { mime_type: r.mime, data: r.bytes.toString('base64') } });
  }
  const body: Record<string, unknown> = { contents: [{ parts }] };
  const extra = String(profile.extraBody ?? '').trim();
  if (extra) {
    const parsed = parseJsonSafe(extra);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      Object.assign(body, parsed as Record<string, unknown>);
    }
  }
  if (!body.generationConfig) {
    const generationConfig: Record<string, unknown> = { responseModalities: ['IMAGE'] };
    const aspect = resolveCloudSize(size, profile, 'gemini');
    if (/^\d+:\d+$/.test(aspect)) generationConfig.imageConfig = { aspectRatio: aspect };
    body.generationConfig = generationConfig;
  }
  const headers = parseExtraHeaders(profile.extraHeaders);
  const res = await postJson(url, headers, body, timeoutMs, signal);
  if (!res.ok) throw new StudioGenError(httpErrorText(url, res.status, res.text));
  return collectImagesFromText(res.text, count, timeoutMs, signal);
}

/** 异步任务接口（提交 → 轮询 → 取图）。 */
async function generateByTask(
  profile: StudioProfile,
  apiKey: string,
  prompt: string,
  size: string,
  count: number,
  refs: RefFile[],
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<CloudGenImage[]> {
  let root = baseOfEndpoint(profile.endpoint).replace(/\/tasks$/i, '');
  if (!/\/v\d+($|\/)/i.test(root)) root += '/v1';
  const createUrl = `${root}/tasks`;
  const safeSize = resolveCloudSize(size, profile, 'task');
  const job: Record<string, unknown> = {
    prompt,
    n: count,
    response_format: 'b64_json',
    ...(profile.watermark === false ? { watermark: false } : {}),
    ...(safeSize ? { size: safeSize } : {}),
    ...(refs.length ? { image_urls: refs.map((r) => r.dataUri) } : {}),
  };
  const body: Record<string, unknown> = { kind: 'image', model: profile.model, input: job };
  const extra = String(profile.extraBody ?? '').trim();
  if (extra) {
    const parsed = parseJsonSafe(extra);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      Object.assign(body, parsed as Record<string, unknown>);
    }
  }
  const headers: Record<string, string> = {
    ...parseExtraHeaders(profile.extraHeaders),
    ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
    'idempotency-key': `studio-${randomUUID()}`,
  };
  const created = await postJson(createUrl, headers, body, timeoutMs, signal);
  if (!created.ok) throw new StudioGenError(httpErrorText(createUrl, created.status, created.text));
  const createdJson = parseJsonSafe(created.text) as Record<string, unknown> | null;
  const taskId = String(
    createdJson?.id ?? (createdJson?.data as Record<string, unknown> | undefined)?.id ?? createdJson?.task_id ?? '',
  ).trim();
  if (!taskId) {
    return collectImagesFromText(created.text, count, timeoutMs, signal);
  }

  const deadline = Date.now() + timeoutMs;
  const pollUrl = `${root}/tasks/${encodeURIComponent(taskId)}`;
  let lastText = '';
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 2500));
    if (signal?.aborted) throw new StudioGenError('生图请求已取消。');
    let res: Response;
    try {
      res = await fetch(pollUrl, {
        headers: {
          ...parseExtraHeaders(profile.extraHeaders),
          ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
        },
        signal: withTimeout(60_000, signal),
      });
    } catch (err) {
      lastText = err instanceof Error ? err.message : String(err);
      continue;
    }
    const text = (await readLimited(res, MAX_JSON_BYTES)).toString('utf8');
    lastText = text;
    const json = parseJsonSafe(text) as Record<string, unknown> | null;
    const status = String(json?.status ?? (json?.data as Record<string, unknown> | undefined)?.status ?? '').toLowerCase();
    if (['failed', 'error', 'canceled', 'cancelled', 'expired'].includes(status)) {
      throw new StudioGenError(`云端异步任务失败（${status}）：${brief(text)}`);
    }
    if (['done', 'completed', 'succeeded', 'success', 'finished', 'ready'].includes(status) || extractCandidates(json).length > 0) {
      return collectImagesFromText(text, count, timeoutMs, signal);
    }
  }
  throw new StudioGenError(`异步任务 ${taskId} 等待超时，最后返回：${brief(lastText)}`);
}

/** 统一云端生图入口。 */
export async function generateCloudImages(input: CloudGenInput): Promise<CloudGenImage[]> {
  const { profile, apiKey, prompt, signal } = input;
  const endpoint = expandCloudEndpoint(profile.endpoint);
  if (!endpoint) {
    throw new StudioGenError('当前档案尚未填写云端接口地址（Endpoint）。');
  }
  if (!apiKey.trim()) {
    throw new StudioGenError(`档案「${profile.name}」尚未配置 API Key，请先在生图工坊档案页保存密钥。`);
  }

  const style = resolveCloudStyle(profile);
  const size = String(input.size ?? profile.size ?? '1024x1024').trim();
  const count = Math.max(1, Math.min(4, Math.round(Number(input.count ?? 1)) || 1));
  const timeoutMs = Math.max(15_000, Math.min(300_000, Math.round((profile.timeoutSec || 120) * 1000)));
  const { refs } = await readRefFiles(input.refPaths ?? [], {
    compressRefs: input.compressRefs !== false,
    maxEdge: input.compressRefMaxEdge ?? 1280,
  });

  if (style === 'gemini') {
    return generateByGemini(profile, apiKey.trim(), prompt, size, count, refs, timeoutMs, signal);
  }
  if (style === 'chat') {
    return generateByChat(profile, apiKey.trim(), prompt, count, refs, timeoutMs, signal);
  }
  if (style === 'task') {
    return generateByTask(profile, apiKey.trim(), prompt, size, count, refs, timeoutMs, signal);
  }

  const urls = resolveCloudUrls(endpoint);
  const baseHeaders: Record<string, string> = {
    ...parseExtraHeaders(profile.extraHeaders),
    authorization: `Bearer ${apiKey.trim()}`,
  };

  const refMode = refs.length > 0 ? decideRefMode(profile, style) : 'none';

  // 1. multipart /images/edits（OpenAI 官方与主流中转站）
  if (refs.length > 0 && refMode === 'edits') {
    if (!urls.edits) {
      throw new StudioGenError('当前接口地址无法推导出 /images/edits 端点，请把参考图模式切为 json 或填完整地址。');
    }
    const form = new FormData();
    form.append('model', profile.model);
    form.append('prompt', prompt);
    const safeEditSize = resolveCloudSize(size, profile, style);
    if (safeEditSize) form.append('size', safeEditSize);
    if (count > 1) form.append('n', String(count));
    const fieldName = refs.length > 1 ? 'image[]' : 'image';
    for (const r of refs) {
      form.append(fieldName, new Blob([new Uint8Array(r.bytes)], { type: r.mime }), r.uploadName || 'ref.png');
    }
    const extra = String(profile.extraBody ?? '').trim();
    if (extra) {
      const parsed = parseJsonSafe(extra);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new StudioGenError('「额外请求参数」不是合法的 JSON 对象。');
      }
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (k === 'image' || k === 'image[]') continue;
        form.append(k, typeof v === 'string' ? v : JSON.stringify(v));
      }
    }
    const res = await postForm(urls.edits, baseHeaders, form, timeoutMs, signal);
    if (!res.ok) {
      throw new StudioGenError(formatCloudHttpError(urls.edits, res.status, res.text, true));
    }
    return collectImagesFromText(res.text, count, timeoutMs, signal);
  }

  // 2. JSON 带 image 数组（火山方舟 / 百炼 / 硅基流动 / 多数中转站）或纯文字生成
  const body = buildStandardBody(profile, style, prompt, size, count, refs);
  if (refs.length > 0 && refMode === 'json' && style !== 'template') {
    body.image = refs.length === 1 ? refs[0].dataUri : refs.map((r) => r.dataUri);
  }
  const res = await postJson(urls.generate, baseHeaders, body, timeoutMs, signal);
  if (!res.ok) {
    throw new StudioGenError(httpErrorText(urls.generate, res.status, res.text));
  }
  return collectImagesFromText(res.text, count, timeoutMs, signal);
}

/** 测试云端生图档案连通性（轻量单图探活）。 */
export async function testCloudProfile(
  profile: StudioProfile,
  apiKey: string,
): Promise<{ ok: boolean; detail: string }> {
  const t0 = Date.now();
  try {
    const imgs = await generateCloudImages({
      profile: { ...profile, timeoutSec: Math.min(profile.timeoutSec || 60, 60) },
      apiKey,
      prompt: 'a tiny cute pastel four-point star sticker on clean white background, minimal flat illustration',
      size: profile.size || '1024x1024',
      count: 1,
    });
    const sec = ((Date.now() - t0) / 1000).toFixed(1);
    const kb = Math.round((imgs[0]?.bytes.length ?? 0) / 1024);
    return { ok: true, detail: `连接成功（耗时 ${sec} 秒，收到 ${kb} KB 图片）` };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}
