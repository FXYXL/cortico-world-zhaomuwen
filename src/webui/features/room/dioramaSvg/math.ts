import { Matrix4, Vector3 } from 'three';
import { cameraFrame, dioramaHomeView, radians } from '../../../../room/diorama.ts';
import type { RoomIsoConfig, RoomVector } from '../../../../room/types.ts';

export type Frame = ReturnType<typeof cameraFrame>;
export type Point = [number, number];
export const homeFrame = (size?: Parameters<typeof cameraFrame>[1], cfg?: RoomIsoConfig) => cameraFrame(dioramaHomeView(cfg), size, 4 / 3);
export const round = (x: number) => Math.round(x * 100) / 100;

export function project(frame: Frame, point: RoomVector): Point {
  const [x, y] = frame.project(point);
  return [8 * x, 6 * y];
}

export function world(m: Matrix4, x = 0, y = 0, z = 0): RoomVector {
  return new Vector3(x, y, z).applyMatrix4(m).toArray();
}

export function local(frame: Frame, m: Matrix4) {
  return (x = 0, y = 0, z = 0) => project(frame, world(m, x, y, z));
}

// 输入左上、右上、左下三个角，源图占据单位正方形。保持完整精度，避免大图放大舍入误差。
export function affine([x, y]: Point, right: Point, bottom: Point) {
  return 'matrix(' + [right[0] - x, right[1] - y, bottom[0] - x, bottom[1] - y, x, y].join(' ') + ')';
}

export function planeMatrix(frame: Frame, m: Matrix4, width: number, height: number) {
  const p = local(frame, m), a = width / 2, b = height / 2;
  return affine(p(-a, b), p(a, b), p(-a, -b));
}

// 与空间贴放共用同一组切向基。正角沿画面顺时针，水平面以负 Z 为上。
export function surfacePose(pos: RoomVector, normal: RoomVector, rotY = 0, lift = 0) {
  const n = new Vector3(...normal).normalize();
  if (!n.lengthSq()) n.set(0, 1, 0);
  const up = Math.abs(n.y) > .98 ? new Vector3(0, 0, -1) : new Vector3(0, 1, 0);
  const u = up.cross(n).normalize();
  const v = n.clone().cross(u);
  return new Matrix4().makeBasis(u, v, n).multiply(new Matrix4().makeRotationZ(-rotY * radians))
    .setPosition(new Vector3(...pos).addScaledVector(n, lift));
}

export function surfaceMatrix(frame: Frame, pos: RoomVector, normal: RoomVector, width: number, height: number, rotY = 0) {
  return planeMatrix(frame, surfacePose(pos, normal, rotY), width, height);
}
