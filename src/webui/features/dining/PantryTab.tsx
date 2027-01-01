import { useEffect, useRef, useState } from 'react';
import { Apple, ChevronDown, Flame, MapPin, Plus, Refrigerator, Search, ShoppingBag, ShoppingBasket, Snowflake, Star, Trash2, Wheat, X } from 'lucide-react';
import { evaluateFreshness, ingredientsById } from '../../../dining/ingredients.ts';
import { isDrinkName } from '../../../dining/types.ts';
import type { DiningMarket, Ingredient, MarketKind, Zone } from '../../api/types.ts';
import { toErrorMessage } from '../../api/client.ts';
import { confirmAction } from '../../utils/hooks.ts';
import { localDateTime, OutingDialog } from '../outing/Shared.tsx';
import type { DiningProps } from './DiningView.tsx';
import type { NeighborhoodSnapshot } from '../../../neighborhood/shared-types';
import { GiftCard } from '../neighborhood/MailboxView';
import { FridgeSection } from '../neighborhood/FridgeSection';
import { useNeighborhoodStream } from '../neighborhood/useNeighborhoodStream';
import { Choices, ClaimLeftoverAction, DeleteButton, DishStickerThumb, ingredientGroups, IngredientPicker, LeaveLeftoverForm, MarketPhotoStrip, Notes, SelectField } from './Shared.tsx';

const zones = [
  ['fridge', '冷藏鲜食', Apple], ['freezer', '冷冻囤货', Snowflake], ['pantry', '常温与灵魂料', Wheat],
] as const;
const zoneLabels: Record<Zone, string> = { fridge: '冷藏鲜食', freezer: '冷冻囤货', pantry: '常温与灵魂料' };
const labels = { fresh: '新鲜', steady: '新鲜', soon: '这两天吃', urgent: '快放不住啦' };
const marketKinds: Record<MarketKind, string> = {
  all: '全部生鲜',
  market: '菜市场',
  supermarket: '生鲜超市',
  fruit: '水果店',
  bakery: '烘焙坊',
};

function CustomIngredientsSection({ data, run, busy }: DiningProps) {
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string>();
  const [name, setName] = useState('');
  const [group, setGroup] = useState<Ingredient['group']>('veg');
  const [defaultZone, setDefaultZone] = useState<Zone>('fridge');
  const [aliases, setAliases] = useState('');
  const customList = data.ingredients.filter(i => !ingredientsById.has(i.id));

  function resetForm() {
    setEditingId(undefined);
    setName('');
    setGroup('veg');
    setDefaultZone('fridge');
    setAliases('');
  }

  function startEdit(item: Ingredient) {
    setEditingId(item.id);
    setName(item.name);
    setGroup(item.group);
    setDefaultZone(item.defaultZone);
    setAliases(item.aliases.join('、'));
    setOpen(true);
  }

  return <section className="cw-stack-sm cw-outing-rule">
    <div className="cw-outing-row">
      <button type="button" className="cw-chip" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Plus size={14} />自定义食材管理（已有 {customList.length} 种）<ChevronDown size={14} />
      </button>
      <small>内置 {data.ingredients.length - customList.length} 种大类食材</small>
    </div>
    {open && <div className="cw-stack-sm cw-outing-basket">
      <form className="cw-stack-sm" onSubmit={async e => {
        e.preventDefault();
        if (!name.trim()) return;
        const parsedAliases = aliases.split(/[、,，\s]+/).map(s => s.trim()).filter(Boolean);
        const ok = await run('dining_ingredient_save', {
          id: editingId,
          name: name.trim(),
          group,
          defaultZone,
          aliases: parsedAliases,
        }, editingId ? '已更新自定义食材。' : '已新增自定义食材。');
        if (ok) resetForm();
      }}>
        <div className="cw-chips">
          <input className="cw-input cw-outing-fill" aria-label="食材名称" placeholder="食材名，如螺蛳粉料包、潮汕牛肉丸…"
            maxLength={40} value={name} onChange={e => setName(e.target.value)} />
          <SelectField label="食材分组" options={ingredientGroups} value={group} change={setGroup} />
          <SelectField label="默认存放层" options={zoneLabels} value={defaultZone} change={setDefaultZone} />
        </div>
        <div className="cw-chips">
          <input className="cw-input cw-outing-fill" aria-label="食材别名" placeholder="别名（选填，顿号或逗号分隔）"
            maxLength={120} value={aliases} onChange={e => setAliases(e.target.value)} />
          <button className="cw-btn is-sm is-primary" disabled={busy || !name.trim()}>
            {editingId ? '保存修改' : '新增食材'}
          </button>
          {editingId && <button type="button" className="cw-btn is-sm" onClick={resetForm}>取消</button>}
        </div>
      </form>
      {customList.length > 0 && <div className="cw-chips">
        {customList.map(item => <span key={item.id} className="cw-dining-stock">
          <button type="button" className="cw-btn is-sm is-ghost" onClick={() => startEdit(item)}>
            {item.name} · {ingredientGroups[item.group]}
          </button>
          <DeleteButton label="删除" busy={busy} detail={'删除自定义食材「' + item.name + '」？'}
            remove={() => run('dining_ingredient_delete', { ingredientId: item.id }, '已删除食材「' + item.name + '」。')} />
        </span>)}
      </div>}
    </div>}
  </section>;
}

