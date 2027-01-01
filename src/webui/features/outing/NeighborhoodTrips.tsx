import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Footprints, Heart, Home, Repeat, Sparkles, Star, Trash2, Users } from 'lucide-react';
import type { LocalNeighborhoodTrip, NeighborhoodMethods, NeighborhoodStreamFrame } from '../../../neighborhood/shared-types';
import type { Disposable, WebUiPanelContext } from '../../api/types';
import { toErrorMessage } from '../../api/client';
import {
  ActivityArchive, ActivityCoverThumb, ActivityNoteEditor, ActivityPhotoAlbum, ActivityPhotosManage, collectActivityPhotos,
} from '../neighborhood/ActivityRecord';
import { RebookPlanModal } from '../neighborhood/RebookPlanModal';
import { outingTimeline } from '../neighborhood/outingLabels';
import { useAction } from '../neighborhood/shared';
import { confirmDelete, localMinute, OutingDialog, PagedGrid } from './Shared';

type Patch = NeighborhoodMethods['neighborhood_outing_trip_update'][0];

/** 将多宠同游时间戳格式化为本地 YYYY-MM-DD，用于与单宠手账共用按天/按月折叠。 */
export function nbTripDay(trip: LocalNeighborhoodTrip): string {
  const d = new Date(trip.publicResult.finishedAt || trip.savedAt);
  if (Number.isNaN(d.getTime())) return '1970-01-01';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function nbTripTimeText(trip: LocalNeighborhoodTrip): string {
  const day = nbTripDay(trip);
  const start = localMinute(trip.publicResult.createdAt || trip.publicResult.finishedAt);
  const end = localMinute(trip.publicResult.finishedAt || trip.savedAt);
  return start && end && start !== end ? `${day} · ${start}–${end}` : `${day} · ${end || start}`;
}

export function nbTripPhotoCount(trip: LocalNeighborhoodTrip): number {
  return collectActivityPhotos(trip.photos, trip.localGalleryIds).length;
}

/** 供原版 Trips.tsx 与单开邻里兜底归档共用的多宠同游手账数据 Hook（关闭邻里时严格 0 请求 0 订阅）。 */
export function useNeighborhoodTrips(
  ctx: WebUiPanelContext,
  enabled: boolean,
  initial?: LocalNeighborhoodTrip[],
) {
  const [trips, setTrips] = useState<LocalNeighborhoodTrip[]>(enabled ? (initial ?? []) : []);
  const [loaded, setLoaded] = useState<boolean>(!enabled || Boolean(initial));
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { busy, problem, run } = useAction();
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!enabled) return;
    const id = ++request.current;
    try {
      const rows = await ctx.invoke<LocalNeighborhoodTrip[]>('neighborhood_outing_trips');
      if (request.current === id && !ctx.signal.aborted) {
        setTrips(rows);
        setLoaded(true);
        setError('');
      }
    } catch (err) {
      if (request.current === id) setError(toErrorMessage(err));
    }
  }, [ctx, enabled]);

  useEffect(() => {
    if (!enabled) {
      setTrips([]);
      setLoaded(true);
      setError('');
      return;
    }
    void load();
    let stream: Disposable | undefined;
    let previous: string | undefined;
    try {
      stream = ctx.stream?.({
        message(text) {
          try {
            const frame = JSON.parse(text) as NeighborhoodStreamFrame;
            if (frame.type !== 'neighborhood.snapshot') return;
            const version = frame.snapshot.outing?.tripsVersion;
            if (previous !== version) void load();
            previous = version;
          } catch {
            // 跳过其他面板的推送。
          }
        },
      });
    } catch {
      // 不支持推送时仍可手动刷新。
    }
    return () => { request.current++; stream?.dispose(); };
  }, [ctx, enabled, load]);

  const save = useCallback(async (patch: Patch) => {
    let saved = false;
    await run(async () => {
      try {
        const next = await ctx.invoke<LocalNeighborhoodTrip>('neighborhood_outing_trip_update', [patch]);
        setTrips(rows => rows.map(row => row.activityId === patch.activityId ? next : row).filter((row, i) => i < 120 || row.starred));
        saved = true;
        setNotice('已保存到本机。');
      } catch (err) {
        if (patch.myNote !== undefined) await load();
        throw err;
      }
    });
    return saved;
  }, [ctx, load, run]);

  const promoteMilestone = useCallback(async (activityId: string) => {
    await run(async () => {
      const res = await ctx.invoke<{ milestoneId: string }>('neighborhood_outing_promote_milestone', [{ activityId }]);
      setTrips(rows => rows.map(row => (row.activityId === activityId ? { ...row, milestoneId: res.milestoneId } : row)));
      setNotice('已把这次共同漫游收入日历纪念墙。');
    });
  }, [ctx, run]);

  const placeKeepsake = useCallback(async (activityId: string, keepsakeIdx: number, name: string) => {
    await run(async () => {
      await ctx.invoke('outing_keepsake_place_room', [{ keepsakeId: `nb-trip-${activityId}-${keepsakeIdx}` }]);
      setNotice(`已把共同拾物「${name}」摆进小房间，点击摆件即可回看这篇手账。`);
    });
  }, [ctx, run]);

  const remove = useCallback(async (trip: LocalNeighborhoodTrip) => {
    let removed = false;
    await run(async () => {
      if (!await confirmDelete(ctx, `删除「${trip.publicResult.title}」的本机副本？`, '只删除本机手账，其他伙伴的副本会保留。')) return;
      await ctx.invoke('neighborhood_outing_trip_delete', [{ activityId: trip.activityId }]);
      setTrips(rows => rows.filter(row => row.activityId !== trip.activityId));
      setNotice('已删除本机副本。');
      removed = true;
    });
    return removed;
  }, [ctx, run]);

  return { trips, loaded, busy, problem, error, notice, setNotice, load, save, promoteMilestone, placeKeepsake, remove };
}

