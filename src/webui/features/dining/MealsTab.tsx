import { useEffect, useState } from 'react';
import { BookHeart, Heart, ImagePlus, RotateCcw, Star } from 'lucide-react';
import { DINING_MODES, DINING_SLOTS, TASTE_AXES, TASTE_LABELS } from '../../../dining/types.ts';
import type { DiningMealRecord, TasteAxis, WebUiPanelContext } from '../../api/types.ts';
import { GalleryPickerModal, normalizeGalleryCategory } from '../../components/GalleryPickerModal.tsx';
import { localMinute, OutingDialog, PagedGrid, TripPhoto } from '../outing/Shared.tsx';
import type { DiningProps } from './DiningView.tsx';
import type { LocalNeighborhoodMeal, NeighborhoodSnapshot } from '../../../neighborhood/shared-types';
import {
  nbMealDay, nbMealPhotoCount, NeighborhoodMealCard, NeighborhoodMealReaderDialog, useNeighborhoodMeals,
} from './NeighborhoodMeals';
import { RebookPlanModal } from '../neighborhood/RebookPlanModal';
import { acceptanceGrade, Choices, ConversationLine, DeleteButton, DishStickerThumb, Notes, PhotoActions, StudioPortal, TasteRadarChart } from './Shared.tsx';

const names = (meal: DiningMealRecord) => meal.dishes.map(d => d.name).join('、');
const baseFilters = { all: '全部', starred: '珍藏', pair: '共餐', photo: '含美食照', cook: '下厨', delivery: '外卖', dine_out: '探店' };
const nbFilters = { all: '全部', starred: '珍藏', pair: '共餐', neighbor: '邻里聚餐', photo: '含美食照', cook: '下厨', delivery: '外卖', dine_out: '探店' };
type MealFilterKey = keyof typeof nbFilters;

function MealMeta({ meal }: { meal: DiningMealRecord }) {
  return <div className="cw-chips">
    {meal.rating != null && <span className="cw-dining-rating">★ {meal.rating} / 5</span>}
    <small>{[meal.date, localMinute(meal.startedAt) + '–' + localMinute(meal.endedAt),
      DINING_SLOTS[meal.mealSlot] || meal.mealSlot, DINING_MODES[meal.mode], meal.placeName, meal.companion ? '共餐' : '独食',
      meal.visitCount > 1 && '第 ' + meal.visitCount + ' 次'].filter(Boolean).join(' · ')}</small>
  </div>;
}

function MealButtons({ controls, meal }: { controls: DiningProps; meal: DiningMealRecord }) {
  const { ctx, busy, run } = controls;
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const mealId = meal.id;
  return <>
    <div className="cw-chips">
      <button className="cw-chip" aria-pressed={meal.starred} disabled={busy}
        onClick={() => run('dining_meal_star', { mealId, starred: !meal.starred })}>
        <Star size={14} fill={meal.starred ? 'currentColor' : 'none'} />{meal.starred ? '取消珍藏' : '珍藏'}</button>
      <button className="cw-chip" disabled={busy} onClick={() => { setError(''); setPicking(true); }}><ImagePlus size={14} />批量加图</button>
      <button className="cw-chip" disabled={busy}
        onClick={() => run('dining_meal_promote_milestone', { mealId }, '这顿饭已收进纪念墙。')}>升格纪念墙</button>
      <DeleteButton label="删除食记" busy={busy} detail={'删除「' + names(meal) + '」的食记？相册原图会保留。'}
        remove={() => run('dining_meal_delete', { mealId }, '已删除食记。')} />
    </div>
    {picking && <StudioPortal label="给食记加图">
      <GalleryPickerModal ctx={ctx} mode="multi" maxSelect={100} quickPick selectedIds={[]}
        title={error || '给食记加图 · 可跨页选择工坊出图'} onCancel={() => setPicking(false)}
        onConfirm={async (galleryIds, records) => {
          if (records.some(r => normalizeGalleryCategory(r) !== 'photo')) {
            setError('请选择工坊出图，取消选中的贴纸或底图。');
            return;
          }
          if (!galleryIds.length) return;
          setPicking(false);
          await run('dining_meal_bind_photo', { mealId, galleryIds }, '美食照已收入食记。');
        }} />
    </StudioPortal>}
  </>;
}

