import { useSkinAttributes } from '../../theme/useTheme.ts';
import { createPortal } from 'react-dom';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bookmark, Camera, ChevronDown, ChevronLeft, ChevronRight, Coffee, Compass, Cookie, Disc3, Flower2, Gem, Lamp, Leaf, Mail, PawPrint,
  Shell, Shirt, Star, Ticket, Users, X, type LucideIcon,
} from 'lucide-react';
import type { OutingProps } from './OutingView.tsx';
import { toErrorMessage } from '../../api/client.ts';
import { departureMode, focusOutingDialog, interactionText, localMinute, pageGroups } from './presentation.ts';
import { PaginationBar } from '../../components/PaginationBar.tsx';
import { SpeechSegments, type SpeechMoodSegment } from '../../components/SpeechSegments.tsx';
import { Avatar } from '../neighborhood/shared.tsx';
import type { OutingInteraction, OutingKeepsakeItem, OutingKeepsakeSpec, OutingOverviewPayload, OutingSession, OutingTrip, WebUiPanelContext } from '../../api/types.ts';
import { fetchFullGalleryImage, getFullImageCache, getThumbCache, setThumbCache } from '../../utils/viewCache.ts';

export { localMinute, localDateTime, tripTime } from './presentation.ts';
export type Place = OutingOverviewPayload['places'][number];
export const phases = { morning: '清晨', afternoon: '午后', dusk: '黄昏', night: '夜晚' };
const icons: Record<string, [LucideIcon, string]> = {
  bookmark: [Bookmark, '书签'], cup: [Coffee, '杯盏'], flower: [Flower2, '花朵'], shell: [Shell, '贝壳'],
  ticket: [Ticket, '票根'], vinyl: [Disc3, '唱片'], lantern: [Lamp, '灯笼'], charm: [Gem, '挂饰'],
  postcard: [Mail, '明信片'], snack: [Cookie, '点心'], plush: [PawPrint, '玩偶'], photo: [Camera, '照片'],
  leaf: [Leaf, '叶片'], star: [Star, '星星'],
};
export const iconLabels = Object.fromEntries(Object.entries(icons).map(([key, [, label]]) => [key, label]));

export function GiftIcon({ icon, size = 18 }: { icon?: string; size?: number }) {
  const [Icon] = icon && Object.hasOwn(icons, icon) ? icons[icon] : icons.charm;
  return <Icon size={size} strokeWidth={1.65} aria-hidden />;
}

export function TripMeta({ trip }: { trip: OutingSession | OutingTrip }) {
  return (
    <span className="cw-chips">
      <span className="cw-pill tone-accent">{phases[trip.timePhase]}</span>
      {trip.weatherText && <span>{trip.weatherText}</span>}
      {trip.companion && <span className="cw-pill tone-ok"><Users size={13} />{trip.companion}</span>}
      {trip.outfit && <span className="cw-chips"><Shirt size={14} />{trip.outfit}</span>}
    </span>
  );
}

