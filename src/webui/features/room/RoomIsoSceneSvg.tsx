import { useId } from 'react';
import type { RoomIsoConfig, RoomIsoFurnitureKey, RoomTimePhase, RoomWeatherKind } from '../../api/types';
import type { RoomSceneSvgProps } from './RoomSceneSvg';

const themes = {
  cream: { wall: '#ffe8ce', shade: '#e8b99b', trim: '#fff3d9', cloth: '#df8874', deep: '#a65550', seat: '#9ab6a1', seam: '#5d847a', rug: '#ffecc7' },
  starlight: { wall: '#b5b4da', shade: '#797ba7', trim: '#f5e7e0', cloth: '#9991d2', deep: '#635789', seat: '#db9cb5', seam: '#9a6389', rug: '#eddaee' },
  sea: { wall: '#ceeee4', shade: '#79b8ba', trim: '#f5f6df', cloth: '#66afb8', deep: '#417c91', seat: '#edb776', seam: '#b87754', rug: '#faf0cf' },
};
type Palette = typeof themes.cream;
const skies = {
  morning: ['#77b7d9', '#ffdebf', '#fff7cb'],
  day: ['#529fdc', '#a8ddfa', '#fff6d7'],
  dusk: ['#8475b2', '#fd9c89', '#ffda92'],
  night: ['#192552', '#40558f', '#8898ca'],
};

// 地面两轴分别向右下、左下延伸，竖直方向保持原高。家具和墙饰均沿这三条轴定位。
const c = Math.sqrt(3) / 2;
const at = (u: number, v: number, z = 0) => `translate(${360 + (u - v) * c} ${193 + (u + v) / 2 - z})`;
const floor = `matrix(${c} .5 ${-c} .5 0 0)`;
const right = `matrix(${c} .5 0 1 0 0)`;
const left = `matrix(${c} -.5 0 1 0 0)`;
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
const star = 'M0 -6 Q1 -1 5 0 Q1 1 0 6 Q-1 1 -5 0 Q-1 -1 0 -6Z';
const wood = ['#f3c28e', '#c88760', '#99583f'];
const ivory = ['#fff6e3', '#efd6bd', '#d6afa1'];

function Block({ u, v, z, w, d, h, colors = wood, round = 0 }: {
  u: number; v: number; z: number; w: number; d: number; h: number; colors?: string[]; round?: number;
}) {
  return <g strokeLinejoin="round" strokeWidth=".65">
    <g transform={at(u, v + d, z + h)}>
      <rect transform={right} width={w} height={h} rx={round} stroke={colors[1]} fill={colors[1]} />
    </g>
    <g transform={at(u + w, v + d, z + h)}>
      <rect transform={left} width={d} height={h} rx={round} stroke={colors[2]} fill={colors[2]} />
    </g>
    <g transform={at(u, v, z + h)}>
      <rect transform={floor} width={w} height={d} rx={round} fill={colors[0]} stroke={colors[0]} />
    </g>
  </g>;
}

export function RoomPrecipitation({ weather, motion, width, height, compact }: {
  weather: RoomWeatherKind; motion: boolean; width: number; height: number; compact?: boolean;
}) {
  if (weather !== 'snow' && weather !== 'rain') return null;
  const snow = weather === 'snow';
  const size = width > 200 ? 2 : 1;
  return <g data-weather={weather} fill="#fff" stroke="#fff" strokeLinecap="round">
    {range(compact ? 16 : size * 32).map((i) => (
      <g key={i} transform={`translate(${(i * 47.37) % width} ${(i * 31.79) % (height + 52) - 38})`} opacity={0.42 + i % 4 * 0.15}>
        <g className={motion ? (snow ? 'cw-room-snow' : 'cw-room-rain') : undefined}
          style={{ animationDelay: `-${i * 0.37}s`, animationDuration: `${(snow ? 4 : 1.1) + (i % 4) * (snow ? 0.7 : 0.13)}s` }}>
          {snow ? <circle r={size * (0.65 + i % 3 * 0.35)} stroke="none" /> : <path d={`M0 0l${-size * 2} ${size * 8}`} strokeWidth={size * 0.8} />}
        </g>
      </g>
    ))}
  </g>;
}

