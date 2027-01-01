/**
 * 2.5D 手账温馨小房间矢量场景组件（纯 SVG 分层，零外部大图依赖、零后台 GPU 空转）。
 * 同时支持完整「小房间」页签与「此刻」迷你橱窗复用，实时响应主题、昼夜天色、雨雪天气、暖灯与墙上挂画。
 */
import { useState, type ReactNode } from 'react';
import { Camera } from 'lucide-react';
import { anchorPercent, cameraFrame, dioramaHomeView, homeView, isDiorama, radians, roomComposition } from '../../../room/diorama.ts';
import { RoomDioramaSvg } from './dioramaSvg/RoomDioramaSvg';
import type { AimMode, RoomHit } from './diorama/placement';
import type { RoomBurst } from './diorama/effects';
import type { CaptureRef } from './diorama/photo';
import type { RoomLiveSync, RoomObject } from '../../../room/types.ts';
import { Room3dDiorama, type RoomViewAngle } from './Room3dDiorama';
import { RoomIsoSceneSvg, RoomPrecipitation } from './RoomIsoSceneSvg';
import type { RoomIsoConfig, RoomLayoutPreset, RoomTheme, RoomTimePhase, RoomWeatherKind } from '../../api/types';

interface ThemePalette {
  wallMain: string;
  wallSide: string;
  wallTrim: string;
  floorBase: string;
  floorLine: string;
  rugFill: string;
  rugEdge: string;
  woodDark: string;
  woodLight: string;
  bedSheet: string;
  bedBlanket: string;
  bedPillow: string;
  sofaMain: string;
  sofaShade: string;
  curtain: string;
  accent: string;
  stroke: string;
}

const PALETTES: Record<RoomTheme, ThemePalette> = {
  cream: {
    wallMain: '#FAF4E8',
    wallSide: '#F1E7D6',
    wallTrim: '#E2D3BC',
    floorBase: '#DEC4A2',
    floorLine: '#CCA982',
    rugFill: '#F4E5CE',
    rugEdge: '#D7A97C',
    woodDark: '#9A6F4D',
    woodLight: '#C5966B',
    bedSheet: '#FFFDF8',
    bedBlanket: '#DFB695',
    bedPillow: '#FFF7EC',
    sofaMain: '#E8C5A8',
    sofaShade: '#D2A683',
    curtain: '#F7EFE1',
    accent: '#C97B63',
    stroke: '#6E5340',
  },
  starlight: {
    wallMain: '#EFEBF7',
    wallSide: '#E2DBEE',
    wallTrim: '#CBC0DF',
    floorBase: '#C8B8CF',
    floorLine: '#B09DBB',
    rugFill: '#E5DCF4',
    rugEdge: '#A992CC',
    woodDark: '#6A5B82',
    woodLight: '#8E7BA8',
    bedSheet: '#FAF8FF',
    bedBlanket: '#B9A6DB',
    bedPillow: '#F3EEFF',
    sofaMain: '#CBBBE5',
    sofaShade: '#A994CA',
    curtain: '#EAE3F8',
    accent: '#7E6BC4',
    stroke: '#4E4166',
  },
  sea: {
    wallMain: '#EFF7FA',
    wallSide: '#DFEEF5',
    wallTrim: '#C5DCE8',
    floorBase: '#D9CBB7',
    floorLine: '#C2B198',
    rugFill: '#DDEFF6',
    rugEdge: '#8EBED4',
    woodDark: '#6D8899',
    woodLight: '#97B3C4',
    bedSheet: '#FAFDFF',
    bedBlanket: '#9CC7DC',
    bedPillow: '#EEF8FC',
    sofaMain: '#B9D9E8',
    sofaShade: '#91B9CD',
    curtain: '#E8F4FA',
    accent: '#4F91B2',
    stroke: '#455C6B',
  },
};

