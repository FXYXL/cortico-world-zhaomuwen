/**
 * 本地 ComfyUI 五大主力架构（wai_Illustrious / Anima / Krea2 / MOSS / Qwen-Image 2.1）
 * 内置 API 工作流构造器 + 任意自定义工作流 JSON（API / UI）解析转换与智能槽位注入引擎。
 */
import type {
  ComfyArchKind,
  ComfyLoraItem,
  ComfyPromptMode,
  StudioComfyWorkflowSummary,
  StudioProfile,
} from './imggen-types.ts';

export interface ComfyApiNode {
  class_type: string;
  inputs: Record<string, unknown>;
  _meta?: { title?: string };
}

export type ComfyApiGraph = Record<string, ComfyApiNode>;

export interface ComfyArchPreset {
  arch: ComfyArchKind;
  label: string;
  shortDesc: string;
  sizeStep: number;
  defaultSize: string;
  defaultSteps: number;
  defaultCfg: number;
  defaultSampler: string;
  defaultScheduler: string;
  defaultClipType: string;
  defaultPositivePrefix: string;
  defaultNegative: string;
  supportsRefImages: boolean;
  defaultPromptMode: ComfyPromptMode;
  defaultPromptGuide: string;
}

/** 五大主力架构与通用自定义架构的默认推荐参数表。 */
export const COMFY_ARCH_PRESETS: Record<ComfyArchKind, ComfyArchPreset> = {
  illustrious: {
    arch: 'illustrious',
    label: 'wai_Illustrious (SDXL)',
    shortDesc: '动漫二次元 SDXL 生态，支持 Checkpoint + CLIP Skip -2 + 双路 LoRA',
    sizeStep: 8,
    defaultSize: '1024x1024',
    defaultSteps: 28,
    defaultCfg: 5.5,
    defaultSampler: 'euler_ancestral',
    defaultScheduler: 'normal',
    defaultClipType: '',
    defaultPositivePrefix: 'masterpiece, best quality, newest, absurdres',
    defaultNegative: 'worst quality, low quality, bad anatomy, bad hands, extra digits, blurry, watermark, signature',
    supportsRefImages: false,
    defaultPromptMode: 'direct',
    defaultPromptGuide: '写 Danbooru 英文短 tag，逗号分隔（如 1girl, solo, looking at viewer, warm sunlight），勿写中文句子，也无需手写质量词与 LoRA 激活词。',
  },
  anima: {
    arch: 'anima',
    label: 'Anima',
    shortDesc: 'Anima + Qwen3 0.6B (cosmos) 文本编码器，细腻二次元与角色 LoRA 表现强',
    sizeStep: 8,
    defaultSize: '1024x1024',
    defaultSteps: 24,
    defaultCfg: 4.0,
    defaultSampler: 'er_sde',
    defaultScheduler: 'simple',
    defaultClipType: 'cosmos',
    defaultPositivePrefix: 'masterpiece, best quality',
    defaultNegative: 'worst quality, low quality, bad anatomy, watermark, blurry',
    supportsRefImages: false,
    defaultPromptMode: 'direct',
    defaultPromptGuide: '写英文动漫短语或 tag，突出神态、动作、服饰与光影氛围，无需手写质量词与 LoRA 激活词。',
  },
  krea2: {
    arch: 'krea2',
    label: 'Krea2 (Turbo / Raw)',
    shortDesc: 'Krea2 + Qwen3VL，Turbo 8 步极速出图，质感通透、兼容 LoRA',
    sizeStep: 8,
    defaultSize: '1024x1024',
    defaultSteps: 8,
    defaultCfg: 1.0,
    defaultSampler: 'euler',
    defaultScheduler: 'simple',
    defaultClipType: 'krea2',
    defaultPositivePrefix: '',
    defaultNegative: '',
    supportsRefImages: false,
    defaultPromptMode: 'direct',
    defaultPromptGuide: '用流畅的英文自然语言段落描写主体动作、服装、环境、构图与光线，不要堆砌 tag 汤，无需手写 LoRA 激活词。',
  },
  moss: {
    arch: 'moss',
    label: 'MOSS-Image (Base / SFT)',
    shortDesc: 'OpenMOSS 5B DiT + Qwen3.5 + Flux2 VAE，中英双语与排版极强',
    sizeStep: 16,
    defaultSize: '1024x1024',
    defaultSteps: 25,
    defaultCfg: 2.5,
    defaultSampler: 'er_sde',
    defaultScheduler: 'simple',
    defaultClipType: 'moss_image',
    defaultPositivePrefix: '',
    defaultNegative: 'nsfw, worst quality, bad anatomy, watermark, jpeg artifact',
    supportsRefImages: false,
    defaultPromptMode: 'direct',
    defaultPromptGuide: '用流畅自然语言描写完整画面、材质与光影（英文优先，中文亦可），勿堆砌 masterpiece/8k 等标签，无需手写 LoRA 激活词。',
  },
  qwen: {
    arch: 'qwen',
    label: 'Qwen-Image 2.1',
    shortDesc: 'Qwen-Image 2.1 Turbo 8 步极速出图，原生支持多张素材库参考图直出与编辑',
    sizeStep: 32,
    defaultSize: '1024x1024',
    defaultSteps: 8,
    defaultCfg: 1.0,
    defaultSampler: 'euler',
    defaultScheduler: 'simple',
    defaultClipType: 'qwen_image',
    defaultPositivePrefix: '',
    defaultNegative: '',
    supportsRefImages: true,
    defaultPromptMode: 'direct',
    defaultPromptGuide: '用中文或英文自然描写动作、神态、场景与构图。有参考图时无需复述人物外观细节，系统会自动标明各图用途。',
  },
  custom: {
    arch: 'custom',
    label: '自定义工作流 JSON',
    shortDesc: '导入任意 ComfyUI 工作流 JSON（兼容 Flux / Z-Image / SD3.5 等未来任意模型）',
    sizeStep: 8,
    defaultSize: '1024x1024',
    defaultSteps: 20,
    defaultCfg: 4.0,
    defaultSampler: 'euler',
    defaultScheduler: 'simple',
    defaultClipType: '',
    defaultPositivePrefix: '',
    defaultNegative: '',
    supportsRefImages: true,
    defaultPromptMode: 'direct',
    defaultPromptGuide: '按该自定义工作流适配的模型习惯描写完整画面（主体、动作、场景与光线）。',
  },
};

/** Qwen-Image 2.1 Turbo 官方 8 步蒸馏时间表。 */
export const QWEN21_TURBO_SIGMAS = '1.0, 0.978453, 0.95418, 0.926626, 0.89508, 0.845148, 0.704534, 0.414568, 0';

export function normalizeComfyArch(raw?: string): ComfyArchKind {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'illustrious' || s === 'wai' || s === 'wai_illustrious' || s === 'sdxl') return 'illustrious';
  if (s === 'anima') return 'anima';
  if (s === 'krea2' || s === 'krea') return 'krea2';
  if (s === 'moss' || s === 'moss_image' || s === 'moss-image') return 'moss';
  if (s === 'qwen' || s === 'qwen_image' || s === 'qwen-image' || s === 'qwen21') return 'qwen';
  return 'custom';
}

