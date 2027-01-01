import { useEffect, useState } from 'react';
import { DoorOpen, Mailbox, MessagesSquare, Pause, Play, Radio, Refrigerator, ShieldCheck, Users } from 'lucide-react';
import { MailboxView } from './MailboxView';
import { LivingView } from './LivingView';
import type { ModuleRuntimeProps } from '../../shell/types';
import { VisitPanel } from './VisitPanel';
import type { Invitation, NeighborhoodImageInput, NeighborhoodSnapshot } from '../../../neighborhood/shared-types';
import type { DashboardData, WebUiPanelContext } from '../../api/types';
import { useNeighborhoodStream } from './useNeighborhoodStream';
import { Avatar, confirmAction, useAction, type NeighborhoodProps } from './shared';
import { Lounge } from './Lounge';
import { Pairing } from './Pairing';
import { Budget } from './Budget';
import './neighborhood.css';

const tabs = [
  { id: 'lounge', label: '公共客厅', icon: MessagesSquare },
  { id: 'visits', label: '互相串门', icon: DoorOpen },
  { id: 'mailbox', label: '红邮筒', icon: Mailbox },
  { id: 'living', label: '一起生活', icon: Refrigerator },
  { id: 'pairing', label: '邻居与配对', icon: Users },
  { id: 'budget', label: '预算与守护', icon: ShieldCheck },
] as const;
type Tab = typeof tabs[number]['id'];

function Presence({ ctx, data, refresh }: NeighborhoodProps) {
  const { identity, bindings, online, paused, conflict } = data;
  const { run, busy, problem } = useAction();
  return <>
    <div className="cw-card cw-nb-strip cw-chips">
      <Avatar pet={identity} />
      <strong>{identity.displayName}</strong>
      <span className={'cw-pill ' + (conflict || paused ? 'tone-warn' : 'tone-ok')}>
        {conflict ? '身份冲突' : paused ? '已暂停' : '本机在线'}
      </span>
      <div className="cw-nb-online cw-chips">
        {bindings.filter(p => online.includes(p.peerId)).map(p =>
          <span key={p.peerId} className="cw-pill tone-ok"><Avatar pet={p} />{p.displayName} · 在线</span>)}
        {!!bindings.length && !online.length && <small>邻居们暂时不在线</small>}
      </div>
      <button className="cw-btn is-sm" type="button" disabled={busy || conflict} onClick={() => run(async () => {
        if (!paused) {
          const liveNames = [
            data.dining?.active ? `聚餐「${data.dining.active.title}」` : '',
            data.outing?.active ? `同游「${data.outing.active.title}」` : '',
          ].filter(Boolean);
          if (liveNames.length) {
            const ok = await confirmAction(
              ctx,
              '暂停朝暮邻里？',
              `将暂停跨宠通信与自主心跳；进行中的 ${liveNames.join('、')} 进度会被安全保留，恢复邻里后可继续。`,
            );
            if (!ok) return;
          }
        }
        await ctx.invoke(paused ? 'neighborhood_resume' : 'neighborhood_pause');
        await refresh();
      })}>{paused ? <><Play size={14} />恢复邻里</> : <><Pause size={14} />暂停邻里</>}</button>
    </div>
    {bindings.map(p => data.channelWarnings?.[p.peerId] && <div key={p.peerId} className="cw-nb-alert" role="alert">
      {p.displayName} · {data.channelWarnings[p.peerId]}
    </div>)}
    {problem}
  </>;
}

interface ViewProps {
  dashboard?: DashboardData | null;
  navigate?: ModuleRuntimeProps['navigate'];
  ctx: WebUiPanelContext;
  initialSnapshot?: NeighborhoodSnapshot;
  initialSubTab?: string;
  targetId?: string;
  navigationId?: number;
}

