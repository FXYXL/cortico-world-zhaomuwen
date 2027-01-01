import { AsyncLocalStorage } from 'node:async_hooks';
/**
 * 生图工坊磁盘存储层（位于 <dataDir>/studio/ 下）：
 * - imggen-settings.json：后端档案（不含密钥）、QQ 选项与行为开关；
 * - imggen-secrets.json：各档案 API Key 与 OneBot Token 独立存放，前端仅见掩码；
 * - gallery/YYYY-MM-DD/img-*.ext 与 gallery/index.json：本地相册图片与元数据索引。
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';
import { ensureDir, writeJsonAtomic } from '../store.ts';
import { sniffStudioImage, studioRootDir } from './library.ts';
import { cleanPromptText } from './prompt-text.ts';
import { removeGalleryThumbs } from './thumbs.ts';
import { comfyLoraKey, summarizeApiGraph, type ComfyApiGraph } from './comfy-workflow.ts';
import type {
  CloudRefMode,
  CloudRequestStyle,
  ComfyArchKind,
  ComfyLoraItem,
  ComfyLoraLayer,
  ComfyLoraWeightPreset,
  ComfyPromptOrder,
  QqSendMode,
  StudioBackendKind,
  StudioComfyWorkflowItem,
  StudioGalleryRecord,
  StudioImggenSecrets,
  StudioImggenSettings,
  StudioProfile,
  StudioQqConfig,
  StudioStylePreset,
} from './imggen-types.ts';

const SETTINGS_FILE = 'imggen-settings.json';
const SECRETS_FILE = 'imggen-secrets.json';
const GALLERY_DIR = 'gallery';
const GALLERY_INDEX_FILE = 'index.json';
const WORKFLOWS_DIR = 'workflows';

const VALID_BACKENDS: StudioBackendKind[] = ['cloud', 'comfyui'];
const VALID_STYLES: CloudRequestStyle[] = ['auto', 'openai', 'chat', 'gemini', 'siliconflow', 'task', 'template'];
const VALID_REF_MODES: CloudRefMode[] = ['auto', 'edits', 'json', 'none'];
const VALID_QQ_MODES: QqSendMode[] = ['off', 'mirror', 'onebot'];

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function cleanMultiline(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim().slice(0, max) : '';
}

function assertInside(root: string, target: string): string {
  const base = resolve(root);
  const full = resolve(target);
  if (full !== base && !full.startsWith(base + sep)) {
    throw new Error('非法相册路径，已拦截越界访问');
  }
  return full;
}

export function studioSettingsPath(dataDir: string): string {
  return join(studioRootDir(dataDir), SETTINGS_FILE);
}

export function studioSecretsPath(dataDir: string): string {
  return join(studioRootDir(dataDir), SECRETS_FILE);
}

export function studioGalleryDir(dataDir: string): string {
  return join(studioRootDir(dataDir), GALLERY_DIR);
}

export function studioGalleryIndexPath(dataDir: string): string {
  return join(studioGalleryDir(dataDir), GALLERY_INDEX_FILE);
}

export function studioWorkflowsDir(dataDir: string): string {
  return join(studioRootDir(dataDir), WORKFLOWS_DIR);
}

export function maskSecretValue(secret: string): string {
  const s = String(secret ?? '').trim();
  if (!s) return '';
  if (s.length <= 8) return `${s.slice(0, 2)}…${s.slice(-2)}`;
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}

export function defaultStudioProfiles(): StudioProfile[] {
  return [
    {
      id: 'volces-seedream',
      name: '火山方舟 · Seedream',
      backend: 'cloud',
      endpoint: 'https://ark.cn-beijing.volces.com/api/v3',
      model: 'doubao-seedream-4-0-250828',
      requestStyle: 'openai',
      refMode: 'json',
      size: '1024x1024',
      maxRefs: 6,
      timeoutSec: 120,
      extraBody: '',
      extraHeaders: '',
      apiKeyEnv: 'ARK_API_KEY',
      watermark: false,
    },
    {
      id: 'openai-compat',
      name: 'OpenAI / 中转站',
      backend: 'cloud',
      endpoint: 'https://api.openai.com/v1',
      model: 'gpt-image-1',
      requestStyle: 'auto',
      refMode: 'auto',
      size: '1024x1024',
      maxRefs: 6,
      timeoutSec: 120,
      extraBody: '',
      extraHeaders: '',
      apiKeyEnv: 'OPENAI_API_KEY',
      watermark: false,
    },
  ];
}

export function defaultQqConfig(): StudioQqConfig {
  return {
    mode: 'off',
    onebotUrl: 'http://127.0.0.1:3000',
    autoDiscoverSnowluma: true,
    snowlumaConfigDir: '',
    defaultTarget: '',
    autoSend: false,
    qqImageDir: '',
  };
}

export function defaultStudioImggenSettings(): StudioImggenSettings {
  const profiles = defaultStudioProfiles();
  return {
    activeProfileId: profiles[0].id,
    profiles,
    qq: defaultQqConfig(),
    returnBlobToSession: true,
    compressSessionBlob: true,
    sessionBlobMaxEdge: 960,
    redrawDiscipline: true,
    autoWearFromWardrobe: true,
    compressRefs: true,
    compressRefMaxEdge: 1280,
    galleryDir: '',
    comfyAsyncTool: true,
    cloudAsyncTool: true,
    comfyFreeBeforeArchSwitch: true,
    comfyIdleFreeMinutes: 0,
    comfyRestartOnArchSwitch: false,
    comfyAutoStart: false,
    comfyLaunchCommand: '',
    stylePresets: [],
    refListLimit: 20,
    refListIncludeTags: true,
    refListIncludeDesc: false,
  };
}

const VALID_LORA_LAYERS: ComfyLoraLayer[] = ['profile', 'style', 'library', 'extra'];

function normalizeLoraOrder(raw: unknown): ComfyLoraLayer[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: ComfyLoraLayer[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_LORA_LAYERS.includes(item as ComfyLoraLayer) && !out.includes(item as ComfyLoraLayer)) {
      out.push(item as ComfyLoraLayer);
    }
  }
  if (out.length === 0) return undefined;
  for (const layer of VALID_LORA_LAYERS) {
    if (!out.includes(layer)) out.push(layer);
  }
  return out;
}

function normalizeDefaultLoras(raw: unknown): ComfyLoraItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ComfyLoraItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const file = cleanStr(o.file, 200);
    if (!file) continue;
    const strength = typeof o.strength === 'number' && Number.isFinite(o.strength)
      ? Math.max(-2, Math.min(3, Math.round(o.strength * 100) / 100))
      : undefined;
    const trigger = cleanPromptText(o.trigger) || undefined;
    out.push({ file, ...(strength !== undefined ? { strength } : {}), ...(trigger ? { trigger } : {}) });
    if (out.length >= 8) break;
  }
  return out.length > 0 ? out : undefined;
}

function normalizeLoraWeightPresets(
  raw: unknown,
  defaultLoras?: ReadonlyArray<ComfyLoraItem>,
): ComfyLoraWeightPreset[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const validKeys = new Set((defaultLoras ?? []).map((item) => comfyLoraKey(item.file)).filter(Boolean));
  const out: ComfyLoraWeightPreset[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < 16; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const name = cleanStr(o.name, 48);
    if (!name) continue;
    let id = cleanStr(o.id, 40).replace(/[^\w-]/g, '') || `wpreset-${i + 1}`;
    while (seen.has(id)) id = `${id}-${out.length + 1}`;
    seen.add(id);
    const note = cleanStr(o.note, 160);
    const weights: Record<string, number> = {};
    if (o.weights && typeof o.weights === 'object' && !Array.isArray(o.weights)) {
      for (const [rawKey, rawVal] of Object.entries(o.weights as Record<string, unknown>)) {
        const key = comfyLoraKey(cleanStr(rawKey, 200));
        if (!key || !validKeys.has(key)) continue;
        const num = Number(rawVal);
        if (!Number.isFinite(num)) continue;
        weights[key] = Math.max(-2, Math.min(3, Math.round(num * 100) / 100));
      }
    }
    out.push({ id, name, ...(note ? { note } : {}), weights });
  }
  return out.length > 0 ? out : undefined;
}

function normalizeProfile(raw: unknown, idx: number): StudioProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const name = cleanStr(o.name, 48);
  const id = cleanStr(o.id, 40).replace(/[^\w-]/g, '') || `profile-${idx + 1}`;
  if (!name && !id) return null;
  const backend: StudioBackendKind = VALID_BACKENDS.includes(o.backend as StudioBackendKind)
    ? (o.backend as StudioBackendKind)
    : 'cloud';
  const requestStyle: CloudRequestStyle = VALID_STYLES.includes(o.requestStyle as CloudRequestStyle)
    ? (o.requestStyle as CloudRequestStyle)
    : 'auto';
  const refMode: CloudRefMode = VALID_REF_MODES.includes(o.refMode as CloudRefMode)
    ? (o.refMode as CloudRefMode)
    : 'auto';
  const comfyPositivePrefix = cleanPromptText(o.comfyPositivePrefix);
  const comfyPositiveSuffix = cleanPromptText(o.comfyPositiveSuffix);
  const comfyNegative = cleanPromptText(o.comfyNegative);
  const comfyPromptGuide = cleanPromptText(o.comfyPromptGuide);
  const comfyDefaultLoras = normalizeDefaultLoras(o.comfyDefaultLoras);
  const comfyLoraWeightPresets = normalizeLoraWeightPresets(o.comfyLoraWeightPresets, comfyDefaultLoras);
  const rawActiveWeightId = cleanStr(o.comfyActiveLoraWeightPresetId, 40);
  const comfyActiveLoraWeightPresetId = rawActiveWeightId
    && comfyLoraWeightPresets?.some((p) => p.id === rawActiveWeightId)
    ? rawActiveWeightId
    : undefined;

  return {
    id,
    name: name || id,
    backend,
    endpoint: cleanStr(o.endpoint, 300),
    model: cleanStr(o.model, 120),
    requestStyle,
    refMode,
    size: cleanStr(o.size, 32) || '1024x1024',
    maxRefs: Math.max(0, Math.min(12, Math.round(Number(o.maxRefs ?? 6)))),
    timeoutSec: Math.max(15, Math.min(1200, Math.round(Number(o.timeoutSec ?? (backend === 'comfyui' ? 300 : 120))))),
    extraBody: cleanMultiline(o.extraBody, 4000),
    extraHeaders: cleanMultiline(o.extraHeaders, 2000),
    ...(cleanStr(o.apiKeyEnv, 64).replace(/[^A-Za-z0-9_]/g, '')
      ? { apiKeyEnv: cleanStr(o.apiKeyEnv, 64).replace(/[^A-Za-z0-9_]/g, '') }
      : {}),
    watermark: o.watermark === true,
    ...(cleanStr(o.comfyUrl, 200) ? { comfyUrl: cleanStr(o.comfyUrl, 200) } : {}),
    ...(cleanStr(o.comfyArch, 40) ? { comfyArch: cleanStr(o.comfyArch, 40) } : {}),
    ...(cleanStr(o.comfyWorkflow, 260) ? { comfyWorkflow: cleanStr(o.comfyWorkflow, 260) } : {}),
    ...(cleanStr(o.comfyDefaultModel, 200) ? { comfyDefaultModel: cleanStr(o.comfyDefaultModel, 200) } : {}),
    ...(cleanStr(o.comfyClip, 200) ? { comfyClip: cleanStr(o.comfyClip, 200) } : {}),
    ...(cleanStr(o.comfyClipType, 48) ? { comfyClipType: cleanStr(o.comfyClipType, 48) } : {}),
    ...(cleanStr(o.comfyVae, 200) ? { comfyVae: cleanStr(o.comfyVae, 200) } : {}),
    ...(typeof o.comfySteps === 'number' && Number.isFinite(o.comfySteps) ? { comfySteps: Math.max(1, Math.min(120, Math.round(o.comfySteps))) } : {}),
    ...(typeof o.comfyCfg === 'number' && Number.isFinite(o.comfyCfg) ? { comfyCfg: Math.max(0, Math.min(30, Math.round(o.comfyCfg * 100) / 100)) } : {}),
    ...(cleanStr(o.comfySampler, 48) ? { comfySampler: cleanStr(o.comfySampler, 48) } : {}),
    ...(cleanStr(o.comfyScheduler, 48) ? { comfyScheduler: cleanStr(o.comfyScheduler, 48) } : {}),
    ...(typeof o.comfyShift === 'number' && Number.isFinite(o.comfyShift) ? { comfyShift: Math.max(0, Math.min(30, Math.round(o.comfyShift * 100) / 100)) } : {}),
    ...(comfyPositivePrefix ? { comfyPositivePrefix } : {}),
    ...(comfyPositiveSuffix ? { comfyPositiveSuffix } : {}),
    ...(o.comfyPromptOrder === 'prefix_first' || o.comfyPromptOrder === 'trigger_first'
      ? { comfyPromptOrder: o.comfyPromptOrder as ComfyPromptOrder }
      : {}),
    ...(normalizeLoraOrder(o.comfyLoraOrder) ? { comfyLoraOrder: normalizeLoraOrder(o.comfyLoraOrder) } : {}),
    ...(comfyNegative ? { comfyNegative } : {}),
    ...(typeof o.comfyUseRefs === 'boolean' ? { comfyUseRefs: o.comfyUseRefs } : {}),
    ...(typeof o.comfyAllowRedraw === 'boolean' ? { comfyAllowRedraw: o.comfyAllowRedraw } : {}),
    ...(o.comfyPromptMode === 'direct' || o.comfyPromptMode === 'append_desc'
      ? { comfyPromptMode: o.comfyPromptMode }
      : {}),
    ...(comfyPromptGuide ? { comfyPromptGuide } : {}),
    ...(comfyDefaultLoras ? { comfyDefaultLoras } : {}),
    ...(comfyLoraWeightPresets ? { comfyLoraWeightPresets } : {}),
    ...(comfyActiveLoraWeightPresetId ? { comfyActiveLoraWeightPresetId } : {}),
  };
}

function normalizeQq(raw: unknown): StudioQqConfig {
  const def = defaultQqConfig();
  if (!raw || typeof raw !== 'object') return def;
  const o = raw as Record<string, unknown>;
  return {
    mode: VALID_QQ_MODES.includes(o.mode as QqSendMode) ? (o.mode as QqSendMode) : def.mode,
    onebotUrl: cleanStr(o.onebotUrl, 200) || def.onebotUrl,
    autoDiscoverSnowluma: typeof o.autoDiscoverSnowluma === 'boolean' ? o.autoDiscoverSnowluma : def.autoDiscoverSnowluma,
    snowlumaConfigDir: cleanStr(o.snowlumaConfigDir, 260),
    defaultTarget: cleanStr(o.defaultTarget, 40),
    autoSend: o.autoSend === true,
    qqImageDir: cleanStr(o.qqImageDir, 260),
  };
}

function normalizeStylePresets(raw: unknown): StudioStylePreset[] {
  if (!Array.isArray(raw)) return [];
  const out: StudioStylePreset[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length && out.length < 24; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const name = cleanStr(o.name, 48);
    if (!name) continue;
    const id = cleanStr(o.id, 40).replace(/[^\w-]/g, '') || `style-${i + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const loras: Record<string, ComfyLoraItem> = {};
    if (o.loras && typeof o.loras === 'object' && !Array.isArray(o.loras)) {
      for (const [archRaw, binding] of Object.entries(o.loras as Record<string, unknown>)) {
        const arch = cleanStr(archRaw, 24).toLowerCase().replace(/[^\w*-]/g, '');
        if (!arch || !binding || typeof binding !== 'object') continue;
        const b = binding as Record<string, unknown>;
        const file = cleanStr(b.file, 200);
        const trigger = cleanPromptText(b.trigger);
        if (!file && !trigger) continue;
        const sNum = Number(b.strength);
        loras[arch] = {
          file,
          ...(file && Number.isFinite(sNum) ? { strength: Math.max(-2, Math.min(3, Math.round(sNum * 100) / 100)) } : {}),
          ...(trigger ? { trigger } : {}),
        };
      }
    }
    const charOverrideRaw = o.charLoraStrengthOverride;
    const charOverrideNum = charOverrideRaw === '' || charOverrideRaw === null || charOverrideRaw === undefined
      ? NaN
      : Number(charOverrideRaw);
    const note = cleanPromptText(o.note);
    const promptHint = cleanPromptText(o.promptHint);
    out.push({
      id,
      name,
      ...(note ? { note } : {}),
      loras,
      ...(Number.isFinite(charOverrideNum)
        ? { charLoraStrengthOverride: Math.max(0.1, Math.min(2, Math.round(charOverrideNum * 100) / 100)) }
        : {}),
      ...(promptHint ? { promptHint } : {}),
    });
  }
  return out;
}

export function normalizeImggenSettings(raw: unknown): StudioImggenSettings {
  const def = defaultStudioImggenSettings();
  if (!raw || typeof raw !== 'object') return def;
  const o = raw as Record<string, unknown>;
  const rawProfiles = Array.isArray(o.profiles) ? o.profiles : [];
  const profiles: StudioProfile[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rawProfiles.length && profiles.length < 24; i += 1) {
    const p = normalizeProfile(rawProfiles[i], i);
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    profiles.push(p);
  }
  const finalProfiles = profiles.length > 0 ? profiles : def.profiles;
  const reqActive = cleanStr(o.activeProfileId, 40);
  const activeProfileId = finalProfiles.some((p) => p.id === reqActive)
    ? reqActive
    : finalProfiles[0].id;

  return {
    activeProfileId,
    profiles: finalProfiles,
    qq: normalizeQq(o.qq),
    returnBlobToSession: o.returnBlobToSession !== false,
    compressSessionBlob: o.compressSessionBlob !== false,
    sessionBlobMaxEdge: Math.max(512, Math.min(1600, Math.round(Number(o.sessionBlobMaxEdge ?? 960)) || 960)),
    redrawDiscipline: o.redrawDiscipline !== false,
    autoWearFromWardrobe: o.autoWearFromWardrobe !== false,
    compressRefs: o.compressRefs !== false,
    compressRefMaxEdge: Math.max(768, Math.min(2048, Math.round(Number(o.compressRefMaxEdge ?? 1280)) || 1280)),
    galleryDir: cleanStr(o.galleryDir, 300),
    comfyAsyncTool: o.comfyAsyncTool !== false,
    cloudAsyncTool: o.cloudAsyncTool !== false,
    comfyFreeBeforeArchSwitch: o.comfyFreeBeforeArchSwitch !== false,
    comfyIdleFreeMinutes: Math.max(0, Math.min(1440, Math.round(Number(o.comfyIdleFreeMinutes ?? 0)) || 0)),
    comfyRestartOnArchSwitch: o.comfyRestartOnArchSwitch === true,
    comfyAutoStart: o.comfyAutoStart === true,
    comfyLaunchCommand: cleanStr(o.comfyLaunchCommand, 500),
    stylePresets: normalizeStylePresets(o.stylePresets),
    refListLimit: Math.max(1, Math.min(50, Math.round(Number(o.refListLimit ?? 20)) || 20)),
    refListIncludeTags: o.refListIncludeTags !== false,
    refListIncludeDesc: o.refListIncludeDesc === true,
  };
}

export function readImggenSettings(dataDir: string): StudioImggenSettings {
  const file = studioSettingsPath(dataDir);
  if (!existsSync(file)) return defaultStudioImggenSettings();
  try {
    return normalizeImggenSettings(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return defaultStudioImggenSettings();
  }
}

export function writeImggenSettings(dataDir: string, next: unknown): StudioImggenSettings {
  const normalized = normalizeImggenSettings(next);
  writeJsonAtomic(studioSettingsPath(dataDir), normalized);
  return normalized;
}

export function readImggenSecrets(dataDir: string): StudioImggenSecrets {
  const file = studioSecretsPath(dataDir);
  if (!existsSync(file)) return { profileKeys: {}, onebotToken: '' };
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<StudioImggenSecrets>;
    const profileKeys: Record<string, string> = {};
    if (raw?.profileKeys && typeof raw.profileKeys === 'object') {
      for (const [k, v] of Object.entries(raw.profileKeys)) {
        if (typeof v === 'string' && v.trim()) profileKeys[k] = v.trim();
      }
    }
    return {
      profileKeys,
      onebotToken: typeof raw?.onebotToken === 'string' ? raw.onebotToken.trim() : '',
    };
  } catch {
    return { profileKeys: {}, onebotToken: '' };
  }
}

export function saveProfileApiKey(dataDir: string, profileId: string, apiKey: string): Record<string, string> {
  const secrets = readImggenSecrets(dataDir);
  const cleanId = cleanStr(profileId, 40);
  if (!cleanId) throw new Error('档案 ID 不能为空');
  const trimmed = String(apiKey ?? '').trim();
  if (trimmed) {
    secrets.profileKeys[cleanId] = trimmed;
  } else {
    delete secrets.profileKeys[cleanId];
  }
  writeJsonAtomic(studioSecretsPath(dataDir), secrets);
  return getSecretMasks(secrets).profileKeyMasks;
}

export function saveOnebotToken(dataDir: string, token: string): string {
  const secrets = readImggenSecrets(dataDir);
  secrets.onebotToken = String(token ?? '').trim();
  writeJsonAtomic(studioSecretsPath(dataDir), secrets);
  return maskSecretValue(secrets.onebotToken);
}

export function getSecretMasks(secrets: StudioImggenSecrets): {
  profileKeyMasks: Record<string, string>;
  onebotTokenMask: string;
} {
  const profileKeyMasks: Record<string, string> = {};
  for (const [k, v] of Object.entries(secrets.profileKeys)) {
    const masked = maskSecretValue(v);
    if (masked) profileKeyMasks[k] = masked;
  }
  return {
    profileKeyMasks,
    onebotTokenMask: maskSecretValue(secrets.onebotToken),
  };
}

/** 解析指定档案的 API Key（优先档案本地密钥 > 档案自定义环境变量 > 默认兜底环境变量）。 */
export function resolveProfileApiKey(dataDir: string, profileId: string, apiKeyEnv?: string): string {
  const secrets = readImggenSecrets(dataDir);
  const local = secrets.profileKeys[profileId]?.trim();
  if (local) return local;
  const customEnv = cleanStr(apiKeyEnv, 64).replace(/[^A-Za-z0-9_]/g, '');
  if (customEnv) {
    const val = String(process.env[customEnv] ?? '').trim();
    if (val) return val;
  }
  return (
    String(process.env.STUDIO_IMGGEN_API_KEY ?? '').trim()
    || String(process.env.IMGGEN_API_KEY ?? '').trim()
  );
}

