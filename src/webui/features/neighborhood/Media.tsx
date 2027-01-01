import { useEffect, useRef, useState } from 'react';
import { Check, Download, ImagePlus, Images, Upload, X } from 'lucide-react';
import type { NeighborhoodImageInput } from '../../../neighborhood/shared-types';
import type { WebUiPanelContext } from '../../api/types';
import { GalleryPickerModal } from '../../components/GalleryPickerModal';
import { useAction } from './shared';

type Context = { ctx: WebUiPanelContext };
type Photo = {
  mediaId: string;
  caption?: string;
  authorName?: string;
  missing?: boolean;
  canFetchOriginal?: boolean;
  sourcePeerId?: string;
} | NeighborhoodImageInput;

type SaveOriginalResult = { ok: true; galleryId: string; original: boolean; alreadySaved?: boolean; note: string };

async function read(ctx: WebUiPanelContext, image: Photo, full: boolean) {
  if ('mediaId' in image) return (await ctx.invoke('neighborhood_media_read', [{ mediaId: image.mediaId }])).dataUrl;
  if (image.kind === 'upload') return image.dataUrl;
  const result = await ctx.invoke<{ dataUrl?: string }>('studio_gallery_image', [image.galleryId, full ? 'full' : 'thumb', 240]);
  if (!result.dataUrl) throw new Error('相册照片已失效');
  return result.dataUrl;
}

function Tile({ ctx, image, select, disabled, onRetry, onSaveOriginal }: Context & {
  image: Photo; select?: () => void; disabled?: boolean;
  onRetry?: (mediaId: string) => Promise<void>;
  onSaveOriginal?: (mediaId: string, caption?: string) => Promise<SaveOriginalResult>;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [src, setSrc] = useState('');
  const [full, setFull] = useState('');
  const [failed, setFailed] = useState(false);
  const [savedNote, setSavedNote] = useState('');
  const [savingOrig, setSavingOrig] = useState(false);
  const { busy, problem, run } = useAction();
  const gallery = 'kind' in image && image.kind === 'gallery';
  const missing = 'mediaId' in image && image.missing === true;
  const label = image.caption || ('authorName' in image && image.authorName) || '邻里图片';
  const key = 'mediaId' in image ? image.mediaId : gallery ? image.galleryId : image.dataUrl;
  const canSave = !select && 'mediaId' in image && Boolean(onSaveOriginal);

  async function saveOriginal() {
    if (!('mediaId' in image) || !onSaveOriginal || savingOrig) return;
    setSavingOrig(true);
    try {
      const res = await onSaveOriginal(image.mediaId, image.caption);
      setSavedNote(res.note || (res.original ? '已收录原图到「邻里珍藏」' : '已收录清晰留影到「邻里珍藏」'));
    } catch (err) {
      setSavedNote(err instanceof Error ? err.message : '收录失败');
    } finally {
      setSavingOrig(false);
    }
  }
  useEffect(() => {
    if (missing) {
      setFailed(true);
      setSrc('');
      return;
    }
    let active = true;
    function load() {
      read(ctx, image, false).then(url => { if (active) setSrc(url); }, () => { if (active) setFailed(true); });
    }
    const observer = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer?.disconnect();
        load();
      }
    }, { rootMargin: '150px' });
    setFailed(false);
    setSrc('');
    if (observer && button.current) observer.observe(button.current);
    else load();
    return () => { active = false; observer?.disconnect(); };
  }, [ctx, key, missing]);

  if (missing || (failed && 'mediaId' in image && onRetry)) {
    const mediaId = 'mediaId' in image ? image.mediaId : '';
    return <div className="cw-nb-photo cw-stack-sm" style={{ padding: 8, justifyContent: 'center', alignItems: 'center' }}>
      <small>图片暂未取得</small>
      {onRetry && mediaId && (
        <button type="button" className="cw-btn is-sm" disabled={busy || disabled} onClick={() => void run(async () => {
          await onRetry(mediaId);
          setFailed(false);
          const url = await read(ctx, image, false);
          setSrc(url);
        })}>
          {busy ? '重试中…' : '重试加载'}
        </button>
      )}
      {problem}
    </div>;
  }

  return <>
    <button type="button" ref={button} className="cw-nb-photo" title={label} aria-label={(select ? '选择' : '放大') + label}
      disabled={busy || disabled || !src || failed} onClick={() => {
        if (select) return select();
        void run(async () => {
          setFull(gallery ? await read(ctx, image, true) : src);
          dialog.current?.showModal();
        });
      }}>
      {failed ? '图片失效' : src ? <img src={src} alt={label} onError={() => setFailed(true)} /> : '加载中…'}
    </button>
    {canSave && !failed && src && (
      <div className="cw-chips" style={{ gap: 6 }}>
        <button type="button" className="cw-btn is-sm is-ghost" disabled={savingOrig || disabled}
          onClick={() => void saveOriginal()}>
          {savedNote && !/失败|错误/.test(savedNote) ? <><Check size={12} />已收进邻里珍藏</> : <><Download size={12} />{savingOrig ? '收录中…' : ('mediaId' in image && image.canFetchOriginal === false ? '收进邻里珍藏' : '收录原图到相册')}</>}
        </button>
        {savedNote && <small role="status">{savedNote}</small>}
      </div>
    )}
    {problem}
    {!select && <dialog ref={dialog} className="cw-nb-lightbox" aria-label="查看大图" onClose={() => setFull('')}
      onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}>
      {full && <div className="cw-stack-sm">
        <img src={full} alt={label} />
        <div className="cw-nb-between">
          <span>{label}{savedNote ? ` · ${savedNote}` : ''}</span>
          <div className="cw-chips">
            {canSave && (
              <button type="button" className="cw-btn is-sm" disabled={savingOrig || disabled}
                onClick={() => void saveOriginal()}>
                <Download size={13} />{savingOrig ? '收录中…' : '收录原图到邻里珍藏'}
              </button>
            )}
            <a className="cw-btn is-primary is-sm" href={full} download={'邻里留影.' + (full.startsWith('data:image/jpeg') ? 'jpg' : 'png')}>另存图片</a>
            <button type="button" className="cw-btn is-sm" onClick={() => dialog.current?.close()}>关闭</button>
          </div>
        </div>
      </div>}
    </dialog>}
  </>;
}

