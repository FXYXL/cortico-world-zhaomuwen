import {
  ArrowRight, BookOpen, Brain, CalendarClock, CalendarHeart, CloudSun, Heart, Shirt, Sparkles, Sun,
} from 'lucide-react';
import { parseClockMinutes } from '../../../life/schedule.ts';
import { localParts } from '../../../time.ts';
import {
  MIND_META,
  collapseMindEvents,
  formatBytes,
  formatLocalClock,
  normalizeDisplayName,
} from '../../api/client';
import { CollapsibleSection } from '../../components/CollapsibleSection';
import type { ModuleRuntimeProps } from '../../shell/types';
import { NowActivity } from './NowActivity';
import { NowNeighborhoodStrip } from './NowNeighborhoodStrip';
import { NowRoom } from './NowRoom';
import './now.css';

function RingGauge({ value, label, color }: { value: number; label: string; color: string }) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  return <div className="cw-now-meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={clamped}>
    <div className="cw-ring" style={{ background: `conic-gradient(${color} ${clamped}%, var(--cw-bg-subtle) 0)` }}>
      <span className="cw-ring-val">{clamped}</span>
    </div>
    {label}
  </div>;
}

function segmentProgress(start: string, end: string, time: string) {
  const a = parseClockMinutes(start);
  const b = parseClockMinutes(end);
  const now = parseClockMinutes(time);
  if (a == null || b == null || now == null || a === b) return null;
  const duration = b < a ? b + 1440 - a : b - a;
  const elapsed = b < a && now < a ? now + 1440 - a : now - a;
  return Math.round(100 * Math.min(1, Math.max(0, elapsed / duration)));
}

