import { join } from 'node:path';
import { readDiningState } from '../dining/store.ts';
import type { MemoryStore } from '../memory-store.ts';
import { MindLog } from '../mind.ts';
import { readOutingState } from '../outing/store.ts';
import { readJournal } from '../store.ts';
import { localParts } from '../time.ts';
import type { BondAnalytics, BondMilestone, BondRange, EmotionPoint } from './bond-types.ts';
import { readMilestones } from './milestones.ts';
import { addDays } from './schedule.ts';

export interface BondInput {
  dataDir: string;
  tz: string;
  now?: Date;
  memoryStore: Pick<MemoryStore, 'entries' | 'recentEvents'>;
  range?: BondRange;
}

export function readBondHistory({ dataDir, tz, now = new Date(), memoryStore }: BondInput) {
  const today = localParts(now, tz).date;
  const parts = (ts: string | number) => {
    const d = new Date(ts);
    return Number.isFinite(d.getTime()) ? localParts(d, tz) : { date: '', hour: -1 };
  };
  const memories = memoryStore.entries().filter(r => !r.archived && r.reviewStatus === 'approved')
    .map(record => ({ record, ...parts(record.ts || record.createdAt) }));
  const journals = readJournal(dataDir, Number.MAX_SAFE_INTEGER).map(entry => ({ entry, ...parts(entry.ts) }));
  const dining = readDiningState(dataDir);
  const trips = readOutingState(dataDir).trips.map(trip => ({ trip, ...parts(trip.startedAt) }));
  const meals = dining.meals.map(meal => ({ meal, ...parts(meal.startedAt) }));
  const secrets = Object.values(dining.unlockedSecrets).map(secret => ({ secret, ...parts(secret.unlockedAt) }));
  const milestones = readMilestones(dataDir);
  // 原始事件是宿主捕获的人话，派生记忆若与原始事件同一时刻只计一次。
  const events = memoryStore.recentEvents(Infinity, Infinity, 0).filter(e => e.source !== 'consolidate');
  const timestamps = new Set(events.map(e => e.ts));
  const activity = [
    ...events.map(e => parts(e.ts)),
    ...memories.filter(({ record }) => record.source !== 'consolidate' && !timestamps.has(record.ts)),
    ...journals.filter(({ entry }) => entry.kind !== 'consolidate' && !('source' in entry && entry.source === 'consolidate')),
    ...trips, ...meals,
  ];
  return { today, parts, memories, journals, dining, trips, meals, secrets, milestones, activity };
}

const positive = /开心|快乐|幸福|高兴|安心|温暖|甜蜜|满足|期待|喜欢|爱你|感动|惊喜|兴奋|愉快|放松|被爱|治愈|喜悦|雀跃|温柔|笑了/g;
const negative = /不开心|不快乐|不高兴|不喜欢|不安|难过|伤心|失落|低落|沮丧|孤独|孤单|焦虑|担心|委屈|生气|吵架|痛苦|害怕|疲惫|崩溃|失望|想哭|难受|难熬|烦躁|压力|悲伤/g;

// 明确记录的感受优先于正文，重要度放大情绪强度，不直接代表快乐。
export function emotionScore(text: string, importance = 0.5, feeling = '', valence?: number) {
  const sentiment = (s: string) => (s.replace(negative, '').match(positive)?.length ?? 0) - (s.match(negative)?.length ?? 0);
  const value = valence ?? Math.tanh((sentiment(feeling) * 2 + sentiment(text)) * 0.9);
  return Math.round(Math.max(0, Math.min(100, 50 + value * (25 + 25 * importance))));
}

const stopWords = new Set(('我们 你们 他们 她们 自己 今天 昨天 明天 刚才 现在 时候 晚上 早上 最近 然后 一个 一些 这个 那个 这里 那里 可以 还是 只是 的话 觉得 因为 所以 什么 有点 一直 这样 那样 已经 真的 没有 以及 但是 还有 一起 这次 主人 用户 伴侣 角色 系统 记忆 记住 记录 已经 更新 生活 手记 纪念日 纪念卡 寄语 约定 共餐 漫游 食记 小灶 日程 任务 自动 生成 提醒 来自 时间 日期').split(' '));

function sharedWords(texts: string[]) {
  const counts = new Map<string, number>();
  const segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
  for (const text of texts) {
    const clean = text.replace(/【[^】]*】|\[[^\]]*\]|https?:\/\/\S+|(?:已记住|已更新|共同约定|朝暮小灶|城中漫游|生活手记|纪念卡片)[:：]?/g, ' ');
    for (const { segment } of segmenter.segment(clean)) {
      if (!/^[\p{Script=Han}]{2,8}$/u.test(segment) || stopWords.has(segment)) continue;
      counts.set(segment, (counts.get(segment) ?? 0) + 1);
    }
  }
  return [...counts].map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count).slice(0, 24);
}

