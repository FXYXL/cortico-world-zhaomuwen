/**
 * 生活引擎磁盘存储层（位于 <dataDir>/life/ 下，与 memory/ 完全解耦）。
 * 计划与实录严格分盘；所有写入采用原子落盘。
 */
import { BUILTIN_SLOT_SPECS } from './planner.ts';
import { normalizePlanContextConfig } from './plan-context.ts';
export { DEFAULT_PLAN_CONTEXT_CONFIG, normalizePlanContextConfig } from './plan-context.ts';
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { ensureDir, writeJsonAtomic } from '../store.ts';
import { DEFAULT_DAY_TYPES, normalizeDayTypes, type RecentDayRecord } from './day-types.ts';
import { addDays, isValidDateKey, normalizePlanItems } from './schedule.ts';
import type {
  ActionCategory,
  ActualActivityRecord,
  CapabilityProviderMode,
  CapabilitySlotConfig,
  CapabilitySlotId,
  CapabilitySlotPriority,
  CapabilityTriggerStage,
  CategoryBehavior,
  CategoryColorToken,
  CustomActivityAction,
  DayActual,
  DayPlan,
  DayTypeDef,
  LifeCapabilitiesConfig,
  LocalTodoItem,
  PlanCategoryDef,
  TimeWindowTag,
  TodoPriority,
  TodoRepeat,
  TodoStatus,
  ToolStepSpec,
} from './types.ts';

const BUILTIN_SLOTS: readonly string[] = ['wardrobe', 'places', 'dining', 'outing', 'imggen', 'room', 'neighborhood'];
const VALID_PROVIDERS: CapabilityProviderMode[] = ['off', 'external', 'builtin'];
const VALID_TRIGGER_STAGES: CapabilityTriggerStage[] = ['plan', 'moment', 'free', 'env'];
const VALID_SLOT_PRIORITIES: CapabilitySlotPriority[] = ['primary', 'secondary'];
const VALID_CAT_BEHAVIORS: CategoryBehavior[] = ['free', 'busy', 'asleep'];
const VALID_CAT_COLORS: CategoryColorToken[] = ['accent', 'amber', 'sage', 'plum', 'rose', 'slate', 'teal'];
const VALID_ACTION_CATS: ActionCategory[] = ['entertainment', 'meal', 'outing', 'creative', 'social', 'other'];
const VALID_WINDOWS: TimeWindowTag[] = ['morning', 'noon', 'afternoon', 'evening', 'night'];
const VALID_PRIORITIES: TodoPriority[] = ['low', 'normal', 'high'];
const VALID_REPEATS: TodoRepeat[] = ['none', 'daily', 'weekly', 'monthly'];
const VALID_STATUSES: TodoStatus[] = ['open', 'done', 'dropped'];

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function readJsonStrict<T>(file: string): T | null {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

export function lifeRootDir(dataDir: string): string {
  return join(dataDir, 'life');
}

export function planFilePath(dataDir: string, date: string): string {
  return join(lifeRootDir(dataDir), 'plans', `${date}.json`);
}

export function actualFilePath(dataDir: string, date: string): string {
  return join(lifeRootDir(dataDir), 'actual', `${date}.json`);
}

export function todosFilePath(dataDir: string): string {
  return join(lifeRootDir(dataDir), 'todos.json');
}

export function dayTypesFilePath(dataDir: string): string {
  return join(lifeRootDir(dataDir), 'day-types.json');
}

export function planContextFilePath(dataDir: string): string {
  return join(lifeRootDir(dataDir), 'plan-context.json');
}

export function readPlanContextConfig(dataDir: string) {
  return normalizePlanContextConfig(readJsonStrict(planContextFilePath(dataDir)));
}

export function writePlanContextConfig(dataDir: string, next: unknown) {
  const config = normalizePlanContextConfig(next, readPlanContextConfig(dataDir));
  writeJsonAtomic(planContextFilePath(dataDir), config);
  return config;
}

export function capabilitiesFilePath(dataDir: string): string {
  return join(lifeRootDir(dataDir), 'capabilities.json');
}

/** 读某日计划；不存在或格式损坏返回 null。 */
export function readDayPlan(dataDir: string, date: string): DayPlan | null {
  if (!isValidDateKey(date)) return null;
  const raw = readJsonStrict<Partial<DayPlan>>(planFilePath(dataDir, date));
  if (!raw || typeof raw !== 'object') return null;
  const source = raw.source === 'model' || raw.source === 'template' || raw.source === 'manual' || raw.source === 'pending'
    ? raw.source
    : 'manual';
  const dtObj = raw.dayType && typeof raw.dayType === 'object' ? raw.dayType : { id: 'companion', name: '日常陪伴日' };
  const changes = Array.isArray(raw.changes)
    ? raw.changes
        .slice(-30)
        .filter((c) => c && typeof c === 'object')
        .map((c) => ({
          at: Number(c.at) || Date.now(),
          by: cleanStr(c.by, 24) || 'owner',
          note: cleanStr(c.note, 140),
        }))
    : [];
  return {
    date,
    dayType: {
      id: cleanStr(dtObj.id, 32) || 'companion',
      name: cleanStr(dtObj.name, 20) || '日常陪伴日',
      ...(dtObj.group ? { group: dtObj.group } : {}),
    },
    work: raw.work === true,
    ...(raw.lockedDayType === true ? { lockedDayType: true } : {}),
    title: cleanStr(raw.title, 60),
    mood: cleanStr(raw.mood, 40),
    items: source === 'pending' ? [] : normalizePlanItems(raw.items),
    source,
    by: cleanStr(raw.by, 24) || source,
    generatedAt: Number(raw.generatedAt) || Date.now(),
    changes,
  };
}

/** 原子保存某日计划。 */
export function writeDayPlan(dataDir: string, plan: DayPlan): DayPlan {
  if (!isValidDateKey(plan.date)) {
    throw new Error('保存日程需要合法的 YYYY-MM-DD 日期');
  }
  const normalized: DayPlan = {
    ...plan,
    title: cleanStr(plan.title, 60),
    mood: cleanStr(plan.mood, 40),
    items: plan.source === 'pending' ? [] : normalizePlanItems(plan.items),
    changes: (plan.changes ?? []).slice(-30),
  };
  writeJsonAtomic(planFilePath(dataDir, plan.date), normalized);
  return normalized;
}

/** 删除某日计划文件（用于投递失败时撤回空 pending 占位）。 */
export function deleteDayPlan(dataDir: string, date: string): void {
  if (!isValidDateKey(date)) return;
  try {
    const file = planFilePath(dataDir, date);
    if (existsSync(file)) unlinkSync(file);
  } catch {
    // 忽略删除异常
  }
}

/** 读取目标日期前 N 天的历史日型记录，供动态日型权重算法使用。 */
export function listRecentDayTypes(dataDir: string, beforeDate: string, lookbackDays = 10): RecentDayRecord[] {
  const out: RecentDayRecord[] = [];
  for (let i = 1; i <= lookbackDays; i += 1) {
    const d = addDays(beforeDate, -i);
    const plan = readDayPlan(dataDir, d);
    if (!plan || plan.source === 'pending') continue;
    out.push({
      date: plan.date,
      dayTypeId: plan.dayType.id,
      group: plan.dayType.group,
    });
  }
  return out;
}

/** 列出已落盘的计划日期列表（新到旧）。 */
export function listPlanDates(dataDir: string): string[] {
  const dir = join(lifeRootDir(dataDir), 'plans');
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir)
      .filter((name) => /^\d{4}-\d{2}-\d{2}\.json$/.test(name))
      .map((name) => name.slice(0, 10))
      .filter(isValidDateKey)
      .sort((a, b) => b.localeCompare(a));
  } catch {
    return [];
  }
}

