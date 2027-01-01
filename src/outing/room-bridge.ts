import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LocalNeighborhoodTrip } from '../neighborhood/shared-types.ts';
import { listRoomSpaces, MAIN_ROOM_ID, readRoomAssetDataUrl, readRoomState, writeRoomState } from '../room/store.ts';
import type { RoomObject, RoomObjectImageRef, RoomState } from '../room/types.ts';
import { findGalleryRecord, readGalleryImageDataUrl } from '../studio/imggen-store.ts';
import {
  clearKeepsakeRoomPlacement, readOutingKeepsakes, readOutingState, setKeepsakeRoomPlacement, setKeepsakeStickerAsset,
} from './store.ts';
import type { KeepsakeMemoryDetail, OutingSession, OutingTrip, OutingVisitStep } from './types.ts';

function leaveNote(dataDir: string, state: RoomState, sessionId: string, text: string) {
  const status = text.slice(0, 80);
  const at = Date.now();
  state.character = {
    ...state.character, manualRoomId: undefined, manualSpot: 'away', manualPose: undefined,
    manualStatus: status, manualSetAt: at, outing: { sessionId, status, at },
  };
  writeRoomState(dataDir, state, false);
}

export function syncRoomOnOutingGo(dataDir: string, session: OutingSession): void {
  leaveNote(dataDir, readRoomState(dataDir), session.id, `正在「${session.placeName}」漫游`);
}

export function syncRoomOnOutingWander(dataDir: string, session: OutingSession, step: OutingVisitStep): void {
  const state = readRoomState(dataDir);
  if (state.character.outing?.sessionId !== session.id) return;
  leaveNote(dataDir, state, session.id, `正在「${session.placeName}」· ${step.spot}`);
}

export function syncRoomOnOutingHome(dataDir: string, trip: OutingTrip): void {
  const state = readRoomState(dataDir);
  const ch = state.character;
  if (ch.manualSpot !== 'away' || ch.outing?.sessionId !== trip.id) return;
  delete ch.manualSpot;
  delete ch.manualStatus;
  delete ch.manualSetAt;
  delete ch.outing;
  writeRoomState(dataDir, state, false);
}

function getKeepsake(dataDir: string, id: string) {
  const item = readOutingKeepsakes(dataDir).find((k) => k.id === id);
  if (!item) throw new Error('拾物架上没有这件小物');
  return item;
}

function detachSouvenir(state: RoomState, id: string) {
  let found: { roomId: string; object: RoomObject } | undefined;
  for (const room of listRoomSpaces(state)) {
    for (const obj of [...room.objects]) {
      if (obj.action.type !== 'souvenir' || obj.action.keepsakeId !== id) continue;
      found = { roomId: room.id, object: obj };
      room.objects.splice(room.objects.indexOf(obj), 1);
    }
  }
  return found;
}

function freePosition(objects: RoomObject[]) {
  for (const y of [72, 54, 36, 18, 88]) {
    for (let x = 12; x <= 90; x += 13) {
      if (!objects.some((o) => o.visible && Math.abs(o.x - x) < 12 && Math.abs(o.y - y) < 15)) {
        return { x, y };
      }
    }
  }
  return { x: 10 + objects.length % 9 * 10, y: 80 };
}

const stickers: Record<string, string> = {
  cup: 'coffee_mug', snack: 'tea_cake', plush: 'plush_bear', photo: 'camera_mini',
  star: 'star_lamp', book: 'bookshelf_stack', plant: 'potted_plant',
};

export function applyKeepsakeSticker(dataDir: string, keepsakeId: string, stickerAsset: string) {
  const item = setKeepsakeStickerAsset(dataDir, keepsakeId, stickerAsset);
  const placement = item.roomPlacement;
  if (!placement) return item;
  const state = readRoomState(dataDir);
  const room = listRoomSpaces(state).find((r) => r.id === placement.roomId);
  const object = room?.objects.find((o) => o.id === placement.objectId);
  if (object?.action.type === 'souvenir' && object.action.keepsakeId === keepsakeId) {
    if (item.stickerAsset) object.image = { kind: 'room_asset', ref: item.stickerAsset };
    else delete object.image;
    writeRoomState(dataDir, state, false);
  }
  return item;
}

