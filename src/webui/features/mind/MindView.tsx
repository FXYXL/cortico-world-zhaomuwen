/**
 * 心理轨迹模块：最多 500 条完整日志、按天折叠、日期真分页、关键词搜索、类型筛选与关联记忆原文展开。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronRight, ListTree, MessageCircleHeart, RefreshCw, Search } from 'lucide-react';
import {
  KIND_META,
  MIND_META,
  collapseMindEvents,
  formatFriendlyDay,
  formatLocalClock,
  formatLocalDayKey,
  toErrorMessage,
} from '../../api/client';
import type { MindEventItem, MindResponse } from '../../api/types';
import { CollapsibleSection } from '../../components/CollapsibleSection';
import { PaginationBar } from '../../components/PaginationBar';
import type { ModuleRuntimeProps } from '../../shell/types';
import { ProactivePanel } from './ProactivePanel';

type MindSubTab = 'proactive' | 'logs';

export function MindView({ ctx, initialSubTab }: ModuleRuntimeProps) {
  const [subTab, setSubTab] = useState<MindSubTab>(() => (initialSubTab === 'logs' ? 'logs' : 'proactive'));
  useEffect(() => {
    if (initialSubTab === 'logs' || initialSubTab === 'proactive') {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);
  const [events, setEvents] = useState<MindEventItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [query, setQuery] = useState<string>('');
  const [dedupe, setDedupe] = useState<boolean>(true);
  const [collapsedRefs, setCollapsedRefs] = useState<Record<string, boolean>>({});
  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(7);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await ctx.invoke<MindResponse>('mind', [500]);
      if (!ctx.signal.aborted) {
        setEvents(Array.isArray(res?.events) ? res.events : []);
      }
    } catch (err) {
      if (!ctx.signal.aborted) {
        setError(toErrorMessage(err));
      }
    } finally {
      if (!ctx.signal.aborted) {
        setLoading(false);
      }
    }
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  const baseList = useMemo(() => {
    const sorted = events.slice().sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
    return dedupe ? collapseMindEvents(sorted) : sorted;
  }, [events, dedupe]);

  const typeCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of baseList) {
      map.set(ev.type, (map.get(ev.type) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [baseList]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return baseList.filter((ev) => {
      if (typeFilter !== 'all' && ev.type !== typeFilter) return false;
      if (q) {
        const hay = `${ev.summary || ''} ${ev.memoryText || ''} ${JSON.stringify(ev.refs || {})}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [baseList, typeFilter, query]);

  const groupedByDay = useMemo(() => {
    const map = new Map<string, MindEventItem[]>();
    for (const ev of filtered) {
      const day = formatLocalDayKey(ev.ts);
      const list = map.get(day) ?? [];
      list.push(ev);
      map.set(day, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(groupedByDay.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageGroups = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return groupedByDay.slice(start, start + pageSize);
  }, [groupedByDay, safePage, pageSize]);

  const isDayOpen = (day: string, indexInPage: number): boolean => {
    if (day in expandedDays) return expandedDays[day];
    return indexInPage < 2;
  };

  const setAllPageDays = (open: boolean) => {
    setExpandedDays((prev) => {
      const next = { ...prev };
      for (const [day] of pageGroups) next[day] = open;
      return next;
    });
  };

  const toggleSource = (key: string) => {
    setCollapsedRefs((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="cw-stack">
      <div className="cw-subtabs" role="tablist" aria-label="心理轨迹子视图">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'proactive'}
          className={`cw-subtab${subTab === 'proactive' ? ' is-active' : ''}`}
          onClick={() => setSubTab('proactive')}
        >
          <MessageCircleHeart size={14} /> 主动开口
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'logs'}
          className={`cw-subtab${subTab === 'logs' ? ' is-active' : ''}`}
          onClick={() => setSubTab('logs')}
        >
          <ListTree size={14} /> 心理日志
          {events.length > 0 && <span className="cw-chip-count">{events.length}</span>}
        </button>
      </div>

      {subTab === 'proactive' ? (
        <ProactivePanel ctx={ctx} />
      ) : (
        <>
          <div className="cw-stat-strip" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap' }}>
          <div className="cw-stat-item">
            <b>{filtered.length}</b>
            <span>条当前显示</span>
          </div>
          <div className="cw-stat-item">
            <b>{events.length}</b>
            <span>条保留日志（上限 500）</span>
          </div>
          <div className="cw-stat-item">
            <b>{groupedByDay.length}</b>
            <span>个活跃日期</span>
          </div>
        </div>
        <div className="cw-chips">
          <button
            type="button"
            className={`cw-chip${dedupe ? ' is-active' : ''}`}
            onClick={() => {
              setDedupe((v) => !v);
              setPage(1);
            }}
            title="自动合并 5 秒内同一内容的 thought 与 candidate 记录"
          >
            {dedupe ? '已合并重复念头' : '显示原始全部'}
          </button>
          <button type="button" className="cw-icon-btn" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} /> 刷新
          </button>
        </div>
      </div>

      <div className="cw-stack-sm">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="cw-search-wrap">
            <span className="cw-search-icon">
              <Search size={15} />
            </span>
            <input
              type="search"
              className="cw-input has-icon"
              placeholder="搜索心理摘要、关联记忆原文或参数…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
          </div>
          {pageGroups.length > 0 && (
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

        <div className="cw-chips">
          <button
            type="button"
            className={`cw-chip${typeFilter === 'all' ? ' is-active' : ''}`}
            onClick={() => {
              setTypeFilter('all');
              setPage(1);
            }}
          >
            全部 <span className="cw-chip-count">{baseList.length}</span>
          </button>
          {typeCounts.map(([type, count]) => {
            const meta = MIND_META[type] ?? { label: type, tone: 'soft' };
            return (
              <button
                key={type}
                type="button"
                className={`cw-chip${typeFilter === type ? ' is-active' : ''}`}
                onClick={() => {
                  setTypeFilter(type);
                  setPage(1);
                }}
              >
                {meta.label} <span className="cw-chip-count">{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && <div className="cw-banner is-error">读取心理记录失败：{error}</div>}

      {loading && events.length === 0 ? (
        <div className="cw-empty">正在读取心理轨迹…</div>
      ) : groupedByDay.length === 0 ? (
        <div className="cw-empty">
          {events.length === 0 ? '目前还没有心理活动记录。' : '没有匹配当前筛选条件的心理日志。'}
        </div>
      ) : (
        <div className="cw-stack-sm">
          {pageGroups.map(([day, list], idx) => {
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
                  {list.map((ev, evIdx) => {
                    const key = `${ev.ts}-${ev.type}-${evIdx}`;
                    const meta = MIND_META[ev.type] ?? { label: ev.type, tone: 'soft' };
                    const refEntries = Object.entries(ev.refs || {}).filter(
                      ([k, v]) => v !== undefined && v !== '' && k !== 'memoryId',
                    );
                    const isSourceCollapsed = collapsedRefs[key] === true;
                    const memoryKindLabel = ev.memoryKind
                      ? KIND_META[ev.memoryKind]?.label ?? ev.memoryKind
                      : '记忆';

                    return (
                      <article key={key} className="cw-card" style={{ padding: '16px 18px' }}>
                        <div className="cw-card-meta">
                          <span className="cw-time">{ev.time || formatLocalClock(ev.ts)}</span>
                          <span className={`cw-pill tone-${meta.tone}`}>{meta.label}</span>
                          {typeof ev.refs?.memoryId === 'string' && (
                            <span className="cw-pill">关联记忆</span>
                          )}
                        </div>

                        <p className="cw-prose">{ev.summary || ev.text}</p>

                        {ev.memoryText && (
                          <div className="cw-callout is-felt" style={{ marginTop: 12 }}>
                            <button
                              type="button"
                              onClick={() => toggleSource(key)}
                              style={{
                                appearance: 'none',
                                border: 0,
                                background: 'none',
                                padding: 0,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 5,
                                fontSize: 11.5,
                                fontWeight: 600,
                                color: 'var(--cw-ink-3)',
                                marginBottom: isSourceCollapsed ? 0 : 4,
                              }}
                            >
                              {isSourceCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                              关联{memoryKindLabel}原文（{isSourceCollapsed ? '点击展开' : '点击收起'}）
                            </button>
                            {!isSourceCollapsed && <div>{ev.memoryText}</div>}
                          </div>
                        )}

                        {refEntries.length > 0 && (
                          <div className="cw-tag-row">
                            {refEntries.map(([k, v]) => (
                              <span key={k} className="cw-tag">
                                {k}: {String(v)}
                              </span>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </CollapsibleSection>
            );
          })}

          <PaginationBar
            page={safePage}
            pageSize={pageSize}
            totalItems={groupedByDay.length}
            unitLabel="天"
            pageSizeOptions={[5, 7, 15]}
            onPageChange={(next) => setPage(next)}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />
        </div>
      )}
        </>
      )}
    </div>
  );
}
