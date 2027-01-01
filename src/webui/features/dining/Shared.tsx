import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSkinAttributes } from '../../theme/useTheme.ts';
import { createPortal } from 'react-dom';
import { Camera } from 'lucide-react';
import { isDrinkName, TASTE_AXES, TASTE_LABELS } from '../../../dining/types.ts';
import { toErrorMessage } from '../../api/client.ts';
import type { DiningDish, DiningMenuResult, DiningRadars, DiningSession, Ingredient, TasteAxis, TasteScores, WebUiPanelContext } from '../../api/types.ts';
import { focusOutingDialog } from '../outing/presentation.ts';
import { SpeechSegments, type SpeechMoodSegment } from '../../components/SpeechSegments.tsx';
import { localMinute, OutingDialog } from '../outing/Shared.tsx';
import type { DiningProps } from './DiningView.tsx';

export const categories = {
  home: '家常小炒', regional: '地方风味', noodle_rice: '面饭主食', breakfast: '早餐',
  street: '街头小吃', world: '世界料理', dessert: '甜点', drink: '饮品',
};
export const roles = { owner_chef: '我掌勺', companion_chef: '她掌勺', together: '一起乱炖' };
export const ingredientGroups = {
  veg: '蔬菜菌菇', meat: '肉禽水产', dairy: '蛋奶豆制品', staple: '主食', fruit: '水果', flavor: '灵魂料',
};

export function acceptanceGrade(score: number): { label: string; tone: 'love' | 'like' | 'mid' | 'low' | 'avoid' } {
  if (score <= 0) return { label: '忌口', tone: 'avoid' };
  if (score >= 80) return { label: '挚爱', tone: 'love' };
  if (score >= 60) return { label: '喜欢', tone: 'like' };
  if (score >= 35) return { label: '适中', tone: 'mid' };
  return { label: '少碰', tone: 'low' };
}

export function Choices<T extends string>({ options, value, change, label }: {
  options: Partial<Record<T, string>>; value: T; change: (key: T) => void; label: string;
}) {
  return <div className="cw-chips" role="group" aria-label={label}>
    {(Object.keys(options) as T[]).map(key => <button key={key} type="button" className="cw-chip"
      aria-pressed={value === key} onClick={() => change(key)}>{options[key]}</button>)}
  </div>;
}

export function SelectField<T extends string>({ options, label, value, change }: {
  options: Record<T, string>; label: string; value: T; change: (key: T) => void;
}) {
  return <select className="cw-input" aria-label={label} value={value} onChange={e => change(e.target.value as T)}>
    {(Object.keys(options) as T[]).map(key => <option key={key} value={key}>{options[key]}</option>)}
  </select>;
}