export function PhotoGrid({ ctx, images, remove, disabled, removeLabel = '移除', compact = false, onRetry, onSaveOriginal }: Context & {
  images?: Photo[]; remove?(index: number): void; disabled?: boolean; removeLabel?: string; compact?: boolean;
  onRetry?: (mediaId: string) => Promise<void>;
  onSaveOriginal?: (mediaId: string, caption?: string) => Promise<SaveOriginalResult>;
}) {
  if (!images?.length) return null;
  return <div className={'cw-nb-photos' + (compact ? ' is-compact' : '')}>
    {images.map((image, i) => <div key={i} className={compact ? 'cw-nb-photo-draft' : 'cw-stack-sm'}>
      <Tile ctx={ctx} image={image} onRetry={onRetry} onSaveOriginal={compact ? undefined : onSaveOriginal} />
      {!compact && 'authorName' in image && <small>{image.authorName}</small>}
      {!compact && image.caption && <small>{image.caption}</small>}
      {remove && (compact
        ? <button type="button" className="cw-nb-photo-x" aria-label={removeLabel} title={removeLabel}
            disabled={disabled} onClick={() => remove(i)}><X size={12} /></button>
        : <button type="button" className="cw-btn is-sm" disabled={disabled} onClick={() => remove(i)}>{removeLabel}</button>)}
    </div>)}
  </div>;
}

