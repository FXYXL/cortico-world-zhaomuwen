import { useEffect, useReducer, useRef, useState } from 'react';
import { Check, ChevronDown, Cookie, Dices, Handshake, Pencil, Plus, Refrigerator, Send, Sparkles, Users, UtensilsCrossed, X } from 'lucide-react';
import { DINING_MODES, DINING_SLOTS, STEPS } from '../../../dining/types.ts';
import type { CookRole, DiningInteraction, DiningRollResult, DiningSession, ForWho, Ingredient } from '../../api/types.ts';
import { toErrorMessage } from '../../api/client.ts';
import { useAutoStickBottom } from '../../utils/hooks.ts';
import { actionBasketReducer, initialActionBasket } from '../outing/presentation.ts';
import { localDateTime, TripPhoto } from '../outing/Shared.tsx';
import { SharedDiningSection } from '../neighborhood/SharedDiningSection.tsx';
import { Avatar } from '../neighborhood/shared.tsx';
import type { DiningProps } from './DiningView.tsx';
import { useMenu } from './MenuTab.tsx';
import { Choices, ClaimLeftoverAction, ConversationLine, DishStickerThumb, IngredientPicker, LeaveLeftoverForm, PhotoActions, roles, SelectField } from './Shared.tsx';

const ways = { cook: '自己下厨', delivery: '叫外卖', dine_out: '外面吃一顿' };
const rollTitles = { cook: '① 冰箱现做', delivery: '② 懒人外卖', dine_out: '③ 出门探店' };
const verbs = { cook: '开灶', delivery: '下单', dine_out: '开吃' };
const steps = ['备菜洗切', '起锅掌勺', '试吃调味', '端上桌'];
const feedActions = ['喂她一口', '夹菜给她', '分她一半'];
const actions = {
  cooking: ['帮忙洗菜', '偷尝一口', '递盐罐', '从身后环住她', '抢救快糊的锅'],
  dining: [...feedActions, '自己吃一口', '碰杯', '饭前拍一张'],
};
type Live = DiningProps & { session: DiningSession };

function SeasonalBanner({ data, busy, start, basket = [], addToBasket, removeFromBasket }: DiningProps) {
  const seasonal = data.seasonal;
  if (!seasonal) return null;
  const picks = seasonal.dishes.slice(0, 8);
  const topNames = picks.slice(0, 3).map(d => d.name);

  return <section className="cw-card cw-stack-sm cw-dining-seasonal">
    <div className="cw-outing-row">
      <div>
        <strong className="cw-outing-title"><Sparkles size={16} /> {seasonal.title}</strong>
        <div>{seasonal.greeting}</div>
      </div>
      {!data.session && topNames.length > 0 && <div className="cw-chips">
        <button type="button" className="cw-btn is-sm" disabled={busy}
          onClick={() => topNames.forEach(name => addToBasket(name))}>
          全放进菜篮
        </button>
        <button type="button" className="cw-btn is-sm is-primary" disabled={busy}
          onClick={() => start({ mode: 'cook', dishes: topNames })}>
          摆一桌{seasonal.tag}菜
        </button>
      </div>}
    </div>
    {picks.length > 0 && <div className="cw-chips">
      {picks.map(d => {
        const inBasket = basket.includes(d.name);
        return <button key={d.id} type="button" className="cw-chip" aria-pressed={inBasket}
          disabled={!!data.session || (!inBasket && basket.length >= 6)}
          onClick={() => (inBasket ? removeFromBasket(d.name) : addToBasket(d.name))}>
          {inBasket ? '✓ ' : '＋ '}{d.name}
        </button>;
      })}
    </div>}
  </section>;
}

