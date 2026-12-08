/**
 * 2D 温馨小房间 · 内置手账风矢量小摆件贴纸库（12 款开箱即用，透明底任意缩放不糊）。
 * 与 RoomObject.image = { kind: 'builtin', ref: prop.id } 无缝衔接，点击即可一键摆入房间并自定义点击联动。
 */
import type { RoomAction, RoomBadgeSource } from '../../api/types';

export interface BuiltinRoomPropMeta {
  id: string;
  label: string;
  desc: string;
  defaultScale: number;
  defaultBadge: RoomBadgeSource;
  defaultAction: RoomAction;
}

export const BUILTIN_ROOM_PROPS: ReadonlyArray<BuiltinRoomPropMeta> = [
  {
    id: 'potted_plant',
    label: '圆滚多肉盆栽',
    desc: '窗边小绿植',
    defaultScale: 1,
    defaultBadge: 'none',
    defaultAction: { type: 'send_cue', text: '我给小房间里的多肉盆栽浇了点水，嫩叶子绿油油的～' },
  },
  {
    id: 'coffee_mug',
    label: '热可可马克杯',
    desc: '暖呼呼饮品',
    defaultScale: 0.9,
    defaultBadge: 'none',
    defaultAction: { type: 'send_cue', text: '我在小房间桌上放了一杯热腾腾的可可，快趁热喝一口～' },
  },
  {
    id: 'vinyl_player',
    label: '复古黑胶唱片机',
    desc: '音乐与歌单角',
    defaultScale: 1.1,
    defaultBadge: 'none',
    defaultAction: { type: 'send_cue', text: '点开了房间里的复古黑胶唱片机，帮我挑一首适合现在心情的歌吧～' },
  },
  {
    id: 'cat_bed',
    label: '软糯毛绒猫窝',
    desc: '打盹小窝',
    defaultScale: 1.15,
    defaultBadge: 'none',
    defaultAction: { type: 'send_cue', text: '拍了拍房间里软乎乎的毛绒猫窝，累了就钻进来打个盹吧～' },
  },
  {
    id: 'plush_bear',
    label: '软萌小熊玩偶',
    desc: '治愈毛绒公仔',
    defaultScale: 1,
    defaultBadge: 'none',
    defaultAction: { type: 'send_cue', text: '轻轻捏了捏房间里的小熊玩偶，软绵绵的像在抱你～' },
  },
  {
    id: 'star_lamp',
    label: '四角星小夜灯',
    desc: '快捷开关暖灯',
    defaultScale: 0.95,
    defaultBadge: 'none',
    defaultAction: { type: 'toggle_lamp' },
  },
  {
    id: 'bookshelf_stack',
    label: '手账绘本小书叠',
    desc: '直达生活手记',
    defaultScale: 1,
    defaultBadge: 'journal',
    defaultAction: { type: 'navigate', target: 'journal' },
  },
  {
    id: 'tea_cake',
    label: '草莓奶油小蛋糕',
    desc: '甜蜜下午茶',
    defaultScale: 0.95,
    defaultBadge: 'none',
    defaultAction: { type: 'send_cue', text: '在房间桌上摆了一块草莓奶油小蛋糕，一起吃点甜的吧～' },
  },
  {
    id: 'game_console',
    label: '可爱掌机手柄',
    desc: '约一把游戏',
    defaultScale: 0.95,
    defaultBadge: 'none',
    defaultAction: { type: 'send_cue', text: '拿起小房间里的掌机晃了晃，待会儿一起玩一局吗？' },
  },
  {
    id: 'camera_mini',
    label: '拍立得小相机',
    desc: '直达生图工坊',
    defaultScale: 0.95,
    defaultBadge: 'none',
    defaultAction: { type: 'navigate', target: 'imggen', subTab: 'draw' },
  },
  {
    id: 'calendar_mini',
    label: '桌面小台历',
    desc: '直达时光日历',
    defaultScale: 0.95,
    defaultBadge: 'none',
    defaultAction: { type: 'navigate', target: 'calendar' },
  },
  {
    id: 'wish_jar',
    label: '许愿星星瓶',
    desc: '直达关系与约定',
    defaultScale: 0.95,
    defaultBadge: 'todos',
    defaultAction: { type: 'navigate', target: 'bond' },
  },
];