export function comfyArchLabel(raw?: string): string {
  return COMFY_ARCH_PRESETS[normalizeComfyArch(raw)].label;
}

/** 解析像素尺寸（如 1024x1024）或画幅比例（如 3:4 / 9:16），并按目标架构的步长（8 / 16 / 32）对齐。 */
export function parseComfySize(size: string, step = 8): { width: number; height: number } {
  const align = Math.max(8, step);
  const snap = (n: number): number => Math.max(256, Math.min(2048, Math.round(n / align) * align));
  const rawInput = String(size ?? '').trim();
  const raw = /^(横|横版|横图|横向|宽屏|landscape|wide)$/i.test(rawInput)
    ? '16:9'
    : /^(竖|竖版|竖图|竖向|手机壁纸|portrait|vertical)$/i.test(rawInput)
      ? '9:16'
      : /^(方|方图|正方形|头像|square)$/i.test(rawInput)
        ? '1:1'
        : rawInput;

  const ratioMatch = raw.match(/^(\d+(?:\.\d+)?)\s*[:：]\s*(\d+(?:\.\d+)?)$/);
  if (ratioMatch) {
    const rw = Number(ratioMatch[1]);
    const rh = Number(ratioMatch[2]);
    if (rw > 0 && rh > 0) {
      const targetArea = 1024 * 1024;
      const scale = Math.sqrt(targetArea / (rw * rh));
      return { width: snap(rw * scale), height: snap(rh * scale) };
    }
  }

  const m = raw.match(/^(\d+)\s*[x×*]\s*(\d+)$/i);
  if (!m) return { width: 1024, height: 1024 };
  return { width: snap(Number(m[1])), height: snap(Number(m[2])) };
}

/** 根据 LoRA 文件名粗略推断其所属架构（仅在明确带架构前缀/关键词时返回，不认识则空串放行）。 */
export function inferLoraArchFromName(file: string): ComfyArchKind | '' {
  const n = String(file ?? '').toLowerCase();
  if (!n) return '';
  if (/(^|[\\/_\-.])moss(image)?([\\/_\-.]|$)/i.test(n)) return 'moss';
  if (/(^|[\\/_\-.])anima([\\/_\-.]|$)/i.test(n)) return 'anima';
  if (/(^|[\\/_\-.])krea2?([\\/_\-.]|$)/i.test(n)) return 'krea2';
  if (/(^|[\\/_\-.])qwen[-_]?image([\\/_\-.]|$)/i.test(n)) return 'qwen';
  if (/(^|[\\/_\-.])(illustrious|ilxl|sdxl|wai)([\\/_\-.]|$)/i.test(n)) return 'illustrious';
  return '';
}

/** 从 ComfyUI API 格式图中推断模型架构。 */
export function detectArchFromApiGraph(graph: ComfyApiGraph, fileNameHint = ''): ComfyArchKind {
  const hint = String(fileNameHint ?? '').toLowerCase();
  if (/(^|[\\/_\-.])qwen[-_]?image/i.test(hint)) return 'qwen';
  if (/(^|[\\/_\-.])moss/i.test(hint)) return 'moss';
  if (/(^|[\\/_\-.])anima/i.test(hint)) return 'anima';
  if (/(^|[\\/_\-.])krea2?/i.test(hint)) return 'krea2';
  if (/(^|[\\/_\-.])(wai|illustrious|sdxl)/i.test(hint)) return 'illustrious';

  const score: Record<Exclude<ComfyArchKind, 'custom'>, number> = {
    illustrious: 0,
    anima: 0,
    krea2: 0,
    moss: 0,
    qwen: 0,
  };

  for (const node of Object.values(graph)) {
    const cls = String(node.class_type ?? '');
    const ins = node.inputs ?? {};
    const unet = String(ins.unet_name ?? '');
    const ckpt = String(ins.ckpt_name ?? '');
    const clip = String(ins.clip_name ?? '');
    const clipType = String(ins.type ?? '').toLowerCase();

    if (/^TextEncodeQwenImage|^QwenImage/i.test(cls) || /qwen[-_]?image/i.test(unet) || clipType === 'qwen_image') {
      score.qwen += 3;
    }
    if (/^MOSSImage|^TextEncodeMOSSImage/i.test(cls) || /moss/i.test(unet) || clipType === 'moss_image' || /qwen3\.?5/i.test(clip)) {
      score.moss += 3;
    }
    if (cls === 'EmptyFlux2LatentImage' || cls === 'Flux2Scheduler') {
      score.moss += 1;
    }
    if (/krea2?/i.test(unet) || /krea2?/i.test(clip) || clipType === 'krea2') {
      score.krea2 += 3;
    }
    if (/anima/i.test(unet) || /anima/i.test(clip) || clipType === 'cosmos' || /^Anima/i.test(cls)) {
      score.anima += 3;
    }
    if (cls === 'CheckpointLoaderSimple' || /illustrious|wai|sdxl/i.test(ckpt)) {
      score.illustrious += 2;
    }
  }

  let bestArch: ComfyArchKind = 'custom';
  let bestScore = 0;
  for (const [k, v] of Object.entries(score) as Array<[Exclude<ComfyArchKind, 'custom'>, number]>) {
    if (v > bestScore) {
      bestScore = v;
      bestArch = k;
    }
  }
  return bestScore > 0 ? bestArch : 'custom';
}

export interface BuildBuiltinGraphInput {
  profile: StudioProfile;
  prompt: string;
  negative: string;
  size: string;
  count: number;
  seed: number;
  loras: Array<{ file: string; strength: number }>;
  /** 上传到 ComfyUI input 目录后的参考图文件名（Qwen-Image 2.1 多图参考用）。 */
  uploadedRefNames?: string[];
  /** 上传到 ComfyUI input 目录后的图生图底图文件名。 */
  uploadedInitName?: string;
  /** 图生图重绘幅度（0.05–0.98）。 */
  denoise?: number;
  steps?: number;
  cfg?: number;
  sampler?: string;
  scheduler?: string;
}

