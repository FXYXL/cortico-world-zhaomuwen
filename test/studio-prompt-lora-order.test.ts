import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { composeLocalDrawPrompt, DEFAULT_COMFY_LORA_ORDER, normalizeComfyLoraOrder } from '../src/studio/compose.ts';
import { readImggenSettings, writeImggenSettings } from '../src/studio/imggen-store.ts';
import type { StudioProfile, StudioStylePreset } from '../src/studio/imggen-types.ts';
import { scanStudioLibrary, upsertStudioEntry } from '../src/studio/library.ts';
import { readStudioPresets } from '../src/studio/presets.ts';

function makeProfile(patch: Partial<StudioProfile> = {}): StudioProfile {
  return {
    id: 'local-krea2',
    name: '本地 Krea2',
    backend: 'comfyui',
    endpoint: '',
    model: '',
    requestStyle: 'auto',
    refMode: 'auto',
    size: '1024x1024',
    maxRefs: 0,
    timeoutSec: 300,
    extraBody: '',
    extraHeaders: '',
    watermark: false,
    comfyUrl: 'http://127.0.0.1:8188',
    comfyArch: 'krea2',
    comfyPromptMode: 'direct',
    ...patch,
  };
}

test('默认拼词为 档案前缀 -> 激活词 -> 正文 -> 档案后缀，且支持切换回激活词优先', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'companion-prompt-order-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  upsertStudioEntry(dir, {
    category: 'characters',
    name: '测试角色',
    loras: { krea2: { file: 'krea2_char.safetensors', strength: 0.9, trigger: 'char_trig' } },
  });
  const lib = scanStudioLibrary(dir);
  const presets = readStudioPresets(dir);

  const prefixFirst = composeLocalDrawPrompt({
    dataDir: dir,
    library: lib,
    presets,
    profile: makeProfile({
      comfyPositivePrefix: 'masterpiece, best quality',
      comfyPositiveSuffix: 'soft rim light',
    }),
    prompt: 'sitting by the window',
    characters: ['测试角色'],
    maxRefs: 0,
  });
  assert.ok(prefixFirst.prompt.indexOf('masterpiece, best quality') < prefixFirst.prompt.indexOf('char_trig'));
  assert.ok(prefixFirst.prompt.indexOf('char_trig') < prefixFirst.prompt.indexOf('sitting by the window'));
  assert.ok(prefixFirst.prompt.indexOf('sitting by the window') < prefixFirst.prompt.indexOf('soft rim light'));

  const triggerFirst = composeLocalDrawPrompt({
    dataDir: dir,
    library: lib,
    presets,
    profile: makeProfile({
      comfyPositivePrefix: 'masterpiece, best quality',
      comfyPositiveSuffix: 'soft rim light',
      comfyPromptOrder: 'trigger_first',
    }),
    prompt: 'sitting by the window',
    characters: ['测试角色'],
    maxRefs: 0,
  });
  assert.ok(triggerFirst.prompt.indexOf('char_trig') < triggerFirst.prompt.indexOf('masterpiece, best quality'));
  assert.ok(triggerFirst.prompt.indexOf('masterpiece, best quality') < triggerFirst.prompt.indexOf('sitting by the window'));
  assert.ok(triggerFirst.prompt.indexOf('sitting by the window') < triggerFirst.prompt.indexOf('soft rim light'));
});

test('默认 LoRA 顺序为 档案默认 -> 画风包 -> 素材库 -> 单次额外，且支持按档案自由重排并持久化', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'companion-lora-order-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  upsertStudioEntry(dir, {
    category: 'characters',
    name: '小鲸鱼',
    loras: { krea2: { file: 'krea2_whale.safetensors', strength: 0.9, trigger: 'whale_trig' } },
  });
  upsertStudioEntry(dir, {
    category: 'outfits',
    name: '星空裙',
    loras: { krea2: { file: '', trigger: 'starry_dress_trig' } },
  });
  const lib = scanStudioLibrary(dir);
  const presets = readStudioPresets(dir);
  const stylePreset: StudioStylePreset = {
    id: 'watercolor',
    name: '水彩绘本',
    loras: { krea2: { file: 'krea2_watercolor.safetensors', strength: 0.7, trigger: 'watercolor_trig' } },
  };

  assert.deepEqual(normalizeComfyLoraOrder(undefined), DEFAULT_COMFY_LORA_ORDER);

  const defaultRes = composeLocalDrawPrompt({
    dataDir: dir,
    library: lib,
    presets,
    profile: makeProfile({
      comfyDefaultLoras: [{ file: 'krea2_base.safetensors', strength: 0.8, trigger: 'base_trig' }],
    }),
    prompt: 'smiling',
    characters: ['小鲸鱼'],
    outfits: ['星空裙'],
    stylePreset,
    extraLoras: [{ file: 'krea2_extra.safetensors', strength: 0.5, trigger: 'extra_trig' }],
    maxRefs: 0,
  });
  assert.deepEqual(
    defaultRes.loras.map((l) => l.file),
    ['krea2_base.safetensors', 'krea2_watercolor.safetensors', 'krea2_whale.safetensors', 'krea2_extra.safetensors'],
  );
  assert.deepEqual(
    defaultRes.triggers,
    ['base_trig', 'watercolor_trig', 'whale_trig', 'starry_dress_trig', 'extra_trig'],
  );

  const customOrder = ['library', 'style', 'profile', 'extra'] as const;
  const customRes = composeLocalDrawPrompt({
    dataDir: dir,
    library: lib,
    presets,
    profile: makeProfile({
      comfyLoraOrder: [...customOrder],
      comfyDefaultLoras: [{ file: 'krea2_base.safetensors', strength: 0.8, trigger: 'base_trig' }],
    }),
    prompt: 'smiling',
    characters: ['小鲸鱼'],
    outfits: ['星空裙'],
    stylePreset,
    extraLoras: [{ file: 'krea2_extra.safetensors', strength: 0.5, trigger: 'extra_trig' }],
    maxRefs: 0,
  });
  assert.deepEqual(
    customRes.loras.map((l) => l.file),
    ['krea2_whale.safetensors', 'krea2_watercolor.safetensors', 'krea2_base.safetensors', 'krea2_extra.safetensors'],
  );
  assert.deepEqual(
    customRes.triggers,
    ['whale_trig', 'starry_dress_trig', 'watercolor_trig', 'base_trig', 'extra_trig'],
  );

  writeImggenSettings(dir, {
    activeProfileId: 'local-krea2',
    profiles: [
      makeProfile({
        comfyPositivePrefix: 'masterpiece',
        comfyPositiveSuffix: 'detailed eyes',
        comfyPromptOrder: 'trigger_first',
        comfyLoraOrder: ['style', 'profile'],
      }),
    ],
  });
  const reloaded = readImggenSettings(dir).profiles[0];
  assert.equal(reloaded.comfyPositiveSuffix, 'detailed eyes');
  assert.equal(reloaded.comfyPromptOrder, 'trigger_first');
  assert.deepEqual(reloaded.comfyLoraOrder, ['style', 'profile', 'library', 'extra']);
});
