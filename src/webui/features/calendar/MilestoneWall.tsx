/**
 * 双向纪念墙与纪念卡片编辑器组件：
 * 被日历页「纪念墙」子页签与「关系与画像」页共享复用。
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CalendarHeart,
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
import { PaginationBar } from '../../components/PaginationBar';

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
  const [lightbox, setLightbox] = useState<{ url: string; title: string; subtitle?: string } | null>(null);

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

  const ensureGalleryThumb = useCallback(async (id: string) => {
    if (!id) return '';
    try {
      const res = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_gallery_image', [id]);
      if (!ctx.signal.aborted && res?.ok && res.dataUrl) {
        setGalleryThumbs((prev) => (prev[id] ? prev : { ...prev, [id]: res.dataUrl! }));
        return res.dataUrl;
      }
    } catch {
      // 忽略单张加载失败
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
    for (const card of data.items) {
      if (card.coverGalleryId && !galleryThumbs[card.coverGalleryId]) {
        void ensureGalleryThumb(card.coverGalleryId);
      }
    }
  }, [data, galleryThumbs, ensureGalleryThumb]);

  useEffect(() => {
    if (!coverPickerOpen) return;
    const prioritized = [
      ...galleryList.filter((g) => g.date === dateInput),
      ...galleryList.filter((g) => g.date !== dateInput),
    ].slice(0, 16);
    for (const g of prioritized) {
      if (!galleryThumbs[g.id]) {
        void ensureGalleryThumb(g.id);
      }
    }
  }, [coverPickerOpen, galleryList, dateInput, galleryThumbs, ensureGalleryThumb]);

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
    setKindInput(card.kind);
    setRepeatInput(card.repeatYearly);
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
      onChanged?.();
    } catch (err) {
      setError(toErrorMessage(err));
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
    return items.filter((item) => item.kind === kindFilter);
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
                  {k === 'all' ? items.length : items.filter((i) => i.kind === k).length}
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: 'var(--cw-accent)' }}>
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
                  if (next === 'anniversary') setRepeatInput(true);
                  if (next === 'countdown') setRepeatInput(false);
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
                  onClick={() => setCoverPickerOpen((v) => !v)}
                >
                  {coverPickerOpen ? '收起相册' : galleryList.length ? `从相册挑选（${galleryList.length}）` : '暂未发现相册图'}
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
            {coverPickerOpen && galleryList.length > 0 && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))',
                  gap: 6,
                  padding: 8,
                  borderRadius: 'var(--cw-radius-sm)',
                  background: 'var(--cw-surface-muted)',
                  border: '1px solid var(--cw-border)',
                  maxHeight: 170,
                  overflowY: 'auto',
                }}
              >
                {[
                  ...galleryList.filter((g) => g.date === dateInput),
                  ...galleryList.filter((g) => g.date !== dateInput),
                ]
                  .slice(0, 16)
                  .map((g) => {
                    const thumb = galleryThumbs[g.id];
                    const active = coverGalleryIdInput === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setCoverGalleryIdInput(active ? '' : g.id);
                          setCoverPickerOpen(false);
                        }}
                        title={`${g.date} · ${g.prompt}`}
                        style={{
                          padding: 0,
                          aspectRatio: '1 / 1',
                          borderRadius: 6,
                          overflow: 'hidden',
                          cursor: 'pointer',
                          border: active ? '2px solid var(--cw-accent)' : '1px solid var(--cw-border)',
                          background: 'var(--cw-surface)',
                          position: 'relative',
                        }}
                      >
                        {thumb ? (
                          <img src={thumb} alt={g.filename} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <ImageIcon size={16} />
                        )}
                        {g.date === dateInput && (
                          <span
                            style={{
                              position: 'absolute',
                              bottom: 2,
                              right: 2,
                              fontSize: 9.5,
                              padding: '1px 4px',
                              borderRadius: 4,
                              background: 'var(--cw-accent)',
                              color: '#fff',
                            }}
                          >
                            当日
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--cw-ink-2)' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={repeatInput}
                  onChange={(e) => setRepeatInput(e.target.checked)}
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
          {visibleItems.map((card) => (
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
                  onClick={() => setLightbox({
                    url: galleryThumbs[card.coverGalleryId!],
                    title: `${card.title}（${card.date}）`,
                    subtitle: card.userNote || card.companionNote || undefined,
                  })}
                >
                  <img
                    src={galleryThumbs[card.coverGalleryId]}
                    alt={card.title}
                    style={{ width: '100%', maxHeight: 200, objectFit: 'cover', display: 'block' }}
                  />
                </div>
              )}

              {card.userNote && (
                <div className="cw-milestone-note">
                  <div className="cw-milestone-note-label">
                    <Heart size={11} /> 你的寄语
                  </div>
                  <p className="cw-prose" style={{ fontSize: 13 }}>{card.userNote}</p>
                </div>
              )}

              {card.companionNote && (
                <div className="cw-milestone-note is-companion">
                  <div className="cw-milestone-note-label">
                    <Sparkles size={11} /> {petName}的寄语
                    {card.companionMood && (
                      <span className="cw-pill" style={{ padding: '1px 7px', fontSize: 10.5 }}>
                        {card.companionMood}
                      </span>
                    )}
                  </div>
                  <p className="cw-prose" style={{ fontSize: 13 }}>{card.companionNote}</p>
                </div>
              )}

              <div className="cw-milestone-foot">
                <button
                  type="button"
                  className="cw-btn is-sm is-ghost"
                  disabled={saving}
                  onClick={() => void handleInvite({ cardId: card.id, date: card.date, title: card.title })}
                >
                  <Send size={12} /> {card.companionNote ? '请她续写' : '邀请她补一句'}
                </button>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    onClick={() => openEdit(card)}
                    title="编辑"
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
          ))}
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
      {lightbox && (
        <div className="cw-studio-lightbox" onClick={() => setLightbox(null)}>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              alignItems: 'center',
              maxWidth: 'min(92vw, 960px)',
              maxHeight: '90vh',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <img src={lightbox.url} alt={lightbox.title} style={{ maxHeight: '76vh' }} />
            <div
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: 'var(--cw-radius-md)',
                background: 'var(--cw-surface)',
                color: 'var(--cw-ink)',
                fontSize: 12,
              }}
            >
              <div style={{ fontWeight: 600 }}>{lightbox.title}</div>
              {lightbox.subtitle && (
                <div style={{ color: 'var(--cw-ink-2)', marginTop: 3, whiteSpace: 'pre-wrap' }}>{lightbox.subtitle}</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
