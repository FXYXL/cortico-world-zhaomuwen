import { useCallback, useEffect, useRef, useState } from 'react';
import { BookHeart, BookmarkPlus, Repeat, Star, UtensilsCrossed } from 'lucide-react';
import type { LocalNeighborhoodMeal, NeighborhoodMethods, NeighborhoodStreamFrame } from '../../../neighborhood/shared-types';
import type { Disposable, WebUiPanelContext } from '../../api/types';
import { toErrorMessage } from '../../api/client';
import {
  ActivityArchive, ActivityCoverThumb, ActivityNoteEditor, ActivityPhotoAlbum, ActivityPhotosManage, collectActivityPhotos,
} from '../neighborhood/ActivityRecord';
import { RebookPlanModal } from '../neighborhood/RebookPlanModal';
import { actionText, diningModeLabels } from '../neighborhood/diningLabels';
import { localMinute, OutingDialog, PagedGrid } from '../outing/Shared';
import { DeleteButton, DishStickerThumb } from './Shared';

type Patch = NeighborhoodMethods['neighborhood_dining_meal_update'][0];

/** 将多宠聚餐时间戳格式化为本地 YYYY-MM-DD，用于与单宠食记共用按天/按月折叠。 */
export function nbMealDay(meal: LocalNeighborhoodMeal): string {
  const d = new Date(meal.publicResult.finishedAt || meal.savedAt);
  if (Number.isNaN(d.getTime())) return '1970-01-01';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function nbMealTimeText(meal: LocalNeighborhoodMeal): string {
  const day = nbMealDay(meal);
  const start = localMinute(meal.publicResult.createdAt || meal.publicResult.finishedAt);
  const end = localMinute(meal.publicResult.finishedAt || meal.savedAt);
  return start && end && start !== end ? `${day} · ${start}–${end}` : `${day} · ${end || start}`;
}

export function nbMealPhotoCount(meal: LocalNeighborhoodMeal): number {
  return collectActivityPhotos(meal.photos, meal.localGalleryIds).length;
}

/** 供原版 MealsTab.tsx 与单开邻里兜底归档共用的多宠聚餐食记数据 Hook（关闭邻里时严格 0 请求 0 订阅）。 */
export function useNeighborhoodMeals(
  ctx: WebUiPanelContext,
  enabled: boolean,
  initial?: LocalNeighborhoodMeal[],
) {
  const [meals, setMeals] = useState<LocalNeighborhoodMeal[]>(enabled ? (initial ?? []) : []);
  const [loaded, setLoaded] = useState<boolean>(!enabled || Boolean(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const request = useRef(0);

  const load = useCallback(async () => {
    if (!enabled) return;
    const id = ++request.current;
    try {
      const rows = await ctx.invoke<LocalNeighborhoodMeal[]>('neighborhood_dining_meals');
      if (id === request.current && !ctx.signal.aborted) {
        setMeals(rows);
        setLoaded(true);
        setError('');
      }
    } catch (err) {
      if (id === request.current) setError(toErrorMessage(err));
    }
  }, [ctx, enabled]);

  useEffect(() => {
    if (!enabled) {
      setMeals([]);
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
            const version = frame.snapshot.dining?.mealsVersion;
            if (previous !== version) void load();
            previous = version;
          } catch {
            // 跳过其他面板的推送。
          }
        },
      });
    } catch {
      // 不支持推送的宿主仍可手动刷新食记。
    }
    return () => { request.current++; stream?.dispose(); };
  }, [ctx, enabled, load]);

  const mutate = useCallback(async (activityId: string, patch?: Patch) => {
    if (busy) return false;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      if (patch) {
        const next = await ctx.invoke<LocalNeighborhoodMeal>('neighborhood_dining_meal_update', [patch]);
        setMeals(rows => rows.map(m => m.activityId === activityId ? next : m).filter((m, i) => i < 120 || m.starred));
      } else {
        await ctx.invoke('neighborhood_dining_meal_delete', [{ activityId }]);
        setMeals(rows => rows.filter(m => m.activityId !== activityId));
      }
      setNotice(patch ? '已保存到本机。' : '已删除本机记录。');
      return true;
    } catch (err) {
      if (patch?.myNote !== undefined) await load();
      setError(toErrorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }, [busy, ctx, load]);

  const save = useCallback((patch: Patch) => mutate(patch.activityId, patch), [mutate]);
  const remove = useCallback((activityId: string) => mutate(activityId), [mutate]);

  const leaveOwner = useCallback(async (activityId: string, dishName?: string) => {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await ctx.invoke('neighborhood_dining_leave_owner_meal', [{ activityId, ...(dishName ? { dishName } : {}) }]);
      setMeals(rows => rows.map(m => (m.activityId === activityId ? { ...m, ownerMealLeft: true } : m)));
      setNotice('已在暖心留饭格给主人留了一份热饭。');
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }, [busy, ctx]);

  const saveRecipe = useCallback(async (activityId: string, dishName: string) => {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await ctx.invoke('neighborhood_dining_save_custom_dish', [{ activityId, dishName }]);
      setNotice(`已把「${dishName}」收录进本机私房菜。`);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }, [busy, ctx]);

  return { meals, loaded, busy, error, notice, setNotice, load, save, remove, leaveOwner, saveRecipe };
}

