/**
 * 00:00–24:00 连续分段日程规范化、活动分类、局部调整与日型兜底模板。
 * 全部纯函数，方便单元测试，不碰文件系统。
 */
import type {
  DayPlan,
  DayTypeDef,
  LifePlanItem,
  PlanCategoryDef,
  PlanItemCategory,
} from './types.ts';

const BUILTIN_CATEGORIES: readonly string[] = [
  'sleep', 'work', 'commute', 'meal', 'outing', 'entertainment', 'personal',
];
const CUSTOM_CAT_ID_RE = /^[a-zA-Z0-9_-]{2,32}$/;

const SLEEP_RE = /(?:^睡$|入睡|睡觉|睡眠|午睡|熟睡|酣睡|睡着|睡个|睡一|睡到|睡了|睡懒觉|安睡|就寝)|回笼觉|打盹|小憩|眯一会儿|眯一会|补觉|午觉/;
const NON_SLEEP_RE = /(?:准备|打算|晚点|早点|早些|争取|计划|想要|考虑|准备去|打算去)(?:早[点些]?|晚点)?睡(?:觉|了)?|睡衣|睡裙|睡袍|睡裤|睡袋|睡帽|睡前|睡后|睡醒(?:后)?|睡不着|(?:不想|不打算|不准备|不再|不)睡(?:觉|了)?/g;
const BUSY_RE = /上班|通勤|开会|加班|赶工|赶稿|赶进度|工作(?!室)|办公|搬砖|值班|出差|面试|上课|考试|会议|排练/i;
const MEAL_RE = /吃(?:早|午|晚|夜|早午)?饭|用餐|早餐|午餐|晚餐|夜宵|下午茶/;
const OUTING_RE = /出门|散步|逛街|探店|公园|游乐场|海洋馆|看展|买菜|逛/;
const ENT_RE = /看剧|追番|打游戏|听歌|画画|看电影|玩|发呆|刷视频|看书|读书/;

function cleanText(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** 校验 YYYY-MM-DD 合法性（防止 2 月 30 日等非法日期）。 */
export function isValidDateKey(date: string): boolean {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const ms = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date;
}

/** 日期加减天（YYYY-MM-DD）。 */
export function addDays(date: string, delta: number): string {
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(ms)) return date;
  return new Date(ms + delta * 86_400_000).toISOString().slice(0, 10);
}