/** 计算每个档案当前的密钥生效状态（仅返回脱敏掩码与来源说明，绝不暴露明文）。 */
export function resolveProfileKeyStatuses(
  dataDir: string,
  profiles: readonly StudioProfile[],
): Record<string, { source: 'local' | 'env' | 'none'; label: string }> {
  const secrets = readImggenSecrets(dataDir);
  const out: Record<string, { source: 'local' | 'env' | 'none'; label: string }> = {};
  for (const p of profiles) {
    const local = secrets.profileKeys[p.id]?.trim();
    if (local) {
      out[p.id] = { source: 'local', label: `已存本地密钥（${maskSecretValue(local)}）` };
      continue;
    }
    const candidates = [
      cleanStr(p.apiKeyEnv, 64).replace(/[^A-Za-z0-9_]/g, ''),
      'STUDIO_IMGGEN_API_KEY',
      'IMGGEN_API_KEY',
    ].filter(Boolean);
    let hitEnv = '';
    let hitVal = '';
    for (const envName of candidates) {
      const val = String(process.env[envName] ?? '').trim();
      if (val) {
        hitEnv = envName;
        hitVal = val;
        break;
      }
    }
    if (hitEnv) {
      out[p.id] = { source: 'env', label: `读取环境变量 ${hitEnv}（${maskSecretValue(hitVal)}）` };
    } else {
      const hintEnv = cleanStr(p.apiKeyEnv, 64).replace(/[^A-Za-z0-9_]/g, '') || 'STUDIO_IMGGEN_API_KEY / IMGGEN_API_KEY';
      out[p.id] = { source: 'none', label: `未保存（可填下方 Key，或设置环境变量 ${hintEnv}）` };
    }
  }
  return out;
}

