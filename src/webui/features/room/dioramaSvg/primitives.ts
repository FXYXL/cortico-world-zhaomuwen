import { createElement as h, type ReactNode } from 'react';
import type { Matrix4 } from 'three';
import type { RoomVector } from '../../../../room/types.ts';
import { affine, local, round, type Frame, type Point } from './math';

export interface Paint {
  frame: Frame;
  id: string;
  matrix: Matrix4;
  color: string;
  texture?: string;
  radius?: number;
  opacity?: number;
  material?: string;
  glass?: boolean;
  glyph?: string;
  fold?: boolean;
}

export function tint(hex: string, amount: number, target = '#ffffff') {
  const mix = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - amount)
    + parseInt(target.slice(i, i + 2), 16) * amount).toString(16).padStart(2, '0');
  return '#' + mix(1) + mix(3) + mix(5);
}

export const xy = ([x, y]: Point) => round(x) + ',' + round(y);

function softPath(points: Point[], radius: number) {
  const edge = (p: Point, q: Point) => {
    const x = q[0] - p[0], y = q[1] - p[1];
    const k = Math.min(.43, radius / (Math.hypot(x, y) || 1));
    return xy([p[0] + x * k, p[1] + y * k]);
  };
  return points.map((p, i) => (i ? 'L' : 'M') + edge(p, points[(i + points.length - 1) % points.length])
    + 'Q' + xy(p) + ' ' + edge(p, points[(i + 1) % points.length])).join('') + 'Z';
}

export function IsoPolygon(points: Point[], fill: string, radius = 0, key = 0) {
  const outline = { key, fill, stroke: fill, strokeWidth: .48, strokeLinejoin: 'round' };
  return radius > .7 ? h('path', { ...outline, d: softPath(points, radius) })
    : h('polygon', { ...outline, points: points.map(xy).join(' ') });
}

// 旋转、倾斜和蓝图的非等比缩放均已包含在世界矩阵中。以投影绕序剔除背面。
export function IsoBox(paint: Paint, size: RoomVector) {
  const { frame, matrix, color, radius = 0, texture } = paint;
  const p = local(frame, matrix), faces: ReactNode[] = [];
  const scale = 600 / frame.height * matrix.getMaxScaleOnAxis();
  const radii = Math.min(radius, Math.min(...size) / 2) * scale;
  const corners: Point[] = [];
  const fabric = paint.material === 'cloth', wood = paint.material === 'wood';
  const glint = 'url(#' + paint.id + 'glint)';
  for (const axis of [0, 2, 1]) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const sign of [-1, 1]) {
      const point = (a: number, b: number) => {
        const q: RoomVector = [0, 0, 0];
        q[axis] = sign * size[axis] / 2;
        q[u] = a * sign * size[u] / 2;
        q[v] = b * size[v] / 2;
        return p(...q);
      };
      const pts = [point(-1, -1), point(1, -1), point(1, 1), point(-1, 1)];
      const [a, b, , d] = pts;
      if ((b[0] - a[0]) * (d[1] - a[1]) >= (b[1] - a[1]) * (d[0] - a[0]) - .00001) continue;
      const slope = axis === 0 ? a[1] - d[1] : b[1] - a[1];
      const shade = axis === 1 ? tint(color, .17) : tint(color, slope > 0 ? .07 : .19, '#582f46');
      corners.push(...pts);
      if (paint.glass) {
        faces.push(h('polygon', { key: axis, points: pts.map(xy).join(' '), fill: glint, fillOpacity: (paint.opacity ?? .2) * 2,
          stroke: '#e6faff', strokeWidth: .84, strokeOpacity: .74, strokeLinejoin: 'round' }));
        continue;
      }
      faces.push(IsoPolygon(pts, shade, radii, axis));
      if ((wood || fabric) && radii > 1.3) {
        faces.push(h('path', { key: axis + 6, d: softPath(pts, radii), fill: 'url(#' + paint.id + 'satin)',
          stroke: axis === 1 ? '#fffbde77' : '#68353f44', strokeWidth: .62 }));
      }
      if (fabric && radii > 4 && axis !== 1 && Math.min(Math.hypot(a[0] - b[0], a[1] - b[1]),
        Math.hypot(a[0] - d[0], a[1] - d[1])) > 12) {
        const center = pts.map(([x, y]) => [x * .9 + (a[0] + pts[2][0]) * .05, y * .9 + (a[1] + pts[2][1]) * .05] as Point);
        faces.push(h('path', { key: axis + 10, d: softPath(center, radii * .83), fill: 'none',
          stroke: '#fff7de7a', strokeWidth: .57, strokeDasharray: '1.6 1.1' }));
      }
      if (axis === 2 && paint.material === 'spine') {
        faces.push(h('path', { key: 'spine', transform: affine(d, pts[2], a), d: 'M.15 .16H.85M.15 .84H.85M.15 .91H.85',
          fill: 'none', stroke: '#ffffd6', strokeWidth: .036, opacity: .72 }));
      }
      if (axis === 1 && paint.fold) {
        faces.push(h('g', { key: 'fold', transform: affine(a, d, b) },
          h('path', { d: 'M0 .8H1M0 .9H1', fill: 'none', stroke: '#bd846b', strokeWidth: .027 }),
          h('path', { d: 'M.84 1L1 .15V1Z', fill: '#c58d75', opacity: .54 }),
          h('path', { d: 'M.84 1Q.93 .3 1 .15L.969 .96Z', fill: '#fffdf1' })));
      }
      if (axis === 2 && texture === 'fortune') {
        faces.push(h('g', { key: 'fortune', transform: affine(d, pts[2], a) + ' scale(.01)' },
          h('rect', { width: 100, height: 100, rx: 6, fill: '#ce202b' }),
          h('path', { fill: 'none', stroke: '#ffdf7a', strokeWidth: 3, d: 'M5 5H95V95H5ZM12 22V12H22M78 12H88V22M88 78V88H78M22 88H12V78' }),
          h('text', { transform: 'rotate(45 50 50)', x: 50, y: 74, fontSize: 62, fontFamily: 'KaiTi, serif',
            textAnchor: 'middle', fontWeight: 900, fill: '#ffe389' }, '福')));
      }
      if (texture && texture !== 'fortune' && (axis === 1 ? texture !== 'wall' && texture !== 'art' : texture === 'wall' || texture === 'art' && axis === 2)) {
        const transform = axis === 1 ? affine(a, d, b) : axis === 0 ? affine(d, a, pts[2]) : affine(d, pts[2], a);
        faces.push(h('rect', { key: axis + 3, transform, width: 1, height: 1, fill: 'url(#' + paint.id + texture + ')' }));
      }
    }
  }
  // 圆角面交接处以同色轮廓封底，避免露出缝隙中的墙面和远侧桌腿。
  if (radii > .7 && !paint.glass) faces.unshift(IsoPolygon(hull(corners), tint(color, .08, '#582f46'), radii, 9));
  return h('g', { opacity: paint.glass ? undefined : paint.opacity }, ...faces);
}

