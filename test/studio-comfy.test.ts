import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  buildBuiltinComfyGraph,
  detectArchFromApiGraph,
  mergeComfyLoras,
  parseComfySize,
  parseImportedComfyWorkflow,
  renderCustomComfyWorkflow,
  summarizeApiGraph,
  type ComfyApiGraph,
} from '../src/studio/comfy-workflow.ts';
import { writeLoraCatalog, resolveLocalLoraMetadata } from '../src/studio/comfy-lora-meta.ts';
import { probeComfyServer } from '../src/studio/comfy-provider.ts';
import { StudioComfyQueue } from '../src/studio/comfy-queue.ts';
import { composeLocalDrawPrompt } from '../src/studio/compose.ts';
import {
  defaultStudioImggenSettings,
  deleteSavedComfyWorkflow,
  listSavedComfyWorkflows,
  readGalleryRecords,
  readSavedComfyWorkflow,
  saveComfyWorkflow,
  writeImggenSettings,
} from '../src/studio/imggen-store.ts';
import {
  buildImggenEnvLine,
  executeStudioDraw,
  handleImggenTool,
  parseExtraLoras,
  previewStudioDrawPrompt,
} from '../src/studio/imggen-service.ts';
import type { StudioProfile } from '../src/studio/imggen-types.ts';
import { addStudioEntryImage, scanStudioLibrary, upsertStudioEntry } from '../src/studio/library.ts';
import { readStudioPresets } from '../src/studio/presets.ts';
import { TOOL_SPECS } from '../src/tools.ts';

/** 1x1 合法最小 PNG（用于测试上传与取图）。 */
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function makeComfyProfile(overrides: Partial<StudioProfile>): StudioProfile {
  return {
    id: 'local-test',
    name: '本地测试档案',
    backend: 'comfyui',
    endpoint: '',
    model: '',
    requestStyle: 'auto',
    refMode: 'none',
    size: '1024x1024',
    maxRefs: 4,
    timeoutSec: 120,
    extraBody: '',
    extraHeaders: '',
    watermark: false,
    comfyUrl: 'http://127.0.0.1:8188',
    comfyArch: 'qwen',
    comfyDefaultModel: 'qwen_image_2.1_turbo_int8_convrot.safetensors',
    comfyClip: 'qwen3vl_8b_int8_convrot.safetensors',
    comfyVae: 'qwen_image_2.1_vae_bf16.safetensors',
    comfySteps: 8,
    comfyCfg: 1,
    comfySampler: 'euler',
    comfyScheduler: 'simple',
    ...overrides,
  };
}

test('五大主力架构内置工作流构造与尺寸对齐', () => {
  // 1. wai_Illustrious (SDXL)
  const ilGraph = buildBuiltinComfyGraph({
    profile: makeComfyProfile({
      comfyArch: 'illustrious',
      comfyDefaultModel: 'waiIllustriousSDXL_v170.safetensors',
      comfyVae: 'sdxl_vae.safetensors',
      comfySteps: 28,
      comfyCfg: 5.5,
    }),
    prompt: '1girl, cat ears',
    negative: 'low quality',
    size: '1024x1024',
    count: 1,
    seed: 12345,
    loras: [{ file: 'catgirl_il.safetensors', strength: 0.85 }],
  });
  assert.equal(ilGraph['1'].class_type, 'CheckpointLoaderSimple');
  assert.equal(ilGraph['3'].class_type, 'CLIPSetLastLayer');
  assert.equal(ilGraph['40'].class_type, 'LoraLoader');
  assert.equal(ilGraph['8'].class_type, 'KSampler');
  assert.equal(detectArchFromApiGraph(ilGraph), 'illustrious');

  // 2. Anima
  const animaGraph = buildBuiltinComfyGraph({
    profile: makeComfyProfile({
      comfyArch: 'anima',
      comfyDefaultModel: 'anima-base-v1.0.safetensors',
      comfyClip: 'qwen_3_06b_base.safetensors',
      comfyVae: 'qwen_image_vae.safetensors',
      comfySteps: 24,
      comfyCfg: 4,
    }),
    prompt: 'anime catgirl',
    negative: 'blurry',
    size: '1024x1024',
    count: 1,
    seed: 7,
    loras: [{ file: 'anima_lora_gemini_catgirl_1024_v1.safetensors', strength: 0.9 }],
  });
  assert.equal(animaGraph['2'].inputs.type, 'cosmos');
  assert.equal(animaGraph['40'].class_type, 'LoraLoaderModelOnly');
  assert.equal(detectArchFromApiGraph(animaGraph), 'anima');

  // 3. Krea2 Turbo + GGUF 自动切节点 + ConditioningZeroOut
  const kreaGraph = buildBuiltinComfyGraph({
    profile: makeComfyProfile({
      comfyArch: 'krea2',
      comfyDefaultModel: 'krea2_turbo-Q4_K_M.gguf',
      comfyClip: 'qwen3vl_4b_fp8_scaled.safetensors',
      comfyVae: 'qwen_image_vae.safetensors',
      comfySteps: 8,
      comfyCfg: 1,
    }),
    prompt: 'sunny cafe',
    negative: '',
    size: '1024x1024',
    count: 1,
    seed: 9,
    loras: [],
  });
  assert.equal(kreaGraph['1'].class_type, 'UnetLoaderGGUF');
  assert.equal(kreaGraph['6'].class_type, 'ConditioningZeroOut');
  assert.equal(detectArchFromApiGraph(kreaGraph), 'krea2');

  // 4. MOSS-Image（EmptyFlux2LatentImage + 16 像素对齐）
  const mossGraph = buildBuiltinComfyGraph({
    profile: makeComfyProfile({
      comfyArch: 'moss',
      comfyDefaultModel: 'moss_image_base_int8_convrot.safetensors',
      comfyClip: 'qwen3.5_9b_w4a8_gptq.safetensors',
      comfyVae: 'flux2-vae_small.safetensors',
      comfySteps: 25,
      comfyCfg: 2.5,
      comfySampler: 'er_sde',
    }),
    prompt: 'starry poster',
    negative: 'watermark',
    size: '1000x1000',
    count: 1,
    seed: 11,
    loras: [],
  });
  assert.equal(mossGraph['7'].class_type, 'EmptyFlux2LatentImage');
  assert.equal(Number(mossGraph['7'].inputs.width) % 16, 0);
  assert.equal(detectArchFromApiGraph(mossGraph), 'moss');

  // 5. Qwen-Image 2.1 Turbo（ManualSigmas + 多图参考 TextEncodeQwenImage21）
  const qwenGraph = buildBuiltinComfyGraph({
    profile: makeComfyProfile({ comfyArch: 'qwen', comfyUseRefs: true }),
    prompt: 'catgirl in yukata <image1> <image2>',
    negative: '',
    size: '1024x1024',
    count: 1,
    seed: 99,
    loras: [],
    uploadedRefNames: ['ref_1_char.png', 'ref_2_outfit.png'],
  });
  assert.equal(qwenGraph['5'].class_type, 'TextEncodeQwenImage21');
  assert.deepEqual(qwenGraph['5'].inputs['images.image_1'], ['60', 0]);
  assert.deepEqual(qwenGraph['5'].inputs['images.image_2'], ['61', 0]);
  assert.equal(qwenGraph['11'].class_type, 'ManualSigmas');
  assert.equal(qwenGraph['15'].class_type, 'SamplerCustomAdvanced');
  assert.equal(detectArchFromApiGraph(qwenGraph), 'qwen');

  // 6. 图生图重绘分支
  const redrawGraph = buildBuiltinComfyGraph({
    profile: makeComfyProfile({
      comfyArch: 'anima',
      comfyDefaultModel: 'anima-base-v1.0.safetensors',
      comfyClip: 'qwen_3_06b_base.safetensors',
      comfyVae: 'qwen_image_vae.safetensors',
    }),
    prompt: 'change lighting to sunset',
    negative: 'blurry',
    size: '1024x1024',
    count: 1,
    seed: 12,
    loras: [],
    uploadedInitName: 'init.png',
    denoise: 0.45,
  });
  assert.equal(redrawGraph['20'].class_type, 'LoadImage');
  assert.equal(redrawGraph['21'].class_type, 'VAEEncode');
  assert.equal(redrawGraph['8'].inputs.denoise, 0.45);
});

