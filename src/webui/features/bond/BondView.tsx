/**
 * 关系与画像模块：关系档案头卡、情感与互动图谱、纪念墙、用户模型与人物/信念/规矩维度表。
 * 所有长列表分区均支持独立折叠、搜索与分页，避免撑爆页面。
 */
import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  CalendarHeart,
  Check,
  ChevronDown,
  ChevronRight,
  Heart,
  Pencil,
  Search,
  ShieldCheck,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { KIND_META, formatLocalDayKey, toErrorMessage } from '../../api/client';
import type { MemoryKind, MemoryRecordItem, MemoryRecordsResponse } from '../../api/types';
import { CollapsibleSection } from '../../components/CollapsibleSection';
import { PaginationBar } from '../../components/PaginationBar';
import type { ModuleRuntimeProps } from '../../shell/types';
import { MilestoneWall } from '../calendar/MilestoneWall';
import { BondCharts } from './BondCharts';
import { NeighborMemoriesSection } from './NeighborMemoriesSection';
import './bond.css';

const MODEL_KIND_LABELS: Record<string, string> = {
  fact: '稳定事实',
  preference: '长期偏好',
  habit: '日常习惯',
  boundary: '相处边界',
  hypothesis: '待验证推测',
  trait: '性格特征',
  goal: '心愿目标',
  relationship: '关系认知',
};

type PortraitTab = 'all' | 'person' | 'self' | 'rule';
type ModelFilter = 'all' | 'stable' | 'hypothesis';

export function BondView(props: ModuleRuntimeProps) {
  return <Portrait {...props} />;
}

