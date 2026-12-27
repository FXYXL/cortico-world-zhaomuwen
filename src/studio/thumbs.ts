/**
 * 相册轻量磁盘缩略图缓存（零外部依赖、全异步非阻塞）：
 * - 缓存路径：<dataDir>/studio/.thumbs/<id>-w<maxWidth>.jpg；
 * - 命中缓存时直接异步读盘（通常 20–40 KB），避免相册一页 24 张原图（~48 MB）堵死连接池与渲染进程；
 * - Windows 下使用异步 System.Drawing 缩放（全局最多 2 并发 + 同图合并去重），其他平台或失败时优雅回退原图。
 *
 * @author admin
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { readFile, rename, unlink } from 'node:fs/promises';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { sniffStudioImage, studioRootDir } from './library.ts';
import { probeImageDimensions, readGalleryRecords, resolveGalleryImagePath } from './imggen-store.ts';
import type { StudioGalleryRecord } from './imggen-types.ts';

const THUMBS_DIR = '.thumbs';
const SMALL_IMAGE_THRESHOLD_BYTES = 85 * 1024;
const MAX_CONCURRENT_RESIZE = 2;

let activeResizes = 0;
const resizeWaitQueue: Array<() => void> = [];
const inflightThumbs = new Map<string, Promise<string | null>>();

function acquireResizeSlot(): Promise<void> {
  if (activeResizes < MAX_CONCURRENT_RESIZE) {
    activeResizes += 1;
    return Promise.resolve();
  }
  return new Promise((resolveSlot) => {
    resizeWaitQueue.push(() => {
      activeResizes += 1;
      resolveSlot();
    });
  });
}

function releaseResizeSlot(): void {
  activeResizes = Math.max(0, activeResizes - 1);
  const next = resizeWaitQueue.shift();
  if (next) next();
}

export function studioThumbsDir(dataDir: string): string {
  return join(studioRootDir(dataDir), THUMBS_DIR);
}

function thumbFilePath(dataDir: string, recordId: string, maxWidth: number): string {
  const safeId = String(recordId || 'img').replace(/[^\w.-]/g, '_');
  const safeW = Math.max(120, Math.min(1024, Math.round(maxWidth || 420)));
  return join(studioThumbsDir(dataDir), `${safeId}-w${safeW}.jpg`);
}

function isFreshThumb(srcPath: string, thumbPath: string): boolean {
  try {
    if (!existsSync(thumbPath)) return false;
    const srcStat = statSync(srcPath);
    const thumbStat = statSync(thumbPath);
    return thumbStat.size > 0 && thumbStat.mtimeMs >= srcStat.mtimeMs;
  } catch {
    return false;
  }
}

function generateThumbWin32(srcPath: string, thumbPath: string, maxWidth: number, forNote: boolean): Promise<boolean> {
  return new Promise((resolveOk) => {
    const tmpPath = `${thumbPath}.${process.pid}.${Date.now()}.tmp`;
    const escSrc = srcPath.replace(/'/g, "''");
    const escTmp = tmpPath.replace(/'/g, "''");
    const escDst = thumbPath.replace(/'/g, "''");
    const script = [
      "$ErrorActionPreference='Stop'",
      'Add-Type -AssemblyName System.Drawing',
      `$img=[System.Drawing.Image]::FromFile('${escSrc}')`,
      'try {',
      `  $mw=${maxWidth}`,
      forNote ? '  $edge=[Math]::Max($img.Width,$img.Height)' : '  $edge=$img.Width',
      '  $scale=[Math]::Min(1.0, $mw / [double]$edge)',
      '  $nw=[Math]::Max(1, [int][Math]::Round($img.Width * $scale))',
      '  $nh=[Math]::Max(1, [int][Math]::Round($img.Height * $scale))',
      '  $bmp=New-Object System.Drawing.Bitmap $nw,$nh',
      '  try {',
      '    $g=[System.Drawing.Graphics]::FromImage($bmp)',
      '    try {',
      '      $g.InterpolationMode=[System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic',
      '      $g.SmoothingMode=[System.Drawing.Drawing2D.SmoothingMode]::HighQuality',
      '      $g.Clear([System.Drawing.Color]::White)',
      '      $g.DrawImage($img, 0, 0, $nw, $nh)',
      '    } finally { $g.Dispose() }',
      '    $enc=[System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" } | Select-Object -First 1',
      '    $ep=New-Object System.Drawing.Imaging.EncoderParameters 1',
      '    $ep.Param[0]=New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality, [long]82)',
      `    $bmp.Save('${escTmp}', $enc, $ep)`,
      '  } finally { $bmp.Dispose() }',
      '} finally { $img.Dispose() }',
      `Move-Item -LiteralPath '${escTmp}' -Destination '${escDst}' -Force`,
    ].join('\n');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
      { timeout: 15_000, windowsHide: true },
      (err) => {
        if (err) {
          try {
            if (existsSync(tmpPath)) unlinkSync(tmpPath);
          } catch {
            // 忽略临时文件清理异常
          }
          resolveOk(false);
          return;
        }
        resolveOk(existsSync(thumbPath));
      },
    );
  });
}

// 非 Windows 系统或系统绘图库不支持的格式，可使用本机已有的转码器。
async function generateNoteThumbFallback(src: string, dst: string, edge: number): Promise<boolean> {
  const tmp = dst + '.' + process.pid + '.tmp';
  try {
    await promisify(execFile)('ffmpeg', [
      '-nostdin', '-loglevel', 'error', '-protocol_whitelist', 'file', '-f', 'image2',
      '-pattern_type', 'none', '-i', src, '-frames:v', '1', '-map_metadata', '-1',
      '-vf', "scale='min(iw," + edge + ")':'min(ih," + edge + ")':force_original_aspect_ratio=decrease",
      '-q:v', '5', '-c:v', 'mjpeg', '-f', 'image2', '-update', '1', '-y', tmp,
    ], { timeout: 15000, windowsHide: true });
    await rename(tmp, dst);
    return true;
  } catch {
    await unlink(tmp).catch(() => {});
    return false;
  }
}

/** 浏览小图可跳过压缩，邀写一律强制生成缩略图，失败返回空值。 */
export async function ensureGalleryThumbFile(
  dataDir: string,
  record: StudioGalleryRecord,
  maxWidth = 420,
  forNote = false,
): Promise<string | null> {
  maxWidth = Math.max(120, Math.min(forNote ? 768 : 1024, Math.round(maxWidth) || 420));
  const srcPath = resolveGalleryImagePath(dataDir, record);
  if (!srcPath) return null;
  try {
    const srcStat = statSync(srcPath);
    if (!forNote && srcStat.size <= SMALL_IMAGE_THRESHOLD_BYTES) return null;
  } catch {
    return null;
  }
  // 邀写缓存独立命名，避免命中旧版只限制宽度的竖图。
  const path = thumbFilePath(dataDir, record.id, maxWidth);
  const dstPath = forNote ? path.replace(/\.jpg$/, '-note.jpg') : path;
  if (isFreshThumb(srcPath, dstPath)) return dstPath;
  if (!forNote && process.platform !== 'win32') return null;

  const existing = inflightThumbs.get(dstPath);
  if (existing) return existing;

  const task = (async () => {
    await acquireResizeSlot();
    try {
      if (isFreshThumb(srcPath, dstPath)) return dstPath;
      mkdirSync(studioThumbsDir(dataDir), { recursive: true });
      if (process.platform === 'win32' && await generateThumbWin32(srcPath, dstPath, maxWidth, forNote)) return dstPath;
      if (forNote && await generateNoteThumbFallback(srcPath, dstPath, maxWidth)) return dstPath;
      return null;
    } catch {
      return null;
    } finally {
      releaseResizeSlot();
      inflightThumbs.delete(dstPath);
    }
  })();

  inflightThumbs.set(dstPath, task);
  return task;
}

