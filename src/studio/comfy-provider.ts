/**
 * 本地 ComfyUI HTTP 客户端、本机模型在线探测、显存管理（温和 /free + 可选安全重启）与生图执行引擎。
 */
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { sniffStudioImage } from './library.ts';
import {
  buildBuiltinComfyGraph,
  COMFY_ARCH_PRESETS,
  detectArchFromApiGraph,
  normalizeComfyArch,
  parseComfySize,
  renderCustomComfyWorkflow,
  type ComfyApiGraph,
} from './comfy-workflow.ts';
import type { ComfyArchKind, ComfyProbeResult, StudioProfile } from './imggen-types.ts';

export interface ComfyGeneratedImage {
  bytes: Buffer;
  ext: string;
  mime: string;
}

export interface ComfyGenerateInput {
  profile: StudioProfile;
  prompt: string;
  negative: string;
  size: string;
  count: number;
  seed?: number;
  steps?: number;
  cfg?: number;
  sampler?: string;
  scheduler?: string;
  loras: Array<{ file: string; strength: number }>;
  /** 权重包设为 0 而跳过的 LoRA 规范化键（用于自定义工作流同名节点同步置 0）。 */
  disabledLoraKeys?: string[];
  /** 外部已加载的自定义工作流 API 图（若存在则优先使用，否则走内置五大架构管线）。 */
  customWorkflowGraph?: ComfyApiGraph | null;
  /** 本地参考图路径列表（用于 Qwen-Image 2.1 或带 LoadImage 的自定义工作流）。 */
  refPaths?: string[];
  /** 图生图底图数据与文件名。 */
  initImage?: { bytes: Buffer; filename: string };
  /** 图生图重绘幅度（0.05–0.98）。 */
  denoise?: number;
  /** 跨架构切换前是否自动调用 POST /free 温和释放显存。 */
  freeBeforeArchSwitch?: boolean;
  /** 跨架构切换时是否允许按 launchCommand 重启 ComfyUI。 */
  restartOnArchSwitch?: boolean;
  launchCommand?: string;
  autoStart?: boolean;
  loadWorkflow?: () => Promise<ComfyApiGraph | null>;
  signal?: AbortSignal;
  onProgress?: (text: string) => void;
}

export interface ComfyGenerateResult {
  images: ComfyGeneratedImage[];
  seed: number;
  arch: ComfyArchKind;
  notes: string[];
}

export function normalizeComfyUrl(raw?: string): string {
  const s = String(raw ?? '').trim() || 'http://127.0.0.1:8188';
  const withProto = /^https?:\/\//i.test(s) ? s : `http://${s}`;
  return withProto.replace(/\/+$/, '');
}

function brief(text: string, max = 280): string {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

export function formatComfyExecutionError(rawMsg: string): string {
  let message = '';
  try {
    JSON.parse(rawMsg, (key, value) => {
      if (key === 'exception_message' && typeof value === 'string' && !message) message = value;
      return value;
    });
  } catch {
    // 纯文本报错直接使用原文。
  }
  const cleaned = (message || rawMsg).replace(/(?:\\[rn]|[\r\n])+/g, ' ').trim();
  const detail = message ? cleaned : brief(cleaned, 260);
  if (/HostBuffer\.read_file_slice failed|hostbuf_file_reader_read failed|paging file|out of memory|Allocation on device/i.test(cleaned)) {
    return detail + '（疑似本机虚拟内存或显存不足：可先点「释放显存」或重启 ComfyUI；若频繁出现，建议扩容 Windows 页面文件或在启动参数加入 --disable-pinned-memory）';
  }
  return detail;
}

function combineSignal(timeoutMs: number, signal?: AbortSignal): AbortSignal {
  const list: AbortSignal[] = [AbortSignal.timeout(timeoutMs)];
  if (signal) list.push(signal);
  return AbortSignal.any(list);
}

async function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw new Error('已取消本次本地生成');
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      cleanup();
      reject(new Error('已取消本次本地生成'));
    };
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort);
  });
}

