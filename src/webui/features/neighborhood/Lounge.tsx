import { useEffect, useState } from 'react';
import { Armchair, Check, DoorOpen, LogOut, PanelLeftClose, PanelLeftOpen, Pencil, Plus, Trash2, UserPlus, X } from 'lucide-react';
import type { LoungeRoomState, NeighborhoodImageInput } from '../../../neighborhood/shared-types';
import { confirmAction, CopyText, useAction, type NeighborhoodProps } from './shared';
import { Chat } from './Chat';

interface LoungeProps extends NeighborhoodProps {
  room?: LoungeRoomState;
  select(id: string): void;
  pair(): void;
  text: string;
  images: NeighborhoodImageInput[];
  setImages(images: NeighborhoodImageInput[]): void;
  setText(value: string): void;
}

function roomTitle(room: LoungeRoomState) {
  if (room.customName?.trim()) return room.customName.trim();
  const host = room.members.find(m => m.peerId === room.hostId);
  return (host ? host.displayName + '的客厅' : '等待房主接入') + ' · ' + room.roomId.slice(0, 5);
}

function RoomForm({ mode, ctx, data, refresh, select, cancel }: LoungeProps & {
  mode: 'create' | 'join';
  cancel(): void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [autoInvite, setAutoInvite] = useState(true);
  const [ticket, setTicket] = useState('');
  const { run, busy, problem } = useAction();
  const create = mode === 'create';
  async function submit() {
    let room: LoungeRoomState;
    if (create) {
      room = await ctx.invoke('neighborhood_room_create', [{ peerIds: selected, autoInvite }]);
    } else {
      let input;
      try {
        input = JSON.parse(ticket.trim());
      } catch {
        throw new Error('请粘贴房主复制的完整客厅邀请。');
      }
      if (typeof input?.roomId !== 'string' || !data.bindings.some(p => p.peerId === input.hostId)) {
        throw new Error('请检查客厅邀请，并先与房主绑定。');
      }
      room = await ctx.invoke('neighborhood_room_join', [{ roomId: input.roomId, hostId: input.hostId }]);
    }
    select(room.roomId);
    cancel();
    await refresh();
  }
  return <form className="cw-card cw-stack-sm" onSubmit={e => { e.preventDefault(); void run(submit); }}>
    <strong>{create ? '邀请哪些邻居一起坐坐？' : '加入邻居的客厅'}</strong>
    {create ? <>
      <div className="cw-chips">
        {data.bindings.map(p => <label key={p.peerId} className="cw-chip">
          <input type="checkbox" checked={selected.includes(p.peerId)} onChange={e =>
            setSelected(e.target.checked ? [...selected, p.peerId] : selected.filter(id => id !== p.peerId))} />
          {p.displayName} {data.online.includes(p.peerId) ? '· 在线' : '· 离线'}
        </label>)}
      </div>
      <label className="cw-chips" style={{ fontSize: 12.5 }}>
        <input type="checkbox" checked={autoInvite} onChange={e => setAutoInvite(e.target.checked)} />
        <span>直接向在线邻居发出入房邀请（离线邻居仍可复制邀请手动加入）</span>
      </label>
      <small>仅勾选的邻居可加入，最多 31 位。收到对方加入确认后将自动出现在成员名单中。</small>
    </> : <input className="cw-input" aria-label="客厅邀请" placeholder="在这里粘贴客厅邀请" value={ticket}
      onChange={e => setTicket(e.target.value)} />}
    {problem}
    <div className="cw-chips">
      <button className="cw-btn is-primary is-sm" disabled={busy || data.conflict || data.paused ||
        (create ? !selected.length || selected.length > 31 : !ticket.trim())}>{create ? '创建客厅' : '确认加入'}</button>
      <button type="button" className="cw-btn is-sm" onClick={cancel} disabled={busy}>取消</button>
    </div>
  </form>;
}

const RAIL_KEY = 'cw.nb.lounge.rail';

function readRailOpen() {
  try {
    return localStorage.getItem(RAIL_KEY) !== 'collapsed';
  } catch {
    return true;
  }
}

export function Lounge(props: LoungeProps) {
  const { ctx, data, refresh, select, pair } = props;
  const room = props.room?.binding ? undefined : props.room;
  const [mode, setMode] = useState<'create' | 'join'>();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteIds, setInviteIds] = useState<string[]>([]);
  const [inviteTip, setInviteTip] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [railOpen, setRailOpen] = useState<boolean>(readRailOpen);
  useEffect(() => {
    setInviteOpen(false);
    setInviteIds([]);
    setInviteTip('');
    setRenaming(false);
    setNameDraft('');
  }, [room?.roomId]);
  const { run, busy, problem } = useAction();
  const host = room?.hostId === data.identity.peerId;
  const readonly = data.paused || data.conflict;
  const lonely = !data.bindings.length;
  const publicRooms = data.rooms.filter(r => !r.binding);
  const otherDrafts = data.drafts.some(d => publicRooms.some(r => r.roomId === d.roomId && r.roomId !== room?.roomId));
  const invitablePeers = room
    ? data.bindings.filter(p => !room.members.some(m => m.peerId === p.peerId))
    : [];
  const nowMs = Date.now();
  const inviteStates = room && host ? room.inviteStates : undefined;
  const pendingInvitees = room && host
    ? inviteStates
      ? inviteStates
        .filter(s => s.state === 'invited' && (!s.expiresAt || s.expiresAt > nowMs) && !room.members.some(m => m.peerId === s.peerId))
        .map(s => s.displayName || data.bindings.find(p => p.peerId === s.peerId)?.displayName)
        .filter((n): n is string => Boolean(n))
      : (room.initialInvitees ?? [])
        .filter(id => !room.members.some(m => m.peerId === id))
        .map(id => data.bindings.find(p => p.peerId === id)?.displayName)
        .filter((n): n is string => Boolean(n))
    : [];
  const unresolvedInvitees = room && host && inviteStates
    ? inviteStates
      .filter(s => !room.members.some(m => m.peerId === s.peerId)
        && (s.state === 'failed' || s.state === 'expired' || s.state === 'revoked'
          || (s.state === 'invited' && s.expiresAt !== undefined && s.expiresAt <= nowMs)))
      .map(s => `${s.displayName || '邻居'}（${s.state === 'failed' ? '投递失败' : s.state === 'revoked' ? '已撤销' : '邀请已超时'}）`)
    : [];

  function toggleRail(next?: boolean) {
    setRailOpen(cur => {
      const value = next ?? !cur;
      try { localStorage.setItem(RAIL_KEY, value ? 'open' : 'collapsed'); } catch { /* 忽略存储异常 */ }
      return value;
    });
  }

  return <>
    {lonely && <section className="cw-card cw-nb-welcome">
      <span className="cw-nb-emblem"><Armchair size={36} strokeWidth={1.5} /></span>
      <h3>给第一位邻居留了个座</h3>
      <p>在这台电脑上打开另一只桌宠，互相核对邀请卡，就能一起聊聊天了。</p>
      <button className="cw-btn is-primary" type="button" onClick={pair}><UserPlus size={15} />邻居与配对</button>
    </section>}
    {!lonely && mode && <RoomForm {...props} key={mode} mode={mode} cancel={() => setMode(undefined)} />}
    {(!lonely || room) && <div className={'cw-nb-lounge' + (!railOpen && room ? ' is-rail-collapsed' : '')}>
      {(railOpen || !room) && <aside className="cw-card cw-nb-rail" aria-label="客厅列表">
        <div className="cw-nb-between">
          <strong style={{ fontSize: 13 }}>公共客厅（{publicRooms.length}）</strong>
          {room && <button type="button" className="cw-btn is-sm is-ghost" title="收起客厅列表，扩大聊天视野"
            aria-label="收起客厅列表" onClick={() => toggleRail(false)}><PanelLeftClose size={14} /></button>}
        </div>
        {!lonely && <>
          <button type="button" className="cw-btn is-sm is-primary" disabled={readonly} onClick={() => setMode('create')}>
            <Plus size={15} />新建公共客厅
          </button>
          <button type="button" className="cw-btn is-sm" disabled={readonly} onClick={() => setMode('join')}>
            <DoorOpen size={15} />粘贴邀请加入
          </button>
        </>}
        {publicRooms.map(r => <button type="button" key={r.roomId} className="cw-nb-room" aria-pressed={r === room}
          onClick={() => select(r.roomId)}>
          <strong>{roomTitle(r)}</strong>
          <small>{r.members.length} 位成员 · {r.roomSeq} 条消息</small>
          {data.drafts.some(d => d.roomId === r.roomId) && <span className="cw-pill tone-warn">待审核</span>}
        </button>)}
      </aside>}
      {room ? <section className="cw-card cw-nb-chat" key={room.roomId}>
        <header className="cw-nb-between">
          <div className="cw-chips">
            <button type="button" className="cw-btn is-sm is-ghost"
              aria-expanded={railOpen}
              aria-label={railOpen ? '收起客厅列表' : '展开客厅列表'}
              title={railOpen ? '收起客厅列表，加宽聊天区' : '展开客厅列表，新建或切换客厅'}
              onClick={() => toggleRail()}>
              {railOpen ? <PanelLeftClose size={15} /> : <PanelLeftOpen size={15} />}
              {!railOpen && <span>客厅 ({publicRooms.length})</span>}
              {!railOpen && otherDrafts && <span className="cw-pill tone-warn">待审核</span>}
            </button>
            <div>
              {host && renaming ? (
                <form className="cw-chips" onSubmit={e => {
                  e.preventDefault();
                  void run(async () => {
                    await ctx.invoke('neighborhood_room_rename', [{ roomId: room.roomId, name: nameDraft.trim() }]);
                    setRenaming(false);
                    await refresh();
                  });
                }}>
                  <input className="cw-input" style={{ width: 170, padding: '2px 8px' }} maxLength={24} autoFocus
                    aria-label="自定义客厅名称" placeholder="留空恢复默认名（最多 24 字）"
                    value={nameDraft} disabled={busy}
                    onChange={e => setNameDraft(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Escape') setRenaming(false); }} />
                  <button type="submit" className="cw-btn is-sm is-primary" disabled={busy} aria-label="保存客厅名称">
                    <Check size={13} />
                  </button>
                  <button type="button" className="cw-btn is-sm is-ghost" disabled={busy} aria-label="取消改名"
                    onClick={() => setRenaming(false)}>
                    <X size={13} />
                  </button>
                </form>
              ) : (
                <div className="cw-chips" style={{ gap: 4 }}>
                  <strong>{roomTitle(room)}</strong>
                  {host && <button type="button" className="cw-btn is-sm is-ghost" disabled={busy || readonly}
                    aria-label="重命名客厅" title="自定义客厅名称（同步给全员）"
                    onClick={() => { setNameDraft(room.customName ?? ''); setRenaming(true); }}>
                    <Pencil size={13} />
                  </button>}
                </div>
              )}
              <small>{host && room.members.length === 1
                ? (pendingInvitees.length
                  ? `邀请中（待确认入座）：${pendingInvitees.join('、')}${room.inviteStates?.length ? ' · 串门专属客厅仅支持通过「邀请邻居」直邀' : ' · 离线伙伴也可复制客厅邀请加入'}`
                  : (room.inviteStates?.length
                    ? '串门专属客厅仅支持通过上方「邀请邻居」发出直邀。'
                    : '复制客厅邀请，在邻居实例点击「粘贴邀请加入」。'))
                : [
                  room.members.map(p => p.displayName).join('、') || '请确认房主在线并已邀请本机',
                  pendingInvitees.length ? `邀请中：${pendingInvitees.join('、')}` : '',
                  unresolvedInvitees.length ? `未入座：${unresolvedInvitees.join('、')}` : '',
                ].filter(Boolean).join(' · ')}</small>
            </div>
          </div>
          <div className="cw-chips">
            {host && invitablePeers.length > 0 && <button type="button" className="cw-btn is-sm" disabled={busy || readonly}
              onClick={() => { setInviteOpen(open => !open); setInviteTip(''); }}>
              <UserPlus size={14} />邀请邻居
            </button>}
            {host && !room.inviteStates?.length && <CopyText label="复制客厅邀请" text={JSON.stringify({ roomId: room.roomId, hostId: room.hostId })} />}
            <button type="button" className="cw-btn is-sm is-ghost" disabled={busy || data.conflict} onClick={() => run(async () => {
              if (!await confirmAction(ctx, host ? '解散当前客厅？' : '退出当前客厅？', host ? '你是房主，解散后所有成员的这间客厅都会关闭删除。' : '本机将退出这个客厅。')) return;
              await ctx.invoke('neighborhood_room_leave', [{ roomId: room.roomId }]);
              await refresh();
            })}>{host ? <><Trash2 size={14} />解散客厅</> : <><LogOut size={14} />退出客厅</>}</button>
          </div>
        </header>
        {host && inviteOpen && invitablePeers.length > 0 && <div className="cw-stack-sm" style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--cw-surface-muted)' }}>
          <strong style={{ fontSize: 12.5 }}>直接邀请或重发邀请给未入房邻居</strong>
          <div className="cw-chips">
            {invitablePeers.map(p => <label key={p.peerId} className="cw-chip">
              <input type="checkbox" checked={inviteIds.includes(p.peerId)} onChange={e =>
                setInviteIds(cur => e.target.checked ? [...cur, p.peerId] : cur.filter(id => id !== p.peerId))} />
              {p.displayName} {data.online.includes(p.peerId) ? '· 在线' : '· 离线'}
            </label>)}
          </div>
          <div className="cw-chips">
            <button type="button" className="cw-btn is-primary is-sm" disabled={busy || readonly || !inviteIds.length}
              onClick={() => void run(async () => {
                const validIds = inviteIds.filter(id => invitablePeers.some(p => p.peerId === id));
                if (!validIds.length) {
                  setInviteIds([]);
                  return;
                }
                const res = await ctx.invoke<{ invited?: string[]; skipped?: Array<{ peerId: string; reason?: string }> }>('neighborhood_room_invite', [{ roomId: room.roomId, peerIds: validIds }]);
                const sentCount = Array.isArray(res?.invited) ? res.invited.length : validIds.length;
                const skippedCount = Array.isArray(res?.skipped) ? res.skipped.length : 0;
                if (sentCount > 0 && skippedCount > 0) {
                  setInviteTip(`已向 ${sentCount} 位邻居发出入房邀请，另有 ${skippedCount} 位因静音或未开客厅权限被跳过。`);
                } else if (sentCount > 0) {
                  setInviteTip(`已向 ${sentCount} 位邻居发出入房邀请，对方上线并确认后会自动加入。`);
                } else {
                  setInviteTip('所选邻居目前均因静音或未开启客厅权限未能发出邀请。');
                }
                setInviteIds([]);
                await refresh();
              })}>发送邀请</button>
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setInviteOpen(false)}>收起</button>
          </div>
          {inviteTip && <small role="status">{inviteTip}</small>}
        </div>}
        {problem}
        <Chat {...props} room={room} />
      </section> : <section className="cw-card cw-nb-welcome">
        <Armchair size={36} />
        <h3>一起开间客厅吧</h3>
        <p>新建客厅邀请邻居，或粘贴房主分享的客厅邀请。</p>
      </section>}
    </div>}
  </>;
}
