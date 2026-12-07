/**
 * 记忆时间轴视图：按月分层、按日折叠/展开，并支持按活跃日期真分页与一键展开/收起。
 */
import { useMemo, useState } from 'react';
import { CalendarDays, Search } from 'lucide-react';
import {
  formatFriendlyDay,
  formatLocalDayKey,
  formatLocalMonthKey,
} from '../../api/client';
import { CollapsibleSection } from '../../components/CollapsibleSection';
import { MemoryCard } from '../../components/MemoryCard';
import { PaginationBar } from '../../components/PaginationBar';
import type { MemoryRecordItem } from '../../api/types';

interface TimelineProps {
  records: MemoryRecordItem[];
  loading: boolean;
}

export function MemoryTimeline({ records, loading }: TimelineProps) {
  const [query, setQuery] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records
      .filter((r) => {
        if (r.archived) return false;
        if (!q) return true;
        const hay = `${r.text} ${r.details?.howIFelt || ''} ${(r.tags || []).join(' ')}`.toLowerCase();
        return hay.includes(q);
      })
      .slice()
      .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
  }, [records, query]);

  /** 先按日期归组，再按日期分页，保留月份分层头。 */
  const allDayGroups = useMemo(() => {
    const dayMap = new Map<string, MemoryRecordItem[]>();
    for (const record of filtered) {
      const day = formatLocalDayKey(record.ts);
      const list = dayMap.get(day) ?? [];
      list.push(record);
      dayMap.set(day, list);
    }
    return Array.from(dayMap.entries()).map(([day, list]) => ({
      day,
      month: formatLocalMonthKey(list[0]?.ts || `${day}T00:00:00Z`),
      list,
    }));
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(allDayGroups.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageDayGroups = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return allDayGroups.slice(start, start + pageSize);
  }, [allDayGroups, safePage, pageSize]);

  const pageMonths = useMemo(() => {
    const map = new Map<string, Array<{ day: string; list: MemoryRecordItem[] }>>();
    for (const item of pageDayGroups) {
      const arr = map.get(item.month) ?? [];
      arr.push({ day: item.day, list: item.list });
      map.set(item.month, arr);
    }
    return Array.from(map.entries()).map(([month, days]) => ({
      month,
      total: days.reduce((sum, d) => sum + d.list.length, 0),
      days,
    }));
  }, [pageDayGroups]);

  const isDayOpen = (day: string, indexInPage: number): boolean => {
    if (day in expandedDays) return expandedDays[day];
    return indexInPage < 3;
  };

  const setAllPageDays = (open: boolean) => {
    setExpandedDays((prev) => {
      const next = { ...prev };
      for (const item of pageDayGroups) next[item.day] = open;
      return next;
    });
  };

  if (loading && records.length === 0) {
    return <div className="cw-empty">正在按时间梳理记忆…</div>;
  }

  let runningIndex = 0;

  return (
    <div className="cw-stack">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div className="cw-search-wrap">
          <span className="cw-search-icon">
            <Search size={15} />
          </span>
          <input
            type="search"
            className="cw-input has-icon"
            placeholder="在已加载记忆时间轴中过滤关键词…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>
        {pageDayGroups.length > 0 && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setAllPageDays(true)}>
              展开本页全部
            </button>
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setAllPageDays(false)}>
              收起本页全部
            </button>
          </div>
        )}
      </div>

      {pageMonths.length === 0 ? (
        <div className="cw-empty">没有符合条件的时间轴记录。</div>
      ) : (
        <div className="cw-stack">
          {pageMonths.map((m) => (
            <section key={m.month} className="cw-stack-sm">
              <div className="cw-group-header">
                <h4>{m.month}</h4>
                <span className="cw-time">{m.total} 条记忆 · {m.days.length} 天</span>
              </div>

              {m.days.map(({ day, list }) => {
                const idx = runningIndex;
                runningIndex += 1;
                const open = isDayOpen(day, idx);
                return (
                  <CollapsibleSection
                    key={day}
                    title={formatFriendlyDay(day)}
                    icon={<CalendarDays size={14} />}
                    count={`${list.length} 条`}
                    open={open}
                    onToggle={(next) => setExpandedDays((prev) => ({ ...prev, [day]: next }))}
                  >
                    <div className="cw-stack-sm">
                      {list.map((record) => (
                        <MemoryCard key={record.id} record={record} compact />
                      ))}
                    </div>
                  </CollapsibleSection>
                );
              })}
            </section>
          ))}

          <PaginationBar
            page={safePage}
            pageSize={pageSize}
            totalItems={allDayGroups.length}
            unitLabel="天"
            pageSizeOptions={[5, 10, 20]}
            onPageChange={(next) => setPage(next)}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />
        </div>
      )}
    </div>
  );
}
