/**
 * 通用相册分类分页选择器弹窗：
 * - 支持按用途分类筛选（工坊出图 / Q版现画 / 物件现画 / 房间底图 / 全部）与关键词检索；
 * - 支持分页浏览与当前页按需懒加载缩略图（大相册不卡顿）；
 * - 同时支持单选（小房间挂画、纪念卡片封面、AI 现画参考图）与多选（试画工坊附加参考图）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Image as ImageIcon, Search, X } from 'lucide-react';
import { getThumbCache, runWithConcurrency, setThumbCache } from '../utils/viewCache';
import { useEscapeClose } from '../utils/hooks';
import type {
  StudioGalleryCategory,
  StudioGalleryRecord,
  StudioImggenOverviewPayload,
  WebUiPanelContext,
} from '../api/types';

export type GalleryCategoryFilter = 'all' | StudioGalleryCategory;

export const GALLERY_CATEGORY_LABELS: Record<StudioGalleryCategory, string> = {
  photo: '工坊出图',
  chibi: 'Q版现画',
  room_object: '物件现画',
  room_bg: '房间底图',
  neighborhood: '邻里珍藏',
};

export const GALLERY_CATEGORY_TABS: ReadonlyArray<{ id: GalleryCategoryFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'photo', label: '工坊出图' },
  { id: 'neighborhood', label: '邻里珍藏' },
  { id: 'chibi', label: 'Q版现画' },
  { id: 'room_object', label: '物件现画' },
  { id: 'room_bg', label: '房间底图' },
];

/** 归一化历史记录用途分类（老记录缺省一律归为工坊常规出图 photo）。 */
export function normalizeGalleryCategory(rec: Pick<StudioGalleryRecord, 'category'>): StudioGalleryCategory {
  if (rec.category === 'chibi' || rec.category === 'room_object' || rec.category === 'room_bg' || rec.category === 'neighborhood') {
    return rec.category;
  }
  return 'photo';
}

export interface GalleryPickerModalProps {
  ctx: WebUiPanelContext;
  title: string;
  /** 可选：调用方已有相册记录列表时直接传入，避免重复拉取；不传则弹窗自动读取。 */
  records?: StudioGalleryRecord[];
  mode: 'single' | 'multi';
  maxSelect?: number;
  quickPick?: boolean;
  selectedIds: string[];
  /** 可选：限制允许选择并展示的相册分类，避免选中后端拒收的素材类型。 */
  allowedCategories?: StudioGalleryCategory[];
  /** 可选：已存在的图片 ID（灰显标记已添加、不可重复选择，且不重复扣减本次 maxSelect）。 */
  excludedIds?: string[];
  defaultCategory?: GalleryCategoryFilter;
  /** 可选：单选场景底部左侧提供清除/恢复自动选项（例如相框自动挂最新图、纪念卡片清除封面）。 */
  clearLabel?: string;
  onClear?: () => void;
  onCancel: () => void;
  onConfirm: (selectedIds: string[], selectedRecords: StudioGalleryRecord[]) => void;
}

const PAGE_SIZE = 18;