class ComfyConnectionError extends Error {}
class ComfyConnectionRefused extends ComfyConnectionError {}

async function comfyFetchJson(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<unknown> {
  let res: Response;
  let text: string;
  try {
    res = await fetch(url, { ...init, signal: combineSignal(timeoutMs, signal) });
    text = await res.text();
  } catch (err) {
    const e = err as Error & { cause?: NodeJS.ErrnoException };
    if (e?.cause?.code === 'ECONNREFUSED') {
      throw new ComfyConnectionRefused(`连接被拒绝（${url}），请确认服务已启动且端口正确`);
    }
    if (e?.name === 'AbortError') throw new Error('已取消本次本地生成');
    if (e?.name === 'TimeoutError') throw new Error(`请求 ComfyUI 超时（${Math.round(timeoutMs / 1000)} 秒）`);
    throw new ComfyConnectionError(`连不上本地 ComfyUI（${url}）：${brief(e?.message ?? String(err), 160)}`);
  }
  if (!res.ok) {
    throw new Error(`ComfyUI 返回 HTTP ${res.status}：${brief(text, 320)}`);
  }
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`ComfyUI 返回了非 JSON 内容：${brief(text, 200)}`);
  }
}

function pickComboList(
  info: Record<string, { input?: { required?: Record<string, unknown>; optional?: Record<string, unknown> } }>,
  nodeName: string,
  fieldName: string,
): string[] {
  const node = info[nodeName];
  if (!node?.input) return [];
  const spec = node.input.required?.[fieldName] ?? node.input.optional?.[fieldName];
  if (!Array.isArray(spec)) return [];
  const first = spec[0];
  if (Array.isArray(first)) {
    return first.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
  }
  const second = spec[1] as { options?: unknown } | undefined;
  if (second && Array.isArray(second.options)) {
    return second.options.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
  }
  return [];
}

/** 按需读取 ComfyUI /object_info（供 UI→API 转换器动态识别任意节点输入）。 */
export async function fetchComfyObjectInfo(
  comfyUrl?: string,
  timeoutMs = 10_000,
): Promise<Record<string, { input?: { required?: Record<string, unknown>; optional?: Record<string, unknown> } }> | null> {
  const base = normalizeComfyUrl(comfyUrl);
  try {
    const data = await comfyFetchJson(`${base}/object_info`, { method: 'GET' }, timeoutMs);
    return data && typeof data === 'object' ? (data as Record<string, { input?: { required?: Record<string, unknown>; optional?: Record<string, unknown> } }>) : null;
  } catch {
    return null;
  }
}

