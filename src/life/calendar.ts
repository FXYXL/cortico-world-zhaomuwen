import { isNeighborhoodPhoto } from '../studio/imggen-store.ts';
/**
 * 全景时光日历聚合器：
 * 按月或按日汇聚日程计划、实际实录、记忆情绪与条数、生活手记、三轨待办、
 * 纯本地农历/24节气/完整节日、法定「休/班」、天气归档/明日预报与纪念卡片。
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { MemoryRecord } from '../memory-store.ts';
import type { DiningMealRecord } from '../dining/types.ts';
import type { OutingTrip } from '../outing/types.ts';
import type { JournalEntry, Profile } from '../store.ts';
import type { StudioGalleryRecord } from '../studio/imggen-types.ts';
import { localDate } from '../time.ts';
import type { WeatherSnapshot } from '../weather.ts';
import { summarizeFocusByDate, summarizeFocusRange, type FocusRecord } from './focus.ts';
import { getChineseCalendarDay } from './chinese-calendar.ts';
import { listUpcomingMilestones, matchMilestonesForDate, readMilestones } from './milestones.ts';
import { isValidDateKey } from './schedule.ts';
import { getStatutoryYearDays, type StatutoryDayInfo } from './statutory-holidays.ts';
import { emptyDayActual, filterVisibleActual, lifeRootDir, readDayActual, readDayPlan } from './store.ts';
import { readWeatherHistory, resolveWeatherForDate } from './weather-archive.ts';
import type {
  CalendarDaySummary,
  CalendarNeighborhoodDayData,
  CalendarNeighborhoodMealItem,
  CalendarNeighborhoodPlanItem,
  CalendarNeighborhoodTripItem,
  CalendarOutingItem,
  CalendarMonthPayload,
  DayActual,
  DayPlan,
  DayWeatherRecord,
  MilestoneCard,
  UnifiedTodoItem,
} from './types.ts';

export function isValidMonthKey(month: string): boolean {
  return typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function matchAutoAnniversary(date: string, profile: Profile | undefined, firstMemoryDate: string): string {
  const mmdd = date.slice(5, 10);
  if (profile?.birthday) {
    const b = profile.birthday.trim();
    const bMmdd = b.length >= 10 ? b.slice(5, 10) : b.length === 5 ? b : '';
    if (bMmdd && bMmdd === mmdd) {
      return `${profile.name || '你'}的生日`;
    }
  }
  if (firstMemoryDate && firstMemoryDate.slice(5, 10) === mmdd && date >= firstMemoryDate) {
    const y0 = Number(firstMemoryDate.slice(0, 4));
    const y1 = Number(date.slice(0, 4));
    if (y1 === y0) return '初次相识';
    if (y1 > y0) return `相伴 ${y1 - y0} 周年`;
  }
  return '';
}

function pickDominantEmotion(records: MemoryRecord[]): string | null {
  const counts = new Map<string, number>();
  for (const r of records) {
    const label = r.details?.userEmotion?.label;
    if (label) counts.set(label, (counts.get(label) || 0) + 1);
  }
  let best: string | null = null;
  let max = 0;
  for (const [label, count] of counts.entries()) {
    if (count > max) {
      max = count;
      best = label;
    }
  }
  return best;
}

export interface CalendarGalleryItem {
  id: string;
  filename: string;
  createdAt: number;
  date: string;
  width?: number;
  height?: number;
  profileName: string;
  backend: StudioGalleryRecord['backend'];
  prompt: string;
  outfits: string[];
  scene: string;
}

export interface CalendarSourceInput {
  dataDir: string;
  tz: string;
  today: string;
  records: readonly MemoryRecord[];
  journal: JournalEntry[];
  todos: UnifiedTodoItem[];
  holidays: Record<string, string>;
  profile?: Profile;
  liveWeather?: WeatherSnapshot | null;
  statutoryDays?: Record<string, StatutoryDayInfo>;
  milestones?: MilestoneCard[];
  gallery?: StudioGalleryRecord[];
  meals?: DiningMealRecord[];
  outings?: OutingTrip[];
  diningEnabled?: boolean;
  neighborhoodEnabled?: boolean;
  neighborhoodCalendar?: {
    plans: CalendarNeighborhoodPlanItem[];
    meals: Array<CalendarNeighborhoodMealItem & { date: string }>;
    trips: Array<CalendarNeighborhoodTripItem & { date: string }>;
  } | null;
}

function galleryDayKey(item: StudioGalleryRecord, tz: string): string {
  if (Number.isFinite(item.createdAt) && item.createdAt > 0) {
    return localDate(new Date(item.createdAt).toISOString(), tz);
  }
  return item.date || '';
}

/** 生成指定月份的全景日历汇总。 */
export function buildCalendarMonth(month: string, src: CalendarSourceInput): CalendarMonthPayload {
  const targetMonth = isValidMonthKey(month) ? month : src.today.slice(0, 7);
  const year = Number(targetMonth.slice(0, 4));
  const count = daysInMonth(targetMonth);

  const statutoryDays = src.statutoryDays ?? getStatutoryYearDays(src.dataDir, year);
  const weatherHistory = readWeatherHistory(src.dataDir);
  const milestones = src.milestones ?? readMilestones(src.dataDir);

  const recordsByDay = new Map<string, MemoryRecord[]>();
  let earliestDate = '';
  for (const r of src.records) {
    if (r.archived || r.reviewStatus !== 'approved') continue;
    const d = localDate(r.ts, src.tz);
    if (!earliestDate || (d && d < earliestDate)) earliestDate = d;
    if (d.startsWith(targetMonth)) {
      const arr = recordsByDay.get(d) ?? [];
      arr.push(r);
      recordsByDay.set(d, arr);
    }
  }

  const journalByDay = new Map<string, number>();
  for (const j of src.journal) {
    const d = localDate(j.ts, src.tz);
    if (d.startsWith(targetMonth)) {
      journalByDay.set(d, (journalByDay.get(d) || 0) + 1);
    }
  }

  const todoDueByDay = new Map<string, number>();
  for (const t of src.todos) {
    if (t.status !== 'open') continue;
    const d = t.dueDate || (t.dueText?.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? '');
    if (d && d.startsWith(targetMonth)) {
      todoDueByDay.set(d, (todoDueByDay.get(d) || 0) + 1);
    }
  }

  const galleryByDay = new Map<string, number>();
  for (const g of src.gallery ?? []) {
    if (src.neighborhoodEnabled !== true && isNeighborhoodPhoto(g)) continue;
    const d = galleryDayKey(g, src.tz);
    if (d && d.startsWith(targetMonth)) {
      galleryByDay.set(d, (galleryByDay.get(d) || 0) + 1);
    }
  }

  const mealsByDay = new Map<string, DiningMealRecord[]>();
  for (const meal of src.meals ?? []) {
    if (!meal.date.startsWith(targetMonth)) continue;
    const meals = mealsByDay.get(meal.date) ?? [];
    meals.push(meal);
    mealsByDay.set(meal.date, meals);
  }
  const outingsByDay = new Map<string, OutingTrip[]>();
  for (const trip of src.outings ?? []) {
    if (!trip.date.startsWith(targetMonth)) continue;
    const trips = outingsByDay.get(trip.date) ?? [];
    trips.push(trip);
    outingsByDay.set(trip.date, trips);
  }
  const nbPlansByDay = new Map<string, CalendarNeighborhoodPlanItem[]>();
  const nbMealsByDay = new Map<string, CalendarNeighborhoodMealItem[]>();
  const nbTripsByDay = new Map<string, CalendarNeighborhoodTripItem[]>();
  if (src.neighborhoodEnabled === true && src.neighborhoodCalendar) {
    for (const pl of src.neighborhoodCalendar.plans) {
      if (!pl.date.startsWith(targetMonth) || pl.status === 'cancelled' || pl.status === 'missed') continue;
      const list = nbPlansByDay.get(pl.date) ?? [];
      list.push(pl);
      nbPlansByDay.set(pl.date, list);
    }
    for (const meal of src.neighborhoodCalendar.meals) {
      if (!meal.date.startsWith(targetMonth)) continue;
      const list = nbMealsByDay.get(meal.date) ?? [];
      list.push(meal);
      nbMealsByDay.set(meal.date, list);
    }
    for (const trip of src.neighborhoodCalendar.trips) {
      if (!trip.date.startsWith(targetMonth)) continue;
      const list = nbTripsByDay.get(trip.date) ?? [];
      list.push(trip);
      nbTripsByDay.set(trip.date, list);
    }
  }

  // 先单次列目录收集当月实际存在的文件，避免对无记录日期反复触发无效同步读盘。
  const listMonthDateFiles = (subDir: string) => {
    const out = new Set<string>();
    try {
      const prefix = `${targetMonth}-`;
      for (const name of readdirSync(join(lifeRootDir(src.dataDir), subDir))) {
        if (name.startsWith(prefix) && name.endsWith('.json')) out.add(name.slice(0, -5));
      }
    } catch {
      // 目录尚未创建时按空集合处理。
    }
    return out;
  };
  const planFiles = listMonthDateFiles('plans');
  const actualFiles = listMonthDateFiles('actual');

  const focusByDay = new Map<string, number>();
  for (const r of summarizeFocusRange(src.dataDir, targetMonth + '-01', targetMonth + '-31').sessions) {
    focusByDay.set(r.date, (focusByDay.get(r.date) ?? 0) + r.actualMinutes);
  }
  const days: CalendarDaySummary[] = [];
  for (let i = 1; i <= count; i += 1) {
    const date = `${targetMonth}-${String(i).padStart(2, '0')}`;
    const plan = planFiles.has(date) ? readDayPlan(src.dataDir, date) : null;
    const actual = actualFiles.has(date)
      ? filterVisibleActual(readDayActual(src.dataDir, date), {
        diningEnabled: src.diningEnabled,
        neighborhoodEnabled: src.neighborhoodEnabled,
      })
      : emptyDayActual(date);
    const dayRecords = recordsByDay.get(date) ?? [];
    const meals = mealsByDay.get(date);
    const trips = outingsByDay.get(date);
    const cn = getChineseCalendarDay(date);
    const stat = statutoryDays[date];
    const dayWeather = resolveWeatherForDate(
      weatherHistory,
      date,
      src.today,
      src.liveWeather ?? null,
      src.tz,
    );
    const matchedMilestones = matchMilestonesForDate(milestones, date);
    const holidayName = cn?.festival || src.holidays[date] || '';
    const autoSpecial = matchAutoAnniversary(date, src.profile, earliestDate);
    const milestoneLabel = matchedMilestones[0]?.occurrenceLabel ?? '';

    days.push({
      date,
      dayTypeName: plan?.dayType.name ?? '',
      dayTypeId: plan?.dayType.id ?? '',
      planSource: plan?.source ?? 'none',
      planCount: plan?.items.length ?? 0,
      actualCount: actual.done.length,
      ...(focusByDay.has(date) && { focusMinutes: focusByDay.get(date) }),
      memoryCount: dayRecords.length,
      journalCount: journalByDay.get(date) || 0,
      dominantEmotion: pickDominantEmotion(dayRecords),
      todoDueCount: todoDueByDay.get(date) || 0,
      holidayName,
      specialLabel: autoSpecial,
      lunarShort: cn?.lunarShort ?? '',
      lunarFull: cn?.lunarFull ?? '',
      solarTerm: cn?.solarTerm ?? '',
      ...(stat ? { statutoryType: stat.isOffDay ? 'off' : 'work', statutoryName: stat.name } : {}),
      weather: dayWeather
        ? {
            city: dayWeather.city,
            code: dayWeather.dominantCode,
            text: dayWeather.dominantText,
            minTemp: dayWeather.minTemp,
            maxTemp: dayWeather.maxTemp,
            latestTemp: dayWeather.latestTemp,
            isForecast: dayWeather.isForecast,
          }
        : null,
      milestoneCount: matchedMilestones.length,
      milestoneLabel,
      galleryCount: galleryByDay.get(date) || 0,
      ...(meals ? {
        diningCount: meals.length,
        diningSummary: [...new Set(meals.flatMap(m => m.dishes.map(d => d.name)))].slice(0, 3),
      } : {}),
      ...(trips ? {
        outingCount: trips.length,
        outingPlaces: [...new Set(trips.map((t) => t.placeName))],
        outingCompanions: [...new Set(trips.map((t) => t.companion).filter(Boolean))],
      } : {}),
      ...(src.neighborhoodEnabled === true && (() => {
        const dayPlans = nbPlansByDay.get(date) ?? [];
        const dayMeals = nbMealsByDay.get(date) ?? [];
        const dayTrips = nbTripsByDay.get(date) ?? [];
        const pendingRsvp = dayPlans.filter(pl => !pl.isMine && pl.myStatus === 'invited' && (pl.status === 'proposed' || pl.status === 'confirmed')).length;
        return {
          ...(dayPlans.length ? { neighborhoodPlanCount: dayPlans.length } : {}),
          ...(pendingRsvp ? { neighborhoodPendingRsvpCount: pendingRsvp } : {}),
          ...(dayMeals.length ? { neighborhoodMealCount: dayMeals.length } : {}),
          ...(dayTrips.length ? { neighborhoodTripCount: dayTrips.length } : {}),
        };
      })()),
    });
  }

  return {
    month: targetMonth,
    today: src.today,
    days,
    upcomingMilestones: listUpcomingMilestones(milestones, src.today, 30),
  };
}

