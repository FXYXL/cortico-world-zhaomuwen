import { createElement as h, type ReactNode } from 'react';
import * as T from 'three';
import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import { local, planeMatrix, round } from './math';
import { IsoBox, IsoCylinder, IsoPolygon, IsoSphere, tint, xy, type Paint } from './primitives';

function path(points: ReturnType<ReturnType<typeof local>>[], width: number, color: string) {
  return h('polyline', { points: points.map(xy).join(' '), stroke: color, fill: 'none',
    strokeWidth: Math.max(.48, round(width)), strokeLinejoin: 'round', strokeLinecap: 'round' });
}

function quilt(paint: Paint) {
  const p = local(paint.frame, paint.matrix);
  return h('g', null, ...[0, 1].map(side => {
    const q = (u: number, t: number) => {
      const k = 1.346 - .393 * Math.sin(Math.PI / 2 * t) + .056 * Math.cos(16 * (u + 1)) * (1 - t);
      return p((side ? 1 : u) * k, .58 * t + .02, (side ? u : 1) * k);
    };
    const band = (t: number) => Array.from({ length: 41 }, (_, i) => q(i / 20 - 1, t));
    return h('g', { key: side }, IsoPolygon([...band(0), ...band(1).reverse()], side ? '#af4c39' : '#963d36'),
      path(band(.11), 3.6, '#efb363'), path(band(.22), 1, '#ffd68f'),
      ...Array.from({ length: 14 }, (_, i) => {
        const u = (i + .5) / 7 - 1;
        return IsoPolygon([q(u - .053, .54), q(u, .37), q(u + .053, .54), q(u, .71)], i % 2 ? '#fed690' : '#ef8972', 0, i + 1);
      }));
  }));
}

function cloth(paint: Paint, geo: T.BufferGeometry) {
  const p = local(paint.frame, paint.matrix), pos = geo.getAttribute('position');
  const point = (i: number) => p(pos.getX(i), pos.getY(i), pos.getZ(i));
  if (geo.name === 'leaf') {
    const vein = Array.from({ length: 19 }, (_, i) => point(7 * i + 3));
    const edge = (j: number) => vein.map((_, i) => point(7 * i + j));
    return h('g', null, IsoPolygon([...edge(0), ...edge(6).reverse()], paint.color), path(vein, .65, '#b8d084'));
  }
  const edge = (j: number) => Array.from({ length: 33 }, (_, i) => point(15 * i + j));
  return h('g', null, IsoPolygon([...edge(5), ...edge(12).reverse()], paint.color), path(edge(2), 1.4, '#fff3de80'));
}

