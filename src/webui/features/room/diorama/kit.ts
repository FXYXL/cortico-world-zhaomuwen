import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { paint } from './textures';

export type Finish = string | T.Material;

export class Studio {
  scene = new T.Scene();
  geometry = new Map<string, T.BufferGeometry>();
  materials = new Map<string, T.Material>();
  textures = new Map<string, T.Texture>();
  animated: ((t: number) => void)[] = [];
  motion = true;
  backgroundDust?: T.Group;
  exterior = new T.Scene();
  windowTarget?: T.WebGLRenderTarget;
  renderWindow?: (renderer: T.WebGLRenderer, view: { yaw: number; pitch: number }) => void;
  setCeiling?: (amount: number) => void;
  lamps = 0;
  alive = true;
  image?: HTMLImageElement;
  cabinet?: T.Group;
  stickers = new Set<HTMLImageElement>();
  constructor(public invalidate: () => void, public lampOn: boolean) {}

  animate(tick: (t: number) => void) {
    if (this.motion) this.animated.push(tick);
  }

  map(kind: string, ...colors: string[]) {
    const key = [kind, ...colors].join('/');
    if (!this.textures.has(key)) this.textures.set(key, paint(kind, colors));
    return this.textures.get(key)!;
  }

  finish(color: string, pattern = '', shine = 0, glow = 0) {
    const key = [color, pattern, shine, glow].join('/');
    if (!this.materials.has(key)) this.materials.set(key, new T.MeshStandardMaterial({
      color, roughness: shine ? .34 : .82, metalness: shine,
      map: pattern ? this.map(pattern, '#ffffff') : null,
      emissive: glow ? color : '#000000', emissiveIntensity: glow,
    }));
    return this.materials.get(key)!;
  }

  geo(key: string, make: () => T.BufferGeometry) {
    if (!this.geometry.has(key)) this.geometry.set(key, make());
    return this.geometry.get(key)!;
  }

  group(parent: T.Object3D, x = 0, y = 0, z = 0, yaw = 0) {
    const g = new T.Group();
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    parent.add(g);
    return g;
  }

  mesh(p: T.Object3D, geometry: T.BufferGeometry, m: Finish, x: number, y: number, z: number) {
    const obj = new T.Mesh(geometry, typeof m === 'string' ? this.finish(m) : m);
    obj.position.set(x, y, z);
    obj.castShadow = obj.receiveShadow = !(obj.material instanceof T.MeshBasicMaterial);
    p.add(obj);
    return obj;
  }

  box(p: T.Object3D, x: number, y: number, z: number, w: number, h: number, d: number, m: Finish, r = .03) {
    const geo = this.geo(['b', w, h, d, r].join(), () => r
      ? new RoundedBoxGeometry(w, h, d, r > .075 ? 3 : 1, r)
      : new T.BoxGeometry(w, h, d));
    return this.mesh(p, geo, m, x, y, z);
  }

  oval(p: T.Object3D, x: number, y: number, z: number, w: number, h: number, d: number, m: Finish) {
    const obj = this.mesh(p, this.geo('oval', () => new T.SphereGeometry(.5, 20, 14)), m, x, y, z);
    obj.scale.set(w, h, d);
    return obj;
  }

  drum(p: T.Object3D, x: number, y: number, z: number, r: number, h: number, m: Finish, bottom = r) {
    const geo = this.geo('drum' + bottom / r, () => new T.CylinderGeometry(1, bottom / r, 1, 36));
    const obj = this.mesh(p, geo, m, x, y, z);
    obj.scale.set(r, h, r);
    return obj;
  }

  ring(p: T.Object3D, x: number, y: number, z: number, r: number, tube: number, m: Finish) {
    return this.mesh(p, this.geo('ring' + [r, tube], () => new T.TorusGeometry(r, tube, 8, 32)), m, x, y, z);
  }

  halo(p: T.Object3D, x: number, y: number, z: number, size: number, color: string) {
    const sprite = new T.Sprite(new T.SpriteMaterial({
      map: this.map('glow'), color, opacity: .52, blending: T.AdditiveBlending, depthWrite: false,
    }));
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(size);
    p.add(sprite);
    this.animate(t => { sprite.material.opacity = .47 + .07 * Math.sin(t * 1.8 + x); });
  }

  particle(parent: T.Object3D, glyph: string, color: string) {
    const sprite = new T.Sprite(new T.SpriteMaterial({
      map: glyph ? this.map('glyph', glyph) : this.map('glow'),
      color, transparent: true, depthWrite: false, toneMapped: false,
    }));
    parent.add(sprite);
    return sprite;
  }

