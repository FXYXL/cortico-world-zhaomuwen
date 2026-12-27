import * as T from 'three';
import type { roomPlan, resolveSeasonalDecor } from '../../../../room/diorama.ts';
import type { Studio, Finish } from './kit';
import { particles } from './landscape';
import { star } from './props';

type Season = Exclude<ReturnType<typeof resolveSeasonalDecor>, 'none'>;
const half = Math.PI / 2;
const milk = '#fff2dd', red = '#df3939', green = '#438169', peach = '#ffb1bc', jade = '#86c3af';
const sides = [-1, 1];

export function dressSeason(s: Studio, season: Season, plan: ReturnType<typeof roomPlan>,
  size: { width: number; depth: number; height: number }, pane: T.Group, statics: T.Group) {
  const { unit, pane: opening } = plan;
  const box = s.box.bind(s), ball = s.oval.bind(s), drum = s.drum.bind(s);
  const gold = s.finish('#f1b45c', '', .34), glow = s.finish('#ffbd51', '', 0, 1.8);
  const wood = s.finish('#ad6b47', 'wood');
  const glass = new T.MeshStandardMaterial({ color: '#9be6ff', transparent: true, opacity: .38, roughness: .16, depthWrite: false });
  const w = size.width / 2, d = size.depth / 2;
  // 软装占用靠墙前角、窗台和檐下三处留白，运动部件独立于静态实例批次。
  const nook = s.group(statics, -w + .69 * unit, 0, d - .5 * unit, .74);
  const wall = s.group(statics, -w + .18, size.height - .32 * unit, 0, half);
  const ledge = s.group(statics, plan.terrace ? 0 : opening.x - opening.width * .13, opening.sill + .118, -d + .295);
  for (const group of [nook, wall, ledge]) {
    group.scale.setScalar(unit);
    group.userData.season = season;
  }
  if (plan.tatami) {
    nook.position.y = .028;
    nook.scale.setScalar(.82 * unit);
    wall.position.x += .045;
  }
  if (plan.terrace) {
    nook.scale.setScalar(.84 * unit);
    wall.position.y += .08 * unit;
  }
  const mobile = (parent: T.Group) => {
    parent.updateWorldMatrix(true, false);
    const g = s.group(s.scene);
    g.userData.season = season;
    parent.matrixWorld.decompose(g.position, g.quaternion, g.scale);
    return g;
  };
  function spark(g: T.Group, x: number, y: number, z: number, r: number, color: Finish = glow) {
    const obj = s.mesh(g, star(s, 5), color, x, y, z);
    obj.scale.setScalar(r);
    return obj;
  }
  function gift(g: T.Group, x: number, z: number, color: string, k: number) {
    const a = s.group(g, x, 0, z, x * .72);
    a.scale.setScalar(k);
    box(a, 0, .143, 0, .33, .284, .294, color);
    box(a, 0, .259, 0, .355, .073, .321, color);
    box(a, 0, .153, 0, .058, .305, .338, gold);
    box(a, 0, .154, 0, .366, .309, .055, gold);
    for (const i of sides) s.ring(a, i * .054, .341, 0, .056, .014, gold).rotation.y = i * .56;
  }
  function cushion(color: string) {
    const fabric = s.finish(color, 'cloth');
    drum(nook, 0, .128, 0, .37, .219, wood);
    ball(nook, 0, .247, 0, .823, .233, .774, fabric);
    const pillow = s.group(nook, 0, .535, -.084);
    pillow.rotation.x = -.29;
    pillow.rotation.z = -.166;
    box(pillow, 0, 0, 0, .623, .562, .318, fabric, .152);
    box(pillow, 0, 0, 0, .639, .578, .059, milk);
    spark(pillow, 0, 0, .163, .133, milk);
    for (const i of sides) for (const j of sides) ball(pillow, .292 * i, .251 * j, 0, .119, .119, .119, milk);
  }
  function blossom(g: T.Group, x: number, y: number, c: Finish, scale = 1) {
    const flower = s.group(g, x, y, .035, x);
    flower.scale.setScalar(scale);
    for (let j = 0; j < 5; j++) {
      const a = j * 1.257;
      ball(flower, .064 * Math.sin(a), .064 * Math.cos(a), 0, .082, .127, .051, c).rotation.z = -a;
    }
    ball(flower, 0, 0, .026, .057, .057, .057, gold);
  }
  function bouquet(color: string, vase: Finish = milk) {
    ball(ledge, 0, .193, 0, .369, .409, .353, vase);
    drum(ledge, 0, .376, 0, .093, .172, vase, .118);
    s.ring(ledge, 0, .46, 0, .097, .014, gold).rotation.x = half;
    for (let i = -2; i <= 2; i++) {
      const branch = s.group(ledge, 0, .387, 0, i * .86);
      branch.rotation.z = i * .432;
      drum(branch, 0, .33, 0, .014, .699, green);
      for (let j = 1; j <= 3; j++) {
        const sign = j % 2 ? -1 : 1;
        const y = .1 + j * .185;
        ball(branch, sign * .075, y, 0, .079, .215, .048, green).rotation.z = -.94 * sign;
        if (season === 'winter') {
          for (let k = 0; k < 3; k++) ball(branch, -.04 * sign, y + k * .042, .04, .113 - k * .02, .068, .096, k === 2 ? milk : wood);
        } else if (season === 'autumn') {
          for (let k = -2; k <= 2; k++) ball(branch, k * .027, y + .084, .037, .062, .166, .039,
            i < 0 ? '#ed592d' : '#ffbf30').rotation.z = -.376 * k;
        } else blossom(branch, -.052 * sign, y, color, season === 'midautumn' ? .48 : .83);
      }
    }
  }
  function tray() {
    box(ledge, 0, .032, 0, 1.324, .062, .469, wood);
    for (const i of sides) box(ledge, 0, .072, .226 * i, 1.307, .054, .026, gold);
  }
  function tea(x: number) {
    ball(ledge, x, .208, 0, .319, .286, .315, jade);
    drum(ledge, x, .343, 0, .128, .038, jade);
    ball(ledge, x, .39, 0, .069, .065, .069, gold);
    s.ring(ledge, x - .153, .248, 0, .092, .021, jade);
    drum(ledge, x + .158, .254, 0, .038, .197, jade, .065).rotation.z = -.891;
    for (const i of sides) {
      drum(ledge, x + .43, .133, i * .095, .087, .139, jade, .055);
      drum(ledge, x + .43, .204, i * .095, .076, .009, '#ad7539');
    }
  }

  const garlands: Partial<Record<Season, string[]>> = {
    festive: ['#ffb64f', '#fd6445'], autumn: ['#ff8725'], winter: [milk], winter_solstice: ['#ffc65c'],
    halloween: ['#a762ff', '#ff8323'], christmas: [red, '#65dec3', '#ffc45b', '#96c1ff'],
    newyear: ['#ffe292'], qixi: ['#ff708e', '#ffabbd'],
  };
  const colors = garlands[season];
  if (colors) {
    const y = (i: number) => -.151 * Math.sin(i * Math.PI / 6) ** 2;
    for (let i = 0; i <= 18; i++) {
      const x = (i - 9) * .357, h = y(i), color = colors[i % colors.length];
      const bulb = s.finish(color, '', 0, 2);
      if (i < 18) {
        const dy = y(i + 1) - h;
        box(wall, x + .1785, h + dy / 2, 0, Math.hypot(.357, dy), .018, .018, wood, 0).rotation.z = Math.atan2(dy, .357);
      }
      if (season === 'qixi') {
        for (const j of sides) ball(wall, x + j * .036, h - .074, .022, .119, .183, .084, bulb).rotation.z = -.61 * j;
      } else if (season === 'winter') spark(wall, x, h - .08, 0, .103, bulb);
      else if (season === 'festive' && i % 2) {
        box(wall, x, h - .126, 0, .161, .161, .056, bulb).rotation.z = .785;
        for (const j of sides) s.ring(wall, x + j * .078, h - .126, .036, .066, .017, gold);
        drum(wall, x, h - .286, 0, .024, .139, red, .047);
      } else ball(wall, x, h - .042, 0, .102, .141, .102, bulb);
      if (!(i % 2)) s.halo(wall, x, h - .067, .051, .514, color);
      if (season === 'newyear' && i % 2) {
        drum(wall, x, h - .276, .023, .236, .389, [red, jade, '#ac7acb'][i % 3], .002).scale.z *= .12;
        spark(wall, x, h - .221, .058, .089);
      }
    }
  }
  if (['spring', 'qixi', 'christmas'].includes(season)) {
    const snow = season === 'christmas', rising = season === 'qixi';
    const mat = new T.MeshBasicMaterial({ color: snow ? milk : rising ? '#ffdc99' : peach, transparent: true, opacity: .87 });
    particles(s, snow ? s.exterior : pane, snow ? 76 : 24, mat, (o, i, t) => {
      const a = t * .52 + i * 2.4;
      const u = (i * .617 + t * (.067 + i % 4 * .013)) % 1;
      const x = Math.sin(i * 71) * .39 + .057 * Math.sin(a);
      if (snow) o.position.set(x * 7, 2 - 4 * u, -.4 - i % 3);
      else o.position.set(x * opening.width, opening.sill + (opening.top - opening.sill) * (rising ? u : 1 - u), plan.terrace ? .24 : .28);
      o.rotation.z = a;
      const k = Math.sin(u * Math.PI);
      o.scale.set(.029 * k, (snow ? .029 : .057) * k, .018 * k);
    });
  }

  if (season === 'spring' || season === 'christmas' || season === 'winter') {
    // 贴紧窗上沿木框（露台贴紧玻璃拱梁），避免在窗前空气中悬空
    const branch = s.group(pane, 0, opening.top - .093, plan.tatami ? .19 : plan.terrace ? .135 : .175);
    branch.userData.season = season;
    branch.scale.setScalar(unit);
    for (let j = -9; j <= 9; j++) {
      const x = j * .134, y = .064 * Math.sin(j * .74);
      ball(branch, x, y, 0, .257, .044, .054, wood).rotation.z = .342 * Math.cos(j * .74);
      for (const i of sides) ball(branch, x, y + i * .055, 0, .247, .084, .066, green).rotation.z = i * .56;
      if (season === 'spring') {
        blossom(branch, x, y - .068, j % 3 ? peach : milk);
        if (!(j % 4)) {
          drum(branch, x, y - .264, 0, .013, .43, wood);
          for (let i = 1; i <= 3; i++) blossom(branch, x + Math.sin(i * 4) * .045, y - .138 * i, peach, .81);
        }
      } else if (j % 2) ball(branch, x, y + .055, .058, .21, .105, .1, milk);
    }
    s.batch(branch);
  }
  if (season === 'spring' || season === 'winter' || season === 'autumn') {
    bouquet(peach);
    if (season !== 'autumn') cushion(season === 'spring' ? peach : '#e2ad88');
    else {
      box(nook, 0, .379, 0, .65, .714, .475, '#903f35', .087);
      box(nook, 0, .389, .241, .534, .43, .069, '#402f36');
      for (let j = -2; j <= 2; j++) {
        ball(nook, j * .082, .322, .279, .107, .214 + .086 * Math.cos(j * 4), .046, glow).userData.svgMotion = 'flame';
        box(nook, j * .095, .39, .313, .022, .434, .026, gold);
      }
      s.halo(nook, 0, .376, .349, 1.12, '#ff8a32');
      drum(nook, 0, .839, -.096, .118, .235, wood);
      box(nook, 0, .963, -.096, .335, .049, .316, gold);
    }
  }
  if (season === 'qingming' || season === 'festive') {
    const citrus = season === 'festive';
    drum(nook, 0, .174, 0, .298, .348, citrus ? red : jade, .208);
    drum(nook, 0, .321, 0, .315, .054, gold);
    for (let i = 0; i < 7; i++) {
      const stem = s.group(nook, Math.sin(i * 5) * .113, .333, Math.cos(i * 5) * .111, i * 2.4);
      stem.rotation.z = i === 0 ? 0 : citrus ? .307 : .129;
      const h = .741 + (i % 3) * .129;
      drum(stem, 0, h / 2, 0, .03, h, citrus ? wood : green);
      for (let j = 0; j < 5; j++) {
        const y = h - j * .119;
        const sign = j % 2 ? -1 : 1;
        ball(stem, .089 * sign, y, 0, .103, .273, .076, j % 2 ? '#8eba58' : green).rotation.z = -.91 * sign;
        if (citrus) ball(stem, .074 * sign, y - .083, .085, .125, .13, .127, '#ff9025');
        else drum(stem, 0, y, 0, .036, .027, jade);
      }
    }
    if (!citrus) {
      tray();
      tea(-.127);
      for (let i = -5; i <= 5; i++) {
        const length = .437 + .223 * Math.cos(i);
        drum(wall, i * .482, -length / 2, 0, .011, length, green);
        for (let j = 0; j < 4; j++) ball(wall, i * .482 + .042 * (-1) ** j, -length * (j + 1) / 4, 0,
          .062, .204, .052, '#99c35d').rotation.z = .544 * (-1) ** j;
      }
      const kite = s.group(wall, -2.96, -.741, .06);
      box(kite, 0, 0, 0, .515, .515, .049, jade).rotation.z = .785;
      for (const i of sides) box(kite, 0, 0, .029, .703, .021, .033, milk).rotation.z = i * half / 2 + half / 2;
      for (let i = 0; i < 4; i++) box(kite, Math.sin(i) * .072, -.414 - i * .112, .021, .128, .128, .054, i % 2 ? peach : gold).rotation.z = .785;
    } else {
      const fortune = s.group(wall, -3.11, -1.25, .02);
      fortune.rotation.z = .785;
      box(fortune, 0, 0, 0, .654, .654, .047, new T.MeshStandardMaterial({ map: s.map('fortune') }));
    }
  }
  if (season === 'summer' || season === 'festive' || season === 'dragonboat') {
    const festive = season === 'festive', sachet = season === 'dragonboat';
    // 从窗上沿/窗帘杆下缘自然垂挂，保留与玻璃的安全间距且不悬空出窗
    const hangZ = plan.tatami ? .18 : plan.terrace ? (sachet ? .14 : .225) : (sachet ? .18 : .235);
    for (const i of festive ? [-2, -1, 1, 2] : sides) {
      const bell = s.group(pane, i * opening.width * (festive ? .147 : .246), opening.top, hangZ);
      bell.userData.season = season;
      bell.userData.svgMotion = 'sway';
      bell.scale.setScalar(unit * (festive ? .86 : 1));
      const y = Math.abs(i) === 2 ? -.819 : -.507;
      drum(bell, 0, y / 2, 0, .011, -y, gold);
      if (sachet) {
        for (let j = 0; j < 5; j++) {
          const h = -.303 - .234 * j;
          box(bell, 0, h, 0, .162, .163, .098, [red, gold, jade, '#80a3ec', peach][j]).rotation.z = .785;
          ball(bell, 0, h, .057, .056, .057, .021, gold);
        }
        drum(bell, 0, -1.448, 0, .031, .23, red, .069);
      } else {
        ball(bell, 0, y, 0, .413, .454, .413, festive ? s.finish(red, '', 0, .829) : glass);
        for (const j of sides) drum(bell, 0, y + j * .214, 0, .096, .059, gold);
        if (festive) {
          for (let k = 0; k < 5; k++) {
            const rib = s.ring(bell, 0, y, 0, .208, .006, gold);
            rib.rotation.y = k * .628;
            rib.scale.y = 1.087;
          }
          for (let k = -2; k <= 2; k++) drum(bell, k * .023, y - .446, 0, .009, .389, glow);
          s.halo(bell, 0, y, .192, .923, '#ff7925');
        } else {
          box(bell, 0, y - .46, 0, .137, .416, .02, i > 0 ? jade : peach);
          spark(bell, 0, y - .448, .017, .058);
        }
      }
      s.animate(t => { bell.rotation.z = .084 * Math.sin(t * 1.24 + i); });
    }
    if (sachet) {
      tray();
      for (let i = -1; i <= 1; i++) {
        const g = s.group(ledge, i * .358, .186, 0, i * .423);
        s.mesh(g, s.geo('粽子', () => new T.TetrahedronGeometry(.218)), i ? green : '#abc364', 0, .008, 0);
        for (const j of sides) box(g, j * .044, 0, 0, .021, .273, .218, milk).rotation.z = j * .169;
      }
      for (const i of sides) {
        const bundle = s.group(wall, i * 2.841, -1.299, .035);
        for (let j = -5; j <= 5; j++) ball(bundle, .049 * j, .274, 0, .092, 1.136, .071, j % 2 ? '#8daf59' : green).rotation.z = -.109 * j;
        box(bundle, 0, -.068, .061, .324, .096, .067, red);
      }
    } else if (!festive) {
      tray();
      for (const i of [-1, 0, 1]) {
        const a = s.group(ledge, i * .287 - .142, .079, 0, .28 * i);
        box(a, 0, .032, 0, .229, .057, .23, green);
        box(a, 0, .086, 0, .227, .051, .227, milk);
        box(a, 0, .181, 0, .227, .159, .226, '#f45559');
        for (let j = -1; j <= 1; j++) ball(a, j * .067, .202, .115, .021, .047, .013, '#573332');
      }
      for (let i = -3; i <= 3; i++) ball(ledge, .469 + i * .025, .094, .039, .048, .056, .221, i % 2 ? milk : peach).rotation.y = -.276 * i;
      drum(nook, 0, .06, 0, .283, .118, jade);
      drum(nook, 0, .339, 0, .063, .528, gold);
      const rotor = s.group(mobile(nook), 0, .737, 0);
      rotor.userData.svgMotion = 'spin';
      for (let i = 0; i < 3; i++) {
        const blade = s.group(rotor);
        blade.rotation.z = i * 2.094;
        ball(blade, .034, .17, 0, .186, .316, .05, jade).rotation.z = -.328;
      }
      s.animate(t => { rotor.rotation.z = t * 2.1; });
      for (let j = 0; j < 8; j++) box(nook, 0, .737, .059, .017, .71, .014, gold).rotation.z = j * .393;
      for (const r of [.238, .36]) s.ring(nook, 0, .737, .062, r, .017, gold);
      ball(nook, 0, .737, .062, .176, .176, .122, milk);
    }
  }
  if (season === 'qixi' || season === 'midautumn') {
    const moon = season === 'midautumn';
    bouquet(moon ? '#ffd25c' : red, moon ? jade : glass);
    if (moon) {
      const body = s.finish(milk, '', 0, .651);
      ball(nook, 0, .284, 0, .54, .593, .512, body);
      ball(nook, 0, .688, 0, .674, .634, .596, body);
      for (const i of sides) {
        ball(nook, i * .147, 1.093, 0, .161, .565, .178, body).rotation.z = -i * .193;
        ball(nook, i * .147, 1.106, .062, .094, .417, .079, peach).rotation.z = -i * .193;
        ball(nook, i * .128, .731, .271, .062, .087, .042, '#512838');
        ball(nook, i * .19, .643, .239, .088, .049, .036, peach);
      }
      ball(nook, 0, .643, .302, .069, .046, .033, red);
      s.halo(nook, 0, .476, .238, 1.39, '#ffc356');
      const set = s.group(ledge, .965, 0, 0);
      box(set, 0, .032, 0, 1.349, .064, .429, wood);
      tea(.695);
      for (const i of sides) {
        drum(set, .438, .123, i * .102, .097, .119, '#d17b31');
        spark(set, .438, .186, i * .102, .064, gold).rotation.x = -half;
      }
    } else for (const i of sides) {
      const x = i * .447;
      drum(ledge, x, .061, 0, .128, .097, gold, .159);
      drum(ledge, x, .247, 0, .083, .311, milk);
      ball(ledge, x, .484, 0, .072, .152, .075, glow).userData.svgMotion = 'flame';
      s.halo(ledge, x, .472, 0, .643, '#ff994f');
    }
  }

  if (season === 'halloween') {
    const violet = '#382350';
    for (let i = -1; i <= 1; i++) {
      const pumpkin = s.group(nook, .392 * i, 0, i ? .181 : -.084);
      pumpkin.scale.setScalar(i === 0 ? .76 : i < 0 ? .398 : .511);
      for (let j = 0; j < 10; j++) {
        const part = s.group(pumpkin, 0, .358, 0, j * .628);
        ball(part, 0, 0, .252, .349, .696, .422, s.finish('#f4771e', '', 0, .476));
      }
      drum(pumpkin, 0, .746, 0, .053, .203, green, .087);
      for (const j of sides) ball(pumpkin, j * .139, .455, .422, .092, .123, .061, violet);
      for (let j = -3; j <= 3; j++) ball(pumpkin, j * .046, .273 + j * j * .008, .459 - j * j * .003, .065, .048, .04, glow);
      s.halo(pumpkin, 0, .261, .468, .641, '#ff9522');
      if (!i) {
        const hat = s.group(pumpkin, 0, .733, 0);
        hat.rotation.z = -.206;
        drum(hat, 0, 0, 0, .403, .059, violet);
        drum(hat, 0, .318, 0, .014, .624, violet, .271);
        drum(hat, 0, .113, 0, .21, .112, '#b060ab', .261);
        spark(hat, 0, .123, .254, .081);
      }
    }
    for (let i = -2; i <= 2; i++) {
      const bat = s.group(wall, i * 1.384, -.524 - (i % 2) ** 2 * .208, .079);
      bat.rotation.z = i * .127;
      ball(bat, 0, 0, 0, .103, .222, .077, violet);
      for (const j of sides) {
        ball(bat, .147 * j, .026, 0, .293, .107, .063, violet).rotation.z = .403 * j;
        for (let k = 1; k <= 3; k++) drum(bat, .071 * k * j, -.061 + k * .023, 0, .058, .142, violet, .002).scale.z *= .42;
      }
    }
  }
  if (season === 'winter_solstice') {
    cushion('#c45e47');
    tray();
    drum(ledge, 0, .221, 0, .236, .311, jade, .136);
    drum(ledge, 0, .377, 0, .214, .011, '#f1d5b1');
    for (const i of sides) s.ring(ledge, i * .228, .301, 0, .073, .017, gold);
    for (let j = 0; j < 7; j++) ball(ledge, .137 * Math.sin(j * 1.047), .384, j ? .137 * Math.cos(j * 1.047) : 0,
      .115, .105, .115, j % 3 ? milk : peach);
    particles(s, mobile(ledge), 13, new T.MeshBasicMaterial({ color: milk, transparent: true, opacity: .26, depthWrite: false }), (o, i, t) => {
      const u = (i / 13 + t * .456) % 1;
      o.position.set(Math.sin(i * 3 + u * 6) * .133, .419 + u * .683, Math.cos(i * 5) * .082);
      o.scale.set(.046, .097, .047).multiplyScalar(Math.sin(u * Math.PI));
    });
  }
  if (season === 'christmas') {
    drum(nook, 0, .248, 0, .124, .496, wood);
    for (let i = 0; i < 3; i++) {
      const r = .46 - i * .089, y = .365 + i * .411;
      drum(nook, 0, y + .381, 0, .018, .762, i % 2 ? '#508d6b' : '#256c59', r);
      for (let j = 0; j < 12; j++) {
        const part = s.group(nook, 0, y, 0, j * .524 + i * .313);
        ball(part, 0, .052, r - .024, .129, .132, .129, [red, glow, '#76c8fa', milk][j % 4]);
      }
    }
    const top = spark(mobile(nook), 0, 2.026, 0, .203);
    top.userData.svgMotion = 'pulse';
    s.animate(t => { top.rotation.y = t * .794; });
    s.halo(nook, 0, 2.026, .055, .937, '#ffdf79');
    gift(nook, -.323, .22, red, .836);
    gift(nook, .024, .324, jade, .71);
    gift(nook, .313, .114, milk, .899);
    for (const i of sides) {
      const sock = s.group(wall, i * 2.789, -.319, .038);
      sock.rotation.z = -.24;
      box(sock, 0, -.166, 0, .228, .432, .099, red, .047);
      box(sock, .072, -.343, 0, .371, .182, .112, red, .055);
      box(sock, 0, 0, 0, .273, .124, .124, milk, .056);
      spark(sock, 0, -.161, .05, .068);
    }
  }
  if (season === 'newyear') {
    gift(ledge, 0, 0, red, 1.142);
    const balloons = mobile(nook);
    balloons.userData.svgMotion = 'sway';
    for (let j = -1; j <= 1; j++) {
      const stem = s.group(balloons);
      stem.rotation.z = j * .238;
      const h = 1.192 + .429 * Math.cos(j * 1.769);
      drum(stem, 0, h / 2, 0, .009, h, gold);
      ball(stem, 0, h, 0, .371, .493, .378, j ? gold : s.finish('#ffdf95', '', .53, .32));
      ball(stem, -.075, h + .106, .132, .049, .104, .026, milk);
    }
    s.animate(t => { balloons.rotation.z = .046 * Math.sin(t); });
    drum(nook, 0, .086, 0, .163, .173, gold);
  }
}
