import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import type { DaySkin, ThemeMode, ThemeSkin, WebUiMemo } from '../api/types';

const THEME_KEY = 'cw.themeMode';
const DAY_KEY = 'cw.daySkin';
const DARK_QUERY = '(prefers-color-scheme: dark)';

type Preference = { mode: Exclude<ThemeMode, 'light' | 'dark'>; daySkin: DaySkin };

function isDaySkin(value: unknown): value is DaySkin {
  return value === 'cream' || value === 'sea' || value === 'sakura';
}

export function themePreference(value: unknown, previousDay?: unknown): Preference {
  const mode = value === 'light' ? 'cream' : value === 'dark' ? 'starlight' : value;
  if (isDaySkin(mode)) return { mode, daySkin: mode };
  if (mode === 'starlight' || mode === 'day_night' || mode === 'system') {
    return { mode, daySkin: isDaySkin(previousDay) ? previousDay : 'cream' };
  }
  return { mode: 'cream', daySkin: 'cream' };
}

export function readTheme(memo?: WebUiMemo): Preference {
  const read = (key: string) => {
    try {
      return memo ? memo.get<unknown>(key, null) : window.localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  return themePreference(read(THEME_KEY), read(DAY_KEY));
}

export function saveTheme({ mode, daySkin }: Preference, memo?: WebUiMemo) {
  try {
    for (const [key, value] of [[THEME_KEY, mode], [DAY_KEY, daySkin]]) {
      if (memo) memo.set(key, value);
      else window.localStorage.setItem(key, value);
    }
  } catch {
    // 存储不可用时，本次打开的面板仍能切换。
  }
}

export function resolveSkin({ mode, daySkin }: Preference, hour: number, systemDark: boolean): ThemeSkin {
  if (mode === 'day_night') return hour >= 6 && hour < 19 ? daySkin : 'starlight';
  if (mode === 'system') return systemDark ? 'starlight' : daySkin;
  return mode;
}

function watchClock(update: () => void) {
  let timer: number;
  const tick = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(tick, 60_000 - Date.now() % 60_000);
    update();
  };
  tick();
  document.addEventListener('visibilitychange', tick);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', tick);
  };
}

function watchSystem(update: () => void) {
  const media = window.matchMedia?.(DARK_QUERY);
  media?.addEventListener('change', update);
  return () => media?.removeEventListener('change', update);
}

const watchFixed = () => () => {};

// 工作台与配置中心可同时挂载，共享本次切换。
const listeners = new Set<(preference: Preference) => void>();

// 弹窗即使挂载在文档根部，也只读取所属工作台的外观。
export const SkinContext = createContext<ThemeSkin>('cream');

export function useSkinAttributes() {
  const skin = useContext(SkinContext);
  return { 'data-skin': skin, 'data-theme': skin === 'starlight' ? 'dark' : 'light' };
}

export function useTheme(memo?: WebUiMemo) {
  const [preference, setPreference] = useState(() => readTheme(memo));
  const { mode } = preference;
  useEffect(() => {
    listeners.add(setPreference);
    return () => { listeners.delete(setPreference); };
  }, []);

  const setMode = (next: ThemeMode) => {
    const nextPreference = themePreference(next, preference.daySkin);
    saveTheme(nextPreference, memo);
    for (const apply of listeners) apply(nextPreference);
  };

  const skin = useSyncExternalStore(
    mode === 'system' ? watchSystem : mode === 'day_night' ? watchClock : watchFixed,
    () => resolveSkin(preference, new Date().getHours(), mode === 'system' && !!window.matchMedia?.(DARK_QUERY).matches),
    () => resolveSkin(preference, new Date().getHours(), false),
  );
  const resolved = skin === 'starlight' ? 'dark' : 'light';
  return { ...preference, skin, resolved, setMode } as const;
}