function Roll({ ctx, data, start, busy, petName = '伴侣', basket = [], addToBasket }: DiningProps) {
  const [forWho, setForWho] = useState<ForWho>('both');
  const [rollData, setRollData] = useState<DiningRollResult>();
  const [rolling, setRolling] = useState(false);
  const [error, setError] = useState('');
  const rollReqRef = useRef(0);

  async function roll(nextWho = forWho) {
    const reqId = ++rollReqRef.current;
    setRolling(true);
    setError('');
    try {
      const result = await ctx.invoke('dining_roll', [{ forWho: nextWho }]);
      if (reqId !== rollReqRef.current) return;
      setRollData(result);
      if (!result.picks.length && !result.combos.length) setError('没摇到合适的菜，换个口味试试吧。');
    } catch (err) {
      if (reqId === rollReqRef.current) setError(toErrorMessage(err));
    } finally {
      if (reqId === rollReqRef.current) setRolling(false);
    }
  }

  const picks = rollData?.picks ?? [];
  const combos = rollData?.combos ?? [];

  return <section className="cw-card cw-outing-paper cw-stack">
    <div className="cw-outing-row">
      <div>
        <strong className="cw-outing-title">今天吃啥？</strong>
        <div>{[DINING_SLOTS[data.mealSlot], data.weather.text, '按 10 维风味画像与鲜食库存定制推荐'].filter(Boolean).join(' · ')}</div>
      </div>
      <div className="cw-chips">
        <Choices label="推荐偏向" value={forWho} change={who => { setForWho(who); if (rollData) void roll(who); }}
          options={{ both: '两人合拍', companion: '按' + petName + '口味', owner: '按我口味' }} />
        <button className="cw-btn is-primary" disabled={busy || rolling} onClick={() => roll()}>
          <Dices size={16} />{picks.length || combos.length ? '再摇一次' : '摇一签'}
        </button>
      </div>
    </div>
    {error && <div role="alert">{error}</div>}
    {!!picks.length && <div className="cw-stack-sm">
      <small>单品三签 · 随手定一道主菜</small>
      <div className="cw-dining-thirds">
        {picks.map(({ mode, dish, missing, reason, matchScore }) => <article className="cw-card cw-stack-sm" key={mode}>
          <div className="cw-outing-row">
            <small>{rollTitles[mode]}</small>
            <span className="cw-dining-match">契合 {matchScore}%</span>
          </div>
          <strong className="cw-outing-title">{dish.name}</strong>
          <span>{dish.bite}</span>
          {reason && <small>{reason}</small>}
          {mode === 'cook' && <small>{missing.length ? '临时补齐 ' + missing.length + ' 样食材' : '冰箱食材刚刚好'}</small>}
          <div className="cw-chips">
            <button className="cw-btn is-sm is-primary" disabled={busy} onClick={() => start({ mode, dish: dish.name })}>
              就它了，{verbs[mode]}
            </button>
            <button type="button" className="cw-btn is-sm" disabled={busy || basket.includes(dish.name) || basket.length >= 6}
              onClick={() => addToBasket(dish.name)}>
              {basket.includes(dish.name) ? '✓ 已在篮中' : '＋ 加菜篮'}
            </button>
          </div>
        </article>)}
      </div>
    </div>}
    {!!combos.length && <div className="cw-stack-sm cw-outing-rule">
      <strong><UtensilsCrossed size={15} /> 一键摆一桌 · 推荐套餐搭配</strong>
      <div className="cw-dining-columns">
        {combos.map((combo, idx) => {
          const dishNames = combo.dishes.map(d => d.name);
          return <article className="cw-card cw-stack-sm cw-dining-combo" key={combo.title + idx}>
            <div className="cw-outing-row">
              <strong>{combo.title}</strong>
              <span className="cw-dining-match">契合 {combo.matchScore}%</span>
            </div>
            <div className="cw-chips">
              {combo.dishes.map(d => <span key={d.id} className="cw-dining-tag">{d.name}</span>)}
            </div>
            <small>{combo.reason}</small>
            <div className="cw-chips">
              <button className="cw-btn is-sm is-primary" disabled={busy}
                onClick={() => start({ mode: 'cook', dishes: dishNames })}>做这一桌</button>
              <button className="cw-btn is-sm" disabled={busy}
                onClick={() => start({ mode: 'delivery', dishes: dishNames })}>下单这一桌</button>
              <button type="button" className="cw-chip" disabled={busy}
                onClick={() => dishNames.forEach(name => addToBasket(name))}>放进菜篮</button>
            </div>
          </article>;
        })}
      </div>
    </div>}
  </section>;
}

function QuickBiteBox({ data, busy, run, petName = '伴侣' }: DiningProps) {
  const [open, setOpen] = useState(false);
  const [dish, setDish] = useState('');
  const [note, setNote] = useState('');
  const quickPicks = data.dishes.filter(d => d.category === 'dessert' || d.category === 'drink' || d.category === 'street').slice(0, 8);

  return <section className="cw-card cw-stack-sm">
    <div className="cw-outing-row">
      <button type="button" className="cw-chip" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Cookie size={14} /> 随手递一口小零嘴 / 投喂{petName} <ChevronDown size={14} />
      </button>
      <small>不开正餐也能随时投喂一口甜品、水果或热饮</small>
    </div>
    {open && <div className="cw-stack-sm cw-outing-rule">
      {quickPicks.length > 0 && <div className="cw-chips">
        {quickPicks.map(d => <button key={d.id} type="button" className="cw-chip" aria-pressed={dish === d.name}
          onClick={() => setDish(d.name)}>{d.name}</button>)}
      </div>}
      <form className="cw-chips" onSubmit={async e => {
        e.preventDefault();
        if (!dish.trim()) return;
        if (await run('dining_quick_bite', { dish: dish.trim(), note: note.trim() || undefined, notify: true }, '已递给' + petName + '这一口小零嘴。')) {
          setDish('');
          setNote('');
          setOpen(false);
        }
      }}>
        <input className="cw-input cw-outing-fill" aria-label="零嘴名称" placeholder="想递什么给她？如草莓、焦糖布丁、热可可…"
          maxLength={80} value={dish} onChange={e => setDish(e.target.value)} />
        <input className="cw-input cw-outing-fill" aria-label="投喂附言" placeholder="顺口说一句（选填）…"
          maxLength={200} value={note} onChange={e => setNote(e.target.value)} />
        <button className="cw-btn is-sm is-primary" disabled={busy || !dish.trim()}>递给她一口</button>
      </form>
    </div>}
  </section>;
}

function LeaveLeftoverBox(props: DiningProps) {
  const [open, setOpen] = useState(false);
  const { petName = '伴侣' } = props;
  return <section className="cw-card cw-stack-sm">
    <div className="cw-outing-row">
      <button type="button" className="cw-chip" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Refrigerator size={14} /> 单独给{petName}留一份饭进冰箱 <ChevronDown size={14} />
      </button>
      <small>不用共餐也能提前放进暖心留饭格，支持静悄悄给惊喜</small>
    </div>
    {open && <div className="cw-outing-rule">
      <LeaveLeftoverForm ctx={props.ctx} data={props.data} run={props.run} busy={props.busy} petName={petName}
        onDone={() => setOpen(false)} onCancel={() => setOpen(false)} />
    </div>}
  </section>;
}