// 直接消费家具工坊的局部形状与世界矩阵，包括嵌套旋转、压扁的圆环和弯曲的藤条。
export function drawMesh(paint: Paint, geo: T.BufferGeometry, props: RoomSceneSvgProps): ReactNode {
  const { matrix, frame, color, id } = paint;
  const p = local(frame, matrix);
  if (geo.name === 'kotatsu') return quilt(paint);
  if (geo.name === 'leaf' || geo.name.startsWith('curtain')) return cloth(paint, geo);
  if (geo instanceof T.BoxGeometry) {
    const { width, height, depth } = geo.parameters;
    return IsoBox(paint, [width, height, depth]);
  }
  if (geo instanceof T.SphereGeometry) return IsoSphere(paint, geo.parameters.radius);
  if (geo instanceof T.ConeGeometry) return IsoCylinder(paint, 0, geo.parameters.radius, geo.parameters.height);
  if (geo instanceof T.CylinderGeometry) {
    const { radiusTop, radiusBottom, height } = geo.parameters;
    return IsoCylinder(paint, radiusTop, radiusBottom, height);
  }
  const scale = 600 / frame.height * matrix.getMaxScaleOnAxis();
  if (geo instanceof T.TorusGeometry) {
    const { radius, arc, tube } = geo.parameters;
    const n = Math.max(10, Math.min(64, Math.ceil(radius * scale * 1.3)));
    const points = Array.from({ length: n + 1 }, (_, i) => p(radius * Math.cos(arc * i / n), radius * Math.sin(arc * i / n)));
    const width = scale * tube * 2;
    if (tube > radius * .25) {
      return h('g', null, path(points, width * .86, tint(color, .17, '#783742')),
        path(points, width * .74, color), path(points, width * .34, '#fff5db44'));
    }
    return path(points, width, color);
  }
  if (geo instanceof T.TubeGeometry) {
    const points = geo.parameters.path.getPoints(48).map(v => p(v.x, v.y, v.z));
    const width = scale * geo.parameters.radius * 2;
    if (geo.name !== 'neonHeart') return path(points, width, color);
    return h('g', null, path(points, width * 2.6, color + '45'), path(points, width, '#ff3987'),
      path(points, width * .42, '#fff0f6'));
  }
  if (geo instanceof T.PlaneGeometry) {
    const transform = planeMatrix(frame, matrix, geo.parameters.width, geo.parameters.height);
    if (paint.material === 'glow') {
      return h('rect', { transform, width: 1, height: 1, opacity: paint.opacity, fill: color, mask: 'url(#' + id + 'veil)' });
    }
    if (paint.glyph) return h('text', { transform: transform + ' scale(.01)', x: 50, y: 62, textAnchor: 'middle',
      fontWeight: 800, fontSize: 31, fill: color }, paint.glyph);
    if (geo.name === 'art' && props.frameDataUrl?.startsWith('data:image/')) {
      return h('image', { transform, href: props.frameDataUrl, width: 1, height: 1, preserveAspectRatio: 'xMidYMid slice' });
    }
    if (paint.texture === 'shadow') return h('rect', { transform, width: 1, height: 1, opacity: paint.opacity, fill: 'url(#' + id + 'shade)' });
    const glass = geo.name === '玻璃板';
    return h('rect', { transform, width: 1, height: 1, opacity: paint.opacity,
      fill: glass || paint.texture === 'art' ? 'url(#' + id + (glass ? 'glass' : 'art') + ')' : color });
  }
  if (geo instanceof T.ExtrudeGeometry) {
    const shapes = geo.parameters.shapes;
    const shape = Array.isArray(shapes) ? shapes[0] : shapes;
    const contour = shape.getPoints(24), depth = geo.parameters.options.depth ?? 1;
    const front = contour.map(v => p(v.x, v.y, depth));
    if (!geo.name.startsWith('star')) return IsoPolygon(front, color);
    const back = contour.map(v => p(v.x, v.y));
    const [x, y] = p(), [a, b] = p(1), [c, d] = p(0, 1);
    const visible = (a - x) * (d - y) < (b - y) * (c - x) ? front : back;
    return h('g', null, ...front.slice(1).map((v, i) =>
      IsoPolygon([front[i], v, back[i + 1], back[i]], tint(color, .25, '#a04a24'), 0, i)),
      IsoPolygon(visible, color, 0, front.length),
      h('polygon', { points: visible.map(xy).join(' '), fill: 'url(#' + id + 'satin)', stroke: '#fff7bf', strokeWidth: .52 }));
  }
  // 低面数多面体直接按投影绕序剔除背面，保留粽叶等棱面明暗。
  if (geo instanceof T.PolyhedronGeometry) {
    const position = geo.getAttribute('position'), faces = [];
    for (let i = 0; i < position.count; i += 3) {
      const pts = [i, i + 1, i + 2].map(j => p(position.getX(j), position.getY(j), position.getZ(j)));
      const [a, b, c] = pts;
      if ((b[0] - a[0]) * (c[1] - a[1]) >= (b[1] - a[1]) * (c[0] - a[0])) continue;
      faces.push(IsoPolygon(pts, tint(color, .11 + i % 4 * .05, b[1] > c[1] ? '#fff5ca' : '#284455'), 0, i));
    }
    return h('g', null, ...faces);
  }
}
