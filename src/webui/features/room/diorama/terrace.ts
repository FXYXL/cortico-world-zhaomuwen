import * as T from 'three';
import type { roomComposition } from '../../../../room/diorama.ts';
import type { furniture } from './furniture';
import type { Studio, Finish } from './kit';
import { glow, particles } from './sky';

type Layout = ReturnType<typeof roomComposition>;
const half = Math.PI / 2, sides = [-1, 1], ivory = '#fff1d5';

export function glasshouse(s: Studio, root: T.Group, layout: Layout, paper: Finish, wood: Finish, trim: Finish,
  bulbs: T.MeshStandardMaterial, floor: string) {
  const { size: { width, depth, height }, plan: { unit } } = layout;
  const w = width / 2, d = depth / 2;
  const box = s.box.bind(s);
  const glass = new T.MeshStandardMaterial({ color: '#b3f1ff', roughness: .16, transparent: true,
    opacity: .16, depthWrite: false, side: T.DoubleSide });
  const pane = (g: T.Group, x: number, y: number, z: number, width: number, height: number) => {
    const m = s.mesh(g, s.geo('玻璃板', () => new T.PlaneGeometry()), glass, x, y, z);
    m.scale.set(width, height, 1);
    m.castShadow = false;
    return m;
  };
  const back = s.group(root, 0, 0, -d), left = s.group(root, -w, 0, 0, half);
  for (const wall of [back, left]) {
    const side = wall === left, length = side ? depth : width;
    const count = side ? 4 : 3, cell = length / count;
    const sill = (side ? .86 : .26) * unit;
    box(wall, 0, sill / 2, -.055, length + .12, sill, .18, paper);
    box(wall, 0, sill + .044, .045, length + .13, .104, .25, wood);
    box(wall, 0, height, 0, length + .22, .155, .204, trim);
    pane(wall, 0, (sill + height) / 2, .004, length, height - sill);
    const rise = Math.min(.81, cell * .41), shoulder = height - rise - .094;
    for (let j = 0; j <= count; j++) {
      const x = j * cell - length / 2;
      box(wall, x, height / 2, 0, .098, height, .128, trim);
      box(wall, x, sill + .145, 0, .152, .29, .182, wood);
      if (j === count) continue;
      const arch = s.mesh(wall, s.geo('花房拱', () => new T.TorusGeometry(1, .035, 8, 42, Math.PI)), trim,
        x + cell / 2, shoulder, .036);
      arch.scale.set(cell / 2, rise, 1);
      for (const i of sides) {
        box(wall, x + cell * (.5 + i * .386), height - .119, .018, .056, .21, .096, wood);
      }
    }
  }
  box(back, .41 * unit, .315 * unit, .277 * unit, 2.78 * unit, .126 * unit, .605 * unit, trim);

  // 左翼斜顶止于茶桌后方，前檐细灯线沿梁下垂。
  const span = 2.59 * unit, length = d - .36 * unit;
  const roof = s.group(root, -w, height + .061, -d);
  roof.rotation.z = .161;
  pane(roof, span / 2, 0, length / 2, span, length).rotation.x = -half;
  for (let j = 0; j <= 3; j++) box(roof, span / 2, 0, length * j / 3, span, .078, .091, trim);
  for (let j = 0; j <= 2; j++) box(roof, j * span / 2, 0, length / 2, .092, .088, length, trim);
  box(roof, span, -.228 * unit, 0, .093, .46 * unit, .093, trim);
  box(roof, span / 2, -.219 * unit, length, span, .052, .07, trim).rotation.z = -.161;
  box(roof, span, -.219 * unit, length, .076, .438 * unit, .076, trim);
  const line = s.group(roof, span, -.061, 0);
  const cable = (i: number) => -.216 * unit * Math.sin(i * Math.PI / 6) ** 2;
  const step = length / 18;
  const lights = new T.SpriteMaterial({ map: s.map('glow'), color: '#ffba57', blending: T.AdditiveBlending, depthWrite: false });
  for (let j = 0; j <= 18; j++) {
    const y = cable(j), z = j * step, dy = cable(j + 1) - y;
    if (j < 18) box(line, 0, y + dy / 2, z + step / 2, .019, .019, Math.hypot(step, dy), wood, 0).rotation.x = -Math.atan2(dy, step);
    s.drum(line, 0, y - .041, z, .026, .078, wood);
    s.oval(line, 0, y - .124, z, .108, .143, .108, bulbs);
    const halo = new T.Sprite(lights);
    halo.position.set(0, y - .128, z);
    halo.scale.setScalar(.597);
    line.add(halo);
  }
  lights.opacity = bulbs.emissiveIntensity * .42;
  const ceiling = s.setCeiling!;
  s.setCeiling = amount => {
    ceiling(amount);
    lights.opacity = amount * .84;
  };

  // 两段栈道用同宽木条转角拼接，右前角留作出入口。
  const boards = [floor, '#c18b65', '#e1ac79'].map(c => s.finish(c, 'wood'));
  const deck = (x: number, z: number, a: number, b: number) => {
    const n = Math.round(b / (.4 * unit)), step = b / n;
    for (let i = 0; i < n; i++) {
      box(root, x, -.009, z - b / 2 + step * (i + .5), a, .033, step - .011, boards[i % 3], .009);
    }
  };
  deck(0, d - 1.1 * unit, width, 2.2 * unit);
  deck(w - 1.1 * unit, -1.1 * unit, 2.2 * unit, depth - 2.2 * unit);
  for (const side of [true, false]) {
    const run = (side ? depth : width) - 1.72 * unit;
    const rail = side ? s.group(root, w, 0, -d + run / 2, half) : s.group(root, -w + run / 2, 0, d);
    pane(rail, 0, .229 * unit, 0, run, .398 * unit);
    box(rail, 0, .409 * unit, 0, run + .09, .071, .121, wood);
    for (let i = 0; i <= 5; i++) {
      const x = run * (i / 5 - .5);
      box(rail, x, .225 * unit, 0, .086, .45 * unit, .086, trim);
      s.oval(rail, x, .456 * unit, 0, .125, .098, .125, wood);
    }
  }
}

