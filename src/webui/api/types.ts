/**
 * 朝暮温-夕拾温 WebUI 前后端共享类型与宿主上下文契约。
 */

import type { AssetBundleModule as BundleModule } from '../../backup-types.ts';
import type { LifeSegmentSpeakMode } from '../../config.ts';
import type {
  Category, CookRole, CookStep, CustomDishes, DiningDish, DiningDishRef, DiningLeftover, DiningMealRecord, DiningPhotoRecord,
  DiningMarket, DiningProfile, DiningSession, DiningState, DiningWishItem, DishStats, ForWho, Ingredient, MarketKind,
  Mode, Pantry, RecipeDetail, TasteAxis, TasteProfile, TasteRadar, Weather,
} from '../../dining/types.ts';
import type { FocusFinish, FocusRecord, FocusSession, FocusStart } from '../../life/focus-types.ts';
import type { CalendarOutingItem } from '../../life/types.ts';
import type { BondPanelMethods } from '../../life/bond-types.ts';
import type { NeighborhoodMethods } from '../../neighborhood/shared-types.ts';
export type { NeighborhoodMethods, NeighborhoodStreamFrame } from '../../neighborhood/shared-types.ts';
import type {
  OutingActionResult, OutingInteraction, OutingKeepsakeSpec, OutingNearbyMapInput, OutingNearbyMapResult,
  OutingNearbySearchInput, OutingNearbySearchResult, OutingPoiPhotosResult, OutingOverviewPayload, OutingPlace,
} from '../../outing/types.ts';

export type {
  AssetBundleMode, AssetBundlePayload, AssetBundleImportResult, BackupSnapshotInfo,
} from '../../backup-types.ts';
export type { BundleModule, CalendarOutingItem, LifeSegmentSpeakMode };
export type * from '../../outing/types.ts';
export type * from '../../dining/types.ts';
export type * from '../../life/bond-types.ts';

