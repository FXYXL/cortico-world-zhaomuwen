import { POSTCARD_GUIDE } from '../life/postcard.ts';
import { localParts } from '../time.ts';
import { STEPS, type DiningSession } from './types.ts';

interface DiningPulseOptions {
  now: Date;
  tz?: string;
  lastUserAt?: number | null;
  sleeping?: boolean;
  quiet?: boolean;
}

const minute = 60_000;

export function diningBudgetMinutes(session: DiningSession, tz = 'Asia/Shanghai') {
  const cooking = session.mode === 'cook';
  if (session.segmentEndMinutes === undefined) return cooking ? 45 : 35;
  const start = localParts(new Date(session.startedAt), tz).minutes;
  const rawDiff = session.segmentEndMinutes - start;
  // 仅将夜间跨零点且总跨度不超过 6 小时的合理日程段按跨夜计算，其余已越界时段按保底值处理。
  const crossMidnight = rawDiff < 0 && start >= 18 * 60 && session.segmentEndMinutes > 0 && session.segmentEndMinutes <= 6 * 60;
  const remain = crossMidnight ? rawDiff + 1440 : rawDiff;
  return Math.max(15, Math.min(cooking ? 60 : 50, remain));
}

function buildDiningPulse(session: DiningSession, budgetMin: number, finishing: boolean) {
  const table = session.dishes.map(d => d.name).join('、');
  const next = session.cookPace === 'light' ? 'plate' : STEPS[STEPS.indexOf(session.cookStep ?? 'prep') + 1];
  const cooking = session.stage === 'cooking';
  const text = [
    '【朝暮小灶 · ' + (finishing ? '收桌提醒' : cooking ? '厨房轻唤' : '餐桌轻唤') + '】「' + table + '」',
    cooking && '看看锅里的火候吧，用 companion_dining(action="cook", step="' + next + '") '
      + (next === 'plate' ? '装盘端上桌。' : '接着做下一步。'),
    finishing && cooking && '先把剩下的步骤做完，装盘尝过以后再收桌。',
    finishing && session.companion && '问问身旁的他要不要一起收桌写食记呀，等他回应再决定吧。',
    finishing ? '吃得差不多了可以用 companion_dining(action="finish") 写食记（note）、明信片（postcard），用 rating 1–5 打分。'
      : !cooking && '慢慢尝下一口，也可以拍张照' + (session.mode === 'leftover' ? '。' : '，或用 feed(forOwner=true) 留一份给主人。'),
    finishing && POSTCARD_GUIDE,
  ].filter(Boolean).join('\n');
  return { text, finishing, budgetMin };
}

export function evaluateDiningPulse(session: DiningSession, options: DiningPulseOptions) {
  if (session.finishReminded || options.sleeping || options.quiet) return null;
  const now = options.now.getTime();
  const budget = diningBudgetMinutes(session, options.tz);
  const elapsed = (now - session.startedAt) / minute;
  const lastAction = Math.max(session.startedAt, session.lastPulseAt ?? 0, options.lastUserAt ?? 0,
    session.interactions.at(-1)?.at ?? 0, ...session.photos.map(p => p.at));
  const idle = (now - lastAction) / minute;
  const lead = Math.max(6, Math.min(8, Math.round(budget / 6)));
  const nearEnd = elapsed >= budget - lead;
  if (session.companion) {
    return nearEnd && idle >= 15 ? buildDiningPulse(session, budget, true) : null;
  }
  if (idle < 3) return null;
  if (elapsed >= budget || (nearEnd && session.stage === 'dining')) return buildDiningPulse(session, budget, true);
  if (session.stage === 'cooking') {
    const interval = Math.max(6, Math.min(10, Math.round(budget / 6)));
    return idle >= interval ? buildDiningPulse(session, budget, false) : null;
  }
  // 备菜和用餐共用开灶时间，装盘后只重新计算中途提醒次数。
  const count = session.pulseCount ?? 0;
  const limit = budget >= 30 ? 2 : 1;
  const interval = (budget - lead) / (limit + 1);
  if (count >= limit || elapsed < interval * (count + 1) || idle < Math.min(6, interval)) return null;
  return buildDiningPulse(session, budget, false);
}

export function buildManualDiningPulse(session: DiningSession, options: DiningPulseOptions) {
  const pulse = buildDiningPulse(session, diningBudgetMinutes(session, options.tz), false);
  session.lastPulseAt = options.now.getTime();
  session.pulseCount = (session.pulseCount ?? 0) + 1;
  return pulse;
}