/** 复用全站通用 GalleryPickerModal，不再重复维护独立相册弹窗。 */
export function GalleryPicker({ ctx, label, pick, pickMany, disabled, exclude = [], maxSelect = 1, title = '从本机相册挑图' }: Context & {
  label: string;
  pick?(id: string): void;
  pickMany?(ids: string[]): void;
  disabled: boolean;
  exclude?: string[];
  maxSelect?: number;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="cw-btn is-sm" disabled={disabled} onClick={() => setOpen(true)}>
      <Images size={13} />{label}
    </button>
    {open && <GalleryPickerModal
      ctx={ctx}
      title={title}
      mode={maxSelect > 1 ? 'multi' : 'single'}
      maxSelect={maxSelect}
      quickPick={maxSelect === 1}
      selectedIds={[]}
      excludedIds={exclude}
      allowedCategories={['photo']}
      defaultCategory="photo"
      onCancel={() => setOpen(false)}
      onConfirm={ids => {
        setOpen(false);
        const added = ids.filter(id => !exclude.includes(id));
        if (!added.length) return;
        if (pickMany) pickMany(added);
        else if (pick) added.forEach(id => pick(id));
      }}
    />}
  </>;
}

function upload(file: File): Promise<NeighborhoodImageInput> {
  if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 32 * 1024 * 1024) {
    throw new Error('请选择不超过 32 MiB 的 PNG 或 JPEG 图片');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ kind: 'upload', dataUrl: String(reader.result) });
    reader.onerror = () => reject(new Error('无法读取图片'));
    reader.readAsDataURL(file);
  });
}

/** 紧凑可收起的聊天发图菜单：平时仅占一个图标按钮，点击后选择「相册挑图」或「本地上传」。 */
export function Attachments({ ctx, images, change, setReading, limit, disabled }: Context & {
  setReading(value: boolean): void;
  images: NeighborhoodImageInput[]; change(images: NeighborhoodImageInput[]): void; limit: number; disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const { busy, run, problem } = useAction();
  const remaining = Math.max(0, limit - images.length);
  const blocked = disabled || busy || remaining <= 0;
  const pickedGalleryIds = images.flatMap(item => item.kind === 'gallery' ? [item.galleryId] : []);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  return <div className="cw-nb-attach-wrap" ref={wrap}>
    <button
      type="button"
      className={'cw-btn is-sm is-ghost cw-nb-tool-btn' + (images.length ? ' is-active' : '')}
      aria-expanded={menuOpen}
      aria-haspopup="menu"
      aria-label="发送图片"
      title={blocked && remaining <= 0 ? `已选满 ${limit} 张图片` : '发送图片（相册挑图或本地上传）'}
      disabled={disabled || busy}
      onClick={() => setMenuOpen(open => !open)}
    >
      <ImagePlus size={15} />
      <span>{busy ? '读图中…' : images.length ? `图片 ${images.length}/${limit}` : '发图'}</span>
    </button>
    {menuOpen && <div className="cw-nb-popover" role="menu" aria-label="发图方式">
      <button type="button" role="menuitem" className="cw-nb-popover-item" disabled={blocked} onClick={() => {
        setMenuOpen(false);
        setGalleryOpen(true);
      }}>
        <Images size={14} />从本机相册挑图
      </button>
      <button type="button" role="menuitem" className="cw-nb-popover-item" disabled={blocked} onClick={() => {
        setMenuOpen(false);
        input.current?.click();
      }}>
        <Upload size={14} />本地选图上传
      </button>
    </div>}
    <input type="file" hidden ref={input} accept="image/png,image/jpeg" multiple onChange={e => {
      const files = Array.from(e.target.files ?? []);
      e.target.value = '';
      void run(async () => {
        if (files.length + images.length > limit) throw new Error('每条最多 ' + limit + ' 张，请重新选择');
        setReading(true);
        try {
          change([...images, ...await Promise.all(files.map(upload))]);
        } finally {
          setReading(false);
        }
      });
    }} />
    {galleryOpen && <GalleryPickerModal
      ctx={ctx}
      title={`从本机相册挑图（还可挑 ${remaining} 张）`}
      mode={remaining > 1 ? 'multi' : 'single'}
      maxSelect={Math.max(1, remaining)}
      quickPick={remaining === 1}
      selectedIds={[]}
      excludedIds={pickedGalleryIds}
      allowedCategories={['photo']}
      defaultCategory="photo"
      onCancel={() => setGalleryOpen(false)}
      onConfirm={ids => {
        setGalleryOpen(false);
        const fresh = ids.filter(id => !pickedGalleryIds.includes(id)).slice(0, remaining);
        if (fresh.length) change([...images, ...fresh.map(galleryId => ({ kind: 'gallery' as const, galleryId }))]);
      }}
    />}
    {problem}
  </div>;
}