export function terraceFurniture(s: Studio, layout: Layout, f: ReturnType<typeof furniture>,
  place: (x: number, z: number, yaw?: number) => T.Group, accent: string, clear: boolean, fireflies: boolean) {
  const { plan, size, hidden } = layout;
  const { swingX, swingZ, scopeX, scopeZ, unit } = plan;
  const wood = s.finish('#c7884d', 'wood'), cane = s.finish('#efc080', 'wood');
  const brass = s.finish('#e2a44d', '', .48), ink = '#384456';
  const box = s.box.bind(s), ball = s.oval.bind(s), drum = s.drum.bind(s);
  if (!hidden.has('swing')) {
    const stand = place(swingX, swingZ, .78);
    stand.userData.furnitureKey = 'swing';
    s.shadow(stand, 0, 0, 2.69, 2.56, .019);
    s.ring(stand, 0, .067, 0, .829, .064, brass).rotation.x = half;
    const bow = new T.CatmullRomCurve3([[0, .068, -.826], [0, 1.68, -.973], [0, 2.48, -.759],
      [0, 2.871, -.37], [0, 2.86, 0]].map(p => new T.Vector3(...p)));
    s.mesh(stand, new T.TubeGeometry(bow, 32, .061, 8), brass, 0, 0, 0);
    const pivot = s.group(s.scene, swingX, 2.86 * unit, swingZ, .78);
    pivot.userData.furnitureKey = 'swing';
    pivot.scale.setScalar(unit);
    for (let j = 0; j < 3; j++) s.ring(pivot, 0, -.091 * j, 0, .071, .021, brass).rotation.y = j * half;
    const basket = s.group(pivot, 0, -1.32, 0);
    // 椭球经线向后收成篮背，横向藤条只包覆背面，留出椭圆入口。
    for (let j = 0; j < 15; j++) {
      const rib = s.group(basket, 0, 0, 0, j * Math.PI / 14);
      const arc = s.mesh(rib, s.geo('藤篮经线', () => new T.TorusGeometry(1, .021, 6, 28, Math.PI)), j % 2 ? cane : wood, 0, 0, 0);
      arc.rotation.z = -half;
      arc.scale.set(1.063, .798, 1);
    }
    for (let j = -6; j <= 6; j++) {
      const band = s.mesh(basket, s.geo('藤篮纬线', () => new T.TorusGeometry(1, .026, 6, 28, Math.PI)), cane, 0, j * .147, 0);
      band.scale.setScalar(.81 * Math.sqrt(1 - (j * .138) ** 2));
      band.rotation.x = -half;
    }
    const rim = s.ring(basket, 0, 0, .017, .806, .054, wood);
    rim.scale.y = 1.328;
    ball(basket, 0, -.695, -.061, 1.37, .389, 1.22, s.finish(ivory, 'cloth'));
    for (const i of sides) f.pillow(basket, .258 * i, -.307, -.154, i === 1 ? accent : '#ed916e', -.24 * i);
    box(basket, -.217, -.522, .235, .542, .102, .61, s.finish('#99bfad', 'cloth'), .05);
    box(basket, -.217, -.755, .514, .542, .491, .097, s.finish('#99bfad', 'cloth')).rotation.x = .14;
    for (let j = -5; j <= 5; j++) drum(basket, -.217 + j * .048, -1.023, .481, .011, .116, ivory);
    s.batch(pivot);
    s.animate(t => { pivot.rotation.x = .032 * Math.sin(t * .87); pivot.rotation.z = .021 * Math.cos(t * .71); });
  }

  if (!hidden.has('telescope')) {
    const scope = place(scopeX, scopeZ, -.53);
    scope.userData.furnitureKey = 'telescope';
    s.shadow(scope, 0, 0, 1.98, 1.86, .017);
    for (let j = 0; j < 3; j++) {
      const leg = s.group(scope, 0, 1.29, 0);
      leg.rotation.set(-.398, j * Math.PI * 2 / 3, 0, 'YXZ');
      drum(leg, 0, -.69, 0, .064, 1.38, wood, .043);
      for (const h of [.174, .91, 1.348]) drum(leg, 0, -h, 0, .073, .096, brass);
    }
    drum(scope, 0, 1.274, 0, .194, .134, brass);
    ball(scope, 0, 1.463, 0, .289, .34, .291, ink);
    const tube = s.group(scope, 0, 1.642, 0);
    tube.rotation.x = -.986;
    drum(tube, 0, .123, 0, .206, 1.402, ivory, .139);
    for (const y of [-.549, -.078, .102, .729, .838]) drum(tube, 0, y, 0, .185 + y * .061, .091, brass);
    drum(tube, 0, -.73, 0, .079, .369, ink);
    drum(tube, 0, -.932, 0, .124, .103, brass);
    drum(tube, 0, .889, 0, .191, .026, s.finish('#215770', '', .38, .41));
    drum(tube, .218, .141, 0, .059, .619, ink);
    drum(tube, .218, .453, 0, .076, .094, brass);
  }
  if (!hidden.has('greenhouse')) {
    const x = -size.width / 2 + 2.12 * unit, z = -size.depth / 2 + .763 * unit;
    const rack = place(x, z);
    rack.userData.furnitureKey = 'greenhouse';
    for (const i of sides) {
      box(rack, i * .87, .882, -.087, .073, 1.89, .076, wood).rotation.x = -.406;
      box(rack, i * .87, .898, -.462, .071, 1.796, .08, wood);
    }
    for (let k = 0; k < 3; k++) {
      const shelf = s.group(rack, 0, .26 + k * .568, .124 - k * .216);
      box(shelf, 0, 0, 0, 1.867, .071, .494, wood);
      for (let j = -1; j <= 1; j++) {
        const pot = s.group(shelf, .541 * j, .039, 0);
        if (j === 0 && k === 1) {
          drum(pot, 0, .141, 0, .147, .282, '#75ad9f');
          s.ring(pot, 0, .274, 0, .122, .023, brass);
          drum(pot, .181, .192, 0, .026, .269, brass, .054).rotation.z = -.82;
          continue;
        }
        const terracotta = j ? '#c86844' : ivory;
        drum(pot, 0, .107, 0, .166, .215, terracotta, .114);
        drum(pot, 0, .196, 0, .187, .061, terracotta);
        drum(pot, 0, .228, 0, .156, .012, '#58362b');
        for (let n = 0; n < 10; n++) {
          const leaf = s.group(pot, 0, .226, 0, n * 2.4);
          ball(leaf, 0, .064, .094, .096, .093, .204, ['#4b906e', '#a6c75d', '#76bfa1'][n % 3]).rotation.x = -.36 - n * .117;
        }
        if (k === 2) {
          drum(pot, 0, .401, 0, .013, .318, '#659a59');
          for (let n = 0; n < 6; n++) {
            const a = n * Math.PI / 3;
            ball(pot, .084 * Math.sin(a), .555 + .084 * Math.cos(a), .036, .105, .149, .079, j ? '#f68287' : ivory).rotation.z = -a;
          }
          ball(pot, 0, .555, .083, .112, .112, .051, '#ffbd38');
        }
      }
    }
    for (const i of sides) for (let j = 0; j < 12; j++) {
      const x = i * (.754 + .087 * Math.sin(j));
      ball(rack, x, 1.59 - j * .089, .192, .117, .191, .069, j % 2 ? '#509068' : '#8dc456').rotation.z = Math.sin(j);
    }
    if (fireflies) {
      const swarm = s.group(s.scene, x, 0, z);
      swarm.scale.setScalar(unit);
      particles(s, swarm, 12, glow(s, '#ffdb61', .97), (o, i, t) => {
        const a = i * 4.17 + t * .57;
        o.position.set(1.18 * Math.sin(a), 1.33 + .84 * Math.cos(a * .84), .71 + .42 * Math.sin(i + t * .39));
        o.scale.setScalar(.111 + .072 * Math.cos(a * 3));
      }, true);
    }
  }
  if (!hidden.has('plant')) f.plant(place(-size.width / 2 + .61 * unit, -size.depth / 2 + .931 * unit));
  if (layout.dining) return f.afternoonTea(place(plan.diningX, plan.diningZ, Math.PI / 4), clear);
  if (clear && !layout.customTable) {
    const tray = place(plan.diningX, plan.diningZ, Math.PI / 4);
    tray.userData.furnitureKey = 'dining';
    drum(tray, 0, .113, 0, .929, .132, wood);
    return s.group(tray, 0, .184, 0);
  }
}
