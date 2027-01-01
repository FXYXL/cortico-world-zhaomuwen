import * as T from 'three';
import { exteriorFrame, exteriorTheme } from '../../../../room/diorama';
import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import type { Finish, Studio } from './kit';
import { basic, glow, particles, sample } from './sky';

const snow = '#f5fbff', milk = '#fff1d6', cedar = '#995d48', gold = '#ffd680';
const half = Math.PI / 2;

// 两翼共用沿墙坐标，局部负轴朝外。先留足窗洞净距，再缩放景物，窄蓝图也不挤占室内。
export function exterior(s: Studio, props: RoomSceneSvgProps, size: { width: number; depth: number; height: number }, vector: boolean) {
  const { phase, weatherKind, theme, compact } = props;
  const world = exteriorTheme(theme, props.isoConfig?.windowScenic);
  const evening = phase === 'dusk' || phase === 'night';
  const wet = weatherKind === 'rain', frost = weatherKind === 'snow', winter = world === 'aurora_snow';
  const sea = world === 'sunset_sea' || world === 'sea';
  const sky = world === 'cloud_sea' || world === 'starlight';
  const city = world === 'neon_city';
  const { w, d, unit, baseY, backZ, postX, postOut } = exteriorFrame(size);
  const root = s.group(s.scene);
  root.name = '屋外微缩世界';
  const base = s.group(root);
  const articulated: T.Group[] = [];
  const box = s.box.bind(s), oval = s.oval.bind(s), drum = s.drum.bind(s);
  const warm = s.finish(gold, '', 0, evening ? 1.85 : .58);
  const metal = city ? '#566886' : '#49545c';
  const leaf = wet ? '#699f8c' : '#98c67b';
  const color = (a: string, b: string, mix: number) => '#' + new T.Color(a).lerp(new T.Color(b), mix).getHexString();
  const solid = (g: T.Group, x: number, y: number, z: number, r: number, h: number, m: Finish) => {
    const o = s.mesh(g, s.geo('岩晶', () => new T.DodecahedronGeometry(1)), m, x, y, z);
    o.scale.set(r, h, r);
    return o;
  };
  function veil(g: T.Group, x: number, y: number, z: number, width: number, height: number, tint: string, opacity: number) {
    const mist = s.mesh(g, s.geo('plane', () => new T.PlaneGeometry()), glow(s, tint, opacity), x, y, z);
    mist.scale.set(width, height, 1);
    mist.userData.svgMotion = 'pulse';
    s.animate(t => { mist.material.opacity = opacity * (.83 + .17 * Math.cos(t * 1.6 + x)); });
    return mist;
  }
  function float(g: T.Group, amplitude: number, speed: number) {
    const { x, y } = g.position;
    g.userData.svgMotion = 'float';
    s.animate(t => { g.position.y = y + amplitude * Math.sin(t * speed + x); });
  }
  function powder(g: T.Group, x: number, y: number, z: number, width: number, depth: number) {
    if (frost || winter) oval(g, x, y, z, width, .14, depth, snow);
  }
  function lamp(g: T.Group, h: number) {
    drum(g, 0, h / 2, 0, .044, h, metal, .073);
    drum(g, 0, .09, 0, .11, .18, metal, .15);
    drum(g, 0, h, 0, .15, .09, metal);
    drum(g, 0, h + .19, 0, .157, .33, warm, .115);
    for (const i of [-1, 1]) box(g, i * .112, h + .19, .066, .022, .35, .022, metal);
    drum(g, 0, h + .44, 0, .04, .18, metal, .24);
    oval(g, 0, h + .54, 0, .1, .13, .1, gold);
    veil(g, 0, h + .2, .18, 1.04, 1.04, '#ffb354', evening ? .82 : .41);
  }
  function cloud(g: T.Group, violet: boolean) {
    articulated.push(g);
    const tones = violet ? ['#9585cd', '#c4acec', '#f5dafa'] : ['#b8d9f3', '#e6f3ff', '#fffdf7'];
    for (const [x, y, z, r, k] of [[0, -.1, 0, 1.2, 0], [-.6, .09, .02, .63, 1], [.54, .12, .1, .58, 1],
      [-.06, .34, 0, .82, 2], [-.12, .1, .37, .53, 2], [.92, -.03, .04, .37, 2]]) {
      oval(g, x, y, z, 1.72 * r, (k ? 1.19 : .52) * r, r, tones[k]);
    }
  }
  function conifer(g: T.Group, h: number, i: number) {
    drum(g, 0, .42, 0, .073, .9, cedar, .12);
    const green = ['#326461', '#477f72', '#5d9881', '#8bb797'];
    for (let j = 0; j < 3; j++) {
      const r = (.59 - .104 * j) * Math.min(1, h / 2.2);
      const y = h * (.4 + j * .19);
      drum(g, 0, y, 0, .022, h * .45, green[j + i % 2], r);
      if (winter || frost) drum(g, 0, y + h * .057, 0, .015, h * .39, snow, r * .94);
    }
  }
  function sakura(g: T.Group) {
    articulated.push(g);
    g.userData.svgMotion = 'sway';
    s.animate(t => { g.rotation.z = .028 * Math.sin(t * .86 + g.position.x); });
    drum(g, 0, .88, 0, .092, 1.83, cedar, .168).rotation.z = -.09;
    for (const i of [-1, 1]) {
      drum(g, i * .22, 1.46, 0, .058, 1.16, cedar, .106).rotation.z = -i * .63;
      drum(g, i * .41, 1.91, 0, .042, .54, cedar, .07).rotation.z = i * .3;
    }
    for (let i = 0; i < 12; i++) {
      const tier = Math.floor(i / 5), a = i * 2.51, r = .64 - tier * .25;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y = 2.02 + tier * .345 + sample(i) * .15;
      oval(g, x, y, z, 1.09, .76, .95, ['#df7e9c', '#ffadc4', '#ffe2e8'][tier]);
      if (tier > 0) powder(g, x, y + .34, z, .61, .48);
      if (!compact) oval(g, x * 1.48, y + .13, z * 1.46, .44, .35, .46, i % 2 ? '#ffd8de' : '#ffb6c7');
    }
    return g;
  }
  function cottage(g: T.Group) {
    box(g, 0, .79, 0, 1.69, 1.58, 1.25, '#f8ddba');
    for (const side of [-1, 1]) {
      box(g, side * .79, .79, .63, .1, 1.58, .1, cedar);
      box(g, side * .44, .84, .644, .49, .69, .07, cedar);
      box(g, side * .44, .84, .69, .4, .58, .045, warm);
      box(g, side * .44, .84, .72, .036, .6, .03, cedar);
      box(g, side * .44, .91, .72, .41, .04, .03, cedar);
      const roof = s.group(g, 0, 1.72, side * .41);
      roof.rotation.x = side * .52;
      box(roof, 0, 0, 0, 2.06, .16, 1.04, '#5b5869', .066);
      for (let j = -5; j <= 5; j++) box(roof, j * .19, .079, 0, .055, .066, 1.04, '#817387');
      powder(roof, 0, .13, 0, 1.96, .93);
    }
    box(g, 0, 2.04, 0, 2.2, .16, .18, '#524756', .065);
    box(g, 0, 1.4, .7, 1.82, .1, .16, cedar);
    veil(g, 0, .9, .77, 1.86, 1.27, '#ff9658', .35);
  }
  function tower(g: T.Group, index: number, h: number) {
    const neon = index % 2 ? '#ff77d7' : '#64f4ff';
    const strip = s.finish(neon, '', .08, evening ? 1.35 : .2);
    box(g, 0, h / 2, 0, 1.08, h, .93, ['#434975', '#555a87', '#384365'][index % 3], .06);
    box(g, 0, h, 0, 1.14, .115, .99, metal);
    box(g, 0, h - .12, 0, 1.1, .06, .96, strip);
    box(g, -.48, h / 2, .474, .043, h, .05, strip);
    for (let j = 0; j < (compact ? 3 : 6) && j * .36 < h - .6; j++) {
      for (let k = 0; k < 3; k++) {
        const shade = sample(index * 91 + j * 4 + k);
        const pane = shade > .68 ? warm : shade > .31 ? strip : '#8293b8';
        box(g, (k - 1) * .277, h - .41 - .36 * j, .47, .175, .156, .025, pane, 0);
      }
      box(g, index < 3 ? -.54 : .54, h - .41 - .36 * j, 0, .035, .092, .6, j % 2 ? strip : warm, 0);
    }
    drum(g, -.19, h + .24, 0, .2, .36, '#8e92ad');
    drum(g, -.19, h + .46, 0, .05, .12, metal, .24);
    drum(g, .26, h + .38, 0, .019, .75, metal);
    oval(g, .26, h + .76, 0, .085, .085, .085, strip);
    powder(g, 0, h + .071, 0, 1.04, .91);
    if (evening) veil(g, 0, h - .09, .51, 1.97, .76, neon, .56);
  }

  function lighthouse(g: T.Group) {
    articulated.push(g);
    for (let i = 0; i < 7; i++) {
      solid(g, .64 * Math.sin(i), .16, .62 * Math.cos(i), .44, .33 + sample(i) * .24, i % 2 ? '#7f8295' : '#68657a');
    }
    drum(g, 0, .35, 0, .66, .45, '#bbb3a9', .84);
    for (let j = 0; j < 5; j++) {
      drum(g, 0, .77 + j * .415, 0, .464 - j * .042, .416, j % 2 ? '#e65447' : milk, .506 - j * .042);
    }
    for (const y of [1.54, 2.31]) oval(g, 0, y, .527 - y * .101, .153, .235, .071, metal);
    drum(g, 0, 2.66, 0, .46, .135, metal);
    drum(g, 0, 2.96, 0, .28, .48, warm);
    for (const x of [-.22, .22]) drum(g, x, 2.96, .16, .028, .48, metal);
    drum(g, 0, 3.34, 0, .048, .32, '#cd4544', .45);
    oval(g, 0, 3.54, 0, .15, .15, .15, gold);
    powder(g, 0, 3.45, 0, .38, .36);
    veil(g, 0, 2.94, .32, 1.6, 1.6, '#ffbb59', .87);
    const lantern = s.group(g, 0, 2.94);
    const light = new T.MeshBasicMaterial({ color: '#ffdf93', opacity: .24, transparent: true, depthWrite: false });
    const beam = s.mesh(lantern, s.geo('灯塔光束', () => new T.ConeGeometry(.28, 1.04, 18, 1, true)), light, 0, 0, .55);
    beam.rotation.x = -half;
    lantern.rotation.y = -.65;
    lantern.userData.svgMotion = 'sway';
    s.animate(t => { lantern.rotation.y = -.65 + t * .47; });
  }
  function sailboat(g: T.Group) {
    float(g, .055, 1.17);
    s.animate(t => { g.rotation.z = .062 * Math.sin(t * .95); });
    oval(g, 0, .028, 0, 1.34, .29, .49, '#b34d44');
    oval(g, 0, .16, 0, 1.39, .12, .5, milk);
    drum(g, 0, .92, 0, .024, 1.53, cedar);
    for (const i of [-1, 1]) {
      const geo = s.geo('风帆' + i, () => {
        const sail = new T.Shape();
        sail.moveTo(.04 * i, .29);
        sail.lineTo(.04 * i, i < 0 ? 1.58 : 1.3);
        sail.quadraticCurveTo(.25 * i, .88, .63 * i, .27);
        sail.closePath();
        return new T.ExtrudeGeometry(sail, { bevelEnabled: false, depth: .043 });
      });
      s.mesh(g, geo, i < 0 ? snow : '#ffe9bd', 0, 0, 0);
    }
    box(g, .16, 1.63, 0, .33, .14, .05, '#ee6b58');
  }
  function windmill(g: T.Group) {
    float(g, .087, .76);
    solid(g, 0, -.34, 0, .86, .83, '#988387');
    oval(g, 0, 0, 0, 2.18, .56, 1.92, leaf);
    powder(g, 0, .21, 0, 1.99, 1.45);
    drum(g, 0, .83, 0, .289, 1.19, milk, .43);
    drum(g, 0, 1.62, 0, .063, .44, '#d56654', .46);
    oval(g, 0, .52, .386, .25, .49, .1, cedar);
    const rotor = s.group(g, 0, 1.28, .42);
    articulated.push(rotor);
    rotor.rotation.z = .52;
    rotor.userData.svgMotion = 'windmill';
    s.animate(t => { rotor.rotation.z = .52 - t * .63; });
    for (let i = 0; i < 4; i++) {
      const blade = s.group(rotor);
      blade.rotation.z = i * half;
      box(blade, 0, .46, 0, .06, .98, .061, cedar);
      box(blade, .12, .62, 0, .194, .64, .04, '#fff4c7');
      box(blade, .12, .85, .027, .186, .063, .02, '#ed9861');
    }
    oval(rotor, 0, 0, .08, .23, .23, .18, warm);
    for (const x of [-.59, .65]) oval(g, x, .24, .14, .54, .52, .47, '#72ac61');
  }
  function nebula(g: T.Group) {
    const ring = s.ring(g, 0, 0, 0, 1.04, .024, warm);
    ring.rotation.set(1.16, .2, -.43);
    ring.userData.svgMotion = 'pulse';
    for (let j = 0; j < 3; j++) {
      const star = s.group(g, (j - 1) * .77, .43 * Math.sin(j * 2.2), .24 * j);
      float(star, .12, .63 + .1 * j);
      solid(star, 0, 0, 0, .29, .36, ['#a486e1', '#ffcb90', '#9cd4ff'][j]);
      powder(star, 0, .29, 0, .33, .36);
      veil(star, 0, .19, .23, .94, .94, '#ffdc94', .71);
    }
  }

  // 托盘始终低于木制底座，前缘的小件也留在地板下方。
  const skirt = (sea ? 1.01 : .85) * unit, sand = winter ? '#c0e4ee' : city ? '#858599' : sea ? '#4b9cb4' : '#ad8067';
  const surface = winter ? snow : city ? '#afb4c0' : sea ? world === 'sea' ? '#70d5d0' : '#66c3db' : leaf;
  if (sky) {
    if (world === 'cloud_sea') {
      box(base, 0, -.58, 0, size.width + .97, .33, size.depth + .97, leaf, .16);
      for (const dir of [-1, 1]) {
        for (const u of [-.72, -.28, .2, .68]) {
          const r = (.72 + .26 * Math.cos(u * 8)) * unit;
          solid(base, dir * (w - .39), -.89, u * d, r, .67, '#997e7a');
          solid(base, u * w, -.88, dir * (d - .32), r, .64, '#ad8a77');
        }
      }
      for (let j = 0; j < 3; j++) {
        const crag = solid(base, 0, -.68 - j * .49 * unit, 0, 1, 1, ['#ab9080', '#8d777b', '#756784'][j]);
        crag.scale.set(w * (1.19 - .29 * j), j ? .92 * unit : .46, d * (1.19 - .29 * j));
      }
    } else {
      oval(base, 0, -.71, 0, size.width * 1.3, .9, size.depth * 1.3, '#b8a1e3');
    }
  } else {
    box(base, 0, -.681, 0, size.width + 2 * skirt, .373, size.depth + 2 * skirt, sand, .18);
    box(base, 0, -.51, 0, size.width + 2 * skirt + .036, .186, size.depth + 2 * skirt + .036, surface, .091);
  }

  function border(left: boolean) {
    const span = left ? d : w, sign = left ? -1 : 1;
    const trim = s.group(base, left ? w : 0, 0, left ? 0 : d, left ? half : 0);
    const edge = s.group(root, trim.position.x, 0, trim.position.z, trim.rotation.y);
    const count = Math.ceil(span * 2 / ((sky ? 1.48 : .81) * unit));
    for (let i = 0; i < count; i++) {
      const x = (2 * (i + .5) / count - 1) * span * sign;
      const z = skirt * (.6 + .12 * Math.sin(2 * i));
      const stone = i % 3 ? '#d7cfb7' : '#a8b7b1';
      if (sky) {
        if (world === 'starlight' || i % 2 === 0) {
          const puff = s.group(edge, x, -1.09 - .12 * sample(i), .34);
          puff.scale.setScalar(unit * (.74 + .16 * sample(i + 8)));
          cloud(puff, world === 'starlight');
          float(puff, .047, .81);
        }
        if (world === 'cloud_sea') {
          const vine = s.group(trim, x + .28, -.55, .49);
          const length = (.61 + .75 * sample(i)) * unit;
          drum(vine, 0, -length / 2, 0, .021, length, '#497852');
          for (let j = 0; j < 6; j++) {
            const dir = j % 2 ? 1 : -1;
            oval(vine, dir * .073, -length * (j + .5) / 6, .05, .14, .235, .098,
              j % 3 ? '#6dab64' : '#acda75').rotation.z = dir * .74;
          }
        }
      } else if (sea) {
        box(trim, x, -.342, .416 * skirt, 1.96 * span / count, .142, skirt * .49, i % 2 ? '#d3996e' : '#e1b385');
        const ripple = oval(edge, x + .12, -.393, skirt * .86, .24 + sample(i) * .33, .024, .066, '#d4fffc');
        ripple.userData.svgMotion = 'pulse';
        s.animate(t => { ripple.scale.x = .34 + .17 * Math.sin(i + t * 1.74); });
        if (i % 4 === 0) {
          drum(trim, x, -.39, .71 * skirt, .107, .44, cedar);
          drum(trim, x, -.245, .71 * skirt, .116, .047, milk);
        } else if (world === 'sea' && i % 3 === 1) {
          oval(trim, x, -.364, z, .39, .23, .26, '#718995');
          for (let j = -2; j <= 2; j++) oval(trim, x + .17 + j * .036, -.314, z + .07, .053, .078, .17,
            j % 2 ? '#ffb89e' : milk).rotation.y = j * .26;
        }
      } else if (city) {
        box(trim, x, -.337, skirt * .79, 1.94 * span / count, .154, .192, metal);
        box(trim, x, -.249, skirt * .79, 1.6 * span / count, .023, .068, i % 2 ? '#aefaff' : warm);
      } else {
        oval(trim, x, -.42, z, (.73 + .37 * sample(i)) * unit, .25, (.53 + .29 * sample(i + 1)) * unit, winter ? snow : i % 2 ? '#a9cb7b' : '#8cbb74');
        if (winter && i % 2) {
          drum(trim, x, -.729, skirt, .093, .59 + .29 * sample(i), '#a7dcfc', .008);
        } else if ((i + (left ? 1 : 0)) % 3) {
          oval(trim, x, -.319, z, .53 * unit, .126, .36 * unit, frost || winter ? snow : stone);
        } else {
          for (let j = -1; j <= 1; j++) {
            const f = s.group(trim, x + j * .18, -.256 + .036 * Math.cos(j * 3), z + .09 * Math.sin(j * 2 + i));
            oval(f, 0, -.046, .028, .241, .084, .205, '#73a26b');
            oval(f, 0, 0, 0, .186, .127, .184, winter || frost ? snow : j ? '#ff8a94' : gold);
            oval(f, 0, .047, .021, .086, .05, .089, milk);
          }
        }
      }
      if (frost && !winter && !sky) powder(trim, x + .1, -.32, z, .49 * unit, .25 * unit);
    }
  }

  function wing(left: boolean) {
    const sign = left ? -1 : 1, span = (left ? d : w) / unit;
    const group = s.group(root, left ? -w - .46 : 0, baseY, left ? 0 : backZ, left ? half : 0);
    group.scale.setScalar(unit);
    const fixed = s.group(group);
    const moving = s.group(group);
    const at = (along: number, out: number, lift = 0, dynamic = false) =>
      s.group(dynamic ? moving : fixed, sign * along, lift, -out);
    if (!sky) {
      const shore = sea || city ? 2.38 : 2.19;
      box(fixed, 0, -.216, -1.04, 2 * span, .39, shore + .21, sand, .18);
      box(fixed, 0, -.058, -1.04, 2 * span, .155, shore + .21, surface, .076);
      if (sea) {
        for (let i = 0; i < 3; i++) oval(fixed, sign * (span - 1.26 - i * 1.71), -.132, -2.03,
          2.37, .294, 1.58, i % 2 ? '#65b3ce' : '#8fdedb');
      } else if (!city) {
        for (let i = 0; i < 4; i++) oval(fixed, sign * (span - 1.04 - i * 1.59), -.074, -1.89,
          2.06, .54, 1.62, winter ? snow : i % 2 ? '#8bbc78' : '#a4cc7f');
      }
    }
    if (world === 'cream' || world === 'sakura_town') {
      for (let i = 0; i < 9; i++) {
        const x = sign * (span - .52 - .56 * i);
        box(fixed, x, .052, -.45 - .13 * Math.sin(i), .49, .116, .61, i % 2 ? '#e6d6bd' : '#b5bcb9', .057);
        if (world === 'cream') {
          const y = .36 + sample(i) * .56;
          oval(fixed, x, y * .62, -1.55, 1.08, y * 1.86, 1.24, i % 2 ? '#639b68' : '#83b56a');
          powder(fixed, x, y * 1.49, -1.55, .78, .76);
          for (let j = 0; j < 3; j++) {
            const bloom = s.group(fixed, x + .16 * (j - 1), y + .25 * sample(i + j), -.98);
            oval(bloom, 0, 0, 0, .18, .2, .18, j % 2 ? '#ff9b99' : '#ffe08a');
            oval(bloom, 0, .05, .071, .086, .087, .082, milk);
          }
        }
      }
      const hasPost = !left && (world === 'sakura_town' || props.neighborhoodEnabled);
      if (hasPost) {
        const post = at(postX, postOut);
        drum(post, 0, .52, 0, .204, .98, '#d94740');
        oval(post, 0, 1.01, 0, .51, .23, .51, '#f55946');
        box(post, 0, .89, .196, .24, .072, .046, '#633b42');
        box(post, 0, .69, .206, .18, .14, .023, milk);
        powder(post, 0, 1.095, 0, .38, .32);
      }
      if (world === 'cream') {
        lamp(at(span - .52, hasPost ? 1.37 : .94), .71);
        lamp(at(span - 2.1, 2.24), 1.25);
        for (let i = 0; i < 3; i++) {
          const tree = at(span - 1.2 - i * 1.45, 2.1);
          const h = (left ? 1.83 : 1.4) + i * .54;
          drum(tree, 0, h / 2, 0, .082, h, cedar);
          oval(tree, 0, h, 0, 1.29, 1.52, 1.18, i % 2 ? '#598f71' : '#70a963');
          oval(tree, sign * .23, h + .28, .16, 1.01, 1.06, .89, '#9acb73');
          powder(tree, 0, h + .71, 0, .84, .73);
        }
      } else {
        for (let i = 0; i < 6; i++) {
          const x = sign * (span - .22 - i * .61);
          box(fixed, x, .31, -.12, .12, .63, .13, cedar);
          box(fixed, x, .62, -.12, .15, .074, .16, milk);
        }
        for (const y of [.2, .46]) box(fixed, sign * (span - 1.74), y, -.13, 3.16, .089, .09, '#c68e60');
        if (left) {
          cottage(at(span - 1.18, 1.62, .1));
          sakura(at(span - 2.89, 2.07, .19, true)).scale.setScalar(1.24);
        } else {
          lamp(at(span - .48, 1.37), 1.63);
          sakura(at(span - 1.59, 1.84, .16, true));
          sakura(at(span - 3.93, 1.79, .07, true)).scale.setScalar(1.14);
        }
      }
    } else if (city) {
      for (let i = 0; i < 3; i++) {
        const h = (left ? [2.34, 3.85, 2.93] : [3.01, 2.86, 4.14])[i];
        tower(at(span - .94 - i * 1.49, i % 2 ? 2.09 : 1.79), i + (left ? 0 : 3), h);
      }
      for (let i = 0; i < 7; i++) drum(fixed, sign * (span - .12 - i * .67), .26, -.118, .036, .54, metal);
      for (const y of [.21, .53]) box(fixed, sign * (span - 2.13), y, -.118, 4.1, .052, .061, metal);
      const ac = at(span - 1.46, .595);
      box(ac, 0, .36, 0, 1, .72, .49, '#b4c1d4', .061);
      for (const x of [-.217, .217]) {
        oval(ac, x, .38, .246, .381, .381, .061, metal);
        s.ring(ac, x, .38, .28, .142, .014, milk);
        for (let j = -1; j <= 1; j++) box(ac, x, .38 + j * .072, .29, .3, .019, .022, '#b4c1d4');
      }
      powder(ac, 0, .739, 0, .879, .41);
      const signpost = at(span - .51, .82);
      box(signpost, 0, .92, 0, .45, 1.86, .186, metal, .082);
      const hue = left ? '#67fffb' : '#ff70cc';
      const neon = s.finish(hue, '', 0, evening ? 1.92 : .37) as T.MeshStandardMaterial;
      for (let j = 0; j < 3; j++) {
        const glyph = box(signpost, 0, .6 + j * .46, .116, .224, .224, .05, neon);
        glyph.rotation.z = Math.PI / 4;
        if (evening) glyph.userData.svgMotion = 'pulse';
      }
      if (evening) {
        veil(signpost, 0, 1.07, .19, 1.12, 2.58, hue, .58);
        s.animate(t => { neon.emissiveIntensity = 1.72 + .31 * Math.cos(t * 1.67); });
      }
    } else if (sea) {
      for (let i = 0; i < 9; i++) {
        const x = sign * (span - .47 - i * .66);
        drum(fixed, x, .15, -.36, .102, .54, cedar);
        drum(fixed, x, .34, -.36, .115, .058, milk);
        powder(fixed, x, .42, -.36, .19, .18);
        if (world === 'sea') {
          solid(fixed, x, .04, -1.46 + .48 * Math.sin(i), .54, .36 + .47 * sample(i), i % 2 ? '#86a2ab' : '#719097');
          powder(fixed, x, .39, -1.46 + .48 * Math.sin(i), .54, .48);
        }
        const foam = oval(moving, x, .042, -2.13 + .48 * Math.sin(i), .47, .028, .066, '#dbfff7');
        foam.userData.svgMotion = 'pulse';
        s.animate(t => { foam.position.x = x + .146 * Math.sin(t + i); });
      }
      if (world === 'sunset_sea') {
        if (left) lighthouse(at(span - 1.21, 2.01, 0, true));
        else sailboat(at(span - .75, 1.92, .049, true));
      }
    } else if (winter || world === 'misty_forest') {
      for (let i = 0; i < 7; i++) {
        const along = span - .83 - i * .79;
        const out = i % 2 ? .93 : 2.03;
        const h = (i % 2 ? 1.17 : 2.35) + .96 * sample(i + (left ? 10 : 37));
        oval(fixed, sign * along, .04, -out, 1.73, .71, 1.43, winter ? snow : '#74a076');
        conifer(at(along, out, .17), h, i);
        if (i % 2) continue;
        const tuft = at(along + .55, .89);
        if (winter) {
          for (let j = -1; j <= 1; j++) {
            drum(tuft, .178 * j, .32, 0, .008, j ? .62 : 1.09, '#92cff4', .13).rotation.z = -.28 * j;
          }
        } else {
          drum(tuft, 0, .18, 0, .072, .31, milk);
          oval(tuft, 0, .36, 0, .48, .33, .43, '#eb5540');
          for (const j of [-1, 0, 1]) oval(tuft, .13 * j, .468, .116, .087, .066, .078, snow);
        }
      }
      if (!winter) {
        lamp(at(span - .86, 1.51), 1.05);
        for (let i = 0; i < 3; i++) {
          const mist = veil(moving, sign * (span - 2.53), .88 + i * .63, -.08, 4.4, .82, '#cdfffc', .37);
          mist.userData.svgMotion = 'float';
          s.animate(t => { mist.position.x = sign * (span - 2.53 + .32 * Math.sin(.42 * t + i)); });
        }
      } else if (evening) {
        const steps = compact ? 12 : 20;
        for (let i = 0; i <= steps; i++) {
          const f = i / steps, a = f * Math.PI * 1.63 + (left ? 0 : 1.3);
          const ribbon = veil(moving, sign * (span - 1.21 - 4.86 * f), 3.78 + .43 * Math.cos(a), -2.37 + .35 * Math.sin(a),
            1.48, 1.72, color('#36ffd0', '#f278ff', f), (compact ? .58 : .4) * Math.sin(Math.PI * f));
          ribbon.rotation.z = sign * .29;
          ribbon.rotation.y = -sign * .28 * Math.cos(a);
          ribbon.userData.svgMotion = 'float';
          s.animate(t => { ribbon.position.y = 3.78 + .43 * Math.cos(a + t * .39); });
        }
      }
    } else if (sky) {
      for (let i = 0; i < 4; i++) {
        const puff = at(span - 1.37 - 1.2 * i, i % 2 ? 2.51 : 2.04,
          [.48, 1.07, left ? 1.45 : 3.57, 2.19][i], true);
        cloud(puff, world === 'starlight');
        float(puff, .13, .53 + .053 * i);
      }
      if (world === 'cloud_sea') {
        if (left) windmill(at(span - 1.26, 2.49, 1.94, true));
        else for (const x of [1.02, 2.36]) {
          const sun = veil(moving, span - x, 2.69, -1.53, .79, 3.72, '#ffe6a3', .55);
          sun.rotation.z = -.29;
        }
      } else nebula(at(span - 1.52, 2.13, left ? 2.94 : 2.33, true));
    }

    // 粒子只在两翼活动，始终保留风偏、雨丝长度和转动半径的余量。
    function scatter(kind: 'rain' | 'snow' | 'petal' | 'firefly', count: number) {
      const rain = kind === 'rain', petal = kind === 'petal', firefly = kind === 'firefly';
      const mat = firefly ? glow(s, '#ffef98', .98) : basic(rain ? '#d8f6ff' : petal ? '#ffc2db' : snow);
      mat.transparent = true;
      mat.opacity = rain ? .67 : .91;
      mat.depthWrite = false;
      const field = particles(s, moving, compact ? count / 2 : count, mat, (o, i, t) => {
        const a = t + i * 3.2, f = (sample(i + 8) + t * (rain ? .66 : petal ? .097 : .128)) % 1;
        const x = span - .37 - sample(i + 74) * (2 * span - .74);
        const y = firefly ? 1.5 + 2.2 * sample(i) + .24 * Math.cos(a) : (1 - f) * (size.height / unit + .84);
        o.position.set(sign * (x + .21 * Math.sin(a)), y, -.38 - 2.57 * sample(i + 133));
        o.rotation.z = rain ? -.24 : a;
        const r = firefly ? .22 + .13 * Math.sin(a) : .025 + sample(i) * .027;
        o.scale.set(rain ? .012 : petal ? .085 : r, rain ? .156 : r, rain || petal ? .012 : r);
      }, firefly);
      field.name = kind;
      field.userData.exteriorParticle = kind;
    }
    if (world === 'sakura_town') scatter('petal', 36);
    if (winter || frost) scatter('snow', frost ? 64 : 34);
    if (wet) scatter('rain', 58);
    if (wet || world === 'starlight' || world === 'misty_forest' && evening) scatter('firefly', wet ? 12 : 26);
    return fixed;
  }

  border(false);
  border(true);
  const statics = [base, wing(false), wing(true), ...articulated];
  root.traverse(o => {
    o.userData.part = 'exterior';
    o.userData.ignoreRay = true;
    if (o instanceof T.Mesh) {
      o.castShadow = false;
      if (wet && o.material instanceof T.MeshStandardMaterial && !o.material.emissive.getHex()) {
        o.material = s.finish(color('#' + o.material.color.getHexString(), '#527f9d', .16), '', .13);
      }
    }
  });
  if (!vector) for (const exteriorStatic of statics) s.batch(exteriorStatic);
}