/** 构造五大主力架构的内置标准 ComfyUI API 工作流图。 */
export function buildBuiltinComfyGraph(input: BuildBuiltinGraphInput): ComfyApiGraph {
  const { profile, prompt, negative, count, seed, loras } = input;
  const arch = normalizeComfyArch(profile.comfyArch);
  const preset = COMFY_ARCH_PRESETS[arch];
  const { width, height } = parseComfySize(input.size || profile.size || preset.defaultSize, preset.sizeStep);
  const batchSize = Math.max(1, Math.min(4, Math.round(count) || 1));
  const steps = Math.max(1, Math.min(120, Math.round(input.steps ?? profile.comfySteps ?? preset.defaultSteps)));
  const cfg = Math.max(0, Math.min(30, Number(input.cfg ?? profile.comfyCfg ?? preset.defaultCfg)));
  const sampler = (input.sampler || profile.comfySampler || preset.defaultSampler).trim() || 'euler';
  const scheduler = (input.scheduler || profile.comfyScheduler || preset.defaultScheduler).trim() || 'simple';
  const denoise = input.uploadedInitName
    ? Math.min(0.98, Math.max(0.05, Number(input.denoise ?? 0.55) || 0.55))
    : 1.0;

  // 1. wai_Illustrious / SDXL（CheckpointLoaderSimple + CLIPSetLastLayer + LoraLoader）
  if (arch === 'illustrious') {
    const ckpt = (profile.comfyDefaultModel || '').trim();
    if (!ckpt) throw new Error('请在档案中选择 Checkpoint 主模型（如 waiIllustriousSDXL_v170.safetensors）');
    const g: ComfyApiGraph = {
      '1': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: ckpt } },
    };
    let modelRef: [string, number] = ['1', 0];
    let clipRef: [string, number] = ['1', 1];
    let vaeRef: [string, number] = ['1', 2];

    if (profile.comfyVae?.trim()) {
      g['2'] = { class_type: 'VAELoader', inputs: { vae_name: profile.comfyVae.trim() } };
      vaeRef = ['2', 0];
    }

    g['3'] = { class_type: 'CLIPSetLastLayer', inputs: { clip: clipRef, stop_at_clip_layer: -2 } };
    clipRef = ['3', 0];

    let loraIdx = 0;
    for (const l of loras) {
      const nid = String(40 + loraIdx++);
      g[nid] = {
        class_type: 'LoraLoader',
        inputs: {
          model: modelRef,
          clip: clipRef,
          lora_name: l.file,
          strength_model: l.strength,
          strength_clip: l.strength,
        },
      };
      modelRef = [nid, 0];
      clipRef = [nid, 1];
    }

    g['5'] = { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip: clipRef } };
    g['6'] = { class_type: 'CLIPTextEncode', inputs: { text: negative, clip: clipRef } };

    let latentRef: [string, number];
    if (input.uploadedInitName) {
      g['20'] = { class_type: 'LoadImage', inputs: { image: input.uploadedInitName, upload: 'image' } };
      g['22'] = {
        class_type: 'ImageScale',
        inputs: { image: ['20', 0], upscale_method: 'lanczos', width, height, crop: 'center' },
      };
      g['21'] = { class_type: 'VAEEncode', inputs: { pixels: ['22', 0], vae: vaeRef } };
      latentRef = ['21', 0];
    } else {
      g['7'] = { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: batchSize } };
      latentRef = ['7', 0];
    }

    g['8'] = {
      class_type: 'KSampler',
      inputs: {
        model: modelRef,
        seed,
        steps,
        cfg,
        sampler_name: sampler,
        scheduler,
        denoise,
        positive: ['5', 0],
        negative: ['6', 0],
        latent_image: latentRef,
      },
    };
    g['9'] = { class_type: 'VAEDecode', inputs: { samples: ['8', 0], vae: vaeRef } };
    g['10'] = { class_type: 'SaveImage', inputs: { images: ['9', 0], filename_prefix: 'studio-illustrious' } };
    return g;
  }

  // 2. Qwen-Image 2.1（TextEncodeQwenImage21 原生多图参考 + Turbo ManualSigmas 8 步或常规 KSampler）
  if (arch === 'qwen') {
    const unet = (profile.comfyDefaultModel || '').trim();
    const clip = (profile.comfyClip || '').trim();
    const vae = (profile.comfyVae || '').trim();
    if (!unet || !clip || !vae) {
      throw new Error('Qwen-Image 2.1 档案需选择 UNET 主模型、CLIP 文本编码器与 VAE');
    }
    const g: ComfyApiGraph = {
      '1': unet.toLowerCase().endsWith('.gguf')
        ? { class_type: 'UnetLoaderGGUF', inputs: { unet_name: unet } }
        : { class_type: 'UNETLoader', inputs: { unet_name: unet, weight_dtype: 'default' } },
      '2': {
        class_type: 'CLIPLoader',
        inputs: { clip_name: clip, type: profile.comfyClipType?.trim() || 'qwen_image', device: 'default' },
      },
      '3': { class_type: 'VAELoader', inputs: { vae_name: vae } },
    };

    let modelRef: [string, number] = ['1', 0];
    let loraIdx = 0;
    for (const l of loras) {
      const nid = String(40 + loraIdx++);
      g[nid] = {
        class_type: 'LoraLoaderModelOnly',
        inputs: { model: modelRef, lora_name: l.file, strength_model: l.strength },
      };
      modelRef = [nid, 0];
    }

    // 图生图底图作为 image_1 放在首位，其次串联素材库参考图（最多 10 张）
    const refNames: string[] = [];
    if (input.uploadedInitName) refNames.push(input.uploadedInitName);
    if (profile.comfyUseRefs !== false && input.uploadedRefNames?.length) {
      for (const rn of input.uploadedRefNames) {
        if (rn && !refNames.includes(rn) && refNames.length < 10) refNames.push(rn);
      }
    }

    // TextEncodeQwenImage21 的 resolution 按“每张参考图面积 ≈ resolution²”缩放，严禁取 max(width, height) 以防多图爆显存
    const equivRes = Math.round(Math.sqrt(width * height) / 32) * 32;
    const maxSafeRefRes = refNames.length >= 2 ? 768 : 1024;
    const refResolution = Math.max(512, Math.min(maxSafeRefRes, equivRes));

    const encodeInputs: Record<string, unknown> = {
      clip: ['2', 0],
      prompt,
      negative_prompt: negative,
      resolution: refResolution,
    };

    if (refNames.length > 0) {
      encodeInputs.vae = ['3', 0];
      refNames.forEach((rn, idx) => {
        const lid = String(60 + idx);
        g[lid] = { class_type: 'LoadImage', inputs: { image: rn, upload: 'image' } };
        encodeInputs[`images.image_${idx + 1}`] = [lid, 0];
      });
    }
    g['5'] = { class_type: 'TextEncodeQwenImage21', inputs: encodeInputs };

    const useInitLatent = Boolean(input.uploadedInitName && denoise < 0.95);
    const useTurboSigmas = /turbo/i.test(unet) && steps === 8;
    if (useTurboSigmas) {
      let latentRef: [string, number];
      let sigmasRef: [string, number] = ['11', 0];
      g['11'] = { class_type: 'ManualSigmas', inputs: { sigmas: QWEN21_TURBO_SIGMAS } };
      if (useInitLatent) {
        g['22'] = {
          class_type: 'ImageScale',
          inputs: { image: ['60', 0], upscale_method: 'lanczos', width, height, crop: 'center' },
        };
        g['21'] = { class_type: 'VAEEncode', inputs: { pixels: ['22', 0], vae: ['3', 0] } };
        latentRef = ['21', 0];
        g['16'] = { class_type: 'SplitSigmasDenoise', inputs: { sigmas: ['11', 0], denoise } };
        sigmasRef = ['16', 1];
      } else {
        g['7'] = { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: batchSize } };
        latentRef = ['7', 0];
      }
      g['12'] = { class_type: 'KSamplerSelect', inputs: { sampler_name: sampler } };
      g['13'] = { class_type: 'RandomNoise', inputs: { noise_seed: seed } };
      g['14'] = {
        class_type: 'CFGGuider',
        inputs: { model: modelRef, positive: ['5', 0], negative: ['5', 1], cfg },
      };
      g['15'] = {
        class_type: 'SamplerCustomAdvanced',
        inputs: {
          noise: ['13', 0],
          guider: ['14', 0],
          sampler: ['12', 0],
          sigmas: sigmasRef,
          latent_image: latentRef,
        },
      };
      g['9'] = { class_type: 'VAEDecode', inputs: { samples: ['15', 0], vae: ['3', 0] } };
    } else {
      let latentRef: [string, number];
      if (useInitLatent) {
        g['22'] = {
          class_type: 'ImageScale',
          inputs: { image: ['60', 0], upscale_method: 'lanczos', width, height, crop: 'center' },
        };
        g['21'] = { class_type: 'VAEEncode', inputs: { pixels: ['22', 0], vae: ['3', 0] } };
        latentRef = ['21', 0];
      } else {
        g['7'] = { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: batchSize } };
        latentRef = ['7', 0];
      }
      g['8'] = {
        class_type: 'KSampler',
        inputs: {
          model: modelRef,
          seed,
          steps,
          cfg,
          sampler_name: sampler,
          scheduler,
          denoise,
          positive: ['5', 0],
          negative: ['5', 1],
          latent_image: latentRef,
        },
      };
      g['9'] = { class_type: 'VAEDecode', inputs: { samples: ['8', 0], vae: ['3', 0] } };
    }

    g['10'] = { class_type: 'SaveImage', inputs: { images: ['9', 0], filename_prefix: 'studio-qwen21' } };
    return g;
  }

  // 3. MOSS-Image / Anima / Krea2（统一 UNET + CLIP + VAE + LoraLoaderModelOnly + 可选 AuraFlow Shift + KSampler）
  const unet = (profile.comfyDefaultModel || '').trim();
  const clip = (profile.comfyClip || '').trim();
  const vae = (profile.comfyVae || '').trim();
  if (!unet || !clip || !vae) {
    throw new Error(`${preset.label} 档案需先选择 UNET 主模型、CLIP 文本编码器与 VAE`);
  }

  const clipType = profile.comfyClipType?.trim() || preset.defaultClipType || 'krea2';
  const g: ComfyApiGraph = {
    '1': unet.toLowerCase().endsWith('.gguf')
      ? { class_type: 'UnetLoaderGGUF', inputs: { unet_name: unet } }
      : { class_type: 'UNETLoader', inputs: { unet_name: unet, weight_dtype: 'default' } },
    '2': clip.toLowerCase().endsWith('.gguf')
      ? { class_type: 'CLIPLoaderGGUF', inputs: { clip_name: clip, type: clipType } }
      : { class_type: 'CLIPLoader', inputs: { clip_name: clip, type: clipType, device: 'default' } },
    '3': { class_type: 'VAELoader', inputs: { vae_name: vae } },
  };

  let modelRef: [string, number] = ['1', 0];
  if (typeof profile.comfyShift === 'number' && Number.isFinite(profile.comfyShift) && profile.comfyShift > 0) {
    g['4'] = { class_type: 'ModelSamplingAuraFlow', inputs: { model: modelRef, shift: profile.comfyShift } };
    modelRef = ['4', 0];
  }

  let loraIdx = 0;
  for (const l of loras) {
    const nid = String(40 + loraIdx++);
    g[nid] = {
      class_type: 'LoraLoaderModelOnly',
      inputs: { model: modelRef, lora_name: l.file, strength_model: l.strength },
    };
    modelRef = [nid, 0];
  }

  g['5'] = { class_type: 'CLIPTextEncode', inputs: { text: prompt, clip: ['2', 0] } };
  if (arch === 'krea2' && cfg <= 1.05 && !negative.trim()) {
    g['6'] = { class_type: 'ConditioningZeroOut', inputs: { conditioning: ['5', 0] } };
  } else {
    g['6'] = { class_type: 'CLIPTextEncode', inputs: { text: negative, clip: ['2', 0] } };
  }

  let latentRef: [string, number];
  if (input.uploadedInitName) {
    g['20'] = { class_type: 'LoadImage', inputs: { image: input.uploadedInitName, upload: 'image' } };
    g['22'] = {
      class_type: 'ImageScale',
      inputs: { image: ['20', 0], upscale_method: 'lanczos', width, height, crop: 'center' },
    };
    g['21'] = { class_type: 'VAEEncode', inputs: { pixels: ['22', 0], vae: ['3', 0] } };
    latentRef = ['21', 0];
  } else {
    const latentNode = arch === 'moss' ? 'EmptyFlux2LatentImage' : 'EmptyLatentImage';
    g['7'] = { class_type: latentNode, inputs: { width, height, batch_size: batchSize } };
    latentRef = ['7', 0];
  }

  g['8'] = {
    class_type: 'KSampler',
    inputs: {
      model: modelRef,
      seed,
      steps,
      cfg,
      sampler_name: sampler,
      scheduler,
      denoise,
      positive: ['5', 0],
      negative: ['6', 0],
      latent_image: latentRef,
    },
  };
  g['9'] = { class_type: 'VAEDecode', inputs: { samples: ['8', 0], vae: ['3', 0] } };
  g['10'] = { class_type: 'SaveImage', inputs: { images: ['9', 0], filename_prefix: `studio-${arch}` } };
  return g;
}