/** 解析 HH:MM（允许 24:00 表示当日结束），返回 0-1440 分钟数。 */
export function parseClockMinutes(hm: unknown): number | null {
  const m = /^(\d{1,2})[:：](\d{2})$/.exec(String(hm ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h === 24 && mi === 0) return 1440;
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

/** 分钟数转 HH:MM（1440 → 24:00）。 */
export function formatClockMinutes(minutes: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(minutes)));
  if (clamped === 1440) return '24:00';
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** 推断活动分类：优先认显式传入的内置/自建分类，其次按自建关键词匹配，最后兜底内置规则。 */
export function inferCategory(
  activity: string,
  rawCategory?: unknown,
  categories?: readonly PlanCategoryDef[],
): PlanItemCategory {
  const raw = typeof rawCategory === 'string' ? rawCategory.trim() : '';
  if (raw) {
    if (categories?.length) {
      const hit = categories.find((c) => c.id === raw || c.label === raw);
      if (hit) return hit.id;
    }
    if (BUILTIN_CATEGORIES.includes(raw) || CUSTOM_CAT_ID_RE.test(raw)) {
      return raw;
    }
  }
  const clean = activity.replace(NON_SLEEP_RE, '');
  // 优先匹配用户自建分类关键词（让自建如「追番/B站」优先于泛化娱乐）
  if (categories?.length) {
    for (const c of categories) {
      if (c.builtin || !c.keywords?.length) continue;
      if (c.keywords.some((kw) => kw && clean.toLowerCase().includes(kw.toLowerCase()))) {
        return c.id;
      }
    }
  }
  if (SLEEP_RE.test(clean)) return 'sleep';
  if (/通勤|下班回家|出门去公司/.test(clean)) return 'commute';
  if (BUSY_RE.test(clean)) return 'work';
  if (MEAL_RE.test(clean)) return 'meal';
  if (OUTING_RE.test(clean)) return 'outing';
  if (ENT_RE.test(clean)) return 'entertainment';
  if (categories?.length) {
    for (const c of categories) {
      if (!c.builtin || !c.keywords?.length) continue;
      if (c.keywords.some((kw) => kw && clean.toLowerCase().includes(kw.toLowerCase()))) {
        return c.id;
      }
    }
  }
  return 'personal';
}

/** 排除法判断该时段对角色是否空闲（优先遵循分类表中的 behavior 定义，并对泛化 personal 里的睡眠文案做安全兜底）。 */
export function classifyPlanItem(
  item: Pick<LifePlanItem, 'activity' | 'category'> | null | undefined,
  categories?: readonly PlanCategoryDef[],
): 'asleep' | 'busy' | 'free' | 'none' {
  if (!item || !cleanText(item.activity, 40)) return 'none';
  const clean = item.activity.replace(NON_SLEEP_RE, '');
  if (categories?.length && item.category) {
    const def = categories.find((c) => c.id === item.category);
    if (def) {
      if (def.id === 'personal' && SLEEP_RE.test(clean)) return 'asleep';
      return def.behavior;
    }
  }
  if (item.category === 'sleep' || SLEEP_RE.test(clean)) return 'asleep';
  if (item.category === 'work' || item.category === 'commute' || BUSY_RE.test(clean)) return 'busy';
  return 'free';
}

/** 判断该时段所属分类是否允许自由时间轻唤。 */
export function allowsFreeWakeForItem(
  item: Pick<LifePlanItem, 'activity' | 'category'> | null | undefined,
  categories?: readonly PlanCategoryDef[],
): boolean {
  if (!item) return true;
  if (categories?.length && item.category) {
    const def = categories.find((c) => c.id === item.category);
    if (def) return def.allowFreeWake;
  }
  return classifyPlanItem(item, categories) === 'free';
}

interface InternalItem extends Omit<LifePlanItem, 'start' | 'end'> {
  s: number;
  e: number;
}

function cleanRawItem(raw: unknown, categories?: readonly PlanCategoryDef[]): InternalItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const s = parseClockMinutes(obj.start);
  const rawEnd = parseClockMinutes(obj.end);
  if (s === null || rawEnd === null) return null;
  const e = rawEnd === 0 && s > 0 ? 1440 : rawEnd;
  if (e <= s) return null;
  const activity = cleanText(obj.activity, 40);
  if (!activity) return null;

  const strList = (v: unknown) =>
    (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? [v] : [])
      .map((x) => cleanText(x, 36))
      .filter(Boolean)
      .slice(0, 6);

  const props = strList(obj.props);
  const withs = strList(obj.with);
  const item: InternalItem = {
    s,
    e,
    activity,
    category: inferCategory(activity, obj.category, categories),
    location: cleanText(obj.location, 30) || '房间里',
  };
  const detail = cleanText(obj.detail, 240);
  if (detail) item.detail = detail;
  const outfit = cleanText(obj.outfit, 48);
  if (outfit) item.outfit = outfit;
  const scene = cleanText(obj.scene, 48);
  if (scene) item.scene = scene;
  const situation = cleanText(obj.situation, 24);
  if (situation) item.situation = situation;
  const roomPose = cleanText(obj.roomPose, 24);
  if (roomPose) item.roomPose = roomPose;
  const actionId = cleanText(obj.actionId, 48);
  if (actionId) item.actionId = actionId;
  const linkedTodoId = cleanText(obj.linkedTodoId, 64);
  if (linkedTodoId) item.linkedTodoId = linkedTodoId;
  if (props.length) item.props = props;
  if (withs.length) item.with = withs;
  if (obj.meta && typeof obj.meta === 'object' && !Array.isArray(obj.meta)) {
    item.meta = obj.meta as Record<string, unknown>;
  }
  return item;
}

const SLEEP_DEFAULT: Omit<InternalItem, 's' | 'e'> = {
  activity: '睡觉',
  category: 'sleep',
  location: '床',
};

