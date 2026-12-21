import { parseBusinessHours } from '../../../outing/business-hours.ts';
import type { OutingInteraction, OutingPoiPhoto, OutingNearbyCandidate, OutingNearbyMapResult, OutingNearbySearchResult, OutingPlace, OutingTrip, OutingVisitStep } from '../../api/types.ts';

export const initialActionBasket = { open: false, action: '' };

export function actionBasketReducer(state: typeof initialActionBasket, event:
  | { type: 'toggle' | 'close' | 'clear' }
  | { type: 'select' | 'save' | 'delete'; item: string }) {
  switch (event.type) {
    case 'toggle': return { ...state, open: !state.open };
    case 'close': return { ...state, open: false };
    case 'select': return { open: false, action: event.item };
    case 'save': return { open: true, action: event.item };
    case 'delete': return state.action === event.item ? { ...state, action: '' } : state;
    case 'clear': return { ...state, action: '' };
  }
}

export function focusOutingDialog(dialog: HTMLElement) {
  const previous = dialog.ownerDocument.activeElement;
  dialog.focus({ preventScroll: true });
  return () => {
    if (previous?.isConnected && 'focus' in previous && typeof previous.focus === 'function') {
      previous.focus({ preventScroll: true });
    }
  };
}

export function mergePoiPhotos(original: OutingPoiPhoto[] = [], detail: OutingPoiPhoto[] = []) {
  const byUrl = new Map<string, OutingPoiPhoto>();
  for (const photo of [...original, ...detail]) {
    if (!byUrl.has(photo.url)) byUrl.set(photo.url, photo);
    if (byUrl.size === 8) break;
  }
  return [...byUrl.values()];
}

export function editorHours(place?: Pick<OutingPlace, 'hours' | 'geoMeta'>) {
  const hours = place?.hours ?? { open: '00:00', close: '00:00' };
  if (hours.open === '00:00' && hours.close === '00:00' && place?.geoMeta?.businessHours) {
    return parseBusinessHours(place.geoMeta.businessHours) ?? hours;
  }
  return hours;
}

export function departureMode(ownerName: string, together = true, name = '', silent = false) {
  const companion = together ? name.trim() || ownerName?.trim() || '主人' : '';
  return { companion, notify: together || !silent };
}

const pad = (n: number) => String(n).padStart(2, '0');

