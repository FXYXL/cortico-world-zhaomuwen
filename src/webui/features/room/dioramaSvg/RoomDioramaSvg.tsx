import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { furnitureActions, hoverTip, placeTooltip } from '../diorama/interaction';
import { colors, propBurst, spectrum, symbols, type RoomBurst } from '../diorama/effects';
import { sample } from '../diorama/sky';
import { project, type Point } from './math';
import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import { liveSceneKey } from '../diorama/live';
import { Landscape } from './Landscape';
import { BackdropLayer } from './Backdrop';
import { Light, Materials } from './Materials';
import { canPick, rooms } from './rooms';
import { captureSvgPhoto } from './photo';

type Flash = { kind: RoomBurst['kind']; point: Point };

function Feedback({ kind, point }: Flash) {
  const falling = kind === 'snow' || kind === 'petal';
  const count = falling ? 14 : 7;
  return <svg className="cw-svg-feedback" aria-hidden="true" viewBox="0 0 800 600" preserveAspectRatio="none">
    <g transform={'translate(' + point.join(' ') + ')'}>
      {Array.from({ length: count }, (_, i) => {
        const dx = (i / (count - 1) - .5) * (falling ? 106 : kind === 'steam' ? 27 : 68);
        const dy = 31 + (i * 17) % 32;
        const color = kind === 'rainbow' ? spectrum[i % spectrum.length] : colors[kind];
        const style = { '--dx': dx + 'px', '--dy': (falling ? dy : -dy) + 'px', animationDelay: i % 4 * 42 + 'ms' } as CSSProperties;
        return <g key={i} transform={falling ? 'translate(' + dx * .7 + ' -42)' : undefined}>
          <g style={style} className="cw-svg-burst" fill={color}>
            {kind === 'steam' ? <path d="M0 5Q-4 1 0-3T0-11" stroke={color} strokeWidth="2.5" fill="none" strokeLinecap="round"/>
              : kind === 'firefly' ? <circle r="3"/> : <text textAnchor="middle" fontSize={12 + i % 3 * 2}
                stroke="#98494955" strokeWidth=".6">{kind === 'luck' && i % 2 ? '✦' : symbols[kind]}</text>}
          </g>
        </g>;
      })}
    </g>
  </svg>;
}