export function DepartureControls({ ctx, data, place, busy, run, close, neighborhood }: Pick<OutingProps, 'ctx' | 'data' | 'busy' | 'run' | 'neighborhood'> & {
  place: Place; close: () => void;
}) {
  const [departKind, setDepartKind] = useState<'together' | 'solo' | 'neighbors'>('together');
  const [name, setName] = useState(() => departureMode(data.ownerName).companion);
  const [silent, setSilent] = useState(false);
  const [wearOutfit, setWearOutfit] = useState('');
  const [steps, setSteps] = useState('');
  const [autoHome, setAutoHome] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [notice, setNotice] = useState('');
  const [nbPeers, setNbPeers] = useState<string[]>([]);
  const [nbTitle, setNbTitle] = useState('');
  const [nbOwnerJoined, setNbOwnerJoined] = useState(true);
  const [nbBusy, setNbBusy] = useState(false);
  const [nbError, setNbError] = useState('');

  const together = departKind === 'together';
  const mode = departureMode(data.ownerName, together, name, silent);
  const outfits = data.outfitOptions.filter((o) => !o.isLoungewear);
  const nbSnapshot = neighborhood?.snapshot;
  const sharedPeers = nbSnapshot?.dining?.sharedPeers ?? [];
  const nbBusyOrLive = Boolean(nbSnapshot?.outing?.active || nbSnapshot?.outing?.pending || nbSnapshot?.paused || nbSnapshot?.conflict);
  const selectedNbPeers = nbPeers.filter(id => sharedPeers.some(p => p.peerId === id));
  const isNearbyPlace = place.source === 'nearby' || Boolean(place.geoMeta);
  const allowNearby = Boolean(nbSnapshot?.budgetConfig?.allowNearbyOutingPlaces);

  async function remind() {
    setReminding(true);
    setNotice('');
    try {
      const res = await ctx.invoke('outing_remind_dress', [{
        placeId: place.id, placeName: place.name, companion: mode.companion,
      }]);
      setNotice(res.delivered ? '已提醒她去挑衣服，等她准备好再出发吧。' : '换装提醒暂未送达，稍后再试试吧。');
    } catch (err) {
      setNotice(toErrorMessage(err));
    } finally {
      setReminding(false);
    }
  }

  async function depart() {
    if (await run('outing_go', {
      placeId: place.id, ...mode, autoHome,
      ...(steps && { steps: Number(steps) }),
      ...(data.isCurrentOutfitLoungewear && outfits.some((o) => o.name === wearOutfit) && { wearOutfit }),
    })) close();
  }

  async function inviteNeighborsOuting() {
    if (!selectedNbPeers.length) return;
    setNbBusy(true);
    setNbError('');
    try {
      await ctx.invoke('neighborhood_outing_create', [{
        peerIds: selectedNbPeers,
        localPlaceId: place.id,
        ownerJoined: nbOwnerJoined,
        ...(nbTitle.trim() ? { title: nbTitle.trim().slice(0, 60) } : {}),
      }]);
      await neighborhood?.refresh();
      close();
    } catch (err) {
      setNbError(toErrorMessage(err));
    } finally {
      setNbBusy(false);
    }
  }

  return (
    <section className="cw-stack-sm cw-outing-depart">
      <div className="cw-chips" role="group" aria-label="出发方式">
        <button className="cw-chip" aria-pressed={departKind === 'together'} onClick={() => { setDepartKind('together'); setSilent(false); }}>
          <Users size={15} />我和她一起去
        </button>
        <button className="cw-chip" aria-pressed={departKind === 'solo'} onClick={() => setDepartKind('solo')}>
          <Compass size={15} />让她自己去逛
        </button>
        {neighborhood && <button className="cw-chip" aria-pressed={departKind === 'neighbors'} onClick={() => {
          setDepartKind('neighbors');
          if (!nbPeers.length && sharedPeers.length === 1) setNbPeers([sharedPeers[0].peerId]);
        }}>
          <Users size={15} />邀邻居同游
        </button>}
      </div>
      {departKind === 'neighbors' ? (
        <div className="cw-stack-sm">
          {nbBusyOrLive ? (
            <small>当前已有进行中的多宠同游（或邻里已暂停），请先收官或恢复后再发起。</small>
          ) : !sharedPeers.length ? (
            <div className="cw-chips">
              <small>还没有开启「共同聚餐与漫游」权限的邻居，请先去朝暮邻里配对授权。</small>
              {neighborhood?.goToNeighborhood && <button type="button" className="cw-btn is-sm" onClick={() => { close(); neighborhood.goToNeighborhood!(); }}>
                去邻居与配对
              </button>}
            </div>
          ) : <>
            <div className="cw-chips">
              <small>邀谁同行：</small>
              {sharedPeers.map(p => {
                const checked = selectedNbPeers.includes(p.peerId);
                return <button key={p.peerId} type="button" className="cw-chip" aria-pressed={checked}
                  onClick={() => setNbPeers(checked ? selectedNbPeers.filter(id => id !== p.peerId) : [...selectedNbPeers, p.peerId])}>
                  <Avatar pet={p} />{checked ? '✓ ' : '＋ '}{p.displayName}
                </button>;
              })}
              {sharedPeers.length > 1 && <button type="button" className="cw-btn is-sm is-ghost"
                onClick={() => setNbPeers(selectedNbPeers.length === sharedPeers.length ? [] : sharedPeers.map(p => p.peerId))}>
                {selectedNbPeers.length === sharedPeers.length ? '取消全选' : '邀全部伙伴'}
              </button>}
            </div>
            <input className="cw-input" maxLength={60} placeholder={`同游标题（选填，默认「一起逛${place.name}」）`}
              value={nbTitle} disabled={nbBusy} onChange={e => setNbTitle(e.target.value)} />
            <label className="cw-chips" style={{ fontSize: 12.5, cursor: 'pointer' }}>
              <input type="checkbox" checked={nbOwnerJoined} disabled={nbBusy} onChange={e => setNbOwnerJoined(e.target.checked)} />
              我也一起同行（取消勾选则让她们自己结伴去逛，随时可中途加入）
            </label>
            {isNearbyPlace && !allowNearby && (
              <label className="cw-chips" style={{ fontSize: 12.5, cursor: 'pointer' }}>
                <input type="checkbox" role="switch" checked={false} disabled={nbBusy}
                  onChange={async () => {
                    setNbBusy(true);
                    setNbError('');
                    try {
                      await ctx.invoke('neighborhood_budget_config_save', [{ allowNearbyOutingPlaces: true }]);
                      await neighborhood?.refresh();
                    } catch (err) {
                      setNbError(toErrorMessage(err));
                    } finally {
                      setNbBusy(false);
                    }
                  }} />
                这是高德附近实景收藏地点，先点此开启「实景地点参与多宠同游」（仅传脱敏店名与角落，绝不传经纬度）
              </label>
            )}
            <small>将自动带出该地点的特色角落与预设拾物候选；返程后共同拾物会自动收录进每位参与者的「拾物架」。</small>
            {nbError && <div role="alert" className="cw-banner is-error">{nbError}</div>}
            <div className="cw-outing-row">
              <span />
              <button className="cw-btn is-primary" disabled={busy || nbBusy || !selectedNbPeers.length || (isNearbyPlace && !allowNearby)}
                onClick={() => void inviteNeighborsOuting()}>
                <Users size={15} />发出同游邀请
              </button>
            </div>
          </>}
        </div>
      ) : <>
        {together ? (
          <label className="cw-chips">同行称呼
            <input className="cw-input cw-outing-fill" maxLength={80} value={name} placeholder={mode.companion}
              onChange={(e) => setName(e.target.value)} />
            <small>出发时会通知她</small>
          </label>
        ) : (
          <label className="cw-chips">
            <input type="checkbox" checked={silent} onChange={(e) => setSilent(e.target.checked)} />
            静默记录，不打扰她
            {!silent && <small>出发时会轻轻提醒她</small>}
          </label>
        )}
        {data.isCurrentOutfitLoungewear && <div className="cw-outing-station cw-stack-sm">
          <span>她还穿着「{data.currentOutfit}」，要换一身再走吗？</span>
          <div className="cw-chips">
            <select className="cw-input cw-outing-fill" value={wearOutfit} aria-label="出发前换装"
              onChange={(e) => setWearOutfit(e.target.value)}>
              <option value="">保留当前穿着</option>
              {outfits.map((o) => <option key={o.name}>{o.name}</option>)}
            </select>
            <button className="cw-btn is-sm" disabled={busy || reminding} onClick={remind}>
              <Shirt size={14} />提醒她换装准备出门
            </button>
          </div>
          {notice && <span role="status">{notice}</span>}
        </div>}
        <div className="cw-outing-row">
          <div className="cw-chips">
            <select className="cw-input" aria-label="自动漫游步数" style={{ width: 'auto' }} value={steps}
              onChange={(e) => { setSteps(e.target.value); if (!e.target.value) setAutoHome(false); }}>
              <option value="">手动探索</option>
              {[1, 2, 3, 4].slice(0, place.spots.length).map((n) => <option key={n} value={n}>自动漫游 {n} 步</option>)}
            </select>
            <label className="cw-chips"><input type="checkbox" disabled={!steps} checked={autoHome}
              onChange={(e) => setAutoHome(e.target.checked)} />自动回家</label>
          </div>
          <button className="cw-btn is-primary" disabled={busy || reminding} onClick={depart}><Compass size={15} />确认出发</button>
        </div>
      </>}
    </section>
  );
}

