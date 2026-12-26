import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { exportAssetBundle, importAssetBundle } from '../src/backup.ts';
import { renderCustomComfyWorkflow, type ComfyApiGraph } from '../src/studio/comfy-workflow.ts';
import { composeLocalDrawPrompt, resolveComfyLoraWeightPreset } from '../src/studio/compose.ts';
import {
  buildImggenEnvLine,
  handleImggenTool,
  previewStudioDrawPrompt,
} from '../src/studio/imggen-service.ts';
import { readImggenSettings, writeImggenSettings } from '../src/studio/imggen-store.ts';
import type { StudioProfile } from '../src/studio/imggen-types.ts';
import { scanStudioLibrary } from '../src/studio/library.ts';
import { readStudioPresets } from '../src/studio/presets.ts';

function makeLocalProfile(patch: Partial<StudioProfile> = {}): StudioProfile {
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
    comfyDefaultLoras: [
      { file: 'Style/krea2_painter.safetensors', strength: 0.8, trigger: 'painter_style' },
      { file: 'krea2_shadow.safetensors', strength: 0.6, trigger: 'heavy_shadow' },
      { file: 'krea2_detail.safetensors', strength: 0.5, trigger: 'fine_detail' },
    ],
    comfyLoraWeightPresets: [
      {
        id: 'soft',
        name: '清透日常',
        note: '日常轻插画，关掉暗调光影',
        weights: {
          'style/krea2_painter.safetensors': 0.55,
          'krea2_shadow.safetensors': 0,
        },
      },
      {
        id: 'cinema',
        name: '电影厚涂',
        note: '夜景大片与强烈明暗',
        weights: {
          'style/krea2_painter.safetensors': 1.05,
          'krea2_shadow.safetensors': 0.9,
        },
      },
    ],
    comfyActiveLoraWeightPresetId: 'soft',
    ...patch,
  };
}

function makeCloudProfile(): StudioProfile {
  return {
    id: 'cloud-seedream',
    name: '云端 Seedream',
    backend: 'cloud',
    endpoint: 'ark',
    model: 'seedream-4',
    requestStyle: 'auto',
    refMode: 'auto',
    size: '1024x1024',
    maxRefs: 4,
    timeoutSec: 120,
    extraBody: '',
    extraHeaders: '',
    watermark: false,
  };
}

test('常驻权重包：设为 0 跳过挂载并剥离触发词，新增未登记常驻 LoRA 自动沿用基础默认权重', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'companion-lora-wpreset-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const profile = makeLocalProfile();
  const lib = scanStudioLibrary(dir);
  const presets = readStudioPresets(dir);

  // 「清透日常」把 krea2_shadow 设为 0、painter 改为 0.55；新增未登记的 krea2_detail 自动沿用基础权重 0.5。
  const resolved = resolveComfyLoraWeightPreset(profile);
  assert.equal(resolved.preset?.id, 'soft');
  const soft = composeLocalDrawPrompt({
    dataDir: dir,
    library: lib,
    presets,
    profile,
    loraWeightPreset: resolved.preset,
    prompt: 'sunny park afternoon',
    maxRefs: 0,
  });
  assert.deepEqual(
    soft.loras.map((l) => [l.file, l.strength]),
    [
      ['Style/krea2_painter.safetensors', 0.55],
      ['krea2_detail.safetensors', 0.5],
    ],
  );
  assert.deepEqual(soft.triggers, ['painter_style', 'fine_detail']);
  assert.ok(!soft.prompt.includes('heavy_shadow'));
  assert.deepEqual(soft.skippedLoraKeys, ['krea2_shadow.safetensors']);
  assert.ok(soft.loraNotes.some((n) => n.includes('清透日常') && n.includes('跳过挂载与触发词')));

  // 传 "default" 可显式绕开档案默认包，恢复全部基础默认权重。
  const backToDefault = resolveComfyLoraWeightPreset(profile, 'default');
  assert.equal(backToDefault.preset, null);
  assert.equal(backToDefault.explicitDefault, true);
  const base = composeLocalDrawPrompt({
    dataDir: dir,
    library: lib,
    presets,
    profile,
    loraWeightPreset: backToDefault.preset,
    prompt: 'sunny park afternoon',
    maxRefs: 0,
  });
  assert.deepEqual(
    base.loras.map((l) => [l.file, l.strength]),
    [
      ['Style/krea2_painter.safetensors', 0.8],
      ['krea2_shadow.safetensors', 0.6],
      ['krea2_detail.safetensors', 0.5],
    ],
  );
  assert.ok(base.triggers.includes('heavy_shadow'));

  // 即使权重包把 shadow 设为 0，单次 extraLoras 显式传同名 LoRA 仍可正常重新启用。
  const overrideByExtra = composeLocalDrawPrompt({
    dataDir: dir,
    library: lib,
    presets,
    profile,
    loraWeightPreset: resolved.preset,
    extraLoras: [{ file: 'krea2_shadow.safetensors', strength: 0.4, trigger: 'heavy_shadow' }],
    prompt: 'sunset',
    maxRefs: 0,
  });
  assert.ok(overrideByExtra.loras.some((l) => l.file === 'krea2_shadow.safetensors' && l.strength === 0.4));
  assert.ok(overrideByExtra.triggers.includes('heavy_shadow'));
});

