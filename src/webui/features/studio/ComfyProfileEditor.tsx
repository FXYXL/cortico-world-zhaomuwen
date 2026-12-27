/**
 * 生图工坊 · 本地 ComfyUI 档案编辑器 + 本机探测 + 自定义工作流 JSON 导入器。
 * 覆盖五大主力架构（wai_Illustrious / Anima / Krea2 / MOSS / Qwen-Image 2.1）与任意自定义工作流 JSON。
 */
import { useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Cpu,
  FileJson,
  FolderOpen,
  Plus,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Star,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  ComfyArchKind,
  ComfyLoraItem,
  ComfyLoraLayer,
  ComfyLoraWeightPreset,
  ComfyProbeResult,
  ComfyPromptMode,
  ComfyPromptOrder,
  StudioComfyWorkflowMeta,
  StudioProfile,
} from '../../api/types';
import { SizePickerInput } from './ImggenSettingsPanels';

const DEFAULT_LORA_ORDER: ComfyLoraLayer[] = ['profile', 'style', 'library', 'extra'];

function loraFileKey(file: string): string {
  return String(file ?? '').trim().replace(/\\/g, '/').toLowerCase();
}

function clampLoraStrength(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(-2, Math.min(3, Math.round(n * 100) / 100));
}

const LORA_LAYER_LABELS: Record<ComfyLoraLayer, string> = {
  profile: '档案默认',
  style: '画风包',
  library: '素材库(人物/服饰)',
  extra: '单次额外',
};

function resolveLoraOrder(raw?: ComfyLoraLayer[]): ComfyLoraLayer[] {
  const out: ComfyLoraLayer[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (DEFAULT_LORA_ORDER.includes(item) && !out.includes(item)) out.push(item);
    }
  }
  for (const item of DEFAULT_LORA_ORDER) {
    if (!out.includes(item)) out.push(item);
  }
  return out;
}

export interface ComfyTemplateDef {
  key: string;
  label: string;
  profile: Omit<StudioProfile, 'id'>;
}

const ARCH_OPTIONS: ReadonlyArray<{
  value: ComfyArchKind;
  label: string;
  desc: string;
  steps: number;
  cfg: number;
  sampler: string;
  scheduler: string;
  clipType: string;
  positivePrefix: string;
  negative: string;
  useRefs: boolean;
  promptMode: ComfyPromptMode;
  promptGuide: string;
}> = [
  {
    value: 'illustrious',
    label: 'wai_Illustrious (SDXL)',
    desc: 'Checkpoint + CLIP Skip -2 + 双路 LoRA，二次元动漫画风主力',
    steps: 28,
    cfg: 5.5,
    sampler: 'euler_ancestral',
    scheduler: 'normal',
    clipType: '',
    positivePrefix: 'masterpiece, best quality, newest, absurdres',
    negative: 'worst quality, low quality, bad anatomy, bad hands, extra digits, blurry, watermark',
    useRefs: false,
    promptMode: 'direct',
    promptGuide: '写 Danbooru 英文短 tag，逗号分隔（如 1girl, solo, looking at viewer, warm sunlight），勿写中文句子，也无需手写质量词与 LoRA 激活词。',
  },
  {
    value: 'anima',
    label: 'Anima',
    desc: 'UNET + Qwen3 0.6B (cosmos) + Qwen VAE，二次元人物 LoRA 细腻度极佳',
    steps: 24,
    cfg: 4.0,
    sampler: 'er_sde',
    scheduler: 'simple',
    clipType: 'cosmos',
    positivePrefix: 'masterpiece, best quality',
    negative: 'worst quality, low quality, bad anatomy, watermark, blurry',
    useRefs: false,
    promptMode: 'direct',
    promptGuide: '写英文动漫短语或 tag，突出神态、动作、服饰与光影氛围，无需手写质量词与 LoRA 激活词。',
  },
  {
    value: 'krea2',
    label: 'Krea2 (Turbo / Raw)',
    desc: 'UNET/GGUF + Qwen3VL (krea2)，Turbo 仅需 8 步 cfg=1 极速出图',
    steps: 8,
    cfg: 1.0,
    sampler: 'euler',
    scheduler: 'simple',
    clipType: 'krea2',
    positivePrefix: '',
    negative: '',
    useRefs: false,
    promptMode: 'direct',
    promptGuide: '用流畅的英文自然语言段落描写主体动作、服装、环境、构图与光线，不要堆砌 tag 汤，无需手写 LoRA 激活词。',
  },
  {
    value: 'moss',
    label: 'MOSS-Image (Base / SFT)',
    desc: '5B DiT + Qwen3.5 (moss_image) + Flux2 VAE，中英双语与构图极强',
    steps: 25,
    cfg: 2.5,
    sampler: 'er_sde',
    scheduler: 'simple',
    clipType: 'moss_image',
    positivePrefix: '',
    negative: 'nsfw, worst quality, bad anatomy, watermark, jpeg artifact',
    useRefs: false,
    promptMode: 'direct',
    promptGuide: '用流畅自然语言描写完整画面、材质与光影（英文优先，中文亦可），勿堆砌 masterpiece/8k 等标签，无需手写 LoRA 激活词。',
  },
  {
    value: 'qwen',
    label: 'Qwen-Image 2.1',
    desc: 'Turbo 8 步蒸馏，原生支持多张素材库参考图直出与编辑（无需 LoRA 也能还原人物服饰）',
    steps: 8,
    cfg: 1.0,
    sampler: 'euler',
    scheduler: 'simple',
    clipType: 'qwen_image',
    positivePrefix: '',
    negative: '',
    useRefs: true,
    promptMode: 'append_desc',
    promptGuide: '用清晰具体的中/英文自然语言描写场景、新姿势、表情与构图（多图参考时由系统自动附带参考图映射）。',
  },
  {
    value: 'custom',
    label: '自定义工作流 JSON（通用）',
    desc: '导入任意 ComfyUI 工作流 JSON，兼容 Flux / Z-Image / SD3.5 等未来任意模型',
    steps: 20,
    cfg: 4.0,
    sampler: 'euler',
    scheduler: 'simple',
    clipType: '',
    positivePrefix: '',
    negative: '',
    useRefs: true,
    promptMode: 'direct',
    promptGuide: '按该自定义工作流适配的模型习惯描写完整画面（主体、动作、场景与光线）。',
  },
];