test('自定义工作流 JSON 解析（UI 转 API / Subgraph 提示 / 无占位符智能注入与 LoRA 串联）', () => {
  // 1. Subgraph 检测给出明确指引
  assert.throws(
    () =>
      parseImportedComfyWorkflow({
        nodes: [],
        links: [],
        definitions: { subgraphs: [{ id: 'sg-1', nodes: [] }] },
      }),
    /导出 \(API\)/,
  );

  // 2. 普通 UI 工作流自动转 API（跳过 bypassed 节点并剥离 randomize）
  const uiWf = {
    nodes: [
      { id: 1, type: 'CheckpointLoaderSimple', mode: 0, outputs: [{ name: 'MODEL', type: 'MODEL', links: [1] }, { name: 'CLIP', type: 'CLIP', links: [2, 3] }, { name: 'VAE', type: 'VAE', links: [8] }], widgets_values: ['waiIllustriousSDXL_v170.safetensors'] },
      { id: 2, type: 'LoraLoaderModelOnly', mode: 4, inputs: [{ name: 'model', type: 'MODEL', link: 1 }], outputs: [{ name: 'MODEL', type: 'MODEL', links: [4] }], widgets_values: ['bypassed.safetensors', 1] },
      { id: 3, type: 'CLIPTextEncode', mode: 0, inputs: [{ name: 'clip', type: 'CLIP', link: 2 }], outputs: [{ name: 'CONDITIONING', type: 'CONDITIONING', links: [5] }], widgets_values: ['old pos'] },
      { id: 4, type: 'CLIPTextEncode', mode: 0, inputs: [{ name: 'clip', type: 'CLIP', link: 3 }], outputs: [{ name: 'CONDITIONING', type: 'CONDITIONING', links: [6] }], widgets_values: ['old neg'] },
      { id: 5, type: 'EmptyLatentImage', mode: 0, outputs: [{ name: 'LATENT', type: 'LATENT', links: [7] }], widgets_values: [1024, 1024, 1] },
      { id: 6, type: 'KSampler', mode: 0, inputs: [{ name: 'model', type: 'MODEL', link: 4 }, { name: 'positive', type: 'CONDITIONING', link: 5 }, { name: 'negative', type: 'CONDITIONING', link: 6 }, { name: 'latent_image', type: 'LATENT', link: 7 }], outputs: [{ name: 'LATENT', type: 'LATENT', links: [9] }], widgets_values: [42, 'randomize', 28, 5.5, 'euler_ancestral', 'normal', 1] },
      { id: 7, type: 'VAEDecode', mode: 0, inputs: [{ name: 'samples', type: 'LATENT', link: 9 }, { name: 'vae', type: 'VAE', link: 8 }], outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [10] }], widgets_values: [] },
      { id: 8, type: 'SaveImage', mode: 0, inputs: [{ name: 'images', type: 'IMAGE', link: 10 }], widgets_values: ['out'] },
    ],
    links: [
      [1, 1, 0, 2, 0, 'MODEL'],
      [2, 1, 1, 3, 0, 'CLIP'],
      [3, 1, 1, 4, 0, 'CLIP'],
      [4, 2, 0, 6, 0, 'MODEL'],
      [5, 3, 0, 6, 1, 'CONDITIONING'],
      [6, 4, 0, 6, 2, 'CONDITIONING'],
      [7, 5, 0, 6, 3, 'LATENT'],
      [8, 1, 2, 7, 1, 'VAE'],
      [9, 6, 0, 7, 0, 'LATENT'],
      [10, 7, 0, 8, 0, 'IMAGE'],
    ],
  };

  const parsed = parseImportedComfyWorkflow(uiWf, { templatize: false });
  assert.equal(parsed.convertedFromUi, true);
  assert.equal(parsed.arch, 'illustrious');
  // Bypass 节点已跳过，KSampler 的 model 直接连到 #1
  assert.deepEqual(parsed.graph['6'].inputs.model, ['1', 0]);
  assert.equal(parsed.graph['6'].inputs.steps, 28);

  // 3. 无占位符智能注入 + 动态串联 LoRA
  const rendered = renderCustomComfyWorkflow({
    template: parsed.graph,
    prompt: 'new happy prompt',
    negative: 'new bad neg',
    width: 896,
    height: 1152,
    count: 1,
    seed: 7777,
    steps: 28,
    cfg: 5.5,
    sampler: 'euler_ancestral',
    scheduler: 'normal',
    denoise: 1,
    loras: [{ file: 'my_style.safetensors', strength: 0.75 }],
    arch: 'illustrious',
  });
  assert.equal(rendered['3'].inputs.text, 'new happy prompt');
  assert.equal(rendered['4'].inputs.text, 'new bad neg');
  assert.equal(rendered['5'].inputs.width, 896);
  assert.equal(rendered['6'].inputs.seed, 7777);
  const loraNode = Object.values(rendered).find((n) => n.class_type === 'LoraLoaderModelOnly');
  assert.ok(loraNode);
  assert.equal(loraNode.inputs.lora_name, 'my_style.safetensors');
});