/** 在线探测本机 ComfyUI 服务、GPU 显存与全部真实模型/LoRA/采样器清单。 */
export async function probeComfyServer(comfyUrl?: string, timeoutMs = 10_000): Promise<ComfyProbeResult> {
  const url = normalizeComfyUrl(comfyUrl);
  const empty: ComfyProbeResult = {
    online: false,
    url,
    checkpoints: [],
    unets: [],
    ggufUnets: [],
    clips: [],
    clipTypes: [],
    vaes: [],
    loras: [],
    samplers: [],
    schedulers: [],
  };

  try {
    const stats = (await comfyFetchJson(`${url}/system_stats`, { method: 'GET' }, Math.min(timeoutMs, 5000))) as {
      system?: { comfyui_version?: string };
      devices?: Array<{ name?: string; vram_total?: number; vram_free?: number }>;
    };
    const [queueRes, objInfo] = await Promise.all([
      comfyFetchJson(`${url}/queue`, { method: 'GET' }, 4000).catch(() => null),
      comfyFetchJson(`${url}/object_info`, { method: 'GET' }, timeoutMs).catch(() => null),
    ]);
    const q = (queueRes ?? {}) as { queue_running?: unknown[]; queue_pending?: unknown[] };
    const info = (objInfo && typeof objInfo === 'object'
      ? objInfo
      : {}) as Record<string, { input?: { required?: Record<string, unknown>; optional?: Record<string, unknown> } }>;

    const dev = stats.devices?.[0];
    const lorasA = pickComboList(info, 'LoraLoader', 'lora_name');
    const lorasB = pickComboList(info, 'LoraLoaderModelOnly', 'lora_name');
    const loraSet = new Set<string>([...lorasA, ...lorasB]);
    const clipsA = pickComboList(info, 'CLIPLoader', 'clip_name');
    const clipsB = pickComboList(info, 'CLIPLoaderGGUF', 'clip_name');
    const clipSet = new Set<string>([...clipsA, ...clipsB]);

    return {
      online: true,
      url,
      comfyVersion: stats.system?.comfyui_version,
      gpuName: dev?.name,
      vramTotal: dev?.vram_total,
      vramFree: dev?.vram_free,
      queueRunning: q.queue_running?.length ?? 0,
      queuePending: q.queue_pending?.length ?? 0,
      checkpoints: pickComboList(info, 'CheckpointLoaderSimple', 'ckpt_name'),
      unets: pickComboList(info, 'UNETLoader', 'unet_name'),
      ggufUnets: pickComboList(info, 'UnetLoaderGGUF', 'unet_name'),
      clips: [...clipSet],
      clipTypes: pickComboList(info, 'CLIPLoader', 'type'),
      vaes: pickComboList(info, 'VAELoader', 'vae_name'),
      loras: [...loraSet],
      samplers: pickComboList(info, 'KSampler', 'sampler_name'),
      schedulers: pickComboList(info, 'KSampler', 'scheduler'),
      hasQwenImage21: Boolean(info.TextEncodeQwenImage21),
    };
  } catch (err) {
    return {
      ...empty,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** 温和通知 ComfyUI 卸载显存中的旧模型并释放缓存。 */
export async function freeComfyMemory(comfyUrl?: string): Promise<boolean> {
  const url = normalizeComfyUrl(comfyUrl);
  try {
    await comfyFetchJson(
      `${url}/free`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ unload_models: true, free_memory: true }),
      },
      12_000,
    );
    return true;
  } catch {
    return false;
  }
}

/** 查询 ComfyUI 全局队列是否完全空闲，防止空闲释放误伤其他实例或手动跑图。 */
export async function isComfyServerIdle(comfyUrl?: string): Promise<'idle' | 'busy' | 'unreachable'> {
  const url = normalizeComfyUrl(comfyUrl);
  try {
    const data = (await comfyFetchJson(`${url}/queue`, { method: 'GET' }, 5_000)) as {
      queue_running?: unknown[];
      queue_pending?: unknown[];
    };
    const running = Array.isArray(data?.queue_running) ? data.queue_running.length : 0;
    const pending = Array.isArray(data?.queue_pending) ? data.queue_pending.length : 0;
    return running === 0 && pending === 0 ? 'idle' : 'busy';
  } catch {
    return 'unreachable';
  }
}

/** 仅在确认 ComfyUI 全局队列完全空闲时调用 POST /free 卸载模型并释放显存与内存。 */
export async function freeComfyMemoryIfIdle(comfyUrl?: string): Promise<'freed' | 'busy' | 'unreachable' | 'failed'> {
  const state = await isComfyServerIdle(comfyUrl);
  if (state !== 'idle') return state;
  return (await freeComfyMemory(comfyUrl)) ? 'freed' : 'failed';
}

/** 中断 ComfyUI 当前正在执行的采样任务。 */
export async function interruptComfy(comfyUrl?: string): Promise<boolean> {
  const url = normalizeComfyUrl(comfyUrl);
  try {
    const res = await fetch(`${url}/interrupt`, { method: 'POST', signal: AbortSignal.timeout(5000) });
    return res.ok;
  } catch {
    return false;
  }
}