export function FreeCookFields({ available, selected, setIds, name, setName }: {
  available: Ingredient[]; selected: string[]; setIds: (ids: string[]) => void; name: string; setName: (name: string) => void;
}) {
  return <>
    <input className="cw-input" aria-label="乱炖菜名（选填）" maxLength={80} value={name} onChange={e => setName(e.target.value)}
      placeholder="给这道乱炖起个名字（选填，如冬日暖胃杂烩锅）" />
    {available.length ? <IngredientPicker ingredients={available} selected={selected} change={setIds} />
      : <small>冰箱还是空的，先去「冰箱与菜场」买几样吧。</small>}
  </>;
}

function QuickStart(props: DiningProps) {
  const { ctx, busy, data, start, basket = [], addToBasket, removeFromBasket, clearBasket, seedFreeIngredients, clearSeedFree, neighborhood } = props;
  const [mode, setMode] = useState<keyof typeof ways>('cook');
  const [free, setFree] = useState(false);
  const [customDishName, setCustomDishName] = useState('');
  const [freeBasket, setFreeBasket] = useState<Array<{ key: string; dish?: string; ingredients: string[] }>>([]);
  const [together, setTogether] = useState(true);
  const [role, setRole] = useState<CookRole>('together');
  const [dish, setDish] = useState('');
  const [note, setNote] = useState('');
  const [place, setPlace] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  const [nbPeers, setNbPeers] = useState<string[]>([]);
  const [nbTitle, setNbTitle] = useState('');
  const [nbBusy, setNbBusy] = useState(false);
  const [nbError, setNbError] = useState('');
  const nbSnapshot = neighborhood?.snapshot;
  const sharedPeers = nbSnapshot?.dining?.sharedPeers ?? [];
  const nbDiningBusy = Boolean(nbSnapshot?.dining?.active || nbSnapshot?.dining?.pending || nbSnapshot?.paused || nbSnapshot?.conflict);
  const activeNbPeers = nbPeers.filter(id => sharedPeers.some(p => p.peerId === id));
  const inviteNeighbors = activeNbPeers.length > 0 && !nbDiningBusy;
  useEffect(() => {
    if (!seedFreeIngredients?.length) return;
    setMode('cook');
    setFree(true);
    setIds(seedFreeIngredients);
    clearSeedFree?.();
  }, [seedFreeIngredients, clearSeedFree]);
  const cook = mode === 'cook';
  const improvise = cook && free;
  const available = data.ingredients.filter(i => data.pantry.items.some(item => item.ingredientId === i.id));
  const selected = ids.filter(id => available.some(i => i.id === id));
  const { result, error } = useMenu(props, improvise ? null : { query: dish, pageSize: 8 });
  const avoid = [...new Set([...data.profile.owner.dislikes, ...data.profile.companion.dislikes])];

  const activeFree = cook ? freeBasket : [];
  const totalCount = basket.length + activeFree.length;
  const trimmedDish = !improvise ? dish.trim() : '';
  // 若搜索框已输入菜名且尚未入篮、菜篮未满 6 道，开灶时自动并入避免悄悄丢菜。
  const finalDishes = trimmedDish && !basket.includes(trimmedDish) && totalCount < 6
    ? [...basket, trimmedDish]
    : basket;
  const pendingFree = improvise && selected.length > 0 && totalCount < 6
    ? [{ dish: customDishName.trim() || undefined, ingredients: selected }] : [];
  const plannedCount = finalDishes.length + activeFree.length + pendingFree.length;
  const canStart = plannedCount > 0;

  function addDraftToBasket() {
    const clean = dish.trim();
    if (!clean || totalCount >= 6) return;
    addToBasket(clean);
    setDish('');
  }

  function addFreeToBasket() {
    if (!selected.length || totalCount >= 6) return;
    const cleanName = customDishName.trim() || undefined;
    setFreeBasket(prev => [...prev, {
      key: Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      dish: cleanName,
      ingredients: selected,
    }]);
    setCustomDishName('');
    setIds([]);
  }

  function freeLabel(item: { dish?: string; ingredients: string[] }) {
    if (item.dish) return item.dish;
    const names = item.ingredients.map(id => data.ingredients.find(i => i.id === id)?.name).filter(Boolean);
    return (names.length > 3 ? names.slice(0, 3).join('') + '等' + names.length + '样' : names.join('')) + '乱炖';
  }

  async function launchMeal() {
    const allFree = [...activeFree.map(({ dish: d, ingredients }) => ({ dish: d, ingredients })), ...pendingFree];
    if (inviteNeighbors) {
      setNbBusy(true);
      setNbError('');
      try {
        const freeIngredientsAll: string[] = [];
        const dishRows = [
          ...finalDishes.map(name => {
            const matched = data.dishes.find(d => d.name === name) ?? data.seasonal?.dishes.find(d => d.name === name);
            const flavor = matched?.flavors?.slice(0, 3).join('、').slice(0, 24);
            return { name: name.slice(0, 24), ...(flavor ? { flavor } : {}) };
          }),
          ...allFree.map(item => {
            const ingNames = item.ingredients
              .map(id => data.ingredients.find(i => i.id === id)?.name)
              .filter((s): s is string => !!s);
            for (const n of ingNames) {
              if (!freeIngredientsAll.includes(n) && freeIngredientsAll.length < 12) freeIngredientsAll.push(n);
            }
            const label = freeLabel(item).slice(0, 24);
            const flavor = ('自由乱炖 · ' + ingNames.slice(0, 3).join('、')).slice(0, 24);
            return { name: label, flavor, ...(ingNames.length ? { ingredients: ingNames.slice(0, 12) } : {}) };
          }),
        ].slice(0, 6);
        const autoTitle = nbTitle.trim()
          || (mode === 'delivery'
            ? `一起点外卖 · ${dishRows[0]?.name || '好菜'}`
            : mode === 'dine_out'
              ? `一起探店 · ${place.trim() || dishRows[0]?.name || '聚餐'}`
              : `一起下厨 · ${dishRows[0]?.name || '小灶'}`);
        await ctx.invoke('neighborhood_dining_create', [{
          peerIds: activeNbPeers,
          title: autoTitle.slice(0, 60),
          dishes: dishRows,
          mode,
          ownerJoined: together,
          ...(mode === 'dine_out' && place.trim() ? { placeName: place.trim().slice(0, 60) } : {}),
          ...(mode === 'delivery' && note.trim() ? { deliveryNote: note.trim().slice(0, 200) } : {}),
          ...(freeIngredientsAll.length ? { freeCookIngredients: freeIngredientsAll } : {}),
        }]);
        clearBasket();
        setFreeBasket([]);
        setCustomDishName('');
        setIds([]);
        setDish('');
        setNbPeers([]);
        setNbTitle('');
        await neighborhood?.refresh();
      } catch (err) {
        setNbError(toErrorMessage(err));
      } finally {
        setNbBusy(false);
      }
      return;
    }

    let ok = false;
    if (cook && finalDishes.length > 0) {
      ok = await start({
        mode: 'cook',
        together,
        cookRole: role,
        ...(finalDishes.length > 1 ? { dishes: finalDishes } : { dish: finalDishes[0] }),
        extraFreeDishes: allFree.length ? allFree : undefined,
      });
    } else if (cook && allFree.length > 0) {
      const [first, ...rest] = allFree;
      ok = await start({
        mode: 'cook',
        together,
        cookRole: role,
        dish: first.dish,
        ingredients: first.ingredients,
        extraFreeDishes: rest.length ? rest : undefined,
      });
    } else {
      ok = await start({
        mode,
        together,
        ...(finalDishes.length > 1 ? { dishes: finalDishes } : { dish: finalDishes[0] }),
        note: mode === 'delivery' ? note : undefined,
        placeName: mode === 'dine_out' ? place : undefined,
      });
    }
    if (ok) {
      setFreeBasket([]);
      setCustomDishName('');
      setIds([]);
    }
  }

  return <section className="cw-card cw-stack">
    <div className="cw-outing-row">
      <strong className="cw-outing-title">快捷开餐 · 自由摆一桌</strong>
      <Choices label="用餐方式" options={ways} value={mode} change={setMode} />
    </div>
    {totalCount > 0 && <div className="cw-dining-basket cw-stack-sm">
      <div className="cw-outing-row">
        <strong>待摆菜篮（{totalCount} / 6 道）</strong>
        <button type="button" className="cw-btn is-sm is-ghost" onClick={() => { clearBasket(); setFreeBasket([]); }}>清空菜篮</button>
      </div>
      <div className="cw-chips">
        {basket.map(name => <span key={name} className="cw-dining-stock">
          {name}
          <button type="button" className="cw-btn is-sm is-ghost" aria-label={'移出' + name}
            onClick={() => removeFromBasket(name)}><X size={13} /></button>
        </span>)}
        {activeFree.map(item => <span key={item.key} className="cw-dining-stock">
          🍳 {freeLabel(item)}<small>{item.ingredients.length}样</small>
          <button type="button" className="cw-btn is-sm is-ghost" aria-label={'移出' + freeLabel(item)}
            onClick={() => setFreeBasket(prev => prev.filter(x => x.key !== item.key))}><X size={13} /></button>
        </span>)}
      </div>
    </div>}
    <div className="cw-dining-columns">
      <div className="cw-stack-sm">
        {cook && <Choices label="下厨方式" value={free ? 'free' : 'recipe'} change={v => setFree(v === 'free')}
          options={{ recipe: '选 1–6 道菜摆桌', free: '自由乱炖 · 不限样数' }} />}
        {improvise ? <>
          <FreeCookFields available={available} selected={selected} setIds={setIds}
            name={customDishName} setName={setCustomDishName} />
          <div className="cw-chips">
            <button type="button" className="cw-btn is-sm" disabled={busy || !selected.length || totalCount >= 6}
              onClick={addFreeToBasket}><Plus size={14} />放进待摆菜篮（继续配下一道）</button>
            <small>可连配多道自创乱炖，也能与菜谱菜混搭成一桌</small>
          </div>
        </>
          : <>
            <div className="cw-chips">
              <input type="search" className="cw-input cw-outing-fill" aria-label="想吃的菜" value={dish}
                placeholder={cook ? '搜菜名点选，可连加多道凑一桌…' : '输入菜名，可加进待摆菜篮凑一桌…'}
                maxLength={80} onChange={e => setDish(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && dish.trim()) { e.preventDefault(); addDraftToBasket(); } }} />
              <button type="button" className="cw-btn is-sm" disabled={!dish.trim() || totalCount >= 6}
                onClick={addDraftToBasket}><Plus size={14} />加进这一桌</button>
            </div>
            <div className="cw-chips">
              {result?.dishes.map(d => {
                const picked = basket.includes(d.name);
                return <button className="cw-chip" key={d.id} aria-pressed={picked || dish === d.name}
                  disabled={!picked && totalCount >= 6}
                  onClick={() => (picked ? removeFromBasket(d.name) : addToBasket(d.name))}>
                  {picked ? '✓ ' : '＋ '}{d.name}
                </button>;
              })}
            </div>
            {error && <small>{error}</small>}
            {cook && <small>可以只选一道，也可以连点 2–6 道凑满一桌（还可切去「自由乱炖」混搭）；缺的食材会在开灶时临时补齐。</small>}
          </>}
        {mode === 'delivery' && <>
          <small>自动附上双方忌口 · {avoid.join('、') || '暂无'}</small>
          <input className="cw-input" aria-label="外卖备注" placeholder="外卖备注，如少油、酱汁分装" value={note} maxLength={500} onChange={e => setNote(e.target.value)} />
        </>}
        {mode === 'dine_out' && <input className="cw-input" aria-label="店名" placeholder="店名或地点（选填）" maxLength={80} value={place} onChange={e => setPlace(e.target.value)} />}
      </div>
      <div className="cw-stack-sm cw-dining-shelf">
        {!inviteNeighbors && <>
          <Choices label="同行" options={{ pair: cook ? '一起做' : '一起吃', solo: cook ? '独自做' : '独自吃' }}
            value={together ? 'pair' : 'solo'} change={v => {
              setTogether(v === 'pair');
              if (v === 'solo' && role === 'together') setRole('companion_chef');
            }} />
          {cook && <>
            <Choices label="掌勺分工" options={together ? roles : { owner_chef: roles.owner_chef, companion_chef: roles.companion_chef }}
              value={role} change={setRole} />
            <small>{data.cookPace === 'guided' ? '分步下厨 · 从洗切到装盘' : '轻快下厨 · 随时端上桌'}</small>
          </>}
        </>}
        {sharedPeers.length > 0 && !nbDiningBusy && <div className="cw-stack-sm" style={{ paddingTop: 4, borderTop: '1px dashed var(--cw-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <small style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600 }}>
              <Users size={13} />邀邻居一起（多宠）
            </small>
            {sharedPeers.length > 1 && <button type="button" className="cw-btn is-sm is-ghost"
              onClick={() => setNbPeers(activeNbPeers.length === sharedPeers.length ? [] : sharedPeers.map(p => p.peerId))}>
              {activeNbPeers.length === sharedPeers.length ? '取消全选' : '全选'}
            </button>}
          </div>
          <div className="cw-chips">
            {sharedPeers.map(p => {
              const checked = activeNbPeers.includes(p.peerId);
              return <button key={p.peerId} type="button" className="cw-chip" aria-pressed={checked}
                onClick={() => setNbPeers(checked ? activeNbPeers.filter(id => id !== p.peerId) : [...activeNbPeers, p.peerId])}>
                <Avatar pet={p} />{checked ? '✓ ' : '＋ '}{p.displayName}
              </button>;
            })}
          </div>
          {inviteNeighbors && <>
            <label className="cw-chip" style={{ cursor: 'pointer', alignSelf: 'flex-start' }}>
              <input type="checkbox" checked={together} onChange={e => setTogether(e.target.checked)} />
              {cook ? '我也一起下厨吃饭' : '我也一起聚餐'}
            </label>
            <input className="cw-input" maxLength={60} placeholder="聚餐主题（选填，留空按菜名生成）"
              value={nbTitle} onChange={e => setNbTitle(e.target.value)} />
            <small>
              {cook
                ? (data.cookPace === 'guided'
                  ? '当前为四步下厨模式（洗切→翻炒→调味→装盘），支持菜谱与自由乱炖混搭，不扣私人冰箱。'
                  : '当前为轻快下厨模式，入席后一步端上桌开吃（可在配置切换四步下厨），不扣私人冰箱。')
                : '伙伴入席后跳过炒菜，直接进入多宠共餐开吃。'}
            </small>
          </>}
        </div>}
        {nbError && <small role="alert" style={{ color: 'var(--cw-danger)' }}>{nbError}</small>}
        <button className="cw-btn is-primary" disabled={busy || nbBusy || !canStart}
          onClick={() => void launchMeal()}>
          {inviteNeighbors
            ? `邀 ${sharedPeers.filter(p => activeNbPeers.includes(p.peerId)).map(p => p.displayName).join('、')} ${ways[mode]}${plannedCount > 1 ? `（${plannedCount} 道）` : ''}`
            : `${verbs[mode]}${plannedCount > 1 ? `（${plannedCount} 道菜）` : ''}`}
        </button>
      </div>
    </div>
  </section>;
}

function Messages(props: Live) {
  const { session, ctx, petName } = props;
  const log = useRef<HTMLDivElement>(null);
  const entries: DiningInteraction[] = [...session.interactions];
  const shown = new Set(entries.filter(i => i.kind === 'photo').map(i => i.galleryId));
  for (const photo of session.photos) {
    if (!shown.has(photo.id)) entries.push({ kind: 'photo', galleryId: photo.id, at: photo.at, note: photo.caption,
      dishId: session.dishes[0].id, forOwner: false, target: 'owner' });
  }
  entries.sort((a, b) => a.at - b.at);
  useAutoStickBottom(log, entries.length);
  return <div className="cw-outing-messages cw-stack-sm" role="log" aria-label="餐桌实况" ref={log}>
    {!entries.length && <small>{session.companion ? '和她说说今天的第一口吧。' : '她的动态和美食照会出现在这里。'}</small>}
    {entries.map((entry, i) => {
      const id = entry.kind === 'photo' && entry.galleryId;
      return <ConversationLine key={id || entry.at + '-' + i} entry={entry} petName={petName}>
        {id && <>
          <TripPhoto ctx={ctx} galleryId={id} angle={entry.text || entry.note || '美食照'} />
          <PhotoActions live record={session} galleryId={id} controls={props} />
        </>}
      </ConversationLine>;
    })}
  </div>;
}

function Composer({ session, busy, run }: Live) {
  const [text, setText] = useState('');
  const [draft, setDraft] = useState('');
  const [editingAction, setEditingAction] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [leftoverOpen, setLeftoverOpen] = useState(false);
  const [leftoverNote, setLeftoverNote] = useState('');
  const [dish, setDish] = useState(session.dishes[0].id);
  const basketBtnRef = useRef<HTMLButtonElement>(null);
  const [{ open, action }, dispatch] = useReducer(actionBasketReducer, initialActionBasket);
  const preset = actions[session.stage];
  const key = 'cw.dining.actions.' + session.stage;
  const [custom, setCustom] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(saved) ? saved.filter(v => typeof v === 'string') : [];
    } catch { return []; }
  });
  function save(items: string[]) {
    setCustom(items);
    try { localStorage.setItem(key, JSON.stringify(items)); } catch {
      // 存储受限时仍可在本次用餐中使用。
    }
  }
  function commitEditAction() {
    if (!editingAction) return;
    const next = editDraft.trim();
    if (!next || next === editingAction) {
      setEditingAction(null);
      return;
    }
    if (![...preset, ...custom].includes(next)) {
      save(custom.map(item => (item === editingAction ? next : item)));
      if (action === editingAction) dispatch({ type: 'select', item: next });
    }
    setEditingAction(null);
  }
  const sessionId = session.id;
  async function send() {
    const feed = session.stage === 'dining' && feedActions.includes(action);
    const chosen = session.dishes.find(d => d.id === dish) ?? session.dishes[0];
    const selfAction = chosen
      ? (/酒|茶|奶|咖|拿铁|美式|果汁|气泡水|汽水|可乐|豆浆|椰汁|奶昔|特调|饮$/.test(chosen.name)
        ? '喝了一口' + chosen.name
        : /汤|粥|羹|糖水|甜汤|酒酿|圆子|汤圆/.test(chosen.name)
          ? '舀了一口' + chosen.name + '自己尝'
          : '尝了一口' + chosen.name)
      : action;
    const interactAction = action === '自己吃一口' ? selfAction : action;
    const ok = feed
      ? await run('dining_feed', { sessionId, dish, action, text: text.trim() }, '分享了一口。')
      : await run('dining_interact', { sessionId, action: interactAction, text: text.trim() }, '已送到餐桌。');
    if (ok) {
      setText('');
      dispatch({ type: 'clear' });
    }
  }
  return <div className="cw-stack-sm" onKeyDown={e => {
    if (!open || e.key !== 'Escape' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    setEditingAction(null);
    dispatch({ type: 'close' });
    basketBtnRef.current?.focus();
  }}>
    <div className="cw-chips">
      <button ref={basketBtnRef} type="button" className="cw-chip" aria-expanded={open} onClick={() => dispatch({ type: 'toggle' })}>动作篮<ChevronDown size={14} /></button>
      {action && <button type="button" className="cw-chip" onClick={() => dispatch({ type: 'clear' })}>{action}<X size={13} /></button>}
      {session.stage === 'dining' && <>
        {session.dishes.length > 1 && <SelectField options={Object.fromEntries(session.dishes.map(d => [d.id, d.name]))}
          value={dish} change={setDish} label="选哪一道菜" />}
        <button type="button" className="cw-chip" disabled={busy || session.mode === 'leftover'}
          aria-expanded={leftoverOpen} onClick={() => setLeftoverOpen(v => !v)}>给对方留一份</button>
      </>}
    </div>
    {leftoverOpen && session.stage === 'dining' && <form className="cw-chips cw-outing-basket" onSubmit={async e => {
      e.preventDefault();
      if (await run('dining_interact', { sessionId, kind: 'leftover', target: 'companion', dish, text: leftoverNote.trim() }, '已给她留了一份。')) {
        setLeftoverNote('');
        setLeftoverOpen(false);
      }
    }}>
      <input className="cw-input cw-outing-fill" maxLength={200} value={leftoverNote} disabled={busy}
        aria-label="留饭附言" placeholder="留饭小纸条（选填，不会影响下方聊天草稿）…"
        onChange={e => setLeftoverNote(e.target.value)} />
      <button type="submit" className="cw-btn is-sm is-primary" disabled={busy}>放入留饭格</button>
      <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setLeftoverOpen(false)}>取消</button>
    </form>}
    {open && <div className="cw-outing-basket cw-stack-sm">
      <div className="cw-chips">
        {[...preset, ...custom].map(item => <span key={item} className="cw-outing-custom">
          {editingAction === item ? (
            <>
              <input className="cw-input" style={{ width: 140, padding: '2px 8px' }} maxLength={100} value={editDraft}
                autoFocus aria-label="编辑自定义动作" onChange={e => setEditDraft(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); commitEditAction(); }
                  if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); setEditingAction(null); }
                }} />
              <button type="button" className="cw-btn is-sm is-ghost" aria-label="保存动作修改" onClick={commitEditAction}><Check size={13} /></button>
            </>
          ) : (
            <>
              <button type="button" className="cw-chip" aria-pressed={action === item} onClick={() => dispatch({ type: 'select', item })}>{item}</button>
              {custom.includes(item) && <>
                <button type="button" className="cw-btn is-sm is-ghost" aria-label={'编辑动作' + item} onClick={() => {
                  setEditingAction(item);
                  setEditDraft(item);
                }}><Pencil size={12} /></button>
                <button type="button" className="cw-btn is-sm is-ghost" aria-label={'删除动作' + item} onClick={() => {
                  dispatch({ type: 'delete', item });
                  save(custom.filter(s => s !== item));
                }}><X size={13} /></button>
              </>}
            </>
          )}
        </span>)}
      </div>
      <form className="cw-chips" onSubmit={e => {
        e.preventDefault();
        const item = draft.trim();
        if (!item) return;
        if (![...preset, ...custom].includes(item)) save([...custom, item]);
        dispatch({ type: 'select', item });
        setDraft('');
      }}>
        <input className="cw-input cw-outing-fill" maxLength={100} value={draft} onChange={e => setDraft(e.target.value)} aria-label="自定义动作" placeholder="写个常用动作…" />
        <button className="cw-btn is-sm" disabled={!draft.trim()}>保存并选中</button>
      </form>
    </div>}
    <form className="cw-chips" onSubmit={e => { e.preventDefault(); void send(); }}>
      <input className="cw-input cw-outing-fill" aria-label="对她说" maxLength={400} value={text} disabled={busy}
        placeholder="对她说点什么，也可以带上一个动作…" onChange={e => setText(e.target.value)} />
      <button className="cw-btn is-primary" disabled={busy || (!text.trim() && !action)}><Send size={15} />发送</button>
    </form>
  </div>;
}