test('自定义工作流可混用八组参考图别名，清除缺图节点和下游连接并保留固定图', () => {
  const loader = (image: string) => ({ class_type: 'LoadImage', inputs: { image } });
  const template: ComfyApiGraph = {
    main: loader('{{image}}'), fixed: loader('fixed.png'),
    edit: { class_type: 'Edit', inputs: {
      base: ['main', 0], mask: [2, 1], ref: ['8', 0], other: ['copy2', 0], fixed: ['fixed', 0], strength: 0.7,
    } },
  };
  const images = Array.from({ length: 8 }, (_, i) => `ref-${i + 1}.png`);
  for (let i = 1; i <= 8; i++) {
    template[i] = loader(`{{ ref${i} }}`);
    template['copy' + i] = loader(`{{image_${i}}}`);
  }
  const render = (graph: ComfyApiGraph, uploadedImages: string[]) => renderCustomComfyWorkflow({
    template: graph, uploadedImages, prompt: '', negative: '', width: 768, height: 768, count: 1,
    seed: 1, steps: 10, cfg: 1, sampler: 'euler', scheduler: 'normal', denoise: 1, loras: [], arch: 'custom',
  });
  assert.equal(summarizeApiGraph(template).imageSlotCount, 8);
  const sparse = summarizeApiGraph({ a: { class_type: 'Edit', inputs: { photo: '{{ref8}}' } } });
  assert.equal(sparse.hasImageInput, true);
  assert.equal(sparse.imageSlotCount, 8);
  const all = render(template, images);
  assert.equal(all.main.inputs.image, images[0]);
  for (let i = 1; i <= 8; i++) {
    assert.equal(all[i].inputs.image, images[i - 1]);
    assert.equal(all['copy' + i].inputs.image, images[i - 1]);
  }
  const partial = render(template, ['one.png', ' ', 'three.png']);
  assert.deepEqual(Object.keys(partial).sort(), ['1', '3', 'copy1', 'copy3', 'edit', 'fixed', 'main']);
  assert.deepEqual(partial.edit.inputs, { base: ['main', 0], fixed: ['fixed', 0], strength: 0.7 });
  assert.equal(partial['3'].inputs.image, 'three.png');
  assert.equal(partial.fixed.inputs.image, 'fixed.png');
  assert.deepEqual(Object.keys(render(template, [])).sort(), ['edit', 'fixed']);
  assert.equal(template['8'].inputs.image, '{{ ref8 }}');
  const native = { a: loader('a.png'), b: loader('b.png'), c: loader('c.png') };
  assert.equal(summarizeApiGraph(native).imageSlotCount, 3);
  assert.deepEqual(Object.values(render(native, images.slice(0, 2))).map((n) => n.inputs.image), [...images.slice(0, 2), 'c.png']);
});

test('LoRA 查询先过滤架构，跨文件、激活词与备注匹配全部关键词，再限制条数', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-loras-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const profile = makeComfyProfile({});
  writeImggenSettings(dir, { activeProfileId: profile.id, profiles: [profile] });
  const files = Array.from({ length: 101 }, (_, i) => `Light_${i}.safetensors`);
  files.push('anima_light.safetensors');
  writeLoraCatalog(dir, {
    [files[99]]: { trigger: 'BlueSky', note: '雨后柔光' },
    [files[100]]: { trigger: 'BlueSky', note: '日光' },
    [files[101]]: { trigger: 'BlueSky', note: '雨后柔光' },
  });
  t.mock.method(globalThis, 'fetch', async (url) => Response.json(String(url).endsWith('/object_info')
    ? { LoraLoader: { input: { required: { lora_name: [files] } } } } : {}));
  const search = async (query?: string, limit?: number) => String(await handleImggenTool(dir, { action: 'loras', query, limit }));
  const result = await search();
  assert.match(result, /匹配架构：.*命中 101\/101 个（展示前 25 个）/);
  assert.equal(result.match(/^- /gm)?.length, 25);
  assert.match(result, /还有 76 个未展示.*query.*limit/);
  assert.equal((await search('', 300)).match(/^- /gm)?.length, 100);
  assert.equal((await search('bluesky', 0)).match(/^- /gm)?.length, 1);
  const hit = await search('LIGHT   blueSky 雨后', 1);
  assert.match(hit, /命中 1\/101 个/);
  assert.match(hit, /Light_99.*BlueSky.*雨后柔光/);
  assert.doesNotMatch(hit, /anima_light|未展示/);
  assert.match(await search('不存在'), /未匹配.*换个关键词/);
  files.splice(0, 101);
  assert.match(await search(), /暂无兼容/);
  const schema = TOOL_SPECS.find((s) => s.name === 'companion_draw')!.parameters as {
    properties: { limit: { maximum: number }; query: { type: string } };
  };
  assert.equal(schema.properties.limit.maximum, 100);
  assert.equal(schema.properties.query.type, 'string');
});

