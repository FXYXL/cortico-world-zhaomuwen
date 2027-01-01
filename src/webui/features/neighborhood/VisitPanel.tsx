import { useEffect, useState } from 'react';
import { Clock, Coffee, DoorOpen, House, MessagesSquare, Send, Users } from 'lucide-react';
import {
  VISIT_EMOTES, type VisitEmoteKind, type VisitOpenLoungeResult,
} from '../../../neighborhood/shared-types';
import { emoteLabels } from '../room/GuestStand';
import { NoticeButton } from './NoticeButton';
import { Avatar, useAction, type NeighborhoodProps } from './shared';

interface Props extends NeighborhoodProps {
  roomId?: string;
  roomName?: string;
  goToRoom?(id: string): void;
  openLounge?(roomId: string): void;
}

const loungeStateLabels: Record<VisitOpenLoungeResult['results'][number]['state'], string> = {
  invited: '已发出直邀，等待入座',
  joined: '已在客厅中',
  offline: '暂时离线',
  denied: '未开放客厅权限或已静音',
  expired: '串门已失效',
  failed: '邀请未送出',
};

export function VisitPanel({ ctx, data, refresh, roomId, roomName, goToRoom, openLounge }: Props) {
  const { guests, visiting, visitInvites, bindings, online } = data;
  const { run, busy, problem } = useAction();
  const [loungeOpenPicker, setLoungeOpenPicker] = useState(false);
  const [pickedVisitIds, setPickedVisitIds] = useState<string[]>([]);
  const [loungeOpId, setLoungeOpId] = useState('');
  const [loungeResult, setLoungeResult] = useState<VisitOpenLoungeResult | null>(null);
  const [selectedLoungeRoomId, setSelectedLoungeRoomId] = useState('');
  const [coNote, setCoNote] = useState('');
  const [farewellNote, setFarewellNote] = useState('');
  const [lastCoReq, setLastCoReq] = useState<{ visitId: string; requestId: string; targetName: string; kind: VisitEmoteKind } | null>(null);
  const [confirmedCoNote, setConfirmedCoNote] = useState<{ requestId: string; text: string } | null>(null);
  const locked = busy || data.conflict || data.paused;
  const newOpId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `op-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  useEffect(() => {
    if (!visiting || (lastCoReq && lastCoReq.visitId !== visiting.visitId)) {
      setLastCoReq(null);
      setConfirmedCoNote(null);
      setCoNote('');
    }
  }, [visiting?.visitId]);
  const lastCoAck = lastCoReq && visiting?.visitId === lastCoReq.visitId
    ? (data.coVisitEmoteAcks ?? []).find(a => a.requestId === lastCoReq.requestId)
    : undefined;
  useEffect(() => {
    if (!lastCoAck || !lastCoReq) return;
    const text = lastCoAck.ok
      ? `房主已转发给 ${lastCoReq.targetName} 的${emoteLabels[lastCoReq.kind]}～`
      : (lastCoAck.reason || `房主暂未转发给 ${lastCoReq.targetName} 的互动`);
    setConfirmedCoNote({ requestId: lastCoReq.requestId, text });
  }, [lastCoAck?.requestId, lastCoAck?.ok, lastCoAck?.reason, lastCoReq]);
  const act = (visitId: string, action: 'accept' | 'decline' | 'leave', note?: string) => run(async () => {
    const clean = action === 'leave' && note?.trim() ? note.trim() : undefined;
    await ctx.invoke(`neighborhood_visit_${action}`, [{ visitId, ...(clean ? { note: clean } : {}) }]);
    if (action === 'leave') setFarewellNote('');
    await refresh();
  });
  const extendVisit = (visitId: string, addMinutes = 30) => run(async () => {
    await ctx.invoke('neighborhood_visit_extend', [{ visitId, addMinutes }]);
    await refresh();
  });
  const formatStay = (enteredAt: number, untilAt?: number) => {
    const now = Date.now();
    const stayed = Math.max(1, Math.floor((now - enteredAt) / 60_000));
    if (!untilAt) return `已坐 ${stayed} 分钟 · 不限时`;
    const left = Math.ceil((untilAt - now) / 60_000);
    return left > 0 ? `已坐 ${stayed} 分钟 · 约剩 ${left} 分钟` : `已坐 ${stayed} 分钟 · 已满时`;
  };
  const invite = (peerId: string) => run(async () => {
    await ctx.invoke('neighborhood_visit_invite', [{ peerId, roomId, roomName }]);
    await refresh();
  });
  const sendCoEmote = (targetRef: string, targetName: string, kind: VisitEmoteKind) => run(async () => {
    if (!visiting?.coVisit) return;
    const res = await ctx.invoke<{ ok: true; requestId: string; state: 'requested' | 'forwarded' | 'delivered' | 'rejected'; reason?: string }>('neighborhood_visit_co_emote', [{
      visitId: visiting.visitId,
      rosterRevision: visiting.coVisit.revision,
      targetRef,
      kind,
    }]);
    setLastCoReq({ visitId: visiting.visitId, requestId: res.requestId, targetName, kind });
    setConfirmedCoNote(null);
    if (res?.state === 'rejected') {
      setCoNote(res.reason || `房主暂未转发给 ${targetName} 的互动`);
    } else if (res?.state === 'delivered') {
      setCoNote(`已向 ${targetName} 送出${emoteLabels[kind]}～`);
    } else {
      setCoNote(`已向房主发出给 ${targetName} ${emoteLabels[kind]} 的请求`);
    }
    await refresh();
  });
  const effectiveCoNote = (confirmedCoNote && lastCoReq && confirmedCoNote.requestId === lastCoReq.requestId)
    ? confirmedCoNote.text
    : lastCoAck && lastCoReq
      ? (lastCoAck.ok
        ? `房主已转发给 ${lastCoReq.targetName} 的${emoteLabels[lastCoReq.kind]}～`
        : (lastCoAck.reason || `房主暂未转发给 ${lastCoReq.targetName} 的互动`))
      : coNote;
  const targetRoomId = roomId || 'main';
  const here = guests.filter(g => !roomId || g.hostRoomId === roomId);
  const onlineGuests = here.filter(g => !g.offline && online.includes(g.peerId));
  const onlineRoomIds = [...new Set(onlineGuests.map(g => g.hostRoomId))];
  // 同一物理房间下的在线访客才可一起一键开客厅；独立面板支持在多个有客房间间切换。
  const activeLoungeRoomId = roomId
    || (onlineRoomIds.includes(selectedLoungeRoomId) ? selectedLoungeRoomId : onlineRoomIds[0])
    || 'main';
  const loungeCandidates = onlineGuests.filter(g => g.hostRoomId === activeLoungeRoomId);
  const validPickedVisitIds = pickedVisitIds.filter(id => loungeCandidates.some(g => g.visitId === id));
  const targetRoomGuests = guests.filter(g => g.hostRoomId === targetRoomId);
  const outgoingTarget = visitInvites.filter(i => i.direction === 'outgoing' && i.hostRoomId === targetRoomId);
  const seatsUsed = targetRoomGuests.length + outgoingTarget.length;
  const seatsFull = seatsUsed >= 3;
  const available = bindings.filter(p => online.includes(p.peerId) && !guests.some(g => g.peerId === p.peerId)
    && !visitInvites.some(i => i.peerId === p.peerId && i.direction === 'outgoing'));
  const coGuests = visiting?.coVisit && visiting.coVisit.expiresAt > Date.now()
    ? visiting.coVisit.guests : [];
  const coEmotes = (data.coVisitEmotes ?? []).filter(e => e.visitId === visiting?.visitId && e.expiresAt > Date.now());

  const openVisitLounge = () => run(async () => {
    if (!validPickedVisitIds.length) throw new Error('请至少勾选一位当前房间的在线访客。');
    const reqId = loungeOpId || newOpId();
    if (!loungeOpId) setLoungeOpId(reqId);
    const res = await ctx.invoke<VisitOpenLoungeResult>('neighborhood_visit_open_lounge', [{
      hostRoomId: activeLoungeRoomId,
      visitIds: validPickedVisitIds,
      requestId: reqId,
    }]);
    setLoungeResult(res);
    setLoungeOpenPicker(false);
    await refresh();
  });

  return <section className="cw-card cw-stack-sm cw-nb-visits">
    <h3 className="cw-card-title">
      <DoorOpen size={16} />{roomName || '互相串门'} · {here.length} 位访客
      {outgoingTarget.length > 0 && `（另 ${outgoingTarget.length} 位受邀中）`}
      <span className="cw-pill tone-info" style={{ marginLeft: 4 }}>{roomId ? '本房客座' : '主房客座'} {seatsUsed}/3</span>
    </h3>
    {visiting && <div className="cw-nb-subtle-box cw-stack-sm">
      <div className="cw-nb-between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div className="cw-chips">
          <span>正在<strong>{visiting.displayName}</strong>的「{visiting.roomName}」做客{visiting.offline && ' · 暂时离线'}</span>
          <span className={'cw-pill ' + (visiting.untilAt && visiting.untilAt <= Date.now() ? 'tone-warn' : 'tone-info')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Clock size={12} />{formatStay(visiting.enteredAt, visiting.untilAt)}
          </span>
        </div>
        <div className="cw-chips">
          {!visiting.offline && visiting.untilAt !== undefined && (
            <button type="button" className="cw-btn is-sm is-ghost" disabled={locked}
              title="再多坐 30 分钟"
              onClick={() => extendVisit(visiting.visitId, 30)}>
              <Coffee size={13} />续杯 +30m
            </button>
          )}
          <button type="button" className="cw-btn is-sm" disabled={busy}
            onClick={() => act(visiting.visitId, 'leave', farewellNote)}>
            <House size={14} />一键回家
          </button>
        </div>
      </div>
      <div className="cw-nb-between" style={{ gap: 6 }}>
        <input
          className="cw-input"
          style={{ flex: 1, fontSize: 12 }}
          maxLength={200}
          disabled={busy}
          placeholder="临走可留一句告别纸条给房主小房间（可选，≤200 字）"
          value={farewellNote}
          onChange={e => setFarewellNote(e.target.value)}
        />
      </div>
      {coGuests.length > 0 && <div className="cw-stack-sm">
        <small style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Users size={13} />同屋伙伴（经房主中继轻互动，不耗 Token、不泄露真实编号）：
        </small>
        {coGuests.map(cg => {
          const latest = coEmotes.filter(e => e.fromRef === cg.guestRef).at(-1);
          return <div key={cg.guestRef} className="cw-nb-between" style={{ gap: 6, flexWrap: 'wrap' }}>
            <div className="cw-chips">
              <span>{cg.preset === 'whale' ? '🐳' : '🐱'} <strong>{cg.displayName}</strong></span>
              {latest && <span className="cw-pill tone-accent">{emoteLabels[latest.kind]}</span>}
            </div>
            <div className="cw-chips">
              {VISIT_EMOTES.map(kind => <button key={kind} type="button" className="cw-btn is-sm is-ghost"
                disabled={locked || Boolean(visiting.offline)}
                onClick={() => sendCoEmote(cg.guestRef, cg.displayName, kind)}>
                {emoteLabels[kind]}
              </button>)}
            </div>
          </div>;
        })}
        {effectiveCoNote && <small role="status">{effectiveCoNote}</small>}
      </div>}
    </div>}
    {visitInvites.map(i => <div key={i.visitId} className="cw-nb-between">
      {i.direction === 'incoming' ? <>
        <span>{i.displayName}邀请你去「{i.roomName}」坐坐</span>
        <div className="cw-chips">
          <button type="button" className="cw-btn is-primary is-sm" disabled={locked || !!visiting}
            onClick={() => act(i.visitId, 'accept')}>接受</button>
          <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => act(i.visitId, 'decline')}>婉拒</button>
        </div>
      </> : <>
        <small>已邀请{i.displayName}来「{i.roomName}」</small>
        <button type="button" className="cw-btn is-sm is-ghost" disabled={busy} onClick={() => act(i.visitId, 'leave')}>撤回</button>
      </>}
    </div>)}
    {here.map(g => <div key={g.visitId} className="cw-nb-between" style={{ gap: 8, flexWrap: 'wrap' }}>
      <div className="cw-chips"><Avatar pet={g} /><strong>{g.displayName}</strong>
        <span className={'cw-pill ' + (g.offline ? 'tone-warn' : 'tone-ok')}>{g.offline ? '暂时离线' : '做客中'}</span>
        <span className={'cw-pill ' + (g.untilAt && g.untilAt <= Date.now() ? 'tone-warn' : '')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <Clock size={12} />{formatStay(g.enteredAt, g.untilAt)}
        </span>
      </div>
      <div className="cw-chips">
        {!g.offline && <NoticeButton ctx={ctx} kind="visit" id={g.visitId} petName={data.identity.displayName} disabled={locked} />}
        {!g.offline && g.untilAt !== undefined && <button type="button" className="cw-btn is-sm is-ghost" disabled={locked}
          title="留茶再多坐 30 分钟"
          onClick={() => extendVisit(g.visitId, 30)}>
          <Coffee size={13} />续杯 +30m
        </button>}
        {!roomId && (goToRoom
          ? <button type="button" className="cw-link-btn" onClick={() => goToRoom(g.hostRoomId)}>前往小房间同框</button>
          : <small>请在生活面板前往小房间同框</small>)}
        <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => act(g.visitId, 'leave')}>送客</button>
      </div>
    </div>)}
    {loungeCandidates.length > 0 && <div className="cw-stack-sm">
      <div className="cw-chips">
        <button
          type="button"
          className="cw-btn is-sm"
          disabled={locked}
          onClick={() => {
            setLoungeOpenPicker(open => !open);
            setPickedVisitIds(loungeCandidates.map(g => g.visitId));
            setLoungeOpId(newOpId());
          }}
        >
          <MessagesSquare size={13} />一起去公共客厅
        </button>
        {loungeResult?.loungeRoomId && openLounge && (
          <button type="button" className="cw-btn is-sm is-primary" onClick={() => openLounge(loungeResult.loungeRoomId)}>
            进入刚开的客厅
          </button>
        )}
      </div>
      {loungeOpenPicker && <div className="cw-nb-subtle-box cw-stack-sm">
        {!roomId && onlineRoomIds.length > 1 && <div className="cw-chips">
          <small>选择有访客的房间：</small>
          {onlineRoomIds.map(rid => <button key={rid} type="button"
            className={`cw-chip${activeLoungeRoomId === rid ? ' is-active' : ''}`}
            onClick={() => {
              setSelectedLoungeRoomId(rid);
              setPickedVisitIds(onlineGuests.filter(g => g.hostRoomId === rid).map(g => g.visitId));
              setLoungeOpId(newOpId());
            }}>
            {rid === 'main' ? '主房' : `房间 ${rid.slice(0, 8)}`}（{onlineGuests.filter(g => g.hostRoomId === rid).length} 位）
          </button>)}
        </div>}
        <small>选择要邀进公共客厅的当前房间访客（将按对方客厅权限发出直邀，成员确认入座后互相可见公开名片）：</small>
        <div className="cw-chips">
          {loungeCandidates.map(g => <label key={g.visitId} className="cw-chip">
            <input type="checkbox" checked={validPickedVisitIds.includes(g.visitId)} onChange={e => {
              setPickedVisitIds(cur => e.target.checked
                ? [...cur.filter(id => loungeCandidates.some(c => c.visitId === id)), g.visitId]
                : cur.filter(id => id !== g.visitId));
              setLoungeOpId(newOpId());
            }} />
            {g.displayName}
          </label>)}
        </div>
        <div className="cw-chips">
          <button type="button" className="cw-btn is-primary is-sm" disabled={locked || !validPickedVisitIds.length}
            onClick={openVisitLounge}>发出客厅邀请</button>
          <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setLoungeOpenPicker(false)}>取消</button>
        </div>
      </div>}
      {loungeResult && <div className="cw-nb-subtle-box cw-stack-sm" role="status">
        <small>
          <strong>客厅邀请结果</strong>
          {!loungeResult.loungeRoomId
            ? (loungeResult.closed ? '（原公共客厅已关闭，如需重新邀请请开启新操作）' : '（未新建客厅，暂无满足条件的访客）')
            : (loungeResult.reused ? '（复用同一次操作创建的公共客厅）' : '（已新建专属公共客厅）')}
        </small>
        {loungeResult.results.map(r => (
          <small key={r.visitId}>
            {r.displayName || r.visitId.slice(0, 6)}：{loungeStateLabels[r.state]}{r.reason ? `（${r.reason}）` : ''}
          </small>
        ))}
      </div>}
    </div>}
    <div className="cw-chips">
      {available.map(p => <button key={p.peerId} type="button" className="cw-btn is-sm" disabled={locked || seatsFull}
        onClick={() => invite(p.peerId)}><Send size={13} />邀请{p.displayName}来{roomId ? '这里' : '主房'}</button>)}
      {seatsFull && available.length > 0 && <small role="status">当前房间客座已满（3/3，含待接受邀请），请先送客或撤回邀请。</small>}
      {!available.length && !here.length && !visitInvites.length && <small>暂时没有可以邀请的在线邻居。</small>}
    </div>
    {!roomId && <small>邀请会展示房间名，做客时分享昵称和获准的贴纸。访客只在受邀房间出现；是否实时提醒本宠可在「预算与守护 · 自主互动」中调整。</small>}
    {problem}
  </section>;
}