/** 解析 PNG / JPEG 宽高，失败返回 null。 */
export function probeImageDimensions(buf: Buffer): { width: number; height: number } | null {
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
      i += 2 + len;
    }
  }
  return null;
}

const galleryIndexCache = new Map<string, { mtimeMs: number; size: number; records: StudioGalleryRecord[] }>();

export function isNeighborhoodPhoto(row: { category?: string; profileName?: string }) {
  return row.category === 'neighborhood' || row.profileName === '邻里同框拍立得';
}

const galleryVisibility = new AsyncLocalStorage<boolean>();

export function withGalleryVisibility<T>(enabled: boolean, work: () => T): T {
  return galleryVisibility.run(enabled === true, work);
}

function visibleGallery(rows: StudioGalleryRecord[]) {
  return galleryVisibility.getStore() === false ? rows.filter(row => !isNeighborhoodPhoto(row)) : rows;
}

export function readGalleryRecords(dataDir: string) {
  return visibleGallery(readGalleryIndex(dataDir));
}

export function hiddenGalleryPath(dataDir: string, path: string) {
  if (galleryVisibility.getStore() !== false) return false;
  const target = realpathSync.native(path);
  return readGalleryIndex(dataDir).some(row => {
    const abs = isNeighborhoodPhoto(row) && resolveGalleryImagePath(dataDir, row);
    return abs && realpathSync.native(abs) === target;
  });
}

