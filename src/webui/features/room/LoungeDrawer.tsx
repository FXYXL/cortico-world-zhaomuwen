import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Mailbox, MessagesSquare, X } from 'lucide-react';
import type { RoomTheme } from '../../../room/types';
import { MailboxView } from '../neighborhood/MailboxView';
import { MailBadges, NeighborhoodMailboxHotspot } from './NeighborhoodMailboxHotspot';
import { VISIT_EMOTES, type GuestPresence, type LoungeRoomState, type OutgoingVisit } from '../../../neighborhood/shared-types';
import type { ModuleRuntimeProps } from '../../shell/types';
import { useNeighborhoodStream } from '../neighborhood/useNeighborhoodStream';
import { Chat } from '../neighborhood/Chat';
import { VisitPanel } from '../neighborhood/VisitPanel';
import { GuestLayer, type SceneProps } from './GuestLayer';
import { EmoteBadge, emoteLabels, type SpriteCache } from './GuestStand';
import { useAction, type NeighborhoodProps } from '../neighborhood/shared';
import './visits.css';

type Host = Pick<ModuleRuntimeProps, 'ctx' | 'navigate'>;
type Stream = ReturnType<typeof useNeighborhoodStream>;
type Drawer = 'mailbox' | 'lounge' | null;

export interface RoomNeighbors {
  peerId?: string;
  displayName?: string;
  latestQuote?: string;
  latestQuoteFor(peerIds: string[]): string | undefined;
  sharePhotoToPeers(galleryId: string, peerIds: string[], caption?: string): Promise<{ roomId: string; reused: boolean; waitingJoin: boolean }>;
  guests: GuestPresence[];
  visiting?: OutgoingVisit | null;
  drawer(roomId: string, name: string, photo?: () => void): ReactNode;
  actions(roomId: string, photo?: () => void): ReactNode;
  selfBadge(motion: boolean): ReactNode;
  layer(scene: SceneProps & { theme: RoomTheme }): ReactNode;
}

export function VisitActions({ ctx, data, refresh, roomId, photo }: NeighborhoodProps & { roomId: string; photo?: () => void }) {
  const [selected, select] = useState('');
  const { run, busy, problem } = useAction();
  const guests = data.guests.filter(g => g.hostRoomId === roomId && !g.offline && data.online.includes(g.peerId));
  type Target =
    | { key: string; name: string; kind: 'direct'; visitId: string }
    | { key: string; name: string; kind: 'co'; visitId: string; rosterRevision: number; targetRef: string };
  const targets: Target[] = guests.map(g => ({ key: 'v:' + g.visitId, name: g.displayName + '（访客）', kind: 'direct', visitId: g.visitId }));
  const host = data.visiting;
  if (host && !host.offline && data.online.includes(host.peerId)) {
    targets.push({ key: 'v:' + host.visitId, name: host.displayName + '（房主）', kind: 'direct', visitId: host.visitId });
    if (host.coVisit && host.coVisit.expiresAt > Date.now()) {
      for (const cg of host.coVisit.guests) {
        targets.push({
          key: 'co:' + cg.guestRef,
          name: `${cg.preset === 'whale' ? '🐳' : '🐱'} ${cg.displayName}（同屋伙伴）`,
          kind: 'co',
          visitId: host.visitId,
          rosterRevision: host.coVisit.revision,
          targetRef: cg.guestRef,
        });
      }
    }
  }
  const target = targets.find(t => t.key === selected) ?? targets[0];
  if (!target || data.paused || data.conflict) return null;
  return <div className="cw-visit-actions" role="group" aria-label="串门轻互动，不消耗 Token" onClick={e => e.stopPropagation()}>
    {targets.length > 1 ? <select className="cw-input" aria-label="互动对象" value={target.key} onChange={e => select(e.target.value)}>
      {targets.map(t => <option key={t.key} value={t.key}>{t.name}</option>)}
    </select> : <strong>{target.name}</strong>}
    {VISIT_EMOTES.map(kind => <button key={kind} type="button" className="cw-btn is-sm" disabled={busy}
      onClick={() => run(async () => {
        if (target.kind === 'co') {
          await ctx.invoke('neighborhood_visit_co_emote', [{
            visitId: target.visitId,
            rosterRevision: target.rosterRevision,
            targetRef: target.targetRef,
            kind,
          }]);
        } else {
          await ctx.invoke('neighborhood_visit_emote', [{ visitId: target.visitId, kind }]);
        }
        await refresh();
      })}>{emoteLabels[kind]}</button>)}
    {guests.length > 0 && photo && <button type="button" className="cw-btn is-primary is-sm" onClick={photo}>📷 同框拍立得</button>}
    {problem}
  </div>;
}

