import * as T from 'three';
import { Studio, type Finish } from './kit';
import type { Room3dBlueprintItem } from '../../../../room/types.ts';
import { radians } from '../../../../room/diorama.ts';

const ivory = '#fff1d6', ink = '#553443', rose = '#d57c69';
const half = Math.PI / 2;
type Part = T.Group;

export const shelfHeights = [.36, .84, 1.32];

export function furniture(s: Studio, wood: string, accent: string, contrast: string) {
  const plank = s.finish(wood, 'wood'), gold = s.finish('#dc9c54', '', .48);
  const cloth = (color: string) => s.finish(color, 'cloth');
  const box = s.box.bind(s), oval = s.oval.bind(s), drum = s.drum.bind(s);
  const sides = [-1, 1];

  function legs(g: Part, w: number, d: number, h: number) {
    for (const i of sides) for (const j of sides) {
      drum(g, i * w, h / 2, j * d, .061, h, plank, .042);
      drum(g, i * w, .04, j * d, .046, .07, gold);
    }
  }

  function pillow(g: Part, x: number, y: number, z: number, color: string, angle: number) {
    const p = s.group(g, x, y, z);
    p.userData.cushion = true;
    p.rotation.x = -.26;
    p.rotation.z = angle;
    box(p, 0, 0, 0, .46, .46, .21, cloth(color), .104);
    box(p, 0, 0, 0, .477, .477, .046, cloth(ivory), .021).userData.trimming = true;
    oval(p, 0, 0, .105, .067, .067, .024, gold);
  }

  function clock(g: Part, x: number, y: number, z: number) {
    const a = s.group(g, x, y + .17, z, .3);
    drum(a, 0, 0, 0, .15, .1, rose).rotation.x = half;
    drum(a, 0, 0, .054, .133, .012, ivory).rotation.x = half;
    for (const i of sides) {
      oval(a, i * .11, .127, 0, .131, .07, .11, gold).rotation.z = -i * .7;
      oval(a, i * .08, -.129, 0, .05, .1, .05, gold);
      box(a, i * .028, .03, .065, .014, i > 0 ? .105 : .076, .011, ink).rotation.z = -i * .72;
    }
  }

  function mug(g: Part, x: number, y: number, z: number, color: string) {
    drum(g, x, y + .018, z, .16, .035, ivory, .125);
    drum(g, x, y + .12, z, .102, .17, color, .072);
    drum(g, x, y + .206, z, .089, .004, '#683c28');
    s.ring(g, x + .106, y + .126, z, .05, .015, color);
  }

  function bed(g: Part) {
    g.userData.furnitureKey = 'bed';
    legs(g, .86, 1.18, .29);
    box(g, 0, .32, 0, 2.04, .23, 2.82, plank, .095);
    box(g, 0, .86, -1.35, 2.08, 1.24, .15, plank, .074);
    for (let i = -2; i <= 2; i++)
      box(g, i * .386, 1, -1.24, .389, .86, .19, cloth(contrast), .095);
    box(g, 0, .55, 0, 1.99, .36, 2.64, cloth(ivory), .16);
    box(g, 0, .56, 0, 2.006, .038, 2.66, ivory);
    box(g, 0, .72, .38, 2.06, .36, 2.04, cloth(accent), .17);
    box(g, 0, .888, -.45, 2.053, .18, .46, cloth(ivory), .088).userData.fold = true;
    for (const i of sides) {
      const a = s.group(g, i * .475, .889, -.88, i * .09);
      a.rotation.x = .28;
      box(a, 0, 0, 0, .89, .29, .6, cloth(ivory), .14);
      oval(a, 0, .087, 0, .84, .194, .55, cloth(ivory));
      for (let j = 0; j < 4; j++)
        oval(g, i * .97, .687, -.23 + j * .38, .17, .325, .29, cloth(accent)).rotation.x = -.3;
    }
    const throwBlanket = s.group(g, 0, .925, .909, -.046);
    box(throwBlanket, 0, 0, 0, 2.12, .086, .598, cloth(contrast), .043);
    for (let i = -15; i <= 15; i++) {
      drum(throwBlanket, i * .065, .032, 0, .033, .58, cloth(contrast)).rotation.x = half;
      drum(throwBlanket, i * .065, -.006, .339, .013, .106, ivory).rotation.x = half + .29;
    }
    const night = s.group(g, 1.44, 0, -1);
    box(night, 0, .39, 0, .68, .72, .65, plank, .064);
    box(night, 0, .485, .318, .565, .325, .079, ivory);
    oval(night, 0, .49, .375, .098, .096, .09, gold);
    clock(night, .114, .75, 0);
    const vanity = s.group(g, -1.43, 0, .03);
    box(vanity, 0, .347, 0, .66, .694, .66, plank, .058);
    for (const i of sides) {
      box(vanity, 0, .36 + i * .15, .328, .583, .259, .064, ivory);
      oval(vanity, 0, .36 + i * .15, .374, .075, .075, .062, gold);
    }
    drum(vanity, 0, 1.042, -.211, .024, .69, gold);
    oval(vanity, 0, 1.43, -.211, .593, .944, .092, gold);
    oval(vanity, 0, 1.43, -.184, .536, .879, .078, s.finish('#bad8e3', '', .22));
    for (const i of sides) {
      box(vanity, i * .043, 1.48, -.141, .035, .457, .008, ivory).rotation.z = -.54;
      drum(vanity, i * .16, .805, .132, .091, .228, i < 0 ? rose : contrast, .069);
      drum(vanity, i * .16, .949, .132, .049, .069, gold);
    }
    drum(vanity, 0, .738, .04, .102, .085, ivory);
    drum(vanity, 0, .796, .04, .103, .036, gold);
    drum(night, -.184, .85, .129, .088, .2, ivory);
    oval(night, -.184, 1.005, .129, .055, .119, .055, s.finish('#ffc55c', '', 0, 2)).userData.svgMotion = 'flame';
    s.halo(night, -.184, 1.019, .129, .47, '#ffae54');
  }

  function lamp(g: Part, small = false) {
    g.userData.furnitureKey = 'lamp';
    const h = small ? .55 : 1.8, radius = small ? .194 : .36;
    drum(g, 0, .043, 0, radius * .75, .076, gold, radius * .82);
    drum(g, 0, h / 2, 0, small ? .021 : .034, h, gold);
    oval(g, 0, h - radius * .7, 0, radius * .44, radius * .56, radius * .44, gold);
    const shade = s.geo('pleats', () => {
      const geo = new T.CylinderGeometry(.65, 1, 1.24, 72, 1, true);
      const pos = geo.attributes.position;
      for (let i = 1; i < pos.count; i += 2) {
        const f = i < 73 ? .91 : 1.08;
        pos.setXYZ(i, pos.getX(i) * f, pos.getY(i), pos.getZ(i) * f);
      }
      geo.computeVertexNormals();
      return geo;
    });
    const shell = s.mesh(g, shade, s.finish(s.lampOn ? '#ffce79' : ivory, 'cloth', 0, s.lampOn ? 1.48 : 0), 0, h, 0);
    shell.scale.setScalar(radius);
    for (const i of sides) s.ring(g, 0, h + radius * i * .62, 0, radius * (i > 0 ? .63 : 1.025), .013, gold).rotation.x = half;
    if (!s.lampOn) return;
    oval(g, 0, h, 0, radius, radius * 1.36, radius, s.finish('#ffdd83', '', 0, 3));
    s.halo(g, 0, h, radius, radius * 6, '#ffbc56');
    if (s.lamps++ < 4) {
      const light = new T.PointLight('#ffb65d', small ? 1.7 : 5.5, small ? 2.85 : 5, 2);
      light.position.set(0, h - radius * .78, .06);
      g.add(light);
    }
  }

  function chair(g: Part) {
    legs(g, .24, .23, .44);
    box(g, 0, .45, 0, .65, .13, .59, plank, .062);
    box(g, 0, .54, 0, .606, .12, .57, cloth(accent), .059);
    for (const i of sides) {
      drum(g, .283 * i, .73, -.252, .028, .54, plank);
      drum(g, .283 * i, .619, .203, .025, .28, plank);
      box(g, .283 * i, .76, 0, .079, .07, .54, plank);
    }
    box(g, 0, .97, -.268, .684, .36, .13, cloth(accent), .064).rotation.x = -.15;
    return g;
  }

  function desk(g: Part, clear = false) {
    g.userData.furnitureKey = 'desk';
    legs(g, .97, .378, .8);
    box(g, 0, .85, 0, 2.26, .136, .99, plank, .061);
    box(g, -.766, .445, 0, .611, .706, .836, plank);
    for (let i = 0; i < 3; i++) {
      box(g, -.766, .224 + i * .221, .437, .549, .198, .08, ivory);
      box(g, -.766, .224 + i * .221, .489, .204, .033, .043, gold);
    }
    chair(s.group(g, .174, 0, .916, Math.PI + .2));
    lamp(s.group(g, -.827, .918, -.157), true);
    if (clear) return s.group(g, 0, .918, 0);
    mug(g, .773, .918, .162, contrast);
    const book = s.group(g, .154, .936, .132, -.207);
    box(book, 0, 0, 0, .756, .041, .489, rose);
    for (const i of sides) {
      const page = s.group(book, i * .181, .039, 0);
      page.rotation.z = -.074 * i;
      box(page, 0, 0, 0, .347, .043, .457, ivory);
      for (let j = 0; j < 6; j++) box(page, 0, .023, -.15 + j * .05, .247, .004, .008, '#bd9176', 0);
    }
    drum(g, .708, 1.034, -.231, .1, .23, accent);
    for (let i = -1; i <= 1; i++)
      drum(g, .701 + i * .048, 1.219, -.231, .018, .381, [ink, rose, gold][i + 1]).rotation.z = -i * .22;
  }

  function table(g: Part, clear = false) {
    legs(g, .37, .2, .363);
    box(g, 0, .411, 0, 1.14, .13, .696, plank, .064);
    box(g, 0, .483, 0, .8, .024, .468, cloth(ivory));
    if (clear) return s.group(g, 0, .496, 0);
    mug(g, .183, .496, 0, accent);
    oval(g, -.166, .638, 0, .328, .3, .304, contrast);
    oval(g, -.166, .781, 0, .171, .05, .171, gold);
    drum(g, -.348, .687, 0, .046, .221, contrast, .079).rotation.z = .977;
    s.ring(g, -.02, .664, 0, .086, .02, contrast);
  }

  function sofa(g: Part, lounge = false, cinema = false) {
    g.userData.furnitureKey = 'sofa';
    const seats = lounge ? 3 : 2;
    const span = seats * .804;
    legs(g, span / 2 + .026, .341, .239);
    box(g, 0, .329, 0, span + .382, .333, .942, cloth(contrast), .132);
    box(g, 0, .731, -.373, span + .392, .926, .283, cloth(contrast), .14);
    for (let j = 0; j < seats; j++) {
      const x = (j - (seats - 1) / 2) * .804;
      const chaise = lounge && j === seats - 1;
      if (chaise) {
        box(g, x, .329, .87, .796, .333, .96, cloth(contrast), .115);
        for (const i of sides) drum(g, x + i * .29, .12, 1.21, .054, .24, plank);
      }
      box(g, x, .571, chaise ? .53 : .1, .796, .284, chaise ? 1.63 : .769, cloth(accent), .13);
      box(g, x, .931, -.207, .797, .691, .32, cloth(accent), .157).rotation.x = -.147;
    }
    for (const i of sides) {
      box(g, i * (span / 2 + .099), .656, 0, .27, .632, 1, cloth(contrast), .13);
      pillow(g, (span / 2 - .218) * i, .9, .053, i === 1 ? ivory : rose, i * -.19);
    }
    const tx = lounge ? -.41 : 0, tz = lounge ? 1.63 : 1.266;
    const tea = s.group(g, tx, 0, tz, -.054);
    if (cinema) {
      legs(tea, .49, .227, .386);
      box(tea, 0, .415, 0, 1.343, .125, .764, plank, .062);
      drum(tea, -.132, .512, .04, .278, .064, ivory, .21);
      for (let i = 0; i < 9; i++) {
        const snack = s.group(tea, -.132, .558, .04, i * 2.4);
        oval(snack, 0, 0, i % 2 ? .083 : .181, .112, .071, .122, [rose, '#ebad53', '#93bb68'][i % 3]);
      }
      mug(tea, .355, .48, -.095, contrast);
    } else table(tea);
    if (lounge && !cinema) {
      for (let i = 0; i < 2; i++)
        box(tea, .375, .524 + .056 * i, -.16, .31, .053, .21, i ? contrast : rose, .009).rotation.y = i * .19;
    }
    s.shadow(g, tx, tz, 1.7, 1.08, .066);
  }

  function kitchen(g: Part, cooking = false) {
    g.userData.furnitureKey = 'kitchen';
    const sage = s.finish('#78a99c', 'wood'), ceramic = '#fff3d9';
    box(g, 0, .436, 0, 2.573, .872, .971, plank, .045);
    box(g, 0, .919, 0, 2.666, .122, 1.045, ceramic, .044);
    for (let j = 0; j < 4; j++) {
      const x = (j - 1.5) * .636;
      box(g, x, .473, .488, .618, .739, .072, sage);
      box(g, x, .718, .541, .21, .032, .04, gold);
      box(g, x, 2.504, -.329, .633, .767, .51, plank);
      box(g, x, 2.505, -.069, .608, .731, .061, j % 3 ? ceramic : sage);
      oval(g, x, 2.24, -.021, .066, .066, .062, gold);
    }
    box(g, 0, 2.11, -.21, 2.493, .024, .173, s.finish('#ffd189', '', 0, 1.4));
    box(g, -.56, 1.004, .051, 1.196, .048, .714, '#293445');
    for (const x of [-.8, -.279]) s.ring(g, x, 1.033, .051, .218, .013, s.finish('#ff895f', '', 0, .76)).rotation.x = half;
    if (!cooking) stockpot(g);
    box(g, .789, 1.241, .021, .827, .517, .639, ceramic, .054);
    box(g, .711, 1.241, .341, .598, .394, .038, '#293445');
    box(g, .679, 1.238, .365, .427, .28, .018, '#495362');
    box(g, .956, 1.235, .389, .042, .297, .059, gold);
    for (const i of sides) drum(g, 1.097, 1.249 + i * .093, .359, .048, .055, gold).rotation.x = half;
    for (let j = 0; j < 3; j++) {
      const x = .527 + .242 * j;
      drum(g, x, 1.644, .034, .096, .283, [rose, ivory, '#deb462'][j]);
      drum(g, x, 1.8, .034, .101, .041, plank);
      box(g, x, 1.65, .129, .094, .086, .009, ivory);
    }
    drum(g, -.487, 1.931, -.291, .021, 1.421, gold).rotation.z = half;
    for (let j = 0; j < 4; j++) {
      const x = -.923 + .289 * j;
      s.ring(g, x, 1.903, -.292, .046, .011, gold).rotation.y = half;
      drum(g, x, 1.742, -.284, .022, .267, plank);
      if (j % 2) oval(g, x, 1.56, -.279, .142, .188, .073, gold);
      else box(g, x, 1.56, -.279, .136, .172, .036, sage);
    }
  }

  function stockpot(g: Part) {
    drum(g, -.8, 1.197, .051, .249, .33, rose, .203);
    drum(g, -.8, 1.375, .051, .265, .054, ivory);
    oval(g, -.8, 1.402, .051, .496, .115, .496, rose);
    drum(g, -.8, 1.486, .051, .063, .067, gold);
    for (const i of sides) box(g, -.8 + i * .284, 1.27, .051, .145, .053, .094, ink);
  }

  function dining(g: Part, clear = false) {
    g.userData.furnitureKey = 'dining';
    legs(g, .706, .429, .822);
    box(g, 0, .846, 0, 1.785, .129, 1.173, plank, .064);
    box(g, 0, .923, 0, .475, .021, 1.178, cloth(contrast));
    for (const i of sides) {
      box(g, 0, .761, i * .59, .476, .344, .023, cloth(contrast));
      box(g, 0, .638, i * .605, .475, .019, .011, ivory);
      chair(s.group(g, i * 1.146, 0, 0, -i * half));
      if (clear) continue;
      drum(g, i * .54, .935, .063, .254, .049, ivory, .174);
      s.ring(g, i * .54, .961, .063, .214, .009, gold).rotation.x = half;
      for (const j of sides) box(g, i * .549, .927, .391 + j * .026, .42, .025, .016, ink);
      mug(g, i * .513, .913, -.361, i < 0 ? accent : contrast);
    }
    if (clear) {
      s.shadow(g, 0, 0, 3.62, 1.8);
      return s.group(g, 0, .934, 0);
    }
    oval(g, 0, 1.056, -.183, .244, .266, .244, ivory);
    for (let i = -2; i <= 2; i++) {
      const sprig = s.group(g, 0, 1.142, -.183, i * 1.25);
      sprig.rotation.z = i ? .57 : 0;
      drum(sprig, 0, .137, 0, .011, .291, '#698d52');
      oval(sprig, 0, .284, 0, .13, .164, .132, i % 2 ? '#ffa761' : rose);
    }
    s.shadow(g, 0, 0, 3.62, 1.8);
  }

  function media(g: Part) {
    g.userData.furnitureKey = 'media';
    legs(g, 1.267, .232, .18);
    box(g, 0, .174, 0, 2.946, .093, .71, plank);
    box(g, 0, .622, 0, 3.019, .119, .742, plank);
    box(g, 0, .419, -.304, 2.91, .413, .056, ink);
    for (const i of sides) {
      box(g, i * .993, .389, 0, .957, .374, .656, plank);
      for (let j = 0; j < 10; j++) box(g, i * (.579 + j * .091), .39, .339, .044, .298, .024, '#9f6044');
      box(g, i * .844, .778, -.105, .103, .215, .274, ink).rotation.z = -.368 * i;
      const pad = s.group(g, i * 1.192, .749, .156, -i * .23);
      box(pad, 0, 0, 0, .359, .105, .155, ivory, .05);
      for (const j of sides) {
        oval(pad, j * .127, -.006, .04, .119, .103, .217, ivory);
        drum(pad, j * .099, .062, -.011, .036, .045, j === 1 ? rose : ink);
      }
    }
    box(g, 0, .303, .041, .743, .15, .497, '#303044');
    box(g, 0, .408, .041, .758, .071, .503, ivory);
    box(g, -.122, .328, .293, .372, .014, .011, '#101321');
    oval(g, .288, .304, .296, .042, .042, .02, s.finish('#6affec', '', 0, 2));
    box(g, 0, 1.538, -.123, 2.416, 1.396, .121, '#212234', .059);
    const screen = new T.MeshBasicMaterial({ map: s.map('art', '#9469be', '#ffc978'), toneMapped: false });
    box(g, 0, 1.548, -.059, 2.308, 1.263, .019, screen, .008);
    s.halo(g, .023, 1.521, -.034, 2.41, '#ffbd95');
  }

  function magazines(g: Part) {
    g.userData.furnitureKey = 'tea';
    for (const i of sides) box(g, i * .34, .434, 0, .052, .869, .337, plank);
    for (const y of [.055, .452, .847]) {
      box(g, 0, y, 0, .699, .046, .339, plank);
      if (y > .8) continue;
      for (let j = 0; j < 4; j++) box(g, (j - 1.5) * .149, y + .185, .036, .125, .303, .2,
        s.finish([rose, accent, ivory, contrast][j], 'spine')).rotation.x = -.135;
      box(g, 0, y + .131, .169, .707, .036, .028, gold);
    }
  }

  function plant(g: Part) {
    g.userData.furnitureKey = 'plant';
    drum(g, 0, .259, 0, .33, .516, '#c67652', .239);
    drum(g, 0, .489, 0, .356, .106, '#e69364');
    drum(g, 0, .546, 0, .316, .016, '#553b32');
    const leaf = s.geo('leaf', () => {
      const geo = new T.PlaneGeometry(1, 1, 6, 18);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const t = pos.getY(i) + .5, x = pos.getX(i);
        pos.setXYZ(i, x * .309 * Math.sin(Math.PI * t), t - .61 * t * t + x * x * .097, t * t * .55);
      }
      geo.computeVertexNormals();
      return geo;
    });
    for (let i = 0; i < 14; i++) {
      const a = s.group(g, 0, .54, 0, i * 2.4);
      const m = s.finish(['#477563', '#8dba71', '#558d79', '#95ad5b'][i % 4]);
      m.side = T.DoubleSide;
      const l = s.mesh(a, leaf, m, 0, 0, 0);
      l.rotation.x = -.061 * i;
      l.scale.setScalar(.84 + i * .044);
    }
  }

  function shelf(g: Part, reading = false) {
    g.userData.furnitureKey = 'bookshelf';
    if (reading) {
      const wing = s.group(g, -1.34, 0, 0);
      for (const y of [.073, .577, 1.081]) box(wing, 0, y, 0, 1.04, .086, .53, plank);
      box(wing, -.48, .57, 0, .09, 1.1, .497, plank);
      for (let j = 0; j < 6; j++)
        box(wing, -.33 + j * .123, .31, .022, .112, .39, .34, [accent, ivory, rose][j % 3]);
      for (let j = 0; j < 3; j++)
        box(wing, -.07, .68 + j * .105, .04, .59, .095, .37, j === 1 ? ivory : contrast).rotation.y = .09 * j;
      mug(wing, -.12, 1.125, 0, ivory);
    }
    box(g, 0, 1.051, -.203, 1.598, 2.096, .067, '#926044');
    for (const i of sides) box(g, i * .772, 1.057, 0, .09, 2.114, .497, plank);
    for (let j = 0; j < 5; j++) {
      const h = .073 + j * .504;
      box(g, 0, h, 0, 1.666, .086, .53, plank);
      if (j === 4) break;
      for (let i = 0; i < (j === 0 ? 5 : 12); i++) {
        const height = .26 + ((i + 2 * j) % 5) * .037;
        const color = [accent, rose, ivory, '#699289', '#dcaa5a', contrast, '#67637d'][(i * 3 + j) % 7];
        box(g, -.65 + i * .112, h + .045 + height / 2, .044, .102, height, .327, s.finish(color, 'spine'), .009)
          .rotation.z = i === 11 ? -.31 : 0;
      }
    }
    box(g, .322, .282, .033, .721, .335, .429, cloth('#d6a164'), .041);
    for (let i = 0; i < 5; i++) box(g, .322, .171 + i * .061, .249, .71, .019, .011, ivory);
    box(g, .322, .314, .264, .166, .068, .023, ink);
    clock(g, -.424, 2.136, .021);
    const pot = s.group(g, .437, 2.136, 0);
    pot.scale.setScalar(.452);
    plant(pot);
  }

  function cabinet(g: Part) {
    g.userData.cabinet = true;
    const glass = new T.MeshStandardMaterial({
      color: '#beeaff', roughness: .13, transparent: true, opacity: .115, depthWrite: false,
    });
    const warm = s.finish('#ffd486', '', 0, 1.6);
    box(g, 0, .944, -.239, 1.08, 1.672, .052, s.finish('#e8b281', 'wood', 0, .29));
    box(g, 0, .162, 0, 1.116, .304, .524, plank);
    box(g, 0, .17, .261, .986, .198, .055, ivory);
    box(g, 0, .17, .306, .211, .043, .053, gold);
    for (const i of sides) {
      box(g, .528 * i, 1.046, 0, .069, 1.452, .506, plank);
      box(g, .25 * i, 1.046, .246, .485, 1.386, .02, glass).renderOrder = 3;
      box(g, .022 * i, 1.04, .27, .014, 1.397, .02, gold);
      oval(g, .063 * i, 1.04, .297, .054, .081, .061, gold);
    }
    for (const y of shelfHeights) {
      box(g, 0, y - .031, 0, 1.064, .062, .493, plank);
      box(g, 0, y + .402, .122, .949, .031, .064, warm);
      s.halo(g, 0, y + .368, .171, .73, '#ffce73');
    }
    box(g, 0, 1.789, 0, 1.166, .093, .567, plank, .045);
    box(g, 0, 1.749, .271, 1.101, .026, .019, gold);
    if (!s.cabinet) {
      s.cabinet = g;
      const light = new T.PointLight('#ffbf71', .53, 1.55);
      light.position.set(0, 1.17, .48);
      g.add(light);
    }
  }

  function lights(g: Part, winter = false) {
    const bulb = s.finish(winter ? '#fff0ce' : '#ffcb73', '', 0, 2);
    for (let i = 0; i < 16; i++) {
      const x = (i - 7.5) * .36, y = .288 - Math.sin(i * Math.PI / 5) ** 2 * .205;
      if (i < 15) {
        const ny = .288 - Math.sin((i + 1) * Math.PI / 5) ** 2 * .205;
        box(g, x + .18, (y + ny) / 2, 0, Math.hypot(.36, ny - y), .018, .018, ink, 0).rotation.z = Math.atan2(ny - y, .36);
      }
      oval(g, x, y, 0, .097, .138, .097, bulb);
      s.halo(g, x, y, .04, .44, '#ffbd59');
    }
  }

  function item(g: Part, spec: Room3dBlueprintItem, art: Finish, clear = false) {
    g.userData.blueprint = spec.kind;
    g.userData.itemId = spec.id;
    let surface: Part | undefined;
    const color = spec.color ?? accent;
    switch (spec.kind) {
      case 'cabinet': cabinet(g); break;
      case 'plant': plant(g); break;
      case 'chair': chair(g); break;
      case 'desk': surface = desk(g, clear); break;
      case 'sofa': sofa(g); break;
      case 'bed': bed(g); break;
      case 'bookshelf': shelf(g); break;
      case 'table': surface = table(g, clear); break;
      case 'lamp': lamp(g); break;
      case 'lights': lights(g); break;
      case 'rug': box(g, 0, .026, 0, 2, .052, 1.5, cloth(color)); break;
      case 'pillow': pillow(g, 0, .25, 0, color, .09); break;
      case 'framed_art': frame(g, art); break;
      case 'arch':
        for (const i of sides) box(g, i * .5, .514, 0, .166, 1.03, .181, color);
        s.mesh(g, s.geo('arch', () => new T.TorusGeometry(.5, .09, 14, 32, Math.PI)), color, 0, 1.02, 0);
        break;
      case 'sphere': oval(g, 0, .5, 0, 1, 1, 1, color); break;
      case 'box': box(g, 0, .5, 0, 1, 1, 1, color, .093); break;
      case 'cylinder': drum(g, 0, .5, 0, .5, 1, color); break;
    }
    if (spec.size) {
      const bounds = new T.Box3().setFromObject(g);
      const dims = bounds.getSize(new T.Vector3());
      const center = bounds.getCenter(new T.Vector3());
      for (const child of g.children) child.position.sub(new T.Vector3(center.x, bounds.min.y, center.z));
      g.scale.set(...spec.size).divide(dims);
    }
    g.position.set(...spec.pos);
    g.rotation.y = (spec.rotY ?? 0) * radians;
    if (spec.emissive || spec.roughness !== undefined || spec.metalness !== undefined) {
      const variants = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>();
      g.traverse(obj => {
        if (!(obj instanceof T.Mesh) || !(obj.material instanceof T.MeshStandardMaterial)) return;
        const m = obj.material;
        if (!variants.has(m)) {
          const variant = m.clone();
          variant.roughness = spec.roughness ?? m.roughness;
          variant.metalness = spec.metalness ?? m.metalness;
          if (spec.emissive) {
            variant.emissive.set(spec.emissive);
            variant.emissiveIntensity = spec.emissiveIntensity ?? 1;
          }
          variants.set(m, variant);
        }
        obj.material = variants.get(m);
      });
    }
    return surface;
  }

  function frame(g: Part, art: Finish) {
    g.userData.furnitureKey = 'frame';
    box(g, 0, .618, 0, 1.536, 1.236, .119, plank, .05);
    box(g, 0, .618, .06, 1.392, 1.092, .021, ivory);
    s.mesh(g, s.geo('art', () => new T.PlaneGeometry(1.179, .89)), art, 0, .618, .073);
  }
  function afternoonTea(g: Part, clear: boolean) {
    g.userData.furnitureKey = 'dining';
    drum(g, 0, .12, 0, .136, .149, gold, .44);
    drum(g, 0, .48, 0, .083, .68, gold);
    for (const y of [.25, .69]) oval(g, 0, y, 0, .31, .193, .31, gold);
    drum(g, 0, .84, 0, .965, .137, plank);
    drum(g, 0, .917, 0, .862, .025, cloth(ivory));
    for (let j = 0; j < 40; j++) {
      const a = s.group(g, 0, .917, 0, j * Math.PI / 20);
      s.ring(a, 0, 0, .878, .078, .017, ivory).rotation.x = half;
      oval(a, 0, .012, .814, .089, .029, .117, contrast);
    }
    for (const i of sides) {
      const c = s.group(g, i * 1.296, 0, -.23, -i * 1.17);
      legs(c, .231, .221, .43);
      drum(c, 0, .449, 0, .39, .095, plank);
      oval(c, 0, .534, 0, .742, .169, .74, cloth(accent));
      for (const j of sides) drum(c, j * .277, .749, -.233, .032, .605, gold);
      for (const r of [.33, .28]) s.ring(c, 0, .959, -.291, r, .026, plank);
      for (let j = -3; j <= 3; j++) {
        const x = j * .074;
        drum(c, x, .963, -.29, .013, 2 * Math.sqrt(.0784 - x * x), gold);
      }
      s.shadow(c, 0, 0, 1.19, 1.19, .06);
    }
    s.shadow(g, 0, 0, 2.51, 2.51, .06);
    const surface = s.group(g, 0, .932, 0);
    if (clear) return surface;
    const pot = s.group(surface, -.38, 0, -.16);
    oval(pot, 0, .188, 0, .447, .372, .44, ivory);
    drum(pot, 0, .362, 0, .117, .069, contrast, .156);
    oval(pot, 0, .422, 0, .076, .076, .076, gold);
    s.ring(pot, -.206, .204, 0, .122, .026, gold);
    drum(pot, .219, .236, 0, .036, .273, ivory, .094).rotation.z = -.84;
    for (const i of sides) mug(surface, i * .345, 0, .42, contrast);
    drum(surface, .354, .274, -.144, .018, .548, gold);
    for (let k = 0; k < 2; k++) {
      const y = .079 + .247 * k, r = .265 - .065 * k;
      drum(surface, .354, y, -.144, r, .04, ivory, r * .77);
      s.ring(surface, .354, y + .018, -.144, r, .008, gold).rotation.x = half;
      for (let j = 0; j < 5; j++) {
        const a = s.group(surface, .354, y, -.144, j * 1.257);
        const icing = [rose, '#a7ba72', '#efb060'][j % 3];
        for (const h of [.054, .103]) oval(a, r * .62, h, 0, .136, .076, .14, icing);
        drum(a, r * .62, .078, 0, .067, .019, ivory);
      }
    }
    s.ring(surface, .354, .556, -.144, .059, .015, gold);
    return surface;
  }
  return { kitchen, stockpot, dining, afternoonTea, pillow, media, magazines, cabinet, bed, desk, sofa, lamp, shelf, plant, lights, frame, item, chair, table };
}