function WindowView({ id, style, phase, weather, motion, compact }: {
  id: string; style: RoomIsoConfig['windowStyle']; phase: RoomTimePhase; weather: RoomWeatherKind; motion: boolean; compact?: boolean;
}) {
  const arch = style === 'arch';
  const bay = style === 'bay';
  const shape = arch ? 'M0 119V56a60 51 0 0 1 120 0v63Z' : 'M0 0H120V119H0Z';
  const night = phase === 'night';
  const cloudy = weather !== 'clear';
  return <g transform={`${at(147, 0, 143)} ${right}`} data-window={style}>
    <clipPath id={id + 'pane'}><path d={shape} /></clipPath>
    <path d={shape} transform="translate(-4 8)" stroke="#764c44" strokeWidth="15" opacity=".23" />
    <path d={shape} stroke="#935c41" strokeWidth="13" strokeLinejoin="round" />
    <path d={shape} stroke="#ffebc9" strokeWidth="9" fill="none" />
    <g clipPath={`url(#${id}pane)`}>
      <rect width="120" height="120" fill={`url(#${id}sky)`} />
      {night ? <>
        {range(18).map(i => <path key={i} d={star} fill="#fff8c0" transform={`translate(${i * 43 % 119} ${i * 13 % 72}) scale(${0.2 + i % 3 * 0.12})`}
          className={motion ? 'cw-room-twinkle' : undefined} style={{ animationDelay: `-${i * 0.2}s` }} />)}
        <path d="M81 14a15 15 0 1 0 16 21Q78 35 81 14" fill="#fff2c4" />
      </> : <g transform={`translate(80 ${phase === 'dusk' ? 70 : phase === 'morning' ? 49 : 29})`}>
        <circle r="26" fill="#ffefbd" opacity=".32" /><circle r="14" fill="#fff5b5" />
      </g>}
      {cloudy && <rect width="120" height="120" fill="#65758b" opacity=".39" />}
      <g fill={night ? '#99a3cc' : '#fffbf3'} opacity={cloudy ? 0.75 : 0.52}>
        {[[-12, 39], [63, 65], ...(cloudy ? [[24, 19], [78, 26], [3, 58]] : [])].map(([x,y]) =>
          <path key={x} transform={`translate(${x} ${y})`} d="M0 0q1 -7 10 -7q7 -16 21 -4q12 -5 16 4q11 0 13 7Z" />)}
      </g>
      <path d="M0 89Q22 61 58 85T120 79V120H0Z" fill={night ? '#34426a' : '#8caba7'} />
      <path d="M0 100Q61 71 120 94V120H0Z" fill={night ? '#252b52' : '#589184'} />
      {range(8).map(i => <g key={i} transform={`translate(${i * 17} ${98 + i * 7 % 11})`}>
        <path d="M-9 14L0 -21L9 14Z" fill={night ? '#192642' : '#477867'} />
        {weather === 'snow' && <path d="M-4 -6L0 -21L4 -6L0 -9Z" fill="#f3fcff" />}
      </g>)}
      <RoomPrecipitation weather={weather} motion={motion} width={120} height={119} compact={compact} />
      <path d="M-8 88L35 0H47L-8 113M62 118L119 2V12L70 118" fill="#fff" opacity=".16" />
      <g fill="none" stroke="#fff0d3" strokeWidth="4">
        <path d={bay ? 'M24 0V120M96 0V120M0 26H120' : arch ? 'M0 55H120M60 0V120M60 55L17 16M60 55L103 16' : 'M40 0V120M80 0V120M0 39H120M0 79H120'} />
      </g>
      {bay && <path d="M0 0H23L15 119H0ZM120 0H97L105 119H120Z" fill="#fff6e2" opacity=".36" />}
    </g>
    <path d={shape} stroke="#945f46" strokeWidth="2" fill="none" />
    <path d="M-6 119H126L114 131H-18Z" fill="#ffe0b2" />
    <path d="M-18 131H114V136H-18Z" fill="#c78c62" />
    <path d="M114 131L126 119V124L114 136Z" fill="#945946" />
    {bay && <g fill="#fff1da" stroke="#e6c6ae" strokeWidth="1.3">
      <path d="M-9 -5H14Q18 34 1 78L10 118Q-3 123 -14 119L-7 78Z" />
      <path d="M128 -5H108Q101 48 119 78L109 118Q121 122 133 119L125 78Z" />
      <path d="M-10 77H5M116 77H128" stroke="#b88247" strokeWidth="5" />
    </g>}
  </g>;
}

