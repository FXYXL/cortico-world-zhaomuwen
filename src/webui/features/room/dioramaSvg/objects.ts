import { createElement as h } from 'react';
import { Box3, Group, Mesh, Vector3 } from 'three';
import type { RoomObject } from '../../../../room/types.ts';
import { defaultSize } from '../../../../room/blueprint.ts';
import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import { model } from '../diorama/props';
import { RoomPropSvg } from '../RoomPropCatalog';
import type { Studio } from '../diorama/kit';
import { positionObjects } from '../diorama/placement';
import { planeMatrix, surfaceMatrix, world, type Frame } from './math';
import type { Piece } from './painter';

export function prepareObjects(s: Studio, props: RoomSceneSvgProps) {
  positionObjects(s, props, (g, obj, flat, cabinet) => {
    g.userData.object = obj;
    if (obj.model3d) {
      model(s, g, obj.model3d);
      if (cabinet) {
        // 用实际实体尺寸校正超高或偏心模型，光晕和投影不参与层板净空计算。
        const bounds = new Box3();
        g.updateWorldMatrix(true, true);
        const inverse = g.matrixWorld.clone().invert();
        g.traverse(child => {
          if (!(child instanceof Mesh) || child.userData.ignoreRay) return;
          if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
          bounds.union(child.geometry.boundingBox!.clone().applyMatrix4(inverse.clone().multiply(child.matrixWorld)));
        });
        const size = bounds.getSize(new Vector3());
        const scale = Math.min(g.scale.x, .38 / size.y, .42 / size.z, g.scale.x / Math.max(1, size.x));
        g.scale.setScalar(scale);
        const center = bounds.getCenter(new Vector3());
        g.position.x -= center.x * scale;
        g.position.y -= bounds.min.y * scale;
        g.position.z = .012 - center.z * scale;
      }
      return;
    }
    if (!flat) {
      s.box(g, 0, .039, 0, .614, .078, .273, s.finish('#eeb577', 'wood'));
      s.box(g, 0, .081, 0, .491, .023, .081, '#fff6de');
    }
    const face = s.group(g, 0, flat ? 0 : .473, 0);
    face.userData.sticker = obj;
  });
}

export function sticker(group: Group, frame: Frame, props: RoomSceneSvgProps): Piece {
  const obj: RoomObject = group.userData.sticker;
  const placement = obj.placement3d!;
  const { mode, normal = [0, 1, 0], scale = 1, rotY } = placement;
  const m = group.matrixWorld, pos = world(m);
  const flat = mode === 'surface';
  const transform = flat ? surfaceMatrix(frame, pos, normal, .89 * scale, .89 * scale, rotY)
    : planeMatrix(frame, m, .89, .89);
  const bounds = new Box3(new Vector3(-.445, -.445, -.001), new Vector3(.445, .445, .001)).applyMatrix4(m);
  const src = props.objectImages?.[obj.id];
  const image = obj.image?.kind === 'builtin' ? h(RoomPropSvg, { propId: obj.image.ref, size: 100 })
    : src?.startsWith('data:image/') ? h('image', { href: src, width: 100, height: 100, preserveAspectRatio: 'xMidYMid meet' })
    : h('g', null, h('circle', { cx: 50, cy: 50, r: 48, fill: '#fff0da' }),
      h('text', { x: 50, y: 57, fontSize: 17, textAnchor: 'middle', fill: '#7b4335' }, obj.label.slice(0, 6)));
  const size = props.isoConfig?.customBlueprint?.roomSize ?? defaultSize;
  const wall = flat && (pos[0] < -size.width / 2 + .18 || pos[2] < -size.depth / 2 + .18) && Math.abs(normal[1]) < .2;
  return {
    bounds, layer: wall ? 'hanging' : flat && pos[1] < .11 ? 'floorSticker' : 'room',
    node: h('g', { transform },
      h('g', { transform: 'scale(.01)', style: { filter: 'drop-shadow(0 2px 2px #593f454d)' } }, image)),
  };
}