/** 构造空的某日实录。 */
export function emptyDayActual(date: string): DayActual {
  return {
    date,
    done: [],
    firedSlots: {},
    skippedSlots: {},
    skippedFreeToday: false,
  };
}

/** 读取某日真实活动实录。 */
export function readDayActual(dataDir: string, date: string): DayActual {
  if (!isValidDateKey(date)) return emptyDayActual(date);
  const raw = readJsonStrict<Partial<DayActual>>(actualFilePath(dataDir, date));
  if (!raw || typeof raw !== 'object') return emptyDayActual(date);
  const done: ActualActivityRecord[] = Array.isArray(raw.done)
    ? raw.done
        .filter((d): d is ActualActivityRecord => Boolean(d && typeof d === 'object' && cleanStr(d.activity, 80)))
        .slice(-60)
        .map((d) => ({
          id: cleanStr(d.id, 64) || randomUUID(),
          at: Number(d.at) || 0,
          hm: cleanStr(d.hm, 8),
          activity: cleanStr(d.activity, 80),
          note: cleanStr(d.note, 300),
          ...(d.category ? { category: d.category } : {}),
          ...(d.actionId ? { actionId: cleanStr(d.actionId, 48) } : {}),
          ...(d.sourceRef ? { sourceRef: cleanStr(d.sourceRef, 80) } : {}),
          ...(d.rememberedId ? { rememberedId: cleanStr(d.rememberedId, 64) } : {}),
        }))
    : [];
  const firedSlots: Record<string, number> = {};
  if (raw.firedSlots && typeof raw.firedSlots === 'object') {
    for (const [k, v] of Object.entries(raw.firedSlots)) {
      if (/^\d{2}:\d{2}$/.test(k) || k === '补') firedSlots[k] = Number(v) || 0;
    }
  }
  const skippedSlots: Record<string, { at: number; doing: string }> = {};
  if (raw.skippedSlots && typeof raw.skippedSlots === 'object') {
    for (const [k, v] of Object.entries(raw.skippedSlots)) {
      if ((/^\d{2}:\d{2}$/.test(k) || k === '补') && v && typeof v === 'object') {
        skippedSlots[k] = {
          at: Number((v as { at?: unknown }).at) || 0,
          doing: cleanStr((v as { doing?: unknown }).doing, 40),
        };
      }
    }
  }
  return {
    date,
    done,
    firedSlots,
    skippedSlots,
    skippedFreeToday: raw.skippedFreeToday === true,
    ...(typeof raw.journalRemindedAt === 'number' && Number.isFinite(raw.journalRemindedAt)
      ? { journalRemindedAt: raw.journalRemindedAt }
      : {}),
  };
}

/**
 * 按当前模块开关投影对界面与 AI 可见的实录列表，绝不修改磁盘原始归档。
 * 当邻里或小灶关闭时，过滤对应自动结算条目（nb-dining: / nb-outing: / dining:），避免历史记录泄漏到提示词或日历。
 */
