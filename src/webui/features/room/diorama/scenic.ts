import * as T from 'three';
import type { RoomIsoConfig } from '../../../../room/types.ts';
import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import type { Studio } from './kit';
import { basic, glow, particles, sample } from './sky';

type Scenic = Exclude<RoomIsoConfig['windowScenic'], 'auto' | undefined>;
const skies = {
  sakura_town: ['#ecafcb', '#ffe7d7'], neon_city: ['#579dec', '#ccfaff'], sunset_sea: ['#62beee', '#ffdf98'],
  misty_forest: ['#629eaa', '#e9f6dd'], aurora_snow: ['#60b3de', '#f1fbff'], cloud_sea: ['#57a7ee', '#fff4d9'],
};
const weather = {
  clear: { haze: 0, wind: .78 }, cloudy: { haze: .36, wind: 1.08 },
  rain: { haze: .63, wind: 1.47 }, snow: { haze: .48, wind: .61 },
};
const tint = (a: string, b: string, k: number) => '#' + new T.Color(a).lerp(new T.Color(b), k).getHexString();

export function scenicSky(key: Scenic, { phase, weatherKind }: RoomSceneSvgProps) {
  const [top, low] = skies[key];
  const night = phase === 'night', sea = key === 'sunset_sea', city = key === 'neon_city';
  const [zenith, horizon] = {
    morning: [tint(top, '#ffcecd', .34), tint(low, '#ffcf83', .56)],
    day: [top, low],
    dusk: [city ? '#583784' : '#865ca4', sea ? '#ff8136' : city ? '#ff71a9' : '#ffac7c'],
    night: [key === 'aurora_snow' ? '#041a37' : '#10163f', city ? '#913e96' : tint(low, '#384778', .93)],
  }[phase];
  const fog = night ? '#324366' : weatherKind === 'snow' ? '#deecf5' : '#73879f';
  const { haze } = weather[weatherKind];
  return [tint(zenith, fog, haze), tint(horizon, fog, haze * .79)];
}

