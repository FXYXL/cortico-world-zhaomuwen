import type { LocalNeighborhoodTrip } from '../neighborhood/shared-types.ts';
import { groupHistory, readHistory } from '../activity-history.ts';
import { randomUUID } from 'node:crypto';
import { readPantry } from '../dining/store.ts';
import { POSTCARD_GUIDE } from '../life/postcard.ts';
import { scanStudioLibrary } from '../studio/library.ts';
import type { StudioGalleryRecord } from '../studio/imggen-types.ts';
import type { StudioLibraryEntry } from '../studio/types.ts';
import { readWardrobeState, wearOutfit as wearWardrobeOutfit } from '../studio/wardrobe.ts';
import { hmToMinutes, inWindow, localParts } from '../time.ts';
import { isRain, weatherText, type WeatherSnapshot } from '../weather.ts';
import { collectNearbyPlace, parseBusinessHours, findCachedNearbyPlace, searchNearbyPlaces, type NearbyOptions } from './nearby.ts';
import { placeKeepsakeInRoom } from './room-bridge.ts';
import {
  addOutingWish, findOutingPlace, fulfillMatchingWishes, listOutingPlaces, markOutingWishDone,
  readOutingState, readOutingWishes, recordOutingKeepsakes, removeOutingWish, saveCustomOutingPlace,
  wishMatchesPlace, writeOutingState, type OutingState,
} from './store.ts';
import {
  OUTING_THEME_LABELS, type OutingHoursState, type OutingInteraction, type OutingPlace, type OutingSession, type OutingTheme,
  type OutingTimePhase, type OutingTrip, type OutingVisitStep, type OutingWeatherFit, type OutingWishItem,
} from './types.ts';

type Weather = Partial<WeatherSnapshot> | null;
type Args = Record<string, unknown>;
type HookResult = void | Promise<void>;
type NextSegment = { start: string; end: string; activity: string; category: string; location: string };

export function isNextSegmentAway(nextSegment?: NextSegment | null): boolean {
  const location = nextSegment?.location?.trim();
  return nextSegment?.category === 'outing' || (!!location && !/^(?:家|房间|房间里|卧室|客厅|床|书桌|窗边|饭桌|阳台|家里|小窝|沙发)/.test(location));
}

export interface OutingToolContext extends Pick<NearbyOptions,
  'outingNearbyEnabled' | 'outingNearbyAnchor' | 'outingNearbyRadiusKm' | 'weatherCity' | 'amapKey' | 'fetchImpl'> {
  dataDir: string;
  trips?: LocalNeighborhoodTrip[];
  myPeerId?: string;
  tz?: string;
  now?: Date;
  weather?: Weather;
  builtinRoomEnabled?: boolean;
  builtinDiningEnabled?: boolean;
  lifeEngineEnabled?: boolean;
  segmentEndMinutes?: number;
  nextSegment?: NextSegment | null;
  hooks?: {
    onGo?: (session: OutingSession) => HookResult;
    onWander?: (session: OutingSession, step: OutingVisitStep) => HookResult;
    onHome?: (trip: OutingTrip, deferred: OutingSession['deferredSegment'], leaving: boolean, invitation?: string) => HookResult;
  };
}

const HOURS_LABELS = { open: '营业中', closing_soon: '即将打烊', closed: '已打烊' };
const HOURS_ORDER = { open: 0, closing_soon: 1, closed: 2 };
const PHASE_LABELS = { morning: '清晨', afternoon: '午后', dusk: '黄昏', night: '夜晚' };

function clean(value: unknown, max = 80): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

export function outingTimePhaseLabel(hour: number) {
  return hour >= 9 && hour < 12 ? '上午' : PHASE_LABELS[resolveOutingTimePhase(hour)];
}

export function resolveOutingTimePhase(hour: number): OutingTimePhase {
  if (hour < 5 || hour >= 19) return 'night';
  if (hour < 12) return 'morning';
  return hour < 17 ? 'afternoon' : 'dusk';
}

/** 同一开闭时刻表示全天开放，打烊前半小时单独提示。 */
export function evaluatePlaceHours(hours: OutingPlace['hours'], nowMinutes: number): OutingHoursState {
  const open = hmToMinutes(hours.open);
  const close = hmToMinutes(hours.close);
  if (open === null || close === null) return 'closed';
  if (open === close) return 'open';
  if (!inWindow(nowMinutes, hours.open, hours.close)) return 'closed';
  return (close - nowMinutes + 1440) % 1440 <= 30 ? 'closing_soon' : 'open';
}

export function classifyWeatherForOuting(weather?: Weather) {
  const code = weather?.weatherCode;
  const temp = weather?.temperature;
  const measuredRain = (weather?.precipitation ?? 0) > 0 && (code ?? 0) < 51;
  const rainy = measuredRain || isRain(code ?? -1);
  const indoor = rainy || (code ?? 0) >= 45 || (temp !== undefined && (temp <= 0 || temp >= 35));
  const sky = measuredRain ? '有雨' : code === undefined ? '' : weatherText(code);
  const text = [sky, temp === undefined ? '' : temp + '℃'].filter(Boolean).join(' ');
  const preferred: OutingWeatherFit = indoor ? 'indoor' : text ? 'outdoor' : 'all';
  return { text, rainy, preferred };
}

export function rankOutingPlaces(places: OutingPlace[], options: {
  nowMinutes: number;
  weather?: Weather;
  wishes?: OutingWishItem[];
  footprints?: OutingState['footprints'];
}) {
  const { preferred } = classifyWeatherForOuting(options.weather);
  const pending = options.wishes?.filter((wish) => !wish.done) ?? [];
  return places.map((place) => ({
    place,
    hoursState: evaluatePlaceHours(place.hours, options.nowMinutes),
    wished: pending.some((wish) => wishMatchesPlace(wish, place)),
    fit: preferred === 'all' || place.weatherFit === 'all' ? 0 : place.weatherFit === preferred ? 1 : -1,
    lastVisit: options.footprints?.[place.id]?.lastVisitedAt ?? 0,
  })).sort((a, b) =>
    Number(b.wished) - Number(a.wished)
    || b.fit - a.fit
    || HOURS_ORDER[a.hoursState] - HOURS_ORDER[b.hoursState]
    || Number(b.place.source === 'custom') - Number(a.place.source === 'custom')
    || a.lastVisit - b.lastVisit);
}

