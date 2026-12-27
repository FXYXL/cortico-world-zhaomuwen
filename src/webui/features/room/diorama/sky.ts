import * as T from 'three';
import type { Studio } from './kit';

export const basic = (color: string) => new T.MeshBasicMaterial({ color, toneMapped: false });

// 固定采样保证天气切换与关闭动效时首帧一致。
export function sample(i: number) {
  const n = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
}

export function particles(s: Studio, parent: T.Object3D, count: number, material: T.Material,
  update: (o: T.Object3D, i: number, t: number) => void, shape: boolean | T.BufferGeometry = false) {
  const geo = typeof shape !== 'boolean' ? shape : shape ? s.geo('plane', () => new T.PlaneGeometry()) :
    s.geo('粒子', () => new T.SphereGeometry(1, 7, 5));
  const mesh = new T.InstancedMesh(geo, material, count);
  mesh.userData.ignoreRay = true;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  parent.add(mesh);
  const o = new T.Object3D();
  const tick = (t: number) => {
    for (let i = 0; i < count; i++) {
      update(o, i, t);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  tick(0);
  s.animate(tick);
  return mesh;
}

export function glow(s: Studio, color: string, opacity: number) {
  return new T.MeshBasicMaterial({ color, opacity, map: s.map('glow'), transparent: true,
    blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, side: T.DoubleSide });
}
