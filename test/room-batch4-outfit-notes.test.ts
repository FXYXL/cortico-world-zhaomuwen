import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { exportAssetBundle, importAssetBundle } from '../src/backup.ts';
import { companionDefaults } from '../src/config.ts';
import { buildRoomSnapshot } from '../src/room/service.ts';
import { markRoomNotesRead, readRoomState } from '../src/room/store.ts';
import type { RoomSnapshot } from '../src/room/types.ts';
import {
  readStudioChibiDataUrl,
  removeStudioChibiSprite,
  saveStudioChibiSprite,
  scanStudioLibrary,
  studioLibraryRoot,
  upsertStudioEntry,
} from '../src/studio/library.ts';
import { wearOutfit, writeWardrobeState } from '../src/studio/wardrobe.ts';
import type { DashboardData } from '../src/webui/api/types.ts';
import { CompanionWorld } from '../src/world.ts';

const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';
const maidUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const maid = { category: 'outfits', id: 'outfit-maid', name: '女仆装' } as const;
const card = { category: 'characters', id: 'cat', name: '猫猫' } as const;

function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'cw-room-batch4-'));
  const cfg = { ...companionDefaults(), builtinRoomEnabled: true, roomShowInNow: false };
  const world = new CompanionWorld({ dataDir: dir, cfg, timezone: 'Asia/Shanghai' } as never);
  t.after(async () => {
    await world.stop();
    rmSync(dir, { recursive: true, force: true });
  });
  const dataDir = join(dir, 'private-companion');
  const snapshot = (activity = '在书桌写字', sleeping = false) => buildRoomSnapshot({
    dataDir, tz: 'Asia/Shanghai', sleeping, activity, location: '房间里',
    weather: null, journal: [], openTodosCount: 0, openPromisesCount: 0,
  });
  return { dataDir, cfg, invoke: world.webUi().invoke!, snapshot };
}

test('同一坐姿跟随穿脱切换，睡觉和挥手优先使用通用精确动作，缺图才回退待机', async (t) => {
  const { dataDir, invoke, snapshot } = setup(t);
  upsertStudioEntry(dataDir, card);
  upsertStudioEntry(dataDir, maid);
  for (const pose of ['idle', 'sit', 'wave', 'sleep']) {
    saveStudioChibiSprite(dataDir, card.id, pose, { dataUrl });
  }
  for (const pose of ['sit', 'idle']) {
    await invoke('life', 'studio_chibi_save', [{ id: card.id, pose, outfitId: maid.id, dataUrl: maidUrl }]);
  }
  const entry = scanStudioLibrary(dataDir).byCategory.characters[0];
  assert.deepEqual(entry.chibiOutfitSprites, { [maid.id]: { sit: 'sit.png', idle: 'idle.png' } });
  assert.equal(snapshot().sprite.dataUrl, dataUrl);
  const { state } = wearOutfit(dataDir, { outfit: maid.name });
  const dressed = snapshot();
  assert.equal(dressed.sprite.pose, 'sit');
  assert.equal(dressed.sprite.dataUrl, maidUrl);
  assert.equal(dressed.character.matchedOutfitSticker, 'outfit-maid:sit');
  writeWardrobeState(dataDir, { ...state, currentOutfitId: undefined });
  assert.equal(snapshot().sprite.dataUrl, maidUrl);
  for (const [activity, pose] of [['出门散步', 'wave'], ['睡觉', 'sleep']]) {
    const exact = snapshot(activity);
    assert.equal(exact.presence.pose, pose);
    assert.equal(exact.sprite.pose, pose);
    assert.equal(exact.sprite.dataUrl, dataUrl);
    assert.equal(exact.character.matchedOutfitSticker, undefined);
    removeStudioChibiSprite(dataDir, card.id, pose);
    const fallback = snapshot(activity);
    assert.equal(fallback.sprite.pose, 'idle');
    assert.equal(fallback.sprite.dataUrl, pose === 'sleep' ? dataUrl : maidUrl);
    assert.equal(fallback.character.matchedOutfitSticker, pose === 'sleep' ? undefined : 'outfit-maid:idle');
  }
  wearOutfit(dataDir, { outfit: '便服' });
  const changed = snapshot();
  assert.equal(changed.sprite.pose, 'sit');
  assert.equal(changed.sprite.dataUrl, dataUrl);
  assert.equal(changed.character.matchedOutfitSticker, undefined);
});

