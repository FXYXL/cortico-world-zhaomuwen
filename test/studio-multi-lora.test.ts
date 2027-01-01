import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { composeCloudDrawPrompt, composeLocalDrawPrompt } from '../src/studio/compose.ts';
import type { StudioPresets, StudioProfile } from '../src/studio/imggen-types.ts';
import { addStudioEntryImage, scanStudioLibrary, upsertStudioEntry } from '../src/studio/library.ts';
import { countStudioLoraBindings, normalizeStudioLoraBindings } from '../src/studio/types.ts';

const EMPTY_PRESETS: StudioPresets = {
  situations: [],
  expressions: [],
  poses: [],
  shots: [],
  lights: [],
};

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2m0AAAAASUVORK5CYII=',
  'base64',
);

const KREA_PROFILE: StudioProfile = {
  id: 'local-krea2',
  name: '本地 Krea2',
  backend: 'comfyui',
  apiKeyEnv: '',
  baseUrl: 'http://127.0.0.1:8188',
  model: '',
  protocol: 'openai',
  size: '1024x1024',
  maxRefs: 4,
  comfyArch: 'krea2',
  comfySteps: 20,
  comfyCfg: 3.5,
  comfySampler: 'euler',
  comfyScheduler: 'simple',
  comfyDefaultLoras: [],
};

const QWEN_PROFILE: StudioProfile = {
  ...KREA_PROFILE,
  id: 'local-qwen',
  name: '本地 Qwen',
  comfyArch: 'qwen',
  comfyUseRefs: true,
};

test('同架构多条 LoRA 串读写兼容、去重及单条格式保持向后兼容', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cw-multi-lora-'));
  try {
    const single = upsertStudioEntry(dir, {
      category: 'characters',
      name: '猫猫',
      desc: '蓝紫色长发猫耳少女',
      loras: {
        krea2: { file: 'cat_krea2_v1.safetensors', strength: 0.9, trigger: 'cat_girl, star_clip' },
      },
    });
    assert.equal(Array.isArray(single.loras.krea2), false);
    assert.equal(countStudioLoraBindings(single.loras), 1);

    const duo = upsertStudioEntry(dir, {
      category: 'characters',
      name: '猫猫与小鲸鱼',
      memberCharacters: ['猫猫', '小鲸鱼', '猫猫与小鲸鱼'],
      loras: {
        krea2: [
          { file: 'cat_krea2_v1.safetensors', strength: 0.72, trigger: 'cat_girl' },
          { file: 'whale_krea2_v4.safetensors', strength: 0.76, trigger: 'whale_girl' },
          { file: 'cat_krea2_v1.safetensors', strength: 0.7, trigger: 'cat_girl, updated' },
        ],
      },
    });
    assert.deepEqual(duo.memberCharacters, ['猫猫', '小鲸鱼']);
    assert.equal(Array.isArray(duo.loras.krea2), true);
    const list = normalizeStudioLoraBindings(duo.loras.krea2);
    assert.equal(list.length, 2);
    assert.equal(list[0].file, 'cat_krea2_v1.safetensors');
    assert.equal(list[0].strength, 0.7);
    assert.equal(list[1].file, 'whale_krea2_v4.safetensors');
    assert.equal(countStudioLoraBindings(duo.loras), 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('多人人物卡同时支持自定义多 LoRA 串覆盖与留空自动串联成员 LoRA 及参考图兜底', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cw-multi-compose-'));
  try {
    const imgA = join(dir, 'cat.png');
    const imgB = join(dir, 'whale.png');
    writeFileSync(imgA, TINY_PNG);
    writeFileSync(imgB, TINY_PNG);

    const cat = upsertStudioEntry(dir, {
      category: 'characters',
      name: '猫猫',
      desc: '蓝紫色长发异色瞳猫娘',
      expressions: '狡黠俏皮地眨眼',
      loras: {
        krea2: { file: 'cat_krea2.safetensors', strength: 0.9, trigger: 'cat_trig' },
        qwen: { file: 'cat_qwen.safetensors', strength: 0.85, trigger: 'cat_qwen_trig' },
      },
    });
    addStudioEntryImage(dir, 'characters', cat.id, { filePath: imgA, setAsCover: true });

    const whale = upsertStudioEntry(dir, {
      category: 'characters',
      name: '小鲸鱼',
      desc: '深蓝星空卷发与鲸尾少女',
      expressions: '温柔浅笑',
      loras: {
        krea2: { file: 'whale_krea2.safetensors', strength: 0.88, trigger: 'whale_trig' },
        qwen: { file: 'whale_qwen.safetensors', strength: 0.82, trigger: 'whale_qwen_trig' },
      },
    });
    addStudioEntryImage(dir, 'characters', whale.id, { filePath: imgB, setAsCover: true });

    // krea2 单独配置双人微调权重；qwen 留空，测试自动串接成员 qwen LoRA 与参考图兜底
    upsertStudioEntry(dir, {
      category: 'characters',
      name: '双宠合影组',
      memberCharacters: [cat.id, whale.id],
      loras: {
        krea2: [
          { file: 'cat_krea2.safetensors', strength: 0.72, trigger: 'cat_duo' },
          { file: 'whale_krea2.safetensors', strength: 0.74, trigger: 'whale_duo' },
        ],
      },
    });

    const library = scanStudioLibrary(dir);

    const kreaComposed = composeLocalDrawPrompt({
      dataDir: dir,
      library,
      presets: EMPTY_PRESETS,
      profile: KREA_PROFILE,
      prompt: '两人在客厅沙发上一起喝热可可',
      characters: ['双宠合影组'],
      maxRefs: 4,
    });
    assert.deepEqual(
      kreaComposed.loras.map((l) => [l.file, l.strength]),
      [
        ['cat_krea2.safetensors', 0.72],
        ['whale_krea2.safetensors', 0.74],
      ],
    );
    assert.match(kreaComposed.prompt, /cat_duo/);
    assert.match(kreaComposed.prompt, /whale_duo/);

    const qwenComposed = composeLocalDrawPrompt({
      dataDir: dir,
      library,
      presets: EMPTY_PRESETS,
      profile: QWEN_PROFILE,
      prompt: '两人在窗边看夕阳',
      characters: ['双宠合影组'],
      maxRefs: 4,
    });
    assert.deepEqual(
      qwenComposed.loras.map((l) => l.file),
      ['cat_qwen.safetensors', 'whale_qwen.safetensors'],
    );
    assert.equal(qwenComposed.refs.length, 2);
    assert.ok(qwenComposed.loraNotes.some((n) => n.includes('自动串接成员')));

    const cloudComposed = composeCloudDrawPrompt({
      dataDir: dir,
      library,
      presets: EMPTY_PRESETS,
      prompt: '两人一起做蛋糕',
      characters: ['双宠合影组'],
      maxRefs: 4,
    });
    assert.equal(cloudComposed.refs.length, 2);
    assert.match(cloudComposed.prompt, /蓝紫色长发异色瞳猫娘/);
    assert.match(cloudComposed.prompt, /深蓝星空卷发与鲸尾少女/);
    assert.equal(cloudComposed.noImage.length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
