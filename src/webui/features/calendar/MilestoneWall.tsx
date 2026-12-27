/**
 * 双向纪念墙与纪念卡片编辑器组件：
 * 被日历页「纪念墙」子页签与「关系与画像」页共享复用。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  BookOpen,
  CalendarHeart,
  Check,
  Edit3,
  Heart,
  Image as ImageIcon,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { formatFriendlyDay, toErrorMessage } from '../../api/client';
import type {
  MilestoneCard,
  MilestoneKind,
  MilestoneTheme,
  MilestonesListPayload,
  StudioGalleryRecord,
  StudioImggenOverview,
  WebUiPanelContext,
} from '../../api/types';
import { GalleryPickerModal } from '../../components/GalleryPickerModal';
import { PaginationBar } from '../../components/PaginationBar';
import { getThumbCache, runWithConcurrency, setThumbCache } from '../../utils/viewCache';
import { collectMilestoneNotes, MilestoneDetailModal } from './MilestoneDetailModal';
import { matchesMilestoneKind } from './milestoneFilter.ts';

const KIND_LABELS: Record<MilestoneKind, string> = {
  anniversary: '每年纪念日',
  moment: '纪念卡片',
  countdown: '倒数日',
};

const THEME_LABELS: Record<MilestoneTheme, string> = {
  rose: '玫瑰火漆',
  amber: '琥珀暖灯',
  sage: '青苔手账',
  plum: '丁香夜读',
};

interface MilestoneWallProps {
  ctx: WebUiPanelContext;
  /** 动态角色称呼，缺省为「她」。 */
  petName?: string;
  /** 精简模式用于嵌入关系页，仅展示前若干张卡片并提供跳去完整纪念墙入口。 */
  compact?: boolean;
  defaultDate?: string;
  onJumpDate?: (date: string) => void;
  onOpenFullWall?: () => void;
  onChanged?: () => void;
}

