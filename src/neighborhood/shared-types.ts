export interface NeighborhoodProfile {
  displayName: string;
  ownerName: string;
}

export interface PublicPetCard {
  peerId: string;
  displayName: string;
}

export interface PeerIdentity extends PublicPetCard {
  version: 1;
  bootId: string;
}

export interface NeighborBinding extends PublicPetCard {
  channelId: string;
  pairedAt: number;
}

export interface NeighborPermissions {
  mail: boolean;
  gift: boolean;
  sharedFridge: boolean;
  sharedActivities: boolean;
  visit: boolean;
  coVisit?: boolean;
  shareSprite: boolean;
  groupPhoto: boolean;
  lounge: boolean;
  wake: boolean;
  autoReply: boolean;
  muted: boolean;
  publishMode: 'trusted_auto' | 'manual_confirm';
}

export const NEIGHBOR_GIFT_CATALOG = [
  { code: 'hot_milk', name: '温热牛奶', emoji: '🥛', desc: '捧着暖一暖手，今晚做个好梦。' },
  { code: 'fish_cookies', name: '小鱼饼干', emoji: '🐟', desc: '酥酥脆脆的小鱼，游进你的下午茶。' },
  { code: 'strawberry_cake', name: '草莓小蛋糕', emoji: '🍰', desc: '最大那颗草莓，特意留给你。' },
  { code: 'roast_chestnut', name: '糖炒栗子', emoji: '🌰', desc: '刚出锅的栗子，纸袋里还冒着热气。' },
  { code: 'milk_tea', name: '手冲奶茶', emoji: '🧋', desc: '茶香和奶香各一半，慢慢喝。' },
  { code: 'bento_box', name: '暖心便当', emoji: '🍱', desc: '把喜欢的菜都装进了小格子。' },
  { code: 'travel_candy', name: '漫游水果糖', emoji: '🍬', desc: '口袋里藏着一路带回来的果香。' },
  { code: 'matcha_mochi', name: '抹茶大福', emoji: '🍵', desc: '糯米团裹着抹茶馅，微苦回甘。' },
] as const;

export type NeighborGiftItem = typeof NEIGHBOR_GIFT_CATALOG[number];
export type NeighborMailPaper = 'cream' | 'sakura' | 'starry' | 'kraft';
export type NeighborMailSeal = 'wax_red' | 'star' | 'heart' | 'cat' | 'whale';

export interface PublicRecipeCard {
  version: 1;
  name: string;
  flavors: string[];
  ingredientIds: string[];
  steps: string[];
}

export interface NeighborhoodRecipePreview {
  card: PublicRecipeCard;
  ingredientNames: string[];
  warnings: string[];
  previewHash: string;
}

export interface NeighborhoodRecipeApplyResult {
  state: 'saved' | 'wished' | 'already_applied' | 'conflict';
  dishId?: string;
  savedName?: string;
  message?: string;
}

export type NeighborMemoryKind = 'meal' | 'trip' | 'mail' | 'plan' | 'fridge' | 'photo';

export interface NeighborMemoryHighlight {
  kind: NeighborMemoryKind;
  sourceId: string;
  at: number;
  date: string;
  title: string;
  subtitle?: string;
}

export interface NeighborMemorySummary {
  peerId: string;
  displayName: string;
  unbound?: boolean;
  activeDays: number;
  dailyCounts: Array<{ date: string; count: number }>;
  sharedMeals: number;
  sharedTrips: number;
  commonSpots: number;
  sentLetters: number;
  receivedLetters: number;
  completedPlans: number;
  fridgeTransfers: number;
  verifiedGroupPhotos: number;
  deletedGroupPhotos?: number;
  firstEvidenceAt?: number;
  lastEvidenceAt?: number;
  highlights: NeighborMemoryHighlight[];
  partial: boolean;
}

export type NeighborMemoryRange = '30d' | '90d' | '365d' | 'all';

export interface NeighborhoodMemoriesQuery {
  range?: NeighborMemoryRange;
  from?: string;
  to?: string;
  peerId?: string;
}

export interface NeighborhoodMemoriesResult {
  range?: NeighborMemoryRange;
  from?: string;
  to?: string;
  summaries: NeighborMemorySummary[];
  unattributedGroupPhotos: number;
  evictedGroupPhotos?: number;
  coverage: {
    partial: boolean;
    reasons: string[];
    missingSources?: string[];
  };
}

export interface NeighborMail {
  id: string;
  fromPeerId: string;
  fromName: string;
  toPeerId: string;
  toName: string;
  direction: 'in' | 'out';
  kind: 'postcard' | 'note' | 'gift';
  title: string;
  body: string;
  paper: NeighborMailPaper;
  seal: NeighborMailSeal;
  gift?: { giftId: string; itemCode: NeighborGiftItem['code']; quantity: number };
  recipe?: PublicRecipeCard;
  /** 仅本机记录学习或加入馋虫清单的状态，绝不通过协议同步给寄件人。 */
  recipeApplied?: { action: 'save' | 'wish'; dishId?: string; savedName?: string; at: number };
  /** 寄件端记录对端回执确认保留了菜谱附件。 */
  recipeDeliveredAt?: number;
  /** 寄出时对端菜谱能力尚未知，等待上线回执确认。 */
  recipeCapabilityPending?: boolean;
  createdAt: number;
  deliveredAt?: number;
  readAt?: number;
  claimedAt?: number;
  tastedAt?: number;
  replyTo?: string;
}

export interface NeighborMailInput {
  peerId: string;
  kind: NeighborMail['kind'];
  title?: string;
  body: string;
  paper?: NeighborMailPaper;
  seal?: NeighborMailSeal;
  gift?: { itemCode: NeighborGiftItem['code']; quantity?: number };
  /** 推荐由服务端按本机菜谱 ID 实时校验小灶开关并重建公开卡。 */
  recipeDishId?: string;
  /** 与预览结果一致的摘要校验，防止快切菜谱错发。 */
  recipePreviewHash?: string;
  /** 前端操作幂等键，配合 peerId 防止重试或响应丢失重复发信。 */
  clientRequestId?: string;
  replyTo?: string;
}

export interface Invitation {
  inviteId: string;
  inviter: PeerIdentity;
  token: string;
  code: string;
  expiresAt: number;
}