export interface DiningMenuInput {
  collection?: 'public' | 'private';
  category?: Category | 'secret';
  cuisine?: string;
  mealSlot?: string;
  temp?: DiningDish['temp'];
  flavor?: string;
  tasteAxis?: TasteAxis;
  ingredient?: string;
  status?: 'untried' | 'tried' | 'liked' | 'wished' | 'in_fridge' | 'seasonal';
  sort?: 'relevance' | 'match' | 'most_eaten' | 'top_rated' | 'fridge_ready';
  query?: string;
  keyword?: string;
  inFridge?: boolean;
  page?: number;
  pageSize?: number;
}
export interface DiningSeasonalMenu {
  tag: string;
  title: string;
  greeting: string;
  keywords: string[];
  dishes: DiningDish[];
}
export type DiningRadars = Record<'owner' | 'companion', TasteRadar>;
export interface DiningMenuResult {
  stickerUrls?: Record<string, string>;
  dishes: Array<DiningDish & { missing: string[]; dishStats: DishStats }>;
  dishStats: Record<string, DishStats>;
  seasonal: DiningSeasonalMenu | null;
  page: number;
  pageSize: number;
  total: number;
}
export interface DiningRoomPlacement { roomId: string; objectId: string; label: string }
export interface DiningOverviewPayload extends DiningState, DiningMenuResult {
  activeMarketTrip?: { tripId: string; placeName: string; spot?: string; companion?: string; startedAt: number } | null;
  pantry: Pantry;
  savedMarkets: Array<{ id: string; name: string; address?: string; businessHours?: string; sceneName?: string; photos?: string[] }>;
  market: NonNullable<Pantry['marketCache']>;
  ingredients: Ingredient[];
  profile: DiningProfile;
  radars: DiningRadars;
  wishes: DiningWishItem[];
  secretCatalog: Array<{ id: string; clue: string; group: string } | (DiningDish & { group: string })>;
  stats: { total: number; cuisines: string[]; flavors: string[]; categories: Partial<Record<Category, number>> };
  customDishes: CustomDishes;
  cookPace: DiningSession['cookPace'];
  weather: { weather: Weather; text: string; rainy: boolean; cold: boolean };
  mealSlot: string;
  roomsSummary: RoomSpaceSummary[];
  placements: Record<string, DiningRoomPlacement>;
}
export interface DiningRollResult {
  seasonal: DiningSeasonalMenu | null;
  picks: Array<{ mode: Exclude<Mode, 'leftover'>; dish: DiningDish; missing: string[]; reason: string; matchScore: number }>;
  combos: Array<{ title: string; dishes: DiningDish[]; reason: string; matchScore: number }>;
}
export interface DiningActionResult {
  ok: boolean;
  message: string;
  delivered?: boolean;
  session?: DiningSession | null;
  meal?: DiningMealRecord;
}
export interface DiningNearbyMarketsInput extends Omit<OutingNearbySearchInput, 'category'> { kind?: MarketKind }
export interface DiningNearbyMarketsResult extends Omit<OutingNearbySearchResult, 'candidates'> { markets: DiningMarket[] }
export type DiningFavoriteMarketInput = { market: Pick<DiningMarket, 'name'> & Partial<DiningMarket> | null; sceneRef?: string };
export type DiningIngredientInput = Partial<Pick<Ingredient, 'id' | 'name' | 'group' | 'defaultZone' | 'aliases'>>;
interface DiningSelection { dish?: string; dishes?: string[]; ingredients?: string[]; ingredientId?: string }
export interface DiningShopInput extends DiningSelection {
  notify?: boolean;
  tripMode?: 'together' | 'companion';
  marketName?: string;
  note?: string;
}
export interface DiningCookInput extends DiningSelection {
  sessionId?: string;
  cookRole?: CookRole;
  together?: boolean;
  step?: CookStep;
  companion?: string;
  mealSlot?: string;
  note?: string;
  notify?: boolean;
}
export interface DiningEatInput extends DiningCookInput {
  mode?: Mode;
  placeName?: string;
  leftoverId?: string;
  extraFreeDishes?: Array<{ dish?: string; ingredients: string[] }>;
}
export interface DiningInteractInput {
  joinAs?: string;
  sessionId?: string;
  dish?: string;
  target?: 'owner' | 'companion';
  forOwner?: boolean;
  kind?: 'say' | 'combo' | 'action' | 'feed' | 'leftover';
  galleryId?: string;
  action?: string;
  text?: string;
  note?: string;
  notify?: boolean;
}
export interface DiningFinishInput {
  sessionId?: string; note?: string; postcard?: string; rating?: number; starred?: boolean; notify?: boolean;
}
export interface DiningPhotoBindingInput {
  sessionId?: string; mealId?: string; galleryId?: string; galleryIds?: string[];
  setCover?: boolean; clearCover?: boolean; unbind?: boolean;
}
export interface OutingDiningBiteInput { dish?: string; mode?: 'eat' | 'feed' | 'share'; note?: string; notify?: boolean }
export interface OutingDiningBiteResult {
  ok: true; message: string; delivered: boolean; session: import('../../outing/types.ts').OutingSession;
  meal: DiningMealRecord; dish: DiningDishRef & RecipeDetail; unlockedSecrets: string[];
}
export interface DiningDishSaveInput {
  dish: string; category?: Category; cuisine?: string; ingredients?: string[]; mealSlot?: string;
  tags?: string[]; starred?: boolean;
  flavors?: string[]; like?: string; note?: string; bite?: string;
  temp?: DiningDish['temp']; tasteScores?: DiningDish['tasteScores'];
  plating?: string; aroma?: string; texture?: string; aftertaste?: string;
  steps?: string[] | string; eatingMoments?: string[] | string;
}
export interface DiningPlaceInput { dishId: string; roomId?: string; x?: number; y?: number; label?: string }
export interface DiningStickerInput extends DiningPlaceInput {
  asset?: string; dataUrl?: string; galleryId?: string; ai?: boolean; prompt?: string; profileId?: string; placeInRoom?: boolean;
}
type DiningPreferences = Partial<Pick<TasteProfile, 'likes' | 'dislikes' | 'axisAcceptance' | 'favoriteDishIds'>>;
export interface DiningProfileInput extends DiningPreferences {
  target?: 'owner' | 'companion'; owner?: DiningPreferences; companion?: DiningPreferences;
}
type DiningProfileResult = { ok: true; profile: DiningProfile; wishes: DiningWishItem[]; radars: DiningRadars };
export interface DiningDishDetailResult {
  ok: true;
  detail: {
    dish: DiningDish;
    stats: DishStats;
    stickerUrl?: string;
    latestMeal: {
      id: string;
      date: string;
      mode: Mode;
      companion: string;
      rating?: number;
      postcard: string;
      summary: string;
    } | null;
  } | null;
}
export interface DiningPanelMethods {
  dining_overview: [DiningMenuInput, DiningOverviewPayload];
  dining_menu: [DiningMenuInput, DiningMenuResult];
  dining_roll: [{ mealSlot?: string; forWho?: ForWho }, DiningRollResult];
  dining_dish_detail: [{ dishId?: string; id?: string; dish?: string }, DiningDishDetailResult];
  dining_nearby_markets: [DiningNearbyMarketsInput, DiningNearbyMarketsResult];
  dining_market_collect_outing: [{ market: DiningMarket }, { ok: true; place: OutingPlace; alreadySaved: boolean }];
  dining_favorite_market_set: [DiningFavoriteMarketInput, { ok: true; pantry: Pantry; favoriteMarket: DiningMarket | null }];
  dining_shop: [DiningShopInput, DiningActionResult];
  dining_ingredient_save: [DiningIngredientInput, { ok: true; ingredient: Ingredient; ingredients: Ingredient[] }];
  dining_ingredient_delete: [{ ingredientId: string }, { ok: true; ingredients: Ingredient[] }];
  dining_pantry_remove: [{ itemId: string }, { ok: true; pantry: Pantry }];
  dining_pantry_use: [{ itemId: string; mode: 'eat' | 'ask'; note?: string; notify?: boolean }, DiningActionResult & { pantry: Pantry }];
  dining_cook: [DiningCookInput, DiningActionResult];
  dining_eat: [DiningEatInput, DiningActionResult];
  dining_add_dish: [Pick<DiningCookInput, 'dish' | 'dishes' | 'ingredients' | 'sessionId' | 'note' | 'notify'>, DiningActionResult];
  dining_quick_bite: [Pick<DiningCookInput, 'dish' | 'ingredientId' | 'note' | 'notify'>, DiningActionResult];
  dining_feed: [DiningInteractInput, DiningActionResult];
  dining_pulse: [{ sessionId?: string }, DiningActionResult];
  dining_interact: [DiningInteractInput, DiningActionResult];
  dining_finish: [DiningFinishInput, DiningActionResult];
  dining_ask_finish: [Pick<DiningFinishInput, 'sessionId' | 'note'>, DiningActionResult];
  dining_leftover_add: [{
    dish: string; note?: string; notify?: boolean; consumePantry?: boolean; leaveRoomNote?: boolean;
  }, DiningActionResult & { leftover: DiningLeftover; pantry: Pantry; shortIngredients?: string[] }];
  dining_leftover_claim: [{ leftoverId: string; notify?: boolean; note?: string }, DiningActionResult & { leftover: DiningLeftover }];
  dining_leftover_remove: [{ leftoverId: string }, { ok: true; pantry: Pantry }];
  dining_profile_update: [DiningProfileInput, DiningProfileResult];
  dining_dish_like: [{ dishId: string; target?: 'owner' | 'companion'; liked?: boolean }, DiningProfileResult];
  dining_wish_add: [{ dish: string; note?: string }, DiningProfileResult];
  dining_wish_toggle: [{ wishId: string; done?: boolean }, DiningProfileResult];
  dining_wish_delete: [{ wishId: string }, DiningProfileResult];
  dining_dish_save: [DiningDishSaveInput, DiningActionResult];
  dining_dish_delete: [{ dishId: string }, { ok: true }];
  dining_meal_bind_photo: [DiningPhotoBindingInput, { ok: true; photos: DiningPhotoRecord[]; coverHidden?: boolean }];
  dining_meal_star: [{ mealId: string; starred?: boolean }, { ok: true; meal: DiningMealRecord }];
  dining_meal_delete: [{ mealId: string }, { ok: true; meal: DiningMealRecord }];
  dining_meal_promote_milestone: [{ mealId: string; title?: string }, { ok: true; card: MilestoneCard }];
  dining_dish_set_sticker: [DiningStickerInput, { ok: true; stickerAsset: string; placement?: DiningRoomPlacement }];
  dining_dish_place_room: [DiningPlaceInput, { ok: true; placement: DiningRoomPlacement }];
  dining_dish_remove_room: [{ dishId: string }, { ok: boolean }];
  outing_dining_bite: [OutingDiningBiteInput, OutingDiningBiteResult];
}
export interface OutingNearbySecretStatus {
  configured: boolean;
  masked: string;
}
export type OutingKeepsakeItem = OutingOverviewPayload['keepsakes'][number];
export interface OutingRemindDressInput {
  placeId?: string;
  placeName?: string;
  companion?: string;
}
export type OutingRemindDressResult = { ok: true; delivered: boolean; message: string };
export interface OutingNearbyPhotoInput {
  url: string;
}
export type OutingNearbyPhotoResult = { ok: true; dataUrl: string } | { ok: false; message: string };
export interface OutingNearbySaveRefInput extends OutingNearbyPhotoInput {
  title: string;
  note?: string;
}
export type OutingNearbySaveRefResult = { ok: true; item: StudioRefItem; message: string } | { ok: false; message: string };
export type OutingInteractInput = Partial<Pick<OutingInteraction, 'text' | 'action' | 'galleryId'>> & { kind?: Exclude<OutingInteraction['kind'], 'photo'> };
export interface OutingJoinInput {
  companion?: string;
  text?: string;
}
export type OutingKeepsakeCollectInput = Pick<OutingKeepsakeSpec, 'name'> & Partial<OutingKeepsakeSpec> & { notify?: boolean };
export type OutingPhotoBindingInput = ({ tripId: string } | { sessionId: string }) & (
  | { clearCover: true }
  | { setCover: true; galleryId: string }
  | { unbind: true; photoId: string }
  | { unbind: true; galleryId: string }
  | { galleryId: string; photoId?: string }
  | { galleryIds: string[] }
);
export interface OutingHomeInput {
  finishMode?: 'home' | 'continue';
  askText?: string;
  nextPlaceId?: string;
  nextPlaceName?: string;
  keepsake?: string;
  category?: string;
  emoji?: string;
  note?: string;
  mood?: string;
  postcard?: string;
  placeInRoom?: boolean;
  starred?: boolean;
  notify?: boolean;
}
export interface OutingGoInput extends OutingHomeInput {
  place?: string;
  placeId?: string;
  companion?: string;
  wearOutfit?: string;
  steps?: number;
  autoHome?: boolean;
}

