import * as T from 'three';
import type { roomComposition } from '../../../../room/diorama.ts';
import type { Studio, Finish } from './kit';
import { particles } from './sky';

type Layout = ReturnType<typeof roomComposition>;
type Place = (x: number, z: number, yaw?: number, y?: number) => T.Group;
const half = Math.PI / 2;
const dark = '#653c31', ivory = '#fff2cf', jade = '#51887c';
const sides = [-1, 1];

export function teaHouse(s: Studio, root: T.Group, layout: Layout, paper: Finish, wood: Finish, light: Finish) {
  const { size: { width, height, depth }, plan: { pane, unit } } = layout;
  const w = width / 2, d = depth / 2;
  const box = s.box.bind(s);
  const start = pane.x - pane.width / 2, end = start + pane.width;
  const left = s.group(root, -w, 0, 0, half);
  const back = s.group(root, 0, 0, -d);
  for (const wall of [left, back]) {
    const span = wall === left ? depth : width;
    const a = -span / 2, b = wall === left ? d : start;
    box(wall, (a + b) / 2, height / 2, -.108, b - a, height, .218, paper, 0);
    const cells = Math.round((b - a) / .42);
    for (let i = 0; i <= cells; i++)
      box(wall, a + i * (b - a) / cells, height / 2, .02, i % 4 ? .032 : .098, height, .06, wood, 0);
    for (let j = 1; j <= 8; j++)
      box(wall, (a + b) / 2, height * j / 9, .018, b - a, .034, .047, wood, 0);
    for (const side of sides) box(wall, side * span / 2, height / 2, -.04, .17, height, .29, wood);
    for (const y of [.17, height - .075]) box(wall, 0, y, -.03, span + .29, .26, .32, wood);
  }
  box(back, (end + w) / 2, height / 2, -.082, w - end, height, .21, wood);
  box(back, pane.x, pane.sill / 2, -.063, pane.width, pane.sill, .21, wood);
  box(back, pane.x, pane.sill, .12, pane.width + .14, .236, .64, wood);
  box(back, pane.x, pane.top, .027, pane.width + .22, .24, .34, wood);
  box(back, pane.x, pane.top + .087, .203, pane.width + .21, .03, .033, dark);
  for (const side of sides) {
    const x = pane.x + side * (pane.width / 2 - .23 * unit);
    const h = pane.top - pane.sill, y = pane.sill + h / 2;
    box(back, x, y, .031, .46 * unit, h, .084, paper);
    for (const i of [-1, 0, 1]) box(back, x + i * .23 * unit, y, .09, i ? .078 : .025, h, .085, wood);
    for (let j = 1; j < 9; j++) box(back, x, pane.sill + h * j / 9, .09, .46 * unit, .035, .047, wood);
  }

  const edge = .54 * unit, garden = 1.68 * unit;
  const mat = new T.MeshStandardMaterial({ map: s.map('rush'), roughness: .96 });
  const cell = (w + edge) / 3;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) {
    const tile = s.group(root, -w + cell * (i + .5), 0, depth * ((j + .5) / 4 - .5));
    box(tile, 0, .011, 0, cell - .012, .035, depth / 4 - .024, mat, .009);
    for (const side of sides) box(tile, side * (cell / 2 - .035), .017, 0, .069, .032, depth / 4, '#55433a', .005);
  }
  const slat = (garden - edge) / 5;
  for (let i = 0; i < 5; i++) box(root, edge + slat * (i + .5), .01, 0, slat - .009, .046, depth, wood, .008);
  const sand = new T.MeshStandardMaterial({ map: s.map('sand'), roughness: 1 });
  box(root, (garden + w) / 2, .004, 0, w - garden, .027, depth, sand, .012);
  const shade = s.group(root, -.76 * unit, height, -.7 * unit);
  const dx = w + shade.position.x, dz = d + shade.position.z;
  box(root, -w + dx / 2, height, -d + dz / 2, .119, .112, Math.hypot(dx, dz) + .1, wood).rotation.y = Math.atan2(dx, dz);
  shade.scale.setScalar(unit);
  s.drum(shade, 0, -.24, 0, .018, .48, dark);
  s.oval(shade, 0, -.67, 0, .84, .65, .84, light);
  for (let j = -3; j <= 3; j++)
    s.ring(shade, 0, -.67 + j * .092, 0, .42 * Math.sqrt(1 - (j * .283) ** 2), .011, dark).rotation.x = half;
  for (const i of sides) s.drum(shade, 0, -.67 + i * .305, 0, .155, .054, dark);
}

