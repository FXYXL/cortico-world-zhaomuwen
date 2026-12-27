import { Box3 } from 'three';
import { createElement as h, type ReactNode } from 'react';

export const layers = ['exteriorBack', 'base', 'exteriorFront', 'floor', 'wall', 'window', 'hanging', 'rug', 'shadow', 'floorSticker', 'room', 'front', 'glow'] as const;
export type Layer = typeof layers[number];
export interface Piece {
  bounds: Box3;
  axes?: Box3;
  soft?: boolean;
  layer: Layer;
  node: ReactNode;
}

// 沿相机方向把三个轴换成相同深度单位。两个包围盒在屏幕上相交，当且仅当
// 沿视线平移其中一个盒子时，三个轴的相交区间也有交集。
function interval({ bounds, axes }: Piece) {
  const { min, max } = axes ?? bounds;
  const k = Math.sqrt(1.5);
  return { x: min.x, y: min.y * k, z: min.z, X: max.x, Y: max.y * k, Z: max.z,
    depth: bounds.min.x + bounds.max.x + bounds.min.z + bounds.max.z + (bounds.min.y + bounds.max.y) / k };
}

function order(group: Piece[]) {
  const sorted = group.map(piece => ({ ...interval(piece), piece, behind: [] as number[] }))
    .sort((a, b) => a.depth - b.depth);
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      const near = Math.max(b.x - a.X, b.y - a.Y, b.z - a.Z);
      const far = Math.min(b.X - a.x, b.Y - a.y, b.Z - a.z);
      if (near >= far - .00001) continue;
      // 大块软垫和床毯的接缝按相对穿入深度判定，小零件仍保留绝对容差。
      const overlap = a.piece.soft && b.piece.soft ? Math.max(.075, .46 * Math.max(far, -near)) : .075;
      if (near >= 0 || (near > -overlap && near + far > .001)) b.behind.push(i);
      else if (far <= 0 || (far < overlap && near + far < -.001)) a.behind.push(j);
    }
  }
  const done = new Set<number>(), result: ReactNode[] = [];
  function paint(i: number) {
    if (done.has(i)) return;
    done.add(i);
    sorted[i].behind.forEach(paint);
    result.push(sorted[i].piece.node);
  }
  sorted.forEach((_, i) => paint(i));
  return result;
}

export function painter(pieces: Piece[]) {
  return layers.flatMap(layer => {
    const nodes = order(pieces.filter(p => p.layer === layer));
    return layer === 'exteriorFront' && nodes.length
      ? [h('g', { key: layer, pointerEvents: 'none', 'data-exterior-layer': 'front' }, nodes)]
      : nodes;
  });
}
