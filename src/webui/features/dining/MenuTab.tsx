import { useEffect, useMemo, useRef, useState } from 'react';
import { CookingPot, Heart, LockKeyhole, Mail, Plus, Sparkles, Star, Sticker, Upload, Users } from 'lucide-react';
import type { NeighborhoodRecipePreview, SharedDiningMode } from '../../../neighborhood/shared-types.ts';
import { RecipeCardPreview } from '../neighborhood/MailboxView.tsx';
import { Avatar } from '../neighborhood/shared.tsx';
import { DINING_SLOTS, TASTE_AXES, TASTE_LABELS } from '../../../dining/types.ts';
import type { DiningDish, DiningMenuInput, DiningMenuResult, DishStats, TasteAxis } from '../../api/types.ts';
import { toErrorMessage } from '../../api/client.ts';
import { AiStickerModal } from '../../components/AiStickerModal.tsx';
import { PaginationBar } from '../../components/PaginationBar.tsx';
import { readSticker } from '../outing/KeepsakeMemory.tsx';
import { localDateTime, OutingDialog } from '../outing/Shared.tsx';
import type { DiningProps } from './DiningView.tsx';
import { categories, Choices, DeleteButton, DishStickerThumb, DishTags, DishTaste, LeaveLeftoverForm, Notes, SelectField, StudioPortal } from './Shared.tsx';

const sortOptions: Record<NonNullable<DiningMenuInput['sort']>, string> = {
  relevance: '相关度优先',
  match: '最合口味优先',
  most_eaten: '吃得最多',
  top_rated: '评分最高',
  fridge_ready: '冰箱最易做',
};

const statusOptions: Record<'' | NonNullable<DiningMenuInput['status']>, string> = {
  '': '全部',
  untried: '未尝鲜',
  tried: '吃过',
  liked: '我俩最爱',
  wished: '馋虫清单',
  in_fridge: '冰箱现能做',
  seasonal: '今日节令',
};

const tasteAxisOptions = Object.fromEntries([
  ['', '全部主打风味'],
  ...TASTE_AXES.map(axis => [axis, '偏' + TASTE_LABELS[axis]]),
]) as Record<'' | TasteAxis, string>;

export function useMenu({ ctx, data }: DiningProps, input: DiningMenuInput | null) {
  const [result, setResult] = useState<DiningMenuResult>();
  const [error, setError] = useState('');
  const key = JSON.stringify(input);
  const revision = useMemo(
    () => JSON.stringify([data.customDishes, data.stickers, data.pantry.items, data.unlockedSecrets, data.profile, data.meals.length, data.wishes.length]),
    [data],
  );
  useEffect(() => {
    let alive = true;
    setError('');
    if (!input) {
      setResult(undefined);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const next = await ctx.invoke('dining_menu', [input]);
        if (alive) setResult(next);
      } catch (err) {
        if (alive) setError(toErrorMessage(err));
      }
    }, 180);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [ctx, key, revision]);
  return { result, error };
}