/** 探测当前 ComfyUI 显存中最近运行过的架构（用于判断是否跨架构切换）。 */
export async function detectResidentComfyArch(comfyUrl?: string): Promise<ComfyArchKind | ''> {
  const url = normalizeComfyUrl(comfyUrl);
  try {
    const hist = (await comfyFetchJson(`${url}/history?max_items=6`, { method: 'GET' }, 5000)) as Record<
      string,
      { status?: { status_str?: string }; prompt?: unknown[] }
    >;
    const entries = Object.values(hist ?? {});
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const e = entries[i];
      if (e?.status?.status_str !== 'success') continue;
      const graph = e.prompt?.[2];
      if (graph && typeof graph === 'object') {
        const arch = detectArchFromApiGraph(graph as ComfyApiGraph);
        if (arch !== 'custom') return arch;
      }
    }
  } catch {
    // 读不到时静默回退
  }
  return '';
}

function splitLaunchCommand(cmd: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quote = false;
  for (const ch of String(cmd ?? '')) {
    if (ch === '"') {
      quote = !quote;
      continue;
    }
    if (!quote && /\s/.test(ch)) {
      if (cur) {
        out.push(cur);
        cur = '';
      }
      continue;
    }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

function isPidAlive(pid: number): boolean {
  if (!Number.isFinite(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === 'EPERM';
  }
}

function findComfyPidsByPort(port: number): number[] {
  if (process.platform !== 'win32') return [];
  const pids = new Set<number>();
  try {
    const ps = spawnSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'main\\.py' -and ($_.CommandLine -match 'ComfyUI' -or $_.CommandLine -match '--port\\s+${port}(\\s|$)') } | Select-Object -ExpandProperty ProcessId`,
      ],
      { encoding: 'utf8', windowsHide: true },
    );
    for (const line of String(ps.stdout ?? '').split(/\r?\n/)) {
      const pid = Number(line.trim());
      if (Number.isFinite(pid) && pid > 0) pids.add(pid);
    }
  } catch {
    // 忽略探测异常
  }
  return [...pids];
}

async function acquireComfyRestartLock(port: number, timeoutMs: number, signal?: AbortSignal): Promise<(() => void) | null> {
  const lockPath = join(tmpdir(), `studio-comfy-restart-${port}.lock`);
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const fd = openSync(lockPath, 'wx');
      try {
        writeFileSync(fd, JSON.stringify({ pid: process.pid, ts: Date.now() }), 'utf8');
      } finally {
        closeSync(fd);
      }
      return () => {
        try {
          const cur = JSON.parse(readFileSync(lockPath, 'utf8')) as { pid?: number };
          if (cur?.pid === process.pid) unlinkSync(lockPath);
        } catch {
          // 锁已清理
        }
      };
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'EEXIST') return null;
      try {
        const raw = JSON.parse(readFileSync(lockPath, 'utf8')) as { pid?: number; ts?: number };
        const dead = typeof raw?.pid === 'number' && !isPidAlive(raw.pid);
        const expired = typeof raw?.ts === 'number' && Date.now() - raw.ts > timeoutMs + 30_000;
        if (dead || expired) {
          try {
            unlinkSync(lockPath);
          } catch {
            // 忽略
          }
          continue;
        }
      } catch {
        // 稍候重试
      }
      await sleepAbortable(1000, signal);
    }
  }
  return null;
}

function launchComfy([cmd, ...args]: string[]) {
  const child = spawn(cmd, args, {
    cwd: args[0] && existsSync(args[0]) ? dirname(args[0]) : dirname(cmd),
    detached: true,
    windowsHide: true,
    stdio: 'ignore',
    env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', GIT_PYTHON_REFRESH: 'quiet' },
  });
  let failure: Error | undefined;
  child.once('error', (err) => { failure = err; });
  child.unref();
  return {
    check() {
      if (failure) throw new Error(`无法启动 ComfyUI：${failure.message}`);
      if (child.exitCode || child.signalCode) {
        throw new Error(`ComfyUI 启动时退出（${child.signalCode || child.exitCode}），请检查启动命令和日志`);
      }
    },
  };
}

/** 仅在本机明确拒绝连接时启动，绝不终止已有进程。 */
export async function ensureComfyReady(base: string, command?: string, signal?: AbortSignal, progress?: (text: string) => void): Promise<boolean> {
  const check = async () => {
    try {
      const stats = await comfyFetchJson(`${base}/system_stats`, { method: 'GET' }, 6000, signal) as { devices?: unknown[]; system?: unknown };
      if (!stats?.system && !Array.isArray(stats?.devices)) throw new Error('服务未返回有效的 ComfyUI 系统信息，请检查地址');
      return true;
    } catch (err) {
      if (!(err instanceof ComfyConnectionRefused) || command === undefined) throw err;
      return false;
    }
  };
  if (await check()) return false;
  const url = new URL(base);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.protocol !== 'http:' || url.href !== `${url.origin}/`) {
    throw new Error('只能唤醒本机 HTTP 服务，请检查 ComfyUI 地址');
  }
  const argv = splitLaunchCommand(command ?? '');
  if (argv.some((arg, index) => arg === '--enable-cors-header' || arg.startsWith('--enable-cors-header=') ||
    ((arg === '--listen' || arg.startsWith('--listen=')) &&
      !['127.0.0.1', 'localhost', '::1'].includes(arg.split('=')[1] ?? argv[index + 1])))) {
    throw new Error('请为本机启动命令指定回环地址，并移除跨域开放参数');
  }
  if (!argv[0] || !existsSync(argv[0])) throw new Error('请先在「出图与 QQ」中填写并保存有效的 ComfyUI 启动命令');
  const port = Number(url.port || 80);
  const portArg = argv.findIndex((arg) => arg === '--port' || arg.startsWith('--port='));
  const launchPort = portArg < 0 ? 8188 : Number(argv[portArg].split('=')[1] ?? argv[portArg + 1]);
  if (launchPort !== port) throw new Error(`启动命令端口与档案端口 ${port} 不一致`);
  progress?.('本地 ComfyUI 未启动，正在等待服务就绪…');
  const release = await acquireComfyRestartLock(port, 90_000, signal);
  if (!release) throw new Error('等待其他 ComfyUI 启动任务超时');
  try {
    if (await check()) return false;
    signal?.throwIfAborted();
    const child = launchComfy(argv);
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      await sleepAbortable(1000, signal);
      child.check();
      if (await check()) {
        lastArchByUrl.delete(base);
        return true;
      }
    }
    throw new Error('ComfyUI 启动超过 90 秒仍未就绪，请检查启动日志和端口');
  } finally {
    release();
  }
}

/** 可选：按用户配置的启动命令安全重启 ComfyUI（带跨进程锁，仅在队列空闲且用户主动启用时执行）。 */
export async function restartComfyProcess(
  comfyUrl: string,
  launchCommand: string,
  timeoutMs = 90_000,
): Promise<{ ok: boolean; detail: string }> {
  const url = normalizeComfyUrl(comfyUrl);
  const port = Number(url.match(/:(\d+)/)?.[1] ?? 8188);
  const argv = splitLaunchCommand(launchCommand);
  if (argv.length === 0 || !existsSync(argv[0])) {
    return { ok: false, detail: `启动命令不可用：${argv[0] || '(空)'}` };
  }

  const release = await acquireComfyRestartLock(port, timeoutMs);
  if (!release) {
    return { ok: false, detail: '等待跨进程重启锁超时' };
  }

  try {
    const t0 = Date.now();
    // 队列还有别的任务在跑时不强杀，退回温和释放
    try {
      const q = (await comfyFetchJson(`${url}/queue`, { method: 'GET' }, 4000)) as {
        queue_running?: unknown[];
        queue_pending?: unknown[];
      };
      if ((q.queue_running?.length ?? 0) > 0 || (q.queue_pending?.length ?? 0) > 0) {
        return { ok: false, detail: 'ComfyUI 队列仍有其他任务在跑，跳过重启' };
      }
    } catch {
      // 没在线则直接拉起
    }

    const pids = findComfyPidsByPort(port);
    for (const pid of pids) {
      spawnSync('taskkill', ['/PID', String(pid), '/F', '/T'], { windowsHide: true });
    }
    for (let i = 0; i < 16 && findComfyPidsByPort(port).length > 0; i += 1) {
      await new Promise((r) => setTimeout(r, 500));
    }

    const child = launchComfy(argv);

    while (Date.now() - t0 < timeoutMs) {
      child.check();
      try {
        const res = await fetch(`${url}/system_stats`, { signal: AbortSignal.timeout(3000) });
        if (res.ok) {
          return { ok: true, detail: `ComfyUI 已重启就绪（${Math.round((Date.now() - t0) / 1000)} 秒）` };
        }
      } catch {
        // 尚未就绪
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
    return { ok: false, detail: `重启超过 ${Math.round(timeoutMs / 1000)} 秒仍未就绪` };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  } finally {
    release();
  }
}

/** 将本地图片上传到 ComfyUI input 目录，返回 LoadImage 节点使用的文件名。 */
export async function uploadComfyImage(
  comfyUrl: string,
  bytes: Buffer,
  filename: string,
  signal?: AbortSignal,
): Promise<string> {
  const base = normalizeComfyUrl(comfyUrl);
  const safe = String(filename || 'input.png').replace(/[^\w.-]+/g, '_') || 'input.png';
  const sniffed = sniffStudioImage(bytes);
  const mime = sniffed?.mime ?? 'image/png';
  const form = new FormData();
  form.append('image', new Blob([new Uint8Array(bytes)], { type: mime }), safe);
  form.append('overwrite', 'true');
  form.append('type', 'input');

  const res = (await comfyFetchJson(`${base}/upload/image`, { method: 'POST', body: form }, 60_000, signal)) as {
    name?: string;
    subfolder?: string;
  };
  const name = String(res?.name ?? '').trim();
  const sub = String(res?.subfolder ?? '').trim();
  if (!name) throw new Error('ComfyUI 上传接口未返回有效文件名');
  return sub ? `${sub}/${name}` : name;
}

/** 记录本进程最近一次跑过的架构，避免每次都多余探测 /history。 */
const lastArchByUrl = new Map<string, ComfyArchKind>();

/** 执行一次完整的本地 ComfyUI 生图（支持五大内置架构、自定义工作流、多图参考与图生图重绘）。 */
export async function generateComfyImages(input: ComfyGenerateInput): Promise<ComfyGenerateResult> {
  const { profile, prompt, negative, size, count, loras, signal, onProgress } = input;
  const base = normalizeComfyUrl(profile.comfyUrl);
  const arch = normalizeComfyArch(profile.comfyArch);
  const preset = COMFY_ARCH_PRESETS[arch];
  const seed = typeof input.seed === 'number' && Number.isFinite(input.seed) && input.seed >= 0
    ? Math.floor(input.seed)
    : Math.floor(Math.random() * 1e15);
  const timeoutMs = Math.max(60_000, Math.min(1_200_000, (profile.timeoutSec || 300) * 1000));
  const notes: string[] = [];

  onProgress?.('正在检查本地 ComfyUI 服务…');
  const started = await ensureComfyReady(base, input.autoStart ? input.launchCommand ?? '' : undefined, signal, onProgress);
  if (started) notes.push('已自动启动本地 ComfyUI');
  const workflow = input.customWorkflowGraph ?? await input.loadWorkflow?.();

  // 1. 跨架构切换显存保护（默认温和 POST /free；可选重启）
  const prevArch = started ? '' : lastArchByUrl.get(base) || (await detectResidentComfyArch(base));
  if (prevArch && arch !== 'custom' && prevArch !== arch) {
    if (input.restartOnArchSwitch && input.launchCommand?.trim()) {
      onProgress?.(`架构从 ${prevArch} 切换到 ${arch}，正在重启 ComfyUI 清理显存…`);
      const rr = await restartComfyProcess(base, input.launchCommand.trim());
      if (rr.ok) {
        notes.push(rr.detail);
      } else {
        notes.push(`自动重启未执行（${rr.detail}），已改用温和释放显存`);
        await freeComfyMemory(base);
      }
    } else if (input.freeBeforeArchSwitch !== false) {
      onProgress?.(`架构从 ${prevArch} 切换到 ${arch}，正在释放旧模型显存…`);
      const freed = await freeComfyMemory(base);
      if (freed) notes.push(`切换架构（${prevArch} → ${arch}）前已自动释放显存`);
    }
  }

  // 2. 上传底图与参考图到 ComfyUI input
  let uploadedInitName: string | undefined;
  if (input.initImage) {
    onProgress?.('正在上传重绘底图到 ComfyUI…');
    uploadedInitName = await uploadComfyImage(base, input.initImage.bytes, input.initImage.filename, signal);
  }

  const uploadedRefNames: string[] = [];
  if (input.refPaths?.length) {
    onProgress?.(`正在上传 ${input.refPaths.length} 张素材库参考图…`);
    for (let i = 0; i < input.refPaths.length; i += 1) {
      const p = input.refPaths[i];
      if (!existsSync(p)) continue;
      const bytes = readFileSync(p);
      const uploaded = await uploadComfyImage(base, bytes, `ref_${i + 1}_${basename(p)}`, signal);
      uploadedRefNames.push(uploaded);
    }
  }

  // 3. 构造或渲染 API 工作流图
  const { width, height } = parseComfySize(size || profile.size || preset.defaultSize, preset.sizeStep);
  const steps = Math.max(1, Math.min(120, Math.round(input.steps ?? profile.comfySteps ?? preset.defaultSteps)));
  const cfg = Math.max(0, Math.min(30, Number(input.cfg ?? profile.comfyCfg ?? preset.defaultCfg)));
  const sampler = (input.sampler || profile.comfySampler || preset.defaultSampler).trim() || 'euler';
  const scheduler = (input.scheduler || profile.comfyScheduler || preset.defaultScheduler).trim() || 'simple';
  const denoise = uploadedInitName ? Math.min(0.98, Math.max(0.05, Number(input.denoise ?? 0.55) || 0.55)) : 1.0;

  let graph: ComfyApiGraph;
  if (workflow) {
    const allUploaded = uploadedInitName ? [uploadedInitName, ...uploadedRefNames] : uploadedRefNames;
    graph = renderCustomComfyWorkflow({
      template: workflow,
      prompt,
      negative,
      width,
      height,
      count,
      seed,
      steps,
      cfg,
      sampler,
      scheduler,
      denoise,
      loras,
      disabledLoraKeys: input.disabledLoraKeys,
      uploadedImages: allUploaded,
      arch,
      notesOut: notes,
    });
  } else {
    if (arch === 'custom') {
      throw new Error('当前档案为「自定义工作流」模式，请先在档案里导入并绑定一个 ComfyUI 工作流 JSON');
    }
    graph = buildBuiltinComfyGraph({
      profile,
      prompt,
      negative,
      size: `${width}x${height}`,
      count,
      seed,
      loras,
      uploadedRefNames,
      uploadedInitName,
      denoise,
      steps,
      cfg,
      sampler,
      scheduler,
    });
  }

  // 4. 提交任务到 ComfyUI /prompt
  onProgress?.('正在提交工作流到 ComfyUI 队列…');
  const submitted = (await comfyFetchJson(
    `${base}/prompt`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: graph }),
    },
    20_000,
    signal,
  )) as { prompt_id?: string; error?: unknown; node_errors?: unknown };

  const promptId = String(submitted?.prompt_id ?? '').trim();
  if (!promptId) {
    const errText = submitted?.node_errors
      ? brief(JSON.stringify(submitted.node_errors), 420)
      : brief(JSON.stringify(submitted?.error ?? {}), 320);
    throw new Error(`ComfyUI 校验工作流未通过：${errText}`);
  }

  // 5. 轮询 /history/{promptId} 直到完成或失败/取消
  const startedAt = Date.now();
  const historyUrl = `${base}/history/${encodeURIComponent(promptId)}`;
  let disconnected = false;
  let outputImages: Array<{ filename: string; subfolder?: string; type?: string }> = [];

  const onAbort = () => {
    void interruptComfy(base);
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    for (;;) {
      if (signal?.aborted) throw new Error('已取消本次本地生成');
      const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
      if (Date.now() - startedAt > timeoutMs) {
        await interruptComfy(base);
        throw new Error(`本地 ComfyUI 生成超时（已超过 ${Math.round(timeoutMs / 1000)} 秒），已自动发送中断指令`);
      }

      onProgress?.(`ComfyUI 推理中（${preset.label}，已耗时 ${elapsedSec} 秒）…`);
      await sleepAbortable(disconnected ? 1000 : 1200, signal);

      let hist: Record<
        string,
        {
          status?: { status_str?: string; messages?: unknown };
          outputs?: Record<string, { images?: Array<{ filename: string; subfolder?: string; type?: string }> }>;
        }
      >;
      try {
        hist = await comfyFetchJson(historyUrl, { method: 'GET' }, 12_000, signal) as typeof hist;
        disconnected = false;
      } catch (err) {
        if (!(err instanceof ComfyConnectionError)) throw err;
        if (disconnected) {
          throw new Error('本地 ComfyUI 在生图过程中断开连接（可能因虚拟内存或显存不足崩溃退出），可点击「启动 ComfyUI」重新拉起后再试；若频繁发生，建议扩容 Windows 页面文件或在启动参数加入 --disable-pinned-memory。');
        }
        disconnected = true;
        continue;
      }
      const entry = hist?.[promptId];
      if (!entry) continue;

      if (entry.status?.status_str === 'error') {
        const rawMsg = JSON.stringify(entry.status.messages ?? {});
        throw new Error(`ComfyUI 执行报错：${formatComfyExecutionError(rawMsg)}`);
      }
      if (entry.status?.status_str === 'success' || entry.outputs) {
        const imgs = Object.values(entry.outputs ?? {})
          .flatMap((o) => o.images ?? [])
          .filter((im) => im && typeof im.filename === 'string' && (im.type ?? 'output') === 'output');
        if (imgs.length > 0 || entry.status?.status_str === 'success') {
          outputImages = imgs;
          break;
        }
      }
    }
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }

  if (outputImages.length === 0) {
    throw new Error('ComfyUI 执行完成但未产出任何图片（请确认工作流包含 SaveImage 节点）');
  }

  // 6. 下载成图字节并做魔数校验
  onProgress?.(`正在取回 ${Math.min(outputImages.length, Math.max(1, count))} 张成图…`);
  const images: ComfyGeneratedImage[] = [];
  for (const im of outputImages.slice(0, Math.max(1, count))) {
    const q = new URLSearchParams({
      filename: im.filename,
      subfolder: im.subfolder ?? '',
      type: im.type ?? 'output',
    });
    const res = await fetch(`${base}/view?${q.toString()}`, { signal: combineSignal(30_000, signal) });
    if (!res.ok) throw new Error(`从 ComfyUI 取图失败（HTTP ${res.status}，${im.filename}）`);
    const bytes = Buffer.from(await res.arrayBuffer());
    const sniffed = sniffStudioImage(bytes);
    if (!sniffed) continue;
    images.push({ bytes, ext: sniffed.ext, mime: sniffed.mime });
  }

  if (images.length === 0) {
    throw new Error('取回的文件不是有效图片格式');
  }

  if (arch !== 'custom') lastArchByUrl.set(base, arch);
  return { images, seed, arch, notes };
}