// 外景使用自发色分层，靠近地平线的远景向天空底色过渡。
export function scenicWorld(s: Studio, key: Scenic, props: RoomSceneSvgProps, span: number, horizon: string) {
  const { phase, weatherKind } = props;
  const night = phase === 'night', dusk = phase === 'dusk', evening = night || dusk;
  const { haze, wind } = weather[weatherKind];
  const sky = s.exterior, still = s.group(sky);
  still.name = key;
  const run = span + 2.6;
  const edge = { morning: '#ffbf97', day: '#d0f5ff', dusk: '#aa5b84', night: '#141944' }[phase];
  const shade = (color: string, distance = 0) => {
    const c = new T.Color(color);
    if (night) c.multiplyScalar(.18);
    c.lerp(new T.Color(edge), { morning: .18, day: .025, dusk: .42, night: .55 }[phase]);
    return new T.MeshBasicMaterial({ color: c.lerp(new T.Color(horizon), distance + haze * .17), toneMapped: false });
  };
  const block = (g: T.Group, x: number, y: number, z: number, w: number, h: number, d: number, m: T.Material) => {
    const obj = s.mesh(g, s.geo('远景方块', () => new T.BoxGeometry()), m, x, y, z);
    obj.scale.set(w, h, d);
    return obj;
  };
  const cone = (g: T.Group, x: number, y: number, z: number, r: number, h: number, mat: T.Material) => {
    const obj = s.mesh(g, s.geo('远景松冠', () => new T.ConeGeometry(1, 1, 8)), mat, x, y, z);
    obj.scale.set(r, h, r);
    return obj;
  };
  const light = basic(evening ? '#ffda82' : '#fff0c6');
  const eaves = shade('#484667'), timber = shade('#a25e4f'), snow = shade('#f9fdff');
  const snowing = weatherKind === 'snow';
  function cottage(x: number, y: number, z: number, scale: number, steep: boolean) {
    const house = s.group(still, x, y, z);
    house.scale.setScalar(scale);
    block(house, 0, .36, 0, 1, .72, .68, steep ? timber : plaster);
    const slope = steep ? .84 : .42;
    for (const i of [-1, 1]) {
      const roof = block(house, i * .31, .67 + .31 * Math.tan(slope), 0, .71 / Math.cos(slope), .092, .92, snowing ? snow : eaves);
      roof.rotation.z = -i * slope;
      if (!steep) block(house, i * .626, .694, 0, .19, .06, .94, eaves).rotation.z = i * .2;
      for (const j of [-1, 1]) block(house, i * .263 + j * .073, .39, .35, .123, .24, .014, light);
    }
    const gable = s.mesh(house, s.geo('山墙', () => new T.ConeGeometry(1, 1, 4)), timber, 0, .68 + .3 * Math.tan(slope), 0);
    gable.scale.set(.86, .6 * Math.tan(slope), .48);
    gable.rotation.y = Math.PI / 4;
    block(house, .29, .98, -.17, .137, .52, .148, timber);
    if (steep) {
      block(house, 0, .209, .361, .177, .418, .041, eaves);
      s.oval(house, 0, .826, .24, .156, .156, .082, light);
    }
  }
  const plaster = shade('#eec8b8');
  if (key === 'sakura_town') {
    for (let layer = 0; layer < 2; layer++) {
      const base = shade(layer ? '#997789' : '#7783a1', layer ? .04 : .28);
      const step = layer ? .92 : .68;
      for (let j = 0; j < run / step + 1; j++) {
        const x = j * step - run / 2, z = -3.44 + layer * 1.12;
        const y = -.91 - layer * .77 + .84 * x / run + .34 * sample(j + layer * 30);
        block(still, x, y - 1.49, z, step + .04, 3, .53, base);
        cottage(x, y, z, step * (.72 + .21 * sample(j)), false);
      }
    }
    const incline = Math.atan(1.25 / run);
    const path = s.group(still, 0, -1.83, -1.66);
    path.rotation.z = incline;
    block(path, 0, 0, 0, run * 1.12, .251, .39, shade('#ddabb0'));
    block(path, 0, .279, .09, run * 1.12, .038, .05, eaves);
    for (let i = -Math.ceil(run); i <= run; i++) block(path, i * .55, .18, .09, .043, .276, .052, timber);
    const pink = [shade('#eb83aa'), shade('#ffbed4'), shade('#fff0f3')];
    for (let i = 0; i < 5; i++) {
      const side = i % 2 ? 1 : -1;
      const tree = s.group(sky, side * span * [.43, .41, .21, .25, .49][i], -2.45, -1.55 + .29 * i);
      const height = [2.8, 2.24, 1.22, 1.49, 1.78][i];
      block(tree, 0, height / 2, 0, .12, height, .13, timber);
      for (const j of [-1, 1]) block(tree, .22 * j, height - .23, 0, .078, .74, .09, timber).rotation.z = -.73 * j;
      for (let j = 0; j < 25; j++) {
        const a = j * 2.4, k = Math.sqrt(j / 25);
        s.oval(tree, .91 * k * Math.sin(a), height + .49 * k * Math.cos(a), .36 * (1 - k),
          .56, .46, .47, pink[(j + i) % 3]);
      }
      s.batch(tree);
      s.animate(t => { tree.rotation.z = .048 * Math.sin(t * wind + i); });
    }
    for (const i of [1, 2]) particles(s, sky, 39, pink[i], (o, j, t) => {
      const u = (sample(j + 99 * i) + t * (.066 + sample(j) * .064)) % 1;
      o.position.set((sample(j + 43 * i) - .5) * run + (u - .5) * 1.83 * wind + .22 * Math.sin(t + j),
        2.4 - 4.8 * u, -.26 + sample(j) * .43);
      o.scale.set(.027, .063, .013);
      o.rotation.set(j + t, 0, t * 1.51 + j);
    });
  }

  if (key === 'neon_city') {
    const neon = (evening ? ['#47f6ff', '#ff62c3', '#ffe284', '#c3adff'] : ['#bfe9ff', '#ddfaff', '#83bfdd']).map(basic);
    for (let row = 0; row < 3; row++) {
      const step = .39 + row * .16, z = -3.72 + row * .98;
      const mats = ['#244574', '#476796', '#557fad'].map(c => shade(c, .32 - row * .14));
      for (let j = 0; j < run / step + 1; j++) {
        const x = j * step - run / 2, h = 2.28 + sample(j + row * 31) ** 2 * 1.51 - .51 * row;
        const tower = s.group(still, x, -2.43, z);
        const mat = mats[j % 3], m = neon[j % neon.length];
        block(tower, 0, h / 2, 0, step * .95, h, .32, mat);
        if (!(j % 3)) {
          block(tower, 0, h + .08, 0, step * .61, .16, .24, mat);
          block(tower, 0, h + .23, 0, .022, .29, .04, m);
        }
        block(tower, -.425 * step, h * .52, .164, .018, .94 * h, .01, m);
        for (let k = 0; k < 3; k++) for (let l = 1; l * .152 < h - .07; l++) {
          if (sample(l * 17 + j * 31 + k) < .49) continue;
          block(tower, (k - 1) * step * .24, l * .152, .17, step * .16, .057, .009, neon[(j + k + l) % neon.length]);
        }
      }
    }
    neon.forEach((mat, i) => {
      const c = mat.color.clone();
      s.animate(t => { mat.color.copy(c).multiplyScalar((evening ? .84 : .69) + .16 * Math.sin(i * 3 + t * (1.5 + i))); });
      if (evening) s.halo(sky, (i - 1.5) * span * .24, .38, -3.92, 3.9, '#' + c.getHexString());
    });
    const road = (x: number) => -1.24 + .074 * x;
    block(still, 0, road(0), -.87, run * 1.1, .21, .35, eaves).rotation.z = .074;
    for (let i = -5; i <= 5; i++) block(still, i * 1.37, road(i * 1.37) - .89, -.87, .134, 1.78, .26, eaves);
    for (const i of [-1, 1]) particles(s, sky, 27, basic(i > 0 ? '#ff625c' : '#fff7b9'), (o, j, t) => {
      const x = i * ((sample(j) * run + t * (1.05 - haze * .46)) % run - run / 2);
      o.position.set(x, road(x) + i * .045, -.67);
      o.scale.set(.119, .019, .011);
      o.rotation.z = .074;
    });
  }

  if (key === 'sunset_sea') {
    const sea = new T.PlaneGeometry(run, 2.27, 64, 12);
    const pos = sea.attributes.position, uv = sea.attributes.uv;
    const mat = shade(dusk ? '#d57573' : '#218bac');
    const colors = [];
    for (let j = 0; j < pos.count; j++) {
      const v = uv.getY(j);
      colors.push(.25 + .75 * v, .46 + .54 * v, .75 + .25 * v);
      pos.setZ(j, (1 - v) * .72);
    }
    mat.vertexColors = true;
    sea.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    s.mesh(sky, sea, mat, 0, -1.64, -1.84);
    s.animate(t => {
      for (let j = 0; j < pos.count; j++) {
        const v = uv.getY(j);
        pos.setY(j, (v - .5) * 2.27 + .039 * wind * Math.sin(pos.getX(j) * 3 + v * 5 + t * 1.14));
      }
      pos.needsUpdate = true;
    });
    for (const gold of [false, true]) particles(s, sky, 84, glow(s, gold ? '#ffcb68' : '#bbf8ff', gold ? .98 : .55), (o, i, t) => {
      const a = i * 2.4 + t * wind, f = sample(i + 55);
      const x = gold ? -.22 * span + (sample(i) - .5) * (.45 + f * 1.59) : (sample(i) - .5) * run;
      o.position.set(x + .097 * Math.cos(a), -.55 - f * 1.79 + .04 * Math.sin(a), -1.66 + f * .63);
      o.scale.set(.29 + .26 * Math.sin(a), .064, 1);
    }, true);
    const x = span * .22;
    const rock = shade('#555276'), coral = shade('#ed563c');
    for (let i = -5; i <= 5; i++) s.oval(still, x + i * .24, -.62, -2.39,
      .81, (.9 - Math.abs(i) * .14) * (.69 + sample(i) * .38), .71, rock);
    const tower = s.group(still, x, -.31, -2.27);
    s.drum(tower, 0, .55, 0, .149, 1.12, snow, .253);
    s.drum(tower, 0, .63, 0, .181, .28, coral, .207);
    s.drum(tower, 0, 1.12, 0, .239, .084, eaves);
    s.drum(tower, 0, 1.27, 0, .144, .22, light);
    cone(tower, 0, 1.507, 0, .237, .263, coral);
    for (const i of [-1, 1]) block(tower, i * .126, 1.27, .086, .029, .24, .045, eaves);
    const beam = s.group(sky, x, .96, -2.27);
    s.mesh(beam, new T.PlaneGeometry(3.8, .47), glow(s, '#ffdd83', evening ? .88 : .39), 1.15, 0, 0);
    s.halo(sky, x, .96, -2.09, 1.23, '#ffd469');
    s.animate(t => { beam.rotation.y = .59 * t; });
    for (let j = 0; j < 3; j++) {
      const bird = s.group(sky, 0, 0, -1.2);
      for (const i of [-1, 1]) s.oval(bird, i * .118, 0, 0, .265, .036, .036, eaves).rotation.z = i * .37;
      bird.scale.setScalar(.66 + j * .19);
      const glide = (t: number) => bird.position.set((t * .23 + j * .64 + run * .21) % run - run / 2, .44 + j * .19 + .15 * Math.sin(t * .6 + j), -1.2);
      glide(0);
      s.animate(glide);
    }
  }

  if (key === 'misty_forest' || key === 'aurora_snow') {
    const ice = key === 'aurora_snow';
    if (ice) {
      for (let i = -5; i <= 5; i++) {
        const h = 1.35 + sample(i) * 1.21;
        const mat = shade(i % 2 ? '#608ab0' : '#527096', .18);
        cone(still, i * 1.46, h / 2 - 1.86, -3.75, 1.68, h, mat);
        cone(still, i * 1.46, h * .79 - 1.83, -3.75, .726, .42 * h, snow);
      }
      if (evening) for (const i of [-1, 1]) {
        const veil = new T.PlaneGeometry(run, 1, 86, 7);
        const pos = veil.attributes.position, uv = veil.attributes.uv;
        const colors = [];
        for (let j = 0; j < pos.count; j++) {
          const v = uv.getY(j);
          const c = new T.Color(i > 0 ? '#42ffad' : '#f371ff').lerp(new T.Color('#518dff'), v);
          c.multiplyScalar(Math.sin(v * Math.PI) * (1 - v) * (1 + .34 * Math.sin(j * 1.3)));
          colors.push(c.r, c.g, c.b);
        }
        veil.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
        const mat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false,
          toneMapped: false, blending: T.AdditiveBlending, opacity: (night ? .96 : .49) * (1 - .62 * haze) });
        s.mesh(sky, veil, mat, 0, 0, -4.24);
        const ripple = (t: number) => {
          for (let j = 0; j < pos.count; j++) {
            const x = pos.getX(j), v = uv.getY(j);
            pos.setY(j, .64 + .34 * Math.sin(x * .98 + i + t * .31) + v * (1.22 + .41 * Math.cos(x * 3 - t * .51)));
            pos.setZ(j, .21 * Math.cos(x + t * .32 + i));
          }
          pos.needsUpdate = true;
        };
        ripple(0);
        s.animate(ripple);
      }
      if (weatherKind !== 'rain' && !snowing) particles(s, sky, 58, basic('#efffff'), (o, i, t) => {
        o.position.set((sample(i) - .5) * run + .19 * Math.sin(t + i), 2.3 - 4.6 * ((i * .611 + t * .064) % 1), -.3);
        o.scale.setScalar(.012 + sample(i + 60) * .017);
      });
    }
    const cabinX = .067 * span;
    for (let layer = 0; layer < 3; layer++) {
      const z = -3.12 + layer * 1.13, fir = shade(ice ? '#26566c' : '#155849', .49 - layer * .22);
      const base = (ice ? -1.1 : -.51) - layer * .62;
      block(still, 0, base - .98, z, run, 2, .41, ice ? shade('#b0ceee', .14 * (2 - layer)) : fir);
      const spacing = ice ? .46 : .25;
      for (let j = 0; j < run / spacing; j++) {
        const x = (j + sample(j + layer * 78) * .39) * spacing - run / 2;
        if (!ice && layer === 2 && Math.abs(x - cabinX) < 1.02) continue;
        const h = (.62 + .52 * sample(j + layer * 51) + .34 * Math.sin(x * 1.37 + layer)) * (ice ? .72 : 1);
        const foot = base + .089 * Math.sin(x * 3 + layer);
        for (let k = 0; k < 3; k++) {
          const y = foot + h * (.07 + .25 * k), r = (.271 - .049 * k) * h;
          cone(still, x, y, z + .23, r, h * .63, fir);
          if (ice || snowing) cone(still, x, y + h * .133, z + .23, r * .76, h * .46, snow);
        }
      }
      if (!ice) {
        const mist = new T.MeshBasicMaterial({ color: horizon, map: s.map('glow'), transparent: true, depthWrite: false, opacity: .52 + haze * .4 });
        particles(s, sky, 6, mist, (o, j, t) => {
          o.position.set(((j / 6 + t * .016 * wind) % 1 - .5) * (run + 3), base + .46 + .16 * Math.sin(j * 2 + t * .25), z + .68);
          o.scale.set(4.63, .68 + .17 * Math.sin(j + t * .29), 1);
        }, true);
      }
    }
    if (!ice) {
      cottage(cabinX, -1.52, -.63, 1.18, true);
      s.halo(sky, cabinX, -1.05, -.16, 1.89, '#ffb342');
    }
  }

  if (key === 'cloud_sea') {
    const meadow = shade('#8abd76'), cliff = shade('#836483');
    for (const i of [-1, 1]) {
      const isle = s.group(sky, span * (i > 0 ? .252 : -.098), 0, -2.4);
      isle.scale.setScalar(i > 0 ? 1 : .57);
      cone(isle, 0, -.396, 0, .79, .91, cliff).rotation.z = Math.PI;
      s.oval(isle, 0, .014, 0, 1.69, .32, 1.17, meadow);
      for (const j of [-1, 1]) cone(isle, .47 * j, .27, 0, .147, .46, meadow);
      s.drum(isle, 0, .53, 0, .171, .81, plaster, .264);
      cone(isle, 0, 1.04, 0, .26, .35, timber);
      block(isle, 0, .29, .246, .117, .251, .046, timber);
      s.batch(isle);
      const mill = s.group(isle, 0, .89, .28);
      s.oval(mill, 0, 0, .08, .144, .144, .13, timber);
      for (let j = 0; j < 4; j++) {
        const arm = s.group(mill);
        arm.rotation.z = j * Math.PI / 2;
        block(arm, 0, .304, 0, .039, .62, .041, timber);
        block(arm, .083, .411, 0, .143, .397, .021, snow);
      }
      s.batch(mill);
      const spin = (t: number) => {
        mill.rotation.z = .49 + t * .52 * wind;
        isle.position.y = -.14 - i * .39 + .082 * Math.sin(t * .46 + i);
      };
      spin(0);
      s.animate(spin);
    }
    const puff = s.geo('积云', () => {
      const geo = new T.SphereGeometry(1, 14, 10);
      const pos = geo.attributes.position, colors = [];
      for (let j = 0; j < pos.count; j++) {
        const light = .72 + .28 * pos.getY(j) - .079 * pos.getX(j);
        colors.push(light, light * .84 + .16, light * .48 + .52);
      }
      return geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    });
    for (let i = 0; i < 3; i++) {
      const cloud = shade(['#ccd7f5', '#fbe7ea', '#fffdf4'][i], .12);
      cloud.vertexColors = true;
      particles(s, sky, 48, cloud, (o, j, t) => {
        const x = ((sample(j + 93 * i) + t * wind * (.006 + i * .004)) % 1 - .5) * (run + 2);
        const r = .42 + .48 * sample(j + 48);
        o.position.set(x, -.96 - .58 * i + .27 * Math.sin(x * 2 + i + t * .26) - .55 * sample(j + 45), -3.56 + 1.46 * i);
        o.scale.set(r, .79 * r, r * .74);
      }, puff);
    }
    const ray = glow(s, '#ffe896', night ? .16 : .47);
    ray.map = s.map('ray');
    for (const i of [-1, 0, 1]) s.mesh(sky, new T.PlaneGeometry(.53 + i * .23, 5.4), ray, -.6 + .67 * i, .51, .09).rotation.z = -.42;
    particles(s, sky, 62, glow(s, '#ffe398', .95), (o, j, t) => {
      const a = j + t * .49;
      o.position.set((sample(j) - .5) * run + .16 * Math.sin(a), -.79 + .88 * Math.cos(a), .14);
      o.scale.setScalar(.083 + .059 * Math.sin(a * 2));
    }, true);
  }
  s.batch(still);
}
