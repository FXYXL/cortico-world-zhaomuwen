/**
 * 日程中心主模块：
 * 集成「今日与明日日程 / 日型与动态权重 / 能力与工具口子 / 节奏预设」四个子页签。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { getViewCache, setViewCache } from '../../utils/viewCache';
import {
  Blocks,
  CalendarClock,
  CheckCircle2,
  Edit3,
  FileText,
  Plus,
  RefreshCw,
  Save,
  Scissors,
  Send,
  Sliders,
  Sparkles,
  Trash2,
  Wand2,
  Zap,
} from 'lucide-react';
import { toErrorMessage } from '../../api/client';
import type {
  DayPlan,
  DayTypeDef,
  LifeCapabilitiesConfig,
  LifeOverviewPayload,
  LifePlanItem,
  LifeSegmentSpeakMode,
  PlanCategoryDef,
  PlanContextConfig,
  PlanItemCategory,
  ReminderStylePreset,
} from '../../api/types';
import type { ModuleRuntimeProps } from '../../shell/types';
import { CapabilitiesPanel } from './CapabilitiesPanel';
import { DayTypesPanel } from './DayTypesPanel';
import { PlanContextPanel } from './PlanContextPanel';

type ScheduleTab = 'day' | 'daytypes' | 'capabilities' | 'context' | 'rhythm';

const FALLBACK_CATEGORIES: PlanCategoryDef[] = [
  { id: 'sleep', label: '睡眠', color: 'plum', behavior: 'asleep', allowFreeWake: false, keywords: [], builtin: true },
  { id: 'meal', label: '三餐', color: 'amber', behavior: 'free', allowFreeWake: true, keywords: [], builtin: true },
  { id: 'work', label: '工作', color: 'slate', behavior: 'busy', allowFreeWake: false, keywords: [], builtin: true },
  { id: 'commute', label: '出行', color: 'slate', behavior: 'busy', allowFreeWake: false, keywords: [], builtin: true },
  { id: 'outing', label: '外出', color: 'sage', behavior: 'free', allowFreeWake: true, keywords: [], builtin: true },
  { id: 'entertainment', label: '娱乐', color: 'accent', behavior: 'free', allowFreeWake: true, keywords: [], builtin: true },
  { id: 'personal', label: '日常', color: 'teal', behavior: 'free', allowFreeWake: true, keywords: [], builtin: true },
];

function parseHm(hm: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm || '');
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

function formatHm(min: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(min)));
  if (clamped === 1440) return '24:00';
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

type SegmentDrawerMode = 'edit' | 'split' | 'invite';

interface SplitSubDraft {
  start: string;
  end: string;
  activity: string;
  category: PlanItemCategory;
  location: string;
  detail: string;
  outfit: string;
  scene: string;
  roomPose: string;
}

/** 将一个时段均分为 count 个连续子段作为默认拆细草稿。 */
function makeEvenSplitDrafts(item: LifePlanItem, count = 2): SplitSubDraft[] {
  const s = parseHm(item.start);
  const rawE = parseHm(item.end);
  const e = rawE === 0 && s > 0 ? 1440 : rawE;
  const n = Math.max(2, Math.min(6, count));
  const span = Math.max(n, e - s);
  const drafts: SplitSubDraft[] = [];
  for (let i = 0; i < n; i += 1) {
    const segS = i === 0 ? s : Math.round(s + (span * i) / n);
    const segE = i === n - 1 ? e : Math.round(s + (span * (i + 1)) / n);
    drafts.push({
      start: formatHm(segS),
      end: formatHm(Math.max(segS + 1, segE)),
      activity: i === 0 ? item.activity : `${item.activity}（续）`,
      category: item.category,
      location: item.location || '房间里',
      detail: i === 0 ? (item.detail || '') : '',
      outfit: item.outfit || '',
      scene: item.scene || '',
      roomPose: item.roomPose || '',
    });
  }
  return drafts;
}