export function resolvePlaceSceneName(dataDir: string, place: OutingPlace, libraryScenes?: StudioLibraryEntry[]): string {
  const scenes = libraryScenes ?? scanStudioLibrary(dataDir).byCategory.scenes;
  for (const name of [place.sceneName?.trim(), place.name, ...place.aliases]) {
    if (!name) continue;
    const match = scenes.find((s) => s.name === name) ?? scenes.find((s) => s.aliases.includes(name));
    if (match) return match.name;
  }
  return '';
}

export function isLoungewearEntry(entry: StudioLibraryEntry | string): boolean {
  const labels = typeof entry === 'string' ? entry : [entry.name, ...entry.tags, ...entry.occasions].join(' ');
  return /居家|睡衣|睡裙|家居|睡前|宅家|卧室/.test(labels) && !/外出|约会|通勤|逛街|礼服/.test(labels);
}

export function isLoungewearOutfit(dataDir: string, outfitName: string, outfits?: StudioLibraryEntry[]): boolean {
  const name = outfitName.trim().toLowerCase();
  if (!name) return false;
  const entries = outfits ?? scanStudioLibrary(dataDir).byCategory.outfits;
  const entry = entries.find((o) => o.name.toLowerCase() === name)
    ?? entries.find((o) => o.aliases.some((alias) => alias.toLowerCase() === name));
  return isLoungewearEntry(entry ?? name);
}

export function buildOutingEnvLine(dataDir: string): string {
  const session = readOutingState(dataDir).session;
  if (!session) return '';
  const spot = clean(session.currentSpot ?? session.visited.at(-1)?.spot, 24);
  return `漫游中：${clean(session.placeName, 32)}${spot ? '·' + spot : ''}（companion_outing 可继续逛或回家）。`;
}

function light(place: OutingPlace, hour: number, rainy: boolean): string {
  const phase = resolveOutingTimePhase(hour);
  return (rainy && place.rainVibe) || place.timeVibes[phase] || place.moments?.[0]
    || place.desc || `${outingTimePhaseLabel(hour)}的光影落在入口，脚步慢了下来。`;
}

function visitLabel(count: number) {
  return count === 1 ? '初见' : count < 5 ? '渐渐熟悉' : '老地方';
}

export function attachOutingDrawPhotos(dataDir: string, records: StudioGalleryRecord[], source: 'tool' | 'panel') {
  const photos = records.filter((record) => record.id && (!record.category || record.category === 'photo'));
  if (!photos.length) return;
  const state = readOutingState(dataDir);
  const { session } = state;
  if (!session) return;
  const spot = session.currentSpot || session.visited.at(-1)?.spot || '';
  const by = source === 'panel' ? 'owner' : 'companion';
  let changed = false;
  for (const record of photos) {
    const galleryId = record.id;
    const at = record.createdAt || Date.now();
    const angle = spot || clean(record.prompt, 48) || session.placeName;
    if (!session.photos.some((photo) => photo.galleryId === galleryId)) {
      session.photos.push({ id: randomUUID(), spot, angle, at, galleryId });
      changed = true;
    }
    const interactions = session.interactions ??= [];
    if (!interactions.some((entry) => entry.kind === 'photo' && entry.galleryId === galleryId)) {
      const text = `在「${spot || session.placeName}」拍下了一张旅拍`;
      interactions.push({ id: randomUUID(), by, kind: 'photo', galleryId, spot, text, at });
      changed = true;
    }
  }
  if (changed) writeOutingState(dataDir, state);
}

function familiarity(place: OutingPlace, state: OutingState) {
  const count = state.footprints[place.id]?.visitCount;
  return count ? `来过 ${count} 次` : '初见';
}

function remaining(session: OutingSession) {
  const seen = new Set(session.visited.map((step) => step.spot));
  return session.place.spots.filter((spot) => !seen.has(spot));
}

function marketArrival(dir: string, place: OutingPlace) {
  const quantities = new Map<string, number>();
  for (const item of readPantry(dir).items) quantities.set(item.name, (quantities.get(item.name) ?? 0) + item.qty);
  const stock = [...quantities].slice(0, 8).map(([name, qty]) => name + '×' + qty);
  return [
    stock.length ? '家里冰箱还有：' + stock.join('、') + (quantities.size > 8 ? '等。' : '。') : '家里冰箱还空着，正好挑点新鲜食材。',
    '挑到想买的食材可直接用 companion_dining(action="shop", ingredients=[...], marketName='
      + JSON.stringify(place.name) + ') 放进冰箱，边逛边买。',
  ].join('\n');
}

function marketPrompt(session: OutingSession, diningEnabled = true) {
  const company = session.companion ? '和身旁的' + session.companion + '商量一下今晚做什么菜吧。' : '看看哪样时鲜适合今晚下锅吧。';
  return company + (diningEnabled ? '看中的食材可以顺手用 companion_dining(action="shop") 放进冰箱。' : '');
}

