/**
 * 当前主会话（session-main.jsonl）图片附件引用体检与安全剥离工具。
 * 仅移除会话上下文中的 context.blobs 引用，完整保留对话正文、记忆库、工坊相册与 data/media 原图。
 */
import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

export interface SessionBlobsStatus {
  available: boolean;
  filePath: string;
  totalLines: number;
  blobLines: number;
  totalBlobs: number;
  studioBlobs: number;
  otherBlobs: number;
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

function formatDateStamp(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/** 只读统计当前主会话上下文中残留的图片/附件引用数量。 */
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
      warning: false,
    };
  }
  const raw = readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  let blobLines = 0;
  let totalBlobs = 0;
  let studioBlobs = 0;
  let otherBlobs = 0;

  for (const line of lines) {
    try {
      const obj = JSON.parse(line) as { context?: { blobs?: unknown } };
      const blobs = obj?.context?.blobs;
      if (!Array.isArray(blobs) || blobs.length === 0) continue;
      blobLines += 1;
      for (const b of blobs) {
        totalBlobs += 1;
        if (isStudioBlobEntry(b)) studioBlobs += 1;
        else otherBlobs += 1;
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
    warning: totalBlobs >= WARNING_THRESHOLD,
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