function DishSticker({ ctx, data, run, imggen, busy, dish, hasSticker }: DiningProps & { dish: DiningDish; hasSticker: boolean }) {
  const [room, setRoom] = useState('');
  const [place, setPlace] = useState(true);
  const [draw, setDraw] = useState(false);
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const placed = data.placements[dish.id];
  const rooms = data.roomsSummary;
  const roomId = rooms.find(r => r.id === room)?.id ?? placed?.roomId ?? rooms[0]?.id;
  const target = { dishId: dish.id, roomId };
  const placeInRoom = rooms.length > 0 && place;
  const save = (dataUrl: string) => run('dining_dish_set_sticker', { ...target, dataUrl, placeInRoom },
    placeInRoom ? '菜谱贴纸已保存并摆进小房间。' : '已保存到菜谱。');
  return <section className="cw-stack-sm cw-outing-rule">
    <strong><Sticker size={15} /> 美食贴纸</strong>
    {rooms.length > 0 && <div className="cw-chips cw-dining-sticker-room">
      <label className="cw-chips">
        <input type="checkbox" checked={place} disabled={busy} onChange={e => setPlace(e.target.checked)} />
        同时摆进小房间
      </label>
      <SelectField options={Object.fromEntries(rooms.map(r => [r.id, r.name]))} value={roomId} change={setRoom} label="摆放房间" />
    </div>}
    <div className="cw-chips">
      <input hidden ref={file} type="file" accept="image/png,image/jpeg,image/webp" onChange={async e => {
        const selected = e.target.files?.[0];
        e.target.value = '';
        if (!selected) return;
        setError('');
        try { await save(await readSticker(selected)); } catch (err) { setError(toErrorMessage(err)); }
      }} />
      <button className="cw-btn is-sm" disabled={busy} onClick={() => file.current?.click()}><Upload size={14} />上传美食贴纸</button>
      {imggen && <button className="cw-btn is-sm" disabled={busy} onClick={() => setDraw(true)}><Sparkles size={14} />AI 画美食贴纸</button>}
      {rooms.length > 0 && <>
        <button className="cw-btn is-sm" disabled={busy} onClick={() => run('dining_dish_place_room', target, '已摆进小房间。')}>
          {placed ? '重新摆放' : '摆进小房间'}</button>
        {placed && <button className="cw-chip" disabled={busy} onClick={() => run('dining_dish_remove_room', { dishId: dish.id }, '已收回贴纸。')}>收回</button>}
      </>}
      {hasSticker && <DeleteButton label="移除菜谱贴纸" busy={busy} detail={'移除「' + dish.name + '」的菜谱贴纸？'}
        remove={() => run('dining_dish_set_sticker', { dishId: dish.id, asset: '', placeInRoom: false }, '已移除菜谱贴纸。')} />}
    </div>
    {error && <div className="cw-banner is-error">{error}</div>}
    {draw && <StudioPortal label="画美食贴纸">
      <AiStickerModal ctx={ctx} title={'美食贴纸 · ' + dish.name} mode="sticker" galleryCategory="room_object"
        defaultPrompt={'单个 Q 版手绘美食贴纸「' + dish.name + '」，' + dish.bite + '。暖色，清晰描边，居中完整留白，纯白背景，无字，无人物。'}
        onCancel={() => setDraw(false)} onConfirm={async url => { await save(url); setDraw(false); }} />
    </StudioPortal>}
  </section>;
}