export function MealReaderDialog({ ctx, meal, petName, initialPhotoId, close, controls, onOpenDining }: {
  ctx: WebUiPanelContext;
  meal: DiningMealRecord;
  petName: string;
  initialPhotoId?: string;
  close: () => void;
  controls?: DiningProps;
  onOpenDining?: () => void;
}) {
  const [photoId, setPhotoId] = useState(initialPhotoId);
  const current = meal.photos.find(p => p.id === photoId) ?? meal.photos[0];
  const album = meal.photos.map(p => ({ galleryId: p.id, angle: p.caption || names(meal) }));
  return <OutingDialog title={names(meal)} variant={current ? 'is-album' : 'is-letter'} close={close}>
    {current && <div className="cw-outing-photos">
      <div className="cw-outing-cover">
        <TripPhoto key={current.id} ctx={ctx} galleryId={current.id} angle={current.caption || names(meal)}
          hd album={album} index={meal.photos.indexOf(current)} />
        <span className="cw-outing-counter">{meal.photos.indexOf(current) + 1}/{meal.photos.length}</span>
        {current.caption && <span className="cw-outing-caption">{current.caption}</span>}
      </div>
      {album.length > 1 && <div className="cw-outing-film">{album.map(p =>
        <TripPhoto key={p.galleryId} ctx={ctx} {...p} active={p.galleryId === current.id} select={() => setPhotoId(p.galleryId)} />)}</div>}
    </div>}
    <div className="cw-outing-letter cw-stack">
      <MealMeta meal={meal} />
      {controls && <>
        {current && <PhotoActions key={current.id} controls={controls} galleryId={current.id} record={meal} />}
        <MealButtons controls={controls} meal={meal} />
        <Notes {...controls} />
      </>}
      {meal.postcard && <div className="cw-outing-quote">{meal.postcard}</div>}
      {meal.summary !== meal.postcard && <div>{meal.summary}</div>}
      {meal.kitchenTwist && <div>厨房小奇遇 · {meal.kitchenTwist}</div>}
      {meal.dishes.map((dish, i) => {
        const inCustom = controls?.data.customDishes.custom.some(d => d.name === dish.name || d.id === dish.id);
        const canSaveFree = Boolean(controls && dish.id.startsWith('free-') && dish.ingredients.length > 0 && !inCustom);
        return <div className="cw-stack-sm cw-outing-rule" key={i}>
          <div className="cw-outing-row">
            <div className="cw-chips">
              <DishStickerThumb src={controls?.data.stickerUrls?.[dish.id]} name={dish.name} size={28} />
              <strong>{[dish.name, dish.flavors.join('、')].filter(Boolean).join(' · ')}</strong>
            </div>
            {canSaveFree && controls && (
              <button type="button" className="cw-btn is-sm is-ghost" disabled={controls.busy}
                onClick={() => void controls.run('dining_dish_save', {
                  dish: dish.name,
                  ingredients: dish.ingredients,
                  flavors: dish.flavors,
                  temp: dish.temp,
                  note: dish.bite,
                  aroma: dish.aroma,
                  texture: dish.texture,
                  tags: ['自创乱炖'],
                }, '已收进我的私房菜：' + dish.name + '。')}>
                ＋ 收进私房菜
              </button>
            )}
            {dish.id.startsWith('free-') && inCustom && <small className="cw-pill tone-ok">已入私房菜</small>}
          </div>
          <span>{dish.bite}</span>
        </div>;
      })}
      {meal.interactions.length > 0 && <div className="cw-stack-sm cw-outing-rule">
        <strong>那时的餐桌</strong>
        {meal.interactions.map((entry, i) => <ConversationLine key={i} entry={entry} petName={petName}>
          {entry.kind === 'photo' && entry.galleryId && <TripPhoto ctx={ctx} galleryId={entry.galleryId} angle={entry.text || entry.note} select={() => setPhotoId(entry.galleryId)} />}
        </ConversationLine>)}
      </div>}
      {onOpenDining && <button className="cw-btn is-sm" onClick={onOpenDining}>去朝暮小灶页管理 →</button>}
    </div>
  </OutingDialog>;
}