function Portrait({ ctx, dashboard, loadingDashboard, navigate, refreshDashboard, petDisplayName }: ModuleRuntimeProps) {
  const [expandedEvidence, setExpandedEvidence] = useState<Record<string, boolean>>({});
  const [modelQuery, setModelQuery] = useState('');
  const [modelFilter, setModelFilter] = useState<ModelFilter>('all');
  const [modelPage, setModelPage] = useState(1);

  const [portraitTab, setPortraitTab] = useState<PortraitTab>('all');
  const [portraitQuery, setPortraitQuery] = useState('');
  const [portraitPage, setPortraitPage] = useState(1);
  const [portraitRows, setPortraitRows] = useState<MemoryRecordItem[]>([]);
  const [portraitLoading, setPortraitLoading] = useState<boolean>(false);
  const [portraitError, setPortraitError] = useState<string>('');

  const [editingProfile, setEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftRelation, setDraftRelation] = useState('');
  const [draftBirthday, setDraftBirthday] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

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

  const filteredModel = useMemo(() => {
    const list = dashboard?.model ?? [];
    const q = modelQuery.trim().toLowerCase();
    return list.filter((item) => {
      const isHypo = item.kind === 'hypothesis' || item.kind === '推测';
      if (modelFilter === 'hypothesis' && !isHypo) return false;
      if (modelFilter === 'stable' && isHypo) return false;
      if (q) {
        const hay = `${item.text} ${item.kind} ${item.evidenceRecords.map(e => e.text).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dashboard?.model, modelFilter, modelQuery]);

  const filteredPortrait = useMemo(() => {
    const q = portraitQuery.trim().toLowerCase();
    return portraitRows.filter((row) => {
      if (portraitTab !== 'all' && row.kind !== portraitTab) return false;
      if (q) {
        const topic = typeof row.details?.topic === 'string' ? row.details.topic : '';
        if (!`${row.text} ${topic} ${row.date}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [portraitRows, portraitTab, portraitQuery]);

  const portraitCounts = useMemo(() => {
    const counts: Record<MemoryKind, number> = {
      person: 0, self: 0, rule: 0, episode: 0, fact: 0, thread: 0,
    };
    for (const row of portraitRows) {
      counts[row.kind] = (counts[row.kind] || 0) + 1;
    }
    return counts;
  }, [portraitRows]);

  useEffect(() => { setModelPage(1); }, [modelFilter, modelQuery]);
  useEffect(() => { setPortraitPage(1); }, [portraitTab, portraitQuery]);

  if (!dashboard) {
    return <div className="cw-empty">{loadingDashboard ? '正在加载关系档案…' : '暂无关系数据。'}</div>;
  }

  const rel = dashboard.relationship;
  const closenessPct = Math.max(0, Math.min(100, Math.round((rel.closeness ?? 0.5) * 100)));
  const modelPageSize = 6;
  const safeModelPage = Math.min(modelPage, Math.max(1, Math.ceil(filteredModel.length / modelPageSize)));
  const pagedModel = filteredModel.slice((safeModelPage - 1) * modelPageSize, safeModelPage * modelPageSize);

  const portraitPageSize = 10;
  const safePortraitPage = Math.min(portraitPage, Math.max(1, Math.ceil(filteredPortrait.length / portraitPageSize)));
  const pagedPortrait = filteredPortrait.slice((safePortraitPage - 1) * portraitPageSize, safePortraitPage * portraitPageSize);

  const allPagedExpanded = pagedModel.length > 0
    && pagedModel.every((item) => item.evidenceRecords.length === 0 || expandedEvidence[item.key] === true);

  const toggleAllPagedEvidence = () => {
    setExpandedEvidence((prev) => {
      const next = { ...prev };
      for (const item of pagedModel) {
        next[item.key] = !allPagedExpanded;
      }
      return next;
    });
  };

  const openProfileEditor = () => {
    const p = dashboard.profile;
    setDraftName(p?.name ?? rel.name ?? '');
    setDraftRelation(p?.relation ?? rel.relation ?? '');
    setDraftBirthday(p?.birthday ?? rel.birthday ?? '');
    setProfileFeedback(null);
    setEditingProfile(true);
  };

  const saveProfile = async () => {
    const birthday = draftBirthday.trim();
    if (birthday && !/^(?:\d{4}-)?(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(birthday)) {
      setProfileFeedback({ tone: 'err', text: '生日格式请填写 MM-DD 或 YYYY-MM-DD（例如 05-20 或 1998-05-20）。' });
      return;
    }
    setProfileSaving(true);
    setProfileFeedback(null);
    try {
      await ctx.invoke('bond_profile_save', [{
        name: draftName.trim(),
        relation: draftRelation.trim(),
        birthday,
      }]);
      await refreshDashboard();
      setEditingProfile(false);
      setProfileFeedback({ tone: 'ok', text: '关系档案已保存，称呼与生日已同步生效。' });
    } catch (err) {
      setProfileFeedback({ tone: 'err', text: toErrorMessage(err) });
    } finally {
      setProfileSaving(false);
    }
  };

  return (
    <div className="cw-stack cw-bond-page">
      {/* 关系档案总卡 */}
      <section className="cw-card cw-stack-sm cw-bond-hero">
        <div className="cw-card-head" style={{ marginBottom: 4 }}>
          <h3 className="cw-card-title">
            <Heart size={15} /> 关系档案
            {rel.daysTogether && <span className="cw-pill tone-accent">相伴第 {rel.daysTogether} 天</span>}
          </h3>
          <div className="cw-chips" style={{ gap: 6 }}>
            <button
              type="button"
              className="cw-btn is-sm is-ghost"
              onClick={() => (editingProfile ? setEditingProfile(false) : openProfileEditor())}
            >
              {editingProfile ? <><X size={13} /> 收起编辑</> : <><Pencil size={13} /> 编辑称呼/生日</>}
            </button>
            <button
              type="button"
              className="cw-btn is-sm is-ghost"
              onClick={() => navigate('calendar', { subTab: 'yearbook' })}
            >
              <BookOpen size={13} /> 翻看时光年鉴 <ArrowRight size={13} />
            </button>
          </div>
        </div>

        <div className="cw-bond-hero-grid">
          <div className="cw-bond-closeness">
            <div className="cw-bond-ring" style={{
              background: `conic-gradient(var(--cw-accent) 0 ${closenessPct}%, var(--cw-bg-subtle) ${closenessPct}% 100%)`,
            }}>
              <div className="cw-bond-ring-inner">
                <b>{closenessPct}%</b>
                <span>亲密度</span>
              </div>
            </div>
            <div className="cw-stack-sm" style={{ gap: 6, flex: 1, minWidth: 150 }}>
              <div style={{ fontSize: 15.5, fontWeight: 600, color: 'var(--cw-ink)' }}>
                {rel.name || '你'} · {rel.relation || '陪伴'}
              </div>
              <div className="cw-bar-track">
                <div className="cw-bar-fill" style={{ width: `${Math.max(4, closenessPct)}%` }} />
              </div>
              <div className="cw-chips" style={{ gap: 6 }}>
                <span className="cw-pill">称呼 · {rel.name || '未记录'}</span>
                <span className="cw-pill">生日 · {rel.birthday || '未记录'}</span>
              </div>
            </div>
          </div>

          <div className="cw-bond-kpi-grid">
            <div className="cw-bond-kpi">
              <b>{rel.memories}</b>
              <span>条共同记忆</span>
            </div>
            <div className="cw-bond-kpi">
              <b>{rel.promises}</b>
              <span>个未完约定</span>
            </div>
            <div className="cw-bond-kpi">
              <b>{rel.surfaced}</b>
              <span>次回忆浮现</span>
            </div>
            <div className="cw-bond-kpi">
              <b>{dashboard.model.length}</b>
              <span>条提炼理解</span>
            </div>
          </div>
        </div>

        {editingProfile && (
          <div className="cw-bond-profile-editor">
            <div className="cw-bond-profile-grid">
              <label className="cw-bond-field">
                <span>她对你的称呼</span>
                <input
                  type="text"
                  className="cw-input"
                  maxLength={32}
                  placeholder="如：阿温、小舟、主人"
                  value={draftName}
                  disabled={profileSaving}
                  onChange={(e) => setDraftName(e.target.value)}
                />
              </label>
              <label className="cw-bond-field">
                <span>关系称谓</span>
                <input
                  type="text"
                  className="cw-input"
                  maxLength={24}
                  placeholder="如：陪伴、恋人、好朋友"
                  value={draftRelation}
                  disabled={profileSaving}
                  onChange={(e) => setDraftRelation(e.target.value)}
                />
              </label>
              <label className="cw-bond-field">
                <span>你的生日</span>
                <input
                  type="text"
                  className="cw-input"
                  maxLength={16}
                  placeholder="MM-DD 或 YYYY-MM-DD"
                  value={draftBirthday}
                  disabled={profileSaving}
                  onChange={(e) => setDraftBirthday(e.target.value)}
                />
              </label>
            </div>
            <div className="cw-bond-profile-actions">
              <small>保存后会写入本机主关系卡，提醒、庆生与互动点名都会自动识别这个称呼。</small>
              <div className="cw-chips" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="cw-btn is-sm is-ghost"
                  disabled={profileSaving}
                  onClick={() => setEditingProfile(false)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="cw-btn is-sm is-primary"
                  disabled={profileSaving}
                  onClick={() => { void saveProfile(); }}
                >
                  <Check size={13} /> {profileSaving ? '保存中…' : '保存档案'}
                </button>
              </div>
            </div>
          </div>
        )}

        {profileFeedback && (
          <div className={`cw-callout ${profileFeedback.tone === 'err' ? 'tone-danger' : 'tone-ok'}`} style={{ marginTop: 0 }}>
            {profileFeedback.text}
          </div>
        )}

        {rel.notes.length > 0 && (
          <details className="cw-bond-notes-fold" open={rel.notes.length <= 3}>
            <summary><Sparkles size={13} /> 关系备注（{rel.notes.length} 条）</summary>
            <div className="cw-bond-notes-list">
              {rel.notes.map((note, idx) => (
                <div key={idx} className="cw-callout" style={{ marginTop: 0 }}>
                  {note}
                </div>
              ))}
            </div>
          </details>
        )}
      </section>

      {/* 情感脉络与互动图谱（可折叠） */}
      <CollapsibleSection title="情感脉络与互动图谱" icon={<Activity size={15} />} defaultOpen>
        <BondCharts ctx={ctx} />
      </CollapsibleSection>

      {/* 朝暮邻里 · 共同回忆档案（单宠关闭态零渲染、零请求） */}
      <NeighborMemoriesSection
        ctx={ctx}
        neighborhoodEnabled={dashboard.builtins?.neighborhood === true}
        mode="bond"
        navigate={navigate}
      />

      {/* 我们的纪念墙（可折叠，默认收起避免重复撑长） */}
      <CollapsibleSection
        title="我们的纪念墙"
        icon={<CalendarHeart size={15} />}
        defaultOpen={false}
        actions={
          <button type="button" className="cw-btn is-sm is-ghost" onClick={() => navigate('calendar', { subTab: 'wall' })}>
            打开完整纪念墙 <ArrowRight size={13} />
          </button>
        }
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

      {/* 她对你的理解（用户模型：可折叠 + 搜索 + 分页 + 依据原文默认折叠） */}
      <CollapsibleSection
        title="她对你的理解（用户模型）"
        icon={<UserRound size={15} />}
        count={dashboard.model.length}
        defaultOpen={false}
        actions={
          pagedModel.length > 0 ? (
            <button type="button" className="cw-btn is-ghost is-sm" onClick={toggleAllPagedEvidence}>
              {allPagedExpanded ? '折叠本页依据' : '展开本页依据'}
            </button>
          ) : undefined
        }
      >
        <div className="cw-stack-sm">
          {dashboard.model.length > 0 && (
            <div className="cw-bond-toolbar">
              <div className="cw-search-wrap" style={{ flex: 1, minWidth: 240 }}>
                <span className="cw-search-icon"><Search size={14} /></span>
                <input
                  type="search"
                  className="cw-input has-icon"
                  placeholder="搜索她对你的理解或依据原文…"
                  value={modelQuery}
                  onChange={(e) => setModelQuery(e.target.value)}
                />
              </div>
              <div className="cw-chips">
                {([
                  ['all', '全部'],
                  ['stable', '稳定印象'],
                  ['hypothesis', '推测'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`cw-chip${modelFilter === key ? ' is-active' : ''}`}
                    onClick={() => setModelFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {dashboard.model.length === 0 ? (
            <div className="cw-empty" style={{ padding: '26px 16px' }}>
              记忆还不够多，暂时还没有归纳出用户模型条目。
            </div>
          ) : filteredModel.length === 0 ? (
            <div className="cw-empty" style={{ padding: '24px 16px' }}>
              当前筛选条件下没有找到对应理解条目。
            </div>
          ) : (
            <>
              <div className="cw-bond-model-grid">
                {pagedModel.map((item) => {
                  const isExpanded = expandedEvidence[item.key] === true;
                  const isHypo = item.kind === 'hypothesis' || item.kind === '推测';
                  return (
                    <article key={item.key} className="cw-bond-model-card">
                      <div className="cw-card-meta">
                        <span className={`cw-pill ${isHypo ? 'tone-warn' : 'tone-ok'}`}>
                          {MODEL_KIND_LABELS[item.kind.toLowerCase()] ?? item.kind}
                        </span>
                        <span className="cw-time">
                          置信度 {Math.round((item.confidence ?? 0) * 100)}%
                        </span>
                        <span className="cw-time">依据 {item.evidence} 条</span>
                      </div>

                      <p className="cw-prose" style={{ margin: '6px 0 0' }}>{item.text}</p>

                      {item.evidenceRecords.length > 0 && (
                        <div style={{ marginTop: 10 }}>
                          <button
                            type="button"
                            className="cw-btn is-ghost is-sm"
                            style={{ paddingLeft: 0 }}
                            onClick={() =>
                              setExpandedEvidence((prev) => ({
                                ...prev,
                                [item.key]: !prev[item.key],
                              }))
                            }
                          >
                            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            依据原文（{item.evidenceRecords.length} 条）
                          </button>

                          {isExpanded && (
                            <div className="cw-stack-sm" style={{ marginTop: 8, gap: 8 }}>
                              {item.evidenceRecords.map((ev) => (
                                <div key={ev.id} className="cw-bond-evidence-item">
                                  <div className="cw-card-meta" style={{ marginBottom: 4 }}>
                                    <span className={`cw-pill tone-${KIND_META[ev.kind]?.tone || 'fact'}`}>
                                      {KIND_META[ev.kind]?.label || ev.kind}
                                    </span>
                                    <span className="cw-time">{ev.date}</span>
                                  </div>
                                  <p className="cw-prose" style={{ fontSize: 13.5, margin: 0 }}>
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

              {filteredModel.length > modelPageSize && (
                <PaginationBar
                  page={safeModelPage}
                  pageSize={modelPageSize}
                  totalItems={filteredModel.length}
                  onPageChange={setModelPage}
                  unitLabel="条"
                />
              )}
            </>
          )}
        </div>
      </CollapsibleSection>

      {/* 人物、信念与规矩维度表（可折叠 + 搜索 + 分页） */}
      <CollapsibleSection
        title="人物认知 · 自我信念 · 自定规矩"
        icon={<ShieldCheck size={15} />}
        count={portraitRows.length}
        defaultOpen={false}
      >
        <div className="cw-stack-sm">
          <div className="cw-bond-toolbar">
            <div className="cw-search-wrap" style={{ flex: 1, minWidth: 260 }}>
              <span className="cw-search-icon"><Search size={14} /></span>
              <input
                type="search"
                className="cw-input has-icon"
                placeholder="搜索人物认知、信念、主题或日期…"
                value={portraitQuery}
                onChange={(e) => setPortraitQuery(e.target.value)}
              />
            </div>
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
            <div className="cw-empty" style={{ padding: '24px 16px' }}>这一筛选条件下还没有记录。</div>
          ) : (
            <>
              <div className="cw-table-wrap">
                <table className="cw-table">
                  <thead>
                    <tr>
                      <th style={{ width: 92 }}>类别</th>
                      <th>完整内容</th>
                      <th style={{ width: 78 }}>重要度</th>
                      <th style={{ width: 108 }}>记录日期</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedPortrait.map((row) => {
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
                              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-accent-strong)', marginBottom: 3 }}>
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

              {filteredPortrait.length > portraitPageSize && (
                <PaginationBar
                  page={safePortraitPage}
                  pageSize={portraitPageSize}
                  totalItems={filteredPortrait.length}
                  onPageChange={setPortraitPage}
                  unitLabel="条"
                />
              )}
            </>
          )}
        </div>
      </CollapsibleSection>
    </div>
  );
}
