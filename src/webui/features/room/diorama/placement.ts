import * as T from 'three';
import { radians } from '../../../../room/diorama.ts';
import { surfacePose } from '../dioramaSvg/math';
import type { RoomObject, RoomPlacement3d, RoomVector } from '../../../../room/types.ts';
import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import { shelfHeights } from './furniture';
import type { Studio } from './kit';
import { model } from './props';

export type AimMode = 'surface' | 'standee';
export type LiveAction = 'dining' | 'leftover' | 'letters' | 'focus' | 'outing' | 'cabinet_new';
export type RoomHit = { furnitureKey?: string; livePart?: string; liveAction?: LiveAction; pos: RoomVector; normal: RoomVector; objectId?: string; cabinet: boolean };

export type HitTarget = Partial<Omit<RoomHit, 'pos' | 'normal'>>;

export function resolveHit(target: HitTarget, pos: RoomVector, normal: RoomVector): RoomHit {
  const { objectId, liveAction, livePart, cabinet, furnitureKey } = target;
  if (objectId) return { pos, normal, objectId, cabinet: false };
  if (liveAction) return { pos, normal, liveAction, livePart, cabinet: false };
  return { pos, normal, cabinet: !!cabinet, furnitureKey: cabinet ? undefined : furnitureKey };
}

// 场景按配置整体重建，只索引一次能命中的实体，跳过尘埃、光晕和投影。
const surfaces = new WeakMap<T.Scene, T.Mesh[]>();

export function pick(scene: T.Scene, ray: T.Raycaster, aiming = false): RoomHit | undefined {
  if (!surfaces.has(scene)) {
    const meshes: T.Mesh[] = [];
    scene.traverse(o => {
      if (o instanceof T.Mesh && !o.userData.ignoreRay && o.userData.part !== 'exterior' && !(o.material.transparent && o.material.isMeshBasicMaterial)) meshes.push(o);
    });
    surfaces.set(scene, meshes);
  }
  for (const hit of ray.intersectObjects(surfaces.get(scene)!, false)) {
    const obj = hit.object;
    if (!(obj instanceof T.Mesh) || !hit.face || obj.userData.ignoreRay) continue;
    let liveAction: LiveAction | undefined;
    let furnitureKey: string | undefined = hit.instanceId === undefined ? undefined : obj.userData.furnitureKeys?.[hit.instanceId];
    let livePart: string | undefined;
    let objectId: string | undefined, cabinet = false, hidden = false;
    for (let p: T.Object3D | null = obj; p; p = p.parent) {
      furnitureKey ??= p.userData.furnitureKey;
      livePart ??= p.userData.livePart;
      objectId ??= p.userData.objectId;
      liveAction ??= p.userData.liveAction;
      cabinet ||= !!p.userData.cabinet;
      hidden ||= !p.visible;
    }
    if (hidden || (aiming && (objectId || (liveAction && !cabinet)))) continue;
    if (obj.material.transparent && !objectId && (!cabinet || !aiming)) continue;
    const map = obj.material.map;
    if (objectId && hit.uv && map?.userData.alpha) {
      const { x, y } = hit.uv;
      if (map.userData.alpha[(Math.floor((1 - y) * 128) * 128 + Math.floor(x * 128)) * 4 + 3] < 20) continue;
    }
    // 批量绘制的家具还要叠加实例矩阵，逆转置矩阵能正确处理非等比缩放。
    const world = obj.matrixWorld.clone();
    if (obj instanceof T.InstancedMesh && hit.instanceId !== undefined) {
      const local = new T.Matrix4();
      obj.getMatrixAt(hit.instanceId, local);
      world.multiply(local);
    }
    const normal = hit.face.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(world));
    if (normal.dot(ray.ray.direction) > 0) normal.negate();
    const surface = { pos: hit.point.toArray(), normal: normal.toArray() };
    if (aiming) return { ...surface, cabinet };
    return resolveHit({ objectId, liveAction, livePart, cabinet, furnitureKey }, surface.pos, surface.normal);
  }
}

export function alignSurface(object: T.Object3D, pos: RoomVector, normal: RoomVector, angle = 0) {
  const pose = surfacePose(pos, normal, angle, .015);
  object.quaternion.setFromRotationMatrix(pose);
  object.position.setFromMatrixPosition(pose);
}

export function aimRing(s: Studio) {
  const group = s.group(s.scene);
  for (const [inner, outer, opacity] of [[0, .32, .24], [.32, .345, .91], [.36, .39, .39]]) {
    const mesh = s.mesh(group, new T.RingGeometry(inner, outer, 56), new T.MeshBasicMaterial({
      color: '#fff6bc', transparent: true, opacity, depthWrite: false, toneMapped: false,
    }), 0, 0, 0);
    mesh.userData.ignoreRay = true;
    mesh.renderOrder = 5;
  }
  group.visible = false;
  return group;
}

