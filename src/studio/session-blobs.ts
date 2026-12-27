/**
 * 当前主会话（session-main.jsonl）图片附件引用体检与安全剥离工具。
 * 仅移除会话上下文中的 context.blobs 引用，完整保留对话正文、记忆库、工坊相册与 data/media 原图。
 */
import { copyFileSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

export interface SessionBlobsStatus {
  available: boolean;
  filePath: string;
  totalLines: number;
  blobLines: number;
  totalBlobs: number;
  studioBlobs: number;
  otherBlobs: number;
  totalBytes: number;
  studioBytes: number;
  otherBytes: number;
  sizedBlobs: number;
  warning: boolean;
}

export interface SessionBlobsStripResult {
  ok: boolean;
  removedBlobs: number;
  removedLines: number;
  keptBlobs: number;
  backupFile: string;
  status: SessionBlobsStatus;
}

const WARNING_THRESHOLD = 12;
const WARNING_BYTES = 8 * 1024 * 1024;

/** 根据插件数据目录定位宿主主会话文件（通常位于上一级目录的 session-main.jsonl）。 */
export function resolveSessionMainPath(dataDir: string): string {
  return resolve(join(dataDir, '..', 'session-main.jsonl'));
}

function isStudioBlobEntry(blob: unknown): boolean {
  if (!blob || typeof blob !== 'object') return false;
  const o = blob as Record<string, unknown>;
  const name = String(o.name ?? '');
  const fallback = String(o.fallbackText ?? '');
  return /^img-\d{6}-/i.test(name) || fallback.includes('工坊生图');
}

/** 估算或读取单条会话图片引用的真实体积（字节），优先从宿主 media 目录读取磁盘文件大小。 */
function resolveBlobByteSize(blob: unknown, mediaDir: string): number | null {
  if (!blob || typeof blob !== 'object') return null;
  const o = blob as Record<string, unknown>;
  if (typeof o.size === 'number' && Number.isFinite(o.size) && o.size >= 0) return Math.round(o.size);
  if (typeof o.byteLength === 'number' && Number.isFinite(o.byteLength) && o.byteLength >= 0) return Math.round(o.byteLength);
  if (typeof o.handle === 'string') {
    const match = /^log:([^/\\]+)$/.exec(o.handle.trim());
    if (match) {
      const candidate = join(mediaDir, match[1]);
      try {
        if (existsSync(candidate)) return statSync(candidate).size;
      } catch {
        // 忽略单个已失效或无权访问的媒体文件
      }
    }
  }
  const inline = typeof o.bytes === 'string' ? o.bytes : typeof o.data === 'string' ? o.data : '';
  if (inline) {
    const payload = inline.includes(',') ? inline.slice(inline.indexOf(',') + 1) : inline;
    const clean = payload.replace(/\s+/g, '');
    if (clean.length > 0) {
      const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
      return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
    }
  }
  return null;
}

function formatDateStamp(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/** 只读统计当前主会话上下文中残留的图片/附件引用数量与总体积。 */
export function inspectSessionBlobs(dataDir: string): SessionBlobsStatus {
  const filePath = resolveSessionMainPath(dataDir);
  if (!existsSync(filePath)) {
    return {
      available: false,
      filePath,
      totalLines: 0,
      blobLines: 0,
      totalBlobs: 0,
      studioBlobs: 0,
      otherBlobs: 0,
      totalBytes: 0,
      studioBytes: 0,
      otherBytes: 0,
      sizedBlobs: 0,
      warning: false,
    };
  }
  const mediaDir = join(dirname(filePath), 'media');
  const raw = readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  let blobLines = 0;
  let totalBlobs = 0;
  let studioBlobs = 0;
  let otherBlobs = 0;
  let totalBytes = 0;
  let studioBytes = 0;
  let otherBytes = 0;
  let sizedBlobs = 0;

  for (const line of lines) {
    try {
      const obj = JSON.parse(line) as { context?: { blobs?: unknown } };
      const blobs = obj?.context?.blobs;
      if (!Array.isArray(blobs) || blobs.length === 0) continue;
      blobLines += 1;
      for (const b of blobs) {
        totalBlobs += 1;
        const studio = isStudioBlobEntry(b);
        if (studio) studioBlobs += 1;
        else otherBlobs += 1;
        const size = resolveBlobByteSize(b, mediaDir);
        if (size !== null) {
          sizedBlobs += 1;
          totalBytes += size;
          if (studio) studioBytes += size;
          else otherBytes += size;
        }
      }
    } catch {
      // 跳过单行损坏记录，不中断统计
    }
  }

  return {
    available: true,
    filePath,
    totalLines: lines.length,
    blobLines,
    totalBlobs,
    studioBlobs,
    otherBlobs,
    totalBytes,
    studioBytes,
    otherBytes,
    sizedBlobs,
    warning: totalBlobs >= WARNING_THRESHOLD || totalBytes >= WARNING_BYTES,
  };
}

/**
 * 安全移出当前主会话中的历史图片附件引用：
 * - 自动在同目录生成 .bak 完整备份；
 * - 支持通过 keepRecent 保留最近 N 条含图消息（默认 0 表示全部移出）；
 * - 仅删除 context.blobs 字段，不删对话正文、不删记忆、不删任何原图文件。
 */
export function stripSessionBlobs(
  dataDir: string,
  opts: { keepRecent?: number } = {},
): SessionBlobsStripResult {
  const filePath = resolveSessionMainPath(dataDir);
  if (!existsSync(filePath)) {
    throw new Error('未找到宿主主会话文件 session-main.jsonl，无法执行清理');
  }

  const keepRecent = Math.max(0, Math.min(20, Math.round(Number(opts.keepRecent ?? 0)) || 0));
  const raw = readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);

  // 第一遍找出所有含 context.blobs 的行号
  const blobLineIndices: number[] = [];
  const parsedCache: Array<{ obj?: Record<string, unknown>; raw: string }> = lines.map((line, idx) => {
    try {
      const obj = JSON.parse(line) as Record<string, unknown>;
      const ctx = obj?.context as Record<string, unknown> | undefined;
      if (ctx && Array.isArray(ctx.blobs) && ctx.blobs.length > 0) {
        blobLineIndices.push(idx);
      }
      return { obj, raw: line };
    } catch {
      return { raw: line };
    }
  });

  if (blobLineIndices.length === 0) {
    return {
      ok: true,
      removedBlobs: 0,
      removedLines: 0,
      keptBlobs: 0,
      backupFile: '',
      status: inspectSessionBlobs(dataDir),
    };
  }

  const keepSet = new Set<number>(keepRecent > 0 ? blobLineIndices.slice(-keepRecent) : []);
  let removedBlobs = 0;
  let removedLines = 0;
  let keptBlobs = 0;

  const outLines: string[] = [];
  for (let i = 0; i < parsedCache.length; i += 1) {
    const entry = parsedCache[i];
    const obj = entry.obj;
    const ctx = obj?.context as Record<string, unknown> | undefined;
    if (obj && ctx && Array.isArray(ctx.blobs) && ctx.blobs.length > 0) {
      if (keepSet.has(i)) {
        keptBlobs += ctx.blobs.length;
        outLines.push(entry.raw);
      } else {
        removedBlobs += ctx.blobs.length;
        removedLines += 1;
        const nextCtx = { ...ctx };
        delete nextCtx.blobs;
        outLines.push(JSON.stringify({ ...obj, context: nextCtx }));
      }
    } else {
      outLines.push(entry.raw);
    }
  }

  if (removedLines === 0) {
    return {
      ok: true,
      removedBlobs: 0,
      removedLines: 0,
      keptBlobs,
      backupFile: '',
      status: inspectSessionBlobs(dataDir),
    };
  }

  // 先做完整备份，再原子写回
  const now = new Date();
  const backupName = `session-main.jsonl.bak-${formatDateStamp(now)}-before-blob-strip-${Math.floor(now.getTime() / 1000)}`;
  const backupPath = join(dirname(filePath), backupName);
  copyFileSync(filePath, backupPath);

  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmpPath, `${outLines.join('\n')}\n`, 'utf8');
  renameSync(tmpPath, filePath);

  return {
    ok: true,
    removedBlobs,
    removedLines,
    keptBlobs,
    backupFile: basename(backupPath),
    status: inspectSessionBlobs(dataDir),
  };
}
