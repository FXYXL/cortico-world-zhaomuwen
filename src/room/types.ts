/**
 * 朝暮温-夕拾温 · 内置 2D 温馨小房间核心类型定义。
 * 独立落盘在 <dataDir>/room/，采用统一可交互物件模型，支持实时联动与自定义动作。
 */
import type { StudioChibiPose } from '../studio/types.ts';

export type RoomTheme = 'cream' | 'starlight' | 'sea';

/** 房间内置 SVG 户型壳：bedroom=经典温馨卧室，living=留白客厅/书房通用壳，blank=极简留白画布。 */
export type RoomLayoutPreset = 'bedroom' | 'living' | 'blank';

/** 墙上相框展示模式：pinned=固定指定照片，latest=最新常规照片，daily_shuffle=每日一换，visit_shuffle=每次推门随机一换。 */
export type RoomFrameMode = 'pinned' | 'latest' | 'daily_shuffle' | 'visit_shuffle' | 'starred_shuffle';

export type RoomTimePhase = 'morning' | 'day' | 'dusk' | 'night';

export type RoomWeatherKind = 'clear' | 'cloudy' | 'rain' | 'snow';

/** 房间位置 ID：支持内置 desk/bed/sofa/window/away 以及用户自定义位置 ID。 */
export type RoomSpot = string;

export type RoomBuiltinSpotId = 'desk' | 'bed' | 'sofa' | 'window' | 'away';

/** 房间内的单个角色落位点配置（支持坐标拖拽微调、默认姿态与日程关键词匹配）。 */
export interface RoomSpotConfig {
  id: RoomSpot;
  label: string;
  /** 是否为内置默认点位（不可删，但可自由拖拽调整坐标/缩放/默认姿态/关键词）。 */
  builtin?: boolean;
  /** 是否代表外出离房态（隐藏房间内小人，改为展示桌上外出纸条）。 */
  isAway?: boolean;
  /** 角色站位百分比坐标（4–96）。 */
  x: number;
  y: number;
  /** 该点位的角色贴纸缩放系数（0.45–1.8）。 */
  scale: number;
  /** 落位到此点位时默认使用的 Q 版姿态 ID。 */
  defaultPose: StudioChibiPose;
  /** 自动联动今日日程时的匹配关键词列表（匹配活动名与地点）。 */
  keywords: string[];
}

export type RoomLampMode = 'auto' | 'on' | 'off';

export type RoomPresetCharacter = 'cat' | 'whale';

export type RoomBuiltinObjectKey =
  | 'frame'
  | 'desk_journal'
  | 'wardrobe_rack'
  | 'note_board'
  | 'lamp'
  | 'window';

export type RoomBadgeSource = 'none' | 'journal' | 'outfit' | 'todos' | 'weather' | 'note';

/** 房间内任意物件或热点的可自定义点击动作。 */
export type RoomAction =
  | { type: 'souvenir'; keepsakeId: string }
  | { type: 'navigate'; target: string; subTab?: string }
  | { type: 'open_lightbox'; galleryId?: string }
  | { type: 'room_note' }
  | { type: 'toggle_lamp' }
  | { type: 'wear_outfit' }
  | { type: 'invite'; kind: 'journal' | 'plan' | 'draw'; prompt?: string }
  | { type: 'open_url'; url: string }
  | { type: 'send_cue'; text: string };

export interface RoomObjectImageRef {
  kind: 'builtin' | 'room_asset' | 'gallery';
  ref: string;
}

export interface RoomObject {
  id: string;
  label: string;
  builtinKey?: RoomBuiltinObjectKey;
  visible: boolean;
  /** 相对房间画布的百分比坐标（0–100）。 */
  x: number;
  y: number;
  scale: number;
  zIndex: number;
  image?: RoomObjectImageRef;
  badge?: RoomBadgeSource;
  action: RoomAction;
}

export interface RoomNote {
  id: string;
  by: 'owner' | 'companion';
  text: string;
  at: number;
}

/** 单个房间的独立配置视图（主房 id='main'，其余由用户自由创建，最多共 8 间）。 */
export interface RoomSpace {
  id: string;
  name: string;
  /** 主房间固定为 true（不可删除）。 */
  builtin?: boolean;
  layoutPreset: RoomLayoutPreset;
  /** 房间级匹配关键词（日程未命中具体点位时按房间名与关键词跨房自动寻路）。 */
  keywords: string[];
  theme: RoomTheme;
  lampMode: RoomLampMode;
  background: {
    mode: 'svg' | 'custom';
    dayAsset?: string;
    nightAsset?: string;
  };
  frameGalleryId?: string;
  frameMode?: RoomFrameMode;
  objects: RoomObject[];
  spots: RoomSpotConfig[];
}

export interface RoomSpaceSummary {
  id: string;
  name: string;
  builtin?: boolean;
  layoutPreset: RoomLayoutPreset;
  keywords: string[];
  theme: RoomTheme;
  isOccupied: boolean;
  spotCount: number;
  objectCount: number;
}