function nextMoment(session: OutingSession, hour: number, rainy: boolean, visits: number) {
  const phase = resolveOutingTimePhase(hour);
  const { place, usedMoments = [] } = session;
  if (place.usage === 'market') {
    const scenes = [
      '新摆出来的青菜还挂着水珠，掐一掐菜梗，脆生生的。',
      '称重台嘀地响了一声，旁边有人轻声问今天的番茄甜不甜。',
      '一把小葱从菜篮边探出头，手指上沾了点清香。',
      '购物袋沙沙响，隔着几排摊位也闻得到刚出炉的香气。',
    ];
    const spot = session.currentSpot ?? '';
    const scene = /水果|鲜果/.test(spot) ? '凑近闻到一阵果香，挑一颗沉甸甸的放在手心里掂了掂。'
      : /肉|水产|冷柜/.test(spot) ? '冷柜边吹过一阵凉风，隔壁有人在问这份够几个人吃。'
      : /面包|甜品/.test(spot) ? '面包架上飘来暖烘烘的麦香，纸袋捏起来窸窸窣窣。' : '';
    if (scene) scenes.unshift(scene);
    return { moment: scenes.find(s => !usedMoments.includes(s)) ?? scenes[usedMoments.length % scenes.length], isFallbackMoment: false };
  }
  const moments = place.moments ?? [];
  const offset = (visits + Object.keys(PHASE_LABELS).indexOf(phase) + Number(rainy)) % (moments.length || 1);
  const choices = [
    rainy && place.rainVibe, place.timeVibes[phase], ...moments.slice(offset), ...moments.slice(0, offset), place.desc,
  ];
  const moment = choices.find((m): m is string => !!m && !usedMoments.includes(m));
  if (moment) return { moment, isFallbackMoment: false };
  const spot = session.currentSpot || place.name;
  const daylight = {
    morning: outingTimePhaseLabel(hour) + '的空气还有一点凉，忍不住把手缩进袖口。',
    afternoon: '午后有点犯懒，索性在这里多歇了一会儿。',
    dusk: '天边只剩一线橘色，路灯已经一盏盏亮了。',
    night: '夜色深了，远处的说笑声反倒听得格外清楚。',
  };
  const fallback = [
    rainy ? '雨声忽然密了起来，像有一把小豆子撒在窗沿上。' : daylight[phase],
    session.companion ? '两个人不约而同地停了下来，相视一笑。' : '驻足看了好一会儿，给自己挑了个最喜欢的角度。',
    rainy ? `${outingTimePhaseLabel(hour)}的光在水洼里晃了晃，又被雨点打散了。` : '回过头才发现，刚刚错过了一处小细节。',
    session.companion ? '说着说着，脚步就慢到了同一个拍子。' : '没赶时间，沿着来路又慢悠悠走了一小段。',
    `从${spot}望出去，刚好能看见来时的路。`,
  ];
  const line = fallback.find((m) => !usedMoments.includes(m))
    ?? fallback.reduce((oldest, m) => usedMoments.lastIndexOf(m) < usedMoments.lastIndexOf(oldest) ? m : oldest);
  return { moment: line, isFallbackMoment: true };
}

function placeDetails(place: OutingPlace): string {
  return [
    place.desc,
    '角落：' + place.spots.join('、'),
    place.photoAngles.length && '取景：' + place.photoAngles.join('、'),
    place.keepsakes.length && '拾物：' + place.keepsakes.map((k) => k.name).join('、'),
  ].filter(Boolean).join('\n');
}

function savePlace(dataDir: string, name: string, args: Args): string {
  if (!name) return '请填写要收录的地点名。';
  const input: Partial<OutingPlace> = {};
  if (args.theme) input.theme = args.theme as OutingTheme;
  const usage = args.usage ?? args.purpose;
  if (usage === 'market' || usage === 'outing') input.usage = usage;
  if (typeof args.customThemeLabel === 'string') input.customThemeLabel = clean(args.customThemeLabel);
  if (args.weatherFit) input.weatherFit = args.weatherFit as OutingWeatherFit;
  if (args.desc) input.desc = clean(args.desc, 300);
  if (args.sceneName) input.sceneName = clean(args.sceneName);
  if (args.open || args.close) input.hours = { open: clean(args.open), close: clean(args.close) };
  for (const key of ['spots', 'aliases', 'photoAngles', 'moments'] as const) {
    const list = args[key];
    if (Array.isArray(list)) input[key] = [...new Set(list.map((s) => clean(s)).filter(Boolean))].slice(0, 12);
  }
  const place = saveCustomOutingPlace(dataDir, { ...input, name });
  return `已收录「${place.name}」：${place.spots.join('、')}。`;
}

function handleWish(dataDir: string, name: string, args: Args, now: number): string {
  const op = args.op ?? (name ? 'add' : 'list');
  const id = clean(args.id);
  if (op === 'remove') return removeOutingWish(dataDir, id) ? '已移除心愿。' : '未找到心愿。';
  if (op === 'done') return markOutingWishDone(dataDir, id) ? '已划掉心愿。' : '未找到心愿。';
  if (op === 'add' && name) {
    const place = findOutingPlace(dataDir, name);
    const wish = addOutingWish(dataDir, {
      placeId: place?.id, placeName: place?.name ?? name, note: clean(args.note, 300),
    }, now);
    return `想去清单已记下「${wish.placeName}」（${wish.id}）。`;
  }
  if (op !== 'list') return '请填写想去的地点，或用 list 查看清单。';
  const allWishes = readOutingWishes(dataDir);
  if (id) {
    const hit = allWishes.find((w) => w.id === id);
    if (!hit) return '未找到这条想去心愿。';
    return `${hit.done ? '已赴约' : '想去'} · ${hit.placeName}（${hit.id}）${hit.note ? `\n备注：${hit.note}` : ''}`;
  }
  const includeDone = args.includeDone === true;
  const q = clean(args.query, 60).toLowerCase();
  const doneCount = allWishes.filter((w) => w.done).length;
  const pool = allWishes.filter((w) => (includeDone || !w.done)
    && (!q || `${w.placeName} ${w.note}`.toLowerCase().includes(q)));
  if (!pool.length) {
    if (!includeDone && doneCount > 0 && !q) {
      return `想去清单当前没有待赴约的地点（另有 ${doneCount} 条已赴约记录，传 includeDone=true 可查看）。`;
    }
    return q ? `想去清单里没有匹配「${q}」的地点。` : '想去清单还是空的。';
  }
  const rawLimit = args.limit === undefined ? 15 : Number(args.limit);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(50, Math.round(rawLimit))) : 15;
  const rawOffset = args.offset === undefined ? 0 : Number(args.offset);
  const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.round(rawOffset)) : 0;
  const page = pool.slice(offset, offset + limit);
  if (!page.length) return `想去清单共 ${pool.length} 条，offset=${offset} 已超出范围。`;
  const head = `【想去清单 · 共 ${pool.length} 条，当前展示第 ${offset + 1}–${offset + page.length} 条；传 id 可看完整备注】`;
  const lines = page.map((w) => {
    const brief = Array.from(w.note || '').length > 60 ? Array.from(w.note).slice(0, 60).join('') + '…' : (w.note || '');
    return `${w.done ? '已赴约' : '想去'} · ${w.placeName}${brief ? ' ' + brief : ''}（${w.id}）`;
  });
  const tailParts: string[] = [];
  if (offset + page.length < pool.length) tailParts.push(`还有 ${pool.length - offset - page.length} 条未显示，可调 limit/offset 翻页或用 query 筛选`);
  if (!includeDone && doneCount > 0) tailParts.push(`另有 ${doneCount} 条已赴约，传 includeDone=true 可查看`);
  return [head, ...lines].join('\n') + (tailParts.length ? `\n（${tailParts.join('；')}）` : '');
}

