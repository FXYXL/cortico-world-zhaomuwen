/**
 * 日型与动态权重子面板：
 * 支持自定义增删改日型、调整基础权重与启用状态，并透明展示明天的有效动态概率与调权因子。
 */
import { useState } from 'react';
import { Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import type {
  DayTypeDef,
  DayTypeGroup,
  DayWeekAffinity,
  DynamicWeightEntry,
} from '../../api/types';

const GROUP_LABELS: Record<DayTypeGroup, string> = {
  daily: '日常陪伴',
  creative: '灵感创作',
  rest: '充电休整',
  outdoor: '出门外出',
  work: '工作办公',
};

const AFFINITY_LABELS: Record<DayWeekAffinity, string> = {
  any: '全周皆可',
  weekday: '工作日偏好',
  weekend: '周末偏好',
};

interface DayTypesPanelProps {
  petName?: string;
  dayTypes: DayTypeDef[];
  tomorrow: string;
  tomorrowWeights: DynamicWeightEntry[];
  saving: boolean;
  onSave: (next: DayTypeDef[]) => Promise<void>;
  onApplyToDay: (date: string, dayTypeId: string) => Promise<void>;
}

export function DayTypesPanel({
  petName = '她',
  dayTypes,
  tomorrow,
  tomorrowWeights,
  saving,
  onSave,
  onApplyToDay,
}: DayTypesPanelProps) {
  const [draft, setDraft] = useState<DayTypeDef[]>(dayTypes);
  const [dirty, setDirty] = useState<boolean>(false);

  const weightById = new Map(tomorrowWeights.map((w) => [w.dayType.id, w]));

  const patchItem = (idx: number, patch: Partial<DayTypeDef>) => {
    setDraft((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
    setDirty(true);
  };

  const addNew = () => {
    const id = `custom-${Date.now().toString(36).slice(-4)}`;
    setDraft((prev) => [
      ...prev,
      {
        id,
        name: '自定义日型',
        group: 'daily',
        enabled: true,
        baseWeight: 2,
        weekAffinity: 'any',
        isWork: false,
        guide: '写下这一天的整体节奏与氛围引导…',
      },
    ]);
    setDirty(true);
  };

  const removeItem = (idx: number) => {
    setDraft((prev) => prev.filter((_, i) => i !== idx));
    setDirty(true);
  };

  const handleSave = async () => {
    await onSave(draft);
    setDirty(false);
  };

  return (
    <div className="cw-stack">
      {/* 明日动态概率透明预览 */}
      <section className="cw-card cw-stack-sm">
        <div className="cw-card-head" style={{ marginBottom: 4 }}>
          <h3 className="cw-card-title">
            <Sparkles size={14} /> 明日（{tomorrow}）动态抽签概率预览
          </h3>
          <span className="cw-time">自动结合近 7 天历史、连庄抑制、久违补偿、情绪与天气</span>
        </div>

        <div className="cw-stack-sm" style={{ gap: 10 }}>
          {tomorrowWeights
            .filter((entry) => entry.dayType.enabled)
            .sort((a, b) => b.probability - a.probability)
            .map((entry) => (
              <div
                key={entry.dayType.id}
                style={{
                  padding: '10px 14px',
                  borderRadius: 'var(--cw-radius-sm)',
                  background: 'var(--cw-surface-muted)',
                  border: '1px solid var(--cw-border)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <b>{entry.dayType.name}</b>
                    <span className="cw-pill">{GROUP_LABELS[entry.dayType.group]}</span>
                    <span className="cw-time">基础权 {entry.baseWeight} → 有效 {entry.effectiveWeight}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <b style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--cw-accent-strong)' }}>
                      {entry.probability}%
                    </b>
                    <button
                      type="button"
                      className="cw-btn is-sm is-ghost"
                      onClick={() => void onApplyToDay(tomorrow, entry.dayType.id)}
                    >
                      锁定明天用此日型
                    </button>
                  </div>
                </div>
                <div className="cw-bar-track" style={{ height: 6, marginBottom: entry.reasons.length ? 7 : 0 }}>
                  <div className="cw-bar-fill" style={{ width: `${Math.max(2, Math.min(100, entry.probability))}%` }} />
                </div>
                {entry.reasons.length > 0 && (
                  <div className="cw-chips">
                    {entry.reasons.map((r, i) => (
                      <span
                        key={i}
                        className={`cw-pill ${r.multiplier < 1 ? 'tone-warn' : 'tone-ok'}`}
                      >
                        {r.label} ×{r.multiplier}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
        </div>
      </section>

      {/* 日型编辑器 */}
      <section className="cw-card cw-stack-sm">
        <div className="cw-card-head" style={{ marginBottom: 4 }}>
          <h3 className="cw-card-title">自定义日型与基础权重（共 {draft.length} 项）</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="cw-btn is-sm" onClick={addNew}>
              <Plus size={14} /> 新增日型
            </button>
            <button
              type="button"
              className="cw-btn is-primary is-sm"
              disabled={!dirty || saving}
              onClick={() => void handleSave()}
            >
              <Save size={14} /> {saving ? '保存中…' : '保存日型配置'}
            </button>
          </div>
        </div>

        <div className="cw-stack-sm">
          {draft.map((dt, idx) => {
            const preview = weightById.get(dt.id);
            return (
              <div
                key={dt.id}
                style={{
                  padding: '14px 16px',
                  borderRadius: 'var(--cw-radius-md)',
                  background: dt.enabled ? 'var(--cw-surface-muted)' : 'var(--cw-bg-subtle)',
                  border: '1px solid var(--cw-border)',
                  opacity: dt.enabled ? 1 : 0.72,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                  <input
                    type="checkbox"
                    role="switch"
                    className="cw-switch"
                    checked={dt.enabled}
                    onChange={(e) => patchItem(idx, { enabled: e.target.checked })}
                    title={dt.enabled ? '已启用参与抽签' : '已关闭'}
                  />
                  <input
                    type="text"
                    className="cw-input"
                    style={{ width: 150, fontWeight: 600 }}
                    value={dt.name}
                    onChange={(e) => patchItem(idx, { name: e.target.value })}
                  />
                  <select
                    className="cw-input"
                    style={{ width: 120 }}
                    value={dt.group}
                    onChange={(e) => {
                      const g = e.target.value as DayTypeGroup;
                      patchItem(idx, { group: g, isWork: g === 'work' });
                    }}
                  >
                    {(Object.keys(GROUP_LABELS) as DayTypeGroup[]).map((g) => (
                      <option key={g} value={g}>{GROUP_LABELS[g]}</option>
                    ))}
                  </select>
                  <select
                    className="cw-input"
                    style={{ width: 120 }}
                    value={dt.weekAffinity}
                    onChange={(e) => patchItem(idx, { weekAffinity: e.target.value as DayWeekAffinity })}
                  >
                    {(Object.keys(AFFINITY_LABELS) as DayWeekAffinity[]).map((a) => (
                      <option key={a} value={a}>{AFFINITY_LABELS[a]}</option>
                    ))}
                  </select>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--cw-ink-2)' }}>
                    基础权重
                    <input
                      type="number"
                      className="cw-input"
                      style={{ width: 66 }}
                      min={0}
                      max={20}
                      value={dt.baseWeight}
                      onChange={(e) => patchItem(idx, { baseWeight: Number(e.target.value) || 0 })}
                    />
                  </label>
                  {preview && dt.enabled && (
                    <span className="cw-pill tone-accent">明日约 {preview.probability}%</span>
                  )}
                  {draft.length > 1 && (
                    <button
                      type="button"
                      className="cw-btn is-danger is-sm"
                      style={{ marginLeft: 'auto' }}
                      onClick={() => removeItem(idx)}
                      title="删除此日型"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>

                <textarea
                  className="cw-input"
                  rows={2}
                  style={{ width: '100%', resize: 'vertical', fontSize: 13 }}
                  placeholder={`写给${petName}的日型氛围与规划引导…`}
                  value={dt.guide}
                  onChange={(e) => patchItem(idx, { guide: e.target.value })}
                />
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
