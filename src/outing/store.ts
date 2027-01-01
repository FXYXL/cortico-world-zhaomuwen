import { cleanActivitySpeech, type SpeechBubble } from '../speech-mood.ts';
import { randomUUID } from 'node:crypto';
import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { ensureDir, readJson, writeJsonAtomic } from '../store.ts';
import { hmToMinutes } from '../time.ts';
import { BUILTIN_OUTING_PLACES } from './presets.ts';
import {
  OUTING_THEME_LABELS,
  type OutingFootprint, type OutingKeepsakeItem, type OutingPlace, type OutingPlacesFile,
  type OutingSession, type OutingTrip, type OutingWishItem,
} from './types.ts';

export type { OutingPlacesFile } from './types.ts';

export interface OutingState {
  session: OutingSession | null;
  trips: OutingTrip[];
  footprints: Record<string, OutingFootprint>;
}

function file(dataDir: string, name: string): string {
  return join(dataDir, 'outing', name + '.json');
}

export function readOutingNearbySecrets(dataDir: string): { amapKey?: string } {
  const raw = readJson<{ amapKey?: unknown }>(file(dataDir, 'nearby-secrets'), {});
  const amapKey = typeof raw?.amapKey === 'string' ? raw.amapKey.trim() : '';
  return amapKey ? { amapKey } : {};
}

export function getOutingAmapKeyStatus(dataDir: string) {
  const { amapKey = '' } = readOutingNearbySecrets(dataDir);
  const masked = amapKey.length > 8 ? amapKey.slice(0, 4) + '…' + amapKey.slice(-4) : amapKey ? '••••' : '';
  return { configured: !!amapKey, masked };
}