export interface CalendarDayDetailPayload {
  focus?: { totalMinutes: number; sessions: FocusRecord[] };
  date: string;
  plan: DayPlan | null;
  actual: DayActual;
  memories: Array<{
    id: string;
    kind: string;
    ts: string;
    date: string;
    text: string;
    importance: number;
    tags: string[];
    details: Record<string, unknown>;
  }>;
  journal: JournalEntry[];
  todos: UnifiedTodoItem[];
  holidayName: string;
  specialLabel: string;
  lunarFull: string;
  solarTerm: string;
  statutoryType?: 'off' | 'work';
  statutoryName?: string;
  weather: DayWeatherRecord | null;
  milestones: Array<MilestoneCard & { years?: number; occurrenceLabel: string }>;
  gallery: CalendarGalleryItem[];
  meals?: DiningMealRecord[];
  outings?: CalendarOutingItem[];
  neighborhood?: CalendarNeighborhoodDayData;
}

/** 聚合单日全景详情（计划 + 实录 + 记忆 + 手记 + 待办 + 农历节气休班 + 天气 + 纪念卡片）。 */
export function buildCalendarDayDetail(date: string, src: CalendarSourceInput): CalendarDayDetailPayload {
  const safeDate = isValidDateKey(date) ? date : src.today;
  const year = Number(safeDate.slice(0, 4));
  const plan = readDayPlan(src.dataDir, safeDate);
  const actual = filterVisibleActual(readDayActual(src.dataDir, safeDate), {
    diningEnabled: src.diningEnabled,
    neighborhoodEnabled: src.neighborhoodEnabled,
  });
  const { totalMinutes, sessions } = summarizeFocusByDate(src.dataDir, safeDate);
  const cn = getChineseCalendarDay(safeDate);
  const statutoryDays = src.statutoryDays ?? getStatutoryYearDays(src.dataDir, year);
  const stat = statutoryDays[safeDate];
  const weatherHistory = readWeatherHistory(src.dataDir);
  const weather = resolveWeatherForDate(
    weatherHistory,
    safeDate,
    src.today,
    src.liveWeather ?? null,
    src.tz,
  );
  const milestones = matchMilestonesForDate(src.milestones ?? readMilestones(src.dataDir), safeDate);
  const outings = src.outings?.filter((trip) => trip.date === safeDate);

  let earliestDate = '';
  const memories = src.records
    .filter((r) => {
      if (r.archived || r.reviewStatus !== 'approved') return false;
      const d = localDate(r.ts, src.tz);
      if (!earliestDate || (d && d < earliestDate)) earliestDate = d;
      return d === safeDate;
    })
    .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
    .map((r) => ({
      id: r.id,
      kind: r.kind,
      ts: r.ts,
      date: safeDate,
      text: r.text,
      importance: r.importance,
      tags: r.tags,
      details: (r.details ?? {}) as Record<string, unknown>,
    }));

  const journal = src.journal
    .filter((j) => localDate(j.ts, src.tz) === safeDate)
    .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));

  const todos = src.todos.filter((t) => {
    const due = t.dueDate || (t.dueText?.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? '');
    return due === safeDate;
  });

  const gallery: CalendarGalleryItem[] = (src.gallery ?? [])
    .filter((g) => (src.neighborhoodEnabled === true || !isNeighborhoodPhoto(g)) && galleryDayKey(g, src.tz) === safeDate)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((g) => ({
      id: g.id,
      filename: g.filename,
      createdAt: g.createdAt,
      date: safeDate,
      width: g.width,
      height: g.height,
      profileName: g.profileName,
      backend: g.backend,
      prompt: g.prompt,
      outfits: g.outfits,
      scene: g.scene,
    }));

  const nbDay: CalendarNeighborhoodDayData | undefined = src.neighborhoodEnabled === true && src.neighborhoodCalendar
    ? (() => {
      const plans = src.neighborhoodCalendar.plans.filter(pl => pl.date === safeDate && pl.status !== 'cancelled');
      const meals = src.neighborhoodCalendar.meals
        .filter(m => m.date === safeDate)
        .map(({ date: _d, ...rest }) => rest);
      const trips = src.neighborhoodCalendar.trips
        .filter(t => t.date === safeDate)
        .map(({ date: _d, ...rest }) => rest);
      return plans.length || meals.length || trips.length ? { plans, meals, trips } : undefined;
    })()
    : undefined;

  return {
    date: safeDate,
    plan,
    actual,
    ...(sessions.length && { focus: { totalMinutes, sessions } }),
    memories,
    journal,
    todos,
    holidayName: cn?.festival || src.holidays[safeDate] || '',
    specialLabel: matchAutoAnniversary(safeDate, src.profile, earliestDate),
    lunarFull: cn?.lunarFull ?? '',
    solarTerm: cn?.solarTerm ?? '',
    ...(stat ? { statutoryType: stat.isOffDay ? 'off' : 'work', statutoryName: stat.name } : {}),
    weather,
    milestones,
    gallery,
    ...(src.meals ? { meals: src.meals.filter(m => m.date === safeDate) } : {}),
    ...(outings?.length ? { outings } : {}),
    ...(nbDay ? { neighborhood: nbDay } : {}),
  };
}
