import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight, Bell, Check, ChevronDown, CookingPot, ExternalLink, Handshake, Pencil, Plus, Send, Sparkles, UtensilsCrossed, X,
} from 'lucide-react';
import {
  DINING_PHASES, diningPhaseIndex, type SharedDiningActionKind, type SharedDiningDish, type SharedDiningSession,
} from '../../../neighborhood/shared-types';
import type { DiningOverviewPayload } from '../../api/types';
import { DishStickerThumb, IngredientPicker } from '../dining/Shared';
import { useActivityChat } from './ActivityChat';
import { actionLabels, actionText, diningModeLabels } from './diningLabels';
import { Avatar, confirmAction, useAction, type NeighborhoodProps } from './shared';

const seatLabels = { invited: '待入席', joined: '已入席', declined: '已婉拒', left: '已离席' };
const cookSteps = ['备菜洗切', '起锅掌勺', '试吃调味', '端上桌'];
const CUSTOM_ACTION_KEY = 'cw.nb.dining.customActions';

const menu = (dishes: SharedDiningDish[]) =>
  dishes.map(d => d.name + (d.flavor ? '（' + d.flavor + '）' : '')).join('、');

function loadCustomActions(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(CUSTOM_ACTION_KEY) || '[]');
    return Array.isArray(raw) ? [...new Set(raw.filter((s): s is string => typeof s === 'string' && !!s.trim()))].slice(0, 20) : [];
  } catch {
    return [];
  }
}

function saveCustomActions(items: string[]) {
  try { localStorage.setItem(CUSTOM_ACTION_KEY, JSON.stringify(items.slice(0, 20))); } catch {
    // 存储受限时保留内存状态
  }
}

export interface SharedDiningProps extends NeighborhoodProps {
  /** 嵌入原版朝暮小灶时传入，用于对齐贴纸、菜谱加菜、自由乱炖加菜，并在无活动时彻底零占位。 */
  embeddedInDining?: boolean;
  localDiningData?: DiningOverviewPayload;
  goToDining?: () => void;
  goToNeighborhood?: () => void;
}

type Controls = SharedDiningProps & { disabled: boolean; act: (work: () => Promise<unknown>) => Promise<void> };