test('旧绑定只匹配对应动作，新套组优先，清除专属贴纸保留旧绑定', async (t) => {
  const { dataDir, invoke, snapshot } = setup(t);
  await invoke('life', 'studio_library_upsert', [{
    ...card,
    chibiOutfitBindings: { ' MAID_SIT ': ' outfit-maid ', ' ': '错误', wave: ' ', idle: 123 },
  }]);
  const saved = upsertStudioEntry(dataDir, card);
  assert.deepEqual(saved.chibiOutfitBindings, { maid_sit: 'outfit-maid' });
  for (const pose of ['idle', 'sit', 'maid_sit']) {
    saveStudioChibiSprite(dataDir, card.id, pose, { dataUrl });
  }
  upsertStudioEntry(dataDir, maid);

  assert.equal(snapshot().sprite.pose, 'sit');
  wearOutfit(dataDir, { outfit: 'outfit-maid' });
  const dressed = snapshot();
  assert.equal(dressed.presence.pose, 'sit');
  assert.equal(dressed.sprite.pose, 'maid_sit');
  assert.equal(dressed.character.matchedOutfitSticker, 'maid_sit');
  assert.equal(snapshot('看窗外').sprite.pose, 'idle');
  assert.equal(snapshot('睡觉', true).sprite.pose, 'idle');
  saveStudioChibiSprite(dataDir, card.id, 'sit', { dataUrl: maidUrl }, maid.id);
  assert.equal(snapshot().character.matchedOutfitSticker, 'outfit-maid:sit');
  await invoke('life', 'studio_chibi_remove', [card.id, 'sit', maid.id]);
  assert.equal(snapshot().character.matchedOutfitSticker, 'maid_sit');

  wearOutfit(dataDir, { outfit: '便服' });
  const changed = snapshot();
  assert.equal(changed.sprite.pose, 'sit');
  assert.equal(changed.character.matchedOutfitSticker, undefined);

  await invoke('life', 'studio_entry_save', [{
    ...card, chibiOutfitBindings: { missing_sit: 'Maid', maid_wave: 'MAID', maid_sit: 'maid' },
  }]);
  saveStudioChibiSprite(dataDir, card.id, 'maid_wave', { dataUrl });
  wearOutfit(dataDir, { outfit: 'Maid' });
  assert.equal(snapshot().sprite.pose, 'maid_sit');
  const removed = removeStudioChibiSprite(dataDir, card.id, 'maid_sit');
  assert.deepEqual(removed?.chibiOutfitBindings, { missing_sit: 'Maid', maid_wave: 'MAID' });
  assert.equal(snapshot().sprite.pose, 'sit');
  assert.equal(snapshot('出门').sprite.pose, 'maid_wave');
});

test('自定义姿势原地编辑保留两套图片，仅穿搭有图时也按新关键词命中', async (t) => {
  const { dataDir, invoke, snapshot } = setup(t);
  upsertStudioEntry(dataDir, card);
  upsertStudioEntry(dataDir, maid);
  const target = { id: card.id, poseId: 'reading' };
  await invoke('life', 'studio_chibi_pose_upsert', [{ ...target, label: '看书', keywords: ['阅读'], promptHint: '捧书' }]);
  saveStudioChibiSprite(dataDir, card.id, target.poseId, { dataUrl });
  saveStudioChibiSprite(dataDir, card.id, target.poseId, { dataUrl: maidUrl }, maid.id);
  const fields = { label: '读报', keywords: ['晨报', '晚报'], promptHint: '展开报纸' };
  await invoke('life', 'studio_chibi_pose_upsert', [{ ...target, ...fields }]);
  const entry = scanStudioLibrary(dataDir).byCategory.characters[0];
  assert.deepEqual(entry.customChibiPoses, [{ id: target.poseId, ...fields }]);
  assert.equal(snapshot('读晨报').sprite.dataUrl, dataUrl);
  wearOutfit(dataDir, { outfit: maid.id });
  assert.equal(snapshot('读晚报').sprite.dataUrl, maidUrl);
  removeStudioChibiSprite(dataDir, card.id, target.poseId);
  const dressed = snapshot('读晨报');
  assert.equal(dressed.presence.pose, target.poseId);
  assert.equal(dressed.character.matchedOutfitSticker, 'outfit-maid:reading');
  assert.notEqual(snapshot('阅读').presence.pose, target.poseId);
  await invoke('life', 'studio_chibi_pose_remove', [card.id, target.poseId]);
  assert.equal(scanStudioLibrary(dataDir).byCategory.characters[0].chibiOutfitSprites, undefined);
});

