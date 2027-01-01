import { useEffect, useState } from 'react';
import { ArrowRight, MessagesSquare } from 'lucide-react';
import { DINING_PHASES, diningPhaseIndex } from '../../../neighborhood/shared-types';
import { useNeighborhoodStream } from '../neighborhood/useNeighborhoodStream';
import type { DashboardData } from '../../api/types';
import type { ModuleRuntimeProps } from '../../shell/types';

interface Props {
  ctx: ModuleRuntimeProps['ctx'];
  dashboard?: DashboardData | null;
  navigate: ModuleRuntimeProps['navigate'];
  refreshKey: string;
}

/** 此刻首页轻量的「朝暮邻里」多宠状态条：实时订阅邻里流，仅在开启邻里且已绑定邻居时展示。 */
export function NowNeighborhoodStrip({ ctx, dashboard, navigate, refreshKey }: Props) {
  const { snapshot: snap, refresh } = useNeighborhoodStream(ctx);
  const [clock, setClock] = useState(() => Date.now());

  useEffect(() => {
    void refresh();
    setClock(Date.now());
  }, [refresh, refreshKey]);

  const dining = snap?.dining?.active;
  const outing = snap?.outing?.active;
  const latestMeal = !dining && snap?.dining?.recentMeals?.length
    ? snap.dining.recentMeals.reduce((best, cur) =>
      cur.publicResult.finishedAt > best.publicResult.finishedAt ? cur : best)
    : undefined;
  const latestTrip = !outing && snap?.outing?.recentTrips?.length
    ? snap.outing.recentTrips.reduce((best, cur) =>
      cur.publicResult.finishedAt > best.publicResult.finishedAt ? cur : best)
    : undefined;

  useEffect(() => {
    const expiries = [
      latestMeal ? latestMeal.publicResult.finishedAt + 30 * 60_000 : 0,
      latestTrip ? latestTrip.publicResult.finishedAt + 30 * 60_000 : 0,
    ].filter(ts => ts > clock);
    if (!expiries.length) return;
    const delay = Math.max(1000, Math.min(...expiries) - clock + 200);
    const timer = window.setTimeout(() => setClock(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [latestMeal, latestTrip, clock]);

  if (!snap || !snap.bindings.length) return null;

  const canDining = dashboard?.builtins?.dining !== false;
  const canOuting = dashboard?.builtins?.outing !== false;
  const openDining = (subTab: 'table' | 'meals') => canDining
    ? navigate('dining', { subTab })
    : navigate('neighborhood', { subTab: 'living' });
  const openOuting = (subTab: 'city' | 'trips') => canOuting
    ? navigate('outing', { subTab })
    : navigate('neighborhood', { subTab: 'living' });

  const onlinePeers = snap.bindings.filter((p) => snap.online.includes(p.peerId));
  const diningInvites = snap.dining?.invites?.length ?? 0;
  const outingInvites = snap.outing?.invites?.length ?? 0;
  const diningPhase = dining ? DINING_PHASES[diningPhaseIndex(dining)]?.label : '';
  const diningModeLabel = dining?.mode === 'delivery'
    ? '🛵 正在外卖聚餐'
    : dining?.mode === 'dine_out'
      ? `🍽️ 正在外出聚餐${dining.placeName ? `（${dining.placeName}）` : ''}`
      : '🍳 正在共同下厨';
  const outingSpot = outing?.visited[outing.visited.length - 1]?.spotName;
  const mainRoom = snap.rooms.find((r) => !r.binding);
  const incomingVisits = snap.visitInvites.filter((i) => i.direction === 'incoming').length;
  const activeGuests = snap.guests.filter((g) => !g.offline);
  const pendingDrafts = snap.drafts.length;
  const firstDraftRoom = snap.drafts[0] ? snap.rooms.find(r => r.roomId === snap.drafts[0].roomId) : undefined;
  const upcomingPlans = (snap.plans ?? []).filter(p => p.status === 'proposed' || p.status === 'confirmed' || p.status === 'active');

  // 刚结束 30 分钟内的共同成果快捷入口（按实际结束时间选最新，并随到期自动隐藏）。
  const showFreshMeal = Boolean(latestMeal && clock - latestMeal.publicResult.finishedAt < 30 * 60_000);
  const showFreshTrip = Boolean(latestTrip && clock - latestTrip.publicResult.finishedAt < 30 * 60_000);

  const openFirstDraft = () => {
    if (firstDraftRoom?.binding?.kind === 'dining') {
      openDining('table');
      return;
    }
    if (firstDraftRoom?.binding?.kind === 'outing') {
      openOuting('city');
      return;
    }
    navigate('neighborhood', { subTab: 'lounge', ...(firstDraftRoom ? { targetId: firstDraftRoom.roomId } : mainRoom ? { targetId: mainRoom.roomId } : {}) });
  };

  return (
    <section className="cw-card cw-stack-sm" aria-label="朝暮邻里动态" style={{ padding: '12px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div className="cw-chips">
          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5 }}>
            <MessagesSquare size={15} />朝暮邻里
          </strong>
          {snap.paused
            ? <span className="cw-pill tone-warn">已暂停</span>
            : onlinePeers.length > 0
              ? onlinePeers.map((p) => <span key={p.peerId} className="cw-pill tone-ok">{p.displayName} · 在线</span>)
              : <span className="cw-pill tone-info">邻居暂时离线</span>}
          {activeGuests.length > 0 && (
            <span className="cw-pill tone-accent">
              {activeGuests.map((g) => g.displayName).join('、')} 正在房里做客
            </span>
          )}
          {snap.visiting && !snap.visiting.offline && (
            <span className="cw-pill tone-accent">正在 {snap.visiting.displayName} 的房间串门</span>
          )}
        </div>
        <div className="cw-chips">
          {diningInvites > 0 && (
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => openDining('table')}>
              🍲 聚餐邀约 {diningInvites}
            </button>
          )}
          {outingInvites > 0 && (
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => openOuting('city')}>
              🧭 同游邀约 {outingInvites}
            </button>
          )}
          {upcomingPlans.length > 0 && (
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => navigate('neighborhood', { subTab: 'living' })}>
              📅 共同约定 {upcomingPlans.length}
            </button>
          )}
          {snap.unreadMailCount > 0 && (
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => navigate('neighborhood', { subTab: 'mailbox' })}>
              📮 未读信 {snap.unreadMailCount}
            </button>
          )}
          {snap.fridge?.uneatenWarmMealCount > 0 && (
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => navigate('neighborhood', { subTab: 'living' })}>
              🍱 邻居热饭 {snap.fridge.uneatenWarmMealCount}
            </button>
          )}
          {incomingVisits > 0 && (
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => navigate('neighborhood', { subTab: 'visits' })}>
              🚪 串门邀请 {incomingVisits}
            </button>
          )}
          {pendingDrafts > 0 && (
            <button type="button" className="cw-btn is-sm is-ghost" onClick={openFirstDraft}>
              ⏳ 待审草稿 {pendingDrafts}
            </button>
          )}
          <button
            type="button"
            className="cw-btn is-sm is-ghost"
            onClick={() => navigate('neighborhood', {
              subTab: dining || outing ? 'living' : 'lounge',
              ...(!dining && !outing && mainRoom ? { targetId: mainRoom.roomId } : {}),
            })}
          >
            去看看 <ArrowRight size={13} />
          </button>
        </div>
      </div>
      {(dining || outing || showFreshMeal || showFreshTrip) && (
        <div className="cw-chips" style={{ fontSize: 12.5, color: 'var(--cw-ink-2)' }}>
          {dining && (
            <button type="button" className="cw-chip" onClick={() => openDining('table')}>
              {diningModeLabel}「{dining.title}」{diningPhase ? ` · ${diningPhase}` : ''}
            </button>
          )}
          {outing && (
            <button type="button" className="cw-chip" onClick={() => openOuting('city')}>
              🧭 正在共同漫游「{outing.place.name}」{outingSpot ? ` · ${outingSpot}` : ''}
            </button>
          )}
          {showFreshMeal && latestMeal && (
            <button type="button" className="cw-chip" onClick={() => openDining('meals')}>
              ✨ 刚收桌「{latestMeal.publicResult.title}」· 查看食记 / 留饭 / 写感言
            </button>
          )}
          {showFreshTrip && latestTrip && (
            <button type="button" className="cw-chip" onClick={() => openOuting('trips')}>
              ✨ 刚返程「{latestTrip.publicResult.place.name}」· 看手账 / 摆拾物 / 存纪念墙
            </button>
          )}
        </div>
      )}
    </section>
  );
}
