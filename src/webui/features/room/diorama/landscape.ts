import * as T from 'three';
import { resolveSeasonalDecor } from '../../../../room/diorama.ts';
import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import { defaultSize } from '../../../../room/blueprint.ts';
import { Studio } from './kit';
import { basic, glow, particles, sample } from './sky';
import { scenicSky, scenicWorld } from './scenic';

export { particles } from './sky';

function nightSky(s: Studio, span: number) {
  const sky = s.exterior;
  const moon = new T.Shape();
  moon.absarc(0, 0, .31, .98, 5.06, false);
  moon.bezierCurveTo(-.16, -.095, -.15, .195, .31 * Math.cos(.98), .31 * Math.sin(.98));
  s.mesh(sky, new T.ShapeGeometry(moon), basic('#fff3bd'), -span * .22, .91, -4.42);
  s.halo(sky, -span * .22, .91, -4.43, 1.86, '#ffe6ad');
  particles(s, sky, Math.round(span * 24), basic('#fffbdf'), (o, i, t) => {
    const size = .011 + .026 * sample(i + 651) ** 3;
    o.position.set((sample(i) - .5) * (span + 2), -.69 + sample(i + 150) * 3.2, -5.8 + sample(i + 300) * 1.16);
    o.scale.setScalar(size * (.77 + .38 * Math.sin(t * (.78 + sample(i + 500) * 2.1) + i * 7)));
  });
  const meteor = s.group(sky, 0, 0, -4);
  const trail = glow(s, '#c9e6ff', .85);
  const tail = s.mesh(meteor, new T.PlaneGeometry(1.8, .066), trail, .39, 0, 0);
  tail.renderOrder = 1;
  s.oval(meteor, 0, 0, 0, .072, .072, .072, basic('#fffffc'));
  meteor.rotation.z = .45;
  meteor.visible = false;
  s.animate(t => {
    const u = ((t + 15) % 22) / 2.7;
    meteor.visible = u < 1;
    if (!meteor.visible) return;
    meteor.position.set(span * (.45 - .65 * u), 1.64 - u * span * .31, -4);
    meteor.scale.setScalar(Math.sin(u * Math.PI));
  });
}

export function landscape(s: Studio, props: RoomSceneSvgProps, top: string, bottom: string, span: number) {
  s.motion = props.isoConfig?.ambientMotion !== false;
  const { phase, weatherKind } = props;
  const night = phase === 'night', dusk = phase === 'dusk', rain = weatherKind === 'rain';
  const choice = props.isoConfig?.windowScenic;
  const scenic = choice && choice !== 'auto' ? choice : undefined;
  if (scenic) [top, bottom] = scenicSky(scenic, props);
  const sky = s.exterior;
  const backdrop = new T.MeshBasicMaterial({ map: s.map('sky', top, bottom), toneMapped: false });
  s.mesh(sky, new T.PlaneGeometry(span + 5, 5.6), backdrop, 0, 0, -6.4);
  if (resolveSeasonalDecor(props.isoConfig?.seasonalDecor, props.roomDate) === 'midautumn') {
    s.mesh(sky, new T.CircleGeometry(.804, 96), basic('#fff6cf'), span * .205, .888, -3.36);
    s.halo(sky, span * .205, .888, -3.39, 3.54, '#ffdf92');
  } else if (night) nightSky(s, span);
  else if (weatherKind === 'clear') {
    const y = dusk ? -.14 : .89;
    s.oval(sky, -span * .22, y, -4.4, .57, .57, .42, basic(dusk ? '#ffda80' : '#fff5c1'));
    s.halo(sky, -span * .22, y, -4.42, 2.1, '#ffdc87');
  }
  if (dusk) {
    particles(s, sky, 9, glow(s, '#ff9d66', .59), (o, i, t) => {
      o.position.set((sample(i) - .5) * span + .46 * Math.sin(i + t * .14), .09 * i - .19, -4.7);
      o.scale.set(3 + sample(i) * 3, .45 + .21 * Math.sin(i + t * .31), 1);
    }, true);
  }

  if (scenic) scenicWorld(s, scenic, props, span, bottom);
  else defaultWorld(s, props, span);
  if (rain || weatherKind === 'snow') {
    const mat = basic('#effaff');
    mat.transparent = true;
    mat.opacity = rain ? .64 : .9;
    mat.depthWrite = false;
    particles(s, sky, Math.round(span * 35), mat, (o, i, t) => {
      const depth = sample(i + 211);
      const f = (sample(i) + t * (rain ? .89 : .087) * (.63 + depth * .66)) % 1;
      const drift = rain ? -1.47 * f : Math.sin(i + t * .85) * .23;
      o.position.set((sample(i + 325) - .5) * (span + 3) + drift + (rain ? .75 : 0), 2.38 - f * 4.76, -3 + depth * 2.96);
      o.rotation.set(rain ? 0 : t * .78 + i, 0, rain ? -.3 : i + t * .51);
      const k = .55 + depth * .65;
      o.scale.set((rain ? .009 : .031) * k, (rain ? .139 : .024) * k, .011 * k);
    });
  }
}