test('按套组替换扩展名、读取和删除互不影响，资产包能还原同名贴纸', async (t) => {
  const { dataDir, invoke } = setup(t);
  upsertStudioEntry(dataDir, { ...card, chibiOutfitBindings: { sit: maid.id } });
  saveStudioChibiSprite(dataDir, card.id, 'sit', { dataUrl });
  saveStudioChibiSprite(dataDir, card.id, 'sit', { dataUrl }, 'other');
  const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
  saveStudioChibiSprite(dataDir, card.id, 'sit', { dataUrl: gif }, maid.id);
  saveStudioChibiSprite(dataDir, card.id, 'sit', { dataUrl: maidUrl }, maid.id);
  assert.deepEqual(readdirSync(join(studioLibraryRoot(dataDir), 'characters', card.id, 'chibi', 'outfits', maid.id)), ['sit.png']);
  const image = await invoke('life', 'studio_chibi_image', [card.id, 'sit', maid.id]) as { dataUrl: string };
  assert.equal(image.dataUrl, maidUrl);
  const restored = setup(t).dataDir;
  importAssetBundle(restored, exportAssetBundle(dataDir, ['wardrobe_library']));
  for (const outfitId of [undefined, maid.id, 'other']) {
    const read = readStudioChibiDataUrl(restored, card.id, 'sit', false, outfitId);
    assert.equal(read.ok && read.dataUrl, outfitId === maid.id ? maidUrl : dataUrl);
  }
  await invoke('life', 'studio_chibi_delete', [card.id, 'sit', maid.id]);
  assert.equal(readStudioChibiDataUrl(dataDir, card.id, 'sit', false, maid.id).ok, false);
  const entry = scanStudioLibrary(dataDir).byCategory.characters[0];
  assert.deepEqual(entry.chibiOutfitSprites, { other: { sit: 'sit.png' } });
  assert.deepEqual(entry.chibiOutfitBindings, { sit: maid.id });
  assert.equal(entry.chibiSprites?.sit, 'sit.png');
});

test('小房间与仪表盘只统计上次已读之后的伴侣纸条', async (t) => {
  const now = Date.parse('2026-12-01T12:00:00+08:00');
  t.mock.timers.enable({ apis: ['Date'], now });
  const { dataDir, cfg, invoke } = setup(t);
  const add = async (by: 'companion' | 'owner') =>
    await invoke('life', 'room_add_note', [{ by, text: '记得喝水' }]) as RoomSnapshot;
  const dashboard = async () => await invoke('life', 'dashboard', []) as DashboardData;

  assert.equal((await add('companion')).stats.unreadCompanionNotesCount, 1);
  assert.equal((await dashboard()).roomUnreadNotesCount, 1);
  assert.equal((await add('owner')).stats.unreadCompanionNotesCount, 1);

  const result = await invoke('life', 'room_notes_mark_read', []) as {
    ok: boolean; unreadCompanionNotesCount: number; snapshot: RoomSnapshot;
  };
  assert.equal(result.ok, true);
  assert.equal(result.unreadCompanionNotesCount, 0);
  assert.equal(result.snapshot.stats.unreadCompanionNotesCount, 0);
  assert.equal((await dashboard()).roomUnreadNotesCount, 0);
  markRoomNotesRead(dataDir, now - 1);
  assert.equal(readRoomState(dataDir).lastOwnerNotesReadAt, now);

  t.mock.timers.tick(1);
  assert.equal((await add('owner')).stats.unreadCompanionNotesCount, 0);
  assert.equal((await add('companion')).stats.unreadCompanionNotesCount, 1);
  assert.equal((await dashboard()).roomUnreadNotesCount, 1);
  cfg.builtinRoomEnabled = false;
  assert.equal((await dashboard()).roomUnreadNotesCount, 0);
});
