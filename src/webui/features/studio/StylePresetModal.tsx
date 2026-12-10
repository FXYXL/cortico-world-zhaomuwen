/**
 * 生图工坊「画风快捷包」管理弹窗：
 * 支持用户自定义任意画风包（按 ComfyUI 架构绑定画风 LoRA 与触发词、可选微调角色 LoRA 权重、云端降级风格短语），
 * 保存后在试画面板一键切换，角色也可通过 companion_draw(style="画风名") 直接调用。
 */
import { useEffect, useState } from 'react';
import { Palette, Plus, Trash2, X } from 'lucide-react';
import type { ComfyLoraItem, ComfyProbeResult, StudioStylePreset } from '../../api/types';

interface LoraRow {
  arch: string;
  file: string;
  strength: string;
  trigger: string;
}

interface StyleDraft {
  id: string;
  name: string;
  note: string;
  charLoraStrengthOverride: string;
  promptHint: string;
  loraRows: LoraRow[];
}

const ARCH_CHOICES = [
  { value: 'krea2', label: 'Krea2' },
  { value: 'moss', label: 'MOSS' },
  { value: 'anima', label: 'Anima' },
  { value: 'illustrious', label: 'Illustrious (SDXL)' },
  { value: 'qwen', label: 'Qwen 2.1' },
  { value: 'custom', label: '自定义工作流' },
  { value: 'all', label: '通用 (all)' },
];

function presetToDraft(p: StudioStylePreset): StyleDraft {
  return {
    id: p.id,
    name: p.name,
    note: p.note ?? '',
    charLoraStrengthOverride: p.charLoraStrengthOverride !== undefined ? String(p.charLoraStrengthOverride) : '',
    promptHint: p.promptHint ?? '',
    loraRows: Object.entries(p.loras ?? {}).map(([arch, b]) => ({
      arch,
      file: b.file ?? '',
      strength: b.strength !== undefined ? String(b.strength) : '0.8',
      trigger: b.trigger ?? '',
    })),
  };
}

function draftToPreset(d: StyleDraft): StudioStylePreset | null {
  const name = d.name.trim();
  if (!name) return null;
  const loras: Record<string, ComfyLoraItem> = {};
  for (const row of d.loraRows) {
    const arch = row.arch.trim().toLowerCase();
    const file = row.file.trim();
    const trigger = row.trigger.trim();
    if (!arch || (!file && !trigger)) continue;
    const sNum = Number(row.strength);
    loras[arch] = {
      file,
      ...(file && Number.isFinite(sNum) ? { strength: sNum } : {}),
      ...(trigger ? { trigger } : {}),
    };
  }
  const overrideNum = d.charLoraStrengthOverride.trim() ? Number(d.charLoraStrengthOverride.trim()) : NaN;
  return {
    id: d.id,
    name,
    ...(d.note.trim() ? { note: d.note.trim() } : {}),
    loras,
    ...(Number.isFinite(overrideNum) ? { charLoraStrengthOverride: overrideNum } : {}),
    ...(d.promptHint.trim() ? { promptHint: d.promptHint.trim() } : {}),
  };
}

function createEmptyDraft(existingCount: number): StyleDraft {
  return {
    id: `style-${Date.now().toString(36)}-${existingCount + 1}`,
    name: '',
    note: '',
    charLoraStrengthOverride: '',
    promptHint: '',
    loraRows: [{ arch: 'krea2', file: '', strength: '0.8', trigger: '' }],
  };
}

interface StylePresetModalProps {
  presets: StudioStylePreset[];
  comfyProbe: ComfyProbeResult | null;
  saving: boolean;
  onCancel: () => void;
  onSave: (next: StudioStylePreset[]) => Promise<void>;
}