export function MilestoneWall({
  ctx,
  petName = '她',
  compact = false,
  defaultDate,
  onJumpDate,
  onOpenFullWall,
  onChanged,
}: MilestoneWallProps) {
  const [data, setData] = useState<MilestonesListPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [notice, setNotice] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);

  const [kindFilter, setKindFilter] = useState<'all' | MilestoneKind>('all');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(12);

  /** 新建 / 编辑抽屉状态 */
  const [editorOpen, setEditorOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string>('');
  const [dateInput, setDateInput] = useState<string>(defaultDate || new Date().toISOString().slice(0, 10));
  const [titleInput, setTitleInput] = useState<string>('');
  const [kindInput, setKindInput] = useState<MilestoneKind>('anniversary');
  const [repeatInput, setRepeatInput] = useState<boolean>(true);
  const [themeInput, setThemeInput] = useState<MilestoneTheme>('rose');
  const [userNoteInput, setUserNoteInput] = useState<string>('');
  const [rememberInput, setRememberInput] = useState<boolean>(true);
  const [coverGalleryIdInput, setCoverGalleryIdInput] = useState<string>('');
  const [galleryList, setGalleryList] = useState<StudioGalleryRecord[]>([]);
  const [galleryThumbs, setGalleryThumbs] = useState<Record<string, string>>({});
  const [coverPickerOpen, setCoverPickerOpen] = useState<boolean>(false);
  const [detailCardId, setDetailCardId] = useState<string | null>(null);
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  const [quickAppendCardId, setQuickAppendCardId] = useState<string | null>(null);
  const [quickAppendText, setQuickAppendText] = useState<string>('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await ctx.invoke<MilestonesListPayload>('milestones_list');
      if (!ctx.signal.aborted) {
        setData(res);
        if (!defaultDate && res.today && !editingId) {
          setDateInput(res.today);
        }
      }
    } catch (err) {
      if (!ctx.signal.aborted) setError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted) setLoading(false);
    }
  }, [ctx, defaultDate, editingId]);

  useEffect(() => {
    void load();
  }, [load]);

  const thumbInflightRef = useRef<Set<string>>(new Set());

  const ensureGalleryThumb = useCallback(async (id: string) => {
    if (!id) return '';
    const cached = getThumbCache(id);
    if (cached) {
      setGalleryThumbs((prev) => (prev[id] ? prev : { ...prev, [id]: cached }));
      return cached;
    }
    if (thumbInflightRef.current.has(id)) return '';
    thumbInflightRef.current.add(id);
    try {
      const res = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_gallery_image', [id, 'thumb']);
      if (!ctx.signal.aborted && res?.ok && res.dataUrl) {
        setThumbCache(id, res.dataUrl);
        setGalleryThumbs((prev) => (prev[id] ? prev : { ...prev, [id]: res.dataUrl! }));
        return res.dataUrl;
      }
    } catch {
      // 忽略单张加载失败
    } finally {
      thumbInflightRef.current.delete(id);
    }
    return '';
  }, [ctx]);

  const loadGalleryChoices = useCallback(async () => {
    try {
      const ov = await ctx.invoke<StudioImggenOverview>('studio_imggen_overview');
      if (!ctx.signal.aborted && Array.isArray(ov?.gallery)) {
        setGalleryList(ov.gallery);
      }
    } catch {
      // 未开启生图工坊时静默忽略
    }
  }, [ctx]);

  useEffect(() => {
    if (!data?.items) return;
    let cancelled = false;
    const ids = [...new Set(data.items.map((card) => card.coverGalleryId).filter((id): id is string => Boolean(id)))];
    if (ids.length === 0) return;
    void runWithConcurrency(
      ids,
      3,
      () => cancelled || ctx.signal.aborted,
      async (id) => {
        await ensureGalleryThumb(id);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [data, ensureGalleryThumb, ctx.signal]);

  useEffect(() => {
    if (!coverPickerOpen) return;
    let cancelled = false;
    const prioritized = [
      ...galleryList.filter((g) => g.date === dateInput),
      ...galleryList.filter((g) => g.date !== dateInput),
    ].slice(0, 16);
    void runWithConcurrency(
      prioritized,
      3,
      () => cancelled || ctx.signal.aborted,
      async (g) => {
        await ensureGalleryThumb(g.id);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [coverPickerOpen, galleryList, dateInput, ensureGalleryThumb, ctx.signal]);

  const openCreate = (seedDate?: string) => {
    setEditingId('');
    setDateInput(seedDate || defaultDate || data?.today || new Date().toISOString().slice(0, 10));
    setTitleInput('');
    setKindInput('anniversary');
    setRepeatInput(true);
    setThemeInput('rose');
    setUserNoteInput('');
    setRememberInput(true);
    setCoverGalleryIdInput('');
    setCoverPickerOpen(false);
    setEditorOpen(true);
    void loadGalleryChoices();
    setNotice('');
    setError('');
  };

  const openEdit = (card: MilestoneCard) => {
    setEditingId(card.id);
    setDateInput(card.date);
    setTitleInput(card.title);
    setKindInput(card.kind === 'moment' && card.repeatYearly ? 'anniversary' : card.kind);
    setRepeatInput(card.kind === 'anniversary' || card.repeatYearly);
    setThemeInput(card.theme);
    setUserNoteInput(card.userNote || '');
    setRememberInput(Boolean(card.memoryId));
    setCoverGalleryIdInput(card.coverGalleryId || '');
    setCoverPickerOpen(false);
    setEditorOpen(true);
    void loadGalleryChoices();
    setNotice('');
    setError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!titleInput.trim() || !dateInput) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await ctx.invoke<MilestonesListPayload>('milestones_save', [{
        ...(editingId ? { id: editingId } : {}),
        date: dateInput,
        title: titleInput.trim(),
        kind: kindInput,
        repeatYearly: repeatInput,
        theme: themeInput,
        userNote: userNoteInput.trim(),
        remember: rememberInput,
        coverGalleryId: coverGalleryIdInput,
      }]);
      setData((prev) => ({
        items: res.items,
        upcoming: res.upcoming,
        today: prev?.today || dateInput,
      }));
      setEditorOpen(false);
      setNotice(editingId ? '纪念卡片已更新。' : '纪念卡片已收进纪念墙。');
      onChanged?.();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (card: MilestoneCard) => {
    if (ctx.ui?.confirm) {
      const ok = await ctx.ui.confirm({
        title: `删除纪念卡片「${card.title}」？`,
        body: '删除后仅移出纪念墙，不会影响已写入记忆库的原文。',
      });
      if (!ok) return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await ctx.invoke<MilestonesListPayload>('milestones_delete', [card.id]);
      setData((prev) => ({
        items: res.items,
        upcoming: res.upcoming,
        today: prev?.today || '',
      }));
      setNotice(`已删除「${card.title}」。`);
      if (detailCardId === card.id) setDetailCardId(null);
      onChanged?.();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAppendUserNote = async (cardId: string, text: string) => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await ctx.invoke<MilestonesListPayload>('milestones_append_note', [{ id: cardId, text }]);
      setData((prev) => ({
        items: res.items,
        upcoming: res.upcoming,
        today: prev?.today || '',
      }));
      setNotice('已追加一条新寄语（原寄语完整保留）。');
      onChanged?.();
    } catch (err) {
      setError(toErrorMessage(err));
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateEntry = async (cardId: string, entryId: string, text: string) => {
    setSaving(true);
    setError('');
    try {
      const res = await ctx.invoke<MilestonesListPayload>('milestones_entry_update', [{ cardId, entryId, text }]);
      setData((prev) => ({
        items: res.items,
        upcoming: res.upcoming,
        today: prev?.today || '',
      }));
      onChanged?.();
    } catch (err) {
      setError(toErrorMessage(err));
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (cardId: string, entryId: string) => {
    setSaving(true);
    setError('');
    try {
      const res = await ctx.invoke<MilestonesListPayload>('milestones_entry_delete', [{ cardId, entryId }]);
      setData((prev) => ({
        items: res.items,
        upcoming: res.upcoming,
        today: prev?.today || '',
      }));
      onChanged?.();
    } catch (err) {
      setError(toErrorMessage(err));
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const handleInvite = async (opts: { cardId?: string; date?: string; title?: string }) => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await ctx.invoke<{ delivered: boolean; date: string }>('milestones_invite', [opts]);
      if (res.delivered) {
        setNotice(
          opts.cardId
            ? `已邀请${petName}为「${opts.title || '这张卡片'}」补写她的寄语，写好后会自动更新。`
            : `已邀请${petName}为 ${res.date} 写一张纪念卡片，写好后会自动出现在纪念墙。`,
        );
      } else {
        setError(`邀请未能送达${petName}（宿主未确认投递），请检查实例状态后重试。`);
      }
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const items = data?.items ?? [];
  const upcoming = data?.upcoming ?? [];

  const filtered = useMemo(() => {
    if (kindFilter === 'all') return items;
    return items.filter((item) => matchesMilestoneKind(item, kindFilter));
  }, [items, kindFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleItems = useMemo(() => {
    if (compact) return filtered.slice(0, 6);
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [compact, filtered, safePage, pageSize]);

  return (
    <div className="cw-stack-sm">
      {error && <div className="cw-banner is-error">{error}</div>}
      {notice && <div className="cw-banner">{notice}</div>}

      {/* 顶部工具条 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        {!compact ? (
          <div className="cw-chips">
            {(['all', 'anniversary', 'moment', 'countdown'] as const).map((k) => (
              <button
                key={k}
                type="button"
                className={`cw-chip${kindFilter === k ? ' is-active' : ''}`}
                onClick={() => {
                  setKindFilter(k);
                  setPage(1);
                }}
              >
                {k === 'all' ? '全部' : KIND_LABELS[k]}
                <span className="cw-chip-count">
                  {k === 'all' ? items.length : items.filter((item) => matchesMilestoneKind(item, k)).length}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>
            共珍藏 <b>{items.length}</b> 张纪念卡片
            {upcoming.length > 0 && ` · 近期临近 ${upcoming.length} 个`}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="cw-btn is-sm is-primary"
            onClick={() => openCreate()}
          >
            <Plus size={13} /> 写纪念卡片
          </button>
          <button
            type="button"
            className="cw-btn is-sm"
            disabled={saving}
            onClick={() => void handleInvite({ date: defaultDate || data?.today })}
          >
            <Send size={13} /> 邀请{petName}写一张
          </button>
          {compact && onOpenFullWall && (
            <button
              type="button"
              className="cw-btn is-sm is-ghost"
              onClick={onOpenFullWall}
            >
              打开完整纪念墙
            </button>
          )}
        </div>
      </div>

      {/* 即将到来 / 倒数日横条 */}
      {upcoming.length > 0 && (
        <div className="cw-milestone-upcoming">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: 'var(--cw-accent-strong)' }}>
            <CalendarHeart size={14} /> 即将到来（30 天内）
          </div>
          <div className="cw-chips" style={{ marginTop: 6 }}>
            {upcoming.slice(0, compact ? 4 : 8).map((u) => (
              <button
                key={`${u.id}-${u.nextDate}`}
                type="button"
                className="cw-chip"
                onClick={() => onJumpDate?.(u.nextDate)}
                title={`点击定位到 ${u.nextDate}`}
              >
                <span>{u.label}</span>
                <span className="cw-pill tone-danger" style={{ padding: '1px 7px', fontSize: 11 }}>
                  {u.daysLeft === 0 ? '就是今天' : `还有 ${u.daysLeft} 天`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 新建 / 编辑卡片表单 */}
      {editorOpen && (
        <form className="cw-card cw-stack-sm" onSubmit={(e) => void handleSubmit(e)}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              {editingId ? '编辑纪念卡片' : '写一张新的纪念卡片'}
            </div>
            <button
              type="button"
              className="cw-btn is-sm is-ghost"
              onClick={() => setEditorOpen(false)}
            >
              取消
            </button>
          </div>

          <div className="cw-grid-2" style={{ gap: 10 }}>
            <label className="cw-field">
              <span>日期</span>
              <input
                type="date"
                className="cw-input"
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                required
              />
            </label>
            <label className="cw-field">
              <span>卡片标题</span>
              <input
                type="text"
                className="cw-input"
                maxLength={80}
                placeholder="例如：一起折腾出工作台、相伴纪念日…"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                required
              />
            </label>
          </div>

          <div className="cw-grid-2" style={{ gap: 10 }}>
            <label className="cw-field">
              <span>类型</span>
              <select
                className="cw-select"
                value={kindInput}
                onChange={(e) => {
                  const next = e.target.value as MilestoneKind;
                  setKindInput(next);
                  setRepeatInput(next === 'anniversary');
                }}
              >
                <option value="anniversary">每年纪念日（自动算周年）</option>
                <option value="moment">单次纪念卡片</option>
                <option value="countdown">未来倒数日</option>
              </select>
            </label>
            <label className="cw-field">
              <span>印章色系</span>
              <select
                className="cw-select"
                value={themeInput}
                onChange={(e) => setThemeInput(e.target.value as MilestoneTheme)}
              >
                {Object.entries(THEME_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="cw-field">
            <span>我想留下的话（可选，写完也可以邀请{petName}补一句）</span>
            <textarea
              className="cw-textarea"
              rows={3}
              maxLength={800}
              placeholder="写下这一天最想记住的心情、细节或小约定…"
              value={userNoteInput}
              onChange={(e) => setUserNoteInput(e.target.value)}
            />
          </label>

          {/* 可选相册封面联动 */}
          <div className="cw-stack-sm" style={{ gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12.5, color: 'var(--cw-ink-2)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <ImageIcon size={13} /> 纪念卡片封面图（可选，从生图相册挑选）
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                {coverGalleryIdInput && (
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    onClick={() => setCoverGalleryIdInput('')}
                  >
                    清除封面
                  </button>
                )}
                <button
                  type="button"
                  className="cw-btn is-sm is-ghost"
                  disabled={galleryList.length === 0}
                  onClick={() => setCoverPickerOpen(true)}
                >
                  {galleryList.length ? `按分类从相册挑选（${galleryList.length}）` : '暂未发现相册图'}
                </button>
              </div>
            </div>
            {coverGalleryIdInput && galleryThumbs[coverGalleryIdInput] && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <img
                  src={galleryThumbs[coverGalleryIdInput]}
                  alt="已选封面"
                  style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--cw-accent)' }}
                />
                <span className="cw-time">已选中封面图</span>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--cw-ink-2)' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={repeatInput}
                  onChange={(e) => {
                    const yearly = e.target.checked;
                    setRepeatInput(yearly);
                    if (kindInput !== 'countdown') setKindInput(yearly ? 'anniversary' : 'moment');
                  }}
                />
                每年同月同日循环亮起
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={rememberInput}
                  onChange={(e) => setRememberInput(e.target.checked)}
                />
                同步珍藏进长期记忆
              </label>
            </div>
            <button type="submit" className="cw-btn is-sm is-primary" disabled={saving || !titleInput.trim()}>
              {saving ? '保存中…' : '保存纪念卡片'}
            </button>
          </div>
        </form>
      )}

      {/* 卡片墙主体 */}
      {loading && !data ? (
        <div className="cw-empty" style={{ padding: '26px 12px' }}>正在翻开纪念墙…</div>
      ) : visibleItems.length === 0 ? (
        <div className="cw-empty" style={{ padding: '28px 16px' }}>
          还没有纪念卡片；点击上方「写纪念卡片」或「邀请{petName}写一张」，把值得珍藏的日子定格下来吧。
        </div>
      ) : (
        <div className="cw-milestone-grid">
          {visibleItems.map((card) => {
            const notes = collectMilestoneNotes(card);
            const hasCompanionNote = notes.some((n) => n.author === 'companion');
            const isExpanded = Boolean(expandedCards[card.id]);
            const shouldFold = notes.length > 2 && !isExpanded;
            const shownNotes = shouldFold ? [notes[0], notes[notes.length - 1]] : notes;
            const hiddenCount = shouldFold ? notes.length - 2 : 0;
            return (
              <article key={card.id} className={`cw-milestone-card tone-${card.theme}`}>
                <div className="cw-milestone-head">
                  <div style={{ minWidth: 0 }}>
                    <div className="cw-milestone-title">{card.title}</div>
                    <div className="cw-time" style={{ marginTop: 2 }}>
                      <button
                        type="button"
                        className="cw-link-btn"
                        onClick={() => onJumpDate?.(card.date)}
                        title="跳转到这一天的月历"
                      >
                        {formatFriendlyDay(card.date)}（{card.date}）
                      </button>
                    </div>
                  </div>
                  <div className="cw-chips" style={{ justifyContent: 'flex-end' }}>
                    <span className="cw-pill tone-accent">{KIND_LABELS[card.kind]}</span>
                    {card.repeatYearly && <span className="cw-pill">每年</span>}
                  </div>
                </div>

                {card.coverGalleryId && galleryThumbs[card.coverGalleryId] && (
                  <div
                    style={{
                      borderRadius: 10,
                      overflow: 'hidden',
                      maxHeight: 200,
                      cursor: 'pointer',
                      border: '1px solid var(--cw-border)',
                    }}
                    onClick={() => setDetailCardId(card.id)}
                    title="点开时光画册查看大图与全部寄语"
                  >
                    <img
                      src={galleryThumbs[card.coverGalleryId]}
                      alt={card.title}
                      style={{ width: '100%', maxHeight: 200, objectFit: 'cover', display: 'block' }}
                    />
                  </div>
                )}

                {shownNotes.map((n, idx) => (
                  <div key={n.key} className="cw-stack-sm" style={{ gap: 8 }}>
                    <div className={`cw-milestone-note${n.author === 'companion' ? ' is-companion' : ''}`}>
                      <div className="cw-milestone-note-label" style={{ justifyContent: 'space-between' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                          {n.author === 'companion' ? (
                            <>
                              <Sparkles size={11} /> {petName}的寄语
                            </>
                          ) : (
                            <>
                              <Heart size={11} /> 你的寄语
                            </>
                          )}
                          {n.dateLabel && (
                            <span style={{ fontWeight: 400, opacity: 0.72 }}>{n.dateLabel}</span>
                          )}
                          {n.mood && (
                            <span className="cw-pill" style={{ padding: '1px 7px', fontSize: 10.5 }}>
                              {n.mood}
                            </span>
                          )}
                        </span>
                      </div>
                      <p className="cw-prose" style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{n.text}</p>
                    </div>
                    {shouldFold && idx === 0 && (
                      <button
                        type="button"
                        className="cw-milestone-more-btn"
                        onClick={() => setExpandedCards((prev) => ({ ...prev, [card.id]: true }))}
                      >
                        展开中间其余 {hiddenCount} 条双人寄语（共 {notes.length} 条）
                      </button>
                    )}
                  </div>
                ))}

                {notes.length > 2 && isExpanded && (
                  <button
                    type="button"
                    className="cw-milestone-more-btn"
                    onClick={() => setExpandedCards((prev) => ({ ...prev, [card.id]: false }))}
                  >
                    收起中间寄语
                  </button>
                )}

                {quickAppendCardId === card.id && (
                  <div className="cw-stack-sm" style={{ gap: 6 }}>
                    <textarea
                      className="cw-textarea"
                      rows={2}
                      maxLength={800}
                      autoFocus
                      placeholder="补写一句此刻的新感受（保留原寄语不覆盖）..."
                      value={quickAppendText}
                      onChange={(e) => setQuickAppendText(e.target.value)}
                    />
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                      <button
                        type="button"
                        className="cw-btn is-sm is-ghost"
                        onClick={() => {
                          setQuickAppendCardId(null);
                          setQuickAppendText('');
                        }}
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        className="cw-btn is-sm is-primary"
                        disabled={saving || !quickAppendText.trim()}
                        onClick={async () => {
                          await handleAppendUserNote(card.id, quickAppendText.trim());
                          setQuickAppendCardId(null);
                          setQuickAppendText('');
                        }}
                      >
                        <Check size={12} /> 追加
                      </button>
                    </div>
                  </div>
                )}

                <div className="cw-milestone-foot">
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="cw-btn is-sm is-ghost"
                      disabled={saving}
                      onClick={() => {
                        setQuickAppendCardId(quickAppendCardId === card.id ? null : card.id);
                        setQuickAppendText('');
                      }}
                    >
                      <Plus size={12} /> 补一句
                    </button>
                    <button
                      type="button"
                      className="cw-btn is-sm is-ghost"
                      disabled={saving}
                      onClick={() => void handleInvite({ cardId: card.id, date: card.date, title: card.title })}
                    >
                      <Send size={12} /> {hasCompanionNote ? '请她续写' : '邀请她补一句'}
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="cw-btn is-sm is-ghost"
                      onClick={() => setDetailCardId(card.id)}
                      title="打开完整时光册"
                    >
                      <BookOpen size={12} />
                    </button>
                    <button
                      type="button"
                      className="cw-btn is-sm is-ghost"
                      onClick={() => openEdit(card)}
                      title="编辑卡片信息"
                    >
                      <Edit3 size={12} />
                    </button>
                    <button
                      type="button"
                      className="cw-btn is-sm is-danger"
                      disabled={saving}
                      onClick={() => void handleDelete(card)}
                      title="删除"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {!compact && (
        <PaginationBar
          page={safePage}
          pageSize={pageSize}
          totalItems={filtered.length}
          unitLabel="张卡片"
          pageSizeOptions={[6, 12, 24]}
          onPageChange={(next) => setPage(next)}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setPage(1);
          }}
        />
      )}
      {detailCardId && (() => {
        const activeCard = items.find((c) => c.id === detailCardId);
        if (!activeCard) return null;
        return (
          <MilestoneDetailModal
            card={activeCard}
            coverUrl={activeCard.coverGalleryId ? galleryThumbs[activeCard.coverGalleryId] : undefined}
            ctx={ctx}
            petName={petName}
            busy={saving}
            onClose={() => setDetailCardId(null)}
            onAppendUserNote={handleAppendUserNote}
            onInviteCompanion={(c) => handleInvite({ cardId: c.id, date: c.date, title: c.title })}
            onUpdateEntry={handleUpdateEntry}
            onDeleteEntry={handleDeleteEntry}
          />
        );
      })()}
      {coverPickerOpen && (
        <GalleryPickerModal
          ctx={ctx}
          title="为纪念卡片挑选封面图"
          records={[
            ...galleryList.filter((g) => g.date === dateInput),
            ...galleryList.filter((g) => g.date !== dateInput),
          ]}
          mode="single"
          selectedIds={coverGalleryIdInput ? [coverGalleryIdInput] : []}
          defaultCategory="photo"
          clearLabel="清除封面"
          onClear={() => {
            setCoverGalleryIdInput('');
            setCoverPickerOpen(false);
          }}
          onCancel={() => setCoverPickerOpen(false)}
          onConfirm={(ids) => {
            const id = ids[0] || '';
            setCoverGalleryIdInput(id);
            if (id && !galleryThumbs[id]) {
              void ensureGalleryThumb(id);
            }
            setCoverPickerOpen(false);
          }}
        />
      )}
    </div>
  );
}