// 邀写只允许发送经过校验的缩略图，绝不使用相册浏览接口的原图回退。
export async function readGalleryNoteThumb(dataDir: string, record: StudioGalleryRecord): Promise<Buffer> {
  const limit = 256 * 1024;
  for (const edge of [768, 512]) {
    const path = await ensureGalleryThumbFile(dataDir, record, edge, true);
    if (!path) break;
    if (statSync(path).size > limit) continue;
    const bytes = await readFile(path);
    const dims = probeImageDimensions(bytes);
    if (bytes.length <= limit && sniffStudioImage(bytes)?.mime === 'image/jpeg'
      && dims && dims.width > 0 && dims.height > 0 && Math.max(dims.width, dims.height) <= edge
      && bytes.subarray(-2).toString('hex') === 'ffd9') return bytes;
  }
  throw new Error('无法生成安全的轻缩略图，未发送照片。');
}

/** 同步读取已命中的缩略图 DataURL；若未命中则在后台静默预热缓存并返回 null。 */
export function readGalleryThumbSyncIfCached(
  dataDir: string,
  record: StudioGalleryRecord,
  maxWidth = 420,
): string | null {
  const srcPath = resolveGalleryImagePath(dataDir, record);
  if (!srcPath) return null;
  const dstPath = thumbFilePath(dataDir, record.id, maxWidth);
  if (isFreshThumb(srcPath, dstPath)) {
    try {
      const bytes = readFileSync(dstPath);
      if (bytes.length > 0) return `data:image/jpeg;base64,${bytes.toString('base64')}`;
    } catch {
      // 读缩略图失败时回退原图
    }
  }
  void ensureGalleryThumbFile(dataDir, record, maxWidth);
  return null;
}