export function neighborhoodGalleryIds(dataDir: string) {
  return readGalleryIndex(dataDir).filter(isNeighborhoodPhoto).map(row => row.id);
}

// 所有索引写入均基于磁盘全量数据，关闭邻里只影响视图。
function readGalleryIndex(dataDir: string): StudioGalleryRecord[] {
  const indexPath = studioGalleryIndexPath(dataDir);
  if (!existsSync(indexPath)) {
    galleryIndexCache.delete(indexPath);
    return [];
  }
  try {
    const st = statSync(indexPath);
    const cached = galleryIndexCache.get(indexPath);
    if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
      return [...cached.records];
    }
    const raw = JSON.parse(readFileSync(indexPath, 'utf8'));
    if (!Array.isArray(raw)) return [];
    const records = raw.filter((r): r is StudioGalleryRecord => Boolean(r && typeof r === 'object' && typeof r.id === 'string'));
    galleryIndexCache.set(indexPath, { mtimeMs: st.mtimeMs, size: st.size, records });
    return [...records];
  } catch {
    return [];
  }
}

function writeGalleryRecords(dataDir: string, records: StudioGalleryRecord[]): void {
  ensureDir(studioGalleryDir(dataDir));
  const indexPath = studioGalleryIndexPath(dataDir);
  writeJsonAtomic(indexPath, records);
  try {
    const st = statSync(indexPath);
    galleryIndexCache.set(indexPath, { mtimeMs: st.mtimeMs, size: st.size, records: [...records] });
  } catch {
    galleryIndexCache.delete(indexPath);
  }
}

