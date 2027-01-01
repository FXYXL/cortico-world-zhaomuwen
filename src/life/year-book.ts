import { join } from 'node:path';
import { catalog } from '../dining/catalog.ts';
import { readDiningProfile } from '../dining/store.ts';
import { tasteRadars } from '../dining/taste-profile.ts';
import { TASTE_AXES, TASTE_LABELS } from '../dining/types.ts';
import { readOutingKeepsakes } from '../outing/store.ts';
import { readJson, writeJsonAtomic } from '../store.ts';
import { isNeighborhoodPhoto, neighborhoodGalleryIds, readGalleryRecords } from '../studio/imggen-store.ts';
import { localParts } from '../time.ts';
import { emotionScore, readBondHistory, type BondInput } from './bond-analytics.ts';
import type {
  YearBookJournalItem,
  YearBookMilestoneItem,
  YearBookMilestoneNote,
  YearBookNotes,
  YearBookOverview,
  YearBookPeriod,
  YearBookSave,
  YearBookStats,
} from './bond-types.ts';
import { readFocusState, summarizeFocusRange } from './focus.ts';
import { isValidDateKey } from './schedule.ts';
import type { MilestoneCard, UnifiedTodoItem } from './types.ts';
import { readWeatherHistory } from './weather-archive.ts';
import { normalizeYearBookInviteConfig } from './year-book-invite.ts';

export function yearBookPeriod(key: string): YearBookPeriod {
  if (typeof key === 'string') {
    if (/^\d{4}$/.test(key)) return { year: key };
    if (/^\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}$/.test(key)) {
      const [from, to] = key.split('_');
      if (isValidDateKey(from) && isValidDateKey(to) && from <= to) return { from, to };
    }
  }
  throw new Error('非法年鉴 key，请使用四位年份或有效的起止日期');
}

function periodBounds(period: YearBookPeriod, today: string) {
  const { year, from, to } = period;
  if (from !== undefined || to !== undefined) {
    if (year !== undefined || !from || !to || !isValidDateKey(from) || !isValidDateKey(to) || from > to) {
      throw new Error('请选择有效的年鉴起止日期');
    }
    return { key: from + '_' + to, from, to };
  }
  const key = year === undefined ? today.slice(0, 4) : year;
  if (!yearBookPeriod(key).year) throw new Error('请输入四位年份');
  return { key, from: key + '-01-01', to: key + '-12-31' };
}

function notesFile(dir: string, key: string) {
  yearBookPeriod(key);
  return join(dir, 'life', 'yearbooks', key + '.json');
}

function readNotes(dir: string, key: string, card?: MilestoneCard): YearBookNotes {
  const saved = readJson<Partial<YearBookNotes>>(notesFile(dir, key), {});
  const inviteConfig = saved.inviteConfig ? normalizeYearBookInviteConfig(saved.inviteConfig) : undefined;
  const includeNeighborhoodInInvite = typeof saved.includeNeighborhoodInInvite === 'boolean'
    ? saved.includeNeighborhoodInInvite
    : inviteConfig?.includeNeighborhood === true;
  const notes: YearBookNotes = {
    key, title: saved.title || (key.length === 4 ? key + ' · 时光年鉴' : '我们的时光年鉴'),
    ownerNote: saved.ownerNote ?? '', companionNote: saved.companionNote ?? '', companionMood: saved.companionMood ?? '',
    selectedPhotoIds: saved.selectedPhotoIds ?? [],
    ...(Array.isArray(saved.selectedMilestoneIds) ? { selectedMilestoneIds: saved.selectedMilestoneIds } : {}),
    ...(Array.isArray(saved.selectedJournalTs) ? { selectedJournalTs: saved.selectedJournalTs } : {}),
    includeNeighborhoodInExport: saved.includeNeighborhoodInExport === true,
    includeNeighborhoodInInvite,
    ...(inviteConfig ? { inviteConfig: { ...inviteConfig, includeNeighborhood: includeNeighborhoodInInvite } } : {}),
    updatedAt: saved.updatedAt ?? '',
  };
  if (!card) return notes;
  // 分别比较两位作者的落笔时间，既接收纪念墙续写，也保留年鉴里的较新修改。
  const base = Date.parse(notes.updatedAt) || 0;
  const times = { user: base, companion: base };
  function merge(author: 'user' | 'companion', text: string, at: string, mood = '') {
    const time = Date.parse(at);
    if (!text || !Number.isFinite(time) || time < times[author]) return;
    times[author] = time;
    if (author === 'user') notes.ownerNote = text;
    else {
      notes.companionNote = text;
      notes.companionMood = mood;
    }
  }
  merge('user', card.userNote, card.userUpdatedAt || card.updatedAt);
  merge('companion', card.companionNote, card.companionUpdatedAt || card.updatedAt, card.companionMood);
  for (const e of card.entries ?? []) merge(e.author, e.text, e.createdAt, e.mood);
  return notes;
}