export function MarketCard({ item: m, ctx, data, run, busy, imggen, selectedMarket, onPickMarket, bindScene }:
  Pick<DiningProps, 'ctx' | 'data' | 'run' | 'busy' | 'imggen'> & {
    item: DiningMarket; selectedMarket?: string; onPickMarket: (name: string) => void;
    bindScene: (market: DiningMarket, title: string) => Promise<void>;
  }) {
  const favorite = data.pantry.favoriteMarket;
  const isFav = favorite?.name === m.name;
  const saved = data.savedMarkets.find(s => s.name === m.name);
  const market = { ...m, sceneRef: m.sceneRef || (isFav && favorite.sceneRef) || saved?.sceneName };
  const distance = m.distanceM === undefined ? '' : m.distanceM < 1000 ? m.distanceM + ' m' : (m.distanceM / 1000).toFixed(1) + ' km';
  return <article className="cw-card cw-stack-sm cw-dining-market-card">
    <div className="cw-outing-row">
      <strong className="cw-outing-title">{m.name}</strong>
      <span>{[distance, m.rating && '★ ' + m.rating].filter(Boolean).join(' · ')}</span>
    </div>
    <div>{m.address || '地址暂未标注'}</div>
    <small>营业时间 · {m.businessHours || '暂未标注'}</small>
    {!!m.photos.length && <MarketPhotoStrip ctx={ctx} title={m.name} address={m.address}
      photos={m.photos} imggen={imggen} onSavedRef={title => void bindScene(market, title)} />}
    {market.sceneRef && <small>场景参考图 · {market.sceneRef}</small>}
    <div className="cw-chips">
      <button type="button" className="cw-btn is-primary" aria-pressed={selectedMarket === m.name}
        onClick={() => onPickMarket(m.name)}>这次去这家</button>
      <button type="button" className="cw-btn" aria-pressed={isFav} disabled={busy || isFav}
        onClick={() => run('dining_favorite_market_set', { market }, '已将「' + m.name + '」设为常去菜场。')}>
        {isFav ? '★ 已设为常去' : '★ 设为常去'}
      </button>
      <button type="button" className="cw-btn" disabled={busy || !!saved}
        onClick={() => run('dining_market_collect_outing', { market }, '已将「' + m.name + '」收录到漫游买菜地点。')}>
        {saved ? '✓ 已收录买菜地点' : '📍 收录到漫游买菜地点'}
      </button>
    </div>
  </article>;
}