export function GiftMark({ item, size = 20 }: {
  item: OutingKeepsakeSpec & { stickerDataUrl?: string }; size?: number;
}) {
  if (item.stickerDataUrl) return <img className="cw-outing-sticker" src={item.stickerDataUrl} width={size} height={size} alt="" />;
  if (item.emoji) return <span aria-hidden style={{ fontSize: size, lineHeight: 1 }}>{item.emoji}</span>;
  return <GiftIcon icon={item.icon} size={size} />;
}

export function GiftTags({ trip, shelf }: { trip: OutingSession | OutingTrip; shelf?: OutingKeepsakeItem[] }) {
  if (!trip.keepsakes.length) return null;
  return (
    <span className="cw-chips">
      {trip.keepsakes.map((gift, i) => {
        const item = shelf?.find((k) => k.tripId === trip.id && k.name === gift.name) ?? gift;
        return (
          <span key={i} className="cw-pill tone-warn cw-outing-gift" title={item.story}>
            <GiftMark item={item} />{item.name}
            {item.category && <span className="cw-pill">{item.category}</span>}
          </span>
        );
      })}
    </span>
  );
}

export function CoverButton({ run, busy, record, galleryId, restore }: Pick<OutingProps, 'run' | 'busy'> & {
  record: OutingSession | OutingTrip; galleryId: string; restore?: boolean;
}) {
  const active = !record.coverHidden && record.photos[0]?.galleryId === galleryId;
  const live = 'place' in record;
  const target = live ? { sessionId: record.id } : { tripId: record.id };
  return <button type="button" className={restore ? 'cw-btn is-primary is-sm' : 'cw-chip'} aria-pressed={active} disabled={busy}
    onClick={() => active
      ? run('outing_trip_bind_photo', { ...target, clearCover: true }, '已取消主封面，旅拍仍保留在手账中。')
      : run('outing_trip_bind_photo', { ...target, galleryId, setCover: true }, '手账主封面已更新。')}>
    {active ? '取消封面' : restore ? '★ 恢复封面' : live ? '★ 设为封面' : '★ 设为主封面'}
  </button>;
}

