import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDownUp,
  BookOpen,
  Calendar as CalendarIcon,
  Check,
  Edit3,
  Heart,
  Maximize2,
  Minimize2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { MilestoneCard, MilestoneKind, WebUiPanelContext } from '../../api/types';
import { confirmAction, useEscapeClose } from '../../utils/hooks';
import { fetchFullGalleryImage, getFullImageCache } from '../../utils/viewCache';

export type MilestoneNoteSortOrder = 'asc' | 'desc';

export interface NormalizedMilestoneNote {
  key: string;
  entryId?: string;
  author: 'user' | 'companion';
  text: string;
  mood?: string;
  dateLabel: string;
  sortMs: number;
  editableEntry: boolean;
}

const SORT_STORAGE_KEY = 'cw.milestone.noteSort';

function readStoredSortOrder(): MilestoneNoteSortOrder {
  try {
    return window.localStorage.getItem(SORT_STORAGE_KEY) === 'desc' ? 'desc' : 'asc';
  } catch {
    return 'asc';
  }
}

function saveStoredSortOrder(order: MilestoneNoteSortOrder): void {
  try {
    window.localStorage.setItem(SORT_STORAGE_KEY, order);
  } catch {
    // 忽略受限存储环境错误
  }
}

function parseTimestampMs(raw?: string, fallback?: string): number {
  const tryParse = (s?: string): number => {
    const t = (s || '').trim();
    if (!t) return NaN;
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return Date.parse(`${t}T00:00:00Z`);
    return Date.parse(t);
  };
  const primary = tryParse(raw);
  if (Number.isFinite(primary)) return primary;
  const fb = tryParse(fallback);
  return Number.isFinite(fb) ? fb : 0;
}

const KIND_LABELS: Record<MilestoneKind, string> = {
  anniversary: '纪念日',
  moment: '纪念卡片',
  countdown: '倒数日',
};

