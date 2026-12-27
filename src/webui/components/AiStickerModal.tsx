/**
 * 通用「AI 现画贴纸 / 房间底图」弹窗组件：
 * - 完整复用生图工坊已配置的全部云端多协议档案与本地 ComfyUI 档案；
 * - 支持挂载人物参考图、可选附加相册参考图、自定义提示词与尺寸；
 * - 贴纸模式内置纯本地 Canvas 智能去底（自动识别纯绿幕或纯白底：边缘连通域泛洪 + 绿幕溢色抑制 + 透明留白裁剪），
 *   实时在棋盘格上预览透明效果并可拖动容差滑块微调，一键输出真正透明底 PNG。
 */
import { useCallback, useEffect, useState } from 'react';
import { Scissors, Sparkles, Upload, X } from 'lucide-react';
import { toErrorMessage } from '../api/client';
import type { StudioGalleryCategory, StudioImggenOverviewPayload, WebUiPanelContext } from '../api/types';
import { useEscapeClose } from '../utils/hooks';
import { GalleryPickerModal } from './GalleryPickerModal';

export interface AiStickerModalProps {
  ctx: WebUiPanelContext;
  title: string;
  /** sticker=贴纸模式（默认要求纯绿/纯白背景并开启自动去底）；background=整图底图模式（不去底）。 */
  mode: 'sticker' | 'background';
  defaultPrompt: string;
  isoPrompt?: string;
  defaultSize?: string;
  defaultCharacterName?: string;
  defaultOutfitName?: string;
  /** 可选：人物卡常驻的 Q 版三视图 / 基准参考图 dataUrl（提供时默认优先勾选此项，不混入常规立绘）。 */
  defaultChibiRefDataUrl?: string;
  defaultChibiRefLabel?: string;
  /** 本次现画写入相册时的用途分类（缺省按 sticker->room_object / background->room_bg 归类）。 */
  galleryCategory?: StudioGalleryCategory;
  onCancel: () => void;
  onConfirm: (dataUrl: string) => Promise<void> | void;
}

/**
 * 纯本地 Canvas 抠底引擎：
 * 1) 采样四角颜色判断绿幕还是纯色底；
 * 2) 四角边缘连通域泛洪去背景，绿幕模式下顺带清除发丝/呆毛围住的封闭纯绿小孔洞；
 * 3) 对绿幕边缘执行绿色溢色抑制（Despill）与 1px 柔和抗锯齿，最后按有效透明包围盒居中裁剪。
 */