function MealCard({ meal, controls, open }: { meal: DiningMealRecord; controls: DiningProps; open: () => void }) {
  const cover = !meal.coverHidden && meal.photos[0];
  return <article className="cw-card cw-outing-trip">
    {cover && <div className="cw-outing-cover">
      <TripPhoto key={cover.id} ctx={controls.ctx} galleryId={cover.id} angle={cover.caption || names(meal)} select={open} />
      <span className="cw-outing-counter">{meal.photos.length} 张</span>
    </div>}
    <div className="cw-stack-sm cw-dining-page">
      <MealMeta meal={meal} />
      <button className="cw-outing-link cw-outing-title" onClick={open}><BookHeart size={16} /> {names(meal)}</button>
      <div className="cw-outing-quote cw-outing-cut">{meal.postcard || meal.summary}</div>
      <div className="cw-chips">
        <button className="cw-chip" onClick={open}>翻开食记 · {meal.photos.length} 张</button>
        {meal.photos.length > 0 && <button className="cw-chip" disabled={controls.busy}
          onClick={() => controls.run('dining_meal_bind_photo', { mealId: meal.id, ...(cover
            ? { clearCover: true } : { setCover: true, galleryId: meal.photos[0].id }) }, '食记封面已更新。')}>{cover ? '取消主封面' : '恢复主封面'}</button>}
      </div>
      <MealButtons controls={controls} meal={meal} />
    </div>
  </article>;
}

type UnifiedMealItem =
  | { kind: 'solo'; id: string; sortAt: number; day: string; meal: DiningMealRecord }
  | { kind: 'nb'; id: string; sortAt: number; day: string; meal: LocalNeighborhoodMeal };

