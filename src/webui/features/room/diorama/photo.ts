import type { WebGLRenderer } from 'three';

export type CaptureRef = { current: (() => string) | null };

// 以角色脚下的锚点合成，单独还原贴纸的等比留白和呼吸缩放，排除界面与外层透视效果。
function drawCompanion(ctx: CanvasRenderingContext2D, host: HTMLElement) {
  const stand = host.parentElement?.querySelector<HTMLElement>('.cw-room-stand.is-3d');
  const img = stand?.querySelector('img');
  if (!stand || !img || !img.complete || !img.naturalWidth) return;
  const style = getComputedStyle(stand);
  const scale = new DOMMatrixReadOnly(style.transform);
  const transform = getComputedStyle(img).transform;
  const breathe = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);
  const box = parseFloat(style.width);
  const ratio = box / Math.max(img.naturalWidth, img.naturalHeight);
  const w = img.naturalWidth * ratio, h = img.naturalHeight * ratio;
  ctx.save();
  ctx.scale(ctx.canvas.width / host.clientWidth, ctx.canvas.height / host.clientHeight);
  ctx.translate(parseFloat(style.left), parseFloat(style.top));
  ctx.scale(scale.a * breathe.a, scale.d * breathe.d);
  ctx.globalAlpha = Number(style.opacity);
  ctx.drawImage(img, -w / 2, -.44 * box - h / 2, w, h);
  ctx.restore();
}

export function capturePhoto(host: HTMLElement, renderer: WebGLRenderer, sky: [string, string], render: () => void,
  drawBackdrop?: (ctx: CanvasRenderingContext2D, width: number, height: number) => void): string {
  const photo = document.createElement('canvas');
  const ctx = photo.getContext('2d');
  if (!ctx) throw new Error('当前设备无法合成照片');
  const previous = renderer.getPixelRatio();
  const longest = Math.max(host.clientWidth, host.clientHeight);
  try {
    renderer.setPixelRatio(Math.min(1920 / longest, Math.max(previous, 1600 / longest)));
    render();
    photo.width = renderer.domElement.width;
    photo.height = renderer.domElement.height;
    const gradient = ctx.createLinearGradient(0, 0, 0, photo.height);
    gradient.addColorStop(0, sky[0]);
    gradient.addColorStop(1, sky[1]);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, photo.width, photo.height);
    drawBackdrop?.(ctx, photo.width, photo.height);
    ctx.drawImage(renderer.domElement, 0, 0);
    drawCompanion(ctx, host);
  } finally {
    renderer.setPixelRatio(previous);
    render();
  }
  return photo.toDataURL('image/png');
}
