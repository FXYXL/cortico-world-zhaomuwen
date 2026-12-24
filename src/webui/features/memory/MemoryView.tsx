/**
 * 记忆库主模块：
 * 集成全部记忆、观察视角、此刻上下文、时间轴、记忆脉络、搜索与归并和健康体检。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { getViewCache, setViewCache } from '../../utils/viewCache';
import {
  CalendarDays,
  Clock,
  Eye,
  FileText,
  GitMerge,
  HeartPulse,
  Layers,
  Network,
  Plus,
  RefreshCw,
  Search,
  Undo2,
} from 'lucide-react';
import {
  KIND_META,
  formatBytes,
  formatFriendlyDay,
  formatLocalDayKey,
  toErrorMessage,
} from '../../api/client';
import { CollapsibleSection } from '../../components/CollapsibleSection';
import { MemoryCard, type MemoryEditDraft } from '../../components/MemoryCard';
import { PaginationBar } from '../../components/PaginationBar';
import type {
  ConstellationData,
  MemoryHealthReport,
  MemoryKind,
  MemoryOverview,
  MemoryRecordItem,
  MemoryRecordsResponse,
  MergeSummaryItem,
  MergesResponse,
  SearchHitItem,
  SearchResponse,
  UnmergeResponse,
} from '../../api/types';
import type { ModuleRuntimeProps } from '../../shell/types';
import { MemoryAtlas } from './MemoryAtlas';
import { MemoryHealth } from './MemoryHealth';
import { MemoryContextPreview, MemoryObserve } from './MemoryObserve';
import { MemoryTimeline } from './MemoryTimeline';

type MemorySubTab = 'cards' | 'observe' | 'context' | 'timeline' | 'atlas' | 'search' | 'health';

const RECORD_FILTERS: Array<{ id: string; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'pinned', label: '已锁定' },
  { id: 'musing', label: '胡思乱想' },
  { id: 'felt', label: '她的感受' },
  { id: 'user-emotion', label: '对方情绪' },
  { id: 'promises', label: '挂着约定' },
  { id: 'episode', label: '经历' },
  { id: 'fact', label: '事实' },
  { id: 'thread', label: '约定' },
  { id: 'person', label: '人物' },
  { id: 'self', label: '信念' },
  { id: 'rule', label: '规矩' },
];

export function MemoryView({ ctx, initialSubTab }: ModuleRuntimeProps) {
  const [subTab, setSubTab] = useState<MemorySubTab>(() => {
    if (
      initialSubTab === 'cards'
      || initialSubTab === 'observe'
      || initialSubTab === 'context'
      || initialSubTab === 'timeline'
      || initialSubTab === 'atlas'
      || initialSubTab === 'search'
      || initialSubTab === 'health'
    ) {
      return initialSubTab;
    }
    return 'cards';
  });

  useEffect(() => {
    if (
      initialSubTab === 'cards'
      || initialSubTab === 'observe'
      || initialSubTab === 'context'
      || initialSubTab === 'timeline'
      || initialSubTab === 'atlas'
      || initialSubTab === 'search'
      || initialSubTab === 'health'
    ) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const cachedMemOverview = getViewCache<MemoryOverview>('memory_overview');
  const cachedMemPage1 = getViewCache<{ records: MemoryRecordItem[]; total: number }>('memory_records_p1');
  const [overview, setOverview] = useState<MemoryOverview | null>(cachedMemOverview);

  /** 全部卡片分页与按天折叠状态 */
  const [filter, setFilter] = useState<string>('all');
  const [includeArchived, setIncludeArchived] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(30);
  const [groupByDay, setGroupByDay] = useState<boolean>(true);
  const [expandedCardDays, setExpandedCardDays] = useState<Record<string, boolean>>({});
  const [records, setRecords] = useState<MemoryRecordItem[]>(cachedMemPage1?.records ?? []);
  const [total, setTotal] = useState<number>(cachedMemPage1?.total ?? 0);
  const [loadingRecords, setLoadingRecords] = useState<boolean>(false);
  const [recordsError, setRecordsError] = useState<string>('');
  const [manageNotice, setManageNotice] = useState<string>('');

  /** 手动记一条抽屉状态 */
  const [createOpen, setCreateOpen] = useState<boolean>(false);
  const [newKind, setNewKind] = useState<MemoryKind>('episode');
  const [newDate, setNewDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [newText, setNewText] = useState<string>('');
  const [newFelt, setNewFelt] = useState<string>('');
  const [newTags, setNewTags] = useState<string>('');
  const [newImp, setNewImp] = useState<number>(75);
  const [newPinned, setNewPinned] = useState<boolean>(false);
  const [creating, setCreating] = useState<boolean>(false);

  /** 观察视角与时间轴共享的全量缓冲（最多一次拉取 500 条） */
  const [allBuffer, setAllBuffer] = useState<MemoryRecordItem[]>([]);
  const [loadingBuffer, setLoadingBuffer] = useState<boolean>(false);

  /** 2D 脉络图数据 */
  const [atlasData, setAtlasData] = useState<ConstellationData | null>(null);
  const [loadingAtlas, setLoadingAtlas] = useState<boolean>(false);
  const [atlasError, setAtlasError] = useState<string>('');

  /** 搜索与归并状态 */
  const [searchInput, setSearchInput] = useState<string>('');
  const [searchHits, setSearchHits] = useState<SearchHitItem[] | null>(null);
  const [searching, setSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string>('');
  const [merges, setMerges] = useState<MergeSummaryItem[]>([]);
  const [mergeNotice, setMergeNotice] = useState<string>('');
  const [unmergingId, setUnmergingId] = useState<string>('');

  /** 记忆健康体检状态 */
  const [healthReport, setHealthReport] = useState<MemoryHealthReport | null>(null);
  const [loadingHealth, setLoadingHealth] = useState<boolean>(false);
  const [healthError, setHealthError] = useState<string>('');

  const loadOverview = useCallback(async () => {
    try {
      const ov = await ctx.invoke<MemoryOverview>('overview');
      if (!ctx.signal.aborted) {
        setViewCache('memory_overview', ov);
        setOverview(ov);
      }
    } catch {
      // 总览加载失败不影响主列表
    }
  }, [ctx]);

  const recordsReqRef = useRef(0);

  const loadRecords = useCallback(
    async (targetPage: number, size: number) => {
      const reqId = ++recordsReqRef.current;
      const isDefaultFirstPage = targetPage === 1 && filter === 'all' && !includeArchived;
      if (!(isDefaultFirstPage && getViewCache('memory_records_p1'))) {
        setLoadingRecords(true);
      }
      setRecordsError('');
      try {
        const offset = Math.max(0, (targetPage - 1) * size);
        const res = await ctx.invoke<MemoryRecordsResponse>('records', [
          size,
          offset,
          filter,
          includeArchived,
        ]);
        if (ctx.signal.aborted || reqId !== recordsReqRef.current) return;
        const incoming = Array.isArray(res?.records) ? res.records : [];
        const nextTotal = res?.total ?? incoming.length;
        if (isDefaultFirstPage) {
          setViewCache('memory_records_p1', { records: incoming, total: nextTotal });
        }
        setRecords(incoming);
        setTotal(nextTotal);
      } catch (err) {
        if (!ctx.signal.aborted && reqId === recordsReqRef.current) setRecordsError(toErrorMessage(err));
      } finally {
        if (!ctx.signal.aborted && reqId === recordsReqRef.current) setLoadingRecords(false);
      }
    },
    [ctx, filter, includeArchived],
  );

  const loadAllBuffer = useCallback(async () => {
    setLoadingBuffer(true);
    try {
      const res = await ctx.invoke<MemoryRecordsResponse>('records', [500, 0, 'all', false]);
      if (!ctx.signal.aborted) {
        setAllBuffer(Array.isArray(res?.records) ? res.records : []);
      }
    } catch {
      // 忽略
    } finally {
      if (!ctx.signal.aborted) setLoadingBuffer(false);
    }
  }, [ctx]);

  const loadAtlas = useCallback(async () => {
    setLoadingAtlas(true);
    setAtlasError('');
    try {
      const graph = await ctx.invoke<ConstellationData>('constellation');
      if (!ctx.signal.aborted) setAtlasData(graph);
    } catch (err) {
      if (!ctx.signal.aborted) setAtlasError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted) setLoadingAtlas(false);
    }
  }, [ctx]);

  const loadMerges = useCallback(async () => {
    try {
      const res = await ctx.invoke<MergesResponse>('merges');
      if (!ctx.signal.aborted) setMerges(Array.isArray(res?.merges) ? res.merges : []);
    } catch {
      // 忽略
    }
  }, [ctx]);

  const loadHealth = useCallback(async () => {
    setLoadingHealth(true);
    setHealthError('');
    try {
      const res = await ctx.invoke<MemoryHealthReport>('memory_health');
      if (!ctx.signal.aborted) setHealthReport(res);
    } catch (err) {
      if (!ctx.signal.aborted) setHealthError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted) setLoadingHealth(false);
    }
  }, [ctx]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    void loadRecords(page, pageSize);
  }, [loadRecords, page, pageSize]);

  useEffect(() => {
    if ((subTab === 'observe' || subTab === 'timeline') && allBuffer.length === 0) {
      void loadAllBuffer();
    }
    if (subTab === 'atlas' && !atlasData) {
      void loadAtlas();
    }
    if (subTab === 'search') {
      void loadMerges();
    }
    if (subTab === 'health' && !healthReport) {
      void loadHealth();
    }
  }, [subTab, allBuffer.length, atlasData, healthReport, loadAllBuffer, loadAtlas, loadMerges, loadHealth]);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) {
      setSearchHits(null);
      setSearchError('');
      return;
    }
    setSearching(true);
    setSearchError('');
    try {
      const res = await ctx.invoke<SearchResponse>('search', [q, '*', 50]);
      if (!ctx.signal.aborted) {
        setSearchHits(Array.isArray(res?.hits) ? res.hits : []);
      }
    } catch (err) {
      if (!ctx.signal.aborted) setSearchError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted) setSearching(false);
    }
  };

  const handleUnmerge = async (item: MergeSummaryItem) => {
    if (ctx.ui?.confirm) {
      const ok = await ctx.ui.confirm({
        title: '撤销这条合并摘要？',
        body: `将恢复原先合并进去的 ${item.count} 条原始记忆。`,
      });
      if (!ok) return;
    }
    setUnmergingId(item.id);
    setMergeNotice('');
    try {
      const res = await ctx.invoke<UnmergeResponse>('unmerge', [item.id]);
      if (ctx.signal.aborted) return;
      setMergeNotice(
        res.restored > 0
          ? `已撤销合并，恢复 ${res.restored} 条原始记忆。`
          : '未找到可恢复的合并原文。',
      );
      if (res.overview) setOverview(res.overview);
      await Promise.all([loadMerges(), loadRecords(page, pageSize), loadAllBuffer()]);
    } catch (err) {
      if (!ctx.signal.aborted) setMergeNotice(`撤销失败：${toErrorMessage(err)}`);
    } finally {
      if (!ctx.signal.aborted) setUnmergingId('');
    }
  };

  const handleCreateRecord = async (e: FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;
    setCreating(true);
    setRecordsError('');
    setManageNotice('');
    try {
      const res = await ctx.invoke<{ overview?: MemoryOverview }>('memory_create', [{
        kind: newKind,
        date: newDate,
        text: newText.trim(),
        howIFelt: newFelt.trim(),
        tags: newTags,
        importance: newImp / 100,
        pinned: newKind === 'rule' ? true : newPinned,
      }]);
      if (res?.overview) setOverview(res.overview);
      setNewText('');
      setNewFelt('');
      setNewTags('');
      setCreateOpen(false);
      setManageNotice('已手动记入记忆库。');
      setPage(1);
      await Promise.all([loadRecords(1, pageSize), loadAllBuffer()]);
    } catch (err) {
      setRecordsError(toErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const handleEditRecord = async (draft: MemoryEditDraft) => {
    setRecordsError('');
    setManageNotice('');
    try {
      const res = await ctx.invoke<{ overview?: MemoryOverview }>('memory_update', [draft]);
      if (res?.overview) setOverview(res.overview);
      setManageNotice('已保存记忆修订。');
      await Promise.all([loadRecords(page, pageSize), loadAllBuffer()]);
    } catch (err) {
      setRecordsError(toErrorMessage(err));
    }
  };

  const handleTogglePin = async (record: MemoryRecordItem, nextPinned: boolean) => {
    setRecordsError('');
    setManageNotice('');
    try {
      const res = await ctx.invoke<{ overview?: MemoryOverview }>('memory_toggle_pin', [record.id, nextPinned]);
      if (res?.overview) setOverview(res.overview);
      setManageNotice(nextPinned ? '已锁定这条记忆，将永久豁免衰减与合并。' : '已取消锁定。');
      await Promise.all([loadRecords(page, pageSize), loadAllBuffer()]);
    } catch (err) {
      setRecordsError(toErrorMessage(err));
    }
  };

  const handleToggleArchive = async (record: MemoryRecordItem, nextArchived: boolean) => {
    setRecordsError('');
    setManageNotice('');
    try {
      const res = await ctx.invoke<{ overview?: MemoryOverview }>('memory_toggle_archive', [record.id, nextArchived]);
      if (res?.overview) setOverview(res.overview);
      setManageNotice(nextArchived ? '已归档这条记忆（勾选「包含已归档」可随时恢复）。' : '已恢复这条记忆。');
      await Promise.all([loadRecords(page, pageSize), loadAllBuffer()]);
    } catch (err) {
      setRecordsError(toErrorMessage(err));
    }
  };

  const handleDeleteRecord = async (record: MemoryRecordItem) => {
    if (ctx.ui?.confirm) {
      const ok = await ctx.ui.confirm({
        title: '确认删除这条记忆？',
        body: record.text.slice(0, 80),
      });
      if (!ok) return;
    }
    setRecordsError('');
    setManageNotice('');
    try {
      const res = await ctx.invoke<{ overview?: MemoryOverview }>('memory_delete', [record.id]);
      if (res?.overview) setOverview(res.overview);
      setManageNotice('已删除该条记忆。');
      await Promise.all([loadRecords(page, pageSize), loadAllBuffer()]);
    } catch (err) {
      setRecordsError(toErrorMessage(err));
    }
  };

  const handleHealthArchive = async (id: string, label?: string) => {
    setRecordsError('');
    setManageNotice('');
    try {
      const res = await ctx.invoke<{ overview?: MemoryOverview }>('memory_toggle_archive', [id, true]);
      if (res?.overview) setOverview(res.overview);
      setManageNotice(`已归档${label ? `该${label}` : '该条'}记忆（可在「全部记忆」勾选包含已归档随时恢复）。`);
      await Promise.all([loadHealth(), loadRecords(page, pageSize), loadAllBuffer()]);
    } catch (err) {
      setHealthError(toErrorMessage(err));
    }
  };

  const handleHealthPin = async (id: string) => {
    setRecordsError('');
    setManageNotice('');
    try {
      const res = await ctx.invoke<{ overview?: MemoryOverview }>('memory_toggle_pin', [id, true]);
      if (res?.overview) setOverview(res.overview);
      setManageNotice('已锁定保鲜，该记忆将豁免淡忘与合并。');
      await Promise.all([loadHealth(), loadRecords(page, pageSize), loadAllBuffer()]);
    } catch (err) {
      setHealthError(toErrorMessage(err));
    }
  };

  const handleHealthThreadStatus = async (id: string, status: 'done' | 'dropped') => {
    setRecordsError('');
    setManageNotice('');
    try {
      const res = await ctx.invoke<{ overview?: MemoryOverview }>('memory_thread_status', [id, status]);
      if (res?.overview) setOverview(res.overview);
      setManageNotice(status === 'done' ? '已将该约定标记为完成。' : '已温和放下该约定。');
      await Promise.all([loadHealth(), loadRecords(page, pageSize), loadAllBuffer()]);
    } catch (err) {
      setHealthError(toErrorMessage(err));
    }
  };

  const refreshCurrent = () => {
    void loadOverview();
    if (subTab === 'cards') void loadRecords(page, pageSize);
    else if (subTab === 'observe' || subTab === 'timeline') void loadAllBuffer();
    else if (subTab === 'atlas') void loadAtlas();
    else if (subTab === 'search') void loadMerges();
    else if (subTab === 'health') void loadHealth();
  };

  const groupedRecords = useMemo(() => {
    const map = new Map<string, MemoryRecordItem[]>();
    for (const r of records) {
      const day = formatLocalDayKey(r.ts);
      const list = map.get(day) ?? [];
      list.push(r);
      map.set(day, list);
    }
    return Array.from(map.entries());
  }, [records]);

  const isCardDayOpen = (day: string, idx: number): boolean => {
    if (day in expandedCardDays) return expandedCardDays[day];
    return idx < 3;
  };

  const setAllCardDays = (open: boolean) => {
    setExpandedCardDays((prev) => {
      const next = { ...prev };
      for (const [day] of groupedRecords) next[day] = open;
      return next;
    });
  };

  return (
    <div className="cw-stack">
      {/* 顶部统计总览 */}
      <div className="cw-stat-strip" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
          <div className="cw-stat-item">
            <b>{overview?.records ?? total}</b>
            <span>条记忆</span>
          </div>
          <div className="cw-stat-item">
            <b>{overview?.events ?? '—'}</b>
            <span>条原始事件</span>
          </div>
          <div className="cw-stat-item">
            <b>{overview?.musing ?? '—'}</b>
            <span>条胡思乱想</span>
          </div>
          <div className="cw-stat-item">
            <b>{overview?.feelings ?? '—'}</b>
            <span>条当时感受</span>
          </div>
          <div className="cw-stat-item">
            <b>{overview?.threads ?? '—'}</b>
            <span>条挂着约定</span>
          </div>
          {overview && (
            <div className="cw-stat-item">
              <b style={{ fontSize: 16 }}>{formatBytes(overview.bytes)}</b>
              <span>存储占用</span>
            </div>
          )}
        </div>
        <button type="button" className="cw-icon-btn" onClick={refreshCurrent}>
          <RefreshCw size={14} /> 刷新
        </button>
      </div>

      {/* 记忆库子页签 */}
      <div className="cw-subtabs" role="tablist">
        {(
          [
            ['cards', '全部记忆', Layers],
            ['observe', '观察视角', Eye],
            ['context', '此刻上下文', FileText],
            ['timeline', '时间轴', Clock],
            ['atlas', '记忆脉络', Network],
            ['search', '搜索与归并', Search],
            ['health', '健康体检', HeartPulse],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={subTab === id}
            className={`cw-subtab${subTab === id ? ' is-active' : ''}`}
            onClick={() => setSubTab(id)}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {/* 子视图 1：全部记忆卡片（按天折叠 + 后端真分页） */}
      {subTab === 'cards' && (
        <div className="cw-stack-sm">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div className="cw-chips">
              {RECORD_FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`cw-chip${filter === item.id ? ' is-active' : ''}`}
                  onClick={() => {
                    setFilter(item.id);
                    setPage(1);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="cw-btn is-sm is-primary"
                onClick={() => setCreateOpen((v) => !v)}
              >
                <Plus size={13} /> {createOpen ? '收起录入' : '手动记一条'}
              </button>
              <button
                type="button"
                className={`cw-chip${groupByDay ? ' is-active' : ''}`}
                onClick={() => setGroupByDay((v) => !v)}
              >
                {groupByDay ? '按天折叠' : '平铺列表'}
              </button>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: 'var(--cw-ink-2)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={(e) => {
                    setIncludeArchived(e.target.checked);
                    setPage(1);
                  }}
                />
                包含已归档
              </label>
            </div>
          </div>

          {createOpen && (
            <form className="cw-card cw-stack-sm" onSubmit={(e) => void handleCreateRecord(e)}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>手动记入一条记忆或常驻规则</div>
              <div className="cw-grid-2" style={{ gap: 10 }}>
                <label className="cw-field">
                  <span>类型</span>
                  <select
                    className="cw-select"
                    value={newKind}
                    onChange={(e) => {
                      const k = e.target.value as MemoryKind;
                      setNewKind(k);
                      if (k === 'rule') setNewPinned(true);
                    }}
                  >
                    <option value="episode">经历（发生过的事）</option>
                    <option value="fact">事实（稳定信息）</option>
                    <option value="rule">规矩（常驻必守规则）</option>
                    <option value="person">人物（关于你的印象）</option>
                    <option value="self">信念（相处默契与自我认知）</option>
                    <option value="thread">约定（挂着的话头）</option>
                  </select>
                </label>
                <label className="cw-field">
                  <span>发生日期</span>
                  <input
                    type="date"
                    className="cw-input"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                  />
                </label>
              </div>
              <label className="cw-field">
                <span>内容</span>
                <textarea
                  className="cw-textarea"
                  rows={3}
                  maxLength={600}
                  placeholder="写下想让她长期记住的事情或规则…"
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  required
                />
              </label>
              {newKind === 'episode' && (
                <label className="cw-field">
                  <span>当时的感受（可选）</span>
                  <input
                    type="text"
                    className="cw-input"
                    maxLength={200}
                    placeholder="例如：暖暖的、有点小得意…"
                    value={newFelt}
                    onChange={(e) => setNewFelt(e.target.value)}
                  />
                </label>
              )}
              <div className="cw-grid-2" style={{ gap: 10 }}>
                <label className="cw-field">
                  <span>标签（可选，逗号或空格分隔）</span>
                  <input
                    type="text"
                    className="cw-input"
                    placeholder="例如：插件, 约定"
                    value={newTags}
                    onChange={(e) => setNewTags(e.target.value)}
                  />
                </label>
                <label className="cw-field">
                  <span>重要度：{newImp}%</span>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    step={5}
                    value={newImp}
                    onChange={(e) => setNewImp(Number(e.target.value))}
                  />
                </label>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--cw-ink-2)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={newKind === 'rule' ? true : newPinned}
                    disabled={newKind === 'rule'}
                    onChange={(e) => setNewPinned(e.target.checked)}
                  />
                  锁定永不衰减与合并
                </label>
                <button type="submit" className="cw-btn is-sm is-primary" disabled={creating || !newText.trim()}>
                  {creating ? '保存中…' : '保存记忆'}
                </button>
              </div>
            </form>
          )}

          {manageNotice && <div className="cw-banner">{manageNotice}</div>}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>
              本页 {records.length} 条 · 共 {total} 条完整记忆
            </div>
            {groupByDay && groupedRecords.length > 0 && (
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setAllCardDays(true)}>
                  展开本页全部
                </button>
                <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setAllCardDays(false)}>
                  收起本页全部
                </button>
              </div>
            )}
          </div>

          {recordsError && <div className="cw-banner is-error">加载记忆失败：{recordsError}</div>}

          {loadingRecords && records.length === 0 ? (
            <div className="cw-empty">正在加载记忆库…</div>
          ) : records.length === 0 ? (
            <div className="cw-empty">当前筛选条件下还没有记忆记录。</div>
          ) : (
            <>
              {groupByDay ? (
                <div className="cw-stack-sm">
                  {groupedRecords.map(([day, list], idx) => (
                    <CollapsibleSection
                      key={day}
                      title={formatFriendlyDay(day)}
                      icon={<CalendarDays size={14} />}
                      count={`${list.length} 条`}
                      open={isCardDayOpen(day, idx)}
                      onToggle={(next) => setExpandedCardDays((prev) => ({ ...prev, [day]: next }))}
                    >
                      <div className="cw-stack-sm" style={{ gap: 10 }}>
                        {list.map((record) => (
                          <MemoryCard
                            key={record.id}
                            record={record}
                            onEdit={handleEditRecord}
                            onTogglePin={handleTogglePin}
                            onToggleArchive={handleToggleArchive}
                            onDelete={handleDeleteRecord}
                          />
                        ))}
                      </div>
                    </CollapsibleSection>
                  ))}
                </div>
              ) : (
                <div className="cw-stack-sm" style={{ gap: 12 }}>
                  {records.map((record) => (
                    <MemoryCard
                      key={record.id}
                      record={record}
                      onEdit={handleEditRecord}
                      onTogglePin={handleTogglePin}
                      onToggleArchive={handleToggleArchive}
                      onDelete={handleDeleteRecord}
                    />
                  ))}
                </div>
              )}

              <PaginationBar
                page={page}
                pageSize={pageSize}
                totalItems={total}
                unitLabel="条"
                pageSizeOptions={[20, 30, 50, 100]}
                onPageChange={(next) => setPage(next)}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize);
                  setPage(1);
                }}
              />
            </>
          )}
        </div>
      )}

      {/* 子视图 2：观察视角 */}
      {subTab === 'observe' && (
        <MemoryObserve records={allBuffer} loading={loadingBuffer} />
      )}

      {/* 子视图 3：此刻上下文 */}
      {subTab === 'context' && <MemoryContextPreview ctx={ctx} />}

      {/* 子视图 4：时间轴 */}
      {subTab === 'timeline' && (
        <MemoryTimeline records={allBuffer} loading={loadingBuffer} />
      )}

      {/* 子视图 5：2D 力导向记忆脉络 */}
      {subTab === 'atlas' && (
        <MemoryAtlas
          data={atlasData}
          loading={loadingAtlas}
          error={atlasError}
          onReload={() => void loadAtlas()}
        />
      )}

      {/* 子视图 6：全库搜索与合并管理 */}
      {subTab === 'search' && (
        <div className="cw-stack">
          <section className="cw-card cw-stack-sm">
            <h3 className="cw-card-title">
              <Search size={14} /> 全库语义与关键词检索
            </h3>
            <form onSubmit={(e) => void handleSearch(e)} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <div className="cw-search-wrap">
                <span className="cw-search-icon">
                  <Search size={15} />
                </span>
                <input
                  type="search"
                  className="cw-input has-icon"
                  placeholder="输入关键词，回车检索全库记忆…"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </div>
              <button type="submit" className="cw-btn is-primary" disabled={searching}>
                {searching ? '检索中…' : '搜索'}
              </button>
            </form>

            {searchError && <div className="cw-banner is-error">{searchError}</div>}

            {searchHits !== null && (
              <div className="cw-stack-sm" style={{ marginTop: 6 }}>
                <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>
                  共命中 {searchHits.length} 条记录
                </div>
                {searchHits.length === 0 ? (
                  <div className="cw-empty" style={{ padding: '24px 16px' }}>没有找到与该关键词相关的记忆。</div>
                ) : (
                  searchHits.map((hit) => (
                    <MemoryCard
                      key={hit.id}
                      record={{
                        id: hit.id,
                        kind: hit.kind,
                        scope: hit.scope,
                        ts: hit.ts,
                        date: hit.date,
                        text: hit.text,
                        importance: hit.importance,
                        tags: hit.tags,
                        details: hit.details,
                      }}
                      onEdit={hit.id ? handleEditRecord : undefined}
                      onTogglePin={hit.id ? handleTogglePin : undefined}
                      extraMeta={
                        <span className="cw-pill tone-accent">
                          相关度 {hit.score.toFixed(2)}
                        </span>
                      }
                    />
                  ))
                )}
              </div>
            )}
          </section>

          <section className="cw-card cw-stack-sm">
            <div className="cw-card-head" style={{ marginBottom: 4 }}>
              <h3 className="cw-card-title">
                <GitMerge size={14} /> 合并式遗忘摘要（可撤销）
              </h3>
              <span className="cw-time">共 {merges.length} 条</span>
            </div>

            {mergeNotice && <div className="cw-banner">{mergeNotice}</div>}

            {merges.length === 0 ? (
              <div className="cw-empty" style={{ padding: '24px 16px' }}>
                目前没有夜间合并产生的摘要记录。
              </div>
            ) : (
              <div className="cw-stack-sm">
                {merges.map((item) => (
                  <article
                    key={item.id}
                    style={{
                      padding: '14px 16px',
                      borderRadius: 'var(--cw-radius-md)',
                      background: 'var(--cw-surface-muted)',
                      border: '1px solid var(--cw-border)',
                    }}
                  >
                    <div className="cw-card-meta">
                      <span className="cw-time">{item.date}</span>
                      <span className="cw-pill tone-warn">合并自 {item.count} 条原文</span>
                      <span className="cw-pill">{KIND_META.episode.label}</span>
                      <button
                        type="button"
                        className="cw-btn is-danger is-sm"
                        style={{ marginLeft: 'auto' }}
                        disabled={unmergingId === item.id}
                        onClick={() => void handleUnmerge(item)}
                      >
                        <Undo2 size={13} />
                        {unmergingId === item.id ? '恢复中…' : '撤销合并'}
                      </button>
                    </div>
                    <p className="cw-prose" style={{ fontSize: 13.5 }}>{item.text}</p>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 子视图 7：记忆健康体检 */}
      {subTab === 'health' && (
        <div className="cw-stack-sm">
          {manageNotice && <div className="cw-banner">{manageNotice}</div>}
          <MemoryHealth
            report={healthReport}
            loading={loadingHealth}
            error={healthError}
            onRefresh={() => void loadHealth()}
            onArchiveId={handleHealthArchive}
            onPinId={handleHealthPin}
            onUpdateThreadStatus={handleHealthThreadStatus}
          />
        </div>
      )}
    </div>
  );
}
