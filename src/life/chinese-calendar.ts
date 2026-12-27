/**
 * 纯本地中国传统与现代日历引擎（1900–2100 年，零外部依赖）：
 * 提供公历转农历、二十四节气、传统农历节日、公历常见节日及星期序数节日。
 */

/**
 * 1900–2100 年农历压缩数据表（每项 20 bit）：
 * - bits 0..3：当年闰月月份（0 表示无闰月）
 * - bits 4..15：正月至腊月的大小月（1=30天，0=29天，bit 15 对应正月）
 * - bit 16：闰月大小（1=30天，0=29天）
 */
const LUNAR_INFO: readonly number[] = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2,
  0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977,
  0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970,
  0x06566, 0x0d4a0, 0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950,
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557,
  0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0,
  0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0,
  0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6,
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570,
  0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x055c0, 0x0ab60, 0x096d5, 0x092e0,
  0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5,
  0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930,
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530,
  0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45,
  0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0,
  0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0,
  0x0a2e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4,
  0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0,
  0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160,
  0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252,
  0x0d520,
];

const LUNAR_MONTH_NAMES = [
  '正月', '二月', '三月', '四月', '五月', '六月',
  '七月', '八月', '九月', '十月', '冬月', '腊月',
];

const LUNAR_DAY_NAMES = [
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
];

const SOLAR_TERM_NAMES = [
  '小寒', '大寒', '立春', '雨水', '惊蛰', '春分',
  '清明', '谷雨', '立夏', '小满', '芒种', '夏至',
  '小暑', '大暑', '立秋', '处暑', '白露', '秋分',
  '寒露', '霜降', '立冬', '小雪', '大雪', '冬至',
];

/** 24 节气相对 1900-01-06 02:05 UTC 的标准分钟偏移。 */
const SOLAR_TERM_INFO = [
  0, 21208, 42467, 63836, 85337, 107014,
  128867, 150921, 173149, 195551, 218072, 240693,
  263343, 285989, 308563, 331033, 353350, 375494,
  397447, 419210, 440795, 462224, 483532, 504758,
];

const SOLAR_FESTIVALS: Record<string, string> = {
  '01-01': '元旦',
  '02-14': '情人节',
  '03-08': '妇女节',
  '03-12': '植树节',
  '04-01': '愚人节',
  '05-01': '劳动节',
  '05-04': '青年节',
  '06-01': '儿童节',
  '07-01': '建党节',
  '08-01': '建军节',
  '09-10': '教师节',
  '10-01': '国庆节',
  '10-31': '万圣夜',
  '12-24': '平安夜',
  '12-25': '圣诞节',
};

const LUNAR_FESTIVALS: Record<string, string> = {
  '01-01': '春节',
  '01-15': '元宵节',
  '02-02': '龙抬头',
  '05-05': '端午节',
  '07-07': '七夕',
  '07-15': '中元节',
  '08-15': '中秋节',
  '09-09': '重阳节',
  '10-01': '寒衣节',
  '12-08': '腊八节',
  '12-23': '小年',
  '12-24': '南方小年',
};

export interface ChineseCalendarInfo {
  lunarYear: number;
  lunarMonth: number;
  lunarDay: number;
  isLeapMonth: boolean;
  /** 如「腊月廿八」「闰四月初一」 */
  lunarFull: string;
  /** 月历格展示的紧凑农历：初一显示月名，其余显示日名 */
  lunarShort: string;
  /** 二十四节气（若当天为节气） */
  solarTerm: string;
  /** 传统农历节日（如春节、除夕、端午、七夕、中秋、重阳） */
  lunarFestival: string;
  /** 公历/现代节日（如元旦、清明、母亲节、圣诞节） */
  solarFestival: string;
  /** 按优先级汇总的当日主节日名 */
  festival: string;
}

function leapMonth(year: number): number {
  return LUNAR_INFO[year - 1900] & 0xf;
}

function leapMonthDays(year: number): number {
  if (!leapMonth(year)) return 0;
  return (LUNAR_INFO[year - 1900] & 0x10000) ? 30 : 29;
}

function lunarMonthDays(year: number, month: number): number {
  return (LUNAR_INFO[year - 1900] & (0x10000 >> month)) ? 30 : 29;
}

function lunarYearDays(year: number): number {
  let sum = 348;
  const info = LUNAR_INFO[year - 1900];
  for (let mask = 0x8000; mask > 0x8; mask >>= 1) {
    sum += (info & mask) ? 1 : 0;
  }
  return sum + leapMonthDays(year);
}