export function StylePresetModal({
  presets,
  comfyProbe,
  saving,
  onCancel,
  onSave,
}: StylePresetModalProps) {
  const [drafts, setDrafts] = useState<StyleDraft[]>(() =>
    presets.length > 0 ? presets.map(presetToDraft) : [createEmptyDraft(0)],
  );
  const [activeId, setActiveId] = useState<string>(() =>
    presets.length > 0 ? presets[0].id : '',
  );
  const [localError, setLocalError] = useState<string>('');

  useEffect(() => {
    if (!activeId && drafts.length > 0) setActiveId(drafts[0].id);
  }, [activeId, drafts]);

  const activeDraft = drafts.find((d) => d.id === activeId) ?? drafts[0] ?? null;

  const updateActive = (patch: Partial<StyleDraft>) => {
    if (!activeDraft) return;
    setDrafts((prev) => prev.map((d) => (d.id === activeDraft.id ? { ...d, ...patch } : d)));
  };

  const handleAddDraft = () => {
    const next = createEmptyDraft(drafts.length);
    setDrafts((prev) => [...prev, next]);
    setActiveId(next.id);
    setLocalError('');
  };

  const handleDeleteDraft = (id: string) => {
    setDrafts((prev) => {
      const filtered = prev.filter((d) => d.id !== id);
      if (activeId === id) {
        setActiveId(filtered[0]?.id ?? '');
      }
      return filtered;
    });
  };

  const handleSaveAll = async () => {
    setLocalError('');
    const result: StudioStylePreset[] = [];
    for (const d of drafts) {
      const hasAnyContent = Boolean(
        d.name.trim()
        || d.note.trim()
        || d.promptHint.trim()
        || d.loraRows.some((r) => r.file.trim() || r.trigger.trim()),
      );
      if (!hasAnyContent) continue;
      const converted = draftToPreset(d);
      if (!converted) {
        setLocalError('有未填写名称的画风条目，请补全名称或将其删除后再保存。');
        setActiveId(d.id);
        return;
      }
      result.push(converted);
    }
    await onSave(result);
  };

  const availableLoras = comfyProbe?.loras ?? [];

  return (
    <div
      className="cw-studio-lightbox"
      style={{ zIndex: 92 }}
      onClick={() => {
        if (!saving) onCancel();
      }}
    >
      <div
        className="cw-card cw-stack-sm"
        style={{
          width: 'min(94vw, 820px)',
          maxHeight: '88vh',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 15 }}>
            <Palette size={16} /> 管理画风快捷包
          </div>
          <button type="button" className="cw-icon-btn" disabled={saving} onClick={onCancel}>
            <X size={15} />
          </button>
        </div>

        <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>
          为常用画风建立快捷包：本地 ComfyUI 会按当前档案架构自动匹配对应画风 LoRA、激活词与推荐角色权重；云端或未绑定 LoRA 的架构会平滑降级为风格短语。
        </div>

        {localError && <div className="cw-banner is-error">{localError}</div>}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(160px, 210px) minmax(0, 1fr)',
            gap: 14,
            minHeight: 0,
            flex: 1,
            overflow: 'hidden',
          }}
        >
          {/* 左侧画风列表 */}
          <div
            className="cw-stack-sm"
            style={{
              gap: 6,
              overflowY: 'auto',
              paddingRight: 4,
              borderRight: '1px solid var(--cw-border)',
            }}
          >
            <button type="button" className="cw-btn is-sm is-primary" onClick={handleAddDraft}>
              <Plus size={13} /> 新建画风包
            </button>
            {drafts.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--cw-ink-3)', padding: '8px 4px' }}>
                还没有画风包，点上方新建一个吧。
              </div>
            ) : (
              drafts.map((d) => {
                const isAct = activeDraft?.id === d.id;
                const archCount = d.loraRows.filter((r) => r.file.trim() || r.trigger.trim()).length;
                return (
                  <div
                    key={d.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '6px 8px',
                      borderRadius: 'var(--cw-radius-sm)',
                      cursor: 'pointer',
                      background: isAct ? 'var(--cw-accent-soft)' : 'var(--cw-surface-muted)',
                      border: isAct ? '1px solid var(--cw-accent)' : '1px solid var(--cw-border)',
                    }}
                    onClick={() => setActiveId(d.id)}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {d.name.trim() || '未命名画风'}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--cw-ink-3)' }}>
                        {archCount > 0 ? `${archCount} 架构 LoRA` : d.promptHint.trim() ? '仅风格短语' : '未配置'}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="cw-icon-btn"
                      title="删除此画风包"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteDraft(d.id);
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* 右侧编辑表单 */}
          <div style={{ overflowY: 'auto', paddingRight: 4 }}>
            {!activeDraft ? (
              <div className="cw-empty">选择左侧画风包或点「新建画风包」开始配置。</div>
            ) : (
              <div className="cw-stack-sm" style={{ gap: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 170px', gap: 10 }}>
                  <label className="cw-stack-sm" style={{ gap: 3 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>画风名称 *</span>
                    <input
                      type="text"
                      className="cw-input"
                      placeholder="如 日常雾面 / 水彩绘本 / 东方水墨"
                      value={activeDraft.name}
                      onChange={(e) => updateActive({ name: e.target.value })}
                    />
                  </label>
                  <label className="cw-stack-sm" style={{ gap: 3 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }} title="启用重彩画风时可压低角色 LoRA 权重（如 0.70）防止画风拔河">
                      角色权重微调（可选）
                    </span>
                    <input
                      type="text"
                      className="cw-input"
                      placeholder="留空不改，如 0.72"
                      value={activeDraft.charLoraStrengthOverride}
                      onChange={(e) => updateActive({ charLoraStrengthOverride: e.target.value.replace(/[^\d.]/g, '').slice(0, 5) })}
                    />
                  </label>
                </div>

                <label className="cw-stack-sm" style={{ gap: 3 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>一句话氛围说明（给人和角色挑画风参考）</span>
                  <input
                    type="text"
                    className="cw-input"
                    placeholder="如 透明水彩湿画晕染、纤细彩铅手绘、留白清透"
                    value={activeDraft.note}
                    onChange={(e) => updateActive({ note: e.target.value })}
                  />
                </label>

                <label className="cw-stack-sm" style={{ gap: 3 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>风格短语兜底（云端档案或当前架构未绑 LoRA 时拼入提示词）</span>
                  <input
                    type="text"
                    className="cw-input"
                    placeholder="如 delicate transparent watercolor and colored pencil storybook illustration"
                    value={activeDraft.promptHint}
                    onChange={(e) => updateActive({ promptHint: e.target.value })}
                  />
                </label>

                <div className="cw-stack-sm" style={{ gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>本地 ComfyUI 各架构画风 LoRA 绑定</span>
                    <button
                      type="button"
                      className="cw-btn is-sm is-ghost"
                      onClick={() => updateActive({
                        loraRows: [...activeDraft.loraRows, { arch: 'moss', file: '', strength: '0.85', trigger: '' }],
                      })}
                    >
                      <Plus size={12} /> 添加架构
                    </button>
                  </div>

                  {activeDraft.loraRows.map((row, idx) => (
                    <div
                      key={`${activeDraft.id}-row-${idx}`}
                      className="cw-stack-sm"
                      style={{
                        gap: 6,
                        padding: 8,
                        borderRadius: 'var(--cw-radius-sm)',
                        background: 'var(--cw-surface-muted)',
                        border: '1px solid var(--cw-border)',
                      }}
                    >
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <select
                          className="cw-input"
                          style={{ width: 138 }}
                          value={row.arch}
                          onChange={(e) => {
                            const nextRows = activeDraft.loraRows.map((r, i) => (i === idx ? { ...r, arch: e.target.value } : r));
                            updateActive({ loraRows: nextRows });
                          }}
                        >
                          {ARCH_CHOICES.map((c) => (
                            <option key={c.value} value={c.value}>{c.label}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          className="cw-input"
                          style={{ flex: 1, minWidth: 160 }}
                          placeholder="LoRA 文件名（如 krea2_style_xxx.safetensors）"
                          value={row.file}
                          onChange={(e) => {
                            const nextRows = activeDraft.loraRows.map((r, i) => (i === idx ? { ...r, file: e.target.value } : r));
                            updateActive({ loraRows: nextRows });
                          }}
                        />
                        <input
                          type="text"
                          className="cw-input"
                          style={{ width: 66 }}
                          title="LoRA 权重"
                          placeholder="0.8"
                          value={row.strength}
                          onChange={(e) => {
                            const val = e.target.value.replace(/[^\d.-]/g, '').slice(0, 6);
                            const nextRows = activeDraft.loraRows.map((r, i) => (i === idx ? { ...r, strength: val } : r));
                            updateActive({ loraRows: nextRows });
                          }}
                        />
                        <button
                          type="button"
                          className="cw-icon-btn"
                          title="删除此行"
                          onClick={() => {
                            const nextRows = activeDraft.loraRows.filter((_, i) => i !== idx);
                            updateActive({ loraRows: nextRows });
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          className="cw-input"
                          style={{ flex: 1, minWidth: 150 }}
                          placeholder="激活词（留空则自动读取元数据/词典，如 airy_pearl_style）"
                          value={row.trigger}
                          onChange={(e) => {
                            const nextRows = activeDraft.loraRows.map((r, i) => (i === idx ? { ...r, trigger: e.target.value } : r));
                            updateActive({ loraRows: nextRows });
                          }}
                        />
                        {availableLoras.length > 0 && (
                          <select
                            className="cw-input"
                            style={{ width: 155, flexShrink: 0 }}
                            value=""
                            onChange={(e) => {
                              const picked = e.target.value;
                              if (!picked) return;
                              const meta = comfyProbe?.loraMeta?.[picked];
                              const nextRows = activeDraft.loraRows.map((r, i) =>
                                i === idx
                                  ? {
                                      ...r,
                                      file: picked,
                                      strength: meta?.strength !== undefined ? String(meta.strength) : r.strength,
                                      trigger: meta?.trigger || r.trigger,
                                    }
                                  : r,
                              );
                              updateActive({ loraRows: nextRows });
                            }}
                          >
                            <option value="">从本机选 LoRA…</option>
                            {availableLoras.map((lf) => (
                              <option key={lf} value={lf}>{lf}</option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 6, borderTop: '1px solid var(--cw-border)' }}>
          <button type="button" className="cw-btn is-sm is-ghost" disabled={saving} onClick={onCancel}>
            取消
          </button>
          <button type="button" className="cw-btn is-sm is-primary" disabled={saving} onClick={() => void handleSaveAll()}>
            {saving ? '保存中…' : '保存画风配置'}
          </button>
        </div>
      </div>
    </div>
  );
}
