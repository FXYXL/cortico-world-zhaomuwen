/**
 * 朝暮温-夕拾温 · 生活引擎核心类型定义。
 * 包含日程计划、真实实录、动态日型、三轨待办、能力槽位与全景时光日历。
 */

export type DayTypeGroup = 'daily' | 'creative' | 'rest' | 'outdoor' | 'work';

export type DayWeekAffinity = 'any' | 'weekday' | 'weekend';

export interface DayTypeDef {
  id: string;
  name: string;
  group: DayTypeGroup;
  enabled: boolean;
  baseWeight: number;
  weekAffinity: DayWeekAffinity;
  guide: string;
  /** 是否属于工作/上班类日型。 */
  isWork?: boolean;
}

export interface WeightFactorReason {
  label: string;
  multiplier: number;
}

export interface DynamicWeightEntry {
  dayType: DayTypeDef;
  baseWeight: number;
  effectiveWeight: number;
  probability: number;
  reasons: WeightFactorReason[];
}

export type BuiltinPlanCategory =
  | 'sleep'
  | 'work'
  | 'commute'
  | 'meal'
  | 'outing'
  | 'entertainment'
  | 'personal';

/** 日程事件分类 ID（兼容内置 7 种及任意用户自建分类）。 */
export type PlanItemCategory = string;

export type CategoryBehavior = 'free' | 'busy' | 'asleep';

export type CategoryColorToken = 'accent' | 'amber' | 'sage' | 'plum' | 'rose' | 'slate' | 'teal';

export interface PlanCategoryDef {
  id: string;
  label: string;
  color: CategoryColorToken;
  behavior: CategoryBehavior;
  /** 处于该分类时段时，到达自由时间档位是否允许触发轻唤。 */
  allowFreeWake: boolean;
  /** 自动归类关键词列表（模型未指定分类时按活动名匹配）。 */
  keywords: string[];
  /** 自然切入该分类时段时的开场导语（可选）。 */
  momentIntro?: string;
  /** 内置基础分类标记（可改名配色，不可删除）。 */
  builtin?: boolean;
}

export interface LifePlanItem {
  /** HH:MM */
  start: string;
  /** HH:MM（最末段可为 24:00） */
  end: string;
  activity: string;
  category: PlanItemCategory;
  location: string;
  detail?: string;
  /** 穿搭/生图/外出/房间预留标准语义字段。 */
  outfit?: string;
  scene?: string;
  props?: string[];
  situation?: string;
  with?: string[];
  roomPose?: string;
  actionId?: string;
  linkedTodoId?: string;
  meta?: Record<string, unknown>;
}

export interface PlanChangeNote {
  at: number;
  by: string;
  note: string;
}

export type DayPlanSource = 'model' | 'template' | 'manual' | 'pending';

export interface DayPlan {
  date: string;
  dayType: { id: string; name: string; group?: DayTypeGroup };
  work: boolean;
  lockedDayType?: boolean;
  title: string;
  mood: string;
  items: LifePlanItem[];
  source: DayPlanSource;
  by: string;
  generatedAt: number;
  changes: PlanChangeNote[];
}

export interface ActualActivityRecord {
  id: string;
  at: number;
  hm: string;
  activity: string;
  note: string;
  category?: PlanItemCategory;
  actionId?: string;
  sourceRef?: string;
  rememberedId?: string;
}

export interface DayActual {
  date: string;
  done: ActualActivityRecord[];
  firedSlots: Record<string, number>;
  skippedSlots: Record<string, { at: number; doing: string }>;
  skippedFreeToday: boolean;
  /** 当日已触发过定时写手记提醒的时间戳（防重复）。 */
  journalRemindedAt?: number;
}

export type TodoTrack = 'promise' | 'whisper' | 'personal';

export type TodoStatus = 'open' | 'done' | 'dropped';

export type TodoRepeat = 'none' | 'daily' | 'weekly' | 'monthly';

export type TodoPriority = 'low' | 'normal' | 'high';