function Wall({ style, p, side }: { style: RoomIsoConfig['wallStyle']; p: Palette; side: boolean }) {
  return <g transform={side ? `${at(0, 0, 163)} ${right}` : `${at(0, 300, 163)} ${left}`} data-wall={style}>
    <rect width="300" height="163" fill={style === 'wood' ? '#e5b084' : p.wall} />
    {style === 'stripe' && range(20).map(i => <rect key={i} x={15 * i} width="6" height="163" fill={p.trim} opacity=".62" />)}
    {style === 'wood' && range(10).map(i => <g key={i} transform={`translate(0 ${i * 16})`}>
      <path d="M0 0H300" stroke="#ac7256" /><path d="M0 1H300" stroke="#f3cf9c" />
      <path d="M7 7Q24 9 55 6T111 8T192 5T290 7" stroke="#b16e4c" fill="none" opacity=".3" />
      <ellipse cx={17 + i * 65 % 262} cy="7" rx="7" ry="2" stroke="#c2895c" fill="none" />
    </g>)}
    {style === 'wainscot' && <>
      <rect y="101" width="300" height="62" fill={p.shade} />
      {range(10).map(i => <rect key={i} x={i * 30 + 4} y="109" width="22" height="40" rx="3" stroke={p.trim} fill="none" strokeWidth="2" />)}
      <path d="M0 101H300" stroke={p.trim} strokeWidth="6" />
    </>}
    <path d="M0 158H300M0 4H300" stroke={p.trim} strokeWidth="8" />
    <path d="M0 153H300M0 9H300" stroke={p.shade} />
    {side && <rect width="300" height="163" fill="#6f4551" opacity=".15" />}
  </g>;
}

function ArtPrint({ photo }: { photo?: string }) {
  return <g data-iso-frame="" transform={`${at(0, 251, 137)} ${left}`}>
    <rect x="4" y="6" width="79" height="67" rx="3" fill="#6c3940" opacity=".22" />
    <rect width="79" height="67" rx="2" fill="#895337" />
    <rect x="2" y="1" width="74" height="62" fill="#d7975e" stroke="#ffdb9c" strokeWidth="2" />
    <rect x="6" y="5" width="66" height="54" fill="#fff5da" stroke="#975532" />
    {photo ? <image href={photo} x="10" y="9" width="58" height="46" preserveAspectRatio="xMidYMid slice" /> : <>
      <rect x="10" y="9" width="58" height="46" fill="#f4c99e" />
      <circle cx="48" cy="25" r="10" fill="#fff5ca" />
      <path d="M10 35Q25 24 44 40L68 34V55H10Z" fill="#7eaca3" />
      <path d="M10 47Q37 52 68 28V55H10Z" fill="#497575" />
    </>}
  </g>;
}