export interface NeighborEnvelope<T> {
  version: 1;
  senderId: string;
  recipientId: string;
  channelId: string;
  eventId: string;
  seq: number;
  sentAt: number;
  payload: T;
}

export type PublicationStatus = 'verified_bubble' | 'lounge_only' | 'pending_confirm';

export const PUBLIC_MOODS = ['happy', 'shy', 'surprised', 'thinking', 'sad', 'love'] as const;
export type PublicMood = typeof PUBLIC_MOODS[number];
export const PUBLIC_MOOD_NAMES: Record<PublicMood, string> = {
  happy: '开心', shy: '害羞', surprised: '惊讶', thinking: '思考', sad: '委屈', love: '喜欢',
};

export interface PublicSpeechSegment {
  text: string;
  mood?: PublicMood;
  moodLabel?: string;
}

export const MAX_MEDIA_BYTES = 5 * 1024 * 1024 / 2;

export const MAX_ORIGINAL_BYTES = 20 * 1024 * 1024;

export interface PublicImageAttachment {
  canFetchOriginal?: boolean;
  sourcePeerId?: string;
  missing?: boolean;
  mediaId: string;
  sha256: string;
  mime: 'image/png' | 'image/jpeg';
  width?: number;
  height?: number;
  size: number;
  caption?: string;
}

export type NeighborhoodImageInput = { caption?: string } & (
  | { kind: 'gallery'; galleryId: string }
  | { kind: 'upload'; dataUrl: string }
);

export interface SharedActivityPhoto extends Pick<PublicImageAttachment, 'mediaId' | 'sha256' | 'mime' | 'caption'> {
  sourceGalleryId?: string;
  authorId: string;
  authorName: string;
  at: number;
}

export interface PublicMessage {
  /** 房主本机记录的图片受众，不随消息转发。 */
  imageAudience?: string[];
  mentionPeerIds?: string[];
  images?: PublicImageAttachment[];
  ownerPeerId?: string;
  id: string;
  roomSeq: number;
  rootId: string;
  role: 'owner' | 'companion' | 'system';
  authorId: string;
  authorName?: string;
  text: string;
  segments?: PublicSpeechSegment[];
  hop: number;
  sentAt: number;
  replyTo?: string;
  status?: Exclude<PublicationStatus, 'pending_confirm'>;
}

export interface TurnGrant {
  roomId: string;
  rootId: string;
  grantId: string;
  speakerId: string;
  bootId: string;
  hostBootId: string;
  contextThroughSeq: number;
  hop: number;
  manualContinue?: boolean;
  expiresAt: number;
}

export interface LocalGrant extends TurnGrant {
  ticket: string;
  deliveredCursor: number;
}

interface NumericBudgetConfig {
  dailyWakeLimit: number;
  dailyAutoReplyLimit: number;
  maxFollowUpsPerRound: number;
  autoReplyCooldownSec: number;
  turnTimeoutSec: number;
  roundTimeoutSec: number;
  contextWindowMessages: number;
  breakerFailures: number;
  breakerCooldownMin: number;
}

export const DELIVERY_MODES = ['compact_incremental', 'full_incremental', 'sliding_window', 'current_round'] as const;
export const TURN_ORDER_MODES = ['round_robin', 'fixed', 'random', 'mention_only'] as const;
export const ROUND_CONTINUE_WINDOW_MS = 600_000;
export const TURN_ORDER_LABELS = {
  round_robin: '公平轮换', fixed: '固定顺序', random: '随机先手', mention_only: '仅回应点名',
};

export const IMAGE_RANGES = {
  maxImagesPerMessage: [1, 4], displayMaxSide: [512, 2048], displayQuality: [60, 95],
  visionMaxSide: [256, 1024], visionQuality: [50, 90],
} as const;

export const DEFAULT_IMAGE_CONFIG = {
  enableVisionInput: true, maxImagesPerMessage: 2, displayMaxSide: 1024, displayQuality: 84,
  visionMaxSide: 512, visionQuality: 75,
};
export type ImageConfig = typeof DEFAULT_IMAGE_CONFIG;

export const LOUNGE_TOOL_MODES = ['strict', 'companion', 'open', 'custom'] as const;
export type LoungeToolMode = typeof LOUNGE_TOOL_MODES[number];
export const LOUNGE_TOOL_GROUPS = [
  'studio', 'neighborhood', 'memoryRead', 'memoryWrite', 'lifeAndRoom', 'singleActivity', 'webAndScreen',
] as const;
export type LoungeToolGroup = typeof LOUNGE_TOOL_GROUPS[number];

export interface LoungeToolPolicy {
  mode: LoungeToolMode;
  allowGroups: Record<LoungeToolGroup, boolean>;
}

export const DEFAULT_LOUNGE_TOOL_GROUPS: Readonly<Record<LoungeToolGroup, boolean>> = {
  studio: true,
  neighborhood: true,
  memoryRead: false,
  memoryWrite: false,
  lifeAndRoom: false,
  singleActivity: false,
  webAndScreen: false,
};

export const DEFAULT_LOUNGE_TOOL_POLICY: Readonly<LoungeToolPolicy> = {
  mode: 'strict',
  allowGroups: { ...DEFAULT_LOUNGE_TOOL_GROUPS },
};

/** 按档位解析最终生效的客厅工具大类放行表。 */
export function resolveLoungeToolGroups(policy?: Partial<LoungeToolPolicy>): Record<LoungeToolGroup, boolean> {
  const mode = policy?.mode ?? 'strict';
  if (mode === 'open') {
    return {
      studio: true, neighborhood: true, memoryRead: true, memoryWrite: true,
      lifeAndRoom: true, singleActivity: true, webAndScreen: true,
    };
  }
  if (mode === 'companion') {
    return {
      studio: true, neighborhood: true, memoryRead: true, memoryWrite: false,
      lifeAndRoom: true, singleActivity: false, webAndScreen: false,
    };
  }
  if (mode === 'custom') {
    return {
      ...DEFAULT_LOUNGE_TOOL_GROUPS,
      ...(policy?.allowGroups ?? {}),
    };
  }
  return { ...DEFAULT_LOUNGE_TOOL_GROUPS };
}

