import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { companionDefaults } from '../src/config.ts';
import { upsertMilestone } from '../src/life/milestones.ts';
import { buildRoomSnapshot } from '../src/room/service.ts';
import { updateRoomSpace } from '../src/room/store.ts';
import {
  readGalleryRecords,
  saveGalleryImage,
  saveProfileApiKey,
  setGalleryRecordStarred,
  studioGalleryIndexPath,
  writeImggenSettings,
} from '../src/studio/imggen-store.ts';
import type { StudioGalleryCategory, StudioGalleryRecord } from '../src/studio/imggen-types.ts';
import { CompanionWorld } from '../src/world.ts';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

function tempDir(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'cw-studio-star-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function savePhoto(dir: string, category?: StudioGalleryCategory, starred = false) {
  return saveGalleryImage(dir, png, 'png', {
    profileId: 'p', profileName: '测试', backend: 'cloud', model: 'm',
    prompt: '窗边', composedPrompt: '窗边的猫', characters: [], outfits: [], scene: '', props: [],
    keywords: {}, refCount: 0, source: 'panel', category, starred,
  }).record;
}

test('相册收藏与取消同步更新索引和缓存，未知 ID 不修改索引', (t) => {
  const dir = tempDir(t);
  const { id } = savePhoto(dir);
  const next = savePhoto(dir);
  const index = () => JSON.parse(readFileSync(studioGalleryIndexPath(dir), 'utf8'));
  for (const starred of [true, false]) {
    assert.equal(setGalleryRecordStarred(dir, id, starred)?.starred, starred);
    assert.equal(readGalleryRecords(dir)[1].starred, starred);
    assert.equal(index()[1].starred, starred);
    assert.equal(index()[0].id, next.id);
    assert.equal(index()[0].starred, false);
  }
  const before = index();
  assert.equal(setGalleryRecordStarred(dir, 'missing', true), null);
  assert.deepEqual(index(), before);
});

test('收藏相框只轮播常规照片，兼容无分类旧图，无收藏时回退最新常规照片', (t) => {
  const dir = tempDir(t);
  updateRoomSpace(dir, 'main', { frameMode: 'starred_shuffle' });
  const frame = (frameShuffleSeed: string) => buildRoomSnapshot({
    dataDir: dir, tz: 'Asia/Shanghai', now: new Date('2026-12-10T04:00:00Z'),
    sleeping: false, activity: '休息', location: '家', weather: null,
    journal: [], openTodosCount: 0, openPromisesCount: 0, viewingRoomId: 'main', frameShuffleSeed,
  }).frame;
  const sticker = savePhoto(dir, 'chibi', true);
  upsertMilestone(dir, { title: '纪念日', date: '2026-12-10', coverGalleryId: sticker.id });
  assert.equal(frame('empty').galleryId, undefined);
  const old = savePhoto(dir, undefined, true);
  const photo = savePhoto(dir, 'photo', true);
  const latest = savePhoto(dir, 'photo');
  savePhoto(dir, 'room_object', true);
  savePhoto(dir, 'room_bg', true);
  assert.equal(frame('a').mode, 'starred_shuffle');
  assert.equal(frame('a').galleryId, frame('a').galleryId);
  const ids = new Set(Array.from({ length: 16 }, (_, i) => frame(String(i)).galleryId));
  assert.deepEqual(ids, new Set([old.id, photo.id]));
  setGalleryRecordStarred(dir, old.id, false);
  assert.equal(frame('b').galleryId, photo.id);
  setGalleryRecordStarred(dir, photo.id, false);
  assert.equal(frame('c').galleryId, latest.id);
});

test('云端与本地试画、收藏和精简列表保留同参复画字段', async (t) => {
  const root = tempDir(t);
  const dir = join(root, 'private-companion');
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    switch (new URL(url).pathname) {
      case '/v1/images/generations': return Response.json({ data: [{ b64_json: png.toString('base64') }] });
      case '/system_stats': return Response.json({ devices: [] });
      case '/history': return Response.json({});
      case '/prompt': return Response.json({ prompt_id: 'job' });
      case '/history/job': return Response.json({ job: { outputs: { '1': { images: [{ filename: 'test.png' }] } } } });
      case '/view': return new Response(png, { headers: { 'content-type': 'image/png' } });
      default: throw new Error(`未预期的请求：${url}`);
    }
  });
  writeImggenSettings(dir, {
    profiles: [
      { id: 'cloud', name: '云端', backend: 'cloud', endpoint: 'https://mock.invalid/v1', model: 'mock', requestStyle: 'openai' },
      { id: 'local', name: '本地', backend: 'comfyui', comfyUrl: 'http://127.0.0.1:8188', comfyArch: 'illustrious', comfyDefaultModel: 'test.safetensors' },
    ],
    stylePresets: [{ id: 'watercolor', name: '水彩', promptHint: '淡彩' }],
  });
  saveProfileApiKey(dir, 'cloud', 'mock-key');
  const cfg = { ...companionDefaults(), enabled: true, builtinImggenEnabled: true };
  const world = new CompanionWorld({ dataDir: root, cfg, persist: () => {} } as never);
  const invoke = world.webUi().invoke!;
  const extraLoras = ['light.safetensors:0.75:sunshine'];
  for (const profileId of ['cloud', 'local']) {
    const draw = await invoke('life', 'studio_imggen_draw', [{
      profileId, prompt: '窗边的猫', size: '3:4', style: 'watercolor', extraLoras, seed: 0,
    }]) as { ok: boolean; message: string; records: StudioGalleryRecord[] };
    assert.equal(draw.ok, true, draw.message);
    const { id } = draw.records[0];
    const starred = await invoke('life', 'studio_gallery_star', [{ id, starred: true }]);
    const saved = readGalleryRecords(dir)[0];
    assert.deepEqual(starred, { ok: true, id, starred: true, record: saved });
    assert.ok(saved.composedPrompt);
    assert.equal(saved.aspectRatio, '3:4');
    assert.equal(saved.stylePresetId, 'watercolor');
    assert.equal(saved.stylePreset, '水彩');
    assert.deepEqual(saved.extraLoras, extraLoras);
    assert.equal(saved.seed, 0);
    assert.equal(saved.starred, true);
    const { gallery } = await invoke('life', 'studio_imggen_overview', []) as { gallery: StudioGalleryRecord[] };
    assert.deepEqual(gallery[0], { ...saved, composedPrompt: '' });
  }
  await assert.rejects(async () => invoke('life', 'studio_gallery_star', [{ id: 'missing', starred: true }]), /找不到/);
});