/** 现有迁移页的六个可选项，完整资产包使用 BundleModule。 */
export type AssetBundleModule = BundleModule;

export interface Disposable {
  dispose(): void;
}

export interface WebUiMemo {
  get<T>(key: string, fallback: T): T;
  set(key: string, value: unknown): void;
}

export interface PathPickerOptions {
  kind?: 'file' | 'directory';
  title?: string;
  currentPath?: string;
}

export interface WebUiToast {
  toast(text: string, tone?: 'ok' | 'bad'): Disposable;
  confirm(opts: { title: string; body?: string; danger?: boolean }): Promise<boolean>;
}

/** 宿主 Coopanion 传给面板 mount(ctx) 的运行时上下文子集。 */
export interface WebUiPanelContext {
  readonly pageId: string;
  readonly panelId: string;
  readonly language?: string;
  readonly root: HTMLElement;
  readonly signal: AbortSignal;
  stream?(handlers: {
    open?(): void;
    message(text: string): void;
    close?(willRetry: boolean): void;
  }): Disposable;
  invoke<K extends keyof NeighborhoodMethods>(method: K, ...args: {} extends NeighborhoodMethods[K][0]
    ? [args?: [NeighborhoodMethods[K][0]]] : [args: [NeighborhoodMethods[K][0]]]): Promise<NeighborhoodMethods[K][1]>;
  invoke<K extends keyof FocusPanelInputs>(method: K, ...args: {} extends FocusPanelInputs[K]
    ? [args?: [FocusPanelInputs[K]]] : [args: [FocusPanelInputs[K]]]): Promise<FocusOverview>;
  invoke(method: 'todos_toggle', args: [{ id: string; done?: boolean }]): Promise<TodosListPayload>;
  invoke<K extends keyof BondPanelMethods>(method: K, ...args: {} extends BondPanelMethods[K][0]
    ? [args?: [BondPanelMethods[K][0]]] : [args: [BondPanelMethods[K][0]]]): Promise<BondPanelMethods[K][1]>;
  invoke<K extends keyof DiningPanelMethods>(method: K, ...args: {} extends DiningPanelMethods[K][0]
    ? [args?: [DiningPanelMethods[K][0]]] : [args: [DiningPanelMethods[K][0]]]): Promise<DiningPanelMethods[K][1]>;
  invoke(method: 'outing_overview'): Promise<OutingOverviewPayload>;
  invoke(method: 'outing_remind_dress', args?: [OutingRemindDressInput]): Promise<OutingRemindDressResult>;
  invoke(method: 'outing_go', args: [OutingGoInput]): Promise<OutingActionResult>;
  invoke(method: 'outing_home', args?: [OutingHomeInput]): Promise<OutingActionResult>;
  invoke(method: 'outing_pulse', args?: []): Promise<OutingActionResult>;
  invoke(method: 'outing_join', args?: [OutingJoinInput]): Promise<OutingActionResult>;
  invoke(method: 'outing_trip_bind_photo', args: [OutingPhotoBindingInput]): Promise<{ ok: true }>;
  invoke(method: 'outing_interact', args: [OutingInteractInput]): Promise<OutingActionResult>;
  invoke(method: 'outing_keepsake_collect', args: [OutingKeepsakeCollectInput]): Promise<OutingActionResult>;
  invoke(method: 'outing_nearby_search', args?: [OutingNearbySearchInput]): Promise<OutingNearbySearchResult>;
  invoke(method: 'outing_nearby_map', args: [OutingNearbyMapInput]): Promise<OutingNearbyMapResult>;
  invoke(method: 'outing_nearby_poi_photos', args: [{ providerId: string }]): Promise<OutingPoiPhotosResult>;
  invoke(method: 'outing_nearby_photo', args: [OutingNearbyPhotoInput]): Promise<OutingNearbyPhotoResult>;
  invoke(method: 'outing_nearby_save_ref', args: [OutingNearbySaveRefInput]): Promise<OutingNearbySaveRefResult>;
  invoke<T = unknown>(method: string, args?: unknown[]): Promise<T>;
  pickPath?(options: PathPickerOptions): Promise<string | null>;
  own<T extends Disposable>(d: T): T;
  readonly memo?: WebUiMemo;
  guardLeave?(fn: () => string | null): Disposable;
  readonly ui?: WebUiToast;
  refresh?(): Promise<void>;
}

export interface WebUiPanel {
  mount(ctx: WebUiPanelContext): void | Disposable | Promise<void | Disposable>;
}

export interface WebUiClientBundle {
  panels: Record<string, WebUiPanel>;
}

/** 记忆类型枚举。 */
export type MemoryKind = 'episode' | 'fact' | 'thread' | 'person' | 'self' | 'rule';

export interface UserEmotionDetail {
  label?: string;
  intensity?: number;
  cause?: string;
}

export interface MemoryDetails {
  howIFelt?: string;
  userEmotion?: UserEmotionDetail;
  intensity?: number;
  status?: 'open' | 'done' | 'dropped' | string;
  due?: string;
  what?: string;
  lastTouchedAt?: string;
  pinned?: boolean;
  topic?: string;
  belief?: string;
  evidence?: string[];
  evidenceRefs?: string[];
  subject?: string;
  threadId?: string;
  personId?: string;
  merged?: boolean;
  mergedCount?: number;
  mergedFrom?: string[];
  [key: string]: unknown;
}

export interface MemoryRecordItem {
  id: string;
  kind: MemoryKind;
  scope: string;
  ts: string;
  date: string;
  text: string;
  importance: number;
  confidence?: number;
  source?: string;
  tags: string[];
  archived?: boolean;
  details: MemoryDetails;
}

export interface MemoryRecordsResponse {
  records: MemoryRecordItem[];
  total: number;
  offset: number;
  hasMore: boolean;
}

export interface MemoryOverview {
  records: number;
  events: number;
  byKind: Record<string, number>;
  byScope?: Record<string, number>;
  archived: number;
  merged: number;
  musing: number;
  feelings: number;
  userEmotions: number;
  rules: number;
  people: number;
  threads: number;
  quarantine: number;
  lastConsolidateDay?: string;
  lastMergeDay?: string;
  lastReflectWeek?: string;
  surfacedMemories: number;
  surfacedReviews: number;
  bytes: number;
  error: string | null;
  mood: number;
  energy: number;
  activity: string;
  sleeping: boolean;
  proactiveToday: number;
  proactiveCap: number;
  musingToday: number;
  musingCap: number;
  cognitionMode?: string;
  mindLogLevel?: string;
}

export interface ConstellationNode {
  id: string;
  kind: MemoryKind;
  text: string;
  ts: string;
  date: string;
  importance: number;
  confidence?: number;
  scope: string;
  tags: string[];
  evidence: string[];
  subjectKey: string;
}

