import { homeView, resolveSeasonalDecor } from '../../../../room/diorama.ts';
import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import { sample } from './sky';

type Options = Pick<RoomSceneSvgProps, 'theme' | 'phase' | 'weatherKind' | 'isoConfig' | 'roomDate' | 'compact' | 'paused'>;
type Stop = [offset: number, color: string, opacity?: number];
type Paint = string | { axis?: [number, number, number, number]; stops: Stop[] };
type Motion = { seconds: number; frames: [time: number, x: number, y: number, alpha: number][] };
type Layer = {
  d: string;
  paint: Paint;
  opacity: number;
  placement?: [x: number, y: number, width: number, height: number];
  motion?: Motion;
};

export const backdropScale = 1.08;

export function backdropOffset({ yaw, pitch }: Pick<typeof homeView, 'yaw' | 'pitch'>,
  props: Pick<RoomSceneSvgProps, 'isoConfig' | 'paused' | 'compact' | 'disableOrbit'>) {
  if (props.compact || props.disableOrbit || props.paused || props.isoConfig?.ambientMotion === false) return { x: 0, y: 0 };
  const limit = (n: number) => Number.isFinite(n) ? Math.max(-3, Math.min(3, n)) : 0;
  return { x: limit((homeView.yaw - yaw) / 9), y: limit((homeView.pitch - pitch) / 5) };
}

const round = (v: number) => Math.round(v * 10) / 10;
const repeat = (count: number, draw: (i: number) => string) => Array.from({ length: count }, (_, i) => draw(i)).join('');
const dot = (x: number, y: number, r: number) => `M${x} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 -${2*r} 0`;
const wash = (top: number, bottom: number, ...stops: Stop[]): Paint => ({ axis: [0, top, 0, bottom], stops });
const drift = (x: number, y: number, seconds: number, alpha = 1): Motion => ({
  seconds, frames: [[0, 0, 0, 1], [.5, x, y, alpha], [1, 0, 0, 1]],
});
const sheet = 'M0 0H800V600H0Z';