/** 与单宠 MealCard 1:1 视觉统一的多宠食记卡片：清爽克制，点击标题/封面/翻开食记弹出完整详情阅读器。 */
export function NeighborhoodMealCard({
  ctx, meal, busy, open, onStar, onLeaveOwner, onRemove, onRebook, diningEnabled = true, highlighted = false,
}: {
  ctx: WebUiPanelContext;
  meal: LocalNeighborhoodMeal;
  busy: boolean;
  open: () => void;
  onStar: () => void;
  onLeaveOwner: (dishName?: string) => void;
  onRemove: () => Promise<boolean>;
  onRebook: () => void;
  diningEnabled?: boolean;
  highlighted?: boolean;
}) {
  const { publicResult: table, activityId, starred } = meal;
  const mode = table.mode ?? 'cook';
  const photos = collectActivityPhotos(meal.photos, meal.localGalleryIds);
  const dishNames = table.dishes.map(d => d.name).join('、');
  const titleText = dishNames || table.title;
  const people = [
    ...table.participants.map(p => p.displayName),
    ...(table.ownerJoined === true ? ['你'] : []),
  ].join('、');
  const lastHighlight = table.actions.length ? actionText(table, table.actions[table.actions.length - 1]) : '';
  const summaryVerb = mode === 'delivery'
    ? '一起点了外卖'
    : mode === 'dine_out'
      ? `一起${table.placeName ? `在「${table.placeName}」` : '探店'}吃饭`
      : '一起下厨';
  const excerpt = meal.myNote.trim() || lastHighlight || `${people} ${summaryVerb}${dishNames ? `：${dishNames}` : ''}`;

  return (
    <article
      id={`nb-meal-card-${activityId}`}
      className="cw-card cw-outing-trip"
      style={highlighted ? { outline: '2px solid var(--cw-accent)', outlineOffset: 2 } : undefined}
    >
      <ActivityCoverThumb ctx={ctx} photos={photos} title={titleText} onOpen={open} />
      <div className="cw-stack-sm cw-dining-page">
        <div className="cw-chips">
          <span className="cw-pill tone-info">🏠 邻里聚餐</span>
          {meal.myRating != null && <span className="cw-dining-rating">★ {meal.myRating} / 5</span>}
          <small>
            {[nbMealTimeText(meal), diningModeLabels[mode], table.placeName, people].filter(Boolean).join(' · ')}
          </small>
        </div>

        <button type="button" className="cw-outing-link cw-outing-title" onClick={open}>
          <BookHeart size={16} /> {titleText}
        </button>

        {table.title && table.title !== titleText && <small>{table.title}</small>}

        <div className="cw-outing-quote cw-outing-cut">{excerpt}</div>

        <div className="cw-chips">
          <button type="button" className="cw-chip" onClick={open}>
            翻开食记 · {photos.length} 张
          </button>
          <button type="button" className="cw-chip" aria-pressed={starred} disabled={busy} onClick={onStar}>
            <Star size={14} fill={starred ? 'currentColor' : 'none'} />{starred ? '取消珍藏' : '珍藏'}
          </button>
          <button type="button" className="cw-chip" disabled={busy} onClick={onRebook}>
            <Repeat size={13} />再约一次
          </button>
          {meal.ownerMealLeft ? (
            <span className="cw-pill tone-ok">✓ 已留暖心饭</span>
          ) : diningEnabled && !!table.dishes.length && (
            <button type="button" className="cw-chip" disabled={busy} onClick={() => onLeaveOwner(table.dishes[0].name)}>
              <UtensilsCrossed size={13} />留一份热饭
            </button>
          )}
          <DeleteButton
            busy={busy}
            label="删除食记"
            detail={`删除「${table.title}」的本机食记？其他伙伴的记录会保留。`}
            remove={onRemove}
          />
        </div>
      </div>
    </article>
  );
}

