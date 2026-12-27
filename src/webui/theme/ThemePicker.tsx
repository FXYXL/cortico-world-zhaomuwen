import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronUp, LockKeyhole, Monitor, Palette, Sunset, X } from 'lucide-react';
import type { ThemeSkin } from '../api/types';
import type { useTheme } from './useTheme';

const skins = {
  cream: ['奶油暖纸', '暖阳手账'],
  starlight: ['深宵星空', '暗夜微光'],
  sea: ['海风薄荷', '清透海盐'],
  sakura: ['樱雪浅粉', '柔雾樱茶'],
} satisfies Record<ThemeSkin, [string, string]>;

const modes = [
  ['fixed', '固定当前皮肤', LockKeyhole],
  ['system', '跟随系统', Monitor],
  ['day_night', '早晚自动切换（19:00 入夜）', Sunset],
] as const;

export function ThemePicker({ theme, compact = false }: { theme: ReturnType<typeof useTheme>; compact?: boolean }) {
  const { skin, daySkin, mode, setMode } = theme;
  const activeMode = mode === 'system' || mode === 'day_night' ? mode : 'fixed';
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  // 浮层置于浏览器顶层，按按钮位置选择上下方向，避开侧栏裁切。
  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current!;
    const card = panel.current!;
    const place = () => {
      const rect = button.getBoundingClientRect();
      const clientWidth = Math.min(window.innerWidth, document.documentElement.clientWidth);
      const clientHeight = Math.min(window.innerHeight, document.documentElement.clientHeight);
      const above = rect.top - card.offsetHeight - 8;
      const below = rect.bottom + 8;
      const top = above >= 8 && (!compact || below + card.offsetHeight > clientHeight) ? above : below;
      const left = compact ? rect.right - card.offsetWidth : rect.left;
      card.style.top = Math.max(8, Math.min(top, clientHeight - card.offsetHeight - 8)) + 'px';
      card.style.left = Math.max(8, Math.min(left, clientWidth - card.offsetWidth - 8)) + 'px';
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, compact]);

  const title = `外观主题 · ${skins[skin][0]}`;
  return (
    <>
      <button ref={trigger} type="button" className="cw-icon-btn cw-theme-trigger"
        title={title} aria-label={title} aria-haspopup="dialog" aria-expanded={open} popoverTarget={id}>
        <span className="cw-swatch" data-preview={skin} aria-hidden="true" />
        {!compact && <span className="cw-sidebar-foot-label">{skins[skin][0]} <ChevronUp size={13} /></span>}
      </button>
      <div id={id} ref={panel} className="cw-theme-picker" popover="auto" role="dialog" aria-label="外观主题"
        onToggle={event => setOpen(event.newState === 'open')}>
        <header>
          <Palette size={16} />
          <strong>外观主题</strong>
          <span role="status">当前 · {skins[skin][0]}</span>
          <button type="button" aria-label="关闭外观主题" popoverTarget={id} popoverTargetAction="hide">
            <X size={15} />
          </button>
        </header>
        <div className="cw-skin-grid" role="group" aria-label="选择并固定皮肤">
          {(Object.keys(skins) as ThemeSkin[]).map(key => (
            <button type="button" key={key} aria-pressed={skin === key}
              title={`固定为${skins[key][0]}`} onClick={() => setMode(key)}>
              <span className="cw-swatch" data-preview={key} aria-hidden="true" />
              <span>{skins[key][0]}<small>{skins[key][1]}</small></span>
              {skin === key && <Check size={14} />}
            </button>
          ))}
        </div>
        <div className="cw-theme-mode-title">切换方式<span>日间 · {skins[daySkin][0]}</span></div>
        <div className="cw-theme-modes" role="group" aria-label="切换方式">
          {modes.map(([key, label, Icon]) => (
            <button key={key} type="button" aria-pressed={activeMode === key}
              onClick={() => setMode(key === 'fixed' ? skin : key)}>
              <Icon size={14} />{label}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