function interactionWords(i: OutingInteraction): string {
  if (i.kind === 'action' || i.kind === 'photo') return i.text;
  return (i.action ? i.action + '，' : '') + `说：「${i.text}」`;
}

function readJournal(ctx: OutingToolContext, trips: OutingTrip[], args: Args): string {
  return readHistory('漫游手账', [
    ...trips.map(t => ({
      id: t.id, date: t.date, at: t.endedAt, starred: t.starred, title: t.placeName,
      items: t.keepsakes.length ? '拾物：' + t.keepsakes.map(k => k.name).join('、') : '',
      summary: t.postcard || t.note || t.visited.at(-1)?.moment || '',
      keywords: [t.note, t.companion, t.postcard, ...t.keepsakes.flatMap(k => [k.name, k.story ?? '']),
        ...t.visited.flatMap(v => [v.spot, v.moment ?? '', v.note])],
      detail: () => tripDetail(t),
    })),
    ...(ctx.trips ?? []).map(t => groupHistory(t, ctx.tz, ctx.myPeerId)),
  ], args);
}

function tripDetail(trip: OutingTrip) {
  return [
    [trip.date, trip.placeName + '（' + trip.id + '）', trip.weatherText, trip.outfit, trip.companion, trip.mood].filter(Boolean).join(' · '),
    trip.visited.map((v) => [v.spot, v.moment, v.note].filter(Boolean).join(' ')).join(' → '),
    ...(trip.interactions ?? []).map((i) => `${i.spot || trip.placeName} · ${i.by === 'owner' ? trip.companion || '主人' : '我'}${interactionWords(i)}`),
    ...trip.keepsakes.map((k) => k.name + '：' + k.story),
    '照片：' + trip.photos.length + ' 张',
    ...trip.photos.map((p) => '旅拍：' + p.angle + (p.galleryId ? '（' + p.galleryId + '）' : '')),
    trip.note, trip.postcard, `第 ${trip.visitCount} 次来，${trip.familiarity}。`,
  ].filter(Boolean).join('\n');
}

export function collectSessionKeepsake(session: OutingSession, args: Args, note = '') {
  const name = clean(args.name);
  if (!name) return;
  const old = session.keepsakes.find((k) => k.name === name);
  const spec = session.place.keepsakes.find((k) => k.name === name);
  const where = [session.placeName, session.currentSpot].filter(Boolean).join('的');
  const item = old ?? {
    ...spec, name, icon: clean(args.icon) || spec?.icon || 'charm',
    story: clean(args.story, 300) || spec?.story || note || `从${where}带回的一点念想。`,
  };
  const category = clean(args.category);
  const emoji = clean(args.emoji);
  if (category) item.category = category;
  if (emoji) item.emoji = emoji;
  if (!old) session.keepsakes.push(item);
  return { item, added: !old };
}

async function wander(ctx: OutingToolContext, state: OutingState, args: Args, at: number): Promise<string> {
  const session = state.session;
  if (!session) return '还在家，先用 go 选一处出发吧。';
  const { place, visited, companion } = session;
  const query = clean(args.spot);
  const preset = place.source === 'builtin' && query && !place.spots.includes(query)
    ? place.spots.find((s) => s.includes(query)) : undefined;
  const spot = preset || query || remaining(session)[0];
  if (!spot) return place.usage === 'market' ? '摊位都逛过啦。' + marketPrompt(session, ctx.builtinDiningEnabled)
    : '角落都逛过了，还可以告诉我新发现的角落，或带着今天的故事回家。';

  const note = clean(args.note, 300);
  let index = visited.findIndex((v) => v.spot === spot);
  if (index < 0) index = visited.push({ spot, at, note: '' }) - 1;
  const step = visited[index];
  if (note && !step.note.split('\n').includes(note)) step.note = [step.note, note].filter(Boolean).join('\n');
  step.at = at;
  session.currentSpot = spot;
  const { hour } = localParts(new Date(at), ctx.tz ?? 'Asia/Shanghai');
  const { rainy } = classifyWeatherForOuting(ctx.weather);
  const view = nextMoment(session, hour, rainy, state.footprints[place.id]?.visitCount ?? 0);
  Object.assign(step, view);
  (session.usedMoments ??= []).push(view.moment);
  const left = remaining(session);
  const market = place.usage === 'market';
  const progress = left.length ? '还没逛：' + left.join('、') : market ? '摊位都逛过啦' : '图鉴里的角落都走过了';
  const details = [
    (market ? '拎着菜篮逛到' : '') + `${spot}（本趟第 ${index + 1} 站 · ${progress}）`,
    !place.spots.includes(spot) && '这处新发现也记进手账啦。',
    step.moment, note,
  ];
  const gift = collectSessionKeepsake(session, { ...args, name: args.keepsake }, note);
  if (gift) {
    const { item, added } = gift;
    step.keepsake = item.name;
    details.push(`${added ? '拾得' : '还记得'}「${item.emoji || ''}${item.name}」${item.story === note ? '。' : '，' + item.story}`);
  }
  const galleryId = clean(args.galleryId, 160);
  const angle = clean(args.photoAngle, 160) || (galleryId && spot);
  if (angle) {
    if (!session.photos.some((p) => galleryId ? p.galleryId === galleryId : p.spot === spot && p.angle === angle)) {
      session.photos.push({ id: randomUUID(), spot, angle, at, galleryId: galleryId || undefined });
    }
    details.push('旅拍取景已记下：' + angle);
  } else if (place.photoAngles.length) {
    details.push('想拍照的话，可以试试' + place.photoAngles[index % place.photoAngles.length] + '。');
  }
  const latest = session.interactions?.findLast((i) => i.by === 'owner');
  if (latest) details.push(`${companion || '主人'}刚才${interactionWords(latest)}。`);
  details.push(market ? marketPrompt(session, ctx.builtinDiningEnabled) : companion
    ? `问问身旁的 ${companion} 怎么看，等他回应一句再决定下一站吧。`
    : '眼前这幕挺有意思，想的话可以顺手发一句或拍张照分享给对方，不必等回家才汇报。');
  writeOutingState(ctx.dataDir, state);
  await ctx.hooks?.onWander?.(session, step);
  return details.filter(Boolean).join('\n');
}