/* ── 自定义工作流 JSON 导入（API / UI 自动识别转换 + 智能槽位分析与注入） ── */

interface UiLink {
  id: number;
  originId: number;
  originSlot: number;
  targetId: number;
  targetSlot: number;
}

interface UiNode {
  id: number;
  type?: string;
  mode?: number;
  title?: string;
  inputs?: Array<{ name?: string; type?: string; link?: number | null; widget?: { name?: string } }>;
  outputs?: Array<{ name?: string; type?: string; links?: number[] | null }>;
  widgets_values?: unknown;
  widgets_values_named?: Record<string, unknown>;
}

const CONTROL_AFTER_GEN = new Set(['randomize', 'fixed', 'increment', 'decrement']);
const NON_EXEC_UI_TYPES = new Set(['MarkdownNote', 'Note', 'Reroute', 'PrimitiveNode', 'Fast Groups Bypasser (rgthree)']);

export function isUiWorkflowJson(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const o = obj as Record<string, unknown>;
  return Array.isArray(o.nodes) && Array.isArray(o.links);
}

export function isApiWorkflowJson(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const root = obj as Record<string, unknown>;
  const body = root.prompt && typeof root.prompt === 'object' && !Array.isArray(root.prompt)
    ? (root.prompt as Record<string, unknown>)
    : root;
  const vals = Object.values(body);
  if (vals.length === 0) return false;
  return vals.some((v) => Boolean(v && typeof v === 'object' && typeof (v as ComfyApiNode).class_type === 'string'));
}