// 同一张八百乘六百的画稿供轻画、实时布景和拍照使用。相同颜料的小笔触合并成一条路径。
export function makeBackdrop(props: Options) {
  const { phase, weatherKind, compact, isoConfig: cfg } = props;
  const scenic = cfg?.windowScenic;
  const world = scenic && scenic !== 'auto' ? scenic : props.theme;
  const fullMoon = resolveSeasonalDecor(cfg?.seasonalDecor, props.roomDate) === 'midautumn';
  const night = phase === 'night', dusk = phase === 'dusk';
  const snow = weatherKind === 'snow', mist = { clear: 0, cloudy: .34, rain: .56, snow: .27 }[weatherKind];
  const forest = world === 'misty_forest', polar = world === 'aurora_snow', stars = world === 'starlight';
  const city = world === 'neon_city', pink = world === 'sakura_town', islands = world === 'cloud_sea';
  const sunset = world === 'sunset_sea', sea = sunset || world === 'sea';
  const dark = night || stars || polar;
  const [sky, edge, far, near, twilight] = {
    cream: ['#f6d6b4', '#fff3d5', '#9bb9b0', '#7fac92', '#b29db5'],
    sea: ['#9ad9ed', '#fff5d9', '#84acbb', '#5397ab', '#6599b5'],
    starlight: ['#332d69', '#bca2dc', '#9889ce', '#6e62af', '#9574c4'],
    sakura_town: ['#efa7c8', '#ffe4d8', '#c197b2', '#986c92', '#b07da7'],
    neon_city: ['#283870', '#f8a7c7', '#716699', '#333e77', '#ac74b5'],
    sunset_sea: ['#ad87ba', '#ffbb82', '#ac85a0', '#697fa4', '#8f80b6'],
    misty_forest: ['#6c9fa1', '#e0f1d6', '#75a49a', '#366866', '#6999a2'],
    aurora_snow: ['#11254c', '#718bc9', '#5c78ab', '#293f75', '#5088ae'],
    cloud_sea: ['#87bde8', '#ffeed6', '#a4add0', '#7e90bd', '#828ec5'],
  }[world];
  const light = dark ? '#c7cafa' : dusk ? '#ffd5ae' : phase === 'morning' ? '#ffebd1' : '#fffcf1';
  const horizon = night ? twilight : dusk ? dark ? '#ac87b5' : '#ffb488' : edge;
  const ink = night ? forest ? '#203e52' : pink || stars ? '#4c376e' : '#293666' : dusk && !dark ? '#794e80' : near;
  const layers: Layer[] = [];
  const moving = cfg?.ambientMotion !== false && !props.paused && !compact;
  function add(d: string, paint: Paint, opacity = 1, motion?: Motion, placement?: Layer['placement']) {
    layers.push({ d, paint, opacity, motion: moving ? motion : undefined, placement });
  }
  function glow(x: number, y: number, w: number, h: number, color: string, opacity: number, motion?: Motion) {
    add('M-1-1H1V1H-1Z', { stops: [[0, color], [.53, color, .42], [1, color, 0]] }, opacity, motion, [x, y, w, h]);
  }

  // 透明叠色让天幕和蓝图自定义天色透出来。
  const deep = stars || polar || city;
  add(sheet, wash(0, 600, [0, night ? '#151b44' : sky, deep ? .94 : dusk ? .22 : .63],
    [.46, horizon, deep ? .79 : .64], [1, ink, .23]));
  if (phase === 'morning') glow(106, 138, 415, 257, '#ffcdac', deep ? .23 : .36);
  if (dark) {
    if (stars) {
      glow(230, 95, 340, 149, '#cf8fe8', .39);
      glow(622, 188, 301, 154, '#9482ff', .48);
    }
    for (let k = 0; k < 3; k++) {
      add(repeat((stars || polar ? 41 : 13) - k * 5, i => {
        const j = i + k * 67;
        const x = Math.round(800 * sample(j)), y = Math.round(320 * sample(j + 220));
        return k === 2 && i % 4 === 0 ? `M${x} ${y}q3 0 3-5q0 5 3 5q-3 0-3 5q0-5-3-5` : dot(x, y, .6 + .4 * k);
      }), k === 1 ? '#fff2c4' : '#f6faff', (.57 + k * .17) * (1 - mist), drift(0, 0, 4 + k, .46));
    }
    if (stars && moving) {
      add('M0 0L117-44L2 3Z', { axis: [0, 0, 117, -44], stops: [[0, '#fffae2'], [1, '#ffd4f5', 0]] }, .8,
        { seconds: 19, frames: [[0, 0, 0, 0], [.7, 0, 0, 0], [.73, -100, 38, 1], [.78, -245, 94, 0], [1, -245, 94, 0]] },
        [365, 33, 1, 1]);
    }
  }
  if (polar) {
    glow(188, 133, 298, 133, '#69ffdf', .33);
    glow(676, 76, 197, 193, '#e69dff', .27);
    for (let i = 0; i < 5; i++) {
      const ribbon = 'M-130-155H930V85C763 230 669 168 531 99S274 19 147 134Q0 249-130 175Z';
      add(ribbon, wash(-45, 195, [0, '#5ae8e3', 0], [.37, '#74ebef', .34], [.7, i < 3 ? '#69ffd3' : '#eba0ff'], [1, '#b59aff', .25]),
        (.22 + i * .035) * (1 - mist), drift(48 - 20 * i, 11 - i * 5, 13 + i * 2, .63), [i * 15 - 33, -23 + i * 13, 1, 1]);
    }
  }
  if (islands || forest) {
    for (const [x, w] of [[545, 28], [590, 85], [700, 13], [737, 39]]) {
      add(`M${x} 0h${w}l-294 520h-${w * 2}Z`, wash(0, 510, [0, '#ffefb1'], [1, light, 0]), forest || dark ? .11 : .32);
    }
  }
  const moon = fullMoon || dark;
  const sunX = phase === 'morning' && !moon ? 114 : sunset ? 708 : 675;
  const sunY = fullMoon ? 94 : sunset && !night ? 164 : dusk ? 134 : 98;
  const radius = fullMoon || sunset ? 43 : moon ? 26 : 33;
  const gold = moon ? fullMoon ? '#fff8dd' : '#deeeff' : sunset || dusk ? '#ffcf77' : '#fff1ba';
  if (!city || fullMoon || night) {
    glow(sunX, sunY, 216, 184, gold, (moon ? .36 : .72) * (1 - mist));
    glow(sunX, sunY, radius * 1.8, radius * 1.8, gold, .55);
    const disc = moon && !fullMoon && !sunset ? 'M.14-1A1 1 0 1 0 1 .38A.94 .94 0 0 1 .14-1Z'
      : 'M-1 0A1 1 0 1 0 1 0A1 1 0 1 0-1 0';
    add(disc, wash(-1, 1, [0, '#fffef1'], [1, moon && fullMoon ? '#fff0c5' : gold]), .95 - mist * .48,
      undefined, [sunX, sunY, radius, radius]);
    if (fullMoon) add('M8-30Q32-26 31 6Q30 13 24 10T14-1Q-8-4 8-30M-21 5Q-3 3-6 12T-20 18Q-31 14-21 5',
      '#e6bd91', .18, undefined, [sunX, sunY, 1, 1]);
  }

  // 云边用两层不同浓度的水色，云底逐渐融入空气。
  function cloud(x: number, y: number, w: number, h: number, opacity: number, i: number) {
    const shape = i % 2 ? 'M-106 4Q-97-6-64-5Q-54-23-34-19Q-17-40 12-28Q43-43 63-13Q81-15 86-7L115 6Q30 17-106 4Z'
      : 'M-115 6Q-100-4-78-5Q-75-21-47-17C-45-44-1-61 23-29Q54-34 62-13Q90-14 110 4Q24 24-115 6Z';
    add(shape, wash(-46, 16, [0, light], [.54, light, .82], [1, horizon, .04]), opacity,
      drift(i % 2 ? -28 : 24, 4, 27 + i), [x, y, w, h]);
  }
  if ((!stars && !polar) || mist) {
    const density = (dark || city ? .23 : .65) + mist * .27;
    cloud(92, 126, 1.35, 1.13 + mist, density, 1);
    cloud(288, 78, .94, .6 + mist, density * .57, 2);
    cloud(756, 167, 1.56, .82 + mist, density, 3);
    cloud(547, 203, 1.24, .57, density * .74, 4);
    if (mist) for (let i = 0; i < 5; i++) cloud(190 * i, 63 + 42 * sample(i), 1.85, 2.2, mist * .93, i + 5);
  }

  function ridge(row: number, y: number, height: number) {
    const start = -110 - row * 63;
    let x = start, base = y, caps = '', shade = '', line = `M${x} ${base}`;
    for (let i = 0; x < 840; i++) {
      const j = i + row * 23;
      const span = Math.round((polar ? 85 : 127) + sample(j + 99) * 117);
      const peak = x + Math.round(span * (.31 + .38 * sample(j)));
      const top = y - Math.round(height * (.51 + .49 * sample(j + 76)));
      const end = x + span, foot = y - Math.round(sample(j + 54) * height * .45);
      if (polar) {
        line += `L${peak} ${top}L${end} ${foot}`;
        const left = round((peak - x) * .37), right = round((end - peak) * .42);
        const drop = round((foot - top) * .42), rise = round((base - top) * .37);
        shade += `M${peak} ${top}L${end} ${foot}l-42 25 5-26Z`;
        caps += `M${peak} ${top}l${right} ${drop}L${peak+6} ${top+round(drop*.71)}l-5 6-5-7L${peak-left} ${top+rise}Z`;
      } else {
        const shoulder = Math.round(span * .13);
        line += `C${x+shoulder} ${base} ${peak-shoulder} ${top} ${peak} ${top}S${end-26} ${foot} ${end} ${foot}`;
        caps += `M${peak-18} ${top+8}Q${peak} ${top-9} ${peak+20} ${top+9}l-13-3-6 4-7-5Z`;
      }
      x = end;
      base = foot;
    }
    const tone = row ? ink : night ? twilight : far;
    add(line + 'V620H-320Z', wash(y-height, 610, [0, tone], [.46, tone, .73], [1, horizon, .49]), .43 + row * .15);
    if (polar) add(shade, ink, .23);
    if (polar || snow) add(caps, '#f1faff', polar ? .72 : .53);
    glow(400, y + 9, 668, 48, light, dark ? .17 : .29, drift(35, 5, 23 + row));
  }
  if (forest || polar || pink || world === 'cream' || world === 'sea') {
    for (let row = 0; row < (sea ? 2 : 3); row++) {
      const y = sea ? 275 + row * 33 : 301 + row * 84;
      ridge(row, y, polar ? 129 : forest ? 108 : world === 'cream' ? 61 : 82);
      if (forest) {
        const firs = repeat(102, i => {
          const x = i * 8, h = Math.round(12 + sample(i + row * 84) * (20 + 10 * row));
          const base = Math.round(y + 22 * Math.sin(x / 67 + row * 2) + 9 * Math.cos(x / 39) + 6 * sample(i));
          return `L${x-4} ${base}l2-10h-2L${x} ${base-h}l4 ${h-10}h-2l2 10`;
        });
        add('M-8 620' + firs + 'V620Z', wash(y-28, 600, [0, ink], [1, far]), .43 + row * .15);
        for (const x of [104, 657]) glow(x, y + 24, 322, 49, light, .52, drift(row % 2 ? 49 : -48, -8, 21 + row));
      }
    }
  }
  if (pink) {
    for (let row = 0; row < 2; row++) {
      let houses = '', roofs = '', lights = '';
      for (let i = 0; i < 22; i++) {
        const x = i * 40 - row * 18;
        const y = Math.round(308 + row * 55 + 33 * Math.sin(i * .39 + row) + sample(i) * 20);
        houses += `M${x} ${y}h36v88h-36Z`;
        roofs += `M${x-7} ${y-4}q13 4 19-11h13q7 15 18 11l-4 6h-43Z`;
        lights += `M${x+7} ${y+8}h5v8h-5Zm8 0h5v8h-5Z`;
      }
      add(houses, wash(240, 458, [0, ink], [1, ink, 0]), .5);
      add(roofs, snow ? light : ink, .46 + row * .12);
      add(lights, '#ffe7b0', night || dusk ? .81 : .35);
    }
    for (let i = 0; i < 8; i++) glow(110 * i, 440 + 47 * sample(i), 137, 112, night ? '#b583ad' : '#ffc9d7', .69);
  }
  if (city) {
    for (let row = 0; row < 3; row++) {
      const w = 19 + row * 10;
      let skyline = '', lights = '', signs = '';
      for (let i = 0; i * w < 850; i++) {
        const j = i + row * 83, x = i * w - 12 * row;
        const y = Math.round(139 + 87 * row + sample(j) * 158);
        const width = w - 1;
        skyline += `M${x} 610V${y}h${width}V610Z`;
        if (j % 3 === 0) skyline += `M${x+4} ${y}v-9h6v-26h2v26h3v9Z`;
        if (j % 4 === 1) signs += `M${x+2} ${y+2}h${width-5}v2h-${width-7}v49h-2Z`;
        lights += repeat(6, k => `M${x+3+Math.floor(sample(j*7+k)*(w-9))} ${y+9+k*11}h3v2h-3Z`);
      }
      add(skyline, wash(150, 600, [0, row ? ink : far], [.68, ink], [1, ink, .04]), .39 + row * .15);
      add(lights, '#ffe7a1', .34 + row * .14);
      add(signs, row === 1 ? '#ff99d0' : '#8bf6ff', .59);
      glow(400, 315 + row * 114, 645, 97, horizon, .42);
    }
    for (let i = 0; i < 18; i++) {
      const r = 8 + sample(i) ** 3 * 58;
      glow(Math.round(sample(i+17)*800), 245 + 345 * sample(i+108), r, r,
        ['#ff99ce', '#8cfff4', '#ffda98'][i % 3], .61, drift(0, 0, 5 + i, .54));
    }
  }
  if (sea) {
    const line = sunset ? 296 : 314;
    add(`M0 ${line}H800V600H0Z`, wash(line, 600, [0, light], [.025, night ? ink : far], [.6, ink], [1, horizon]), .79);
    glow(sunX, line + 51, 155, 242, gold, sunset ? .63 : .32);
    for (let k = 0; k < 4; k++) {
      const glitter = k > 1;
      add(repeat(compact ? 27 : 54, i => {
        const j = k * 73 + i, v = sample(j);
        const x = Math.round(glitter ? sunX + (sample(j+305)-.5) * (67 + 238*v) : sample(j+305)*800);
        const y = Math.round(line + 3 + v*v*294), w = Math.round(5 + sample(j+143)*(11 + 32*v));
        return `M${x} ${y}q${w/2} -2 ${w} 0q-${w/2} 2 -${w} 0`;
      }), glitter && !moon ? '#fff1a9' : '#fffaf3', glitter ? .74 : .38, drift(k % 2 ? 7 : -9, 2, 4+k, .35));
    }
    if (sunset) add('M78 164q7-3 12 3q4-8 13-8q-10 4-12 12q-7-7-13-7M116 143q6-1 9 3q4-6 10-5q-6 1-10 8q-4-5-9-6M145 175q5 0 8 3q3-5 8-4l-8 7Z',
      ink, .68, drift(24, -7, 15));
  }
  if (islands || stars) {
    if (islands) {
      for (const [x,y,s] of [[73, 161, .73], [728, 217, .62], [538, 126, .37]]) {
        add('M-49 0Q-46-8-22-7L-17-28L-11-8H0V-20L9-31L18-20V-7L29-38L37-7L48 0L32 14L24 12L12 34L6 27L-6 49L-19 21L-26 24Z',
          wash(-40, 48, [0, ink], [.5, near], [1, horizon]), .57, drift(0, -7, 14 + s), [x,y,s,s]);
      }
    }
    for (let k = 0; k < 5; k++) {
      const y = 315 + k * 69;
      add(`M-80 ${y}H880V650H-80Z`, wash(y, y + 99, [0, light, 0], [1, k % 2 ? horizon : far]), .62);
      for (let i = 0; i < 6; i++) {
        cloud(i * 164 + 47 * Math.sin(k+i), y + 74 * sample(i + k*6) - (islands && (i === 0 || i === 5) ? 31 : 0),
          1.22 + sample(i+k), 1.18 + sample(i+k) * 1.36, stars ? .3 : .61, k);
      }
      if (k % 2 === 0) {
        glow(165, y - 15, 268, 64, light, .4, drift(36, -6, 32));
        glow(732, y - 7, 307, 78, light, .49, drift(-25, 6, 29));
      }
    }
  }

  if (mist) add(sheet, wash(0, 600, [0, dark ? '#49587b' : '#9eafc3'], [.53, light], [1, night ? twilight : far]), mist * .69);
  if (snow || pink) {
    for (const petal of pink && snow ? [true, false] : [pink]) {
      for (let k = 0; k < 3; k++) {
        const flecks = repeat(compact ? 9 : petal ? 15 : 31, i => {
          const j = i + k * 49 + (petal ? 100 : 0);
          const x = Math.round(sample(j) * 865 - 46), y = Math.round(sample(j+372) * 600);
          const mark = (v: number) => petal ? `M${x} ${v}q${i%2 ? 7 : -7} -2 2 5q-5-1-2-5` : dot(x, v, .9 + k * .45);
          return mark(y) + mark(y-600);
        });
        add(flecks, petal ? k === 1 ? '#ffbad2' : '#fff0f5' : '#ffffff', .55 + k * .14,
          { seconds: 34 + k * 11, frames: [[0, 0, 0, 1], [.33, 34, 198, 1], [.67, -8, 402, 1], [1, 0, 600, 1]] });
      }
    }
  }
  return { world, fullMoon, layers };
}