export function localMinute(at: number) {
  const date = new Date(at);
  return pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function localDay(at: number) {
  const date = new Date(at);
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

export function tripDay(trip: Pick<OutingTrip, 'startedAt'>) {
  return localDay(trip.startedAt);
}

export function localDateTime(at: number) {
  return localDay(at) + ' ' + localMinute(at);
}

export function tripTime(trip: Pick<OutingTrip, 'startedAt' | 'endedAt' | 'visitCount'>) {
  const start = localDateTime(trip.startedAt);
  const end = localDateTime(trip.endedAt);
  const until = start.slice(0, 10) === end.slice(0, 10) ? end.slice(11) : end;
  return start + (end === start ? '' : '–' + until) + ' · 第 ' + trip.visitCount + ' 次来';
}

const commonCategories = ['文创', '甜点', '手作', '纪念币', '标本', '票根', '玩偶', '饮品', '饰品', '生活小物'];

export function giftCategories(used: string[], input: string) {
  const options = [...new Set([...commonCategories, ...used.map((name) => name.trim()).filter(Boolean)])];
  const query = input.trim().toLowerCase();
  if (!query || options.some((name) => name.toLowerCase() === query)) return options;
  return options.filter((name) => name.toLowerCase().includes(query));
}

export function interactionText(entry: Pick<OutingInteraction, 'kind' | 'action' | 'text'>) {
  if (entry.kind === 'photo') return entry.text;
  if (entry.kind === 'action') return entry.action || entry.text;
  const words = '「' + entry.text + '」';
  return entry.kind === 'combo' && entry.action ? entry.action + ' · ' + words : words;
}

export function routeText(visited: Pick<OutingVisitStep, 'spot'>[]) {
  return [...new Set(visited.map((v) => v.spot.trim()).filter(Boolean))].join(' → ');
}

export function postcardSummary(postcard: string, note: string) {
  const lines = note.split('\n').map((line) => line.trim()).filter(Boolean);
  const last = lines.at(-1);
  if (!last) return postcard.trim();
  // 自动寄语会引用感言的最后一行，摘要只保留一次，画册保留原文。
  const quote = '我写下了「' + last + '」';
  return postcard.replaceAll(quote + '。', '').replaceAll(quote, '')
    .split('\n').filter((line) => line.trim() && !lines.includes(line.trim())).join('\n').trim();
}

type Anchor = NonNullable<OutingNearbySearchResult['anchor']>;
type Point = Pick<OutingNearbyCandidate['geoMeta'], 'latitude' | 'longitude' | 'distanceM'>;

type Bounds = Extract<OutingNearbyMapResult, { ok: true }>['bounds'];
type Center = Pick<Point, 'latitude' | 'longitude'>;
const rad = Math.PI / 180;
const y = (lat: number) => Math.asinh(Math.tan(lat * rad));

// 使用画布宽高的比例表示位移，高清图和缩小后的画布共用同一投影。
export function panCenter(center: Center, bounds: Bounds, dx: number, dy: number, scale = 1) {
  const longitude = center.longitude - dx * (bounds.maxLon - bounds.minLon) / scale;
  const latitude = Math.atan(Math.sinh(y(center.latitude) + dy * (y(bounds.maxLat) - y(bounds.minLat)) / scale)) / rad;
  return {
    latitude: Math.max(-85.05112878, Math.min(85.05112878, latitude)),
    longitude: Math.max(-180, Math.min(180, longitude)),
  };
}

export function mapOffset(origin: Center, center: Center, bounds: Bounds) {
  return {
    x: (origin.longitude - center.longitude) / (bounds.maxLon - bounds.minLon),
    y: (y(center.latitude) - y(origin.latitude)) / (y(bounds.maxLat) - y(bounds.minLat)),
  };
}

// 与静态底图的墨卡托投影一致，缩放后超出画面的点仍可从列表选择。
export function mapPosition({ minLat, maxLat, minLon, maxLon }: Bounds, point: Pick<Point, 'latitude' | 'longitude'>) {
  const left = (point.longitude - minLon) / (maxLon - minLon);
  const top = (y(maxLat) - y(point.latitude)) / (y(maxLat) - y(minLat));
  if (left >= 0 && left <= 1 && top >= 0 && top <= 1) return { left: left * 100 + '%', top: top * 100 + '%' };
}

export function mergeNearby<T extends Pick<OutingNearbyCandidate, 'id'>>(previous: T[], next: T[]) {
  const unique = new Map(previous.map((p) => [p.id, p]));
  for (const item of next) if (!unique.has(item.id)) unique.set(item.id, item);
  return [...unique.values()];
}

// 用球面初始方位角定方向，半径按服务端计算的直线距离等比缩放。
export function radarPosition(anchor: Anchor, point: Point, radius: number) {
  const delta = (point.longitude - anchor.longitude) * rad;
  const a = anchor.latitude * rad;
  const b = point.latitude * rad;
  const angle = Math.atan2(Math.sin(delta) * Math.cos(b),
    Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(delta));
  const length = 132 * point.distanceM / radius;
  return { x: Math.sin(angle) * length, y: -Math.cos(angle) * length };
}

// 同一组的记录先聚在一起，再按全页容量截取，跨页时保留组内序号。
export function pageGroups<T>(items: T[], groupBy: (item: T) => string, page: number, size: number) {
  const grouped = new Map<string, T[]>();
  for (const item of items) {
    const label = groupBy(item);
    const group = grouped.get(label);
    if (group) group.push(item);
    else grouped.set(label, [item]);
  }
  const visible = [];
  let skip = (page - 1) * size;
  let remaining = size;
  for (const [label, group] of grouped) {
    if (skip >= group.length) {
      skip -= group.length;
      continue;
    }
    const rows = group.slice(skip, skip + remaining);
    visible.push({ label, rows, offset: skip, total: group.length });
    remaining -= rows.length;
    if (!remaining) break;
    skip = 0;
  }
  return visible;
}