test('三层 LoRA 合并过滤与素材库自动联动拼词', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-comfy-compose-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const charEntry = upsertStudioEntry(dir, {
    category: 'characters',
    name: 'gemini猫猫',
    desc: '蓝紫长发异色瞳猫娘',
    loras: {
      anima: { file: 'anima_lora_gemini_catgirl_1024_v1.safetensors', strength: 0.9, trigger: 'gemini_catgirl' },
      krea2: { file: 'krea2_lora_gemini_catgirl_1024_v1.safetensors', strength: 0.85, trigger: 'gemini_catgirl' },
    },
  });
  addStudioEntryImage(dir, 'characters', charEntry.id, {
    dataUrl: `data:image/png;base64,${TINY_PNG.toString('base64')}`,
    filename: 'ref.png',
    setAsCover: true,
  });

  const lib = scanStudioLibrary(dir);
  const presets = readStudioPresets(dir);

  const localRes = composeLocalDrawPrompt({
    dataDir: dir,
    library: lib,
    presets,
    profile: makeComfyProfile({
      comfyArch: 'anima',
      comfyDefaultLoras: [{ file: 'anima_style_airy_pearl_1024_v1.safetensors', strength: 0.6, trigger: 'airy pearl' }],
      comfyPositivePrefix: 'masterpiece',
      comfyNegative: 'worst quality',
    }),
    prompt: '喝奶茶看星星',
    characters: ['gemini猫猫'],
    maxRefs: 4,
    extraLoras: parseExtraLoras(['krea2_wrong_arch.safetensors:0.8', 'anima_style_watercolor_pencil_1024_v1.safetensors:0.5']),
  });

  assert.equal(localRes.arch, 'anima');
  assert.equal(localRes.loras.length, 3);
  assert.ok(localRes.loraNotes.some((n) => n.includes('krea2_wrong_arch')));
  assert.match(localRes.prompt, /gemini_catgirl/);
  assert.match(localRes.prompt, /airy pearl/);
  assert.equal(localRes.refs.length, 0);

  // 同一个人物切到 Qwen-Image 2.1（开启参考图）自动带参考图与 <image1>
  const qwenRes = composeLocalDrawPrompt({
    dataDir: dir,
    library: lib,
    presets,
    profile: makeComfyProfile({ comfyArch: 'qwen', comfyUseRefs: true }),
    prompt: '窗边喝奶茶',
    characters: ['gemini猫猫'],
    maxRefs: 4,
  });
  assert.equal(qwenRes.refs.length, 1);
  assert.match(qwenRes.prompt, /<image1>/);

  // mergeComfyLoras 同名去重覆盖权重，触发词则自动去重拼接（不再覆盖丢失）
  const merged = mergeComfyLoras(
    [
      [{ file: 'anima_a.safetensors', strength: 0.8, trigger: 'gemini_catgirl' }],
      [{ file: 'anima_a.safetensors', strength: 0.5, trigger: 'gemini_star_outfit, gemini_catgirl' }],
    ],
    'anima',
  );
  assert.equal(merged.length, 1);
  assert.equal(merged[0].strength, 0.5);
  assert.equal(merged[0].trigger, 'gemini_catgirl, gemini_star_outfit');

  // 服饰卡纯激活词（all + file 留空）+ direct 自由直写模式不塞人物/服饰长段 desc
  upsertStudioEntry(dir, {
    category: 'outfits',
    name: 'Gemini星蓝舞台服',
    desc: 'SHOULD_NOT_APPEAR_IN_DIRECT_MODE',
    loras: {
      all: { file: '', trigger: 'gemini_star_outfit' },
    },
  });
  upsertStudioEntry(dir, {
    category: 'outfits',
    name: '星夜蕾丝吊带睡裙',
    desc: 'lace sleepwear',
  });
  const lib2 = scanStudioLibrary(dir);

  const directOriginal = composeLocalDrawPrompt({
    dataDir: dir,
    library: lib2,
    presets,
    profile: makeComfyProfile({ comfyArch: 'krea2', comfyPromptMode: 'direct', comfyPositivePrefix: '' }),
    prompt: 'smiling by a sunny cafe window',
    characters: ['gemini猫猫'],
    outfits: ['Gemini星蓝舞台服'],
    maxRefs: 0,
  });
  assert.equal(directOriginal.loras.length, 1);
  assert.deepEqual(directOriginal.triggers, ['gemini_catgirl', 'gemini_star_outfit']);
  assert.match(directOriginal.prompt, /^gemini_catgirl, gemini_star_outfit, smiling by a sunny cafe window/);
  assert.doesNotMatch(directOriginal.prompt, /SHOULD_NOT_APPEAR_IN_DIRECT_MODE/);
  assert.doesNotMatch(directOriginal.prompt, /蓝紫长发异色瞳猫娘/);

  // 换穿睡裙时只带人物触发词，绝不带原装触发词
  const directSleepwear = composeLocalDrawPrompt({
    dataDir: dir,
    library: lib2,
    presets,
    profile: makeComfyProfile({ comfyArch: 'krea2', comfyPromptMode: 'direct', comfyPositivePrefix: '' }),
    prompt: 'wearing a starry lace nightgown on bed',
    characters: ['gemini猫猫'],
    outfits: ['星夜蕾丝吊带睡裙'],
    maxRefs: 0,
  });
  assert.deepEqual(directSleepwear.triggers, ['gemini_catgirl']);
  assert.doesNotMatch(directSleepwear.prompt, /gemini_star_outfit/);

  // append_desc 模式自动附带外观描述
  const appendRes = composeLocalDrawPrompt({
    dataDir: dir,
    library: lib2,
    presets,
    profile: makeComfyProfile({ comfyArch: 'krea2', comfyPromptMode: 'append_desc', comfyPositivePrefix: '' }),
    prompt: 'smiling',
    characters: ['gemini猫猫'],
    outfits: ['Gemini星蓝舞台服'],
    maxRefs: 0,
  });
  assert.match(appendRes.prompt, /SHOULD_NOT_APPEAR_IN_DIRECT_MODE/);

  // 环境背景状态行自动附带当前本地架构的写词指引；直写模式额外提示衣柜服装按需查 get、非衣柜自由描写
  writeImggenSettings(dir, {
    activeProfileId: 'local-il',
    profiles: [
      makeComfyProfile({ id: 'local-il', name: '本地 IL', comfyArch: 'illustrious' }),
      makeComfyProfile({ id: 'local-qwen', name: '本地 Qwen', comfyArch: 'qwen' }),
    ],
  });
  const envLine = buildImggenEnvLine(dir);
  assert.match(envLine, /Danbooru/);
  assert.match(envLine, /激活词由系统按衣柜自动拼接/);
  assert.match(envLine, /companion_wardrobe\(action="get"/);
  assert.match(envLine, /非衣柜服装直接自由描写/);

  writeImggenSettings(dir, {
    activeProfileId: 'local-qwen',
    profiles: [
      makeComfyProfile({ id: 'local-il', name: '本地 IL', comfyArch: 'illustrious' }),
      makeComfyProfile({ id: 'local-qwen', name: '本地 Qwen', comfyArch: 'qwen' }),
    ],
  });
  const qwenDirectEnvLine = buildImggenEnvLine(dir);
  assert.match(qwenDirectEnvLine, /非衣柜服装直接自由描写/);

  writeImggenSettings(dir, {
    activeProfileId: 'local-qwen-append',
    profiles: [
      makeComfyProfile({
        id: 'local-qwen-append',
        name: '本地 Qwen 自动补述',
        comfyArch: 'qwen',
        comfyPromptMode: 'append_desc',
      }),
    ],
  });
  const qwenAppendEnvLine = buildImggenEnvLine(dir);
  assert.doesNotMatch(qwenAppendEnvLine, /非衣柜服装直接自由描写/);
});

