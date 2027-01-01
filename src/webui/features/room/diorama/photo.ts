import type { WebGLRenderer } from 'three';

export type PhotoOptions = { includeBubbles?: boolean; guestVisitIds?: string[] };
export type CaptureRef = { current: ((options?: PhotoOptions) => string | Promise<string>) | null };

// 只在投影后的百分比坐标系排队，镜头放大时收紧间距和贴纸尺寸。
export function photoPose(index: number, count: number, scale: number) {
  const offset = index - (count - 1) / 2;
  const size = Math.min(scale, 1.25);
  return { x: 50 + offset * 13, y: 69 - Math.abs(offset) * 2, scale: size };
}

function drawSpeech(ctx: CanvasRenderingContext2D, host: Element, bubble: HTMLElement) {
  const text = bubble.textContent?.trim().replace(/\s+/g, ' ');
  const style = getComputedStyle(bubble);
  if (!text || style.opacity === '0' || style.display === 'none' || style.visibility === 'hidden') return;
  const font = parseFloat(style.fontSize) || 13;
  ctx.save();
  try {
    ctx.scale(ctx.canvas.width / host.clientWidth, ctx.canvas.height / host.clientHeight);
    ctx.font = font + 'px sans-serif';
    const limit = Math.min(host.clientWidth * .29, font * 19) - 20;
    const lines = [''];
    for (const char of text) {
      const i = lines.length - 1;
      if (ctx.measureText(lines[i] + char).width <= limit) lines[i] += char;
      else if (lines.length < 3) lines.push(char);
      else {
        lines[i] = Array.from(lines[i]).slice(0, -1).join('') + '…';
        break;
      }
    }
    const width = Math.max(...lines.map(line => ctx.measureText(line).width)) + 20;
    const height = font * 1.45 * lines.length + 12;
    const x = Math.max(0, Math.min(host.clientWidth - width, parseFloat(style.left) - width / 2));
    const y = Math.max(0, parseFloat(style.top) - height);
    ctx.fillStyle = style.backgroundColor;
    ctx.strokeStyle = style.borderColor;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, [14, 14, 14, 4]);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = style.color;
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => ctx.fillText(line, x + 10, y + 6 + (i + .5) * font * 1.45, width - 20));
  } finally {
    ctx.restore();
  }
}

// 仅取同一画面内的立绘与明确标为公开的客厅发言，不截取页面或读取提示文字。
export function drawActors(ctx: CanvasRenderingContext2D, host: HTMLElement | SVGSVGElement, options?: PhotoOptions) {
  const layer = host.parentElement;
  if (!layer) return;
  const self = layer.querySelector<HTMLElement>('.cw-room-stand.is-3d');
  const stands = Array.from(layer.querySelectorAll?.<HTMLElement>('.cw-room-guest-stand.is-3d') ?? []);
  if (self) stands.push(self);
  const actors = stands.flatMap(stand => {
    if (stand.dataset?.allowPhoto === 'false') return [];
    if (stand !== self && options?.guestVisitIds && !options.guestVisitIds.includes(stand.dataset.visitId ?? '')) return [];
    const img = stand.querySelector('img');
    if (!img?.complete || !img.naturalWidth || !img.naturalHeight) return [];
    const style = getComputedStyle(stand);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return [];
    const top = parseFloat(style.top);
    const depth = parseFloat(stand.dataset?.depth ?? '');
    return [{ stand, img, style, top, depth: Number.isFinite(depth) ? depth : top / host.clientHeight * 100,
      z: parseFloat(style.zIndex) || 0 }];
  });
  if (options?.guestVisitIds?.some(id => !actors.some(a => a.stand.dataset?.visitId === id))) {
    throw new Error('访客贴纸尚未就绪或授权已变化，请稍后再拍');
  }
  actors.sort((a, b) => a.depth - b.depth || a.z - b.z || a.top - b.top);
  const allowed = new Set<string>();
  for (const { stand, img, style, top } of actors) {
    const scale = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform);
    const imageStyle = getComputedStyle(img);
    const breathe = new DOMMatrixReadOnly(imageStyle.transform === 'none' ? undefined : imageStyle.transform);
    const box = parseFloat(style.width);
    const ratio = box / Math.max(img.naturalWidth, img.naturalHeight);
    const w = img.naturalWidth * ratio, h = img.naturalHeight * ratio;
    ctx.save();
    try {
      ctx.scale(ctx.canvas.width / host.clientWidth, ctx.canvas.height / host.clientHeight);
      ctx.translate(parseFloat(style.left), top);
      ctx.scale(scale.a * breathe.a, scale.d * breathe.d);
      ctx.globalAlpha = Number(style.opacity) * Number(imageStyle.opacity ?? 1);
      ctx.drawImage(img, -w / 2, -.44 * box - h / 2, w, h);
      if (stand.dataset?.peerId) allowed.add(stand.dataset.peerId);
    } finally {
      ctx.restore();
    }
  }
  if (options?.includeBubbles !== true) return;
  for (const bubble of layer.querySelectorAll<HTMLElement>('.cw-room-guest-bubble[data-public="true"]')) {
    if (bubble.dataset.public === 'true' && allowed.has(bubble.dataset.peerId ?? '')) drawSpeech(ctx, host, bubble);
  }
}

export function capturePhoto(host: HTMLElement, renderer: WebGLRenderer, sky: [string, string], render: () => void,
  drawBackdrop?: (ctx: CanvasRenderingContext2D, width: number, height: number) => void, options?: PhotoOptions): string {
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
    drawActors(ctx, host, options);
  } finally {
    renderer.setPixelRatio(previous);
    render();
  }
  return photo.toDataURL('image/png');
}