export function teaFurniture(s: Studio, layout: Layout, place: Place, wood: Finish, clear: boolean) {
  const { plan, size, hidden, kotatsu, desk } = layout;
  const box = s.box.bind(s), ball = s.oval.bind(s), drum = s.drum.bind(s);
  const { unit } = plan;
  const cushion = (g: T.Group, x: number, z: number, color: string) => {
    const pad = s.group(g, x, 0, z, .085);
    box(pad, 0, .1, 0, .81, .171, .79, s.finish(color, 'cloth'), .08);
    box(pad, 0, .098, 0, .822, .026, .802, ivory);
    ball(pad, 0, .181, 0, .063, .014, .063, ivory);
  };
  if (!hidden.has('shishiodoshi')) garden(s, place(size.width / 2 - 1.24 * unit, -size.depth / 2 + 1.97 * unit, 0, .019));
  let surface: T.Group | undefined;
  if (desk) {
    const g = place(plan.deskX, plan.deskZ, 0, .029);
    g.userData.furnitureKey = 'desk';
    box(g, 0, .46, 0, 2.27, .11, 1, wood);
    for (const i of sides) box(g, i * .936, .216, 0, .112, .425, .86, wood);
    cushion(g, .12, .98, jade);
    if (!kotatsu && clear) surface = s.group(g, 0, .515);
    else {
      box(g, 0, .534, .04, 1.12, .036, .62, ivory);
      for (const i of sides) drum(g, i * .565, .565, .04, .046, .74, dark).rotation.x = half;
      for (let i = 0; i < 6; i++) box(g, -.37 + .139 * i, .555, .014, .019, .004, .32 + .09 * Math.sin(i), dark, 0);
      drum(g, .821, .649, -.17, .108, .29, jade);
      for (const i of sides) drum(g, .82 + i * .05, .848, -.17, .018, .399, dark).rotation.z = -i * .27;
    }
  }
  if (!kotatsu && (surface || !clear)) return surface;
  const g = place(plan.kotatsuX, plan.kotatsuZ, 0, .029);
  g.userData.furnitureKey = kotatsu ? 'kotatsu' : 'dining';
  if (kotatsu) {
    // 随高度收窄被面，在下摆叠出波浪褶边，桌板与坐垫单独建模。
    const quilt = s.geo('kotatsu', () => {
      const geo = new T.BoxGeometry(2, 1, 2, 32, 10, 32);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), v = p.getY(i) + .5;
        const fold = .056 * Math.cos(16 * (x + z)) * (1 - v);
        const k = 1.346 - .393 * Math.sin(half * v) + fold;
        p.setXYZ(i, x * k, v * .58 + .02 + fold * .32, z * k);
      }
      geo.computeVertexNormals();
      return geo;
    });
    s.mesh(g, quilt, new T.MeshStandardMaterial({ map: s.map('brocade') }), 0, 0, 0);
    cushion(g, -1.67, 0, jade);
    cushion(g, 0, 1.68, '#50607c');
    cushion(g, 0, -1.67, '#d79341');
    s.shadow(g, 0, 0, 3.74, 3.74);
  }
  const y = kotatsu ? .66 : .06;
  box(g, 0, y, 0, 2.07, .12, kotatsu ? 2.07 : 1.18, wood, .054);
  box(g, 0, y - .031, 0, 2.084, .022, kotatsu ? 2.084 : 1.194, dark);
  const top = s.group(g, 0, y + .06);
  if (clear) return top;
  drum(top, -.402, .086, -.183, .365, .164, '#d99b4e', .264);
  for (let j = 0; j < 4; j++) s.ring(top, -.402, .048 + j * .04, -.183, .297 + j * .023, .015, ivory).rotation.x = half;
  for (let j = 0; j < 6; j++) {
    const x = -.402 + (j ? .202 : 0) * Math.sin(j * 1.257);
    const z = -.183 + (j ? .202 : 0) * Math.cos(j * 1.257);
    const h = j ? .194 : .322;
    ball(top, x, h, z, .225, .197, .225, j % 2 ? '#ff882b' : '#ffad32');
    ball(top, x, h + .101, z, .089, .026, .042, '#568339').rotation.y = j;
  }
  ball(top, .375, .16, -.16, .47, .364, .45, jade);
  drum(top, .375, .332, -.16, .143, .048, jade);
  ball(top, .375, .38, -.16, .092, .084, .092, dark);
  drum(top, .193, .217, -.024, .057, .273, jade, .095).rotation.z = .91;
  s.ring(top, .375, .31, -.16, .217, .023, dark);
  for (const side of sides) {
    drum(top, side * .35, .083, .488, .13, .166, ivory, .081);
    drum(top, side * .35, .167, .488, .112, .008, '#ab7337');
    s.drift(top, side * .35, .19, .488, '', 2, .31);
  }
}


