/**
 * 三轨待办模块：
 * 1. 共同约定（直连 memoryStore 的 kind=thread，双向实时同步）
 * 2. 猫猫小事（轻柔跨天小念头，不催促）
 * 3. 个人待办（支持日期绑定、优先级、周期重复与共享给猫猫规划）
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Trash2,
} from 'lucide-react';
import { daysFromDue, toErrorMessage } from '../../api/client';
import type {
  TodoPriority,
  TodoRepeat,
  TodoTrack,
  TodosListPayload,
  UnifiedTodoItem,
} from '../../api/types';
import type { ModuleRuntimeProps } from '../../shell/types';
import { confirmAction } from '../../utils/hooks';
import { FocusWidget, type FocusDraftTodo } from '../focus/FocusWidget';

type TrackFilter = 'all' | TodoTrack;
type StatusFilter = 'open' | 'overdue' | 'done' | 'all';

const REPEAT_LABELS: Record<TodoRepeat, string> = {
  none: '不重复',
  daily: '每天',
  weekly: '每周',
  monthly: '每月',
};

const PRIORITY_LABELS: Record<TodoPriority, string> = {
  low: '轻',
  normal: '普通',
  high: '重要',
};

export function TodoView({ ctx, dashboard, refreshDashboard, petDisplayName }: ModuleRuntimeProps) {
  const petName = petDisplayName || '她';
  const [draftFocusTodo, setDraftFocusTodo] = useState<FocusDraftTodo | null>(null);
  const trackMeta = useMemo<Record<TodoTrack, { label: string; tone: string }>>(() => ({
    promise: { label: '共同约定', tone: 'tone-danger' },
    whisper: { label: `${petName}小事`, tone: 'tone-violet' },
    personal: { label: '个人待办', tone: 'tone-info' },
  }), [petName]);
  const [items, setItems] = useState<UnifiedTodoItem[]>([]);
  const [today, setToday] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [notice, setNotice] = useState<string>('');

  const [trackFilter, setTrackFilter] = useState<TrackFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open');
  const [query, setQuery] = useState<string>('');

  /** 新建表单 */
  const [newTrack, setNewTrack] = useState<TodoTrack>('personal');
  const [newText, setNewText] = useState<string>('');
  const [newDueDate, setNewDueDate] = useState<string>('');
  const [newPriority, setNewPriority] = useState<TodoPriority>('normal');
  const [newRepeat, setNewRepeat] = useState<TodoRepeat>('none');
  const [newShare, setNewShare] = useState<boolean>(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await ctx.invoke<TodosListPayload>('todos_list');
      if (ctx.signal.aborted) return;
      setItems(Array.isArray(res?.items) ? res.items : []);
      setToday(res?.today || '');
    } catch (err) {
      if (!ctx.signal.aborted) setError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted) setLoading(false);
    }
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  const isOverdue = useCallback(
    (item: UnifiedTodoItem) => {
      if (item.status !== 'open') return false;
      if (item.dueDate && today) return item.dueDate < today;
      const d = daysFromDue(item.dueText);
      return d !== null && d > 0;
    },
    [today],
  );

  const stats = useMemo(() => {
    const open = items.filter((i) => i.status === 'open');
    return {
      open: open.length,
      overdue: open.filter(isOverdue).length,
      promise: open.filter((i) => i.track === 'promise').length,
      whisper: open.filter((i) => i.track === 'whisper').length,
      personal: open.filter((i) => i.track === 'personal').length,
    };
  }, [items, isOverdue]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (trackFilter !== 'all' && it.track !== trackFilter) return false;
      if (statusFilter === 'open' && it.status !== 'open') return false;
      if (statusFilter === 'done' && it.status === 'open') return false;
      if (statusFilter === 'overdue' && !isOverdue(it)) return false;
      if (q && !`${it.text} ${it.note || ''} ${it.dueText || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, trackFilter, statusFilter, query, isOverdue]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const res = await ctx.invoke<TodosListPayload>('todos_add', [{
        track: newTrack,
        text: newText.trim(),
        dueDate: newDueDate || undefined,
        priority: newPriority,
        repeat: newTrack === 'promise' ? 'none' : newRepeat,
        shareWithCompanion: newShare,
      }]);
      setItems(res.items);
      setNewText('');
      setNewDueDate('');
      setNotice(
        newTrack === 'promise'
          ? '已写入共同约定，并同步记入记忆库。'
          : '已添加待办条目。',
      );
      await refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const focus = (item: UnifiedTodoItem) => {
    setDraftFocusTodo({ id: item.id, text: item.text, nonce: Date.now() });
  };

  const toggleDone = async (item: UnifiedTodoItem) => {
    const nextStatus = item.status === 'done' ? 'open' : 'done';
    setSaving(true);
    setNotice('');
    try {
      const res = await ctx.invoke<TodosListPayload>('todos_update', [{
        id: item.id,
        track: item.track,
        status: nextStatus,
      }]);
      setItems(res.items);
      if (item.track === 'promise') {
        setNotice(nextStatus === 'done' ? '共同约定已标为完成，记忆库同步收尾。' : '已重新打开该共同约定。');
      }
      await refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const removeOrDrop = async (item: UnifiedTodoItem) => {
    const title = item.track === 'promise' ? '搁置共同约定' : '删除待办条目';
    const detail = item.track === 'promise'
      ? `确认将共同约定「${item.text}」标为搁置吗？（记忆原文仍会保留）`
      : `确认删除待办「${item.text}」吗？删除后无法恢复。`;
    if (!await confirmAction(ctx, title, detail)) return;
    setSaving(true);
    setNotice('');
    try {
      const res = await ctx.invoke<TodosListPayload>('todos_delete', [item.id, item.track]);
      setItems(res.items);
      setNotice(item.track === 'promise' ? '已将该共同约定标为搁置（保留记忆原文）。' : '已删除待办条目。');
      await refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const openTodosForFocus = useMemo(
    () => items.filter((i) => i.status === 'open').map(({ id, text, track }) => ({ id, text, track })),
    [items],
  );

  return (
    <div className="cw-stack">
      {error && <div className="cw-banner is-error">{error}</div>}
      {notice && <div className="cw-banner">{notice}</div>}

      {/* 顶部可折叠「一起专注屋」轻面板（平时收起为紧凑状态条，点待办专注或进行中自动展开） */}
      <FocusWidget
        ctx={ctx}
        dashboard={dashboard}
        refreshDashboard={refreshDashboard}
        petDisplayName={petName}
        collapsible
        draftTodo={draftFocusTodo}
        liveTodos={openTodosForFocus}
        onTodoChanged={load}
      />

      {/* 统计条 */}
      <div className="cw-stat-strip" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
          <div className="cw-stat-item">
            <b>{stats.open}</b>
            <span>项进行中</span>
          </div>
          <div className="cw-stat-item">
            <b style={{ color: stats.overdue > 0 ? 'var(--cw-rose)' : undefined }}>{stats.overdue}</b>
            <span>项已过期</span>
          </div>
          <div className="cw-stat-item">
            <b>{stats.promise}</b>
            <span>条共同约定</span>
          </div>
          <div className="cw-stat-item">
            <b>{stats.whisper}</b>
            <span>件{petName}小事</span>
          </div>
          <div className="cw-stat-item">
            <b>{stats.personal}</b>
            <span>条个人待办</span>
          </div>
        </div>
        <button type="button" className="cw-icon-btn" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={14} /> 刷新
        </button>
      </div>

      {/* 快捷新建表单 */}
      <form onSubmit={(e) => void handleAdd(e)} className="cw-card cw-stack-sm">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select
            className="cw-input"
            style={{ width: 136 }}
            value={newTrack}
            onChange={(e) => setNewTrack(e.target.value as TodoTrack)}
          >
            <option value="personal">个人待办</option>
            <option value="promise">共同约定（入记忆）</option>
            <option value="whisper">{petName}小事</option>
          </select>
          <input
            type="text"
            className="cw-input"
            style={{ flex: 1, minWidth: 200 }}
            placeholder={
              newTrack === 'promise'
                ? '写下和她约好的事（双向同步记忆库 thread）…'
                : newTrack === 'whisper'
                  ? `给${petName}留一个以后可以接着玩的小念头…`
                  : '新增一条个人待办或提醒…'
            }
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
          />
          <button type="submit" className="cw-btn is-primary" disabled={saving || !newText.trim()}>
            <Plus size={14} /> 添加
          </button>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: 12.5 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--cw-ink-2)' }}>
            日期
            <input
              type="date"
              className="cw-input"
              style={{ width: 148, padding: '4px 8px' }}
              value={newDueDate}
              onChange={(e) => setNewDueDate(e.target.value)}
            />
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--cw-ink-2)' }}>
            重要度
            <select
              className="cw-input"
              style={{ width: 88, padding: '4px 8px' }}
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as TodoPriority)}
            >
              <option value="low">轻</option>
              <option value="normal">普通</option>
              <option value="high">重要</option>
            </select>
          </label>
          {newTrack !== 'promise' && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--cw-ink-2)' }}>
              重复
              <select
                className="cw-input"
                style={{ width: 96, padding: '4px 8px' }}
                value={newRepeat}
                onChange={(e) => setNewRepeat(e.target.value as TodoRepeat)}
              >
                <option value="none">不重复</option>
                <option value="daily">每天</option>
                <option value="weekly">每周</option>
                <option value="monthly">每月</option>
              </select>
            </label>
          )}
          {newTrack === 'personal' && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--cw-ink-2)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={newShare}
                onChange={(e) => setNewShare(e.target.checked)}
              />
              规划日程时让{petName}知晓
            </label>
          )}
        </div>
      </form>

      {/* 筛选栏 */}
      <div className="cw-stack-sm">
        <div className="cw-search-wrap">
          <span className="cw-search-icon">
            <Search size={15} />
          </span>
          <input
            type="search"
            className="cw-input has-icon"
            placeholder="搜索待办或约定关键词…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div className="cw-chips">
            {(
              [
                ['all', '全部轨道'],
                ['promise', '共同约定'],
                ['whisper', `${petName}小事`],
                ['personal', '个人待办'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`cw-chip${trackFilter === id ? ' is-active' : ''}`}
                onClick={() => setTrackFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="cw-chips">
            {(
              [
                ['open', '进行中'],
                ['overdue', '已过期'],
                ['done', '已完成/搁置'],
                ['all', '全部'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`cw-chip${statusFilter === id ? ' is-active' : ''}`}
                onClick={() => setStatusFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 列表 */}
      {loading && items.length === 0 ? (
        <div className="cw-empty">正在读取三轨待办…</div>
      ) : filtered.length === 0 ? (
        <div className="cw-empty">当前筛选条件下没有待办条目。</div>
      ) : (
        <div className="cw-stack-sm" style={{ gap: 10 }}>
          {filtered.map((item) => {
            const overdue = isOverdue(item);
            const done = item.status === 'done';
            const dropped = item.status === 'dropped';
            const meta = trackMeta[item.track];
            return (
              <article key={`${item.track}-${item.id}`} className={`cw-todo-row${done || dropped ? ' is-done' : ''}`}>
                <button
                  type="button"
                  className={`cw-todo-check${done ? ' is-checked' : ''}`}
                  disabled={saving}
                  title={done ? '标为未完成' : '标为已完成'}
                  onClick={() => void toggleDone(item)}
                >
                  {done && <Check size={13} strokeWidth={2.6} />}
                </button>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="cw-card-meta" style={{ marginBottom: 5 }}>
                    <span className={`cw-pill ${meta.tone}`}>{meta.label}</span>
                    {item.priority === 'high' && (
                      <span className="cw-pill tone-warn">{PRIORITY_LABELS[item.priority]}</span>
                    )}
                    {overdue && <span className="cw-pill tone-danger">已过期</span>}
                    {dropped && <span className="cw-pill">已搁置</span>}
                    {item.repeat !== 'none' && (
                      <span className="cw-pill">
                        <Repeat size={11} /> {REPEAT_LABELS[item.repeat]}
                      </span>
                    )}
                    {(item.dueDate || item.dueText) && (
                      <span className="cw-time">日期：{item.dueDate || item.dueText}</span>
                    )}
                  </div>
                  <div
                    className="cw-prose"
                    style={{
                      fontSize: 14,
                      textDecoration: done || dropped ? 'line-through' : undefined,
                    }}
                  >
                    {item.text}
                  </div>
                  {item.note && (
                    <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)', marginTop: 4 }}>{item.note}</div>
                  )}
                </div>

                {item.status === 'open' && <button type="button" disabled={saving} className="cw-chip"
                  title="带入顶部一起专注屋，自由设置时长与护盾" onClick={() => focus(item)}>⏱ 专注</button>}
                <button
                  type="button"
                  className="cw-btn is-ghost is-sm"
                  style={{ color: 'var(--cw-ink-3)' }}
                  disabled={saving}
                  title={item.track === 'promise' ? '搁置该共同约定（保留记忆原文）' : '删除待办'}
                  onClick={() => void removeOrDrop(item)}
                >
                  <Trash2 size={14} />
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
