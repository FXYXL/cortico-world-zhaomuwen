/**
 * 通用记忆阅读与管理卡片：
 * 完整保留正文、感受、用户情绪与未完成约定；传入管理回调时支持一键锁定（Pin）、行内编辑、归档与删除。
 */
import { useState, type FormEvent, type ReactNode } from 'react';
import {
  Archive,
  ArchiveRestore,
  Edit3,
  Pin,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  KIND_META,
  daysFromDue,
  formatLocalDateTime,
  formatLocalDayKey,
  pickUserEmotion,
} from '../api/client';
import type { MemoryKind, MemoryRecordItem } from '../api/types';

export interface MemoryEditDraft {
  id: string;
  kind: MemoryKind;
  date: string;
  text: string;
  importance: number;
  tags: string;
  howIFelt: string;
  pinned: boolean;
}

interface MemoryCardProps {
  record: MemoryRecordItem;
  compact?: boolean;
  extraMeta?: ReactNode;
  footer?: ReactNode;
  onSelect?: (record: MemoryRecordItem) => void;
  onEdit?: (draft: MemoryEditDraft) => Promise<void>;
  onTogglePin?: (record: MemoryRecordItem, nextPinned: boolean) => Promise<void>;
  onToggleArchive?: (record: MemoryRecordItem, nextArchived: boolean) => Promise<void>;
  onDelete?: (record: MemoryRecordItem) => Promise<void>;
}

const EDITABLE_KINDS: MemoryKind[] = ['episode', 'fact', 'person', 'thread', 'self', 'rule'];