function Journal(props: DiningProps & {
  initialDate?: string; targetId?: string; neighborhoodEnabled?: boolean; initialSnapshot?: NeighborhoodSnapshot;
}) {
  const nbEnabled = props.neighborhoodEnabled === true;
  const nb = useNeighborhoodMeals(
    props.ctx,
    nbEnabled,
    props.initialSnapshot?.dining?.recentMeals ?? props.neighborhood?.snapshot?.dining?.recentMeals,
  );
  const isNbTarget = typeof props.targetId === 'string' && props.targetId.startsWith('nb-meal-');
  const nbTargetId = isNbTarget ? props.targetId!.slice('nb-meal-'.length) : undefined;
  const [query, setQuery] = useState(props.initialDate ?? '');
  const [filter, setFilter] = useState<MealFilterKey>('all');
  const [readingSoloId, setReadingSoloId] = useState(isNbTarget ? undefined : props.targetId?.replace(/^dining:/, ''));
  const [readingNbId, setReadingNbId] = useState(nbTargetId);
  const [rebookId, setRebookId] = useState('');
  useEffect(() => {
    setReadingSoloId(isNbTarget ? undefined : props.targetId?.replace(/^dining:/, ''));
    setReadingNbId(nbTargetId);
  }, [isNbTarget, nbTargetId, props.targetId]);

  const soloMeal = props.data.meals.find(m => m.id === readingSoloId);
  const nbMeal = nbEnabled
    ? nb.meals.find(m => m.activityId === readingNbId || m.publicResult.activityId === readingNbId)
    : undefined;

  // 按菜名反查本机贴纸，让多宠食记详情弹窗里的每道菜同样呈现精致贴纸图标。
  const dishStickers: Record<string, string> = {};
  const stickerUrls = props.data.stickerUrls ?? {};
  for (const dish of props.data.dishes ?? []) {
    if (stickerUrls[dish.id]) dishStickers[dish.name] = stickerUrls[dish.id];
  }

  const allItems: UnifiedMealItem[] = [
    ...props.data.meals.map((m): UnifiedMealItem => ({
      kind: 'solo',
      id: m.id,
      sortAt: m.endedAt || m.startedAt || 0,
      day: m.date,
      meal: m,
    })),
    ...(nbEnabled ? nb.meals.map((m): UnifiedMealItem => ({
      kind: 'nb',
      id: 'nb-meal-' + m.activityId,
      sortAt: m.publicResult.finishedAt || m.savedAt || 0,
      day: nbMealDay(m),
      meal: m,
    })) : []),
  ].sort((a, b) => b.sortAt - a.sortAt);

  const search = query.trim().toLowerCase();
  const filtered = allItems.filter(item => {
    if (item.kind === 'solo') {
      const m = item.meal;
      if (filter === 'neighbor') return false;
      if (filter === 'starred' && !m.starred || filter === 'pair' && !m.companion || filter === 'photo' && !m.photos.length) return false;
      if (['cook', 'delivery', 'dine_out'].includes(filter) && m.mode !== filter) return false;
      return !search || [m.date, names(m), m.placeName, m.companion, m.summary, m.postcard, m.note, m.kitchenTwist, m.deliveryNote,
        ...m.interactions.flatMap(i => [i.text, i.action]), ...m.photos.map(p => p.caption)]
        .join(' ').toLowerCase().includes(search);
    }
    const m = item.meal;
    const t = m.publicResult;
    const mode = t.mode ?? 'cook';
    if (filter === 'starred' && !m.starred) return false;
    if (filter === 'photo' && nbMealPhotoCount(m) === 0) return false;
    if (['cook', 'delivery', 'dine_out'].includes(filter) && mode !== filter) return false;
    // 「共餐」与「邻里聚餐」均自然包含多宠聚餐食记。
    return !search || [
      item.day, t.title, t.placeName, t.deliveryNote, m.myNote,
      ...t.dishes.flatMap(d => [d.name, d.addedByName, ...(d.ingredients ?? [])]),
      ...t.participants.map(p => p.displayName),
      ...(t.ownerJoined === true ? ['你', '主人'] : []),
      ...t.actions.flatMap(a => [a.customLabel, a.note, a.dishName]),
    ].join(' ').toLowerCase().includes(search);
  });

  const nbFocusIndex = readingNbId
    ? filtered.findIndex(item => item.kind === 'nb' && (item.meal.activityId === readingNbId || item.meal.publicResult.activityId === readingNbId))
    : -1;
  const focusPage = nbFocusIndex >= 0 ? Math.floor(nbFocusIndex / 8) + 1 : undefined;
  const filterOptions = nbEnabled ? nbFilters : baseFilters;

  return <>
    <div className="cw-outing-row">
      <Choices label="筛选食记" options={filterOptions} value={filter} change={v => setFilter(v as MealFilterKey)} />
      <input className="cw-input cw-outing-search" type="search" placeholder="搜日期、菜名、伙伴或对话…" aria-label="搜索食记" value={query} onChange={e => setQuery(e.target.value)} />
    </div>
    {nbEnabled && nb.notice && <div role="status" className="cw-banner">{nb.notice}</div>}
    {nbEnabled && nb.error && <div role="alert" className="cw-banner is-error">{nb.error}</div>}
    {filtered.length ? (
      <PagedGrid
        wide
        items={filtered}
        unit="篇"
        filters={JSON.stringify([query, filter])}
        pageSize={8}
        focusPage={focusPage}
        modes={{ 按天折叠: item => item.day, 按月折叠: item => item.day.slice(0, 7) }}
        render={item => item.kind === 'solo' ? (
          <MealCard key={item.id} meal={item.meal} controls={props} open={() => setReadingSoloId(item.meal.id)} />
        ) : (
          <NeighborhoodMealCard
            key={item.id}
            ctx={props.ctx}
            meal={item.meal}
            busy={nb.busy}
            diningEnabled
            highlighted={Boolean(readingNbId && (item.meal.activityId === readingNbId || item.meal.publicResult.activityId === readingNbId))}
            open={() => setReadingNbId(item.meal.activityId)}
            onStar={() => void nb.save({ activityId: item.meal.activityId, starred: !item.meal.starred })}
            onLeaveOwner={dish => void nb.leaveOwner(item.meal.activityId, dish)}
            onRemove={() => nb.remove(item.meal.activityId)}
            onRebook={() => setRebookId(item.meal.activityId)}
          />
        )}
      />
    ) : (
      <div className="cw-empty">{allItems.length ? '没找到符合条件的食记。' : '这里还没有食记。'}</div>
    )}
    {nbEnabled && readingNbId && nb.loaded && !nbMeal && (
      <div role="status" className="cw-banner">这篇多宠聚餐食记已不在本机记录中（可能已被删除或超过本机留存上限）。</div>
    )}
    {soloMeal && <MealReaderDialog key={soloMeal.id} ctx={props.ctx} petName={props.petName} meal={soloMeal} controls={props} close={() => setReadingSoloId(undefined)} />}
    {nbMeal && (
      <NeighborhoodMealReaderDialog
        key={nbMeal.activityId}
        ctx={props.ctx}
        petName={props.petName}
        meal={nbMeal}
        busy={nb.busy}
        notice={nb.notice}
        error={nb.error}
        diningEnabled
        dishStickers={dishStickers}
        close={() => setReadingNbId(undefined)}
        save={nb.save}
        remove={() => nb.remove(nbMeal.activityId)}
        leaveOwner={dish => nb.leaveOwner(nbMeal.activityId, dish)}
        saveRecipe={dish => nb.saveRecipe(nbMeal.activityId, dish)}
        onRebook={() => setRebookId(nbMeal.activityId)}
      />
    )}
    {rebookId && (
      <RebookPlanModal
        key={`dining:${rebookId}`}
        ctx={props.ctx}
        kind="dining"
        activityId={rebookId}
        onClose={() => setRebookId('')}
        onProposed={plan => nb.setNotice(`已发出共同约定「${plan.title}」，等待伙伴答复。`)}
      />
    )}
  </>;
}

