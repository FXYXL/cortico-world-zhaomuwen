import {
  addRoomNote, deleteRoomNote, listRoomSpaces, MAIN_ROOM_ID, readRoomAssetDataUrl, readRoomState, writeRoomState,
} from '../room/store.ts';
import type { RoomObject } from '../room/types.ts';
import { catalog, lookup, unavailable } from './catalog.ts';
import { readDiningState, readPantry, writeDiningState, writePantry } from './store.ts';
import { isDrinkName, type DiningLeftover, type DiningMealRecord, type DiningSession } from './types.ts';

export function syncRoomOnDiningStart(dataDir: string, session: DiningSession) {
  const state = readRoomState(dataDir);
  const ch = state.character;
  if (ch.outing || ch.manualSpot === 'away') return;
  const rooms = listRoomSpaces(state);
  const spots = rooms.flatMap(room => room.spots.filter(s => !s.isAway).map(spot => ({ room, spot })));
  const current = spots.filter(s => s.room.id === (ch.manualRoomId ?? MAIN_ROOM_ID));
  const dining = /餐桌|饭桌|干饭|厨房|餐厅|吃饭/;
  const pick = spots.find(({ spot }) => dining.test([spot.label, ...spot.keywords].join(' ')))
    ?? spots.find(({ room }) => dining.test([room.name, ...room.keywords].join(' ')))
    ?? current.find(s => s.spot.id === ch.manualSpot) ?? current[0] ?? spots[0];
  if (!pick) return;
  const at = Date.now();
  const status = ('正在' + (session.stage === 'cooking' ? '做' : '吃') + '「' + session.dishes.map(d => d.name).join('、') + '」').slice(0, 80);
  state.character = {
    ...ch, manualRoomId: pick.room.id, manualSpot: pick.spot.id, manualPose: 'eating', manualStatus: status,
    manualSetAt: at, dining: { sessionId: session.id, at, status },
  };
  writeRoomState(dataDir, state, false);
}

export function syncRoomOnDiningFinish(dataDir: string, meal: DiningMealRecord) {
  const state = readRoomState(dataDir);
  const ch = state.character;
  if (ch.dining?.sessionId !== meal.id) return;
  delete ch.dining;
  delete ch.manualRoomId;
  delete ch.manualSpot;
  delete ch.manualPose;
  delete ch.manualStatus;
  delete ch.manualSetAt;
  writeRoomState(dataDir, state, false);
}

export function leaveRoomNoteForLeftover(dataDir: string, leftover: DiningLeftover) {
  const pantry = readPantry(dataDir);
  const saved = pantry.leftovers.find(i => i.id === leftover.id);
  if (!saved || saved.roomNoteId) return saved?.roomNoteId;
  const by = leftover.target === 'companion' ? 'owner' : 'companion';
  const verb = isDrinkName(leftover.dishName) ? '喝' : '吃';
  const { note } = addRoomNote(dataDir, {
    by, text: '给你留了「' + leftover.dishName + '」在冰箱暖心格里啦，回来记得' + verb + '~ ' + leftover.note,
  });
  saved.roomNoteId = leftover.roomNoteId = note.id;
  writePantry(dataDir, pantry);
  return note.id;
}

export function removeRoomNoteForLeftover(dataDir: string, roomNoteId?: string) {
  if (!roomNoteId) return;
  deleteRoomNote(dataDir, roomNoteId);
}

export function diningDecoration(dir: string, key: string) {
  const state = readDiningState(dir);
  const dish = lookup(catalog(dir, state), key);
  if (!dish) throw new Error(unavailable);
  return { state, dish, objectId: 'dining:' + dish.id };
}

export function diningStickerUrls(dir: string, stickers: Record<string, string> = {}, onlyIds?: Iterable<string>) {
  const allow = onlyIds ? new Set(onlyIds) : null;
  return Object.fromEntries(Object.entries(stickers).flatMap(([id, asset]) => {
    if (allow && !allow.has(id)) return [];
    const url = readRoomAssetDataUrl(dir, asset);
    return url ? [[id, url]] : [];
  }));
}

