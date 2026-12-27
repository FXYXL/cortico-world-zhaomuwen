import { useEffect, useId, useState } from 'react';
import { Activity, Clock3, History, MessageCircleHeart } from 'lucide-react';
import type { BondAnalytics, BondMilestone, BondRange, EmotionPoint, WebUiPanelContext } from '../../api/types';
import { toErrorMessage } from '../../api/client';
import { PaginationBar } from '../../components/PaginationBar';

const ranges: [BondRange, string][] = [['30d', '近 30 天'], ['90d', '近 90 天'], ['365d', '近 1 年'], ['all', '全部时光']];
const kindLabels: Record<BondMilestone['kind'], string> = {
  milestone: '纪念卡',
  episode: '高光回忆',
  outing: '漫游',
  dining: '小灶',
  secret: '彩蛋',
};

function EmotionChart({ points }: { points: EmotionPoint[] }) {
  const [hover, setHover] = useState<number>();
  const gradId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!points.length) return <div className="cw-empty">还没有温度记录。写下一篇手记，留下今天的心情吧。</div>;
  const start = Date.parse(points[0].date);
  const span = Date.parse(points[points.length - 1].date) - start;
  const x = (i: number) => span ? 48 + (Date.parse(points[i].date) - start) / span * 558 : 327;
  const y = (p: EmotionPoint) => 177 - p.score * 1.45;
  const line = points.map((p, i) => `${x(i)},${y(p)}`).join(' ');
  const best = points.reduce((a, b) => a.score >= b.score ? a : b);
  const worst = points.reduce((a, b) => a.score <= b.score ? a : b);
  const active = hover === undefined ? undefined : points[hover];
  let lastLabel = -100;
  return <div className="cw-bond-curve" onMouseLeave={() => setHover(undefined)}>
    <svg viewBox="0 0 650 216" role="group" aria-label="情绪温度变化">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--cw-accent)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--cw-accent)" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {[0, 25, 50, 75, 100].map(t => <g key={t} transform={`translate(0 ${177 - t * 1.45})`}>
        <text x="32" y="4" textAnchor="end">{t}</text>
        <path d="M40 0H620" stroke="var(--cw-axis)" strokeDasharray="3 5" />
      </g>)}
      <polygon points={`${x(0)},177 ${line} ${x(points.length - 1)},177`} fill={`url(#${gradId})`} />
      <polyline points={line} fill="none" stroke="var(--cw-accent)" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => {
        const left = i ? (x(i - 1) + x(i)) / 2 : 34;
        const right = i + 1 < points.length ? (x(i) + x(i + 1)) / 2 : 626;
        const show = i === points.length - 1 || (x(i) - lastLabel >= 94 && x(i) < 526);
        if (show) lastLabel = x(i);
        const marker = p.highlight === 'high' && p === best ? '✦ 高光' : p.highlight === 'low' && p === worst ? '低落' : '';
        return <g key={p.date} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)}
          onBlur={() => setHover(undefined)} onClick={() => setHover(i)} tabIndex={0}
          aria-label={`${p.date} ${p.mood} ${p.score} 分，${p.count} 条`}>
          <circle cx={x(i)} cy={y(p)} r={hover === i ? 6 : p.highlight ? 4 : 2.8}
            fill={p.highlight === 'low' ? 'var(--cw-plum)' : p.highlight ? 'var(--cw-accent)' : 'var(--cw-surface)'}
            stroke={p.highlight === 'low' ? 'var(--cw-plum)' : 'var(--cw-accent)'} strokeWidth="1.8" />
          {marker && <text x={x(i)} y={Math.max(18, y(p) - 11)} textAnchor="middle" fontWeight="600">{marker}</text>}
          {show && <text x={x(i)} y="204" textAnchor="middle">{span > 31536000000 ? p.date.slice(2) : p.label}</text>}
          <rect x={left} width={right - left} height="186" fill="transparent" />
        </g>;
      })}
    </svg>
    {active && <div className="cw-bond-tip" style={{ left: `clamp(90px, ${x(hover!) / 6.5}%, 100% - 90px)`, top: y(active) > 95 ? '6%' : '58%' }}>
      <strong>{active.date}</strong> · {active.count} 条<br />{active.mood}　{active.score} / 100
    </div>}
  </div>;
}

function TimelineItem({ item }: { item: BondMilestone }) {
  const [open, setOpen] = useState(false);
  const text = item.summary || '';
  const long = text.length > 96 || text.split('\n').length > 3;
  return (
    <article className={'is-' + item.tone}>
      <div className="cw-bond-tl-head">
        <small>{item.date}</small>
        <span className="cw-pill">{kindLabels[item.kind] ?? item.kind}</span>
      </div>
      <strong>{item.title}</strong>
      {text && (
        <div className="cw-bond-tl-summary">
          <div className={long && !open ? 'cw-bond-tl-clamp' : undefined}>{text}</div>
          {long && (
            <button type="button" className="cw-btn is-sm is-ghost cw-year-expand-btn" onClick={() => setOpen(v => !v)}>
              {open ? '收起' : '展开全文'}
            </button>
          )}
        </div>
      )}
    </article>
  );
}