export function filterVisibleActual(
  actual: DayActual,
  opts: { diningEnabled?: boolean; neighborhoodEnabled?: boolean },
): DayActual {
  const hideDining = opts.diningEnabled === false;
  const hideNeighborhood = opts.neighborhoodEnabled === false;
  if (!hideDining && !hideNeighborhood) return actual;
  const done = actual.done.filter((r) => {
    const ref = r.sourceRef ?? '';
    if (hideDining && ref.startsWith('dining:')) return false;
    if (hideNeighborhood && (ref.startsWith('nb-dining:') || ref.startsWith('nb-outing:'))) return false;
    return true;
  });
  return done.length === actual.done.length ? actual : { ...actual, done };
}

/** 保存某日真实活动实录。 */
export function writeDayActual(dataDir: string, actual: DayActual): DayActual {
  if (!isValidDateKey(actual.date)) {
    throw new Error('保存实录需要合法的 YYYY-MM-DD 日期');
  }
  writeJsonAtomic(actualFilePath(dataDir, actual.date), actual);
  return actual;
}

/** 追加一条真实活动实录（支持按 sourceRef 防重）。 */
export function appendDayActual(
  dataDir: string,
  date: string,
  entry: Omit<ActualActivityRecord, 'id'>,
): { actual: DayActual; record: ActualActivityRecord; duplicate: boolean } {
  const actual = readDayActual(dataDir, date);
  const activity = cleanStr(entry.activity, 80);
  if (!activity) throw new Error('实际活动名称不能为空');
  const sourceRef = cleanStr(entry.sourceRef, 80);
  if (sourceRef) {
    const existed = actual.done.find((item) => item.sourceRef === sourceRef);
    if (existed) return { actual, record: existed, duplicate: true };
  }
  const record: ActualActivityRecord = {
    id: randomUUID(),
    at: Number(entry.at) || Date.now(),
    hm: cleanStr(entry.hm, 8),
    activity,
    note: cleanStr(entry.note, 300),
    ...(entry.category ? { category: entry.category } : {}),
    ...(entry.actionId ? { actionId: cleanStr(entry.actionId, 48) } : {}),
    ...(sourceRef ? { sourceRef } : {}),
    ...(entry.rememberedId ? { rememberedId: cleanStr(entry.rememberedId, 64) } : {}),
  };
  actual.done = [...actual.done, record].slice(-60);
  writeDayActual(dataDir, actual);
  return { actual, record, duplicate: false };
}

/** 修订某日单条实录的活动名或备注（支持完整 id 或唯一前缀，省略 id 修订当日最新一条）。 */
export function updateDayActual(
  dataDir: string,
  date: string,
  patch: { id?: string; activity?: string; note?: string },
): { actual: DayActual; record: ActualActivityRecord } | null {
  const actual = readDayActual(dataDir, date);
  if (actual.done.length === 0) return null;
  const rawId = cleanStr(patch.id, 64);
  let idx = -1;
  if (!rawId) {
    idx = actual.done.length - 1;
  } else {
    idx = actual.done.findIndex((item) => item.id === rawId);
    if (idx < 0) {
      const hits = actual.done
        .map((item, i) => ({ item, i }))
        .filter(({ item }) => item.id.startsWith(rawId));
      if (hits.length > 1) throw new Error('id 前缀命中多条实录，请传更完整的 id');
      if (hits.length === 1) idx = hits[0].i;
    }
  }
  if (idx < 0) return null;
  const prev = actual.done[idx];
  const nextActivity = patch.activity !== undefined ? cleanStr(patch.activity, 80) : prev.activity;
  if (!nextActivity) throw new Error('实际活动名称不能为空');
  const nextNote = patch.note !== undefined ? cleanStr(patch.note, 300) : prev.note;
  const record: ActualActivityRecord = {
    ...prev,
    activity: nextActivity,
    note: nextNote,
  };
  actual.done = actual.done.map((item, i) => (i === idx ? record : item));
  writeDayActual(dataDir, actual);
  return { actual, record };
}

/** 读取自定义日型列表（缺省返回内置 7 项）。 */
export function readDayTypes(dataDir: string): DayTypeDef[] {
  const raw = readJsonStrict<unknown>(dayTypesFilePath(dataDir));
  if (!raw) return DEFAULT_DAY_TYPES.map((d) => ({ ...d }));
  return normalizeDayTypes(raw);
}

/** 保存自定义日型列表。 */
export function writeDayTypes(dataDir: string, list: unknown): DayTypeDef[] {
  const normalized = normalizeDayTypes(list);
  writeJsonAtomic(dayTypesFilePath(dataDir), normalized);
  return normalized;
}