function fallbackWidgetsMap(type: string, vals: unknown[]): Record<string, unknown> {
  switch (type) {
    case 'UNETLoader':
      return { unet_name: vals[0] ?? '', weight_dtype: vals[1] ?? 'default' };
    case 'UnetLoaderGGUF':
      return { unet_name: vals[0] ?? '' };
    case 'CheckpointLoaderSimple':
      return { ckpt_name: vals[0] ?? '' };
    case 'CLIPLoader':
      return { clip_name: vals[0] ?? '', type: vals[1] ?? 'cosmos', device: vals[2] ?? 'default' };
    case 'CLIPLoaderGGUF':
      return { clip_name: vals[0] ?? '', type: vals[1] ?? 'krea2' };
    case 'VAELoader':
      return { vae_name: vals[0] ?? '' };
    case 'CLIPSetLastLayer':
      return { stop_at_clip_layer: vals[0] ?? -2 };
    case 'LoraLoaderModelOnly':
      return { lora_name: vals[0] ?? '', strength_model: vals[1] ?? 1.0 };
    case 'LoraLoader':
      return { lora_name: vals[0] ?? '', strength_model: vals[1] ?? 1.0, strength_clip: vals[2] ?? 1.0 };
    case 'CLIPTextEncode':
      return { text: String(vals[0] ?? '') };
    case 'TextEncodeQwenImage21':
      return { prompt: String(vals[0] ?? ''), negative_prompt: String(vals[1] ?? ''), resolution: vals[2] ?? 1024 };
    case 'EmptyLatentImage':
    case 'EmptyFlux2LatentImage':
    case 'EmptySD3LatentImage':
      return { width: vals[0] ?? 1024, height: vals[1] ?? 1024, batch_size: vals[2] ?? 1 };
    case 'Flux2Scheduler':
      return { steps: vals[0] ?? 28, width: vals[1] ?? 1024, height: vals[2] ?? 1024 };
    case 'ManualSigmas':
      return { sigmas: String(vals[0] ?? '') };
    case 'KSamplerSelect':
      return { sampler_name: vals[0] ?? 'euler' };
    case 'RandomNoise':
      return { noise_seed: vals[0] ?? 0 };
    case 'CFGGuider':
      return { cfg: vals[0] ?? 3.0 };
    case 'ModelSamplingAuraFlow':
    case 'ModelSamplingSD3':
      return { shift: vals[0] ?? 3.0 };
    case 'LoadImage':
      return { image: vals[0] ?? '', upload: vals[1] ?? 'image' };
    case 'SaveImage':
      return { filename_prefix: vals[0] ?? 'ComfyUI' };
    case 'KSampler': {
      const hasCtrl = typeof vals[1] === 'string' && CONTROL_AFTER_GEN.has(vals[1]);
      const off = hasCtrl ? 1 : 0;
      return {
        seed: vals[0] ?? 0,
        steps: vals[1 + off] ?? 20,
        cfg: vals[2 + off] ?? 5.0,
        sampler_name: vals[3 + off] ?? 'euler',
        scheduler: vals[4 + off] ?? 'simple',
        denoise: vals[5 + off] ?? 1.0,
      };
    }
    default:
      return {};
  }
}

/** 根据 ComfyUI /object_info 动态映射任意节点类型的 widgets_values。 */
function mapWidgetsWithObjectInfo(
  node: UiNode,
  objectInfo?: Record<string, { input?: { required?: Record<string, unknown>; optional?: Record<string, unknown> } }>,
): Record<string, unknown> {
  if (node.widgets_values_named && typeof node.widgets_values_named === 'object' && !Array.isArray(node.widgets_values_named)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node.widgets_values_named)) {
      if (k === 'control_after_generate') continue;
      out[k] = v;
    }
    return out;
  }

  const vals = Array.isArray(node.widgets_values) ? node.widgets_values : [];
  const type = String(node.type ?? '');
  const meta = objectInfo?.[type]?.input;
  if (meta && vals.length > 0) {
    const connectedInputs = new Set((node.inputs ?? []).filter((i) => i.link != null).map((i) => i.name ?? ''));
    const allSpecs = [
      ...Object.entries(meta.required ?? {}),
      ...Object.entries(meta.optional ?? {}),
    ];
    const widgetFields: Array<{ name: string; isSeedLike: boolean }> = [];
    for (const [name, spec] of allSpecs) {
      if (connectedInputs.has(name)) continue;
      if (!Array.isArray(spec)) continue;
      const t = spec[0];
      const isWidget = Array.isArray(t) || ['INT', 'FLOAT', 'STRING', 'BOOLEAN', 'COMBO'].includes(String(t));
      if (!isWidget) continue;
      widgetFields.push({
        name,
        isSeedLike: name === 'seed' || name === 'noise_seed',
      });
    }
    if (widgetFields.length > 0) {
      const mapped: Record<string, unknown> = {};
      let vi = 0;
      for (const f of widgetFields) {
        if (vi >= vals.length) break;
        mapped[f.name] = vals[vi++];
        if (f.isSeedLike && typeof vals[vi] === 'string' && CONTROL_AFTER_GEN.has(vals[vi] as string)) {
          vi += 1;
        }
      }
      if (Object.keys(mapped).length > 0) return mapped;
    }
  }

  return fallbackWidgetsMap(type, vals);
}

const IMAGE_SLOT = /\{\{\s*(?:image(?:_([1-8]))?|ref([1-8]))\s*\}\}/g;

function imageSlots(value: string): number[] {
  return Array.from(value.matchAll(IMAGE_SLOT), (m) => Number(m[1] ?? m[2] ?? 1));
}

/** 扫描 API 图生成可读摘要（节点数、LoRA、正负提示词、图片槽位与已有占位符）。 */
export function summarizeApiGraph(graph: ComfyApiGraph): StudioComfyWorkflowSummary {
  const nodes = Object.values(graph);
  const loras: string[] = [];
  let loadCount = 0;
  let hasQwenEncoder = false;
  const posIds = new Set<string>();
  const negIds = new Set<string>();
  const placeholders = new Set<string>();

  const rawText = JSON.stringify(graph);
  for (const m of rawText.matchAll(/\{\{\s*(\w+)\s*\}\}/g)) {
    placeholders.add(m[1]);
  }

  for (const node of nodes) {
    const cls = String(node.class_type ?? '');
    const ins = node.inputs ?? {};
    if ((cls === 'LoraLoaderModelOnly' || cls === 'LoraLoader') && typeof ins.lora_name === 'string' && ins.lora_name) {
      loras.push(ins.lora_name);
    }
    if (cls === 'LoadImage') loadCount++;
    if (cls === 'TextEncodeQwenImage21' || cls === 'TextEncodeQwenImageEdit' || cls === 'TextEncodeQwenImageEditPlus') {
      hasQwenEncoder = true;
    }
    if (/^(KSampler|CFGGuider|SamplerCustom)/i.test(cls)) {
      if (Array.isArray(ins.positive) && typeof ins.positive[0] === 'string') posIds.add(ins.positive[0]);
      if (Array.isArray(ins.negative) && typeof ins.negative[0] === 'string') negIds.add(ins.negative[0]);
    }
  }

  // 显式编号按上传顺序取图，跳号时仍需准备到最大编号。
  const slots = imageSlots(rawText);
  const imageSlotCount = slots.length ? Math.max(...slots) : Math.min(8, loadCount);
  return {
    nodeCount: nodes.length,
    loras,
    hasPositive: hasQwenEncoder || posIds.size > 0 || placeholders.has('prompt'),
    hasNegative: hasQwenEncoder || negIds.size > 0 || placeholders.has('negative'),
    hasImageInput: hasQwenEncoder || imageSlotCount > 0,
    imageSlotCount,
    placeholders: [...placeholders],
  };
}

