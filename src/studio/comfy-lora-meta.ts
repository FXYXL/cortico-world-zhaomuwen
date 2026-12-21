/**
 * 本地 ComfyUI LoRA 激活词自动识别与用户可编辑词典（<dataDir>/studio/lora-meta.json）。
 * 优先级：用户手动维护词典 > 同目录 .info/.civitai.info > .safetensors 文件头 __metadata__.trigger_word。
 */
import { execFile } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { writeJsonAtomic } from '../store.ts';
import { studioRootDir } from './library.ts';
import { cleanPromptText } from './prompt-text.ts';

export interface StudioLoraCatalogEntry {
  trigger?: string;
  strength?: number;
  note?: string;
}

export type StudioLoraCatalog = Record<string, StudioLoraCatalogEntry>;

const LORA_CATALOG_FILE = 'lora-meta.json';

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

export function studioLoraCatalogPath(dataDir: string): string {
  return join(studioRootDir(dataDir), LORA_CATALOG_FILE);
}

export function readLoraCatalog(dataDir: string): StudioLoraCatalog {
  const file = studioLoraCatalogPath(dataDir);
  if (!existsSync(file)) return {};
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: StudioLoraCatalog = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const name = cleanStr(k, 200);
      if (!name || !v || typeof v !== 'object') continue;
      const o = v as Record<string, unknown>;
      const trigger = cleanPromptText(o.trigger) || undefined;
      const note = cleanPromptText(o.note) || undefined;
      const strength = typeof o.strength === 'number' && Number.isFinite(o.strength)
        ? Math.max(-2, Math.min(3, Math.round(o.strength * 100) / 100))
        : undefined;
      if (!trigger && !note && strength === undefined) continue;
      out[name] = {
        ...(trigger ? { trigger } : {}),
        ...(strength !== undefined ? { strength } : {}),
        ...(note ? { note } : {}),
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function writeLoraCatalog(dataDir: string, raw: unknown): StudioLoraCatalog {
  const out: StudioLoraCatalog = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const name = cleanStr(k, 200);
      if (!name || !v || typeof v !== 'object') continue;
      const o = v as Record<string, unknown>;
      const trigger = cleanPromptText(o.trigger) || undefined;
      const note = cleanPromptText(o.note) || undefined;
      const strength = typeof o.strength === 'number' && Number.isFinite(o.strength)
        ? Math.max(-2, Math.min(3, Math.round(o.strength * 100) / 100))
        : undefined;
      if (!trigger && !note && strength === undefined) continue;
      out[name] = {
        ...(trigger ? { trigger } : {}),
        ...(strength !== undefined ? { strength } : {}),
        ...(note ? { note } : {}),
      };
    }
  }
  writeJsonAtomic(studioLoraCatalogPath(dataDir), out);
  return out;
}

/** 缓存本机 ComfyUI LoRA 根目录搜索结果，避免每次拼词都扫进程。 */
let cachedLoraDirs: { at: number; hint: string; dirs: string[] } | null = null;
const LORA_DIRS_TTL_MS = 5 * 60_000;

function extractComfyRootFromCmd(cmd: string): string | null {
  const m = String(cmd ?? '').match(/["']?([A-Za-z]:[^"'\r\n]*?main\.py)["']?/i);
  if (m?.[1] && existsSync(m[1])) return dirname(m[1]);
  const mPy = String(cmd ?? '').match(/["']?([A-Za-z]:[^"'\r\n]*?\.venv[\\/]Scripts[\\/]python\.exe)["']?/i);
  if (mPy?.[1]) {
    const guess = dirname(dirname(dirname(mPy[1])));
    if (existsSync(join(guess, 'main.py'))) return guess;
  }
  return null;
}

