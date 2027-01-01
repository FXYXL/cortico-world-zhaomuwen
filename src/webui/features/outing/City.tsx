import { useReducer, useRef, useState, type FormEvent } from 'react';
import { Camera, Check, ChevronDown, Compass, Footprints, Handshake, Heart, Home, Image, MapPin, Pencil, Send, Sparkles, Sun, X } from 'lucide-react';
import { OUTING_THEME_LABELS } from '../../../outing/types.ts';
import { useAutoStickBottom } from '../../utils/hooks.ts';
import { actionBasketReducer, departureMode, initialActionBasket, routeText } from './presentation.ts';
import { Nearby } from './Nearby.tsx';
import { NearbyPhotos } from './NearbyPhotos.tsx';
import type { OutingDiningBiteInput, OutingHomeInput, OutingInteractInput, OutingSession } from '../../api/types.ts';
import { Choices } from '../dining/Shared.tsx';
import { SharedOutingSection } from '../neighborhood/SharedOutingSection.tsx';
import type { OutingProps } from './OutingView.tsx';
import { DepartureControls, GiftMark, GiftTags, InteractionBubble, localMinute, OutingDialog, PagedGrid, phases, TripMeta, type Place } from './Shared.tsx';

const hours = { open: '营业中', closing_soon: '即将打烊', closed: '已打烊' };
export const fits = { indoor: '室内', outdoor: '户外', all: '晴雨皆宜' };
const filters = { all: '全部', ...OUTING_THEME_LABELS, indoor: '室内', outdoor: '户外', open: '营业中', custom: '我的自建', nearby: '实景', unfinished: '未探索完', market: '买菜地点' };

function Status({ place }: { place: Place }) {
  if (place.source === 'nearby') return <span className="cw-pill tone-warn"><MapPin size={12} />实景</span>;
  return <span className={`cw-pill ${place.hoursState === 'open' ? 'tone-ok' : place.hoursState === 'closing_soon' ? 'tone-warn' : ''}`}>
    {hours[place.hoursState]}
  </span>;
}

const actions = ['凑近一起看', '递杯热的', '帮她拍张照', '牵住她的手', '指给她看有趣的地方'];

const actionKey = 'cw.outing.actions';

function savedActions(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(actionKey) || '[]');
    return Array.isArray(stored) ? [...new Set(stored.filter((s) => typeof s === 'string' && s.trim() && !actions.includes(s)))] : [];
  } catch {
    return [];
  }
}

type LiveProps = Pick<OutingProps, 'busy' | 'run'> & { session: OutingSession };

type CurrentProps = LiveProps & Pick<OutingProps, 'ctx' | 'data' | 'builtins' | 'petName'>;

function LiveMessages({ ctx, session, busy, run, petName, builtins, data }: CurrentProps) {
  const messages = useRef<HTMLDivElement>(null);
  const entries = [...(session.interactions ?? [])];
  if (session.photos.length) {
    const shown = new Set(entries.filter((entry) => entry.kind === 'photo').map((entry) => entry.galleryId));
    for (const photo of session.photos) {
      if (!photo.galleryId || shown.has(photo.galleryId)) continue;
      entries.push({ ...photo, by: 'companion', kind: 'photo', text: photo.angle });
      shown.add(photo.galleryId);
    }
    entries.sort((a, b) => a.at - b.at);
  }
  useAutoStickBottom(messages, entries.length);

  return <div className="cw-stack-sm cw-outing-messages" ref={messages} role="log" aria-label={session.companion ? '同行对话' : '沿途分享'}>
    {!entries.length && !session.companion && <span>等她捎来路上的第一条分享吧。</span>}
    {entries.map((entry) => <InteractionBubble ctx={ctx} live={{ session, busy, run, builtins, data }}
      key={entry.id} entry={entry} owner={session.companion} petName={petName} />)}
  </div>;
}