function skyColors(phase: RoomTimePhase): [string, string] {
  switch (phase) {
    case 'morning':
      return ['#9ED4F2', '#FFE1BA'];
    case 'day':
      return ['#85C7EE', '#D9F1FF'];
    case 'dusk':
      return ['#7A78B8', '#F7B08E'];
    case 'night':
    default:
      return ['#1E2747', '#3C4775'];
  }
}

export interface RoomSceneSvgProps {
  roomDate?: string;
  live?: RoomLiveSync;
  burst?: RoomBurst;
  captureRef?: CaptureRef;
  onCapture?: (capture: CaptureRef) => void;
  capturing?: boolean;
  objects3d?: RoomObject[];
  objectImages?: Record<string, string>;
  builtinTexture?: (ref: string) => string | undefined;
  aiming?: AimMode;
  interactions?: { hasFrame: boolean; wardrobe: boolean; dining: boolean; current?: string; spots: string[] };
  onPick3d?: (hit: RoomHit) => void;
  onCancelAim?: () => void;
  onFallback3d?: () => void;
  onContext3d?: (lost: boolean) => void;
  onSwitch3d?: (enabled: boolean) => void;
  switching3d?: boolean;
  theme: RoomTheme;
  layoutPreset?: RoomLayoutPreset;
  isoConfig?: RoomIsoConfig;
  phase: RoomTimePhase;
  weatherKind: RoomWeatherKind;
  lampOn: boolean;
  ceilingLightOn?: boolean;
  spotRay?: { current: ((x: number, y: number) => RoomHit | undefined) | null };
  frameDataUrl?: string;
  customBgDataUrl?: string;
  compact?: boolean;
  enable3d?: boolean;
  neighborhoodEnabled?: boolean;
  disableOrbit?: boolean;
  paused?: boolean;
  children?: (project: RoomProjector, live3d?: boolean) => ReactNode;
}

type Point = { pos3d?: [number, number, number]; x: number; y: number; scale: number };
export type RoomProjector = (point: Point, key?: string) => Point;
const identity: RoomProjector = point => point;

// 已手调的点位保留用户坐标。旋转时按该点与默认位置的偏移跟随对应物体。
export function projector(props: RoomSceneSvgProps, view: RoomViewAngle, svg: boolean): RoomProjector {
  const lounge = props.layoutPreset === 'diorama_lounge';
  const terrace = props.layoutPreset === 'diorama_terrace';
  const tatami = props.layoutPreset === 'diorama_tatami';
  const living = tatami || terrace || lounge || props.layoutPreset === 'diorama_living';
  const { size, plan: { anchors } } = roomComposition(props.layoutPreset, props.isoConfig);
  const angle = svg ? dioramaHomeView(props.isoConfig) : view;
  const frame = cameraFrame(angle, size, svg ? 4 / 3 : view.aspect);
  const zoom = angle.zoom;
  const home = cameraFrame(homeView, size, 4 / 3);
  const pitch = homeView.pitch * radians;
  const yaw = homeView.yaw * radians;
  return (point, key) => {
    if (point.pos3d) {
      const [x, y] = frame.project(point.pos3d);
      return { x, y, scale: point.scale * zoom };
    }
    if (key && Object.hasOwn(anchors, key)) {
      const [ox, oy] = anchorPercent(living, key, lounge, terrace, tatami);
      const [px, py] = frame.project(anchors[key]);
      return { x: px + (point.x - ox) * zoom, y: py + (point.y - oy) * zoom, scale: point.scale * zoom };
    }
    // 自定义贴纸没有空间坐标，按默认镜头下的地面交点反投影。
    const side = (point.x - 50) * home.width / 100;
    const depth = ((point.y - 50) * home.height / 100 - home.center * Math.cos(pitch)) / Math.sin(pitch);
    const [x, y] = frame.project([depth * Math.sin(yaw) + side * Math.cos(yaw), 0,
      depth * Math.cos(yaw) - side * Math.sin(yaw)]);
    return { x, y, scale: point.scale * zoom };
  };
}