function AddDishDrawer({
  ctx, table, localDiningData, disabled, act, close,
}: Controls & { table: SharedDiningSession; close: () => void }) {
  const [addMode, setAddMode] = useState<'recipe' | 'free'>('recipe');
  const [query, setQuery] = useState('');
  const [flavor, setFlavor] = useState('');
  const [freeName, setFreeName] = useState('');
  const [freeIds, setFreeIds] = useState<string[]>([]);
  const [catalogDishes, setCatalogDishes] = useState<Array<{ id: string; name: string; flavor?: string }>>([]);

  useEffect(() => {
    let alive = true;
    ctx.invoke('neighborhood_dining_catalog').then(res => {
      if (alive && res?.dishes?.length) setCatalogDishes(res.dishes);
    }).catch(() => {
      // 兜底允许手填菜名
    });
    return () => { alive = false; };
  }, [ctx]);

  const available = useMemo(
    () => (localDiningData
      ? localDiningData.ingredients.filter(i => localDiningData.pantry.items.some(item => item.ingredientId === i.id))
      : []),
    [localDiningData],
  );
  const selectedIds = freeIds.filter(id => available.some(i => i.id === id));

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pool = q
      ? catalogDishes.filter(d => d.name.toLowerCase().includes(q) || (d.flavor || '').toLowerCase().includes(q))
      : catalogDishes;
    return pool.filter(d => !table.dishes.some(x => x.name === d.name)).slice(0, 8);
  }, [catalogDishes, query, table.dishes]);

  const change = { activityId: table.activityId, expectedRevision: table.revision };

  async function submitRecipeDish(name: string, dishFlavor?: string) {
    const clean = name.trim();
    if (!clean) return;
    await act(async () => {
      await ctx.invoke('neighborhood_dining_add_dish', [{
        ...change,
        dish: { name: clean, ...(dishFlavor?.trim() ? { flavor: dishFlavor.trim() } : {}) },
      }]);
      setQuery('');
      setFlavor('');
      close();
    });
  }

  async function submitFreeDish() {
    if (!selectedIds.length) return;
    const ingNames = selectedIds
      .map(id => available.find(i => i.id === id)?.name)
      .filter((s): s is string => !!s);
    const autoName = (ingNames.length > 3 ? ingNames.slice(0, 3).join('') + '等' + ingNames.length + '样' : ingNames.join('')) + '乱炖';
    const dishName = (freeName.trim() || autoName).slice(0, 24);
    const dishFlavor = ('自由乱炖 · ' + ingNames.slice(0, 4).join('、')).slice(0, 24);
    await act(async () => {
      await ctx.invoke('neighborhood_dining_add_dish', [{
        ...change,
        dish: { name: dishName, flavor: dishFlavor },
        freeCookIngredients: ingNames.slice(0, 12),
      }]);
      setFreeName('');
      setFreeIds([]);
      close();
    });
  }

  return <div className="cw-stack-sm cw-outing-basket">
    <div className="cw-nb-between">
      <div className="cw-chips" role="tablist" aria-label="加菜方式">
        <button type="button" className="cw-chip" aria-pressed={addMode === 'recipe'} onClick={() => setAddMode('recipe')}>
          选菜谱加菜
        </button>
        {localDiningData && (table.mode ?? 'cook') === 'cook' && <button type="button" className="cw-chip" aria-pressed={addMode === 'free'} onClick={() => setAddMode('free')}>
          自由乱炖加菜
        </button>}
      </div>
      <button type="button" className="cw-btn is-sm is-ghost" onClick={close}><X size={13} /></button>
    </div>

    {addMode === 'free' && localDiningData ? <>
      {available.length ? <>
        <IngredientPicker ingredients={available} selected={selectedIds} change={setFreeIds} />
        <div className="cw-chips">
          <input
            className="cw-input cw-outing-fill"
            maxLength={24}
            placeholder="给这道自由乱炖起个菜名（留空自动命名）"
            value={freeName}
            disabled={disabled}
            onChange={e => setFreeName(e.target.value)}
          />
          <button type="button" className="cw-btn is-sm is-primary" disabled={disabled || !selectedIds.length}
            onClick={() => void submitFreeDish()}>
            现炖一道加进这桌
          </button>
        </div>
      </> : <small>本机冰箱里暂时没有食材，可切回「选菜谱加菜」直接加菜。</small>}
    </> : <>
      <form className="cw-chips" onSubmit={e => { e.preventDefault(); void submitRecipeDish(query, flavor); }}>
        <input
          className="cw-input cw-outing-fill"
          aria-label="再加一道菜"
          maxLength={24}
          value={query}
          disabled={disabled}
          placeholder="搜或输入想加的菜名，如拍黄瓜、紫菜蛋花汤…"
          onChange={e => setQuery(e.target.value)}
        />
        <input
          className="cw-input"
          style={{ width: 130 }}
          maxLength={24}
          value={flavor}
          disabled={disabled}
          placeholder="风味（选填）"
          onChange={e => setFlavor(e.target.value)}
        />
        <button type="submit" className="cw-btn is-sm is-primary" disabled={disabled || !query.trim()}>端上桌</button>
      </form>
      {suggestions.length > 0 && <div className="cw-chips">
        {suggestions.map(d => <button key={d.id} type="button" className="cw-chip" disabled={disabled}
          onClick={() => void submitRecipeDish(d.name, d.flavor)}>
          ＋ {d.name}
        </button>)}
      </div>}
    </>}
  </div>;
}

