import { useEffect, useState } from 'react';
import { BookOpen, Camera, ChevronDown, Footprints, Frame, Heart, ImagePlus, Star, Trash2 } from 'lucide-react';
import type { OutingPhotoRecord, OutingTrip } from '../../api/types.ts';
import { GalleryPickerModal } from '../../components/GalleryPickerModal.tsx';
import { postcardSummary, routeText, tripDay } from './presentation.ts';
import type { OutingProps } from './OutingView.tsx';
import type { LocalNeighborhoodTrip, NeighborhoodSnapshot } from '../../../neighborhood/shared-types';
import {
  nbTripDay, nbTripPhotoCount, NeighborhoodTripCard, NeighborhoodTripReaderDialog, useNeighborhoodTrips,
} from './NeighborhoodTrips';
import { RebookPlanModal } from '../neighborhood/RebookPlanModal';
import {
  confirmDelete, CoverButton, FilterSelect, GiftTags, InteractionBubble, OutingDialog,
  localMinute, PagedGrid, TripMeta, TripPhoto, tripTime,
} from './Shared.tsx';

type BoundPhoto = OutingPhotoRecord & { galleryId: string };

function boundPhotos(trip: OutingTrip) {
  return trip.photos.filter((photo): photo is BoundPhoto => !!photo.galleryId);
}

function PhotoControls({ trip, current, run, busy, card }: Pick<OutingProps, 'run' | 'busy'> & {
  trip: OutingTrip; current: BoundPhoto; card?: boolean;
}) {
  const hidden = card && trip.coverHidden;
  return <>
    <CoverButton record={trip} galleryId={current.galleryId} run={run} busy={busy} restore={hidden} />
    <button type="button" className="cw-btn is-sm is-ghost" disabled={busy}
      title={'移出「' + (current.angle || current.spot) + '」，保留相册原图'}
      onClick={() => run('outing_trip_bind_photo', { tripId: trip.id, photoId: current.id, unbind: true }, '已从手账移出，相册原图保留。')}>
      移出手账{hidden && '（第 1 张）'}
    </button>
  </>;
}