function DioramaScene(props: RoomSceneSvgProps) {
  const [failed, setFailed] = useState(false);
  const [lost, setLost] = useState(false);
  const [retry, setRetry] = useState(0);
  const [view, setView] = useState<RoomViewAngle>(() => dioramaHomeView(props.isoConfig));
  const svg = failed || lost || props.enable3d === false;
  return <>
    {!failed && props.enable3d !== false && (
      <Room3dDiorama key={retry} {...props} interactiveDisabled={props.disableOrbit || lost} onFallback={() => { setFailed(true); props.onFallback3d?.(); }}
        onContextChange={value => { setLost(value); props.onContext3d?.(value); }} onViewChange={setView} />
    )}
    {svg && <RoomDioramaSvg {...props} />}
    {svg && !props.compact && !props.disableOrbit && <div className="cw-room-3d-tools is-light">
      <span>{failed || lost ? '设备自动轻画模式' : '2.5D 同款轻画'}</span>
      {props.onSwitch3d && <button type="button" disabled={props.switching3d}
        onClick={() => {
          if (failed || lost) {
            setFailed(false);
            setLost(false);
            props.onContext3d?.(false);
            setView(dioramaHomeView(props.isoConfig));
            setRetry(n => n + 1);
          } else props.onSwitch3d?.(true);
        }}>{failed || lost ? '重试真 3D' : '切回真 3D'}</button>}
      {props.captureRef && props.onCapture && <button type="button" className="cw-room-shutter"
        disabled={props.capturing} title="拍进时光相册" aria-label="拍进时光相册"
        onClick={() => props.onCapture?.(props.captureRef!)}><Camera size={15} /></button>}
    </div>}
    {props.children?.(projector(props, view, svg), !svg)}
  </>;
}

export function RoomSceneSvg(props: RoomSceneSvgProps) {
  if (isDiorama(props.layoutPreset) && !props.customBgDataUrl)
    return <DioramaScene key={props.layoutPreset + String(props.enable3d !== false)} {...props} />;
  return <><FlatScene {...props} />
    {props.ceilingLightOn && <div aria-hidden="true" className="cw-room-ceiling-glow" />}
    {props.children?.(identity)}</>;
}

