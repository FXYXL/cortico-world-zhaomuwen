import { useCallback, useEffect, useRef, useState } from 'react';
import { BookHeart, BookOpen, CookingPot, Plus, RefreshCw, Refrigerator } from 'lucide-react';
import { STEPS } from '../../../dining/types.ts';
import { toErrorMessage } from '../../api/client.ts';
import type {
  DiningActionResult, DiningDish, DiningEatInput, DiningOverviewPayload, DiningPanelMethods, DiningSession, WebUiPanelContext,
} from '../../api/types.ts';
import type { ModuleRuntimeProps } from '../../shell/types.ts';
import { setViewCache } from '../../utils/viewCache.ts';
import { DishEditor } from './DishEditor.tsx';
import { MealsTab } from './MealsTab.tsx';
import { MenuTab } from './MenuTab.tsx';
import { PantryTab } from './PantryTab.tsx';
import { Notes } from './Shared.tsx';
import { TableTab } from './TableTab.tsx';
import { NeighborhoodStreamBridge, type EmbeddedNeighborhoodContext } from '../neighborhood/ActivityDock.tsx';

const tabs = [
  ['table', '今日餐桌', CookingPot], ['pantry', '冰箱与菜场', Refrigerator],
  ['menu', '食谱与彩蛋', BookOpen], ['meals', '食记与口味', BookHeart],
] as const;
type Tab = typeof tabs[number][0];
type Inputs = {
  [K in keyof DiningPanelMethods as K extends 'dining_overview' | 'dining_menu' | 'dining_roll' | 'dining_dish_detail' | 'dining_nearby_markets' | 'outing_dining_bite' ? never : K]:
    DiningPanelMethods[K][0]
} & { room_space_update: [string, { frameGalleryId: string; frameMode: 'pinned' }] };

export interface DiningProps {
  ctx: WebUiPanelContext;
  navigate?: ModuleRuntimeProps['navigate'];
  data: DiningOverviewPayload;
  petName: string;
  imggen: boolean;
  nearbyEnabled: boolean;
  busy: boolean;
  error: string;
  notice: string;
  basket: string[];
  addToBasket: (dishName: string) => void;
  removeFromBasket: (dishName: string) => void;
  clearBasket: () => void;
  seedFreeIngredients?: string[];
  clearSeedFree?: () => void;
  cookUrgentIngredients?: (ids: string[]) => void;
  openDishInMenu?: (dishName: string) => void;
  run: <K extends keyof Inputs>(method: K, payload: Inputs[K], message?: string) => Promise<boolean>;
  start: (input: DiningEatInput) => Promise<boolean>;
  serve: (session: DiningSession) => Promise<boolean>;
  edit: (dish?: DiningDish) => void;
  switchToTable?: () => void;
  neighborhood?: EmbeddedNeighborhoodContext;
}

