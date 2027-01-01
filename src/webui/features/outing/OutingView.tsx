import { useCallback, useEffect, useRef, useState } from 'react';
import { BookHeart, Compass, Heart, PackageOpen, Plus, RefreshCw } from 'lucide-react';
import { toErrorMessage } from '../../api/client.ts';
import type { DashboardData, OutingActionResult, OutingDiningBiteResult, OutingOverviewPayload, OutingPlace, WebUiPanelContext } from '../../api/types.ts';
import type { ModuleRuntimeProps } from '../../shell/types.ts';
import { setViewCache } from '../../utils/viewCache.ts';
import { City, PlaceDetail } from './City.tsx';
import { PlaceEditor } from './PlaceEditor.tsx';
import { Trips } from './Trips.tsx';
import { KeepsakeShelf, Wishes } from './Collections.tsx';
import { readPhotoLimit } from './NearbyPhotos.tsx';
import { NeighborhoodStreamBridge, type EmbeddedNeighborhoodContext } from '../neighborhood/ActivityDock.tsx';

const tabs = [
  ['city', '城中小景', Compass], ['trips', '漫游手账', BookHeart],
  ['keepsakes', '拾物架', PackageOpen], ['wishes', '想去清单', Heart],
] as const;
type Tab = typeof tabs[number][0];
type Mutation = 'outing_interact' | 'outing_go' | 'outing_wander' | 'outing_home' | 'outing_place_save' | 'outing_place_delete'
  | 'outing_pulse' | 'outing_join' | 'outing_ask_finish' | 'outing_dining_bite'
  | 'outing_place_reset' | 'outing_trip_bind_photo' | 'outing_trip_star' | 'outing_trip_promote_milestone'
  | 'outing_nearby_collect' | 'outing_keepsake_collect' | 'outing_keepsake_set_sticker'
  | 'outing_trip_delete' | 'outing_keepsake_place_room' | 'outing_keepsake_remove_room'
  | 'outing_wish_add' | 'outing_wish_toggle' | 'outing_wish_delete' | 'room_space_update';
type Result = Partial<OutingActionResult & Pick<OutingDiningBiteResult, 'dish' | 'unlockedSecrets'>> & { place?: OutingPlace };
export interface OutingProps {
  ctx: WebUiPanelContext;
  petName: string;
  builtins: DashboardData['builtins'];
  photoLimit: number;
  setPhotoLimit: (limit: number) => void;
  data: OutingOverviewPayload;
  busy: boolean;
  run: (method: Mutation, payload: object | string, notice?: string) => Promise<Result | null>;
  neighborhood?: EmbeddedNeighborhoodContext;
}

