import * as T from 'three';
import type { RoomModel3d, RoomVector } from '../../../../room/types.ts';
import type { Studio } from './kit';

export interface RoomBurst {
  id: number;
  kind: 'heart' | 'star' | 'note' | 'steam' | 'snow' | 'firefly' | 'petal' | 'rainbow' | 'luck' | 'splash';
  pos?: RoomVector;
}

export function propBurst(model?: RoomModel3d): RoomBurst['kind'] {
  if (model === 'snow_globe_3d') return 'snow';
  if (model === 'moss_terrarium_3d') return 'firefly';
  if (model === 'sakura_bonsai_3d') return 'petal';
  if (model === 'neon_sign_3d') return 'rainbow';
  if (model === 'lucky_cat_3d') return 'luck';
  if (model === 'mini_toaster_3d' || model === 'aroma_diffuser_3d') return 'steam';
  if (model === 'music_box_3d' || model === 'vinyl_player_3d' || model === 'guitar_3d') return 'note';
  if (model === 'hotpot_table_3d' || model === 'coffee_maker_3d' || model === 'tea_cake_3d') return 'steam';
  return model === 'plush_bear_3d' || model === 'cat_bed_3d' ? 'heart' : 'star';
}

export const colors = { heart: '#ff80aa', star: '#fff2a1', note: '#ffd467', steam: '#fff8eb',
  snow: '#e3f8ff', firefly: '#caff77', petal: '#ff9cbb', rainbow: '#ffc878', luck: '#ff83a7', splash: '#86eaff' };
export const spectrum = ['#ff79c9', '#71efff', '#f8ed79', '#d5a2ff', '#8affb5'];
export const symbols = { heart: '♥', star: '✦', note: '♪', steam: '', snow: '❄', firefly: '', petal: '❀', rainbow: '✦', luck: '♥', splash: '✧' };

export function launchBurst(s: Studio, kind: RoomBurst['kind'], pos: RoomVector) {
  const group = s.group(s.scene, ...pos);
  const count = kind === 'snow' ? 36 : kind === 'petal' ? 21 : 10;
  const particles = Array.from({ length: count }, (_, i) => {
    const sparkle = kind === 'luck' && i % 2;
    const color = sparkle ? colors.star : kind === 'rainbow' ? spectrum[i % spectrum.length] : colors[kind];
    const sprite = s.particle(group, sparkle ? '✦' : symbols[kind], color);
    sprite.material.opacity = 0;
    sprite.material.depthTest = false;
    sprite.renderOrder = 10;
    const angle = i * 2.4;
    return { sprite, x: Math.cos(angle), z: Math.sin(angle), delay: i % 3 * .063 };
  });
  function dispose() {
    group.removeFromParent();
    for (const { sprite } of particles) sprite.material.dispose();
  }
  return {
    dispose,
    tick(progress: number) {
      for (const { sprite, delay, x, z } of particles) {
        const t = Math.max(0, (progress - delay) / (1 - delay));
        const radius = (.26 + .34 * (1 - (1 - t) ** 3)) * (kind === 'steam' ? .57 : 1);
        sprite.position.set(radius * x, (.85 + .38 * z) * t + .08 * Math.sin(5 * t + x), radius * z);
        sprite.material.rotation = .45 * x * Math.sin(4 * t);
        sprite.scale.setScalar(kind === 'steam' ? .29 + t * .56 : .19 + .071 * Math.sin(t * Math.PI));
        if (kind === 'snow' || kind === 'petal') {
          const spread = kind === 'snow' ? 1.65 : .99;
          sprite.position.set(x * spread * (.45 + delay * 4) + .16 * Math.sin(t * 7 + z),
            (1.27 + .64 * z) * (1 - t) - .46 * t, z * .73);
          sprite.material.rotation = x * t * 5;
          sprite.scale.setScalar(kind === 'snow' ? .132 + delay : .215);
          if (kind === 'petal') sprite.scale.x *= .6 + .33 * Math.cos(t * 8);
        } else if (kind === 'splash') {
          sprite.position.set(t * x, (3.4 + z) * t * (1 - t), t * z);
          sprite.scale.setScalar(.17);
        } else if (kind === 'firefly') {
          sprite.position.x += .19 * Math.sin(7 * t + 2 * z);
          sprite.scale.setScalar(.27 + .13 * Math.sin(12 * t + x));
        } else if (kind === 'rainbow') {
          sprite.position.set(x * t, z * t + .32, -x * t);
        }
        sprite.material.opacity = Math.min(1, t * 12) * (1 - t * t) * (kind === 'steam' ? .67 : 1);
      }
    },
  };
}

// 把屏幕上正在踱步的头顶反投影到房间里，避免用目的地坐标提前播放互动。
export function companionHead(host: HTMLElement, camera: T.OrthographicCamera): RoomVector | undefined {
  const stand = host.parentElement?.querySelector('.cw-room-character');
  if (!stand) return;
  const rect = stand.getBoundingClientRect(), frame = host.getBoundingClientRect();
  const x = (rect.left + rect.width / 2 - frame.left) / frame.width;
  const y = (rect.top + rect.height * .1 - frame.top) / frame.height;
  const foot = (rect.top + rect.height * .94 - frame.top) / frame.height;
  const ray = new T.Raycaster();
  ray.setFromCamera(new T.Vector2(2 * x - 1, 1 - 2 * foot), camera);
  const base = Number(stand.parentElement?.dataset.floor ?? .055);
  const point = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -base), new T.Vector3());
  if (!point) return;
  const pitch = Math.asin(Math.abs(ray.ray.direction.y));
  point.y += (foot - y) * (camera.top - camera.bottom) / Math.cos(pitch);
  return point.toArray();
}