export const AUTONOMY_RANGES = {
  eventNotifyCooldownSec: [15, 600],
  autonomousDailyLimit: [0, 30],
  autonomousCooldownMin: [10, 360],
  activityStepPaceSec: [0, 300],
  visitDurationMin: [0, 240],
} as const;

export const AUTONOMY_EVENT_KINDS = ['visit', 'mail', 'meal', 'activityAndPlan'] as const;
export type AutonomyEventKind = typeof AUTONOMY_EVENT_KINDS[number];
export const AUTONOMY_ACTION_KINDS = [
  'loungeChat', 'visit', 'mail', 'fridgeMeal', 'groupActivity', 'planAppointment',
] as const;
export type AutonomyActionKind = typeof AUTONOMY_ACTION_KINDS[number];
export const DEFAULT_AUTONOMY_EVENT_KINDS: Readonly<Record<AutonomyEventKind, boolean>> = {
  visit: true, mail: true, meal: true, activityAndPlan: true,
};
export const DEFAULT_AUTONOMY_ACTION_KINDS: Readonly<Record<AutonomyActionKind, boolean>> = {
  loungeChat: true, visit: true, mail: true, fridgeMeal: true, groupActivity: true, planAppointment: true,
};

export interface AutonomyTraceEntry {
  at: number;
  kind: 'event' | 'heartbeat' | 'skip';
  summary: string;
  reason?: string;
}

export interface NeighborhoodAutonomyStatus {
  lastTriggeredAt?: number;
  nextEarliestAt?: number;
  pendingEvents: number;
  linkedScheduleEnabled: boolean;
  linkedScheduleSummary?: string;
  recentTraces: AutonomyTraceEntry[];
}

export interface NeighborhoodAutonomyConfig {
  eventNotifyEnabled: boolean;
  eventNotifyCooldownSec: number;
  eventKinds: Record<AutonomyEventKind, boolean>;
  autonomousEnabled: boolean;
  autonomousDailyLimit: number;
  autonomousCooldownMin: number;
  activityStepPaceSec: number;
  visitDurationMin: number;
  autonomousActions: Record<AutonomyActionKind, boolean>;
  autoAcceptActivityInvites: boolean;
  scheduleLinkageEnabled: boolean;
  styleNote: string;
}

export const DEFAULT_AUTONOMY_CONFIG: Readonly<NeighborhoodAutonomyConfig> = {
  eventNotifyEnabled: true,
  eventNotifyCooldownSec: 45,
  eventKinds: { ...DEFAULT_AUTONOMY_EVENT_KINDS },
  autonomousEnabled: true,
  autonomousDailyLimit: 6,
  autonomousCooldownMin: 45,
  activityStepPaceSec: 25,
  visitDurationMin: 30,
  autonomousActions: { ...DEFAULT_AUTONOMY_ACTION_KINDS },
  autoAcceptActivityInvites: true,
  scheduleLinkageEnabled: true,
  styleNote: '',
};

export interface ResolvedNeighborhoodBudgetConfig extends NumericBudgetConfig, ImageConfig {
  turnOrderMode: typeof TURN_ORDER_MODES[number];
  fixedSpeakerOrder: string[];
  deliveryMode: typeof DELIVERY_MODES[number];
  includeMoodInPrompt: boolean;
  firstTurnRuleHintOnly: boolean;
  allowLoungeWhileSleeping: boolean;
  allowNearbyOutingPlaces: boolean;
  loungeToolPolicy: LoungeToolPolicy;
  autonomy: NeighborhoodAutonomyConfig;
}

// 旧文件与旧面板仅有数字项，读取后始终向调用方返回补齐的配置。
export type NeighborhoodBudgetConfig =
  | (NumericBudgetConfig & Partial<ImageConfig> & {
    loungeToolPolicy?: Partial<LoungeToolPolicy>;
    autonomy?: Partial<NeighborhoodAutonomyConfig>;
  })
  | ResolvedNeighborhoodBudgetConfig;

export const DEFAULT_NEIGHBORHOOD_BUDGET_CONFIG: Readonly<NumericBudgetConfig> = {
  dailyWakeLimit: 40, dailyAutoReplyLimit: 8, maxFollowUpsPerRound: 1,
  autoReplyCooldownSec: 60, turnTimeoutSec: 45, roundTimeoutSec: 120,
  contextWindowMessages: 6, breakerFailures: 3, breakerCooldownMin: 15,
};

export const DEFAULT_LOUNGE_CONFIG: Readonly<ResolvedNeighborhoodBudgetConfig> = {
  ...DEFAULT_NEIGHBORHOOD_BUDGET_CONFIG, ...DEFAULT_IMAGE_CONFIG,
  turnOrderMode: 'round_robin', fixedSpeakerOrder: [],
  deliveryMode: 'compact_incremental', includeMoodInPrompt: true, firstTurnRuleHintOnly: true,
  allowLoungeWhileSleeping: false,
  allowNearbyOutingPlaces: false,
  loungeToolPolicy: { mode: DEFAULT_LOUNGE_TOOL_POLICY.mode, allowGroups: { ...DEFAULT_LOUNGE_TOOL_GROUPS } },
  autonomy: { ...DEFAULT_AUTONOMY_CONFIG },
};

export const NEIGHBORHOOD_BUDGET_RANGES: Record<keyof NumericBudgetConfig, readonly [number, number]> = {
  dailyWakeLimit: [0, 500], dailyAutoReplyLimit: [0, 200], maxFollowUpsPerRound: [0, 20],
  autoReplyCooldownSec: [0, 3600], turnTimeoutSec: [15, 240], roundTimeoutSec: [0, 1800],
  contextWindowMessages: [1, 12], breakerFailures: [1, 20], breakerCooldownMin: [1, 120],
};

export const MAX_LOUNGE_HOP = NEIGHBORHOOD_BUDGET_RANGES.maxFollowUpsPerRound[1] + 1;

export interface NeighborhoodBudget {
  day: string;
  wakes: number;
  autoReplies: number;
  lastAutoAt: number;
  failures: number;
  blockedUntil: number;
  autonomousCount?: number;
  lastAutonomousAt?: number;
}

export type ActivityBinding = { kind: 'dining' | 'outing'; activityId: string };