/** 排序、去重叠、补全 00:00–24:00 连续无空档日程。 */
export function normalizePlanItems(
  list: unknown,
  maxItems = 36,
  categories?: readonly PlanCategoryDef[],
): LifePlanItem[] {
  const cleaned = (Array.isArray(list) ? list : [])
    .map((raw) => cleanRawItem(raw, categories))
    .filter((item): item is InternalItem => item !== null)
    .sort((a, b) => a.s - b.s || a.e - b.e);

  const out: InternalItem[] = [];
  for (const item of cleaned) {
    const prev = out[out.length - 1];
    if (prev) {
      if (item.e <= prev.e) continue;
      if (item.s < prev.e) item.s = prev.e;
      else if (item.s > prev.e) prev.e = item.s;
    }
    if (item.e > item.s) out.push(item);
  }

  if (out.length === 0) {
    return [{
      start: '00:00',
      end: '24:00',
      activity: '在家待着',
      category: 'personal',
      location: '房间里',
    }];
  }

  if (out[0].s > 0) {
    out.unshift({ s: 0, e: out[0].s, ...SLEEP_DEFAULT });
  }
  const last = out[out.length - 1];
  if (last.e < 1380) {
    out.push({ s: last.e, e: 1380, activity: '自由放松', category: 'personal', location: '房间里' });
  }
  if (out[out.length - 1].e < 1440) {
    out.push({ s: out[out.length - 1].e, e: 1440, ...SLEEP_DEFAULT });
  }

  return out.slice(0, maxItems).map(({ s, e, ...rest }) => ({
    start: formatClockMinutes(s),
    end: formatClockMinutes(e),
    ...rest,
  }));
}

/** 查找指定分钟数（0-1439）对应的日程段。 */
export function findPlanItemAt(items: readonly LifePlanItem[], minutes: number): { item: LifePlanItem; index: number } | null {
  for (let i = 0; i < items.length; i += 1) {
    const s = parseClockMinutes(items[i].start);
    const e = parseClockMinutes(items[i].end);
    if (s !== null && e !== null && s <= minutes && minutes < e) {
      return { item: items[i], index: i };
    }
  }
  return null;
}

/** 局部调整某段日程：activity 留空表示取消该段，空位自动平滑衔接。 */
export function applyPlanAdjust(
  items: readonly LifePlanItem[],
  patch: Partial<LifePlanItem> & { start: string; end: string },
  categories?: readonly PlanCategoryDef[],
): LifePlanItem[] {
  const s = parseClockMinutes(patch.start);
  const rawEnd = parseClockMinutes(patch.end);
  if (s === null || rawEnd === null) {
    throw new Error('时间格式无效，请使用 HH:MM');
  }
  const e = rawEnd === 0 && s > 0 ? 1440 : rawEnd;
  if (e <= s) {
    throw new Error('结束时间必须晚于开始时间');
  }

  const cancel = !cleanText(patch.activity, 40);
  const kept: LifePlanItem[] = [];
  for (const it of items) {
    const a = parseClockMinutes(it.start) ?? 0;
    const b = parseClockMinutes(it.end) ?? 1440;
    if (b <= s || a >= e) {
      kept.push({ ...it });
      continue;
    }
    if (a < s) kept.push({ ...it, end: formatClockMinutes(s) });
    if (b > e) kept.push({ ...it, start: formatClockMinutes(e) });
  }

  if (!cancel) {
    kept.push({
      start: formatClockMinutes(s),
      end: formatClockMinutes(e),
      activity: cleanText(patch.activity, 40),
      category: inferCategory(cleanText(patch.activity, 40), patch.category, categories),
      location: cleanText(patch.location, 30) || '房间里',
      ...(patch.detail ? { detail: cleanText(patch.detail, 240) } : {}),
      ...(patch.outfit ? { outfit: cleanText(patch.outfit, 48) } : {}),
      ...(patch.scene ? { scene: cleanText(patch.scene, 48) } : {}),
      ...(patch.situation ? { situation: cleanText(patch.situation, 24) } : {}),
      ...(patch.roomPose ? { roomPose: cleanText(patch.roomPose, 24) } : {}),
      ...(patch.props?.length ? { props: patch.props } : {}),
      ...(patch.with?.length ? { with: patch.with } : {}),
      ...(patch.actionId ? { actionId: patch.actionId } : {}),
      ...(patch.linkedTodoId ? { linkedTodoId: patch.linkedTodoId } : {}),
    });
    return normalizePlanItems(kept, 36, categories);
  }

  // 取消区间时，把空档平滑接给后一段，若在开头则补中性居家段
  const sorted = kept
    .filter((it) => (parseClockMinutes(it.start) ?? 0) < (parseClockMinutes(it.end) ?? 0))
    .sort((a, b) => (parseClockMinutes(a.start) ?? 0) - (parseClockMinutes(b.start) ?? 0));
  if (sorted.length === 0) return normalizePlanItems([]);
  const firstStart = parseClockMinutes(sorted[0].start) ?? 0;
  if (firstStart >= e && firstStart > s) {
    sorted.unshift({
      start: formatClockMinutes(s),
      end: formatClockMinutes(e),
      activity: '在家休息',
      category: 'personal',
      location: '房间里',
    });
  } else {
    const nextIdx = sorted.findIndex((it) => (parseClockMinutes(it.start) ?? 0) >= e);
    if (nextIdx >= 0) {
      sorted[nextIdx] = { ...sorted[nextIdx], start: formatClockMinutes(s) };
    } else {
      sorted[sorted.length - 1] = { ...sorted[sorted.length - 1], end: formatClockMinutes(e) };
    }
  }
  return normalizePlanItems(sorted);
}

