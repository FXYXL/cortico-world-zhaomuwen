/**
 * 生活手记模块：
 * 支持手动邀请猫猫写手记、配置每日定时提醒（含可选提示词）与手记字数上限调节；
 * 阅读流支持按天折叠、日期真分页、主题筛选与关键词搜索。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { fetchFullGalleryImage, getFullImageCache, getThumbCache, setThumbCache } from '../../utils/viewCache';
import { Bell, BookOpen, Camera, Check, Edit3, Image as ImageIcon, Save, Search, Send, Sliders, X } from 'lucide-react';
import {
  formatFriendlyDay,
  formatLocalClock,
  formatLocalDayKey,
  toErrorMessage,
} from '../../api/client';
import type {
  JournalConfigPayload,
  JournalEntry,
  StudioGalleryRecord,
  StudioImggenOverview,
} from '../../api/types';
import { CollapsibleSection } from '../../components/CollapsibleSection';
import { PaginationBar } from '../../components/PaginationBar';
import type { ModuleRuntimeProps } from '../../shell/types';
import { confirmAction, useEscapeClose } from '../../utils/hooks';
import type { JournalComment } from '../../../life/letter-types';
import { LettersTab } from './LettersTab';
import './journal.css';

type CommentView = JournalComment & { localTime: string };

function Whispers({ ctx, ts, comments, petName, reload }: {
  ctx: ModuleRuntimeProps['ctx']; ts: string; comments: CommentView[]; petName: string; reload: () => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(id?: string) {
    if (id && !await confirmAction(ctx, '删除这条悄悄话？', '只会移除这一条批注。')) return;
    setBusy(true);
    setError('');
    try {
      if (id) await ctx.invoke('journal_comment_delete', [{ journalTs: ts, id }]);
      else {
        await ctx.invoke('journal_comment_add', [{ journalTs: ts, text }]);
        setText('');
      }
      reload();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return <details className="cw-whispers">
    <summary>💬 悄悄话批注（{comments.length}）</summary>
    <div className="cw-stack-sm">
      {comments.map(c => <div key={c.id} className={`cw-whisper is-${c.by}`}>
        <div className="cw-chips">
          <small>{c.by === 'owner' ? '我' : petName} · {c.localTime}</small>
          {c.by === 'owner' && <button className="cw-btn is-sm is-ghost is-danger" disabled={busy}
            onClick={() => void save(c.id)}>删除</button>}
        </div>
        <div>{c.text}</div>
      </div>)}
      <form className="cw-stack-sm" onSubmit={e => { e.preventDefault(); void save(); }}>
        <textarea className="cw-input" rows={2} aria-label="悄悄话" placeholder={`写一句悄悄话给${petName}…`}
          value={text} disabled={busy} onChange={e => setText(e.target.value)} />
        <div className="cw-chips">
          <small>{[...text].length} / 600</small>
          <button className="cw-btn is-sm" disabled={busy || !text.trim() || [...text].length > 600}>留下批注</button>
        </div>
        {error && <div className="cw-banner is-error">{error}</div>}
      </form>
    </div>
  </details>;
}

export function JournalView({ ctx, dashboard, loadingDashboard, refreshDashboard, petDisplayName, initialSubTab }: ModuleRuntimeProps) {
  const petName = petDisplayName || '她';
  const [mailTab, setMailTab] = useState(initialSubTab === 'letters');
  const enabled = dashboard?.builtins?.letters === true;
  const showMail = enabled && mailTab;
  const [notes, setNotes] = useState<Map<string, CommentView[]>>(new Map());
  const [revision, setRevision] = useState(0);
  const [kindFilter, setKindFilter] = useState<string>('全部');
  const [query, setQuery] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [expandedDays, setExpandedDays] = useState<Record<string, boolean>>({});

  /** 手动邀请写手记状态 */
  const [invitePrompt, setInvitePrompt] = useState<string>('');
  const [inviting, setInviting] = useState<boolean>(false);

  /** 定时提醒与字数配置状态 */
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(
    dashboard?.journalConfig?.reminderEnabled ?? false,
  );
  const [reminderTime, setReminderTime] = useState<string>(
    dashboard?.journalConfig?.reminderTime || '22:00',
  );
  const [reminderPrompt, setReminderPrompt] = useState<string>(
    dashboard?.journalConfig?.reminderPrompt || '',
  );
  const [maxChars, setMaxChars] = useState<number>(dashboard?.journalConfig?.maxChars ?? 600);
  const [contextChars, setContextChars] = useState<number>(dashboard?.journalConfig?.contextChars ?? 160);
  const [savingConfig, setSavingConfig] = useState<boolean>(false);
  const [notice, setNotice] = useState<string>('');
  const [error, setError] = useState<string>('');

  /** 手记卡片原地编辑状态 */
  const [editingTs, setEditingTs] = useState<string | null>(null);
  const [editKind, setEditKind] = useState<string>('');
  const [editText, setEditText] = useState<string>('');
  const [savingEdit, setSavingEdit] = useState<boolean>(false);

  /** 同日生图相册配图联动（不侵入 journal.jsonl 结构） */
  const [galleryByDay, setGalleryByDay] = useState<Record<string, StudioGalleryRecord[]>>({});
  const [galleryThumbs, setGalleryThumbs] = useState<Record<string, string>>({});
  const [expandedPhotoDays, setExpandedPhotoDays] = useState<Record<string, boolean>>({});
  const loadingThumbIdsRef = useRef<Set<string>>(new Set());
  const [lightbox, setLightbox] = useState<{ url: string; record: StudioGalleryRecord } | null>(null);

  useEscapeClose(!!lightbox, () => setLightbox(null));
  useEscapeClose(!lightbox && !!editingTs, () => {
    if (!savingEdit) setEditingTs(null);
  });

  const startEditEntry = (entry: JournalEntry) => {
    setEditingTs(entry.ts);
    setEditKind(entry.kind || '日记');
    setEditText(entry.text);
    setError('');
  };

  const saveEditEntry = async (ts: string) => {
    const clean = editText.trim();
    if (!clean || savingEdit) return;
    setSavingEdit(true);
    setError('');
    try {
      await ctx.invoke('journal_update', [{ ts, kind: editKind.trim() || '日记', text: clean }]);
      setEditingTs(null);
      setNotice('已保存手记修改。');
      refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  useEffect(() => {
    if (showMail || !dashboard?.journal.length) return;
    let live = true;
    void ctx.invoke<{ comments: CommentView[] }>('journal_comments_list').then(({ comments }) => {
      if (!live) return;
      const map = new Map<string, CommentView[]>();
      for (const c of comments) {
        if (!map.has(c.journalTs)) map.set(c.journalTs, []);
        map.get(c.journalTs)!.push(c);
      }
      setNotes(map);
    }).catch(err => { if (live) setError(toErrorMessage(err)); });
    return () => { live = false; };
  }, [ctx, dashboard, revision, showMail]);

  useEffect(() => {
    let alive = true;
    const loadConfig = async () => {
      try {
        const cfg = await ctx.invoke<JournalConfigPayload>('life_journal_config');
        if (!alive || ctx.signal.aborted) return;
        setReminderEnabled(cfg.reminderEnabled);
        setReminderTime(cfg.reminderTime || '22:00');
        setReminderPrompt(cfg.reminderPrompt || '');
        setMaxChars(cfg.maxChars);
        setContextChars(cfg.contextChars);
      } catch {
        // 离线或旧接口忽略
      }
    };
    void loadConfig();
    return () => {
      alive = false;
    };
  }, [ctx]);

  useEffect(() => {
    let alive = true;
    const loadGallery = async () => {
      try {
        const ov = await ctx.invoke<StudioImggenOverview>('studio_imggen_overview');
        if (!alive || ctx.signal.aborted || !Array.isArray(ov?.gallery)) return;
        const grouped: Record<string, StudioGalleryRecord[]> = {};
        for (const item of ov.gallery) {
          // 生活手记当日配图只聚合常规工坊照片，过滤 Q 版贴纸、物件与房间底图素材
          if (item.category && item.category !== 'photo') continue;
          const day = item.createdAt
            ? formatLocalDayKey(new Date(item.createdAt).toISOString())
            : item.date;
          if (!day) continue;
          if (!grouped[day]) grouped[day] = [];
          grouped[day].push(item);
        }
        setGalleryByDay(grouped);
      } catch {
        // 未启用生图工坊时静默跳过
      }
    };
    void loadGallery();
    return () => {
      alive = false;
    };
  }, [ctx]);

  const ensureGalleryThumb = useCallback(async (id: string) => {
    const cached = getThumbCache(id);
    if (cached) {
      setGalleryThumbs((prev) => (prev[id] ? prev : { ...prev, [id]: cached }));
      return cached;
    }
    if (loadingThumbIdsRef.current.has(id)) return '';
    loadingThumbIdsRef.current.add(id);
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
      loadingThumbIdsRef.current.delete(id);
    }
    return '';
  }, [ctx]);

  const entries = dashboard?.journal ?? [];

  const kinds = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of entries) {
      const k = item.kind || '日常';
      map.set(k, (map.get(k) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [entries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries
      .filter((item) => {
        if (kindFilter !== '全部' && (item.kind || '日常') !== kindFilter) return false;
        if (q && !`${item.kind} ${item.text}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .slice()
      .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
  }, [entries, kindFilter, query]);

  const groupedByDay = useMemo(() => {
    const groups = new Map<string, JournalEntry[]>();
    for (const item of filtered) {
      const day = formatLocalDayKey(item.ts);
      const list = groups.get(day) ?? [];
      list.push(item);
      groups.set(day, list);
    }
    return Array.from(groups.entries());
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(groupedByDay.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageGroups = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return groupedByDay.slice(start, start + pageSize);
  }, [groupedByDay, safePage, pageSize]);

  useEffect(() => {
    for (const [day] of pageGroups) {
      const photos = galleryByDay[day] ?? [];
      const visiblePhotos = expandedPhotoDays[day] ? photos : photos.slice(0, 8);
      for (const photo of visiblePhotos) {
        if (!galleryThumbs[photo.id]) {
          void ensureGalleryThumb(photo.id);
        }
      }
    }
  }, [pageGroups, galleryByDay, galleryThumbs, expandedPhotoDays, ensureGalleryThumb]);

  const isDayOpen = (day: string, indexInPage: number): boolean => {
    if (day in expandedDays) return expandedDays[day];
    return indexInPage < 3;
  };

  const setAllPageDays = (open: boolean) => {
    setExpandedDays((prev) => {
      const next = { ...prev };
      for (const [day] of pageGroups) next[day] = open;
      return next;
    });
  };

  const handleInviteJournal = async (e: FormEvent) => {
    e.preventDefault();
    setInviting(true);
    setError('');
    setNotice('');
    try {
      const res = await ctx.invoke<{ delivered: boolean; date: string }>('life_request_journal', [{
        prompt: invitePrompt.trim(),
      }]);
      if (res.delivered) {
        setInvitePrompt('');
        setNotice(`已邀请${petName}为 ${res.date} 写一篇生活手记，写完后点击右上角刷新即可查看。`);
      } else {
        setError(`邀请未能送达${petName}（宿主未确认投递），请检查实例是否在线后重试。`);
      }
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setInviting(false);
    }
  };

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setError('');
    setNotice('');
    try {
      const saved = await ctx.invoke<JournalConfigPayload>('life_journal_config', [{
        reminderEnabled,
        reminderTime,
        reminderPrompt: reminderPrompt.trim(),
        maxChars,
        contextChars,
      }]);
      setReminderEnabled(saved.reminderEnabled);
      setReminderTime(saved.reminderTime);
      setReminderPrompt(saved.reminderPrompt);
      setMaxChars(saved.maxChars);
      setContextChars(saved.contextChars);
      setNotice('生活手记的定时提醒与字数设置已保存并生效。');
      await refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSavingConfig(false);
    }
  };

  if (!dashboard && loadingDashboard) {
    return <div className="cw-empty">正在翻开生活手记…</div>;
  }

  const tabs = enabled ? <div className="cw-chips">
    <button className={`cw-chip${showMail ? '' : ' is-active'}`} aria-pressed={!showMail} onClick={() => setMailTab(false)}>生活手记</button>
    <button className={`cw-chip${showMail ? ' is-active' : ''}`} aria-pressed={showMail} onClick={() => setMailTab(true)}>
      慢邮局 &amp; 时光胶囊
      {!!dashboard?.lettersUnreadCount && <span className="cw-pill tone-rose">{dashboard.lettersUnreadCount}</span>}
    </button>
  </div> : <small className="cw-time">可在「配置 · 内置能力」开启慢邮局与时光胶囊。</small>;

  if (showMail) return <div className="cw-stack">
    {tabs}
    <LettersTab ctx={ctx} petName={petName} dashboard={dashboard} refreshDashboard={refreshDashboard} />
  </div>;

  return (
    <div className="cw-stack">
      {tabs}
      {error && <div className="cw-banner is-error">{error}</div>}
      {notice && <div className="cw-banner">{notice}</div>}

      {/* 手记小助手：折叠收纳手动邀请 + 定时提醒 + 字数调节，首屏直接看手记正文 */}
      <CollapsibleSection
        title={`邀请${petName}写手记 · 定时提醒与字数设置`}
        icon={<Send size={14} />}
        defaultOpen={false}
        actions={
          <span className={`cw-pill ${reminderEnabled ? 'tone-ok' : ''}`}>
            {reminderEnabled ? `每日 ${reminderTime}` : '定时已关'} · 上限 {maxChars} 字
          </span>
        }
      >
        <div className="cw-grid-2">
          <section className="cw-card cw-stack-sm" style={{ background: 'var(--cw-surface-muted)' }}>
            <div className="cw-card-head" style={{ marginBottom: 2 }}>
              <h3 className="cw-card-title">
                <Send size={14} /> 邀请{petName}写手记
              </h3>
              <span className="cw-pill tone-accent">单篇上限 {maxChars} 字</span>
            </div>
            <form onSubmit={(e) => void handleInviteJournal(e)} className="cw-stack-sm">
              <textarea
                className="cw-textarea"
                rows={2}
                maxLength={200}
                placeholder={`可选：给${petName}一点主题或方向提示（如「写写今天折腾日历的心情」），留空则由她自由发挥…`}
                value={invitePrompt}
                onChange={(e) => setInvitePrompt(e.target.value)}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>
                  会自动带上今日实录、记忆、天气与节日素材
                </span>
                <button type="submit" className="cw-btn is-sm is-primary" disabled={inviting}>
                  <Send size={13} /> {inviting ? '发送中…' : '邀请写一篇'}
                </button>
              </div>
            </form>
          </section>

          <section className="cw-card cw-stack-sm" style={{ background: 'var(--cw-surface-muted)' }}>
            <div className="cw-card-head" style={{ marginBottom: 2 }}>
              <h3 className="cw-card-title">
                <Bell size={14} /> 定时提醒与字数设置
              </h3>
              <span className={`cw-pill ${reminderEnabled ? 'tone-ok' : ''}`}>
                {reminderEnabled ? `每天 ${reminderTime}` : '定时已关'}
              </span>
            </div>
            <form onSubmit={(e) => void handleSaveConfig(e)} className="cw-stack-sm">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={reminderEnabled}
                    onChange={(e) => setReminderEnabled(e.target.checked)}
                  />
                  <span>每日定时轻唤写手记（当天已写则自动跳过）</span>
                </label>
                <input
                  type="time"
                  className="cw-input"
                  style={{ width: 112 }}
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                />
              </div>

              <input
                type="text"
                className="cw-input"
                maxLength={200}
                placeholder="可选：定时提醒时的默认提示词（留空则让她自由发挥）…"
                value={reminderPrompt}
                onChange={(e) => setReminderPrompt(e.target.value)}
              />

              <div className="cw-grid-2" style={{ gap: 8 }}>
                <label className="cw-field">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Sliders size={11} /> 单篇字数上限（80–2000）
                  </span>
                  <input
                    type="number"
                    className="cw-input"
                    min={80}
                    max={2000}
                    step={20}
                    value={maxChars}
                    onChange={(e) => setMaxChars(Number(e.target.value) || 600)}
                  />
                </label>
                <label className="cw-field">
                  <span>上下文预览字数（40–800）</span>
                  <input
                    type="number"
                    className="cw-input"
                    min={40}
                    max={800}
                    step={20}
                    value={contextChars}
                    onChange={(e) => setContextChars(Number(e.target.value) || 160)}
                  />
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" className="cw-btn is-sm is-primary" disabled={savingConfig}>
                  <Save size={13} /> {savingConfig ? '保存中…' : '保存设置'}
                </button>
              </div>
            </form>
          </section>
        </div>
      </CollapsibleSection>

      {/* 统计栏 */}
      <div className="cw-stat-strip" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap' }}>
          <div className="cw-stat-item">
            <b>{entries.length}</b>
            <span>篇生活手记</span>
          </div>
          <div className="cw-stat-item">
            <b>{groupedByDay.length}</b>
            <span>个记录日期</span>
          </div>
          <div className="cw-stat-item">
            <b>{kinds.length}</b>
            <span>种主题</span>
          </div>
        </div>
        {pageGroups.length > 0 && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setAllPageDays(true)}>
              展开本页全部
            </button>
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setAllPageDays(false)}>
              收起本页全部
            </button>
          </div>
        )}
      </div>

      {/* 检索与分类筛选 */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="cw-search-wrap">
          <span className="cw-search-icon">
            <Search size={15} />
          </span>
          <input
            type="search"
            className="cw-input has-icon"
            placeholder="在手记中搜索关键词…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="cw-chips">
          <button
            type="button"
            className={`cw-chip${kindFilter === '全部' ? ' is-active' : ''}`}
            onClick={() => {
              setKindFilter('全部');
              setPage(1);
            }}
          >
            全部 <span className="cw-chip-count">{entries.length}</span>
          </button>
          {kinds.map(([k, count]) => (
            <button
              key={k}
              type="button"
              className={`cw-chip${kindFilter === k ? ' is-active' : ''}`}
              onClick={() => {
                setKindFilter(k);
                setPage(1);
              }}
            >
              {k} <span className="cw-chip-count">{count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 按天折叠 + 日期真分页 */}
      {groupedByDay.length === 0 ? (
        <div className="cw-empty">
          {entries.length === 0
            ? '还没有生活手记；可以点上方「邀请写一篇」，或等她闲下来自然记下。'
            : '没有找到符合筛选条件的手记。'}
        </div>
      ) : (
        <div className="cw-stack-sm">
          {pageGroups.map(([day, list], idx) => {
            const open = isDayOpen(day, idx);
            const dayPhotos = galleryByDay[day] ?? [];
            return (
              <CollapsibleSection
                key={day}
                title={formatFriendlyDay(day)}
                icon={<BookOpen size={14} />}
                count={dayPhotos.length > 0 ? `${list.length} 篇 · ${dayPhotos.length} 图` : `${list.length} 篇`}
                open={open}
                onToggle={(next) => setExpandedDays((prev) => ({ ...prev, [day]: next }))}
              >
                <div className="cw-stack-sm">
                  {dayPhotos.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        overflowX: 'auto',
                        padding: '8px 10px',
                        borderRadius: 'var(--cw-radius-sm)',
                        background: 'var(--cw-surface-muted)',
                        border: '1px solid var(--cw-border)',
                      }}
                    >
                      <span
                        className="cw-time"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexShrink: 0 }}
                      >
                        <Camera size={12} /> 当日配图
                      </span>
                      {(expandedPhotoDays[day] ? dayPhotos : dayPhotos.slice(0, 8)).map((photo) => {
                        const thumb = galleryThumbs[photo.id];
                        return (
                          <button
                            key={photo.id}
                            type="button"
                            onClick={async () => {
                              const cachedFull = getFullImageCache(photo.id)?.dataUrl;
                              const initialUrl = cachedFull || thumb || await ensureGalleryThumb(photo.id);
                              if (initialUrl) setLightbox({ url: initialUrl, record: photo });
                              if (!cachedFull) {
                                const full = await fetchFullGalleryImage(ctx, photo.id);
                                if (!ctx.signal.aborted && full?.dataUrl) {
                                  setLightbox((cur) => (cur?.record?.id === photo.id ? { url: full.dataUrl, record: full.record ?? cur.record } : cur));
                                }
                              }
                            }}
                            title={photo.prompt}
                            style={{
                              width: 58,
                              height: 58,
                              padding: 0,
                              borderRadius: 8,
                              overflow: 'hidden',
                              border: '1px solid var(--cw-border)',
                              background: 'var(--cw-surface)',
                              cursor: 'pointer',
                              flexShrink: 0,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={photo.prompt}
                                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                              />
                            ) : (
                              <ImageIcon size={16} style={{ color: 'var(--cw-ink-3)' }} />
                            )}
                          </button>
                        );
                      })}
                      {dayPhotos.length > 8 && (
                        <button
                          type="button"
                          className="cw-btn is-sm is-ghost"
                          style={{ flexShrink: 0, height: 58, padding: '0 10px' }}
                          onClick={() => setExpandedPhotoDays((prev) => ({ ...prev, [day]: !prev[day] }))}
                        >
                          {expandedPhotoDays[day] ? '收起' : `+${dayPhotos.length - 8} 张`}
                        </button>
                      )}
                    </div>
                  )}
                  {list.map((entry, entryIdx) => {
                    const isEditing = editingTs === entry.ts;
                    return (
                      <article key={`${entry.ts}-${entryIdx}`} className="cw-card">
                        <div className="cw-card-meta">
                          <span className="cw-time">{formatLocalClock(entry.ts)}</span>
                          <span className="cw-pill tone-accent">{entry.kind || '日常'}</span>
                          <span className="cw-time" style={{ marginLeft: 'auto' }}>{entry.text.length} 字</span>
                          {!isEditing && (
                            <button
                              type="button"
                              className="cw-btn is-sm is-ghost"
                              onClick={() => startEditEntry(entry)}
                              title="修改这篇手记"
                            >
                              <Edit3 size={12} /> 编辑
                            </button>
                          )}
                        </div>
                        {isEditing ? (
                          <div className="cw-stack-sm" style={{ gap: 8, marginTop: 6 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span className="cw-time">分类</span>
                              <input
                                type="text"
                                className="cw-input"
                                value={editKind}
                                maxLength={10}
                                disabled={savingEdit}
                                onChange={(e) => setEditKind(e.target.value)}
                                style={{ width: 120 }}
                              />
                              <span className="cw-time" style={{ marginLeft: 'auto' }}>{editText.trim().length} 字</span>
                            </div>
                            <textarea
                              className="cw-input"
                              rows={5}
                              maxLength={Math.max(maxChars, 4000)}
                              autoFocus
                              disabled={savingEdit}
                              value={editText}
                              onChange={(e) => setEditText(e.target.value)}
                            />
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                              <button
                                type="button"
                                className="cw-btn is-sm is-ghost"
                                disabled={savingEdit}
                                onClick={() => setEditingTs(null)}
                              >
                                <X size={12} /> 取消
                              </button>
                              <button
                                type="button"
                                className="cw-btn is-sm is-primary"
                                disabled={savingEdit || !editText.trim()}
                                onClick={() => void saveEditEntry(entry.ts)}
                              >
                                <Check size={12} /> {savingEdit ? '保存中…' : '保存修改'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="cw-prose">{entry.text}</p>
                        )}
                        <Whispers ctx={ctx} ts={entry.ts} petName={petName} comments={notes.get(entry.ts) ?? []}
                          reload={() => setRevision(v => v + 1)} />
                      </article>
                    );
                  })}
                </div>
              </CollapsibleSection>
            );
          })}

          <PaginationBar
            page={safePage}
            pageSize={pageSize}
            totalItems={groupedByDay.length}
            unitLabel="天"
            pageSizeOptions={[5, 10, 20]}
            onPageChange={(next) => setPage(next)}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />
        </div>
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
            <img src={lightbox.url} alt={lightbox.record.prompt} style={{ maxHeight: '76vh' }} />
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
              <div style={{ fontWeight: 600 }}>
                {lightbox.record.filename} · {lightbox.record.profileName}
              </div>
              <div style={{ color: 'var(--cw-ink-2)', marginTop: 3, whiteSpace: 'pre-wrap' }}>
                {lightbox.record.prompt}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