export function applyDiningDishSticker(dir: string, key: string, asset: string, syncPlacement = true) {
  const { state, dish, objectId } = diningDecoration(dir, key);
  if (asset && (!/^[\w-]+\.(png|webp|jpe?g|gif)$/i.test(asset) || !readRoomAssetDataUrl(dir, asset))) {
    throw new Error('找不到这张美食贴纸');
  }
  const stickers = state.stickers ??= {};
  if (asset) stickers[dish.id] = asset;
  else delete stickers[dish.id];
  writeDiningState(dir, state);
  if (!syncPlacement) return { stickerAsset: asset };
  const room = readRoomState(dir);
  for (const space of listRoomSpaces(room)) {
    const obj = space.objects.find(o => o.id === objectId);
    if (!obj) continue;
    obj.image = asset ? { kind: 'room_asset', ref: asset } : { kind: 'builtin', ref: 'tea_cake' };
    writeRoomState(dir, room, false);
    return { stickerAsset: asset, placement: { roomId: space.id, objectId, label: obj.label } };
  }
  return { stickerAsset: asset };
}

export function placeDiningDishInRoom(dir: string, key: string, opts: {
  roomId?: string; x?: number; y?: number; label?: string;
} = {}) {
  const { state, dish, objectId } = diningDecoration(dir, key);
  const room = readRoomState(dir);
  const spaces = listRoomSpaces(room);
  const prev = spaces.find(s => s.objects.some(o => o.id === objectId));
  const dest = spaces.find(s => s.id === (opts.roomId || prev?.id || MAIN_ROOM_ID));
  if (!dest) throw new Error('目标房间不存在');
  const old = prev?.objects.splice(prev.objects.findIndex(o => o.id === objectId), 1)[0];
  for (const n of [opts.x, opts.y]) {
    if (n !== undefined && (!Number.isFinite(n) || n < 0 || n > 100)) throw new Error('摆放位置应在 0 到 100 之间');
  }
  const asset = state.stickers?.[dish.id];
  const obj: RoomObject = {
    id: objectId, visible: true, label: opts.label?.trim() || old?.label || dish.name,
    x: opts.x ?? old?.x ?? (14 + dest.objects.length % 7 * 12), y: opts.y ?? old?.y ?? 66,
    ...(prev?.id === dest.id && old?.placement3d ? { placement3d: old.placement3d } : {}),
    scale: old?.scale ?? 0.85, zIndex: old?.zIndex ?? 20,
    image: asset ? { kind: 'room_asset', ref: asset } : { kind: 'builtin', ref: 'tea_cake' },
    action: { type: 'send_cue', text: '看到「' + dish.name + '」的小摆件，又想和你一起吃啦。' },
  };
  dest.objects.push(obj);
  const saved = writeRoomState(dir, room, false);
  const placed = listRoomSpaces(saved).find(s => s.id === dest.id)?.objects.find(o => o.id === objectId);
  if (!placed) throw new Error('美食摆件落位失败');
  return { roomId: dest.id, objectId, label: placed.label };
}

export function removeDiningDishFromRoom(dir: string, key: string) {
  let objectId = key.startsWith('dining:') ? key : 'dining:' + key;
  try {
    objectId = diningDecoration(dir, key).objectId;
  } catch {
    // 私房菜已被删除时，直接按 dining:<id> 兜底清理小房间里的残余摆件。
  }
  const room = readRoomState(dir);
  for (const space of listRoomSpaces(room)) {
    const index = space.objects.findIndex(o => o.id === objectId);
    if (index < 0) continue;
    space.objects.splice(index, 1);
    writeRoomState(dir, room, false);
    return true;
  }
  return false;
}