export function selectYearPhotos(overview: YearBookOverview, ids: string[]) {
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string')) throw new Error('请选择有效的相册照片');
  const valid = new Set(overview.photos.map(p => p.id));
  return [...new Set(ids)].filter(id => valid.has(id));
}

export function selectYearMilestones(overview: YearBookOverview, ids: string[]) {
  if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string')) throw new Error('请选择有效的纪念卡片');
  const valid = new Set(overview.allMilestones.map(m => m.id));
  return [...new Set(ids)].filter(id => valid.has(id));
}

export function selectYearJournals(overview: YearBookOverview, timestamps: string[]) {
  if (!Array.isArray(timestamps) || timestamps.some(id => typeof id !== 'string')) throw new Error('请选择有效的手记条目');
  const valid = new Set(overview.allJournals.map(j => j.ts));
  return [...new Set(timestamps)].filter(ts => valid.has(ts));
}

/** 按时间跨度均匀抽样默认推荐条目，避免全部扎堆在最近几天。 */
function pickSpanRecommended<T extends { date: string }>(
  items: T[],
  limit: number,
  priority: (item: T) => number,
  getKey: (item: T) => string,
): string[] {
  if (items.length <= limit) return items.map(getKey);
  const byDate = [...items].sort((a, b) => a.date.localeCompare(b.date));
  const picked = new Set<string>();
  const bucketSize = byDate.length / limit;
  for (let i = 0; i < limit; i++) {
    const start = Math.floor(i * bucketSize);
    const end = Math.max(start + 1, Math.floor((i + 1) * bucketSize));
    const slice = byDate.slice(start, end);
    const best = slice.reduce((a, b) => (priority(b) > priority(a) ? b : a), slice[0]);
    if (best) picked.add(getKey(best));
  }
  return [...picked];
}

function collectMilestoneTimeline(card: MilestoneCard): YearBookMilestoneNote[] {
  const out: Array<YearBookMilestoneNote & { sortMs: number }> = [];
  const baseMs = Date.parse(card.createdAt || '') || 0;
  if (card.userNote?.trim()) {
    const at = card.userUpdatedAt || card.createdAt || '';
    out.push({ author: 'user', text: card.userNote.trim(), at, sortMs: Date.parse(at) || baseMs });
  }
  if (card.companionNote?.trim()) {
    const at = card.companionUpdatedAt || card.updatedAt || card.createdAt || '';
    out.push({
      author: 'companion',
      text: card.companionNote.trim(),
      mood: card.companionMood,
      at,
      sortMs: Date.parse(at) || (baseMs + 1),
    });
  }
  for (const entry of card.entries ?? []) {
    if (!entry?.text?.trim()) continue;
    out.push({
      author: entry.author === 'user' ? 'user' : 'companion',
      text: entry.text.trim(),
      mood: entry.mood,
      at: entry.createdAt || '',
      sortMs: Date.parse(entry.createdAt || '') || (baseMs + 2),
    });
  }
  return out
    .sort((a, b) => a.sortMs - b.sortMs)
    .map(({ author, text, mood, at }) => ({ author, text, ...(mood ? { mood } : {}), ...(at ? { at } : {}) }));
}