export function GalleryPickerModal({
  ctx,
  title,
  records,
  mode,
  maxSelect = 3,
  quickPick = false,
  selectedIds,
  allowedCategories,
  excludedIds,
  defaultCategory = 'photo',
  clearLabel,
  onClear,
  onCancel,
  onConfirm,
}: GalleryPickerModalProps) {
  const [loadedRecords, setLoadedRecords] = useState<StudioGalleryRecord[]>(records ?? []);
  const [loadingList, setLoadingList] = useState<boolean>(!records);
  const allowedSet = useMemo(
    () => (allowedCategories?.length ? new Set<StudioGalleryCategory>(allowedCategories) : null),
    [allowedCategories],
  );
  const excludedSet = useMemo(() => new Set<string>(excludedIds ?? []), [excludedIds]);
  const initialCategory: GalleryCategoryFilter = allowedSet
    ? (defaultCategory !== 'all' && allowedSet.has(defaultCategory)
      ? defaultCategory
      : allowedCategories!.length === 1 ? allowedCategories![0] : 'all')
    : defaultCategory;
  const [category, setCategory] = useState<GalleryCategoryFilter>(initialCategory);
  const [sortMode, setSortMode] = useState<'newest' | 'starred'>('newest');
  const [profileFilter, setProfileFilter] = useState<string>('all');
  const [query, setQuery] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [picked, setPicked] = useState<string[]>(selectedIds);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const inflightRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (records) {
      setLoadedRecords(records);
      setLoadingList(false);
      return;
    }
    let alive = true;
    const load = async () => {
      setLoadingList(true);
      try {
        const res = await ctx.invoke<StudioImggenOverviewPayload>('studio_imggen_overview');
        if (alive && !ctx.signal.aborted && Array.isArray(res?.gallery)) {
          setLoadedRecords(res.gallery);
        }
      } catch {
        // 忽略未启用生图工坊时的拉取错误
      } finally {
        if (alive && !ctx.signal.aborted) setLoadingList(false);
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [ctx, records]);

  const visibleRecords = useMemo(
    () => (allowedSet ? loadedRecords.filter((r) => allowedSet.has(normalizeGalleryCategory(r))) : loadedRecords),
    [loadedRecords, allowedSet],
  );

  const hasNeighborhood = useMemo(
    () => visibleRecords.some((r) => normalizeGalleryCategory(r) === 'neighborhood'),
    [visibleRecords],
  );

  const visibleTabs = useMemo(() => {
    if (!allowedSet) {
      return GALLERY_CATEGORY_TABS.filter((tab) => tab.id !== 'neighborhood' || hasNeighborhood);
    }
    return GALLERY_CATEGORY_TABS.filter((tab) =>
      tab.id === 'all' ? allowedSet.size > 1 : allowedSet.has(tab.id),
    );
  }, [allowedSet, hasNeighborhood]);

  const counts = useMemo(() => {
    const map: Record<GalleryCategoryFilter, number> = {
      all: visibleRecords.length,
      photo: 0,
      neighborhood: 0,
      chibi: 0,
      room_object: 0,
      room_bg: 0,
    };
    for (const r of visibleRecords) {
      map[normalizeGalleryCategory(r)] += 1;
    }
    return map;
  }, [visibleRecords]);

  const profileKeyOf = (r: StudioGalleryRecord): string => (r.profileId || r.profileName || 'unknown').trim() || 'unknown';

  const profileOptions = useMemo(() => {
    const buckets = new Map<string, { id: string; label: string; count: number }>();
    for (const r of visibleRecords) {
      if (category !== 'all' && normalizeGalleryCategory(r) !== category) continue;
      const key = profileKeyOf(r);
      const cur = buckets.get(key);
      if (cur) {
        cur.count += 1;
      } else {
        buckets.set(key, { id: key, label: r.profileName || r.profileId || '未知档案', count: 1 });
      }
    }
    return [...buckets.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'zh-CN'));
  }, [visibleRecords, category]);

  const effectiveProfileFilter = useMemo(
    () => (profileFilter === 'all' || profileOptions.some((o) => o.id === profileFilter) ? profileFilter : 'all'),
    [profileFilter, profileOptions],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = visibleRecords.filter((r) => {
      if (category !== 'all' && normalizeGalleryCategory(r) !== category) return false;
      if (effectiveProfileFilter !== 'all' && profileKeyOf(r) !== effectiveProfileFilter) return false;
      if (!q) return true;
      const hay = `${r.filename} ${r.date} ${r.profileName} ${r.model} ${r.prompt} ${r.characters.join(' ')} ${r.outfits.join(' ')} ${r.scene}`.toLowerCase();
      return hay.includes(q);
    });
    // 全站相册挑图默认按拍摄时间从新到旧排序，支持一键切换收藏优先。
    return list.sort((a, b) => {
      if (sortMode === 'starred') {
        const starDiff = Number(Boolean(b.starred)) - Number(Boolean(a.starred));
        if (starDiff !== 0) return starDiff;
      }
      const timeDiff = (b.createdAt || 0) - (a.createdAt || 0);
      if (timeDiff !== 0) return timeDiff;
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
  }, [visibleRecords, category, effectiveProfileFilter, query, sortMode]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  const ensureThumb = useCallback(async (id: string) => {
    if (inflightRef.current.has(id)) return;
    const cached = getThumbCache(id);
    if (cached) {
      setThumbs((prev) => (prev[id] ? prev : { ...prev, [id]: cached }));
      return;
    }
    inflightRef.current.add(id);
    try {
      const res = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_gallery_image', [id, 'thumb']);
      if (!ctx.signal.aborted && res?.ok && res.dataUrl) {
        setThumbCache(id, res.dataUrl);
        setThumbs((prev) => (prev[id] ? prev : { ...prev, [id]: res.dataUrl! }));
      }
    } catch {
      // 忽略单张加载失败
    } finally {
      inflightRef.current.delete(id);
    }
  }, [ctx]);

  useEffect(() => {
    let cancelled = false;
    void runWithConcurrency(
      pageItems,
      3,
      () => cancelled || ctx.signal.aborted,
      async (rec) => {
        if (!thumbs[rec.id]) {
          await ensureThumb(rec.id);
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [pageItems, thumbs, ensureThumb, ctx.signal]);

  const togglePick = (id: string) => {
    if (excludedSet.has(id)) return;
    if (mode === 'single') {
      setPicked([id]);
      return;
    }
    setPicked((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= maxSelect) return prev;
      return [...prev, id];
    });
  };

  useEscapeClose(true, onCancel);

  const handleConfirm = () => {
    const byId = new Map(visibleRecords.map((r) => [r.id, r]));
    const safeIds = picked.filter((id) => !excludedSet.has(id) && byId.has(id));
    const recs = safeIds.map((id) => byId.get(id)).filter((r): r is StudioGalleryRecord => Boolean(r));
    onConfirm(safeIds, recs);
  };

  return (
    <div className="cw-studio-lightbox" onClick={onCancel}>
      <div
        className="cw-card cw-stack-sm"
        style={{
          width: 'min(94vw, 760px)',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          background: 'var(--cw-surface)',
          color: 'var(--cw-ink)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <b style={{ fontSize: 15 }}>
            {title}
            {mode === 'multi' && (
              <span className="cw-time" style={{ marginLeft: 8, fontWeight: 400 }}>
                已选 {picked.length}{Number.isFinite(maxSelect) && `/${maxSelect}`}
                {quickPick && ' · 可多选，双击单张直接添加'}
              </span>
            )}
          </b>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className={`cw-chip${sortMode === 'newest' ? ' is-active' : ''}`}
              onClick={() => { setSortMode('newest'); setPage(1); }}
            >
              按时间最新
            </button>
            <button
              type="button"
              className={`cw-chip${sortMode === 'starred' ? ' is-active' : ''}`}
              onClick={() => { setSortMode('starred'); setPage(1); }}
            >
              收藏优先
            </button>
            <button type="button" className="cw-btn is-sm is-ghost" onClick={onCancel}>
              <X size={14} />
            </button>
          </div>
        </div>

        {/* 分类筛选 + 搜索栏 */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="cw-chips">
            {visibleTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`cw-chip${category === tab.id ? ' is-active' : ''}`}
                onClick={() => {
                  setCategory(tab.id);
                  setPage(1);
                }}
              >
                {tab.label} <span className="cw-chip-count">{counts[tab.id]}</span>
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              className="cw-input"
              style={{ width: 'auto', minWidth: 140, maxWidth: 200, height: 30, padding: '0 8px', fontSize: 12 }}
              aria-label="按生图档案筛选"
              value={effectiveProfileFilter}
              onChange={(e) => {
                setProfileFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">全部档案（{counts[category]}）</option>
              {profileOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}（{opt.count}）
                </option>
              ))}
            </select>
            <div className="cw-search-box" style={{ minWidth: 160, maxWidth: 220 }}>
              <Search size={13} className="cw-search-icon" />
              <input
                type="text"
                className="cw-input has-icon"
                placeholder="搜提示词 / 档案 / 日期…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>
        </div>

        {/* 图片网格 */}
        <div style={{ flex: 1, overflowY: 'auto', minHeight: 220, paddingRight: 2 }}>
          {loadingList ? (
            <div className="cw-empty">正在读取相册…</div>
          ) : pageItems.length === 0 ? (
            <div className="cw-empty">
              {counts.all === 0 ? '相册里还没有生成过图片。' : '当前分类或搜索条件下暂无匹配图片。'}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))', gap: 8 }}>
              {pageItems.map((rec) => {
                const excluded = excludedSet.has(rec.id);
                const idx = picked.indexOf(rec.id);
                const selected = idx >= 0;
                const cat = normalizeGalleryCategory(rec);
                const thumb = thumbs[rec.id];
                return (
                  <button
                    key={rec.id}
                    type="button"
                    disabled={excluded}
                    onClick={() => togglePick(rec.id)}
                    onDoubleClick={() => {
                      if (excluded) return;
                      if (mode === 'single' || (quickPick && picked.every((id) => id === rec.id))) {
                        onConfirm([rec.id], [rec]);
                      }
                    }}
                    title={`${excluded ? '[已添加] ' : ''}${rec.date} · ${GALLERY_CATEGORY_LABELS[cat]}\n${rec.prompt}`}
                    style={{
                      position: 'relative',
                      padding: 0,
                      borderRadius: 8,
                      overflow: 'hidden',
                      border: selected ? '2px solid var(--cw-accent)' : '1px solid var(--cw-border)',
                      background: 'var(--cw-surface-muted)',
                      cursor: excluded ? 'not-allowed' : 'pointer',
                      opacity: excluded ? 0.55 : 1,
                      textAlign: 'left',
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    <div
                      style={{
                        width: '100%',
                        aspectRatio: '1 / 1',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                        background: 'var(--cw-surface-muted)',
                      }}
                    >
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={rec.prompt}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      ) : (
                        <ImageIcon size={18} style={{ color: 'var(--cw-ink-3)' }} />
                      )}
                    </div>
                    <div
                      style={{
                        padding: '4px 6px',
                        fontSize: 10.5,
                        color: 'var(--cw-ink-2)',
                        background: 'var(--cw-surface)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        width: '100%',
                      }}
                    >
                      {rec.date.slice(5)} · {rec.prompt || rec.filename}
                    </div>
                    {cat !== 'photo' && (
                      <span
                        style={{
                          position: 'absolute',
                          left: 4,
                          top: 4,
                          padding: '1px 5px',
                          borderRadius: 999,
                          fontSize: 9.5,
                          background: 'var(--cw-media-glass)',
                          color: 'var(--cw-media-ink)',
                        }}
                      >
                        {GALLERY_CATEGORY_LABELS[cat]}
                      </span>
                    )}
                    {excluded && (
                      <span
                        style={{
                          position: 'absolute',
                          right: 4,
                          top: 4,
                          padding: '1px 6px',
                          borderRadius: 999,
                          background: 'var(--cw-media-glass)',
                          color: 'var(--cw-media-ink)',
                          fontSize: 10,
                          fontWeight: 600,
                        }}
                      >
                        已添加
                      </span>
                    )}
                    {selected && !excluded && (
                      <span
                        style={{
                          position: 'absolute',
                          right: 4,
                          top: 4,
                          minWidth: 20,
                          height: 20,
                          padding: '0 5px',
                          borderRadius: 999,
                          background: 'var(--cw-accent-strong)',
                          color: 'var(--cw-accent-ink)',
                          fontSize: 11,
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {mode === 'multi' ? idx + 1 : <Check size={12} />}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 底部翻页与操作栏 */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            paddingTop: 6,
            borderTop: '1px solid var(--cw-border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {clearLabel && onClear && (
              <button
                type="button"
                className="cw-btn is-sm is-ghost"
                onClick={onClear}
              >
                {clearLabel}
              </button>
            )}
            <span className="cw-time">共 {filtered.length} 张</span>
            {totalPages > 1 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <button
                  type="button"
                  className="cw-btn is-sm is-ghost"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={13} />
                </button>
                <span className="cw-time">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  className="cw-btn is-sm is-ghost"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="cw-btn is-sm is-ghost" onClick={onCancel}>
              取消
            </button>
            <button
              type="button"
              className="cw-btn is-sm is-primary"
              disabled={(mode === 'single' || quickPick) && picked.length === 0}
              onClick={handleConfirm}
            >
              确认选择{mode === 'multi' ? `（${picked.length}）` : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
