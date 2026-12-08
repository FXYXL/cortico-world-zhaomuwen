/**
 * 朝暮温-夕拾温 · 内置 2D 温馨小房间核心类型定义。
 * 独立落盘在 <dataDir>/room/，采用统一可交互物件模型，支持实时联动与自定义动作。
 */
import type { StudioChibiPose } from '../studio/types.ts';

export type RoomTheme = 'cream' | 'starlight' | 'sea';

export type RoomTimePhase = 'morning' | 'day' | 'dusk' | 'night';

export type RoomWeatherKind = 'clear' | 'cloudy' | 'rain' | 'snow';

export type RoomSpot = 'desk' | 'bed' | 'sofa' | 'window' | 'away';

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
  | { type: 'navigate'; target: string; subTab?: string }
  | { type: 'open_lightbox'; galleryId?: string }
  | { type: 'room_note' }
  | { type: 'toggle_lamp' }
  | { type: 'wear_outfit' }
  | { type: 'invite'; kind: 'journal' | 'plan' | 'draw' }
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
    manualSpot?: RoomSpot;
    manualPose?: StudioChibiPose;
    manualStatus?: string;
    manualSetAt?: number;
  };
  /** 墙上相框绑定的相册照片 ID（留空时自动展示最新相册照片）。 */
  frameGalleryId?: string;
  notes: RoomNote[];
  objects: RoomObject[];
  updatedAt: number;
}

/** 融合了时间、天气、日程、衣柜、相册、手记与待办后的实时房间渲染快照。 */
export interface RoomSnapshot {
  state: RoomState;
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
    spot: RoomSpot;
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
  };
  availableCharacters: Array<{
    id: string;
    name: string;
    poses: StudioChibiPose[];
  }>;
}

/** 嵌入「此刻」页签的轻量迷你房间橱窗摘要。 */
export interface RoomNowPreview {
  theme: RoomTheme;
  phase: RoomTimePhase;
  weatherKind: RoomWeatherKind;
  weatherText: string;
  lampOn: boolean;
  spot: RoomSpot;
  pose: StudioChibiPose;
  statusText: string;
  awayNote?: string;
  latestNoteText?: string;
  latestNoteBy?: 'owner' | 'companion';
  spriteDataUrl?: string;
  frameDataUrl?: string;
}
