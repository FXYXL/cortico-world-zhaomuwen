/**
 * 朝暮温-夕拾温 · 工坊模块「生图工坊」（阶段 2：云端多协议 + 关键词词表 + 相册 + 可选 QQ 通道）。
 * 仅在「配置 → 内置能力」开启「内置生图工坊」后于侧边栏「工坊」显示。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Camera,
  Cloud,
  Cpu,
  Download,
  Eye,
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Palette,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sliders,
  Sparkles,
  Square,
  Star,
  Tags,
  Trash2,
  Upload,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { toErrorMessage } from '../../api/client';
import { confirmAction, useEscapeClose } from '../../utils/hooks';
import type {
  ComfyProbeResult,
  ComfyQueueSnapshot,
  StudioComfyWorkflowMeta,
  StudioExtraRefInput,
  StudioGalleryRecord,
  StudioImggenOverviewPayload,
  StudioImggenSettings,
  StudioLibraryCategory,
  StudioLoraCatalog,
  StudioPresets,
  StudioProfile,
  StudioRefItem,
  StudioRefPurpose,
  StudioSessionBlobsStatus,
  StudioSessionBlobsStripResult,
  StudioStylePreset,
} from '../../api/types';
import {
  fetchFullGalleryImage,
  getFullImageCache,
  getThumbCache,
  getViewCache,
  runWithConcurrency,
  setFullImageCache,
  setThumbCache,
  setViewCache,
} from '../../utils/viewCache';
import {
  GALLERY_CATEGORY_LABELS,
  GALLERY_CATEGORY_TABS,
  GalleryPickerModal,
  normalizeGalleryCategory,
  type GalleryCategoryFilter,
} from '../../components/GalleryPickerModal';
import { PaginationBar } from '../../components/PaginationBar';
import type { ModuleRuntimeProps } from '../../shell/types';
import {
  CustomRefPickerModal,
  ImggenRefsTab,
  REF_PURPOSE_OPTIONS,
  SaveGalleryAsRefModal,
} from './ImggenRefsPanel';
import { ImggenDeliveryTab, ImggenPresetsTab, ImggenProfilesTab, SizePickerInput } from './ImggenSettingsPanels';
import { StylePresetModal } from './StylePresetModal';

type ImggenSubTab = 'draw' | 'gallery' | 'refs' | 'profiles' | 'delivery' | 'presets';

interface TrialExtraRef {
  uid: string;
  kind: 'ref_library' | 'gallery' | 'upload';
  refId?: string;
  galleryId?: string;
  dataUrl?: string;
  label: string;
  purpose: StudioRefPurpose;
  note: string;
}

const MAX_TRIAL_EXTRA_REFS = 4;

/** 重绘自动带入尺寸时做显存友好上限适配：面积超过 ~1.1MP 自动按原比例缩到 ~1MP（32 对齐）。 */
function fitLocalRedrawSize(w: number, h: number): { size: string; scaled: boolean } {
  if (w * h <= 1_100_000) return { size: `${w}x${h}`, scaled: false };
  const scale = Math.sqrt((1024 * 1024) / (w * h));
  const snap32 = (n: number) => Math.max(256, Math.min(2048, Math.round((n * scale) / 32) * 32));
  return { size: `${snap32(w)}x${snap32(h)}`, scaled: true };
}

function formatTime(ts: number): string {
  try {
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return '';
  }
}

