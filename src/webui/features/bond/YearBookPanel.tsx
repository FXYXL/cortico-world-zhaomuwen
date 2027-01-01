import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarHeart,
  Camera,
  Check,
  Compass,
  Download,
  Eye,
  FileText,
  Mail,
  Printer,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Utensils,
  X,
} from 'lucide-react';
import { buildYearBookInviteText, DEFAULT_YEARBOOK_INVITE_CONFIG, normalizeYearBookInviteConfig } from '../../../life/year-book-invite';
import { yearBookLines } from '../../../life/year-book-lines';
import type { NeighborhoodMemoriesResult } from '../../../neighborhood/shared-types';
import { toErrorMessage } from '../../api/client';
import type {
  MilestonesListPayload,
  WebUiPanelContext,
  YearBookInviteConfig,
  YearBookJournalItem,
  YearBookMilestoneItem,
  YearBookOverview,
  YearBookPeriod,
  YearBookTheme,
} from '../../api/types';
import { CollapsibleSection } from '../../components/CollapsibleSection';
import { GalleryPickerModal } from '../../components/GalleryPickerModal';
import { PaginationBar } from '../../components/PaginationBar';
import { bindBookImages } from '../../utils/bookImages';
import { useEscapeClose } from '../../utils/hooks';
import { fetchFullGalleryImage, getThumbCache, runWithConcurrency, setThumbCache } from '../../utils/viewCache';
import { NeighborMemoriesSection } from './NeighborMemoriesSection';
import './bond.css';

interface Props { ctx: WebUiPanelContext; petName: string; neighborhoodEnabled?: boolean }

function ExpandableText({
  text,
  threshold = 160,
  lines = 4,
}: {
  text: string;
  threshold?: number;
  lines?: 4 | 7;
}) {
  const [open, setOpen] = useState(false);
  const long = text.length > threshold || text.split('\n').length > lines;
  const clampClass = lines === 7 ? ' is-clamped-letter' : ' is-clamped';
  return (
    <div className="cw-year-text-wrap">
      <div className={`cw-year-text${long && !open ? clampClass : ''}`}>{text}</div>
      {long && (
        <button type="button" className="cw-btn is-sm is-ghost cw-year-expand-btn" onClick={() => setOpen(v => !v)}>
          {open ? '收起' : `展开全文（共 ${text.length} 字）`}
        </button>
      )}
    </div>
  );
}

/** 通用条目挑选弹窗（支持搜索、分页、全选、清空、按全年跨度智能推荐）。 */
function SelectionPickerModal<T extends { date: string }>({
  title,
  items,
  selectedKeys,
  getKey,
  getSearchText,
  renderItem,
  onCancel,
  onConfirm,
}: {
  title: string;
  items: T[];
  selectedKeys: string[];
  getKey: (item: T) => string;
  getSearchText: (item: T) => string;
  renderItem: (item: T) => React.ReactNode;
  onCancel: () => void;
  onConfirm: (keys: string[]) => void;
}) {
  const [picked, setPicked] = useState<string[]>(selectedKeys);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 8;
  useEscapeClose(true, onCancel);

  const pickedSet = useMemo(() => new Set(picked), [picked]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(it => getSearchText(it).toLowerCase().includes(q));
  }, [items, query, getSearchText]);

  useEffect(() => { setPage(1); }, [query]);
  const safePage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggle = (key: string) => {
    setPicked(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]));
  };

  const recommendSpan = () => {
    if (items.length <= 8) {
      setPicked(items.map(getKey));
      return;
    }
    const byDate = [...items].sort((a, b) => a.date.localeCompare(b.date));
    const bucket = byDate.length / 8;
    const next: string[] = [];
    for (let i = 0; i < 8; i++) {
      const idx = Math.min(byDate.length - 1, Math.floor((i + 0.5) * bucket));
      const key = getKey(byDate[idx]);
      if (!next.includes(key)) next.push(key);
    }
    setPicked(next);
  };

  return (
    <div className="cw-studio-lightbox" style={{ zIndex: 95 }} onClick={onCancel}>
      <div className="cw-card cw-stack-sm cw-year-picker" role="dialog" aria-modal="true" aria-label={title}
        onClick={e => e.stopPropagation()}>
        <div className="cw-card-head" style={{ marginBottom: 0 }}>
          <h3 className="cw-card-title">{title} · 已选 {picked.length} / {items.length}</h3>
          <button type="button" className="cw-icon-btn" onClick={onCancel} aria-label="关闭"><X size={15} /></button>
        </div>

        <div className="cw-year-picker-bar">
          <div className="cw-search-wrap" style={{ flex: 1, minWidth: 180 }}>
            <span className="cw-search-icon"><Search size={14} /></span>
            <input type="search" className="cw-input has-icon" placeholder="按日期、标题或正文关键词筛选…"
              value={query} onChange={e => setQuery(e.target.value)} />
          </div>
          <div className="cw-chips">
            <button type="button" className="cw-chip" onClick={recommendSpan}><Sparkles size={12} /> 跨度推荐</button>
            <button type="button" className="cw-chip" onClick={() => setPicked(items.map(getKey))}>全选</button>
            <button type="button" className="cw-chip" onClick={() => setPicked([])}>清空</button>
          </div>
        </div>

        <div className="cw-year-picker-list">
          {!paged.length ? (
            <div className="cw-empty">没有找到匹配的条目。</div>
          ) : paged.map(item => {
            const key = getKey(item);
            const checked = pickedSet.has(key);
            return (
              <label key={key} className={`cw-year-pick-row${checked ? ' is-checked' : ''}`}>
                <input type="checkbox" checked={checked} onChange={() => toggle(key)} />
                <div className="cw-year-pick-body">{renderItem(item)}</div>
              </label>
            );
          })}
        </div>

        {filtered.length > pageSize && (
          <PaginationBar page={safePage} pageSize={pageSize} totalItems={filtered.length} onPageChange={setPage} unitLabel="条" />
        )}

        <div className="cw-year-picker-foot">
          <button type="button" className="cw-btn" onClick={onCancel}>取消</button>
          <button type="button" className="cw-btn is-primary" onClick={() => onConfirm(picked)}>
            <Check size={14} /> 确认收录（{picked.length} 条）
          </button>
        </div>
      </div>
    </div>
  );
}