export function ScheduleView({ ctx, dashboard, navigate, initialSubTab, navigationId, refreshDashboard, petDisplayName }: ModuleRuntimeProps) {
  const spotLabels = dashboard?.roomSpotLabels;
  const poseLabels = dashboard?.roomPoseLabels;
  const formatLoc = (raw?: string) => {
    const text = (raw || '').trim();
    if (!text) return '';
    const lower = text.toLowerCase();
    return spotLabels?.[text] || spotLabels?.[lower] || spotLabels?.[lower.replace(/^spot-/, '')] || text;
  };
  const formatPose = (raw?: string) => {
    const text = (raw || '').trim();
    if (!text) return '';
    return poseLabels?.[text] || poseLabels?.[text.toLowerCase()] || text;
  };
  const petName = petDisplayName || '她';
  const [tab, setTab] = useState<ScheduleTab>(() => {
    if (
      initialSubTab === 'day'
      || initialSubTab === 'daytypes'
      || initialSubTab === 'capabilities'
      || initialSubTab === 'context'
      || initialSubTab === 'rhythm'
    ) {
      return initialSubTab;
    }
    return 'day';
  });

  useEffect(() => {
    if (
      initialSubTab === 'day'
      || initialSubTab === 'daytypes'
      || initialSubTab === 'capabilities'
      || initialSubTab === 'context'
      || initialSubTab === 'rhythm'
    ) {
      setTab(initialSubTab);
      setEditingPlan(false);
    }
  }, [initialSubTab, navigationId]);

  const cachedLife = getViewCache<LifeOverviewPayload>('life_overview');
  const [data, setData] = useState<LifeOverviewPayload | null>(cachedLife);
  const [loading, setLoading] = useState<boolean>(!cachedLife);
  const [error, setError] = useState<string>('');
  const [notice, setNotice] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);

  const [selectedDay, setSelectedDay] = useState<'today' | 'tomorrow'>('today');
  const [editingPlan, setEditingPlan] = useState<boolean>(false);
  const [draftTitle, setDraftTitle] = useState<string>('');
  const [draftMood, setDraftMood] = useState<string>('');
  const [draftDayTypeId, setDraftDayTypeId] = useState<string>('');
  const [draftItems, setDraftItems] = useState<LifePlanItem[]>([]);

  /** 邀请写日程 / 立即轻唤共用的可选小纸条 */
  const [planPrompt, setPlanPrompt] = useState<string>('');

  /** 单段行内操作抽屉状态（改这段 / 拆细这段 / 邀她细化这段） */
  const [activeSegIdx, setActiveSegIdx] = useState<number | null>(null);
  const [activeSegMode, setActiveSegMode] = useState<SegmentDrawerMode>('edit');
  const [segDraft, setSegDraft] = useState<LifePlanItem | null>(null);
  const [segSplitDrafts, setSegSplitDrafts] = useState<SplitSubDraft[]>([]);
  const [segNotify, setSegNotify] = useState<boolean>(false);
  const [segNotifyNote, setSegNotifyNote] = useState<string>('');
  const [segInvitePrompt, setSegInvitePrompt] = useState<string>('');
  const segRowRefs = useRef<Record<number, HTMLDivElement | null>>({});

  /** 快速记实录表单 */
  const [logActivity, setLogActivity] = useState<string>('');
  const [logNote, setLogNote] = useState<string>('');
  const [logRemember, setLogRemember] = useState<boolean>(false);
  const [logFelt, setLogFelt] = useState<string>('');

  /** 节奏表单状态 */
  const [planTimeInput, setPlanTimeInput] = useState<string>('21:30');
  const [freeSlotsInput, setFreeSlotsInput] = useState<string>('10:30,15:30,20:30');
  const [busyCallInput, setBusyCallInput] = useState<boolean>(false);
  const [segmentNotifyModeInput, setSegmentNotifyModeInput] = useState<'flush' | 'debounce' | 'off'>('flush');
  const [segmentSpeakModeInput, setSegmentSpeakModeInput] = useState<LifeSegmentSpeakMode>(cachedLife?.rhythmConfig.lifeSegmentSpeakMode ?? 'natural');

  const load = useCallback(async () => {
    if (!getViewCache<LifeOverviewPayload>('life_overview')) setLoading(true);
    setError('');
    try {
      const res = await ctx.invoke<LifeOverviewPayload>('life_overview');
      if (ctx.signal.aborted) return;
      setViewCache('life_overview', res);
      setData(res);
      setPlanTimeInput(res.rhythmConfig.lifePlanTime || '21:30');
      setFreeSlotsInput(res.rhythmConfig.lifeFreeSlots || '');
      setBusyCallInput(res.rhythmConfig.lifeFreeBusyCall === true);
      setSegmentNotifyModeInput(res.rhythmConfig.lifeSegmentNotifyMode || 'flush');
      setSegmentSpeakModeInput(res.rhythmConfig.lifeSegmentSpeakMode ?? 'natural');
    } catch (err) {
      if (!ctx.signal.aborted) setError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted) setLoading(false);
    }
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  const activePlan: DayPlan | null = selectedDay === 'today' ? data?.todayPlan ?? null : data?.tomorrowPlan ?? null;
  const activeDate = selectedDay === 'today' ? data?.today ?? '' : data?.tomorrow ?? '';

  const nowMinutes = useMemo(() => parseHm(data?.nowTime || '00:00'), [data?.nowTime]);
  const categories = useMemo(
    () => (data?.capabilities?.categories?.length ? data.capabilities.categories : FALLBACK_CATEGORIES),
    [data?.capabilities?.categories],
  );
  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories],
  );
  const categoryLabelOf = (catId: string) => categoryMap.get(catId)?.label || catId || '日常';
  const categoryToneOf = (catId: string) => categoryMap.get(catId)?.color || '';

  const startEdit = () => {
    if (!activePlan) {
      setDraftTitle('');
      setDraftMood('平静');
      setDraftDayTypeId(data?.dayTypes.find((d) => d.enabled)?.id || 'companion');
      setDraftItems([
        { start: '00:00', end: '08:00', activity: '睡觉', category: 'sleep', location: '床' },
        { start: '08:00', end: '12:00', activity: '上午安排', category: 'personal', location: '房间里' },
        { start: '12:00', end: '13:30', activity: '吃午饭', category: 'meal', location: '饭桌' },
        { start: '13:30', end: '18:30', activity: '下午自由安排', category: 'entertainment', location: '房间里' },
        { start: '18:30', end: '19:30', activity: '吃晚饭', category: 'meal', location: '饭桌' },
        { start: '19:30', end: '23:30', activity: '晚间陪伴', category: 'entertainment', location: '屏幕边' },
        { start: '23:30', end: '24:00', activity: '睡觉', category: 'sleep', location: '床' },
      ]);
    } else {
      setDraftTitle(activePlan.title);
      setDraftMood(activePlan.mood);
      setDraftDayTypeId(activePlan.dayType.id);
      setDraftItems(activePlan.items.map((it) => ({ ...it })));
    }
    setEditingPlan(true);
  };

  const savePlanEdit = async () => {
    if (!activeDate) return;
    setSaving(true);
    setNotice('');
    try {
      await ctx.invoke('life_save_plan', [{
        date: activeDate,
        dayTypeId: draftDayTypeId,
        title: draftTitle,
        mood: draftMood,
        items: draftItems,
      }]);
      setEditingPlan(false);
      setNotice(`已保存 ${activeDate} 的分段日程。`);
      await Promise.all([load(), refreshDashboard()]);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const requestModelPlan = async (date: string, forcedDayTypeId?: string) => {
    setSaving(true);
    setNotice('');
    try {
      const res = await ctx.invoke<{ dayType: string; delivered: boolean }>('life_request_plan', [
        date,
        forcedDayTypeId || '',
        planPrompt.trim(),
      ]);
      if (res.delivered) {
        setError('');
        setPlanPrompt('');
        setNotice(`已向${petName}发出 ${date} 规划邀请（推荐日型：${res.dayType}），她想好后会自动写回。`);
      } else {
        setNotice('');
        setError(`未能送达 ${date} 规划邀请（宿主未确认投递），请检查实例是否在线后重试。`);
      }
      await load();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const generateTemplate = async (date: string, forcedDayTypeId?: string, locked = false) => {
    setSaving(true);
    setNotice('');
    try {
      await ctx.invoke('life_generate_template', [date, forcedDayTypeId || '', locked]);
      setActiveSegIdx(null);
      setNotice(`已按日型生成 ${date} 的完整分段日程。`);
      await Promise.all([load(), refreshDashboard()]);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const triggerFreeNow = async () => {
    setSaving(true);
    setNotice('');
    try {
      const res = await ctx.invoke<{ ok: boolean; delivered: boolean; slot: string }>('life_trigger_free_now', [{
        prompt: planPrompt.trim(),
      }]);
      if (res.delivered) {
        setError('');
        setPlanPrompt('');
        setNotice(`已于 ${res.slot} 向${petName}发出一次自由活动轻唤（已带上已启用的执行期能力工具与动作库）。`);
      } else {
        setNotice('');
        setError('轻唤未能送达（宿主未确认投递），请检查实例是否在线。');
      }
      await load();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const closeSegDrawer = () => {
    setActiveSegIdx(null);
    setSegDraft(null);
    setSegSplitDrafts([]);
    setSegNotify(false);
    setSegNotifyNote('');
    setSegInvitePrompt('');
  };

  const openSegDrawer = (idx: number, item: LifePlanItem, mode: SegmentDrawerMode, opts?: { forceOpen?: boolean; scroll?: boolean }) => {
    if (!opts?.forceOpen && activeSegIdx === idx && activeSegMode === mode) {
      closeSegDrawer();
      return;
    }
    setEditingPlan(false);
    setActiveSegIdx(idx);
    setActiveSegMode(mode);
    setSegNotify(false);
    setSegNotifyNote('');
    setSegInvitePrompt('');
    if (mode === 'edit') {
      setSegDraft({ ...item });
    } else if (mode === 'split') {
      setSegSplitDrafts(makeEvenSplitDrafts(item, 2));
    }
    if (opts?.scroll) {
      window.requestAnimationFrame(() => {
        segRowRefs.current[idx]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    }
  };

  const submitSegmentAdjust = async (cancel = false) => {
    if (!activeDate || !segDraft) return;
    setSaving(true);
    setNotice('');
    try {
      const res = await ctx.invoke<{ notified?: boolean }>('life_adjust_segment', [{
        date: activeDate,
        start: segDraft.start,
        end: segDraft.end,
        activity: cancel ? '' : segDraft.activity,
        category: segDraft.category,
        location: segDraft.location,
        detail: segDraft.detail || '',
        outfit: segDraft.outfit || '',
        scene: segDraft.scene || '',
        roomPose: segDraft.roomPose || '',
        notifyCompanion: segNotify,
        notifyNote: segNotifyNote.trim(),
      }]);
      closeSegDrawer();
      setNotice(
        cancel
          ? `已取消 ${segDraft.start}–${segDraft.end} 的原定安排。`
          : `已更新 ${segDraft.start}–${segDraft.end} 时段${res.notified ? `，并已通知${petName}衔接` : ''}。`,
      );
      await Promise.all([load(), refreshDashboard()]);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const submitSegmentSplit = async (origItem: LifePlanItem) => {
    if (!activeDate || segSplitDrafts.length === 0) return;
    setSaving(true);
    setNotice('');
    try {
      const res = await ctx.invoke<{ notified?: boolean }>('life_split_segment', [{
        date: activeDate,
        start: origItem.start,
        end: origItem.end,
        segments: segSplitDrafts.map((seg) => ({
          start: seg.start,
          end: seg.end,
          activity: seg.activity,
          category: seg.category,
          location: seg.location,
          detail: seg.detail,
          outfit: seg.outfit || undefined,
          scene: seg.scene || undefined,
          roomPose: seg.roomPose || undefined,
        })),
        notifyCompanion: segNotify,
        notifyNote: segNotifyNote.trim(),
      }]);
      closeSegDrawer();
      setNotice(
        `已将 ${origItem.start}–${origItem.end} 细化为 ${segSplitDrafts.length} 个小段${res.notified ? `，并已通知${petName}衔接` : ''}。`,
      );
      await Promise.all([load(), refreshDashboard()]);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const submitSegmentRefineInvite = async (origItem: LifePlanItem) => {
    if (!activeDate) return;
    setSaving(true);
    setNotice('');
    try {
      const res = await ctx.invoke<{ delivered: boolean }>('life_request_segment_refine', [{
        date: activeDate,
        start: origItem.start,
        end: origItem.end,
        prompt: segInvitePrompt.trim(),
      }]);
      if (res.delivered) {
        setError('');
        closeSegDrawer();
        setNotice(`已邀请${petName}只针对 ${origItem.start}–${origItem.end} 这一段重新想想或拆细，不会改动其他时段。`);
      } else {
        setError('邀请未能送达（宿主未确认投递），请检查实例是否在线。');
      }
      await load();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const submitActualLog = async (e: FormEvent) => {
    e.preventDefault();
    if (!logActivity.trim() || !data) return;
    setSaving(true);
    setNotice('');
    try {
      await ctx.invoke('life_log_actual', [{
        date: data.today,
        activity: logActivity.trim(),
        note: logNote.trim(),
        remember: logRemember,
        howIFelt: logFelt.trim(),
      }]);
      setLogActivity('');
      setLogNote('');
      setLogFelt('');
      setLogRemember(false);
      setNotice(logRemember ? '已记入今日实录，并同步沉淀为一条记忆。' : '已记入今日实录。');
      await Promise.all([load(), refreshDashboard()]);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const saveDayTypes = async (next: DayTypeDef[]) => {
    setSaving(true);
    setNotice('');
    try {
      await ctx.invoke('life_save_day_types', [next]);
      setNotice('自定义日型与基础权重已保存，动态概率已即时重算。');
      await load();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const saveCapabilities = async (next: LifeCapabilitiesConfig) => {
    setSaving(true);
    setNotice('');
    try {
      await ctx.invoke('life_save_capabilities', [next]);
      setNotice('能力槽位与活动动作库已保存。');
      await load();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const savePlanContext = async (next: PlanContextConfig) => {
    setSaving(true);
    setNotice('');
    try {
      await ctx.invoke('life_save_plan_context', [next]);
      setNotice('规划日程上下文配置已保存。');
      await load();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const applyPreset = async (preset?: ReminderStylePreset) => {
    setSaving(true);
    setNotice('');
    try {
      await ctx.invoke('life_apply_preset', [
        preset
          ? { preset }
          : {
              lifePlanTime: planTimeInput,
              lifeFreeSlots: freeSlotsInput,
              lifeFreeBusyCall: busyCallInput,
              lifeSegmentNotifyMode: segmentNotifyModeInput,
              lifeSegmentSpeakMode: segmentSpeakModeInput,
            },
      ]);
      setNotice(preset ? `已切换为「${data?.presets[preset].label}」节奏预设。` : '节奏与自由时间设置已保存。');
      await load();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) {
    return <div className="cw-empty">正在读取日程引擎数据…</div>;
  }

  return (
    <div className="cw-stack">
      {error && <div className="cw-banner is-error">{error}</div>}
      {notice && <div className="cw-banner">{notice}</div>}

      <div className="cw-subtabs" role="tablist">
        {(
          [
            ['day', '今日与明日日程', CalendarClock],
            ['daytypes', '日型与动态权重', Sparkles],
            ['capabilities', '能力与工具口子', Blocks],
            ['context', '规划上下文', FileText],
            ['rhythm', '节奏与自由时间', Sliders],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`cw-subtab${tab === id ? ' is-active' : ''}`}
            onClick={() => {
              setTab(id);
              setEditingPlan(false);
            }}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {/* 子视图 1：今日与明日日程 */}
      {tab === 'day' && data && (
        <div className="cw-stack">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div className="cw-chips">
              <button
                type="button"
                className={`cw-chip${selectedDay === 'today' ? ' is-active' : ''}`}
                onClick={() => { setSelectedDay('today'); setEditingPlan(false); closeSegDrawer(); }}
              >
                今天 · {data.today} ({data.todayWeekday})
              </button>
              <button
                type="button"
                className={`cw-chip${selectedDay === 'tomorrow' ? ' is-active' : ''}`}
                onClick={() => { setSelectedDay('tomorrow'); setEditingPlan(false); closeSegDrawer(); }}
              >
                明天 · {data.tomorrow}
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className="cw-btn is-sm"
                disabled={saving}
                onClick={() => void generateTemplate(activeDate)}
              >
                <Sparkles size={13} /> 重抽模板
              </button>
              {!editingPlan ? (
                <button type="button" className="cw-btn is-sm" onClick={() => { closeSegDrawer(); startEdit(); }}>
                  <Edit3 size={13} /> 编辑整天
                </button>
              ) : (
                <button type="button" className="cw-btn is-sm" onClick={() => setEditingPlan(false)}>
                  退出整天编辑
                </button>
              )}
              <button type="button" className="cw-icon-btn" onClick={() => void load()} title="刷新">
                <RefreshCw size={14} />
              </button>
            </div>
          </div>

          {/* 互动与测口子快捷工具栏 */}
          <div className="cw-schedule-toolbar">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                className="cw-input"
                style={{ flex: 1, minWidth: 220 }}
                maxLength={200}
                placeholder={`可选小纸条：给「请${petName}规划这天」或「现在轻唤一次（测口子）」附一句提示（如「试试刚接上的插件工具」）…`}
                value={planPrompt}
                onChange={(e) => setPlanPrompt(e.target.value)}
              />
              <button
                type="button"
                className="cw-btn is-sm"
                disabled={saving}
                onClick={() => void requestModelPlan(activeDate)}
              >
                <Wand2 size={13} /> 请{petName}规划这天
              </button>
              <button
                type="button"
                className="cw-btn is-primary is-sm"
                disabled={saving}
                onClick={() => void triggerFreeNow()}
                title={`不等${petName}的自由时间，现在立刻轻唤她一次（会带上已启用的能力工具与动作库）`}
              >
                <Zap size={13} /> 现在轻唤一次（测口子）
              </button>
            </div>
          </div>

          {/* 邻里共同约定防撞车提醒条（仅开启朝暮邻里且当日有活跃共同约定时渲染） */}
          {data?.builtinFlags?.neighborhood === true && (() => {
            const nbPlans = selectedDay === 'today' ? (data.todayNeighborhoodPlans ?? []) : (data.tomorrowNeighborhoodPlans ?? []);
            if (!nbPlans.length) return null;
            return (
              <section className="cw-card cw-stack-sm" style={{ padding: '10px 14px' }} aria-label="邻里共同约定提醒">
                <div className="cw-outing-row">
                  <span style={{ fontWeight: 600, fontSize: 13 }}>
                    🏠 {selectedDay === 'today' ? '今日' : '明日'}邻里共同约定（{nbPlans.length} 项，调整日程注意避开）
                  </span>
                  <button type="button" className="cw-btn is-sm is-ghost"
                    onClick={() => navigate('neighborhood', { subTab: 'living' })}>
                    前往共同约定 →
                  </button>
                </div>
                <div className="cw-chips">
                  {nbPlans.map(pl => (
                    <span key={pl.planId} className={`cw-pill${!pl.isMine && pl.myStatus === 'invited' ? ' tone-warn' : ' tone-accent'}`}>
                      {pl.startHm}–{pl.endHm} {pl.title}
                      {!pl.isMine && pl.myStatus === 'invited' ? '（待答复）' : pl.status === 'confirmed' ? '（已敲定）' : pl.status === 'active' ? '（进行中）' : '（商量中）'}
                    </span>
                  ))}
                </div>
              </section>
            );
          })()}

          {/* 24 小时昼夜进度条 */}
          {activePlan && activePlan.items.length > 0 && (
            <section className="cw-card">
              <div className="cw-card-head" style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="cw-pill tone-accent">{activePlan.dayType.name}</span>
                  <b>{activePlan.title || '今日节律'}</b>
                  {activePlan.mood && <span className="cw-pill tone-ok">{activePlan.mood}</span>}
                  <span className="cw-time">
                    来源：{activePlan.source === 'model' ? `${petName}自主规划` : activePlan.source === 'manual' ? '手动编辑' : '模板兜底'}
                  </span>
                </div>
                <span className="cw-time">
                  {selectedDay === 'today' ? `此刻 ${data.nowTime} · ` : ''}点色块可快速定位并微调对应时段
                </span>
              </div>

              <div className="cw-day-bar">
                {activePlan.items.map((item, idx) => {
                  const s = parseHm(item.start);
                  const e = parseHm(item.end);
                  const widthPct = Math.max(0.8, ((e - s) / 1440) * 100);
                  const selected = activeSegIdx === idx;
                  const tone = categoryToneOf(item.category);
                  return (
                    <button
                      key={`${item.start}-${idx}`}
                      type="button"
                      className={`cw-day-seg ${tone ? `tone-${tone}` : `cat-${item.category}`}${selected ? ' is-selected' : ''}`}
                      style={{ width: `${widthPct}%` }}
                      title={`点击微调：${item.start}–${item.end} ${item.activity}（${formatLoc(item.location) || item.location}）`}
                      onClick={() => openSegDrawer(idx, item, 'edit', { forceOpen: true, scroll: true })}
                    >
                      {widthPct >= 8 && <span className="cw-day-seg-label">{item.activity}</span>}
                    </button>
                  );
                })}
                {selectedDay === 'today' && (
                  <div
                    className="cw-day-now-marker"
                    style={{ left: `${(nowMinutes / 1440) * 100}%` }}
                    title={`现在 ${data.nowTime}`}
                  />
                )}
              </div>
              <div className="cw-day-ticks">
                <span>00:00</span>
                <span>06:00</span>
                <span>12:00</span>
                <span>18:00</span>
                <span>24:00</span>
              </div>
            </section>
          )}

          {/* 编辑模式 vs 计划/实录双栏对照 */}
          {editingPlan ? (
            <section className="cw-card cw-stack-sm">
              <div className="cw-card-head" style={{ marginBottom: 4 }}>
                <h3 className="cw-card-title">编辑 {activeDate} 全天日程</h3>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="cw-btn is-sm"
                    onClick={() =>
                      setDraftItems((prev) => [
                        ...prev,
                        { start: '15:00', end: '16:30', activity: '新安排', category: 'personal', location: '房间里' },
                      ])
                    }
                  >
                    <Plus size={13} /> 新增时段
                  </button>
                  <button
                    type="button"
                    className="cw-btn is-primary is-sm"
                    disabled={saving}
                    onClick={() => void savePlanEdit()}
                  >
                    <Save size={13} /> {saving ? '保存中…' : '保存整天日程'}
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <select
                  className="cw-input"
                  style={{ width: 160 }}
                  value={draftDayTypeId}
                  onChange={(e) => setDraftDayTypeId(e.target.value)}
                >
                  {data.dayTypes.map((dt) => (
                    <option key={dt.id} value={dt.id}>{dt.name}</option>
                  ))}
                </select>
                <input
                  type="text"
                  className="cw-input"
                  style={{ flex: 1, minWidth: 160 }}
                  placeholder="这一天的小标题"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                />
                <input
                  type="text"
                  className="cw-input"
                  style={{ width: 130 }}
                  placeholder="心情底色"
                  value={draftMood}
                  onChange={(e) => setDraftMood(e.target.value)}
                />
              </div>

              <div className="cw-stack-sm" style={{ gap: 8 }}>
                {draftItems.map((it, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--cw-radius-sm)',
                      background: 'var(--cw-surface-muted)',
                      border: '1px solid var(--cw-border)',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <input
                        type="text"
                        className="cw-input"
                        style={{ width: 72 }}
                        value={it.start}
                        onChange={(e) => setDraftItems((p) => p.map((x, i) => (i === idx ? { ...x, start: e.target.value } : x)))}
                      />
                      <span>–</span>
                      <input
                        type="text"
                        className="cw-input"
                        style={{ width: 72 }}
                        value={it.end}
                        onChange={(e) => setDraftItems((p) => p.map((x, i) => (i === idx ? { ...x, end: e.target.value } : x)))}
                      />
                      <input
                        type="text"
                        className="cw-input"
                        style={{ flex: 1, minWidth: 130 }}
                        placeholder="做什么"
                        value={it.activity}
                        onChange={(e) => setDraftItems((p) => p.map((x, i) => (i === idx ? { ...x, activity: e.target.value } : x)))}
                      />
                      <select
                        className="cw-input"
                        style={{ width: 92 }}
                        value={it.category}
                        onChange={(e) => setDraftItems((p) => p.map((x, i) => (i === idx ? { ...x, category: e.target.value as PlanItemCategory } : x)))}
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>{c.label}</option>
                        ))}
                        {!categoryMap.has(it.category) && (
                          <option value={it.category}>{it.category}</option>
                        )}
                      </select>
                      <input
                        type="text"
                        className="cw-input"
                        style={{ width: 110 }}
                        placeholder="地点"
                        value={it.location}
                        onChange={(e) => setDraftItems((p) => p.map((x, i) => (i === idx ? { ...x, location: e.target.value } : x)))}
                      />
                      <button
                        type="button"
                        className="cw-btn is-danger is-sm"
                        onClick={() => setDraftItems((p) => p.filter((_, i) => i !== idx))}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        className="cw-input"
                        style={{ flex: 2, minWidth: 160 }}
                        placeholder="细节描述（可选）"
                        value={it.detail || ''}
                        onChange={(e) => setDraftItems((p) => p.map((x, i) => (i === idx ? { ...x, detail: e.target.value } : x)))}
                      />
                      <input
                        type="text"
                        className="cw-input"
                        style={{ flex: 1, minWidth: 110 }}
                        placeholder="穿着 outfit（可选）"
                        value={it.outfit || ''}
                        onChange={(e) => setDraftItems((p) => p.map((x, i) => (i === idx ? { ...x, outfit: e.target.value } : x)))}
                      />
                      <input
                        type="text"
                        className="cw-input"
                        style={{ flex: 1, minWidth: 110 }}
                        placeholder="场景 scene（可选）"
                        value={it.scene || ''}
                        onChange={(e) => setDraftItems((p) => p.map((x, i) => (i === idx ? { ...x, scene: e.target.value } : x)))}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <div className="cw-schedule-split">
              {/* 左：分段计划 */}
              <section className="cw-card cw-stack-sm">
                <div className="cw-card-head" style={{ marginBottom: 4 }}>
                  <h3 className="cw-card-title">分段计划（打算，不等于完成）</h3>
                  <span className="cw-time">{activePlan?.items.length ?? 0} 段</span>
                </div>

                {!activePlan || activePlan.items.length === 0 ? (
                  <div className="cw-empty" style={{ padding: '28px 16px' }}>
                    {activePlan?.source === 'pending'
                      ? `已经邀请${petName}写这一天的计划了，正在等她交回。`
                      : `这一天还没有排定日程，可以点击上方「请${petName}规划这天」或「按动态权重重抽模板」。`}
                  </div>
                ) : (
                  <div className="cw-stack-sm" style={{ gap: 9 }}>
                    {activePlan.items.map((item, idx) => {
                      const s = parseHm(item.start);
                      const e = parseHm(item.end);
                      const isNow = selectedDay === 'today' && s <= nowMinutes && nowMinutes < e;
                      const isOpen = activeSegIdx === idx;
                      return (
                        <div
                          key={`${item.start}-${idx}`}
                          ref={(el) => { segRowRefs.current[idx] = el; }}
                          className={`cw-seg-row${isNow ? ' is-now' : ''}${isOpen ? ' is-selected' : ''}`}
                        >
                          <div className="cw-seg-head">
                            <div className="cw-seg-time-group">
                              <span>{item.start}–{item.end}</span>
                              {isNow && <span className="cw-pill tone-ok">此刻</span>}
                            </div>

                            <div className="cw-seg-actions">
                              <button
                                type="button"
                                className={`cw-btn is-sm${isOpen && activeSegMode === 'edit' ? ' is-primary' : ' is-ghost'}`}
                                onClick={() => openSegDrawer(idx, item, 'edit')}
                                title="修改或取消这一段"
                              >
                                <Edit3 size={12} /> 改
                              </button>
                              <button
                                type="button"
                                className={`cw-btn is-sm${isOpen && activeSegMode === 'split' ? ' is-primary' : ' is-ghost'}`}
                                onClick={() => openSegDrawer(idx, item, 'split')}
                                title="将这一段拆细为多个连续小段"
                              >
                                <Scissors size={12} /> 拆细
                              </button>
                              <button
                                type="button"
                                className={`cw-btn is-sm${isOpen && activeSegMode === 'invite' ? ' is-primary' : ' is-ghost'}`}
                                onClick={() => openSegDrawer(idx, item, 'invite')}
                                title={`只请${petName}重想或细化这一段`}
                              >
                                <Send size={12} /> 邀改
                              </button>
                            </div>
                          </div>

                          <div className="cw-seg-body">
                            <div style={{ fontWeight: 600, fontSize: 14.5, lineHeight: 1.4 }}>
                              {item.activity}
                            </div>
                            {item.detail && (
                              <div style={{ fontSize: 12.5, color: 'var(--cw-ink-2)', lineHeight: 1.55 }}>{item.detail}</div>
                            )}
                            <div className="cw-tag-row" style={{ marginTop: 2 }}>
                              <span className="cw-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                {categoryToneOf(item.category) && <span className={`cw-color-dot tone-${categoryToneOf(item.category)}`} />}
                                {categoryLabelOf(item.category)}
                              </span>
                              {item.location && <span className="cw-tag">在 {formatLoc(item.location)}</span>}
                              {item.outfit && <span className="cw-tag">穿着：{item.outfit}</span>}
                              {item.scene && <span className="cw-tag">场景：{item.scene}</span>}
                              {item.roomPose && <span className="cw-tag">姿势：{formatPose(item.roomPose)}</span>}
                            </div>
                          </div>

                          {/* 行内展开：单段修改 */}
                          {isOpen && activeSegMode === 'edit' && segDraft && (
                            <div className="cw-seg-inline">
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                <b style={{ fontSize: 12.5 }}>修改这一段（相邻时段自动衔接）</b>
                                <button type="button" className="cw-btn is-ghost is-sm" onClick={closeSegDrawer}>收起</button>
                              </div>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                <input
                                  type="text"
                                  className="cw-input"
                                  style={{ width: 68 }}
                                  value={segDraft.start}
                                  onChange={(e) => setSegDraft((d) => (d ? { ...d, start: e.target.value } : d))}
                                />
                                <span>–</span>
                                <input
                                  type="text"
                                  className="cw-input"
                                  style={{ width: 68 }}
                                  value={segDraft.end}
                                  onChange={(e) => setSegDraft((d) => (d ? { ...d, end: e.target.value } : d))}
                                />
                                <input
                                  type="text"
                                  className="cw-input"
                                  style={{ flex: 1, minWidth: 120 }}
                                  placeholder="活动名称"
                                  value={segDraft.activity}
                                  onChange={(e) => setSegDraft((d) => (d ? { ...d, activity: e.target.value } : d))}
                                />
                                <select
                                  className="cw-input"
                                  style={{ width: 88 }}
                                  value={segDraft.category}
                                  onChange={(e) => setSegDraft((d) => (d ? { ...d, category: e.target.value as PlanItemCategory } : d))}
                                >
                                  {categories.map((c) => (
                                    <option key={c.id} value={c.id}>{c.label}</option>
                                  ))}
                                  {!categoryMap.has(segDraft.category) && (
                                    <option value={segDraft.category}>{segDraft.category}</option>
                                  )}
                                </select>
                                <input
                                  type="text"
                                  className="cw-input"
                                  style={{ width: 105 }}
                                  placeholder="地点"
                                  value={segDraft.location}
                                  onChange={(e) => setSegDraft((d) => (d ? { ...d, location: e.target.value } : d))}
                                />
                              </div>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                <input
                                  type="text"
                                  className="cw-input"
                                  style={{ flex: 2, minWidth: 140 }}
                                  placeholder="细节描述（可选）"
                                  value={segDraft.detail || ''}
                                  onChange={(e) => setSegDraft((d) => (d ? { ...d, detail: e.target.value } : d))}
                                />
                                <input
                                  type="text"
                                  className="cw-input"
                                  style={{ flex: 1, minWidth: 96 }}
                                  placeholder="穿着 outfit"
                                  value={segDraft.outfit || ''}
                                  onChange={(e) => setSegDraft((d) => (d ? { ...d, outfit: e.target.value } : d))}
                                />
                                <input
                                  type="text"
                                  className="cw-input"
                                  style={{ flex: 1, minWidth: 96 }}
                                  placeholder="场景 scene"
                                  value={segDraft.scene || ''}
                                  onChange={(e) => setSegDraft((d) => (d ? { ...d, scene: e.target.value } : d))}
                                />
                                <input
                                  type="text"
                                  className="cw-input"
                                  style={{ width: 100 }}
                                  placeholder="房间姿势"
                                  value={segDraft.roomPose || ''}
                                  onChange={(e) => setSegDraft((d) => (d ? { ...d, roomPose: e.target.value } : d))}
                                />
                              </div>
                              {isNow && (
                                <div className="cw-stack-sm" style={{ gap: 6 }}>
                                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, cursor: 'pointer' }}>
                                    <input
                                      type="checkbox"
                                      checked={segNotify}
                                      onChange={(e) => setSegNotify(e.target.checked)}
                                    />
                                    改完立刻通知{petName}（推一条此刻切换提醒，并附带已启用的执行期能力工具指引）
                                  </label>
                                  {segNotify && (
                                    <input
                                      type="text"
                                      className="cw-input"
                                      placeholder="可选补充说明（如「顺便试试刚配的生图或房间姿势」）"
                                      value={segNotifyNote}
                                      onChange={(e) => setSegNotifyNote(e.target.value)}
                                    />
                                  )}
                                </div>
                              )}
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'space-between' }}>
                                <button
                                  type="button"
                                  className="cw-btn is-danger is-sm"
                                  disabled={saving}
                                  onClick={() => void submitSegmentAdjust(true)}
                                >
                                  <Trash2 size={12} /> 取消这段
                                </button>
                                <div style={{ display: 'flex', gap: 8 }}>
                                  <button type="button" className="cw-btn is-sm" onClick={closeSegDrawer}>取消</button>
                                  <button
                                    type="button"
                                    className="cw-btn is-primary is-sm"
                                    disabled={saving || !segDraft.activity.trim()}
                                    onClick={() => void submitSegmentAdjust(false)}
                                  >
                                    <Save size={12} /> {saving ? '保存中…' : '保存此段'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* 行内展开：拆细成多小段 */}
                          {isOpen && activeSegMode === 'split' && (
                            <div className="cw-seg-inline">
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <b style={{ fontSize: 12.5 }}>将 {item.start}–{item.end} 拆细为多个连续小段</b>
                                <div style={{ display: 'flex', gap: 6 }}>
                                  <button
                                    type="button"
                                    className="cw-btn is-ghost is-sm"
                                    disabled={segSplitDrafts.length >= 6}
                                    onClick={() => setSegSplitDrafts(makeEvenSplitDrafts(item, segSplitDrafts.length + 1))}
                                  >
                                    <Plus size={12} /> 均分为 {Math.min(6, segSplitDrafts.length + 1)} 段
                                  </button>
                                  <button type="button" className="cw-btn is-ghost is-sm" onClick={closeSegDrawer}>收起</button>
                                </div>
                              </div>
                              <div className="cw-stack-sm" style={{ gap: 7 }}>
                                {segSplitDrafts.map((sub, subIdx) => (
                                  <div
                                    key={subIdx}
                                    style={{
                                      padding: '8px 10px',
                                      borderRadius: 'var(--cw-radius-sm)',
                                      background: 'var(--cw-surface-muted)',
                                      border: '1px solid var(--cw-border)',
                                      display: 'grid',
                                      gap: 6,
                                    }}
                                  >
                                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                      <input
                                        type="text"
                                        className="cw-input"
                                        style={{ width: 66 }}
                                        value={sub.start}
                                        onChange={(e) => setSegSplitDrafts((arr) => arr.map((x, i) => (i === subIdx ? { ...x, start: e.target.value } : x)))}
                                      />
                                      <span>–</span>
                                      <input
                                        type="text"
                                        className="cw-input"
                                        style={{ width: 66 }}
                                        value={sub.end}
                                        onChange={(e) => setSegSplitDrafts((arr) => arr.map((x, i) => (i === subIdx ? { ...x, end: e.target.value } : x)))}
                                      />
                                      <input
                                        type="text"
                                        className="cw-input"
                                        style={{ flex: 1, minWidth: 110 }}
                                        placeholder="小段活动"
                                        value={sub.activity}
                                        onChange={(e) => setSegSplitDrafts((arr) => arr.map((x, i) => (i === subIdx ? { ...x, activity: e.target.value } : x)))}
                                      />
                                      <select
                                        className="cw-input"
                                        style={{ width: 84 }}
                                        value={sub.category}
                                        onChange={(e) => setSegSplitDrafts((arr) => arr.map((x, i) => (i === subIdx ? { ...x, category: e.target.value as PlanItemCategory } : x)))}
                                      >
                                        {categories.map((c) => (
                                          <option key={c.id} value={c.id}>{c.label}</option>
                                        ))}
                                        {!categoryMap.has(sub.category) && (
                                          <option value={sub.category}>{sub.category}</option>
                                        )}
                                      </select>
                                      <input
                                        type="text"
                                        className="cw-input"
                                        style={{ width: 96 }}
                                        placeholder="地点"
                                        value={sub.location}
                                        onChange={(e) => setSegSplitDrafts((arr) => arr.map((x, i) => (i === subIdx ? { ...x, location: e.target.value } : x)))}
                                      />
                                      {segSplitDrafts.length > 1 && (
                                        <button
                                          type="button"
                                          className="cw-btn is-danger is-sm"
                                          onClick={() => setSegSplitDrafts((arr) => arr.filter((_, i) => i !== subIdx))}
                                          title="移除此子段"
                                        >
                                          <Trash2 size={12} />
                                        </button>
                                      )}
                                    </div>
                                    <input
                                      type="text"
                                      className="cw-input"
                                      placeholder="小段细节描述（可选）"
                                      value={sub.detail}
                                      onChange={(e) => setSegSplitDrafts((arr) => arr.map((x, i) => (i === subIdx ? { ...x, detail: e.target.value } : x)))}
                                    />
                                  </div>
                                ))}
                              </div>
                              {isNow && (
                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, cursor: 'pointer' }}>
                                  <input
                                    type="checkbox"
                                    checked={segNotify}
                                    onChange={(e) => setSegNotify(e.target.checked)}
                                  />
                                  细化完立刻通知{petName}此刻的新安排
                                </label>
                              )}
                              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                                <button type="button" className="cw-btn is-sm" onClick={closeSegDrawer}>取消</button>
                                <button
                                  type="button"
                                  className="cw-btn is-primary is-sm"
                                  disabled={saving || segSplitDrafts.every((x) => !x.activity.trim())}
                                  onClick={() => void submitSegmentSplit(item)}
                                >
                                  <Scissors size={12} /> {saving ? '保存中…' : `确认拆为 ${segSplitDrafts.length} 段`}
                                </button>
                              </div>
                            </div>
                          )}

                          {/* 行内展开：只邀请猫猫改写或细化这一段 */}
                          {isOpen && activeSegMode === 'invite' && (
                            <div className="cw-seg-inline">
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                <b style={{ fontSize: 12.5 }}>只请{petName}重想或细化 {item.start}–{item.end}（不重写整天）</b>
                                <button type="button" className="cw-btn is-ghost is-sm" onClick={closeSegDrawer}>收起</button>
                              </div>
                              <div className="cw-chips">
                                {[
                                  '把这段细化成 2–3 个更具体的小活动',
                                  '结合已启用的外部工具口子安排点有趣的',
                                  '换个轻松舒服的室内节奏',
                                ].map((tpl) => (
                                  <button
                                    key={tpl}
                                    type="button"
                                    className="cw-chip"
                                    style={{ padding: '2px 9px', fontSize: 11.5 }}
                                    onClick={() => setSegInvitePrompt(tpl)}
                                  >
                                    {tpl}
                                  </button>
                                ))}
                              </div>
                              <input
                                type="text"
                                className="cw-input"
                                maxLength={200}
                                placeholder={`可选：告诉${petName}这段想怎么调整或细化…`}
                                value={segInvitePrompt}
                                onChange={(e) => setSegInvitePrompt(e.target.value)}
                              />
                              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                                <button type="button" className="cw-btn is-sm" onClick={closeSegDrawer}>取消</button>
                                <button
                                  type="button"
                                  className="cw-btn is-primary is-sm"
                                  disabled={saving}
                                  onClick={() => void submitSegmentRefineInvite(item)}
                                >
                                  <Send size={12} /> {saving ? '发送中…' : `邀请${petName}改这段`}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 右：实际发生过的实录（仅今天可顺手新增） */}
              <section className="cw-card cw-stack-sm">
                <div className="cw-card-head" style={{ marginBottom: 4 }}>
                  <h3 className="cw-card-title">
                    <CheckCircle2 size={14} /> 真实实录（真正做过的事）
                  </h3>
                  <span className="cw-time">今日 {data.todayActual.done.length} 条</span>
                </div>

                <form onSubmit={(e) => void submitActualLog(e)} className="cw-stack-sm" style={{ padding: '12px 14px', borderRadius: 'var(--cw-radius-md)', background: 'var(--cw-surface-muted)', border: '1px solid var(--cw-border)' }}>
                  <input
                    type="text"
                    className="cw-input"
                    placeholder="记一笔刚做过的事…"
                    value={logActivity}
                    onChange={(e) => setLogActivity(e.target.value)}
                  />
                  <input
                    type="text"
                    className="cw-input"
                    placeholder="简短细节或收获（可选）"
                    value={logNote}
                    onChange={(e) => setLogNote(e.target.value)}
                  />
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: 'var(--cw-ink-2)', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={logRemember}
                      onChange={(e) => setLogRemember(e.target.checked)}
                    />
                    同时沉淀为一条记忆（episode）
                  </label>
                  {logRemember && (
                    <input
                      type="text"
                      className="cw-input"
                      placeholder="当时的感受 howIFelt（可选）"
                      value={logFelt}
                      onChange={(e) => setLogFelt(e.target.value)}
                    />
                  )}
                  <div>
                    <button type="submit" className="cw-btn is-primary is-sm" disabled={saving || !logActivity.trim()}>
                      <Plus size={13} /> 记入实录
                    </button>
                  </div>
                </form>

                {data.todayActual.done.length === 0 ? (
                  <div className="cw-empty" style={{ padding: '24px 14px' }}>
                    今天还没有记下真实做过的事；计划和实录分开存，绝不把计划冒充完成。
                  </div>
                ) : (
                  <div className="cw-stack-sm" style={{ gap: 8 }}>
                    {data.todayActual.done.slice().reverse().map((item) => (
                      <article
                        key={item.id}
                        style={{
                          padding: '11px 13px',
                          borderRadius: 'var(--cw-radius-sm)',
                          background: 'var(--cw-surface-muted)',
                          border: '1px solid var(--cw-border)',
                        }}
                      >
                        <div className="cw-card-meta" style={{ marginBottom: 4 }}>
                          <span className="cw-time">{item.hm}</span>
                          <b style={{ fontSize: 13.5 }}>{item.activity}</b>
                          {item.rememberedId && <span className="cw-pill tone-violet">已入记忆</span>}
                        </div>
                        {item.note && <p className="cw-prose" style={{ fontSize: 13 }}>{item.note}</p>}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      {/* 子视图 2：日型与动态权重 */}
      {tab === 'daytypes' && data && (
        <DayTypesPanel
          petName={petName}
          dayTypes={data.dayTypes}
          tomorrow={data.tomorrow}
          tomorrowWeights={data.tomorrowWeights}
          saving={saving}
          onSave={saveDayTypes}
          onApplyToDay={async (date, dtId) => {
            await generateTemplate(date, dtId, true);
          }}
        />
      )}

      {/* 子视图 3：能力槽位与工具口子 */}
      {tab === 'capabilities' && data && (
        <CapabilitiesPanel
          petName={petName}
          capabilities={data.capabilities}
          builtinFlags={data.builtinFlags}
          saving={saving}
          onSave={saveCapabilities}
        />
      )}

      {/* 子视图 4：规划日程上下文与完整拼接预览 */}
      {tab === 'context' && data && (
        <PlanContextPanel
          ctx={ctx}
          petName={petName}
          today={data.today}
          tomorrow={data.tomorrow}
          config={data.planContextConfig}
          neighborhoodEnabled={Boolean(data.builtinFlags?.neighborhood)}
          saving={saving}
          onSave={savePlanContext}
        />
      )}

      {/* 子视图 5：节奏与自由时间预设 */}
      {tab === 'rhythm' && data && (
        <div className="cw-stack">
          <div className="cw-grid-3">
            {(['quiet', 'daily', 'lively'] as ReminderStylePreset[]).map((key) => {
              const p = data.presets[key];
              const active = data.rhythmConfig.lifeReminderPreset === key;
              return (
                <section
                  key={key}
                  className="cw-card cw-stack-sm"
                  style={{ borderColor: active ? 'var(--cw-accent)' : undefined }}
                >
                  <div className="cw-card-head" style={{ marginBottom: 0 }}>
                    <b>{p.label}</b>
                    {active && <span className="cw-pill tone-accent">当前使用</span>}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--cw-ink-2)' }}>{p.description}</div>
                  <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>
                    规划时刻：{p.planTime} · 自由档位：{p.freeSlots}
                  </div>
                  <div>
                    <button
                      type="button"
                      className={`cw-btn is-sm${active ? '' : ' is-primary'}`}
                      disabled={saving}
                      onClick={() => void applyPreset(key)}
                    >
                      {active ? '重新应用此预设' : `切换为「${p.label}」`}
                    </button>
                  </div>
                </section>
              );
            })}
          </div>

          <section className="cw-card cw-stack-sm">
            <h3 className="cw-card-title">自定义规划时刻与自由档位</h3>
            <div className="cw-grid-2">
              <div>
                <div style={{ fontSize: 12.5, marginBottom: 5 }}>每晚请{petName}规划明天时刻（HH:MM，留空则关闭自动邀请）</div>
                <input
                  type="time"
                  className="cw-input"
                  value={planTimeInput}
                  onChange={(e) => setPlanTimeInput(e.target.value)}
                />
              </div>
              <div>
                <div style={{ fontSize: 12.5, marginBottom: 5 }}>白天自由时间档位（逗号分隔 HH:MM，留空关闭）</div>
                <input
                  type="text"
                  className="cw-input"
                  placeholder="10:30,15:30,20:30"
                  value={freeSlotsInput}
                  onChange={(e) => setFreeSlotsInput(e.target.value)}
                />
              </div>
            </div>
            <div>
              <div style={{ fontSize: 12.5, marginBottom: 5 }}>日程时段切换提醒方式（含切入入睡轻推一次，按饭点/外出等场景分流能力口子）</div>
              <select
                className="cw-input"
                style={{ maxWidth: 420 }}
                value={segmentNotifyModeInput}
                onChange={(e) => setSegmentNotifyModeInput(e.target.value as 'flush' | 'debounce' | 'off')}
              >
                <option value="flush">到点立刻唤醒（flush · 默认，马上感知并可顺手记实录/调口子）</option>
                <option value="debounce">安静搭车提醒（debounce · 省额度，等下次会话一并捎带）</option>
                <option value="off">关闭单独时段提醒（off · 只走陪伴上下文）</option>
              </select>
            </div>
            <label>
              <span style={{ display: 'block', fontSize: 12.5, marginBottom: 5 }}>时段切换开口风格</span>
              <select
                className="cw-input"
                style={{ maxWidth: 420 }}
                value={segmentSpeakModeInput}
                onChange={(e) => setSegmentSpeakModeInput(e.target.value as LifeSegmentSpeakMode)}
              >
                <option value="natural">自然随心（默认，想分享就聊一两句）</option>
                <option value="chatty">主动冒泡（顺口聊聊安排、心情或小画面）</option>
                <option value="quiet">静默后台（按需同步，有分享的由头再开口）</option>
              </select>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={busyCallInput}
                onChange={(e) => setBusyCallInput(e.target.checked)}
              />
              忙碌/工作时段撞上自由档位时也发一条不催促的轻报备
            </label>
            <div>
              <button
                type="button"
                className="cw-btn is-primary is-sm"
                disabled={saving}
                onClick={() => void applyPreset()}
              >
                <Save size={13} /> 保存自定义节奏
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