export function placeKeepsakeInRoom(dataDir: string, keepsakeId: string, opts: {
  roomId?: string; x?: number; y?: number; label?: string; image?: RoomObjectImageRef;
} = {}) {
  const item = getKeepsake(dataDir, keepsakeId);
  const state = readRoomState(dataDir);
  const prev = detachSouvenir(state, keepsakeId);
  const roomId = opts.roomId || prev?.roomId || MAIN_ROOM_ID;
  const room = listRoomSpaces(state).find((r) => r.id === roomId);
  if (!room) throw new Error('目标房间不存在');
  const old = prev?.object;
  const pos = prev?.roomId === roomId ? prev.object : freePosition(room.objects);
  const object: RoomObject = {
    id: old?.id ?? randomUUID(), label: opts.label?.trim() || old?.label || item.name,
    visible: true, x: opts.x ?? pos.x, y: opts.y ?? pos.y,
    ...(prev?.roomId === roomId && old?.placement3d ? { placement3d: old.placement3d } : {}),
    scale: old?.scale ?? 0.85, zIndex: old?.zIndex ?? 20, badge: old?.badge,
    image: opts.image ?? (item.stickerAsset
      ? { kind: 'room_asset', ref: item.stickerAsset }
      : old?.image ?? { kind: 'builtin', ref: stickers[item.icon] ?? 'wish_jar' }),
    action: { type: 'souvenir', keepsakeId },
  };
  room.objects.push(object);
  const saved = writeRoomState(dataDir, state, false);
  const placed = listRoomSpaces(saved).find((r) => r.id === roomId)?.objects.find((o) => o.id === object.id);
  if (placed?.action.type !== 'souvenir' || placed.action.keepsakeId !== keepsakeId) throw new Error('摆件落位失败');
  const placement = { roomId, objectId: placed.id, label: placed.label };
  setKeepsakeRoomPlacement(dataDir, keepsakeId, placement);
  return placement;
}

export function removeKeepsakeFromRoom(dataDir: string, keepsakeId: string): boolean {
  const state = readRoomState(dataDir);
  if (detachSouvenir(state, keepsakeId)) writeRoomState(dataDir, state, false);
  return clearKeepsakeRoomPlacement(dataDir, keepsakeId);
}

function readNeighborhoodTripForKeepsake(dataDir: string, tripId: string): LocalNeighborhoodTrip | undefined {
  if (!tripId.startsWith('nb-trip-')) return undefined;
  const activityId = tripId.slice('nb-trip-'.length);
  const file = join(dataDir, 'neighborhood', 'activities', 'trips.json');
  if (!existsSync(file)) return undefined;
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    if (!Array.isArray(raw)) return undefined;
    return raw.find((item): item is LocalNeighborhoodTrip => item?.activityId === activityId);
  } catch {
    return undefined;
  }
}

function readNeighborhoodMediaDataUrl(dataDir: string, mediaId: string, mime: string): string | undefined {
  if (!/^[a-f0-9]{64}$/.test(mediaId) || (mime !== 'image/png' && mime !== 'image/jpeg')) return undefined;
  const file = join(dataDir, 'neighborhood', 'media', mediaId + '.bin');
  if (!existsSync(file)) return undefined;
  try {
    return `data:${mime};base64,${readFileSync(file).toString('base64')}`;
  } catch {
    return undefined;
  }
}