function formatDateTag(raw?: string, fallback?: string): string {
  const s = (raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const ms = Date.parse(s);
  if (Number.isFinite(ms)) {
    const d = new Date(ms);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return fallback || '';
}

/** 将纪念卡片的初始寄语与后续时间线续写合并，并严格按真实落笔时间排序（默认从旧到新）。 */
export function collectMilestoneNotes(
  card: MilestoneCard,
  order: MilestoneNoteSortOrder = 'asc',
): NormalizedMilestoneNote[] {
  const list: Array<NormalizedMilestoneNote & { seq: number }> = [];
  let seq = 0;
  if (card.userNote?.trim()) {
    const ts = card.userUpdatedAt || card.createdAt || card.date;
    list.push({
      key: `legacy-user-${card.id}`,
      author: 'user',
      text: card.userNote.trim(),
      dateLabel: formatDateTag(ts, card.date),
      sortMs: parseTimestampMs(ts, card.date),
      editableEntry: false,
      seq: seq++,
    });
  }
  if (card.companionNote?.trim()) {
    const ts = card.companionUpdatedAt || card.createdAt || card.date;
    list.push({
      key: `legacy-companion-${card.id}`,
      author: 'companion',
      text: card.companionNote.trim(),
      mood: card.companionMood,
      dateLabel: formatDateTag(ts, card.date),
      sortMs: parseTimestampMs(ts, card.date),
      editableEntry: false,
      seq: seq++,
    });
  }
  if (Array.isArray(card.entries)) {
    for (const entry of card.entries) {
      if (!entry.text?.trim()) continue;
      list.push({
        key: `entry-${entry.id}`,
        entryId: entry.id,
        author: entry.author,
        text: entry.text.trim(),
        mood: entry.mood,
        dateLabel: formatDateTag(entry.createdAt, card.date),
        sortMs: parseTimestampMs(entry.createdAt, card.date),
        editableEntry: true,
        seq: seq++,
      });
    }
  }
  list.sort((a, b) => {
    const diff = a.sortMs - b.sortMs;
    if (diff !== 0) return order === 'asc' ? diff : -diff;
    return order === 'asc' ? a.seq - b.seq : b.seq - a.seq;
  });
  return list.map(({ seq: _seq, ...rest }) => rest);
}

interface MilestoneDetailModalProps {
  card: MilestoneCard;
  coverUrl?: string;
  ctx?: WebUiPanelContext;
  petName: string;
  busy?: boolean;
  onClose: () => void;
  onAppendUserNote: (cardId: string, text: string) => Promise<void>;
  onInviteCompanion: (card: MilestoneCard) => Promise<void>;
  onUpdateEntry?: (cardId: string, entryId: string, text: string) => Promise<void>;
  onDeleteEntry?: (cardId: string, entryId: string) => Promise<void>;
}

/**
 * 纪念卡片沉浸式时光画册弹窗：
 * - 有封面图：宽屏「左图右信」双栏（点图可切换纯享大图），窄屏自动切上下滚动；
 * - 无封面图：居中单栏信笺册；
 * - 有图无寄语：同样可打开看大图，右侧支持随时补写第一句。
 */
export function MilestoneDetailModal({
  card,
  coverUrl,
  ctx,
  petName,
  busy = false,
  onClose,
  onAppendUserNote,
  onInviteCompanion,
  onUpdateEntry,
  onDeleteEntry,
}: MilestoneDetailModalProps) {
  const [pureImage, setPureImage] = useState(false);
  const [fullCoverUrl, setFullCoverUrl] = useState<string>(() => (
    card.coverGalleryId ? (getFullImageCache(card.coverGalleryId)?.dataUrl ?? '') : ''
  ));
  const [sortOrder, setSortOrder] = useState<MilestoneNoteSortOrder>(() => readStoredSortOrder());
  const [composerOpen, setComposerOpen] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');

  useEffect(() => {
    const gid = card.coverGalleryId;
    if (!gid || !ctx) {
      setFullCoverUrl('');
      return;
    }
    const cached = getFullImageCache(gid)?.dataUrl;
    if (cached) {
      setFullCoverUrl(cached);
      return;
    }
    setFullCoverUrl('');
    let alive = true;
    void fetchFullGalleryImage(ctx, gid).then((hit) => {
      if (alive && !ctx.signal.aborted && hit?.dataUrl) {
        setFullCoverUrl(hit.dataUrl);
      }
    });
    return () => {
      alive = false;
    };
  }, [card.coverGalleryId, ctx]);

  const displayCoverUrl = fullCoverUrl || coverUrl;

  const notes = collectMilestoneNotes(card, sortOrder);
  const hasCompanionNote = notes.some((n) => n.author === 'companion');

  const toggleSortOrder = () => {
    const next: MilestoneNoteSortOrder = sortOrder === 'asc' ? 'desc' : 'asc';
    setSortOrder(next);
    saveStoredSortOrder(next);
  };

  const handleAppendSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const text = draftText.trim();
    if (!text || submitting) return;
    setSubmitting(true);
    try {
      await onAppendUserNote(card.id, text);
      setDraftText('');
      setComposerOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEntrySave = async (entryId: string) => {
    const text = editingText.trim();
    if (!text || !onUpdateEntry || submitting) return;
    setSubmitting(true);
    try {
      await onUpdateEntry(card.id, entryId, text);
      setEditingEntryId(null);
      setEditingText('');
    } finally {
      setSubmitting(false);
    }
  };

  useEscapeClose(true, onClose);

  const handleEntryDelete = async (entryId: string) => {
    if (!onDeleteEntry || submitting) return;
    if (!await confirmAction(ctx, '删除续写条目', '确认删除这条纪念卡片续写吗？删除后无法恢复。')) return;
    setSubmitting(true);
    try {
      await onDeleteEntry(card.id, entryId);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="cw-studio-lightbox" onClick={onClose}>
      <div
        className={`cw-milestone-book${displayCoverUrl ? ' has-cover' : ' is-text-only'}${pureImage && displayCoverUrl ? ' is-pure-image' : ''} tone-${card.theme}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 左侧：高清封面图（点图或按钮可一键切纯享看大图） */}
        {displayCoverUrl && (
          <div className="cw-milestone-book-media">
            <img
              src={displayCoverUrl}
              alt={card.title}
              className="cw-milestone-book-img"
              onClick={() => setPureImage((v) => !v)}
              title={pureImage ? '点击恢复双栏信笺' : '点击切换纯享大图'}
            />
            <div className="cw-milestone-book-media-bar">
              <button
                type="button"
                className="cw-room-decor-btn"
                onClick={() => setPureImage((v) => !v)}
                title={pureImage ? '显示右侧寄语时间线' : '收起右侧纯享看大图'}
              >
                {pureImage ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                {pureImage ? '显示寄语' : '纯享大图'}
              </button>
              {pureImage && (
                <button
                  type="button"
                  className="cw-room-decor-btn"
                  onClick={onClose}
                  title="关闭"
                >
                  <X size={13} /> 关闭
                </button>
              )}
            </div>
          </div>
        )}

        {/* 右侧（或无图时主栏）：双人时光信笺时间线 */}
        {(!pureImage || !displayCoverUrl) && (
          <div className="cw-milestone-book-letter">
            <div className="cw-milestone-book-head">
              <div style={{ minWidth: 0 }}>
                <div className="cw-milestone-book-title">{card.occurrenceLabel || card.title}</div>
                <div className="cw-milestone-book-meta">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <CalendarIcon size={11} /> {card.date}
                  </span>
                  <span className="cw-pill tone-accent" style={{ padding: '1px 7px', fontSize: 10.5 }}>
                    {KIND_LABELS[card.kind]}
                  </span>
                  {card.repeatYearly && (
                    <span className="cw-pill" style={{ padding: '1px 7px', fontSize: 10.5 }}>
                      每年纪念
                    </span>
                  )}
                  <span className="cw-pill" style={{ padding: '1px 7px', fontSize: 10.5 }}>
                    <BookOpen size={10} /> {notes.length} 条寄语
                  </span>
                  {notes.length > 1 && (
                    <button
                      type="button"
                      className="cw-btn is-sm is-ghost"
                      style={{ padding: '1px 7px', minHeight: 20, fontSize: 11 }}
                      onClick={toggleSortOrder}
                      title="切换寄语时间排序"
                    >
                      <ArrowDownUp size={10} /> {sortOrder === 'asc' ? '从旧到新' : '最新在前'}
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="cw-btn is-sm is-ghost"
                onClick={onClose}
                title="关闭"
                style={{ flexShrink: 0 }}
              >
                <X size={14} />
              </button>
            </div>

            <div className="cw-milestone-book-scroll">
              {notes.length === 0 ? (
                <div className="cw-milestone-book-empty">
                  这张纪念卡片还没有写下寄语，趁着此刻心动留一句吧，或者邀请{petName}先来写第一句~
                </div>
              ) : (
                <div className="cw-milestone-timeline">
                  {notes.map((n) => {
                    const isEditing = editingEntryId === n.entryId && Boolean(n.entryId);
                    return (
                      <div
                        key={n.key}
                        className={`cw-milestone-note${n.author === 'companion' ? ' is-companion' : ''}`}
                      >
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
                          {n.editableEntry && n.entryId && (onUpdateEntry || onDeleteEntry) && !isEditing && (
                            <span style={{ display: 'inline-flex', gap: 4 }}>
                              {onUpdateEntry && (
                                <button
                                  type="button"
                                  className="cw-btn is-sm is-ghost"
                                  style={{ padding: '1px 5px', minHeight: 20 }}
                                  disabled={submitting || busy}
                                  onClick={() => {
                                    setEditingEntryId(n.entryId!);
                                    setEditingText(n.text);
                                  }}
                                  title="编辑这条续写"
                                >
                                  <Edit3 size={11} />
                                </button>
                              )}
                              {onDeleteEntry && (
                                <button
                                  type="button"
                                  className="cw-btn is-sm is-ghost"
                                  style={{ padding: '1px 5px', minHeight: 20, color: 'var(--cw-danger)' }}
                                  disabled={submitting || busy}
                                  onClick={() => void handleEntryDelete(n.entryId!)}
                                  title="删除这条续写"
                                >
                                  <Trash2 size={11} />
                                </button>
                              )}
                            </span>
                          )}
                        </div>
                        {isEditing && n.entryId ? (
                          <div className="cw-stack-sm" style={{ gap: 6, marginTop: 4 }}>
                            <textarea
                              className="cw-textarea"
                              rows={3}
                              maxLength={20000}
                              value={editingText}
                              onChange={(e) => setEditingText(e.target.value)}
                            />
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                              <button
                                type="button"
                                className="cw-btn is-sm is-ghost"
                                onClick={() => {
                                  setEditingEntryId(null);
                                  setEditingText('');
                                }}
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                className="cw-btn is-sm is-primary"
                                disabled={submitting || !editingText.trim()}
                                onClick={() => void handleEntrySave(n.entryId!)}
                              >
                                <Check size={12} /> 保存
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="cw-prose" style={{ fontSize: 13, whiteSpace: 'pre-wrap', margin: 0 }}>
                            {n.text}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="cw-milestone-book-foot">
              {composerOpen ? (
                <form onSubmit={(e) => void handleAppendSubmit(e)} className="cw-stack-sm" style={{ gap: 8, width: '100%' }}>
                  <textarea
                    className="cw-textarea"
                    rows={3}
                    maxLength={20000}
                    autoFocus
                    placeholder="追加一条此刻的新感受（不会覆盖以前的寄语）..."
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                  />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                    <button
                      type="button"
                      className="cw-btn is-sm is-ghost"
                      disabled={submitting}
                      onClick={() => {
                        setComposerOpen(false);
                        setDraftText('');
                      }}
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      className="cw-btn is-sm is-primary"
                      disabled={submitting || !draftText.trim()}
                    >
                      <Check size={12} /> {submitting ? '写入中...' : '追加寄语'}
                    </button>
                  </div>
                </form>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, width: '100%', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="cw-btn is-sm is-primary"
                    disabled={busy || submitting}
                    onClick={() => setComposerOpen(true)}
                  >
                    <Plus size={12} /> 我也补一句
                  </button>
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    disabled={busy || submitting}
                    onClick={() => void onInviteCompanion(card)}
                  >
                    <Send size={12} /> {hasCompanionNote ? `请${petName}续写` : `邀请${petName}补一句`}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** 卡片预览态的单条长寄语折叠展示（点开时光册弹窗后仍保持完整全文不折叠）。 */
export function CollapsibleMilestoneText({
  text,
  compact = false,
}: {
  text: string;
  compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const maxLines = compact ? 3 : 4;
  const threshold = compact ? 120 : 160;
  const isLong = text.length > threshold || text.split('\n').length > maxLines;
  return (
    <div className="cw-milestone-note-body">
      <p
        className={`cw-prose cw-milestone-note-text${compact ? ' is-compact' : ''}${isLong && !expanded ? ' is-clamped' : ''}`}
      >
        {text}
      </p>
      {isLong && (
        <button
          type="button"
          className="cw-milestone-note-toggle"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? '收起全文' : `展开全文（共 ${text.length} 字）`}
        </button>
      )}
    </div>
  );
}