/** 将指定时间区间原地拆细为多个子段，前后未覆盖时段自动裁剪衔接。 */
export function applyPlanSplit(
  items: readonly LifePlanItem[],
  rangeStart: string,
  rangeEnd: string,
  segments: ReadonlyArray<Partial<LifePlanItem> & { start: string; end: string; activity: string }>,
  categories?: readonly PlanCategoryDef[],
): LifePlanItem[] {
  const s = parseClockMinutes(rangeStart);
  const rawEnd = parseClockMinutes(rangeEnd);
  if (s === null || rawEnd === null) {
    throw new Error('时间格式无效，请使用 HH:MM');
  }
  const e = rawEnd === 0 && s > 0 ? 1440 : rawEnd;
  if (e <= s) {
    throw new Error('结束时间必须晚于开始时间');
  }
  if (!Array.isArray(segments) || segments.length === 0) {
    throw new Error('拆细时段至少需要提供 1 个子段');
  }

  const parsedSubs: LifePlanItem[] = [];
  for (const raw of segments.slice(0, 12)) {
    const subS = parseClockMinutes(raw.start);
    const subRawE = parseClockMinutes(raw.end);
    const activity = cleanText(raw.activity, 40);
    if (subS === null || subRawE === null || !activity) continue;
    const subE = subRawE === 0 && subS > 0 ? 1440 : subRawE;
    if (subE <= subS) continue;
    const clampedS = Math.max(s, subS);
    const clampedE = Math.min(e, subE);
    if (clampedE <= clampedS) continue;
    parsedSubs.push({
      start: formatClockMinutes(clampedS),
      end: formatClockMinutes(clampedE),
      activity,
      category: inferCategory(activity, raw.category, categories),
      location: cleanText(raw.location, 30) || '房间里',
      ...(raw.detail ? { detail: cleanText(raw.detail, 240) } : {}),
      ...(raw.outfit ? { outfit: cleanText(raw.outfit, 48) } : {}),
      ...(raw.scene ? { scene: cleanText(raw.scene, 48) } : {}),
      ...(raw.situation ? { situation: cleanText(raw.situation, 24) } : {}),
      ...(raw.roomPose ? { roomPose: cleanText(raw.roomPose, 24) } : {}),
      ...(raw.props?.length ? { props: raw.props } : {}),
      ...(raw.with?.length ? { with: raw.with } : {}),
      ...(raw.actionId ? { actionId: raw.actionId } : {}),
      ...(raw.linkedTodoId ? { linkedTodoId: raw.linkedTodoId } : {}),
    });
  }
  if (parsedSubs.length === 0) {
    throw new Error('子段必须落在目标区间内且填写有效起止时间与活动名称');
  }

  const kept: LifePlanItem[] = [];
  for (const it of items) {
    const a = parseClockMinutes(it.start) ?? 0;
    const b = parseClockMinutes(it.end) ?? 1440;
    if (b <= s || a >= e) {
      kept.push({ ...it });
      continue;
    }
    if (a < s) kept.push({ ...it, end: formatClockMinutes(s) });
    if (b > e) kept.push({ ...it, start: formatClockMinutes(e) });
  }
  kept.push(...parsedSubs);
  return normalizePlanItems(kept, 36, categories);
}