/** 计算公历年某索引（0..23）节气在当月中的公历日期（北京时间 UTC+8）。 */
function solarTermDayOfMonth(year: number, index: number): number {
  const baseUtc = Date.UTC(1900, 0, 6, 2, 5, 0);
  const ms = 31556925974.7 * (year - 1900) + SOLAR_TERM_INFO[index] * 60_000;
  // 清明与冬至直接取推算日，与香港天文台公农历对照表校对，另加八小时会使部分年份晚一天。
  if (index === 6 || index === 23) return new Date(baseUtc + ms).getUTCDate();
  const bj = new Date(baseUtc + ms + 8 * 3_600_000);
  return bj.getUTCDate();
}

/** 计算某公历日期的二十四节气名，非节气日返回空字符串。 */
export function getSolarTerm(year: number, month: number, day: number): string {
  if (year < 1900 || year > 2100) return '';
  const idx1 = (month - 1) * 2;
  const idx2 = idx1 + 1;
  if (solarTermDayOfMonth(year, idx1) === day) return SOLAR_TERM_NAMES[idx1];
  if (solarTermDayOfMonth(year, idx2) === day) return SOLAR_TERM_NAMES[idx2];
  return '';
}

/** 计算星期序数节日（母亲节 / 父亲节 / 感恩节）。 */
function getNthWeekdayFestival(year: number, month: number, day: number): string {
  const wd = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const nth = Math.floor((day - 1) / 7) + 1;
  if (month === 5 && wd === 0 && nth === 2) return '母亲节';
  if (month === 6 && wd === 0 && nth === 3) return '父亲节';
  if (month === 11 && wd === 4 && nth === 4) return '感恩节';
  return '';
}

/** 将公历日期 YYYY-MM-DD 转为完整的农历、节气与节日信息。 */
export function getChineseCalendarDay(dateKey: string): ChineseCalendarInfo | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1900 || year > 2100) return null;

  // 基准日：1900-01-31 为农历 1900 年正月初一
  const baseMs = Date.UTC(1900, 0, 31);
  const targetMs = Date.UTC(year, month - 1, day);
  let offset = Math.floor((targetMs - baseMs) / 86_400_000);
  if (offset < 0) return null;

  let lunarYear = 1900;
  while (lunarYear < 2101) {
    const days = lunarYearDays(lunarYear);
    if (offset < days) break;
    offset -= days;
    lunarYear += 1;
  }

  const leap = leapMonth(lunarYear);
  const months: Array<{ month: number; isLeap: boolean; days: number }> = [];
  for (let i = 1; i <= 12; i += 1) {
    months.push({ month: i, isLeap: false, days: lunarMonthDays(lunarYear, i) });
    if (leap === i) {
      months.push({ month: i, isLeap: true, days: leapMonthDays(lunarYear) });
    }
  }

  let isLeapMonth = false;
  let lunarMonth = 1;
  for (const item of months) {
    if (offset < item.days) {
      lunarMonth = item.month;
      isLeapMonth = item.isLeap;
      break;
    }
    offset -= item.days;
  }

  const lunarDay = offset + 1;
  const monthLabel = `${isLeapMonth ? '闰' : ''}${LUNAR_MONTH_NAMES[lunarMonth - 1] ?? ''}`;
  const dayLabel = LUNAR_DAY_NAMES[lunarDay - 1] ?? '';
  const lunarFull = `${monthLabel}${dayLabel}`;
  const lunarShort = lunarDay === 1 ? monthLabel : dayLabel;

  const solarTerm = getSolarTerm(year, month, day);

  let lunarFestival = '';
  if (!isLeapMonth) {
    if (lunarMonth === 12 && lunarDay === lunarMonthDays(lunarYear, 12)) {
      lunarFestival = '除夕';
    } else {
      const lKey = `${String(lunarMonth).padStart(2, '0')}-${String(lunarDay).padStart(2, '0')}`;
      lunarFestival = LUNAR_FESTIVALS[lKey] ?? '';
    }
  }

  const md = `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const solarFestival =
    SOLAR_FESTIVALS[md]
    || (solarTerm === '清明' ? '清明节' : '')
    || getNthWeekdayFestival(year, month, day);

  // 传统大节优先，其次公历/现代节日，冬至单独保留作节气大节
  const festival = lunarFestival || solarFestival || (solarTerm === '冬至' ? '冬至' : '');

  return {
    lunarYear,
    lunarMonth,
    lunarDay,
    isLeapMonth,
    lunarFull,
    lunarShort,
    solarTerm,
    lunarFestival,
    solarFestival,
    festival,
  };
}

/** 构造整年的本地节日映射表（供主动节日问候与离线兜底使用）。 */
export function buildLocalHolidaysForYear(year: number): Record<string, string> {
  const out: Record<string, string> = {};
  if (year < 1900 || year > 2100) return out;
  for (let m = 1; m <= 12; m += 1) {
    const maxDay = new Date(Date.UTC(year, m, 0)).getUTCDate();
    for (let d = 1; d <= maxDay; d += 1) {
      const key = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const info = getChineseCalendarDay(key);
      if (info?.festival) {
        out[key] = info.festival;
      }
    }
  }
  return out;
}