export function findBuiltinRoomProp(id: string): BuiltinRoomPropMeta | undefined {
  return BUILTIN_ROOM_PROPS.find((p) => p.id === id);
}

/** 渲染单款内置手账风透明底矢量小摆件。 */
export function RoomPropSvg({ propId, size = 64 }: { propId: string; size?: number }) {
  const stroke = '#5A4436';
  switch (propId) {
    case 'potted_plant':
      return (
        <svg viewBox="0 0 80 80" width={size} height={size} style={{ display: 'block' }}>
          <ellipse cx="40" cy="68" rx="22" ry="6" fill="rgba(60,40,25,0.14)" />
          <path d="M24 44 L56 44 L51 66 Q40 70 29 66 Z" fill="#E39A74" stroke={stroke} strokeWidth="2.4" strokeLinejoin="round" />
          <rect x="21" y="40" width="38" height="7" rx="3.5" fill="#F0B18E" stroke={stroke} strokeWidth="2.4" />
          <path d="M40 40 C26 36 22 22 32 18 C36 26 38 32 40 40 Z" fill="#7AC28C" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M40 40 C54 36 58 22 48 18 C44 26 42 32 40 40 Z" fill="#6BB57F" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M40 40 C34 26 36 12 40 10 C44 12 46 26 40 40 Z" fill="#92D6A2" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="40" cy="14" r="3" fill="#FFF2A8" />
        </svg>
      );
    case 'coffee_mug':
      return (
        <svg viewBox="0 0 80 80" width={size} height={size} style={{ display: 'block' }}>
          <ellipse cx="38" cy="66" rx="22" ry="6" fill="rgba(60,40,25,0.14)" />
          <path d="M54 38 C64 38 66 52 54 55" fill="none" stroke={stroke} strokeWidth="4.5" strokeLinecap="round" />
          <path d="M54 38 C63 38 65 52 54 55" fill="none" stroke="#FFF4E6" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="20" y="30" width="36" height="34" rx="10" fill="#FFF4E6" stroke={stroke} strokeWidth="2.4" />
          <ellipse cx="38" cy="32" rx="16" ry="5" fill="#8D5B3E" stroke={stroke} strokeWidth="2.2" />
          <circle cx="34" cy="48" r="2.2" fill={stroke} />
          <circle cx="42" cy="48" r="2.2" fill={stroke} />
          <path d="M36 51 Q38 54 40 51" fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <path d="M31 22 Q28 16 33 12" fill="none" stroke="#D9A882" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M43 21 Q46 15 41 11" fill="none" stroke="#D9A882" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'vinyl_player':
      return (
        <svg viewBox="0 0 80 80" width={size} height={size} style={{ display: 'block' }}>
          <ellipse cx="40" cy="67" rx="28" ry="6" fill="rgba(60,40,25,0.14)" />
          <rect x="12" y="24" width="56" height="40" rx="8" fill="#D59A6A" stroke={stroke} strokeWidth="2.4" />
          <rect x="16" y="28" width="48" height="32" rx="5" fill="#F8EBDC" stroke={stroke} strokeWidth="2" />
          <circle cx="35" cy="44" r="14" fill="#322C38" stroke={stroke} strokeWidth="2" />
          <circle cx="35" cy="44" r="9" fill="none" stroke="#53495E" strokeWidth="1.2" />
          <circle cx="35" cy="44" r="4.8" fill="#F08B7D" />
          <circle cx="35" cy="44" r="1.5" fill="#FFF" />
          <circle cx="56" cy="34" r="3" fill="#B5B9C4" stroke={stroke} strokeWidth="1.8" />
          <path d="M56 34 L53 47 L46 50" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="56" cy="54" r="2.6" fill="#E39A74" stroke={stroke} strokeWidth="1.6" />
        </svg>
      );
    case 'cat_bed':
      return (
        <svg viewBox="0 0 80 80" width={size} height={size} style={{ display: 'block' }}>
          <ellipse cx="40" cy="64" rx="30" ry="7" fill="rgba(60,40,25,0.14)" />
          <path d="M18 32 L24 18 L33 28 Z" fill="#F4C7B8" stroke={stroke} strokeWidth="2.3" strokeLinejoin="round" />
          <path d="M62 32 L56 18 L47 28 Z" fill="#F4C7B8" stroke={stroke} strokeWidth="2.3" strokeLinejoin="round" />
          <ellipse cx="40" cy="46" rx="28" ry="18" fill="#F7D4C6" stroke={stroke} strokeWidth="2.4" />
          <ellipse cx="40" cy="48" rx="19" ry="11" fill="#FFF3E8" stroke={stroke} strokeWidth="2" />
          <path d="M30 50 Q40 56 50 50" fill="none" stroke="#E8A996" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'plush_bear':
      return (
        <svg viewBox="0 0 80 80" width={size} height={size} style={{ display: 'block' }}>
          <ellipse cx="40" cy="68" rx="22" ry="6" fill="rgba(60,40,25,0.14)" />
          <circle cx="25" cy="21" r="7" fill="#C99264" stroke={stroke} strokeWidth="2.3" />
          <circle cx="55" cy="21" r="7" fill="#C99264" stroke={stroke} strokeWidth="2.3" />
          <ellipse cx="40" cy="52" rx="17" ry="16" fill="#C99264" stroke={stroke} strokeWidth="2.3" />
          <ellipse cx="40" cy="54" rx="10" ry="10" fill="#F2D7B8" />
          <circle cx="40" cy="31" r="15" fill="#D49D6E" stroke={stroke} strokeWidth="2.3" />
          <ellipse cx="40" cy="35" rx="6.5" ry="5" fill="#F7E4CE" />
          <circle cx="34" cy="29" r="2" fill={stroke} />
          <circle cx="46" cy="29" r="2" fill={stroke} />
          <ellipse cx="40" cy="33.5" rx="2.4" ry="1.8" fill={stroke} />
          <path d="M33 43 Q40 48 47 43" fill="none" stroke="#E87A82" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
      );
    case 'star_lamp':
      return (
        <svg viewBox="0 0 80 80" width={size} height={size} style={{ display: 'block' }}>
          <ellipse cx="40" cy="68" rx="20" ry="5.5" fill="rgba(60,40,25,0.14)" />
          <circle cx="40" cy="34" r="24" fill="rgba(255,227,138,0.34)" />
          <path d="M40 12 Q44 30 60 34 Q44 38 40 56 Q36 38 20 34 Q36 30 40 12 Z" fill="#FFE68A" stroke={stroke} strokeWidth="2.3" strokeLinejoin="round" />
          <path d="M40 19 Q42.5 31 52 34 Q42.5 37 40 49 Q37.5 37 28 34 Q37.5 31 40 19 Z" fill="#FFF8D6" />
          <rect x="28" y="56" width="24" height="10" rx="5" fill="#C598D6" stroke={stroke} strokeWidth="2.2" />
        </svg>
      );
    case 'bookshelf_stack':
      return (
        <svg viewBox="0 0 80 80" width={size} height={size} style={{ display: 'block' }}>
          <ellipse cx="40" cy="67" rx="26" ry="6" fill="rgba(60,40,25,0.14)" />
          <rect x="16" y="48" width="48" height="15" rx="4" fill="#8BB2D9" stroke={stroke} strokeWidth="2.3" />
          <line x1="23" y1="55.5" x2="56" y2="55.5" stroke="#FFF" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="20" y="34" width="42" height="14" rx="4" fill="#F2AE9C" stroke={stroke} strokeWidth="2.3" />
          <line x1="27" y1="41" x2="54" y2="41" stroke="#FFF4E6" strokeWidth="2" strokeLinecap="round" />
          <rect x="24" y="21" width="34" height="13" rx="4" fill="#A9D1A5" stroke={stroke} strokeWidth="2.3" />
          <path d="M48 21 L48 31 L52 28 L56 31 L56 21 Z" fill="#FFE07D" stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    case 'tea_cake':
      return (
        <svg viewBox="0 0 80 80" width={size} height={size} style={{ display: 'block' }}>
          <ellipse cx="40" cy="65" rx="28" ry="7" fill="#FFFDF8" stroke={stroke} strokeWidth="2.2" />
          <path d="M22 40 L58 40 L58 58 Q40 62 22 58 Z" fill="#FFE8B8" stroke={stroke} strokeWidth="2.3" strokeLinejoin="round" />
          <rect x="22" y="48" width="36" height="4.5" fill="#F596A8" />
          <path d="M20 40 C20 33 60 33 60 40 C56 45 50 40 46 44 C42 40 36 45 32 41 C28 45 23 44 20 40 Z" fill="#FFF8F0" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M40 19 C47 19 49 29 40 34 C31 29 33 19 40 19 Z" fill="#E85A70" stroke={stroke} strokeWidth="2.2" />
          <path d="M36 20 Q40 15 44 20" fill="none" stroke="#62B274" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );
    case 'game_console':
      return (
        <svg viewBox="0 0 80 80" width={size} height={size} style={{ display: 'block' }}>
          <ellipse cx="40" cy="64" rx="28" ry="6" fill="rgba(60,40,25,0.14)" />
          <rect x="12" y="26" width="56" height="32" rx="12" fill="#B5A4E8" stroke={stroke} strokeWidth="2.4" />
          <rect x="25" y="31" width="30" height="22" rx="4" fill="#2A3248" stroke={stroke} strokeWidth="2" />
          <path d="M35 42 L40 37 L45 42 L40 47 Z" fill="#8BE9FD" />
          <path d="M16 42 H22 M19 39 V45" stroke="#FFF" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="61" cy="39" r="2.4" fill="#FF9EC2" />
          <circle cx="61" cy="46" r="2.4" fill="#FFE68A" />
        </svg>
      );
    case 'camera_mini':
      return (
        <svg viewBox="0 0 80 80" width={size} height={size} style={{ display: 'block' }}>
          <ellipse cx="40" cy="65" rx="24" ry="6" fill="rgba(60,40,25,0.14)" />
          <rect x="16" y="22" width="48" height="38" rx="9" fill="#FFF6EC" stroke={stroke} strokeWidth="2.4" />
          <rect x="16" y="37" width="48" height="8" fill="#F29DB6" />
          <circle cx="40" cy="41" r="11" fill="#444C62" stroke={stroke} strokeWidth="2.3" />
          <circle cx="40" cy="41" r="6" fill="#7CA7E8" />
          <circle cx="37.5" cy="38.5" r="2" fill="#FFF" />
          <rect x="49" y="26" width="9" height="6" rx="2" fill="#FFE68A" stroke={stroke} strokeWidth="1.6" />
          <circle cx="24" cy="29" r="3" fill="#E87A82" />
        </svg>
      );
    case 'calendar_mini':
      return (
        <svg viewBox="0 0 80 80" width={size} height={size} style={{ display: 'block' }}>
          <ellipse cx="40" cy="67" rx="24" ry="5.5" fill="rgba(60,40,25,0.14)" />
          <rect x="18" y="22" width="44" height="42" rx="7" fill="#FFFDF8" stroke={stroke} strokeWidth="2.4" />
          <path d="M18 29 Q18 22 25 22 H55 Q62 22 62 29 V34 H18 Z" fill="#EB8288" stroke={stroke} strokeWidth="2.4" />
          <line x1="28" y1="17" x2="28" y2="26" stroke={stroke} strokeWidth="3" strokeLinecap="round" />
          <line x1="52" y1="17" x2="52" y2="26" stroke={stroke} strokeWidth="3" strokeLinecap="round" />
          <path d="M40 42 C43 38 49 41 46 47 L40 54 L34 47 C31 41 37 38 40 42 Z" fill="#F28FA4" stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      );
    case 'wish_jar':
    default:
      return (
        <svg viewBox="0 0 80 80" width={size} height={size} style={{ display: 'block' }}>
          <ellipse cx="40" cy="68" rx="20" ry="5.5" fill="rgba(60,40,25,0.14)" />
          <rect x="30" y="14" width="20" height="9" rx="3" fill="#C99264" stroke={stroke} strokeWidth="2.2" />
          <rect x="27" y="22" width="26" height="5" rx="2.5" fill="#DCECF8" stroke={stroke} strokeWidth="2" />
          <rect x="22" y="27" width="36" height="38" rx="12" fill="rgba(218,238,255,0.72)" stroke={stroke} strokeWidth="2.4" />
          <path d="M35 38 Q36.5 43 42 44.5 Q36.5 46 35 51 Q33.5 46 28 44.5 Q33.5 43 35 38 Z" fill="#FFE68A" stroke={stroke} strokeWidth="1.4" />
          <path d="M48 46 Q49 50 53 51 Q49 52 48 56 Q47 52 43 51 Q47 50 48 46 Z" fill="#FFB8D2" stroke={stroke} strokeWidth="1.3" />
          <circle cx="38" cy="56" r="3" fill="#B5A4E8" />
        </svg>
      );
  }
}
