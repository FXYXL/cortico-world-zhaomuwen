import { useEffect, useRef, useState } from 'react';
import type { ActivityBinding, PublicMessage, PublicPetCard, SharedActivityPhoto } from '../../../neighborhood/shared-types';
import type { WebUiPanelContext } from '../../api/types';
import { GalleryPicker, PhotoGrid } from './Media';
import { Message } from './Chat';
import { NoticeButton } from './NoticeButton';
import { useAction } from './shared';
import './neighborhood.css';

type Props = ActivityBinding & { ctx: WebUiPanelContext };

export type UnifiedActivityPhoto =
  | { key: string; kind: 'shared'; mediaId: string; caption?: string; authorName?: string }
  | { key: string; kind: 'local'; galleryId: string; caption?: string };

/** 汇总多宠活动的共享留影与本机补贴相册照片（按 sourceGalleryId 与 mediaId 自动去重），供卡片封面与精装弹窗画册统一渲染。 */
export function collectActivityPhotos(
  photos?: SharedActivityPhoto[],
  localGalleryIds?: string[],
): UnifiedActivityPhoto[] {
  const out: UnifiedActivityPhoto[] = [];
  const localSet = new Set<string>();
  const mediaSet = new Set<string>();
  for (const gId of localGalleryIds ?? []) {
    if (!gId || localSet.has(gId)) continue;
    localSet.add(gId);
    out.push({ key: 'gal:' + gId, kind: 'local', galleryId: gId, caption: '本机相册留影' });
  }
  for (const p of photos ?? []) {
    if (!p?.mediaId || mediaSet.has(p.mediaId)) continue;
    if (p.sourceGalleryId && localSet.has(p.sourceGalleryId)) continue;
    mediaSet.add(p.mediaId);
    out.push({
      key: 'nb:' + p.mediaId,
      kind: 'shared',
      mediaId: p.mediaId,
      caption: p.caption || (p.authorName ? `${p.authorName} 分享的留影` : '邻里留影'),
      authorName: p.authorName,
    });
  }
  return out;
}

function useActivityPhotoSrc(ctx: WebUiPanelContext, photo: UnifiedActivityPhoto | undefined, full: boolean) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const key = photo?.key ?? '';
  useEffect(() => {
    if (!photo) {
      setSrc('');
      setFailed(false);
      return;
    }
    let alive = true;
    setSrc('');
    setFailed(false);
    const load = photo.kind === 'shared'
      ? ctx.invoke<{ dataUrl: string }>('neighborhood_media_read', [{ mediaId: photo.mediaId }]).then(r => r.dataUrl)
      : ctx.invoke<{ dataUrl?: string }>('studio_gallery_image', [photo.galleryId, full ? 'full' : 'thumb', full ? 1200 : 420])
          .then(r => {
            if (!r.dataUrl) throw new Error('相册图片已失效');
            return r.dataUrl;
          });
    load.then(
      url => { if (alive) setSrc(url); },
      () => { if (alive) setFailed(true); },
    );
    return () => { alive = false; };
  }, [ctx, key, full]);
  return { src, failed };
}

/** 与单宠 TripCard/MealCard 同款的卡片顶部封面图（复用 .cw-outing-cover 样式）。 */
export function ActivityCoverThumb({ ctx, photos, title, onOpen }: {
  ctx: WebUiPanelContext;
  photos: UnifiedActivityPhoto[];
  title: string;
  onOpen: () => void;
}) {
  const first = photos[0];
  const { src, failed } = useActivityPhotoSrc(ctx, first, false);
  if (!first || failed) return null;
  return (
    <div className="cw-outing-cover">
      <button type="button" className="cw-outing-photo" onClick={onOpen} aria-label={'翻看留影 · ' + title}>
        {src ? <img src={src} alt={first.caption || title} /> : <span className="cw-time">加载留影…</span>}
      </button>
      <span className="cw-outing-counter">{photos.length} 张</span>
    </div>
  );
}

function AlbumThumbButton({ ctx, photo, active, onSelect }: {
  ctx: WebUiPanelContext;
  photo: UnifiedActivityPhoto;
  active: boolean;
  onSelect: () => void;
}) {
  const { src, failed } = useActivityPhotoSrc(ctx, photo, false);
  return (
    <button
      type="button"
      className={`cw-outing-photo${active ? ' is-active' : ''}`}
      onClick={onSelect}
      title={photo.caption || '切换留影'}
    >
      {failed ? <small>失效</small> : src ? <img src={src} alt={photo.caption || ''} /> : <small>…</small>}
    </button>
  );
}

