/**
 * 记忆库「健康体检」子视图：
 * 展示健康度总评、疑似重复记忆对、逾期/久挂约定、正在淡忘的高价值回忆与休眠低权碎片。
 * 所有整理操作均采用温和可逆方式（归档 / 标完成 / 放下 / 锁定保鲜），绝不自动硬删。
 */
import { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  Copy,
  HeartPulse,
  Pin,
  RefreshCw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { KIND_META } from '../../api/client';
import type { MemoryHealthReport } from '../../api/types';
import { CollapsibleSection } from '../../components/CollapsibleSection';

interface MemoryHealthProps {
  report: MemoryHealthReport | null;
  loading: boolean;
  error: string;
  onRefresh: () => void;
  onArchiveId: (id: string, label?: string) => Promise<void>;
  onPinId: (id: string) => Promise<void>;
  onUpdateThreadStatus: (id: string, status: 'done' | 'dropped') => Promise<void>;
}

export function MemoryHealth({
  report,
  loading,
  error,
  onRefresh,
  onArchiveId,
  onPinId,
  onUpdateThreadStatus,
}: MemoryHealthProps) {
  const [busyKey, setBusyKey] = useState<string>('');
  const [dismissedPairs, setDismissedPairs] = useState<Record<string, boolean>>({});

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await fn();
    } finally {
      setBusyKey('');
    }
  };

  if (loading && !report) {
    return <div className="cw-empty">正在为记忆库做温和体检…</div>;
  }

  if (error) {
    return (
      <div className="cw-card cw-stack-sm">
        <div className="cw-banner is-error">{error}</div>
        <div>
          <button type="button" className="cw-btn is-sm" onClick={onRefresh}>
            <RefreshCw size={13} /> 重试体检
          </button>
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="cw-empty">
        暂无体检报告，点击上方「刷新」即可重新扫描记忆库。
      </div>
    );
  }

  const visibleDuplicates = report.duplicates.filter((p) => !dismissedPairs[p.id]);
  const scoreTone = report.score >= 88 ? 'tone-ok' : report.score >= 70 ? 'tone-warn' : 'tone-danger';

  return (
    <div className="cw-stack-sm">
      {/* 健康总览卡 */}
      <section className="cw-card cw-stack-sm" style={{ gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: '50%',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--cw-surface-muted)',
                border: '2px solid var(--cw-accent)',
                flexShrink: 0,
              }}
            >
              <b style={{ fontSize: 18, lineHeight: 1 }}>{report.score}</b>
              <span style={{ fontSize: 10, color: 'var(--cw-ink-3)' }}>健康分</span>
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <b style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <HeartPulse size={15} /> 记忆库健康体检
                </b>
                <span className={`cw-pill ${scoreTone}`}>
                  {report.score >= 88 ? '清爽健康' : report.score >= 70 ? '轻度待理' : '建议整理'}
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--cw-ink-2)', marginTop: 4 }}>
                {report.summary}
              </div>
            </div>
          </div>

          <button type="button" className="cw-btn is-sm" disabled={loading} onClick={onRefresh}>
            <RefreshCw size={13} /> {loading ? '扫描中…' : '重新体检'}
          </button>
        </div>

        <div className="cw-stat-strip" style={{ margin: 0 }}>
          <div className="cw-stat-item">
            <b>{visibleDuplicates.length}</b>
            <span>组疑似重复</span>
          </div>
          <div className="cw-stat-item">
            <b>{report.staleThreads.length}</b>
            <span>条逾期/久挂约定</span>
          </div>
          <div className="cw-stat-item">
            <b>{report.fadingImportant.length}</b>
            <span>条待保鲜高价值回忆</span>
          </div>
          <div className="cw-stat-item">
            <b>{report.lowValueFragments.length}</b>
            <span>条休眠低权碎片</span>
          </div>
          <div className="cw-stat-item">
            <b>{report.totals.pinned}</b>
            <span>条已锁定永久保鲜</span>
          </div>
        </div>
      </section>

      {/* 1. 疑似重复 / 高度相似记忆对 */}
      <CollapsibleSection
        title="疑似重复 / 高度相似记忆"
        icon={<Copy size={14} />}
        count={visibleDuplicates.length}
        defaultOpen={visibleDuplicates.length > 0}
      >
        {visibleDuplicates.length === 0 ? (
          <div className="cw-empty" style={{ padding: '18px 12px' }}>
            没有检测到高度相似的重复记忆，很干净～
          </div>
        ) : (
          <div className="cw-stack-sm" style={{ gap: 10 }}>
            {visibleDuplicates.map((pair) => (
              <article
                key={pair.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--cw-radius-md)',
                  background: 'var(--cw-surface-muted)',
                  border: '1px solid var(--cw-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className="cw-pill tone-warn">{pair.reason}</span>
                    <span className="cw-pill">{KIND_META[pair.kind]?.label ?? pair.kind}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="cw-btn is-sm is-primary"
                      disabled={busyKey === `dup-old-${pair.id}`}
                      onClick={() => void runAction(`dup-old-${pair.id}`, () => onArchiveId(pair.older.id, '旧条'))}
                    >
                      <Archive size={12} /> 归档旧条（保留较新）
                    </button>
                    <button
                      type="button"
                      className="cw-btn is-sm is-ghost"
                      disabled={busyKey === `dup-new-${pair.id}`}
                      onClick={() => void runAction(`dup-new-${pair.id}`, () => onArchiveId(pair.newer.id, '较新条'))}
                    >
                      归档较新
                    </button>
                    <button
                      type="button"
                      className="cw-btn is-sm is-ghost"
                      onClick={() => setDismissedPairs((prev) => ({ ...prev, [pair.id]: true }))}
                    >
                      不是重复
                    </button>
                  </div>
                </div>

                <div className="cw-grid-2" style={{ gap: 8 }}>
                  <div style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--cw-surface)', border: '1px solid var(--cw-border)' }}>
                    <div className="cw-time" style={{ marginBottom: 4 }}>
                      较新 · {pair.newer.date} · 重要度 {Math.round(pair.newer.importance * 100)}
                    </div>
                    <div style={{ fontSize: 12.5, lineHeight: 1.55 }}>{pair.newer.text}</div>
                  </div>
                  <div style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--cw-surface)', border: '1px solid var(--cw-border)' }}>
                    <div className="cw-time" style={{ marginBottom: 4 }}>
                      较旧 · {pair.older.date} · 重要度 {Math.round(pair.older.importance * 100)}
                    </div>
                    <div style={{ fontSize: 12.5, lineHeight: 1.55 }}>{pair.older.text}</div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </CollapsibleSection>

      {/* 2. 逾期或久挂未结的约定 */}
      <CollapsibleSection
        title="逾期或久挂未结的约定"
        icon={<Clock size={14} />}
        count={report.staleThreads.length}
        defaultOpen={report.staleThreads.length > 0}
      >
        {report.staleThreads.length === 0 ? (
          <div className="cw-empty" style={{ padding: '18px 12px' }}>
            所有挂着的约定都在正常节奏内，没有逾期堆积。
          </div>
        ) : (
          <div className="cw-stack-sm" style={{ gap: 8 }}>
            {report.staleThreads.map((item) => (
              <article
                key={item.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--cw-radius-sm)',
                  background: 'var(--cw-surface-muted)',
                  border: '1px solid var(--cw-border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
                    <span className={`cw-pill ${item.reason === 'overdue' ? 'tone-danger' : 'tone-warn'}`}>
                      {item.reason === 'overdue'
                        ? `已逾期 ${item.overdueDays} 天`
                        : `已挂起 ${item.idleDays} 天未更新`}
                    </span>
                    <span className="cw-time">记于 {item.date}{item.due ? ` · 约定时间 ${item.due}` : ''}</span>
                  </div>
                  <div style={{ fontSize: 13 }}>{item.text}</div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="cw-btn is-sm is-primary"
                    disabled={busyKey === `th-done-${item.id}`}
                    onClick={() => void runAction(`th-done-${item.id}`, () => onUpdateThreadStatus(item.id, 'done'))}
                  >
                    <CheckCircle2 size={12} /> 标已完成
                  </button>
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    disabled={busyKey === `th-drop-${item.id}`}
                    onClick={() => void runAction(`th-drop-${item.id}`, () => onUpdateThreadStatus(item.id, 'dropped'))}
                  >
                    <XCircle size={12} /> 放下
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </CollapsibleSection>

      {/* 3. 正在淡忘的高价值回忆 */}
      <CollapsibleSection
        title="正在淡忘的高价值回忆（建议挑珍贵的锁定保鲜）"
        icon={<Sparkles size={14} />}
        count={report.fadingImportant.length}
        defaultOpen={report.fadingImportant.length > 0 && visibleDuplicates.length === 0 && report.staleThreads.length === 0}
      >
        {report.fadingImportant.length === 0 ? (
          <div className="cw-empty" style={{ padding: '18px 12px' }}>
            暂无处于淡忘边缘的高价值回忆。
          </div>
        ) : (
          <div className="cw-stack-sm" style={{ gap: 8 }}>
            {report.fadingImportant.map((item) => (
              <article
                key={item.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--cw-radius-sm)',
                  background: 'var(--cw-surface-muted)',
                  border: '1px solid var(--cw-border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
                    <span className="cw-pill">{KIND_META[item.kind]?.label ?? item.kind}</span>
                    <span className="cw-time">
                      {item.date}（{item.ageDays} 天前） · 重要度 {Math.round(item.importance * 100)} · 当前强度 {Math.round(item.strength * 100)}%
                    </span>
                  </div>
                  <div style={{ fontSize: 13 }}>{item.text}</div>
                  {item.howIFelt && (
                    <div className="cw-time" style={{ marginTop: 3 }}>当时感受：{item.howIFelt}</div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="cw-btn is-sm is-primary"
                    disabled={busyKey === `pin-${item.id}`}
                    onClick={() => void runAction(`pin-${item.id}`, () => onPinId(item.id))}
                  >
                    <Pin size={12} /> 锁定保鲜
                  </button>
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    disabled={busyKey === `arc-f-${item.id}`}
                    onClick={() => void runAction(`arc-f-${item.id}`, () => onArchiveId(item.id))}
                  >
                    <Archive size={12} /> 归档
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </CollapsibleSection>

      {/* 4. 长期休眠的低重要度零散碎片 */}
      <CollapsibleSection
        title="长期休眠的低重要度碎片（>30 天未被想起，可温和归档）"
        icon={<Archive size={14} />}
        count={report.lowValueFragments.length}
        defaultOpen={false}
      >
        {report.lowValueFragments.length === 0 ? (
          <div className="cw-empty" style={{ padding: '18px 12px' }}>
            没有堆积的低权休眠碎片。
          </div>
        ) : (
          <div className="cw-stack-sm" style={{ gap: 8 }}>
            {report.lowValueFragments.map((item) => (
              <article
                key={item.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--cw-radius-sm)',
                  background: 'var(--cw-surface-muted)',
                  border: '1px solid var(--cw-border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="cw-time" style={{ marginBottom: 3 }}>
                    {item.date}（{item.ageDays} 天前） · 重要度 {Math.round(item.importance * 100)} · 0 次唤起
                  </div>
                  <div style={{ fontSize: 12.5 }}>{item.text}</div>
                </div>
                <button
                  type="button"
                  className="cw-btn is-sm is-ghost"
                  disabled={busyKey === `arc-l-${item.id}`}
                  onClick={() => void runAction(`arc-l-${item.id}`, () => onArchiveId(item.id))}
                >
                  <Archive size={12} /> 温和归档
                </button>
              </article>
            ))}
          </div>
        )}
      </CollapsibleSection>
    </div>
  );
}