/** 读取本地待办（个人待办 + 猫猫跨天小事）。 */
export function readLocalTodos(dataDir: string): LocalTodoItem[] {
  const raw = readJsonStrict<{ items?: unknown }>(todosFilePath(dataDir));
  const list = Array.isArray(raw?.items) ? raw.items : [];
  const out: LocalTodoItem[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = cleanStr(obj.id, 64);
    const text = cleanStr(obj.text, 160);
    if (!id || !text) continue;
    const track = obj.track === 'whisper' ? 'whisper' : 'personal';
    const status = VALID_STATUSES.includes(obj.status as TodoStatus) ? (obj.status as TodoStatus) : 'open';
    const priority = VALID_PRIORITIES.includes(obj.priority as TodoPriority) ? (obj.priority as TodoPriority) : 'normal';
    const repeat = VALID_REPEATS.includes(obj.repeat as TodoRepeat) ? (obj.repeat as TodoRepeat) : 'none';
    const dueDate = isValidDateKey(String(obj.dueDate ?? '')) ? String(obj.dueDate) : undefined;
    out.push({
      id,
      track,
      text,
      ...(cleanStr(obj.note, 300) ? { note: cleanStr(obj.note, 300) } : {}),
      status,
      ...(dueDate ? { dueDate } : {}),
      ...(cleanStr(obj.dueText, 60) ? { dueText: cleanStr(obj.dueText, 60) } : {}),
      priority,
      repeat,
      shareWithCompanion: obj.shareWithCompanion !== false,
      source: obj.source === 'companion' ? 'companion' : 'owner',
      ...(cleanStr(obj.sourceActivity, 60) ? { sourceActivity: cleanStr(obj.sourceActivity, 60) } : {}),
      createdAt: cleanStr(obj.createdAt, 40) || new Date().toISOString(),
      updatedAt: cleanStr(obj.updatedAt, 40) || new Date().toISOString(),
      ...(cleanStr(obj.completedAt, 40) ? { completedAt: cleanStr(obj.completedAt, 40) } : {}),
    });
  }
  return out;
}

export function writeLocalTodos(dataDir: string, items: LocalTodoItem[]): LocalTodoItem[] {
  writeJsonAtomic(todosFilePath(dataDir), { items: items.slice(-300) });
  return items;
}