function makeLocalProfileBase(arch: ComfyArchKind, name: string): Omit<StudioProfile, 'id'> {
  const meta = ARCH_OPTIONS.find((a) => a.value === arch) ?? ARCH_OPTIONS[0];
  return {
    name,
    backend: 'comfyui',
    endpoint: '',
    model: '',
    requestStyle: 'auto',
    refMode: 'none',
    size: '1024x1024',
    maxRefs: meta.useRefs ? 4 : 0,
    timeoutSec: 300,
    extraBody: '',
    extraHeaders: '',
    watermark: false,
    comfyUrl: 'http://127.0.0.1:8188',
    comfyArch: arch,
    comfyWorkflow: '',
    comfyDefaultModel: '',
    comfyClip: '',
    comfyClipType: meta.clipType,
    comfyVae: '',
    comfySteps: meta.steps,
    comfyCfg: meta.cfg,
    comfySampler: meta.sampler,
    comfyScheduler: meta.scheduler,
    comfyPositivePrefix: meta.positivePrefix,
    comfyNegative: meta.negative,
    comfyUseRefs: meta.useRefs,
    comfyPromptMode: meta.promptMode,
    comfyPromptGuide: meta.promptGuide,
    comfyDefaultLoras: [],
  };
}

export const COMFY_VENDOR_TEMPLATES: readonly ComfyTemplateDef[] = [
  { key: 'comfy-qwen', label: '本地 ComfyUI · Qwen-Image 2.1（支持参考图）', profile: makeLocalProfileBase('qwen', '本地 · Qwen-Image 2.1') },
  { key: 'comfy-krea2', label: '本地 ComfyUI · Krea2 Turbo', profile: makeLocalProfileBase('krea2', '本地 · Krea2 Turbo') },
  { key: 'comfy-anima', label: '本地 ComfyUI · Anima', profile: makeLocalProfileBase('anima', '本地 · Anima') },
  { key: 'comfy-moss', label: '本地 ComfyUI · MOSS-Image', profile: makeLocalProfileBase('moss', '本地 · MOSS-Image') },
  { key: 'comfy-illustrious', label: '本地 ComfyUI · wai_Illustrious (SDXL)', profile: makeLocalProfileBase('illustrious', '本地 · wai_Illustrious') },
  { key: 'comfy-custom', label: '本地 ComfyUI · 自定义工作流 JSON', profile: makeLocalProfileBase('custom', '本地 · 自定义工作流') },
];

const CUSTOM_SENTINEL = '__cw_manual__';

/** 受控下拉 + 可随时切换手动输入（规避 Electron Shadow DOM datalist 缺陷）。 */
function ComboOrInput({
  value,
  options,
  emptyLabel = '（未选择）',
  placeholder,
  onChange,
}: {
  value: string;
  options: string[];
  emptyLabel?: string;
  placeholder: string;
  onChange: (next: string) => void;
}) {
  const [manual, setManual] = useState<boolean>(false);
  const trimmed = value.trim();
  const hasOpts = options.length > 0;
  const isManual = manual || !hasOpts || (Boolean(trimmed) && !options.includes(trimmed));

  if (isManual) {
    return (
      <div style={{ display: 'flex', gap: 4, alignItems: 'center', minWidth: 0 }}>
        <input
          type="text"
          className="cw-input"
          style={{ flex: 1, minWidth: 0 }}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {hasOpts && (
          <button
            type="button"
            className="cw-btn is-ghost is-sm"
            style={{ padding: '4px 7px', fontSize: 11.5 }}
            onClick={() => setManual(false)}
          >
            列表
          </button>
        )}
      </div>
    );
  }

  return (
    <select
      className="cw-input"
      value={trimmed}
      onChange={(e) => {
        if (e.target.value === CUSTOM_SENTINEL) {
          setManual(true);
          return;
        }
        onChange(e.target.value);
      }}
    >
      <option value="">{emptyLabel}</option>
      {options.map((opt) => (
        <option key={opt} value={opt}>{opt}</option>
      ))}
      <option value={CUSTOM_SENTINEL}>✎ 手动输入…</option>
    </select>
  );
}

/** 按探测到的本机模型列表，为选定架构自动智能匹配最合适的默认模型/CLIP/VAE。 */
function autoMatchModelsForArch(arch: ComfyArchKind, probe: ComfyProbeResult): Partial<StudioProfile> {
  const allUnets = [...probe.unets, ...probe.ggufUnets];
  const pick = (arr: string[], re: RegExp) => arr.find((x) => re.test(x)) ?? '';
  if (arch === 'illustrious') {
    return {
      comfyDefaultModel: pick(probe.checkpoints, /wai|illustrious|sdxl/i) || probe.checkpoints[0] || '',
      comfyClip: '',
      comfyClipType: '',
      comfyVae: pick(probe.vaes, /sdxl/i) || '',
    };
  }
  if (arch === 'anima') {
    return {
      comfyDefaultModel: pick(allUnets, /anima/i) || '',
      comfyClip: pick(probe.clips, /qwen_?3_?06b|0\.6b|anima/i) || '',
      comfyClipType: 'cosmos',
      comfyVae: pick(probe.vaes, /qwen_image_vae\.safetensors$/i) || pick(probe.vaes, /qwen/i) || '',
    };
  }
  if (arch === 'krea2') {
    return {
      comfyDefaultModel: pick(allUnets, /krea2.*turbo/i) || pick(allUnets, /krea2/i) || '',
      comfyClip: pick(probe.clips, /qwen3vl_?4b/i) || pick(probe.clips, /qwen3vl/i) || '',
      comfyClipType: 'krea2',
      comfyVae: pick(probe.vaes, /qwen_image_vae\.safetensors$/i) || pick(probe.vaes, /qwen/i) || '',
    };
  }
  if (arch === 'moss') {
    return {
      comfyDefaultModel: pick(allUnets, /moss.*base/i) || pick(allUnets, /moss/i) || '',
      comfyClip: pick(probe.clips, /qwen3\.?5/i) || '',
      comfyClipType: 'moss_image',
      comfyVae: pick(probe.vaes, /flux2.*vae/i) || '',
    };
  }
  if (arch === 'qwen') {
    return {
      comfyDefaultModel: pick(allUnets, /qwen.*image.*2\.?1/i) || pick(allUnets, /qwen.*image/i) || '',
      comfyClip: pick(probe.clips, /qwen3vl_?8b/i) || pick(probe.clips, /qwen3vl/i) || '',
      comfyClipType: 'qwen_image',
      comfyVae: pick(probe.vaes, /qwen.*2\.?1.*vae/i) || pick(probe.vaes, /qwen.*vae/i) || '',
    };
  }
  return {};
}