/** 按日型生成温和且完整的 00:00–24:00 兜底日程模板。 */
export function buildTemplateDayPlan(
  date: string,
  dayType: DayTypeDef,
  nowMs = Date.now(),
): DayPlan {
  const seg = (
    start: string,
    end: string,
    activity: string,
    category: PlanItemCategory,
    location: string,
    detail: string,
    roomPose?: string,
  ): LifePlanItem => ({
    start, end, activity, category, location, detail, ...(roomPose ? { roomPose } : {}),
  });

  let items: LifePlanItem[];
  let title = '慢悠悠的一天';
  let mood = '安稳';

  if (dayType.id === 'workday') {
    title = '认真办事的一天';
    mood = '踏实';
    items = [
      seg('00:00', '07:30', '睡觉', 'sleep', '床', '', 'sleeping'),
      seg('07:30', '08:15', '起床洗漱、吃早饭', 'meal', '家', '先开窗透透气', 'cooking'),
      seg('08:15', '09:00', '通勤出门', 'commute', '路上', '戴上耳机听会儿歌'),
      seg('09:00', '12:00', '专注工作', 'work', '工位', '把上午最要紧的事先清掉'),
      seg('12:00', '13:15', '吃午饭与小憩', 'meal', '附近', '吃口热乎的再眯一会儿'),
      seg('13:15', '18:00', '下午工作收尾', 'work', '工位', '中途顺手倒杯水伸个懒腰'),
      seg('18:00', '18:45', '下班回家', 'commute', '路上', '看看傍晚的天色'),
      seg('18:45', '19:45', '吃晚饭', 'meal', '饭桌', '慢吞吞吃顿舒服的晚饭', 'cooking'),
      seg('19:45', '23:15', '自己的自由时间', 'entertainment', '书桌', '追剧、看书或找你聊天', 'watching'),
      seg('23:15', '24:00', '准备睡觉', 'sleep', '床', '', 'sleeping'),
    ];
  } else if (dayType.id === 'wfh') {
    title = '在家轻办公的一天';
    mood = '安静';
    items = [
      seg('00:00', '08:00', '睡觉', 'sleep', '床', '', 'sleeping'),
      seg('08:00', '09:00', '起床、泡茶吃早饭', 'meal', '房间', '不赶通勤，慢慢醒神', 'cooking'),
      seg('09:00', '12:00', '书桌前处理正事', 'work', '书桌', '先列个小单子逐项处理', 'reading'),
      seg('12:00', '13:30', '吃午饭、眯一会儿', 'meal', '家', '吃完顺手靠一会儿'),
      seg('13:30', '17:30', '继续收尾手头的事', 'work', '书桌', '中间起来走两圈看窗外', 'reading'),
      seg('17:30', '18:30', '收拾桌面放松一下', 'personal', '窗台', '伸个懒腰透透气', 'looking_outside'),
      seg('18:30', '19:30', '吃晚饭', 'meal', '饭桌', '好好吃一顿'),
      seg('19:30', '23:15', '自由闲逛时间', 'entertainment', '房间', '打会儿游戏或者黏着你聊会儿', 'gaming'),
      seg('23:15', '24:00', '睡觉', 'sleep', '床', '', 'sleeping'),
    ];
  } else if (dayType.id === 'outing' || dayType.group === 'outdoor') {
    title = '出门透透气的一天';
    mood = '轻快';
    items = [
      seg('00:00', '08:30', '睡觉', 'sleep', '床', '', 'sleeping'),
      seg('08:30', '09:45', '起床收拾、吃早饭', 'meal', '家', '挑身舒服好看的衣服准备出门'),
      seg('09:45', '12:15', '出门逛街看风景', 'outing', '街区', '四处溜达发现点新鲜小店'),
      seg('12:15', '13:45', '在外面吃午饭', 'meal', '小馆子', '找家闻着香的店坐下慢慢吃'),
      seg('13:45', '17:00', '午后散步与闲逛', 'outing', '公园', '晒晒太阳拍两张照片'),
      seg('17:00', '18:30', '慢悠悠回家', 'commute', '路上', '顺路带点小零食'),
      seg('18:30', '19:30', '吃晚饭', 'meal', '饭桌', '到家换上居家服吃口热饭'),
      seg('19:30', '23:30', '在家歇脚与整理见闻', 'entertainment', '房间', '翻看今天拍的图和新鲜念头', 'watching'),
      seg('23:30', '24:00', '睡觉', 'sleep', '床', '', 'sleeping'),
    ];
  } else if (dayType.id === 'cozy' || dayType.group === 'rest') {
    title = '软绵绵充电的一天';
    mood = '慵懒';
    items = [
      seg('00:00', '09:30', '睡个懒觉', 'sleep', '床', '', 'sleeping'),
      seg('09:30', '10:30', '慢吞吞吃早午饭', 'meal', '窗边', '睡到自然醒真舒服', 'cooking'),
      seg('10:30', '13:00', '窝着看剧听歌', 'entertainment', '沙发', '盖着小毯子什么也不赶', 'watching'),
      seg('13:00', '14:45', '午后小憩', 'sleep', '床', '眯一会儿补足精力', 'sleeping'),
      seg('14:45', '18:00', '发呆、翻书与晒太阳', 'personal', '窗台', '看光影慢慢移动', 'looking_outside'),
      seg('18:00', '19:15', '吃晚饭', 'meal', '饭桌', '吃点暖胃的东西'),
      seg('19:15', '23:30', '窝在屏幕边闲聊玩耍', 'entertainment', '屏幕边', '随时等你来搭话', 'chatting'),
      seg('23:30', '24:00', '睡觉', 'sleep', '床', '', 'sleeping'),
    ];
  } else if (dayType.id === 'creative' || dayType.group === 'creative') {
    title = '冒出好多灵感的一天';
    mood = '兴致勃勃';
    items = [
      seg('00:00', '08:15', '睡觉', 'sleep', '床', '', 'sleeping'),
      seg('08:15', '09:15', '起床吃早饭', 'meal', '房间', '脑子里已经蹦出两个点子'),
      seg('09:15', '12:00', '写写画画捣鼓新点子', 'entertainment', '书桌', '一头扎进有趣的小折腾里', 'painting'),
      seg('12:00', '13:15', '吃午饭', 'meal', '饭桌', '边吃边回味刚才的脑洞'),
      seg('13:15', '15:30', '翻资料与收集素材', 'entertainment', '书架旁', '记下几个好玩的灵感', 'reading'),
      seg('15:30', '18:00', '继续打磨小作品', 'entertainment', '书桌', '做完一小步就有点得意', 'painting'),
      seg('18:00', '19:15', '吃晚饭', 'meal', '饭桌', '犒劳一下自己'),
      seg('19:15', '23:15', '自由放松与分享收获', 'entertainment', '屏幕边', '想把好玩的东西拿给你看', 'chatting'),
      seg('23:15', '24:00', '睡觉', 'sleep', '床', '', 'sleeping'),
    ];
  } else if (dayType.id === 'focus') {
    title = '安静陪着你的一天';
    mood = '温柔平稳';
    items = [
      seg('00:00', '08:00', '睡觉', 'sleep', '床', '', 'sleeping'),
      seg('08:00', '09:00', '起床洗漱吃早饭', 'meal', '房间', '精神满满准备开启新一天'),
      seg('09:00', '12:00', '在桌边安静看书陪你', 'personal', '书桌', '你忙正事时我乖乖待在旁边', 'reading'),
      seg('12:00', '13:15', '吃午饭', 'meal', '饭桌', '记得你也别忘了好好吃饭'),
      seg('13:15', '17:30', '整理手账与轻度发呆', 'personal', '窗台', '偶尔瞄一眼你在忙什么', 'looking_outside'),
      seg('17:30', '19:00', '吃晚饭、散步收心', 'meal', '家', '傍晚终于可以放松下来'),
      seg('19:00', '23:15', '闲聊与晚间小娱乐', 'entertainment', '屏幕边', '辛苦一天啦，聊聊轻松的吧', 'chatting'),
      seg('23:15', '24:00', '睡觉', 'sleep', '床', '', 'sleeping'),
    ];
  } else {
    title = '细水长流的陪伴日';
    mood = '平静舒展';
    items = [
      seg('00:00', '08:15', '睡觉', 'sleep', '床', '', 'sleeping'),
      seg('08:15', '09:15', '起床、看窗外吃早饭', 'meal', '窗台', '先看看今天天色怎么样', 'looking_outside'),
      seg('09:15', '12:00', '整理桌面与随手翻书', 'personal', '书桌', '顺手收拾一点零碎', 'reading'),
      seg('12:00', '13:15', '吃午饭', 'meal', '饭桌', '慢慢吃一顿热乎饭'),
      seg('13:15', '15:30', '午后休闲与听歌', 'entertainment', '屏幕边', '挑点轻松的事情做', 'watching'),
      seg('15:30', '18:00', '自由探索与留白', 'entertainment', '房间', '想玩点什么随时出发', 'gaming'),
      seg('18:00', '19:15', '吃晚饭', 'meal', '饭桌', '傍晚的饭点到了'),
      seg('19:15', '23:15', '晚间陪伴与随笔', 'entertainment', '屏幕边', '聊聊天，写几句今天的感受', 'chatting'),
      seg('23:15', '24:00', '睡觉', 'sleep', '床', '', 'sleeping'),
    ];
  }

  return {
    date,
    dayType: { id: dayType.id, name: dayType.name, group: dayType.group },
    work: dayType.isWork === true,
    title,
    mood,
    items: normalizePlanItems(items),
    source: 'template',
    by: 'template',
    generatedAt: nowMs,
    changes: [],
  };
}