test('单卡 FIFO 异步队列顺序执行与取消', async () => {
  const queue = new StudioComfyQueue();
  const order: string[] = [];

  const first = queue.enqueue(
    { profileId: 'p1', profileName: 'A', arch: 'qwen', prompt: 'first', source: 'tool' },
    async ({ setProgress }) => {
      order.push('start-1');
      setProgress('running-1');
      await new Promise((r) => setTimeout(r, 40));
      order.push('end-1');
      return { recordIds: ['r1'], filenames: ['f1.png'] };
    },
  );
  const second = queue.enqueue(
    { profileId: 'p1', profileName: 'A', arch: 'qwen', prompt: 'second', source: 'tool' },
    async () => {
      order.push('start-2');
      return { recordIds: ['r2'], filenames: ['f2.png'] };
    },
  );
  const third = queue.enqueue(
    { profileId: 'p1', profileName: 'A', arch: 'qwen', prompt: 'third', source: 'tool' },
    async () => {
      order.push('start-3');
      return { recordIds: ['r3'], filenames: ['f3.png'] };
    },
  );

  // 取消排队中的第 2 个任务
  const cancelled = queue.cancel(second.job.id);
  assert.equal(cancelled.ok, true);

  const [r1, r2, r3] = await Promise.all([first.wait, second.wait, third.wait]);
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, false);
  assert.equal(r3.ok, true);
  assert.deepEqual(order, ['start-1', 'end-1', 'start-3']);
});

test('Mock ComfyUI 服务端到端：探测、自定义工作流 CRUD、后台异步画图通知与重绘闭环', async (t) => {
  let uploadedCount = 0;
  let promptCalls = 0;
  const server = createServer((req, res) => {
    const url = req.url || '/';
    if (url === '/system_stats') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        system: { comfyui_version: '0.45.3-mock' },
        devices: [{ name: 'Mock GPU 16GB', vram_total: 16 * 1024 ** 3, vram_free: 12 * 1024 ** 3 }],
      }));
      return;
    }
    if (url === '/queue') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ queue_running: [], queue_pending: [] }));
      return;
    }
    if (url === '/object_info') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        CheckpointLoaderSimple: { input: { required: { ckpt_name: [['waiIllustriousSDXL_v170.safetensors']] } } },
        UNETLoader: { input: { required: { unet_name: [['qwen_image_2.1_turbo_int8_convrot.safetensors']] } } },
        CLIPLoader: { input: { required: { clip_name: [['qwen3vl_8b_int8_convrot.safetensors']], type: [['qwen_image', 'krea2']] } } },
        VAELoader: { input: { required: { vae_name: [['qwen_image_2.1_vae_bf16.safetensors']] } } },
        LoraLoader: { input: { required: { lora_name: [['anima_lora_gemini_catgirl_1024_v1.safetensors', 'qwen_image_light.safetensors']] } } },
        KSampler: { input: { required: { sampler_name: [['euler', 'er_sde']], scheduler: [['simple', 'normal']] } } },
        TextEncodeQwenImage21: { input: { required: {} } },
      }));
      return;
    }
    if (url === '/upload/image' && req.method === 'POST') {
      uploadedCount += 1;
      req.resume();
      req.on('end', () => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ name: `uploaded_${uploadedCount}.png`, subfolder: '' }));
      });
      return;
    }
    if (url === '/prompt' && req.method === 'POST') {
      promptCalls += 1;
      req.resume();
      req.on('end', () => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ prompt_id: `mock-pid-${promptCalls}` }));
      });
      return;
    }
    if (url.startsWith('/history/')) {
      const pid = decodeURIComponent(url.slice('/history/'.length));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        [pid]: {
          status: { status_str: 'success' },
          outputs: { '10': { images: [{ filename: `${pid}.png`, subfolder: '', type: 'output' }] } },
        },
      }));
      return;
    }
    if (url.startsWith('/view?')) {
      res.writeHead(200, { 'content-type': 'image/png' });
      res.end(TINY_PNG);
      return;
    }
    if (url === '/free' || url === '/interrupt') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const comfyUrl = `http://127.0.0.1:${addr.port}`;

  const dir = mkdtempSync(join(tmpdir(), 'studio-comfy-e2e-'));
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  });

  // 1. 探测服务
  const probe = await probeComfyServer(comfyUrl);
  assert.equal(probe.online, true);
  assert.equal(probe.hasQwenImage21, true);
  assert.ok(probe.loras.includes('anima_lora_gemini_catgirl_1024_v1.safetensors'));

  // 2. 自定义工作流存储 CRUD
  const savedWf = saveComfyWorkflow(dir, {
    name: '测试工作流',
    arch: 'qwen',
    summary: { nodeCount: 1, loras: [], hasPositive: true, hasNegative: false, hasImageInput: false, imageSlotCount: 0, placeholders: ['prompt'] },
    graph: { '1': { class_type: 'SaveImage', inputs: { filename_prefix: '{{prompt}}' } } },
  });
  assert.equal(listSavedComfyWorkflows(dir).length, 1);
  assert.ok(readSavedComfyWorkflow(dir, savedWf.id));
  assert.equal(deleteSavedComfyWorkflow(dir, savedWf.id), true);
  assert.equal(listSavedComfyWorkflows(dir).length, 0);

  // 3. 写入本地档案并测试工具后台异步入队 + 完成事件回推
  const localProfile = makeComfyProfile({ id: 'local-qwen', name: '本地 Qwen 2.1', comfyUrl, comfyArch: 'qwen' });
  writeImggenSettings(dir, {
    activeProfileId: localProfile.id,
    profiles: [localProfile],
    returnBlobToSession: true,
    comfyAsyncTool: true,
  });

  const queue = new StudioComfyQueue();
  let asyncEventPayload: { ok: boolean; text: string; blobs?: unknown[] } | null = null;
  let resolveAsyncDone!: () => void;
  const asyncDonePromise = new Promise<void>((r) => { resolveAsyncDone = r; });

  const toolRes = await handleImggenTool(
    dir,
    { action: 'draw', prompt: '在窗边晒太阳的蓝紫猫猫' },
    {
      queue,
      onAsyncDone: (p) => {
        asyncEventPayload = p;
        resolveAsyncDone();
      },
    },
  );
  assert.equal(typeof toolRes, 'string');
  assert.match(String(toolRes), /已加入本地 ComfyUI 生图队列/);

  await asyncDonePromise;
  assert.ok(asyncEventPayload);
  assert.equal((asyncEventPayload as { ok: boolean }).ok, true);
  assert.match((asyncEventPayload as { text: string }).text, /本地生图工坊 · 出图完成/);
  assert.equal((asyncEventPayload as { blobs?: unknown[] }).blobs?.length, 1);

  const records = readGalleryRecords(dir);
  assert.equal(records.length, 1);
  assert.equal(records[0].backend, 'comfyui');

  // 4. 同步重绘相册里刚生成的那张图（验证 /upload/image 被调用）
  const redrawRes = await executeStudioDraw(
    dir,
    {
      prompt: '改成黄昏晚霞光影',
      sourceFile: records[0].filename,
      denoise: 0.5,
      asyncMode: false,
      source: 'panel',
    },
    { queue },
  );
  assert.equal(redrawRes.ok, true);
  assert.equal(redrawRes.records.length, 1);
  assert.equal(uploadedCount, 1);
  assert.equal(readGalleryRecords(dir).length, 2);

  // 5. 工具查询本机 LoRA 清单
  const lorasOut = await handleImggenTool(dir, { action: 'loras' }, { queue });
  assert.match(String(lorasOut), /qwen_image_light\.safetensors/);
  assert.doesNotMatch(String(lorasOut), /anima_lora_gemini_catgirl_1024_v1\.safetensors/);
  const gallery = String(await handleImggenTool(dir, { action: 'list', query: '窗边 猫猫' }));
  assert.ok(gallery.includes(records[0].filename));
  assert.ok(!gallery.includes(redrawRes.records[0].filename));
});

