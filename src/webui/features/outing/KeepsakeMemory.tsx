import { useEffect, useRef, useState } from 'react';
import { Archive, BookOpen, Compass, Sparkles, Upload } from 'lucide-react';
import { toErrorMessage } from '../../api/client.ts';
import type { KeepsakeMemoryDetail, OutingKeepsakeItem, WebUiPanelContext } from '../../api/types.ts';
import { AiStickerModal } from '../../components/AiStickerModal.tsx';
import { GiftIcon, GiftMark, localDateTime, OutingDialog, TripMeta, TripPhoto, type Photo } from './Shared.tsx';

export function KeepsakeStamp({ item }: { item: OutingKeepsakeItem }) {
  return item.stickerDataUrl ? <GiftMark item={item} size={68} />
    : <span className="cw-outing-stamp"><GiftMark item={item} size={28} /></span>;
}

export async function readSticker(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const brush = canvas.getContext('2d');
    if (!brush) throw new Error('无法处理贴图。');
    brush.imageSmoothingQuality = 'high';
    brush.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.88);
  } catch {
    throw new Error('这张图片无法读取，请换一张 PNG、JPEG 或 WebP 试试。');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function StickerButton({ ctx, item, busy, ai, save }: {
  ctx: WebUiPanelContext; item: OutingKeepsakeItem; busy: boolean; ai?: boolean; save: (dataUrl: string) => Promise<void>;
}) {
  const [drawing, setDrawing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setUploading(true);
    setError('');
    try {
      await save(await readSticker(file));
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setUploading(false);
    }
  }
  return (
    <>
      <input hidden type="file" accept="image/*" ref={fileInput} aria-label="选择小物贴图" onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) void upload(file);
      }} />
      <button className="cw-btn is-sm" disabled={busy || uploading} onClick={() => fileInput.current?.click()}>
        <Upload size={14} />{uploading ? '保存中…' : '上传贴图'}
      </button>
      {error && <span role="alert" className="cw-banner is-error">{error}</span>}
      {ai && <button className="cw-btn is-sm" disabled={busy || uploading} onClick={() => setDrawing(true)}>
        <Sparkles size={14} />{item.stickerAsset ? '重画贴纸' : 'AI 画小物贴纸'}
      </button>}
      {drawing && (
        <AiStickerModal ctx={ctx} title={`小物贴纸 · ${item.name}`} mode="sticker" galleryCategory="room_object"
          defaultPrompt={`只画一件「${item.name}」，来自「${item.placeName}」。物语：${item.story}。`
            + 'Q 版治愈手绘小物摆件，圆润轮廓，温暖低饱和配色，精致材质细节，清晰描边。'
            + '单体居中构图，完整展示，四周留白，纯白背景便于自动去背，无投影、无人物、无手、无场景、无文字水印。'}
          onCancel={() => setDrawing(false)} onConfirm={async (dataUrl) => {
            await save(dataUrl);
            setDrawing(false);
          }} />
      )}
    </>
  );
}

export function SouvenirBadge({ label, icon }: { label: string; icon?: string }) {
  return (
    <span className="cw-souvenir">
      <GiftIcon icon={icon} size={25} />
      <span>{label}</span>
    </span>
  );
}

export function KeepsakeMemory({ ctx, id, close, openTrip, visitShelf, onRemoved, saveSticker, ai }: {
  openTrip: (id: string) => void;
  ai?: boolean;
  saveSticker?: (dataUrl: string) => Promise<void>;
  ctx: WebUiPanelContext; id: string; close: () => void; visitShelf?: () => void; onRemoved?: () => Promise<void>;
}) {
  const [memory, setMemory] = useState<KeepsakeMemoryDetail | null>(null);
  const tripId = memory?.trip?.id;
  const photos = memory?.photos.filter((p): p is typeof p & Photo => !!p.galleryId) ?? [];
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void ctx.invoke<KeepsakeMemoryDetail>('outing_keepsake_detail', [id])
      .then((res) => { if (active) setMemory(res); })
      .catch((err) => { if (active) setError(toErrorMessage(err)); });
    return () => { active = false; };
  }, [ctx, id]);

  async function remove() {
    setBusy(true);
    try {
      const res = await ctx.invoke<{ ok: boolean }>('outing_keepsake_remove_room', [id]);
      if (!res.ok) throw new Error('未找到这件摆件，请刷新房间。');
      await onRemoved?.();
      close();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <OutingDialog title="拾物记忆" close={close}>
      {error && <div role="alert" className="cw-banner is-error">{error}</div>}
      {!memory && !error && <div role="status">正在翻开回忆…</div>}
      {memory && (
        <>
          <div className="cw-chips">
            <KeepsakeStamp item={{ ...memory.keepsake, stickerDataUrl: memory.stickerDataUrl }} />
            <div>
              <strong className="cw-outing-title">{memory.keepsake.name}</strong>
              {memory.keepsake.category && <span className="cw-pill">{memory.keepsake.category}</span>}
              <div>{memory.placeName} · {localDateTime(memory.keepsake.collectedAt)} 带回</div>
            </div>
          </div>
          {saveSticker && (
            <div className="cw-chips">
              <StickerButton ai={ai} ctx={ctx} item={memory.keepsake} busy={busy} save={async (dataUrl) => {
                await saveSticker(dataUrl);
                setMemory(await ctx.invoke<KeepsakeMemoryDetail>('outing_keepsake_detail', [id]));
              }} />
            </div>
          )}
          {memory.keepsake.story && <div>{memory.keepsake.story}</div>}
          {memory.trip ? (
            <div className="cw-card cw-stack-sm cw-outing-paper">
              <TripMeta trip={memory.trip} />
              {memory.postcard && <div className="cw-outing-quote">{memory.postcard}</div>}
              {memory.note && <div>{memory.note}</div>}
              <div className="cw-chips">
                {photos.map((p, index) => (
                  <TripPhoto key={p.id} ctx={ctx} galleryId={p.galleryId} angle={p.angle} dataUrl={p.dataUrl} album={photos} index={index} />
                ))}
              </div>
            </div>
          ) : <span>这趟手账已不在册，小物依然留在架上。</span>}
        </>
      )}
      <div className="cw-chips">
        {tripId && <button className="cw-btn is-primary" disabled={busy} onClick={() => { close(); openTrip(tripId); }}>
          <BookOpen size={14} />查看对应手账
        </button>}
        {visitShelf && <button className="cw-btn" onClick={visitShelf}><Compass size={14} />去漫游拾物架</button>}
        {onRemoved && <button className="cw-btn" disabled={busy} onClick={remove}><Archive size={14} />从房间收起</button>}
      </div>
    </OutingDialog>
  );
}
