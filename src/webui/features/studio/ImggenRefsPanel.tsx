/**
 * 生图工坊 · 自定义参考图库面板与选择弹窗。
 * 独立于衣柜，专门用于管理姿势、服装、构图、画风、场景等参考图；支持手动上传、编辑、一键带去试画与删除。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Edit3,
  Eye,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { StudioGalleryRecord, StudioRefItem, StudioRefPurpose } from '../../api/types';
import { formatBytes, toErrorMessage } from '../../api/client';
import { GalleryPickerModal } from '../../components/GalleryPickerModal';
import type { ModuleRuntimeProps } from '../../shell/types';
import { confirmAction, useEscapeClose } from '../../utils/hooks';

type PanelCtx = ModuleRuntimeProps['ctx'];

export const REF_PURPOSE_OPTIONS: Array<{ value: StudioRefPurpose; label: string; short: string; hint: string }> = [
  { value: 'pose', label: '姿势动作', short: '姿势', hint: '严格参照此图的身体姿势与肢体动作，不抄原图脸和衣服' },
  { value: 'outfit', label: '服装穿搭', short: '服装', hint: '参照此图的服装款式与配饰细节（自动跳过衣柜此刻穿着）' },
  { value: 'composition', label: '构图视角', short: '构图', hint: '参照此图的机位、景别比例与构图方式' },
  { value: 'style', label: '画风光影', short: '画风', hint: '参照此图的画风笔触、色调与光影氛围' },
  { value: 'scene', label: '场景环境', short: '场景', hint: '参照此图的背景环境与空间氛围' },
  { value: 'general', label: '通用参考', short: '通用', hint: '结合画面文字描述或备注说明自由参考' },
];

export const REF_PURPOSE_LABEL: Record<StudioRefPurpose, string> = {
  pose: '姿势动作',
  outfit: '服装穿搭',
  composition: '构图视角',
  style: '画风光影',
  scene: '场景环境',
  general: '通用参考',
};

const SOURCE_LABELS: Record<StudioRefItem['source'], string> = {
  owner: '主人上传',
  companion: '伴侣收录',
  gallery: '相册收藏',
};

interface ImggenRefsTabProps {
  ctx: PanelCtx;
  items: StudioRefItem[];
  refImages: Record<string, string>;
  ensureRefImage: (id: string) => Promise<void>;
  onImageChanged?: (id: string, nextDataUrl?: string) => void;
  onUpdated: (nextItems: StudioRefItem[]) => void;
  onUseInDraw: (item: StudioRefItem) => void;
  showToast: (msg: string) => void;
}

export function ImggenRefsTab({
  ctx,
  items,
  refImages,
  ensureRefImage,
  onImageChanged,
  onUpdated,
  onUseInDraw,
  showToast,
}: ImggenRefsTabProps) {
  const [purposeFilter, setPurposeFilter] = useState<'all' | StudioRefPurpose>('all');
  const [search, setSearch] = useState<string>('');
  const [error, setError] = useState<string>('');

  // 大图灯箱预览状态
  const [previewItem, setPreviewItem] = useState<StudioRefItem | null>(null);

  // 上传新增弹窗状态
  const [addOpen, setAddOpen] = useState<boolean>(false);
  const [addDataUrl, setAddDataUrl] = useState<string>('');
  const [addTitle, setAddTitle] = useState<string>('');
  const [addPurpose, setAddPurpose] = useState<StudioRefPurpose>('pose');
  const [addTags, setAddTags] = useState<string>('');
  const [addDesc, setAddDesc] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // 编辑弹窗状态（支持同步更换本地图片或从相册替换）
  const [editItem, setEditItem] = useState<StudioRefItem | null>(null);
  const [editTitle, setEditTitle] = useState<string>('');
  const [editPurpose, setEditPurpose] = useState<StudioRefPurpose>('general');
  const [editTags, setEditTags] = useState<string>('');
  const [editDesc, setEditDesc] = useState<string>('');
  const [editNewDataUrl, setEditNewDataUrl] = useState<string>('');
  const [editNewGalleryId, setEditNewGalleryId] = useState<string>('');
  const [editNewGalleryThumb, setEditNewGalleryThumb] = useState<string>('');
  const [editGalleryPickerOpen, setEditGalleryPickerOpen] = useState<boolean>(false);
  const editFileRef = useRef<HTMLInputElement | null>(null);

  useEscapeClose(Boolean(previewItem), () => setPreviewItem(null));
  useEscapeClose(addOpen && !submitting, () => setAddOpen(false));
  useEscapeClose(Boolean(editItem) && !submitting && !editGalleryPickerOpen, () => setEditItem(null));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (purposeFilter !== 'all' && it.purpose !== purposeFilter) return false;
      if (!q) return true;
      const hay = `${it.title} ${it.desc} ${it.tags.join(' ')} ${REF_PURPOSE_LABEL[it.purpose]}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, purposeFilter, search]);

  useEffect(() => {
    for (const it of filtered.slice(0, 48)) {
      void ensureRefImage(it.id);
    }
  }, [filtered, ensureRefImage]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items.length };
    for (const opt of REF_PURPOSE_OPTIONS) c[opt.value] = 0;
    for (const it of items) c[it.purpose] = (c[it.purpose] ?? 0) + 1;
    return c;
  }, [items]);

  const handlePickUpload = (file: File | null) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('参考图文件不能超过 10MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      setAddDataUrl(reader.result);
      if (!addTitle.trim()) {
        setAddTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 40));
      }
      setAddOpen(true);
      setError('');
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmAdd = async () => {
    if (!addDataUrl) {
      setError('请先选择一张本地图片');
      return;
    }
    if (!addTitle.trim()) {
      setError('请填写参考图标题（如「窗边托腮坐姿」）');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await ctx.invoke<{ item: StudioRefItem; customRefs: StudioRefItem[] }>('studio_ref_add', [{
        title: addTitle.trim(),
        purpose: addPurpose,
        tags: addTags.trim(),
        desc: addDesc.trim(),
        dataUrl: addDataUrl,
      }]);
      onUpdated(res.customRefs);
      setAddOpen(false);
      setAddDataUrl('');
      setAddTitle('');
      setAddTags('');
      setAddDesc('');
      showToast(`已收录参考图「${res.item.title}」（${REF_PURPOSE_LABEL[res.item.purpose]}）`);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const openEdit = (it: StudioRefItem) => {
    setEditItem(it);
    setEditTitle(it.title);
    setEditPurpose(it.purpose);
    setEditTags(it.tags.join('、'));
    setEditDesc(it.desc);
    setEditNewDataUrl('');
    setEditNewGalleryId('');
    setEditNewGalleryThumb('');
    setEditGalleryPickerOpen(false);
    setError('');
  };

  const handlePickEditUpload = (file: File | null) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('参考图文件不能超过 10MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      setEditNewDataUrl(reader.result);
      setEditNewGalleryId('');
      setEditNewGalleryThumb('');
      setError('');
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmEdit = async () => {
    if (!editItem) return;
    if (!editTitle.trim()) {
      setError('标题不能为空');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const replacedImage = Boolean(editNewDataUrl || editNewGalleryId);
      const res = await ctx.invoke<{ item: StudioRefItem; customRefs: StudioRefItem[] }>('studio_ref_update', [{
        id: editItem.id,
        title: editTitle.trim(),
        purpose: editPurpose,
        tags: editTags.trim(),
        desc: editDesc.trim(),
        ...(editNewDataUrl ? { dataUrl: editNewDataUrl } : {}),
        ...(editNewGalleryId ? { galleryId: editNewGalleryId } : {}),
      }]);
      onUpdated(res.customRefs);
      if (replacedImage) {
        onImageChanged?.(editItem.id, editNewDataUrl || undefined);
      }
      if (previewItem?.id === res.item.id) {
        setPreviewItem(res.item);
      }
      setEditItem(null);
      showToast(replacedImage ? `已更新参考图「${res.item.title}」及图片文件` : `已更新参考图「${res.item.title}」`);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (it: StudioRefItem) => {
    if (!await confirmAction(ctx, '删除参考图', `确定删除自定义参考图「${it.title}」吗？删除后无法恢复。`)) return;
    setError('');
    try {
      const res = await ctx.invoke<{ removed: boolean; customRefs: StudioRefItem[] }>('studio_ref_delete', [it.id]);
      onUpdated(res.customRefs);
      if (previewItem?.id === it.id) setPreviewItem(null);
      showToast(`已删除参考图「${it.title}」`);
    } catch (err) {
      setError(toErrorMessage(err));
    }
  };

  return (
    <div className="cw-stack">
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        style={{ display: 'none' }}
        onChange={(e) => {
          handlePickUpload(e.target.files?.[0] ?? null);
          e.target.value = '';
        }}
      />

      <section className="cw-card cw-stack-sm" style={{ gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="cw-stack-sm" style={{ gap: 2 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>自定义参考图库（独立于衣柜，专为云端多图 & 本地 Qwen 2.1 参考）</div>
            <div className="cw-time">
              专门存放姿势、临时服装、构图、画风、场景等参考图，不污染衣柜日常换装；你在聊天里发给伴侣的图，也可以直接让她收进这里。
            </div>
          </div>
          <button
            type="button"
            className="cw-btn is-primary is-sm"
            onClick={() => {
              setAddDataUrl('');
              setAddTitle('');
              setAddPurpose('pose');
              setAddTags('');
              setAddDesc('');
              setError('');
              setAddOpen(true);
            }}
          >
            <Upload size={13} /> 上传参考图
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div className="cw-chips">
            <button
              type="button"
              className={`cw-chip${purposeFilter === 'all' ? ' is-active' : ''}`}
              onClick={() => setPurposeFilter('all')}
            >
              全部（{counts.all ?? 0}）
            </button>
            {REF_PURPOSE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`cw-chip${purposeFilter === opt.value ? ' is-active' : ''}`}
                onClick={() => setPurposeFilter(opt.value)}
              >
                {opt.label}（{counts[opt.value] ?? 0}）
              </button>
            ))}
          </div>
          <div style={{ position: 'relative', minWidth: 180 }}>
            <Search size={13} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--cw-ink-3)' }} />
            <input
              type="text"
              className="cw-input"
              style={{ paddingLeft: 28, fontSize: 12 }}
              placeholder="搜标题 / 标签 / 说明…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <div className="cw-banner is-error" style={{ fontSize: 12 }}>{error}</div>
        )}
      </section>

      {filtered.length === 0 ? (
        <section className="cw-card" style={{ padding: '28px 16px', textAlign: 'center' }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 6 }}>
            {items.length === 0 ? '还没有自定义参考图' : '没有符合条件的参考图'}
          </div>
          <div className="cw-time" style={{ marginBottom: 12 }}>
            上传一张姿势/服装/构图参考图，或者在聊天里发图给伴侣让她帮你收进来，以后就能一键带去试画啦~
          </div>
          {items.length === 0 && (
            <button type="button" className="cw-btn is-primary is-sm" onClick={() => fileRef.current?.click()}>
              <Upload size={13} /> 立即上传第一张参考图
            </button>
          )}
        </section>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
          {filtered.map((it) => {
            const thumb = refImages[it.id];
            return (
              <article
                key={it.id}
                className="cw-card cw-stack-sm"
                style={{ padding: 10, gap: 8, display: 'flex', flexDirection: 'column' }}
              >
                <div
                  role="button"
                  tabIndex={0}
                  title="点击放大查看原图"
                  onClick={() => {
                    void ensureRefImage(it.id);
                    setPreviewItem(it);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void ensureRefImage(it.id);
                      setPreviewItem(it);
                    }
                  }}
                  style={{
                    position: 'relative',
                    aspectRatio: '4 / 3',
                    borderRadius: 'var(--cw-radius-sm)',
                    overflow: 'hidden',
                    background: 'var(--cw-surface-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'zoom-in',
                  }}
                >
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={it.title}
                      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                    />
                  ) : (
                    <ImageIcon size={24} style={{ color: 'var(--cw-ink-3)' }} />
                  )}
                  <span
                    className="cw-pill tone-accent"
                    style={{ position: 'absolute', top: 6, left: 6, fontSize: 11 }}
                  >
                    {REF_PURPOSE_LABEL[it.purpose]}
                  </span>
                  <span
                    className="cw-tag"
                    style={{ position: 'absolute', top: 6, right: 6, fontSize: 10.5, background: 'var(--cw-surface)', opacity: 0.92 }}
                  >
                    {SOURCE_LABELS[it.source]}
                  </span>
                  <span
                    className="cw-tag"
                    style={{ position: 'absolute', bottom: 6, right: 6, fontSize: 10.5, display: 'inline-flex', alignItems: 'center', gap: 3, background: 'var(--cw-media-glass)', color: 'var(--cw-media-ink)', border: 'none' }}
                  >
                    <Eye size={11} /> 放大
                  </span>
                </div>

                <div style={{ fontWeight: 600, fontSize: 13 }}>{it.title}</div>
                {it.desc && (
                  <div
                    className="cw-time"
                    style={{
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {it.desc}
                  </div>
                )}
                {it.tags.length > 0 && (
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {it.tags.map((t) => (
                      <span key={t} className="cw-tag" style={{ fontSize: 11 }}>{t}</span>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 'auto', paddingTop: 4 }}>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="cw-btn is-primary is-sm"
                      onClick={() => onUseInDraw(it)}
                      title="带入试画工坊的附加参考图（自动带上默认用途和说明）"
                    >
                      <Wand2 size={11} /> 带去试画
                    </button>
                    <button
                      type="button"
                      className="cw-btn is-ghost is-sm"
                      onClick={() => openEdit(it)}
                      title="编辑标题、用途与说明"
                    >
                      <Edit3 size={11} /> 编辑
                    </button>
                  </div>
                  <button
                    type="button"
                    className="cw-btn is-danger is-sm"
                    onClick={() => void handleDelete(it)}
                    title="删除参考图"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* 上传新增参考图弹窗 */}
      {addOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'var(--cw-scrim)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1200,
            padding: 16,
          }}
        >
          <div className="cw-card cw-stack-sm" style={{ width: '100%', maxWidth: 460, padding: 16, gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <b style={{ fontSize: 14 }}>上传自定义参考图</b>
              <button type="button" className="cw-link-btn" onClick={() => setAddOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <div
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: 'var(--cw-radius-sm)',
                  border: '1px dashed var(--cw-border)',
                  background: 'var(--cw-surface-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  flexShrink: 0,
                  cursor: 'pointer',
                }}
                onClick={() => fileRef.current?.click()}
              >
                {addDataUrl ? (
                  <img src={addDataUrl} alt="预览" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <Upload size={20} style={{ color: 'var(--cw-ink-3)' }} />
                )}
              </div>
              <div className="cw-stack-sm" style={{ flex: 1, gap: 6 }}>
                <button type="button" className="cw-btn is-ghost is-sm" onClick={() => fileRef.current?.click()}>
                  <Upload size={12} /> {addDataUrl ? '更换图片' : '选择本地图片'}
                </button>
                <div className="cw-time">支持 PNG / JPG / WebP / GIF（≤10MB）</div>
              </div>
            </div>

            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>标题 *</span>
              <input
                type="text"
                className="cw-input"
                placeholder="如：窗边托腮坐姿、复古蓝格洋装、逆光侧颜构图"
                value={addTitle}
                onChange={(e) => setAddTitle(e.target.value)}
              />
            </label>

            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>默认参考用途（拼词时自动按此分配参考权重，不与姿势纪律打架）</span>
              <select
                className="cw-input"
                value={addPurpose}
                onChange={(e) => setAddPurpose(e.target.value as StudioRefPurpose)}
              >
                {REF_PURPOSE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label} — {opt.hint}</option>
                ))}
              </select>
            </label>

            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>标签（可选，逗号或空格分隔）</span>
              <input
                type="text"
                className="cw-input"
                placeholder="如：坐姿、窗边、居家"
                value={addTags}
                onChange={(e) => setAddTags(e.target.value)}
              />
            </label>

            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>参考要点说明（可选，会随参考图编入提示词与供伴侣查询）</span>
              <textarea
                className="cw-input"
                rows={3}
                placeholder="如：单手托腮歪头，双腿微屈坐在地毯上；只参考姿态不抄原图服饰"
                value={addDesc}
                onChange={(e) => setAddDesc(e.target.value)}
              />
            </label>

            {error && <div className="cw-banner is-error" style={{ fontSize: 12 }}>{error}</div>}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="cw-btn is-ghost is-sm" disabled={submitting} onClick={() => setAddOpen(false)}>
                取消
              </button>
              <button type="button" className="cw-btn is-primary is-sm" disabled={submitting} onClick={() => void handleConfirmAdd()}>
                {submitting ? '保存中…' : '保存进参考图库'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 编辑参考图弹窗 */}
      {/* 原图放大灯箱 */}
      {previewItem && (
        <div
          className="cw-studio-lightbox"
          style={{ zIndex: 1190 }}
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="cw-card cw-stack-sm"
            style={{
              width: 'min(94vw, 860px)',
              maxHeight: '90vh',
              padding: 16,
              gap: 12,
              background: 'var(--cw-surface)',
              overflowY: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
                <b style={{ fontSize: 15 }}>{previewItem.title}</b>
                <span className="cw-pill tone-accent">{REF_PURPOSE_LABEL[previewItem.purpose]}</span>
                <span className="cw-tag">{SOURCE_LABELS[previewItem.source]}</span>
                {(previewItem.width && previewItem.height) ? (
                  <span className="cw-time">{previewItem.width}×{previewItem.height}</span>
                ) : null}
                {previewItem.bytes > 0 && <span className="cw-time">{formatBytes(previewItem.bytes)}</span>}
              </div>
              <button type="button" className="cw-link-btn" onClick={() => setPreviewItem(null)} aria-label="关闭大图">
                <X size={16} />
              </button>
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--cw-surface-muted)',
                borderRadius: 'var(--cw-radius-md)',
                padding: 8,
                minHeight: 240,
              }}
            >
              {refImages[previewItem.id] ? (
                <img
                  src={refImages[previewItem.id]}
                  alt={previewItem.title}
                  style={{ maxWidth: '100%', maxHeight: '62vh', objectFit: 'contain', borderRadius: 8 }}
                />
              ) : (
                <div className="cw-time">正在加载参考原图…</div>
              )}
            </div>
            {previewItem.desc && <div style={{ fontSize: 13, color: 'var(--cw-ink-2)', whiteSpace: 'pre-wrap' }}>{previewItem.desc}</div>}
            {previewItem.tags.length > 0 && (
              <div className="cw-chips">
                {previewItem.tags.map((t) => <span key={t} className="cw-tag">{t}</span>)}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="cw-btn is-sm is-primary"
                onClick={() => {
                  onUseInDraw(previewItem);
                  setPreviewItem(null);
                }}
              >
                <Wand2 size={13} /> 带去试画
              </button>
              <button
                type="button"
                className="cw-btn is-sm"
                onClick={() => {
                  const target = previewItem;
                  setPreviewItem(null);
                  openEdit(target);
                }}
              >
                <Edit3 size={13} /> 编辑 / 换图
              </button>
              <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setPreviewItem(null)}>
                关闭
              </button>
            </div>
          </div>
        </div>
      )}

      {editItem && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'var(--cw-scrim)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1200,
            padding: 16,
          }}
          onClick={() => { if (!submitting) setEditItem(null); }}
        >
          <input
            ref={editFileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            style={{ display: 'none' }}
            onChange={(e) => {
              handlePickEditUpload(e.target.files?.[0] ?? null);
              e.target.value = '';
            }}
          />
          <div
            className="cw-card cw-stack-sm"
            style={{ width: '100%', maxWidth: 480, maxHeight: '90vh', overflowY: 'auto', padding: 16, gap: 10 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <b style={{ fontSize: 14 }}>编辑参考图</b>
              <button type="button" className="cw-link-btn" onClick={() => setEditItem(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="cw-stack-sm" style={{ gap: 6 }}>
              <div
                style={{
                  position: 'relative',
                  height: 150,
                  borderRadius: 'var(--cw-radius-sm)',
                  overflow: 'hidden',
                  background: 'var(--cw-surface-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {(editNewDataUrl || editNewGalleryThumb || refImages[editItem.id]) ? (
                  <img
                    src={editNewDataUrl || editNewGalleryThumb || refImages[editItem.id]}
                    alt={editTitle || editItem.title}
                    style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                  />
                ) : (
                  <ImageIcon size={24} style={{ color: 'var(--cw-ink-3)' }} />
                )}
                {(editNewDataUrl || editNewGalleryId) && (
                  <span className="cw-pill tone-warn" style={{ position: 'absolute', top: 6, left: 6, fontSize: 11 }}>
                    待保存新图
                  </span>
                )}
              </div>
              <div className="cw-chips">
                <button
                  type="button"
                  className="cw-btn is-sm"
                  disabled={submitting}
                  onClick={() => editFileRef.current?.click()}
                >
                  <Upload size={12} /> 更换本地图片
                </button>
                <button
                  type="button"
                  className="cw-btn is-sm"
                  disabled={submitting}
                  onClick={() => setEditGalleryPickerOpen(true)}
                >
                  <ImageIcon size={12} /> 从相册替换
                </button>
                {(editNewDataUrl || editNewGalleryId) && (
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    disabled={submitting}
                    onClick={() => {
                      setEditNewDataUrl('');
                      setEditNewGalleryId('');
                      setEditNewGalleryThumb('');
                    }}
                  >
                    <RotateCcw size={12} /> 撤销换图
                  </button>
                )}
              </div>
            </div>
            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>标题 *</span>
              <input type="text" className="cw-input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
            </label>
            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>默认参考用途</span>
              <select
                className="cw-input"
                value={editPurpose}
                onChange={(e) => setEditPurpose(e.target.value as StudioRefPurpose)}
              >
                {REF_PURPOSE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>标签</span>
              <input type="text" className="cw-input" value={editTags} onChange={(e) => setEditTags(e.target.value)} />
            </label>
            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>参考要点说明</span>
              <textarea className="cw-input" rows={3} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
            </label>
            {error && <div className="cw-banner is-error" style={{ fontSize: 12 }}>{error}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="cw-btn is-ghost is-sm" disabled={submitting} onClick={() => setEditItem(null)}>
                取消
              </button>
              <button type="button" className="cw-btn is-primary is-sm" disabled={submitting} onClick={() => void handleConfirmEdit()}>
                {submitting ? '保存中…' : '保存修改'}
              </button>
            </div>
          </div>
        </div>
      )}

      {editGalleryPickerOpen && editItem && (
        <GalleryPickerModal
          ctx={ctx}
          mode="single"
          selectedIds={editNewGalleryId ? [editNewGalleryId] : []}
          title={`为「${editItem.title}」挑选新参考图`}
          onCancel={() => setEditGalleryPickerOpen(false)}
          onConfirm={async (ids) => {
            const gid = ids[0];
            setEditGalleryPickerOpen(false);
            if (!gid) return;
            setEditNewGalleryId(gid);
            setEditNewDataUrl('');
            try {
              const res = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_gallery_image', [gid, 'thumb']);
              if (res?.ok && res.dataUrl) setEditNewGalleryThumb(res.dataUrl);
            } catch {
              // 缩略图加载失败不影响保存替换
            }
          }}
        />
      )}
    </div>
  );
}

/** 试画工坊专用：从自定义参考图库挑选参考图弹窗。 */
export function CustomRefPickerModal({
  items,
  refImages,
  ensureRefImage,
  alreadySelectedIds,
  maxAdd,
  onCancel,
  onConfirm,
}: {
  items: StudioRefItem[];
  refImages: Record<string, string>;
  ensureRefImage: (id: string) => Promise<void>;
  alreadySelectedIds: string[];
  maxAdd: number;
  onCancel: () => void;
  onConfirm: (picked: StudioRefItem[]) => void;
}) {
  const [purposeFilter, setPurposeFilter] = useState<'all' | StudioRefPurpose>('all');
  const [search, setSearch] = useState<string>('');
  const [pickedIds, setPickedIds] = useState<string[]>([]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (purposeFilter !== 'all' && it.purpose !== purposeFilter) return false;
      if (!q) return true;
      return `${it.title} ${it.desc} ${it.tags.join(' ')}`.toLowerCase().includes(q);
    });
  }, [items, purposeFilter, search]);

  useEffect(() => {
    for (const it of filtered.slice(0, 40)) {
      void ensureRefImage(it.id);
    }
  }, [filtered, ensureRefImage]);

  const toggle = (id: string) => {
    if (alreadySelectedIds.includes(id)) return;
    setPickedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= maxAdd) return prev;
      return [...prev, id];
    });
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--cw-scrim)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1200,
        padding: 16,
      }}
    >
      <div className="cw-card cw-stack-sm" style={{ width: '100%', maxWidth: 720, maxHeight: '84vh', padding: 16, gap: 10, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <b style={{ fontSize: 14 }}>从自定义参考图库选择（最多再选 {maxAdd} 张）</b>
          <button type="button" className="cw-link-btn" onClick={onCancel}><X size={16} /></button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="cw-chips">
            <button type="button" className={`cw-chip${purposeFilter === 'all' ? ' is-active' : ''}`} onClick={() => setPurposeFilter('all')}>
              全部
            </button>
            {REF_PURPOSE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`cw-chip${purposeFilter === opt.value ? ' is-active' : ''}`}
                onClick={() => setPurposeFilter(opt.value)}
              >
                {opt.short}
              </button>
            ))}
          </div>
          <input
            type="text"
            className="cw-input"
            style={{ width: 190, fontSize: 12 }}
            placeholder="搜标题或标签…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div style={{ flex: 1, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
          {filtered.map((it) => {
            const exists = alreadySelectedIds.includes(it.id);
            const checked = pickedIds.includes(it.id);
            const thumb = refImages[it.id];
            return (
              <div
                key={it.id}
                onClick={() => toggle(it.id)}
                style={{
                  borderRadius: 'var(--cw-radius-sm)',
                  border: `2px solid ${checked ? 'var(--cw-accent)' : exists ? 'var(--cw-border)' : 'var(--cw-border)'}`,
                  opacity: exists ? 0.85 : 1,
                  padding: 6,
                  cursor: exists ? 'not-allowed' : 'pointer',
                  background: checked ? 'var(--cw-accent-soft)' : 'var(--cw-surface)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ position: 'relative', aspectRatio: '4 / 3', borderRadius: 6, overflow: 'hidden', background: 'var(--cw-surface-muted)' }}>
                  {thumb ? (
                    <img src={thumb} alt={it.title} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <ImageIcon size={20} style={{ color: 'var(--cw-ink-3)' }} />
                    </div>
                  )}
                  <span className="cw-pill tone-accent" style={{ position: 'absolute', top: 4, left: 4, fontSize: 10 }}>
                    {REF_PURPOSE_LABEL[it.purpose]}
                  </span>
                  {checked && (
                    <span
                      style={{
                        position: 'absolute',
                        top: 4,
                        right: 4,
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        background: 'var(--cw-accent-strong)',
                        color: 'var(--cw-accent-ink)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Check size={11} />
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {it.title}{exists ? '（已选）' : ''}
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="cw-time" style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 24 }}>
              暂无可选参考图，先去「参考图库」页签上传或让伴侣收录几张吧~
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="cw-btn is-ghost is-sm" onClick={onCancel}>取消</button>
          <button
            type="button"
            className="cw-btn is-primary is-sm"
            disabled={pickedIds.length === 0}
            onClick={() => onConfirm(items.filter((it) => pickedIds.includes(it.id)))}
          >
            <Plus size={12} /> 添加所选（{pickedIds.length}）
          </button>
        </div>
      </div>
    </div>
  );
}

/** 历史相册一键存为自定义参考图弹窗。 */
export function SaveGalleryAsRefModal({
  ctx,
  record,
  thumbUrl,
  onCancel,
  onSaved,
}: {
  ctx: PanelCtx;
  record: StudioGalleryRecord;
  thumbUrl?: string;
  onCancel: () => void;
  onSaved: (item: StudioRefItem, customRefs: StudioRefItem[]) => void;
}) {
  const [title, setTitle] = useState<string>(record.prompt.slice(0, 22).trim() || record.filename);
  const [purpose, setPurpose] = useState<StudioRefPurpose>('pose');
  const [tags, setTags] = useState<string>('');
  const [desc, setDesc] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const handleSubmit = async () => {
    if (!title.trim()) {
      setError('请填写参考图标题');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await ctx.invoke<{ item: StudioRefItem; customRefs: StudioRefItem[] }>('studio_ref_add', [{
        galleryId: record.id,
        title: title.trim(),
        purpose,
        tags: tags.trim(),
        desc: desc.trim(),
      }]);
      onSaved(res.item, res.customRefs);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--cw-scrim)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1200,
        padding: 16,
      }}
    >
      <div className="cw-card cw-stack-sm" style={{ width: '100%', maxWidth: 440, padding: 16, gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 14 }}>
            <BookmarkPlus size={15} /> 存为自定义参考图
          </span>
          <button type="button" className="cw-link-btn" onClick={onCancel}><X size={16} /></button>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {thumbUrl && (
            <img src={thumbUrl} alt={record.filename} style={{ width: 64, height: 64, borderRadius: 6, objectFit: 'cover' }} />
          )}
          <div className="cw-time">将相册照片「{record.filename}」收藏到自定义参考图库，不会进入衣柜。</div>
        </div>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>参考图标题 *</span>
          <input type="text" className="cw-input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>默认参考用途</span>
          <select className="cw-input" value={purpose} onChange={(e) => setPurpose(e.target.value as StudioRefPurpose)}>
            {REF_PURPOSE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>标签（可选）</span>
          <input type="text" className="cw-input" placeholder="如：坐姿、侧颜" value={tags} onChange={(e) => setTags(e.target.value)} />
        </label>
        <label className="cw-stack-sm" style={{ gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 600 }}>参考说明（可选）</span>
          <textarea className="cw-input" rows={2} placeholder="写清希望参考哪部分，如姿势、构图或光影" value={desc} onChange={(e) => setDesc(e.target.value)} />
        </label>
        {error && <div className="cw-banner is-error" style={{ fontSize: 12 }}>{error}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="cw-btn is-ghost is-sm" disabled={saving} onClick={onCancel}>取消</button>
          <button type="button" className="cw-btn is-primary is-sm" disabled={saving} onClick={() => void handleSubmit()}>
            {saving ? '保存中…' : '存为参考图'}
          </button>
        </div>
      </div>
    </div>
  );
}