function Solo(props: CurrentProps) {
  const { session, busy, run, data } = props;
  const [joining, setJoining] = useState(false);
  const [companion, setCompanion] = useState(() => departureMode(data.ownerName).companion);
  const [text, setText] = useState('');
  return (
    <section className="cw-card cw-stack cw-outing-paper">
      <div className="cw-outing-row">
        <strong className="cw-outing-title"><Compass size={18} /> 独行实况 · {session.placeName}</strong>
        <span className="cw-pill tone-ok">她正独自逛着</span>
        <TripMeta trip={session} />
      </div>
      <section className="cw-stack-sm">
        <strong>她的沿途动态</strong>
        {!!session.visited.length && <ol className="cw-outing-timeline">
          {[...session.visited].sort((a, b) => a.at - b.at).map((step) => (
            <li key={step.spot}>
              <strong>{localMinute(step.at)} · {step.spot}</strong>
              {(step.note || step.moment) && <span className="cw-outing-note"> · {step.note || step.moment}</span>}
            </li>
          ))}
        </ol>}
        <GiftTags trip={session} />
        <LiveMessages {...props} />
      </section>
      <div className="cw-chips cw-outing-rule">
        <button className="cw-btn" disabled={busy} onClick={() => run('outing_pulse', [])}>
          <Sparkles size={15} />轻轻唤她继续逛
        </button>
        <button className="cw-btn is-primary" disabled={busy} aria-expanded={joining} onClick={() => setJoining(!joining)}>
          <Handshake size={15} />中途加入同行
        </button>
      </div>
      {joining && <form className="cw-stack-sm cw-outing-station" onSubmit={(e) => {
        e.preventDefault();
        void run('outing_join', { companion, text });
      }}>
        <label>同行称呼<input className="cw-input" maxLength={80} value={companion} disabled={busy}
          onChange={(e) => setCompanion(e.target.value)} /></label>
        <label>开场白（可选）<textarea rows={2} className="cw-input" maxLength={600} value={text} disabled={busy}
          placeholder="我也忙完啦，这就过来找你一起逛！" onChange={(e) => setText(e.target.value)} /></label>
        <button className="cw-btn is-primary" disabled={busy}>去找她汇合</button>
      </form>}
      <div className="cw-chips">
        <button className="cw-btn is-sm is-ghost" disabled={busy}
          onClick={() => run('outing_ask_finish', { finishMode: 'home' })}>请她亲笔写手账收尾</button>
        <button className="cw-btn is-sm is-ghost" disabled={busy}
          onClick={() => run('outing_home', {})}>直接代她收好手账</button>
      </div>
    </section>
  );
}

export function BiteForm({ data, busy, run, close }: Pick<CurrentProps, 'data' | 'busy' | 'run'> & { close: () => void }) {
  const [dish, setDish] = useState('');
  const [note, setNote] = useState('');
  const [mode, setMode] = useState<NonNullable<OutingDiningBiteInput['mode']>>('feed');
  const picks = data.diningQuickPicks ?? [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !dish.trim()) return;
    const input: OutingDiningBiteInput = { dish: dish.trim(), note: note.trim(), mode };
    if (await run('outing_dining_bite', input)) close();
  }

  return <form className="cw-outing-station cw-stack-sm" onSubmit={submit}>
    {(['place', 'menu'] as const).map(source => {
      const group = picks.filter(p => p.source === source);
      return group.length > 0 && <div className="cw-chips" key={source}>
        <small>{source === 'place' ? '当地风物' : '小灶当令'}</small>
        {group.map(p => <button key={p.name} type="button" className="cw-chip" title={p.hint}
          aria-pressed={dish === p.name} disabled={busy} onClick={() => setDish(p.name)}>{p.name}</button>)}
      </div>;
    })}
    <input className="cw-input" aria-label="菜名或小吃名" placeholder="点选或自由输入任意小吃名…"
      maxLength={80} value={dish} disabled={busy} onChange={e => setDish(e.target.value)} />
    <input className="cw-input" aria-label="悄悄话" placeholder="捎一句悄悄话（选填）"
      maxLength={500} value={note} disabled={busy} onChange={e => setNote(e.target.value)} />
    <div className="cw-outing-row">
      <Choices label="投喂方式" options={{ feed: '喂她一口', share: '分她一半', eat: '吃一口' }} value={mode} change={setMode} />
      <button className="cw-btn is-primary is-sm" disabled={busy || !dish.trim()}>尝一尝</button>
    </div>
  </form>;
}