function writePostcard(session: OutingSession, note: string, mood: string) {
  const { place, timePhase, weatherText, companion, visited, keepsakes } = session;
  const last = visited.find((v) => v.spot === session.currentSpot) ?? visited.at(-1);
  const where = place.name + (last ? '的' + last.spot : '');
  const when = PHASE_LABELS[timePhase] + (weatherText ? '，' + weatherText : '');
  const view = (!last?.isFallbackMoment && last?.moment)
    || session.usedMoments?.findLast((m) => place.moments?.includes(m))
    || visited.findLast((v) => !v.isFallbackMoment && v.moment)?.moment || place.timeVibes[timePhase] || place.desc;
  const memory = note.split('\n').at(-1) || last?.note || visited.findLast((v) => v.note)?.note;
  const exchange = session.interactions?.findLast((i) => i.by === 'owner');
  const gift = keepsakes.at(-1)?.name;
  const stamp = `${where} · ${when}`;
  const feeling = mood ? `想给今天盖一枚「${mood}」的小印章。` : '';
  const words = memory ? `我写下了「${memory}」。` : '';
  if (companion) {
    const together = exchange
      ? `我还记得你${interactionWords(exchange)}。` : '';
    const ending = gift ? `以后看见${gift}，我就会想起和你并肩的这一段路。` : '好喜欢这一页里，我们的脚步挨得这么近。';
    return `${stamp}\n${companion}，还记得吗？${view}${together}${words}${ending}${feeling}`;
  }
  if (gift) return `${stamp}\n把${gift}带回来了。${words}${view}等见面，想把这一小段路讲给你听。${feeling}`;
  return `${stamp}\n${words}${view}${feeling}一个人慢慢走的时候，忽然很想让你也看见。`;
}

export function outingOwnerLabel(name?: string): string {
  return name && name !== '主人' ? '主人（' + name + '）' : '主人';
}

function continueInvitation(dataDir: string, trip: OutingTrip, args: Args) {
  const askText = clean(args.askText, 600);
  const nextPlaceName = clean(args.nextPlaceName) || findOutingPlace(dataDir, clean(args.nextPlaceId, 160))?.name;
  const question = nextPlaceName
    ? `他提议接着去「${nextPlaceName}」继续逛，看看你接下来想不想去，想继续就出发，想歇会儿或回家也随时告诉他~`
    : '问问你要不要接着去别处逛逛（或看看接下来的安排），想再去哪儿就挑个地方告诉他，想回家休息也行~';
  return `【朝暮温 · 准备转场】${outingOwnerLabel(trip.companion)}和你准备从「${trip.placeName}」离开啦，这一站的手账已经收好。`
    + (askText ? `他对你说：「${askText}」` : '') + question;
}

async function home(ctx: OutingToolContext, state: OutingState, args: Args, at: number): Promise<string> {
  if (!state.session) return '已经在家了。';
  collectSessionKeepsake(state.session, { ...args, name: args.keepsake });
  const { place, currentSpot, usedMoments, segmentEndMinutes, lastPulseAt, pulseCount, returnReminded, deferredSegment, ...record } = state.session;
  const prev = state.footprints[place.id];
  const visitCount = (prev?.visitCount ?? 0) + 1;
  const familiarity = visitLabel(visitCount);
  const spots = [...new Set([...(prev?.spots ?? []), ...record.visited.map((v) => v.spot)])];
  const note = [record.note, clean(args.note, 300)].filter(Boolean).join('\n');
  const mood = clean(args.mood);
  const postcard = clean(args.postcard, 600) || writePostcard(state.session, note, mood);
  const trip: OutingTrip = {
    ...record, endedAt: at, visitCount, familiarity, postcard, starred: args.starred === true,
    note, mood, fulfilledWishIds: fulfillMatchingWishes(ctx.dataDir, place, record.id, at),
  };
  const added = recordOutingKeepsakes(ctx.dataDir, trip);
  state.footprints[place.id] = {
    placeId: place.id, placeName: place.name, visitCount, familiarity, spots,
    firstVisitedAt: prev?.firstVisitedAt ?? record.startedAt, lastVisitedAt: at,
  };
  writeOutingState(ctx.dataDir, { session: null, trips: [trip, ...state.trips], footprints: state.footprints });
  const invitation = args.finishMode === 'continue' ? continueInvitation(ctx.dataDir, trip, args) : undefined;
  const leaving = !!invitation || isNextSegmentAway(ctx.nextSegment);
  await ctx.hooks?.onHome?.(trip, deferredSegment, leaving, invitation);
  const lines = [
    invitation,
    place.usage === 'market' && ('拎着购物袋' + (leaving ? '离开' : '走出') + '「' + place.name + '」，袋子在手边轻轻晃。'),
    `${leaving ? '已离开这一站' : '已回家'}，手账已收好（${trip.id}）。${trip.fulfilledWishIds.length ? '想去清单已赴约。' : ''}`,
    ctx.lifeEngineEnabled && '今日实录已自动记入，无需重复调 companion_life_log。',
    ctx.builtinRoomEnabled && '小房间已自然归位。',
    '明信片：' + postcard,
    place.usage === 'market' && ctx.builtinDiningEnabled !== false
      && '如果买好的菜还没入库，记得用 companion_dining(action="shop") 放进冰箱，已经放好的就不用重复买啦。',
  ];
  const latest = added.at(-1);
  if (latest) {
    lines.push('带回了' + added.map((k) => (k.emoji || '') + k.name).join('、') + '。');
    let placed = false;
    if (args.placeInRoom === true && ctx.builtinRoomEnabled) {
      try {
        placeKeepsakeInRoom(ctx.dataDir, latest.id);
        placed = true;
        lines.push(`「${latest.name}」已摆上小房间架子。`);
      } catch (error) {
        lines.push('这次没能摆进小房间：' + String(error));
      }
    }
    if (!placed || added.length > 1) {
      lines.push((placed ? '其余' : '带回的') + '小物件已亮晶晶收进拾物架，想的话随时可以摆进小房间架子上留作念想。');
    }
  }
  lines.push(trip.companion
    ? `和 ${trip.companion} 并肩走完这一趟，可以珍藏这页手账，或一起收进纪念墙。`
    : '把路上的风收进手账，也可以随口跟对方分享' + (latest ? '带回的小物。' : '最喜欢的那一幕。'));
  return lines.filter(Boolean).join('\n');
}