function parseExtraYamlLoraDirs(comfyRoot: string): string[] {
  const yamlPath = join(comfyRoot, 'extra_model_paths.yaml');
  if (!existsSync(yamlPath)) return [];
  const out: string[] = [];
  try {
    const text = readFileSync(yamlPath, 'utf8');
    let basePath = '';
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.replace(/#.*$/, '').trim();
      if (!line) continue;
      const baseM = line.match(/^base_path\s*:\s*(.+)$/i);
      if (baseM) {
        basePath = baseM[1].trim().replace(/^["']|["']$/g, '');
        continue;
      }
      const loraM = line.match(/^loras\s*:\s*(.+)$/i);
      if (loraM) {
        const val = loraM[1].trim().replace(/^["']|["']$/g, '');
        if (!val) continue;
        const full = basePath ? resolve(basePath, val) : resolve(comfyRoot, val);
        if (existsSync(full)) out.push(full);
      }
    }
  } catch {
    // 忽略解析异常
  }
  return out;
}

let discoverInFlight = false;

/** 发现本机 ComfyUI 的 models/loras 目录列表（不硬编码盘符；进程探测后台异步执行，绝不阻塞主线程）。 */
export function discoverComfyLoraDirs(launchCommandHint = ''): string[] {
  const hint = String(launchCommandHint ?? '').trim();
  if (cachedLoraDirs && cachedLoraDirs.hint === hint && Date.now() - cachedLoraDirs.at < LORA_DIRS_TTL_MS) {
    return cachedLoraDirs.dirs;
  }

  const collectDirs = (roots: Iterable<string>): string[] => {
    const dirs = new Set<string>();
    for (const r of roots) {
      const defLoras = join(r, 'models', 'loras');
      if (existsSync(defLoras)) dirs.add(defLoras);
      for (const extra of parseExtraYamlLoraDirs(r)) dirs.add(extra);
    }
    return [...dirs];
  };

  const fromHint = extractComfyRootFromCmd(hint);
  if (fromHint) {
    const list = collectDirs([fromHint]);
    cachedLoraDirs = { at: Date.now(), hint, dirs: list };
    return list;
  }

  if (process.platform === 'win32' && !discoverInFlight) {
    discoverInFlight = true;
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'main\\.py' -and $_.CommandLine -match 'ComfyUI' } | Select-Object -First 1 -ExpandProperty CommandLine",
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 4000 },
      (err, stdout) => {
        discoverInFlight = false;
        const fromProc = !err ? extractComfyRootFromCmd(String(stdout ?? '')) : null;
        const list = fromProc ? collectDirs([fromProc]) : [];
        cachedLoraDirs = { at: Date.now(), hint, dirs: list };
      },
    );
  }

  return cachedLoraDirs?.dirs ?? [];
}

const metaFileCache = new Map<string, { mtimeMs: number; trigger: string }>();

/** 从单个本地 LoRA 文件读取自动触发词（.info / .civitai.info / safetensors header）。 */
export function inspectLoraTriggerFromDisk(fullPath: string): string {
  try {
    if (!existsSync(fullPath)) return '';
    const st = statSync(fullPath);
    if (!st.isFile()) return '';
    const cached = metaFileCache.get(fullPath);
    if (cached && cached.mtimeMs === st.mtimeMs) return cached.trigger;

    let trigger = '';
    for (const ext of ['.civitai.info', '.info']) {
      const infoPath = fullPath.replace(/\.safetensors$/i, ext);
      if (!existsSync(infoPath)) continue;
      try {
        const j = JSON.parse(readFileSync(infoPath, 'utf8')) as {
          trainedWords?: unknown;
          triggerWords?: unknown;
          trigger_word?: unknown;
        };
        const words = Array.isArray(j.trainedWords)
          ? j.trainedWords
          : Array.isArray(j.triggerWords)
            ? j.triggerWords
            : typeof j.trigger_word === 'string'
              ? [j.trigger_word]
              : [];
        const clean = words.map(cleanPromptText).filter(Boolean);
        if (clean.length > 0) {
          trigger = [...new Set(clean)].join(', ');
          break;
        }
      } catch {
        // 忽略损坏的 info 文件
      }
    }

    if (!trigger && /\.safetensors$/i.test(fullPath)) {
      const fd = openSync(fullPath, 'r');
      try {
        const lenBuf = Buffer.alloc(8);
        readSync(fd, lenBuf, 0, 8, 0);
        const headLen = Number(lenBuf.readBigUInt64LE(0));
        if (headLen > 0 && headLen < 4 * 1024 * 1024) {
          const headBuf = Buffer.alloc(headLen);
          readSync(fd, headBuf, 0, headLen, 8);
          const parsed = JSON.parse(headBuf.toString('utf8')) as { __metadata__?: Record<string, unknown> };
          const meta = parsed?.__metadata__ ?? {};
          const explicit = cleanPromptText(meta.trigger_word ?? meta.trigger_words ?? meta['modelspec.trigger_phrase']);
          if (explicit) {
            trigger = explicit;
          } else if (typeof meta.ss_tag_frequency === 'string') {
            try {
              const freqObj = JSON.parse(meta.ss_tag_frequency) as Record<string, Record<string, number>>;
              const allTags = Object.values(freqObj).flatMap((bucket) => Object.keys(bucket ?? {}));
              // 仅当整个训练集标签表只有一个核心激活词时自动采纳，避免把普通通用词（如 1girl/solo）误当触发词
              if (allTags.length === 1 && allTags[0].trim()) {
                trigger = cleanPromptText(allTags[0]);
              }
            } catch {
              // 忽略
            }
          }
        }
      } finally {
        closeSync(fd);
      }
    }

    metaFileCache.set(fullPath, { mtimeMs: st.mtimeMs, trigger });
    return trigger;
  } catch {
    return '';
  }
}

/** 综合解析单个 LoRA 文件的激活词与默认权重（用户词典优先，未配置则自动读本地文件头）。 */
export function resolveLocalLoraMetadata(
  dataDir: string,
  loraFile: string,
  opts?: { launchCommand?: string; loraDirs?: string[]; catalog?: StudioLoraCatalog },
): { trigger: string; strength?: number; note?: string; source: 'catalog' | 'auto' | 'none' } {
  const file = cleanStr(loraFile, 200);
  if (!file) return { trigger: '', source: 'none' };

  const catalog = opts?.catalog ?? readLoraCatalog(dataDir);
  const hit = catalog[file];
  if (hit && (hit.trigger || hit.strength !== undefined || hit.note)) {
    if (hit.trigger) {
      return { trigger: hit.trigger, strength: hit.strength, note: hit.note, source: 'catalog' };
    }
  }

  const dirs = opts?.loraDirs ?? discoverComfyLoraDirs(opts?.launchCommand);
  for (const dir of dirs) {
    const full = join(dir, file);
    if (!existsSync(full)) continue;
    const autoTrigger = inspectLoraTriggerFromDisk(full);
    if (autoTrigger) {
      return {
        trigger: autoTrigger,
        strength: hit?.strength,
        note: hit?.note,
        source: 'auto',
      };
    }
  }

  return {
    trigger: '',
    strength: hit?.strength,
    note: hit?.note,
    source: 'none',
  };
}

/** 批量解析一组 LoRA 文件的激活词映射（供探测接口与前端下拉提示使用）。 */
export function resolveLoraTriggersBatch(
  dataDir: string,
  files: readonly string[],
  launchCommand?: string,
): Record<string, { trigger: string; strength?: number; note?: string; source: 'catalog' | 'auto' | 'none' }> {
  const dirs = discoverComfyLoraDirs(launchCommand);
  const catalog = readLoraCatalog(dataDir);
  const out: Record<string, { trigger: string; strength?: number; note?: string; source: 'catalog' | 'auto' | 'none' }> = {};
  for (const f of files) {
    const meta = resolveLocalLoraMetadata(dataDir, f, { loraDirs: dirs, catalog });
    if (meta.trigger || meta.note || meta.strength !== undefined) {
      out[f] = meta;
    }
  }
  return out;
}