test('常驻权重包持久化清洗残余键与悬空默认 ID，且随跨实例资产包完整迁移', (t) => {
  const dirA = mkdtempSync(join(tmpdir(), 'companion-lora-wpreset-a-'));
  const dirB = mkdtempSync(join(tmpdir(), 'companion-lora-wpreset-b-'));
  t.after(() => {
    rmSync(dirA, { recursive: true, force: true });
    rmSync(dirB, { recursive: true, force: true });
  });

  const profile = makeLocalProfile({
    comfyDefaultLoras: [
      { file: 'Style/krea2_painter.safetensors', strength: 0.8 },
    ],
    comfyLoraWeightPresets: [
      {
        id: 'soft',
        name: '清透日常',
        note: '轻描淡写',
        weights: {
          'Style\\krea2_painter.safetensors': 0.45,
          'deleted_old.safetensors': 0.9,
        },
      },
    ],
    comfyActiveLoraWeightPresetId: 'missing-id',
  });
  writeImggenSettings(dirA, { activeProfileId: profile.id, profiles: [profile] });
  const saved = readImggenSettings(dirA).profiles[0];
  // 悬空默认 ID 自动清空；已删除 LoRA 残余键自动清理；反斜杠/大小写键规范化。
  assert.equal(saved.comfyActiveLoraWeightPresetId, undefined);
  assert.deepEqual(saved.comfyLoraWeightPresets?.[0].weights, {
    'style/krea2_painter.safetensors': 0.45,
  });

  // 设回合法默认包后通过资产包导出导入到新实例，完整保留权重包与默认激活项。
  writeImggenSettings(dirA, {
    activeProfileId: profile.id,
    profiles: [{ ...saved, comfyActiveLoraWeightPresetId: 'soft' }],
  });
  const bundle = exportAssetBundle(dirA, ['imggen_profiles']);
  importAssetBundle(dirB, bundle, 'overwrite');
  const imported = readImggenSettings(dirB).profiles.find((p) => p.id === profile.id);
  assert.equal(imported?.comfyActiveLoraWeightPresetId, 'soft');
  assert.deepEqual(imported?.comfyLoraWeightPresets?.[0].weights, {
    'style/krea2_painter.safetensors': 0.45,
  });
});

test('自定义工作流硬编码同名 LoRA 节点按常驻权重包原地覆写权重，设为 0 的节点同步归零', () => {
  const template: ComfyApiGraph = {
    '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'base.safetensors' } },
    '2': {
      class_type: 'LoraLoader',
      inputs: {
        model: ['1', 0],
        clip: ['1', 1],
        lora_name: 'Style\\krea2_painter.safetensors',
        strength_model: 0.9,
        strength_clip: 0.9,
      },
    },
    '3': {
      class_type: 'LoraLoaderModelOnly',
      inputs: {
        model: ['2', 0],
        lora_name: 'krea2_shadow.safetensors',
        strength_model: 0.7,
      },
    },
    '4': { class_type: 'CLIPTextEncode', inputs: { clip: ['2', 1], text: '{{positive}}' } },
    '5': { class_type: 'CLIPTextEncode', inputs: { clip: ['2', 1], text: '{{negative}}' } },
    '6': {
      class_type: 'KSampler',
      inputs: {
        model: ['3', 0],
        positive: ['4', 0],
        negative: ['5', 0],
        latent_image: ['7', 0],
        seed: 1,
        steps: 20,
        cfg: 5,
        sampler_name: 'euler',
        scheduler: 'simple',
        denoise: 1,
      },
    },
    '7': { class_type: 'EmptyLatentImage', inputs: { width: 1024, height: 1024, batch_size: 1 } },
  };

  const rendered = renderCustomComfyWorkflow({
    template,
    prompt: 'hello',
    negative: '',
    width: 1024,
    height: 1024,
    count: 1,
    seed: 42,
    steps: 20,
    cfg: 5,
    sampler: 'euler',
    scheduler: 'simple',
    denoise: 1,
    loras: [{ file: 'Style/krea2_painter.safetensors', strength: 0.45 }],
    disabledLoraKeys: ['krea2_shadow.safetensors'],
    arch: 'krea2',
  });

  // 同名硬编码 LoraLoader 原地更新为新权重，且不重复新增节点；被权重包设为 0 的节点同步归零。
  assert.equal(rendered['2'].inputs.strength_model, 0.45);
  assert.equal(rendered['2'].inputs.strength_clip, 0.45);
  assert.equal(rendered['3'].inputs.strength_model, 0);
  const loraNodeCount = Object.values(rendered).filter(
    (n) => n.class_type === 'LoraLoader' || n.class_type === 'LoraLoaderModelOnly',
  ).length;
  assert.equal(loraNodeCount, 2);
});