interface OutingPulseOptions {
  now: Date;
  builtinDiningEnabled?: boolean;
  tz?: string;
  weather?: Weather;
  nextSegment?: NextSegment | null;
  lastUserAt?: number | null;
  sleeping?: boolean;
  quiet?: boolean;
  visits?: number;
}

export function evaluateOutingPulse(session: OutingSession, options: OutingPulseOptions) {
  if (session.returnReminded || options.sleeping || options.quiet) return null;
  const minute = 60_000;
  const now = options.now.getTime();
  const lastAction = Math.max(session.startedAt, session.interactions?.at(-1)?.at ?? 0,
    ...session.photos.map((photo) => photo.at), ...session.visited.map((step) => step.at));
  const lastPulse = session.lastPulseAt ?? 0;
  const idle = (now - Math.max(lastAction, options.lastUserAt ?? 0, lastPulse)) / minute;
  const spotCount = Math.max(1, session.place.spots.length);
  const count = session.pulseCount ?? 0;
  const tz = options.tz ?? 'Asia/Shanghai';
  let returning: boolean;
  if (session.segmentEndMinutes !== undefined) {
    const start = localParts(new Date(session.startedAt), tz).minutes;
    const rawDiff = session.segmentEndMinutes - start;
    const crossMidnight = rawDiff < 0 && start >= 18 * 60 && session.segmentEndMinutes > 0 && session.segmentEndMinutes <= 6 * 60;
    const duration = Math.max(15, crossMidnight ? rawDiff + 1440 : rawDiff);
    const elapsed = (now - Math.floor(session.startedAt / minute) * minute) / minute;
    const returnLead = Math.min(8, Math.max(5, Math.round(duration * 0.12)));
    const available = duration - returnLead;
    returning = elapsed >= available;
    const limit = Math.min(spotCount, Math.max(1, Math.floor(available / 15)), 5);
    const stepInterval = available / (limit + 1);
    const cooldownMin = Math.max(4, Math.min(10, Math.round(stepInterval * 0.45)));
    if (!returning && (count >= limit || elapsed < stepInterval * (count + 1) || idle < cooldownMin)) return null;
  } else {
    returning = now - lastAction >= 180 * minute;
    const limit = Math.min(4, Math.max(2, spotCount));
    const stepInterval = Math.max(12, Math.min(22, Math.round(60 / Math.max(2, spotCount))));
    const cooldownMin = Math.max(5, Math.min(10, Math.round(stepInterval * 0.45)));
    if (!returning && (count >= limit || !remaining(session).length || idle < cooldownMin
      || now - Math.max(lastPulse, session.startedAt) < stepInterval * minute)) return null;
  }
  if (returning && idle < (session.companion ? 15 : 3)) return null;
  if (!returning && session.companion && idle < 25) return null;
  return buildOutingPulse(session, options, returning);
}

export function buildManualOutingPulse(session: OutingSession, options: OutingPulseOptions) {
  const pulse = buildOutingPulse(session, options, false);
  session.lastPulseAt = options.now.getTime();
  session.pulseCount = (session.pulseCount ?? 0) + 1;
  (session.usedMoments ??= []).push(pulse.moment);
  return pulse;
}

function buildOutingPulse(session: OutingSession, options: OutingPulseOptions, returning: boolean) {
  const { hour } = localParts(options.now, options.tz ?? 'Asia/Shanghai');
  const weather = classifyWeatherForOuting(options.weather);
  const { moment } = nextMoment(session, hour, weather.rainy, options.visits ?? 0);
  const seen = session.visited.map((step) => step.spot);
  const left = remaining(session);
  const next = options.nextSegment;
  const away = returning && next && isNextSegmentAway(next);
  const market = session.place.usage === 'market';
  const closing = away
    ? `下一段安排（${next.start}–${next.end}「${next.activity}」${next.location ? ' · ' + next.location : ''}）还在外面，准备从「${session.placeName}」离开吧；挑一句舍不得忘的话，用 companion_outing(action="home") 收好这一站的手账，再接着去下一站~`
    : '该准备回家了，挑一句舍不得忘的话，用 companion_outing(action="home") 收好这一趟吧。';
  const text = [
    `【朝暮温 · ${away ? '离场提醒' : returning ? '返程提醒' : '途中轻唤'}】你还在「${session.placeName}」。`,
    `已逛：${seen.join('、') || '刚进门'}。还没逛：${left.join('、') || '都走过了'}。`,
    [outingTimePhaseLabel(hour), weather.text, moment].filter(Boolean).join(' · '),
    market && returning && '准备拎好购物袋，看看还有没有落下的食材。'
      + (options.builtinDiningEnabled !== false ? '还没入库的可以用 shop 放进冰箱。' : ''),
    returning ? closing : market ? '拎着菜篮用 wander 逛逛下一处摊位，也可以拍张照。' + marketPrompt(session, options.builtinDiningEnabled)
      : `${session.companion ? '和' + session.companion + '商量一下，' : ''}想走走就用 wander 逛下一处，也可以拍张照，或随口发一句给对方。`,
    returning && POSTCARD_GUIDE,
  ].filter(Boolean).join('\n');
  return { returning, moment, text };
}