export interface LocalTodoItem {
  id: string;
  track: 'whisper' | 'personal';
  text: string;
  note?: string;
  status: TodoStatus;
  dueDate?: string;
  dueText?: string;
  priority: TodoPriority;
  repeat: TodoRepeat;
  shareWithCompanion: boolean;
  source: 'owner' | 'companion';
  sourceActivity?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

/** 面向前端与工具的统一三轨待办视图条目（含直连 memoryStore 的共同约定）。 */
export interface UnifiedTodoItem {
  id: string;
  track: TodoTrack;
  text: string;
  note?: string;
  status: TodoStatus;
  dueDate?: string;
  dueText?: string;
  priority: TodoPriority;
  repeat: TodoRepeat;
  shareWithCompanion: boolean;
  source: 'owner' | 'companion' | 'memory';
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  memoryId?: string;
}

export type BuiltinCapabilitySlotId = 'wardrobe' | 'places' | 'dining' | 'outing' | 'imggen' | 'room' | 'neighborhood';

export interface PlanContextSectionsConfig {
  dayTypeAndWeight: boolean;
  holidayAndSpecial: boolean;
  upcomingMilestones: boolean;
  weather: boolean;
  recentEmotion: boolean;
  recentMemories: boolean;
  onThisDayMemories: boolean;
  recentActuals: boolean;
  dueTodos: boolean;
  preferences: boolean;
  capabilityTools: boolean;
  suggestedActions: boolean;
  neighborhood: boolean;
}

export interface PlanContextLimitsConfig {
  recentMemories: number;
  onThisDayMemories: number;
  recentActuals: number;
  dueTodos: number;
  preferences: number;
  suggestedActions: number;
  upcomingMilestones: number;
}

export interface PlanContextConfig {
  sections: PlanContextSectionsConfig;
  limits: PlanContextLimitsConfig;
  standingPrompt: string;
}

export interface PlanContextPreviewPayload {
  date: string;
  weekday: string;
  dayTypeName: string;
  text: string;
  charCount: number;
  lineCount: number;
  estimatedTokens: number;
  neighborhoodEnabled: boolean;
  appointmentCount: number;
}

/** 能力槽位 ID（兼容内置 7 个标准槽位及任意用户自建槽位）。 */
export type CapabilitySlotId = string;

export type CapabilityProviderMode = 'off' | 'external' | 'builtin';

/** 能力槽位允许生效的生命周期触发时机。 */
export type CapabilityTriggerStage = 'plan' | 'moment' | 'free' | 'env';

/** 时段切换提示中的展示优先级：primary 主推 / secondary 顺带。 */
export type CapabilitySlotPriority = 'primary' | 'secondary';

export interface ToolStepSpec {
  toolName: string;
  purpose: string;
  argsHint?: string;
}

export interface CapabilitySlotConfig {
  slot: CapabilitySlotId;
  label: string;
  description: string;
  provider: CapabilityProviderMode;
  /** 是否为内置标准槽位（不可删除）。 */
  builtin?: boolean;
  /** 未来当本插件内置对应能力时设为 true。 */
  builtinAvailable?: boolean;
  builtinTool?: string;
  /** 触发时机多选：plan(规划前) / moment(时段切换) / free(自由轻唤) / env(常驻背景)。 */
  triggerStages: CapabilityTriggerStage[];
  /** 绑定的事件分类 ID 列表；为空表示任意非睡眠分类均可触发。 */
  triggerCategories: string[];
  /** 时段切换提示中的优先级。 */
  priority: CapabilitySlotPriority;
  prepareTools: ToolStepSpec[];
  executeTools: ToolStepSpec[];
  promptNote: string;
}

export type ActionCategory = 'entertainment' | 'meal' | 'outing' | 'creative' | 'social' | 'other';

export type TimeWindowTag = 'morning' | 'noon' | 'afternoon' | 'evening' | 'night';

export interface CustomActivityAction {
  id: string;
  name: string;
  category: ActionCategory;
  enabled: boolean;
  dayTypes: string[];
  timeWindows: TimeWindowTag[];
  description: string;
  tools: ToolStepSpec[];
  roomPose?: string;
  cooldownHours: number;
  weight: number;
}

export interface LifeCapabilitiesConfig {
  categories: PlanCategoryDef[];
  slots: CapabilitySlotConfig[];
  actions: CustomActivityAction[];
}

export type ReminderStylePreset = 'quiet' | 'daily' | 'lively';

export interface WeatherChangePoint {
  hm: string;
  code: number;
  text: string;
  temp: number;
}

export interface DayWeatherRecord {
  date: string;
  city: string;
  minTemp: number;
  maxTemp: number;
  dominantCode: number;
  dominantText: string;
  latestTemp?: number;
  latestAt?: string;
  precipProb?: number;
  changes: WeatherChangePoint[];
  isForecast?: boolean;
}

export type MilestoneKind = 'anniversary' | 'moment' | 'countdown';

export type MilestoneTheme = 'rose' | 'amber' | 'sage' | 'plum';

export interface MilestoneNoteEntry {
  id: string;
  author: 'user' | 'companion';
  text: string;
  mood?: string;
  createdAt: string;
}

export interface MilestoneCard {
  id: string;
  date: string;
  title: string;
  kind: MilestoneKind;
  repeatYearly: boolean;
  theme: MilestoneTheme;
  userNote: string;
  userUpdatedAt?: string;
  companionNote: string;
  companionMood?: string;
  companionUpdatedAt?: string;
  /** 后续双人追加的时光续写时间线（保留原有首条 userNote/companionNote 零迁移兼容）。 */
  entries?: MilestoneNoteEntry[];
  author: 'user' | 'companion' | 'both';
  memoryId?: string;
  /** 可选：关联的生图相册封面图片 ID。 */
  coverGalleryId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UpcomingMilestone {
  id: string;
  title: string;
  kind: MilestoneKind;
  theme: MilestoneTheme;
  originDate: string;
  nextDate: string;
  daysLeft: number;
  years?: number;
  label: string;
}

export type CalendarOutingItem = import('../outing/types.ts').OutingTrip;

export interface CalendarNeighborhoodPlanItem {
  planId: string;
  date: string;
  startHm: string;
  endHm: string;
  kind: 'dining' | 'outing' | 'lounge' | 'visit';
  title: string;
  status: 'proposed' | 'confirmed' | 'active' | 'completed' | 'missed' | 'cancelled';
  proposerId: string;
  proposerName: string;
  isMine: boolean;
  myStatus?: 'invited' | 'accepted' | 'reschedule' | 'declined';
  members: Array<{ peerId: string; displayName: string; status: 'invited' | 'accepted' | 'reschedule' | 'declined' }>;
}

export interface CalendarNeighborhoodMealItem {
  activityId: string;
  title: string;
  mode: 'cook' | 'delivery' | 'dine_out';
  finishedAt: number;
  dishes: string[];
  participants: Array<{ peerId: string; displayName: string }>;
}

export interface CalendarNeighborhoodTripItem {
  activityId: string;
  title: string;
  placeName: string;
  finishedAt: number;
  spots: string[];
  participants: Array<{ peerId: string; displayName: string }>;
}

export interface CalendarNeighborhoodDayData {
  plans: CalendarNeighborhoodPlanItem[];
  meals: CalendarNeighborhoodMealItem[];
  trips: CalendarNeighborhoodTripItem[];
}

export interface CalendarDaySummary {
  focusMinutes?: number;
  diningCount?: number;
  diningSummary?: string[];
  outingCount?: number;
  outingPlaces?: string[];
  outingCompanions?: string[];
  neighborhoodPlanCount?: number;
  neighborhoodPendingRsvpCount?: number;
  neighborhoodMealCount?: number;
  neighborhoodTripCount?: number;
  date: string;
  dayTypeName: string;
  dayTypeId: string;
  planSource: DayPlanSource | 'none';
  planCount: number;
  actualCount: number;
  memoryCount: number;
  journalCount: number;
  dominantEmotion: string | null;
  todoDueCount: number;
  holidayName: string;
  specialLabel: string;
  /** 农历紧凑标签（初一显示月名，其余显示日名）。 */
  lunarShort: string;
  /** 农历完整标签（如腊月廿八）。 */
  lunarFull: string;
  /** 二十四节气名（非节气日为空）。 */
  solarTerm: string;
  /** 法定放假「休」或调休补班「班」。 */
  statutoryType?: 'off' | 'work';
  /** 法定放假/调休名称。 */
  statutoryName?: string;
  /** 当日或明日预报天气摘要。 */
  weather?: {
    city: string;
    code: number;
    text: string;
    minTemp: number;
    maxTemp: number;
    latestTemp?: number;
    isForecast?: boolean;
  } | null;
  /** 当日命中的自定义纪念卡片数量。 */
  milestoneCount: number;
  /** 当日主纪念卡片标签。 */
  milestoneLabel: string;
  /** 当日生图相册照片数量。 */
  galleryCount: number;
}

export interface CalendarMonthPayload {
  month: string;
  today: string;
  days: CalendarDaySummary[];
  upcomingMilestones: UpcomingMilestone[];
}
