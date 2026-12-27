import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { crc32, deflateSync } from 'node:zlib';
import { companionDefaults } from '../src/config.ts';
import { writeDiningState } from '../src/dining/store.ts';
import { writeOutingState } from '../src/outing/store.ts';
import { createRoomSpace, getRoomSpace, readRoomState, updateRoomSpace } from '../src/room/store.ts';
import {
  probeImageDimensions, readGalleryRecords, saveGalleryImage, studioGalleryIndexPath,
  updateGalleryNote, writeImggenSettings,
} from '../src/studio/imggen-store.ts';
import { CompanionWorld } from '../src/world.ts';

function png(width: number, height: number) {
  function chunk(type: string, data: Buffer) {
    const out = Buffer.alloc(data.length + 12);
    out.writeUInt32BE(data.length);
    out.write(type, 4);
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, -4)), out.length - 4);
    return out;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const stride = 1 + width * 3;
  const pixels = Buffer.alloc(stride * height);
  let seed = 42;
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    if (i % stride) pixels[i] = seed >>> 24;
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}

function setup(t: TestContext, builtinRoomEnabled = true) {
  const root = mkdtempSync(join(tmpdir(), 'cw-gallery-story-'));
  const dir = join(root, 'private-companion');
  const cfg = { ...companionDefaults(), enabled: true, builtinImggenEnabled: true, builtinRoomEnabled };
  const world = new CompanionWorld({ dataDir: root, cfg, persist() {} } as never);
  const events: { type: string; text: string; blobs: { bytes: Buffer; mime: string }[] }[] = [];
  Object.assign(world, { host: {
    pushEvent(event: typeof events[number]) {
      events.push(event);
      return { cursor: events.length, contextDelivery: 'deliver' };
    },
  } });
  t.after(async () => {
    await world.stop();
    rmSync(root, { recursive: true, force: true });
  });
  const invoke = world.webUi().invoke!;
  const rpc = async (method: string, input?: unknown) => invoke('life', method, [input]);
  function photo(prompt = '窗边的猫', profileName = '测试', bytes = png(8, 8)) {
    return saveGalleryImage(dir, bytes, 'png', {
      profileId: 'p', profileName, backend: 'cloud', model: 'm', prompt, composedPrompt: prompt,
      characters: [], outfits: [], scene: '', props: [], keywords: {}, refCount: 0, source: 'panel',
    });
  }
  return { dir, world, events, rpc, photo };
}

test('旧照片可分别保存、更新和清空双方批注，不改动另一方或未知记录', async t => {
  const { dir, rpc, photo } = setup(t);
  const old = photo().record;
  const { id } = old;
  assert.equal(old.ownerNote, undefined);
  assert.equal(updateGalleryNote(dir, 'missing', { ownerNote: '错误' }), null);
  const saved = updateGalleryNote(dir, id, { companionNote: '暖'.repeat(700), companionMood: '开心' })!;
  assert.equal(saved.companionNote?.length, 600);
  assert.ok(saved.companionNoteAt);
  const result = await rpc('studio_gallery_update_note', { id, ownerNote: '忆'.repeat(501), companionNote: '冒写' });
  const [record] = readGalleryRecords(dir);
  assert.equal(record.ownerNote?.length, 500);
  assert.ok(record.ownerNoteAt);
  assert.deepEqual(result, { ok: true, record });
  assert.deepEqual(JSON.parse(readFileSync(studioGalleryIndexPath(dir), 'utf8'))[0], record);
  assert.equal(record.companionNote, saved.companionNote);
  assert.equal(old.ownerNote, undefined);
  await rpc('studio_gallery_update_note', { id, ownerNote: '  ' });
  assert.equal(readGalleryRecords(dir)[0].ownerNoteAt, undefined);
  assert.equal(readGalleryRecords(dir)[0].companionMood, '开心');
  assert.equal(updateGalleryNote(dir, id, { companionNote: '' })?.companionMood, undefined);
  await assert.rejects(rpc('studio_gallery_update_note', { id: 'missing', ownerNote: '没找到' }), /找不到/);
});

test('邀写只推送长边受限的轻量 JPEG，关闭普通会话压缩也不例外，伴侣由实际工具写回', async t => {
  const { dir, rpc, world, events, photo } = setup(t);
  writeImggenSettings(dir, { compressSessionBlob: false });
  const original = png(1024, 2048);
  const { record: { id }, absPath } = photo('窗边', '测试', original);
  await rpc('studio_gallery_update_note', { id, ownerNote: '那天有雨' });
  await rpc('studio_gallery_invite_note', { id, prompt: '你还记得吗' });
  assert.equal(events.length, 1);
  const [event] = events;
  assert.equal(event.type, 'companion.studio.invite_note');
  for (const phrase of ['那天有雨', '你还记得吗', id, '第一人称', '「你」', 'companion_draw', 'note_photo']) {
    assert.ok(event.text.includes(phrase), phrase);
  }
  assert.equal(event.blobs.length, 1);
  const [{ bytes, mime }] = event.blobs;
  assert.equal(mime, 'image/jpeg');
  assert.equal(bytes.subarray(0, 3).toString('hex'), 'ffd8ff');
  assert.ok(bytes.length < original.length / 10 && bytes.length <= 256 * 1024);
  const dims = probeImageDimensions(bytes)!;
  assert.ok(dims.height <= 768 && dims.height === dims.width * 2);
  assert.deepEqual(readFileSync(absPath), original);
  const tool = world.tools().find(spec => spec.name === 'companion_draw')!;
  assert.match(JSON.stringify(tool.parameters), /note_photo/);
  const companionNote = '我记得你把伞往我这边挪了一点。';
  await tool.handler({ action: 'note_photo', galleryId: id, companionNote, companionMood: '安心', ownerNote: '冒写' });
  const [record] = readGalleryRecords(dir);
  assert.equal(record.companionNote, companionNote);
  assert.equal(record.ownerNote, '那天有雨');
  assert.deepEqual(await rpc('studio_gallery_notes', { id }), { companionNote, companionMood: '安心', companionNoteAt: record.companionNoteAt });
  const tiny = photo().record;
  await rpc('studio_gallery_invite_note', { id: tiny.id });
  assert.equal(events[1].blobs[0].mime, 'image/jpeg');
});