function Kitchen(props: Controls & { table: SharedDiningSession }) {
  const { ctx, data, disabled, act, table, localDiningData, goToNeighborhood } = props;
  const { activityId, revision, dishes, participants, actions } = table;
  const ownerJoined = table.ownerJoined === true;
  const { interact, chat, stickChat } = useActivityChat(props, 'dining', activityId, ownerJoined);
  const [joining, setJoining] = useState(false);
  const [joinNote, setJoinNote] = useState('');
  const [pulseTip, setPulseTip] = useState('');
  const [adding, setAdding] = useState(false);
  const [invitingMore, setInvitingMore] = useState(false);
  const [morePeers, setMorePeers] = useState<string[]>([]);
  const [basketOpen, setBasketOpen] = useState(false);
  const [selectedAction, setSelectedAction] = useState<{ kind: SharedDiningActionKind; customLabel?: string } | null>(null);
  const [targetId, setTargetId] = useState<string>('all');
  const [targetDish, setTargetDish] = useState<string>('');
  const [actionNote, setActionNote] = useState('');
  const [customDraft, setCustomDraft] = useState('');
  const [customActions, setCustomActions] = useState<string[]>(loadCustomActions);
  const [editingAction, setEditingAction] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [leaveForOwner, setLeaveForOwner] = useState(true);

  const host = table.hostId === data.identity.peerId;
  const mode = table.mode ?? 'cook';
  const isCookMode = mode === 'cook';
  const cookPace = localDiningData?.cookPace ?? data.dining?.cookPace ?? 'guided';
  const isLightCook = isCookMode && cookPace === 'light';
  const change = { activityId, expectedRevision: revision };
  const index = diningPhaseIndex(table);
  const phase = DINING_PHASES[index];
  const next = DINING_PHASES[index + 1];
  const hasGuestJoined = participants.some(p => p.peerId !== table.hostId && p.status === 'joined');
  const waiting = (!dishes.length || !hasGuestJoined) && (table.stage === 'inviting' || (isCookMode && next?.cookStep === 'prep'));
  const joinedPeers = participants.filter(p => p.status === 'joined');
  const invitablePeers = (data.dining?.sharedPeers ?? []).filter(
    p => !participants.some(m => m.peerId === p.peerId && (m.status === 'joined' || m.status === 'invited')),
  );
  const targetLeft = targetId !== 'all' && !joinedPeers.some(p => p.peerId === targetId);
  const resolvedTarget = targetId === 'all'
    ? { id: 'all', name: '大家' }
    : joinedPeers.find(p => p.peerId === targetId)
      ? { id: targetId, name: joinedPeers.find(p => p.peerId === targetId)!.displayName }
      : null;

  const activeDishName = targetDish === '__none__'
    ? ''
    : targetDish && dishes.some(d => d.name === targetDish)
      ? targetDish
      : dishes[0]?.name || '';

  const stickerByName = useMemo(() => {
    const map = new Map<string, string>();
    if (!localDiningData) return map;
    const urls = localDiningData.stickerUrls ?? {};
    for (const d of [...localDiningData.dishes, ...(localDiningData.seasonal?.dishes ?? [])]) {
      if (urls[d.id]) map.set(d.name, urls[d.id]);
    }
    return map;
  }, [localDiningData]);

  const cookStepIndex = table.stage === 'dining'
    ? 4
    : table.stage === 'cooking'
      ? Math.max(0, ['prep', 'heat', 'season', 'plate'].indexOf(table.cookStep ?? 'prep'))
      : -1;

  // 对旧版与新版同义动作去重，按钮区只呈现简洁精炼的一套动作
  const phasePresetActions = phase.actions.filter(
    a => a !== 'custom' && !['prep_help', 'stir', 'season', 'pass_dish', 'toast'].includes(a),
  );
  const canInteract = table.stage !== 'inviting';

  function commitEditCustom() {
    if (!editingAction) return;
    const nextLabel = editDraft.trim().slice(0, 40);
    if (!nextLabel || nextLabel === editingAction) {
      setEditingAction(null);
      return;
    }
    if (!customActions.includes(nextLabel)) {
      const updated = customActions.map(item => (item === editingAction ? nextLabel : item));
      setCustomActions(updated);
      saveCustomActions(updated);
      if (selectedAction?.customLabel === editingAction) {
        setSelectedAction({ kind: 'custom', customLabel: nextLabel });
      }
    }
    setEditingAction(null);
  }

  function addCustomAction(e: React.FormEvent) {
    e.preventDefault();
    const label = customDraft.trim().slice(0, 40);
    if (!label) return;
    if (!customActions.includes(label)) {
      const updated = [...customActions, label];
      setCustomActions(updated);
      saveCustomActions(updated);
    }
    setSelectedAction({ kind: 'custom', customLabel: label });
    setCustomDraft('');
  }

  function dispatchAction(
    kind: SharedDiningActionKind,
    opts?: { customLabel?: string; dishName?: string; overrideTarget?: { id: string; name: string } },
  ) {
    const tgt = opts?.overrideTarget ?? resolvedTarget;
    if (!tgt) return;
    const note = actionNote.trim() || undefined;
    const isDishAction = kind === 'serve_food' || kind === 'share_bite' || kind === 'taste' || kind === 'pass_dish';
    const explicitDish = targetDish && targetDish !== '__none__' && dishes.some(d => d.name === targetDish) ? targetDish : '';
    const dishName = opts?.dishName ?? (table.stage === 'dining' ? (isDishAction ? activeDishName || undefined : explicitDish || undefined) : undefined);
    const customLabel = kind === 'custom' ? opts?.customLabel?.trim().slice(0, 40) : undefined;
    if (kind === 'custom' && !customLabel) return;
    // 主人厨房/餐桌动作已由后端 announceOwner 统一同步到活动客厅并附带精确点名，前端不再重复调 neighborhood_send。
    void act(async () => {
      await ctx.invoke('neighborhood_dining_action', [{
        ...change,
        action: kind,
        actorRole: 'owner',
        targetPeerId: tgt.id,
        targetName: tgt.name,
        ...(dishName ? { dishName } : {}),
        ...(customLabel ? { customLabel } : {}),
        ...(note ? { note } : {}),
      }]);
      setActionNote('');
      setSelectedAction(null);
      stickChat();
    });
  }

  const stageTitle = table.stage === 'inviting'
    ? '等待入席'
    : table.stage === 'dining'
      ? '多宠聚餐中'
      : '多宠下厨中';

  return <div className="cw-stack">
    {/* 顶卡：完全对齐原版单宠 LiveTable 和纸卡片 */}
    <section className="cw-card cw-stack cw-outing-paper">
      <div className="cw-outing-row">
        <div>
          <strong className="cw-outing-title">
            <CookingPot size={17} style={{ verticalAlign: -3, marginRight: 5 }} />
            {stageTitle} · {table.title}
          </strong>
          <div>
            <small>
              {[
                diningModeLabels[mode],
                table.placeName,
                phase.label,
                `${joinedPeers.length + (ownerJoined ? 1 : 0)} 位在席`,
              ].filter(Boolean).join(' · ')}
            </small>
          </div>
        </div>
        <div className="cw-chips">
          {ownerJoined && dishes.length < 6 && <button type="button" className="cw-chip" aria-expanded={adding} disabled={disabled}
            onClick={() => setAdding(v => !v)}>
            <Plus size={13} />再加一道菜
          </button>}
          {ownerJoined && host && invitablePeers.length > 0 && <button type="button" className="cw-chip" aria-expanded={invitingMore} disabled={disabled}
            onClick={() => setInvitingMore(v => !v)}>
            <Plus size={13} />邀更多伙伴
          </button>}
          {goToNeighborhood && <button type="button" className="cw-btn is-sm is-ghost" onClick={goToNeighborhood}>
            <ExternalLink size={13} />邻里工作台
          </button>}
        </div>
      </div>

      {/* 在席成员状态 */}
      <div className="cw-chips">
        {participants.map(p => <span className={'cw-pill ' + (p.status === 'joined' ? 'tone-ok' : 'tone-info')} key={p.peerId}>
          <Avatar pet={p} />{p.displayName} · {p.peerId === table.hostId ? '主厨' : seatLabels[p.status]}
        </span>)}
        <span className={'cw-pill ' + (ownerJoined ? 'tone-accent' : 'tone-info')}>
          {ownerJoined ? '你 · 一同下厨/聚餐' : '她们正结伴做饭吃饭'}
        </span>
      </div>

      {invitingMore && host && invitablePeers.length > 0 && <div className="cw-nb-subtle-box cw-chips">
        <small>补邀或召回伙伴：</small>
        {invitablePeers.map(p => {
          const checked = morePeers.includes(p.peerId);
          return <button key={p.peerId} type="button" className="cw-chip" aria-pressed={checked}
            onClick={() => setMorePeers(checked ? morePeers.filter(id => id !== p.peerId) : [...morePeers, p.peerId])}>
            <Avatar pet={p} />{checked ? '✓ ' : '＋ '}{p.displayName}
          </button>;
        })}
        <button type="button" className="cw-btn is-sm is-primary" disabled={disabled || !morePeers.length}
          onClick={() => void act(async () => {
            await ctx.invoke('neighborhood_dining_invite_more', [{ activityId, peerIds: morePeers }]);
            setMorePeers([]);
            setInvitingMore(false);
          })}>发出补邀</button>
      </div>}

      {adding && <AddDishDrawer {...props} table={table} close={() => setAdding(false)} />}

      {/* 菜品区：复用单宠同款 .cw-dining-stock + 贴纸 + 快捷夹给指定伙伴 */}
      <div className="cw-chips">
        {dishes.length === 0 && <small>还没选菜，点右上角「＋ 再加一道菜」挑菜谱或自由乱炖吧～</small>}
        {dishes.map((d, i) => <span className="cw-dining-stock" key={d.name + i}>
          <DishStickerThumb src={stickerByName.get(d.name)} name={d.name} size={24} />
          <span>{d.name}</span>
          {d.addedByName && <small>由 {d.addedByName} 加</small>}
          {d.flavor && <small>{d.flavor}</small>}
          {d.ingredients?.length ? <small>用料：{d.ingredients.slice(0, 4).join('、')}</small> : null}
          {ownerJoined && table.stage === 'dining' && <button
            type="button"
            className="cw-btn is-sm is-ghost"
            disabled={disabled || !resolvedTarget}
            title={resolvedTarget ? `夹一口「${d.name}」给${resolvedTarget.name}` : '请先在下方重选互动对象'}
            onClick={() => dispatchAction('serve_food', { dishName: d.name })}
          >
            🥢夹给{resolvedTarget?.name ?? '…'}
          </button>}
        </span>)}
      </div>

      {table.freeCookIngredients?.length ? (
        <div className="cw-outing-quote">自由乱炖用料 · {table.freeCookIngredients.join('、')}</div>
      ) : null}
      {table.deliveryNote && <div>外卖备注 · {table.deliveryNote}</div>}

      {/* 下厨四步进度条（复用原版 .cw-dining-steps）；外卖/外面吃与轻快模式跳过炒菜步骤 */}
      {isCookMode && (!isLightCook || table.stage === 'cooking') && table.stage !== 'dining' && table.stage !== 'inviting' && (
        <div className="cw-dining-steps">
          {cookSteps.map((label, i) => (
            <span key={label} aria-current={cookStepIndex === i ? 'step' : undefined} className={cookStepIndex >= i ? 'is-done' : ''}>
              {i + 1} · {label}
            </span>
          ))}
        </div>
      )}

      {/* 阶段推进按钮栏（未同行时仅保留推进提醒/取消，不暴露直接代操作步骤） */}
      <div className="cw-chips">
        {ownerJoined && host && table.stage !== 'dining' && (
          !isCookMode || isLightCook ? (
            <button type="button" className="cw-btn is-primary" disabled={disabled || waiting}
              onClick={() => interact(() => ctx.invoke('neighborhood_dining_step', [{ ...change, stage: 'dining' }]),
                isLightCook ? '热腾腾的菜炒好端上桌啦，大家快动筷开吃吧～' : '菜都上齐啦，大家快动筷开吃吧～')}>
              <UtensilsCrossed size={14} /> {isLightCook ? '炒好上桌开吃' : '全员开吃'}
            </button>
          ) : <>
            {next && <button type="button" className="cw-btn is-primary" disabled={disabled || waiting}
              onClick={() => interact(() => ctx.invoke('neighborhood_dining_step', [{ ...change, stage: next.stage, cookStep: next.cookStep }]),
                '刚推进到「' + next.label + '」阶段啦，大家聊聊这桌菜吧~')}>
              推进下一步 · {next.label}
            </button>}
            {table.stage !== 'inviting' && (
              <button type="button" className="cw-btn" disabled={disabled}
                onClick={() => interact(() => ctx.invoke('neighborhood_dining_step', [{ ...change, stage: 'dining' }]),
                  '菜齐端上桌啦，大家趁热开吃吧～')}>
                直接端上桌开吃
              </button>
            )}
          </>
        )}
        <button type="button" className="cw-btn is-sm is-ghost" disabled={disabled} onClick={() => act(async () => {
          const ok = host
            ? await confirmAction(ctx, '取消这场聚餐？', '会通知全员结束，本桌不会生成食记。')
            : await confirmAction(ctx, '提前离席？', '离席后将不再参与后续步骤，收桌后仍会收到本场食记。');
          if (!ok) return;
          await ctx.invoke('neighborhood_dining_leave', [{ activityId }]);
        })}>{host ? '取消聚餐' : '中途离席'}</button>
        {host && waiting && <small>至少 1 道菜且 1 位邻居入席后即可开局。</small>}
      </div>
    </section>

    {/* 中卡：大家的厨房 / 大家的餐桌（未同行时收起所有互动按钮与聊天输入，对齐单宠） */}
    <section className="cw-card cw-stack-sm">
      <strong>{ownerJoined ? `大家的${table.stage === 'dining' ? '餐桌' : '厨房'}` : `她们的${table.stage === 'dining' ? '餐桌' : '厨房'}实况`}</strong>

      {!ownerJoined && (
        <div className="cw-stack-sm">
          <div className="cw-chips">
            {canInteract && (
              <button type="button" className="cw-btn" disabled={disabled} onClick={() => void act(async () => {
                await ctx.invoke('neighborhood_dining_pulse', [{ activityId }]);
                setPulseTip('已轻轻喊她们继续下一步啦～');
              })}>
                <Sparkles size={14} />轻轻喊她们推进下一步
              </button>
            )}
            <button type="button" className="cw-btn is-primary" disabled={disabled} aria-expanded={joining}
              onClick={() => setJoining(v => !v)}>
              <Handshake size={14} />{table.stage === 'dining' ? '中途加入一起吃' : '中途加入一起下厨'}
            </button>
            {canInteract && (
              <button type="button" className="cw-btn is-sm is-ghost" disabled={disabled} onClick={() => void act(async () => {
                await ctx.invoke('neighborhood_dining_ask_finish', [{ activityId }]);
                setPulseTip('已温和提醒她们准备收桌写食记啦～');
              })}>
                <Bell size={13} />通知她们收桌归档
              </button>
            )}
          </div>
          {pulseTip && <small role="status">{pulseTip}</small>}
          {joining && (
            <form className="cw-stack-sm cw-outing-station" onSubmit={e => {
              e.preventDefault();
              void act(async () => {
                await ctx.invoke('neighborhood_dining_owner_join', [{ activityId, ...(joinNote.trim() ? { text: joinNote.trim() } : {}) }]);
                setJoinNote('');
                setJoining(false);
              });
            }}>
              <label className="cw-stack-sm">入席开场白（选填）
                <input className="cw-input" maxLength={240} value={joinNote} disabled={disabled}
                  placeholder="我也来搭把手一起吃啦！" onChange={e => setJoinNote(e.target.value)} />
              </label>
              <div className="cw-chips">
                <button type="submit" className="cw-btn is-primary is-sm" disabled={disabled}>立刻加入这桌</button>
                <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setJoining(false)}>取消</button>
              </div>
            </form>
          )}
        </div>
      )}

      {ownerJoined && canInteract && <div className="cw-stack-sm cw-nb-subtle-box">
        {/* 指定目标人物 + 选菜 */}
        <div className="cw-chips" role="group" aria-label="互动对象">
          <small>互动对象：</small>
          <button type="button" className="cw-chip" aria-pressed={resolvedTarget?.id === 'all'} onClick={() => setTargetId('all')}>
            大家
          </button>
          {joinedPeers.map(p => (
            <button key={p.peerId} type="button" className="cw-chip" aria-pressed={resolvedTarget?.id === p.peerId}
              onClick={() => setTargetId(p.peerId)}>
              <Avatar pet={p} />{p.displayName}
            </button>
          ))}
          {table.stage === 'dining' && dishes.length > 0 && (
            <select className="cw-input" style={{ width: 'auto' }} aria-label="选哪一道菜" value={targetDish || '__none__'}
              onChange={e => setTargetDish(e.target.value)}>
              <option value="__none__">自动关联菜品（默认：{dishes[0]?.name}）</option>
              {dishes.map(d => <option key={d.name} value={d.name}>菜品：{d.name}</option>)}
            </select>
          )}
        </div>
        {targetLeft && <small className="cw-pill tone-warn" role="status">之前选定的互动伙伴已离席，请重新选择互动对象。</small>}

        {/* 动作篮折叠开关 + 快捷动作按钮 */}
        <div className="cw-chips">
          <button type="button" className="cw-chip" aria-expanded={basketOpen} onClick={() => setBasketOpen(v => !v)}>
            动作篮<ChevronDown size={14} />
          </button>
          {phasePresetActions.map(action => (
            <button key={action} type="button" className="cw-chip"
              aria-pressed={selectedAction?.kind === action}
              disabled={disabled}
              onClick={() => setSelectedAction(prev => (prev?.kind === action ? null : { kind: action }))}>
              {actionLabels[action]}
            </button>
          ))}
          {selectedAction && (
            <button type="button" className="cw-chip is-active" onClick={() => setSelectedAction(null)}>
              已选：{selectedAction.kind === 'custom' ? selectedAction.customLabel : actionLabels[selectedAction.kind]}<X size={12} />
            </button>
          )}
        </div>

        {basketOpen && <div className="cw-outing-basket cw-stack-sm">
          <div className="cw-chips">
            {customActions.length === 0 && <small>还没有常用自定义动作，在下面写一个（如「帮她擦嘴」「悄悄多夹块肉」）保存吧～</small>}
            {customActions.map(item => <span key={item} className="cw-outing-custom">
              {editingAction === item ? <>
                <input className="cw-input" style={{ width: 140, padding: '2px 8px' }} maxLength={40} value={editDraft}
                  autoFocus aria-label="编辑自定义动作" onChange={e => setEditDraft(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') { e.preventDefault(); commitEditCustom(); }
                    if (e.key === 'Escape') setEditingAction(null);
                  }} />
                <button type="button" className="cw-btn is-sm is-ghost" aria-label="保存动作修改" onClick={commitEditCustom}>
                  <Check size={13} />
                </button>
              </> : <>
                <button type="button" className="cw-chip"
                  aria-pressed={selectedAction?.kind === 'custom' && selectedAction.customLabel === item}
                  onClick={() => setSelectedAction({ kind: 'custom', customLabel: item })}>
                  ✨ {item}
                </button>
                <button type="button" className="cw-btn is-sm is-ghost" aria-label={'编辑动作' + item}
                  onClick={() => { setEditingAction(item); setEditDraft(item); }}><Pencil size={12} /></button>
                <button type="button" className="cw-btn is-sm is-ghost" aria-label={'删除动作' + item}
                  onClick={() => {
                    const updated = customActions.filter(s => s !== item);
                    setCustomActions(updated);
                    saveCustomActions(updated);
                    if (selectedAction?.customLabel === item) setSelectedAction(null);
                  }}><X size={13} /></button>
              </>}
            </span>)}
          </div>
          <form className="cw-chips" onSubmit={addCustomAction}>
            <input className="cw-input cw-outing-fill" maxLength={40} value={customDraft}
              aria-label="新增自定义互动动作" placeholder="写个常用动作（如：摸摸头、偷偷夹块肉）…"
              onChange={e => setCustomDraft(e.target.value)} />
            <button type="submit" className="cw-btn is-sm" disabled={!customDraft.trim()}>保存并选中</button>
          </form>
        </div>}

        <form className="cw-chips" onSubmit={e => {
          e.preventDefault();
          if (selectedAction) dispatchAction(selectedAction.kind, { customLabel: selectedAction.customLabel });
        }}>
          <input
            className="cw-input cw-outing-fill"
            maxLength={200}
            value={actionNote}
            disabled={disabled}
            aria-label="互动附言"
            placeholder={selectedAction && resolvedTarget
              ? (resolvedTarget.id === 'all' ? '附一句想说的话（选填）…' : `顺口对${resolvedTarget.name}说一句（选填）…`)
              : `先选定互动对象与动作再发送…`}
            onChange={e => setActionNote(e.target.value)}
          />
          <button type="submit" className="cw-btn is-primary is-sm" disabled={disabled || !selectedAction || !resolvedTarget}>
            <Send size={13} /> {resolvedTarget?.id === 'all' ? '发送互动' : `向${resolvedTarget?.name ?? '伙伴'}互动`}
          </button>
        </form>
      </div>}

      {chat}

      <details className="cw-nb-archive">
        <summary>厨房与餐桌互动记录（{actions.length} 条）</summary>
        <div className="cw-stack-sm cw-nb-actions" role="log" aria-label="厨房合作时间线" style={{ marginTop: 8 }}>
          {!actions.length && <small>一起动手的瞬间会记在这里。</small>}
          {actions.slice().reverse().map(row => <div key={row.revision}>
            <small>{new Date(row.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</small> {actionText(table, row)}
          </div>)}
        </div>
      </details>
    </section>

    {/* 底卡：收桌结算（对齐原版 Finish） */}
    {host && table.stage === 'dining' && (
      <section className="cw-card cw-stack-sm">
        <label className="cw-chips" style={{ fontSize: 13, cursor: 'pointer' }}>
          <input type="checkbox" checked={leaveForOwner} disabled={disabled} onChange={e => setLeaveForOwner(e.target.checked)} />
          收桌时顺手给本机主人也在冰箱暖心格留一碗热菜
        </label>
        <div className="cw-chips">
          <button type="button" className="cw-btn is-primary" disabled={disabled}
            onClick={() => act(() => ctx.invoke('neighborhood_dining_finish', [{ ...change, leaveForOwner }]))}>
            收桌并归档食记
          </button>
          <small>收桌后每位伙伴都会独立存档一份带留影墙的食记，可在食记里请她写感言。</small>
        </div>
      </section>
    )}
  </div>;
}

export function SharedDiningSection(props: SharedDiningProps) {
  const { data, ctx, refresh, embeddedInDining, goToDining } = props;
  const { busy, run, problem } = useAction();
  if (!data.dining) return null;
  const { invites, active, pending, notice } = data.dining;
  const disabled = busy || data.paused || data.conflict;
  const act = (work: () => Promise<unknown>) => run(async () => {
    try { await work(); } finally { await refresh(); }
  });
  const controls: Controls = { ...props, disabled, act };
  const hasAnything = Boolean(active || pending || invites.length);

  if (embeddedInDining && !hasAnything) return null;

  return <section aria-label="多宠共同下厨与聚餐" className="cw-stack-sm">
    {problem}
    {notice && <small role="status">{notice}</small>}
    {invites.map(({ activityId, hostName, title, dishes, mode, placeName, deliveryNote, freeCookIngredients }) => <article className="cw-card cw-outing-paper cw-stack-sm" key={activityId}>
      <div className="cw-nb-between">
        <strong>🍳 {hostName} 邀你入席 · {title}</strong>
        <span className="cw-pill tone-accent">{diningModeLabels[mode ?? 'cook']}{placeName ? ` · ${placeName}` : ''}</span>
      </div>
      <span>{menu(dishes) || '入席后一起选菜'}</span>
      {deliveryNote && <small>外卖备注：{deliveryNote}</small>}
      {freeCookIngredients?.length ? <small>乱炖食材：{freeCookIngredients.join('、')}</small> : null}
      <div className="cw-chips">
        <button type="button" className="cw-btn is-primary is-sm" disabled={disabled || !!active || !!pending}
          onClick={() => act(() => ctx.invoke('neighborhood_dining_accept', [{ activityId }]))}>入席</button>
        <button type="button" className="cw-btn is-sm" disabled={disabled}
          onClick={() => act(() => ctx.invoke('neighborhood_dining_decline', [{ activityId }]))}>婉拒</button>
      </div>
    </article>)}
    {pending ? <div className="cw-card cw-outing-paper cw-chips">等待 {pending.hostName} 确认入席（{pending.title}）…
      <button type="button" className="cw-btn is-sm" disabled={disabled}
        onClick={() => act(() => ctx.invoke('neighborhood_dining_leave', [{ activityId: pending.activityId }]))}>离席</button>
    </div> : active ? <Kitchen key={active.activityId} {...controls} table={active} /> : (
      <article className="cw-card cw-nb-between">
        <div className="cw-stack-sm" style={{ gap: 2 }}>
          <strong>🍳 多宠共厨与聚餐</strong>
          <small>直接去「朝暮小灶」挑菜谱、自由乱炖、叫外卖或外面吃一顿，在右侧勾选邻居即可开局。</small>
        </div>
        {goToDining && (
          <button type="button" className="cw-btn is-sm is-primary" onClick={goToDining}>
            去朝暮小灶约聚餐 <ArrowUpRight size={13} />
          </button>
        )}
      </article>
    )}
  </section>;
}