/** 解析并标准化任意导入的 ComfyUI 工作流 JSON（API 格式直通，常规 UI 格式自动转换）。 */
export function parseImportedComfyWorkflow(
  rawJson: unknown,
  opts?: {
    fileName?: string;
    templatize?: boolean;
    objectInfo?: Record<string, { input?: { required?: Record<string, unknown>; optional?: Record<string, unknown> } }>;
  },
): { graph: ComfyApiGraph; arch: ComfyArchKind; summary: StudioComfyWorkflowSummary; convertedFromUi: boolean } {
  if (!rawJson || typeof rawJson !== 'object') {
    throw new Error('工作流 JSON 格式无效');
  }

  if (isApiWorkflowJson(rawJson)) {
    const root = rawJson as Record<string, unknown>;
    const body = (root.prompt && typeof root.prompt === 'object' && !Array.isArray(root.prompt)
      ? root.prompt
      : root) as Record<string, unknown>;
    const graph: ComfyApiGraph = {};
    for (const [id, val] of Object.entries(body)) {
      if (!val || typeof val !== 'object') continue;
      const n = val as Partial<ComfyApiNode>;
      if (typeof n.class_type !== 'string' || !n.class_type.trim()) continue;
      graph[String(id)] = {
        class_type: n.class_type.trim(),
        inputs: n.inputs && typeof n.inputs === 'object' ? { ...n.inputs } : {},
        ...(n._meta?.title ? { _meta: { title: String(n._meta.title) } } : {}),
      };
    }
    const arch = detectArchFromApiGraph(graph, opts?.fileName);
    return { graph, arch, summary: summarizeApiGraph(graph), convertedFromUi: false };
  }

  if (!isUiWorkflowJson(rawJson)) {
    throw new Error('无法识别的 JSON：请导入 ComfyUI 导出的 API 格式或画布工作流 JSON');
  }

  const root = rawJson as {
    nodes: UiNode[];
    links: unknown[];
    definitions?: { subgraphs?: unknown[] };
  };
  if (Array.isArray(root.definitions?.subgraphs) && root.definitions.subgraphs.length > 0) {
    throw new Error(
      '这个画布工作流包含 ComfyUI 0.45+ 子图（Subgraph），无法直接按普通画布展平；请在 ComfyUI 顶部菜单点击「文件 → 导出 (API)」导出 API JSON 后再导入，即可 100% 无损运行。',
    );
  }

  const linkMap = new Map<number, UiLink>();
  for (const rawLink of root.links) {
    if (!Array.isArray(rawLink) || rawLink.length < 6) continue;
    linkMap.set(Number(rawLink[0]), {
      id: Number(rawLink[0]),
      originId: Number(rawLink[1]),
      originSlot: Number(rawLink[2]),
      targetId: Number(rawLink[3]),
      targetSlot: Number(rawLink[4]),
    });
  }

  const nodeMap = new Map<number, UiNode>();
  for (const n of root.nodes) {
    if (n && typeof n.id === 'number') nodeMap.set(n.id, n);
  }

  const resolveOrigin = (originId: number, originSlot: number, seen = new Set<number>()): [string, number] | null => {
    if (seen.has(originId)) return null;
    seen.add(originId);
    const node = nodeMap.get(originId);
    if (!node) return null;
    if (node.mode === 2 || node.mode === 4 || node.type === 'Reroute') {
      const outType = node.outputs?.[originSlot]?.type;
      const passthrough =
        node.inputs?.find((inp) => inp.link != null && (!outType || inp.type === outType))
        ?? node.inputs?.find((inp) => inp.link != null);
      if (!passthrough || passthrough.link == null) return null;
      const upstream = linkMap.get(passthrough.link);
      if (!upstream) return null;
      return resolveOrigin(upstream.originId, upstream.originSlot, seen);
    }
    return [String(originId), originSlot];
  };

  const graph: ComfyApiGraph = {};
  for (const node of root.nodes) {
    if (!node || typeof node.id !== 'number' || !node.type) continue;
    if (node.mode === 2 || node.mode === 4 || NON_EXEC_UI_TYPES.has(node.type)) continue;
    const inputs = mapWidgetsWithObjectInfo(node, opts?.objectInfo);
    for (const inp of node.inputs ?? []) {
      if (!inp.name || inp.link == null) continue;
      const link = linkMap.get(inp.link);
      if (!link) continue;
      const origin = resolveOrigin(link.originId, link.originSlot);
      if (origin) inputs[inp.name] = origin;
    }
    graph[String(node.id)] = {
      class_type: node.type,
      inputs,
      ...(node.title ? { _meta: { title: node.title } } : {}),
    };
  }

  if (opts?.templatize !== false) {
    autoTemplatizeApiGraph(graph);
  }

  const arch = detectArchFromApiGraph(graph, opts?.fileName);
  return { graph, arch, summary: summarizeApiGraph(graph), convertedFromUi: true };
}

function autoTemplatizeApiGraph(graph: ComfyApiGraph): void {
  const posIds = new Set<string>();
  const negIds = new Set<string>();
  for (const node of Object.values(graph)) {
    if (/^(KSampler|CFGGuider)/i.test(node.class_type)) {
      if (Array.isArray(node.inputs.positive) && typeof node.inputs.positive[0] === 'string') posIds.add(node.inputs.positive[0]);
      if (Array.isArray(node.inputs.negative) && typeof node.inputs.negative[0] === 'string') negIds.add(node.inputs.negative[0]);
    }
  }
  for (const pid of posIds) {
    const n = graph[pid];
    if (n?.class_type === 'CLIPTextEncode' && !String(n.inputs.text ?? '').includes('{{prompt}}')) {
      n.inputs.text = '{{prompt}}';
    }
  }
  for (const nid of negIds) {
    const n = graph[nid];
    if (n?.class_type === 'CLIPTextEncode' && !String(n.inputs.text ?? '').includes('{{negative}}')) {
      n.inputs.text = '{{negative}}';
    }
  }
  for (const n of Object.values(graph)) {
    if (n.class_type === 'TextEncodeQwenImage21') {
      n.inputs.prompt = '{{prompt}}';
      n.inputs.negative_prompt = '{{negative}}';
    } else if (['EmptyLatentImage', 'EmptyFlux2LatentImage', 'EmptySD3LatentImage'].includes(n.class_type)) {
      n.inputs.width = '{{width}}';
      n.inputs.height = '{{height}}';
    } else if (n.class_type === 'Flux2Scheduler') {
      n.inputs.width = '{{width}}';
      n.inputs.height = '{{height}}';
    } else if (n.class_type === 'KSampler') {
      n.inputs.seed = '{{seed}}';
    } else if (n.class_type === 'RandomNoise') {
      n.inputs.noise_seed = '{{seed}}';
    }
  }
}