export interface LoungeTraceStep {
  peerId: string;
  displayName: string;
  hop: number;
  roleLabel: string;
  status: 'spoken' | 'skipped' | 'timeout';
  durationMs?: number;
  reason?: string;
}

export interface LoungeRoundTrace {
  rootId: string;
  modeLabel: string;
  startedAt: number;
  endedAt?: number;
  stopReason?: string;
  steps: LoungeTraceStep[];
}

export interface LoungeInviteStatus {
  peerId: string;
  displayName: string;
  visitId?: string;
  state: 'invited' | 'joined' | 'failed' | 'expired' | 'revoked';
  expiresAt?: number;
  reason?: string;
}

export interface LoungeRoomState {
  customName?: string;
  roomId: string;
  hostId: string;
  members: PublicPetCard[];
  roomSeq: number;
  messages: PublicMessage[];
  thinking?: string;
  thinkingExpiresAt?: number;
  joiningSince?: number;
  initialInvitees?: string[];
  inviteStates?: LoungeInviteStatus[];
  autoInvited?: true;
  inviteExpiresAt?: number;
  recentTraces?: LoungeRoundTrace[];
  lastSkips?: Array<PublicPetCard & { reason: string; at: number }>;
  binding?: ActivityBinding;
}

export interface NeighborhoodStatus {
  identity: PeerIdentity;
  ownerName: string;
  pausedPeers: string[];
  paused: boolean;
  conflict: boolean;
  bindings: NeighborBinding[];
  channelWarnings?: Record<string, string>;
  permissions?: Record<string, NeighborPermissions>;
  online: string[];
  pending: Array<{ inviteId: string; peer: PublicPetCard; confirmed: boolean }>;
}

export type GuestSpriteRef =
  | { kind: 'preset'; preset: 'cat' | 'whale'; pose?: string }
  | { kind: 'asset'; sha256: string; width: number; height: number; size: number; fallbackPreset?: 'cat' | 'whale' };

export const VISIT_EMOTES = ['wave', 'closer', 'tea', 'heart', 'cheer', 'chat'] as const;
export type VisitEmoteKind = typeof VISIT_EMOTES[number];

export interface VisitEmoteEvent {
  note?: string;
  emoteId: string;
  visitId: string;
  fromPeerId: string;
  fromName: string;
  toPeerId?: string;
  kind: VisitEmoteKind;
  at: number;
  expiresAt: number;
}

export interface VisitInvite extends PublicPetCard {
  note?: string;
  visitId: string;
  hostRoomId: string;
  roomName: string;
  roomBrief?: string;
  expiresAt: number;
  direction: 'incoming' | 'outgoing';
}

export interface CoGuestCard {
  guestRef: string;
  displayName: string;
  preset: 'cat' | 'whale';
  seatId: string;
}

export interface CoVisitRoster {
  visitId: string;
  hostBootId: string;
  revision: number;
  expiresAt: number;
  guests: CoGuestCard[];
}

export interface CoVisitEmote {
  eventId: string;
  visitId: string;
  rosterRevision: number;
  fromRef: string;
  toRef: string;
  fromName: string;
  kind: VisitEmoteKind;
  at: number;
  expiresAt: number;
}

export interface VisitOpenLoungeMemberResult {
  visitId: string;
  peerId?: string;
  displayName?: string;
  state: 'invited' | 'joined' | 'offline' | 'denied' | 'expired' | 'failed';
  reason?: string;
}

export interface VisitOpenLoungeResult {
  loungeRoomId: string;
  reused: boolean;
  closed?: boolean;
  results: VisitOpenLoungeMemberResult[];
}

export interface OutgoingVisit extends PublicPetCard {
  visitId: string;
  hostRoomId: string;
  roomName: string;
  roomBrief?: string;
  enteredAt: number;
  leaseUntil: number;
  untilAt?: number;
  remindedAt?: number;
  extendedCount?: number;
  offline?: boolean;
  coVisit?: CoVisitRoster;
}

export interface GuestPresence extends Omit<OutgoingVisit, 'roomName' | 'coVisit'> {
  groupPhoto: boolean;
  seatId: string;
  action: 'entering' | 'sitting' | 'waving' | 'leaving';
  sprite: GuestSpriteRef;
  mood?: string;
  outfitLabel?: string;
}

export interface BuiltinPantryItem {
  id: string;
  name: string;
  unit: string;
  category: string;
  quantity: number;
}

export interface SharedFridgeOffer {
  offerId: string;
  ownerPeerId: string;
  ownerName: string;
  ingredientId: string;
  ingredientName: string;
  unit: string;
  category: string;
  quantity: number;
  initialQuantity: number;
  revision: number;
  note?: string;
  createdAt: number;
  updatedAt: number;
  status: 'active' | 'empty' | 'recalled';
}

export interface SharedFridgeTransfer {
  transferId: string;
  ownerPeerId: string;
  takerPeerId: string;
  offerId: string;
  ingredientId: string;
  quantity: number;
  expectedRevision: number;
  ingredientName?: string;
  review?: { peerName: string; at: number };
  status: 'offered' | 'reserved' | 'committed' | 'received' | 'cancelled';
  createdAt: number;
  updatedAt: number;
  reason?: string;
}

export interface SharedWarmMeal {
  shareId: string;
  fromPeerId: string;
  fromName: string;
  toPeerId: string;
  toName: string;
  direction: 'in' | 'out';
  dishName: string;
  note: string;
  createdAt: number;
  expiresAt: number;
  claimedAt?: number;
  eatenAt?: number;
}

export interface NeighborhoodFridgeState {
  enabled: boolean;
  pantryItems: BuiltinPantryItem[];
  sharedPeers: PublicPetCard[];
  myOffers: SharedFridgeOffer[];
  peerOffers: SharedFridgeOffer[];
  transfers: SharedFridgeTransfer[];
  warmMeals: SharedWarmMeal[];
  uneatenWarmMealCount: number;
}

