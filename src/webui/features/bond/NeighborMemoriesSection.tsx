import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CalendarDays, Camera, Check, Compass, Info, Mail, Package, Repeat, Sparkles, Users, Utensils } from 'lucide-react';
import type {
  NeighborhoodMemoriesQuery, NeighborhoodMemoriesResult, NeighborMemoryHighlight, NeighborMemoryRange, NeighborMemorySummary,
} from '../../../neighborhood/shared-types';
import { toErrorMessage } from '../../api/client';
import type { WebUiPanelContext } from '../../api/types';
import { CollapsibleSection } from '../../components/CollapsibleSection';
import { RebookPlanModal } from '../neighborhood/RebookPlanModal';

const BOND_RANGES: ReadonlyArray<[NeighborMemoryRange, string]> = [
  ['30d', '近 30 天'],
  ['90d', '近 90 天'],
  ['365d', '近 1 年'],
  ['all', '全部时光'],
];

const KIND_LABELS: Record<NeighborMemoryHighlight['kind'], string> = {
  meal: '聚餐',
  trip: '同游',
  mail: '红邮筒',
  plan: '约会',
  fridge: '共享格',
  photo: '合影',
};

function formatSummaryLine(s: NeighborMemorySummary): string {
  const parts: string[] = [];
  if (s.sharedMeals > 0) parts.push(`一起吃过 ${s.sharedMeals} 顿饭`);
  if (s.sharedTrips > 0) {
    parts.push(s.commonSpots > 0 ? `同游 ${s.sharedTrips} 次（共同走过 ${s.commonSpots} 处角落）` : `同游 ${s.sharedTrips} 次`);
  }
  const letters = s.sentLetters + s.receivedLetters;
  if (letters > 0) parts.push(`互寄了 ${letters} 封信`);
  if (s.fridgeTransfers > 0) parts.push(`互赠了 ${s.fridgeTransfers} 次食材`);
  if (s.verifiedGroupPhotos > 0) parts.push(`留存 ${s.verifiedGroupPhotos} 张现存同框拍立得`);
  if (s.deletedGroupPhotos && s.deletedGroupPhotos > 0) parts.push(`另有 ${s.deletedGroupPhotos} 张曾拍合影（原图已删）`);
  if (!parts.length) return '这段时间还没有可核验的共同回忆记录，去客厅打个招呼或约一顿饭吧。';
  return `在 ${s.activeDays} 个不同的日子里留下了共同记录：${parts.join('，')}。`;
}

function ActivityHeatStrip({ dailyCounts }: { dailyCounts: NeighborMemorySummary['dailyCounts'] }) {
  const recent = dailyCounts.slice(-28);
  if (!recent.length) return null;
  const peak = Math.max(1, ...recent.map(d => d.count));
  return <div className="cw-nb-mem-heat" role="group" aria-label="近期共同活动分布">
    {recent.map(d => {
      const level = d.count >= peak && d.count >= 3 ? 3 : d.count >= 2 ? 2 : 1;
      return <span
        key={d.date}
        className={`cw-nb-mem-dot is-lvl-${level}`}
        title={`${d.date} · ${d.count} 件共同记录`}
      />;
    })}
  </div>;
}