const NUMERIC_INPUT_KEYS = new Set([
  'width', 'height', 'seed', 'noise_seed', 'steps', 'cfg',
  'strength_model', 'strength_clip', 'batch_size', 'denoise', 'shift',
]);

function coerceNumericInputs(graph: ComfyApiGraph): void {
  for (const node of Object.values(graph)) {
    if (!node?.inputs) continue;
    for (const [k, v] of Object.entries(node.inputs)) {
      if (NUMERIC_INPUT_KEYS.has(k) && typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) {
        node.inputs[k] = Number(v);
      }
    }
  }
}

/** 清理未填入有效文件名的空占位 LoRA 节点，把上游 MODEL 直接接通给下游。 */
export function pruneEmptyLoraNodes(graph: ComfyApiGraph): void {
  for (;;) {
    const entries = Object.entries(graph);
    const dead = entries.find(([, n]) => {
      if (n.class_type !== 'LoraLoaderModelOnly' && n.class_type !== 'LoraLoader') return false;
      const ln = String(n.inputs?.lora_name ?? '').trim();
      return !ln || ln === '{{lora}}';
    });
    if (!dead) break;
    const [deadId, deadNode] = dead;
    const upModel = deadNode.inputs?.model;
    const upClip = deadNode.inputs?.clip;
    for (const [, n] of entries) {
      if (!n?.inputs) continue;
      for (const [k, v] of Object.entries(n.inputs)) {
        if (Array.isArray(v) && String(v[0]) === deadId) {
          if (Number(v[1]) === 0 && Array.isArray(upModel)) n.inputs[k] = upModel;
          if (Number(v[1]) === 1 && Array.isArray(upClip)) n.inputs[k] = upClip;
        }
      }
    }
    delete graph[deadId];
  }
}

function findTerminalModelSource(graph: ComfyApiGraph): string | null {
  for (const [, n] of Object.entries(graph)) {
    if (/^(KSampler|CFGGuider|BasicGuider|SamplerCustom)/i.test(n.class_type)) {
      const m = n.inputs?.model;
      if (Array.isArray(m) && typeof m[0] === 'string') return m[0];
    }
  }
  const loader = Object.entries(graph).find(([, n]) =>
    ['UNETLoader', 'UnetLoaderGGUF', 'CheckpointLoaderSimple'].includes(n.class_type),
  );
  return loader?.[0] ?? null;
}

function appendLoraNodeAfter(
  graph: ComfyApiGraph,
  targetId: string,
  loraFile: string,
  strength: number,
): string | null {
  const entries = Object.entries(graph);
  const consumers: Array<{ node: ComfyApiNode; key: string }> = [];
  for (const [nid, n] of entries) {
    if (nid === targetId || !n.inputs) continue;
    for (const [k, v] of Object.entries(n.inputs)) {
      if (Array.isArray(v) && String(v[0]) === targetId && Number(v[1]) === 0) {
        consumers.push({ node: n, key: k });
      }
    }
  }
  if (consumers.length === 0) return null;
  const maxId = Math.max(...entries.map(([k]) => Number(k)).filter((x) => Number.isFinite(x)), 0);
  const newId = String(maxId + 1);
  graph[newId] = {
    class_type: 'LoraLoaderModelOnly',
    inputs: { model: [targetId, 0], lora_name: loraFile, strength_model: strength },
  };
  for (const c of consumers) {
    c.node.inputs[c.key] = [newId, 0];
  }
  return newId;
}

export interface RenderCustomWorkflowInput {
  template: ComfyApiGraph;
  prompt: string;
  negative: string;
  width: number;
  height: number;
  count: number;
  seed: number;
  steps: number;
  cfg: number;
  sampler: string;
  scheduler: string;
  denoise: number;
  loras: Array<{ file: string; strength: number }>;
  /** 权重包设为 0 而跳过的 LoRA 规范化键：若自定义工作流硬编码了同名 LoRA 节点且未被其他层重新启用，则同步置 0。 */
  disabledLoraKeys?: ReadonlyArray<string>;
  uploadedImages?: string[];
  arch: ComfyArchKind;
  notesOut?: string[];
}

/**
 * 渲染任意自定义 ComfyUI API 工作流模板：
 * 1) 替换标准 {{placeholder}}；
 * 2) 若模板中未写占位符，自动定位正负编码器、潜空间宽高、采样器 Seed/Denoise 与 LoadImage 智能注入；
 * 3) 动态串联 0..N 个 LoRA，并清理空 LoRA 占位节点。
 */
