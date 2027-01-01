/**
 * 心理轨迹 · 主动开口全能控制台：
 * 1. 此刻开口雷达、效用打分拆解与演练/一键试推；
 * 2. 开口性格与节律调节（含一键预设、后台念头与轻心跳）；
 * 3. 8 类内置触发由头独立开关与倾向细控；
 * 4. 主动开口能力口子（自动探测本机全部插件工具）；
 * 5. 自定义主动开口规则（时段/星期/冷却/显著性/绑定工具）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  MessageCircleHeart,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import { toErrorMessage } from '../../api/client';
import type {
  CustomProactiveRule,
  ProactiveCapabilitySlot,
  ProactiveConfig,
  ProactiveOverviewPayload,
  ProactivePreviewResult,
  ProactiveTestSendResult,
  ProactiveTriggerBias,
  ProactiveTriggerGroupId,
  TimeWindowTag,
  ToolStepSpec,
  WebUiPanelContext,
} from '../../api/types';

interface DetectedWorldInfo {
  id: string;
  label: string;
  status: string;
  tools: string[];
}

const CUSTOM_TOOL_SENTINEL = '__cw_proactive_custom_tool__';
const HIDDEN_WORLDS_KEY = 'cw_hidden_probe_worlds_v1';

function readHiddenWorldIds(): string[] {
  try {
    const raw = window.localStorage.getItem(HIDDEN_WORLDS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

const WINDOW_LABELS: Record<TimeWindowTag, string> = {
  morning: '上午',
  noon: '午间',
  afternoon: '下午',
  evening: '傍晚',
  night: '夜间',
};

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

const BIAS_LABELS: Record<ProactiveTriggerBias, string> = {
  low: '克制',
  normal: '正常',
  high: '积极',
};

const DECISION_OPTIONS = [
  { value: '综合判断', label: '综合判断（推荐 · 权衡由头与打扰）' },
  { value: '固定阈值', label: '固定阈值（沿用旧版闸门）' },
  { value: '只记录', label: '只记录（仅记效用日志，按旧闸门）' },
];

const PERSONALITY_PRESETS = [
  {
    id: 'quiet',
    label: '克制安静',
    hint: '日上限 2 次 · 黏人度 0.85 · 静默 30 分',
    patch: { proactiveEnabled: true, proactiveDailyCap: 2, proactiveClinginess: 0.85, idleGateMin: 30 },
  },
  {
    id: 'natural',
    label: '自然陪伴',
    hint: '日上限 4 次 · 黏人度 1.30 · 静默 15 分',
    patch: { proactiveEnabled: true, proactiveDailyCap: 4, proactiveClinginess: 1.3, idleGateMin: 15 },
  },
  {
    id: 'lively',
    label: '黏人话痨',
    hint: '日上限 8 次 · 黏人度 1.75 · 静默 8 分',
    patch: { proactiveEnabled: true, proactiveDailyCap: 8, proactiveClinginess: 1.75, idleGateMin: 8 },
  },
];

function formatDurationMin(minutes: number | null): string {
  if (minutes === null) return '暂无记录';
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h} 小时 ${m} 分前` : `${h} 小时前`;
}

function clinginessLabel(v: number): string {
  if (v <= 0.5) return '极克制';
  if (v < 0.95) return '偏安静';
  if (v <= 1.15) return '中性自然';
  if (v <= 1.5) return '偏主动';
  return '非常黏人';
}

function ProactiveToolStepsEditor({
  title,
  steps,
  visibleWorlds,
  detectedTools,
  probeReady,
  onChange,
}: {
  title: string;
  steps: ToolStepSpec[];
  visibleWorlds: DetectedWorldInfo[];
  detectedTools: ReadonlySet<string>;
  probeReady: boolean;
  onChange: (next: ToolStepSpec[]) => void;
}) {
  const [customRows, setCustomRows] = useState<Record<number, boolean>>({});
  const visibleToolSet = useMemo(() => {
    const s = new Set<string>();
    for (const w of visibleWorlds) for (const t of w.tools) s.add(t);
    return s;
  }, [visibleWorlds]);

  const addStep = () => onChange([...steps, { toolName: '', purpose: '', argsHint: '' }]);
  const patchStep = (idx: number, patch: Partial<ToolStepSpec>) =>
    onChange(steps.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  const removeStep = (idx: number) => {
    setCustomRows({});
    onChange(steps.filter((_, i) => i !== idx));
  };

  return (
    <div className="cw-stack-sm" style={{ gap: 7 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-ink-2)' }}>{title}</span>
        <button type="button" className="cw-btn is-ghost is-sm" onClick={addStep}>
          <Plus size={12} /> 添加工具
        </button>
      </div>
      {steps.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>暂未挂载工具步骤（仅用文字自然开口）</div>
      ) : (
        steps.map((step, idx) => {
          const clean = step.toolName.trim();
          const hasDropdown = visibleWorlds.length > 0;
          const isCustom = !hasDropdown || Boolean(customRows[idx]) || (Boolean(clean) && !visibleToolSet.has(clean));
          const exists = Boolean(clean) && detectedTools.has(clean);
          return (
            <div
              key={idx}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(150px, 210px) minmax(110px, 1fr) minmax(95px, 140px) auto auto',
                gap: 6,
                alignItems: 'center',
              }}
            >
              {isCustom ? (
                <div style={{ display: 'flex', gap: 4, alignItems: 'center', minWidth: 0 }}>
                  <input
                    type="text"
                    className="cw-input"
                    style={{ minWidth: 0, flex: 1 }}
                    placeholder="手填工具名（如 companion_draw）"
                    value={step.toolName}
                    onChange={(e) => patchStep(idx, { toolName: e.target.value })}
                  />
                  {hasDropdown && (
                    <button
                      type="button"
                      className="cw-btn is-ghost is-sm"
                      style={{ padding: '4px 6px', fontSize: 11 }}
                      title="切回从已装插件工具下拉挑选"
                      onClick={() => setCustomRows((prev) => ({ ...prev, [idx]: false }))}
                    >
                      选
                    </button>
                  )}
                </div>
              ) : (
                <select
                  className="cw-input"
                  value={clean}
                  onChange={(e) => {
                    if (e.target.value === CUSTOM_TOOL_SENTINEL) {
                      setCustomRows((prev) => ({ ...prev, [idx]: true }));
                      return;
                    }
                    patchStep(idx, { toolName: e.target.value });
                  }}
                >
                  <option value="">— 选择已装插件工具 —</option>
                  {visibleWorlds.map((w) => (
                    <optgroup key={w.id} label={`${w.label} (${w.tools.length})`}>
                      {w.tools.map((t) => (
                        <option key={`${w.id}:${t}`} value={t}>{t}</option>
                      ))}
                    </optgroup>
                  ))}
                  <option value={CUSTOM_TOOL_SENTINEL}>✎ 手动输入工具名…</option>
                </select>
              )}
              <input
                type="text"
                className="cw-input"
                placeholder="用途说明（如顺手发张自拍）"
                value={step.purpose}
                onChange={(e) => patchStep(idx, { purpose: e.target.value })}
              />
              <input
                type="text"
                className="cw-input"
                placeholder="参数提示（可选）"
                value={step.argsHint ?? ''}
                onChange={(e) => patchStep(idx, { argsHint: e.target.value })}
              />
              {probeReady && clean && (
                <span className={`cw-pill ${exists ? 'tone-ok' : 'tone-warn'}`} style={{ fontSize: 11 }}>
                  {exists ? '已就绪' : '未探测'}
                </span>
              )}
              <button
                type="button"
                className="cw-btn is-ghost is-sm"
                title="删除该工具步骤"
                onClick={() => removeStep(idx)}
              >
                <Trash2 size={13} />
              </button>
            </div>
          );
        })
      )}
    </div>
  );
}

export function ProactivePanel({ ctx }: { ctx: WebUiPanelContext }) {
  const [overview, setOverview] = useState<ProactiveOverviewPayload | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<ProactiveOverviewPayload['settings'] | null>(null);
  const [configDraft, setConfigDraft] = useState<ProactiveConfig | null>(null);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  /** 本机已装插件工具探测与显隐过滤（与日程能力槽共用持久化隐藏列表） */
  const [detectedWorlds, setDetectedWorlds] = useState<DetectedWorldInfo[]>([]);
  const [probeReady, setProbeReady] = useState(false);
  const [probing, setProbing] = useState(false);
  const [hiddenWorldIds, setHiddenWorldIds] = useState<string[]>(() => readHiddenWorldIds());
  const [expandedWorlds, setExpandedWorlds] = useState<Record<string, boolean>>({});
  const [copiedTool, setCopiedTool] = useState('');
  const copyTimerRef = useRef<number | null>(null);

  /** 区块级与条目级折叠控制 */
  const [triggersOpen, setTriggersOpen] = useState(false);
  const [probeOpen, setProbeOpen] = useState(false);
  const [capsOpen, setCapsOpen] = useState(true);
  const [rulesOpen, setRulesOpen] = useState(true);
  const [openSlots, setOpenSlots] = useState<Record<string, boolean>>({});
  const [openRules, setOpenRules] = useState<Record<string, boolean>>({});
  const [simOpen, setSimOpen] = useState(false);
  const [simTarget, setSimTarget] = useState('auto');
  const [simReason, setSimReason] = useState('');
  const [preview, setPreview] = useState<ProactivePreviewResult | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [sendBusy, setSendBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await ctx.invoke<ProactiveOverviewPayload>('proactive_overview');
      if (ctx.signal.aborted) return;
      setOverview(data);
      setSettingsDraft(data.settings);
      setConfigDraft(data.config);
      setDirty(false);
    } catch (err) {
      if (!ctx.signal.aborted) setError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted) setLoading(false);
    }
  }, [ctx]);

  const probeWorlds = useCallback(async () => {
    setProbing(true);
    try {
      const resp = await fetch('/api/worlds', { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as { worlds?: unknown[] } | unknown[];
      const rawList = Array.isArray(json)
        ? json
        : Array.isArray((json as { worlds?: unknown[] })?.worlds)
          ? (json as { worlds: unknown[] }).worlds
          : [];
      const parsed: DetectedWorldInfo[] = [];
      for (const item of rawList) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const id = typeof obj.id === 'string' ? obj.id : '';
        if (!id) continue;
        const label = typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : id;
        const status = typeof obj.status === 'string' ? obj.status : 'unknown';
        const tools = Array.isArray(obj.tools)
          ? obj.tools.map((t) => (typeof t === 'string' ? t : typeof (t as { name?: unknown })?.name === 'string' ? String((t as { name: string }).name) : ''))
            .filter(name => name && name !== 'companion_lounge_publish')
          : [];
        if (tools.length > 0) parsed.push({ id, label, status, tools });
      }
      if (!ctx.signal.aborted) {
        setDetectedWorlds(parsed);
        setProbeReady(true);
      }
    } catch {
      if (!ctx.signal.aborted) setProbeReady(false);
    } finally {
      if (!ctx.signal.aborted) setProbing(false);
    }
  }, [ctx.signal]);

  useEffect(() => {
    void load();
    void probeWorlds();
  }, [load, probeWorlds]);

  useEffect(() => () => {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
  }, []);

  const hiddenWorldSet = useMemo(() => new Set(hiddenWorldIds), [hiddenWorldIds]);

  const toggleHideWorld = (worldId: string) => {
    setHiddenWorldIds((prev) => {
      const exists = prev.includes(worldId);
      const next = exists ? prev.filter((id) => id !== worldId) : [...prev, worldId];
      try {
        window.localStorage.setItem(HIDDEN_WORLDS_KEY, JSON.stringify(next));
      } catch {
        // 忽略本地存储写入失败
      }
      if (!exists) setExpandedWorlds((m) => ({ ...m, [worldId]: false }));
      return next;
    });
  };

  const restoreAllHiddenWorlds = () => {
    setHiddenWorldIds([]);
    try {
      window.localStorage.removeItem(HIDDEN_WORLDS_KEY);
    } catch {
      // 忽略本地存储写入失败
    }
  };

  const toggleExpandWorld = (worldId: string) => {
    setExpandedWorlds((prev) => ({ ...prev, [worldId]: !prev[worldId] }));
  };

  const copyToolName = (name: string) => {
    setCopiedTool(name);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(name).catch(() => {});
    }
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopiedTool((cur) => (cur === name ? '' : cur));
    }, 1800);
  };

  const visibleWorlds = useMemo(
    () => detectedWorlds.filter((w) => !hiddenWorldSet.has(w.id)),
    [detectedWorlds, hiddenWorldSet],
  );

  const detectedToolSet = useMemo(() => {
    const s = new Set<string>();
    for (const w of detectedWorlds) for (const t of w.tools) s.add(t);
    return s;
  }, [detectedWorlds]);

  const visibleToolCount = useMemo(
    () => visibleWorlds.reduce((sum, w) => sum + w.tools.length, 0),
    [visibleWorlds],
  );

  const hiddenWorldCount = useMemo(
    () => detectedWorlds.filter((w) => hiddenWorldSet.has(w.id)).length,
    [detectedWorlds, hiddenWorldSet],
  );

  const patchSettings = (patch: Partial<ProactiveOverviewPayload['settings']>) => {
    setSettingsDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirty(true);
    setNotice('');
  };

  const patchConfig = (updater: (prev: ProactiveConfig) => ProactiveConfig) => {
    setConfigDraft((prev) => (prev ? updater(prev) : prev));
    setDirty(true);
    setNotice('');
  };

  const handleSave = async () => {
    if (!settingsDraft || !configDraft || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await ctx.invoke<{ ok: boolean; overview: ProactiveOverviewPayload }>('proactive_save_settings', [
        { settings: settingsDraft, config: configDraft },
      ]);
      if (ctx.signal.aborted) return;
      if (res?.overview) {
        setOverview(res.overview);
        setSettingsDraft(res.overview.settings);
        setConfigDraft(res.overview.config);
      }
      setDirty(false);
      setNotice('主动开口设置已实时保存生效');
    } catch (err) {
      if (!ctx.signal.aborted) setError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted) setSaving(false);
    }
  };

  const buildSimPayload = () => {
    if (simTarget.startsWith('rule:')) {
      return { customRuleId: simTarget.slice(5) };
    }
    if (simTarget.startsWith('group:')) {
      return { group: simTarget.slice(6), customReason: simReason.trim() || undefined };
    }
    return { customReason: simReason.trim() || undefined };
  };

  const runPreview = async (override?: { group?: string; customRuleId?: string; customReason?: string }) => {
    setPreviewBusy(true);
    setError('');
    try {
      const res = await ctx.invoke<ProactivePreviewResult>('proactive_preview', [override ?? buildSimPayload()]);
      if (!ctx.signal.aborted) {
        setPreview(res);
        setSimOpen(true);
      }
    } catch (err) {
      if (!ctx.signal.aborted) setError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted) setPreviewBusy(false);
    }
  };

  const runTestSend = async (override?: { group?: string; customRuleId?: string; customReason?: string }) => {
    setSendBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await ctx.invoke<ProactiveTestSendResult>('proactive_test_send', [override ?? buildSimPayload()]);
      if (ctx.signal.aborted) return;
      if (res?.overview) {
        setOverview(res.overview);
        if (!dirty) {
          setSettingsDraft(res.overview.settings);
          setConfigDraft(res.overview.config);
        }
      }
      setNotice(res?.message || (res?.delivered ? '已触发一次主动唤醒' : '未投递'));
    } catch (err) {
      if (!ctx.signal.aborted) setError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted) setSendBusy(false);
    }
  };

  const addCapability = () => {
    const id = `proactive_cap_${Date.now().toString(36)}`;
    const nextSlot: ProactiveCapabilitySlot = {
      id,
      name: '新主动能力口子',
      description: '配置任意内置或外部插件工具，在主动开口时顺手调用',
      enabled: true,
      triggerGroups: [],
      timeWindows: [],
      priority: 'optional',
      tools: [],
      promptNote: '',
    };
    patchConfig((prev) => ({ ...prev, capabilities: [...prev.capabilities, nextSlot] }));
    setCapsOpen(true);
    setOpenSlots((prev) => ({ ...prev, [id]: true }));
  };

  const addCustomRule = () => {
    const id = `rule_${Date.now().toString(36)}`;
    const nextRule: CustomProactiveRule = {
      id,
      name: '下午茶提醒',
      enabled: true,
      reason: '下午茶时间到了，想问问你喝水没有，顺便聊聊下午在忙什么。',
      days: [],
      start: '15:30',
      end: '16:30',
      minIdleMinutes: 45,
      cooldownHours: 24,
      salience: 0.78,
      tools: [],
      promptNote: '',
    };
    patchConfig((prev) => ({ ...prev, customRules: [...prev.customRules, nextRule] }));
    setRulesOpen(true);
    setOpenRules((prev) => ({ ...prev, [id]: true }));
  };

  const totalDetectedTools = useMemo(
    () => detectedWorlds.reduce((sum, w) => sum + w.tools.length, 0),
    [detectedWorlds],
  );

  if (loading && !overview) {
    return <div className="cw-empty">正在读取主动开口状态与配置…</div>;
  }

  if (!overview || !settingsDraft || !configDraft) {
    return (
      <div className="cw-stack-sm">
        {error && <div className="cw-banner is-error">加载失败：{error}</div>}
        <button type="button" className="cw-btn is-sm" onClick={() => void load()}>
          <RefreshCw size={13} /> 重试
        </button>
      </div>
    );
  }

  const { status, triggerGroups, petName } = overview;
  const toneClass = !settingsDraft.proactiveEnabled
    ? ''
    : status.ok
      ? 'tone-ok'
      : 'tone-warn';

  return (
    <div className="cw-stack">
      {/* 顶部保存条 */}
      <div className="cw-card" style={{ padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <MessageCircleHeart size={18} style={{ color: 'var(--cw-accent)' }} />
          <strong style={{ fontSize: 15 }}>{petName}的主动开口控制台</strong>
          <span className={`cw-pill ${toneClass}`}>{status.reason}</span>
          {dirty && <span className="cw-pill tone-accent">有未保存修改</span>}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="cw-btn is-ghost is-sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={13} /> 刷新状态
          </button>
          <button
            type="button"
            className="cw-btn is-primary is-sm"
            disabled={!dirty || saving}
            onClick={() => void handleSave()}
          >
            <Save size={13} /> {saving ? '保存中…' : '保存设置'}
          </button>
        </div>
      </div>

      {error && <div className="cw-banner is-error">{error}</div>}
      {notice && <div className="cw-banner">{notice}</div>}

      {/* 一、此刻开口雷达 & 最近决策透视 */}
      <section className="cw-card cw-stack-sm" style={{ padding: '16px 18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={16} style={{ color: 'var(--cw-accent)' }} />
            <h3 className="cw-section-title" style={{ margin: 0 }}>此刻开口雷达</h3>
          </div>
          <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setSimOpen((v) => !v)}>
            <Eye size={13} /> {simOpen ? '收起演练与试推' : '演练打分 / 立即试推'}
          </button>
        </div>

        <div className="cw-stat-strip" style={{ margin: 0 }}>
          <div className="cw-stat-item">
            <b>{status.countToday}{status.dailyCap > 0 ? ` / ${status.dailyCap}` : ' / 不限'}</b>
            <span>今日主动次数</span>
          </div>
          <div className="cw-stat-item">
            <b>{formatDurationMin(status.sinceUserMin)}</b>
            <span>距你上次说话</span>
          </div>
          <div className="cw-stat-item">
            <b>{formatDurationMin(status.sinceProactiveMin)}</b>
            <span>距上次主动唤醒</span>
          </div>
          <div className="cw-stat-item">
            <b>{status.unanswered}</b>
            <span>连续未回应</span>
          </div>
        </div>

        {status.lastProactiveReason && (
          <div style={{ fontSize: 12.5, color: 'var(--cw-ink-2)' }}>
            最近一次主动由头：<strong>{status.lastProactiveReason}</strong>
            {status.currentActivity ? ` · 当前状态「${status.currentActivity}」${status.busy ? '（忙碌）' : ''}` : ''}
          </div>
        )}

        {status.pendingTrigger && (
          <div className="cw-callout is-felt" style={{ fontSize: 12.5 }}>
            正在排队等待放行的由头：<strong>{status.pendingTrigger.reason}</strong>（来源：{status.pendingTrigger.source} · 显著性 {status.pendingTrigger.salience}）
          </div>
        )}

        {status.lastDecision && (
          <div className="cw-stack-sm" style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--cw-bg-subtle, rgba(0,0,0,0.03))', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12.5 }}>
              <span>
                最近决策拆解（{status.lastDecision.mode === 'utility' ? '综合效用' : status.lastDecision.mode === 'shadow' ? '只记录' : '固定阈值'}）：
                <strong>{status.lastDecision.reason}</strong>
              </span>
              <span className={`cw-pill ${status.lastDecision.code === 'send' ? 'tone-ok' : 'tone-warn'}`}>
                净得分 {status.lastDecision.score.toFixed(2)} / 阈值 {status.lastDecision.threshold}
              </span>
            </div>
            {status.lastDecision.terms.length > 0 && (
              <div className="cw-chips">
                {status.lastDecision.terms.map((t, idx) => (
                  <span key={`${t.label}-${idx}`} className={`cw-pill ${t.value >= 0 ? 'tone-ok' : 'tone-danger'}`} style={{ fontSize: 11.5 }}>
                    {t.label} {t.value >= 0 ? `+${t.value.toFixed(2)}` : t.value.toFixed(2)}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {simOpen && (
          <div className="cw-stack-sm" style={{ paddingTop: 10, borderTop: '1px solid var(--cw-line)' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <select className="cw-input" style={{ minWidth: 200 }} value={simTarget} onChange={(e) => setSimTarget(e.target.value)}>
                <option value="auto">按此刻状态自动生成由头</option>
                <optgroup label="模拟内置由头分类">
                  {triggerGroups.map((g) => (
                    <option key={g.id} value={`group:${g.id}`}>{g.label}</option>
                  ))}
                </optgroup>
                {configDraft.customRules.length > 0 && (
                  <optgroup label="模拟自定义规则">
                    {configDraft.customRules.map((r) => (
                      <option key={r.id} value={`rule:${r.id}`}>规则：{r.name}</option>
                    ))}
                  </optgroup>
                )}
              </select>
              {!simTarget.startsWith('rule:') && (
                <input
                  type="text"
                  className="cw-input"
                  style={{ flex: '1 1 220px' }}
                  placeholder="可选：临时写一句想测试的由头"
                  value={simReason}
                  onChange={(e) => setSimReason(e.target.value)}
                />
              )}
              <button type="button" className="cw-btn is-sm" disabled={previewBusy} onClick={() => void runPreview()}>
                <Eye size={13} /> {previewBusy ? '演练中…' : '演练预览（不真发）'}
              </button>
              <button type="button" className="cw-btn is-primary is-sm" disabled={sendBusy} onClick={() => void runTestSend()}>
                <Play size={13} /> {sendBusy ? '推送中…' : '立刻试推一次'}
              </button>
            </div>
            {dirty && <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>提示：演练与试推读取已保存配置，刚改过参数请先点右上角「保存设置」。</div>}
            {preview && (
              <div className="cw-stack-sm" style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--cw-line)', gap: 8 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 12.5 }}>
                  <span className={`cw-pill ${preview.gate.ok ? 'tone-ok' : 'tone-warn'}`}>
                    闸门：{preview.gate.ok ? '放行' : preview.gate.blockedBy}
                  </span>
                  <span className={`cw-pill ${preview.decision.ok ? 'tone-ok' : 'tone-danger'}`}>
                    决策：{preview.decision.reason}
                  </span>
                  {preview.hasExtras && <span className="cw-pill tone-accent">已附带工具与能力引导</span>}
                </div>
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 12, lineHeight: 1.55, color: 'var(--cw-ink-2)', fontFamily: 'inherit' }}>
                  {preview.promptText}
                </pre>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 二、开口性格与节律调节 */}
      <section className="cw-card cw-stack-sm" style={{ padding: '16px 18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <SlidersHorizontal size={16} style={{ color: 'var(--cw-accent)' }} />
            <h3 className="cw-section-title" style={{ margin: 0 }}>性格预设与节律边界</h3>
          </div>
          <div className="cw-chips">
            {PERSONALITY_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="cw-chip"
                title={p.hint}
                onClick={() => patchSettings(p.patch)}
              >
                <Sparkles size={12} /> {p.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <label className="cw-field" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', border: '1px solid var(--cw-line)', borderRadius: 10 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>启用主动开口</div>
              <div style={{ fontSize: 11.5, color: 'var(--cw-ink-3)' }}>关闭后只回应，绝不主动打扰</div>
            </div>
            <input
              type="checkbox"
              role="switch"
              className="cw-switch"
              checked={settingsDraft.proactiveEnabled}
              onChange={(e) => patchSettings({ proactiveEnabled: e.target.checked })}
            />
          </label>

          <label className="cw-field" style={{ padding: '10px 12px', border: '1px solid var(--cw-line)', borderRadius: 10 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>每天主动上限（0 = 不限）</span>
            <input
              type="number"
              className="cw-input"
              min={0}
              max={24}
              value={settingsDraft.proactiveDailyCap}
              onChange={(e) => patchSettings({ proactiveDailyCap: Math.max(0, Math.min(24, Number(e.target.value) || 0)) })}
            />
          </label>

          <label className="cw-field" style={{ padding: '10px 12px', border: '1px solid var(--cw-line)', borderRadius: 10 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>
              黏人度：{settingsDraft.proactiveClinginess.toFixed(2)}（{clinginessLabel(settingsDraft.proactiveClinginess)}）
            </span>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={settingsDraft.proactiveClinginess}
              onChange={(e) => patchSettings({ proactiveClinginess: Number(e.target.value) })}
            />
          </label>

          <label className="cw-field" style={{ padding: '10px 12px', border: '1px solid var(--cw-line)', borderRadius: 10 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>聊完静默期（分钟）</span>
            <input
              type="number"
              className="cw-input"
              min={0}
              max={240}
              value={settingsDraft.idleGateMin}
              onChange={(e) => patchSettings({ idleGateMin: Math.max(0, Math.min(240, Number(e.target.value) || 0)) })}
            />
          </label>

          <div className="cw-field" style={{ padding: '10px 12px', border: '1px solid var(--cw-line)', borderRadius: 10 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>免打扰时段</span>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                type="time"
                className="cw-input"
                value={settingsDraft.quietStart}
                onChange={(e) => patchSettings({ quietStart: e.target.value })}
              />
              <span style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>至</span>
              <input
                type="time"
                className="cw-input"
                value={settingsDraft.quietEnd}
                onChange={(e) => patchSettings({ quietEnd: e.target.value })}
              />
            </div>
          </div>

          <label className="cw-field" style={{ padding: '10px 12px', border: '1px solid var(--cw-line)', borderRadius: 10 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>开口决策方式</span>
            <select
              className="cw-input"
              value={
                settingsDraft.proactiveDecision === 'gate'
                  ? '固定阈值'
                  : settingsDraft.proactiveDecision === 'shadow'
                    ? '只记录'
                    : settingsDraft.proactiveDecision === 'utility'
                      ? '综合判断'
                      : settingsDraft.proactiveDecision
              }
              onChange={(e) => patchSettings({ proactiveDecision: e.target.value })}
            >
              {DECISION_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
        </div>

        {/* 后台念头与轻心跳补漏 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
          <div style={{ padding: '10px 12px', border: '1px solid var(--cw-line)', borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>允许后台认知念头主动开口</div>
              <div style={{ fontSize: 11.5, color: 'var(--cw-ink-3)' }}>角色定期在心里盘点近况产生念头，开启后符合条件可直接找你</div>
            </div>
            <input
              type="checkbox"
              role="switch"
              className="cw-switch"
              checked={settingsDraft.cognitionMode === 'act' && settingsDraft.cognitionContactMode === 'send'}
              onChange={(e) => patchSettings(
                e.target.checked
                  ? { cognitionMode: 'act', cognitionContactMode: 'send' }
                  : { cognitionContactMode: 'hold' },
              )}
            />
          </div>

          <div style={{ padding: '10px 12px', border: '1px solid var(--cw-line)', borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>低频随心轻心跳补漏</div>
                <div style={{ fontSize: 11.5, color: 'var(--cw-ink-3)' }}>无明确由头时，按空闲时长以小概率偶尔探头看看你在不在</div>
              </div>
              <input
                type="checkbox"
                role="switch"
                className="cw-switch"
                checked={settingsDraft.heartbeatEnabled}
                onChange={(e) => patchSettings({ heartbeatEnabled: e.target.checked })}
              />
            </div>
            {settingsDraft.heartbeatEnabled && (
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
                <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <span>至少空闲</span>
                  <input
                    type="number"
                    className="cw-input"
                    style={{ width: 72 }}
                    min={30}
                    max={1440}
                    value={settingsDraft.heartbeatMinIdleMinutes}
                    onChange={(e) => patchSettings({ heartbeatMinIdleMinutes: Math.max(30, Math.min(1440, Number(e.target.value) || 120)) })}
                  />
                  <span>分钟</span>
                </label>
                <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <span>每小时概率</span>
                  <input
                    type="number"
                    className="cw-input"
                    style={{ width: 64 }}
                    min={1}
                    max={50}
                    value={settingsDraft.heartbeatChancePercent}
                    onChange={(e) => patchSettings({ heartbeatChancePercent: Math.max(1, Math.min(50, Number(e.target.value) || 8)) })}
                  />
                  <span>%</span>
                </label>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 三、8 类内置触发由头独立细控（可折叠） */}
      <section className="cw-card cw-stack-sm" style={{ padding: '16px 18px' }}>
        <div
          className="cw-card-head"
          style={{ marginBottom: triggersOpen ? 2 : 0, cursor: 'pointer', userSelect: 'none' }}
          onClick={() => setTriggersOpen((v) => !v)}
        >
          <h3 className="cw-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', margin: 0 }}>
            {triggersOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <span>内置触发由头细控</span>
            <span className="cw-pill tone-ok">
              已开启 {triggerGroups.filter((g) => (configDraft.triggers[g.id]?.enabled ?? true)).length}/{triggerGroups.length} 类
            </span>
          </h3>
          <span style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>
            {triggersOpen ? '点击收起' : '点击展开单独开关与调整倾向'}
          </span>
        </div>
        {triggersOpen && (
          <>
            <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>
              不想让角色按固定饭点或 21 点机械冒泡？直接单独关闭对应类别，或微调她的主动倾向。
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
          {triggerGroups.map((g) => {
            const setting = configDraft.triggers[g.id] ?? { enabled: true, bias: 'normal' as ProactiveTriggerBias };
            return (
              <div
                key={g.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--cw-line)',
                  opacity: setting.enabled ? 1 : 0.65,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{g.label}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--cw-ink-3)', lineHeight: 1.45 }}>{g.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    role="switch"
                    className="cw-switch"
                    checked={setting.enabled}
                    onChange={(e) => patchConfig((prev) => ({
                      ...prev,
                      triggers: { ...prev.triggers, [g.id]: { ...setting, enabled: e.target.checked } },
                    }))}
                  />
                </div>
                {setting.enabled && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div className="cw-chips" style={{ gap: 4 }}>
                      {(['low', 'normal', 'high'] as const).map((b) => (
                        <button
                          key={b}
                          type="button"
                          className={`cw-chip${setting.bias === b ? ' is-active' : ''}`}
                          style={{ padding: '2px 8px', fontSize: 11.5 }}
                          onClick={() => patchConfig((prev) => ({
                            ...prev,
                            triggers: { ...prev.triggers, [g.id]: { ...setting, bias: b } },
                          }))}
                        >
                          {BIAS_LABELS[b]}
                        </button>
                      ))}
                    </div>
                    {g.id === 'silence' && (
                      <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: 'var(--cw-ink-2)' }}>
                        <span>超过</span>
                        <input
                          type="number"
                          className="cw-input"
                          style={{ width: 56, padding: '2px 6px' }}
                          min={1}
                          max={48}
                          value={configDraft.silenceHours}
                          onChange={(e) => patchConfig((prev) => ({
                            ...prev,
                            silenceHours: Math.max(1, Math.min(48, Number(e.target.value) || 6)),
                          }))}
                        />
                        <span>小时</span>
                      </label>
                    )}
                  </div>
                )}
              </div>
            );
          })}
            </div>
          </>
        )}
      </section>

      {/* 当前实例已加载的外部与本机插件工具实时探测（整块可折叠 + 单插件可折叠与一键隐藏联动下拉框） */}
      <section className="cw-card cw-stack-sm" style={{ padding: '16px 18px' }}>
        <div
          className="cw-card-head"
          style={{ marginBottom: probeOpen ? 2 : 0, cursor: 'pointer', userSelect: 'none' }}
          onClick={() => setProbeOpen((v) => !v)}
        >
          <h3 className="cw-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', margin: 0 }}>
            {probeOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <Plug size={14} /> 当前实例已检测到的外部插件工具
            {probeReady && (
              <span className="cw-pill tone-ok">
                {detectedWorlds.length} 个插件 · 下拉可选 {visibleToolCount}/{totalDetectedTools} 个工具
              </span>
            )}
            {hiddenWorldCount > 0 && (
              <span className="cw-pill">已隐藏 {hiddenWorldCount} 个插件</span>
            )}
          </h3>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }} onClick={(e) => e.stopPropagation()}>
            {hiddenWorldCount > 0 && (
              <button
                type="button"
                className="cw-btn is-ghost is-sm"
                onClick={restoreAllHiddenWorlds}
              >
                <Eye size={12} /> 全部显示
              </button>
            )}
            <button
              type="button"
              className="cw-btn is-ghost is-sm"
              disabled={probing}
              onClick={() => void probeWorlds()}
            >
              <RefreshCw size={12} /> {probing ? '探测中…' : '重新探测'}
            </button>
          </div>
        </div>

        {probeOpen && (
          !probeReady ? (
            <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>
              未能读取宿主插件列表（不影响手填工具名，点「重新探测」可重试）。
            </div>
          ) : detectedWorlds.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--cw-ink-2)' }}>
              暂未检测到带工具的插件。装好插件并启用后，点右上角「重新探测」就会自动列出全部可用工具名，下方工具下拉框也会同步更新。
            </div>
          ) : (
            <div className="cw-stack-sm" style={{ gap: 8 }}>
              <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>
                点击插件行可展开/折叠工具列表；点击工具名可复制；对不需要的插件点「隐藏工具」，会同步从下方工具名下拉框中过滤掉（与日程能力口子共用显隐设置）。
                {copiedTool && <b style={{ marginLeft: 8, color: 'var(--cw-accent-strong)' }}>已复制：{copiedTool}</b>}
              </div>
              {detectedWorlds.map((w) => {
                const isHidden = hiddenWorldSet.has(w.id);
                const isExpanded = Boolean(expandedWorlds[w.id]) && !isHidden;
                return (
                  <div
                    key={w.id}
                    style={{
                      padding: '9px 11px',
                      borderRadius: 'var(--cw-radius-sm)',
                      background: 'var(--cw-surface-muted)',
                      border: '1px solid var(--cw-border)',
                      opacity: isHidden ? 0.9 : 1,
                      display: 'grid',
                      gap: isExpanded ? 8 : 0,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                        cursor: isHidden ? 'default' : 'pointer',
                        userSelect: 'none',
                      }}
                      onClick={() => {
                        if (!isHidden) toggleExpandWorld(w.id);
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        <b style={{ fontSize: 13 }}>{w.label}</b>
                        <span className="cw-tag">{w.id}</span>
                        {w.id === 'chaomuwen-xishuwen' && <span className="cw-pill tone-accent">本插件</span>}
                        <span className={`cw-pill ${w.status === 'active' ? 'tone-ok' : ''}`}>{w.status}</span>
                        <span className="cw-time">{w.tools.length} 个工具</span>
                        {isHidden && <span className="cw-tag">已从下拉隐藏</span>}
                      </div>
                      <button
                        type="button"
                        className="cw-btn is-ghost is-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleHideWorld(w.id);
                        }}
                        title={isHidden ? '恢复在探测区与下方工具名下拉框中显示该插件的工具' : '一键隐藏该插件的所有工具，并从下方工具名下拉框中过滤'}
                      >
                        {isHidden ? <><Eye size={12} /> 显示工具</> : <><EyeOff size={12} /> 隐藏工具</>}
                      </button>
                    </div>
                    {isExpanded && (
                      <div className="cw-tag-row">
                        {w.tools.map((tool) => (
                          <button
                            key={tool}
                            type="button"
                            className="cw-chip"
                            style={{ padding: '2px 8px', fontSize: 11.5 }}
                            onClick={() => copyToolName(tool)}
                            title="点击复制工具名"
                          >
                            {tool}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}
      </section>

      {/* 四、主动开口能力口子（顺手调用内置或外部插件工具，可折叠） */}
      <section className="cw-card cw-stack-sm" style={{ padding: '16px 18px' }}>
        <div
          className="cw-card-head"
          style={{ marginBottom: capsOpen ? 2 : 0, cursor: 'pointer', userSelect: 'none' }}
          onClick={() => setCapsOpen((v) => !v)}
        >
          <h3 className="cw-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', margin: 0 }}>
            {capsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <Plug size={15} style={{ color: 'var(--cw-accent)' }} />
            <span>主动开口能力口子（工具扩展）</span>
            <span className="cw-pill tone-ok">
              已启用 {configDraft.capabilities.filter((c) => c.enabled).length}/{configDraft.capabilities.length} 个
            </span>
          </h3>
          <div style={{ display: 'flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
            <button type="button" className="cw-btn is-sm" onClick={addCapability}>
              <Plus size={13} /> 新增能力口子
            </button>
          </div>
        </div>

        {capsOpen && (
          <>
            <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>
              只在真正触发主动开口时按需拼入，零常驻聊天上下文消耗。可挂载小房间、生图、小灶、QQ、B 站伴侣等任意插件工具。
            </div>
            <div className="cw-stack-sm">
          {configDraft.capabilities.map((slot) => {
            const open = Boolean(openSlots[slot.id]);
            const patchSlot = (patch: Partial<ProactiveCapabilitySlot>) =>
              patchConfig((prev) => ({
                ...prev,
                capabilities: prev.capabilities.map((s) => (s.id === slot.id ? { ...s, ...patch } : s)),
              }));
            const toggleGroup = (gid: ProactiveTriggerGroupId) => {
              const has = slot.triggerGroups.includes(gid);
              patchSlot({
                triggerGroups: has ? slot.triggerGroups.filter((x) => x !== gid) : [...slot.triggerGroups, gid],
              });
            };
            const toggleWindow = (w: TimeWindowTag) => {
              const has = slot.timeWindows.includes(w);
              patchSlot({
                timeWindows: has ? slot.timeWindows.filter((x) => x !== w) : [...slot.timeWindows, w],
              });
            };

            return (
              <div key={slot.id} style={{ border: '1px solid var(--cw-line)', borderRadius: 10, padding: '12px 14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="cw-btn is-ghost is-sm"
                    style={{ padding: '2px 4px', fontWeight: 600, fontSize: 13.5 }}
                    onClick={() => setOpenSlots((prev) => ({ ...prev, [slot.id]: !open }))}
                  >
                    {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <span>{slot.name}</span>
                    {slot.tools.length > 0 && (
                      <span className="cw-pill" style={{ fontSize: 11, fontWeight: 400 }}>{slot.tools.length} 个工具</span>
                    )}
                    <span className="cw-pill" style={{ fontSize: 11, fontWeight: 400 }}>
                      {slot.priority === 'prefer' ? '优先可试' : '按需顺手'}
                    </span>
                  </button>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input
                      type="checkbox"
                      role="switch"
                      className="cw-switch"
                      checked={slot.enabled}
                      onChange={(e) => patchSlot({ enabled: e.target.checked })}
                    />
                    {!slot.builtin && (
                      <button
                        type="button"
                        className="cw-btn is-ghost is-sm"
                        title="删除该能力口子"
                        onClick={() => patchConfig((prev) => ({
                          ...prev,
                          capabilities: prev.capabilities.filter((s) => s.id !== slot.id),
                        }))}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
                {slot.description && !open && (
                  <div style={{ fontSize: 12, color: 'var(--cw-ink-3)', marginTop: 4, paddingLeft: 22 }}>{slot.description}</div>
                )}

                {open && (
                  <div className="cw-stack-sm" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--cw-line)' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(160px, 1fr) minmax(200px, 2fr) minmax(130px, 160px)', gap: 8 }}>
                      <label className="cw-field">
                        <span style={{ fontSize: 12 }}>口子名称</span>
                        <input
                          type="text"
                          className="cw-input"
                          value={slot.name}
                          onChange={(e) => patchSlot({ name: e.target.value })}
                        />
                      </label>
                      <label className="cw-field">
                        <span style={{ fontSize: 12 }}>简介</span>
                        <input
                          type="text"
                          className="cw-input"
                          value={slot.description}
                          onChange={(e) => patchSlot({ description: e.target.value })}
                        />
                      </label>
                      <label className="cw-field">
                        <span style={{ fontSize: 12 }}>触发倾向</span>
                        <select
                          className="cw-input"
                          value={slot.priority}
                          onChange={(e) => patchSlot({ priority: e.target.value === 'prefer' ? 'prefer' : 'optional' })}
                        >
                          <option value="optional">按需顺手</option>
                          <option value="prefer">优先可试</option>
                        </select>
                      </label>
                    </div>

                    <div className="cw-stack-sm" style={{ gap: 5 }}>
                      <span style={{ fontSize: 12, color: 'var(--cw-ink-2)' }}>适用由头（不选表示全部主动开口都可用）</span>
                      <div className="cw-chips">
                        {triggerGroups.map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            className={`cw-chip${slot.triggerGroups.includes(g.id) ? ' is-active' : ''}`}
                            style={{ fontSize: 11.5 }}
                            onClick={() => toggleGroup(g.id)}
                          >
                            {g.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="cw-stack-sm" style={{ gap: 5 }}>
                      <span style={{ fontSize: 12, color: 'var(--cw-ink-2)' }}>适用时段（不选表示全天）</span>
                      <div className="cw-chips">
                        {(Object.keys(WINDOW_LABELS) as TimeWindowTag[]).map((w) => (
                          <button
                            key={w}
                            type="button"
                            className={`cw-chip${slot.timeWindows.includes(w) ? ' is-active' : ''}`}
                            style={{ fontSize: 11.5 }}
                            onClick={() => toggleWindow(w)}
                          >
                            {WINDOW_LABELS[w]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <ProactiveToolStepsEditor
                      title="开口时推荐工具"
                      steps={slot.tools}
                      visibleWorlds={visibleWorlds}
                      detectedTools={detectedToolSet}
                      probeReady={probeReady}
                      onChange={(tools) => patchSlot({ tools })}
                    />

                    <label className="cw-field">
                      <span style={{ fontSize: 12 }}>一句话使用约定（发给角色看）</span>
                      <input
                        type="text"
                        className="cw-input"
                        placeholder="如：觉得应景再顺手调用，不用每次硬用"
                        value={slot.promptNote}
                        onChange={(e) => patchSlot({ promptNote: e.target.value })}
                      />
                    </label>
                  </div>
                )}
              </div>
            );
          })}
            </div>
          </>
        )}
      </section>

      {/* 五、自定义主动开口规则（可折叠） */}
      <section className="cw-card cw-stack-sm" style={{ padding: '16px 18px' }}>
        <div
          className="cw-card-head"
          style={{ marginBottom: rulesOpen ? 2 : 0, cursor: 'pointer', userSelect: 'none' }}
          onClick={() => setRulesOpen((v) => !v)}
        >
          <h3 className="cw-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', margin: 0 }}>
            {rulesOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <Wrench size={15} style={{ color: 'var(--cw-accent)' }} />
            <span>自定义主动开口规则</span>
            <span className="cw-pill" style={{ fontSize: 11.5 }}>{configDraft.customRules.length} 条</span>
          </h3>
          <div onClick={(e) => e.stopPropagation()}>
            <button type="button" className="cw-btn is-sm" onClick={addCustomRule}>
              <Plus size={13} /> 新建自定义规则
            </button>
          </div>
        </div>

        {rulesOpen && (
          <>
            <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>
              自由编排角色在指定星期、时间窗与沉默条件下的专属主动开口，并可绑定任意插件工具。
            </div>

        {configDraft.customRules.length === 0 ? (
          <div className="cw-empty" style={{ padding: '20px 14px' }}>
            还没有自定义主动开口规则。点右上角「新建自定义规则」，例如「下午四点提醒喝水并附张摸鱼近照」或「周末邀你出门」。
          </div>
        ) : (
          <div className="cw-stack-sm">
            {configDraft.customRules.map((rule) => {
              const open = Boolean(openRules[rule.id]);
              const patchRule = (patch: Partial<CustomProactiveRule>) =>
                patchConfig((prev) => ({
                  ...prev,
                  customRules: prev.customRules.map((r) => (r.id === rule.id ? { ...r, ...patch } : r)),
                }));
              const toggleDay = (d: number) => {
                const has = rule.days.includes(d);
                patchRule({
                  days: has ? rule.days.filter((x) => x !== d) : [...rule.days, d].sort((a, b) => a - b),
                });
              };
              const dayText = rule.days.length === 0
                ? '每天'
                : rule.days.map((d) => `周${WEEKDAY_LABELS[d]}`).join('/');

              return (
                <div key={rule.id} style={{ border: '1px solid var(--cw-line)', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="cw-btn is-ghost is-sm"
                      style={{ padding: '2px 4px', fontWeight: 600, fontSize: 13.5 }}
                      onClick={() => setOpenRules((prev) => ({ ...prev, [rule.id]: !open }))}
                    >
                      {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      <span>{rule.name}</span>
                      <span className="cw-pill" style={{ fontSize: 11, fontWeight: 400 }}>{dayText} {rule.start}-{rule.end}</span>
                      {rule.tools.length > 0 && (
                        <span className="cw-pill tone-accent" style={{ fontSize: 11, fontWeight: 400 }}>{rule.tools.length} 个工具</span>
                      )}
                    </button>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        className="cw-btn is-ghost is-sm"
                        title="演练这条规则的打分与拼词"
                        disabled={previewBusy}
                        onClick={() => void runPreview({ customRuleId: rule.id })}
                      >
                        <Eye size={12} /> 演练
                      </button>
                      <button
                        type="button"
                        className="cw-btn is-ghost is-sm"
                        title="立刻按这条规则主动唤醒一次"
                        disabled={sendBusy}
                        onClick={() => void runTestSend({ customRuleId: rule.id })}
                      >
                        <Play size={12} /> 试推
                      </button>
                      <input
                        type="checkbox"
                        role="switch"
                        className="cw-switch"
                        checked={rule.enabled}
                        onChange={(e) => patchRule({ enabled: e.target.checked })}
                      />
                      <button
                        type="button"
                        className="cw-btn is-ghost is-sm"
                        title="删除规则"
                        onClick={() => patchConfig((prev) => ({
                          ...prev,
                          customRules: prev.customRules.filter((r) => r.id !== rule.id),
                        }))}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  {!open && (
                    <div style={{ fontSize: 12, color: 'var(--cw-ink-3)', marginTop: 4, paddingLeft: 22 }}>
                      {rule.reason}
                    </div>
                  )}

                  {open && (
                    <div className="cw-stack-sm" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--cw-line)' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(160px, 1fr) minmax(240px, 2fr)', gap: 8 }}>
                        <label className="cw-field">
                          <span style={{ fontSize: 12 }}>规则名称</span>
                          <input
                            type="text"
                            className="cw-input"
                            value={rule.name}
                            onChange={(e) => patchRule({ name: e.target.value })}
                          />
                        </label>
                        <label className="cw-field">
                          <span style={{ fontSize: 12 }}>第一人称由头与开口引导</span>
                          <input
                            type="text"
                            className="cw-input"
                            value={rule.reason}
                            onChange={(e) => patchRule({ reason: e.target.value })}
                          />
                        </label>
                      </div>

                      <div className="cw-stack-sm" style={{ gap: 5 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 12, color: 'var(--cw-ink-2)' }}>适用星期（不选表示每天）</span>
                          <button type="button" className="cw-btn is-ghost is-sm" style={{ padding: '1px 6px', fontSize: 11 }} onClick={() => patchRule({ days: [] })}>每天</button>
                          <button type="button" className="cw-btn is-ghost is-sm" style={{ padding: '1px 6px', fontSize: 11 }} onClick={() => patchRule({ days: [1, 2, 3, 4, 5] })}>工作日</button>
                          <button type="button" className="cw-btn is-ghost is-sm" style={{ padding: '1px 6px', fontSize: 11 }} onClick={() => patchRule({ days: [0, 6] })}>周末</button>
                        </div>
                        <div className="cw-chips">
                          {WEEKDAY_LABELS.map((label, d) => (
                            <button
                              key={d}
                              type="button"
                              className={`cw-chip${rule.days.includes(d) ? ' is-active' : ''}`}
                              style={{ fontSize: 11.5 }}
                              onClick={() => toggleDay(d)}
                            >
                              周{label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
                        <label className="cw-field">
                          <span style={{ fontSize: 12 }}>开始时间</span>
                          <input type="time" className="cw-input" value={rule.start} onChange={(e) => patchRule({ start: e.target.value })} />
                        </label>
                        <label className="cw-field">
                          <span style={{ fontSize: 12 }}>结束时间</span>
                          <input type="time" className="cw-input" value={rule.end} onChange={(e) => patchRule({ end: e.target.value })} />
                        </label>
                        <label className="cw-field">
                          <span style={{ fontSize: 12 }}>至少没聊（分钟）</span>
                          <input
                            type="number"
                            className="cw-input"
                            min={0}
                            max={1440}
                            value={rule.minIdleMinutes}
                            onChange={(e) => patchRule({ minIdleMinutes: Math.max(0, Math.min(1440, Number(e.target.value) || 0)) })}
                          />
                        </label>
                        <label className="cw-field">
                          <span style={{ fontSize: 12 }}>冷却（小时）</span>
                          <input
                            type="number"
                            className="cw-input"
                            min={1}
                            max={168}
                            value={rule.cooldownHours}
                            onChange={(e) => patchRule({ cooldownHours: Math.max(1, Math.min(168, Number(e.target.value) || 24)) })}
                          />
                        </label>
                        <label className="cw-field">
                          <span style={{ fontSize: 12 }}>显著性（{rule.salience.toFixed(2)}）</span>
                          <select
                            className="cw-input"
                            value={rule.salience >= 0.9 ? '0.94' : rule.salience >= 0.75 ? '0.78' : '0.62'}
                            onChange={(e) => patchRule({ salience: Number(e.target.value) })}
                          >
                            <option value="0.62">普通（0.62）</option>
                            <option value="0.78">重要（0.78）</option>
                            <option value="0.94">高优先（0.94）</option>
                          </select>
                        </label>
                      </div>

                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--cw-ink-2)' }}>
                        <input
                          type="checkbox"
                          checked={rule.bypassRecentChat === true}
                          onChange={(e) => patchRule({ bypassRecentChat: e.target.checked })}
                        />
                        <span>绕过“刚聊过”打扰成本（仍严格遵守睡眠、免打扰与静默窗口）</span>
                      </label>

                      <ProactiveToolStepsEditor
                        title="本规则专属工具步骤"
                        steps={rule.tools}
                        visibleWorlds={visibleWorlds}
                        detectedTools={detectedToolSet}
                        probeReady={probeReady}
                        onChange={(tools) => patchRule({ tools })}
                      />

                      <label className="cw-field">
                        <span style={{ fontSize: 12 }}>补充小约定（可选）</span>
                        <input
                          type="text"
                          className="cw-input"
                          placeholder="如：语气轻松点，问完记得提醒我站起来活动一下"
                          value={rule.promptNote ?? ''}
                          onChange={(e) => patchRule({ promptNote: e.target.value })}
                        />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
          </>
        )}
      </section>
    </div>
  );
}
