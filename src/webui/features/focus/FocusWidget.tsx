import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Coffee, Pause, Play, Timer, Trash2, X } from 'lucide-react';
import { toErrorMessage } from '../../api/client';
import type { FocusOverview, TodoTrack } from '../../api/types';
import { PaginationBar } from '../../components/PaginationBar';
import type { ModuleRuntimeProps } from '../../shell/types';
import { confirmAction, useEscapeClose } from '../../utils/hooks';
import './focus.css';

export interface FocusDraftTodo {
  id: string;
  text: string;
  nonce: number;
}

type Props = Pick<ModuleRuntimeProps, 'ctx' | 'refreshDashboard' | 'dashboard' | 'petDisplayName'> & {
  reloadRoom?: () => Promise<void>;
  /** 在待办页中以顶部可折叠轻面板形式展示。 */
  collapsible?: boolean;
  /** 从待办列表点击「专注」时带入的目标待办（用于预填配置区，不盲目立即开跑）。 */
  draftTodo?: FocusDraftTodo | null;
  /** 外部实时未完成待办列表（待办页新建或修改条目时立即可选，无需刷新）。 */
  liveTodos?: Array<{ id: string; text: string; track: TodoTrack }>;
  /** 专注结算后划勾关联待办时通知外层刷新待办列表。 */
  onTodoChanged?: () => Promise<void> | void;
};

const formatTime = (seconds: number) => [Math.floor(seconds / 60), seconds % 60]
  .map(n => String(n).padStart(2, '0')).join(':');