export function getKeepsakeMemoryDetail(dataDir: string, keepsakeId: string, neighborhoodEnabled?: boolean): KeepsakeMemoryDetail {
  const keepsake = getKeepsake(dataDir, keepsakeId);
  if (neighborhoodEnabled === false && keepsake.tripId.startsWith('nb-trip-')) {
    throw new Error('该纪念物来自朝暮邻里共同漫游，当前已关闭朝暮邻里。');
  }
  const trip = readOutingState(dataDir).trips.find((t) => t.id === keepsake.tripId);
  const stickerDataUrl = keepsake.stickerAsset ? readRoomAssetDataUrl(dataDir, keepsake.stickerAsset) ?? undefined : undefined;
  if (neighborhoodEnabled === true && !trip && keepsake.tripId.startsWith('nb-trip-')) {
    const nb = readNeighborhoodTripForKeepsake(dataDir, keepsake.tripId);
    if (nb) {
      const s = nb.publicResult;
      const companion = [
        ...s.participants.map(p => p.displayName),
        ...(s.ownerJoined === true ? ['主人'] : []),
      ].join('、');
      const date = keepsake.date || new Date(s.finishedAt).toISOString().slice(0, 10);
      const visited: OutingVisitStep[] = s.visited.map(v => ({
        spot: v.spotName,
        at: v.at,
        moment: v.moment,
        note: (v.notes ?? []).map(n => `${n.displayName}：${n.text}`).join(' / '),
        keepsake: s.keepsakes.find(k => k.spotName === v.spotName)?.name,
      }));
      const nbPhotos: KeepsakeMemoryDetail['photos'] = [];
      for (const galleryId of nb.localGalleryIds ?? []) {
        const image = readGalleryImageDataUrl(dataDir, galleryId);
        const record = image.ok ? image.record : findGalleryRecord(dataDir, galleryId);
        nbPhotos.push({
          id: 'gallery-' + galleryId,
          spot: s.place.name,
          angle: record && 'title' in record && typeof record.title === 'string' && record.title || '本机旅拍',
          at: s.finishedAt,
          galleryId,
          filename: record?.filename,
          width: record?.width,
          height: record?.height,
          dataUrl: image.ok ? image.dataUrl : undefined,
        });
      }
      for (const photo of nb.photos ?? []) {
        const dataUrl = readNeighborhoodMediaDataUrl(dataDir, photo.mediaId, photo.mime);
        if (!dataUrl) continue;
        nbPhotos.push({
          id: 'nb-' + photo.mediaId,
          spot: s.place.name,
          angle: photo.caption || `${photo.authorName} 分享的旅拍`,
          at: photo.at,
          dataUrl,
        });
      }
      const syntheticTrip: OutingTrip = {
        id: keepsake.tripId,
        placeId: s.place.placeId,
        placeName: s.place.name,
        theme: s.place.theme,
        date,
        timePhase: 'afternoon',
        weatherText: '',
        outfit: '',
        companion,
        startedAt: s.createdAt,
        endedAt: s.finishedAt,
        visited,
        keepsakes: s.keepsakes.map(k => ({
          name: k.name,
          emoji: k.emoji,
          icon: k.emoji || '🎁',
          story: k.story || '',
        })),
        photos: nbPhotos.map(({ id, spot, angle, at, galleryId }) => ({ id, spot, angle, at, galleryId })),
        note: nb.myNote,
        mood: '',
        postcard: `和 ${companion} 一起同游「${s.place.name}」· ${s.title}`,
        starred: nb.starred,
        visitCount: 1,
        familiarity: '共同回忆',
        fulfilledWishIds: [],
      };
      return {
        stickerDataUrl,
        keepsake,
        placeName: s.place.name,
        date,
        companion,
        note: nb.myNote || visited.map(v => `${v.spot}：${v.moment}`).join('\n'),
        postcard: syntheticTrip.postcard,
        trip: syntheticTrip,
        photos: nbPhotos,
      };
    }
  }
  const photos = (trip?.photos ?? []).map((photo) => {
    if (!photo.galleryId) return photo;
    const image = readGalleryImageDataUrl(dataDir, photo.galleryId);
    const record = image.ok ? image.record : findGalleryRecord(dataDir, photo.galleryId);
    return {
      ...photo, filename: record?.filename, width: record?.width, height: record?.height,
      dataUrl: image.ok ? image.dataUrl : undefined,
    };
  });
  return {
    stickerDataUrl,
    keepsake, placeName: keepsake.placeName, date: trip?.date ?? keepsake.date ?? '',
    companion: trip?.companion ?? '', note: trip?.note ?? '', postcard: trip?.postcard ?? '',
    trip: trip ?? null, photos,
  };
}