/** 与单宠 TravelPhotos 同款的详情弹窗左侧画册 + 底部胶片缩略图条 + 点击大图灯箱。 */
export function ActivityPhotoAlbum({ ctx, photos, title }: {
  ctx: WebUiPanelContext;
  photos: UnifiedActivityPhoto[];
  title: string;
}) {
  const [selectedKey, setSelectedKey] = useState(photos[0]?.key ?? '');
  const dialog = useRef<HTMLDialogElement>(null);
  const current = photos.find(p => p.key === selectedKey) ?? photos[0];
  const idx = current ? photos.indexOf(current) : 0;
  const { src, failed } = useActivityPhotoSrc(ctx, current, true);
  if (!current) return null;
  const caption = current.caption || title;
  return (
    <div className="cw-outing-photos">
      <div className="cw-outing-cover">
        <button
          type="button"
          className="cw-outing-photo"
          disabled={!src || failed}
          onClick={() => dialog.current?.showModal()}
          title="点击查看大图"
        >
          {failed ? <span className="cw-time">这张留影暂时无法读取</span> : src ? <img src={src} alt={caption} /> : <span className="cw-time">加载高清留影…</span>}
        </button>
        <span className="cw-outing-caption">{caption}</span>
        <span className="cw-outing-counter">{idx + 1}/{photos.length}</span>
      </div>
      {photos.length > 1 && (
        <div className="cw-outing-film">
          {photos.map(p => (
            <AlbumThumbButton
              key={p.key}
              ctx={ctx}
              photo={p}
              active={p.key === current.key}
              onSelect={() => setSelectedKey(p.key)}
            />
          ))}
        </div>
      )}
      <dialog
        ref={dialog}
        className="cw-nb-lightbox"
        aria-label="查看留影原图"
        onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}
      >
        {src && (
          <div className="cw-stack-sm">
            <img src={src} alt={caption} />
            <div className="cw-nb-between">
              <span>{caption}</span>
              <div className="cw-chips">
                <a className="cw-btn is-primary is-sm" href={src} download={'邻里留影.' + (src.startsWith('data:image/jpeg') ? 'jpg' : 'png')}>另存图片</a>
                <button type="button" className="cw-btn is-sm" onClick={() => dialog.current?.close()}>关闭</button>
              </div>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}

export function ActivityArchive({ ctx, kind, activityId, members, defaultOpen = false }: Props & {
  members: PublicPetCard[];
  defaultOpen?: boolean;
}) {
  const [rows, setRows] = useState<PublicMessage[]>([]);
  const [total, setTotal] = useState<number>();
  const { run, busy, problem } = useAction();
  const booted = useRef(false);
  const load = (offset = rows.length) => run(async () => {
    const page = await ctx.invoke('neighborhood_activity_archive', [{ kind, activityId, offset, limit: 20 }]);
    setRows(previous => offset === 0 ? page.messages : previous.concat(page.messages));
    setTotal(page.total);
  });
  useEffect(() => {
    booted.current = false;
    setRows([]);
    setTotal(undefined);
  }, [kind, activityId]);
  useEffect(() => {
    if (!defaultOpen || booted.current) return;
    booted.current = true;
    void load(0);
  }, [defaultOpen, kind, activityId]);
  const titleText = total !== undefined ? `💬 那天她们聊了什么（${total} 条）` : '💬 那天她们聊了什么';
  return <details className="cw-nb-archive" open={defaultOpen || undefined} onToggle={event => {
    if (event.currentTarget.open && total === undefined && !busy) {
      booted.current = true;
      void load(0);
    }
  }}>
    <summary>{titleText}</summary>
    {total === 0 && <small>这场活动没有留下公开聊天记录</small>}
    {!!rows.length && <div className="cw-nb-log">
      {rows.map(message => <Message ctx={ctx} key={message.id} message={message} members={members} />)}
    </div>}
    {problem}
    {busy ? <small role="status">正在读取…</small> : (problem || (total !== undefined && total > rows.length)) &&
      <button type="button" className="cw-btn is-sm" onClick={() => void load()}>{problem ? '重新加载' : '加载更多'}</button>}
  </details>;
}

type Draft = { base: string; text: string };
type Entry = { myNote: string; pendingNote?: string; photos?: SharedActivityPhoto[]; localGalleryIds?: string[] };

export function noteState({ myNote, pendingNote }: Entry, draft?: Draft) {
  const stored = [myNote, pendingNote].filter(Boolean).join('\n');
  const base = draft?.base ?? myNote;
  const text = draft?.text ?? myNote;
  const added = stored === base || stored === text ? '' : stored.startsWith(base + '\n')
    ? stored.slice(base.length + 1) : stored;
  return { base, text, stored, added, dirty: text !== stored || !!pendingNote };
}

/** 独立拆出的留影墙管理区（可放在弹窗下半段工具区，避免挡住顶部的感想与现场对话）。 */
export function ActivityPhotosManage({ ctx, activityId, entry, busy, save }: Pick<Props, 'ctx' | 'activityId'> & {
  entry: Entry;
  busy: boolean;
  save(patch: { activityId: string; localGalleryIds?: string[] }): Promise<boolean>;
}) {
  const local = entry.localGalleryIds ?? [];
  return (
    <section className="cw-stack-sm" aria-label="活动留影墙">
      <strong>活动留影墙与相册补贴</strong>
      <PhotoGrid ctx={ctx} images={entry.photos} />
      {!entry.photos?.length && !local.length && <small>当天没有共享留影，也可以从本机相册补几张。</small>}
      <PhotoGrid ctx={ctx} images={local.map(galleryId => ({ kind: 'gallery', galleryId }))} disabled={busy}
        removeLabel="移除补贴" remove={index => void save({ activityId, localGalleryIds: local.filter((_, i) => i !== index) })} />
      <div className="cw-chips">
        <GalleryPicker ctx={ctx} label="本机补贴相册照片" title="本机补贴相册照片（可多选）"
          disabled={busy || local.length >= 100} exclude={local} maxSelect={Math.max(1, 100 - local.length)}
          pickMany={ids => void save({ activityId, localGalleryIds: [...local, ...ids] })} />
        <small>补贴只在本机显示，移除不会删除相册原图。</small>
      </div>
    </section>
  );
}

/** 独立拆出的本机专属感想区（可置于详情阅读弹窗顶部黄金位，优先展示感言内容并支持随时编辑或请她写感言）。 */
export function ActivityNoteEditor({ ctx, kind, activityId, petName, entry, busy, save }: Props & {
  petName?: string;
  entry: Entry;
  busy: boolean;
  save(patch: { activityId: string; myNote?: string; expectedNote?: string }): Promise<boolean>;
}) {
  const [draft, edit] = useState<Draft>();
  const { base, text, stored, added, dirty } = noteState(entry, draft);
  const dining = kind === 'dining';
  const blocked = busy || !!added || text.length > 1000;
  async function persist() {
    if (!dirty) return true;
    if (blocked || !await save({ activityId, myNote: text, expectedNote: stored })) return false;
    edit(undefined);
    return true;
  }
  function resolve(append: boolean) {
    const next = append ? [text, added].filter(Boolean).join('\n') : text;
    edit(next === stored && !entry.pendingNote ? undefined : { base: stored, text: next });
  }

  return (
    <section className="cw-stack-sm" aria-label={dining ? '本机专属感想' : '本机专属手账感想'}>
      <div className="cw-outing-row">
        <strong>{dining ? '餐后感想' : '手账感想'}</strong>
        <NoticeButton ctx={ctx} petName={petName} kind={kind} activityId={activityId} disabled={blocked}
          beforeSend={async () => {
            if (!await persist()) throw new Error('手写草稿尚未保存，这次没有发送感言请求。');
          }} />
      </div>
      {added && <div role="status" className="cw-nb-merge cw-stack-sm">
        <strong>她写好了感言，手写内容已保留</strong>
        <span>{added}</span>
        <div className="cw-chips">
          <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => resolve(true)}>追加她写的感言</button>
          <button type="button" className="cw-btn is-sm" disabled={busy} onClick={() => resolve(false)}>仅保留我的手写</button>
        </div>
      </div>}
      <textarea className="cw-input" aria-label={dining ? '本机专属感想' : '本机专属手账感想'} rows={text.length > 80 ? 3 : 2}
        maxLength={1000} disabled={busy} value={text} onChange={e => {
          const value = e.target.value;
          edit(value === stored && !entry.pendingNote ? undefined : { base, text: value });
        }}
        placeholder={dining ? '写下这一餐的回忆，或点右上角请她亲笔写一段感言（只保存在本机）…' : '记下这一趟的感受，或点右上角请她写一段手账感言（只保存在本机）…'} />
      {text.length > 1000 && <small role="alert">合并后超过 1000 字，请精简后保存。原文和感言仍保存在本机。</small>}
      {dirty && <div className="cw-chips">
        <button type="button" className="cw-btn is-sm is-primary" disabled={blocked}
          onClick={persist}>保存感想</button>
      </div>}
    </section>
  );
}

export function ActivityNote({ ctx, kind, activityId, petName, entry, busy, save }: Props & {
  petName?: string;
  entry: Entry;
  busy: boolean;
  save(patch: { activityId: string; myNote?: string; expectedNote?: string; localGalleryIds?: string[] }): Promise<boolean>;
}) {
  return <>
    <ActivityNoteEditor ctx={ctx} kind={kind} activityId={activityId} petName={petName} entry={entry} busy={busy} save={save} />
    <ActivityPhotosManage ctx={ctx} activityId={activityId} entry={entry} busy={busy} save={save} />
  </>;
}