export function saveOutingAmapKey(dataDir: string, key: string) {
  const amapKey = key.trim();
  const path = file(dataDir, 'nearby-secrets');
  const tmp = path + '.tmp-' + randomUUID();
  ensureDir(dirname(path));
  // 密钥只允许原子替换，重命名失败时保留原文件，不直接覆盖。
  try {
    writeFileSync(tmp, JSON.stringify(amapKey ? { amapKey } : {}), { mode: 0o600, flag: 'wx' });
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
  return getOutingAmapKeyStatus(dataDir);
}

export function readOutingPlacesFile(dataDir: string): OutingPlacesFile {
  const raw = readJson<OutingPlacesFile>(file(dataDir, 'places'), { custom: [], overrides: {} });
  return { custom: Array.isArray(raw?.custom) ? raw.custom : [], overrides: raw?.overrides ?? {} };
}

export function writeOutingPlacesFile(dataDir: string, places: OutingPlacesFile): void {
  writeJsonAtomic(file(dataDir, 'places'), places);
}

function applyOverride(base: OutingPlace, patch?: Partial<OutingPlace>): OutingPlace {
  return {
    ...base, ...patch, id: base.id, source: 'builtin', builtin: true, overridden: Boolean(patch),
    timeVibes: { ...base.timeVibes, ...patch?.timeVibes },
  };
}

function mergePlaces({ custom, overrides }: OutingPlacesFile): OutingPlace[] {
  return [...BUILTIN_OUTING_PLACES.map((p) => applyOverride(p, overrides[p.id])), ...custom];
}

export function listOutingPlaces(dataDir: string): OutingPlace[] {
  return mergePlaces(readOutingPlacesFile(dataDir));
}

export function findOutingPlace(dataDir: string, query: string): OutingPlace | undefined {
  const key = query.trim().toLowerCase();
  if (!key) return;
  const places = listOutingPlaces(dataDir);
  return places.find((p) => p.id.toLowerCase() === key || p.name.toLowerCase() === key)
    ?? places.find((p) => p.aliases.some((alias) => alias.toLowerCase() === key));
}

function validatePlace(place: OutingPlace): void {
  if (place.usage !== undefined && place.usage !== 'outing' && place.usage !== 'market') throw new Error('地点用途无效');
  if (typeof place.id !== 'string' || !place.id.trim()) throw new Error('地点编号无效');
  if (typeof place.name !== 'string' || !place.name.trim() || !Object.hasOwn(OUTING_THEME_LABELS, place.theme)) {
    throw new Error('请填写地点名和有效主题');
  }
  if (typeof place.hours?.open !== 'string' || typeof place.hours.close !== 'string'
    || hmToMinutes(place.hours.open) === null || hmToMinutes(place.hours.close) === null) {
    throw new Error('营业时间请用 HH:MM');
  }
  if (!['indoor', 'outdoor', 'all'].includes(place.weatherFit)) throw new Error('天气适配类型无效');
  if (!Array.isArray(place.spots) || !place.spots.length || place.spots.some((s) => typeof s !== 'string' || !s.trim())) {
    throw new Error('地点至少要有一个可逛的角落');
  }
  if (!place.timeVibes || typeof place.timeVibes !== 'object' || Array.isArray(place.timeVibes)
    || Object.values(place.timeVibes).some((v) => typeof v !== 'string')
    || (place.sceneName !== undefined && typeof place.sceneName !== 'string')
    || (place.customThemeLabel !== undefined && typeof place.customThemeLabel !== 'string')) {
    throw new Error('地点场景格式无效');
  }
  for (const list of [place.aliases, place.tags, place.photoAngles, place.moments ?? []]) {
    if (!Array.isArray(list) || list.some((s) => typeof s !== 'string')) throw new Error('地点词条格式无效');
  }
  if (!Array.isArray(place.keepsakes) || place.keepsakes.some((k) => typeof k?.name !== 'string' || !k.name.trim()
    || (k.category !== undefined && typeof k.category !== 'string') || (k.emoji !== undefined && typeof k.emoji !== 'string'))) {
    throw new Error('地点拾物格式无效');
  }
}

/** 只接收图鉴字段，排除总览中的足迹、营业状态等实例数据。 */
export function outingPlaceFields(input: Partial<OutingPlace>): Partial<OutingPlace> {
  const keys = [
    'id', 'name', 'theme', 'aliases', 'tags', 'desc', 'hours', 'weatherFit', 'timeVibes', 'rainVibe',
    'customThemeLabel', 'moments', 'usage',
    'spots', 'photoAngles', 'keepsakes', 'sceneName', 'source', 'geoMeta', 'builtin', 'overridden', 'updatedAt',
  ] as const;
  const fields = Object.fromEntries(keys.filter((k) => Object.hasOwn(input, k)).map((k) => [k, input[k]]));
  if (Array.isArray(input.moments)) {
    fields.moments = [...new Set(input.moments.filter((m) => typeof m === 'string')
      .map((m) => m.replace(/\s+/g, ' ').trim()).filter(Boolean))];
  }
  if (input.geoMeta) {
    const geo = input.geoMeta;
    const allowed = [
      'city', 'district', 'address', 'latitude', 'longitude', 'distanceM', 'osmId', 'providerId',
      'businessHours', 'photos', 'rating', 'cost', 'poiTags',
    ] as const;
    fields.geoMeta = Object.fromEntries(allowed.filter((k) => Object.hasOwn(geo, k)).map((k) => [k, geo[k]]));
  }
  return fields;
}

export function portableOutingPlaces(file: OutingPlacesFile): OutingPlacesFile {
  if (!Array.isArray(file.custom) || !file.overrides || typeof file.overrides !== 'object' || Array.isArray(file.overrides)) {
    throw new Error('漫游地点资产格式无效');
  }
  const custom = file.custom.map((row) => {
    const place = outingPlaceFields(row) as OutingPlace;
    if (Object.hasOwn(Object.prototype, place.id)
      || BUILTIN_OUTING_PLACES.some((p) => p.id === place.id)) throw new Error('自建地点编号无效');
    validatePlace(place);
    return place;
  });
  const overrides: OutingPlacesFile['overrides'] = {};
  for (const [id, patch] of Object.entries(file.overrides)) {
    const base = BUILTIN_OUTING_PLACES.find((p) => p.id === id);
    if (!base) throw new Error('内置地点编号无效');
    const fields = outingPlaceFields(patch);
    validatePlace(applyOverride(base, fields));
    overrides[id] = fields;
  }
  return { custom, overrides };
}

export function saveCustomOutingPlace(dataDir: string, input: Partial<OutingPlace> & { name: string }): OutingPlace {
  const data = readOutingPlacesFile(dataDir);
  const name = input.name.trim();
  const prev = data.custom.find((p) => input.id ? p.id === input.id : p.name === name);
  const id = prev?.id || input.id || 'custom-' + randomUUID();
  if (Object.hasOwn(Object.prototype, id) || mergePlaces(data).some((p) =>
    p.id !== prev?.id && (p.id === id || p.name === name))) {
    throw new Error('地点名称或编号已存在');
  }
  const place: OutingPlace = {
    theme: 'street', aliases: [], tags: [], desc: '', hours: { open: '00:00', close: '00:00' },
    weatherFit: 'all', timeVibes: {}, spots: ['入口', '中心', '休息角', '出口'], photoAngles: [], keepsakes: [],
    ...prev, ...input, id, name, source: input.source === 'nearby' ? 'nearby' : prev?.source ?? 'custom',
    builtin: false, overridden: false, updatedAt: Date.now(),
  };
  validatePlace(place);
  data.custom = [...data.custom.filter((p) => p.id !== id), place];
  writeOutingPlacesFile(dataDir, data);
  return place;
}

export function saveBuiltinPlaceOverride(dataDir: string, id: string, patch: Partial<OutingPlace>): OutingPlace {
  const base = BUILTIN_OUTING_PLACES.find((p) => p.id === id);
  if (!base) throw new Error('没有这个内置地点');
  const data = readOutingPlacesFile(dataDir);
  const prev = data.overrides[id];
  const next = { ...prev, ...patch };
  // 即使收到完整图鉴，也只保留有差异的字段和时段，便于后续更新内置内容。
  if (patch.timeVibes) {
    next.timeVibes = { ...prev?.timeVibes, ...patch.timeVibes };
    for (const phase of Object.keys(next.timeVibes) as (keyof OutingPlace['timeVibes'])[]) {
      if (next.timeVibes[phase] === base.timeVibes[phase]) delete next.timeVibes[phase];
    }
    if (!Object.keys(next.timeVibes).length) delete next.timeVibes;
  }
  for (const key of ['id', 'source', 'builtin', 'overridden'] as const) delete next[key];
  for (const key of Object.keys(next) as (keyof OutingPlace)[]) {
    if (isDeepStrictEqual(next[key], base[key])) delete next[key];
  }
  if (Object.keys(next).length) data.overrides[id] = next;
  else delete data.overrides[id];
  const place = applyOverride(base, data.overrides[id]);
  validatePlace(place);
  writeOutingPlacesFile(dataDir, data);
  return place;
}

export function deleteCustomOutingPlace(dataDir: string, id: string): boolean {
  const data = readOutingPlacesFile(dataDir);
  const index = data.custom.findIndex((p) => p.id === id);
  if (index < 0) return false;
  data.custom.splice(index, 1);
  writeOutingPlacesFile(dataDir, data);
  // 清理指向已删除自建地点的旧 placeId，保留心愿名称以便以后按名赴约。
  const wishes = readOutingWishes(dataDir);
  let wishChanged = false;
  for (const wish of wishes) {
    if (wish.placeId !== id) continue;
    delete wish.placeId;
    wishChanged = true;
  }
  if (wishChanged) writeJsonAtomic(file(dataDir, 'wishes'), wishes);
  return true;
}

export function resetBuiltinPlaceOverride(dataDir: string, id: string): void {
  const data = readOutingPlacesFile(dataDir);
  delete data.overrides[id];
  writeOutingPlacesFile(dataDir, data);
}

export function resetAllPlaceOverrides(dataDir: string): void {
  writeOutingPlacesFile(dataDir, { custom: readOutingPlacesFile(dataDir).custom, overrides: {} });
}

function normalizeCover<T extends OutingSession | OutingTrip>(record: T): T {
  if (record.coverHidden === undefined || typeof record.coverHidden === 'boolean') return record;
  return { ...record, coverHidden: false };
}

export function readOutingState(dataDir: string): OutingState {
  const raw = readJson<Partial<OutingState>>(file(dataDir, 'state'), {});
  return {
    session: raw?.session ? normalizeCover(raw.session) : null,
    trips: Array.isArray(raw?.trips) ? raw.trips.map(normalizeCover) : [],
    footprints: raw?.footprints ?? {},
  };
}

/** 手账按归来时间倒序，珍藏不占普通手账的名额。 */
export function writeOutingState(dataDir: string, state: OutingState): OutingState {
  let ordinary = 0;
  const trips = [...state.trips].sort((a, b) => b.endedAt - a.endedAt)
    .filter((trip) => trip.starred || ++ordinary <= 60);
  const next = { ...state, session: state.session && normalizeCover(state.session), trips: trips.map(normalizeCover) };
  writeJsonAtomic(file(dataDir, 'state'), next);
  return next;
}

export function syncActiveSessionOutfit(dataDir: string, outfit: string): void {
  const name = outfit.trim();
  if (!name) return;
  const state = readOutingState(dataDir);
  if (!state.session || name === state.session.outfit) return;
  state.session.outfit = name;
  writeOutingState(dataDir, state);
}

/** 只用主人和漫游活动开启记录窗口，伴侣自己的回话不会续期。 */
export function recordOutingSpeech(dataDir: string, speech: readonly (string | SpeechBubble)[], at: number, lastInputAt: number, lastOutingEventAt = 0): void {
  const lines = cleanActivitySpeech(speech);
  if (!lines.length) return;
  const state = readOutingState(dataDir);
  const { session } = state;
  if (!session) return;
  const interactions = session.interactions ??= [];
  const lastStop = Math.max(session.startedAt, ...session.visited.map((v) => v.at));
  const latest = session.companion
    ? Math.max(lastStop, lastInputAt, interactions.findLast((i) => i.by === 'owner')?.at ?? 0)
    : Math.max(lastStop, lastOutingEventAt, session.lastPulseAt ?? 0, ...session.photos.map((p) => p.at));
  if (at < session.startedAt || at - latest > (session.companion ? 12 : 10) * 60_000) return;
  const spot = session.currentSpot || session.visited.at(-1)?.spot || '';
  const before = interactions.length;
  for (const { text, segments } of lines) {
    if (interactions.some((i) => i.by === 'companion' && i.text === text && Math.abs(at - i.at) < 60_000)) continue;
    interactions.push({ id: randomUUID(), by: 'companion', kind: 'say', text, ...(segments && { segments }), spot, at });
  }
  if (interactions.length !== before) writeOutingState(dataDir, state);
}

export function toggleOutingTripStar(state: OutingState, id: string): OutingState {
  return { ...state, trips: state.trips.map((t) => t.id === id ? { ...t, starred: !t.starred } : t) };
}

export function deleteOutingTrip(state: OutingState, id: string): OutingState {
  return { ...state, trips: state.trips.filter((t) => t.id !== id) };
}

export function bindOutingPhotoGalleryId(state: OutingState, photoId: string, galleryId: string): OutingState {
  function bind<T extends OutingTrip | OutingSession>(record: T): T {
    if (!record.photos.some((p) => p.id === photoId)) return record;
    return { ...record, photos: record.photos.map((p) => p.id === photoId ? { ...p, galleryId } : p) };
  }
  return { ...state, session: state.session && bind(state.session), trips: state.trips.map(bind) };
}

export function readOutingKeepsakes(dataDir: string): OutingKeepsakeItem[] {
  const items = readJson<OutingKeepsakeItem[]>(file(dataDir, 'keepsakes'), []);
  return Array.isArray(items) ? items : [];
}

export function writeOutingKeepsakes(dataDir: string, items: OutingKeepsakeItem[]): void {
  writeJsonAtomic(file(dataDir, 'keepsakes'), items);
}

export function recordOutingKeepsakes(dataDir: string, trip: OutingTrip): OutingKeepsakeItem[] {
  const items = readOutingKeepsakes(dataDir);
  const added = trip.keepsakes.map((spec, i) => ({
    ...spec, id: trip.id + '-' + i, tripId: trip.id, placeId: trip.placeId,
    placeName: trip.placeName, collectedAt: trip.endedAt, date: trip.date,
  })).filter((item) => !items.some((old) => old.id === item.id));
  if (added.length) writeOutingKeepsakes(dataDir, [...added, ...items]);
  return added;
}

export function setKeepsakeStickerAsset(dataDir: string, id: string, stickerAsset: string): OutingKeepsakeItem {
  const items = readOutingKeepsakes(dataDir);
  const item = items.find((k) => k.id === id);
  if (!item) throw new Error('拾物架上没有这件小物');
  item.stickerAsset = stickerAsset.trim() || undefined;
  writeOutingKeepsakes(dataDir, items);
  return item;
}

export function setKeepsakeRoomPlacement(
  dataDir: string, id: string, placement: OutingKeepsakeItem['roomPlacement'],
): boolean {
  const items = readOutingKeepsakes(dataDir);
  const item = items.find((k) => k.id === id);
  if (!item) return false;
  item.roomPlacement = placement;
  writeOutingKeepsakes(dataDir, items);
  return true;
}

export function clearKeepsakeRoomPlacement(dataDir: string, id: string): boolean {
  return setKeepsakeRoomPlacement(dataDir, id, undefined);
}

export function readOutingWishes(dataDir: string): OutingWishItem[] {
  const wishes = readJson<OutingWishItem[]>(file(dataDir, 'wishes'), []);
  return Array.isArray(wishes) ? wishes : [];
}

export function addOutingWish(
  dataDir: string, input: { placeId?: string; placeName: string; note?: string }, now = Date.now(),
): OutingWishItem {
  const placeName = input.placeName.trim();
  if (!placeName) throw new Error('请填写想去的地点');
  const wish = {
    id: randomUUID(), placeName, placeId: input.placeId, note: input.note?.trim() ?? '',
    createdAt: now, done: false,
  };
  writeJsonAtomic(file(dataDir, 'wishes'), [wish, ...readOutingWishes(dataDir)]);
  return wish;
}

export function markOutingWishDone(dataDir: string, id: string, done = true): boolean {
  const wishes = readOutingWishes(dataDir);
  const wish = wishes.find((w) => w.id === id);
  if (!wish) return false;
  wish.done = done;
  wish.doneAt = done ? Date.now() : undefined;
  delete wish.tripId;
  writeJsonAtomic(file(dataDir, 'wishes'), wishes);
  return true;
}

export function removeOutingWish(dataDir: string, id: string): boolean {
  const wishes = readOutingWishes(dataDir);
  const left = wishes.filter((w) => w.id !== id);
  if (left.length === wishes.length) return false;
  writeJsonAtomic(file(dataDir, 'wishes'), left);
  return true;
}

export function wishMatchesPlace(wish: OutingWishItem, place: OutingPlace): boolean {
  return wish.placeId ? wish.placeId === place.id : [place.name, ...place.aliases].includes(wish.placeName);
}

export function fulfillMatchingWishes(dataDir: string, place: OutingPlace, tripId: string, now = Date.now()): string[] {
  const wishes = readOutingWishes(dataDir);
  const ids: string[] = [];
  for (const wish of wishes) {
    if (wish.tripId === tripId) {
      ids.push(wish.id);
    } else if (!wish.done && wishMatchesPlace(wish, place)) {
      wish.done = true;
      wish.doneAt = now;
      wish.tripId = tripId;
      ids.push(wish.id);
    }
  }
  if (ids.length) writeJsonAtomic(file(dataDir, 'wishes'), wishes);
  return ids;
}
