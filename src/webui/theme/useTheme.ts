/**
 * 浅色 / 深色 / 跟随系统主题管理。
 */
import { useEffect, useState } from 'react';
import type { ThemeMode, WebUiMemo } from '../api/types';

const THEME_KEY = 'cw.themeMode';

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readInitialMode(memo?: WebUiMemo): ThemeMode {
  try {
    const saved = memo ? memo.get<string>(THEME_KEY, 'system') : window.localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    // 存储不可用时回退默认跟随系统
  }
  return 'system';
}

export function useTheme(memo?: WebUiMemo) {
  const [mode, setModeState] = useState<ThemeMode>(() => readInitialMode(memo));
  const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(getSystemTheme);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? 'dark' : 'light');
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const setMode = (next: ThemeMode) => {
    setModeState(next);
    try {
      if (memo) memo.set(THEME_KEY, next);
      else window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // 忽略持久化失败
    }
  };

  const cycleMode = () => {
    const order: ThemeMode[] = ['system', 'light', 'dark'];
    const next = order[(order.indexOf(mode) + 1) % order.length];
    setMode(next);
  };

  const resolved: 'light' | 'dark' = mode === 'system' ? systemTheme : mode;

  return { mode, resolved, setMode, cycleMode };
}
