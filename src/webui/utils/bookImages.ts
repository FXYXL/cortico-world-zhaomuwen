import type { WebUiPanelContext } from '../api/types';
import { runWithConcurrency } from './viewCache';

/** 浏览器端硬件加速轻压图片（长边封顶 1600px 高清 JPEG，单张 ~180KB，保证百张回忆册秒开不卡）。 */
const compressDataUrlForBook = (dataUrl: string, maxEdge = 1600, quality = 0.86): Promise<string> =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          resolve(dataUrl);
          return;
        }
        const scale = Math.max(w, h) > maxEdge ? maxEdge / Math.max(w, h) : 1;
        const tw = Math.max(1, Math.round(w * scale));
        const th = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = tw;
        canvas.height = th;
        const ctx2d = canvas.getContext('2d');
        if (!ctx2d) {
          resolve(dataUrl);
          return;
        }
        ctx2d.fillStyle = '#FFFFFF';
        ctx2d.fillRect(0, 0, tw, th);
        ctx2d.drawImage(img, 0, 0, tw, th);
        const jpeg = canvas.toDataURL('image/jpeg', quality);
        // 只有确实更小时才用压缩版
        resolve(jpeg.length > 0 && jpeg.length < dataUrl.length ? jpeg : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });

export async function bindBookImages(
  ctx: WebUiPanelContext,
  book: { content: string; pendingImageIds?: string[] },
  quality: 'hd' | 'original',
  progress: (message: string) => void,
) {
  const pending = book.pendingImageIds ?? [];
  if (!pending.length) return book.content;
  const resolved = new Map<string, string>();
  let done = 0;
  await runWithConcurrency(pending, 6, () => ctx.signal.aborted, async id => {
    try {
      const image = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_gallery_image', [id]);
      if (image?.ok && image.dataUrl) {
        resolved.set(id, quality === 'hd' ? await compressDataUrlForBook(image.dataUrl) : image.dataUrl);
      }
    } catch {
      // 单张读取失败时忽略，不阻断整本导出
    }
    progress(`正在装订照片 ${++done} / ${pending.length}…`);
  });
  if (ctx.signal.aborted) throw new Error('已取消装订');
  return book.content.replace(/src="__CW_BOOK_IMG_([^"'\s]+)__"/g, (_m, id: string) => `src="${resolved.get(id) || ''}"`);
}