function Conversation(props: CurrentProps) {
  const { busy, run } = props;
  const [{ open, action }, dispatch] = useReducer(actionBasketReducer, initialActionBasket);
  const basket = useRef<HTMLButtonElement>(null);
  const biteButton = useRef<HTMLButtonElement>(null);
  const [biting, setBiting] = useState(false);
  const [text, setText] = useState('');
  const [custom, setCustom] = useState(savedActions);
  const [draft, setDraft] = useState<string>();
  const [editingAction, setEditingAction] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  function save(items: string[]) {
    setCustom(items);
    try { localStorage.setItem(actionKey, JSON.stringify(items)); } catch {
      // 存储受限时保留本次同游的动作。
    }
  }

  function commitEdit() {
    if (!editingAction) return;
    const next = editDraft.trim();
    if (!next || next === editingAction) {
      setEditingAction(null);
      return;
    }
    if (!actions.includes(next) && !custom.includes(next)) {
      save(custom.map((item) => (item === editingAction ? next : item)));
      if (action === editingAction) dispatch({ type: 'select', item: next });
    }
    setEditingAction(null);
  }

  function add() {
    const value = draft?.trim();
    if (!value) return;
    if (!actions.includes(value) && !custom.includes(value)) save([...custom, value]);
    dispatch({ type: 'save', item: value });
    setDraft(undefined);
    basket.current?.focus({ preventScroll: true });
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    const words = text.trim();
    if (!action && !words) return;
    const input: OutingInteractInput = action && words ? { kind: 'combo', action, text: words }
      : action ? { kind: 'action', action } : { kind: 'say', text: words };
    if (await run('outing_interact', input)) {
      dispatch({ type: 'clear' });
      setText('');
    }
  }

  return (
    <section className="cw-stack-sm">
      {props.builtins?.dining === true ? <>
        <div className="cw-outing-row">
          <strong>同行互动</strong>
          <button ref={biteButton} type="button" className="cw-chip" aria-expanded={biting}
            onClick={() => setBiting(!biting)}>🍡 顺手吃一口 / 投喂<ChevronDown size={14} /></button>
        </div>
        {biting && <BiteForm data={props.data} busy={busy} run={run} close={() => {
          setBiting(false);
          biteButton.current?.focus({ preventScroll: true });
        }} />}
      </> : <strong>同行互动</strong>}
      <LiveMessages {...props} />
      <form className="cw-stack-sm" onSubmit={send} onKeyDown={(e) => {
        if (!open || e.key !== 'Escape' || e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.stopPropagation();
        dispatch({ type: 'close' });
        basket.current?.focus();
      }}>
        <div className="cw-outing-attachments">
          <button ref={basket} type="button" className="cw-chip" aria-expanded={open}
            onClick={() => dispatch({ type: 'toggle' })}>动作篮（{actions.length + custom.length}）<ChevronDown size={14} /></button>
          {action && <button type="button" className="cw-chip" disabled={busy} title={action}
            aria-label={'取消附带动作「' + action + '」'} onClick={() => dispatch({ type: 'clear' })}>
            <span>附带动作：{action}</span><X size={13} />
          </button>}
        </div>
        {open && <div className="cw-outing-basket cw-stack-sm" role="group" aria-label="快捷动作">
          <div className="cw-chips">
            {[...actions, ...custom].map((item, i) => (
              <span className="cw-outing-custom" key={item}>
                {editingAction === item ? (
                  <>
                    <input className="cw-input" style={{ width: 150, padding: '2px 8px' }} maxLength={600} value={editDraft}
                      autoFocus aria-label="编辑自定义动作" onChange={(e) => setEditDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); commitEdit(); }
                        if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); setEditingAction(null); }
                      }} />
                    <button type="button" className="cw-btn is-sm is-ghost" aria-label="保存动作修改" onClick={commitEdit}><Check size={13} /></button>
                  </>
                ) : (
                  <>
                    <button type="button" className="cw-chip" disabled={busy} aria-pressed={action === item}
                      onClick={() => {
                        dispatch({ type: 'select', item });
                        basket.current?.focus();
                      }}>{item}</button>
                    {i >= actions.length && <>
                      <button type="button" className="cw-btn is-sm is-ghost" disabled={busy}
                        aria-label={'编辑动作「' + item + '」'} onClick={() => {
                          setEditingAction(item);
                          setEditDraft(item);
                        }}><Pencil size={12} /></button>
                      <button type="button" className="cw-btn is-sm is-ghost" disabled={busy}
                        aria-label={'删除动作「' + item + '」'} onClick={() => {
                          dispatch({ type: 'delete', item });
                          save(custom.filter((s) => s !== item));
                          basket.current?.focus({ preventScroll: true });
                        }}><X size={13} /></button>
                    </>}
                  </>
                )}
              </span>
            ))}
            <button type="button" className="cw-chip" disabled={busy} aria-expanded={draft !== undefined}
              onClick={() => setDraft(draft === undefined ? '' : undefined)}>+ 自定义</button>
          </div>
          {draft !== undefined && <div className="cw-chips">
            <input className="cw-input cw-outing-fill" autoFocus aria-label="自定义动作" placeholder="写下常用动作" maxLength={600}
              value={draft} disabled={busy} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add(); }
              }} />
            <button type="button" className="cw-btn is-sm" disabled={busy || !draft.trim()} onClick={add}>保存并选中</button>
          </div>}
        </div>}
        <div className="cw-chips">
          <input className="cw-input" aria-label="对她说" maxLength={600} value={text} disabled={busy}
            placeholder="对她说一句此刻的反应" onChange={(e) => setText(e.target.value)} />
          <button className="cw-btn is-primary" disabled={busy || (!text.trim() && !action)}><Send size={14} />发送</button>
        </div>
      </form>
    </section>
  );
}

