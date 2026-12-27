import * as T from 'three';
import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import type { roomPlan } from '../../../../room/diorama.ts';
import { Studio, type Finish } from './kit';
import { landscape, motes } from './landscape';

const tau = Math.PI * 2;
const cream = '#fff1d7';

export function windowScene(s: Studio, g: T.Group, pane: ReturnType<typeof roomPlan>['pane'],
  props: RoomSceneSvgProps, top: string, bottom: string, wall: Finish, wood: Finish, textile: Finish, vector = false) {
  const { width, sill, top: lintel, living } = pane;
  const h = lintel - sill;
  if (!vector) {
    windowGlass(s, g, props, top, bottom, width, h, sill + h / 2);
    motes(s, props, g, width, lintel);
  }
  if (pane.terrace || pane.tatami) return;
  const mid = sill + h / 2, radius = width / 2;
  const style = props.isoConfig?.windowStyle ?? 'bay';
  const box = s.box.bind(s);

  const rise = style === 'arch' ? Math.min(radius, h * .43) : 0;
  const shoulder = lintel - rise;
  for (const i of [-1, 1])
    box(g, i * (radius - .053), (sill + shoulder) / 2, .048, .136, shoulder - sill + .07, .306, wood);
  if (rise) {
    const arch = new T.Shape();
    arch.moveTo(-radius, 0);
    arch.lineTo(-radius, rise + .01);
    arch.lineTo(radius, rise + .01);
    arch.lineTo(radius, 0);
    arch.absellipse(0, 0, radius, rise, 0, Math.PI, false, 0);
    s.mesh(g, new T.ExtrudeGeometry(arch, { depth: .246, bevelEnabled: false }), wall, 0, shoulder, -.213);
    const rim = s.mesh(g, new T.TorusGeometry(1, .078 / radius, 12, 64, Math.PI), wood, 0, shoulder, .113);
    rim.scale.set(radius - .05, rise, radius);
    box(g, 0, shoulder, .091, width, .064, .088, cream);
  } else {
    box(g, 0, lintel, .058, width + .06, .138, .27, wood);
    if (style === 'grid') for (let j = 1; j <= 3; j++) box(g, 0, sill + j * h / 4, .102, width, .055, .081, cream);
  }
  for (const x of living ? [0] : [-width / 6, width / 6])
    box(g, x, (sill + shoulder) / 2, .091, living ? .091 : .059, shoulder - sill, .094, cream);
  box(g, 0, sill, .084, width + .24, .164, style === 'bay' ? .69 : .419, wood, .067);
  box(g, 0, sill + .095, .17, width + .1, .046, .34, cream);
  s.drum(g, 0, lintel + .14, .24, .038, width + .48, wood).rotation.z = tau / 4;
  const length = h - .08;
  for (const i of [-1, 1]) {
    s.oval(g, i * (radius + .24), lintel + .14, .24, .145, .145, .145, wood);
    for (let j = 0; j < 4; j++) {
      const x = i * (radius - .25 + j * .102);
      s.ring(g, x, lintel + .13, .24, .077, .013, wood).rotation.y = tau / 4;
      const fold = s.geo('curtain' + i, () => {
        const geo = new T.CylinderGeometry(.098, .127, length, 14, 32);
        const pos = geo.attributes.position;
        for (let k = 0; k < pos.count; k++) {
          const t = .5 - pos.getY(k) / length;
          pos.setX(k, pos.getX(k) + i * t * (.17 - .19 * Math.cos(t * tau)));
        }
        geo.computeVertexNormals();
        return geo;
      });
      s.mesh(g, fold, textile, x, mid + .108, .225 + (j % 2) * .067);
    }
    box(g, i * (radius + .062), mid, .261, .545, .12, .361, wood, .058);
  }
}

// 仅实时渲染创建独立窗景视锥和离屏纹理。
function windowGlass(s: Studio, g: T.Group, props: RoomSceneSvgProps, top: string, bottom: string,
  width: number, h: number, mid: number) {
  const target = s.windowTarget = new T.WebGLRenderTarget(Math.ceil(512 * width / h), 512);
  const span = 4 * width / h;
  const lens = new T.OrthographicCamera(-span / 2, span / 2, 2, -2, .1, 32);
  landscape(s, props, top, bottom, span);
  s.renderWindow = (renderer, view) => {
    lens.position.set((view.yaw - 45) / 16, (view.pitch - 30) / 14, 9);
    lens.lookAt(0, 0, -2);
    renderer.setRenderTarget(target);
    renderer.render(s.exterior, lens);
    renderer.setRenderTarget(null);
  };
  const glass = new T.MeshBasicMaterial({ map: target.texture, toneMapped: false });
  s.mesh(g, new T.PlaneGeometry(width, h), glass, 0, mid, -.015);
}