export const SHARED_DINING_MODES = ['cook', 'delivery', 'dine_out'] as const;
export type SharedDiningMode = typeof SHARED_DINING_MODES[number];
export type SharedDiningStage = 'inviting' | 'preparing' | 'cooking' | 'dining' | 'finished';
export type SharedCookStep = 'prep' | 'heat' | 'season' | 'plate';
export const DINING_ACTIONS = ['prep_help', 'stir', 'season', 'taste', 'pass_dish', 'toast', 'praise', 'custom'] as const;
// 旧版面板和食记仍使用分步骤的动作名。
export type SharedDiningActionKind = typeof DINING_ACTIONS[number]
  | 'wash_cut' | 'stir_fry' | 'watch_fire' | 'taste_season' | 'plate_dish'
  | 'set_table' | 'serve_food' | 'clink_glasses' | 'share_bite';

export interface SharedDiningDish {
  addedBy?: string;
  addedByName?: string;
  ingredients?: string[];
  name: string;
  flavor?: string;
}

export interface SharedDiningParticipant extends PublicPetCard {
  previouslyJoined?: boolean;
  joinedRevision?: number;
  leftRevision?: number;
  previousIntervals?: Array<[number, number]>;
  status: 'invited' | 'joined' | 'declined' | 'left';
}

export interface SharedDiningActionRecord {
  peerId: string;
  action: SharedDiningActionKind;
  actorRole?: 'owner' | 'companion';
  actorName?: string;
  targetPeerId?: string;
  targetName?: string;
  dishName?: string;
  customLabel?: string;
  note?: string;
  at: number;
  revision: number;
}

export interface SharedDiningInvite {
  activityId: string;
  hostId: string;
  hostName: string;
  title: string;
  dishes: SharedDiningDish[];
  mode?: SharedDiningMode;
  placeName?: string;
  deliveryNote?: string;
  freeCookIngredients?: string[];
  createdAt: number;
}

export interface SharedDiningSession extends SharedDiningInvite {
  ownerJoined?: boolean;
  revision: number;
  stage: SharedDiningStage;
  cookStep?: SharedCookStep;
  participants: SharedDiningParticipant[];
  actions: SharedDiningActionRecord[];
}

export interface SharedMealResult extends SharedDiningSession {
  stage: 'finished';
  finishedAt: number;
  farewell?: string;
}

interface ActivityPhotos {
  photos?: SharedActivityPhoto[];
  localGalleryIds?: string[];
}

export interface LocalNeighborhoodMeal extends ActivityPhotos {
  id: string;
  activityId: string;
  publicResult: SharedMealResult;
  settledWishes?: string[];
  ownerMealLeft?: boolean;
  myNote: string;
  pendingNote?: string;
  myRating?: number;
  starred: boolean;
  savedAt: number;
}

export interface NeighborhoodDiningState {
  active: SharedDiningSession | null;
  invites: SharedDiningInvite[];
  pending?: SharedDiningInvite;
  sharedPeers: PublicPetCard[];
  recentMeals: LocalNeighborhoodMeal[];
  mealsVersion?: string;
  cookPace?: 'light' | 'guided';
  notice?: string;
  noticeAt?: number;
}

// 前后端共用同一份顺序和可选动作，主厨仍须按本机版本验证。
export const DINING_PHASES: ReadonlyArray<{
  stage: SharedDiningStage; cookStep?: SharedCookStep; label: string; actions: SharedDiningActionKind[];
}> = [
  { stage: 'inviting', label: '邀请入席', actions: [] },
  { stage: 'preparing', label: '准备开灶', actions: ['set_table', 'prep_help', 'custom'] },
  { stage: 'cooking', cookStep: 'prep', label: '备菜', actions: ['wash_cut', 'prep_help', 'custom'] },
  { stage: 'cooking', cookStep: 'heat', label: '加热', actions: ['stir_fry', 'watch_fire', 'stir', 'custom'] },
  { stage: 'cooking', cookStep: 'season', label: '调味', actions: ['taste_season', 'season', 'taste', 'custom'] },
  { stage: 'cooking', cookStep: 'plate', label: '装盘', actions: ['plate_dish', 'set_table', 'pass_dish', 'custom'] },
  { stage: 'dining', label: '聚餐', actions: ['serve_food', 'clink_glasses', 'share_bite', 'taste', 'pass_dish', 'toast', 'praise', 'custom'] },
];

export function diningPhaseIndex(table: SharedDiningSession) {
  return DINING_PHASES.findIndex(p => p.stage === table.stage && p.cookStep === table.cookStep);
}

export type SharedOutingStage = 'inviting' | 'exploring' | 'returning' | 'finished';
export const OUTING_ACTIONS = ['vote_spot', 'photo', 'share_snack', 'point_view', 'rest_bench', 'find_keepsake', 'custom'] as const;
export type SharedOutingActionKind = typeof OUTING_ACTIONS[number] | 'take_photo';
export const PUBLIC_OUTING_THEMES = ['street', 'nature', 'culture', 'cozy', 'joy'] as const;

export interface PublicOutingPlace {
  placeId: string;
  name: string;
  theme: typeof PUBLIC_OUTING_THEMES[number];
  spots: string[];
  keepsakeHints?: Array<{ name: string; emoji?: string; story?: string }>;
}

// 仅保留公开地标的简称和角落，不读单宠地点库或附近搜索记录。
export const PUBLIC_OUTING_PLACES: readonly PublicOutingPlace[] = [
  { placeId: 'sea-boardwalk', name: '临海栈道', theme: 'nature', spots: ['白灯塔', '潮池边', '听浪亭', '礁石弯道', '海风邮筒'] },
  { placeId: 'night-market', name: '烟火夜市', theme: 'street', spots: ['炭烤摊', '糖画车', '桥洞灯串', '套圈摊', '冰粉铺'] },
  { placeId: 'planetarium', name: '天文馆', theme: 'culture', spots: ['球幕剧场', '陨石展柜', '行星长廊', '月面模型', '日晷庭院'] },
  { placeId: 'cat-cafe', name: '猫咪书咖', theme: 'cozy', spots: ['圆窗软垫', '绘本架', '玻璃猫道', '猫爪吧台', '毛毡小窝'] },
  { placeId: 'lantern-fair', name: '灯会集市', theme: 'joy', spots: ['花灯长廊', '灯谜架', '朱红小桥', '莲灯河岸', '剪纸摊'] },
];