type LivePhotoProps = Pick<OutingProps, 'busy' | 'run' | 'builtins' | 'data'> & { session: OutingSession };
const praiseOptions = ['这张拍得真好看', '最喜欢这个光影', '已经收进手账啦'];

function PhotoActions({ session, busy, run, builtins, data, galleryId }: LivePhotoProps & { galleryId: string }) {
  const [draft, setDraft] = useState<string>();
  const [choosing, setChoosing] = useState(false);
  const rooms = builtins?.room ? data.roomsSummary : [];
  const praised = session.interactions?.some((item) =>
    item.by === 'owner' && item.kind === 'say' && item.galleryId === galleryId);

  async function praise() {
    const text = draft?.trim();
    if (text && await run('outing_interact', { kind: 'say', text, galleryId })) setDraft(undefined);
  }

  async function hang(room: typeof rooms[number]) {
    setChoosing(false);
    await run('room_space_update', [room.id, { frameGalleryId: galleryId, frameMode: 'pinned' }], '已挂上「' + room.name + '」的相框。');
  }

  return <div className="cw-stack-sm">
    <div className="cw-chips">
      {session.companion && <button type="button" className="cw-chip" aria-expanded={draft !== undefined} aria-pressed={!!praised}
        disabled={busy} onClick={() => { setChoosing(false); setDraft(draft === undefined ? '' : undefined); }}>
        {praised ? '♥ 已夸' : '♥ 夸夸这张'}
      </button>}
      <CoverButton run={run} busy={busy} record={session} galleryId={galleryId} />
      {rooms.length > 0 && <button type="button" className="cw-chip" disabled={busy}
        aria-expanded={rooms.length > 1 ? choosing : undefined}
        onClick={() => rooms.length === 1 ? hang(rooms[0]) : setChoosing(!choosing)}>🖼️ 挂小房间</button>}
    </div>
    {choosing && <div className="cw-chips" role="group" aria-label="选择相框所在房间">
      {rooms.map((room) => <button type="button" className="cw-chip" key={room.id}
        disabled={busy} onClick={() => hang(room)}>{room.name}</button>)}
    </div>}
    {session.companion && draft !== undefined && <form className="cw-chips" onSubmit={(e) => { e.preventDefault(); void praise(); }}>
      <input className="cw-input" autoFocus aria-label="夸夸这张旅拍" placeholder="这张里的你，笑得好温柔呀"
        value={draft} maxLength={600} disabled={busy} onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault();
          if (e.key === 'Escape' && !e.nativeEvent.isComposing) setDraft(undefined);
        }} />
      <button type="submit" className="cw-btn is-sm is-primary" disabled={busy || !draft.trim()}>发送</button>
      {praiseOptions.map((words) => <button key={words} className="cw-chip" type="button"
        onClick={() => setDraft(words)}>{words}</button>)}
    </form>}
  </div>;
}