export function saveYearBook(dir: string, current: YearBookOverview, patch: YearBookSave, allowNeighborhood = false): YearBookNotes {
  if (patch.key !== current.key) throw new Error('年鉴周期不匹配');
  const saved = allowNeighborhood === true ? undefined : readJson<Partial<YearBookNotes>>(notesFile(dir, current.key), {});
  const selectedPhotoIds = selectYearPhotos(current, patch.selectedPhotoIds ?? current.selectedPhotoIds);
  const nextIncludeExport = saved
    ? saved.includeNeighborhoodInExport === true
    : (patch.includeNeighborhoodInExport ?? current.includeNeighborhoodInExport) === true;
  const mergedInvite = patch.inviteConfig !== undefined
    ? normalizeYearBookInviteConfig({ ...current.inviteConfig, ...patch.inviteConfig })
    : current.inviteConfig ? normalizeYearBookInviteConfig(current.inviteConfig) : undefined;
  const nextIncludeInvite = saved
    ? (saved.includeNeighborhoodInInvite ?? saved.inviteConfig?.includeNeighborhood) === true
    : (patch.includeNeighborhoodInInvite ?? patch.inviteConfig?.includeNeighborhood ?? current.includeNeighborhoodInInvite) === true;
  const nextInviteConfig = mergedInvite
    ? { ...mergedInvite, includeNeighborhood: saved?.inviteConfig?.includeNeighborhood ?? nextIncludeInvite }
    : nextIncludeInvite ? normalizeYearBookInviteConfig({ includeNeighborhood: true }) : undefined;
  const notes: YearBookNotes = {
    key: current.key,
    title: patch.title?.trim().slice(0, 80) || current.title,
    ownerNote: patch.ownerNote?.trim() ?? current.ownerNote,
    companionNote: patch.companionNote?.trim() ?? current.companionNote,
    companionMood: patch.companionMood?.trim().slice(0, 24) ?? current.companionMood,
    selectedPhotoIds,
    selectedMilestoneIds: selectYearMilestones(current, patch.selectedMilestoneIds ?? current.selectedMilestoneIds),
    selectedJournalTs: selectYearJournals(current, patch.selectedJournalTs ?? current.selectedJournalTs),
    includeNeighborhoodInExport: nextIncludeExport,
    includeNeighborhoodInInvite: nextIncludeInvite,
    ...(nextInviteConfig ? { inviteConfig: nextInviteConfig } : {}),
    updatedAt: new Date().toISOString(),
  };
  // 仅将磁盘上已经精选的隐藏合影合并回文件，面板仍只收到可见照片。
  let diskNotes = notes;
  if (saved) {
    const hidden = new Set(neighborhoodGalleryIds(dir));
    notes.selectedPhotoIds = selectedPhotoIds.filter(id => !hidden.has(id));
    const preserved = Array.isArray(saved.selectedPhotoIds) ? saved.selectedPhotoIds.filter(id => hidden.has(id)) : [];
    diskNotes = { ...notes, selectedPhotoIds: [...new Set([...notes.selectedPhotoIds, ...preserved])] };
  }
  writeJsonAtomic(notesFile(dir, patch.key), diskNotes);
  return notes;
}

function topFive(names: string[]) {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 5);
}

function isNeighborhoodKeepsake(k: { tripId?: string }) {
  return typeof k.tripId === 'string' && k.tripId.startsWith('nb-trip-');
}

