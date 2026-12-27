import { createElement as h, cloneElement, isValidElement, type ReactNode, type PointerEvent, type MouseEvent, type KeyboardEvent } from 'react';
import * as T from 'three';
import { resolveSeasonalDecor, roomComposition } from '../../../../room/diorama.ts';
import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import { Studio, type Finish } from '../diorama/kit';
import type { RoomObject } from '../../../../room/types.ts';
import { resolveHit, type HitTarget, type RoomHit } from '../diorama/placement';
import { motes, sprite } from './particles';
import { buildScene } from '../diorama/scene';
import { homeFrame, local, round, world } from './math';
import { prepareObjects, sticker } from './objects';
import { drawMesh } from './furniture';
import { painter, type Piece, type Layer } from './painter';
import { tint, type Paint } from './primitives';

// 只记录材质语义，不制作画布贴图、圆角细分网格和显卡实例批次。
class VectorStudio extends Studio {
  override map(kind: string, ...colors: string[]) {
    const key = [kind, ...colors].join('/');
    if (!this.textures.has(key)) {
      const map = new T.Texture();
      map.name = kind;
      map.userData.colors = colors;
      this.textures.set(key, map);
    }
    return this.textures.get(key)!;
  }
  override geo(key: string, make: () => T.BufferGeometry) {
    const geo = super.geo(key, make);
    geo.name = key;
    return geo;
  }
  override box(g: T.Object3D, x: number, y: number, z: number, w: number, h: number, d: number, finish: Finish, r = .03) {
    const geo = this.geo(['box', w, h, d].join(), () => new T.BoxGeometry(w, h, d));
    const mesh = this.mesh(g, geo, finish, x, y, z);
    mesh.userData.radius = r;
    return mesh;
  }
  override particle(parent: T.Object3D, glyph: string, color: string) {
    const node = super.particle(parent, glyph, color);
    node.userData.glyph = glyph;
    return node;
  }
  override batch() {}
  override animate() {}
}

type Layout = ReturnType<typeof roomComposition>;

function layerFor(part: string, key: string, bounds: T.Box3, layout: Layout, custom: boolean): Layer {
  if (part === 'exterior') {
    const front = bounds.min.x > layout.size.width / 2 + .19 || bounds.min.z > layout.size.depth / 2 + .19;
    return front && bounds.max.y <= -.14 ? 'exteriorFront' : 'exteriorBack';
  }
  if (part === 'base' || part === 'window' || part === 'rug') return part;
  if (part === 'shell') {
    const { min, max } = bounds;
    if (max.y < .06) return 'floor';
    if (layout.terrace && (min.x > layout.size.width / 2 - .2 || min.z > layout.size.depth / 2 - .2) && max.y < .6) return 'front';
    if ((layout.terrace || layout.tatami) && min.y > layout.size.height - 1.3
      && max.x > -layout.size.width / 2 + .36 && max.z > -layout.size.depth / 2 + .36) return 'front';
    return 'wall';
  }
  if (!custom && ['frame', 'wardrobe_rack', 'note_board'].includes(key)) return 'hanging';
  return 'room';
}

function lighting(props: RoomSceneSvgProps, color: string, emissive: number) {
  if (emissive > .5) return tint(color, Math.min(.31, emissive * .14), '#fff4b8');
  if (props.ceilingLightOn) return tint(color, props.phase === 'night' ? .16 : .08, '#ffe3af');
  const overcast = props.weatherKind === 'clear' ? 0 : .09;
  switch (props.phase) {
    case 'night': return tint(color, .52 + overcast - .56 * emissive, '#242451');
    case 'dusk': return tint(color, .19 + overcast, '#b26786');
    case 'morning': return tint(color, .12, '#ffe5c6');
    default: return tint(color, overcast, '#6a7697');
  }
}

// 旋转模型的世界包围盒会放大薄镜片、按键和琴弦的厚度。内部比较先回到模型轴，
// 再按视线分量归一化，沿用画家排序的三个相交区间。
function modelAxes(frame: ReturnType<typeof homeFrame>, matrix: T.Matrix4) {
  const inverse = matrix.clone().invert();
  const view = new T.Vector3(...frame.direction).transformDirection(inverse);
  const factor = (v: number, dir: number) => dir / (Math.abs(v) < .00001 ? .00001 : v);
  return new T.Matrix4().makeScale(factor(view.x, frame.direction[0]), factor(view.y, frame.direction[1]),
    factor(view.z, frame.direction[2])).multiply(inverse);
}

type Context = HitTarget & { axes?: T.Matrix4; part?: string; custom?: string; itemId?: string; object?: RoomObject; season?: string };
type Events = {
  hover: (e: PointerEvent, hit: RoomHit) => void;
  leave: () => void;
  click: (e: MouseEvent, hit: RoomHit) => void;
};

export function canPick(props: RoomSceneSvgProps) {
  return !!props.onPick3d && !props.compact && !props.disableOrbit && !props.aiming && !props.paused;
}

