import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Heart, House, MessageCircle, Star, X } from 'lucide-react';
import { toErrorMessage } from '../../api/client';
import type { StudioGalleryRecord as Photo, StudioImggenOverviewPayload as Overview } from '../../api/types';
import type { ModuleRuntimeProps } from '../../shell/types';
import { useEscapeClose } from '../../utils/hooks';
import { fetchFullGalleryImage, getFullImageCache, getThumbCache, setViewCache } from '../../utils/viewCache';
import { SourceBadge } from './GalleryStoryWall';

type Reply = Pick<Photo, 'companionNote' | 'companionNoteAt' | 'companionMood'>;
type Patch = Reply & Pick<Photo, 'ownerNote' | 'ownerNoteAt'>;
type Runtime = Pick<ModuleRuntimeProps, 'ctx' | 'navigate' | 'refreshDashboard'>;

// 邀请后只查对应照片的文字，切换照片或关闭灯箱也能收到回信。
export function useGalleryReplies(ctx: Runtime['ctx'], patch: (id: string, fields: Patch) => void) {
  const [pending, setPending] = useState<Record<string, { previousNoteAt: number; expires: number }>>({});
  useEffect(() => {
    const timers: number[] = [];
    let stopped = false;
    for (const [id, invitation] of Object.entries(pending)) {
      async function check() {
        let done = false;
        try {
          const reply = await ctx.invoke<Reply>('studio_gallery_notes', [{ id }]);
          if (stopped || ctx.signal.aborted) return;
          if (reply.companionNoteAt && reply.companionNoteAt > invitation.previousNoteAt) {
            patch(id, { ...reply, companionMood: reply.companionMood });
            done = true;
          }
        } catch {
          // 网络短暂中断时继续等待，超时后仍可刷新相册查看。
        }
        if (stopped || ctx.signal.aborted) return;
        if (done || Date.now() >= invitation.expires) {
          setPending(prev => {
            const next = { ...prev };
            delete next[id];
            return next;
          });
        } else timers.push(window.setTimeout(check, 4000));
      }
      timers.push(window.setTimeout(check, 3000));
    }
    return () => {
      stopped = true;
      timers.forEach(timer => window.clearTimeout(timer));
    };
  }, [ctx, pending, patch]);
  function watch(id: string, previousNoteAt: number) {
    setPending(prev => ({ ...prev, [id]: { previousNoteAt, expires: Date.now() + 180000 } }));
  }
  return { pending, watch };
}

interface Props extends Runtime {
  data: Overview;
  photo: Photo;
  thumb?: string;
  photos: Photo[];
  actions: ReactNode;
  close: () => void;
  open: (p: Photo) => void;
  star: () => void;
  patch: (id: string, fields: Patch) => void;
  replies: ReturnType<typeof useGalleryReplies>;
  feedback: string;
}

function time(ts?: number) {
  return ts ? new Date(ts).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }) : '';
}

function useFullPhoto(ctx: Runtime['ctx'], id: string) {
  const [result, setResult] = useState<{ id: string; failed: boolean }>();
  useEffect(() => {
    let stopped = false;
    void fetchFullGalleryImage(ctx, id).then(hit => {
      if (!stopped && !ctx.signal.aborted) setResult({ id, failed: !hit });
    });
    return () => { stopped = true; };
  }, [ctx, id]);
  return { full: getFullImageCache(id), failed: result?.id === id && result.failed };
}

