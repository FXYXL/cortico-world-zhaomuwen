import * as T from 'three';
import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import { dressLive, needsTable } from './live';
import { resolveSeasonalDecor, roomComposition } from '../../../../room/diorama.ts';
import { model } from './props';
import { dressSeason } from './seasons';
import { displayObjects } from './placement';
import { furniture } from './furniture';
import { Studio } from './kit';
import { glasshouse, terraceFurniture } from './terrace';
import { teaHouse, teaFurniture } from './tatami';
import { exterior } from './exterior';
import { scenicSky } from './scenic';
import { windowScene } from './window';

const palettes = {
  cream: { wall: '#f2d7be', floor: '#dea777', accent: '#e79080', wood: '#b47750', contrast: '#93b5a5' },
  starlight: { wall: '#666c91', floor: '#9f7980', accent: '#938ecd', wood: '#845565', contrast: '#d3a468' },
  sea: { wall: '#b1d7d9', floor: '#d7b490', accent: '#60aeba', wood: '#b7825f', contrast: '#ecc18c' },
};
const phases = {
  morning: ['#87c5ee', '#ffe6ad', '#ffd794', '#fff5e4', 3.4, 1.82, 4.6],
  day: ['#6ab9ed', '#fffcde', '#fff1de', '#fff9ef', 3, 2.04, 7],
  dusk: ['#956da9', '#ffb275', '#ff975b', '#dda6da', 3.8, 1.43, 3.7],
  night: ['#212958', '#7c8ed4', '#91bbff', '#8093dc', 1.64, .86, 5.3],
} as const;
const half = Math.PI / 2;
const ivory = '#fff0d4';

function picture(s: Studio, src?: string) {
  const mat = new T.MeshBasicMaterial({ map: s.map('art', '#f59784', '#ffdb90'), toneMapped: false });
  if (src?.startsWith('data:image/')) {
    const img = s.image = new Image();
    img.onload = () => {
      if (!s.alive || !img.width || !img.height) return;
      const canvas = document.createElement('canvas');
      canvas.width = 768;
      canvas.height = 580;
      const scale = Math.max(canvas.width / img.width, canvas.height / img.height);
      const w = img.width * scale, h = img.height * scale;
      canvas.getContext('2d')!.drawImage(img, (768 - w) / 2, (580 - h) / 2, w, h);
      const map = new T.CanvasTexture(canvas);
      map.colorSpace = T.SRGBColorSpace;
      s.textures.set('photo', map);
      mat.map = map;
      s.invalidate();
    };
    img.src = src;
  }
  return mat;
}