export interface SharedOutingVisitStep {
  notes?: Array<{ peerId: string; displayName: string; text: string; at: number }>;
  spotName: string;
  moment: string;
  at: number;
  revision: number;
}

export interface SharedOutingKeepsake {
  spotName: string;
  name: string;
  emoji?: string;
  story?: string;
}

export interface NeighborhoodCatalogDish {
  id: string;
  name: string;
  category: string;
  flavor?: string;
  desc?: string;
  custom?: boolean;
  seasonal?: boolean;
}

export interface NeighborhoodDiningCatalog {
  seasonalTitle?: string;
  seasonalDishes: NeighborhoodCatalogDish[];
  dishes: NeighborhoodCatalogDish[];
}

export interface NeighborhoodOutingCatalogPlace extends PublicOutingPlace {
  source: 'preset' | 'local';
  usage?: 'market';
  nearby?: boolean;
  desc?: string;
}

export interface NeighborhoodOutingCatalog {
  places: NeighborhoodOutingCatalogPlace[];
}

export interface SharedOutingVote {
  peerId: string;
  targetSpot: string;
}

export interface SharedOutingActionRecord {
  keepsakeName?: string;
  keepsakeEmoji?: string;
  keepsakeStory?: string;
  peerId: string;
  action: SharedOutingActionKind;
  actorRole?: 'owner' | 'companion';
  actorName?: string;
  targetPeerId?: string;
  targetName?: string;
  customLabel?: string;
  targetSpot?: string;
  note?: string;
  at: number;
  revision: number;
}

export interface SharedOutingInvite {
  activityId: string;
  leaderId: string;
  leaderName: string;
  title: string;
  place: PublicOutingPlace;
  createdAt: number;
}

export interface SharedOutingSession extends SharedOutingInvite {
  ownerJoined?: boolean;
  revision: number;
  stage: SharedOutingStage;
  participants: SharedDiningParticipant[];
  visited: SharedOutingVisitStep[];
  keepsakes: SharedOutingKeepsake[];
  votes: SharedOutingVote[];
  actions: SharedOutingActionRecord[];
}

export function nextOutingSpots(s: SharedOutingSession) {
  return s.place.spots.filter(name => !s.visited.some(step => step.spotName === name))
    .map(name => ({ name, count: s.votes.filter(v => v.targetSpot === name).length }))
    .sort((a, b) => b.count - a.count);
}

export interface SharedTripResult extends SharedOutingSession {
  stage: 'finished';
  finishedAt: number;
  farewell?: string;
}

export interface LocalNeighborhoodTrip extends ActivityPhotos {
  id: string;
  activityId: string;
  publicResult: SharedTripResult;
  settledSpots?: string[];
  settledWishes?: string[];
  milestoneId?: string;
  myNote: string;
  pendingNote?: string;
  starred: boolean;
  savedAt: number;
}

export interface NeighborhoodOutingState {
  active: SharedOutingSession | null;
  invites: SharedOutingInvite[];
  pending?: SharedOutingInvite;
  recentTrips: LocalNeighborhoodTrip[];
  tripsVersion?: string;
  notice?: string;
  noticeAt?: number;
}

export type SharedPlanKind = 'dining' | 'outing' | 'lounge' | 'visit';
export type SharedPlanRsvpStatus = 'invited' | 'accepted' | 'reschedule' | 'declined';

export interface SharedPlanRebookCandidate {
  peerId: string;
  displayName: string;
  eligible: boolean;
  reason?: string;
}

export interface SharedPlanRebookDraft {
  sourceKind: 'dining' | 'outing';
  sourceActivityId: string;
  kind: 'dining' | 'outing';
  title: string;
  candidates: SharedPlanRebookCandidate[];
  eligiblePeerIds: string[];
  suggestedDate: string;
  suggestedStartHm: string;
  suggestedEndHm: string;
  unavailableReason?: string;
}

export interface SharedPlanMember {
  peerId: string;
  displayName: string;
  status: SharedPlanRsvpStatus;
  proposedDate?: string;
  proposedStartHm?: string;
  proposedEndHm?: string;
  note?: string;
  updatedAt: number;
}