test('比例尺寸解析与架构步长对齐：3:4 / 9:16 / 16:9 产出正确方向像素尺寸', () => {
  const s34 = parseComfySize('3:4', 8);
  assert.ok(s34.height > s34.width);
  assert.equal(s34.width % 8, 0);
  assert.equal(s34.height % 8, 0);
  assert.ok(Math.abs(s34.width / s34.height - 0.75) < 0.03);

  const s916 = parseComfySize('9:16', 16);
  assert.ok(s916.height > s916.width);
  assert.equal(s916.width % 16, 0);
  assert.equal(s916.height % 16, 0);
  assert.ok(Math.abs(s916.width / s916.height - 9 / 16) < 0.03);

  const s169 = parseComfySize('16:9', 32);
  assert.ok(s169.width > s169.height);
  assert.equal(s169.width % 32, 0);
  assert.equal(s169.height % 32, 0);

  const zhColon = parseComfySize('2：3', 16);
  assert.ok(zhColon.height > zhColon.width);
  assert.equal(zhColon.width % 16, 0);
});

test('画风 LoRA 激活词词典与三段式写法：预览拼词自动带入激活词，自由直写纯英文不混中文词表', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-comfy-lora-meta-'));
  try {
    const profile = makeComfyProfile({
      id: 'local-krea',
      name: '本地 Krea2',
      comfyArch: 'krea2',
      comfyPromptMode: 'direct',
    });
    writeImggenSettings(dir, {
      activeProfileId: 'local-krea',
      profiles: [profile],
    });

    writeLoraCatalog(dir, {
      'NijiSemiReal-v1.safetensors': {
        trigger: 'niji_semireal_style',
        strength: 0.8,
        note: '半厚涂日系质感',
      },
    });
    const resolved = resolveLocalLoraMetadata(dir, 'NijiSemiReal-v1.safetensors');
    assert.equal(resolved.trigger, 'niji_semireal_style');
    assert.equal(resolved.strength, 0.8);
    assert.equal(resolved.source, 'catalog');

    const extra = parseExtraLoras('NijiSemiReal-v1.safetensors:0.75, custom_style.safetensors:0.6:neon_brush');
    assert.equal(extra.length, 2);
    assert.equal(extra[1].trigger, 'neon_brush');

    const preview = previewStudioDrawPrompt(dir, {
      profileId: 'local-krea',
      prompt: 'A cozy portrait of a catgirl smiling gently by a sunlit window, warm afternoon light.',
      expression: '温柔微笑',
      light: '午后暖阳',
      extraLoras: extra,
    });

    assert.match(preview.prompt, /niji_semireal_style/);
    assert.match(preview.prompt, /neon_brush/);
    assert.doesNotMatch(preview.prompt, /[\u4e00-\u9fa5]/);
    assert.ok(preview.triggers?.includes('niji_semireal_style'));
    assert.ok(preview.triggers?.includes('neon_brush'));

    const directComposed = composeLocalDrawPrompt({
      dataDir: dir,
      library: scanStudioLibrary(dir),
      presets: readStudioPresets(dir),
      profile,
      prompt: 'A cozy portrait of a catgirl smiling gently by a sunlit window, warm afternoon light.',
      expression: '温柔微笑',
      light: '午后暖阳',
      extraLoras: [
        { file: 'NijiSemiReal-v1.safetensors', strength: 0.75, trigger: 'niji_semireal_style' },
      ],
    });
    assert.doesNotMatch(directComposed.prompt, /[\u4e00-\u9fa5]/);
    assert.equal(directComposed.keywords.expression, '温柔微笑');
    assert.equal(directComposed.keywords.light, '午后暖阳');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('重绘工作流防爆显存：Qwen 2.1 多图封顶 768 + Turbo 走 SplitSigmasDenoise，五大架构均带 ImageScale 缩放', () => {
  const qwenProfile = makeComfyProfile({
    id: 'local-qwen',
    comfyArch: 'qwen',
    comfyDefaultModel: 'qwen_image_2.1_turbo_int8_convrot.safetensors',
    comfyClip: 'qwen3vl_8b_int8_convrot.safetensors',
    comfyClipType: 'qwen_image',
    comfyVae: 'qwen_image_2.1_vae_bf16.safetensors',
    comfySteps: 8,
    comfyCfg: 1,
    comfyUseRefs: true,
  });
  const qwenGraph = buildBuiltinComfyGraph({
    profile: qwenProfile,
    prompt: 'adjust lighting to warm sunset',
    negative: '',
    size: '1088x1920',
    count: 1,
    seed: 12345,
    loras: [],
    uploadedInitName: 'init.png',
    uploadedRefNames: ['ref1.png', 'ref2.png'],
    denoise: 0.7,
  });
  assert.equal(qwenGraph['5'].class_type, 'TextEncodeQwenImage21');
  assert.equal(qwenGraph['5'].inputs.resolution, 768);
  assert.equal(qwenGraph['22'].class_type, 'ImageScale');
  assert.equal(qwenGraph['22'].inputs.crop, 'center');
  assert.equal(qwenGraph['22'].inputs.width, 1088);
  assert.equal(qwenGraph['22'].inputs.height, 1920);
  assert.equal(qwenGraph['11'].class_type, 'ManualSigmas');
  assert.equal(qwenGraph['16'].class_type, 'SplitSigmasDenoise');
  assert.equal(qwenGraph['16'].inputs.denoise, 0.7);
  assert.deepEqual(qwenGraph['15'].inputs.sigmas, ['16', 1]);

  // 单图参考（仅底图）且 768x1344 时，resolution 应被限制在 1024 以内
  const qwenSingle = buildBuiltinComfyGraph({
    profile: qwenProfile,
    prompt: 'warm light',
    negative: '',
    size: '768x1344',
    count: 1,
    seed: 12345,
    loras: [],
    uploadedInitName: 'init.png',
    denoise: 0.6,
  });
  assert.ok(Number(qwenSingle['5'].inputs.resolution) <= 1024);

  // Krea2 与 Illustrious 重绘同样经过 ImageScale 缩放到目标宽高
  const kreaRedraw = buildBuiltinComfyGraph({
    profile: makeComfyProfile({
      comfyArch: 'krea2',
      comfyDefaultModel: 'krea2_turbo.safetensors',
      comfyClip: 'qwen3vl.safetensors',
      comfyVae: 'vae.safetensors',
    }),
    prompt: 'soft sunlight',
    negative: '',
    size: '768x1024',
    count: 1,
    seed: 99,
    loras: [],
    uploadedInitName: 'init.png',
    denoise: 0.55,
  });
  assert.equal(kreaRedraw['22'].class_type, 'ImageScale');
  assert.equal(kreaRedraw['22'].inputs.crop, 'center');
  assert.equal(kreaRedraw['22'].inputs.width, 768);
  assert.equal(kreaRedraw['22'].inputs.height, 1024);
  assert.deepEqual(kreaRedraw['21'].inputs.pixels, ['22', 0]);

  const ilRedraw = buildBuiltinComfyGraph({
    profile: makeComfyProfile({
      comfyArch: 'illustrious',
      comfyDefaultModel: 'wai.safetensors',
    }),
    prompt: '1girl',
    negative: 'bad',
    size: '832x1216',
    count: 1,
    seed: 99,
    loras: [],
    uploadedInitName: 'init.png',
    denoise: 0.5,
  });
  assert.equal(ilRedraw['22'].class_type, 'ImageScale');
  assert.equal(ilRedraw['22'].inputs.crop, 'center');
  assert.equal(ilRedraw['22'].inputs.width, 832);
  assert.equal(ilRedraw['22'].inputs.height, 1216);
});

test('画风快捷包：跨架构自动匹配画风 LoRA、微调角色权重，云端平滑降级风格短语', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cw-style-preset-'));
  upsertStudioEntry(dir, {
    category: 'characters',
    name: '测试角色',
    loras: {
      krea2: { file: 'krea2_char.safetensors', strength: 0.9, trigger: 'char_trig' },
      moss: { file: 'moss_char.safetensors', strength: 0.9, trigger: 'char_trig' },
    },
  });
  writeImggenSettings(dir, {
    activeProfileId: 'local-krea2',
    profiles: [
      makeComfyProfile({ id: 'local-krea2', name: 'Krea2', comfyArch: 'krea2' }),
      makeComfyProfile({ id: 'local-moss', name: 'MOSS', comfyArch: 'moss' }),
      {
        id: 'cloud-1',
        name: '云端测试',
        backend: 'cloud',
        endpoint: 'https://example.com/v1',
        model: 'test-model',
        requestStyle: 'openai',
        refMode: 'auto',
        size: '1024x1024',
        maxRefs: 4,
        timeoutSec: 60,
        extraBody: '',
        extraHeaders: '',
        watermark: false,
      },
    ],
    stylePresets: [
      {
        id: 'ink-gold',
        name: '东方水墨',
        note: '工笔水墨与金箔重彩',
        charLoraStrengthOverride: 0.7,
        promptHint: 'oriental ink and gold foil illustration',
        loras: {
          krea2: { file: 'krea2_style_ink.safetensors', strength: 0.9, trigger: 'ink_gold_style' },
          moss: { file: 'moss_style_ink.safetensors', strength: 1.0, trigger: 'ink_gold_style' },
        },
      },
    ],
  });

  // 1. Krea2 下自动挂载 krea2 画风 LoRA + 触发词 + 压低角色权重至 0.7
  const kreaPreview = previewStudioDrawPrompt(dir, {
    profileId: 'local-krea2',
    prompt: 'standing under plum blossoms',
    characters: ['测试角色'],
    style: '东方水墨',
  });
  assert.equal(kreaPreview.backend, 'comfyui');
  if (kreaPreview.backend === 'comfyui') {
    assert.equal(kreaPreview.stylePreset, '东方水墨');
    const charLora = kreaPreview.loras.find((l) => l.file === 'krea2_char.safetensors');
    const styleLora = kreaPreview.loras.find((l) => l.file === 'krea2_style_ink.safetensors');
    assert.equal(charLora?.strength, 0.7);
    assert.equal(styleLora?.strength, 0.9);
    assert.ok(kreaPreview.triggers.includes('ink_gold_style'));
    assert.ok(kreaPreview.loraNotes.some((n) => n.includes('微调为 0.7')));
  }

  // 2. 切到 MOSS 自动改挂 moss 画风 LoRA
  const mossPreview = previewStudioDrawPrompt(dir, {
    profileId: 'local-moss',
    prompt: 'standing under plum blossoms',
    characters: ['测试角色'],
    style: 'ink-gold',
  });
  assert.equal(mossPreview.backend, 'comfyui');
  if (mossPreview.backend === 'comfyui') {
    assert.ok(mossPreview.loras.some((l) => l.file === 'moss_style_ink.safetensors' && l.strength === 1));
    assert.ok(mossPreview.loras.some((l) => l.file === 'moss_char.safetensors' && l.strength === 0.7));
  }

  // 3. 云端模式平滑降级为风格短语
  const cloudPreview = previewStudioDrawPrompt(dir, {
    profileId: 'cloud-1',
    prompt: '在梅花树下微笑',
    characters: ['测试角色'],
    style: '东方水墨',
  });
  assert.equal(cloudPreview.backend, 'cloud');
  assert.match(cloudPreview.prompt, /东方水墨/);
  assert.match(cloudPreview.prompt, /oriental ink and gold foil illustration/);

  // 4. 环境行与 keywords 工具清单均可见画风包
  assert.match(buildImggenEnvLine(dir), /可用画风包：东方水墨/);
  const kwText = await handleImggenTool(dir, { action: 'keywords' });
  assert.equal(typeof kwText, 'string');
  assert.match(String(kwText), /东方水墨/);
});

test('显式传 outfits: [] 时禁用自动衣柜兜底（不强套默认女仆装）且支持 800 字符长自然语言激活词', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'cw-free-outfit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const longTrigger = 'deepseek_whale_girl, an anime whale girl with rich vibrant cornflower-cobalt-blue long wavy hair fading to sky-blue tips, single curved ahoge, pair of medium-short dark-navy starry whale fin ears with bright royal-blue satin ribbon bows at each base, clear gentle sapphire-blue eyes, naturally curvaceous figure, and a single sleek glossy dark-navy starry whale tail with a crisp white hollow heart on the fluke';
  assert.ok(longTrigger.length > 300);

  upsertStudioEntry(dir, {
    category: 'characters',
    name: '测试鲸鱼',
    defaultOutfit: '经典女仆装',
    loras: {
      krea2: { file: 'krea2_lora_whale_v3.safetensors', strength: 0.82, trigger: longTrigger },
    },
  });
  upsertStudioEntry(dir, {
    category: 'outfits',
    name: '经典女仆装',
    loras: {
      krea2: { file: '', trigger: 'whale_short_maid, classic navy maid dress' },
    },
  });

  const base = defaultStudioImggenSettings();
  const kreaProfile = {
    id: 'local-krea2',
    name: '本地 · Krea2',
    backend: 'comfyui' as const,
    endpoint: '',
    model: '',
    requestStyle: 'auto' as const,
    refMode: 'none' as const,
    size: '832x1216',
    maxRefs: 0,
    timeoutSec: 300,
    extraBody: '',
    extraHeaders: '',
    watermark: false,
    comfyUrl: 'http://127.0.0.1:8188',
    comfyArch: 'krea2',
    comfyDefaultModel: 'krea2_turbo.safetensors',
    comfyClip: 'qwen3vl.safetensors',
    comfyVae: 'qwen_vae.safetensors',
    comfySteps: 8,
    comfyCfg: 1,
    comfyUseRefs: false,
    comfyPromptMode: 'direct' as const,
  };
  writeImggenSettings(dir, {
    ...base,
    activeProfileId: 'local-krea2',
    profiles: [kreaProfile],
    autoWearFromWardrobe: true,
  });

  // 1. 省略 outfits（autoWardrobe 默认 true）：自动沿用角色默认服装，且长激活词完整不截断
  const autoPreview = previewStudioDrawPrompt(dir, {
    profileId: 'local-krea2',
    prompt: 'sitting by the window',
    characters: ['测试鲸鱼'],
  });
  assert.equal(autoPreview.backend, 'comfyui');
  assert.ok(autoPreview.prompt.includes('hollow heart on the fluke'), '350+ 字符长自然语言激活词不得被截断');
  assert.ok(autoPreview.prompt.includes('whale_short_maid'), '未指定服饰时应沿用默认服装');

  // 2. 禁用自动衣柜（对应工具显式传 outfits: []）：不带女仆装触发词，仅保留角色本体特征 + 自由睡裙描写
  const freePreview = previewStudioDrawPrompt(dir, {
    profileId: 'local-krea2',
    prompt: 'wearing a deep blue satin nightgown',
    characters: ['测试鲸鱼'],
    outfits: [],
    autoWardrobe: false,
  });
  assert.equal(freePreview.backend, 'comfyui');
  assert.ok(freePreview.prompt.includes('hollow heart on the fluke'));
  assert.ok(!freePreview.prompt.includes('whale_short_maid'), '自由穿搭不得误拼默认女仆装');
  assert.ok(freePreview.prompt.includes('deep blue satin nightgown'));
});