/** 异步读取相册图片（mode=thumb 优先返回轻量缩略图，mode=full 返回无损原图）。 */
export async function readGalleryImageAsync(
  dataDir: string,
  idOrFilename: string,
  mode: 'thumb' | 'full' = 'full',
  maxWidth = 420,
): Promise<
  | { ok: true; dataUrl: string; record: StudioGalleryRecord; absPath: string; isThumb: boolean }
  | { ok: false; error: string }
> {
  const records = readGalleryRecords(dataDir);
  const q = String(idOrFilename ?? '').trim();
  const hit = records.find((r) => r.id === q || r.filename === q || r.relPath === q);
  if (!hit) return { ok: false, error: '未在相册中找到该图片记录' };
  const absPath = resolveGalleryImagePath(dataDir, hit);
  if (!absPath) return { ok: false, error: '相册图片文件已不存在' };

  if (mode === 'thumb') {
    const thumbPath = await ensureGalleryThumbFile(dataDir, hit, maxWidth);
    if (thumbPath) {
      try {
        const tBytes = await readFile(thumbPath);
        if (tBytes.length > 0) {
          return {
            ok: true,
            dataUrl: `data:image/jpeg;base64,${tBytes.toString('base64')}`,
            record: hit,
            absPath,
            isThumb: true,
          };
        }
      } catch {
        // 缩略图读取异常时回退原图
      }
    }
  }

  try {
    const bytes = await readFile(absPath);
    const sniffed = sniffStudioImage(bytes);
    if (!sniffed) return { ok: false, error: '图片格式校验失败' };
    return {
      ok: true,
      dataUrl: `data:${sniffed.mime};base64,${bytes.toString('base64')}`,
      record: hit,
      absPath,
      isThumb: false,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** 删除指定相册记录对应的磁盘缩略图缓存。 */
export function removeGalleryThumbs(dataDir: string, recordId: string): void {
  const dir = studioThumbsDir(dataDir);
  if (!existsSync(dir)) return;
  const prefix = `${String(recordId || '').replace(/[^\w.-]/g, '_')}-w`;
  try {
    for (const name of readdirSync(dir)) {
      if (name.startsWith(prefix)) {
        try {
          unlinkSync(join(dir, name));
        } catch {
          // 忽略单个文件删除失败
        }
      }
    }
  } catch {
    // 忽略目录遍历异常
  }
}