interface DrawerProps extends Host, Stream {
  photo?: () => void;
  roomId: string;
  roomName: string;
  room?: LoungeRoomState;
  select(id: string): void;
  open: Drawer;
  setOpen(value: Drawer): void;
}

export function LoungeDrawer({ ctx, navigate, snapshot: data, connection, refresh, error, roomId, roomName, room: selectedRoom, select, open, setOpen, photo }: DrawerProps) {
  const room = selectedRoom?.binding ? undefined : selectedRoom;
  const rooms = data?.rooms.filter(r => !r.binding) ?? [];
  const mailbox = open === 'mailbox';
  const [texts, setTexts] = useState<Record<string, string>>({});
  const button = useRef<HTMLButtonElement>(null);
  const root = open && button.current?.closest<HTMLElement>('.cw-root');
  const count = data ? data.guests.filter(g => g.hostRoomId === roomId).length
    + data.visitInvites.filter(i => i.direction === 'incoming').length : 0;
  const props = data && { ctx, data, refresh };
  return <>
    <button ref={button} type="button" className="cw-btn is-sm" aria-expanded={open === 'lounge'} onClick={() => setOpen(open === 'lounge' ? null : 'lounge')}>
      <MessagesSquare size={14} />串门 / 客厅
      {count > 0 && <span className="cw-pill tone-accent">{count}</span>}
      {data?.drafts.some(d => rooms.some(r => r.roomId === d.roomId)) && <span className="cw-pill tone-warn">待审</span>}
    </button>
    <button type="button" className="cw-btn is-sm" aria-expanded={mailbox} onClick={() => setOpen(mailbox ? null : 'mailbox')}>
      <Mailbox size={14} />红邮筒<MailBadges data={data} />
    </button>
    {root && createPortal(<div className="cw-root" data-theme={root.dataset.theme} data-skin={root.dataset.skin}
      style={{ position: 'fixed', inset: 0, zIndex: 1010, pointerEvents: 'none', background: 'transparent' }}
      onClick={e => e.stopPropagation()} onKeyDown={e => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setOpen(null);
          button.current?.focus();
        }
      }}>
      <aside className="cw-nb cw-room-lounge cw-card" aria-label={mailbox ? '邻里红邮筒' : '串门与公共客厅'}>
        <header className="cw-nb-between">
          <strong>{mailbox ? '邻里红邮筒' : '串门 / 客厅'}</strong><small>{connection}</small>
          <button type="button" className="cw-link-btn" onClick={() => navigate('neighborhood', {
            subTab: mailbox ? 'mailbox' : 'lounge',
            ...(mailbox || !room ? {} : { targetId: room.roomId }),
          })}>打开工作台</button>
          <button type="button" className="cw-btn is-sm" aria-label={mailbox ? '收起邮筒' : '收起客厅'} onClick={() => setOpen(null)}><X size={15} /></button>
        </header>
        {error && <div role="alert">{error}<button type="button" className="cw-link-btn" onClick={refresh}>重试</button></div>}
        {props && mailbox && <MailboxView {...props} />}
        {props && !mailbox && <>
          <VisitActions {...props} roomId={roomId} photo={photo && (() => { setOpen(null); photo(); })} />
          <VisitPanel {...props} roomId={roomId} roomName={roomName} openLounge={id => select(id)} />
          {room ? <>
            <select className="cw-input" aria-label="当前公共客厅" value={room.roomId} onChange={e => select(e.target.value)}>
              {rooms.map(r => <option key={r.roomId} value={r.roomId}>
                {r.members.find(m => m.peerId === r.hostId)?.displayName || '邻居'}的客厅 · {r.roomId.slice(0, 5)}
                {props.data.drafts.some(d => d.roomId === r.roomId) && ' · 待审'}
              </option>)}
            </select>
            <section className="cw-nb-chat" key={room.roomId}>
              <Chat {...props} room={room} text={texts[room.roomId] ?? ''}
                setText={value => setTexts(old => ({ ...old, [room.roomId]: value }))} />
            </section>
          </> : <button type="button" className="cw-btn" onClick={() => navigate('neighborhood')}>新建或加入公共客厅</button>}
        </>}
      </aside>
    </div>, document.body)}
  </>;
}