export type Backdrop = ReturnType<typeof makeBackdrop>;

// 按画幕自身的时间采样同一组关键帧，快门无需等待图片解码或下一帧。
export function drawBackdrop(ctx: CanvasRenderingContext2D, width: number, height: number,
  backdrop: Backdrop, offset: ReturnType<typeof backdropOffset>, time: number) {
  ctx.save();
  ctx.translate(width * ((1 - backdropScale) / 2 + offset.x / 100), height * ((1 - backdropScale) / 2 + offset.y / 100));
  ctx.scale(width * backdropScale / 800, height * backdropScale / 600);
  for (const { d, paint, opacity, motion, placement } of backdrop.layers) {
    ctx.save();
    ctx.globalAlpha = opacity;
    if (motion) {
      const { seconds, frames } = motion;
      const t = time % seconds / seconds;
      const i = frames.findIndex(frame => frame[0] > t);
      const a = frames[i - 1], b = frames[i];
      const u = (t - a[0]) / (b[0] - a[0]);
      ctx.translate(a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
      ctx.globalAlpha *= a[3] + (b[3] - a[3]) * u;
    }
    if (placement) {
      ctx.translate(placement[0], placement[1]);
      ctx.scale(placement[2], placement[3]);
    }
    if (typeof paint === 'string') ctx.fillStyle = paint;
    else {
      const gradient = paint.axis ? ctx.createLinearGradient(...paint.axis) : ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (const [at, color, alpha = 1] of paint.stops) {
        gradient.addColorStop(at, color + Math.round(alpha * 255).toString(16).padStart(2, '0'));
      }
      ctx.fillStyle = gradient;
    }
    ctx.fill(new Path2D(d));
    ctx.restore();
  }
  ctx.restore();
}