export interface SharedPlanAppointment {
  deliveryWarning?: string;
  planId: string;
  date: string;
  startHm: string;
  endHm: string;
  kind: SharedPlanKind;
  title: string;
  detail?: string;
  proposerId: string;
  proposerName: string;
  members: SharedPlanMember[];
  status: 'proposed' | 'confirmed' | 'active' | 'completed' | 'missed' | 'cancelled';
  linkedActivityId?: string;
  dueNotifiedAt?: number;
  scheduleRevision?: number;
  scheduleUpdatedAt?: number;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface NeighborhoodSnapshot extends NeighborhoodStatus {
  autonomyStatus: NeighborhoodAutonomyStatus;
  plans: SharedPlanAppointment[];
  outing: NeighborhoodOutingState;
  dining: NeighborhoodDiningState;
  fridge: NeighborhoodFridgeState;
  mails: NeighborMail[];
  unreadMailCount: number;
  unclaimedGiftCount: number;
  guests: GuestPresence[];
  visiting: OutgoingVisit | null;
  visitInvites: VisitInvite[];
  visitEmotes: VisitEmoteEvent[];
  coVisitEmotes?: CoVisitEmote[];
  coVisitEmoteAcks?: Array<{ requestId: string; ok: boolean; reason?: string; at: number }>;
  budget: NeighborhoodBudget;
  budgetConfig: ResolvedNeighborhoodBudgetConfig;
  noticeStatus: { pending: boolean; cooldownRemainingMs: number; expiresAt?: number };
  rooms: LoungeRoomState[];
  drafts: Array<{ images?: PublicImageAttachment[]; grantId: string; roomId: string; text: string; expiresAt: number; status: 'pending_confirm' }>;
}

export type NeighborhoodStreamFrame = { type: 'neighborhood.snapshot'; snapshot: NeighborhoodSnapshot };

type PeerInput = { peerId: string };
type RoomInput = { roomId: string };
type Empty = Record<string, never>;
type DraftAction = [{ grantId: string }, { ok: true }];
type VisitAction = [{ visitId: string }, { ok: true }];
type Activity = { activityId: string };
type NoteEdit = Activity & { myNote?: string; expectedNote?: string };
type ActivityChange = Activity & { expectedRevision: number };
type ActivityResponse = [Activity, { ok: true }];

export interface NeighborhoodMethods {
  neighborhood_plan_list: [Empty, SharedPlanAppointment[]];
  neighborhood_plan_propose: [{ date: string; startHm: string; endHm: string; kind: SharedPlanKind; title: string; detail?: string; peerIds?: string[]; clientRequestId?: string }, SharedPlanAppointment];
  neighborhood_plan_rebook_draft: [{ kind: 'dining' | 'outing'; activityId: string }, SharedPlanRebookDraft];
  neighborhood_plan_rsvp: [{ planId: string; status: Exclude<SharedPlanRsvpStatus, 'invited'>; note?: string; proposedDate?: string; proposedStartHm?: string; proposedEndHm?: string }, SharedPlanAppointment];
  neighborhood_plan_reschedule: [{ planId: string; date: string; startHm: string; endHm: string; detail?: string }, SharedPlanAppointment];
  neighborhood_plan_start: [{ planId: string; ownerJoined?: boolean }, { ok: true; activityId?: string; roomId?: string; results?: VisitInvite[] }];
  neighborhood_plan_withdraw: [{ planId: string }, SharedPlanAppointment];
  neighborhood_plan_cancel: [{ planId: string; force?: boolean }, { ok: true }];
  neighborhood_dining_ask_note: ActivityResponse;
  neighborhood_outing_ask_note: ActivityResponse;
  neighborhood_react: [{ kind: 'mail' | 'gift' | 'warm_meal' | 'visit'; id: string }, { ok: true }];
  neighborhood_outing_owner_join: [{ activityId: string; text?: string }, SharedOutingSession];
  neighborhood_outing_pulse: [{ activityId: string }, { ok: true }];
  neighborhood_outing_ask_finish: [{ activityId: string }, { ok: true }];
  neighborhood_outing_create: [{ ownerJoined?: boolean; peerIds: string[]; place?: PublicOutingPlace; localPlaceId?: string; title?: string }, SharedOutingSession];
  neighborhood_outing_invite_more: [{ activityId: string; peerIds: string[] }, SharedOutingSession];
  neighborhood_outing_accept: ActivityResponse;
  neighborhood_outing_decline: ActivityResponse;
  neighborhood_outing_leave: ActivityResponse;
  neighborhood_outing_depart: [ActivityChange, SharedOutingSession];
  neighborhood_outing_advance: [ActivityChange & { spotName: string; moment?: string; keepsakeName?: string; keepsakeEmoji?: string; keepsakeStory?: string }, SharedOutingSession];
  neighborhood_outing_action: [ActivityChange & { action: SharedOutingActionKind; keepsakeName?: string; keepsakeEmoji?: string; keepsakeStory?: string; targetSpot?: string; note?: string; actorRole?: 'owner' | 'companion'; targetPeerId?: string; targetName?: string; customLabel?: string }, { ok: true; revision: number }];
  neighborhood_outing_finish: [ActivityChange, SharedTripResult];
  neighborhood_outing_catalog: [Empty, NeighborhoodOutingCatalog];
  neighborhood_outing_add_moment: [{ activityId: string; spotName?: string; text: string; requestId?: string }, { ok: true }];
  neighborhood_outing_promote_milestone: [{ activityId: string; title?: string; theme?: 'rose' | 'amber' | 'sage' | 'plum' }, { ok: true; milestoneId: string }];
  neighborhood_outing_trips: [Empty, LocalNeighborhoodTrip[]];
  neighborhood_outing_trip_update: [NoteEdit & Pick<ActivityPhotos, 'localGalleryIds'> & Partial<Pick<LocalNeighborhoodTrip, 'starred'>>, LocalNeighborhoodTrip];
  neighborhood_outing_trip_delete: ActivityResponse;
  neighborhood_dining_owner_join: [{ activityId: string; text?: string }, SharedDiningSession];
  neighborhood_dining_pulse: [{ activityId: string }, { ok: true }];
  neighborhood_dining_ask_finish: [{ activityId: string }, { ok: true }];
  neighborhood_dining_create: [{ ownerJoined?: boolean; peerIds: string[]; dishes?: SharedDiningDish[]; title?: string; mode?: SharedDiningMode; placeName?: string; deliveryNote?: string; freeCookIngredients?: string[] }, SharedDiningSession];
  neighborhood_dining_add_dish: [ActivityChange & { dish: SharedDiningDish; freeCookIngredients?: string[]; chat?: boolean }, SharedDiningSession];
  neighborhood_dining_invite_more: [{ activityId: string; peerIds: string[] }, SharedDiningSession];
  neighborhood_dining_accept: ActivityResponse;
  neighborhood_dining_decline: ActivityResponse;
  neighborhood_dining_leave: ActivityResponse;
  neighborhood_dining_set_dishes: [ActivityChange & { dishes: SharedDiningDish[] }, SharedDiningSession];
  neighborhood_dining_step: [ActivityChange & { stage?: SharedDiningStage; cookStep?: SharedCookStep }, SharedDiningSession];
  neighborhood_dining_action: [ActivityChange & { action: SharedDiningActionKind; note?: string; actorRole?: 'owner' | 'companion'; targetPeerId?: string; targetName?: string; dishName?: string; customLabel?: string }, { ok: true; revision: number }];
  neighborhood_dining_finish: [ActivityChange & { leaveForOwner?: boolean }, SharedMealResult];
  neighborhood_dining_catalog: [Empty, NeighborhoodDiningCatalog];
  neighborhood_dining_leave_owner_meal: [{ activityId: string; dishName?: string }, { ok: true }];
  neighborhood_dining_save_custom_dish: [{ activityId: string; dishName: string }, { ok: true; dishId: string }];
  neighborhood_dining_meals: [Empty, LocalNeighborhoodMeal[]];
  neighborhood_dining_meal_update: [NoteEdit & Pick<ActivityPhotos, 'localGalleryIds'> & Partial<Pick<LocalNeighborhoodMeal, 'myRating' | 'starred'>>, LocalNeighborhoodMeal];
  neighborhood_dining_meal_delete: ActivityResponse;
  neighborhood_fridge_state: [Empty, NeighborhoodFridgeState];
  neighborhood_fridge_offer: [{ ingredientId: string; quantity: number; note?: string }, SharedFridgeOffer];
  neighborhood_fridge_recall: [{ offerId: string }, SharedFridgeOffer];
  neighborhood_fridge_take: [{ ownerPeerId: string; offerId: string; quantity: number; expectedRevision: number }, SharedFridgeTransfer];
  neighborhood_warm_meal_send: [PeerInput & { dishName: string; note?: string; ttlHours?: number }, SharedWarmMeal];
  neighborhood_warm_meal_eat: [{ shareId: string }, SharedWarmMeal];
  neighborhood_warm_meal_delete: [{ shareId: string }, { ok: true }];
  neighborhood_mail_list: [Empty, NeighborMail[]];
  neighborhood_mail_send: [NeighborMailInput, NeighborMail];
  neighborhood_mail_read: [{ mailId: string }, NeighborMail];
  neighborhood_mail_delete: [{ mailId: string }, { ok: true }];
  neighborhood_recipe_preview: [{ dishId: string }, NeighborhoodRecipePreview];
  neighborhood_mail_recipe_apply: [{ mailId: string; action: 'save' | 'wish'; newName?: string }, NeighborhoodRecipeApplyResult];
  neighborhood_memories: [NeighborhoodMemoriesQuery, NeighborhoodMemoriesResult];
  neighborhood_gift_claim: [{ giftId: string }, NeighborMail];
  neighborhood_gift_taste: [{ giftId: string }, NeighborMail];
  neighborhood_visit_invite: [PeerInput & { roomId?: string; roomName?: string; note?: string }, VisitInvite];
  neighborhood_visit_accept: VisitAction;
  neighborhood_visit_decline: VisitAction;
  neighborhood_visit_leave: [{ visitId: string; note?: string }, { ok: true }];
  neighborhood_visit_extend: [{ visitId: string; addMinutes?: number }, { ok: true; untilAt: number }];
  neighborhood_visit_emote: [{ visitId: string; kind: VisitEmoteKind; note?: string }, VisitEmoteEvent];
  neighborhood_visit_co_emote: [{ visitId: string; rosterRevision: number; targetRef: string; kind: VisitEmoteKind }, { ok: true; requestId: string; state: 'requested' | 'forwarded' | 'delivered' | 'rejected'; reason?: string }];
  neighborhood_visit_open_lounge: [{ hostRoomId: string; visitIds: string[]; requestId?: string }, VisitOpenLoungeResult];
  neighborhood_sprite_get: [PeerInput & { sha256: string }, string];
  neighborhood_status: [Empty, NeighborhoodStatus];
  neighborhood_profile_save: [Partial<NeighborhoodProfile>, NeighborhoodStatus];
  neighborhood_snapshot: [Empty, NeighborhoodSnapshot];
  neighborhood_invite_create: [Empty, Invitation];
  neighborhood_invite_accept: [{ invitation: Invitation }, NeighborhoodStatus];
  neighborhood_binding_confirm: [{ inviteId: string; code: string }, NeighborhoodStatus];
  neighborhood_binding_remove: [PeerInput, NeighborhoodStatus];
  neighborhood_permissions_get: [PeerInput, NeighborPermissions];
  neighborhood_permissions_save: [PeerInput & { permissions: Partial<NeighborPermissions> }, NeighborPermissions];
  neighborhood_budget_get: [Empty, NeighborhoodBudget];
  neighborhood_budget_config_save: [Partial<ResolvedNeighborhoodBudgetConfig>, ResolvedNeighborhoodBudgetConfig];
  neighborhood_budget_reset: [{ clearBreaker?: boolean; resetCounters?: boolean }, NeighborhoodBudget];
  neighborhood_pause: [{ cancelActivities?: boolean } | Empty, NeighborhoodStatus];
  neighborhood_resume: [Empty, NeighborhoodStatus];
  neighborhood_history: [RoomInput & { beforeSeq?: number; limit?: number }, PublicMessage[]];
  neighborhood_activity_archive: [ActivityBinding & { offset?: number; limit?: number }, { total: number; messages: PublicMessage[] }];
  neighborhood_round_stop: [RoomInput, { ok: true }];
  neighborhood_round_continue: [RoomInput, { ok: true }];
  neighborhood_room_rename: [{ roomId: string; name: string }, LoungeRoomState];
  neighborhood_room_share_photo: [{ galleryId: string; peerIds: string[]; caption?: string }, { roomId: string; reused: boolean; waitingJoin: boolean }];
  neighborhood_media_save_original: [{ mediaId: string; roomId?: string; caption?: string }, { ok: true; galleryId: string; original: boolean; alreadySaved?: boolean; note: string }];
  neighborhood_room_create: [{ peerIds?: string[]; autoInvite?: boolean }, LoungeRoomState];
  neighborhood_room_invite: [{ roomId: string; peerIds: string[] }, LoungeRoomState];
  neighborhood_room_join: [RoomInput & { hostId: string }, LoungeRoomState];
  neighborhood_room_leave: [RoomInput, { ok: true }];
  neighborhood_media_retry: [{ roomId: string; messageId: string; mediaId: string }, { ok: boolean }];
  neighborhood_media_read: [{ mediaId: string }, { dataUrl: string }];
  neighborhood_media_stats: [Empty, {
    localCount: number; localBytes: number; reclaimableCount: number; reclaimableBytes: number;
    sharedCount: number; sharedBytes: number;
  }];
  neighborhood_media_cleanup: [{ cleanShared?: boolean; maxAgeHours?: number }, {
    localRemoved: number; localFreedBytes: number; sharedRemoved: number; sharedFreedBytes: number;
  }];
  neighborhood_gallery_list: [Empty, { id: string; createdAt: number }[]];
  neighborhood_lounge_send: NeighborhoodMethods['neighborhood_send'];
  neighborhood_send: [RoomInput & { text?: string; images?: NeighborhoodImageInput[]; audiencePeerIds?: string[]; activityRevision?: number }, PublicMessage | { forwarded: true } | { skipped: true }];
  neighborhood_draft_approve: DraftAction;
  neighborhood_draft_reject: DraftAction;
}