function QuickGifts({ session, busy, run }: LiveProps) {
  const [name, setName] = useState('');
  const packed = (value: string) => session.keepsakes.some((item) => item.name === value);
  const collect = (value: string) => run('outing_keepsake_collect', { name: value, notify: true });
  return (
    <form className="cw-chips" onSubmit={async (e) => {
      e.preventDefault();
      if (name.trim() && !packed(name.trim()) && await collect(name.trim())) setName('');
    }}>
      <strong>随手拾起</strong>
      {session.place.keepsakes.map((item) => (
        <button type="button" className="cw-chip" key={item.name} disabled={busy || packed(item.name)}
          onClick={() => collect(item.name)}><GiftMark item={item} size={16} />{item.name}{packed(item.name) && <Check size={13} />}</button>
      ))}
      <input className="cw-input cw-outing-fill" value={name} disabled={busy} maxLength={80} aria-label="自定义小物"
        placeholder="自己发现的小物" onChange={(e) => setName(e.target.value)} />
      <button className="cw-btn is-sm" disabled={busy || !name.trim() || packed(name.trim())}>{packed(name.trim()) ? '已在背包' : '收进背包'}</button>
    </form>
  );
}

function Suggestions({ options, value, change }: { options: string[]; value: string; change: (s: string) => void }) {
  if (!options.length) return null;
  return <div className="cw-chips">{options.map((s) => (
    <button type="button" className="cw-chip" key={s} aria-pressed={s === value} onClick={() => change(s)}>{s}</button>
  ))}</div>;
}