export function buildScene(s: Studio, props: RoomSceneSvgProps, vector = false) {
  const cfg = props.isoConfig ?? {};
  s.motion = cfg.ambientMotion !== false;
  const bp = cfg.customBlueprint;
  const season = resolveSeasonalDecor(cfg.seasonalDecor, props.roomDate);
  const customCabinet = bp?.items.some(item => item.kind === 'cabinet');
  const layout = roomComposition(props.layoutPreset, cfg);
  const { size, lounge, terrace, tatami, base, living, hidden, plan } = layout;
  const clear = needsTable(props.live);
  let surface: T.Group | undefined, stove: T.Group | undefined, board: T.Group | undefined;
  const { wall, floor, wood, accent, contrast } = { ...palettes[props.theme], ...bp?.palette };
  const [top, bottom, key, fill, power, ambient, altitude] = phases[props.phase];
  const cloudy = props.weatherKind !== 'clear';
  const mode = cfg.exteriorMode ?? 'world';
  const scenic = cfg.windowScenic;
  const windowSky = scenic && scenic !== 'auto' ? scenicSky(scenic, props) : undefined;
  const sky = mode === 'minimal' ? undefined : windowSky;
  const skyTop = bp?.palette?.skyTop ?? sky?.[0] ?? (cloudy && props.phase !== 'night' ? '#8496ae' : top);
  const skyBottom = bp?.palette?.skyBottom ?? sky?.[1] ?? bottom;
  const sun = new T.DirectionalLight(key, power * (cloudy ? .43 : 1));
  sun.position.set(props.phase === 'dusk' ? 3.1 : -.94, altitude, -8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const radius = Math.max(size.width, size.depth, size.height) * .89;
  const span = mode === 'world' ? Math.max(radius, Math.hypot(size.width / 2, size.depth / 2) + 3) : radius;
  sun.position.setLength(24);
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: .1, far: 48 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = .019;
  sun.shadow.bias = -.00026;
  sun.shadow.radius = 4;
  const rim = new T.DirectionalLight(props.phase === 'night' ? '#b2a4ff' : '#ffdfc9', ambient * .657);
  rim.position.set(4, 6, 3);
  const hemisphere = new T.HemisphereLight(fill, props.phase === 'night' ? '#765388' : '#f1bb9b', ambient);
  const overhead = new T.PointLight('#ffebca', 0, radius * 1.55, 2);
  overhead.position.set(0, size.height - .19, .14);
  const edge = new T.MeshStandardMaterial({ color: ivory, emissive: '#ffe4a5' });
  const moonFill = hemisphere.color.clone(), bounce = hemisphere.groundColor.clone();
  s.setCeiling = amount => {
    hemisphere.color.copy(moonFill).lerp(new T.Color('#fff5e7'), amount * .94);
    hemisphere.groundColor.copy(bounce).lerp(new T.Color('#ffcd99'), amount);
    hemisphere.intensity = ambient + (2.24 - ambient) * amount;
    overhead.intensity = amount * (props.phase === 'day' ? .55 : 1.36) * size.height ** 2;
    edge.emissiveIntensity = amount * 2;
  };
  s.setCeiling(props.ceilingLightOn ? 1 : 0);
  s.scene.add(sun, rim, hemisphere, overhead);
  const { pane: opening, unit, leftSofa } = plan;
  const { width, depth, height } = size;
  const w = width / 2, d = depth / 2;
  const statics = s.group(s.scene);
  const f = furniture(s, wood, accent, contrast);
  const plank = s.finish(wood, 'wood');
  const trim = s.finish(ivory, 'wood');
  const box = s.box.bind(s);
  const paper = tatami ? s.finish('#fff1cd', 'cloth') : new T.MeshStandardMaterial({ map: s.map('wall', wall, wood, cfg.wallStyle ?? 'wainscot') });
  const boards = tatami ? plank : new T.MeshStandardMaterial({ map: s.map('floor', floor, '#996344', cfg.floorStyle ?? 'plank'), roughness: .74 });
  const art = picture(s, vector ? undefined : props.frameDataUrl);
  const place = (x: number, z: number, yaw = 0, y = 0) => {
    const group = s.group(statics, x, y, z, yaw);
    group.scale.setScalar(unit);
    return group;
  };

  if (mode === 'world') exterior(s, props, size, vector);
  else s.shadow(statics, 0, 0, width * 1.6, depth * 1.6, -.523, .67);
  box(statics, 0, -.297, 0, width + .36, .324, depth + .36, plank, .14);
  box(statics, 0, -.169, 0, width + .389, .074, depth + .389, trim);
  box(statics, 0, -.08, 0, width + .338, .153, depth + .338, boards, .069);
  const pane = s.group(s.scene, opening.x, 0, -d);
  pane.userData.part = 'window';
  windowScene(s, pane, opening, props, skyTop, skyBottom, paper, plank, s.finish(contrast, 'cloth'), vector);
  const shellStart = statics.children.length;
  if (tatami) teaHouse(s, statics, layout, paper, plank, edge);
  else if (terrace) glasshouse(s, statics, layout, paper, plank, trim, edge, floor);
  else {
    const left = s.group(statics, -w, 0, 0, half);
    const back = s.group(statics, 0, 0, -d);
    const start = opening.x - opening.width / 2, end = opening.x + opening.width / 2;
    box(left, 0, height / 2, -.104, depth + .259, height, .219, paper, .045);
    for (const [a, b] of [[-w - .12, start], [end, w + .12]])
      box(back, (a + b) / 2, height / 2, -.104, b - a, height, .219, paper, 0);
    for (const [a, b] of [[0, opening.sill], [opening.top, height]])
      box(back, opening.x, (a + b) / 2, -.104, opening.width, b - a, .219, paper, 0);
    for (const side of [left, back]) {
      const span = side === left ? depth : width;
      box(side, 0, height + .01, -.097, span + .414, .137, .335, plank, .055);
      box(side, 0, height - .109, .014, span + .101, .112, .091, trim);
      box(side, 0, height - .176, .048, span, .026, .049, edge, .009);
      box(side, 0, .099, .04, span + .141, .198, .176, trim);
      box(side, (side === left ? -1 : 1) * (span / 2 + .108), height / 2, -.103, .136, height, .292, plank);
      if (cfg.wallStyle && cfg.wallStyle !== 'wainscot') continue;
      for (const [a, b] of side === left ? [[-d, d]] : [[-w, start], [end, w]]) {
        const length = b - a;
        const panel = s.group(side, (a + b) / 2, 0, 0);
        box(panel, 0, .64, .027, length, 1.113, .08, s.finish(contrast, 'wood'));
        box(panel, 0, 1.204, .054, length, .098, .154, trim);
        const n = Math.max(1, Math.round(length / .89)), cell = length / n;
        for (let i = 0; i < n; i++) {
          const part = s.group(panel, (i - (n - 1) / 2) * cell, .679, .082);
          for (const j of [-1, 1]) {
            box(part, j * cell * .38, 0, 0, .029, .743, .038, ivory);
            box(part, 0, j * .357, 0, cell * .76 + .02, .029, .038, ivory);
          }
        }
      }
    }
  }
  if (vector) statics.children.forEach((node, i) => {
    node.userData.part = i < shellStart ? 'base' : 'shell';
  });
  const showCabinet = !hidden.has('cabinet') && !customCabinet && (base !== 'empty'
    || props.objects3d?.some(o => o.placement3d?.mode === 'cabinet' && !o.placement3d.storedInCabinet));
  if (showCabinet) {
    const cabinet = s.group(s.scene, ...layout.cabinetPos, half);
    cabinet.scale.setScalar(unit);
    f.cabinet(cabinet);
    if (tatami) {
      for (const side of [-1, 1]) {
        box(cabinet, side * .6, .95, 0, .066, 1.83, .54, plank);
        box(cabinet, side * .27, 1.98, 0, .036, .31, .49, plank);
      }
      box(cabinet, 0, 2.16, 0, 1.33, .085, .63, plank);
      box(cabinet, 0, 1.98, -.229, 1.18, .31, .035, '#77412d');
      for (const side of [-1, 0, 1]) s.oval(cabinet, side * .42, 1.95, 0, .188, .23, .19, side ? '#82ada0' : ivory);
    }
    s.batch(cabinet);
    s.shadow(cabinet, 0, .09, 1.54, .95);
  }
  if (base !== 'empty') {
    f.frame(place(-w + .082 * unit, plan.frameZ, half, plan.frameY - .618 * unit), art);
    const hook = place(-w + .094 * unit, plan.rackZ, half, plan.rackY);
    hook.userData.furnitureKey = 'wardrobe_rack';
    box(hook, 0, .113, 0, .889, .118, .071, plank);
    for (const i of [-1, 1]) {
      s.oval(hook, i * .199, .106, .091, .104, .104, .15, wood);
      box(hook, i * .199, -.183, .114, .286, .387, .111, s.finish(i === 1 ? ivory : accent, 'cloth'), .054);
      s.ring(hook, i * .199, .028, .114, .106, .021, wood);
    }
    const pin = board = lounge || terrace ? place(-w + .09 * unit, plan.anchors.note_board[2], half, plan.frameY)
      : place(plan.deskX, -d + .072 * unit, 0, plan.boardY);
    pin.userData.furnitureKey = 'note_board';
    box(pin, 0, 0, 0, 1.43, .91, .1, trim, .048);
    box(pin, 0, 0, .051, 1.305, .789, .031, '#b47d5b');
    for (let i = -1; i <= 1; i++) {
      box(pin, i * .391, i * .047, .079, .312, .38, .021, [ivory, '#ffd078', accent][i + 1]).rotation.z = i * .142;
      s.oval(pin, i * .391, .167 + i * .047, .1, .069, .069, .05, '#b93848');
    }
    const rug = cfg.rugStyle ?? 'round';
    if (!tatami && rug !== 'none') {
      const g = terrace ? place(plan.diningX, plan.diningZ, Math.PI / 4, .027)
        : place(lounge ? plan.cinemaX - 1.42 * unit : leftSofa ? plan.sofaX + 1.78 * unit : .41, lounge ? plan.cinemaZ : leftSofa ? plan.sofaZ : .82, 0, .027);
      g.userData.part = 'rug';
      const fabric = new T.MeshStandardMaterial({ map: s.map('rug', rug === 'star' ? '#4b5587' : ivory, rug === 'star' ? ivory : accent, rug) });
      if (rug === 'round') s.drum(g, 0, 0, 0, 1.452, .049, fabric);
      else {
        box(g, 0, 0, 0, 2.854, .05, 2.164, fabric);
        if (rug === 'woven') for (const i of [-1, 1]) for (let j = -17; j <= 17; j++)
          box(g, i * 1.5, -.014, j * .06, .18, .022, .029, ivory);
      }
    }
    if (lounge) {
      if (!hidden.has('kitchen')) {
        stove = place(plan.kitchenX, plan.kitchenZ);
        f.kitchen(stove, props.live?.dining?.active);
      }
      if (layout.dining) surface = f.dining(place(plan.diningX, plan.diningZ), clear);
      if (!hidden.has('media')) f.media(place(-w + .51 * unit, plan.cinemaZ - .45 * unit, half));
      if (!hidden.has('sofa')) {
        const couch = place(plan.cinemaX, plan.cinemaZ, -half);
        f.sofa(couch, true, true);
        s.shadow(couch, 0, .14, 3.9, 1.83, .06);
      }
    }
    if (tatami) {
      surface = teaFurniture(s, layout, place, plank, clear);
    } else if (terrace) {
      surface = terraceFurniture(s, layout, f, place, accent, clear, props.phase === 'night' && (vector || cfg.ambientMotion !== false));
    } else {
      if (!lounge && !hidden.has('bed')) {
        const bed = place(plan.bedX, plan.bedZ, half);
        f.bed(bed);
        s.shadow(bed, 0, 0, 3.4, 4.3, .057);
      }
      if (!lounge && !hidden.has('desk')) {
        const desk = place(plan.deskX, plan.deskZ);
        surface = f.desk(desk, clear);
        s.shadow(desk, 0, .34, 3, 2.7);
      }
      if (!lounge && !hidden.has('bookshelf')) {
        const shelf = place(-w + .42 * unit, -d + 1.99 * unit, half);
        if (showCabinet) shelf.scale.x *= .77;
        f.shelf(shelf, !showCabinet && leftSofa && depth >= 7.6);
      }
      if (!lounge && !hidden.has('sofa')) {
        const couch = place(plan.sofaX, plan.sofaZ, leftSofa ? half : 0);
        f.sofa(couch, leftSofa);
        s.shadow(couch, 0, 0, leftSofa ? 4.1 : 3.2, 1.66, .061);
      }
      if (!lounge && living && !hidden.has('tea')) {
        const chair = place(w - 1.24 * unit, -.36 * d, -1.03);
        chair.userData.furnitureKey = 'tea';
        f.chair(chair);
        const tea = place(w - 2.25 * unit, -.36 * d - .12 * unit, -.38);
        tea.userData.furnitureKey = 'tea';
        tea.scale.multiplyScalar(.76);
        if (layout.tea) surface = f.table(tea, clear);
        else f.table(tea);
        const rack = place(w - .42 * unit, -.36 * d + .035 * unit, -.83);
        f.magazines(rack);
        const globe = s.group(rack, 0, .87, 0);
        globe.scale.setScalar(.48);
        model(s, globe, 'globe_3d');
      }
      if (!hidden.has('plant')) f.plant(place(w - .84 * unit, -d + .93 * unit));
    }
    if (!hidden.has('lamp')) f.lamp(place(plan.lampX, plan.lampZ));
  }
  if (season !== 'none') dressSeason(s, season, plan, size, pane, statics);
  s.batch(statics);
  const custom = s.group(s.scene);
  for (const item of bp?.items ?? []) {
    const builder = furniture(s, item.secondaryColor ?? wood, item.color ?? accent, item.secondaryColor ?? contrast);
    if (item.kind === 'cabinet') {
      if (!hidden.has('cabinet')) builder.item(s.group(s.scene), item, art);
    } else {
      const top = builder.item(s.group(custom), item, art, clear && !surface && layout.customTable === item);
      if (top) surface = top;
    }
  }
  s.batch(custom);
  // 静态家具合批完成后再挂接动态子件，保留各自的拾取标记和局部坐标。
  if (props.live) dressLive(s, props.live, layout, { surface, stove, board, stockpot: f.stockpot, vector });
  if (!vector) displayObjects(s, props);
  return { skyTop, skyBottom, windowSky };
}
