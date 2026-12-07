/**
 * 关系与画像模块：关系档案、用户模型（带可折叠依据原文）及人物/信念/规矩维度表。
 */
import { useEffect, useMemo, useState } from 'react';
import { CalendarHeart, ChevronDown, ChevronRight, Heart, ShieldCheck, UserRound } from 'lucide-react';
import { KIND_META, formatLocalDayKey, toErrorMessage } from '../../api/client';
import type { MemoryKind, MemoryRecordItem, MemoryRecordsResponse } from '../../api/types';
import { CollapsibleSection } from '../../components/CollapsibleSection';
import type { ModuleRuntimeProps } from '../../shell/types';
import { MilestoneWall } from '../calendar/MilestoneWall';

type PortraitTab = 'all' | 'person' | 'self' | 'rule';

export function BondView({ ctx, dashboard, loadingDashboard, navigate, refreshDashboard, petDisplayName }: ModuleRuntimeProps) {
  const [collapsedEvidence, setCollapsedEvidence] = useState<Record<string, boolean>>({});
  const [portraitTab, setPortraitTab] = useState<PortraitTab>('all');
  const [portraitRows, setPortraitRows] = useState<MemoryRecordItem[]>([]);
  const [portraitLoading, setPortraitLoading] = useState<boolean>(false);
  const [portraitError, setPortraitError] = useState<string>('');

  useEffect(() => {
    let active = true;
    const loadPortrait = async () => {
      setPortraitLoading(true);
      setPortraitError('');
      try {
        const [p, s, r] = await Promise.all([
          ctx.invoke<MemoryRecordsResponse>('records', [120, 0, 'person', false]),
          ctx.invoke<MemoryRecordsResponse>('records', [120, 0, 'self', false]),
          ctx.invoke<MemoryRecordsResponse>('records', [120, 0, 'rule', false]),
        ]);
        if (!active || ctx.signal.aborted) return;
        const merged = [
          ...(p?.records ?? []),
          ...(s?.records ?? []),
          ...(r?.records ?? []),
        ].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
        setPortraitRows(merged);
      } catch (err) {
        if (active && !ctx.signal.aborted) {
          setPortraitError(toErrorMessage(err));
        }
      } finally {
        if (active && !ctx.signal.aborted) {
          setPortraitLoading(false);
        }
      }
    };
    void loadPortrait();
    return () => {
      active = false;
    };
  }, [ctx]);

  const filteredPortrait = useMemo(() => {
    if (portraitTab === 'all') return portraitRows;
    return portraitRows.filter((row) => row.kind === portraitTab);
  }, [portraitRows, portraitTab]);

  const portraitCounts = useMemo(() => {
    const counts: Record<MemoryKind, number> = {
      person: 0, self: 0, rule: 0, episode: 0, fact: 0, thread: 0,
    };
    for (const row of portraitRows) {
      counts[row.kind] = (counts[row.kind] || 0) + 1;
    }
    return counts;
  }, [portraitRows]);

  if (!dashboard) {
    return <div className="cw-empty">{loadingDashboard ? '正在加载关系档案…' : '暂无关系数据。'}</div>;
  }

  const rel = dashboard.relationship;
  const closenessPct = Math.max(0, Math.min(100, Math.round((rel.closeness ?? 0.5) * 100)));
  const allCollapsed = dashboard.model.length > 0
    && dashboard.model.every((item) => collapsedEvidence[item.key] === true);

  const toggleAllEvidence = () => {
    const next: Record<string, boolean> = {};
    for (const item of dashboard.model) {
      next[item.key] = !allCollapsed;
    }
    setCollapsedEvidence(next);
  };

  return (
    <div className="cw-stack">
      {/* 关系档案总卡 */}
      <section className="cw-card cw-stack-sm">
        <div className="cw-card-head" style={{ marginBottom: 4 }}>
          <h3 className="cw-card-title">
            <Heart size={14} /> 关系档案
          </h3>
          {rel.daysTogether && <span className="cw-pill tone-accent">相伴第 {rel.daysTogether} 天</span>}
        </div>

        <div className="cw-grid-2" style={{ alignItems: 'center' }}>
          <div className="cw-stack-sm" style={{ gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <span style={{ fontSize: 32, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                {closenessPct}%
              </span>
              <span style={{ fontSize: 13.5, color: 'var(--cw-ink-2)' }}>亲密度</span>
            </div>
            <div className="cw-bar-track">
              <div className="cw-bar-fill" style={{ width: `${Math.max(4, closenessPct)}%` }} />
            </div>
          </div>

          <div className="cw-grid-3" style={{ gap: 10 }}>
            <div className="cw-card" style={{ padding: '10px 12px', background: 'var(--cw-surface-muted)' }}>
              <div style={{ fontSize: 11.5, color: 'var(--cw-ink-3)' }}>称呼</div>
              <div style={{ fontWeight: 600 }}>{rel.name || '未记录'}</div>
            </div>
            <div className="cw-card" style={{ padding: '10px 12px', background: 'var(--cw-surface-muted)' }}>
              <div style={{ fontSize: 11.5, color: 'var(--cw-ink-3)' }}>关系</div>
              <div style={{ fontWeight: 600 }}>{rel.relation || '陪伴'}</div>
            </div>
            <div className="cw-card" style={{ padding: '10px 12px', background: 'var(--cw-surface-muted)' }}>
              <div style={{ fontSize: 11.5, color: 'var(--cw-ink-3)' }}>生日</div>
              <div style={{ fontWeight: 600 }}>{rel.birthday || '未记录'}</div>
            </div>
          </div>
        </div>

        <div className="cw-stat-strip" style={{ background: 'var(--cw-surface-muted)', marginTop: 6 }}>
          <div className="cw-stat-item">
            <b>{rel.memories}</b>
            <span>条共同记忆</span>
          </div>
          <div className="cw-stat-item">
            <b>{rel.promises}</b>
            <span>个未完成约定</span>
          </div>
          <div className="cw-stat-item">
            <b>{rel.surfaced}</b>
            <span>次回忆浮现</span>
          </div>
          <div className="cw-stat-item">
            <b>{rel.notes.length}</b>
            <span>条关系备注</span>
          </div>
        </div>

        {rel.notes.length > 0 && (
          <div className="cw-stack-sm" style={{ marginTop: 6 }}>
            <div className="cw-section-title" style={{ marginBottom: 4 }}>关系备注</div>
            {rel.notes.map((note, idx) => (
              <div key={idx} className="cw-callout" style={{ marginTop: 0 }}>
                {note}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 我们的纪念墙（与日历纪念墙共用同一份数据源） */}
      <CollapsibleSection
        title="我们的纪念墙"
        icon={<CalendarHeart size={14} />}
        defaultOpen
      >
        <MilestoneWall
          ctx={ctx}
          petName={petDisplayName || '她'}
          compact
          onJumpDate={(date) => navigate('calendar', { subTab: 'month', date })}
          onOpenFullWall={() => navigate('calendar', { subTab: 'wall' })}
          onChanged={() => void refreshDashboard()}
        />
      </CollapsibleSection>

      {/* 用户模型（带可折叠依据原文，默认全部展开） */}
      <section className="cw-card cw-stack-sm">
        <div className="cw-card-head" style={{ marginBottom: 4 }}>
          <h3 className="cw-card-title">
            <UserRound size={14} /> 她对你的理解（用户模型）
          </h3>
          {dashboard.model.length > 0 && (
            <button type="button" className="cw-btn is-ghost is-sm" onClick={toggleAllEvidence}>
              {allCollapsed ? '全部展开依据原文' : '全部折叠依据原文'}
            </button>
          )}
        </div>

        {dashboard.model.length === 0 ? (
          <div className="cw-empty" style={{ padding: '26px 16px' }}>
            记忆还不够多，暂时还没有归纳出用户模型条目。
          </div>
        ) : (
          <div className="cw-stack-sm">
            {dashboard.model.map((item) => {
              const isCollapsed = collapsedEvidence[item.key] === true;
              const isHypo = item.kind === 'hypothesis' || item.kind === '推测';
              return (
                <article
                  key={item.key}
                  style={{
                    padding: '15px 16px',
                    borderRadius: 'var(--cw-radius-md)',
                    background: 'var(--cw-surface-muted)',
                    border: '1px solid var(--cw-border)',
                  }}
                >
                  <div className="cw-card-meta">
                    <span className={`cw-pill ${isHypo ? 'tone-warn' : 'tone-ok'}`}>
                      {item.kind}
                    </span>
                    <span className="cw-time">
                      置信度 {Math.round((item.confidence ?? 0) * 100)}%
                    </span>
                    <span className="cw-time">依据 {item.evidence} 条</span>
                  </div>

                  <p className="cw-prose">{item.text}</p>

                  {item.evidenceRecords.length > 0 && (
                    <div style={{ marginTop: 10 }}>
                      <button
                        type="button"
                        className="cw-btn is-ghost is-sm"
                        style={{ paddingLeft: 0 }}
                        onClick={() =>
                          setCollapsedEvidence((prev) => ({
                            ...prev,
                            [item.key]: !prev[item.key],
                          }))
                        }
                      >
                        {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                        依据原文（{item.evidenceRecords.length} 条）
                      </button>

                      {!isCollapsed && (
                        <div className="cw-stack-sm" style={{ marginTop: 8, gap: 8 }}>
                          {item.evidenceRecords.map((ev) => (
                            <div
                              key={ev.id}
                              style={{
                                padding: '10px 12px',
                                borderRadius: 'var(--cw-radius-sm)',
                                background: 'var(--cw-surface)',
                                border: '1px solid var(--cw-border)',
                              }}
                            >
                              <div className="cw-card-meta" style={{ marginBottom: 4 }}>
                                <span className={`cw-pill tone-${KIND_META[ev.kind]?.tone || 'fact'}`}>
                                  {KIND_META[ev.kind]?.label || ev.kind}
                                </span>
                                <span className="cw-time">{ev.date}</span>
                              </div>
                              <p className="cw-prose" style={{ fontSize: 13.5 }}>
                                {ev.text}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 人物、信念与规矩维度表 */}
      <section className="cw-card cw-stack-sm">
        <div className="cw-card-head" style={{ marginBottom: 4 }}>
          <h3 className="cw-card-title">
            <ShieldCheck size={14} /> 人物认知 · 自我信念 · 自定规矩
          </h3>
          <div className="cw-chips">
            {(
              [
                ['all', '全部', portraitRows.length],
                ['person', '关于你', portraitCounts.person],
                ['self', '她的信念', portraitCounts.self],
                ['rule', '自定规矩', portraitCounts.rule],
              ] as const
            ).map(([id, label, count]) => (
              <button
                key={id}
                type="button"
                className={`cw-chip${portraitTab === id ? ' is-active' : ''}`}
                onClick={() => setPortraitTab(id)}
              >
                {label} <span className="cw-chip-count">{count}</span>
              </button>
            ))}
          </div>
        </div>

        {portraitError && <div className="cw-banner is-error">加载维度表失败：{portraitError}</div>}

        {portraitLoading && portraitRows.length === 0 ? (
          <div className="cw-empty" style={{ padding: '24px 16px' }}>正在整理人物与信念记录…</div>
        ) : filteredPortrait.length === 0 ? (
          <div className="cw-empty" style={{ padding: '24px 16px' }}>这一分类下还没有记录。</div>
        ) : (
          <div className="cw-table-wrap">
            <table className="cw-table">
              <thead>
                <tr>
                  <th style={{ width: 96 }}>类别</th>
                  <th>完整内容</th>
                  <th style={{ width: 84 }}>重要度</th>
                  <th style={{ width: 110 }}>记录日期</th>
                </tr>
              </thead>
              <tbody>
                {filteredPortrait.map((row) => {
                  const info = KIND_META[row.kind] ?? { label: row.kind, tone: 'fact', desc: '' };
                  const topic = typeof row.details?.topic === 'string' ? row.details.topic : '';
                  const evidenceCount = Array.isArray(row.details?.evidenceRefs)
                    ? row.details.evidenceRefs.length
                    : 0;
                  return (
                    <tr key={row.id}>
                      <td>
                        <span className={`cw-pill tone-${info.tone}`}>{info.label}</span>
                      </td>
                      <td>
                        {topic && (
                          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-accent)', marginBottom: 3 }}>
                            {topic}
                          </div>
                        )}
                        <div className="cw-prose" style={{ fontSize: 13.5 }}>{row.text}</div>
                        {evidenceCount > 0 && (
                          <div style={{ fontSize: 11.5, color: 'var(--cw-ink-3)', marginTop: 4 }}>
                            引用依据 {evidenceCount} 条
                          </div>
                        )}
                      </td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--cw-ink-2)' }}>
                        {Math.round((row.importance ?? 0) * 100)}%
                      </td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--cw-ink-3)', whiteSpace: 'nowrap' }}>
                        {row.date || formatLocalDayKey(row.ts)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