export function rooms(props: RoomSceneSvgProps, id: string, events?: Events) {
  const layout = roomComposition(props.layoutPreset, props.isoConfig);
  const frame = homeFrame(layout.size, props.isoConfig);
  const s = new VectorStudio(() => {}, props.lampOn);
  const sky = buildScene(s, props, true);
  prepareObjects(s, props);
  s.scene.updateMatrixWorld(true);
  const pieces: Piece[] = [];
  const motion = props.isoConfig?.ambientMotion !== false && !props.paused;
  const season = resolveSeasonalDecor(props.isoConfig?.seasonalDecor, props.roomDate);

  const interactive = canPick(props);
  const focusable = new Set<string>();

  function draw(obj: T.Object3D, parent: Context, output: Piece[]) {
    const data = obj.userData;
    const ctx: Context = {
      axes: data.object?.model3d ? modelAxes(frame, obj.matrixWorld) : parent.axes,
      part: data.part ?? parent.part, custom: data.blueprint ?? parent.custom, itemId: data.itemId ?? parent.itemId,
      furnitureKey: data.furnitureKey ?? parent.furnitureKey, cabinet: data.cabinet || parent.cabinet,
      liveAction: data.liveAction ?? parent.liveAction, livePart: data.livePart ?? parent.livePart,
      objectId: data.objectId ?? parent.objectId, object: data.object ?? parent.object, season: data.season ?? parent.season,
    };
    const { part = '', custom, itemId, object } = ctx;
    const outside = part === 'exterior';
    const key = ctx.cabinet ? 'cabinet' : ctx.furnitureKey ?? '';
    const matrix = obj.matrixWorld;
    const pos = world(matrix), y = pos[1];
    const hit = resolveHit(ctx, pos, object?.placement3d?.normal ?? [0, 1, 0]);
    const animation = data.svgMotion ?? (data.livePart === 'capsule' ? 'float' : undefined);

    function add(node: ReactNode, bounds: T.Box3, layer: Layer, attrs: Record<string, unknown> = {}) {
      if (!isValidElement(node)) return;
      if (outside) {
        layer = layerFor(part, '', bounds, layout, false);
        attrs.pointerEvents = 'none';
      }
      if (ctx.season) attrs['data-season'] = ctx.season;
      const element = cloneElement(node, { key: output.length, ...attrs });
      const mesh = obj instanceof T.Mesh ? obj : undefined;
      const axes = ctx.axes && mesh?.geometry.boundingBox?.clone().applyMatrix4(ctx.axes.clone().multiply(matrix));
      const soft = (key === 'sofa' || key === 'bed')
        && (mesh?.geometry instanceof T.BoxGeometry || mesh?.geometry instanceof T.CylinderGeometry);
      if (!motion || !animation) return output.push({ node: element, bounds, axes, soft, layer });
      const [cx, cy] = local(frame, matrix)();
      const delay = animation === 'flame' ? -(output.length % 7) * .12 : outside ? -Math.abs(pos[0] + pos[2]) % 3 : 0;
      output.push({ bounds, layer, node: h('g', { key: output.length, className: 'cw-svg-' + animation,
        style: { transformOrigin: round(cx) + 'px ' + round(cy) + 'px', animationDelay: delay + 's' } }, element) });
    }

    function attributes(pickable: boolean) {
      const attrs: Record<string, unknown> = {};
      if (object) {
        attrs['data-object'] = hit.objectId;
        attrs['data-model'] = object.model3d;
        const placement = object.placement3d!;
        attrs['data-mode'] = placement.mode;
        if (placement.mode === 'cabinet') attrs['data-shelf'] = placement.shelfIndex ?? 0;
      } else if (hit.liveAction) {
        attrs['data-live'] = hit.liveAction;
        attrs['data-live-part'] = hit.livePart;
      }
      if (key) attrs['data-furniture'] = key;
      if (custom) attrs['data-blueprint'] = custom;
      if (itemId) attrs['data-item'] = itemId;
      if (!interactive || !pickable || !(hit.objectId || hit.liveAction || hit.cabinet || hit.furnitureKey)) return attrs;
      attrs.style = { cursor: 'pointer', pointerEvents: 'visiblePainted' };
      attrs.onClick = (e: MouseEvent) => events ? events.click(e, hit) : props.onPick3d?.(hit);
      if (events) {
        attrs.onPointerMove = (e: PointerEvent) => events.hover(e, hit);
        attrs.onPointerLeave = events.leave;
      }
      if (object && !focusable.has(object.id)) {
        focusable.add(object.id);
        attrs.role = 'button';
        attrs.tabIndex = 0;
        attrs['aria-label'] = object.label;
        attrs.onKeyDown = (e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); props.onPick3d?.(hit); }
        };
      }
      return attrs;
    }

    // 柜体、模型和整体运动的零件先在各自内部排序，再用实体外包盒参与房间排序。
    const cluster = data.cabinet || data.cushion || data.object?.model3d || animation
      || data.liveAction && !['dining', 'leftover'].includes(data.liveAction);
    if (obj instanceof T.Group && cluster) {
      const inner: Piece[] = [];
      for (const child of obj.children) if (child.visible) draw(child, ctx, inner);
      const bounds = new T.Box3();
      for (const piece of inner) {
        if (piece.layer === 'shadow') add(piece.node, piece.bounds, 'shadow');
        else if (piece.layer !== 'glow') bounds.union(piece.bounds);
      }
      if (!bounds.isEmpty()) add(h('g', null, painter(inner.filter(p => p.layer !== 'shadow'))), bounds, 'room');
      return;
    }
    if (data.sticker && obj instanceof T.Group) {
      const face = sticker(obj, frame, props);
      add(face.node, face.bounds, face.layer, attributes(true));
    }
    if (obj instanceof T.InstancedMesh) {
      add(motes(obj, frame, id, motion, season), new T.Box3().setFromObject(obj), 'glow');
    } else if (obj instanceof T.Sprite) {
      if (key === 'shishiodoshi' && !props.lampOn) return;
      if (part === 'shell' && layout.terrace) {
        if (!props.lampOn && !props.ceilingLightOn) return;
        obj.material.opacity = .84;
      }
      add(sprite(obj, frame, id, motion, output.length), new T.Box3().setFromObject(obj), 'glow');
    } else if (obj instanceof T.Mesh) {
      const m: T.MeshStandardMaterial | T.MeshBasicMaterial = obj.material;
      const geo: T.BufferGeometry = obj.geometry;
      const map = m.map, kind = map?.name, colors = map?.userData.colors ?? [];
      const shadow = !outside && kind === 'glow';
      if (shadow && data.ignoreRay && key === 'cabinet') return;
      const bounds = new T.Box3().setFromObject(obj);
      let layer = layerFor(part, key, bounds, layout, !!custom);
      if (shadow && layer !== 'base') layer = y < .12 ? 'shadow' : object ? 'base' : 'room';
      if (data.trimming) layer = 'base';
      if (kind === 'wood' && geo instanceof T.CylinderGeometry && bounds.min.y < .04 && !object && !ctx.cabinet) {
        const [cx, cy] = local(frame, matrix)(0, -geo.parameters.height / 2);
        const rx = (bounds.max.x - bounds.min.x + .16) * 600 / frame.height;
        add(h('ellipse', { cx: round(cx), cy: round(cy), rx: round(rx), ry: round(rx * .48),
          fill: 'url(#' + id + 'shade)', opacity: .61, pointerEvents: 'none' }), bounds, 'shadow');
      }
      const glass = !outside && m.transparent && !shadow && kind !== 'glyph';
      if (glass && (object || ctx.cabinet)) layer = 'front';
      if (ctx.cabinet && !object && !shadow && !glass && obj.position.z < -.2) layer = 'base';
      if (custom === 'rug' && y < .12) layer = 'rug';
      const texture = shadow ? 'shadow' : ['wall', 'floor', 'rug', 'rush', 'sand', 'art', 'fortune'].includes(kind ?? '') ? kind : undefined;
      let color = '#' + m.color.getHexString();
      if (kind === 'floor' || kind === 'wall' || kind === 'rug') color = '#' + new T.Color(colors[0]).getHexString();
      if (kind === 'rush') color = '#ccbb82';
      if (kind === 'sand') color = '#c5b9aa';
      if (kind === 'art') color = '#9069a3';
      if (kind === 'floor' && colors[2] === 'stone') color = '#c9bfb6';
      if (kind === 'fortune') color = '#bd4338';
      let emission = m instanceof T.MeshStandardMaterial && m.emissive.getHex() ? m.emissiveIntensity : 0;
      if (key === 'shishiodoshi' && color === '#ffb55b' || layout.terrace && part === 'shell' && geo.name === 'oval' && y > 2) {
        emission = props.lampOn || part === 'shell' && props.ceilingLightOn ? 1 : 0;
        if (emission) color = '#ffc45a';
      }
      if ((ctx.liveAction && !ctx.cabinet) || (object && ctx.cabinet)) emission = Math.max(.34, emission);
      const paint: Paint = { frame, id, color: outside && m instanceof T.MeshBasicMaterial ? color : lighting(props, color, emission), texture,
        matrix, opacity: m.transparent ? m.opacity : undefined, radius: data.radius, glass,
        material: kind, glyph: kind === 'glyph' ? colors[0] : undefined, fold: data.fold };
      const node = drawMesh(paint, geo, props);
      const attrs = shadow ? {} : attributes(!data.ignoreRay && !glass && !m.transparent);
      if (glass) attrs['data-glass'] = object?.model3d ?? (ctx.cabinet ? 'cabinet' : 'glass');
      if (emission > .5) attrs['data-emissive'] = true;
      if (data.svgMotion === 'flame') attrs['data-flame'] = true;
      add(node, bounds, layer, attrs);
    }
    for (const child of obj.children) if (child.visible) draw(child, ctx, output);
  }
  draw(s.scene, {}, pieces);
  // 窗洞是单独投影的风景，须压在后景上，仍由墙和窗框覆盖边缘。
  const backdrop = painter(pieces.filter(p => p.layer === 'exteriorBack'));
  const nodes = painter(pieces.filter(p => p.layer !== 'exteriorBack'));
  return { ...sky, frame, layout, motion, season, backdrop, nodes };
}
