import type { LocalNeighborhoodMeal, LocalNeighborhoodTrip, PublicPetCard } from './neighborhood/shared-types.ts';
import { localParts } from './time.ts';

interface HistoryRow {
  id: string;
  date: string;
  at: number;
  starred: boolean;
  group?: boolean;
  title: string;
  items?: string;
  summary: string;
  keywords: string[];
  detail(): string;
}

function line(text: string) {
  return text.replace(/\s+/g, ' ').trim();
}

function excerpt(text: string, length: number) {
  const chars = Array.from(line(text));
  return chars.length <= length ? chars.join('') : chars.slice(0, length - 1).join('') + '…';
}

function dateFilter(value: unknown) {
  if (value === undefined) return;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)
    || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
    throw new Error('请用 YYYY-MM-DD 填写有效日期。');
  }
  return value;
}

export function historyDates(args: Record<string, unknown>) {
  const from = dateFilter(args.from), to = dateFilter(args.to);
  if (from && to && from > to) throw new Error('起始日期不能晚于结束日期。');
  return { from, to };
}

export function historyPage(args: Record<string, unknown>, defaultLimit: number) {
  const { limit = defaultLimit, offset = 0 } = args;
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 30
    || typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0) {
    throw new Error('limit 须为 1–30，offset 须为非负整数。');
  }
  return { limit, offset };
}

export function readHistory(label: string, rows: HistoryRow[], args: Record<string, unknown>) {
  const { limit = 6, offset = 0, scope = 'all', starredOnly = false, query = '', id = '' } = args;
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 50
    || typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0) throw new Error('limit 须为 1–50，offset 须为非负整数。');
  if ((scope !== 'all' && scope !== 'solo' && scope !== 'group') || typeof starredOnly !== 'boolean'
    || typeof query !== 'string' || typeof id !== 'string') throw new Error('请核对筛选条件。');
  const { from, to } = historyDates(args);
  const key = line(query).toLowerCase();
  const found = rows.filter(row => (scope === 'all' || !!row.group === (scope === 'group'))
    && (!from || row.date >= from) && (!to || row.date <= to) && (!starredOnly || row.starred)
    && (!key || [row.title, row.summary, ...row.keywords].some(s => s && line(s).toLowerCase().includes(key))));
  if (id.trim()) {
    const row = found.find(r => r.id === id.trim());
    return row ? row.detail() : '未找到这篇' + label + '。';
  }
  found.sort((a, b) => b.at - a.at);
  const page = found.slice(offset, offset + limit);
  const range = page.length ? (offset + 1) + '–' + (offset + page.length) : '0';
  return [
    label + '共 ' + found.length + ' 篇，当前展示 ' + range + '。可用 query、from/to、starredOnly、scope 筛选，limit/offset 翻页，id 读全文。',
    ...page.map(r => (r.starred ? '★' : '') + r.date + ' ' + line(r.title) + '（' + r.id + '）'
      + (r.items ? excerpt(r.items, 45) : '') + (r.summary ? '｜' + excerpt(r.summary, 45) : '')),
  ].join('\n');
}

export function groupHistory(entry: LocalNeighborhoodTrip | LocalNeighborhoodMeal, tz = 'Asia/Shanghai', me?: string): HistoryRow {
  const result = entry.publicResult;
  const at = result.finishedAt ?? entry.savedAt;
  const date = localParts(new Date(at), tz).date;
  const members = result.participants;
  const name = (p: PublicPetCard) => members.some(other => other.peerId !== p.peerId && other.displayName === p.displayName)
    ? p.displayName + '(' + p.peerId + ')' : p.displayName;
  const peers = [
    ...members.filter(p => p.peerId !== me).map(name),
    ...(result.ownerJoined === true ? ['主人'] : []),
  ];
  const together = peers.slice(0, 3).join('、') + (peers.length > 3 ? '等' + peers.length + '位' : '');
  const dining = 'dishes' in result;
  const place = dining ? result.placeName : result.place.name;
  const items = dining ? result.dishes : result.keepsakes;
  const names = items.map(i => i.name).join('、');
  const title = '[' + (dining ? '多宠聚餐' : '多宠同游') + (together ? ' · ' + together : '') + '] '
    + result.title + (place && place !== result.title ? ' / ' + place : '');
  const note = [entry.myNote, entry.pendingNote].filter(Boolean).join('\n');
  const rating = 'myRating' in entry && entry.myRating ? '评分：' + entry.myRating + '/5' : '';
  const photos = (entry.photos?.length ?? 0) + (entry.localGalleryIds?.length ?? 0);
  const moments = dining ? [result.deliveryNote] : result.visited.flatMap(v => [v.spotName, v.moment, ...(v.notes ?? []).map(n => n.text)]);
  return {
    group: true, id: entry.activityId, at, date, starred: entry.starred, title,
    summary: [note, rating, dining ? result.deliveryNote : result.visited.at(-1)?.moment].filter(Boolean).join(' · '),
    items: names && (dining ? '菜品：' : '拾物：') + names,
    keywords: [...members.map(name), ...(result.ownerJoined === true ? ['主人'] : []), names, ...moments.filter((m): m is string => !!m),
      ...(dining ? [] : result.keepsakes.map(k => k.story ?? ''))],
    detail: () => [
      date + ' ' + title + '（' + entry.activityId + '）',
      (dining ? '同席伙伴：' : '同行伙伴：') + peers.join('、'),
      ...(dining ? [
        '菜品：' + result.dishes.map(d => [d.name, d.flavor, d.addedByName && d.addedByName + '添菜', d.ingredients?.join('、')].filter(Boolean).join(' · ')).join('，'),
        result.deliveryNote && '外卖备注：' + result.deliveryNote, rating,
      ] : [
        ...result.visited.flatMap(v => [v.spotName + '：' + v.moment, ...(v.notes ?? []).map(n =>
          '补记 · ' + name(members.find(p => p.peerId === n.peerId) ?? n) + '：' + n.text)]),
        '共同拾物：' + (result.keepsakes.map(k => (k.emoji ?? '') + k.name + '（' + k.spotName + '）' + (k.story ?? '')).join('、') || '无'),
      ]),
      '照片：' + photos + ' 张', '本机感想：' + (note || '暂无'),
    ].filter(Boolean).join('\n'),
  };
}