function Flooring({ id, style, rug, p }: {
  id: string; style: RoomIsoConfig['floorStyle']; rug: RoomIsoConfig['rugStyle']; p: Palette;
}) {
  const tile = style === 'tile';
  const stone = style === 'stone';
  const zig = style === 'herringbone';
  const pitch = tile ? 60 : stone ? 50 : zig ? 48 : 96;
  const height = style === 'plank' ? 32 : pitch;
  return <g transform={`${at(0, 0)} ${floor}`} data-floor={style}>
    <pattern id={id + 'floor'} patternUnits="userSpaceOnUse" width={pitch} height={height}
      patternTransform={zig ? 'rotate(45)' : undefined}>
      {tile ? <>
        <path d="M0 0H60V60H0Z" fill="#ffedd1" />
        <path d="M0 0H30V30H0ZM30 30H60V60H30Z" fill={p.seat} opacity=".7" />
        <path d="M0 0H60V60H0ZM0 30H60M30 0V60" fill="none" stroke="#fff6ed" strokeWidth="1.5" />
      </> : stone ? <>
        <rect width="50" height="50" fill="#d8d6cd" />
        {range(32).map(i => <circle key={i} cx={i * 23 % 50} cy={i * i * 0.71 % 50} r={0.4 + i % 3 * 0.4} fill={i % 2 ? '#fff' : '#9e9791'} opacity=".45" />)}
      </> : zig ? <>
        {range(8).flatMap(i => [0, -48].map(dx => <g key={i + '-' + dx} transform={`translate(${i * 8 + dx} ${i * 8})`} stroke="#b77a53" strokeWidth=".7">
          <rect width="24" height="8" fill={i % 2 ? '#f8d0a2' : '#edc295'} />
          <rect x="24" y="-16" width="8" height="24" fill={i % 2 ? '#d3976b' : '#dda379'} />
        </g>))}
      </> : <>
        <rect width="96" height="32" fill="#edbd8f" />
        <rect width="96" height="16" fill="#f4ca9d" />
        <path d="M0 0H96M0 16H96M21 0V16M70 16V32" stroke="#bf895f" fill="none" />
        <path d="M0 2H96M0 18H96" stroke="#ffe4b9" />
        <path d="M3 9Q10 11 18 10M26 6Q53 10 61 7T92 6M8 25Q21 21 40 25T65 26M75 28H92" stroke="#c2845d" opacity=".47" fill="none" />
        <ellipse cx="63" cy="11" rx="4" ry="1" fill="#c1855b" opacity=".53" />
      </>}
    </pattern>
    <rect width="300" height="300" fill={`url(#${id}floor)`} />
    <path d="M0 0H300L280 20H20V278L0 300Z" fill="#773f32" opacity=".09" />
    {rug !== 'none' && <g transform="translate(173 174)" data-rug={rug}>
      {rug === 'woven' ? <>
        <path d="M-94 -58H94M-94 58H94" stroke={p.trim} strokeWidth="16" strokeDasharray="2 2" />
        <rect x="-96" y="-57" width="192" height="114" rx="3" fill={p.rug} stroke={p.deep} strokeWidth="3" />
        {[-1,1].map(sign => <g key={sign} transform={`scale(1 ${sign})`}>
          <path d="M-94 37H94M-94 47H94" stroke={p.cloth} strokeWidth="5" />
          <path d="M-94 24H94" stroke={p.seam} strokeWidth="2" strokeDasharray="4 4" />
        </g>)}
        {[-66,-33,0,33,66].map(x => <path key={x} transform={`translate(${x} 0)`} d="M-15 0L0 -16L15 0L0 16Z" fill={p.seat} stroke={p.seam} strokeWidth="2" />)}
      </> : <>
        <circle r="85" cy="3" fill="#915d50" opacity=".5" />
        <circle r="85" fill={rug === 'star' ? '#444771' : p.rug} stroke={p.trim} strokeDasharray="2 1" strokeWidth="4" />
        <circle r="78" stroke={rug === 'star' ? '#ffd299' : p.cloth} fill="none" strokeWidth="2" />
        {rug === 'star' ? <>
          <path d="M-38 -30L-12 12L20 -21L46 8L14 42" stroke="#fff1b9" fill="none" opacity=".6" />
          {[[-38,-30],[-12,12],[20,-21],[46,8],[14,42],[-45,28],[0,-51]].map(([x,y]) =>
            <path key={x} transform={`translate(${x} ${y}) scale(1.8)`} d={star} fill="#ffe3a0" />)}
        </> : range(36).map(i => <g key={i} transform={`rotate(${10 * i})`}>
          <path d="M-5 72Q0 55 5 72" stroke={p.cloth} fill="none" strokeWidth="2" />
          <circle cy="54" r="1.7" fill={p.cloth} />
        </g>)}
      </>}
    </g>}
  </g>;
}

function Bed({ p }: { p: Palette }) {
  return <g data-furniture="bed">
    <Block u={10} v={166} z={3} w={149} d={112} h={11} />
    <g transform={`${at(15, 280, 65)} ${left}`}>
      <rect width="116" height="62" rx="10" fill="#ab694d" />
      <rect x="3" y="2" width="110" height="54" rx="8" fill={p.cloth} stroke="#ffddb3" strokeWidth="3" />
      {range(6).map(i => <circle key={i} cx={13 + i * 18} cy="17" r="2" fill={p.deep} />)}
    </g>
    <Block u={16} v={166} z={14} w={143} d={112} h={21} colors={ivory} round={5} />
    <Block u={64} v={164} z={15} w={98} d={116} h={24} colors={[p.cloth, p.deep, p.deep]} round={5} />
    <g transform={`${at(16, 166, 40)} ${floor}`}>
      {[2, 57].map(v => <g key={v} transform={`translate(3 ${v})`}>
        <rect x="3" y="4" width="41" height="53" rx="9" fill="#8b5347" opacity=".32" />
        <path d="M0 0Q20 4 39 0Q35 23 41 51Q22 49 0 52Q4 26 0 0Z" fill="#fff9ed" stroke="#e6c2ab" strokeWidth="2" />
        <path d="M4 5L11 12M35 45L28 38M4 46L9 40" stroke="#edcebb" strokeWidth="2" />
      </g>)}
      {range(5).map(i => <g key={i} transform={`translate(${71 + i * 16} 0)`}>
        <path d="M0 0V111" stroke="#fff2d8" opacity=".43" strokeWidth="2" />
        {range(5).map(j => <path key={j} d={star} transform={`translate(8 ${11 + j * 21}) scale(.7)`} fill="#fff4cc" opacity=".8" />)}
      </g>)}
      <rect x="44" y="-3" width="23" height="119" rx="6" fill="#fff3dc" stroke="#e6baa0" strokeWidth="2" />
      <path d="M61 0V112" stroke={p.cloth} strokeDasharray="4 3" strokeWidth="2" />
    </g>
    <g transform={`${at(63, 280, 39)} ${right}`}>
      <rect width="19" height="25" rx="4" fill="#efd6bd" />
      <path d="M19 17H96" stroke="#ffd7b6" strokeWidth="2" strokeDasharray="5 3" />
    </g>
  </g>;
}