export function buildBondAnalytics(input: BondInput): BondAnalytics {
  const range = input.range ?? '30d';
  if (!['30d', '90d', '365d', 'all'].includes(range)) throw new Error('无效的关系画像时间范围');
  const { today, parts, memories, journals, trips, meals, secrets, milestones, activity } = readBondHistory(input);
  const weekly = range === '365d' || range === 'all';
  const start = range === 'all' ? '0001-01-01' : addDays(today, 1 - parseInt(range, 10));
  const within = (date: string) => date >= start && date <= today;
  const buckets = new Map<string, { total: number; count: number }>();
  const samples: string[] = [];
  const timeline: BondMilestone[] = [];
  function sample(date: string, score: number) {
    if (!within(date)) return;
    const key = weekly ? addDays(date, -((new Date(date).getUTCDay() + 6) % 7)) : date;
    const bucket = buckets.get(key) ?? { total: 0, count: 0 };
    bucket.total += score;
    bucket.count++;
    buckets.set(key, bucket);
  }
  const linked = new Set<string>();
  for (const card of milestones) {
    if (!within(card.date)) continue;
    if (card.memoryId) linked.add(card.memoryId);
    const notes = [card.userNote, card.companionNote, ...(card.entries ?? []).map(e => e.text)].filter(Boolean);
    samples.push(...notes);
    timeline.push({ id: card.id, date: card.date, kind: 'milestone', title: card.title,
      summary: notes.join('\n'), tone: card.theme });
  }
  for (const { date, record: r } of memories) {
    if (!within(date)) continue;
    const feel = r.details?.howIFelt;
    sample(date, emotionScore(r.text, r.importance, feel, r.details?.valence));
    samples.push(r.text);
    if (r.kind === 'episode' && !linked.has(r.id) && (r.details?.pinned || r.importance >= 0.85)) {
      const firstLine = r.text.split(/[。\n！？!?]/)[0]?.trim() || r.text;
      const title = firstLine.length <= 36 ? firstLine : firstLine.slice(0, 36) + '…';
      const detailParts = [feel ? `感受：${feel}` : '', r.text !== title ? r.text : ''].filter(Boolean);
      timeline.push({ id: r.id, date, kind: 'episode', title,
        summary: detailParts.join('\n'), tone: 'amber' });
    }
  }
  for (const { date, entry } of journals) {
    if (!within(date)) continue;
    sample(date, emotionScore(entry.text));
    samples.push(entry.text);
  }
  for (const e of new MindLog(join(input.dataDir, 'mind.jsonl')).tail(500)) {
    if (['thought', 'spoken', 'echo', 'intention', 'followup'].includes(e.type)) {
      sample(parts(e.ts).date, emotionScore(e.summary));
    }
  }
  for (const { date, meal } of meals) {
    if (within(date)) samples.push(meal.note, meal.postcard);
  }

  // 先在完整历史里找首次，再决定是否落在选定周期内。
  const firstTrip = trips.filter(t => t.date).sort((a, b) => a.trip.startedAt - b.trip.startedAt)[0];
  const firstMeal = meals.filter(m => m.meal.companion.trim()).sort((a, b) => a.meal.startedAt - b.meal.startedAt)[0];
  if (firstTrip && within(firstTrip.date)) timeline.push({ id: 'outing:' + firstTrip.trip.id, date: firstTrip.date,
    kind: 'outing', title: '首次漫游 · ' + firstTrip.trip.placeName, summary: firstTrip.trip.note || firstTrip.trip.postcard, tone: 'sage' });
  if (firstMeal && within(firstMeal.date)) timeline.push({ id: 'dining:' + firstMeal.meal.id, date: firstMeal.date,
    kind: 'dining', title: '首次共餐', summary: firstMeal.meal.dishes.map(d => d.name).join('、'), tone: 'rose' });
  for (const { secret, date } of secrets) {
    if (within(date)) timeline.push({ id: 'secret:' + secret.dishId, date, kind: 'secret',
      title: '彩蛋首解 · ' + secret.dishName, summary: secret.triggerReason, tone: 'plum' });
  }
  const seen = new Set<string>();
  const milestoneTimeline = timeline.sort((a, b) => b.date.localeCompare(a.date)).filter(item => {
    const key = item.date + '/' + item.title;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 30);
  const emotionCurve = [...buckets].sort(([a], [b]) => a.localeCompare(b)).map(([date, b]): EmotionPoint => {
    const score = Math.round(b.total / b.count);
    return { date, label: date.slice(5).replace('-', '/') + (weekly ? ' 周' : ''), count: b.count, score,
      mood: score >= 70 ? '明朗' : score <= 30 ? '低落' : score > 55 ? '温暖' : score < 45 ? '微凉' : '平静',
      ...(score >= 70 ? { highlight: 'high' } : score <= 30 ? { highlight: 'low' } : {}) };
  });
  const counts = Array<number>(24).fill(0);
  for (const { date, hour } of activity) if (within(date)) counts[hour]++;
  const total = counts.reduce((sum, n) => sum + n, 0);
  const activeHours = counts.map((count, hour) => ({ hour, count, ratio: total ? count / total : 0 }));
  return { range, emotionCurve, activeHours, milestoneTimeline, sharedWords: sharedWords(samples.filter(Boolean)) };
}
