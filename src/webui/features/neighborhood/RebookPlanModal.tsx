import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarClock, Repeat, X } from 'lucide-react';
import type { SharedPlanAppointment, SharedPlanRebookDraft } from '../../../neighborhood/shared-types';
import { toErrorMessage } from '../../api/client';
import type { WebUiPanelContext } from '../../api/types';
import { useSkinAttributes } from '../../theme/useTheme';
import { useEscapeClose } from '../../utils/hooks';

interface Props {
  ctx: WebUiPanelContext;
  kind: 'dining' | 'outing';
  activityId: string;
  onClose(): void;
  onProposed?(plan: SharedPlanAppointment): void;
  onOpenPlans?(): void;
}

function makeClientRequestId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `rebook-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 从已结束的多宠食记、同游手账或羁绊页共同回忆高光发起「再约一次」。
 * 仅从本机归档读取可核验伙伴，绝不复制私人备注、私信或合影；提交复用现有 neighborhood_plan_propose 与幂等键。
 */
export function RebookPlanModal({ ctx, kind, activityId, onClose, onProposed, onOpenPlans }: Props) {
  const [draft, setDraft] = useState<SharedPlanRebookDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [date, setDate] = useState('');
  const [startHm, setStartHm] = useState('');
  const [endHm, setEndHm] = useState('');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [selectedPeers, setSelectedPeers] = useState<string[]>([]);
  const [clientRequestId, setClientRequestId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [donePlan, setDonePlan] = useState<SharedPlanAppointment | null>(null);

  const safeClose = () => {
    if (!submitting) onClose();
  };
  useEscapeClose(true, safeClose);
  const skinAttributes = useSkinAttributes();

  useEffect(() => {
    let alive = true;
    setDraft(null);
    setDate('');
    setStartHm('');
    setEndHm('');
    setTitle('');
    setDetail('');
    setSelectedPeers([]);
    setClientRequestId('');
    setSubmitError('');
    setDonePlan(null);
    setLoading(true);
    setLoadError('');
    ctx.invoke<SharedPlanRebookDraft>('neighborhood_plan_rebook_draft', [{ kind, activityId }])
      .then(res => {
        if (!alive || ctx.signal.aborted) return;
        setDraft(res);
        setDate(res.suggestedDate);
        setStartHm(res.suggestedStartHm);
        setEndHm(res.suggestedEndHm);
        setTitle(res.title);
        setSelectedPeers(res.eligiblePeerIds);
        setClientRequestId(makeClientRequestId());
      })
      .catch(err => {
        if (alive && !ctx.signal.aborted) setLoadError(toErrorMessage(err));
      })
      .finally(() => {
        if (alive && !ctx.signal.aborted) setLoading(false);
      });
    return () => { alive = false; };
  }, [ctx, kind, activityId]);

  const resetOpId = () => {
    setClientRequestId(makeClientRequestId());
    setSubmitError('');
  };

  const togglePeer = (peerId: string) => {
    setSelectedPeers(prev => (prev.includes(peerId) ? prev.filter(id => id !== peerId) : [...prev, peerId]));
    resetOpId();
  };

  const nameCounts = new Map<string, number>();
  for (const c of draft?.candidates ?? []) {
    nameCounts.set(c.displayName, (nameCounts.get(c.displayName) ?? 0) + 1);
  }
  const candidateLabel = (c: { peerId: string; displayName: string }) =>
    (nameCounts.get(c.displayName) ?? 0) > 1 ? `${c.displayName} #${c.peerId.slice(0, 6)}` : c.displayName;
  const invalidWindow = Boolean(startHm && endHm && startHm >= endHm);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !selectedPeers.length || !title.trim() || submitting) return;
    if (invalidWindow) {
      setSubmitError('结束时间需要晚于开始时间。');
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    const reqId = clientRequestId || makeClientRequestId();
    if (!clientRequestId) setClientRequestId(reqId);
    try {
      const safeTitle = Array.from(title.trim()).slice(0, 60).join('');
      const safeDetail = detail.trim() ? Array.from(detail.trim()).slice(0, 300).join('') : undefined;
      const plan = await ctx.invoke<SharedPlanAppointment>('neighborhood_plan_propose', [{
        date,
        startHm,
        endHm,
        kind: draft.kind,
        title: safeTitle,
        detail: safeDetail,
        peerIds: selectedPeers,
        clientRequestId: reqId,
      }]);
      setDonePlan(plan);
      onProposed?.(plan);
    } catch (err) {
      setSubmitError(toErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const modal = (
    <div className="cw-root" {...skinAttributes} style={{ position: 'fixed', inset: 0, zIndex: 10100 }}>
      <div className="cw-studio-lightbox" style={{ zIndex: 10100 }} role="dialog" aria-modal="true" aria-labelledby="cw-rebook-modal-title"
        onClick={e => {
          e.stopPropagation();
          if (e.target === e.currentTarget) safeClose();
        }}>
      <div className="cw-card cw-stack-sm" style={{ width: 'min(520px, 92vw)', maxHeight: '86vh', overflow: 'auto' }}
        onClick={e => e.stopPropagation()}>
        <div className="cw-card-head" style={{ marginBottom: 0 }}>
          <h3 id="cw-rebook-modal-title" className="cw-card-title"><Repeat size={15} /> 再约一次 · {kind === 'dining' ? '多宠聚餐' : '多宠同游'}</h3>
          <button type="button" className="cw-icon-btn" aria-label="关闭" disabled={submitting} onClick={safeClose}><X size={15} /></button>
        </div>

        {loading ? (
          <div className="cw-empty">正在核对当时的同行伙伴与当前授权…</div>
        ) : loadError ? (
          <div className="cw-stack-sm">
            <div className="cw-banner is-error" role="alert">{loadError}</div>
            <button type="button" className="cw-btn is-sm" onClick={safeClose}>返回</button>
          </div>
        ) : donePlan ? (
          <div className="cw-stack-sm" role="status">
            <div className="cw-banner">
              ✓ 已发出共同约定「{donePlan.title}」（{donePlan.date} {donePlan.startHm}–{donePlan.endHm}），等待伙伴答复！
            </div>
            {donePlan.deliveryWarning && (
              <div className="cw-banner" role="status">{donePlan.deliveryWarning}</div>
            )}
            <small>可在「朝暮邻里 → 一起生活 → 共同约定」随时查看赴约进展或改期。</small>
            <div className="cw-chips">
              {onOpenPlans && (
                <button type="button" className="cw-btn is-primary is-sm" onClick={() => { onClose(); onOpenPlans(); }}>
                  前往共同约定
                </button>
              )}
              <button type="button" className={onOpenPlans ? 'cw-btn is-sm' : 'cw-btn is-primary is-sm'} onClick={safeClose}>知道了</button>
            </div>
          </div>
        ) : draft ? (
          <form className="cw-stack-sm" onSubmit={e => void handleSubmit(e)}>
            <small>
              仅带出上次确有共同经历且仍满足授权的伙伴，不复制旧私信、私人备注或合影。
            </small>

            <div className="cw-stack-sm">
              <small style={{ fontWeight: 600 }}>当时一起的伙伴</small>
              <div className="cw-chips">
                {draft.candidates.map(c => (
                  c.eligible ? (
                    <label key={c.peerId} className="cw-chip">
                      <input
                        type="checkbox"
                        checked={selectedPeers.includes(c.peerId)}
                        disabled={submitting}
                        onChange={() => togglePeer(c.peerId)}
                      />
                      {candidateLabel(c)}
                    </label>
                  ) : (
                    <span key={c.peerId} className="cw-pill" style={{ opacity: 0.65 }} title={c.reason}>
                      {candidateLabel(c)}（{c.reason || '暂不可邀'}）
                    </span>
                  )
                ))}
              </div>
            </div>

            {draft.unavailableReason ? (
              <div className="cw-stack-sm">
                <div className="cw-banner" role="status">{draft.unavailableReason}</div>
                <button type="button" className="cw-btn is-sm" onClick={safeClose}>返回</button>
              </div>
            ) : (
              <>
                <label className="cw-stack-sm" style={{ gap: 4 }}>
                  <small>约定标题（最多 60 字）</small>
                  <input
                    className="cw-input"
                    required
                    maxLength={60}
                    disabled={submitting}
                    value={title}
                    onChange={e => { setTitle(e.target.value); resetOpId(); }}
                  />
                </label>

                <div className="cw-chips" style={{ alignItems: 'flex-end' }}>
                  <label className="cw-stack-sm" style={{ gap: 4, flex: '1 1 130px' }}>
                    <small><CalendarClock size={12} style={{ verticalAlign: '-1px' }} /> 日期</small>
                    <input type="date" className="cw-input" required disabled={submitting} value={date}
                      onChange={e => { setDate(e.target.value); resetOpId(); }} />
                  </label>
                  <label className="cw-stack-sm" style={{ gap: 4, flex: '0 1 110px' }}>
                    <small>开始</small>
                    <input type="time" className="cw-input" required disabled={submitting} value={startHm}
                      onChange={e => { setStartHm(e.target.value); resetOpId(); }} />
                  </label>
                  <label className="cw-stack-sm" style={{ gap: 4, flex: '0 1 110px' }}>
                    <small>结束</small>
                    <input type="time" className="cw-input" required disabled={submitting} value={endHm}
                      onChange={e => { setEndHm(e.target.value); resetOpId(); }} />
                  </label>
                </div>
                {invalidWindow && <small className="cw-nb-warn" role="alert">结束时间需要晚于开始时间。</small>}

                <label className="cw-stack-sm" style={{ gap: 4 }}>
                  <small>补充一句想约的细节（选填，最多 300 字）</small>
                  <input
                    className="cw-input"
                    maxLength={300}
                    disabled={submitting}
                    placeholder="比如：这次换道新菜 / 一起逛没走完的角落…"
                    value={detail}
                    onChange={e => { setDetail(e.target.value); resetOpId(); }}
                  />
                </label>

                {submitError && <div className="cw-banner is-error" role="alert">{submitError}</div>}

                <div className="cw-chips">
                  <button
                    type="submit"
                    className="cw-btn is-primary is-sm"
                    disabled={submitting || invalidWindow || !selectedPeers.length || !title.trim() || !date || !startHm || !endHm}
                  >
                    <Repeat size={13} />{submitting ? '正在发出约定…' : `发出共同约定（${selectedPeers.length} 位）`}
                  </button>
                  <button type="button" className="cw-btn is-sm is-ghost" disabled={submitting} onClick={safeClose}>取消</button>
                </div>
              </>
            )}
          </form>
        ) : null}
      </div>
    </div>
    </div>
  );
  return typeof document === 'undefined' ? modal : createPortal(modal, document.body);
}