/** 与单宠 MealReaderDialog 同款的精装多宠食记阅读弹窗（复用 OutingDialog 左画册右书信排版）。 */
export function NeighborhoodMealReaderDialog({
  ctx, petName, meal, busy, notice, error, diningEnabled = true, dishStickers, close, save, remove, leaveOwner, saveRecipe, onRebook, onOpenDining,
}: {
  ctx: WebUiPanelContext;
  petName?: string;
  meal: LocalNeighborhoodMeal;
  busy: boolean;
  notice?: string;
  error?: string;
  diningEnabled?: boolean;
  dishStickers?: Record<string, string>;
  close: () => void;
  save(patch: Patch): Promise<boolean>;
  remove(): Promise<boolean>;
  leaveOwner(dishName?: string): Promise<void>;
  saveRecipe(dishName: string): Promise<void>;
  onRebook(): void;
  onOpenDining?: () => void;
}) {
  const { publicResult: table, activityId, starred } = meal;
  const mode = table.mode ?? 'cook';
  const photos = collectActivityPhotos(meal.photos, meal.localGalleryIds);
  const dishNames = table.dishes.map(d => d.name).join('、');
  const people = [
    ...table.participants.map(p => p.displayName + (p.peerId === table.hostId ? '（主厨）' : '')),
    ...(table.ownerJoined === true ? ['你'] : []),
  ];
  const highlights = table.actions.filter((a, i, rows) => rows.findIndex(
    r => r.peerId === a.peerId
      && r.action === a.action
      && (r.targetPeerId ?? '') === (a.targetPeerId ?? '')
      && (r.dishName ?? '') === (a.dishName ?? '')
      && (r.customLabel ?? '') === (a.customLabel ?? ''),
  ) === i);
  const highlightTitle = mode === 'cook' ? '厨房合作高光' : '餐桌互动高光';

  // 纯真实记录驱动的多人贡献速览（按稳定身份 peerId + actorRole 聚合，防止同名伙伴合并）。
  const addedDishes = table.dishes.filter(d => d.addedByName);
  const firstShare = table.actions.find(a => a.action === 'pass_dish' || a.action === 'share_bite' || a.action === 'serve_food');
  const actorCounts = new Map<string, { label: string; count: number }>();
  for (const a of table.actions) {
    const key = a.actorRole === 'owner' ? `owner:${a.peerId}` : `pet:${a.peerId}`;
    const label = a.actorName || table.participants.find(p => p.peerId === a.peerId)?.displayName;
    if (!label) continue;
    const prev = actorCounts.get(key);
    actorCounts.set(key, { label, count: (prev?.count ?? 0) + 1 });
  }
  const mostActive = [...actorCounts.values()].sort((a, b) => b.count - a.count)[0];
  const contributions = [
    addedDishes.length ? `添菜贡献：${addedDishes.map(d => `${d.addedByName}加了「${d.name}」`).join('、')}` : '',
    firstShare ? `暖心一口：${actionText(table, firstShare)}` : '',
    mostActive && mostActive.count >= 2 ? `全场最活跃：${mostActive.label}（${mostActive.count} 次互动）` : '',
  ].filter(Boolean);

  return (
    <OutingDialog
      title={dishNames || table.title}
      variant={photos.length ? 'is-album' : 'is-letter'}
      close={close}
    >
      {photos.length > 0 && <ActivityPhotoAlbum ctx={ctx} photos={photos} title={dishNames || table.title} />}
      <div className="cw-outing-letter cw-stack">
        <div className="cw-chips">
          <span className="cw-pill tone-info">🏠 邻里聚餐</span>
          <span className="cw-pill tone-accent">{diningModeLabels[mode]}</span>
          {meal.myRating != null && <span className="cw-dining-rating">★ {meal.myRating} / 5</span>}
          <small>{[nbMealTimeText(meal), table.placeName].filter(Boolean).join(' · ')}</small>
        </div>

        <div>
          <strong>{table.title}</strong> · {people.join('、')}
        </div>
        {table.deliveryNote && <small>外卖备注：{table.deliveryNote}</small>}
        {table.freeCookIngredients?.length && !table.dishes.some(d => d.ingredients?.length) ? (
          <small>本桌乱炖用料：{table.freeCookIngredients.join('、')}</small>
        ) : null}

        {/* 评分与快捷操作栏 */}
        <div className="cw-outing-row">
          <div className="cw-chips" role="group" aria-label="本机评分">
            {[1, 2, 3, 4, 5].map(n => (
              <button
                type="button"
                className="cw-chip"
                key={n}
                aria-label={n + ' 星'}
                aria-pressed={meal.myRating === n}
                disabled={busy}
                onClick={() => void save({ activityId, myRating: n })}
              >
                {n <= (meal.myRating ?? 0) ? '★' : '☆'}
              </button>
            ))}
            <small>{meal.myRating ? meal.myRating + ' / 5' : '未评分'}</small>
          </div>
          <div className="cw-chips">
            <button type="button" className="cw-chip" aria-pressed={starred} disabled={busy}
              onClick={() => void save({ activityId, starred: !starred })}>
              <Star size={14} fill={starred ? 'currentColor' : 'none'} />{starred ? '取消珍藏' : '珍藏'}
            </button>
            <button type="button" className="cw-btn is-sm" disabled={busy} onClick={onRebook}>
              <Repeat size={13} />再约一次
            </button>
            {meal.ownerMealLeft ? (
              <span className="cw-pill tone-ok">✓ 已给主人留暖心饭</span>
            ) : diningEnabled && !!table.dishes.length && (
              <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => void leaveOwner(table.dishes[0].name)}>
                <UtensilsCrossed size={13} />给主人留一份热饭
              </button>
            )}
            <DeleteButton
              busy={busy}
              label="删除本机记录"
              detail={`删除「${table.title}」的本机食记？其他伙伴的记录会保留。`}
              remove={async () => {
                const ok = await remove();
                if (ok) close();
                return ok;
              }}
            />
          </div>
        </div>

        {notice && <div role="status" className="cw-banner">{notice}</div>}
        {error && <div role="alert" className="cw-banner is-error">{error}</div>}

        {/* 1. 核心感言置顶（对齐单宠明信片首屏阅读位） */}
        <div className="cw-stack-sm cw-outing-rule">
          <ActivityNoteEditor ctx={ctx} petName={petName} kind="dining" activityId={activityId} entry={meal} busy={busy} save={save} />
        </div>

        {/* 2. 现场对话发言记录紧随其后且默认自动展开，翻开食记第一眼即见 */}
        <div className="cw-stack-sm cw-outing-rule">
          <ActivityArchive ctx={ctx} kind="dining" activityId={activityId} members={table.participants} defaultOpen />
        </div>

        {(!!meal.settledWishes?.length || !!contributions.length) && (
          <div className="cw-chips">
            {!!meal.settledWishes?.length && (
              <span className="cw-pill tone-ok">✓ 已圆馋虫心愿：{meal.settledWishes.join('、')}</span>
            )}
            {contributions.map((text, idx) => <span key={idx} className="cw-pill tone-info">{text}</span>)}
          </div>
        )}

        {/* 3. 菜品明细：与单宠 MealReaderDialog 同款逐道排版 */}
        {table.dishes.map((d, idx) => (
          <div className="cw-stack-sm cw-outing-rule" key={d.name + idx}>
            <div className="cw-outing-row">
              <div className="cw-chips">
                <DishStickerThumb src={dishStickers?.[d.name]} name={d.name} size={28} />
                <strong>{d.name}</strong>
                {d.flavor && <small>{d.flavor}</small>}
                {d.addedByName && <span className="cw-pill">由 {d.addedByName} 加菜</span>}
              </div>
              {diningEnabled && (
                <button
                  type="button"
                  className="cw-btn is-sm is-ghost"
                  disabled={busy}
                  title={`把「${d.name}」收进本机私房菜`}
                  onClick={() => void saveRecipe(d.name)}
                >
                  <BookmarkPlus size={13} />存私房菜
                </button>
              )}
            </div>
            {!!d.ingredients?.length && <small>用料：{d.ingredients.join('、')}</small>}
          </div>
        ))}

        {!!highlights.length && (
          <div className="cw-stack-sm cw-outing-rule">
            <strong>{highlightTitle}</strong>
            <div className="cw-outing-quote cw-stack-sm">
              {highlights.slice(-8).map(row => <div key={row.revision}>{actionText(table, row)}</div>)}
            </div>
          </div>
        )}

        {table.actions.length > 8 && (
          <details>
            <summary>查看完整互动记录 · {table.actions.length} 条</summary>
            <div className="cw-stack-sm" style={{ marginTop: 6 }}>
              {table.actions.map(row => <div key={row.revision}>{actionText(table, row)}</div>)}
            </div>
          </details>
        )}

        {/* 4. 留影墙管理与本机补贴相册照片（左侧画册已展示大图，管理放底部收尾） */}
        <div className="cw-stack-sm cw-outing-rule">
          <ActivityPhotosManage ctx={ctx} activityId={activityId} entry={meal} busy={busy} save={save} />
        </div>

        {onOpenDining && (
          <div className="cw-outing-row cw-outing-rule">
            <span />
            <button type="button" className="cw-btn is-sm is-ghost" onClick={onOpenDining}>
              去朝暮小灶页查看 →
            </button>
          </div>
        )}
      </div>
    </OutingDialog>
  );
}