export type ConstellationEdgeType = 'subject' | 'tag' | 'day' | 'thread' | 'person' | 'evidence';

export interface ConstellationEdge {
  a: string;
  b: string;
  type: ConstellationEdgeType;
}

export interface ConstellationData {
  nodes: ConstellationNode[];
  edges: ConstellationEdge[];
  total: number;
  shown: number;
  generatedAt: string;
}

export interface SearchHitItem {
  id: string;
  kind: MemoryKind;
  scope: string;
  ts: string;
  date: string;
  score: number;
  text: string;
  snippet?: string;
  importance: number;
  tags: string[];
  details: MemoryDetails;
  evidence?: string[];
}

export interface SearchResponse {
  hits: SearchHitItem[];
}

export interface MergeSummaryItem {
  id: string;
  text: string;
  ts: string;
  date: string;
  scope: string;
  count: number;
  from: string[];
}

export interface MergesResponse {
  merges: MergeSummaryItem[];
}

export interface UnmergeResponse {
  found: boolean;
  restored: number;
  overview: MemoryOverview;
}

export interface MindEventItem {
  ts: string;
  at?: string;
  time?: string;
  type: string;
  summary: string;
  text?: string;
  refs: Record<string, string | number | undefined>;
  memoryText?: string;
  memoryKind?: MemoryKind;
}

export interface MindResponse {
  events: MindEventItem[];
}

export interface JournalEntry {
  ts: string;
  kind: string;
  text: string;
}

export interface AgendaItem {
  time: string;
  title: string;
  place?: string;
  done?: boolean;
  source?: string;
  kind?: string;
}

export interface DecisionTerm {
  label: string;
  value: number;
}

export interface ProactiveDecision {
  at: string;
  code?: string;
  score: number;
  threshold: number;
  source?: string;
  reason?: string;
  terms?: DecisionTerm[];
}

export interface EvidenceRecordItem {
  id: string;
  kind: MemoryKind;
  date: string;
  text: string;
}

export interface UserModelItem {
  key: string;
  kind: string;
  text: string;
  confidence: number;
  evidence: number;
  evidenceRefs: string[];
  evidenceRecords: EvidenceRecordItem[];
  scope?: string;
}

export interface ContextPreviewSection {
  key: string;
  label: string;
  text: string;
  chars: number;
  estTokens: number;
}

export interface ContextPreviewUserModelItem {
  key: string;
  kind: 'fact' | 'pattern' | 'hypothesis';
  text: string;
  confidence: number;
  source: 'stated' | 'deduced' | 'induced';
  ignored: boolean;
}

export interface ContextPreviewPayload {
  text: string;
  totalChars: number;
  estTokens: number;
  sections: ContextPreviewSection[];
  lastContextCursor: number;
  ignoredUserModelKeys: string[];
  userModelItems: ContextPreviewUserModelItem[];
  configSummary: {
    contextRulesMaxChars: number;
    selfBeliefsInPrompt: number;
    selfBeliefsOrder: 'balanced' | 'importance' | 'recent';
    recentMemoryInPrompt: number;
    memorySnippetChars: number;
    journalInPrompt: number;
    userModelInPrompt: boolean;
    emotionEchoEnabled: boolean;
  };
}

export interface ProfileSnapshot {
  name: string;
  relation: string;
  birthday: string;
  notes: string[];
  updatedAt?: string;
}

export interface LifeNowDashboardPayload {
  date: string;
  dayTypeName: string;
  title: string;
  mood: string;
  source: 'model' | 'template' | 'manual' | 'pending';
  currentSegment: LifePlanItem | null;
  nextSegment: LifePlanItem | null;
  items: LifePlanItem[];
  actualCount: number;
}

export type FocusNow = Pick<FocusSession, 'id' | 'taskTitle' | 'status' | 'shieldActive' | 'endsAt' | 'plannedMinutes' | 'breakMinutes'>
  & { remainingMs: number };

export interface FocusOverview {
  active: FocusNow | null;
  today: { totalMinutes: number; completedSessions: number };
  week: { totalMinutes: number; completedSessions: number };
  recent: FocusRecord[];
  todos: Pick<UnifiedTodoItem, 'id' | 'text' | 'track'>[];
  now: number;
}

interface FocusPanelInputs {
  focus_overview: {};
  focus_start: FocusStart;
  focus_pause: { sessionId: string };
  focus_resume: { sessionId: string };
  focus_finish: FocusFinish & { sessionId?: string; recordId?: string };
  focus_end_break: { sessionId: string };
  focus_delete_record: { id: string };
}

export interface DashboardData {
  firstDate?: string | null;
  companionDays?: number;
  todayTodos?: number;
  todayPromises?: number;
  dueCapsules?: number;
  focusNow: FocusNow | null;
  name: string;
  customName?: string;
  journal: JournalEntry[];
  now: {
    timeZone?: string;
    weatherText?: string;
    date: string;
    weekday: string;
    time: string;
    mood: number;
    moodLabel: string;
    energy: number;
    activity: string;
    location: string;
    sleeping: boolean;
  };
  agenda: AgendaItem[];
  profile: ProfileSnapshot | null;
  counts: {
    proactiveToday: number;
    proactiveCap: number;
    musingToday: number;
    musingCap: number;
    unanswered: number;
  };
  relationship: {
    name: string;
    relation: string;
    birthday: string;
    closeness: number;
    daysTogether: number | null;
    memories: number;
    promises: number;
    surfaced: number;
    latestJournal: string;
    notes: string[];
  };
  model: UserModelItem[];
  decision: ProactiveDecision | null;
  lifeNow?: LifeNowDashboardPayload | null;
  upcomingMilestones?: UpcomingMilestone[];
  journalConfig?: JournalConfigPayload;
  lettersUnreadCount?: number;
  builtins?: {
    letters?: boolean;
    dining?: boolean;
    outing?: boolean;
    outingNearby?: boolean;
    wardrobe?: boolean;
    imggen?: boolean;
    room?: boolean;
    room3d?: boolean;
    room3dInNow?: boolean;
    roomShowInNow?: boolean;
    neighborhood?: boolean;
  };
  diningNow?: DiningSession['stage'] | 'leftover';
  diningNowDetail?: {
    stage: DiningSession['stage'] | null;
    dishes: string[];
    companion?: string;
    leftoversForOwner: number;
    leftoversForCompanion: number;
  } | null;
  outingNow?: {
    placeName: string;
    spot?: string;
    companion?: string;
    isMarket?: boolean;
  } | null;
  wardrobeNow?: WardrobeState | null;
  roomSpotLabels?: Record<string, string>;
  roomPoseLabels?: Record<string, string>;
  roomLive?: RoomLiveSync;
  roomPreview?: RoomNowPreview | null;
  roomUnreadNotesCount?: number;
  timeline: Array<{ at: string; kind: string; text: string }>;
  mind: MindEventItem[];
  memory: {
    records: number;
    events: number;
    threads: number;
    rules: number;
    people: number;
    archived: number;
    merged: number;
    bytes: number;
  };
}

export interface SettingFieldSchema {
  type: 'boolean' | 'string' | 'number' | 'integer' | string;
  title: string;
  description?: string;
  enum?: string[];
  minimum?: number;
  maximum?: number;
  step?: number;
  multipleOf?: number;
  'x-hot'?: boolean;
  'x-suffix'?: string;
  'x-path'?: PathPickerOptions;
}

