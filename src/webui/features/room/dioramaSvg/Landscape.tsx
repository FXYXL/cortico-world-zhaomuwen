import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import { sample } from '../diorama/sky';
import { skyColors, windowGlass, type Scene } from './window';

const repeat = (count: number) => Array.from({ length: count }, (_, i) => i);
const pulse = (seconds: number) => <animate attributeName="opacity" values=".34;1;.34" dur={seconds + 's'} repeatCount="indefinite" />;
const drift = (x: number, y: number, seconds: number) =>
  <animateTransform attributeName="transform" type="translate" values={'0 0;' + x + ' ' + y + ';0 0'}
    dur={seconds + 's'} repeatCount="indefinite" />;

export function Landscape({ scene, props, id }: { scene: Scene; props: RoomSceneSvgProps; id: string }) {
  const { motion, skyTop, layout } = scene;
  const { scenic, night, dusk, horizon, sunY } = skyColors(scene, props);
  const { back, left, shape, style } = windowGlass(scene, props);
  const { weatherKind: weather } = props;
  const snow = scenic === 'aurora_snow', mist = scenic === 'misty_forest', city = scenic === 'neon_city';
  const sea = scenic === 'sunset_sea' || scenic === 'auto' && props.theme === 'sea';
  const clouds = scenic === 'cloud_sea', sakura = scenic === 'sakura_town';
  const sun = night ? '#fff9d9' : dusk ? '#ffeca8' : '#fff7bf';
  const ridge = night ? '#35416b' : dusk ? '#a17d9c' : '#80aabc';
  const ink = night ? '#212b4e' : dusk ? '#684b72' : '#527989';
  const water = night ? '#3f5395' : dusk ? '#cd8391' : '#509ebb';
  const veil = night ? '#8496ce' : '#fff9ed';
  const cloud = (i: number) => <g key={i} transform={'translate(' + (i * 33 - 5) + ' ' + (10 + sample(i) * 23) + ')'}>
    <path d="M-14 3Q-14-2-9-1C-7-10 3-10 5-3Q12-4 12 1L20 4H-13Z" />
  </g>;
  const view = (transform: string) => <g transform={transform}>
    <use href={'#' + id + 'scenery'} transform="scale(.00625 .01)" />
  </g>;
  return <g data-scenic={scenic} data-window={style} data-weather={weather}>
    <defs>
      <linearGradient id={id + 'sky'} x2="0" y2="1">
        <stop stopColor={scene.windowSky?.[0] ?? skyTop}/><stop offset=".7" stopColor={horizon}/><stop offset="1" stopColor={ridge}/>
      </linearGradient>
      <linearGradient id={id + 'aurora'} x2="0" y2="1">
        <stop stopColor="#0ae8b4" stopOpacity="0"/><stop offset=".68" stopColor="#72ffdc" stopOpacity=".91"/>
        <stop offset="1" stopColor="#e492ff" stopOpacity=".74"/>
      </linearGradient>
      <clipPath id={id + 'opening'}><path d={shape}/></clipPath>
      <g id={id + 'scenery'} clipPath={'url(#' + id + 'opening)'}>
        <path d="M0 0H160V100H0Z" fill={'url(#' + id + 'sky)'}/>
        {(night || snow) && <g fill="#fff9ce">{repeat(39).map(i =>
          <circle key={i} cx={sample(i + 60) * 160} cy={sample(i) * 56} r={i % 4 ? .42 : .86}>
            {motion && i % 6 === 0 && pulse(2 + i / 15)}
          </circle>)}</g>}
        {snow && <g fill={'url(#' + id + 'aurora)'}>
          <path d="M-24-8H188V12C115 82 94-19-24 44Z"/>
          <path opacity=".6" d="M-20-12H180V48C106 7 75 67-20 14Z"/>
          {motion && drift(17, -6, 11)}
        </g>}
        <circle cx="107" cy={sunY} r="29" fill={'url(#' + id + 'halo)'}/>
        <circle cx="107" cy={sunY} r={night ? 7 : 10} fill={sun}/>
        {!snow && <g fill={veil} opacity={night ? .22 : .68}>{repeat(6).map(cloud)}{motion && drift(-19, 1, 24)}</g>}
        <path d="M-4 67L21 41L38 55L61 32L84 55L94 45L116 60L139 38L165 53V100H-4Z" fill={ridge}/>
        {snow && <path d="M39 54L61 32L84 55L65 44L61 48L55 43ZM124 52L139 38L165 53L139 46Z" fill="#eaf5ff"/>}
        <path d="M-2 57Q32 66 55 54T104 61Q139 71 165 53V100H-2Z" fill={ink}/>
        {sea && <>
          <path d="M0 62H160V101H0Z" fill={water}/>
          <g strokeLinecap="round">{repeat(44).map(i => {
            const x = i % 2 ? 107 + (sample(i) - .5) * 38 : sample(i) * 160;
            return <path key={i} d={'M' + x + ' ' + (63 + sample(i + 109) * 37) + 'h' + (2 + i % 7)}
              stroke={i % 2 ? '#ffda85' : '#c9f9ff'} opacity={.38 + sample(i) * .6}/>;
          })}{motion && drift(5, .7, 4)}</g>
          <g><path d="M70 77H85L81 80H73Z" fill={ink}/><path d="M77 62V76H70ZM79 67V76H84Z" fill={veil}/>
            {motion && drift(14, -1, 16)}</g>
          {scenic === 'sunset_sea' && <g>
            <path d="M0 74L27 65L48 71L60 78H0Z" fill={ink}/>
            <path d="M22 69L25 42H31L34 69Z" fill="#fff1dc"/><path d="M24 50H32V55H24ZM21 41L28 34L35 41Z" fill="#b44942"/>
            <path d="M22 42H34V46H22Z" fill="#ffca68"/><path d="M32 43L93 33V47L32 45Z" fill="#ffd574" opacity=".46">{motion && pulse(5)}</path>
          </g>}
        </>}
        {city && <>
          {repeat(2).map(row => <g key={row} transform={'translate(' + (-4 + row * 6) + ' 0)'}>
            {repeat(13).map(i => {
              const y = 17 + sample(i + row * 17) * 38 + row * 23;
              return <g key={i} transform={'translate(' + i * 13 + ' ' + y + ')'}>
                <path d="M0 90V0H12V90Z" fill={row ? '#242448' : '#595382'}/>
                <path d="M6 0V-7M1 2V0H12V32" stroke={i % 2 ? '#fb78b8' : '#62f8ef'} strokeWidth="1.3" fill="none"/>
                <path d="M3 4V53M6 4V56M9 4V54" strokeDasharray="2 4" strokeWidth="1.7" stroke={i % 3 ? '#ffcd8d' : '#84bffd'}/>
              </g>;
            })}
          </g>)}
          <g><path d="M-50 91H-22" stroke="#ff7eb3" strokeWidth="2"/><path d="M-24 95H0" stroke="#94faff"/>
            {motion && <animateTransform attributeName="transform" type="translate" from="0 0" to="220 0" dur="4s" repeatCount="indefinite"/>}</g>
        </>}
        {(mist || snow) && <>
          <path d="M0 81Q76 56 160 78V100H0Z" fill={snow ? '#e3eeff' : '#44736b'}/>
          {repeat(2).map(j => <g key={j} fill={j ? night ? '#20394d' : '#315d57' : '#719494'}>
            {repeat(22).map(i => <path key={i} d="M0 0L6 14H3L9 25H-9L-3 14H-6Z"
              transform={'translate(' + i * 8 + ' ' + (39 + j * 16 + sample(i * 3) * 20) + ') scale(' + (.5 + sample(i)) + ')'}/>)}
            {mist && <g><path d={'M-32 ' + (65 + j * 17) + 'q55 -12 109 0t106 -3'} fill="none" stroke={veil} opacity=".46" strokeWidth="9"/>
              {motion && drift(25, -3, 12 + j * 2)}</g>}
          </g>)}
        </>}
        {(sakura || mist) && repeat(mist ? 1 : 5).map(i => <g key={i} transform={'translate(' + (mist ? 83 : 12 + i * 31) + ' ' + (mist ? 76 : 57 + 6 * i) + ')'}>
          <path d="M-12 0H12V18H-12Z" fill={mist ? '#925e43' : '#f7d3b2'}/>
          <path d="M-17 3L-7-8H8L17 3Z" fill={ink}/><path d="M-9 8H-3M2 8H8" stroke="#ffbd5e" strokeWidth="6"/>
          <circle r="12" cy="8" fill={'url(#' + id + 'halo)'}/>
        </g>)}
        {sakura && <path d="M0 79L160 94V100L0 87Z" fill="#dca39b"/>}
        {(sakura || scenic === 'auto') && [0, 1].map(j => <g key={j} transform={'translate(' + (j ? 152 : 7) + ' ' + (j ? 72 : 55) + ')'}>
          <path d="M-3 51V18L-14 2L0 13L12-3L2 19L5 51Z" fill={ink}/>
          {repeat(18).map(i => <circle key={i} cx={sample(i + 19 * j) * 47 - 23} cy={sample(i + 67) * 21 - 11} r={5 + sample(i + 138) * 6}
            fill={(sakura ? ['#cc6c98', '#ffa6c9', '#ffdaea'] : [ink, '#558d81', '#94b67f'])[i % 3]}/>)}
        </g>)}
        {clouds && <>
          <path d="M68 0L-12 99H29L81 0M96 0L56 100H76L104 0" fill="#fff2b6" opacity=".38"/>
          {repeat(3).map(i => <g key={i} transform={'translate(0 ' + (45 + i * 14) + ') scale(1 1.45)'} fill={i === 1 ? '#cbbcd9' : veil}>
            <g>{repeat(6).map(cloud)}{motion && drift(i === 1 ? 16 : -12, 4, 10 + i * 4)}</g>
          </g>)}
          <g><path d="M45 59Q70 50 99 59L79 72L66 69Z" fill="#766886"/><ellipse cx="72" cy="58" rx="27" ry="4" fill="#9db880"/>
            <path d="M67 56L70 34H76L79 56Z" fill={ink}/>
            <g transform="translate(73 35)"><g fill={ink}>{repeat(4).map(i =>
              <path key={i} transform={'rotate(' + i * 90 + ')'} d="M0 0L-5-15L0-16Z"/>)}
              {motion && <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="12s" repeatCount="indefinite"/>}</g></g>
            {motion && drift(1, 3, 7)}
          </g>
        </>}
        {weather !== 'clear' && <path d="M0 0H160V100H0Z" fill="#697f93" opacity={weather === 'rain' ? .33 : .18}/>}
        {(weather === 'snow' || weather === 'rain' || sakura || snow || scene.season === 'christmas') && <g>
          {repeat(52).map(i => {
            const rain = weather === 'rain' && (!sakura || i % 2);
            const petal = sakura && (weather === 'clear' || weather === 'cloudy' || !(i % 2));
            return <g key={i} transform={'translate(' + sample(i) * 173 + ' ' + (sample(i + 23) * 115 - 10) + ')'}>
              {rain ? <path d="M0 0l-2 7" stroke="#d3edff" opacity=".74" strokeWidth=".7"/>
                : <ellipse rx={petal ? 1.7 : .86} ry=".85" fill={petal ? '#ffc8e7' : 'white'}/>}
              {motion && <animateTransform attributeName="transform" type="translate" additive="sum" from="4 -10" to="-4 10"
                dur={rain ? '.65s' : 3 + i % 4 + 's'} repeatCount="indefinite"/>}
            </g>;
          })}
        </g>}
        {night && <rect width="160" height="100" fill="#141644" opacity=".19"/>}
        {(layout.tatami || layout.terrace) && style === 'grid' && <path d="M0 33H160M0 66H160M40 0V100M80 0V100M120 0V100" stroke="#ffefce" opacity=".74"/>}
      </g>
    </defs>
    {view(back)}{left && view(left)}
  </g>;
}
