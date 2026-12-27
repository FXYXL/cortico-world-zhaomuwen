import * as T from 'three';
import type { RoomLiveSync } from '../../../../room/types.ts';
import type { roomComposition } from '../../../../room/diorama.ts';
import type { Studio } from './kit';
import type { LiveAction } from './placement';

export function liveSceneKey(live?: RoomLiveSync) {
  const { dining, letters, outing, focus } = live ?? {};
  return [dining?.active && dining.stage, !!dining?.active, !!dining?.leftoverCount,
    !!letters?.unreadCount, !!letters?.dueCapsuleCount, focus?.active && focus.mode, !!focus?.active,
    !!outing?.active, !!outing?.unplacedKeepsakeCount].join('/');
}

export function needsTable(live?: RoomLiveSync) {
  return !!(live?.dining?.active || live?.letters?.dueCapsuleCount || live?.letters?.unreadCount || live?.focus?.active);
}

export function liveBadges(live?: RoomLiveSync) {
  const { dining, letters, outing, focus } = live ?? {};
  const items: { action: LiveAction; label: string; hint?: string }[] = [];
  if (dining?.active) items.push({ action: 'dining', label: dining.stage === 'cooking' ? '小灶开火' : '开饭啦', hint: dining.dishNames?.join('、') });
  if (letters && (letters.unreadCount || letters.dueCapsuleCount)) {
    const label = [letters.unreadCount && letters.unreadCount + ' 封信', letters.dueCapsuleCount && letters.dueCapsuleCount + ' 枚胶囊'].filter(Boolean).join(' · ');
    items.push({ action: 'letters', label, hint: letters.latestTitle });
  }
  if (focus?.active) items.push({ action: 'focus', label: focus.mode === 'break' ? '小憩中' : '专注中', hint: focus.label });
  if (outing?.active) items.push({ action: 'outing', label: '漫游中', hint: outing.placeName });
  if (outing?.unplacedKeepsakeCount) items.push({ action: 'cabinet_new', label: '新拾物 × ' + outing.unplacedKeepsakeCount });
  if (dining?.leftoverCount) items.push({ action: 'leftover', label: '留饭 × ' + dining.leftoverCount, hint: dining.latestLeftoverDish });
  return items;
}

type Anchors = {
  vector?: boolean;
  surface?: T.Group;
  stove?: T.Group;
  board?: T.Group;
  stockpot: (g: T.Group) => void;
};

const cream = '#fff2d5', red = '#ce3940', gold = '#efb158', ink = '#643c35';
const sides = [-1, 1];
const half = Math.PI / 2;

