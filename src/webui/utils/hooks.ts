import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { WebUiPanelContext } from '../api/types.ts';

/** 统一危险操作确认框，优先调用宿主 UI 确认弹窗并安全回退到浏览器 confirm。 */
export async function confirmAction(
  ctx: WebUiPanelContext | undefined,
  title: string,
  message?: string,
): Promise<boolean> {
  if (typeof ctx?.ui?.confirm === 'function') {
    return Boolean(await ctx.ui.confirm({ title, body: message, danger: true }));
  }
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    return window.confirm(message ? `${title}\n${message}` : title);
  }
  return true;
}

/**
 * 实时消息流智能吸底 Hook：
 * - 用户在底部阈值内时，新消息或内部图片懒加载撑高容器后自动平滑保持底部可见；
 * - 用户主动向上翻看历史记录时暂停自动滚底，避免阅读被打断；
 * - 返回 forceStick() 供主动发出消息时强制重新吸底。
 */
export function useAutoStickBottom<T extends HTMLElement>(
  ref: RefObject<T | null>,
  watchKey: string | number,
  threshold = 48,
) {
  const stickRef = useRef(true);

  const scrollToBottom = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [ref]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
      stickRef.current = gap <= threshold;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        if (stickRef.current) scrollToBottom();
      });
      ro.observe(el);
      for (const child of Array.from(el.children)) ro.observe(child);
    }
    return () => {
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
    };
  }, [ref, threshold, scrollToBottom, watchKey]);

  useEffect(() => {
    if (stickRef.current) scrollToBottom();
  }, [watchKey, scrollToBottom]);

  return useCallback(() => {
    stickRef.current = true;
    scrollToBottom();
  }, [scrollToBottom]);
}

/** 统一监听 Escape 键关闭弹窗，自动忽略输入法合成态。 */
export function useEscapeClose(active: boolean, onClose: () => void) {
  const handlerRef = useRef(onClose);
  handlerRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      handlerRef.current();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [active]);
}