async function processCutoutDataUrl(
  srcDataUrl: string,
  opts: { enabled: boolean; tolerance: number; maxSize: number },
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || 512;
        const srcH = img.naturalHeight || 512;
        const scale0 = Math.min(1, 640 / Math.max(srcW, srcH));
        const w = Math.max(32, Math.round(srcW * scale0));
        const h = Math.max(32, Math.round(srcH * scale0));

        const work = document.createElement('canvas');
        work.width = w;
        work.height = h;
        const wCtx = work.getContext('2d');
        if (!wCtx) {
          resolve(srcDataUrl);
          return;
        }
        wCtx.drawImage(img, 0, 0, w, h);

        if (!opts.enabled) {
          resolve(work.toDataURL('image/png'));
          return;
        }

        const imgData = wCtx.getImageData(0, 0, w, h);
        const buf = imgData.data;

        const samplePts: Array<[number, number]> = [
          [2, 2],
          [w - 3, 2],
          [2, h - 3],
          [w - 3, h - 3],
        ];
        let bgR = 0;
        let bgG = 0;
        let bgB = 0;
        for (const [sx, sy] of samplePts) {
          const i = (sy * w + sx) * 4;
          bgR += buf[i];
          bgG += buf[i + 1];
          bgB += buf[i + 2];
        }
        bgR = Math.round(bgR / 4);
        bgG = Math.round(bgG / 4);
        bgB = Math.round(bgB / 4);

        const isGreen = bgG > bgR + 28 && bgG > bgB + 28;
        const tol = Math.max(8, Math.min(100, opts.tolerance));
        const bgMask = new Uint8Array(w * h);
        const queue = new Int32Array(w * h);
        let qHead = 0;
        let qTail = 0;

        const tryPush = (px: number, py: number) => {
          const p = py * w + px;
          if (bgMask[p]) return;
          const idx = p * 4;
          const r = buf[idx];
          const g = buf[idx + 1];
          const b = buf[idx + 2];
          let match = false;
          if (isGreen) {
            const maxRB = Math.max(r, b);
            const excess = g - maxRB;
            const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
            match = (excess > Math.max(12, 42 - tol * 0.45) && g > 70) || dist < tol * 2.4;
          } else {
            const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
            match = dist < tol * 2.1;
          }
          if (match) {
            bgMask[p] = 1;
            queue[qTail++] = p;
          }
        };

        for (let x = 0; x < w; x += 1) {
          tryPush(x, 0);
          tryPush(x, h - 1);
        }
        for (let y = 0; y < h; y += 1) {
          tryPush(0, y);
          tryPush(w - 1, y);
        }

        const dx = [-1, 1, 0, 0];
        const dy = [0, 0, -1, 1];
        while (qHead < qTail) {
          const cur = queue[qHead++];
          const cx = cur % w;
          const cy = Math.floor(cur / w);
          for (let d = 0; d < 4; d += 1) {
            const nx = cx + dx[d];
            const ny = cy + dy[d];
            if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
              tryPush(nx, ny);
            }
          }
        }

        // 绿幕模式额外清理被封闭轮廓圈住的纯绿小洞
        if (isGreen) {
          const holeThreshold = Math.max(20, 52 - tol * 0.45);
          for (let p = 0; p < w * h; p += 1) {
            if (bgMask[p]) continue;
            const idx = p * 4;
            const r = buf[idx];
            const g = buf[idx + 1];
            const b = buf[idx + 2];
            if (g - Math.max(r, b) > holeThreshold && g > 95) {
              bgMask[p] = 1;
            }
          }
        }

        let minX = w;
        let minY = h;
        let maxX = 0;
        let maxY = 0;
        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const p = y * w + x;
            const idx = p * 4;
            if (bgMask[p]) {
              buf[idx + 3] = 0;
            } else {
              let bgNeighbors = 0;
              for (let d = 0; d < 4; d += 1) {
                const nx = x + dx[d];
                const ny = y + dy[d];
                if (nx >= 0 && nx < w && ny >= 0 && ny < h && bgMask[ny * w + nx]) {
                  bgNeighbors += 1;
                }
              }
              const r = buf[idx];
              const g = buf[idx + 1];
              const b = buf[idx + 2];
              if (isGreen) {
                const maxRB = Math.max(r, b);
                if (g > maxRB) {
                  const excess = g - maxRB;
                  buf[idx + 1] = maxRB;
                  if (bgNeighbors > 0 && excess > 12) {
                    buf[idx + 3] = Math.max(0, 255 - excess * 3 - bgNeighbors * 34);
                  }
                } else if (bgNeighbors >= 2) {
                  buf[idx + 3] = Math.min(205, buf[idx + 3]);
                }
              } else if (bgNeighbors >= 2) {
                buf[idx + 3] = Math.min(210, buf[idx + 3]);
              }
              if (buf[idx + 3] > 20) {
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
              }
            }
          }
        }
        wCtx.putImageData(imgData, 0, 0);

        if (maxX <= minX || maxY <= minY) {
          minX = 0;
          minY = 0;
          maxX = w - 1;
          maxY = h - 1;
        }
        const cw = maxX - minX + 1;
        const ch = maxY - minY + 1;
        const side = Math.max(cw, ch);
        const pad = Math.round(side * 0.05);
        const box = side + pad * 2;
        const target = Math.max(128, Math.min(512, opts.maxSize));

        const out = document.createElement('canvas');
        out.width = target;
        out.height = target;
        const oCtx = out.getContext('2d');
        if (!oCtx) {
          resolve(work.toDataURL('image/png'));
          return;
        }
        const s = target / box;
        const dw = cw * s;
        const dh = ch * s;
        const ox = (target - dw) / 2;
        const oy = target - dh - pad * s;
        oCtx.drawImage(work, minX, minY, cw, ch, ox, oy, dw, dh);
        resolve(out.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('图片解码失败'));
    img.src = srcDataUrl;
  });
}

