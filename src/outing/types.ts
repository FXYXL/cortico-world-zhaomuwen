import type { PublicSpeechSegment as SpeechMoodSegment } from '../neighborhood/shared-types.ts';
export type { PublicSpeechSegment as SpeechMoodSegment } from '../neighborhood/shared-types.ts';
import type { LifePlanItem } from '../life/types.ts';
import type { RoomSpaceSummary } from '../room/types.ts';

export type OutingTheme = 'street' | 'nature' | 'culture' | 'cozy' | 'joy';

export const OUTING_THEME_LABELS: Record<OutingTheme, string> = {
  street: '烟火与街巷',
  nature: '风物与自然',
  culture: '艺文与静谧',
  cozy: '慢食与暖灯',
  joy: '欢聚与浪漫',
};

export type OutingWeatherFit = 'indoor' | 'outdoor' | 'all';
export type OutingTimePhase = 'morning' | 'afternoon' | 'dusk' | 'night';
export type OutingHoursState = 'open' | 'closing_soon' | 'closed';

export interface OutingKeepsakeSpec {
  name: string;
  story: string;
  icon: string;
  category?: string;
  emoji?: string;
}

export interface OutingPlace {
  usage?: 'outing' | 'market';
  id: string;
  name: string;
  theme: OutingTheme;
  customThemeLabel?: string;
  aliases: string[];
  tags: string[];
  desc: string;
  hours: { open: string; close: string };
  weatherFit: OutingWeatherFit;
  timeVibes: Partial<Record<OutingTimePhase, string>>;
  rainVibe?: string;
  moments?: string[];
  spots: string[];
  photoAngles: string[];
  keepsakes: OutingKeepsakeSpec[];
  sceneName?: string;
  source: 'builtin' | 'custom' | 'nearby';
  geoMeta?: Partial<OutingGeoMeta>;
  builtin?: boolean;
  overridden?: boolean;
  updatedAt?: number;
}

interface OutingGeoMeta {
  city: string;
  district: string;
  address: string;
  latitude: number;
  longitude: number;
  distanceM: number;
  osmId: string;
  providerId?: string;
  businessHours?: string;
  photos?: OutingPoiPhoto[];
  rating?: string;
  cost?: string;
  poiTags?: string[];
}

export type OutingPoiPhoto = { title?: string; url: string };
export type OutingPoiPhotosResult = { ok: boolean; photos: OutingPoiPhoto[] };

export interface OutingNearbyCandidate extends OutingPlace {
  source: 'nearby';
  geoMeta: OutingGeoMeta;
}

export interface OutingNearbySearchInput {
  latitude?: number;
  longitude?: number;
  area?: string;
  category?: OutingTheme | 'all';
  query?: string;
  sort?: 'weight' | 'distance';
  page?: number;
  radiusKm?: number;
}

export interface OutingNearbySearchResult {
  ok: boolean;
  page: number;
  hasMore: boolean;
  provider?: 'amap' | 'overpass' | 'nominatim';
  attribution?: string;
  message: string;
  anchor?: { latitude: number; longitude: number; label: string };
  candidates: OutingNearbyCandidate[];
  cached: boolean;
}

export interface OutingNearbyMapInput {
  anchor: { latitude: number; longitude: number };
  markers: Array<{ id: string; latitude: number; longitude: number; label: string }>;
  zoom?: number;
  width?: number;
  height?: number;
}

export type OutingNearbyMapResult = {
  ok: true;
  dataUrl: string;
  zoom: number;
  center: OutingNearbyMapInput['anchor'];
  bounds: { minLat: number; maxLat: number; minLon: number; maxLon: number };
} | { ok: false; message: string };

export interface OutingPlacesFile {
  custom: OutingPlace[];
  overrides: Record<string, Partial<OutingPlace>>;
}

export interface OutingVisitStep {
  spot: string;
  at: number;
  note: string;
  keepsake?: string;
  moment?: string;
  isFallbackMoment?: boolean;
}