test('缩略图生成失败时绝不发送原文件', async t => {
  const { photo, rpc, events } = setup(t);
  const { absPath, record } = photo();
  writeFileSync(absPath, '损坏的图片');
  await assert.rejects(rpc('studio_gallery_invite_note', { id: record.id }), /缩略图/);
  assert.equal(events.length, 0);
});

test('相框与贴纸支持主房及和风茶室，重复添加保留落位并恢复可见', async t => {
  const { dir, photo, rpc } = setup(t);
  const galleryId = photo().record.id;
  const { room } = createRoomSpace(dir, { name: '和风茶室', layoutPreset: 'diorama_tatami' });
  const place = (mode: string, roomId?: string) => rpc('studio_gallery_place_room', { galleryId, roomId, mode, label: '相片' });
  for (const roomId of [undefined, room.id]) {
    const space = () => getRoomSpace(readRoomState(dir), roomId);
    assert.deepEqual(await place('frame', roomId), { ok: true, roomId: roomId ?? 'main', roomName: space().name, mode: 'frame' });
    assert.equal(space().frameMode, 'pinned');
    assert.equal(space().frameGalleryId, galleryId);
    await place('sticker', roomId);
    await place('sticker', roomId);
    const list = space().objects.filter(o => o.id === 'gallery:' + galleryId);
    assert.equal(list.length, 1);
    assert.deepEqual(list[0].image, { kind: 'gallery', ref: galleryId });
    assert.deepEqual(list[0].action, { type: 'open_lightbox', galleryId });
    assert.equal(list[0].label, '相片');
    assert.equal(list[0].visible, true);
    assert.deepEqual(list[0].placement3d, roomId ? { mode: 'cabinet', pos: [0, 0, 0], shelfIndex: 0, storedInCabinet: false } : undefined);
  }
  const objects = getRoomSpace(readRoomState(dir), room.id).objects;
  const sticker = objects.find(o => o.id === 'gallery:' + galleryId)!;
  sticker.visible = false;
  sticker.placement3d = { mode: 'standee', pos: [1, 1, 1], scale: 1.2 };
  updateRoomSpace(dir, room.id, { objects });
  await place('sticker', room.id);
  const updated = getRoomSpace(readRoomState(dir), room.id).objects.find(o => o.id === sticker.id)!;
  assert.deepEqual(updated.placement3d, sticker.placement3d);
  assert.equal(updated.visible, true);
  await assert.rejects(place('frame', 'missing'), /房间不存在/);
  await assert.rejects(place('bad'), /相框或贴纸/);
  await assert.rejects(rpc('studio_gallery_place_room', { galleryId: 'missing', mode: 'frame' }), /找不到/);
  const off = setup(t, false);
  await assert.rejects(off.rpc('studio_gallery_place_room', { galleryId: off.photo().record.id, mode: 'frame' }), /未开启/);
});

test('来源优先匹配拍立得档案、行程和餐桌照片编号，旧照片可由提示词归类', async t => {
  const { dir, photo, rpc } = setup(t);
  const camera = photo('旅拍', '3D 盲盒拍立得').record.id;
  const trip = photo().record.id;
  const meal = photo().record.id;
  const studio = photo().record.id;
  const old = photo('漫游旅拍').record.id;
  writeOutingState(dir, { session: null, footprints: {}, trips: [{
    endedAt: 1, photos: [{ galleryId: trip }, { galleryId: meal }],
  } as never] });
  writeDiningState(dir, { unlockedSecrets: {}, meals: [], session: {
    id: 's', stage: 'dining', mode: 'cook', cookPace: 'light', date: '2026-12-01', mealSlot: '晚餐',
    weatherText: '', companion: '', startedAt: 1, usedIngredients: [], unlockedSecrets: [], note: '',
    dishes: [{ id: 'd', name: '汤', temp: '热', flavors: ['鲜'], ingredients: [], aroma: '香', texture: '滑', bite: '软' }],
    interactions: [], photos: [{ id: meal, at: 1, caption: '晚饭' }],
  } });
  const overview = await rpc('studio_imggen_overview') as { gallerySources: Record<string, string> };
  assert.deepEqual(overview.gallerySources, {
    [camera]: 'diorama', [trip]: 'outing', [meal]: 'dining', [studio]: 'studio', [old]: 'outing',
  });
});