function Shelf({ p }: { p: Palette }) {
  const colors = [p.deep, '#ffce80', p.cloth, '#add2bd', '#f8e1bc', '#75819b', '#939e76'];
  return <g data-furniture="bookshelf">
    <Block u={4} v={18} z={0} w={34} d={94} h={117} />
    <g transform={`${at(39, 112, 117)} ${left}`}>
      <rect width="94" height="117" fill="#965d46" />
      {range(3).map(row => <g key={row} transform={`translate(5 ${row * 31 + 4})`}>
        <rect width="84" height="27" fill="#623f35" />
        {range(row === 1 ? 7 : 11).map(i => {
          const h = 16 + (i * 7 + row * 5) % 10;
          return <g key={i} transform={`translate(${2 + 7 * i} ${27 - h})`}>
            <rect width="6.4" height={h} rx="1" fill={colors[(i + row * 3) % colors.length]} />
            <path d={`M1 4H5M1 ${h - 3}H5`} stroke="#fff0c6" />
          </g>;
        })}
        {row === 1 && <g><rect x="53" y="10" width="28" height="17" rx="2" fill={p.trim} /><rect x="62" y="14" width="10" height="3" rx="1" fill={p.deep} /></g>}
        <path d="M-3 28H86" stroke="#efbc89" strokeWidth="2" />
      </g>)}
      {[5,48].map(x => <g key={x}><rect x={x} y="97" width="41" height="17" rx="2" fill="#cd8d63" /><circle cx={x + 20} cy="105" r="2" fill="#ffe3a0" /></g>)}
    </g>
    <Block u={2} v={16} z={117} w={39} d={99} h={5} />
    <g transform={at(22, 55, 133)}>
      <circle r="12" fill="#f7e7c9" stroke={p.deep} strokeWidth="3" />
      <path d="M-5 -4L0 0L5 -6" stroke="#74483e" strokeWidth="2" fill="none" />
    </g>
  </g>;
}

function Lamp({ desk, on, glow }: { desk?: boolean; on: boolean; glow: string }) {
  return <g transform={desk ? `${at(65, 30, 49)} scale(.43)` : at(278, 26)} data-furniture={desk ? undefined : 'lamp'}>
    <ellipse rx="18" ry="8" fill="#70483e" /><ellipse cy="-3" rx="17" ry="7" fill="#c78c57" />
    <path d="M0 -4V-99" stroke="#85543b" strokeWidth="6" /><path d="M1 -4V-94" stroke="#ffdc99" strokeWidth="2" />
    {on && <><circle cy="-91" r="91" fill={glow} /><path d="M-22 -84L-47 0Q0 23 39 0L22 -84Z" fill="#ffda81" opacity=".16" /></>}
    <circle cy="-121" r="5" fill="#bc8654" />
    <path d="M-16 -119Q0 -126 16 -119L28 -84H-28Z" fill={on ? '#ffdc8e' : '#efd2b2'} stroke="#ba7d50" />
    {[-2,-1,0,1,2].map(x => <path key={x} d={`M${x * 6} -119L${x * 11} -84`} stroke="#fff8dc" opacity=".8" strokeWidth="2" />)}
    <ellipse cy="-84" rx="28" ry="7" fill={on ? '#fffacc' : '#c39172'} stroke="#af744e" />
    <path d="M16 -80V-62" stroke="#956433" /><circle cx="16" cy="-62" r="3" fill="#e8ad5c" />
  </g>;
}

function Desk({ on, glow }: { on: boolean; glow: string }) {
  return <g data-furniture="desk">
    {[55,133].flatMap(u => [12,50].map(v => <Block key={u + '-' + v} u={u} v={v} z={0} w={6} d={6} h={43} />))}
    <Block u={107} v={12} z={6} w={32} d={45} h={36} />
    <g transform={`${at(107, 58, 42)} ${right}`}>
      {[1,18].map(y => <g key={y}><rect y={y} width="32" height="16" fill="#e5ac75" stroke="#a0684f" /><path d={`M12 ${y + 7}h9`} stroke="#92593a" strokeWidth="3" strokeLinecap="round" /></g>)}
    </g>
    <Block u={49} v={7} z={42} w={96} d={55} h={7} />
    <g transform={`${at(83, 29, 50)} ${floor} rotate(-10)`}>
      <rect width="37" height="26" rx="2" fill="#905e52" />
      <path d="M1 0Q11 -4 18 0Q27 -4 36 0V23Q26 20 18 24Q9 21 1 23Z" fill="#fff4dd" />
      <path d="M18 0V24M4 5H14M4 9H13M4 13H15M21 7H33M21 11H32" stroke="#c29985" />
      <path d="M28 2L33 22" stroke="#537a76" strokeWidth="2" />
    </g>
    <Lamp desk on={on} glow={glow} />
    <g transform={at(128, 22, 49)}>
      <path d="M-3 -7L-6 -25M0 -7L3 -24M2 -7L7 -22" stroke="#914d41" strokeWidth="2" />
      <path d="M-7 -14H7L5 0Q0 3 -5 0Z" fill="#698e8c" />
    </g>
  </g>;
}