export function DishDetail(props: DiningProps & { dish: DiningDish; stats?: DishStats; stickerUrl?: string; close: () => void }) {
  const { ctx, data, dish, stats: passedStats, close, edit, start, busy, run, petName, basket = [], addToBasket, removeFromBasket, neighborhood, switchToTable } = props;
  const [preview, setPreview] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [invitingNb, setInvitingNb] = useState(false);
  const [nbPeers, setNbPeers] = useState<string[]>([]);
  const [nbMode, setNbMode] = useState<SharedDiningMode>('cook');
  const [nbPlaceName, setNbPlaceName] = useState('');
  const [nbDeliveryNote, setNbDeliveryNote] = useState('');
  const [nbBusy, setNbBusy] = useState(false);
  const [nbError, setNbError] = useState('');
  const [mailRecipeOpen, setMailRecipeOpen] = useState(false);
  const [mailRecipePreview, setMailRecipePreview] = useState<NeighborhoodRecipePreview | null>(null);
  const [mailRecipePeers, setMailRecipePeers] = useState<string[]>([]);
  const [mailRecipeBody, setMailRecipeBody] = useState('');
  const [mailRecipeBusy, setMailRecipeBusy] = useState(false);
  const [mailRecipeError, setMailRecipeError] = useState('');
  const [mailRecipeBatch, setMailRecipeBatch] = useState<Array<{ peerId: string; name: string; ok: boolean; error?: string }>>([]);
  const [mailRecipeOpId, setMailRecipeOpId] = useState('');
  const nbSnapshot = neighborhood?.snapshot;
  const nbBindings = nbSnapshot?.bindings ?? [];
  const sharedPeers = nbSnapshot?.dining?.sharedPeers ?? [];
  const newMailOp = () => (typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID() : `dishmail-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const sendDishRecipeTo = async (targets: string[]) => {
    if (!mailRecipePreview) return;
    setMailRecipeBusy(true);
    setMailRecipeError('');
    const opId = mailRecipeOpId || newMailOp();
    if (!mailRecipeOpId) setMailRecipeOpId(opId);
    const byPeer = new Map(mailRecipeBatch.map(item => [item.peerId, item]));
    const todo = targets.filter(pid => !byPeer.get(pid)?.ok);
    try {
      for (const pid of todo) {
        const name = nbBindings.find(b => b.peerId === pid)?.displayName ?? '邻居';
        try {
          await ctx.invoke('neighborhood_mail_send', [{
            peerId: pid,
            kind: 'postcard',
            title: Array.from('手抄菜谱 · ' + mailRecipePreview.card.name).slice(0, 40).join(''),
            body: Array.from(mailRecipeBody.trim()).slice(0, 300).join(''),
            paper: 'cream',
            seal: 'wax_red',
            recipeDishId: dish.id,
            recipePreviewHash: mailRecipePreview.previewHash,
            clientRequestId: `${opId}:${pid}`,
          }]);
          byPeer.set(pid, { peerId: pid, name, ok: true });
        } catch (err) {
          byPeer.set(pid, { peerId: pid, name, ok: false, error: toErrorMessage(err) });
        }
      }
      await neighborhood?.refresh();
      setMailRecipeBatch([...byPeer.values()]);
    } finally {
      setMailRecipeBusy(false);
    }
  };
  const nbActive = nbSnapshot?.dining?.active;
  const nbPending = nbSnapshot?.dining?.pending;
  const selectedNbPeers = nbPeers.filter(id => sharedPeers.some(p => p.peerId === id));
  const sticker = data.stickerUrls?.[dish.id] ?? props.stickerUrl;
  const stats = data.dishStats?.[dish.id] ?? passedStats;
  const found = data.unlockedSecrets[dish.id];
  const custom = dish.id.startsWith('custom-');
  const stocked = new Map<string, number>();
  for (const item of data.pantry.items) stocked.set(item.ingredientId, (stocked.get(item.ingredientId) ?? 0) + item.qty);
  const items = dish.ingredients.map(id => {
    const qty = stocked.get(id) ?? 0;
    stocked.set(id, qty - 1);
    return { name: data.ingredients.find(i => i.id === id)?.name, have: qty > 0 };
  });
  const wanted = data.wishes.some(w => !w.done && w.dishName === dish.name);
  const inBasket = basket.includes(dish.name);
  const likedOwner = stats?.likedByOwner ?? (data.profile.owner.favoriteDishIds?.includes(dish.id) ?? false);
  const likedCompanion = stats?.likedByCompanion ?? (data.profile.companion.favoriteDishIds?.includes(dish.id) ?? false);

  return <OutingDialog title={dish.name} close={close}>
    <DishStickerThumb src={sticker} name={dish.name} size={120} onClick={() => setPreview(true)} />
    {preview && sticker && <OutingDialog variant="is-lightbox" title={dish.name + ' · 美食贴纸'} close={() => setPreview(false)}>
      <img className="cw-outing-original" src={sticker} alt={dish.name + '美食贴纸'} onClick={() => setPreview(false)} />
    </OutingDialog>}
    {found && <section className="cw-stack-sm cw-dining-gold">
      <strong>✦ {localDateTime(found.unlockedAt)} 解锁</strong>
      <div>{found.triggerReason}</div><div>{dish.story}</div>
    </section>}
    {stats && <div className="cw-chips cw-dining-dish-stats">
      <span className="cw-pill tone-accent">双人口味契合 {stats.matchScore}%</span>
      <span className="cw-pill">{stats.eatCount > 0 ? '吃过 ' + stats.eatCount + ' 次' : '尚未尝鲜'}</span>
      {stats.lastEatenAt && <span className="cw-pill">最近 {localDateTime(stats.lastEatenAt).slice(0, 10)}</span>}
      {!custom && !!data.customDishes.overrides[dish.id] && <span className="cw-pill">已自定义修改</span>}
      {stats.avgRating != null && <span className="cw-pill"><Star size={12} fill="currentColor" /> {stats.avgRating}</span>}
    </div>}
    <DishTaste dish={dish} />
    <div className="cw-chips">
      <strong>基础食材</strong>
      {items.map(({ name, have }, i) => <span key={i} className={'cw-dining-tag' + (have ? '' : ' is-missing')}>{have ? '✓ ' : '缺 '}{name}</span>)}
    </div>
    <div className="cw-chips">
      <button type="button" className="cw-chip" aria-pressed={likedOwner} disabled={busy}
        onClick={() => run('dining_dish_like', { dishId: dish.id, target: 'owner', liked: !likedOwner }, likedOwner ? '已移出我的最爱。' : '已收进我的最爱。')}>
        <Heart size={13} fill={likedOwner ? 'currentColor' : 'none'} />{likedOwner ? '我的最爱' : '收藏为最爱'}
      </button>
      <button type="button" className="cw-chip" aria-pressed={likedCompanion} disabled={busy}
        onClick={() => run('dining_dish_like', { dishId: dish.id, target: 'companion', liked: !likedCompanion }, likedCompanion ? '已移出她的最爱。' : '已记为她爱吃的菜。')}>
        <Heart size={13} fill={likedCompanion ? 'currentColor' : 'none'} />{petName}{likedCompanion ? '爱吃' : '也爱吃'}
      </button>
    </div>
    <div className="cw-chips">
      {data.session ? (
        <button className="cw-btn is-sm is-primary" disabled={busy}
          onClick={() => run('dining_add_dish', { sessionId: data.session!.id, dish: dish.name, notify: true }, '已把「' + dish.name + '」加到当前餐桌。')}>
          <Plus size={14} />加到当前餐桌
        </button>
      ) : (
        <button className="cw-btn is-sm" disabled={busy || (!inBasket && basket.length >= 6)}
          onClick={() => (inBasket ? removeFromBasket(dish.name) : addToBasket(dish.name))}>
          {inBasket ? '✓ 已在待摆菜篮' : '＋ 放进待摆菜篮'}
        </button>
      )}
      <button className="cw-btn is-sm" disabled={busy || items.every(i => i.have)} onClick={() => run('dining_shop', { dish: dish.id })}>一键配齐缺料</button>
      <button className="cw-btn is-sm is-primary" disabled={busy || !!data.session} onClick={() => start({ dish: dish.name })}>
        <CookingPot size={14} />{found ? '立刻再做' : '立刻下厨'}</button>
      <button className="cw-btn is-sm" disabled={busy || !!data.session} onClick={() => start({ dish: dish.name, mode: 'delivery' })}>叫这份外卖</button>
      {nbActive && nbActive.dishes.length < 6 && (
        <button type="button" className="cw-btn is-sm is-primary" disabled={busy || nbBusy} onClick={async () => {
          setNbBusy(true);
          setNbError('');
          try {
            const flavor = dish.flavors.slice(0, 3).join('、').slice(0, 24);
            await ctx.invoke('neighborhood_dining_add_dish', [{
              activityId: nbActive.activityId,
              expectedRevision: nbActive.revision,
              dish: { name: dish.name.slice(0, 24), ...(flavor ? { flavor } : {}) },
            }]);
            await neighborhood?.refresh();
            close();
            switchToTable?.();
          } catch (err) {
            setNbError(toErrorMessage(err));
          } finally {
            setNbBusy(false);
          }
        }}>
          <Plus size={14} />加到当前多宠餐桌
        </button>
      )}
      {!nbActive && !nbPending && sharedPeers.length > 0 && (
        <button type="button" className="cw-btn is-sm" disabled={busy || nbBusy} aria-expanded={invitingNb}
          onClick={() => {
            setInvitingNb(v => !v);
            if (!nbPeers.length && sharedPeers.length === 1) setNbPeers([sharedPeers[0].peerId]);
          }}>
          <Users size={14} />邀邻居一起做 / 吃
        </button>
      )}
      <button type="button" className="cw-btn is-sm" disabled={busy} aria-expanded={leaving}
        onClick={() => setLeaving(v => !v)}>🍱 留一份给她</button>
      {!found && nbBindings.length > 0 && !nbSnapshot?.paused && !nbSnapshot?.conflict && (
        <button type="button" className="cw-btn is-sm" disabled={busy || mailRecipeBusy} aria-expanded={mailRecipeOpen}
          onClick={async () => {
            const next = !mailRecipeOpen;
            setMailRecipeOpen(next);
            setMailRecipeError('');
            setMailRecipeBatch([]);
            setMailRecipeOpId('');
            if (!next) return;
            if (!mailRecipePeers.length) setMailRecipePeers([nbBindings[0].peerId]);
            if (!mailRecipeBody) setMailRecipeBody(`刚整理好「${dish.name}」的手抄做法，寄给你一起学做呀～`);
            setMailRecipePreview(null);
            setMailRecipeBusy(true);
            try {
              const res = await ctx.invoke<NeighborhoodRecipePreview>('neighborhood_recipe_preview', [{ dishId: dish.id }]);
              setMailRecipePreview(res);
            } catch (err) {
              setMailRecipeError(toErrorMessage(err));
            } finally {
              setMailRecipeBusy(false);
            }
          }}>
          <Mail size={14} />寄给邻居学做
        </button>
      )}
      <button className="cw-btn is-sm" disabled={busy || wanted} onClick={() => run('dining_wish_add', { dish: dish.name }, '已加入馋虫清单。')}>
        {wanted ? '已在清单' : '加入馋虫清单'}</button>
    </div>
    {mailRecipeOpen && !found && nbBindings.length > 0 && <div className="cw-card cw-stack-sm">
      <strong><Mail size={14} style={{ verticalAlign: '-2px', marginRight: 4 }} />通过红邮筒寄出手抄菜谱卡</strong>
      {mailRecipeError && <small role="alert" style={{ color: 'var(--cw-danger)' }}>{mailRecipeError}</small>}
      {mailRecipePreview && <RecipeCardPreview card={mailRecipePreview.card} warnings={mailRecipePreview.warnings} />}
      {mailRecipePreview && <>
        <div className="cw-chips">
          <small>寄给邻居：</small>
          {nbBindings.map(p => {
            const checked = mailRecipePeers.includes(p.peerId);
            return <button key={p.peerId} type="button" className="cw-chip" aria-pressed={checked}
              onClick={() => {
                setMailRecipePeers(checked ? mailRecipePeers.filter(id => id !== p.peerId) : [...mailRecipePeers, p.peerId]);
                setMailRecipeBatch([]);
                setMailRecipeOpId('');
              }}>
              <Avatar pet={p} />{checked ? '✓ ' : '＋ '}{p.displayName}
            </button>;
          })}
        </div>
        <input
          className="cw-input"
          maxLength={200}
          placeholder="给邻居捎句话…"
          value={mailRecipeBody}
          onChange={e => {
            setMailRecipeBody(e.target.value);
            setMailRecipeBatch([]);
            setMailRecipeOpId('');
          }}
        />
        <div className="cw-chips">
          <button
            type="button"
            className="cw-btn is-sm is-primary"
            disabled={mailRecipeBusy || !mailRecipePeers.length || !mailRecipeBody.trim()}
            onClick={() => void sendDishRecipeTo(mailRecipePeers)}
          >
            {mailRecipeBusy ? '寄送中…' : `寄出手抄菜谱（${mailRecipePeers.length} 位）`}
          </button>
          <button type="button" className="cw-btn is-sm is-ghost" disabled={mailRecipeBusy} onClick={() => setMailRecipeOpen(false)}>收起</button>
        </div>
      </>}
      {mailRecipeBatch.length > 0 && <div className="cw-stack-sm" role="status">
        {mailRecipeBatch.map(r => (
          <div key={r.peerId} className="cw-nb-between">
            <small>{r.name}：{r.ok ? '✓ 已寄出' : '✗ ' + (r.error || '投递失败')}</small>
            {!r.ok && <button type="button" className="cw-btn is-sm" disabled={mailRecipeBusy}
              onClick={() => void sendDishRecipeTo([r.peerId])}>重试</button>}
          </div>
        ))}
      </div>}
    </div>}
    {nbError && !invitingNb && <div role="alert" className="cw-banner is-error">{nbError}</div>}
    {invitingNb && !nbActive && !nbPending && sharedPeers.length > 0 && <div className="cw-card cw-stack-sm">
      <div className="cw-chips">
        <small>选择伙伴：</small>
        {sharedPeers.map(p => {
          const checked = selectedNbPeers.includes(p.peerId);
          return <button key={p.peerId} type="button" className="cw-chip" aria-pressed={checked}
            onClick={() => setNbPeers(checked ? selectedNbPeers.filter(id => id !== p.peerId) : [...selectedNbPeers, p.peerId])}>
            <Avatar pet={p} />{checked ? '✓ ' : '＋ '}{p.displayName}
          </button>;
        })}
      </div>
      <div className="cw-chips">
        <small>聚餐方式：</small>
        {([['cook', '自己下厨'], ['delivery', '叫外卖'], ['dine_out', '外面吃一顿']] as const).map(([m, label]) => (
          <button key={m} type="button" className="cw-chip" aria-pressed={nbMode === m} onClick={() => setNbMode(m)}>{label}</button>
        ))}
        <button type="button" className="cw-btn is-sm is-primary" disabled={busy || nbBusy || !selectedNbPeers.length}
          onClick={async () => {
            setNbBusy(true);
            setNbError('');
            try {
              const flavor = dish.flavors.slice(0, 3).join('、').slice(0, 24);
              await ctx.invoke('neighborhood_dining_create', [{
                peerIds: selectedNbPeers,
                title: `${nbMode === 'cook' ? '一起做' : nbMode === 'delivery' ? '一起点' : '一起吃'} · ${dish.name}`.slice(0, 60),
                dishes: [{ name: dish.name.slice(0, 24), ...(flavor ? { flavor } : {}) }],
                mode: nbMode,
                ownerJoined: true,
                ...(nbMode === 'dine_out' && nbPlaceName.trim() ? { placeName: nbPlaceName.trim().slice(0, 60) } : {}),
                ...(nbMode === 'delivery' && nbDeliveryNote.trim() ? { deliveryNote: nbDeliveryNote.trim().slice(0, 200) } : {}),
              }]);
              await neighborhood?.refresh();
              close();
              switchToTable?.();
            } catch (err) {
              setNbError(toErrorMessage(err));
            } finally {
              setNbBusy(false);
            }
          }}>发出多宠聚餐邀请</button>
      </div>
      {nbMode === 'delivery' && (
        <input className="cw-input" maxLength={200} placeholder="外卖备注（选填，最多 200 字，如少油/分装）"
          value={nbDeliveryNote} onChange={e => setNbDeliveryNote(e.target.value)} />
      )}
      {nbMode === 'dine_out' && (
        <input className="cw-input" maxLength={60} placeholder="去哪家店吃（选填，最多 60 字）"
          value={nbPlaceName} onChange={e => setNbPlaceName(e.target.value)} />
      )}
      {nbError && <small role="alert" style={{ color: 'var(--cw-danger)' }}>{nbError}</small>}
    </div>}
    {leaving && <LeaveLeftoverForm ctx={ctx} data={data} run={run} busy={busy} petName={petName} initialDish={dish.name}
      onDone={() => setLeaving(false)} onCancel={() => setLeaving(false)} />}
    {data.session && <small>餐桌正开着，可以直接点「加到当前餐桌」加一道菜。</small>}
    <DishSticker {...props} hasSticker={!!(sticker || data.stickers?.[dish.id])} />
    {!dish.secret && <div className="cw-chips cw-outing-rule">
      <button className="cw-btn is-sm" disabled={busy} onClick={() => { close(); edit(dish); }}>{custom ? '编辑私房菜' : '编辑这道菜'}</button>
      {(custom || data.customDishes.overrides[dish.id]) && <DeleteButton label={custom ? '删除私房菜' : '恢复原食谱'} busy={busy}
        detail={custom ? '删除私房菜「' + dish.name + '」？已归档的食记会保留。' : '恢复「' + dish.name + '」为默认公开食谱？自定义修改将被清除，已归档的食记会保留。'} remove={async () => {
          if (await run('dining_dish_delete', { dishId: dish.id }, custom ? '已删除私房菜。' : '已恢复原公开食谱。')) close();
        }} />}
    </div>}
    <Notes {...props} />
  </OutingDialog>;
}

type Collection = 'public' | 'secret' | 'private';

export function SecretWall({ data, open }: Pick<DiningProps, 'data'> & { open: (dish: DiningDish) => void }) {
  return <div className="cw-outing-grid">
    {data.secretCatalog.map((card, index) => {
      const found = data.unlockedSecrets[card.id];
      return found && 'name' in card
        ? <button key={card.id} className="cw-card cw-stack-sm cw-outing-link cw-dining-gold" onClick={() => open(card)}>
          <small>✦ {card.group} · {localDateTime(found.unlockedAt).slice(0, 10)} 解锁</small>
          <strong className="cw-outing-title">{card.name}</strong><span>{card.story}</span>
        </button>
        : <article className="cw-card cw-stack-sm cw-dining-locked" key={card.id}>
          <small>{card.group} · 第 {index + 1} 格</small><strong><LockKeyhole size={15} /> ???</strong><span>{card.clue}</span>
        </article>;
    })}
  </div>;
}

type DishSelection = { dish: DiningDish; stats?: DishStats };

export function DishCard({ dish: d, stickerUrls, controls, open }: {
  dish: DiningMenuResult['dishes'][number]; stickerUrls?: DiningMenuResult['stickerUrls'];
  controls: DiningProps; open: (selection: DishSelection) => void;
}) {
  const { data, busy, run, basket = [], addToBasket, removeFromBasket, petName = '伴侣' } = controls;
  const stats = d.dishStats ?? data.dishStats?.[d.id];
  const inBasket = basket.includes(d.name);
  const liked = stats?.likedByOwner ?? false;
  return <article className="cw-card cw-stack-sm cw-dining-dish">
    <button type="button" className="cw-outing-link cw-stack-sm cw-dining-dish-body" onClick={() => open({ dish: d, stats })}>
      <div className="cw-outing-row">
        <small>{categories[d.category]} · {d.cuisine} · {d.temp}</small>
        {stats && <span className="cw-dining-match">契合 {stats.matchScore}%</span>}
      </div>
      <div className="cw-outing-row cw-dining-dish-title">
        <strong className="cw-outing-title">{d.name}</strong>
        <DishStickerThumb src={stickerUrls?.[d.id] ?? data.stickerUrls?.[d.id]} name={d.name} />
      </div>
      <span className="cw-outing-cut">{d.bite}</span>
      <DishTags dish={d} />
      <div className="cw-chips">
        <small>{d.flavors.slice(0, 3).join(' · ')}</small>
        <span className="cw-dining-stat-tag">{stats && stats.eatCount > 0 ? '吃过 ' + stats.eatCount + ' 次' : '未尝鲜'}</span>
        {stats?.avgRating != null && <span className="cw-dining-stat-tag">★ {stats.avgRating}</span>}
        {stats?.likedByCompanion && <span className="cw-dining-stat-tag is-love">{petName}爱吃</span>}
        <span className={'cw-dining-tag' + (d.missing.length ? ' is-missing' : '')}>
          {d.missing.length ? '缺 ' + d.missing.length + ' 样' : '✓ 现能做'}
        </span>
      </div>
    </button>
    <div className="cw-outing-row cw-dining-dish-foot">
      <button type="button" className="cw-chip" aria-pressed={liked} disabled={busy}
        onClick={() => run('dining_dish_like', { dishId: d.id, target: 'owner', liked: !liked }, liked ? '已取消收藏。' : '已加入我的最爱。')}>
        <Heart size={13} fill={liked ? 'currentColor' : 'none'} />{liked ? '最爱' : '喜欢'}
      </button>
      {data.session ? (
        <button type="button" className="cw-chip" disabled={busy}
          onClick={() => run('dining_add_dish', { sessionId: data.session!.id, dish: d.name, notify: true }, '已加到当前餐桌。')}>
          ＋ 加到餐桌
        </button>
      ) : (
        <button type="button" className="cw-chip" aria-pressed={inBasket} disabled={!inBasket && basket.length >= 6}
          onClick={() => (inBasket ? removeFromBasket(d.name) : addToBasket(d.name))}>
          {inBasket ? '✓ 已在菜篮' : '＋ 加入这一桌'}
        </button>
      )}
    </div>
  </article>;
}

export function MenuTab(props: DiningProps & { initialQuery?: string }) {
  const { data, initialQuery } = props;
  const initSection: Collection = initialQuery && data.customDishes.custom.some(d => d.name === initialQuery || d.id === initialQuery)
    ? 'private'
    : 'public';
  const [section, setSection] = useState<Collection>(initSection);
  const [filter, setFilter] = useState<DiningMenuInput>(() => ({
    sort: 'relevance',
    ...(initialQuery ? { query: initialQuery } : {}),
  }));
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<DishSelection>();
  const top = useRef<HTMLDivElement>(null);
  const { result, error } = useMenu(props, section === 'secret' ? null : { ...filter, collection: section, page, pageSize: 12 });
  const total = result?.total;
  useEffect(() => {
    if (total !== undefined && page > 1 && (page - 1) * 12 >= total) setPage(Math.max(1, Math.ceil(total / 12)));
  }, [page, total]);
  function update(next: DiningMenuInput) {
    setFilter(prev => ({ ...prev, ...next }));
    setPage(1);
  }

  const unlocked = data.secretCatalog.filter(d => data.unlockedSecrets[d.id] && 'name' in d).length;
  const count = data.stats.total - unlocked - data.customDishes.custom.length;
  const cuisineOptions = useMemo(() => Object.fromEntries([
    ['', '全部菜系'],
    ...(data.stats.cuisines ?? []).map(c => [c, c]),
  ]), [data.stats.cuisines]);
  const ingredientOptions = useMemo(() => Object.fromEntries([
    ['', '不限主食材'],
    ...data.ingredients.map(i => [i.id, i.name]),
  ]), [data.ingredients]);
  const activeStatusOptions = useMemo(() => ({
    ...statusOptions,
    seasonal: data.seasonal ? '今日节令 · ' + data.seasonal.tag : statusOptions.seasonal,
  }), [data.seasonal]);

  return <div className="cw-stack" ref={top}>
    <Choices label="图鉴分栏" value={section} change={key => { setSection(key); setFilter({ sort: 'relevance' }); setPage(1); }}
      options={{ public: '公开食谱图鉴 · ' + count, secret: '隐藏彩蛋墙 · 已解锁 ' + unlocked + ' / ' + data.secretCatalog.length,
        private: '我的私房菜 · ' + data.customDishes.custom.length }} />
    {section === 'secret' ? <SecretWall data={data} open={dish => setSelected({ dish })} /> : <>
      <div className="cw-stack-sm cw-dining-filter-bar">
        <div className="cw-outing-row cw-outing-filters">
          <input type="search" className="cw-input" aria-label="搜索菜谱" placeholder="菜名、标签、食材、菜系、风味…" value={filter.query ?? ''}
            onChange={e => update({ query: e.target.value })} />
          <SelectField label="食谱分类" options={{ '': '全部分类', ...categories }} value={filter.category === 'secret' ? '' : filter.category ?? ''}
            change={category => update({ category: category || undefined })} />
          <SelectField label="菜系" options={cuisineOptions} value={filter.cuisine ?? ''}
            change={cuisine => update({ cuisine: cuisine || undefined })} />
          <SelectField label="餐段" options={{ '': '全部餐段', ...DINING_SLOTS }} value={filter.mealSlot ?? ''}
            change={mealSlot => update({ mealSlot: mealSlot || undefined })} />
          <SelectField label="冷热" options={{ '': '不限冷热', 热: '热', 温: '温', 凉: '凉', 冰: '冰' }} value={filter.temp ?? ''}
            change={temp => update({ temp: temp || undefined })} />
          <SelectField label="主打风味" options={tasteAxisOptions} value={filter.tasteAxis ?? ''}
            change={tasteAxis => update({ tasteAxis: tasteAxis || undefined })} />
        </div>
        <div className="cw-outing-row cw-outing-filters">
          <Choices label="菜品状态筛选" options={activeStatusOptions} value={filter.status ?? ''}
            change={status => update({ status: status || undefined, inFridge: status === 'in_fridge' ? true : undefined })} />
          <div className="cw-chips">
            <SelectField label="按食材筛选" options={ingredientOptions} value={filter.ingredient ?? ''}
              change={ingredient => update({ ingredient: ingredient || undefined })} />
            <SelectField label="排序方式" options={sortOptions} value={filter.sort ?? 'relevance'}
              change={sort => update({ sort })} />
          </div>
        </div>
      </div>
      {error ? <div className="cw-banner is-error">{error}</div> : !result ? <div className="cw-empty">翻找食谱中…</div>
        : !result.total ? <div className="cw-empty">{section === 'private' ? '没找到私房菜，点右上角记一道吧。' : '没找到匹配的菜，换个条件试试。'}</div>
        : <>
          <div className="cw-outing-grid">
            {result.dishes.map(d => <DishCard key={d.id} dish={d} stickerUrls={result.stickerUrls}
              controls={props} open={setSelected} />)}
          </div>
          <PaginationBar page={page} pageSize={12} totalItems={result.total} unitLabel="道"
            onPageChange={p => { setPage(p); top.current?.scrollIntoView({ block: 'start' }); }} />
        </>}
    </>}
    {selected && <DishDetail {...props} dish={selected.dish} stats={selected.stats}
      stickerUrl={result?.stickerUrls?.[selected.dish.id]} close={() => setSelected(undefined)} />}
  </div>;
}
