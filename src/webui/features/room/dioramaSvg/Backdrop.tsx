import { useId, useMemo, type Ref } from 'react';
import { backdropScale, makeBackdrop, type Backdrop } from '../diorama/backdrop';
import type { RoomSceneSvgProps } from '../RoomSceneSvg';

function Artwork({ world, fullMoon, layers }: Backdrop) {
  const id = 'cw-sky-' + useId().replace(/[^a-zA-Z0-9_-]/g, '') + '-';
  return <g pointerEvents="none" data-backdrop-scenic={world} data-full-moon={fullMoon || undefined}>
    <defs>
      {layers.map(({ paint }, i) => {
        if (typeof paint === 'string') return null;
        const stops = paint.stops.map(([offset, color, opacity], j) =>
          <stop key={j} offset={offset} stopColor={color} stopOpacity={opacity}/>);
        const axis = paint.axis;
        return axis ? <linearGradient key={i} id={id + i} gradientUnits="userSpaceOnUse"
          x1={axis[0]} y1={axis[1]} x2={axis[2]} y2={axis[3]}>{stops}</linearGradient>
          : <radialGradient key={i} id={id + i} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1">{stops}</radialGradient>;
      })}
    </defs>
    {layers.map(({ d, paint, placement, opacity, motion }, i) => {
      const path = <path key={i} d={d} opacity={opacity} fill={typeof paint === 'string' ? paint : 'url(#' + id + i + ')'}
        transform={placement && `translate(${placement[0]} ${placement[1]}) scale(${placement[2]} ${placement[3]})`}/>;
      if (!motion) return path;
      const { frames, seconds } = motion;
      const timing = { keyTimes: frames.map(f => f[0]).join(';'), dur: seconds + 's', repeatCount: 'indefinite' };
      return <g key={i}>
        {frames.some(f => f[1] || f[2]) && <animateTransform attributeName="transform" type="translate"
          values={frames.map(f => f[1] + ' ' + f[2]).join(';')} {...timing}/>}
        {frames.some(f => f[3] !== 1) && <animate attributeName="opacity" values={frames.map(f => f[3]).join(';')} {...timing}/>}
        {path}
      </g>;
    })}
  </g>;
}

export function BackdropLayer({ props }: { props: RoomSceneSvgProps }) {
  const { theme, phase, weatherKind, roomDate, compact, paused, isoConfig } = props;
  const { windowScenic, seasonalDecor, ambientMotion } = isoConfig ?? {};
  return useMemo(() => <Artwork {...makeBackdrop({ theme, phase, weatherKind, roomDate, compact, paused,
    isoConfig: { windowScenic, seasonalDecor, ambientMotion } })}/>,
    [theme, phase, weatherKind, roomDate, compact, paused, windowScenic, seasonalDecor, ambientMotion]);
}

export function BackdropSvg({ props, svgRef }: { props: RoomSceneSvgProps; svgRef: Ref<SVGSVGElement> }) {
  return <div style={{ position: 'absolute', inset: 0, zIndex: 0, pointerEvents: 'none', overflow: 'hidden' }}>
    <svg ref={svgRef} aria-hidden="true" viewBox="0 0 800 600" preserveAspectRatio="none" width="100%" height="100%"
      style={{ display: 'block', transform: 'translate3d(0%, 0%, 0) scale(' + backdropScale + ')' }}>
      <BackdropLayer props={props}/>
    </svg>
  </div>;
}