function defaultWorld(s: Studio, props: RoomSceneSvgProps, span: number) {
  const { phase, weatherKind } = props;
  const night = phase === 'night', dusk = phase === 'dusk', rain = weatherKind === 'rain';
  const sea = props.theme === 'sea';
  const sky = s.exterior;
  const cloud = { morning: '#ffebdc', day: '#fffafa', dusk: '#ffc19a', night: '#606293' }[phase];
  for (let layer = 0; layer < 2; layer++) {
    const mat = basic(rain ? (night ? '#41446e' : '#acbdd2') : cloud);
    mat.color.multiplyScalar(layer ? .98 : .77);
    const run = span + 4;
    const group = s.group(sky, 0, 0, -3.85 + layer * 1.28);
    const clusters = Array.from({ length: 4 }, (_, i) => {
      const puff = s.group(group, 0, (layer ? .07 : 1.32) + .51 * sample(i + layer * 7), 0);
      for (let j = -2; j <= 2; j++)
        s.oval(puff, j * .246, j === 0 ? .091 : 0, .04 * Math.cos(j), .59, .49 - Math.abs(j) * .14, .39, mat);
      puff.scale.setScalar(.58 + sample(i + layer) * .53);
      s.batch(puff);
      return puff;
    });
    const drift = (t: number) => clusters.forEach((p, i) => {
      p.position.x = (run * (i + .5 * layer) / 4 + t * (.045 + layer * .054)) % run - run / 2;
    });
    drift(0);
    s.animate(drift);
  }

  for (let i = 0; i < 2; i++) {
    const hills = new T.Shape();
    hills.moveTo(-span, -3);
    for (let j = 0; j <= 96; j++) {
      const x = (j / 48 - 1) * span;
      hills.lineTo(x, -.48 - i * .38 + Math.sin(x * 1.6 + i * 3) * .19 + .055 * Math.sin(x * 6));
    }
    hills.lineTo(span, -3);
    const colors = night ? ['#424878', '#303560'] : dusk ? ['#a96e83', '#755e79'] : ['#94b8bd', '#679694'];
    s.mesh(sky, new T.ShapeGeometry(hills), basic(colors[i]), 0, 0, -2.31 + i * .38);
  }
  if (night || dusk) {
    particles(s, sky, 38, basic('#ffcc7d'), (o, i, t) => {
      o.position.set((sample(i) - .5) * span, -.89 - sample(i + 40) * .18, -1.78);
      o.scale.setScalar(.012 + .009 * Math.sin(i + t * (1 + sample(i))));
    });
  }
  if (sea || rain) {
    const tint = night ? '#364877' : dusk ? '#bb7e89' : rain ? '#7198ae' : '#51afc0';
    if (sea) {
      const water = new T.PlaneGeometry(span + 3, 1.66, 52, 9);
      const pos = water.attributes.position;
      const mat = basic(tint);
      const colors = [];
      for (let j = 0; j < pos.count; j++) {
        const v = water.attributes.uv.getY(j);
        pos.setZ(j, (1 - v) * .42);
        colors.push(.5 + v * .46, .62 + v * .38, .77 + v * .23);
      }
      water.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      mat.vertexColors = true;
      s.mesh(sky, water, mat, 0, -1.94, -1.64);
      s.animate(t => {
        for (let j = 0; j < pos.count; j++) {
          const v = water.attributes.uv.getY(j);
          pos.setY(j, (v - .5) * 1.66 + .031 * Math.sin(pos.getX(j) * 4 + v * 7 + t * 1.14));
        }
        pos.needsUpdate = true;
      });
    }
    particles(s, sky, 72, glow(s, dusk ? '#ffe096' : '#bceeff', night ? .46 : .81), (o, i, t) => {
      const a = i * 3.8 + t * (1 + sample(i));
      o.position.set((sample(i) - .5) * (span + 1) + .065 * Math.cos(a),
        -1.16 - .98 * sample(i + 121) + .039 * Math.sin(a), -1.47 + .26 * sample(i + 121));
      o.scale.set((sea ? .46 : .21) * (.64 + .56 * Math.sin(a)), .054, 1);
    }, true);
  }

  for (const side of [-1, 1]) {
    const tree = s.group(sky, side * span * .42, -2.38, -.94);
    const leaf = basic(night ? '#25345b' : dusk ? '#64475c' : '#447c70');
    const light = basic(night ? '#35476a' : dusk ? '#97596b' : '#75a779');
    s.drum(tree, 0, .84, 0, .056, 1.7, leaf, .13);
    for (let j = 0; j < 7; j++) {
      const branch = s.group(tree, 0, .69 + j * .16, 0, 2.4 * j);
      branch.rotation.z = .74;
      s.drum(branch, 0, .36, 0, .019, .72, leaf, .046);
      s.oval(branch, 0, .74, 0, .66, .94, .68, j % 3 ? leaf : light);
    }
    s.batch(tree);
    s.animate(t => { tree.rotation.z = .055 * Math.sin(t * 1.12 + side) + .018 * Math.sin(t * 2.3); });
  }
}