function garden(s: Studio, g: T.Group) {
  g.userData.furnitureKey = 'shishiodoshi';
  const ball = s.oval.bind(s), drum = s.drum.bind(s), box = s.box.bind(s);
  const stone = '#85847d', bamboo = '#a0ac55', bark = '#724336';
  for (const [x, z, k] of [[.48, -1, 1], [-.35, -.74, .64], [.68, 1.37, .68], [-.84, 2.7, .51], [.07, 3.09, .3], [-.46, 3.64, .74]]) {
    ball(g, x, k * .12, z, k, k * .56, k * .69, stone).rotation.z = x * .24;
    ball(g, x, k * .29, z, k * .88, k * .27, k * .63, '#83924c').rotation.z = x * .27;
    for (let j = 0; j < 3; j++) {
      const ripple = s.ring(g, x, .009, z, .57 + j * .091, .012, '#fff5dd');
      ripple.rotation.x = half;
      ripple.scale.set(k, k * .79, .7);
    }
  }
  const maple = s.group(g, .3, 0, -1.07);
  drum(maple, 0, .77, 0, .096, 1.56, bark, .176).rotation.z = -.16;
  for (let i = 0; i < 7; i++) {
    const limb = s.group(maple, .11, 1.05 + .145 * i, 0, i * 2.4);
    const r = .68 - .081 * i;
    drum(limb, r / 2, .298, 0, .035, Math.hypot(r, .6), bark, .068).rotation.z = -Math.atan2(r, .6);
    for (let j = 0; j < 11; j++) {
      const a = j * 2.4;
      const leaf = ball(limb, r + .32 * Math.cos(a), .62 + .123 * Math.sin(j * 1.7), .33 * Math.sin(a),
        .51, .24, .4, ['#cc3933', '#fa8131', '#e34c22', '#b63236'][(i + j) % 4]);
      leaf.rotation.set(a * .09, a, .16 * Math.sin(j));
    }
  }
  const lantern = s.group(g, -.58, 0, 1.55, .32);
  drum(lantern, 0, .094, 0, .228, .189, stone, .327);
  drum(lantern, 0, .37, 0, .108, .46, stone, .152);
  box(lantern, 0, .609, 0, .55, .121, .55, stone);
  box(lantern, 0, .831, 0, .343, .378, .343, s.finish('#ffb55b', '', 0, 1.6));
  for (const i of sides) for (const j of sides) box(lantern, .18 * i, .83, .18 * j, .067, .37, .067, stone);
  drum(lantern, 0, 1.117, 0, .13, .24, stone, .474);
  ball(lantern, 0, 1.31, 0, .18, .215, .18, stone);
  s.halo(lantern, 0, .83, .23, 1.42, '#ffad49');

  const basin = s.group(g, -.22, 0, .48);
  drum(basin, 0, .133, 0, .468, .245, stone, .364);
  s.ring(basin, 0, .244, 0, .408, .073, stone).rotation.x = half;
  const water = s.finish('#82dcd9', '', .18, .3);
  drum(basin, 0, .26, 0, .364, .017, water);
  for (const i of sides) drum(g, -.22 + i * .126, .43, -.12, .045, .86, bamboo);
  drum(g, -.22, .78, -.12, .024, .44, dark).rotation.z = half;
  drum(g, -.65, .74, -.4, .075, 1.48, bamboo);
  drum(g, -.4, 1.372, -.4, .056, .57, bamboo).rotation.z = 1.47;
  // 只有水流和竹筒需要独立更新，避免合批时将活动部件烘焙在初始位置。
  const moving = s.group(s.scene);
  moving.userData.furnitureKey = 'shishiodoshi';
  g.updateWorldMatrix(true, false);
  g.matrixWorld.decompose(moving.position, moving.quaternion, moving.scale);
  const stream = drum(moving, -.174, 1.04, -.4, .018, .61, water);
  const pivot = s.group(moving, -.22, .78, -.12);
  pivot.name = '惊鹿竹筒';
  pivot.rotation.x = -.22;
  drum(pivot, 0, 0, .094, .089, 1.18, bamboo).rotation.x = half;
  for (const z of [-.39, .165, .624]) drum(pivot, 0, 0, z, .095, .034, '#dfcc7a').rotation.x = half;
  drum(pivot, 0, 0, .686, .067, .009, dark).rotation.x = half;
  if (!s.motion) return;
  // 竹筒绕横轴倾倒，回程轻敲两次。水滴从转动后的筒口起落。
  s.animate(t => {
    const p = t % 5.8;
    const down = T.MathUtils.smoothstep(p, 3.25, 4.46);
    const up = T.MathUtils.smoothstep(p, 4.55, 4.91);
    const dt = Math.max(0, p - 4.91);
    const angle = pivot.rotation.x = -.22 + .77 * (down - up) + .146 * Math.sin(dt * 23) * Math.exp(-dt * 6);
    const length = .52 - .28 * Math.tan(angle);
    stream.scale.y = length;
    stream.position.y = 1.345 - length / 2;
  });
  particles(s, moving, 12, water, (drop, i, t) => {
    const p = t % 5.8;
    const angle = pivot.rotation.x;
    const u = (p * 3.2 + i / 12) % 1;
    const h = .78 - .686 * Math.sin(angle);
    drop.scale.set(.022, .034, .022).multiplyScalar(p > 3.91 && p < 4.82 ? 1 : 0);
    drop.position.set(-.22 + .066 * Math.sin(i * 7) * u, h - (h - .27) * u * u,
      -.12 + .686 * Math.cos(angle) + u * .086);
  });
}
