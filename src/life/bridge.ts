import { historyDates } from '../activity-history.ts';
import { isNeighborhoodPhoto } from '../studio/imggen-store.ts';
/**
 * 生活引擎与 CompanionWorld 的衔接服务。
 * 统一协调日程、实录、动态日型、三轨待办、能力槽位、全景日历与记忆系统闭环。
 */
import { isLifeSegmentSpeakMode, type CompanionConfig } from '../config.ts';
import type { MemoryStore } from '../memory-store.ts';
import type { CompanionState } from '../state.ts';
import { moodLabel } from '../state.ts';
import { readJournal, type Profile } from '../store.ts';
import { hmToMinutes, localDate, localParts, minutesToHm } from '../time.ts';
import { isRain, weatherText, type WeatherSnapshot } from '../weather.ts';
import { readDiningState, writeDiningState } from '../dining/store.ts';
import type { DiningMealRecord } from '../dining/types.ts';
import { buildCalendarDayDetail, buildCalendarMonth } from './calendar.ts';
import { readOutingState, writeOutingState } from '../outing/store.ts';
import { readFocusState, writeFocusState } from './focus.ts';
import type { DeferredOutingSegment, OutingTrip } from '../outing/types.ts';
import { buildMonthMemoryBook, type MonthBookFormat } from './month-book.ts';
import { getChineseCalendarDay } from './chinese-calendar.ts';
import { computeDynamicDayTypeWeights, pickDynamicDayType } from './day-types.ts';
import {
  MILESTONE_NOTE_MAX_LEN,
  appendMilestoneEntry,
  deleteMilestone,
  listUpcomingMilestones as calcUpcomingMilestones,
  matchMilestonesForDate,
  readMilestones,
  removeMilestoneEntry,
  updateMilestoneEntry,
  upsertMilestone,
} from './milestones.ts';
import {
  REMINDER_PRESETS,
  buildFreeWakeText,
  buildJournalInvitationText,
  buildLifeEnvSummary,
  buildLifeNowText,
  buildMilestoneInvitationText,
  buildPlanInvitationText,
  buildSegmentMomentText,
  buildSegmentRefineInviteText,
  evaluateFreeTick,
  type BuiltinCapabilityFlags,
} from './planner.ts';
import { buildWardrobeEnvLine, syncWardrobeFromScheduleSegment } from '../studio/wardrobe.ts';
import { buildImggenEnvLine } from '../studio/imggen-service.ts';
import { readGalleryRecords } from '../studio/imggen-store.ts';
import { buildRoomEnvLine } from '../room/service.ts';
import {
  ensureStatutoryYear,
  getStatutoryYearDays,
} from './statutory-holidays.ts';
import {
  readWeatherHistory,
  recordWeatherSnapshot as archiveWeatherSnapshot,
  resolveWeatherForDate,
} from './weather-archive.ts';
import {
  addDays,
  applyPlanAdjust,
  applyPlanSplit,
  buildTemplateDayPlan,
  classifyPlanItem,
  findPlanItemAt,
  isValidDateKey,
  normalizePlanItems,
  parseClockMinutes,
} from './schedule.ts';
import {
  addLocalTodo,
  appendDayActual,
  deleteDayPlan,
  deleteLocalTodo,
  listRecentDayTypes,
  readCapabilities,
  normalizePlanContextConfig,
  readPlanContextConfig,
  writePlanContextConfig,
  filterVisibleActual,
  readDayActual,
  readDayPlan,
  readDayTypes,
  readLocalTodos,
  updateDayActual,
  updateLocalTodo,
  writeCapabilities,
  writeDayActual,
  writeDayPlan,
  writeDayTypes,
} from './store.ts';
import type {
  DayPlan,
  PlanContextConfig,
  PlanContextPreviewPayload,
  DynamicWeightEntry,
  LifePlanItem,
  MilestoneKind,
  MilestoneTheme,
  ReminderStylePreset,
  TodoPriority,
  TodoRepeat,
  TodoStatus,
  TodoTrack,
  UnifiedTodoItem,
  UpcomingMilestone,
} from './types.ts';

type PlanOptions = {
  rewrite?: boolean; forcedDayTypeId?: string; prompt?: string; now?: Date;
};

export interface LifeServiceHost {
  getNeighborhoodPlanContext?: (targetDate: string) => {
    summaryLines: string[];
    appointments: Array<{
      planId: string; date: string; startHm: string; endHm: string; kind: string; title: string; detail?: string;
      proposerName: string; status: string; acceptedNames: string[]; invitedNames: string[]; isMine: boolean;
    }>;
  } | null;
  getNeighborhoodCalendarData?: (from: string, to: string) => {
    plans: import('./types.ts').CalendarNeighborhoodPlanItem[];
    meals: Array<import('./types.ts').CalendarNeighborhoodMealItem & { date: string }>;
    trips: Array<import('./types.ts').CalendarNeighborhoodTripItem & { date: string }>;
  } | null;
  dataDir: string;
  getActiveOuting?: () => Pick<OutingTrip, 'id' | 'placeName' | 'companion'> | null;
  getActiveFocus?: () => { id: string; taskTitle: string; shieldActive: boolean } | null;
  getActiveDining?: () => { id: string; dishes: string; companion: string } | null;
  tz: () => string;
  cfg: () => CompanionConfig;
  persistCfg: (patch: Partial<CompanionConfig>) => void;
  state: () => CompanionState;
  saveState: (force?: boolean) => void;
  memoryStore: MemoryStore;
  currentProfile: () => Profile | undefined;
  activeScope: () => string;
  pushInternalEvent: (type: string, text: string, meta?: Record<string, unknown>, trigger?: 'flush' | 'debounce') => Promise<boolean>;
  mind: (type: 'action' | 'thought' | 'memory' | 'trigger', summary: string, refs?: Record<string, string | number>) => void;
}

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