export function RoomDioramaSvg(props: RoomSceneSvgProps) {
  const id = 'cw' + useId().replace(/[^a-zA-Z0-9_-]/g, '') + '-';
  const canvas = useRef<SVGSVGElement>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const [flash, setFlash] = useState<Flash & { id: number }>();
  const serial = useRef(0);
  const play = (effect: Flash) => setFlash({ ...effect, id: ++serial.current });
  const previous = useRef(props.burst);
  const clicked = useRef<RoomBurst['pos']>(undefined);
  const leave = () => { if (tooltip.current) tooltip.current.hidden = true; };
  const scene = useMemo(() => rooms({
    ...props, onPick3d: props.onPick3d ? hit => latest.current.onPick3d?.(hit) : undefined,
  }, id, {
    leave,
    hover(e, hit) {
      const node = tooltip.current, svg = canvas.current;
      if (!node || !svg || e.pointerType !== 'mouse' || e.buttons || document.hidden) return leave();
      const tip = hoverTip(hit, latest.current);
      if (!tip) return leave();
      if (node.children[0].textContent !== tip[0]) node.children[0].textContent = tip[0];
      if (node.children[1].textContent !== tip[1]) node.children[1].textContent = tip[1];
      node.hidden = false;
      const rect = svg.getBoundingClientRect();
      placeTooltip(node, (e.clientX - rect.left) * svg.clientWidth / rect.width,
        (e.clientY - rect.top) * svg.clientHeight / rect.height, svg.clientWidth, svg.clientHeight);
    },
    click(e, hit) {
      leave();
      const current = latest.current;
      const rect = canvas.current?.getBoundingClientRect();
      if (rect?.width && rect.height && current.isoConfig?.ambientMotion !== false && !document.hidden) {
        const kind = hit.objectId ? propBurst(current.objects3d?.find(o => o.id === hit.objectId)?.model3d)
          : hit.liveAction === 'dining' ? 'steam' : furnitureActions[hit.furnitureKey ?? '']?.kind ?? 'star';
        clicked.current = hit.pos;
        play({ kind, point: [(e.clientX - rect.left) * 800 / rect.width, (e.clientY - rect.top) * 600 / rect.height] });
      }
      current.onPick3d?.(hit);
    },
  }), [id, props.layoutPreset, props.theme, props.phase, props.weatherKind, props.lampOn, props.ceilingLightOn,
    props.frameDataUrl, props.isoConfig, props.roomDate, props.objects3d, props.objectImages, props.compact, props.neighborhoodEnabled,
    props.paused, props.disableOrbit, props.aiming, !!props.onPick3d, liveSceneKey(props.live)]);
  const enabled = canPick(props);
  const animate = !props.compact && !props.aiming && !props.disableOrbit && scene.motion;

  useEffect(() => {
    const ref = props.captureRef;
    const svg = canvas.current;
    if (!ref || !svg || props.compact || props.paused || props.aiming) return;
    const capture: NonNullable<typeof ref.current> = options => captureSvgPhoto(svg, [scene.skyTop, scene.skyBottom], options);
    ref.current = capture;
    return () => { if (ref.current === capture) ref.current = null; };
  }, [props.captureRef, props.compact, props.paused, props.aiming, scene.skyTop, scene.skyBottom]);

  useEffect(() => { leave(); }, [scene, JSON.stringify(props.interactions)]);
  useEffect(() => {
    const svg = canvas.current!;
    if (!scene.motion) return;
    let visible = true;
    function sync() {
      const paused = document.hidden || !visible;
      svg.toggleAttribute('data-paused', paused);
      if (paused) {
        svg.pauseAnimations?.();
        leave();
        setFlash(undefined);
      } else svg.unpauseAnimations?.();
    }
    const observer = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer?.observe(svg);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [scene.motion]);

  useEffect(() => {
    const burst = props.burst;
    if (burst === previous.current) return;
    previous.current = burst;
    if (!burst || !animate || document.hidden || canvas.current?.hasAttribute('data-paused')) return;
    const { kind, pos } = burst;
    // 鼠标点击已按指针坐标即时播放。键盘和角色互动使用空间坐标或行走中的实际头顶。
    if (pos) {
      if (pos !== clicked.current) play({ kind, point: project(scene.frame, pos) });
      clicked.current = undefined;
      return;
    }
    const svg = canvas.current!;
    const head = svg.parentElement?.querySelector('.cw-room-character')?.getBoundingClientRect();
    const rect = svg.getBoundingClientRect();
    if (head && rect.width && rect.height) play({ kind, point: [(head.left + head.width / 2 - rect.left) * 800 / rect.width,
      (head.top + head.height * .1 - rect.top) * 600 / rect.height] });
  }, [props.burst, animate, scene.frame]);

  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(undefined), 1250);
    return () => window.clearTimeout(timer);
  }, [flash]);

  return <>
    <svg ref={canvas} viewBox="0 0 800 600" preserveAspectRatio="none" width="100%" height="100%"
      className="cw-room-diorama-svg" data-layout={props.layoutPreset} data-season={scene.season}
      data-interactive={enabled || undefined} data-exterior-mode={props.isoConfig?.exteriorMode ?? 'world'}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'linear-gradient(' + scene.skyTop + ',' + scene.skyBottom + ')' }}>
      <Materials id={id} props={props}/>
      {props.isoConfig?.exteriorMode !== 'minimal' && <BackdropLayer props={props}/>}
      {props.isoConfig?.exteriorMode !== 'minimal' && <g pointerEvents="none" data-background-dust="">
        {Array.from({ length: props.compact ? 29 : 58 }, (_, i) =>
          <circle key={i} cx={800 * sample(i + 122)} cy={600 * sample(i + 247)} r={.68 + sample(i) ** 3 * 3}
            fill={'url(#' + id + (props.theme === 'sea' ? 'ice' : 'halo') + ')'}
            className={scene.motion ? 'cw-svg-firefly' : undefined}
            style={scene.motion ? { animationDelay: -i * .53 + 's' } : undefined}/>)}
      </g>}
      {scene.backdrop.length > 0 && <g pointerEvents="none" data-exterior-layer="back">{scene.backdrop}</g>}
      <Landscape scene={scene} props={props} id={id}/>
      {scene.nodes}
      <Light scene={scene} props={props} id={id}/>
    </svg>
    {enabled && <div ref={tooltip} className="cw-room-tooltip" hidden><strong/><span/></div>}
    {animate && flash && <Feedback key={flash.id} {...flash}/>}
  </>;
}