/** 应用内全屏精装阅读弹窗（彻底避免 window.open 弹窗拦截）。 */
function HtmlPreviewModal({
  title,
  theme,
  html,
  busy,
  onSwitchTheme,
  onDownload,
  onClose,
}: {
  title: string;
  theme: YearBookTheme;
  html: string;
  busy: boolean;
  onSwitchTheme: (next: YearBookTheme) => void;
  onDownload: () => void;
  onClose: () => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  useEscapeClose(true, onClose);
  const handlePrint = () => {
    try {
      iframeRef.current?.contentWindow?.print();
    } catch {
      // 某些宿主环境限制 iframe 打印时，引导用户直接下载 HTML。
    }
  };
  return (
    <div className="cw-studio-lightbox cw-year-reader-backdrop" role="dialog" aria-modal="true" aria-label={title + ' 精装预览'}
      onClick={onClose}>
      <div className="cw-year-reader-shell" onClick={e => e.stopPropagation()}>
        <header className="cw-year-reader-bar">
          <div className="cw-chips" style={{ alignItems: 'center' }}>
            <strong className="cw-year-reader-title"><BookOpen size={15} /> {title} · 精装预览</strong>
            {(['cream', 'starry'] as const).map(t => (
              <button key={t} type="button" disabled={busy}
                className={`cw-chip${t === theme ? ' is-active' : ''}`}
                onClick={() => onSwitchTheme(t)}>
                {t === 'cream' ? '暖纸手账风' : '星空跨年风'}
              </button>
            ))}
          </div>
          <div className="cw-chips">
            <button type="button" className="cw-btn is-sm" disabled={busy} onClick={handlePrint}>
              <Printer size={13} /> 打印 / PDF
            </button>
            <button type="button" className="cw-btn is-sm is-primary" disabled={busy} onClick={onDownload}>
              <Download size={13} /> 下载 HTML
            </button>
            <button type="button" className="cw-icon-btn" onClick={onClose} aria-label="关闭预览"><X size={16} /></button>
          </div>
        </header>
        <div className="cw-year-reader-frame-wrap">
          {busy ? (
            <div className="cw-empty">正在装订精装书页与高清照片…</div>
          ) : (
            <iframe ref={iframeRef} className="cw-year-reader-iframe" title="时光年鉴精装预览"
              srcDoc={html} sandbox="allow-scripts allow-modals" />
          )}
        </div>
      </div>
    </div>
  );
}

function PhotoWall({ ctx, book, change }: {
  ctx: WebUiPanelContext; book: YearBookOverview; change: (ids: string[]) => void;
}) {
  const [picker, setPicker] = useState(false);
  const [lightbox, setLightbox] = useState<{ id: string; src?: string; failed?: boolean }>();
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const pageSize = 12;
  const ids = book.selectedPhotoIds;
  const index = useMemo(() => new Map(book.photos.map(p => [p.id, p])), [book.photos]);
  const safePage = Math.min(page, Math.max(1, Math.ceil(ids.length / pageSize)));
  const pagedIds = useMemo(() => ids.slice((safePage - 1) * pageSize, safePage * pageSize), [ids, safePage]);

  useEscapeClose(!!lightbox, () => setLightbox(undefined));
  useEffect(() => {
    let live = true;
    void runWithConcurrency(pagedIds, 4, () => !live || ctx.signal.aborted, async id => {
      if (getThumbCache(id)) return;
      try {
        const image = await ctx.invoke<{ ok: boolean; dataUrl: string }>('studio_gallery_image', [id, 'thumb']);
        if (live && image.ok) {
          setThumbCache(id, image.dataUrl);
          setThumbs(old => ({ ...old, [id]: image.dataUrl }));
        }
      } catch {
        // 缩略图缺失时仍可点击查看原图。
      }
    });
    return () => { live = false; };
  }, [ctx, pagedIds]);

  async function preview(id: string) {
    setLightbox({ id });
    const full = await fetchFullGalleryImage(ctx, id);
    setLightbox(old => old?.id === id ? { id, src: full?.dataUrl, failed: !full } : old);
  }

  return (
    <CollapsibleSection
      title={`精选相册 · 已选 ${ids.length} / ${book.photos.length}`}
      icon={<Camera size={15} />}
      defaultOpen={false}
      actions={
        <button type="button" className="cw-btn is-sm" disabled={!book.photos.length} onClick={() => setPicker(true)}>
          从相册挑图
        </button>
      }
    >
      <div className="cw-stack-sm">
        {ids.length ? (
          <>
            <div className="cw-year-wall">
              {pagedIds.map(id => {
                const photo = index.get(id);
                const src = thumbs[id] || getThumbCache(id);
                return (
                  <div key={id} className="cw-year-photo-item">
                    <button type="button" title="查看无损原图" onClick={() => void preview(id)}>
                      {src ? <img src={src} alt={photo?.scene || photo?.filename} /> : '查看照片'}
                    </button>
                    <label>
                      <input type="checkbox" checked onChange={() => change(ids.filter(i => i !== id))} />
                      <span>{photo?.starred ? '★ ' : ''}{photo?.date}</span>
                    </label>
                  </div>
                );
              })}
            </div>
            {ids.length > pageSize && (
              <PaginationBar page={safePage} pageSize={pageSize} totalItems={ids.length} onPageChange={setPage} unitLabel="张" />
            )}
          </>
        ) : (
          <div className="cw-empty">{book.photos.length ? '点右上角「从相册挑图」勾选想装订进年鉴的照片。' : '这段时间还没有常规照片。'}</div>
        )}
        <small>点击照片看无损原图，取消勾选可移出精选；保存年鉴后会记住选择。</small>
      </div>
      {picker && <GalleryPickerModal ctx={ctx} title="选择这段时光的照片" records={book.photos} mode="multi"
        maxSelect={book.photos.length} selectedIds={ids} onCancel={() => setPicker(false)}
        onConfirm={selection => { change(selection); setPicker(false); }} />}
      {lightbox && <div className="cw-studio-lightbox cw-year-preview" role="dialog" aria-modal="true" aria-label="年鉴原图"
        onClick={() => setLightbox(undefined)}>
        {lightbox.src ? <img src={lightbox.src} alt="精选原图" />
          : <div className="cw-card">{lightbox.failed ? '原图读取失败' : '正在读取原图…'}</div>}
        <button type="button" className="cw-btn" autoFocus>关闭 (Esc)</button>
      </div>}
    </CollapsibleSection>
  );
}

function YearEditor({ ctx, petName, neighborhoodEnabled, initial, switchPeriod }: Props & {
  initial: YearBookOverview; switchPeriod: (period: YearBookPeriod) => void;
}) {
  const displayPet = petName?.trim() || '她';
  const [book, setBook] = useState(initial);
  const [custom, setCustom] = useState(initial.key.includes('_'));
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [prompt, setPrompt] = useState('');
  const [theme, setTheme] = useState<YearBookTheme>('cream');
  const [busy, setBusy] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState('');
  const autoSaveSeq = useRef(0);
  const [waiting, setWaiting] = useState<number>();
  const [pickingKind, setPickingKind] = useState<'milestones' | 'journals' | null>(null);
  const [msPage, setMsPage] = useState(1);
  const [jnPage, setJnPage] = useState(1);
  const [previewModal, setPreviewModal] = useState<{ html: string; filename: string; theme: YearBookTheme } | null>(null);
  const [neighborResult, setNeighborResult] = useState<NeighborhoodMemoriesResult>();
  const [loadingNeighborPreview, setLoadingNeighborPreview] = useState(false);

  const { key, title, ownerNote, selectedPhotoIds, selectedMilestoneIds, selectedJournalTs } = book;
  const includeNeighborhoodInExport = book.includeNeighborhoodInExport === true;
  const inviteConfig = useMemo<Required<YearBookInviteConfig>>(
    () => normalizeYearBookInviteConfig({
      ...book.inviteConfig,
      includeNeighborhood: book.includeNeighborhoodInInvite === true || book.inviteConfig?.includeNeighborhood === true,
    }),
    [book.inviteConfig, book.includeNeighborhoodInInvite],
  );
  const period: YearBookPeriod = key.includes('_') ? { from: book.from, to: book.to } : { year: key };
  const { numbers, weather } = useMemo(() => yearBookLines(book), [book]);

  // 当勾选「邀请附带同期邻里回忆」且尚未加载过邻里摘要时，按需拉取一次以支撑实时完整预览；单宠关闭态零请求。
  useEffect(() => {
    if (neighborhoodEnabled !== true || !inviteConfig.includeNeighborhood || neighborResult) return;
    let alive = true;
    setLoadingNeighborPreview(true);
    ctx.invoke<NeighborhoodMemoriesResult>('neighborhood_memories', [{ from: book.from, to: book.to }])
      .then(res => {
        if (alive && !ctx.signal.aborted) setNeighborResult(res);
      })
      .catch(() => {
        // 预览拉取失败不影响主表单，点击发送时由服务端兜底拉取。
      })
      .finally(() => {
        if (alive && !ctx.signal.aborted) setLoadingNeighborPreview(false);
      });
    return () => { alive = false; };
  }, [ctx, neighborhoodEnabled, inviteConfig.includeNeighborhood, neighborResult, book.from, book.to]);

  const invitePreviewText = useMemo(() => buildYearBookInviteText({
    book,
    cardId: 'yearbook:' + key,
    prompt,
    config: inviteConfig,
    ownerNote,
    selectedMilestoneIds,
    neighborhoodEnabled: neighborhoodEnabled === true,
    neighborhoodSummaries: neighborResult?.summaries,
  }), [book, key, prompt, inviteConfig, ownerNote, selectedMilestoneIds, neighborhoodEnabled, neighborResult]);

  const selectedMilestones = useMemo(() => {
    const set = new Set(selectedMilestoneIds);
    return book.allMilestones.filter(m => set.has(m.id));
  }, [book.allMilestones, selectedMilestoneIds]);

  const selectedJournals = useMemo(() => {
    const set = new Set(selectedJournalTs);
    return book.allJournals.filter(j => set.has(j.ts));
  }, [book.allJournals, selectedJournalTs]);

  const listPageSize = 4;
  const safeMsPage = Math.min(msPage, Math.max(1, Math.ceil(selectedMilestones.length / listPageSize)));
  const pagedMilestones = selectedMilestones.slice((safeMsPage - 1) * listPageSize, safeMsPage * listPageSize);
  const safeJnPage = Math.min(jnPage, Math.max(1, Math.ceil(selectedJournals.length / listPageSize)));
  const pagedJournals = selectedJournals.slice((safeJnPage - 1) * listPageSize, safeJnPage * listPageSize);

  useEffect(() => {
    if (!waiting) return;
    let live = true;
    let timer: number;
    let attempts = 0;
    const check = async () => {
      try {
        const wall = await ctx.invoke<MilestonesListPayload>('milestones_list');
        if (!live || ctx.signal.aborted) return;
        const card = wall.items.find(item => item.id === 'yearbook:' + key);
        const reply = card && (Date.parse(card.companionUpdatedAt ?? '') >= waiting
          || card.entries?.some(e => e.author === 'companion' && Date.parse(e.createdAt) >= waiting));
        if (reply) {
          const fresh = await ctx.invoke('life_year_book_overview', [period]);
          if (!live || ctx.signal.aborted) return;
          setBook(old => ({ ...old, stats: fresh.stats, companionNote: fresh.companionNote, companionMood: fresh.companionMood }));
          setWaiting(undefined);
          setStatus('回信到了，已自动收进年鉴并与纪念墙同步。');
          return;
        }
      } catch {
        // 网络短暂中断后继续等待回信。
      }
      if (!live) return;
      if (++attempts < 15) timer = window.setTimeout(check, 8000);
      else {
        setWaiting(undefined);
        setStatus('回信还在路上，稍后重新打开年鉴即可看到。');
      }
    };
    timer = window.setTimeout(check, 4000);
    return () => { live = false; window.clearTimeout(timer); };
  }, [ctx, waiting, key]);

  function edit(patch: Partial<YearBookOverview>) {
    setBook(old => ({ ...old, ...patch }));
    setDirty(true);
    setStatus('');
  }

  /** 轻量开关切换（如邻里回忆纳入、邀请附带模块）直接即时落盘，不逼用户到处找保存按钮。 */
  async function persistPreferencesNow(nextBook: YearBookOverview, nextInviteCfg: Required<YearBookInviteConfig>) {
    const seq = ++autoSaveSeq.current;
    setAutoSaving(true);
    try {
      const { notes } = await ctx.invoke('life_year_book_save', [{
        key: nextBook.key,
        title: nextBook.title,
        ownerNote: nextBook.ownerNote,
        selectedPhotoIds: nextBook.selectedPhotoIds,
        selectedMilestoneIds: nextBook.selectedMilestoneIds,
        selectedJournalTs: nextBook.selectedJournalTs,
        includeNeighborhoodInExport: nextBook.includeNeighborhoodInExport === true,
        includeNeighborhoodInInvite: nextInviteCfg.includeNeighborhood === true,
        inviteConfig: nextInviteCfg,
      }]);
      if (seq === autoSaveSeq.current && !ctx.signal.aborted) {
        setBook(old => ({ ...old, ...notes }));
        setDirty(false);
        setStatus('偏好设置已自动保存。');
      }
    } catch (e) {
      if (seq === autoSaveSeq.current && !ctx.signal.aborted) {
        setDirty(true);
        setStatus('自动保存失败，请点「保存年鉴」重试：' + toErrorMessage(e));
      }
    } finally {
      if (seq === autoSaveSeq.current && !ctx.signal.aborted) setAutoSaving(false);
    }
  }

  function editInviteConfig(patch: Partial<YearBookInviteConfig>, autoSave = false) {
    const nextConfig = { ...inviteConfig, ...patch };
    const nextBook: YearBookOverview = {
      ...book,
      inviteConfig: nextConfig,
      includeNeighborhoodInInvite: nextConfig.includeNeighborhood === true,
    };
    setBook(nextBook);
    if (autoSave) {
      void persistPreferencesNow(nextBook, nextConfig);
    } else {
      setDirty(true);
      setStatus('');
    }
  }

  function toggleNeighborhoodExport(next: boolean) {
    const nextBook: YearBookOverview = { ...book, includeNeighborhoodInExport: next };
    setBook(nextBook);
    void persistPreferencesNow(nextBook, inviteConfig);
  }

  async function save() {
    if (!dirty) return;
    const { notes } = await ctx.invoke('life_year_book_save', [{
      key,
      title,
      ownerNote,
      selectedPhotoIds,
      selectedMilestoneIds,
      selectedJournalTs,
      includeNeighborhoodInExport,
      includeNeighborhoodInInvite: inviteConfig.includeNeighborhood,
      inviteConfig,
    }]);
    setBook(old => ({ ...old, ...notes }));
    setDirty(false);
  }

  async function buildHtmlBundle(targetTheme: YearBookTheme) {
    const res = await ctx.invoke('life_year_book_export', [{
      ...period,
      format: 'html',
      theme: targetTheme,
      selectedPhotoIds,
      selectedMilestoneIds,
      selectedJournalTs,
      includeNeighborhood: neighborhoodEnabled === true && includeNeighborhoodInExport,
      petName: displayPet,
      includeImages: true,
      deferImages: true,
    }]);
    const content = await bindBookImages(ctx, res, 'hd', setStatus);
    return { content, filename: res.filename, mime: res.mime };
  }

  function triggerDownload(content: string, mime: string, filename: string) {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function run(action: 'save' | 'invite' | 'html' | 'markdown' | 'preview', themeOverride?: YearBookTheme) {
    const useTheme = themeOverride ?? theme;
    setBusy(true);
    setStatus('正在整理年鉴…');
    try {
      await save();
      if (action === 'save') {
        setStatus('年鉴标题、寄语、邀请配置与收录清单已保存。');
      } else if (action === 'invite') {
        const result = await ctx.invoke('life_year_book_invite', [{
          key,
          prompt,
          inviteConfig,
          includeNeighborhoodInInvite: neighborhoodEnabled === true && inviteConfig.includeNeighborhood,
          ownerNote,
          selectedMilestoneIds,
        }]);
        setWaiting(result.delivered ? result.invitedAt : undefined);
        setStatus(result.delivered ? `邀请已送达，你的寄语也已同步至纪念墙，正在等${displayPet}落笔…` : '邀请未送达，请稍后重试。');
      } else if (action === 'markdown') {
        const res = await ctx.invoke('life_year_book_export', [{
          ...period,
          format: 'markdown',
          theme: useTheme,
          selectedPhotoIds,
          selectedMilestoneIds,
          selectedJournalTs,
          includeNeighborhood: neighborhoodEnabled === true && includeNeighborhoodInExport,
          petName: displayPet,
          includeImages: false,
        }]);
        triggerDownload(res.content, res.mime, res.filename);
        setStatus('已导出 ' + res.filename);
      } else {
        const built = await buildHtmlBundle(useTheme);
        if (action === 'preview') {
          setPreviewModal({ html: built.content, filename: built.filename, theme: useTheme });
          setStatus('已打开精装预览。');
        } else {
          triggerDownload(built.content, built.mime, built.filename);
          setStatus('已生成 ' + built.filename);
        }
      }
    } catch (e) {
      setStatus(toErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className="cw-stack cw-bond cw-year" disabled={busy}>
      {/* 周期切换与全局保存入口 */}
      <div className="cw-card cw-stack-sm" style={{ padding: '14px 16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="cw-chips">
            {book.availableYears.map(year => (
              <button key={year} type="button" className={`cw-chip${!custom && key === year ? ' is-active' : ''}`}
                onClick={() => { if (year === key) setCustom(false); else switchPeriod({ year }); }}>
                {year} 年
              </button>
            ))}
            <button type="button" className={`cw-chip${custom ? ' is-active' : ''}`} onClick={() => setCustom(true)}>
              自定义周期
            </button>
          </div>
          <div className="cw-chips" style={{ gap: 8 }}>
            <span style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>{book.from} — {book.to}</span>
            <button
              type="button"
              className={`cw-btn is-sm${dirty ? ' is-primary' : ''}`}
              disabled={!dirty || autoSaving}
              onClick={() => void run('save')}
            >
              {autoSaving ? '自动保存中…' : dirty ? '保存全部更改' : '已保存'}
            </button>
          </div>
        </div>
        {custom && (
          <div className="cw-chips">
            <input className="cw-input" aria-label="起始日期" type="date" value={from} onChange={e => setFrom(e.target.value)} />
            <span style={{ color: 'var(--cw-ink-3)' }}>至</span>
            <input className="cw-input" aria-label="结束日期" type="date" value={to} onChange={e => setTo(e.target.value)} />
            <button type="button" className="cw-btn is-sm is-primary" disabled={!from || !to || from > to}
              onClick={() => switchPeriod({ from, to })}>查看这段时光</button>
          </div>
        )}
      </div>

      {/* 精装封面总览卡 */}
      <section className="cw-card cw-stack-sm cw-year-cover">
        <div className="cw-year-kicker">✦ 朝暮温 · 夕拾温 · 时光年鉴 ✦</div>
        <h2>{book.title || '时光年鉴'}</h2>
        <div className="cw-year-stats">
          {numbers.map(([label, n]) => (
            <div key={label} className="cw-year-stat-card">
              <b>{n}</b>
              <span>{label}</span>
            </div>
          ))}
        </div>
        <div className="cw-year-weather-pill">{weather}</div>
      </section>

      {/* 脚步与烟火年度榜（可折叠） */}
      <CollapsibleSection title="脚步与烟火 · 漫游与小灶年度榜" icon={<Compass size={15} />} defaultOpen={false}>
        <div className="cw-grid-2">
          <section className="cw-card cw-stack-sm cw-year-board">
            <div className="cw-card-head" style={{ marginBottom: 4 }}>
              <h3 className="cw-card-title"><Compass size={15} /> 城中漫游年度榜</h3>
              <span className="cw-pill tone-accent">{book.outing.total} 趟</span>
            </div>
            <div className="cw-chips">
              <span className="cw-pill">同游 {book.outing.together} 趟</span>
              <span className="cw-pill">独行 {book.outing.solo} 趟</span>
              <span className="cw-pill">拾物 {book.outing.keepsakeCount} 件</span>
              <span className="cw-pill">旅拍 {book.outing.photoCount} 张</span>
            </div>
            {book.outing.topPlaces.length ? (
              <ol className="cw-year-rank">
                {book.outing.topPlaces.map((p, i) => (
                  <li key={p.name}>
                    <span className="cw-year-rank-no">{i + 1}</span>
                    <span className="cw-year-rank-name">{p.name}</span>
                    <b>{p.count} 次</b>
                  </li>
                ))}
              </ol>
            ) : <small>这段时间还没有漫游足迹。</small>}
          </section>

          <section className="cw-card cw-stack-sm cw-year-board">
            <div className="cw-card-head" style={{ marginBottom: 4 }}>
              <h3 className="cw-card-title"><Utensils size={15} /> 朝暮小灶年度榜</h3>
              <span className="cw-pill tone-warn">{book.dining.total} 顿</span>
            </div>
            <div className="cw-chips">
              <span className="cw-pill">共餐 {book.dining.together} 顿</span>
              <span className="cw-pill">下厨 {book.dining.cooked} 顿</span>
              <span className="cw-pill">彩蛋 {book.dining.secretCount} 个</span>
              <span className="cw-pill tone-accent">
                风味契合 {book.dining.tasteMatch === null ? '待探索' : `${book.dining.tasteMatch}%`}
              </span>
            </div>
            <small>灵魂风味：{book.dining.soulFlavor}</small>
            {book.dining.topDishes.length ? (
              <ol className="cw-year-rank">
                {book.dining.topDishes.map((d, i) => (
                  <li key={d.name}>
                    <span className="cw-year-rank-no">{i + 1}</span>
                    <span className="cw-year-rank-name">{d.name}</span>
                    <b>{d.count} 次</b>
                  </li>
                ))}
              </ol>
            ) : <small>这段时间还没有开灶记菜。</small>}
            {book.dining.topRated.length > 0 && (
              <div className="cw-chips">
                {book.dining.topRated.map(r => (
                  <span key={r.name} className="cw-pill">{r.name} ★{r.rating.toFixed(1)}</span>
                ))}
              </div>
            )}
          </section>
        </div>
      </CollapsibleSection>

      {/* 珍藏的纪念（自由勾选 + 分页 + 全文展开，零截断） */}
      <CollapsibleSection
        title={`珍藏的纪念 · 已收录 ${selectedMilestones.length} / ${book.allMilestones.length}`}
        icon={<CalendarHeart size={15} />}
        defaultOpen={false}
        actions={
          <button type="button" className="cw-btn is-sm" disabled={!book.allMilestones.length}
            onClick={() => setPickingKind('milestones')}>
            <SlidersHorizontal size={13} /> 挑选收录纪念
          </button>
        }
      >
        <div className="cw-stack-sm">
          {!selectedMilestones.length ? (
            <div className="cw-empty">
              {book.allMilestones.length ? '当前未勾选任何纪念卡，可点右上角「挑选收录纪念」自由选择。' : '这段时光里还没有纪念卡片。'}
            </div>
          ) : (
            <>
              <div className="cw-stack-sm">
                {pagedMilestones.map(m => (
                  <article key={m.id} className="cw-year-story-card">
                    <div className="cw-year-story-head">
                      <span className="cw-pill tone-accent">{m.date}</span>
                      <strong>{m.title}</strong>
                      <button type="button" className="cw-btn is-sm is-ghost" style={{ marginLeft: 'auto' }}
                        onClick={() => edit({ selectedMilestoneIds: selectedMilestoneIds.filter(id => id !== m.id) })}>
                        移出本册
                      </button>
                    </div>
                    {m.notes && m.notes.length > 0 ? (
                      <div className="cw-year-thread">
                        {m.notes.map((n, idx) => (
                          <div key={idx} className={`cw-year-bubble${n.author === 'companion' ? ' is-companion' : ''}`}>
                            <div className="cw-year-bubble-meta">
                              <b>{n.author === 'companion' ? `${petName || '她'}的寄语` : '我的寄语'}</b>
                              {n.mood && <span className="cw-pill">{n.mood}</span>}
                              {n.at && <small>{n.at.slice(0, 10)}</small>}
                            </div>
                            <ExpandableText text={n.text} />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <ExpandableText text={m.text || '（暂无寄语）'} />
                    )}
                  </article>
                ))}
              </div>
              {selectedMilestones.length > listPageSize && (
                <PaginationBar page={safeMsPage} pageSize={listPageSize} totalItems={selectedMilestones.length}
                  onPageChange={setMsPage} unitLabel="张" />
              )}
            </>
          )}
        </div>
      </CollapsibleSection>

      {/* 手记拾光（自由勾选 + 分页 + 全文展开，零截断） */}
      <CollapsibleSection
        title={`手记拾光 · 已收录 ${selectedJournals.length} / ${book.allJournals.length}`}
        icon={<FileText size={15} />}
        defaultOpen={false}
        actions={
          <button type="button" className="cw-btn is-sm" disabled={!book.allJournals.length}
            onClick={() => setPickingKind('journals')}>
            <SlidersHorizontal size={13} /> 挑选收录手记
          </button>
        }
      >
        <div className="cw-stack-sm">
          {!selectedJournals.length ? (
            <div className="cw-empty">
              {book.allJournals.length ? '当前未勾选任何手记，可点右上角「挑选收录手记」自由选择。' : '这段时光里还没有生活手记。'}
            </div>
          ) : (
            <>
              <div className="cw-grid-2">
                {pagedJournals.map(j => (
                  <article key={j.ts} className="cw-year-story-card">
                    <div className="cw-year-story-head">
                      <span className="cw-pill tone-accent">{j.date}</span>
                      {j.kind && <span className="cw-pill">{j.kind}</span>}
                      <button type="button" className="cw-btn is-sm is-ghost" style={{ marginLeft: 'auto' }}
                        onClick={() => edit({ selectedJournalTs: selectedJournalTs.filter(t => t !== j.ts) })}>
                        移出本册
                      </button>
                    </div>
                    <ExpandableText text={j.text} />
                  </article>
                ))}
              </div>
              {selectedJournals.length > listPageSize && (
                <PaginationBar page={safeJnPage} pageSize={listPageSize} totalItems={selectedJournals.length}
                  onPageChange={setJnPage} unitLabel="篇" />
              )}
            </>
          )}
        </div>
      </CollapsibleSection>

      {/* 精选相册（折叠 + 分页） */}
      <PhotoWall ctx={ctx} book={book} change={ids => edit({ selectedPhotoIds: ids })} />

      {/* 朝暮邻里 · 同期共同回忆（可自由开关是否纳入导出或发给本宠的年度回信邀请） */}
      <NeighborMemoriesSection
        ctx={ctx}
        neighborhoodEnabled={neighborhoodEnabled === true}
        mode="yearbook"
        petName={displayPet}
        from={book.from}
        to={book.to}
        includeInExport={includeNeighborhoodInExport}
        onToggleIncludeInExport={toggleNeighborhoodExport}
        includeInInvite={inviteConfig.includeNeighborhood}
        onToggleIncludeInInvite={next => editInviteConfig({ includeNeighborhood: next }, true)}
        onLoaded={setNeighborResult}
      />

      {/* 给明年的我们（双人信笺，默认展开） */}
      <CollapsibleSection title="给明年的我们 · 双人年度信笺" icon={<Mail size={15} />} defaultOpen>
        <div className="cw-stack-sm">
          <label className="cw-stack-sm" style={{ gap: 4 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>年鉴标题</span>
            <input className="cw-input" value={title} maxLength={80} onChange={e => edit({ title: e.target.value })} />
          </label>
          <div className="cw-grid-2">
            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12.5, fontWeight: 600 }}>我的寄语（同步保存进纪念墙）</span>
              <textarea className="cw-input" rows={6} value={ownerNote} placeholder={`明年这个时候，我们会在哪里？写下想对${displayPet}说的话…`}
                onChange={e => edit({ ownerNote: e.target.value })} />
            </label>
            <div className="cw-stack-sm" style={{ gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>{displayPet}的回信</span>
                {book.companionMood && <span className="cw-pill tone-accent">{book.companionMood}</span>}
              </div>
              <div className="cw-year-letter">
                {book.companionNote ? (
                  <ExpandableText text={book.companionNote} threshold={260} lines={7} />
                ) : (
                  `给${displayPet}留一页空白，邀请${displayPet}结合整段时光写一封亲笔回信。`
                )}
              </div>
            </div>
          </div>
          <input className="cw-input" aria-label="寄语引子" placeholder="可选引子：比如「还记得我们第一次去海洋馆那天吗？」"
            value={prompt} maxLength={2000} onChange={e => setPrompt(e.target.value)} />

          <CollapsibleSection
            compact
            title={`自定义发给${displayPet}的邀请正文与预览`}
            icon={<SlidersHorizontal size={13} />}
            defaultOpen={false}
            actions={
              <button
                type="button"
                className="cw-btn is-sm is-ghost"
                onClick={() => editInviteConfig({ ...DEFAULT_YEARBOOK_INVITE_CONFIG })}
              >
                <RotateCcw size={12} /> 恢复默认
              </button>
            }
          >
            <div className="cw-stack-sm">
              <div className="cw-chips" style={{ gap: 8 }}>
                {([
                  ['includeStats', '时光坐标统计'],
                  ['includeOuting', '漫游年度榜'],
                  ['includeDining', '小灶年度榜'],
                  ['includeMilestones', '已勾选纪念线索'],
                  ['includeOwnerNote', '我的寄语'],
                  ...(neighborhoodEnabled === true ? [['includeNeighborhood', '同期朝暮邻里回忆'] as const] : []),
                ] as const).map(([field, label]) => {
                  const on = inviteConfig[field] === true;
                  return (
                    <button
                      key={field}
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      className={`cw-year-toggle${on ? ' is-checked' : ''}`}
                      onClick={() => editInviteConfig({ [field]: !on }, true)}
                    >
                      <span className="cw-year-toggle-box" aria-hidden="true">
                        {on && <Check size={11} strokeWidth={3} />}
                      </span>
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>开头邀请语</span>
                <textarea
                  className="cw-input"
                  rows={2}
                  maxLength={2000}
                  value={inviteConfig.intro}
                  onChange={e => editInviteConfig({ intro: e.target.value })}
                />
              </label>

              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>回忆与写作引导（留空则不附带）</span>
                <textarea
                  className="cw-input"
                  rows={3}
                  maxLength={4000}
                  value={inviteConfig.guidance}
                  onChange={e => editInviteConfig({ guidance: e.target.value })}
                />
              </label>

              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>额外叮嘱（选填，例如跨年特别想聊的话题或语气要求）</span>
                <textarea
                  className="cw-input"
                  rows={2}
                  maxLength={2000}
                  placeholder={`比如：跨年倒计时快到了，可以多写点你对明年的小期待，别太拘谨～`}
                  value={inviteConfig.closing}
                  onChange={e => editInviteConfig({ closing: e.target.value })}
                />
              </label>

              <div className="cw-stack-sm" style={{ gap: 4 }}>
                <div className="cw-outing-row">
                  <span style={{ fontSize: 12, fontWeight: 600 }}>
                    最终发给{displayPet}的完整邀请正文预览（共 {invitePreviewText.length} 字）
                  </span>
                  {loadingNeighborPreview && <small>正在加载同期邻里共同回忆摘要…</small>}
                </div>
                <pre
                  className="cw-card"
                  style={{
                    margin: 0,
                    padding: '10px 12px',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    fontSize: 12,
                    lineHeight: 1.65,
                    fontFamily: 'inherit',
                    background: 'var(--cw-surface-muted)',
                    maxHeight: 280,
                    overflow: 'auto',
                  }}
                >
                  {invitePreviewText}
                </pre>
                <small>预览内容与点击「邀请{displayPet}写年度回信」后实际投递的正文完全一致；末尾回写纪念卡编号由系统自动保留，确保回信不会写丢。</small>
              </div>
            </div>
          </CollapsibleSection>

          <div className="cw-chips">
            <button type="button" className="cw-btn is-primary" disabled={!dirty} onClick={() => void run('save')}>
              保存年鉴
            </button>
            <button type="button" className="cw-btn" disabled={!!waiting} onClick={() => void run('invite')}>
              <Send size={14} /> {waiting ? `正在等${displayPet}落笔…` : `邀请${displayPet}写年度回信`}
            </button>
          </div>
          <small>邀请会把上方预览的完整正文交给{displayPet}；你的寄语与{displayPet}的回信都会双向保存在纪念墙里。</small>
        </div>
      </CollapsibleSection>

      {/* 装订与归档 */}
      <CollapsibleSection title="装订、预览与归档" icon={<BookOpen size={15} />} defaultOpen>
        <div className="cw-stack-sm">
          <div className="cw-chips">
            {(['cream', 'starry'] as const).map(t => (
              <button key={t} type="button" className={`cw-chip${t === theme ? ' is-active' : ''}`}
                onClick={() => setTheme(t)}>
                {t === 'cream' ? '暖纸手账风' : '星空跨年风'}
              </button>
            ))}
          </div>
          <div className="cw-chips">
            <button type="button" className="cw-btn" onClick={() => void run('preview')}>
              <Eye size={14} /> 应用内精装预览
            </button>
            <button type="button" className="cw-btn is-primary" onClick={() => void run('html')}>
              <Download size={14} /> 下载精装 HTML
            </button>
            <button type="button" className="cw-btn" onClick={() => void run('markdown')}>
              Markdown 归档
            </button>
          </div>
          <small>导出完整收录你勾选的全部纪念、手记与高清相片（零截断），支持在弹窗内直接预览、打印或另存 PDF。</small>
        </div>
      </CollapsibleSection>

      {(status || dirty || autoSaving) && (
        <div className={`cw-year-savebar${dirty ? ' is-dirty' : ''}`} role="status">
          <span>
            {autoSaving
              ? '正在自动保存年鉴偏好…'
              : status || '有尚未保存的年鉴修改（标题、寄语、勾选清单或邀请文案），点右侧按钮一键保存。'}
          </span>
          {dirty && (
            <button type="button" className="cw-btn is-sm is-primary" disabled={busy || autoSaving} onClick={() => void run('save')}>
              保存全部修改
            </button>
          )}
        </div>
      )}

      {pickingKind === 'milestones' && (
        <SelectionPickerModal<YearBookMilestoneItem>
          title="挑选收录进年鉴的纪念卡片"
          items={book.allMilestones}
          selectedKeys={selectedMilestoneIds}
          getKey={m => m.id}
          getSearchText={m => `${m.date} ${m.title} ${m.text}`}
          renderItem={m => (
            <>
              <div className="cw-year-pick-head">
                <span className="cw-pill tone-accent">{m.date}</span>
                <strong>{m.title}</strong>
              </div>
              <div className="cw-year-pick-excerpt">{m.text || '（暂无寄语）'}</div>
            </>
          )}
          onCancel={() => setPickingKind(null)}
          onConfirm={keys => { edit({ selectedMilestoneIds: keys }); setPickingKind(null); }}
        />
      )}

      {pickingKind === 'journals' && (
        <SelectionPickerModal<YearBookJournalItem>
          title="挑选收录进年鉴的生活手记"
          items={book.allJournals}
          selectedKeys={selectedJournalTs}
          getKey={j => j.ts}
          getSearchText={j => `${j.date} ${j.kind ?? ''} ${j.text}`}
          renderItem={j => (
            <>
              <div className="cw-year-pick-head">
                <span className="cw-pill tone-accent">{j.date}</span>
                {j.kind && <span className="cw-pill">{j.kind}</span>}
              </div>
              <div className="cw-year-pick-excerpt">{j.text}</div>
            </>
          )}
          onCancel={() => setPickingKind(null)}
          onConfirm={keys => { edit({ selectedJournalTs: keys }); setPickingKind(null); }}
        />
      )}

      {previewModal && (
        <HtmlPreviewModal
          title={title || '时光年鉴'}
          theme={previewModal.theme}
          html={previewModal.html}
          busy={busy}
          onSwitchTheme={nextTheme => {
            setTheme(nextTheme);
            void run('preview', nextTheme);
          }}
          onDownload={() => triggerDownload(previewModal.html, 'text/html;charset=utf-8', previewModal.filename)}
          onClose={() => setPreviewModal(null)}
        />
      )}
    </fieldset>
  );
}

export function YearBookPanel(props: Props) {
  const [period, setPeriod] = useState<YearBookPeriod>({});
  const [initial, setInitial] = useState<YearBookOverview>();
  const [error, setError] = useState('');
  const { ctx } = props;
  useEffect(() => {
    let live = true;
    setError('');
    ctx.invoke('life_year_book_overview', [period]).then(result => {
      if (live && !ctx.signal.aborted) setInitial(result);
    }).catch(e => { if (live) setError(toErrorMessage(e)); });
    return () => { live = false; };
  }, [period, ctx]);
  return <>
    {error && <div className="cw-banner is-error" role="alert">{error} <button type="button" className="cw-btn is-sm" onClick={() => setPeriod({})}>返回今年</button></div>}
    {initial ? <YearEditor key={initial.key} {...props} initial={initial} switchPeriod={setPeriod} />
      : !error && <div className="cw-empty">正在翻阅这一年的回忆…</div>}
  </>;
}
