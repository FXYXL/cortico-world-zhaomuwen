import { drawActors, type PhotoOptions } from '../diorama/photo';

const tags = new Set('svg g defs path circle ellipse rect polygon polyline line linearGradient radialGradient stop clipPath mask pattern image use'.split(' '));
const attrs = new Set(('id viewBox preserveAspectRatio width height x y x1 x2 y1 y2 cx cy r rx ry fx fy d points transform opacity '
  + 'fill fill-rule fill-opacity stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-dasharray '
  + 'clip-path clip-rule mask maskUnits maskContentUnits patternUnits patternContentUnits patternTransform '
  + 'gradientUnits gradientTransform spreadMethod offset stop-color stop-opacity vector-effect').split(' '));
const fragment = /^#[\w.-]+$/;
const raster = /^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/]+=*$/i;

// 只保留轻画使用的静态图元。文字、事件、样式、外链和可改写属性的动画都不进入离线图像。
export function offlineSvg(svg: SVGSVGElement) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  for (const node of [copy, ...copy.querySelectorAll('*')]) {
    if (!tags.has(node.localName) || node.namespaceURI !== svg.namespaceURI) {
      node.remove();
      continue;
    }
    for (const attr of Array.from(node.attributes)) {
      const { name, value } = attr;
      if (name === 'href' && (fragment.test(value) || (node.localName === 'image' && raster.test(value)))) continue;
      if (!attrs.has(name) || (/url|[\\/]/i.test(value) && !/^url\(#[\w.-]+\)$/.test(value))) node.removeAttributeNode(attr);
    }
  }
  copy.setAttribute('width', '1600');
  copy.setAttribute('height', '1200');
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
}

export async function captureSvgPhoto(svg: SVGSVGElement, sky: [string, string], options?: PhotoOptions) {
  const photo = document.createElement('canvas');
  const ctx = photo.getContext('2d');
  if (!ctx || !svg.clientWidth || !svg.clientHeight) throw new Error('请等轻画准备好后再拍照');
  photo.width = 1600;
  photo.height = 1200;
  const image = new Image();
  image.src = offlineSvg(svg);
  await image.decode();
  if (!svg.parentElement) throw new Error('房间已切换');
  const gradient = ctx.createLinearGradient(0, 0, 0, photo.height);
  gradient.addColorStop(0, sky[0]);
  gradient.addColorStop(1, sky[1]);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, photo.width, photo.height);
  ctx.drawImage(image, 0, 0, photo.width, photo.height);
  drawActors(ctx, svg, options);
  return photo.toDataURL('image/png');
}