export function InteractionBubble({ ctx, entry, owner, petName, live }: {
  ctx: WebUiPanelContext; entry: OutingInteraction & { segments?: readonly SpeechMoodSegment[] }; owner: string; petName: string; live?: LivePhotoProps;
}) {
  const galleryId = entry.kind === 'photo' && entry.galleryId;
  const segs = entry.by === 'companion' && entry.kind === 'say' && entry.segments?.length ? entry.segments : undefined;
  return (
    <div className={`cw-outing-bubble${entry.by === 'owner' ? ' is-owner' : ''}${galleryId ? ' is-photo' : ''}`}>
      <small>{[entry.by === 'owner' ? owner || '我' : petName || '她', localMinute(entry.at), entry.spot].filter(Boolean).join(' · ')}</small>
      {galleryId && <TripPhoto ctx={ctx} galleryId={galleryId} angle={entry.text} />}
      {segs ? <SpeechSegments segments={segs} /> : <div>{interactionText(entry)}</div>}
      {galleryId && live && <PhotoActions {...live} galleryId={galleryId} />}
    </div>
  );
}

export function Fold({ title, children, initiallyOpen = true }: {
  title: ReactNode; children: ReactNode; initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <section className="cw-stack-sm">
      <button className="cw-outing-fold" aria-expanded={open} onClick={() => setOpen(!open)}>
        {title}<ChevronDown size={16} />
      </button>
      {open && children}
    </section>
  );
}

export function FilterSelect({ label, options, value, change }: {
  label: string; options: (string | undefined)[]; value: string; change: (s: string) => void;
}) {
  return (
    <select className="cw-input" aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
      <option value="">{label}</option>
      {[...new Set([...options, value].filter(Boolean))].map((v) => <option key={v} value={v}>{v}</option>)}
    </select>
  );
}

export function PagedGrid<T>({ items, unit, modes, render, filters, initialMode = '', wide = false, pageSize = 12, focusPage }: {
  items: T[]; filters: string; unit: string; modes: Record<string, (item: T) => string>;
  render: (item: T) => ReactNode; initialMode?: string; wide?: boolean; pageSize?: number; focusPage?: number;
}) {
  const [mode, setMode] = useState(initialMode);
  const [page, setPage] = useState(focusPage && focusPage > 0 ? focusPage : 1);
  useEffect(() => setPage(1), [filters]);
  useEffect(() => {
    if (focusPage && focusPage > 0) setPage(focusPage);
  }, [focusPage]);
  const top = useRef<HTMLDivElement>(null);
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, pages);
  const groups = pageGroups(items, modes[mode] ?? (() => ''), current, pageSize);
  return (
    <div className="cw-stack" ref={top}>
      <div className="cw-outing-row">
        <span>共 {items.length} {unit} · 第 {current}/{pages} 页</span>
        <div className="cw-chips">
          {['', ...Object.keys(modes)].map((label) => (
            <button key={label} className={`cw-chip${mode === label ? ' is-active' : ''}`} aria-pressed={mode === label}
              onClick={() => { setMode(label); setPage(1); }}>{label || (wide ? '平铺列表' : '网格')}</button>
          ))}
        </div>
      </div>
      {groups.map(({ label, rows, offset, total }) => {
        const grid = <div className={`cw-outing-grid${wide ? ' is-wide' : ''}`}>{rows.map(render)}</div>;
        const range = rows.length === total ? '' : `${offset + 1}–${offset + rows.length} / `;
        return mode ? (
          <Fold key={current + label} title={<strong>{label} · {range}{total} {unit}</strong>}>{grid}</Fold>
        ) : <div key="flat">{grid}</div>;
      })}
      {items.length > pageSize && <PaginationBar page={current} totalItems={items.length} pageSize={pageSize} unitLabel={unit}
        onPageChange={(value) => { setPage(value); top.current?.scrollIntoView({ block: 'start' }); }} />}
    </div>
  );
}