function FlatScene({
  theme,
  layoutPreset = 'bedroom',
  isoConfig,
  phase,
  weatherKind,
  lampOn,
  ceilingLightOn,
  roomDate,
  frameDataUrl,
  customBgDataUrl,
  compact = false,
}: RoomSceneSvgProps) {
  const p = PALETTES[theme] ?? PALETTES.cream;
  const [skyTop, skyBottom] = skyColors(phase);
  const isNight = phase === 'night';
  const isDusk = phase === 'dusk';
  const uid = `${compact ? 'mini' : 'full'}-${layoutPreset}`;

  if (customBgDataUrl) {
    return (
      <div
        style={{
          position: 'absolute',
          inset: 0,
          overflow: 'hidden',
        }}
      >
        <img
          src={customBgDataUrl}
          alt="自定义小房间底图"
          style={{
            width: '100%',
            height: '100%',
            maxWidth: 'none',
            maxHeight: 'none',
            objectFit: 'cover',
            objectPosition: 'center center',
            borderRadius: 0,
            boxShadow: 'none',
            display: 'block',
            filter: ceilingLightOn ? 'brightness(1.12) saturate(1.08)' : isNight ? 'brightness(0.76) saturate(0.95)' : isDusk ? 'sepia(0.12) saturate(1.06)' : undefined,
            transition: 'filter 0.6s ease',
          }}
        />
        {isoConfig?.ambientMotion !== false && (weatherKind === 'rain' || weatherKind === 'snow') && (
          <svg viewBox="0 0 960 540" aria-hidden="true" preserveAspectRatio="none"
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', opacity: 0.52 }}>
            <RoomPrecipitation weather={weatherKind} motion width={960} height={540} compact={compact} />
          </svg>
        )}
        {lampOn && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              background: 'radial-gradient(circle at 18% 52%, rgba(255, 220, 145, 0.32), rgba(255, 200, 120, 0.08) 42%, transparent 72%)',
            }}
          />
        )}
      </div>
    );
  }

  if (layoutPreset === 'iso_bedroom' || layoutPreset === 'iso_living') {
    return <RoomIsoSceneSvg {...{ theme, layoutPreset, isoConfig, phase, weatherKind, lampOn, ceilingLightOn, roomDate, frameDataUrl, compact }} />;
  }

  return (
    <svg
      viewBox="0 0 960 540"
      preserveAspectRatio="xMidYMid slice"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        display: 'block',
      }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={skyTop} />
          <stop offset="100%" stopColor={skyBottom} />
        </linearGradient>
        <linearGradient id={`floor-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={p.floorBase} />
          <stop offset="100%" stopColor={p.floorLine} />
        </linearGradient>
        <radialGradient id={`lamp-glow-${uid}`} cx="14%" cy="50%" r="48%">
          <stop offset="0%" stopColor="#FFE096" stopOpacity={isNight ? '0.52' : '0.32'} />
          <stop offset="48%" stopColor="#FFD27A" stopOpacity={isNight ? '0.18' : '0.09'} />
          <stop offset="100%" stopColor="#FFD27A" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`win-clip-${uid}`}>
          <rect x="115" y="48" width="236" height="196" rx="10" />
        </clipPath>
        <clipPath id={`frame-clip-${uid}`}>
          <rect x="598" y="66" width="114" height="114" rx="6" />
        </clipPath>
      </defs>

      {/* 1. 房间墙面与木地板（温暖 2.5D 透视层次） */}
      <rect x="0" y="0" width="960" height="334" fill={p.wallMain} />
      <polygon points="0,0 74,0 74,334 0,390" fill={p.wallSide} />
      <polygon points="886,0 960,0 960,390 886,334" fill={p.wallSide} />
      {/* 墙裙与踢脚线 */}
      <rect x="74" y="256" width="812" height="78" fill={p.wallSide} opacity="0.55" />
      <line x1="74" y1="256" x2="886" y2="256" stroke={p.wallTrim} strokeWidth="3" />
      <rect x="74" y="322" width="812" height="14" fill={p.wallTrim} />

      {/* 木地板与木纹接缝 */}
      <polygon points="0,390 74,334 886,334 960,390 960,540 0,540" fill={`url(#floor-${uid})`} />
      <g stroke={p.floorLine} strokeWidth="1.5" opacity="0.65">
        <line x1="20" y1="380" x2="940" y2="380" />
        <line x1="0" y1="422" x2="960" y2="422" />
        <line x1="0" y1="468" x2="960" y2="468" />
        <line x1="0" y1="514" x2="960" y2="514" />
        <line x1="220" y1="334" x2="130" y2="540" />
        <line x1="410" y1="334" x2="385" y2="540" />
        <line x1="600" y1="334" x2="645" y2="540" />
        <line x1="770" y1="334" x2="875" y2="540" />
      </g>

      {/* 2. 左墙大落地窗 + 实时天色与雨雪（blank 留白画布省略实体窗框，保留纯净柔和空间） */}
      {layoutPreset !== 'blank' && (
        <g>
          <rect x="106" y="40" width="254" height="214" rx="14" fill="#FFFFFF" stroke={p.woodDark} strokeWidth="4" />
          <g clipPath={`url(#win-clip-${uid})`}>
            <rect x="115" y="48" width="236" height="196" fill={`url(#sky-${uid})`} />
            {/* 太阳 / 弯月 / 星星 */}
            {phase === 'morning' && <circle cx="176" cy="112" r="24" fill="#FFF3C4" opacity="0.95" />}
            {phase === 'day' && <circle cx="294" cy="94" r="20" fill="#FFF8D6" opacity="0.92" />}
            {phase === 'dusk' && <circle cx="232" cy="186" r="30" fill="#FFD39E" opacity="0.92" />}
            {isNight && (
              <g>
                <path d="M294,82 A20,20 0 1,1 274,106 A15,15 0 1,0 294,82 Z" fill="#FFF4C2" />
                <path d="M162,82 L165,90 L173,93 L165,96 L162,104 L159,96 L151,93 L159,90 Z" fill="#FFF7D9" opacity="0.95" />
                <circle cx="204" cy="78" r="2.2" fill="#FFF7D9" />
                <circle cx="242" cy="112" r="1.8" fill="#FFF7D9" />
                <circle cx="144" cy="138" r="1.6" fill="#E3D9FF" />
                <circle cx="322" cy="132" r="2" fill="#E3D9FF" />
              </g>
            )}
            {/* 远山与柔软云朵 */}
            <path d="M115,214 Q175,180 236,204 T355,198 L355,248 L115,248 Z" fill={isNight ? '#2B355A' : '#A9C4D4'} opacity="0.52" />
            {(weatherKind === 'cloudy' || phase === 'day' || phase === 'morning') && (
              <g fill="#FFFFFF" opacity={weatherKind === 'cloudy' ? '0.86' : '0.68'}>
                <ellipse cx="182" cy="134" rx="34" ry="13" />
                <ellipse cx="204" cy="128" rx="22" ry="12" />
                <ellipse cx="288" cy="150" rx="36" ry="12" />
              </g>
            )}
            {/* 实时雨丝 */}
            {weatherKind === 'rain' && (
              <g stroke="#D9EEFF" strokeWidth="1.8" strokeLinecap="round" opacity="0.78">
                <line x1="145" y1="70" x2="136" y2="108" />
                <line x1="185" y1="88" x2="176" y2="128" />
                <line x1="226" y1="64" x2="217" y2="104" />
                <line x1="268" y1="92" x2="259" y2="132" />
                <line x1="312" y1="74" x2="303" y2="112" />
                <line x1="164" y1="150" x2="155" y2="192" />
                <line x1="244" y1="146" x2="235" y2="188" />
                <line x1="302" y1="158" x2="293" y2="198" />
              </g>
            )}
            {/* 实时飘雪 */}
            {weatherKind === 'snow' && (
              <g fill="#FFFFFF" opacity="0.9">
                <circle cx="152" cy="96" r="3" />
                <circle cx="196" cy="130" r="2.5" />
                <circle cx="238" cy="86" r="3.2" />
                <circle cx="282" cy="144" r="2.6" />
                <circle cx="316" cy="108" r="3" />
                <circle cx="174" cy="182" r="2.8" />
                <circle cx="256" cy="192" r="2.4" />
              </g>
            )}
          </g>
          {/* 窗格木条与柔帘 */}
          <line x1="233" y1="48" x2="233" y2="244" stroke={p.woodDark} strokeWidth="3.5" />
          <line x1="115" y1="148" x2="351" y2="148" stroke={p.woodDark} strokeWidth="3" />
          <path d="M104,40 Q138,108 118,248 L96,248 L96,40 Z" fill={p.curtain} stroke={p.wallTrim} strokeWidth="2" />
          <path d="M362,40 Q328,108 348,248 L370,248 L370,40 Z" fill={p.curtain} stroke={p.wallTrim} strokeWidth="2" />
          <rect x="92" y="34" width="282" height="10" rx="5" fill={p.woodDark} />
          {/* 窗台小绿植 */}
          <rect x="296" y="226" width="28" height="22" rx="5" fill={p.accent} />
          <path d="M310,226 C298,214 294,204 304,204 C308,204 310,214 310,226 Z" fill="#77A87B" />
          <path d="M310,226 C322,212 328,202 318,202 C313,202 310,213 310,226 Z" fill="#639668" />
        </g>
      )}

      {/* 3. 中墙软木便利贴板（bedroom / living 显示） */}
      {layoutPreset !== 'blank' && (
        <g>
          <rect x="404" y="88" width="128" height="114" rx="10" fill="#DFB889" stroke={p.woodDark} strokeWidth="4" />
          <rect x="418" y="102" width="38" height="36" rx="3" fill="#FFF7C8" transform="rotate(-4 437 120)" />
          <rect x="466" y="106" width="44" height="38" rx="3" fill="#FFE3EA" transform="rotate(3 488 125)" />
          <rect x="434" y="148" width="52" height="36" rx="3" fill="#E3F4EC" transform="rotate(-2 460 166)" />
          <circle cx="437" cy="106" r="3" fill={p.accent} />
          <circle cx="488" cy="110" r="3" fill={p.accent} />
          <circle cx="460" cy="152" r="3" fill={p.accent} />
        </g>
      )}

      {/* 4. 墙上实景挂画相框（所有户型壳均支持挂画） */}
      <rect x="588" y="56" width="134" height="134" rx="10" fill={p.woodLight} stroke={p.woodDark} strokeWidth="4" />
      <rect x="598" y="66" width="114" height="114" rx="6" fill="#FFFDF9" />
      {frameDataUrl ? (
        <image
          href={frameDataUrl}
          x="598"
          y="66"
          width="114"
          height="114"
          preserveAspectRatio="xMidYMid slice"
          clipPath={`url(#frame-clip-${uid})`}
        />
      ) : (
        <g clipPath={`url(#frame-clip-${uid})`}>
          <rect x="598" y="66" width="114" height="114" fill={p.wallSide} />
          <circle cx="655" cy="114" r="24" fill={p.accent} opacity="0.22" />
          <path d="M655,96 L660,110 L674,115 L660,120 L655,134 L650,120 L636,115 L650,110 Z" fill={p.accent} opacity="0.72" />
        </g>
      )}

      {/* 5. 柔和椭圆形地毯（blank 留白画布省略，给用户完全自由的地面） */}
      {layoutPreset !== 'blank' && (
        <ellipse cx="472" cy="450" rx="224" ry="58" fill={p.rugFill} stroke={p.rugEdge} strokeWidth="4" strokeDasharray="10 6" />
      )}

      {/* 6~9. 户型差异化家具层：bedroom=完整卧室，living=留白书房/客厅极简书柜与落地灯，blank=零固定家具 */}
      {layoutPreset === 'bedroom' && (
        <>
          {/* 左侧靠窗书桌 */}
          <g>
            <rect x="92" y="316" width="16" height="106" rx="5" fill={p.woodDark} />
            <rect x="292" y="316" width="16" height="106" rx="5" fill={p.woodDark} />
            <rect x="78" y="302" width="246" height="24" rx="8" fill={p.woodLight} stroke={p.woodDark} strokeWidth="3" />
            <polygon points="154,264 218,264 224,302 148,302" fill="#E8ECF2" stroke={p.stroke} strokeWidth="2.5" />
            <polygon points="160,270 212,270 216,296 156,296" fill={isNight ? '#90B8F8' : '#C8E0F8'} opacity="0.85" />
            <rect x="234" y="286" width="46" height="18" rx="3" fill="#FFFDF6" stroke={p.woodDark} strokeWidth="2" />
            <line x1="257" y1="286" x2="257" y2="304" stroke={p.woodDark} strokeWidth="1.5" />
            <rect x="286" y="284" width="16" height="18" rx="4" fill={p.accent} />
            <rect x="108" y="294" width="26" height="8" rx="4" fill={p.woodDark} />
            <line x1="121" y1="262" x2="121" y2="294" stroke={p.woodDark} strokeWidth="4" />
            <polygon
              points="100,264 142,264 134,238 108,238"
              fill={lampOn ? '#FFE39E' : '#EFE7DA'}
              stroke={p.woodDark}
              strokeWidth="2.5"
            />
          </g>

          {/* 中央软糯懒人沙发 */}
          <g>
            <ellipse cx="472" cy="400" rx="88" ry="44" fill={p.sofaShade} />
            <ellipse cx="472" cy="382" rx="82" ry="38" fill={p.sofaMain} stroke={p.woodDark} strokeWidth="2.8" />
            <ellipse cx="448" cy="368" rx="22" ry="14" fill="#FFF8EE" stroke={p.woodDark} strokeWidth="2" transform="rotate(-12 448 368)" />
          </g>

          {/* 右侧蓬松单人软床 */}
          <g>
            <rect x="656" y="274" width="164" height="76" rx="14" fill={p.woodLight} stroke={p.woodDark} strokeWidth="3.5" />
            <rect x="646" y="330" width="186" height="92" rx="16" fill={p.bedSheet} stroke={p.woodDark} strokeWidth="3" />
            <rect x="646" y="362" width="186" height="62" rx="14" fill={p.bedBlanket} stroke={p.woodDark} strokeWidth="2.8" />
            <rect x="674" y="312" width="60" height="30" rx="12" fill={p.bedPillow} stroke={p.woodDark} strokeWidth="2.2" />
            <rect x="744" y="314" width="54" height="28" rx="12" fill={p.bedPillow} stroke={p.woodDark} strokeWidth="2.2" />
          </g>

          {/* 右墙简约木衣架 */}
          <g>
            <line x1="836" y1="204" x2="836" y2="338" stroke={p.woodDark} strokeWidth="4.5" strokeLinecap="round" />
            <line x1="896" y1="204" x2="896" y2="338" stroke={p.woodDark} strokeWidth="4.5" strokeLinecap="round" />
            <line x1="826" y1="212" x2="906" y2="212" stroke={p.woodDark} strokeWidth="5" strokeLinecap="round" />
            <path d="M846,222 L862,216 L878,222 L874,274 L850,274 Z" fill={p.accent} opacity="0.82" stroke={p.stroke} strokeWidth="1.8" />
            <path d="M866,224 L880,218 L894,224 L890,268 L870,268 Z" fill={p.bedBlanket} stroke={p.stroke} strokeWidth="1.8" />
          </g>
        </>
      )}

      {layoutPreset === 'living' && (
        <>
          {/* 左侧极简暖光落地灯 */}
          <g>
            <ellipse cx="122" cy="368" rx="22" ry="7" fill={p.woodDark} />
            <line x1="122" y1="230" x2="122" y2="366" stroke={p.woodDark} strokeWidth="5" strokeLinecap="round" />
            <polygon
              points="96,236 148,236 138,200 106,200"
              fill={lampOn ? '#FFE39E' : '#EFE7DA'}
              stroke={p.woodDark}
              strokeWidth="2.8"
            />
          </g>
          {/* 右侧简约原木矮书柜，中间留出大片自由装修空间 */}
          <g>
            <rect x="740" y="216" width="132" height="142" rx="10" fill={p.woodLight} stroke={p.woodDark} strokeWidth="3.5" />
            <rect x="752" y="232" width="108" height="34" rx="4" fill={p.wallMain} opacity="0.9" />
            <rect x="752" y="276" width="108" height="34" rx="4" fill={p.wallMain} opacity="0.9" />
            <rect x="752" y="320" width="108" height="28" rx="4" fill={p.wallMain} opacity="0.9" />
            {/* 书脊与小摆件装饰 */}
            <rect x="760" y="240" width="12" height="24" rx="2" fill={p.accent} />
            <rect x="774" y="244" width="10" height="20" rx="2" fill={p.sofaMain} />
            <rect x="786" y="238" width="13" height="26" rx="2" fill={p.bedBlanket} />
            <rect x="822" y="284" width="14" height="24" rx="2" fill={p.accent} opacity="0.8" />
            <rect x="838" y="288" width="12" height="20" rx="2" fill={p.woodDark} opacity="0.7" />
          </g>
        </>
      )}

      {/* 10. 昼夜环境柔光罩与暖灯氛围 */}
      {isNight && (
        <rect x="0" y="0" width="960" height="540" fill="#182040" opacity={ceilingLightOn ? .035 : .24} />
      )}
      {isDusk && (
        <rect x="0" y="0" width="960" height="540" fill="#F0986C" opacity={ceilingLightOn ? .035 : .1} />
      )}
      {lampOn && (
        <rect x="0" y="0" width="960" height="540" fill={`url(#lamp-glow-${uid})`} />
      )}
    </svg>
  );
}