function Sofa({ p, living }: { p: Palette; living: boolean }) {
  const colors = [p.seat, p.seam, p.seam];
  return <g data-furniture="sofa" transform={living ? 'translate(14 -19)' : undefined}>
    {[181,264].map(u => <Block key={u} u={u} v={107} z={0} w={9} d={8} h={10} />)}
    <Block u={173} v={57} z={7} w={109} d={62} h={16} colors={colors} round={5} />
    <Block u={173} v={53} z={16} w={109} d={17} h={42} colors={colors} round={7} />
    <g transform={`${at(173, 71, 58)} ${right}`}>
      {[2,55].map(x => <g key={x}>
        <rect x={x} width="51" height="38" rx="8" fill={p.seat} stroke={p.seam} strokeWidth="2" />
        <circle cx={x + 25} cy="15" r="2.4" fill={p.seam} />
        <path d={`M${x + 6} 5h39`} stroke="#fff9e7" opacity=".45" strokeLinecap="round" strokeWidth="2" />
      </g>)}
    </g>
    {[185,228].map(u => <Block key={u} u={u} v={71} z={20} w={42} d={49} h={10} colors={[p.seat, p.seat, p.seam]} round={4} />)}
    {[171,269].map(u => <Block key={u} u={u} v={62} z={11} w={15} d={59} h={28} colors={colors} round={6} />)}
    <g transform={`${at(269, 121, 39)} ${left}`}>
      <rect width="58" height="26" rx="5" fill={p.seat} opacity=".42" />
      <path d="M4 5H54M5 22H53" stroke={p.trim} strokeDasharray="2 2" opacity=".6" />
    </g>
    <g transform={`${at(195, 88, 42)} rotate(-15)`}>
      <rect x="-14" y="-14" width="28" height="28" rx="7" fill={p.rug} stroke={p.deep} />
      <path d={star} transform="scale(1.65)" fill={p.cloth} />
    </g>
    <g transform={at(232, 168)}>
      <ellipse rx="34" ry="15" fill="#6c4233" opacity=".2" />
      <path d="M-14 -21L-19 0M13 -21L18 0M0 -19V9" stroke="#955435" strokeWidth="5" strokeLinecap="round" />
      <ellipse cy="-21" rx="31" ry="16" fill="#a46448" />
      <ellipse cy="-25" rx="31" ry="16" fill="#f8d1a0" stroke="#fff2ce" strokeWidth="2" />
      <ellipse cy="-24" rx="12" ry="6" fill="#fff5e0" />
      <path d="M6 -33Q17 -36 7 -26" stroke="#fff4db" strokeWidth="3" fill="none" />
      <path d="M-8 -35H8L6 -25Q0 -21 -6 -25Z" fill="#fffbee" />
      <ellipse cy="-35" rx="7" ry="3" fill="#b77039" stroke="#fff0ca" strokeWidth="2" />
    </g>
  </g>;
}

function Plant() {
  return <g data-furniture="plant" transform={at(30, 141)}>
    <ellipse rx="24" ry="10" fill="#633d36" opacity=".22" />
    <path d="M-17 -27H17L12 -2Q0 6 -12 -2Z" fill="#fcdfba" stroke="#b57d61" />
    <path d="M-15 -16Q0 -6 15 -16" fill="none" stroke="#c6805d" strokeWidth="4" />
    <ellipse cy="-27" rx="17" ry="7" fill="#66433a" stroke="#fff3d3" strokeWidth="3" />
    {[-45,20,-12,52,-72,78,-21].map((a,i) => <g key={a} transform={`translate(0 -27) rotate(${a}) scale(${1 - i * 0.069})`}>
      <path d="M0 -15Q-20 -39 0 -68Q23 -40 0 -15" fill={['#467963','#759a5e','#9eba6e'][i % 3]} />
      <path d="M0 0V-57M0 -30L-7 -40M0 -36L8 -45" fill="none" stroke="#c4d58d" strokeWidth="1.5" />
    </g>)}
  </g>;
}