function PeerMemoryCard({ summary, onRebook, onOpenRecord }: {
  summary: NeighborMemorySummary;
  onRebook?(kind: 'dining' | 'outing', activityId: string): void;
  onOpenRecord?(kind: 'dining' | 'outing', activityId: string): void;
}) {
  const latest = summary.highlights[0];
  return <article className="cw-nb-mem-card cw-stack-sm">
    <div className="cw-nb-between">
      <div className="cw-chips">
        <strong>{summary.displayName}</strong>
        {summary.unbound && <span className="cw-pill">已解绑</span>}
        <span className="cw-pill tone-accent"><CalendarDays size={11} /> 共同活跃 {summary.activeDays} 天</span>
      </div>
      {latest && <small>最近回忆：{latest.date} · {latest.title}</small>}
    </div>
    <p className="cw-nb-mem-desc">{formatSummaryLine(summary)}</p>
    <div className="cw-chips">
      <span className="cw-pill"><Utensils size={11} /> 共同参与聚餐 {summary.sharedMeals}</span>
      <span className="cw-pill"><Compass size={11} /> 同游 {summary.sharedTrips} · 同访角落 {summary.commonSpots}</span>
      <span className="cw-pill"><Mail size={11} /> 寄 {summary.sentLetters} / 收 {summary.receivedLetters}</span>
      {summary.completedPlans > 0 && <span className="cw-pill"><Sparkles size={11} /> 如约完成 {summary.completedPlans}</span>}
      {summary.fridgeTransfers > 0 && <span className="cw-pill"><Package size={11} /> 成功互赠食材 {summary.fridgeTransfers}</span>}
      {summary.verifiedGroupPhotos > 0 && <span className="cw-pill"><Camera size={11} /> 现存合影 {summary.verifiedGroupPhotos}</span>}
      {summary.deletedGroupPhotos ? <span className="cw-pill">原图已删合影 {summary.deletedGroupPhotos}</span> : null}
    </div>
    <ActivityHeatStrip dailyCounts={summary.dailyCounts} />
    {summary.highlights.length > 0 && (
      <details className="cw-bond-notes-fold">
        <summary>查看这段时光的共同高光（{summary.highlights.length} 条，不含私信正文）</summary>
        <div className="cw-stack-sm" style={{ marginTop: 8 }}>
          {summary.highlights.map(item => (
            <div key={`${item.kind}:${item.sourceId}`} className="cw-nb-mem-hl">
              <span className="cw-pill">{item.date}</span>
              <span className="cw-pill tone-accent">{KIND_LABELS[item.kind]}</span>
              <span>{item.title}{item.subtitle ? ` · ${item.subtitle}` : ''}</span>
              {(onOpenRecord || onRebook) && (item.kind === 'meal' || item.kind === 'trip') && (
                <span className="cw-chips" style={{ marginLeft: 'auto', gap: 4 }}>
                  {onOpenRecord && (
                    <button
                      type="button"
                      className="cw-btn is-sm is-ghost"
                      style={{ padding: '1px 7px' }}
                      onClick={() => onOpenRecord(item.kind === 'meal' ? 'dining' : 'outing', item.sourceId)}
                    >
                      查看原记录
                    </button>
                  )}
                  {onRebook && (
                    <button
                      type="button"
                      className="cw-btn is-sm is-ghost"
                      style={{ padding: '1px 7px' }}
                      onClick={() => onRebook(item.kind === 'meal' ? 'dining' : 'outing', item.sourceId)}
                    >
                      <Repeat size={11} />再约一次
                    </button>
                  )}
                </span>
              )}
            </div>
          ))}
        </div>
      </details>
    )}
  </article>;
}