export function GalleryLightbox(props: Props) {
  const { photo, photos, open, close } = props;
  const { full, failed } = useFullPhoto(props.ctx, photo.id);
  const url = full?.dataUrl || props.thumb || getThumbCache(photo.id);
  const index = photos.findIndex(p => p.id === photo.id);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [roomId, setRoomId] = useState('main');
  const box = useRef<HTMLDivElement>(null);
  const active = useRef(document.activeElement);
  useEscapeClose(true, close);
  useEffect(() => {
    const previous = active.current;
    return () => { if (previous instanceof HTMLElement) previous.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    box.current?.scrollTo(0, 0);
  }, [photo.id]);
  const step = (delta: number) => {
    if (index >= 0 && photos[index + delta]) open(photos[index + delta]);
  };
  return (
    <div className="cw-story-shade" role="dialog" aria-modal="true" aria-label="照片与双人回忆"
        onClick={e => { if (e.target === e.currentTarget) close(); }}
        onKeyDown={e => {
          if (e.isDefaultPrevented() || e.nativeEvent.isComposing) return;
          if (e.key === 'Tab') {
            const controls = e.currentTarget.querySelectorAll<HTMLElement>('button:enabled, textarea:enabled, input:enabled, select:enabled, summary');
            const first = controls[0], last = controls[controls.length - 1];
            if (e.shiftKey && (e.target === first || e.target === box.current)) { e.preventDefault(); last?.focus(); }
            else if (!e.shiftKey && e.target === last) { e.preventDefault(); first?.focus(); }
          }
          if ((e.target as HTMLElement).matches('textarea, input, select')) return;
          if (e.key === 'ArrowLeft') step(-1);
          if (e.key === 'ArrowRight') step(1);
        }}>
      <div className="cw-story-box" ref={box} tabIndex={-1}>
        <div className="cw-story-stage">
          {url && <img src={url} alt={photo.prompt || photo.filename} />}
          {!full && <span className="cw-story-loading">{failed ? '原图暂不可用' : '正在载入无损原图…'}</span>}
          <button type="button" className="cw-story-prev" aria-label="上一张" disabled={index <= 0} onClick={() => step(-1)}><ChevronLeft /></button>
          <button type="button" className="cw-story-next" aria-label="下一张" disabled={index < 0 || index >= photos.length - 1} onClick={() => step(1)}><ChevronRight /></button>
          {index >= 0 && <small>{index + 1} / {photos.length}</small>}
        </div>
        <PhotoPanel key={photo.id} {...props} roomId={roomId} setRoomId={setRoomId}
          composedPrompt={full?.record?.composedPrompt}
          draft={drafts[photo.id] ?? photo.ownerNote ?? ''}
          edit={value => setDrafts(prev => ({ ...prev, [photo.id]: value }))} />
      </div>
      <button type="button" className="cw-story-close" aria-label="关闭灯箱" onClick={close}><X size={20} /></button>
    </div>
  );
}

type PanelProps = Props & {
  composedPrompt?: string;
  roomId: string; setRoomId: (id: string) => void; draft: string; edit: (value: string) => void;
};

function PhotoPanel({ photo, data, ctx, navigate, refreshDashboard, draft, edit, roomId, setRoomId,
  actions, star, patch, replies, feedback, composedPrompt }: PanelProps) {
  const { id } = photo;
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [placed, setPlaced] = useState<{ roomId: string; roomName: string; mode: string }>();
  const rooms = data.galleryRooms ?? [];
  const room = rooms.find(r => r.id === roomId) ?? rooms[0];
  const waiting = Boolean(replies.pending[id]);
  const dirty = draft !== (photo.ownerNote ?? '');
  async function run(task: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(task);
    setError('');
    setMessage('');
    try { await action(); }
    catch (err) { setError(toErrorMessage(err)); }
    finally { setBusy(''); }
  }
  async function save() {
    const { record } = await ctx.invoke<{ record: Photo }>('studio_gallery_update_note', [{ id, ownerNote: draft }]);
    patch(id, { ownerNote: record.ownerNote, ownerNoteAt: record.ownerNoteAt });
    edit(record.ownerNote ?? '');
    setMessage(record.ownerNote ? '回忆已保存' : '已清除你的批注');
  }
  async function invite() {
    if (dirty) await save();
    const { previousNoteAt } = await ctx.invoke<{ previousNoteAt: number }>('studio_gallery_invite_note', [{ id, prompt }]);
    replies.watch(id, previousNoteAt ?? 0);
    setPrompt('');
    setMessage('');
  }
  function place(mode: 'frame' | 'sticker') {
    void run(mode, async () => {
      const result = await ctx.invoke<{ roomId: string; roomName: string; mode: string }>('studio_gallery_place_room',
        [{ galleryId: id, mode, roomId: room.id, label: photo.date + ' · ' + (photo.scene || '时光相册') }]);
      setViewCache('room_snapshot', null);
      setPlaced(result);
      void refreshDashboard();
    });
  }
  return (
    <aside className="cw-story-panel">
      <div className="cw-story-row"><SourceBadge data={data} photo={photo} /><time>{time(photo.createdAt)}</time></div>
      <div className="cw-story-meta">
        <strong>{photo.profileName}</strong> {photo.width && photo.height && <span>{photo.width} × {photo.height}</span>}
        <div>{photo.filename}</div>
      </div>
      <div className="cw-story-actions">
        <button type="button" className="cw-btn is-sm" aria-pressed={!!photo.starred} onClick={star}>
          <Star size={14} fill={photo.starred ? 'currentColor' : 'none'} />{photo.starred ? '已收藏' : '收藏'}
        </button>
        {actions}
      </div>
      {feedback && <div role="status">{feedback}</div>}
      <section className="cw-story-section">
        <h3><MessageCircle size={16} /> 双人回忆批注</h3>
        <div className="cw-story-row">
          <label htmlFor="cw-story-memory">你的回忆</label>
          <small>{time(photo.ownerNoteAt)}</small>
        </div>
        <textarea className="cw-input" id="cw-story-memory" rows={3} maxLength={500} value={draft}
          readOnly={busy === 'save' || busy === 'invite'} onChange={e => edit(e.target.value)}
          placeholder="这一天，你最想记住什么？" />
        <div className="cw-story-row">
          <small>{draft.length} / 500</small>
          <button type="button" className="cw-btn is-sm" disabled={!dirty || !!busy} onClick={() => void run('save', save)}>
            {busy === 'save' ? '保存中…' : '保存回忆'}
          </button>
        </div>
        {message && <div role="status">{message}</div>}
        <div className="cw-story-reply">
          <div className="cw-story-row"><b><Heart size={13} /> 她的感想</b><small>{time(photo.companionNoteAt)}</small></div>
          {photo.companionMood && <strong>{photo.companionMood}</strong>}
          <p>{photo.companionNote || '邀请她一起看看这张照片吧。'}</p>
        </div>
        <input className="cw-input" value={prompt} aria-label="邀请引导语" placeholder="想对她说一句什么？（可选）"
          maxLength={200} disabled={!!busy || waiting} onChange={e => setPrompt(e.target.value)} />
        <button type="button" className="cw-btn is-primary" disabled={!!busy || waiting} onClick={() => void run('invite', invite)}>
          {waiting ? '轻缩略图已送达，等待她的感想…' : busy === 'invite' ? '正在准备轻缩略图…' : '💌 邀她看图留感想（发送轻缩略图）'}
        </button>
        {dirty && <small>邀请时会一并保存你的回忆。</small>}
      </section>
      {room && (
        <section className="cw-story-section">
          <h3><House size={16} /> 联动 3D 小房间</h3>
          {rooms.length > 1 ? (
            <select className="cw-input" aria-label="目标房间" value={room.id} disabled={!!busy}
              onChange={e => { setRoomId(e.target.value); setPlaced(undefined); }}>
              {rooms.map(r => <option key={r.id} value={r.id}>{r.name} · {r.isDiorama ? '3D' : '平面'}</option>)}
            </select>
          ) : <small>{room.name}</small>}
          <button type="button" className="cw-btn" disabled={!!busy} onClick={() => place('frame')}>🖼️ 挂进房间相框</button>
          <button type="button" className="cw-btn" disabled={!!busy} onClick={() => place('sticker')}>
            {room.isDiorama ? '✨ 做成 3D 贴纸入展示柜' : '✨ 做成贴纸放进房间'}
          </button>
          {placed && <div className="cw-story-row" role="status">
            已{placed.mode === 'frame' ? '挂进' : '摆进'}「{placed.roomName}」{placed.mode === 'frame' && '的相框'}
            <button type="button" className="cw-btn is-sm" onClick={() => navigate('room', { targetId: placed.roomId })}>去小房间查看</button>
          </div>}
        </section>
      )}
      <details><summary>提示词与生成信息</summary>
        <p>{[photo.model, photo.loraWeightPreset, photo.scene, ...(photo.outfits ?? []), '参考图 ' + photo.refCount + ' 张', photo.qqNote].filter(Boolean).join(' · ')}</p>
        <p>{composedPrompt || photo.composedPrompt || photo.prompt}</p>
      </details>
      {error && <div role="alert">{error}</div>}
    </aside>
  );
}
