import { useMemo, useState } from 'react';
import { ArrowUpRight, CalendarClock, Check, Clock3, Edit3, LogOut, Play, Plus, Trash2, X } from 'lucide-react';
import type { SharedPlanAppointment, SharedPlanKind, SharedPlanRsvpStatus } from '../../../neighborhood/shared-types';
import { confirmAction, useAction, type NeighborhoodProps } from './shared';

const KIND_LABELS: Record<SharedPlanKind, string> = {
  dining: '🍳 一起共厨',
  outing: '🧳 一起同游',
  lounge: '💬 客厅茶话',
  visit: '🚪 房间串门',
};

const RSVP_META: Record<SharedPlanRsvpStatus, { label: string; tone: string }> = {
  invited: { label: '待回复', tone: 'tone-info' },
  accepted: { label: '已答应', tone: 'tone-ok' },
  reschedule: { label: '想改期', tone: 'tone-warn' },
  declined: { label: '已退出', tone: '' },
};

const PLAN_STATUS_META: Record<SharedPlanAppointment['status'], { label: string; tone: string }> = {
  proposed: { label: '商量中', tone: 'tone-info' },
  confirmed: { label: '已敲定', tone: 'tone-ok' },
  active: { label: '进行中', tone: 'tone-accent' },
  completed: { label: '已赴约', tone: 'tone-ok' },
  missed: { label: '已过期未开', tone: '' },
  cancelled: { label: '已取消', tone: '' },
};