export interface OutingInteraction {
  segments?: SpeechMoodSegment[];
  id: string;
  by: 'owner' | 'companion';
  kind: 'say' | 'action' | 'combo' | 'photo';
  galleryId?: string;
  action?: string;
  text: string;
  spot?: string;
  at: number;
}

export interface OutingPhotoRecord {
  id: string;
  spot: string;
  angle: string;
  at: number;
  galleryId?: string;
}

interface OutingRecord {
  id: string;
  placeId: string;
  placeName: string;
  theme: OutingTheme;
  date: string;
  timePhase: OutingTimePhase;
  weatherText: string;
  outfit: string;
  companion: string;
  startedAt: number;
  visited: OutingVisitStep[];
  keepsakes: OutingKeepsakeSpec[];
  photos: OutingPhotoRecord[];
  coverHidden?: boolean;
  interactions?: OutingInteraction[];
  note: string;
}

export interface DeferredOutingSegment {
  date: string;
  triggeredAt: number;
  nowHm: string;
  current: LifePlanItem;
  previous: LifePlanItem | null;
  skipped: Pick<LifePlanItem, 'start' | 'end' | 'activity'>[];
}

export interface OutingSession extends OutingRecord {
  deferredSegment?: DeferredOutingSegment;
  /** 出发时的图鉴快照，途中编辑或删除地点仍能继续漫游。 */
  place: OutingPlace;
  currentSpot?: string;
  usedMoments?: string[];
  lastPulseAt?: number;
  pulseCount?: number;
  returnReminded?: boolean;
  segmentEndMinutes?: number;
}

export interface OutingTrip extends OutingRecord {
  endedAt: number;
  mood: string;
  postcard: string;
  starred: boolean;
  visitCount: number;
  familiarity: string;
  fulfilledWishIds: string[];
}

export interface OutingFootprint {
  placeId: string;
  placeName: string;
  visitCount: number;
  firstVisitedAt: number;
  lastVisitedAt: number;
  spots: string[];
  familiarity: string;
}

export interface OutingKeepsakeItem extends OutingKeepsakeSpec {
  id: string;
  tripId: string;
  placeId: string;
  placeName: string;
  collectedAt: number;
  date?: string;
  stickerAsset?: string;
  roomPlacement?: { roomId: string; objectId: string; label?: string };
}

export interface OutingWishItem {
  id: string;
  placeId?: string;
  placeName: string;
  note: string;
  createdAt: number;
  done: boolean;
  doneAt?: number;
  tripId?: string;
}

export interface KeepsakeMemoryDetail {
  keepsake: OutingKeepsakeItem;
  stickerDataUrl?: string;
  trip: OutingTrip | null;
  placeName: string;
  date: string;
  companion: string;
  note: string;
  postcard: string;
  photos: Array<OutingPhotoRecord & { filename?: string; width?: number; height?: number; dataUrl?: string }>;
}

export interface OutingOverviewPayload {
  diningQuickPicks?: Array<{ name: string; source: 'place' | 'menu'; hint?: string }>;
  ownerName: string;
  currentOutfit: string;
  isCurrentOutfitLoungewear: boolean;
  outfitOptions: Array<{ name: string; isLoungewear: boolean }>;
  places: Array<OutingPlace & {
    hoursState: OutingHoursState;
    wished: boolean;
    fit: number;
    footprint?: OutingFootprint;
    resolvedSceneName: string;
  }>;
  session: OutingSession | null;
  trips: OutingTrip[];
  footprints: Record<string, OutingFootprint>;
  keepsakes: Array<OutingKeepsakeItem & { stickerDataUrl?: string }>;
  nearbyAnchor?: string;
  nearbyRadiusKm?: number;
  nearbyAmapConfigured?: boolean;
  nearbyAmapMasked?: string;
  wishes: OutingWishItem[];
  weather: { text: string; rainy: boolean; preferred: OutingWeatherFit };
  timePhase: OutingTimePhase;
  timePhaseLabel: string;
  roomsSummary: RoomSpaceSummary[];
  sceneNames: string[];
}

export interface OutingActionResult {
  ok: boolean;
  message: string;
  delivered?: boolean;
  leaving?: boolean;
  session?: OutingSession;
  trip?: OutingTrip;
}