// 两种视图共用一条订阅和一次访问期间的贴纸缓存。
export default function RoomNeighborhood({ ctx, navigate, children }: Host & { children(slots: RoomNeighbors): ReactNode }) {
  const stream = useNeighborhoodStream(ctx);
  const data = stream.snapshot;
  const [selected, select] = useState('');
  const [open, setOpen] = useState<Drawer>(null);
  const [cache] = useState<SpriteCache>(() => new Map());
  const rooms = data?.rooms.filter(r => !r.binding);
  const activeGuestPeers = new Set(data?.guests.filter(g => !g.offline).map(g => g.peerId) ?? []);
  const matchingRoom = rooms?.find(r => activeGuestPeers.size > 0
    && [...activeGuestPeers].every(pid => r.members.some(m => m.peerId === pid)));
  const room = rooms?.find(r => r.roomId === selected) ?? matchingRoom ?? rooms?.[0];
  useEffect(() => {
    const keys = new Set(data?.guests.map(g => g.sprite.kind === 'asset' && g.visitId + '/' + g.sprite.sha256));
    for (const key of cache.keys()) if (key.includes('/') && !keys.has(key)) cache.delete(key);
  }, [data, cache]);
  const directEmote = data?.visitEmotes?.filter(e => e.visitId === data.visiting?.visitId).at(-1);
  const coEmote = data?.coVisitEmotes?.filter(e => e.visitId === data.visiting?.visitId && e.expiresAt > Date.now()).at(-1);
  const emote = coEmote && (!directEmote || coEmote.at >= directEmote.at)
    ? {
      emoteId: coEmote.eventId,
      visitId: coEmote.visitId,
      fromPeerId: coEmote.fromRef,
      fromName: coEmote.fromName,
      kind: coEmote.kind,
      at: coEmote.at,
      expiresAt: coEmote.expiresAt,
    }
    : directEmote;
  const latestQuoteFor = (peerIds: string[]) => {
    const myId = data?.identity.peerId;
    if (!rooms?.length || !peerIds.length || !myId) return undefined;
    const allowedMembers = new Set([myId, ...peerIds]);
    // 严格要求候选客厅的全部成员均属于本次同框授权人员子集（防止甲乙丙合影误引甲乙丁或含无关成员客厅的气泡）。
    const candidateRooms = rooms.filter(r =>
      r.members.length >= 2
      && r.members.every(m => allowedMembers.has(m.peerId))
      && r.members.some(m => m.peerId !== myId && peerIds.includes(m.peerId)));
    let best: { text: string; sentAt: number } | undefined;
    for (const r of candidateRooms) {
      const hit = r.messages.slice().reverse().find(m =>
        m.role === 'companion' && m.status === 'verified_bubble' && allowedMembers.has(m.authorId) && Boolean(m.text.trim()));
      if (hit && (!best || hit.sentAt > best.sentAt)) best = { text: hit.text, sentAt: hit.sentAt };
    }
    return best?.text;
  };
  const sharePhotoToPeers = async (galleryId: string, peerIds: string[], caption?: string) => {
    if (!peerIds.length) throw new Error('没有可分享的同框伙伴');
    const res = await ctx.invoke('neighborhood_room_share_photo', [{
      galleryId,
      peerIds,
      caption: caption || '刚拍好的同框拍立得，分享给大家一起留念～',
    }]);
    await stream.refresh();
    return res;
  };
  const latestPublic = room?.messages
    .slice()
    .reverse()
    .find((m) => m.role === 'companion' && m.status === 'verified_bubble')?.text;
  return children({
    peerId: data?.identity.peerId,
    displayName: data?.identity.displayName,
    latestQuote: latestPublic,
    latestQuoteFor,
    sharePhotoToPeers,
    guests: data?.guests.filter(g => !g.offline && data.online.includes(g.peerId)) ?? [],
    visiting: data?.visiting ?? null,
    selfBadge: motion => emote && <EmoteBadge key={emote.emoteId} event={emote} motion={motion} />,
    actions: (roomId, photo) => data && <VisitActions ctx={ctx} refresh={stream.refresh} data={data} roomId={roomId} photo={photo} />,
    drawer: (roomId, roomName, photo) => <LoungeDrawer {...stream} ctx={ctx} navigate={navigate} open={open} setOpen={setOpen} photo={photo}
      roomId={roomId} roomName={roomName} room={room} select={select} />,
    layer: scene => <>
      {scene.spatial && <NeighborhoodMailboxHotspot {...scene} data={data} onOpen={() => setOpen('mailbox')} />}
      {data && <GuestLayer key={scene.roomId} {...scene} ctx={ctx} data={data} cache={cache}
        messages={room?.messages ?? []} />}
    </>,
  });
}