function Profile({ controls, target }: { controls: DiningProps; target: 'companion' | 'owner' }) {
  const { data, busy, run, petName } = controls;
  const person = data.profile[target];
  const radar = data.radars[target];
  const [draft, setDraft] = useState({ likes: '', dislikes: '' });
  const [editingAxes, setEditingAxes] = useState(false);
  const [localAxes, setLocalAxes] = useState<Partial<Record<TasteAxis, number>>>({});
  const labels = { likes: '偏爱标签', dislikes: '忌口避雷' };
  const hasManual = Object.keys(person.axisAcceptance ?? {}).length > 0;
  const dishNameById = new Map(data.dishes.map(d => [d.id, d.name]));
  for (const meal of data.meals) for (const d of meal.dishes) if (!dishNameById.has(d.id)) dishNameById.set(d.id, d.name);
  const favorites = person.favoriteDishIds ?? [];

  function axisValue(axis: TasteAxis): number {
    if (localAxes[axis] !== undefined) return localAxes[axis]!;
    return radar.scores[axis] ?? 50;
  }

  async function saveAxes() {
    const merged = { ...(person.axisAcceptance ?? {}), ...localAxes };
    if (await run('dining_profile_update', { target, axisAcceptance: merged }, '10 维口味接受度已保存。')) {
      setLocalAxes({});
      setEditingAxes(false);
    }
  }

  return <article className="cw-card cw-stack">
    <div className="cw-outing-row">
      <strong className="cw-outing-title">{target === 'owner' ? '我的口味档案' : petName + '的口味档案'}</strong>
      <div className="cw-chips">
        <button type="button" className="cw-chip" aria-pressed={editingAxes} disabled={busy}
          onClick={() => { setEditingAxes(!editingAxes); setLocalAxes({}); }}>
          {editingAxes ? '收起微调' : '微调接受度'}
        </button>
        {hasManual && <button type="button" className="cw-btn is-sm is-ghost" disabled={busy} title="恢复按食记自动学习"
          onClick={() => run('dining_profile_update', { target, axisAcceptance: {} }, '已恢复按食记与偏好自动计算。')}>
          <RotateCcw size={13} />自动学习
        </button>}
      </div>
    </div>
    <div className="cw-outing-quote">{radar.summary}</div>
    <div className="cw-stack-sm cw-dining-acceptance">
      {TASTE_AXES.map(axis => {
        const val = axisValue(axis);
        const grade = acceptanceGrade(val);
        const manual = person.axisAcceptance?.[axis] !== undefined || localAxes[axis] !== undefined;
        return <div className="cw-dining-axis-row" key={axis}>
          <span className="cw-dining-axis-name">{TASTE_LABELS[axis]}{manual && <em>·调</em>}</span>
          {editingAxes ? (
            <input type="range" min={0} max={100} step={5} value={val} disabled={busy}
              aria-label={(target === 'owner' ? '我' : petName) + TASTE_LABELS[axis] + '接受度'}
              onChange={e => setLocalAxes(prev => ({ ...prev, [axis]: Number(e.target.value) }))} />
          ) : (
            <div className={'cw-dining-meter is-' + grade.tone}><i style={{ width: `${val}%` }} /></div>
          )}
          <span className={'cw-dining-grade is-' + grade.tone}>{grade.label} {val}%</span>
        </div>;
      })}
      {editingAxes && <div className="cw-chips">
        <button type="button" className="cw-btn is-sm is-primary" disabled={busy || !Object.keys(localAxes).length}
          onClick={saveAxes}>保存微调</button>
        <small>调到 0% 等同于该口味忌口</small>
      </div>}
    </div>
    {favorites.length > 0 && <div className="cw-stack-sm cw-outing-rule">
      <strong><Heart size={14} /> 收藏的最爱菜（{favorites.length}）</strong>
      <div className="cw-chips">
        {favorites.map(id => {
          const dishName = dishNameById.get(id) || id;
          return <span className="cw-outing-custom" key={id}>
            <button type="button" className="cw-chip" title="去食谱图鉴查看这道菜"
              onClick={() => controls.openDishInMenu?.(dishName)}>♥ {dishName}</button>
            <button type="button" className="cw-btn is-sm is-ghost" disabled={busy} aria-label={'移出最爱 ' + dishName}
              onClick={() => run('dining_dish_like', { dishId: id, target, liked: false }, '已移出最爱。')}>×</button>
          </span>;
        })}
      </div>
    </div>}
    {(['likes', 'dislikes'] as const).map(key => <div className="cw-stack-sm cw-outing-rule" key={key}>
      <strong>{labels[key]}</strong>
      <div className="cw-chips">
        {person[key].map(word => <button className="cw-chip" key={word} disabled={busy} aria-label={'删除' + labels[key] + word}
          onClick={() => run('dining_profile_update', { target, [key]: person[key].filter(w => w !== word) })}>{word} ×</button>)}
        {!person[key].length && <small>暂无</small>}
      </div>
      <form className="cw-chips" onSubmit={async e => {
        e.preventDefault();
        const value = draft[key].trim();
        if (value && await run('dining_profile_update', { target, [key]: [...person[key], value] }))
          setDraft(prev => ({ ...prev, [key]: '' }));
      }}>
        <input className="cw-input cw-outing-fill" maxLength={80} disabled={busy} placeholder={'新增' + labels[key]} aria-label={'新增' + labels[key]}
          value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })} />
        <button className="cw-btn is-sm" disabled={busy || !draft[key].trim()}>添加</button>
      </form>
    </div>)}
  </article>;
}