/** 仅供单开朝暮邻里（未开启单宠小灶模块）时在 LivingView 兜底展示多宠食记归档。 */
export function NeighborhoodMeals({ ctx, petName, initial, diningEnabled = true, focusActivityId }: {
  ctx: WebUiPanelContext; petName?: string; initial?: LocalNeighborhoodMeal[]; diningEnabled?: boolean; focusActivityId?: string;
}) {
  const nb = useNeighborhoodMeals(ctx, true, initial);
  const [readingId, setReadingId] = useState(focusActivityId ?? '');
  const [rebookId, setRebookId] = useState('');
  useEffect(() => {
    if (focusActivityId) setReadingId(focusActivityId);
  }, [focusActivityId]);
  const reading = nb.meals.find(m => m.activityId === readingId || m.publicResult.activityId === readingId);

  return (
    <section className="cw-stack-sm cw-dining-shelf" aria-label="邻里聚餐食记">
      <div className="cw-outing-row">
        <small role="status">{nb.notice || '点开任意食记可查看完整菜品、评分、留影与感想。'}</small>
        <button type="button" className="cw-btn is-sm" disabled={nb.busy} onClick={() => void nb.load()}>刷新聚餐食记</button>
      </div>
      {nb.error && <small role="alert">{nb.error}</small>}
      {nb.meals.length ? (
        <PagedGrid
          wide
          items={nb.meals}
          unit="篇"
          pageSize={6}
          modes={{}}
          filters=""
          render={meal => (
            <NeighborhoodMealCard
              key={meal.id}
              ctx={ctx}
              meal={meal}
              busy={nb.busy}
              diningEnabled={diningEnabled}
              open={() => setReadingId(meal.activityId)}
              onStar={() => void nb.save({ activityId: meal.activityId, starred: !meal.starred })}
              onLeaveOwner={dish => void nb.leaveOwner(meal.activityId, dish)}
              onRemove={() => nb.remove(meal.activityId)}
              onRebook={() => setRebookId(meal.activityId)}
            />
          )}
        />
      ) : (
        <div className="cw-empty">还没有邻里聚餐食记。</div>
      )}
      {reading && (
        <NeighborhoodMealReaderDialog
          key={reading.activityId}
          ctx={ctx}
          petName={petName}
          meal={reading}
          busy={nb.busy}
          notice={nb.notice}
          error={nb.error}
          diningEnabled={diningEnabled}
          close={() => setReadingId('')}
          save={nb.save}
          remove={() => nb.remove(reading.activityId)}
          leaveOwner={dish => nb.leaveOwner(reading.activityId, dish)}
          saveRecipe={dish => nb.saveRecipe(reading.activityId, dish)}
          onRebook={() => setRebookId(reading.activityId)}
        />
      )}
      {rebookId && (
        <RebookPlanModal
          key={`dining:${rebookId}`}
          ctx={ctx}
          kind="dining"
          activityId={rebookId}
          onClose={() => setRebookId('')}
          onProposed={plan => nb.setNotice(`已发出共同约定「${plan.title}」，等待伙伴答复。`)}
        />
      )}
    </section>
  );
}
