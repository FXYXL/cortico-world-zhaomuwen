import { setTimeout as delay } from 'node:timers/promises';
import { sniffStudioImage } from '../studio/library.ts';
import type { WeatherSnapshot } from '../weather.ts';
import { parseBusinessHours } from './business-hours.ts';
import { fromGcj02, toGcj02 } from './gcj02.ts';
import { scenes } from './nearby-scenes.ts';
import { listOutingPlaces, readOutingNearbySecrets, saveCustomOutingPlace } from './store.ts';
import type {
  OutingNearbyCandidate, OutingNearbyMapInput, OutingNearbyMapResult, OutingNearbySearchInput,
  OutingNearbySearchResult, OutingPoiPhotosResult, OutingPlace, OutingTheme,
} from './types.ts';

export { parseBusinessHours };

type Anchor = NonNullable<OutingNearbySearchResult['anchor']>;
type Category = OutingTheme | 'all';
export interface NearbyOptions extends OutingNearbySearchInput {
  marketKind?: 'all' | 'market' | 'supermarket' | 'fruit' | 'bakery';
  dataDir?: string;
  amapKey?: string;
  outingNearbyEnabled?: boolean;
  outingNearbyAnchor?: string;
  outingNearbyRadiusKm?: number;
  weatherSnapshot?: Partial<WeatherSnapshot> | null;
  weatherCity?: string;
  fetchImpl?: typeof fetch;
}

export const NEARBY_DISABLED = '附近实景探索未开启，可继续用 places 查看城中图鉴';
const TTL = 15 * 60_000;
const anchors = new Map<string, { expires: number; anchor: Anchor }>();
type Provider = NonNullable<OutingNearbySearchResult['provider']>;
type Matches = { provider: Provider; candidates: OutingNearbyCandidate[]; hasMore: boolean };
const AMAP_PAGE_SIZE = 20;
const results = new Map<string, Matches & { expires: number; dir: string }>();
const poiPhotos = new Map<string, { expires: number; result: Promise<OutingPoiPhotosResult> }>();
let nextLookup = 0;

export function clearNearbyCache() {
  anchors.clear();
  results.clear();
  poiPhotos.clear();
}

function prune(cache: Map<string, { expires: number }>) {
  for (const [key, entry] of cache) {
    if (entry.expires <= Date.now() || cache.size > 64) cache.delete(key);
  }
}

function text(value: unknown, limit = 80): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : '';
}

export function photoUrl(value: unknown): URL | undefined {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value) || !URL.canParse(value)) return;
  const url = new URL(value);
  if (url.username || url.password || url.port || !/^(?:[a-z0-9-]+\.)+(?:amap|autonavi|alicdn)\.com$/.test(url.hostname)) return;
  return url;
}

const MAX_PHOTO_BYTES = 6 * 1024 * 1024;

export async function fetchNearbyPhotoDataUrl(url: string, fetchImpl: typeof fetch = fetch): Promise<
  { ok: true; dataUrl: string; mime: string; bytes: Buffer } | { ok: false; message: string }
> {
  try {
    const target = photoUrl(url);
    if (!target) {
      return { ok: false, message: '仅支持高德官方图床的实景照片。' };
    }
    const response = await fetchImpl(target.href, { redirect: 'error', signal: AbortSignal.timeout(6000) });
    const tooLarge = { ok: false, message: '实景照片不能超过 6 MiB。' } as const;
    if (!response.ok || !response.body || response.redirected) {
      await response.body?.cancel();
      return { ok: false, message: '暂时无法读取实景照片。' };
    }
    if (Number(response.headers.get('content-length')) > MAX_PHOTO_BYTES) {
      await response.body.cancel();
      return tooLarge;
    }
    // 分块限制解压后的实际大小，不能只信任响应头。
    const chunks: Uint8Array[] = [];
    let total = 0;
    for await (const chunk of response.body) {
      total += chunk.byteLength;
      if (total > MAX_PHOTO_BYTES) return tooLarge;
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks, total);
    const mime = sniffStudioImage(bytes)?.mime;
    const declared = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!mime || (declared && declared !== mime)
      || (mime === 'image/png' && bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')
      || (mime === 'image/gif' && !/^GIF8[79]a$/.test(bytes.toString('latin1', 0, 6)))) {
      return { ok: false, message: '实景照片格式无效。' };
    }
    return { ok: true, dataUrl: `data:${mime};base64,${bytes.toString('base64')}`, mime, bytes };
  } catch {
    return { ok: false, message: '实景照片加载失败，请稍后再试。' };
  }
}

