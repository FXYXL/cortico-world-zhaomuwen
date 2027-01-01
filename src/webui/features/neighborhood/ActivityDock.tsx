import type { ReactNode } from 'react';
import type { NeighborhoodSnapshot } from '../../../neighborhood/shared-types';
import type { WebUiPanelContext } from '../../api/types';
import type { ModuleRuntimeProps } from '../../shell/types';
import { SharedDiningSection } from './SharedDiningSection';
import { SharedOutingSection } from './SharedOutingSection';
import { useNeighborhoodStream } from './useNeighborhoodStream';
import './neighborhood.css';

export interface EmbeddedNeighborhoodContext {
  snapshot?: NeighborhoodSnapshot;
  refresh: () => Promise<void>;
  error?: string;
  goToNeighborhood?: () => void;
}

function StreamSubscriber({
  ctx,
  navigate,
  children,
}: {
  ctx: WebUiPanelContext;
  navigate?: ModuleRuntimeProps['navigate'];
  children: (nb: EmbeddedNeighborhoodContext) => ReactNode;
}) {
  const { snapshot, refresh, error } = useNeighborhoodStream(ctx);
  const goToNeighborhood = navigate
    ? () => navigate('neighborhood', { subTab: snapshot && !snapshot.bindings.length ? 'pairing' : 'living' })
    : undefined;
  return <>{children({ snapshot, refresh: async () => { await refresh(); }, error, goToNeighborhood })}</>;
}

/**
 * 在原版朝暮小灶 / 城中漫游外层按需挂载邻里实时流：
 * - 单宠关闭邻里（enabled=false）时完全不订阅、零请求、零渲染开销；
 * - 开启邻里时将实时快照与刷新句柄注入原版小灶/漫游，实现原生融合。
 */
export function NeighborhoodStreamBridge({
  enabled,
  ctx,
  navigate,
  children,
}: {
  enabled: boolean;
  ctx: WebUiPanelContext;
  navigate?: ModuleRuntimeProps['navigate'];
  children: (nb?: EmbeddedNeighborhoodContext) => ReactNode;
}) {
  if (!enabled) return <>{children(undefined)}</>;
  return <StreamSubscriber ctx={ctx} navigate={navigate}>{children}</StreamSubscriber>;
}

interface ActivityDockProps {
  kind: 'dining' | 'outing';
  ctx: WebUiPanelContext;
  navigate?: ModuleRuntimeProps['navigate'];
  initialSnapshot?: NeighborhoodSnapshot;
}

/** 兼容入口：仅在有进行中多宠活动或待回应邀请时直接平铺渲染对应现场，平时零占位。 */
export function ActivityDock({ kind, ctx, navigate, initialSnapshot }: ActivityDockProps) {
  const { snapshot: data, refresh, error } = useNeighborhoodStream(ctx, initialSnapshot);
  if (!data) return null;
  const state = kind === 'dining' ? data.dining : data.outing;
  if (!state || (!state.active && !state.pending && !state.invites.length)) return null;
  const goToNeighborhood = navigate ? () => navigate('neighborhood', { subTab: 'living' }) : undefined;
  return <div className="cw-nb cw-stack-sm" aria-label={kind === 'dining' ? '进行中的多宠共厨' : '进行中的多宠同游'}>
    {error && <div className="cw-nb-alert" role="alert">{error}</div>}
    {kind === 'dining'
      ? <SharedDiningSection ctx={ctx} data={data} refresh={refresh} embeddedInDining goToNeighborhood={goToNeighborhood} />
      : <SharedOutingSection ctx={ctx} data={data} refresh={refresh} embeddedInOuting goToNeighborhood={goToNeighborhood} />}
  </div>;
}