function Together(props: CurrentProps) {
  const { session, busy, run, data } = props;
  const { place, visited } = session;
  const remaining = place.spots.filter((s) => !visited.some((v) => v.spot === s));
  const next = remaining[0];
  const step = session.currentSpot ? visited.find((v) => v.spot === session.currentSpot) : visited.at(-1);
  const [spot, setSpot] = useState('');
  const [note, setNote] = useState('');
  const [gift, setGift] = useState('');
  const [angle, setAngle] = useState('');
  const [postcard, setPostcard] = useState('');
  const [placeInRoom, setPlaceInRoom] = useState(false);
  const [reflection, setReflection] = useState('');
  const [continuing, setContinuing] = useState(false);
  const [askText, setAskText] = useState('');
  const [nextPlaceId, setNextPlaceId] = useState('');
  const [letCompanionWrite, setLetCompanionWrite] = useState(true);
  const destinations = data.places.filter((p) => p.id !== session.placeId && p.usage !== 'market');
  const destination = destinations.find((p) => p.id === nextPlaceId);
  const journal = { note: reflection, postcard, placeInRoom };
  const pending = !!(spot.trim() || gift.trim() || angle.trim() || note.trim());

  async function wander(e: FormEvent) {
    e.preventDefault();
    if (await run('outing_wander', { spot: spot.trim(), note, keepsake: gift, photoAngle: angle })) {
      setSpot('');
      setNote('');
      setGift('');
      setAngle('');
    }
  }

  return (
    <section className="cw-card cw-stack cw-outing-paper">
      <div className="cw-outing-row">
        <strong className="cw-outing-title"><Compass size={18} /> 双人同游 · {session.placeName}</strong>
        <TripMeta trip={session} />
      </div>
      <div className="cw-chips">
        <span className="cw-pill tone-ok"><MapPin size={14} />此刻 · {session.currentSpot || visited.at(-1)?.spot || '门口'}</span>
        {routeText(visited) || '刚刚抵达，挑个角落逛逛吧。'}
      </div>
      <div className="cw-outing-station cw-stack-sm">
        <strong>此刻站点速览 · {localMinute(step?.at ?? session.startedAt)} 抵达</strong>
        {step?.moment && step.moment !== step.note && <span>{step.moment}</span>}
        {step?.note && <span className="cw-outing-note">{step.note}</span>}
      </div>
      <GiftTags trip={session} />
      <QuickGifts session={session} busy={busy} run={run} />
      <div className="cw-outing-live">
        <Conversation {...props} />
        <form className="cw-stack-sm" onSubmit={wander}>
          <strong>逛逛角落</strong>
          <div className="cw-stack-sm">
            <label>角落
              <input className="cw-input" maxLength={80} value={spot}
                placeholder={next ? '下一处 · ' + next : '输入新角落或重访'} onChange={(e) => setSpot(e.target.value)} />
            </label>
            <Suggestions options={remaining} value={spot} change={setSpot} />
            <label>站点笔记<input className="cw-input" maxLength={300} placeholder="记下眼前这一刻" value={note} onChange={(e) => setNote(e.target.value)} /></label>
            <label>拾物<input className="cw-input" placeholder="挑一件或自己写" maxLength={80} value={gift} onChange={(e) => setGift(e.target.value)} /></label>
            <Suggestions options={place.keepsakes.map((k) => k.name)} value={gift} change={setGift} />
            <label>取景点<input className="cw-input" placeholder="回家后可绑定照片" maxLength={160} value={angle} onChange={(e) => setAngle(e.target.value)} /></label>
            <Suggestions options={place.photoAngles} value={angle} change={setAngle} />
          </div>
          <button className="cw-btn" disabled={busy || !(spot.trim() || next)}><Footprints size={14} />逛下一处</button>
        </form>
      </div>
      <div className="cw-outing-row cw-outing-rule">
        <label className="cw-chips">
          <input type="checkbox" checked={letCompanionWrite} onChange={(e) => setLetCompanionWrite(e.target.checked)} />
          请她亲笔写手账感言和明信片
        </label>
        {!!data.roomsSummary.length && !!session.keepsakes.length && (
          <label className="cw-chips">
            <input type="checkbox" checked={placeInRoom} onChange={(e) => setPlaceInRoom(e.target.checked)} />
            把带回的新拾物直接摆进小房间（最后一件）
          </label>
        )}
      </div>
      {!letCompanionWrite && (
        <div className="cw-outing-grid is-small">
          <label>手账感言<textarea rows={2} className="cw-input" maxLength={300} placeholder="想把什么留给今天？" value={reflection}
            onChange={(e) => setReflection(e.target.value)} /></label>
          <label>自定义明信片寄语<textarea rows={2} className="cw-input" maxLength={600} placeholder="留空自动写一张明信片" value={postcard}
            onChange={(e) => setPostcard(e.target.value)} /></label>
        </div>
      )}
      <div className="cw-outing-row">
        {pending && <span>先逛下一处，收好这次的记录再离开。</span>}
        <div className="cw-chips">
          <button className="cw-btn is-primary" disabled={busy || pending}
            onClick={() => letCompanionWrite
              ? run('outing_ask_finish', { finishMode: 'home', placeInRoom })
              : run('outing_home', journal)}>
            <Home size={14} />{letCompanionWrite ? '请她收尾回家' : '直接回家结算'}
          </button>
          <button className="cw-btn" disabled={busy || pending} aria-expanded={continuing}
            onClick={() => setContinuing(!continuing)}><Compass size={14} />离开这站 · 问她接着逛</button>
        </div>
      </div>
      {continuing && <form className="cw-stack-sm cw-outing-station" onSubmit={async (e) => {
        e.preventDefault();
        if (busy || pending) return;
        const nextPayload = destination ? { nextPlaceId: destination.id, nextPlaceName: destination.name } : {};
        if (letCompanionWrite) {
          if (await run('outing_ask_finish', { finishMode: 'continue', askText, placeInRoom, ...nextPayload })) {
            setAskText('');
            setContinuing(false);
          }
          return;
        }
        const input: OutingHomeInput = { ...journal, finishMode: 'continue', askText, ...nextPayload };
        void run('outing_home', input, '已收好这站手账，并问她要不要接着逛啦～');
      }}>
        <label>想对她说的话<textarea rows={2} className="cw-input" maxLength={600} value={askText} disabled={busy}
          placeholder="这里逛得差不多啦，还想不想再去别处转转？" onChange={(e) => setAskText(e.target.value)} /></label>
        <label>下一站意向<select className="cw-input" value={destination?.id ?? ''} disabled={busy}
          onChange={(e) => setNextPlaceId(e.target.value)}>
          <option value="">由她决定 / 看接下来的安排</option>
          {destinations.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        <button className="cw-btn is-primary" disabled={busy || pending}>
          {letCompanionWrite ? '请她写完这站手账并回答' : '直接收好这站并问她'}
        </button>
      </form>}
    </section>
  );
}

const lightKey = 'cw.outing.lightCollapsed';

function themeName(p: Place) {
  return p.customThemeLabel || OUTING_THEME_LABELS[p.theme];
}

function seenCount(p: Place, session: OutingSession | null) {
  return p.spots.filter((spot) => p.footprint?.spots.includes(spot)
    || (session?.placeId === p.id && session.visited.some((v) => v.spot === spot))).length;
}

export function City(props: OutingProps & { open: (id: string) => void }) {
  const { data, open } = props;
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(lightKey) === '1'; } catch { return false; }
  });
  function toggleLight() {
    setCollapsed(!collapsed);
    try { localStorage.setItem(lightKey, collapsed ? '0' : '1'); } catch {
      // 存储受限时只保留本次视图状态。
    }
  }
  const { session, weather, timePhase } = data;
  const places = data.places.filter(p => p.usage !== 'market');
  const Current = session?.companion ? Together : Solo;
  const matches = places.filter((p) => p.wished && p.hoursState !== 'closed' && p.fit >= 0 && weather.text);
  const pool = filter === 'market' ? data.places.filter(p => p.usage === 'market') : places;
  const visible = pool.filter((p) => {
    const match = filter === 'market' || filter === 'all' || filter === p.theme || filter === p.weatherFit
      || (filter === 'nearby' && p.source === 'nearby') || (filter === 'unfinished' && seenCount(p, session) < p.spots.length)
      || (filter === 'open' && p.source !== 'nearby' && p.hoursState !== 'closed') || (filter === 'custom' && p.source === 'custom');
    return match && [p.name, themeName(p), p.geoMeta?.address, ...p.aliases, ...p.tags, p.desc, ...p.spots, ...p.keepsakes.map((k) => k.name)]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase());
  });
  const nbData = props.neighborhood?.snapshot;
  const nbLive = Boolean(nbData?.outing?.active || nbData?.outing?.pending);
  const nbHasBanner = Boolean(nbLive || nbData?.outing?.invites?.length);
  return (
    <>
      <Nearby {...props} />
      {nbData && nbHasBanner && (
        <div className="cw-nb cw-stack-sm">
          <SharedOutingSection
            ctx={props.ctx}
            data={nbData}
            refresh={props.neighborhood!.refresh}
            embeddedInOuting
            localPlaces={data.places}
            goToNeighborhood={props.neighborhood?.goToNeighborhood}
          />
        </div>
      )}
      {session ? <Current {...props} key={session.id} session={session} /> : !nbLive && (
        <section className="cw-card cw-stack-sm cw-outing-paper">
          <button className="cw-outing-fold" aria-expanded={!collapsed} onClick={toggleLight}>
            <strong className="cw-chips"><Sun size={17} />此刻光影与天气推荐</strong>
            <span>{[data.timePhaseLabel, weather.text].filter(Boolean).join(' · ')}</span><ChevronDown size={16} />
          </button>
          {!collapsed && <div className="cw-outing-grid is-small">
            {places.slice(0, 4).map((p) => (
              <button key={p.id} className="cw-outing-link cw-card cw-stack-sm" onClick={() => open(p.id)}>
                <strong>{p.name}</strong>
                <span className="cw-outing-cut">{(weather.rainy && p.rainVibe) || p.timeVibes[timePhase] || p.desc || p.spots.join(' · ')}</span>
              </button>
            ))}
          </div>}
          {!collapsed && !!matches.length && (
            <div className="cw-chips cw-outing-wish">
              <Heart size={15} />天气正好，去赴约
              {matches.map((p) => <button key={p.id} className="cw-chip" onClick={() => open(p.id)}>{p.name}</button>)}
            </div>
          )}
        </section>
      )}
      <div className="cw-outing-row">
        <div className="cw-chips">
          {Object.entries(filters).map(([key, label]) => (
            <button key={key} className={`cw-chip${key === filter ? ' is-active' : ''}`} aria-pressed={key === filter}
              onClick={() => setFilter(key)}>{label}</button>
          ))}
        </div>
        <input type="search" className="cw-input cw-outing-search" aria-label="搜索地点" placeholder="搜地点、角落或拾物…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <PagedGrid items={visible} unit="处" modes={{ 按主题折叠: themeName }}
        filters={JSON.stringify([filter, query])} render={(p) => {
          const seen = seenCount(p, session);
          return (
            <button className="cw-card cw-outing-link cw-stack-sm" key={p.id} onClick={() => open(p.id)}>
              <span className="cw-outing-row"><strong className="cw-outing-title">{p.name}</strong><Status place={p} /></span>
              <span className="cw-chips">
                {themeName(p)} · {fits[p.weatherFit]}
                {p.resolvedSceneName && <span className="cw-pill" title={p.resolvedSceneName}><Image size={12} />场景卡</span>}
              </span>
              <span className="cw-outing-cut">{p.desc || p.spots.join(' · ')}</span>
              <span className="cw-chips cw-outing-progress">
                <Footprints size={14} />已探索 {seen}/{p.spots.length}
                <progress value={seen} max={p.spots.length} />
                {p.wished && <Heart size={14} aria-label="想去" />}
              </span>
            </button>
          );
        }} />
      {!visible.length && <div className="cw-empty">没有匹配的小景，换个关键词试试。</div>}
    </>
  );
}