function coordinates(lat: unknown, lon: unknown) {
  const number = (v: unknown) => typeof v === 'number' ? v : text(v) ? Number(v) : NaN;
  const latitude = number(lat);
  const longitude = number(lon);
  if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) return { latitude, longitude };
}

const keyHint = '可在配置中填入免费的高德地图 Web 服务 Key 以获得国内极速稳定体验。';
const mirrors = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

async function request(fetchImpl: typeof fetch, url: string, timeout: number, body?: URLSearchParams) {
  const response = await fetchImpl(url, {
    headers: { 'User-Agent': 'CorticoZhaomuwen/1.0' },
    signal: AbortSignal.timeout(timeout),
    ...(body && { method: 'POST', body }),
    ...(url.startsWith('https://restapi.amap.com/') && { redirect: 'error' as const }),
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

async function amap(fetchImpl: typeof fetch, key: string, path: string, params: Record<string, string>) {
  const url = 'https://restapi.amap.com/v3/' + path + '?' + new URLSearchParams({ ...params, key });
  const data = await request(fetchImpl, url, 9000);
  if (String(data?.status) !== '1') throw new Error('高德查询失败');
  return data;
}

function amapPoint(location: unknown) {
  const [lon, lat] = text(location).split(',');
  const point = coordinates(lat, lon);
  return point && fromGcj02(point);
}

// 先检查原始响应，再截取展示字段，避免上游回显的请求地址带出部分密钥。
function echoesKey(value: unknown, key: string): boolean {
  if (typeof value === 'string') return value.includes(key) || value.includes(encodeURIComponent(key));
  return !!value && typeof value === 'object' && Object.values(value).some((v) => echoesKey(v, key));
}

async function nominatim(fetchImpl: typeof fetch, params: Record<string, string>) {
  // 地址解析和周边兜底共用每秒一次的请求额度。
  const now = Date.now();
  const start = Math.max(now, nextLookup);
  nextLookup = start + 1000;
  if (start > now) await delay(start - now);
  const base = process.env.CORTICO_NOMINATIM_URL || 'https://nominatim.openstreetmap.org/search';
  const query = new URLSearchParams({ format: 'jsonv2', 'accept-language': 'zh-CN', ...params });
  const hits = await request(fetchImpl, base + '?' + query, 7000);
  if (!Array.isArray(hits)) throw new Error('地点数据无效');
  return hits;
}

function failure(error: unknown) {
  if (error instanceof Error) {
    if (/timeout|timed out|abort/i.test(error.name + error.message) || error.message === '504') return '附近实景查询超时，稍后再试试吧。';
    if (error.message === '429') return '地图服务暂时限流，请稍后再试。';
  }
  return '暂时连不上地图服务，请检查网络或稍后再试。';
}

export async function resolveNearbyAnchor(options: NearbyOptions): Promise<Anchor | { message: string }> {
  if (options.outingNearbyEnabled !== true) return { message: NEARBY_DISABLED };
  if (options.latitude !== undefined || options.longitude !== undefined) {
    const point = coordinates(options.latitude, options.longitude);
    return point ? { ...point, label: '地图中心' } : { message: '请提供完整、有效的地图中心坐标。' };
  }
  const { weatherSnapshot: weather, fetchImpl = fetch } = options;
  const area = text(options.area) || text(options.outingNearbyAnchor);
  const coords = coordinates(weather?.latitude, weather?.longitude);
  if (!area && coords) return { ...coords, label: text(weather?.city) || text(options.weatherCity) || '天气所在地' };
  const name = area || text(options.weatherCity);
  if (!name) return { message: '先填写城市、区或商圈，也可以在配置中设置天气城市。' };
  prune(anchors);
  const cacheKey = JSON.stringify([options.dataDir, name, !!options.amapKey?.trim()]);
  const cached = anchors.get(cacheKey);
  if (cached) return cached.anchor;

  let anchor: Anchor | undefined;
  const key = options.amapKey?.trim();
  if (key) {
    try {
      const data = await amap(fetchImpl, key, 'geocode/geo', { address: name });
      const hit = data.geocodes?.[0];
      const point = amapPoint(hit?.location);
      const label = hit?.formatted_address;
      if (point) anchor = { ...point, label: echoesKey(label, key) ? name : text(label) || name };
    } catch {
      // 不转发含请求地址的异常，继续用公开服务解析。
    }
  }
  let message = '';
  if (!anchor && Date.now() >= nextLookup) {
    try {
      const [hit] = await nominatim(fetchImpl, { q: name, limit: '1' });
      const point = coordinates(hit?.lat, hit?.lon);
      if (point) anchor = { ...point, label: text(hit.display_name) || text(hit.name) || name };
    } catch (err) {
      message = failure(err);
    }
  }
  if (!anchor) {
    try {
      const params = new URLSearchParams({ name, count: '1', language: 'zh', format: 'json' });
      const data = await request(fetchImpl, 'https://geocoding-api.open-meteo.com/v1/search?' + params, 7000);
      const hit = data.results?.[0];
      const point = coordinates(hit?.latitude, hit?.longitude);
      if (point) anchor = { ...point, label: text(hit.name) || name };
    } catch (err) {
      message ||= failure(err);
    }
  }
  if (!anchor) return { message: message ? message + keyHint : '没有找到这个锚点，试试更完整的城市或区名。' };
  anchors.set(cacheKey, { anchor, expires: Date.now() + TTL });
  return anchor;
}

function distance(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h = Math.sin((a.latitude - b.latitude) * rad / 2) ** 2
    + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin((a.longitude - b.longitude) * rad / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(Math.min(1, h)));
}

type Point = Pick<Anchor, 'latitude' | 'longitude'>;

const radian = Math.PI / 180;

function mercatorY(latitude: number) {
  return Math.asinh(Math.tan(latitude * radian));
}

/** 在高德投影上计算四边中点，再还原成与候选地点一致的 WGS-84 坐标。 */
function mapBounds(center: Point, zoom: number, width: number, height: number) {
  // 高清图像素翻倍，最高级别时高德不再放大底图。
  const pixels = 256 * 2 ** Math.min(zoom + 1, 17);
  const dx = width * 360 / pixels;
  const dy = height * 2 * Math.PI / pixels;
  const y = mercatorY(center.latitude);
  const latitude = (offset: number) => Math.atan(Math.sinh(y + offset)) / radian;
  return {
    minLat: fromGcj02({ ...center, latitude: latitude(-dy) }).latitude,
    maxLat: fromGcj02({ ...center, latitude: latitude(dy) }).latitude,
    minLon: fromGcj02({ ...center, longitude: center.longitude - dx }).longitude,
    maxLon: fromGcj02({ ...center, longitude: center.longitude + dx }).longitude,
  };
}

function mapPoint(point: Point) {
  const coords = coordinates(point?.latitude, point?.longitude);
  if (!coords || Math.abs(coords.latitude) > 85.05112878) return;
  const { latitude, longitude } = toGcj02(coords);
  return { latitude: Number(latitude.toFixed(6)), longitude: Number(longitude.toFixed(6)) };
}

export async function fetchAmapStaticMap(options: OutingNearbyMapInput & {
  dataDir?: string; amapKey?: string; fetchImpl?: typeof fetch;
}): Promise<OutingNearbyMapResult> {
  try {
    const key = options.amapKey?.trim() || (options.dataDir && readOutingNearbySecrets(options.dataDir).amapKey);
    if (!key) return { ok: false, message: '配置高德 Web 服务 Key 后就能查看街区底图啦。' };
    const anchor = coordinates(options.anchor?.latitude, options.anchor?.longitude);
    const center = anchor && mapPoint(anchor);
    if (!anchor || !center) return { ok: false, message: '请先选一个有效的地图中心。' };
    const size = (n: number | undefined, fallback: number, max: number) =>
      n !== undefined && Number.isFinite(n) ? Math.min(max, Math.max(1, Math.round(n))) : fallback;
    const width = size(options.width, 640, 1024);
    const height = size(options.height, 380, 1024);
    const location = (p: Point) => p.longitude.toFixed(6) + ',' + p.latitude.toFixed(6);
    const markers = ['mid,0x0000FF,中:' + location(center)];
    let fit = 14;
    for (const marker of options.markers ?? []) {
      const point = mapPoint(marker);
      if (!point) continue;
      const dx = Math.abs(point.longitude - center.longitude) / 360;
      const dy = Math.abs(mercatorY(point.latitude) - mercatorY(center.latitude)) / (2 * Math.PI);
      while (fit > 1 && 256 * 2 ** fit * Math.max(dx / width, dy / height) > 0.4) fit--;
      // 高德最多绘制十个标注，未绘制的点仍计入视野。
      if (markers.length >= 10) continue;
      const label = text(marker.label, 1).toUpperCase();
      const tag = /^[A-Z0-9\u4e00-\u9fff]$/.test(label) ? label : String(markers.length);
      markers.push(`mid,0xFFA500,${tag}:${location(point)}`);
    }
    const zoom = size(options.zoom, fit, 17);
    const params = new URLSearchParams({
      key, location: location(center), zoom: String(zoom), size: width + '*' + height, scale: '2', markers: markers.join('|'),
    });
    const response = await (options.fetchImpl ?? fetch)('https://restapi.amap.com/v3/staticmap?' + params, {
      redirect: 'error', signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error();
    const bytes = Buffer.from(await response.arrayBuffer());
    // 高德可能以成功状态码返回含请求信息的错误正文，不能把它当作图片转发。
    if (bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || bytes.includes(key) || bytes.includes(encodeURIComponent(key))) {
      return { ok: false, message: '暂时没拿到街区底图，稍后再试试吧。' };
    }
    return {
      ok: true, dataUrl: 'data:image/png;base64,' + bytes.toString('base64'), zoom,
      center: anchor, bounds: mapBounds(center, zoom, width, height),
    };
  } catch {
    return { ok: false, message: '街区底图暂时加载不了，稍后再试试吧。' };
  }
}

type Scene = typeof scenes[number];
interface Poi extends Pick<OutingNearbyCandidate['geoMeta'], 'photos' | 'rating' | 'cost' | 'poiTags'> {
  point?: Point;
  scene?: Scene;
  id: string;
  name: string;
  address: string;
  city: string;
  district: string;
  businessHours?: string;
  subtype?: string;
  extra?: string;
}

const marketFilters = {
  all: { keywords: '菜市场|农贸市场|生鲜超市|综合超市|水果店|烘焙|甜品', osm: ['amenity=marketplace', 'shop=supermarket', 'shop=greengrocer', 'shop=fruit', 'shop=bakery', 'shop=pastry', 'shop=confectionery'],
    match: /菜场|菜市|农贸|集市|生鲜|超市|商超|果蔬|水果|鲜果|烘焙|面包|甜品|蛋糕|西点|market|bakery|pastry|fruit|greengrocer/i },
  market: { keywords: '农贸市场|菜市场', osm: ['amenity=marketplace'], match: /农贸|菜场|菜市|集市|市场|marketplace/i },
  supermarket: { keywords: '生鲜超市|综合超市', osm: ['shop=supermarket'], match: /超市|生鲜|商超|超級市場|supermarket/i },
  fruit: { keywords: '水果店|鲜果', osm: ['shop=greengrocer', 'shop=fruit'], match: /果蔬|水果|鲜果|果店|fruit|greengrocer/i },
  bakery: { keywords: '烘焙|甜品', osm: ['shop=bakery', 'shop=pastry', 'shop=confectionery'], match: /烘焙|甜品|面包|蛋糕|西点|bakery|pastry/i },
};
function marketScene(kind: keyof typeof marketFilters): Scene {
  return {
    ...scenes.find(s => s.osm.includes(kind === 'bakery' ? 'shop=bakery' : 'amenity=marketplace'))!,
    ...marketFilters[kind], amap: '060400|060700|060100|060200|050800',
  };
}

interface Search {
  marketKind?: NearbyOptions['marketKind'];
  anchor: Anchor;
  radius: number;
  sort: 'weight' | 'distance';
  page: number;
  query: string;
  category: Category;
  filters: Scene[];
  fetchImpl: typeof fetch;
}

function selectPlaces(rows: Poi[], { anchor, radius, filters, query, sort, page }: Search, provider: Provider): Matches {
  const words = query.toLowerCase().split(/\s+/);
  const candidates: OutingNearbyCandidate[] = [];
  for (const row of rows) {
    const { scene, point, name, address, city, district, id, businessHours, extra } = row;
    const { photos, rating, cost, subtype, poiTags = [] } = row;
    if (!scene || !filters.includes(scene) || !name || !point || !id) continue;
    const { theme, keywords, desc, spots, photoAngles, keepsakes, weatherFit } = scene;
    if (provider === 'overpass' && query) {
      const search = [name, address, theme, keywords, extra].join(' ').toLowerCase();
      if (!words.every((word) => search.includes(word))) continue;
    }
    const distanceM = distance(anchor, point);
    if (distanceM > radius) continue;
    // 旧版地点册按 osmId 匹配，高德编号加独立前缀，避免与真实 OSM 编号冲突。
    const providerId = provider === 'amap' ? 'amap/' + id : id;
    const generic = keywords.split(' ');
    const specialties = poiTags.filter((tag) => tag.length >= 2 && tag.length <= 16
      && tag !== subtype && !generic.includes(tag)
      && !/^(?:美食|餐饮服务|餐饮|餐厅|中餐厅|西餐厅|小吃|快餐|饮品|面包|特色|招牌|推荐|休闲|购物|其他|暂无|停车|外卖|wifi|免费wifi)$/i.test(tag));
    const gifts = specialties.slice(0, 2).map((tag) => ({
      name: tag, icon: keepsakes[0]?.icon || 'bookmark', category: '店铺特色',
      story: `在「${name}」记住了这份${tag}，下次路过还想再来看看。`,
    }));
    const location = [subtype, address].filter(Boolean).join(' · ');
    const description = specialties.length
      ? [location, `走进「${name}」，先瞧瞧这里的${specialties.slice(0, 3).join('、')}吧。`].filter(Boolean).join('。')
      : desc;
    candidates.push({
      id: 'nearby-' + providerId.replace('/', '-'), source: 'nearby', name, theme,
      aliases: [], tags: [...new Set([...generic, ...poiTags])],
      hours: parseBusinessHours(businessHours) ?? { open: '00:00', close: '00:00' }, timeVibes: {},
      desc: description, spots, photoAngles, keepsakes: [...gifts, ...keepsakes], weatherFit,
      geoMeta: { city, district, address, ...point, distanceM, osmId: providerId, providerId,
        ...(businessHours && { businessHours }), ...(photos?.length && { photos }),
        ...(rating && { rating }), ...(cost && { cost }), ...(poiTags.length && { poiTags }) },
    });
  }
  if (provider !== 'amap' || sort === 'distance') candidates.sort((a, b) => a.geoMeta.distanceM - b.geoMeta.distanceM);
  const seen = new Set<string>();
  const unique: OutingNearbyCandidate[] = [];
  for (const place of candidates) {
    const key = place.theme + ':' + place.name.toLowerCase();
    if (seen.has(key) || seen.has(place.id)) continue;
    seen.add(key);
    seen.add(place.id);
    place.geoMeta.distanceM = Math.round(place.geoMeta.distanceM);
    unique.push(place);
  }
  // 高德已在服务端分页，综合排序直接保留上游次序。
  if (provider === 'amap') return { provider, candidates: unique, hasMore: false };
  if (provider === 'overpass' && sort === 'weight') {
    // 按四个距离区间轮流取点，避免近处密集的小店挤掉远处的风景。
    const bands = Array.from({ length: 4 }, () => [] as OutingNearbyCandidate[]);
    for (const p of unique) bands[Math.min(3, Math.floor(p.geoMeta.distanceM * 4 / radius))].push(p);
    unique.length = 0;
    const longest = Math.max(...bands.map((b) => b.length));
    for (let i = 0; i < longest; i++) {
      for (const band of bands) if (band[i]) unique.push(band[i]);
    }
  }
  const end = page * 12;
  return { provider, candidates: unique.slice(end - 12, end), hasMore: unique.length > end };
}

function inferScene(search: Search, ...labels: string[]) {
  for (const label of labels) {
    const scene = scenes.find((s) => s.match.test(label));
    if (scene) return scene;
  }
  return search.filters.find((s) => s.match.test(search.query))
    ?? (search.category === 'all' ? undefined : search.filters[0]);
}

interface AmapPoi {
  id?: string;
  name?: string;
  type?: string;
  typecode?: string;
  location?: string;
  address?: string;
  cityname?: string;
  adname?: string;
  photos?: Array<{ title?: string; url?: string }>;
  tag?: string;
  business?: { opentime_today?: string; opentime_week?: string; rating?: string | number };
  biz_ext?: {
    rating?: string | number;
    cost?: string | number;
    open_time?: string;
    opentime?: string;
    business_hours?: string;
    opening_hours?: string;
    opentime_today?: string;
    opentime_week?: string;
  };
  business_hours?: string;
  opening_hours?: string;
}

function extractAmapPhotos(poi: AmapPoi, key: string) {
  const photos: OutingPoiPhotosResult['photos'] = [];
  for (const photo of Array.isArray(poi?.photos) ? poi.photos : []) {
    const url = photoUrl(photo?.url);
    if (!url || echoesKey(photo, key) || echoesKey(url.href, key) || photos.some((p) => p.url === url.href)) continue;
    const title = text(photo.title);
    if (echoesKey(title, key)) continue;
    photos.push({ url: url.href, ...(title && { title }) });
    if (photos.length === 8) break;
  }
  return photos;
}

export async function fetchAmapPoiPhotos(options: NearbyOptions, providerId: string): Promise<OutingPoiPhotosResult> {
  const empty = { ok: false, photos: [] };
  if (!/^amap\/[\w-]{1,100}$/.test(providerId)) return empty;
  const key = options.amapKey?.trim() || (options.dataDir && readOutingNearbySecrets(options.dataDir).amapKey);
  if (!key) return empty;
  const cacheKey = JSON.stringify([options.dataDir, providerId]);
  prune(poiPhotos);
  const cached = poiPhotos.get(cacheKey);
  if (cached) return cached.result;
  const id = providerId.slice(5);
  const result = amap(options.fetchImpl ?? fetch, key, 'place/detail', { id, extensions: 'all' })
    .then((data) => {
      const poi = Array.isArray(data.pois) && data.pois.find((p: AmapPoi) => p && (!p.id || p.id === id));
      if (!poi) {
        poiPhotos.delete(cacheKey);
        return empty;
      }
      return { ok: true, photos: extractAmapPhotos(poi, key) };
    }).catch(() => {
      poiPhotos.delete(cacheKey);
      return empty;
    });
  poiPhotos.set(cacheKey, { expires: Date.now() + TTL, result });
  return result;
}

async function searchAmap(search: Search, key: string) {
  const { anchor, radius, query, category, filters, fetchImpl } = search;
  const { latitude, longitude } = toGcj02(anchor);
  const data = await amap(fetchImpl, key, 'place/around', {
    location: longitude.toFixed(6) + ',' + latitude.toFixed(6),
    radius: String(radius), offset: String(AMAP_PAGE_SIZE), page: String(search.page), extensions: 'all', sortrule: search.sort,
    ...(search.marketKind ? { keywords: query || filters[0].keywords } : query && { keywords: query }),
    ...((search.marketKind || !query || category !== 'all') && { types: filters.map((s) => s.amap).join('|') }),
  });
  if (!Array.isArray(data.pois)) throw new Error('高德地点数据无效');
  const pois: AmapPoi[] = data.pois;
  const rows = pois.filter((p) => !echoesKey(p, key)).map((p): Poi => {
    const name = text(p?.name);
    const type = text(p?.type).split(';').map((s) => s.trim()).filter(Boolean).reverse();
    const code = text(p?.typecode);
    const scene = search.marketKind
      ? (filters[0].match.test([name, ...type].join(' '))
        || (['all', 'supermarket'].includes(search.marketKind) && code.startsWith('0604'))
        || (['all', 'market'].includes(search.marketKind) && code.startsWith('0607'))
        || (['all', 'bakery'].includes(search.marketKind) && code === '050800') ? filters[0] : undefined)
      : scenes.find((s) => s.amap.split('|').includes(code))
      ?? inferScene(search, ...type, name);
    const ext = p?.biz_ext;
    const city = text(p?.cityname);
    const district = text(p?.adname);
    const photos = extractAmapPhotos(p, key);
    const tags = text(p?.tag, 600).split(/[,，;；、]/).map((s) => s.trim()).filter(Boolean);
    const metric = (v: unknown) => typeof v === 'number' ? String(v) : text(v, 24);
    return {
      id: text(p?.id), name, scene, point: amapPoint(p?.location),
      subtype: type[0], photos, poiTags: [...new Set(tags)].slice(0, 6),
      rating: metric(ext?.rating) || metric(p?.business?.rating), cost: metric(ext?.cost),
      city, district, address: text(p?.address, 200) || city + district,
      businessHours: [p?.business?.opentime_week, ext?.opentime_week, p?.business?.opentime_today, ext?.opentime_today,
        ext?.open_time, ext?.opentime, ext?.business_hours, ext?.opening_hours, p?.business_hours, p?.opening_hours]
        .map((value) => text(value, 300)).find(Boolean),
    };
  });
  const result = selectPlaces(rows, search, 'amap');
  const count = Number(data.count);
  result.hasMore = Number.isFinite(count) && count > 0 ? count > search.page * AMAP_PAGE_SIZE : pois.length >= AMAP_PAGE_SIZE;
  return result;
}

interface Element {
  type: string;
  id: number;
  tags?: Record<string, string>;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
}

function osmId(type: unknown, id: unknown) {
  const num = Number(id);
  return ['node', 'way', 'relation'].includes(text(type)) && Number.isSafeInteger(num) && num > 0
    ? type + '/' + num : '';
}

function overpassPoi(row: Element, filters: Scene[]): Poi {
  const tags = row?.tags ?? {};
  const pos = row?.center ?? row;
  const city = text(tags['addr:city']);
  const district = text(tags['addr:district']) || text(tags['addr:suburb']);
  const street = text(tags['addr:street']) || text(tags['addr:place']);
  const scene = filters.find((s) => s.osm.some((pair) => {
    const [tag, value] = pair.split('=');
    return tags[tag] === value;
  }));
  return {
    scene, city, district, point: coordinates(pos?.lat, pos?.lon), id: osmId(row?.type, row?.id),
    name: text(tags['name:zh']) || text(tags.name),
    address: text(tags['addr:full']) || [city, district, street, text(tags['addr:housenumber'])].join(''),
    businessHours: text(tags.opening_hours, 300),
    extra: [tags.name, tags['name:en'], tags.cuisine, tags.shop, tags.amenity, tags.leisure, tags.tourism].join(' '),
  };
}

function overpassQuery({ anchor, radius, filters }: Search) {
  // 只拼接预设标签和校验过的数值，关键词留在本地筛选。
  const groups = new Map<string, string[]>();
  for (const pair of filters.flatMap((s) => s.osm)) {
    const [tag, value] = pair.split('=');
    groups.set(tag, [...(groups.get(tag) ?? []), value]);
  }
  const clauses = [...groups].map(([tag, values]) =>
    `nwr["${tag}"~"^(${values.join('|')})$"][~"^name(:zh)?$"~"."](around:${radius},${anchor.latitude},${anchor.longitude});`);
  return '[out:json][timeout:11];(' + clauses.join('') + ');out center 80;';
}

const fallbackWords = { all: '公园', cozy: '咖啡', culture: '书店', nature: '公园', street: '美食', joy: '电影院' };

interface NominatimPoi {
  name?: string;
  display_name?: string;
  type?: string;
  category?: string;
  osm_type?: string;
  osm_id?: number;
  place_id?: number;
  lat?: string;
  lon?: string;
  address?: Record<string, string>;
  extratags?: Record<string, string>;
}

async function searchViewbox(search: Search) {
  const { latitude, longitude } = search.anchor;
  const dy = search.radius / 6_371_000 * 180 / Math.PI;
  const dx = dy / Math.cos(latitude * Math.PI / 180);
  const viewbox = [Math.max(-180, longitude - dx), Math.min(90, latitude + dy),
    Math.min(180, longitude + dx), Math.max(-90, latitude - dy)].join(',');
  const q = search.query || (search.marketKind ? search.filters[0].keywords.split('|')[0] : fallbackWords[search.category]);
  const hits = await nominatim(search.fetchImpl, {
    q, viewbox, bounded: '1', limit: '20', addressdetails: '1', extratags: '1',
  });
  const pois: NominatimPoi[] = hits.filter((hit) => !['boundary', 'highway', 'place'].includes(hit?.category));
  const rows = pois.map((hit): Poi => {
    const address = hit?.address;
    const display = text(hit?.display_name, 200);
    const name = text(hit?.name) || display.split(/[,，]/)[0];
    const point = coordinates(hit?.lat, hit?.lon);
    const scene = (search.marketKind ? search.filters : scenes).find((s) => s.osm.some((pair) => pair.endsWith('=' + hit?.type)))
      ?? (search.marketKind ? search.filters.find(s => s.match.test(name)) : inferScene(search, name, q));
    return {
      point, name, scene, address: display,
      id: osmId(hit?.osm_type, hit?.osm_id) || 'nominatim/' + (hit?.place_id || [point?.longitude, point?.latitude].join(',')),
      city: text(address?.city) || text(address?.town) || text(address?.municipality),
      district: text(address?.city_district) || text(address?.district) || text(address?.county) || text(address?.suburb),
      businessHours: text(hit?.extratags?.opening_hours, 300),
    };
  });
  return selectPlaces(rows, search, 'nominatim');
}

async function lookup(search: Search, key?: string): Promise<Matches> {
  let empty: Matches | undefined;
  if (key) {
    try {
      const result = await searchAmap(search, key);
      if (result.candidates.length || result.hasMore || search.page > 1) return result;
      empty = result;
    } catch {
      // 上游异常可能带有密钥，直接尝试免密钥通道。
    }
  }
  const urls = process.env.CORTICO_OVERPASS_URLS?.split(/[,;\s]+/).filter(Boolean);
  const data = overpassQuery(search);
  for (const url of urls?.length ? urls : mirrors) {
    try {
      const response = await request(search.fetchImpl, url, 12000, new URLSearchParams({ data }));
      if (response?.remark || !Array.isArray(response?.elements)) continue;
      const result = selectPlaces(response.elements.map((row: Element) => overpassPoi(row, search.marketKind ? search.filters : scenes)), search, 'overpass');
      if (!search.marketKind || result.candidates.length) return result;
      empty = result;
      break;
    } catch {
      // 单个镜像不可达时，按顺序切换。
    }
  }
  try {
    return await searchViewbox(search);
  } catch (error) {
    if (empty) return empty;
    throw error;
  }
}

export async function searchNearbyPlaces(options: NearbyOptions): Promise<OutingNearbySearchResult> {
  const page = options.page && Number.isSafeInteger(options.page) && options.page > 0 ? options.page : 1;
  const empty = { ok: false, cached: false, candidates: [], page, hasMore: false };
  const anchor = await resolveNearbyAnchor(options);
  if ('message' in anchor) return { ...empty, message: anchor.message };
  const { latitude, longitude } = anchor;
  const { dataDir: dir = '', category = 'all' } = options;
  const km = options.radiusKm ?? options.outingNearbyRadiusKm ?? 3;
  const radius = Number.isFinite(km) ? Math.round(Math.max(1, Math.min(15, km)) * 1000) : 3000;
  const sort = options.sort ?? (radius > 3000 ? 'weight' : 'distance');
  const marketKind = options.marketKind;
  const filters = marketKind ? [marketScene(marketKind)] : scenes.filter((s) => category === 'all' || s.theme === category);
  if (!filters.length) return { ...empty, anchor, message: '请选择有效的地点类别。' };
  const query = text(options.query);
  const amapKey = options.amapKey?.trim();
  const key = JSON.stringify([dir, latitude.toFixed(4), longitude.toFixed(4), radius, sort, page, category, marketKind, query.toLowerCase(), !!amapKey]);
  prune(results);
  const cached = results.get(key);
  if (cached) {
    // 按名称出发时优先匹配最近一次查询的街区，不延长有效期。
    results.delete(key);
    results.set(key, cached);
  }
  let matches: Matches;
  try {
    matches = cached ?? await lookup({ anchor, radius, sort, page, query, category, marketKind, filters, fetchImpl: options.fetchImpl ?? fetch }, amapKey);
  } catch (err) {
    return { ...empty, anchor, message: failure(err) + keyHint };
  }
  const { provider, candidates, hasMore } = matches;
  if (!cached) results.set(key, { dir, expires: Date.now() + TTL, provider, candidates, hasMore });
  const attribution = provider === 'amap' ? '高德地图' : '© OpenStreetMap 贡献者';
  return {
    ok: candidates.length > 0, cached: !!cached, anchor, candidates, provider, attribution, page, hasMore,
    message: candidates.length ? attribution + ' · 距离为直线距离，角落和拾物为漫游创作。' : '附近暂时没找到合适的小景，换个关键词或扩大半径试试吧。',
  };
}

export function findCachedMarket(dataDir: string) {
  prune(results);
  for (const entry of [...results.values()].reverse()) {
    if (entry.dir !== dataDir) continue;
    const market = entry.candidates.find(p => /菜场|菜市场|农贸|生鲜/.test(p.name));
    if (market) return market.name;
  }
}

export function findCachedNearbyPlace(dataDir: string, nameOrId: string) {
  prune(results);
  for (const entry of [...results.values()].reverse()) {
    if (entry.dir !== dataDir) continue;
    const match = entry.candidates.find((p) => p.id === nameOrId || p.geoMeta.providerId === nameOrId || p.name.toLowerCase() === nameOrId.toLowerCase());
    if (match) return match;
  }
}

export function collectNearbyPlace(dataDir: string, candidate: OutingNearbyCandidate): OutingPlace {
  const places = listOutingPlaces(dataDir);
  const id = candidate.geoMeta.providerId || candidate.geoMeta.osmId;
  const existing = places.find((p) => id && (p.geoMeta?.providerId || p.geoMeta?.osmId) === id)
    ?? places.find((p) => p.name.toLowerCase() === candidate.name.toLowerCase());
  return existing ?? saveCustomOutingPlace(dataDir, { ...candidate, source: 'nearby' });
}
