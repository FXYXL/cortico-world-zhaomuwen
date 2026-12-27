import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import { project, type Point } from './math';
import type { Scene } from './window';
import { sample } from '../diorama/sky';

const auras = { mist: '#fffcf6', amber: '#ffb544', coral: '#ff662f', rose: '#ff5ba6', ice: '#70ecff', mint: '#89ffd8' };

export function Materials({ id, props }: { id: string; props: RoomSceneSvgProps }) {
  const { wallStyle: wall = 'wainscot', floorStyle: floor = 'plank', rugStyle: rug = 'round' } = props.isoConfig ?? {};
  return <defs>
    {Object.entries(auras).map(([name, color]) => <radialGradient key={name} id={id + name}>
      <stop stopColor={color} stopOpacity=".94"/><stop offset=".42" stopColor={color} stopOpacity=".53"/>
      <stop offset="1" stopColor={color} stopOpacity="0"/>
    </radialGradient>)}
    <mask id={id + 'veil'} maskContentUnits="objectBoundingBox">
      <rect width="1" height="1" fill={'url(#' + id + 'mist)'}/>
    </mask>
    <linearGradient id={id + 'satin'} x2=".22" y2="1">
      <stop stopColor="#fffae3" stopOpacity=".35"/><stop offset=".28" stopColor="white" stopOpacity=".09"/>
      <stop offset=".73" stopColor="#843755" stopOpacity=".025"/><stop offset="1" stopColor="#592544" stopOpacity=".18"/>
    </linearGradient>
    <radialGradient id={id + 'crystal'} cx=".49" cy=".46" r=".54">
      <stop stopColor="#a6ebff" stopOpacity=".03"/><stop offset=".63" stopColor="#83e7ff" stopOpacity=".09"/>
      <stop offset=".88" stopColor="#6fc6ee" stopOpacity=".35"/><stop offset="1" stopColor="#eeffff" stopOpacity=".78"/>
    </radialGradient>
    <linearGradient id={id + 'glint'} x2="1" y2=".35">
      <stop stopColor="#8edaff" stopOpacity=".61"/><stop offset=".21" stopColor="#eaffff" stopOpacity=".27"/>
      <stop offset=".22" stopColor="white" stopOpacity=".95"/><stop offset=".33" stopColor="white" stopOpacity=".83"/>
      <stop offset=".34" stopColor="#b3dfff" stopOpacity=".17"/><stop offset=".83" stopColor="#7ad6ed" stopOpacity=".4"/>
      <stop offset="1" stopColor="#f9ffff" stopOpacity=".9"/>
    </linearGradient>
    <radialGradient id={id + 'shade'}>
      <stop stopColor="#481931" stopOpacity=".74"/><stop offset="1" stopColor="#43192c" stopOpacity="0"/>
    </radialGradient>
    <radialGradient id={id + 'halo'}>
      <stop stopColor="#fff1ad" stopOpacity=".95"/><stop offset=".38" stopColor="#ffcf74" stopOpacity=".45"/>
      <stop offset="1" stopColor="#ffbb55" stopOpacity="0"/>
    </radialGradient>
    <radialGradient id={id + 'pearl'} cx=".33" cy=".24" r=".79">
      <stop stopColor="white" stopOpacity=".42"/><stop offset=".48" stopColor="white" stopOpacity="0"/>
      <stop offset="1" stopColor="#4d1634" stopOpacity=".28"/>
    </radialGradient>
    <linearGradient id={id + 'silk'}>
      <stop stopColor="#502747" stopOpacity=".25"/><stop offset=".36" stopColor="white" stopOpacity=".29"/>
      <stop offset="1" stopColor="#502747" stopOpacity=".32"/>
    </linearGradient>
    <linearGradient id={id + 'glass'} x2="1" y2="1">
      <stop stopColor="#9edeed"/><stop offset=".56" stopColor="white"/><stop offset=".59" stopColor="#79c3e8"/>
      <stop offset="1" stopColor="#abe2f6"/>
    </linearGradient>
    <pattern id={id + 'wall'} width=".06" height="1" data-wall={wall} viewBox="0 0 10 100" preserveAspectRatio="none">
      {wall === 'stripe' && <rect width="4" height="100" fill="#fff9e7" opacity=".27"/>}
      {wall === 'wood' && <><rect width="10" height="100" fill="#a86638" opacity=".32"/>
        <path d="M0 0V100M3 0Q5 36 3 60T3 100" stroke="#66312c" strokeOpacity=".24" fill="none" strokeWidth=".52"/></>}
    </pattern>
    <pattern id={id + 'floor'} data-floor={floor} width=".2" height=".2" viewBox="0 0 80 80" preserveAspectRatio="none">
      {floor === 'plank' && <>
        <path d="M0 0H80V79H0ZM0 20H80M0 40H80M0 60H80M12 0V20M54 20V40M33 40V60M74 60V80" stroke="#734831" strokeOpacity=".32" strokeWidth=".8" fill="none"/>
        <path d="M0 1H80V20H0ZM0 42H80V59H0Z" fill="#fffae5" opacity=".11"/>
        <path d="M4 13Q27 7 76 15M2 47Q45 51 80 46M9 70H48" fill="none" stroke="#89583d" opacity=".15"/>
      </>}
      {floor === 'tile' && <><path d="M0 0H40V40H0ZM40 40H80V80H40Z" opacity=".46" fill="#fff8ea"/>
        <path d="M0 0H80V80H0ZM0 40H80M40 0V80" fill="none" stroke="#fff3df"/></>}
      {floor === 'herringbone' && <path d="M0 0L40 40L80 0M0 20L40 60L80 20M0 40L40 80L80 40M0 60L20 80M60 80L80 60M20 0L40 20L60 0"
        stroke="#744531" strokeOpacity=".28" fill="#fff9ce" fillOpacity=".12"/>}
      {floor === 'stone' && Array.from({ length: 45 }, (_, i) =>
        <circle key={i} cx={80 * sample(i)} cy={80 * sample(i + 45)} r=".71" fill="#fffaff" opacity=".45"/>)}
    </pattern>
    <pattern id={id + 'rug'} data-rug={rug} width="1" height="1" viewBox="0 0 100 100" preserveAspectRatio="none">
      {rug === 'round' ? <g stroke={props.isoConfig?.customBlueprint?.palette?.accent ?? '#df957e'} fill="none">
        <circle cx="50" cy="50" r="46" strokeWidth="2"/><circle cx="50" cy="50" r="41" strokeDasharray="2 1"/>
        <circle cx="50" cy="50" r="35" strokeWidth=".7"/>
      </g> : rug === 'star' ? Array.from({ length: 22 }, (_, i) => <path key={i} fill="#ffe7a7"
        transform={'translate(' + sample(i) * 100 + ' ' + sample(i + 80) * 100 + ')'} d="M0-4L1-1L3 0L1 1L0 4L-1 1L-3 0L-1-1Z"/>)
        : <path fill="none" stroke="#d87e61" strokeWidth="2" d="M5 4H95V96H5ZM10 50L30 15L50 50L70 15L90 50L70 85L50 50L30 85Z"/>}
    </pattern>
    <pattern id={id + 'art'} width="1" height="1" viewBox="0 0 100 75" preserveAspectRatio="none">
      <rect width="100" height="75" fill="#ffb48f"/><circle cx="65" cy="24" r="14" fill="#ffec9c"/>
      <path d="M0 40L21 16L56 49L80 30L100 44V75H0Z" fill="#997db2"/>
      <path d="M0 53Q24 70 56 54T100 46V75H0Z" fill="#525883"/>
    </pattern>
    <pattern id={id + 'rush'} width=".12" height=".036" viewBox="0 0 30 6" preserveAspectRatio="none">
      <path d="M0 1H30M15 0V6" stroke="#67522e" opacity=".28"/>
    </pattern>
    <pattern id={id + 'sand'} width="1" height=".14" viewBox="0 0 100 40" preserveAspectRatio="none">
      <path d="M0 5Q25-2 50 5T100 5M0 14Q25 7 50 14T100 14M0 24Q25 17 50 24T100 24M0 34Q25 27 50 34T100 34"
        fill="none" stroke="#fff9ed" opacity=".54" strokeWidth="2"/>
    </pattern>
  </defs>;
}