function TravelPhotos({ ctx, photos, current, choose, read }: Pick<OutingProps, 'ctx'> & {
  photos: BoundPhoto[]; current: BoundPhoto; choose: (id: string) => void; read?: () => void;
}) {
  return (
    <div className="cw-outing-photos">
      <div className="cw-outing-cover">
        <TripPhoto key={current.galleryId} ctx={ctx} galleryId={current.galleryId} angle={current.angle || current.spot}
          select={read} hd={!read} album={photos} index={photos.indexOf(current)} />
        <span className="cw-outing-caption">{current.angle || current.spot}</span>
        <span className="cw-outing-counter">{photos.indexOf(current) + 1}/{photos.length}</span>
      </div>
      {photos.length > 1 && (
        <div className="cw-outing-film">
          {photos.map((photo, i) => (
            <TripPhoto key={photo.id + photo.galleryId} ctx={ctx} galleryId={photo.galleryId}
              angle={`${i + 1} · ${photo.angle}`} active={photo === current} select={() => choose(photo.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

function timelineEntries(trip: OutingTrip) {
  const bound = new Set(trip.photos.map((photo) => photo.galleryId));
  return (trip.interactions ?? []).filter((entry) => entry.kind !== 'photo' || !entry.galleryId || bound.has(entry.galleryId));
}

function Timeline({ ctx, trip, petName }: Pick<OutingProps, 'ctx' | 'petName'> & { trip: OutingTrip }) {
  const entries = timelineEntries(trip);
  const stations = new Map<string, typeof entries>();
  for (const entry of entries) {
    const spot = entry.spot || '';
    if (!stations.has(spot)) stations.set(spot, []);
    stations.get(spot)!.push(entry);
  }
  const steps = trip.visited.map((step) => {
    const messages = stations.get(step.spot);
    stations.delete(step.spot);
    return (
      <li key={step.spot} className="cw-stack-sm">
        <strong>{localMinute(step.at)} · {step.spot}</strong>
        {step.moment && step.moment !== step.note && <span>{step.moment}</span>}
        {step.note && <span className="cw-outing-note">{step.note}</span>}
        {messages?.map((entry) => <InteractionBubble ctx={ctx} key={entry.id} entry={entry} owner={trip.companion} petName={petName} />)}
      </li>
    );
  });
  if (!steps.length && !entries.length) return null;
  return (
    <ol className="cw-outing-timeline">
      {[...stations].map(([spot, messages]) => (
        <li className="cw-stack-sm" key={spot}>
          <strong>{spot || '刚抵达 · 门口'}</strong>
          {messages.map((entry) => <InteractionBubble ctx={ctx} key={entry.id} entry={entry} owner={trip.companion} petName={petName} />)}
        </li>
      ))}
      {steps}
    </ol>
  );
}

function Letter({ trip, complete }: { trip: OutingTrip; complete?: boolean }) {
  const note = trip.note.trim();
  const card = complete ? trip.postcard.trim() : postcardSummary(trip.postcard, note);
  return (
    <>
      {note && <div className="cw-outing-note">{note}</div>}
      {card && card !== note && <div className={`cw-outing-quote${note ? ' is-signature' : ''}`}>{card}</div>}
    </>
  );
}

function TripCard({ ctx, data, busy, run, trip, petName, open }: OutingProps & {
  trip: OutingTrip; open: (photoId?: string) => void;
}) {
  const [picking, setPicking] = useState<string>();
  const [selectedId, setSelectedId] = useState('');
  const [details, setDetails] = useState(false);
  const [roomsOpen, setRoomsOpen] = useState(false);
  const rooms = data.roomsSummary;
  const photos = boundPhotos(trip);
  const unbound = trip.photos.filter((photo) => !photo.galleryId);
  useEffect(() => {
    setSelectedId('');
    setRoomsOpen(false);
  }, [trip.coverHidden, photos[0]?.id]);
  const current = trip.coverHidden ? photos[0] : photos.find((photo) => photo.id === selectedId)
    ?? photos.find((photo) => photo.galleryId === selectedId) ?? photos[0];
  const target = trip.photos.find((photo) => photo.id === picking);
  const interactions = timelineEntries(trip).length;
  const route = routeText(trip.visited);
  const read = () => open(current?.id);
  function choose(id: string) {
    setSelectedId(id);
    setRoomsOpen(false);
  }
  async function hang(room: typeof rooms[number]) {
    setRoomsOpen(false);
    await run('room_space_update', [room.id, { frameGalleryId: current.galleryId, frameMode: 'pinned' }], '已挂上「' + room.name + '」的相框。');
  }

  return (
    <article className="cw-card cw-outing-trip cw-outing-paper">
      {!trip.coverHidden && current && <TravelPhotos ctx={ctx} photos={photos} current={current} choose={choose} read={read} />}
      <div className="cw-outing-page cw-stack-sm">
        <div className="cw-outing-row">
          <div>
            <small>{tripTime(trip)}</small>
            <button className="cw-outing-title cw-outing-link" onClick={read}>{trip.placeName}</button>
          </div>
          <button className="cw-btn is-sm is-ghost" aria-pressed={trip.starred} disabled={busy}
            onClick={() => run('outing_trip_star', { tripId: trip.id, starred: !trip.starred })}>
            <Star size={15} fill={trip.starred ? 'var(--cw-amber)' : 'none'} />{trip.starred ? '取消珍藏' : '珍藏'}
          </button>
        </div>
        <TripMeta trip={trip} />
        {route && <div className="cw-outing-route"><Footprints size={15} />{route}</div>}
        <Letter trip={trip} />
        <GiftTags trip={trip} shelf={data.keepsakes} />
        {(interactions > 0 || trip.visited.length > 0) && (
          <>
            <button className="cw-outing-fold" aria-expanded={details} onClick={() => setDetails(!details)}>
              {details ? '收起' : '展开'}沿途细记（{trip.visited.length} 站 · {interactions} 条互动）<ChevronDown size={15} />
            </button>
            {details && <Timeline ctx={ctx} trip={trip} petName={petName} />}
          </>
        )}
        <div className="cw-chips cw-outing-rule">
          <button className="cw-btn is-sm" disabled={busy} onClick={() => setPicking('')}>
            <ImagePlus size={14} />加图
          </button>
          {current && <PhotoControls trip={trip} current={current} run={run} busy={busy} card />}
          {!trip.coverHidden && current && <button className="cw-btn is-sm" disabled={busy} onClick={() => setPicking(current.id)}>
            <Camera size={14} />换图
          </button>}
          {!trip.coverHidden && current && !!rooms.length && (
            <button className="cw-btn is-sm" disabled={busy} aria-expanded={rooms.length > 1 ? roomsOpen : undefined}
              onClick={() => rooms.length > 1 ? setRoomsOpen(!roomsOpen) : hang(rooms[0])}>
              <Frame size={14} />挂上小房间相框
            </button>
          )}
        </div>
        {roomsOpen && current && rooms.length > 1 && (
          <div className="cw-chips cw-outing-menu" role="group" aria-label="选择相框所在房间">
            <span>挂到</span>
            {rooms.map((room) => <button key={room.id} className="cw-chip" disabled={busy} onClick={() => hang(room)}>{room.name}</button>)}
            <button className="cw-btn is-sm is-ghost" onClick={() => setRoomsOpen(false)}>取消</button>
          </div>
        )}
        {unbound.length > 0 && <details>
          <summary>待配图的取景点 · {unbound.length}</summary>
          <div className="cw-chips">{unbound.map((p) => <button key={p.id} className="cw-chip" disabled={busy}
            onClick={() => setPicking(p.id)}>{p.angle}</button>)}</div>
        </details>}
        <div className="cw-outing-row">
          <button className="cw-btn is-primary is-sm" onClick={read}>
            <BookOpen size={14} />翻看手账{trip.coverHidden && current && `（含 ${photos.length} 张旅拍）`}
          </button>
          <div className="cw-chips">
            <button className="cw-btn is-sm is-ghost" disabled={busy} onClick={() =>
              run('outing_trip_promote_milestone', trip.id, '已收入日历的纪念墙。')}>
              <Heart size={14} />收入纪念墙
            </button>
            <button className="cw-btn is-sm is-ghost" title="删除手账" aria-label="删除手账" disabled={busy} onClick={async () => {
              if (await confirmDelete(ctx, '删除这趟手账？', trip.date + ' · ' + trip.placeName + '。拾物会保留，手账内容无法恢复。')) {
                await run('outing_trip_delete', trip.id);
              }
            }}><Trash2 size={14} /></button>
          </div>
        </div>
      </div>
      {picking !== undefined && (
        <GalleryPickerModal ctx={ctx} title={'绑定相册照片 · ' + (target?.angle || trip.placeName)}
          mode={picking ? 'single' : 'multi'} quickPick={!picking} maxSelect={Infinity}
          selectedIds={target?.galleryId ? [target.galleryId] : []} onCancel={() => setPicking(undefined)}
          onConfirm={async (galleryIds) => {
            setPicking(undefined);
            const [galleryId] = galleryIds;
            const photoId = picking || (galleryIds.length === 1 ? unbound[0]?.id : undefined);
            const selection = photoId ? { galleryId, photoId } : { galleryIds };
            if (galleryId && await run('outing_trip_bind_photo', { tripId: trip.id, ...selection }, '旅拍已收入手账。')) {
              choose(photoId || galleryId);
            }
          }} />
      )}
    </article>
  );
}

export function TripReaderDialog({
  ctx, trip, petName, close, initialPhotoId, keepsakes, run, busy, notice, error, onOpenOuting,
}: {
  ctx: OutingProps['ctx'];
  trip: OutingTrip;
  petName: string;
  close: () => void;
  initialPhotoId?: string;
  keepsakes?: OutingProps['data']['keepsakes'];
  run?: OutingProps['run'];
  busy?: boolean;
  notice?: string;
  error?: string;
  onOpenOuting?: () => void;
}) {
  const [photoId, setPhotoId] = useState<string | undefined>(initialPhotoId);
  const photos = boundPhotos(trip);
  const current = photos.find((photo) => photo.id === photoId) ?? photos[0];
  return (
    <OutingDialog title={trip.placeName} variant={current ? 'is-album' : 'is-letter'} close={close}>
      {current && <TravelPhotos ctx={ctx} photos={photos} current={current} choose={setPhotoId} />}
      <div className="cw-outing-letter cw-stack">
        <div>{tripTime(trip)}{trip.mood && ' · ' + trip.mood}</div>
        <TripMeta trip={trip} />
        {current && run && <div className="cw-chips">
          <PhotoControls trip={trip} current={current} run={run} busy={!!busy} />
        </div>}
        {notice && <div role="status" className="cw-banner">{notice}</div>}
        {error && <div role="alert" className="cw-banner is-error">{error}</div>}
        <Letter trip={trip} complete />
        <GiftTags trip={trip} shelf={keepsakes} />
        <Timeline ctx={ctx} trip={trip} petName={petName} />
        {onOpenOuting && (
          <div className="cw-outing-rule">
            <button type="button" className="cw-btn is-sm" onClick={onOpenOuting}>
              <BookOpen size={14} />去漫游手账页管理 →
            </button>
          </div>
        )}
      </div>
    </OutingDialog>
  );
}

type UnifiedTripItem =
  | { kind: 'solo'; id: string; sortAt: number; day: string; placeName: string; trip: OutingTrip }
  | { kind: 'nb'; id: string; sortAt: number; day: string; placeName: string; trip: LocalNeighborhoodTrip };

export function Trips(props: OutingProps & {
  initialDate?: string; targetId?: string; notice?: string; error?: string; initialSnapshot?: NeighborhoodSnapshot;
}) {
  const nbEnabled = props.builtins?.neighborhood === true;
  const nb = useNeighborhoodTrips(
    props.ctx,
    nbEnabled,
    props.initialSnapshot?.outing?.recentTrips ?? props.neighborhood?.snapshot?.outing?.recentTrips,
  );
  const isNbTarget = typeof props.targetId === 'string' && props.targetId.startsWith('nb-trip-');
  const nbTargetId = isNbTarget ? props.targetId!.slice('nb-trip-'.length) : undefined;
  const [readingSoloId, setReadingSoloId] = useState(isNbTarget ? undefined : props.targetId);
  const [readingNbId, setReadingNbId] = useState(nbTargetId);
  const [rebookId, setRebookId] = useState('');
  useEffect(() => {
    setReadingSoloId(isNbTarget ? undefined : props.targetId);
    setReadingNbId(nbTargetId);
  }, [isNbTarget, nbTargetId, props.targetId]);
  const [photoId, setPhotoId] = useState<string>();
  const soloTrip = props.data.trips.find((t) => t.id === readingSoloId);
  const nbTrip = nbEnabled
    ? nb.trips.find((t) => t.activityId === readingNbId || t.publicResult.activityId === readingNbId)
    : undefined;
  const [query, setQuery] = useState(props.initialDate ?? '');
  const [filter, setFilter] = useState('全部');
  const [place, setPlace] = useState('');

  const allItems: UnifiedTripItem[] = [
    ...props.data.trips.map((t): UnifiedTripItem => ({
      kind: 'solo',
      id: t.id,
      sortAt: t.endedAt || t.startedAt || 0,
      day: tripDay(t),
      placeName: t.placeName,
      trip: t,
    })),
    ...(nbEnabled ? nb.trips.map((t): UnifiedTripItem => ({
      kind: 'nb',
      id: 'nb-trip-' + t.activityId,
      sortAt: t.publicResult.finishedAt || t.savedAt || 0,
      day: nbTripDay(t),
      placeName: t.publicResult.place.name,
      trip: t,
    })) : []),
  ].sort((a, b) => b.sortAt - a.sortAt);

  const search = query.trim().toLowerCase();
  const filtered = allItems.filter((item) => {
    if (place && item.placeName !== place) return false;
    if (item.kind === 'solo') {
      const t = item.trip;
      if (filter === '邻里同游') return false;
      if (filter === '仅看珍藏' && !t.starred) return false;
      if (filter === '同游记录' && !t.companion) return false;
      if (filter === '含旅拍' && !t.photos.some((p) => p.galleryId)) return false;
      if (!search) return true;
      return [t.date, item.day, t.placeName, t.weatherText, t.companion, t.outfit, t.mood, t.postcard, t.note,
        ...t.visited.flatMap((v) => [v.spot, v.note, v.moment]), ...t.keepsakes.flatMap((k) => [k.name, k.category]),
        ...t.photos.map((p) => p.angle), ...(t.interactions ?? []).flatMap((entry) => [entry.action, entry.text])]
        .join(' ').toLowerCase().includes(search);
    }
    const t = item.trip;
    const r = t.publicResult;
    if (filter === '仅看珍藏' && !t.starred) return false;
    if (filter === '含旅拍' && nbTripPhotoCount(t) === 0) return false;
    // 「同游记录」与「邻里同游」均自然包含多宠同游手账。
    if (!search) return true;
    return [
      item.day, r.title, r.place.name, t.myNote,
      ...r.participants.map(p => p.displayName),
      ...(r.ownerJoined === true ? ['你', '主人'] : []),
      ...r.visited.flatMap(v => [v.spotName, v.moment, ...(v.notes ?? []).map(n => n.text)]),
      ...r.keepsakes.flatMap(k => [k.name, k.spotName, k.story]),
    ].join(' ').toLowerCase().includes(search);
  });

  const filterChips = nbEnabled
    ? ['全部', '仅看珍藏', '同游记录', '邻里同游', '含旅拍']
    : ['全部', '仅看珍藏', '同游记录', '含旅拍'];
  const allPlaces = allItems.map(item => item.placeName);
  const nbFocusIndex = readingNbId
    ? filtered.findIndex(item => item.kind === 'nb' && (item.trip.activityId === readingNbId || item.trip.publicResult.activityId === readingNbId))
    : -1;
  const focusPage = nbFocusIndex >= 0 ? Math.floor(nbFocusIndex / 8) + 1 : undefined;

  return (
    <>
      <div className="cw-outing-row cw-outing-filters">
        <div className="cw-chips">
          {filterChips.map((label) => (
            <button key={label} className={`cw-chip${filter === label ? ' is-active' : ''}`} aria-pressed={filter === label}
              onClick={() => setFilter(label)}>{label}</button>
          ))}
        </div>
        <FilterSelect label="全部地点" options={allPlaces} value={place} change={setPlace} />
        <input className="cw-input cw-outing-search" type="search" placeholder="搜日期、地点、同行人或笔记…" aria-label="搜索手账"
          value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {nbEnabled && nb.notice && <div role="status" className="cw-banner">{nb.notice}</div>}
      {nbEnabled && nb.error && <div role="alert" className="cw-banner is-error">{nb.error}</div>}
      {nbEnabled && nb.problem}
      <PagedGrid
        items={filtered}
        unit="趟"
        pageSize={8}
        focusPage={focusPage}
        wide
        initialMode="按月折叠"
        filters={JSON.stringify([query, filter, place])}
        modes={{
          按天折叠: (item) => item.day,
          按月折叠: (item) => item.day.slice(0, 7).replace('-', ' 年 ') + ' 月',
        }}
        render={(item) => item.kind === 'solo' ? (
          <TripCard
            {...props}
            trip={item.trip}
            key={item.id}
            open={(id) => {
              setPhotoId(id);
              setReadingSoloId(item.trip.id);
            }}
          />
        ) : (
          <NeighborhoodTripCard
            key={item.id}
            ctx={props.ctx}
            trip={item.trip}
            busy={nb.busy}
            highlighted={Boolean(readingNbId && (item.trip.activityId === readingNbId || item.trip.publicResult.activityId === readingNbId))}
            open={() => setReadingNbId(item.trip.activityId)}
            onStar={() => void nb.save({ activityId: item.trip.activityId, starred: !item.trip.starred })}
            onPromote={() => void nb.promoteMilestone(item.trip.activityId)}
            onRemove={() => void nb.remove(item.trip)}
            onRebook={() => setRebookId(item.trip.activityId)}
          />
        )}
      />
      {readingSoloId && !soloTrip && <div role="status">这趟手账已不在册。</div>}
      {nbEnabled && readingNbId && nb.loaded && !nbTrip && (
        <div role="status" className="cw-banner">这篇多宠同游手账已不在本机记录中（可能已被删除或超过本机留存上限）。</div>
      )}
      {soloTrip && (
        <TripReaderDialog
          key={soloTrip.id + ':' + (photoId ?? '')}
          ctx={props.ctx}
          trip={soloTrip}
          petName={props.petName}
          initialPhotoId={photoId}
          keepsakes={props.data.keepsakes}
          run={props.run}
          busy={props.busy}
          notice={props.notice}
          error={props.error}
          close={() => setReadingSoloId(undefined)}
        />
      )}
      {nbTrip && (
        <NeighborhoodTripReaderDialog
          key={nbTrip.activityId}
          ctx={props.ctx}
          petName={props.petName}
          trip={nbTrip}
          busy={nb.busy}
          notice={nb.notice}
          error={nb.error}
          canPlaceRoom={props.builtins?.room !== false}
          close={() => setReadingNbId(undefined)}
          save={nb.save}
          promoteMilestone={() => nb.promoteMilestone(nbTrip.activityId)}
          placeKeepsake={(idx, name) => nb.placeKeepsake(nbTrip.activityId, idx, name)}
          remove={() => nb.remove(nbTrip)}
          onRebook={() => setRebookId(nbTrip.activityId)}
        />
      )}
      {rebookId && (
        <RebookPlanModal
          key={`outing:${rebookId}`}
          ctx={props.ctx}
          kind="outing"
          activityId={rebookId}
          onClose={() => setRebookId('')}
          onProposed={plan => nb.setNotice(`已发出共同约定「${plan.title}」，等待伙伴答复。`)}
        />
      )}
      {!filtered.length && (
        <div className="cw-empty">
          {allItems.length ? '没找到符合条件的手账。' : '从城中小景出发，回家后这里就会多一张明信片。'}
        </div>
      )}
    </>
  );
}