test('伴侣工具与预览全链路：环境行露出、profiles/keywords 展示、use_profile 切换、未命中与云端误传提示', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'companion-lora-wpreset-svc-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const local = makeLocalProfile();
  const cloud = makeCloudProfile();
  writeImggenSettings(dir, { activeProfileId: local.id, profiles: [local, cloud] });

  // 1. 本地档案环境行露出常驻权重包及当前默认标记；profiles/keywords 均展示说明。
  assert.match(buildImggenEnvLine(dir), /常驻权重包：清透日常\(当前\)\/电影厚涂/);
  const profilesOut = String(await handleImggenTool(dir, { action: 'profiles' }));
  assert.match(profilesOut, /常驻权重包：清透日常\(当前\):日常轻插画，关掉暗调光影、电影厚涂:夜景大片与强烈明暗/);
  const keywordsOut = String(await handleImggenTool(dir, { action: 'keywords' }));
  assert.match(keywordsOut, /当前档案「本地 Krea2」常驻权重包.*清透日常（当前默认）/s);

  // 2. 预览支持按次指定另一权重包，以及传错包名明确提示可用包。
  const previewCinema = previewStudioDrawPrompt(dir, { prompt: 'night street', loraWeightPreset: '电影厚涂' });
  assert.equal(previewCinema.backend, 'comfyui');
  assert.equal(previewCinema.loraWeightPreset, '电影厚涂');
  assert.deepEqual(
    previewCinema.loras?.map((l) => [l.file, l.strength]),
    [
      ['Style/krea2_painter.safetensors', 1.05],
      ['krea2_shadow.safetensors', 0.9],
      ['krea2_detail.safetensors', 0.5],
    ],
  );
  const previewBad = previewStudioDrawPrompt(dir, { prompt: 'night street', loraWeightPreset: '不存在的包' });
  assert.ok(previewBad.missing.some((m) => m.includes('不存在的包') && m.includes('清透日常')));

  // 3. 伴侣用 use_profile 只传 lora_preset 即可快捷持久切换当前档案的默认权重包，传 default 还原基础默认。
  const switched = String(await handleImggenTool(dir, { action: 'use_profile', lora_preset: '电影厚涂' }));
  assert.match(switched, /常驻权重包已设为「电影厚涂」/);
  assert.equal(readImggenSettings(dir).profiles[0].comfyActiveLoraWeightPresetId, 'cinema');
  assert.match(buildImggenEnvLine(dir), /常驻权重包：清透日常\/电影厚涂\(当前\)/);

  const reset = String(await handleImggenTool(dir, { action: 'use_profile', lora_preset: 'default' }));
  assert.match(reset, /常驻权重包已恢复为「基础默认」/);
  assert.equal(readImggenSettings(dir).profiles[0].comfyActiveLoraWeightPresetId, undefined);

  // 4. 切换到云端档案后：环境行零增量，传 lora_preset 明确提示不静默吞错。
  await handleImggenTool(dir, { action: 'use_profile', profile: 'cloud-seedream' });
  assert.doesNotMatch(buildImggenEnvLine(dir), /常驻权重包/);
  const cloudUseErr = String(await handleImggenTool(dir, { action: 'use_profile', lora_preset: '电影厚涂' }));
  assert.match(cloudUseErr, /云端档案，不支持本地常驻权重包/);
  const cloudPreview = previewStudioDrawPrompt(dir, { prompt: 'portrait', loraWeightPreset: '电影厚涂' });
  assert.ok(cloudPreview.missing.some((m) => m.includes('云端档案不支持本地常驻权重包')));
});