export function OutingDialog({ title, close, children, variant = '', turn }: {
  title: string; variant?: string; close: () => void; children: ReactNode; turn?: (step: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => focusOutingDialog(ref.current!), []);
  const skinAttributes = useSkinAttributes();
  const dialog = (
    <div className={`cw-outing cw-outing-backdrop ${variant}`}
      onWheel={(e) => e.stopPropagation()} onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) close();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.defaultPrevented || e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          close();
        } else if (turn && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault();
          turn(e.key === 'ArrowLeft' ? -1 : 1);
        } else if (e.key === 'Tab') {
          const items = [...e.currentTarget.querySelectorAll<HTMLElement>(
            'button, input, select, textarea, a[href], [tabindex="0"]',
          )].filter((el) => !el.matches(':disabled') && el.tabIndex >= 0 && el.getClientRects().length);
          if (e.target === ref.current || e.target === (e.shiftKey ? items[0] : items.at(-1))) {
            e.preventDefault();
            (e.shiftKey ? items.at(-1) : items[0])?.focus();
          }
        }
      }}>
      <div ref={ref} role="dialog" aria-modal="true" tabIndex={-1} aria-label={title}
        className={`cw-outing-dialog ${variant === 'is-lightbox' ? '' : 'cw-card'} ${variant}`}>
        <div className="cw-stack">
          <div className="cw-outing-row">
            <strong className="cw-outing-title">{title}</strong>
            <button type="button" aria-label="关闭" className="cw-btn is-ghost is-sm" onClick={close}><X size={16} /></button>
          </div>
          {children}
          {turn && <>
            <button type="button" className="cw-outing-arrow" aria-label="上一张" onClick={() => turn(-1)}><ChevronLeft /></button>
            <button type="button" className="cw-outing-arrow is-next" aria-label="下一张" onClick={() => turn(1)}><ChevronRight /></button>
          </>}
        </div>
      </div>
    </div>
  );
  // 保持 .cw-root 为外层作用域以命中 @scope (.cw-root)，同时用 fixed 彻底脱离 body 文档流避免挤压宿主页面
  const layer = (
    <div className="cw-root" {...skinAttributes} style={{ position: 'fixed', inset: 0, zIndex: 10000 }}>
      {dialog}
    </div>
  );
  return typeof document === 'undefined' ? layer : createPortal(layer, document.body);
}

export type Photo = { galleryId: string; angle: string; dataUrl?: string };

export function TripPhoto({ ctx, galleryId, angle, dataUrl, hd, select, active, album, index = 0 }: {
  ctx: WebUiPanelContext; galleryId: string; angle: string; dataUrl?: string;
  hd?: boolean; select?: () => void; active?: boolean; album?: Photo[]; index?: number;
}) {
  const [thumb, setThumb] = useState(() => dataUrl || getThumbCache(galleryId));
  const [viewing, setViewing] = useState<number>();
  const photo = album?.[viewing ?? index] ?? { galleryId, angle, dataUrl };
  const [loaded, setLoaded] = useState<{ id: string; url?: string }>();
  const full = photo.dataUrl || getFullImageCache(photo.galleryId)?.dataUrl
    || (loaded?.id === photo.galleryId ? loaded.url ?? null : undefined);
  const preview = dataUrl || (photo.galleryId === galleryId && full) || thumb;
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (thumb !== undefined || preview) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void ctx.invoke<{ dataUrl?: string }>('studio_gallery_image', [galleryId, 'thumb']).then((image) => {
        if (image.dataUrl) setThumbCache(galleryId, image.dataUrl);
        setThumb(image.dataUrl || '');
      }).catch(() => setThumb(''));
    });
    observer.observe(button.current!);
    return () => observer.disconnect();
  }, [ctx, galleryId, thumb, preview]);

  useEffect(() => {
    if ((!hd && viewing === undefined) || full !== undefined) return;
    let alive = true;
    void fetchFullGalleryImage(ctx, photo.galleryId).then((image) => {
      if (alive) setLoaded({ id: photo.galleryId, url: image?.dataUrl });
    });
    return () => { alive = false; };
  }, [ctx, photo.galleryId, hd, viewing, full]);

  return (
    <>
      <button type="button" className="cw-outing-photo" ref={button} title={angle} aria-pressed={active}
        aria-label={(select ? active === undefined ? '翻看手账 · ' : '切换旅拍 · ' : '放大旅拍 · ') + angle}
        onClick={select || (() => setViewing(index))}>
        {preview ? <img src={preview} alt={angle} /> : thumb === '' ? '查看原图' : <Camera size={18} />}
      </button>
      {viewing !== undefined && (
        <OutingDialog title={photo.angle || '漫游旅拍'} variant="is-lightbox" close={() => setViewing(undefined)}
          turn={album && album.length > 1 ? (step) => setViewing((viewing + step + album.length) % album.length) : undefined}>
          {full && <img className="cw-outing-original" src={full} alt={photo.angle} onClick={() => setViewing(undefined)} />}
          {!full && <span role="status">{full === null ? '原图已失效或暂时无法读取。' : '正在冲印原图…'}</span>}
        </OutingDialog>
      )}
    </>
  );
}

export async function confirmDelete(ctx: WebUiPanelContext, title: string, body: string) {
  return ctx.ui ? ctx.ui.confirm({ title, body, danger: true }) : window.confirm(title + '\n' + body);
}