function Finish({ session, run, busy }: Live) {
  const [ask, setAsk] = useState(true);
  const [asked, setAsked] = useState(false);
  const [note, setNote] = useState('');
  const [postcard, setPostcard] = useState('');
  const sessionId = session.id;
  return <section className="cw-card cw-stack-sm">
    <label><input type="checkbox" checked={ask} onChange={e => setAsk(e.target.checked)} /> 请她亲笔写食记感言和明信片</label>
    {ask ? <button className="cw-btn is-primary" disabled={busy || asked} onClick={async () => {
      if (await run('dining_ask_finish', { sessionId }, '已邀请她写食记。')) setAsked(true);
    }}>{asked ? '等她写好食记，再一起收桌…' : '请她收桌写食记'}</button> : <>
      <textarea className="cw-input" placeholder="这一餐的感言…" aria-label="食记感言" value={note} maxLength={500} onChange={e => setNote(e.target.value)} />
      <textarea className="cw-input" placeholder="明信片上想留下的话…" aria-label="明信片" value={postcard} maxLength={500} onChange={e => setPostcard(e.target.value)} />
      <button className="cw-btn is-primary" disabled={busy} onClick={() => run('dining_finish', { sessionId, note, postcard })}>我来收桌并归档</button>
    </>}
  </section>;
}