export function Light({ scene, props, id }: { scene: Scene; props: RoomSceneSvgProps; id: string }) {
  const { frame, motion, layout: { size, plan: { pane } } } = scene;
  const [x, y] = project(frame, [0, size.height - .19, .14]);
  const night = props.phase === 'night';
  const reach = Math.min(3.32, size.depth * .6);
  const ray = (u: number, f: number): Point => project(frame, [pane.x + u * pane.width - .62 * f,
    pane.top - .21 - (pane.top - .31) * f, -size.depth / 2 + .08 + reach * f]);
  const start = ray(0, 0), end = ray(0, 1);
  const sun = props.phase === 'day' ? '#fffbd3' : '#ffce86';
  return <g pointerEvents="none">
    {props.ceilingLightOn && <g data-ceiling="on" fill={'url(#' + id + 'halo)'}>
      <ellipse cx={x} cy={y + 119} rx="323" ry="211" opacity={night ? .28 : .14}/>
      <ellipse cx={x} cy={y} rx="122" ry="72" opacity=".24"/>
      <ellipse cx={x} cy={y + 190} rx="189" ry="85" opacity=".12"/>
    </g>}
    {!night && props.weatherKind === 'clear' && <g data-beam={props.phase}>
      <defs>
        <linearGradient id={id + 'beam'} gradientUnits="userSpaceOnUse" x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]}>
          <stop stopColor={sun} stopOpacity=".23"/><stop offset=".54" stopColor={sun} stopOpacity=".085"/>
          <stop offset="1" stopColor={sun} stopOpacity="0"/>
        </linearGradient>
      </defs>
      {[-.24, 0, .24].map(u => <polygon key={u} fill={'url(#' + id + 'beam)'}
        points={[ray(u - .09, 0), ray(u + .09, 0), ray(u + .16, 1), ray(u - .16, 1)].join(' ')}/>)}
      <ellipse cx={end[0]} cy={end[1]} rx="123" ry="48" fill={'url(#' + id + 'halo)'} opacity=".19"/>
      {Array.from({ length: 18 }, (_, i) => {
        const [cx, cy] = ray((sample(i) - .5) * .63, sample(i + 73));
        return <circle key={i} cx={cx} cy={cy} r={.42 + sample(i + 9)} fill={sun} opacity=".82"
          className={motion ? 'cw-svg-firefly' : undefined} style={motion ? { animationDelay: -i * .61 + 's' } : undefined}/>;
      })}
    </g>}
  </g>;
}
