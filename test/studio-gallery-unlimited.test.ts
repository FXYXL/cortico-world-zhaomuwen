import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import {
  readGalleryRecords,
  reconcileGalleryRecords,
  saveGalleryImage,
} from '../src/studio/imggen-store.ts';

/** 最小合法 1x1 PNG，用于快速落盘测试。 */
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

test('相册索引不再受 240 条硬上限截断，超过 250 张全部保留', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'companion-gallery-unlimited-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  for (let i = 0; i < 252; i += 1) {
    saveGalleryImage(dir, TINY_PNG, 'png', {
      profileId: i % 2 === 0 ? 'local-krea2' : 'local-qwen21',
      profileName: i % 2 === 0 ? '本地 Krea2' : '本地 Qwen',
      backend: 'comfyui',
      model: 'test.safetensors',
      prompt: `测试图 #${i + 1}`,
      composedPrompt: `test #${i + 1}`,
      characters: [],
      outfits: [],
      scene: '',
      props: [],
      keywords: {},
      refCount: 0,
      source: 'panel',
      category: 'photo',
    });
  }
  const records = readGalleryRecords(dir);
  assert.equal(records.length, 252);
  assert.equal(records[0].prompt, '测试图 #252');
  assert.equal(records[251].prompt, '测试图 #1');
});

test('reconcileGalleryRecords 能补回磁盘遗留旧图且重复调用幂等', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'companion-gallery-reconcile-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  saveGalleryImage(dir, TINY_PNG, 'png', {
    profileId: 'local-krea2',
    profileName: '本地 Krea2',
    backend: 'comfyui',
    model: 'krea2.safetensors',
    prompt: '已在索引中的图',
    composedPrompt: 'indexed',
    characters: [],
    outfits: [],
    scene: '',
    props: [],
    keywords: {},
    refCount: 0,
    source: 'panel',
    category: 'photo',
  });

  const legacyDayDir = join(dir, 'studio', 'gallery', '2026-12-01');
  mkdirSync(legacyDayDir, { recursive: true });
  writeFileSync(join(legacyDayDir, 'img-091500-deadbeef.png'), TINY_PNG);
  writeFileSync(join(legacyDayDir, 'img-183000-cafebabe.png'), TINY_PNG);

  const first = reconcileGalleryRecords(dir);
  assert.equal(first.added, 2);
  assert.equal(first.total, 3);
  assert.equal(first.gallery.filter((r) => r.profileId === 'legacy-recovered').length, 2);

  const second = reconcileGalleryRecords(dir);
  assert.equal(second.added, 0);
  assert.equal(second.total, 3);
});