export function FocusWidget({
  ctx,
  refreshDashboard,
  dashboard,
  petDisplayName,
  reloadRoom,
  collapsible = false,
  draftTodo,
  liveTodos,
  onTodoChanged,
}: Props) {
  const [data, setData] = useState<FocusOverview>();
  const [task, setTask] = useState('');
  const [todoId, setTodoId] = useState('');
  const [duration, setDuration] = useState('25');
  const [shield, setShield] = useState(true);
  const [notify, setNotify] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [panelOpen, setPanelOpen] = useState(!collapsible);
  const [dismissedResultId, setDismissedResultId] = useState('');
  const [hint, setHint] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  const pending = useRef(false);
  const offset = useRef(0);
  const rootRef = useRef<HTMLElement | null>(null);
  const active = data ? data.active : dashboard?.focusNow;
  const paused = active?.status === 'paused';
  const resting = active?.status === 'break';
  const sessionId = active?.id ?? '';
  const remainingMs = active ? paused ? active.remainingMs : Math.max(0, active.endsAt - now) : 0;
  const seconds = Math.ceil(remainingMs / 1000);
  useEscapeClose(expanded, () => setExpanded(false));

  const update = useCallback(async (request: () => Promise<FocusOverview>, refresh = true) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await request();
      if (ctx.signal.aborted) return;
      offset.current = result.now - Date.now();
      setNow(result.now);
      setData(result);
      if (refresh) await Promise.all([refreshDashboard(), reloadRoom?.()]);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, [ctx, refreshDashboard, reloadRoom]);

  const sync = useCallback(() => update(() => ctx.invoke('focus_overview')), [ctx, update]);
  const dashboardId = dashboard?.focusNow?.id;
  const dashboardStatus = dashboard?.focusNow?.status;
  useEffect(() => {
    void update(async () => {
      const result = await ctx.invoke('focus_overview');
      if (result.active?.id !== dashboardId || result.active?.status !== dashboardStatus) {
        await Promise.all([refreshDashboard(), reloadRoom?.()]);
      }
      return result;
    }, false);
    window.addEventListener('focus', sync);
    return () => window.removeEventListener('focus', sync);
  }, [ctx, update, sync, dashboardId, dashboardStatus, refreshDashboard, reloadRoom]);

  // 进行中、暂停、休息态自动展开顶部面板，方便随时查看倒计时与控制。
  useEffect(() => {
    if (collapsible && active) setPanelOpen(true);
  }, [collapsible, active]);

  // 从下方待办列表点击「专注」时，把该待办填入配置区并展开，让用户自由调时长与护盾。
  useEffect(() => {
    if (!draftTodo) return;
    setPanelOpen(true);
    if (active) {
      setHint('当前已有一轮专注正在进行，请先完成、暂停或放弃本轮后再切换目标。');
    } else {
      setTodoId(draftTodo.id);
      setTask(draftTodo.text.slice(0, 120));
      setHint(`已带入待办「${draftTodo.text.slice(0, 40)}」，可按需调整时长与护盾后开始。`);
    }
    rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [draftTodo, active]);

  // 每秒用服务端截止时间校正，后台标签页恢复后不累积误差。
  useEffect(() => {
    if (!sessionId || paused) return;
    const timer = window.setInterval(() => setNow(Date.now() + offset.current), 1000);
    return () => window.clearInterval(timer);
  }, [sessionId, paused]);

  useEffect(() => {
    if (!data?.active || paused || seconds || busy) return;
    const timer = window.setTimeout(sync, error ? 5000 : 0);
    return () => window.clearTimeout(timer);
  }, [data, paused, seconds, busy, error, sync]);

  const abandon = async () => {
    if (await confirmAction(ctx, '放弃这轮专注？', '已投入的时间会保留，不计入完成轮次。')) {
      await update(() => ctx.invoke('focus_finish', [{ sessionId, completed: false }]));
    }
  };
  const remove = async (id: string, title: string) => {
    if (await confirmAction(ctx, '删除专注记录？', `「${title}」将从统计移除，已写入的生活实录会保留。`)) {
      await update(() => ctx.invoke('focus_delete_record', [{ id }]));
    }
  };
  const controls = resting
    ? <button type="button" className="cw-btn is-sm" disabled={busy}
        onClick={() => update(() => ctx.invoke('focus_end_break', [{ sessionId }]))}>结束休息</button>
    : <>
      <button type="button" className="cw-btn is-sm" disabled={busy}
        onClick={() => update(() => ctx.invoke(paused ? 'focus_resume' : 'focus_pause', [{ sessionId }]))}>
        {paused ? <Play size={12} /> : <Pause size={12} />}{paused ? '继续' : '暂停'}
      </button>
      <button type="button" className="cw-btn is-sm is-primary" disabled={busy}
        onClick={() => update(() => ctx.invoke('focus_finish', [{ sessionId }]))}>提前完成</button>
    </>;
  const message = error && <div className="cw-banner is-error" role="alert">{error}
    <button className="cw-btn is-sm" type="button" onClick={sync} disabled={busy}>刷新</button></div>;

  if (reloadRoom) return <div className="cw-chips cw-focus-mini">
    {active && <>
      <button type="button" className="cw-chip is-active" title={active.taskTitle} aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>
        {resting ? <Coffee size={13} /> : <Timer size={13} />}
        {resting ? '小憩' : paused ? '已暂停' : '专注'} {formatTime(seconds)}
      </button>
      {expanded && controls}
    </>}
    {message}
  </div>;

  const last = data?.recent[0];
  const recent = last?.completed && last.id !== dismissedResultId && (!active || (resting && active.id === last.id))
    && (resting || now - last.endedAt < 15 * 60_000) ? last : undefined;
  const todoChoices = liveTodos ?? data?.todos ?? [];
  const linked = recent && todoChoices.find(t => t.id === recent.todoId);
  const minutes = Number(duration);
  const total = active ? (resting ? active.breakMinutes : active.plannedMinutes) * 60 : 0;
  const name = petDisplayName || '她';
  // 仅专注进行中/小憩态强制展开，完成后的结算条允许用户随时收起专注屋。
  const showBody = !collapsible || panelOpen || !!active;
  const historyPageSize = 6;
  const recentList = data?.recent ?? [];
  const safeHistoryPage = Math.min(historyPage, Math.max(1, Math.ceil(recentList.length / historyPageSize)));
  const pagedRecent = recentList.slice((safeHistoryPage - 1) * historyPageSize, safeHistoryPage * historyPageSize);

  return <section ref={rootRef} className={`cw-card cw-stack-sm cw-focus${active ? ' is-live' : ''}${!showBody ? ' is-compact' : ''}`}>
    <div className="cw-card-head">
      <div className="cw-focus-title-row">
        {collapsible ? (
          <button type="button" className="cw-focus-toggle" aria-expanded={showBody}
            onClick={() => setPanelOpen(v => !v)}>
            {showBody ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            <Timer size={15} />
            <strong>一起专注屋</strong>
          </button>
        ) : (
          <h3 className="cw-card-title"><Timer size={16} />一起专注屋</h3>
        )}
        {!showBody && data && (
          <span className="cw-focus-compact-stat">
            今日 {data.today.totalMinutes} 分钟（{data.today.completedSessions} 轮）· 近 7 天 {data.week.totalMinutes} 分钟
          </span>
        )}
      </div>
      <div className="cw-chips">
        {active ? (
          <span className="cw-pill tone-accent">
            {resting ? '小憩中 · 喝口水伸个懒腰'
              : paused ? '已暂停 · 等你回来'
                : active.shieldActive ? `${name}安静陪你 · 护盾已开启` : `${name}陪你忙正事 · 护盾已关闭`}
          </span>
        ) : collapsible ? (
          <button type="button" className={`cw-btn is-sm${showBody ? ' is-ghost' : ' is-primary'}`}
            onClick={() => setPanelOpen(v => !v)}>
            {showBody ? '收起专注屋' : '开启一轮专注'}
          </button>
        ) : (
          <span className="cw-card-meta">留一段时间，做一件小事</span>
        )}
      </div>
    </div>
    {message}
    {showBody && <>
      {hint && <div className="cw-banner" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span>{hint}</span>
        <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setHint('')}>知道了</button>
      </div>}
      {recent && <div className="cw-chips cw-focus-result">
        <strong>「{recent.taskTitle}」完成啦 · {recent.actualMinutes} 分钟</strong>
        {linked && <button type="button" className="cw-btn is-sm" title={linked.text} disabled={busy}
          onClick={() => update(async () => {
            await ctx.invoke('todos_toggle', [{ id: linked.id, done: true }]);
            await onTodoChanged?.();
            return ctx.invoke('focus_overview');
          })}>✅ 一键划勾这条待办</button>}
        {!active && <button type="button" className="cw-btn is-sm" disabled={busy}
          onClick={() => update(() => ctx.invoke('focus_finish', [{ recordId: recent.id, startBreak: true }]))}>
          ☕ 休息 5 分钟</button>}
        {!active && <button type="button" className="cw-btn is-sm is-ghost" style={{ marginLeft: 'auto' }}
          title="收起完成提示" onClick={() => setDismissedResultId(recent.id)}>
          <X size={13} /> 不休息了
        </button>}
      </div>}
      {active ? <>
        <div className="cw-focus-clock">
          <strong role="timer">{formatTime(seconds)}</strong>
          <div><b>{resting ? '专注小憩中' : active.taskTitle}</b>
            <div className="cw-focus-meter"><div style={{ width: `${Math.max(0, 1 - seconds / total) * 100}%` }} /></div>
          </div>
        </div>
        <div className="cw-chips">{controls}
          {!resting && <>
            {active.breakMinutes > 0 && <button type="button" className="cw-btn is-sm" disabled={busy}
              onClick={() => update(() => ctx.invoke('focus_finish', [{ sessionId, startBreak: true }]))}>
              <Coffee size={13} />完成并休息 {active.breakMinutes} 分钟</button>}
            <button type="button" className="cw-btn is-sm is-ghost" disabled={busy} onClick={abandon}>放弃</button>
          </>}
        </div>
      </> : data && <form className="cw-stack-sm" onSubmit={event => {
        event.preventDefault();
        setHint('');
        void update(() => ctx.invoke('focus_start', [{
          taskTitle: task, todoId: todoId || undefined, plannedMinutes: minutes, breakMinutes: 5,
          mode: [25, 45, 60].includes(minutes) ? 'pomodoro' : 'free', shieldActive: shield, notifyOnStart: notify,
        }]));
      }}>
        <div className="cw-chips cw-focus-fields">
          <input className="cw-input" value={task} maxLength={120} placeholder="这轮想做什么？" aria-label="专注任务名"
            onChange={e => setTask(e.target.value)} />
          <select className="cw-input" aria-label="关联未完成待办" value={todoId} onChange={e => {
            setTodoId(e.target.value);
            setTask(todoChoices.find(t => t.id === e.target.value)?.text.slice(0, 120) ?? '');
          }}>
            <option value="">不关联待办</option>
            {todoChoices.map(t => (
              <option key={t.id} value={t.id}>
                {t.track === 'personal' ? '个人待办' : t.track === 'promise' ? '共同约定' : `${name}小事`} · {t.text}
              </option>
            ))}
          </select>
        </div>
        <div className="cw-chips">
          {[25, 45, 60].map(n => <button key={n} type="button" aria-pressed={minutes === n}
            className={`cw-chip${minutes === n ? ' is-active' : ''}`} onClick={() => setDuration(String(n))}>{n} 分钟</button>)}
          <label>自定义 <input className="cw-input" type="number" required min={5} max={180}
            value={duration} onChange={e => setDuration(e.target.value)} /> 分钟</label>
        </div>
        <div className="cw-chips">
          <label><input type="checkbox" checked={shield} onChange={e => setShield(e.target.checked)} />安静护盾（专注时不主动打扰）</label>
          <label><input type="checkbox" checked={notify} onChange={e => setNotify(e.target.checked)} />开场轻通知</label>
          <button className="cw-btn is-primary" type="submit" disabled={busy}><Play size={13} />开始专注</button>
        </div>
      </form>}
      {data && <details>
        <summary>专注足迹 · 今天 {data.today.totalMinutes} 分钟 · 近 7 天 {data.week.totalMinutes} 分钟</summary>
        <p style={{ margin: '8px 0 6px', color: 'var(--cw-ink-2)' }}>
          今天完成 {data.today.completedSessions} 轮，近 7 天完成 {data.week.completedSessions} 轮
        </p>
        {!recentList.length && <span style={{ color: 'var(--cw-ink-3)' }}>第一枚番茄，等你来摘。</span>}
        {pagedRecent.map(r => <div key={r.id} className="cw-chips cw-focus-record">
          <small>{r.date}</small><span>{r.taskTitle}</span>
          <small>{r.completed ? '已完成' : '未完成'} · {r.actualMinutes} 分钟</small>
          <button type="button" className="cw-btn is-ghost is-sm" aria-label={`删除「${r.taskTitle}」专注记录`}
            disabled={busy} onClick={() => remove(r.id, r.taskTitle)}><Trash2 size={13} /></button>
        </div>)}
        {recentList.length > historyPageSize && (
          <div style={{ marginTop: 8 }}>
            <PaginationBar page={safeHistoryPage} pageSize={historyPageSize} totalItems={recentList.length}
              onPageChange={setHistoryPage} unitLabel="轮" />
          </div>
        )}
      </details>}
    </>}
  </section>;
}
