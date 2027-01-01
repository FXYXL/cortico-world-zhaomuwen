/**
 * 工作台功能模块注册表。
 * 新增自定义功能（日程安排、日历、待办、生图工坊等）时，
 * 只需在此处追加模块条目即可自动接入左侧导航、主题与错误边界。
 */
import {
  BookOpen,
  Brain,
  CalendarClock,
  CalendarDays,
  Camera,
  CheckSquare,
  Compass,
  Heart,
  Home,
  MessagesSquare,
  Shirt,
  Sparkles,
  Sun,
  UtensilsCrossed,
} from 'lucide-react';
import { DiningView } from '../features/dining/DiningView';
import { BondView } from '../features/bond/BondView';
import { CalendarView } from '../features/calendar/CalendarView';
import { JournalView } from '../features/journal/JournalView';
import { MemoryView } from '../features/memory/MemoryView';
import { MindView } from '../features/mind/MindView';
import { NeighborhoodView } from '../features/neighborhood/NeighborhoodView';
import { NowView } from '../features/now/NowView';
import { OutingView } from '../features/outing/OutingView';
import { RoomView } from '../features/room/RoomView';
import { ScheduleView } from '../features/schedule/ScheduleView';
import { ImggenView } from '../features/studio/ImggenView';
import { WardrobeView } from '../features/studio/WardrobeView';
import { TodoView } from '../features/todo/TodoView';
import type { WorkspaceModule } from './types';

export const WORKSPACE_MODULES: readonly WorkspaceModule[] = [
  {
    id: 'now',
    title: '此刻',
    subtitle: '生活节律、状态读数与今日简况',
    group: 'daily',
    icon: Sun,
    layout: 'wide',
    Component: NowView,
  },
  {
    id: 'room',
    title: '小房间',
    subtitle: '3D 微缩盲盒与 2.5D 实时昼夜天气小屋、Q 版贴纸落位与自定义互动',
    group: 'daily',
    icon: Home,
    layout: 'canvas',
    enabled: (d) => d?.builtins?.room === true,
    badge: (d) => (d?.roomUnreadNotesCount ? d.roomUnreadNotesCount : null),
    Component: RoomView,
  },
  {
    id: 'neighborhood',
    title: '朝暮邻里',
    subtitle: '本机多宠公共客厅、邻里配对与跨宠预算守护',
    group: 'daily',
    icon: MessagesSquare,
    layout: 'wide',
    enabled: (d) => d?.builtins?.neighborhood === true,
    Component: NeighborhoodView,
  },
  {
    id: 'outing',
    title: '漫游',
    subtitle: '城中小景、晨昏外出、旅拍手账、拾物陈列与想去清单',
    group: 'daily',
    icon: Compass,
    layout: 'wide',
    enabled: (d) => d?.builtins?.outing === true,
    badge: (d) => (d?.outingNow ? (d.outingNow.isMarket ? '买菜' : '漫游') : null),
    Component: OutingView,
  },
  {
    id: 'dining',
    title: '朝暮小灶',
    shortTitle: '小灶',
    subtitle: '冰箱菜场、烟火下厨、共餐投喂与隐藏彩蛋食谱',
    group: 'daily',
    icon: UtensilsCrossed,
    layout: 'wide',
    enabled: (dashboard) => dashboard?.builtins?.dining === true,
    badge: (d) => (d?.diningNow === 'cooking' ? '下厨' : d?.diningNow === 'dining' ? '用餐' : d?.diningNow === 'leftover' ? '留饭' : null),
    Component: DiningView,
  },
  {
    id: 'schedule',
    title: '日程',
    subtitle: '24h 连续分段计划、动态日型权重与能力工具口子',
    group: 'daily',
    icon: CalendarClock,
    layout: 'wide',
    Component: ScheduleView,
  },
  {
    id: 'calendar',
    title: '日历',
    subtitle: '聚合日程、实录、记忆情绪、手记与纪念日的时光月历',
    group: 'daily',
    icon: CalendarDays,
    layout: 'canvas',
    Component: CalendarView,
  },
  {
    id: 'todo',
    title: '待办',
    subtitle: '三轨待办、共同约定与一起专注屋',
    group: 'daily',
    icon: CheckSquare,
    layout: 'reading',
    badge: (d) => (d?.focusNow ? '专注' : d?.relationship?.promises ? d.relationship.promises : null),
    Component: TodoView,
  },
  {
    id: 'journal',
    title: '生活手记',
    subtitle: '她写下的日常片段与随笔',
    group: 'daily',
    icon: BookOpen,
    layout: 'reading',
    badge: (d) => d?.lettersUnreadCount ? `✉ ${d.lettersUnreadCount}` : d?.journal?.length || null,
    Component: JournalView,
  },
  {
    id: 'memory',
    title: '记忆库',
    subtitle: '完整记忆、观察视角、时间轴与关系脉络',
    group: 'memory',
    icon: Sparkles,
    layout: 'wide',
    badge: (d) => (d?.memory?.records ? d.memory.records : null),
    Component: MemoryView,
  },
  {
    id: 'mind',
    title: '心理轨迹',
    subtitle: '主动开口全能控制台、决策拆解、自定义规则与心理日志',
    group: 'memory',
    icon: Brain,
    layout: 'wide',
    Component: MindView,
  },
  {
    id: 'bond',
    title: '关系与画像',
    subtitle: '亲密度、用户模型依据与人物信念表',
    group: 'memory',
    icon: Heart,
    layout: 'wide',
    badge: (d) => (d?.relationship?.promises ? d.relationship.promises : null),
    Component: BondView,
  },
  {
    id: 'wardrobe',
    title: '衣柜与素材',
    subtitle: '服饰穿搭、人物人设卡、场景与道具共享参考库',
    group: 'studio',
    icon: Shirt,
    layout: 'wide',
    enabled: (d) => d?.builtins?.wardrobe === true,
    Component: WardrobeView,
  },
  {
    id: 'imggen',
    title: '生图工坊',
    subtitle: '云端多协议与本地 ComfyUI 生图、重绘、相册及素材联动',
    group: 'studio',
    icon: Camera,
    layout: 'wide',
    enabled: (d) => d?.builtins?.imggen === true,
    Component: ImggenView,
  },
];