export interface RoomState {
  theme: RoomTheme;
  lampMode: RoomLampMode;
  background: {
    mode: 'svg' | 'custom';
    dayAsset?: string;
    nightAsset?: string;
  };
  character: {
    /** library=优先取人物人设卡里的 Q 版贴纸；preset=直接使用内置猫猫/小鲸鱼预设。 */
    mode: 'library' | 'preset';
    characterId?: string;
    presetId: RoomPresetCharacter;
    /** 手动停留所在房间 ID（缺省默认主房 'main'）。 */
    manualRoomId?: string;
    manualSpot?: RoomSpot;
    manualPose?: StudioChibiPose;
    manualStatus?: string;
    manualSetAt?: number;
    dining?: { sessionId: string; at: number; status: string };
    outing?: { sessionId: string; status: string; at: number };
  };
  /** 主房间墙上相框绑定的相册照片 ID（留空时自动按 frameMode 展示）。 */
  frameGalleryId?: string;
  /** 主房间墙上相框展示模式（缺省兼容旧数据：有 frameGalleryId 为 pinned，否则 latest）。 */
  frameMode?: RoomFrameMode;
  /** 主房间显示名称（默认「温馨主卧」）。 */
  mainRoomName?: string;
  /** 主房间内置 SVG 户型壳（默认 'bedroom'）。 */
  mainLayoutPreset?: RoomLayoutPreset;
  /** 主房间级关键词（默认 ['卧室', '主卧', '房间']）。 */
  mainKeywords?: string[];
  /** 全局共用的家庭留言纸条板（跨所有房间可见，不漏看）。 */
  notes: RoomNote[];
  lastOwnerNotesReadAt?: number;
  /** 主房间的摆件与内置热点清单。 */
  objects: RoomObject[];
  /** 主房间位置清单（内置 5 个默认位置 + 用户自定义任意位置，支持鼠标拖拽微调站位坐标）。 */
  spots: RoomSpotConfig[];
  /** 用户额外新建的其他房间列表（最多 7 间，与主房合计最多 8 间）。 */
  extraRooms?: RoomSpace[];
  updatedAt: number;
}

/** 融合了时间、天气、日程、衣柜、相册、手记与待办后的实时房间渲染快照。 */
export interface RoomSnapshot {
  state: RoomState;
  character: {
    spritePose: StudioChibiPose;
    matchedOutfitSticker?: string;
  };
  stats: {
    unreadCompanionNotesCount: number;
  };
  /** 当前正在查看的房间 ID（默认等于角色当前所在房间）。 */
  viewingRoomId: string;
  /** 当前正在查看的房间完整独立配置（含底图、摆件、点位、暖灯与相框）。 */
  viewingRoom: RoomSpace;
  /** 角色此刻真实所在的房间 ID（外出态统一归主房 'main'）。 */
  occupiedRoomId: string;
  /** 全部房间门牌摘要列表（用于顶部门牌切换栏与「去找她」跳转）。 */
  roomsSummary: RoomSpaceSummary[];
  env: {
    date: string;
    time: string;
    phase: RoomTimePhase;
    weatherKind: RoomWeatherKind;
    weatherText: string;
    temp?: number;
    city?: string;
    lampOn: boolean;
  };
  presence: {
    roomId: string;
    roomName: string;
    spot: RoomSpot;
    spotLabel: string;
    isAway: boolean;
    x: number;
    y: number;
    scale: number;
    pose: StudioChibiPose;
    statusText: string;
    activity: string;
    location: string;
    awayNote?: string;
    source: 'manual' | 'schedule' | 'state';
  };
  sprite: {
    source: 'library' | 'preset' | 'none';
    pose: StudioChibiPose;
    label: string;
    dataUrl: string;
  };
  backgroundDataUrl?: string;
  frame: {
    mode?: RoomFrameMode;
    galleryId?: string;
    filename?: string;
    prompt?: string;
    dataUrl?: string;
  };
  links: {
    currentOutfit: string;
    latestJournalText: string;
    latestJournalDate: string;
    openTodosCount: number;
    openPromisesCount: number;
    unreadOwnerNotesCount: number;
    customAssetDataUrls: Record<string, string>;
    souvenirIcons?: Record<string, string>;
  };
  availableCharacters: Array<{
    id: string;
    name: string;
    poses: StudioChibiPose[];
    customPoses?: Array<{ id: string; label: string; keywords?: string[] }>;
  }>;
  /** 当前展示角色的完整姿态列表（内置 4 姿态 + 人物卡自定义姿态，供房间预览与 AI 工具使用）。 */
  activeCharacterPoses: Array<{
    id: StudioChibiPose;
    label: string;
    hasSprite: boolean;
    builtin: boolean;
    keywords?: string[];
  }>;
  /** 人物人设库中当前设定的默认主角色 ID（单卡时自动指向唯一人物卡）。 */
  activeCharacterId?: string;
}

/** 嵌入「此刻」页签的轻量迷你房间橱窗摘要。 */
export interface RoomNowPreview {
  roomId?: string;
  roomName?: string;
  layoutPreset?: RoomLayoutPreset;
  theme: RoomTheme;
  phase: RoomTimePhase;
  weatherKind: RoomWeatherKind;
  weatherText: string;
  lampOn: boolean;
  spot: RoomSpot;
  spotLabel?: string;
  isAway?: boolean;
  spotX?: number;
  spotY?: number;
  spotScale?: number;
  pose: StudioChibiPose;
  statusText: string;
  awayNote?: string;
  latestNoteText?: string;
  latestNoteBy?: 'owner' | 'companion';
  spriteDataUrl?: string;
  frameDataUrl?: string;
  backgroundDataUrl?: string;
  /** 迷你橱窗内同步展示的可见摆件贴纸列表（内置手账矢量或自定义贴图）。 */
  props?: Array<{
    id: string;
    label: string;
    x: number;
    y: number;
    scale: number;
    zIndex: number;
    builtinRef?: string;
    imageDataUrl?: string;
  }>;
}
