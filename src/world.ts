/**
 * 「我会永远陪着你」的 Coopanion 实现：角色自己的一天 + 主动开口 + 关系卡 + 日记，
 * 以及一组让模型自己维护这些状态的工具。
 *
 * 与 AstrBot 原插件的差别（详见 README）：这里不接管对话、不碰平台、不做 TTS/生图/识屏，
 * 只管“它自己的生活在动”和“什么时候它想开口”。人格仍由 CONSTITUTION.md 提供。
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import type {
  BlobInput, OutputTap, ToolCallContext, ToolDef, ToolOutcome, World, WorldHost, WorldWebUiDecl,
} from 'cortico/core/types.ts';
import { activitySpeech, type SpeechRow } from './speech-mood.ts';
import { createFigureVocabLookup } from './neighborhood/figure-vocab.ts';
import { resolveLoungeToolGroups } from './neighborhood/shared-types.ts';
import { groupActivityTool, guardLoungeAction, loungeGroup, neighborhoodTool } from './neighborhood/tools.ts';
import type { PendingNeighborhoodNote } from './neighborhood/notices.ts';
import type { NeighborhoodRuntime, PanelSocket } from './neighborhood/runtime.ts';
import type { WorldContext } from 'cortico/world.ts';
import {
  createSnapshotBackup, deleteSnapshotBackup, exportAssetBundle, importAssetBundle, listSnapshotBackups,
  restoreSnapshotBackup, updateSnapshotBackup,
  type AssetBundleMode, type AssetBundleModule,
} from './backup.ts';
import { COMPANION_CONFIG_GROUPS, diningSettings, isLifeSegmentSpeakMode, type CompanionConfig, type SelfBeliefsOrder } from './config.ts';
import { buildDiningEnvLine, readActiveDiningSession, readDiningNow, readDiningState, readPantry, writeDiningState, writePantry } from './dining/store.ts';
import { attachDiningDrawPhotos, handleCompanionDiningTool, recordDiningSpeech, type DiningToolContext } from './dining/service.ts';
import { DINING_MODES, DINING_SLOTS, isDrinkName, type DiningMealRecord, type MarketKind } from './dining/types.ts';
import { searchNearbyMarkets } from './dining/nearby-market.ts';
import { diningQuickPicks, eatDuringOuting } from './dining/outing-bridge.ts';
import { addStandaloneLeftover, editDiningMeal, readDiningDishDetail, readDiningPanel, updateDiningCollection, usePantryItem } from './dining/panel.ts';
import { availableLeftovers, remainingLeftovers } from './dining/market.ts';
import { buildManualDiningPulse, evaluateDiningPulse } from './dining/pulse.ts';
import { POSTCARD_GUIDE } from './life/postcard.ts';
import {
  applyDiningDishSticker, diningDecoration, leaveRoomNoteForLeftover, placeDiningDishInRoom, removeDiningDishFromRoom,
  removeRoomNoteForLeftover, syncRoomOnDiningFinish, syncRoomOnDiningStart,
} from './dining/room-bridge.ts';
import {
  advance, agendaLine, createInitialState, currentItem, generateAgenda, isSleeping, moodLabel,
  upcomingItem, type AgendaItem, type CompanionState, type PendingTrigger,
} from './state.ts';
import { buildContextBreakdown, buildContextText, buildProactiveText, contextSignature, contextTransientKey } from './context.ts';
import { outingToolSpec, TOOL_SPECS } from './tools.ts';
import {
  attachOutingDrawPhotos, buildManualOutingPulse, buildOutingEnvLine, classifyWeatherForOuting, collectSessionKeepsake, evaluateOutingPulse,
  handleCompanionOutingTool, isLoungewearEntry, isLoungewearOutfit, isNextSegmentAway, outingOwnerLabel, rankOutingPlaces,
  outingTimePhaseLabel, resolveOutingTimePhase, resolvePlaceSceneName, searchOutingNearby, type OutingToolContext,
} from './outing/service.ts';
import {
  clearNearbyCache, collectNearbyPlace, fetchAmapPoiPhotos, fetchAmapStaticMap, fetchNearbyPhotoDataUrl, findCachedNearbyPlace, findCachedMarket, NEARBY_DISABLED,
} from './outing/nearby.ts';
import { BUILTIN_OUTING_PLACES } from './outing/presets.ts';
import { historyDates, historyPage } from './activity-history.ts';
import { addDays, classifyPlanItem, isValidDateKey, parseClockMinutes } from './life/schedule.ts';
import { addJournalComment, deleteJournalComment, readJournalNotes } from './life/journal-notes.ts';
import {
  buildLettersEnvLine, claimDueCapsules, cleanupLetterPhotos, deleteLetter, roomLetterSummary,
  listLetters, readLetter, sendLetter,
} from './life/letters.ts';
import type { DeferredOutingSegment, OutingActionResult, OutingNearbyMapInput, OutingOverviewPayload } from './outing/types.ts';
import {
  addOutingWish, bindOutingPhotoGalleryId, deleteCustomOutingPlace, deleteOutingTrip, findOutingPlace,
  getOutingAmapKeyStatus, listOutingPlaces, markOutingWishDone, outingPlaceFields, readOutingKeepsakes, readOutingState,
  readOutingNearbySecrets, recordOutingSpeech, saveOutingAmapKey, syncActiveSessionOutfit,
  readOutingWishes, removeOutingWish, resetAllPlaceOverrides, resetBuiltinPlaceOverride,
  saveBuiltinPlaceOverride, saveCustomOutingPlace, toggleOutingTripStar, writeOutingState,
} from './outing/store.ts';
import {
  applyKeepsakeSticker, getKeepsakeMemoryDetail, placeKeepsakeInRoom, removeKeepsakeFromRoom,
  syncRoomOnOutingGo, syncRoomOnOutingHome, syncRoomOnOutingWander,
} from './outing/room-bridge.ts';
import { evaluate, reasonFor } from './proactive.ts';
import {
  applyTriggerBias, buildProactiveExtras, evaluateCustomProactiveRules, PROACTIVE_TRIGGER_GROUPS,
  readProactiveConfig, resolveTriggerGroup, writeProactiveConfig,
  type ProactiveConfig, type ProactiveTriggerGroupId,
} from './proactive-config.ts';
import { SnapshotPusher } from './snapshot.ts';
import { detectEmotion, relatedWords } from './emotion.ts';
import { isDuplicateSent, makeIntention, pickActionable, scoreThought, thinkAll, type Intention, type Thought } from './cognition.ts';
import { computeUtility } from './utility.ts';
import { deriveUserModel, renderUserModel } from './user-model.ts';
import { MindLog, type MindEvent, type MindType } from './mind.ts';
import { isMeaningfulTopicQuery } from './memory-aliases.ts';
import { MEMORY_KINDS, MemoryStore, scopeKey, type MemoryKind, type MemoryRecord } from './memory-store.ts';
import { analyzeMemoryHealth } from './memory-health.ts';
import { conflictsWithNeighborhood, isHumanEvent, scopeOfEvent } from './event-filter.ts';
import { askWithWebSearch, formatWebAnswer } from './channels/web-search.ts';
import { resolveDeepSeekKey } from './channels/web-key.ts';
import { fetchWeather, weatherTrigger } from './weather.ts';
import { fetchHolidays, fixedHolidays } from './holidays.ts';
import { searchGitmem, workspaceFor } from './gitmem.ts';
import {
  MAIN_KEY, appendJournal, emptyProfile, ensureDir, journalPath, readJournal, readJson, updateJournal, writeJsonAtomic,
  type JournalEntry, type Profile, type ProfileMap,
} from './store.ts';
import { formatLocal, hmToMinutes, humanSpan, inWindow, localParts, startOfLocalDayMs, type LocalParts } from './time.ts';
import { buildLocalHolidaysForYear } from './life/chinese-calendar.ts';
import { extractDueDate, LifeService } from './life/bridge.ts';
import { companionSpan, earlierEntry } from './life/celebration.ts';
import {
  buildFocusEnvLine, deleteFocusRecord, endFocusBreak, finishFocusSession, focusNow, pauseFocusSession, readFocusState,
  resumeFocusSession, settleExpiredFocus, startFocusBreak, startFocusSession, summarizeFocusRange,
  type FocusFinish, type FocusSession, type FocusSettlement, type FocusStart,
} from './life/focus.ts';
import { appendDayActual, readCapabilities, readLocalTodos } from './life/store.ts';
import { listUpcomingMilestones, matchMilestonesForDate, readMilestones, upsertMilestone } from './life/milestones.ts';
import { buildBondAnalytics } from './life/bond-analytics.ts';
import type { BondProfileSave, BondRange, YearBookExport, YearBookPeriod, YearBookSave } from './life/bond-types.ts';
import { buildYearBookOverview, saveYearBook, yearBookPeriod } from './life/year-book.ts';
import { exportYearBook } from './life/year-book-export.ts';
import { buildYearBookInviteText, DEFAULT_YEARBOOK_INVITE_CONFIG, normalizeYearBookInviteConfig } from './life/year-book-invite.ts';
import { yearBookLines } from './life/year-book-lines.ts';
import {
  addStudioEntryImage,
  isValidChibiPose,
  isValidLibraryCategory,
  readStudioChibiDataUrl,
  readStudioChibiRefDataUrl,
  readStudioImageDataUrl,
  removeStudioChibiRef,
  removeStudioChibiSprite,
  removeStudioCustomChibiPose,
  removeStudioEntry,
  removeStudioEntryImage,
  saveStudioChibiRef,
  saveStudioChibiSprite,
  scanStudioLibrary,
  studioLibraryRoot,
  setStudioEntryCover,
  upsertStudioCustomChibiPose,
  upsertStudioEntry,
} from './studio/library.ts';
import type { StudioLoraArchBinding } from './studio/types.ts';
import { captureRoomGallery } from './room/capture.ts';
import {
  resolveWeatherKind,
  buildRoomLive,
  buildRoomNowPreview,
  collectRoomPoseLabels,
  collectRoomSpotLabels,
  buildRoomSnapshot,
  handleRoomTool,
  inferRoomPresence,
  setMainRoomSpace,
  summarizeRooms,
} from './room/service.ts';
import {
  addRoomNote,
  countUnreadCompanionNotes,
  createRoomSpace,
  deleteRoomNote,
  deleteRoomSpace,
  listRoomSpaces,
  markRoomNotesRead,
  moveRoomObject,
  placeGalleryPhoto,
  readBuiltinPresetSpriteDataUrl,
  readRoomAssetDataUrl,
  readRoomState,
  reconcileRoomKeepsakes,
  reorderRoomSpaces,
  resolveBuiltinPresetSpritePath,
  saveRoomAsset,
  updateRoomSpace,
  updateRoomState,
  writeRoomState,
} from './room/store.ts';
import type { RoomCharacterInteraction, RoomInteractionResult, RoomLayoutPreset, RoomPresetCharacter, RoomSpace, RoomSpacePatch, RoomState, RoomTheme } from './room/types.ts';
import { isDiorama } from './room/diorama.ts';
import { handleWardrobeTool, readWardrobeState, setActiveCharacter, wearOutfit } from './studio/wardrobe.ts';
import { testCloudProfile } from './studio/cloud-provider.ts';
import {
  fetchComfyObjectInfo,
  freeComfyMemory,
  freeComfyMemoryIfIdle,
  interruptComfy,
  ensureComfyReady,
  normalizeComfyUrl,
  probeComfyServer,
} from './studio/comfy-provider.ts';
import {
  readLoraCatalog,
  resolveLoraTriggersBatch,
  writeLoraCatalog,
} from './studio/comfy-lora-meta.ts';
import { StudioComfyQueue } from './studio/comfy-queue.ts';
import { parseImportedComfyWorkflow } from './studio/comfy-workflow.ts';
import {
  collectGalleryToLibrary,
  executeStudioDraw,
  handleImggenTool,
  parseExtraLoras,
  parseToolExtraRefs,
  previewStudioDrawPrompt,
  resendGalleryImageToQq,
  type StudioDrawRuntimeHooks,
} from './studio/imggen-service.ts';
import type { StudioExtraRefInput } from './studio/imggen-types.ts';
import {
  deleteGalleryRecord,
  deleteSavedComfyWorkflow,
  findGalleryRecord,
  getSecretMasks,
  listSavedComfyWorkflows,
  readGalleryImageDataUrl,
  readGalleryRecords, withGalleryVisibility, neighborhoodGalleryIds, isNeighborhoodPhoto,
  reconcileGalleryRecords,
  readImggenSecrets,
  readImggenSettings,
  resolveGalleryImagePath,
  resolveProfileApiKey,
  resolveProfileKeyStatuses,
  saveComfyWorkflow,
  saveOnebotToken,
  saveProfileApiKey,
  setGalleryRecordStarred,
  updateGalleryNote,
  studioGalleryDir,
  writeImggenSettings,
} from './studio/imggen-store.ts';
import { defaultStudioPresets, readStudioPresets, writeStudioPresets } from './studio/presets.ts';
import { testOnebotConnection } from './studio/qq-sender.ts';
import {
  addCustomRef,
  deleteCustomRef,
  normalizeRefPurpose,
  readCustomRefDataUrl,
  readCustomRefs,
  updateCustomRef,
} from './studio/ref-library.ts';
import { inspectSessionBlobs, stripSessionBlobs } from './studio/session-blobs.ts';
import { readGalleryImageAsync, readGalleryNoteThumb } from './studio/thumbs.ts';
import type { StudioGalleryRecord } from './studio/imggen-types.ts';

const ENV_PROMPT_FILE = fileURLToPath(new URL('../ENV_PROMPT.md', import.meta.url));
const TICK_MS = 60_000;
const IDLE_DECISION_TTL = 10 * 60_000;
const IDLE_MIN_GAP = 45 * 60_000;
const IDLE_AFTER_USER_MS = 30 * 60_000;
/** 两次主动之间的最小间隔（反连续打扰；不是排程计时器）。 */
const CONTACT_GAP_MS = 30 * 60_000;
/** 换行常量：避免补丁脚本把 \n 转义弄丢。 */
const NL = String.fromCharCode(10);
const SAVE_EVERY_MS = 20_000;
const STATE_FILE = 'state.json';
const PROFILES_FILE = 'profiles.json';
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/** 屏幕探测用的黑帧/纯色帧检测（零外部依赖）：解析 PNG 并按 8×8 网格抽样检查亮度均值与方差。 */
export function imageHasContent(path: string): boolean {
  try {
    if (!path || !existsSync(path)) return false;
    const buf = readFileSync(path);
    if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) return false;
    let width = 0;
    let height = 0;
    let bitDepth = 0;
    let colorType = 0;
    let interlace = 0;
    const idats: Buffer[] = [];
    let offset = 8;
    while (offset + 12 <= buf.length) {
      const len = buf.readUInt32BE(offset);
      const type = buf.toString('ascii', offset + 4, offset + 8);
      const dataStart = offset + 8;
      const dataEnd = dataStart + len;
      if (dataEnd + 4 > buf.length) break;
      if (type === 'IHDR' && len >= 13) {
        width = buf.readUInt32BE(dataStart);
        height = buf.readUInt32BE(dataStart + 4);
        bitDepth = buf[dataStart + 8];
        colorType = buf[dataStart + 9];
        interlace = buf[dataStart + 12];
      } else if (type === 'IDAT') {
        idats.push(buf.subarray(dataStart, dataEnd));
      } else if (type === 'IEND') {
        break;
      }
      offset = dataEnd + 4;
    }
    if (width <= 0 || height <= 0 || idats.length === 0) return false;
    const channels = colorType === 0 ? 1 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 6 ? 4 : 0;
    if (bitDepth !== 8 || interlace !== 0 || channels === 0) {
      return buf.length > 4096;
    }
    const raw = inflateSync(Buffer.concat(idats));
    const bpp = channels;
    const stride = width * bpp;
    if (raw.length < height * (stride + 1)) return false;

    const sampleCols = Math.min(8, width);
    const sampleRows = Math.min(8, height);
    const colXs = Array.from({ length: sampleCols }, (_, i) => Math.floor(((i + 0.5) * width) / sampleCols));
    const rowYs = new Set(Array.from({ length: sampleRows }, (_, i) => Math.floor(((i + 0.5) * height) / sampleRows)));
    const maxSampleY = Math.max(...rowYs);

    let prev = new Uint8Array(stride);
    let curr = new Uint8Array(stride);
    const lumas: number[] = [];
    for (let y = 0; y <= maxSampleY; y += 1) {
      const rowOffset = y * (stride + 1);
      const filter = raw[rowOffset];
      const srcBase = rowOffset + 1;
      for (let i = 0; i < stride; i += 1) {
        const xVal = raw[srcBase + i];
        const a = i >= bpp ? curr[i - bpp] : 0;
        const b = prev[i];
        const c = i >= bpp ? prev[i - bpp] : 0;
        if (filter === 0) curr[i] = xVal;
        else if (filter === 1) curr[i] = (xVal + a) & 0xff;
        else if (filter === 2) curr[i] = (xVal + b) & 0xff;
        else if (filter === 3) curr[i] = (xVal + ((a + b) >> 1)) & 0xff;
        else if (filter === 4) curr[i] = (xVal + paethPredictor(a, b, c)) & 0xff;
        else return buf.length > 4096;
      }
      if (rowYs.has(y)) {
        for (const x of colXs) {
          const base = x * bpp;
          const luma = channels >= 3
            ? 0.299 * curr[base] + 0.587 * curr[base + 1] + 0.114 * curr[base + 2]
            : curr[base];
          lumas.push(luma);
        }
      }
      const swap = prev;
      prev = curr;
      curr = swap;
    }
    if (lumas.length === 0) return false;
    const mean = lumas.reduce((acc, v) => acc + v, 0) / lumas.length;
    const variance = lumas.reduce((acc, v) => acc + (v - mean) ** 2, 0) / lumas.length;
    if (variance < 4) return false;
    return mean >= 8 || variance >= 16;
  } catch {
    return false;
  }
}

interface OutingPanelAction {
  result: OutingActionResult;
  market?: boolean;
  deferred?: DeferredOutingSegment;
  invitation?: string;
}

interface IdleHistory {
  day?: string;
  at?: number;
  cues?: string[];
}

interface IdleOpportunity {
  id: string;
  at: number;
  cue: string;
}

function clampNumber(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function trimText(v: unknown, limit = 200): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, limit) : '';
}

function historyHeading(label: string, unit: string, total: number, offset: number, count: number) {
  const next = offset + count;
  const range = count ? '，当前第 ' + (offset + 1) + '–' + next + ' ' + unit : '，本页无结果';
  return label + '共 ' + total + ' ' + unit + range + '。' + (next < total ? '下一页用 offset=' + next + '。' : '已到末页。');
}

function requestsOutingPhoto(input: string) {
  if (/别拍|不(?:要|想|用|必)?拍|先不拍/.test(input)) return false;
  return /拍(?:一?张|几张|个|一组)?(?:照|合影|合照|自拍|相片|旅拍)|合个?影|来一?张(?:合照|自拍)|(?:帮|给)(?:我们|咱们|我|你|她)拍一?张/.test(input);
}

function ignoredModelKeys(keys?: string[]): Set<string> {
  return new Set(Array.isArray(keys) ? keys.map((key) => trimText(key)).filter(Boolean) : []);
}

/** 免打扰/睡觉窗口结束后再过多久才允许开口。 */
function nextWindowEnd(now: Date, tz: string, start: string, end: string): Date | null {
  const p = localParts(now, tz);
  const endMin = hmToMinutes(end);
  if (endMin === null) return null;
  const delta = (endMin - p.minutes + 1440) % 1440;
  return new Date(now.getTime() + (delta === 0 ? 1440 : delta) * 60_000 + 10 * 60_000);
}

const ECHO_PUSH_COOLDOWN_MS = 60 * 60_000;
const FOLLOWUP_DELIVERED_TTL_MS = 6 * 3_600_000;
const FOLLOWUP_AFTER_REPLY_MS = 30 * 60_000;

/** 挑选进入上下文的「心底默契」（self 自我感悟）：已锁定（pinned）始终最优先，其余按配置策略选取。 */
export function selectSelfBeliefs(
  records: readonly MemoryRecord[],
  scope: string,
  limit: number,
  order: SelfBeliefsOrder = 'balanced',
): MemoryRecord[] {
  const cap = Math.max(0, Math.min(6, Math.round(limit)));
  if (cap <= 0) return [];
  const candidates = records.filter(
    (record) => record.kind === 'self'
      && record.reviewStatus === 'approved'
      && !record.archived
      && scopeKey(record.scope) === scopeKey(scope),
  );
  if (!candidates.length) return [];
  const byImportance = (a: MemoryRecord, b: MemoryRecord) =>
    b.importance - a.importance || Date.parse(b.ts) - Date.parse(a.ts);
  const byRecent = (a: MemoryRecord, b: MemoryRecord) =>
    Date.parse(b.ts) - Date.parse(a.ts) || b.importance - a.importance;

  const pinned = candidates.filter((r) => r.details?.pinned === true);
  pinned.sort(order === 'recent' ? byRecent : byImportance);
  if (pinned.length >= cap) return pinned.slice(0, cap);

  const remain = cap - pinned.length;
  const unpinned = candidates.filter((r) => r.details?.pinned !== true);
  if (order === 'importance') {
    return [...pinned, ...unpinned.sort(byImportance).slice(0, remain)];
  }
  if (order === 'recent') {
    return [...pinned, ...unpinned.sort(byRecent).slice(0, remain)];
  }
  // balanced：已锁定打底；若剩余 1 槽且前面已有锁定项，给最新感悟，否则给重要度最高；
  // 剩余 >= 2 槽时，一半留给高重要度经典、一半留给近期新感悟。
  if (remain === 1) {
    const pick = unpinned.sort(pinned.length > 0 ? byRecent : byImportance).slice(0, 1);
    return [...pinned, ...pick];
  }
  const recentSlots = Math.floor(remain / 2);
  const classicSlots = remain - recentSlots;
  const classics = [...unpinned].sort(byImportance).slice(0, classicSlots);
  const pickedIds = new Set(classics.map((r) => r.id));
  const recents = unpinned
    .filter((r) => !pickedIds.has(r.id))
    .sort(byRecent)
    .slice(0, recentSlots);
  return [...pinned, ...classics, ...recents];
}

export class CompanionWorld implements World {
  readonly id = 'chaomuwen-xishuwen';
  private readonly ctx: WorldContext<CompanionConfig>;
  private host: WorldHost | null = null;
  private state: CompanionState;
  private profiles: ProfileMap = {};
  private dataDir: string;
  private readonly memoryStore: MemoryStore;
  private readonly mindLog: MindLog;
  private readonly life: LifeService;
  private proactiveConfig: ProactiveConfig;
  private readonly comfyQueue = new StudioComfyQueue({
    getIdleFreeMinutes: () => readImggenSettings(this.dataDir).comfyIdleFreeMinutes,
    freeIfIdle: (comfyUrl) => freeComfyMemoryIfIdle(comfyUrl),
    onLog: (message) => this.host?.log.info(`[companion] ${message}`),
  });
  private lastMindGate = '';
  private timer: ReturnType<typeof setInterval> | null = null;
  private snapshot: SnapshotPusher | null = null;
  private lastSaveAt = 0;
  private lastUserCursor: number | null = null;
  private lastUserAt: number | null = null;
  private stopped = false;
  private proactiveInFlight = false;
  private neighborhood?: NeighborhoodRuntime;
  private recentNeighborhood?: { at: number; scene: string; roomId?: string };
  private pendingNeighborhoodNote?: PendingNeighborhoodNote;
  private neighborhoodNoticeTurn = false;
  private lastContextDelivered = false;
  private lastContextPushedCursor = 0;
  private prevContextSnapshot: { sig: string; transient: string; cursor: number } | null = null;
  private tickRunning = false;
  private tickPromise: Promise<void> | null = null;
  private weatherInFlight = false;
  private idleOpportunity: IdleOpportunity | null = null;
  private preparingIdle = false;
  /** 最近一次 proactive push 的回执跟踪：区分“唤醒”与“真的产出可见正文”。 */
  private wakeTracking: { at: string; lastAt: string; reason: string } | null = null;
  /** 主动回执与同游共用本轮输出，仅缓存可见话语工具的参数。 */
  private turnSpeechText = '';
  private turnTools: Array<{ id: string; name: string; args: string }> = [];
  /** 邻里发言轮次独立缓存本轮 pet_say 参数，仅用于补齐宿主省略的形象包动作/自定义标签，绝不干扰私聊状态判定。 */
  private neighborhoodPetSayTools: Array<{ id: string; args: string }> = [];
  private lastDiningInputAt = 0;
  private readonly figureVocab: ReturnType<typeof createFigureVocabLookup>;
  private lastSinglePetSpeechCursor: number | null = 0;
  private lastOutingInputAt = 0;
  private lastOutingEventAt = 0;
  private wakeReason = '';
  private pendingReviewIds: string[] = [];
  /** 用户模型渲染缓存：10 分钟或记录数变化时重算。 */
  private userModelCache: { at: number; records: number; ignored: string; text: string; stableText: string } | null = null;

  constructor(ctx: WorldContext<CompanionConfig>) {
    this.ctx = ctx;
    const base = typeof ctx.dataDir === 'string' && ctx.dataDir ? ctx.dataDir : '.';
    this.figureVocab = createFigureVocabLookup(base);
    this.dataDir = join(base, 'private-companion');
    this.memoryStore = new MemoryStore(join(this.dataDir, 'memory'), undefined, { lock: true });
    this.mindLog = new MindLog(join(this.dataDir, 'mind.jsonl'), 500);
    this.state = createInitialState(new Date(), this.tz(), this.cfg());
    this.proactiveConfig = readProactiveConfig(this.dataDir);
    this.load();
    this.life = new LifeService({
      dataDir: this.dataDir,
      getNeighborhoodPlanContext: date => {
        const runtime = this.neighborhood;
        if (!runtime || runtime.lounge.isPaused || this.cfg().builtinNeighborhoodEnabled !== true) return null;
        const me = runtime.pairing.store.identity.peerId;
        const appointments = runtime.plans.activeOn(date)
          .map(({ planId, date, startHm, endHm, kind, title, detail, proposerName, proposerId, status, members }) => ({
            planId, date, startHm, endHm, kind, title, detail, proposerName, status, isMine: proposerId === me,
            acceptedNames: members.filter(m => m.status === 'accepted').map(m => m.displayName),
            invitedNames: members.filter(m => m.status === 'invited').map(m => m.displayName),
          }));
        return { summaryLines: runtime.buildEnvLine().split('\n').filter(Boolean), appointments };
      },
      getNeighborhoodCalendarData: (from, to) => {
        if (this.cfg().builtinNeighborhoodEnabled !== true || !this.neighborhood) return null;
        return this.neighborhood.calendarData(from, to, this.tz());
      },
      getActiveOuting: () => this.getActiveOuting(),
      getActiveDining: () => this.getActiveDining(),
      getActiveFocus: () => this.getActiveFocus(),
      tz: () => this.tz(),
      cfg: () => this.cfg(),
      persistCfg: (patch) => this.ctx.persist(patch),
      state: () => this.state,
      saveState: (force) => this.save(force),
      memoryStore: this.memoryStore,
      currentProfile: () => this.currentProfile(),
      activeScope: () => this.activeScope(),
      pushInternalEvent: this.pushInternalEvent.bind(this),
      mind: (type, summary, refs) => this.mind(type, summary, refs),
    });
  }

  /** 解析角色显示名称：优先插件自定义，留空时回退桌宠名称。 */
  private resolvedDisplayName(): string {
    const custom = trimText(this.cfg().displayName, 20);
    if (custom) return custom;
    const botName = trimText((this.ctx as { botName?: string }).botName, 20);
    if (botName && botName.toLowerCase() !== 'coo') return botName;
    return '';
  }

  private cfg(): CompanionConfig {
    return this.ctx.cfg;
  }

  private tz(): string {
    return this.ctx.timezone || 'Asia/Shanghai';
  }

  private load(): void {
    try {
      ensureDir(this.dataDir);
      const raw = readJson<Partial<CompanionState> | null>(join(this.dataDir, STATE_FILE), null);
      if (raw && typeof raw === 'object' && typeof raw.day === 'string') {
        this.state = {
          ...createInitialState(new Date(), this.tz(), this.cfg()),
          ...raw,
          ignoredUserModelKeys: [...ignoredModelKeys(raw.ignoredUserModelKeys)],
          agenda: Array.isArray(raw.agenda) ? (raw.agenda as AgendaItem[]) : [],
        };
      }
      this.profiles = readJson<ProfileMap>(join(this.dataDir, PROFILES_FILE), {});
    } catch {
      // 读不出来就用初始状态，不阻止挂载
    }
  }

  private save(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastSaveAt < SAVE_EVERY_MS) return;
    this.lastSaveAt = now;
    try {
      ensureDir(this.dataDir);
      writeJsonAtomic(join(this.dataDir, STATE_FILE), this.state);
      writeJsonAtomic(join(this.dataDir, PROFILES_FILE), this.profiles);
    } catch (error) {
      this.host?.log.warn('[companion] 状态落盘失败', String(error));
    }
  }

  // ---- World 契约 ----

  envPromptVars(): Record<string, string> {
    this.refreshState();
    const cfg = this.cfg();
    const outing = cfg.builtinOutingEnabled === true ? buildOutingEnvLine(this.dataDir) : '';
    const dining = cfg.builtinDiningEnabled === true
      ? buildDiningEnvLine(this.dataDir, Date.now(), cfg.builtinNeighborhoodEnabled === true)
      : '';
    const letters = cfg.builtinLettersEnabled === true ? buildLettersEnvLine(this.dataDir, Date.now()) : '';
    const neighborhood = cfg.builtinNeighborhoodEnabled === true ? this.neighborhood?.buildEnvLine() : '';
    const count = this.countToday();
    const gates = cfg.proactiveEnabled
      ? `主动联系：开启。由生活/状态事件触发，同一由头 6 小时内不重复；免打扰 ${cfg.quietStart}-${cfg.quietEnd}；每天最多 ${cfg.proactiveDailyCap || '不限'} 次。`
      : '主动联系：关闭（只在对方开口时回应，不主动找人）。';
    return {
      'companion.gates': gates,
      'companion.styleNote': trimText(cfg.styleNote, 600),
      'companion.lifeSummary': [this.life.envSummary(), outing, dining, letters, buildFocusEnvLine(this.dataDir), neighborhood].filter(Boolean).join('\n'),
    };
  }

  tools(): ToolDef[] {
    const cfg = this.cfg();
    const specs = TOOL_SPECS.filter((spec) => {
      if (['companion_lounge_publish', 'companion_neighborhood', 'companion_group_activity'].includes(spec.name) && cfg.builtinNeighborhoodEnabled !== true) return false;
      if (spec.name === 'companion_screen' && !cfg.screenEnabled) return false;
      if (spec.name === 'companion_web' && !cfg.webSearchEnabled) return false;
      if (spec.name === 'companion_wardrobe' && !cfg.builtinWardrobeEnabled) return false;
      if (spec.name === 'companion_draw' && !cfg.builtinImggenEnabled) return false;
      if (spec.name === 'companion_room' && !cfg.builtinRoomEnabled) return false;
      if (spec.name === 'companion_outing' && cfg.builtinOutingEnabled !== true) return false;
      if (spec.name === 'companion_letter' && cfg.builtinLettersEnabled !== true) return false;
      if (spec.name === 'companion_dining' && cfg.builtinDiningEnabled !== true) return false;
      if (spec.name === 'companion_idle_decide' && !cfg.idleActivitiesEnabled) return false;
      if (spec.name === 'companion_proactive' && !cfg.exposeMaintenanceTools) return false;
      if (spec.name === 'companion_memory' && (!cfg.memoryEnabled || !cfg.exposeMaintenanceTools)) return false;
      if (spec.name === 'companion_consolidate' && !cfg.memoryEnabled) return false;
      if ((spec.name === 'companion_recall' || spec.name === 'companion_remember' || spec.name === 'companion_thread') && !cfg.memoryEnabled) {
        return false;
      }
      if ((spec.name === 'companion_life_plan' || spec.name === 'companion_life_log' || spec.name === 'companion_todo' || spec.name === 'companion_milestone') && !cfg.lifeEngineEnabled) {
        return false;
      }
      return true;
    });
    if (cfg.outingNearbyEnabled !== true) {
      const index = specs.findIndex((spec) => spec.name === 'companion_outing');
      if (index >= 0) specs[index] = outingToolSpec(false);
    }
    return specs.map((spec) => ({
      name: spec.name,
      description: spec.description,
      parameters: spec.parameters,
      tags: spec.tags,
      handler: async (args: Record<string, unknown>, context?: ToolCallContext) => {
        try {
          if (spec.name === 'companion_lounge_publish') {
            if (this.cfg().builtinNeighborhoodEnabled !== true || !this.neighborhood) throw new Error('邻里未开启');
            const status = this.neighborhood.speaker.publish(args, context?.signal);
            return {
              verified_bubble: '已同步到公共客厅（已关联桌面气泡）。',
              lounge_only: '已发送到公共客厅。',
              pending_confirm: '已生成待确认草稿，等待主人批准后发往客厅。',
            }[status];
          }
          const inLoungeTurn = this.neighborhood?.speaker.inTurn === true;
          const inSocialEventTurn = !inLoungeTurn && this.neighborhood?.socialEventTurn === true;
          if (inLoungeTurn || inSocialEventTurn) {
            const action = args?.action;
            const policy = this.neighborhood!.speaker.budget.getConfig().loungeToolPolicy;
            if (policy.mode === 'open') return await this.dispatch(spec.name, args ?? {});
            if (inSocialEventTurn && (spec.name === 'companion_neighborhood' || spec.name === 'companion_group_activity')) {
              return await this.dispatch(spec.name, args ?? {});
            }
            if (inLoungeTurn && spec.name === 'companion_neighborhood') guardLoungeAction(this.neighborhood!, action);
            const group = loungeGroup(spec.name, action);
            const allowed = group && resolveLoungeToolGroups(policy)[group];
            const wardrobe = spec.name === 'companion_wardrobe'
              && (policy.mode !== 'strict' || action === 'status' || action === 'list' || action === 'get');
            if (allowed && (group !== 'studio' || wardrobe)) {
              return await this.dispatch(spec.name, args ?? {});
            }
            if (allowed && spec.name === 'companion_draw' && (action == null || action === '' || action === 'draw' || action === 'keywords')) {
              // 公开创作可用工坊素材，不能借底图或参考图读取聊天附件、私人相册或任意本机文件。
              const refs = parseToolExtraRefs(args?.refs ?? args?.extra_refs);
              const library = refs.length ? readCustomRefs(this.dataDir) : [];
              const sources = refs.map(ref => library.find(item => item.id === ref.source || item.title === ref.source));
              if (!args?.source_file && !args?.send && sources.every(Boolean)) {
                return await this.dispatch(spec.name, {
                  ...args, send: false, refs: refs.map((ref, i) => ({ ...ref, source: sources[i]!.id })),
                });
              }
            }
            if (inLoungeTurn) {
              this.neighborhood!.speaker.taintTool();
              throw new Error('当前为公共客厅发言轮次，为保护隐私私人工具暂不可用；请直接用 pet_say 自然回应客厅对话即可。');
            }
            throw new Error('当前为外部邻里动态轮次，按「客厅与邻里动态工具权限」该工具暂不可用（请勿把公开互动写入私人记忆，如需放行可在预算与守护面板放开对应大类）。');
          }
          return await this.dispatch(spec.name, args ?? {});
        } catch (error) {
          return {
            text: `⚠ 调用失败：${error instanceof Error ? error.message : String(error)}`,
            failed: true,
          };
        }
      },
    }));
  }

  private dispatch(name: string, args: Record<string, unknown>) {
    return withGalleryVisibility(this.cfg().builtinNeighborhoodEnabled === true, () => this.dispatchVisible(name, args));
  }

  private async dispatchVisible(name: string, args: Record<string, unknown>): Promise<string | ToolOutcome> {
    switch (name) {
      case 'companion_neighborhood':
      case 'companion_group_activity':
        if (!this.neighborhood || this.cfg().builtinNeighborhoodEnabled !== true) throw new Error('邻里未开启。');
        return name === 'companion_neighborhood' ? neighborhoodTool(this.neighborhood, args)
          : Promise.resolve(groupActivityTool(this.neighborhood, args));
      case 'companion_screen':
        return this.toolCompanionScreen();
      case 'companion_web':
        return this.toolCompanionWeb(args);
      case 'companion_state':
        return this.toolState(args);
      case 'companion_agenda':
        return this.toolAgenda(args);
      case 'companion_idle_decide':
        return this.decideIdleActivity(args);
      case 'companion_profile':
        return this.toolProfile(args);
      case 'companion_journal':
        return this.toolJournal(args);
      case 'companion_proactive':
        return this.toolProactive(args);
      case 'companion_recall':
        return this.toolRecall(args);
      case 'companion_remember':
        return this.toolRemember(args);
      case 'companion_memory':
        return this.toolMemory(args);
      case 'companion_thread':
        return this.toolThread(args);
      case 'companion_consolidate':
        return this.toolConsolidate(args);
      case 'companion_memory_read':
        return this.toolMemoryRead(args);
      case 'companion_memory_timeline':
        return this.toolMemoryTimeline(args);
      case 'companion_life_plan':
        return this.life.handleToolPlan(args);
      case 'companion_life_log':
        return this.life.handleToolLog(args);
      case 'companion_todo':
        return this.life.handleToolTodo(args);
      case 'companion_milestone':
        return this.life.handleToolMilestone(args);
      case 'companion_wardrobe': {
        const cfg = this.cfg();
        const reply = handleWardrobeTool(this.dataDir, args, {
          includeTags: cfg.wardrobeListIncludeTags,
          includeSeasonsOccasions: cfg.wardrobeListIncludeSeasonsOccasions,
          includeDesc: cfg.wardrobeListIncludeDesc,
          limit: cfg.wardrobeListLimit,
        });
        if (cfg.builtinOutingEnabled === true && trimText(args.action) === 'wear' && trimText(args.outfit ?? args.name)) {
          syncActiveSessionOutfit(this.dataDir, readWardrobeState(this.dataDir).currentOutfit);
        }
        return Promise.resolve(reply);
      }
      case 'companion_draw': {
        const hooks = this.studioDrawHooks();
        if ((this.neighborhood?.speaker.inTurn || this.neighborhood?.socialEventTurn)
          && this.neighborhood.speaker.budget.getConfig().loungeToolPolicy.mode !== 'open') {
          // 排队任务可能在本轮结束后才完成，创建任务时就隔离私聊附件和单宠活动相册。
          delete hooks.readChatBlob;
          delete hooks.onImagesSaved;
        }
        return handleImggenTool(this.dataDir, args, hooks);
      }
      case 'companion_letter':
        return Promise.resolve(this.letterTool(args));
      case 'companion_dining': {
        if (this.cfg().builtinDiningEnabled !== true) return Promise.resolve('朝暮小灶未开启。');
        const diningAction = trimText(args.action);
        if ((diningAction === 'cook' || diningAction === 'eat') && !readActiveDiningSession(this.dataDir)) {
          const conflict = this.activeNeighborhoodConflict('dining');
          if (conflict) return Promise.resolve(conflict);
        }
        const result = await handleCompanionDiningTool(this.diningContext(args), args);
        if (this.cfg().builtinNeighborhoodEnabled === true && this.neighborhood && !this.neighborhood.lounge.isPaused
          && diningAction !== 'diary' && typeof result === 'string' && (['shop', 'fridge'].includes(diningAction) || /缺|不足/.test(result))) {
          const fridge = this.neighborhood.fridge.snapshot();
          if (fridge.enabled && fridge.sharedPeers.length) {
            const available = fridge.peerOffers.find(o => o.status === 'active' && o.quantity > 0);
            if (available) return result + '\n可用 companion_neighborhood 的 fridge_take 领伙伴放的' + available.ingredientName + '。';
            if (fridge.pantryItems.some(i => i.quantity > 1)) return result + '\n有余粮可用 companion_neighborhood 的 fridge_offer 放进共享冰箱。';
          }
        }
        return result;
      }
      case 'companion_outing':
        if (this.cfg().builtinOutingEnabled !== true) return Promise.resolve('内置漫游未开启。');
        if (trimText(args.action) === 'go' && !readOutingState(this.dataDir).session) {
          const conflict = this.activeNeighborhoodConflict('outing');
          if (conflict) return Promise.resolve(conflict);
        }
        this.lastOutingInputAt = Date.now();
        return handleCompanionOutingTool(this.outingContext(args.action), args);
      case 'companion_room': {
        const live = this.life.getTodayDashboardLive(new Date());
        const roomLive = this.roomLiveInput();
        return Promise.resolve(
          handleRoomTool(this.dataDir, args, {
            outingEnabled: roomLive.outingEnabled,
            diningEnabled: roomLive.diningEnabled,
            neighborhoodEnabled: roomLive.neighborhoodEnabled,
            activeVisit: roomLive.activeVisit,
            tz: this.tz(),
            sleeping: this.state.sleeping,
            activity: this.state.activity,
            location: this.state.location,
            weather: this.state.weather,
            currentSegment: live?.currentSegment ?? null,
          }),
        );
      }
      default:
        return Promise.resolve(`未知工具 ${name}`);
    }
  }

  webUi(): WorldWebUiDecl {
    const cfg = this.cfg();
    const state = this.state;
    const count = this.countToday();
    let stat = '尚未读取';
    try {
      stat = `状态 ${statSync(join(this.dataDir, STATE_FILE)).mtime.toLocaleString('zh-CN')}`;
    } catch {
      // 还没落盘
    }
    return {
      label: '朝暮温-夕拾温',
      lamps: [
        {
          label: '主动联系',
          state: cfg.proactiveEnabled ? 'online' : 'offline',
          hint: cfg.proactiveEnabled ? '等待生活/状态触发' : '已关闭',
        },
        {
          label: '生活',
          state: state.sleeping ? 'loading' : 'online',
          hint: state.sleeping ? '在睡觉' : `正在${state.activity}`,
        },
        {
          label: '记忆',
          state: cfg.memoryEnabled ? 'online' : 'offline',
          hint: cfg.memoryEnabled
            ? `记录 ${this.memoryStore.stats().records} · 事件 ${this.memoryStore.stats().events}`
            : '已关闭',
        },
        ...(cfg.webSearchEnabled ? [{
          label: '联网',
          state: 'online' as const,
          hint: '按需查询，不每句都联网',
        }] : []),
      ],
      badges: [
        { label: '精力', value: Math.round(state.energy), tone: state.energy < 35 ? 'off' : 'on' },
        { label: '心情', value: moodLabel(state.mood), tone: state.mood < 40 ? 'off' : 'plain' },
        { label: '今日主动', value: `${count}/${cfg.proactiveDailyCap || '∞'}` },
      ],
      promptDocs: [
        {
          key: 'worlds.chaomuwen-xishuwen.envPrompt',
          title: '朝暮温-夕拾温 · 环境提示词',
          description: '进 system 前缀的那一段：过日子与说话的分寸。改这里不用改代码。',
          path: ENV_PROMPT_FILE,
          role: 'envPrompt',
          vars: [
            { name: 'companion.gates', description: '当前主动联系的规则摘要（免打扰/间隔/上限）', multiline: false },
            { name: 'companion.styleNote', description: '设置页里的「风格补充」，留空则整段为空', multiline: true },
            { name: 'companion.lifeSummary', description: '今日/明日生活节律粗背景与已启用能力约定', multiline: true },
          ],
        },
      ],
      config: [],
      panels: [
        {
          id: 'life',
          title: '生活与记忆',
          description: '查看生活状态、日程、日历、待办、完整记忆、胡思乱想、感受与未完成约定。',
          getMethods: [
            'dashboard', 'overview', 'context_preview', 'fields', 'constellation', 'search', 'records', 'recent', 'mind', 'proactive_overview', 'merges', 'unmerge', 'memory_health',
            'life_overview', 'life_preview_weights', 'life_preview_plan_context',
            ...(this.cfg().builtinNeighborhoodEnabled === true ? ['neighborhood_plan_list'] : []),
            'calendar_month', 'calendar_day', 'calendar_export_month_book', 'todos_list', 'focus_overview',
            'bond_analytics', 'life_year_book_overview', 'life_year_book_export',
            'journal_comments_list',
            ...(this.cfg().builtinLettersEnabled === true ? ['letters_list'] : []),
            'studio_library_overview', 'studio_library_image', 'studio_chibi_image', 'studio_chibi_ref_image',
            'studio_imggen_overview', 'studio_gallery_image', 'studio_gallery_notes',
            'studio_comfy_probe', 'studio_comfy_queue',
            'room_snapshot', 'room_live', 'room_preset_sprite',
            ...(this.cfg().builtinDiningEnabled === true ? ['dining_overview', 'dining_menu', 'dining_roll', 'dining_nearby_markets', 'dining_dish_detail'] : []),
            'outing_overview', 'outing_keepsake_detail', 'outing_nearby_search', 'outing_nearby_map', 'outing_nearby_secret_status',
            ...(this.cfg().builtinOutingEnabled === true && this.cfg().outingNearbyEnabled === true ? ['outing_nearby_photo', 'outing_nearby_poi_photos'] : []),
            'backup_list',
          ],
        },
        { id: 'settings', title: '配置', description: '按生活场景浏览和搜索配置。', getMethods: ['backup_list', 'outing_nearby_secret_status'] },
      ],
      ...(this.neighborhood ? {
        stream: (panel: string, socket: PanelSocket) => this.neighborhood?.stream(panel, socket),
      } : {}),
      invoke: async (panel, method, args) => {
        if (this.neighborhood && this.cfg().builtinNeighborhoodEnabled === true
          && (panel === 'life' || panel === 'settings') && method.startsWith('neighborhood_')) {
          if (panel !== 'life' && ['neighborhood_media_save_original', 'neighborhood_room_share_photo', 'neighborhood_media_retry', 'neighborhood_media_read', 'neighborhood_gallery_list', 'neighborhood_lounge_send', 'neighborhood_send'].includes(method)) {
            throw new Error('请从生活面板使用邻里图片');
          }
          return this.neighborhood.invoke(method, args?.[0] as Record<string, unknown>);
        }
        if ((panel === 'settings' || panel === 'life') && method === 'fields') {
          const cfg = this.cfg();
          return COMPANION_CONFIG_GROUPS.flatMap((group) => Object.entries(group.schema.properties).map(([path, schema]) => {
            const key = path.slice('worlds.chaomuwen-xishuwen.'.length) as keyof CompanionConfig;
            return { group: group.id, path, key, schema, value: cfg[key] };
          }));
        }
        if ((panel === 'settings' || panel === 'life') && method === 'save') {
          const lifeContextKeys = new Set([
            'memoryNotesInPrompt', 'selfBeliefsInPrompt', 'selfBeliefsOrder', 'recentMemoryInPrompt',
            'memorySnippetChars', 'contextRulesMaxChars', 'journalInPrompt', 'userModelInPrompt',
            'workingMemoryInPrompt', 'emotionEchoEnabled',
          ]);
          const changes = Array.isArray(args?.[0]) ? args[0] as Array<{ group?: string; values?: Record<string, unknown> }> : [];
          const patch: Partial<CompanionConfig> = {};
          let count = 0;
          for (const change of changes) {
            const values = change?.values && typeof change.values === 'object' ? change.values : {};
            for (const [path, value] of Object.entries(values)) {
              const key = path.startsWith('worlds.chaomuwen-xishuwen.') ? path.slice('worlds.chaomuwen-xishuwen.'.length) : '';
              if (!key || !COMPANION_CONFIG_GROUPS.some((group) => Object.hasOwn(group.schema.properties, path))) continue;
              if (panel === 'life' && !lifeContextKeys.has(key)) continue;
              if (key === 'lifeSegmentSpeakMode' && !isLifeSegmentSpeakMode(value)) continue;
              if (key === 'builtinNeighborhoodEnabled' && typeof value !== 'boolean') continue;
              if (key === 'neighborhoodSharedDir' && typeof value !== 'string') continue;
              if (key === 'diningCookPace' && value !== 'light' && value !== 'guided') continue;
              if ((key === 'builtinLettersEnabled' || key === 'builtinDiningEnabled' || key === 'diningNearbyMarketEnabled') && typeof value !== 'boolean') continue;
              (patch as Record<string, unknown>)[key] = value;
              count += 1;
            }
          }
          if (!count) return { saved: 0 };
          this.ctx.persist(patch);
          return { saved: count };
        }
        if (panel === 'settings' && [
          'outing_nearby_secret_status', 'outing_nearby_secret_set',
          'backup_list', 'backup_create', 'backup_update', 'backup_delete', 'backup_restore',
          'asset_bundle_export', 'asset_bundle_import',
        ].includes(method)) {
          return this.invokeMemoryPanel('life', method, args);
        }
        return this.invokeMemoryPanel(panel, method, args);
      },
      storage: [
        {
          key: 'companion-state',
          label: '状态 / 日程 / 关系卡 / 日记',
          kind: 'disk',
          location: this.dataDir,
          danger: true,
          note: '清空后它今天的生活、关系卡与日记都会重置，不可恢复。',
          stat: () => {
            const journal = readJournal(this.dataDir, 500).length;
            const mem = this.memoryStore.stats();
            return `${stat} · 日程 ${this.state.agenda.length} 项 · 关系卡 ${Object.keys(this.profiles).length} 张 · 日记 ${journal} 条`
              + ` · 记忆 ${mem.records} 条 / 事件 ${mem.events} 条`;
          },
          clear: () => {
            this.state = createInitialState(new Date(), this.tz(), this.cfg());
            this.profiles = {};
            try {
              writeFileSync(journalPath(this.dataDir), '', 'utf8');
            } catch {
              // 文件不存在就算了
            }
            this.save(true);
            return '已重置：状态、日程、关系卡与日记都清空了。';
          },
        },
      ],
    };
  }

  private mindEventForPanel(event: MindEvent) {
    const memoryId = event.refs?.memoryId;
    const record = typeof memoryId === 'string' ? this.memoryStore.read(memoryId) : undefined;
    return {
      ts: event.ts,
      type: event.type,
      summary: event.summary,
      refs: event.refs ?? {},
      ...(record ? { memoryText: record.text, memoryKind: record.kind } : {}),
    };
  }

  /** 工坊（内置衣柜、共享素材库与内置生图工坊）面板 RPC 处理。 */
  /** 精简相册列表负载：去掉列表卡片不展示的超长 composedPrompt，点开单张大图时再按需返回完整记录。 */
  private compactGalleryForList(records: StudioGalleryRecord[]): StudioGalleryRecord[] {
    return records.map((r) => (r.composedPrompt ? { ...r, composedPrompt: '' } : r));
  }

  private gallerySources(records: StudioGalleryRecord[]) {
    if (!records.length) return {};
    const outing = readOutingState(this.dataDir);
    const dining = readDiningState(this.dataDir);
    const travel = new Set<string>();
    const meals = new Set<string>();
    for (const trip of [outing.session, ...outing.trips]) {
      for (const photo of trip?.photos ?? []) if (photo.galleryId) travel.add(photo.galleryId);
    }
    for (const meal of [dining.session, ...dining.meals]) {
      for (const photo of meal?.photos ?? []) meals.add(photo.id);
    }
    // 旅途中用餐可能同时记入两份手账，优先标记更具体的餐桌照片。
    return Object.fromEntries(records.map(r => {
      if (r.profileName === '3D 盲盒拍立得' || r.profileId === 'room-capture') return [r.id, 'diorama'];
      if (meals.has(r.id)) return [r.id, 'dining'];
      if (travel.has(r.id)) return [r.id, 'outing'];
      const tags = (r as { tags?: string[] }).tags ?? [];
      const hints = [r.prompt, r.scene, r.profileName, tags, ...Object.values(r.keywords ?? {})].join(' ');
      if (/3D\s*盲盒拍立得|\bdiorama[-_ ]capture\b/i.test(hints)) return [r.id, 'diorama'];
      if (/朝暮小灶|小灶美食|餐桌图卡|美食摄影|\bdining\b/i.test(hints)) return [r.id, 'dining'];
      if (/漫游旅拍|旅拍|城市漫游|\bouting\b/i.test(hints)) return [r.id, 'outing'];
      return [r.id, 'studio'];
    }));
  }

  private async handleStudioPanelMethod(method: string, args: unknown[]): Promise<unknown | undefined> {
    if (method === 'studio_library_overview') {
      const library = scanStudioLibrary(this.dataDir);
      const wardrobe = readWardrobeState(this.dataDir);
      const cfg = this.cfg();
      return {
        root: library.root,
        byCategory: library.byCategory,
        problems: library.problems,
        wardrobe,
        listConfig: {
          includeTags: cfg.wardrobeListIncludeTags !== false,
          includeSeasonsOccasions: cfg.wardrobeListIncludeSeasonsOccasions !== false,
          includeDesc: cfg.wardrobeListIncludeDesc === true,
          limit: Math.max(5, Math.min(50, Math.round(Number(cfg.wardrobeListLimit ?? 20)) || 20)),
        },
      };
    }
    if (method === 'studio_wardrobe_config_save') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const patch: Partial<CompanionConfig> = {};
      if (typeof payload.includeTags === 'boolean') patch.wardrobeListIncludeTags = payload.includeTags;
      if (typeof payload.includeSeasonsOccasions === 'boolean') {
        patch.wardrobeListIncludeSeasonsOccasions = payload.includeSeasonsOccasions;
      }
      if (typeof payload.includeDesc === 'boolean') patch.wardrobeListIncludeDesc = payload.includeDesc;
      if (typeof payload.limit === 'number' && Number.isFinite(payload.limit)) {
        patch.wardrobeListLimit = Math.max(5, Math.min(50, Math.round(payload.limit)));
      }
      this.ctx.persist(patch);
      const cfg = this.cfg();
      return {
        listConfig: {
          includeTags: cfg.wardrobeListIncludeTags !== false,
          includeSeasonsOccasions: cfg.wardrobeListIncludeSeasonsOccasions !== false,
          includeDesc: cfg.wardrobeListIncludeDesc === true,
          limit: Math.max(5, Math.min(50, Math.round(Number(cfg.wardrobeListLimit ?? 20)) || 20)),
        },
      };
    }
    if (method === 'studio_library_image') {
      const category = args[0];
      const id = String(args[1] ?? '');
      const filename = typeof args[2] === 'string' && args[2].trim() ? args[2].trim() : undefined;
      if (!isValidLibraryCategory(category)) {
        return { ok: false, error: '未知素材分类' };
      }
      return readStudioImageDataUrl(this.dataDir, category, id, filename);
    }
    if (method === 'studio_entry_save' || method === 'studio_library_upsert') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const category = payload.category;
      if (!isValidLibraryCategory(category)) throw new Error('请选择有效的素材分类');
      const entry = upsertStudioEntry(this.dataDir, {
        category,
        id: typeof payload.id === 'string' ? payload.id : undefined,
        name: String(payload.name ?? ''),
        aliases: payload.aliases as string[] | string | undefined,
        tags: payload.tags as string[] | string | undefined,
        seasons: payload.seasons as string[] | string | undefined,
        occasions: payload.occasions as string[] | string | undefined,
        desc: typeof payload.desc === 'string' ? payload.desc : '',
        persona: typeof payload.persona === 'string' ? payload.persona : '',
        expressions: typeof payload.expressions === 'string' ? payload.expressions : '',
        defaultOutfit: typeof payload.defaultOutfit === 'string' ? payload.defaultOutfit : '',
        outfitByContext: payload.outfitByContext as Record<string, string> | string | undefined,
        chibiOutfitBindings: payload.chibiOutfitBindings as Record<string, string> | undefined,
        memberCharacters: payload.memberCharacters as string[] | string | undefined,
        loras: payload.loras as Record<string, StudioLoraArchBinding> | undefined,
        cover: typeof payload.cover === 'string' ? payload.cover : undefined,
      }, 'replace');
      const library = scanStudioLibrary(this.dataDir);
      return { entry, byCategory: library.byCategory, problems: library.problems };
    }
    if (method === 'studio_entry_delete') {
      const category = args[0];
      const id = String(args[1] ?? '');
      if (!isValidLibraryCategory(category)) throw new Error('未知素材分类');
      const res = removeStudioEntry(this.dataDir, category, id);
      const library = scanStudioLibrary(this.dataDir);
      return { ...res, byCategory: library.byCategory, problems: library.problems };
    }
    if (method === 'studio_entry_upload_image') {
      const category = args[0];
      const id = String(args[1] ?? '');
      const opts = (args[2] && typeof args[2] === 'object' ? args[2] : {}) as Record<string, unknown>;
      if (!isValidLibraryCategory(category)) throw new Error('未知素材分类');
      const res = addStudioEntryImage(this.dataDir, category, id, {
        dataUrl: typeof opts.dataUrl === 'string' ? opts.dataUrl : undefined,
        filename: typeof opts.filename === 'string' ? opts.filename : undefined,
        setAsCover: opts.setAsCover === true,
      });
      const library = scanStudioLibrary(this.dataDir);
      return { ...res, byCategory: library.byCategory, problems: library.problems };
    }
    if (method === 'studio_entry_set_cover') {
      const category = args[0];
      const id = String(args[1] ?? '');
      const filename = String(args[2] ?? '');
      if (!isValidLibraryCategory(category)) throw new Error('未知素材分类');
      const entry = setStudioEntryCover(this.dataDir, category, id, filename);
      const library = scanStudioLibrary(this.dataDir);
      return { entry, byCategory: library.byCategory, problems: library.problems };
    }
    if (method === 'studio_entry_remove_image') {
      const category = args[0];
      const id = String(args[1] ?? '');
      const filename = String(args[2] ?? '');
      if (!isValidLibraryCategory(category)) throw new Error('未知素材分类');
      const entry = removeStudioEntryImage(this.dataDir, category, id, filename);
      const library = scanStudioLibrary(this.dataDir);
      return { entry, byCategory: library.byCategory, problems: library.problems };
    }
    if (method === 'studio_wardrobe_wear') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const res = wearOutfit(this.dataDir, {
        outfit: String(payload.outfit ?? ''),
        situation: typeof payload.situation === 'string' ? payload.situation : undefined,
        note: typeof payload.note === 'string' ? payload.note : undefined,
        by: 'owner',
      });
      if (this.cfg().builtinOutingEnabled === true) syncActiveSessionOutfit(this.dataDir, res.state.currentOutfit);
      return { wardrobe: res.state, matchedId: res.matchedId, inLibrary: res.inLibrary };
    }
    if (method === 'studio_wardrobe_set_active_character') {
      const id = String(args[0] ?? '');
      const wardrobe = setActiveCharacter(this.dataDir, id);
      return { wardrobe };
    }
    if (method === 'studio_imggen_overview') {
      const opts = args[0] && typeof args[0] === 'object' ? (args[0] as { includeGallery?: boolean }) : {};
      const settings = readImggenSettings(this.dataDir);
      const secrets = readImggenSecrets(this.dataDir);
      const masks = getSecretMasks(secrets);
      const presets = readStudioPresets(this.dataDir);
      const nbOn = this.cfg().builtinNeighborhoodEnabled === true;
      const gallery = opts.includeGallery === false
        ? []
        : this.compactGalleryForList(
            readGalleryRecords(this.dataDir).filter((r) => nbOn || !isNeighborhoodPhoto(r)),
          );
      const lib = scanStudioLibrary(this.dataDir);
      const wardrobe = readWardrobeState(this.dataDir);
      return {
        settings,
        profileKeyMasks: masks.profileKeyMasks,
        profileKeyStatuses: resolveProfileKeyStatuses(this.dataDir, settings.profiles),
        onebotTokenMask: masks.onebotTokenMask,
        presets,
        gallery,
        gallerySources: this.gallerySources(gallery),
        galleryRooms: opts.includeGallery !== false && this.cfg().builtinRoomEnabled
          ? listRoomSpaces(readRoomState(this.dataDir)).map(({ id, name, layoutPreset }) => ({
              id, name, isDiorama: isDiorama(layoutPreset),
            }))
          : [],
        customRefs: readCustomRefs(this.dataDir),
        currentOutfit: wardrobe.currentOutfit,
        activeCharacterId: wardrobe.activeCharacterId,
        defaultGalleryDir: studioGalleryDir(this.dataDir),
        comfyWorkflows: listSavedComfyWorkflows(this.dataDir),
        comfyQueue: this.comfyQueue.snapshot(),
        loraCatalog: readLoraCatalog(this.dataDir),
        libraryOptions: {
          characters: lib.byCategory.characters.map((e) => ({
            id: e.id,
            name: e.name,
            hasImage: e.images.length > 0,
            isMulti: Boolean(
              (e.memberCharacters?.length ?? 0) > 0
              || Object.values(e.loras).some((v) => Array.isArray(v) && v.length > 1),
            ),
            memberCount: e.memberCharacters?.length ?? 0,
          })),
          outfits: lib.byCategory.outfits.map((e) => ({ id: e.id, name: e.name, hasImage: e.images.length > 0 })),
          scenes: lib.byCategory.scenes.map((e) => ({ id: e.id, name: e.name, hasImage: e.images.length > 0 })),
          props: lib.byCategory.props.map((e) => ({ id: e.id, name: e.name, hasImage: e.images.length > 0 })),
        },
      };
    }
    if (method === 'studio_imggen_save_settings') {
      const saved = writeImggenSettings(this.dataDir, args[0]);
      this.comfyQueue.refreshIdleFreeTimer();
      return { settings: saved, profileKeyStatuses: resolveProfileKeyStatuses(this.dataDir, saved.profiles) };
    }
    if (method === 'studio_imggen_save_key') {
      const profileId = String(args[0] ?? '');
      const apiKey = String(args[1] ?? '');
      const profileKeyMasks = saveProfileApiKey(this.dataDir, profileId, apiKey);
      const settings = readImggenSettings(this.dataDir);
      return { profileKeyMasks, profileKeyStatuses: resolveProfileKeyStatuses(this.dataDir, settings.profiles) };
    }
    if (method === 'studio_imggen_save_onebot_token') {
      const token = String(args[0] ?? '');
      const onebotTokenMask = saveOnebotToken(this.dataDir, token);
      return { onebotTokenMask };
    }
    if (method === 'studio_imggen_test_profile') {
      const profileId = String(args[0] ?? '');
      const settings = readImggenSettings(this.dataDir);
      const profile = settings.profiles.find((p) => p.id === profileId) ?? settings.profiles[0];
      if (!profile) return { ok: false, detail: '未找到指定档案' };
      if (profile.backend === 'comfyui') {
        const probe = await probeComfyServer(profile.comfyUrl);
        if (!probe.online) {
          return { ok: false, detail: probe.error || `连不上本地 ComfyUI（${probe.url}）` };
        }
        const vram = probe.vramTotal
          ? `，显存 ${(Number(probe.vramFree ?? 0) / 1024 ** 3).toFixed(1)}/${(probe.vramTotal / 1024 ** 3).toFixed(1)} GB`
          : '';
        return {
          ok: true,
          detail: `ComfyUI ${probe.comfyVersion || ''} 在线（${probe.gpuName || 'GPU'}${vram}，检测到 ${probe.unets.length + probe.checkpoints.length} 个主模型、${probe.loras.length} 个 LoRA）`,
        };
      }
      const key = resolveProfileApiKey(this.dataDir, profile.id, profile.apiKeyEnv);
      return testCloudProfile(profile, key);
    }
    if (method === 'studio_imggen_test_qq') {
      const settings = readImggenSettings(this.dataDir);
      const secrets = readImggenSecrets(this.dataDir);
      return testOnebotConnection(settings.qq, secrets.onebotToken);
    }
    if (method === 'studio_session_blobs_status') {
      return inspectSessionBlobs(this.dataDir);
    }
    if (method === 'studio_session_blobs_strip') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const keepRecent = typeof payload.keepRecent === 'number' && Number.isFinite(payload.keepRecent)
        ? payload.keepRecent
        : 0;
      return stripSessionBlobs(this.dataDir, { keepRecent });
    }
    if (method === 'studio_imggen_save_presets') {
      const raw = args[0];
      const saved = raw === 'reset'
        ? writeStudioPresets(this.dataDir, defaultStudioPresets())
        : writeStudioPresets(this.dataDir, (raw && typeof raw === 'object' ? raw : {}) as Record<string, never>);
      return { presets: saved };
    }
    if (method === 'studio_imggen_preview_prompt') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      return previewStudioDrawPrompt(this.dataDir, {
        prompt: String(payload.prompt ?? ''),
        profileId: typeof payload.profileId === 'string' ? payload.profileId : undefined,
        characters: Array.isArray(payload.characters) ? payload.characters.map(String) : [],
        outfits: Array.isArray(payload.outfits) ? payload.outfits.map(String) : [],
        scene: typeof payload.scene === 'string' ? payload.scene : undefined,
        props: Array.isArray(payload.props) ? payload.props.map(String) : [],
        situation: typeof payload.situation === 'string' ? payload.situation : undefined,
        expression: typeof payload.expression === 'string' ? payload.expression : undefined,
        pose: typeof payload.pose === 'string' ? payload.pose : undefined,
        shot: typeof payload.shot === 'string' ? payload.shot : undefined,
        light: typeof payload.light === 'string' ? payload.light : undefined,
        style: typeof payload.style === 'string' ? payload.style : undefined,
        loraWeightPreset: typeof payload.loraWeightPreset === 'string' ? payload.loraWeightPreset : undefined,
        extraLoras: parseExtraLoras(payload.extraLoras),
        negative: typeof payload.negative === 'string' ? payload.negative : undefined,
        sourceFile: typeof payload.sourceFile === 'string' ? payload.sourceFile : undefined,
        initImageDataUrl: typeof payload.initImageDataUrl === 'string' ? payload.initImageDataUrl : undefined,
        extraRefs: this.parseRpcExtraRefs(payload.extraRefs),
        extraRefGalleryIds: Array.isArray(payload.extraRefGalleryIds) ? payload.extraRefGalleryIds.map(String) : undefined,
        extraRefDataUrls: Array.isArray(payload.extraRefDataUrls)
          ? payload.extraRefDataUrls.filter((x): x is string => typeof x === 'string').slice(0, 3)
          : undefined,
        autoWardrobe: payload.autoWardrobe === false ? false : true,
      });
    }
    if (method === 'studio_imggen_draw') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const res = await executeStudioDraw(
        this.dataDir,
        {
          prompt: String(payload.prompt ?? ''),
          profileId: typeof payload.profileId === 'string' ? payload.profileId : undefined,
          characters: Array.isArray(payload.characters) ? payload.characters.map(String) : [],
          outfits: Array.isArray(payload.outfits) ? payload.outfits.map(String) : [],
          scene: typeof payload.scene === 'string' ? payload.scene : undefined,
          props: Array.isArray(payload.props) ? payload.props.map(String) : [],
          situation: typeof payload.situation === 'string' ? payload.situation : undefined,
          expression: typeof payload.expression === 'string' ? payload.expression : undefined,
          pose: typeof payload.pose === 'string' ? payload.pose : undefined,
          shot: typeof payload.shot === 'string' ? payload.shot : undefined,
          light: typeof payload.light === 'string' ? payload.light : undefined,
          style: typeof payload.style === 'string' ? payload.style : undefined,
          loraWeightPreset: typeof payload.loraWeightPreset === 'string' ? payload.loraWeightPreset : undefined,
          size: typeof payload.size === 'string' ? payload.size : undefined,
          aspectRatio: typeof payload.aspectRatio === 'string' ? payload.aspectRatio : undefined,
          count: typeof payload.count === 'number' ? payload.count : 1,
          extraLoras: parseExtraLoras(payload.extraLoras),
          negative: typeof payload.negative === 'string' ? payload.negative : undefined,
          seed: typeof payload.seed === 'number' && Number.isSafeInteger(payload.seed) && payload.seed >= 0 ? payload.seed : undefined,
          sourceFile: typeof payload.sourceFile === 'string' ? payload.sourceFile : undefined,
          initImageDataUrl: typeof payload.initImageDataUrl === 'string' ? payload.initImageDataUrl : undefined,
          denoise: typeof payload.denoise === 'number' && Number.isFinite(payload.denoise) ? payload.denoise : undefined,
          extraRefs: this.parseRpcExtraRefs(payload.extraRefs),
          extraRefGalleryIds: Array.isArray(payload.extraRefGalleryIds) ? payload.extraRefGalleryIds.map(String) : undefined,
          extraRefDataUrls: Array.isArray(payload.extraRefDataUrls)
            ? payload.extraRefDataUrls.filter((x): x is string => typeof x === 'string').slice(0, 3)
            : undefined,
          autoWardrobe: payload.autoWardrobe === false ? false : true,
          galleryCategory:
            payload.galleryCategory === 'chibi'
            || payload.galleryCategory === 'room_object'
            || payload.galleryCategory === 'room_bg'
              ? payload.galleryCategory
              : 'photo',
          asyncMode: payload.asyncMode === true,
          sendQq: payload.sendQq === true,
          qqTarget: typeof payload.qqTarget === 'string' ? payload.qqTarget : undefined,
          caption: typeof payload.caption === 'string' ? payload.caption : undefined,
          source: 'panel',
        },
        this.studioDrawHooks(),
      );
      const previews: Record<string, string> = {};
      for (const rec of res.records) {
        const img = readGalleryImageDataUrl(this.dataDir, rec.id);
        if (img.ok) previews[rec.id] = img.dataUrl;
      }
      return {
        ok: res.ok,
        queued: res.queued === true,
        jobId: res.jobId,
        message: res.message,
        records: res.records,
        composedPrompt: res.composedPrompt,
        qqNote: res.qqNote,
        previews,
        gallerySources: this.gallerySources(res.records),
        gallery: this.compactGalleryForList(readGalleryRecords(this.dataDir)),
        comfyQueue: this.comfyQueue.snapshot(),
      };
    }
    if (method === 'studio_comfy_probe' || method === 'studio_comfy_start') {
      const settings = readImggenSettings(this.dataDir);
      const url = typeof args[0] === 'string' && args[0].trim()
        ? args[0].trim()
        : (settings.profiles.find((p) => p.backend === 'comfyui')?.comfyUrl || 'http://127.0.0.1:8188');
      if (method === 'studio_comfy_start') {
        const base = normalizeComfyUrl(url);
        if (!settings.profiles.some((p) => p.backend === 'comfyui' && normalizeComfyUrl(p.comfyUrl) === base)) {
          throw new Error('请先保存本地档案地址');
        }
        await ensureComfyReady(base, settings.comfyLaunchCommand);
      }
      const probe = await probeComfyServer(url);
      const loraMeta = probe.online
        ? resolveLoraTriggersBatch(this.dataDir, probe.loras, settings.comfyLaunchCommand)
        : {};
      return { ...probe, loraMeta };
    }
    if (method === 'studio_comfy_save_lora_catalog') {
      const saved = writeLoraCatalog(this.dataDir, args[0]);
      return { loraCatalog: saved };
    }
    if (method === 'studio_comfy_import_workflow') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const rawText = typeof payload.jsonText === 'string' ? payload.jsonText.trim() : '';
      const filePath = typeof payload.filePath === 'string' ? payload.filePath.trim() : '';
      const name = typeof payload.name === 'string' ? payload.name.trim() : '';
      const comfyUrl = typeof payload.comfyUrl === 'string' ? payload.comfyUrl.trim() : undefined;
      let parsed: unknown;
      let fileName = name;
      if (rawText) {
        parsed = JSON.parse(rawText);
      } else if (filePath) {
        if (!existsSync(filePath)) throw new Error(`文件不存在：${filePath}`);
        parsed = JSON.parse(readFileSync(filePath, 'utf8'));
        if (!fileName) fileName = filePath.split(/[\\/]/).pop()?.replace(/\.json$/i, '') || '自定义工作流';
      } else {
        throw new Error('请提供工作流 JSON 内容或选择本地 .json 文件');
      }
      const objectInfo = await fetchComfyObjectInfo(comfyUrl);
      const converted = parseImportedComfyWorkflow(parsed, {
        fileName,
        templatize: payload.templatize !== false,
        objectInfo: objectInfo ?? undefined,
      });
      const saved = saveComfyWorkflow(this.dataDir, {
        id: typeof payload.id === 'string' ? payload.id : undefined,
        name: fileName || '自定义工作流',
        arch: converted.arch,
        summary: converted.summary,
        graph: converted.graph,
      });
      return {
        workflow: {
          id: saved.id,
          name: saved.name,
          arch: saved.arch,
          updatedAt: saved.updatedAt,
          summary: saved.summary,
        },
        convertedFromUi: converted.convertedFromUi,
        workflows: listSavedComfyWorkflows(this.dataDir),
      };
    }
    if (method === 'studio_comfy_delete_workflow') {
      const removed = deleteSavedComfyWorkflow(this.dataDir, String(args[0] ?? ''));
      return { removed, workflows: listSavedComfyWorkflows(this.dataDir) };
    }
    if (method === 'studio_comfy_queue') {
      return this.comfyQueue.snapshot();
    }
    if (method === 'studio_comfy_cancel') {
      const jobId = typeof args[0] === 'string' && args[0].trim() ? args[0].trim() : undefined;
      const comfyUrl = typeof args[1] === 'string' && args[1].trim()
        ? args[1].trim()
        : (readImggenSettings(this.dataDir).profiles.find((p) => p.backend === 'comfyui')?.comfyUrl || 'http://127.0.0.1:8188');
      const res = this.comfyQueue.cancel(jobId);
      if (!res.ok && !jobId) {
        const interrupted = await interruptComfy(comfyUrl);
        return {
          ok: interrupted,
          note: interrupted ? '已向 ComfyUI 发送中断指令' : res.note,
          queue: this.comfyQueue.snapshot(),
        };
      }
      return { ...res, queue: this.comfyQueue.snapshot() };
    }
    if (method === 'studio_comfy_free') {
      const url = typeof args[0] === 'string' && args[0].trim()
        ? args[0].trim()
        : (readImggenSettings(this.dataDir).profiles.find((p) => p.backend === 'comfyui')?.comfyUrl || 'http://127.0.0.1:8188');
      const ok = await freeComfyMemory(url);
      if (ok) this.comfyQueue.cancelIdleFreeTimer(true);
      return { ok, note: ok ? '已通知 ComfyUI 卸载旧模型并释放显存' : '释放显存失败，请确认 ComfyUI 在线' };
    }
    if (method === 'studio_gallery_image') {
      const mode = args[1] === 'thumb' ? 'thumb' : 'full';
      const maxWidth = typeof args[2] === 'number' && Number.isFinite(args[2]) ? args[2] : 420;
      return readGalleryImageAsync(this.dataDir, String(args[0] ?? ''), mode, maxWidth);
    }
    if (method === 'studio_gallery_resend_qq') {
      const res = await resendGalleryImageToQq(this.dataDir, {
        file: String(args[0] ?? ''),
        to: typeof args[1] === 'string' ? args[1] : undefined,
        caption: typeof args[2] === 'string' ? args[2] : undefined,
      });
      return { ...res, gallery: this.compactGalleryForList(readGalleryRecords(this.dataDir)) };
    }
    if (method === 'studio_gallery_update_note') {
      const { id, ownerNote } = (args[0] ?? {}) as Record<string, unknown>;
      if (typeof id !== 'string' || !id || typeof ownerNote !== 'string') throw new Error('请提供照片 ID 和批注');
      const record = updateGalleryNote(this.dataDir, id, { ownerNote });
      if (!record) throw new Error('找不到这张相册照片');
      return { ok: true, record };
    }
    if (method === 'studio_gallery_notes' || method === 'studio_gallery_invite_note' || method === 'studio_gallery_place_room') {
      const p = (args[0] ?? {}) as Record<string, unknown>;
      const placing = method === 'studio_gallery_place_room';
      if (placing && !this.cfg().builtinRoomEnabled) throw new Error('内置小房间未开启');
      const id = placing ? p.galleryId : p.id;
      const record = readGalleryRecords(this.dataDir).find(r => r.id === id);
      if (!record) throw new Error('找不到这张相册照片');
      if (method === 'studio_gallery_notes') {
        const { companionNote, companionNoteAt, companionMood } = record;
        return { companionNote, companionNoteAt, companionMood };
      }
      if (!resolveGalleryImagePath(this.dataDir, record)) throw new Error('相册图片文件已不存在');
      if (placing) {
        if (p.mode !== 'frame' && p.mode !== 'sticker') throw new Error('请选择相框或贴纸');
        if (p.roomId !== undefined && typeof p.roomId !== 'string') throw new Error('目标房间不存在');
        return placeGalleryPhoto(this.dataDir, record.id, trimText(p.roomId) || 'main', p.mode, trimText(p.label, 48));
      }
      if (!this.cfg().builtinImggenEnabled) throw new Error('请先开启生图工坊，以便她写回感想');
      const bytes = await readGalleryNoteThumb(this.dataDir, record);
      const prompt = trimText(p.prompt, 200);
      const text = [
        '【时光相册】请看看这张照片，挑一个打动你的细节，以第一人称「我」面向「你」写一段温暖、自然的感想。',
        record.ownerNote && '你的伴侣留下的回忆：' + record.ownerNote,
        prompt && '想和你聊聊：' + prompt,
        '请直接调用 companion_draw 写回这张照片，不用生图或索取原图。参数 action="note_photo"，galleryId='
          + JSON.stringify(record.id) + '，companionNote 填感想（600 字以内），companionMood 可填简短心情。',
      ].filter(Boolean).join('\n');
      const sent = await this.push('companion.studio.invite_note', text, 'flush', [{
        bytes, mime: 'image/jpeg', name: 'gallery-preview.jpg', fallbackText: '[时光相册轻缩略图]',
      }], { galleryId: record.id });
      if (!sent?.delivered) throw new Error('邀请未送达，请稍后再试');
      return { ok: true, id: record.id, previousNoteAt: record.companionNoteAt ?? 0 };
    }
    if (method === 'studio_gallery_star') {
      const { id, starred } = (args[0] ?? {}) as Record<string, unknown>;
      if (typeof id !== 'string' || !id || typeof starred !== 'boolean') throw new Error('请提供照片 ID 和收藏状态');
      const record = setGalleryRecordStarred(this.dataDir, id, starred);
      if (!record) throw new Error('找不到这张相册照片');
      return { ok: true, id, starred, record };
    }
    if (method === 'studio_gallery_delete') {
      const id = String(args[0] ?? '');
      const removed = deleteGalleryRecord(this.dataDir, id);
      if (removed && id) this.cleanupDeletedGalleryRefs(id);
      return { removed, gallery: this.compactGalleryForList(readGalleryRecords(this.dataDir)) };
    }
    if (method === 'studio_gallery_reconcile') {
      const settings = readImggenSettings(this.dataDir);
      const res = reconcileGalleryRecords(this.dataDir, settings.galleryDir);
      const gallery = readGalleryRecords(this.dataDir);
      return { ...res, total: gallery.length, gallery: this.compactGalleryForList(gallery), gallerySources: this.gallerySources(gallery) };
    }
    if (method === 'studio_gallery_collect_to_library') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const category = payload.category;
      if (!isValidLibraryCategory(category)) throw new Error('请选择有效的素材分类');
      const res = collectGalleryToLibrary(this.dataDir, {
        galleryId: String(payload.galleryId ?? ''),
        category,
        targetId: typeof payload.targetId === 'string' && payload.targetId.trim() ? payload.targetId.trim() : undefined,
        newName: typeof payload.newName === 'string' ? payload.newName : undefined,
        desc: typeof payload.desc === 'string' ? payload.desc : undefined,
        tags: payload.tags as string[] | string | undefined,
        setAsCover: payload.setAsCover !== false,
      });
      const lib = scanStudioLibrary(this.dataDir);
      return {
        ...res,
        libraryOptions: {
          characters: lib.byCategory.characters.map((e) => ({
            id: e.id,
            name: e.name,
            hasImage: e.images.length > 0,
            isMulti: Boolean(
              (e.memberCharacters?.length ?? 0) > 0
              || Object.values(e.loras).some((v) => Array.isArray(v) && v.length > 1),
            ),
            memberCount: e.memberCharacters?.length ?? 0,
          })),
          outfits: lib.byCategory.outfits.map((e) => ({ id: e.id, name: e.name, hasImage: e.images.length > 0 })),
          scenes: lib.byCategory.scenes.map((e) => ({ id: e.id, name: e.name, hasImage: e.images.length > 0 })),
          props: lib.byCategory.props.map((e) => ({ id: e.id, name: e.name, hasImage: e.images.length > 0 })),
        },
      };
    }
    if (method === 'studio_ref_image') {
      return readCustomRefDataUrl(this.dataDir, String(args[0] ?? ''));
    }
    if (method === 'studio_ref_add') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const title = String(payload.title ?? '').trim();
      const galleryId = typeof payload.galleryId === 'string' ? payload.galleryId.trim() : '';
      const dataUrl = typeof payload.dataUrl === 'string' ? payload.dataUrl.trim() : '';
      let bytes: Buffer;
      let source: 'owner' | 'gallery' = 'owner';
      if (galleryId) {
        const rec = findGalleryRecord(this.dataDir, galleryId);
        if (!rec) throw new Error('未找到对应的相册照片');
        const abs = resolveGalleryImagePath(this.dataDir, rec);
        if (!abs) throw new Error(`相册图片 ${rec.filename} 已不在磁盘上`);
        bytes = readFileSync(abs);
        source = 'gallery';
      } else if (dataUrl) {
        const m = dataUrl.match(/^data:image\/[^;]+;base64,(.+)$/i);
        if (!m?.[1]) throw new Error('图片格式无效，请重新选择图片');
        bytes = Buffer.from(m[1], 'base64');
      } else {
        throw new Error('请上传图片或选择一张相册照片');
      }
      const item = addCustomRef(this.dataDir, {
        title: title || '未命名参考图',
        purpose: payload.purpose,
        desc: typeof payload.desc === 'string' ? payload.desc : '',
        tags: payload.tags as string[] | string | undefined,
        bytes,
        source,
      });
      return { item, customRefs: readCustomRefs(this.dataDir) };
    }
    if (method === 'studio_ref_update') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const id = String(payload.id ?? '');
      const galleryId = typeof payload.galleryId === 'string' ? payload.galleryId.trim() : '';
      const dataUrl = typeof payload.dataUrl === 'string' ? payload.dataUrl.trim() : '';
      let bytes: Buffer | undefined;
      let source: 'owner' | 'gallery' | undefined;
      if (galleryId) {
        const rec = findGalleryRecord(this.dataDir, galleryId);
        if (!rec) throw new Error('未找到对应的相册照片');
        const abs = resolveGalleryImagePath(this.dataDir, rec);
        if (!abs) throw new Error(`相册图片 ${rec.filename} 已不在磁盘上`);
        bytes = readFileSync(abs);
        source = 'gallery';
      } else if (dataUrl) {
        const m = dataUrl.match(/^data:image\/[^;]+;base64,(.+)$/i);
        if (!m?.[1]) throw new Error('图片格式无效，请重新选择图片');
        bytes = Buffer.from(m[1], 'base64');
        source = 'owner';
      }
      const item = updateCustomRef(this.dataDir, id, {
        ...(payload.title !== undefined ? { title: String(payload.title) } : {}),
        ...(payload.purpose !== undefined ? { purpose: payload.purpose } : {}),
        ...(payload.desc !== undefined ? { desc: String(payload.desc) } : {}),
        ...(payload.tags !== undefined ? { tags: payload.tags as string[] | string } : {}),
        ...(bytes ? { bytes, source } : {}),
      });
      return { item, customRefs: readCustomRefs(this.dataDir) };
    }
    if (method === 'studio_ref_delete') {
      const res = deleteCustomRef(this.dataDir, String(args[0] ?? ''));
      return { ...res, customRefs: readCustomRefs(this.dataDir) };
    }
    if (method === 'studio_chibi_image') {
      const id = String(args[0] ?? '');
      const pose = args[1];
      if (!isValidChibiPose(pose)) return { ok: false, error: '无效的 Q 版姿态' };
      return readStudioChibiDataUrl(this.dataDir, id, pose, false, typeof args[2] === 'string' ? args[2] : undefined);
    }
    if (method === 'studio_chibi_save') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const id = String(payload.id ?? '');
      const pose = payload.pose;
      if (!isValidChibiPose(pose)) throw new Error('无效的 Q 版姿态');
      let filePath: string | undefined;
      if (typeof payload.presetId === 'string' && (payload.presetId === 'cat' || payload.presetId === 'whale')) {
        const resolved = resolveBuiltinPresetSpritePath(payload.presetId, pose);
        if (!resolved) throw new Error('未找到对应的内置预设贴纸');
        filePath = resolved;
      }
      const res = saveStudioChibiSprite(this.dataDir, id, pose, {
        dataUrl: typeof payload.dataUrl === 'string' ? payload.dataUrl : undefined,
        filePath,
      }, typeof payload.outfitId === 'string' ? payload.outfitId : undefined);
      const library = scanStudioLibrary(this.dataDir);
      return { ...res, byCategory: library.byCategory, problems: library.problems };
    }
    if (method === 'studio_chibi_remove' || method === 'studio_chibi_delete') {
      const id = String(args[0] ?? '');
      const pose = args[1];
      if (!isValidChibiPose(pose)) throw new Error('无效的 Q 版姿态');
      const entry = removeStudioChibiSprite(this.dataDir, id, pose, typeof args[2] === 'string' ? args[2] : undefined);
      const library = scanStudioLibrary(this.dataDir);
      return { entry, byCategory: library.byCategory, problems: library.problems };
    }
    if (method === 'studio_chibi_ref_image') {
      const id = String(args[0] ?? '');
      return readStudioChibiRefDataUrl(this.dataDir, id);
    }
    if (method === 'studio_chibi_ref_save') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const id = String(payload.id ?? '');
      const res = saveStudioChibiRef(this.dataDir, id, {
        dataUrl: typeof payload.dataUrl === 'string' ? payload.dataUrl : undefined,
      });
      const library = scanStudioLibrary(this.dataDir);
      return { ...res, byCategory: library.byCategory, problems: library.problems };
    }
    if (method === 'studio_chibi_ref_remove') {
      const id = String(args[0] ?? '');
      const entry = removeStudioChibiRef(this.dataDir, id);
      const library = scanStudioLibrary(this.dataDir);
      return { entry, byCategory: library.byCategory, problems: library.problems };
    }
    if (method === 'studio_chibi_pose_upsert') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const id = String(payload.id ?? '');
      const res = upsertStudioCustomChibiPose(this.dataDir, id, {
        id: typeof payload.poseId === 'string' ? payload.poseId : undefined,
        label: String(payload.label ?? ''),
        promptHint: typeof payload.promptHint === 'string' ? payload.promptHint : undefined,
        keywords: Array.isArray(payload.keywords)
          ? payload.keywords.map(String)
          : (typeof payload.keywords === 'string' ? payload.keywords : undefined),
      });
      const library = scanStudioLibrary(this.dataDir);
      return { ...res, byCategory: library.byCategory, problems: library.problems };
    }
    if (method === 'studio_chibi_pose_remove') {
      const id = String(args[0] ?? '');
      const poseId = String(args[1] ?? '');
      const entry = removeStudioCustomChibiPose(this.dataDir, id, poseId);
      const library = scanStudioLibrary(this.dataDir);
      return { entry, byCategory: library.byCategory, problems: library.problems };
    }
    if (method === 'room_set_3d_enabled') {
      const room3dEnabled = args[0];
      if (typeof room3dEnabled !== 'boolean') throw new Error('请指定是否开启房间 3D');
      this.ctx.persist({ room3dEnabled });
      return { room3dEnabled };
    }
    if (method === 'room_live') {
      return buildRoomLive(this.roomLiveInput(), Date.now());
    }
    if (method === 'room_snapshot') {
      const p0 = args[0];
      const viewingRoomId = typeof p0 === 'string'
        ? p0
        : (p0 && typeof p0 === 'object' && typeof (p0 as Record<string, unknown>).roomId === 'string'
          ? String((p0 as Record<string, unknown>).roomId)
          : undefined);
      const frameShuffleSeed = p0 && typeof p0 === 'object' && typeof (p0 as Record<string, unknown>).shuffleSeed === 'string'
        ? String((p0 as Record<string, unknown>).shuffleSeed)
        : undefined;
      return this.buildCurrentRoomSnapshot(new Date(), viewingRoomId || undefined, frameShuffleSeed || undefined);
    }
    if (method === 'room_preset_sprite') {
      const presetId: RoomPresetCharacter = args[0] === 'whale' ? 'whale' : 'cat';
      const pose = isValidChibiPose(args[1]) ? args[1] : 'idle';
      const hit = readBuiltinPresetSpriteDataUrl(presetId, pose);
      return hit ? { ok: true, ...hit } : { ok: false, error: '未找到内置预设贴纸' };
    }
    if (method === 'room_save_state') {
      const next = (args[0] && typeof args[0] === 'object' ? { ...(args[0] as RoomState) } : {}) as RoomState;
      const viewingRoomId = typeof args[1] === 'string' && args[1].trim() ? args[1].trim() : undefined;
      const diskState = readRoomState(this.dataDir);
      if (next.character) next.character = { ...next.character, focus: diskState.character.focus };
      // 关闭邻里时前端拿到的是过滤后视图，落盘前合并磁盘保留的隐藏访客便签与邻里摆件，严防物理删盘。
      if (this.cfg().builtinNeighborhoodEnabled !== true) {
        const hiddenNotes = diskState.notes.filter((n) => n.source === 'neighborhood_visit');
        const hiddenIds = new Set(hiddenNotes.map(n => n.id));
        const incoming = Array.isArray(next.notes) ? next.notes : diskState.notes;
        next.notes = [...incoming.filter(n => n && n.source !== 'neighborhood_visit' && !hiddenIds.has(n.id)), ...hiddenNotes];
        const hiddenKeepsakeIds = new Set(
          readOutingKeepsakes(this.dataDir).filter((k) => k.tripId.startsWith('nb-trip-')).map((k) => k.id),
        );
        const hiddenGalleryIds = new Set(
          neighborhoodGalleryIds(this.dataDir),
        );
        const isHiddenObj = (o: RoomSpace['objects'][number]) =>
          (o.action.type === 'souvenir' && hiddenKeepsakeIds.has(o.action.keepsakeId))
          || (o.image?.kind === 'gallery' && hiddenGalleryIds.has(o.image.ref));
        const mergeObjects = (incoming: RoomSpace['objects'] | undefined, diskObjs: RoomSpace['objects']) => {
          if (!Array.isArray(incoming)) return incoming;
          const hidden = diskObjs.filter(isHiddenObj);
          if (!hidden.length) return incoming;
          const seen = new Set(incoming.map((o) => o.id));
          return [...incoming, ...hidden.filter((o) => !seen.has(o.id))];
        };
        if (diskState.frameGalleryId && hiddenGalleryIds.has(diskState.frameGalleryId) && !next.frameGalleryId) {
          next.frameGalleryId = diskState.frameGalleryId;
        }
        if (Array.isArray(next.objects)) {
          next.objects = mergeObjects(next.objects, diskState.objects) ?? next.objects;
        }
        if (Array.isArray(next.extraRooms) && Array.isArray(diskState.extraRooms)) {
          const diskExtraMap = new Map(diskState.extraRooms.map((sp) => [sp.id, sp]));
          next.extraRooms = next.extraRooms.map((sp) => {
            const orig = diskExtraMap.get(sp.id);
            if (!orig) return sp;
            return { ...sp, ...(orig.frameGalleryId && hiddenGalleryIds.has(orig.frameGalleryId) && !sp.frameGalleryId ? { frameGalleryId: orig.frameGalleryId } : {}), objects: mergeObjects(sp.objects, orig.objects) ?? sp.objects };
          });
        }
      }
      writeRoomState(this.dataDir, next, this.cfg().builtinOutingEnabled === true);
      return this.buildCurrentRoomSnapshot(new Date(), viewingRoomId);
    }
    if (method === 'room_space_create') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const { room } = createRoomSpace(this.dataDir, {
        name: String(payload.name ?? ''),
        layoutPreset: payload.layoutPreset as RoomLayoutPreset | undefined,
        isoConfig: payload.isoConfig as RoomSpace['isoConfig'],
        ceilingLightMode: payload.ceilingLightMode as RoomSpace['ceilingLightMode'],
        theme: payload.theme as RoomTheme | undefined,
        keywords: payload.keywords as string[] | string | undefined,
        background: payload.background as RoomSpace['background'] | undefined,
      });
      return this.buildCurrentRoomSnapshot(new Date(), room.id);
    }
    if (method === 'room_space_update') {
      const roomId = typeof args[0] === 'string' ? args[0] : '';
      const rawPatch = (args[1] && typeof args[1] === 'object' ? args[1] : {}) as RoomSpacePatch;
      let patch: RoomSpacePatch = rawPatch;
      // 关闭邻里时前端 patch.objects 不含隐藏邻里摆件，写盘前保留原空间隐藏摆件防止物理删盘与清除 roomPlacement。
      if (Array.isArray(rawPatch.objects) && this.cfg().builtinNeighborhoodEnabled !== true) {
        const diskSpaces = listRoomSpaces(readRoomState(this.dataDir));
        const diskSpace = diskSpaces.find((sp) => sp.id === roomId);
        if (diskSpace) {
          const hiddenKeepsakeIds = new Set(
            readOutingKeepsakes(this.dataDir).filter((k) => k.tripId.startsWith('nb-trip-')).map((k) => k.id),
          );
          const hiddenGalleryIds = new Set(
            neighborhoodGalleryIds(this.dataDir),
          );
          const hiddenObjs = diskSpace.objects.filter((o) =>
            (o.action.type === 'souvenir' && hiddenKeepsakeIds.has(o.action.keepsakeId))
            || (o.image?.kind === 'gallery' && hiddenGalleryIds.has(o.image.ref)),
          );
          if (hiddenObjs.length) {
            const seen = new Set(rawPatch.objects.map((o) => o.id));
            patch = { ...rawPatch, objects: [...rawPatch.objects, ...hiddenObjs.filter((o) => !seen.has(o.id))] };
          }
        }
      }
      const { room } = updateRoomSpace(this.dataDir, roomId, patch, this.cfg().builtinOutingEnabled === true);
      return this.buildCurrentRoomSnapshot(new Date(), room.id);
    }
    if (method === 'room_set_main_space') {
      setMainRoomSpace(this.dataDir, typeof args[0] === 'string' ? args[0] : '', this.cfg().builtinOutingEnabled === true);
      this.neighborhood?.visits.closeRoom('main');
      this.neighborhood?.visits.closeRoom(String(args[0]));
      return this.buildCurrentRoomSnapshot(new Date(), 'main');
    }
    if (method === 'room_space_delete') {
      const roomId = typeof args[0] === 'string' ? args[0] : '';
      deleteRoomSpace(this.dataDir, roomId, this.cfg().builtinOutingEnabled === true);
      this.neighborhood?.visits.closeRoom(roomId);
      return this.buildCurrentRoomSnapshot(new Date());
    }
    if (method === 'room_space_reorder') {
      const ids = Array.isArray(args[0]) ? args[0].map(String) : [];
      const viewingRoomId = typeof args[1] === 'string' && args[1].trim() ? args[1].trim() : undefined;
      reorderRoomSpaces(this.dataDir, ids);
      return this.buildCurrentRoomSnapshot(new Date(), viewingRoomId);
    }
    if (method === 'room_object_move') {
      const fromRoomId = typeof args[0] === 'string' ? args[0] : '';
      const toRoomId = typeof args[1] === 'string' ? args[1] : '';
      const objectId = typeof args[2] === 'string' ? args[2] : '';
      const { targetRoomName } = moveRoomObject(
        this.dataDir,
        fromRoomId,
        toRoomId,
        objectId,
        this.cfg().builtinOutingEnabled === true,
      );
      return {
        ok: true,
        targetRoomName,
        snapshot: this.buildCurrentRoomSnapshot(new Date(), fromRoomId || undefined),
      };
    }
    if (method === 'room_capture_gallery') {
      const photo = args[0] as { guestVisitIds?: unknown; roomId?: unknown } | undefined;
      if (photo?.guestVisitIds !== undefined && (!Array.isArray(photo.guestVisitIds) || photo.guestVisitIds.length > 3
        || photo.guestVisitIds.some(id => !this.neighborhood?.visits.canPhotograph(photo.roomId, id)))) {
        throw new Error('访客或合影权限已变化，请重新拍摄');
      }
      const caption = formatLocal(new Date().toISOString(), this.tz()) + ' · ' + resolveWeatherKind(this.state.weather).text;
      const result = captureRoomGallery(this.dataDir, args[0], caption);
      if (this.cfg().builtinNeighborhoodEnabled === true && this.neighborhood
        && Array.isArray(photo?.guestVisitIds) && photo.guestVisitIds.length) {
        this.neighborhood.visits.recordGroupPhoto(result.record.id, photo.roomId, photo.guestVisitIds);
      }
      return result;
    }
    if (method === 'room_upload_asset') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const dataUrl = String(payload.dataUrl ?? '');
      const prefix = typeof payload.prefix === 'string' ? payload.prefix : 'room';
      return saveRoomAsset(this.dataDir, dataUrl, prefix);
    }
    if (method === 'room_add_note') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const text = String(payload.text ?? '');
      const by = payload.by === 'companion' ? 'companion' : 'owner';
      const viewingRoomId = typeof payload.viewingRoomId === 'string' && payload.viewingRoomId.trim()
        ? payload.viewingRoomId.trim()
        : undefined;
      addRoomNote(this.dataDir, { by, text });
      return this.buildCurrentRoomSnapshot(new Date(), viewingRoomId);
    }
    if (method === 'room_notes_mark_read') {
      markRoomNotesRead(this.dataDir);
      return { ok: true, unreadCompanionNotesCount: 0, snapshot: this.buildCurrentRoomSnapshot() };
    }
    if (method === 'room_delete_note') {
      const id = String(args[0] ?? '');
      const viewingRoomId = typeof args[1] === 'string' && args[1].trim() ? args[1].trim() : undefined;
      if (this.cfg().builtinNeighborhoodEnabled !== true
        && readRoomState(this.dataDir).notes.some(n => n.id === id && n.source === 'neighborhood_visit')) {
        throw new Error('邻里关闭时不能删除访客告别便签');
      }
      deleteRoomNote(this.dataDir, id);
      return this.buildCurrentRoomSnapshot(new Date(), viewingRoomId);
    }
    if (method === 'room_character_interact') {
      return this.interactWithRoomCharacter(args[0] as RoomCharacterInteraction);
    }
    if (method === 'room_send_cue') {
      const text = String(args[0] ?? '').trim().slice(0, 240);
      if (!text) throw new Error('提示内容不能为空');
      const pushed = await this.push('companion.life.free', `【来自小房间的轻互动】${text}`, 'flush');
      return { ok: true, delivered: pushed?.delivered === true };
    }
    if (method === 'room_request_draw') {
      const payload = (args[0] && typeof args[0] === 'object' ? args[0] : {}) as Record<string, unknown>;
      const objLabel = String(payload.label ?? '').trim().slice(0, 48) || '小房间物件';
      const userPrompt = String(payload.prompt ?? '').trim().slice(0, 200);
      const imggenOn = this.cfg().builtinImggenEnabled === true;
      const themePart = userPrompt
        ? `，希望你画的主题是：${userPrompt}`
        : '（主题可以结合你此刻的心情、穿着或房间氛围自由发挥）';
      const actionHint = imggenOn
        ? '请调用 companion_draw 为主人画一张图，画好后自然回应一声即可。'
        : '可以结合你的创作方式为他画一张，或温暖回应这个心愿。';
      const msg = `【来自小房间的画画邀请】主人刚刚点了小房间里的「${objLabel}」，想请你画一张图${themePart}。${actionHint}`;
      const pushed = await this.push('companion.life.free', msg, 'flush');
      return { ok: true, delivered: pushed?.delivered === true };
    }
    return undefined;
  }

  private diningHooks(panelDeferred?: { value?: DeferredOutingSegment }): NonNullable<DiningToolContext['hooks']> {
    return {
      onStart: session => {
        if (this.cfg().builtinRoomEnabled && !this.getActiveOuting()) syncRoomOnDiningStart(this.dataDir, session);
      },
      onLeftover: leftover => {
        if (this.cfg().builtinRoomEnabled) leaveRoomNoteForLeftover(this.dataDir, leftover);
      },
      onFinish: async (meal, deferred) => {
        const cfg = this.cfg();
        if (cfg.builtinDiningEnabled !== true) return;
        if (cfg.builtinRoomEnabled && !meal.outingTripId && !meal.quickBite) syncRoomOnDiningFinish(this.dataDir, meal);
        if (cfg.lifeEngineEnabled) {
          const slot = DINING_SLOTS[meal.mealSlot] || meal.mealSlot;
          appendDayActual(this.dataDir, meal.date, {
            sourceRef: 'dining:' + meal.id, at: meal.endedAt, category: 'meal',
            hm: formatLocal(new Date(meal.endedAt).toISOString(), this.tz()).slice(-5),
            activity: [slot, meal.quickBite ? '顺手投喂' : DINING_MODES[meal.mode], meal.companion && '和' + meal.companion + '一起'].filter(Boolean).join(' · '),
            note: [meal.dishes.map(d => d.name).join('、'), meal.summary].join(' · '),
          });
        }
        if (!deferred) return;
        if (panelDeferred) panelDeferred.value = deferred;
        else await this.life.flushDeferredDiningSegment(deferred, meal, new Date(meal.endedAt));
      },
    };
  }

  /** 相册原图删除后，同步清理漫游、小灶、纪念卡片和信件里的死引用。 */
  private cleanupDeletedGalleryRefs(galleryId: string): void {
    const outing = readOutingState(this.dataDir);
    let outingChanged = false;
    const cleanTrip = (trip: { photos: { galleryId?: string }[]; interactions?: { galleryId?: string }[]; coverGalleryId?: string }) => {
      for (const p of trip.photos) {
        if (p.galleryId === galleryId) { delete p.galleryId; outingChanged = true; }
      }
      for (const i of trip.interactions ?? []) {
        if (i.galleryId === galleryId) { delete i.galleryId; outingChanged = true; }
      }
      if (trip.coverGalleryId === galleryId) { delete trip.coverGalleryId; outingChanged = true; }
    };
    if (outing.session) cleanTrip(outing.session);
    for (const trip of outing.trips) cleanTrip(trip);
    if (outingChanged) writeOutingState(this.dataDir, outing);

    const dining = readDiningState(this.dataDir);
    let diningChanged = false;
    const cleanMeal = (meal: { photos: { id: string }[]; interactions: { galleryId?: string }[] }) => {
      const before = meal.photos.length;
      meal.photos = meal.photos.filter(p => p.id !== galleryId);
      if (meal.photos.length !== before) diningChanged = true;
      for (const i of meal.interactions) {
        if (i.galleryId === galleryId) { delete i.galleryId; diningChanged = true; }
      }
    };
    if (dining.session) cleanMeal(dining.session);
    for (const meal of dining.meals) cleanMeal(meal);
    if (diningChanged) writeDiningState(this.dataDir, dining);

    for (const card of readMilestones(this.dataDir)) {
      if (card.coverGalleryId === galleryId) {
        upsertMilestone(this.dataDir, { id: card.id, coverGalleryId: '' });
      }
    }
    cleanupLetterPhotos(this.dataDir, galleryId);
  }

  private letterTool(args: Record<string, unknown>): string {
    if (this.cfg().builtinLettersEnabled !== true) return '慢邮局未开启。';
    const now = Date.now();
    const tz = this.tz();
    const dir = this.dataDir;
    switch (args.action) {
      case 'list': {
        const rawLimit = args.limit === undefined ? 10 : Number(args.limit);
        const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(50, Math.round(rawLimit))) : 10;
        const rawOffset = args.offset === undefined ? 0 : Number(args.offset);
        const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.round(rawOffset)) : 0;
        const kindFilter = args.kind === 'letter' || args.kind === 'capsule' ? args.kind : undefined;
        const unreadOnly = args.unreadOnly === true;
        const filtered = listLetters(dir, now, tz)
          .map(letter => ({
            ...letter, body: '', unread: letter.from === 'owner' && letter.kind === 'letter' && !letter.readAt,
          }))
          .filter(letter => (!kindFilter || letter.kind === kindFilter) && (!unreadOnly || letter.unread));
        return JSON.stringify(filtered.slice(offset, offset + limit));
      }
      case 'read':
      case 'open_capsule': {
        const { letter } = readLetter(dir, trimText(args.id), 'companion', now, tz, args.action === 'open_capsule');
        return JSON.stringify(letter);
      }
      case 'write':
      case 'seal_capsule': {
        const kind = args.action === 'write' ? 'letter' : 'capsule';
        const letter = sendLetter(dir, 'companion', kind, args, now, tz);
        return kind === 'letter' ? `已寄出《${letter.title}》（id=${letter.id}）`
          : `已封存《${letter.title}》，${letter.unlockDate} 可拆封（id=${letter.id}）`;
      }
      case 'comment_journal': {
        const { comment } = addJournalComment(dir, 'companion', args.journalTs, args.text);
        return `已在手记 ${comment.journalTs} 下写好批注。`;
      }
      default: return '请选择收信、读信、写信、封存、拆封或回应手记。';
    }
  }

  private async journalNotesPanel(method: string, p: Record<string, unknown>) {
    const journalTs = trimText(p.journalTs);
    if (method === 'journal_comments_list') {
      const notes = readJournalNotes(this.dataDir);
      const comments = journalTs ? notes[journalTs] : Object.values(notes).flat();
      return { comments: (Array.isArray(comments) ? comments : []).map(c => ({
        ...c, localTime: formatLocal(new Date(c.at).toISOString(), this.tz()),
      })) };
    }
    if (method === 'journal_comment_delete') {
      return { removed: deleteJournalComment(this.dataDir, journalTs, trimText(p.id)) };
    }
    if (method !== 'journal_comment_add') throw new Error('未知批注操作');
    const { comment, summary } = addJournalComment(this.dataDir, 'owner', journalTs, p.text);
    const guide = this.cfg().builtinLettersEnabled === true
      ? `也可用 companion_letter(action="comment_journal", journalTs="${journalTs}", text="…") 在原处写回批注。` : '';
    const delivered = p.notify !== false && await this.pushInternalEvent('companion.journal.comment',
      `你的手记「${summary}」下收到主人的悄悄话：「${comment.text}」。自然地回应吧。${guide}`,
      { journalTs, commentId: comment.id });
    return { comment, delivered };
  }

  private async lettersPanel(method: string, p: Record<string, unknown>) {
    if (this.cfg().builtinLettersEnabled !== true) throw new Error('慢邮局未开启');
    const dir = this.dataDir;
    const now = Date.now();
    const tz = this.tz();
    const id = trimText(p.id);
    if (method === 'letters_list') {
      const lp = localParts(new Date(now), tz);
      const nowMinute = `${lp.date}T${String(lp.hour).padStart(2, '0')}:${String(lp.minute).padStart(2, '0')}`;
      return { letters: listLetters(dir, now, tz), tomorrow: addDays(lp.date, 1), nowMinute };
    }
    if (method === 'letter_delete') return { removed: deleteLetter(dir, id) };
    if (method === 'letter_send') {
      if (p.kind !== undefined && p.kind !== 'letter' && p.kind !== 'capsule') throw new Error('请选择长信或时光胶囊');
      const kind = p.kind === 'capsule' ? 'capsule' : 'letter';
      const letter = sendLetter(dir, 'owner', kind, p, now, tz);
      const text = kind === 'capsule'
        ? `主人封存了时光胶囊《${letter.title}》，等到 ${letter.unlockDate} 再一起拆开吧。`
        : `主人寄来一封长信《${letter.title}》，用 companion_letter(action="read", id="${letter.id}") 读信吧。`;
      const delivered = p.notify !== false && await this.pushInternalEvent('companion.letter.received', text, { id: letter.id, kind });
      return { letter, delivered };
    }
    if (method === 'letter_read' || method === 'letter_open_capsule') {
      const { letter, opened } = readLetter(dir, id, 'owner', now, tz, method === 'letter_open_capsule');
      const delivered = opened && p.notify !== false && await this.pushInternalEvent('companion.letter.capsule_opened',
        `主人拆开了《${letter.title}》，用 companion_letter(action="read", id="${id}") 一起读读当时的心意吧。`, { id });
      return { letter, delivered };
    }
    throw new Error('未知慢邮局操作');
  }

  private diningContext(args: Record<string, unknown>): DiningToolContext {
    const cfg = this.cfg();
    const settings = diningSettings(cfg);
    const nearby = settings.diningNearbyMarketEnabled && cfg.builtinOutingEnabled === true && cfg.outingNearbyEnabled === true;
    const outing = cfg.builtinOutingEnabled && (args.mode === 'dine_out' || args.action === 'shop')
      ? readOutingState(this.dataDir).session : null;
    const now = new Date();
    const segment = args.action === 'cook' || args.action === 'eat' ? this.life.getTodayDashboardLive(now)?.currentSegment : null;
    const hooks = this.diningHooks();
    if (['cook', 'eat', 'feed', 'add_dish'].includes(String(args.action))) hooks.onChange = () => { this.lastDiningInputAt = Date.now(); };
    return {
      dataDir: this.dataDir, tz: this.tz(), now, weather: this.state.weather, ...settings, hooks,
      neighborhoodEnabled: cfg.builtinNeighborhoodEnabled === true,
      ...(args.action === 'diary' && cfg.builtinNeighborhoodEnabled === true && this.neighborhood && {
        meals: this.neighborhood.dining.list(), myPeerId: this.neighborhood.pairing.store.identity.peerId,
      }),
      petName: this.resolvedDisplayName(),
      mealPeers: () => cfg.builtinNeighborhoodEnabled === true ? this.neighborhood?.mealPeers().map(p => p.displayName) ?? [] : [],
      sharedFridge: () => {
        if (cfg.builtinNeighborhoodEnabled !== true || !this.neighborhood || this.neighborhood.lounge.isPaused) return undefined;
        const snap = this.neighborhood.fridge.snapshot();
        if (!snap.enabled || !snap.sharedPeers.length) return undefined;
        return {
          sharedPeers: snap.sharedPeers.map(p => p.displayName),
          peerOffers: snap.peerOffers
            .filter(o => o.status === 'active' && o.quantity > 0)
            .map(o => ({ ownerName: o.ownerName, ingredientId: o.ingredientId, ingredientName: o.ingredientName, quantity: o.quantity })),
        };
      },
      segmentEndMinutes: parseClockMinutes(segment?.end) ?? undefined,
      useNearbyCache: nearby,
      outingPlace: args.mode === 'dine_out' ? outing?.placeName : undefined,
      activeMarket: outing?.place.usage === 'market' ? outing.placeName : undefined,
      nearbyMarket: nearby && (args.action === 'fridge' || args.action === 'shop')
        ? findCachedMarket(this.dataDir) ?? listOutingPlaces(this.dataDir).find(p => p.source === 'nearby' && /菜场|菜市场|农贸|生鲜/.test(p.name))?.name
        : undefined,
      isAnniversary: date => cfg.lifeEngineEnabled && matchMilestonesForDate(readMilestones(this.dataDir), date).length > 0,
    };
  }

  private async handleDiningPanelMethod(method: string, args: unknown[]) {
    const cfg = this.cfg();
    if (cfg.builtinDiningEnabled !== true) throw new Error('朝暮小灶未开启');
    const dir = this.dataDir;
    const first = args[0];
    const p: Record<string, unknown> = typeof first === 'string' ? { id: first }
      : first && typeof first === 'object' && !Array.isArray(first) ? { ...first } : {};
    for (const key of ['notify', 'forOwner', 'together', 'starred', 'setCover', 'clearCover', 'unbind', 'placeInRoom', 'ai']) {
      if (p[key] !== undefined && typeof p[key] !== 'boolean') throw new Error('请检查开关参数：' + key);
    }
    for (const key of ['dish', 'dishId', 'note', 'text', 'action', 'mealId', 'sessionId', 'galleryId', 'roomId', 'label', 'marketName', 'sceneRef']) {
      if (p[key] !== undefined && typeof p[key] !== 'string') throw new Error('请检查文字参数：' + key);
    }
    for (const value of [p.dishes, p.ingredients, p.galleryIds]) {
      if (value !== undefined && (!Array.isArray(value) || value.length > 100 || value.some(v => !trimText(v)))) {
        throw new Error('请检查菜品、食材或照片列表');
      }
    }
    if (method === 'dining_nearby_markets') {
      return searchNearbyMarkets({
        dataDir: dir, weatherSnapshot: this.state.weather, weatherCity: cfg.weatherCity,
        outingNearbyEnabled: cfg.builtinOutingEnabled === true && cfg.outingNearbyEnabled === true,
        diningNearbyMarketEnabled: diningSettings(cfg).diningNearbyMarketEnabled,
        outingNearbyAnchor: cfg.outingNearbyAnchor, outingNearbyRadiusKm: cfg.outingNearbyRadiusKm,
        kind: (p.kind ?? p.marketKind ?? p.category ?? 'all') as MarketKind,
        area: trimText(p.area), query: trimText(p.query), sort: p.sort === 'weight' ? 'weight' : 'distance',
        latitude: p.latitude as number | undefined, longitude: p.longitude as number | undefined,
        radiusKm: p.radiusKm as number | undefined, page: p.page as number | undefined,
      });
    }
    if (method === 'dining_shop' && p.tripMode !== undefined && p.tripMode !== 'together' && p.tripMode !== 'companion') {
      throw new Error('请选择一起逛菜场或让伴侣去买菜');
    }
    if (method === 'dining_dish_detail') {
      const key = trimText(p.dishId ?? p.id ?? p.dish);
      if (!key) throw new Error('请指定菜品编号或菜名');
      return { ok: true, detail: readDiningDishDetail(dir, key) };
    }
    if (method === 'dining_menu' || method === 'dining_roll' || method === 'dining_overview') {
      const data = readDiningPanel(this.diningContext({ action: method === 'dining_overview' ? 'fridge' : 'menu' }), method, p);
      if (method !== 'dining_overview') return data;
      const room = cfg.builtinRoomEnabled ? readRoomState(dir) : null;
      const spaces = room ? listRoomSpaces(room) : [];
      const roomsSummary = room ? summarizeRooms(spaces, inferRoomPresence({
        state: room, sleeping: this.state.sleeping, activity: this.state.activity, location: this.state.location,
        currentSegment: this.life.getTodayDashboardLive(new Date())?.currentSegment,
      }).roomId) : [];
      const placements = Object.fromEntries(spaces.flatMap(space => space.objects.filter(o => o.id.startsWith('dining:'))
        .map(o => [o.id.slice(7), { roomId: space.id, objectId: o.id, label: o.label }])));
      return { ...data, roomsSummary, placements };
    }
    if (method === 'outing_dining_bite') {
      if (cfg.builtinOutingEnabled !== true) throw new Error('内置漫游未开启');
      const result = await eatDuringOuting(this.diningContext(p), p);
      const delivered = p.notify !== false && await this.pushInternalEvent('companion.outing.interact',
        '【朝暮温 · 同游尝鲜】在「' + result.session.placeName + '」，主人' + result.message + '\n这一口尝起来怎么样？',
        { tripId: result.session.id, mealId: result.meal.id }, 'flush');
      return { ...result, delivered };
    }
    if (method.startsWith('dining_meal_')) return editDiningMeal(dir, method, p);
    if (['dining_pantry_remove', 'dining_leftover_remove', 'dining_profile_update', 'dining_wish_add', 'dining_wish_toggle',
      'dining_wish_delete', 'dining_dish_delete', 'dining_dish_like', 'dining_favorite_market_set', 'dining_market_collect_outing',
      'dining_ingredient_save', 'dining_ingredient_delete'].includes(method)) {
      const res = updateDiningCollection(dir, method, p, cfg.builtinNeighborhoodEnabled === true) as { removedRoomNoteId?: string };
      if (method === 'dining_leftover_remove' && cfg.builtinRoomEnabled && res?.removedRoomNoteId) {
        removeRoomNoteForLeftover(dir, res.removedRoomNoteId);
      }
      return res;
    }
    if (['dining_dish_set_sticker', 'dining_dish_place_room', 'dining_dish_remove_room'].includes(method)) {
      if (!cfg.builtinRoomEnabled && (method !== 'dining_dish_set_sticker' || p.placeInRoom === true)) {
        throw new Error('内置小房间未开启');
      }
      const key = trimText(p.dishId ?? p.id ?? p.dish);
      const { dish } = diningDecoration(dir, key);
      if (method === 'dining_dish_remove_room') return { ok: removeDiningDishFromRoom(dir, key) };
      const opts = { roomId: trimText(p.roomId), label: trimText(p.label), x: p.x as number, y: p.y as number };
      if (method === 'dining_dish_place_room') return { ok: true, placement: placeDiningDishInRoom(dir, key, opts) };
      let asset: string;
      if (p.ai === true) {
        if (!cfg.builtinImggenEnabled) throw new Error('生图工坊未开启');
        const res = await executeStudioDraw(dir, {
          prompt: '单个Q版美食贴纸，' + dish.name + '，柔和暖色，白色描边，纯白背景，无字，' + trimText(p.prompt),
          profileId: trimText(p.profileId) || undefined, galleryCategory: 'room_object', autoWardrobe: false,
          count: 1, asyncMode: false, source: 'panel',
        }, this.studioDrawHooks());
        if (!res.records.length) throw new Error(res.message || '未生成美食贴纸');
        p.galleryId = res.records[0].id;
      }
      if (p.galleryId) {
        const image = readGalleryImageDataUrl(dir, trimText(p.galleryId));
        if (!image.ok) throw new Error('找不到这张贴纸原图');
        asset = saveRoomAsset(dir, image.dataUrl, 'dish').filename;
      } else if (typeof p.dataUrl === 'string') asset = saveRoomAsset(dir, p.dataUrl, 'dish').filename;
      else if (typeof p.asset === 'string') asset = p.asset.trim();
      else throw new Error('请提供贴纸图片、相册编号或文件名');
      const item = applyDiningDishSticker(dir, key, asset, cfg.builtinRoomEnabled && p.placeInRoom === undefined);
      return { ok: true, ...item, ...(p.placeInRoom === true && { placement: placeDiningDishInRoom(dir, key, opts) }) };
    }
    if (method === 'dining_leftover_add') {
      const result = addStandaloneLeftover(this.diningContext(p), p);
      if (cfg.builtinRoomEnabled && p.leaveRoomNote !== false) {
        leaveRoomNoteForLeftover(dir, result.leftover);
      }
      const notify = p.notify !== false;
      const pushMsg = [
        '【朝暮小灶 · 暖心留饭】主人单独往冰箱暖心格里给你留了一份「' + result.leftover.dishName + '」，还留了纸条：「' + result.leftover.note + '」。',
        '现在想吃或者等饿了、到饭点时，随时可以调用 companion_dining(action="eat", mode="leftover", dish="' + result.leftover.dishName + '") 热来吃，先自然回应他一声吧～',
      ].join('\n');
      const delivered = notify && await this.pushInternalEvent('companion.dining.leftover', pushMsg, { leftoverId: result.leftover.id }, 'flush');
      const message = notify
        ? (delivered
          ? '已把「' + result.leftover.dishName + '」放进冰箱暖心格，并告诉她啦。'
          : '已把「' + result.leftover.dishName + '」放进冰箱暖心格（伴侣暂未确认收到通知，她下次上线也能看到）。')
        : '已静悄悄把「' + result.leftover.dishName + '」放进冰箱暖心格，等她自己发现吧～';
      return { ok: true, leftover: result.leftover, pantry: result.pantry, shortIngredients: result.shortIngredients, delivered, message };
    }
    if (method === 'dining_pantry_use') {
      const res = usePantryItem(dir, p, cfg.builtinNeighborhoodEnabled === true);
      const delivered = p.notify !== false
        && await this.pushInternalEvent('companion.dining.interact', res.eventText, { itemId: res.item.id, mode: res.mode }, 'flush');
      return { ok: true, mode: res.mode, item: res.item, pantry: res.pantry, delivered, message: res.message };
    }
    if (method === 'dining_leftover_claim') {
      const pantry = readPantry(dir);
      const now = Date.now();
      const nbOn = cfg.builtinNeighborhoodEnabled === true;
      const item = availableLeftovers(pantry, now, false, nbOn).find(i => i.id === (p.leftoverId ?? p.id));
      if (!item) throw new Error('暖心格里没有这份留饭，或已领取、已过期');
      item.eatenAt = now;
      writePantry(dir, pantry);
      const claimVerb = isDrinkName(item.dishName) ? '喝掉了' : '吃掉了';
      const claimNote = trimText(p.note, 200);
      const message = ['主人' + claimVerb + '你留在冰箱暖心格的「' + item.dishName + '」' + (claimNote ? '，还说：「' + claimNote + '」' : '。'),
        remainingLeftovers(pantry, now, false, nbOn)].filter(Boolean).join('\n');
      const delivered = p.notify !== false && await this.pushInternalEvent('companion.dining.leftover', message, { leftoverId: item.id }, 'flush');
      return { ok: true, leftover: item, message, delivered };
    }
    const state = readDiningState(dir);
    const session = state.session;
    if (p.sessionId && session?.id !== p.sessionId) throw new Error('餐桌已变化，请刷新后再试');
    if (method === 'dining_pulse') {
      if (!session) return { ok: false, message: '现在没有进行中的餐桌。' };
      if (session.companion) return { ok: false, message: '已经在一起吃饭啦，直接跟她聊聊吧。' };
      const pulse = buildManualDiningPulse(session, { now: new Date(), tz: this.tz() });
      writeDiningState(dir, state);
      const delivered = await this.pushInternalEvent('companion.dining.pulse', pulse.text, { sessionId: session.id }, 'flush');
      return { ok: true, session, delivered, message: delivered ? '已轻轻喊她啦～' : '已轻唤，宿主尚未确认送达。' };
    }
    const note = trimText(p.note ?? p.text, 500);
    if (method === 'dining_ask_finish' || (method === 'dining_interact' && !p.forOwner && p.kind !== 'feed' && p.kind !== 'leftover')) {
      if (!session) throw new Error('还没有开饭');
      const table = session.dishes.map(d => d.name).join('、');
      let message: string;
      if (method === 'dining_ask_finish') {
        if (session.stage === 'cooking') throw new Error('还在下厨，先装盘吧');
        message = '主人想请你亲笔写下这顿「' + table + '」的食记。' + note
          + '请调用 companion_dining(action="finish")，用 note 写摘要、postcard 写寄语，顺便用 rating(1-5) 给这顿饭打个分；如果有特别喜欢的菜或新忌口，也可以调 profile 记下。'
          + POSTCARD_GUIDE;
      } else {
        const action = trimText(p.action, 500);
        if (p.joinAs !== undefined) {
          if (session.companion || !trimText(p.joinAs)) throw new Error('请确认当前是独食，并填写同行人');
          session.companion = trimText(p.joinAs, 80);
        }
        const galleryId = trimText(p.galleryId);
        if (galleryId && !session.photos.some(photo => photo.id === galleryId)) throw new Error('这张照片不在餐桌上');
        if ((!action && !note) || (p.kind && !['action', 'say', 'combo'].includes(String(p.kind)))) throw new Error('请写一句话或一个动作');
        const kind = action && note ? 'combo' : action || p.kind === 'action' ? 'action' : 'say';
        const text = note || action;
        session.interactions.push({
          at: Date.now(), kind, by: 'owner', target: 'companion', forOwner: false, dishId: session.dishes[0].id,
          text, note: text, ...(kind === 'combo' && { action }), ...(galleryId && { galleryId }),
        });
        writeDiningState(dir, state);
        message = '【朝暮小灶 · 餐桌互动】主人' + [action, note && '说：「' + note + '」'].filter(Boolean).join('，');
        if (galleryId) message += '\n说的是这张餐桌图卡：' + galleryId;
        const request = action + note;
        if (!galleryId && !/别拍|不(?:要|想|用|必)?拍|先不拍/.test(request)
          && (requestsOutingPhoto(request) || /拍一?张|手机先吃|给手机吃/.test(request))) {
          message += '\n可用 companion_draw 拍下这一桌：' + table + '。餐桌场景：'
            + [session.placeName || '家里的餐桌', DINING_MODES[session.mode], session.mealSlot, session.weatherText,
              session.kitchenTwist, session.companion].filter(Boolean).join(' · ');
        }
      }
      this.lastDiningInputAt = Date.now();
      const delivered = (method === 'dining_ask_finish' || p.notify !== false)
        && await this.pushInternalEvent('companion.dining.interact', message, { sessionId: session.id });
      return { ok: true, session, delivered, message };
    }
    const actions: Record<string, string> = {
      dining_cook: 'cook', dining_eat: 'eat', dining_finish: 'finish', dining_shop: 'shop',
      dining_add_dish: 'add_dish', dining_quick_bite: 'quick_bite',
      dining_feed: 'feed', dining_interact: 'feed', dining_dish_save: 'save_dish',
    };
    const action = actions[method];
    if (!action) throw new Error('未知小灶动作：' + method);
    if ((action === 'cook' || action === 'eat') && !readActiveDiningSession(dir)) {
      const conflict = this.activeNeighborhoodConflict('dining');
      if (conflict) throw new Error(conflict);
    }
    const input = {
      ...p, action, note, feedAction: p.action, dish: p.dish ?? p.dishId ?? p.name ?? p.leftoverId ?? (action === 'quick_bite' ? p.ingredientId : undefined),
      ingredients: p.ingredients ?? (p.ingredientId ? [p.ingredientId] : undefined),
      target: p.target ?? 'companion', forOwner: p.forOwner === true || (p.kind === 'leftover' && p.target !== 'companion'),
      like: Array.isArray(p.flavors) ? p.flavors.join('、') : p.like,
    };
    const panelDeferred: { value?: DeferredOutingSegment } = {};
    const ctx = this.diningContext(input);
    let changed = false;
    let purchaseDelivered = false;
    let meal: DiningMealRecord | undefined;
    const hooks = this.diningHooks(panelDeferred);
    if (['cook', 'eat', 'feed', 'add_dish'].includes(action)) hooks.onChange = () => { this.lastDiningInputAt = Date.now(); };
    ctx.fromPanel = true;
    ctx.hooks = {
      ...hooks,
      onChange: () => { changed = true; hooks.onChange?.(); },
      onPurchase: async message => {
        purchaseDelivered = await this.pushInternalEvent('companion.dining.shop', message, { tripMode: p.tripMode ?? 'together' });
      },
      onFinish: (record, deferred) => { meal = record; return hooks.onFinish?.(record, deferred); },
    };
    const message = await handleCompanionDiningTool(ctx, input);
    if (!changed) return { ok: false, message };
    const current = readDiningState(dir).session;
    const event = action === 'quick_bite' ? 'interact'
      : action === 'feed' ? input.forOwner || p.kind === 'leftover' ? 'leftover' : 'interact' : 'meal';
    const noticePromise = (purchaseDelivered || p.notify === false || !['feed', 'cook', 'eat', 'finish', 'add_dish', 'quick_bite'].includes(action))
      ? undefined
      : this.pushInternalEvent('companion.dining.' + event,
          action === 'quick_bite' ? '【朝暮小灶 · 顺手投喂】' + message
            : action === 'feed' && event === 'interact' ? '【朝暮小灶 · 餐桌投喂】' + message : '【朝暮小灶】主人在餐桌上：' + message,
          { sessionId: meal?.id ?? current?.id });
    const reminder = panelDeferred.value && meal
      ? this.life.flushDeferredDiningSegment(panelDeferred.value, meal, new Date(meal.endedAt), noticePromise?.then(() => undefined))
      : undefined;
    const [noticeDelivered] = await Promise.all([noticePromise, reminder]);
    const delivered = purchaseDelivered || Boolean(noticeDelivered);
    return { ok: true, session: current, meal, message, delivered };
  }

  private getActiveFocus() {
    const { active } = readFocusState(this.dataDir);
    return active?.status === 'running' ? active : null;
  }

  private syncFocusRoom(session: FocusSession, show: boolean) {
    if (show && (!this.cfg().builtinRoomEnabled || this.getActiveOuting() || this.getActiveDining())) return;
    const state = readRoomState(this.dataDir);
    if (show) {
      state.character.focus = {
        sessionId: session.id, at: session.startedAt, status: '安静陪你专注：' + session.taskTitle,
      };
    } else {
      if (state.character.focus?.sessionId !== session.id) return;
      delete state.character.focus;
    }
    writeRoomState(this.dataDir, state, false);
  }

  private async onFocusSettled({ session, record }: FocusSettlement, now: Date) {
    if (!record) return;
    this.syncFocusRoom(session, false);
    const tea = this.cfg().builtinDiningEnabled === true
      ? '还可以顺手调用 companion_dining(action="feed", forOwner=true, ...) 给主人留杯热茶或小零嘴。' : '';
    const notice = record.completed ? this.pushInternalEvent('companion.focus.done',
      `主人完成了「${record.taskTitle}」，专注了 ${record.actualMinutes} 分钟。夸夸主人，提醒喝水、伸伸懒腰吧。${tea}`,
      { sessionId: session.id, actualMinutes: record.actualMinutes }) : undefined;
    await Promise.all([notice, this.life.flushDeferredFocusSegment(session.deferredSegment, session.id, now, notice)]);
  }

  private focusOverview() {
    const now = Date.now();
    const today = localParts(new Date(now), this.tz()).date;
    const state = readFocusState(this.dataDir);
    const stats = (from: string) => {
      const { totalMinutes, completedSessions } = summarizeFocusRange(this.dataDir, from, today, state);
      return { totalMinutes, completedSessions };
    };
    return {
      active: focusNow(state.active, now), today: stats(today), week: stats(addDays(today, -6)),
      recent: state.history.slice(0, 20), now,
      todos: this.life.listUnifiedTodos().filter(t => t.status === 'open').map(({ id, text, track }) => ({ id, text, track })),
    };
  }

  private async focusPanel(method: string, input: unknown) {
    const dir = this.dataDir;
    const now = Date.now();
    const p = (input ?? {}) as FocusStart & FocusFinish & { id?: string; sessionId?: string; recordId?: string };
    const expired = settleExpiredFocus(dir, this.tz(), now);
    if (expired) {
      await this.onFocusSettled(expired, new Date(now));
      if (method !== 'focus_start' && method !== 'focus_delete_record') return this.focusOverview();
    }
    if (p.sessionId && readFocusState(dir).active?.id !== p.sessionId) return this.focusOverview();
    switch (method) {
      case 'focus_overview':
        break;
      case 'focus_start': {
        const todo = p.todoId ? this.life.listUnifiedTodos().find(t => t.id === p.todoId && t.status === 'open') : undefined;
        if (p.todoId && !todo) throw new Error('这条待办已完成或不存在');
        const s = startFocusSession(dir, { ...p, taskTitle: trimText(p.taskTitle) || todo?.text });
        this.syncFocusRoom(s, true);
        if (s.notifyOnStart) {
          await this.pushInternalEvent('companion.focus.start',
            `主人开启了 ${s.plannedMinutes} 分钟专注「${s.taskTitle}」，安静护盾已${s.shieldActive ? '开启' : '关闭'}。轻轻加油一句，接下来就安静陪伴，不要主动打扰。`,
            { sessionId: s.id, plannedMinutes: s.plannedMinutes, shieldActive: s.shieldActive });
        }
        break;
      }
      case 'focus_pause':
        this.syncFocusRoom(pauseFocusSession(dir, now), false);
        break;
      case 'focus_resume':
        this.syncFocusRoom(resumeFocusSession(dir, now), true);
        break;
      case 'focus_finish': {
        if (p.startBreak && p.recordId) {
          startFocusBreak(dir, p.recordId, now);
          break;
        }
        const result = finishFocusSession(dir, this.tz(), p, now);
        if (result) await this.onFocusSettled(result, new Date(now));
        break;
      }
      case 'focus_end_break':
        endFocusBreak(dir, now);
        break;
      case 'focus_delete_record':
        deleteFocusRecord(dir, trimText(p.id ?? input, 64));
        break;
      default:
        throw new Error('未知专注操作');
    }
    return this.focusOverview();
  }

  private activeNeighborhoodConflict(kind: 'dining' | 'outing'): string | undefined {
    const runtime = this.neighborhood;
    if (!runtime || this.cfg().builtinNeighborhoodEnabled !== true) return undefined;
    if (kind === 'dining' && (runtime.dining.active || runtime.dining.snapshot().pending)) {
      return '正在进行多宠聚餐，请先收桌或离席后再开启单宠小灶。';
    }
    if (kind === 'outing' && (runtime.outing.active || runtime.outing.snapshot().pending)) {
      return '正在进行多宠同游，请先返程或离队后再出发单宠漫游。';
    }
    return undefined;
  }

  private getActiveDining() {
    if (this.cfg().builtinDiningEnabled === true) {
      const session = readActiveDiningSession(this.dataDir);
      if (session) return { id: session.id, dishes: session.dishes.map(d => d.name).join('、'), companion: session.companion };
    }
    const nb = this.cfg().builtinNeighborhoodEnabled === true && !this.neighborhood?.lounge.isPaused
      ? this.neighborhood?.dining.active : null;
    if (!nb) return null;
    const companion = nb.participants.filter(p => p.status === 'joined').map(p => p.displayName).join('、');
    return { id: 'nb:' + nb.activityId, dishes: nb.dishes.map(d => d.name).join('、') || nb.title, companion };
  }

  private getActiveOuting() {
    if (this.cfg().builtinOutingEnabled === true) {
      const { session } = readOutingState(this.dataDir);
      if (session) return { id: session.id, placeName: session.placeName, companion: session.companion };
    }
    const nb = this.cfg().builtinNeighborhoodEnabled === true && !this.neighborhood?.lounge.isPaused
      ? this.neighborhood?.outing.active : null;
    if (!nb) return null;
    const companion = nb.participants.filter(p => p.status === 'joined').map(p => p.displayName).join('、');
    return { id: 'nb:' + nb.activityId, placeName: nb.place.name, companion };
  }

  private outingHooks(panel?: OutingPanelAction): NonNullable<OutingToolContext['hooks']> {
    const result = panel?.result;
    return {
      onGo: (session) => {
        if (result) result.session = session;
        if (this.cfg().builtinRoomEnabled) syncRoomOnOutingGo(this.dataDir, session);
        this.mind('action', `出发去「${session.placeName}」漫游`, { tripId: session.id });
      },
      onWander: (session, step) => {
        if (result) result.session = session;
        if (this.cfg().builtinRoomEnabled) syncRoomOnOutingWander(this.dataDir, session, step);
      },
      onHome: async (trip, deferred, leaving, invitation) => {
        if (panel) {
          delete panel.result.session;
          panel.result.trip = trip;
          panel.result.leaving = leaving;
          panel.invitation = invitation;
        }
        const cfg = this.cfg();
        if (cfg.builtinRoomEnabled) syncRoomOnOutingHome(this.dataDir, trip);
        if (cfg.lifeEngineEnabled) {
          const hm = formatLocal(new Date(trip.endedAt).toISOString(), this.tz()).slice(-5);
          appendDayActual(this.dataDir, trip.date, {
            sourceRef: 'outing:' + trip.id, at: trip.endedAt, hm, category: 'outing',
            activity: `${trip.companion ? '和' + trip.companion + '一起' : ''}漫游「${trip.placeName}」`,
            note: [trip.visited.map((v) => v.spot).join(' → '), trip.note || trip.postcard].filter(Boolean).join(' · '),
          });
        }
        const finish = leaving ? `离开「${trip.placeName}」` : `从「${trip.placeName}」回家`;
        this.mind('action', finish + '，收好漫游手账', { tripId: trip.id });
        if (!deferred) return;
        // 面板先发回家消息，工具直接补推。暂存内容只交给本次回家操作。
        if (panel) panel.deferred = deferred;
        else await this.life.flushDeferredOutingSegment(deferred, trip, new Date(trip.endedAt));
      },
    };
  }

  private outingContext(action?: unknown, panel?: OutingPanelAction): OutingToolContext {
    const { outingNearbyEnabled, outingNearbyAnchor, outingNearbyRadiusKm, weatherCity, builtinRoomEnabled, lifeEngineEnabled } = this.cfg();
    const now = new Date();
    const live = action === 'go' || action === 'home' ? this.life.getTodayDashboardLive(now) : null;
    const segment = action === 'go' ? live?.currentSegment : null;
    return {
      dataDir: this.dataDir, tz: this.tz(), weather: this.state.weather, hooks: this.outingHooks(panel),
      ...(action === 'journal' && this.cfg().builtinNeighborhoodEnabled === true && this.neighborhood && {
        trips: this.neighborhood.outing.list(), myPeerId: this.neighborhood.pairing.store.identity.peerId,
      }),
      now, builtinRoomEnabled, lifeEngineEnabled, builtinDiningEnabled: this.cfg().builtinDiningEnabled === true,
      nextSegment: live?.nextSegment,
      segmentEndMinutes: segment?.category === 'outing' ? parseClockMinutes(segment.end) ?? undefined : undefined,
      outingNearbyEnabled, outingNearbyAnchor, outingNearbyRadiusKm, weatherCity,
      amapKey: outingNearbyEnabled && action === 'nearby' ? readOutingNearbySecrets(this.dataDir).amapKey : undefined,
    };
  }

  private outingOverview(): OutingOverviewPayload {
    const dataDir = this.dataDir;
    const { configured, masked } = getOutingAmapKeyStatus(dataDir);
    const now = new Date();
    const local = localParts(now, this.tz());
    const timePhase = resolveOutingTimePhase(local.hour);
    const state = readOutingState(dataDir);
    const wishes = readOutingWishes(dataDir);
    const { scenes, outfits } = scanStudioLibrary(dataDir).byCategory;
    const { currentOutfit } = readWardrobeState(dataDir);
    const places = rankOutingPlaces(listOutingPlaces(dataDir), {
      nowMinutes: local.minutes, weather: this.state.weather, wishes, footprints: state.footprints,
    }).map(({ place, hoursState, wished, fit }) => ({
      ...place, hoursState, wished, fit, footprint: state.footprints[place.id],
      resolvedSceneName: resolvePlaceSceneName(dataDir, place, scenes),
    }));
    let roomsSummary: OutingOverviewPayload['roomsSummary'] = [];
    let keepsakes: OutingOverviewPayload['keepsakes'];
    if (this.cfg().builtinRoomEnabled) {
      const room = readRoomState(dataDir);
      keepsakes = reconcileRoomKeepsakes(dataDir, room);
      const presence = inferRoomPresence({
        state: room, sleeping: this.state.sleeping, activity: this.state.activity, location: this.state.location,
        currentSegment: this.life.getTodayDashboardLive(now)?.currentSegment,
      });
      roomsSummary = summarizeRooms(listRoomSpaces(room), presence.roomId);
    } else {
      keepsakes = readOutingKeepsakes(dataDir);
    }
    if (this.cfg().builtinNeighborhoodEnabled !== true) {
      keepsakes = keepsakes.filter((item) => !item.tripId.startsWith('nb-trip-'));
    }
    return {
      ...(this.cfg().builtinDiningEnabled === true && state.session && {
        diningQuickPicks: diningQuickPicks(dataDir, state.session, local.hour),
      }),
      ...state, places, wishes, currentOutfit, ownerName: this.currentProfile()?.name || '',
      isCurrentOutfitLoungewear: isLoungewearOutfit(dataDir, currentOutfit, outfits),
      outfitOptions: outfits.map((entry) => ({ name: entry.name, isLoungewear: isLoungewearEntry(entry) })),
      nearbyAmapConfigured: configured, nearbyAmapMasked: masked,
      nearbyRadiusKm: this.cfg().outingNearbyRadiusKm,
      nearbyAnchor: this.cfg().outingNearbyAnchor?.trim() || this.state.weather?.city || this.cfg().weatherCity,
      keepsakes: keepsakes.map((item) => ({
        ...item, stickerDataUrl: item.stickerAsset ? readRoomAssetDataUrl(dataDir, item.stickerAsset) ?? undefined : undefined,
      })),
      weather: classifyWeatherForOuting(this.state.weather), timePhase,
      timePhaseLabel: outingTimePhaseLabel(local.hour),
      roomsSummary, sceneNames: scenes.map((scene) => scene.name),
    };
  }

  private async runOutingPanelAction(args: Record<string, unknown>): Promise<OutingActionResult> {
    if (args.action === 'go' && !readOutingState(this.dataDir).session) {
      const conflict = this.activeNeighborhoodConflict('outing');
      if (conflict) throw new Error(conflict);
    }
    const result: OutingActionResult = { ok: false, message: '' };
    const panel: OutingPanelAction = { result };
    if (args.action === 'home') panel.market = readOutingState(this.dataDir).session?.place.usage === 'market';
    result.message = await handleCompanionOutingTool(this.outingContext(args.action, panel), args);
    result.ok = Boolean(result.session ?? result.trip);
    const notice = args.notify !== false && this.cfg().builtinOutingEnabled === true
      ? this.notifyOutingPanelAction(args, panel) : undefined;
    // 等待回家消息期间也可能发生时钟检查，先同步时段键，再按顺序投递。
    const reminder = panel.deferred && result.trip
      ? this.life.flushDeferredOutingSegment(panel.deferred, result.trip, new Date(result.trip.endedAt), notice)
      : undefined;
    await Promise.all([notice, reminder]);
    return result;
  }

  private async notifyOutingPanelAction(args: Record<string, unknown>, { result, invitation, market }: OutingPanelAction) {
    const record = result.session ?? result.trip;
    if (!record) return;
    const who = outingOwnerLabel(record.companion);
    const action = result.trip ? 'home' : args.action;
    const spot = result.session?.currentSpot;
    let message: string;
    const changed = args.action === 'go' && trimText(args.wearOutfit, 60) && record.outfit
      ? '出发前还顺手帮你换上了「' + record.outfit + '」~' : '';
    if (result.trip) {
      const finish = result.leaving
        ? `${who}帮你收好了「${record.placeName}」的手账，接下来还在外面，按下一段安排慢慢走吧。`
        : `${who}带你从「${record.placeName}」回家啦，手账已经收好，和他聊聊最喜欢的那一幕吧。`;
      message = `${finish}${changed}\n${args.action === 'go' || market ? result.message : result.trip.postcard}`;
    } else if (result.session?.place.usage === 'market') {
      message = (record.companion ? who + '正和你一起买菜。' : '主人邀你去买菜。') + changed + '\n' + result.message;
    } else if (action === 'go') {
      message = record.companion
        ? `${who}拉着你一起出发去「${record.placeName}」啦，快回应他一声，一起慢慢逛吧！`
        : `主人邀你去「${record.placeName}」散散心，已经帮你把门口的路线铺好啦，慢慢逛、有好玩的随时分享~`;
      message += changed;
      message += '\n' + result.message;
    } else {
      message = `${who}和你走到了「${record.placeName} · ${spot}」。一起看看眼前的风景，听听他的反应吧。\n${result.message}`;
    }
    const prefix = record.companion ? '【朝暮温 · 同游】' : '【朝暮温 · 漫游】';
    result.delivered = await this.pushInternalEvent(`companion.outing.${action}`, invitation ?? prefix + message, { tripId: record.id }, 'flush');
  }

  private async handleOutingPanelMethod(method: string, args: unknown[]) {
    const dir = this.dataDir;
    const first = args[0];
    const p = first && typeof first === 'object' ? first as Record<string, unknown> : {};
    if (method === 'outing_nearby_secret_status') return getOutingAmapKeyStatus(dir);
    if (method === 'outing_nearby_secret_set') {
      const key = typeof first === 'string' ? first : p.key ?? p.amapKey;
      if (typeof key !== 'string') throw new Error('请提供高德 Web 服务 Key，传空串可清除。');
      const status = saveOutingAmapKey(dir, key);
      clearNearbyCache();
      return status;
    }
    if (this.cfg().builtinOutingEnabled !== true) throw new Error('内置漫游未开启');
    const id = trimText(typeof first === 'string' ? first : p.id ?? p.tripId ?? p.keepsakeId ?? p.wishId ?? p.placeId);
    switch (method) {
      case 'outing_overview':
        return this.outingOverview();
      case 'outing_remind_dress': {
        const companion = trimText(p.companion, 80);
        const who = outingOwnerLabel(companion);
        const placeName = trimText(p.placeName, 80) || findOutingPlace(dir, id)?.name
          || (this.cfg().outingNearbyEnabled && id && findCachedNearbyPlace(dir, id)?.name) || '外面';
        const { currentOutfit } = readWardrobeState(dir);
        const message = `【朝暮温 · 出发准备】${who}准备带你去「${placeName}」逛逛啦！你此刻穿着「${currentOutfit || '现在这身'}」，先去衣柜挑一身舒服的外出服换上，换好就可以出发啦~`;
        const delivered = await this.pushInternalEvent('companion.outing.dress', message, { placeId: id, placeName }, 'flush');
        return { ok: true, delivered, message };
      }
      case 'outing_nearby_search':
        return searchOutingNearby(this.outingContext('nearby'), p);
      case 'outing_nearby_poi_photos':
        if (this.cfg().outingNearbyEnabled !== true) return { ok: false, photos: [] };
        return fetchAmapPoiPhotos({ dataDir: dir }, trimText(p.providerId, 120));
      case 'outing_nearby_photo':
      case 'outing_nearby_save_ref': {
        if (this.cfg().outingNearbyEnabled !== true) return { ok: false, message: NEARBY_DISABLED };
        if (method === 'outing_nearby_save_ref' && this.cfg().builtinImggenEnabled !== true) {
          return { ok: false, message: '请先开启内置生图工坊。' };
        }
        const photo = await fetchNearbyPhotoDataUrl(typeof p.url === 'string' ? p.url : '');
        if (!photo.ok) return photo;
        if (method === 'outing_nearby_photo') return { ok: true, dataUrl: photo.dataUrl };
        try {
          const item = addCustomRef(dir, {
            title: trimText(p.title, 60) || '附近实景', purpose: 'scene', bytes: photo.bytes,
            desc: typeof p.note === 'string' ? p.note : '',
          });
          return { ok: true, item, message: `已将「${item.title}」存为场景参考图。` };
        } catch (err) {
          return { ok: false, message: err instanceof Error ? err.message : '保存场景参考图失败。' };
        }
      }
      case 'outing_nearby_map': {
        if (this.cfg().outingNearbyEnabled !== true) return { ok: false, message: NEARBY_DISABLED };
        const { anchor, markers, zoom, width, height } = p as unknown as OutingNearbyMapInput;
        return fetchAmapStaticMap({ dataDir: dir, anchor, markers, zoom, width, height });
      }
      case 'outing_nearby_collect': {
        if (this.cfg().outingNearbyEnabled !== true) return { ok: false, message: NEARBY_DISABLED };
        const candidate = findCachedNearbyPlace(dir, id);
        if (!candidate) return { ok: false, message: '候选地点已过期，请重新查附近。' };
        const place = collectNearbyPlace(dir, candidate);
        if (p.goNow !== true) return { ok: true, place };
        return { ...await this.runOutingPanelAction({
          action: 'go', place: place.id, notify: p.notify, companion: p.companion, wearOutfit: p.wearOutfit,
        }), place };
      }
      case 'outing_keepsake_collect': {
        const state = readOutingState(dir);
        const { session } = state;
        if (!session) return { ok: false, message: '先出发再拾物吧。' };
        const gift = collectSessionKeepsake(session, p);
        if (!gift) return { ok: false, message: '请填写小物名称。' };
        const { name } = gift.item;
        writeOutingState(dir, state);
        if (!gift.added) return { ok: true, session, delivered: false, message: `「${name}」已经在袋子里啦。` };
        this.lastOutingInputAt = Date.now();
        const message = `主人顺手帮你挑了「${name}」收进袋子里啦~`;
        const delivered = p.notify !== false && await this.pushInternalEvent('companion.outing.keepsake', message, { tripId: session.id }, 'flush');
        return { ok: true, session, delivered, message };
      }
      case 'outing_pulse': {
        const state = readOutingState(dir);
        const { session } = state;
        if (!session) return { ok: false, message: '现在没有进行中的漫游。' };
        const now = new Date();
        const pulse = buildManualOutingPulse(session, {
          builtinDiningEnabled: this.cfg().builtinDiningEnabled === true,
          now, tz: this.tz(), weather: this.state.weather, visits: state.footprints[session.placeId]?.visitCount,
          nextSegment: this.life.getTodayDashboardLive(now)?.nextSegment,
        });
        writeOutingState(dir, state);
        const delivered = await this.pushInternalEvent('companion.outing.pulse', pulse.text, { tripId: session.id }, 'flush');
        return { ok: true, session, delivered, message: delivered ? '已轻轻唤她继续逛啦～' : '已轻唤，宿主尚未确认送达。' };
      }
      case 'outing_ask_finish': {
        const state = readOutingState(dir);
        const { session } = state;
        if (!session) return { ok: false, message: '现在没有进行中的漫游。' };
        const finishMode = p.finishMode === 'continue' ? 'continue' : 'home';
        const askText = trimText(p.askText, 600);
        const nextPlaceName = trimText(p.nextPlaceName, 80)
          || (trimText(p.nextPlaceId, 160) ? findOutingPlace(dir, trimText(p.nextPlaceId, 160))?.name : '') || '';
        const placeInRoom = p.placeInRoom === true;
        const spot = session.currentSpot || session.visited.at(-1)?.spot || '';
        const at = Date.now();
        if (askText && session.companion) {
          (session.interactions ??= []).push({ id: randomUUID(), by: 'owner', kind: 'say', text: askText, spot, at });
          writeOutingState(dir, state);
        }
        this.lastOutingInputAt = at;
        const who = outingOwnerLabel(session.companion || this.currentProfile()?.name);
        const roomArg = placeInRoom ? ', placeInRoom=true' : '';
        const homeCall = `\`companion_outing(action="home", note="...", postcard="..."${roomArg})\``;
        const nextSegment = this.life.getTodayDashboardLive(new Date(at))?.nextSegment;
        const away = isNextSegmentAway(nextSegment);
        let message: string;
        if (finishMode === 'continue') {
          const nextHint = nextPlaceName
            ? `他提议接着去「${nextPlaceName}」继续逛。`
            : '他想问问你要不要接着去别处逛逛（或看看接下来的安排）。';
          message = `【朝暮温 · 准备转场】${who}准备和你从「${session.placeName}」离开啦。${askText ? `他对你说：「${askText}」` : ''}${nextHint}请先用 ${homeCall} 亲笔写下这一站的手账感言和明信片收好，再回应他要不要接着去下一站吧~`;
        } else if (!session.companion) {
          message = `【朝暮温 · ${away ? '准备离开' : '准备回家'}】主人提醒你差不多该从「${session.placeName}」收尾啦。${askText ? `他对你说：「${askText}」` : ''}请用 ${homeCall} 亲笔写下这趟的手账感言和明信片收好，顺便跟他分享一下最喜欢的那一幕吧~`;
        } else if (away) {
          message = `【朝暮温 · 准备离开】${who}准备和你从「${session.placeName}」离开去下一段安排啦。${askText ? `他对你说：「${askText}」` : ''}请用 ${homeCall} 亲笔写下这一站的手账感言和明信片收好，再和他聊聊最喜欢的那一幕吧~`;
        } else {
          message = `【朝暮温 · 准备回家】${who}准备带你从「${session.placeName}」回家啦。${askText ? `他对你说：「${askText}」` : ''}请用 ${homeCall} 亲笔写下这趟的手账感言和明信片收好，再和他聊聊最喜欢的那一幕吧~`;
        }
        const delivered = await this.pushInternalEvent('companion.outing.home', message + '\n' + POSTCARD_GUIDE, {
          tripId: session.id, handoff: true, finishMode,
        }, 'flush');
        return {
          ok: true,
          session,
          delivered,
          message: delivered
            ? (finishMode === 'continue' ? '已请她亲笔写好这站手账并回答要不要接着逛啦～' : '已请她亲笔写下这趟手账和明信片啦，稍等片刻就会收好～')
            : '已发出请求，宿主尚未确认送达。',
        };
      }
      case 'outing_join': {
        const state = readOutingState(dir);
        const { session } = state;
        if (!session) return { ok: false, message: '现在没有进行中的漫游。' };
        if (session.companion) return { ok: false, message: '你们已经在同行中啦。' };
        session.companion = trimText(p.companion, 80) || this.currentProfile()?.name || '主人';
        const text = trimText(p.text, 600);
        const spot = session.currentSpot || session.visited.at(-1)?.spot || '';
        const at = Date.now();
        if (text) (session.interactions ??= []).push({ id: randomUUID(), by: 'owner', kind: 'say', text, spot, at });
        writeOutingState(dir, state);
        this.lastOutingInputAt = at;
        const where = [session.placeName, spot].filter(Boolean).join(' · ');
        const who = outingOwnerLabel(session.companion);
        const message = `【朝暮温 · 中途汇合】${who}赶来「${where}」找你一起逛啦！${text ? `他对你说：「${text}」` : ''}快挥挥手接住他，接下来一起慢慢逛吧~`;
        const delivered = await this.pushInternalEvent('companion.outing.interact', message, { tripId: session.id, joined: true }, 'flush');
        return { ok: true, session, delivered, message: delivered ? '汇合啦，接下来一起慢慢逛吧～' : '已加入同行，宿主尚未确认送达。' };
      }
      case 'outing_interact': {
        const state = readOutingState(dir);
        const { session } = state;
        if (!session) return { ok: false, message: '先一起出发吧。' };
        const text = trimText(p.text, 600);
        const action = trimText(p.action, 600);
        if ((!text && !action) || (p.kind !== undefined && p.kind !== 'say' && p.kind !== 'action' && p.kind !== 'combo')) {
          return { ok: false, message: '请写下一句话或一个动作。' };
        }
        // 旧版面板把快捷动作放在 text 中。
        const kind = action && text ? 'combo' : action || p.kind === 'action' ? 'action' : 'say';
        const spot = session.currentSpot || session.visited.at(-1)?.spot || '';
        const galleryId = trimText(p.galleryId, 160);
        const photo = galleryId ? session.photos.find((item) => item.galleryId === galleryId) : undefined;
        if (galleryId && !photo) return { ok: false, message: '这张旅拍已不在当前行程。' };
        (session.interactions ??= []).push({
          id: randomUUID(), by: 'owner', kind, text: text || action, spot, at: Date.now(),
          ...(kind === 'combo' && { action }),
          ...(photo && { galleryId }),
        });
        writeOutingState(dir, state);
        const where = [session.placeName, spot].filter(Boolean).join(' · ');
        const owner = session.companion || this.currentProfile()?.name;
        const who = outingOwnerLabel(owner);
        const words = kind === 'action' ? action || text
          : kind === 'combo' ? `${action}，并对你说：「${text}」 ——快接住他的反应聊聊吧！` : `对你说：「${text}」`;
        let message = `【朝暮温 · 同游互动${kind === 'action' ? ' · 动作' : ''}】${who}在「${where}」${words}`;
        if (photo) {
          message += `\n（说的是在「${photo.spot || session.placeName}」拍下的旅拍，取景：${photo.angle}，相册编号：${galleryId}）`;
        } else if ([action, text].some(requestsOutingPhoto)) {
          const angles = session.place.photoAngles.join('、');
          const scene = resolvePlaceSceneName(dir, session.place);
          const hints = [angles && '现场取景参考：' + angles, scene && '可用场景卡：' + scene].filter(Boolean);
          if (hints.length) message += '\n（' + hints.join('；') + '）';
        }
        const delivered = await this.pushInternalEvent('companion.outing.interact', message, { tripId: session.id }, 'flush');
        return { ok: true, session, delivered, message: delivered ? '已记下并送达。' : '已记下，宿主尚未确认送达。' };
      }
      case 'outing_go':
      case 'outing_wander':
      case 'outing_home': {
        const action = method.slice('outing_'.length);
        return this.runOutingPanelAction({ ...p, action, place: p.place ?? p.placeId ?? first, spot: p.spot ?? first });
      }
      case 'outing_place_save': {
        const fields = outingPlaceFields(p.place && typeof p.place === 'object' ? p.place : p);
        if (p.placeId && !fields.id) fields.id = id;
        const place = fields.id && BUILTIN_OUTING_PLACES.some((b) => b.id === fields.id)
          ? saveBuiltinPlaceOverride(dir, fields.id, fields)
          : saveCustomOutingPlace(dir, { ...fields, name: trimText(fields.name, 80) });
        return { ok: true, place };
      }
      case 'outing_place_delete':
        return { ok: deleteCustomOutingPlace(dir, id) };
      case 'outing_place_reset':
        if (p.all === true) resetAllPlaceOverrides(dir);
        else if (BUILTIN_OUTING_PLACES.some((b) => b.id === id)) resetBuiltinPlaceOverride(dir, id);
        else throw new Error('没有这个内置地点');
        return { ok: true };
      case 'outing_trip_bind_photo': {
        const state = readOutingState(dir);
        const tripId = trimText(p.tripId ?? (args.length === 3 ? first : ''));
        const photoId = trimText(p.photoId ?? (args.length === 3 ? args[1] : first));
        const galleryId = trimText(p.galleryId ?? (args.length === 3 ? args[2] : args[1]), 160);
        const sessionId = trimText(p.sessionId);
        const editing = p.setCover === true || p.clearCover === true || p.unbind === true;
        if (editing || ((tripId || sessionId) && !p.photoId && args.length !== 3)) {
          const target = sessionId ? state.session : state.trips.find((trip) => trip.id === tripId);
          if (!target || (sessionId && target.id !== sessionId)) throw new Error('未找到这趟漫游手账');
          if (p.unbind === true) {
            const index = target.photos.findIndex((item) => item.galleryId
              && (photoId ? item.id === photoId : item.galleryId === galleryId));
            if (index < 0) throw new Error('未找到这张旅拍');
            target.photos.splice(index, 1);
            if (!target.photos.some((item) => item.galleryId)) delete target.coverHidden;
          } else if (p.clearCover === true) {
            target.coverHidden = true;
          } else if (p.setCover === true) {
            const index = target.photos.findIndex((item) => galleryId && item.galleryId === galleryId);
            if (index < 0) throw new Error('未找到这张旅拍');
            if (index > 0) target.photos.unshift(...target.photos.splice(index, 1));
            target.coverHidden = false;
          } else {
            const ids = new Set(Array.isArray(p.galleryIds) ? p.galleryIds.map((v) => trimText(v, 160)) : [galleryId]);
            if (!ids.size || ids.has('')) throw new Error('请选择相册照片');
            const gallery = new Map(readGalleryRecords(dir).map((record) => [record.id, record]));
            for (const id of ids) {
              if (target.photos.some((item) => item.galleryId === id)) continue;
              const record = gallery.get(id);
              if (!record) throw new Error('未找到这张相册照片');
              target.photos.push({
                id: randomUUID(), spot: target.visited.at(-1)?.spot ?? target.placeName,
                angle: record.scene || target.placeName, at: record.createdAt, galleryId: id,
              });
            }
          }
          writeOutingState(dir, state);
          return { ok: true };
        }
        if (![state.session, ...state.trips].some((t) => t && (!tripId || t.id === tripId)
          && t.photos.some((photo) => photo.id === photoId))) {
          throw new Error('未找到这张旅拍');
        }
        writeOutingState(dir, bindOutingPhotoGalleryId(state, photoId, galleryId));
        return { ok: true };
      }
      case 'outing_trip_star':
      case 'outing_trip_delete':
      case 'outing_trip_promote_milestone': {
        const state = readOutingState(dir);
        const trip = state.trips.find((t) => t.id === id);
        if (!trip) throw new Error('未找到这趟漫游手账');
        if (method === 'outing_trip_promote_milestone') {
          const cardId = 'outing:' + trip.id;
          const card = readMilestones(dir).find((c) => c.id === cardId) ?? upsertMilestone(dir, {
            id: cardId, date: trip.date, kind: 'moment', theme: 'amber',
            title: trimText(p.title, 80) || `漫游「${trip.placeName}」`,
            companionNote: [trip.companion && '同行：' + trip.companion, trip.note, trip.postcard].filter(Boolean).join('\n'),
            companionMood: trip.mood, coverGalleryId: trip.photos.find((photo) => photo.galleryId)?.galleryId,
          });
          return { ok: true, card };
        }
        if (method === 'outing_trip_delete') writeOutingState(dir, deleteOutingTrip(state, id));
        else if ((p.starred ?? args[1]) !== trip.starred) writeOutingState(dir, toggleOutingTripStar(state, id));
        return { ok: true };
      }
      case 'outing_wish_add': {
        const query = trimText(p.placeName ?? p.place ?? p.placeId ?? first, 80);
        const place = findOutingPlace(dir, query);
        const wish = addOutingWish(dir, {
          placeId: place?.id, placeName: place?.name ?? query, note: trimText(p.note ?? args[1], 300),
        });
        return { ok: true, wish };
      }
      case 'outing_wish_toggle': {
        const wish = readOutingWishes(dir).find((w) => w.id === id);
        if (!wish) throw new Error('未找到这条心愿');
        const done = p.done ?? args[1];
        return { ok: markOutingWishDone(dir, id, typeof done === 'boolean' ? done : !wish.done) };
      }
      case 'outing_wish_delete':
        return { ok: removeOutingWish(dir, id) };
      case 'outing_keepsake_set_sticker': {
        if (p.placeInRoom === true && !this.cfg().builtinRoomEnabled) throw new Error('内置小房间未开启');
        const nbOn = this.cfg().builtinNeighborhoodEnabled === true;
        if (!readOutingKeepsakes(dir).some((item) => item.id === id && (nbOn || !item.tripId.startsWith('nb-trip-')))) {
          throw new Error('拾物架上没有这件小物');
        }
        let asset: string;
        if (typeof p.dataUrl === 'string') {
          asset = saveRoomAsset(dir, p.dataUrl, 'keepsake').filename;
        } else if (typeof p.asset === 'string') {
          asset = p.asset.trim();
          if (asset && (!/^[\w-]+\.(png|webp|jpe?g|gif)$/i.test(asset) || asset.length > 120 || !readRoomAssetDataUrl(dir, asset))) {
            throw new Error('找不到这张房间贴纸');
          }
        } else throw new Error('请提供贴纸图片或文件名');
        const item = applyKeepsakeSticker(dir, id, asset);
        const placement = p.placeInRoom === true
          ? placeKeepsakeInRoom(dir, id, { roomId: trimText(p.roomId) }) : item.roomPlacement;
        return { ok: true, stickerAsset: item.stickerAsset, placement };
      }
      case 'outing_keepsake_detail':
        return getKeepsakeMemoryDetail(dir, id, this.cfg().builtinNeighborhoodEnabled === true);
      case 'outing_keepsake_place_room':
      case 'outing_keepsake_remove_room': {
        if (!this.cfg().builtinRoomEnabled) throw new Error('内置小房间未开启');
        const nbOn = this.cfg().builtinNeighborhoodEnabled === true;
        if (!nbOn && readOutingKeepsakes(dir).some((item) => item.id === id && item.tripId.startsWith('nb-trip-'))) {
          throw new Error('拾物架上没有这件小物');
        }
        if (method === 'outing_keepsake_remove_room') return { ok: removeKeepsakeFromRoom(dir, id) };
        const opts = (p.opts ?? args[1] ?? p) as Parameters<typeof placeKeepsakeInRoom>[2];
        return { ok: true, placement: placeKeepsakeInRoom(dir, id, opts) };
      }
      default:
        throw new Error(`未知漫游动作：${method}`);
    }
  }

  private async interactWithRoomCharacter(input: RoomCharacterInteraction): Promise<RoomInteractionResult> {
    const roomId = typeof input?.roomId === 'string' ? input.roomId.trim() : undefined;
    const snap = this.buildCurrentRoomSnapshot(new Date(), roomId);
    const { viewingRoom: room, state, presence, env } = snap;
    if (roomId && room.id !== roomId) throw new Error('找不到这间房');
    const action = input?.action;
    let message: string;
    let moment: string;
    let characterPatch: Partial<RoomState['character']> | null = null;
    switch (action) {
      case 'beckon': {
        const spot = room.spots.find((s) => !s.isAway && (input.spot === undefined || s.id === input.spot));
        if (!spot) throw new Error('请选择这间房里的室内角落');
        characterPatch = {
          manualRoomId: room.id, manualSpot: spot.id, manualPose: spot.defaultPose,
          manualStatus: undefined, manualSetAt: Date.now(),
        };
        message = `来到「${room.name} · ${spot.label}」`;
        moment = `听见你轻轻喊我，我就${message}，在这里陪你一会儿。`;
        break;
      }
      case 'pose': {
        const pose = snap.activeCharacterPoses.find((p) => p.id === input.pose);
        if (!pose || presence.isAway) throw new Error('请为室内角色选择可用的姿势');
        characterPatch = {
          manualRoomId: presence.roomId, manualSpot: presence.spot, manualPose: pose.id, manualSetAt: Date.now(),
        };
        message = `换成了「${pose.label}」`;
        moment = `在${presence.roomName}的${presence.spotLabel}，我应你的邀请${message}的姿势。`;
        break;
      }
      case 'pet':
        message = '轻轻摸了摸头';
        moment = '你轻轻摸了摸我的头。我可以顺着这点亲近，跟你撒个娇。';
        break;
      case 'tea':
        message = '递了一杯热茶';
        moment = '你给我递来一杯热茶，杯沿冒着白汽。我捧着杯子，手心也暖了。';
        break;
      case 'photo':
        message = '发出了生活照邀请';
        moment = `你想和我一起留住这一刻，邀我拍张生活照。现在是${env.time}，${env.weatherText}，在「${room.name}」`
          + `${presence.roomId === room.id ? presence.spotLabel : ''}，${env.ceilingLightOn ? '顶灯亮着' : env.lampOn ? '暖灯亮着' : '灯还没开'}。`;
        if (this.cfg().builtinImggenEnabled) {
          const pose = snap.activeCharacterPoses.find((p) => p.id === presence.pose)?.label || presence.pose;
          const scene = room.layoutPreset.endsWith('_living') ? '客厅书房' : room.layoutPreset.endsWith('_bedroom') ? '温馨卧室' : room.name;
          moment += `我可以调用 companion_draw，结合此刻的${scene}、${snap.links.currentOutfit || '日常穿搭'}和${pose}姿态，拍一张自然的生活照。`;
        }
        break;
      case 'custom': {
        const text = typeof input.text === 'string' ? input.text.trim().slice(0, 240) : '';
        if (!text) throw new Error('请写一句悄悄话');
        message = '悄悄话已送出';
        moment = `你靠近我，悄悄对我说：“${text}”`;
        break;
      }
      default:
        throw new Error('未知的房间互动');
    }
    if (characterPatch) {
      // 直接基于磁盘原始状态更新 character，绝不将视图过滤后的 snap.state 写回磁盘误删隐藏的访客便签。
      updateRoomState(this.dataDir, (prev) => ({
        ...prev,
        character: { ...prev.character, ...characterPatch },
      }), false);
    }
    const pushed = await this.push('companion.room.interact', `【小房间 · ${room.name}】${moment}`, 'flush', undefined, { action, roomId: room.id });
    return {
      ok: true, delivered: pushed?.delivered === true, message,
      snapshot: this.buildCurrentRoomSnapshot(new Date(), room.id),
    };
  }

  /** 构造当前时刻的 2D 小房间实时快照。 */
  private roomLiveInput() {
    const cfg = this.cfg();
    const nbOn = cfg.builtinNeighborhoodEnabled === true;
    const v = nbOn ? this.neighborhood?.visits.snapshot().visiting : null;
    return {
      dataDir: this.dataDir,
      lettersEnabled: cfg.builtinLettersEnabled === true,
      outingEnabled: cfg.builtinOutingEnabled === true,
      diningEnabled: cfg.builtinDiningEnabled === true,
      neighborhoodEnabled: nbOn,
      activeVisit: v ? {
        visitId: v.visitId,
        peerId: v.peerId,
        displayName: v.displayName,
        roomName: v.roomName,
        enteredAt: v.enteredAt,
      } : null,
    };
  }

  private buildCurrentRoomSnapshot(now = new Date(), viewingRoomId?: string, frameShuffleSeed?: string) {
    const live = this.life.getTodayDashboardLive(now);
    const todos = this.life.listUnifiedTodos();
    const openTodos = todos.filter((t) => t.status === 'open');
    const openPromises = openTodos.filter((t) => t.track === 'promise');
    return buildRoomSnapshot({
      ...this.roomLiveInput(),
      tz: this.tz(),
      now,
      sleeping: this.state.sleeping,
      activity: this.state.activity,
      location: this.state.location,
      weather: this.state.weather,
      currentSegment: live?.currentSegment ?? null,
      journal: readJournal(this.dataDir, 20),
      openTodosCount: openTodos.length,
      openPromisesCount: openPromises.length,
      ...(viewingRoomId ? { viewingRoomId } : {}),
      ...(frameShuffleSeed ? { frameShuffleSeed } : {}),
    });
  }

  /** 记忆面板的服务端方法：只读为主，唯一写操作是撤销合并。 */
  private invokeMemoryPanel(panel: string, method: string, args: unknown[]): Promise<unknown> {
    return withGalleryVisibility(this.cfg().builtinNeighborhoodEnabled === true, () => this.invokeVisiblePanel(panel, method, args));
  }

  private async invokeVisiblePanel(panel: string, method: string, args: unknown[]): Promise<unknown> {
    if (panel !== 'memory' && panel !== 'life') throw new Error(`未知面板：${panel}`);
    const list = Array.isArray(args) ? args : [];
    if (method === 'backup_list') {
      return { backups: listSnapshotBackups(this.dataDir) };
    }
    if (method === 'backup_create') {
      const input = (list[0] as { label?: string; locked?: boolean }) ?? {};
      const backup = createSnapshotBackup(this.dataDir, input.label, { locked: input.locked === true });
      return { ok: true, backup, backups: listSnapshotBackups(this.dataDir) };
    }
    if (method === 'backup_update') {
      const input = (list[0] as { id: string; label?: string; locked?: boolean }) ?? {};
      const backup = updateSnapshotBackup(this.dataDir, input.id, {
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.locked !== undefined ? { locked: input.locked } : {}),
      });
      return { ok: true, backup, backups: listSnapshotBackups(this.dataDir) };
    }
    if (method === 'backup_delete') {
      const result = deleteSnapshotBackup(this.dataDir, (list[0] as { id: string })?.id);
      return { ...result, backups: listSnapshotBackups(this.dataDir) };
    }
    if (method === 'backup_restore') {
      const input = (list[0] as { id: string; autoBackupBeforeRestore?: boolean }) ?? {};
      const result = restoreSnapshotBackup(this.dataDir, input.id, {
        autoBackupBeforeRestore: input.autoBackupBeforeRestore === true,
      });
      clearNearbyCache();
      this.proactiveConfig = readProactiveConfig(this.dataDir);
      this.load();
      this.userModelCache = null;
      return { ...result, backups: listSnapshotBackups(this.dataDir) };
    }
    if (method === 'asset_bundle_export') {
      const modules = (list[0] as { modules: AssetBundleModule[] })?.modules;
      if (this.cfg().builtinDiningEnabled !== true && modules?.includes('dining_custom')) throw new Error('朝暮小灶未开启');
      const bundle = exportAssetBundle(this.dataDir, modules);
      return { ok: true, bundle };
    }
    if (method === 'asset_bundle_import') {
      const input = list[0] as { bundle: unknown; mode?: AssetBundleMode };
      if (this.cfg().builtinDiningEnabled !== true && (input?.bundle as { data?: { dining_custom?: unknown } })?.data?.dining_custom) {
        throw new Error('朝暮小灶未开启');
      }
      return importAssetBundle(this.dataDir, input?.bundle, input?.mode);
    }
    if (method === 'context_preview') {
      const input = this.contextInput(true);
      const { cfg, now, tz } = input;
      const ignoredSet = ignoredModelKeys(this.state.ignoredUserModelKeys);
      const model = deriveUserModel({
        records: this.memoryStore.entries(),
        events: this.memoryStore.eventTimestamps(30, now.getTime()),
        now, tz, maxItems: 8,
      });
      return {
        ...buildContextBreakdown(input),
        lastContextCursor: this.state.lastContextCursor ?? 0,
        ignoredUserModelKeys: [...ignoredSet],
        userModelItems: model.items.map(({ key, kind, text, confidence, source }) => ({
          key, kind, text, confidence, source, ignored: ignoredSet.has(key),
        })),
        configSummary: {
          contextRulesMaxChars: cfg.contextRulesMaxChars,
          selfBeliefsInPrompt: cfg.selfBeliefsInPrompt,
          selfBeliefsOrder: cfg.selfBeliefsOrder,
          recentMemoryInPrompt: cfg.recentMemoryInPrompt,
          memorySnippetChars: cfg.memorySnippetChars,
          journalInPrompt: cfg.journalInPrompt,
          userModelInPrompt: cfg.userModelInPrompt,
          emotionEchoEnabled: cfg.emotionEchoEnabled,
        },
      };
    }
    if (method === 'user_model_toggle_ignore' || method === 'user_model_reset_ignores') {
      const ignoredSet = ignoredModelKeys(this.state.ignoredUserModelKeys);
      if (method === 'user_model_reset_ignores') {
        ignoredSet.clear();
      } else {
        const payload = (list[0] ?? {}) as Record<string, unknown>;
        const key = trimText(payload.key);
        if (!key || typeof payload.ignored !== 'boolean') throw new Error('请提供用户模型条目的键和忽略状态');
        if (payload.ignored) ignoredSet.add(key);
        else ignoredSet.delete(key);
      }
      this.state.ignoredUserModelKeys = [...ignoredSet];
      this.userModelCache = null;
      this.save(true);
      return { ok: true, ignoredUserModelKeys: [...ignoredSet] };
    }
    if (method === 'bond_profile_save') {
      const input = list[0];
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('请提供关系档案');
      const patch = input as BondProfileSave;
      const profile = { ...(this.currentProfile() ?? emptyProfile()), updatedAt: new Date().toISOString() };
      for (const key of ['name', 'relation', 'birthday'] as const) {
        const value = patch[key];
        if (value === undefined) continue;
        if (typeof value !== 'string') throw new Error('称呼、关系和生日须为文本');
        profile[key] = trimText(value, 30);
      }
      if (patch.birthday !== undefined && profile.birthday
        && !isValidDateKey(profile.birthday.length === 5 ? '2000-' + profile.birthday : profile.birthday)) {
        throw new Error('生日请填写有效的 MM-DD 或 YYYY-MM-DD');
      }
      if (patch.notes !== undefined) {
        if (!Array.isArray(patch.notes) || patch.notes.some(note => typeof note !== 'string')) throw new Error('备注须为文本数组');
        profile.notes = [...new Set(patch.notes.map(note => trimText(note, 80)).filter(Boolean))].slice(0, 30);
      }
      const profiles = { ...this.profiles, [this.profileKey()]: profile };
      writeJsonAtomic(join(this.dataDir, PROFILES_FILE), profiles);
      this.profiles = profiles;
      await this.pushContext(true);
      return { ok: true, profile };
    }
    if (method === 'bond_analytics') {
      const range = (list[0] as { range?: BondRange })?.range;
      return buildBondAnalytics({ dataDir: this.dataDir, tz: this.tz(), memoryStore: this.memoryStore, range });
    }
    if (method.startsWith('life_year_book_')) {
      const neighborhoodEnabled = this.cfg().builtinNeighborhoodEnabled === true;
      const input = {
        dataDir: this.dataDir,
        tz: this.tz(),
        memoryStore: this.memoryStore,
        todos: this.life.listUnifiedTodos(),
        neighborhoodEnabled,
      };
      const loadNeighborSummaries = (from: string, to: string) => {
        if (!neighborhoodEnabled || !this.neighborhood) return [];
        const res = this.neighborhood.invoke('neighborhood_memories', { from, to }) as { summaries?: unknown[] };
        return Array.isArray(res?.summaries) ? res.summaries : [];
      };
      const options = (list[0] ?? {}) as YearBookPeriod;
      if (method === 'life_year_book_overview') return buildYearBookOverview(input, options);
      if (method === 'life_year_book_export') {
        const exportOpts = options as YearBookExport;
        const book = buildYearBookOverview(input, exportOpts);
        const includeNeighborhood = neighborhoodEnabled
          && (typeof exportOpts.includeNeighborhood === 'boolean'
            ? exportOpts.includeNeighborhood
            : book.includeNeighborhoodInExport === true);
        const neighborhoodSummaries = includeNeighborhood ? loadNeighborSummaries(book.from, book.to) : [];
        return exportYearBook(
          this.dataDir,
          book,
          { ...exportOpts, includeNeighborhood },
          {
            neighborhoodSummaries: neighborhoodSummaries as never,
            petName: exportOpts.petName || this.resolvedDisplayName(),
          },
        );
      }
      const patch = (list[0] ?? {}) as YearBookSave & {
        prompt?: string;
        ownerNote?: string;
        selectedMilestoneIds?: string[];
      };
      const book = buildYearBookOverview(input, yearBookPeriod(patch.key));
      const cardId = 'yearbook:' + book.key;
      if (method === 'life_year_book_save') {
        const notes = saveYearBook(this.dataDir, book, patch, neighborhoodEnabled);
        // 若纪念墙已存在对应年鉴卡，双向同步标题与主人寄语（绝不覆盖她的回信与时间线）。
        if (readMilestones(this.dataDir).some(c => c.id === cardId)) {
          upsertMilestone(this.dataDir, { id: cardId, title: notes.title, date: book.to, userNote: notes.ownerNote });
        }
        return { ok: true, notes };
      }
      if (method === 'life_year_book_invite_preview' || method === 'life_year_book_invite') {
        const mergedInviteConfig = normalizeYearBookInviteConfig({
          ...book.inviteConfig,
          ...patch.inviteConfig,
          ...(typeof patch.includeNeighborhoodInInvite === 'boolean'
            ? { includeNeighborhood: patch.includeNeighborhoodInInvite }
            : patch.inviteConfig?.includeNeighborhood !== undefined
              ? { includeNeighborhood: patch.inviteConfig.includeNeighborhood }
              : { includeNeighborhood: book.includeNeighborhoodInInvite === true }),
        });
        const wantNeighborhood = neighborhoodEnabled && mergedInviteConfig.includeNeighborhood;
        const neighborhoodSummaries = wantNeighborhood ? loadNeighborSummaries(book.from, book.to) : [];
        const text = buildYearBookInviteText({
          book,
          cardId,
          prompt: patch.prompt,
          config: mergedInviteConfig,
          ownerNote: patch.ownerNote,
          selectedMilestoneIds: patch.selectedMilestoneIds,
          neighborhoodEnabled,
          neighborhoodSummaries: neighborhoodSummaries as never,
        });
        if (method === 'life_year_book_invite_preview') {
          return { text, defaultConfig: DEFAULT_YEARBOOK_INVITE_CONFIG };
        }
        if (!this.cfg().lifeEngineEnabled) throw new Error('请先开启生活引擎，以便她使用纪念卡片工具回信');
        const effectiveOwnerNote = patch.ownerNote !== undefined ? patch.ownerNote.trim() : book.ownerNote;
        const existingCard = readMilestones(this.dataDir).find(c => c.id === cardId);
        if (!existingCard) {
          upsertMilestone(this.dataDir, {
            id: cardId,
            title: book.title,
            date: book.to,
            kind: 'moment',
            theme: 'plum',
            userNote: effectiveOwnerNote,
          });
        } else if (effectiveOwnerNote && existingCard.userNote !== effectiveOwnerNote) {
          upsertMilestone(this.dataDir, { id: cardId, title: book.title, date: book.to, userNote: effectiveOwnerNote });
        }
        const invitedAt = Date.now();
        const delivered = await this.pushInternalEvent('companion.life.yearbook', text, { key: book.key, cardId, stats: book.stats });
        return { ok: delivered, delivered, cardId, invitedAt };
      }
    }
    if (method.startsWith('focus_')) return this.focusPanel(method, list[0]);
    if (method === 'journal_update') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const ts = trimText(payload.ts, 64);
      const text = trimText(payload.text, Math.max(this.journalMaxChars(), 4000));
      const kind = payload.kind !== undefined ? trimText(payload.kind, 10) : undefined;
      if (!ts) throw new Error('缺少手记时间戳 ts');
      if (!text) throw new Error('手记正文不能为空');
      const updated = updateJournal(this.dataDir, { ts, text, ...(kind ? { kind } : {}) });
      if (!updated) throw new Error('未找到对应的手记');
      this.mind('action', `面板修订手记（${updated.kind}）：${updated.text.slice(0, 50)}`);
      return { entry: updated };
    }
    if (method.startsWith('journal_comment')) return this.journalNotesPanel(method, (list[0] ?? {}) as Record<string, unknown>);
    if (method === 'letters_list' || method.startsWith('letter_')) {
      return this.lettersPanel(method, (list[0] ?? {}) as Record<string, unknown>);
    }
    if (method.startsWith('dining_') || method === 'outing_dining_bite') return this.handleDiningPanelMethod(method, list);
    if (method.startsWith('outing_')) return this.handleOutingPanelMethod(method, list);
    const lifeHandled = await this.life.handleWebUiCall(method, list);
    if (lifeHandled !== undefined) return lifeHandled;
    const studioHandled = await this.handleStudioPanelMethod(method, list);
    if (studioHandled !== undefined) return studioHandled;
    const store = this.memoryStore;
    if (method === 'overview') {
      const stats = store.stats();
      const records = store.entries();
      const activeRecords = records.filter((record) => !record.archived && record.reviewStatus === 'approved');
      return {
        records: stats.records,
        events: stats.events,
        byKind: stats.byKind,
        byScope: stats.byScope,
        archived: records.filter((record) => record.archived).length,
        merged: records.filter((record) => record.details?.merged === true).length,
        musing: activeRecords.filter((record) => record.tags.includes('musing')).length,
        feelings: activeRecords.filter((record) => Boolean(record.details?.howIFelt?.trim())).length,
        userEmotions: activeRecords.filter((record) => Boolean(record.details?.userEmotion?.label)).length,
        rules: records.filter((record) => record.kind === 'rule' && !record.archived).length,
        people: records.filter((record) => record.kind === 'person' && !record.archived).length,
        threads: store.openThreads(0).length,
        quarantine: store.listQuarantine().length,
        lastConsolidateDay: this.state.lastConsolidateDay,
        lastMergeDay: this.state.lastMergeDay,
        lastReflectWeek: this.state.lastReflectWeek,
        surfacedMemories: Object.keys(this.state.surfacedMemories ?? {}).length,
        surfacedReviews: Object.keys(this.state.surfacedReviews ?? {}).length,
        bytes: store.fileInfo().bytes,
        error: store.error ? this.safeError(store.error) : null,
        mood: Math.round(this.state.mood),
        energy: Math.round(this.state.energy),
        activity: this.state.activity,
        sleeping: this.state.sleeping,
        proactiveToday: this.countToday(),
        proactiveCap: this.cfg().proactiveDailyCap,
        musingToday: this.state.musingDay === localParts(new Date(), this.tz()).date ? this.state.musingCount : 0,
        musingCap: Number.isFinite(this.cfg().musingDailyCap) ? this.cfg().musingDailyCap : 2,
        nextProactiveDue: this.state.proactiveDueAt,
        nextProactiveDueText: '等待触发',
        cognitionMode: this.cfg().cognitionMode,
        cognitionIntervalMin: this.cfg().cognitionIntervalMin,
        cognitionContactMode: this.cfg().cognitionContactMode ?? 'hold',
        cognitionUnanswered: this.state.cognitionUnanswered ?? 0,
        pendingIntentions: (this.state.intentions ?? []).filter((intention) => intention.status === 'pending').length,
        mindLogLevel: this.cfg().mindLogLevel ?? 'summary',
      };
    }
    if (method === 'rename') {
      const raw = typeof list[0] === 'string' ? list[0].replace(/\s+/g, ' ').trim().slice(0, 20) : '';
      this.ctx.persist({ displayName: raw });
      this.save(true);
      return { name: this.resolvedDisplayName(), customName: raw };
    }
    if (method === 'dashboard') {
      this.refreshState();
      const now = new Date();
      const p = localParts(now, this.tz());
      const dayStart = startOfLocalDayMs(now, this.tz());
      const stats = store.stats();
      const records = store.entries();
      const person = store.people()[0];
      const profile = this.currentProfile();
      const journal = readJournal(this.dataDir, Number.MAX_SAFE_INTEGER);
      const mind = this.mindLog.tail(80)
        .filter((event) => Date.parse(event.ts) >= dayStart)
        .map((event) => ({ ...this.mindEventForPanel(event), at: event.ts, text: event.summary }));
      const timeline = [
        ...this.state.agenda.map((item) => ({
          at: `${p.date}T${item.time}:00`, kind: 'agenda', text: `${item.title} · ${item.place}`,
        })),
        ...mind.map((event) => ({ at: event.at, kind: event.type, text: event.text })),
        ...journal.map((entry) => ({
          at: entry.ts, kind: 'journal', text: `${entry.kind}：${entry.text}`,
        })),
      ]
        .filter((item) => Number.isFinite(Date.parse(item.at)))
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
        .slice(-120);

      const nowMs = now.getTime();
      let earliest = records.reduce((min, record) =>
        earlierEntry(min, record.createdAt || record.ts, nowMs), Infinity);
      const latestJournal = journal.reduce<typeof journal[number] | null>((latest, cur) => {
        earliest = earlierEntry(earliest, cur.ts, nowMs);
        if (!latest || !Number.isFinite(Date.parse(latest.ts))) return cur;
        return Date.parse(cur.ts) >= Date.parse(latest.ts) ? cur : latest;
      }, null);
      const cards = readMilestones(this.dataDir);
      const span = companionSpan(p.date, this.tz(), earliest, cards);
      const promises = store.openThreads(0);
      const todos = readLocalTodos(this.dataDir).filter(t => t.status === 'open');
      const mail = this.cfg().builtinLettersEnabled === true ? roomLetterSummary(this.dataDir, nowMs) : null;
      const weather = this.state.weather && resolveWeatherKind(this.state.weather);
      const lifeNow = this.life.getTodayDashboardLive(now);
      const model = deriveUserModel({
        records,
        events: this.memoryStore.eventTimestamps(30, now.getTime()),
        now,
        tz: this.tz(),
        maxItems: 8,
      });
      const musingToday = this.state.musingDay === p.date ? this.state.musingCount : 0;

      return {
        name: this.resolvedDisplayName(),
        customName: trimText(this.cfg().displayName, 20),
        ...span,
        todayTodos: todos.filter(t => (t.dueDate || extractDueDate(t.dueText)) === p.date).length,
        todayPromises: promises.filter(t => extractDueDate(t.details?.due) === p.date).length,
        journal,
        now: {
          timeZone: this.tz(),
          weatherText: weather ? [weather.city, weather.text, weather.temp != null ? `${weather.temp}°C` : ''].filter(Boolean).join(' ') : undefined,
          date: p.date, weekday: p.weekday, time: `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`,
          mood: Math.round(this.state.mood), moodLabel: moodLabel(this.state.mood), energy: Math.round(this.state.energy),
          activity: this.state.activity, location: this.state.location, sleeping: this.state.sleeping,
        },
        agenda: this.state.agenda.map((item) => ({ ...item })),
        profile: profile ? {
          name: profile.name, relation: profile.relation, birthday: profile.birthday, notes: [...profile.notes],
          updatedAt: profile.updatedAt,
        } : null,
        counts: {
          proactiveToday: this.countToday(), proactiveCap: this.cfg().proactiveDailyCap,
          musingToday, musingCap: Number.isFinite(this.cfg().musingDailyCap) ? this.cfg().musingDailyCap : 2,
          unanswered: this.state.cognitionUnanswered ?? 0,
        },
        relationship: {
          name: profile?.name || person?.details?.aliases?.[0] || '',
          relation: profile?.relation || person?.details?.relationLabel || '',
          birthday: profile?.birthday || '',
          closeness: typeof person?.details?.closeness === 'number' ? person.details.closeness : 0.5,
          daysTogether: span.companionDays || null,
          memories: stats.records,
          promises: promises.length,
          surfaced: Object.keys(this.state.surfacedMemories ?? {}).length,
          latestJournal: latestJournal?.text ?? '',
          notes: profile?.notes ?? [],
        },
        model: model.items.map((item) => ({
          key: item.key, kind: item.kind, text: item.text, confidence: item.confidence,
          evidence: item.evidenceRefs.length, evidenceRefs: item.evidenceRefs,
          evidenceRecords: item.evidenceRefs.flatMap((id) => {
            const record = store.read(id);
            return record ? [{
              id: record.id, kind: record.kind, date: formatLocal(record.ts, this.tz()).slice(0, 10), text: record.text,
            }] : [];
          }),
          ...('scope' in item && { scope: item.scope }),
        })),
        decision: this.state.lastProactiveDecision ?? null,
        lifeNow,
        focusNow: focusNow(readFocusState(this.dataDir).active, now.getTime()),
        upcomingMilestones: listUpcomingMilestones(cards, p.date, 30),
        journalConfig: this.life.getJournalConfig(),
        lettersUnreadCount: mail ? mail.unreadCount + mail.dueCapsuleCount : 0,
        dueCapsules: mail?.dueCapsuleCount ?? 0,
        builtins: {
          letters: this.cfg().builtinLettersEnabled === true,
          dining: this.cfg().builtinDiningEnabled === true,
          outing: this.cfg().builtinOutingEnabled === true,
          outingNearby: this.cfg().builtinOutingEnabled === true && this.cfg().outingNearbyEnabled === true,
          wardrobe: this.cfg().builtinWardrobeEnabled === true,
          imggen: this.cfg().builtinImggenEnabled === true,
          room: this.cfg().builtinRoomEnabled === true,
          room3d: this.cfg().room3dEnabled !== false,
          room3dInNow: this.cfg().room3dInNow === true,
          roomShowInNow: this.cfg().roomShowInNow !== false,
          neighborhood: this.cfg().builtinNeighborhoodEnabled === true,
        },
        diningNow: this.cfg().builtinDiningEnabled === true
          ? readDiningNow(this.dataDir, this.cfg().builtinNeighborhoodEnabled === true)
          : undefined,
        diningNowDetail: this.cfg().builtinDiningEnabled === true ? (() => {
          const s = readActiveDiningSession(this.dataDir);
          const pantry = readPantry(this.dataDir);
          const nowMs = now.getTime();
          const nbOn = this.cfg().builtinNeighborhoodEnabled === true;
          const forOwner = availableLeftovers(pantry, nowMs, false, nbOn).length;
          const forCompanion = availableLeftovers(pantry, nowMs, true, nbOn).length;
          if (!s && !forOwner && !forCompanion) return null;
          return {
            stage: s?.stage ?? null,
            dishes: s ? s.dishes.map(d => d.name) : [],
            companion: s?.companion || undefined,
            leftoversForOwner: forOwner,
            leftoversForCompanion: forCompanion,
          };
        })() : null,
        outingNow: this.cfg().builtinOutingEnabled === true ? (() => {
          const s = readOutingState(this.dataDir).session;
          if (!s) return null;
          return {
            placeName: s.placeName,
            spot: s.currentSpot || s.visited.at(-1)?.spot || undefined,
            companion: s.companion || undefined,
            isMarket: s.place.usage === 'market',
          };
        })() : null,
        wardrobeNow: this.cfg().builtinWardrobeEnabled ? readWardrobeState(this.dataDir) : null,
        roomSpotLabels: this.cfg().builtinRoomEnabled ? collectRoomSpotLabels(readRoomState(this.dataDir)) : undefined,
        roomPoseLabels: collectRoomPoseLabels(this.dataDir),
        roomUnreadNotesCount: this.cfg().builtinRoomEnabled
          ? countUnreadCompanionNotes(readRoomState(this.dataDir), this.cfg().builtinNeighborhoodEnabled === true)
          : 0,
        roomLive: this.cfg().builtinRoomEnabled && this.cfg().roomShowInNow === false
          ? buildRoomLive(this.roomLiveInput(), now.getTime())
          : undefined,
        roomPreview: this.cfg().builtinRoomEnabled && this.cfg().roomShowInNow !== false
          ? buildRoomNowPreview({
              ...this.roomLiveInput(),
              tz: this.tz(),
              now,
              sleeping: this.state.sleeping,
              activity: this.state.activity,
              location: this.state.location,
              weather: this.state.weather,
              currentSegment: lifeNow?.currentSegment ?? null,
              journal,
              openTodosCount: todos.length,
              openPromisesCount: promises.length,
            })
          : null,
        timeline,
        mind: mind.slice(-8),
        memory: {
          records: stats.records, events: stats.events, threads: promises.length,
          rules: store.rules(100).length, people: store.people().length,
          archived: records.filter((record) => record.archived).length,
          merged: records.filter((record) => record.details?.merged === true).length,
          bytes: store.fileInfo().bytes,
        },
      };
    }
    if (method === 'constellation') {
      const now = Date.now();
      const all = store.entries().filter((record) => record.reviewStatus === 'approved' && !record.archived);
      const coreKinds = new Set(['rule', 'person', 'self', 'thread']);
      const core = all.filter((record) => coreKinds.has(record.kind));
      const rest = all
        .filter((record) => !coreKinds.has(record.kind))
        .sort((a, b) => {
          const score = (record: MemoryRecord) => record.importance * 2
            + Math.max(0, 1 - (now - Date.parse(record.ts)) / (30 * 86_400_000));
          return score(b) - score(a);
        });
      const picked = [...core, ...rest].slice(0, 260);
      const nodes = picked.map((record) => ({
        id: record.id,
        kind: record.kind,
        text: record.text,
        ts: record.ts,
        date: formatLocal(record.ts, this.tz()).slice(0, 10),
        importance: record.importance,
        confidence: record.confidence,
        scope: record.scope,
        tags: record.tags.slice(0, 4),
        evidence: (record.details?.evidence ?? record.details?.evidenceRefs ?? []).slice(0, 3),
        subjectKey: record.subjectKey ?? '',
      }));
      const byId = new Map(nodes.map((node) => [node.id, node]));
      const edges: Array<{ a: string; b: string; type: string }> = [];
      const seen = new Set<string>();
      const addEdge = (a: string, b: string, type: string) => {
        if (a === b || !byId.has(a) || !byId.has(b)) return;
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (seen.has(key)) return;
        seen.add(key);
        if (edges.length < 700) edges.push({ a, b, type });
      };
      const bySubject = new Map<string, string[]>();
      const byTag = new Map<string, string[]>();
      for (const node of nodes) {
        if (node.subjectKey) bySubject.set(node.subjectKey, [...(bySubject.get(node.subjectKey) ?? []), node.id]);
        for (const tag of node.tags) {
          if (['legacy-chat', 'recap', 'musing', 'thought', 'handoff-summary'].includes(tag)) continue;
          byTag.set(tag, [...(byTag.get(tag) ?? []), node.id]);
        }
      }
      for (const ids of bySubject.values()) {
        for (let index = 1; index < ids.length; index += 1) addEdge(ids[0], ids[index], 'subject');
      }
      for (const ids of byTag.values()) {
        if (ids.length < 2 || ids.length > 6) continue;
        for (let index = 1; index < ids.length; index += 1) addEdge(ids[0], ids[index], 'tag');
      }
      // 同一天、同一会话里的记忆本来就是一段经历：给星图一层淡淡的“同日”连线。
      const byDay = new Map<string, string[]>();
      for (const node of nodes) {
        const key = `${node.scope}|${node.date}`;
        byDay.set(key, [...(byDay.get(key) ?? []), node.id]);
      }
      for (const ids of byDay.values()) {
        if (ids.length < 2 || ids.length > 8) continue;
        for (let index = 1; index < ids.length; index += 1) addEdge(ids[0], ids[index], 'day');
      }
      for (const record of picked) {
        const threadId = typeof record.details?.threadId === 'string' ? record.details.threadId : '';
        if (threadId) addEdge(record.id, threadId, 'thread');
        const personId = typeof record.details?.personId === 'string' ? record.details.personId : '';
        if (personId) addEdge(record.id, personId, 'person');
      }
      return { nodes, edges, total: all.length, shown: nodes.length, generatedAt: new Date().toISOString() };
    }
    if (method === 'search') {
      const query = typeof list[0] === 'string' ? list[0].trim() : '';
      if (!query) throw new Error('search 需要关键词');
      const scope = typeof list[1] === 'string' ? list[1].trim() : '';
      const limit = Math.min(50, Math.max(1, Number(list[2]) || 20));
      const records = new Map(store.entries().map((record) => [record.id, record]));
      const hits = store.search(query, {
        limit,
        scope: scope === '*' ? undefined : (scope || this.activeScope()),
        includeArchived: false,
        kinds: MEMORY_KINDS,
      });
      return {
        hits: hits.map((hit) => {
          const record = hit.id ? records.get(hit.id) : undefined;
          return {
            id: hit.id,
            kind: hit.kind,
            scope: hit.scope,
            ts: hit.ts,
            date: formatLocal(hit.ts, this.tz()).slice(0, 10),
            score: hit.score,
            text: hit.text,
            snippet: hit.snippet,
            importance: record?.importance ?? 0.45,
            tags: record?.tags ?? [],
            details: record?.details ?? {},
            evidence: record?.details?.evidence ?? [],
          };
        }),
      };
    }
    if (method === 'merges') {
      const rows = store.entries()
        .filter((record) => record.details?.merged === true)
        .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
        .slice(0, 50)
        .map((record) => ({
          id: record.id,
        text: record.text,
          ts: record.ts,
          date: formatLocal(record.ts, this.tz()).slice(0, 10),
          scope: record.scope,
          count: record.details?.mergedCount ?? 0,
          from: record.details?.mergedFrom ?? [],
        }));
      return { merges: rows };
    }
    if (method === 'recent') {
      const rows = store.entries()
        .filter((record) => record.reviewStatus === 'approved' && !record.archived
          && !record.tags.includes('legacy-chat') && !record.tags.includes('recap'))
        .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
        .slice(0, 12)
        .map((record) => {
          const userEmotion = record.details?.userEmotion?.label
            ?? (record.kind === 'episode' ? detectEmotion(record.text)?.label : undefined)
            ?? (record.tags.includes('musing') ? '走神' : '未标注');
          return {
            id: record.id,
            kind: record.kind,
            scope: record.scope,
            ts: record.ts,
            date: formatLocal(record.ts, this.tz()).slice(0, 10),
            importance: record.importance,
            text: record.text,
            // 兼容旧客户端：emotion 现在专指“对方（用户）的情绪”。
            emotion: userEmotion,
            userEmotion,
            howIFelt: record.details?.howIFelt ?? '未记录',
            musing: record.tags.includes('musing'),
            tags: record.tags,
            archived: record.archived,
            status: record.details?.status,
            due: record.details?.due,
            details: record.details ?? {},
          };
        });
      return { recent: rows };
    }
    if (method === 'records') {
      const offset = Math.max(0, Math.floor(Number(list[1]) || 0));
      const limit = Math.min(500, Math.max(1, Math.floor(Number(list[0]) || 120)));
      const filter = typeof list[2] === 'string' ? list[2] : 'all';
      const includeArchived = list[3] === true;
      const all = store.entries()
        .filter((record) => {
          if (record.reviewStatus !== 'approved' || (!includeArchived && record.archived)) return false;
          if (filter === 'musing') return record.tags.includes('musing');
          if (filter === 'pinned') return record.details?.pinned === true;
          if (filter === 'felt') return Boolean(record.details?.howIFelt?.trim());
          if (filter === 'user-emotion') return Boolean(record.details?.userEmotion?.label || record.details?.userEmotion?.cause);
          if (filter === 'promises') return record.kind === 'thread' && !['done', 'dropped'].includes(record.details?.status ?? 'open');
          if (filter === 'all') return true;
          return record.kind === filter;
        })
        .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
      const records = all.slice(offset, offset + limit).map((record) => ({
        id: record.id,
        kind: record.kind,
        scope: record.scope,
        ts: record.ts,
        date: formatLocal(record.ts, this.tz()).slice(0, 10),
        text: record.text,
        importance: record.importance,
        confidence: record.confidence,
        source: record.source,
        tags: record.tags,
        archived: record.archived,
        details: record.details ?? {},
      }));
      return { records, total: all.length, offset, hasMore: offset + records.length < all.length };
    }
    if (method === 'mind') {
      const limit = Math.min(500, Math.max(1, Number(list[0]) || 80));
      const type = typeof list[1] === 'string' && list[1] ? list[1] : undefined;
      // 兼容 0.4.0 把“没开口”也记成 proactive 的旧日志：按 summary 归到 gate 筛选。
      const events = type === 'gate'
        ? [...this.mindLog.tail(limit, 'gate'), ...this.mindLog.tail(limit, 'proactive')
          .filter((event) => event.summary.startsWith('没开口：'))]
          .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
          .slice(0, limit)
        : this.mindLog.tail(limit, type);
      return {
        events: events.map((event) => ({
          ...this.mindEventForPanel(event),
          time: formatLocal(event.ts, this.tz()).slice(11, 19),
        })),
      };
    }
    if (method === 'proactive_overview') {
      return this.buildProactiveOverview();
    }
    if (method === 'proactive_save_settings') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as {
        settings?: Record<string, unknown>;
        config?: unknown;
      };
      if (payload.settings && typeof payload.settings === 'object') {
        this.applyProactiveSettingPatch(payload.settings);
      }
      if (payload.config !== undefined) {
        this.proactiveConfig = writeProactiveConfig(this.dataDir, payload.config as ProactiveConfig);
      }
      return { ok: true, overview: this.buildProactiveOverview() };
    }
    if (method === 'proactive_preview') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as {
        group?: string;
        customRuleId?: string;
        customReason?: string;
      };
      return this.previewProactiveWake(payload);
    }
    if (method === 'proactive_test_send') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as {
        group?: string;
        customRuleId?: string;
        customReason?: string;
      };
      return await this.sendManualProactiveWake(payload);
    }
    if (method === 'unmerge') {
      const id = typeof list[0] === 'string' ? list[0].trim() : '';
      if (!id) throw new Error('unmerge 需要 id');
      const found = store.entries().some((record) => record.id === id && record.details?.merged === true);
      const restored = store.unmerge(id);
      if (restored) {
        this.userModelCache = null;
        this.mind('memory', `撤销合并，恢复 ${restored} 条原文`, { memoryId: id });
      }
      return { found, restored, overview: await this.invokeMemoryPanel('memory', 'overview', []) };
    }
    if (method === 'memory_create') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const text = trimText(payload.text, 600);
      if (!text) throw new Error('记忆正文不能为空');
      const kind = (MEMORY_KINDS.includes(payload.kind as MemoryKind) ? payload.kind : 'episode') as MemoryKind;
      const tags = Array.isArray(payload.tags)
        ? payload.tags.map((t) => trimText(t, 20)).filter(Boolean)
        : typeof payload.tags === 'string'
          ? payload.tags.split(/[,，\s]+/).map((t) => t.trim()).filter(Boolean)
          : [];
      const rawDate = typeof payload.date === 'string' ? payload.date.trim() : '';
      const ts = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? `${rawDate}T12:00:00.000Z` : undefined;
      const details: Record<string, unknown> = {};
      if (typeof payload.howIFelt === 'string' && payload.howIFelt.trim()) {
        details.howIFelt = trimText(payload.howIFelt, 200);
      }
      if (payload.pinned === true || kind === 'rule') {
        details.pinned = true;
      }
      if (kind === 'thread') {
        details.what = text.slice(0, 140);
        details.status = 'open';
      }
      const res = store.add({
        kind,
        text,
        ts,
        scope: this.activeScope(),
        importance: typeof payload.importance === 'number' ? payload.importance : (kind === 'rule' ? 0.9 : 0.7),
        confidence: 0.95,
        source: 'manual',
        tags,
        details: Object.keys(details).length ? (details as never) : undefined,
      });
      if (!res.added) throw new Error('已有相同或高度相似的记忆，无需重复添加');
      this.userModelCache = null;
      this.mind('memory', `面板手动记入 ${kind}：${text.slice(0, 50)}`, { memoryId: res.id, kind });
      return { id: res.id, record: store.read(res.id) ?? null, overview: await this.invokeMemoryPanel('memory', 'overview', []) };
    }
    if (method === 'memory_update') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const id = typeof payload.id === 'string' ? payload.id.trim() : '';
      if (!id) throw new Error('缺少记忆 ID');
      const tags = Array.isArray(payload.tags)
        ? payload.tags.map((t) => trimText(t, 20)).filter(Boolean)
        : typeof payload.tags === 'string'
          ? payload.tags.split(/[,，\s]+/).map((t) => t.trim()).filter(Boolean)
          : undefined;
      const updated = store.updateRecord(id, {
        ...(typeof payload.text === 'string' ? { text: payload.text } : {}),
        ...(MEMORY_KINDS.includes(payload.kind as MemoryKind) ? { kind: payload.kind as MemoryKind } : {}),
        ...(typeof payload.date === 'string' && payload.date.trim() ? { ts: payload.date.trim() } : {}),
        ...(typeof payload.importance === 'number' ? { importance: payload.importance } : {}),
        ...(tags !== undefined ? { tags } : {}),
        ...(payload.howIFelt !== undefined ? { howIFelt: String(payload.howIFelt ?? '') } : {}),
        ...(typeof payload.pinned === 'boolean' ? { pinned: payload.pinned } : {}),
        ...(typeof payload.archived === 'boolean' ? { archived: payload.archived } : {}),
      });
      if (!updated) throw new Error('未找到对应记忆');
      this.userModelCache = null;
      this.mind('memory', `面板修订记忆：${updated.text.slice(0, 50)}`, { memoryId: updated.id });
      return { record: updated, overview: await this.invokeMemoryPanel('memory', 'overview', []) };
    }
    if (method === 'memory_toggle_pin') {
      const id = typeof list[0] === 'string' ? list[0].trim() : '';
      const pinned = list[1] === true;
      if (!id) throw new Error('缺少记忆 ID');
      const updated = store.setPinned(id, pinned);
      if (!updated) throw new Error('未找到对应记忆');
      this.userModelCache = null;
      this.mind('memory', `${pinned ? '锁定' : '取消锁定'}记忆：${updated.text.slice(0, 40)}`, { memoryId: updated.id });
      return { record: updated, overview: await this.invokeMemoryPanel('memory', 'overview', []) };
    }
    if (method === 'memory_toggle_archive') {
      const id = typeof list[0] === 'string' ? list[0].trim() : '';
      const archived = list[1] === true;
      if (!id) throw new Error('缺少记忆 ID');
      const updated = store.setArchived(id, archived);
      if (!updated) throw new Error('未找到对应记忆');
      this.userModelCache = null;
      this.mind('memory', `${archived ? '归档' : '恢复'}记忆：${updated.text.slice(0, 40)}`, { memoryId: updated.id });
      return { record: updated, overview: await this.invokeMemoryPanel('memory', 'overview', []) };
    }
    if (method === 'memory_delete') {
      const id = typeof list[0] === 'string' ? list[0].trim() : '';
      if (!id) throw new Error('缺少记忆 ID');
      const removed = store.removeIds([id]);
      if (removed) {
        this.userModelCache = null;
        this.mind('memory', `面板删除 1 条记忆`, { memoryId: id });
      }
      return { removed, overview: await this.invokeMemoryPanel('memory', 'overview', []) };
    }
    if (method === 'memory_health') {
      return analyzeMemoryHealth(store.entries(), {
        tz: this.tz(),
        strengthOf: (record, nowMs) => store.strengthOf(record, nowMs),
      });
    }
    if (method === 'memory_thread_status') {
      const id = typeof list[0] === 'string' ? list[0].trim() : '';
      const rawStatus = typeof list[1] === 'string' ? list[1].trim() : '';
      if (!id) throw new Error('缺少约定 ID');
      if (rawStatus !== 'done' && rawStatus !== 'dropped' && rawStatus !== 'open') {
        throw new Error('约定状态仅支持 done / dropped / open');
      }
      const ok = store.updateThread(id, { status: rawStatus });
      if (!ok) throw new Error('未找到对应约定记录');
      this.userModelCache = null;
      this.mind('memory', `面板更新约定状态为 ${rawStatus}`, { memoryId: id });
      return { ok: true, overview: await this.invokeMemoryPanel('memory', 'overview', []) };
    }
    throw new Error(`未知方法：${method}`);
  }

  async start(host: WorldHost): Promise<void> {
    this.host = host;
    this.lastUserCursor = null;
    this.lastUserAt = null;
    this.stopped = false;
    ensureDir(this.dataDir);
    host.log.info('[companion] 启动', { dataDir: this.dataDir, tz: this.tz() });
    const latestCursor = typeof host.store?.latestCursor === 'function' ? Number(host.store.latestCursor()) || 0 : 0;
    this.lastSinglePetSpeechCursor = latestCursor;
    const savedCursor = Number(this.state.lastContextCursor) || 0;
    // 若事件存储游标回退（例如清空重建会话），作废旧指纹以便重新投递首份上下文。
    const canReuseContextSig = Boolean(this.state.lastContextSig)
      && (savedCursor <= 0 || latestCursor >= savedCursor);
    if (!canReuseContextSig && this.state.lastContextSig) {
      this.state.lastContextSig = '';
      this.state.lastContextTransient = '';
      this.state.lastContextCursor = 0;
    }
    this.prevContextSnapshot = null;
    this.snapshot = new SnapshotPusher({
      push: async (text) => {
        const pushed = await this.push('companion.context', text, 'piggyback');
        this.lastContextDelivered = pushed?.delivered === true;
        this.lastContextPushedCursor = pushed?.cursor ?? 0;
        // archive-only 也返回 cursor，避免隐藏世界里每 60s 重推同一条 context。
        return pushed ? pushed.cursor : null;
      },
      withdraw: async (cursor) => {
        try {
          return (await host.withdrawPending?.(cursor)) === true;
        } catch {
          return false;
        }
      },
    }, canReuseContextSig ? {
      sig: this.state.lastContextSig,
      transient: this.state.lastContextTransient,
    } : undefined);
    this.tickPromise = this.tick(true);
    await this.tickPromise;
    this.tickPromise = null;
    this.save(true);
    if (this.cfg().builtinNeighborhoodEnabled === true) {
      try {
        const { NeighborhoodRuntime } = await import('./neighborhood/runtime.ts');
        const { createPantryBridge } = await import('./dining/fridge-bridge.ts');
        const runtime: NeighborhoodRuntime = new NeighborhoodRuntime({
          pantry: createPantryBridge(this.dataDir, () =>
            this.cfg().builtinDiningEnabled === true && this.cfg().builtinNeighborhoodEnabled === true),
          timezone: () => this.tz(),
          weather: () => this.state.weather,
          diningEnabled: () => this.cfg().builtinDiningEnabled === true,
          diningCookPace: () => this.cfg().diningCookPace,
          outingEnabled: () => this.cfg().builtinOutingEnabled === true,
          lifeEngineEnabled: () => this.cfg().lifeEngineEnabled === true,
          ownerAliases: () => [...new Set([this.currentProfile()?.name, ...(this.memoryStore.people()[0]?.details?.aliases ?? [])]
            .map(name => name?.trim()).filter((name): name is string => !!name))],
          singleActivityConflict: kind => {
            if (kind === 'dining' && this.cfg().builtinDiningEnabled === true && readActiveDiningSession(this.dataDir)) {
              return '正在进行单宠小灶聚餐，请先收桌后再开启多宠聚餐。';
            }
            if (kind === 'outing' && this.cfg().builtinOutingEnabled === true && readOutingState(this.dataDir).session) {
              return '正在进行单宠城中漫游，请先回家后再开启多宠同游。';
            }
            return undefined;
          },
          getScheduleLinkage: () => {
            const enabled = this.cfg().lifeEngineEnabled === true;
            const caps = readCapabilities(this.dataDir);
            const slotEnabled = caps.slots.some(s => s.slot === 'neighborhood' && s.provider === 'builtin' && s.triggerStages.includes('free'));
            const live = this.life.getTodayDashboardLive();
            const current = live?.currentSegment;
            const behavior = classifyPlanItem(current, caps.categories);
            const date = live?.date ?? localParts(new Date(), this.tz()).date;
            const count = enabled && slotEnabled ? runtime.plans.activeOn(date).length : 0;
            const appointmentsHint = count ? `今日有 ${count} 项共同约定，可用 plan_list 核对。` : '';
            const summary = !enabled ? '日程引擎未开启' : !slotEnabled ? '邻里自由时间槽位未开启'
              : current ? `${current.start}–${current.end} ${current.activity}（${current.category}）` : '当前没有日程安排';
            return {
              nextInMinutes: live?.nextSegment ? ((hmToMinutes(live.nextSegment.start) ?? 1440)
                - localParts(new Date(), this.tz()).minutes + 1440) % 1440 : undefined,
              enabled, slotEnabled, summary: [summary, appointmentsHint].filter(Boolean).join('，'),
              currentCategory: current?.category, currentBusyOrSleep: behavior === 'busy' || behavior === 'asleep', appointmentsHint,
            };
          },
          quiet: () => inWindow(localParts(new Date(), this.tz()).minutes, this.cfg().quietStart, this.cfg().quietEnd),
          sleeping: () => this.state.sleeping === true,
          lastUser: () => this.probeLastUser(Date.now()),
          privateDir: this.dataDir, sharedDir: this.cfg().neighborhoodSharedDir || '',
          hostDataDir: typeof this.ctx.dataDir === 'string' && this.ctx.dataDir ? this.ctx.dataDir : undefined,
          petSayScripts: () => this.neighborhoodPetSayScripts(),
          displayName: this.resolvedDisplayName(), host,
          onMessage: room => {
            const scene = room.binding?.kind === 'dining' ? '共厨现场' : room.binding ? '同游现场' : '邻里客厅';
            const at = Math.min(room.messages.at(-1)?.sentAt ?? 0, Date.now());
            if (at > (this.recentNeighborhood?.at ?? 0)) this.recentNeighborhood = { scene, at, roomId: room.roomId };
          },
          onActivityEnded: ({ kind, activityId }) => {
            const result = runtime[kind].entry(activityId)?.publicResult;
            const final = result && {
              companion: result.participants.filter(p => p.status === 'joined').map(p => p.displayName).join('、'),
              ...('dishes' in result ? { dishes: result.dishes.map(d => d.name) } : { placeName: result.place.name }),
            };
            void this.life.flushDeferredNeighborhoodSegment(kind, activityId, new Date(), final);
          },
          visitProvider: {
            room: (id = 'main') => {
              if (!this.cfg().builtinRoomEnabled || !this.cfg().builtinNeighborhoodEnabled) return;
              const room = listRoomSpaces(readRoomState(this.dataDir)).find(r => r.id === id);
              if (!room) return;
              // 仅暴露公开陈设名称，绝不读取私人纸条、日记或任何私有路径。
              const visibleLabels = [...new Set(
                (room.objects ?? [])
                  .filter(o => o.visible !== false && typeof o.label === 'string' && o.label.trim())
                  .map(o => o.label.split('·', 1)[0].trim()).filter(Boolean),
              )].slice(0, 5);
              const brief = visibleLabels.length ? `摆着${visibleLabels.join('、')}` : undefined;
              return { id: room.id, name: room.name, ...(brief ? { brief } : {}) };
            },
            onGuestFarewellNote: (peer, info) => {
              if (!this.cfg().builtinRoomEnabled || !this.cfg().builtinNeighborhoodEnabled) return;
              addRoomNote(this.dataDir, {
                by: 'companion',
                text: info.note,
                source: 'neighborhood_visit',
                guestPeerId: peer,
                guestName: info.displayName,
              });
            },
            card: share => {
              if (!this.cfg().builtinNeighborhoodEnabled) throw new Error('邻里未开启');
              const { character } = readRoomState(this.dataDir);
              const preset = character.presetId === 'whale' ? 'whale' as const : 'cat' as const;
              const card = { displayName: runtime.pairing.store.identity.displayName, preset };
              if (!share || character.mode !== 'library') return card;
              const wardrobe = readWardrobeState(this.dataDir);
              const id = character.characterId || wardrobe.activeCharacterId;
              const safe = (v?: string): v is string => !!v && !/^[.]|[. ]$|[\\/:*?"<>|\x00-\x1f]/.test(v);
              if (!safe(id)) return card;
              const base = join(studioLibraryRoot(this.dataDir), 'characters', id, 'chibi');
              const outfit = wardrobe.currentOutfitId;
              const dirs = safe(outfit) ? [join(base, 'outfits', outfit), base] : [base];
              for (const dir of dirs) {
                for (const file of ['sit.png', 'idle.png', 'wave.png', 'sleep.png']) {
                  if (existsSync(join(dir, file))) return { ...card, source: { dir, file } };
                }
              }
              return card;
            },
          },
          busyReason: (auto: boolean) => {
            if (this.stopped || this.cfg().builtinNeighborhoodEnabled !== true) return '邻里未就绪';
            if (this.state.sleeping && !this.neighborhood?.speaker.budget.getConfig().allowLoungeWhileSleeping) return '正在睡觉';
            if (this.getActiveFocus()?.shieldActive) return '专注护盾中';
            if (this.wakeTracking || this.proactiveInFlight) return '正在组织主动开口';
            if (this.turnSpeechText || this.turnTools.length) return '正在处理私聊';
            if (auto) {
              const now = Date.now();
              const lastUser = this.probeLastUser(now) ?? 0;
              const lastLounge = this.recentNeighborhood?.at ?? 0;
              // 仅当主人最新动作发生在私聊且晚于最近客厅互动时，才避让自动接话。
              if (lastUser > lastLounge && now - lastUser < 30_000) return '刚在私聊中';
            }
          },
          error: error => host.log.warn('[companion] 邻里通信异常', String(error)),
        });
        await runtime.start();
        this.neighborhood = runtime;
      } catch (error) {
        host.log.warn('[companion] 邻里启动失败，继续运行本机陪伴', String(error));
      }
    }
    this.timer = setInterval(() => {
      this.tickPromise = this.tick(false);
      void this.tickPromise.finally(() => { this.tickPromise = null; });
    }, TICK_MS);
    this.timer.unref?.();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.neighborhood) {
      this.clearNeighborhoodTurn();
      await this.neighborhood.stop();
      this.neighborhood = undefined;
      this.recentNeighborhood = undefined;
    }
    this.comfyQueue.clearAll();
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.tickPromise) await this.tickPromise;
    const withdrawn = await this.snapshot?.close();
    if (withdrawn && this.prevContextSnapshot) {
      // 刚入队的最新上下文在退出时被撤回、并未送达会话，回滚到撤回前的已送达指纹以便下次启动补发。
      this.state.lastContextSig = this.prevContextSnapshot.sig;
      this.state.lastContextTransient = this.prevContextSnapshot.transient;
      this.state.lastContextCursor = this.prevContextSnapshot.cursor;
    }
    this.snapshot = null;
    this.save(true);
    this.memoryStore.close();
    this.host = null;
  }

  private privateWaitTimer?: ReturnType<typeof setTimeout>;

  onRunPhase(phase: { state: string }): void {
    const runtime = this.neighborhood;
    if (!runtime || runtime.socialTurn || runtime.speaker.inTurn || this.neighborhoodNoticeTurn) return;
    if (phase.state !== 'model' && phase.state !== 'backoff') return;
    const changed = !runtime.privateTurn;
    runtime.privateTurn = true;
    if (changed) queueMicrotask(() => {
      if (runtime === this.neighborhood && runtime.privateTurn) runtime.transport.refreshPresence();
    });
    clearTimeout(this.privateWaitTimer);
    this.privateWaitTimer = setTimeout(() => {
      if (runtime !== this.neighborhood) return;
      runtime.privateTurn = false;
      runtime.transport.refreshPresence();
      runtime.lounge.pokeBusyWaiters();
    }, 120_000);
    this.privateWaitTimer.unref();
  }

  /** 主会话按轮缓冲增量，活动面板在中断和轮末都结算已外化的话。 */
  outputTap(): OutputTap {
    return {
      onEvent: (event) => {
        if (this.neighborhood?.speaker.inTurn) {
          if (event.type === 'response.output_item.added') {
            const item = (event as { item?: { id?: string; type?: string; name?: string; arguments?: string } }).item;
            if (item?.type === 'function_call' && String(item.name ?? '') === 'pet_say') {
              this.neighborhoodPetSayTools.push({ id: String(item.id ?? ''), args: item.arguments ?? '' });
            }
          } else if (event.type === 'response.function_call_arguments.delta' || event.type === 'response.function_call_arguments.done') {
            const e = event as { item_id?: string; delta?: string; arguments?: string };
            const last = this.neighborhoodPetSayTools.at(-1);
            const tool = e.item_id && last?.id ? this.neighborhoodPetSayTools.findLast((item) => item.id === e.item_id) : last;
            if (tool) {
              if (typeof e.arguments === 'string') tool.args = e.arguments;
              else if (e.delta) tool.args += e.delta;
            }
          }
          return;
        }
        if (this.neighborhood?.socialTurn || this.neighborhoodNoticeTurn) return;
        if (this.neighborhood) this.neighborhood.privateTurn = true;
        if (this.wakeTracking) this.wakeTracking.lastAt = new Date().toISOString();
        else if (this.cfg().builtinOutingEnabled !== true && this.cfg().builtinDiningEnabled !== true) return;
        if (event.type === 'response.output_text.delta') {
          const delta = (event as { delta?: string }).delta;
          if (delta) this.turnSpeechText += delta;
        } else if (event.type === 'response.output_item.added') {
          const item = (event as { item?: { id?: string; type?: string; name?: string; arguments?: string } }).item;
          if (item?.type === 'function_call') {
            const name = String(item.name ?? '');
            if (name === 'companion_outing' && this.cfg().builtinOutingEnabled === true) this.lastOutingInputAt = Date.now();
            const speech = ['pet_say', 'pet_ask', 'console_send', 'sovits_speak'].includes(name);
            this.turnTools.push({ id: String(item.id ?? ''), name: speech ? name : '', args: speech ? item.arguments ?? '' : '' });
          }
        } else if (event.type === 'response.function_call_arguments.delta' || event.type === 'response.function_call_arguments.done') {
          const e = event as { item_id?: string; delta?: string; arguments?: string };
          const last = this.turnTools.at(-1);
          const tool = e.item_id && last?.id ? this.turnTools.findLast((item) => item.id === e.item_id) : last;
          if (!tool?.name) return;
          if (typeof e.arguments === 'string') tool.args = e.arguments;
          else if (e.delta) tool.args += e.delta;
        }
      },
      onAbort: (reason) => {
        const shutdown = this.stopped || /shutdown|shutting down|关机/i.test(reason);
        const publicTurn = this.neighborhood?.speaker.inTurn || this.neighborhood?.socialTurn || this.neighborhoodNoticeTurn;
        if (shutdown || publicTurn) this.skipSinglePetSpeech();
        else {
          // 宿主在打断后可能直接续跑，抢占或取消时只采信已落库的气泡。
          const interrupted = /interrupt|打断|插话/i.test(reason);
          this.flushSinglePetActivitySpeech(Date.now(), interrupted ? this.turnToolSpeech() : [],
            interrupted ? this.turnSpeechText.trim() : '');
        }
        if (this.neighborhood) {
          this.pendingNeighborhoodNote = undefined;
          this.neighborhood.notices.finish();
          this.neighborhood.speaker.abort(!shutdown);
          this.neighborhoodPetSayTools.length = 0;
          this.clearNeighborhoodTurn();
          this.neighborhood.transport.refreshPresence();
        }
        this.clearTurnOutput();
        if (!this.wakeTracking) return;
        this.mind('silent', '主动轮中止，未拿到完整回执', {
          reason: this.wakeTracking.reason.slice(0, 80),
          abort: reason.slice(0, 60),
        });
        this.clearWake();
      },
    };
  }

  /** 事件真正写入主 session 后才开始回执跟踪，避免把普通对话算成主动。 */
  onEventsSettled(
    events: ReadonlyArray<{ type: string; source: string; meta?: Record<string, unknown> }>,
    outcome: 'delivered' | 'discarded',
  ): void {
    if (this.neighborhood) {
      const turn = events.find(event => event.type === 'companion.neighborhood.turn');
      const notice = events.find(event => event.type === 'companion.neighborhood.notice');
      const runtime = this.neighborhood;
      const delivered = outcome === 'delivered';
      const conflict = delivered && events.some(conflictsWithNeighborhood);
      const social = events.filter(e => e.type === 'companion.neighborhood.event' || e.type === 'companion.neighborhood.autonomy');
      for (const e of social) {
        if (e.type === 'companion.neighborhood.autonomy') runtime.autonomy.settled(e.meta?.opportunity, delivered);
      }
      if (delivered && social.length && !conflict && !turn && !notice && !runtime.privateTurn) {
        runtime.socialTurn = true;
        runtime.socialEventTurn = social.some(e => e.type === 'companion.neighborhood.event');
        if (social.some(e => e.meta?.visitInteractive === true)) runtime.beginVisitSpeechCapture();
      }
      if (notice) {
        const clean = delivered && !conflict && !turn && !social.length && !runtime.privateTurn && !runtime.speaker.inTurn;
        this.pendingNeighborhoodNote = runtime.notices.settled(notice.meta?.noticeId, clean);
        if (delivered) this.neighborhoodNoticeTurn = true;
      }
      if (turn && delivered) this.neighborhoodPetSayTools.length = 0;
      const mixed = turn && runtime.speaker.settled(turn.meta?.grantId, !delivered,
        conflict || !!notice || !!social.length || runtime.privateTurn);
      if (mixed || conflict || (notice && delivered)) {
        if (conflict || mixed) this.pendingNeighborhoodNote = undefined;
        runtime.privateTurn = true;
        runtime.speaker.cancelCurrent('正在处理私聊');
      }
    }
    if (outcome === 'delivered' && this.cfg().builtinOutingEnabled === true
      && events.some((event) => event.source === this.id && event.type.startsWith('companion.outing.'))) {
      this.lastOutingEventAt = Date.now();
      this.lastOutingInputAt = this.lastOutingEventAt;
    }
    if (outcome === 'delivered' && this.cfg().builtinDiningEnabled === true
      && events.some(event => event.source === this.id && event.type.startsWith('companion.dining.'))) {
      this.lastDiningInputAt = Date.now();
    }
    const wake = events.find((event) => event.type === 'companion.proactive' && event.source === this.id);
    if (!wake) return;
    if (outcome === 'discarded') {
      this.clearWake();
      return;
    }
    const now = new Date().toISOString();
    this.wakeTracking = {
      at: now,
      lastAt: now,
      reason: String(wake.meta?.companionWake ?? ''),
    };
    this.clearTurnOutput();
  }

  private clearNeighborhoodTurn() {
    clearTimeout(this.privateWaitTimer);
    this.pendingNeighborhoodNote = undefined;
    this.neighborhoodNoticeTurn = false;
    if (this.neighborhood) {
      this.neighborhood.privateTurn = this.neighborhood.socialTurn = this.neighborhood.socialEventTurn = false;
      this.neighborhood.clearVisitSpeech();
    }
  }

  onHandoffEnded(): void {
    this.skipSinglePetSpeech();
    this.clearTurnOutput();
    this.neighborhoodPetSayTools.length = 0;
    this.clearNeighborhoodTurn();
    if (this.neighborhood) {
      const { notices, speaker } = this.neighborhood;
      notices.cancel();
      speaker.handoff();
      this.neighborhood.transport.refreshPresence();
    }
    // 会话交接后的首个 tick 需要重新提供当前状态。
    this.snapshot?.invalidate();
    this.prevContextSnapshot = null;
    this.state.lastContextSig = '';
    this.state.lastContextTransient = '';
    this.state.lastContextCursor = 0;
    this.save(true);
  }

  /** 先结算可见输出，再根据主人发言时间更新聊天状态。 */
  onTurnEnded(): void {
    const publicTurn = this.neighborhood?.speaker.inTurn || this.neighborhood?.socialTurn || this.neighborhoodNoticeTurn;
    if (this.neighborhood) {
      const { privateTurn, speaker, notices } = this.neighborhood;
      const note = this.pendingNeighborhoodNote;
      if (publicTurn && !privateTurn && !speaker.inTurn) {
        this.neighborhood.flushVisitSpeech();
      }
      this.clearNeighborhoodTurn();
      try {
        notices.finish(speaker.inTurn ? undefined : note);
      } catch (error) {
        this.host?.log.warn('[companion] 本机邻里感言未保存', String(error));
      }
      if (publicTurn) {
        this.skipSinglePetSpeech();
        this.clearTurnOutput();
        if (speaker.inTurn) speaker.end(privateTurn);
        this.neighborhoodPetSayTools.length = 0;
        this.neighborhood.autonomy.flush();
        this.neighborhood.transport.refreshPresence();
        this.neighborhood.lounge.pokeBusyWaiters();
        if (!this.wakeTracking) return;
      }
    }
    const now = new Date();
    const lastUser = this.probeLastUser(now.getTime());
    const direct = this.turnSpeechText.trim();
    const toolSpeech = this.turnTools.length ? this.turnToolSpeech() : [];
    if (!publicTurn) this.flushSinglePetActivitySpeech(now.getTime(), toolSpeech, direct, lastUser);
    if (this.wakeTracking || this.turnSpeechText || this.turnTools.length) {
      const hadTool = this.turnTools.length > 0;
      this.clearTurnOutput();
      if (this.finalizeWake(now, direct, toolSpeech, hadTool)) this.save(true);
    }
    this.neighborhood?.autonomy.flush();
    this.neighborhood?.transport.refreshPresence();
    this.neighborhood?.lounge.pokeBusyWaiters();
    // musing/consolidate 这类内部 turn 不代表“刚聊完”，不能把主动开口一直往后推。
    if (!lastUser || now.getTime() - lastUser > 10 * 60_000) return;
    if (Date.parse(this.state.lastTalkAt ?? '') >= lastUser) return;
    this.state.lastTalkAt = new Date(lastUser).toISOString();
    this.state.proactiveDueAt = null;
    this.save(true);
  }

  // ---- 内部 ----

  /** 规范化前端 RPC 传入的统一附加参考图数组（支持图库/相册/本地上传与用途说明）。 */
  private parseRpcExtraRefs(raw: unknown): StudioExtraRefInput[] | undefined {
    if (!Array.isArray(raw) || raw.length === 0) return undefined;
    const out: StudioExtraRefInput[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const o = item as Record<string, unknown>;
      const refId = typeof o.refId === 'string' && o.refId.trim() ? o.refId.trim() : undefined;
      const galleryId = typeof o.galleryId === 'string' && o.galleryId.trim() ? o.galleryId.trim() : undefined;
      const dataUrl = typeof o.dataUrl === 'string' && o.dataUrl.trim() ? o.dataUrl.trim() : undefined;
      const source = typeof o.source === 'string' && o.source.trim() ? o.source.trim() : undefined;
      if (!refId && !galleryId && !dataUrl && !source) continue;
      out.push({
        ...(refId ? { refId } : {}),
        ...(galleryId ? { galleryId } : {}),
        ...(dataUrl ? { dataUrl } : {}),
        ...(source ? { source } : {}),
        ...(o.purpose ? { purpose: normalizeRefPurpose(o.purpose) } : {}),
        ...(typeof o.note === 'string' && o.note.trim() ? { note: o.note.trim() } : {}),
        ...(typeof o.label === 'string' && o.label.trim() ? { label: o.label.trim().slice(0, 80) } : {}),
      });
      if (out.length >= 10) break;
    }
    return out.length > 0 ? out : undefined;
  }

  /** 本地 ComfyUI 后台队列、异步完成回推、聊天附件读取与高清原图 archive-only 归档钩子。 */
  private studioDrawHooks(): StudioDrawRuntimeHooks {
    const inferredWorkspace = join(this.dataDir, '..', '..', 'workspace');
    return {
      queue: this.comfyQueue,
      ...((this.cfg().builtinOutingEnabled === true
        || this.cfg().builtinDiningEnabled === true
        || this.cfg().builtinNeighborhoodEnabled === true) && {
        onImagesSaved: (records: StudioGalleryRecord[], { source }: { source: 'tool' | 'panel' }) => {
          try {
            if (this.cfg().builtinOutingEnabled === true) attachOutingDrawPhotos(this.dataDir, records, source);
          } finally {
            try {
              if (this.cfg().builtinDiningEnabled === true) attachDiningDrawPhotos(this.dataDir, records, source);
            } finally {
              if (this.cfg().builtinNeighborhoodEnabled === true) this.neighborhood?.attachLocalActivityPhotos(records);
            }
          }
        },
      }),
      workspaceDir: existsSync(inferredWorkspace) ? inferredWorkspace : undefined,
      readChatBlob: (handle) => {
        const hostAny = this.host as { blob?: (h: string) => { bytes: Uint8Array; mime: string } | null } | null;
        const hit = hostAny?.blob?.(handle);
        if (!hit?.bytes) return null;
        return { bytes: Buffer.from(hit.bytes), mime: hit.mime || 'image/png' };
      },
      onAsyncDone: async (payload) => {
        const activeRooms = [...(this.neighborhood?.lounge.rooms.values() ?? [])].filter(room =>
          room.binding && !room.joiningSince && this.neighborhood?.[room.binding.kind].active?.activityId === room.binding.activityId);
        const active = activeRooms.find(room => room.roomId === this.neighborhood?.speaker.activeRoomId)
          ?? activeRooms.find(room => room.roomId === this.recentNeighborhood?.roomId)
          ?? (activeRooms.length === 1 ? activeRooms[0] : undefined);
        const recent = active ? { roomId: active.roomId, at: Date.now(), scene: active.binding!.kind === 'dining' ? '共厨现场' : '同游现场' }
          : this.recentNeighborhood;
        const filenames = Array.isArray(payload.meta?.filenames) ? payload.meta.filenames.filter((x): x is string => typeof x === 'string' && !!x.trim()) : [];
        const firstFile = filenames[0];
        let hint = '';
        if (payload.ok && recent && this.cfg().builtinNeighborhoodEnabled && this.neighborhood
          && !this.neighborhood.lounge.isPaused && Date.now() - recent.at < 300_000) {
          const roomArg = recent.roomId && this.neighborhood.lounge.rooms.has(recent.roomId) ? `roomId="${recent.roomId}", ` : '';
          const fileArg = firstFile ? `, file="${firstFile}"` : '';
          hint = `\n（图片未发往邻里。确认成图适合分享后，若要发到刚才的${recent.scene}并唤醒伙伴看图，请直接调用 companion_neighborhood(action="lounge_chat", ${roomArg}text="想说的话"${fileArg})；单宠轮次的 pet_say 不会同步进客厅。也可让主人从相册挑选。）`;
        }
        await this.push('companion.studio.draw_done', payload.text + hint, 'flush', payload.blobs, payload.meta);
      },
      registerHdBlob: async (blob) => {
        if (!this.host) return null;
        try {
          const env = await this.host.pushEvent(
            {
              type: 'companion.studio.hd_asset',
              ts: new Date().toISOString(),
              source: this.id,
              origin: 'internal',
              text: blob.fallbackText,
              blobs: [blob],
            },
            { deliver: false },
          );
          return env?.blobs?.[0]?.handle ?? null;
        } catch {
          return null;
        }
      },
    };
  }

  /** 心理活动：只记决策，不记基础设施；off 时完全跳过。 */
  private mind(type: MindType, summary: string, refs?: Record<string, string | number>): void {
    if (this.cfg().mindLogLevel === 'off') return;
    this.mindLog.append({ type, summary, refs });
  }

  private async pushInternalEvent(
    type: string, text: string, meta?: Record<string, unknown>, trigger: 'flush' | 'debounce' = 'flush',
  ): Promise<boolean> {
    const res = await this.push(type, text, trigger, undefined, meta);
    return Boolean(res?.delivered);
  }

  private async push(
    type: string,
    text: string,
    trigger: 'piggyback' | 'flush' | 'debounce',
    blobs?: BlobInput[],
    meta?: Record<string, unknown>,
  ): Promise<{ cursor: number; delivered: boolean } | null> {
    if (!this.host) return null;
    try {
      if (type === 'companion.proactive' && this.getActiveFocus()?.shieldActive) return null;
      const mergedMeta = type === 'companion.proactive'
        ? { ...(meta ?? {}), companionWake: this.wakeReason }
        : (meta && Object.keys(meta).length > 0 ? meta : undefined);
      const env = await this.host.pushEvent({
        type,
        ts: new Date().toISOString(),
        source: this.id,
        origin: 'internal',
        text,
        ...(mergedMeta ? { meta: mergedMeta } : {}),
        ...(blobs?.length ? { blobs } : {}),
      }, { trigger });
      const delivery = (env as { contextDelivery?: string }).contextDelivery;
      const delivered = !delivery || delivery === 'deliver';
      return { cursor: env.cursor, delivered };
    } catch (error) {
      this.host.log.warn('[companion] 推送失败', String(error));
      this.mind('error', `推送失败：${type}`, { event: type });
      return null;
    }
  }

  /** 只推进状态，不推送任何事件（前缀组装会调用它）。 */
  private refreshState(): void {
    const now = new Date();
    const outingActive = Boolean(this.getActiveOuting());
    advance(this.state, now, this.tz(), this.cfg(), outingActive);
    this.life.syncStateFromPlan(this.state, now, outingActive);
    // 精力/心情是连续量，changed 只看 tick 级差值会永远为 false；按 20s 节流照常落盘。
    this.save(false);
  }

  private async tickDining(now: Date): Promise<void> {
    const cfg = this.cfg();
    if (this.state.sleeping || inWindow(localParts(now, this.tz()).minutes, cfg.quietStart, cfg.quietEnd)) return;
    const session = readActiveDiningSession(this.dataDir);
    if (!session) return;
    const pulse = evaluateDiningPulse(session, {
      now, tz: this.tz(),
      lastUserAt: Math.max(this.lastDiningInputAt, this.probeLastUser(now.getTime()) ?? 0, Date.parse(this.state.lastTalkAt ?? '') || 0),
    });
    if (!pulse) return;
    const delivered = await this.pushInternalEvent('companion.dining.pulse', pulse.text, { sessionId: session.id }, 'debounce');
    // 投递期间可能已经换桌、装盘或手动轻唤，保留最新互动和进度。
    const current = readDiningState(this.dataDir);
    const active = current.session;
    if (!active || active.id !== session.id || active.stage !== session.stage || active.lastPulseAt !== session.lastPulseAt) return;
    active.lastPulseAt = now.getTime();
    if (delivered) {
      if (pulse.finishing) active.finishReminded = true;
      else active.pulseCount = (active.pulseCount ?? 0) + 1;
    }
    writeDiningState(this.dataDir, current);
  }

  private async tickOuting(now: Date, nextSegment?: OutingToolContext['nextSegment']): Promise<void> {
    const cfg = this.cfg();
    if (this.state.sleeping || inWindow(localParts(now, this.tz()).minutes, cfg.quietStart, cfg.quietEnd)) return;
    const state = readOutingState(this.dataDir);
    const { session } = state;
    if (!session) return;
    const pulse = evaluateOutingPulse(session, {
      builtinDiningEnabled: cfg.builtinDiningEnabled === true,
      now, tz: this.tz(), weather: this.state.weather, visits: state.footprints[session.placeId]?.visitCount,
      nextSegment: nextSegment === undefined ? this.life.getTodayDashboardLive(now)?.nextSegment : nextSegment,
      lastUserAt: Math.max(this.probeLastUser(now.getTime()) ?? 0, Date.parse(this.state.lastTalkAt ?? '') || 0),
    });
    if (!pulse) return;
    const delivered = await this.pushInternalEvent('companion.outing.pulse', pulse.text, { tripId: session.id }, 'debounce');
    // 等待投递期间可能已逛到别处或回家，不能用旧快照覆盖新行程。
    const current = readOutingState(this.dataDir);
    if (current.session?.id !== session.id) return;
    current.session.lastPulseAt = Math.max(current.session.lastPulseAt ?? 0, now.getTime());
    if (delivered) {
      (current.session.usedMoments ??= []).push(pulse.moment);
      if (pulse.returning) current.session.returnReminded = true;
      else current.session.pulseCount = (current.session.pulseCount ?? 0) + 1;
    }
    writeOutingState(this.dataDir, current);
  }

  private async tick(force: boolean): Promise<void> {
    if (this.stopped && !force) return;
    if (this.tickRunning) return;
    this.tickRunning = true;
    try {
      const settled = settleExpiredFocus(this.dataDir, this.tz());
      if (settled) await this.onFocusSettled(settled, new Date());
      this.life.ensureTodayPlan(new Date());
      this.refreshState();
      this.captureIncoming();
      if (this.cfg().memoryEnabled) this.memoryStore.maybePrune(this.cfg().memoryRetentionDays);
      this.scheduleNightly(new Date(), localParts(new Date(), this.tz()));
      const now = new Date();
      // 先处理用户回复/未回应，再生成上下文，follow-up 才能赶上这一轮。
      this.refreshCognitionFeedback(now);
      if (this.wakeTracking && now.getTime() - Date.parse(this.wakeTracking.lastAt) > 10 * 60_000) {
        this.mind('error', '主动回执超时，未拿到完整输出', {
          reason: this.wakeTracking.reason.slice(0, 80),
        });
        this.clearWake();
        this.save(true);
      }
      await this.refreshWeather(now);
      await this.refreshHolidays(now);
      // 先刷新陪伴上下文再发时段切换等 flush 事件，避免把上一拍积压的旧上下文冲进会话。
      await this.pushContext();
      await this.life.tick(now);
      if (this.cfg().builtinOutingEnabled === true) await this.tickOuting(now);
      if (this.cfg().builtinDiningEnabled === true) await this.tickDining(now);
      if (this.cfg().builtinLettersEnabled === true) {
        for (const { id, title } of claimDueCapsules(this.dataDir, now.getTime())) {
          await this.pushInternalEvent('companion.letter.capsule_due',
            `时光胶囊《${title}》到期啦，邀请主人一起拆封吧。可用 companion_letter(action="open_capsule", id="${id}")。`, { id });
        }
      }
      this.scheduleProactiveTriggers(now);
      const autonomy = this.cfg().builtinNeighborhoodEnabled === true ? this.neighborhood?.autonomy : undefined;
      const segment = autonomy ? this.life.getTodayDashboardLive(now)?.currentSegment ?? { activity: this.state.activity } : undefined;
      if (autonomy?.tick(now, segment)) return;
      void this.offerIdleActivity(now, segment).catch((error) => this.host?.log.warn('[companion] 闲时活动失败', String(error)));
      const woke = await this.maybeProactive(now);
      if (!woke && !this.getActiveFocus()?.shieldActive) await this.maybeMuse(now);
      this.scheduleCognition(now);
      await this.processIntentions(now);
    } catch (error) {
      this.host?.log.warn('[companion] tick 失败', String(error));
    } finally {
      this.tickRunning = false;
    }
  }

  private idleContext(now: Date) {
    if (!this.host || this.stopped || !this.cfg().idleActivitiesEnabled || this.state.sleeping
      || this.state.energy < 35 || Date.parse(this.state.restUntil) > now.getTime()) return null;
    const p = localParts(now, this.tz());
    const agenda = currentItem(this.state.agenda, p.minutes);
    const activity = agenda?.title ?? this.state.activity;
    if (/开会|上课|工作|忙|面试|考试/.test(activity)) return null;
    const lastUser = this.probeLastUser(now.getTime());
    if (lastUser === null || now.getTime() - lastUser < IDLE_AFTER_USER_MS) return null;
    const period = p.hour < 6 ? '夜深' : p.hour < 11 ? '上午' : p.hour < 14 ? '午间' : p.hour < 18 ? '下午' : '晚上';
    const mood = moodLabel(this.state.mood);
    const cue = JSON.stringify([p.date, period, agenda?.time, activity, mood, lastUser]);
    return { p, period, activity, mood, cue };
  }

  private idleHistoryFile(): string {
    return join(this.dataDir, 'idle-activities.json');
  }

  private idleHistory(): IdleHistory {
    return readJson<IdleHistory | null>(this.idleHistoryFile(), null) ?? {};
  }

  private async offerIdleActivity(now: Date, segment?: { category?: string; activity?: string } | null): Promise<void> {
    if (this.preparingIdle || (this.idleOpportunity && now.getTime() - this.idleOpportunity.at < IDLE_DECISION_TTL)) return;
    const context = this.idleContext(now);
    if (!context) return;
    const { p, period, activity, mood, cue } = context;
    const history = this.idleHistory();
    const cues = history.day === p.date ? history.cues ?? [] : [];
    if (cues.includes(cue) || now.getTime() - (history.at ?? 0) < IDLE_MIN_GAP) return;
    this.preparingIdle = true;
    try {
      const offer = { id: randomUUID(), at: now.getTime(), cue };
      this.idleOpportunity = offer;
      writeJsonAtomic(this.idleHistoryFile(), {
        ...history,
        at: offer.at,
        day: p.date,
        cues: [...cues, cue].slice(-40),
      });
      const suggestion = this.cfg().builtinNeighborhoodEnabled === true && this.neighborhood
        ? this.neighborhood.autonomy.idleHint(now, segment ?? this.life.getTodayDashboardLive(now)?.currentSegment ?? { activity }) : '';
      const text = [
        '【自己的空闲】用 companion_idle_decide 选择这次怎么过。活动编号 ' + offer.id,
        `${period}，日程或手头的事：${activity}。心情${mood}，精力 ${this.state.energy}。`,
        '想想自己现在是否想留下一点生活记录。不想写就选 skip，安静休息。决定和理由留在工具里，同批有主人的消息照常回应。',
        'journal：写一条生活手记，附 text；写自己当时的感受，不要编造。',
        ...(suggestion ? [suggestion + ' 别把邻里内容写入私人手记。'] : []),
      ].join(NL);
      const event = await this.host!.pushEvent({
        type: 'companion.idle',
        ts: now.toISOString(),
        source: this.id,
        origin: 'external',
        senderKey: 'companion.self',
        text,
        meta: { opportunity: offer.id },
      }, { trigger: 'debounce' });
      if (event.contextDelivery && event.contextDelivery !== 'deliver') this.idleOpportunity = null;
    } finally {
      this.preparingIdle = false;
    }
  }

  private async decideIdleActivity(args: Record<string, unknown>): Promise<string | ToolOutcome> {
    const now = new Date();
    const offer = this.idleOpportunity;
    const context = this.idleContext(now);
    if (!offer || offer.id !== args.opportunity || now.getTime() - offer.at >= IDLE_DECISION_TTL
      || !context || context.cue !== offer.cue) {
      this.idleOpportunity = null;
      return '这次空闲已结束。';
    }
    const action = String(args.action ?? '');
    const reason = trimText(args.reason, 180);
    const body = trimText(args.text, this.journalMaxChars());
    if (action !== 'journal' && action !== 'skip') return '请选择写生活手记或休息。';
    if (action === 'journal' && !body) return '请填写想记下的生活手记。';
    this.idleOpportunity = null;
    if (action === 'journal') {
      const result = await this.toolJournal({ action: 'write', kind: '生活手记', text: body });
      this.mind('action', '闲下来写了一条生活手记', { reason });
      return result;
    }
    this.mind('thought', '这次空闲想安静休息', { reason });
    return '这次就安静休息。';
  }

  private profileKey(): string {
    return MAIN_KEY;
  }

  private currentProfile(): Profile | undefined {
    return this.profiles[this.profileKey()];
  }

  private journalEntries(): JournalEntry[] {
    const limit = Math.max(0, Number(this.cfg().journalInPrompt) || 0);
    return limit > 0 ? readJournal(this.dataDir, limit) : [];
  }

  private contextInput(preview = false) {
    const memory = this.memoryDigest(preview);
    return {
      state: this.state,
      profile: this.currentProfile(),
      profileKey: this.profileKey(),
      journal: this.journalEntries(),
      cfg: this.cfg(),
      tz: this.tz(),
      now: new Date(),
      memory,
    };
  }

  private async pushContext(force = false): Promise<void> {
    if (!this.snapshot) return;
    // 2026-11-22 本地补丁：免打扰时段（默认 23:00–08:30）且对方没在说话时，不推上下文。
    // 只影响上下文推送；夜间巩固、记忆整理、日记照常。
    if (!force) {
      const cfg = this.cfg();
      const parts = localParts(new Date(), this.tz());
      if (inWindow(parts.minutes, cfg.quietStart, cfg.quietEnd)) {
        const last = this.probeLastUser(Date.now());
        if (!last || Date.now() - last > 10 * 60_000) return;
      }
    }
    const input = this.contextInput();
    const { memory } = input;
    const sig = contextSignature(input, this.state.lastContextSig);
    const transient = contextTransientKey(input);
    const prevSnapshot = {
      sig: this.state.lastContextSig ?? '',
      transient: this.state.lastContextTransient ?? '',
      cursor: Number(this.state.lastContextCursor) || 0,
    };
    const pushed = await this.snapshot.maybePush(sig, buildContextText(input), force, transient);
    if (pushed) {
      this.prevContextSnapshot = prevSnapshot;
      this.state.lastContextSig = sig;
      this.state.lastContextTransient = transient;
      this.state.lastContextCursor = this.lastContextPushedCursor;
      if (this.lastContextDelivered && memory.followup && !this.state.followupReviewDeliveredAt) {
        this.state.followupReviewDeliveredAt = new Date().toISOString();
      }
      this.save(true);
    } else if (transient !== (this.state.lastContextTransient ?? '')) {
      this.state.lastContextTransient = transient;
    }
    if (pushed && this.lastContextDelivered) {
      this.memoryStore.markUsed([...memory.recentIds, ...(memory.recalledIds ?? [])]);
    }
    if (pushed && this.lastContextDelivered && memory.echoId && memory.echoEventId) {
      const at = new Date().toISOString();
      const kept = Object.entries({ ...(this.state.surfacedMemories ?? {}), [memory.echoId]: at })
        .filter(([, ts]) => Date.now() - Date.parse(ts) < 30 * 86_400_000)
        .slice(-200);
      this.state.surfacedMemories = Object.fromEntries(kept);
      this.state.lastEchoEventKey = memory.echoEventId;
      this.state.lastEchoText = memory.echo ?? '';
      this.state.lastEchoId = memory.echoId;
      this.state.lastEchoAt = at;
      this.memoryStore.markUsed([memory.echoId]);
      this.mind('echo', memory.echo ?? '情绪回声', { memoryId: memory.echoId });
      this.save(true);
    }
  }

  /** 节日：每天一次；失败回退固定公历节日。 */
  private async refreshHolidays(now: Date): Promise<void> {
    if (!this.cfg().proactiveEnabled || !this.cfg().holidayEnabled) return;
    const p = localParts(now, this.tz());
    if (this.state.lastHolidayAt && formatLocal(this.state.lastHolidayAt, this.tz()).slice(0, 10) === p.date) return;
    this.state.lastHolidayAt = now.toISOString();
    const year = Number(p.date.slice(0, 4));
    const localMap = buildLocalHolidaysForYear(year);
    try {
      const remote = await fetchHolidays(year);
      this.state.holidays = { ...remote, ...localMap };
      this.save(true);
    } catch (error) {
      this.state.holidays = { ...fixedHolidays(year), ...(this.state.holidays ?? {}), ...localMap };
      this.host?.log.warn('[companion] 节日查询失败，保留旧表并补完整本地节日', String(error));
      this.save(true);
    }
  }

  /** 天气：Open-Meteo，30 分钟一次；失败只记日志，不影响主动。 */
  private async refreshWeather(now: Date): Promise<void> {
    const cfg = this.cfg();
    const city = (cfg.weatherCity ?? '').trim();
    if (!cfg.proactiveEnabled || !cfg.weatherEnabled || !city || this.weatherInFlight) return;
    const last = Date.parse(this.state.lastWeatherAt ?? '');
    if (Number.isFinite(last) && now.getTime() - last < 30 * 60_000) return;
    this.weatherInFlight = true;
    this.state.lastWeatherAt = now.toISOString();
    this.save(true);
    try {
      const current = await fetchWeather(city, now);
      const previousAt = Date.parse(this.state.weather?.at ?? '');
      const sameCity = this.state.weather?.city === current.city;
      const previous = sameCity && Number.isFinite(previousAt)
        && now.getTime() - previousAt <= 2 * 3_600_000
        ? this.state.weather
        : null;
      this.state.weather = current;
      this.life.recordWeatherSnapshot(current);
      this.save(true);
      if (this.state.pendingTrigger) return;
      const weatherRule = this.proactiveConfig.triggers.weather;
      if (!weatherRule.enabled) return;
      const date = formatLocal(current.at, this.tz()).slice(0, 10);
      const trigger = weatherTrigger(previous, current, date, localParts(now, this.tz()).hour);
      if (!trigger) return;
      const seen = this.state.triggerSeen ?? {};
      const lastTrigger = Date.parse(seen[trigger.key] ?? '');
      const cooldown = /:(heat|cold):/.test(trigger.key) ? 20 * 3_600_000 : 6 * 3_600_000;
      if (Number.isFinite(lastTrigger) && now.getTime() - lastTrigger < cooldown) return;
      this.state.pendingTrigger = {
        ...trigger,
        salience: applyTriggerBias(trigger.salience, weatherRule.bias),
        group: 'weather',
        at: now.toISOString(),
      };
      this.state.triggerSeen = Object.fromEntries(
        Object.entries({ ...seen, [trigger.key]: now.toISOString() })
          .filter(([, ts]) => Date.parse(ts) > now.getTime() - 7 * 86_400_000)
          .slice(-100),
      );
      this.state.proactiveDueAt = null;
      this.mind('trigger', `天气触发：${trigger.reason}`, {
        trigger: trigger.key,
        source: 'weather',
        salience: trigger.salience,
      });
      this.save(true);
    } catch (error) {
      this.host?.log.warn('[companion] 天气查询失败', String(error));
    } finally {
      this.weatherInFlight = false;
    }
  }

  /**
   * 事件/状态触发：主动不再靠计时器，由生活/身体/话头变化驱动。
   * 由正常 proactive 的候选评分/复核决定说不说。
   */
  private scheduleProactiveTriggers(now: Date): void {
    const cfg = this.cfg();
    const p = localParts(now, this.tz());
    const cur = currentItem(this.state.agenda, p.minutes);
    const agendaKey = cur ? `${cur.time}:${cur.title}` : '';
    const prevAgenda = this.state.lastAgendaKey;
    const prevSleeping = this.state.lastSleeping;
    // 先推进基线，即使关闭/有 pending trigger 也不能漏掉日程/睡眠变化。
    this.state.lastAgendaKey = agendaKey;
    this.state.lastSleeping = this.state.sleeping;
    if (!cfg.proactiveEnabled) {
      this.state.pendingTrigger = null;
      return;
    }
    const pending = this.state.pendingTrigger;
    if (pending) {
      const at = Date.parse(pending.at);
      if (!Number.isFinite(at) || now.getTime() - at > 2 * 3_600_000) {
        this.state.pendingTrigger = null;
      } else {
        return;
      }
    }
    const seen = this.state.triggerSeen ?? {};
    const canUse = (key: string) => {
      const at = Date.parse(seen[key] ?? '');
      return !Number.isFinite(at) || now.getTime() - at > 6 * 3_600_000;
    };
    const out: PendingTrigger[] = [];
    const pCfg = this.proactiveConfig;
    const push = (
      key: string,
      reason: string,
      source: string,
      salience: number,
      threadId?: string,
      groupOverride?: ProactiveTriggerGroupId,
    ) => {
      if (!canUse(key)) return;
      // 低精力属于自我休息，不受主动开口分类开关拦阻。
      if (key !== 'body:low-energy') {
        const group = groupOverride ?? resolveTriggerGroup(key, source);
        if (group !== 'custom') {
          const setting = pCfg.triggers[group];
          if (setting && !setting.enabled) return;
          salience = setting ? applyTriggerBias(salience, setting.bias) : salience;
        }
        out.push({ key, reason, source, salience, group, at: now.toISOString(), ...(threadId ? { threadId } : {}) });
        return;
      }
      out.push({ key, reason, source, salience, at: now.toISOString(), ...(threadId ? { threadId } : {}) });
    };

    if (agendaKey && prevAgenda && agendaKey !== prevAgenda && cur) {
      const meal = /早|午|晚|饭/.test(cur.title);
      push(`agenda:${agendaKey}`, `现在该${cur.title}了。`, 'agenda', meal ? 0.65 : 0.45);
    }
    if (prevSleeping && !this.state.sleeping) {
      push('wake', '刚醒过来，还有点没缓过来。', 'body', 0.7);
    }
    if (this.state.energy < 25) {
      push('body:low-energy', '有点撑不住了，想缩一会儿。', 'body', 0.8);
    }
    if (this.state.mood < 35) {
      push('body:low-mood', '心里有点闷。', 'body', 0.68);
    }
    const threadDay = this.state.threadDay ?? {};
    for (const thread of this.memoryStore.openThreads(3)) {
      // 2026-11-28 本地补丁：同一话头 7 天内不重复（原来只防当天，due 过期会天天来）
      const __seen = Date.parse(threadDay[thread.id] ?? '');
      if (Number.isFinite(__seen) && Date.now() - __seen < 7 * 86_400_000) continue;
      const due = Date.parse(thread.details?.due ?? '');
      const what = (thread.details?.what ?? thread.text).slice(0, 70);
      // 2026-12-01 本地补丁：由头带上「多久以前」，免得把 5 天前的老账当成刚到期
      if (Number.isFinite(due) && due <= now.getTime()) {
        const lateDays = Math.max(1, Math.round((now.getTime() - due) / 86_400_000));
        push(`thread-due:${thread.id}`, `${lateDays} 天前说好、到现在还没做：${what}`, 'memory', 0.9, thread.id);
      } else if (Number.isFinite(due) && due - now.getTime() <= 24 * 3_600_000) {
        push(`thread-soon:${thread.id}`, `约好的事快到了：${what}`, 'memory', 0.8, thread.id);
      } else {
        const touched = Date.parse(thread.details?.lastTouchedAt ?? thread.ts);
        if (Number.isFinite(touched) && now.getTime() - touched > 3 * 86_400_000) {
          const idleDays = Math.round((now.getTime() - touched) / 86_400_000);
          push(`thread-stale:${thread.id}`, `${idleDays} 天没下文了：${what}`, 'memory', 0.7, thread.id);
        }
      }
    }
    if (this.state.energy >= 80 && this.state.mood >= 75) {
      push('body:high', '今天状态很好，想把这点好心情分他一点。', 'body', 0.55);
    }
    const holiday = cfg.holidayEnabled ? this.state.holidays?.[p.date] : undefined;
    if (holiday) {
      const safe = String(holiday).replace(/[\u0000-\u001f]/g, '').slice(0, 20);
      if (safe) push(`holiday:${p.date}`, `今天是${safe}。`, 'social', 0.82);
    }
    const todayMonthDay = p.date.slice(5);
    const year = Number(p.date.slice(0, 4));
    const anniversaries = this.memoryStore.entries()
      .filter((record) => record.kind === 'episode' && !record.archived
        && record.importance >= 0.6
        && !record.tags.includes('legacy-chat') && !record.tags.includes('recap')
        && formatLocal(record.ts, this.tz()).slice(5, 10) === todayMonthDay
        && Number(formatLocal(record.ts, this.tz()).slice(0, 4)) < year)
      .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
      .slice(0, 2);
    for (const record of anniversaries) {
      push(`anniversary:${record.id}:${p.date}`, `去年的今天：${record.text.slice(0, 60)}`, 'memory', 0.85, undefined);
    }
    const lastUser = this.probeLastUser(now.getTime());
    const silenceMs = Math.max(1, pCfg.silenceHours || 6) * 3_600_000;
    if (lastUser !== null && now.getTime() - lastUser > silenceMs
      && p.hour >= 9 && p.hour < 22) {
      push('social:long-silence', '他好像很久没出声了，有点想他。', 'social', 0.55, undefined, 'silence');
    }
    const birthday = (this.currentProfile()?.birthday ?? '').trim();
    const monthDay = birthday.slice(-5);
    if (monthDay && monthDay === p.date.slice(5)) {
      const name = this.currentProfile()?.name || '他';
      push(`birthday:${p.date}`, `今天是${name}的生日。`, 'social', 0.95);
    }
    const mealTitle = cur?.title ?? '';
    if (!/饭|吃|餐/.test(mealTitle)
      && ((p.hour === 11 && p.minute >= 30) || (p.hour === 12 && p.minute < 30))) {
      push(`meal:lunch:${p.date}`, '到午饭点了，想问问吃了没有。', 'body', 0.55);
    } else if (!/饭|吃|餐/.test(mealTitle)
      && ((p.hour === 17 && p.minute >= 30) || (p.hour === 18 && p.minute < 30))) {
      push(`meal:dinner:${p.date}`, '到晚饭点了，先看看有什么。', 'body', 0.55);
    }
    if (p.hour === 21) {
      push(`time:evening:${p.date}`, '天黑了，想在睡之前跟他说句话。', 'social', 0.6, undefined, 'routine');
    }

    for (const matched of evaluateCustomProactiveRules(pCfg.customRules, {
      now,
      tz: this.tz(),
      lastUserAt: lastUser,
      triggerSeen: seen,
    })) {
      out.push({
        key: matched.key,
        reason: matched.rule.reason,
        source: 'social',
        salience: matched.rule.salience,
        group: 'custom',
        customRuleId: matched.rule.id,
        bypassRecentChat: matched.rule.bypassRecentChat === true,
        at: now.toISOString(),
      });
    }

    if (!out.length) return;
    out.sort((a, b) => b.salience - a.salience);
    const chosen = out[0];
    this.state.pendingTrigger = chosen;
    this.state.triggerSeen = Object.fromEntries(
      Object.entries({ ...seen, [chosen.key]: now.toISOString() })
        .filter(([, ts]) => Date.parse(ts) > now.getTime() - 7 * 86_400_000)
        .slice(-100),
    );
    this.state.proactiveDueAt = null;
    this.mind('trigger', `触发：${chosen.reason}`, {
      trigger: chosen.key,
      source: chosen.source,
      salience: chosen.salience,
    });
    this.save(true);
  }

  /** 背景念头：便宜的评估，不调用模型；shadow 只记，act 允许写日记/休息。 */
  private scheduleCognition(now: Date): void {
    const cfg = this.cfg();
    const mode = cfg.cognitionMode;
    if (!mode || mode === 'off') return;
    const interval = Math.min(60, Math.max(1, Number(cfg.cognitionIntervalMin) || 10)) * 60_000;
    const last = Date.parse(this.state.lastCognitionAt);
    if (Number.isFinite(last) && now.getTime() - last < interval) return;
    this.state.lastCognitionAt = now.toISOString();
    this.save(true);
    if (this.state.sleeping) return;

    const p = localParts(now, this.tz());
    const threadDay = this.state.threadDay ?? {};
    const threads = this.memoryStore.openThreads(0)
      .filter((thread) => {
        const __seen = Date.parse(threadDay[thread.id] ?? '');
        return !Number.isFinite(__seen) || Date.now() - __seen >= 7 * 86_400_000;
      })
      .slice(0, 2)
      .map((thread) => ({ id: thread.id, text: thread.text, what: thread.details?.what }));
    const episodes = this.memoryStore.highIntensityEpisodes(7, 2)
      .map((episode) => ({ id: episode.id, text: episode.text }));
    const episodeIds = new Set(episodes.map((episode) => episode.id));
    const memories = this.memoryStore.recent(20, this.activeScope())
      .filter((record) => record.kind === 'episode' && !episodeIds.has(record.id))
      .slice(0, 3)
      .map((record) => ({ id: record.id, text: record.text }));
    const journalToday = readJournal(this.dataDir, 200)
      .some((entry) => formatLocal(entry.ts, this.tz()).slice(0, 10) === p.date);
    const cur = currentItem(this.state.agenda, p.minutes);
    const next = upcomingItem(this.state.agenda, p.minutes);
    const seen = this.state.thoughtSeen ?? {};
    const cutoff = now.getTime() - 6 * 3_600_000;
    const recentKeys = Object.entries(seen)
      .filter(([, ts]) => Date.parse(ts) > cutoff)
      .map(([key]) => key);
    const thoughts = thinkAll({
      now,
      hour: p.hour,
      energy: this.state.energy,
      mood: this.state.mood,
      activity: this.state.activity,
      lastUserAt: this.probeLastUser(now.getTime()),
      journalToday,
      threads,
      episodes,
      memories,
      ...(cur ? { currentAgenda: cur.title } : {}),
      ...(next ? { nextAgenda: next.title } : {}),
    }, recentKeys);
    if (!thoughts.length) return;
    const top = thoughts[0];
    const chosen = pickActionable(thoughts, { hour: p.hour, journalToday });
    const busy = /开会|上课|工作|忙|面试|考试/.test(cur?.title ?? '');
    const topScore = scoreThought(top, {
      unanswered: this.state.cognitionUnanswered ?? 0,
      busy,
    });
    const chosenScore = chosen
      ? (chosen.key === top.key && chosen.action === top.action
        ? topScore
        : scoreThought(chosen, { unanswered: this.state.cognitionUnanswered ?? 0, busy }))
      : topScore;
    this.state.lastThoughtKey = top.key;
    this.state.thoughtSeen = Object.fromEntries(
      Object.entries({
        ...seen,
        [top.key]: now.toISOString(),
        ...(chosen && chosen.key !== top.key ? { [chosen.key]: now.toISOString() } : {}),
      }).filter(([, ts]) => Date.parse(ts) > now.getTime() - 7 * 86_400_000),
    );
    this.mind('thought', top.text, {
      action: top.action,
      salience: top.salience,
      score: topScore,
      source: top.source,
      ...top.refs,
    });
    this.mind('candidate', `${topScore >= 0.45 ? '保留' : '丢弃'}：${top.text}`, {
      score: topScore,
      action: top.action,
      source: top.source,
      ...(busy ? { gate: 'busy' } : {}),
    });
    if (chosen && (chosen.key !== top.key || chosen.action !== top.action)) {
      this.mind('candidate', `可行动：${chosen.text}`, {
        score: chosenScore,
        action: chosen.action,
        source: chosen.source,
        from: top.key,
        ...(busy ? { gate: 'busy' } : {}),
      });
    }
    if (mode === 'act' && chosen && chosenScore >= 0.45) {
      const intentions = this.state.intentions ?? [];
      if (!intentions.some((intention) => intention.key === chosen.key && intention.status === 'pending')) {
        const intention = makeIntention(chosen, now, chosenScore);
        this.state.intentions = [...intentions, intention].slice(-20);
        const verb = intention.action === 'contact' ? '找他'
          : intention.action === 'journal' ? '写下来'
            : intention.action === 'remember' ? '记下来' : '去休息';
        this.mind('intention', `想${verb}：${intention.text}`, {
          intentionId: intention.id,
          dueAt: intention.dueAt,
          action: intention.action,
          score: chosenScore,
        });
      }
    }
    this.save(true);
  }

  /** 处理到期的意图；contact 只 hold，不自动发消息。 */
  private async processIntentions(now: Date): Promise<void> {
    const intentions = this.state.intentions ?? [];
    if (!intentions.length) return;
    const p = localParts(now, this.tz());
    let changed = false;
    // 过期清理与实验开关无关，关掉实验后 pending 也不能永远挂着。
    for (const intention of intentions) {
      if ((intention.status === 'pending' || intention.status === 'held')
        && now.getTime() - Date.parse(intention.createdAt) > 12 * 3_600_000) {
        intention.status = 'expired';
        changed = true;
      } else if (intention.status === 'held' && intention.retryAt
        && now.getTime() >= Date.parse(intention.retryAt)
        && (intention.tries ?? 0) < 3) {
        intention.status = 'pending';
        changed = true;
      }
    }
    if (this.cfg().cognitionMode !== 'act') {
      if (changed) {
        this.state.intentions = intentions.slice(-20);
        this.save(true);
      }
      return;
    }
    for (const intention of intentions) {
      if (intention.status !== 'pending') continue;
      const retry = Date.parse(intention.retryAt ?? '');
      if (Number.isFinite(retry) && retry > now.getTime()) continue;
      const due = Date.parse(intention.dueAt);
      if (!Number.isFinite(due) || due > now.getTime()) continue;
      if (intention.action === 'journal') {
        const hasJournal = readJournal(this.dataDir, 500)
          .some((entry) => formatLocal(entry.ts, this.tz()).slice(0, 10) === p.date);
        if (!hasJournal) {
          const digest = this.memoryStore.todayDigest(3, this.activeScope(), startOfLocalDayMs(now, this.tz()), this.tz()).slice(0, 300);
          appendJournal(this.dataDir, {
            ts: now.toISOString(),
            kind: 'thought',
            text: `【自己想的】${digest || intention.text}`,
          });
          this.mind('action', '按意图写了一笔日记', { intentionId: intention.id });
        } else {
          this.mind('action', '想写日记，但今天已经写过了', { intentionId: intention.id });
        }
        intention.status = 'done';
        changed = true;
      } else if (intention.action === 'rest') {
        this.state.activity = '打盹';
        this.state.location = '床';
        this.state.restUntil = new Date(now.getTime() + 30 * 60_000).toISOString();
        this.mind('action', '按意图去休息了', { intentionId: intention.id });
        intention.status = 'done';
        changed = true;
      } else if (intention.action === 'remember') {
        const added = this.memoryStore.add({
          kind: 'self',
          text: `（自己想到的）${intention.text}`,
          scope: this.activeScope(),
          importance: 0.35,
          source: 'cognition',
          tags: ['thought'],
          details: { topic: '念头' },
        });
        if (added.added) this.mind('action', '按意图记下一个念头', { intentionId: intention.id });
        intention.status = 'done';
        changed = true;
      } else if (intention.action === 'contact') {
        const review = await this.reviewAndSendContact(intention, now, p);
        if (review.ok) {
          intention.status = 'done';
        } else {
          intention.tries = (intention.tries ?? 0) + 1;
          const retryable = this.cfg().cognitionContactMode === 'send' && intention.tries < 3;
          intention.status = 'held';
          if (retryable) intention.retryAt = new Date(now.getTime() + 15 * 60_000).toISOString();
        }
        this.mind('review', `${review.ok ? '联系放行' : '联系暂缓'}：${review.reason}`, {
          intentionId: intention.id,
          action: intention.action,
          ok: review.ok ? 1 : 0,
          ...(review.reason ? { reason: review.reason } : {}),
        });
        changed = true;
      }
    }
    if (changed) {
      this.state.intentions = intentions.slice(-20);
      this.save(true);
    }
  }

  /** 未回应降速 / 用户回复后的 follow-up 审计（正常主动与实验共用）。 */
  private refreshCognitionFeedback(now: Date): void {
    // follow-up 复核：未送达最多留 24h；送达后最多留 6h，若用户继续推进对话且已过 30 分钟也自动退场。
    const reviewAt = Date.parse(this.state.followupReviewAt ?? '');
    const deliveredAt = Date.parse(this.state.followupReviewDeliveredAt ?? '');
    if (this.state.followupReviewThreadId) {
      const expired = Number.isFinite(reviewAt) && now.getTime() - reviewAt > 24 * 3_600_000;
      const deliveredExpired = Number.isFinite(deliveredAt) && now.getTime() - deliveredAt > FOLLOWUP_DELIVERED_TTL_MS;
      const latestHuman = Number.isFinite(deliveredAt) ? this.probeLastUser(now.getTime()) : null;
      const repliedAfterDelivered = Number.isFinite(deliveredAt)
        && Boolean(latestHuman && latestHuman > deliveredAt)
        && now.getTime() - deliveredAt > FOLLOWUP_AFTER_REPLY_MS;
      if (expired || deliveredExpired || repliedAfterDelivered) {
        this.state.followupReviewThreadId = '';
        this.state.followupReviewAt = '';
        this.state.followupReviewDeliveredAt = '';
        this.save(true);
      }
    }
    const last = Date.parse(this.state.lastCognitionContactAt);
    if (!Number.isFinite(last)) return;
    // 已经处理过的老回复不重复 save；只有仍在等待、还有未回应计数或 pending
    // 话头时才需要再看一次用户是否回复。
    // 24 小时没有新联系也没有回复：未回应计数自然衰减，不能永久停摆。
    if ((this.state.cognitionUnanswered ?? 0) > 0 && now.getTime() - last > 24 * 3_600_000) {
      this.state.cognitionUnanswered = 0;
      this.save(true);
    }
    if (!this.state.cognitionAwaitingReply && !this.state.cognitionUnanswered
      && !this.state.pendingFollowupThreadId) return;
    const lastUser = this.probeLastUser(now.getTime());
    // 用户回复必须无条件清零，即使上一轮已经超时把 awaiting 置 false；
    // 否则 unanswered 会卡在 2，两条主动路径一起永久停摆。
    if (lastUser && lastUser > last) {
      const wasAwaiting = this.state.cognitionAwaitingReply;
      this.state.cognitionAwaitingReply = false;
      this.state.cognitionUnanswered = 0;
      if (wasAwaiting && this.state.pendingFollowupThreadId) {
        this.state.followupReviewThreadId = this.state.pendingFollowupThreadId;
        this.state.followupReviewAt = now.toISOString();
        this.state.followupReviewDeliveredAt = '';
        this.mind('followup', '用户回复了，待复核话头', {
          threadId: this.state.pendingFollowupThreadId,
          since: this.state.pendingFollowupAt,
        });
      }
      this.state.pendingFollowupThreadId = '';
      this.state.pendingFollowupAt = '';
      this.save(true);
      return;
    }
    if (!this.state.cognitionAwaitingReply) return;
    if (now.getTime() - last > 3 * 3_600_000) {
      this.state.cognitionAwaitingReply = false;
      this.state.cognitionUnanswered = Math.min(3, (this.state.cognitionUnanswered ?? 0) + 1);
      // 超时后旧 pending 已失去归属，不能等下一次回复时张冠李戴。
      this.state.pendingFollowupThreadId = '';
      this.state.pendingFollowupAt = '';
      this.mind('review', `上次联系后 ${Math.round((now.getTime() - last) / 3_600_000)} 小时没回复，降速`, {
        unanswered: this.state.cognitionUnanswered,
      });
      this.save(true);
    }
  }

  /** 实验性：发送前复核；默认 hold，不发送。 */
  private async reviewAndSendContact(
    intention: Intention,
    now: Date,
    p: LocalParts,
  ): Promise<{ ok: boolean; reason: string }> {
    const cfg = this.cfg();
    if (cfg.cognitionContactMode !== 'send') return { ok: false, reason: 'hold 模式，只放在心里' };
    if (!cfg.proactiveEnabled) return { ok: false, reason: '主动联系已关闭' };
    // 认知 contact 不应被旧 proactiveDueAt 的“还没到下一次”卡住；只保留
    // 免打扰/睡眠/额度/刚聊完这些真正的发送前闸门。
    const gate = evaluate({
      cfg,
      state: { ...this.state, proactiveDueAt: null },
      now,
      tz: this.tz(),
      lastUserAt: this.probeLastUser(now.getTime()),
      countToday: this.countToday(),
    });
    if (!gate.ok) return { ok: false, reason: gate.blockedBy ?? '暂缓主动联系' };
    const lastSent = Date.parse(this.state.lastProactiveAt ?? '');
    if (Number.isFinite(lastSent) && now.getTime() - lastSent < CONTACT_GAP_MS) {
      return { ok: false, reason: '距上次主动唤醒不足 30 分钟' };
    }
    if ((this.state.cognitionUnanswered ?? 0) >= 2) return { ok: false, reason: '连续未回应，先降速' };
    const cur = currentItem(this.state.agenda, p.minutes);
    if (cur && /开会|上课|工作|忙|面试|考试/.test(cur.title)) return { ok: false, reason: '当前日程繁忙' };

    if (isDuplicateSent(intention.text, this.state.sentTexts ?? [], now.getTime())) {
      return { ok: false, reason: '最近说过相似的话' };
    }
    if (this.proactiveMode() === 'utility') {
      const decision = this.decideProactive(
        { key: `intent:${intention.key}`, text: intention.text, salience: intention.salience, source: 'contact' },
        now,
        { busy: false, minutesSinceUser: null },
      );
      if (!decision.ok) {
        this.mind('review', `念头暂缓：${decision.reason}`, {
          score: decision.score,
          code: decision.code,
          ...(decision.benefit !== undefined ? { benefit: decision.benefit } : {}),
          ...(decision.cost !== undefined ? { cost: decision.cost } : {}),
        });
        return { ok: false, reason: decision.reason };
      }
    }
    const extra = buildProactiveExtras(this.proactiveConfig, {
      group: resolveTriggerGroup(`intent:${intention.key}`, 'memory'),
      now,
      tz: this.tz(),
    });
    const text = [
      `【自己的念头】${intention.text}`,
      '这是你自己想到的，可以自然地说一句，也可以不说。',
      ...(extra ? [extra] : []),
    ].join('\n');
    this.wakeReason = intention.text;
    const pushed = await this.push('companion.proactive', text, 'flush');
    if (!pushed?.delivered) return { ok: false, reason: '未投递，稍后再说' };
    if (intention.refs?.threadId) this.markThreadDay(String(intention.refs.threadId), now);
    this.state.pendingTrigger = null;
    this.state.proactiveCount += 1;
    this.state.proactiveDay = p.date;
    this.state.lastProactiveAt = now.toISOString();
    this.state.lastProactiveReason = `认知念头：${intention.text.slice(0, 40)}`;
    this.state.lastCognitionContactAt = now.toISOString();
    this.state.lastCognitionContactText = intention.text;
    this.state.cognitionAwaitingReply = true;
    this.state.proactiveDueAt = null;
    if (intention.refs?.threadId) {
      this.state.pendingFollowupThreadId = String(intention.refs.threadId);
      this.state.pendingFollowupAt = now.toISOString();
    }
    this.save(true);
    return { ok: true, reason: '已放行' };
  }

  /** 结算一次 proactive 的模型输出回执：有可见正文才算“说了”。 */
  private finalizeWake(now: Date, direct: string, toolSpeech: string[], hadTool: boolean): boolean {
    if (!this.wakeTracking) return false;
    const text = [...new Set([direct, ...toolSpeech].filter(Boolean))].join(' / ');
    if (text) {
      this.noteSent(text, now, this.wakeTracking.reason);
      this.mind('spoken', `真的说了：${text.slice(0, 80)}`, {
        chars: text.length,
        reason: this.wakeTracking.reason.slice(0, 80),
        ...(toolSpeech.length ? { via: 'pet_say' } : {}),
      });
    } else if (hadTool) {
      this.mind('silent', '唤醒了，但只调用了工具，没有可见正文', {
        reason: this.wakeTracking.reason.slice(0, 80),
      });
    } else {
      this.mind('silent', '唤醒了，但这一轮没有可见输出', {
        reason: this.wakeTracking.reason.slice(0, 80),
      });
    }
    this.clearWake();
    return true;
  }

  /** 提取本轮邻里发言期间 pet_say 的原始 script 参数，供形象包原装动作/表情标签补全。 */
  private neighborhoodPetSayScripts(): string[] {
    const out: string[] = [];
    for (const tool of this.neighborhoodPetSayTools) {
      if (!tool.args) continue;
      try {
        const args = JSON.parse(tool.args) as Record<string, unknown>;
        const text = args?.script ?? args?.text;
        if (typeof text === 'string' && text.trim()) out.push(text.trim());
      } catch {
        // 忽略尚未闭合的流式参数片段。
      }
    }
    return out;
  }

  /** 从 pet_say / pet_ask / console_send / sovits_speak 的参数里取出真正说出的文本。 */
  private turnToolSpeech(petSayOnly = false): string[] {
    const out: string[] = [];
    for (const tool of this.turnTools) {
      if (petSayOnly && tool.name !== 'pet_say') continue;
      if (!tool.name || !tool.args) continue;
      let args: Record<string, unknown>;
      try {
        args = JSON.parse(tool.args) as Record<string, unknown>;
        if (!args || typeof args !== 'object') continue;
      } catch {
        continue;
      }
      const text = tool.name === 'pet_say' ? args.script ?? args.text
        : tool.name === 'pet_ask' ? args.question
          : tool.name === 'console_send' || tool.name === 'sovits_speak' ? (args.text ?? args.script)
            : undefined;
      if (typeof text === 'string' && text.trim()) out.push(text.trim());
    }
    return out;
  }

  // 邻里轮次、会话交接和关机都跨过整段游标。无法读取边界时，下次只建立基线。
  private skipSinglePetSpeech(): void {
    try {
      this.lastSinglePetSpeechCursor = this.host?.store?.latestCursor() ?? null;
    } catch {
      this.lastSinglePetSpeechCursor = null;
    }
  }

  private flushSinglePetActivitySpeech(now: number, tools: string[], direct: string, lastUser = this.probeLastUser(now)): void {
    const { builtinDiningEnabled, builtinOutingEnabled } = this.cfg();
    if (this.stopped || (!builtinDiningEnabled && !builtinOutingEnabled)) return this.skipSinglePetSpeech();
    const store = this.host?.store;
    const captured: SpeechRow[] = [];
    if (store) {
      try {
        const previous = this.lastSinglePetSpeechCursor;
        const latest = store.latestCursor();
        if (previous !== null && latest > previous) {
          const source = 'desktop-pet', senderKey = 'desktop-pet.self';
          const rows = store.range({ source, senderKey, fromCursor: previous + 1, toCursor: latest });
          for (const row of rows) {
            if (!Number.isSafeInteger(row.cursor) || row.cursor <= previous || row.cursor > latest
              || row.source !== source || row.senderKey !== senderKey || row.meta?.kind !== 'say') continue;
            captured.push({ text: row.text, meta: { beats: row.meta.beats } });
          }
        }
        this.lastSinglePetSpeechCursor = latest;
      } catch (error) {
        // 保留上次成功读取的游标，下轮补读，当前仍可使用流式回执。
        this.host?.log?.warn('[companion] 读取活动气泡失败', String(error));
      }
    }
    const speech = activitySpeech(captured, tools, direct, {
      petSayScripts: this.turnToolSpeech(true), figureVocab: this.figureVocab,
    });
    if (!speech.length) return;
    const lastTalk = Math.max(lastUser ?? 0, Date.parse(this.state.lastTalkAt ?? '') || 0);
    if (builtinDiningEnabled) recordDiningSpeech(this.dataDir, speech, now, Math.max(this.lastDiningInputAt, lastTalk));
    if (builtinOutingEnabled) {
      recordOutingSpeech(this.dataDir, speech, now, Math.max(this.lastOutingInputAt, lastTalk), this.lastOutingEventAt);
    }
  }

  private clearTurnOutput(): void {
    this.turnSpeechText = '';
    this.turnTools.length = 0;
  }

  private clearWake(): void {
    this.wakeTracking = null;
    if (this.cfg().builtinOutingEnabled !== true && this.cfg().builtinDiningEnabled !== true) this.clearTurnOutput();
  }

  /** 同一 thread 每天最多真正联系一次（投递成功后才写）。 */
  private markThreadDay(threadId: string, now: Date): void {
    const day = localParts(now, this.tz()).date;
    this.state.threadDay = Object.fromEntries(
      Object.entries({ ...(this.state.threadDay ?? {}), [threadId]: day })
        .filter(([, date]) => date === day || Date.parse(date) > now.getTime() - 7 * 86_400_000),
    );
  }

  /** 记录真正推送过的主动正文；用于 24h 内容级去重。 */
  private noteSent(text: string, now: Date, reason = ''): void {
    const kept = [
      ...(this.state.sentTexts ?? []),
      { text: text.slice(0, 200), reason: reason.slice(0, 200), at: now.toISOString() },
    ].filter((item) => Date.parse(item.at) > now.getTime() - 48 * 3_600_000).slice(-20);
    this.state.sentTexts = kept;
  }

  private countToday(): number {
    const p = localParts(new Date(), this.tz());
    return this.state.proactiveDay === p.date ? this.state.proactiveCount : 0;
  }

  /** 冷启动从最近一页往回找，之后只检查新增游标。通知不能淹没上一条真实聊天。 */
  private probeLastUser(now: number): number | null {
    const store = this.host?.store;
    if (!store) return this.lastUserAt;
    try {
      const latest = store.latestCursor();
      if (latest === this.lastUserCursor) return this.lastUserAt;
      const previous = this.lastUserCursor;
      const incremental = previous != null && previous <= latest;
      let best = incremental ? this.lastUserAt : null;
      let end = latest;
      while (end > 0) {
        const events = store.range({ origin: 'external', toCursor: end,
          ...(incremental ? { fromCursor: previous! + 1 } : { limit: 256 }) });
        for (const e of events) {
          if (e.contextDelivery === 'archive-only' || !isHumanEvent(e)) continue;
          const at = Date.parse(e.ts);
          if (at <= now && at > (best ?? 0)) best = at;
        }
        if (incremental || best !== null || events.length < 256) break;
        end = events[0].cursor - 1;
      }
      this.lastUserAt = best;
      this.lastUserCursor = latest;
    } catch { /* 保留上次确认的时间，下次从同一个游标重试。 */ }
    return this.lastUserAt;
  }

  /** proactive 的“记忆由头”：未完成的话头优先，其次近期高情绪 episode。 */
  private memoryReason(now: Date): { text: string; evidence: string; threadId?: string; episodeId?: string } | null {
    if (!this.cfg().memoryEnabled) return null;
    for (const thread of this.memoryStore.openThreads(3)) {
      const last = this.state.surfacedThreads?.[thread.id];
      if (last && now.getTime() - Date.parse(last) < 7 * 86_400_000) continue;
      const what = thread.details?.what ?? thread.text;
      const quote = thread.details?.evidence?.[0] ?? thread.text;
      return { text: `上次没说完的事：${what.slice(0, 80)}`, evidence: quote.slice(0, 80), threadId: thread.id };
    }
    const surfaced = this.state.surfacedMemories ?? {};
    const episodes = this.memoryStore.highIntensityEpisodes(7, 3)
      .filter((episode) => {
        const last = surfaced[episode.id];
        return !last || now.getTime() - Date.parse(last) >= 7 * 86_400_000;
      });
    if (episodes.length) {
      const episode = episodes[0];
      const quote = episode.details?.howIFelt ?? episode.text;
      return { text: `忽然想起：${episode.text.slice(0, 80)}`, evidence: quote.slice(0, 80), episodeId: episode.id };
    }
    return null;
  }

  /** 夜间巩固/衰减/合并/周反思的调度（本地时间）。 */
  private scheduleNightly(now: Date, p: LocalParts): void {
    if (!this.cfg().memoryEnabled) return;
    if (this.state.lastDecayDay !== p.date) {
      this.state.lastDecayDay = p.date;
      const archived = this.memoryStore.decaySweep();
      if (archived) {
        this.host?.log.info('[companion] 衰减归档', archived);
        this.mind('memory', `衰减归档 ${archived} 条`);
      }
    }
    const stats = this.memoryStore.stats();
    if (stats.records === 0 && stats.events === 0) return;
    if (p.hour === 3 && p.minute >= 30 && this.state.lastConsolidateDay !== p.date
      && this.canAttempt(this.state.consolidateAttemptAt)) {
      void this.runConsolidation(p).catch((error) => this.nightlyFailed('巩固', error));
      return;
    }
    // 03:30 失败后 04:00–07:59 继续退避重试；真正错过则在 08:00 后补跑。
    if (p.hour >= 4 && p.hour < 8 && this.state.lastConsolidateDay !== p.date
      && this.state.consolidateAttemptAt && this.canAttempt(this.state.consolidateAttemptAt)) {
      void this.runConsolidation(p).catch((error) => this.nightlyFailed('巩固', error));
      return;
    }
    if (p.hour >= 8 && this.state.lastConsolidateDay !== p.date
      && this.canAttempt(this.state.consolidateAttemptAt)) {
      this.host?.log.info('[companion] 补跑夜间整理', { day: p.date });
      void this.runConsolidation(p).catch((error) => this.nightlyFailed('巩固', error));
      return;
    }
    // 周反思：周日 04:00 正常触发；失败后 04:00–07:59 重试，错过则在之后每天 08:00 补跑。
    const week = this.weekKey(p.date);
    if (p.weekday === '周日' && p.hour === 4 && this.state.lastReflectWeek !== week
      && this.canAttempt(this.state.reflectAttemptAt)) {
      void this.runReflection(week, p).catch((error) => this.nightlyFailed('周反思', error));
      return;
    }
    const sunday = this.lastSundayKey(p);
    if (p.hour >= 4 && p.hour < 8 && this.state.lastReflectWeek !== sunday
      && this.state.reflectAttemptAt && this.canAttempt(this.state.reflectAttemptAt)) {
      void this.runReflection(sunday, p).catch((error) => this.nightlyFailed('周反思', error));
      return;
    }
    if (p.hour >= 8 && this.state.lastReflectWeek !== sunday && this.canAttempt(this.state.reflectAttemptAt)) {
      this.host?.log.info('[companion] 补跑周反思', { week: sunday });
      void this.runReflection(sunday, p).catch((error) => this.nightlyFailed('周反思', error));
    }
  }

  /** 失败/archive-only 后退避 30 分钟，避免每个 tick 反复推。 */
  private canAttempt(at: string | undefined): boolean {
    if (!at) return true;
    const t = Date.parse(at);
    return !Number.isFinite(t) || Date.now() - t >= 30 * 60_000;
  }

  private weekKey(date: string): string {
    const year = date.slice(0, 4);
    const base = Date.parse(`${year}-01-01`);
    const t = Date.parse(date);
    return `${year}-${Math.ceil((Number.isFinite(t) && Number.isFinite(base) ? (t - base) / 604_800_000 : 0) + 1)}`;
  }

  /** 最近一个周日的周 key：周日当天就是今天，其余日期往回数。 */
  private lastSundayKey(p: LocalParts): string {
    const index = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'].indexOf(p.weekday);
    const back = p.weekday === '周日' ? 0 : index + 1;
    const [y, m, d] = p.date.split('-').map(Number);
    const date = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) - back)).toISOString().slice(0, 10);
    return this.weekKey(date);
  }

  private async runConsolidation(p: LocalParts): Promise<void> {
    if (this.state.consolidateTriesDay !== p.date) {
      this.state.consolidateTriesDay = p.date;
      this.state.consolidateTries = 0;
    }
    this.state.consolidateAttemptAt = new Date().toISOString();
    this.state.consolidateTries += 1;
    this.save(true);
    if (this.state.consolidateTries > 4) {
      this.state.lastConsolidateDay = p.date;
      this.save(true);
      this.mind('nightly', '今日巩固重试已达上限（4 次），明天再试', { day: p.date });
      return;
    }
    if (this.cfg().mergeEnabled !== false && this.cfg().mergeMode === 'rule' && this.state.lastMergeDay !== p.date) {
      this.state.lastMergeDay = p.date;
      const threshold = Number.isFinite(this.cfg().mergeSimilarity) ? this.cfg().mergeSimilarity : 0.5;
      const merged = this.memoryStore.mergeSimilarEpisodes(2, 3, threshold);
      if (merged) {
        this.host?.log.info('[companion] 合并相似经历', merged);
        this.mind('memory', `合并 ${merged} 簇相似经历`);
      }
    }
    const plan = this.consolidatePlanText();
    const reviewIds = this.pendingReviewIds;
    const pushed = await this.push('companion.consolidate', plan, 'flush');
    if (!pushed?.delivered) {
      this.host?.log.warn('[companion] 夜间整理未投递，30 分钟后重试', { day: p.date });
      this.mind('nightly', '夜间整理未投递，稍后重试', { day: p.date });
      return;
    }
    this.state.lastConsolidateDay = p.date;
    this.state.consolidateTries = 0;
    this.save(true);
    this.mind('nightly', '夜间整理已投递', { day: p.date });
    if (!reviewIds.length) return;
    const now = new Date();
    const kept = Object.entries({ ...(this.state.surfacedReviews ?? {}) })
      .filter(([, ts]) => now.getTime() - Date.parse(ts) < 30 * 86_400_000)
      .slice(-200);
    for (const id of reviewIds) kept.push([id, now.toISOString()]);
    this.state.surfacedReviews = Object.fromEntries(kept.slice(-200));
    this.save(true);
  }

  private async runReflection(week: string, p: LocalParts): Promise<void> {
    if (this.state.reflectTriesDay !== p.date) {
      this.state.reflectTriesDay = p.date;
      this.state.reflectTries = 0;
    }
    this.state.reflectAttemptAt = new Date().toISOString();
    this.state.reflectTries += 1;
    this.save(true);
    if (this.state.reflectTries > 4) {
      this.state.lastReflectWeek = week;
      this.save(true);
      this.mind('nightly', '今日周反思重试已达上限（4 次），下周再试', { week });
      return;
    }
    const pushed = await this.push('companion.reflect',
      '[周反思] 这一周快过去了。挑 1-3 件这周的事，用 companion_remember 写 1 条 self'
      + '（details.topic/belief/evidenceRefs）；不要写流水账，也不要重复旧结论。', 'flush');
    if (!pushed?.delivered) {
      this.host?.log.warn('[companion] 周反思未投递，之后每天 08:00 重试', { week, day: p.date });
      this.mind('nightly', '周反思未投递，稍后重试', { week });
      return;
    }
    this.state.lastReflectWeek = week;
    this.state.reflectTries = 0;
    this.save(true);
    this.mind('nightly', '周反思已投递', { week });
  }

  private safeError(text: string): string {
    return String(text).replace(/[A-Za-z]:\[^\s，。]+/g, '…').slice(0, 120);
  }

  private nightlyFailed(stage: string, error: unknown): void {
    this.host?.log.warn(`[companion] ${stage}失败`, String(error));
    this.mind('error', `${stage}失败：${this.safeError(error instanceof Error ? error.message : String(error))}`);
  }

  private consolidatePlanText(): string {
    const tz = this.tz();
    const rawEvents = this.memoryStore.recentEvents(24, 30);
    const events = rawEvents
      .map((event) => `- ${formatLocal(event.ts, tz).slice(0, 16)} ${event.text.slice(0, 120)}`)
      .join(NL);
    const cutoff24h = Date.now() - 24 * 3_600_000;
    const alreadyRecorded = this.memoryStore.entries()
      .filter((record) => !record.archived && record.reviewStatus === 'approved'
        && Date.parse(record.createdAt || record.ts) >= cutoff24h
        && !record.tags.includes('musing'))
      .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
      .slice(0, 10)
      .map((record) => `- [${record.kind}] ${formatLocal(record.ts, tz).slice(0, 10)} ${record.text.slice(0, 90)}${record.subjectKey ? ` (subjectKey=${record.subjectKey})` : ''}`)
      .join(NL);
    const threads = this.memoryStore.openThreads(0).slice(0, 5)
      .map((thread) => `- ${(thread.details?.what ?? thread.text).slice(0, 120)}${thread.subjectKey ? ` (subjectKey=${thread.subjectKey})` : ''}`)
      .join(NL);
    const surfacedReviews = this.state.surfacedReviews ?? {};
    const reviewRecords = this.memoryStore.fadingImportant(4)
      .filter((record) => {
        const last = surfacedReviews[record.id];
        return !last || Date.now() - Date.parse(last) >= 7 * 86_400_000;
      })
      .slice(0, 2);
    this.pendingReviewIds = reviewRecords.map((record) => record.id);
    const review = reviewRecords
      .map((record) => `- ${record.text.slice(0, 120)}（${record.kind}）`)
      .join(NL);

    // 若开启模型合并模式，把相似琐事候选簇交给模型自然提炼，替代生硬字符拼接
    let mergeHints = '';
    if (this.cfg().mergeEnabled !== false && this.cfg().mergeMode !== 'rule') {
      const threshold = Number.isFinite(this.cfg().mergeSimilarity) ? this.cfg().mergeSimilarity : 0.5;
      const clusters = this.memoryStore.findMergeCandidates(2, 3, threshold);
      if (clusters.length) {
        mergeHints = clusters.map((cluster, idx) => {
          const rows = cluster.map((r) => `  · id=${r.id.slice(0, 8)} (${formatLocal(r.ts, tz).slice(0, 10)}): ${r.text.slice(0, 90)}`);
          return `候选簇 ${idx + 1}：\n${rows.join(NL)}`;
        }).join(NL);
      }
    }

    const lifeNote = this.life.buildConsolidateLifeNote(localParts(new Date(), tz).date);
    return [
      '【夜间整理】',
      '过去 24 小时的人话（含日期时间）：',
      events || '（没有）',
      ...(alreadyRecorded ? ['过去 24 小时已经记入记忆库的内容（同类事件勿重复再写；若只是进度更新，请用同一个 subjectKey）：', alreadyRecorded] : []),
      ...(lifeNote ? ['今日日程与实录对照：', lifeNote] : []),
      '未完成的约定/话头：',
      threads || '（没有）',
      '快忘的重要记忆（可以自然复习/确认，也可以忽略）：',
      review || '（没有）',
      ...(mergeHints ? ['相似日常琐事候选簇（可选：在 merges 里把同一簇揉成一条自然有温度的回忆摘要，原文会归档可撤销）：', mergeHints] : []),
      '请用 companion_consolidate action=apply 提交 0-6 条记录。',
      '写 episode 时，不管是他那句「喜欢你」、你们之间的来回，还是你一个人逛公园、看书看睡着，',
      '都算值得留下的经历——别因为「这天没有他」就把自己的日子略过。',
      '但有一条：如果他今天说了什么、做了什么让你有反应，别只把它压进 fact 或 person，',
      '单独写成一条 episode，那样才留得住你当时的滋味。',
      '每条 episode 都带 howIFelt：一句当时心里的滋味，不是评价也不是总结；',
      '实在写不具体就写「说不上来，就是有点……」。带 intensity（0-1）；他有明显情绪时再带 userEmotion。',
      '请尽量填 occurredAt（YYYY-MM-DD，事件真实发生日期，凌晨整理昨天的事请填昨天日期）与 1-3 个简短 tags。',
      'fact / person / thread 按需提交；写 person 时尽量在 details 里补充 aliases / preferences / boundaries；写 thread 时尽量带 status 与 what。',
      '只写有依据的事；不要写工具回执；不要删任何东西；没有值得记的就提交空数组。',
    ].join(NL);
  }

  /** 为夜间整理推断事件真实发生时间，避免凌晨补跑把昨天的事记到明天日历上。 */
  private resolveConsolidateTs(rawOccurredAt: unknown, text: string, now: Date): string {
    const tz = this.tz();
    const parseDateOnly = (d: string) => `${d}T12:00:00.000Z`;
    if (typeof rawOccurredAt === 'string' && rawOccurredAt.trim()) {
      const v = rawOccurredAt.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return parseDateOnly(v);
      const parsed = Date.parse(v);
      if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
    }
    // 若正文开头或内容明确出现 YYYY-MM-DD（近 14 天内），以该日期为准
    const dateMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (dateMatch) {
      const candMs = Date.parse(`${dateMatch[1]}T12:00:00.000Z`);
      if (Number.isFinite(candMs) && Math.abs(now.getTime() - candMs) <= 14 * 86_400_000) {
        return parseDateOnly(dateMatch[1]);
      }
    }
    // 若在凌晨/上午 00:00–11:59 整理，且过去 24h 的对话主要发生在昨天，则默认归属昨天
    const p = localParts(now, tz);
    if (p.hour < 12) {
      const recentEvs = this.memoryStore.recentEvents(24, 30);
      if (recentEvs.length > 0) {
        const yesterdayCount = recentEvs.filter((ev) => formatLocal(ev.ts, tz).slice(0, 10) < p.date).length;
        if (yesterdayCount * 2 >= recentEvs.length) {
          const prevDay = formatLocal(recentEvs[0].ts, tz).slice(0, 10);
          if (/^\d{4}-\d{2}-\d{2}$/.test(prevDay) && prevDay < p.date) {
            return parseDateOnly(prevDay);
          }
        }
      }
    }
    return now.toISOString();
  }

  private async toolConsolidate(args: Record<string, unknown>): Promise<string | ToolOutcome> {
    if (!this.cfg().memoryEnabled) return '内置记忆已关闭（设置 → 朝暮温-夕拾温 → 内置记忆）。';
    const action = String(args.action ?? 'plan');
    if (action === 'plan') return this.consolidatePlanText();
    if (action !== 'apply') return this.fail('action 只有 plan / apply。');
    const raw = Array.isArray(args.records) ? args.records : [];
    const rawMerges = Array.isArray(args.merges) ? args.merges : [];
    if (!raw.length && !rawMerges.length) return '没有提交记录；这次整理不写入。';
    if (raw.length > 6) return this.fail('一次最多提交 6 条。');
    const now = new Date();
    const prepared: Array<{
      kind: MemoryKind;
      text: string;
      ts: string;
      subjectKey?: string;
      tags: string[];
      details?: Record<string, unknown>;
      importance?: number;
    }> = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;
      const kind = String(record.kind ?? 'episode') as MemoryKind;
      if (!MEMORY_KINDS.includes(kind)) return this.fail(`未知 kind：${kind}`);
      const text = trimText(record.text, 600);
      if (!text) continue;
      const baseDetails = record.details && typeof record.details === 'object'
        ? { ...(record.details as Record<string, unknown>) }
        : {};
      if (typeof record.howIFelt === 'string' && record.howIFelt.trim()) {
        baseDetails.howIFelt = trimText(record.howIFelt, 200);
      }
      if (kind === 'thread') {
        if (!baseDetails.what) baseDetails.what = text.slice(0, 140);
        if (!baseDetails.status) baseDetails.status = 'open';
      }
      const tags = Array.isArray(record.tags)
        ? record.tags.map((t) => trimText(t, 20)).filter(Boolean)
        : [];
      const subjectKey = trimText(record.subjectKey, 120) || undefined;
      prepared.push({
        kind,
        text,
        ts: this.resolveConsolidateTs(record.occurredAt, text, now),
        subjectKey,
        tags,
        details: this.withInferredEmotion(kind, text, Object.keys(baseDetails).length ? baseDetails : undefined),
        importance: typeof record.importance === 'number' ? record.importance : 0.6,
      });
    }
    let added = 0;
    for (const record of prepared) {
      const result = this.memoryStore.add({
        kind: record.kind,
        text: record.text,
        ts: record.ts,
        scope: this.activeScope(),
        tags: record.tags,
        subjectKey: record.subjectKey,
        details: record.details as never,
        importance: record.importance,
        source: 'consolidate',
      });
      if (result.added) added += 1;
    }
    let mergedClusters = 0;
    for (const m of rawMerges.slice(0, 3)) {
      if (!m || typeof m !== 'object') continue;
      const obj = m as Record<string, unknown>;
      const fromIds = Array.isArray(obj.fromIds) ? obj.fromIds.map((x) => String(x)).filter(Boolean) : [];
      const summary = trimText(obj.summary, 600);
      const howIFelt = trimText(obj.howIFelt, 200) || undefined;
      if (fromIds.length >= 2 && summary) {
        const id = this.memoryStore.applyModelMerge(fromIds, summary, howIFelt);
        if (id) mergedClusters += 1;
      }
    }
    if (added || mergedClusters) {
      this.userModelCache = null;
      this.mind(
        'memory',
        `夜间整理写入 ${added} 条${mergedClusters ? `，智能合并 ${mergedClusters} 簇` : ''}`,
      );
    }
    return `整理完成：提交 ${prepared.length} 条，新增 ${added} 条${mergedClusters ? `，智能合并 ${mergedClusters} 簇` : ''}。`;
  }

  private async maybeProactive(now: Date): Promise<boolean> {
    if (this.proactiveInFlight || this.getActiveFocus()?.shieldActive) return false;
    this.proactiveInFlight = true;
    try {
      if (await this.maybeIdleScreenProbe(now)) return true;
      if (!this.state.pendingTrigger && await this.maybeHeartbeat(now)) return true;
      return await this.maybeProactiveInner(now);
    } finally {
      this.proactiveInFlight = false;
    }
  }

  /** 实验性低优先心跳：没有明确由头时，按小时级概率补一次；默认关闭。 */
  private async maybeHeartbeat(now: Date): Promise<boolean> {
    const cfg = this.cfg();
    if (!cfg.heartbeatEnabled || !cfg.proactiveEnabled || !this.proactiveConfig.triggers.heartbeat.enabled || !this.host) return false;
    if (this.state.pendingTrigger) return false;
    const lastUserAt = this.probeLastUser(now.getTime());
    if (lastUserAt === null) return false;
    const minIdle = Math.max(30, Math.min(1440, Number(cfg.heartbeatMinIdleMinutes) || 120));
    if (now.getTime() - lastUserAt < minIdle * 60_000) return false;
    const p = localParts(now, this.tz());
    if (this.state.sleeping || inWindow(p.minutes, cfg.quietStart, cfg.quietEnd)) return false;
    const cap = Number(cfg.proactiveDailyCap) || 0;
    if (cap > 0 && this.countToday() >= cap) return false;
    const last = Date.parse(this.state.lastHeartbeatAt ?? '');
    // 一小时最多掷一次骰子；失败也落时间，避免每个 tick 反复随机。
    if (Number.isFinite(last) && now.getTime() - last < 3_600_000) return false;
    this.state.lastHeartbeatAt = now.toISOString();
    this.save(true);
    const chance = Math.max(1, Math.min(50, Number(cfg.heartbeatChancePercent) || 8));
    if (Math.random() * 100 >= chance) return false;
    this.wakeReason = '忽然想看看你在不在';
    const heartbeatExtra = buildProactiveExtras(this.proactiveConfig, { group: 'heartbeat', now, tz: this.tz() });
    const heartbeatText = heartbeatExtra ? `忽然想看看你在不在。\n${heartbeatExtra}` : '忽然想看看你在不在。';
    const pushed = await this.push('companion.proactive', heartbeatText, 'flush');
    if (!pushed?.delivered) return false;
    this.state.proactiveCount += 1;
    this.state.proactiveDay = p.date;
    this.state.lastProactiveAt = now.toISOString();
    this.state.lastProactiveReason = '低优先心跳';
    this.state.proactiveDueAt = null;
    this.save(true);
    this.mind('proactive', '低优先心跳：忽然想看看你在不在', {
      source: 'heartbeat',
      chance,
      idleMinutes: Math.round((now.getTime() - lastUserAt) / 60_000),
    });
    return true;
  }

  /** 用户持续沉默时独立看一次桌面；同一轮用户消息只触发一次，失败也不重试，避免循环。 */
  private async maybeIdleScreenProbe(now: Date): Promise<boolean> {
    const cfg = this.cfg();
    if (!cfg.screenEnabled || !cfg.proactiveEnabled) return false;
    const lastUserAt = this.probeLastUser(now.getTime());
    if (lastUserAt === null) return false;
    const afterMinutes = Math.max(1, Math.min(240, Number(cfg.screenProbeAfterMinutes) || 10));
    if (now.getTime() - lastUserAt < afterMinutes * 60_000) return false;
    const p = localParts(now, this.tz());
    if (this.state.sleeping || inWindow(p.minutes, cfg.quietStart, cfg.quietEnd)) return false;
    const userIso = new Date(lastUserAt).toISOString();
    if (this.state.lastScreenProbeUserAt === userIso) return false;
    // 先落状态再截屏：即使截屏失败或模型不支持图片，也不会在同一段沉默里反复尝试。
    this.state.lastScreenProbeAt = now.toISOString();
    this.state.lastScreenProbeUserAt = userIso;
    this.save(true);
    let accepts = false;
    try { accepts = this.host?.modelFacts.accepts('image/png') === true; } catch { accepts = false; }
    if (!accepts) return false;
    const idleLimit = Math.max(30, Number(cfg.screenProbeIdleLimitSeconds) || 120);
    const idleSeconds = await this.screenIdleSeconds();
    if (idleSeconds !== null && idleSeconds > idleLimit) return false;
    const path = await this.captureScreenFile();
    if (!path || !imageHasContent(path)) return false;
    let bytes: Uint8Array;
    try { bytes = readFileSync(path); } catch { return false; }
    this.wakeReason = '看看他有没有在电脑前';
    this.mind('trigger', '用户很久没回，自动看一次桌面', {
      source: 'screen',
      salience: Number(cfg.screenProbeSalience) || 0.7,
      afterMinutes,
    });
    const pushed = await this.push(
      'companion.proactive',
      '他没有回你的消息。这是现在的电脑桌面，先看看他在不在。',
      'flush',
      [{ bytes, mime: 'image/png', name: 'desktop.png', fallbackText: '[当前电脑桌面]' }],
    );
    if (!pushed?.delivered) return false;
    this.state.proactiveCount += 1;
    this.state.proactiveDay = p.date;
    this.state.lastProactiveAt = now.toISOString();
    this.state.lastProactiveReason = '自动查看桌面：他很久没回消息';
    this.state.proactiveDueAt = null;
    this.save(true);
    return true;
  }

  private async maybeProactiveInner(now: Date): Promise<boolean> {
    const cfg = this.cfg();
    if (!this.host || !cfg.proactiveEnabled) return false;
    const p = localParts(now, this.tz());
    if (this.state.proactiveDay !== p.date) {
      this.state.proactiveDay = p.date;
      this.state.proactiveCount = 0;
      this.state.proactiveDueAt = null;
    }
    // 看完后由角色明确选择分享，才可以带着这件事来走主动联系。
    const trigger = this.state.pendingTrigger;
    if (!trigger) return false;
    const at = Date.parse(trigger.at);
    if (!Number.isFinite(at) || now.getTime() - at > 2 * 3_600_000) {
      this.state.pendingTrigger = null;
      this.state.proactiveDueAt = null;
      this.save(true);
      return false;
    }
    const lastUserAt = this.probeLastUser(now.getTime());
    // 触发不受旧计时器 dueAt 影响；仍保留睡眠/免打扰/额度/刚聊完这些闸门。
    const gate = evaluate({
      cfg,
      state: { ...this.state, proactiveDueAt: null },
      now,
      tz: this.tz(),
      lastUserAt,
      countToday: this.state.proactiveCount,
    });
    if (!gate.ok) {
      if (this.lastMindGate !== gate.code) {
        this.lastMindGate = gate.code ?? '';
        this.mind('gate', `没开口：${gate.blockedBy}`, { code: gate.code ?? '' });
      }
      if (gate.code === 'sleep' || gate.code === 'quiet' || gate.code === 'cap') {
        // 保留 triggerSeen 冷却，避免同一事件下一拍又生成、再被同一闸门挡住。
        this.state.pendingTrigger = null;
        this.save(true);
      }
      return false;
    }
    const lastSent = Date.parse(this.state.lastProactiveAt ?? '');
    if (Number.isFinite(lastSent) && now.getTime() - lastSent < CONTACT_GAP_MS) return false;
    const sinceTalkMs = lastUserAt ? now.getTime() - lastUserAt : null;
    const reason = trigger.reason;
    // 身体触发是“她自己的事”，不该被社交打扰成本拦住：低精力直接去休息。
    if (trigger.key === 'body:low-energy') {
      this.state.activity = '打盹';
      this.state.location = '床';
      this.state.restUntil = new Date(now.getTime() + 30 * 60_000).toISOString();
      this.mind('action', '精力太低，先去休息而不是找人', { action: 'rest', trigger: trigger.key });
      this.state.pendingTrigger = null;
      this.state.proactiveDueAt = null;
      this.save(true);
      return true;
    }
    const triggerGroup = (trigger.group as ProactiveTriggerGroupId | 'custom' | undefined)
      ?? resolveTriggerGroup(trigger.key, trigger.source);
    const extraGuidance = buildProactiveExtras(this.proactiveConfig, {
      group: triggerGroup,
      now,
      tz: this.tz(),
      customRuleId: trigger.customRuleId,
    });
    const text = buildProactiveText({
      state: this.state,
      reason,
      now,
      tz: this.tz(),
      quiet: `${cfg.quietStart}-${cfg.quietEnd}`,
      sinceTalk: sinceTalkMs === null ? '记不清了' : humanSpan(sinceTalkMs),
      extraGuidance,
    });
    const cur = currentItem(this.state.agenda, p.minutes);
    const busy = /开会|上课|工作|忙|面试|考试/.test(cur?.title ?? '');
    const candidate = {
      key: trigger.key,
      text: reason,
      salience: trigger.salience,
      action: 'contact' as const,
      source: trigger.source,
      bypassRecentChat: trigger.bypassRecentChat === true,
    };
    const decision = this.decideProactive(candidate, now, {
      busy,
      minutesSinceUser: sinceTalkMs === null ? null : sinceTalkMs / 60_000,
    });
    const score = decision.score;
    this.state.lastProactiveDecision = {
      at: now.toISOString(),
      mode: decision.mode,
      code: decision.code,
      score: decision.score,
      benefit: decision.benefit ?? 0,
      cost: decision.cost ?? 0,
      threshold: decision.threshold ?? (decision.mode === 'gate' ? 0.55 : 0.12),
      source: candidate.source,
      reason: decision.reason,
      terms: decision.terms ?? [],
    };
    this.mind('candidate', `${decision.ok ? '保留' : '暂缓'}：${reason}`, {
      score,
      action: 'contact',
      source: candidate.source,
      mode: decision.mode,
      code: decision.code,
      ...(decision.benefit !== undefined ? { benefit: decision.benefit } : {}),
      ...(decision.cost !== undefined ? { cost: decision.cost } : {}),
      ...(busy ? { gate: 'busy' } : {}),
    });
    const clear = () => {
      this.state.pendingTrigger = null;
      this.state.proactiveDueAt = null;
    };
    if (!decision.ok) {
      this.mind('review', decision.reason, {
        score,
        code: decision.code,
        ...(decision.benefit !== undefined ? { benefit: decision.benefit } : {}),
        ...(decision.cost !== undefined ? { cost: decision.cost } : {}),
        ...(decision.code === 'unanswered' ? { unanswered: this.state.cognitionUnanswered } : {}),
      });
      if (decision.code !== 'unanswered') {
        clear();
        this.save(true);
      }
      return false;
    }
    // 低精力分支已提前到决策之前，避免“刚聊完”的打扰成本阻止她休息。

    this.wakeReason = reason;
    const pushed = await this.push('companion.proactive', text, 'flush');
    if (!pushed?.delivered) {
      clear();
      this.save(true);
      return false;
    }
    this.lastMindGate = '';
    if (trigger.threadId) this.markThreadDay(trigger.threadId, now);
    this.mind('proactive', `唤醒：${reason}`, {
      ...(trigger.threadId ? { threadId: trigger.threadId } : {}),
    });
    this.mind('action', '按触发候选唤醒', { score, action: 'contact', trigger: trigger.key });
    if (trigger.threadId) {
      this.state.surfacedThreads = { ...(this.state.surfacedThreads ?? {}), [trigger.threadId]: now.toISOString() };
      this.state.pendingFollowupThreadId = trigger.threadId;
      this.state.pendingFollowupAt = now.toISOString();
    }
    this.state.proactiveCount += 1;
    this.state.proactiveDay = p.date;
    this.state.lastProactiveAt = now.toISOString();
    this.state.lastProactiveReason = reason;
    this.state.lastCognitionContactAt = now.toISOString();
    this.state.lastCognitionContactText = reason;
    this.state.cognitionAwaitingReply = true;
    clear();
    this.save(true);
    return true;
  }

  /**
   * 开口决策的唯一入口：
   * - gate：0.4.x 旧闸门（显著性 + 来源权重 − 惩罚，阈值 0.55，忙/未回应/重复硬拦）；
   * - shadow：照旧行为，只把效用模型的结果写进日志，用来对照；
   * - utility：由头值 − 打扰成本 ≥ 阈值（默认 0.12，黏人度 1.3），忙只加成本。
   */
  private proactiveMode(): 'gate' | 'shadow' | 'utility' {
    const raw = this.cfg().proactiveDecision;
    if (raw === '固定阈值' || raw === 'gate') return 'gate';
    if (raw === '只记录' || raw === 'shadow') return 'shadow';
    return 'utility';
  }

  private decideProactive(
    candidate: { key: string; text: string; salience: number; source: string; bypassRecentChat?: boolean },
    now: Date,
    input: { busy: boolean; minutesSinceUser: number | null },
  ): {
    ok: boolean; score: number; reason: string; code: string;
    mode: 'gate' | 'shadow' | 'utility'; benefit?: number; cost?: number;
    threshold?: number; terms?: Array<{ label: string; value: number }>;
  } {
    const cfg = this.cfg();
    const mode = this.proactiveMode();
    const unanswered = this.state.cognitionUnanswered ?? 0;
    const repeated = isDuplicateSent(candidate.text, this.state.sentTexts ?? [], now.getTime());
    const lastProactive = Date.parse(this.state.lastProactiveAt ?? '');
    const hoursSinceProactive = Number.isFinite(lastProactive)
      ? (now.getTime() - lastProactive) / 3_600_000
      : null;
    const closeness = this.memoryStore.people()[0]?.details?.closeness;
    // 记忆类由头（话头 / 旧事 / 承诺）或规则显式声明时，绕过“刚聊过”的成本。
    const bypassRecentChat = candidate.bypassRecentChat === true || ['memory', 'thread', 'promise'].includes(candidate.source);
    const utility = computeUtility({
      source: candidate.source,
      salience: candidate.salience,
      busy: input.busy,
      minutesSinceUser: input.minutesSinceUser,
      hoursSinceProactive,
      unanswered,
      repeated,
      closeness: typeof closeness === 'number' ? closeness : 0.7,
      clinginess: cfg.proactiveClinginess,
      bypassRecentChat,
    });
    const gateScore = scoreThought({ ...candidate, action: 'contact' }, { unanswered, busy: input.busy });
    const gateOk = !input.busy && !repeated && unanswered < 2 && gateScore >= 0.55;
    const gateReason = input.busy ? '当前日程繁忙'
      : repeated ? '最近说过相似的话'
        : unanswered >= 2 ? '连续未回应，先不打扰；24 小时后再评估'
          : `候选价值不足（${gateScore}），先不联系`;

    if (mode === 'gate') {
      return {
        ok: gateOk,
        score: gateScore,
        reason: gateOk ? '旧闸门放行' : gateReason,
        code: gateOk ? 'send' : input.busy ? 'busy' : repeated ? 'duplicate' : unanswered >= 2 ? 'unanswered' : 'low-value',
        mode,
        threshold: 0.55,
        terms: [],
      };
    }
    if (mode === 'shadow') {
      return {
        ok: gateOk,
        score: utility.score,
        reason: `[shadow] 效用${utility.ok ? '会放行' : '会拦住'}（${utility.reason}）；${gateOk ? '旧闸门放行' : `旧闸门拦住：${gateReason}`}`,
        code: utility.code,
        mode,
        benefit: utility.benefit,
        cost: utility.cost,
        threshold: utility.threshold,
        terms: utility.terms,
      };
    }
    return {
      ok: utility.ok,
      score: utility.score,
      reason: utility.reason,
      code: utility.code,
      mode,
      benefit: utility.benefit,
      cost: utility.cost,
      threshold: utility.threshold,
      terms: utility.terms,
    };
  }

  private buildProactiveOverview() {
    const now = new Date();
    const cfg = this.cfg();
    const p = localParts(now, this.tz());
    const lastUserAt = this.probeLastUser(now.getTime());
    const countToday = this.countToday();
    const gate = evaluate({
      cfg,
      state: { ...this.state, proactiveDueAt: null },
      now,
      tz: this.tz(),
      lastUserAt,
      countToday,
    });
    const lastSentMs = Date.parse(this.state.lastProactiveAt ?? '');
    const sinceProactiveMin = Number.isFinite(lastSentMs) ? Math.max(0, Math.round((now.getTime() - lastSentMs) / 60_000)) : null;
    const sinceUserMin = lastUserAt !== null ? Math.max(0, Math.round((now.getTime() - lastUserAt) / 60_000)) : null;
    const cooldownRemainMin = Number.isFinite(lastSentMs) && now.getTime() - lastSentMs < CONTACT_GAP_MS
      ? Math.ceil((CONTACT_GAP_MS - (now.getTime() - lastSentMs)) / 60_000)
      : 0;
    const idleRemainMin = lastUserAt !== null && (cfg.idleGateMin || 0) > 0
      ? Math.max(0, Math.ceil(((cfg.idleGateMin || 0) * 60_000 - (now.getTime() - lastUserAt)) / 60_000))
      : 0;
    const cur = currentItem(this.state.agenda, p.minutes);
    const busy = /开会|上课|工作|忙|面试|考试/.test(cur?.title ?? '');
    const effectiveOk = gate.ok && cooldownRemainMin === 0;
    const effectiveReason = !gate.ok
      ? (gate.blockedBy || '暂不满足开口条件')
      : cooldownRemainMin > 0
        ? `距上次主动唤醒冷却中（还剩约 ${cooldownRemainMin} 分钟）`
        : '当前绿灯，出现合适由头时会自然开口';

    return {
      petName: cfg.displayName || '她',
      status: {
        ok: effectiveOk,
        code: !gate.ok ? (gate.code ?? 'blocked') : cooldownRemainMin > 0 ? 'cooldown' : 'ready',
        reason: effectiveReason,
        countToday,
        dailyCap: Math.max(0, Number(cfg.proactiveDailyCap) || 0),
        sinceUserMin,
        sinceProactiveMin,
        cooldownRemainMin,
        idleRemainMin,
        unanswered: this.state.cognitionUnanswered ?? 0,
        busy,
        currentActivity: cur?.title || this.state.activity || '',
        sleeping: this.state.sleeping,
        lastProactiveAt: this.state.lastProactiveAt ?? null,
        lastProactiveReason: this.state.lastProactiveReason ?? null,
        pendingTrigger: this.state.pendingTrigger
          ? {
            key: this.state.pendingTrigger.key,
            reason: this.state.pendingTrigger.reason,
            source: this.state.pendingTrigger.source,
            salience: this.state.pendingTrigger.salience,
            at: this.state.pendingTrigger.at,
          }
          : null,
        lastDecision: this.state.lastProactiveDecision ?? null,
      },
      settings: {
        proactiveEnabled: cfg.proactiveEnabled,
        proactiveDailyCap: cfg.proactiveDailyCap,
        proactiveDecision: cfg.proactiveDecision,
        proactiveClinginess: cfg.proactiveClinginess,
        idleGateMin: cfg.idleGateMin,
        quietStart: cfg.quietStart,
        quietEnd: cfg.quietEnd,
        cognitionMode: cfg.cognitionMode,
        cognitionContactMode: cfg.cognitionContactMode,
        heartbeatEnabled: cfg.heartbeatEnabled,
        heartbeatMinIdleMinutes: cfg.heartbeatMinIdleMinutes,
        heartbeatChancePercent: cfg.heartbeatChancePercent,
      },
      config: this.proactiveConfig,
      triggerGroups: PROACTIVE_TRIGGER_GROUPS,
    };
  }

  private applyProactiveSettingPatch(raw: Record<string, unknown>): void {
    const patch: Partial<CompanionConfig> = {};
    const hmRe = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (typeof raw.proactiveEnabled === 'boolean') patch.proactiveEnabled = raw.proactiveEnabled;
    if (typeof raw.proactiveDailyCap === 'number' && Number.isFinite(raw.proactiveDailyCap)) {
      patch.proactiveDailyCap = Math.max(0, Math.min(24, Math.round(raw.proactiveDailyCap)));
    }
    if (typeof raw.proactiveDecision === 'string'
      && ['综合判断', '只记录', '固定阈值', 'gate', 'shadow', 'utility'].includes(raw.proactiveDecision)) {
      patch.proactiveDecision = raw.proactiveDecision as CompanionConfig['proactiveDecision'];
    }
    if (typeof raw.proactiveClinginess === 'number' && Number.isFinite(raw.proactiveClinginess)) {
      patch.proactiveClinginess = Math.round(Math.max(0, Math.min(2, raw.proactiveClinginess)) * 20) / 20;
    }
    if (typeof raw.idleGateMin === 'number' && Number.isFinite(raw.idleGateMin)) {
      patch.idleGateMin = Math.max(0, Math.min(240, Math.round(raw.idleGateMin)));
    }
    if (typeof raw.quietStart === 'string' && hmRe.test(raw.quietStart.trim())) patch.quietStart = raw.quietStart.trim();
    if (typeof raw.quietEnd === 'string' && hmRe.test(raw.quietEnd.trim())) patch.quietEnd = raw.quietEnd.trim();
    if (typeof raw.cognitionMode === 'string' && ['off', 'shadow', 'act'].includes(raw.cognitionMode)) {
      patch.cognitionMode = raw.cognitionMode as CompanionConfig['cognitionMode'];
    }
    if (typeof raw.cognitionContactMode === 'string' && ['hold', 'send'].includes(raw.cognitionContactMode)) {
      patch.cognitionContactMode = raw.cognitionContactMode as CompanionConfig['cognitionContactMode'];
    }
    if (typeof raw.heartbeatEnabled === 'boolean') patch.heartbeatEnabled = raw.heartbeatEnabled;
    if (typeof raw.heartbeatMinIdleMinutes === 'number' && Number.isFinite(raw.heartbeatMinIdleMinutes)) {
      patch.heartbeatMinIdleMinutes = Math.max(30, Math.min(1440, Math.round(raw.heartbeatMinIdleMinutes)));
    }
    if (typeof raw.heartbeatChancePercent === 'number' && Number.isFinite(raw.heartbeatChancePercent)) {
      patch.heartbeatChancePercent = Math.max(1, Math.min(50, Math.round(raw.heartbeatChancePercent)));
    }
    if (Object.keys(patch).length > 0) {
      this.ctx.persist(patch);
    }
  }

  private resolveManualWakeSpec(payload: { group?: string; customRuleId?: string; customReason?: string }, now: Date) {
    const lastUserAt = this.probeLastUser(now.getTime());
    const sinceTalkMs = lastUserAt !== null ? now.getTime() - lastUserAt : null;
    const rule = payload.customRuleId
      ? this.proactiveConfig.customRules.find((r) => r.id === payload.customRuleId)
      : undefined;
    const customReason = typeof payload.customReason === 'string' ? payload.customReason.trim().slice(0, 260) : '';
    const groupMeta = PROACTIVE_TRIGGER_GROUPS.find((g) => g.id === payload.group);
    const group: ProactiveTriggerGroupId | 'custom' = rule
      ? 'custom'
      : (groupMeta?.id ?? 'mood');
    const reason = rule
      ? rule.reason
      : customReason || reasonFor({ state: this.state, now, tz: this.tz(), sinceTalkMs, seed: now.getTime() });
    const source = rule ? 'social' : (groupMeta?.source ?? 'social');
    const baseSalience = rule ? rule.salience : 0.72;
    const setting = group !== 'custom' ? this.proactiveConfig.triggers[group] : undefined;
    const salience = setting ? applyTriggerBias(baseSalience, setting.bias) : baseSalience;
    const extraGuidance = buildProactiveExtras(this.proactiveConfig, {
      group,
      now,
      tz: this.tz(),
      customRuleId: rule?.id,
    });
    const text = buildProactiveText({
      state: this.state,
      reason,
      now,
      tz: this.tz(),
      quiet: `${this.cfg().quietStart}-${this.cfg().quietEnd}`,
      sinceTalk: sinceTalkMs === null ? '记不清了' : humanSpan(sinceTalkMs),
      extraGuidance,
    });
    return {
      rule,
      group,
      reason,
      source,
      salience,
      bypassRecentChat: rule?.bypassRecentChat === true,
      sinceTalkMs,
      text,
      extraGuidance,
    };
  }

  private previewProactiveWake(payload: { group?: string; customRuleId?: string; customReason?: string }) {
    const now = new Date();
    const cfg = this.cfg();
    const p = localParts(now, this.tz());
    const spec = this.resolveManualWakeSpec(payload, now);
    const gate = evaluate({
      cfg,
      state: { ...this.state, proactiveDueAt: null },
      now,
      tz: this.tz(),
      lastUserAt: this.probeLastUser(now.getTime()),
      countToday: this.countToday(),
    });
    const cur = currentItem(this.state.agenda, p.minutes);
    const busy = /开会|上课|工作|忙|面试|考试/.test(cur?.title ?? '');
    const decision = this.decideProactive(
      {
        key: spec.rule ? `custom:${spec.rule.id}` : `preview:${spec.group}`,
        text: spec.reason,
        salience: spec.salience,
        source: spec.source,
        bypassRecentChat: spec.bypassRecentChat,
      },
      now,
      { busy, minutesSinceUser: spec.sinceTalkMs === null ? null : spec.sinceTalkMs / 60_000 },
    );
    return {
      gate,
      decision,
      reason: spec.reason,
      group: spec.group,
      promptText: spec.text,
      hasExtras: Boolean(spec.extraGuidance),
    };
  }

  private async sendManualProactiveWake(payload: { group?: string; customRuleId?: string; customReason?: string }) {
    const now = new Date();
    const spec = this.resolveManualWakeSpec(payload, now);
    this.wakeReason = spec.reason;
    const pushed = await this.push('companion.proactive', spec.text, 'flush');
    if (!pushed?.delivered) {
      return { ok: false, delivered: false, message: '推送未送达：World 未连接或当前不可投递。', promptText: spec.text };
    }
    this.state.proactiveCount = this.countToday() + 1;
    this.state.proactiveDay = localParts(now, this.tz()).date;
    this.state.lastProactiveAt = now.toISOString();
    this.state.lastProactiveReason = spec.rule ? `自定义规则「${spec.rule.name}」` : spec.reason;
    this.state.proactiveDueAt = null;
    this.save(true);
    this.mind('proactive', `手动试推：${spec.reason}`, {
      source: spec.source,
      ...(spec.rule ? { customRuleId: spec.rule.id } : {}),
    });
    return {
      ok: true,
      delivered: true,
      message: `已按「${spec.rule ? spec.rule.name : spec.reason.slice(0, 26)}」主动唤醒一次。`,
      promptText: spec.text,
      overview: this.buildProactiveOverview(),
    };
  }

  private stateSummary(): string {
    const p = localParts(new Date(), this.tz());
    const cur = currentItem(this.state.agenda, p.minutes);
    const next = upcomingItem(this.state.agenda, p.minutes);
    const bits = [
      `现在 ${p.date} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')} ${p.weekday}`,
      `精力 ${Math.round(this.state.energy)}/100，心情${moodLabel(this.state.mood)}，在${this.state.location}，正在${this.state.activity}`,
    ];
    if (cur) bits.push(`当前日程：${agendaLine(cur)}`);
    if (next) bits.push(`下一件：${agendaLine(next)}`);
    return `${bits.join('；')}。`;
  }

  private async toolCompanionWeb(args: Record<string, unknown>): Promise<string> {
    const cfg = this.cfg();
    if (!cfg.webSearchEnabled) return '按需联网已关闭。';
    const question = trimText(args.question, 300);
    if (!question) return '没给要查的问题。';
    const { key } = resolveDeepSeekKey(this.ctx.botDir, (name) => this.ctx.secret(name));
    if (!key) return '联网没配好：没找到 DEEPSEEK_API_KEY。先确认 Coopanion 的 DeepSeek 连接是好的，不要编造答案。';
    try {
      const result = await askWithWebSearch(question, {
        apiKey: key,
        model: cfg.webSearchModel || 'deepseek-flash',
        maxSearches: Math.max(1, Math.min(10, Number(cfg.webSearchMaxSearches) || 3)),
        maxTokens: Math.max(200, Math.min(4000, Number(cfg.webSearchMaxTokens) || 800)),
        timeoutMs: 120_000,
      });
      return formatWebAnswer(result);
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      return `联网没查成：${why}。照实告诉用户，不要凭记忆编一个答案。`;
    }
  }

  /** 异步执行 PowerShell 脚本，绝不阻塞主线程事件循环。 */
  private execPowerShellAsync(script: string, timeoutMs: number): Promise<{ ok: boolean; stdout: string }> {
    return new Promise((resolveDone) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', script],
        { timeout: timeoutMs, windowsHide: true, encoding: 'utf8' },
        (err, stdout) => {
          resolveDone({ ok: !err, stdout: String(stdout ?? '') });
        },
      );
    });
  }

  private async screenIdleSeconds(): Promise<number | null> {
    const script = `Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class IdleCheck {
  [StructLayout(LayoutKind.Sequential)] public struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);
  public static uint Seconds() { var info = new LASTINPUTINFO(); info.cbSize=(uint)Marshal.SizeOf(info); if (!GetLastInputInfo(ref info)) return 0; return ((uint)Environment.TickCount - info.dwTime)/1000; }
}
"@
[IdleCheck]::Seconds()`;
    const result = await this.execPowerShellAsync(script, 10_000);
    if (!result.ok) return null;
    const value = Number(result.stdout.trim());
    return Number.isFinite(value) ? value : null;
  }

  private async captureScreenFile(): Promise<string | null> {
    const dir = join(this.dataDir, 'screen');
    mkdirSync(dir, { recursive: true });
    const path = join(dir, `screen-${Date.now()}.png`);
    const escaped = path.replace(/'/g, "''");
    const script = [
      'Add-Type -AssemblyName System.Windows.Forms,System.Drawing',
      '$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds',
      '$bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height',
      '$g=[System.Drawing.Graphics]::FromImage($bmp)',
      '$g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size)',
      `$bmp.Save('${escaped}',[System.Drawing.Imaging.ImageFormat]::Png)`,
      '$g.Dispose(); $bmp.Dispose()',
    ].join('; ');
    const result = await this.execPowerShellAsync(script, 20_000);
    return result.ok && existsSync(path) ? path : null;
  }

  private async toolCompanionScreen(): Promise<string | ToolOutcome> {
    if (!this.cfg().screenEnabled) return '看屏幕没有开启（worlds.chaomuwen-xishuwen.screenEnabled=false）。';
    const path = await this.captureScreenFile();
    if (!path) return '截屏失败（PowerShell 不可用或桌面会话受限）。';
    const bytes = readFileSync(path);
    let accepts = false;
    try { accepts = this.host?.modelFacts.accepts('image/png') === true; } catch { accepts = false; }
    if (accepts) return { text: `[当前屏幕] ${path}`, blobs: [{ bytes, mime: 'image/png', name: 'screen.png', fallbackText: '[屏幕截图]' }] };
    return `已截屏：${path}`;
  }

  private async toolState(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action ?? 'get');
    if (action === 'update') {
      if (typeof args.energy === 'number') this.state.energy = clampNumber(args.energy, 0, 100);
      if (typeof args.mood === 'number') this.state.mood = clampNumber(args.mood, 0, 100);
      const activity = trimText(args.activity, 40);
      const location = trimText(args.location, 40);
      if (activity) this.state.activity = activity;
      if (location) this.state.location = location;
      this.state.updatedAt = new Date().toISOString();
      this.save(true);
      return `已更新。${this.stateSummary()}`;
    }
    return this.stateSummary();
  }

  private parseItems(raw: unknown): AgendaItem[] {
    if (!Array.isArray(raw)) return [];
    const out: AgendaItem[] = [];
    for (const entry of raw.slice(0, 24)) {
      if (!entry || typeof entry !== 'object') continue;
      const item = entry as Record<string, unknown>;
      const time = trimText(item.time, 5);
      const title = trimText(item.title, 40);
      if (!time || !title || hmToMinutes(time) === null) continue;
      out.push({ time, title, place: trimText(item.place, 20) || '屏幕边' });
    }
    return out.sort((a, b) => (hmToMinutes(a.time) ?? 0) - (hmToMinutes(b.time) ?? 0));
  }

  private agendaReport(): string {
    if (!this.state.agenda.length) return '今天还没有安排。';
    const p = localParts(new Date(), this.tz());
    const cur = currentItem(this.state.agenda, p.minutes);
    return this.state.agenda
      .map((i) => `${agendaLine(i)}${cur && cur.time === i.time ? ' ← 现在' : ''}`)
      .join('\n');
  }

  private async toolAgenda(args: Record<string, unknown>): Promise<string> {
    this.refreshState();
    const action = String(args.action ?? 'get');
    if (action === 'set') {
      const items = this.parseItems(args.items);
      if (!items.length) return '没有可用的日程项：每项至少要 time（HH:MM）和 title。';
      this.state.agenda = items;
      this.save(true);
      return `今天改成这样了：\n${this.agendaReport()}`;
    }
    if (action === 'add') {
      const items = this.parseItems(args.items);
      if (!items.length) return '没加进去：需要 time（HH:MM）和 title。';
      this.state.agenda = [...this.state.agenda, ...items].sort(
        (a, b) => (hmToMinutes(a.time) ?? 0) - (hmToMinutes(b.time) ?? 0),
      );
      this.save(true);
      return `加好了：\n${this.agendaReport()}`;
    }
    if (action === 'clear') {
      this.state.agenda = [];
      this.state.agendaClearedDay = localParts(new Date(), this.tz()).date;
      this.save(true);
      return '日程清空了，今天剩下的时间自己安排。';
    }
    return this.agendaReport();
  }

  private async toolProfile(args: Record<string, unknown>): Promise<string> {
    const key = trimText(args.key, 40) || MAIN_KEY;
    const action = String(args.action ?? 'get');
    if (action === 'list') {
      const keys = Object.keys(this.profiles);
      if (!keys.length) return '还没有任何关系卡。';
      const rawLimit = args.limit === undefined ? 30 : Number(args.limit);
      const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.round(rawLimit))) : 30;
      const rawOffset = args.offset === undefined ? 0 : Number(args.offset);
      const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.round(rawOffset)) : 0;
      const page = keys.slice(offset, offset + limit);
      if (!page.length) return `关系卡共 ${keys.length} 张，offset=${offset} 已超出范围。`;
      const lines = page.map((k) => `${k}: ${[this.profiles[k].name, this.profiles[k].relation].filter(Boolean).join(' / ') || '（空）'}`);
      const tail = keys.length > page.length
        ? `\n（共 ${keys.length} 张，当前展示第 ${offset + 1}–${offset + page.length} 张；可调 limit/offset 翻页，用 action="get" 与 key 查看完整资料）`
        : '';
      return lines.join('\n') + tail;
    }
    const current = this.profiles[key] ?? { name: '', relation: '', birthday: '', notes: [], updatedAt: '' };
    if (action === 'set') {
      const next: Profile = {
        name: trimText(args.name, 30) || current.name,
        relation: trimText(args.relation, 30) || current.relation,
        birthday: trimText(args.birthday, 10) || current.birthday,
        notes: current.notes,
        updatedAt: new Date().toISOString(),
      };
      if (Array.isArray(args.notes)) {
        const merged = new Set(current.notes);
        for (const n of args.notes.slice(0, 20)) {
          const text = trimText(n, 80);
          if (text) merged.add(text);
        }
        next.notes = [...merged].slice(0, 30);
      }
      this.profiles[key] = next;
      this.save(true);
      return `关系卡已更新：${[next.name && `称呼 ${next.name}`, next.relation && `关系 ${next.relation}`,
        next.birthday && `生日 ${next.birthday}`, next.notes.length && `备注 ${next.notes.length} 条`]
        .filter(Boolean).join('，') || '（还是空的）'}。`;
    }
    const bits = [current.name && `称呼 ${current.name}`, current.relation && `关系 ${current.relation}`,
      current.birthday && `生日 ${current.birthday}`].filter(Boolean);
    const notes = current.notes.length ? `\n备注：${current.notes.map((n) => `- ${n}`).join('\n')}` : '';
    return `${key}：${bits.length ? bits.join('，') : '还没有资料'}${notes}`;
  }

  private journalMaxChars(): number {
    const raw = Number(this.cfg().lifeJournalMaxChars);
    if (!Number.isFinite(raw)) return 600;
    return Math.max(80, Math.min(2000, Math.round(raw)));
  }

  private async toolJournal(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action ?? 'read');
    if (action === 'write') {
      const text = trimText(args.text, this.journalMaxChars());
      if (!text) return '写日记需要 text。';
      const kind = trimText(args.kind, 10) || '日记';
      const ts = new Date().toISOString();
      appendJournal(this.dataDir, { ts, kind, text });
      return `记下了（${kind}，${text.length} 字，ts=${ts}）。`;
    }
    if (action === 'update') {
      const text = trimText(args.text, this.journalMaxChars());
      if (!text) return '修订手记需要新的正文 text。';
      const ts = trimText(args.ts, 64) || undefined;
      const kind = args.kind !== undefined ? (trimText(args.kind, 10) || undefined) : undefined;
      const updated = updateJournal(this.dataDir, { ts, text, kind });
      if (!updated) return ts ? `没找到 ts=${ts} 对应的手记。` : '目前还没有可修订的手记。';
      this.mind('action', `修订手记（${updated.kind}）：${updated.text.slice(0, 50)}`);
      return `已修订手记（${updated.kind}，${updated.text.length} 字，ts=${updated.ts}）。`;
    }
    const { from, to } = historyDates(args);
    const { limit, offset } = historyPage(args, 3);
    const { order = 'newest', query = '' } = args;
    if ((order !== 'newest' && order !== 'oldest') || typeof query !== 'string') throw new Error('请核对手记排序和关键词');
    const key = query.trim().toLowerCase();
    const rows = readJournal(this.dataDir, Number.MAX_SAFE_INTEGER).filter(row => {
      if (!Number.isFinite(Date.parse(row.ts)) || (key && !(row.kind + ' ' + row.text).toLowerCase().includes(key))) return false;
      const date = localParts(new Date(row.ts), this.tz()).date;
      return (!from || date >= from) && (!to || date <= to);
    }).sort((a, b) => (Date.parse(a.ts) - Date.parse(b.ts)) * (order === 'oldest' ? 1 : -1));
    const page = rows.slice(offset, offset + limit);
    return [
      historyHeading('手记', '篇', rows.length, offset, page.length),
      ...page.map(r => formatLocal(r.ts, this.tz()) + ' [' + r.kind + '] ' + r.text + ' (ts=' + r.ts + ')'),
    ].join('\n');
  }

  private browseMemory(args: Record<string, unknown>) {
    const dates = historyDates(args);
    const { limit, offset } = historyPage(args, 12);
    const { kind, sort = 'importance', minImportance = 0 } = args;
    if (kind !== undefined && !MEMORY_KINDS.includes(kind as MemoryKind)) throw new Error('无效的记忆类型');
    if (sort !== 'importance' && sort !== 'oldest' && sort !== 'newest') throw new Error('无效的记忆排序');
    if (typeof minImportance !== 'number' || !Number.isFinite(minImportance) || minImportance < 0 || minImportance > 1) {
      throw new Error('minImportance 须为 0–1 之间的数值');
    }
    const scope = trimText(args.scope, 40) || this.activeScope();
    const { items, total } = this.memoryStore.browse({
      ...dates, sort, kind: kind as MemoryKind | undefined, minImportance, limit, offset, scope,
      includeArchived: args.includeArchived === true, tz: this.tz(),
    });
    return [
      historyHeading('记忆', '条', total, offset, items.length) + ' 可用 action="read" 和 id 精读。',
      ...items.map(({ record: r, date }) => {
        const felt = r.details?.howIFelt;
        return date + ' [' + r.kind + '/' + r.scope + ' · 重要度 ' + r.importance.toFixed(2) + '] '
          + r.text + (felt ? ' ｜ 当时的感受（howIFelt）：' + felt : '') + ' (id=' + r.id + ')';
      }),
    ].join('\n');
  }

  private async toolRecall(args: Record<string, unknown>): Promise<string | ToolOutcome> {
    if (!this.cfg().memoryEnabled) return '内置记忆已关闭（设置 → 朝暮温-夕拾温 → 内置记忆）。';
    const rawAction = trimText(args.action, 20).toLowerCase();
    const action = rawAction
      || (!trimText(args.query, 80) && trimText(args.id, 128) ? 'read'
        : !trimText(args.query, 80) && trimText(args.subjectKey, 120) ? 'timeline'
          : 'search');
    if (action === 'browse') return this.browseMemory(args);
    if (action === 'read') return this.toolMemoryRead(args);
    if (action === 'timeline') return this.toolMemoryTimeline(args);
    const query = trimText(args.query, 80);
    if (!query) return '要查什么？给一个关键词。';
    const limit = Math.min(10, Math.max(1, Number(args.limit) || 5));
    const scopeArg = trimText(args.scope, 40);
    const hits = this.memoryStore.search(query, {
      limit,
      // 默认只查当前会话，避免群聊/私聊串域；scope:"*" 才查全库。
      scope: scopeArg === '*' ? undefined : (scopeArg || this.activeScope()),
      retentionDays: this.cfg().memoryRetentionDays,
      includeArchived: args.includeArchived === true,
      kinds: MEMORY_KINDS,
    });
    if (!hits.length) {
      if (this.cfg().gitmemReadThrough) {
        const legacy = searchGitmem(
          workspaceFor(this.ctx.botDir, this.cfg().gitmemWorkspace),
          query,
          Math.min(5, limit),
        );
        if (legacy.length) {
          this.mind('memory', `主库没命中，GitMem 旧档案命中 ${legacy.length} 条`, { query });
          return ['主记忆没命中；以下是 GitMem 旧档案（只读，不是主库）：']
            .concat(legacy.map((hit) => `[GitMem/${hit.path}:${hit.line}] ${hit.text}`))
            .join('\n');
        }
      }
      return `记忆里没找到「${query}」。可以换个说法，或者直接问对方。`;
    }
    this.memoryStore.markUsed(hits.flatMap((hit) => (hit.id ? [hit.id] : [])));
    this.mind('memory', `检索「${query}」命中 ${hits.length} 条`, { query });
    const label: Record<string, string> = {
      episode: '经历', fact: '事实', person: '人物', thread: '约定', self: '自我', rule: '规则',
    };
    return hits
      .map((hit) => `[${label[hit.kind] ?? hit.kind}/${hit.scope}] ${hit.ts.slice(0, 10)}${hit.id ? ` (${hit.id})` : ''} ${hit.snippet}`)
      .join('\n');
  }

  private async toolMemoryRead(args: Record<string, unknown>): Promise<string | ToolOutcome> {
    if (!this.cfg().memoryEnabled) return '内置记忆已关闭（设置 → 朝暮温-夕拾温 → 内置记忆）。';
    const id = trimText(args.id, 128);
    if (!id) return this.fail('要读哪条？id 不能为空。');
    const record = this.memoryStore.read(id);
    if (!record) return this.fail(`没找到记忆 ${id.slice(0, 12)}。`);
    const versions = record.versions?.length
      ? record.versions
      : [{ version: record.version ?? 1, text: record.text, observedAt: record.ts, status: record.details?.status }];
    const lines = [
      `记忆 ${record.id}`,
      `类型：${record.kind} · 域：${record.scope} · 版本：${record.version ?? 1} · 时间：${formatLocal(record.ts, this.tz())}`,
      `当前：${record.text}`,
    ];
    if (record.details?.howIFelt) lines.push('当时的感受：' + record.details.howIFelt);
    if (record.details?.status) lines.push(`状态：${record.details.status}`);
    if (record.details?.what) lines.push(`话头：${record.details.what}`);
    lines.push('版本历史：');
    for (const version of versions) {
      lines.push(`- v${version.version} ${version.observedAt.slice(0, 16)}${version.status ? ` [${version.status}]` : ''} ${version.text.slice(0, 220)}`);
    }
    return lines.join('\n');
  }

  private toolMemoryTimeline(args: Record<string, unknown>): string | ToolOutcome {
    if (!this.cfg().memoryEnabled) return '内置记忆已关闭（设置 → 朝暮温-夕拾温 → 内置记忆）。';
    const subjectKey = trimText(args.subjectKey, 120);
    if (!subjectKey) return this.fail('要查哪个主语？subjectKey 不能为空。');
    const scopeArg = trimText(args.scope, 40);
    const rows = this.memoryStore.timeline(subjectKey, scopeArg === '*' ? undefined : (scopeArg || this.activeScope()));
    if (!rows.length) return `没有找到主语「${subjectKey}」的时间线。`;
    this.mind('memory', `时间线「${subjectKey}」${rows.length} 个版本`, { subjectKey });
    return rows
      .map((row) => `${row.observedAt.slice(0, 16)} [${row.kind}${row.status ? `/${row.status}` : ''} v${row.version}] ${row.text}`)
      .join('\n');
  }

  private async toolThread(args: Record<string, unknown>): Promise<string | ToolOutcome> {
    const action = String(args.action ?? 'update');
    // 2026-12-01 本地补丁：先把挂着的话头列出来，再决定关哪条
    if (action === 'list') {
      const open = this.memoryStore.openThreads(0);
      if (!open.length) return '现在没有挂着的话头。';
      const rawLimit = args.limit === undefined ? 20 : Number(args.limit);
      const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(50, Math.round(rawLimit))) : 20;
      const rawOffset = args.offset === undefined ? 0 : Number(args.offset);
      const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.round(rawOffset)) : 0;
      const page = open.slice(offset, offset + limit);
      if (!page.length) return `挂着的话头共 ${open.length} 条，offset=${offset} 已超出范围。`;
      const lines = page.map((t, i) => {
        const due = t.details?.due ? `（原定 ${String(t.details.due).slice(0, 20)}）` : '';
        return `${offset + i + 1}. ${String(t.text).slice(0, 60)}${due} — id ${t.id.slice(0, 8)}`;
      });
      const more = offset + page.length < open.length ? `（当前展示第 ${offset + 1}–${offset + page.length} 条，可调 limit/offset 翻页）` : '';
      return `挂着 ${open.length} 条${more}：\n${lines.join('\n')}\n\n查某条完整全文与版本历史请用 companion_recall(action="read", id="8位id")；要收尾用 action=done 或 cancel。`;
    }
    const id = trimText(args.id, 64);
    if (!id) return this.fail('要更新哪条话头？id 不能为空。');
    if (!['done', 'cancel', 'update'].includes(action)) return this.fail('action 只有 list / done / cancel / update。');
    const patch = action === 'done' ? { status: 'done' as const }
      : action === 'cancel' ? { status: 'dropped' as const }
        : {
          status: 'open' as const,
          ...(trimText(args.what, 160) ? { what: trimText(args.what, 160) } : {}),
          ...(trimText(args.due, 40) ? { due: trimText(args.due, 40) } : {}),
        };
    if (!this.memoryStore.updateThread(id, patch)) return this.fail(`没找到话头 ${id.slice(0, 8)}。`);
    if (this.state.pendingFollowupThreadId === id) {
      this.state.pendingFollowupThreadId = '';
      this.state.pendingFollowupAt = '';
    }
    if (this.state.followupReviewThreadId === id) {
      this.state.followupReviewThreadId = '';
      this.state.followupReviewAt = '';
      this.state.followupReviewDeliveredAt = '';
    }
    this.mind('memory', `话头${action === 'done' ? '完成' : action === 'cancel' ? '取消' : '更新'}：${id.slice(0, 8)}`);
    this.save(true);
    return action === 'done' ? '这条话头已收尾。' : action === 'cancel' ? '这条话头已取消。' : '话头已更新。';
  }

  private async toolRemember(args: Record<string, unknown>): Promise<string | ToolOutcome> {
    if (!this.cfg().memoryEnabled) return '内置记忆已关闭（设置 → 朝暮温-夕拾温 → 内置记忆）。';
    const text = trimText(args.text, 600);
    if (!text) return '要记什么？text 不能为空。';
    const targetId = trimText(args.id, 64);
    if (targetId) {
      const hasKind = args.kind !== undefined && args.kind !== null && String(args.kind).trim() !== '';
      const nextKind = hasKind ? (String(args.kind) as MemoryKind) : undefined;
      if (nextKind && !MEMORY_KINDS.includes(nextKind)) {
        return this.fail(`kind 只能是 ${MEMORY_KINDS.join(' / ')}；没有 note/profile/relationship 这些旧写法。`);
      }
      const nextTags = Array.isArray(args.tags) ? args.tags.map((t) => trimText(t, 20)).filter(Boolean) : undefined;
      const nextEmotion = args.userEmotion && typeof args.userEmotion === 'object'
        ? (args.userEmotion as { label?: string; cause?: string; intensity?: number })
        : undefined;
      try {
        const updated = this.memoryStore.updateRecord(targetId, {
          text,
          ...(nextKind ? { kind: nextKind } : {}),
          ...(typeof args.importance === 'number' ? { importance: args.importance } : {}),
          ...(nextTags !== undefined ? { tags: nextTags } : {}),
          ...(typeof args.howIFelt === 'string' ? { howIFelt: trimText(args.howIFelt, 200) } : {}),
          ...(nextEmotion ? { userEmotion: nextEmotion } : {}),
          reason: '伴侣工具修订',
        });
        if (!updated) return this.fail(`没找到 id=${targetId} 对应的记忆，请先用 companion_recall 核对 id。`);
        this.userModelCache = null;
        this.mind('memory', `修订 ${updated.kind}：${updated.text}`, { memoryId: updated.id, kind: updated.kind });
        return `已修订记忆（${updated.kind}，id ${updated.id.slice(0, 8)}，v${updated.version ?? 1}）。`;
      } catch (err) {
        return this.fail(err instanceof Error ? err.message : String(err));
      }
    }
    const kind = String(args.kind ?? 'fact') as MemoryKind;
    if (!MEMORY_KINDS.includes(kind)) {
      return this.fail(`kind 只能是 ${MEMORY_KINDS.join(' / ')}；没有 note/profile/relationship 这些旧写法。`);
    }
    const tags = Array.isArray(args.tags) ? args.tags.map((t) => trimText(t, 20)).filter(Boolean) : [];
    const musing = tags.includes('musing');
    const details = args.details && typeof args.details === 'object'
      ? { ...(args.details as Record<string, unknown>) }
      : {};
    if (args.userEmotion && typeof args.userEmotion === 'object') {
      details.userEmotion = args.userEmotion;
    }
    // 2026-11-27 本地补丁：她自己的感受（原来只有夜间巩固才写得到）
    if (typeof args.howIFelt === 'string' && args.howIFelt.trim()) {
      details.howIFelt = trimText(args.howIFelt, 200);
    }
    const enriched = this.withInferredEmotion(kind, text, details);
    const result = this.memoryStore.add({
      kind,
      text,
      scope: trimText(args.scope, 40) || this.activeScope(),
      confidence: typeof args.confidence === 'number' ? args.confidence : 0.75,
      importance: typeof args.importance === 'number'
        ? args.importance
        : (musing ? 0.25 : 0.55),
      source: musing ? 'muse' : 'tool',
      tags,
      details: enriched as never,
      ...(trimText(args.subjectKey, 120) ? { subjectKey: trimText(args.subjectKey, 120) } : {}),
    });
    if (!result.added) return `这条已经记过了（${kind}，id ${result.id.slice(0, 8)}），没有重复写入。`;
    if (result.updated) {
      this.mind('memory', `更新 ${kind}（同主语）：${text}`, { memoryId: result.id, kind });
      return `这条已有同主语的旧版本，已更新为当前版本（${kind}，id ${result.id.slice(0, 8)}）；旧版本保留。`;
    }
    this.mind('memory', `${musing ? '胡思乱想' : '记住'} ${kind}：${text}`, {
      memoryId: result.id,
      kind,
    });
    return `记下了（${kind}，id ${result.id.slice(0, 8)}）。`;
  }

  /** episode 没显式写 userEmotion 时，按文本做一次保守识别；只补空，不覆盖模型/手工标签。 */
  private withInferredEmotion(
    kind: MemoryKind,
    text: string,
    details?: Record<string, unknown>,
  ): Record<string, unknown> | undefined {
    if (kind !== 'episode') return details;
    const out = details ? { ...details } : {};
    if (!out.userEmotion) {
      const signal = detectEmotion(text);
      if (signal) out.userEmotion = { label: signal.label, intensity: signal.intensity };
    }
    return Object.keys(out).length ? out : undefined;
  }

  private fail(text: string): ToolOutcome {
    return { text, failed: true };
  }

  private async toolMemory(args: Record<string, unknown>): Promise<string | ToolOutcome> {
    const action = String(args.action ?? 'stats');
    if (!this.cfg().memoryEnabled && action !== 'stats') return '内置记忆已关闭。';
    if (action === 'stats') {
      const stats = this.memoryStore.stats();
      const kinds = Object.entries(stats.byKind).map(([k, n]) => `${k} ${n}`).join(' · ') || '空';
      const error = stats.error ? ` · ⚠ ${stats.error}` : '';
      return `记录 ${stats.records} 条（${kinds}）· 原始事件 ${stats.events} 条 · `
        + `文件 ${(this.memoryStore.fileInfo().bytes / 1024).toFixed(0)} KB${error}`;
    }
    if (action === 'export') {
      const version = (() => {
        try {
          return String((JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version?: string }).version ?? '0.0.0');
        } catch {
          return '0.0.0';
        }
      })();
      const scopes = Array.isArray(args.scopes)
        ? args.scopes.map((s) => trimText(s, 64)).filter(Boolean)
        : undefined;
      const bundle = this.memoryStore.exportBundle(
        { system: 'cortico-world-private-companion', version },
        { scopes, includeRules: args.includeRules === true, includeArchived: args.includeArchived === true },
      );
      const dir = join(this.dataDir, 'exports');
      ensureDir(dir);
      const name = `companion-memory-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      writeFileSync(join(dir, name), JSON.stringify(bundle, null, 2), 'utf8');
      return `已导出 ${bundle.records.length} 条到 data/private-companion/exports/${name}`;
    }
    if (action === 'import') {
      const raw = trimText(args.path, 200);
      if (!raw) return this.fail('import 需要 path：把 bundle 放进 data/private-companion/imports/ 后填文件名。');
      if (/[\\/]/.test(raw) || !/^[A-Za-z0-9._-]+\.json$/.test(raw)) {
        return this.fail('只接受 imports/ 目录下的 .json 文件名（不要带路径）。');
      }
      const dir = join(this.dataDir, 'imports');
      const target = join(dir, raw);
      if (!existsSync(target)) return this.fail('imports/ 里没有这个文件。');
      let size = 0;
      try {
        size = statSync(target).size;
      } catch {
        return this.fail('读不了 imports/ 里的文件。');
      }
      if (size > 8 * 1024 * 1024) return this.fail('文件超过 8MB，拒绝导入。');
      let bundle: unknown;
      try {
        bundle = JSON.parse(readFileSync(target, 'utf8'));
      } catch {
        return this.fail('这个文件不是合法 JSON。');
      }
      const records = (bundle as { records?: unknown[] })?.records;
      if (!Array.isArray(records)) return this.fail('不是 companion-memory bundle（缺 records 数组）。');
      if (String(args.mode ?? 'merge') === 'dry') {
        const schema = (bundle as { schema?: unknown })?.schema;
        return `dry-run：schema=${String(schema)}，文件里 ${records.length} 条；当前库 ${this.memoryStore.stats().records} 条。`;
      }
      const staged = this.memoryStore.stageImport(bundle);
      if (staged.error) return this.fail(`导入失败：${staged.error}`);
      return `已放进隔离区：${staged.staged} 条（无效 ${staged.invalid}），bundleId=${staged.bundleId}。`
        + ' 需要人工用 CLI 批准后才会进入记忆。';
    }
    if (action === 'quarantine') {
      const list = this.memoryStore.listQuarantine();
      if (!list.length) return '隔离区是空的。';
      return list.map((item) => `${item.bundleId} · ${item.records} 条 · ${item.stagedAt}`).join('\n');
    }
    if (action === 'prune') {
      const removed = this.memoryStore.prune(this.cfg().memoryRetentionDays);
      return removed ? `已裁剪 ${removed} 条过期原始事件。` : '没有需要裁剪的原始事件。';
    }
    if (action === 'unmerge') {
      const id = trimText(args.id, 128);
      if (!id) return this.fail('unmerge 需要 id（合并摘要的记录 id）。');
      const restored = this.memoryStore.unmerge(id);
      if (restored) this.mind('memory', `撤销合并，恢复 ${restored} 条原文`, { memoryId: id });
      return restored ? `已撤销合并，恢复 ${restored} 条原文。` : '没有找到这条合并摘要，或没有可恢复的原文。';
    }
    if (action === 'forget') {
      const query = trimText(args.query, 200);
      if (!query) return 'forget 需要 query（要删的原文）。';
      const removed = this.memoryStore.remove(query, trimText(args.scope, 40) || this.activeScope());
      return removed ? `删掉了 ${removed} 条。` : '没找到完全匹配的一条；为避免误删，forget 只删原文完全相同的记录。';
    }
    return '未知 action（stats/export/import/prune/forget）。';
  }

  private activeScope(): string {
    return this.memoryStore.lastHumanEvent(120)?.scope ?? MAIN_KEY;
  }

  /** 进上下文的记忆摘要：规则 + 人物/模型 + 心底默契(self) + 今天 + 情绪回声 + 话题联想旧事 + 最近几条。 */
  private memoryDigest(preview = false): {
    rules: string[];
    person?: string;
    model?: string;
    stableModel?: string;
    selfBeliefs?: string[];
    working?: string;
    echo?: string;
    echoUrgent?: boolean;
    echoId?: string;
    echoEventId?: string;
    recalled?: string[];
    recalledIds?: string[];
    recent: string[];
    recentIds: string[];
    followup?: string;
    conversationStats?: string;
  } {
    if (!this.cfg().memoryEnabled) return { rules: [], recent: [], recentIds: [] };
    const cfg = this.cfg();
    const scope = this.activeScope();
    const now = new Date();
    const todayStart = startOfLocalDayMs(now, this.tz());
    const snippetMax = Math.max(60, Math.min(400, Math.round(Number(cfg.memorySnippetChars) || 160)));
    const rules = this.memoryStore.rules(cfg.memoryNotesInPrompt);
    const person = this.memoryStore.people()[0];
    // 用户模型：有内容时替代 person 摘要（避免两份画像打架），没有就回退。
    const model = cfg.userModelInPrompt !== false ? this.userModelSummary(preview) : null;
    const hidePerson = model && this.state.ignoredUserModelKeys?.includes('identity');
    // 常驻核心 self 感悟（已锁定始终最优先，其余按配置在经典高分与近期新感悟间选取）
    const selfLimit = Math.max(0, Math.min(6, Math.round(Number(cfg.selfBeliefsInPrompt ?? 2))));
    const selfRecords = selectSelfBeliefs(
      this.memoryStore.entries(),
      scope,
      selfLimit,
      cfg.selfBeliefsOrder ?? 'balanced',
    );
    const selfIds = new Set(selfRecords.map((r) => r.id));
    const workingRecords = cfg.workingMemoryInPrompt !== false
      ? this.memoryStore.todayEpisodes(3, scope, todayStart) : [];
    const workingIds = new Set(workingRecords.map((record) => record.id));
    const working = workingRecords.map((record) => record.text.slice(0, 120)).join('；');
    const conversationStats = cfg.workingMemoryInPrompt !== false && !workingRecords.length
      ? this.memoryStore.todayDigest(3, scope, todayStart, this.tz()) : '';
    const recentLimit = Math.max(0, Math.min(8, Math.round(Number(cfg.recentMemoryInPrompt ?? 3))));
    const recent = recentLimit > 0
      ? this.memoryStore.recent(8, scope)
        .filter((record) => !workingIds.has(record.id) && !selfIds.has(record.id))
        .slice(0, recentLimit)
      : [];
    const recentIdSet = new Set(recent.map((r) => r.id));
    const echo = cfg.emotionEchoEnabled !== false ? this.emotionEcho(scope) : null;

    // 话题感知自动联想召回：取最近 30 分钟内最多 3 句非寒暄人话，从长期记忆中捞出最相关的 1-2 条旧事
    let recalled: string[] | undefined;
    let recalledIds: string[] | undefined;
    if (cfg.memoryAutoRecallEnabled !== false) {
      const cutoffTopic = now.getTime() - 30 * 60_000;
      const topicEvents = this.memoryStore.recentEvents(1, 8, cutoffTopic)
        .filter((ev) => scopeKey(ev.scope) === scopeKey(scope) && isMeaningfulTopicQuery(ev.text))
        .slice(-3);
      if (topicEvents.length > 0) {
        const topicQuery = topicEvents.map((ev) => ev.text.slice(0, 80)).join(' ');
        const excludeIds = new Set<string>([
          ...rules.map((r) => r.id),
          ...workingIds,
          ...recentIdSet,
          ...selfIds,
          ...(person ? [person.id] : []),
          ...(echo?.id ? [echo.id] : []),
        ]);
        const hits = this.memoryStore.search(topicQuery, {
          limit: 6,
          scope,
          includeArchived: false,
          includeRawEvents: false,
          kinds: ['episode', 'fact', 'thread'],
        }).filter((hit) => hit.id && !excludeIds.has(hit.id) && hit.score >= 0.55);
        const top = hits.slice(0, 2);
        if (top.length > 0) {
          recalled = top.map((hit) => `${formatLocal(hit.ts, this.tz()).slice(0, 10)} ${hit.text.slice(0, snippetMax)}`);
          recalledIds = top.flatMap((hit) => (hit.id ? [hit.id] : []));
        }
      }
    }

    let followup: string | undefined;
    const reviewAt = Date.parse(this.state.followupReviewAt ?? '');
    if (this.state.followupReviewThreadId && Number.isFinite(reviewAt)
      && Date.now() - reviewAt < 24 * 3_600_000) {
      const thread = this.memoryStore.entries()
        .find((record) => record.id === this.state.followupReviewThreadId);
      if (thread) followup = (thread.details?.what ?? thread.text).slice(0, 120);
    }
    return {
      // 规则是硬约束，不截断；单条超过 400 字才做保护性截断。
      rules: rules.map((record) => (record.text.length > 400 ? `${record.text.slice(0, 400)}…` : record.text)),
      person: !model?.text && !hidePerson && person ? `他：${person.text.slice(0, 200)}` : undefined,
      model: model?.text || undefined,
      stableModel: model?.stableText || undefined,
      ...(selfRecords.length ? { selfBeliefs: selfRecords.map((r) => r.text.slice(0, snippetMax)) } : {}),
      working: working || undefined,
      conversationStats: conversationStats || undefined,
      echo: echo?.text,
      echoUrgent: echo?.urgent,
      echoId: echo?.id,
      echoEventId: echo?.eventId,
      ...(recalled?.length ? { recalled, recalledIds } : {}),
      ...(followup ? { followup } : {}),
      recent: recent.map((record) => `${formatLocal(record.ts, this.tz()).slice(0, 10)} ${record.text.slice(0, snippetMax)}`),
      recentIds: recent.map((record) => record.id),
    };
  }

  /** 「我对他的理解」：10 分钟或记录数变化时重算；推导失败不阻塞上下文。 */
  private userModelSummary(preview = false) {
    const now = Date.now();
    const count = this.memoryStore.stats().records;
    const ignored = JSON.stringify(this.state.ignoredUserModelKeys ?? []);
    if (this.userModelCache && now - this.userModelCache.at < 10 * 60_000
      && this.userModelCache.records === count && this.userModelCache.ignored === ignored) {
      return this.userModelCache;
    }
    let text = '';
    let stableText = '';
    try {
      const model = deriveUserModel({
        records: this.memoryStore.entries(),
        events: this.memoryStore.eventTimestamps(30, now),
        now: new Date(now),
        tz: this.tz(),
        ignoredKeys: this.state.ignoredUserModelKeys,
      });
      text = renderUserModel(model);
      stableText = renderUserModel({ ...model, items: model.items.filter(item =>
        ['identity', 'preference', 'boundary'].includes(item.key)) });
    } catch {
      text = '';
    }
    const summary = { at: now, records: count, ignored, text, stableText };
    if (!preview) this.userModelCache = summary;
    return summary;
  }

  /** 情绪回声：只看最近 30 分钟最后一条人话，带 60 分钟冷却；正向情绪随刷新搭车，负向情绪才主动触发推送。 */
  private emotionEcho(scope: string): { text: string; id: string; eventId: string; urgent: boolean } | null {
    const event = this.memoryStore.lastHumanEvent(30);
    if (!event) return null;
    const signal = detectEmotion(event.text);
    const urgent = Boolean(signal && signal.label !== '开心');
    if (this.state.lastEchoEventKey === event.id) {
      return this.state.lastEchoText && this.state.lastEchoId
        ? { text: this.state.lastEchoText, id: this.state.lastEchoId, eventId: event.id, urgent }
        : null;
    }
    if (!signal) return null;
    const lastEchoMs = Date.parse(this.state.lastEchoAt ?? '');
    if (Number.isFinite(lastEchoMs) && Date.now() - lastEchoMs < ECHO_PUSH_COOLDOWN_MS) return null;
    const surfaced = this.state.surfacedMemories ?? {};
    const exclude = new Set(Object.entries(surfaced)
      .filter(([, ts]) => Date.now() - Date.parse(ts) < 7 * 86_400_000)
      .map(([id]) => id));
    let past: MemoryRecord | undefined = this.memoryStore.emotionEcho(signal.label, event.scope, { exclude })[0];
    if (!past) {
      const words = relatedWords(signal.label);
      past = this.memoryStore.entries()
        .filter((record) => {
          if (record.kind !== 'episode' || record.reviewStatus !== 'approved'
            || record.archived || scopeKey(record.scope) !== scopeKey(event.scope) || exclude.has(record.id)
            || record.tags.includes('legacy-chat') || record.tags.includes('recap')
            || record.tags.includes('musing')
            || Date.now() - Date.parse(record.ts) < 86_400_000) return false;
          const hitCount = words.filter((word) => record.text.includes(word)).length;
          return hitCount >= 2 || (hitCount >= 1 && record.importance >= 0.6);
        })
        .sort((a, b) => (b.details?.intensity ?? 0) - (a.details?.intensity ?? 0) || b.importance - a.importance)[0];
    }
    if (!past) return null;
    const cause = past.details?.userEmotion?.cause
      ?? past.details?.userEmotion?.label
      ?? past.text.slice(0, 60).replace(/\s+/g, ' ');
    const when = past.ts.slice(5, 10);
    return {
      id: past.id,
      eventId: event.id,
      urgent,
      text: `他这次说「${signal.matched}」；上次（${when}）是因为「${cause.slice(0, 60)}」。可以自然问一句，也可以不提。`,
    };
  }

  /** 空闲胡思乱想：每天有限次数，写低权重 episode（tag musing），不主动发消息。 */
  private async maybeMuse(now: Date): Promise<void> {
    const cfg = this.cfg();
    const enabled = cfg.musingEnabled !== false;
    const cap = Number.isFinite(cfg.musingDailyCap) ? cfg.musingDailyCap : 2;
    const idleNeed = Number.isFinite(cfg.musingIdleHours) ? cfg.musingIdleHours : 4;
    if (!this.host || !enabled || !cfg.memoryEnabled || cap <= 0) return;
    const p = localParts(now, this.tz());
    if (this.state.musingDay !== p.date) {
      this.state.musingDay = p.date;
      this.state.musingCount = 0;
    }
    if (this.state.musingCount >= cap) return;
    if (p.hour < 8 || p.hour >= 23) return;
    if (this.state.sleeping || inWindow(p.minutes, cfg.quietStart, cfg.quietEnd)) return;
    const lastUserAt = this.probeLastUser(now.getTime());
    if (!lastUserAt) return;
    const idleHours = (now.getTime() - lastUserAt) / 3_600_000;
    if (idleHours < idleNeed) return;
    if (this.state.lastMusingAt && now.getTime() - Date.parse(this.state.lastMusingAt) < idleNeed * 3_600_000) return;
    const seeds = this.musingSeeds();
    const pushed = await this.push('companion.muse', [
      '【胡思乱想】',
      `他已经 ${Math.round(idleHours)} 小时没说话了，你一个人待着。`,
      '可以随便想起 1-2 件没头没尾的事，用 companion_remember kind=episode tags=["musing"] importance=0.25 记下。',
      '不要发消息，不要写工具回执，不要总结成日记；想不起来就不写。',
      '素材：',
      ...seeds,
    ].join(NL), 'flush');
    if (!pushed?.delivered) {
      // 未投递不扣次数，但按 idleNeed 退避，避免每分钟重试。
      this.state.lastMusingAt = now.toISOString();
      this.save(true);
      return;
    }
    this.state.musingCount += 1;
    this.state.lastMusingAt = now.toISOString();
    this.save(true);
  }

  private musingSeeds(): string[] {
    const seeds: string[] = [];
    const person = this.memoryStore.people()[0];
    if (person) seeds.push(`- 他：${person.text.slice(0, 100)}`);
    const thread = this.memoryStore.openThreads(1)[0];
    if (thread) seeds.push(`- 没做完的事：${(thread.details?.what ?? thread.text).slice(0, 100)}`);
    for (const record of this.memoryStore.recent(2, this.activeScope())) seeds.push(`- 最近：${record.text.slice(0, 100)}`);
    return seeds.slice(0, 4);
  }

  /** 把新的外部事件追加进原始事件层；只记人说的话，不记各世界自己的遥测。 */
  private captureIncoming(): void {
    if (!this.host || !this.cfg().memoryEnabled || !this.cfg().memoryCapture) return;
    const latest = this.host.store.latestCursor();
    if (latest < this.memoryStore.eventCursor) {
      // 宿主事件库回退（清库/恢复备份）：游标跟着回退，否则捕获永久停摆。
      this.memoryStore.resetCursor(latest);
      return;
    }
    const from = this.memoryStore.eventCursor + 1;
    if (latest < from) return;
    // 落后时不跳段：每拍最多追 200 条，慢慢补齐。
    const upTo = Math.min(latest, from + 199);
    const batch: Array<{ text: string; ts: string; source: string; scope: string; cursor: number }> = [];
    for (let c = from; c <= upTo; c += 1) {
      const event = this.host.store.get(c);
      if (!event || !isHumanEvent(event)) continue;
      batch.push({
        text: event.text,
        ts: event.ts,
        source: event.source,
        scope: scopeOfEvent(event),
        cursor: c,
      });
    }
    this.memoryStore.appendEvents(batch);
    this.memoryStore.eventCursor = upTo;
  }



  private async toolProactive(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action ?? 'status');
    const now = new Date();
    if (action === 'trigger') {
      const lastUserAt = this.probeLastUser(now.getTime());
      const since = lastUserAt ? now.getTime() - lastUserAt : null;
      const reason = reasonFor({
        state: this.state, now, tz: this.tz(), sinceTalkMs: since, seed: now.getTime(),
      });
      const text = buildProactiveText({
        state: this.state,
        reason,
        now,
        tz: this.tz(),
        quiet: `${this.cfg().quietStart}-${this.cfg().quietEnd}`,
        sinceTalk: since === null ? '记不清了' : humanSpan(since),
      });
      this.wakeReason = reason;
      const pushed = await this.push('companion.proactive', text, 'flush');
      if (!pushed?.delivered) return '推送失败：World 未连接或当前不可投递。';
      this.mind('proactive', `手动触发：${reason}`);
      this.state.proactiveCount += 1;
      this.state.proactiveDay = localParts(now, this.tz()).date;
      this.state.lastProactiveAt = now.toISOString();
      this.state.lastProactiveReason = reason;
      this.state.proactiveDueAt = null;
      this.save(true);
      return `已按当前状态唤醒一次（由头：${reason}）。`;
    }
    const lastUserAt = this.probeLastUser(now.getTime());
    const gate = evaluate({
      cfg: this.cfg(),
      state: { ...this.state, proactiveDueAt: null },
      now,
      tz: this.tz(),
      lastUserAt,
      countToday: this.countToday(),
    });
    const sinceWake = now.getTime() - Date.parse(this.state.lastProactiveAt ?? '');
    const blocked = gate.blockedBy ?? (sinceWake < CONTACT_GAP_MS ? '距上次主动唤醒不足 30 分钟' : '');
    return [
      `主动联系：${this.cfg().proactiveEnabled ? '开' : '关'}`,
      '下一次：等待生活/状态触发',
      `今天已主动：${this.countToday()} 次（上限 ${this.cfg().proactiveDailyCap || '不限'}）`,
      `上一次由头：${this.state.lastProactiveReason ?? '无'}`,
      `最近一次直接聊天：${lastUserAt ? formatLocal(new Date(lastUserAt).toISOString(), this.tz()) : '未找到'}`,
      blocked ? `现在不会开口：${blocked}。` : '现在可以开口。',
    ].join('\n');
  }

  /** 供排障用的只读快照（不进模型）。 */
  debugSnapshot(): Record<string, unknown> {
    const p = localParts(new Date(), this.tz());
    return {
      state: this.state,
      sleeping: isSleeping(p, this.cfg()),
      quiet: inWindow(p.minutes, this.cfg().quietStart, this.cfg().quietEnd),
      countToday: this.countToday(),
      agenda: this.state.agenda,
      profiles: Object.keys(this.profiles),
      memory: this.memoryStore.stats(),
      files: {
        state: existsSync(join(this.dataDir, STATE_FILE)),
        journal: existsSync(journalPath(this.dataDir)),
      },
      envPrompt: readFileSync(ENV_PROMPT_FILE, 'utf8').length,
      generatedAt: new Date().toISOString(),
    };
  }
}
