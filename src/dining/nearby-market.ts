import { findCachedNearbyPlace, parseBusinessHours, photoUrl, searchNearbyPlaces, type NearbyOptions } from '../outing/nearby.ts';
import { listOutingPlaces, readOutingNearbySecrets, saveBuiltinPlaceOverride, saveCustomOutingPlace } from '../outing/store.ts';
import type { OutingNearbySearchResult, OutingPlace } from '../outing/types.ts';
import type { DiningMarket, MarketKind } from './types.ts';

type MarketOptions = NearbyOptions & { kind?: MarketKind; diningNearbyMarketEnabled?: boolean };
type MarketResult = Omit<OutingNearbySearchResult, 'candidates'> & { markets: DiningMarket[] };

export function marketDetails(name: string, favorite?: DiningMarket, cacheDir?: string): Partial<DiningMarket> | undefined {
  if (favorite?.name === name) return favorite;
  if (!cacheDir) return;
  const saved = savedMarkets(cacheDir).find(m => m.name === name);
  if (saved) return { ...saved, sceneRef: saved.sceneName };
  const place = findCachedNearbyPlace(cacheDir, name);
  if (place?.name !== name) return;
  const { address, businessHours } = place.geoMeta;
  return { address, businessHours };
}

export function savedMarkets(dir: string) {
  return listOutingPlaces(dir).filter(p => p.usage === 'market' && (!p.builtin || p.overridden)).map(({ id, name, geoMeta, sceneName }) => ({
    id, name, address: geoMeta?.address, businessHours: geoMeta?.businessHours, sceneName,
    photos: geoMeta?.photos?.map(photo => photo.url),
  }));
}

function marketSpots(market: DiningMarket) {
  const name = market.kind && market.kind !== 'all' ? market.kind : market.name;
  if (/烘焙|面包|蛋糕|甜品|西点|bakery|pastry/i.test(name)) return ['现烤面包架', '甜品冷柜', '试吃台', '打包角'];
  if (/水果|鲜果|果店|fruit/i.test(name)) return ['时令鲜果架', '现切水果角', '果汁吧', '称重台'];
  if (/超市|商超|supermarket/i.test(name)) return ['生鲜蔬果区', '肉禽水产区', '乳品冷柜', '干货调料架', '现切水果角'];
  return ['生鲜蔬果摊', '肉禽水产区', '干货调料铺', '现切水果角'];
}

export function collectMarketOuting(dir: string, value: unknown) {
  const market = normalizeMarket(value);
  if (!market) throw new Error('请填写菜场名称');
  const cached = findCachedNearbyPlace(dir, market.id || market.name);
  const providerId = market.id || cached?.geoMeta.providerId;
  const places = listOutingPlaces(dir);
  const previous = places.find(p => providerId && (p.geoMeta?.providerId || p.geoMeta?.osmId) === providerId)
    ?? places.find(p => p.name.toLowerCase() === market.name.toLowerCase());
  const geo = { ...previous?.geoMeta, ...cached?.geoMeta };
  const businessHours = market.businessHours ?? geo.businessHours;
  const spots = marketSpots(market);
  const input: Partial<OutingPlace> & { name: string } = {
    ...cached, ...previous, name: market.name, usage: 'market', source: 'nearby', theme: 'street', customThemeLabel: '买菜与生鲜',
    spots: previous?.usage === 'market' ? previous.spots : spots,
    desc: previous?.desc || '拎上菜篮，从' + spots[0] + '慢慢逛起。',
    hours: parseBusinessHours(businessHours) ?? previous?.hours ?? { open: '00:00', close: '00:00' },
    sceneName: market.sceneRef ?? previous?.sceneName,
    geoMeta: {
      ...geo, providerId: providerId ?? geo.providerId, businessHours, address: market.address ?? geo.address,
      distanceM: market.distanceM ?? geo.distanceM, rating: market.rating ?? geo.rating,
      photos: market.photos.length ? market.photos.map(url => ({ url })) : geo.photos,
    },
  };
  const place = previous?.builtin
    ? saveBuiltinPlaceOverride(dir, previous.id, input)
    : saveCustomOutingPlace(dir, input);
  return { ok: true, place, alreadySaved: previous?.usage === 'market' };
}

export async function searchNearbyMarkets(options: MarketOptions): Promise<MarketResult> {
  const { dataDir, outingNearbyEnabled, diningNearbyMarketEnabled, kind, marketKind = kind ?? 'all' } = options;
  const empty = { ok: false, cached: false, markets: [], page: 1, hasMore: false };
  if (!outingNearbyEnabled || diningNearbyMarketEnabled === false) {
    return { ...empty, message: '请先开启附近实景探索和小灶附近菜场。' };
  }
  if (!['all', 'market', 'supermarket', 'fruit', 'bakery'].includes(marketKind)) {
    return { ...empty, message: '请选择有效的菜场类型。' };
  }
  const amapKey = options.amapKey?.trim() || (dataDir ? readOutingNearbySecrets(dataDir).amapKey : undefined);
  const { candidates, ...result } = await searchNearbyPlaces({
    ...options, marketKind, amapKey, category: 'all', sort: options.sort ?? 'distance',
  });
  const markets = candidates.map(({ name, geoMeta }) => ({
    ...(marketKind !== 'all' && { kind: marketKind }),
    id: geoMeta.providerId, name, address: geoMeta.address, distanceM: geoMeta.distanceM,
    businessHours: geoMeta.businessHours, rating: geoMeta.rating, photos: geoMeta.photos?.map(p => p.url) ?? [],
  }));
  const message = result.ok ? result.attribution + ' · 距离为直线距离。'
    : result.provider ? '附近暂时没有找到合适的店铺，试试扩大半径。' : result.message;
  return { ...result, message, markets };
}

export function normalizeMarket(value: unknown): DiningMarket | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const row = value as Record<string, unknown>;
  const text = (s: unknown, limit = 80) => typeof s === 'string' ? s.trim().replace(/\s+/g, ' ').slice(0, limit) : '';
  const name = text(row.name);
  if (!name) return;
  const photos = new Set<string>();
  for (const raw of Array.isArray(row.photos) ? row.photos : []) {
    const url = photoUrl(raw);
    if (url && url.href.length <= 2000 && !url.searchParams.has('key')) photos.add(url.href);
    if (photos.size === 8) break;
  }
  const kind = row.kind;
  return {
    ...(kind === 'market' || kind === 'supermarket' || kind === 'fruit' || kind === 'bakery' ? { kind } : {}),
    name, photos: [...photos],
    id: text(row.id, 120) || undefined, address: text(row.address, 200) || undefined,
    businessHours: text(row.businessHours, 300) || undefined, sceneRef: text(row.sceneRef) || undefined,
    rating: text(row.rating, 24) || undefined,
    distanceM: typeof row.distanceM === 'number' && Number.isFinite(row.distanceM) && row.distanceM >= 0
      ? Math.round(row.distanceM) : undefined,
  };
}
