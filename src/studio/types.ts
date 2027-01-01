/**
 * 朝暮温-夕拾温 · 内置工坊（衣柜与共享素材库 / 预留生图工坊）核心类型定义。
 * 资产目录位于 <dataDir>/studio/library/，衣柜服饰与生图参考图同源共享。
 */

export const STUDIO_LIBRARY_CATEGORIES = ['characters', 'outfits', 'scenes', 'props'] as const;

export type StudioLibraryCategory = (typeof STUDIO_LIBRARY_CATEGORIES)[number];

export const STUDIO_CATEGORY_LABELS: Record<StudioLibraryCategory, string> = {
  characters: '人物人设',
  outfits: '服饰衣柜',
  scenes: '场景库',
  props: '道具库',
};

export const STUDIO_CHIBI_POSES = ['idle', 'sit', 'sleep', 'wave'] as const;

export type StudioBuiltinChibiPose = (typeof STUDIO_CHIBI_POSES)[number];

/** 兼容 4 个内置核心姿态与人物卡自定义的任意姿态 ID（slug）。 */
export type StudioChibiPose = string;

export const STUDIO_CHIBI_POSE_LABELS: Record<StudioBuiltinChibiPose, string> = {
  idle: '站立 / 待机',
  sit: '坐姿 / 专注',
  sleep: '睡觉 / 休息',
  wave: '挥手 / 开心',
};

/** 人物人设卡自定义扩展的 Q 版姿态元数据。 */
export interface StudioCustomChibiPose {
  id: string;
  label: string;
  /** 可选：AI 现画该姿态时的参考动作描写。 */
  promptHint?: string;
  /** 可选：自动联动今日日程的活动/地点匹配关键词。 */
  keywords?: string[];
}

/** 通用本地 ComfyUI LoRA 绑定（键可为 illustrious / anima / moss / krea2 / qwen 或任意自定义架构名）。 */
export interface StudioLoraBinding {
  file: string;
  strength?: number;
  trigger?: string;
}

/** 单个架构下的 LoRA 绑定：兼容单条对象与同架构多条 LoRA 串数组。 */
export type StudioLoraArchBinding = StudioLoraBinding | StudioLoraBinding[];

/** 将单个架构的 LoRA 配置规范展开为有序数组（兼容历史单条对象与多人 LoRA 串数组）。 */
export function normalizeStudioLoraBindings(raw: StudioLoraArchBinding | undefined): StudioLoraBinding[] {
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

/** 统计素材条目在全部架构下绑定的 LoRA 总条数（含同架构多条 LoRA 串）。 */
export function countStudioLoraBindings(loras: Record<string, StudioLoraArchBinding> | undefined): number {
  if (!loras) return 0;
  let total = 0;
  for (const val of Object.values(loras)) {
    total += normalizeStudioLoraBindings(val).length;
  }
  return total;
}

/** 单条素材库记录（服饰、人物、场景或道具）。 */
export interface StudioLibraryEntry {
  id: string;
  category: StudioLibraryCategory;
  name: string;
  aliases: string[];
  tags: string[];
  seasons: string[];
  occasions: string[];
  /** 外观、款式或空间描述，会参与生图提示词拼接。 */
  desc: string;
  /** 人设或内部备注，仅给对话模型看，不发给生图接口。 */
  persona: string;
  /** 神态习惯特点（人物类可选）。 */
  expressions: string;
  /** 默认服饰正名（人物或场景可选）。 */
  defaultOutfit: string;
  /** 情境名称到服饰正名的映射（如 {"睡前":"毛绒睡衣"}）。 */
  outfitByContext: Record<string, string>;
  /** 按本地架构名绑定的 LoRA 映射表（每架构支持单条或多条 LoRA 串）。 */
  loras: Record<string, StudioLoraArchBinding>;
  /** 可选：多人/合影人物卡关联的成员角色 ID 或正名列表（仅人物类有效）。 */
  memberCharacters?: string[];
  /** 封面文件名；留空则取 images[0]。 */
  cover: string;
  /** 该条目下的参考图文件名列表（封面始终排在首位）。 */
  images: string[];
  /** 可选：人物卡绑定的透明底 Q 版房间贴纸（姿态 ID -> chibi/ 下文件名）。 */
  chibiSprites?: Record<string, string>;
  /** 衣柜服饰 ID 对应的姿态贴纸，按姿态 ID 索引文件名。 */
  chibiOutfitSprites?: Record<string, Record<string, string>>;
  /** 人物贴纸姿态对应的衣柜服饰 ID 或名称。 */
  chibiOutfitBindings?: Record<string, string>;
  /** 可选：人物卡自定义扩展的 Q 版姿态清单（除内置 idle/sit/sleep/wave 之外）。 */
  customChibiPoses?: StudioCustomChibiPose[];
  /** 可选：人物卡常驻的 Q 版三视图 / 基准参考图（存放在 chibi/ref.<ext>，独立于常规立绘）。 */
  chibiRef?: string;
  /** 是否为根目录散图条目（无独立子目录与 entry.json）。 */
  loose: boolean;
  updatedAt: number;
}

export interface StudioLibrarySnapshot {
  root: string;
  byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
  problems: string[];
}

export interface WardrobeHistoryItem {
  at: number;
  outfit: string;
  by: 'owner' | 'companion' | 'schedule';
  note?: string;
}

/** 当前穿着状态与换装记录。 */
export interface WardrobeState {
  currentOutfit: string;
  currentOutfitId?: string;
  /** 当前设为默认主角色的人物人设卡 ID（供小房间与生图工坊默认跟随）。 */
  activeCharacterId?: string;
  situation?: string;
  note?: string;
  changedAt: number;
  changedBy: 'owner' | 'companion' | 'schedule';
  /** 最近一次已自动同步过的日程时段键，用于避免同段重复写入或覆盖时段内手动换装。 */
  syncedSegmentKey?: string;
  history: WardrobeHistoryItem[];
}