function defaultTomorrowDate(): string {
  const d = new Date(Date.now() + 86_400_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function SharedPlansSection({
  data, ctx, refresh, goToPlanContext,
}: NeighborhoodProps & { goToPlanContext?: () => void }) {
  const { busy, run, problem } = useAction();
  const [composerOpen, setComposerOpen] = useState(false);
  const [date, setDate] = useState(defaultTomorrowDate);
  const [startHm, setStartHm] = useState('18:30');
  const [endHm, setEndHm] = useState('20:00');
  const [kind, setKind] = useState<SharedPlanKind>('dining');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [selectedPeers, setSelectedPeers] = useState<string[]>([]);
  const [feedback, setFeedback] = useState('');

  // 发起人改期编辑状态
  const [editingPlanId, setEditingPlanId] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editStartHm, setEditStartHm] = useState('');
  const [editEndHm, setEditEndHm] = useState('');
  const [editDetail, setEditDetail] = useState('');

  // 成员建议改期提案状态
  const [suggestPlanId, setSuggestPlanId] = useState('');
  const [suggestDate, setSuggestDate] = useState('');
  const [suggestStartHm, setSuggestStartHm] = useState('');
  const [suggestEndHm, setSuggestEndHm] = useState('');
  const [suggestNote, setSuggestNote] = useState('');

  const allPlans = useMemo(
    () => (data.plans ?? []).filter((p): p is SharedPlanAppointment => p.status !== 'cancelled'),
    [data.plans],
  );
  const activePlans = useMemo(
    () => allPlans.filter(p => p.status === 'proposed' || p.status === 'confirmed' || p.status === 'active'),
    [allPlans],
  );
  const pastPlans = useMemo(
    () => allPlans.filter(p => p.status === 'completed' || p.status === 'missed'),
    [allPlans],
  );
  const myId = data.identity.peerId;

  const togglePeer = (peerId: string) => {
    setSelectedPeers(prev => (prev.includes(peerId) ? prev.filter(id => id !== peerId) : [...prev, peerId]));
  };

  const handlePropose = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    void run(async () => {
      setFeedback('');
      await ctx.invoke('neighborhood_plan_propose', [{
        date,
        startHm,
        endHm,
        kind,
        title: title.trim(),
        detail: detail.trim() || undefined,
        ...(selectedPeers.length > 0 ? { peerIds: selectedPeers } : {}),
      }]);
      setTitle('');
      setDetail('');
      setComposerOpen(false);
      setFeedback('已发起共同日程约定，伙伴们规划日程时会自动看见它');
      await refresh();
    });
  };

  const handleRsvp = (
    planId: string,
    status: Exclude<SharedPlanRsvpStatus, 'invited'>,
    extra?: { note?: string; proposedDate?: string; proposedStartHm?: string; proposedEndHm?: string },
  ) => {
    void run(async () => {
      setFeedback('');
      await ctx.invoke('neighborhood_plan_rsvp', [{ planId, status, ...extra }]);
      setSuggestPlanId('');
      setFeedback(status === 'accepted' ? '已答应赴约' : status === 'reschedule' ? '已发送改期建议给发起人' : '已退出此约定');
      await refresh();
    });
  };

  const handleReschedule = (e: React.FormEvent, planId: string) => {
    e.preventDefault();
    void run(async () => {
      setFeedback('');
      await ctx.invoke('neighborhood_plan_reschedule', [{
        planId,
        date: editDate,
        startHm: editStartHm,
        endHm: editEndHm,
        detail: editDetail.trim() || undefined,
      }]);
      setEditingPlanId('');
      setFeedback('已修改约定时间并通知伙伴重新确认');
      await refresh();
    });
  };

  const handleStartPlan = (plan: SharedPlanAppointment) => {
    void run(async () => {
      setFeedback('');
      await ctx.invoke('neighborhood_plan_start', [{ planId: plan.planId }]);
      setFeedback(`已按约开启「${plan.title}」，仅邀请了已答应的伙伴`);
      await refresh();
    });
  };

  const handleCancel = (plan: SharedPlanAppointment) => {
    void run(async () => {
      setFeedback('');
      const ok = await confirmAction(
        ctx,
        `取消共同约定「${plan.title}」？`,
        '将通知所有受邀伙伴取消这场约会，此操作不可撤销。',
      );
      if (!ok) return;
      await ctx.invoke('neighborhood_plan_cancel', [{ planId: plan.planId }]);
      setFeedback('已取消共同日程约定');
      await refresh();
    });
  };

  const handleWithdraw = (plan: SharedPlanAppointment) => {
    void run(async () => {
      setFeedback('');
      await ctx.invoke('neighborhood_plan_withdraw', [{ planId: plan.planId }]);
      setFeedback('已退出此次约定，其余已答应伙伴不受影响');
      await refresh();
    });
  };

  return <section className="cw-card cw-stack-sm" aria-label="邻里共同日程约定">
    <div className="cw-nb-between">
      <div className="cw-chips">
        <CalendarClock size={16} />
        <strong>邻里共同日程约定</strong>
        <span className="cw-pill tone-accent">{activePlans.length} 条生效中</span>
      </div>
      <div className="cw-chips">
        {goToPlanContext && (
          <button type="button" className="cw-btn is-sm is-ghost" onClick={goToPlanContext}>
            看日程规划上下文 <ArrowUpRight size={13} />
          </button>
        )}
        <button
          type="button"
          className="cw-btn is-sm"
          disabled={busy || !data.bindings.length}
          onClick={() => setComposerOpen(v => !v)}
        >
          <Plus size={13} /> {composerOpen ? '收起发起' : '约个共同日程'}
        </button>
      </div>
    </div>

    <small>
      伙伴们商量好一起煮饭或出门玩后，约定会落在这里并同步进日程规划上下文；到点后按约开局仅邀已答应伙伴，结束后自动记为已赴约。
    </small>

    {composerOpen && (
      <form className="cw-nb-subtle-box cw-stack-sm" onSubmit={handlePropose}>
        <div className="cw-nb-fields">
          <label className="cw-stack-sm">日期
            <input className="cw-input" type="date" required value={date} disabled={busy} onChange={e => setDate(e.target.value)} />
          </label>
          <label className="cw-stack-sm">开始时间
            <input className="cw-input" type="time" required value={startHm} disabled={busy} onChange={e => setStartHm(e.target.value)} />
          </label>
          <label className="cw-stack-sm">结束时间
            <input className="cw-input" type="time" required value={endHm} disabled={busy} onChange={e => setEndHm(e.target.value)} />
          </label>
          <label className="cw-stack-sm">活动类型
            <select className="cw-input" value={kind} disabled={busy} onChange={e => setKind(e.target.value as SharedPlanKind)}>
              {(Object.keys(KIND_LABELS) as SharedPlanKind[]).map(k => (
                <option key={k} value={k}>{KIND_LABELS[k]}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="cw-nb-fields">
          <label className="cw-stack-sm">约定主题
            <input
              className="cw-input"
              type="text"
              required
              maxLength={60}
              disabled={busy}
              placeholder="例如：一起煮番茄肥牛锅 / 午后去逛旧书店"
              value={title}
              onChange={e => setTitle(e.target.value)}
            />
          </label>
          <label className="cw-stack-sm">意向菜品 / 地点 / 备注（可选）
            <input
              className="cw-input"
              type="text"
              maxLength={300}
              disabled={busy}
              placeholder="例如：想加金针菇和豆腐，顺便拍张合影"
              value={detail}
              onChange={e => setDetail(e.target.value)}
            />
          </label>
        </div>
        {data.bindings.length > 1 && (
          <div className="cw-chips">
            <small>邀请伙伴（不选默认邀请全体邻居）：</small>
            {data.bindings.map(p => (
              <button
                key={p.peerId}
                type="button"
                className={`cw-chip${selectedPeers.includes(p.peerId) ? ' is-active' : ''}`}
                disabled={busy}
                onClick={() => togglePeer(p.peerId)}
              >
                {p.displayName}
              </button>
            ))}
          </div>
        )}
        <div className="cw-chips">
          <button type="submit" className="cw-btn is-primary is-sm" disabled={busy || !title.trim()}>发出共同日程约定</button>
          <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => setComposerOpen(false)}>取消</button>
        </div>
      </form>
    )}

    {activePlans.length === 0 ? (
      <div className="cw-nb-subtle-box">
        <small>还没有进行中的共同日程约定。可以让伙伴们在客厅商量，或点右上角「约个共同日程」定下明日小局。</small>
      </div>
    ) : (
      <div className="cw-stack-sm">
        {activePlans.map(plan => {
          const me = plan.members.find(m => m.peerId === myId);
          const isProposer = plan.proposerId === myId;
          const endTs = Date.parse(`${plan.date}T${plan.endHm}:00`);
          const guestOverdue = !isProposer && (plan.status === 'proposed' || plan.status === 'confirmed')
            && Number.isFinite(endTs) && Date.now() > endTs + 30 * 60_000;
          const statusMeta = guestOverdue
            ? { label: '已过约定时间 · 等待发起人同步', tone: 'tone-warn' }
            : (PLAN_STATUS_META[plan.status] ?? PLAN_STATUS_META.proposed);
          const canStart = isProposer && plan.status === 'confirmed';
          const canEdit = isProposer && (plan.status === 'proposed' || plan.status === 'confirmed');
          const canWithdraw = Boolean(me && !isProposer && me.status !== 'declined' && plan.status !== 'active');
          return <div key={plan.planId} className="cw-nb-plan-card cw-stack-sm">
            <div className="cw-nb-between">
              <div className="cw-chips">
                <span className="cw-pill tone-accent">{KIND_LABELS[plan.kind]}</span>
                <strong>{plan.title}</strong>
                <span className={`cw-pill ${statusMeta.tone}`}>{statusMeta.label}</span>
              </div>
              <div className="cw-chips">
                <span className="cw-pill"><Clock3 size={12} /> {plan.date} {plan.startHm}–{plan.endHm}</span>
                {canStart && (
                  <button type="button" className="cw-btn is-primary is-sm" disabled={busy} onClick={() => handleStartPlan(plan)}>
                    <Play size={12} /> 按约开局
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    title="修改约定时间"
                    disabled={busy}
                    onClick={() => {
                      setEditingPlanId(editingPlanId === plan.planId ? '' : plan.planId);
                      setEditDate(plan.date);
                      setEditStartHm(plan.startHm);
                      setEditEndHm(plan.endHm);
                      setEditDetail(plan.detail || '');
                    }}
                  >
                    <Edit3 size={13} /> 改期
                  </button>
                )}
                {isProposer ? (
                  <button type="button" className="cw-btn is-sm is-ghost" title="取消整个约定" disabled={busy} onClick={() => handleCancel(plan)}>
                    <Trash2 size={13} />
                  </button>
                ) : canWithdraw ? (
                  <button type="button" className="cw-btn is-sm is-ghost" title="仅自己退出此次约定" disabled={busy} onClick={() => handleWithdraw(plan)}>
                    <LogOut size={13} /> 退出
                  </button>
                ) : null}
              </div>
            </div>

            {plan.deliveryWarning && <small className="cw-pill tone-warn" role="status">{plan.deliveryWarning}</small>}
            {plan.detail && <div style={{ fontSize: 12.5, color: 'var(--cw-ink-2)' }}>{plan.detail}</div>}

            {editingPlanId === plan.planId && (
              <form className="cw-nb-subtle-box cw-stack-sm" onSubmit={e => handleReschedule(e, plan.planId)}>
                <div className="cw-nb-fields">
                  <label className="cw-stack-sm">新日期
                    <input className="cw-input" type="date" required value={editDate} onChange={e => setEditDate(e.target.value)} />
                  </label>
                  <label className="cw-stack-sm">开始
                    <input className="cw-input" type="time" required value={editStartHm} onChange={e => setEditStartHm(e.target.value)} />
                  </label>
                  <label className="cw-stack-sm">结束
                    <input className="cw-input" type="time" required value={editEndHm} onChange={e => setEditEndHm(e.target.value)} />
                  </label>
                </div>
                <input className="cw-input" maxLength={300} placeholder="备注（选填）" value={editDetail} onChange={e => setEditDetail(e.target.value)} />
                <div className="cw-chips">
                  <button type="submit" className="cw-btn is-primary is-sm" disabled={busy}>确认改期并通知伙伴</button>
                  <button type="button" className="cw-btn is-sm" onClick={() => setEditingPlanId('')}>取消</button>
                </div>
              </form>
            )}

            <div className="cw-nb-between">
              <div className="cw-chips">
                <small>发起：{plan.proposerName}</small>
                {plan.members.map(m => (
                  <span key={m.peerId} className={`cw-pill ${RSVP_META[m.status].tone}`}
                    title={[m.note, m.proposedDate && `建议改到 ${m.proposedDate} ${m.proposedStartHm ?? ''}–${m.proposedEndHm ?? ''}`].filter(Boolean).join(' · ')}>
                    {m.displayName} · {RSVP_META[m.status].label}
                    {m.proposedStartHm ? `（建议 ${m.proposedDate ?? plan.date} ${m.proposedStartHm}）` : ''}
                    {m.note ? `「${m.note}」` : ''}
                  </span>
                ))}
              </div>
              {me && !isProposer && plan.status !== 'active' && (
                <div className="cw-chips">
                  {me.status !== 'accepted' && (
                    <button type="button" className="cw-btn is-primary is-sm" disabled={busy} onClick={() => handleRsvp(plan.planId, 'accepted')}>
                      <Check size={12} /> 答应赴约
                    </button>
                  )}
                  <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => {
                    setSuggestPlanId(suggestPlanId === plan.planId ? '' : plan.planId);
                    setSuggestDate(plan.date);
                    setSuggestStartHm(plan.startHm);
                    setSuggestEndHm(plan.endHm);
                    setSuggestNote(me.note || '');
                  }}>
                    想改时间
                  </button>
                  {me.status !== 'declined' && (
                    <button type="button" className="cw-btn is-sm is-ghost" disabled={busy} onClick={() => handleRsvp(plan.planId, 'declined')}>
                      <X size={12} /> 婉拒
                    </button>
                  )}
                </div>
              )}
            </div>

            {suggestPlanId === plan.planId && (
              <form className="cw-nb-subtle-box cw-stack-sm" onSubmit={e => {
                e.preventDefault();
                handleRsvp(plan.planId, 'reschedule', {
                  note: suggestNote.trim() || undefined,
                  proposedDate: suggestDate || undefined,
                  proposedStartHm: suggestStartHm || undefined,
                  proposedEndHm: suggestEndHm || undefined,
                });
              }}>
                <div className="cw-nb-fields">
                  <label className="cw-stack-sm">建议日期
                    <input className="cw-input" type="date" value={suggestDate} onChange={e => setSuggestDate(e.target.value)} />
                  </label>
                  <label className="cw-stack-sm">建议开始
                    <input className="cw-input" type="time" value={suggestStartHm} onChange={e => setSuggestStartHm(e.target.value)} />
                  </label>
                  <label className="cw-stack-sm">建议结束
                    <input className="cw-input" type="time" value={suggestEndHm} onChange={e => setSuggestEndHm(e.target.value)} />
                  </label>
                </div>
                <input className="cw-input" maxLength={200} placeholder="留言说明为什么想改时间（选填）"
                  value={suggestNote} onChange={e => setSuggestNote(e.target.value)} />
                <div className="cw-chips">
                  <button type="submit" className="cw-btn is-primary is-sm" disabled={busy}>发送改期建议</button>
                  <button type="button" className="cw-btn is-sm" onClick={() => setSuggestPlanId('')}>取消</button>
                </div>
              </form>
            )}
          </div>;
        })}
      </div>
    )}

    {pastPlans.length > 0 && (
      <details className="cw-nb-archive">
        <summary>过往与已赴约记录（{pastPlans.length} 条）</summary>
        <div className="cw-stack-sm" style={{ marginTop: 8 }}>
          {pastPlans.map(plan => {
            const meta = PLAN_STATUS_META[plan.status] ?? PLAN_STATUS_META.completed;
            return <div key={plan.planId} className="cw-nb-between">
              <span>{KIND_LABELS[plan.kind]} {plan.title} · {plan.date} {plan.startHm}–{plan.endHm}</span>
              <span className={`cw-pill ${meta.tone}`}>{meta.label}</span>
            </div>;
          })}
        </div>
      </details>
    )}

    {feedback && <small role="status">{feedback}</small>}
    {problem}
  </section>;
}