export function buildYearBookOverview(
  input: BondInput & { todos: UnifiedTodoItem[]; neighborhoodEnabled?: boolean },
  period: YearBookPeriod,
): YearBookOverview {
  const { dataDir, tz } = input;
  const neighborhoodEnabled = input.neighborhoodEnabled === true;
  const today = localParts(input.now ?? new Date(), tz).date;
  const { key, from, to } = periodBounds(period, today);
  const within = (date: string) => date >= from && date <= to;
  const history = readBondHistory(input);
  const focus = readFocusState(dataDir);
  const { totalMinutes, completedSessions } = summarizeFocusRange(dataDir, from, to, focus);
  const { parts, dining, milestones } = history;
  const memories = history.memories.filter(r => within(r.date));
  const journals = history.journals.filter(r => within(r.date));
  const cards = milestones.filter(c => within(c.date));
  const trips = history.trips.filter(r => within(r.date)).map(r => r.trip);
  const meals = history.meals.filter(r => within(r.date)).map(r => r.meal);
  const done = input.todos.filter(t => t.status === 'done').map(t => parts(t.completedAt || t.updatedAt));
  // 选图只需索引信息，不把本机目录、完整生图提示词和模型参数带进年鉴；关闭邻里时严格过滤历史邻里合影。
  const gallery = readGalleryRecords(dataDir)
    .filter(p => isNeighborhoodPhoto(p) ? neighborhoodEnabled : !p.category || p.category === 'photo')
    .map(p => ({
      id: p.id, createdAt: p.createdAt, date: p.createdAt > 0 ? parts(p.createdAt).date : p.date,
      filename: p.filename, category: p.category, scene: p.scene, starred: p.starred, profileId: p.profileId, profileName: p.profileName,
      prompt: p.prompt?.slice(0, 100) ?? '', characters: p.characters ?? [], outfits: p.outfits ?? [],
      model: p.model, backend: p.backend, source: p.source, relPath: p.relPath, bytes: p.bytes, ext: p.ext,
      composedPrompt: '', keywords: {}, props: [], refCount: p.refCount,
    })).filter(p => isValidDateKey(p.date));
  const years = new Set([today.slice(0, 4)]);
  const days = new Set<string>();
  let first = '';
  // 活跃日仅基于单宠自身经历计算，不因邻里合影影响年度回信与单宠统计。
  const soloGallery = gallery.filter(p => !isNeighborhoodPhoto(p));
  for (const rows of [history.activity, history.memories, milestones, history.secrets, soloGallery, done, focus.history]) {
    for (const { date } of rows) {
      if (!date) continue;
      years.add(date.slice(0, 4));
      if (!first || date < first) first = date;
      if (within(date) && date <= today) days.add(date);
    }
  }
  const begin = first > from ? first : from;
  const end = today < to ? today : to;
  const daysTogether = !first || begin > end ? 0 : 1 + (Date.parse(end) - Date.parse(begin)) / 86400000;
  const weatherSummary = { recordedDays: 0, sunny: 0, cloudy: 0, rainy: 0, snowy: 0 };
  for (const [date, weather] of Object.entries(readWeatherHistory(dataDir))) {
    if (!within(date) || !weather || weather.isForecast) continue;
    weatherSummary.recordedDays++;
    const text = weather.dominantText;
    if (/雪/.test(text)) weatherSummary.snowy++;
    else if (/雨/.test(text)) weatherSummary.rainy++;
    else if (/云|阴/.test(text)) weatherSummary.cloudy++;
    else if (/晴/.test(text)) weatherSummary.sunny++;
  }
  const stats: YearBookStats = {
    ...(totalMinutes > 0 && { focusMinutes: totalMinutes }),
    ...(completedSessions > 0 && { focusSessions: completedSessions }),
    activeDays: days.size, daysTogether, memoryCount: memories.length, journalCount: journals.length,
    milestoneCount: cards.length, fulfilledTodosCount: done.filter(d => within(d.date)).length, weatherSummary,
  };
  const together = trips.filter(t => t.companion?.trim()).length;
  const keepsakes = readOutingKeepsakes(dataDir).filter(k => neighborhoodEnabled || !isNeighborhoodKeepsake(k));
  const collected = new Set(keepsakes.map(k => k.tripId));
  const outing = {
    total: trips.length, together, solo: trips.length - together, topPlaces: topFive(trips.map(t => t.placeName)),
    keepsakeCount: keepsakes.filter(k => within(parts(k.collectedAt).date)).length
      + trips.reduce((n, t) => n + (collected.has(t.id) ? 0 : t.keepsakes?.length ?? 0), 0),
    photoCount: trips.reduce((n, t) => n + (t.photos?.length ?? 0), 0),
  };
  const ratings = new Map<string, number[]>();
  for (const meal of meals) {
    if (!meal.rating) continue;
    for (const { name } of meal.dishes) {
      const scores = ratings.get(name) ?? [];
      scores.push(meal.rating);
      ratings.set(name, scores);
    }
  }
  const topRated = [...ratings].map(([name, scores]) => ({
    name, rating: Math.round(10 * scores.reduce((sum, n) => sum + n, 0) / scores.length) / 10,
  })).sort((a, b) => b.rating - a.rating).slice(0, 5);
  const radar = tasteRadars(readDiningProfile(dataDir), meals, catalog(dataDir, dining));
  const axes = TASTE_AXES.map(k => ({
    name: TASTE_LABELS[k], common: Math.min(radar.owner.scores[k], radar.companion.scores[k]),
    gap: Math.abs(radar.owner.scores[k] - radar.companion.scores[k]),
  }));
  const tasteMatch = axes.some(a => a.gap || a.common !== 50)
    ? Math.round(100 - axes.reduce((sum, a) => sum + a.gap, 0) / axes.length) : null;
  const soulFlavor = axes.filter(a => a.common > 50).sort((a, b) => b.common - a.common)
    .slice(0, 3).map(a => a.name).join('、') || '还在寻找共同偏爱的味道';
  const diningStats = {
    total: meals.length, together: meals.filter(m => m.companion.trim()).length,
    cooked: meals.filter(m => m.mode === 'cook').length,
    topDishes: topFive(meals.flatMap(m => m.dishes.map(d => d.name))), topRated,
    secretCount: history.secrets.filter(s => within(s.date)).length, tasteMatch, soulFlavor,
  };

  const scores = new Map<string, number>();
  function mark(date: string, score: number) {
    scores.set(date, Math.max(scores.get(date) ?? 0, score));
  }
  for (const { date, record: r } of memories) mark(date, emotionScore(r.text, r.importance, r.details?.howIFelt, r.details?.valence));
  const journalItems: Array<YearBookJournalItem & { score: number }> = journals
    .filter(({ entry }) => Boolean(entry.text?.trim()))
    .map(({ date, entry }) => {
      const score = emotionScore(entry.text);
      mark(date, score);
      return { ts: entry.ts, date, kind: entry.kind || '日常', text: entry.text.trim(), score };
    })
    .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
  const allJournals: YearBookJournalItem[] = journalItems.map(({ ts, date, kind, text }) => ({ ts, date, kind, text }));

  const candidateCards = cards
    .filter(c => !c.id.startsWith('yearbook:'))
    .sort((a, b) => b.date.localeCompare(a.date));
  const allMilestones: YearBookMilestoneItem[] = candidateCards.map(c => {
    const timeline = collectMilestoneTimeline(c);
    return {
      id: c.id,
      date: c.date,
      title: c.title,
      kind: c.kind,
      theme: c.theme,
      text: timeline.map(n => n.text).join('\n'),
      notes: timeline,
    };
  });

  const covers = new Set(cards.map(c => c.coverGalleryId));
  const related = new Set([...trips.flatMap(t => (t.photos ?? []).map(p => p.galleryId || p.id)),
    ...meals.flatMap(m => m.photos.map(p => p.id))]);
  const photos = gallery.filter(p => within(p.date)).sort((a, b) =>
    Number(!!b.starred) - Number(!!a.starred)
    || Number(covers.has(b.id)) - Number(covers.has(a.id))
    || Number(related.has(b.id)) - Number(related.has(a.id))
    || (scores.get(b.date) ?? 0) - (scores.get(a.date) ?? 0)
    || b.createdAt - a.createdAt);
  const notes = readNotes(dataDir, key, milestones.find(c => c.id === 'yearbook:' + key));

  const cardById = new Map(candidateCards.map(c => [c.id, c]));
  const journalScoreByTs = new Map(journalItems.map(j => [j.ts, j.score]));
  const defaultMilestoneIds = pickSpanRecommended(
    allMilestones,
    8,
    m => {
      const raw = cardById.get(m.id);
      return (raw?.repeatYearly ? 4 : 0) + (raw?.coverGalleryId ? 2 : 0) + (raw?.companionNote ? 2 : 0) + (m.notes?.length ?? 0) * 0.2;
    },
    m => m.id,
  );
  const defaultJournalTs = pickSpanRecommended(
    allJournals,
    8,
    j => (journalScoreByTs.get(j.ts) ?? 50) + Math.min(20, j.text.length / 40),
    j => j.ts,
  );

  const selectedMilestoneIds = notes.selectedMilestoneIds !== undefined
    ? [...new Set(notes.selectedMilestoneIds)].filter(id => allMilestones.some(m => m.id === id))
    : defaultMilestoneIds;
  const selectedJournalTs = notes.selectedJournalTs !== undefined
    ? [...new Set(notes.selectedJournalTs)].filter(ts => allJournals.some(j => j.ts === ts))
    : defaultJournalTs;

  const milestoneSet = new Set(selectedMilestoneIds);
  const journalSet = new Set(selectedJournalTs);
  const highlights = {
    milestones: allMilestones.filter(m => milestoneSet.has(m.id)),
    journals: allJournals.filter(j => journalSet.has(j.ts)),
  };

  const overview: YearBookOverview = {
    ...notes,
    from,
    to,
    availableYears: [...years].sort().reverse(),
    stats,
    outing,
    dining: diningStats,
    highlights,
    allMilestones,
    allJournals,
    selectedMilestoneIds,
    selectedJournalTs,
    photos,
  };
  // 未保存过自定义选图时，默认预选不自动包含邻里合影，需用户显式勾选保存后才进入精选与导出。
  overview.selectedPhotoIds = notes.updatedAt
    ? selectYearPhotos(overview, notes.selectedPhotoIds)
    : photos.filter(p => !isNeighborhoodPhoto(p)).slice(0, 18).map(p => p.id);
  return overview;
}
