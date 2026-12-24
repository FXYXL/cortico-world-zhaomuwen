/**
 * 此刻总览模块：展示角色实时状态、精力心情、主动决策、今日日程与快捷入口。
 */
import {
  ArrowRight,
  BookOpen,
  Brain,
  CalendarClock,
  CalendarHeart,
  Compass,
  Heart,
  Home,
  LampDesk,
  Sparkles,
  StickyNote,
  Sun,
  UtensilsCrossed,
} from 'lucide-react';
import {
  MIND_META,
  collapseMindEvents,
  formatBytes,
  formatLocalClock,
  normalizeDisplayName,
} from '../../api/client';
import type { RoomSnapshot } from '../../api/types';
import type { ModuleRuntimeProps } from '../../shell/types';
import { getViewCache } from '../../utils/viewCache';
import { RoomPropSvg } from '../room/RoomPropCatalog';
import { RoomSceneSvg } from '../room/RoomSceneSvg';

const MINI_SPOT_POS: Record<string, { x: number; y: number }> = {
  desk: { x: 24, y: 74 },
  sofa: { x: 49, y: 76 },
  bed: { x: 76, y: 70 },
  window: { x: 35, y: 66 },
};

function RingGauge({
  value,
  label,
  color,
}: {
  value: number;
  label: string;
  color: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div
        className="cw-ring"
        style={{
          background: `conic-gradient(${color} 0 ${clamped}%, var(--cw-bg-subtle) ${clamped}% 100%)`,
        }}
      >
        <span className="cw-ring-val">{clamped}</span>
      </div>
      <div>
        <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>{label}</div>
        <div style={{ fontSize: 13.5, fontWeight: 600 }}>{clamped} / 100</div>
      </div>
    </div>
  );
}