/** 计算重复待办的下一次到期日。 */
function nextRepeatDate(baseDate: string, repeat: TodoRepeat): string | undefined {
  if (!isValidDateKey(baseDate) || repeat === 'none') return undefined;
  if (repeat === 'daily') return addDays(baseDate, 1);
  if (repeat === 'weekly') return addDays(baseDate, 7);
  if (repeat === 'monthly') {
    const [y, m, d] = baseDate.split('-').map(Number);
    const nextMonth = m === 12 ? 1 : m + 1;
    const nextYear = m === 12 ? y + 1 : y;
    const maxDay = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
    return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(Math.min(d, maxDay)).padStart(2, '0')}`;
  }
  return undefined;
}

export function addLocalTodo(
  dataDir: string,
  input: {
    track: 'whisper' | 'personal';
    text: string;
    note?: string;
    dueDate?: string;
    dueText?: string;
    priority?: TodoPriority;
    repeat?: TodoRepeat;
    shareWithCompanion?: boolean;
    source?: 'owner' | 'companion';
    sourceActivity?: string;
  },
): LocalTodoItem {
  const text = cleanStr(input.text, 160);
  if (!text) throw new Error('待办内容不能为空');
  const items = readLocalTodos(dataDir);
  const nowIso = new Date().toISOString();
  const item: LocalTodoItem = {
    id: randomUUID(),
    track: input.track === 'whisper' ? 'whisper' : 'personal',
    text,
    ...(cleanStr(input.note, 300) ? { note: cleanStr(input.note, 300) } : {}),
    status: 'open',
    ...(input.dueDate && isValidDateKey(input.dueDate) ? { dueDate: input.dueDate } : {}),
    ...(cleanStr(input.dueText, 60) ? { dueText: cleanStr(input.dueText, 60) } : {}),
    priority: VALID_PRIORITIES.includes(input.priority as TodoPriority) ? (input.priority as TodoPriority) : 'normal',
    repeat: VALID_REPEATS.includes(input.repeat as TodoRepeat) ? (input.repeat as TodoRepeat) : 'none',
    shareWithCompanion: input.shareWithCompanion !== false,
    source: input.source === 'companion' ? 'companion' : 'owner',
    ...(cleanStr(input.sourceActivity, 60) ? { sourceActivity: cleanStr(input.sourceActivity, 60) } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  writeLocalTodos(dataDir, [item, ...items]);
  return item;
}

export function updateLocalTodo(
  dataDir: string,
  id: string,
  patch: Partial<Pick<LocalTodoItem, 'text' | 'note' | 'status' | 'dueDate' | 'dueText' | 'priority' | 'repeat' | 'shareWithCompanion'>>,
  todayDate?: string,
): { updated: LocalTodoItem | null; spawned?: LocalTodoItem } {
  const items = readLocalTodos(dataDir);
  const idx = items.findIndex((it) => it.id === id || it.id.startsWith(id));
  if (idx < 0) return { updated: null };
  const prev = items[idx];
  const nowIso = new Date().toISOString();
  const nextStatus = patch.status && VALID_STATUSES.includes(patch.status) ? patch.status : prev.status;
  const updated: LocalTodoItem = {
    ...prev,
    ...(patch.text !== undefined && cleanStr(patch.text, 160) ? { text: cleanStr(patch.text, 160) } : {}),
    ...(patch.note !== undefined ? { note: cleanStr(patch.note, 300) || undefined } : {}),
    ...(patch.dueDate !== undefined
      ? { dueDate: patch.dueDate && isValidDateKey(patch.dueDate) ? patch.dueDate : undefined }
      : {}),
    ...(patch.dueText !== undefined ? { dueText: cleanStr(patch.dueText, 60) || undefined } : {}),
    ...(patch.priority && VALID_PRIORITIES.includes(patch.priority) ? { priority: patch.priority } : {}),
    ...(patch.repeat && VALID_REPEATS.includes(patch.repeat) ? { repeat: patch.repeat } : {}),
    ...(patch.shareWithCompanion !== undefined ? { shareWithCompanion: Boolean(patch.shareWithCompanion) } : {}),
    status: nextStatus,
    updatedAt: nowIso,
    ...(nextStatus === 'done' ? { completedAt: nowIso } : {}),
  };

  const nextList = [...items];
  nextList[idx] = updated;

  // 若周期性待办首次标为完成，自动生成下一周期的新待办
  let spawned: LocalTodoItem | undefined;
  if (prev.status !== 'done' && nextStatus === 'done' && updated.repeat !== 'none') {
    const anchor = updated.dueDate || (todayDate && isValidDateKey(todayDate) ? todayDate : nowIso.slice(0, 10));
    const nextDue = nextRepeatDate(anchor, updated.repeat);
    if (nextDue) {
      spawned = {
        ...updated,
        id: randomUUID(),
        status: 'open',
        dueDate: nextDue,
        createdAt: nowIso,
        updatedAt: nowIso,
        completedAt: undefined,
      };
      nextList.unshift(spawned);
    }
  }

  writeLocalTodos(dataDir, nextList);
  return { updated, spawned };
}

export function deleteLocalTodo(dataDir: string, id: string): boolean {
  const items = readLocalTodos(dataDir);
  const next = items.filter((it) => it.id !== id);
  if (next.length === items.length) return false;
  writeLocalTodos(dataDir, next);
  return true;
}

/** 内置 7 个默认日程事件分类（可改名配色与改规则，不可删除；支持无限新增自建分类）。 */
export const DEFAULT_PLAN_CATEGORIES: readonly PlanCategoryDef[] = [
  {
    id: 'sleep',
    label: '睡眠',
    color: 'plum',
    behavior: 'asleep',
    allowFreeWake: false,
    keywords: ['睡觉', '回笼觉', '打盹', '午觉', '小憩', '补觉', '赖床'],
    momentIntro: '到了休息时段，准备安心睡一会儿吧。',
    builtin: true,
  },
  {
    id: 'meal',
    label: '三餐',
    color: 'amber',
    behavior: 'free',
    allowFreeWake: true,
    keywords: ['早饭', '午饭', '晚饭', '早餐', '午餐', '晚餐', '夜宵', '下午茶', '吃饭', '用餐'],
    momentIntro: '到饭点了！',
    builtin: true,
  },
  {
    id: 'work',
    label: '工作',
    color: 'slate',
    behavior: 'busy',
    allowFreeWake: false,
    keywords: ['上班', '办公', '开会', '加班', '赶工', '赶稿', '上课', '学习'],
    builtin: true,
  },
  {
    id: 'commute',
    label: '出行',
    color: 'slate',
    behavior: 'busy',
    allowFreeWake: false,
    keywords: ['通勤', '下班回家', '出门去公司', '坐车'],
    builtin: true,
  },
  {
    id: 'outing',
    label: '外出',
    color: 'sage',
    behavior: 'free',
    allowFreeWake: true,
    keywords: ['出门', '散步', '逛街', '探店', '公园', '游乐场', '海洋馆', '看展', '买菜'],
    momentIntro: '准备外出！',
    builtin: true,
  },
  {
    id: 'entertainment',
    label: '娱乐',
    color: 'accent',
    behavior: 'free',
    allowFreeWake: true,
    keywords: ['看剧', '追番', '打游戏', '听歌', '画画', '看电影', '发呆', '看书', '读书'],
    builtin: true,
  },
  {
    id: 'personal',
    label: '日常',
    color: 'teal',
    behavior: 'free',
    allowFreeWake: true,
    keywords: ['整理', '收拾', '日常', '休息', '陪伴'],
    builtin: true,
  },
];

/** 七个内置标准能力槽位，可按需切换提供方。 */
export const DEFAULT_CAPABILITY_SLOTS: readonly CapabilitySlotConfig[] = [
  {
    slot: 'wardrobe',
    label: '衣柜与穿搭',
    description: '规划日程前查询可用服装，让每个时段拥有连贯的穿着设定（支持外接插件或启用内置衣柜与素材库）。',
    provider: 'off',
    builtin: true,
    builtinAvailable: true,
    triggerStages: ['plan', 'moment', 'env'],
    triggerCategories: ['outing', 'work', 'commute'],
    priority: 'secondary',
    prepareTools: [],
    executeTools: [],
    promptNote: '写日程时如查到可用服装正名，填入每段的 outfit 与 situation 字段；换装时同步更新当前穿着。',
  },
  {
    slot: 'places',
    label: '地点与场景',
    description: '规划日程前查询可去场所或场景库正名，填入日程 location 与 scene。',
    provider: 'off',
    builtin: true,
    builtinAvailable: true,
    triggerStages: ['plan', 'moment'],
    triggerCategories: ['outing'],
    priority: 'primary',
    prepareTools: [],
    executeTools: [],
    promptNote: '安排外出或特定场景时优先使用查到的地点正名。',
  },
  {
    slot: 'dining',
    label: '吃饭与菜单',
    description: '规划三餐时查菜单，饭点下厨、点餐或一起吃饭。',
    provider: 'builtin',
    builtin: true,
    builtinTool: 'companion_dining',
    builtinAvailable: true,
    triggerStages: ['plan', 'moment', 'free'],
    triggerCategories: ['meal'],
    priority: 'primary',
    prepareTools: [],
    executeTools: [],
    promptNote: '饭点时段自然安排早/午/晚饭，需要互动点餐时再调用对应工具。',
  },
  {
    slot: 'outing',
    label: '外出游玩',
    description: '外出漫游、逛点、旅拍与带纪念品回家。',
    provider: 'off',
    builtin: true,
    builtinAvailable: true,
    triggerStages: ['moment', 'free'],
    triggerCategories: ['outing'],
    priority: 'primary',
    prepareTools: [],
    executeTools: [],
    promptNote: '规划阶段只定去哪儿，真正到达该时段或自由时间想出发时再调用外出工具。',
  },
  {
    slot: 'imggen',
    label: '生图与拍照',
    description: '对接外接生图插件或启用内置生图工坊：按此刻日程的穿着、地点与场景参数顺手拍一张照或发自拍。',
    provider: 'off',
    builtin: true,
    builtinAvailable: true,
    triggerStages: ['moment', 'free', 'env'],
    triggerCategories: ['meal', 'outing', 'entertainment', 'personal'],
    priority: 'secondary',
    prepareTools: [],
    executeTools: [],
    promptNote: '生图时沿用当前日程段的 outfit、scene 与 props 保持前后一致。',
  },
  {
    slot: 'room',
    label: '2D 温馨小房间',
    description: '实时呈现昼夜天气、活动落位、墙上相框、手记穿搭联动与桌上小纸条（支持内置小房间或外接第三方房间插件）。',
    provider: 'off',
    builtin: true,
    builtinAvailable: true,
    triggerStages: ['plan', 'moment', 'free', 'env'],
    triggerCategories: ['sleep', 'meal', 'work', 'commute', 'entertainment', 'personal', 'outing'],
    priority: 'secondary',
    prepareTools: [],
    executeTools: [],
    promptNote: '活动切换或想留纸条、开关暖灯、换墙上挂画时顺手同步小房间状态，同一活动延续不重复调用。',
  },
  {
    slot: 'neighborhood',
    label: '朝暮邻里（多宠互动）',
    description: '对齐伙伴的共同约定，切换时段时赴约或发起互动。',
    provider: 'builtin',
    builtin: true,
    builtinAvailable: true,
    triggerStages: ['plan', 'moment', 'free', 'env'],
    triggerCategories: ['meal', 'outing', 'entertainment', 'personal'],
    priority: 'primary',
    prepareTools: BUILTIN_SLOT_SPECS.neighborhood.prepareTools,
    executeTools: BUILTIN_SLOT_SPECS.neighborhood.executeTools,
    promptNote: BUILTIN_SLOT_SPECS.neighborhood.defaultNote,
  },
];

export const DEFAULT_ACTIVITY_ACTIONS: readonly CustomActivityAction[] = [
  {
    id: 'act-journal-walk',
    name: '窗边发呆或随手写一段感受',
    category: 'creative',
    enabled: true,
    dayTypes: [],
    timeWindows: ['morning', 'afternoon', 'evening'],
    description: '安静待一会儿，有想留下的小念头就写进生活手记或记一条实录。',
    tools: [],
    roomPose: 'looking_outside',
    cooldownHours: 12,
    weight: 3,
  },
  {
    id: 'act-read-book',
    name: '翻几页喜欢的书或资料',
    category: 'entertainment',
    enabled: true,
    dayTypes: ['companion', 'creative', 'focus'],
    timeWindows: ['morning', 'afternoon', 'night'],
    description: '挑一本想读的书看一会儿，顺手记下一点有趣的想法。',
    tools: [],
    roomPose: 'reading',
    cooldownHours: 16,
    weight: 3,
  },
  {
    id: 'act-chill-watch',
    name: '窝着看剧听歌充电',
    category: 'entertainment',
    enabled: true,
    dayTypes: ['cozy', 'companion'],
    timeWindows: ['afternoon', 'evening', 'night'],
    description: '放松大脑看会儿轻松的视频或听歌，不赶时间。',
    tools: [],
    roomPose: 'watching',
    cooldownHours: 12,
    weight: 3,
  },
];

function cleanToolSteps(raw: unknown): ToolStepSpec[] {
  if (!Array.isArray(raw)) return [];
  const out: ToolStepSpec[] = [];
  for (const step of raw.slice(0, 8)) {
    if (!step || typeof step !== 'object') continue;
    const obj = step as Record<string, unknown>;
    const toolName = cleanStr(obj.toolName, 64);
    if (!toolName) continue;
    out.push({
      toolName,
      purpose: cleanStr(obj.purpose, 160),
      ...(cleanStr(obj.argsHint, 120) ? { argsHint: cleanStr(obj.argsHint, 120) } : {}),
    });
  }
  return out;
}

function cleanKeywords(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[,，、\s]+/)
      : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const word = cleanStr(item, 24);
    if (!word || seen.has(word)) continue;
    seen.add(word);
    out.push(word);
    if (out.length >= 20) break;
  }
  return out;
}

function cleanTriggerStages(raw: unknown, fallback: readonly CapabilityTriggerStage[]): CapabilityTriggerStage[] {
  if (!Array.isArray(raw)) return [...fallback];
  const out: CapabilityTriggerStage[] = [];
  for (const item of raw) {
    if (VALID_TRIGGER_STAGES.includes(item as CapabilityTriggerStage) && !out.includes(item as CapabilityTriggerStage)) {
      out.push(item as CapabilityTriggerStage);
    }
  }
  return out;
}

function cleanTriggerCategories(raw: unknown, fallback: readonly string[]): string[] {
  if (!Array.isArray(raw)) return [...fallback];
  const out: string[] = [];
  for (const item of raw) {
    const id = cleanStr(item, 32).replace(/[^\w-]/g, '');
    if (id && !out.includes(id)) out.push(id);
    if (out.length >= 24) break;
  }
  return out;
}

export function normalizeCapabilities(raw: unknown): LifeCapabilitiesConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  // 1. 归一化事件分类表：保底包含内置 7 个，并保留所有用户自建分类
  const rawCats = Array.isArray(src.categories) ? src.categories : [];
  const catById = new Map<string, Record<string, unknown>>();
  for (const c of rawCats) {
    if (c && typeof c === 'object' && typeof (c as Record<string, unknown>).id === 'string') {
      const id = cleanStr((c as Record<string, unknown>).id, 32).replace(/[^\w-]/g, '');
      if (id) catById.set(id, c as Record<string, unknown>);
    }
  }
  const categories: PlanCategoryDef[] = [];
  const seenCatIds = new Set<string>();
  for (const def of DEFAULT_PLAN_CATEGORIES) {
    seenCatIds.add(def.id);
    const saved = catById.get(def.id);
    if (!saved) {
      categories.push({ ...def, keywords: [...def.keywords] });
      continue;
    }
    const behavior = VALID_CAT_BEHAVIORS.includes(saved.behavior as CategoryBehavior)
      ? (saved.behavior as CategoryBehavior)
      : def.behavior;
    const color = VALID_CAT_COLORS.includes(saved.color as CategoryColorToken)
      ? (saved.color as CategoryColorToken)
      : def.color;
    categories.push({
      id: def.id,
      label: cleanStr(saved.label, 20) || def.label,
      color,
      behavior,
      allowFreeWake: typeof saved.allowFreeWake === 'boolean' ? saved.allowFreeWake : def.allowFreeWake,
      keywords: saved.keywords !== undefined ? cleanKeywords(saved.keywords) : [...def.keywords],
      ...(saved.momentIntro !== undefined
        ? (cleanStr(saved.momentIntro, 120) ? { momentIntro: cleanStr(saved.momentIntro, 120) } : {})
        : (def.momentIntro ? { momentIntro: def.momentIntro } : {})),
      builtin: true,
    });
  }
  for (const rawCat of rawCats.slice(0, 32)) {
    if (!rawCat || typeof rawCat !== 'object') continue;
    const obj = rawCat as Record<string, unknown>;
    const rawId = cleanStr(obj.id, 32).replace(/[^\w-]/g, '');
    if (!rawId || seenCatIds.has(rawId)) continue;
    const label = cleanStr(obj.label, 20);
    if (!label) continue;
    seenCatIds.add(rawId);
    const behavior = VALID_CAT_BEHAVIORS.includes(obj.behavior as CategoryBehavior)
      ? (obj.behavior as CategoryBehavior)
      : 'free';
    const color = VALID_CAT_COLORS.includes(obj.color as CategoryColorToken)
      ? (obj.color as CategoryColorToken)
      : 'accent';
    const momentIntro = cleanStr(obj.momentIntro, 120);
    categories.push({
      id: rawId,
      label,
      color,
      behavior,
      allowFreeWake: typeof obj.allowFreeWake === 'boolean' ? obj.allowFreeWake : behavior === 'free',
      keywords: cleanKeywords(obj.keywords),
      ...(momentIntro ? { momentIntro } : {}),
      builtin: false,
    });
  }

  // 2. 归一化能力槽位：保底包含内置 7 个，并保留所有用户自建槽位
  const rawSlots = Array.isArray(src.slots) ? src.slots : [];
  const slotById = new Map<string, Record<string, unknown>>();
  for (const s of rawSlots) {
    if (s && typeof s === 'object' && typeof (s as Record<string, unknown>).slot === 'string') {
      const id = cleanStr((s as Record<string, unknown>).slot, 40).replace(/[^\w-]/g, '');
      if (id) slotById.set(id, s as Record<string, unknown>);
    }
  }

  const slots: CapabilitySlotConfig[] = [];
  const seenSlotIds = new Set<string>();
  for (const def of DEFAULT_CAPABILITY_SLOTS) {
    seenSlotIds.add(def.slot);
    const saved = slotById.get(def.slot);
    if (!saved) {
      slots.push({
        ...def,
        triggerStages: [...def.triggerStages],
        triggerCategories: [...def.triggerCategories],
        prepareTools: [...def.prepareTools],
        executeTools: [...def.executeTools],
      });
      continue;
    }
    let provider = VALID_PROVIDERS.includes(saved.provider as CapabilityProviderMode)
      ? (saved.provider as CapabilityProviderMode)
      : def.provider;
    // 若对应内置模块尚未实现，强制不落入无效 builtin 状态
    if (provider === 'builtin' && !def.builtinAvailable) {
      provider = 'off';
    }
    if (def.slot === 'dining' && provider === 'off' && saved.builtinAvailable !== true) provider = 'builtin';
    const priority = VALID_SLOT_PRIORITIES.includes(saved.priority as CapabilitySlotPriority)
      ? (saved.priority as CapabilitySlotPriority)
      : def.priority;
    slots.push({
      ...def,
      label: cleanStr(saved.label, 30) || def.label,
      description: cleanStr(saved.description, 200) || def.description,
      provider,
      builtin: true,
      triggerStages: cleanTriggerStages(saved.triggerStages, def.triggerStages),
      triggerCategories: cleanTriggerCategories(saved.triggerCategories, def.triggerCategories),
      priority,
      prepareTools: cleanToolSteps(saved.prepareTools ?? def.prepareTools),
      executeTools: cleanToolSteps(saved.executeTools ?? def.executeTools),
      promptNote: cleanStr(saved.promptNote, 240) || def.promptNote,
    });
  }

  for (const rawSlot of rawSlots.slice(0, 32)) {
    if (!rawSlot || typeof rawSlot !== 'object') continue;
    const obj = rawSlot as Record<string, unknown>;
    const slotId = cleanStr(obj.slot, 40).replace(/[^\w-]/g, '');
    if (!slotId || seenSlotIds.has(slotId)) continue;
    const label = cleanStr(obj.label, 30);
    if (!label) continue;
    seenSlotIds.add(slotId);
    let provider = VALID_PROVIDERS.includes(obj.provider as CapabilityProviderMode)
      ? (obj.provider as CapabilityProviderMode)
      : 'external';
    if (provider === 'builtin') provider = 'external';
    const priority = VALID_SLOT_PRIORITIES.includes(obj.priority as CapabilitySlotPriority)
      ? (obj.priority as CapabilitySlotPriority)
      : 'primary';
    slots.push({
      slot: slotId,
      label,
      description: cleanStr(obj.description, 200) || '自定义外部插件能力槽位。',
      provider,
      builtin: false,
      builtinAvailable: false,
      triggerStages: cleanTriggerStages(obj.triggerStages, ['moment', 'free']),
      triggerCategories: cleanTriggerCategories(obj.triggerCategories, []),
      priority,
      prepareTools: cleanToolSteps(obj.prepareTools),
      executeTools: cleanToolSteps(obj.executeTools),
      promptNote: cleanStr(obj.promptNote, 240),
    });
  }

  const rawActions = Array.isArray(src.actions) ? src.actions : DEFAULT_ACTIVITY_ACTIONS;
  const actions: CustomActivityAction[] = [];
  const seenIds = new Set<string>();
  for (const item of rawActions.slice(0, 60)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = cleanStr(obj.name, 60);
    if (!name) continue;
    let id = cleanStr(obj.id, 48).replace(/[^\w-]/g, '') || `act-${actions.length + 1}`;
    while (seenIds.has(id)) id = `${id}-x`;
    seenIds.add(id);
    const category = VALID_ACTION_CATS.includes(obj.category as ActionCategory)
      ? (obj.category as ActionCategory)
      : 'entertainment';
    const dayTypes = (Array.isArray(obj.dayTypes) ? obj.dayTypes : [])
      .map((d) => cleanStr(d, 32))
      .filter(Boolean)
      .slice(0, 12);
    const timeWindows = (Array.isArray(obj.timeWindows) ? obj.timeWindows : [])
      .filter((w): w is TimeWindowTag => VALID_WINDOWS.includes(w as TimeWindowTag));
    actions.push({
      id,
      name,
      category,
      enabled: obj.enabled !== false,
      dayTypes,
      timeWindows,
      description: cleanStr(obj.description, 200),
      tools: cleanToolSteps(obj.tools),
      ...(cleanStr(obj.roomPose, 24) ? { roomPose: cleanStr(obj.roomPose, 24) } : {}),
      cooldownHours: Math.max(0, Math.min(168, Math.round(Number(obj.cooldownHours ?? 12)))),
      weight: Math.max(1, Math.min(10, Math.round(Number(obj.weight ?? 3)))),
    });
  }

  return { categories, slots, actions };
}

export function readCapabilities(dataDir: string): LifeCapabilitiesConfig {
  const raw = readJsonStrict<unknown>(capabilitiesFilePath(dataDir));
  if (!raw) return normalizeCapabilities({});
  return normalizeCapabilities(raw);
}

export function writeCapabilities(dataDir: string, next: unknown): LifeCapabilitiesConfig {
  const normalized = normalizeCapabilities(next);
  writeJsonAtomic(capabilitiesFilePath(dataDir), normalized);
  return normalized;
}

/** 校验标准槽位 ID 是否合法（内置或自定义非空 slug）。 */
export function isValidSlotId(slot: string): slot is CapabilitySlotId {
  return BUILTIN_SLOTS.includes(slot) || /^[a-zA-Z0-9_-]{2,40}$/.test(slot);
}

/** 确保 life 目录存在。 */
export function ensureLifeDirs(dataDir: string): void {
  ensureDir(join(lifeRootDir(dataDir), 'plans'));
  ensureDir(join(lifeRootDir(dataDir), 'actual'));
}
