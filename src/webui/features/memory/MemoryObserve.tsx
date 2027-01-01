/**
 * 观察视角子视图（融汇原「她的胡思乱想」观察页体验）：
 * 胡思乱想 / 她的感受 / 挂着的约定。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { EMO_ORDER, daysFromDue, pickUserEmotion, toErrorMessage } from '../../api/client';
import { MemoryCard } from '../../components/MemoryCard';
import type {
  ContextPreviewPayload,
  ContextPreviewUserModelItem,
  MemoryRecordItem,
  SettingFieldItem,
  WebUiPanelContext,
} from '../../api/types';

type ObserveTab = 'musing' | 'felt' | 'promises';

interface ObserveProps {
  records: MemoryRecordItem[];
  loading: boolean;
}

export function MemoryObserve({ records, loading }: ObserveProps) {
  const [tab, setTab] = useState<ObserveTab>('musing');
  const [emoFilter, setEmoFilter] = useState<string>('全部');

  const musingRows = useMemo(
    () => records.filter((r) => !r.archived && (r.tags || []).includes('musing')),
    [records],
  );

  const feltRows = useMemo(
    () => records.filter((r) => !r.archived && Boolean(r.details?.howIFelt?.trim())),
    [records],
  );

  const promiseRows = useMemo(() => {
    return records
      .filter((r) => {
        if (r.archived || r.kind !== 'thread') return false;
        const st = String(r.details?.status || 'open');
        return st !== 'done' && st !== 'dropped';
      })
      .slice()
      .sort((a, b) => {
        const da = daysFromDue(a.details?.due);
        const db = daysFromDue(b.details?.due);
        const ra = da === null ? 1e9 : -da;
        const rb = db === null ? 1e9 : -db;
        if (ra !== rb) return ra - rb;
        return Date.parse(a.ts) - Date.parse(b.ts);
      });
  }, [records]);

  const activeBase = tab === 'musing' ? musingRows : tab === 'felt' ? feltRows : promiseRows;

  const emotionStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of activeBase) {
      const label = pickUserEmotion(r).label || '未标注';
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    return counts;
  }, [activeBase]);

  const emotionKeys = useMemo(() => {
    const ordered: string[] = ['全部'];
    for (const e of EMO_ORDER) {
      if (emotionStats.get(e)) ordered.push(e);
    }
    for (const k of emotionStats.keys()) {
      if (k !== '未标注' && !ordered.includes(k)) ordered.push(k);
    }
    if (emotionStats.get('未标注')) ordered.push('未标注');
    return ordered;
  }, [emotionStats]);

  const visibleList = useMemo(() => {
    if (tab === 'promises' || emoFilter === '全部') return activeBase;
    return activeBase.filter((r) => (pickUserEmotion(r).label || '未标注') === emoFilter);
  }, [tab, emoFilter, activeBase]);

  const overdueCount = useMemo(
    () => promiseRows.filter((r) => {
      const d = daysFromDue(r.details?.due);
      return d !== null && d > 0;
    }).length,
    [promiseRows],
  );

  const maxEmoCount = Math.max(
    1,
    ...EMO_ORDER.map((e) => emotionStats.get(e) || 0),
  );

  return (
    <div className="cw-stack">
      <div className="cw-chips">
        {(
          [
            ['musing', '胡思乱想', musingRows.length],
            ['felt', '她的感受', feltRows.length],
            ['promises', '挂着的约定', promiseRows.length],
          ] as const
        ).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            className={`cw-chip${tab === id ? ' is-active' : ''}`}
            onClick={() => {
              setTab(id);
              setEmoFilter('全部');
            }}
          >
            {label} <span className="cw-chip-count">{count}</span>
          </button>
        ))}
      </div>

      {/* 情绪分布小卡（胡思乱想与感受视图下显示） */}
      {(tab === 'musing' || tab === 'felt') && activeBase.length > 0 && (
        <div className="cw-card cw-stack-sm" style={{ padding: '14px 16px' }}>
          <div className="cw-chips">
            {emotionKeys.map((k) => {
              const count = k === '全部' ? activeBase.length : emotionStats.get(k) || 0;
              return (
                <button
                  key={k}
                  type="button"
                  className={`cw-chip${emoFilter === k ? ' is-active' : ''}`}
                  onClick={() => setEmoFilter(k)}
                >
                  {k} <span className="cw-chip-count">{count}</span>
                </button>
              );
            })}
          </div>

          {EMO_ORDER.some((e) => (emotionStats.get(e) || 0) > 0) && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 10, marginTop: 4 }}>
              {EMO_ORDER.filter((e) => (emotionStats.get(e) || 0) > 0).map((emo) => {
                const count = emotionStats.get(emo) || 0;
                const pct = Math.round((count / maxEmoCount) * 100);
                return (
                  <div key={emo} style={{ fontSize: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span className="cw-pill cw-emo-pill" data-emo={emo}>{emo}</span>
                      <span className="cw-time">{count} 条</span>
                    </div>
                    <div className="cw-bar-track" style={{ height: 5 }}>
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          borderRadius: 99,
                          background: 'var(--cw-accent)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'promises' && (
        <div className="cw-stat-strip">
          <div className="cw-stat-item">
            <b>{promiseRows.length}</b>
            <span>条挂着的约定</span>
          </div>
          <div className="cw-stat-item">
            <b style={{ color: overdueCount > 0 ? 'var(--cw-rose)' : undefined }}>{overdueCount}</b>
            <span>条已过原定日期</span>
          </div>
        </div>
      )}

      {loading && records.length === 0 ? (
        <div className="cw-empty">正在整理记忆片段…</div>
      ) : visibleList.length === 0 ? (
        <div className="cw-empty">
          {tab === 'promises'
            ? '目前没有挂着的未完成约定。'
            : '这一视角下暂时还没有符合条件的记录。'}
        </div>
      ) : (
        <div className="cw-stack-sm" style={{ gap: 12 }}>
          {visibleList.map((record) => (
            <MemoryCard key={record.id} record={record} />
          ))}
        </div>
      )}
    </div>
  );
}

const beliefOrder = { balanced: '新旧兼顾', importance: '重要度优先', recent: '最新优先' };
const itemLabels: Record<string, string> = {
  identity: '身份', preference: '偏好', boundary: '边界', routine: '习惯', focus: '近况', mood: '心情',
};

function SectionShare({ value, total, unit }: { value: number; total: number; unit: string }) {
  const percent = total ? (value / total) * 100 : 0;
  return (
    <div style={{ flex: '1 1 140px' }}>
      <div className="cw-time" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
        <span>{value} {unit}</span>
        <span>{percent.toFixed(1)}%</span>
      </div>
      <div className="cw-bar-track" style={{ height: 6 }}>
        <div className="cw-bar-fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

const CONTEXT_SETTING_KEYS = [
  'memoryNotesInPrompt',
  'selfBeliefsInPrompt',
  'selfBeliefsOrder',
  'recentMemoryInPrompt',
  'memorySnippetChars',
  'contextRulesMaxChars',
  'journalInPrompt',
  'userModelInPrompt',
  'workingMemoryInPrompt',
  'emotionEchoEnabled',
] as const;

const CONTEXT_ENUM_LABELS: Record<string, string> = {
  off: '关闭',
  summary: '摘要',
  balanced: '经典与新感悟兼顾',
  importance: '重要度优先',
  recent: '最新感悟优先',
};

function validateContextField(field: SettingFieldItem, value: unknown): string {
  const s = field.schema;
  if (s.type === 'integer' || s.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return '请输入有效数字';
    if (s.type === 'integer' && !Number.isInteger(value)) return '请输入整数';
    if (s.minimum !== undefined && value < s.minimum) return `最小值为 ${s.minimum}`;
    if (s.maximum !== undefined && value > s.maximum) return `最大值为 ${s.maximum}`;
  }
  return '';
}

export function MemoryContextPreview({ ctx }: { ctx: WebUiPanelContext }) {
  const [preview, setPreview] = useState<ContextPreviewPayload | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [copyNotice, setCopyNotice] = useState('');
  const [configOpen, setConfigOpen] = useState(false);
  const [configLoading, setConfigLoading] = useState(false);
  const [configSaving, setConfigSaving] = useState(false);
  const [configFields, setConfigFields] = useState<SettingFieldItem[]>([]);
  const [configDraft, setConfigDraft] = useState<Record<string, unknown>>({});
  const [configMsg, setConfigMsg] = useState('');
  const [configErr, setConfigErr] = useState('');

  const loadConfigFields = useCallback(async () => {
    setConfigLoading(true);
    setConfigErr('');
    try {
      const all = await ctx.invoke<SettingFieldItem[]>('fields');
      if (ctx.signal.aborted) return;
      const byKey = new Map((Array.isArray(all) ? all : []).map((item) => [item.key, item]));
      const ordered = CONTEXT_SETTING_KEYS
        .map((k) => byKey.get(k))
        .filter((item): item is SettingFieldItem => Boolean(item));
      setConfigFields(ordered);
    } catch (err) {
      if (!ctx.signal.aborted) {
        setConfigErr(`读取上下文配置失败：${toErrorMessage(err)}`);
      }
    } finally {
      if (!ctx.signal.aborted) setConfigLoading(false);
    }
  }, [ctx]);

  useEffect(() => {
    if (configOpen && configFields.length === 0 && !configLoading) {
      void loadConfigFields();
    }
  }, [configOpen, configFields.length, configLoading, loadConfigFields]);

  const dirtyKeys = Object.keys(configDraft);

  function updateContextField(field: SettingFieldItem, nextValue: unknown) {
    setConfigMsg('');
    setConfigDraft((prev) => {
      const next = { ...prev };
      if (Object.is(nextValue, field.value)) {
        delete next[field.key];
      } else {
        next[field.key] = nextValue;
      }
      return next;
    });
    const problem = validateContextField(field, nextValue);
    setConfigErr(problem ? `${field.schema.title}：${problem}` : '');
  }

  async function saveContextConfig() {
    if (configSaving || dirtyKeys.length === 0) return;
    const grouped = new Map<string, Record<string, unknown>>();
    for (const field of configFields) {
      if (!Object.prototype.hasOwnProperty.call(configDraft, field.key)) continue;
      const val = configDraft[field.key];
      const problem = validateContextField(field, val);
      if (problem) {
        setConfigErr(`${field.schema.title}：${problem}`);
        return;
      }
      const bucket = grouped.get(field.group) ?? {};
      bucket[field.path] = val;
      grouped.set(field.group, bucket);
    }
    const payload = Array.from(grouped.entries()).map(([group, values]) => ({ group, values }));
    setConfigSaving(true);
    setConfigErr('');
    setConfigMsg('');
    try {
      await ctx.invoke('save', [payload]);
      if (ctx.signal.aborted) return;
      setConfigFields((prev) => prev.map((f) => (
        Object.prototype.hasOwnProperty.call(configDraft, f.key) ? { ...f, value: configDraft[f.key] } : f
      )));
      setConfigDraft({});
      setConfigMsg('配置已保存，正在刷新上下文预览…');
      await ctx.refresh?.();
      setRevision((v) => v + 1);
    } catch (err) {
      if (!ctx.signal.aborted) {
        setConfigErr(`保存失败：${toErrorMessage(err)}`);
      }
    } finally {
      if (!ctx.signal.aborted) setConfigSaving(false);
    }
  }

  useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    setCopyNotice('');
    ctx.invoke<ContextPreviewPayload>('context_preview')
      .then((data) => {
        if (active) setPreview(data);
      })
      .catch((err) => {
        if (!active) return;
        setPreview(null);
        setError(`预览加载失败：${err instanceof Error ? err.message : String(err)}`);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => { active = false; };
  }, [ctx, revision]);

  async function updateIgnores(item?: ContextPreviewUserModelItem) {
    setBusy(true);
    setError('');
    try {
      if (item) {
        await ctx.invoke('user_model_toggle_ignore', [{ key: item.key, ignored: !item.ignored }]);
      } else {
        await ctx.invoke('user_model_reset_ignores', []);
      }
      setRevision((v) => v + 1);
    } catch (err) {
      setError(`纠偏失败：${err instanceof Error ? err.message : String(err)}`);
      setBusy(false);
    }
  }

  async function copyText() {
    if (!preview) return;
    try {
      await navigator.clipboard.writeText(preview.text);
      setCopyNotice('已复制全文');
    } catch {
      setCopyNotice('无法访问剪贴板，请在下方选中正文手动复制。');
    }
  }

  const config = preview?.configSummary;
  return (
    <>
      <section className="cw-card cw-stack-sm" aria-busy={busy}>
        <div className="cw-card-head" style={{ marginBottom: 0 }}>
          <h3 className="cw-card-title">上下文体检</h3>
          <div className="cw-chips">
            <button
              type="button"
              className={`cw-btn is-sm${configOpen ? ' is-primary' : ''}`}
              aria-expanded={configOpen}
              onClick={() => setConfigOpen((v) => !v)}
            >
              <SlidersHorizontal size={13} />
              调整上下文配置
              {dirtyKeys.length > 0 && `（${dirtyKeys.length}）`}
              {configOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
            <button type="button" className="cw-btn is-sm" disabled={busy || !preview} onClick={copyText}>
              复制全文
            </button>
            <button type="button" className="cw-btn is-sm is-primary" disabled={busy} onClick={() => setRevision((v) => v + 1)}>
              {busy ? '正在更新…' : '刷新预览'}
            </button>
          </div>
        </div>
        {error && <div className="cw-banner is-error" role="alert">{error}</div>}
        {copyNotice && <div className="cw-time" role="status">{copyNotice}</div>}
        {preview && config && (
          <>
            <div className="cw-chips">
              <div className="cw-stat-item"><b>{preview.totalChars}</b><span>总字数</span></div>
              <div className="cw-stat-item"><b>{preview.estTokens}</b><span>估算 token</span></div>
            </div>
            <div className="cw-chips cw-time">
              <span>规则上限 {config.contextRulesMaxChars ? `${config.contextRulesMaxChars} 字` : '不限'}</span>
              <span>心底默契 {config.selfBeliefsInPrompt} 条（{beliefOrder[config.selfBeliefsOrder]}）</span>
              <span>最近记忆 {config.recentMemoryInPrompt} 条</span>
              <span>单条截断 {config.memorySnippetChars} 字</span>
            </div>
          </>
        )}

        {configOpen && (
          <div
            className="cw-stack-sm"
            style={{
              marginTop: 8,
              padding: '12px 14px',
              borderRadius: 'var(--cw-radius-md)',
              background: 'var(--cw-surface-muted)',
              border: '1px solid var(--cw-border)',
            }}
          >
            <div className="cw-card-head" style={{ marginBottom: 0 }}>
              <strong style={{ fontSize: 13 }}>上下文注入与预算配置（与配置中心实时同步）</strong>
              <div className="cw-chips">
                {dirtyKeys.length > 0 && (
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    disabled={configSaving}
                    onClick={() => { setConfigDraft({}); setConfigErr(''); setConfigMsg(''); }}
                  >
                    还原修改
                  </button>
                )}
                <button
                  type="button"
                  className="cw-btn is-sm is-primary"
                  disabled={configSaving || dirtyKeys.length === 0 || Boolean(configErr)}
                  onClick={() => void saveContextConfig()}
                >
                  {configSaving ? '保存中…' : '保存并刷新预览'}
                </button>
              </div>
            </div>
            {configErr && <div className="cw-banner is-error" role="alert">{configErr}</div>}
            {configMsg && <div className="cw-time" role="status">{configMsg}</div>}
            {configLoading ? (
              <div className="cw-time">正在读取配置项…</div>
            ) : (
              <div className="cw-stack-sm">
                {configFields.map((field) => {
                  const hasDraft = Object.prototype.hasOwnProperty.call(configDraft, field.key);
                  const val = hasDraft ? configDraft[field.key] : field.value;
                  const s = field.schema;
                  const isNumeric = s.type === 'number' || s.type === 'integer';
                  const inputId = `cw-mem-ctx-${field.key}`;
                  return (
                    <div key={field.key} className="cw-setting-row">
                      <div className="cw-setting-copy">
                        <label className="cw-setting-label" htmlFor={inputId}>
                          {s.title}
                          {hasDraft && <span className="cw-pill tone-accent" style={{ marginLeft: 8 }}>已修改</span>}
                        </label>
                        {s.description && <div className="cw-setting-desc">{s.description}</div>}
                      </div>
                      <div className="cw-setting-control">
                        {s.enum ? (
                          <select
                            id={inputId}
                            value={String(val ?? '')}
                            disabled={configSaving}
                            onChange={(e) => updateContextField(field, e.target.value)}
                          >
                            {Array.from(new Set([...s.enum, val].filter((v) => v !== null && v !== undefined))).map((opt) => (
                              <option key={String(opt)} value={String(opt)}>
                                {CONTEXT_ENUM_LABELS[String(opt)] || String(opt)}
                              </option>
                            ))}
                          </select>
                        ) : s.type === 'boolean' ? (
                          <input
                            id={inputId}
                            type="checkbox"
                            role="switch"
                            className="cw-switch"
                            checked={val === true}
                            disabled={configSaving}
                            onChange={(e) => updateContextField(field, e.target.checked)}
                          />
                        ) : (
                          <input
                            id={inputId}
                            className="cw-input"
                            type={isNumeric ? 'number' : 'text'}
                            min={isNumeric ? s.minimum : undefined}
                            max={isNumeric ? s.maximum : undefined}
                            step={isNumeric ? s.multipleOf || s.step || (s.type === 'integer' ? 1 : 'any') : undefined}
                            disabled={configSaving}
                            value={val === null || val === undefined ? '' : String(val)}
                            onChange={(e) => {
                              if (isNumeric) {
                                updateContextField(field, e.target.value === '' ? NaN : e.target.valueAsNumber);
                              } else {
                                updateContextField(field, e.target.value);
                              }
                            }}
                          />
                        )}
                        {s['x-suffix'] && (
                          <span style={{ fontSize: 12, color: 'var(--cw-ink-3)', whiteSpace: 'nowrap' }}>
                            {s['x-suffix']}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {preview && (
        <>
          <section className="cw-card cw-stack-sm">
            <h3 className="cw-card-title">区块长度占比</h3>
            {preview.sections.map((section) => (
              <div key={section.key} className="cw-chips" style={{ columnGap: 16 }}>
                <span style={{ width: '7em', fontSize: 13 }}>{section.label}</span>
                <SectionShare value={section.chars} total={preview.totalChars} unit="字" />
                <SectionShare value={section.estTokens} total={preview.estTokens} unit="估算 token" />
              </div>
            ))}
          </section>

          <section className="cw-card cw-stack-sm">
            <div className="cw-card-head" style={{ marginBottom: 0 }}>
              <h3 className="cw-card-title">我对他的理解</h3>
              {preview.ignoredUserModelKeys.length > 0 && (
                <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => updateIgnores()}>
                  恢复全部
                </button>
              )}
            </div>
            {!config?.userModelInPrompt && <div className="cw-time">当前配置未启用用户模型。</div>}
            {preview.userModelItems.length === 0 && <div className="cw-time">暂时没有推导条目。</div>}
            {preview.userModelItems.map((item) => (
              <div key={item.key} className="cw-card-head" style={{ marginBottom: 0, borderTop: '1px solid var(--cw-border)', paddingTop: 10 }}>
                <div style={{ flex: '1 1 220px', overflowWrap: 'anywhere' }}>
                  <div className="cw-chips" style={{ marginBottom: 4 }}>
                    <span className="cw-pill">{itemLabels[item.key] ?? '推测'}</span>
                    <span className="cw-time">置信度 {Math.round(item.confidence * 100)}%</span>
                  </div>
                  <div style={{ color: item.ignored ? 'var(--cw-ink-3)' : undefined }}>{item.text}</div>
                </div>
                <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => updateIgnores(item)}>
                  {item.ignored ? '已忽略 · 恢复' : '忽略（不进上下文）'}
                </button>
              </div>
            ))}
          </section>

          <section className="cw-card cw-stack-sm">
            <h3 className="cw-card-title">完整上下文</h3>
            <pre style={{
              margin: 0, padding: 14, maxHeight: '50vh', overflow: 'auto', whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere', font: '13px/1.8 ui-monospace, monospace',
              background: 'var(--cw-bg-subtle)', borderRadius: 'var(--cw-radius-sm)',
            }}>{preview.text}</pre>
          </section>
        </>
      )}
    </>
  );
}