/** 与单宠 TripCard 1:1 视觉统一的多宠手账卡片：清爽精炼，点击标题/封面/翻看手账弹出完整详情阅读器。 */
export function NeighborhoodTripCard({
  ctx, trip, busy, open, onStar, onPromote, onRemove, onRebook, highlighted = false,
}: {
  ctx: WebUiPanelContext;
  trip: LocalNeighborhoodTrip;
  busy: boolean;
  open: () => void;
  onStar: () => void;
  onPromote: () => void;
  onRemove: () => void;
  onRebook: () => void;
  highlighted?: boolean;
}) {
  const { activityId, publicResult: result, starred } = trip;
  const photos = collectActivityPhotos(trip.photos, trip.localGalleryIds);
  const people = [
    ...result.participants.map(p => p.displayName),
    ...(result.ownerJoined === true ? ['你'] : []),
  ];
  const route = result.visited.map(s => s.spotName).join(' → ');
  const firstMoment = result.visited[0]?.moment;
  const excerpt = trip.myNote.trim() || firstMoment || '';
  const heading = result.place.name;
  const showSubTitle = result.title.trim() && result.title.trim() !== heading && !result.title.includes(heading);

  return (
    <article
      id={`nb-trip-card-${activityId}`}
      className="cw-card cw-outing-trip cw-outing-paper"
      style={highlighted ? { outline: '2px solid var(--cw-accent)', outlineOffset: 2 } : undefined}
    >
      <ActivityCoverThumb ctx={ctx} photos={photos} title={heading} onOpen={open} />
      <div className="cw-outing-page cw-stack-sm">
        <div className="cw-outing-row">
          <div>
            <small>{nbTripTimeText(trip)}</small>
            <button type="button" className="cw-outing-title cw-outing-link" onClick={open}>
              {heading}{showSubTitle ? ` · ${result.title}` : ''}
            </button>
          </div>
          <button type="button" className="cw-btn is-sm is-ghost" aria-pressed={starred} disabled={busy} onClick={onStar}>
            <Star size={15} fill={starred ? 'var(--cw-amber)' : 'none'} />{starred ? '取消珍藏' : '珍藏'}
          </button>
        </div>

        <span className="cw-chips">
          <span className="cw-pill tone-info">🏠 邻里同游</span>
          <span className="cw-pill tone-ok"><Users size={13} />{people.join('、')}</span>
          {result.visited.length > 0 && <small>{result.visited.length} 站</small>}
        </span>

        {route && <div className="cw-outing-route"><Footprints size={15} />{route}</div>}

        {excerpt && (
          <div className={trip.myNote.trim() ? 'cw-outing-note cw-outing-cut' : 'cw-outing-quote cw-outing-cut'}>
            {excerpt}
          </div>
        )}

        {!!result.keepsakes.length && (
          <div className="cw-chips">
            {result.keepsakes.slice(0, 4).map((k, idx) => (
              <span key={k.spotName + idx} className="cw-pill tone-accent" title={k.story || ''}>
                {k.emoji || '🎁'} {k.name}
              </span>
            ))}
            {result.keepsakes.length > 4 && <small>+{result.keepsakes.length - 4}</small>}
          </div>
        )}

        <div className="cw-outing-row cw-outing-rule">
          <button type="button" className="cw-btn is-primary is-sm" onClick={open}>
            <BookOpen size={14} />翻看手账{photos.length > 0 ? `（含 ${photos.length} 张留影）` : ''}
          </button>
          <div className="cw-chips">
            <button type="button" className="cw-btn is-sm is-ghost" disabled={busy} onClick={onRebook}>
              <Repeat size={13} />再约一次
            </button>
            {trip.milestoneId ? (
              <span className="cw-pill tone-ok">✓ 已入纪念墙</span>
            ) : (
              <button type="button" className="cw-btn is-sm is-ghost" disabled={busy} onClick={onPromote}>
                <Heart size={14} />收入纪念墙
              </button>
            )}
            <button type="button" className="cw-btn is-sm is-ghost" title="删除本机副本" aria-label="删除本机副本"
              disabled={busy} onClick={onRemove}>
              <Trash2 size={14} />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

/** 与单宠 TripReaderDialog 同款的精装多宠手账阅读弹窗（复用 OutingDialog 左画册右书信排版）。 */
export function NeighborhoodTripReaderDialog({
  ctx, petName, trip, busy, notice, error, canPlaceRoom = true, close, save, promoteMilestone, placeKeepsake, remove, onRebook, onOpenOuting,
}: {
  ctx: WebUiPanelContext;
  petName?: string;
  trip: LocalNeighborhoodTrip;
  busy: boolean;
  notice?: string;
  error?: string;
  canPlaceRoom?: boolean;
  close: () => void;
  save(patch: Patch): Promise<boolean>;
  promoteMilestone(): Promise<void>;
  placeKeepsake(keepsakeIdx: number, name: string): Promise<void>;
  remove(): Promise<boolean>;
  onRebook(): void;
  onOpenOuting?: () => void;
}) {
  const { activityId, publicResult: result, starred } = trip;
  const photos = collectActivityPhotos(trip.photos, trip.localGalleryIds);
  const people = [
    ...result.participants.map(p => p.displayName + (p.peerId === result.leaderId ? '（队长）' : '')),
    ...(result.ownerJoined === true ? ['你'] : []),
  ];
  const timeline = outingTimeline(result);
  const ownedSpotSet = trip.settledSpots ? new Set(trip.settledSpots) : null;

  // 纯真实记录驱动的同行贡献速览（按稳定 peerId 去重，避免同名伙伴合并）。
  const noteAuthorMap = new Map<string, string>();
  for (const v of result.visited) {
    for (const n of v.notes ?? []) {
      const label = result.participants.find(p => p.peerId === n.peerId)?.displayName || n.displayName;
      if (!noteAuthorMap.has(n.peerId)) noteAuthorMap.set(n.peerId, label);
    }
  }
  const noteAuthors = [...noteAuthorMap.values()];
  const winningVotes = result.actions.filter(a => a.action === 'vote_spot' && a.targetSpot
    && result.visited.some(v => v.spotName === a.targetSpot));
  const voteWinner = winningVotes.length
    ? `${winningVotes[0].actorName || result.participants.find(p => p.peerId === winningVotes[0].peerId)?.displayName || '伙伴'}提议去了「${winningVotes[0].targetSpot}」`
    : '';
  const contributions = [
    voteWinner ? `路线点子：${voteWinner}` : '',
    noteAuthors.length ? `瞬间共创：${noteAuthors.join('、')} 留下了站点笔记` : '',
    result.keepsakes.length ? `一起拾得 ${result.keepsakes.length} 件小物` : '',
  ].filter(Boolean);

  return (
    <OutingDialog
      title={`${result.place.name}${result.title && result.title !== result.place.name ? ` · ${result.title}` : ''}`}
      variant={photos.length ? 'is-album' : 'is-letter'}
      close={close}
    >
      {photos.length > 0 && <ActivityPhotoAlbum ctx={ctx} photos={photos} title={result.place.name} />}
      <div className="cw-outing-letter cw-stack">
        <div className="cw-chips">
          <span className="cw-pill tone-info">🏠 邻里同游</span>
          <small>{nbTripTimeText(trip)}</small>
        </div>
        <div className="cw-chips">
          <span className="cw-pill tone-ok"><Users size={13} />{people.join('、')}</span>
        </div>

        <div className="cw-chips">
          <button type="button" className="cw-btn is-sm is-ghost" aria-pressed={starred} disabled={busy}
            onClick={() => void save({ activityId, starred: !starred })}>
            <Star size={14} fill={starred ? 'var(--cw-amber)' : 'none'} />{starred ? '取消珍藏' : '珍藏'}
          </button>
          <button type="button" className="cw-btn is-sm" disabled={busy} onClick={onRebook}>
            <Repeat size={13} />再约一次
          </button>
          {trip.milestoneId ? (
            <span className="cw-pill tone-ok">✓ 已收入纪念墙</span>
          ) : (
            <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => void promoteMilestone()}>
              <Sparkles size={13} />收入纪念墙
            </button>
          )}
          <button type="button" className="cw-btn is-sm is-ghost" disabled={busy} onClick={async () => {
            if (await remove()) close();
          }}>
            <Trash2 size={13} />删除本机副本
          </button>
        </div>

        {notice && <div role="status" className="cw-banner">{notice}</div>}
        {error && <div role="alert" className="cw-banner is-error">{error}</div>}

        {/* 1. 手账感想置顶（对齐单宠 Letter 首屏阅读位） */}
        <div className="cw-stack-sm cw-outing-rule">
          <ActivityNoteEditor ctx={ctx} petName={petName} kind="outing" activityId={activityId} entry={trip} busy={busy} save={save} />
        </div>

        {/* 2. 沿途现场对话发言紧随其后且默认自动展开，翻开手账第一眼即见 */}
        <div className="cw-stack-sm cw-outing-rule">
          <ActivityArchive ctx={ctx} kind="outing" activityId={activityId} members={result.participants} defaultOpen />
        </div>

        {(!!trip.settledSpots?.length || !!trip.settledWishes?.length || !!contributions.length) && (
          <div className="cw-chips">
            {!!trip.settledSpots?.length && (
              <span className="cw-pill tone-ok">✓ 已点亮足迹：{trip.settledSpots.join('、')}</span>
            )}
            {!!trip.settledWishes?.length && (
              <span className="cw-pill tone-ok">✓ 已圆想去清单：{trip.settledWishes.join('、')}</span>
            )}
            {contributions.map((text, idx) => <span key={idx} className="cw-pill tone-info">{text}</span>)}
          </div>
        )}

        {result.visited.length > 0 && (
          <div className="cw-stack-sm cw-outing-rule">
            <strong>沿途站点与高光瞬间</strong>
            <ol className="cw-outing-timeline">
              {result.visited.map((v, idx) => (
                <li key={v.spotName + idx} className="cw-stack-sm">
                  <strong>{localMinute(v.at)} · {v.spotName}</strong>
                  {v.moment && <span>{v.moment}</span>}
                  {v.notes?.map((n, i) => (
                    <span key={n.peerId + '-' + i} className="cw-outing-note">
                      {n.displayName}：{n.text}
                    </span>
                  ))}
                </li>
              ))}
            </ol>
          </div>
        )}

        {!!result.keepsakes.length && (
          <div className="cw-stack-sm cw-outing-rule">
            <strong>沿途共同拾物</strong>
            <div className="cw-chips">
              {result.keepsakes.map((k, idx) => {
                const ownedLocally = !ownedSpotSet || ownedSpotSet.has(k.spotName);
                return (
                  <span key={k.spotName + idx} className="cw-pill tone-accent" title={k.story || ''}>
                    {k.emoji ? `${k.emoji} ` : '🎁 '}{k.name} · {k.spotName}
                    {canPlaceRoom && ownedLocally && (
                      <button
                        type="button"
                        className="cw-btn is-sm is-ghost"
                        style={{ marginLeft: 4, padding: '1px 5px' }}
                        disabled={busy}
                        title={`把「${k.name}」摆进小房间`}
                        onClick={() => void placeKeepsake(idx, k.name)}
                      >
                        <Home size={11} />摆房间
                      </button>
                    )}
                    {!ownedLocally && <small style={{ marginLeft: 4, opacity: 0.75 }}>（离队期间拾得）</small>}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {!!timeline.length && (
          <details className="cw-outing-rule">
            <summary>同行实况 · {timeline.length} 条</summary>
            <div className="cw-stack-sm" style={{ marginTop: 6 }}>
              {timeline.map((row, idx) => <div key={`${row.revision ?? 'r'}-${idx}`}>{row.text}</div>)}
            </div>
          </details>
        )}

        {/* 4. 留影墙管理与本机补贴相册照片（左侧画册已展示大图，管理放底部收尾） */}
        <div className="cw-stack-sm cw-outing-rule">
          <ActivityPhotosManage ctx={ctx} activityId={activityId} entry={trip} busy={busy} save={save} />
        </div>

        {onOpenOuting && (
          <div className="cw-outing-row cw-outing-rule">
            <span />
            <button type="button" className="cw-btn is-sm is-ghost" onClick={onOpenOuting}>
              去漫游手账页查看 →
            </button>
          </div>
        )}
      </div>
    </OutingDialog>
  );
}

/** 仅供单开朝暮邻里（未开启单宠漫游模块）时在 LivingView 兜底展示多宠手账归档。 */
export function NeighborhoodTrips({ ctx, petName, initial, canPlaceRoom = true, focusActivityId }: {
  ctx: WebUiPanelContext; petName?: string; initial?: LocalNeighborhoodTrip[]; canPlaceRoom?: boolean; focusActivityId?: string;
}) {
  const nb = useNeighborhoodTrips(ctx, true, initial);
  const [readingId, setReadingId] = useState(focusActivityId ?? '');
  const [rebookId, setRebookId] = useState('');
  useEffect(() => {
    if (focusActivityId) setReadingId(focusActivityId);
  }, [focusActivityId]);
  const reading = nb.trips.find(t => t.activityId === readingId || t.publicResult.activityId === readingId);

  return (
    <section className="cw-stack-sm" aria-label="邻里同游手账">
      <div className="cw-outing-row">
        <small role="status">{nb.notice || '点开任意卡片可翻看完整手账、留影与感想。'}</small>
        <button type="button" className="cw-btn is-sm" disabled={nb.busy} onClick={() => void nb.load()}>刷新同游手账</button>
      </div>
      {nb.error && <small role="alert">{nb.error}</small>}
      {nb.problem}
      {nb.trips.length ? (
        <PagedGrid
          wide
          items={nb.trips}
          unit="篇"
          pageSize={6}
          modes={{}}
          filters=""
          render={trip => (
            <NeighborhoodTripCard
              key={trip.id}
              ctx={ctx}
              trip={trip}
              busy={nb.busy}
              open={() => setReadingId(trip.activityId)}
              onStar={() => void nb.save({ activityId: trip.activityId, starred: !trip.starred })}
              onPromote={() => void nb.promoteMilestone(trip.activityId)}
              onRemove={() => void nb.remove(trip)}
              onRebook={() => setRebookId(trip.activityId)}
            />
          )}
        />
      ) : (
        <div className="cw-empty">还没有邻里同游手账。</div>
      )}
      {reading && (
        <NeighborhoodTripReaderDialog
          key={reading.activityId}
          ctx={ctx}
          petName={petName}
          trip={reading}
          busy={nb.busy}
          notice={nb.notice}
          error={nb.error}
          canPlaceRoom={canPlaceRoom}
          close={() => setReadingId('')}
          save={nb.save}
          promoteMilestone={() => nb.promoteMilestone(reading.activityId)}
          placeKeepsake={(idx, name) => nb.placeKeepsake(reading.activityId, idx, name)}
          remove={() => nb.remove(reading)}
          onRebook={() => setRebookId(reading.activityId)}
        />
      )}
      {rebookId && (
        <RebookPlanModal
          key={`outing:${rebookId}`}
          ctx={ctx}
          kind="outing"
          activityId={rebookId}
          onClose={() => setRebookId('')}
          onProposed={plan => nb.setNotice(`已发出共同约定「${plan.title}」，等待伙伴答复。`)}
        />
      )}
    </section>
  );
}