function Wishes({ data, busy, run, start, basket = [], addToBasket, removeFromBasket }: DiningProps) {
  const [dish, setDish] = useState('');
  const [note, setNote] = useState('');
  return <>
    <form className="cw-card cw-chips" onSubmit={async e => {
      e.preventDefault();
      if (dish.trim() && await run('dining_wish_add', { dish, note }, '已收进馋虫清单。')) {
        setDish('');
        setNote('');
      }
    }}>
      <input className="cw-input cw-outing-fill" placeholder="想吃的菜" aria-label="想吃的菜" maxLength={80} value={dish} onChange={e => setDish(e.target.value)} />
      <input className="cw-input cw-outing-fill" placeholder="备注（选填）" aria-label="心愿备注" maxLength={500} value={note} onChange={e => setNote(e.target.value)} />
      <button className="cw-btn is-primary" disabled={busy || !dish.trim()}>加入清单</button>
    </form>
    {[false, true].map(done => {
      const items = data.wishes.filter(w => w.done === done);
      return <section className="cw-stack-sm" key={String(done)}>
        <strong className="cw-outing-title">{done ? '已赴约' : '待赴约'}</strong>
        {!items.length ? <small>还没有记录。</small> : <PagedGrid items={items} unit="道" modes={{}} filters="" render={w =>
          <article key={w.id} className="cw-card cw-stack-sm">
            <label><input type="checkbox" checked={done} disabled={busy} onChange={() =>
              run('dining_wish_toggle', { wishId: w.id, done: !done })} /> <b>{w.dishName}</b></label>
            {w.note && <div>{w.note}</div>}
            <div className="cw-chips">
              {(() => {
                const inBasket = basket.includes(w.dishName);
                return <button type="button" className="cw-chip" aria-pressed={inBasket}
                  disabled={busy || !!data.session || (!inBasket && basket.length >= 6)}
                  onClick={() => (inBasket ? removeFromBasket(w.dishName) : addToBasket(w.dishName))}>
                  {inBasket ? '✓ 已在菜篮' : '＋ 放进待摆菜篮'}
                </button>;
              })()}
              <button className="cw-chip" disabled={busy || !!data.session} onClick={() => start({ dish: w.dishName, mode: 'dine_out' })}>去开吃</button>
              <button className="cw-chip" disabled={busy} onClick={() => run('dining_shop', { dish: w.dishName })}>配菜</button>
              <DeleteButton label="删除" busy={busy} detail={'从清单移除「' + w.dishName + '」？'} remove={() => run('dining_wish_delete', { wishId: w.id })} />
            </div>
          </article>} />}
      </section>;
    })}
  </>;
}

export function MealsTab(props: DiningProps & {
  initialDate?: string; targetId?: string; neighborhoodEnabled?: boolean; initialSnapshot?: NeighborhoodSnapshot;
}) {
  const isNbTarget = typeof props.targetId === 'string' && props.targetId.startsWith('nb-meal-');
  const [section, setSection] = useState<'journal' | 'profile' | 'wishes'>('journal');
  const [targetId, setTargetId] = useState(props.targetId);
  useEffect(() => {
    setTargetId(props.targetId);
    if (isNbTarget) setSection('journal');
  }, [isNbTarget, props.targetId]);
  return <>
    <Choices label="食记分栏" options={{ journal: '餐桌食记', profile: '10 维口味与忌口', wishes: '馋虫想吃清单' }} value={section}
      change={next => { setSection(next); setTargetId(undefined); }} />
    {section === 'journal' ? <Journal {...props} targetId={targetId} /> : section === 'wishes' ? <Wishes {...props} />
      : <div className="cw-stack">
        <TasteRadarChart radars={props.data.radars} petName={props.petName} />
        <div className="cw-dining-columns">
          <Profile controls={props} target="companion" />
          <Profile controls={props} target="owner" />
        </div>
      </div>}
  </>;
}
