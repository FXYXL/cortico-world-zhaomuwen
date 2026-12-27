/**
 * 朝暮温-夕拾温 · 工坊模块「衣柜与素材库」。
 * 仅在「配置 → 内置能力」开启内置衣柜与素材库后于侧边栏显示；
 * 服饰衣柜、人物人设、场景与道具四类资产同源存储，直接供给日程穿搭与后续生图工坊。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  Layers,
  MapPin,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shirt,
  Sliders,
  Sparkles,
  Star,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { toErrorMessage } from '../../api/client';
import type {
  StudioChibiPose,
  StudioCustomChibiPose,
  StudioLibraryCategory,
  StudioLibraryEntry,
  StudioLibraryOverviewPayload,
  StudioLoraBinding,
  WardrobeListConfigPayload,
  WardrobeState,
} from '../../api/types';
import { AiStickerModal } from '../../components/AiStickerModal';
import type { ModuleRuntimeProps } from '../../shell/types';

type PendingChibiSet = Record<string, { dataUrl?: string; presetId?: 'cat' | 'whale'; previewUrl: string }>;

function chibiSpritesFor(entry: StudioLibraryEntry | undefined, outfitId: string) {
  return outfitId ? entry?.chibiOutfitSprites?.[outfitId] : entry?.chibiSprites;
}

const CHIBI_POSE_META: ReadonlyArray<{ id: StudioChibiPose; label: string; promptHint: string }> = [
  { id: 'idle', label: '站立 / 待机', promptHint: '开心站立，微微歪头露出温柔笑容，姿态自然可爱' },
  { id: 'sit', label: '坐姿 / 专注', promptHint: '乖巧端正坐姿，手里捧着热饮或小书本，神情柔和专注' },
  { id: 'sleep', label: '睡觉 / 休息', promptHint: '甜甜蜷缩或趴睡熟睡姿态，闭眼安稳浅笑，抱着软软的小抱枕' },
  { id: 'wave', label: '挥手 / 开心', promptHint: '元气单手挥手打招呼，眼神明亮开心，充满迎接感' },
];

const CATEGORY_TABS: ReadonlyArray<{
  id: StudioLibraryCategory;
  label: string;
  hint: string;
  icon: typeof Shirt;
}> = [
  { id: 'characters', label: '人物人设', hint: '角色正面封面、外貌特征、情境穿搭与 LoRA', icon: User },
  { id: 'outfits', label: '服饰衣柜', hint: '服装款式、季节场合与服饰参考图', icon: Shirt },
  { id: 'scenes', label: '场景库', hint: '空间陈设、光线氛围与场景参考图', icon: MapPin },
  { id: 'props', label: '道具库', hint: '常伴物件、饰品与道具参考图', icon: Package },
];

const SEASON_OPTIONS = ['春', '夏', '秋', '冬', '四季'] as const;
const OCCASION_OPTIONS = ['居家', '外出', '睡眠', '工作', '约会', '舞台', '运动'] as const;
const COMMON_LORA_ARCHS = ['all', 'illustrious', 'anima', 'moss', 'krea2', 'qwen'] as const;
const CUSTOM_OPT_SENTINEL = '__cw_custom_opt__';

interface LoraRowDraft {
  arch: string;
  file: string;
  strength: string;
  trigger: string;
}

interface EntryFormDraft {
  isNew: boolean;
  id: string;
  category: StudioLibraryCategory;
  name: string;
  aliasesText: string;
  tagsText: string;
  seasons: string[];
  occasions: string[];
  desc: string;
  persona: string;
  expressions: string;
  defaultOutfit: string;
  outfitByContextText: string;
  loraRows: LoraRowDraft[];
  cover: string;
  images: string[];
}

function formatContextMap(map: Record<string, string>): string {
  return Object.entries(map)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ');
}

function lorasToRows(loras: Record<string, StudioLoraBinding>): LoraRowDraft[] {
  return Object.entries(loras).map(([arch, b]) => ({
    arch,
    file: b.file,
    strength: b.strength !== undefined ? String(b.strength) : '0.8',
    trigger: b.trigger ?? '',
  }));
}

function rowsToLoras(rows: LoraRowDraft[]): Record<string, StudioLoraBinding> {
  const out: Record<string, StudioLoraBinding> = {};
  for (const row of rows) {
    const arch = row.arch.trim().toLowerCase().replace(/[^\w-]/g, '');
    const file = row.file.trim();
    const trigger = row.trigger.trim();
    if (!arch || (!file && !trigger)) continue;
    const strengthNum = Number(row.strength);
    out[arch] = {
      file,
      ...(file && Number.isFinite(strengthNum) ? { strength: strengthNum } : {}),
      ...(trigger ? { trigger } : {}),
    };
  }
  return out;
}

function emptyDraft(category: StudioLibraryCategory): EntryFormDraft {
  return {
    isNew: true,
    id: '',
    category,
    name: '',
    aliasesText: '',
    tagsText: '',
    seasons: [],
    occasions: [],
    desc: '',
    persona: '',
    expressions: '',
    defaultOutfit: '',
    outfitByContextText: '',
    loraRows: [],
    cover: '',
    images: [],
  };
}

function entryToDraft(entry: StudioLibraryEntry): EntryFormDraft {
  return {
    isNew: false,
    id: entry.id,
    category: entry.category,
    name: entry.name,
    aliasesText: entry.aliases.join(', '),
    tagsText: entry.tags.join(', '),
    seasons: [...entry.seasons],
    occasions: [...entry.occasions],
    desc: entry.desc,
    persona: entry.persona,
    expressions: entry.expressions,
    defaultOutfit: entry.defaultOutfit,
    outfitByContextText: formatContextMap(entry.outfitByContext),
    loraRows: lorasToRows(entry.loras),
    cover: entry.cover,
    images: [...entry.images],
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取本地图片失败'));
    reader.readAsDataURL(file);
  });
}

function formatTimeShort(ts: number): string {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return '';
  }
}

export function WardrobeView({ ctx, dashboard, petDisplayName, refreshDashboard }: ModuleRuntimeProps) {
  const [data, setData] = useState<StudioLibraryOverviewPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [notice, setNotice] = useState<string>('');

  const [activeCat, setActiveCat] = useState<StudioLibraryCategory>('characters');
  const [searchText, setSearchText] = useState<string>('');
  const [seasonFilter, setSeasonFilter] = useState<string>('');
  const [listCfgOpen, setListCfgOpen] = useState<boolean>(false);
  const [listCfgDraft, setListCfgDraft] = useState<WardrobeListConfigPayload>({
    includeTags: true,
    includeSeasonsOccasions: true,
    includeDesc: false,
    limit: 20,
  });
  const [savingListCfg, setSavingListCfg] = useState<boolean>(false);

  const [editing, setEditing] = useState<EntryFormDraft | null>(null);
  const [pendingUploads, setPendingUploads] = useState<Array<{ dataUrl: string; filename: string }>>([]);
  const [loraSectionOpen, setLoraSectionOpen] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);

  const [wearInput, setWearInput] = useState<string>('');
  const [wearCustomMode, setWearCustomMode] = useState<boolean>(false);
  const [defaultOutfitCustomMode, setDefaultOutfitCustomMode] = useState<boolean>(false);
  const [customLoraArchRows, setCustomLoraArchRows] = useState<Record<number, boolean>>({});
  const [customLoraFileRows, setCustomLoraFileRows] = useState<Record<number, boolean>>({});
  const [comfyLoraChoices, setComfyLoraChoices] = useState<string[]>([]);
  const [probingLoras, setProbingLoras] = useState<boolean>(false);
  const [comfyLoraHint, setComfyLoraHint] = useState<string>('');
  const [customOccasionInput, setCustomOccasionInput] = useState<string>('');
  const [wearSituation, setWearSituation] = useState<string>('');
  const [wearingBusy, setWearingBusy] = useState<boolean>(false);

  const [lightboxUrl, setLightboxUrl] = useState<string>('');
  const [imageCache, setImageCache] = useState<Record<string, string>>({});
  const inflightRef = useRef<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  /** 人物人设卡：2D 房间透明 Q 版贴纸缓存、常驻 Q 版三视图参考、新建暂存与 AI 现画弹窗状态 */
  const [chibiCache, setChibiCache] = useState<Record<string, string>>({});
  const [chibiRefCache, setChibiRefCache] = useState<Record<string, string>>({});
  const [chibiOutfitId, setChibiOutfitId] = useState('');
  const [pendingChibi, setPendingChibi] = useState<Record<string, PendingChibiSet>>({});
  const [pendingCustomPoses, setPendingCustomPoses] = useState<StudioCustomChibiPose[]>([]);
  const [pendingChibiRef, setPendingChibiRef] = useState<string>('');
  const [newPoseOpen, setNewPoseOpen] = useState<boolean>(false);
  const [editingPoseId, setEditingPoseId] = useState('');
  const [newPoseLabel, setNewPoseLabel] = useState<string>('');
  const [newPoseKeywords, setNewPoseKeywords] = useState<string>('');
  const [newPosePrompt, setNewPosePrompt] = useState<string>('');
  const [addingPose, setAddingPose] = useState<boolean>(false);
  const [chibiBusyPose, setChibiBusyPose] = useState<string>('');
  const [chibiRefBusy, setChibiRefBusy] = useState<boolean>(false);
  const [settingActiveCharId, setSettingActiveCharId] = useState<string>('');
  const [aiChibiModal, setAiChibiModal] = useState<{
    entryId: string;
    isNew: boolean;
    characterName: string;
    outfitId: string;
    outfitName?: string;
    pose: StudioChibiPose;
    poseLabel: string;
    promptHint: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await ctx.invoke<StudioLibraryOverviewPayload>('studio_library_overview');
      if (ctx.signal.aborted) return;
      setData(res);
      if (res.listConfig) setListCfgDraft(res.listConfig);
    } catch (err) {
      if (!ctx.signal.aborted) setError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted) setLoading(false);
    }
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadChibiForEntry = useCallback(async (entryId: string, poses: StudioChibiPose[], outfitId: string) => {
    for (const pose of poses) {
      const key = `${entryId}:${outfitId}:${pose}`;
      try {
        const res = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_chibi_image', [entryId, pose, outfitId]);
        if (!ctx.signal.aborted && res?.ok && res.dataUrl) {
          setChibiCache((prev) => ({ ...prev, [key]: res.dataUrl! }));
        }
      } catch {
        // 忽略
      }
    }
  }, [ctx]);

  const loadChibiRefForEntry = useCallback(async (entryId: string) => {
    try {
      const res = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_chibi_ref_image', [entryId]);
      if (!ctx.signal.aborted && res?.ok && res.dataUrl) {
        setChibiRefCache((prev) => ({ ...prev, [entryId]: res.dataUrl! }));
      }
    } catch {
      // 忽略
    }
  }, [ctx]);

  useEffect(() => {
    if (!editing || editing.isNew || editing.category !== 'characters' || !editing.id || !data) return;
    const entry = data.byCategory.characters.find((e) => e.id === editing.id);
    const poses = Object.keys(chibiSpritesFor(entry, chibiOutfitId) ?? {});
    if (poses.length > 0) {
      void loadChibiForEntry(editing.id, poses, chibiOutfitId);
    }
    if (entry?.chibiRef && !chibiRefCache[editing.id]) {
      void loadChibiRefForEntry(editing.id);
    }
  }, [editing?.id, editing?.isNew, editing?.category, data, chibiOutfitId, loadChibiForEntry, loadChibiRefForEntry, chibiRefCache]);

  const handleSaveChibiRef = async (entryId: string, dataUrl: string) => {
    setChibiRefBusy(true);
    setError('');
    try {
      const res = await ctx.invoke<{
        byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
        problems: string[];
      }>('studio_chibi_ref_save', [{ id: entryId, dataUrl }]);
      setData((prev) => (prev ? { ...prev, byCategory: res.byCategory, problems: res.problems } : prev));
      setChibiRefCache((prev) => ({ ...prev, [entryId]: dataUrl }));
      showToast('已保存常驻 Q 版三视图参考图');
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setChibiRefBusy(false);
    }
  };

  const handleRemoveChibiRef = async (entryId: string) => {
    setChibiRefBusy(true);
    setError('');
    try {
      const res = await ctx.invoke<{
        byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
        problems: string[];
      }>('studio_chibi_ref_remove', [entryId]);
      setData((prev) => (prev ? { ...prev, byCategory: res.byCategory, problems: res.problems } : prev));
      setChibiRefCache((prev) => {
        const next = { ...prev };
        delete next[entryId];
        return next;
      });
      showToast('已清除常驻 Q 版参考图');
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setChibiRefBusy(false);
    }
  };

  const handleSaveChibi = async (
    entryId: string,
    pose: StudioChibiPose,
    payload: { dataUrl?: string; presetId?: 'cat' | 'whale' },
    outfitId = chibiOutfitId,
  ) => {
    setChibiBusyPose(pose);
    setError('');
    try {
      const res = await ctx.invoke<{
        byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
        problems: string[];
      }>('studio_chibi_save', [{ id: entryId, pose, outfitId, ...payload }]);
      setData((prev) => (prev ? { ...prev, byCategory: res.byCategory, problems: res.problems } : prev));
      setNotice(`已更新 Q 版贴纸（${CHIBI_POSE_META.find((m) => m.id === pose)?.label ?? pose}）`);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setChibiBusyPose('');
    }
  };

  const handleRemoveChibi = async (entryId: string, pose: StudioChibiPose) => {
    setChibiBusyPose(pose);
    setError('');
    try {
      const res = await ctx.invoke<{
        byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
        problems: string[];
      }>('studio_chibi_remove', [entryId, pose, chibiOutfitId]);
      setData((prev) => (prev ? { ...prev, byCategory: res.byCategory, problems: res.problems } : prev));
      setChibiCache((prev) => {
        const next = { ...prev };
        delete next[`${entryId}:${chibiOutfitId}:${pose}`];
        return next;
      });
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setChibiBusyPose('');
    }
  };

  const ensureImageLoaded = useCallback(
    async (category: StudioLibraryCategory, id: string, filename: string) => {
      if (!id || !filename) return;
      const cacheKey = `${category}:${id}:${filename}`;
      if (imageCache[cacheKey] || inflightRef.current.has(cacheKey)) return;
      inflightRef.current.add(cacheKey);
      try {
        const res = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_library_image', [category, id, filename]);
        if (ctx.signal.aborted) return;
        if (res?.ok && res.dataUrl) {
          setImageCache((prev) => ({ ...prev, [cacheKey]: res.dataUrl! }));
        }
      } catch {
        // 单张缩略图读取失败静默回退占位图标
      } finally {
        inflightRef.current.delete(cacheKey);
      }
    },
    [ctx, imageCache],
  );

  // 自动按需加载当前分类条目的封面图与此刻穿着服饰封面图
  useEffect(() => {
    if (!data) return;
    const list = data.byCategory[activeCat] ?? [];
    for (const item of list) {
      if (item.cover) {
        void ensureImageLoaded(item.category, item.id, item.cover);
      }
    }
    const curId = data.wardrobe.currentOutfitId;
    if (curId) {
      const hit = data.byCategory.outfits.find((o) => o.id === curId);
      if (hit?.cover) {
        void ensureImageLoaded('outfits', hit.id, hit.cover);
      }
    }
  }, [data, activeCat, ensureImageLoaded]);

  // 编辑条目时加载该条目的全部参考图
  useEffect(() => {
    if (!editing || editing.isNew || !editing.id) return;
    for (const img of editing.images) {
      void ensureImageLoaded(editing.category, editing.id, img);
    }
  }, [editing, ensureImageLoaded]);

  const filteredEntries = useMemo(() => {
    const list = data?.byCategory[activeCat] ?? [];
    const q = searchText.trim().toLowerCase();
    return list.filter((it) => {
      if (activeCat === 'outfits' && seasonFilter && !it.seasons.some((s) => s.includes(seasonFilter))) {
        return false;
      }
      if (!q) return true;
      const haystack = [it.name, it.id, ...it.aliases, ...it.tags, ...it.occasions, it.desc].join(' ').toLowerCase();
      return haystack.includes(q);
    });
  }, [data, activeCat, searchText, seasonFilter]);

  const currentWearingEntry = useMemo(() => {
    if (!data?.wardrobe.currentOutfitId) return null;
    return data.byCategory.outfits.find((o) => o.id === data.wardrobe.currentOutfitId) ?? null;
  }, [data]);

  const currentWearingThumb = currentWearingEntry?.cover
    ? imageCache[`outfits:${currentWearingEntry.id}:${currentWearingEntry.cover}`]
    : '';

  const toastTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setNotice(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setNotice((cur) => (cur === msg ? '' : cur));
    }, 3200);
  };

  useEffect(() => () => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
  }, []);

  const handleSaveListConfig = async () => {
    setSavingListCfg(true);
    setError('');
    try {
      const res = await ctx.invoke<{ listConfig: WardrobeListConfigPayload }>('studio_wardrobe_config_save', [listCfgDraft]);
      setListCfgDraft(res.listConfig);
      setData((prev) => (prev ? { ...prev, listConfig: res.listConfig } : prev));
      showToast('已保存模型查衣柜返回配置（热生效）');
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSavingListCfg(false);
    }
  };

  const listPreviewLine = useMemo(() => {
    const sample = data?.byCategory.outfits[0];
    const name = sample?.name || '星蓝日常裙';
    const seasons = sample?.seasons.length ? sample.seasons : ['春', '秋'];
    const occasions = sample?.occasions.length ? sample.occasions : ['外出', '约会'];
    const tags = sample?.tags.length ? sample.tags : ['蓝紫层叠短裙', '白色褶边袖', '四角星挂饰'];
    const desc = sample?.desc || '蓝紫色层叠连衣裙，配白色褶边袖与虹彩四角星挂饰。';
    const meta: string[] = [];
    if (listCfgDraft.includeSeasonsOccasions) {
      if (seasons.length) meta.push(`季节:${seasons.join('/')}`);
      if (occasions.length) meta.push(`场合:${occasions.join('/')}`);
    }
    if (listCfgDraft.includeTags && tags.length) {
      meta.push(`标签:${tags.slice(0, 6).join('/')}`);
    }
    const descPart = listCfgDraft.includeDesc ? ` — ${desc.slice(0, 60)}${desc.length > 60 ? '…' : ''}` : '';
    return `- ${name}${meta.length ? `（${meta.join(' · ')}）` : ''}${descPart}`;
  }, [data, listCfgDraft]);

  const handleWear = async (outfitName: string, situation?: string) => {
    const target = outfitName.trim();
    if (!target) return;
    setWearingBusy(true);
    setError('');
    try {
      const res = await ctx.invoke<{ wardrobe: WardrobeState }>('studio_wardrobe_wear', [
        { outfit: target, situation: situation?.trim() || undefined },
      ]);
      setData((prev) => (prev ? { ...prev, wardrobe: res.wardrobe } : prev));
      setWearInput('');
      showToast(`已为${petDisplayName}换上「${res.wardrobe.currentOutfit}」`);
      void refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setWearingBusy(false);
    }
  };

  const handleSetActiveCharacter = async (entry: StudioLibraryEntry) => {
    setSettingActiveCharId(entry.id);
    setError('');
    try {
      const res = await ctx.invoke<{ wardrobe: WardrobeState }>('studio_wardrobe_set_active_character', [entry.id]);
      setData((prev) => (prev ? { ...prev, wardrobe: res.wardrobe } : prev));
      showToast(`已将「${entry.name}」设为当前主角色（小房间与试画工坊将默认跟随）`);
      void refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSettingActiveCharId('');
    }
  };

  const stageChibi = (outfitId: string, sprites: PendingChibiSet) => {
    setPendingChibi((prev) => ({ ...prev, [outfitId]: { ...prev[outfitId], ...sprites } }));
  };

  const handleStagePendingPreset = async (presetId: 'cat' | 'whale') => {
    setChibiBusyPose('batch');
    setError('');
    try {
      const next: PendingChibiSet = {};
      for (const pose of ['idle', 'sit', 'sleep'] as StudioChibiPose[]) {
        const res = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('room_preset_sprite', [presetId, pose]);
        if (res?.ok && res.dataUrl) {
          next[pose] = { presetId, previewUrl: res.dataUrl };
        }
      }
      stageChibi(chibiOutfitId, next);
      showToast(`已暂存${presetId === 'cat' ? '猫猫' : '小鲸鱼'} Q 版预设，保存人物卡后生效`);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setChibiBusyPose('');
    }
  };

  const openPoseForm = (pose?: StudioCustomChibiPose) => {
    setEditingPoseId(pose?.id ?? '');
    setNewPoseLabel(pose?.label ?? '');
    setNewPoseKeywords(pose?.keywords?.join('、') ?? '');
    setNewPosePrompt(pose?.promptHint ?? '');
    setNewPoseOpen(true);
  };

  const handleSaveCustomPose = async () => {
    if (!editing || editing.category !== 'characters') return;
    const label = newPoseLabel.trim();
    if (!label) {
      setError('请先填写自定义姿势名称（例如：打游戏、看书、泡咖啡）');
      return;
    }
    const keywords = newPoseKeywords
      .split(/[,，、;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const promptHint = newPosePrompt.trim() || `${label}，可爱自然 Q 版动作`;
    setError('');

    if (editing.isNew) {
      const id = editingPoseId || `pose-${Date.now().toString(36).slice(-5)}`;
      const pose = { id, label, promptHint, keywords };
      setPendingCustomPoses((prev) => editingPoseId ? prev.map((p) => p.id === id ? pose : p) : [...prev, pose]);
      setNewPoseOpen(false);
      showToast(`已暂存自定义姿势「${label}」，可先上传或 AI 现画，保存人物卡后生效`);
      return;
    }

    setAddingPose(true);
    try {
      const res = await ctx.invoke<{
        pose: StudioCustomChibiPose;
        byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
        problems: string[];
      }>('studio_chibi_pose_upsert', [{
        id: editing.id,
        poseId: editingPoseId || undefined,
        label,
        promptHint,
        keywords,
      }]);
      setData((prev) => (prev ? { ...prev, byCategory: res.byCategory, problems: res.problems } : prev));
      setNewPoseOpen(false);
      showToast(`已${editingPoseId ? '更新' : '添加'}自定义姿势「${res.pose.label}」`);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setAddingPose(false);
    }
  };

  const handleDeleteCustomPose = async (poseId: string, label: string) => {
    if (!editing) return;
    const body = `删除「${label}」会同时清除通用及所有穿搭下的该姿势贴纸。确认删除吗？`;
    const ok = ctx.ui?.confirm
      ? await ctx.ui.confirm({ title: '删除自定义姿势', body, danger: true })
      : window.confirm(body);
    if (!ok) return;
    if (editingPoseId === poseId) setNewPoseOpen(false);
    if (editing.isNew) {
      setPendingCustomPoses((prev) => prev.filter((p) => p.id !== poseId));
      setPendingChibi((prev) => {
        const next: Record<string, PendingChibiSet> = {};
        for (const [outfitId, sprites] of Object.entries(prev)) {
          next[outfitId] = { ...sprites };
          delete next[outfitId][poseId];
        }
        return next;
      });
      return;
    }
    setChibiBusyPose(poseId);
    setError('');
    try {
      const res = await ctx.invoke<{
        byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
        problems: string[];
      }>('studio_chibi_pose_remove', [editing.id, poseId]);
      setData((prev) => (prev ? { ...prev, byCategory: res.byCategory, problems: res.problems } : prev));
      setChibiCache((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(next)) {
          if (key.startsWith(`${editing.id}:`) && key.endsWith(`:${poseId}`)) delete next[key];
        }
        return next;
      });
      showToast(`已删除自定义姿势「${label}」`);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setChibiBusyPose('');
    }
  };

  const openNew = () => {
    setChibiOutfitId('');
    setEditing(emptyDraft(activeCat));
    setPendingUploads([]);
    setPendingChibi({});
    setPendingCustomPoses([]);
    setPendingChibiRef('');
    setNewPoseOpen(false);
    setLoraSectionOpen(false);
    setDefaultOutfitCustomMode(false);
    setCustomLoraArchRows({});
    setError('');
  };

  const openEdit = (entry: StudioLibraryEntry) => {
    setChibiOutfitId('');
    setEditing(entryToDraft(entry));
    setPendingUploads([]);
    setPendingChibi({});
    setPendingCustomPoses([]);
    setPendingChibiRef('');
    setNewPoseOpen(false);
    setLoraSectionOpen(Object.keys(entry.loras).length > 0);
    setCustomLoraArchRows({});
    setCustomLoraFileRows({});
    setDefaultOutfitCustomMode(false);
    setCustomLoraArchRows({});
    setError('');
  };

  const handleSaveEntry = async () => {
    if (!editing) return;
    if (!editing.name.trim()) {
      setError('请先填写条目名称');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await ctx.invoke<{
        entry: StudioLibraryEntry;
        byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
        problems: string[];
      }>('studio_entry_save', [
        {
          category: editing.category,
          id: editing.isNew ? undefined : editing.id,
          name: editing.name.trim(),
          aliases: editing.aliasesText,
          tags: editing.tagsText,
          seasons: editing.seasons,
          occasions: editing.occasions,
          desc: editing.desc,
          persona: editing.persona,
          expressions: editing.expressions,
          defaultOutfit: editing.defaultOutfit,
          outfitByContext: editing.outfitByContextText,
          loras: rowsToLoras(editing.loraRows),
          cover: editing.cover || undefined,
        },
      ]);

      let latestEntry = res.entry;
      let latestByCat = res.byCategory;
      let latestProblems = res.problems;

      // 新建条目若预选了参考图，保存后顺次上传并把第一张设为封面
      if (pendingUploads.length > 0) {
        for (let i = 0; i < pendingUploads.length; i += 1) {
          const item = pendingUploads[i];
          const up = await ctx.invoke<{
            entry: StudioLibraryEntry;
            byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
            problems: string[];
          }>('studio_entry_upload_image', [
            latestEntry.category,
            latestEntry.id,
            { dataUrl: item.dataUrl, filename: item.filename, setAsCover: i === 0 && latestEntry.images.length === 0 },
          ]);
          latestEntry = up.entry;
          latestByCat = up.byCategory;
          latestProblems = up.problems;
        }
        setPendingUploads([]);
      }

      // 新建人物卡若预选了常驻 Q 版三视图参考图，保存后一并落盘
      if (latestEntry.category === 'characters' && pendingChibiRef) {
        const savedRef = await ctx.invoke<{
          entry: StudioLibraryEntry;
          byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
          problems: string[];
        }>('studio_chibi_ref_save', [{ id: latestEntry.id, dataUrl: pendingChibiRef }]);
        latestEntry = savedRef.entry;
        latestByCat = savedRef.byCategory;
        latestProblems = savedRef.problems;
        setChibiRefCache((prev) => ({ ...prev, [latestEntry.id]: pendingChibiRef }));
        setPendingChibiRef('');
      }

      // 新建人物卡若添加了自定义 Q 版姿态，先写入姿态定义再落盘贴纸
      if (latestEntry.category === 'characters' && pendingCustomPoses.length > 0) {
        for (const p of pendingCustomPoses) {
          const savedPose = await ctx.invoke<{
            entry: StudioLibraryEntry;
            byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
            problems: string[];
          }>('studio_chibi_pose_upsert', [{
            id: latestEntry.id,
            poseId: p.id,
            label: p.label,
            promptHint: p.promptHint,
            keywords: p.keywords,
          }]);
          latestEntry = savedPose.entry;
          latestByCat = savedPose.byCategory;
          latestProblems = savedPose.problems;
        }
        setPendingCustomPoses([]);
      }

      // 新建人物卡若预选了 Q 版贴纸，保存后自动落盘
      if (latestEntry.category === 'characters' && Object.keys(pendingChibi).length > 0) {
        for (const [outfitId, sprites] of Object.entries(pendingChibi)) {
          for (const [pose, item] of Object.entries(sprites)) {
            const savedChibi = await ctx.invoke<{
              entry: StudioLibraryEntry;
              byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
              problems: string[];
            }>('studio_chibi_save', [{
              id: latestEntry.id,
              outfitId,
              pose,
              ...(item.presetId ? { presetId: item.presetId } : { dataUrl: item.dataUrl }),
            }]);
            latestEntry = savedChibi.entry;
            latestByCat = savedChibi.byCategory;
            latestProblems = savedChibi.problems;
          }
        }
        setPendingChibi({});
      }

      setData((prev) => (prev ? { ...prev, byCategory: latestByCat, problems: latestProblems } : prev));
      setEditing(entryToDraft(latestEntry));
      showToast(`已保存「${latestEntry.name}」`);
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || !editing) return;
    const picked = Array.from(files).slice(0, 8);
    setUploading(true);
    setError('');
    try {
      if (editing.isNew) {
        const nextPending: Array<{ dataUrl: string; filename: string }> = [];
        for (const f of picked) {
          const dataUrl = await readFileAsDataUrl(f);
          nextPending.push({ dataUrl, filename: f.name });
        }
        setPendingUploads((prev) => [...prev, ...nextPending].slice(0, 8));
        showToast(`已暂存 ${nextPending.length} 张参考图，点击保存条目后写入本地库`);
        return;
      }

      let latestEntry: StudioLibraryEntry | null = null;
      let latestByCat: Record<StudioLibraryCategory, StudioLibraryEntry[]> | null = null;
      let latestProblems: string[] = [];
      for (let i = 0; i < picked.length; i += 1) {
        const f = picked[i];
        const dataUrl = await readFileAsDataUrl(f);
        const up = await ctx.invoke<{
          entry: StudioLibraryEntry;
          filename: string;
          byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
          problems: string[];
        }>('studio_entry_upload_image', [
          editing.category,
          editing.id,
          { dataUrl, filename: f.name, setAsCover: i === 0 && editing.images.length === 0 },
        ]);
        latestEntry = up.entry;
        latestByCat = up.byCategory;
        latestProblems = up.problems;
        setImageCache((prev) => ({
          ...prev,
          [`${up.entry.category}:${up.entry.id}:${up.filename}`]: dataUrl,
        }));
      }
      if (latestEntry && latestByCat) {
        setData((prev) => (prev ? { ...prev, byCategory: latestByCat!, problems: latestProblems } : prev));
        setEditing(entryToDraft(latestEntry));
        showToast(`已上传 ${picked.length} 张参考图`);
      }
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSetCover = async (filename: string) => {
    if (!editing || editing.isNew) return;
    try {
      const res = await ctx.invoke<{
        entry: StudioLibraryEntry;
        byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
        problems: string[];
      }>('studio_entry_set_cover', [editing.category, editing.id, filename]);
      setData((prev) => (prev ? { ...prev, byCategory: res.byCategory, problems: res.problems } : prev));
      setEditing(entryToDraft(res.entry));
      showToast(`已将「${filename}」设为封面参考图`);
    } catch (err) {
      setError(toErrorMessage(err));
    }
  };

  const handleRemoveImage = async (filename: string) => {
    if (!editing || editing.isNew) return;
    try {
      const res = await ctx.invoke<{
        entry: StudioLibraryEntry;
        byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
        problems: string[];
      }>('studio_entry_remove_image', [editing.category, editing.id, filename]);
      setData((prev) => (prev ? { ...prev, byCategory: res.byCategory, problems: res.problems } : prev));
      setEditing(entryToDraft(res.entry));
      showToast(`已移除图片「${filename}」`);
    } catch (err) {
      setError(toErrorMessage(err));
    }
  };

  const handleDeleteEntry = async () => {
    if (!editing || editing.isNew) return;
    const ok = ctx.ui?.confirm
      ? await ctx.ui.confirm({
          title: `移入回收站：${editing.name}`,
          body: '条目会安全移到素材库 .trash 目录，不会永久删除。确认移除吗？',
          danger: true,
        })
      : window.confirm(`确认将「${editing.name}」移入回收站吗？`);
    if (!ok) return;
    try {
      const res = await ctx.invoke<{
        removed: boolean;
        byCategory: Record<StudioLibraryCategory, StudioLibraryEntry[]>;
        problems: string[];
      }>('studio_entry_delete', [editing.category, editing.id]);
      setData((prev) => (prev ? { ...prev, byCategory: res.byCategory, problems: res.problems } : prev));
      setEditing(null);
      showToast(`已将「${editing.name}」移入回收站`);
    } catch (err) {
      setError(toErrorMessage(err));
    }
  };

  const toggleDraftToken = (field: 'seasons' | 'occasions', token: string) => {
    setEditing((prev) => {
      if (!prev) return prev;
      const cur = prev[field];
      const next = cur.includes(token) ? cur.filter((x) => x !== token) : [...cur, token];
      return { ...prev, [field]: next };
    });
  };

  const outfitNames = useMemo(
    () => (data?.byCategory.outfits ?? []).map((o) => o.name),
    [data],
  );

  const allOccasionOptions = useMemo(() => {
    const out: string[] = [...OCCASION_OPTIONS];
    const seen = new Set<string>(out);
    for (const o of data?.byCategory.outfits ?? []) {
      for (const occ of o.occasions) {
        const clean = occ.trim();
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          out.push(clean);
        }
      }
    }
    for (const occ of editing?.occasions ?? []) {
      const clean = occ.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
    return out;
  }, [data, editing?.occasions]);

  const addCustomOccasions = () => {
    const tokens = customOccasionInput
      .split(/[,，、\s]+/)
      .map((s) => s.trim().slice(0, 20))
      .filter(Boolean);
    if (tokens.length === 0) return;
    setEditing((prev) => {
      if (!prev) return prev;
      const merged = [...prev.occasions];
      for (const t of tokens) {
        if (!merged.includes(t)) merged.push(t);
      }
      return { ...prev, occasions: merged };
    });
    setCustomOccasionInput('');
  };

  return (
    <div className="cw-stack">
      {/* 顶部此刻穿搭橱窗卡 */}
      <section className="cw-card cw-studio-hero">
        <div
          className="cw-studio-hero-thumb"
          onClick={() => {
            if (currentWearingThumb) setLightboxUrl(currentWearingThumb);
          }}
          title={currentWearingThumb ? '点击查看大图' : '当前穿搭暂无参考图'}
        >
          {currentWearingThumb ? <img src={currentWearingThumb} alt={data?.wardrobe.currentOutfit || '当前穿搭'} /> : <Shirt size={28} />}
        </div>

        <div className="cw-stack-sm" style={{ gap: 6, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="cw-pill tone-accent">
              <Sparkles size={11} /> {petDisplayName}此刻穿搭
            </span>
            <b style={{ fontSize: 16 }}>
              {data?.wardrobe.currentOutfit || '尚未设定当前穿搭'}
            </b>
            {data?.wardrobe.situation && <span className="cw-tag">{data.wardrobe.situation}</span>}
            {data?.wardrobe.changedAt ? (
              <span className="cw-time">更新于 {formatTimeShort(data.wardrobe.changedAt)}</span>
            ) : null}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--cw-ink-3)' }}>
            衣柜服饰与人物/场景/道具参考图同源存储在本地素材库中；日程规划与生图工坊都会直接读取这里的正名与封面图。
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 2 }}>
            {outfitNames.length === 0 || wearCustomMode ? (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <input
                  type="text"
                  className="cw-input"
                  style={{ width: 200 }}
                  placeholder="手填穿搭名称"
                  value={wearInput}
                  onChange={(e) => setWearInput(e.target.value)}
                />
                {outfitNames.length > 0 && (
                  <button
                    type="button"
                    className="cw-btn is-ghost is-sm"
                    style={{ padding: '4px 7px', fontSize: 11.5 }}
                    title="切回从衣柜下拉选择"
                    onClick={() => {
                      setWearCustomMode(false);
                      if (!outfitNames.includes(wearInput)) setWearInput('');
                    }}
                  >
                    选衣柜
                  </button>
                )}
              </div>
            ) : (
              <select
                className="cw-input"
                style={{ width: 220 }}
                value={outfitNames.includes(wearInput) ? wearInput : ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === CUSTOM_OPT_SENTINEL) {
                    setWearCustomMode(true);
                    setWearInput('');
                    return;
                  }
                  setWearInput(val);
                }}
              >
                <option value="">-- 选择衣柜服饰换装 --</option>
                {outfitNames.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
                <option value={CUSTOM_OPT_SENTINEL}>✎ 手动输入临时穿搭…</option>
              </select>
            )}
            <input
              type="text"
              className="cw-input"
              style={{ maxWidth: 145 }}
              placeholder="情境（可选，如 居家）"
              value={wearSituation}
              onChange={(e) => setWearSituation(e.target.value)}
            />
            <button
              type="button"
              className="cw-btn is-primary is-sm"
              disabled={wearingBusy || !wearInput.trim()}
              onClick={() => void handleWear(wearInput, wearSituation)}
            >
              <Check size={13} /> 立即换装
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, flexDirection: 'column', alignItems: 'flex-end' }}>
          <button type="button" className="cw-btn is-sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={13} /> 刷新
          </button>
          <button type="button" className="cw-btn is-primary is-sm" onClick={openNew}>
            <Plus size={13} /> 新增条目
          </button>
        </div>
      </section>

      {error && (
        <div
          className="cw-card"
          style={{
            padding: '10px 14px',
            borderColor: 'var(--cw-rose)',
            color: 'var(--cw-rose)',
            fontSize: 12.5,
          }}
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          className="cw-card"
          style={{
            padding: '9px 14px',
            borderColor: 'var(--cw-accent)',
            color: 'var(--cw-ink)',
            fontSize: 12.5,
          }}
        >
          {notice}
        </div>
      )}

      {/* 模型查衣柜返回内容配置（可折叠，防塞爆上下文） */}
      <section className="cw-card cw-stack-sm" style={{ gap: listCfgOpen ? 10 : 0 }}>
        <div
          className="cw-card-head"
          style={{ marginBottom: 0, cursor: 'pointer', userSelect: 'none' }}
          onClick={() => setListCfgOpen((v) => !v)}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
            {listCfgOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <Sliders size={13} />
            {petDisplayName}调用衣柜列表时的返回字段配置
          </span>
          <span className="cw-time">
            {[
              listCfgDraft.includeTags ? '含自定义标签' : '',
              listCfgDraft.includeSeasonsOccasions ? '含季节场合' : '',
              listCfgDraft.includeDesc ? '含描述预览' : '不含长描述',
              `上限 ${listCfgDraft.limit} 条`,
            ].filter(Boolean).join(' · ')}
          </span>
        </div>

        {listCfgOpen && (
          <div className="cw-stack-sm" style={{ gap: 10, paddingTop: 4 }}>
            <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>
              图片与 LoRA 绝不塞进对话上下文；单条详情由{petDisplayName}按需调 <code>companion_wardrobe(action="get")</code> 精准读取。下面控制 <code>list</code> 目录返回哪些精简字段：
            </div>

            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={listCfgDraft.includeTags}
                  onChange={(e) => setListCfgDraft((prev) => ({ ...prev, includeTags: e.target.checked }))}
                />
                <span>带自定义标签（推荐：用来简写服装大体样子）</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={listCfgDraft.includeSeasonsOccasions}
                  onChange={(e) => setListCfgDraft((prev) => ({ ...prev, includeSeasonsOccasions: e.target.checked }))}
                />
                <span>带季节与场合</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={listCfgDraft.includeDesc}
                  onChange={(e) => setListCfgDraft((prev) => ({ ...prev, includeDesc: e.target.checked }))}
                />
                <span>带外观描述预览（前 60 字）</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                <span>单次上限</span>
                <input
                  type="number"
                  className="cw-input"
                  style={{ width: 68 }}
                  min={5}
                  max={50}
                  value={listCfgDraft.limit}
                  onChange={(e) => setListCfgDraft((prev) => ({ ...prev, limit: Math.max(5, Math.min(50, Number(e.target.value) || 20)) }))}
                />
                <span>条</span>
              </label>
              <button
                type="button"
                className="cw-btn is-primary is-sm"
                disabled={savingListCfg}
                onClick={() => void handleSaveListConfig()}
              >
                <Save size={12} /> {savingListCfg ? '保存中…' : '保存配置'}
              </button>
            </div>

            <div
              style={{
                fontSize: 12,
                padding: '8px 10px',
                borderRadius: 'var(--cw-radius-sm)',
                background: 'var(--cw-surface-muted)',
                border: '1px solid var(--cw-border)',
                color: 'var(--cw-ink-2)',
              }}
            >
              <div style={{ color: 'var(--cw-ink-3)', marginBottom: 3 }}>实时效果预览（{petDisplayName}调用 list 时看到的单行格式）：</div>
              <code style={{ wordBreak: 'break-all' }}>{listPreviewLine}</code>
            </div>
          </div>
        )}
      </section>

      {/* 分类标签栏 + 搜索与筛选 */}
      <section className="cw-card cw-stack-sm" style={{ gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div className="cw-chips">
            {CATEGORY_TABS.map((tab) => {
              const Icon = tab.icon;
              const count = data?.byCategory[tab.id]?.length ?? 0;
              const active = activeCat === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`cw-chip${active ? ' is-active' : ''}`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  onClick={() => {
                    setActiveCat(tab.id);
                    setSeasonFilter('');
                  }}
                >
                  <Icon size={13} />
                  <span>{tab.label}</span>
                  <span className="cw-time" style={{ opacity: 0.85 }}>{count}</span>
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
              <Search size={13} style={{ position: 'absolute', left: 9, color: 'var(--cw-ink-3)' }} />
              <input
                type="text"
                className="cw-input"
                style={{ paddingLeft: 28, width: 200 }}
                placeholder="搜名称、别名或标签…"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </div>
            <button type="button" className="cw-btn is-sm" onClick={openNew}>
              <Plus size={13} /> 新建{CATEGORY_TABS.find((t) => t.id === activeCat)?.label}
            </button>
          </div>
        </div>

        {activeCat === 'outfits' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>季节筛选：</span>
            <button
              type="button"
              className={`cw-chip${!seasonFilter ? ' is-active' : ''}`}
              style={{ padding: '2px 9px', fontSize: 11.5 }}
              onClick={() => setSeasonFilter('')}
            >
              全部
            </button>
            {SEASON_OPTIONS.map((s) => (
              <button
                key={s}
                type="button"
                className={`cw-chip${seasonFilter === s ? ' is-active' : ''}`}
                style={{ padding: '2px 9px', fontSize: 11.5 }}
                onClick={() => setSeasonFilter(seasonFilter === s ? '' : s)}
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 新建 / 编辑抽屉卡片 */}
      {editing && (
        <section className="cw-card cw-stack-sm" style={{ borderColor: 'var(--cw-accent)', gap: 12 }}>
          <div className="cw-card-head" style={{ marginBottom: 0 }}>
            <h3 className="cw-card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Pencil size={14} />
              {editing.isNew ? '新增' : '编辑'}
              {CATEGORY_TABS.find((t) => t.id === editing.category)?.label}
              {!editing.isNew && <span className="cw-tag">{editing.id}</span>}
            </h3>
            <button type="button" className="cw-btn is-ghost is-sm" onClick={() => setEditing(null)}>
              <X size={14} /> 收起
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>名称（正名） *</span>
              <input
                type="text"
                className="cw-input"
                placeholder={editing.category === 'outfits' ? '如：星蓝居家毛衣' : editing.category === 'characters' ? '如：Gemini猫猫' : '填写正名'}
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              />
            </label>
            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>别名（逗号分隔）</span>
              <input
                type="text"
                className="cw-input"
                placeholder="如：常服, 居家服"
                value={editing.aliasesText}
                onChange={(e) => setEditing({ ...editing, aliasesText: e.target.value })}
              />
            </label>
            <label className="cw-stack-sm" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>自定义标签（逗号分隔，可写大体样子方便挑选）</span>
              <input
                type="text"
                className="cw-input"
                placeholder="如：蓝紫短裙, 褶边袖, 居家软萌"
                value={editing.tagsText}
                onChange={(e) => setEditing({ ...editing, tagsText: e.target.value })}
              />
            </label>
          </div>

          {editing.category === 'outfits' && (
            <div className="cw-stack-sm" style={{ gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-ink-2)' }}>适用季节：</span>
                {SEASON_OPTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`cw-chip${editing.seasons.includes(s) ? ' is-active' : ''}`}
                    style={{ padding: '2px 10px', fontSize: 11.5 }}
                    onClick={() => toggleDraftToken('seasons', s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-ink-2)' }}>适用场合：</span>
                {allOccasionOptions.map((o) => {
                  const isCustom = !(OCCASION_OPTIONS as readonly string[]).includes(o);
                  return (
                    <button
                      key={o}
                      type="button"
                      className={`cw-chip${editing.occasions.includes(o) ? ' is-active' : ''}`}
                      style={{ padding: '2px 10px', fontSize: 11.5 }}
                      title={isCustom ? '自定义场合标签（点击勾选或取消）' : undefined}
                      onClick={() => toggleDraftToken('occasions', o)}
                    >
                      {o}
                    </button>
                  );
                })}
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <input
                    type="text"
                    className="cw-input"
                    style={{ width: 130, padding: '3px 8px', fontSize: 11.5 }}
                    placeholder="+ 自定义场合"
                    value={customOccasionInput}
                    onChange={(e) => setCustomOccasionInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomOccasions();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="cw-btn is-ghost is-sm"
                    style={{ padding: '3px 8px', fontSize: 11.5 }}
                    disabled={!customOccasionInput.trim()}
                    onClick={addCustomOccasions}
                  >
                    添加
                  </button>
                </div>
              </div>
            </div>
          )}

          <label className="cw-stack-sm" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>
              {editing.category === 'outfits'
                ? '服装款式与细节描述（会参与生图提示词）'
                : editing.category === 'characters'
                  ? '外貌特征描述（发色、瞳色、耳尾、饰物等，会参与生图提示词）'
                  : '外观 / 空间与氛围描述（会参与生图提示词）'}
            </span>
            <textarea
              className="cw-input"
              rows={3}
              placeholder="尽量写清楚颜色、材质、剪裁或标志性特征，生图一致性会高很多…"
              value={editing.desc}
              onChange={(e) => setEditing({ ...editing, desc: e.target.value })}
            />
          </label>

          {(editing.category === 'characters' || editing.category === 'scenes') && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>默认服饰（未指定穿搭时自动搭配）</span>
                {outfitNames.length === 0 || defaultOutfitCustomMode || (Boolean(editing.defaultOutfit) && !outfitNames.includes(editing.defaultOutfit)) ? (
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                    <input
                      type="text"
                      className="cw-input"
                      style={{ flex: 1, minWidth: 0 }}
                      placeholder="填写服饰名称"
                      value={editing.defaultOutfit}
                      onChange={(e) => setEditing({ ...editing, defaultOutfit: e.target.value })}
                    />
                    {outfitNames.length > 0 && (
                      <button
                        type="button"
                        className="cw-btn is-ghost is-sm"
                        style={{ padding: '4px 7px', fontSize: 11.5 }}
                        onClick={() => setDefaultOutfitCustomMode(false)}
                      >
                        选
                      </button>
                    )}
                  </div>
                ) : (
                  <select
                    className="cw-input"
                    value={editing.defaultOutfit}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === CUSTOM_OPT_SENTINEL) {
                        setDefaultOutfitCustomMode(true);
                        return;
                      }
                      setEditing({ ...editing, defaultOutfit: val });
                    }}
                  >
                    <option value="">（不指定默认服饰）</option>
                    {outfitNames.map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                    <option value={CUSTOM_OPT_SENTINEL}>✎ 手动输入其他服饰名…</option>
                  </select>
                )}
              </label>
              {editing.category === 'characters' && (
                <label className="cw-stack-sm" style={{ gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>情境穿搭映射（如 睡前=毛绒睡衣, 外出=常服）</span>
                  <input
                    type="text"
                    className="cw-input"
                    placeholder="睡前=毛绒睡衣, 居家=针织衫"
                    value={editing.outfitByContextText}
                    onChange={(e) => setEditing({ ...editing, outfitByContextText: e.target.value })}
                  />
                </label>
              )}
            </div>
          )}

          {editing.category === 'characters' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>神态与小习惯（会参与生图提示词）</span>
                <input
                  type="text"
                  className="cw-input"
                  placeholder="如：开心时尾巴会翘起来轻轻晃"
                  value={editing.expressions}
                  onChange={(e) => setEditing({ ...editing, expressions: e.target.value })}
                />
              </label>
              <label className="cw-stack-sm" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>人设备注（仅对话模型参考，不发给生图接口）</span>
                <input
                  type="text"
                  className="cw-input"
                  placeholder="可选备注"
                  value={editing.persona}
                  onChange={(e) => setEditing({ ...editing, persona: e.target.value })}
                />
              </label>
            </div>
          )}

          {/* 参考图上传与封面选择 */}
          <div className="cw-stack-sm" style={{ gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-ink-2)' }}>
                参考图（封面图将作为默认生图主参考，三视图请务必把正面图设为封面）
              </span>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => void handleUploadFiles(e.target.files)}
                />
                <button
                  type="button"
                  className="cw-btn is-sm"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={13} /> {uploading ? '上传中…' : '上传参考图'}
                </button>
              </div>
            </div>

            {editing.isNew && pendingUploads.length > 0 && (
              <div className="cw-studio-gallery-strip">
                {pendingUploads.map((item, idx) => (
                  <div key={`${item.filename}-${idx}`} className={`cw-studio-gal-item${idx === 0 ? ' is-cover' : ''}`}>
                    <div className="cw-studio-gal-pic" onClick={() => setLightboxUrl(item.dataUrl)}>
                      <img src={item.dataUrl} alt={item.filename} />
                    </div>
                    <div style={{ padding: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                      <span className="cw-time" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {idx === 0 ? '待设封面' : item.filename}
                      </span>
                      <button
                        type="button"
                        className="cw-btn is-ghost is-sm"
                        style={{ padding: '2px 5px' }}
                        onClick={() => setPendingUploads((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <X size={11} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!editing.isNew && editing.images.length > 0 && (
              <div className="cw-studio-gallery-strip">
                {editing.images.map((fname) => {
                  const url = imageCache[`${editing.category}:${editing.id}:${fname}`] || '';
                  const isCover = editing.cover === fname || (!editing.cover && editing.images[0] === fname);
                  return (
                    <div key={fname} className={`cw-studio-gal-item${isCover ? ' is-cover' : ''}`}>
                      <div
                        className="cw-studio-gal-pic"
                        onClick={() => {
                          if (url) setLightboxUrl(url);
                        }}
                        title={fname}
                      >
                        {url ? <img src={url} alt={fname} /> : <ImageIcon size={20} />}
                      </div>
                      <div style={{ padding: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                        <button
                          type="button"
                          className={`cw-btn is-sm ${isCover ? 'is-primary' : 'is-ghost'}`}
                          style={{ padding: '2px 6px', fontSize: 11 }}
                          disabled={isCover}
                          onClick={() => void handleSetCover(fname)}
                          title="将此图设为封面主参考图"
                        >
                          <Star size={11} /> {isCover ? '封面' : '设封面'}
                        </button>
                        <button
                          type="button"
                          className="cw-btn is-danger is-sm"
                          style={{ padding: '2px 6px' }}
                          onClick={() => void handleRemoveImage(fname)}
                          title="删除这张参考图"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {!editing.isNew && editing.images.length === 0 && (
              <div style={{ fontSize: 12, color: 'var(--cw-ink-3)' }}>暂无参考图，点右上角「上传参考图」添加。</div>
            )}
          </div>

          {/* 人物人设卡专属：2D 小房间透明底 Q 版小人贴纸槽（新建与编辑均可用） */}
          {editing.category === 'characters' && (() => {
            const currentEntry = !editing.isNew && editing.id
              ? data?.byCategory.characters.find((e) => e.id === editing.id)
              : undefined;
            const outfits = data?.byCategory.outfits ?? [];
            const sprites = chibiSpritesFor(currentEntry, chibiOutfitId);
            const imggenEnabled = dashboard?.builtins?.imggen === true;
            return (
              <div
                className="cw-stack-sm"
                style={{
                  gap: 8,
                  padding: '10px 12px',
                  borderRadius: 'var(--cw-radius-sm)',
                  background: 'var(--cw-surface-muted)',
                  border: '1px solid var(--cw-border)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--cw-ink-2)' }}>
                    2D 小房间 · 透明底 Q 版小人贴纸（按日程自动切换姿态{editing.isNew ? ' · 保存人物卡后一并写入' : ''}）
                  </span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="cw-btn is-ghost is-sm"
                      disabled={Boolean(chibiBusyPose)}
                      onClick={async () => {
                        if (editing.isNew) {
                          await handleStagePendingPreset('cat');
                        } else {
                          for (const p of ['idle', 'sit', 'sleep'] as StudioChibiPose[]) {
                            await handleSaveChibi(editing.id, p, { presetId: 'cat' });
                          }
                        }
                      }}
                    >
                      一键套用猫猫预设
                    </button>
                    <button
                      type="button"
                      className="cw-btn is-ghost is-sm"
                      disabled={Boolean(chibiBusyPose)}
                      onClick={async () => {
                        if (editing.isNew) {
                          await handleStagePendingPreset('whale');
                        } else {
                          for (const p of ['idle', 'sit', 'sleep'] as StudioChibiPose[]) {
                            await handleSaveChibi(editing.id, p, { presetId: 'whale' });
                          }
                        }
                      }}
                    >
                      一键套用小鲸鱼预设
                    </button>
                  </div>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>贴纸穿搭套组</span>
                  <select
                    className="cw-select"
                    style={{ maxWidth: '100%' }}
                    value={chibiOutfitId}
                    disabled={saving || Boolean(chibiBusyPose)}
                    onChange={(e) => setChibiOutfitId(e.target.value)}
                  >
                    <option value="">通用默认（所有穿搭兜底）</option>
                    {outfits.map((o) => {
                      const set = editing.isNew ? pendingChibi[o.id] : currentEntry?.chibiOutfitSprites?.[o.id];
                      const count = Object.keys(set ?? {}).length;
                      return <option key={o.id} value={o.id}>{o.name}{count ? ` (${count})` : ''}</option>;
                    })}
                  </select>
                  {chibiOutfitId && <span className="cw-time">未配置的姿势会自动回退到通用默认贴纸</span>}
                </label>
                {!imggenEnabled && (
                  <div className="cw-time">
                    提示：如需使用「AI 现画」直接生成贴纸，请先在「配置 → 内置能力」开启「内置生图工坊」（本地上传与套用预设不受影响）。
                  </div>
                )}

                {/* 常驻 Q 版三视图 / 基准参考图（独立于常规人物立绘，AI 现画 Q 版时默认优先带入） */}
                {(() => {
                  const refThumb = editing.isNew ? pendingChibiRef : (chibiRefCache[editing.id] || '');
                  const hasRef = editing.isNew ? Boolean(pendingChibiRef) : Boolean(currentEntry?.chibiRef);
                  return (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        flexWrap: 'wrap',
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px dashed var(--cw-border)',
                        background: 'var(--cw-surface)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <div
                          style={{
                            width: 56,
                            height: 56,
                            borderRadius: 6,
                            border: '1px solid var(--cw-border)',
                            background: 'var(--cw-surface-muted)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            overflow: 'hidden',
                            flexShrink: 0,
                            cursor: refThumb ? 'pointer' : 'default',
                          }}
                          onClick={() => refThumb && setLightboxUrl(refThumb)}
                          title={refThumb ? '点击放大查看 Q 版参考图' : ''}
                        >
                          {refThumb ? (
                            <img src={refThumb} alt="Q版三视图参考" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <ImageIcon size={16} style={{ color: 'var(--cw-ink-3)' }} />
                          )}
                        </div>
                        <div style={{ fontSize: 12, lineHeight: 1.5 }}>
                          <div style={{ fontWeight: 600, color: 'var(--cw-ink)' }}>
                            常驻 Q 版三视图 / 基准参考图（可选）
                          </div>
                          <div className="cw-time">
                            独立存放，不混入常规立绘；点下方「AI 现画」画新姿态时默认优先带入此图，头身比与画风更稳。
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <label className="cw-btn is-sm is-ghost" style={{ cursor: chibiRefBusy ? 'wait' : 'pointer' }}>
                          <Upload size={12} /> {hasRef ? '替换三视图' : '上传 Q 版参考图'}
                          <input
                            type="file"
                            accept="image/png,image/webp,image/jpeg"
                            disabled={chibiRefBusy}
                            style={{ display: 'none' }}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              if (!f) return;
                              const reader = new FileReader();
                              reader.onload = () => {
                                if (typeof reader.result === 'string') {
                                  const url = reader.result;
                                  if (editing.isNew) {
                                    setPendingChibiRef(url);
                                    showToast('已暂存常驻 Q 版参考图，保存人物卡后生效');
                                  } else {
                                    void handleSaveChibiRef(editing.id, url);
                                  }
                                }
                              };
                              reader.readAsDataURL(f);
                            }}
                          />
                        </label>
                        {hasRef && (
                          <button
                            type="button"
                            className="cw-btn is-danger is-sm"
                            disabled={chibiRefBusy}
                            onClick={() => {
                              if (editing.isNew) {
                                setPendingChibiRef('');
                              } else {
                                void handleRemoveChibiRef(editing.id);
                              }
                            }}
                          >
                            <Trash2 size={11} /> 清除
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}
                {(() => {
                  const customList = editing.isNew
                    ? pendingCustomPoses
                    : (currentEntry?.customChibiPoses ?? []);
                  const allPoseCards: Array<{
                    id: StudioChibiPose;
                    label: string;
                    promptHint: string;
                    builtin: boolean;
                    keywords?: string[];
                  }> = [
                    ...CHIBI_POSE_META.map((m) => ({ ...m, builtin: true })),
                    ...customList.map((p) => ({
                      id: p.id,
                      label: p.label,
                      promptHint: p.promptHint || `${p.label}，自然可爱的 Q 版动作`,
                      builtin: false,
                      keywords: p.keywords,
                    })),
                  ];
                  return (
                    <>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                        {allPoseCards.map((meta) => {
                          const staged = editing.isNew ? pendingChibi[chibiOutfitId]?.[meta.id] : undefined;
                          const hasSprite = editing.isNew
                            ? Boolean(staged)
                            : Boolean(sprites?.[meta.id]);
                          const thumb = editing.isNew
                            ? (staged?.previewUrl || '')
                            : (hasSprite && chibiCache[`${editing.id}:${chibiOutfitId}:${meta.id}`] || '');
                          const busy = chibiBusyPose === meta.id || chibiBusyPose === 'batch';
                          return (
                            <div
                              key={meta.id}
                              style={{
                                padding: 8,
                                borderRadius: 8,
                                border: '1px solid var(--cw-border)',
                                background: 'var(--cw-surface)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 6,
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                                <span style={{ fontSize: 11.5, fontWeight: 600 }}>
                                  {meta.label}
                                  {!meta.builtin && <span className="cw-time" style={{ marginLeft: 4 }}>自定义</span>}
                                </span>
                                {!meta.builtin && (
                                  <div style={{ display: 'flex', gap: 6 }}>
                                    <button
                                      type="button"
                                      className="cw-link-btn"
                                      title="编辑自定义姿势"
                                      disabled={busy || addingPose || saving}
                                      onClick={() => openPoseForm(customList.find((p) => p.id === meta.id))}
                                    >
                                      <Pencil size={13} />
                                    </button>
                                    <button
                                      type="button"
                                      className="cw-link-btn"
                                      title="删除此自定义姿势及所有套组中的对应贴纸"
                                      disabled={busy || addingPose || saving}
                                      onClick={() => void handleDeleteCustomPose(meta.id, meta.label)}
                                    >
                                      <X size={12} />
                                    </button>
                                  </div>
                                )}
                              </div>
                              {!meta.builtin && meta.keywords && meta.keywords.length > 0 && (
                                <div className="cw-time" style={{ fontSize: 10.5 }}>
                                  日程词：{meta.keywords.join('、')}
                                </div>
                              )}
                              <div
                                style={{
                                  height: 92,
                                  borderRadius: 6,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  backgroundImage:
                                    'linear-gradient(45deg, var(--cw-border) 25%, transparent 25%), linear-gradient(-45deg, var(--cw-border) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, var(--cw-border) 75%), linear-gradient(-45deg, transparent 75%, var(--cw-border) 75%)',
                                  backgroundSize: '12px 12px',
                                  backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0px',
                                  backgroundColor: 'var(--cw-surface)',
                                  overflow: 'hidden',
                                  cursor: thumb ? 'pointer' : 'default',
                                }}
                                onClick={() => thumb && setLightboxUrl(thumb)}
                              >
                                {thumb ? (
                                  <img src={thumb} alt={meta.label} style={{ maxHeight: 88, maxWidth: '100%', objectFit: 'contain' }} />
                                ) : (
                                  <span className="cw-time">{hasSprite ? '加载中…' : '未配置'}</span>
                                )}
                              </div>
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                <label className="cw-btn is-ghost is-sm" style={{ cursor: 'pointer', flex: 1, justifyContent: 'center' }}>
                                  <Upload size={11} /> 上传
                                  <input
                                    type="file"
                                    accept="image/png,image/webp,image/jpeg"
                                    style={{ display: 'none' }}
                                    disabled={busy}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      e.target.value = '';
                                      if (!f) return;
                                      const reader = new FileReader();
                                      reader.onload = () => {
                                        if (typeof reader.result === 'string') {
                                          const url = reader.result;
                                          if (editing.isNew) {
                                            stageChibi(chibiOutfitId, { [meta.id]: { dataUrl: url, previewUrl: url } });
                                          } else {
                                            void handleSaveChibi(editing.id, meta.id, { dataUrl: url });
                                          }
                                        }
                                      };
                                      reader.readAsDataURL(f);
                                    }}
                                  />
                                </label>
                                <button
                                  type="button"
                                  className="cw-btn is-sm"
                                  disabled={busy || !imggenEnabled}
                                  style={{ flex: 1, justifyContent: 'center' }}
                                  title={imggenEnabled ? '复用生图工坊档案现场生成并自动抠底' : '需先在「配置 → 内置能力」开启内置生图工坊'}
                                  onClick={() => setAiChibiModal({
                                    entryId: editing.id,
                                    isNew: editing.isNew,
                                    characterName: editing.name || currentEntry?.name || '',
                                    outfitId: chibiOutfitId,
                                    outfitName: outfits.find((o) => o.id === chibiOutfitId)?.name,
                                    pose: meta.id,
                                    poseLabel: meta.label,
                                    promptHint: meta.promptHint,
                                  })}
                                >
                                  <Sparkles size={11} /> AI 现画
                                </button>
                                {hasSprite && (
                                  <button
                                    type="button"
                                    className="cw-btn is-danger is-sm"
                                    disabled={busy}
                                    title="移除该姿态贴纸"
                                    onClick={() => {
                                      if (editing.isNew) {
                                        setPendingChibi((prev) => {
                                          const next = { ...prev[chibiOutfitId] };
                                          delete next[meta.id];
                                          return { ...prev, [chibiOutfitId]: next };
                                        });
                                      } else {
                                        void handleRemoveChibi(editing.id, meta.id);
                                      }
                                    }}
                                  >
                                    <Trash2 size={11} />
                                  </button>
                                )}
                              </div>
                              {!chibiOutfitId && hasSprite && currentEntry?.chibiOutfitBindings?.[meta.id] && (
                                <span className="cw-time">旧穿搭绑定：{currentEntry.chibiOutfitBindings[meta.id]}</span>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* 新增自定义 Q 版姿势区 */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 2 }}>
                        {!newPoseOpen ? (
                          <div>
                            <button
                              type="button"
                              className="cw-btn is-ghost is-sm"
                              onClick={() => openPoseForm()}
                            >
                              <Plus size={12} /> 新增自定义 Q 版姿势（如打游戏、泡咖啡、看书，支持联动日程）
                            </button>
                          </div>
                        ) : (
                          <div
                            className="cw-stack-sm"
                            style={{
                              gap: 8,
                              padding: 10,
                              borderRadius: 8,
                              border: '1px solid var(--cw-border)',
                              background: 'var(--cw-surface)',
                            }}
                          >
                            {editingPoseId && <span className="cw-time">编辑自定义姿势 · 所有套组共享，已配贴纸会保留</span>}
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8 }}>
                              <label className="cw-field">
                                <span>姿势名称（必填）</span>
                                <input
                                  type="text"
                                  className="cw-input"
                                  placeholder="如：打游戏 / 喝奶茶 / 看书"
                                  autoFocus
                                  maxLength={24}
                                  value={newPoseLabel}
                                  onChange={(e) => setNewPoseLabel(e.target.value)}
                                />
                              </label>
                              <label className="cw-field">
                                <span>日程联动关键词（逗号分隔，可选）</span>
                                <input
                                  type="text"
                                  className="cw-input"
                                  placeholder="如：游戏,开黑,手柄"
                                  value={newPoseKeywords}
                                  onChange={(e) => setNewPoseKeywords(e.target.value)}
                                />
                              </label>
                            </div>
                            <label className="cw-field">
                              <span>AI 现画动作提示（可选）</span>
                              <input
                                type="text"
                                className="cw-input"
                                placeholder="留空自动按名称生成，例如：双手握着掌机专注微笑"
                                maxLength={160}
                                value={newPosePrompt}
                                onChange={(e) => setNewPosePrompt(e.target.value)}
                              />
                            </label>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                              <button
                                type="button"
                                className="cw-btn is-ghost is-sm"
                                onClick={() => setNewPoseOpen(false)}
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                className="cw-btn is-primary is-sm"
                                disabled={addingPose || saving || !newPoseLabel.trim()}
                                onClick={() => void handleSaveCustomPose()}
                              >
                                {editingPoseId ? <Save size={12} /> : <Plus size={12} />}
                                {addingPose ? '保存中…' : editingPoseId ? '保存修改' : '添加姿势'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>
            );
          })()}

          {/* 本地 ComfyUI LoRA 绑定（可折叠） */}
          <div style={{ borderTop: '1px dashed var(--cw-border)', paddingTop: 8 }}>
            <button
              type="button"
              className="cw-btn is-ghost is-sm"
              style={{ paddingLeft: 0 }}
              onClick={() => setLoraSectionOpen((v) => !v)}
            >
              {loraSectionOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <Layers size={13} />
              本地 ComfyUI LoRA 绑定（共 {editing.loraRows.length} 项，供本地生图自动挂载）
            </button>
            {loraSectionOpen && (
              <div className="cw-stack-sm" style={{ gap: 7, marginTop: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <span className="cw-time">
                    {comfyLoraHint || '按架构绑定专属 LoRA 或纯触发词（选 all 且留空文件名 = 全部本地架构通用的纯激活词，如原装服装触发词）。'}
                  </span>
                  <button
                    type="button"
                    className="cw-btn is-ghost is-sm"
                    disabled={probingLoras}
                    onClick={async () => {
                      setProbingLoras(true);
                      setComfyLoraHint('');
                      try {
                        const res = await ctx.invoke<{ online: boolean; loras?: string[]; error?: string }>('studio_comfy_probe');
                        if (res?.online && Array.isArray(res.loras)) {
                          setComfyLoraChoices(res.loras);
                          setComfyLoraHint(`已从本机 ComfyUI 拉取 ${res.loras.length} 个 LoRA，可直接下拉点选`);
                        } else {
                          setComfyLoraHint(res?.error || '未检测到在线的本地 ComfyUI，仍可手动输入 LoRA 文件名');
                        }
                      } catch (err) {
                        setComfyLoraHint(`拉取失败：${toErrorMessage(err)}`);
                      } finally {
                        setProbingLoras(false);
                      }
                    }}
                  >
                    <RefreshCw size={12} /> {probingLoras ? '拉取中…' : '从本机 ComfyUI 拉取 LoRA'}
                  </button>
                </div>
                {editing.loraRows.map((row, idx) => {
                  const isCustomArch = Boolean(customLoraArchRows[idx])
                    || (Boolean(row.arch.trim()) && !(COMMON_LORA_ARCHS as readonly string[]).includes(row.arch.trim()));
                  const isCustomFile = Boolean(customLoraFileRows[idx])
                    || comfyLoraChoices.length === 0
                    || (Boolean(row.file.trim()) && !comfyLoraChoices.includes(row.file.trim()));
                  return (
                  <div
                    key={idx}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(125px, 155px) minmax(170px, 1.3fr) 74px minmax(110px, 1fr) auto',
                      gap: 6,
                      alignItems: 'center',
                    }}
                  >
                    {isCustomArch ? (
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center', minWidth: 0 }}>
                        <input
                          type="text"
                          className="cw-input"
                          style={{ flex: 1, minWidth: 0 }}
                          placeholder="自定义架构名"
                          value={row.arch}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              loraRows: editing.loraRows.map((r, i) => (i === idx ? { ...r, arch: e.target.value } : r)),
                            })
                          }
                        />
                        <button
                          type="button"
                          className="cw-btn is-ghost is-sm"
                          style={{ padding: '4px 6px', fontSize: 11 }}
                          title="切回常用架构下拉"
                          onClick={() => setCustomLoraArchRows((prev) => ({ ...prev, [idx]: false }))}
                        >
                          选
                        </button>
                      </div>
                    ) : (
                      <select
                        className="cw-input"
                        value={row.arch}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === CUSTOM_OPT_SENTINEL) {
                            setCustomLoraArchRows((prev) => ({ ...prev, [idx]: true }));
                            return;
                          }
                          setEditing({
                            ...editing,
                            loraRows: editing.loraRows.map((r, i) => (i === idx ? { ...r, arch: val } : r)),
                          });
                        }}
                      >
                        {COMMON_LORA_ARCHS.map((a) => (
                          <option key={a} value={a}>{a === 'all' ? 'all（全部本地架构）' : a}</option>
                        ))}
                        <option value={CUSTOM_OPT_SENTINEL}>✎ 自定义架构…</option>
                      </select>
                    )}
                    {isCustomFile ? (
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center', minWidth: 0 }}>
                        <input
                          type="text"
                          className="cw-input"
                          style={{ flex: 1, minWidth: 0 }}
                          placeholder="LoRA 文件名（留空=仅附触发词）"
                          value={row.file}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              loraRows: editing.loraRows.map((r, i) => (i === idx ? { ...r, file: e.target.value } : r)),
                            })
                          }
                        />
                        {comfyLoraChoices.length > 0 && (
                          <button
                            type="button"
                            className="cw-btn is-ghost is-sm"
                            style={{ padding: '4px 6px', fontSize: 11 }}
                            title="切回本机 LoRA 下拉"
                            onClick={() => setCustomLoraFileRows((prev) => ({ ...prev, [idx]: false }))}
                          >
                            选
                          </button>
                        )}
                      </div>
                    ) : (
                      <select
                        className="cw-input"
                        value={row.file}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === CUSTOM_OPT_SENTINEL) {
                            setCustomLoraFileRows((prev) => ({ ...prev, [idx]: true }));
                            return;
                          }
                          setEditing({
                            ...editing,
                            loraRows: editing.loraRows.map((r, i) => (i === idx ? { ...r, file: val } : r)),
                          });
                        }}
                      >
                        <option value="">（留空 · 仅附加触发词）</option>
                        {comfyLoraChoices.map((lf) => (
                          <option key={lf} value={lf}>{lf}</option>
                        ))}
                        <option value={CUSTOM_OPT_SENTINEL}>✎ 手动输入文件名…</option>
                      </select>
                    )}
                    <input
                      type="text"
                      className="cw-input"
                      placeholder="权重 0.8"
                      value={row.strength}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          loraRows: editing.loraRows.map((r, i) => (i === idx ? { ...r, strength: e.target.value } : r)),
                        })
                      }
                    />
                    <input
                      type="text"
                      className="cw-input"
                      placeholder="触发词（可选）"
                      value={row.trigger}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          loraRows: editing.loraRows.map((r, i) => (i === idx ? { ...r, trigger: e.target.value } : r)),
                        })
                      }
                    />
                    <button
                      type="button"
                      className="cw-btn is-danger is-sm"
                      onClick={() => {
                        setCustomLoraArchRows({});
                        setEditing({
                          ...editing,
                          loraRows: editing.loraRows.filter((_, i) => i !== idx),
                        });
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                  );
                })}
                <div>
                  <button
                    type="button"
                    className="cw-btn is-ghost is-sm"
                    onClick={() =>
                      setEditing({
                        ...editing,
                        loraRows: [...editing.loraRows, { arch: 'illustrious', file: '', strength: '0.8', trigger: '' }],
                      })
                    }
                  >
                    <Plus size={12} /> 添加架构 LoRA 绑定
                  </button>
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div>
              {!editing.isNew && (
                <button type="button" className="cw-btn is-danger is-sm" onClick={() => void handleDeleteEntry()}>
                  <Trash2 size={13} /> 移入回收站
                </button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="cw-btn is-ghost is-sm" onClick={() => setEditing(null)}>
                取消
              </button>
              <button type="button" className="cw-btn is-primary is-sm" disabled={saving} onClick={() => void handleSaveEntry()}>
                <Save size={13} /> {saving ? '保存中…' : '保存条目'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 资产卡片网格 */}
      {loading && !data ? (
        <div className="cw-card" style={{ padding: 28, textAlign: 'center', color: 'var(--cw-ink-3)' }}>
          正在扫描衣柜与素材库…
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="cw-card" style={{ padding: 28, textAlign: 'center', color: 'var(--cw-ink-3)' }}>
          <div style={{ marginBottom: 10 }}>
            当前「{CATEGORY_TABS.find((t) => t.id === activeCat)?.label}」还没有匹配的条目。
          </div>
          <button type="button" className="cw-btn is-primary is-sm" onClick={openNew}>
            <Plus size={13} /> 添加第一条素材
          </button>
        </div>
      ) : (
        <div className="cw-studio-grid">
          {filteredEntries.map((entry) => {
            const thumbUrl = entry.cover ? imageCache[`${entry.category}:${entry.id}:${entry.cover}`] || '' : '';
            const isWearing = entry.category === 'outfits'
              && Boolean(data?.wardrobe.currentOutfit)
              && (data?.wardrobe.currentOutfitId === entry.id || data?.wardrobe.currentOutfit === entry.name);
            const charList = data?.byCategory.characters ?? [];
            const isPrimaryChar = entry.category === 'characters'
              && (data?.wardrobe.activeCharacterId
                ? data.wardrobe.activeCharacterId === entry.id
                : charList.length === 1);
            const chibiCount = Object.keys(entry.chibiSprites ?? {}).length
              + Object.values(entry.chibiOutfitSprites ?? {}).reduce((n, set) => n + Object.keys(set).length, 0);
            return (
              <article key={`${entry.category}:${entry.id}`} className={`cw-studio-card${isWearing || isPrimaryChar ? ' is-wearing' : ''}`}>
                <div
                  className="cw-studio-thumb"
                  onClick={() => {
                    if (thumbUrl) setLightboxUrl(thumbUrl);
                    else openEdit(entry);
                  }}
                >
                  {thumbUrl ? <img src={thumbUrl} alt={entry.name} /> : <ImageIcon size={28} />}
                  {isWearing && <span className="cw-studio-wearing-badge">穿着中</span>}
                  {isPrimaryChar && <span className="cw-studio-wearing-badge">★ 主角色</span>}
                  {entry.images.length > 0 && <span className="cw-studio-img-count">{entry.images.length} 张图</span>}
                </div>
                <div className="cw-studio-card-body">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <b style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {entry.name}
                    </b>
                    <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                      {chibiCount > 0 && (
                        <span className="cw-tag" title="已配置 2D 小房间 Q 版透明贴纸">Q版 {chibiCount}</span>
                      )}
                      {Object.keys(entry.loras).length > 0 && (
                        <span className="cw-tag" title="已绑定本地 ComfyUI LoRA">LoRA {Object.keys(entry.loras).length}</span>
                      )}
                    </div>
                  </div>
                  {(entry.seasons.length > 0 || entry.occasions.length > 0 || entry.aliases.length > 0) && (
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {entry.seasons.map((s) => (
                        <span key={`s-${s}`} className="cw-tag">{s}</span>
                      ))}
                      {entry.occasions.slice(0, 3).map((o) => (
                        <span key={`o-${o}`} className="cw-tag">{o}</span>
                      ))}
                      {entry.aliases.slice(0, 2).map((a) => (
                        <span key={`a-${a}`} className="cw-time">#{a}</span>
                      ))}
                    </div>
                  )}
                  {entry.desc && (
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--cw-ink-3)',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {entry.desc}
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 'auto', paddingTop: 6 }}>
                    {entry.category === 'outfits' ? (
                      <button
                        type="button"
                        className={`cw-btn is-sm ${isWearing ? 'is-ghost' : 'is-primary'}`}
                        disabled={wearingBusy || isWearing}
                        onClick={() => void handleWear(entry.name)}
                      >
                        {isWearing ? '正在穿着' : '换上这套'}
                      </button>
                    ) : entry.category === 'characters' ? (
                      <button
                        type="button"
                        className={`cw-btn is-sm ${isPrimaryChar ? 'is-ghost' : 'is-primary'}`}
                        disabled={settingActiveCharId === entry.id || isPrimaryChar}
                        onClick={() => void handleSetActiveCharacter(entry)}
                        title="设为默认主角色后，2D 小房间与试画工坊将自动默认跟随此人设卡"
                      >
                        <Star size={11} /> {isPrimaryChar ? '当前主角色' : '设为主角色'}
                      </button>
                    ) : (
                      <span className="cw-time">{entry.defaultOutfit ? `默认：${entry.defaultOutfit}` : ''}</span>
                    )}
                    <button type="button" className="cw-btn is-ghost is-sm" onClick={() => openEdit(entry)}>
                      <Pencil size={12} /> 编辑
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {data?.root && (
        <div className="cw-time" style={{ textAlign: 'right' }}>
          本地素材库目录：{data.root}（可直接拖放子文件夹或图片，刷新即识别）
        </div>
      )}

      {/* 灯箱大图预览 */}
      {lightboxUrl && (
        <div className="cw-studio-lightbox" onClick={() => setLightboxUrl('')}>
          <img src={lightboxUrl} alt="参考图预览" onClick={(e) => e.stopPropagation()} />
        </div>
      )}

      {/* 人物人设卡 · AI 现画透明底 Q 版贴纸弹窗 */}
      {aiChibiModal && (
        <AiStickerModal
          ctx={ctx}
          title={`为「${aiChibiModal.characterName || '角色'}」现画 Q 版贴纸（${aiChibiModal.poseLabel}）`}
          mode="sticker"
          galleryCategory="chibi"
          defaultCharacterName={aiChibiModal.isNew ? undefined : aiChibiModal.characterName}
          defaultOutfitName={aiChibiModal.outfitName}
          defaultChibiRefDataUrl={
            aiChibiModal.isNew
              ? (pendingChibiRef || undefined)
              : (chibiRefCache[aiChibiModal.entryId] || undefined)
          }
          defaultChibiRefLabel={aiChibiModal.characterName ? `${aiChibiModal.characterName} · Q版三视图` : 'Q版三视图'}
          defaultSize="1024x1024"
          defaultPrompt={[
            `单人完整全身 Q 版二头身萌系贴纸立绘，严格还原角色外貌与服装特征，姿态：${aiChibiModal.promptHint}。`,
            '必须使用绝对干净均匀的纯绿色背景（#00FF00 pure flat bright neon green chroma key background），人物脚下和四周严禁任何投影、地板、光晕或文字，画面居中四周留出 10% 纯绿边距，边缘清晰干净以便一键去底。',
          ].join('\n')}
          onCancel={() => setAiChibiModal(null)}
          onConfirm={async (dataUrl) => {
            if (aiChibiModal.isNew) {
              stageChibi(aiChibiModal.outfitId, {
                [aiChibiModal.pose]: { dataUrl, previewUrl: dataUrl },
              });
              showToast(`已暂存 AI 生成的「${aiChibiModal.poseLabel}」贴纸，点击保存人物卡生效`);
            } else {
              await handleSaveChibi(aiChibiModal.entryId, aiChibiModal.pose, { dataUrl }, aiChibiModal.outfitId);
            }
            setAiChibiModal(null);
          }}
        />
      )}
    </div>
  );
}
