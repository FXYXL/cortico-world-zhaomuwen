/**
 * 全景时光日历模块：
 * 顶栏集成「时光月历」与「纪念墙」两子页签；
 * 月历块与当日详情块支持各自独立收起，详情内所有区块均支持单独折叠与一键全展/全收；
 * 完整呈现农历、二十四节气、传统/现代节日、法定「休/班」、每日天气变化与双向纪念卡片。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  BookOpen,
  CalendarDays,
  CalendarHeart,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Compass,
  Download,
  Eye,
  EyeOff,
  Heart,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Repeat,
  Send,
  Sparkles,
  Sun,
  Timer,
  Users,
  UtensilsCrossed,
  Wand2,
} from 'lucide-react';
import { DINING_MODES } from '../../../dining/types';
import { formatFriendlyDay, formatLocalClock, toErrorMessage } from '../../api/client';
import type {
  CalendarDayDetailPayload,
  CalendarDaySummary,
  CalendarGalleryItem,
  CalendarMonthPayload,
  MilestoneKind,
  MilestoneTheme,
  MonthBookExportResult,
  OutingTrip,
} from '../../api/types';
import { CollapsibleSection } from '../../components/CollapsibleSection';
import { MemoryCard } from '../../components/MemoryCard';
import type { ModuleRuntimeProps } from '../../shell/types';
import { MealReaderDialog } from '../dining/MealsTab';
import { NeighborhoodMealReaderDialog, useNeighborhoodMeals } from '../dining/NeighborhoodMeals';
import { GiftTags, localMinute, OutingDialog, TripMeta } from '../outing/Shared';
import { TripReaderDialog } from '../outing/Trips';
import { NeighborhoodTripReaderDialog, useNeighborhoodTrips } from '../outing/NeighborhoodTrips';
import type { LocalNeighborhoodMeal, LocalNeighborhoodTrip } from '../../../neighborhood/shared-types';
import { bindBookImages } from '../../utils/bookImages';
import { useEscapeClose } from '../../utils/hooks';
import { fetchFullGalleryImage, getFullImageCache, getThumbCache, setThumbCache } from '../../utils/viewCache';
import { MilestoneWall } from './MilestoneWall';
import { CollapsibleMilestoneText, collectMilestoneNotes, MilestoneDetailModal } from './MilestoneDetailModal';
import { YearBookPanel } from '../bond/YearBookPanel';
import { RebookPlanModal } from '../neighborhood/RebookPlanModal';

type CalendarSubTab = 'month' | 'wall' | 'yearbook';
type DetailSectionKey = 'weather' | 'focus' | 'neighborhood' | 'outings' | 'dining' | 'gallery' | 'milestones' | 'todos' | 'actual' | 'plan' | 'journal' | 'memories';

const WEEKDAYS_MON = ['一', '二', '三', '四', '五', '六', '日'];
const SHOW_GRID_MEMO = 'cw.cal.showGrid';
const SHOW_DETAIL_MEMO = 'cw.cal.showDetail';

const EMO_COLOR: Record<string, string> = {
  孤独: 'var(--cw-emo-lonely)',
  焦虑: 'var(--cw-emo-anxious)',
  疲惫: 'var(--cw-emo-tired)',
  难过: 'var(--cw-emo-sad)',
  开心: 'var(--cw-emo-happy)',
  烦躁: 'var(--cw-emo-angry)',
};

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function WeatherGlyph({ code, size = 13 }: { code: number; size?: number }) {
  if (code >= 95) return <CloudLightning size={size} />;
  if (code >= 71 && code <= 86) return <CloudSnow size={size} />;
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return <CloudRain size={size} />;
  if (code === 0 || code === 1) return <Sun size={size} />;
  if (code === 2) return <CloudSun size={size} />;
  return <Cloud size={size} />;
}

export function DiningMark({ cell }: { cell: CalendarDaySummary }) {
  if ((cell.diningCount ?? 0) <= 0) return null;
  const title = [`食记 ×${cell.diningCount}`, cell.diningSummary?.join('、')].filter(Boolean).join(' · ');
  return <span title={title} aria-label={title} style={{ display: 'inline-flex', color: 'var(--cw-amber)' }}>
    <UtensilsCrossed size={13} />
  </span>;
}

const NB_PLAN_KIND_LABELS: Record<'dining' | 'outing' | 'lounge' | 'visit', string> = {
  dining: '聚餐约定',
  outing: '同游约定',
  lounge: '客厅约聊',
  visit: '串门约定',
};

const NB_PLAN_STATUS_LABELS: Record<string, string> = {
  proposed: '商量中',
  confirmed: '已敲定',
  active: '进行中',
  completed: '已赴约',
  missed: '已错过',
  cancelled: '已取消',
};

export function NeighborhoodDayMark({ cell }: { cell: CalendarDaySummary }) {
  const plans = cell.neighborhoodPlanCount ?? 0;
  const pending = cell.neighborhoodPendingRsvpCount ?? 0;
  const meals = cell.neighborhoodMealCount ?? 0;
  const trips = cell.neighborhoodTripCount ?? 0;
  if (!plans && !meals && !trips) return null;
  const parts = [
    plans ? `邻里约定 ×${plans}${pending ? `（${pending} 待答复）` : ''}` : '',
    meals ? `多宠聚餐 ×${meals}` : '',
    trips ? `多宠同游 ×${trips}` : '',
  ].filter(Boolean);
  const title = parts.join(' · ');
  return <span title={title} aria-label={title} style={{ display: 'inline-flex', color: pending ? 'var(--cw-rose)' : 'var(--cw-accent)' }}>
    <Users size={13} />
  </span>;
}

export function DayNeighborhoodSection({
  neighborhood,
  open,
  onToggle,
  ctx,
  navigate,
  builtins,
  petName,
  onChanged,
  initialMeals,
  initialTrips,
  initialReading,
}: Pick<ModuleRuntimeProps, 'ctx' | 'navigate'> & {
  neighborhood?: CalendarDayDetailPayload['neighborhood'];
  open: boolean;
  onToggle: (next: boolean) => void;
  builtins?: { dining?: boolean; outing?: boolean; room?: boolean };
  petName?: string;
  onChanged: () => void;
  initialMeals?: LocalNeighborhoodMeal[];
  initialTrips?: LocalNeighborhoodTrip[];
  initialReading?: { kind: 'dining' | 'outing'; activityId: string };
}) {
  const [rsvpBusyId, setRsvpBusyId] = useState('');
  const [rsvpNotice, setRsvpNotice] = useState('');
  const [rsvpError, setRsvpError] = useState('');
  const [rebook, setRebook] = useState<{ kind: 'dining' | 'outing'; activityId: string } | null>(null);
  const [reading, setReading] = useState<{ kind: 'dining' | 'outing'; activityId: string } | null>(initialReading ?? null);

  // 仅当用户真正点击翻看某篇多宠食记/手账时按需加载完整本机副本，关闭态与未点击态零额外请求。
  const wantMeals = Boolean(neighborhood && reading?.kind === 'dining');
  const wantTrips = Boolean(neighborhood && reading?.kind === 'outing');
  const nbMeals = useNeighborhoodMeals(ctx, wantMeals, initialMeals);
  const nbTrips = useNeighborhoodTrips(ctx, wantTrips, initialTrips);

  if (!neighborhood) return null;
  const total = neighborhood.plans.length + neighborhood.meals.length + neighborhood.trips.length;
  if (!total) return null;

  const readingMeal = reading?.kind === 'dining'
    ? nbMeals.meals.find(m => m.activityId === reading.activityId || m.publicResult.activityId === reading.activityId)
    : undefined;
  const readingTrip = reading?.kind === 'outing'
    ? nbTrips.trips.find(t => t.activityId === reading.activityId || t.publicResult.activityId === reading.activityId)
    : undefined;

  const openDiningPage = (activityId: string) => {
    setReading(null);
    if (builtins?.dining !== false) navigate('dining', { subTab: 'meals', targetId: `nb-meal-${activityId}` });
    else navigate('neighborhood', { subTab: 'living' });
  };
  const openOutingPage = (activityId: string) => {
    setReading(null);
    if (builtins?.outing !== false) navigate('outing', { subTab: 'trips', targetId: `nb-trip-${activityId}` });
    else navigate('neighborhood', { subTab: 'living' });
  };

  const formatNames = (list: Array<{ peerId: string; displayName: string }>) => {
    const counts = new Map<string, number>();
    for (const p of list) counts.set(p.displayName, (counts.get(p.displayName) ?? 0) + 1);
    return list.map(p => ((counts.get(p.displayName) ?? 0) > 1 ? `${p.displayName}#${p.peerId.slice(0, 6)}` : p.displayName)).join('、');
  };

  const quickRsvp = async (planId: string, status: 'accepted' | 'declined') => {
    if (rsvpBusyId) return;
    setRsvpBusyId(planId);
    setRsvpError('');
    setRsvpNotice('');
    try {
      await ctx.invoke('neighborhood_plan_rsvp', [{ planId, status }]);
      setRsvpNotice(status === 'accepted' ? '已答应该共同约定！' : '已婉拒该共同约定。');
      onChanged();
    } catch (err) {
      setRsvpError(toErrorMessage(err));
    } finally {
      setRsvpBusyId('');
    }
  };

  return <>
    <CollapsibleSection compact title="朝暮邻里 · 共同约定与回忆" icon={<Users size={13} />}
      count={total} open={open} onToggle={onToggle}
      actions={<button type="button" className="cw-btn is-sm is-ghost" onClick={() => navigate('neighborhood', { subTab: 'living' })}>去邻里</button>}>
      <div className="cw-stack-sm">
        {rsvpNotice && <div className="cw-banner" role="status">{rsvpNotice}</div>}
        {rsvpError && <div className="cw-banner is-error" role="alert">{rsvpError}</div>}
        {neighborhood.plans.map(pl => {
          const canQuickRsvp = !pl.isMine && pl.myStatus === 'invited' && (pl.status === 'proposed' || pl.status === 'confirmed');
          return <div key={pl.planId} className="cw-card cw-stack-sm" style={{ padding: '10px 12px' }}>
            <div className="cw-outing-row">
              <div className="cw-chips">
                <span className="cw-pill tone-accent">{NB_PLAN_KIND_LABELS[pl.kind]}</span>
                <span className="cw-pill">{NB_PLAN_STATUS_LABELS[pl.status] ?? pl.status}</span>
                <strong>{pl.startHm}–{pl.endHm} {pl.title}</strong>
              </div>
              <small>发起：{pl.proposerName}</small>
            </div>
            <small>参与伙伴：{formatNames(pl.members)}</small>
            <div className="cw-chips">
              {canQuickRsvp && <>
                <button type="button" className="cw-btn is-sm is-primary" disabled={rsvpBusyId === pl.planId}
                  onClick={() => void quickRsvp(pl.planId, 'accepted')}>答应赴约</button>
                <button type="button" className="cw-btn is-sm is-ghost" disabled={rsvpBusyId === pl.planId}
                  onClick={() => void quickRsvp(pl.planId, 'declined')}>婉拒</button>
              </>}
              <button type="button" className="cw-btn is-sm is-ghost" onClick={() => navigate('neighborhood', { subTab: 'living' })}>
                查看约定详情 →
              </button>
            </div>
          </div>;
        })}
        {neighborhood.meals.map(meal => <div key={`nb-meal-${meal.activityId}`} className="cw-card cw-stack-sm" style={{ padding: '10px 12px' }}>
          <div className="cw-outing-row">
            <div className="cw-chips">
              <span className="cw-pill tone-warn">🏠 多宠聚餐</span>
              <button
                type="button"
                className="cw-outing-link"
                style={{ fontWeight: 700, textAlign: 'left' }}
                onClick={() => setReading({ kind: 'dining', activityId: meal.activityId })}
              >
                {meal.title}
              </button>
            </div>
            <small>{localMinute(meal.finishedAt)}</small>
          </div>
          <small>伙伴：{formatNames(meal.participants)}{meal.dishes.length ? ` · 菜单：${meal.dishes.join('、')}` : ''}</small>
          <div className="cw-chips">
            <button type="button" className="cw-btn is-sm" onClick={() => setReading({ kind: 'dining', activityId: meal.activityId })}>
              查看完整食记
            </button>
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setRebook({ kind: 'dining', activityId: meal.activityId })}>
              <Repeat size={12} />再约一次
            </button>
          </div>
        </div>)}
        {neighborhood.trips.map(trip => <div key={`nb-trip-${trip.activityId}`} className="cw-card cw-stack-sm" style={{ padding: '10px 12px' }}>
          <div className="cw-outing-row">
            <div className="cw-chips">
              <span className="cw-pill tone-ok">🏠 多宠同游</span>
              <button
                type="button"
                className="cw-outing-link"
                style={{ fontWeight: 700, textAlign: 'left' }}
                onClick={() => setReading({ kind: 'outing', activityId: trip.activityId })}
              >
                {trip.title} · {trip.placeName}
              </button>
            </div>
            <small>{localMinute(trip.finishedAt)}</small>
          </div>
          <small>伙伴：{formatNames(trip.participants)}{trip.spots.length ? ` · 路线：${trip.spots.join(' → ')}` : ''}</small>
          <div className="cw-chips">
            <button type="button" className="cw-btn is-sm" onClick={() => setReading({ kind: 'outing', activityId: trip.activityId })}>
              查看完整手账
            </button>
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setRebook({ kind: 'outing', activityId: trip.activityId })}>
              <Repeat size={12} />再约一次
            </button>
          </div>
        </div>)}
      </div>
    </CollapsibleSection>
    {reading?.kind === 'dining' && (
      readingMeal ? (
        <NeighborhoodMealReaderDialog
          key={readingMeal.activityId}
          ctx={ctx}
          petName={petName}
          meal={readingMeal}
          busy={nbMeals.busy}
          notice={nbMeals.notice}
          error={nbMeals.error}
          diningEnabled={builtins?.dining !== false}
          close={() => setReading(null)}
          save={async patch => {
            const ok = await nbMeals.save(patch);
            if (ok) onChanged();
            return ok;
          }}
          remove={async () => {
            const ok = await nbMeals.remove(readingMeal.activityId);
            if (ok) {
              setReading(null);
              onChanged();
            }
            return ok;
          }}
          leaveOwner={dishName => nbMeals.leaveOwner(readingMeal.activityId, dishName)}
          saveRecipe={dishName => nbMeals.saveRecipe(readingMeal.activityId, dishName)}
          onRebook={() => {
            setReading(null);
            setRebook({ kind: 'dining', activityId: readingMeal.activityId });
          }}
          onOpenDining={() => openDiningPage(readingMeal.activityId)}
        />
      ) : (
        <OutingDialog title="多宠聚餐食记" variant="is-letter" close={() => setReading(null)}>
          <div className="cw-outing-letter cw-stack-sm">
            {!nbMeals.loaded ? (
              <div className="cw-empty">正在翻开这篇多宠聚餐食记…</div>
            ) : (
              <>
                {nbMeals.error && <div className="cw-banner is-error" role="alert">{nbMeals.error}</div>}
                <div className="cw-empty">本机暂未找到对应的完整食记副本（可能已删除或超过本地留存上限）。</div>
                <div className="cw-chips">
                  <button type="button" className="cw-btn is-sm" onClick={() => openDiningPage(reading.activityId)}>
                    去朝暮小灶页查看 →
                  </button>
                </div>
              </>
            )}
          </div>
        </OutingDialog>
      )
    )}
    {reading?.kind === 'outing' && (
      readingTrip ? (
        <NeighborhoodTripReaderDialog
          key={readingTrip.activityId}
          ctx={ctx}
          petName={petName}
          trip={readingTrip}
          busy={nbTrips.busy}
          notice={nbTrips.notice}
          error={nbTrips.error}
          canPlaceRoom={builtins?.room !== false}
          close={() => setReading(null)}
          save={async patch => {
            const ok = await nbTrips.save(patch);
            if (ok) onChanged();
            return ok;
          }}
          promoteMilestone={async () => {
            await nbTrips.promoteMilestone(readingTrip.activityId);
            onChanged();
          }}
          placeKeepsake={(idx, name) => nbTrips.placeKeepsake(readingTrip.activityId, idx, name)}
          remove={async () => {
            const ok = await nbTrips.remove(readingTrip);
            if (ok) {
              setReading(null);
              onChanged();
            }
            return ok;
          }}
          onRebook={() => {
            setReading(null);
            setRebook({ kind: 'outing', activityId: readingTrip.activityId });
          }}
          onOpenOuting={() => openOutingPage(readingTrip.activityId)}
        />
      ) : (
        <OutingDialog title="多宠同游手账" variant="is-letter" close={() => setReading(null)}>
          <div className="cw-outing-letter cw-stack-sm">
            {!nbTrips.loaded ? (
              <div className="cw-empty">正在翻开这篇多宠同游手账…</div>
            ) : (
              <>
                {nbTrips.error && <div className="cw-banner is-error" role="alert">{nbTrips.error}</div>}
                <div className="cw-empty">本机暂未找到对应的完整手账副本（可能已删除或超过本地留存上限）。</div>
                <div className="cw-chips">
                  <button type="button" className="cw-btn is-sm" onClick={() => openOutingPage(reading.activityId)}>
                    去漫游手账页查看 →
                  </button>
                </div>
              </>
            )}
          </div>
        </OutingDialog>
      )
    )}
    {rebook && (
      <RebookPlanModal
        key={`${rebook.kind}:${rebook.activityId}`}
        ctx={ctx}
        kind={rebook.kind}
        activityId={rebook.activityId}
        onClose={() => setRebook(null)}
        onProposed={() => onChanged()}
        onOpenPlans={() => navigate('neighborhood', { subTab: 'living' })}
      />
    )}
  </>;
}

export function DayMealsSection({ meals, open, onToggle, ctx, petName, navigate }: Pick<ModuleRuntimeProps, 'ctx' | 'navigate'> & {
  meals: CalendarDayDetailPayload['meals'];
  open: boolean;
  onToggle: (next: boolean) => void;
  petName: string;
}) {
  const [readingId, setReadingId] = useState<string>();
  if (!meals?.length) return null;
  const meal = meals.find(item => item.id === readingId);
  return <>
    <CollapsibleSection compact title="当日食记" icon={<UtensilsCrossed size={13} />}
      count={meals.length} open={open} onToggle={onToggle}>
      <div className="cw-outing cw-stack-sm">
        {meals.map(item => (
          <button key={item.id} type="button" className="cw-card cw-stack-sm cw-outing-link cw-outing-paper"
            onClick={() => setReadingId(item.id)}>
            <span className="cw-outing-row">
              <span className="cw-pill tone-warn">{item.mode === 'cook' ? '自己下厨' : DINING_MODES[item.mode]}</span>
              <small>{localMinute(item.startedAt)} · {item.companion ? '和' + item.companion + '一起' : '独食'}</small>
            </span>
            <strong>{item.dishes.map(dish => dish.name).join('、')}</strong>
            <span className="cw-outing-quote">{item.postcard || item.summary}</span>
            <span>翻看食记 →</span>
          </button>
        ))}
      </div>
    </CollapsibleSection>
    {meal && <MealReaderDialog key={meal.id} ctx={ctx} meal={meal} petName={petName}
      close={() => setReadingId(undefined)} onOpenDining={() => {
        setReadingId(undefined);
        navigate('dining', { subTab: 'meals', date: meal.date, targetId: meal.id });
      }} />}
  </>;
}

export function CalendarView({
  ctx,
  dashboard,
  navigate,
  initialSubTab,
  navigationId,
  initialDate,
  refreshDashboard,
  petDisplayName,
}: ModuleRuntimeProps) {
  const petName = petDisplayName || '她';
  const initialToday = dashboard?.now.date || new Date().toISOString().slice(0, 10);
  const [subTab, setSubTab] = useState<CalendarSubTab>(() => (
    initialSubTab === 'wall' ? 'wall' : initialSubTab === 'yearbook' ? 'yearbook' : 'month'
  ));
  const [month, setMonth] = useState<string>(() => (initialDate || initialToday).slice(0, 7));
  const [selectedDate, setSelectedDate] = useState<string>(() => initialDate || initialToday);
  const [monthData, setMonthData] = useState<CalendarMonthPayload | null>(null);
  const [dayDetail, setDayDetail] = useState<CalendarDayDetailPayload | null>(null);
  const [loadingMonth, setLoadingMonth] = useState<boolean>(true);
  const [loadingDay, setLoadingDay] = useState<boolean>(false);
  const [syncingStatutory, setSyncingStatutory] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [notice, setNotice] = useState<string>('');
  const [quickTodo, setQuickTodo] = useState<string>('');

  /** 独立收起/展开月历块与当日详情块 */
  const [showGrid, setShowGrid] = useState<boolean>(() => {
    try {
      return ctx.memo?.get<boolean>(SHOW_GRID_MEMO, true) !== false;
    } catch {
      return true;
    }
  });
  const [showDetail, setShowDetail] = useState<boolean>(() => {
    try {
      return ctx.memo?.get<boolean>(SHOW_DETAIL_MEMO, true) !== false;
    } catch {
      return true;
    }
  });

  /** 详情内部 7 个分区的折叠状态覆盖表 */
  const [sectionOpenMap, setSectionOpenMap] = useState<Partial<Record<DetailSectionKey, boolean>>>({});

  /** 日历详情就地快速新建纪念卡片 */
  const [quickMilestoneOpen, setQuickMilestoneOpen] = useState<boolean>(false);
  const [msTitle, setMsTitle] = useState<string>('');
  const [msKind, setMsKind] = useState<MilestoneKind>('moment');
  const [msTheme, setMsTheme] = useState<MilestoneTheme>('rose');
  const [msNote, setMsNote] = useState<string>('');
  const [msRepeat, setMsRepeat] = useState<boolean>(false);
  const [msRemember, setMsRemember] = useState<boolean>(true);
  const [msCoverGalleryId, setMsCoverGalleryId] = useState<string>('');
  const [busyAction, setBusyAction] = useState<boolean>(false);

  /** 当日相册与纪念卡封面懒加载缓存 */
  const [galleryThumbs, setGalleryThumbs] = useState<Record<string, string>>({});
  const [lightbox, setLightbox] = useState<{
    galleryId?: string;
    url: string;
    title: string;
    subtitle?: string;
  } | null>(null);
  const [detailCardId, setDetailCardId] = useState<string | null>(null);
  const [readingTrip, setReadingTrip] = useState<OutingTrip | null>(null);

  /** 月度回忆册导出弹窗状态 */
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [exportFormat, setExportFormat] = useState<'html' | 'markdown'>('html');
  const [exportIncludeImages, setExportIncludeImages] = useState<boolean>(true);
  const [exportImageQuality, setExportImageQuality] = useState<'hd' | 'original'>('hd');
  const [exportProgress, setExportProgress] = useState<string>('');
  const [exporting, setExporting] = useState<boolean>(false);

  const handleExportMonthBook = async () => {
    setExporting(true);
    setExportProgress('正在整理当月手记与纪念墙…');
    setError('');
    try {
      const deferImages = exportFormat === 'html' && exportIncludeImages;
      const res = await ctx.invoke<MonthBookExportResult>('calendar_export_month_book', [
        month,
        exportFormat,
        {
          petName,
          includeImages: exportIncludeImages,
          maxImages: 0,
          deferImages,
        },
      ]);
      const finalContent = await bindBookImages(ctx, res, exportImageQuality, setExportProgress);

      const blob = new Blob([finalContent], { type: res.mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setExportOpen(false);
      setNotice(
        `已导出 ${res.month} 回忆册（${res.filename}）：含 ${res.stats.journalCount} 篇手记、${res.stats.milestoneCount} 张纪念卡、${res.stats.photoCount} 张照片（支持点击全屏放大与滚轮缩放）。`,
      );
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setExporting(false);
      setExportProgress('');
    }
  };

  useEffect(() => {
    if (initialSubTab === 'wall' || initialSubTab === 'month' || initialSubTab === 'yearbook') {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab, navigationId]);

  useEffect(() => {
    if (initialDate && /^\d{4}-\d{2}-\d{2}$/.test(initialDate)) {
      setSelectedDate(initialDate);
      setMonth(initialDate.slice(0, 7));
    }
  }, [initialDate, navigationId]);

  const toggleShowGrid = () => {
    setShowGrid((prev) => {
      const next = !prev;
      try {
        ctx.memo?.set(SHOW_GRID_MEMO, next);
      } catch {
        // 忽略
      }
      return next;
    });
  };

  const toggleShowDetail = () => {
    setShowDetail((prev) => {
      const next = !prev;
      try {
        ctx.memo?.set(SHOW_DETAIL_MEMO, next);
      } catch {
        // 忽略
      }
      return next;
    });
  };

  const monthReqRef = useRef(0);
  const dayReqRef = useRef(0);
  const thumbInflightRef = useRef<Set<string>>(new Set());

  useEscapeClose(Boolean(lightbox), () => setLightbox(null));
  useEscapeClose(exportOpen && !exporting, () => setExportOpen(false));

  const loadMonth = useCallback(async (targetMonth: string) => {
    const reqId = ++monthReqRef.current;
    setLoadingMonth(true);
    setError('');
    try {
      const res = await ctx.invoke<CalendarMonthPayload>('calendar_month', [targetMonth]);
      if (!ctx.signal.aborted && reqId === monthReqRef.current) setMonthData(res);
    } catch (err) {
      if (!ctx.signal.aborted && reqId === monthReqRef.current) setError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted && reqId === monthReqRef.current) setLoadingMonth(false);
    }
  }, [ctx]);

  const loadDay = useCallback(async (date: string) => {
    const reqId = ++dayReqRef.current;
    setLoadingDay(true);
    try {
      const res = await ctx.invoke<CalendarDayDetailPayload>('calendar_day', [date]);
      if (!ctx.signal.aborted && reqId === dayReqRef.current) setDayDetail(res);
    } catch (err) {
      if (!ctx.signal.aborted && reqId === dayReqRef.current) setError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted && reqId === dayReqRef.current) setLoadingDay(false);
    }
  }, [ctx]);

  useEffect(() => {
    void loadMonth(month);
  }, [month, loadMonth]);

  useEffect(() => {
    void loadDay(selectedDate);
  }, [selectedDate, loadDay]);

  const ensureGalleryThumb = useCallback(async (id: string) => {
    if (!id) return '';
    const cached = getThumbCache(id);
    if (cached) {
      setGalleryThumbs((prev) => (prev[id] ? prev : { ...prev, [id]: cached }));
      return cached;
    }
    if (thumbInflightRef.current.has(id)) return '';
    thumbInflightRef.current.add(id);
    try {
      const res = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_gallery_image', [id, 'thumb']);
      if (!ctx.signal.aborted && res?.ok && res.dataUrl) {
        setThumbCache(id, res.dataUrl);
        setGalleryThumbs((prev) => (prev[id] ? prev : { ...prev, [id]: res.dataUrl! }));
        return res.dataUrl;
      }
    } catch {
      // 忽略单张加载失败
    } finally {
      thumbInflightRef.current.delete(id);
    }
    return '';
  }, [ctx]);

  useEffect(() => {
    if (!dayDetail) return;
    const ids = new Set<string>();
    for (const g of dayDetail.gallery ?? []) ids.add(g.id);
    for (const c of dayDetail.milestones ?? []) {
      if (c.coverGalleryId) ids.add(c.coverGalleryId);
    }
    for (const id of ids) {
      void ensureGalleryThumb(id);
    }
  }, [dayDetail, ensureGalleryThumb]);

  /** 按周一为首列计算月初前置空格数。 */
  const leadingBlanks = useMemo(() => {
    const first = new Date(`${month}-01T12:00:00Z`);
    const day = first.getUTCDay();
    return day === 0 ? 6 : day - 1;
  }, [month]);

  const [yearNum, monthNum] = month.split('-').map(Number);

  const sectionDefaultOpen = useCallback((key: DetailSectionKey): boolean => {
    if (!dayDetail) return true;
    switch (key) {
      case 'weather':
        return Boolean(dayDetail.weather);
      case 'focus':
        return Boolean(dayDetail.focus);
      case 'neighborhood':
        return Boolean(dayDetail.neighborhood);
      case 'gallery':
        return (dayDetail.gallery?.length ?? 0) > 0;
      case 'milestones':
        return dayDetail.milestones.length > 0 || quickMilestoneOpen;
      case 'todos':
        return dayDetail.todos.length > 0;
      case 'actual':
        return dayDetail.actual.done.length > 0;
      case 'plan':
        return Boolean(dayDetail.plan && dayDetail.plan.items.length > 0);
      case 'journal':
        return dayDetail.journal.length > 0;
      case 'memories':
        return dayDetail.memories.length > 0;
      default:
        return true;
    }
  }, [dayDetail, quickMilestoneOpen]);

  const isSectionOpen = (key: DetailSectionKey): boolean => {
    if (key in sectionOpenMap) return Boolean(sectionOpenMap[key]);
    return sectionDefaultOpen(key);
  };

  const setAllSections = (open: boolean) => {
    setSectionOpenMap({
      weather: open,
      focus: open,
      neighborhood: open,
      outings: open,
      dining: open,
      gallery: open,
      milestones: open,
      todos: open,
      actual: open,
      plan: open,
      journal: open,
      memories: open,
    });
  };

  const handleSyncStatutory = async () => {
    setSyncingStatutory(true);
    setError('');
    setNotice('');
    try {
      const res = await ctx.invoke<{ year: number; count: number }>('calendar_refresh_statutory', [yearNum]);
      setNotice(`已同步 ${res.year} 年法定放假与调休安排（共 ${res.count} 天标记）。`);
      await Promise.all([loadMonth(month), loadDay(selectedDate)]);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSyncingStatutory(false);
    }
  };

  const handleQuickAddTodo = async (e: FormEvent) => {
    e.preventDefault();
    if (!quickTodo.trim()) return;
    setNotice('');
    setError('');
    try {
      await ctx.invoke('todos_add', [{
        track: 'personal',
        text: quickTodo.trim(),
        dueDate: selectedDate,
        shareWithCompanion: true,
      }]);
      setQuickTodo('');
      setNotice(`已为 ${selectedDate} 添加一条待办。`);
      await Promise.all([loadDay(selectedDate), loadMonth(month)]);
    } catch (err) {
      setError(toErrorMessage(err));
    }
  };

  const handleRequestPlan = async () => {
    setNotice('');
    setError('');
    setBusyAction(true);
    try {
      const res = await ctx.invoke<{ dayType: string; delivered: boolean }>('life_request_plan', [selectedDate]);
      if (res.delivered) {
        setNotice(`已向${petName}发出 ${selectedDate} 规划邀请（推荐日型：${res.dayType}），她想好后会自动写回。`);
      } else {
        setError(`未能送达 ${selectedDate} 规划邀请（宿主未确认投递），请检查实例是否在线后重试。`);
      }
      await Promise.all([loadDay(selectedDate), loadMonth(month)]);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateQuickMilestone = async (e: FormEvent) => {
    e.preventDefault();
    if (!msTitle.trim()) return;
    setBusyAction(true);
    setError('');
    setNotice('');
    try {
      await ctx.invoke('milestones_save', [{
        date: selectedDate,
        title: msTitle.trim(),
        kind: msKind,
        repeatYearly: msRepeat,
        theme: msTheme,
        userNote: msNote.trim(),
        remember: msRemember,
        ...(msCoverGalleryId ? { coverGalleryId: msCoverGalleryId } : {}),
      }]);
      setMsTitle('');
      setMsNote('');
      setMsCoverGalleryId('');
      setQuickMilestoneOpen(false);
      setNotice(`已为 ${selectedDate} 珍藏一张纪念卡片。`);
      await Promise.all([loadDay(selectedDate), loadMonth(month), refreshDashboard()]);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleInviteMilestone = async (opts: { cardId?: string; title?: string }) => {
    setBusyAction(true);
    setError('');
    setNotice('');
    try {
      const res = await ctx.invoke<{ delivered: boolean }>('milestones_invite', [{
        date: selectedDate,
        ...opts,
      }]);
      if (res.delivered) {
        setNotice(
          opts.cardId
            ? `已邀请${petName}为「${opts.title || '这张纪念卡'}」写下她的寄语。`
            : `已邀请${petName}为 ${selectedDate} 写一张纪念卡片。`,
        );
      } else {
        setError(`邀请未能送达${petName}（宿主未确认投递），请检查实例状态后重试。`);
      }
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setBusyAction(false);
    }
  };

  const layoutClass = showGrid && showDetail ? 'cw-cal-layout' : 'cw-cal-layout is-single';

  return (
    <div className="cw-stack-sm">
      {/* 顶栏子页签 + 独立收起/展开开关 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div className="cw-subtabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'month'}
            className={`cw-subtab${subTab === 'month' ? ' is-active' : ''}`}
            onClick={() => setSubTab('month')}
          >
            <CalendarDays size={14} /> 时光月历
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'wall'}
            className={`cw-subtab${subTab === 'wall' ? ' is-active' : ''}`}
            onClick={() => setSubTab('wall')}
          >
            <CalendarHeart size={14} /> 纪念墙
            {(monthData?.upcomingMilestones?.length ?? 0) > 0 && (
              <span
                className="cw-chip-count"
                title="近 30 天内到来（含今天）的纪念日数量"
              >
                {monthData?.upcomingMilestones.length}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'yearbook'}
            className={`cw-subtab${subTab === 'yearbook' ? ' is-active' : ''}`}
            onClick={() => setSubTab('yearbook')}
          >
            <BookOpen size={14} /> 时光年鉴
          </button>
        </div>

        {subTab === 'month' && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="cw-btn is-sm"
              title={`将 ${month} 的手记、纪念卡片与精选照片打包导出`}
              onClick={() => setExportOpen(true)}
            >
              <Download size={13} /> 导出本月回忆册
            </button>
            <button
              type="button"
              className={`cw-btn is-sm${showGrid ? '' : ' is-primary'}`}
              onClick={toggleShowGrid}
            >
              {showGrid ? <EyeOff size={13} /> : <Eye size={13} />}
              {showGrid ? '收起月历块' : '展开月历块'}
            </button>
            <button
              type="button"
              className={`cw-btn is-sm${showDetail ? '' : ' is-primary'}`}
              onClick={toggleShowDetail}
            >
              {showDetail ? <EyeOff size={13} /> : <Eye size={13} />}
              {showDetail ? '收起当日详情' : '展开当日详情'}
            </button>
          </div>
        )}
      </div>

      {error && <div className="cw-banner is-error">{error}</div>}
      {notice && <div className="cw-banner">{notice}</div>}

      {/* 子页签 2：纪念墙 / 子页签 3：时光年鉴 */}
      {subTab === 'yearbook' ? (
        <YearBookPanel ctx={ctx} petName={petName} neighborhoodEnabled={dashboard?.builtins?.neighborhood === true} />
      ) : subTab === 'wall' ? (
        <MilestoneWall
          ctx={ctx}
          petName={petName}
          defaultDate={selectedDate}
          onJumpDate={(date) => {
            setSelectedDate(date);
            setMonth(date.slice(0, 7));
            setSubTab('month');
            setShowDetail(true);
          }}
          onChanged={() => {
            void Promise.all([loadMonth(month), loadDay(selectedDate), refreshDashboard()]);
          }}
        />
      ) : !showGrid && !showDetail ? (
        <div className="cw-empty">
          月历块和当日详情块都收起来啦；点右上角的按钮就能随时展开任意一块。
        </div>
      ) : (
        <div className={layoutClass}>
          {/* 左侧月历网格 */}
          {showGrid && (
            <section className="cw-card cw-stack-sm">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="cw-icon-btn"
                    title="上个月"
                    onClick={() => setMonth((m) => shiftMonth(m, -1))}
                  >
                    <ChevronLeft size={15} />
                  </button>
                  <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600, minWidth: 112, textAlign: 'center' }}>
                    {yearNum} 年 {monthNum} 月
                  </h3>
                  <button
                    type="button"
                    className="cw-icon-btn"
                    title="下个月"
                    onClick={() => setMonth((m) => shiftMonth(m, 1))}
                  >
                    <ChevronRight size={15} />
                  </button>
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    onClick={() => {
                      const t = monthData?.today || initialToday;
                      setMonth(t.slice(0, 7));
                      setSelectedDate(t);
                    }}
                  >
                    回到今天
                  </button>
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    disabled={syncingStatutory}
                    onClick={() => void handleSyncStatutory()}
                    title={`联网同步 ${yearNum} 年国务院法定放假与调休数据`}
                  >
                    <RefreshCw size={12} /> {syncingStatutory ? '同步中…' : '同步休班'}
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--cw-ink-3)' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span className="cw-cal-badge is-off">休</span> 放假
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span className="cw-cal-badge is-work">班</span> 调休
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span className="cw-cal-dot" style={{ background: 'var(--cw-sage)' }} /> 实录
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span className="cw-cal-dot" style={{ background: 'var(--cw-plum)' }} /> 记忆
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span className="cw-cal-dot" style={{ background: 'var(--cw-amber)' }} /> 手记
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span className="cw-cal-dot" style={{ background: 'var(--cw-rose)' }} /> 待办/纪念
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span className="cw-cal-dot" style={{ background: 'var(--cw-accent)' }} /> 相册
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Compass size={12} style={{ color: 'var(--cw-sage)' }} /> 漫游
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <UtensilsCrossed size={12} style={{ color: 'var(--cw-amber)' }} /> 食记
                  </span>
                  {dashboard?.builtins?.neighborhood === true && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Users size={12} style={{ color: 'var(--cw-accent)' }} /> 邻里
                    </span>
                  )}
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Timer size={12} style={{ color: 'var(--cw-accent)' }} /> 专注
                  </span>
                </div>
              </div>

              <div className="cw-cal-weekdays">
                {WEEKDAYS_MON.map((w) => (
                  <div key={w}>周{w}</div>
                ))}
              </div>

              {loadingMonth && !monthData ? (
                <div className="cw-empty">正在铺开时光月历…</div>
              ) : (
                <div className="cw-cal-grid">
                  {Array.from({ length: leadingBlanks }).map((_, i) => (
                    <div key={`blank-${i}`} className="cw-cal-cell is-empty" />
                  ))}
                  {(monthData?.days ?? []).map((cell) => {
                    const isToday = cell.date === monthData?.today;
                    const isSelected = cell.date === selectedDate;
                    const dayNum = Number(cell.date.slice(8, 10));
                    const emoColor = cell.dominantEmotion ? EMO_COLOR[cell.dominantEmotion] : undefined;
                    const subText = cell.milestoneLabel || cell.specialLabel || cell.holidayName || cell.solarTerm || cell.lunarShort;
                    const subTone =
                      cell.milestoneLabel || cell.specialLabel
                        ? 'var(--cw-rose)'
                        : cell.holidayName
                          ? 'var(--cw-accent-strong)'
                          : cell.solarTerm
                            ? 'var(--cw-sage)'
                            : 'var(--cw-ink-3)';

                    return (
                      <button
                        key={cell.date}
                        type="button"
                        className={`cw-cal-cell${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}`}
                        onClick={() => {
                          setSelectedDate(cell.date);
                          if (!showDetail) setShowDetail(true);
                        }}
                      >
                        <div className="cw-cal-cell-top">
                          <span className="cw-cal-daynum">{dayNum}</span>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            {cell.weather && (
                              <span
                                className="cw-cal-weather-mini"
                                title={`${cell.weather.city} ${cell.weather.text} ${cell.weather.minTemp}~${cell.weather.maxTemp}℃${cell.weather.isForecast ? '（预报）' : ''}`}
                              >
                                <WeatherGlyph code={cell.weather.code} size={11} />
                              </span>
                            )}
                            {cell.statutoryType && (
                              <span
                                className={`cw-cal-badge ${cell.statutoryType === 'off' ? 'is-off' : 'is-work'}`}
                                title={cell.statutoryName || (cell.statutoryType === 'off' ? '法定放假' : '调休补班')}
                              >
                                {cell.statutoryType === 'off' ? '休' : '班'}
                              </span>
                            )}
                          </div>
                        </div>

                        {subText && (
                          <div
                            className="cw-cal-sublabel"
                            style={{ color: subTone }}
                            title={
                              [cell.milestoneLabel, cell.specialLabel, cell.holidayName, cell.solarTerm, cell.lunarFull]
                                .filter(Boolean)
                                .join(' · ')
                            }
                          >
                            {subText}
                          </div>
                        )}

                        {cell.dayTypeName && (
                          <div className="cw-cal-daytype" title={cell.dayTypeName}>
                            {cell.dayTypeName}
                          </div>
                        )}

                        <div className="cw-cal-dots">
                          {!!cell.outingCount && (
                            <span title={`漫游 ×${cell.outingCount} · ${cell.outingPlaces?.join('、') || ''}`}
                              aria-label={`漫游 ×${cell.outingCount}`} style={{ display: 'inline-flex', color: 'var(--cw-sage)' }}>
                              <Compass size={13} />
                            </span>
                          )}
                          <DiningMark cell={cell} />
                          <NeighborhoodDayMark cell={cell} />
                          {cell.focusMinutes !== undefined && <span title={`专注 ${cell.focusMinutes} 分钟`}
                            aria-label={`专注 ${cell.focusMinutes} 分钟`} style={{ color: 'var(--cw-accent)' }}>⏱</span>}
                          {cell.actualCount > 0 && (
                            <span
                              className="cw-cal-dot"
                              style={{ background: 'var(--cw-sage)' }}
                              title={`实录 ${cell.actualCount} 条`}
                            />
                          )}
                          {cell.memoryCount > 0 && (
                            <span
                              className="cw-cal-dot"
                              style={{ background: emoColor || 'var(--cw-plum)' }}
                              title={`记忆 ${cell.memoryCount} 条${cell.dominantEmotion ? `（${cell.dominantEmotion}）` : ''}`}
                            />
                          )}
                          {cell.journalCount > 0 && (
                            <span
                              className="cw-cal-dot"
                              style={{ background: 'var(--cw-amber)' }}
                              title={`手记 ${cell.journalCount} 篇`}
                            />
                          )}
                          {(cell.todoDueCount > 0 || cell.milestoneCount > 0) && (
                            <span
                              className="cw-cal-dot"
                              style={{ background: 'var(--cw-rose)' }}
                              title={`${cell.milestoneCount > 0 ? `纪念卡片 ${cell.milestoneCount} 张 ` : ''}${cell.todoDueCount > 0 ? `到期待办 ${cell.todoDueCount} 条` : ''}`}
                            />
                          )}
                          {(cell.galleryCount ?? 0) > 0 && (
                            <span
                              className="cw-cal-dot"
                              style={{ background: 'var(--cw-accent)' }}
                              title={`当日相册 ${cell.galleryCount} 张`}
                            />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 右侧「那一天」全景详情栏 */}
          {showDetail && (
            <aside className="cw-cal-detail">
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 15.5 }}>{formatFriendlyDay(selectedDate)}</div>
                  <div className="cw-time">
                    {selectedDate}
                    {dayDetail?.lunarFull ? ` · 农历${dayDetail.lunarFull}` : ''}
                    {dayDetail?.solarTerm ? ` · ${dayDetail.solarTerm}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    disabled={busyAction}
                    onClick={() => void handleRequestPlan()}
                    title={`让${petName}重新规划这一天`}
                  >
                    <Wand2 size={13} /> 规划
                  </button>
                  <button
                    type="button"
                    className="cw-btn is-sm"
                    onClick={() => navigate('schedule', { date: selectedDate })}
                  >
                    去日程
                  </button>
                </div>
              </div>

              {/* 节日 / 法定休班 / 自动纪念日标签 */}
              {dayDetail && (dayDetail.specialLabel || dayDetail.holidayName || dayDetail.statutoryType) && (
                <div className="cw-chips">
                  {dayDetail.statutoryType && (
                    <span className={`cw-pill ${dayDetail.statutoryType === 'off' ? 'tone-ok' : 'tone-warn'}`}>
                      {dayDetail.statutoryType === 'off' ? '休' : '班'} · {dayDetail.statutoryName || (dayDetail.statutoryType === 'off' ? '法定假日' : '调休补班')}
                    </span>
                  )}
                  {dayDetail.specialLabel && <span className="cw-pill tone-danger">{dayDetail.specialLabel}</span>}
                  {dayDetail.holidayName && <span className="cw-pill tone-accent">{dayDetail.holidayName}</span>}
                </div>
              )}

              {/* 一键展开 / 收起所有分区 */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 11.5, color: 'var(--cw-ink-3)' }}>点击各小节标题可单独折叠</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setAllSections(true)}>
                    全部展开
                  </button>
                  <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setAllSections(false)}>
                    全部收起
                  </button>
                </div>
              </div>

              {loadingDay && !dayDetail ? (
                <div className="cw-empty" style={{ padding: '28px 12px' }}>正在翻开这一天…</div>
              ) : dayDetail && (
                <>
                  {/* 快速给这一天加待办 */}
                  <form onSubmit={(e) => void handleQuickAddTodo(e)} style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      className="cw-input"
                      placeholder={`给 ${selectedDate.slice(5)} 记一条待办…`}
                      value={quickTodo}
                      onChange={(e) => setQuickTodo(e.target.value)}
                    />
                    <button type="submit" className="cw-btn is-sm is-primary" disabled={!quickTodo.trim()}>
                      <Plus size={13} />
                    </button>
                  </form>

                  {/* 1. 今日天气与变化 */}
                  <CollapsibleSection
                    compact
                    title={dayDetail.weather?.isForecast ? '明日天气预报' : '当日天气与变化'}
                    icon={<WeatherGlyph code={dayDetail.weather?.dominantCode ?? 2} size={13} />}
                    count={
                      dayDetail.weather
                        ? `${dayDetail.weather.dominantText} ${dayDetail.weather.minTemp}~${dayDetail.weather.maxTemp}℃`
                        : '无记录'
                    }
                    open={isSectionOpen('weather')}
                    onToggle={(next) => setSectionOpenMap((prev) => ({ ...prev, weather: next }))}
                  >
                    {!dayDetail.weather ? (
                      <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>
                        这一天没有留存天气记录（在配置中心开启天气并填好城市后会自动按天归档）。
                      </div>
                    ) : (
                      <div className="cw-stack-sm" style={{ gap: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, fontSize: 13 }}>
                          <span>
                            <b>{dayDetail.weather.city}</b> · {dayDetail.weather.dominantText}
                            {dayDetail.weather.latestTemp !== undefined && !dayDetail.weather.isForecast
                              ? `（最新 ${dayDetail.weather.latestTemp}℃）`
                              : ''}
                          </span>
                          <span className="cw-pill tone-accent">
                            {dayDetail.weather.minTemp}℃ ~ {dayDetail.weather.maxTemp}℃
                            {typeof dayDetail.weather.precipProb === 'number' ? ` · 降水 ${dayDetail.weather.precipProb}%` : ''}
                          </span>
                        </div>
                        {dayDetail.weather.changes.length > 0 && (
                          <div className="cw-weather-timeline">
                            {dayDetail.weather.changes.map((pt, i) => (
                              <span key={`${pt.hm}-${i}`} className="cw-weather-node">
                                <span className="cw-time">{pt.hm}</span>
                                <WeatherGlyph code={pt.code} size={11} />
                                <span>{pt.text} {pt.temp}℃</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </CollapsibleSection>

                  {dayDetail.focus && (
                    <CollapsibleSection
                      compact
                      title="一起专注"
                      icon={<Timer size={13} />}
                      actions={
                        <span className="cw-pill tone-accent">
                          {dayDetail.focus.totalMinutes} 分钟 · 完成 {dayDetail.focus.sessions.filter(s => s.completed).length} 轮
                        </span>
                      }
                      open={isSectionOpen('focus')}
                      onToggle={(next) => setSectionOpenMap((prev) => ({ ...prev, focus: next }))}
                    >
                      <div className="cw-stack-sm" style={{ gap: 6 }}>
                        {dayDetail.focus.sessions.map((s) => (
                          <div
                            key={s.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              padding: '8px 10px',
                              borderRadius: 'var(--cw-radius-sm)',
                              background: 'var(--cw-surface-muted)',
                              border: '1px solid var(--cw-border)',
                              fontSize: 13,
                            }}
                          >
                            <span style={{ fontWeight: 500, minWidth: 0, overflowWrap: 'anywhere' }}>{s.taskTitle}</span>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                              <span className="cw-pill">{s.actualMinutes} 分钟</span>
                              {!s.completed && <span className="cw-pill tone-warn">未完成</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </CollapsibleSection>
                  )}

                  {!!dayDetail.outings?.length && (
                    <CollapsibleSection compact title="当日漫游" icon={<Compass size={13} />}
                      count={dayDetail.outings.length} open={isSectionOpen('outings')}
                      onToggle={(next) => setSectionOpenMap((prev) => ({ ...prev, outings: next }))}>
                      <div className="cw-outing cw-stack-sm">
                        {dayDetail.outings.map((trip) => (
                          <button key={trip.id} type="button" className="cw-card cw-stack-sm cw-outing-link cw-outing-paper"
                            onClick={() => setReadingTrip(trip)}>
                            <span className="cw-outing-row"><strong>{trip.placeName}</strong>翻看手账 →</span>
                            <TripMeta trip={trip} />
                            <GiftTags trip={trip} />
                            <span className="cw-outing-quote">{trip.postcard}</span>
                          </button>
                        ))}
                      </div>
                    </CollapsibleSection>
                  )}

                  <DayMealsSection key={selectedDate} ctx={ctx} petName={petName} navigate={navigate}
                    meals={dayDetail.meals} open={isSectionOpen('dining')}
                    onToggle={(next) => setSectionOpenMap((prev) => ({ ...prev, dining: next }))} />

                  {dashboard?.builtins?.neighborhood === true && (
                    <DayNeighborhoodSection
                      key={`nb-${selectedDate}`}
                      ctx={ctx}
                      navigate={navigate}
                      petName={petName}
                      neighborhood={dayDetail.neighborhood}
                      builtins={dashboard?.builtins}
                      open={isSectionOpen('neighborhood')}
                      onToggle={(next) => setSectionOpenMap((prev) => ({ ...prev, neighborhood: next }))}
                      onChanged={() => {
                        void loadMonth(month);
                        void loadDay(selectedDate);
                      }}
                    />
                  )}

                  {/* 1.5 当日相册照片 */}
                  {(dayDetail.gallery?.length ?? 0) > 0 && (
                    <CollapsibleSection
                      compact
                      title="当日相册"
                      icon={<Camera size={13} />}
                      count={dayDetail.gallery?.length ?? 0}
                      open={isSectionOpen('gallery')}
                      onToggle={(next) => setSectionOpenMap((prev) => ({ ...prev, gallery: next }))}
                      actions={dashboard?.builtins?.imggen ? (
                        <button
                          type="button"
                          className="cw-btn is-sm is-ghost"
                          onClick={() => navigate('imggen', { subTab: 'gallery' })}
                        >
                          去相册
                        </button>
                      ) : undefined}
                    >
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: 8 }}>
                        {(dayDetail.gallery ?? []).map((item: CalendarGalleryItem) => {
                          const url = galleryThumbs[item.id] || '';
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={async () => {
                                const cachedFull = getFullImageCache(item.id)?.dataUrl;
                                const initialUrl = cachedFull || url || await ensureGalleryThumb(item.id);
                                if (initialUrl) {
                                  setLightbox({
                                    galleryId: item.id,
                                    url: initialUrl,
                                    title: `${item.filename} · ${item.profileName}`,
                                    subtitle: item.prompt,
                                  });
                                }
                                if (!cachedFull) {
                                  const full = await fetchFullGalleryImage(ctx, item.id);
                                  if (!ctx.signal.aborted && full?.dataUrl) {
                                    setLightbox((cur) => (cur?.galleryId === item.id ? { ...cur, url: full.dataUrl } : cur));
                                  }
                                }
                              }}
                              title={item.prompt}
                              style={{
                                padding: 0,
                                border: '1px solid var(--cw-border)',
                                borderRadius: 'var(--cw-radius-sm)',
                                overflow: 'hidden',
                                background: 'var(--cw-surface-muted)',
                                cursor: 'pointer',
                                aspectRatio: '1 / 1',
                                position: 'relative',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              {url ? (
                                <img
                                  src={url}
                                  alt={item.prompt}
                                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                                />
                              ) : (
                                <ImageIcon size={20} style={{ color: 'var(--cw-ink-3)' }} />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </CollapsibleSection>
                  )}

                  {/* 2. 纪念卡片 */}
                  <CollapsibleSection
                    compact
                    title="纪念卡片"
                    icon={<CalendarHeart size={13} />}
                    count={dayDetail.milestones.length}
                    open={isSectionOpen('milestones')}
                    onToggle={(next) => setSectionOpenMap((prev) => ({ ...prev, milestones: next }))}
                    actions={(
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          className="cw-btn is-sm is-ghost"
                          onClick={() => {
                            setQuickMilestoneOpen((v) => !v);
                            setSectionOpenMap((prev) => ({ ...prev, milestones: true }));
                          }}
                        >
                          <Plus size={12} /> 写一张
                        </button>
                        <button
                          type="button"
                          className="cw-btn is-sm is-ghost"
                          disabled={busyAction}
                          onClick={() => void handleInviteMilestone({})}
                          title={`邀请${petName}为这一天写一张纪念卡片`}
                        >
                          <Send size={12} /> 邀请她写
                        </button>
                      </div>
                    )}
                  >
                    {quickMilestoneOpen && (
                      <form
                        onSubmit={(e) => void handleCreateQuickMilestone(e)}
                        className="cw-stack-sm"
                        style={{
                          padding: 10,
                          borderRadius: 'var(--cw-radius-sm)',
                          background: 'var(--cw-surface-muted)',
                          border: '1px solid var(--cw-border)',
                          marginBottom: 8,
                        }}
                      >
                        <input
                          type="text"
                          className="cw-input"
                          placeholder="纪念卡片标题，例如：一起熬夜打磨工作台…"
                          value={msTitle}
                          onChange={(e) => setMsTitle(e.target.value)}
                          required
                        />
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <select
                            className="cw-select"
                            style={{ flex: 1, minWidth: 110 }}
                            value={msKind}
                            onChange={(e) => {
                              const k = e.target.value as MilestoneKind;
                              setMsKind(k);
                              setMsRepeat(k === 'anniversary');
                            }}
                          >
                            <option value="moment">纪念卡片</option>
                            <option value="anniversary">每年纪念日</option>
                            <option value="countdown">倒数日</option>
                          </select>
                          <select
                            className="cw-select"
                            style={{ flex: 1, minWidth: 100 }}
                            value={msTheme}
                            onChange={(e) => setMsTheme(e.target.value as MilestoneTheme)}
                          >
                            <option value="rose">玫瑰火漆</option>
                            <option value="amber">琥珀暖灯</option>
                            <option value="sage">青苔手账</option>
                            <option value="plum">丁香夜读</option>
                          </select>
                        </div>
                        <textarea
                          className="cw-textarea"
                          rows={2}
                          placeholder="写下你的寄语（可选）…"
                          value={msNote}
                          onChange={(e) => setMsNote(e.target.value)}
                        />
                        {(dayDetail.gallery?.length ?? 0) > 0 && (
                          <div className="cw-stack-sm" style={{ gap: 4 }}>
                            <div style={{ fontSize: 11.5, color: 'var(--cw-ink-3)' }}>
                              可选封面图（点击当日相册照片）：
                              {msCoverGalleryId && (
                                <button
                                  type="button"
                                  className="cw-link-btn"
                                  style={{ marginLeft: 8, fontSize: 11.5 }}
                                  onClick={() => setMsCoverGalleryId('')}
                                >
                                  取消封面
                                </button>
                              )}
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {(dayDetail.gallery ?? []).slice(0, 8).map((g) => {
                                const thumb = galleryThumbs[g.id];
                                const active = msCoverGalleryId === g.id;
                                return (
                                  <button
                                    key={g.id}
                                    type="button"
                                    onClick={() => setMsCoverGalleryId(active ? '' : g.id)}
                                    title={g.prompt}
                                    style={{
                                      width: 46,
                                      height: 46,
                                      padding: 0,
                                      borderRadius: 6,
                                      overflow: 'hidden',
                                      cursor: 'pointer',
                                      border: active ? '2px solid var(--cw-accent)' : '1px solid var(--cw-border)',
                                      background: 'var(--cw-surface)',
                                    }}
                                  >
                                    {thumb ? (
                                      <img src={thumb} alt={g.filename} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                    ) : (
                                      <ImageIcon size={14} />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', gap: 10, fontSize: 12, color: 'var(--cw-ink-2)' }}>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                              <input type="checkbox" checked={msRepeat} onChange={(e) => setMsRepeat(e.target.checked)} />
                              每年循环
                            </label>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                              <input type="checkbox" checked={msRemember} onChange={(e) => setMsRemember(e.target.checked)} />
                              记入记忆
                            </label>
                          </div>
                          <button type="submit" className="cw-btn is-sm is-primary" disabled={busyAction || !msTitle.trim()}>
                            保存卡片
                          </button>
                        </div>
                      </form>
                    )}

                    {dayDetail.milestones.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>这一天还没有纪念卡片。</div>
                    ) : (
                      <div className="cw-stack-sm" style={{ gap: 8 }}>
                        {dayDetail.milestones.map((card) => {
                          const notes = collectMilestoneNotes(card);
                          const hasCompanionNote = notes.some((n) => n.author === 'companion');
                          const previewNotes = notes.length > 2 ? [notes[0], notes[notes.length - 1]] : notes;
                          return (
                            <div key={card.id} className={`cw-milestone-card is-compact tone-${card.theme}`}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <b style={{ fontSize: 13.5 }}>{card.occurrenceLabel || card.title}</b>
                                <div style={{ display: 'flex', gap: 4 }}>
                                  <button
                                    type="button"
                                    className="cw-btn is-sm is-ghost"
                                    onClick={() => setDetailCardId(card.id)}
                                    title="打开完整时光册"
                                  >
                                    <BookOpen size={11} /> 时光册{notes.length > 0 ? `(${notes.length})` : ''}
                                  </button>
                                  <button
                                    type="button"
                                    className="cw-btn is-sm is-ghost"
                                    disabled={busyAction}
                                    onClick={() => void handleInviteMilestone({ cardId: card.id, title: card.title })}
                                  >
                                    <Send size={11} /> {hasCompanionNote ? '请她续写' : '请她补一句'}
                                  </button>
                                </div>
                              </div>
                              {card.coverGalleryId && galleryThumbs[card.coverGalleryId] && (
                                <div
                                  style={{
                                    marginTop: 6,
                                    borderRadius: 8,
                                    overflow: 'hidden',
                                    maxHeight: 160,
                                    cursor: 'pointer',
                                    border: '1px solid var(--cw-border)',
                                  }}
                                  onClick={() => setDetailCardId(card.id)}
                                  title="点开时光画册查看大图与全部寄语"
                                >
                                  <img
                                    src={galleryThumbs[card.coverGalleryId]}
                                    alt={card.title}
                                    style={{ width: '100%', maxHeight: 160, objectFit: 'cover', display: 'block' }}
                                  />
                                </div>
                              )}
                              {previewNotes.map((n, idx) => (
                                <div key={n.key} className="cw-stack-sm" style={{ gap: 6 }}>
                                  <div className={`cw-milestone-note${n.author === 'companion' ? ' is-companion' : ''}`}>
                                    <div className="cw-milestone-note-label">
                                      {n.author === 'companion' ? (
                                        <>
                                          <Sparkles size={10} /> {petName}的寄语{n.mood ? ` · ${n.mood}` : ''}
                                        </>
                                      ) : (
                                        <>
                                          <Heart size={10} /> 你的寄语
                                        </>
                                      )}
                                      {n.dateLabel && <span style={{ fontWeight: 400, opacity: 0.72 }}>{n.dateLabel}</span>}
                                    </div>
                                    <CollapsibleMilestoneText text={n.text} compact />
                                  </div>
                                  {notes.length > 2 && idx === 0 && (
                                    <button
                                      type="button"
                                      className="cw-milestone-more-btn"
                                      onClick={() => setDetailCardId(card.id)}
                                    >
                                      还有 {notes.length - 2} 条寄语 · 点开时光册查看全部
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CollapsibleSection>

                  {/* 3. 当日待办与约定 */}
                  <CollapsibleSection
                    compact
                    title="当日待办与约定"
                    icon={<CheckCircle2 size={13} />}
                    count={dayDetail.todos.length}
                    open={isSectionOpen('todos')}
                    onToggle={(next) => setSectionOpenMap((prev) => ({ ...prev, todos: next }))}
                  >
                    {dayDetail.todos.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>这一天没有到期待办或约定。</div>
                    ) : (
                      <div className="cw-stack-sm" style={{ gap: 6 }}>
                        {dayDetail.todos.map((t) => (
                          <div
                            key={t.id}
                            style={{
                              padding: '8px 10px',
                              borderRadius: 'var(--cw-radius-sm)',
                              background: 'var(--cw-surface-muted)',
                              border: '1px solid var(--cw-border)',
                              fontSize: 13,
                            }}
                          >
                            <span className="cw-pill tone-accent" style={{ marginRight: 6 }}>
                              {t.track === 'promise' ? '约定' : t.track === 'whisper' ? '小事' : '待办'}
                            </span>
                            <span style={{ textDecoration: t.status === 'done' ? 'line-through' : undefined }}>
                              {t.text}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </CollapsibleSection>

                  {/* 4. 真实发生过 */}
                  <CollapsibleSection
                    compact
                    title="真实发生过"
                    icon={<CalendarDays size={13} />}
                    count={dayDetail.actual.done.length}
                    open={isSectionOpen('actual')}
                    onToggle={(next) => setSectionOpenMap((prev) => ({ ...prev, actual: next }))}
                  >
                    {dayDetail.actual.done.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>这一天没有记录实录。</div>
                    ) : (
                      <div className="cw-stack-sm" style={{ gap: 6 }}>
                        {dayDetail.actual.done.map((a) => (
                          <div
                            key={a.id}
                            style={{
                              padding: '8px 10px',
                              borderRadius: 'var(--cw-radius-sm)',
                              background: 'var(--cw-surface-muted)',
                              border: '1px solid var(--cw-border)',
                              fontSize: 13,
                            }}
                          >
                            <span className="cw-time" style={{ marginRight: 7 }}>{a.hm}</span>
                            <b>{a.activity}</b>
                            {a.note && <div style={{ color: 'var(--cw-ink-2)', marginTop: 2 }}>{a.note}</div>}
                          </div>
                        ))}
                      </div>
                    )}
                  </CollapsibleSection>

                  {/* 5. 当日计划 */}
                  <CollapsibleSection
                    compact
                    title={`当日计划${dayDetail.plan ? `（${dayDetail.plan.dayType.name}）` : ''}`}
                    icon={<Sparkles size={13} />}
                    count={dayDetail.plan?.items.length ?? 0}
                    open={isSectionOpen('plan')}
                    onToggle={(next) => setSectionOpenMap((prev) => ({ ...prev, plan: next }))}
                  >
                    {!dayDetail.plan || dayDetail.plan.items.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>这一天还没有分段日程。</div>
                    ) : (
                      <div className="cw-stack-sm" style={{ gap: 5 }}>
                        {dayDetail.plan.items.map((it, i) => (
                          <div key={i} style={{ fontSize: 12.5, color: 'var(--cw-ink-2)' }}>
                            <span className="cw-time" style={{ marginRight: 6 }}>{it.start}–{it.end}</span>
                            <b>{it.activity}</b>
                            {it.location ? ` · ${it.location}` : ''}
                          </div>
                        ))}
                      </div>
                    )}
                  </CollapsibleSection>

                  {/* 6. 当日生活手记 */}
                  <CollapsibleSection
                    compact
                    title="当日生活手记"
                    icon={<BookOpen size={13} />}
                    count={dayDetail.journal.length}
                    open={isSectionOpen('journal')}
                    onToggle={(next) => setSectionOpenMap((prev) => ({ ...prev, journal: next }))}
                  >
                    {dayDetail.journal.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>这一天没有写生活手记。</div>
                    ) : (
                      <div className="cw-stack-sm" style={{ gap: 6 }}>
                        {dayDetail.journal.map((j, idx) => (
                          <div
                            key={idx}
                            style={{
                              padding: '10px 12px',
                              borderRadius: 'var(--cw-radius-sm)',
                              background: 'var(--cw-surface-muted)',
                              border: '1px solid var(--cw-border)',
                            }}
                          >
                            <div className="cw-time" style={{ marginBottom: 4 }}>
                              {formatLocalClock(j.ts)} · {j.kind}
                            </div>
                            <p className="cw-prose" style={{ fontSize: 13 }}>{j.text}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </CollapsibleSection>

                  {/* 7. 当日记忆 */}
                  <CollapsibleSection
                    compact
                    title="当日记忆"
                    icon={<Sparkles size={13} />}
                    count={dayDetail.memories.length}
                    open={isSectionOpen('memories')}
                    onToggle={(next) => setSectionOpenMap((prev) => ({ ...prev, memories: next }))}
                  >
                    {dayDetail.memories.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>这一天没有写入长期记忆。</div>
                    ) : (
                      <div className="cw-stack-sm" style={{ gap: 8 }}>
                        {dayDetail.memories.map((mem) => (
                          <MemoryCard key={mem.id} record={mem} compact />
                        ))}
                      </div>
                    )}
                  </CollapsibleSection>
                </>
              )}
            </aside>
          )}
        </div>
      )}

      {detailCardId && dayDetail && (() => {
        const activeCard = dayDetail.milestones.find((c) => c.id === detailCardId);
        if (!activeCard) return null;
        return (
          <MilestoneDetailModal
            card={activeCard}
            coverUrl={activeCard.coverGalleryId ? galleryThumbs[activeCard.coverGalleryId] : undefined}
            ctx={ctx}
            petName={petName}
            busy={busyAction}
            onClose={() => setDetailCardId(null)}
            onAppendUserNote={async (cardId, text) => {
              await ctx.invoke('milestones_append_note', [{ id: cardId, text }]);
              setNotice('已追加一条新寄语（原寄语完整保留）。');
              await loadDay(selectedDate);
            }}
            onInviteCompanion={async (c) => {
              await handleInviteMilestone({ cardId: c.id, title: c.title });
            }}
            onUpdateEntry={async (cardId, entryId, text) => {
              await ctx.invoke('milestones_entry_update', [{ cardId, entryId, text }]);
              await loadDay(selectedDate);
            }}
            onDeleteEntry={async (cardId, entryId) => {
              await ctx.invoke('milestones_entry_delete', [{ cardId, entryId }]);
              await loadDay(selectedDate);
            }}
          />
        );
      })()}

      {exportOpen && (
        <div
          className="cw-studio-lightbox"
          style={{ zIndex: 90 }}
          onClick={() => {
            if (!exporting) setExportOpen(false);
          }}
        >
          <div
            className="cw-card cw-stack-sm"
            style={{ width: 'min(92vw, 460px)', gap: 12 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 15 }}>
              <BookOpen size={16} /> 导出 {yearNum} 年 {monthNum} 月回忆册
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--cw-ink-2)', lineHeight: 1.6 }}>
              自动汇总本月全部生活手记、纪念卡片（含双人时光留言续写）、天气摘要与当月常规照片。
            </div>
            <div className="cw-stack-sm" style={{ gap: 8 }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  padding: '9px 11px',
                  borderRadius: 'var(--cw-radius-sm)',
                  border: exportFormat === 'html' ? '1px solid var(--cw-accent)' : '1px solid var(--cw-border)',
                  background: exportFormat === 'html' ? 'var(--cw-accent-soft)' : 'var(--cw-surface-muted)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="monthBookFormat"
                  checked={exportFormat === 'html'}
                  onChange={() => setExportFormat('html')}
                />
                <div style={{ fontSize: 12.5 }}>
                  <div style={{ fontWeight: 600 }}>精美图文 HTML 手账（推荐）</div>
                  <div style={{ fontSize: 11.5, color: 'var(--cw-ink-3)' }}>
                    单文件奶油手账排版，离线双击即赏；照片支持全屏放大、滚轮缩放与左右翻页，按 Ctrl+P 可另存 PDF。
                  </div>
                </div>
              </label>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  padding: '9px 11px',
                  borderRadius: 'var(--cw-radius-sm)',
                  border: exportFormat === 'markdown' ? '1px solid var(--cw-accent)' : '1px solid var(--cw-border)',
                  background: exportFormat === 'markdown' ? 'var(--cw-accent-soft)' : 'var(--cw-surface-muted)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="monthBookFormat"
                  checked={exportFormat === 'markdown'}
                  onChange={() => setExportFormat('markdown')}
                />
                <div style={{ fontSize: 12.5 }}>
                  <div style={{ fontWeight: 600 }}>清爽 Markdown 文档（.md）</div>
                  <div style={{ fontSize: 11.5, color: 'var(--cw-ink-3)' }}>
                    结构化纯文本时间线，适合放进 Obsidian / Notion 长期归档。
                  </div>
                </div>
              </label>

              {exportFormat === 'html' && (
                <div className="cw-stack-sm" style={{ gap: 6, paddingLeft: 2 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={exportIncludeImages}
                      onChange={(e) => setExportIncludeImages(e.target.checked)}
                    />
                    内嵌本月全部纪念卡封面与常规照片（不限张数，不含贴纸/摆件）
                  </label>
                  {exportIncludeImages && (
                    <div style={{ display: 'flex', gap: 12, paddingLeft: 20, fontSize: 12, color: 'var(--cw-ink-2)', flexWrap: 'wrap' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                        <input
                          type="radio"
                          name="monthBookQuality"
                          checked={exportImageQuality === 'hd'}
                          onChange={() => setExportImageQuality('hd')}
                        />
                        高清轻压（长边 1600px，体积小、百张秒开）
                      </label>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                        <input
                          type="radio"
                          name="monthBookQuality"
                          checked={exportImageQuality === 'original'}
                          onChange={() => setExportImageQuality('original')}
                        />
                        无损原图（照片多时文件偏大）
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                className="cw-btn is-sm is-ghost"
                disabled={exporting}
                onClick={() => setExportOpen(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="cw-btn is-sm is-primary"
                disabled={exporting}
                onClick={() => void handleExportMonthBook()}
              >
                <Download size={13} /> {exporting ? (exportProgress || '正在装订…') : '生成并下载'}
              </button>
            </div>
          </div>
        </div>
      )}

      {readingTrip && (
        <TripReaderDialog
          key={readingTrip.id}
          ctx={ctx}
          trip={readingTrip}
          petName={petName}
          close={() => setReadingTrip(null)}
          onOpenOuting={() => {
            const id = readingTrip.id;
            const date = readingTrip.date;
            setReadingTrip(null);
            navigate('outing', { subTab: 'trips', date, targetId: id });
          }}
        />
      )}

      {lightbox && (
        <div className="cw-studio-lightbox" onClick={() => setLightbox(null)}>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              alignItems: 'center',
              maxWidth: 'min(92vw, 960px)',
              maxHeight: '90vh',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <img src={lightbox.url} alt={lightbox.title} style={{ maxHeight: '76vh' }} />
            <div
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: 'var(--cw-radius-md)',
                background: 'var(--cw-surface)',
                color: 'var(--cw-ink)',
                fontSize: 12,
              }}
            >
              <div style={{ fontWeight: 600 }}>{lightbox.title}</div>
              {lightbox.subtitle && (
                <div style={{ color: 'var(--cw-ink-2)', marginTop: 3, whiteSpace: 'pre-wrap' }}>{lightbox.subtitle}</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