function NearbyMarketsSection({
  ctx, data, run, busy, imggen, nearbyEnabled, selectedMarket, onPickMarket, error: actionError, notice,
}: DiningProps & { selectedMarket?: string; onPickMarket: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  const [area, setArea] = useState('');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<MarketKind>('all');
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [markets, setMarkets] = useState<DiningMarket[]>([]);
  const favorite = data.pantry.favoriteMarket;

  async function bindScene(market: DiningMarket, sceneRef: string) {
    const updated = { ...market, sceneRef };
    setMarkets(items => items.map(m => m.name === market.name ? { ...m, sceneRef } : m));
    if (favorite?.name === market.name) {
      await run('dining_favorite_market_set', { market: updated }, '已绑定常去菜场场景参考图。');
    }
    if (data.savedMarkets.some(saved => saved.name === market.name)) {
      await run('dining_market_collect_outing', { market: updated }, '已更新漫游买菜地点的场景参考图。');
    }
  }

  const searchReqRef = useRef(0);

  async function searchMarkets() {
    if (searching) return;
    const reqId = ++searchReqRef.current;
    setSearching(true);
    setError('');
    setInfo('');
    try {
      const res = await ctx.invoke('dining_nearby_markets', [{
        area: area.trim() || undefined,
        query: query.trim() || undefined,
        kind,
      }]);
      if (reqId !== searchReqRef.current) return;
      if (!res.ok) {
        setError(res.message);
        setMarkets([]);
      } else {
        setMarkets(res.markets);
        setInfo(res.message);
      }
    } catch (err) {
      if (reqId === searchReqRef.current) setError(toErrorMessage(err));
    } finally {
      if (reqId === searchReqRef.current) setSearching(false);
    }
  }

  return <section className="cw-stack-sm cw-outing-rule">
    {favorite && <article className="cw-stack-sm cw-dining-market-card is-favorite">
      <div className="cw-outing-row">
        <div>
          <strong><Star size={14} fill="currentColor" /> 常去菜场 · {favorite.name}</strong>
          <div><small>{[favorite.address, favorite.businessHours, favorite.sceneRef && '已存场景图：' + favorite.sceneRef].filter(Boolean).join(' · ')}</small></div>
        </div>
        <div className="cw-chips">
          <button type="button" className="cw-chip" aria-pressed={selectedMarket === favorite.name}
            onClick={() => onPickMarket(favorite.name)}>这次去这家</button>
          <button type="button" className="cw-btn is-sm is-ghost" disabled={busy}
            onClick={() => run('dining_favorite_market_set', { market: null }, '已取消常去菜场。')}>取消常去</button>
        </div>
      </div>
      {favorite.photos?.length ? <MarketPhotoStrip ctx={ctx} title={favorite.name} address={favorite.address}
        photos={favorite.photos} imggen={imggen}
        onSavedRef={title => void bindScene(favorite, title)} /> : null}
    </article>}

    <button type="button" className="cw-btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <MapPin size={16} />探索附近真实菜市场 / 超市
    </button>
    {!!data.savedMarkets.length && <div className="cw-stack-sm">
      <strong>已收录买菜地点</strong>
      <div className="cw-chips">
        {data.savedMarkets.map(m => <button type="button" className="cw-chip" key={m.id}
          title={[m.address, m.businessHours].filter(Boolean).join(' · ')} aria-pressed={selectedMarket === m.name}
          onClick={() => onPickMarket(m.name)}>{m.name}</button>)}
      </div>
    </div>}

    {open && <OutingDialog title="探索附近真实菜市场 / 超市" variant="is-dining-market" close={() => setOpen(false)}>
      {!nearbyEnabled ? (
        <div className="cw-outing-basket">
          <small>在「设置 → 附近实景」配置高德地图 Key 或定位后，就能直接搜你家附近的真实菜市场、生鲜超市与水果店，看实景照片并一键存为生图场景参考图。</small>
        </div>
      ) : (
        <div className="cw-stack">
          <Choices label="菜场类型" options={marketKinds} value={kind} change={setKind} />
          <form className="cw-dining-market-search" onSubmit={e => { e.preventDefault(); void searchMarkets(); }}>
            <input className="cw-input cw-outing-fill" aria-label="城市或商圈" placeholder="城市或商圈（留空按默认位置）"
              maxLength={60} value={area} onChange={e => setArea(e.target.value)} />
            <input className="cw-input cw-outing-fill" aria-label="菜场关键词" placeholder="关键词，如农贸市场、盒马、水果店…"
              maxLength={60} value={query} onChange={e => setQuery(e.target.value)} />
            <button className="cw-btn is-sm is-primary" disabled={searching}>
              <Search size={14} />{searching ? '搜索中…' : '搜附近'}
            </button>
          </form>
          {error && <div className="cw-banner is-error">{error}</div>}
          <Notes error={actionError} notice={notice} />
          {info && <small>{info}</small>}
          {markets.length > 0 && <div className="cw-stack-sm cw-dining-market-list">
            {markets.map(m => <MarketCard key={m.id || m.name} item={m} ctx={ctx} data={data} run={run} imggen={imggen}
              busy={busy} selectedMarket={selectedMarket} bindScene={bindScene}
              onPickMarket={name => { onPickMarket(name); setOpen(false); }} />)}
          </div>}
        </div>
      )}
    </OutingDialog>}
  </section>;
}

function LeftoverShelf({ ctx, data, run, busy, petName }: Pick<DiningProps, 'ctx' | 'data' | 'run' | 'busy' | 'petName'>) {
  const [leaving, setLeaving] = useState(false);
  const leftovers = data.pantry.leftovers.filter(item => item.eatenAt === undefined);
  const groups = [
    { title: '她留给我的', items: leftovers.filter(item => item.target !== 'companion') },
    { title: '我留给她的', items: leftovers.filter(item => item.target === 'companion') },
  ];
  return <section className="cw-stack-sm cw-dining-shelf is-leftover">
    <div className="cw-outing-row">
      <div className="cw-chips"><b>🍱 暖心留饭格</b><small>{leftovers.length} 份</small></div>
      <button type="button" className="cw-chip" aria-expanded={leaving} disabled={busy}
        onClick={() => setLeaving(v => !v)}><Plus size={13} />给她留一份</button>
    </div>
    {leaving && <LeaveLeftoverForm ctx={ctx} data={data} run={run} busy={busy} petName={petName}
      onDone={() => setLeaving(false)} onCancel={() => setLeaving(false)} />}
    {!leftovers.length && !leaving && <small>留饭格空着，平时也能随时单独给她留一份，或共餐时把好吃的留在这里</small>}
    {groups.map(({ title, items }) => items.length > 0 && <section className="cw-stack-sm" key={title}>
      <strong>{title}</strong>
      {items.map(item => {
        const dishId = item.dishId ?? item.dish?.id;
        const forHer = item.target === 'companion';
        return <article className="cw-stack-sm cw-dining-leftover" key={item.id}>
          <div className="cw-outing-row">
            <div className="cw-chips">
              <DishStickerThumb src={dishId && data.stickerUrls?.[dishId]} name={item.dishName} size={28} />
              <b>{item.dishName}</b>
            </div>
            {forHer && <span className="cw-dining-tag">等她热着吃</span>}
          </div>
          {item.note && <div className="cw-outing-quote">{item.note}</div>}
          <div className="cw-outing-row">
            <small>{localDateTime(item.createdAt)}</small>
            {forHer && <DeleteButton label="收回" busy={busy} detail={'收回留给她的「' + item.dishName + '」？'}
              remove={() => run('dining_leftover_remove', { leftoverId: item.id }, '已收回留给她的这一份。')} />}
          </div>
          {!forHer && <ClaimLeftoverAction leftoverId={item.id} dishName={item.dishName} busy={busy} run={run} />}
        </article>;
      })}
    </section>)}
  </section>;
}

interface ShelfProps {
  initialSnapshot?: NeighborhoodSnapshot;
  refreshPantry?(): Promise<void>;
}

function NeighborShelf({ ctx, data, initialSnapshot, refreshPantry }: Pick<DiningProps, 'ctx' | 'data'> & ShelfProps) {
  const { snapshot, refresh, error } = useNeighborhoodStream(ctx, initialSnapshot);
  const gifts = snapshot?.mails.filter(m => m.direction === 'in' && m.gift && !m.tastedAt);
  const received = snapshot?.fridge?.transfers.find(t => t.takerPeerId === snapshot.identity.peerId && t.status === 'received')?.transferId;
  const previous = useRef(received);
  const stock = data.pantry.items.map(i => i.id + ':' + i.qty).join(',');
  const lastStock = useRef(stock);
  // 领取结果可能晚于 RPC 返回。买菜或用掉库存后也需刷新共享格的食材选择器。
  useEffect(() => {
    if (received && previous.current !== received) void refreshPantry?.();
    previous.current = received;
  }, [received, refreshPantry]);
  useEffect(() => {
    if (lastStock.current !== stock) void refresh();
    lastStock.current = stock;
  }, [stock, refresh]);
  return <>
    {!!gifts?.length && <section className="cw-stack-sm cw-dining-shelf">
      <b>🎁 邻居捎来的</b>
      {gifts.map(mail => <GiftCard key={mail.id} ctx={ctx} refresh={refresh} mail={mail} petName={snapshot?.identity.displayName} shelf />)}
    </section>}
    {error && <small role="alert">{error}</small>}
    {snapshot?.fridge?.enabled && <section className="cw-stack-sm cw-dining-shelf">
      <FridgeSection compact ctx={ctx} data={snapshot} refresh={refresh} refreshPantry={refreshPantry} />
    </section>}
  </>;
}

export function PantryTab(props: DiningProps & ShelfProps & { neighborhoodEnabled?: boolean }) {
  const { ctx, data, run, busy, navigate, petName = '伴侣', cookUrgentIngredients } = props;
  const [cart, setCart] = useState<string[]>([]);
  const [cartQty, setCartQty] = useState<Record<string, number>>({});
  const [dish, setDish] = useState('');
  const [shopNote, setShopNote] = useState('');
  const [pickedMarket, setPickedMarket] = useState<string>();
  const [cleaningUrgent, setCleaningUrgent] = useState(false);
  const [activePantryItemId, setActivePantryItemId] = useState('');
  const [pantryActionNote, setPantryActionNote] = useState('');
  const { pantry, ingredients, market, activeMarketTrip: trip } = data;
  const activeMarketName = pickedMarket || pantry.favoriteMarket?.name || market.name;
  const nowMs = Date.now();
  const fridgeItems = pantry.items.filter(i => i.zone === 'fridge');
  const urgentItems = fridgeItems.filter(i => evaluateFreshness(i, nowMs) === 'urgent');
  const expiringItems = fridgeItems.filter(i => {
    const f = evaluateFreshness(i, nowMs);
    return f === 'urgent' || f === 'soon';
  });

  async function clearUrgentItems() {
    if (!urgentItems.length || cleaningUrgent || busy) return;
    const ok = await confirmAction(
      ctx,
      '清理快放不住的食材',
      `确认从冷藏层批量移除 ${urgentItems.length} 份快放不住的食材（${urgentItems.slice(0, 4).map(i => i.name).join('、')}${urgentItems.length > 4 ? '等' : ''}）吗？`,
    );
    if (!ok) return;
    setCleaningUrgent(true);
    try {
      for (const item of urgentItems) {
        await run('dining_pantry_remove', { itemId: item.id }, '已批量清理快放不住的食材。');
      }
    } finally {
      setCleaningUrgent(false);
    }
  }

  function updateCart(nextIds: string[]) {
    setCart(nextIds);
    setCartQty(prev => {
      const next: Record<string, number> = {};
      for (const id of nextIds) next[id] = prev[id] ?? 1;
      return next;
    });
  }

  function stepCartQty(id: string, delta: number) {
    const nextQty = (cartQty[id] ?? 1) + delta;
    if (nextQty <= 0) {
      updateCart(cart.filter(item => item !== id));
      return;
    }
    setCartQty(prev => ({ ...prev, [id]: Math.min(20, nextQty) }));
  }

  const totalCartUnits = cart.reduce((sum, id) => sum + (cartQty[id] ?? 1), 0);

  async function submitCart(tripMode?: 'together' | 'companion') {
    if (!cart.length) return;
    const expanded = cart.flatMap(id => Array.from({ length: cartQty[id] ?? 1 }, () => id));
    const ok = await run('dining_shop', {
      ingredients: expanded,
      marketName: activeMarketName,
      note: shopNote.trim() || undefined,
      ...(tripMode ? { notify: true, tripMode } : {}),
    }, tripMode === 'together'
      ? `已叫上${petName}一起去「${activeMarketName}」买菜啦。`
      : tripMode === 'companion'
        ? `已让${petName}去「${activeMarketName}」采买。`
        : '买好放进冰箱啦。');
    if (ok) {
      setCart([]);
      setCartQty({});
      setShopNote('');
    }
  }

  return <>
    {trip && <section className="cw-card cw-outing-row cw-dining-market-live">
      <div>
        <strong className="cw-outing-title">🛍️ 正在「{trip.placeName}」买菜</strong>
        <div><small>{[trip.spot, trip.companion ? '同行中' : '独行中'].filter(Boolean).join(' · ')}</small></div>
      </div>
      <button type="button" className="cw-btn is-sm is-primary" onClick={() => navigate?.('outing')}>
        {trip.companion ? '去漫游现场看看 →' : '去漫游现场陪她买菜 →'}
      </button>
    </section>}
    <div className="cw-dining-columns">
      <section className="cw-stack cw-card">
        <strong className="cw-outing-title"><Refrigerator size={17} /> 家里的冰箱</strong>
        <small>盐糖油醋葱姜蒜等基础调料默认常驻厨房调料架，无需购买；她做饭或盘点冰箱时也会直接用到这里的食材</small>
        {zones.map(([key, title, Icon]) => {
          const items = pantry.items.filter(i => i.zone === key).sort((a, b) => a.boughtAt - b.boughtAt);
          return <section key={key} className={'cw-stack-sm cw-dining-shelf is-' + key}>
            <div className="cw-outing-row">
              <div className="cw-chips">
                <Icon size={16} /><b>{title}</b><small>{items.length} 份</small>
                {key === 'fridge' && expiringItems.length > 0 && (
                  <small className="is-urgent">临期 {expiringItems.length} 份</small>
                )}
              </div>
              {key === 'fridge' && expiringItems.length > 0 && (
                <div className="cw-chips">
                  {!data.session && cookUrgentIngredients && (
                    <button type="button" className="cw-btn is-sm" disabled={busy || cleaningUrgent}
                      onClick={() => cookUrgentIngredients(expiringItems.map(i => i.ingredientId))}>
                      <Flame size={13} />拿临期去乱炖 →
                    </button>
                  )}
                  {urgentItems.length > 0 && (
                    <button type="button" className="cw-btn is-sm is-ghost" disabled={busy || cleaningUrgent}
                      onClick={() => void clearUrgentItems()}>
                      <Trash2 size={13} />清理快放不住的（{urgentItems.length}）
                    </button>
                  )}
                </div>
              )}
            </div>
            {!items.length && <small>这层还空着，去菜场挑几样吧。</small>}
            <div className="cw-chips cw-dining-bin">
              {items.map(item => {
                const freshness = evaluateFreshness(item, nowMs);
                const selected = activePantryItemId === item.id;
                return <span className="cw-dining-stock" key={item.id}
                  style={selected ? { borderColor: 'var(--cw-accent)', boxShadow: '0 0 0 1px var(--cw-accent)' } : undefined}
                  title={[item.sourceMarket, '点击可随手吃/喝掉或喊她帮忙弄'].filter(Boolean).join(' · ')}>
                  <button type="button" className="cw-btn is-sm is-ghost" style={{ padding: '0 2px', minHeight: 'auto' }}
                    aria-expanded={selected} disabled={busy || cleaningUrgent}
                    onClick={() => {
                      setActivePantryItemId(selected ? '' : item.id);
                      setPantryActionNote('');
                    }}>
                    {item.name}{item.qty > 1 && ' × ' + item.qty}
                  </button>
                  {key === 'fridge' && <small className={'is-' + freshness}>{labels[freshness]}</small>}
                  <button type="button" className="cw-btn is-sm is-ghost" disabled={busy || cleaningUrgent} aria-label={'移除' + item.name}
                    onClick={async () => {
                      if (!await confirmAction(ctx, '移除食材', `确认把「${item.name}」从冰箱里移除吗？`)) return;
                      if (selected) setActivePantryItemId('');
                      await run('dining_pantry_remove', { itemId: item.id }, '已移除' + item.name);
                    }}><X size={13} /></button>
                </span>;
              })}
            </div>
            {(() => {
              const activeItem = items.find(i => i.id === activePantryItemId);
              if (!activeItem) return null;
              const drink = isDrinkName(activeItem.name);
              return <div className="cw-stack-sm cw-outing-basket">
                <div className="cw-outing-row">
                  <small>
                    已选 <b>{activeItem.name}</b>
                    {activeItem.sourceMarket ? ` · 来自${activeItem.sourceMarket}` : ''}
                    {` · 剩余 ${activeItem.qty} 份`}
                  </small>
                  <button type="button" className="cw-btn is-sm is-ghost" disabled={busy}
                    onClick={() => setActivePantryItemId('')}>收起</button>
                </div>
                <input className="cw-input" maxLength={200} value={pantryActionNote} disabled={busy}
                  aria-label={'关于' + activeItem.name + '的附言'}
                  placeholder={drink ? '顺口跟她说一句（选填），如：烤面包有点干，帮我热一杯吧~' : '顺口跟她说一句（选填），如：趁新鲜吃两颗~'}
                  onChange={e => setPantryActionNote(e.target.value)} />
                <div className="cw-chips">
                  <button type="button" className="cw-btn is-sm is-primary" disabled={busy || cleaningUrgent}
                    onClick={async () => {
                      const ok = await run('dining_pantry_use', {
                        itemId: activeItem.id, mode: 'eat', note: pantryActionNote.trim() || undefined,
                      });
                      if (ok) {
                        setPantryActionNote('');
                        if (activeItem.qty <= 1) setActivePantryItemId('');
                      }
                    }}>
                    {drink ? '🥛 随手喝掉 1 份' : '🍎 随手吃掉 1 份'}
                  </button>
                  <button type="button" className="cw-btn is-sm" disabled={busy || cleaningUrgent}
                    onClick={async () => {
                      const ok = await run('dining_pantry_use', {
                        itemId: activeItem.id, mode: 'ask', note: pantryActionNote.trim() || undefined,
                      });
                      if (ok) {
                        setPantryActionNote('');
                        setActivePantryItemId('');
                      }
                    }}>
                    🔥 喊{petName}帮我{drink ? '热一杯' : '弄来吃'}
                  </button>
                  {!data.session && cookUrgentIngredients && (
                    <button type="button" className="cw-btn is-sm is-ghost" disabled={busy || cleaningUrgent}
                      onClick={() => {
                        setActivePantryItemId('');
                        cookUrgentIngredients([activeItem.ingredientId]);
                      }}>
                      <Flame size={13} />拿去乱炖
                    </button>
                  )}
                </div>
              </div>;
            })()}
          </section>;
        })}
        <LeftoverShelf {...props} />
        {props.neighborhoodEnabled === true && <NeighborShelf ctx={ctx} data={data} initialSnapshot={props.initialSnapshot}
          refreshPantry={props.refreshPantry} />}
        <CustomIngredientsSection {...props} />
      </section>
      <section className="cw-stack cw-card cw-outing-paper">
        <div className="cw-outing-row">
          <strong className="cw-outing-title"><ShoppingBasket size={17} /> {activeMarketName}</strong>
          <small>{market.date} · 今日时令菜市场</small>
        </div>
        <form className="cw-chips" onSubmit={async e => {
          e.preventDefault();
          if (dish.trim() && await run('dining_shop', { dish, marketName: activeMarketName })) setDish('');
        }}>
          <input className="cw-input cw-outing-fill" placeholder="输入菜名，如番茄炒蛋" aria-label="按菜名配菜"
            value={dish} maxLength={80} disabled={busy} onChange={e => setDish(e.target.value)} />
          <button className="cw-btn is-sm is-primary" disabled={busy || !dish.trim()}>一键配齐缺料</button>
        </form>
        <strong>今日时令推荐 · 点一下就放进冰箱</strong>
        <div className="cw-chips">
          {market.ingredientIds.map(id => <button className="cw-chip" key={id} disabled={busy}
            onClick={() => run('dining_shop', { ingredientId: id, marketName: activeMarketName })}>＋ {ingredients.find(i => i.id === id)?.name}</button>)}
        </div>
        <NearbyMarketsSection {...props} selectedMarket={pickedMarket} onPickMarket={setPickedMarket} />
        <strong className="cw-outing-rule">慢慢挑一篮（共 {ingredients.length} 种食材）</strong>
        <IngredientPicker ingredients={ingredients} selected={cart} change={updateCart} />
        {cart.length > 0 && (
          <div className="cw-outing-basket cw-stack-sm">
            <div className="cw-outing-row">
              <small>已挑菜篮（{cart.length} 种 · 共 {totalCartUnits} 份）</small>
              <button type="button" className="cw-btn is-sm is-ghost" disabled={busy}
                onClick={() => { setCart([]); setCartQty({}); }}>清空菜篮</button>
            </div>
            <div className="cw-chips">
              {cart.map(id => {
                const name = ingredients.find(i => i.id === id)?.name ?? id;
                const qty = cartQty[id] ?? 1;
                return (
                  <span key={id} className="cw-dining-stock">
                    <span>{name}</span>
                    <button type="button" className="cw-btn is-sm is-ghost" disabled={busy}
                      aria-label={`减少${name}份数`} onClick={() => stepCartQty(id, -1)}>−</button>
                    <small>×{qty}</small>
                    <button type="button" className="cw-btn is-sm is-ghost" disabled={busy || qty >= 20}
                      aria-label={`增加${name}份数`} onClick={() => stepCartQty(id, 1)}>＋</button>
                  </span>
                );
              })}
            </div>
          </div>
        )}
        <input className="cw-input" aria-label="买菜附言" placeholder={'附言（选填），如去「' + activeMarketName + '」顺手挑点新鲜水果…'}
          maxLength={200} value={shopNote} onChange={e => setShopNote(e.target.value)} />
        <div className="cw-chips">
          <button className="cw-btn is-primary" disabled={busy || !cart.length} onClick={() => submitCart()}>
            买好放进冰箱（共 {totalCartUnits} 份）
          </button>
          <button className="cw-btn" disabled={busy || !cart.length} onClick={() => submitCart('together')}>
            <ShoppingBag size={14} />叫{petName}一起去买菜
          </button>
          <button className="cw-btn" disabled={busy || !cart.length} onClick={() => submitCart('companion')}>
            让{petName}去菜场买
          </button>
        </div>
      </section>
    </div>
  </>;
}