export function ImggenView({ ctx, petDisplayName, initialSubTab }: ModuleRuntimeProps) {
  const cachedOverview = getViewCache<StudioImggenOverviewPayload>('imggen_overview');
  const [data, setData] = useState<StudioImggenOverviewPayload | null>(cachedOverview);
  const [loading, setLoading] = useState<boolean>(!cachedOverview);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [notice, setNotice] = useState<string>('');
  const [tab, setTab] = useState<ImggenSubTab>(() => {
    if (
      initialSubTab === 'draw'
      || initialSubTab === 'gallery'
      || initialSubTab === 'refs'
      || initialSubTab === 'profiles'
      || initialSubTab === 'delivery'
      || initialSubTab === 'presets'
    ) {
      return initialSubTab;
    }
    return 'draw';
  });

  useEffect(() => {
    if (
      initialSubTab === 'draw'
      || initialSubTab === 'gallery'
      || initialSubTab === 'refs'
      || initialSubTab === 'profiles'
      || initialSubTab === 'delivery'
      || initialSubTab === 'presets'
    ) {
      setTab(initialSubTab);
    }
  }, [initialSubTab]);

  // 试画表单状态
  const [profileId, setProfileId] = useState<string>('');
  const [prompt, setPrompt] = useState<string>('');
  const [selectedChars, setSelectedChars] = useState<string[]>([]);
  const [selectedOutfits, setSelectedOutfits] = useState<string[]>([]);
  const [freeOutfitMode, setFreeOutfitMode] = useState<boolean>(false);
  const [selectedScene, setSelectedScene] = useState<string>('');
  const [selectedProps, setSelectedProps] = useState<string[]>([]);
  const [situation, setSituation] = useState<string>('');
  const [expression, setExpression] = useState<string>('');
  const [pose, setPose] = useState<string>('');
  const [shot, setShot] = useState<string>('');
  const [light, setLight] = useState<string>('');
  const [selectedStyleId, setSelectedStyleId] = useState<string>('');
  const [selectedLoraPresetId, setSelectedLoraPresetId] = useState<string>('');
  const pendingReuseLoraPresetRef = useRef<{ profileId: string; presetId: string } | null>(null);
  const [styleModalOpen, setStyleModalOpen] = useState<boolean>(false);
  const [size, setSize] = useState<string>('');
  const [batchCount, setBatchCount] = useState(1);
  const [sendQqAfterDraw, setSendQqAfterDraw] = useState<boolean>(false);
  const [qqCaption, setQqCaption] = useState<string>('');
  const [negative, setNegative] = useState<string>('');
  const [localSeed, setLocalSeed] = useState<string>('');
  const [extraLorasText, setExtraLorasText] = useState<string>('');
  const [redrawSourceFile, setRedrawSourceFile] = useState<string>('');
  const [redrawSourcePreview, setRedrawSourcePreview] = useState<string>('');
  const [redrawUploadDataUrl, setRedrawUploadDataUrl] = useState<string>('');
  const [redrawDenoise, setRedrawDenoise] = useState<number>(0.55);
  const redrawFileRef = useRef<HTMLInputElement | null>(null);

  /** 试画工坊：统一附加参考图列表（支持自定义参考图库、分类相册、本地上传，每张可独立设定用途与备注） */
  const [extraRefs, setExtraRefs] = useState<TrialExtraRef[]>([]);
  const extraRefFileRef = useRef<HTMLInputElement | null>(null);
  const [refPickerOpen, setRefPickerOpen] = useState<boolean>(false);
  const [customRefPickerOpen, setCustomRefPickerOpen] = useState<boolean>(false);
  const [saveAsRefTarget, setSaveAsRefTarget] = useState<StudioGalleryRecord | null>(null);
  const [refImages, setRefImages] = useState<Record<string, string>>({});
  const inflightRefImgRef = useRef<Set<string>>(new Set());

  /** 历史相册：按用途分类、档案筛选、搜索与分页状态 */
  const [galleryCategoryFilter, setGalleryCategoryFilter] = useState<GalleryCategoryFilter>('photo');
  const [galleryProfileFilter, setGalleryProfileFilter] = useState<string>('all');
  const [gallerySearch, setGallerySearch] = useState<string>('');
  const [starredOnly, setStarredOnly] = useState(false);
  const [galleryPage, setGalleryPage] = useState<number>(1);
  const [galleryPageSize, setGalleryPageSize] = useState<number>(24);
  const [reconcilingGallery, setReconcilingGallery] = useState<boolean>(false);

  /** 相册照片一键收录进衣柜 / 素材库弹窗状态 */
  const [collectTarget, setCollectTarget] = useState<StudioGalleryRecord | null>(null);
  const [collectCategory, setCollectCategory] = useState<StudioLibraryCategory>('outfits');
  const [collectMode, setCollectMode] = useState<'new' | 'append'>('new');
  const [collectTargetId, setCollectTargetId] = useState<string>('');
  const [collectName, setCollectName] = useState<string>('');
  const [collectDesc, setCollectDesc] = useState<string>('');
  const [collectSetCover, setCollectSetCover] = useState<boolean>(true);
  const [collecting, setCollecting] = useState<boolean>(false);

  const [lastProbe, setLastProbe] = useState<{ url?: string; result: ComfyProbeResult } | null>(null);
  const [comfyAction, setComfyAction] = useState<'probe' | 'start' | 'free' | null>(null);
  const comfyProbing = comfyAction !== null;
  const [comfyQueue, setComfyQueue] = useState<ComfyQueueSnapshot>({ running: null, queued: [], recent: [] });

  const [previewing, setPreviewing] = useState<boolean>(false);
  const [previewPrompt, setPreviewPrompt] = useState<{
    backend?: 'cloud' | 'comfyui';
    arch?: string;
    promptMode?: 'direct' | 'append_desc';
    promptGuide?: string;
    triggers?: string[];
    prompt: string;
    negative?: string;
    loras?: Array<{ file: string; strength: number; trigger: string }>;
    loraNotes?: string[];
    stylePreset?: string;
    loraWeightPreset?: string;
    loraWeightPresetId?: string;
    refs: Array<{ name: string; note: string }>;
    outfitNote: string;
    missing: string[];
    noImage: string[];
  } | null>(null);

  const [drawIndex, setDrawIndex] = useState(0);
  const drawing = drawIndex > 0;
  const stopBatch = useRef(false);
  const [resultIds, setResultIds] = useState<string[]>([]);
  const drawResults = useMemo(() => {
    if (!resultIds.length || !data) return [];
    const records = new Map(data.gallery.map((r) => [r.id, r]));
    return resultIds.flatMap((id) => records.get(id) ?? []);
  }, [data, resultIds]);

  const [galleryImages, setGalleryImages] = useState<Record<string, string>>({});
  const inflightGalleryRef = useRef<Set<string>>(new Set());
  const [lightbox, setLightbox] = useState<{ url: string; record?: StudioGalleryRecord; loadingFull?: boolean } | null>(null);
  const [sendingQqId, setSendingQqId] = useState<string>('');

  const toastTimerRef = useRef<number | null>(null);

  useEscapeClose(Boolean(lightbox), () => setLightbox(null));
  useEscapeClose(Boolean(collectTarget) && !collecting, () => setCollectTarget(null));

  const showToast = useCallback((msg: string) => {
    setNotice(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setNotice((cur) => (cur === msg ? '' : cur));
    }, 3600);
  }, []);

  useEffect(() => {
    if (data) setViewCache('imggen_overview', data);
  }, [data]);

  useEffect(() => () => {
    stopBatch.current = true;
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
  }, []);

  const load = useCallback(async () => {
    if (!getViewCache<StudioImggenOverviewPayload>('imggen_overview')) setLoading(true);
    setError('');
    try {
      const res = await ctx.invoke<StudioImggenOverviewPayload>('studio_imggen_overview');
      if (ctx.signal.aborted) return;
      setData(res);
      if (res.comfyQueue) setComfyQueue(res.comfyQueue);
      setProfileId((cur) => cur || res.settings.activeProfileId || res.settings.profiles[0]?.id || '');
      // 首次载入时优先勾选「当前主角色」，若未设定且只有 1 张人物卡则默认勾上
      setSelectedChars((cur) => {
        if (cur.length > 0) return cur;
        const activeChar = res.activeCharacterId
          ? res.libraryOptions.characters.find((c) => c.id === res.activeCharacterId)
          : (res.libraryOptions.characters.length === 1 ? res.libraryOptions.characters[0] : undefined);
        return activeChar ? [activeChar.name] : cur;
      });
    } catch (err) {
      if (!ctx.signal.aborted) setError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted) setLoading(false);
    }
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  const ensureGalleryImage = useCallback(
    async (recordId: string) => {
      if (!recordId || galleryImages[recordId] || inflightGalleryRef.current.has(recordId)) return;
      const cached = getThumbCache(recordId);
      if (cached) {
        setGalleryImages((prev) => (prev[recordId] ? prev : { ...prev, [recordId]: cached }));
        return;
      }
      inflightGalleryRef.current.add(recordId);
      try {
        const res = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_gallery_image', [recordId, 'thumb']);
        if (ctx.signal.aborted) return;
        if (res?.ok && res.dataUrl) {
          setThumbCache(recordId, res.dataUrl);
          setGalleryImages((prev) => (prev[recordId] ? prev : { ...prev, [recordId]: res.dataUrl! }));
        }
      } catch {
        // 单张图失败静默跳过
      } finally {
        inflightGalleryRef.current.delete(recordId);
      }
    },
    [ctx, galleryImages],
  );

  const openLightboxForRecord = useCallback(
    (rec: StudioGalleryRecord) => {
      const cachedFull = getFullImageCache(rec.id);
      if (cachedFull) {
        setLightbox({ url: cachedFull.dataUrl, record: { ...cachedFull.record, ...rec, composedPrompt: cachedFull.record?.composedPrompt || rec.composedPrompt }, loadingFull: false });
        return;
      }
      const thumbUrl = galleryImages[rec.id] || getThumbCache(rec.id) || '';
      setLightbox({ url: thumbUrl, record: rec, loadingFull: true });
      void fetchFullGalleryImage(ctx, rec.id).then((hit) => {
        if (ctx.signal.aborted) return;
        if (hit?.dataUrl) {
          setLightbox((cur) => (cur?.record?.id === rec.id
            ? { url: hit.dataUrl, record: { ...cur.record, composedPrompt: hit.record?.composedPrompt || cur.record.composedPrompt }, loadingFull: false }
            : cur));
        } else {
          setLightbox((cur) => (cur?.record?.id === rec.id ? { ...cur, loadingFull: false } : cur));
        }
      });
    },
    [ctx, galleryImages],
  );

  const handleDownloadFullImage = useCallback(
    async (rec: StudioGalleryRecord) => {
      try {
        const hit = getFullImageCache(rec.id) ?? await fetchFullGalleryImage(ctx, rec.id);
        if (!hit?.dataUrl) return;
        const a = document.createElement('a');
        a.href = hit.dataUrl;
        a.download = rec.filename;
        a.click();
      } catch {
        // 忽略下载异常
      }
    },
    [ctx],
  );

  const handleStar = async (rec: StudioGalleryRecord) => {
    try {
      const { id, starred, record } = await ctx.invoke<{ id: string; starred: boolean; record: StudioGalleryRecord }>(
        'studio_gallery_star', [{ id: rec.id, starred: !rec.starred }],
      );
      setData((prev) => prev && ({
        ...prev,
        gallery: prev.gallery.map((item) => item.id === id ? { ...item, starred } : item),
      }));
      const cached = getFullImageCache(id);
      if (cached) setFullImageCache(id, { ...cached, record });
      setLightbox((cur) => cur?.record?.id === id ? { ...cur, record } : cur);
    } catch (err) {
      setError(toErrorMessage(err));
    }
  };

  const renderStar = (rec: StudioGalleryRecord) => (
    <button
      type="button"
      className="cw-btn is-sm"
      title={rec.starred ? '取消收藏' : '收藏'}
      aria-label={rec.starred ? '取消收藏' : '收藏'}
      aria-pressed={Boolean(rec.starred)}
      style={{
        position: 'absolute', top: 8, right: 8, padding: 6, borderRadius: '50%',
        background: 'rgba(15, 18, 28, 0.75)', color: rec.starred ? '#ffcf54' : '#fff',
      }}
      onClick={(e) => {
        e.stopPropagation();
        void handleStar(rec);
      }}
    >
      <Star size={16} fill={rec.starred ? 'currentColor' : 'none'} />
    </button>
  );

  const gallerySource = useMemo(() => {
    const records = data?.gallery ?? [];
    return starredOnly ? records.filter((r) => r.starred === true) : records;
  }, [data, starredOnly]);

  const galleryCounts = useMemo(() => {
    const map: Record<GalleryCategoryFilter, number> = {
      all: gallerySource.length,
      photo: 0,
      chibi: 0,
      room_object: 0,
      room_bg: 0,
    };
    for (const r of gallerySource) {
      map[normalizeGalleryCategory(r)] += 1;
    }
    return map;
  }, [gallerySource]);

  const galleryProfileKey = (r: StudioGalleryRecord): string => (r.profileId || r.profileName || 'unknown').trim() || 'unknown';

  const galleryProfileOptions = useMemo(() => {
    const activeNames = new Map((data?.settings.profiles ?? []).map((p) => [p.id, p.name]));
    const buckets = new Map<string, { id: string; label: string; count: number }>();
    for (const r of gallerySource) {
      if (galleryCategoryFilter !== 'all' && normalizeGalleryCategory(r) !== galleryCategoryFilter) continue;
      const key = galleryProfileKey(r);
      const cur = buckets.get(key);
      if (cur) {
        cur.count += 1;
      } else {
        const label = activeNames.get(r.profileId) || r.profileName || r.profileId || '未知档案';
        buckets.set(key, { id: key, label, count: 1 });
      }
    }
    return [...buckets.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'zh-CN'));
  }, [data, gallerySource, galleryCategoryFilter]);

  const effectiveGalleryProfileFilter = useMemo(
    () => (galleryProfileFilter === 'all' || galleryProfileOptions.some((o) => o.id === galleryProfileFilter) ? galleryProfileFilter : 'all'),
    [galleryProfileFilter, galleryProfileOptions],
  );

  const filteredGallery = useMemo(() => {
    const q = gallerySearch.trim().toLowerCase();
    return gallerySource.filter((r) => {
      if (galleryCategoryFilter !== 'all' && normalizeGalleryCategory(r) !== galleryCategoryFilter) return false;
      if (effectiveGalleryProfileFilter !== 'all' && galleryProfileKey(r) !== effectiveGalleryProfileFilter) return false;
      if (!q) return true;
      const hay = `${r.filename} ${r.date} ${r.profileName} ${r.model} ${r.prompt} ${r.characters.join(' ')} ${r.outfits.join(' ')} ${r.scene}`.toLowerCase();
      return hay.includes(q);
    });
  }, [gallerySource, galleryCategoryFilter, effectiveGalleryProfileFilter, gallerySearch]);

  const galleryTotalPages = Math.max(1, Math.ceil(filteredGallery.length / galleryPageSize));
  const safeGalleryPage = Math.min(galleryPage, galleryTotalPages);
  const pagedGallery = useMemo(() => {
    const start = (safeGalleryPage - 1) * galleryPageSize;
    return filteredGallery.slice(start, start + galleryPageSize);
  }, [filteredGallery, safeGalleryPage, galleryPageSize]);

  const ensureRefImage = useCallback(
    async (refId: string) => {
      if (!refId || refImages[refId] || inflightRefImgRef.current.has(refId)) return;
      inflightRefImgRef.current.add(refId);
      try {
        const res = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_ref_image', [refId]);
        if (ctx.signal.aborted) return;
        if (res?.ok && res.dataUrl) {
          setRefImages((prev) => ({ ...prev, [refId]: res.dataUrl! }));
        }
      } catch {
        // 单张参考图加载失败静默跳过
      } finally {
        inflightRefImgRef.current.delete(refId);
      }
    },
    [ctx, refImages],
  );

  // 历史相册与试画已选参考图懒加载缩略图（最多 3 并发，翻页/切页立即中止防堵连接）
  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    if (tab === 'gallery') {
      void runWithConcurrency(
        pagedGallery,
        3,
        () => cancelled || ctx.signal.aborted,
        async (rec) => {
          await ensureGalleryImage(rec.id);
        },
      );
    }
    if (extraRefs.length > 0) {
      void runWithConcurrency(
        extraRefs,
        3,
        () => cancelled || ctx.signal.aborted,
        async (item) => {
          if (item.kind === 'gallery' && item.galleryId) await ensureGalleryImage(item.galleryId);
          if (item.kind === 'ref_library' && item.refId) await ensureRefImage(item.refId);
        },
      );
    }
    return () => {
      cancelled = true;
    };
  }, [tab, pagedGallery, extraRefs, data, ensureGalleryImage, ensureRefImage, ctx.signal]);

  const handleRefImageChanged = useCallback(async (refId: string, nextDataUrl?: string) => {
    if (!refId) return;
    if (nextDataUrl) {
      setRefImages((prev) => ({ ...prev, [refId]: nextDataUrl }));
      return;
    }
    setRefImages((prev) => {
      if (!prev[refId]) return prev;
      const next = { ...prev };
      delete next[refId];
      return next;
    });
    inflightRefImgRef.current.delete(refId);
    try {
      const res = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_ref_image', [refId]);
      if (!ctx.signal.aborted && res?.ok && res.dataUrl) {
        setRefImages((prev) => ({ ...prev, [refId]: res.dataUrl! }));
      }
    } catch {
      // 忽略单张刷新失败
    }
  }, [ctx]);

  const activeProfile = useMemo(() => {
    if (!data) return null;
    return data.settings.profiles.find((p) => p.id === (profileId || data.settings.activeProfileId)) ?? data.settings.profiles[0] ?? null;
  }, [data, profileId]);

  const isLocalProfile = activeProfile?.backend === 'comfyui';
  const activeWeightPresets = isLocalProfile ? (activeProfile?.comfyLoraWeightPresets ?? []) : [];
  const drawComfyUrl = isLocalProfile ? activeProfile.comfyUrl || 'http://127.0.0.1:8188' : undefined;
  const comfyProbe = tab === 'draw' && drawComfyUrl && lastProbe?.url !== drawComfyUrl ? null : lastProbe?.result ?? null;

  // 切换试画档案或档案默认权重包变更时，同步重置试画区选中的常驻权重包，避免跨档案串台。
  useEffect(() => {
    if (!activeProfile || activeProfile.backend !== 'comfyui') {
      setSelectedLoraPresetId('');
      return;
    }
    const pending = pendingReuseLoraPresetRef.current;
    if (pending && pending.profileId === activeProfile.id) {
      pendingReuseLoraPresetRef.current = null;
      const valid = pending.presetId && (activeProfile.comfyLoraWeightPresets ?? []).some((w) => w.id === pending.presetId);
      setSelectedLoraPresetId(valid ? pending.presetId : (activeProfile.comfyActiveLoraWeightPresetId ?? ''));
      return;
    }
    setSelectedLoraPresetId(activeProfile.comfyActiveLoraWeightPresetId ?? '');
  }, [activeProfile?.id, activeProfile?.backend, activeProfile?.comfyActiveLoraWeightPresetId]);

  const profileSupportsRedraw = useCallback(
    (p: StudioProfile | null | undefined): boolean => {
      if (!p || p.backend !== 'comfyui') return false;
      if (typeof p.comfyAllowRedraw === 'boolean') return p.comfyAllowRedraw;
      const arch = String(p.comfyArch || '').trim().toLowerCase();
      if (arch && arch !== 'custom') return true;
      if (p.comfyWorkflow && data?.comfyWorkflows?.length) {
        const wf = data.comfyWorkflows.find((w) => w.id === p.comfyWorkflow);
        if (wf) return wf.summary.hasImageInput;
      }
      return false;
    },
    [data?.comfyWorkflows],
  );

  const profileSupportsRefs = useCallback(
    (p: StudioProfile | null | undefined): boolean => {
      if (!p) return false;
      if (p.backend === 'cloud') {
        return p.refMode !== 'none' && (p.maxRefs ?? 6) > 0;
      }
      if (typeof p.comfyUseRefs === 'boolean') return p.comfyUseRefs;
      const arch = String(p.comfyArch || '').trim().toLowerCase();
      if (arch === 'qwen') return true;
      if (arch === 'custom' && p.comfyWorkflow && data?.comfyWorkflows?.length) {
        const wf = data.comfyWorkflows.find((w) => w.id === p.comfyWorkflow);
        if (wf) return wf.summary.hasImageInput;
      }
      return false;
    },
    [data?.comfyWorkflows],
  );

  const activeSupportsRedraw = profileSupportsRedraw(activeProfile);
  const activeSupportsRefs = profileSupportsRefs(activeProfile);
  const hasRedrawImage = Boolean(redrawSourceFile || redrawUploadDataUrl);
  const totalExtraRefs = extraRefs.length;
  const selectedExtraGalleryIds = useMemo(
    () => extraRefs.filter((r) => r.kind === 'gallery' && r.galleryId).map((r) => r.galleryId!),
    [extraRefs],
  );
  const selectedExtraCustomRefIds = useMemo(
    () => extraRefs.filter((r) => r.kind === 'ref_library' && r.refId).map((r) => r.refId!),
    [extraRefs],
  );

  /** 按优先级寻找首个支持重绘的本地档案（优先 Qwen-Image 2.1）。 */
  const preferredRedrawProfile = useMemo(() => {
    const list = (data?.settings.profiles ?? []).filter((p) => profileSupportsRedraw(p));
    return list.find((p) => String(p.comfyArch || '').toLowerCase() === 'qwen') ?? list[0] ?? null;
  }, [data?.settings.profiles, profileSupportsRedraw]);

  /** 按优先级寻找首个支持参考图传入的档案（优先 Qwen-Image 2.1，其次云端）。 */
  const preferredRefProfile = useMemo(() => {
    const list = (data?.settings.profiles ?? []).filter((p) => profileSupportsRefs(p));
    return list.find((p) => p.backend === 'comfyui' && String(p.comfyArch || '').toLowerCase() === 'qwen')
      ?? list[0]
      ?? null;
  }, [data?.settings.profiles, profileSupportsRefs]);

  const handleProbeComfy = useCallback(
    async (url?: string, start = false): Promise<ComfyProbeResult> => {
      setComfyAction(start ? 'start' : 'probe');
      if (start) setError('');
      let res: ComfyProbeResult;
      try {
        res = await ctx.invoke<ComfyProbeResult>(start ? 'studio_comfy_start' : 'studio_comfy_probe', url ? [url] : []);
      } catch (err) {
        res = {
          online: false,
          url: url || 'http://127.0.0.1:8188',
          checkpoints: [],
          unets: [],
          ggufUnets: [],
          clips: [],
          clipTypes: [],
          vaes: [],
          loras: [],
          samplers: [],
          schedulers: [],
          error: toErrorMessage(err),
        };
      }
      if (!ctx.signal.aborted) {
        setLastProbe({ url, result: res });
        setComfyAction(null);
        if (start) {
          if (res.online) showToast('本地 ComfyUI 已在线，显存信息已更新');
          else setError(`启动 ComfyUI 失败：${res.error || '服务仍未连接，请检查启动日志和端口'}`);
        }
      }
      return res;
    },
    [ctx, showToast],
  );

  // 进入模型档案、填词词表且存在本地档案，或选中本地档案试画时自动轻探测一次
  useEffect(() => {
    if (!data || comfyProbe || comfyProbing) return;
    if (tab === 'draw' && drawComfyUrl) {
      void handleProbeComfy(drawComfyUrl);
    } else if (tab === 'profiles' || tab === 'presets') {
      const localP = data.settings.profiles.find((p) => p.backend === 'comfyui');
      if (localP) void handleProbeComfy(localP.comfyUrl);
    }
  }, [data, tab, drawComfyUrl, comfyProbe, comfyProbing, handleProbeComfy]);

  // 有本地任务在跑/排队，或正在试画本地档案时，每 2 秒轻轮询队列进度
  useEffect(() => {
    const busy = Boolean(comfyQueue.running || comfyQueue.queued.length > 0 || (drawing && isLocalProfile));
    if (!busy) return undefined;
    const timer = window.setInterval(async () => {
      try {
        const snap = await ctx.invoke<ComfyQueueSnapshot>('studio_comfy_queue');
        if (ctx.signal.aborted) return;
        setComfyQueue(snap);
      } catch {
        // 轮询失败静默忽略
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [ctx, comfyQueue.running, comfyQueue.queued.length, drawing, isLocalProfile]);

  const handleCancelComfy = async (jobId?: string) => {
    try {
      const res = await ctx.invoke<{ ok: boolean; note: string; queue?: ComfyQueueSnapshot }>('studio_comfy_cancel', [
        jobId || '',
        activeProfile?.comfyUrl || '',
      ]);
      if (res.queue) setComfyQueue(res.queue);
      showToast(res.note || '已处理取消请求');
    } catch (err) {
      setError(toErrorMessage(err));
    }
  };

  const handleFreeComfy = async (url?: string) => {
    setError('');
    setComfyAction('free');
    let note: string;
    try {
      const res = await ctx.invoke<{ ok: boolean; note: string }>('studio_comfy_free', [url || '']);
      if (res.ok) {
        setComfyAction(null);
        showToast(res.note);
        return res;
      }
      note = '释放显存失败：ComfyUI 在线，但未能完成释放请求，请检查服务日志';
    } catch (err) {
      note = `释放显存失败：${toErrorMessage(err)}`;
    }
    const probe = await handleProbeComfy(url);
    if (!probe.online) note = '释放显存失败：ComfyUI 当前离线，可点击「启动 ComfyUI」重新拉起';
    if (!ctx.signal.aborted) setError(note);
    return { ok: false, note };
  };

  const handleImportWorkflow = async (input: { name?: string; jsonText?: string; filePath?: string; comfyUrl?: string }) => {
    const res = await ctx.invoke<{
      workflow: StudioComfyWorkflowMeta;
      convertedFromUi: boolean;
      workflows: StudioComfyWorkflowMeta[];
    }>('studio_comfy_import_workflow', [input]);
    setData((prev) => (prev ? { ...prev, comfyWorkflows: res.workflows } : prev));
    return { workflow: res.workflow, convertedFromUi: res.convertedFromUi };
  };

  const handleDeleteWorkflow = async (id: string) => {
    const wf = data?.comfyWorkflows?.find((w) => w.id === id);
    if (!await confirmAction(ctx, '删除自定义工作流', `确认删除已导入的 ComfyUI 工作流「${wf?.name || id}」吗？删除后无法恢复。`)) return;
    const res = await ctx.invoke<{ removed: boolean; workflows: StudioComfyWorkflowMeta[] }>('studio_comfy_delete_workflow', [id]);
    setData((prev) => (prev ? { ...prev, comfyWorkflows: res.workflows } : prev));
    showToast('已删除自定义工作流');
  };

  const handleSaveLoraCatalog = async (next: StudioLoraCatalog) => {
    setSaving(true);
    setError('');
    try {
      const res = await ctx.invoke<{ loraCatalog: StudioLoraCatalog }>('studio_comfy_save_lora_catalog', [next]);
      setData((prev) => (prev ? { ...prev, loraCatalog: res.loraCatalog } : prev));
      const localP = data?.settings.profiles.find((p) => p.backend === 'comfyui');
      if (localP) void handleProbeComfy(localP.comfyUrl);
      showToast('画风 LoRA 激活词词典已保存');
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleStartRedrawFromGallery = (rec: StudioGalleryRecord) => {
    setRedrawSourceFile(rec.filename);
    setRedrawSourcePreview(galleryImages[rec.id] || '');
    setRedrawUploadDataUrl('');
    let sizeHint = '';
    if (rec.width && rec.height) {
      const fitted = fitLocalRedrawSize(rec.width, rec.height);
      setSize(fitted.size);
      sizeHint = fitted.scaled
        ? `（原图 ${rec.width}×${rec.height} 已按比例适配为 ${fitted.size} 防爆显存，可手动改回）`
        : `（已同步原图尺寸 ${rec.width}×${rec.height}）`;
    }
    if (!prompt.trim()) setPrompt(rec.prompt);
    if (!activeSupportsRedraw) {
      if (preferredRedrawProfile) {
        setProfileId(preferredRedrawProfile.id);
        showToast(`已载入底图 ${rec.filename}${sizeHint}，并自动切换到可重绘档案「${preferredRedrawProfile.name}」`);
      } else {
        showToast(`已载入底图 ${rec.filename}${sizeHint}；当前没有开启「允许图生图重绘」的本地档案，请先在「模型档案」中勾选`);
      }
    } else {
      showToast(`已载入重绘底图 ${rec.filename}${sizeHint}，调整重绘幅度和描述即可生成`);
    }
    setTab('draw');
  };

  /** 从历史相册一键复用原图参数（档案、提示词、尺寸、画风、常驻权重包、人物/服饰/场景，不带重绘底图）。 */
  const handleReuseGalleryParams = (rec: StudioGalleryRecord) => {
    const targetProfile = rec.profileId
      ? data?.settings.profiles.find((p) => p.id === rec.profileId) ?? activeProfile
      : activeProfile;
    const targetWeightPresets = targetProfile?.backend === 'comfyui' ? (targetProfile.comfyLoraWeightPresets ?? []) : [];
    const weightName = rec.loraWeightPreset || rec.keywords?.loraWeightPreset;
    const matchedWeight = targetWeightPresets.find((w) => w.id === rec.loraWeightPresetId)
      ?? targetWeightPresets.find((w) => w.name === weightName || w.id === weightName);
    const nextWeightPresetId = matchedWeight?.id ?? '';
    if (targetProfile && targetProfile.id !== profileId) {
      pendingReuseLoraPresetRef.current = { profileId: targetProfile.id, presetId: nextWeightPresetId };
      setProfileId(targetProfile.id);
    } else {
      setSelectedLoraPresetId(nextWeightPresetId);
    }
    setPrompt(rec.prompt);
    setSize(rec.aspectRatio || (rec.width && rec.height ? `${rec.width}x${rec.height}` : ''));
    setSelectedChars(rec.characters ?? []);
    setSelectedOutfits(rec.outfits ?? []);
    setFreeOutfitMode(!rec.outfits?.length);
    setSelectedScene(rec.scene || '');
    setSelectedProps(rec.props ?? []);
    setSituation(rec.keywords?.situation ?? '');
    setExpression(rec.keywords?.expression ?? '');
    setPose(rec.keywords?.pose ?? '');
    setShot(rec.keywords?.shot ?? '');
    setLight(rec.keywords?.light ?? '');
    const styles = data?.settings.stylePresets ?? [];
    const styleName = rec.stylePreset || rec.keywords?.style;
    const style = styles.find((s) => s.id === rec.stylePresetId)
      ?? styles.find((s) => s.name === styleName || s.id === styleName);
    setSelectedStyleId(style?.id ?? '');
    setExtraLorasText(rec.extraLoras?.join(', ') ?? '');
    setLocalSeed(String(rec.seed ?? ''));
    setExtraRefs([]);
    setNegative('');
    setPreviewPrompt(null);
    setRedrawSourceFile('');
    setRedrawSourcePreview('');
    setRedrawUploadDataUrl('');
    showToast(`已复用「${rec.filename}」的档案、提示词与画风/权重参数，改几句就能再抽一张`);
    setTab('draw');
  };

  const toggleMulti = (list: string[], val: string, setter: (next: string[]) => void) => {
    setter(list.includes(val) ? list.filter((x) => x !== val) : [...list, val]);
  };

  const buildDrawPayload = () => {
    const parsedSeed = localSeed.trim() ? Number(localSeed.trim()) : undefined;
    return {
      prompt: prompt.trim(),
      profileId: profileId || data?.settings.activeProfileId,
      characters: selectedChars,
      outfits: selectedOutfits,
      ...(freeOutfitMode && selectedOutfits.length === 0 ? { autoWardrobe: false } : {}),
      scene: selectedScene,
      props: selectedProps,
      situation,
      expression,
      pose,
      shot,
      light,
      ...(selectedStyleId ? { style: selectedStyleId } : {}),
      ...(isLocalProfile && activeWeightPresets.length > 0
        ? selectedLoraPresetId
          ? { loraWeightPreset: selectedLoraPresetId }
          : activeProfile?.comfyActiveLoraWeightPresetId
            ? { loraWeightPreset: 'default' }
            : {}
        : {}),
      size: size.trim() || undefined,
      count: 1,
      ...(negative.trim() ? { negative: negative.trim() } : {}),
      ...(parsedSeed !== undefined ? { seed: parsedSeed } : {}),
      ...(isLocalProfile && extraLorasText.trim() ? { extraLoras: extraLorasText.trim() } : {}),
      ...(activeSupportsRedraw && redrawSourceFile ? { sourceFile: redrawSourceFile, denoise: redrawDenoise } : {}),
      ...(activeSupportsRedraw && redrawUploadDataUrl ? { initImageDataUrl: redrawUploadDataUrl, denoise: redrawDenoise } : {}),
      ...(activeSupportsRefs && extraRefs.length > 0
        ? {
            extraRefs: extraRefs.map<StudioExtraRefInput>((r) => ({
              ...(r.kind === 'ref_library' && r.refId ? { refId: r.refId } : {}),
              ...(r.kind === 'gallery' && r.galleryId ? { galleryId: r.galleryId } : {}),
              ...(r.kind === 'upload' && r.dataUrl ? { dataUrl: r.dataUrl } : {}),
              label: r.label,
              purpose: r.purpose,
              ...(r.note.trim() ? { note: r.note.trim() } : {}),
            })),
          }
        : {}),
      sendQq: sendQqAfterDraw,
      caption: qqCaption.trim() || undefined,
    };
  };

  const handlePreviewPrompt = async () => {
    if (!prompt.trim()) {
      setError('请先填写画面描述再预览拼词');
      return;
    }
    setPreviewing(true);
    setError('');
    try {
      const res = await ctx.invoke<{
        backend?: 'cloud' | 'comfyui';
        arch?: string;
        promptMode?: 'direct' | 'append_desc';
        promptGuide?: string;
        triggers?: string[];
        prompt: string;
        negative?: string;
        loras?: Array<{ file: string; strength: number; trigger: string }>;
        loraNotes?: string[];
        stylePreset?: string;
        loraWeightPreset?: string;
        loraWeightPresetId?: string;
        refs: Array<{ name: string; note: string }>;
        outfitNote: string;
        missing: string[];
        noImage: string[];
      }>('studio_imggen_preview_prompt', [buildDrawPayload()]);
      setPreviewPrompt(res);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setPreviewing(false);
    }
  };

  const handleDraw = async () => {
    if (!prompt.trim()) {
      setError('请先填写想画的画面描述');
      return;
    }
    const { seed, ...payload } = buildDrawPayload();
    if (seed !== undefined && (!Number.isSafeInteger(seed) || seed < 0)) {
      setError('Seed 需要填写 0 到 9007199254740991 之间的整数');
      return;
    }
    stopBatch.current = false;
    setResultIds([]);
    setError('');
    let completed = 0;
    try {
      for (let i = 1; i <= batchCount; i++) {
        if (stopBatch.current || ctx.signal.aborted) break;
        setDrawIndex(i);
        const res = await ctx.invoke<{
          ok: boolean;
          message: string;
          records: StudioGalleryRecord[];
          previews: Record<string, string>;
          gallery: StudioGalleryRecord[];
          comfyQueue?: ComfyQueueSnapshot;
        }>('studio_imggen_draw', [i === 1 && seed !== undefined ? { ...payload, seed } : payload]);
        if (ctx.signal.aborted) return;
        if (res.comfyQueue) setComfyQueue(res.comfyQueue);
        if (!res.ok || !res.records.length) {
          setError(`第 ${i} 张生成失败：${res.message}`);
          if (drawComfyUrl) setLastProbe((prev) => prev?.url === drawComfyUrl ? null : prev);
          return;
        }
        setGalleryImages((prev) => ({ ...prev, ...res.previews }));
        setData((prev) => prev && { ...prev, gallery: res.gallery });
        setResultIds((prev) => [...prev, ...res.records.map((r) => r.id)]);
        completed += res.records.length;
      }
      showToast(`${stopBatch.current ? '已停止连抽' : '生图完成'}，已存入工坊相册（${completed} 张）`);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setDrawIndex(0);
    }
  };

  const handleResendQq = async (recordId: string) => {
    setSendingQqId(recordId);
    setError('');
    try {
      const res = await ctx.invoke<{ ok: boolean; note: string; gallery: StudioGalleryRecord[] }>(
        'studio_gallery_resend_qq',
        [recordId],
      );
      setData((prev) => (prev ? { ...prev, gallery: res.gallery } : prev));
      if (res.ok) showToast(res.note || '已发往 QQ');
      else setError(res.note || '发送 QQ 失败');
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSendingQqId('');
    }
  };

  const handleDeleteGallery = async (record: StudioGalleryRecord) => {
    const ok = ctx.ui?.confirm
      ? await ctx.ui.confirm({
          title: '删除这张相册照片？',
          body: `将删除本地文件 ${record.filename} 及其记录，不可撤销。`,
          danger: true,
        })
      : window.confirm(`确认删除 ${record.filename} 吗？`);
    if (!ok) return;
    try {
      const res = await ctx.invoke<{ removed: boolean; gallery: StudioGalleryRecord[] }>('studio_gallery_delete', [record.id]);
      setData((prev) => (prev ? { ...prev, gallery: res.gallery } : prev));
      setExtraRefs((prev) => prev.filter((item) => !(item.kind === 'gallery' && item.galleryId === record.id)));
      if (lightbox?.record?.id === record.id) setLightbox(null);
      showToast('已删除相册图片');
    } catch (err) {
      setError(toErrorMessage(err));
    }
  };

  const handleReconcileGallery = async () => {
    if (reconcilingGallery) return;
    setReconcilingGallery(true);
    try {
      const res = await ctx.invoke<{ added: number; total: number; gallery: StudioGalleryRecord[] }>('studio_gallery_reconcile');
      if (Array.isArray(res?.gallery)) {
        setData((prev) => (prev ? { ...prev, gallery: res.gallery } : prev));
      }
      showToast(res.added > 0 ? `已补回 ${res.added} 张历史图片（共 ${res.total} 张）` : '相册已完整，磁盘上没有漏掉的历史图片');
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setReconcilingGallery(false);
    }
  };

  const handleToggleExtraRef = (rec: StudioGalleryRecord) => {
    void ensureGalleryImage(rec.id);
    setExtraRefs((prev) => {
      if (prev.some((x) => x.kind === 'gallery' && x.galleryId === rec.id)) {
        return prev.filter((x) => !(x.kind === 'gallery' && x.galleryId === rec.id));
      }
      if (prev.length >= MAX_TRIAL_EXTRA_REFS) {
        showToast(`附加参考图最多 ${MAX_TRIAL_EXTRA_REFS} 张，请先移除一张`);
        return prev;
      }
      showToast(`已将 ${rec.filename} 加入试画参考图（可在试画区指定用途）`);
      return [
        ...prev,
        {
          uid: `gal-${rec.id}`,
          kind: 'gallery',
          galleryId: rec.id,
          label: rec.filename,
          purpose: 'general',
          note: '',
        },
      ];
    });
  };

  const handleUseCustomRefInDraw = (item: StudioRefItem) => {
    void ensureRefImage(item.id);
    setExtraRefs((prev) => {
      if (prev.some((x) => x.kind === 'ref_library' && x.refId === item.id)) {
        return prev;
      }
      if (prev.length >= MAX_TRIAL_EXTRA_REFS) {
        showToast(`附加参考图最多 ${MAX_TRIAL_EXTRA_REFS} 张，请先移除一张`);
        return prev;
      }
      return [
        ...prev,
        {
          uid: `ref-${item.id}`,
          kind: 'ref_library',
          refId: item.id,
          label: item.title,
          purpose: item.purpose,
          note: item.desc || '',
        },
      ];
    });
    if (!activeSupportsRefs && preferredRefProfile) {
      setProfileId(preferredRefProfile.id);
      showToast(`已带入参考图「${item.title}」并自动切换至支持参考图的档案「${preferredRefProfile.name}」`);
    } else {
      showToast(`已带入参考图「${item.title}」到试画工坊`);
    }
    setTab('draw');
  };

  const handleUploadExtraRefs = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remain = Math.max(0, MAX_TRIAL_EXTRA_REFS - extraRefs.length);
    if (remain <= 0) {
      showToast(`附加参考图已达 ${MAX_TRIAL_EXTRA_REFS} 张上限，请先移除再上传`);
      return;
    }
    const picked = Array.from(files).slice(0, remain);
    for (const file of picked) {
      if (file.size > 8 * 1024 * 1024) {
        showToast(`「${file.name}」超过 8MB，已跳过`);
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') return;
        const dataUrl = reader.result;
        setExtraRefs((prev) => {
          if (prev.length >= MAX_TRIAL_EXTRA_REFS) return prev;
          return [
            ...prev,
            {
              uid: `up-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
              kind: 'upload',
              dataUrl,
              label: file.name || '本地参考图',
              purpose: 'pose',
              note: '',
            },
          ];
        });
      };
      reader.readAsDataURL(file);
    }
  };

  const openCollectModal = (rec: StudioGalleryRecord) => {
    void ensureGalleryImage(rec.id);
    const defaultCat: StudioLibraryCategory = rec.outfits.length > 0
      ? 'outfits'
      : rec.scene
        ? 'scenes'
        : 'outfits';
    setCollectTarget(rec);
    setCollectCategory(defaultCat);
    setCollectMode('new');
    setCollectTargetId('');
    setCollectName(rec.outfits[0] || rec.scene || rec.prompt.slice(0, 18).trim() || '新素材');
    setCollectDesc(rec.prompt.slice(0, 260));
    setCollectSetCover(true);
    setError('');
  };

  const handleConfirmCollect = async () => {
    if (!collectTarget) return;
    if (collectMode === 'new' && !collectName.trim()) {
      setError('请填写新建素材条目的名称');
      return;
    }
    if (collectMode === 'append' && !collectTargetId) {
      setError('请选择要追加到的已有素材条目');
      return;
    }
    setCollecting(true);
    setError('');
    try {
      const res = await ctx.invoke<{
        entry: { id: string; name: string };
        filename: string;
        created: boolean;
        libraryOptions: StudioImggenOverviewPayload['libraryOptions'];
      }>('studio_gallery_collect_to_library', [{
        galleryId: collectTarget.id,
        category: collectCategory,
        ...(collectMode === 'append'
          ? { targetId: collectTargetId }
          : { newName: collectName.trim(), desc: collectDesc.trim() }),
        setAsCover: collectSetCover,
      }]);
      setData((prev) => (prev ? { ...prev, libraryOptions: res.libraryOptions } : prev));
      setCollectTarget(null);
      const catLabel =
        collectCategory === 'outfits'
          ? '衣柜服饰'
          : collectCategory === 'characters'
            ? '人物人设'
            : collectCategory === 'scenes'
              ? '场景素材'
              : '道具素材';
      showToast(`已${res.created ? '新建并收录' : '追加'}到${catLabel}「${res.entry.name}」`);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setCollecting(false);
    }
  };

  const handleSaveSettings = async (next: StudioImggenSettings) => {
    setSaving(true);
    setError('');
    try {
      const res = await ctx.invoke<{
        settings: StudioImggenSettings;
        profileKeyStatuses?: Record<string, { source: 'local' | 'env' | 'none'; label: string }>;
      }>('studio_imggen_save_settings', [next]);
      setData((prev) => (prev ? { ...prev, settings: res.settings, ...(res.profileKeyStatuses ? { profileKeyStatuses: res.profileKeyStatuses } : {}) } : prev));
      setProfileId(res.settings.activeProfileId);
      showToast('已保存生图档案与通道设置');
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSetProfileDefaultWeightPreset = async (nextPresetId: string) => {
    if (!data || !activeProfile || activeProfile.backend !== 'comfyui') return;
    setSaving(true);
    setError('');
    try {
      const nextProfiles = data.settings.profiles.map((p) => (
        p.id === activeProfile.id
          ? { ...p, comfyActiveLoraWeightPresetId: nextPresetId || undefined }
          : p
      ));
      const res = await ctx.invoke<{ settings: StudioImggenSettings }>(
        'studio_imggen_save_settings',
        [{ ...data.settings, profiles: nextProfiles }],
      );
      setData((prev) => (prev ? { ...prev, settings: res.settings } : prev));
      const label = nextPresetId
        ? (activeProfile.comfyLoraWeightPresets ?? []).find((w) => w.id === nextPresetId)?.name || nextPresetId
        : '基础默认';
      showToast(`已将「${activeProfile.name}」的默认常驻权重包设为「${label}」`);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStylePresets = async (nextStylePresets: StudioStylePreset[]) => {
    if (!data) return;
    setSaving(true);
    setError('');
    try {
      const res = await ctx.invoke<{
        settings: StudioImggenSettings;
        profileKeyStatuses?: Record<string, { source: 'local' | 'env' | 'none'; label: string }>;
      }>('studio_imggen_save_settings', [{ ...data.settings, stylePresets: nextStylePresets }]);
      setData((prev) => (prev ? { ...prev, settings: res.settings, ...(res.profileKeyStatuses ? { profileKeyStatuses: res.profileKeyStatuses } : {}) } : prev));
      if (selectedStyleId && !(res.settings.stylePresets ?? []).some((s) => s.id === selectedStyleId)) {
        setSelectedStyleId('');
      }
      setStyleModalOpen(false);
      showToast(`已保存画风快捷包（共 ${(res.settings.stylePresets ?? []).length} 套）`);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveKey = async (pid: string, apiKey: string) => {
    setError('');
    try {
      const res = await ctx.invoke<{
        profileKeyMasks: Record<string, string>;
        profileKeyStatuses?: Record<string, { source: 'local' | 'env' | 'none'; label: string }>;
      }>('studio_imggen_save_key', [pid, apiKey]);
      setData((prev) => (prev ? { ...prev, profileKeyMasks: res.profileKeyMasks, ...(res.profileKeyStatuses ? { profileKeyStatuses: res.profileKeyStatuses } : {}) } : prev));
      showToast(apiKey.trim() ? 'API Key 已安全保存至本地密钥文件' : '已清空该档案的 API Key');
    } catch (err) {
      setError(toErrorMessage(err));
    }
  };

  const handleSaveOnebotToken = async (token: string) => {
    setError('');
    try {
      const res = await ctx.invoke<{ onebotTokenMask: string }>('studio_imggen_save_onebot_token', [token]);
      setData((prev) => (prev ? { ...prev, onebotTokenMask: res.onebotTokenMask } : prev));
      showToast('OneBot Token 已安全保存');
    } catch (err) {
      setError(toErrorMessage(err));
    }
  };

  const handleSavePresets = async (next: StudioPresets) => {
    setSaving(true);
    setError('');
    try {
      const res = await ctx.invoke<{ presets: StudioPresets }>('studio_imggen_save_presets', [next]);
      setData((prev) => (prev ? { ...prev, presets: res.presets } : prev));
      showToast('已保存填词词表');
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleResetPresets = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await ctx.invoke<{ presets: StudioPresets }>('studio_imggen_save_presets', ['reset']);
      setData((prev) => (prev ? { ...prev, presets: res.presets } : prev));
      showToast('已恢复默认关键词词表');
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="cw-stack">
      {/* 顶部栏：当前状态 + 四个子页签 */}
      <section className="cw-card cw-stack-sm" style={{ gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="cw-pill tone-accent">
              <Camera size={12} /> 内置生图工坊
            </span>
            {activeProfile && (
              <span className="cw-tag">
                {activeProfile.name} · {activeProfile.backend === 'comfyui'
                  ? `本地 ComfyUI (${activeProfile.comfyArch || 'custom'})`
                  : activeProfile.model || '未填模型'}
              </span>
            )}
            {data?.currentOutfit && (
              <span className="cw-time">此刻衣柜穿着：{data.currentOutfit}</span>
            )}
          </div>
          <button type="button" className="cw-btn is-sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={13} /> 刷新
          </button>
        </div>

        <div className="cw-chips">
          <button type="button" className={`cw-chip${tab === 'draw' ? ' is-active' : ''}`} onClick={() => setTab('draw')}>
            <Wand2 size={13} /> 试画工坊
          </button>
          <button type="button" className={`cw-chip${tab === 'gallery' ? ' is-active' : ''}`} onClick={() => setTab('gallery')}>
            <ImageIcon size={13} /> 历史相册（{data?.gallery.length ?? 0}）
          </button>
          <button type="button" className={`cw-chip${tab === 'refs' ? ' is-active' : ''}`} onClick={() => setTab('refs')}>
            <Layers size={13} /> 参考图库（{data?.customRefs?.length ?? 0}）
          </button>
          <button type="button" className={`cw-chip${tab === 'profiles' ? ' is-active' : ''}`} onClick={() => setTab('profiles')}>
            <Cloud size={13} /> 模型档案
          </button>
          <button type="button" className={`cw-chip${tab === 'delivery' ? ' is-active' : ''}`} onClick={() => setTab('delivery')}>
            <Sliders size={13} /> 出图与 QQ
          </button>
          <button type="button" className={`cw-chip${tab === 'presets' ? ' is-active' : ''}`} onClick={() => setTab('presets')}>
            <Tags size={13} /> 填词词表
          </button>
        </div>
      </section>

      {error && (
        <div className="cw-card" style={{ padding: '10px 14px', borderColor: 'var(--cw-rose)', color: 'var(--cw-rose)', fontSize: 12.5 }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="cw-card" style={{ padding: '9px 14px', borderColor: 'var(--cw-accent)', fontSize: 12.5 }}>
          {notice}
        </div>
      )}

      {/* 子页签 1：试画工坊 */}
      {tab === 'draw' && data && (
        <div className="cw-stack">
          {/* 本地 ComfyUI 实时状态与队列条 */}
          {(isLocalProfile || comfyQueue.running || comfyQueue.queued.length > 0) && (
            <section
              className="cw-card"
              style={{
                padding: '10px 14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
                borderColor: comfyQueue.running ? 'var(--cw-accent)' : undefined,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12.5 }}>
                <Cpu size={14} />
                <b>本地 ComfyUI：</b>
                {comfyQueue.running ? (
                  <span style={{ color: 'var(--cw-accent)', fontWeight: 600 }}>
                    正在生成 [{comfyQueue.running.profileName}] · {comfyQueue.running.progressText || '推理中…'}
                  </span>
                ) : (
                  <span style={{ color: comfyProbe?.online ? 'var(--cw-sage)' : 'var(--cw-ink-3)' }}>
                    {comfyProbe?.online
                      ? `空闲就绪（${comfyProbe.gpuName || 'GPU'}${comfyProbe.vramTotal ? ` · 可用 ${(Number(comfyProbe.vramFree ?? 0) / 1024 ** 3).toFixed(1)}/${(comfyProbe.vramTotal / 1024 ** 3).toFixed(1)} GB` : ''}）`
                      : comfyAction === 'start' ? '正在等待服务就绪…'
                      : !drawComfyUrl ? '请选择本地档案查看服务状态'
                      : comfyProbe ? '离线，可点击「启动 ComfyUI」重新拉起' : '正在探测本地服务…'}
                  </span>
                )}
                {comfyQueue.queued.length > 0 && (
                  <span className="cw-pill tone-accent">排队 {comfyQueue.queued.length} 个</span>
                )}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {isLocalProfile && (
                  <button
                    type="button"
                    className="cw-btn is-sm"
                    disabled={comfyProbing}
                    onClick={() => void handleProbeComfy(drawComfyUrl, true)}
                  >
                    <Power size={12} /> {comfyAction === 'start' ? '启动中…' : '启动 ComfyUI'}
                  </button>
                )}
                <button
                  type="button"
                  className="cw-btn is-ghost is-sm"
                  disabled={comfyProbing}
                  onClick={() => void handleProbeComfy(drawComfyUrl)}
                >
                  <RefreshCw size={12} /> 探测显存
                </button>
                <button
                  type="button"
                  className="cw-btn is-ghost is-sm"
                  disabled={comfyProbing}
                  onClick={() => void handleFreeComfy(drawComfyUrl)}
                >
                  <Zap size={12} /> 释放显存
                </button>
                {(comfyQueue.running || comfyQueue.queued.length > 0) && (
                  <button
                    type="button"
                    className="cw-btn is-danger is-sm"
                    onClick={() => void handleCancelComfy()}
                  >
                    <Square size={11} /> 中断当前
                  </button>
                )}
              </div>
            </section>
          )}

          <section className="cw-card cw-stack-sm" style={{ gap: 12 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 10, alignItems: 'end', flexWrap: 'wrap' }}>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>本次使用档案</span>
                <select className="cw-input" value={profileId} onChange={(e) => setProfileId(e.target.value)}>
                  {data.settings.profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.backend === 'comfyui' ? '[本地] ' : '[云端] '}
                      {p.name}（{p.backend === 'comfyui' ? (p.comfyArch || 'custom') : (p.model || '未填模型')}）
                    </option>
                  ))}
                </select>
              </label>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>尺寸（预设或自定义）</span>
                <SizePickerInput
                  value={size}
                  emptyLabel={`跟随档案默认（${activeProfile?.size || '1024x1024'}）`}
                  placeholder={activeProfile?.size || '1024x1024'}
                  onChange={setSize}
                />
              </label>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>Seed（可选，连抽仅首张使用）</span>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="cw-input"
                    placeholder="留空随机"
                    value={localSeed}
                    onChange={(e) => setLocalSeed(e.target.value)}
                  />
                  <button
                    type="button"
                    className="cw-btn is-ghost is-sm"
                    title="清空 Seed"
                    aria-label="清空 Seed"
                    disabled={!localSeed}
                    onClick={() => setLocalSeed('')}
                  >
                    <X size={13} />
                  </button>
                </div>
              </label>
            </div>

            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>画面描述（自然语言写清在做什么、在哪、光影与氛围）*</span>
              <textarea
                className="cw-input"
                rows={3}
                placeholder={`如：${petDisplayName}窝在窗边书桌旁喝冰拿铁，阳光洒在发梢上，抬头冲镜头轻轻笑`}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
            </label>

            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>
                {isLocalProfile ? '单次追加负面词（会拼在档案默认负面词后）' : '负面词（会在云端提示词末尾标明需要避免的内容）'}
              </span>
              <textarea
                className="cw-input"
                rows={2}
                placeholder={isLocalProfile ? '留空则仅用档案默认负面词' : '可选，填写不希望画面中出现的内容'}
                value={negative}
                onChange={(e) => setNegative(e.target.value)}
              />
            </label>

            {/* 共享素材库联动选择 */}
            <div className="cw-stack-sm" style={{ gap: 8, padding: '10px 12px', borderRadius: 'var(--cw-radius-sm)', background: 'var(--cw-surface-muted)' }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-ink-2)' }}>
                参考素材（直连「衣柜与素材」库；● 表示已有参考图；想自由描写衣柜以外的衣服请点「自由穿搭」）
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: 'var(--cw-ink-3)', minWidth: 42 }}>人物：</span>
                {data.libraryOptions.characters.length === 0 ? (
                  <span className="cw-time">暂无人物卡</span>
                ) : (
                  data.libraryOptions.characters.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`cw-chip${selectedChars.includes(c.name) ? ' is-active' : ''}`}
                      style={{ padding: '2px 9px', fontSize: 11.5 }}
                      onClick={() => toggleMulti(selectedChars, c.name, setSelectedChars)}
                    >
                      {c.hasImage ? '● ' : '○ '}{c.name}
                    </button>
                  ))
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: 'var(--cw-ink-3)', minWidth: 42 }}>服饰：</span>
                <button
                  type="button"
                  className={`cw-chip${!freeOutfitMode && selectedOutfits.length === 0 ? ' is-active' : ''}`}
                  style={{ padding: '2px 9px', fontSize: 11.5 }}
                  title="未指定具体衣柜服饰时，自动沿用角色此刻穿着或默认穿搭"
                  onClick={() => {
                    setFreeOutfitMode(false);
                    setSelectedOutfits([]);
                  }}
                >
                  跟随此刻穿着
                </button>
                <button
                  type="button"
                  className={`cw-chip${freeOutfitMode && selectedOutfits.length === 0 ? ' is-active' : ''}`}
                  style={{ padding: '2px 9px', fontSize: 11.5 }}
                  title="完全不带衣柜服饰与官服触发词，由画面描述自由指定衣服"
                  onClick={() => {
                    setFreeOutfitMode(true);
                    setSelectedOutfits([]);
                  }}
                >
                  自由穿搭（不带衣柜）
                </button>
                {data.libraryOptions.outfits.length === 0 ? (
                  <span className="cw-time">暂无衣柜服饰</span>
                ) : (
                  data.libraryOptions.outfits.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      className={`cw-chip${selectedOutfits.includes(o.name) ? ' is-active' : ''}`}
                      style={{ padding: '2px 9px', fontSize: 11.5 }}
                      onClick={() => {
                        setFreeOutfitMode(false);
                        toggleMulti(selectedOutfits, o.name, setSelectedOutfits);
                      }}
                    >
                      {o.hasImage ? '● ' : '○ '}{o.name}
                    </button>
                  ))
                )}
                {!freeOutfitMode && selectedOutfits.length === 0 && data.currentOutfit && data.settings.autoWearFromWardrobe && (
                  <span className="cw-time">（将自动沿用此刻穿着：{data.currentOutfit}）</span>
                )}
                {freeOutfitMode && selectedOutfits.length === 0 && (
                  <span className="cw-time">（自由穿搭：不附带衣柜服饰与官服触发词）</span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 12, color: 'var(--cw-ink-3)', minWidth: 42 }}>场景：</span>
                  <select className="cw-input" style={{ width: 170 }} value={selectedScene} onChange={(e) => setSelectedScene(e.target.value)}>
                    <option value="">（不指定 / 随情境）</option>
                    {data.libraryOptions.scenes.map((s) => (
                      <option key={s.id} value={s.name}>{s.hasImage ? '● ' : '○ '}{s.name}</option>
                    ))}
                  </select>
                </div>

                {data.libraryOptions.props.length > 0 && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>道具：</span>
                    {data.libraryOptions.props.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`cw-chip${selectedProps.includes(p.name) ? ' is-active' : ''}`}
                        style={{ padding: '2px 9px', fontSize: 11.5 }}
                        onClick={() => toggleMulti(selectedProps, p.name, setSelectedProps)}
                      >
                        {p.hasImage ? '● ' : '○ '}{p.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 附加参考图（支持相册选图 + 上传本地图；仅当前档案支持参考图传入时显示，否则若已有选图则提示） */}
              {(activeSupportsRefs || totalExtraRefs > 0) && (
                <div
                  className="cw-stack-sm"
                  style={{
                    gap: 6,
                    paddingTop: 8,
                    borderTop: '1px dashed var(--cw-border)',
                  }}
                >
                  <input
                    ref={extraRefFileRef}
                    type="file"
                    accept="image/*"
                    multiple
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      handleUploadExtraRefs(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  {activeSupportsRefs ? (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>
                          附加参考图（已选 {totalExtraRefs}/{MAX_TRIAL_EXTRA_REFS}，每张可指定参考姿势/服装/构图/画风/场景并写一句说明）：
                        </span>
                        <button
                          type="button"
                          className="cw-btn is-ghost is-sm"
                          disabled={totalExtraRefs >= MAX_TRIAL_EXTRA_REFS}
                          onClick={() => setCustomRefPickerOpen(true)}
                        >
                          <Layers size={12} /> 从参考图库选（{data.customRefs?.length ?? 0}）
                        </button>
                        {data.gallery.length > 0 && (
                          <button
                            type="button"
                            className="cw-btn is-ghost is-sm"
                            disabled={totalExtraRefs >= MAX_TRIAL_EXTRA_REFS}
                            onClick={() => setRefPickerOpen(true)}
                          >
                            <Plus size={12} /> 从分类相册选图
                          </button>
                        )}
                        <button
                          type="button"
                          className="cw-btn is-ghost is-sm"
                          disabled={totalExtraRefs >= MAX_TRIAL_EXTRA_REFS}
                          onClick={() => extraRefFileRef.current?.click()}
                        >
                          <Upload size={12} /> 上传本地参考图
                        </button>
                        {totalExtraRefs > 0 && (
                          <button
                            type="button"
                            className="cw-btn is-ghost is-sm"
                            onClick={() => setExtraRefs([])}
                          >
                            <X size={12} /> 清空参考
                          </button>
                        )}
                      </div>

                      {extraRefs.length > 0 && (
                        <div className="cw-stack-sm" style={{ gap: 6 }}>
                          {extraRefs.map((item) => {
                            const thumb = item.kind === 'upload'
                              ? item.dataUrl
                              : item.kind === 'ref_library' && item.refId
                                ? refImages[item.refId]
                                : item.galleryId
                                  ? galleryImages[item.galleryId]
                                  : undefined;
                            const kindTag = item.kind === 'ref_library' ? '参考图库' : item.kind === 'gallery' ? '相册' : '本地上传';
                            return (
                              <div
                                key={item.uid}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 8,
                                  flexWrap: 'wrap',
                                  padding: '6px 10px',
                                  borderRadius: 'var(--cw-radius-sm)',
                                  border: '1px solid var(--cw-accent)',
                                  background: 'var(--cw-surface)',
                                  fontSize: 12,
                                }}
                              >
                                {thumb ? (
                                  <img
                                    src={thumb}
                                    alt={item.label}
                                    style={{ width: 34, height: 34, borderRadius: 6, objectFit: 'cover', flexShrink: 0 }}
                                  />
                                ) : (
                                  <div
                                    style={{
                                      width: 34,
                                      height: 34,
                                      borderRadius: 6,
                                      background: 'var(--cw-surface-2)',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      flexShrink: 0,
                                    }}
                                  >
                                    <ImageIcon size={15} />
                                  </div>
                                )}
                                <div style={{ minWidth: 96, maxWidth: 160 }}>
                                  <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {item.label}
                                  </div>
                                  <div className="cw-time" style={{ fontSize: 10.5 }}>{kindTag}</div>
                                </div>
                                <select
                                  className="cw-input"
                                  style={{ width: 104, fontSize: 12, padding: '3px 6px' }}
                                  value={item.purpose}
                                  title="选择这张图主要参考什么（拼词时会自动按用途写指令并解除对应纪律限制）"
                                  onChange={(e) => {
                                    const nextPurpose = e.target.value as StudioRefPurpose;
                                    setExtraRefs((prev) => prev.map((x) => (x.uid === item.uid ? { ...x, purpose: nextPurpose } : x)));
                                  }}
                                >
                                  {REF_PURPOSE_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                  ))}
                                </select>
                                <textarea
                                  rows={2}
                                  className="cw-input"
                                  style={{ flex: 1, minWidth: 160, fontSize: 12, padding: '3px 8px' }}
                                  placeholder="可选补充说明（如：参考单手托腮坐姿、只抄配色）"
                                  value={item.note}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setExtraRefs((prev) => prev.map((x) => (x.uid === item.uid ? { ...x, note: val } : x)));
                                  }}
                                />
                                <button
                                  type="button"
                                  className="cw-link-btn"
                                  title="移除此参考图"
                                  onClick={() => setExtraRefs((prev) => prev.filter((x) => x.uid !== item.uid))}
                                  style={{ display: 'inline-flex', alignItems: 'center' }}
                                >
                                  <X size={14} />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  ) : (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        flexWrap: 'wrap',
                        padding: '7px 10px',
                        borderRadius: 'var(--cw-radius-sm)',
                        background: 'rgba(217, 119, 6, 0.10)',
                        border: '1px solid rgba(217, 119, 6, 0.35)',
                        fontSize: 12,
                        color: 'var(--cw-ink)',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <AlertTriangle size={13} style={{ color: '#b45309', flexShrink: 0 }} />
                        当前档案「{activeProfile?.name}」未开启参考图传入，本次生成将忽略已选的 {totalExtraRefs} 张附加参考图。
                      </span>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {preferredRefProfile && (
                          <button
                            type="button"
                            className="cw-btn is-sm"
                            onClick={() => setProfileId(preferredRefProfile.id)}
                          >
                            切回「{preferredRefProfile.name}」
                          </button>
                        )}
                        <button
                          type="button"
                          className="cw-btn is-ghost is-sm"
                          onClick={() => setExtraRefs([])}
                        >
                          <X size={12} /> 清空参考图
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 5 组关键词下拉 */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
              <label className="cw-stack-sm" style={{ gap: 3 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>情境</span>
                <select className="cw-input" value={situation} onChange={(e) => setSituation(e.target.value)}>
                  <option value="">（不选）</option>
                  {data.presets.situations.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                </select>
              </label>
              <label className="cw-stack-sm" style={{ gap: 3 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>神态</span>
                <select className="cw-input" value={expression} onChange={(e) => setExpression(e.target.value)}>
                  <option value="">（不选）</option>
                  {data.presets.expressions.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                </select>
              </label>
              <label className="cw-stack-sm" style={{ gap: 3 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>动作</span>
                <select className="cw-input" value={pose} onChange={(e) => setPose(e.target.value)}>
                  <option value="">（不选）</option>
                  {data.presets.poses.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                </select>
              </label>
              <label className="cw-stack-sm" style={{ gap: 3 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>镜头</span>
                <select className="cw-input" value={shot} onChange={(e) => setShot(e.target.value)}>
                  <option value="">（不选）</option>
                  {data.presets.shots.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                </select>
              </label>
              <label className="cw-stack-sm" style={{ gap: 3 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>光线</span>
                <select className="cw-input" value={light} onChange={(e) => setLight(e.target.value)}>
                  <option value="">（随情境默认）</option>
                  {data.presets.lights.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                </select>
              </label>
            </div>

            {/* 画风快捷包一键单选栏（本地自动按架构挂对应画风 LoRA + 微调角色权重；云端走风格短语） */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-ink-2)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Palette size={13} /> 画风快捷包
              </span>
              <button
                type="button"
                className={`cw-pill${!selectedStyleId ? ' is-selected tone-accent' : ''}`}
                style={{ cursor: 'pointer', border: '1px solid var(--cw-border)' }}
                onClick={() => setSelectedStyleId('')}
              >
                无（原画）
              </button>
              {(data.settings.stylePresets ?? []).map((sp) => {
                const isSel = selectedStyleId === sp.id;
                const archs = Object.keys(sp.loras ?? {});
                const tip = [
                  sp.note || '',
                  archs.length ? `本地架构：${archs.join(' / ')}` : '',
                  sp.charLoraStrengthOverride !== undefined ? `角色权重微调 → ${sp.charLoraStrengthOverride}` : '',
                ].filter(Boolean).join(' · ');
                return (
                  <button
                    key={sp.id}
                    type="button"
                    className={`cw-pill${isSel ? ' is-selected tone-accent' : ''}`}
                    style={{ cursor: 'pointer', border: '1px solid var(--cw-border)' }}
                    title={tip || sp.name}
                    onClick={() => setSelectedStyleId(isSel ? '' : sp.id)}
                  >
                    {sp.name}
                  </button>
                );
              })}
              <button
                type="button"
                className="cw-btn is-sm is-ghost"
                onClick={() => {
                  if (isLocalProfile && !comfyProbe && !comfyProbing) {
                    void handleProbeComfy(drawComfyUrl);
                  }
                  setStyleModalOpen(true);
                }}
              >
                <Sliders size={12} /> 管理画风
              </button>
            </div>

            {/* 本档案常驻权重包一键单选栏（仅当前本地档案配了权重包时展示） */}
            {isLocalProfile && activeWeightPresets.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-ink-2)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Sliders size={13} /> 常驻权重包
                </span>
                <button
                  type="button"
                  className={`cw-pill${!selectedLoraPresetId ? ' is-selected tone-accent' : ''}`}
                  style={{ cursor: 'pointer', border: '1px solid var(--cw-border)' }}
                  onClick={() => setSelectedLoraPresetId('')}
                >
                  基础默认{!activeProfile?.comfyActiveLoraWeightPresetId ? ' · 默认' : ''}
                </button>
                {activeWeightPresets.map((wp) => {
                  const isSel = selectedLoraPresetId === wp.id;
                  const isDef = activeProfile?.comfyActiveLoraWeightPresetId === wp.id;
                  const summary = Object.entries(wp.weights)
                    .map(([k, v]) => `${k.split('/').pop()}:${v === 0 ? '禁用' : v}`)
                    .join('、');
                  const tip = [wp.note || '', summary ? `权重覆写：${summary}` : '沿用基础默认权重'].filter(Boolean).join(' · ');
                  return (
                    <button
                      key={wp.id}
                      type="button"
                      className={`cw-pill${isSel ? ' is-selected tone-accent' : ''}`}
                      style={{ cursor: 'pointer', border: '1px solid var(--cw-border)' }}
                      title={tip || wp.name}
                      onClick={() => setSelectedLoraPresetId(isSel ? '' : wp.id)}
                    >
                      {wp.name}{isDef ? ' · 默认' : ''}
                    </button>
                  );
                })}
                {selectedLoraPresetId !== (activeProfile?.comfyActiveLoraWeightPresetId ?? '') && (
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    disabled={saving}
                    onClick={() => void handleSetProfileDefaultWeightPreset(selectedLoraPresetId)}
                  >
                    设为本档案默认
                  </button>
                )}
              </div>
            )}

            {/* 本地 ComfyUI 专属微调与图生图重绘区 */}
            {isLocalProfile && (
              <div
                className="cw-stack-sm"
                style={{
                  gap: 9,
                  padding: '10px 12px',
                  borderRadius: 'var(--cw-radius-sm)',
                  background: 'var(--cw-surface-muted)',
                  border: '1px solid var(--cw-border)',
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-ink-2)' }}>
                  本地 ComfyUI 可选参数（角色/服饰 LoRA 会按当前架构自动联动，这里仅做单次微调或重绘）
                </div>
                {/* 临时叠加画风 LoRA 独立一行，下拉框固定宽度避免被超长文件名撑爆 */}
                <label className="cw-stack-sm" style={{ gap: 3 }}>
                  <span style={{ fontSize: 11.5, color: 'var(--cw-ink-3)' }}>
                    临时叠加画风 LoRA（文件名:权重 或 文件名:权重:激活词，按输入先后挂载，已识别的激活词自动带入）
                  </span>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      type="text"
                      className="cw-input"
                      style={{ flex: 1, minWidth: 0 }}
                      placeholder="如 style.safetensors:0.75 或 style.safetensors:0.75:触发词"
                      value={extraLorasText}
                      onChange={(e) => setExtraLorasText(e.target.value)}
                    />
                    {comfyProbe?.loras && comfyProbe.loras.length > 0 && (
                      <select
                        className="cw-input"
                        style={{ width: 150, maxWidth: 180, flexShrink: 0 }}
                        value=""
                        title="从本机 LoRA 列表快捷追加（自动套用已识别权重与激活词）"
                        onChange={(e) => {
                          const picked = e.target.value;
                          if (!picked) return;
                          const meta = comfyProbe.loraMeta?.[picked];
                          const weight = meta?.strength ?? 0.75;
                          const entry = `${picked}:${weight}`;
                          setExtraLorasText((prev) => (prev.trim() ? `${prev.trim()}, ${entry}` : entry));
                        }}
                      >
                        <option value="">+ 选 LoRA</option>
                        {comfyProbe.loras.map((lf) => {
                          const trig = comfyProbe.loraMeta?.[lf]?.trigger;
                          return (
                            <option key={lf} value={lf}>
                              {trig ? `${lf}（${trig}）` : lf}
                            </option>
                          );
                        })}
                      </select>
                    )}
                  </div>
                </label>

                {/* 图生图重绘底图（仅当前本地档案勾选了可重绘时显示；若已有底图却切到不支持重绘的档案，给出明确防呆提醒） */}
                {activeSupportsRedraw && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', paddingTop: 4, borderTop: '1px dashed var(--cw-border)' }}>
                    <input
                      ref={redrawFileRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === 'string') {
                            const dataUrl = reader.result;
                            setRedrawUploadDataUrl(dataUrl);
                            setRedrawSourcePreview(dataUrl);
                            setRedrawSourceFile('');
                            const probeImg = new Image();
                            probeImg.onload = () => {
                              if (probeImg.naturalWidth > 0 && probeImg.naturalHeight > 0) {
                                const fitted = fitLocalRedrawSize(probeImg.naturalWidth, probeImg.naturalHeight);
                                setSize(fitted.size);
                              }
                            };
                            probeImg.src = dataUrl;
                          }
                        };
                        reader.readAsDataURL(f);
                      }}
                    />
                    <span style={{ fontSize: 12, color: 'var(--cw-ink-2)', fontWeight: 600 }}>图生图重绘底图（可选）：</span>
                    {hasRedrawImage ? (
                      <>
                        {redrawSourcePreview && (
                          <img
                            src={redrawSourcePreview}
                            alt="重绘底图"
                            style={{ width: 34, height: 34, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--cw-border)' }}
                          />
                        )}
                        <span className="cw-pill tone-accent">{redrawSourceFile || '已上传本地底图'}</span>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                          <span>重绘幅度 Denoise：{redrawDenoise.toFixed(2)}</span>
                          <input
                            type="range"
                            min={0.1}
                            max={0.95}
                            step={0.05}
                            value={redrawDenoise}
                            onChange={(e) => setRedrawDenoise(Number(e.target.value))}
                          />
                        </label>
                        <button
                          type="button"
                          className="cw-btn is-ghost is-sm"
                          onClick={() => {
                            setRedrawSourceFile('');
                            setRedrawSourcePreview('');
                            setRedrawUploadDataUrl('');
                          }}
                        >
                          <X size={12} /> 清除底图
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="cw-btn is-ghost is-sm"
                          onClick={() => redrawFileRef.current?.click()}
                        >
                          <Upload size={12} /> 上传底图重绘
                        </button>
                        <span className="cw-time">也可在「历史相册」里对任意照片点「重绘」一键带入</span>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 已载入重绘底图，但当前切换到的档案不支持重绘（未勾选可重绘或切到了云端档案）时的醒目提醒 */}
            {!activeSupportsRedraw && hasRedrawImage && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                  padding: '8px 12px',
                  borderRadius: 'var(--cw-radius-sm)',
                  background: 'rgba(217, 119, 6, 0.10)',
                  border: '1px solid rgba(217, 119, 6, 0.38)',
                  fontSize: 12,
                  color: 'var(--cw-ink)',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <AlertTriangle size={14} style={{ color: '#b45309', flexShrink: 0 }} />
                  {isLocalProfile
                    ? `当前本地档案「${activeProfile?.name}」未勾选「允许图生图重绘」，本次生成将忽略已载入的重绘底图（${redrawSourceFile || '本地底图'}）。`
                    : `当前已切换为云端档案「${activeProfile?.name}」（云端请使用上方「附加参考图 + 提示词」），本次生成将忽略本地重绘底图（${redrawSourceFile || '本地底图'}）。`}
                </span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {preferredRedrawProfile && (
                    <button
                      type="button"
                      className="cw-btn is-sm"
                      onClick={() => setProfileId(preferredRedrawProfile.id)}
                    >
                      切回「{preferredRedrawProfile.name}」
                    </button>
                  )}
                  <button
                    type="button"
                    className="cw-btn is-ghost is-sm"
                    onClick={() => {
                      setRedrawSourceFile('');
                      setRedrawSourcePreview('');
                      setRedrawUploadDataUrl('');
                    }}
                  >
                    <X size={12} /> 清除底图
                  </button>
                </div>
              </div>
            )}

            {data.settings.qq.mode !== 'off' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={sendQqAfterDraw}
                    onChange={(e) => setSendQqAfterDraw(e.target.checked)}
                  />
                  <span>画完顺手发往 QQ（{data.settings.qq.mode === 'onebot' ? data.settings.qq.defaultTarget || '需配置默认目标' : '镜像到 QQ 图库'}）</span>
                </label>
                {sendQqAfterDraw && data.settings.qq.mode === 'onebot' && (
                  <input
                    type="text"
                    className="cw-input"
                    style={{ maxWidth: 260 }}
                    placeholder="随图附带一句话（可选）"
                    value={qqCaption}
                    onChange={(e) => setQqCaption(e.target.value)}
                  />
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="cw-btn is-sm" disabled={previewing || drawing} onClick={() => void handlePreviewPrompt()}>
                <Eye size={13} /> {previewing ? '拼词中…' : '预览拼词（不花钱）'}
              </button>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                张数
                <select
                  className="cw-input"
                  style={{ width: 'auto', height: 30, padding: '0 8px' }}
                  value={batchCount}
                  disabled={drawing}
                  onChange={(e) => setBatchCount(Number(e.target.value))}
                >
                  {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
              <button type="button" className="cw-btn is-primary is-sm" disabled={drawing} onClick={() => void handleDraw()}>
                <Sparkles size={13} /> {drawing ? `正在画 ${drawIndex}/${batchCount}…` : (activeSupportsRedraw && hasRedrawImage ? '开始本地重绘' : '开始生成')}
              </button>
              {drawing && drawIndex < batchCount && (
                <button
                  type="button"
                  className="cw-btn is-sm"
                  onClick={() => {
                    stopBatch.current = true;
                    showToast('画完当前这张后停止');
                  }}
                >
                  <Square size={12} /> 停止剩余
                </button>
              )}
            </div>
          </section>

          {/* 拼词预览卡 */}
          {previewPrompt && (
            <section className="cw-card cw-stack-sm" style={{ gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <b style={{ fontSize: 13 }}>
                  {previewPrompt.backend === 'comfyui'
                    ? `本地 ComfyUI 拼词预览（${previewPrompt.arch || 'custom'} · ${previewPrompt.promptMode === 'direct' ? '自由直写' : '自动补描述'} · ${previewPrompt.loras?.length ?? 0} LoRA · ${previewPrompt.refs.length} 参考图）`
                    : `最终拼出的云端提示词（共 ${previewPrompt.refs.length} 张参考图）`}
                </b>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  {previewPrompt.loraWeightPreset && <span className="cw-pill tone-ok">权重包：{previewPrompt.loraWeightPreset}</span>}
                  {previewPrompt.stylePreset && <span className="cw-pill tone-ok">画风：{previewPrompt.stylePreset}</span>}
                  {previewPrompt.outfitNote && <span className="cw-pill tone-accent">{previewPrompt.outfitNote}</span>}
                </div>
              </div>
              {previewPrompt.loraNotes && previewPrompt.loraNotes.length > 0 && (
                <div style={{ fontSize: 11.5, color: 'var(--cw-ink-3)' }}>
                  {previewPrompt.loraNotes.join(' · ')}
                </div>
              )}
              {previewPrompt.triggers && previewPrompt.triggers.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>自动激活触发词：</span>
                  {previewPrompt.triggers.map((t) => (
                    <span key={t} className="cw-pill tone-ok">{t}</span>
                  ))}
                </div>
              )}
              {previewPrompt.loras && previewPrompt.loras.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>LoRA 挂载链（从先到后）：</span>
                  {previewPrompt.loras.map((l, idx) => (
                    <span key={l.file} className="cw-tag">#{idx + 1} {l.file}（权重 {l.strength}）</span>
                  ))}
                </div>
              )}
              <pre
                style={{
                  margin: 0,
                  padding: '10px 12px',
                  borderRadius: 'var(--cw-radius-sm)',
                  background: 'var(--cw-surface-muted)',
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                  fontSize: 12,
                  lineHeight: 1.55,
                  color: 'var(--cw-ink-2)',
                }}
              >
                {previewPrompt.prompt}
              </pre>
              {previewPrompt.backend === 'comfyui' && previewPrompt.negative && (
                <div style={{ fontSize: 11.5, color: 'var(--cw-ink-3)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  <b>负面词：</b>{previewPrompt.negative}
                </div>
              )}
            </section>
          )}

          {/* 最新生成结果展示 */}
          {drawResults.length > 0 && (
            <section className="cw-card cw-stack-sm" style={{ borderColor: 'var(--cw-accent)', gap: 10 }}>
              <b style={{ fontSize: 13.5 }}>本次生成结果</b>
              <div className="cw-studio-grid">
                {drawResults.map((rec) => {
                  const url = galleryImages[rec.id] || '';
                  return (
                    <article key={rec.id} className="cw-studio-card">
                      <div className="cw-studio-thumb" onClick={() => openLightboxForRecord(rec)}>
                        {renderStar(rec)}
                        {url ? <img src={url} alt={rec.prompt} /> : <ImageIcon size={28} />}
                      </div>
                      <div className="cw-studio-card-body">
                        <div style={{ fontSize: 12, color: 'var(--cw-ink-2)' }}>{rec.filename}</div>
                        <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="cw-btn is-sm"
                            onClick={() => openCollectModal(rec)}
                            title="将这张成图收进衣柜或场景/道具素材库"
                          >
                            <FolderPlus size={12} /> 收进素材库
                          </button>
                          <button type="button" className="cw-btn is-sm" onClick={() => handleStartRedrawFromGallery(rec)}>
                            <Wand2 size={12} /> 重绘
                          </button>
                          {data.settings.qq.mode !== 'off' && (
                            <button
                              type="button"
                              className="cw-btn is-sm"
                              disabled={sendingQqId === rec.id}
                              onClick={() => void handleResendQq(rec.id)}
                            >
                              <Send size={12} /> {sendingQqId === rec.id ? '发送中…' : '发 QQ'}
                            </button>
                          )}
                          {url && (
                            <a className="cw-btn is-ghost is-sm" href={url} download={rec.filename}>
                              <Download size={12} /> 下载
                            </a>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* 子页签 2：历史相册（按用途分类 + 关键词检索 + 分页） */}
      {tab === 'gallery' && data && (
        data.gallery.length === 0 ? (
          <div className="cw-card" style={{ padding: 28, textAlign: 'center', color: 'var(--cw-ink-3)' }}>
            相册还是空的，去「试画工坊」拍第一张，或者让{petDisplayName}在聊天里顺手画一张吧～
          </div>
        ) : (
          <div className="cw-stack-sm">
            <div
              className="cw-card"
              style={{
                padding: '10px 12px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div className="cw-chips">
                <button
                  type="button"
                  className={`cw-chip${starredOnly ? ' is-active' : ''}`}
                  aria-pressed={starredOnly}
                  onClick={() => {
                    setStarredOnly((prev) => !prev);
                    setGalleryPage(1);
                  }}
                >
                  <Star size={13} fill={starredOnly ? 'currentColor' : 'none'} /> 只看收藏
                </button>
                {GALLERY_CATEGORY_TABS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`cw-chip${galleryCategoryFilter === item.id ? ' is-active' : ''}`}
                    onClick={() => {
                      setGalleryCategoryFilter(item.id);
                      setGalleryPage(1);
                    }}
                  >
                    {item.label} <span className="cw-chip-count">{galleryCounts[item.id]}</span>
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <select
                  className="cw-input"
                  style={{ width: 'auto', minWidth: 150, maxWidth: 220, height: 32, padding: '0 8px', fontSize: 12.5 }}
                  aria-label="按生图档案筛选"
                  value={effectiveGalleryProfileFilter}
                  onChange={(e) => {
                    setGalleryProfileFilter(e.target.value);
                    setGalleryPage(1);
                  }}
                >
                  <option value="all">全部档案（{galleryCounts[galleryCategoryFilter]}）</option>
                  {galleryProfileOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}（{opt.count}）
                    </option>
                  ))}
                </select>
                <div className="cw-search-box" style={{ minWidth: 170, maxWidth: 240 }}>
                  <Search size={13} className="cw-search-icon" />
                  <input
                    type="text"
                    className="cw-input has-icon"
                    placeholder="搜提示词 / 档案 / 日期 / 服饰…"
                    value={gallerySearch}
                    onChange={(e) => {
                      setGallerySearch(e.target.value);
                      setGalleryPage(1);
                    }}
                  />
                </div>
                <button
                  type="button"
                  className="cw-btn is-ghost is-sm"
                  disabled={reconcilingGallery}
                  title="扫描相册文件夹，补回之前因 240 张上限未显示的早期历史图片"
                  onClick={() => void handleReconcileGallery()}
                >
                  <RefreshCw size={12} /> {reconcilingGallery ? '扫描中…' : '补回旧图'}
                </button>
              </div>
            </div>

            {pagedGallery.length === 0 ? (
              <div className="cw-card" style={{ padding: 24, textAlign: 'center', color: 'var(--cw-ink-3)' }}>
                当前分类或搜索条件下暂无照片。
              </div>
            ) : (
              <div className="cw-studio-grid">
                {pagedGallery.map((rec) => {
                  const url = galleryImages[rec.id] || '';
                  const cat = normalizeGalleryCategory(rec);
                  return (
                    <article key={rec.id} className="cw-studio-card">
                      <div
                        className="cw-studio-thumb"
                        onClick={() => openLightboxForRecord(rec)}
                      >
                        {url ? <img src={url} alt={rec.prompt} /> : <ImageIcon size={28} />}
                        {renderStar(rec)}
                        {cat !== 'photo' && (
                          <span
                            style={{
                              position: 'absolute',
                              left: 6,
                              top: 6,
                              padding: '1px 6px',
                              borderRadius: 999,
                              fontSize: 10.5,
                              background: 'rgba(18, 22, 32, 0.72)',
                              color: '#fff',
                            }}
                          >
                            {GALLERY_CATEGORY_LABELS[cat]}
                          </span>
                        )}
                        {rec.width && rec.height && (
                          <span className="cw-studio-img-count">{rec.width}×{rec.height}</span>
                        )}
                      </div>
                      <div className="cw-studio-card-body">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <span className="cw-time">{formatTime(rec.createdAt)}</span>
                          <span className="cw-tag">{rec.profileName}</span>
                        </div>
                        <div
                          style={{
                            fontSize: 12.5,
                            color: 'var(--cw-ink)',
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}
                        >
                          {rec.prompt}
                        </div>
                        {(rec.outfits.length > 0 || rec.scene || rec.loraWeightPreset || rec.qqNote) && (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            {rec.loraWeightPreset && <span className="cw-tag">权重包:{rec.loraWeightPreset}</span>}
                            {rec.outfits.map((o) => <span key={o} className="cw-tag">{o}</span>)}
                            {rec.scene && <span className="cw-tag">{rec.scene}</span>}
                            {rec.qqNote && <span className="cw-time">{rec.qqNote}</span>}
                          </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 'auto', paddingTop: 6 }}>
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="cw-btn is-ghost is-sm"
                              title="用支持重绘的本地 ComfyUI 档案以此图为底图进行图生图重绘"
                              onClick={() => handleStartRedrawFromGallery(rec)}
                            >
                              <Wand2 size={11} /> 重绘
                            </button>
                            <button
                              type="button"
                              className="cw-btn is-ghost is-sm"
                              title="一键复用这张图的档案、提示词、尺寸与画风包回试画工坊再抽一张"
                              onClick={() => handleReuseGalleryParams(rec)}
                            >
                              <RotateCcw size={11} /> 同参复画
                            </button>
                            <button
                              type="button"
                              className={`cw-btn is-sm${selectedExtraGalleryIds.includes(rec.id) ? ' is-primary' : ' is-ghost'}`}
                              title="加入试画工坊的附加参考图列表（支持 Qwen 2.1 多图参考与云端融合）"
                              onClick={() => handleToggleExtraRef(rec)}
                            >
                              <Plus size={11} /> {selectedExtraGalleryIds.includes(rec.id) ? '已作参考' : '作参考'}
                            </button>
                            <button
                              type="button"
                              className="cw-btn is-ghost is-sm"
                              title="存进自定义参考图库（专门存放姿势/服装/构图等参考，不进衣柜）"
                              onClick={() => {
                                void ensureGalleryImage(rec.id);
                                setSaveAsRefTarget(rec);
                              }}
                            >
                              <BookmarkPlus size={11} /> 存参考
                            </button>
                            <button
                              type="button"
                              className="cw-btn is-ghost is-sm"
                              title="收进衣柜服饰 / 人物 / 场景 / 道具素材库"
                              onClick={() => openCollectModal(rec)}
                            >
                              <FolderPlus size={11} /> 收录
                            </button>
                            {data.settings.qq.mode !== 'off' && (
                              <button
                                type="button"
                                className="cw-btn is-ghost is-sm"
                                disabled={sendingQqId === rec.id}
                                onClick={() => void handleResendQq(rec.id)}
                              >
                                <Send size={11} /> 发QQ
                              </button>
                            )}
                            <button
                              type="button"
                              className="cw-btn is-ghost is-sm"
                              title="下载无损原图"
                              onClick={() => void handleDownloadFullImage(rec)}
                            >
                              <Download size={11} />
                            </button>
                          </div>
                          <button
                            type="button"
                            className="cw-btn is-danger is-sm"
                            onClick={() => void handleDeleteGallery(rec)}
                            title="删除这张照片"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <PaginationBar
              page={safeGalleryPage}
              pageSize={galleryPageSize}
              totalItems={filteredGallery.length}
              unitLabel="张"
              pageSizeOptions={[12, 24, 48]}
              onPageChange={(next) => setGalleryPage(next)}
              onPageSizeChange={(nextSize) => {
                setGalleryPageSize(nextSize);
                setGalleryPage(1);
              }}
            />
          </div>
        )
      )}

      {/* 子页签 2.5：自定义参考图库 */}
      {tab === 'refs' && data && (
        <ImggenRefsTab
          ctx={ctx}
          items={data.customRefs ?? []}
          refImages={refImages}
          ensureRefImage={ensureRefImage}
          onImageChanged={(id, nextUrl) => void handleRefImageChanged(id, nextUrl)}
          onUpdated={(nextItems) => setData((prev) => (prev ? { ...prev, customRefs: nextItems } : prev))}
          onUseInDraw={handleUseCustomRefInDraw}
          showToast={showToast}
        />
      )}

      {/* 子页签 3：模型档案（云端 + 本地 ComfyUI） */}
      {tab === 'profiles' && data && (
        <ImggenProfilesTab
          key={JSON.stringify(data.settings.profiles.map((p) => p.id)) + data.settings.activeProfileId}
          settings={data.settings}
          profileKeyMasks={data.profileKeyMasks}
          profileKeyStatuses={data.profileKeyStatuses}
          comfyWorkflows={data.comfyWorkflows ?? []}
          comfyProbe={comfyProbe}
          comfyProbing={comfyProbing}
          comfyStarting={comfyAction === 'start'}
          saving={saving}
          onSaveSettings={handleSaveSettings}
          onSaveKey={handleSaveKey}
          onTestProfile={(pid) => ctx.invoke<{ ok: boolean; detail: string }>('studio_imggen_test_profile', [pid])}
          onProbeComfy={handleProbeComfy}
          onFreeComfy={handleFreeComfy}
          onImportWorkflow={handleImportWorkflow}
          onDeleteWorkflow={handleDeleteWorkflow}
          onPickWorkflowFile={
            ctx.pickPath
              ? () => ctx.pickPath!({ kind: 'file', title: '选择 ComfyUI 工作流 JSON 文件' })
              : undefined
          }
        />
      )}

      {/* 子页签 4：出图行为、相册存储、本地显存与 QQ 发送通道 */}
      {tab === 'delivery' && data && (
        <ImggenDeliveryTab
          key={
            JSON.stringify(data.settings.qq)
            + (data.settings.galleryDir || '')
            + String(data.settings.returnBlobToSession)
            + String(data.settings.compressSessionBlob)
            + String(data.settings.sessionBlobMaxEdge)
            + String(data.settings.compressRefs)
            + String(data.settings.compressRefMaxEdge)
            + String(data.settings.comfyAsyncTool)
            + String(data.settings.cloudAsyncTool)
            + String(data.settings.comfyFreeBeforeArchSwitch)
            + String(data.settings.comfyAutoStart)
            + String(data.settings.comfyRestartOnArchSwitch)
            + (data.settings.comfyLaunchCommand || '')
          }
          petName={petDisplayName}
          defaultGalleryDir={data.defaultGalleryDir}
          settings={data.settings}
          onebotTokenMask={data.onebotTokenMask}
          saving={saving}
          onPickDirectory={
            ctx.pickPath
              ? (title, currentPath) => ctx.pickPath!({ kind: 'directory', title, currentPath })
              : undefined
          }
          onSaveSettings={handleSaveSettings}
          onSaveOnebotToken={handleSaveOnebotToken}
          onTestQq={() => ctx.invoke<{ ok: boolean; detail: string }>('studio_imggen_test_qq')}
          onCheckSessionBlobs={() => ctx.invoke<StudioSessionBlobsStatus>('studio_session_blobs_status')}
          onStripSessionBlobs={(keepRecent) => ctx.invoke<StudioSessionBlobsStripResult>('studio_session_blobs_strip', [{ keepRecent }])}
          confirmAction={ctx.ui?.confirm ? (opts) => ctx.ui!.confirm!(opts) : undefined}
        />
      )}

      {/* 子页签 5：关键词填词表与画风 LoRA 激活词词典 */}
      {tab === 'presets' && data && (
        <ImggenPresetsTab
          key={JSON.stringify(data.presets)}
          presets={data.presets}
          loraCatalog={data.loraCatalog ?? {}}
          comfyProbe={comfyProbe}
          comfyProbing={comfyProbing}
          saving={saving}
          onSavePresets={handleSavePresets}
          onResetPresets={handleResetPresets}
          onSaveLoraCatalog={handleSaveLoraCatalog}
          onProbeComfy={() => {
            const localP = data.settings.profiles.find((p) => p.backend === 'comfyui');
            return handleProbeComfy(localP?.comfyUrl);
          }}
        />
      )}

      {/* 灯箱大图与详情预览 */}
      {lightbox && (
        <div className="cw-studio-lightbox" onClick={() => setLightbox(null)}>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              alignItems: 'center',
              maxWidth: 'min(92vw, 1000px)',
              maxHeight: '90vh',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ position: 'relative' }}>
              <img src={lightbox.url} alt={lightbox.record?.prompt || '生图预览'} style={{ maxHeight: '72vh' }} />
              {lightbox.record && renderStar(lightbox.record)}
            </div>
            {lightbox.loadingFull && (
              <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.85)' }}>正在载入无损原图…</div>
            )}
            {lightbox.record && (
              <div
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 'var(--cw-radius-md)',
                  background: 'var(--cw-surface)',
                  color: 'var(--cw-ink)',
                  fontSize: 12,
                  maxHeight: '16vh',
                  overflow: 'auto',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                  <div style={{ fontWeight: 600 }}>
                    {lightbox.record.filename} · {lightbox.record.profileName}（{lightbox.record.model}） · 参考图 {lightbox.record.refCount} 张
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="cw-btn is-sm"
                      onClick={() => {
                        const target = lightbox.record!;
                        setLightbox(null);
                        handleReuseGalleryParams(target);
                      }}
                    >
                      <RotateCcw size={12} /> 同参复画
                    </button>
                    <button
                      type="button"
                      className="cw-btn is-sm"
                      onClick={() => {
                        const target = lightbox.record!;
                        setLightbox(null);
                        openCollectModal(target);
                      }}
                    >
                      <FolderPlus size={12} /> 收进素材库
                    </button>
                  </div>
                </div>
                <div style={{ whiteSpace: 'pre-wrap', color: 'var(--cw-ink-2)' }}>{lightbox.record.composedPrompt || lightbox.record.prompt}</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 相册一键收录进衣柜 / 素材库轻弹窗 */}
      {collectTarget && data && (
        <div className="cw-studio-lightbox" onClick={() => !collecting && setCollectTarget(null)}>
          <div
            className="cw-card cw-stack-sm"
            style={{
              width: 'min(92vw, 460px)',
              gap: 12,
              background: 'var(--cw-surface)',
              color: 'var(--cw-ink)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <b style={{ fontSize: 14.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <FolderPlus size={15} /> 收进衣柜 / 素材库
              </b>
              <button
                type="button"
                className="cw-btn is-ghost is-sm"
                disabled={collecting}
                onClick={() => setCollectTarget(null)}
              >
                <X size={13} />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              {galleryImages[collectTarget.id] && (
                <img
                  src={galleryImages[collectTarget.id]}
                  alt={collectTarget.filename}
                  style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--cw-border)' }}
                />
              )}
              <div style={{ minWidth: 0, fontSize: 12, color: 'var(--cw-ink-2)' }}>
                <div style={{ fontWeight: 600 }}>{collectTarget.filename}</div>
                <div style={{ marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {collectTarget.prompt}
                </div>
              </div>
            </div>

            <label className="cw-field">
              <span>收录分类</span>
              <select
                className="cw-select"
                value={collectCategory}
                onChange={(e) => {
                  setCollectCategory(e.target.value as StudioLibraryCategory);
                  setCollectTargetId('');
                }}
              >
                <option value="outfits">衣柜服饰（穿搭参考）</option>
                <option value="scenes">场景库（地点/背景）</option>
                <option value="props">道具库（物件/配饰）</option>
                <option value="characters">人物人设卡</option>
              </select>
            </label>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className={`cw-chip${collectMode === 'new' ? ' is-active' : ''}`}
                onClick={() => setCollectMode('new')}
              >
                新建素材条目
              </button>
              <button
                type="button"
                className={`cw-chip${collectMode === 'append' ? ' is-active' : ''}`}
                disabled={(data.libraryOptions[collectCategory] ?? []).length === 0}
                onClick={() => {
                  setCollectMode('append');
                  const first = data.libraryOptions[collectCategory]?.[0];
                  if (first && !collectTargetId) setCollectTargetId(first.id);
                }}
              >
                追加到已有条目（{(data.libraryOptions[collectCategory] ?? []).length}）
              </button>
            </div>

            {collectMode === 'new' ? (
              <>
                <label className="cw-field">
                  <span>条目名称</span>
                  <input
                    type="text"
                    className="cw-input"
                    maxLength={60}
                    placeholder="例如：星海针织裙 / 傍晚阳台…"
                    value={collectName}
                    onChange={(e) => setCollectName(e.target.value)}
                  />
                </label>
                <label className="cw-field">
                  <span>外观 / 细节描述（可选）</span>
                  <textarea
                    className="cw-textarea"
                    rows={2}
                    maxLength={600}
                    value={collectDesc}
                    onChange={(e) => setCollectDesc(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <label className="cw-field">
                <span>选择已有条目</span>
                <select
                  className="cw-select"
                  value={collectTargetId}
                  onChange={(e) => setCollectTargetId(e.target.value)}
                >
                  {(data.libraryOptions[collectCategory] ?? []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={collectSetCover}
                onChange={(e) => setCollectSetCover(e.target.checked)}
              />
              设为该条目的主封面参考图
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="cw-btn is-sm is-ghost"
                disabled={collecting}
                onClick={() => setCollectTarget(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="cw-btn is-sm is-primary"
                disabled={collecting}
                onClick={() => void handleConfirmCollect()}
              >
                {collecting ? '收录中…' : '确认收录'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 画风快捷包管理弹窗 */}
      {styleModalOpen && data && (
        <StylePresetModal
          presets={data.settings.stylePresets ?? []}
          comfyProbe={comfyProbe}
          saving={saving}
          onCancel={() => setStyleModalOpen(false)}
          onSave={handleSaveStylePresets}
        />
      )}

      {/* 试画工坊：多选分类分页相册参考图弹窗 */}
      {refPickerOpen && data && (
        <GalleryPickerModal
          ctx={ctx}
          title={`从相册挑选附加参考图（当前还可选 ${Math.max(0, MAX_TRIAL_EXTRA_REFS - (extraRefs.length - selectedExtraGalleryIds.length))} 张）`}
          records={data.gallery}
          mode="multi"
          maxSelect={Math.max(0, MAX_TRIAL_EXTRA_REFS - (extraRefs.length - selectedExtraGalleryIds.length))}
          selectedIds={selectedExtraGalleryIds}
          defaultCategory="photo"
          onCancel={() => setRefPickerOpen(false)}
          onConfirm={(ids) => {
            const keepNonGallery = extraRefs.filter((r) => r.kind !== 'gallery');
            const prevByGallery = new Map(extraRefs.filter((r) => r.kind === 'gallery' && r.galleryId).map((r) => [r.galleryId!, r]));
            const budget = Math.max(0, MAX_TRIAL_EXTRA_REFS - keepNonGallery.length);
            const nextGalleryItems: TrialExtraRef[] = ids.slice(0, budget).map((gid) => {
              const existing = prevByGallery.get(gid);
              if (existing) return existing;
              const rec = data.gallery.find((g) => g.id === gid);
              return {
                uid: `gal-${gid}`,
                kind: 'gallery',
                galleryId: gid,
                label: rec?.filename || gid,
                purpose: 'general',
                note: '',
              };
            });
            setExtraRefs([...keepNonGallery, ...nextGalleryItems]);
            setRefPickerOpen(false);
          }}
        />
      )}

      {/* 试画工坊：从自定义参考图库选图弹窗 */}
      {customRefPickerOpen && data && (
        <CustomRefPickerModal
          items={data.customRefs ?? []}
          refImages={refImages}
          ensureRefImage={ensureRefImage}
          alreadySelectedIds={selectedExtraCustomRefIds}
          maxAdd={Math.max(0, MAX_TRIAL_EXTRA_REFS - extraRefs.length)}
          onCancel={() => setCustomRefPickerOpen(false)}
          onConfirm={(picked) => {
            setExtraRefs((prev) => {
              const next = [...prev];
              for (const item of picked) {
                if (next.length >= MAX_TRIAL_EXTRA_REFS) break;
                if (next.some((x) => x.kind === 'ref_library' && x.refId === item.id)) continue;
                next.push({
                  uid: `ref-${item.id}`,
                  kind: 'ref_library',
                  refId: item.id,
                  label: item.title,
                  purpose: item.purpose,
                  note: item.desc || '',
                });
              }
              return next;
            });
            setCustomRefPickerOpen(false);
          }}
        />
      )}

      {/* 历史相册：一键存为自定义参考图弹窗 */}
      {saveAsRefTarget && (
        <SaveGalleryAsRefModal
          ctx={ctx}
          record={saveAsRefTarget}
          thumbUrl={galleryImages[saveAsRefTarget.id]}
          onCancel={() => setSaveAsRefTarget(null)}
          onSaved={(item, nextCustomRefs) => {
            setData((prev) => (prev ? { ...prev, customRefs: nextCustomRefs } : prev));
            setSaveAsRefTarget(null);
            showToast(`已将照片存为自定义参考图「${item.title}」`);
          }}
        />
      )}
    </div>
  );
}