export function StudioPortal({ children, label }: { children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => focusOutingDialog(ref.current!), []);
  const skinAttributes = useSkinAttributes();
  const dialog = <div ref={ref} tabIndex={-1} className="cw-dining-studio"
    role="dialog" aria-modal="true" aria-label={label} onKeyDown={e => {
      e.stopPropagation();
      if (e.nativeEvent.isComposing || e.defaultPrevented) return;
      const layer = [...e.currentTarget.querySelectorAll<HTMLElement>('.cw-studio-lightbox')].at(-1);
      if (e.key === 'Escape') {
        e.preventDefault();
        layer?.click();
      }
      if (e.key === 'Tab' && layer) {
        const fields = [...layer.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex="0"]')]
          .filter(el => !el.matches(':disabled') && el.tabIndex >= 0 && el.getClientRects().length);
        if (!layer.contains(e.target as Node) || e.target === (e.shiftKey ? fields[0] : fields.at(-1))) {
          e.preventDefault();
          (e.shiftKey ? fields.at(-1) : fields[0])?.focus();
        }
      }
    }}
    onWheel={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>{children}</div>;
  // 保持 .cw-root 为外层作用域以命中 @scope (.cw-root)，同时用 fixed 彻底脱离 body 文档流避免挤压宿主页面
  return createPortal(
    <div className="cw-root" {...skinAttributes} style={{ position: 'fixed', inset: 0, zIndex: 10010 }}>
      {dialog}
    </div>,
    document.body,
  );
}

export function DeleteButton({ label, detail, busy, remove }: {
  label: string; detail: string; busy: boolean; remove: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="cw-btn is-ghost is-sm" disabled={busy} onClick={() => setOpen(true)}>{label}</button>
    {open && <OutingDialog title={label} close={() => setOpen(false)}>
      <div>{detail}</div>
      <div className="cw-chips">
        <button className="cw-btn" onClick={() => setOpen(false)}>取消</button>
        <button className="cw-btn is-primary" disabled={busy} onClick={() => { setOpen(false); void remove(); }}>确认{label}</button>
      </div>
    </OutingDialog>}
  </>;
}

export function IngredientPicker({ ingredients, selected, change, limit = Infinity }: {
  ingredients: Ingredient[]; selected: string[]; change: (ids: string[]) => void; limit?: number;
}) {
  const [group, setGroup] = useState<Ingredient['group'] | ''>('');
  const [query, setQuery] = useState('');
  const items = ingredients.filter(i => (!group || i.group === group)
    && [i.name, ...i.aliases].some(word => word.toLowerCase().includes(query.trim().toLowerCase())));
  return <div className="cw-stack-sm">
    <div className="cw-outing-row cw-outing-filters">
      <SelectField label="食材分类" options={{ '': '全部食材 · ' + ingredients.length, ...ingredientGroups }} value={group} change={setGroup} />
      <input type="search" aria-label="搜索食材" className="cw-input" placeholder="搜食材或别名…" value={query} onChange={e => setQuery(e.target.value)} />
    </div>
    <div className="cw-chips cw-dining-bin">
      {items.map(i => {
        const active = selected.includes(i.id);
        return <button key={i.id} type="button" className="cw-chip" aria-pressed={active}
          disabled={!active && selected.length >= limit} onClick={() => change(active ? selected.filter(id => id !== i.id) : [...selected, i.id])}>
          {active && '✓ '}{i.name}
        </button>;
      })}
      {!items.length && <span>没有找到食材</span>}
    </div>
    {!!selected.length && <div className="cw-chips">
      <small>已选 {selected.length} 样 · {ingredients.filter(i => selected.includes(i.id)).map(i => i.name).join('、')}</small>
      <button type="button" className="cw-chip" onClick={() => change([])}>清空</button>
    </div>}
  </div>;
}

export function DishStickerThumb({ src, name, size = 52, onClick }: {
  src?: string; name: string; size?: number; onClick?: () => void;
}) {
  if (!src) return null;
  const image = <img className="cw-dining-sticker" src={src} alt={name + '美食贴纸'} width={size} height={size} />;
  return onClick ? <button type="button" className="cw-dining-sticker-zoom" aria-label={'放大查看' + name + '美食贴纸'}
    aria-haspopup="dialog" onClick={onClick}>{image}</button> : image;
}

export function DishTags({ dish }: { dish: DiningDish }) {
  if (!dish.tags?.length) return null;
  return <div className="cw-chips" aria-label="自定义标签">
    {dish.tags.map(tag => <span className="cw-pill tone-accent cw-dining-custom-tag" key={tag}>#{tag}</span>)}
  </div>;
}

/** 菜品 10 维定量风味条 + 摆盘、香气、口感、余韵、做法步骤与连贯吃播画面。 */
export function DishTaste({ dish }: { dish: DiningDish }) {
  const rankedAxes = TASTE_AXES
    .map(axis => ({ axis, label: TASTE_LABELS[axis], value: dish.tasteScores?.[axis] ?? 0 }))
    .filter(item => item.value > 0)
    .sort((a, b) => b.value - a.value);
  return <div className="cw-stack-sm">
    <div className="cw-chips">{[categories[dish.category], dish.cuisine, dish.temp, ...dish.flavors].map((v, i) =>
      <span key={i} className="cw-pill">{v}</span>)}</div>
    <DishTags dish={dish} />
    {rankedAxes.length > 0 && <div className="cw-dining-spectrum" aria-label="10 维口味分值">
      {rankedAxes.map(({ axis, label, value }) => (
        <div className="cw-dining-spectrum-item" key={axis}>
          <span>{label}</span>
          <div className="cw-dining-bar"><i style={{ width: `${Math.min(100, value * 20)}%` }} /></div>
          <small>{value}/5</small>
        </div>
      ))}
    </div>}
    <div className="cw-dining-taste">
      {dish.plating && <><b>端上桌</b><span>{dish.plating}</span></>}
      <b>闻起来</b><span>{dish.aroma}</span>
      <b>入口感</b><span>{dish.texture}</span>
      {dish.aftertaste && <><b>余韵</b><span>{dish.aftertaste}</span></>}
      <b>这一口</b><span>{dish.bite}</span>
    </div>
    {dish.eatingMoments?.length > 0 && <div className="cw-stack-sm cw-dining-moments">
      <strong>吃起来的画面</strong>
      <ul>{dish.eatingMoments.map((line, i) => <li key={i}>{line}</li>)}</ul>
    </div>}
    {dish.steps?.length > 0 && <div className="cw-stack-sm cw-dining-recipe-steps">
      <strong>简明做法（{dish.steps.length} 步）</strong>
      <ol>{dish.steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
    </div>}
  </div>;
}

/** 手绘质感十边形双人 10 维风味雷达图。 */
export function TasteRadarChart({ radars, petName }: { radars: DiningRadars; petName: string }) {
  const [view, setView] = useState<'both' | 'companion' | 'owner'>('both');
  const cx = 170;
  const cy = 152;
  const maxR = 104;
  const count = TASTE_AXES.length;

  function point(index: number, ratio: number): [number, number] {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    return [cx + Math.cos(angle) * maxR * ratio, cy + Math.sin(angle) * maxR * ratio];
  }

  function polygon(scores: TasteScores): string {
    return TASTE_AXES.map((axis, i) => {
      const r = Math.max(0.06, Math.min(1, (scores[axis] ?? 0) / 100));
      const [x, y] = point(i, r);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
  }

  function ringPath(ratio: number): string {
    return TASTE_AXES.map((_, i) => {
      const [x, y] = point(i, ratio);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
  }

  const showCompanion = view === 'both' || view === 'companion';
  const showOwner = view === 'both' || view === 'owner';

  return <section className="cw-card cw-outing-paper cw-stack-sm cw-dining-radar-card">
    <div className="cw-outing-row">
      <div>
        <strong className="cw-outing-title">双人 10 维风味光谱</strong>
        <div><small>依据食用记录、评分、收藏、忌口与接受度微调动态绘制</small></div>
      </div>
      <Choices label="雷达视角" value={view} change={setView}
        options={{ both: '双人叠影', companion: petName, owner: '我' }} />
    </div>
    <div className="cw-dining-radar-layout">
      <svg className="cw-dining-radar" viewBox="0 0 340 304" role="img" aria-label="双人十维风味雷达图">
        {[0.25, 0.5, 0.75, 1].map(ratio => (
          <polygon key={ratio} points={ringPath(ratio)} className="cw-radar-ring" />
        ))}
        {TASTE_AXES.map((axis, i) => {
          const [x2, y2] = point(i, 1);
          const [lx, ly] = point(i, 1.22);
          return <g key={axis}>
            <line x1={cx} y1={cy} x2={x2} y2={y2} className="cw-radar-axis" />
            <text x={lx} y={ly} className="cw-radar-label" textAnchor="middle" dominantBaseline="central">
              {TASTE_LABELS[axis]}
            </text>
          </g>;
        })}
        {showOwner && <g className="cw-radar-series is-owner">
          <polygon points={polygon(radars.owner.scores)} />
          {TASTE_AXES.map((axis, i) => {
            const val = radars.owner.scores[axis] ?? 0;
            const [x, y] = point(i, Math.max(0.06, Math.min(1, val / 100)));
            return <circle key={axis} cx={x} cy={y} r={3.6}><title>{`我 · ${TASTE_LABELS[axis]} ${val}%`}</title></circle>;
          })}
        </g>}
        {showCompanion && <g className="cw-radar-series is-companion">
          <polygon points={polygon(radars.companion.scores)} />
          {TASTE_AXES.map((axis, i) => {
            const val = radars.companion.scores[axis] ?? 0;
            const [x, y] = point(i, Math.max(0.06, Math.min(1, val / 100)));
            return <circle key={axis} cx={x} cy={y} r={3.6}><title>{`${petName} · ${TASTE_LABELS[axis]} ${val}%`}</title></circle>;
          })}
        </g>}
      </svg>
      <div className="cw-stack-sm cw-dining-radar-legend">
        <div className="cw-dining-legend-item is-companion">
          <span className="cw-radar-swatch is-companion" />
          <div>
            <strong>{petName}的口味素描</strong>
            <div>{radars.companion.summary}</div>
          </div>
        </div>
        <div className="cw-dining-legend-item is-owner">
          <span className="cw-radar-swatch is-owner" />
          <div>
            <strong>我的口味素描</strong>
            <div>{radars.owner.summary}</div>
          </div>
        </div>
        <div className="cw-chips">
          {TASTE_AXES.map((axis: TasteAxis) => {
            const c = radars.companion.scores[axis] ?? 0;
            const o = radars.owner.scores[axis] ?? 0;
            const fit = Math.abs(c - o) <= 15 && Math.min(c, o) >= 60;
            if (!fit) return null;
            return <span key={axis} className="cw-pill tone-ok">✦ 契合 · {TASTE_LABELS[axis]}</span>;
          })}
        </div>
      </div>
    </div>
  </section>;
}

/** 高德/附近菜市场实景照片预览条，支持放大灯箱与一键存为生图场景参考图。 */
export function MarketPhotoStrip({ ctx, title, address, photos, imggen, onSavedRef }: {
  ctx: WebUiPanelContext;
  title: string;
  address?: string;
  photos: string[];
  imggen: boolean;
  onSavedRef?: (refTitle: string) => void;
}) {
  const [images, setImages] = useState<Record<string, string>>({});
  const [viewing, setViewing] = useState<number>();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const strip = useRef<HTMLDivElement>(null);
  const list = photos.slice(0, 6);

  useEffect(() => {
    if (!list.length || !strip.current) return;
    let active = true;
    for (const url of list) {
      if (images[url] !== undefined) continue;
      void ctx.invoke('outing_nearby_photo', [{ url }])
        .then(res => (res.ok ? res.dataUrl : ''))
        .catch(() => '')
        .then(dataUrl => {
          if (active) setImages(prev => ({ ...prev, [url]: dataUrl }));
        });
    }
    return () => { active = false; };
  }, [ctx, list.join('|')]);

  if (!list.length) return null;
  const currentUrl = viewing !== undefined ? list[viewing] : undefined;

  async function saveSceneRef() {
    if (!currentUrl) return;
    setSaving(true);
    setNotice('');
    try {
      const res = await ctx.invoke('outing_nearby_save_ref', [{
        url: currentUrl,
        title,
        note: [address, '逛菜市场/超市生鲜实景参考'].filter(Boolean).join(' · '),
      }]);
      setNotice(res.message);
      if (res.ok) onSavedRef?.(res.item?.title || title);
    } catch (err) {
      setNotice(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return <>
    <div className="cw-nearby-photos" ref={strip} aria-label="菜场实景照片">
      {list.map((url, i) => (
        <button type="button" key={url + i} disabled={!images[url]}
          aria-label={'查看实景 · ' + title + ' ' + (i + 1)}
          onClick={() => { setViewing(i); setNotice(''); }}>
          {images[url] ? <img src={images[url]} alt={title} /> : images[url] === '' ? '暂不可用' : <Camera size={16} />}
        </button>
      ))}
    </div>
    {currentUrl && images[currentUrl] && (
      <OutingDialog variant="is-lightbox" title={title + ' · 菜场实景'} close={() => setViewing(undefined)}
        turn={list.length > 1 ? step => setViewing((viewing! + step + list.length) % list.length) : undefined}>
        <img className="cw-outing-original" src={images[currentUrl]} alt={title} onClick={() => setViewing(undefined)} />
        {imggen && <div className="cw-nearby-save">
          {notice && <div aria-live="polite">{notice}</div>}
          <button type="button" disabled={saving} onClick={saveSceneRef}>
            {saving ? '正在保存…' : '存为生图场景参考图'}
          </button>
        </div>}
      </OutingDialog>
    )}
  </>;
}

export function Notes({ error, notice }: Pick<DiningProps, 'error' | 'notice'>) {
  return <>
    {error && <div role="alert" className="cw-banner is-error">{error}</div>}
    {notice && <div role="status" className="cw-banner">{notice}</div>}
  </>;
}

export function PhotoActions({ record, galleryId, live, controls }: {
  record: DiningSession; galleryId: string; live?: boolean; controls: DiningProps;
}) {
  const { busy, run, data } = controls;
  const [draft, setDraft] = useState<string>();
  const [choosing, setChoosing] = useState(false);
  const rooms = data.roomsSummary;
  const active = !record.coverHidden && record.photos[0]?.id === galleryId;
  const target = live ? { sessionId: record.id } : { mealId: record.id };
  function hang(roomId: string) {
    setChoosing(false);
    void run('room_space_update', [roomId, { frameGalleryId: galleryId, frameMode: 'pinned' }], '美食照已挂上小房间相框。');
  }
  return <div className="cw-stack-sm">
    <div className="cw-chips">
      {live && record.companion && <button className="cw-chip" aria-expanded={draft !== undefined}
        onClick={() => setDraft(draft === undefined ? '' : undefined)}>♥ 夸夸这张</button>}
      <button className="cw-chip" aria-pressed={active} disabled={busy}
        onClick={() => run('dining_meal_bind_photo', { ...target, galleryId, ...(active ? { clearCover: true } : { setCover: true }) },
          active ? '已取消封面，照片仍在。' : '封面已更新。')}>{active ? '取消封面' : live ? '★ 设为封面' : '★ 设为主封面'}</button>
      {!!rooms.length && <button className="cw-chip" disabled={busy} onClick={() => rooms.length === 1
        ? hang(rooms[0].id) : setChoosing(!choosing)}>🖼️ 挂小房间</button>}
      {!live && <button className="cw-chip" disabled={busy} title="保留相册原图"
        onClick={() => run('dining_meal_bind_photo', { ...target, galleryId, unbind: true }, '已移出食记，相册原图保留。')}>移出照片</button>}
    </div>
    {choosing && <div className="cw-chips">{rooms.map(r => <button className="cw-chip" key={r.id} onClick={() => hang(r.id)}>{r.name}</button>)}</div>}
    {draft !== undefined && <form className="cw-chips" onSubmit={async e => {
      e.preventDefault();
      if (draft.trim() && await run('dining_interact', { sessionId: record.id, galleryId, text: draft }, '夸奖已送到餐桌。')) setDraft(undefined);
    }}>
      <input autoFocus className="cw-input cw-outing-fill" placeholder="这张拍得好诱人…" aria-label="夸夸这张" maxLength={500}
        value={draft} onChange={e => setDraft(e.target.value)} />
      <button className="cw-btn is-sm is-primary" disabled={busy || !draft.trim()}>发送</button>
    </form>}
  </div>;
}

export function ConversationLine({ entry, petName, children }: {
  entry: DiningSession['interactions'][number] & { segments?: readonly SpeechMoodSegment[] }; petName: string; children?: ReactNode;
}) {
  const feed = entry.kind === 'feed';
  const selfBite = feed && entry.by === entry.target;
  // 快捷投喂没有附言时，记录会用动作名填充正文。
  const text = feed && entry.action && entry.text === entry.action ? entry.note : entry.text || entry.note;
  const prefix = (
    <>
      {entry.action && '（' + entry.action + '）'}
      {feed && !entry.action && (selfBite ? '品尝 · ' : '投喂 · ')}
      {entry.kind === 'leftover' && '留饭 · '}
    </>
  );
  const segs = entry.by === 'companion' && entry.segments?.length ? entry.segments : undefined;
  return <div className={'cw-outing-bubble' + (entry.by === 'owner' ? ' is-owner' : '') + (children ? ' is-photo' : '')}>
    <small>{entry.by === 'owner' ? '我' : petName} · {localMinute(entry.at)}</small>
    {segs ? <SpeechSegments segments={segs} prefix={prefix} /> : <div>{prefix}{text}</div>}
    {children}
  </div>;
}

export function LeaveLeftoverForm({
  ctx, data, run, busy, petName = '伴侣', initialDish = '', onDone, onCancel,
}: Pick<DiningProps, 'ctx' | 'data' | 'run' | 'busy' | 'petName'> & {
  initialDish?: string;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const [dish, setDish] = useState(initialDish);
  const [note, setNote] = useState('');
  const [delivery, setDelivery] = useState<'notify' | 'quiet'>('notify');
  const [leaveRoomNote, setLeaveRoomNote] = useState(true);
  const [consumePantry, setConsumePantry] = useState(false);
  const [matches, setMatches] = useState<DiningMenuResult['dishes']>([]);
  const hasRoom = data.roomsSummary.length > 0;

  useEffect(() => {
    setDish(initialDish);
  }, [initialDish]);

  const query = initialDish ? '' : dish.trim();
  useEffect(() => {
    if (!query) {
      setMatches([]);
      return;
    }
    let alive = true;
    const timer = window.setTimeout(async () => {
      try {
        const res = await ctx.invoke('dining_menu', [{ query, pageSize: 6 }]);
        if (alive) setMatches(res.dishes);
      } catch {
        if (alive) setMatches([]);
      }
    }, 180);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [ctx, query]);

  const quickPicks = useMemo(() => {
    if (initialDish) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    const push = (name?: string) => {
      if (!name || seen.has(name) || out.length >= 8) return;
      seen.add(name);
      out.push(name);
    };
    const pool = [...data.customDishes.custom, ...data.dishes];
    for (const id of data.profile.companion.favoriteDishIds ?? []) {
      push(pool.find(d => d.id === id)?.name);
    }
    for (const d of data.seasonal?.dishes ?? []) push(d.name);
    for (const d of data.dishes) push(d.name);
    return out;
  }, [initialDish, data.customDishes.custom, data.dishes, data.profile.companion.favoriteDishIds, data.seasonal?.dishes]);

  const candidates = query ? matches.map(d => d.name) : quickPicks;

  return <form className="cw-stack-sm cw-outing-basket" onSubmit={async e => {
    e.preventDefault();
    const targetDish = dish.trim();
    if (!targetDish) return;
    const ok = await run('dining_leftover_add', {
      dish: targetDish,
      note: note.trim() || undefined,
      notify: delivery === 'notify',
      consumePantry,
      leaveRoomNote: hasRoom ? leaveRoomNote : false,
    });
    if (ok) {
      if (!initialDish) setDish('');
      setNote('');
      onDone?.();
    }
  }}>
    {!initialDish && <>
      <input className="cw-input" aria-label="留给她的菜名或点心" maxLength={80} value={dish} disabled={busy}
        placeholder={'留什么给' + petName + '？可搜食谱或自由手填，如草莓蛋糕、烤红薯…'}
        onChange={e => setDish(e.target.value)} />
      {candidates.length > 0 && <div className="cw-chips">
        {candidates.map(name => <button key={name} type="button" className="cw-chip" aria-pressed={dish === name}
          disabled={busy} onClick={() => setDish(name)}>{name}</button>)}
      </div>}
    </>}
    <input className="cw-input" autoFocus={!!initialDish} aria-label="留饭小纸条" maxLength={200} value={note} disabled={busy}
      placeholder={'留句暖心纸条（选填），如：给你热在冰箱里啦，饿了记得吃~'}
      onChange={e => setNote(e.target.value)} />
    <div className="cw-outing-row">
      <Choices label="留饭提醒方式" value={delivery} change={setDelivery} options={{
        notify: '顺便告诉她一声',
        quiet: '静悄悄放冰箱（不打扰）',
      }} />
    </div>
    <div className="cw-chips">
      {hasRoom && <label className="cw-chips">
        <input type="checkbox" checked={leaveRoomNote} disabled={busy} onChange={e => setLeaveRoomNote(e.target.checked)} />
        <span>同时在小房间留张便利贴</span>
      </label>}
      <label className="cw-chips">
        <input type="checkbox" checked={consumePantry} disabled={busy} onChange={e => setConsumePantry(e.target.checked)} />
        <span>用家里冰箱食材现做（扣减库存）</span>
      </label>
    </div>
    <div className="cw-chips">
      <button type="submit" className="cw-btn is-sm is-primary" disabled={busy || !dish.trim()}>放进暖心格</button>
      {onCancel && <button type="button" className="cw-btn is-sm is-ghost" disabled={busy} onClick={onCancel}>收起</button>}
    </div>
  </form>;
}

export function ClaimLeftoverAction({
  leftoverId, dishName, busy, run,
}: Pick<DiningProps, 'busy' | 'run'> & { leftoverId: string; dishName: string }) {
  const [note, setNote] = useState('');
  const drink = isDrinkName(dishName);
  const label = drink ? '喝掉她留的这一份' : '吃掉她留的这一份';
  const doneMsg = drink ? '喝到了她留的这一份。' : '吃到了她留的这一份。';
  return <form className="cw-chips" onSubmit={async e => {
    e.preventDefault();
    if (await run('dining_leftover_claim', { leftoverId, note: note.trim() || undefined }, doneMsg)) {
      setNote('');
    }
  }}>
    <input className="cw-input cw-outing-fill" maxLength={200} value={note} disabled={busy}
      aria-label={'给她的' + dishName + '回一句'}
      placeholder={drink ? '喝完顺口跟她说一句（选填）…' : '吃完顺口跟她说一句（选填）…'}
      onChange={e => setNote(e.target.value)} />
    <button type="submit" className="cw-btn is-sm" disabled={busy}>{label}</button>
  </form>;
}
