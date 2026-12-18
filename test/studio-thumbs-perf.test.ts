import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { deleteGalleryRecord, saveGalleryImage } from '../src/studio/imggen-store.ts';
import { readGalleryImageAsync, studioThumbsDir } from '../src/studio/thumbs.ts';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

test('readGalleryImageAsync 异步读图支持 thumb/full 模式且小图直出不报错', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'companion-thumbs-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const { record } = saveGalleryImage(dir, TINY_PNG, 'png', {
    profileId: 'local-krea2',
    profileName: '本地 Krea2',
    backend: 'comfyui',
    model: 'krea2.safetensors',
    prompt: '小图直出测试',
    composedPrompt: 'full composed prompt text',
    characters: [],
    outfits: [],
    scene: '',
    props: [],
    keywords: {},
    refCount: 0,
    source: 'panel',
    category: 'photo',
  });

  const thumbRes = await readGalleryImageAsync(dir, record.id, 'thumb');
  assert.equal(thumbRes.ok, true);
  if (thumbRes.ok) {
    assert.ok(thumbRes.dataUrl.startsWith('data:image/png;base64,'));
    assert.equal(thumbRes.record.composedPrompt, 'full composed prompt text');
  }

  const fullRes = await readGalleryImageAsync(dir, record.id, 'full');
  assert.equal(fullRes.ok, true);
  if (fullRes.ok) {
    assert.equal(fullRes.isThumb, false);
  }

  assert.equal(deleteGalleryRecord(dir, record.id), true);
  if (existsSync(studioThumbsDir(dir))) {
    assert.equal(readdirSync(studioThumbsDir(dir)).length, 0);
  }
});
