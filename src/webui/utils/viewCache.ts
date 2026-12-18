/**
 * 前端轻量内存缓存与并发限流器：
 * - 页面视图缓存（Stale-While-Revalidate）：切回日程/记忆库/工坊等页签时 0ms 先展示上次内容，后台静默刷新；
 * - 缩略图缓存（最多保留 320 张轻量 JPEG 缩略图），翻页或切页回来免重复拉取；
 * - 并发队列限流：避免相册一页 24 张图同时发 24 个请求占满同源连接池、拖卡主对话窗口。
 *
 * @author admin
 */

import type { StudioGalleryRecord, WebUiPanelContext } from '../api/types';

const viewCacheMap = new Map<string, unknown>();
const thumbCacheMap = new Map<string, string>();
const fullImageCacheMap = new Map<string, { dataUrl: string; record?: StudioGalleryRecord }>();
const inflightFullMap = new Map<string, Promise<{ dataUrl: string; record?: StudioGalleryRecord } | null>>();
const MAX_THUMB_CACHE = 320;
const MAX_FULL_IMAGE_CACHE = 16;

export function getViewCache<T>(key: string): T | null {
  return viewCacheMap.has(key) ? (viewCacheMap.get(key) as T) : null;
}

export function setViewCache<T>(key: string, value: T): void {
  viewCacheMap.set(key, value);
}

export function getThumbCache(key: string): string | undefined {
  return thumbCacheMap.get(key);
}

export function setThumbCache(key: string, dataUrl: string): void {
  if (!key || !dataUrl) return;
  if (thumbCacheMap.has(key)) thumbCacheMap.delete(key);
  thumbCacheMap.set(key, dataUrl);
  while (thumbCacheMap.size > MAX_THUMB_CACHE) {
    const oldest = thumbCacheMap.keys().next().value;
    if (oldest === undefined) break;
    thumbCacheMap.delete(oldest);
  }
}

export function getFullImageCache(key: string): { dataUrl: string; record?: StudioGalleryRecord } | undefined {
  return fullImageCacheMap.get(key);
}

export function setFullImageCache(key: string, value: { dataUrl: string; record?: StudioGalleryRecord }): void {
  if (!key || !value?.dataUrl) return;
  if (fullImageCacheMap.has(key)) fullImageCacheMap.delete(key);
  fullImageCacheMap.set(key, value);
  while (fullImageCacheMap.size > MAX_FULL_IMAGE_CACHE) {
    const oldest = fullImageCacheMap.keys().next().value;
    if (oldest === undefined) break;
    fullImageCacheMap.delete(oldest);
  }
}

/** 按需拉取无损原图（带 16 张 LRU 缓存与同图并发去重），供所有大图灯箱与下载入口复用。 */
export async function fetchFullGalleryImage(
  ctx: WebUiPanelContext,
  galleryId: string,
): Promise<{ dataUrl: string; record?: StudioGalleryRecord } | null> {
  const id = String(galleryId || '').trim();
  if (!id) return null;
  const cached = getFullImageCache(id);
  if (cached) return cached;
  const pending = inflightFullMap.get(id);
  if (pending) return pending;
  const task = ctx
    .invoke<{ ok: boolean; dataUrl?: string; record?: StudioGalleryRecord }>('studio_gallery_image', [id, 'full'])
    .then((res) => {
      if (res?.ok && res.dataUrl) {
        const entry = { dataUrl: res.dataUrl, record: res.record };
        setFullImageCache(id, entry);
        return entry;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      inflightFullMap.delete(id);
    });
  inflightFullMap.set(id, task);
  return task;
}

/** 受控并发执行异步队列；shouldStop 返回 true 时立即放弃后续排队任务。 */
export async function runWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  shouldStop: () => boolean,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  const maxWorkers = Math.max(1, Math.min(limit, items.length));
  let cursor = 0;
  const runners = Array.from({ length: maxWorkers }, async () => {
    while (cursor < items.length) {
      if (shouldStop()) return;
      const idx = cursor;
      cursor += 1;
      await worker(items[idx]);
    }
  });
  await Promise.all(runners);
}
