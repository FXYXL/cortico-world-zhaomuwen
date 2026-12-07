/**
 * 统一可折叠分区组件：
 * 用于日历详情、记忆/心理/手记按天折叠及关系页区块收放。
 */
import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

export interface CollapsibleSectionProps {
  title: ReactNode;
  icon?: ReactNode;
  count?: number | string;
  /** 受控展开状态；省略时使用组件内部状态。 */
  open?: boolean;
  defaultOpen?: boolean;
  onToggle?: (nextOpen: boolean) => void;
  /** 标题栏右侧附加操作区域（点击不会触发展开切换）。 */
  actions?: ReactNode;
  /** 紧凑样式，适合嵌在侧栏卡片内部。 */
  compact?: boolean;
  className?: string;
  children: ReactNode;
}

export function CollapsibleSection({
  title,
  icon,
  count,
  open,
  defaultOpen = true,
  onToggle,
  actions,
  compact = false,
  className = '',
  children,
}: CollapsibleSectionProps) {
  const [innerOpen, setInnerOpen] = useState<boolean>(defaultOpen);
  const isOpen = open !== undefined ? open : innerOpen;

  const handleToggle = () => {
    const next = !isOpen;
    if (open === undefined) setInnerOpen(next);
    onToggle?.(next);
  };

  return (
    <section className={`cw-fold${compact ? ' is-compact' : ''}${isOpen ? ' is-open' : ''}${className ? ` ${className}` : ''}`}>
      <div className="cw-fold-head">
        <button
          type="button"
          className="cw-fold-trigger"
          aria-expanded={isOpen}
          onClick={handleToggle}
        >
          <span className="cw-fold-chevron">
            {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </span>
          {icon && <span className="cw-fold-icon">{icon}</span>}
          <span className="cw-fold-title">{title}</span>
          {count !== undefined && count !== '' && (
            <span className="cw-fold-count">{count}</span>
          )}
        </button>
        {actions && (
          <div className="cw-fold-actions" onClick={(e) => e.stopPropagation()}>
            {actions}
          </div>
        )}
      </div>
      {isOpen && <div className="cw-fold-body">{children}</div>}
    </section>
  );
}
