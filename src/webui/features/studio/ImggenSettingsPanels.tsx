/**
 * 生图工坊子面板：
 * 1. ImggenProfilesTab：云端多协议档案管理、独立密钥保存、主流厂商模板、QQ 发送通道与全局开关；
 * 2. ImggenPresetsTab：情境 / 神态 / 动作 / 镜头 / 光线 关键词词表可视化编辑。
 */
import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  FolderOpen,
  KeyRound,
  MessageSquare,
  Plug,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  CloudRefMode,
  CloudRequestStyle,
  ComfyProbeResult,
  PresetGroup,
  QqSendMode,
  StudioComfyWorkflowMeta,
  StudioImggenSettings,
  StudioLoraCatalog,
  StudioPresetItem,
  StudioPresets,
  StudioProfile,
  StudioSessionBlobsStatus,
  StudioSessionBlobsStripResult,
} from '../../api/types';
import { COMFY_VENDOR_TEMPLATES, ComfyProfileEditor } from './ComfyProfileEditor';

/** 将字节数格式化为易读的 KB / MB 文案，便于直观判断会话图片上下文压力。 */
function formatBlobBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb >= 100 ? Math.round(mb) : mb.toFixed(2)} MB`;
}

interface VendorTemplate {
  key: string;
  label: string;
  profile: Omit<StudioProfile, 'id'>;
}

const VENDOR_TEMPLATES: readonly VendorTemplate[] = [
  {
    key: 'volces',
    label: '火山方舟 Seedream',
    profile: {
      name: '火山方舟 · Seedream',
      backend: 'cloud',
      endpoint: 'https://ark.cn-beijing.volces.com/api/v3',
      model: 'doubao-seedream-4-0-250828',
      requestStyle: 'openai',
      refMode: 'json',
      size: '1024x1024',
      maxRefs: 6,
      timeoutSec: 120,
      extraBody: '',
      extraHeaders: '',
      apiKeyEnv: 'ARK_API_KEY',
      watermark: false,
    },
  },
  {
    key: 'openai',
    label: 'OpenAI 官方 GPT Image',
    profile: {
      name: 'OpenAI · GPT Image',
      backend: 'cloud',
      endpoint: 'https://api.openai.com/v1',
      model: 'gpt-image-1',
      requestStyle: 'openai',
      refMode: 'edits',
      size: '1024x1024',
      maxRefs: 6,
      timeoutSec: 120,
      extraBody: '',
      extraHeaders: '',
      apiKeyEnv: 'OPENAI_API_KEY',
      watermark: false,
    },
  },
  {
    key: 'relay-images',
    label: 'OpenAI 兼容中转（images）',
    profile: {
      name: '中转站 · Images',
      backend: 'cloud',
      endpoint: 'https://your-relay.example.com/v1',
      model: 'gpt-image-1',
      requestStyle: 'auto',
      refMode: 'auto',
      size: '1024x1024',
      maxRefs: 6,
      timeoutSec: 120,
      extraBody: '',
      extraHeaders: '',
      apiKeyEnv: 'STUDIO_IMGGEN_API_KEY',
      watermark: false,
    },
  },
  {
    key: 'relay-chat',
    label: '中转站多模态（chat）',
    profile: {
      name: '中转站 · Chat 多模态出图',
      backend: 'cloud',
      endpoint: 'https://your-relay.example.com/v1',
      model: 'gemini-2.5-flash-image-preview',
      requestStyle: 'chat',
      refMode: 'json',
      size: '1024x1024',
      maxRefs: 6,
      timeoutSec: 120,
      extraBody: '',
      extraHeaders: '',
      apiKeyEnv: 'STUDIO_IMGGEN_API_KEY',
      watermark: false,
    },
  },
  {
    key: 'gemini',
    label: 'Google Gemini 原生',
    profile: {
      name: 'Google · Gemini Image',
      backend: 'cloud',
      endpoint: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-flash-image-preview',
      requestStyle: 'gemini',
      refMode: 'json',
      size: '1:1',
      maxRefs: 6,
      timeoutSec: 120,
      extraBody: '',
      extraHeaders: '',
      apiKeyEnv: 'GEMINI_API_KEY',
      watermark: false,
    },
  },
  {
    key: 'dashscope',
    label: '阿里百炼 DashScope',
    profile: {
      name: '阿里百炼 · Qwen/Wanx',
      backend: 'cloud',
      endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-image-plus',
      requestStyle: 'openai',
      refMode: 'json',
      size: '1024*1024',
      maxRefs: 4,
      timeoutSec: 120,
      extraBody: '',
      extraHeaders: '',
      apiKeyEnv: 'DASHSCOPE_API_KEY',
      watermark: false,
    },
  },
  {
    key: 'siliconflow',
    label: '硅基流动 SiliconFlow',
    profile: {
      name: '硅基流动 · Kolors/Qwen',
      backend: 'cloud',
      endpoint: 'https://api.siliconflow.cn/v1',
      model: 'Kwai-Kolors/Kolors',
      requestStyle: 'siliconflow',
      refMode: 'json',
      size: '1024x1024',
      maxRefs: 4,
      timeoutSec: 120,
      extraBody: '',
      extraHeaders: '',
      apiKeyEnv: 'SILICONFLOW_API_KEY',
      watermark: false,
    },
  },
  {
    key: 'task',
    label: '异步任务接口（/v1/tasks）',
    profile: {
      name: '异步任务生图接口',
      backend: 'cloud',
      endpoint: 'https://api.65535.space/v1',
      model: 'gpt-image-1',
      requestStyle: 'task',
      refMode: 'json',
      size: '1024x1024',
      maxRefs: 6,
      timeoutSec: 180,
      extraBody: '',
      extraHeaders: '',
      watermark: false,
    },
  },
  {
    key: 'template',
    label: '完全自定义 JSON 模板',
    profile: {
      name: '自定义云端接口',
      backend: 'cloud',
      endpoint: 'https://custom-api.example.com/generate',
      model: 'custom-model',
      requestStyle: 'template',
      refMode: 'json',
      size: '1024x1024',
      maxRefs: 4,
      timeoutSec: 120,
      extraBody: '{\n  "model": "{{model}}",\n  "prompt": "{{prompt}}",\n  "size": "{{size}}",\n  "images": {{refs_json}}\n}',
      extraHeaders: '',
      watermark: false,
    },
  },
];

const REQUEST_STYLE_OPTIONS: ReadonlyArray<{ value: CloudRequestStyle; label: string }> = [
  { value: 'auto', label: '自动识别（推荐）' },
  { value: 'openai', label: 'OpenAI / 火山 / 百炼（images）' },
  { value: 'chat', label: 'OpenAI Chat 多模态（/chat/completions）' },
  { value: 'gemini', label: 'Google Gemini 原生（:generateContent）' },
  { value: 'siliconflow', label: '硅基流动（image_size）' },
  { value: 'task', label: '异步任务轮询（/v1/tasks）' },
  { value: 'template', label: '完全自定义 JSON 模板' },
];

const REF_MODE_OPTIONS: ReadonlyArray<{ value: CloudRefMode; label: string }> = [
  { value: 'auto', label: '自动判断（推荐）' },
  { value: 'edits', label: 'multipart 上传（/images/edits）' },
  { value: 'json', label: 'JSON 内联（image / inline_data）' },
  { value: 'none', label: '不传参考图（纯文字生图）' },
];

const CUSTOM_SIZE_SENTINEL = '__cw_custom_size__';

export const SIZE_PRESET_GROUPS: ReadonlyArray<{
  label: string;
  items: ReadonlyArray<{ value: string; label: string }>;
}> = [
  {
    label: '像素尺寸（OpenAI / 火山 / 百炼 / 中转通用）',
    items: [
      { value: '1024x1024', label: '1024×1024 · 1:1 方形（通用）' },
      { value: '1280x1280', label: '1280×1280 · 1:1 高清（火山推荐）' },
      { value: '1024x1360', label: '1024×1360 · 3:4 竖版人像' },
      { value: '1360x1024', label: '1360×1024 · 4:3 横版场景' },
      { value: '1024x1536', label: '1024×1536 · 2:3 竖版全身（OpenAI）' },
      { value: '1536x1024', label: '1536×1024 · 3:2 横版（OpenAI）' },
      { value: '960x1696', label: '960×1696 · 9:16 手机竖屏' },
      { value: '1696x960', label: '1696×960 · 16:9 电脑宽屏' },
      { value: '2048x2048', label: '2048×2048 · 2K 方形' },
    ],
  },
  {
    label: '画幅比例（Gemini 原生适用）',
    items: [
      { value: '1:1', label: '1:1 方形' },
      { value: '3:4', label: '3:4 竖版' },
      { value: '4:3', label: '4:3 横版' },
      { value: '9:16', label: '9:16 竖屏' },
      { value: '16:9', label: '16:9 横屏' },
    ],
  },
];

const ALL_PRESET_SIZE_VALUES = new Set(SIZE_PRESET_GROUPS.flatMap((g) => g.items.map((it) => it.value)));

/** 出图尺寸选择器：受控预设下拉 + 可随时切换自定义手填。 */
export function SizePickerInput({
  value,
  emptyLabel,
  placeholder = '如 1024x1024 或 3:4',
  onChange,
}: {
  value: string;
  emptyLabel?: string;
  placeholder?: string;
  onChange: (next: string) => void;
}) {
  const [customMode, setCustomMode] = useState<boolean>(false);
  const trimmed = value.trim();
  const isCustom = customMode || (Boolean(trimmed) && !ALL_PRESET_SIZE_VALUES.has(trimmed));

  if (isCustom) {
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
        <button
          type="button"
          className="cw-btn is-ghost is-sm"
          style={{ padding: '4px 7px', fontSize: 11.5 }}
          title="切回常用尺寸预设下拉"
          onClick={() => {
            setCustomMode(false);
            if (!ALL_PRESET_SIZE_VALUES.has(trimmed)) {
              onChange(emptyLabel ? '' : '1024x1024');
            }
          }}
        >
          预设
        </button>
      </div>
    );
  }

  return (
    <select
      className="cw-input"
      value={trimmed}
      onChange={(e) => {
        const next = e.target.value;
        if (next === CUSTOM_SIZE_SENTINEL) {
          setCustomMode(true);
          return;
        }
        onChange(next);
      }}
    >
      {emptyLabel && <option value="">{emptyLabel}</option>}
      {SIZE_PRESET_GROUPS.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.items.map((it) => (
            <option key={it.value} value={it.value}>{it.label}</option>
          ))}
        </optgroup>
      ))}
      <option value={CUSTOM_SIZE_SENTINEL}>✎ 自定义输入尺寸…</option>
    </select>
  );
}

export function ImggenProfilesTab({
  settings,
  profileKeyMasks,
  profileKeyStatuses,
  comfyWorkflows = [],
  comfyProbe = null,
  comfyProbing = false,
  comfyStarting = false,
  saving,
  onSaveSettings,
  onSaveKey,
  onTestProfile,
  onProbeComfy,
  onFreeComfy,
  onImportWorkflow,
  onDeleteWorkflow,
  onPickWorkflowFile,
}: {
  settings: StudioImggenSettings;
  profileKeyMasks: Record<string, string>;
  profileKeyStatuses?: Record<string, { source: 'local' | 'env' | 'none'; label: string }>;
  comfyWorkflows?: StudioComfyWorkflowMeta[];
  comfyProbe?: ComfyProbeResult | null;
  comfyProbing?: boolean;
  comfyStarting?: boolean;
  saving: boolean;
  onSaveSettings: (next: StudioImggenSettings) => Promise<void>;
  onSaveKey: (profileId: string, apiKey: string) => Promise<void>;
  onTestProfile: (profileId: string) => Promise<{ ok: boolean; detail: string }>;
  onProbeComfy: (url: string, start?: boolean) => Promise<ComfyProbeResult | null>;
  onFreeComfy: (url: string) => Promise<{ ok: boolean; note: string }>;
  onImportWorkflow: (input: { name?: string; jsonText?: string; filePath?: string; comfyUrl?: string }) => Promise<{ workflow: StudioComfyWorkflowMeta; convertedFromUi: boolean }>;
  onDeleteWorkflow: (id: string) => Promise<void>;
  onPickWorkflowFile?: () => Promise<string | null>;
}) {
  const [draft, setDraft] = useState<StudioImggenSettings>(settings);
  const [selectedId, setSelectedId] = useState<string>(settings.activeProfileId || settings.profiles[0]?.id || '');
  const [keyInput, setKeyInput] = useState<string>('');
  const [vendorPick, setVendorPick] = useState<string>('comfy-qwen');
  const [testingProfile, setTestingProfile] = useState<boolean>(false);
  const [profileTestRes, setProfileTestRes] = useState<{ ok: boolean; detail: string } | null>(null);
  const [dirty, setDirty] = useState<boolean>(false);

  const selectedProfile = draft.profiles.find((p) => p.id === selectedId) ?? draft.profiles[0];

  const patchProfile = (id: string, patch: Partial<StudioProfile>) => {
    setDraft((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
    setDirty(true);
  };

  const addFromTemplate = () => {
    const allTemplates = [...VENDOR_TEMPLATES, ...COMFY_VENDOR_TEMPLATES];
    const tpl = allTemplates.find((v) => v.key === vendorPick) ?? VENDOR_TEMPLATES[0];
    const newId = `${tpl.key}-${Date.now().toString(36).slice(-4)}`;
    const nextProfile: StudioProfile = { id: newId, ...tpl.profile };
    setDraft((prev) => ({
      ...prev,
      profiles: [...prev.profiles, nextProfile],
    }));
    setSelectedId(newId);
    setKeyInput('');
    setProfileTestRes(null);
    setDirty(true);
    if (nextProfile.backend === 'comfyui') {
      void onProbeComfy(nextProfile.comfyUrl || 'http://127.0.0.1:8188');
    }
  };

  const removeProfile = (id: string) => {
    if (draft.profiles.length <= 1) return;
    const remaining = draft.profiles.filter((p) => p.id !== id);
    const nextActive = draft.activeProfileId === id ? remaining[0].id : draft.activeProfileId;
    setDraft((prev) => ({
      ...prev,
      activeProfileId: nextActive,
      profiles: remaining,
    }));
    setSelectedId(remaining[0].id);
    setDirty(true);
  };

  const handleSaveAll = async () => {
    await onSaveSettings(draft);
    setDirty(false);
  };

  return (
    <div className="cw-stack">
      {/* 顶部保存条 */}
      <div className="cw-banner" style={{ position: 'sticky', top: 0, zIndex: 20, backdropFilter: 'blur(10px)' }}>
        <span style={{ fontSize: 12.5 }}>
          {dirty ? '档案设置已修改，点击右侧保存生效。' : '多档案隔离管理，每个档案的 API Key 独立保存在本地密钥文件，不进入 config.json。'}
        </span>
        <button type="button" className="cw-btn is-primary is-sm" disabled={saving || !dirty} onClick={() => void handleSaveAll()}>
          <Save size={13} /> {saving ? '保存中…' : '保存档案设置'}
        </button>
      </div>

      {/* 档案选择与按模板新增 */}
      <section className="cw-card cw-stack-sm" style={{ gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div className="cw-chips">
            {draft.profiles.map((p) => {
              const isSelected = selectedProfile?.id === p.id;
              const isActive = draft.activeProfileId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`cw-chip${isSelected ? ' is-active' : ''}`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  onClick={() => {
                    setSelectedId(p.id);
                    setKeyInput('');
                    setProfileTestRes(null);
                  }}
                >
                  <span>{p.name}</span>
                  {isActive && <span className="cw-pill tone-ok" style={{ padding: '0 5px', fontSize: 10 }}>当前</span>}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <select
              className="cw-input"
              style={{ width: 250 }}
              value={vendorPick}
              onChange={(e) => setVendorPick(e.target.value)}
            >
              <optgroup label="本地 ComfyUI（免费离线 · 五大主力 + 自定义）">
                {COMFY_VENDOR_TEMPLATES.map((v) => (
                  <option key={v.key} value={v.key}>{v.label}</option>
                ))}
              </optgroup>
              <optgroup label="云端多协议 API">
                {VENDOR_TEMPLATES.map((v) => (
                  <option key={v.key} value={v.key}>{v.label}</option>
                ))}
              </optgroup>
            </select>
            <button type="button" className="cw-btn is-sm" onClick={addFromTemplate}>
              <Plus size={13} /> 新建档案
            </button>
          </div>
        </div>

        {selectedProfile && (
          <div className="cw-stack-sm" style={{ gap: 11, paddingTop: 10, borderTop: '1px dashed var(--cw-border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <b>{selectedProfile.name}</b>
                <span className="cw-tag">{selectedProfile.backend === 'comfyui' ? '本地 ComfyUI' : '云端'}</span>
                <span className="cw-tag">{selectedProfile.id}</span>
                {draft.activeProfileId === selectedProfile.id ? (
                  <span className="cw-pill tone-ok">当前生效档案</span>
                ) : (
                  <button
                    type="button"
                    className="cw-btn is-ghost is-sm"
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, activeProfileId: selectedProfile.id }));
                      setDirty(true);
                    }}
                  >
                    <Check size={12} /> 设为当前生效
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="cw-btn is-sm"
                  disabled={testingProfile || dirty}
                  title={dirty ? '请先保存修改后再测试连接' : '发一张极简测试图验证接口与 Key 是否通畅'}
                  onClick={async () => {
                    setTestingProfile(true);
                    setProfileTestRes(null);
                    try {
                      const r = await onTestProfile(selectedProfile.id);
                      setProfileTestRes(r);
                    } finally {
                      setTestingProfile(false);
                    }
                  }}
                >
                  <Plug size={12} /> {testingProfile ? '测试中…' : selectedProfile.backend === 'comfyui' ? '测试本地连接' : '测试云端连接'}
                </button>
                {draft.profiles.length > 1 && (
                  <button type="button" className="cw-btn is-danger is-sm" onClick={() => removeProfile(selectedProfile.id)}>
                    <Trash2 size={12} /> 删除档案
                  </button>
                )}
              </div>
            </div>

            {profileTestRes && (
              <div
                style={{
                  fontSize: 12,
                  padding: '8px 10px',
                  borderRadius: 'var(--cw-radius-sm)',
                  border: `1px solid ${profileTestRes.ok ? 'var(--cw-sage)' : 'var(--cw-rose)'}`,
                  color: profileTestRes.ok ? 'var(--cw-sage)' : 'var(--cw-rose)',
                }}
              >
                {profileTestRes.detail}
              </div>
            )}

            {selectedProfile.backend === 'comfyui' ? (
              <ComfyProfileEditor
                profile={selectedProfile}
                probe={comfyProbe}
                probing={comfyProbing}
                starting={comfyStarting}
                workflows={comfyWorkflows}
                onPatch={(patch) => patchProfile(selectedProfile.id, patch)}
                onProbe={onProbeComfy}
                onFreeVram={onFreeComfy}
                onImportWorkflow={onImportWorkflow}
                onDeleteWorkflow={onDeleteWorkflow}
                onPickWorkflowFile={onPickWorkflowFile}
              />
            ) : (
            <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>档案显示名</span>
                <input
                  type="text"
                  className="cw-input"
                  value={selectedProfile.name}
                  onChange={(e) => patchProfile(selectedProfile.id, { name: e.target.value })}
                />
              </label>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>接口地址（支持短名 ark/openai/gemini/bailian 或完整 URL）</span>
                <input
                  type="text"
                  className="cw-input"
                  placeholder="https://ark.cn-beijing.volces.com/api/v3"
                  value={selectedProfile.endpoint}
                  onChange={(e) => patchProfile(selectedProfile.id, { endpoint: e.target.value })}
                />
              </label>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>模型名（Model）</span>
                <input
                  type="text"
                  className="cw-input"
                  placeholder="如 doubao-seedream-4-0-250828 / gpt-image-1"
                  value={selectedProfile.model}
                  onChange={(e) => patchProfile(selectedProfile.id, { model: e.target.value })}
                />
              </label>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10 }}>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>请求体协议风格</span>
                <select
                  className="cw-input"
                  value={selectedProfile.requestStyle}
                  onChange={(e) => patchProfile(selectedProfile.id, { requestStyle: e.target.value as CloudRequestStyle })}
                >
                  {REQUEST_STYLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>参考图发送方式</span>
                <select
                  className="cw-input"
                  value={selectedProfile.refMode}
                  onChange={(e) => patchProfile(selectedProfile.id, { refMode: e.target.value as CloudRefMode })}
                >
                  {REF_MODE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>默认出图尺寸</span>
                <SizePickerInput
                  value={selectedProfile.size}
                  onChange={(nextSize) => patchProfile(selectedProfile.id, { size: nextSize })}
                />
              </label>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>最多参考图张数</span>
                <input
                  type="number"
                  className="cw-input"
                  min={0}
                  max={12}
                  value={selectedProfile.maxRefs}
                  onChange={(e) => patchProfile(selectedProfile.id, { maxRefs: Math.max(0, Math.min(12, Number(e.target.value) || 0)) })}
                />
              </label>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>超时（秒）</span>
                <input
                  type="number"
                  className="cw-input"
                  min={15}
                  max={300}
                  value={selectedProfile.timeoutSec}
                  onChange={(e) => patchProfile(selectedProfile.id, { timeoutSec: Math.max(15, Math.min(300, Number(e.target.value) || 120)) })}
                />
              </label>
            </div>

            {/* 独立 API Key 与自定义环境变量名 */}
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
                <KeyRound size={14} />
                <span style={{ fontSize: 12, fontWeight: 600 }}>此档案 API Key：</span>
                <span className={`cw-pill ${profileKeyStatuses?.[selectedProfile.id]?.source && profileKeyStatuses[selectedProfile.id].source !== 'none' ? 'tone-ok' : ''}`}>
                  {profileKeyStatuses?.[selectedProfile.id]?.label
                    || (profileKeyMasks[selectedProfile.id]
                      ? `已存本地密钥（${profileKeyMasks[selectedProfile.id]}）`
                      : `未保存（回退读取环境变量 ${selectedProfile.apiKeyEnv || 'STUDIO_IMGGEN_API_KEY / IMGGEN_API_KEY'}）`)}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="password"
                  className="cw-input"
                  style={{ flex: 1, minWidth: 210 }}
                  placeholder="直接输入本地 API Key（优先于环境变量；留空点保存可清空本地 Key）"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                />
                <button
                  type="button"
                  className="cw-btn is-sm"
                  onClick={async () => {
                    await onSaveKey(selectedProfile.id, keyInput);
                    setKeyInput('');
                  }}
                >
                  单独保存 Key
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: 'var(--cw-ink-2)' }}>回退环境变量名（可自定义）：</span>
                <input
                  type="text"
                  className="cw-input"
                  style={{ width: 230 }}
                  placeholder="如 ARK_API_KEY / OPENAI_API_KEY"
                  value={selectedProfile.apiKeyEnv ?? ''}
                  onChange={(e) =>
                    patchProfile(selectedProfile.id, {
                      apiKeyEnv: e.target.value.replace(/[^A-Za-z0-9_]/g, '').slice(0, 64),
                    })
                  }
                />
                <span className="cw-time">留空则依次兜底读 STUDIO_IMGGEN_API_KEY → IMGGEN_API_KEY（修改后需点上方「保存档案设置」）</span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>
                  {selectedProfile.requestStyle === 'template'
                    ? '自定义 JSON 请求模板（支持 {{prompt}} {{size}} {{n}} {{model}} {{refs_json}}）'
                    : '额外 JSON 请求参数（可选，会合并进请求体）'}
                </span>
                <textarea
                  className="cw-input"
                  rows={3}
                  placeholder='如 {"quality":"high"}'
                  value={selectedProfile.extraBody}
                  onChange={(e) => patchProfile(selectedProfile.id, { extraBody: e.target.value })}
                />
              </label>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>额外自定义请求头 JSON（可选）</span>
                <textarea
                  className="cw-input"
                  rows={3}
                  placeholder='如 {"X-Custom-Source":"chaomuwen"}'
                  value={selectedProfile.extraHeaders}
                  onChange={(e) => patchProfile(selectedProfile.id, { extraHeaders: e.target.value })}
                />
              </label>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={selectedProfile.watermark}
                onChange={(e) => patchProfile(selectedProfile.id, { watermark: e.target.checked })}
              />
              <span>保留服务商自带水印（默认关闭 watermark: false，避免火山 Seedream 自动加水印）</span>
            </label>
            </>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

/** 独立子页签：出图行为、相册保存目录与可选 QQ 发送通道。 */
export function ImggenDeliveryTab({
  petName = '猫猫',
  defaultGalleryDir = '',
  settings,
  onebotTokenMask,
  saving,
  onPickDirectory,
  onSaveSettings,
  onSaveOnebotToken,
  onTestQq,
  onCheckSessionBlobs,
  onStripSessionBlobs,
  confirmAction,
}: {
  petName?: string;
  defaultGalleryDir?: string;
  settings: StudioImggenSettings;
  onebotTokenMask: string;
  saving: boolean;
  onPickDirectory?: (title: string, currentPath?: string) => Promise<string | null>;
  onSaveSettings: (next: StudioImggenSettings) => Promise<void>;
  onSaveOnebotToken: (token: string) => Promise<void>;
  onTestQq: () => Promise<{ ok: boolean; detail: string }>;
  onCheckSessionBlobs?: () => Promise<StudioSessionBlobsStatus>;
  onStripSessionBlobs?: (keepRecent: number) => Promise<StudioSessionBlobsStripResult>;
  confirmAction?: (opts: { title: string; body: string; danger?: boolean }) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<StudioImggenSettings>(settings);
  const [tokenInput, setTokenInput] = useState<string>('');
  const [testingQq, setTestingQq] = useState<boolean>(false);
  const [qqTestRes, setQqTestRes] = useState<{ ok: boolean; detail: string } | null>(null);
  const [dirty, setDirty] = useState<boolean>(false);
  const [blobStatus, setBlobStatus] = useState<StudioSessionBlobsStatus | null>(null);
  const [checkingBlobs, setCheckingBlobs] = useState<boolean>(false);
  const [strippingBlobs, setStrippingBlobs] = useState<boolean>(false);
  const [stripNote, setStripNote] = useState<{ ok: boolean; text: string } | null>(null);

  const refreshBlobStatus = useCallback(async () => {
    if (!onCheckSessionBlobs) return;
    setCheckingBlobs(true);
    try {
      const st = await onCheckSessionBlobs();
      setBlobStatus(st);
    } catch {
      // 读取异常静默跳过
    } finally {
      setCheckingBlobs(false);
    }
  }, [onCheckSessionBlobs]);

  useEffect(() => {
    void refreshBlobStatus();
  }, [refreshBlobStatus]);

  const handleStripBlobs = async (keepRecent: number) => {
    if (!onStripSessionBlobs || !blobStatus?.available) return;
    const modeLabel = keepRecent > 0 ? `保留最近 ${keepRecent} 条含图消息，移出更早的图片引用` : '移出当前会话中的全部历史图片引用';
    const ok = confirmAction
      ? await confirmAction({
          title: '移出当前会话历史图片附件引用？',
          body: `将${modeLabel}。\n\n• 不会删除任何对话文字、记忆、相册或原图文件；\n• 操作前会自动备份原 session-main.jsonl；\n• 清理完成后请重启一次桌宠使其生效。`,
          danger: keepRecent === 0,
        })
      : window.confirm(`确认${modeLabel}吗？清理后请重启一次桌宠生效（原图与记忆均保留）。`);
    if (!ok) return;
    setStrippingBlobs(true);
    setStripNote(null);
    try {
      const res = await onStripSessionBlobs(keepRecent);
      setBlobStatus(res.status);
      if (res.removedBlobs > 0) {
        setStripNote({
          ok: true,
          text: `已安全移出 ${res.removedBlobs} 张图片附件引用（保留 ${res.keptBlobs} 张），备份文件：${res.backupFile}。请重启一次桌宠让清理后的上下文立即生效！`,
        });
      } else {
        setStripNote({ ok: true, text: '当前没有需要移出的历史图片附件引用。' });
      }
    } catch (err) {
      setStripNote({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setStrippingBlobs(false);
    }
  };

  const handleSaveAll = async () => {
    await onSaveSettings(draft);
    setDirty(false);
  };

  return (
    <div className="cw-stack">
      <div className="cw-banner" style={{ position: 'sticky', top: 0, zIndex: 20, backdropFilter: 'blur(10px)' }}>
        <span style={{ fontSize: 12.5 }}>
          {dirty ? '出图行为或 QQ 通道已修改，点击右侧保存生效。' : '统一管理生图存盘目录、是否先返图给角色审看与发送，以及可选的 QQ 发送通道。'}
        </span>
        <button type="button" className="cw-btn is-primary is-sm" disabled={saving || !dirty} onClick={() => void handleSaveAll()}>
          <Save size={13} /> {saving ? '保存中…' : '保存设置'}
        </button>
      </div>

      {/* 全局出图行为 */}
      <section className="cw-card cw-stack-sm" style={{ gap: 8 }}>
        <h3 className="cw-card-title" style={{ marginBottom: 2 }}>出图行为与相册存储</h3>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={draft.returnBlobToSession}
            onChange={(e) => {
              setDraft((prev) => ({ ...prev, returnBlobToSession: e.target.checked }));
              setDirty(true);
            }}
          />
          <span>画完把成图返给{petName}自己审看，并允许她满意后通过 pet_say 发到本地聊天页或重画（推荐开启；会耗少量看图 token）</span>
        </label>

        {draft.returnBlobToSession && (
          <div
            className="cw-stack-sm"
            style={{
              marginLeft: 20,
              padding: '8px 10px',
              borderRadius: 'var(--cw-radius-sm)',
              background: 'var(--cw-surface-muted)',
              border: '1px solid var(--cw-border)',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={draft.compressSessionBlob !== false}
                  onChange={(e) => {
                    setDraft((prev) => ({ ...prev, compressSessionBlob: e.target.checked }));
                    setDirty(true);
                  }}
                />
                <span>进对话上下文前先压缩预览图（强烈推荐；桌宠发给主人看仍自动走无损高清原图）</span>
              </label>
              {draft.compressSessionBlob !== false && (
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
                  <span style={{ color: 'var(--cw-ink-3)' }}>预览长边：</span>
                  <select
                    className="cw-input"
                    style={{ width: 155 }}
                    value={String(draft.sessionBlobMaxEdge || 960)}
                    onChange={(e) => {
                      setDraft((prev) => ({ ...prev, sessionBlobMaxEdge: Number(e.target.value) || 960 }));
                      setDirty(true);
                    }}
                  >
                    <option value="768">768px（超轻防卡）</option>
                    <option value="960">960px（均衡推荐）</option>
                    <option value="1280">1280px（较清晰）</option>
                  </select>
                </label>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 11.5, color: 'var(--cw-ink-3)' }}>
              <AlertTriangle size={13} style={{ color: 'var(--cw-amber)', flexShrink: 0, marginTop: 1 }} />
              <span>
                本地无损 PNG 单张常达 1~2 MB，长会话累积 20~30 张原图会导致每轮对话请求体暴涨卡死。
                开启双通道压缩后，进模型上下文审看的仅约 60~100 KB 轻巧图，而桌宠聊天发给主人看、历史相册与发 QQ 均完整保留无损原图。
              </span>
            </div>
          </div>
        )}

        {/* 当前主会话图片附件引用体检与一键移出上下文 */}
        {onCheckSessionBlobs && (
          <div
            className="cw-stack-sm"
            style={{
              padding: '9px 11px',
              borderRadius: 'var(--cw-radius-sm)',
              background: blobStatus?.warning ? 'var(--cw-amber-soft)' : 'var(--cw-surface-muted)',
              border: blobStatus?.warning ? '1px solid color-mix(in srgb, var(--cw-amber) 55%, var(--cw-border))' : '1px solid var(--cw-border)',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>当前会话图片附件瘦身：</span>
                {blobStatus === null ? (
                  <span className="cw-time">正在扫描主会话附件…</span>
                ) : !blobStatus.available ? (
                  <span className="cw-time">未检测到宿主主会话文件（session-main.jsonl）</span>
                ) : (
                  <>
                    <span>
                      上下文共挂着 <b>{blobStatus.totalBlobs}</b> 张图片引用
                      {blobStatus.totalBlobs > 0 && (blobStatus.sizedBlobs ?? 0) > 0 && (
                        <>
                          ，总计约 <b>{formatBlobBytes(blobStatus.totalBytes ?? 0)}</b>
                          {(blobStatus.sizedBlobs ?? 0) < blobStatus.totalBlobs && (
                            <span className="cw-time">（已统计 {blobStatus.sizedBlobs}/{blobStatus.totalBlobs} 张）</span>
                          )}
                        </>
                      )}
                      {blobStatus.totalBlobs > 0 && (
                        <span className="cw-time">
                          （工坊生图 {blobStatus.studioBlobs}
                          {(blobStatus.studioBytes ?? 0) > 0 ? ` · ${formatBlobBytes(blobStatus.studioBytes ?? 0)}` : ''}
                          {' · '}其他来源 {blobStatus.otherBlobs}
                          {(blobStatus.otherBytes ?? 0) > 0 ? ` · ${formatBlobBytes(blobStatus.otherBytes ?? 0)}` : ''}）
                        </span>
                      )}
                    </span>
                    {blobStatus.warning && (
                      <span className="cw-pill tone-accent" style={{ fontSize: 11 }}>
                        {(blobStatus.totalBytes ?? 0) >= 8 * 1024 * 1024 ? '体积偏大，建议清理防卡死' : '偏多，建议清理防卡死'}
                      </span>
                    )}
                  </>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="cw-btn is-sm is-ghost"
                  disabled={checkingBlobs || strippingBlobs}
                  onClick={() => void refreshBlobStatus()}
                  title="重新扫描当前主会话的图片附件数量"
                >
                  <RefreshCw size={12} /> 刷新
                </button>
                {blobStatus?.available && onStripSessionBlobs && (
                  <>
                    <button
                      type="button"
                      className="cw-btn is-sm"
                      disabled={strippingBlobs || blobStatus.blobLines <= 2}
                      onClick={() => void handleStripBlobs(2)}
                      title="仅保留最近 2 条含图消息，把更早的历史图片引用移出上下文请求"
                    >
                      保留最近 2 张
                    </button>
                    <button
                      type="button"
                      className="cw-btn is-sm"
                      disabled={strippingBlobs || blobStatus.totalBlobs === 0}
                      onClick={() => void handleStripBlobs(0)}
                      title="一键将所有历史图片附件引用移出当前会话上下文（保留文字、记忆、相册与原图，重启桌宠生效）"
                    >
                      <Trash2 size={12} /> {strippingBlobs ? '处理中…' : '一键移出全部图片引用'}
                    </button>
                  </>
                )}
              </div>
            </div>
            <div className="cw-time">
              仅移出会话上下文里的图片二进制引用（保留对话正文、记忆与相册原图，并自动生成备份）；清理后需<b>重启一次桌宠</b>生效。
            </div>
            {stripNote && (
              <div className={`cw-banner ${stripNote.ok ? 'is-ok' : 'is-error'}`} style={{ fontSize: 12 }}>
                {stripNote.text}
              </div>
            )}
          </div>
        )}
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={draft.autoWearFromWardrobe}
            onChange={(e) => {
              setDraft((prev) => ({ ...prev, autoWearFromWardrobe: e.target.checked }));
              setDirty(true);
            }}
          />
          <span>未指定服饰时，优先自动沿用内置衣柜「此刻穿着」的服装与参考图（推荐开启）</span>
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={draft.redrawDiscipline}
            onChange={(e) => {
              setDraft((prev) => ({ ...prev, redrawDiscipline: e.target.checked }));
              setDirty(true);
            }}
          />
          <span>云端参考图启用「只取长相与款式、构图姿势按文字重画」纪律词（防复读三视图站姿）</span>
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={draft.compressRefs !== false}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, compressRefs: e.target.checked }));
                setDirty(true);
              }}
            />
            <span>云端发图前自动轻压大参考图（仅压缩内存发送副本，本地原图不动；大幅提速并防 Cloudflare 524 超时）</span>
          </label>
          {draft.compressRefs !== false && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
              <span style={{ color: 'var(--cw-ink-3)' }}>长边上限：</span>
              <select
                className="cw-input"
                style={{ width: 145 }}
                value={String(draft.compressRefMaxEdge || 1280)}
                onChange={(e) => {
                  setDraft((prev) => ({ ...prev, compressRefMaxEdge: Number(e.target.value) || 1280 }));
                  setDirty(true);
                }}
              >
                <option value="1024">1024px（最快）</option>
                <option value="1280">1280px（推荐）</option>
                <option value="1536">1536px（高清）</option>
                <option value="2048">2048px（原尺寸级）</option>
              </select>
            </label>
          )}
        </div>

        <div className="cw-stack-sm" style={{ gap: 6, marginTop: 4, paddingTop: 8, borderTop: '1px dashed var(--cw-border)' }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>自定义参考图库 · 伴侣查询返回配置（与衣柜同款，按需省上下文 token）</span>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={draft.refListIncludeTags !== false}
                onChange={(e) => {
                  setDraft((prev) => ({ ...prev, refListIncludeTags: e.target.checked }));
                  setDirty(true);
                }}
              />
              <span>列表返回用途与标签</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={draft.refListIncludeDesc === true}
                onChange={(e) => {
                  setDraft((prev) => ({ ...prev, refListIncludeDesc: e.target.checked }));
                  setDirty(true);
                }}
              />
              <span>列表附带详细描述预览</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
              <span style={{ color: 'var(--cw-ink-3)' }}>列表条数上限：</span>
              <input
                type="number"
                min={1}
                max={50}
                className="cw-input"
                style={{ width: 72 }}
                value={draft.refListLimit ?? 20}
                onChange={(e) => {
                  const v = Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 20)));
                  setDraft((prev) => ({ ...prev, refListLimit: v }));
                  setDirty(true);
                }}
              />
            </label>
          </div>
        </div>

        <div className="cw-stack-sm" style={{ gap: 5, marginTop: 4, paddingTop: 8, borderTop: '1px dashed var(--cw-border)' }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>相册图片保存文件夹（留空默认存工坊目录，切换后历史旧图仍正常显示）</span>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="cw-input"
              style={{ flex: 1, minWidth: 240 }}
              placeholder={defaultGalleryDir ? `默认：${defaultGalleryDir}` : '留空则保存在默认工坊相册目录'}
              value={draft.galleryDir || ''}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, galleryDir: e.target.value }));
                setDirty(true);
              }}
            />
            {onPickDirectory && (
              <button
                type="button"
                className="cw-btn is-sm"
                onClick={async () => {
                  const picked = await onPickDirectory('选择生图相册保存文件夹', draft.galleryDir || defaultGalleryDir || undefined);
                  if (picked) {
                    setDraft((prev) => ({ ...prev, galleryDir: picked }));
                    setDirty(true);
                  }
                }}
              >
                <FolderOpen size={13} /> 选择文件夹
              </button>
            )}
            {draft.galleryDir && (
              <button
                type="button"
                className="cw-btn is-ghost is-sm"
                onClick={() => {
                  setDraft((prev) => ({ ...prev, galleryDir: '' }));
                  setDirty(true);
                }}
              >
                恢复默认
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 异步出图、本地 ComfyUI 队列与显存策略 */}
      <section className="cw-card cw-stack-sm" style={{ gap: 8 }}>
        <h3 className="cw-card-title" style={{ marginBottom: 2 }}>异步出图、本地队列与显存策略</h3>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={draft.cloudAsyncTool !== false}
            onChange={(e) => {
              setDraft((prev) => ({ ...prev, cloudAsyncTool: e.target.checked }));
              setDirty(true);
            }}
          />
          <span>{petName}调用云端生图时默认后台异步执行（秒返不阻塞聊天，成图或上游报错后均会通过事件主动通知她；关闭则同步等待）</span>
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={draft.comfyAsyncTool !== false}
            onChange={(e) => {
              setDraft((prev) => ({ ...prev, comfyAsyncTool: e.target.checked }));
              setDirty(true);
            }}
          />
          <span>{petName}调用本地 ComfyUI 画图时默认后台排队（秒返不卡聊天，画完通过事件通知她审图；关闭则同步等待画完）</span>
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={draft.comfyFreeBeforeArchSwitch !== false}
            onChange={(e) => {
              setDraft((prev) => ({ ...prev, comfyFreeBeforeArchSwitch: e.target.checked }));
              setDirty(true);
            }}
          />
          <span>切换本地架构（如 MOSS ↔ Qwen-Image ↔ Krea2）前，自动温和调用 POST /free 卸载旧模型释放显存（推荐开启，不动你的 ComfyUI 进程）</span>
        </label>
        <div className="cw-stack-sm" style={{ gap: 6, padding: '8px 10px', borderRadius: 'var(--cw-radius-sm)', background: 'var(--cw-surface-muted)', border: '1px solid var(--cw-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>空闲自动卸载模型与释放显存 / 虚拟内存（分钟）</span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <input
                type="number"
                className="cw-input"
                min={0}
                max={1440}
                step={1}
                style={{ width: 88 }}
                value={draft.comfyIdleFreeMinutes ?? 0}
                onChange={(e) => {
                  const raw = Number(e.target.value);
                  const next = Number.isFinite(raw) ? Math.max(0, Math.min(1440, Math.round(raw))) : 0;
                  setDraft((prev) => ({ ...prev, comfyIdleFreeMinutes: next }));
                  setDirty(true);
                }}
              />
              {[0, 5, 10, 15, 30].map((min) => {
                const active = (draft.comfyIdleFreeMinutes ?? 0) === min;
                return (
                  <button
                    key={min}
                    type="button"
                    className={`cw-btn is-sm${active ? ' is-primary' : ' is-ghost'}`}
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, comfyIdleFreeMinutes: min }));
                      setDirty(true);
                    }}
                  >
                    {min === 0 ? '关闭' : `${min} 分钟`}
                  </button>
                );
              })}
            </div>
          </div>
          <span className="cw-time">
            设为大于 0 时，本地生图队列清空并空闲满设定时长后，会先检测 ComfyUI 队列是否完全空闲（绝不打断其他实例或手动出图），确认空闲后自动发送 POST /free 卸载模型、释放显存与系统/虚拟内存。
          </span>
        </div>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={draft.comfyAutoStart === true}
            onChange={(e) => {
              setDraft((prev) => ({ ...prev, comfyAutoStart: e.target.checked }));
              setDirty(true);
            }}
          />
          <span>本地生图时自动启动 ComfyUI（{petName}画图和工坊试画都生效，仅在本机拒绝连接时启动）</span>
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={draft.comfyRestartOnArchSwitch === true}
            onChange={(e) => {
              setDraft((prev) => ({ ...prev, comfyRestartOnArchSwitch: e.target.checked }));
              setDirty(true);
            }}
          />
          <span>高级：跨架构切换时按下方启动命令自动重启 ComfyUI（彻底清理 12GB/16GB 显存碎片；默认关闭，留空命令不生效）</span>
        </label>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>ComfyUI 启动命令（含 python.exe 与 main.py 完整路径）</span>
            <input
              type="text"
              className="cw-input"
              placeholder='如 "D:\ComfyUI\venv\Scripts\python.exe" "D:\ComfyUI\main.py" --listen 127.0.0.1 --port 8188'
              value={draft.comfyLaunchCommand || ''}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, comfyLaunchCommand: e.target.value }));
                setDirty(true);
              }}
            />
            <span className="cw-time">只填写你信任的本机命令。保存后可在「试画工坊」或「模型档案」点击「启动 ComfyUI」，无需开启跨架构重启。</span>
        </label>
      </section>

      {/* 可选 QQ 发送通道 */}
      <section className="cw-card cw-stack-sm" style={{ gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <h3 className="cw-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 0 }}>
            <MessageSquare size={14} /> 可选 QQ 发送通道
          </h3>
          {draft.qq.mode === 'onebot' && (
            <button
              type="button"
              className="cw-btn is-sm"
              disabled={testingQq || dirty}
              onClick={async () => {
                setTestingQq(true);
                setQqTestRes(null);
                try {
                  setQqTestRes(await onTestQq());
                } finally {
                  setTestingQq(false);
                }
              }}
            >
              <Plug size={12} /> {testingQq ? '检测中…' : '测试 OneBot 连通性'}
            </button>
          )}
        </div>

        {qqTestRes && (
          <div
            style={{
              fontSize: 12,
              padding: '8px 10px',
              borderRadius: 'var(--cw-radius-sm)',
              border: `1px solid ${qqTestRes.ok ? 'var(--cw-sage)' : 'var(--cw-rose)'}`,
              color: qqTestRes.ok ? 'var(--cw-sage)' : 'var(--cw-rose)',
            }}
          >
            {qqTestRes.detail}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
          <label className="cw-stack-sm" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>QQ 发送模式</span>
            <select
              className="cw-input"
              value={draft.qq.mode}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, qq: { ...prev.qq, mode: e.target.value as QqSendMode } }));
                setDirty(true);
              }}
            >
              <option value="off">关闭（仅存工坊相册）</option>
              <option value="onebot">OneBot v11 HTTP 直发（SnowLuma / NapCat）</option>
              <option value="mirror">镜像复制到 QQ 图库（返回 [图片:文件名]）</option>
            </select>
          </label>

          {draft.qq.mode !== 'off' && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, alignSelf: 'end', paddingBottom: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={draft.qq.autoSend}
                onChange={(e) => {
                  setDraft((prev) => ({ ...prev, qq: { ...prev.qq, autoSend: e.target.checked } }));
                  setDirty(true);
                }}
              />
              <span>角色画完图自动发往 QQ（关闭则仅在显式 send=true 时发送）</span>
            </label>
          )}
        </div>

        {draft.qq.mode === 'mirror' && (
          <label className="cw-stack-sm" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>QQ 插件图片目录路径</span>
            <input
              type="text"
              className="cw-input"
              placeholder="如 <Coopanion实例目录>\data\home\companion\images"
              value={draft.qq.qqImageDir}
              onChange={(e) => {
                setDraft((prev) => ({ ...prev, qq: { ...prev.qq, qqImageDir: e.target.value } }));
                setDirty(true);
              }}
            />
          </label>
        )}

        {draft.qq.mode === 'onebot' && (
          <div className="cw-stack-sm" style={{ gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>默认发送目标</span>
                <input
                  type="text"
                  className="cw-input"
                  placeholder="private:QQ号 或 group:群号"
                  value={draft.qq.defaultTarget}
                  onChange={(e) => {
                    setDraft((prev) => ({ ...prev, qq: { ...prev.qq, defaultTarget: e.target.value } }));
                    setDirty(true);
                  }}
                />
              </label>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>OneBot HTTP 地址</span>
                <input
                  type="text"
                  className="cw-input"
                  placeholder="http://127.0.0.1:3000"
                  value={draft.qq.onebotUrl}
                  onChange={(e) => {
                    setDraft((prev) => ({ ...prev, qq: { ...prev.qq, onebotUrl: e.target.value } }));
                    setDirty(true);
                  }}
                />
              </label>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>SnowLuma 配置目录（可选自动发现端口/Token）</span>
                <input
                  type="text"
                  className="cw-input"
                  placeholder="留空则使用上方 HTTP 地址与 Token"
                  value={draft.qq.snowlumaConfigDir}
                  onChange={(e) => {
                    setDraft((prev) => ({ ...prev, qq: { ...prev.qq, snowlumaConfigDir: e.target.value } }));
                    setDirty(true);
                  }}
                />
              </label>
            </div>
            <div
              style={{
                padding: '9px 11px',
                borderRadius: 'var(--cw-radius-sm)',
                background: 'var(--cw-surface-muted)',
                border: '1px solid var(--cw-border)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <KeyRound size={13} />
              <span style={{ fontSize: 12, fontWeight: 600 }}>OneBot Token：</span>
              <span className="cw-tag">{onebotTokenMask || '未保存'}</span>
              <input
                type="password"
                className="cw-input"
                style={{ flex: 1, minWidth: 180 }}
                placeholder="输入 OneBot accessToken"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
              />
              <button
                type="button"
                className="cw-btn is-sm"
                onClick={async () => {
                  await onSaveOnebotToken(tokenInput);
                  setTokenInput('');
                }}
              >
                保存 Token
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

const PRESET_TABS: ReadonlyArray<{ id: PresetGroup; label: string }> = [
  { id: 'situations', label: '情境' },
  { id: 'expressions', label: '神态' },
  { id: 'poses', label: '动作' },
  { id: 'shots', label: '镜头' },
  { id: 'lights', label: '光线' },
];

interface LoraCatalogRow {
  file: string;
  trigger: string;
  strength: string;
  note: string;
}

function catalogToRows(catalog: StudioLoraCatalog): LoraCatalogRow[] {
  return Object.entries(catalog).map(([file, entry]) => ({
    file,
    trigger: entry.trigger ?? '',
    strength: entry.strength !== undefined ? String(entry.strength) : '',
    note: entry.note ?? '',
  }));
}

export function ImggenPresetsTab({
  presets,
  loraCatalog,
  comfyProbe,
  comfyProbing,
  saving,
  onSavePresets,
  onResetPresets,
  onSaveLoraCatalog,
  onProbeComfy,
}: {
  presets: StudioPresets;
  loraCatalog: StudioLoraCatalog;
  comfyProbe: ComfyProbeResult | null;
  comfyProbing: boolean;
  saving: boolean;
  onSavePresets: (next: StudioPresets) => Promise<void>;
  onResetPresets: () => Promise<void>;
  onSaveLoraCatalog: (next: StudioLoraCatalog) => Promise<void>;
  onProbeComfy: () => Promise<unknown>;
}) {
  const [draft, setDraft] = useState<StudioPresets>(presets);
  const [group, setGroup] = useState<PresetGroup>('situations');
  const [dirty, setDirty] = useState<boolean>(false);

  const [loraRows, setLoraRows] = useState<LoraCatalogRow[]>(() => catalogToRows(loraCatalog));
  const [loraDirty, setLoraDirty] = useState<boolean>(false);

  useEffect(() => {
    setLoraRows(catalogToRows(loraCatalog));
    setLoraDirty(false);
  }, [loraCatalog]);

  const autoDetectedLoras = Object.entries(comfyProbe?.loraMeta ?? {}).filter(
    ([, meta]) => meta.source === 'auto' && Boolean(meta.trigger),
  );

  const updateLoraRow = (idx: number, patch: Partial<LoraCatalogRow>) => {
    setLoraRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
    setLoraDirty(true);
  };

  const addLoraRow = (presetFile = '') => {
    const meta = presetFile ? comfyProbe?.loraMeta?.[presetFile] : undefined;
    setLoraRows((prev) => [
      ...prev,
      {
        file: presetFile,
        trigger: meta?.trigger ?? '',
        strength: meta?.strength !== undefined ? String(meta.strength) : '0.75',
        note: meta?.note ?? '',
      },
    ]);
    setLoraDirty(true);
  };

  const removeLoraRow = (idx: number) => {
    setLoraRows((prev) => prev.filter((_, i) => i !== idx));
    setLoraDirty(true);
  };

  const handleCommitLoraCatalog = async () => {
    const next: StudioLoraCatalog = {};
    for (const row of loraRows) {
      const file = row.file.trim();
      if (!file) continue;
      const trigger = row.trigger.trim();
      const note = row.note.trim();
      const parsedStrength = row.strength.trim() ? Number(row.strength.trim()) : undefined;
      const strength = parsedStrength !== undefined && Number.isFinite(parsedStrength) ? parsedStrength : undefined;
      if (!trigger && !note && strength === undefined) continue;
      next[file] = {
        ...(trigger ? { trigger } : {}),
        ...(strength !== undefined ? { strength } : {}),
        ...(note ? { note } : {}),
      };
    }
    await onSaveLoraCatalog(next);
    setLoraDirty(false);
  };

  const items = draft[group] ?? [];

  const updateItem = (idx: number, patch: Partial<StudioPresetItem>) => {
    setDraft((prev) => ({
      ...prev,
      [group]: prev[group].map((it, i) => (i === idx ? { ...it, ...patch } : it)),
    }));
    setDirty(true);
  };

  const addItem = () => {
    const id = `kw-${Date.now().toString(36).slice(-4)}`;
    const nextItem: StudioPresetItem = group === 'situations'
      ? { id, name: '新情境', scene: '', outfit: '', light: '', desc: '' }
      : { id, name: '新关键词', text: '' };
    setDraft((prev) => ({ ...prev, [group]: [...prev[group], nextItem] }));
    setDirty(true);
  };

  const removeItem = (idx: number) => {
    setDraft((prev) => ({ ...prev, [group]: prev[group].filter((_, i) => i !== idx) }));
    setDirty(true);
  };

  return (
    <div className="cw-stack">
      <div className="cw-banner" style={{ position: 'sticky', top: 0, zIndex: 20, backdropFilter: 'blur(10px)' }}>
        <span style={{ fontSize: 12.5 }}>
          填词词表用于把简短关键词（如「自拍」「黄昏逆光」）自动展开成细腻画面描写，避免参考图僵硬复读。
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="cw-btn is-ghost is-sm"
            disabled={saving}
            onClick={async () => {
              await onResetPresets();
              setDirty(false);
            }}
          >
            <RotateCcw size={12} /> 恢复默认
          </button>
          <button
            type="button"
            className="cw-btn is-primary is-sm"
            disabled={saving || !dirty}
            onClick={async () => {
              await onSavePresets(draft);
              setDirty(false);
            }}
          >
            <Save size={12} /> 保存词表
          </button>
        </div>
      </div>

      <section className="cw-card cw-stack-sm" style={{ gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div className="cw-chips">
            {PRESET_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`cw-chip${group === t.id ? ' is-active' : ''}`}
                onClick={() => setGroup(t.id)}
              >
                {t.label}（{draft[t.id].length}）
              </button>
            ))}
          </div>
          <button type="button" className="cw-btn is-sm" onClick={addItem}>
            <Plus size={13} /> 新增{PRESET_TABS.find((t) => t.id === group)?.label}词
          </button>
        </div>

        <div className="cw-stack-sm" style={{ gap: 8 }}>
          {items.map((item, idx) => (
            <div
              key={`${group}-${idx}`}
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--cw-radius-sm)',
                background: 'var(--cw-surface-muted)',
                border: '1px solid var(--cw-border)',
                display: 'grid',
                gap: 7,
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 160px) minmax(120px, 180px) 1fr auto', gap: 6, alignItems: 'center' }}>
                <input
                  type="text"
                  className="cw-input"
                  placeholder="关键词名称"
                  value={item.name}
                  onChange={(e) => updateItem(idx, { name: e.target.value })}
                />
                <input
                  type="text"
                  className="cw-input"
                  placeholder="别名（逗号分隔）"
                  value={(item.aliases ?? []).join(', ')}
                  onChange={(e) =>
                    updateItem(idx, {
                      aliases: e.target.value.split(/[,，、\s]+/).map((s) => s.trim()).filter(Boolean),
                    })
                  }
                />
                {group === 'situations' ? (
                  <textarea
                    rows={2}
                    style={{ resize: 'vertical' }}
                    className="cw-input"
                    placeholder="整体氛围描写"
                    value={item.desc ?? ''}
                    onChange={(e) => updateItem(idx, { desc: e.target.value })}
                  />
                ) : (
                  <textarea
                    rows={2}
                    style={{ resize: 'vertical' }}
                    className="cw-input"
                    placeholder="展开后的具体画面描写"
                    value={item.text ?? ''}
                    onChange={(e) => updateItem(idx, { text: e.target.value })}
                  />
                )}
                <button type="button" className="cw-btn is-danger is-sm" onClick={() => removeItem(idx)}>
                  <Trash2 size={12} />
                </button>
              </div>

              {group === 'situations' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
                  <input
                    type="text"
                    className="cw-input"
                    placeholder="默认场景（可选）"
                    value={item.scene ?? ''}
                    onChange={(e) => updateItem(idx, { scene: e.target.value })}
                  />
                  <input
                    type="text"
                    className="cw-input"
                    placeholder="默认服饰（可选）"
                    value={item.outfit ?? ''}
                    onChange={(e) => updateItem(idx, { outfit: e.target.value })}
                  />
                  <input
                    type="text"
                    className="cw-input"
                    placeholder="默认光线名（如 午后暖阳）"
                    value={item.light ?? ''}
                    onChange={(e) => updateItem(idx, { light: e.target.value })}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 本地画风 / 辅助 LoRA 激活词词典 */}
      <section className="cw-card cw-stack-sm" style={{ gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>本地画风 / 辅助 LoRA 激活词词典</div>
            <div style={{ fontSize: 12, color: 'var(--cw-ink-3)', marginTop: 2 }}>
              本机带 <code>trigger_word</code> 文件头或 <code>.info</code> 的 LoRA 会自动识别；外部下载的画风 LoRA 可在此补充激活词、默认权重和备注，试画工坊与陪伴者调用 <code>loras</code> 时都会自动带入。
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="cw-btn is-ghost is-sm"
              disabled={comfyProbing}
              onClick={() => void onProbeComfy()}
            >
              <RefreshCw size={12} /> {comfyProbing ? '扫描中…' : '刷新本机 LoRA'}
            </button>
            {comfyProbe?.loras && comfyProbe.loras.length > 0 && (
              <select
                className="cw-input"
                style={{ width: 150, height: 28, fontSize: 12, padding: '2px 6px' }}
                value=""
                onChange={(e) => {
                  const picked = e.target.value;
                  if (!picked) return;
                  if (loraRows.some((r) => r.file.trim() === picked)) return;
                  addLoraRow(picked);
                }}
              >
                <option value="">+ 从本机选择添加</option>
                {comfyProbe.loras.map((lf) => (
                  <option key={lf} value={lf}>
                    {lf}
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="cw-btn is-sm" onClick={() => addLoraRow('')}>
              <Plus size={12} /> 手动新增
            </button>
            <button
              type="button"
              className="cw-btn is-primary is-sm"
              disabled={saving || !loraDirty}
              onClick={() => void handleCommitLoraCatalog()}
            >
              <Save size={12} /> 保存词典
            </button>
          </div>
        </div>

        {autoDetectedLoras.length > 0 && (
          <div
            style={{
              padding: '8px 10px',
              borderRadius: 'var(--cw-radius-sm)',
              background: 'var(--cw-surface-muted)',
              border: '1px dashed var(--cw-border)',
              fontSize: 12,
              color: 'var(--cw-ink-2)',
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: 4 }}>
              已从本机模型文件头自动识别 {autoDetectedLoras.length} 个 LoRA（无需手动登记，如需覆盖权重或加备注可点上方添加）：
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {autoDetectedLoras.map(([file, meta]) => (
                <span key={file} className="cw-pill">
                  {file} → {meta.trigger}
                </span>
              ))}
            </div>
          </div>
        )}

        {loraRows.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--cw-ink-3)', padding: '6px 2px' }}>
            暂无手动登记的 LoRA 词典条目。如果某些外部画风 LoRA（如 <code>NijiSemiReal-v1.safetensors</code>）文件头未写激活词，可点上方「从本机选择添加」补充。
          </div>
        ) : (
          <div className="cw-stack-sm" style={{ gap: 8 }}>
            {loraRows.map((row, idx) => (
              <div
                key={`lora-row-${idx}`}
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--cw-radius-sm)',
                  background: 'var(--cw-surface-muted)',
                  border: '1px solid var(--cw-border)',
                  display: 'grid',
                  gridTemplateColumns: 'minmax(160px, 1.2fr) minmax(140px, 1.1fr) 76px minmax(110px, 0.9fr) auto',
                  gap: 6,
                  alignItems: 'center',
                }}
              >
                <input
                  type="text"
                  className="cw-input"
                  placeholder="LoRA 文件名（如 NijiSemiReal-v1.safetensors）"
                  value={row.file}
                  onChange={(e) => updateLoraRow(idx, { file: e.target.value })}
                />
                <textarea
                  rows={2}
                  className="cw-input"
                  placeholder="激活词（可留空表示无需触发词）"
                  value={row.trigger}
                  onChange={(e) => updateLoraRow(idx, { trigger: e.target.value })}
                />
                <input
                  type="number"
                  step={0.05}
                  min={-2}
                  max={3}
                  className="cw-input"
                  placeholder="权重"
                  title="推荐默认权重（留空默认 0.75）"
                  value={row.strength}
                  onChange={(e) => updateLoraRow(idx, { strength: e.target.value })}
                />
                <input
                  type="text"
                  className="cw-input"
                  placeholder="风格备注（给陪伴者看）"
                  value={row.note}
                  onChange={(e) => updateLoraRow(idx, { note: e.target.value })}
                />
                <button type="button" className="cw-btn is-danger is-sm" onClick={() => removeLoraRow(idx)}>
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