export interface SettingFieldItem {
  group: string;
  path: string;
  key: string;
  schema: SettingFieldSchema;
  value: unknown;
}

export type DaySkin = 'cream' | 'sea' | 'sakura';
export type ThemeSkin = DaySkin | 'starlight';
export type ThemeMode = ThemeSkin | 'day_night' | 'system' | 'light' | 'dark';

/* ==================== 生活引擎 / 日程 / 日历 / 待办 / 能力口子类型 ==================== */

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

export type PlanItemCategory = string;

export type CategoryBehavior = 'free' | 'busy' | 'asleep';
export type CategoryColorToken = 'accent' | 'amber' | 'sage' | 'plum' | 'rose' | 'slate' | 'teal';

export interface PlanCategoryDef {
  id: string;
  label: string;
  color: CategoryColorToken;
  behavior: CategoryBehavior;
  allowFreeWake: boolean;
  keywords: string[];
  momentIntro?: string;
  builtin?: boolean;
}

export interface LifePlanItem {
  start: string;
  end: string;
  activity: string;
  category: PlanItemCategory;
  location: string;
  detail?: string;
  outfit?: string;
  scene?: string;
  props?: string[];
  situation?: string;
  with?: string[];
  roomPose?: string;
  actionId?: string;
  linkedTodoId?: string;
}

export interface DayPlan {
  date: string;
  dayType: { id: string; name: string; group?: DayTypeGroup };
  work: boolean;
  lockedDayType?: boolean;
  title: string;
  mood: string;
  items: LifePlanItem[];
  source: 'model' | 'template' | 'manual' | 'pending';
  by: string;
  generatedAt: number;
  changes: Array<{ at: number; by: string; note: string }>;
}

export interface ActualActivityRecord {
  sourceRef?: string;
  id: string;
  at: number;
  hm: string;
  activity: string;
  note: string;
  rememberedId?: string;
}

export interface DayActual {
  date: string;
  done: ActualActivityRecord[];
  firedSlots: Record<string, number>;
  skippedSlots: Record<string, { at: number; doing: string }>;
  skippedFreeToday: boolean;
}

export type CapabilitySlotId = string;
export type CapabilityProviderMode = 'off' | 'external' | 'builtin';
export type CapabilityTriggerStage = 'plan' | 'moment' | 'free' | 'env';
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
  builtin?: boolean;
  builtinAvailable?: boolean;
  builtinTool?: string;
  triggerStages: CapabilityTriggerStage[];
  triggerCategories: string[];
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

export interface LifeOverviewPayload {
  today: string;
  todayWeekday: string;
  nowTime: string;
  tomorrow: string;
  todayPlan: DayPlan | null;
  tomorrowPlan: DayPlan | null;
  todayActual: DayActual;
  dayTypes: DayTypeDef[];
  todayWeights: DynamicWeightEntry[];
  tomorrowWeights: DynamicWeightEntry[];
  capabilities: LifeCapabilitiesConfig;
  planContextConfig?: PlanContextConfig;
  todayNeighborhoodPlans?: CalendarNeighborhoodPlanItem[];
  tomorrowNeighborhoodPlans?: CalendarNeighborhoodPlanItem[];
  builtinFlags?: {
    dining?: boolean;
    outing?: boolean;
    outingNearby?: boolean;
    wardrobe?: boolean;
    imggen?: boolean;
    room?: boolean;
    neighborhood?: boolean;
  };
  rhythmConfig: {
    lifeEngineEnabled: boolean;
    lifePlanTime: string;
    lifeReminderPreset: ReminderStylePreset;
    lifeFreeSlots: string;
    lifeFreeBusyCall: boolean;
    lifeSegmentNotifyMode: 'flush' | 'debounce' | 'off';
    lifeSegmentSpeakMode: LifeSegmentSpeakMode;
  };
  presets: Record<ReminderStylePreset, { label: string; description: string; freeSlots: string; planTime: string; busyCall: boolean }>;
}

export type TodoTrack = 'promise' | 'whisper' | 'personal';
export type TodoStatus = 'open' | 'done' | 'dropped';
export type TodoRepeat = 'none' | 'daily' | 'weekly' | 'monthly';
export type TodoPriority = 'low' | 'normal' | 'high';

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
  memoryId?: string;
}

export interface TodosListPayload {
  items: UnifiedTodoItem[];
  today: string;
}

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
  entries?: MilestoneNoteEntry[];
  author: 'user' | 'companion' | 'both';
  memoryId?: string;
  coverGalleryId?: string;
  createdAt: string;
  updatedAt: string;
  years?: number;
  occurrenceLabel?: string;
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

export interface MilestonesListPayload {
  items: MilestoneCard[];
  upcoming: UpcomingMilestone[];
  today: string;
}

export interface JournalConfigPayload {
  reminderEnabled: boolean;
  reminderTime: string;
  reminderPrompt: string;
  maxChars: number;
  contextChars: number;
}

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
  planSource: 'model' | 'template' | 'manual' | 'pending' | 'none';
  planCount: number;
  actualCount: number;
  memoryCount: number;
  journalCount: number;
  dominantEmotion: string | null;
  todoDueCount: number;
  holidayName: string;
  specialLabel: string;
  lunarShort: string;
  lunarFull: string;
  solarTerm: string;
  statutoryType?: 'off' | 'work';
  statutoryName?: string;
  weather?: {
    city: string;
    code: number;
    text: string;
    minTemp: number;
    maxTemp: number;
    latestTemp?: number;
    isForecast?: boolean;
  } | null;
  milestoneCount: number;
  milestoneLabel: string;
  galleryCount?: number;
}

export interface CalendarGalleryItem {
  id: string;
  filename: string;
  createdAt: number;
  date: string;
  width?: number;
  height?: number;
  profileName: string;
  backend: 'cloud' | 'comfyui';
  prompt: string;
  outfits: string[];
  scene: string;
}

export interface CalendarMonthPayload {
  month: string;
  today: string;
  days: CalendarDaySummary[];
  upcomingMilestones: UpcomingMilestone[];
}

export interface CalendarDayDetailPayload {
  focus?: { totalMinutes: number; sessions: FocusRecord[] };
  date: string;
  plan: DayPlan | null;
  actual: DayActual;
  memories: MemoryRecordItem[];
  journal: JournalEntry[];
  todos: UnifiedTodoItem[];
  holidayName: string;
  specialLabel: string;
  lunarFull: string;
  solarTerm: string;
  statutoryType?: 'off' | 'work';
  statutoryName?: string;
  weather: DayWeatherRecord | null;
  milestones: MilestoneCard[];
  gallery?: CalendarGalleryItem[];
  meals?: DiningMealRecord[];
  outings?: CalendarOutingItem[];
  neighborhood?: CalendarNeighborhoodDayData;
}

export type StudioLibraryCategory = 'outfits' | 'characters' | 'scenes' | 'props';

export interface StudioLoraBinding {
  file: string;
  strength?: number;
  trigger?: string;
}

export type StudioLoraArchBinding = StudioLoraBinding | StudioLoraBinding[];