export function dressLive(s: Studio, live: RoomLiveSync, layout: ReturnType<typeof roomComposition>, anchors: Anchors) {
  const { dining, letters, outing, focus } = live;
  const { unit } = layout.plan;
  const { stove, board, surface } = anchors;
  const box = s.box.bind(s), ball = s.oval.bind(s), drum = s.drum.bind(s);
  const shine = s.finish('#ffb845', '', .17, 1.4);
  const tag = (parent: T.Object3D, action: LiveAction, x = 0, y = 0, z = 0, yaw = 0) => {
    const g = s.group(parent, x, y, z, yaw);
    g.userData.liveAction = action;
    return g;
  };
  const cooking = dining?.stage === 'cooking';
  const table = layout.dining || layout.terrace || layout.kotatsu;
  if (dining?.active && (stove || anchors.vector && surface)) {
    // 没有固定厨房的轻画户型，缩放同一口锅并在餐盘后留出桌炉位置。
    const pot = tag(stove ?? surface!, 'dining', 0, .077);
    if (anchors.vector) pot.userData.livePart = 'stove';
    if (!stove) {
      pot.scale.setScalar(.69);
      pot.position.set(.552, -.574, table ? -.32 : -.296);
      drum(pot, -.8, .885, .051, .284, .106, ink);
      drum(pot, -.8, .942, .051, .25, .035, shine);
    }
    anchors.stockpot(pot);
    s.drift(pot, -.8, 1.46, .051, '', cooking ? 5 : 2, cooking ? .79 : .42);
    s.halo(pot, -.8, 1.01, .09, cooking ? 1.38 : .74, '#ff7025');
    const fire = s.finish('#ff661b', '', 0, 1.82);
    for (let i = 0; i < 9; i++) {
      const a = i * 2 * Math.PI / 9;
      const flame = ball(pot, -.8 + .217 * Math.sin(a), 1.016, .051 + .217 * Math.cos(a), .085, .139, .085, i % 2 ? fire : shine);
      flame.userData.svgMotion = 'flame';
      flame.rotation.z = -.21 * Math.sin(a);
      s.animate(t => { flame.scale.y = (cooking ? .18 : .095) * (1 + .31 * Math.sin(8 * t + 4 * i)); });
    }
  }
  if (dining?.leftoverCount && (stove || board)) {
    const note = stove ? tag(stove, 'leftover', .36, 2.48, -.016) : tag(board!, 'leftover', -.27, -.01, .143);
    note.rotation.z = -.12;
    box(note, 0, 0, 0, .57, .54, .043, s.finish('#ffda62', '', 0, .22));
    box(note, 0, .23, .03, .19, .106, .018, cream).rotation.z = .11;
    for (const i of sides) ball(note, i * .061, .036, .039, .154, .154, .044, red);
    box(note, 0, -.025, .038, .156, .156, .042, red).rotation.z = Math.PI / 4;
    s.halo(note, 0, 0, .064, 1.08, '#ffb745');
  }

  if (surface) {
    const compact = layout.tea || (!layout.desk && !layout.dining && layout.customTable?.kind === 'table');
    if (compact) surface.scale.setScalar(.59);
    if (dining?.active) {
      const meal = tag(surface, 'dining');
      const serve = (x: number, z: number, soup: boolean) => {
        const dish = s.group(meal, x, table ? 0 : .052, z);
        const h = soup ? .151 : .071;
        drum(dish, 0, h / 2, 0, .217, h, soup ? '#498e87' : cream, .147);
        s.ring(dish, 0, h, 0, .207, .014, gold).rotation.x = half;
        drum(dish, 0, h, 0, .19, .014, soup ? '#d97639' : '#ffc45a');
        for (let i = 0; i < 7; i++) {
          ball(dish, .119 * Math.sin(i * 2.4), h + .034, .105 * Math.cos(i * 2.4), .096, .083, .089,
            [cream, '#ef6542', '#83ae51'][i % 3]);
        }
        s.drift(dish, 0, h + .057, 0, '', cooking ? 2 : 4, cooking ? .33 : .64);
      };
      if (table) {
        if (stove || !anchors.vector) serve(0, -.253, true);
        serve(0, .223, false);
        for (const i of sides) {
          drum(meal, i * .498, .066, .164, .17, .135, cream, .088);
          ball(meal, i * .498, .138, .164, .298, .113, .298, '#fffcf1');
          for (const j of sides) box(meal, i * .501, .014, .416 + j * .028, .47, .026, .018, ink);
        }
      } else {
        box(meal, -.024, .026, .131, .79, .052, .55, ink, .045);
        serve(-.133, .13, false);
        if (anchors.vector) {
          drum(meal, .31, .117, .245, .115, .13, cream, .075);
          ball(meal, .31, .193, .245, .203, .074, .203, '#fffaf1');
        }
        for (const i of sides) box(meal, .16 + i * .034, .069, .135, .025, .031, .398, gold);
      }
    }
    if (letters?.unreadCount) {
      const mail = tag(surface, 'letters', table ? -.575 : -.745, .19, table ? -.282 : .209, .25);
      mail.userData.livePart = 'mail';
      mail.rotation.x = -.54;
      if (anchors.vector) s.halo(mail, 0, -.026, .088, .46, '#ff8758');
      box(mail, 0, 0, 0, .514, .353, .062, cream);
      for (const i of sides) box(mail, i * .113, .053, .033, .291, .019, .017, '#cf9666').rotation.z = i * .68;
      drum(mail, 0, -.027, .052, .079, .043, red).rotation.x = half;
      ball(mail, 0, -.026, .077, .06, .06, .017, gold);
      s.drift(mail, 0, .13, .1, '✦', 2, .39);
    }
    if (letters?.dueCapsuleCount) {
      const glass = tag(surface, 'letters', table ? .399 : .479, 0, -.292);
      glass.userData.livePart = 'capsule';
      for (const i of sides) {
        drum(glass, 0, .242 + .214 * i, 0, .134, .052, gold);
        drum(glass, 0, .24 + .093 * i, 0, i > 0 ? .102 : .019, .189, shine, i > 0 ? .019 : .102);
        drum(glass, i * .109, .239, 0, .014, .401, ink);
      }
      s.drift(glass, 0, .43, 0, '✦', 3, .46);
    }
    if (focus?.active) {
      const timer = tag(surface, 'focus', table ? .713 : .792, 0, table ? -.237 : .092, .39);
      const rest = focus.mode === 'break', color = rest ? '#74ffd6' : '#ffbb4d';
      ball(timer, 0, .164, 0, .365, .332, .365, rest ? '#67b999' : '#ec4c43');
      for (const i of sides) ball(timer, i * .057, .327, 0, .178, .059, .086, '#639345').rotation.z = .29 * i;
      drum(timer, 0, .172, .171, .101, .033, cream).rotation.x = half;
      box(timer, .014, .2, .192, .02, .083, .019, ink).rotation.z = -.44;
      s.halo(timer, 0, .25, 0, 1.41, color);
      const light = new T.PointLight(color, .69, 1.59);
      light.position.set(0, .597, .13);
      timer.add(light);
    }
  }
  if (outing?.active) {
    const bag = tag(s.scene, 'outing', layout.size.width / 2 - .79 * unit, .022, layout.size.depth / 2 - .66 * unit, .41);
    bag.scale.setScalar(unit);
    s.ring(bag, 0, .52, 0, .285, .038, ink);
    box(bag, 0, .279, 0, .789, .547, .352, '#ac6140', .085);
    box(bag, 0, .372, .156, .762, .286, .114, '#eeac60', .059);
    box(bag, -.24, .24, .227, .102, .143, .03, gold);
    const card = s.group(bag, .134, .374, .248);
    card.rotation.z = -.163;
    card.userData.svgMotion = 'sway';
    box(card, 0, 0, 0, .53, .37, .031, '#b5ebff');
    const label = new T.MeshBasicMaterial({ map: s.map('glyph', '出门啦'), color: '#275982', transparent: true });
    s.mesh(card, s.geo('label', () => new T.PlaneGeometry(.51, .51)), label, 0, 0, .019);
    s.shadow(bag, 0, 0, 1.53, .84);
  }
  if (outing?.unplacedKeepsakeCount && s.cabinet) {
    const g = s.cabinet;
    g.userData.liveAction = 'cabinet_new';
    box(g, 0, 1.806, .284, 1.097, .033, .022, shine);
    for (const i of [-1, 0, 1]) {
      ball(g, .432 * i, 1.868, .233, .121, .116, .121, shine);
      s.halo(g, .432 * i, 1.875, .284, .764, '#ffca52');
    }
    s.drift(g, 0, 1.85, .25, '✦', 2, .43);
  }
}