export function NeighborMemoriesSection({
  ctx,
  neighborhoodEnabled,
  mode,
  petName,
  from,
  to,
  navigate,
  initialResult,
  defaultOpen = false,
  includeInExport,
  onToggleIncludeInExport,
  includeInInvite,
  onToggleIncludeInInvite,
  onLoaded,
}: {
  ctx: WebUiPanelContext;
  neighborhoodEnabled: boolean;
  mode: 'bond' | 'yearbook';
  petName?: string;
  from?: string;
  to?: string;
  navigate?: (moduleId: string, options?: { subTab?: string; targetId?: string }) => void;
  initialResult?: NeighborhoodMemoriesResult;
  defaultOpen?: boolean;
  includeInExport?: boolean;
  onToggleIncludeInExport?: (next: boolean) => void;
  includeInInvite?: boolean;
  onToggleIncludeInInvite?: (next: boolean) => void;
  onLoaded?: (result: NeighborhoodMemoriesResult) => void;
}) {
  const displayPet = petName?.trim() || '她';
  const [range, setRange] = useState<NeighborMemoryRange>('30d');
  const [hasOpened, setHasOpened] = useState<boolean>(defaultOpen);
  const [resultsByKey, setResultsByKey] = useState<Record<string, NeighborhoodMemoriesResult>>({});
  const [loadingKey, setLoadingKey] = useState<string>('');
  const [errorByKey, setErrorByKey] = useState<Record<string, string>>({});
  const [rebookTarget, setRebookTarget] = useState<{ kind: 'dining' | 'outing'; activityId: string } | null>(null);

  // 羁绊页直接传 range 由实例服务端按本机时区计算日期范围；年鉴传明确的起止日。
  const query = useMemo<NeighborhoodMemoriesQuery>(() => {
    if (mode === 'yearbook') return { from, to };
    return { range };
  }, [mode, from, to, range]);
  const queryKey = JSON.stringify(query);
  const result = initialResult ?? resultsByKey[queryKey];
  const loading = loadingKey === queryKey;
  const error = errorByKey[queryKey] ?? '';

  useEffect(() => {
    // 折叠态首次未展开绝不发起同步读盘请求，单宠关闭态零请求。
    if (!neighborhoodEnabled || !hasOpened || initialResult) return;
    let alive = true;
    setLoadingKey(queryKey);
    setErrorByKey(prev => {
      if (!prev[queryKey]) return prev;
      const next = { ...prev };
      delete next[queryKey];
      return next;
    });
    ctx.invoke<NeighborhoodMemoriesResult>('neighborhood_memories', [query])
      .then(res => {
        if (alive && !ctx.signal.aborted) {
          setResultsByKey(prev => ({ ...prev, [queryKey]: res }));
          onLoaded?.(res);
        }
      })
      .catch(err => {
        if (alive && !ctx.signal.aborted) {
          setErrorByKey(prev => ({ ...prev, [queryKey]: toErrorMessage(err) }));
        }
      })
      .finally(() => {
        if (alive && !ctx.signal.aborted) {
          setLoadingKey(cur => (cur === queryKey ? '' : cur));
        }
      });
    return () => { alive = false; };
  }, [ctx, neighborhoodEnabled, hasOpened, queryKey, query, initialResult]);

  // 单宠关闭态严格零渲染、零占位、零请求。
  if (!neighborhoodEnabled) return null;

  const summaries = result?.summaries ?? [];
  const totalEvidencePeers = summaries.filter(s => s.activeDays > 0).length;

  return (
    <CollapsibleSection
      title={mode === 'yearbook' ? '朝暮邻里 · 同期共同回忆' : '朝暮邻里 · 共同回忆档案'}
      icon={<Users size={15} />}
      count={summaries.length || undefined}
      defaultOpen={defaultOpen}
      onToggle={next => { if (next) setHasOpened(true); }}
      actions={mode === 'bond' && navigate ? (
        <button type="button" className="cw-btn is-sm is-ghost" onClick={() => navigate('neighborhood')}>
          前往朝暮邻里 <ArrowRight size={13} />
        </button>
      ) : undefined}
    >
      <div className="cw-stack-sm">
        {mode === 'bond' ? (
          <div className="cw-nb-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div className="cw-chips">
              {BOND_RANGES.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`cw-chip${range === key ? ' is-active' : ''}`}
                  onClick={() => setRange(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <small>仅汇总本机可核验的稳定伙伴证据，不设主观亲密分。</small>
          </div>
        ) : (
          <div className="cw-callout cw-stack-sm" style={{ marginTop: 0 }}>
            <div>
              统计范围：{from || '起始'} 至 {to || '今'}（仅汇总本机可核验的共同回忆摘要，不含私信原文）。默认保持单宠年鉴纯净，你可自由选择是否把这段邻里共同回忆加入导出或发给{displayPet}的年度回信邀请。
            </div>
            {(onToggleIncludeInExport || onToggleIncludeInInvite) && (
              <div className="cw-chips" style={{ gap: 8 }}>
                {onToggleIncludeInExport && (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={includeInExport === true}
                    className={`cw-year-toggle${includeInExport === true ? ' is-checked' : ''}`}
                    onClick={() => onToggleIncludeInExport(!(includeInExport === true))}
                  >
                    <span className="cw-year-toggle-box" aria-hidden="true">
                      {includeInExport === true && <Check size={11} strokeWidth={3} />}
                    </span>
                    <span>导出年鉴（HTML / Markdown）时纳入同期邻里回忆</span>
                  </button>
                )}
                {onToggleIncludeInInvite && (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={includeInInvite === true}
                    className={`cw-year-toggle${includeInInvite === true ? ' is-checked' : ''}`}
                    onClick={() => onToggleIncludeInInvite(!(includeInInvite === true))}
                  >
                    <span className="cw-year-toggle-box" aria-hidden="true">
                      {includeInInvite === true && <Check size={11} strokeWidth={3} />}
                    </span>
                    <span>邀请{displayPet}写年度回信时附带同期邻里回忆</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {error && <div className="cw-banner is-error">{error}</div>}
        {loading && !result ? (
          <div className="cw-empty">正在整理本机朝暮邻里共同回忆…</div>
        ) : error && !result ? null : !summaries.length ? (
          <div className="cw-empty">还没有绑定邻里伙伴，绑定后你们一起下厨、同游与通信的记忆会在这里汇合。</div>
        ) : (
          <>
            {totalEvidencePeers === 0 && (
              <small>当前时间范围内暂无新增共同活动记录，可切换更长时间跨度查看。</small>
            )}
            <div className="cw-nb-mem-grid">
              {summaries.map(s => (
                <PeerMemoryCard
                  key={s.peerId}
                  summary={s}
                  onOpenRecord={mode === 'bond' && navigate ? (kind, activityId) => {
                    if (kind === 'dining') navigate('dining', { subTab: 'meals', targetId: `nb-meal-${activityId}` });
                    else navigate('outing', { subTab: 'trips', targetId: `nb-trip-${activityId}` });
                  } : undefined}
                  onRebook={mode === 'bond' ? (kind, activityId) => setRebookTarget({ kind, activityId }) : undefined}
                />
              ))}
            </div>
          </>
        )}

        {rebookTarget && (
          <RebookPlanModal
            key={`${rebookTarget.kind}:${rebookTarget.activityId}`}
            ctx={ctx}
            kind={rebookTarget.kind}
            activityId={rebookTarget.activityId}
            onClose={() => setRebookTarget(null)}
            onOpenPlans={navigate ? () => navigate('neighborhood', { subTab: 'living' }) : undefined}
          />
        )}

        {result?.coverage && (
          <details className="cw-bond-notes-fold">
            <summary><Info size={13} /> 数据留存与统计范围说明{result.coverage.partial ? '（局部留存）' : ''}</summary>
            <div className="cw-stack-sm" style={{ marginTop: 6 }}>
              {result.coverage.reasons.map((r, i) => <small key={i}>· {r}</small>)}
            </div>
          </details>
        )}
      </div>
    </CollapsibleSection>
  );
}