export interface StudioCustomChibiPose {
  id: string;
  label: string;
  promptHint?: string;
  keywords?: string[];
}

export interface StudioLibraryEntry {
  id: string;
  category: StudioLibraryCategory;
  name: string;
  aliases: string[];
  tags: string[];
  seasons: string[];
  occasions: string[];
  desc: string;
  persona: string;
  expressions: string;
  defaultOutfit: string;
  outfitByContext: Record<string, string>;
  loras: Record<string, StudioLoraArchBinding>;
  memberCharacters?: string[];
  cover: string;
  images: string[];
  chibiSprites?: Record<string, string>;
  chibiOutfitSprites?: Record<string, Record<string, string>>;
  chibiOutfitBindings?: Record<string, string>;
  customChibiPoses?: StudioCustomChibiPose[];
  chibiRef?: string;
  loose: boolean;
  updatedAt: number;
}

export interface WardrobeHistoryItem {
  at: number;
  outfit: string;
  by: 'owner' | 'companion' | 'schedule';
  note?: string;
}

export interface WardrobeState {
  currentOutfit: string;
  currentOutfitId?: string;
  activeCharacterId?: string;
  situation?: string;
  note?: string;
  changedAt: number;
  changedBy: 'owner' | 'companion' | 'schedule';
  history: WardrobeHistoryItem[];
}

export interface WardrobeListConfigPayload {
  includeTags: boolean;
  includeSeasonsOccasions: boolean;
  includeDesc: boolean;
  limit: number;
}

export interface StudioLibraryOverviewPayload {
  root: string;
  byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
  problems: string[];
  wardrobe: WardrobeState;
  listConfig?: WardrobeListConfigPayload;
}

export type StudioBackendKind = 'cloud' | 'comfyui';
export type CloudRequestStyle = 'auto' | 'openai' | 'chat' | 'gemini' | 'siliconflow' | 'task' | 'template';
export type CloudRefMode = 'auto' | 'edits' | 'json' | 'none';
export type QqSendMode = 'off' | 'mirror' | 'onebot';
export type ComfyArchKind = 'illustrious' | 'anima' | 'krea2' | 'moss' | 'qwen' | 'custom';
export type ComfyPromptMode = 'direct' | 'append_desc';
export type ComfyPromptOrder = 'prefix_first' | 'trigger_first';
export type ComfyLoraLayer = 'profile' | 'style' | 'library' | 'extra';

export interface ComfyLoraItem {
  file: string;
  strength?: number;
  trigger?: string;
}

export interface StudioComfyWorkflowSummary {
  nodeCount: number;
  loras: string[];
  hasPositive: boolean;
  hasNegative: boolean;
  hasImageInput: boolean;
  imageSlotCount: number;
  placeholders: string[];
}

export interface StudioComfyWorkflowMeta {
  id: string;
  name: string;
  arch: ComfyArchKind;
  updatedAt: number;
  summary: StudioComfyWorkflowSummary;
}

export interface StudioLoraCatalogEntry {
  trigger?: string;
  strength?: number;
  note?: string;
}

export type StudioLoraCatalog = Record<string, StudioLoraCatalogEntry>;

export interface ComfyLoraMetaResolved {
  trigger: string;
  strength?: number;
  note?: string;
  source: 'catalog' | 'auto' | 'none';
}

export interface ComfyProbeResult {
  online: boolean;
  url: string;
  comfyVersion?: string;
  gpuName?: string;
  vramTotal?: number;
  vramFree?: number;
  queueRunning?: number;
  queuePending?: number;
  checkpoints: string[];
  unets: string[];
  ggufUnets: string[];
  clips: string[];
  clipTypes: string[];
  vaes: string[];
  loras: string[];
  loraMeta?: Record<string, ComfyLoraMetaResolved>;
  samplers: string[];
  schedulers: string[];
  hasQwenImage21?: boolean;
  error?: string;
}

export interface ComfyQueueJobView {
  id: string;
  status: 'queued' | 'running' | 'done' | 'error' | 'cancelled';
  profileId: string;
  profileName: string;
  arch: string;
  prompt: string;
  source: 'tool' | 'panel';
  isRedraw?: boolean;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
  progressText?: string;
  error?: string;
  recordIds?: string[];
  filenames?: string[];
}

export interface ComfyQueueSnapshot {
  running: ComfyQueueJobView | null;
  queued: ComfyQueueJobView[];
  recent: ComfyQueueJobView[];
}

export interface StudioProfile {
  id: string;
  name: string;
  backend: StudioBackendKind;
  endpoint: string;
  model: string;
  requestStyle: CloudRequestStyle;
  refMode: CloudRefMode;
  size: string;
  maxRefs: number;
  timeoutSec: number;
  extraBody: string;
  extraHeaders: string;
  apiKeyEnv?: string;
  watermark: boolean;
  comfyUrl?: string;
  comfyArch?: string;
  comfyWorkflow?: string;
  comfyDefaultModel?: string;
  comfyClip?: string;
  comfyClipType?: string;
  comfyVae?: string;
  comfySteps?: number;
  comfyCfg?: number;
  comfySampler?: string;
  comfyScheduler?: string;
  comfyShift?: number;
  comfyPositivePrefix?: string;
  comfyPositiveSuffix?: string;
  comfyPromptOrder?: ComfyPromptOrder;
  comfyLoraOrder?: ComfyLoraLayer[];
  comfyNegative?: string;
  comfyUseRefs?: boolean;
  comfyAllowRedraw?: boolean;
  comfyPromptMode?: ComfyPromptMode;
  comfyPromptGuide?: string;
  comfyDefaultLoras?: ComfyLoraItem[];
  comfyLoraWeightPresets?: ComfyLoraWeightPreset[];
  comfyActiveLoraWeightPresetId?: string;
}

export interface ComfyLoraWeightPreset {
  id: string;
  name: string;
  note?: string;
  weights: Record<string, number>;
}

export interface StudioQqConfig {
  mode: QqSendMode;
  onebotUrl: string;
  autoDiscoverSnowluma: boolean;
  snowlumaConfigDir: string;
  defaultTarget: string;
  autoSend: boolean;
  qqImageDir: string;
}

export interface StudioStylePreset {
  id: string;
  name: string;
  note?: string;
  loras: Record<string, ComfyLoraItem>;
  charLoraStrengthOverride?: number;
  promptHint?: string;
}

export type StudioRefPurpose = 'pose' | 'outfit' | 'composition' | 'style' | 'scene' | 'general';

export interface StudioRefItem {
  id: string;
  title: string;
  purpose: StudioRefPurpose;
  desc: string;
  tags: string[];
  filename: string;
  ext: string;
  bytes: number;
  width?: number;
  height?: number;
  createdAt: number;
  updatedAt: number;
  source: 'owner' | 'companion' | 'gallery';
}

export interface StudioExtraRefInput {
  refId?: string;
  galleryId?: string;
  dataUrl?: string;
  source?: string;
  purpose?: StudioRefPurpose;
  note?: string;
  label?: string;
}

