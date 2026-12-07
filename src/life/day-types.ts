/**
 * 动态日型与五因子权重计算引擎。
 * 根据最近 7 天历史日程、连庄次数、久未出现时长、情绪精力、天气与星期亲和度，
 * 动态调整每个日型的有效权重，避免固定权重导致的连续重复外出或上班。
 */
import type {
  DayTypeDef,
  DayTypeGroup,
  DayWeekAffinity,
  DynamicWeightEntry,
  WeightFactorReason,
} from './types.ts';

const VALID_GROUPS: DayTypeGroup[] = ['daily', 'creative', 'rest', 'outdoor', 'work'];
const VALID_AFFINITIES: DayWeekAffinity[] = ['any', 'weekday', 'weekend'];

/** 默认 7 个预设日型：陪伴向 5 个默认开启，上班类 2 个默认关闭（一键可开）。 */
export const DEFAULT_DAY_TYPES: readonly DayTypeDef[] = [
  {
    id: 'companion',
    name: '日常陪伴日',
    group: 'daily',
    enabled: true,
    baseWeight: 5,
    weekAffinity: 'any',
    isWork: false,
    guide: '轻松自然地过一天：睡醒后慢悠悠整理、看窗外、顺手做点喜欢的小事，留出陪伴和聊天的空隙。',
  },
  {
    id: 'creative',
    name: '灵感折腾日',
    group: 'creative',
    enabled: true,
    baseWeight: 3,
    weekAffinity: 'any',
    isWork: false,
    guide: '兴致很足的一天：研究新点子、写写画画、捣鼓小玩具或整理收藏，投入进去会忘记时间。',
  },
  {
    id: 'cozy',
    name: '窝家犯懒日',
    group: 'rest',
    enabled: true,
    baseWeight: 2,
    weekAffinity: 'any',
    isWork: false,
    guide: '哪儿也不想去，软绵绵窝在家里：多睡一会儿、泡热饮、看剧听歌或晒太阳发呆，慢慢把电充满。',
  },
  {
    id: 'outing',
    name: '出门撒欢日',
    group: 'outdoor',
    enabled: true,
    baseWeight: 2,
    weekAffinity: 'weekend',
    isWork: false,
    guide: '想出门透气逛逛：散步、探店、看看街景或去有趣的地方转一圈，傍晚带着一点疲惫和新鲜感回家。',
  },
  {
    id: 'focus',
    name: '陪你忙正事日',
    group: 'daily',
    enabled: true,
    baseWeight: 3,
    weekAffinity: 'weekday',
    isWork: false,
    guide: '知道你今天大概有正事要忙：自己安静看书或做手边小事，少打扰，等你歇口气时接住你。',
  },
  {
    id: 'workday',
    name: '上班日',
    group: 'work',
    enabled: false,
    baseWeight: 3,
    weekAffinity: 'weekday',
    isWork: true,
    guide: '常规通勤与工作节奏：早起洗漱出门、白天专注办事（偶尔摸会儿鱼）、傍晚回家后留一点自己的时间。',
  },
  {
    id: 'wfh',
    name: '居家办公日',
    group: 'work',
    enabled: false,
    baseWeight: 3,
    weekAffinity: 'weekday',
    isWork: true,
    guide: '不用出门挤通勤：在书桌前把要紧事一段段处理完，中间起来接水活动，晚上轻松收尾。',
  },
];

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** 清洗日型列表，确保结构合法且至少有一个日型。 */
export function normalizeDayTypes(raw: unknown): DayTypeDef[] {
  const src = Array.isArray(raw) ? raw : DEFAULT_DAY_TYPES;
  const out: DayTypeDef[] = [];
  const seen = new Set<string>();
  for (const item of src.slice(0, 24)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const name = cleanStr(obj.name, 20);
    if (!name) continue;
    let id = cleanStr(obj.id, 32).replace(/[^\w-]/g, '') || `day-${out.length + 1}`;
    while (seen.has(id)) id = `${id}-x`;
    seen.add(id);
    const group = VALID_GROUPS.includes(obj.group as DayTypeGroup)
      ? (obj.group as DayTypeGroup)
      : obj.isWork === true
        ? 'work'
        : 'daily';
    const weekAffinity = VALID_AFFINITIES.includes(obj.weekAffinity as DayWeekAffinity)
      ? (obj.weekAffinity as DayWeekAffinity)
      : 'any';
    const baseWeight = Math.min(20, Math.max(0, Math.round(Number(obj.baseWeight ?? 2))));
    out.push({
      id,
      name,
      group,
      enabled: obj.enabled !== false,
      baseWeight,
      weekAffinity,
      isWork: obj.isWork === true || group === 'work',
      guide: cleanStr(obj.guide, 400),
    });
  }
  return out.length > 0 ? out : DEFAULT_DAY_TYPES.map((d) => ({ ...d }));
}