function Charts({ data }: { data: BondAnalytics }) {
  const { activeHours, milestoneTimeline, sharedWords } = data;
  const peak = activeHours.reduce((a, b) => a.count >= b.count ? a : b);
  const [tlPage, setTlPage] = useState(1);
  const tlPageSize = 5;
  const safeTlPage = Math.min(tlPage, Math.max(1, Math.ceil(milestoneTimeline.length / tlPageSize)));
  const pagedTimeline = milestoneTimeline.slice((safeTlPage - 1) * tlPageSize, safeTlPage * tlPageSize);

  return <div className="cw-stack-sm">
    <div className="cw-grid-2">
      <section className="cw-card cw-stack-sm cw-bond-panel">
        <div className="cw-card-head" style={{ marginBottom: 0 }}>
          <h3 className="cw-card-title"><Activity size={15} /> 情绪温度</h3>
          <span className="cw-pill">{data.range === '30d' || data.range === '90d' ? '按日汇总' : '按周汇总'}</span>
        </div>
        <small>根据记忆、手记与心绪中的情感词估算，悬停节点查看明细。</small>
        <EmotionChart points={data.emotionCurve} />
      </section>

      <section className="cw-card cw-stack-sm cw-bond-panel">
        <div className="cw-card-head" style={{ marginBottom: 0 }}>
          <h3 className="cw-card-title"><Clock3 size={15} /> 陪伴时段分布</h3>
          {peak.count > 0 && <span className="cw-pill tone-accent">高峰 {String(peak.hour).padStart(2, '0')}:00–{String((peak.hour + 1) % 24).padStart(2, '0')}:00</span>}
        </div>
        <small>24 小时真实互动节拍，亮色柱代表最常在一起的时刻。</small>
        {peak.count ? <div className="cw-bond-hours">
          {activeHours.map(h => <div key={h.hour} title={`${h.hour} 时 · ${h.count} 次 · ${(100 * h.ratio).toFixed(1)}%`}>
            <i className={h.count === peak.count ? 'is-peak' : undefined}
              style={{ height: `${Math.max(h.count ? 6 : 0, h.count / peak.count * 88)}%` }} />
            <small>{h.hour % 3 === 0 ? String(h.hour).padStart(2, '0') : ''}</small>
          </div>)}
        </div> : <div className="cw-empty">有了互动，就能看见常相伴的时刻。</div>}
      </section>
    </div>

    <div className="cw-grid-2">
      <section className="cw-card cw-stack-sm cw-bond-panel">
        <div className="cw-card-head" style={{ marginBottom: 2 }}>
          <h3 className="cw-card-title"><History size={15} /> 关系大事记</h3>
          <span className="cw-pill">{milestoneTimeline.length} 条</span>
        </div>
        {!milestoneTimeline.length ? (
          <div className="cw-empty">等下一件值得珍藏的小事。</div>
        ) : (
          <>
            <div className="cw-bond-timeline">
              {pagedTimeline.map(item => <TimelineItem key={item.kind + item.id} item={item} />)}
            </div>
            {milestoneTimeline.length > tlPageSize && (
              <PaginationBar page={safeTlPage} pageSize={tlPageSize} totalItems={milestoneTimeline.length}
                onPageChange={setTlPage} unitLabel="条" />
            )}
          </>
        )}
      </section>

      <section className="cw-card cw-stack-sm cw-bond-panel">
        <div className="cw-card-head" style={{ marginBottom: 2 }}>
          <h3 className="cw-card-title"><MessageCircleHeart size={15} /> 共同回忆高频词</h3>
          <span className="cw-pill">{sharedWords.length} 词</span>
        </div>
        <small>从你们这段时间的共同记忆、手记与纪念卡片中自然浮现。</small>
        <div className="cw-bond-words">
          {sharedWords.map(({ word, count }, idx) => {
            const weight = sharedWords[0] ? count / sharedWords[0].count : 1;
            const tone = idx % 4 === 0 ? 'is-accent' : idx % 4 === 1 ? 'is-sage' : idx % 4 === 2 ? 'is-plum' : 'is-amber';
            return (
              <span key={word} className={`cw-bond-word ${tone}`} title={`出现 ${count} 次`}
                style={{ fontSize: `${(12.5 + 7.5 * Math.sqrt(weight)).toFixed(1)}px` }}>
                {word}
                <b>{count}</b>
              </span>
            );
          })}
          {!sharedWords.length && <div className="cw-empty">那些常常提起的词，会慢慢浮现在这里。</div>}
        </div>
      </section>
    </div>
  </div>;
}

export function BondCharts({ ctx }: { ctx: WebUiPanelContext }) {
  const [range, setRange] = useState<BondRange>('30d');
  const [data, setData] = useState<BondAnalytics>();
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setError('');
    ctx.invoke('bond_analytics', [{ range }]).then(result => {
      if (live && !ctx.signal.aborted) setData(result);
    }).catch(e => { if (live) setError(toErrorMessage(e)); });
    return () => { live = false; };
  }, [ctx, range]);
  return <div className="cw-stack-sm cw-bond">
    <div className="cw-chips">{ranges.map(([key, label]) =>
      <button key={key} type="button" className={`cw-chip${key === range ? ' is-active' : ''}`}
        onClick={() => setRange(key)} aria-pressed={key === range}>{label}</button>)}</div>
    {error ? <div className="cw-banner is-error" role="alert">{error}</div> : data?.range === range ? <Charts key={range} data={data} />
      : <div className="cw-empty">正在整理共同记忆…</div>}
  </div>;
}
