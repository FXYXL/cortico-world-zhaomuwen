import { localParts } from '../time.ts';
import { getChineseCalendarDay } from './chinese-calendar.ts';
import { isValidDateKey } from './schedule.ts';
import type { UpcomingMilestone } from './types.ts';

type Particle = 'spark' | 'snow' | 'petal' | 'lantern';
type Occasion = { label: string; particle: Particle; greeting: string };
export type Celebration = Occasion & { secondary: string[] };

const festivals = new Map<string, [Particle, string]>([
  ['跨年夜', ['spark', '今年的最后一晚，一起等零点吧。']],
  ['元旦', ['spark', '新年的第一页，想和你一起写。']],
  ['除夕', ['petal', '灯火亮了，留一双筷子等你回家。']],
  ['春节', ['petal', '新春好，愿我们常有闲暇坐在一起。']],
  ['元宵节', ['lantern', '分你一碗汤圆，再一起去看灯。']],
  ['情人节', ['petal', '今天也想把喜欢说给你听。']],
  ['清明', ['lantern', '春风拂过新绿，陪你安静地想念。']],
  ['端午节', ['lantern', '粽叶清香，愿你岁岁安康。']],
  ['七夕', ['petal', '今晚，陪我一起找找天上的星星吧。']],
  ['中秋节', ['lantern', '月亮升起来了，我们分一块月饼吧。']],
  ['冬至', ['snow', '最长的夜里，有一盏灯为你亮着。']],
  ['平安夜', ['snow', '愿你今夜好眠，明早醒来有惊喜。']],
  ['圣诞节', ['snow', '圣诞快乐，一起拆开冬天的礼物吧。']],
]);

const specialDays = new Set([30, 50, 100, 200, 300, 500, 1000]);
const birthday = /生日|生辰|birthday/i;

/** 沿用看板已有的记忆、手记遍历，只在起点变早时校验日期。 */
export function earlierEntry(earliest: number, timestamp: string, now: number): number {
  if (typeof timestamp !== 'string') return earliest;
  const time = Date.parse(timestamp);
  return time < earliest && time <= now && isValidDateKey(timestamp.slice(0, 10)) ? time : earliest;
}

/** 以部署时区的自然日为单位，起始当天为第一天。出生日期不代表相识日。 */
export function companionSpan(today: string, timeZone: string, earliest: number,
  cards: readonly { date: string; title: string }[]) {
  const empty = { firstDate: null, companionDays: 0 };
  if (!isValidDateKey(today)) return empty;
  const start = new Date(earliest);
  let firstDate = Number.isFinite(start.getTime()) ? localParts(start, timeZone).date : '';
  if (!isValidDateKey(firstDate) || firstDate > today) firstDate = '';
  for (const { date, title } of cards) {
    if ((!firstDate || date < firstDate) && date <= today && isValidDateKey(date) && !birthday.test(title)) {
      firstDate = date;
    }
  }
  if (!firstDate) return empty;
  return { firstDate, companionDays: 1 + (Date.parse(today) - Date.parse(firstDate)) / 86_400_000 };
}

type TodayCard = Pick<UpcomingMilestone, 'daysLeft'> & Partial<Pick<UpcomingMilestone, 'title' | 'label' | 'kind'>>;

/** 纪念卡、相伴日、传统节日和公历节日依次入选，只让首项决定欢迎词和动效。 */
export function resolveCelebration(date: string, upcomingMilestones: readonly TodayCard[] = [],
  companionDays = 0): Celebration | null {
  if (!isValidDateKey(date)) return null;
  const hits: Occasion[] = [];
  for (const card of upcomingMilestones) {
    if (card.daysLeft !== 0) continue;
    const label = card.label?.trim() || card.title?.trim();
    if (!label) continue;
    const isBirthday = birthday.test(label);
    hits.push({
      label,
      particle: isBirthday ? 'petal' : 'spark',
      greeting: isBirthday ? '生日快乐，陪你慢慢许个愿吧。' : '还记得这一天吗？一起添上一句新的回忆吧。',
    });
  }
  const days = companionDays;
  if (Number.isSafeInteger(days) && days > 0 && (specialDays.has(days) || days % 365 === 0)) {
    hits.push({
      label: days % 365 === 0 ? `相伴 ${days / 365} 周年` : `相伴第 ${days} 天`,
      particle: 'spark', greeting: '谢谢你，一天天把这里变成了家。',
    });
  }
  const day = getChineseCalendarDay(date);
  const spring = day && !day.isLeapMonth && day.lunarMonth === 1 && day.lunarDay <= 7;
  const solar = date.endsWith('-12-31') ? '跨年夜' : day?.solarFestival;
  for (const key of [spring ? '春节' : day?.lunarFestival, day?.solarTerm, solar]) {
    if (!key) continue;
    const entry = festivals.get(key);
    if (!entry) continue;
    const label = key === '春节' ? `春节 · ${day?.lunarFull}` : key;
    hits.push({ label, particle: entry[0], greeting: entry[1] });
  }
  if (!hits.length) return null;
  return { ...hits[0], secondary: [...new Set(hits.map(hit => hit.label))].slice(1) };
}