export function NowView({
  ctx,
  refreshDashboard,
  dashboard,
  loadingDashboard,
  dashboardError,
  navigate,
  petDisplayName,
}: ModuleRuntimeProps) {
  if (dashboardError && !dashboard) {
    return <div className="cw-banner is-error">读取总览失败：{dashboardError}</div>;
  }

  if (!dashboard) {
    return <div className="cw-empty">{loadingDashboard ? '正在同步此刻状态…' : '暂无状态数据。'}</div>;
  }

  const d = dashboard;
  const name = petDisplayName || normalizeDisplayName(d.name);
  const lifeNow = d.lifeNow ?? null;
  const curSeg = lifeNow?.currentSegment ?? null;
  const planned = curSeg?.outfit?.trim();
  const outfit = (d.builtins?.wardrobe && d.wardrobeNow?.currentOutfit?.trim()) || planned;
  const nextSeg = lifeNow?.nextSegment ?? null;
  const nextAgenda = (d.agenda || []).find((item) => item.time > d.now.time);
  const recentMind = collapseMindEvents(d.mind || []).slice(-6).reverse();
  const latestJournal = (d.journal ?? []).reduce<(typeof d.journal)[number] | null>((latest, cur) => {
    if (!latest) return cur;
    const lt = Date.parse(latest.ts);
    const ct = Date.parse(cur.ts);
    if (!Number.isFinite(lt)) return cur;
    if (!Number.isFinite(ct)) return latest;
    return ct >= lt ? cur : latest;
  }, null);
  const nearMilestones = (d.upcomingMilestones ?? []).filter(m => m.daysLeft >= 0 && m.daysLeft <= 3);
  const room = d.builtins?.room && d.builtins.roomShowInNow !== false ? d.roomPreview : null;
  const days = d.companionDays ?? d.relationship.daysTogether;
  const spotLabels = d.roomSpotLabels;
  const formatLoc = (raw?: string, fallback = '房间里') => {
    const text = (raw || '').trim();
    if (!text) return fallback;
    const lower = text.toLowerCase();
    return spotLabels?.[text] || spotLabels?.[lower] || spotLabels?.[lower.replace(/^spot-/, '')] || text;
  };
  const weather = d.now.weatherText || room?.weatherText;
  const progress = curSeg && segmentProgress(curSeg.start, curSeg.end, d.now.time);
  const latestAt = Date.parse(latestJournal?.ts ?? '');
  const latestDate = Number.isFinite(latestAt) ? localParts(new Date(latestAt), d.now.timeZone ?? '').date : '';
  const openLink = (id: string, label: string) => (
    <button type="button" className="cw-btn is-ghost is-sm" onClick={() => navigate(id)}>
      {label} <ArrowRight size={13} />
    </button>
  );

  return (
    <div className="cw-now">
      {dashboardError && <div className="cw-banner is-error">刷新时遇到一点问题：{dashboardError}</div>}
      <header className="cw-now-mast">
        <h3><Sun size={17} />今日小家早报</h3>
        <time>{d.now.date}　{d.now.weekday} · {d.now.time}</time>
        <span title={d.firstDate ? `从 ${d.firstDate} 开始` : undefined}>
          {d.relationship.relation || '陪伴'}{days ? ` · 相伴第 ${days} 天` : ''}
        </span>
      </header>

      <div className={`cw-now-lead${room ? ' has-room' : ''}`}>
        {room && <NowRoom preview={room} name={name} enable3d={Boolean(d.builtins?.room3d && d.builtins.room3dInNow)}
          unread={d.roomUnreadNotesCount} neighborhoodEnabled={d.builtins?.neighborhood === true}
          ctx={ctx} refreshDashboard={refreshDashboard} navigate={navigate} />}

        <section className="cw-card cw-now-state" aria-label="此刻状态">
          <div className="cw-now-portrait">
            <div className="cw-now-kicker">
              {weather && <span><CloudSun size={16} />{weather}</span>}
              {lifeNow?.dayTypeName && <span>{lifeNow.dayTypeName}</span>}
              {d.builtins?.wardrobe && <button type="button" className="cw-btn is-ghost is-sm" onClick={() => navigate('wardrobe')}>
                <Shirt size={14} />衣柜与 Q 版贴纸
              </button>}
            </div>
            <h3>{name} · {curSeg ? curSeg.activity : d.now.sleeping ? '正在睡觉' : `正在${d.now.activity || '发呆'}`}</h3>
            <div className="cw-chips">
              <span className="cw-pill tone-ok">
                {lifeNow?.mood || d.now.moodLabel || (d.now.mood > 65 ? '心情不错' : d.now.mood < 40 ? '有点低落' : '平静')}
              </span>
              <span className="cw-pill tone-warn">在 {formatLoc(curSeg?.location || d.now.location, room?.spotLabel || '房间里')}</span>
              {d.now.sleeping && <span className="cw-pill tone-violet">休息中</span>}
            </div>
            <div className="cw-now-rings">
              <RingGauge value={d.now.energy} label="精力" color="var(--cw-sage)" />
              <RingGauge value={d.now.mood} label="心情" color="var(--cw-amber)" />
            </div>
          </div>
          <div className="cw-now-plan">
            {curSeg && <div className="cw-now-current">
              <div><b>{curSeg.start}–{curSeg.end}</b>{progress !== null && <span>日程进度 {progress}%</span>}</div>
              {progress !== null && <div className="cw-bar-track" role="progressbar" aria-label="当前日程进度" aria-valuenow={progress}>
                <div className="cw-bar-fill" style={{ width: `${progress}%` }} />
              </div>}
              {curSeg.detail && <div>{curSeg.detail}</div>}
            </div>}
            {outfit && <div title={planned && planned !== outfit ? '原计划穿着 · ' + planned : undefined}>穿着 · {outfit}</div>}
            {curSeg?.scene && <div>场景 · {curSeg.scene}</div>}
            <div className="cw-now-next">
              {nextSeg
                ? `接下来：${nextSeg.start} ${nextSeg.activity}${nextSeg.location ? ` · ${formatLoc(nextSeg.location, nextSeg.location)}` : ''}`
                : nextAgenda
                  ? `接下来：${nextAgenda.time} ${nextAgenda.title}${nextAgenda.place ? ` · ${nextAgenda.place}` : ''}`
                  : '今天余下的时间没有固定安排'}
              <br />
              {d.counts.unanswered > 0
                ? `还有 ${d.counts.unanswered} 个待回应的主动联系`
                : '暂无待回应的主动联系'}
            </div>
          </div>
        </section>
      </div>
      <NowActivity data={d} navigate={navigate} refreshDashboard={refreshDashboard} />
      {d.builtins?.neighborhood === true && (
        <NowNeighborhoodStrip ctx={ctx} dashboard={d} navigate={navigate} refreshKey={`${d.now.date}-${d.now.time}`} />
      )}

      <div className="cw-now-stats">
        <span><b>{d.counts.proactiveToday}</b> / {d.counts.proactiveCap || '不限'} 今日主动</span>
        <span><b>{d.counts.musingToday}</b> / {d.counts.musingCap} 今日走神</span>
        <span><b>{d.memory.records}</b> 条结构化记忆</span>
        <span><b>{d.relationship.promises}</b> 个挂着的约定</span>
        <span><b>{d.journal.length}</b> 篇生活手记</span>
      </div>

      <div className="cw-now-columns">
        <div className="cw-now-column">
          <CollapsibleSection title="今日安排" icon={<CalendarClock size={15} />} actions={openLink('schedule', '进入日程')}>
            {lifeNow && lifeNow.items.length > 0 ? (
              <div className="cw-stack-sm">
                {lifeNow.title && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--cw-ink-2)', marginBottom: 2 }}>
                    <span className="cw-pill tone-accent">{lifeNow.dayTypeName}</span>
                    <span>{lifeNow.title}</span>
                    {lifeNow.actualCount > 0 && <span className="cw-pill tone-ok">今日实录 {lifeNow.actualCount} 条</span>}
                  </div>
                )}
                {lifeNow.items.map((item, idx) => {
                  const isCurrent = Boolean(curSeg && item.start === curSeg.start && item.end === curSeg.end && item.activity === curSeg.activity);
                  const isPast = item.end <= d.now.time;
                  return (
                    <div
                      key={`${item.start}-${item.end}-${idx}`}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '88px minmax(0, 1fr)',
                        gap: 10,
                        padding: '10px 12px',
                        borderRadius: 'var(--cw-radius-sm)',
                        background: isCurrent ? 'var(--cw-accent-soft)' : 'var(--cw-surface-muted)',
                        border: `1px solid ${isCurrent ? 'var(--cw-accent)' : 'var(--cw-border)'}`,
                        opacity: isPast && !isCurrent ? 0.9 : 1,
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: 12.5, fontVariantNumeric: 'tabular-nums', color: 'var(--cw-accent-strong)' }}>
                        {item.start}–{item.end}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{item.activity}</span>
                          {isCurrent && <span className="cw-pill tone-accent">进行中</span>}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--cw-ink-3)', marginTop: 2 }}>
                          {item.location ? `地点：${formatLoc(item.location, item.location)}` : ''}
                          {item.outfit ? `${item.location ? ' · ' : ''}穿着：${item.outfit}` : ''}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : d.agenda.length === 0 ? (
              <div className="cw-empty" style={{ padding: '24px 16px' }}>
                今天还没有排定的日程安排。
              </div>
            ) : (
              <div className="cw-stack-sm">
                {d.agenda.map((item, idx) => {
                  const isNext = nextAgenda && item.time === nextAgenda.time && item.title === nextAgenda.title;
                  const isPast = item.time < d.now.time;
                  return (
                    <div
                      key={`${item.time}-${item.title}-${idx}`}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '56px minmax(0, 1fr)',
                        gap: 12,
                        padding: '10px 12px',
                        borderRadius: 'var(--cw-radius-sm)',
                        background: isNext ? 'var(--cw-accent-soft)' : 'var(--cw-surface-muted)',
                        border: `1px solid ${isNext ? 'var(--cw-accent)' : 'var(--cw-border)'}`,
                        opacity: isPast ? 0.9 : 1,
                      }}
                    >
                      <div style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: 'var(--cw-accent-strong)' }}>
                        {item.time}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 500, overflowWrap: 'anywhere' }}>{item.title}</div>
                        {item.place && (
                          <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>地点：{item.place}</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CollapsibleSection>
          <CollapsibleSection title="记忆库速览" icon={<Sparkles size={15} />} actions={openLink('memory', '进入记忆库')} defaultOpen={false}>
            <div className="cw-stack-sm">
              <div className="cw-grid-3" style={{ gap: 10 }}>
                <div className="cw-card" style={{ padding: '12px 14px', background: 'var(--cw-surface-muted)' }}>
                  <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>记忆条数</div>
                  <div style={{ fontSize: 20, fontWeight: 600 }}>{d.memory.records}</div>
                </div>
                <div className="cw-card" style={{ padding: '12px 14px', background: 'var(--cw-surface-muted)' }}>
                  <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>未完约定</div>
                  <div style={{ fontSize: 20, fontWeight: 600 }}>{d.memory.threads}</div>
                </div>
                <div className="cw-card" style={{ padding: '12px 14px', background: 'var(--cw-surface-muted)' }}>
                  <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>自定规矩</div>
                  <div style={{ fontSize: 20, fontWeight: 600 }}>{d.memory.rules}</div>
                </div>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>
                原始事件 {d.memory.events} 条 · 归档 {d.memory.archived} · 合并 {d.memory.merged} · 体积 {formatBytes(d.memory.bytes)}
              </div>
              <div className="cw-chips">
                <button
                  type="button"
                  className="cw-chip"
                  onClick={() => navigate('memory', { subTab: 'observe' })}
                >
                  胡思乱想与感受
                </button>
                <button
                  type="button"
                  className="cw-chip"
                  onClick={() => navigate('memory', { subTab: 'context' })}
                >
                  此刻上下文
                </button>
                <button
                  type="button"
                  className="cw-chip"
                  onClick={() => navigate('memory', { subTab: 'atlas' })}
                >
                  记忆脉络图
                </button>
              </div>
            </div>
          </CollapsibleSection>
        </div>

        <div className="cw-now-column">
          {(latestJournal || nearMilestones.length > 0) && (
            <CollapsibleSection title="手记与纪念" icon={<CalendarHeart size={15} />}
              actions={<button type="button" className="cw-btn is-ghost is-sm"
                onClick={() => navigate('calendar', { subTab: 'wall', date: d.now.date })}>打开纪念墙 <ArrowRight size={13} /></button>}>
              {nearMilestones.map(m => <div key={m.id} className="cw-now-milestone">
                <span>{m.label}</span><b>{m.daysLeft === 0 ? '就是今天' : `还有 ${m.daysLeft} 天`}</b>
              </div>)}
              {latestJournal && <button type="button" className="cw-now-journal" onClick={() => navigate('journal')}>
                <span><BookOpen size={14} /> 最近一则手记 · {latestJournal.kind}{latestDate && ' · ' + latestDate}</span>
                {latestJournal.text}
              </button>}
            </CollapsibleSection>
          )}
          <CollapsibleSection title="今日心理片段" icon={<Brain size={15} />} actions={openLink('mind', '全部轨迹')}
            defaultOpen={recentMind.length > 0}>
            {recentMind.length === 0 ? (
              <div className="cw-empty" style={{ padding: '24px 16px' }}>
                今天暂时还没有记录心理片段。
              </div>
            ) : (
              <div className="cw-stack-sm">
                {recentMind.map((ev, idx) => {
                  const meta = MIND_META[ev.type] ?? { label: ev.type, tone: 'soft' };
                  return (
                    <div
                      key={`${ev.ts}-${idx}`}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 'var(--cw-radius-sm)',
                        background: 'var(--cw-surface-muted)',
                        border: '1px solid var(--cw-border)',
                      }}
                    >
                      <div className="cw-card-meta" style={{ marginBottom: 5 }}>
                        <span className="cw-time">{formatLocalClock(ev.ts || ev.at)}</span>
                        <span className={`cw-pill tone-${meta.tone}`}>{meta.label}</span>
                      </div>
                      <p className="cw-prose" style={{ fontSize: 13.5 }}>
                        {ev.summary || ev.text}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </CollapsibleSection>
          <CollapsibleSection title="最近一次主动联系决策" icon={<Brain size={15} />} defaultOpen={false}
            actions={d.decision && (
              <span
                className={`cw-pill ${
                  d.decision.code === 'send' || d.decision.score >= d.decision.threshold
                    ? 'tone-ok'
                    : 'tone-danger'
                }`}
              >
                {d.decision.code === 'send' || d.decision.score >= d.decision.threshold ? '决定开口' : '暂缓开口'}
              </span>
            )}>
            {!d.decision ? (
              <div className="cw-empty" style={{ padding: '26px 16px' }}>
                还没有最近一次主动决策；等她下一次评估，或在「心理轨迹」里看候选念头。
              </div>
            ) : (
              <div className="cw-stack-sm">
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--cw-accent-strong)' }}>
                    {d.decision.score >= 0 ? `+${d.decision.score.toFixed(2)}` : d.decision.score.toFixed(2)}
                  </span>
                  <span style={{ fontSize: 13, color: 'var(--cw-ink-3)' }}>
                    阈值 {Number(d.decision.threshold).toFixed(2)} · {formatLocalClock(d.decision.at)}
                    {d.decision.source ? ` · 由头「${d.decision.source}」` : ''}
                  </span>
                </div>

                {Array.isArray(d.decision.terms) && d.decision.terms.length > 0 && (() => {
                  const maxAbs = Math.max(0.1, ...d.decision.terms.map((t) => Math.abs(t.value)));
                  return (
                    <div className="cw-stack-sm" style={{ gap: 7, marginTop: 4 }}>
                      {d.decision.terms.map((term, idx) => {
                        const widthPct = Math.min(50, (Math.abs(term.value) / maxAbs) * 50);
                        return (
                          <div key={`${term.label}-${idx}`} className="cw-decision-term">
                            <span>{term.label}</span>
                            <div className="cw-decision-track">
                              <div
                                className="cw-decision-fill"
                                style={{
                                  width: `${widthPct}%`,
                                  left: term.value >= 0 ? '50%' : undefined,
                                  right: term.value < 0 ? '50%' : undefined,
                                  background: term.value >= 0 ? 'var(--cw-sage)' : 'var(--cw-rose)',
                                }}
                              />
                            </div>
                            <b style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                              {term.value >= 0 ? `+${term.value.toFixed(2)}` : term.value.toFixed(2)}
                            </b>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                {d.decision.reason && (
                  <div className="cw-callout" style={{ marginTop: 6 }}>
                    <span className="cw-callout-label">决策说明</span>
                    {d.decision.reason}
                  </div>
                )}
              </div>
            )}
          </CollapsibleSection>
          <CollapsibleSection title="关系与温度" icon={<Heart size={15} />} actions={openLink('bond', '关系与画像')} defaultOpen={false}>
            <div className="cw-stack-sm">
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                <span style={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                  {Math.round((d.relationship.closeness ?? 0.5) * 100)}%
                </span>
                <span style={{ fontSize: 13, color: 'var(--cw-ink-3)' }}>
                  亲密度 · {d.relationship.name || '你'}
                  {d.relationship.relation ? `（${d.relationship.relation}）` : ''}
                </span>
              </div>
              <div className="cw-bar-track">
                <div
                  className="cw-bar-fill"
                  style={{ width: `${Math.max(4, Math.min(100, Math.round((d.relationship.closeness ?? 0.5) * 100)))}%` }}
                />
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>
                提炼理解 {d.model.length} 条 · 关系备注 {d.relationship.notes.length} 条 · 已浮现回忆 {d.relationship.surfaced} 次
              </div>
            </div>
          </CollapsibleSection>
        </div>
      </div>
    </div>
  );
}