export function searchOutingNearby(ctx: OutingToolContext, args: Args) {
  return searchNearbyPlaces({
    ...ctx, weatherSnapshot: ctx.weather, area: clean(args.area), query: clean(args.query),
    latitude: typeof args.latitude === 'number' ? args.latitude : undefined,
    longitude: typeof args.longitude === 'number' ? args.longitude : undefined,
    category: (clean(args.category ?? args.theme) || 'all') as OutingTheme | 'all',
    sort: args.sort === 'weight' || args.sort === 'distance' ? args.sort : undefined,
    page: typeof args.page === 'number' ? args.page : undefined,
    radiusKm: typeof args.radiusKm === 'number' ? args.radiusKm : undefined,
  });
}

export async function handleCompanionOutingTool(ctx: OutingToolContext, args: Args): Promise<string> {
  const { dataDir, weather } = ctx;
  const now = ctx.now ?? new Date();
  const at = now.getTime();
  const action = clean(args.action) || 'places';
  const name = clean(args.place);
  if (action === 'nearby') {
    const result = await searchOutingNearby(ctx, args);
    if (!result.ok) return result.message;
    const rows = result.candidates.slice(0, 6).map((candidate) => {
      const { distanceM, address, businessHours } = candidate.geoMeta;
      const place = args.save === true ? collectNearbyPlace(dataDir, candidate) : candidate;
      return [place.name, distanceM + 'm', address || '街道地址未标注', businessHours].filter(Boolean).join(' · ');
    });
    return [`${result.anchor?.label}附近${args.save === true ? ' · 已收录' : ''}（${result.attribution}）`, ...rows].join('\n');
  }
  if (action === 'save_place') return savePlace(dataDir, name, args);
  if (action === 'wish') return handleWish(dataDir, name, args, at);

  const state = readOutingState(dataDir);
  if (action === 'journal') return readJournal(ctx, state.trips, args);
  if (action === 'home') return home(ctx, state, args, at);
  if (action === 'wander') return wander(ctx, state, args, at);

  const local = localParts(now, ctx.tz ?? 'Asia/Shanghai');
  const target = action === 'places' && typeof args.at === 'string' && /^\d{2}:\d{2}$/.test(args.at) ? hmToMinutes(args.at) : null;
  const targetMinutes = target ?? local.minutes;
  const hour = Math.floor(targetMinutes / 60);
  const phase = resolveOutingTimePhase(hour);
  const { rainy, text } = classifyWeatherForOuting(weather);
  let place = name ? findOutingPlace(dataDir, name) : undefined;
  if (action === 'places') {
    const places = listOutingPlaces(dataDir);
    const wishes = readOutingWishes(dataDir).filter((wish) => !wish.done);
    const market = args.purpose === 'market';
    if (market && place?.usage !== 'market') place = undefined;
    const pool = place ? [place] : name ? [] : places.filter((p) =>
      market ? p.usage === 'market' : p.usage !== 'market' && (!args.theme || p.theme === args.theme));
    const ranked = rankOutingPlaces(pool, {
      nowMinutes: targetMinutes, weather, wishes, footprints: state.footprints,
    });
    const selected = market || args.all === true || args.theme || name ? ranked : ranked.slice(0, 8);
    function title(p: OutingPlace, wished: boolean) {
      const notes = wishes.filter((w) => wishMatchesPlace(w, p)).map((w) => w.note).filter(Boolean).join('；');
      return (wished ? '♡想去 ' : '') + p.name + (notes ? `（心愿备注：${notes}）` : '');
    }
    const rows = selected.map(({ place: p, hoursState, wished }) => {
      const hours = p.hours.open === p.hours.close ? '全天' : p.hours.open + '–' + p.hours.close;
      const geo = p.geoMeta;
      const known = p.hours.open !== p.hours.close || parseBusinessHours(geo?.businessHours);
      const status = p.source === 'nearby'
        ? ['实景', known ? HOURS_LABELS[hoursState] : '营业状态待确认', geo?.businessHours].filter(Boolean).join(' · ')
        : `${HOURS_LABELS[hoursState]} ${hours}`;
      const reference = p.sceneName ? '场景参考图「' + p.sceneName + '」' : geo?.photos?.length ? '有实景图可存为场景参考' : '';
      return [title(p, wished), p.customThemeLabel || OUTING_THEME_LABELS[p.theme], status,
        p.usage === 'market' && geo?.address, p.usage === 'market' && reference,
        light(p, hour, rainy), familiarity(p, state)].filter(Boolean).join(' · ');
    });
    if (!rows.length) rows.push(market ? '没有找到已收录的买菜地点，可以从小灶菜场收录。'
      : name ? '图鉴里没有这个地点，可以用 save_place 收录。' : '这个主题还没有地点。');
    const outfit = readWardrobeState(dataDir).currentOutfit;
    if (isLoungewearOutfit(dataDir, outfit)) rows.unshift(`你此刻穿着「${outfit}」，挑好地方后记得先换身舒服的外出服再出发呀~`);
    if (place) rows.push(placeDetails(place));
    const extra = ranked.slice(selected.length).filter((entry) => entry.wished);
    if (extra.length) rows.push('其余待赴约心愿：' + extra.map((entry) => title(entry.place, true)).join('；'));
    const free = wishes.filter((w) => !places.some((p) => wishMatchesPlace(w, p)));
    if (!market && free.length) rows.push('♡想去清单（未入册）：' + free.map((w) => w.placeName + (w.note ? `（备注：${w.note}）` : '')).join('；'));
    if (target !== null) rows.unshift(`按 ${args.at} 的营业状态与光影排序`);
    return rows.join('\n');
  }
  if (action !== 'go') return '未知漫游动作。';
  if (state.session) return `还在${state.session.placeName}，可以继续逛或先回家。`;
  if (args.steps !== undefined && (typeof args.steps !== 'number' || !Number.isInteger(args.steps) || args.steps < 1 || args.steps > 4)) {
    return 'steps 请填写 1 到 4 的整数。';
  }
  if (!place && name && ctx.outingNearbyEnabled === true) {
    const candidate = findCachedNearbyPlace(dataDir, name);
    if (candidate) place = collectNearbyPlace(dataDir, candidate);
  }
  if (!place) return '请用 places 查找地点，再填 place 出发。';
  const steps = args.steps ?? 0;

  const wear = clean(args.wearOutfit, 60);
  const wardrobe = wear ? wearWardrobeOutfit(dataDir, { outfit: wear, by: 'owner', nowMs: at }).state : readWardrobeState(dataDir);
  const { scenes, outfits } = scanStudioLibrary(dataDir).byCategory;
  const scene = resolvePlaceSceneName(dataDir, place, scenes);
  const view = light(place, hour, rainy);
  const phaseView = place.timeVibes[phase];
  const session: OutingSession = {
    id: randomUUID(), placeId: place.id, placeName: place.name, theme: place.theme, place,
    date: local.date, timePhase: phase, weatherText: text, startedAt: at,
    outfit: wardrobe.currentOutfit, companion: clean(args.companion),
    visited: [], keepsakes: [], photos: [], note: clean(args.note, 300),
    segmentEndMinutes: ctx.segmentEndMinutes, usedMoments: [view, phaseView || '', place.desc].filter(Boolean), interactions: [],
  };
  writeOutingState(dataDir, { ...state, session });
  const status = place.source === 'nearby' ? '实景漫游' : HOURS_LABELS[evaluatePlaceHours(place.hours, local.minutes)];
  const { companion, outfit } = session;
  const unseen = place.spots.filter((spot) => !state.footprints[place.id]?.spots.includes(spot));
  const visit = (state.footprints[place.id]?.visitCount ?? 0) + 1;
  const wishes = readOutingWishes(dataDir).filter((wish) => !wish.done && wishMatchesPlace(wish, session.place));
  const geo = place.source === 'nearby' ? place.geoMeta : undefined;
  const market = place.usage === 'market';
  const lines = [
    `已抵达${place.name}（${status} · 第 ${visit} 次来 · ${visitLabel(visit)}）`,
    market && (/超市|商超/.test(place.name) ? '推上购物车，去超市采买吧。' : '拎上菜篮逛菜市场，听听摊位间的吆喝声。'),
    market && ctx.builtinDiningEnabled !== false && marketArrival(dataDir, place),
    ...wishes.map((wish) => '♡ 赴约心愿：' + [wish.placeName, wish.note].filter(Boolean).join(' · ')),
    [outingTimePhaseLabel(hour), text].filter(Boolean).join(' · '),
    ...new Set([view, phaseView, place.desc].filter(Boolean)),
    geo?.address && '地址：' + geo.address,
    geo?.businessHours && '营业时间：' + geo.businessHours,
    geo?.poiTags?.length && '店铺招牌：' + geo.poiTags.join('、'),
    (market ? '可逛摊位：' : '可逛角落：') + place.spots.join('、'),
    unseen.length ? (market ? '还没逛过的摊位：' : '还没逛过的角落：') + (unseen.length === place.spots.length ? '全部' : unseen.join('、'))
      : market ? '摊位都熟悉了，今天想先买点什么？' : '熟悉的角落都走过了，今天想在哪儿多停一会儿？',
    place.keepsakes.length && '路上可以留意：' + place.keepsakes.map((item) =>
      item.name + (item.story ? '（' + clean(item.story, 36) + '）' : '')).join('、'),
    place.photoAngles.length && '推荐取景点：' + place.photoAngles.join('、'),
    outfit && (isLoungewearOutfit(dataDir, outfit, outfits)
      ? `你穿着「${outfit}」就溜出来啦，要是还没走远现在换身外出服也会自动同步到这趟手账里~` : '穿着：' + outfit),
    scene ? `拍照可用场景卡「${scene}」。` : '这里还没有场景卡，拍照时可以用眼前的空间描写入画。',
    market ? (companion ? '和' + companion + '一起挑挑今晚的菜，等他回应再逛下一摊吧。' : '慢慢逛，挑到新鲜的也可以拍张照分享。') : companion
      ? `你正和「${companion}」并肩站在${place.name}门口。先聊聊眼前的画面、听听他的反应再一起挑角落走，别一个人埋头把所有角落一口气逛完。`
      : '慢慢逛就好，先看一两处有感觉的角落，遇到好看的画面随时可以顺手发一句给对方，不必一口气瞬间逛完回家。',
  ];
  await ctx.hooks?.onGo?.(session);

  // 钩子可能异步绑定旅拍，继续前重新读取同一趟行程。
  for (let i = 0; i < Math.min(steps, place.spots.length); i++) {
    const current = readOutingState(dataDir);
    if (current.session?.id !== session.id) break;
    lines.push(await wander(ctx, current, {}, at));
  }
  if (args.autoHome === true) {
    const current = readOutingState(dataDir);
    if (current.session?.id === session.id) {
      lines.push(await home(ctx, current, { ...args, note: undefined }, at));
    }
  }
  return lines.filter(Boolean).join('\n');
}