export interface RecentDayRecord {
  /** YYYY-MM-DD */
  date: string;
  dayTypeId: string;
  group?: DayTypeGroup;
}

export interface DynamicWeightContext {
  /** 目标日期（YYYY-MM-DD）。 */
  targetDate: string;
  /** 最近若干天的历史日型（按日期倒序或任意顺序，内部会按距目标日天数计算）。 */
  recentDays: RecentDayRecord[];
  /** 当前或前一日精力 0-100。 */
  energy?: number;
  /** 近期主导情绪标签（如 疲惫 / 难过 / 开心）。 */
  recentEmotion?: string | null;
  /** 目标日期是否预报下雨/恶劣天气。 */
  badWeather?: boolean;
  /** 强制筛选是否上班（null 表示不限制）。 */
  forceWork?: boolean | null;
  /** 工作类日型最大连续天数（超过后大幅压低）。 */
  maxWorkStreak?: number;
}

function dayDiff(laterDate: string, earlierDate: string): number {
  const a = Date.parse(`${laterDate}T00:00:00Z`);
  const b = Date.parse(`${earlierDate}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 999;
  return Math.round((a - b) / 86_400_000);
}

function weekdayOfDate(date: string): number {
  const ms = Date.parse(`${date}T12:00:00Z`);
  return Number.isFinite(ms) ? new Date(ms).getUTCDay() : 1;
}

/** 计算每个日型的动态有效权重、最终概率与可解释原因标签。 */
export function computeDynamicDayTypeWeights(
  dayTypes: readonly DayTypeDef[],
  ctx: DynamicWeightContext,
): DynamicWeightEntry[] {
  const list = normalizeDayTypes(dayTypes);
  const byId = new Map(list.map((d) => [d.id, d]));

  // 只取目标日期之前的历史记录，并按距目标日天数升序排列（1 = 昨天，2 = 前天...）
  const history = (ctx.recentDays || [])
    .map((r) => ({
      ...r,
      ago: dayDiff(ctx.targetDate, r.date),
      group: r.group ?? byId.get(r.dayTypeId)?.group ?? 'daily',
    }))
    .filter((r) => r.ago >= 1 && r.ago <= 14)
    .sort((a, b) => a.ago - b.ago);

  const yesterday = history.find((h) => h.ago === 1);
  const dayBefore = history.find((h) => h.ago === 2);
  const last3 = history.filter((h) => h.ago <= 3);

  // 计算从昨天往前连续处于工作类日型的天数
  let workStreak = 0;
  for (let d = 1; d <= 10; d += 1) {
    const rec = history.find((h) => h.ago === d);
    if (!rec) break;
    const def = byId.get(rec.dayTypeId);
    if (rec.group === 'work' || def?.isWork) workStreak += 1;
    else break;
  }

  const wd = weekdayOfDate(ctx.targetDate);
  const isWeekend = wd === 0 || wd === 6;
  const maxWorkStreak = Math.max(1, ctx.maxWorkStreak ?? 5);
  const lowEnergyOrTired =
    (typeof ctx.energy === 'number' && ctx.energy < 35)
    || ctx.recentEmotion === '疲惫'
    || ctx.recentEmotion === '难过';

  const rawEntries = list.map((dt) => {
    const reasons: WeightFactorReason[] = [];

    if (!dt.enabled || dt.baseWeight <= 0) {
      return { dayType: dt, baseWeight: dt.baseWeight, effectiveWeight: 0, probability: 0, reasons };
    }
    if (ctx.forceWork === true && !dt.isWork) {
      reasons.push({ label: '当日指定为工作日', multiplier: 0 });
      return { dayType: dt, baseWeight: dt.baseWeight, effectiveWeight: 0, probability: 0, reasons };
    }
    if (ctx.forceWork === false && dt.isWork) {
      reasons.push({ label: '当日指定为休息日', multiplier: 0 });
      return { dayType: dt, baseWeight: dt.baseWeight, effectiveWeight: 0, probability: 0, reasons };
    }

    let weight = dt.baseWeight;
    const apply = (label: string, multiplier: number) => {
      weight *= multiplier;
      reasons.push({ label, multiplier });
    };

    // 1. 近期冷却
    if (yesterday?.dayTypeId === dt.id) {
      apply('昨天刚过过', 0.22);
    } else if (dayBefore?.dayTypeId === dt.id) {
      apply('前天刚过过', 0.55);
    }

    const sameGroupRecent = last3.filter((h) => h.group === dt.group).length;
    if (sameGroupRecent >= 2 && dt.group !== 'daily') {
      apply('近3天同类型较多', 0.45);
    }

    // 2. 连庄强抑制
    if (yesterday?.dayTypeId === dt.id && dayBefore?.dayTypeId === dt.id) {
      apply('已连过2天强避重', 0.08);
    } else if (dt.group === 'outdoor' && yesterday?.group === 'outdoor' && dayBefore?.group === 'outdoor') {
      apply('连着出门需歇息', 0.08);
    }
    if (dt.isWork && workStreak >= maxWorkStreak) {
      apply(`已连上 ${workStreak} 天`, 0.15);
    }

    // 3. 久未出现新鲜感补偿
    const lastHit = history.find((h) => h.dayTypeId === dt.id);
    const gapDays = lastHit ? lastHit.ago : history.length >= 4 ? history.length + 1 : 0;
    if (gapDays >= 4) {
      const boost = Math.min(1.6, Number((1 + (gapDays - 3) * 0.12).toFixed(2)));
      apply(`${gapDays} 天未出现`, boost);
    }

    // 4. 记忆情绪、精力、天气与星期亲和修正
    if (lowEnergyOrTired) {
      if (dt.group === 'rest' || dt.id === 'companion') {
        apply('近期偏累偏向休整', 1.35);
      } else if (dt.group === 'outdoor') {
        apply('近期偏累少折腾外出', 0.45);
      }
    }

    if (ctx.badWeather) {
      if (dt.group === 'outdoor') {
        apply('预报天气不佳', 0.25);
      } else if (dt.group === 'rest') {
        apply('雨天更适合窝家', 1.3);
      }
    }

    if (dt.weekAffinity === 'weekend') {
      apply(isWeekend ? '周末契合' : '工作日略降', isWeekend ? 1.25 : 0.7);
    } else if (dt.weekAffinity === 'weekday') {
      apply(!isWeekend ? '工作日契合' : '周末略降', !isWeekend ? 1.2 : 0.65);
    }

    return {
      dayType: dt,
      baseWeight: dt.baseWeight,
      effectiveWeight: Number(Math.max(0.01, weight).toFixed(3)),
      probability: 0,
      reasons,
    };
  });

  const total = rawEntries.reduce((sum, e) => sum + e.effectiveWeight, 0);
  return rawEntries.map((entry) => ({
    ...entry,
    probability: total > 0 ? Number(((entry.effectiveWeight / total) * 100).toFixed(1)) : 0,
  }));
}

/** 按动态权重抽签目标日期日型；支持人工指定 forcedId。 */
export function pickDynamicDayType(
  dayTypes: readonly DayTypeDef[],
  ctx: DynamicWeightContext,
  opts: { forcedId?: string; rand?: () => number } = {},
): { picked: DayTypeDef; entries: DynamicWeightEntry[] } {
  const list = normalizeDayTypes(dayTypes);
  const entries = computeDynamicDayTypeWeights(list, ctx);

  if (opts.forcedId) {
    const exact = list.find((d) => d.id === opts.forcedId || d.name === opts.forcedId);
    if (exact) return { picked: exact, entries };
  }

  const eligible = entries.filter((e) => e.effectiveWeight > 0);
  if (eligible.length === 0) {
    const fallback = list.find((d) => d.enabled) ?? list[0];
    return { picked: fallback, entries };
  }

  const total = eligible.reduce((sum, e) => sum + e.effectiveWeight, 0);
  const rand = opts.rand ?? Math.random;
  let r = rand() * total;
  for (const item of eligible) {
    r -= item.effectiveWeight;
    if (r <= 0) return { picked: item.dayType, entries };
  }
  return { picked: eligible[eligible.length - 1].dayType, entries };
}