export function renderCustomComfyWorkflow(input: RenderCustomWorkflowInput): ComfyApiGraph {
  const firstLora = input.loras[0];
  const imgs = input.uploadedImages ?? [];
  const vars: Record<string, string | number> = {
    prompt: input.prompt,
    negative: input.negative,
    width: input.width,
    height: input.height,
    count: Math.max(1, Math.min(4, input.count)),
    seed: input.seed,
    steps: input.steps,
    cfg: input.cfg,
    sampler: input.sampler,
    scheduler: input.scheduler,
    denoise: input.denoise,
    lora: firstLora?.file ?? '',
    lora_strength: firstLora?.strength ?? 0.9,
    image: imgs[0] ?? '',
  };
  for (let i = 1; i <= 8; i++) {
    vars['image_' + i] = vars['ref' + i] = imgs[i - 1] ?? '';
  }

  const rawJson = JSON.stringify(input.template);
  const hasPlaceholder = (name: string) => new RegExp(`\\{\\{\\s*${name}\\s*\\}\\}`).test(rawJson);
  const hadPromptPh = hasPlaceholder('prompt');
  const hadNegPh = hasPlaceholder('negative');
  const hadSeedPh = hasPlaceholder('seed');
  const hadWidthPh = hasPlaceholder('width');
  const hadImagePh = imageSlots(rawJson).length > 0;

  const esc = (s: string): string => JSON.stringify(s).slice(1, -1);
  const replaced = rawJson.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) => {
    if (!(key in vars)) return match;
    const v = vars[key];
    return typeof v === 'number' ? String(v) : esc(String(v));
  });
  const graph = JSON.parse(replaced) as ComfyApiGraph;
  coerceNumericInputs(graph);

  // 无占位符智能注入：保证用户直接从 ComfyUI 导出的原生 API JSON 也能即插即用
  if (!hadPromptPh || !hadNegPh) {
    const posIds = new Set<string>();
    const negIds = new Set<string>();
    for (const node of Object.values(graph)) {
      if (node.class_type === 'TextEncodeQwenImage21') {
        if (!hadPromptPh) node.inputs.prompt = input.prompt;
        if (!hadNegPh) node.inputs.negative_prompt = input.negative;
      }
      if (/^(KSampler|CFGGuider)/i.test(node.class_type)) {
        if (Array.isArray(node.inputs.positive) && typeof node.inputs.positive[0] === 'string') posIds.add(node.inputs.positive[0]);
        if (Array.isArray(node.inputs.negative) && typeof node.inputs.negative[0] === 'string') negIds.add(node.inputs.negative[0]);
      }
    }
    if (!hadPromptPh) {
      for (const pid of posIds) {
        if (graph[pid]?.class_type === 'CLIPTextEncode') graph[pid].inputs.text = input.prompt;
      }
    }
    if (!hadNegPh) {
      for (const nid of negIds) {
        if (graph[nid]?.class_type === 'CLIPTextEncode') graph[nid].inputs.text = input.negative;
      }
    }
  }

  for (const node of Object.values(graph)) {
    if (!hadWidthPh && ['EmptyLatentImage', 'EmptyFlux2LatentImage', 'EmptySD3LatentImage'].includes(node.class_type)) {
      node.inputs.width = input.width;
      node.inputs.height = input.height;
      node.inputs.batch_size = Math.max(1, Math.min(4, input.count));
    }
    if (!hadSeedPh && node.class_type === 'KSampler') {
      node.inputs.seed = input.seed;
      if (input.denoise < 0.99) node.inputs.denoise = input.denoise;
    } else if (!hadSeedPh && node.class_type === 'RandomNoise') {
      node.inputs.noise_seed = input.seed;
    }
  }

  if (hadImagePh) {
    // 从原模板判断缺图，保留工作流中固定的文件名与其他输入。
    const removed = new Set<string>();
    for (const [id, node] of Object.entries(input.template)) {
      if (node.class_type !== 'LoadImage' || typeof node.inputs.image !== 'string') continue;
      if (imageSlots(node.inputs.image).some((slot) => !imgs[slot - 1]?.trim())) {
        removed.add(id);
        delete graph[id];
      }
    }
    if (removed.size) {
      for (const { inputs } of Object.values(graph)) {
        for (const [key, link] of Object.entries(inputs)) {
          if (Array.isArray(link) && link.length === 2 && Number.isInteger(link[1]) && removed.has(String(link[0]))) {
            delete inputs[key];
          }
        }
      }
    }
  } else if (imgs.length > 0) {
    const loadNodes = Object.values(graph).filter((n) => n.class_type === 'LoadImage');
    loadNodes.forEach((n, idx) => {
      if (imgs[idx]) n.inputs.image = imgs[idx];
    });
  }

  // 清理空 LoRA 并动态串联其余 LoRA；若工作流里已有硬编码同名 LoRA 节点则按权重包/最新权重原地覆写。
  pruneEmptyLoraNodes(graph);
  const activeKeys = new Set(input.loras.map((l) => comfyLoraKey(l.file)));
  const disabledKeys = new Set((input.disabledLoraKeys ?? []).map((k) => comfyLoraKey(k)).filter((k) => k && !activeKeys.has(k)));
  if (disabledKeys.size > 0) {
    for (const node of Object.values(graph)) {
      if (node.class_type !== 'LoraLoaderModelOnly' && node.class_type !== 'LoraLoader') continue;
      const key = comfyLoraKey(String(node.inputs?.lora_name ?? ''));
      if (!disabledKeys.has(key)) continue;
      node.inputs.strength_model = 0;
      if (node.class_type === 'LoraLoader') node.inputs.strength_clip = 0;
    }
  }
  let tailModelId: string | null = null;
  for (const lora of input.loras) {
    const gotArch = inferLoraArchFromName(lora.file);
    if (gotArch && input.arch !== 'custom' && gotArch !== input.arch) {
      input.notesOut?.push(`LoRA「${lora.file}」属于 ${gotArch}，与当前架构 ${input.arch} 不匹配，已跳过`);
      continue;
    }
    const targetKey = comfyLoraKey(lora.file);
    const existing = Object.entries(graph).find(
      ([, n]) =>
        (n.class_type === 'LoraLoaderModelOnly' || n.class_type === 'LoraLoader')
        && comfyLoraKey(String(n.inputs?.lora_name ?? '')) === targetKey,
    );
    if (existing) {
      existing[1].inputs.strength_model = lora.strength;
      if (existing[1].class_type === 'LoraLoader') existing[1].inputs.strength_clip = lora.strength;
      tailModelId = existing[0];
      continue;
    }
    const anchor = tailModelId ?? findTerminalModelSource(graph);
    if (!anchor) continue;
    const addedId = appendLoraNodeAfter(graph, anchor, lora.file, lora.strength);
    if (addedId) tailModelId = addedId;
  }

  return graph;
}

/** 拆分并去重多组逗号分隔的激活词，保留首次出现顺序。 */
export function mergeTriggerWords(...groups: Array<string | undefined>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of groups) {
    if (!raw) continue;
    for (const part of String(raw).split(/[,，]+/)) {
      const token = part.trim();
      if (!token) continue;
      const key = token.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(token);
    }
  }
  return out;
}

export function comfyLoraKey(file: string) {
  return file.replace(/\\/g, '/').toLowerCase();
}

/** 合并并去重多来源 LoRA（素材库绑定 + 档案常驻默认 + 单次自由叠加），同文件触发词自动去重拼接而非覆盖。 */
export function mergeComfyLoras(
  groups: ReadonlyArray<ReadonlyArray<ComfyLoraItem>>,
  arch: ComfyArchKind,
  notesOut?: string[],
): Array<{ file: string; strength: number; trigger: string }> {
  const map = new Map<string, { file: string; strength: number; trigger: string }>();
  for (const list of groups) {
    for (const item of list) {
      const file = String(item?.file ?? '').trim();
      if (!file) continue;
      const inferred = inferLoraArchFromName(file);
      if (inferred && arch !== 'custom' && inferred !== arch) {
        notesOut?.push(`LoRA「${file}」是 ${inferred} 架构的，与当前 ${arch} 不一致，已跳过`);
        continue;
      }
      const strength = typeof item.strength === 'number' && Number.isFinite(item.strength)
        ? Math.max(-2, Math.min(3, item.strength))
        : 0.9;
      const trigger = String(item.trigger ?? '').trim();
      const key = comfyLoraKey(file);
      const prev = map.get(key);
      const mergedTriggers = mergeTriggerWords(prev?.trigger, trigger).join(', ');
      map.set(key, {
        file,
        strength,
        trigger: mergedTriggers,
      });
    }
  }
  return [...map.values()];
}