const bindings = [
  ['正向与负向提示词', ['prompt', 'negative']],
  ['宽、高与张数', ['width', 'height', 'count']],
  ['种子、步数、引导强度与降噪', ['seed', 'steps', 'cfg', 'denoise']],
  ['采样器与调度器', ['sampler', 'scheduler']],
  ['LoRA 文件与权重', ['lora', 'lora_strength']],
] as const;

function WorkflowGuide() {
  const [notice, setNotice] = useState('');
  function token(key: string) {
    const text = '{{' + key + '}}';
    return (
      <button type="button" key={key} className="cw-chip" title={'复制 ' + text} onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setNotice('已复制 ' + text);
        } catch {
          setNotice('剪贴板暂不可用，请手动复制 ' + text);
        }
      }}><code>{text}</code></button>
    );
  }
  return (
    <details className="cw-workflow-guide">
      <summary>占位符与多参考图接入速查</summary>
      <div className="cw-stack-sm">
        <span>直接导入 ComfyUI 导出的原生 API JSON，工坊会自动识别正负提示词、尺寸、Seed 和 LoadImage 顺序，无需手写占位符。</span>
        <strong>精确绑定时，点击占位符复制，再粘贴到对应节点的输入值中。</strong>
        {bindings.map(([label, keys]) => (
          <div className="cw-chips" key={label}><span>{label}</span>{keys.map(token)}</div>
        ))}
        <span>多张参考图按传入顺序编号。在 LoadImage 的 image 字段填入对应槽位或别名。未传入图片的多余参考槽会自动安全摘除。</span>
        <div className="cw-workflow-slots">
          {Array.from({ length: 8 }, (_, i) => (
            <div className="cw-chips" key={i}>{token('image_' + (i + 1))}别名{token('ref' + (i + 1))}</div>
          ))}
        </div>
        <div className="cw-chips">第一张也可使用{token('image')}</div>
        <span role="status">{notice}</span>
      </div>
    </details>
  );
}