function LiveTable(props: Live) {
  const { session: s, data, busy, run, serve, petName } = props;
  const [adding, setAdding] = useState(false);
  const [addMode, setAddMode] = useState<'recipe' | 'free'>('recipe');
  const [extraDish, setExtraDish] = useState('');
  const [extraFreeName, setExtraFreeName] = useState('');
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const { result: extraMenu } = useMenu(props, adding && addMode === 'recipe' ? { query: extraDish, pageSize: 6 } : null);
  const available = data.ingredients.filter(i => data.pantry.items.some(item => item.ingredientId === i.id));
  const extraSelected = extraIds.filter(id => available.some(i => i.id === id));
  const cooking = s.stage === 'cooking';
  const guided = s.cookPace === 'guided';
  const index = STEPS.indexOf(s.cookStep ?? 'prep');
  const secrets = new Set([...s.unlockedSecrets, ...s.dishes.map(d => d.id).filter(id => data.unlockedSecrets[id])]);

  async function appendDish(name: string) {
    const clean = name.trim();
    if (!clean) return;
    if (await run('dining_add_dish', { sessionId: s.id, dish: clean, notify: true }, '已加菜：' + clean + '。')) {
      setExtraDish('');
      setAdding(false);
    }
  }

  async function appendFreeDish() {
    if (!extraSelected.length) return;
    const clean = extraFreeName.trim() || undefined;
    if (await run('dining_add_dish', { sessionId: s.id, dish: clean, ingredients: extraSelected, notify: true },
      '已现场乱炖加菜' + (clean ? '：' + clean : '') + '。')) {
      setExtraFreeName('');
      setExtraIds([]);
      setAdding(false);
    }
  }

  return <>
    <section className="cw-card cw-stack cw-outing-paper">
      <div className="cw-outing-row">
        <div>
          <strong className="cw-outing-title">{cooking ? '下厨中' : s.companion ? '共餐中' : '独食中'} · {DINING_SLOTS[s.mealSlot] || s.mealSlot}</strong>
          <div><small>{[DINING_MODES[s.mode], s.placeName, s.cookRole && roles[s.cookRole], s.companion ? '双人' : '独自'].filter(Boolean).join(' · ')}</small></div>
        </div>
        {s.dishes.length < 6 && <button type="button" className="cw-chip" aria-expanded={adding} disabled={busy}
          onClick={() => setAdding(!adding)}><Plus size={13} />再加一道菜</button>}
      </div>
      {adding && <div className="cw-stack-sm cw-outing-basket">
        <Choices label="加菜方式" value={addMode} change={setAddMode} options={{ recipe: '选菜谱加菜', free: '自由乱炖加菜' }} />
        {addMode === 'free' ? <>
          <FreeCookFields available={available} selected={extraSelected} setIds={setExtraIds}
            name={extraFreeName} setName={setExtraFreeName} />
          <button type="button" className="cw-btn is-sm is-primary" disabled={busy || !extraSelected.length}
            onClick={() => void appendFreeDish()}>现炖一道加进这桌</button>
        </> : <>
          <form className="cw-chips" onSubmit={e => { e.preventDefault(); void appendDish(extraDish); }}>
            <input className="cw-input cw-outing-fill" aria-label="再加一道菜" placeholder="输入想加的菜名，如拍黄瓜、紫菜蛋花汤…"
              maxLength={80} value={extraDish} onChange={e => setExtraDish(e.target.value)} />
            <button className="cw-btn is-sm is-primary" disabled={busy || !extraDish.trim()}>端上桌</button>
          </form>
          {extraMenu?.dishes.length ? <div className="cw-chips">
            {extraMenu.dishes.map(d => <button key={d.id} type="button" className="cw-chip" disabled={busy}
              onClick={() => void appendDish(d.name)}>＋ {d.name}</button>)}
          </div> : null}
        </>}
      </div>}
      <div className="cw-chips">
        {s.dishes.map((d, i) => <span className="cw-dining-stock" key={d.id + i}>
          <DishStickerThumb src={data.stickerUrls?.[d.id]} name={d.name} size={24} />
          <span>{d.name}</span>
          {!!d.flavors.length && <small>{d.flavors.slice(0, 2).join('·')}</small>}
          {!cooking && s.companion && <button type="button" className="cw-btn is-sm is-ghost" disabled={busy}
            title={'夹一口' + d.name + '喂给' + petName}
            onClick={() => run('dining_feed', { sessionId: s.id, dish: d.id, action: '喂她一口', text: '' }, '喂了她一口' + d.name + '。')}>
            🥢喂一口
          </button>}
        </span>)}
        {[...secrets].map(id => <span className="cw-dining-gold" key={id}>✦ {data.unlockedSecrets[id]?.dishName || '彩蛋已解锁'}</span>)}
      </div>
      {s.kitchenTwist && <div className="cw-outing-quote">厨房小奇遇 · {s.kitchenTwist}</div>}
      {s.deliveryNote && <div>外卖备注 · {s.deliveryNote}</div>}
      {cooking && <>
        {guided && <div className="cw-dining-steps">{steps.map((label, i) =>
          <span key={label} aria-current={index === i ? 'step' : undefined} className={index >= i ? 'is-done' : ''}>{i + 1} · {label}</span>)}</div>}
        <div className="cw-chips">
          {guided && <button className="cw-btn is-primary" disabled={busy} onClick={() =>
            run('dining_cook', { sessionId: s.id, step: STEPS[index + 1] }, steps[index + 1])}>推进下一步</button>}
          <button className="cw-btn" disabled={busy} onClick={() => serve(s)}>{guided ? '直接端上桌' : '端上桌开吃'}</button>
        </div>
      </>}
    </section>
    <section className="cw-card cw-stack-sm">
      <strong>{s.companion ? '两个人的' + (cooking ? '厨房' : '餐桌') : petName + '的实况动态'}</strong>
      <Messages {...props} />
      {s.companion ? <Composer key={s.stage} {...props} /> : <div className="cw-chips">
        <button className="cw-btn is-primary" disabled={busy} onClick={() =>
          run('dining_interact', { sessionId: s.id, joinAs: petName, action: '中途加入一起吃' }, '现在是双人餐桌啦。')}>
          <Handshake size={16} />中途加入一起吃</button>
        <button className="cw-btn" disabled={busy} onClick={() =>
          run('dining_pulse', { sessionId: s.id }, '已轻轻喊她啦～')}>轻轻喊她（推进一口）</button>
      </div>}
    </section>
    {!cooking && <Finish {...props} />}
  </>;
}