export function AiStickerModal({
  ctx,
  title,
  mode,
  defaultPrompt,
  isoPrompt,
  defaultSize,
  defaultCharacterName,
  defaultOutfitName,
  defaultChibiRefDataUrl,
  defaultChibiRefLabel,
  galleryCategory,
  onCancel,
  onConfirm,
}: AiStickerModalProps) {
  const [overview, setOverview] = useState<StudioImggenOverviewPayload | null>(null);
  const [profileId, setProfileId] = useState<string>('');
  const [prompt, setPrompt] = useState<string>(defaultPrompt);
  const [size, setSize] = useState<string>(defaultSize || (mode === 'sticker' ? '1024x1024' : '1280x768'));
  const [useChibiRef, setUseChibiRef] = useState<boolean>(Boolean(defaultChibiRefDataUrl));
  const [useCharacterRef, setUseCharacterRef] = useState<boolean>(
    Boolean(defaultCharacterName) && !defaultChibiRefDataUrl,
  );
  /** 服饰选择：'none'（默认不带衣柜服装） | 'current'（跟随此刻穿着） | 'pick:<name>'（指定衣柜服饰）。 */
  const [outfitChoice, setOutfitChoice] = useState(defaultOutfitName ? `pick:${defaultOutfitName}` : 'none');
  const [extraRefGalleryId, setExtraRefGalleryId] = useState<string>('');
  const [galleryPickerOpen, setGalleryPickerOpen] = useState<boolean>(false);
  const [uploadedRefs, setUploadedRefs] = useState<Array<{ name: string; dataUrl: string }>>([]);
  const [autoCutout, setAutoCutout] = useState<boolean>(mode === 'sticker');
  const [tolerance, setTolerance] = useState<number>(36);
  const [drawing, setDrawing] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [rawDataUrl, setRawDataUrl] = useState<string>('');
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  useEscapeClose(!galleryPickerOpen && !drawing && !saving, onCancel);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await ctx.invoke<StudioImggenOverviewPayload>('studio_imggen_overview');
        if (!alive || ctx.signal.aborted) return;
        setOverview(res);
        setProfileId(res.settings.activeProfileId || res.settings.profiles[0]?.id || '');
      } catch (err) {
        if (alive && !ctx.signal.aborted) setError(toErrorMessage(err));
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [ctx]);

  const recomputePreview = useCallback(async (src: string, enabled: boolean, tol: number) => {
    if (!src) return;
    try {
      const processed = await processCutoutDataUrl(src, {
        enabled: mode === 'sticker' && enabled,
        tolerance: tol,
        maxSize: mode === 'sticker' ? 360 : 1280,
      });
      setPreviewDataUrl(processed);
    } catch {
      setPreviewDataUrl(src);
    }
  }, [mode]);

  useEffect(() => {
    if (rawDataUrl) {
      void recomputePreview(rawDataUrl, autoCutout, tolerance);
    }
  }, [rawDataUrl, autoCutout, tolerance, recomputePreview]);

  const handleGenerate = async () => {
    if (!prompt.trim()) {
      setError('请填写提示词');
      return;
    }
    setDrawing(true);
    setError('');
    try {
      const extraRefDataUrls: string[] = [];
      if (useChibiRef && defaultChibiRefDataUrl) {
        extraRefDataUrls.push(defaultChibiRefDataUrl);
      }
      for (const item of uploadedRefs) {
        if (extraRefDataUrls.length >= 3) break;
        extraRefDataUrls.push(item.dataUrl);
      }
      const selectedOutfits = outfitChoice.startsWith('pick:')
        ? [outfitChoice.slice('pick:'.length)]
        : [];
      const autoWardrobe = outfitChoice === 'current';
      const res = await ctx.invoke<{
        ok: boolean;
        message: string;
        records: Array<{ id: string }>;
        previews?: Record<string, string>;
      }>('studio_imggen_draw', [{
        prompt: prompt.trim(),
        profileId: profileId || undefined,
        characters: useCharacterRef && defaultCharacterName ? [defaultCharacterName] : [],
        outfits: selectedOutfits,
        autoWardrobe,
        galleryCategory: galleryCategory ?? (mode === 'background' ? 'room_bg' : 'room_object'),
        size: size.trim() || undefined,
        count: 1,
        ...(extraRefGalleryId ? { extraRefGalleryIds: [extraRefGalleryId] } : {}),
        ...(extraRefDataUrls.length > 0 ? { extraRefDataUrls } : {}),
        asyncMode: false,
        sendQq: false,
      }]);
      if (!res.ok || !res.records?.length) {
        setError(res.message || '生图失败');
        return;
      }
      const id = res.records[0].id;
      let url = res.previews?.[id] || '';
      if (!url) {
        const img = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_gallery_image', [id]);
        if (img?.ok && img.dataUrl) url = img.dataUrl;
      }
      if (!url) {
        setError('读取生图结果失败');
        return;
      }
      setRawDataUrl(url);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setDrawing(false);
    }
  };

  const handleUploadLocal = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadRefFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remain = Math.max(0, 3 - uploadedRefs.length);
    const picked = Array.from(files).slice(0, remain);
    for (const file of picked) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          const url = reader.result;
          setUploadedRefs((prev) => (prev.length >= 3 ? prev : [...prev, { name: file.name, dataUrl: url }]));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleApply = async () => {
    const out = previewDataUrl || rawDataUrl;
    if (!out) return;
    setSaving(true);
    setError('');
    try {
      await onConfirm(out);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="cw-studio-lightbox" onClick={() => !drawing && !saving && onCancel()}>
      <div
        className="cw-card cw-stack-sm"
        style={{
          width: 'min(94vw, 620px)',
          maxHeight: '90vh',
          overflowY: 'auto',
          gap: 12,
          background: 'var(--cw-surface)',
          color: 'var(--cw-ink)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <b style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={15} /> {title}
          </b>
          <button
            type="button"
            className="cw-btn is-sm is-ghost"
            disabled={drawing || saving}
            onClick={onCancel}
          >
            <X size={14} />
          </button>
        </div>

        {error && <div className="cw-banner is-error">{error}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(120px, 160px)', gap: 8 }}>
          <label className="cw-field">
            <span>复用生图工坊档案（云端 / 本地 ComfyUI）</span>
            <select
              className="cw-select"
              value={profileId}
              onChange={(e) => setProfileId(e.target.value)}
            >
              {(overview?.settings.profiles ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.backend === 'comfyui' ? '[本地] ' : '[云端] '}{p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="cw-field">
            <span>尺寸</span>
            <input
              type="text"
              className="cw-input"
              value={size}
              placeholder={mode === 'sticker' ? '1024x1024' : '1280x768'}
              onChange={(e) => setSize(e.target.value)}
            />
          </label>
        </div>

        <div
          className="cw-stack-sm"
          style={{
            gap: 8,
            padding: '10px 12px',
            borderRadius: 'var(--cw-radius-sm)',
            background: 'var(--cw-surface-muted)',
            border: '1px solid var(--cw-border)',
            fontSize: 12.5,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600, color: 'var(--cw-ink-2)' }}>参考图设置（云端 / 本地 ComfyUI 均生效）</span>
            <label
              className="cw-btn is-sm is-ghost"
              style={{ cursor: uploadedRefs.length >= 3 ? 'not-allowed' : 'pointer', opacity: uploadedRefs.length >= 3 ? 0.5 : 1 }}
              title="直接从本地上传 1~3 张参考图参与本次生图"
            >
              <Upload size={12} /> 上传本地参考图（{uploadedRefs.length}/3）
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={uploadedRefs.length >= 3 || drawing}
                style={{ display: 'none' }}
                onChange={(e) => {
                  handleUploadRefFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            {defaultChibiRefDataUrl && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={useChibiRef}
                  onChange={(e) => setUseChibiRef(e.target.checked)}
                />
                <img
                  src={defaultChibiRefDataUrl}
                  alt="Q版三视图参考"
                  style={{ width: 24, height: 24, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--cw-border)' }}
                />
                <span>使用常驻 Q 版三视图参考（{defaultChibiRefLabel || '推荐，头身比更稳'}）</span>
              </label>
            )}
            {defaultCharacterName && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={useCharacterRef}
                  onChange={(e) => setUseCharacterRef(e.target.checked)}
                />
                <span>带入人物常规参考图与 LoRA（{defaultCharacterName}）</span>
              </label>
            )}
            {(defaultCharacterName || defaultChibiRefDataUrl || defaultOutfitName) && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ color: 'var(--cw-ink-3)' }}>服饰搭配：</span>
                <select
                  className="cw-select"
                  style={{ width: 210 }}
                  value={outfitChoice}
                  onChange={(e) => setOutfitChoice(e.target.value)}
                >
                  <option value="none">不带衣柜服装（按三视图/提示词）</option>
                  {overview?.currentOutfit && (
                    <option value="current">跟随此刻穿着（{overview.currentOutfit}）</option>
                  )}
                  {(overview?.libraryOptions?.outfits ?? []).map((o) => (
                    <option key={o.id} value={`pick:${o.name}`}>
                      {o.hasImage ? '• ' : ''}{o.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(overview?.gallery?.length ?? 0) > 0 && (() => {
              const pickedRec = extraRefGalleryId
                ? overview?.gallery.find((g) => g.id === extraRefGalleryId)
                : undefined;
              return (
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ color: 'var(--cw-ink-3)' }}>附加相册参考图：</span>
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    onClick={() => setGalleryPickerOpen(true)}
                  >
                    {pickedRec ? `已选：${pickedRec.filename}` : '从分类相册选图…'}
                  </button>
                  {pickedRec && (
                    <button
                      type="button"
                      className="cw-link-btn"
                      title="取消附加相册参考图"
                      onClick={() => setExtraRefGalleryId('')}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              );
            })()}
          </div>

          {uploadedRefs.length > 0 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {uploadedRefs.map((item, idx) => (
                <div
                  key={`${item.name}-${idx}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 6px',
                    borderRadius: 6,
                    border: '1px solid var(--cw-border)',
                    background: 'var(--cw-surface)',
                  }}
                >
                  <img
                    src={item.dataUrl}
                    alt={item.name}
                    style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: 4 }}
                  />
                  <span style={{ fontSize: 11.5, maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.name}
                  </span>
                  <button
                    type="button"
                    className="cw-link-btn"
                    title="移除这张参考图"
                    onClick={() => setUploadedRefs((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {mode === 'background' && isoPrompt && <div className="cw-chips">
          <button type="button" className="cw-chip" onClick={() => setPrompt(defaultPrompt)}>平视房间</button>
          <button type="button" className="cw-chip" onClick={() => setPrompt(isoPrompt)}>2.5D 等轴测微缩小方盒</button>
        </div>}
        <label className="cw-field">
          <span>
            提示词（{mode === 'sticker' ? '建议保留纯绿或纯白背景描述，出图后可一键自动去底' : '描述房间风格、色调与窗景'}）
          </span>
          <textarea
            className="cw-textarea"
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="cw-btn is-sm is-primary"
            disabled={drawing || !overview}
            onClick={() => void handleGenerate()}
          >
            <Sparkles size={13} /> {drawing ? '正在生成（本地或云端）…' : '立即生成'}
          </button>
          <label className="cw-btn is-sm is-ghost" style={{ cursor: 'pointer' }}>
            <Upload size={13} /> 或直接选本地图抠底
            <input
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                handleUploadLocal(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {/* 预览与自动去底微调区 */}
        {previewDataUrl && (
          <div
            className="cw-stack-sm"
            style={{
              gap: 10,
              padding: 12,
              borderRadius: 'var(--cw-radius-md)',
              border: '1px solid var(--cw-border)',
              background: 'var(--cw-surface-muted)',
            }}
          >
            {mode === 'sticker' && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', fontSize: 12.5 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={autoCutout}
                    onChange={(e) => setAutoCutout(e.target.checked)}
                  />
                  <Scissors size={13} /> 自动去除纯绿 / 纯白背景（不伤人物内部白衣）
                </label>
                {autoCutout && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span>去底容差：{tolerance}</span>
                    <input
                      type="range"
                      min={10}
                      max={70}
                      step={2}
                      value={tolerance}
                      onChange={(e) => setTolerance(Number(e.target.value))}
                    />
                  </label>
                )}
              </div>
            )}

            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                padding: 14,
                borderRadius: 10,
                border: '1px solid var(--cw-border)',
                backgroundImage:
                  'linear-gradient(45deg, var(--cw-border) 25%, transparent 25%), linear-gradient(-45deg, var(--cw-border) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, var(--cw-border) 75%), linear-gradient(-45deg, transparent 75%, var(--cw-border) 75%)',
                backgroundSize: '16px 16px',
                backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                backgroundColor: 'var(--cw-surface)',
              }}
            >
              <img
                src={previewDataUrl}
                alt="贴纸预览"
                style={{ maxWidth: '100%', maxHeight: 240, objectFit: 'contain', display: 'block' }}
              />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            type="button"
            className="cw-btn is-sm is-ghost"
            disabled={drawing || saving}
            onClick={onCancel}
          >
            取消
          </button>
          <button
            type="button"
            className="cw-btn is-sm is-primary"
            disabled={!previewDataUrl || drawing || saving}
            onClick={() => void handleApply()}
          >
            {saving ? '保存中…' : mode === 'sticker' ? '保存为透明贴纸' : '应用为房间底图'}
          </button>
        </div>
      </div>
      {galleryPickerOpen && (
        <GalleryPickerModal
          ctx={ctx}
          title="从相册挑选附加参考图"
          records={overview?.gallery}
          mode="single"
          selectedIds={extraRefGalleryId ? [extraRefGalleryId] : []}
          defaultCategory="photo"
          clearLabel="不附带相册图"
          onClear={() => {
            setExtraRefGalleryId('');
            setGalleryPickerOpen(false);
          }}
          onCancel={() => setGalleryPickerOpen(false)}
          onConfirm={(ids) => {
            setExtraRefGalleryId(ids[0] || '');
            setGalleryPickerOpen(false);
          }}
        />
      )}
    </div>
  );
}