export function MemoryCard({
  record,
  compact = false,
  extraMeta,
  footer,
  onSelect,
  onEdit,
  onTogglePin,
  onToggleArchive,
  onDelete,
}: MemoryCardProps) {
  const [editing, setEditing] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [draftKind, setDraftKind] = useState<MemoryKind>(record.kind);
  const [draftDate, setDraftDate] = useState<string>(record.date || formatLocalDayKey(record.ts));
  const [draftText, setDraftText] = useState<string>(record.text);
  const [draftImp, setDraftImp] = useState<number>(Math.round((record.importance ?? 0.6) * 100));
  const [draftTags, setDraftTags] = useState<string>((record.tags || []).join(', '));
  const [draftFelt, setDraftFelt] = useState<string>(
    typeof record.details?.howIFelt === 'string' ? record.details.howIFelt : '',
  );
  const [draftPinned, setDraftPinned] = useState<boolean>(
    record.kind === 'rule' || record.details?.pinned === true,
  );

  const kindInfo = KIND_META[record.kind] ?? { label: record.kind, tone: 'fact', desc: '' };
  const emo = pickUserEmotion(record);
  const howIFelt = typeof record.details?.howIFelt === 'string' ? record.details.howIFelt.trim() : '';
  const isMusing = Array.isArray(record.tags) && record.tags.includes('musing');
  const isPinned = record.kind === 'rule' || record.details?.pinned === true;
  const isThread = record.kind === 'thread';
  const threadStatus = isThread ? String(record.details?.status || 'open') : '';
  const dueRaw = isThread && record.details?.due ? String(record.details.due) : '';
  const dueDays = isThread ? daysFromDue(dueRaw) : null;
  const visibleTags = (record.tags || []).filter((tag) => tag !== 'musing');
  const hasActions = Boolean(onEdit || onTogglePin || onToggleArchive || onDelete);

  let dueBadgeText = '';
  let dueTone = '';
  if (isThread && threadStatus !== 'done' && threadStatus !== 'dropped') {
    if (dueDays === null) {
      dueBadgeText = '未定日期';
      dueTone = 'tone-accent';
    } else if (dueDays > 0) {
      dueBadgeText = `已过期 ${dueDays} 天`;
      dueTone = 'tone-danger';
    } else if (dueDays === 0) {
      dueBadgeText = '就在今天';
      dueTone = 'tone-warn';
    } else {
      dueBadgeText = `还有 ${-dueDays} 天`;
      dueTone = 'tone-ok';
    }
  } else if (isThread && threadStatus === 'done') {
    dueBadgeText = '已完成';
    dueTone = 'tone-ok';
  } else if (isThread && threadStatus === 'dropped') {
    dueBadgeText = '已搁置';
  }

  const openEdit = () => {
    setDraftKind(record.kind);
    setDraftDate(record.date || formatLocalDayKey(record.ts));
    setDraftText(record.text);
    setDraftImp(Math.round((record.importance ?? 0.6) * 100));
    setDraftTags((record.tags || []).join(', '));
    setDraftFelt(typeof record.details?.howIFelt === 'string' ? record.details.howIFelt : '');
    setDraftPinned(record.kind === 'rule' || record.details?.pinned === true);
    setEditing(true);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onEdit || !draftText.trim()) return;
    setBusy(true);
    try {
      await onEdit({
        id: record.id,
        kind: draftKind,
        date: draftDate,
        text: draftText.trim(),
        importance: Math.max(0, Math.min(1, draftImp / 100)),
        tags: draftTags,
        howIFelt: draftFelt.trim(),
        pinned: draftKind === 'rule' ? true : draftPinned,
      });
      setEditing(false);
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className={`cw-memory-card${record.archived ? ' is-archived' : ''}`}
      data-emo={emo.label || undefined}
      style={{
        padding: compact ? '14px 16px 14px 18px' : undefined,
        cursor: onSelect && !editing ? 'pointer' : undefined,
      }}
      onClick={onSelect && !editing ? () => onSelect(record) : undefined}
    >
      <div className="cw-card-meta">
        <span className="cw-time">{formatLocalDateTime(record.ts)}</span>
        <span className={`cw-pill tone-${kindInfo.tone}`}>{kindInfo.label}</span>
        {isPinned && (
          <span className="cw-pill tone-warn" title="已锁定：永久豁免自动衰减与合并">
            <Pin size={10} /> 已锁定
          </span>
        )}
        {isMusing && <span className="cw-pill tone-violet">胡思乱想</span>}
        {emo.label && (
          <span className="cw-pill cw-emo-pill" data-emo={emo.label}>
            {emo.label}
            {emo.intensity > 0 && (
              <span className="cw-intensity-bar" title={`强度 ${Math.round(emo.intensity * 100)}%`}>
                <i style={{ width: `${Math.min(100, Math.round(emo.intensity * 100))}%` }} />
              </span>
            )}
          </span>
        )}
        {dueBadgeText && <span className={`cw-pill ${dueTone}`}>{dueBadgeText}</span>}
        {record.archived && <span className="cw-pill">已归档</span>}
        {extraMeta}
        <span className="cw-time" style={{ marginLeft: 'auto' }}>
          重要度 {Math.round((record.importance ?? 0) * 100)}%
        </span>
      </div>

      {editing ? (
        <form
          className="cw-stack-sm"
          style={{ marginTop: 8 }}
          onClick={(e) => e.stopPropagation()}
          onSubmit={(e) => void handleSaveEdit(e)}
        >
          <div className="cw-grid-2" style={{ gap: 8 }}>
            <label className="cw-field">
              <span>记忆类型</span>
              <select
                className="cw-select"
                value={draftKind}
                onChange={(e) => setDraftKind(e.target.value as MemoryKind)}
              >
                {EDITABLE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_META[k]?.label || k}
                  </option>
                ))}
              </select>
            </label>
            <label className="cw-field">
              <span>发生日期</span>
              <input
                type="date"
                className="cw-input"
                value={draftDate}
                onChange={(e) => setDraftDate(e.target.value)}
              />
            </label>
          </div>

          <label className="cw-field">
            <span>记忆正文</span>
            <textarea
              className="cw-textarea"
              rows={3}
              maxLength={600}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              required
            />
          </label>

          {draftKind === 'episode' && (
            <label className="cw-field">
              <span>她当时的感受（可选）</span>
              <input
                type="text"
                className="cw-input"
                maxLength={200}
                value={draftFelt}
                onChange={(e) => setDraftFelt(e.target.value)}
              />
            </label>
          )}

          <div className="cw-grid-2" style={{ gap: 8 }}>
            <label className="cw-field">
              <span>标签（逗号或空格分隔）</span>
              <input
                type="text"
                className="cw-input"
                placeholder="例如：milestone, lora"
                value={draftTags}
                onChange={(e) => setDraftTags(e.target.value)}
              />
            </label>
            <label className="cw-field">
              <span>重要度：{draftImp}%</span>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={draftImp}
                onChange={(e) => setDraftImp(Number(e.target.value))}
              />
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--cw-ink-2)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={draftKind === 'rule' ? true : draftPinned}
                disabled={draftKind === 'rule'}
                onChange={(e) => setDraftPinned(e.target.checked)}
              />
              锁定永不衰减与合并
            </label>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="cw-btn is-sm is-ghost"
                disabled={busy}
                onClick={() => setEditing(false)}
              >
                <X size={12} /> 取消
              </button>
              <button
                type="submit"
                className="cw-btn is-sm is-primary"
                disabled={busy || !draftText.trim()}
              >
                <Save size={12} /> {busy ? '保存中…' : '保存修订'}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <>
          <p className="cw-prose">{record.text}</p>

          {howIFelt && (
            <div className="cw-callout is-felt">
              <span className="cw-callout-label">她当时的感受</span>
              {howIFelt}
            </div>
          )}

          {emo.cause && (
            <div className="cw-callout is-emo">
              <span className="cw-callout-label">情绪缘由</span>
              {emo.cause}
            </div>
          )}

          {isThread && dueRaw && (
            <div className="cw-callout is-promise">
              <span className="cw-callout-label">约定时间说明</span>
              {dueRaw}
            </div>
          )}

          {(visibleTags.length > 0 || footer || hasActions) && (
            <div
              className="cw-tag-row"
              style={{ alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="cw-tag-row" style={{ marginTop: 0 }}>
                {visibleTags.map((tag) => (
                  <span key={tag} className="cw-tag">#{tag}</span>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' }}>
                {footer}
                {onTogglePin && record.kind !== 'rule' && (
                  <button
                    type="button"
                    className={`cw-btn is-sm ${isPinned ? 'is-primary' : 'is-ghost'}`}
                    disabled={busy}
                    title={isPinned ? '取消锁定' : '锁定这条记忆，永不衰减与合并'}
                    onClick={() => void runAction(() => onTogglePin(record, !isPinned))}
                  >
                    <Pin size={12} /> {isPinned ? '已锁' : '锁定'}
                  </button>
                )}
                {onEdit && (
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    disabled={busy}
                    title="编辑正文、日期、标签或重要度"
                    onClick={openEdit}
                  >
                    <Edit3 size={12} /> 编辑
                  </button>
                )}
                {onToggleArchive && (
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    disabled={busy}
                    title={record.archived ? '从归档恢复这条记忆' : '手动归档（移出日常检索但保留原文）'}
                    onClick={() => void runAction(() => onToggleArchive(record, !record.archived))}
                  >
                    {record.archived ? <ArchiveRestore size={12} /> : <Archive size={12} />}
                    {record.archived ? '恢复' : '归档'}
                  </button>
                )}
                {onDelete && (
                  <button
                    type="button"
                    className="cw-btn is-sm is-danger"
                    disabled={busy}
                    title="删除这条记忆"
                    onClick={() => void runAction(() => onDelete(record))}
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </article>
  );
}