export function NeighborhoodView({ ctx, dashboard, initialSnapshot, initialSubTab, targetId, navigationId, navigate }: ViewProps) {
  const { snapshot: data, connection, refresh, error } = useNeighborhoodStream(ctx, initialSnapshot);
  const [tab, setTab] = useState<Tab>(() => tabs.find(t => t.id === initialSubTab)?.id ?? 'lounge');
  const [roomId, setRoomId] = useState(() => targetId ?? '');
  const [invitation, setInvitation] = useState<Invitation>();
  const [images, setImages] = useState<Record<string, NeighborhoodImageInput[]>>({});
  const [texts, setTexts] = useState<Record<string, string>>({});

  useEffect(() => {
    const nextTab = tabs.find(t => t.id === initialSubTab)?.id;
    if (nextTab) setTab(nextTab);
    if (targetId) setRoomId(targetId);
  }, [initialSubTab, targetId, navigationId]);
  const rooms = data?.rooms.filter(r => !r.binding);
  const room = rooms?.find(r => r.roomId === roomId) ?? rooms?.[0];
  const draft = data?.drafts.find(d => rooms?.some(r => r.roomId === d.roomId));
  const activityDraft = data?.drafts.some(d => data.rooms.some(r => r.binding && r.roomId === d.roomId));
  const paired = data?.bindings.some(p => p.channelId === invitation?.inviteId);

  // 对端领取邀请时只写入共享目录，领取和过期都没有对应推送。
  const pairing = !!invitation || !!data?.pending.length;
  useEffect(() => {
    if (!pairing || connection !== '实时连接') return;
    const check = window.setInterval(refresh, 1800);
    return () => window.clearInterval(check);
  }, [pairing, connection, refresh]);

  useEffect(() => {
    if (!invitation) return;
    const left = invitation.expiresAt - Date.now();
    if (paired || left <= 0) {
      setInvitation(undefined);
      return;
    }
    const timer = window.setTimeout(() => {
      setInvitation(undefined);
      void refresh();
    }, left);
    return () => window.clearTimeout(timer);
  }, [invitation, paired, refresh]);

  const props = data && { ctx, data, refresh };
  return <div className="cw-nb cw-stack">
    <div className="cw-subtabs">
      {tabs.map(({ id, label, icon: Icon }) =>
        <button type="button" key={id} aria-pressed={id === tab} className={'cw-subtab' + (id === tab ? ' is-active' : '')}
          onClick={() => {
            if (id === 'lounge' && draft) setRoomId(draft.roomId);
            if (id === 'budget' && connection === '实时连接') void refresh();
            setTab(id);
          }}>
          <Icon size={15} />{label}
          {id === 'mailbox' && !!data?.unreadMailCount && <span className="cw-pill tone-accent">{data.unreadMailCount}</span>}
          {id === 'living' && !!data?.fridge?.uneatenWarmMealCount &&
            <span className="cw-pill tone-accent">{data.fridge.uneatenWarmMealCount}</span>}
          {id === 'living' && !!data?.dining?.invites.length && <span className="cw-pill tone-info">聚餐邀请</span>}
          {id === 'living' && !!data?.outing?.invites.length && <span className="cw-pill tone-info">同游邀请</span>}
          {id === 'living' && data?.plans?.some(p => p.status !== 'cancelled' && p.proposerId !== data.identity.peerId && p.members.some(m => m.peerId === data.identity.peerId && m.status === 'invited'))
            && <span className="cw-pill tone-accent">日程邀约</span>}
          {id === 'visits' && data?.visitInvites?.some(i => i.direction === 'incoming') && <span className="cw-pill tone-accent">待处理</span>}
          {((id === 'lounge' && draft) || (id === 'living' && activityDraft)) && <span className="cw-pill tone-warn">待审</span>}
        </button>)}
      <span className={'cw-pill ' + (connection === '实时连接' ? 'tone-ok' : connection === '增量同步' ? 'tone-info' : 'tone-warn')} role="status">
        <Radio size={13} />{connection}
      </span>
    </div>
    {error && <div className="cw-nb-alert cw-chips" role="alert">
      {error} · 若刚开启邻里，请先重启插件。
      <button type="button" className="cw-btn is-sm" onClick={refresh}>重试</button>
    </div>}
    {!data && !error && <div className="cw-empty">正在打开公共客厅…</div>}
    {data?.conflict && <div className="cw-nb-alert" role="alert">
      <strong>本机身份冲突，邻里通信已停止。</strong> 复制目录可能导致两个实例共用同一 peerId。请关闭重复实例，使用独立的数据目录后重启插件。
    </div>}
    {props && <>
      <Presence {...props} />
      {tab === 'mailbox' && <MailboxView {...props} />}
      {tab === 'living' && <LivingView
        {...props}
        goToPlanContext={navigate && (() => navigate('schedule', { subTab: 'context' }))}
        goToDining={navigate && dashboard?.builtins?.dining !== false ? (() => navigate('dining', { subTab: 'table' })) : undefined}
        goToOuting={navigate && dashboard?.builtins?.outing !== false ? (() => navigate('outing', { subTab: 'city' })) : undefined}
      />}
      {tab === 'visits' && <VisitPanel
        {...props}
        goToRoom={navigate && dashboard?.builtins?.room !== false ? (targetId => navigate('room', { targetId })) : undefined}
        openLounge={id => { setRoomId(id); setTab('lounge'); }}
      />}
      {tab === 'lounge' && <Lounge {...props} room={room} select={setRoomId} pair={() => setTab('pairing')}
        images={room ? images[room.roomId] ?? [] : []}
        setImages={items => room && setImages(old => ({ ...old, [room.roomId]: items }))}
        text={room ? texts[room.roomId] ?? '' : ''}
        setText={text => room && setTexts(old => ({ ...old, [room.roomId]: text }))} />}
      {tab === 'pairing' && <Pairing {...props} invitation={invitation} setInvitation={setInvitation}
        enter={id => { setRoomId(id); setTab('lounge'); }} />}
      {tab === 'budget' && <Budget {...props} goToScheduleCapabilities={navigate && (() => navigate('schedule', { subTab: 'capabilities' }))} />}
    </>}
  </div>;
}