  drift(parent: T.Object3D, x: number, y: number, z: number, glyph = '', count = 3, rise = .56) {
    for (let i = 0; i < count; i++) {
      const sprite = this.particle(parent, glyph, glyph ? '#ffe49a' : '#fffaf3');
      const animate = (t: number) => {
        const phase = (t * (glyph ? .22 : .42) + (i + .5) / count) % 1;
        const p = glyph === '♪' ? Math.min(1, phase * 1.65) : phase;
        sprite.position.set(x + .09 * Math.sin(4 * p + i * 2.4), y + rise * p, z + .058 * Math.cos(i * 3));
        sprite.scale.setScalar(glyph ? .2 : .19 + .34 * p);
        sprite.material.rotation = glyph ? .24 * Math.sin(t + i) : 0;
        sprite.material.opacity = Math.sin(p * Math.PI) * (glyph ? .94 : .56);
      };
      animate(0);
      this.animate(animate);
    }
  }

  shadow(p: T.Object3D, x: number, z: number, w: number, d: number, y = .009, opacity = .52) {
    const key = 'shade' + opacity;
    if (!this.materials.has(key)) this.materials.set(key, new T.MeshBasicMaterial({
      map: this.map('glow'), color: '#492134', transparent: true, opacity, depthWrite: false,
    }));
    const plane = this.mesh(p, this.geo('plane', () => new T.PlaneGeometry()), this.materials.get(key)!, x, y, z);
    plane.rotation.x = -Math.PI / 2;
    plane.scale.set(w, d, 1);
  }

  /** 同材质与几何体的静态零件按批次绘制，保留动态窗景、灯光和透明层。 */
  batch(root: T.Group) {
    const batches = new Map<string, T.Mesh[]>();
    root.updateWorldMatrix(true, true);
    root.traverse(obj => {
      if (!(obj instanceof T.Mesh) || obj instanceof T.InstancedMesh || obj.material.transparent) return;
      const key = [obj.geometry.uuid, obj.material.uuid, obj.userData.ignoreRay, obj.userData.part].join('/');
      if (!batches.has(key)) batches.set(key, []);
      batches.get(key)!.push(obj);
    });
    const inverse = root.matrixWorld.clone().invert();
    for (const meshes of batches.values()) {
      if (meshes.length < 2) continue;
      const first = meshes[0];
      const batch = new T.InstancedMesh(first.geometry, first.material, meshes.length);
      if (first.userData.ignoreRay || root.userData.ignoreRay) batch.userData.ignoreRay = true;
      if (first.userData.part ?? root.userData.part) batch.userData.part = first.userData.part ?? root.userData.part;
      batch.castShadow = first.castShadow;
      batch.receiveShadow = first.receiveShadow;
      // 合批会移除原父节点，按实例保留最近的家具标记，避免为拾取拆分绘制批次。
      const keys: (string | undefined)[] = [];
      meshes.forEach((m, i) => {
        for (let p: T.Object3D | null = m; p && p !== root; p = p.parent) {
          if (p.userData.furnitureKey) {
            keys[i] = p.userData.furnitureKey;
            break;
          }
        }
        batch.setMatrixAt(i, new T.Matrix4().multiplyMatrices(inverse, m.matrixWorld));
        m.removeFromParent();
      });
      if (keys.length) batch.userData.furnitureKeys = keys;
      root.add(batch);
    }
  }

  dispose() {
    this.alive = false;
    if (this.image) this.image.onload = null;
    for (const img of this.stickers) img.onload = img.onerror = null;
    this.stickers.clear();
    const materials = new Set(this.materials.values());
    const geometry = new Set(this.geometry.values());
    this.windowTarget?.dispose();
    this.windowTarget = undefined;
    this.image = undefined;
    for (const scene of [this.scene, this.exterior]) scene.traverse(obj => {
      if (obj instanceof T.InstancedMesh) obj.dispose();
      if (obj instanceof T.DirectionalLight) obj.shadow.dispose();
      if (obj instanceof T.Mesh || obj instanceof T.Sprite) {
        if (obj instanceof T.Mesh) geometry.add(obj.geometry);
        materials.add(obj.material);
      }
    });
    geometry.forEach(g => g.dispose());
    materials.forEach(m => m.dispose());
    this.textures.forEach(t => t.dispose());
    this.animated.length = 0;
    this.geometry.clear();
    this.materials.clear();
    this.textures.clear();
    this.cabinet = this.backgroundDust = undefined;
    this.renderWindow = this.setCeiling = undefined;
    this.scene.clear();
    this.exterior.clear();
  }
}