export function NowView({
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
  const nearMilestones = (d.upcomingMilestones ?? []).filter((m) => m.daysLeft <= 3);

  return (
    <div className="cw-stack">
      {dashboardError && (
        <div className="cw-banner is-error">刷新时遇到一点问题：{dashboardError}</div>
      )}

      {nearMilestones.length > 0 && (
        <div className="cw-banner" style={{ alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <CalendarHeart size={15} />
            <span>
              {nearMilestones
                .slice(0, 3)
                .map((m) => `${m.label}（${m.daysLeft === 0 ? '就是今天' : `还有 ${m.daysLeft} 天`}）`)
                .join(' · ')}
            </span>
          </div>
          <button
            type="button"
            className="cw-btn is-sm is-primary"
            onClick={() => navigate('calendar', { subTab: 'wall' })}
          >
            打开纪念墙
          </button>
        </div>
      )}

      {/* 核心状态头卡 */}
      <section className="cw-card">
        <div className="cw-card-head">
          <h3 className="cw-card-title">
            <Sun size={14} /> 此刻状态
          </h3>
          <div className="cw-chips">
            {lifeNow?.dayTypeName && (
              <span className="cw-pill tone-accent">{lifeNow.dayTypeName}</span>
            )}
            <span className="cw-pill tone-ok">
              {lifeNow?.mood || d.now.moodLabel || (d.now.mood > 65 ? '心情不错' : d.now.mood < 40 ? '有点低落' : '平静')}
            </span>
            <span className="cw-pill tone-warn">在 {curSeg?.location || d.now.location || '房间里'}</span>
            {d.now.sleeping && <span className="cw-pill tone-violet">休息中</span>}
          </div>
        </div>

        <div className="cw-hero-row">
          <div style={{ minWidth: 'min(100%, 220px)', flex: 1 }}>
            <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: '0.02em', marginBottom: 4 }}>
              {name} · {curSeg ? curSeg.activity : d.now.sleeping ? '正在睡觉' : `正在${d.now.activity || '发呆'}`}
            </div>
            <div style={{ fontSize: 13.5, color: 'var(--cw-ink-2)' }}>
              {d.relationship.relation || '陪伴'}
              {d.relationship.daysTogether ? ` · 相伴第 ${d.relationship.daysTogether} 天` : ''}
              {' · '}
              {d.now.date} {d.now.weekday} {d.now.time}
            </div>
            {(outfit || curSeg?.scene || curSeg?.detail) && (
              <div className="cw-callout" style={{ marginTop: 10, padding: '8px 11px' }}>
                <div className="cw-chips cw-now-attire" style={{ marginBottom: curSeg?.detail ? 4 : 0 }}>
                  {curSeg && <span className="cw-pill">{curSeg.start}–{curSeg.end}</span>}
                  {outfit && <span className="cw-pill tone-accent" title={planned && planned !== outfit ? '原计划穿着 · ' + planned : undefined}>穿着 · {outfit}</span>}
                  {curSeg?.scene && <span className="cw-pill">场景 · {curSeg.scene}</span>}
                </div>
                {curSeg?.detail && <div style={{ fontSize: 12.5, color: 'var(--cw-ink-2)' }}>{curSeg.detail}</div>}
              </div>
            )}
            <div style={{ fontSize: 13, color: 'var(--cw-ink-3)', marginTop: 8 }}>
              {nextSeg
                ? `接下来：${nextSeg.start} ${nextSeg.activity}${nextSeg.location ? ` · ${nextSeg.location}` : ''}`
                : nextAgenda
                  ? `接下来：${nextAgenda.time} ${nextAgenda.title}${nextAgenda.place ? ` · ${nextAgenda.place}` : ''}`
                  : '今天余下的时间没有固定安排'}
              {' · '}
              {d.counts.unanswered > 0
                ? `还有 ${d.counts.unanswered} 个待回应的主动联系`
                : '暂无待回应的主动联系'}
            </div>
            {d.builtins?.outing === true && d.outingNow && (
              <button type="button" className="cw-btn is-sm is-ghost" style={{ marginTop: 6, marginRight: 6 }}
                onClick={() => navigate('outing', { subTab: 'city' })}>
                <Compass size={13} />
                {d.outingNow.isMarket ? `正在「${d.outingNow.placeName}」买菜` : `正在「${d.outingNow.placeName}」漫游`}
                {d.outingNow.spot ? ` · ${d.outingNow.spot}` : ''}
                {d.outingNow.companion ? ' · 同行中' : ''}
                · 去看看 <ArrowRight size={13} />
              </button>
            )}
            {d.builtins?.dining === true && d.diningNow && (() => {
              const info = d.diningNowDetail;
              const dishLabel = info?.dishes?.length
                ? (info.dishes.length > 1 ? `「${info.dishes[0]}」等 ${info.dishes.length} 道` : `「${info.dishes[0]}」`)
                : '';
              const label = d.diningNow === 'cooking'
                ? `厨房里正飘着香${dishLabel ? ' · ' + dishLabel : ''}`
                : d.diningNow === 'dining'
                  ? `饭菜上桌啦${dishLabel ? ' · ' + dishLabel : ''}`
                  : `她给你留了饭${info?.leftoversForOwner && info.leftoversForOwner > 1 ? `（${info.leftoversForOwner} 份）` : ''}`;
              return (
                <button type="button" className="cw-btn is-sm is-ghost" style={{ marginTop: 6 }}
                  onClick={() => navigate('dining', { subTab: d.diningNow === 'leftover' ? 'pantry' : 'table' })}>
                  <UtensilsCrossed size={13} />
                  {label} · 去朝暮小灶 <ArrowRight size={13} />
                </button>
              );
            })()}
          </div>

          <div className="cw-gauges">
            <RingGauge value={d.now.energy} label="精力" color="var(--cw-sage)" />
            <RingGauge value={d.now.mood} label="心情" color="var(--cw-amber)" />
          </div>
        </div>

        <div
          className="cw-stat-strip"
          style={{ marginTop: 18, background: 'var(--cw-surface-muted)' }}
        >
          <div className="cw-stat-item">
            <b>{d.counts.proactiveToday}</b>
            <span>/ {d.counts.proactiveCap || '不限'} 今日主动</span>
          </div>
          <div className="cw-stat-item">
            <b>{d.counts.musingToday}</b>
            <span>/ {d.counts.musingCap} 今日走神</span>
          </div>
          <div className="cw-stat-item">
            <b>{d.memory.records}</b>
            <span>条结构化记忆</span>
          </div>
          <div className="cw-stat-item">
            <b>{d.relationship.promises}</b>
            <span>个挂着的约定</span>
          </div>
          <div className="cw-stat-item">
            <b>{d.journal.length}</b>
            <span>篇生活手记</span>
          </div>
        </div>
      </section>

      {/* 迷你 2D 小房间实时橱窗（开启内置小房间且勾选「在此刻页展示」时显示） */}
      {d.builtins?.room && d.roomPreview && (() => {
        const rp = d.roomPreview;
        const roomSnap = getViewCache<RoomSnapshot>('room_snapshot');
        const unreadNotes = roomSnap?.stats.unreadCompanionNotesCount ?? d.roomUnreadNotesCount ?? 0;
        const isAway = rp.isAway ?? rp.spot === 'away';
        const fallbackPos = MINI_SPOT_POS[rp.spot] ?? { x: 49, y: 76 };
        const pos = !isAway
          ? { x: rp.spotX ?? fallbackPos.x, y: rp.spotY ?? fallbackPos.y, scale: rp.spotScale ?? 1 }
          : null;
        return (
          <section
            className="cw-card"
            style={{
              padding: 14,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: 16,
              alignItems: 'center',
            }}
          >
            <div
              role="button"
              tabIndex={0}
              onClick={() => navigate('room')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') navigate('room');
              }}
              title="点击推门进入 2D 小房间"
              style={{
                position: 'relative',
                width: '100%',
                aspectRatio: '16 / 9',
                borderRadius: 'var(--cw-radius-md)',
                overflow: 'hidden',
                border: '1px solid var(--cw-border)',
                cursor: 'pointer',
              }}
            >
              {rp.backgroundDataUrl ? (
                <img
                  src={rp.backgroundDataUrl}
                  alt="小房间底图"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                <RoomSceneSvg
                  theme={rp.theme}
                  layoutPreset={rp.layoutPreset}
                  phase={rp.phase}
                  weatherKind={rp.weatherKind}
                  lampOn={rp.lampOn}
                  frameDataUrl={rp.frameDataUrl}
                  compact
                />
              )}
              {(rp.props ?? []).map((prop) => (
                <div
                  key={prop.id}
                  style={{
                    position: 'absolute',
                    left: `${prop.x}%`,
                    top: `${prop.y}%`,
                    transform: `translate(-50%, -50%) scale(${prop.scale})`,
                    zIndex: Math.min(28, prop.zIndex),
                    pointerEvents: 'none',
                    filter: 'drop-shadow(0 3px 5px rgba(40, 28, 18, 0.24))',
                  }}
                >
                  {prop.builtinRef ? (
                    <RoomPropSvg propId={prop.builtinRef} size={36} />
                  ) : prop.imageDataUrl ? (
                    <img
                      src={prop.imageDataUrl}
                      alt={prop.label}
                      style={{ width: 38, height: 38, objectFit: 'contain', display: 'block' }}
                    />
                  ) : null}
                </div>
              ))}
              {pos && rp.spriteDataUrl ? (
                <img
                  src={rp.spriteDataUrl}
                  alt={name}
                  style={{
                    position: 'absolute',
                    left: `${pos.x}%`,
                    top: `${pos.y}%`,
                    transform: `translate(-50%, -78%) scale(${pos.scale})`,
                    width: '32%',
                    maxWidth: 112,
                    aspectRatio: '1 / 1',
                    objectFit: 'contain',
                    filter: 'drop-shadow(0 5px 8px rgba(40, 28, 18, 0.28))',
                    pointerEvents: 'none',
                  }}
                />
              ) : !pos ? (
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: '54%',
                    transform: 'translate(-50%, -50%) rotate(-2deg)',
                    padding: '6px 12px',
                    borderRadius: 8,
                    background: '#FFF8D6',
                    color: '#5C442B',
                    border: '1px solid #DFC484',
                    fontSize: 11.5,
                    fontWeight: 600,
                    boxShadow: '0 4px 12px rgba(40, 28, 16, 0.16)',
                  }}
                >
                  ✉️ 出门在外 · 留了张纸条
                </div>
              ) : null}
            </div>

            <div className="cw-stack-sm" style={{ gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h3 className="cw-card-title" style={{ margin: 0 }}>
                  <Home size={14} /> {name}的小房间
                  {unreadNotes > 0 && <span className="cw-pill tone-warn">新纸条 ×{unreadNotes}</span>}
                </h3>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span className="cw-pill">{rp.weatherText}</span>
                  <span className={`cw-pill${rp.lampOn ? ' tone-warn' : ''}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <LampDesk size={11} /> {rp.lampOn ? '暖灯亮着' : '自然光'}
                  </span>
                </div>
              </div>

              <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--cw-ink)' }}>
                {rp.statusText}
              </div>

              {rp.awayNote && (
                <div className="cw-callout" style={{ padding: '7px 10px', fontSize: 12.5 }}>
                  {rp.awayNote}
                </div>
              )}

              {rp.latestNoteText && (
                <div
                  style={{
                    padding: '7px 10px',
                    borderRadius: 'var(--cw-radius-sm)',
                    background: 'var(--cw-surface-muted)',
                    border: '1px solid var(--cw-border)',
                    fontSize: 12.5,
                    color: 'var(--cw-ink-2)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 6,
                  }}
                >
                  <StickyNote size={13} style={{ flexShrink: 0, marginTop: 2, color: 'var(--cw-accent)' }} />
                  <span>
                    <b>{rp.latestNoteBy === 'companion' ? name : '你'}留的纸条：</b>
                    {rp.latestNoteText}
                  </span>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                <button
                  type="button"
                  className="cw-btn is-sm is-primary"
                  onClick={() => navigate('room')}
                >
                  推门看看 <ArrowRight size={13} />
                </button>
                {d.builtins.wardrobe && (
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    onClick={() => navigate('wardrobe')}
                  >
                    衣柜与 Q 版贴纸
                  </button>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      {/* 双栏速览：记忆库与关系 */}
      <div className="cw-grid-2">
        <section className="cw-card cw-stack-sm">
          <div className="cw-card-head" style={{ marginBottom: 4 }}>
            <h3 className="cw-card-title">
              <Sparkles size={14} /> 记忆库速览
            </h3>
            <button
              type="button"
              className="cw-btn is-ghost is-sm"
              onClick={() => navigate('memory')}
            >
              进入记忆库 <ArrowRight size={13} />
            </button>
          </div>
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
        </section>

        <section className="cw-card cw-stack-sm">
          <div className="cw-card-head" style={{ marginBottom: 4 }}>
            <h3 className="cw-card-title">
              <Heart size={14} /> 关系与温度
            </h3>
            <button
              type="button"
              className="cw-btn is-ghost is-sm"
              onClick={() => navigate('bond')}
            >
              关系与画像 <ArrowRight size={13} />
            </button>
          </div>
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
          {latestJournal && (
            <div
              className="cw-callout"
              style={{ marginTop: 4, cursor: 'pointer' }}
              onClick={() => navigate('journal')}
            >
              <span className="cw-callout-label">
                最近一则手记 · {latestJournal.kind}
                {(() => {
                  const dt = latestJournal.ts ? new Date(latestJournal.ts) : null;
                  if (!dt || !Number.isFinite(dt.getTime())) return '';
                  const m = String(dt.getMonth() + 1).padStart(2, '0');
                  const day = String(dt.getDate()).padStart(2, '0');
                  return ` · ${dt.getFullYear()}-${m}-${day}`;
                })()}
              </span>
              {latestJournal.text}
            </div>
          )}
        </section>
      </div>

      {/* 主动联系决策 */}
      <section className="cw-card">
        <div className="cw-card-head">
          <h3 className="cw-card-title">
            <Brain size={14} /> 最近一次主动联系决策
          </h3>
          {d.decision && (
            <span
              className={`cw-pill ${
                d.decision.code === 'send' || d.decision.score >= d.decision.threshold
                  ? 'tone-ok'
                  : 'tone-danger'
              }`}
            >
              {d.decision.code === 'send' || d.decision.score >= d.decision.threshold ? '决定开口' : '暂缓开口'}
            </span>
          )}
        </div>
        {!d.decision ? (
          <div className="cw-empty" style={{ padding: '26px 16px' }}>
            还没有最近一次主动决策；等她下一次评估，或在「心理轨迹」里看候选念头。
          </div>
        ) : (
          <div className="cw-stack-sm">
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 28, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--cw-accent)' }}>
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
      </section>

      {/* 今日日程与最新心理动态 */}
      <div className="cw-grid-2">
        <section className="cw-card">
          <div className="cw-card-head">
            <h3 className="cw-card-title">
              <CalendarClock size={14} /> 今日安排
            </h3>
            <button
              type="button"
              className="cw-btn is-ghost is-sm"
              onClick={() => navigate('schedule')}
            >
              进入日程 <ArrowRight size={13} />
            </button>
          </div>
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
                      opacity: isPast && !isCurrent ? 0.68 : 1,
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: 12.5, fontVariantNumeric: 'tabular-nums', color: 'var(--cw-accent)' }}>
                      {item.start}–{item.end}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{item.activity}</span>
                        {isCurrent && <span className="cw-pill tone-accent">进行中</span>}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--cw-ink-3)', marginTop: 2 }}>
                        {item.location ? `地点：${item.location}` : ''}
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
                      opacity: isPast ? 0.72 : 1,
                    }}
                  >
                    <div style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: 'var(--cw-accent)' }}>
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
        </section>

        <section className="cw-card">
          <div className="cw-card-head">
            <h3 className="cw-card-title">
              <BookOpen size={14} /> 今日心理片段
            </h3>
            <button
              type="button"
              className="cw-btn is-ghost is-sm"
              onClick={() => navigate('mind')}
            >
              全部轨迹 <ArrowRight size={13} />
            </button>
          </div>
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
        </section>
      </div>
    </div>
  );
}