/** 扫描相册目录（默认目录及可选自定义目录），把磁盘上存在但已被旧上限挤出索引的历史图片补回 index.json。 */
export function reconcileGalleryRecords(
  dataDir: string,
  customGalleryDir?: string,
): { added: number; total: number; gallery: StudioGalleryRecord[] } {
  const existing = readGalleryIndex(dataDir);
  const knownAbs = new Set<string>();
  for (const rec of existing) {
    const abs = resolveGalleryImagePath(dataDir, rec);
    if (abs) knownAbs.add(abs.toLowerCase());
  }

  const defaultRoot = resolve(studioGalleryDir(dataDir));
  const customClean = cleanStr(customGalleryDir, 300);
  const roots: Array<{ dir: string; isCustom: boolean }> = [{ dir: defaultRoot, isCustom: false }];
  if (customClean) {
    const customRoot = resolve(customClean);
    if (customRoot.toLowerCase() !== defaultRoot.toLowerCase()) {
      roots.push({ dir: customRoot, isCustom: true });
    }
  }

  const recovered: StudioGalleryRecord[] = [];
  for (const { dir: root, isCustom } of roots) {
    if (!existsSync(root)) continue;
    let dayEntries: Array<{ name: string; isDirectory: () => boolean }> = [];
    try {
      dayEntries = readdirSync(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const dayEntry of dayEntries) {
      if (!dayEntry.isDirectory() || !/^\d{4}-\d{2}-\d{2}$/.test(dayEntry.name)) continue;
      const date = dayEntry.name;
      const dayPath = join(root, date);
      let files: Array<{ name: string; isFile: () => boolean }> = [];
      try {
        files = readdirSync(dayPath, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const fileEntry of files) {
        if (!fileEntry.isFile()) continue;
        const filename = fileEntry.name;
        const extMatch = filename.match(/\.(png|jpe?g|webp)$/i);
        if (!extMatch) continue;
        const absPath = resolve(join(dayPath, filename));
        if (knownAbs.has(absPath.toLowerCase())) continue;
        knownAbs.add(absPath.toLowerCase());
        try {
          const st = statSync(absPath);
          const bytes = readFileSync(absPath);
          const sniffed = sniffStudioImage(bytes);
          if (!sniffed) continue;
          const dims = probeImageDimensions(bytes);
          const hmMatch = filename.match(/^img-(\d{2})(\d{2})(\d{2})-/);
          const parsedTs = hmMatch
            ? Date.parse(`${date}T${hmMatch[1]}:${hmMatch[2]}:${hmMatch[3]}`)
            : Number.NaN;
          const createdAt = Number.isFinite(parsedTs) ? parsedTs : Math.round(st.mtimeMs || Date.now());
          const ext = extMatch[1].toLowerCase() === 'jpeg' ? 'jpg' : extMatch[1].toLowerCase();
          recovered.push({
            id: `gal-rec-${createHash('sha256').update(`${date}/${filename}`).digest('hex').slice(0, 10)}`,
            createdAt,
            date,
            filename,
            relPath: `${date}/${filename}`,
            ...(isCustom ? { dir: root } : {}),
            bytes: bytes.length,
            ext,
            ...(dims ? { width: dims.width, height: dims.height } : {}),
            profileId: 'legacy-recovered',
            profileName: '历史补回',
            backend: 'comfyui',
            model: '',
            prompt: '（历史图片补回，无原记录提示词）',
            composedPrompt: '',
            characters: [],
            outfits: [],
            scene: '',
            props: [],
            keywords: {},
            refCount: 0,
            source: 'panel',
            category: 'photo',
          });
        } catch {
          // 跳过不可读文件
        }
      }
    }
  }

  if (recovered.length === 0) {
    return { added: 0, total: existing.length, gallery: existing };
  }
  const merged = [...existing, ...recovered].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  writeGalleryRecords(dataDir, merged);
  return { added: recovered.length, total: merged.length, gallery: merged };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** 将生成的图片落盘并写入相册元数据索引（最新排最前；支持自定义保存目录）。 */
export function saveGalleryImage(
  dataDir: string,
  bytes: Buffer,
  ext: string,
  meta: Omit<StudioGalleryRecord, 'id' | 'createdAt' | 'date' | 'filename' | 'relPath' | 'dir' | 'bytes' | 'ext' | 'width' | 'height'>,
  customGalleryDir?: string,
): { record: StudioGalleryRecord; absPath: string } {
  const now = new Date();
  const date = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const stamp = `${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 8);
  const filename = `img-${stamp}-${hash}.${ext}`;
  const relPath = `${date}/${filename}`;

  const customClean = cleanStr(customGalleryDir, 300);
  const defaultRoot = studioGalleryDir(dataDir);
  const root = customClean ? resolve(customClean) : defaultRoot;
  const dayDir = assertInside(root, join(root, date));
  mkdirSync(dayDir, { recursive: true });
  const absPath = assertInside(root, join(dayDir, filename));
  writeFileSync(absPath, bytes);

  const dims = probeImageDimensions(bytes);
  const record: StudioGalleryRecord = {
    ...meta,
    id: `gal-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`,
    createdAt: now.getTime(),
    date,
    filename,
    relPath,
    ...(customClean ? { dir: root } : {}),
    bytes: bytes.length,
    ext,
    ...(dims ? { width: dims.width, height: dims.height } : {}),
  };

  const existing = readGalleryIndex(dataDir);
  writeGalleryRecords(dataDir, [record, ...existing]);
  return { record, absPath };
}

export function resolveGalleryImagePath(dataDir: string, record: StudioGalleryRecord): string | null {
  const root = record.dir ? resolve(record.dir) : studioGalleryDir(dataDir);
  try {
    const abs = assertInside(root, join(root, ...record.relPath.split('/')));
    return existsSync(abs) ? abs : null;
  } catch {
    return null;
  }
}

export function readGalleryImageDataUrl(
  dataDir: string,
  idOrFilename: string,
): { ok: true; dataUrl: string; record: StudioGalleryRecord; absPath: string } | { ok: false; error: string } {
  const records = readGalleryRecords(dataDir);
  const q = String(idOrFilename ?? '').trim();
  const hit = records.find((r) => r.id === q || r.filename === q || r.relPath === q);
  if (!hit) return { ok: false, error: '未在相册中找到该图片记录' };
  const absPath = resolveGalleryImagePath(dataDir, hit);
  if (!absPath) return { ok: false, error: '相册图片文件已不存在' };
  try {
    const bytes = readFileSync(absPath);
    const sniffed = sniffStudioImage(bytes);
    if (!sniffed) return { ok: false, error: '图片格式校验失败' };
    return {
      ok: true,
      dataUrl: `data:${sniffed.mime};base64,${bytes.toString('base64')}`,
      record: hit,
      absPath,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function updateGalleryQqNote(dataDir: string, recordId: string, qqNote: string): void {
  const records = readGalleryIndex(dataDir);
  const next = records.map((r) => (r.id === recordId ? { ...r, qqNote } : r));
  writeGalleryRecords(dataDir, next);
}

// 同步读改写整条索引，只改来信一方的字段，原子落盘成功后再更新缓存。
export function updateGalleryNote(
  dataDir: string,
  id: string,
  patch: Pick<StudioGalleryRecord, 'ownerNote' | 'companionNote' | 'companionMood'>,
): StudioGalleryRecord | null {
  const records = readGalleryIndex(dataDir);
  const index = records.findIndex(record => record.id === id && visibleGallery([record]).length > 0);
  if (index < 0) return null;
  const updated = { ...records[index] };
  const now = Date.now();
  const limit = (value: string, max: number) => Array.from(value.trim()).slice(0, max).join('');
  if (typeof patch.ownerNote === 'string') {
    updated.ownerNote = limit(patch.ownerNote, 500) || undefined;
    updated.ownerNoteAt = updated.ownerNote ? now : undefined;
  }
  if (typeof patch.companionNote === 'string') {
    updated.companionNote = limit(patch.companionNote, 600) || undefined;
    updated.companionNoteAt = updated.companionNote ? now : undefined;
    updated.companionMood = undefined;
  }
  if (updated.companionNote && typeof patch.companionMood === 'string') {
    updated.companionMood = limit(patch.companionMood, 24) || undefined;
  }
  records[index] = updated;
  writeGalleryRecords(dataDir, records);
  return updated;
}

export function setGalleryRecordStarred(dataDir: string, id: string, starred: boolean): StudioGalleryRecord | null {
  const records = readGalleryIndex(dataDir);
  const index = records.findIndex(record => record.id === id && visibleGallery([record]).length > 0);
  if (index < 0) return null;
  const updated = { ...records[index], starred };
  records[index] = updated;
  writeGalleryRecords(dataDir, records);
  return updated;
}

export function deleteGalleryRecord(dataDir: string, recordId: string): boolean {
  const records = readGalleryIndex(dataDir);
  const hit = visibleGallery(records).find((r) => r.id === recordId);
  if (!hit) return false;
  const abs = resolveGalleryImagePath(dataDir, hit);
  // 可见记录与隐藏合影可能共用底图，只有最后一个索引引用可以删除文件。
  const shared = records.some(r => r.id !== recordId && (r.filename === hit.filename || r.relPath === hit.relPath
    || (abs && typeof r.relPath === 'string' && resolve(r.dir || studioGalleryDir(dataDir), r.relPath) === abs)));
  if (abs && !shared) {
    try {
      unlinkSync(abs);
    } catch {
      // 忽略删除文件异常
    }
  }
  removeGalleryThumbs(dataDir, recordId);
  writeGalleryRecords(
    dataDir,
    records.filter((r) => r.id !== recordId),
  );
  return true;
}

export function findGalleryRecord(dataDir: string, query?: string): StudioGalleryRecord | null {
  const records = readGalleryRecords(dataDir);
  if (records.length === 0) return null;
  const q = String(query ?? '').trim();
  if (!q) return records[0];
  const base = basename(q);
  return (
    records.find((r) => r.id === q || r.filename === q || r.filename === base || r.relPath === q)
    ?? records.find((r) => r.filename.toLowerCase() === base.toLowerCase())
    ?? null
  );
}

/** 列出已导入并保存在本地工坊的自定义 ComfyUI 工作流清单。 */
export function listSavedComfyWorkflows(dataDir: string): Array<Omit<StudioComfyWorkflowItem, 'graph'>> {
  const dir = studioWorkflowsDir(dataDir);
  if (!existsSync(dir)) return [];
  const out: Array<Omit<StudioComfyWorkflowItem, 'graph'>> = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    try {
      const raw = JSON.parse(readFileSync(join(dir, name), 'utf8')) as Partial<StudioComfyWorkflowItem>;
      if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.graph) continue;
      out.push({
        id: raw.id,
        name: cleanStr(raw.name, 80) || raw.id,
        arch: (cleanStr(raw.arch, 24) as ComfyArchKind) || 'custom',
        updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
        summary: raw.summary?.imageSlotCount === undefined ? summarizeApiGraph(raw.graph as ComfyApiGraph) : raw.summary,
      });
    } catch {
      // 跳过损坏的工作流文件
    }
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** 读取单条已保存的自定义 ComfyUI 工作流（含完整 API 图）。 */
export function readSavedComfyWorkflow(dataDir: string, id: string): StudioComfyWorkflowItem | null {
  const cleanId = cleanStr(id, 64).replace(/[^\w-]/g, '');
  if (!cleanId) return null;
  const dir = studioWorkflowsDir(dataDir);
  const file = assertInside(dir, join(dir, `${cleanId}.json`));
  if (!existsSync(file)) return null;
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as StudioComfyWorkflowItem;
    if (!raw?.graph || typeof raw.graph !== 'object') return null;
    if (raw.summary?.imageSlotCount === undefined) raw.summary = summarizeApiGraph(raw.graph as ComfyApiGraph);
    return raw;
  } catch {
    return null;
  }
}

/** 保存自定义 ComfyUI 工作流 JSON 到 <dataDir>/studio/workflows/。 */
export function saveComfyWorkflow(
  dataDir: string,
  item: Omit<StudioComfyWorkflowItem, 'id' | 'updatedAt'> & { id?: string },
): StudioComfyWorkflowItem {
  const dir = studioWorkflowsDir(dataDir);
  ensureDir(dir);
  const cleanId = cleanStr(item.id, 64).replace(/[^\w-]/g, '') || `wf-${Date.now().toString(36)}-${randomUUID().slice(0, 5)}`;
  const saved: StudioComfyWorkflowItem = {
    id: cleanId,
    name: cleanStr(item.name, 80) || cleanId,
    arch: item.arch,
    updatedAt: Date.now(),
    summary: item.summary,
    graph: item.graph,
  };
  const file = assertInside(dir, join(dir, `${cleanId}.json`));
  writeJsonAtomic(file, saved);
  return saved;
}

/** 删除一条已保存的自定义 ComfyUI 工作流。 */
export function deleteSavedComfyWorkflow(dataDir: string, id: string): boolean {
  const cleanId = cleanStr(id, 64).replace(/[^\w-]/g, '');
  if (!cleanId) return false;
  const dir = studioWorkflowsDir(dataDir);
  const file = assertInside(dir, join(dir, `${cleanId}.json`));
  if (!existsSync(file)) return false;
  try {
    unlinkSync(file);
    return true;
  } catch {
    return false;
  }
}