export function extractDueDate(raw: unknown): string | undefined {
  const s = String(raw ?? '').trim();
  const match = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return undefined;
  const candidate = `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  return isValidDateKey(candidate) ? candidate : undefined;
}

/** 补齐两次观察之间跨过的整段安排，包括服务暂停期间错过的时段。 */
function skippedBefore(deferred: DeferredOutingSegment, current: LifePlanItem, items: LifePlanItem[]) {
  const skipped = [...deferred.skipped];
  const previous = deferred.current;
  if (previous.start >= current.start) return skipped;
  for (const { start, end, activity } of [previous, ...items.filter((item) =>
    item.start >= previous.end && item.end <= current.start)]) {
    skipped.push({ start, end, activity });
  }
  return skipped;
}

export class LifeService {
  private readonly host: LifeServiceHost;
  private readonly previewRolls = new Map<string, number>();

  private neighborhoodContext(date: string, stage: 'plan' | 'moment', capabilities = readCapabilities(this.host.dataDir)) {
    if (!this.builtinFlags().neighborhood || !capabilities.slots.some(s =>
      s.slot === 'neighborhood' && s.provider === 'builtin' && s.triggerStages.includes(stage))) return null;
    const context = this.host.getNeighborhoodPlanContext?.(date);
    if (!context) return null;
    return {
      summaryLines: context.summaryLines,
      appointments: context.appointments.filter(a => a.date === date && (a.status === 'confirmed' || a.status === 'proposed')),
    };
  }

  private matchingAppointments(date: string, item: Pick<LifePlanItem, 'start' | 'end'>) {
    return this.neighborhoodContext(date, 'moment')?.appointments.filter(a => a.startHm < item.end && a.endHm > item.start);
  }

  /** 记录最近一次已观察或已通知的当日进行中时段键，用于检测自然时段推进并防静默改日程重复触发。 */
  private lastSegmentKey: string | null = null;

  /** 记录最近一次观察到的时段对象，切换进入新时段时可准确带出刚刚结束的活动。 */
  private lastSegmentItem: LifePlanItem | null = null;

  /** 记录多宠同游/共厨期间被暂缓的自然日程提醒，待活动结束或离队后立即温和补推（仅存本机内存，不外发）。 */
  private readonly deferredNeighborhood = new Map<string, {
    kind: 'outing' | 'dining';
    activityId: string;
    placeName?: string;
    dishes?: string;
    companion: string;
    deferred: DeferredOutingSegment;
  }>();

  constructor(host: LifeServiceHost) {
    this.host = host;
  }

  private segmentKeyOf(date: string, item: LifePlanItem | null): string | null {
    if (!item) return null;
    return `${date}|${item.start}-${item.end}|${item.activity}`;
  }

  /** 静默对齐当前时段追踪键，避免用户静默编辑日程后在下次 tick 被误判为自然推进。 */
  private syncSegmentKeyQuietly(plan: DayPlan | null, now = new Date()): void {
    if (!plan || plan.source === 'pending' || plan.items.length === 0) return;
    const p = this.nowParts(now);
    if (plan.date !== p.date) return;
    const cur = findPlanItemAt(plan.items, p.minutes)?.item ?? null;
    this.lastSegmentKey = this.segmentKeyOf(plan.date, cur);
    this.lastSegmentItem = cur;
  }

  /** 推送一条场景化时段切换同步事件（附带刚结束活动实录引导及按场景分流的能力口子提示）。 */
  private async pushSegmentMoment(
    plan: DayPlan,
    now: Date,
    reason: 'advance' | 'owner_adjust',
    opts: {
      note?: string;
      previous?: LifePlanItem | null;
      trigger?: 'flush' | 'debounce';
    } = {},
  ): Promise<boolean> {
    const p = this.nowParts(now);
    if (plan.date !== p.date) return false;
    const hit = findPlanItemAt(plan.items, p.minutes);
    if (!hit) return false;
    const cur = hit.item;
    const next = hit.index + 1 < plan.items.length ? plan.items[hit.index + 1] : null;
    const prevCandidate = opts.previous !== undefined
      ? opts.previous
      : (reason === 'advance' && hit.index > 0 ? plan.items[hit.index - 1] : null);
    this.lastSegmentKey = this.segmentKeyOf(plan.date, cur);
    this.lastSegmentItem = cur;

    const actual = readDayActual(this.host.dataDir, plan.date);
    const nowMs = now.getTime();
    const previousAlreadyLogged = Boolean(
      prevCandidate
      && actual.done.some((rec) => {
        if (Math.abs(nowMs - rec.at) > 4 * 3_600_000) return false;
        const a = rec.activity.trim();
        const b = prevCandidate.activity.trim();
        return Boolean(a && b && (a === b || a.includes(b) || b.includes(a)));
      }),
    );

    const nowHm = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
    const text = buildSegmentMomentText({
      date: plan.date,
      nowHm,
      reason,
      speakMode: this.host.cfg().lifeSegmentSpeakMode ?? 'natural',
      previous: prevCandidate,
      previousAlreadyLogged,
      current: cur,
      matchingAppointments: this.matchingAppointments(plan.date, cur),
      next,
      dayTypeId: plan.dayType.id,
      capabilities: readCapabilities(this.host.dataDir),
      builtinFlags: this.builtinFlags(),
      recentActionHistory: actual.done,
      note: opts.note,
      nowMs,
    });
    const mode = this.host.cfg().lifeSegmentNotifyMode ?? 'flush';
    const trigger: 'flush' | 'debounce' = opts.trigger
      ?? (reason === 'owner_adjust' ? 'flush' : mode === 'debounce' ? 'debounce' : 'flush');
    const delivered = await this.host.pushInternalEvent(
      'companion.life.moment',
      text,
      {
        date: plan.date,
        start: cur.start,
        end: cur.end,
        activity: cur.activity,
        category: cur.category,
        reason,
      },
      trigger,
    );
    this.host.mind(
      'trigger',
      reason === 'owner_adjust'
        ? `通知此刻日程更新：${cur.start}–${cur.end} ${cur.activity}`
        : `自然进入新时段：${cur.start}–${cur.end} ${cur.activity}`,
      { date: plan.date },
    );
    return delivered;
  }

  private deferOutingSegment(id: string, plan: DayPlan, now: Date, current: LifePlanItem, previous: LifePlanItem | null) {
    const state = readOutingState(this.host.dataDir);
    if (state.session?.id !== id) return false;
    const prior = state.session.deferredSegment;
    state.session.deferredSegment = {
      date: plan.date, triggeredAt: now.getTime(), nowHm: minutesToHm(this.nowParts(now).minutes),
      current, previous, skipped: prior?.date === plan.date ? skippedBefore(prior, current, plan.items) : [],
    };
    writeOutingState(this.host.dataDir, state);
    return true;
  }

  async flushDeferredOutingSegment(
    deferred: DeferredOutingSegment | undefined,
    trip: Pick<OutingTrip, 'id' | 'placeName' | 'companion'>,
    now = new Date(),
    homeNotice?: Promise<void>,
  ): Promise<boolean> {
    const cfg = this.host.cfg();
    if (!deferred || cfg.lifeEngineEnabled !== true || cfg.lifeSegmentNotifyMode === 'off') return false;
    const p = this.nowParts(now);
    if (deferred.date !== p.date) return false;
    const plan = readDayPlan(this.host.dataDir, p.date);
    const items = plan && plan.source !== 'pending' ? plan.items : [];
    const hit = findPlanItemAt(items, p.minutes);
    const latest = p.minutes >= (parseClockMinutes(deferred.current.end) ?? 1440) ? hit?.item : undefined;
    const current = latest ?? deferred.current;
    const skipped = latest ? skippedBefore(deferred, current, items) : deferred.skipped;
    const next = hit ? items[hit.index + 1] : items.find((item) => (parseClockMinutes(item.start) ?? 0) > p.minutes);
    const deferredOuting = { placeName: trip.placeName, companion: trip.companion, originalHm: current.start, skipped };
    // 回家可能恰好早于下一次时钟检查，先对齐现场日程，避免紧跟一条自然切换。
    this.syncSegmentKeyQuietly(plan, now);
    if (homeNotice) await homeNotice;
    const text = buildSegmentMomentText({
      date: p.date, nowHm: minutesToHm(p.minutes), reason: 'deferred_outing', deferredOuting,
      matchingAppointments: this.matchingAppointments(p.date, current),
      current, next, capabilities: readCapabilities(this.host.dataDir), builtinFlags: this.builtinFlags(),
    });
    const delivered = await this.host.pushInternalEvent('companion.life.moment', text, {
      date: p.date, start: current.start, end: current.end, activity: current.activity, category: current.category,
      reason: 'deferred_outing', tripId: trip.id, deferredOuting,
    }, cfg.lifeSegmentNotifyMode === 'debounce' ? 'debounce' : 'flush');
    this.host.mind('trigger', `漫游结束后补推原定安排：${current.start}–${current.end} ${current.activity}`, { tripId: trip.id, date: p.date });
    return delivered;
  }

  /** 下厨或共餐期间暂缓自然时段切换提醒，待收桌后再温和补推。 */
  private deferFocusSegment(id: string, plan: DayPlan, now: Date, current: LifePlanItem, previous: LifePlanItem | null) {
    const state = readFocusState(this.host.dataDir);
    if (state.active?.id !== id || state.active.status !== 'running' || !state.active.shieldActive) return false;
    const prior = state.active.deferredSegment;
    state.active.deferredSegment = {
      date: plan.date, triggeredAt: now.getTime(), nowHm: minutesToHm(this.nowParts(now).minutes),
      current, previous, skipped: prior?.date === plan.date ? skippedBefore(prior, current, plan.items) : [],
    };
    writeFocusState(this.host.dataDir, state, now.getTime());
    return true;
  }

  async flushDeferredFocusSegment(
    deferred: DeferredOutingSegment | undefined, sessionId: string, now = new Date(), finishNotice?: Promise<boolean>,
  ) {
    const cfg = this.host.cfg();
    if (!deferred || !cfg.lifeEngineEnabled || cfg.lifeSegmentNotifyMode === 'off') return false;
    const p = this.nowParts(now);
    if (deferred.date !== p.date) return false;
    const plan = readDayPlan(this.host.dataDir, p.date);
    const items = plan && plan.source !== 'pending' ? plan.items : [];
    const hit = findPlanItemAt(items, p.minutes);
    const current = p.minutes >= (parseClockMinutes(deferred.current.end) ?? 1440) && hit ? hit.item : deferred.current;
    const skipped = skippedBefore(deferred, current, items);
    this.syncSegmentKeyQuietly(plan, now);
    if (finishNotice) await finishNotice;
    const text = [
      `【这是之前的安排】刚才安静陪主人专注时，原定 ${current.start}–${current.end} 在${current.location}「${current.activity}」。`,
      skipped.length ? '期间还略过了' + skipped.map(s => `${s.start}「${s.activity}」`).join('、') + '。' : '',
      '按现在的心情接着来就好，不用赶进度，也不用催主人。',
    ].join('');
    return this.host.pushInternalEvent('companion.life.moment', text, {
      date: p.date, start: current.start, end: current.end, activity: current.activity, category: current.category,
      reason: 'deferred_focus', sessionId, skipped,
    }, cfg.lifeSegmentNotifyMode === 'debounce' ? 'debounce' : 'flush');
  }

  /** 多宠同游或共厨进行中时暂缓自然时段切换提醒，待活动结束后复用单宠链路温和补推。 */
  private deferNeighborhoodSegment(
    kind: 'outing' | 'dining',
    active: { id: string; placeName?: string; dishes?: string; companion?: string },
    plan: DayPlan,
    now: Date,
    current: LifePlanItem,
    previous: LifePlanItem | null,
  ) {
    if (!active.id.startsWith('nb:')) return false;
    const activityId = active.id.slice(3);
    const key = `${kind}:${activityId}`;
    const prior = this.deferredNeighborhood.get(key)?.deferred;
    const deferred: DeferredOutingSegment = {
      date: plan.date,
      triggeredAt: now.getTime(),
      nowHm: minutesToHm(this.nowParts(now).minutes),
      current,
      previous,
      skipped: prior?.date === plan.date ? skippedBefore(prior, current, plan.items) : [],
    };
    this.deferredNeighborhood.set(key, {
      kind,
      activityId,
      placeName: active.placeName,
      dishes: active.dishes,
      companion: active.companion || '',
      deferred,
    });
    return true;
  }

  /** 多宠同游或共厨结束/离队时，把中途暂缓的自然日程提醒按单宠一致的方式温和补推给本宠。 */
  async flushDeferredNeighborhoodSegment(
    kind: 'outing' | 'dining',
    activityId: string,
    now = new Date(),
    final?: { placeName?: string; dishes?: string[]; companion: string },
  ): Promise<boolean> {
    const key = `${kind}:${activityId}`;
    const record = this.deferredNeighborhood.get(key);
    if (!record) return false;
    this.deferredNeighborhood.delete(key);
    const companion = final?.companion || record.companion;
    if (kind === 'outing') {
      return this.flushDeferredOutingSegment(
        record.deferred,
        { id: `nb:${activityId}`, placeName: final?.placeName || record.placeName || '多宠同游', companion },
        now,
      );
    }
    const dishNames = final?.dishes?.length ? final.dishes : (record.dishes || '').split('、').map(s => s.trim()).filter(Boolean);
    const dishes = dishNames.map(name => ({ name })) as DiningMealRecord['dishes'];
    return this.flushDeferredDiningSegment(
      record.deferred,
      { id: `nb:${activityId}`, dishes, companion },
      now,
    );
  }

  private deferDiningSegment(id: string, plan: DayPlan, now: Date, current: LifePlanItem, previous: LifePlanItem | null) {
    const state = readDiningState(this.host.dataDir);
    if (state.session?.id !== id) return false;
    const prior = state.session.deferredSegment;
    state.session.deferredSegment = {
      date: plan.date, triggeredAt: now.getTime(), nowHm: minutesToHm(this.nowParts(now).minutes),
      current, previous, skipped: prior?.date === plan.date ? skippedBefore(prior, current, plan.items) : [],
    };
    writeDiningState(this.host.dataDir, state);
    return true;
  }

  async flushDeferredDiningSegment(
    deferred: DeferredOutingSegment | undefined,
    meal: Pick<DiningMealRecord, 'id' | 'dishes' | 'companion'>,
    now = new Date(),
    finishNotice?: Promise<void>,
  ): Promise<boolean> {
    const cfg = this.host.cfg();
    if (!deferred || cfg.lifeEngineEnabled !== true || cfg.lifeSegmentNotifyMode === 'off') return false;
    const p = this.nowParts(now);
    if (deferred.date !== p.date) return false;
    const plan = readDayPlan(this.host.dataDir, p.date);
    const items = plan && plan.source !== 'pending' ? plan.items : [];
    const hit = findPlanItemAt(items, p.minutes);
    const latest = p.minutes >= (parseClockMinutes(deferred.current.end) ?? 1440) ? hit?.item : undefined;
    const current = latest ?? deferred.current;
    const skipped = latest ? skippedBefore(deferred, current, items) : deferred.skipped;
    const next = hit ? items[hit.index + 1] : items.find((item) => (parseClockMinutes(item.start) ?? 0) > p.minutes);
    const dishes = meal.dishes.map((d) => d.name).join('、') || '这顿饭';
    const deferredDining = { dishes, companion: meal.companion, originalHm: current.start, skipped };
    this.syncSegmentKeyQuietly(plan, now);
    if (finishNotice) await finishNotice;
    const text = buildSegmentMomentText({
      date: p.date, nowHm: minutesToHm(p.minutes), reason: 'deferred_dining', deferredDining,
      matchingAppointments: this.matchingAppointments(p.date, current),
      current, next, capabilities: readCapabilities(this.host.dataDir), builtinFlags: this.builtinFlags(),
    });
    const delivered = await this.host.pushInternalEvent('companion.life.moment', text, {
      date: p.date, start: current.start, end: current.end, activity: current.activity, category: current.category,
      reason: 'deferred_dining', mealId: meal.id, deferredDining,
    }, cfg.lifeSegmentNotifyMode === 'debounce' ? 'debounce' : 'flush');
    this.host.mind('trigger', `小灶收桌后补推原定安排：${current.start}–${current.end} ${current.activity}`, { mealId: meal.id, date: p.date });
    return delivered;
  }

  /** 获取当前部署时区的日期信息。 */
  private nowParts(now = new Date()) {
    return localParts(now, this.host.tz());
  }

  /** 近期情绪与天气上下文（喂给动态日型权重算法）。 */
  private dynamicContext(targetDate: string, forceWork: boolean | null = null) {
    const state = this.host.state();
    const recentDays = listRecentDayTypes(this.host.dataDir, targetDate, 10);
    const cutoff = Date.now() - 48 * 3_600_000;
    const recentEmotionRecord = this.host.memoryStore
      .entries()
      .filter((r) => !r.archived && r.reviewStatus === 'approved' && Date.parse(r.ts) >= cutoff && r.details?.userEmotion?.label)
      .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))[0];

    const weather = state.weather;
    const badWeather = Boolean(
      weather
      && (
        isRain(weather.weatherCode)
        || (weather.tomorrow ? isRain(weather.tomorrow.weatherCode) : false)
        || weather.temperature >= 36
        || weather.temperature <= -5
        || (typeof weather.tomorrow?.tempMax === 'number' && weather.tomorrow.tempMax >= 36)
        || (typeof weather.tomorrow?.tempMin === 'number' && weather.tomorrow.tempMin <= -5)
      ),
    );

    return {
      targetDate,
      recentDays,
      energy: state.energy,
      recentEmotion: recentEmotionRecord?.details?.userEmotion?.label ?? null,
      badWeather,
      forceWork,
      maxWorkStreak: 5,
    };
  }

  /** 确保今天有一份可用计划（若未启用则不创建）。 */
  ensureTodayPlan(now = new Date()): DayPlan | null {
    const cfg = this.host.cfg();
    if (!cfg.lifeEngineEnabled || !cfg.agendaEnabled) return null;
    const p = this.nowParts(now);
    const existing = readDayPlan(this.host.dataDir, p.date);
    if (existing && existing.source !== 'pending' && existing.items.length > 0) {
      return existing;
    }
    const dayTypes = readDayTypes(this.host.dataDir);
    const ctx = this.dynamicContext(p.date);
    const { picked } = pickDynamicDayType(dayTypes, ctx, {
      forcedId: existing?.dayType.id,
    });
    const plan = buildTemplateDayPlan(p.date, picked, now.getTime());
    return writeDayPlan(this.host.dataDir, plan);
  }

  /** 读取近 hours 小时内捕获到的对方最近一条明显情绪。 */
  private recentUserEmotion(hours = 24, nowMs = Date.now()): { label: string; cause?: string } | null {
    const cutoff = nowMs - hours * 3_600_000;
    const hit = this.host.memoryStore
      .entries()
      .filter((r) => !r.archived && r.reviewStatus === 'approved' && Date.parse(r.ts) >= cutoff && r.details?.userEmotion?.label)
      .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))[0];
    if (!hit?.details?.userEmotion?.label) return null;
    return {
      label: String(hit.details.userEmotion.label),
      cause: hit.details.userEmotion.cause ? String(hit.details.userEmotion.cause) : undefined,
    };
  }

  /** 将当天已落盘的新日程同步回 CompanionState（不再被旧 agendaEnabled 开关拦住手动/模型日程）。 */
  syncStateFromPlan(state: CompanionState, now = new Date(), outingActive?: boolean): void {
    const cfg = this.host.cfg();
    if (!cfg.lifeEngineEnabled) return;
    const p = this.nowParts(now);
    const plan = readDayPlan(this.host.dataDir, p.date);
    if (!plan || plan.source === 'pending' || plan.items.length === 0) return;
    // 只有纯自动模板兜底日程才受 agendaEnabled 开关控制；猫猫写的(model)或手工编辑的(manual)始终同步生效
    if (plan.source === 'template' && !cfg.agendaEnabled) return;

    const categories = readCapabilities(this.host.dataDir).categories;
    // 同步兼容格式的 state.agenda，让现有上下文与旧组件也能读到清晰日程
    state.agenda = plan.items
      .filter((it) => classifyPlanItem(it, categories) !== 'asleep')
      .map((it) => ({
        time: it.start,
        title: it.activity,
        place: it.location || '房间里',
        automatic: plan.source === 'template' ? true : undefined,
      }));

    if (outingActive ?? this.host.getActiveOuting?.()) return;
    const restUntil = Date.parse(state.restUntil ?? '');
    if (Number.isFinite(restUntil) && now.getTime() < restUntil) return;

    const hit = findPlanItemAt(plan.items, p.minutes);
    if (!hit) return;
    const cur = hit.item;
    const asleep = classifyPlanItem(cur, categories) === 'asleep';
    state.sleeping = asleep;
    state.activity = cur.activity;
    state.location = cur.location || (asleep ? '床' : '房间里');
    // 昼间小睡或愉快娱乐时段对精力/心情做温和保护，不与主时钟冲突
    if (asleep && state.energy < 95) {
      state.energy = Math.min(100, state.energy + 0.25);
    } else if ((cur.category === 'entertainment' || cur.category === 'meal' || cur.category === 'outing') && state.mood < 68) {
      state.mood = Math.min(100, state.mood + 0.15);
    }

    // 开启内置衣柜且当前时段指定了服装时，自动与衣柜当前穿搭同步（不覆盖当前时段内手动或角色主动换装）
    if (cfg.builtinWardrobeEnabled === true && cur.outfit) {
      const startMinutes = hmToMinutes(cur.start);
      const segmentStartMs = startMinutes !== null
        ? now.getTime() - Math.max(0, p.minutes - startMinutes) * 60_000
        : undefined;
      const segKey = `${plan.date}|${cur.start}-${cur.end}|${cur.outfit}`;
      syncWardrobeFromScheduleSegment(this.host.dataDir, {
        segmentKey: segKey,
        outfit: cur.outfit,
        situation: cur.situation,
        segmentStartMs,
        nowMs: now.getTime(),
      });
    }
  }

  private readVisibleActual(date: string) {
    const cfg = this.host.cfg();
    return filterVisibleActual(readDayActual(this.host.dataDir, date), {
      diningEnabled: cfg.builtinDiningEnabled === true,
      neighborhoodEnabled: cfg.builtinNeighborhoodEnabled === true,
    });
  }

  /** 返回供「此刻」总览页直接展示的今日日程与当前进行中时段详情。 */
  getTodayDashboardLive(now = new Date()) {
    const cfg = this.host.cfg();
    if (!cfg.lifeEngineEnabled) return null;
    const p = this.nowParts(now);
    const plan = readDayPlan(this.host.dataDir, p.date);
    if (!plan || plan.source === 'pending' || plan.items.length === 0) return null;
    if (plan.source === 'template' && !cfg.agendaEnabled) return null;
    const hit = findPlanItemAt(plan.items, p.minutes);
    const cur = hit?.item ?? null;
    const next = hit && hit.index + 1 < plan.items.length ? plan.items[hit.index + 1] : null;
    const actual = this.readVisibleActual(p.date);
    return {
      date: plan.date,
      dayTypeName: plan.dayType.name,
      title: plan.title,
      mood: plan.mood,
      source: plan.source,
      currentSegment: cur,
      nextSegment: next,
      items: plan.items,
      actualCount: actual.done.length,
    };
  }

  /** 汇总当日「原定计划 vs 真实实录」供夜间记忆整理（Schedule → Memory 闭环）。 */
  buildConsolidateLifeNote(date?: string): string {
    const targetDate = date && isValidDateKey(date) ? date : this.nowParts().date;
    const plan = readDayPlan(this.host.dataDir, targetDate);
    const actual = this.readVisibleActual(targetDate);
    const hasPlan = Boolean(plan && plan.source !== 'pending' && plan.items.length > 0);
    const hasActual = actual.done.length > 0;
    if (!hasPlan && !hasActual) return '';

    const lines: string[] = [];
    if (hasPlan && plan) {
      const planHighlights = plan.items
        .filter((it) => classifyPlanItem(it) !== 'asleep')
        .slice(0, 6)
        .map((it) => `${it.start} ${it.activity}`)
        .join('；');
      lines.push(`今天原本的打算（${plan.dayType.name}${plan.title ? ` · ${plan.title}` : ''}）：${planHighlights || '自由安排'}`);
    }
    if (hasActual) {
      const doneHighlights = actual.done
        .slice(-6)
        .map((d) => `${d.hm} ${d.activity}${d.note ? `（${d.note.slice(0, 36)}）` : ''}`)
        .join('；');
      lines.push(`今天实际留痕的实录：${doneHighlights}`);
    }
    if (hasPlan && hasActual) {
      lines.push('（如果有临时改主意或和原定计划不一样的小插曲，往往是最值得留下的真实经历。）');
    }
    return lines.join('\n');
  }

  /** 合并三轨待办（共同约定直连 memoryStore，猫猫小事与个人待办走 life/todos.json）。 */
  listUnifiedTodos(): UnifiedTodoItem[] {
    const tz = this.host.tz();
    const promises: UnifiedTodoItem[] = this.host.memoryStore
      .entries()
      .filter((r) => !r.archived && r.reviewStatus === 'approved' && r.kind === 'thread')
      .map((r) => {
        const rawStatus = String(r.details?.status ?? 'open');
        const status: TodoStatus = rawStatus === 'done' ? 'done' : rawStatus === 'dropped' ? 'dropped' : 'open';
        const dueText = r.details?.due ? String(r.details.due) : undefined;
        return {
          id: r.id,
          track: 'promise',
          text: String(r.details?.what || r.text),
          note: r.details?.what && r.text !== r.details.what ? r.text : undefined,
          status,
          dueDate: extractDueDate(dueText),
          dueText,
          priority: r.details?.pinned ? 'high' : 'normal',
          repeat: 'none',
          shareWithCompanion: true,
          source: 'memory',
          createdAt: r.createdAt || r.ts,
          updatedAt: r.updatedAt || r.ts,
          memoryId: r.id,
        };
      });

    const locals: UnifiedTodoItem[] = readLocalTodos(this.host.dataDir).map((item) => ({
      id: item.id,
      track: item.track,
      text: item.text,
      note: item.note,
      status: item.status,
      dueDate: item.dueDate,
      dueText: item.dueText,
      priority: item.priority,
      repeat: item.repeat,
      shareWithCompanion: item.shareWithCompanion,
      source: item.source,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      completedAt: item.completedAt,
    }));

    // 让未完成项优先、有近期截止日优先
    const all = [...promises, ...locals];
    const orderStatus = (s: TodoStatus) => (s === 'open' ? 0 : s === 'done' ? 1 : 2);
    const today = localDate(new Date().toISOString(), tz);
    return all.sort((a, b) => {
      const ds = orderStatus(a.status) - orderStatus(b.status);
      if (ds !== 0) return ds;
      const da = a.dueDate || '9999-99-99';
      const db = b.dueDate || '9999-99-99';
      if (da !== db) {
        if (da < today && db >= today) return -1;
        if (db < today && da >= today) return 1;
        return da.localeCompare(db);
      }
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });
  }

  /** 返回配置页中已开启的内置能力开关。 */
  private builtinFlags(): BuiltinCapabilityFlags {
    const cfg = this.host.cfg();
    return {
      neighborhood: cfg.builtinNeighborhoodEnabled === true,
      wardrobe: cfg.builtinWardrobeEnabled === true,
      imggen: cfg.builtinImggenEnabled === true,
      room: cfg.builtinRoomEnabled === true,
      dining: cfg.builtinDiningEnabled === true,
      outing: cfg.builtinOutingEnabled === true,
      outingNearby: cfg.builtinOutingEnabled === true && cfg.outingNearbyEnabled === true,
    };
  }

  /** 三层注入第一层：给 envPromptVars 使用的低频粗背景。 */
  envSummary(now = new Date()): string {
    const cfg = this.host.cfg();
    const parts: string[] = [];
    if (cfg.lifeEngineEnabled) {
      const p = this.nowParts(now);
      const today = readDayPlan(this.host.dataDir, p.date);
      const tomorrow = p.hour >= 18 ? readDayPlan(this.host.dataDir, addDays(p.date, 1)) : null;
      const caps = readCapabilities(this.host.dataDir);
      const lifeText = buildLifeEnvSummary(today, tomorrow, caps, this.builtinFlags());
      if (lifeText) parts.push(lifeText);
    }
    if (cfg.builtinWardrobeEnabled) {
      parts.push(buildWardrobeEnvLine(this.host.dataDir));
    }
    if (cfg.builtinImggenEnabled) {
      parts.push(buildImggenEnvLine(this.host.dataDir));
    }
    if (cfg.builtinRoomEnabled) {
      parts.push(buildRoomEnvLine(this.host.dataDir, cfg.builtinOutingEnabled === true, cfg.builtinDiningEnabled === true));
    }
    return parts.join('\n');
  }

  private buildPlanInvitationPreview(targetDate: string, opts: PlanOptions & { draftConfig?: Partial<PlanContextConfig> }) {
    const now = opts.now ?? new Date();
    const safeDate = isValidDateKey(targetDate) ? targetDate : addDays(this.nowParts(now).date, 1);
    const dayTypes = readDayTypes(this.host.dataDir);
    const existing = readDayPlan(this.host.dataDir, safeDate);
    const forcedId = opts.forcedDayTypeId || (existing?.lockedDayType ? existing.dayType.id : '');
    const dCtx = this.dynamicContext(safeDate);
    // 同一日期预览与发邀请复用抽签值，权重和内容仍实时重算。
    const roll = this.previewRolls.get(safeDate) ?? Math.random();
    if (this.previewRolls.size >= 32) this.previewRolls.delete(this.previewRolls.keys().next().value!);
    this.previewRolls.set(safeDate, roll);
    const { picked, entries } = pickDynamicDayType(dayTypes, dCtx, { forcedId, rand: () => roll });
    const weightSummary = entries.find((e) => e.dayType.id === picked.id);

    const planContextConfig = normalizePlanContextConfig(opts.draftConfig, readPlanContextConfig(this.host.dataDir));
    const { limits, sections } = planContextConfig;
    const capabilities = readCapabilities(this.host.dataDir);
    const neighborhoodContext = sections.neighborhood ? this.neighborhoodContext(safeDate, 'plan', capabilities) : null;

    // 收集近 48h 真实记忆与感受
    const cutoff = now.getTime() - 48 * 3_600_000;
    const recentMemories = !sections.recentMemories ? [] : this.host.memoryStore
      .entries()
      .filter((r) => !r.archived && r.reviewStatus === 'approved' && r.kind === 'episode' && Date.parse(r.ts) >= cutoff)
      .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
      .slice(0, limits.recentMemories)
      .map((r) => {
        const felt = r.details?.howIFelt ? `（当时感受：${r.details.howIFelt}）` : '';
        return `${r.text.slice(0, 90)}${felt}`;
      });

    // 收集近 2 天真实实录（按小灶与邻里开关共享过滤，关闭态绝不混入历史邻里实录）
    const todayDate = this.nowParts(now).date;
    const todayActual = this.readVisibleActual(todayDate);
    const yestActual = this.readVisibleActual(addDays(todayDate, -1));
    const recentActualRecords = [...yestActual.done, ...todayActual.done];
    const recentActuals = recentActualRecords
      .slice(Math.max(0, recentActualRecords.length - limits.recentActuals))
      .map((a) => `${a.hm} ${a.activity}${a.note ? `（${a.note.slice(0, 30)}）` : ''}`);

    // 收集挂着的共同约定和面向猫猫的待办
    const dueTodos = !sections.dueTodos ? [] : this.listUnifiedTodos()
      .filter((t) => t.status === 'open' && t.shareWithCompanion)
      .slice(0, limits.dueTodos);

    // 收集稳定习惯与规矩
    const preferences = !sections.preferences ? [] : this.host.memoryStore
      .entries()
      .filter((r) => !r.archived && r.reviewStatus === 'approved' && (r.kind === 'rule' || r.kind === 'person' || r.kind === 'self'))
      .sort((a, b) => b.importance - a.importance)
      .slice(0, limits.preferences)
      .map((r) => r.text.slice(0, 60));

    const state = this.host.state();
    const cnDay = getChineseCalendarDay(safeDate);
    const holidayName = cnDay?.festival || state.holidays?.[safeDate] || '';
    const profile = this.host.currentProfile();
    const birthdayMmdd = profile?.birthday ? profile.birthday.slice(-5) : '';
    const matchedMilestones = matchMilestonesForDate(readMilestones(this.host.dataDir), safeDate);
    const specialParts = [
      birthdayMmdd && birthdayMmdd === safeDate.slice(5, 10) ? `${profile?.name || '你'}的生日` : '',
      ...matchedMilestones.map((m) => m.occurrenceLabel),
    ].filter(Boolean);
    const specialNote = specialParts.join('、');
    const resolvedWeather = resolveWeatherForDate(
      readWeatherHistory(this.host.dataDir),
      safeDate,
      todayDate,
      state.weather,
      this.host.tz(),
    );
    const weatherHint = resolvedWeather
      ? `${resolvedWeather.city} ${resolvedWeather.dominantText} ${resolvedWeather.minTemp}~${resolvedWeather.maxTemp}℃${resolvedWeather.isForecast ? '（明日预报）' : ''}`.trim()
      : state.weather
        ? `${state.weather.city} ${weatherText(state.weather.weatherCode)} ${Math.round(state.weather.temperature)}℃`.trim()
        : '';

    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const wd = weekdays[new Date(`${safeDate}T12:00:00Z`).getUTCDay()] ?? '';

    // 收集未来 3 天内临近纪念日 / 倒数日
    const upcomingMilestones = calcUpcomingMilestones(readMilestones(this.host.dataDir), safeDate, 3)
      .map((m) => (m.daysLeft === 0 ? `${m.label}（就是这天）` : `${m.label}（还有 ${m.daysLeft} 天，${m.nextDate}）`));

    // 收集往年同月同日历史回忆（去年今天）
    const safeYear = safeDate.slice(0, 4);
    const safeMmdd = safeDate.slice(5, 10);
    const onThisDayMemories = !sections.onThisDayMemories ? [] : this.host.memoryStore
      .entries()
      .filter((r) => {
        if (r.archived || r.reviewStatus !== 'approved') return false;
        const d = localDate(r.ts, this.host.tz());
        return d.slice(5, 10) === safeMmdd && d.slice(0, 4) < safeYear;
      })
      .sort((a, b) => b.importance - a.importance)
      .slice(0, limits.onThisDayMemories)
      .map((r) => `${localDate(r.ts, this.host.tz()).slice(0, 4)}年这天：${r.text.slice(0, 80)}`);

    const recentUserEmotion = this.recentUserEmotion(24, now.getTime());

    const text = buildPlanInvitationText({
      targetDate: safeDate,
      weekday: wd,
      pickedDayType: picked,
      weightSummary,
      rewrite: opts.rewrite,
      userPrompt: cleanStr(opts.prompt, 200),
      upcomingMilestones,
      onThisDayMemories,
      recentUserEmotion,
      recentMemories,
      recentActuals,
      dueTodos,
      preferences,
      weatherHint,
      holidayName,
      specialNote,
      capabilities, planContextConfig, neighborhoodContext,
      builtinFlags: this.builtinFlags(),
      recentActionHistory: recentActualRecords,
      nowMs: now.getTime(),
    });

    const cjk = text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g)?.length ?? 0;
    const preview: PlanContextPreviewPayload = {
      date: safeDate, weekday: wd, dayTypeName: picked.name, text,
      charCount: text.length, lineCount: text.split('\n').length,
      estimatedTokens: Math.ceil((cjk * 65 + (text.length - cjk) * 28) / 100),
      neighborhoodEnabled: !!neighborhoodContext,
      appointmentCount: neighborhoodContext?.appointments.length ?? 0,
    };
    return { preview, picked, existing, now };
  }

  requestPlanForDate(targetDate: string, opts: PlanOptions = {}) {
    return this.invitePlan(targetDate, opts);
  }

  async invitePlan(targetDate: string, opts: PlanOptions = {}) {
    const { preview: { date: safeDate, text }, picked, existing, now } = this.buildPlanInvitationPreview(targetDate, opts);
    this.previewRolls.delete(safeDate);
    // 若原本没有计划则先落 pending 占位防止重复推送；若最终未能送达则撤回占位以便后续重试
    const createdPending = !existing;
    if (createdPending) {
      writeDayPlan(this.host.dataDir, {
        date: safeDate,
        dayType: { id: picked.id, name: picked.name, group: picked.group },
        work: picked.isWork === true,
        title: '',
        mood: '',
        items: [],
        source: 'pending',
        by: 'timer',
        generatedAt: now.getTime(),
        changes: [],
      });
    }

    const delivered = await this.host.pushInternalEvent(
      'companion.life.plan',
      text,
      { date: safeDate, dayType: picked.id, rewrite: Boolean(opts.rewrite) },
      'flush',
    );
    if (!delivered && createdPending) {
      deleteDayPlan(this.host.dataDir, safeDate);
    }
    this.host.mind('trigger', `邀请规划 ${safeDate} 日程（推荐日型：${picked.name}）`, { date: safeDate });
    return { ok: delivered, date: safeDate, dayType: picked.name, delivered };
  }

  /** 周期 tick：处理每晚规划明天、白天自由时间轻唤与每日定时写手记提醒。 */
  async tick(now = new Date()): Promise<void> {
    const cfg = this.host.cfg();
    if (!cfg.lifeEngineEnabled) return;
    const p = this.nowParts(now);

    // 1. 若开启模板兜底则确保今天有一份计划；若关闭兜底则仍读取已落盘的自主/手动日程供自由时间评估使用
    const ensPlan = this.ensureTodayPlan(now);
    const diskToday = ensPlan ?? readDayPlan(this.host.dataDir, p.date);
    const todayPlan = diskToday && diskToday.source !== 'pending' && diskToday.items.length > 0 ? diskToday : null;

    // 1.5 检测今日日程自然推进切换：冷启动首次仅记录基线不打扰；后续自然跨段（含从清醒切入入睡）按配置模式推送场景化提醒
    const caps = readCapabilities(this.host.dataDir);
    if (todayPlan) {
      const hit = findPlanItemAt(todayPlan.items, p.minutes);
      const cur = hit?.item ?? null;
      const nextKey = this.segmentKeyOf(todayPlan.date, cur);
      if (this.lastSegmentKey === null) {
        this.lastSegmentKey = nextKey;
        this.lastSegmentItem = cur;
      } else if (nextKey && nextKey !== this.lastSegmentKey) {
        const prevItem = this.lastSegmentItem ?? (hit && hit.index > 0 ? todayPlan.items[hit.index - 1] : null);
        this.lastSegmentKey = nextKey;
        this.lastSegmentItem = cur;
        const notifyMode = cfg.lifeSegmentNotifyMode ?? 'flush';
        const curIsSleep = classifyPlanItem(cur, caps.categories) === 'asleep';
        const prevIsSleep = classifyPlanItem(prevItem, caps.categories) === 'asleep';
        // 连续两段都是睡觉时不打扰；从清醒切入入睡轻推一次，进入任意非睡眠段按配置推送
        if (notifyMode !== 'off' && cur && !(curIsSleep && prevIsSleep)) {
          const focus = this.host.getActiveFocus?.();
          const deferredByFocus = focus?.shieldActive && this.deferFocusSegment(focus.id, todayPlan, now, cur, prevItem);
          const outing = !deferredByFocus && this.host.getActiveOuting?.();
          const dining = !deferredByFocus && !outing ? this.host.getActiveDining?.() : null;
          const deferredByOuting = Boolean(outing && (outing.id.startsWith('nb:')
            ? this.deferNeighborhoodSegment('outing', outing, todayPlan, now, cur, prevItem)
            : this.deferOutingSegment(outing.id, todayPlan, now, cur, prevItem)));
          const deferredByDining = Boolean(!deferredByOuting && dining && (dining.id.startsWith('nb:')
            ? this.deferNeighborhoodSegment('dining', dining, todayPlan, now, cur, prevItem)
            : this.deferDiningSegment(dining.id, todayPlan, now, cur, prevItem)));
          if (!deferredByFocus && !deferredByOuting && !deferredByDining) {
            await this.pushSegmentMoment(todayPlan, now, 'advance', {
              previous: prevItem,
              trigger: notifyMode === 'debounce' ? 'debounce' : 'flush',
            });
          }
        }
      }
    }

    // 1.6 兜底清理已结束却未及时冲刷的多宠暂缓日程提醒，避免极少数中断路径遗漏补推
    if (this.deferredNeighborhood.size > 0) {
      const activeOutingId = this.host.getActiveOuting?.()?.id;
      const activeDiningId = this.host.getActiveDining?.()?.id;
      for (const record of [...this.deferredNeighborhood.values()]) {
        const stillLive = record.kind === 'outing'
          ? activeOutingId === `nb:${record.activityId}`
          : activeDiningId === `nb:${record.activityId}`;
        if (!stillLive) {
          await this.flushDeferredNeighborhoodSegment(record.kind, record.activityId, now);
        }
      }
    }

    // 2. 每晚到点邀请规划明天（不再被旧 agendaEnabled 拦住；留空 lifePlanTime 才关闭；已规划或 6h 内已推过则不重复）
    const planTimeText = (cfg.lifePlanTime ?? '').trim();
    const planMin = planTimeText ? hmToMinutes(planTimeText) : null;
    if (planMin !== null && p.minutes >= planMin && p.minutes <= planMin + 90) {
      const tomorrow = addDays(p.date, 1);
      const tomorrowPlan = readDayPlan(this.host.dataDir, tomorrow);
      const hasValidTomorrow = Boolean(
        tomorrowPlan
        && (
          (tomorrowPlan.source !== 'pending' && tomorrowPlan.items.length > 0)
          || (tomorrowPlan.source === 'pending' && now.getTime() - tomorrowPlan.generatedAt < 6 * 3_600_000)
        ),
      );
      if (!hasValidTomorrow) {
        await this.requestPlanForDate(tomorrow, { now });
      }
    }

    // 3. 白天自由时间档位检查
    const freeSlots = cfg.lifeFreeSlots || '';
    if (freeSlots.trim() && !this.host.getActiveFocus?.()?.shieldActive) {
      const actual = readDayActual(this.host.dataDir, p.date);
      const verdict = evaluateFreeTick(actual, todayPlan, {
        nowMinutes: p.minutes,
        freeSlots,
        graceMinutes: 25,
        busyCall: cfg.lifeFreeBusyCall === true,
        categories: caps.categories,
      });
      if (verdict.action === 'skip' && verdict.slot) {
        const nowMs = now.getTime();
        for (const s of [...(verdict.mergedSlots ?? []), verdict.slot]) {
          actual.firedSlots[s] = nowMs;
          actual.skippedSlots[s] = { at: nowMs, doing: verdict.doing || '在忙' };
        }
        writeDayActual(this.host.dataDir, actual);
      } else if (verdict.action === 'fire' && verdict.slot) {
        const nowMs = now.getTime();
        for (const s of [...(verdict.mergedSlots ?? []), verdict.slot]) {
          actual.firedSlots[s] = nowMs;
        }
        writeDayActual(this.host.dataDir, actual);

        const state = this.host.state();
        const nowHm = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
        const whispers = this.listUnifiedTodos().filter((t) => t.track === 'whisper' && t.status === 'open');
        const text = buildFreeWakeText({
          slot: verdict.slot,
          nowHm,
          nowMinutes: p.minutes,
          kind: verdict.kind ?? 'free',
          plan: todayPlan,
          actual,
          energy: state.energy,
          moodLabel: moodLabel(state.mood),
          capabilities: readCapabilities(this.host.dataDir),
          builtinFlags: this.builtinFlags(),
          whispers,
          recentUserEmotion: this.recentUserEmotion(24, nowMs),
          nowMs,
        });
        await this.host.pushInternalEvent('companion.life.free', text, { slot: verdict.slot, kind: verdict.kind }, 'flush');
        this.host.mind('trigger', `自由时间轻唤（${verdict.slot}）`, { slot: verdict.slot });
      }
    }

    // 4. 每日定时提醒写生活手记（当天尚无手记且未提醒过才轻唤一次）
    if (cfg.lifeJournalReminderEnabled) {
      const reminderMin = hmToMinutes(cfg.lifeJournalReminderTime || '22:00');
      if (reminderMin !== null && p.minutes >= reminderMin && p.minutes <= reminderMin + 90) {
        const actual = readDayActual(this.host.dataDir, p.date);
        if (!actual.journalRemindedAt) {
          const hasJournalToday = readJournal(this.host.dataDir, 20)
            .some((entry) => localDate(entry.ts, this.host.tz()) === p.date);
          actual.journalRemindedAt = now.getTime();
          writeDayActual(this.host.dataDir, actual);
          if (!hasJournalToday) {
            await this.requestJournal({
              date: p.date,
              mode: 'scheduled',
              prompt: cfg.lifeJournalReminderPrompt || '',
              now,
            });
          }
        }
      }
    }
  }

  /** 将一次实时天气快照去噪写入每日天气归档。 */
  recordWeatherSnapshot(snapshot: WeatherSnapshot): void {
    archiveWeatherSnapshot(this.host.dataDir, snapshot, this.host.tz());
  }

  /** 返回未来 horizonDays 天内即将到来的纪念日与倒数日。 */
  listUpcomingMilestones(today?: string, horizonDays = 30): UpcomingMilestone[] {
    const baseDate = today && isValidDateKey(today) ? today : this.nowParts().date;
    return calcUpcomingMilestones(readMilestones(this.host.dataDir), baseDate, horizonDays);
  }

  /** 读取生活手记相关配置（定时提醒、提示词与字数上限）。 */
  getJournalConfig() {
    const cfg = this.host.cfg();
    const maxChars = Math.max(80, Math.min(2000, Math.round(Number(cfg.lifeJournalMaxChars) || 600)));
    const contextChars = Math.max(40, Math.min(800, Math.round(Number(cfg.lifeJournalContextChars) || 160)));
    return {
      reminderEnabled: cfg.lifeJournalReminderEnabled === true,
      reminderTime: cfg.lifeJournalReminderTime || '22:00',
      reminderPrompt: cfg.lifeJournalReminderPrompt || '',
      maxChars,
      contextChars,
    };
  }

  /** 触发一次「邀请写手记」或「定时提醒写手记」内部事件。 */
  async requestJournal(opts: {
    date?: string;
    mode?: 'manual' | 'scheduled';
    prompt?: string;
    now?: Date;
  } = {}): Promise<{ ok: boolean; date: string; delivered: boolean }> {
    const now = opts.now ?? new Date();
    const p = this.nowParts(now);
    const safeDate = opts.date && isValidDateKey(opts.date) ? opts.date : p.date;
    const mode = opts.mode ?? 'manual';
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const wd = weekdays[new Date(`${safeDate}T12:00:00Z`).getUTCDay()] ?? '';
    const state = this.host.state();
    const cn = getChineseCalendarDay(safeDate);
    const weather = resolveWeatherForDate(
      readWeatherHistory(this.host.dataDir),
      safeDate,
      p.date,
      state.weather,
      this.host.tz(),
    );
    const weatherHint = weather
      ? `${weather.city} ${weather.dominantText} ${weather.minTemp}~${weather.maxTemp}℃`
      : '';
    const actual = this.readVisibleActual(safeDate);
    const actuals = actual.done.slice(-6).map((a) => `${a.hm} ${a.activity}${a.note ? `（${a.note.slice(0, 30)}）` : ''}`);
    const memories = this.host.memoryStore
      .entries()
      .filter((r) => !r.archived && r.reviewStatus === 'approved' && localDate(r.ts, this.host.tz()) === safeDate)
      .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
      .slice(0, 5)
      .map((r) => {
        const felt = r.details?.howIFelt ? `（当时感受：${r.details.howIFelt}）` : '';
        return `${r.text.slice(0, 90)}${felt}`;
      });
    const milestones = matchMilestonesForDate(readMilestones(this.host.dataDir), safeDate).map((m) => m.occurrenceLabel);
    const jcfg = this.getJournalConfig();
    const text = buildJournalInvitationText({
      date: safeDate,
      weekday: wd,
      mode,
      userPrompt: cleanStr(opts.prompt, 200),
      maxChars: jcfg.maxChars,
      weatherHint,
      holidayName: cn?.festival || state.holidays?.[safeDate] || '',
      lunarFull: cn?.lunarFull || '',
      milestones,
      actuals,
      memories,
    });
    const delivered = await this.host.pushInternalEvent(
      'companion.life.journal',
      text,
      { date: safeDate, mode },
      'flush',
    );
    this.host.mind(
      'trigger',
      mode === 'manual' ? `邀请写 ${safeDate} 生活手记` : `定时提醒写 ${safeDate} 生活手记`,
      { date: safeDate },
    );
    return { ok: delivered, date: safeDate, delivered };
  }

  /** 触发一次「邀请猫猫写纪念卡片 / 补一句寄语」内部事件。 */
  async requestMilestoneInvite(opts: {
    date?: string;
    cardId?: string;
    title?: string;
    extraPrompt?: string;
    now?: Date;
  }): Promise<{ ok: boolean; date: string; delivered: boolean }> {
    const now = opts.now ?? new Date();
    const p = this.nowParts(now);
    const existing = opts.cardId ? readMilestones(this.host.dataDir).find((c) => c.id === opts.cardId) : undefined;
    const safeDate = existing?.date || (opts.date && isValidDateKey(opts.date) ? opts.date : p.date);
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const wd = weekdays[new Date(`${safeDate}T12:00:00Z`).getUTCDay()] ?? '';
    const state = this.host.state();
    const cn = getChineseCalendarDay(safeDate);
    const weather = resolveWeatherForDate(
      readWeatherHistory(this.host.dataDir),
      safeDate,
      p.date,
      state.weather,
      this.host.tz(),
    );
    const weatherHint = weather
      ? `${weather.city} ${weather.dominantText} ${weather.minTemp}~${weather.maxTemp}℃`
      : '';
    const actual = this.readVisibleActual(safeDate);
    const actuals = actual.done.slice(-5).map((a) => `${a.hm} ${a.activity}`);
    const memories = this.host.memoryStore
      .entries()
      .filter((r) => !r.archived && r.reviewStatus === 'approved' && localDate(r.ts, this.host.tz()) === safeDate)
      .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
      .slice(0, 5)
      .map((r) => r.text.slice(0, 90));
    const journals = readJournal(this.host.dataDir, Number.MAX_SAFE_INTEGER)
      .filter((j) => localDate(j.ts, this.host.tz()) === safeDate)
      .slice(0, 2)
      .map((j) => j.text.slice(0, 100));

    const text = buildMilestoneInvitationText({
      date: safeDate,
      weekday: wd,
      cardId: existing?.id,
      title: existing?.title || cleanStr(opts.title, 80),
      kind: existing?.kind,
      userNote: existing?.userNote,
      companionNote: existing?.companionNote,
      previousEntries: existing?.entries?.map((e) => ({
        author: e.author,
        text: e.text,
        date: localDate(e.createdAt, this.host.tz()),
        mood: e.mood,
      })),
      extraPrompt: cleanStr(opts.extraPrompt, 200),
      weatherHint,
      holidayName: cn?.festival || state.holidays?.[safeDate] || '',
      actuals,
      memories,
      journals,
    });
    const delivered = await this.host.pushInternalEvent(
      'companion.life.milestone',
      text,
      { date: safeDate, ...(existing?.id ? { cardId: existing.id } : {}) },
      'flush',
    );
    this.host.mind('trigger', `邀请写 ${safeDate} 纪念卡片`, { date: safeDate });
    return { ok: delivered, date: safeDate, delivered };
  }

  /** 模型工具：companion_milestone（查看、创建或补充双向纪念卡片）。 */
  async handleToolMilestone(args: Record<string, unknown>): Promise<string> {
    const action = cleanStr(args.action, 16) || 'list';
    if (action === 'list') {
      const { from, to } = historyDates(args);
      const list = readMilestones(this.host.dataDir).filter(c => (!from || c.date >= from) && (!to || c.date <= to));
      if (list.length === 0) return from || to ? '所选日期内没有纪念卡片。' : '目前还没有纪念卡片。';
      return list
        .slice(0, 20)
        .map((c) => {
          const extraCnt = c.entries?.length ? `（另含 ${c.entries.length} 条续写）` : '';
          return `[${c.id}] ${c.date} 「${c.title}」（${c.kind}${c.repeatYearly ? '·每年循环' : ''}）${c.userNote ? ` 主人：${c.userNote.slice(0, 40)}` : ''}${c.companionNote ? ` 我：${c.companionNote.slice(0, 40)}` : ''}${extraCnt}`;
        })
        .join('\n');
    }

    if (action === 'read') {
      const id = cleanStr(args.id, 64);
      if (!id) return '请填写纪念卡片 id。';
      const cards = readMilestones(this.host.dataDir);
      const exact = cards.find(c => c.id === id);
      const matches = exact ? [exact] : cards.filter(c => c.id.startsWith(id));
      if (matches.length > 1) return '匹配到多张纪念卡片，请使用完整 id。';
      const card = matches[0];
      if (!card) return '没找到对应的纪念卡片。';
      const memory = card.memoryId ? this.host.memoryStore.read(card.memoryId) : undefined;
      const tags = new Set([card.kind, card.theme, ...(card.repeatYearly ? ['每年循环'] : []),
        ...(memory?.reviewStatus === 'approved' ? memory.tags : [])]);
      const mood = (value?: string) => value ? '（心情：' + value + '）' : '';
      return [
        '「' + card.title + '」 ' + card.date + ' · ' + card.kind + ' [' + card.id + ']',
        '主人寄语：' + (card.userNote || '暂无'),
        '我的寄语：' + (card.companionNote || '暂无') + mood(card.companionMood),
        ...(card.entries ?? []).map(e => e.createdAt + (e.author === 'user' ? ' 主人续写：' : ' 我续写：') + e.text + mood(e.mood)),
        '关联标签：' + [...tags].join('、'),
        card.memoryId && '关联记忆：' + card.memoryId,
      ].filter(Boolean).join('\n');
    }

    const remember = args.remember === true;
    if (action === 'update' || action === 'append') {
      const rawId = cleanStr(args.id, 64);
      const all = readMilestones(this.host.dataDir);
      const target = all.find((c) => c.id === rawId) ?? all.find((c) => rawId && c.id.startsWith(rawId));
      if (!target) return '没找到对应的纪念卡片。';
      const companionNote = cleanStr(args.companionNote, MILESTONE_NOTE_MAX_LEN);
      if (!companionNote) return '请填写你想写给这张纪念卡片的寄语（companionNote）。';
      const companionMood = cleanStr(args.companionMood, 24);
      const shouldOverwrite = action === 'update' && args.overwrite === true;
      const isAppending = action === 'append' || (Boolean(target.companionNote) && !shouldOverwrite);

      let memoryId = target.memoryId;
      let rememberedNew = false;
      if (remember && (isAppending || !memoryId)) {
        const added = this.host.memoryStore.add({
          kind: 'episode',
          text: `纪念日「${target.title}」（${target.date}）${isAppending ? '续写' : ''}：${companionNote}`,
          scope: this.host.activeScope(),
          importance: 0.85,
          confidence: 0.95,
          source: 'manual',
          tags: ['milestone', target.kind],
          details: { ...(companionMood ? { howIFelt: companionMood } : {}) },
        });
        if (added?.id) {
          rememberedNew = true;
          if (!memoryId) memoryId = added.id;
        }
      }

      const saved = isAppending
        ? appendMilestoneEntry(this.host.dataDir, {
            id: target.id,
            author: 'companion',
            text: companionNote,
            mood: companionMood || undefined,
            memoryId,
          })
        : upsertMilestone(this.host.dataDir, {
            id: target.id,
            companionNote,
            companionMood,
            companionUpdatedAt: new Date().toISOString(),
            memoryId,
          });
      this.host.mind(
        'action',
        isAppending ? `为纪念卡片「${saved.title}」追加了一条新寄语` : `为纪念卡片「${saved.title}」写下了寄语`,
        { date: saved.date },
      );
      return isAppending
        ? `已为纪念卡片「${saved.title}」（${saved.date}）追加了一条新寄语（原寄语完整保留）${rememberedNew ? '，并同步珍藏进记忆' : ''}。`
        : `已为纪念卡片「${saved.title}」（${saved.date}）写好寄语${memoryId ? '，并同步珍藏进记忆' : ''}。`;
    }

    if (action === 'create') {
      const date = cleanStr(args.date, 10) || this.nowParts().date;
      const title = cleanStr(args.title, 80);
      if (!title) return '创建纪念卡片需要填写 title。';
      const companionNote = cleanStr(args.companionNote, MILESTONE_NOTE_MAX_LEN);
      const companionMood = cleanStr(args.companionMood, 24);
      const kind = (cleanStr(args.kind, 16) || 'moment') as MilestoneKind;
      const theme = (cleanStr(args.theme, 16) || 'rose') as MilestoneTheme;
      let memoryId: string | undefined;
      if (remember) {
        const added = this.host.memoryStore.add({
          kind: 'episode',
          text: `纪念日「${title}」（${date}）：${companionNote || title}`,
          scope: this.host.activeScope(),
          importance: 0.85,
          confidence: 0.95,
          source: 'manual',
          tags: ['milestone', kind],
          details: { ...(companionMood ? { howIFelt: companionMood } : {}) },
        });
        memoryId = added?.id;
      }
      const saved = upsertMilestone(this.host.dataDir, {
        date,
        title,
        kind,
        repeatYearly: typeof args.repeatYearly === 'boolean' ? args.repeatYearly : kind === 'anniversary',
        theme,
        companionNote,
        companionMood,
        companionUpdatedAt: companionNote ? new Date().toISOString() : undefined,
        memoryId,
      });
      this.host.mind('action', `新建纪念卡片「${saved.title}」（${saved.date}）`, { date: saved.date });
      return `已创建纪念卡片「${saved.title}」（${saved.date}）${memoryId ? '，并同步珍藏进记忆' : ''}。`;
    }

    return '不支持的 action，请使用 list / read / create / update / append。';
  }

  // ==================== 模型工具处理 ====================

  async handleToolPlan(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action ?? 'now');
    const now = new Date();
    const p = this.nowParts(now);
    const nowHm = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
    const resolveDate = (raw: unknown, fallback: string) => {
      const s = String(raw ?? '').trim().toLowerCase();
      if (!s || s === 'today') return p.date;
      if (s === 'tomorrow') return addDays(p.date, 1);
      if (s === 'yesterday') return addDays(p.date, -1);
      return isValidDateKey(s) ? s : fallback;
    };

    if (action === 'now') {
      const plan = this.ensureTodayPlan(now) ?? readDayPlan(this.host.dataDir, p.date);
      const actual = this.readVisibleActual(p.date);
      return buildLifeNowText(plan, actual, p.minutes, nowHm);
    }

    if (action === 'view') {
      const date = resolveDate(args.date, p.date);
      const plan = readDayPlan(this.host.dataDir, date);
      if (!plan || plan.items.length === 0) return `${date} 还没有排定分段日程。`;
      const rows = plan.items.map((it) => {
        const extra = [it.outfit ? `穿着:${it.outfit}` : '', it.scene ? `场景:${it.scene}` : ''].filter(Boolean);
        return `- ${it.start}–${it.end} ${it.activity}（${it.location}）${it.detail ? `：${it.detail}` : ''}${extra.length ? ` [${extra.join('；')}]` : ''}`;
      });
      return `${plan.date} · ${plan.dayType.name}${plan.title ? ` · ${plan.title}` : ''}${plan.mood ? `（${plan.mood}）` : ''}\n${rows.join('\n')}`;
    }

    if (action === 'plan') {
      const date = resolveDate(args.date, addDays(p.date, 1));
      if (!Array.isArray(args.items) || args.items.length < 2) {
        throw new Error('提交全天计划至少需要 2 段日程（items）');
      }
      const dayTypes = readDayTypes(this.host.dataDir);
      const wantedType = cleanStr(args.dayType, 40);
      const matched = dayTypes.find((d) => d.id === wantedType || d.name === wantedType)
        ?? pickDynamicDayType(dayTypes, this.dynamicContext(date)).picked;
      const categories = readCapabilities(this.host.dataDir).categories;
      const saved = writeDayPlan(this.host.dataDir, {
        date,
        dayType: { id: matched.id, name: matched.name, group: matched.group },
        work: typeof args.work === 'boolean' ? args.work : matched.isWork === true,
        title: cleanStr(args.title, 60) || matched.name,
        mood: cleanStr(args.mood, 40) || '平稳',
        items: normalizePlanItems(args.items, 36, categories),
        source: 'model',
        by: 'companion',
        generatedAt: now.getTime(),
        changes: [],
      });
      if (date === p.date) {
        this.syncStateFromPlan(this.host.state(), now);
        this.syncSegmentKeyQuietly(saved, now);
        this.host.saveState(true);
      }
      this.host.mind('action', `规划了 ${date} 的全天日程（${saved.dayType.name}，共 ${saved.items.length} 段）`, { date });
      return `已记下 ${date} 的日程（${saved.dayType.name}，共 ${saved.items.length} 段）。`;
    }

    if (action === 'adjust' || action === 'split') {
      const targetMode = cleanStr(args.target, 16).toLowerCase();
      const date = targetMode === 'current' ? p.date : resolveDate(args.date, p.date);
      const plan = readDayPlan(this.host.dataDir, date)
        ?? (date === p.date ? this.ensureTodayPlan(now) : null);
      if (!plan || plan.items.length === 0) throw new Error(`${date} 还没有日程可调整`);

      let start = cleanStr(args.start, 10);
      let end = cleanStr(args.end, 10);
      if (targetMode === 'current' || (!start && !end && date === p.date)) {
        const curHit = findPlanItemAt(plan.items, p.minutes);
        if (!curHit) throw new Error('当前时刻未匹配到日程时段');
        const curEndMin = parseClockMinutes(curHit.item.end) ?? 1440;
        start = args.fromNow === true && p.minutes < curEndMin ? nowHm : curHit.item.start;
        end = curHit.item.end;
      }
      if (!start || !end) throw new Error('调整日程需要提供 start 和 end（HH:MM），或传 target="current" 定位当前时段');
      if (date === p.date) {
        const endMin = parseClockMinutes(end);
        if (endMin !== null && endMin <= p.minutes) {
          throw new Error('已经过去的时段不能改写，请调整当前或未来的时段');
        }
      }

      const categories = readCapabilities(this.host.dataDir).categories;
      const rawSegments = Array.isArray(args.segments)
        ? args.segments
        : (action === 'split' && Array.isArray(args.items) ? args.items : null);
      const isSplit = action === 'split' || (Array.isArray(args.segments) && args.segments.length > 0);
      if (isSplit) {
        if (!rawSegments || rawSegments.length === 0) {
          throw new Error('拆细时段（split）需要提供 items 或 segments 数组');
        }
        const nextItems = applyPlanSplit(
          plan.items,
          start,
          end,
          rawSegments as Array<Partial<LifePlanItem> & { start: string; end: string; activity: string }>,
          categories,
        );
        const summary = rawSegments
          .slice(0, 4)
          .map((seg) => cleanStr((seg as Record<string, unknown>)?.activity, 20))
          .filter(Boolean)
          .join(' / ');
        const note = `${start}–${end} 细化为 ${rawSegments.length} 段${summary ? `（${summary}）` : ''}`;
        const saved = writeDayPlan(this.host.dataDir, {
          ...plan,
          items: nextItems,
          changes: [...plan.changes, { at: now.getTime(), by: 'companion', note }].slice(-30),
        });
        if (date === p.date) {
          this.syncStateFromPlan(this.host.state(), now);
          this.syncSegmentKeyQuietly(saved, now);
          this.host.saveState(true);
        }
        this.host.mind('action', `细化 ${date} 日程：${note}`, { date });
        return `已将 ${date} 的 ${start}–${end} 拆细为 ${rawSegments.length} 段。`;
      }

      const strList = (v: unknown) =>
        (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? [v] : [])
          .map((x) => cleanStr(x, 36))
          .filter(Boolean)
          .slice(0, 6);
      const props = strList(args.props);
      const withs = strList(args.with);
      const nextItems = applyPlanAdjust(plan.items, {
        start,
        end,
        activity: cleanStr(args.activity, 40),
        location: cleanStr(args.location, 30),
        detail: cleanStr(args.detail, 240),
        category: args.category as LifePlanItem['category'] | undefined,
        outfit: cleanStr(args.outfit, 48) || undefined,
        scene: cleanStr(args.scene, 48) || undefined,
        situation: cleanStr(args.situation, 24) || undefined,
        roomPose: cleanStr(args.roomPose, 24) || undefined,
        ...(props.length ? { props } : {}),
        ...(withs.length ? { with: withs } : {}),
      }, categories);
      const note = cleanStr(args.activity, 40)
        ? `${start}–${end} 改为「${cleanStr(args.activity, 40)}」`
        : `取消 ${start}–${end} 安排`;
      const saved = writeDayPlan(this.host.dataDir, {
        ...plan,
        items: nextItems,
        changes: [...plan.changes, { at: now.getTime(), by: 'companion', note }].slice(-30),
      });
      if (date === p.date) {
        this.syncStateFromPlan(this.host.state(), now);
        this.syncSegmentKeyQuietly(saved, now);
        this.host.saveState(true);
      }
      this.host.mind('action', `调整 ${date} 日程：${note}`, { date });
      return `已更新 ${date} 日程：${note}。`;
    }

    if (action === 'day_toggle') {
      const date = resolveDate(args.date, p.date);
      const work = args.work === true;
      const dayTypes = readDayTypes(this.host.dataDir);
      const { picked } = pickDynamicDayType(dayTypes, this.dynamicContext(date, work));
      const next = buildTemplateDayPlan(date, picked, now.getTime());
      next.work = work;
      next.by = 'companion';
      writeDayPlan(this.host.dataDir, next);
      if (date === p.date) {
        this.syncStateFromPlan(this.host.state(), now);
        this.host.saveState(true);
      }
      return `已将 ${date} 调整为「${work ? '工作日' : '非工作日'}」（${picked.name}）。`;
    }

    throw new Error(`不支持的 action：${action}`);
  }

  async handleToolLog(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action ?? 'record');
    const now = new Date();
    const p = this.nowParts(now);
    const nowHm = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;

    if (action === 'list') {
      const date = isValidDateKey(String(args.date ?? '')) ? String(args.date) : p.date;
      const actual = this.readVisibleActual(date);
      if (actual.done.length === 0) return `${date} 还没有实际活动记录。`;
      const rawLimit = args.limit === undefined ? 30 : Number(args.limit);
      const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.round(rawLimit))) : 30;
      const rawOffset = args.offset === undefined ? 0 : Number(args.offset);
      const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.round(rawOffset)) : 0;
      const page = actual.done.slice(offset, offset + limit);
      if (!page.length) return `${date} 共记下 ${actual.done.length} 件做过的事，offset=${offset} 已超出范围。`;
      const range = actual.done.length > page.length ? `（当前展示第 ${offset + 1}–${offset + page.length} 条，可调 limit/offset 查看其余）` : '';
      return `${date} 已记下 ${actual.done.length} 件做过的事${range}：\n`
        + page.map((d) => `- ${d.hm} ${d.activity}${d.note ? `：${d.note}` : ''} — id ${d.id.slice(0, 8)}`).join('\n');
    }

    if (action === 'update') {
      const date = isValidDateKey(String(args.date ?? '')) ? String(args.date) : p.date;
      const id = cleanStr(args.id, 64) || undefined;
      const hasActivity = args.activity !== undefined;
      const hasNote = args.note !== undefined;
      if (!hasActivity && !hasNote) throw new Error('修订实录请至少提供新的 activity 或 note');
      const res = updateDayActual(this.host.dataDir, date, {
        id,
        ...(hasActivity ? { activity: String(args.activity ?? '') } : {}),
        ...(hasNote ? { note: String(args.note ?? '') } : {}),
      });
      if (!res) return id ? `${date} 没找到 id=${id} 对应的实录。` : `${date} 还没有可修订的实录。`;
      const { record } = res;
      let syncedMemory = false;
      if (record.rememberedId && this.host.cfg().memoryEnabled) {
        const syncedText = record.note ? `${record.activity}：${record.note}` : record.activity;
        const howIFelt = typeof args.howIFelt === 'string' ? cleanStr(args.howIFelt, 200) : undefined;
        try {
          syncedMemory = Boolean(this.host.memoryStore.updateRecord(record.rememberedId, {
            text: syncedText,
            ...(howIFelt !== undefined ? { howIFelt } : {}),
            reason: '实录同步修订',
          }));
        } catch {
          // 记忆可能已被人工归档或删除，不影响实录修订
        }
      }
      this.host.mind('action', `修订实录：${record.activity}${record.note ? `（${record.note.slice(0, 60)}）` : ''}`);
      return `已修订实录（${date} ${record.hm}，id ${record.id.slice(0, 8)}）：${record.activity}${record.note ? `——${record.note}` : ''}${syncedMemory ? '（关联记忆已同步更新）' : ''}。`;
    }

    if (action === 'skip_free') {
      const actual = readDayActual(this.host.dataDir, p.date);
      actual.skippedFreeToday = true;
      writeDayActual(this.host.dataDir, actual);
      this.host.mind('thought', `今天跳过剩余自由时间轻唤${args.reason ? `：${cleanStr(args.reason, 80)}` : ''}`);
      return '好呀，今天剩下的自由时间不再打扰你；你随时想做什么都可以自己开始。';
    }

    const activity = cleanStr(args.activity, 80);
    if (!activity) throw new Error('请写清楚实际做了什么（activity）');
    const note = cleanStr(args.note, 300);
    let rememberedId: string | undefined;
    if (args.remember === true && this.host.cfg().memoryEnabled) {
      const howIFelt = cleanStr(args.howIFelt, 200);
      const res = this.host.memoryStore.add({
        kind: 'episode',
        text: note ? `${activity}：${note}` : activity,
        scope: this.host.activeScope(),
        importance: 0.55,
        confidence: 0.85,
        source: 'tool',
        tags: ['life-actual'],
        details: howIFelt ? { howIFelt } : {},
      });
      rememberedId = res?.id;
    }

    const { actual, record, duplicate } = appendDayActual(this.host.dataDir, p.date, {
      at: now.getTime(),
      hm: nowHm,
      activity,
      note,
      actionId: cleanStr(args.actionId, 48) || undefined,
      sourceRef: cleanStr(args.sourceRef, 80) || undefined,
      rememberedId,
    });
    if (!duplicate) {
      this.host.mind('action', `实录活动：${activity}${note ? `（${note.slice(0, 60)}）` : ''}`, {
        ...(rememberedId ? { memoryId: rememberedId } : {}),
      });
    }
    return `已记下实录：${nowHm} ${activity}${note ? `——${note}` : ''}（id ${record.id.slice(0, 8)}，今日累计 ${actual.done.length} 条${rememberedId ? '，已同步沉淀进记忆' : ''}）。`;
  }

  async handleToolTodo(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action ?? 'list');
    const now = new Date();
    const p = this.nowParts(now);

    if (action === 'list') {
      const track = cleanStr(args.track, 20);
      const includeDone = args.includeDone === true;
      const items = this.listUnifiedTodos().filter((it) => {
        if (!includeDone && it.status !== 'open') return false;
        if (track && track !== 'all' && it.track !== track) return false;
        return true;
      });
      if (items.length === 0) return '当前没有进行中的待办或约定。';
      return items
        .slice(0, 20)
        .map((it, idx) => {
          const tag = it.track === 'promise' ? '共同约定' : it.track === 'whisper' ? '跨天小事' : '备忘';
          const due = it.dueDate || it.dueText ? ` · 时间:${it.dueDate || it.dueText}` : '';
          return `${idx + 1}. [${tag}] ${it.text}${due} — id ${it.id.slice(0, 8)}`;
        })
        .join('\n');
    }

    if (action === 'add') {
      const text = cleanStr(args.text, 160);
      if (!text) throw new Error('待办内容 text 不能为空');
      const track = (cleanStr(args.track, 20) || 'whisper') as TodoTrack;
      if (track === 'promise') {
        const res = this.host.memoryStore.add({
          kind: 'thread',
          text,
          scope: this.host.activeScope(),
          importance: 0.65,
          confidence: 0.85,
          source: 'tool',
          details: {
            what: text,
            status: 'open',
            ...(cleanStr(args.dueDate || args.dueText, 60) ? { due: cleanStr(args.dueDate || args.dueText, 60) } : {}),
          },
        });
        this.host.mind('memory', `新增共同约定：${text}`, { memoryId: res.id });
        return `已记入共同约定：${text}（id ${res.id.slice(0, 8)}）。`;
      }
      const created = addLocalTodo(this.host.dataDir, {
        track: track === 'personal' ? 'personal' : 'whisper',
        text,
        note: cleanStr(args.note, 300) || undefined,
        dueDate: cleanStr(args.dueDate, 12) || undefined,
        dueText: cleanStr(args.dueText, 60) || undefined,
        priority: (cleanStr(args.priority, 12) as TodoPriority) || 'normal',
        repeat: (cleanStr(args.repeat, 12) as TodoRepeat) || 'none',
        source: 'companion',
      });
      this.host.mind('action', `记下${created.track === 'whisper' ? '跨天小事' : '备忘'}：${text}`);
      return `已记下：${text}（id ${created.id.slice(0, 8)}）。`;
    }

    const id = cleanStr(args.id, 64);
    if (!id) throw new Error('需要提供待办 id');
    const nextStatus: TodoStatus | undefined =
      action === 'done' ? 'done' : action === 'drop' ? 'dropped' : action === 'reopen' ? 'open' : undefined;

    // 先尝试匹配共同约定（memoryStore thread）
    const matchedThread = this.host.memoryStore
      .entries()
      .find((r) => r.kind === 'thread' && (r.id === id || r.id.startsWith(id)));
    if (matchedThread) {
      this.host.memoryStore.updateThread(matchedThread.id, {
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(cleanStr(args.text, 160) ? { what: cleanStr(args.text, 160) } : {}),
        ...(args.dueDate !== undefined || args.dueText !== undefined
          ? { due: cleanStr(args.dueDate || args.dueText, 60) }
          : {}),
      });
      this.host.mind('memory', `更新共同约定（${action}）：${matchedThread.text.slice(0, 60)}`, { memoryId: matchedThread.id });
      return `已更新共同约定：${matchedThread.text.slice(0, 40)}。`;
    }

    const { updated, spawned } = updateLocalTodo(
      this.host.dataDir,
      id,
      {
        ...(nextStatus ? { status: nextStatus } : {}),
        ...(cleanStr(args.text, 160) ? { text: cleanStr(args.text, 160) } : {}),
        ...(args.note !== undefined ? { note: cleanStr(args.note, 300) } : {}),
        ...(args.dueDate !== undefined ? { dueDate: cleanStr(args.dueDate, 12) } : {}),
        ...(args.dueText !== undefined ? { dueText: cleanStr(args.dueText, 60) } : {}),
      },
      p.date,
    );
    if (!updated) throw new Error(`没有找到待办 ${id.slice(0, 8)}`);
    return `已更新待办：${updated.text}${spawned ? `（已自动排好下一次周期：${spawned.dueDate}）` : ''}。`;
  }

  // ==================== 前端面板 RPC 处理 ====================

  handleWebUiCall(method: string, args: unknown[]) {
    return this.handlePanelMethod(method, args);
  }

  async handlePanelMethod(method: string, args: unknown[]): Promise<unknown | undefined> {
    const calendarMeals = () => this.host.cfg().builtinDiningEnabled === true
      ? readDiningState(this.host.dataDir).meals : undefined;
    const calendarOutings = () => this.host.cfg().builtinOutingEnabled === true
      ? readOutingState(this.host.dataDir).trips
      : undefined;
    const list = Array.isArray(args) ? args : [];
    const now = new Date();
    const p = this.nowParts(now);
    const tomorrow = addDays(p.date, 1);

    if (method === 'life_save_plan_context') {
      const input = list[0] as { planContextConfig?: PlanContextConfig } | undefined;
      return { planContextConfig: writePlanContextConfig(this.host.dataDir, input?.planContextConfig ?? input) };
    }
    if (method === 'life_preview_plan_context') {
      const input = (list[0] ?? {}) as PlanOptions & { date?: string; draftConfig?: Partial<PlanContextConfig> };
      const date = input.date && isValidDateKey(input.date) ? input.date : tomorrow;
      const { preview } = this.buildPlanInvitationPreview(date, {
        now, prompt: input.prompt, rewrite: input.rewrite ?? !!readDayPlan(this.host.dataDir, date)?.items.length,
        draftConfig: input.draftConfig, forcedDayTypeId: cleanStr(input.forcedDayTypeId, 32),
      });
      return preview;
    }

    if (method === 'life_overview') {
      const todayPlan = this.ensureTodayPlan(now) ?? readDayPlan(this.host.dataDir, p.date);
      const tomorrowPlan = readDayPlan(this.host.dataDir, tomorrow);
      const todayActual = this.readVisibleActual(p.date);
      const dayTypes = readDayTypes(this.host.dataDir);
      const tomorrowWeights = computeDynamicDayTypeWeights(dayTypes, this.dynamicContext(tomorrow));
      const todayWeights = computeDynamicDayTypeWeights(dayTypes, this.dynamicContext(p.date));
      const capabilities = readCapabilities(this.host.dataDir);
      const cfg = this.host.cfg();
      const nbOn = cfg.builtinNeighborhoodEnabled === true;
      const nbRange = nbOn ? this.host.getNeighborhoodCalendarData?.(p.date, tomorrow) : null;
      const activePlanOf = (d: string) => (nbRange?.plans ?? []).filter(pl =>
        pl.date === d && (pl.status === 'proposed' || pl.status === 'confirmed' || pl.status === 'active'));
      return {
        today: p.date,
        todayWeekday: p.weekday,
        nowTime: `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`,
        tomorrow,
        todayPlan,
        tomorrowPlan,
        todayActual,
        dayTypes,
        planContextConfig: readPlanContextConfig(this.host.dataDir),
        todayWeights,
        tomorrowWeights,
        capabilities,
        builtinFlags: this.builtinFlags(),
        ...(nbOn ? {
          todayNeighborhoodPlans: activePlanOf(p.date),
          tomorrowNeighborhoodPlans: activePlanOf(tomorrow),
        } : {}),
        rhythmConfig: {
          lifeEngineEnabled: cfg.lifeEngineEnabled,
          lifePlanTime: cfg.lifePlanTime,
          lifeReminderPreset: cfg.lifeReminderPreset,
          lifeFreeSlots: cfg.lifeFreeSlots,
          lifeFreeBusyCall: cfg.lifeFreeBusyCall,
          lifeSegmentNotifyMode: cfg.lifeSegmentNotifyMode ?? 'flush',
          lifeSegmentSpeakMode: cfg.lifeSegmentSpeakMode ?? 'natural',
        },
        presets: REMINDER_PRESETS,
      };
    }

    if (method === 'life_save_plan') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const date = isValidDateKey(String(payload.date ?? '')) ? String(payload.date) : p.date;
      const dayTypes = readDayTypes(this.host.dataDir);
      const existing = readDayPlan(this.host.dataDir, date);
      const dtId = cleanStr(payload.dayTypeId ?? (payload.dayType as { id?: string } | undefined)?.id, 32);
      const matched = dayTypes.find((d) => d.id === dtId) ?? dayTypes[0];
      const categories = readCapabilities(this.host.dataDir).categories;
      const saved = writeDayPlan(this.host.dataDir, {
        date,
        dayType: { id: matched.id, name: matched.name, group: matched.group },
        work: typeof payload.work === 'boolean' ? payload.work : matched.isWork === true,
        lockedDayType: payload.lockedDayType === true,
        title: cleanStr(payload.title, 60) || matched.name,
        mood: cleanStr(payload.mood, 40) || '平稳',
        items: normalizePlanItems(payload.items, 36, categories),
        source: 'manual',
        by: 'owner',
        generatedAt: now.getTime(),
        changes: [
          ...(existing?.changes ?? []),
          { at: now.getTime(), by: 'owner', note: '在工作台编辑日程' },
        ].slice(-30),
      });
      if (date === p.date) {
        this.syncStateFromPlan(this.host.state(), now);
        this.syncSegmentKeyQuietly(saved, now);
        this.host.saveState(true);
      }
      return { plan: saved };
    }

    if (method === 'life_adjust_segment') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const date = isValidDateKey(String(payload.date ?? '')) ? String(payload.date) : p.date;
      const plan = readDayPlan(this.host.dataDir, date)
        ?? (date === p.date ? this.ensureTodayPlan(now) : null);
      if (!plan || plan.items.length === 0) throw new Error(`${date} 还没有日程可调整`);
      const start = cleanStr(payload.start, 10);
      const end = cleanStr(payload.end, 10);
      if (!start || !end) throw new Error('调整时段需要起止时间 HH:MM');
      const categories = readCapabilities(this.host.dataDir).categories;
      const activity = cleanStr(payload.activity, 40);
      const nextItems = applyPlanAdjust(plan.items, {
        start,
        end,
        activity,
        location: cleanStr(payload.location, 30),
        detail: cleanStr(payload.detail, 240),
        category: payload.category as LifePlanItem['category'] | undefined,
        outfit: cleanStr(payload.outfit, 48) || undefined,
        scene: cleanStr(payload.scene, 48) || undefined,
        situation: cleanStr(payload.situation, 24) || undefined,
        roomPose: cleanStr(payload.roomPose, 24) || undefined,
      }, categories);
      const note = activity ? `单段调整 ${start}–${end} 为「${activity}」` : `取消 ${start}–${end} 安排`;
      const saved = writeDayPlan(this.host.dataDir, {
        ...plan,
        items: nextItems,
        source: plan.source === 'pending' ? 'manual' : plan.source,
        by: 'owner',
        changes: [...plan.changes, { at: now.getTime(), by: 'owner', note }].slice(-30),
      });
      let notified = false;
      if (date === p.date) {
        this.syncStateFromPlan(this.host.state(), now);
        const sMin = parseClockMinutes(start) ?? 0;
        const rawEMin = parseClockMinutes(end) ?? 1440;
        const eMin = rawEMin === 0 && sMin > 0 ? 1440 : rawEMin;
        const coversNow = sMin <= p.minutes && p.minutes < eMin;
        if (payload.notifyCompanion === true && coversNow) {
          notified = await this.pushSegmentMoment(saved, now, 'owner_adjust', {
            note: cleanStr(payload.notifyNote, 160),
            previous: null,
            trigger: 'flush',
          });
        } else {
          this.syncSegmentKeyQuietly(saved, now);
        }
        this.host.saveState(true);
      }
      return { plan: saved, notified };
    }

    if (method === 'life_split_segment') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const date = isValidDateKey(String(payload.date ?? '')) ? String(payload.date) : p.date;
      const plan = readDayPlan(this.host.dataDir, date)
        ?? (date === p.date ? this.ensureTodayPlan(now) : null);
      if (!plan || plan.items.length === 0) throw new Error(`${date} 还没有日程可细化`);
      const start = cleanStr(payload.start, 10);
      const end = cleanStr(payload.end, 10);
      const rawSegments = Array.isArray(payload.segments) ? payload.segments : [];
      if (!start || !end || rawSegments.length === 0) {
        throw new Error('细化时段需要起止时间与至少 1 个子段');
      }
      const categories = readCapabilities(this.host.dataDir).categories;
      const nextItems = applyPlanSplit(
        plan.items,
        start,
        end,
        rawSegments as Array<Partial<LifePlanItem> & { start: string; end: string; activity: string }>,
        categories,
      );
      const note = `将 ${start}–${end} 细化为 ${rawSegments.length} 个子段`;
      const saved = writeDayPlan(this.host.dataDir, {
        ...plan,
        items: nextItems,
        source: plan.source === 'pending' ? 'manual' : plan.source,
        by: 'owner',
        changes: [...plan.changes, { at: now.getTime(), by: 'owner', note }].slice(-30),
      });
      let notified = false;
      if (date === p.date) {
        this.syncStateFromPlan(this.host.state(), now);
        const sMin = parseClockMinutes(start) ?? 0;
        const rawEMin = parseClockMinutes(end) ?? 1440;
        const eMin = rawEMin === 0 && sMin > 0 ? 1440 : rawEMin;
        const coversNow = sMin <= p.minutes && p.minutes < eMin;
        if (payload.notifyCompanion === true && coversNow) {
          notified = await this.pushSegmentMoment(saved, now, 'owner_adjust', {
            note: cleanStr(payload.notifyNote, 160),
            previous: null,
            trigger: 'flush',
          });
        } else {
          this.syncSegmentKeyQuietly(saved, now);
        }
        this.host.saveState(true);
      }
      return { plan: saved, notified };
    }

    if (method === 'life_request_segment_refine') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const date = isValidDateKey(String(payload.date ?? '')) ? String(payload.date) : p.date;
      const plan = readDayPlan(this.host.dataDir, date)
        ?? (date === p.date ? this.ensureTodayPlan(now) : null);
      if (!plan || plan.items.length === 0) throw new Error(`${date} 还没有日程，请先生成或规划整天日程`);
      const start = cleanStr(payload.start, 10);
      const end = cleanStr(payload.end, 10);
      const idx = plan.items.findIndex((it) => it.start === start && it.end === end);
      const sMin = parseClockMinutes(start);
      const targetIdx = idx >= 0 ? idx : (sMin !== null ? (findPlanItemAt(plan.items, sMin)?.index ?? -1) : -1);
      if (targetIdx < 0) throw new Error('未找到对应的日程时段');
      const cur = plan.items[targetIdx];
      const prevItem = targetIdx > 0 ? plan.items[targetIdx - 1] : null;
      const nextItem = targetIdx + 1 < plan.items.length ? plan.items[targetIdx + 1] : null;
      const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
      const wd = weekdays[new Date(`${date}T12:00:00Z`).getUTCDay()] ?? '';
      const recentActualRecords = [
        ...this.readVisibleActual(addDays(p.date, -1)).done,
        ...this.readVisibleActual(p.date).done,
      ];
      const text = buildSegmentRefineInviteText({
        date,
        weekday: wd,
        start: cur.start,
        end: cur.end,
        currentItem: cur,
        prevItem,
        nextItem,
        dayTypeId: plan.dayType.id,
        userPrompt: cleanStr(payload.prompt, 200),
        capabilities: readCapabilities(this.host.dataDir),
        builtinFlags: this.builtinFlags(),
        recentActionHistory: recentActualRecords,
        nowMs: now.getTime(),
      });
      const delivered = await this.host.pushInternalEvent(
        'companion.life.plan',
        text,
        { date, start: cur.start, end: cur.end, reason: 'segment-refine' },
        'flush',
      );
      this.host.mind('trigger', `邀请细化 ${date} ${cur.start}–${cur.end} 时段`, { date });
      return { ok: delivered, delivered, date, start: cur.start, end: cur.end };
    }

    if (method === 'life_trigger_free_now') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const prompt = cleanStr(payload.prompt, 200);
      const todayPlan = readDayPlan(this.host.dataDir, p.date) ?? this.ensureTodayPlan(now);
      const validPlan = todayPlan && todayPlan.source !== 'pending' && todayPlan.items.length > 0 ? todayPlan : null;
      const actual = this.readVisibleActual(p.date);
      const cur = validPlan ? findPlanItemAt(validPlan.items, p.minutes)?.item : null;
      const kind = classifyPlanItem(cur);
      const state = this.host.state();
      const nowHm = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
      const whispers = this.listUnifiedTodos().filter((t) => t.track === 'whisper' && t.status === 'open');
      const text = buildFreeWakeText({
        slot: nowHm,
        nowHm,
        nowMinutes: p.minutes,
        kind,
        plan: validPlan,
        actual,
        energy: state.energy,
        moodLabel: moodLabel(state.mood),
        capabilities: readCapabilities(this.host.dataDir),
        builtinFlags: this.builtinFlags(),
        whispers,
        recentUserEmotion: this.recentUserEmotion(24, now.getTime()),
        manual: true,
        userPrompt: prompt || undefined,
        nowMs: now.getTime(),
      });
      const delivered = await this.host.pushInternalEvent(
        'companion.life.free',
        text,
        { slot: nowHm, kind, manual: true },
        'flush',
      );
      this.host.mind('trigger', `手动轻唤自由活动（${nowHm}）`, { slot: nowHm });
      return { ok: delivered, delivered, slot: nowHm };
    }

    if (method === 'life_generate_template') {
      const date = isValidDateKey(String(list[0] ?? '')) ? String(list[0]) : p.date;
      const forcedId = cleanStr(list[1], 32);
      const locked = list[2] === true;
      const dayTypes = readDayTypes(this.host.dataDir);
      const { picked } = pickDynamicDayType(dayTypes, this.dynamicContext(date), { forcedId });
      const plan = buildTemplateDayPlan(date, picked, now.getTime());
      plan.lockedDayType = locked;
      plan.by = 'owner';
      const saved = writeDayPlan(this.host.dataDir, plan);
      if (date === p.date) {
        this.syncStateFromPlan(this.host.state(), now);
        this.syncSegmentKeyQuietly(saved, now);
        this.host.saveState(true);
      }
      return { plan: saved };
    }

    if (method === 'life_request_plan') {
      const first = list[0];
      const isObj = Boolean(first && typeof first === 'object' && !Array.isArray(first));
      const payload = (isObj ? first : {}) as Record<string, unknown>;
      const rawDate = isObj ? String(payload.date ?? '') : String(list[0] ?? '');
      const date = isValidDateKey(rawDate) ? rawDate : tomorrow;
      const forcedDayTypeId = cleanStr(isObj ? payload.forcedDayTypeId : list[1], 32);
      const prompt = cleanStr(isObj ? payload.prompt : list[2], 200);
      const existing = readDayPlan(this.host.dataDir, date);
      return this.requestPlanForDate(date, {
        rewrite: typeof payload.rewrite === 'boolean' ? payload.rewrite : Boolean(existing?.items.length),
        forcedDayTypeId: forcedDayTypeId || undefined,
        prompt: prompt || undefined,
        now,
      });
    }

    if (method === 'life_log_actual') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const date = isValidDateKey(String(payload.date ?? '')) ? String(payload.date) : p.date;
      const activity = cleanStr(payload.activity, 80);
      if (!activity) throw new Error('活动内容不能为空');
      const note = cleanStr(payload.note, 300);
      const remember = payload.remember === true;
      let rememberedId: string | undefined;
      if (remember && this.host.cfg().memoryEnabled) {
        const howIFelt = cleanStr(payload.howIFelt, 200);
        const res = this.host.memoryStore.add({
          kind: 'episode',
          text: note ? `${activity}：${note}` : activity,
          scope: this.host.activeScope(),
          importance: 0.55,
          confidence: 0.9,
          source: 'manual',
          tags: ['life-actual'],
          details: howIFelt ? { howIFelt } : {},
        });
        rememberedId = res?.id;
      }
      const nowHm = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
      const res = appendDayActual(this.host.dataDir, date, {
        at: now.getTime(),
        hm: cleanStr(payload.hm, 8) || nowHm,
        activity,
        note,
        rememberedId,
      });
      return res;
    }

    if (method === 'life_save_day_types') {
      const saved = writeDayTypes(this.host.dataDir, list[0]);
      const tomorrowWeights = computeDynamicDayTypeWeights(saved, this.dynamicContext(tomorrow));
      return { dayTypes: saved, tomorrowWeights };
    }

    if (method === 'life_preview_weights') {
      const date = isValidDateKey(String(list[0] ?? '')) ? String(list[0]) : tomorrow;
      const dayTypes = readDayTypes(this.host.dataDir);
      const weights: DynamicWeightEntry[] = computeDynamicDayTypeWeights(dayTypes, this.dynamicContext(date));
      return { date, weights };
    }

    if (method === 'life_save_capabilities') {
      const saved = writeCapabilities(this.host.dataDir, list[0]);
      return { capabilities: saved };
    }

    if (method === 'life_apply_preset') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const presetKey = cleanStr(payload.preset, 16) as ReminderStylePreset;
      const patch: Partial<CompanionConfig> = {};
      if (presetKey && REMINDER_PRESETS[presetKey]) {
        const preset = REMINDER_PRESETS[presetKey];
        patch.lifeReminderPreset = presetKey;
        patch.lifeFreeSlots = preset.freeSlots;
        patch.lifePlanTime = preset.planTime;
        patch.lifeFreeBusyCall = preset.busyCall;
      }
      if (typeof payload.lifeEngineEnabled === 'boolean') patch.lifeEngineEnabled = payload.lifeEngineEnabled;
      if (typeof payload.lifePlanTime === 'string' && parseClockMinutes(payload.lifePlanTime) !== null) {
        patch.lifePlanTime = payload.lifePlanTime;
      }
      if (typeof payload.lifeFreeSlots === 'string') patch.lifeFreeSlots = payload.lifeFreeSlots;
      if (typeof payload.lifeFreeBusyCall === 'boolean') patch.lifeFreeBusyCall = payload.lifeFreeBusyCall;
      if (
        payload.lifeSegmentNotifyMode === 'flush'
        || payload.lifeSegmentNotifyMode === 'debounce'
        || payload.lifeSegmentNotifyMode === 'off'
      ) {
        patch.lifeSegmentNotifyMode = payload.lifeSegmentNotifyMode;
      }
      if (isLifeSegmentSpeakMode(payload.lifeSegmentSpeakMode)) {
        patch.lifeSegmentSpeakMode = payload.lifeSegmentSpeakMode;
      }
      this.host.persistCfg(patch);
      const cfg = this.host.cfg();
      return {
        rhythmConfig: {
          lifeEngineEnabled: cfg.lifeEngineEnabled,
          lifePlanTime: cfg.lifePlanTime,
          lifeReminderPreset: cfg.lifeReminderPreset,
          lifeFreeSlots: cfg.lifeFreeSlots,
          lifeFreeBusyCall: cfg.lifeFreeBusyCall,
          lifeSegmentNotifyMode: cfg.lifeSegmentNotifyMode ?? 'flush',
          lifeSegmentSpeakMode: cfg.lifeSegmentSpeakMode ?? 'natural',
        },
      };
    }

    if (method === 'calendar_month') {
      const month = cleanStr(list[0], 7) || p.date.slice(0, 7);
      const year = Number(month.slice(0, 4)) || Number(p.date.slice(0, 4));
      // 异步补拉未缓存年份的法定放假/调休，不阻塞本次响应
      void ensureStatutoryYear(this.host.dataDir, year).catch(() => {});
      const nbOn = this.host.cfg().builtinNeighborhoodEnabled === true;
      const diningOn = this.host.cfg().builtinDiningEnabled === true;
      const monthFrom = `${month}-01`;
      const monthTo = `${month}-31`;
      return buildCalendarMonth(month, {
        outings: calendarOutings(), meals: calendarMeals(),
        diningEnabled: diningOn,
        neighborhoodEnabled: nbOn,
        neighborhoodCalendar: nbOn ? this.host.getNeighborhoodCalendarData?.(monthFrom, monthTo) ?? null : null,
        dataDir: this.host.dataDir,
        tz: this.host.tz(),
        today: p.date,
        records: this.host.memoryStore.entries(),
        journal: readJournal(this.host.dataDir, Number.MAX_SAFE_INTEGER),
        todos: this.listUnifiedTodos(),
        holidays: this.host.state().holidays ?? {},
        profile: this.host.currentProfile(),
        liveWeather: this.host.state().weather,
        statutoryDays: getStatutoryYearDays(this.host.dataDir, year),
        milestones: readMilestones(this.host.dataDir),
        gallery: readGalleryRecords(this.host.dataDir)
          .filter((r) => (!r.category || r.category === 'photo') && (nbOn || !isNeighborhoodPhoto(r))),
      });
    }

    if (method === 'calendar_day') {
      const date = cleanStr(list[0], 10) || p.date;
      const year = Number(date.slice(0, 4)) || Number(p.date.slice(0, 4));
      const nbOn = this.host.cfg().builtinNeighborhoodEnabled === true;
      const diningOn = this.host.cfg().builtinDiningEnabled === true;
      return buildCalendarDayDetail(date, {
        outings: calendarOutings(), meals: calendarMeals(),
        diningEnabled: diningOn,
        neighborhoodEnabled: nbOn,
        neighborhoodCalendar: nbOn ? this.host.getNeighborhoodCalendarData?.(date, date) ?? null : null,
        dataDir: this.host.dataDir,
        tz: this.host.tz(),
        today: p.date,
        records: this.host.memoryStore.entries(),
        journal: readJournal(this.host.dataDir, Number.MAX_SAFE_INTEGER),
        todos: this.listUnifiedTodos(),
        holidays: this.host.state().holidays ?? {},
        profile: this.host.currentProfile(),
        liveWeather: this.host.state().weather,
        statutoryDays: getStatutoryYearDays(this.host.dataDir, year),
        milestones: readMilestones(this.host.dataDir),
        gallery: readGalleryRecords(this.host.dataDir)
          .filter((r) => (!r.category || r.category === 'photo') && (nbOn || !isNeighborhoodPhoto(r))),
      });
    }

    if (method === 'calendar_refresh_statutory') {
      const year = Number(list[0]) || Number(p.date.slice(0, 4));
      const days = await ensureStatutoryYear(this.host.dataDir, year, { force: true });
      return { year, count: Object.keys(days).length };
    }

    if (method === 'calendar_export_month_book') {
      const month = cleanStr(list[0], 7) || p.date.slice(0, 7);
      const rawFormat = cleanStr(list[1], 16).toLowerCase();
      const format: MonthBookFormat = rawFormat === 'markdown' || rawFormat === 'md' ? 'markdown' : 'html';
      const opts = (list[2] && typeof list[2] === 'object' ? list[2] : {}) as Record<string, unknown>;
      const profile = this.host.currentProfile();
      const nbOn = this.host.cfg().builtinNeighborhoodEnabled === true;
      return buildMonthMemoryBook({
        neighborhoodEnabled: nbOn,
        outings: calendarOutings(), meals: calendarMeals(),
        dataDir: this.host.dataDir,
        month,
        tz: this.host.tz(),
        format,
        petName: typeof opts.petName === 'string' && opts.petName.trim() ? opts.petName.trim() : undefined,
        userName: profile?.name?.trim() || undefined,
        journal: readJournal(this.host.dataDir, Number.MAX_SAFE_INTEGER),
        milestones: readMilestones(this.host.dataDir),
        gallery: readGalleryRecords(this.host.dataDir)
          .filter((r) => nbOn || !isNeighborhoodPhoto(r)),
        includeImages: opts.includeImages === false ? false : true,
        maxImages: typeof opts.maxImages === 'number' ? opts.maxImages : 0,
        deferImages: opts.deferImages === true,
      });
    }

    if (method === 'milestones_list') {
      const items = readMilestones(this.host.dataDir);
      return {
        items,
        upcoming: calcUpcomingMilestones(items, p.date, 30),
        today: p.date,
      };
    }

    if (method === 'milestones_save') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const saved = upsertMilestone(this.host.dataDir, {
        id: cleanStr(payload.id, 64) || undefined,
        date: cleanStr(payload.date, 10) || undefined,
        title: cleanStr(payload.title, 80) || undefined,
        kind: (cleanStr(payload.kind, 16) || undefined) as MilestoneKind | undefined,
        repeatYearly: typeof payload.repeatYearly === 'boolean' ? payload.repeatYearly : undefined,
        theme: (cleanStr(payload.theme, 16) || undefined) as MilestoneTheme | undefined,
        userNote: typeof payload.userNote === 'string' ? payload.userNote : undefined,
        companionNote: typeof payload.companionNote === 'string' ? payload.companionNote : undefined,
        companionMood: typeof payload.companionMood === 'string' ? payload.companionMood : undefined,
        coverGalleryId: typeof payload.coverGalleryId === 'string' ? payload.coverGalleryId : undefined,
      });
      if (payload.remember === true && !saved.memoryId) {
        const added = this.host.memoryStore.add({
          kind: 'episode',
          text: `纪念日「${saved.title}」（${saved.date}）：${saved.userNote || saved.companionNote || saved.title}`,
          scope: this.host.activeScope(),
          importance: 0.85,
          confidence: 0.95,
          source: 'manual',
          tags: ['milestone', saved.kind],
        });
        if (added?.id) {
          upsertMilestone(this.host.dataDir, { id: saved.id, memoryId: added.id });
        }
      }
      const items = readMilestones(this.host.dataDir);
      return {
        item: items.find((c) => c.id === saved.id) ?? saved,
        items,
        upcoming: calcUpcomingMilestones(items, p.date, 30),
      };
    }

    if (method === 'milestones_delete') {
      const id = cleanStr(list[0], 64);
      if (!id) throw new Error('缺少纪念卡片 ID');
      deleteMilestone(this.host.dataDir, id);
      const items = readMilestones(this.host.dataDir);
      return {
        items,
        upcoming: calcUpcomingMilestones(items, p.date, 30),
      };
    }

    if (method === 'milestones_append_note') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const id = cleanStr(payload.id, 64);
      const text = cleanStr(payload.text, MILESTONE_NOTE_MAX_LEN);
      if (!id) throw new Error('缺少纪念卡片 ID');
      if (!text) throw new Error('寄语内容不能为空');
      const saved = appendMilestoneEntry(this.host.dataDir, {
        id,
        author: 'user',
        text,
      });
      const items = readMilestones(this.host.dataDir);
      return {
        item: items.find((c) => c.id === saved.id) ?? saved,
        items,
        upcoming: calcUpcomingMilestones(items, p.date, 30),
      };
    }

    if (method === 'milestones_entry_update') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const cardId = cleanStr(payload.cardId, 64);
      const entryId = cleanStr(payload.entryId, 64);
      const text = cleanStr(payload.text, MILESTONE_NOTE_MAX_LEN);
      if (!cardId || !entryId) throw new Error('缺少卡片或寄语条目 ID');
      const saved = updateMilestoneEntry(this.host.dataDir, cardId, entryId, text);
      const items = readMilestones(this.host.dataDir);
      return {
        item: items.find((c) => c.id === saved.id) ?? saved,
        items,
        upcoming: calcUpcomingMilestones(items, p.date, 30),
      };
    }

    if (method === 'milestones_entry_delete') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const cardId = cleanStr(payload.cardId, 64);
      const entryId = cleanStr(payload.entryId, 64);
      if (!cardId || !entryId) throw new Error('缺少卡片或寄语条目 ID');
      const saved = removeMilestoneEntry(this.host.dataDir, cardId, entryId);
      const items = readMilestones(this.host.dataDir);
      return {
        item: items.find((c) => c.id === saved.id) ?? saved,
        items,
        upcoming: calcUpcomingMilestones(items, p.date, 30),
      };
    }

    if (method === 'milestones_invite') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      return this.requestMilestoneInvite({
        date: cleanStr(payload.date, 10) || p.date,
        cardId: cleanStr(payload.cardId, 64) || undefined,
        title: cleanStr(payload.title, 80) || undefined,
        extraPrompt: cleanStr(payload.extraPrompt, 200) || undefined,
        now,
      });
    }

    if (method === 'life_request_journal') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      return this.requestJournal({
        date: cleanStr(payload.date, 10) || p.date,
        mode: 'manual',
        prompt: cleanStr(payload.prompt, 200),
        now,
      });
    }

    if (method === 'life_journal_config') {
      if (list[0] && typeof list[0] === 'object') {
        const payload = list[0] as Record<string, unknown>;
        const patch: Partial<CompanionConfig> = {};
        if (typeof payload.reminderEnabled === 'boolean') {
          patch.lifeJournalReminderEnabled = payload.reminderEnabled;
        }
        if (typeof payload.reminderTime === 'string' && parseClockMinutes(payload.reminderTime) !== null) {
          patch.lifeJournalReminderTime = payload.reminderTime;
        }
        if (typeof payload.reminderPrompt === 'string') {
          patch.lifeJournalReminderPrompt = payload.reminderPrompt.trim().slice(0, 200);
        }
        if (typeof payload.maxChars === 'number' && Number.isFinite(payload.maxChars)) {
          patch.lifeJournalMaxChars = Math.max(80, Math.min(2000, Math.round(payload.maxChars)));
        }
        if (typeof payload.contextChars === 'number' && Number.isFinite(payload.contextChars)) {
          patch.lifeJournalContextChars = Math.max(40, Math.min(800, Math.round(payload.contextChars)));
        }
        this.host.persistCfg(patch);
      }
      return this.getJournalConfig();
    }

    if (method === 'todos_list') {
      return { items: this.listUnifiedTodos(), today: p.date };
    }

    if (method === 'todos_add') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const track = (cleanStr(payload.track, 16) || 'personal') as TodoTrack;
      const text = cleanStr(payload.text, 160);
      if (!text) throw new Error('待办内容不能为空');
      if (track === 'promise') {
        const due = cleanStr(payload.dueDate || payload.dueText, 60);
        this.host.memoryStore.add({
          kind: 'thread',
          text,
          scope: this.host.activeScope(),
          importance: payload.priority === 'high' ? 0.8 : 0.65,
          confidence: 0.9,
          source: 'manual',
          details: {
            what: text,
            status: 'open',
            ...(due ? { due } : {}),
            ...(payload.priority === 'high' ? { pinned: true } : {}),
          },
        });
      } else {
        addLocalTodo(this.host.dataDir, {
          track: track === 'whisper' ? 'whisper' : 'personal',
          text,
          note: cleanStr(payload.note, 300) || undefined,
          dueDate: cleanStr(payload.dueDate, 12) || undefined,
          dueText: cleanStr(payload.dueText, 60) || undefined,
          priority: (cleanStr(payload.priority, 12) as TodoPriority) || 'normal',
          repeat: (cleanStr(payload.repeat, 12) as TodoRepeat) || 'none',
          shareWithCompanion: payload.shareWithCompanion !== false,
          source: 'owner',
        });
      }
      return { items: this.listUnifiedTodos(), today: p.date };
    }

    if (method === 'todos_toggle') {
      const { id, done } = (list[0] ?? {}) as { id?: string; done?: boolean };
      const items = this.listUnifiedTodos();
      const item = items.find(t => t.id === id);
      if (!item || item.status === 'dropped') throw new Error('未找到可更新的待办');
      const status = (done ?? (item.status === 'open')) ? 'done' : 'open';
      if (item.status === status) return { items, today: p.date };
      return this.handlePanelMethod('todos_update', [{ id, track: item.track, status }]);
    }

    if (method === 'todos_update') {
      const payload = (list[0] && typeof list[0] === 'object' ? list[0] : {}) as Record<string, unknown>;
      const id = cleanStr(payload.id, 64);
      if (!id) throw new Error('缺少待办 ID');
      const track = cleanStr(payload.track, 16);
      if (track === 'promise') {
        const patch: { status?: 'open' | 'done' | 'dropped'; what?: string; due?: string } = {};
        if (payload.status === 'open' || payload.status === 'done' || payload.status === 'dropped') {
          patch.status = payload.status;
        }
        if (typeof payload.text === 'string' && payload.text.trim()) patch.what = cleanStr(payload.text, 160);
        if (payload.dueDate !== undefined || payload.dueText !== undefined) {
          patch.due = cleanStr(payload.dueDate || payload.dueText, 60);
        }
        this.host.memoryStore.updateThread(id, patch);
      } else {
        updateLocalTodo(
          this.host.dataDir,
          id,
          {
            ...(payload.status === 'open' || payload.status === 'done' || payload.status === 'dropped'
              ? { status: payload.status }
              : {}),
            ...(typeof payload.text === 'string' ? { text: payload.text } : {}),
            ...(payload.note !== undefined ? { note: cleanStr(payload.note, 300) } : {}),
            ...(payload.dueDate !== undefined ? { dueDate: cleanStr(payload.dueDate, 12) } : {}),
            ...(payload.dueText !== undefined ? { dueText: cleanStr(payload.dueText, 60) } : {}),
            ...(payload.priority ? { priority: payload.priority as TodoPriority } : {}),
            ...(payload.repeat ? { repeat: payload.repeat as TodoRepeat } : {}),
            ...(typeof payload.shareWithCompanion === 'boolean'
              ? { shareWithCompanion: payload.shareWithCompanion }
              : {}),
          },
          p.date,
        );
      }
      return { items: this.listUnifiedTodos(), today: p.date };
    }

    if (method === 'todos_delete') {
      const id = cleanStr(list[0], 64);
      const track = cleanStr(list[1], 16);
      if (!id) throw new Error('缺少待办 ID');
      if (track === 'promise') {
        // 共同约定归属记忆库，删除动作安全降级为搁置 dropped，不破坏记忆原文
        this.host.memoryStore.updateThread(id, { status: 'dropped' });
      } else {
        deleteLocalTodo(this.host.dataDir, id);
      }
      return { items: this.listUnifiedTodos(), today: p.date };
    }

    return undefined;
  }
}