export function SceneOptions({ scenes, value }: { scenes: string[]; value?: string }) {
  return (
    <>
      <option value="">自动匹配同名或别名场景</option>
      {value && !scenes.includes(value) && <option value={value}>{value}（素材缺失）</option>}
      {scenes.map((name) => <option key={name}>{name}</option>)}
    </>
  );
}

export function PlaceDetail(props: OutingProps & {
  place: Place; error: string; close: () => void; edit: () => void;
}) {
  const { place: p, data, run, busy, error, close, edit } = props;
  const [confirm, setConfirm] = useState(false);
  const { session } = data;
  const canReset = p.builtin && p.overridden;
  const action = canReset ? '还原预设' : '删除地点';
  return (
    <OutingDialog title={p.name} close={close}>
      <div className="cw-chips">
        <Status place={p} />{p.source === 'nearby' ? (p.geoMeta?.address || '街道地址未标注') : p.hours.open === p.hours.close ? '全天' : p.hours.open + '–' + p.hours.close}
        {p.geoMeta?.businessHours && <span>营业时间 · {p.geoMeta.businessHours}</span>}
        <span>{themeName(p)} · {fits[p.weatherFit]}</span>
        {p.aliases.length > 0 && <span>又名 {p.aliases.join('、')}</span>}
      </div>
      <NearbyPhotos {...props} />
      <div className="cw-stack-sm cw-card cw-outing-paper">
        {p.desc && <div className="cw-outing-quote">{p.desc}</div>}
        {Object.entries(p.timeVibes).map(([key, text]) => text && (
          <div key={key}><span className={`cw-pill ${key === data.timePhase ? 'tone-accent' : ''}`}>{phases[key as keyof typeof phases]}</span> {text}</div>
        ))}
        {p.rainVibe && <div><span className="cw-pill tone-info">雨天</span> {p.rainVibe}</div>}
      </div>
      <div className="cw-chips">
        <MapPin size={15} />特色角落
        {p.spots.map((s) => {
          const visited = p.footprint?.spots.includes(s) || (session?.placeId === p.id && session.visited.some((v) => v.spot === s));
          return <span key={s} className={`cw-pill ${visited ? 'tone-ok' : ''}`}>{visited && <Check size={12} />}{s}</span>;
        })}
      </div>
      {!!p.photoAngles.length && <div className="cw-chips"><Camera size={15} />推荐取景 · {p.photoAngles.join('、')}</div>}
      {!!p.keepsakes.length && <div className="cw-stack-sm">
        {p.keepsakes.map((k) => <div key={k.name} className="cw-chips"><GiftMark item={k} />{k.category && <span className="cw-pill">{k.category}</span>}<b>{k.name}</b>{k.story}</div>)}
      </div>}
      <label>场景素材卡 · 修改即保存{p.resolvedSceneName && ' · ' + p.resolvedSceneName}
        <select className="cw-input" value={p.sceneName || ''} disabled={busy} onChange={(e) =>
          run('outing_place_save', { id: p.id, name: p.name, sceneName: e.target.value })}>
          <SceneOptions scenes={data.sceneNames} value={p.sceneName} />
        </select>
      </label>
      {error && <div role="alert" className="cw-banner is-error">{error}</div>}
      {!session && <DepartureControls {...props} />}
      <div className="cw-chips">
        {!p.wished && <button className="cw-btn" disabled={busy} onClick={() => run('outing_wish_add', { placeId: p.id })}>加入想去清单</button>}
        <button className="cw-btn" disabled={busy} onClick={edit}>编辑地点</button>
        {(canReset || !p.builtin) && <button className="cw-btn is-danger" disabled={busy} onClick={() => setConfirm(true)}>{action}</button>}
      </div>
      {confirm && (
        <div className="cw-chips">
          确定{action}？已有手账与拾物会保留。
          <button className="cw-btn is-danger" disabled={busy} onClick={async () => {
            if (await run(canReset ? 'outing_place_reset' : 'outing_place_delete', p.id)) close();
          }}>确定</button>
          <button className="cw-btn" onClick={() => setConfirm(false)}>取消</button>
        </div>
      )}
    </OutingDialog>
  );
}
