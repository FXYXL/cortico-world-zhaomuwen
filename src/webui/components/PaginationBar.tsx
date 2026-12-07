/**
 * 全站通用分页器组件：
 * 支持总计提示、每页数量切换、上一页/智能页码/下一页导航。
 */
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface PaginationBarProps {
  /** 当前页码（1-based） */
  page: number;
  pageSize: number;
  totalItems: number;
  unitLabel?: string;
  pageSizeOptions?: number[];
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
}

function buildPageNumbers(current: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(totalPages - 1, current + 1);
  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p += 1) pages.push(p);
  if (right < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

export function PaginationBar({
  page,
  pageSize,
  totalItems,
  unitLabel = '条',
  pageSizeOptions,
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  const safePage = Math.max(1, Math.min(page, totalPages));
  if (totalItems === 0) return null;

  const numbers = buildPageNumbers(safePage, totalPages);

  return (
    <div className="cw-pager" role="navigation" aria-label="分页导航">
      <div className="cw-pager-meta">
        <span>
          共 <b>{totalItems}</b> {unitLabel} · 第 {safePage} / {totalPages} 页
        </span>
        {pageSizeOptions && pageSizeOptions.length > 1 && onPageSizeChange && (
          <label className="cw-pager-size">
            每页
            <select
              className="cw-select cw-select-xs"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt} {unitLabel}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {totalPages > 1 && (
        <div className="cw-pager-controls">
          <button
            type="button"
            className="cw-btn is-sm is-ghost"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
          >
            <ChevronLeft size={13} /> 上一页
          </button>

          <div className="cw-pager-pages">
            {numbers.map((item, idx) =>
              item === 'ellipsis' ? (
                <span key={`e-${idx}`} className="cw-pager-ellipsis">
                  …
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  className={`cw-pager-num${item === safePage ? ' is-active' : ''}`}
                  onClick={() => onPageChange(item)}
                >
                  {item}
                </button>
              ),
            )}
          </div>

          <button
            type="button"
            className="cw-btn is-sm is-ghost"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
          >
            下一页 <ChevronRight size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