export function OutingView({ ctx, dashboard, initialSubTab, initialDate, targetId, petDisplayName, refreshDashboard, navigate }: ModuleRuntimeProps) {
  const [tab, setTab] = useState<Tab>(() => tabs.find(([key]) => key === initialSubTab)?.[0] ?? 'city');
  const [tripDate, setTripDate] = useState(initialDate);
  const [tripId, setTripId] = useState(targetId);

  useEffect(() => {
    const nextTab = tabs.find(([key]) => key === initialSubTab)?.[0];
    if (nextTab) setTab(nextTab);
    setTripDate(initialDate);
    setTripId(targetId);
  }, [initialSubTab, initialDate, targetId]);
  const [data, setData] = useState<OutingOverviewPayload>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState('');
  const [photoLimit, setPhotoLimit] = useState(readPhotoLimit);
  const [editor, setEditor] = useState<{ place?: OutingPlace; wish?: string }>();
  const version = useRef(0);
  const writing = useRef(false);
  const top = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const request = ++version.current;
    try {
      const next = await ctx.invoke<OutingOverviewPayload>('outing_overview');
      if (request === version.current && !ctx.signal.aborted) setData(next);
    } catch (err) {
      if (request === version.current) setError(toErrorMessage(err));
    }
  }, [ctx]);

  useEffect(() => { void load(); }, [load]);

  const interval = tab === 'city' && data?.session ? 8000 : 30000;
  useEffect(() => {
    const sync = () => {
      if (!document.hidden && !writing.current) void load();
    };
    const timer = window.setInterval(sync, interval);
    document.addEventListener('visibilitychange', sync);
    return () => {
      version.current++;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [load, interval]);

  // 真实回话在互动送达后异步写入，短暂补查，收到回复后恢复常规刷新。
  const last = data?.session?.interactions?.at(-1);
  const pendingReply = tab === 'city' && data?.session?.companion && last?.by === 'owner' && last.kind !== 'photo' ? last.id : undefined;
  useEffect(() => {
    if (!pendingReply) return;
    const timers = [4000, 12000].map((delay) => window.setTimeout(() => {
      if (!document.hidden && !writing.current) void load();
    }, delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [pendingReply, load]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function switchTab(next: Tab, target?: string) {
    setTripId(target);
    setTripDate(undefined);
    setError('');
    setNotice('');
    setTab(next);
    top.current?.scrollIntoView({ block: 'nearest' });
  }

  const run: OutingProps['run'] = async (method, payload, success) => {
    if (writing.current) return null;
    writing.current = true;
    version.current++;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const args = Array.isArray(payload) ? payload : [payload];
      const res = await ctx.invoke<Result>(method, args);
      if (res.ok === false) throw new Error(res.message || '记录已变化，请刷新后再试。');
      if (res.session && ['outing_interact', 'outing_keepsake_collect', 'outing_pulse', 'outing_join', 'outing_ask_finish', 'outing_dining_bite'].includes(method)) {
        const session = res.session;
        setData((previous) => previous && { ...previous, session });
        if (method === 'outing_dining_bite') {
          setNotice(res.unlockedSecrets?.length
            ? `🎉 这一口解锁了 ${res.unlockedSecrets.length} 道彩蛋菜，已收进小灶食记。`
            : [res.dish?.bite, '这一口已写进小灶食记。'].filter(Boolean).join(' · '));
          void refreshDashboard();
        } else setNotice(res.message || '互动已记下。');
        return res;
      }
      if (res.trip) {
        switchTab('trips');
        const message = success
          ? res.delivered === false ? '已收好这站手账，伴侣暂未确认收到邀约。' : success
          : (res.leaving ? '已收好这站手账' : '已回家，手账已收好') + (res.trip.fulfilledWishIds.length ? '，心愿也赴约了。' : '。');
        const placement = res.message?.split('\n').find((line) => line.includes('已摆上小房间架子') || line.startsWith('这次没能摆进小房间'));
        setNotice(message + (placement || ''));
      } else if (res.session) {
        if (tab !== 'city' || method !== 'outing_wander') switchTab('city');
        if (res.delivered === false) setNotice('已记下行程，伴侣暂未确认收到通知。');
      } else if (success) setNotice(success);
      if (res.trip || res.session || method.startsWith('outing_keepsake_') || method === 'room_space_update') {
        setViewCache('room_snapshot', null);
        void refreshDashboard();
      } else if (method === 'outing_trip_promote_milestone') void refreshDashboard();
      await load();
      return res;
    } catch (err) {
      setError(toErrorMessage(err));
      await load();
      return null;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };

  const place = data?.places.find((p) => p.id === selected);
  const baseProps = data && {
    ctx, data, busy, run, photoLimit, setPhotoLimit, petName: petDisplayName,
    builtins: dashboard?.builtins,
  };
  const open = (id: string) => {
    setError('');
    setEditor(undefined);
    setSelected(id);
  };
  const close = () => {
    setSelected('');
    setEditor(undefined);
    setError('');
  };
  const neighborhoodEnabled = dashboard?.builtins?.neighborhood === true;

  return <NeighborhoodStreamBridge enabled={neighborhoodEnabled} ctx={ctx} navigate={navigate}>
    {(neighborhood) => {
      const props: OutingProps | undefined = baseProps && { ...baseProps, neighborhood };
      const hasNbOuting = Boolean(neighborhood?.snapshot?.outing?.active || neighborhood?.snapshot?.outing?.pending || neighborhood?.snapshot?.outing?.invites.length);
      return (
        <div className="cw-outing cw-stack">
          <div className="cw-outing-row cw-outing-tabs" ref={top}>
            <div className="cw-subtabs">
              {tabs.map(([key, label, Icon]) => (
                <button key={key} className={`cw-subtab${tab === key ? ' is-active' : ''}`}
                  aria-pressed={tab === key} onClick={() => switchTab(key)}>
                  <Icon size={15} />{label}
                  {key === 'city' && hasNbOuting && <span className="cw-pill tone-ok">多宠</span>}
                </button>
              ))}
            </div>
            <div className="cw-chips">
              <button className="cw-btn is-sm is-ghost" aria-label="刷新漫游" disabled={busy}
                onClick={() => { setError(''); void load(); void neighborhood?.refresh(); }}><RefreshCw size={14} /></button>
              {tab === 'city' && data && (
                <button className="cw-btn is-sm is-primary" onClick={() => { setError(''); setEditor({}); }}>
                  <Plus size={14} />新建地点
                </button>
              )}
            </div>
          </div>
          {error && !editor && !place && <div role="alert" className="cw-banner is-error">{error}</div>}
          {notice && <div role="status" className="cw-banner">{notice}</div>}
          {!data && !error && <div className="cw-empty">正在铺开城中小景…</div>}
          {props && (
            <>
              {tab === 'city' && <City {...props} open={open} />}
              {tab === 'trips' && <Trips key={`${tripDate ?? ''}:${tripId ?? ''}`} {...props} initialDate={tripDate} targetId={tripId} notice={notice} error={error} />}
              {tab === 'keepsakes' && <KeepsakeShelf {...props} openTrip={(id) => switchTab('trips', id)} />}
              {tab === 'wishes' && <Wishes {...props} open={open} create={(wish) => {
                setError('');
                setEditor({ wish });
              }} />}
              {editor ? (
                <PlaceEditor {...props} {...editor} error={error} close={() => { setEditor(undefined); setError(''); }}
                  saved={(saved) => open(saved.id)} />
              ) : place && (
                <PlaceDetail key={place.id} {...props} place={place} error={error} close={close} edit={() => setEditor({ place })} />
              )}
            </>
          )}
        </div>
      );
    }}
  </NeighborhoodStreamBridge>;
}