export function DiningView({ ctx, dashboard, initialSubTab, initialDate, targetId, petDisplayName, refreshDashboard, navigate }: ModuleRuntimeProps) {
  const requested = tabs.find(([key]) => key === initialSubTab)?.[0] ?? (targetId || initialDate ? 'meals' : 'table');
  const [tab, setTab] = useState<Tab>(requested);
  const [link, setLink] = useState({ initialDate, targetId });
  const [data, setData] = useState<DiningOverviewPayload>();
  const [editor, setEditor] = useState<{ dish?: DiningDish }>();
  const [basket, setBasket] = useState<string[]>([]);
  const [seedFreeIngredients, setSeedFreeIngredients] = useState<string[]>([]);
  const [menuSeedQuery, setMenuSeedQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const request = useRef(0);
  const writing = useRef(false);
  const top = useRef<HTMLDivElement>(null);
  const petName = petDisplayName || '伴侣';

  useEffect(() => {
    setTab(requested);
    setLink({ initialDate, targetId });
    if (requested === 'menu' && targetId) setMenuSeedQuery(targetId);
  }, [requested, initialDate, targetId]);

  const load = useCallback(async (silent = false) => {
    const id = ++request.current;
    try {
      const next = await ctx.invoke('dining_overview', [{ pageSize: 12 }]);
      if (request.current === id && !ctx.signal.aborted) setData(next);
    } catch (err) {
      if (!silent && request.current === id) setError(toErrorMessage(err));
    }
  }, [ctx]);

  useEffect(() => { void load(); }, [load]);
  const delay = data?.session ? 8000 : 30000;
  useEffect(() => {
    function sync() {
      if (!document.hidden && !writing.current) void load(true);
    }
    const timer = window.setInterval(sync, delay);
    document.addEventListener('visibilitychange', sync);
    return () => {
      request.current++;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [load, delay]);

  // 餐桌发消息后伴侣回复会异步落盘，短暂补查两次让对话响应更跟手。
  const lastInteraction = data?.session?.interactions?.at(-1);
  const pendingReply = tab === 'table' && data?.session && lastInteraction?.by === 'owner' && lastInteraction.kind !== 'photo'
    ? String(lastInteraction.at) : undefined;
  useEffect(() => {
    if (!pendingReply) return;
    const timers = [4000, 12000].map((wait) => window.setTimeout(() => {
      if (!document.hidden && !writing.current) void load(true);
    }, wait));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [pendingReply, load]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4200);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function switchTab(next: Tab, keepNotice = false) {
    setLink({ initialDate: undefined, targetId: undefined });
    setTab(next);
    setError('');
    if (!keepNotice) setNotice('');
    top.current?.scrollIntoView({ block: 'nearest' });
  }

  function addToBasket(dishName: string) {
    const cleanName = dishName.trim();
    if (!cleanName) return;
    if (basket.includes(cleanName)) {
      setNotice('「' + cleanName + '」已经在待摆菜篮里啦。');
      return;
    }
    if (basket.length >= 6) {
      setNotice('待摆菜篮最多放 6 道菜，先开灶或删掉一道吧。');
      return;
    }
    setBasket(prev => (prev.includes(cleanName) || prev.length >= 6 ? prev : [...prev, cleanName]));
    setNotice('已放进待摆菜篮：' + cleanName + '（最多 6 道）。');
  }

  function cookUrgentIngredients(ids: string[]) {
    const unique = [...new Set(ids.filter(Boolean))];
    if (!unique.length) return;
    setSeedFreeIngredients(unique);
    switchTab('table', true);
    setNotice('已把 ' + unique.length + ' 样临期食材带到自由乱炖，挑好就能直接开锅啦。');
  }

  function openDishInMenu(dishName: string) {
    setMenuSeedQuery(dishName.trim());
    switchTab('menu', true);
  }

  function removeFromBasket(dishName: string) {
    setBasket(prev => prev.filter(item => item !== dishName));
  }

  function clearBasket() {
    setBasket([]);
  }

  async function mutate(work: () => Promise<Partial<DiningActionResult>>, message?: string) {
    if (writing.current) return false;
    writing.current = true;
    request.current++;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await work();
      if (result.ok === false) throw new Error(result.message || '记录已变化，请刷新后重试。');
      setNotice(message ?? result.message ?? '');
      setViewCache('room_snapshot', null);
      void refreshDashboard();
      await load();
      return true;
    } catch (err) {
      setError(toErrorMessage(err));
      await load(true);
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const run: DiningProps['run'] = (method, payload, message) => mutate(async () => {
    const result = await ctx.invoke<Partial<DiningActionResult>>(method, Array.isArray(payload) ? payload : [payload]);
    if (result.ok && result.delivered === false && ['dining_interact', 'dining_ask_finish', 'dining_feed', 'dining_pulse'].includes(method)) {
      if (method === 'dining_ask_finish') throw new Error('她暂时没收到收桌邀请，可以稍后再试或亲自写食记。');
      return { ...result, message: '已记下，伴侣暂未确认收到通知。' };
    }
    return result.ok === false ? result : { ...result, message: message ?? result.message };
  });

  async function start({ mode = 'cook', extraFreeDishes, ...input }: DiningEatInput) {
    const extras = mode === 'cook' ? (extraFreeDishes ?? []) : [];
    const args = input.together === false ? input : { companion: petName, cookRole: 'together' as const, ...input };
    const ok = extras.length
      ? await mutate(async () => {
        const first = await ctx.invoke<Partial<DiningActionResult>>('dining_cook', [{ ...args, step: 'prep', notify: false }]);
        if (!first.ok || !first.session?.id) return first;
        let last = first;
        for (let i = 0; i < extras.length; i++) {
          const item = extras[i];
          const isLast = i === extras.length - 1;
          last = await ctx.invoke<Partial<DiningActionResult>>('dining_add_dish', [{
            sessionId: first.session.id,
            dish: item.dish,
            ingredients: item.ingredients,
            notify: isLast,
          }]);
          if (!last.ok) return last;
        }
        return last;
      }, '整桌开灶啦，缺的食材会临时补齐。')
      : mode === 'cook'
        ? await run('dining_cook', { ...args, step: 'prep' }, '开灶啦，缺的食材会临时补齐。')
        : await run('dining_eat', { ...args, mode }, '餐桌摆好啦。');
    if (ok) {
      setBasket([]);
      switchTab('table', true);
    }
    return ok;
  }

  function serve(session: DiningSession) {
    return mutate(async () => {
      const steps = session.cookPace === 'guided' ? STEPS.slice(STEPS.indexOf(session.cookStep ?? 'prep') + 1) : ['plate'] as const;
      for (const step of steps) {
        const result = await ctx.invoke('dining_cook', [{ sessionId: session.id, step, notify: step === 'plate' }]);
        if (!result.ok) return result;
      }
      return { ok: true };
    }, '菜齐了，趁热吃吧。');
  }

  const baseProps: Omit<DiningProps, 'neighborhood'> | undefined = data && {
    ctx, data, busy, error, notice, run, start, serve, petName, navigate,
    imggen: !!dashboard?.builtins?.imggen,
    nearbyEnabled: !!dashboard?.builtins?.outingNearby,
    basket, addToBasket, removeFromBasket, clearBasket,
    seedFreeIngredients, clearSeedFree: () => setSeedFreeIngredients([]), cookUrgentIngredients, openDishInMenu,
    switchToTable: () => switchTab('table', true),
    edit: dish => { setError(''); setNotice(''); setEditor({ dish }); },
  };
  const neighborhoodEnabled = dashboard?.builtins?.neighborhood === true;
  return <NeighborhoodStreamBridge enabled={neighborhoodEnabled} ctx={ctx} navigate={navigate}>
    {(neighborhood) => {
      const props: DiningProps | undefined = baseProps && { ...baseProps, neighborhood };
      const hasNbDining = Boolean(neighborhood?.snapshot?.dining?.active || neighborhood?.snapshot?.dining?.pending || neighborhood?.snapshot?.dining?.invites.length);
      return <div className="cw-outing cw-dining cw-stack">
        <div className="cw-outing-row cw-outing-tabs" ref={top}>
          <div className="cw-subtabs">
            {tabs.map(([key, label, Icon]) => <button key={key} className={'cw-subtab' + (tab === key ? ' is-active' : '')}
              aria-pressed={tab === key} onClick={() => switchTab(key)}>
              <Icon size={15} />{label}
              {key === 'table' && basket.length > 0 && !data?.session && <span className="cw-pill tone-accent">{basket.length}</span>}
              {key === 'table' && hasNbDining && <span className="cw-pill tone-ok">多宠</span>}
            </button>)}
          </div>
          <div className="cw-chips">
            <button className="cw-btn is-sm is-ghost" aria-label="刷新小灶" disabled={busy}
              onClick={() => { setError(''); void load(); void neighborhood?.refresh(); }}><RefreshCw size={14} /></button>
            <button className="cw-btn is-sm is-primary" disabled={busy || !props} onClick={() => props?.edit()}><Plus size={14} />私房菜</button>
          </div>
        </div>
        <Notes error={error} notice={notice} />
        {!data && !error && <div className="cw-empty">正在铺好餐桌…</div>}
        {props && <>
          {tab === 'table' && <TableTab {...props} />}
          {tab === 'pantry' && <PantryTab {...props} refreshPantry={load} neighborhoodEnabled={neighborhoodEnabled} />}
          {tab === 'menu' && <MenuTab key={menuSeedQuery || 'menu'} {...props} initialQuery={menuSeedQuery} />}
          {tab === 'meals' && <MealsTab key={JSON.stringify(link)} {...props} {...link}
            neighborhoodEnabled={neighborhoodEnabled} />}
          {editor && <DishEditor {...props} {...editor} close={() => setEditor(undefined)} />}
        </>}
      </div>;
    }}
  </NeighborhoodStreamBridge>;
}
