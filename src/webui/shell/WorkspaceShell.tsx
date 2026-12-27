/**
 * 朝暮温-夕拾温 · 工作台外壳。
 * 统一承载微模块导航、顶部实时状态、外观切换与局部错误边界。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { getViewCache, setViewCache } from '../utils/viewCache';
import {
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { normalizeDisplayName, toErrorMessage } from '../api/client';
import type { DashboardData, WebUiPanelContext } from '../api/types';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { ThemePicker } from '../theme/ThemePicker';
import { SkinContext, useTheme } from '../theme/useTheme';
import { WORKSPACE_MODULES } from './registry';
import { CelebrationBanner } from './CelebrationBanner';
import { localParts } from '../../time.ts';
import { MODULE_GROUPS, type WorkspaceNavigateOptions } from './types';

const ACTIVE_MODULE_KEY = 'cw.activeModule';
const COLLAPSED_KEY = 'cw.sidebarCollapsed';

interface WorkspaceShellProps {
  ctx: WebUiPanelContext;
}

export function WorkspaceShell({ ctx }: WorkspaceShellProps) {
  const theme = useTheme(ctx.memo);

  const cachedDash = getViewCache<DashboardData>('dashboard');
  const [dashboard, setDashboard] = useState<DashboardData | null>(cachedDash);
  const [loadingDashboard, setLoadingDashboard] = useState<boolean>(!cachedDash);
  const [dashboardError, setDashboardError] = useState<string>('');
  const [petDisplayName, setPetDisplayName] = useState<string>('猫猫');
  const [avatarFailed, setAvatarFailed] = useState<boolean>(false);
  const [avatarVer, setAvatarVer] = useState<number>(() => Date.now());
  const [avatarRetried, setAvatarRetried] = useState<boolean>(false);
  const [nameDraft, setNameDraft] = useState<string>('猫猫');
  const [editingName, setEditingName] = useState<boolean>(false);
  const sidebarRef = useRef<HTMLElement | null>(null);

  // 动态测量侧边栏在当前可视窗口内的精确可见高度，让底部主题栏始终贴紧窗口最底端且永不遮挡菜单项
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const aside = sidebarRef.current;
    if (!aside) return undefined;
    let rafId = 0;
    const sync = () => {
      rafId = 0;
      if (window.innerWidth <= 780) {
        aside.style.removeProperty('--cw-sidebar-h');
        return;
      }
      const rect = aside.getBoundingClientRect();
      const visibleTop = Math.max(0, rect.top);
      const visibleBottom = Math.min(window.innerHeight, rect.bottom);
      const visibleH = Math.max(360, Math.floor(visibleBottom - visibleTop));
      aside.style.setProperty('--cw-sidebar-h', `${visibleH}px`);
    };
    const scheduleSync = () => {
      if (!rafId) rafId = window.requestAnimationFrame(sync);
    };
    sync();
    window.addEventListener('scroll', scheduleSync, { passive: true, capture: true });
    window.addEventListener('resize', scheduleSync, { passive: true });
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scheduleSync);
      ro.observe(aside);
    }
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleSync, true);
      window.removeEventListener('resize', scheduleSync);
      ro?.disconnect();
    };
  }, []);

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return Boolean(ctx.memo?.get<boolean>(COLLAPSED_KEY, false));
    } catch {
      return false;
    }
  });

  const [activeId, setActiveId] = useState<string>(() => {
    try {
      const saved = ctx.memo?.get<string>(ACTIVE_MODULE_KEY, 'now');
      if (saved && WORKSPACE_MODULES.some((m) => m.id === saved)) return saved;
    } catch {
      // 忽略
    }
    return WORKSPACE_MODULES[0]?.id ?? 'now';
  });

  const [subTabHint, setSubTabHint] = useState<string | undefined>(undefined);
  const [navigationId, setNavigationId] = useState(0);
  const [dateHint, setDateHint] = useState<string | undefined>(undefined);
  const [targetId, setTargetId] = useState<string>();

  /** 拉取宿主桌宠设置的名称，供插件名称留空时自动跟随。 */
  useEffect(() => {
    let alive = true;
    const fetchHostStatus = async () => {
      try {
        const resp = await fetch('/api/status', { signal: ctx.signal });
        if (!resp.ok) return;
        const json = (await resp.json()) as { displayName?: string };
        const hostName = String(json?.displayName || '').trim();
        if (alive && hostName) {
          setPetDisplayName(hostName);
        }
      } catch {
        // 离线或无 /api/status 时静默保留回退名
      }
    };
    void fetchHostStatus();
    return () => {
      alive = false;
    };
  }, [ctx.signal]);

  /** 头像首次加载闪断时延迟 2.5 秒自动重试一次，避免重启瞬间永久退回图标。 */
  useEffect(() => {
    if (!avatarFailed || avatarRetried) return;
    const timer = window.setTimeout(() => {
      setAvatarRetried(true);
      setAvatarFailed(false);
      setAvatarVer(Date.now());
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [avatarFailed, avatarRetried]);

  const effectiveName = useMemo(() => {
    const custom = (dashboard?.customName ?? '').trim();
    if (custom) return custom;
    const fromDash = (dashboard?.name ?? '').trim();
    if (fromDash) return fromDash;
    return normalizeDisplayName(petDisplayName);
  }, [dashboard, petDisplayName]);

  useEffect(() => {
    if (!editingName) {
      setNameDraft(effectiveName);
    }
  }, [effectiveName, editingName]);

  const loadDashboard = useCallback(async () => {
    if (!getViewCache<DashboardData>('dashboard')) setLoadingDashboard(true);
    setDashboardError('');
    try {
      const data = await ctx.invoke<DashboardData>('dashboard');
      if (ctx.signal.aborted) return;
      setViewCache('dashboard', data);
      setDashboard(data);
    } catch (err) {
      if (!ctx.signal.aborted) {
        setDashboardError(toErrorMessage(err));
      }
    } finally {
      if (!ctx.signal.aborted) {
        setLoadingDashboard(false);
      }
    }
  }, [ctx]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  // 仅在部署时区跨日时重读看板，后台休眠后在重新可见时补查。
  const date = dashboard?.now.date;
  const timeZone = dashboard?.now.timeZone;
  useEffect(() => {
    if (!date || !timeZone) return;
    const checkDate = () => {
      if (!document.hidden && localParts(new Date(), timeZone).date !== date) void loadDashboard();
    };
    const timer = window.setInterval(checkDate, 60_000);
    document.addEventListener('visibilitychange', checkDate);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', checkDate);
    };
  }, [date, timeZone, loadDashboard]);

  const visibleModules = useMemo(
    () => WORKSPACE_MODULES.filter((m) => (m.enabled ? m.enabled(dashboard) : true)),
    [dashboard],
  );

  const groupedModules = useMemo(() => {
    return MODULE_GROUPS.map((group) => ({
      ...group,
      items: visibleModules.filter((m) => m.group === group.id),
    })).filter((g) => g.items.length > 0);
  }, [visibleModules]);

  const activeModule = useMemo(
    () => visibleModules.find((m) => m.id === activeId) ?? visibleModules[0],
    [visibleModules, activeId],
  );

  const navigate = useCallback(
    (moduleId: string, options?: WorkspaceNavigateOptions) => {
      if (!visibleModules.some((m) => m.id === moduleId)) return;
      setActiveId(moduleId);
      setNavigationId(id => id + 1);
      setSubTabHint(options?.subTab);
      setDateHint(options?.date);
      setTargetId(options?.targetId);
      try {
        ctx.memo?.set(ACTIVE_MODULE_KEY, moduleId);
      } catch {
        // 忽略
      }
    },
    [ctx.memo, visibleModules],
  );

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        ctx.memo?.set(COLLAPSED_KEY, next);
      } catch {
        // 忽略
      }
      return next;
    });
  };

  const commitName = async () => {
    setEditingName(false);
    const trimmed = nameDraft.trim();
    const currentCustom = (dashboard?.customName ?? '').trim();
    if (trimmed === currentCustom || (trimmed === effectiveName && !currentCustom)) {
      setNameDraft(effectiveName);
      return;
    }
    try {
      const res = await ctx.invoke<{ name?: string; customName?: string }>('rename', [trimmed]);
      if (ctx.signal.aborted) return;
      const customName = (res?.customName ?? trimmed).trim();
      const shown = customName || (res?.name || '').trim() || petDisplayName;
      setDashboard((prev) => (prev ? { ...prev, name: res?.name || '', customName } : prev));
      setNameDraft(shown);
      ctx.ui?.toast(customName ? `称呼已更新为「${shown}」` : `已恢复跟随桌宠名称「${shown}」`, 'ok');
    } catch (err) {
      setNameDraft(effectiveName);
      ctx.ui?.toast(`改名失败：${toErrorMessage(err)}`, 'bad');
    }
  };

  const handleNameKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      setNameDraft(effectiveName);
      setEditingName(false);
      e.currentTarget.blur();
    }
  };

  const ActiveComponent = activeModule?.Component;
  const layoutClass = `layout-${activeModule?.layout ?? 'wide'}`;

  return (
    <div className="cw-root" data-theme={theme.resolved} data-skin={theme.skin}>
      <div className={`cw-shell${collapsed ? ' is-collapsed' : ''}`}>
        {/* 左侧可折叠微模块导航栏 */}
        <aside ref={sidebarRef} className="cw-sidebar" aria-label="工作台导航">
          <div className="cw-sidebar-inner">
          <div className="cw-brand-card">
            <div className="cw-brand-mark" title={effectiveName}>
              {!avatarFailed ? (
                <img
                  src={`/api/avatar?v=${avatarVer}`}
                  alt={effectiveName}
                  className="cw-brand-avatar"
                  onLoad={() => setAvatarFailed(false)}
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <Sparkles size={19} strokeWidth={2} />
              )}
            </div>
            <div className="cw-brand-meta">
              <input
                type="text"
                className="cw-brand-name-input"
                maxLength={20}
                value={nameDraft}
                placeholder={petDisplayName}
                aria-label="角色称呼"
                title="点击修改称呼，回车保存；留空回车恢复跟随桌宠名称"
                onFocus={() => setEditingName(true)}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={() => void commitName()}
                onKeyDown={handleNameKeyDown}
              />
              <div className="cw-brand-sub">
                {dashboard ? `${dashboard.now.date} · ${dashboard.now.weekday}` : '朝暮温 · 夕拾温'}
              </div>
            </div>
          </div>

          <nav className="cw-nav">
            {groupedModules.map((group) => (
              <div key={group.id}>
                <div className="cw-nav-group-label">{group.label}</div>
                <div className="cw-nav-list">
                  {group.items.map((mod) => {
                    const Icon = mod.icon;
                    const badge = mod.badge ? mod.badge(dashboard) : null;
                    const isActive = activeModule?.id === mod.id;
                    const showCollapsedDot = collapsed && badge !== null && badge !== undefined
                      && (mod.id === 'outing' || mod.id === 'dining' || mod.id === 'room'
                        || (mod.id === 'journal' && !!dashboard?.lettersUnreadCount));
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        className={`cw-nav-item${isActive ? ' is-active' : ''}`}
                        title={collapsed ? (badge !== null && badge !== undefined ? `${mod.title} · ${badge}` : mod.title) : undefined}
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => navigate(mod.id)}
                      >
                        <span className="cw-nav-icon">
                          <Icon size={16} strokeWidth={1.9} />
                        </span>
                        {showCollapsedDot && (
                          <span className={`cw-nav-dot${mod.id === 'room' ? ' is-note' : ' is-live'}`} aria-hidden="true" />
                        )}
                        <span className="cw-nav-title">{mod.shortTitle ?? mod.title}</span>
                        {badge !== null && badge !== undefined && (
                          <span className="cw-nav-badge">{badge}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          <div className="cw-sidebar-foot">
            <ThemePicker theme={theme} />
            <button
              type="button"
              className="cw-icon-btn"
              title={collapsed ? '展开侧边栏' : '收起侧边栏'}
              onClick={toggleCollapsed}
            >
              {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            </button>
          </div>
          </div>
        </aside>

        {/* 右侧主视图区 */}
        <div className="cw-main">
          <header className="cw-topbar">
            <div className="cw-topbar-left">
              <h2 className="cw-page-title">{activeModule?.title || '工作台'}</h2>
              {activeModule?.subtitle && (
                <span className="cw-page-subtitle">{activeModule.subtitle}</span>
              )}
            </div>

            <div className="cw-topbar-right">
              {dashboard && (
                <div className="cw-live-pill">
                  <span className={`cw-live-dot${dashboard.now.sleeping ? ' is-sleeping' : ''}`} />
                  <span>
                    {dashboard.now.time} · {dashboard.now.sleeping ? '休息中' : dashboard.now.activity || '安静待着'}
                  </span>
                </div>
              )}

              <button
                type="button"
                className="cw-icon-btn"
                title="刷新状态数据"
                disabled={loadingDashboard}
                onClick={() => {
                  setAvatarFailed(false);
                  setAvatarRetried(false);
                  setAvatarVer(Date.now());
                  void loadDashboard();
                }}
              >
                <RefreshCw size={14} />
              </button>
            </div>
          </header>

          <main className={`cw-content${activeModule?.layout === 'canvas' ? ' is-canvas' : ''}`}>
            <div className={`cw-content-inner ${layoutClass}`}>
              <CelebrationBanner dashboard={dashboard} navigate={navigate} memo={ctx.memo} />
              {ActiveComponent && activeModule && (
                <ErrorBoundary moduleName={activeModule.title}>
                  <SkinContext.Provider value={theme.skin}>
                    <ActiveComponent
                      ctx={ctx}
                      dashboard={dashboard}
                      loadingDashboard={loadingDashboard}
                      dashboardError={dashboardError}
                      refreshDashboard={loadDashboard}
                      navigate={navigate}
                      initialSubTab={subTabHint}
                      navigationId={navigationId}
                      initialDate={dateHint}
                      targetId={targetId}
                      petDisplayName={effectiveName}
                      resolvedTheme={theme.resolved}
                    />
                  </SkinContext.Provider>
                </ErrorBoundary>
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
