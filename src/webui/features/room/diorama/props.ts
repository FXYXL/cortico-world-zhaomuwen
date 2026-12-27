import * as T from 'three';
import type { RoomModel3d } from '../../../../room/types.ts';
import type { Studio } from './kit';

export function star(s: Studio, points: number) {
  return s.geo('star' + points, () => {
    const shape = new T.Shape();
    for (let i = 0; i < points * 2; i++) {
      const a = i * Math.PI / points, radius = i % 2 ? .38 : 1;
      if (!i) shape.moveTo(0, 1);
      else shape.lineTo(Math.sin(a) * radius, Math.cos(a) * radius);
    }
    shape.closePath();
    return new T.ExtrudeGeometry(shape, { depth: .18, bevelSize: .045, bevelThickness: .12, bevelSegments: 3 });
  });
}

export function model(s: Studio, g: T.Group, id: RoomModel3d) {
  const box = s.box.bind(s), ball = s.oval.bind(s), drum = s.drum.bind(s);
  const wood = s.finish('#bf7851', 'wood'), brass = s.finish('#ffbc68', '', .56);
  const milk = '#fff4df', ink = '#2d2337', pink = '#eb7376', mint = '#68b9af';
  const glow = s.finish('#ffbe4f', '', 0, 1.65), half = Math.PI / 2;
  const glass = () => new T.MeshStandardMaterial({ color: '#b3f3ff', roughness: .14, opacity: .23, transparent: true, depthWrite: false });
  const sides = [-1, 1];
  switch (id) {
    case 'snow_globe_3d': {
      drum(g, 0, .079, 0, .31, .158, wood, .355);
      for (const y of [.035, .149]) drum(g, 0, y, 0, .361 - y * .25, .028, brass);
      ball(g, 0, .486, 0, .841, .841, .841, glass()).castShadow = false;
      ball(g, 0, .21, 0, .62, .138, .62, milk);
      box(g, .096, .356, .01, .257, .204, .218, '#b84934');
      box(g, .095, .35, .123, .083, .104, .016, glow);
      for (const i of sides) box(g, .093 + i * .084, .484, .01, .249, .054, .292, milk).rotation.z = -i * .55;
      for (let i = 0; i < 3; i++) {
        const r = .145 - i * .024;
        drum(g, -.16, .374 + .108 * i, 0, .017, .228, '#377364', r);
        drum(g, -.16, .417 + .108 * i, 0, .01, .173, milk, r * .82);
      }
      s.halo(g, .086, .37, .155, .49, '#ffce68');
      s.drift(g, 0, .264, .181, '✦', 4, .487);
      break;
    }
    case 'music_box_3d': {
      box(g, 0, .154, 0, .747, .304, .549, wood, .063);
      box(g, 0, .233, 0, .755, .026, .557, brass);
      box(g, 0, .176, .284, .114, .115, .025, brass);
      const lid = s.group(g, 0, .28, -.247);
      lid.rotation.x = -.26;
      box(lid, 0, .254, 0, .746, .53, .077, wood);
      box(lid, 0, .257, .04, .637, .41, .018, '#812d46');
      const rotor = s.group(g, 0, .311, .042);
      drum(rotor, 0, .018, 0, .195, .048, brass);
      drum(rotor, 0, .121, 0, .026, .204, brass);
      s.mesh(rotor, star(s, 5), glow, 0, .303, 0).scale.setScalar(.176);
      for (const i of sides) s.ring(g, .428, .136 + .059 * i, 0, .056, .017, brass);
      drum(g, .386, .136, 0, .021, .095, brass).rotation.z = half;
      s.animate(t => { rotor.rotation.y = t * .93; });
      break;
    }
    case 'moss_terrarium_3d': {
      const jar = glass();
      ball(g, 0, .36, 0, .816, .72, .816, jar).castShadow = false;
      drum(g, 0, .698, 0, .165, .134, jar).castShadow = false;
      drum(g, 0, .777, 0, .168, .092, wood);
      drum(g, 0, .049, 0, .204, .081, brass);
      for (let i = 0; i < 9; i++) ball(g, Math.cos(i * 2.4) * .189, .163, Math.sin(i * 2.4) * .19,
        .286, .143 + .056 * Math.sin(i), .279, i % 2 ? '#7fac47' : '#408357');
      for (const i of [-1, 0, 1]) {
        const h = i ? .393 : .508;
        const z = i ? .044 : -.07;
        drum(g, i * .154, h - .129, z, .029, .265, milk, .046);
        ball(g, i * .154, h, z, .193, .13, .193, i ? glow : s.finish(mint, '', 0, 1.1));
        s.halo(g, i * .154, h, z + .06, .41, i ? '#ffcf69' : '#61ffd1');
      }
      break;
    }
    case 'sakura_bonsai_3d': {
      drum(g, 0, .084, 0, .329, .168, s.finish('#426384', '', .24), .25);
      drum(g, 0, .167, 0, .309, .016, '#799957');
      s.ring(g, 0, .16, 0, .33, .014, brass).rotation.x = half;
      drum(g, -.047, .319, 0, .053, .345, wood, .088).rotation.z = .343;
      drum(g, 0, .574, 0, .035, .371, wood, .058).rotation.z = -.66;
      for (let i = 0; i < 5; i++) {
        const limb = s.group(g, -.07 + i * .035, .425 + i * .058, 0, i * 2.4);
        drum(limb, .117, .097, 0, .017, .337, wood, .032).rotation.z = -.91;
        for (let j = 0; j < 7; j++) ball(limb, .23 + .091 * Math.cos(j * 2.4), .21 + .044 * Math.sin(j * 2),
          .101 * Math.sin(j * 2.4), .145, .126, .144, ['#ff9bb8', '#ffc3cf', '#ffe0d8'][j % 3]);
        s.animate(t => { limb.rotation.z = .041 * Math.sin(t * 1.41 + i); });
      }
      break;
    }
    case 'neon_sign_3d': {
      box(g, 0, .053, 0, .816, .106, .286, ink);
      box(g, 0, .414, 0, .777, .654, .041, glass()).castShadow = false;
      const heart = s.geo('neonHeart', () => {
        const points = Array.from({ length: 48 }, (_, i) => {
          const a = i * Math.PI / 24;
          return new T.Vector3(.272 * Math.sin(a) ** 3,
            .017 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)), 0);
        });
        return new T.TubeGeometry(new T.CatmullRomCurve3(points, true), 64, .028, 8, true);
      });
      s.mesh(g, heart, s.finish('#ff388a', '', 0, 2.1), 0, .477, .055);
      s.mesh(g, star(s, 4), glow, .235, .609, .092).scale.setScalar(.083);
      s.halo(g, 0, .439, .113, .974, '#ff469d');
      break;
    }
    case 'mini_toaster_3d': {
      box(g, 0, .069, 0, .712, .138, .451, ink, .06);
      box(g, 0, .283, 0, .804, .44, .522, s.finish('#ffdea6', '', .12), .106);
      box(g, 0, .277, .26, .273, .107, .028, mint);
      ball(g, .293, .246, .263, .106, .106, .047, brass);
      box(g, .414, .349, 0, .128, .063, .114, pink);
      for (const i of sides) {
        box(g, 0, .499, i * .102, .59, .022, .128, ink);
        const slice = s.group(g, 0, .541, i * .102);
        box(slice, 0, 0, 0, .45, .257, .083, '#ca702b');
        box(slice, 0, .102, 0, .509, .143, .096, '#d98936', .045);
        box(slice, 0, .072, .047, .397, .145, .014, '#ffd173');
        s.animate(t => { slice.position.y = .543 + .031 * Math.sin(t * 2.1 + i); });
      }
      break;
    }
    case 'lucky_cat_3d': {
      const ceramic = s.finish(milk, '', .123);
      ball(g, 0, .298, 0, .567, .589, .486, ceramic);
      drum(g, 0, .457, 0, .249, .075, '#c3343a');
      ball(g, 0, .42, .25, .121, .121, .121, brass);
      ball(g, 0, .641, 0, .632, .444, .488, ceramic);
      for (const i of sides) {
        ball(g, i * .14, .074, .127, .212, .147, .224, ceramic);
        drum(g, i * .205, .823, 0, .015, .232, ceramic, .126).rotation.z = -.25 * i;
        ball(g, i * .211, .834, .064, .083, .102, .048, pink);
        ball(g, i * .208, .592, .175, .109, .056, .037, '#f7a794');
        for (const j of sides) ball(g, i * .12 + j * .028, .663, .226, .074, .022, .023, ink).rotation.z = j * .32;
      }
      ball(g, 0, .613, .247, .047, .029, .028, pink);
      ball(g, -.198, .325, .187, .15, .241, .142, ceramic);
      const paw = s.group(g, .252, .287, .17);
      ball(paw, .04, .104, .024, .151, .279, .144, ceramic);
      ball(paw, .06, .242, .035, .161, .148, .15, ceramic);
      ball(paw, .06, .242, .105, .083, .071, .03, pink);
      s.animate(t => { paw.rotation.x = .349 + .323 * Math.sin(t * 2.6); });
      break;
    }
    case 'journal_kit_3d': {
      box(g, 0, .051, 0, .91, .102, .791, wood);
      box(g, 0, .12, .095, .824, .044, .527, mint);
      for (const i of sides) {
        const page = s.group(g, i * .195, .169, .092);
        page.rotation.z = i * .105;
        box(page, 0, 0, 0, .383, .069, .483, milk);
        box(page, -.058, .037, -.105, .155, .009, .141, i < 0 ? pink : mint).rotation.y = .213;
        for (let j = 0; j < 4; j++) box(page, 0, .037, .016 + .042 * j, .241, .004, .008, '#997e78', 0);
      }
      for (const [i, color] of [pink, mint, '#ad8ad7'].entries()) {
        drum(g, i * .226 - .256, .169, -.263, .098, .129, color);
        drum(g, i * .226 - .256, .234, -.263, .058, .008, milk);
      }
      const pen = s.group(g, .19, .235, .1, -.49);
      drum(pen, 0, 0, 0, .026, .493, ink).rotation.x = half;
      drum(pen, 0, 0, .268, .004, .066, brass, .026).rotation.x = half;
      s.drift(g, -.216, .203, .079, '✦', 2, .35);
      break;
    }
    case 'hotpot_table_3d': {
      s.drift(g, 0, .51, 0);
      drum(g, 0, .04, 0, .27, .08, wood);
      drum(g, 0, .19, 0, .123, .25, brass, .17);
      drum(g, 0, .32, 0, .49, .077, wood);
      drum(g, 0, .416, 0, .226, .12, pink, .17);
      drum(g, 0, .482, 0, .205, .018, '#be442a');
      s.ring(g, 0, .49, 0, .22, .014, brass).rotation.x = half;
      for (const i of sides) {
        s.ring(g, 0, .454, .222 * i, .052, .014, brass);
        drum(g, .343 * i, .378, 0, .095, .042, milk, .06);
        for (const j of sides) box(g, .31 * i, .373, .17 * i + j * .015, .232, .012, .013, ink);
      }
      for (let i = 0; i < 10; i++) {
        const piece = s.group(g, 0, .49, 0, i * 2.4);
        ball(piece, 0, 0, i % 2 ? .144 : .079, .08, .063, .075, [milk, '#92bd47', '#ff9961'][i % 3]);
      }
      break;
    }
    case 'coffee_maker_3d': {
      s.drift(g, .214, .6, 0);
      box(g, 0, .038, 0, .92, .075, .52, wood);
      box(g, -.21, .213, 0, .31, .281, .315, wood);
      box(g, -.21, .19, .157, .252, .153, .043, ink);
      ball(g, -.21, .192, .2, .071, .071, .064, brass);
      drum(g, -.21, .412, 0, .179, .12, brass, .118);
      for (let i = 0; i < 9; i++) ball(g, -.21 + Math.cos(i * .7) * .108, .47, Math.sin(i * .7) * .1, .074, .043, .055, '#5e3428');
      drum(g, -.21, .518, 0, .02, .17, brass);
      box(g, -.298, .61, 0, .212, .028, .03, brass);
      drum(g, -.4, .66, 0, .036, .105, ink);
      drum(g, .214, .22, 0, .093, .293, glass(), .167);
      drum(g, .214, .146, 0, .125, .127, '#633925', .149);
      s.ring(g, .343, .25, 0, .077, .017, wood);
      drum(g, .214, .362, 0, .157, .037, wood);
      drum(g, .214, .488, 0, .183, .218, milk, .055);
      drum(g, .214, .599, 0, .149, .01, ink);
      break;
    }
    case 'retro_tv_3d': {
      for (const i of sides) {
        box(g, .283 * i, .07, 0, .123, .14, .31, ink);
        drum(g, .089 * i, .768, 0, .011, .34, brass).rotation.z = -.65 * i;
        ball(g, .19 * i, .91, 0, .038, .038, .038, brass);
      }
      box(g, 0, .368, 0, .86, .55, .413, wood, .104);
      box(g, -.077, .376, .185, .603, .457, .12, ink, .058);
      const screen = new T.MeshStandardMaterial({ color: '#75cee0', emissive: '#75cee0', emissiveIntensity: .5 });
      box(g, -.077, .376, .223, .537, .39, .086, screen, .042);
      s.animate(t => {
        screen.emissive.setHSL(.53 + .059 * Math.sin(.8 * t), .68, .64);
        screen.emissiveIntensity = .52 + .19 * Math.sin(1.8 * t);
      });
      s.mesh(g, star(s, 5), glow, -.077, .376, .269).scale.setScalar(.118);
      for (const i of sides) drum(g, .303, .428 + .082 * i, .226, .058, .088, brass).rotation.x = half;
      for (let i = 0; i < 4; i++) box(g, .302, .186 + i * .024, .21, .115, .011, .01, ink);
      box(g, 0, .06, .318, .508, .12, .213, milk);
      box(g, 0, .127, .313, .26, .025, .048, ink);
      break;
    }
    case 'guitar_3d': {
      for (const i of sides) box(g, .105 * i, .025, 0, .038, .05, .442, ink).rotation.y = .52 * i;
      drum(g, 0, .24, -.107, .026, .463, ink);
      const a = s.group(g, 0, .02, .046);
      a.rotation.z = -.14;
      for (const i of [0, 1]) ball(a, 0, .186 + .187 * i, 0, .414 - i * .096, .339, .175, s.finish('#efaa51', 'wood'));
      drum(a, 0, .331, .088, .071, .012, ink).rotation.x = half;
      s.ring(a, 0, .331, .095, .076, .008, brass);
      box(a, 0, .627, .041, .082, .443, .069, ink);
      box(a, 0, .904, .046, .106, .168, .063, wood);
      box(a, 0, .165, .086, .146, .034, .03, ink);
      for (let j = 0; j < 8; j++) box(a, 0, .473 + .043 * j, .079, .082, .005, .008, brass);
      for (const i of sides) for (let j = 0; j < 3; j++) {
        ball(a, .065 * i, .856 + .049 * j, .052, .039, .027, .025, brass);
        box(a, (.005 + j * .011) * i, .518, .103, .003, .709, .004, milk, 0);
      }
      break;
    }
    case 'whale_tank_3d': {
      box(g, 0, .06, 0, .913, .12, .535, ink);
      box(g, 0, .413, 0, .882, .612, .497, glass());
      box(g, 0, .396, -.214, .85, .547, .037, s.finish('#24447f', '', 0, .46));
      box(g, 0, .67, 0, .88, .028, .47, s.finish('#64e6f9', '', 0, .88));
      for (let i = 0; i < 12; i++) {
        ball(g, (i - 5.5) * .071, .137, Math.sin(i) * .137, .113, .098, .126, i % 2 ? mint : milk);
        ball(g, Math.sin(i * 8) * .38, .23 + i * .032, -.17, .027, .027, .027, glow);
      }
      const whale = s.group(g, -.06, .415, 0);
      ball(whale, 0, 0, 0, .462, .268, .272, '#65bafd');
      ball(whale, -.025, -.069, .01, .383, .157, .263, milk);
      for (const i of sides) {
        ball(whale, .23, .028 + .048 * i, 0, .18, .078, .097, mint).rotation.z = i * .64;
        ball(whale, -.127, 0, .114 * i, .036, .042, .034, ink);
        ball(whale, .046, -.054, .122 * i, .14, .066, .079, '#4084c3').rotation.z = -.48;
      }
      s.animate(t => {
        whale.position.y = .415 + Math.sin(t * 1.4) * .041;
        whale.position.x = -.048 + Math.sin(t * .84) * .089;
        whale.rotation.z = .073 * Math.cos(t * 1.4);
      });
      for (let i = 0; i < 5; i++) {
        const bubble = ball(g, -.28, .2 + i * .08, .14, .033, .033, .033, glow);
        s.animate(t => {
          const p = (t * .32 + i * .2) % 1;
          bubble.position.set(-.28 + .061 * Math.cos(t * 2 + i), .19 + .47 * p, .15);
          bubble.scale.setScalar(.049 * Math.sin(p * Math.PI));
        });
      }
      s.halo(g, 0, .41, .22, .98, '#59cfff');
      break;
    }
    case 'flower_vase_3d': {
      ball(g, 0, .205, 0, .447, .411, .445, glass());
      drum(g, 0, .351, 0, .13, .132, glass());
      s.ring(g, 0, .421, 0, .129, .014, brass).rotation.x = half;
      for (let j = 0; j < 7; j++) {
        const stem = s.group(g, 0, .26, 0, j * 2.4);
        stem.rotation.z = .083 * j;
        drum(stem, 0, .246, 0, .011, .676, '#57825a');
        ball(stem, -.066, .282, 0, .091, .257, .05, '#7faf72').rotation.z = .58;
        for (let k = 0; k < 4; k++) {
          const petal = s.group(stem, 0, .589, 0, k * half);
          ball(petal, .037, 0, 0, .096, .173, .106, [milk, '#ffb599', '#f9d477'][j % 3]).rotation.z = -.24;
        }
      }
      break;
    }
    case 'beanbag_3d': {
      const fabric = s.finish('#ffdfbd', 'cloth');
      ball(g, 0, .201, 0, .94, .414, .84, fabric);
      ball(g, 0, .391, -.203, .764, .607, .432, fabric).rotation.x = -.28;
      for (const i of sides) ball(g, .315 * i, .269, .061, .337, .346, .637, fabric);
      box(g, 0, .508, .026, .372, .31, .16, s.finish(mint, 'cloth'), .078).rotation.x = -.21;
      s.mesh(g, star(s, 5), milk, 0, .508, .124).scale.setScalar(.082);
      break;
    }
    case 'snack_cart_3d': {
      for (const i of sides) for (const j of sides) {
        drum(g, i * .315, .068, j * .18, .067, .048, ink).rotation.x = half;
        drum(g, i * .315, .418, j * .18, .021, .642, brass);
      }
      for (const y of [.162, .579]) {
        box(g, 0, y, 0, .721, .11, .452, mint);
        for (let j = 0; j < 4; j++) {
          const x = (j - 1.5) * .159, c = [pink, '#ffc556', milk, '#8275b8'][j];
          if (y < .3) {
            drum(g, x, y + .17, 0, .069, .23, c);
            drum(g, x, y + .291, 0, .062, .021, brass);
          } else box(g, x, y + .172, 0, .142, .245, .17, c).rotation.z = -.09;
          ball(g, x, y + .177, y < .3 ? .069 : .086, .083, .071, .016, milk);
        }
      }
      break;
    }
    case 'globe_3d': {
      drum(g, 0, .053, 0, .201, .102, wood, .228);
      drum(g, 0, .129, 0, .049, .139, brass);
      const axis = s.group(g, 0, .563, 0);
      axis.rotation.z = -.38;
      s.ring(axis, 0, 0, 0, .373, .022, brass);
      drum(axis, 0, 0, 0, .017, .822, brass);
      ball(axis, 0, 0, 0, .651, .651, .651, '#448e9e');
      for (const i of [-1, 0, 1]) s.ring(axis, 0, i * .164, 0, i ? .282 : .326, .005, brass).rotation.x = half;
      for (const [angle, lat, w, h] of [[0,.37,.31,.18],[.18,-.09,.136,.27],[1,.57,.298,.18],[1.53,-.23,.137,.176],[-1,.42,.176,.24],[-.76,-.34,.127,.26],[3,.33,.29,.187]]) {
        const land = s.group(axis, 0, 0, 0, angle);
        land.rotation.order = 'YXZ';
        land.rotation.x = -lat;
        ball(land, 0, 0, .308, w, h, .061, '#dec480');
      }
      break;
    }
    case 'cat_tree_3d': {
      box(g, 0, .058, 0, .786, .113, .513, wood);
      for (const i of sides) {
        const h = i > 0 ? .74 : .4;
        drum(g, .201 * i, .111 + h / 2, 0, .069, h, wood);
        for (let j = 0; j < h / .035; j++) s.ring(g, .201 * i, .12 + j * .035, 0, .065, .016, '#d9ac78').rotation.x = half;
        drum(g, .201 * i, h + .131, 0, .231, .078, wood);
        ball(g, .201 * i, h + .19, 0, .423, .098, .42, s.finish(milk, 'cloth'));
      }
      drum(g, .031, .68, .076, .009, .291, ink);
      ball(g, .031, .514, .076, .104, .104, .104, pink);
      break;
    }
    case 'vinyl_player_3d': {
      box(g, 0, .112, 0, .94, .216, .69, wood, .058);
      box(g, 0, .216, 0, .87, .026, .64, brass);
      const vinyl = s.group(g, -.079, 0, 0);
      drum(vinyl, 0, .253, 0, .302, .05, ink);
      for (const r of [.18, .22, .265]) s.ring(vinyl, 0, .278, 0, r, .004, '#575067').rotation.x = half;
      drum(vinyl, 0, .282, 0, .106, .012, pink);
      box(vinyl, .064, .29, 0, .026, .006, .092, milk);
      ball(vinyl, -.19, .278, 0, .147, .008, .047, '#847593');
      s.animate(t => { vinyl.rotation.y = -1.15 * t; });
      s.drift(g, -.1, .36, 0, '♪', 2, .71);
      drum(g, -.079, .299, 0, .024, .051, brass);
      drum(g, .34, .278, -.19, .054, .107, brass);
      box(g, .256, .337, -.024, .032, .035, .4, brass).rotation.y = -.45;
      box(g, .159, .32, .156, .077, .06, .086, milk);
      for (const i of sides) ball(g, .21 + i * .081, .11, .353, .075, .075, .048, brass);
      break;
    }
    case 'cat_bed_3d': {
      const fleece = s.finish('#efaf98', 'cloth');
      ball(g, 0, .12, 0, .9, .24, .78, fleece);
      const rim = s.ring(g, 0, .193, 0, .34, .119, fleece);
      rim.rotation.x = half;
      rim.scale.y = .86;
      ball(g, 0, .183, 0, .55, .127, .43, s.finish(milk, 'cloth'));
      for (const i of sides) drum(g, i * .19, .318, -.24, .016, .218, fleece, .11);
      ball(g, .125, .301, .046, .16, .16, .16, mint);
      s.ring(g, .125, .301, .046, .078, .014, milk).rotation.y = .86;
      break;
    }
    case 'star_lamp_3d': {
      drum(g, 0, .061, 0, .227, .122, wood, .25);
      drum(g, 0, .123, 0, .227, .024, brass);
      drum(g, 0, .278, 0, .033, .318, brass);
      s.mesh(g, star(s, 4), s.lampOn ? glow : milk, 0, .522, 0).scale.set(.344, .41, .43);
      s.halo(g, 0, .53, .158, s.lampOn ? 1.45 : .68, '#ffbe55');
      break;
    }
    case 'tea_cake_3d': {
      drum(g, 0, .043, 0, .43, .085, milk, .31);
      s.ring(g, 0, .087, 0, .422, .015, brass).rotation.x = half;
      for (let i = 0; i < 2; i++) {
        const y = .158 + .153 * i, r = .286 - i * .035;
        drum(g, 0, y, 0, r, .138, '#ecae68');
        drum(g, 0, y + .054, 0, r + .006, .064, milk);
        for (let j = 0; j < 12; j++) {
          const a = j * Math.PI / 6;
          ball(g, Math.sin(a) * r, y + .054, Math.cos(a) * r, .081, .09, .077, milk);
        }
      }
      for (let j = 0; j < 3; j++) {
        const b = s.group(g, 0, .396, 0, j * 2.094);
        ball(b, 0, .068, .104, .159, .193, .154, '#da2940');
        ball(b, 0, .16, .099, .131, .035, .083, '#689345');
        for (const i of sides) ball(b, i * .032, .09, .173, .015, .024, .015, milk);
      }
      break;
    }
    case 'camera_mini_3d': {
      box(g, 0, .292, 0, .806, .577, .391, mint, .089);
      box(g, 0, .448, 0, .803, .225, .404, milk, .045);
      box(g, -.238, .46, .203, .155, .105, .04, ink);
      box(g, .258, .466, .202, .184, .092, .052, '#f9c665');
      drum(g, .241, .59, 0, .067, .072, pink);
      for (const [i, c] of [ink, brass, '#384463'].entries()) drum(g, 0, .301, .213 + i * .044, .188 - i * .04, .071, c).rotation.x = half;
      ball(g, -.033, .342, .346, .052, .042, .01, milk);
      box(g, 0, .104, .194, .58, .051, .034, ink);
      box(g, 0, .087, .359, .487, .02, .337, milk);
      box(g, 0, .1, .338, .422, .008, .223, pink);
      break;
    }
    case 'game_console_3d': {
      box(g, 0, .092, 0, .614, .184, .322, ink, .052);
      box(g, 0, .335, 0, .688, .435, .128, ink);
      box(g, 0, .335, .067, .58, .333, .016, s.finish('#666cd8', '', 0, .54));
      for (let j = 0; j < 4; j++) box(g, -.22 + j * .136, .221 + .038 * j, .084, .143, .045, .01, mint);
      s.mesh(g, star(s, 4), glow, .124, .411, .084).scale.setScalar(.064);
      for (const i of sides) {
        box(g, i * .403, .335, 0, .172, .436, .143, i === 1 ? pink : mint, .07);
        drum(g, i * .401, .335 - i * .094, .096, .056, .071, ink).rotation.x = half;
        for (let j = 0; j < 4; j++) ball(g, i * .4 + .044 * Math.sin(j * half), .335 + i * .094 + .044 * Math.cos(j * half), .079, .038, .038, .026, milk);
      }
      break;
    }
    case 'wish_jar_3d': {
      ball(g, 0, .319, 0, .639, .635, .639, glass());
      drum(g, 0, .631, 0, .169, .141, glass());
      drum(g, 0, .72, 0, .172, .118, wood, .136);
      for (const y of [.039, .666]) s.ring(g, 0, y, 0, .177, .021, brass).rotation.x = half;
      for (let i = 0; i < 5; i++) {
        const y = .157 + i * .074;
        const spark = s.mesh(g, star(s, 5), i % 2 ? s.finish(pink, '', 0, .78) : glow, .13 * Math.sin(i * 3.7), y, .11 * Math.cos(i * 2.5));
        spark.scale.setScalar(.087);
        s.animate(t => { spark.position.y = y + .029 * Math.sin(2 * t + i); spark.rotation.z = t * .47 + i; });
      }
      s.halo(g, 0, .324, .163, .957, '#ffbf73');
      break;
    }
    case 'plush_bear_3d': {
      const fur = s.finish('#bd774c', 'cloth');
      ball(g, 0, .307, 0, .474, .551, .392, fur);
      ball(g, 0, .666, 0, .643, .514, .484, fur);
      for (const i of sides) {
        ball(g, i * .239, .85, 0, .226, .238, .156, fur);
        ball(g, i * .239, .85, .071, .129, .143, .043, '#ffbf9f');
        ball(g, i * .117, .699, .227, .057, .067, .041, ink);
        ball(g, i * .251, .34, .063, .176, .308, .177, fur).rotation.z = i * .54;
        ball(g, i * .173, .119, .127, .239, .24, .253, fur);
        ball(g, i * .081, .433, .197, .146, .108, .079, pink).rotation.z = i * .34;
      }
      ball(g, 0, .601, .219, .262, .163, .104, milk);
      ball(g, 0, .635, .27, .079, .055, .037, ink);
      ball(g, 0, .43, .224, .089, .088, .072, brass);
      break;
    }
    case 'aroma_diffuser_3d': {
      drum(g, 0, .088, 0, .333, .176, wood, .264);
      ball(g, 0, .246, 0, .687, .437, .687, milk);
      drum(g, 0, .423, 0, .092, .173, milk, .266);
      drum(g, 0, .512, 0, .051, .014, brass);
      ball(g, 0, .094, .308, .099, .035, .022, glow);
      s.halo(g, 0, .094, .328, .341, '#ffbe55');
      s.drift(g, 0, .55, 0, '', 3, .45);
      break;
    }
    case 'mini_books_3d': {
      for (const [i, c] of [mint, pink, '#655681'].entries()) {
        const book = s.group(g, 0, .078 + i * .15, 0, (i - 1) * .177);
        box(book, 0, 0, 0, .679, .123, .471, milk);
        for (const sign of sides) {
          box(book, 0, sign * .062, 0, .725, .026, .515, c);
          box(book, sign * .258, 0, .25, .029, .146, .023, brass);
        }
        box(book, 0, 0, .229, .727, .151, .052, c);
        box(book, 0, 0, .262, .243, .062, .01, brass);
      }
      const pen = s.group(g, -.18, .455, 0);
      pen.rotation.z = -.77;
      drum(pen, 0, .268, 0, .016, .57, brass);
      ball(pen, 0, .467, 0, .185, .521, .066, milk);
      box(pen, 0, .42, .036, .015, .462, .015, brass);
      break;
    }
  }
}
