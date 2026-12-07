/**
 * 观察视角子视图（融汇原「她的胡思乱想」观察页体验）：
 * 胡思乱想 / 她的感受 / 挂着的约定 + 情绪分布迷你图 + 情绪芯片过滤。
 */
import { useMemo, useState } from 'react';
import { EMO_ORDER, daysFromDue, pickUserEmotion } from '../../api/client';
import { MemoryCard } from '../../components/MemoryCard';
import type { MemoryRecordItem } from '../../api/types';

type ObserveTab = 'musing' | 'felt' | 'promises';

interface ObserveProps {
  records: MemoryRecordItem[];
  loading: boolean;
}

export function MemoryObserve({ records, loading }: ObserveProps) {
  const [tab, setTab] = useState<ObserveTab>('musing');
  const [emoFilter, setEmoFilter] = useState<string>('全部');

  const musingRows = useMemo(
    () => records.filter((r) => !r.archived && (r.tags || []).includes('musing')),
    [records],
  );

  const feltRows = useMemo(
    () => records.filter((r) => !r.archived && Boolean(r.details?.howIFelt?.trim())),
    [records],
  );

  const promiseRows = useMemo(() => {
    return records
      .filter((r) => {
        if (r.archived || r.kind !== 'thread') return false;
        const st = String(r.details?.status || 'open');
        return st !== 'done' && st !== 'dropped';
      })
      .slice()
      .sort((a, b) => {
        const da = daysFromDue(a.details?.due);
        const db = daysFromDue(b.details?.due);
        const ra = da === null ? 1e9 : -da;
        const rb = db === null ? 1e9 : -db;
        if (ra !== rb) return ra - rb;
        return Date.parse(a.ts) - Date.parse(b.ts);
      });
  }, [records]);

  const activeBase = tab === 'musing' ? musingRows : tab === 'felt' ? feltRows : promiseRows;

  const emotionStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of activeBase) {
      const label = pickUserEmotion(r).label || '未标注';
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    return counts;
  }, [activeBase]);

  const emotionKeys = useMemo(() => {
    const ordered: string[] = ['全部'];
    for (const e of EMO_ORDER) {
      if (emotionStats.get(e)) ordered.push(e);
    }
    for (const k of emotionStats.keys()) {
      if (k !== '未标注' && !ordered.includes(k)) ordered.push(k);
    }
    if (emotionStats.get('未标注')) ordered.push('未标注');
    return ordered;
  }, [emotionStats]);

  const visibleList = useMemo(() => {
    if (tab === 'promises' || emoFilter === '全部') return activeBase;
    return activeBase.filter((r) => (pickUserEmotion(r).label || '未标注') === emoFilter);
  }, [tab, emoFilter, activeBase]);

  const overdueCount = useMemo(
    () => promiseRows.filter((r) => {
      const d = daysFromDue(r.details?.due);
      return d !== null && d > 0;
    }).length,
    [promiseRows],
  );

  const maxEmoCount = Math.max(
    1,
    ...EMO_ORDER.map((e) => emotionStats.get(e) || 0),
  );

  return (
    <div className="cw-stack">
      <div className="cw-chips">
        {(
          [
            ['musing', '胡思乱想', musingRows.length],
            ['felt', '她的感受', feltRows.length],
            ['promises', '挂着的约定', promiseRows.length],
          ] as const
        ).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            className={`cw-chip${tab === id ? ' is-active' : ''}`}
            onClick={() => {
              setTab(id);
              setEmoFilter('全部');
            }}
          >
            {label} <span className="cw-chip-count">{count}</span>
          </button>
        ))}
      </div>

      {/* 情绪分布小卡（胡思乱想与感受视图下显示） */}
      {tab !== 'promises' && activeBase.length > 0 && (
        <div className="cw-card cw-stack-sm" style={{ padding: '14px 16px' }}>
          <div className="cw-chips">
            {emotionKeys.map((k) => {
              const count = k === '全部' ? activeBase.length : emotionStats.get(k) || 0;
              return (
                <button
                  key={k}
                  type="button"
                  className={`cw-chip${emoFilter === k ? ' is-active' : ''}`}
                  onClick={() => setEmoFilter(k)}
                >
                  {k} <span className="cw-chip-count">{count}</span>
                </button>
              );
            })}
          </div>

          {EMO_ORDER.some((e) => (emotionStats.get(e) || 0) > 0) && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 10, marginTop: 4 }}>
              {EMO_ORDER.filter((e) => (emotionStats.get(e) || 0) > 0).map((emo) => {
                const count = emotionStats.get(emo) || 0;
                const pct = Math.round((count / maxEmoCount) * 100);
                return (
                  <div key={emo} style={{ fontSize: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span className="cw-pill cw-emo-pill" data-emo={emo}>{emo}</span>
                      <span className="cw-time">{count} 条</span>
                    </div>
                    <div className="cw-bar-track" style={{ height: 5 }}>
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          borderRadius: 99,
                          background: 'var(--cw-accent)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'promises' && (
        <div className="cw-stat-strip">
          <div className="cw-stat-item">
            <b>{promiseRows.length}</b>
            <span>条挂着的约定</span>
          </div>
          <div className="cw-stat-item">
            <b style={{ color: overdueCount > 0 ? 'var(--cw-rose)' : undefined }}>{overdueCount}</b>
            <span>条已过原定日期</span>
          </div>
        </div>
      )}

      {loading && records.length === 0 ? (
        <div className="cw-empty">正在整理记忆片段…</div>
      ) : visibleList.length === 0 ? (
        <div className="cw-empty">
          {tab === 'promises'
            ? '目前没有挂着的未完成约定。'
            : '这一视角下暂时还没有符合条件的记录。'}
        </div>
      ) : (
        <div className="cw-stack-sm" style={{ gap: 12 }}>
          {visibleList.map((record) => (
            <MemoryCard key={record.id} record={record} />
          ))}
        </div>
      )}
    </div>
  );
}