export interface StudioImggenSettings {
  activeProfileId: string;
  profiles: StudioProfile[];
  qq: StudioQqConfig;
  returnBlobToSession: boolean;
  compressSessionBlob?: boolean;
  sessionBlobMaxEdge?: number;
  redrawDiscipline: boolean;
  autoWearFromWardrobe: boolean;
  compressRefs: boolean;
  compressRefMaxEdge: number;
  galleryDir: string;
  comfyAsyncTool: boolean;
  cloudAsyncTool: boolean;
  comfyFreeBeforeArchSwitch: boolean;
  comfyIdleFreeMinutes?: number;
  comfyRestartOnArchSwitch: boolean;
  comfyAutoStart: boolean;
  comfyLaunchCommand: string;
  stylePresets?: StudioStylePreset[];
  refListLimit?: number;
  refListIncludeTags?: boolean;
  refListIncludeDesc?: boolean;
}

export type PresetGroup = 'situations' | 'expressions' | 'poses' | 'shots' | 'lights';

export interface StudioPresetItem {
  id: string;
  name: string;
  text?: string;
  scene?: string;
  outfit?: string;
  light?: string;
  desc?: string;
  aliases?: string[];
}

export type StudioPresets = Record<PresetGroup, StudioPresetItem[]>;

export type StudioGalleryCategory = 'photo' | 'chibi' | 'room_object' | 'room_bg' | 'neighborhood';

export interface StudioGalleryRecord {
  ownerNote?: string;
  ownerNoteAt?: number;
  companionNote?: string;
  companionNoteAt?: number;
  companionMood?: string;
  id: string;
  createdAt: number;
  date: string;
  filename: string;
  relPath: string;
  bytes: number;
  ext: string;
  width?: number;
  height?: number;
  profileId: string;
  profileName: string;
  backend: StudioBackendKind | 'local';
  model: string;
  prompt: string;
  composedPrompt: string;
  characters: string[];
  outfits: string[];
  scene: string;
  props: string[];
  keywords: Record<string, string>;
  refCount: number;
  qqNote?: string;
  starred?: boolean;
  aspectRatio?: string;
  stylePresetId?: string;
  loraWeightPresetId?: string;
  extraLoras?: string[];
  seed?: number;
  arch?: string;
  loras?: string[];
  denoise?: number;
  source: 'tool' | 'panel';
  stylePreset?: string;
  loraWeightPreset?: string;
  category?: StudioGalleryCategory;
}

export interface MonthBookExportResult {
  month: string;
  format: 'html' | 'markdown';
  filename: string;
  mime: string;
  content: string;
  pendingImageIds?: string[];
  stats: {
    activeDays: number;
    journalCount: number;
    milestoneCount: number;
    photoCount: number;
    embeddedImageCount: number;
    diningCount?: number;
    outingCount?: number;
    outingPlaces?: string[];
    outingCompanionCount?: number;
  };
}

export interface StudioSessionBlobsStatus {
  available: boolean;
  filePath: string;
  totalLines: number;
  blobLines: number;
  totalBlobs: number;
  studioBlobs: number;
  otherBlobs: number;
  totalBytes?: number;
  studioBytes?: number;
  otherBytes?: number;
  sizedBlobs?: number;
  warning: boolean;
}

export interface StudioSessionBlobsStripResult {
  ok: boolean;
  removedBlobs: number;
  removedLines: number;
  keptBlobs: number;
  backupFile: string;
  status: StudioSessionBlobsStatus;
}

export interface StudioImggenOverviewPayload {
  settings: StudioImggenSettings;
  profileKeyMasks: Record<string, string>;
  profileKeyStatuses?: Record<string, { source: 'local' | 'env' | 'none'; label: string }>;
  onebotTokenMask: string;
  presets: StudioPresets;
  gallery: StudioGalleryRecord[];
  gallerySources?: Record<string, 'diorama' | 'outing' | 'dining' | 'studio'>;
  galleryRooms?: Array<{ id: string; name: string; isDiorama: boolean }>;
  customRefs?: StudioRefItem[];
  currentOutfit: string;
  activeCharacterId?: string;
  defaultGalleryDir?: string;
  comfyWorkflows?: StudioComfyWorkflowMeta[];
  comfyQueue?: ComfyQueueSnapshot;
  loraCatalog?: StudioLoraCatalog;
  libraryOptions: Record<
    StudioLibraryCategory,
    Array<{ id: string; name: string; hasImage: boolean; isMulti?: boolean; memberCount?: number }>
  >;
}

export type StudioImggenOverview = StudioImggenOverviewPayload;

export interface MemoryHealthRecordBrief {
  id: string;
  kind: MemoryKind;
  date: string;
  ts: string;
  text: string;
  importance: number;
  useCount: number;
  tags: string[];
  pinned: boolean;
  howIFelt?: string;
}

export interface DuplicateMemoryPair {
  id: string;
  kind: MemoryKind;
  similarity: number;
  reason: string;
  newer: MemoryHealthRecordBrief;
  older: MemoryHealthRecordBrief;
}

export interface StaleThreadIssue {
  id: string;
  date: string;
  text: string;
  what: string;
  due: string;
  overdueDays: number | null;
  idleDays: number;
  reason: 'overdue' | 'stagnant';
  importance: number;
}

export interface FadingMemoryIssue extends MemoryHealthRecordBrief {
  strength: number;
  ageDays: number;
}

export interface LowValueFragmentIssue extends MemoryHealthRecordBrief {
  ageDays: number;
}

export interface MemoryHealthReport {
  generatedAt: string;
  score: number;
  summary: string;
  totals: {
    active: number;
    archived: number;
    pinned: number;
    openThreads: number;
  };
  duplicates: DuplicateMemoryPair[];
  staleThreads: StaleThreadIssue[];
  fadingImportant: FadingMemoryIssue[];
  lowValueFragments: LowValueFragmentIssue[];
}

export type StudioChibiPose = string;

export type RoomTheme = 'cream' | 'starlight' | 'sea';
import type { RoomLayoutPreset, RoomIsoConfig, RoomLiveSync, RoomModel3d, RoomPlacement3d } from '../../room/types.ts';
export type { RoomLayoutPreset, RoomIsoConfig, RoomIsoFurnitureKey, Room3dBlueprint, Room3dBlueprintItem, RoomModel3d, RoomPlacement3d } from '../../room/types.ts';

export interface RoomCharacterInteraction {
  action: 'pet' | 'tea' | 'beckon' | 'pose' | 'photo' | 'custom';
  roomId?: string;
  spot?: string;
  pose?: string;
  text?: string;
}

export interface RoomInteractionResult {
  ok: true;
  delivered: boolean;
  message: string;
  snapshot: RoomSnapshot;
}

export type RoomSpacePatch = Partial<Omit<RoomSpace, 'id' | 'builtin'>> & { resetIsoSpots?: boolean };
export type RoomFrameMode = 'pinned' | 'latest' | 'daily_shuffle' | 'visit_shuffle' | 'starred_shuffle';
export type RoomTimePhase = 'morning' | 'day' | 'dusk' | 'night';
export type RoomWeatherKind = 'clear' | 'cloudy' | 'rain' | 'snow';
export type RoomSpot = string;
export type RoomLampMode = 'auto' | 'on' | 'off';
export type RoomPresetCharacter = 'cat' | 'whale';
export type RoomBuiltinObjectKey = 'frame' | 'desk_journal' | 'wardrobe_rack' | 'note_board' | 'lamp' | 'window';
export type RoomBadgeSource = 'none' | 'journal' | 'outfit' | 'todos' | 'weather' | 'note';