function Season({ decor, glow }: { decor: RoomIsoConfig['seasonalDecor']; glow: string }) {
  const month = new Date().getMonth() + 1;
  const season = decor !== 'auto' ? decor : month === 12 || month === 1 ? 'winter' : month === 2 ? 'festive'
    : month <= 5 ? 'spring' : month <= 8 ? 'summer' : 'autumn';
  if (season === 'none') return null;
  const winter = season === 'winter';
  const spring = season === 'spring';
  const autumn = season === 'autumn';
  return <g data-season={season}>
    {winter && <g transform={at(184, 263)}>
      <ellipse rx="28" ry="10" fill="#63333a" opacity=".2" />
      <path d="M-8 0V-26H8V0Z" fill="#ab6544" />
      {[0,17,32].map((z,i) => <g key={z} transform={`translate(0 ${-z}) scale(${1 - i * 0.17})`}>
        <path d="M-29 -12L0 -57L29 -12Q0 1 -29 -12Z" fill={['#316455','#427c63','#5c976b'][i]} />
        <path d="M-20 -23Q0 -10 20 -23" stroke="#ffe599" strokeWidth="2" fill="none" />
        <circle cx={i % 2 ? 9 : -9} cy="-20" r="4" fill="#e8654c" />
      </g>)}
      <path d={star} fill="#ffdf77" transform="translate(0 -74) scale(2)" />
    </g>}
    <g transform={`${at(0, 294, 155)} ${left}`}>
      {winter || season === 'festive' ? <>
        <path d="M0 0Q72 34 144 0Q212 34 288 0" stroke="#825043" fill="none" strokeWidth="2" />
        {range(winter ? 17 : 4).map(i => {
          const x = winter ? 8 + i * 17 : 32 + i * 72;
          const t = x % 144 / 144;
          return <g key={i} transform={`translate(${x} ${68 * t * (1 - t)})`}>
            <path d="M0 0V8" stroke="#78503e" strokeWidth="2" />
            {winter ? <><circle cy="9" r="16" fill={glow} /><circle cy="9" r="4" fill={['#ffefac','#e86755','#fffdcd'][i % 3]} /></> :
              <><ellipse cy="19" rx="13" ry="14" fill="#cf3c31" stroke="#912f2c" /><ellipse cy="19" rx="7" ry="14" fill="#f35839" stroke="#ffc461" />
                <path d="M-6 5H6M-6 33H6M0 35V46" stroke="#ffd375" strokeWidth="4" /></>}
          </g>;
        })}
      </> : <>
        <path d="M0 4Q43 52 150 6M26 21L60 49M89 25L111 41" stroke="#84513c" strokeWidth="3" fill="none" />
        {[[13,17],[28,29],[39,20],[51,41],[64,27],[78,22],[97,32],[110,18],[123,11],[141,9]].map(([x,y],i) =>
          <g key={x} transform={`translate(${x} ${y}) rotate(${i * 47})`}>
            {spring ? <>
              {range(5).map(j => <ellipse key={j} transform={`rotate(${j * 72})`} cy="-5" rx="4" ry="5" fill={i % 2 ? '#ffb1bc' : '#fff1ea'} />)}
              <circle r="2" fill="#db845b" />
            </> : autumn ? <path d="M0 10L-3 6L-11 1L-7 0L-10 -6L-4 -4L0 -14L4 -4L10 -6L7 0L11 1L3 6Z" fill={i % 2 ? '#d85a2d' : '#ed9933'} /> :
              <path d="M0 0Q-14 -9 0 -19Q16 -9 0 0" fill={i % 2 ? '#568e65' : '#a2be68'} />}
          </g>)}
        {!spring && <g transform="translate(31 27)">
          <path d="M0 0V75" stroke="#986747" />
          {autumn && <circle cy="33" r="36" fill={glow} />}
          <path d="M-13 39Q-12 9 0 15Q13 14 13 39Z" fill={autumn ? '#ffba53' : '#97d9dc'} stroke="#fff1c3" strokeWidth="2" />
          <circle cy="41" r="4" fill="#ffdf8c" />
          <path d="M0 53L10 79L-1 83L-7 55Z" fill={autumn ? '#bd543b' : '#528d9a'} />
        </g>}
      </>}
    </g>
  </g>;
}

