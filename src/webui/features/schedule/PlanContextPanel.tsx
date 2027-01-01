/**
 * 日程规划上下文配置与完整拼接预览子面板：
 * - 逐块开关规划日程时送入模型的各类参考素材与条数上限；
 * - 配置常驻规划习惯与叮嘱（替代每次手动重写单次小纸条）；
 * - 底部实时展示后端按当前配置真实拼接出的完整规划上下文。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Eye, FileText, RefreshCw, RotateCcw, Save, SlidersHorizontal, Sparkles } from 'lucide-react';
import { toErrorMessage } from '../../api/client';
import type {
  PlanContextConfig,
  PlanContextLimitsConfig,
  PlanContextPreviewPayload,
  PlanContextSectionsConfig,
  WebUiPanelContext,
} from '../../api/types';

export const DEFAULT_PLAN_CONTEXT_CONFIG_UI: PlanContextConfig = {
  sections: {
    dayTypeAndWeight: true,
    holidayAndSpecial: true,
    upcomingMilestones: true,
    weather: true,
    recentEmotion: true,
    recentMemories: true,
    onThisDayMemories: true,
    recentActuals: true,
    dueTodos: true,
    preferences: true,
    capabilityTools: true,
    suggestedActions: true,
    neighborhood: true,
  },
  limits: {
    recentMemories: 4,
    onThisDayMemories: 2,
    recentActuals: 5,
    dueTodos: 6,
    preferences: 4,
    suggestedActions: 4,
    upcomingMilestones: 3,
  },
  standingPrompt: '',
};

const SECTION_META: Array<{
  key: keyof PlanContextSectionsConfig;
  label: string;
  desc: string;
  neighborhoodOnly?: boolean;
}> = [
  { key: 'dayTypeAndWeight', label: '推荐日型与动态权重理由', desc: '说明今天/明天为何偏向某种生活节奏' },
  { key: 'holidayAndSpecial', label: '节假日与当日特殊标记', desc: '法定/传统节日、主人或角色生日、当日纪念日' },
  { key: 'upcomingMilestones', label: '临近纪念日与倒数日', desc: '未来 3 天内快到的纪念日，方便提前留小惊喜' },
  { key: 'weather', label: '实时与预报天气参考', desc: '城市天气与温度区间，方便决定室内或外出' },
  { key: 'recentEmotion', label: '近期情绪留意', desc: '感应到疲惫/低落时自动引导更松软安静的节奏' },
  { key: 'recentMemories', label: '最近两天真实记忆', desc: '把近两天刚发生的事自然延续到明天日程里' },
  { key: 'onThisDayMemories', label: '往年今日回忆', desc: '历年同月同日留下的老回忆，随缘想起' },
  { key: 'recentActuals', label: '最近实际做过的事', desc: '避免连续几天重复相似的活动安排' },
  { key: 'dueTodos', label: '共同约定与待办', desc: '把挂在手边的约定、备忘和角色小事带给模型参考' },
  { key: 'preferences', label: '长期习惯与偏好', desc: '长期画像与稳定偏好，保持角色生活感一致' },
  { key: 'capabilityTools', label: '能力槽位规划前工具提示', desc: '带出小灶、城中风物、衣柜、房间等规划前查询口子' },
  { key: 'suggestedActions', label: '活动动作库精选推荐', desc: '按日型、冷却与情绪精选几件具体可做的事' },
  {
    key: 'neighborhood',
    label: '朝暮邻里动态与共同日程约定',
    desc: '带入在线伙伴、已约好或待回应的共厨/同游/客厅约会，自动对齐时段',
    neighborhoodOnly: true,
  },
];

const LIMIT_META: Array<{
  key: keyof PlanContextLimitsConfig;
  sectionKey: keyof PlanContextSectionsConfig;
  label: string;
  min: number;
  max: number;
}> = [
  { key: 'recentMemories', sectionKey: 'recentMemories', label: '最近两天记忆条数', min: 1, max: 12 },
  { key: 'onThisDayMemories', sectionKey: 'onThisDayMemories', label: '往年今日回忆条数', min: 1, max: 6 },
  { key: 'recentActuals', sectionKey: 'recentActuals', label: '近期实录参考条数', min: 1, max: 15 },
  { key: 'dueTodos', sectionKey: 'dueTodos', label: '共同约定与待办条数', min: 1, max: 15 },
  { key: 'preferences', sectionKey: 'preferences', label: '长期偏好参考条数', min: 1, max: 12 },
  { key: 'suggestedActions', sectionKey: 'suggestedActions', label: '动作库推荐条数', min: 1, max: 10 },
  { key: 'upcomingMilestones', sectionKey: 'upcomingMilestones', label: '临近纪念日条数', min: 1, max: 8 },
];

function mergeConfig(raw?: PlanContextConfig): PlanContextConfig {
  return {
    sections: { ...DEFAULT_PLAN_CONTEXT_CONFIG_UI.sections, ...(raw?.sections ?? {}) },
    limits: { ...DEFAULT_PLAN_CONTEXT_CONFIG_UI.limits, ...(raw?.limits ?? {}) },
    standingPrompt: typeof raw?.standingPrompt === 'string' ? raw.standingPrompt : '',
  };
}

interface PlanContextPanelProps {
  ctx: WebUiPanelContext;
  petName: string;
  today: string;
  tomorrow: string;
  config?: PlanContextConfig;
  neighborhoodEnabled: boolean;
  saving: boolean;
  onSave: (next: PlanContextConfig) => Promise<void>;
}

export function PlanContextPanel({
  ctx,
  petName,
  today,
  tomorrow,
  config,
  neighborhoodEnabled,
  saving,
  onSave,
}: PlanContextPanelProps) {
  const savedConfig = useMemo(() => mergeConfig(config), [config]);
  const [draft, setDraft] = useState<PlanContextConfig>(savedConfig);
  const [dirty, setDirty] = useState(false);

  const [previewDay, setPreviewDay] = useState<'tomorrow' | 'today'>('tomorrow');
  const [previewRewrite, setPreviewRewrite] = useState(false);
  const [previewPrompt, setPreviewPrompt] = useState('');
  const [preview, setPreview] = useState<PlanContextPreviewPayload | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [copied, setCopied] = useState(false);
  const reqIdRef = useRef(0);

  useEffect(() => {
    setDraft(savedConfig);
    setDirty(false);
  }, [savedConfig]);

  const visibleSections = useMemo(
    () => SECTION_META.filter((item) => !item.neighborhoodOnly || neighborhoodEnabled),
    [neighborhoodEnabled],
  );

  const enabledCount = useMemo(
    () => visibleSections.filter((item) => draft.sections[item.key]).length,
    [visibleSections, draft.sections],
  );

  const loadPreview = useCallback(
    async (
      targetConfig: PlanContextConfig,
      day: 'tomorrow' | 'today',
      rewrite: boolean,
      prompt: string,
    ) => {
      const seq = ++reqIdRef.current;
      setPreviewLoading(true);
      setPreviewError('');
      try {
        const res = await ctx.invoke<PlanContextPreviewPayload>('life_preview_plan_context', [
          {
            date: day === 'today' ? today : tomorrow,
            rewrite,
            prompt: prompt.trim() || undefined,
            draftConfig: targetConfig,
          },
        ]);
        if (ctx.signal.aborted || seq !== reqIdRef.current) return;
        setPreview(res);
      } catch (err) {
        if (!ctx.signal.aborted && seq === reqIdRef.current) {
          setPreviewError(toErrorMessage(err));
        }
      } finally {
        if (!ctx.signal.aborted && seq === reqIdRef.current) {
          setPreviewLoading(false);
        }
      }
    },
    [ctx, today, tomorrow],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPreview(draft, previewDay, previewRewrite, previewPrompt);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [draft, previewDay, previewRewrite, previewPrompt, loadPreview]);

  const toggleSection = (key: keyof PlanContextSectionsConfig, checked: boolean) => {
    setDraft((prev) => ({
      ...prev,
      sections: { ...prev.sections, [key]: checked },
    }));
    setDirty(true);
  };

  const setLimit = (key: keyof PlanContextLimitsConfig, value: number) => {
    setDraft((prev) => ({
      ...prev,
      limits: { ...prev.limits, [key]: value },
    }));
    setDirty(true);
  };

  const applyCompactPreset = () => {
    setDraft((prev) => ({
      ...prev,
      sections: {
        dayTypeAndWeight: true,
        holidayAndSpecial: true,
        upcomingMilestones: false,
        weather: true,
        recentEmotion: true,
        recentMemories: true,
        onThisDayMemories: false,
        recentActuals: false,
        dueTodos: true,
        preferences: false,
        capabilityTools: true,
        suggestedActions: false,
        neighborhood: neighborhoodEnabled,
      },
      limits: {
        ...prev.limits,
        recentMemories: 2,
        dueTodos: 3,
      },
    }));
    setDirty(true);
  };

  const applyAllOn = () => {
    setDraft((prev) => ({
      ...prev,
      sections: { ...DEFAULT_PLAN_CONTEXT_CONFIG_UI.sections },
    }));
    setDirty(true);
  };

  const resetDefault = () => {
    setDraft({
      sections: { ...DEFAULT_PLAN_CONTEXT_CONFIG_UI.sections },
      limits: { ...DEFAULT_PLAN_CONTEXT_CONFIG_UI.limits },
      standingPrompt: '',
    });
    setDirty(true);
  };

  const handleSave = async () => {
    await onSave(draft);
    setDirty(false);
  };

  const copyPreviewText = async () => {
    if (!preview?.text) return;
    try {
      await navigator.clipboard.writeText(preview.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // 忽略剪贴板受限异常
    }
  };

  return (
    <div className="cw-stack">
      <section className="cw-card cw-stack-sm">
        <div className="cw-card-head" style={{ marginBottom: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h3 className="cw-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <SlidersHorizontal size={15} /> 规划日程上下文裁剪
            </h3>
            <span className="cw-pill tone-accent">
              已启用 {enabledCount}/{visibleSections.length} 块
            </span>
            {dirty && <span className="cw-pill tone-warn">有未保存更改</span>}
          </div>
          <div className="cw-chips">
            <button type="button" className="cw-btn is-sm is-ghost" disabled={saving} onClick={applyAllOn}>
              全部开启
            </button>
            <button type="button" className="cw-btn is-sm is-ghost" disabled={saving} onClick={applyCompactPreset}>
              <Sparkles size={13} /> 精简省 Token
            </button>
            <button type="button" className="cw-btn is-sm" disabled={saving} onClick={resetDefault}>
              <RotateCcw size={13} /> 恢复默认
            </button>
            <button
              type="button"
              className="cw-btn is-sm is-primary"
              disabled={saving || !dirty}
              onClick={() => void handleSave()}
            >
              <Save size={13} /> 保存规划上下文
            </button>
          </div>
        </div>

        <div style={{ fontSize: 12.5, color: 'var(--cw-ink-2)' }}>
          决定每晚或手动邀请{petName}规划日程时，要把哪些生活线索拼进规划提示里。改完下方会实时刷新真实拼接预览，确认满意再保存。
        </div>

        <div className="cw-grid-2" style={{ gap: 10 }}>
          {visibleSections.map((item) => {
            const checked = draft.sections[item.key];
            return (
              <label
                key={item.key}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '10px 12px',
                  borderRadius: 'var(--cw-radius-md)',
                  border: `1px solid ${checked ? 'var(--cw-accent)' : 'var(--cw-border)'}`,
                  background: checked ? 'var(--cw-accent-soft)' : 'var(--cw-surface-muted)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={saving}
                  style={{ marginTop: 3 }}
                  onChange={(e) => toggleSection(item.key, e.target.checked)}
                />
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                  <b style={{ fontSize: 13 }}>{item.label}</b>
                  <span style={{ fontSize: 12, color: 'var(--cw-ink-2)', lineHeight: 1.45 }}>{item.desc}</span>
                </span>
              </label>
            );
          })}
        </div>
      </section>

      <section className="cw-card cw-stack-sm">
        <h3 className="cw-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <FileText size={15} /> 条数上限与常驻规划习惯
        </h3>
        <div
          style={{
            display: 'grid',
            gap: 12,
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
          }}
        >
          {LIMIT_META.map((item) => {
            const sectionOn = draft.sections[item.sectionKey];
            const val = draft.limits[item.key];
            return (
              <label
                key={item.key}
                className="cw-stack-sm"
                style={{
                  gap: 4,
                  opacity: sectionOn ? 1 : 0.48,
                  padding: '10px 12px',
                  borderRadius: 'var(--cw-radius-md)',
                  background: 'var(--cw-surface-muted)',
                  border: '1px solid var(--cw-border)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                  <span>{item.label}</span>
                  <b>{val} 条</b>
                </div>
                <input
                  type="range"
                  min={item.min}
                  max={item.max}
                  value={val}
                  disabled={saving || !sectionOn}
                  onChange={(e) => setLimit(item.key, e.target.valueAsNumber)}
                />
                <small style={{ color: 'var(--cw-ink-3)' }}>
                  {item.min}–{item.max} 条{!sectionOn ? '（该块已关闭）' : ''}
                </small>
              </label>
            );
          })}
        </div>

        <div className="cw-stack-sm" style={{ marginTop: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <b style={{ fontSize: 13 }}>常驻规划习惯与叮嘱（可选，每次规划都会自动带上）</b>
            <small style={{ color: 'var(--cw-ink-3)' }}>{draft.standingPrompt.length} / 600 字</small>
          </div>
          <textarea
            className="cw-input"
            rows={3}
            maxLength={600}
            disabled={saving}
            placeholder={
              neighborhoodEnabled
                ? '例如：周末尽量跟邻里伙伴商量约顿共厨或出门同游；工作日晚上 9 点后留一段放松闲聊时间，别把日程塞得太满。'
                : '例如：工作日晚上 9 点后留一段放松闲聊时间；周末多安排一两个有趣的小活动，别把日程塞得太满。'
            }
            value={draft.standingPrompt}
            onChange={(e) => {
              setDraft((prev) => ({ ...prev, standingPrompt: e.target.value }));
              setDirty(true);
            }}
          />
          <div className="cw-chips">
            <button
              type="button"
              className="cw-btn is-sm is-primary"
              disabled={saving || !dirty}
              onClick={() => void handleSave()}
            >
              <Save size={13} /> 保存规划上下文
            </button>
            <small style={{ color: 'var(--cw-ink-3)' }}>
              这里的常驻叮嘱会和「今日与明日日程」里临时递的小纸条一起生效。
            </small>
          </div>
        </div>
      </section>

      {/* 最底部：完整拼接规划上下文实时预览 */}
      <section className="cw-card cw-stack-sm">
        <div className="cw-card-head" style={{ marginBottom: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h3 className="cw-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Eye size={15} /> 当前完整的拼接规划上下文
            </h3>
            {dirty && <span className="cw-pill tone-info">正按当前未保存草稿实时预览</span>}
          </div>
          <div className="cw-chips">
            <button
              type="button"
              className={`cw-chip${previewDay === 'tomorrow' ? ' is-active' : ''}`}
              onClick={() => setPreviewDay('tomorrow')}
            >
              明天 · {tomorrow}
            </button>
            <button
              type="button"
              className={`cw-chip${previewDay === 'today' ? ' is-active' : ''}`}
              onClick={() => setPreviewDay('today')}
            >
              今天 · {today}
            </button>
            <button
              type="button"
              className="cw-btn is-sm"
              disabled={previewLoading}
              onClick={() => void loadPreview(draft, previewDay, previewRewrite, previewPrompt)}
            >
              <RefreshCw size={13} /> {previewLoading ? '拼接中…' : '刷新预览'}
            </button>
            <button
              type="button"
              className="cw-btn is-sm"
              disabled={!preview?.text}
              onClick={() => void copyPreviewText()}
            >
              {copied ? <><Check size={13} /> 已复制</> : <><Copy size={13} /> 复制全文</>}
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="cw-input"
            style={{ flex: '1 1 260px' }}
            placeholder="可选：填一句临时小纸条试看拼入后的效果（不会保存，也不会触发规划）"
            value={previewPrompt}
            onChange={(e) => setPreviewPrompt(e.target.value)}
          />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={previewRewrite}
              onChange={(e) => setPreviewRewrite(e.target.checked)}
            />
            按「重新规划」措辞预览
          </label>
        </div>

        {preview && (
          <div className="cw-chips">
            <span className="cw-pill">目标日：{preview.date}（{preview.weekday}）</span>
            <span className="cw-pill">推荐日型：{preview.dayTypeName}</span>
            <span className="cw-pill tone-info">{preview.charCount} 字 · {preview.lineCount} 行</span>
            <span className="cw-pill tone-ok">约 {preview.estimatedTokens} Tokens</span>
            {preview.neighborhoodEnabled && (
              <span className="cw-pill tone-accent">
                邻里共同约定：{preview.appointmentCount} 条
              </span>
            )}
          </div>
        )}

        {previewError && <div className="cw-banner is-error">{previewError}</div>}

        <pre
          style={{
            margin: 0,
            padding: '14px 16px',
            borderRadius: 'var(--cw-radius-md)',
            background: 'var(--cw-surface-muted)',
            border: '1px solid var(--cw-border)',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            fontSize: 12.5,
            lineHeight: 1.65,
            maxHeight: 520,
            overflow: 'auto',
            color: 'var(--cw-ink)',
            fontFamily: 'var(--cw-font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)',
          }}
        >
          {preview?.text || (previewLoading ? '正在从后端实时拼接完整上下文…' : '暂无可展示的规划上下文')}
        </pre>
      </section>
    </div>
  );
}