export interface RoomSpotConfig {
  pos3d?: [number, number, number];
  id: RoomSpot;
  label: string;
  builtin?: boolean;
  isAway?: boolean;
  x: number;
  y: number;
  scale: number;
  defaultPose: StudioChibiPose;
  keywords: string[];
}

import type { RoomObject } from '../../room/types.ts';
export type { RoomObject, RoomAction } from '../../room/types.ts';

export interface RoomNote {
  id: string;
  by: 'owner' | 'companion';
  text: string;
  at: number;
  source?: 'neighborhood_visit';
  guestPeerId?: string;
  guestName?: string;
}

export interface RoomSpace {
  id: string;
  name: string;
  builtin?: boolean;
  layoutPreset: RoomLayoutPreset;
  isoConfig?: RoomIsoConfig;
  keywords: string[];
  theme: RoomTheme;
  lampMode: RoomLampMode;
  ceilingLightMode?: RoomLampMode;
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
  ceilingLightMode?: RoomLampMode;
  background: {
    mode: 'svg' | 'custom';
    dayAsset?: string;
    nightAsset?: string;
  };
  character: {
    mode: 'library' | 'preset';
    characterId?: string;
    presetId: RoomPresetCharacter;
    manualRoomId?: string;
    manualSpot?: RoomSpot;
    manualPose?: StudioChibiPose;
    manualStatus?: string;
    manualSetAt?: number;
    focus?: { sessionId: string; at: number; status: string };
    dining?: { sessionId: string; status: string; at: number };
    outing?: { sessionId: string; status: string; at: number };
  };
  frameGalleryId?: string;
  frameMode?: RoomFrameMode;
  mainRoomName?: string;
  mainLayoutPreset?: RoomLayoutPreset;
  mainIsoConfig?: RoomIsoConfig;
  mainKeywords?: string[];
  notes: RoomNote[];
  lastOwnerNotesReadAt?: number;
  objects: RoomObject[];
  spots: RoomSpotConfig[];
  extraRooms?: RoomSpace[];
  updatedAt: number;
}

export interface RoomSnapshot {
  live?: RoomLiveSync;
  state: RoomState;
  character: {
    spritePose: StudioChibiPose;
    matchedOutfitSticker?: string;
  };
  stats: {
    unreadCompanionNotesCount: number;
  };
  viewingRoomId: string;
  viewingRoom: RoomSpace;
  occupiedRoomId: string;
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
    ceilingLightOn: boolean;
  };
  presence: {
    roomId: string;
    roomName: string;
    spot: RoomSpot;
    spotLabel: string;
    pos3d?: [number, number, number];
    isAway: boolean;
    x: number;
    y: number;
    scale: number;
    pose: StudioChibiPose;
    statusText: string;
    activity: string;
    location: string;
    awayNote?: string;
    visiting?: {
      visitId: string;
      peerId: string;
      displayName: string;
      roomName: string;
      enteredAt: number;
    };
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
  activeCharacterPoses: Array<{
    id: StudioChibiPose;
    label: string;
    hasSprite: boolean;
    builtin: boolean;
    keywords?: string[];
  }>;
  activeCharacterId?: string;
}

export type {
  CustomProactiveRule,
  ProactiveCapabilityPriority,
  ProactiveCapabilitySlot,
  ProactiveConfig,
  ProactiveTriggerBias,
  ProactiveTriggerGroupId,
  ProactiveTriggerSetting,
} from '../../proactive-types.ts';

export interface ProactiveDecisionItem {
  at: string;
  mode: 'gate' | 'shadow' | 'utility';
  code: string;
  score: number;
  benefit: number;
  cost: number;
  threshold: number;
  source: string;
  reason: string;
  terms: Array<{ label: string; value: number }>;
}

export interface ProactiveOverviewPayload {
  petName: string;
  status: {
    ok: boolean;
    code: string;
    reason: string;
    countToday: number;
    dailyCap: number;
    sinceUserMin: number | null;
    sinceProactiveMin: number | null;
    cooldownRemainMin: number;
    idleRemainMin: number;
    unanswered: number;
    busy: boolean;
    currentActivity: string;
    sleeping: boolean;
    lastProactiveAt: string | null;
    lastProactiveReason: string | null;
    pendingTrigger: {
      key: string;
      reason: string;
      source: string;
      salience: number;
      at: string;
    } | null;
    lastDecision: ProactiveDecisionItem | null;
  };
  settings: {
    proactiveEnabled: boolean;
    proactiveDailyCap: number;
    proactiveDecision: string;
    proactiveClinginess: number;
    idleGateMin: number;
    quietStart: string;
    quietEnd: string;
    cognitionMode: 'off' | 'shadow' | 'act';
    cognitionContactMode: 'hold' | 'send';
    heartbeatEnabled: boolean;
    heartbeatMinIdleMinutes: number;
    heartbeatChancePercent: number;
  };
  config: import('../../proactive-types.ts').ProactiveConfig;
  triggerGroups: ReadonlyArray<{
    id: import('../../proactive-types.ts').ProactiveTriggerGroupId;
    label: string;
    desc: string;
    source: string;
  }>;
}

export interface ProactivePreviewResult {
  gate: { ok: boolean; blockedBy?: string; code?: string };
  decision: {
    ok: boolean;
    score: number;
    reason: string;
    code: string;
    mode: 'gate' | 'shadow' | 'utility';
    benefit?: number;
    cost?: number;
    threshold?: number;
    terms?: Array<{ label: string; value: number }>;
  };
  reason: string;
  group: string;
  promptText: string;
  hasExtras: boolean;
}

export interface ProactiveTestSendResult {
  ok: boolean;
  delivered: boolean;
  message: string;
  promptText: string;
  overview?: ProactiveOverviewPayload;
}

export interface RoomNowPreview {
  live?: RoomLiveSync;
  roomId?: string;
  roomName?: string;
  layoutPreset?: RoomLayoutPreset;
  isoConfig?: RoomIsoConfig;
  theme: RoomTheme;
  phase: RoomTimePhase;
  weatherKind: RoomWeatherKind;
  weatherText: string;
  lampOn: boolean;
  ceilingLightOn: boolean;
  spot: RoomSpot;
  spotLabel?: string;
  isAway?: boolean;
  spotX?: number;
  pos3d?: [number, number, number];
  roomDate?: string;
  spotY?: number;
  spotScale?: number;
  pose: StudioChibiPose;
  statusText: string;
  awayNote?: string;
  visiting?: {
    visitId: string;
    peerId: string;
    displayName: string;
    roomName: string;
    enteredAt: number;
  };
  latestNoteText?: string;
  latestNoteBy?: 'owner' | 'companion';
  latestNoteSource?: 'neighborhood_visit';
  latestNoteGuestName?: string;
  spriteDataUrl?: string;
  frameDataUrl?: string;
  backgroundDataUrl?: string;
  props?: Array<{
    id: string;
    label: string;
    x: number;
    y: number;
    scale: number;
    zIndex: number;
    builtinRef?: string;
    imageDataUrl?: string;
    model3d?: RoomModel3d;
    placement3d?: RoomPlacement3d;
  }>;
}