function stickerTexture(s: Studio, obj: RoomObject, src?: string) {
  const key = 'sticker/' + (src ? obj.image?.kind + '/' + obj.image?.ref : obj.id);
  const cached = s.textures.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const ctx = canvas.getContext('2d')!;
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  s.textures.set(key, texture);
  const finish = () => {
    const mask = document.createElement('canvas');
    mask.width = mask.height = 128;
    const small = mask.getContext('2d')!;
    small.drawImage(canvas, 0, 0, 128, 128);
    texture.userData.alpha = small.getImageData(0, 0, 128, 128).data;
    texture.needsUpdate = true;
    s.invalidate();
  };
  const label = () => {
    ctx.fillStyle = '#fff0da';
    ctx.beginPath();
    ctx.arc(192, 192, 184, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7b4335';
    ctx.textAlign = 'center';
    ctx.font = 'bold 78px sans-serif';
    ctx.fillText(obj.label.slice(0, 6), 192, 219, 316);
    finish();
  };
  if (src?.startsWith('data:image/')) {
    const image = new Image();
    s.stickers.add(image);
    image.onload = () => {
      s.stickers.delete(image);
      if (!s.alive) return;
      const ratio = 384 / Math.max(image.width, image.height);
      const w = image.width * ratio, h = image.height * ratio;
      ctx.drawImage(image, (384 - w) / 2, (384 - h) / 2, w, h);
      finish();
    };
    image.onerror = () => { s.stickers.delete(image); if (s.alive) label(); };
    image.src = src;
  } else label();
  return texture;
}

export function positionObjects(s: Studio, props: RoomSceneSvgProps,
  draw: (g: T.Group, obj: RoomObject, flat: boolean, cabinet: boolean) => void) {
  const objects = (props.objects3d ?? []).filter(o => o.visible && o.placement3d && !o.placement3d.storedInCabinet);
  const shelves = shelfHeights.map((_, index) => objects.filter(o =>
    o.placement3d?.mode === 'cabinet' && (o.placement3d.shelfIndex ?? 0) === index));
  for (const obj of objects) {
    const p = obj.placement3d!;
    const cabinet = p.mode === 'cabinet';
    if (cabinet && !s.cabinet) continue;
    const g = s.group(cabinet ? s.cabinet! : s.scene);
    g.userData.objectId = obj.id;
    const flat = p.mode === 'surface' && !obj.model3d;
    if (cabinet) {
      const level = p.shelfIndex ?? 0;
      const row = shelves[level], cell = .937 / row.length;
      g.position.set((row.indexOf(obj) - (row.length - 1) / 2) * cell, shelfHeights[level], .058);
      g.scale.setScalar(Math.min(.386, cell * .95));
    } else {
      if (flat) alignSurface(g, p.pos, p.normal ?? [0, 1, 0], p.rotY);
      else {
        g.position.set(...p.pos);
        g.rotation.y = (p.rotY ?? 35) * radians;
      }
      g.scale.setScalar(p.scale ?? 1);
    }
    if (!flat) {
      s.shadow(g, 0, 0, 1.16, .74, .006, .46);
      g.children[0].userData.ignoreRay = true;
    }
    draw(g, obj, flat, cabinet);
  }
}

export function displayObjects(s: Studio, props: RoomSceneSvgProps) {
  positionObjects(s, props, (g, obj, flat, cabinet) => {
    if (obj.model3d) return model(s, g, obj.model3d);
    const src = obj.image?.kind === 'builtin' ? props.builtinTexture?.(obj.image.ref) : props.objectImages?.[obj.id];
    const map = stickerTexture(s, obj, src);
    const material = new T.MeshStandardMaterial({ map, transparent: true, alphaTest: .08, side: T.DoubleSide,
      emissive: '#fff1dc', emissiveMap: map, emissiveIntensity: cabinet ? .59 : .29 });
    const plane = s.mesh(g, s.geo('sticker', () => new T.PlaneGeometry(.89, .89)), material, 0, flat ? 0 : .473, 0);
    plane.castShadow = false;
    if (!flat) {
      s.box(g, 0, .039, 0, .614, .078, .273, s.finish('#eeb577', 'wood'));
      s.box(g, 0, .081, 0, .491, .023, .081, '#fff6de');
    }
  });
}

export function placeObject(obj: RoomObject, mode: AimMode, hit: RoomHit): RoomPlacement3d {
  return { mode, pos: hit.pos, normal: hit.normal, scale: obj.placement3d?.scale ?? obj.scale,
    rotY: obj.placement3d?.rotY ?? (mode === 'surface' ? 0 : 35) };
}