export function RoomIsoSceneSvg({ layoutPreset, theme, phase, weatherKind, lampOn, ceilingLightOn, frameDataUrl, compact, isoConfig = {} }: RoomSceneSvgProps) {
  const id = 'iso' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const p = themes[theme] ?? themes.cream;
  const living = layoutPreset === 'iso_living';
  const { wallStyle = 'wainscot', floorStyle = 'plank', rugStyle = 'round', windowStyle = 'bay', seasonalDecor = 'auto' } = isoConfig;
  const hidden = new Set<RoomIsoFurnitureKey>(isoConfig.hiddenFurniture ?? (living ? ['bed'] : []));
  const motion = isoConfig.ambientMotion !== false;
  const glow = `url(#${id}glow)`;
  const night = phase === 'night';
  const sky = skies[phase];
  return <svg viewBox="0 0 720 540" aria-hidden="true" data-layout={layoutPreset} data-phase={phase}
    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}>
    <defs>
      <linearGradient id={id + 'sky'} x2="0" y2="1">
        {sky.map((color,i) => <stop key={i} offset={i / 2} stopColor={color} />)}
      </linearGradient>
      <radialGradient id={id + 'glow'}>
        <stop stopColor="#fffdc6" stopOpacity=".93" /><stop offset=".5" stopColor="#ffcf66" stopOpacity=".4" />
        <stop offset="1" stopColor="#ffb34a" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={id + 'shadow'}>
        <stop stopColor="#512c38" stopOpacity=".55" /><stop offset="1" stopColor="#522c37" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={id + 'paper'} x2=".25" y2="1">
        <stop stopColor={night ? '#23233e' : phase === 'dusk' ? '#e6a797' : p.shade} />
        <stop offset="1" stopColor={night ? '#52537b' : p.trim} />
      </linearGradient>
    </defs>
    <rect width="720" height="540" fill={`url(#${id}paper)`} />
    {range(compact ? 9 : 28).map(i => <path key={i} d={star} transform={`translate(${(i * 137 + 32) % 720} ${(i * 57 + 14) % 490}) scale(${0.5 + i % 4 * 0.23})`} fill="#fffee1" opacity=".65" />)}
    <ellipse cx="360" cy="407" rx="354" ry="129" fill={`url(#${id}shadow)`} />
    <Block u={-12} v={-12} z={-19} w={316} d={316} h={18} />
    <Block u={-12} v={-12} z={-7} w={316} d={316} h={5} colors={['#ffe2b4','#ecb37e','#c2855f']} />
    <Block u={-11} v={0} z={0} w={11} d={300} h={163} colors={[p.trim, '#cc906d', p.shade]} />
    <Block u={-11} v={-11} z={0} w={311} d={11} h={163} colors={[p.trim, p.shade, '#b7775e']} />
    <Wall style={wallStyle} side={false} p={p} />
    <Wall style={wallStyle} side p={p} />
    <Flooring id={id} style={floorStyle} rug={rugStyle} p={p} />
    <WindowView id={id} style={windowStyle} phase={phase} weather={weatherKind} motion={motion} compact={compact} />
    <ArtPrint photo={frameDataUrl} />
    {!night && weatherKind === 'clear' && <g transform={`${at(147, 0)} ${floor}`} fill="#ffface" opacity=".28">
      <path d="M0 0H55L7 172H-48ZM61 0H120L72 172H13Z" />
    </g>}
    {([[24,66,55,23,'bookshelf'],[98,42,66,29,'desk'],[84,224,103,53,'bed'],[225,living ? 58 : 97,85,36,'sofa']] as const).map(([u,v,w,h,key]) =>
      !hidden.has(key) && <ellipse key={key} transform={at(u,v)} rx={w} ry={h} fill={`url(#${id}shadow)`} />)}
    {!hidden.has('bookshelf') && <Shelf p={p} />}
    {!hidden.has('desk') && <Desk on={lampOn} glow={glow} />}
    {!hidden.has('plant') && <Plant />}
    {!hidden.has('lamp') && <Lamp on={lampOn} glow={glow} />}
    {!hidden.has('bed') && <Bed p={p} />}
    {!hidden.has('sofa') && <Sofa p={p} living={living} />}
    {(night || phase === 'dusk') && <path d="M360 18L630 174V362L360 517L90 362V174Z"
      fill={night ? '#292650' : '#ed8050'} opacity={ceilingLightOn ? .04 : night ? lampOn ? 0.2 : 0.44 : 0.13} />}
    {lampOn && !hidden.has('lamp') && <circle transform={at(278, 26, 89)} r="98" fill={glow} opacity=".56" />}
    <Season decor={seasonalDecor} glow={glow} />
  </svg>;
}