export function ComfyProfileEditor({
  profile,
  probe,
  probing,
  starting,
  workflows,
  onPatch,
  onProbe,
  onFreeVram,
  onImportWorkflow,
  onDeleteWorkflow,
  onPickWorkflowFile,
}: {
  profile: StudioProfile;
  probe: ComfyProbeResult | null;
  probing: boolean;
  starting: boolean;
  workflows: StudioComfyWorkflowMeta[];
  onPatch: (patch: Partial<StudioProfile>) => void;
  onProbe: (url: string, start?: boolean) => Promise<ComfyProbeResult | null>;
  onFreeVram: (url: string) => Promise<{ ok: boolean; note: string }>;
  onImportWorkflow: (input: { name?: string; jsonText?: string; filePath?: string; comfyUrl?: string }) => Promise<{ workflow: StudioComfyWorkflowMeta; convertedFromUi: boolean }>;
  onDeleteWorkflow: (id: string) => Promise<void>;
  onPickWorkflowFile?: () => Promise<string | null>;
}) {
  const [freeNote, setFreeNote] = useState<string>('');
  const [importOpen, setImportOpen] = useState<boolean>(false);
  const [wfName, setWfName] = useState<string>('');
  const [wfJson, setWfJson] = useState<string>('');
  const [importing, setImporting] = useState<boolean>(false);
  const [wfMsg, setWfMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [expandedWeightPresetId, setExpandedWeightPresetId] = useState<string>('');

  const arch = (profile.comfyArch || 'qwen') as ComfyArchKind;
  const archMeta = ARCH_OPTIONS.find((a) => a.value === arch) ?? ARCH_OPTIONS[0];
  const comfyUrl = profile.comfyUrl || 'http://127.0.0.1:8188';
  const modelOptions = arch === 'illustrious'
    ? (probe?.checkpoints ?? [])
    : [...(probe?.unets ?? []), ...(probe?.ggufUnets ?? [])];
  const defaultLoras = profile.comfyDefaultLoras ?? [];
  const workflow = workflows.find((w) => w.id === profile.comfyWorkflow);

  const handleApplyArchDefaults = (nextArch: ComfyArchKind) => {
    const meta = ARCH_OPTIONS.find((a) => a.value === nextArch) ?? ARCH_OPTIONS[0];
    const autoModels = probe?.online ? autoMatchModelsForArch(nextArch, probe) : {};
    onPatch({
      comfyArch: nextArch,
      comfySteps: meta.steps,
      comfyCfg: meta.cfg,
      comfySampler: meta.sampler,
      comfyScheduler: meta.scheduler,
      comfyClipType: meta.clipType,
      comfyPositivePrefix: meta.positivePrefix,
      comfyNegative: meta.negative,
      comfyUseRefs: meta.useRefs,
      comfyAllowRedraw: nextArch !== 'custom',
      comfyPromptMode: meta.promptMode,
      comfyPromptGuide: meta.promptGuide,
      maxRefs: meta.useRefs ? 4 : 0,
      timeoutSec: Math.max(profile.timeoutSec || 0, nextArch === 'krea2' || nextArch === 'moss' ? 600 : 360),
      ...autoModels,
    });
  };

  const handleAutoFillFromProbe = async () => {
    const latest = await onProbe(comfyUrl);
    if (latest?.online) {
      const matched = autoMatchModelsForArch(arch, latest);
      if (Object.values(matched).some(Boolean)) {
        onPatch(matched);
      }
    }
  };

  const handleImportJson = async (filePath?: string) => {
    setImporting(true);
    setWfMsg(null);
    try {
      const res = await onImportWorkflow({
        name: wfName.trim() || undefined,
        jsonText: filePath ? undefined : wfJson.trim(),
        filePath,
        comfyUrl,
      });
      onPatch({ comfyWorkflow: res.workflow.id });
      setWfMsg({
        ok: true,
        text: `已导入「${res.workflow.name}」（${res.convertedFromUi ? '已从画布 UI 自动转为 API' : 'API 格式'}，${res.workflow.summary.nodeCount} 个节点，识别架构：${res.workflow.arch}）并自动绑定到当前档案。`,
      });
      setWfName('');
      setWfJson('');
    } catch (err) {
      setWfMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setImporting(false);
    }
  };

  const loraOrder = resolveLoraOrder(profile.comfyLoraOrder);
  const weightPresets = profile.comfyLoraWeightPresets ?? [];

  const updateLoraRow = (idx: number, patch: Partial<ComfyLoraItem>) => {
    const prevRow = defaultLoras[idx];
    const next = defaultLoras.map((row, i) => (i === idx ? { ...row, ...patch } : row));
    // 更换常驻 LoRA 文件名时，同步迁移已有权重包里绑定在旧文件名上的权重覆盖。
    const oldKey = patch.file !== undefined ? loraFileKey(prevRow?.file ?? '') : '';
    const newKey = patch.file !== undefined ? loraFileKey(patch.file) : '';
    if (oldKey && newKey && oldKey !== newKey && weightPresets.length > 0) {
      const stillUsed = next.some((row, i) => i !== idx && loraFileKey(row.file) === oldKey);
      const nextPresets = weightPresets.map((wp) => {
        if (!Object.prototype.hasOwnProperty.call(wp.weights, oldKey)) return wp;
        const nextWeights = { ...wp.weights };
        if (!Object.prototype.hasOwnProperty.call(nextWeights, newKey)) {
          nextWeights[newKey] = nextWeights[oldKey];
        }
        if (!stillUsed) delete nextWeights[oldKey];
        return { ...wp, weights: nextWeights };
      });
      onPatch({ comfyDefaultLoras: next, comfyLoraWeightPresets: nextPresets });
      return;
    }
    onPatch({ comfyDefaultLoras: next });
  };

  const removeLoraRow = (idx: number) => {
    const removedKey = loraFileKey(defaultLoras[idx]?.file ?? '');
    const next = defaultLoras.filter((_, i) => i !== idx);
    if (removedKey && weightPresets.length > 0 && !next.some((row) => loraFileKey(row.file) === removedKey)) {
      const nextPresets = weightPresets.map((wp) => {
        if (!Object.prototype.hasOwnProperty.call(wp.weights, removedKey)) return wp;
        const nextWeights = { ...wp.weights };
        delete nextWeights[removedKey];
        return { ...wp, weights: nextWeights };
      });
      onPatch({ comfyDefaultLoras: next, comfyLoraWeightPresets: nextPresets });
      return;
    }
    onPatch({ comfyDefaultLoras: next });
  };

  const addWeightPreset = () => {
    const id = `wpreset-${Date.now().toString(36).slice(-5)}`;
    const next: ComfyLoraWeightPreset = {
      id,
      name: `权重包 ${weightPresets.length + 1}`,
      note: '',
      weights: {},
    };
    onPatch({ comfyLoraWeightPresets: [...weightPresets, next] });
    setExpandedWeightPresetId(id);
  };

  const updateWeightPreset = (id: string, patch: Partial<ComfyLoraWeightPreset>) => {
    onPatch({
      comfyLoraWeightPresets: weightPresets.map((wp) => (wp.id === id ? { ...wp, ...patch } : wp)),
    });
  };

  const setWeightPresetOverride = (presetId: string, file: string, strength: number | null) => {
    const key = loraFileKey(file);
    if (!key) return;
    onPatch({
      comfyLoraWeightPresets: weightPresets.map((wp) => {
        if (wp.id !== presetId) return wp;
        const nextWeights = { ...wp.weights };
        if (strength === null) delete nextWeights[key];
        else nextWeights[key] = clampLoraStrength(strength);
        return { ...wp, weights: nextWeights };
      }),
    });
  };

  const removeWeightPreset = (id: string) => {
    const nextPresets = weightPresets.filter((wp) => wp.id !== id);
    const nextActive = profile.comfyActiveLoraWeightPresetId === id ? undefined : profile.comfyActiveLoraWeightPresetId;
    onPatch({ comfyLoraWeightPresets: nextPresets, comfyActiveLoraWeightPresetId: nextActive });
    if (expandedWeightPresetId === id) setExpandedWeightPresetId('');
  };

  const moveLoraRow = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= defaultLoras.length) return;
    const next = [...defaultLoras];
    const [picked] = next.splice(idx, 1);
    next.splice(target, 0, picked);
    onPatch({ comfyDefaultLoras: next });
  };

  const moveLoraLayer = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= loraOrder.length) return;
    const next = [...loraOrder];
    const [picked] = next.splice(idx, 1);
    next.splice(target, 0, picked);
    onPatch({ comfyLoraOrder: next });
  };

  return (
    <div className="cw-stack-sm" style={{ gap: 11 }}>
      {/* 本机 ComfyUI 服务地址与探测状态条 */}
      <div
        className="cw-stack-sm"
        style={{
          padding: '10px 12px',
          borderRadius: 'var(--cw-radius-sm)',
          background: 'var(--cw-surface-muted)',
          border: '1px solid var(--cw-border)',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Cpu size={14} />
          <span style={{ fontSize: 12, fontWeight: 600 }}>本地 ComfyUI 地址：</span>
          <input
            type="text"
            className="cw-input"
            style={{ width: 220 }}
            placeholder="http://127.0.0.1:8188"
            value={comfyUrl}
            onChange={(e) => onPatch({ comfyUrl: e.target.value })}
          />
          <button
            type="button"
            className="cw-btn is-sm"
            disabled={probing}
            onClick={() => void onProbe(comfyUrl)}
          >
            <RefreshCw size={12} /> {probing && !starting ? '探测中…' : '探测本机模型'}
          </button>
          {probe && !probe.online && /^(?:http:\/\/)?(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\/?$/i.test(comfyUrl.trim()) && (
            <button
              type="button"
              className="cw-btn is-sm"
              disabled={probing}
              onClick={() => {
                setFreeNote('');
                void onProbe(comfyUrl, true);
              }}
            >
              {starting ? '启动中…' : '启动 ComfyUI'}
            </button>
          )}
          <button
            type="button"
            className="cw-btn is-ghost is-sm"
            disabled={probing}
            title="根据当前所选架构，自动从本机已装模型里填入匹配的 UNET / CLIP / VAE"
            onClick={() => void handleAutoFillFromProbe()}
          >
            <Sparkles size={12} /> 一键匹配本机模型
          </button>
          <button
            type="button"
            className="cw-btn is-ghost is-sm"
            disabled={probing}
            onClick={async () => {
              const r = await onFreeVram(comfyUrl);
              setFreeNote(r.note);
            }}
          >
            <Zap size={12} /> 释放显存
          </button>
        </div>
        {probe && (
          <div style={{ fontSize: 12, color: probe.online ? 'var(--cw-sage)' : 'var(--cw-rose)' }}>
            {probe.online
              ? `● 在线 · ComfyUI ${probe.comfyVersion || ''} · ${probe.gpuName || 'GPU'}${probe.vramTotal ? `（可用 ${(Number(probe.vramFree ?? 0) / 1024 ** 3).toFixed(1)} / ${(probe.vramTotal / 1024 ** 3).toFixed(1)} GB）` : ''} · 已发现 ${probe.checkpoints.length} Checkpoint / ${probe.unets.length + probe.ggufUnets.length} UNET / ${probe.clips.length} CLIP / ${probe.vaes.length} VAE / ${probe.loras.length} LoRA`
              : `○ 离线：${probe.error || '请确认 ComfyUI 已启动'}`}
          </div>
        )}
        {freeNote && <div className="cw-time">{freeNote}</div>}
      </div>

      {/* 名称、架构与基础尺寸 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>档案显示名</span>
          <input
            type="text"
            className="cw-input"
            value={profile.name}
            onChange={(e) => onPatch({ name: e.target.value })}
          />
        </label>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>本地模型架构</span>
          <select
            className="cw-input"
            value={arch}
            onChange={(e) => handleApplyArchDefaults(e.target.value as ComfyArchKind)}
          >
            {ARCH_OPTIONS.map((a) => (
              <option key={a.value} value={a.value}>{a.label}</option>
            ))}
          </select>
        </label>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>默认出图尺寸</span>
          <SizePickerInput
            value={profile.size}
            onChange={(nextSize) => onPatch({ size: nextSize })}
          />
        </label>
      </div>
      <div className="cw-time" style={{ marginTop: -6 }}>{archMeta.desc}</div>

      {/* 模型三件套（非纯自定义工作流时展示） */}
      {arch !== 'custom' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
          <label className="cw-stack-sm" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>
              {arch === 'illustrious' ? 'Checkpoint 主模型' : 'UNET / Diffusion 主模型'}
            </span>
            <ComboOrInput
              value={profile.comfyDefaultModel || ''}
              options={modelOptions}
              emptyLabel="请选择主模型…"
              placeholder={arch === 'illustrious' ? '如 waiIllustriousSDXL_v170.safetensors' : '如 qwen_image_2.1_turbo_int8_convrot.safetensors'}
              onChange={(v) => onPatch({ comfyDefaultModel: v })}
            />
          </label>
          {arch !== 'illustrious' && (
            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>CLIP 文本编码器</span>
              <ComboOrInput
                value={profile.comfyClip || ''}
                options={probe?.clips ?? []}
                emptyLabel="请选择文本编码器…"
                placeholder="如 qwen3vl_8b_int8_convrot.safetensors"
                onChange={(v) => onPatch({ comfyClip: v })}
              />
            </label>
          )}
          <label className="cw-stack-sm" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>
              {arch === 'illustrious' ? '外置 VAE（留空用 Checkpoint 自带）' : 'VAE 模型'}
            </span>
            <ComboOrInput
              value={profile.comfyVae || ''}
              options={probe?.vaes ?? []}
              emptyLabel={arch === 'illustrious' ? '使用 Checkpoint 自带 VAE' : '请选择 VAE…'}
              placeholder="如 qwen_image_2.1_vae_bf16.safetensors"
              onChange={(v) => onPatch({ comfyVae: v })}
            />
          </label>
        </div>
      )}

      {/* 采样参数 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>步数 (Steps)</span>
          <input
            type="number"
            className="cw-input"
            min={1}
            max={120}
            value={profile.comfySteps ?? archMeta.steps}
            onChange={(e) => onPatch({ comfySteps: Math.max(1, Math.min(120, Number(e.target.value) || archMeta.steps)) })}
          />
        </label>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>引导系数 (CFG)</span>
          <input
            type="number"
            className="cw-input"
            min={0}
            max={30}
            step={0.5}
            value={profile.comfyCfg ?? archMeta.cfg}
            onChange={(e) => onPatch({ comfyCfg: Math.max(0, Math.min(30, Number(e.target.value))) })}
          />
        </label>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>采样器</span>
          <ComboOrInput
            value={profile.comfySampler || archMeta.sampler}
            options={probe?.samplers ?? []}
            emptyLabel="euler"
            placeholder="euler / er_sde / euler_ancestral"
            onChange={(v) => onPatch({ comfySampler: v })}
          />
        </label>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>调度器</span>
          <ComboOrInput
            value={profile.comfyScheduler || archMeta.scheduler}
            options={probe?.schedulers ?? []}
            emptyLabel="simple"
            placeholder="simple / normal / beta"
            onChange={(v) => onPatch({ comfyScheduler: v })}
          />
        </label>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>超时（秒）</span>
          <input
            type="number"
            className="cw-input"
            min={30}
            max={1200}
            value={profile.timeoutSec || 300}
            onChange={(e) => onPatch({ timeoutSec: Math.max(30, Math.min(1200, Number(e.target.value) || 300)) })}
          />
        </label>
      </div>

      {/* 提示词组装模式 + 拼词起手顺序 + 分架构写词指引 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>本地提示词组装方式</span>
          <select
            className="cw-input"
            value={profile.comfyPromptMode ?? archMeta.promptMode}
            onChange={(e) => onPatch({ comfyPromptMode: e.target.value as ComfyPromptMode })}
          >
            <option value="direct">自由直写（仅自动补 LoRA 激活词与前缀，不硬塞人物/服饰描述）</option>
            <option value="append_desc">自动补描述（同时拼入选中人物/服饰/场景的外观描述）</option>
          </select>
        </label>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>正向拼词起手顺序</span>
          <select
            className="cw-input"
            value={profile.comfyPromptOrder ?? 'prefix_first'}
            onChange={(e) => onPatch({ comfyPromptOrder: e.target.value as ComfyPromptOrder })}
          >
            <option value="prefix_first">档案前缀 → 激活词 → 正文 → 后缀（推荐，防质量词被挤出前排）</option>
            <option value="trigger_first">激活词 → 档案前缀 → 正文 → 后缀（旧版兼容）</option>
          </select>
        </label>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>给角色看的写词风格指引（切换此档案时自动告知角色）</span>
          <textarea
            rows={2}
            className="cw-input"
            placeholder={archMeta.promptGuide}
            value={profile.comfyPromptGuide ?? ''}
            onChange={(e) => onPatch({ comfyPromptGuide: e.target.value })}
          />
        </label>
      </div>

      {/* 默认正负质量词缀 + 参考图联动开关 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>档案默认正面质量/风格前缀（可选）</span>
          <textarea
            className="cw-input"
            rows={2}
            placeholder="如 masterpiece, best quality"
            value={profile.comfyPositivePrefix ?? ''}
            onChange={(e) => onPatch({ comfyPositivePrefix: e.target.value })}
          />
        </label>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>档案默认正面收尾后缀（可选）</span>
          <textarea
            className="cw-input"
            rows={2}
            placeholder="如 cinematic lighting, high detail（拼在正文与词表之后）"
            value={profile.comfyPositiveSuffix ?? ''}
            onChange={(e) => onPatch({ comfyPositiveSuffix: e.target.value })}
          />
        </label>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>档案默认负面提示词（Negative）</span>
          <textarea
            className="cw-input"
            rows={2}
            placeholder="如 worst quality, low quality, bad anatomy"
            value={profile.comfyNegative ?? ''}
            onChange={(e) => onPatch({ comfyNegative: e.target.value })}
          />
        </label>
      </div>

      <div className="cw-stack-sm" style={{ gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={profile.comfyAllowRedraw ?? (arch !== 'custom')}
              onChange={(e) => onPatch({ comfyAllowRedraw: e.target.checked })}
            />
            <span>允许图生图重绘（底图 + Denoise 降噪改画；五大内置架构均支持，取消勾选则试画中隐藏重绘区）</span>
          </label>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={profile.comfyUseRefs ?? archMeta.useRefs}
              onChange={(e) => onPatch({ comfyUseRefs: e.target.checked, maxRefs: e.target.checked ? Math.max(1, profile.maxRefs || 4) : 0 })}
            />
            <span>传入参考图（仅 Qwen-Image 2.1 原生多图参考，或带 LoadImage 槽位的自定义工作流适用）</span>
          </label>
          {(profile.comfyUseRefs ?? archMeta.useRefs) && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
              <span style={{ color: 'var(--cw-ink-3)' }}>最多张数：</span>
              <input
                type="number"
                className="cw-input"
                style={{ width: 64 }}
                min={1}
                max={10}
                value={profile.maxRefs || 4}
                onChange={(e) => onPatch({ maxRefs: Math.max(1, Math.min(10, Number(e.target.value) || 4)) })}
              />
            </label>
          )}
        </div>
      </div>

      {/* 档案常驻画风/辅助 LoRA */}
      <div
        className="cw-stack-sm"
        style={{
          padding: '10px 12px',
          borderRadius: 'var(--cw-radius-sm)',
          background: 'var(--cw-surface-muted)',
          border: '1px solid var(--cw-border)',
          gap: 8,
        }}
      >
        {/* LoRA 分层挂载顺序（从左到右依次串联进 ComfyUI，并同步决定激活词顺序） */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            paddingBottom: 8,
            borderBottom: '1px dashed var(--cw-border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>LoRA 分层挂载顺序（从左到右依次接入模型，激活词同步按此顺序排列）</span>
            <button
              type="button"
              className="cw-btn is-ghost is-sm"
              onClick={() => onPatch({ comfyLoraOrder: [...DEFAULT_LORA_ORDER] })}
            >
              恢复默认顺序
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {loraOrder.map((layer, idx) => (
              <div
                key={layer}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '3px 6px',
                  borderRadius: 'var(--cw-radius-sm)',
                  border: '1px solid var(--cw-border)',
                  background: 'var(--cw-surface)',
                  fontSize: 12,
                }}
              >
                <span style={{ color: 'var(--cw-ink-3)', fontWeight: 600 }}>#{idx + 1}</span>
                <span>{LORA_LAYER_LABELS[layer]}</span>
                <button
                  type="button"
                  className="cw-btn is-ghost is-sm"
                  style={{ padding: '1px 4px', minHeight: 20 }}
                  disabled={idx === 0}
                  title="前移一层"
                  onClick={() => moveLoraLayer(idx, -1)}
                >
                  <ArrowLeft size={11} />
                </button>
                <button
                  type="button"
                  className="cw-btn is-ghost is-sm"
                  style={{ padding: '1px 4px', minHeight: 20 }}
                  disabled={idx === loraOrder.length - 1}
                  title="后移一层"
                  onClick={() => moveLoraLayer(idx, 1)}
                >
                  <ArrowRight size={11} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div>
            <span style={{ fontSize: 12, fontWeight: 600 }}>档案常驻画风 / 辅助 LoRA（可选，共 {defaultLoras.length} 个）</span>
            <div className="cw-time">人物与服饰的专属 LoRA 请在「衣柜与素材库」对应卡片中绑定，画谁自动挂谁；此处只放本档案每次都想叠加的打底、画风或光影 LoRA，可用上下按钮调同层挂载先后。</div>
          </div>
          <button
            type="button"
            className="cw-btn is-sm"
            onClick={() => onPatch({ comfyDefaultLoras: [...defaultLoras, { file: '', strength: 0.8, trigger: '' }] })}
          >
            <Plus size={12} /> 添加常驻 LoRA
          </button>
        </div>
        {defaultLoras.map((row, idx) => (
          <div key={idx} style={{ display: 'grid', gridTemplateColumns: '28px 1.6fr 78px 1fr auto', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 11.5, color: 'var(--cw-ink-3)', textAlign: 'center', fontWeight: 600 }}>#{idx + 1}</span>
            <ComboOrInput
              value={row.file}
              options={probe?.loras ?? []}
              emptyLabel="选择本机 LoRA…"
              placeholder="LoRA 文件名（.safetensors）"
              onChange={(v) => updateLoraRow(idx, { file: v })}
            />
            <input
              type="number"
              className="cw-input"
              step={0.05}
              min={-2}
              max={3}
              title="权重"
              value={row.strength ?? 0.8}
              onChange={(e) => updateLoraRow(idx, { strength: Number(e.target.value) })}
            />
            <textarea
              rows={2}
              className="cw-input"
              placeholder="可选触发词"
              value={row.trigger ?? ''}
              onChange={(e) => updateLoraRow(idx, { trigger: e.target.value })}
            />
            <div style={{ display: 'inline-flex', gap: 2 }}>
              <button
                type="button"
                className="cw-btn is-ghost is-sm"
                disabled={idx === 0}
                title="上移（更先挂载）"
                onClick={() => moveLoraRow(idx, -1)}
              >
                <ArrowUp size={12} />
              </button>
              <button
                type="button"
                className="cw-btn is-ghost is-sm"
                disabled={idx === defaultLoras.length - 1}
                title="下移（更后挂载）"
                onClick={() => moveLoraRow(idx, 1)}
              >
                <ArrowDown size={12} />
              </button>
              <button
                type="button"
                className="cw-btn is-ghost is-sm"
                title="删除此条"
                onClick={() => removeLoraRow(idx)}
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
        ))}

        {/* 本档案常驻 LoRA 权重快捷包 */}
        <div
          className="cw-stack-sm"
          style={{
            gap: 8,
            paddingTop: 10,
            marginTop: 2,
            borderTop: '1px dashed var(--cw-border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <span style={{ fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Sliders size={13} /> 常驻权重包（可选，共 {weightPresets.length} 套）
              </span>
              <div className="cw-time">
                只管上方常驻 LoRA 的权重配比（设为 0 则本包临时跳过挂载与触发词），免去为不同权重多建档案；后续新添的常驻 LoRA 默认沿用其基础权重，随时可展开各包单独微调或设 0 禁用。
              </div>
            </div>
            <button
              type="button"
              className="cw-btn is-sm"
              disabled={weightPresets.length >= 16}
              onClick={addWeightPreset}
            >
              <Plus size={12} /> 新建常驻权重包
            </button>
          </div>

          {weightPresets.length > 0 && (
            <div className="cw-stack-sm" style={{ gap: 6 }}>
              {weightPresets.map((wp) => {
                const isExpanded = expandedWeightPresetId === wp.id;
                const isDefault = profile.comfyActiveLoraWeightPresetId === wp.id;
                const validRows = defaultLoras.filter((r) => Boolean(loraFileKey(r.file)));
                const overrideCount = validRows.filter((r) => Object.prototype.hasOwnProperty.call(wp.weights, loraFileKey(r.file))).length;
                const disabledCount = validRows.filter((r) => wp.weights[loraFileKey(r.file)] === 0).length;
                return (
                  <div
                    key={wp.id}
                    className="cw-stack-sm"
                    style={{
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 'var(--cw-radius-sm)',
                      background: 'var(--cw-surface)',
                      border: isDefault ? '1px solid var(--cw-accent-strong)' : '1px solid var(--cw-border)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="cw-btn is-ghost is-sm"
                        style={{ padding: '2px 4px', minHeight: 22 }}
                        title={isExpanded ? '收起权重明细' : '展开调整各常驻 LoRA 权重'}
                        onClick={() => setExpandedWeightPresetId(isExpanded ? '' : wp.id)}
                      >
                        {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                      </button>
                      <input
                        type="text"
                        className="cw-input"
                        style={{ width: 150, fontSize: 12, padding: '3px 7px' }}
                        placeholder="权重包名（如 清透日常）"
                        maxLength={48}
                        value={wp.name}
                        onChange={(e) => updateWeightPreset(wp.id, { name: e.target.value })}
                      />
                      <input
                        type="text"
                        className="cw-input"
                        style={{ flex: 1, minWidth: 160, fontSize: 12, padding: '3px 7px' }}
                        placeholder="一句话适用场景（可选，给她选包时参考）"
                        maxLength={160}
                        value={wp.note ?? ''}
                        onChange={(e) => updateWeightPreset(wp.id, { note: e.target.value })}
                      />
                      <span className="cw-time">
                        {overrideCount > 0 ? `覆盖 ${overrideCount} 项` : '全随基础'}
                        {disabledCount > 0 ? ` · 禁用 ${disabledCount}` : ''}
                      </span>
                      <button
                        type="button"
                        className={`cw-btn is-sm${isDefault ? ' is-primary' : ' is-ghost'}`}
                        title={isDefault ? '点击取消档案默认（恢复基础默认权重）' : '设为本档案默认生效权重包'}
                        onClick={() => onPatch({ comfyActiveLoraWeightPresetId: isDefault ? undefined : wp.id })}
                      >
                        <Star size={11} /> {isDefault ? '当前默认' : '设为默认'}
                      </button>
                      <button
                        type="button"
                        className="cw-btn is-ghost is-sm"
                        title="删除此常驻权重包"
                        onClick={() => removeWeightPreset(wp.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="cw-stack-sm" style={{ gap: 6, paddingLeft: 24 }}>
                        {validRows.length === 0 ? (
                          <div className="cw-time">请先在上方添加并选择至少一个常驻 LoRA 文件，再在这里配置它的权重。</div>
                        ) : (
                          validRows.map((row, rIdx) => {
                            const key = loraFileKey(row.file);
                            const baseStrength = typeof row.strength === 'number' && Number.isFinite(row.strength) ? row.strength : 0.9;
                            const hasOverride = Object.prototype.hasOwnProperty.call(wp.weights, key);
                            const curStrength = hasOverride ? wp.weights[key] : baseStrength;
                            const isDisabled = hasOverride && curStrength === 0;
                            return (
                              <div
                                key={`${key}-${rIdx}`}
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: '24px minmax(0, 1.5fr) 82px minmax(110px, 1fr) auto',
                                  gap: 6,
                                  alignItems: 'center',
                                }}
                              >
                                <span style={{ fontSize: 11, color: 'var(--cw-ink-3)', textAlign: 'center' }}>#{rIdx + 1}</span>
                                <span
                                  style={{
                                    fontSize: 12,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    color: isDisabled ? 'var(--cw-ink-3)' : 'var(--cw-ink)',
                                    textDecoration: isDisabled ? 'line-through' : 'none',
                                  }}
                                  title={row.file}
                                >
                                  {row.file}
                                </span>
                                <input
                                  type="number"
                                  className="cw-input"
                                  style={{ padding: '3px 6px', fontSize: 12 }}
                                  step={0.05}
                                  min={-2}
                                  max={3}
                                  value={curStrength}
                                  onChange={(e) => {
                                    const v = Number(e.target.value);
                                    if (Number.isFinite(v)) setWeightPresetOverride(wp.id, row.file, v);
                                  }}
                                />
                                <span style={{ fontSize: 11, color: isDisabled ? 'var(--cw-amber)' : hasOverride ? 'var(--cw-accent-strong)' : 'var(--cw-ink-3)' }}>
                                  {isDisabled
                                    ? '已禁用（跳过挂载与触发词）'
                                    : hasOverride
                                      ? `已覆写（基础 ${baseStrength}）`
                                      : `随基础默认（${baseStrength}）`}
                                </span>
                                <div style={{ display: 'inline-flex', gap: 4 }}>
                                  {!isDisabled && (
                                    <button
                                      type="button"
                                      className="cw-btn is-ghost is-sm"
                                      style={{ fontSize: 11, padding: '2px 6px' }}
                                      title="将本条 LoRA 在此权重包设为 0（跳过挂载与触发词）"
                                      onClick={() => setWeightPresetOverride(wp.id, row.file, 0)}
                                    >
                                      设 0 禁用
                                    </button>
                                  )}
                                  {hasOverride && (
                                    <button
                                      type="button"
                                      className="cw-btn is-ghost is-sm"
                                      style={{ fontSize: 11, padding: '2px 6px' }}
                                      title="清除覆盖，重新跟随基础默认权重"
                                      onClick={() => setWeightPresetOverride(wp.id, row.file, null)}
                                    >
                                      <RotateCcw size={10} /> 还原
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 自定义工作流 JSON 绑定与导入 */}
      <div
        className="cw-stack-sm"
        style={{
          padding: '10px 12px',
          borderRadius: 'var(--cw-radius-sm)',
          background: 'var(--cw-surface-muted)',
          border: '1px solid var(--cw-border)',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <FileJson size={14} />
            <span style={{ fontSize: 12, fontWeight: 600 }}>自定义工作流 JSON（可选，覆盖内置架构管线）</span>
          </div>
          <button type="button" className="cw-btn is-sm" onClick={() => setImportOpen((v) => !v)}>
            {importOpen ? '收起导入器' : '导入新工作流 JSON'}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            className="cw-input"
            style={{ flex: '1 1 220px', minWidth: 0 }}
            value={profile.comfyWorkflow || ''}
            onChange={(e) => onPatch({ comfyWorkflow: e.target.value })}
          >
            <option value="">（留空 · 使用上面选定架构的内置管线）</option>
            {workflows.map((wf) => (
              <option key={wf.id} value={wf.id}>
                {wf.name}（{wf.arch} · {wf.summary.nodeCount} 节点）
              </option>
            ))}
          </select>
          {workflow && (
            <button
              type="button"
              className="cw-btn is-danger is-sm"
              onClick={async () => {
                const delId = profile.comfyWorkflow!;
                await onDeleteWorkflow(delId);
                onPatch({ comfyWorkflow: '' });
              }}
            >
              <Trash2 size={12} /> 删除该工作流
            </button>
          )}
        </div>

        {workflow && workflow.summary.imageSlotCount > 0 && (
          <div><span className="cw-pill tone-accent">已识别 {workflow.summary.imageSlotCount} 个参考图槽位</span></div>
        )}
        {importOpen && (
          <div className="cw-stack-sm" style={{ gap: 8, paddingTop: 6, borderTop: '1px dashed var(--cw-border)' }}>
            <div className="cw-time">
              支持 ComfyUI 原生 API JSON，也可以自动转换常规画布 UI JSON。
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="text"
                className="cw-input"
                style={{ flex: '1 1 180px', minWidth: 0 }}
                placeholder="工作流名称（留空则按文件名命名）"
                value={wfName}
                onChange={(e) => setWfName(e.target.value)}
              />
              {onPickWorkflowFile && (
                <button
                  type="button"
                  className="cw-btn is-sm"
                  disabled={importing}
                  onClick={async () => {
                    const p = await onPickWorkflowFile();
                    if (p) await handleImportJson(p);
                  }}
                >
                  <FolderOpen size={12} /> 从本地选择 .json 文件
                </button>
              )}
            </div>
            <textarea
              className="cw-input"
              rows={4}
              placeholder="或者直接把 ComfyUI 导出的 API / UI 工作流 JSON 粘贴到这里…"
              value={wfJson}
              onChange={(e) => setWfJson(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="cw-btn is-primary is-sm"
                disabled={importing || !wfJson.trim()}
                onClick={() => void handleImportJson()}
              >
                {importing ? '解析导入中…' : '解析并保存工作流'}
              </button>
            </div>
          </div>
        )}

        {wfMsg && (
          <div style={{ fontSize: 12, color: wfMsg.ok ? 'var(--cw-sage)' : 'var(--cw-rose)' }}>
            {wfMsg.text}
          </div>
        )}
        <WorkflowGuide />
      </div>
    </div>
  );
}