export function TableTab(props: DiningProps) {
  const { ctx, data, busy, run, neighborhood } = props;
  const nbData = neighborhood?.snapshot;
  const nbLive = Boolean(nbData?.dining?.active || nbData?.dining?.pending);
  const nbHasBanner = Boolean(nbLive || nbData?.dining?.invites?.length);
  return <>
    {data.pantry.leftovers.filter(item => item.target !== 'companion' && item.eatenAt === undefined).map(item =>
      <section className="cw-card cw-stack-sm cw-dining-note" key={item.id}>
        <div className="cw-outing-row"><strong className="cw-outing-title">暖心留饭格 · {item.dishName}</strong><small>{item.by} · {localDateTime(item.createdAt)}</small></div>
        <div className="cw-outing-quote">{item.note}</div>
        <ClaimLeftoverAction leftoverId={item.id} dishName={item.dishName} busy={busy} run={run} />
      </section>)}
    <SeasonalBanner {...props} />
    {nbData && nbHasBanner && (
      <div className="cw-nb cw-stack-sm">
        <SharedDiningSection
          ctx={ctx}
          data={nbData}
          refresh={neighborhood!.refresh}
          embeddedInDining
          localDiningData={data}
          goToNeighborhood={neighborhood?.goToNeighborhood}
        />
      </div>
    )}
    {data.session ? <LiveTable key={data.session.id} {...props} session={data.session} />
      : !nbLive ? <><Roll {...props} /><QuickStart {...props} /><QuickBiteBox {...props} /><LeaveLeftoverBox {...props} /></>
        : <><QuickBiteBox {...props} /><LeaveLeftoverBox {...props} /></>}
  </>;
}