export function motes(s: Studio, props: RoomSceneSvgProps, pane: T.Group, width: number, top: number) {
  const { phase, theme, weatherKind } = props;
  const tint = phase === 'night' ? (theme === 'sea' ? '#84e4ff' : '#ffecc3')
    : phase === 'dusk' ? '#ffd488' : theme === 'starlight' ? '#eddcff' : '#fffbea';
  if (props.isoConfig?.exteriorMode !== 'minimal') backgroundDust(s, tint, phase === 'night' ? .72 : .58, props.compact);
  if (weatherKind !== 'clear' || (phase !== 'day' && phase !== 'morning')) return;
  const length = Math.min(3.32, (props.isoConfig?.customBlueprint?.roomSize?.depth ?? defaultSize.depth) * .6);
  const ray = glow(s, phase === 'day' ? '#fff9cd' : '#ffda92', .22);
  ray.map = s.map('ray');
  const fall = top - .31;
  for (const i of [-1, 0, 1]) {
    const geo = new T.PlaneGeometry(1, 1);
    const pos = geo.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const f = .5 - pos.getY(j);
      pos.setXYZ(j, pos.getX(j) * width * (.32 + .14 * f) - .62 * f, -fall * f, length * f);
    }
    s.mesh(pane, geo, ray, i * width * .24, top - .21, .08);
  }
  particles(s, pane, 68, glow(s, '#fff3b3', .85), (o, i, t) => {
    const f = sample(i + 73), a = i * 5 + t * .51;
    o.position.set((sample(i) - .5) * width * .72 - .62 * f + .11 * Math.sin(a),
      top - .33 - (fall - .41) * f + .15 * Math.cos(a), .16 + f * length);
    o.scale.setScalar(.043 + .022 * Math.sin(a + i));
  }, true);
}

function backgroundDust(s: Studio, tint: string, opacity: number, compact?: boolean) {
  const outside = s.group(s.scene);
  outside.name = '盒外星尘';
  s.backgroundDust = outside;
  particles(s, outside, compact ? 58 : 116, glow(s, tint, opacity), (o, i, t) => {
    const a = t * .29 + i;
    const r = (.057 + sample(i) ** 3 * .165) * (.78 + .28 * Math.sin(a));
    o.position.set((sample(i + 122) - .5) * 20 + .29 * Math.sin(a), (sample(i + 247) - .5) * 15 + .39 * Math.cos(a), sample(i) * 2);
    o.scale.setScalar(r);
  }, true);
}