// 由投影后椭球的协方差矩阵直接求轮廓主轴。
export function IsoSphere(paint: Paint, radius = .5) {
  const { frame, matrix, color, id } = paint;
  const p = local(frame, matrix), [cx, cy] = p();
  let xx = 0, xy = 0, yy = 0;
  for (const [a, b] of [p(radius), p(0, radius), p(0, 0, radius)]) {
    const x = a - cx, y = b - cy;
    xx += x * x;
    xy += x * y;
    yy += y * y;
  }
  const delta = Math.hypot(xx - yy, 2 * xy);
  const rx = Math.sqrt((xx + yy + delta) / 2), ry = Math.sqrt(Math.max(0, (xx + yy - delta) / 2));
  const rotate = Math.atan2(2 * xy, xx - yy) * 90 / Math.PI;
  const shape = { rx: round(rx), ry: round(ry), transform: 'rotate(' + round(rotate) + ')' };
  const transform = 'translate(' + round(cx) + ' ' + round(cy) + ')';
  if (paint.glass) return h('g', { transform: transform + ' ' + shape.transform },
    h('ellipse', { rx, ry, fill: 'url(#' + id + 'crystal)', stroke: '#dcfbff', strokeOpacity: .87, strokeWidth: .94 }),
    h('path', { transform: 'scale(' + rx + ' ' + ry + ')', stroke: 'white', opacity: .86, strokeLinecap: 'round',
      strokeWidth: .086, fill: 'none', d: 'M-.8-.26Q-.71-.6-.4-.73M-.21-.8L-.16-.81M.72 .38L.64 .49' }));
  return h('g', { transform, opacity: paint.opacity },
    h('ellipse', { ...shape, fill: color }),
    rx > 2 && h('ellipse', { ...shape, fill: 'url(#' + id + 'pearl)' }));
}

export function hull(points: Point[]) {
  const path: Point[] = [];
  function add(point: Point, start: number) {
    while (path.length > start + 1) {
      const a = path[path.length - 2], b = path[path.length - 1];
      if ((b[0] - a[0]) * (point[1] - a[1]) > (b[1] - a[1]) * (point[0] - a[0])) break;
      path.pop();
    }
    path.push(point);
  }
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  points.forEach(q => add(q, 0));
  const start = path.length - 1;
  for (let i = points.length - 2; i >= 0; i--) add(points[i], start);
  return path.slice(0, -1);
}

export function IsoCylinder(paint: Paint, top: number, bottom: number, height: number) {
  const { frame, matrix, color, texture, id } = paint;
  const p = local(frame, matrix);
  const ring = (y: number, r: number) => Array.from({ length: 20 }, (_, i) =>
    p(r * Math.cos(i * Math.PI / 10), y, r * Math.sin(i * Math.PI / 10)));
  const a = ring(height / 2, top), b = ring(-height / 2, bottom);
  const rim = hull([...a, ...b]);
  const [x, y] = a[0], [u, v] = a[5], [l, t] = a[10];
  const cap = !top || (u - x) * (t - y) > (v - y) * (l - x) ? a : b;
  const transform = texture && affine(p(-top, height / 2, -top), p(top, height / 2, -top), p(-top, height / 2, top));
  if (paint.glass) return h('polygon', { points: rim.map(xy).join(' '), fill: 'url(#' + id + 'glint)',
    fillOpacity: .4, stroke: '#e0faff', strokeWidth: .78 });
  return h('g', { opacity: paint.opacity },
    IsoPolygon(rim, tint(color, .12, '#572c48')),
    h('polygon', { points: rim.map(xy).join(' '), fill: 'url(#' + id + 'silk)' }),
    (cap === a ? top : bottom) > 0 && IsoPolygon(cap, tint(color, .22), 0, 1),
    paint.material === 'wood' && h('polygon', { points: rim.map(xy).join(' '), fill: 'none', stroke: '#62342f52', strokeWidth: .65 }),
    texture && h('circle', { transform, cx: .5, cy: .5, r: .5, fill: 'url(#' + id + texture + ')' }));
}
