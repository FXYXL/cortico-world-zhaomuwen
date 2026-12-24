/**
 * 朝暮温-夕拾温 · 内置 2D 温馨小房间主模块。
 * 融合实时昼夜天色/天气、24h 日程自动落位（含外出纸条）、衣柜人设卡透明 Q 版贴纸或内置猫猫/小鲸鱼预设、
 * 6 个实时联动内置热点、自定义新增摆件与点击动作、以及复用生图工坊的「AI 现画去底」闭环。
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import {
  fetchFullGalleryImage,
  getFullImageCache,
  getThumbCache,
  getViewCache,
  runWithConcurrency,
  setThumbCache,
  setViewCache,
} from '../../utils/viewCache';
import {
  Camera,
  Check,
  Cloud,
  CloudRain,
  CloudSnow,
  ExternalLink,
  Home,
  Image as ImageIcon,
  LampDesk,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
  Moon,
  Move,
  Package,
  Plus,
  RefreshCw,
  Send,
  Shirt,
  Shuffle,
  Sliders,
  Sparkles,
  StickyNote,
  Sun,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { toErrorMessage } from '../../api/client';
import type {
  RoomAction,
  RoomFrameMode,
  RoomLayoutPreset,
  RoomObject,
  RoomSnapshot,
  RoomSpace,
  RoomSpot,
  RoomSpotConfig,
  RoomState,
  RoomTheme,
  StudioChibiPose,
  StudioGalleryRecord,
  StudioImggenOverviewPayload,
} from '../../api/types';
import { AiStickerModal } from '../../components/AiStickerModal';
import { GalleryPickerModal } from '../../components/GalleryPickerModal';
import type { ModuleRuntimeProps } from '../../shell/types';
import { confirmAction } from '../../utils/hooks';
import { DiningPropMemory } from '../dining/DiningPropMemory';
import { KeepsakeMemory, SouvenirBadge } from '../outing/KeepsakeMemory';
import { BUILTIN_ROOM_PROPS, RoomPropSvg, type BuiltinRoomPropMeta } from './RoomPropCatalog';
import { RoomSceneSvg } from './RoomSceneSvg';
import { LAYOUT_PRESET_LABELS, RoomSpaceModal } from './RoomSpaceModal';

const FRAME_MODE_LABELS: Record<RoomFrameMode, { label: string; tip: string }> = {
  pinned: { label: '固定此图', tip: '始终展示下方指定的这一张照片' },
  latest: { label: '最新照片', tip: '自动展示生图工坊最新拍出的常规照片' },
  daily_shuffle: { label: '每日一换', tip: '每天按日期自动从常规照片与纪念封面中挑一幅，当天稳定不跳闪' },
  visit_shuffle: { label: '推门一换', tip: '每次打开房间或点「换一幅」随机换一张精选照片' },
  starred_shuffle: { label: '仅轮播收藏精选', tip: '从收藏的常规照片中随机选取，暂无收藏时展示最新常规照片' },
};

const THEME_LABELS: Record<RoomTheme, string> = {
  cream: '奶油原木',
  starlight: '星空夜读',
  sea: '晨海微风',
};

const NAV_TARGETS: ReadonlyArray<{ id: string; label: string; subTab?: string }> = [
  { id: 'now', label: '此刻总览' },
  { id: 'schedule', label: '日程与能力' },
  { id: 'calendar', label: '时光月历' },
  { id: 'calendar', label: '纪念墙', subTab: 'wall' },
  { id: 'todo', label: '三轨待办' },
  { id: 'journal', label: '生活手记' },
  { id: 'memory', label: '记忆库' },
  { id: 'memory', label: '记忆健康体检', subTab: 'health' },
  { id: 'wardrobe', label: '衣柜与素材' },
  { id: 'imggen', label: '生图工坊 · 试画', subTab: 'draw' },
  { id: 'imggen', label: '生图工坊 · 历史相册', subTab: 'gallery' },
];

function formatShortTime(ts: number): string {
  try {
    const d = new Date(ts);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return '';
  }
}

export function RoomView({
  ctx,
  dashboard,
  navigate,
  refreshDashboard,
  petDisplayName,
}: ModuleRuntimeProps) {
  const petName = petDisplayName || '她';
  const cachedSnap = getViewCache<RoomSnapshot>('room_snapshot');
  const [snap, setSnap] = useState<RoomSnapshot | null>(cachedSnap);
  const [loading, setLoading] = useState<boolean>(!cachedSnap);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [notice, setNotice] = useState<string>('');
  const [hintDismissed, setHintDismissed] = useState<boolean>(false);

  /** 顶部工具抽屉与弹窗状态 */
  const [drawerTab, setDrawerTab] = useState<'none' | 'style' | 'objects' | 'frame' | 'props' | 'spots'>('none');
  const [noteInput, setNoteInput] = useState<string>('');
  const [addingNote, setAddingNote] = useState<boolean>(false);
  const markingNotesRead = useRef(false);
  const [newNotesCount, setNewNotesCount] = useState(0);
  const [lightbox, setLightbox] = useState<{ galleryId?: string; url: string; title: string; subtitle?: string } | null>(null);

  /** 可视化「装修布局」拖拽模式与实时拖拽临时坐标 */
  const canvasRef = useRef<HTMLElement | null>(null);
  const [decorateMode, setDecorateMode] = useState<boolean>(false);
  const [selectedDecorId, setSelectedDecorId] = useState<string>('');
  const [dragState, setDragState] = useState<{
    kind: 'object' | 'spot';
    id: string;
    x: number;
    y: number;
    startClientX: number;
    startClientY: number;
    moved: boolean;
  } | null>(null);

  /** 自定义房间位置编辑器状态 */
  const [editingSpot, setEditingSpot] = useState<RoomSpotConfig | null>(null);
  const [spotKeywordsText, setSpotKeywordsText] = useState<string>('');

  /** 相册供相框挑图与自定义摆件选图 */
  const [galleryList, setGalleryList] = useState<StudioGalleryRecord[]>([]);
  const [galleryThumbs, setGalleryThumbs] = useState<Record<string, string>>({});
  const [framePickerOpen, setFramePickerOpen] = useState<boolean>(false);

  /** 自定义物件编辑器状态 */
  const [editingObj, setEditingObj] = useState<RoomObject | null>(null);
  const [pickCoordMode, setPickCoordMode] = useState<boolean>(false);

  /** 多房间切换、新建/管理弹窗与全屏沉浸放大状态 */
  const viewingRoomIdRef = useRef<string | undefined>(undefined);
  const [spaceModal, setSpaceModal] = useState<'create' | 'manage' | null>(null);
  const [immersiveOpen, setImmersiveOpen] = useState<boolean>(false);
  const [souvenirId, setSouvenirId] = useState('');
  const [diningProp, setDiningProp] = useState<{ dishId: string; label: string; cueText?: string } | null>(null);
  const [stageZoom, setStageZoom] = useState<number>(1);
  const toastTimerRef = useRef<number | null>(null);
  const [stagePan, setStagePan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [panDrag, setPanDrag] = useState<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  /** 复用生图工坊的 AI 现画弹窗（贴纸或房间日/夜底图） */
  const [aiModal, setAiModal] = useState<
    | { kind: 'bg_day' | 'bg_night'; roomName?: string }
    | { kind: 'object_sticker'; objectId: string; objectName: string }
    | null
  >(null);

  const showToast = (msg: string) => {
    setNotice(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setNotice((cur) => (cur === msg ? '' : cur));
    }, 3400);
  };

  useEffect(() => () => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
  }, []);

  const load = useCallback(async (roomIdOverride?: string, shuffleSeed?: string) => {
    if (!getViewCache<RoomSnapshot>('room_snapshot')) setLoading(true);
    setError('');
    try {
      const targetRoomId = roomIdOverride !== undefined ? roomIdOverride : viewingRoomIdRef.current;
      const seed = shuffleSeed || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const res = await ctx.invoke<RoomSnapshot>('room_snapshot', [
        { ...(targetRoomId ? { roomId: targetRoomId } : {}), shuffleSeed: seed },
      ]);
      if (!ctx.signal.aborted) {
        viewingRoomIdRef.current = res.viewingRoomId;
        setViewCache('room_snapshot', res);
        setSnap(res);
        if (res.stats.unreadCompanionNotesCount > 0 && !markingNotesRead.current) {
          markingNotesRead.current = true;
          try {
            const { snapshot } = await ctx.invoke<{ snapshot: RoomSnapshot }>('room_notes_mark_read');
            if (ctx.signal.aborted) return;
            // 只同步已读信息，保留当前查看的房间和相框。
            const markRead = (current: RoomSnapshot) => ({
              ...current,
              state: { ...current.state, lastOwnerNotesReadAt: snapshot.state.lastOwnerNotesReadAt },
              stats: { ...current.stats, unreadCompanionNotesCount: 0 },
            });
            const cached = getViewCache<RoomSnapshot>('room_snapshot');
            if (cached) setViewCache('room_snapshot', markRead(cached));
            setSnap((current) => current && markRead(current));
            setNewNotesCount(res.stats.unreadCompanionNotesCount);
            void refreshDashboard();
          } finally {
            markingNotesRead.current = false;
          }
        }
      }
    } catch (err) {
      if (!ctx.signal.aborted) setError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted) setLoading(false);
    }
  }, [ctx, refreshDashboard]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!immersiveOpen || souvenirId || diningProp) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setImmersiveOpen(false);
        setStageZoom(1);
        setStagePan({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [immersiveOpen, souvenirId, diningProp]);

  const loadGalleryChoices = useCallback(async () => {
    try {
      const ov = await ctx.invoke<StudioImggenOverviewPayload>('studio_imggen_overview');
      if (!ctx.signal.aborted && Array.isArray(ov?.gallery)) {
        setGalleryList(ov.gallery);
        void runWithConcurrency(
          ov.gallery.slice(0, 16),
          3,
          () => ctx.signal.aborted,
          async (g) => {
            if (galleryThumbs[g.id]) return;
            const cached = getThumbCache(g.id);
            if (cached) {
              setGalleryThumbs((prev) => (prev[g.id] ? prev : { ...prev, [g.id]: cached }));
              return;
            }
            try {
              const img = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_gallery_image', [g.id, 'thumb']);
              if (!ctx.signal.aborted && img?.ok && img.dataUrl) {
                setThumbCache(g.id, img.dataUrl);
                setGalleryThumbs((prev) => (prev[g.id] ? prev : { ...prev, [g.id]: img.dataUrl! }));
              }
            } catch {
              // 忽略单张加载失败
            }
          },
        );
      }
    } catch {
      // 未启用生图工坊时静默忽略
    }
  }, [ctx, galleryThumbs]);

  useEffect(() => {
    if (drawerTab === 'frame') {
      void loadGalleryChoices();
    }
  }, [drawerTab, loadGalleryChoices]);

  const saveState = async (updater: (prev: RoomState) => RoomState, toast?: string, nextRoomId?: string) => {
    if (!snap) return;
    setSaving(true);
    setError('');
    try {
      const next = updater(snap.state);
      const targetView = nextRoomId ?? snap.viewingRoomId;
      const updated = await ctx.invoke<RoomSnapshot>('room_save_state', [next, targetView]);
      if (!ctx.signal.aborted) {
        viewingRoomIdRef.current = updated.viewingRoomId;
        setSnap(updated);
      }
      if (toast) showToast(toast);
      void refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  /** 保存当前正在查看的房间独立配置（主题、户型壳、暖灯、底图、相框、物件、点位）。 */
  const saveActiveSpace = async (
    patch: Partial<Omit<RoomSpace, 'id' | 'builtin'>>,
    toast?: string,
  ) => {
    if (!snap) return;
    setSaving(true);
    setError('');
    try {
      const updated = await ctx.invoke<RoomSnapshot>('room_space_update', [snap.viewingRoomId, patch]);
      if (!ctx.signal.aborted) {
        viewingRoomIdRef.current = updated.viewingRoomId;
        setSnap(updated);
      }
      if (toast) showToast(toast);
      void refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSwitchRoom = async (roomId: string) => {
    setEditingObj(null);
    setEditingSpot(null);
    setSelectedDecorId('');
    setPickCoordMode(false);
    await load(roomId);
  };

  const handleCreateSpace = async (input: {
    name: string;
    layoutPreset: RoomLayoutPreset;
    theme: RoomTheme;
    keywords: string[];
    openAiBgAfter?: boolean;
  }) => {
    setSaving(true);
    setError('');
    try {
      const updated = await ctx.invoke<RoomSnapshot>('room_space_create', [input]);
      if (!ctx.signal.aborted) {
        viewingRoomIdRef.current = updated.viewingRoomId;
        setSnap(updated);
      }
      setSpaceModal(null);
      setEditingObj(null);
      setEditingSpot(null);
      setSelectedDecorId('');
      showToast(`已新建房间「${input.name}」`);
      void refreshDashboard();
      if (input.openAiBgAfter) {
        setAiModal({ kind: 'bg_day', roomName: input.name });
      }
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateSpaceMeta = async (
    roomId: string,
    patch: { name?: string; layoutPreset?: RoomLayoutPreset; keywords?: string[]; theme?: RoomTheme },
  ) => {
    setSaving(true);
    setError('');
    try {
      const updated = await ctx.invoke<RoomSnapshot>('room_space_update', [roomId, patch]);
      if (!ctx.signal.aborted) {
        viewingRoomIdRef.current = updated.viewingRoomId;
        setSnap(updated);
      }
      showToast('已更新房间设置');
      void refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSpace = async (roomId: string) => {
    setSaving(true);
    setError('');
    try {
      const updated = await ctx.invoke<RoomSnapshot>('room_space_delete', [roomId]);
      if (!ctx.signal.aborted) {
        viewingRoomIdRef.current = updated.viewingRoomId;
        setSnap(updated);
      }
      showToast('已删除该房间');
      void refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReorderSpaces = async (orderedIds: string[]) => {
    setSaving(true);
    setError('');
    try {
      const updated = await ctx.invoke<RoomSnapshot>('room_space_reorder', [orderedIds, snap?.viewingRoomId]);
      if (!ctx.signal.aborted) setSnap(updated);
      void refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLamp = () => {
    if (!snap) return;
    const nextMode = snap.env.lampOn ? 'off' : 'on';
    void saveActiveSpace(
      { lampMode: nextMode },
      nextMode === 'on' ? '已点亮暖光台灯' : '已关掉台灯',
    );
  };

  const handleMoveSpot = (spot: RoomSpot | 'auto', targetRoomId?: string) => {
    if (!snap) return;
    if (spot === 'auto') {
      void saveState(
        (prev) => ({
          ...prev,
          character: {
            ...prev.character,
            manualRoomId: undefined,
            manualSpot: undefined,
            manualPose: undefined,
            manualStatus: undefined,
            manualSetAt: undefined,
          },
        }),
        '已恢复跟随今日日程自动落位',
      );
      return;
    }
    const roomId = targetRoomId || snap.viewingRoomId;
    const spotCfg = snap.viewingRoom.spots.find((s) => s.id === spot);
    const isAway = Boolean(spotCfg?.isAway || spot === 'away');
    const finalRoomId = isAway ? 'main' : roomId;
    void saveState(
      (prev) => ({
        ...prev,
        character: {
          ...prev.character,
          manualRoomId: finalRoomId === 'main' ? undefined : finalRoomId,
          manualSpot: spot,
          manualPose: spotCfg?.defaultPose ?? 'idle',
          manualStatus: isAway
            ? '出门透透气，一会儿回来～'
            : `在${snap.viewingRoom.name} · ${spotCfg?.label ?? spot}待着`,
          manualSetAt: Date.now(),
        },
      }),
      `已切换到「${isAway ? '出门在外' : `${snap.viewingRoom.name} · ${spotCfg?.label ?? spot}`}」`,
      finalRoomId,
    );
  };

  const handlePreviewPose = (pose: StudioChibiPose) => {
    if (!snap) return;
    const targetSpot = snap.presence.spot;
    const targetRoomId = snap.presence.roomId || 'main';
    const spotCfg = snap.viewingRoom.spots.find((s) => s.id === targetSpot);
    const poseLabel = snap.activeCharacterPoses.find((p) => p.id === pose)?.label ?? pose;
    void saveState(
      (prev) => ({
        ...prev,
        character: {
          ...prev.character,
          manualRoomId: targetRoomId === 'main' ? undefined : targetRoomId,
          manualSpot: targetSpot,
          manualPose: pose,
          manualStatus: prev.character.manualStatus
            || (spotCfg?.isAway ? '出门透透气，一会儿回来～' : `在${snap.presence.roomName} · ${spotCfg?.label ?? targetSpot}待着`),
          manualSetAt: Date.now(),
        },
      }),
      `已切换预览姿态：${poseLabel}`,
      targetRoomId,
    );
  };

  /** 从内置 12 款手账摆件贴纸库一键摆进当前房间，并自动进入装修布局模式方便拖拽定位。 */
  const handleAddBuiltinProp = async (prop: BuiltinRoomPropMeta) => {
    if (!snap) return;
    const newId = `prop-${prop.id}-${Date.now().toString(36).slice(-4)}`;
    const newObj: RoomObject = {
      id: newId,
      label: prop.label,
      visible: true,
      x: 50 + Math.round((Math.random() - 0.5) * 16),
      y: 62 + Math.round((Math.random() - 0.5) * 12),
      scale: prop.defaultScale,
      zIndex: 24,
      image: { kind: 'builtin', ref: prop.id },
      badge: prop.defaultBadge,
      action: prop.defaultAction,
    };
    await saveActiveSpace(
      { objects: [...snap.viewingRoom.objects, newObj] },
      `已把「${prop.label}」摆进「${snap.viewingRoom.name}」，可直接拖动调整位置～`,
    );
    setDecorateMode(true);
    setSelectedDecorId(newId);
  };

  const openEditSpot = (spot: RoomSpotConfig) => {
    setEditingSpot({ ...spot });
    setSpotKeywordsText((spot.keywords ?? []).join(', '));
    setDrawerTab('spots');
  };

  const handleSaveEditingSpot = async () => {
    if (!snap || !editingSpot || !editingSpot.label.trim()) return;
    const keywords = spotKeywordsText
      .split(/[,，、;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const nextSpot: RoomSpotConfig = { ...editingSpot, label: editingSpot.label.trim(), keywords };
    const exists = snap.viewingRoom.spots.some((s) => s.id === nextSpot.id);
    await saveActiveSpace(
      {
        spots: exists
          ? snap.viewingRoom.spots.map((s) => (s.id === nextSpot.id ? nextSpot : s))
          : [...snap.viewingRoom.spots, nextSpot],
      },
      `已保存房间位置「${nextSpot.label}」`,
    );
    setEditingSpot(null);
  };

  const handleDeleteSpot = async (spotId: string) => {
    if (!snap) return;
    const nextSpots = snap.viewingRoom.spots.filter((s) => s.id !== spotId || s.builtin);
    if (nextSpots.length === 0) {
      setError('每个房间至少需保留 1 个可用位置');
      return;
    }
    await saveActiveSpace({ spots: nextSpots }, '已移除自定义房间位置');
    if (editingSpot?.id === spotId) setEditingSpot(null);
  };

  const handleNudgeSelectedObj = (patch: Partial<Pick<RoomObject, 'scale' | 'zIndex'>>) => {
    if (!snap || !selectedDecorId) return;
    void saveActiveSpace({
      objects: snap.viewingRoom.objects.map((o) => (o.id === selectedDecorId ? { ...o, ...patch } : o)),
    });
  };

  const handleStartDrag = (
    e: ReactPointerEvent<HTMLElement>,
    kind: 'object' | 'spot',
    id: string,
    origX: number,
    origY: number,
  ) => {
    if (!decorateMode) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (kind === 'object') setSelectedDecorId(id);
    setDragState({
      kind,
      id,
      x: origX,
      y: origY,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false,
    });
  };

  const handleMoveDrag = (e: ReactPointerEvent<HTMLElement>) => {
    if (!dragState || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dist = Math.hypot(e.clientX - dragState.startClientX, e.clientY - dragState.startClientY);
    const x = Math.round(Math.max(4, Math.min(96, ((e.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
    const y = Math.round(Math.max(8, Math.min(94, ((e.clientY - rect.top) / rect.height) * 100)) * 10) / 10;
    setDragState((prev) => (prev ? { ...prev, x, y, moved: prev.moved || dist > 3 } : null));
  };

  const handleEndDrag = async (e: ReactPointerEvent<HTMLElement>) => {
    if (!dragState) return;
    const cur = dragState;
    setDragState(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!cur.moved) {
      if (cur.kind === 'spot' && snap) {
        const hit = snap.viewingRoom.spots.find((s) => s.id === cur.id);
        if (hit) openEditSpot(hit);
      }
      return;
    }
    if (cur.kind === 'object' && snap) {
      await saveActiveSpace(
        {
          objects: snap.viewingRoom.objects.map((o) => (o.id === cur.id ? { ...o, x: cur.x, y: cur.y } : o)),
        },
        '已保存摆件新位置',
      );
      if (editingObj?.id === cur.id) {
        setEditingObj((prev) => (prev ? { ...prev, x: cur.x, y: cur.y } : null));
      }
    } else if (snap) {
      // 未保存的新增位置草稿直接更新本地编辑坐标，已保存的位置立刻落盘
      const isSavedSpot = Boolean(snap.viewingRoom.spots.some((s) => s.id === cur.id));
      if (!isSavedSpot) {
        if (editingSpot?.id === cur.id) {
          setEditingSpot((prev) => (prev ? { ...prev, x: cur.x, y: cur.y } : null));
        }
        showToast(`已调整新位置坐标到 (${Math.round(cur.x)}%, ${Math.round(cur.y)}%)，点击「保存位置」生效`);
        return;
      }
      await saveActiveSpace(
        {
          spots: snap.viewingRoom.spots.map((s) => (s.id === cur.id ? { ...s, x: cur.x, y: cur.y } : s)),
        },
        '已微调角色落位点坐标',
      );
      if (editingSpot?.id === cur.id) {
        setEditingSpot((prev) => (prev ? { ...prev, x: cur.x, y: cur.y } : null));
      }
    }
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    setAddingNote(true);
    setError('');
    try {
      const updated = await ctx.invoke<RoomSnapshot>('room_add_note', [
        { by: 'owner', text: noteInput.trim(), viewingRoomId: snap?.viewingRoomId },
      ]);
      setSnap(updated);
      setNoteInput('');
      showToast(`已把小纸条贴在家庭留言板上，${petName}看房间时会看到`);
      void refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setAddingNote(false);
    }
  };

  const handleDeleteNote = async (id: string) => {
    const target = snap?.state.notes.find((n) => n.id === id);
    const preview = target?.text ? `：「${target.text.slice(0, 28)}${target.text.length > 28 ? '…' : ''}」` : '';
    const who = target?.by === 'companion' ? `${petName}留下的` : '这张';
    if (!await confirmAction(ctx, '撕下留言纸条', `确认撕下${who}小纸条${preview}吗？撕下后无法恢复。`)) return;
    try {
      const updated = await ctx.invoke<RoomSnapshot>('room_delete_note', [id, snap?.viewingRoomId]);
      setSnap(updated);
    } catch (err) {
      setError(toErrorMessage(err));
    }
  };

  const runObjectAction = async (obj: RoomObject) => {
    if (!snap) return;
    if (obj.id.startsWith('dining:') && dashboard?.builtins?.dining) {
      setDiningProp({
        dishId: obj.id.slice(7),
        label: obj.label,
        cueText: obj.action.type === 'send_cue' ? obj.action.text : undefined,
      });
      return;
    }
    const act = obj.action;
    switch (act.type) {
      case 'souvenir':
        if (dashboard?.builtins?.outing) setSouvenirId(act.keepsakeId);
        else showToast('在「配置 → 内置能力」开启漫游与外出，即可翻看拾物记忆。');
        return;
      case 'navigate':
        navigate(act.target, act.subTab ? { subTab: act.subTab } : undefined);
        return;
      case 'toggle_lamp':
        handleToggleLamp();
        return;
      case 'wear_outfit':
        if (dashboard?.builtins?.wardrobe) navigate('wardrobe');
        else showToast(snap.links.currentOutfit ? `此刻穿着：${snap.links.currentOutfit}` : '可在配置里开启内置衣柜');
        return;
      case 'room_note':
        setDrawerTab('none');
        document.getElementById('cw-room-notes-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      case 'open_lightbox': {
        const gid = act.galleryId || snap.frame.galleryId;
        if (!gid) {
          setDrawerTab('frame');
          showToast('相框里还没有挂照片，先挑一张挂上吧');
          return;
        }
        const isWallFrame = gid === snap.frame.galleryId;
        const title = isWallFrame ? (snap.frame.filename || '墙上挂画') : obj.label;
        const subtitle = isWallFrame ? snap.frame.prompt : undefined;
        const cachedFull = getFullImageCache(gid)?.dataUrl;
        const thumbFallback = (isWallFrame ? snap.frame.dataUrl : undefined) || galleryThumbs[gid] || getThumbCache(gid);
        if (cachedFull || thumbFallback) {
          setLightbox({
            galleryId: gid,
            url: cachedFull || thumbFallback!,
            title,
            subtitle,
          });
          if (!cachedFull) {
            void fetchFullGalleryImage(ctx, gid).then((full) => {
              if (!ctx.signal.aborted && full?.dataUrl) {
                setLightbox((cur) => (cur?.galleryId === gid ? { ...cur, url: full.dataUrl } : cur));
              }
            });
          }
          return;
        }
        const full = await fetchFullGalleryImage(ctx, gid);
        if (full?.dataUrl) {
          setLightbox({ galleryId: gid, url: full.dataUrl, title, subtitle });
        } else {
          showToast('未读取到关联相册图片');
        }
        return;
      }
      case 'invite':
        if (act.kind === 'journal') {
          await ctx.invoke('life_request_journal', [{}]);
          showToast(`已向${petName}发出写手记邀请`);
        } else if (act.kind === 'plan') {
          await ctx.invoke('life_request_plan', [snap.env.date]);
          showToast(`已邀请${petName}规划今日日程`);
        } else {
          try {
            const res = await ctx.invoke<{ delivered: boolean }>('room_request_draw', [{
              label: obj.label,
              prompt: act.prompt,
            }]);
            showToast(res?.delivered ? `已邀请${petName}画一张图` : `已记录向${petName}的画画邀请`);
          } catch (err) {
            setError(toErrorMessage(err));
          }
        }
        return;
      case 'open_url':
        if (/^https?:\/\//i.test(act.url)) {
          window.open(act.url, '_blank', 'noopener,noreferrer');
        }
        return;
      case 'send_cue':
        try {
          const res = await ctx.invoke<{ delivered: boolean }>('room_send_cue', [act.text]);
          showToast(res?.delivered ? `已将「${obj.label}」的轻互动发给${petName}` : '轻互动已记录');
        } catch (err) {
          setError(toErrorMessage(err));
        }
        return;
    }
  };

  const handleSaveEditingObj = async () => {
    if (!snap || !editingObj) return;
    const exists = snap.viewingRoom.objects.some((o) => o.id === editingObj.id);
    await saveActiveSpace(
      {
        objects: exists
          ? snap.viewingRoom.objects.map((o) => (o.id === editingObj.id ? editingObj : o))
          : [...snap.viewingRoom.objects, editingObj],
      },
      exists ? `已更新「${editingObj.label}」` : `已将「${editingObj.label}」放进「${snap.viewingRoom.name}」`,
    );
    setEditingObj(null);
    setPickCoordMode(false);
  };

  const handleDeleteObj = async (id: string) => {
    if (!snap) return;
    await saveActiveSpace(
      { objects: snap.viewingRoom.objects.filter((o) => o.id !== id) },
      '已移出该自定义摆件',
    );
    if (editingObj?.id === id) setEditingObj(null);
  };

  const handleUploadRoomAsset = async (dataUrl: string, prefix: string): Promise<string> => {
    const res = await ctx.invoke<{ filename: string }>('room_upload_asset', [{ dataUrl, prefix }]);
    return res.filename;
  };

  if (loading && !snap) {
    return <div className="cw-empty">正在推开小房间的门…</div>;
  }

  if (!snap) {
    return (
      <div className="cw-card cw-stack-sm">
        <div className="cw-banner is-error">{error || '加载小房间失败'}</div>
        <div>
          <button type="button" className="cw-btn is-sm" onClick={() => void load()}>
            <RefreshCw size={13} /> 重试
          </button>
        </div>
      </div>
    );
  }

  const activeRoom = snap.viewingRoom;
  const isPetInThisRoom = snap.viewingRoomId === snap.occupiedRoomId;
  const activeSpotDrag = isPetInThisRoom && dragState?.kind === 'spot' && dragState.id === snap.presence.spot
    ? dragState
    : null;
  const charCoords = isPetInThisRoom && !snap.presence.isAway
    ? {
        x: activeSpotDrag ? activeSpotDrag.x : snap.presence.x,
        y: activeSpotDrag ? activeSpotDrag.y : snap.presence.y,
        scale: snap.presence.scale,
      }
    : null;
  const selectedDecorObj = decorateMode && selectedDecorId
    ? activeRoom.objects.find((o) => o.id === selectedDecorId) ?? null
    : null;
  const WeatherIcon = snap.env.weatherKind === 'rain'
    ? CloudRain
    : snap.env.weatherKind === 'snow'
      ? CloudSnow
      : snap.env.weatherKind === 'cloudy'
        ? Cloud
        : Sun;

  const badgeTextFor = (obj: RoomObject): string => {
    switch (obj.badge) {
      case 'outfit':
        return snap.links.currentOutfit || '换装';
      case 'weather':
        return `${snap.env.weatherText}${snap.env.temp !== undefined ? ` ${snap.env.temp}℃` : ''}`;
      case 'journal':
        return snap.links.latestJournalDate ? `手记 ${snap.links.latestJournalDate.slice(5)}` : '手记';
      case 'todos':
        return snap.links.openTodosCount > 0 ? `待办 ${snap.links.openTodosCount}` : '';
      case 'note':
        return snap.state.notes.length > 0 ? `纸条 ${snap.state.notes.length}` : '留纸条';
      default:
        return '';
    }
  };

  return (
    <div className="cw-stack-sm">
      {/* 顶栏状态与快捷控制条 */}
      <section
        className="cw-card"
        style={{
          padding: '10px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12.5 }}>
          <span className="cw-pill tone-accent" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Home size={12} /> {snap.presence.statusText}
          </span>
          <span className="cw-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <WeatherIcon size={12} /> {snap.env.time} · {snap.env.weatherText}
            {snap.env.temp !== undefined ? ` ${snap.env.temp}℃` : ''}
          </span>
          {snap.links.currentOutfit && (
            <span className="cw-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Shirt size={11} /> {snap.links.currentOutfit}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`cw-btn is-sm${decorateMode ? ' is-primary' : ''}`}
            onClick={() => {
              setDecorateMode((v) => !v);
              setSelectedDecorId('');
              setPickCoordMode(false);
            }}
            title="开启后可直接用鼠标拖动房间摆件、内置热点与角色落位锚点"
          >
            {decorateMode ? <Check size={13} /> : <Move size={13} />}
            {decorateMode ? '完成装修' : '装修布局'}
          </button>
          <button
            type="button"
            className={`cw-btn is-sm${drawerTab === 'props' ? ' is-primary' : ''}`}
            onClick={() => setDrawerTab((t) => (t === 'props' ? 'none' : 'props'))}
          >
            <Package size={13} /> 摆件库
          </button>
          <button
            type="button"
            className={`cw-btn is-sm${drawerTab === 'spots' ? ' is-primary' : ''}`}
            onClick={() => setDrawerTab((t) => (t === 'spots' ? 'none' : 'spots'))}
          >
            <MapPin size={13} /> 位置点位
          </button>
          <button
            type="button"
            className={`cw-btn is-sm${snap.env.lampOn ? ' is-primary' : ''}`}
            disabled={saving}
            onClick={handleToggleLamp}
            title="开关房间暖光台灯"
          >
            <LampDesk size={13} /> {snap.env.lampOn ? '暖灯开着' : '点亮暖灯'}
          </button>
          <button
            type="button"
            className={`cw-btn is-sm${drawerTab === 'frame' ? ' is-primary' : ''}`}
            onClick={() => setDrawerTab((t) => (t === 'frame' ? 'none' : 'frame'))}
          >
            <Camera size={13} /> 换挂画
          </button>
          <button
            type="button"
            className={`cw-btn is-sm${drawerTab === 'objects' ? ' is-primary' : ''}`}
            onClick={() => {
              setDrawerTab((t) => (t === 'objects' ? 'none' : 'objects'));
              setPickCoordMode(false);
            }}
          >
            <Plus size={13} /> 物件与联动
          </button>
          <button
            type="button"
            className={`cw-btn is-sm${drawerTab === 'style' ? ' is-primary' : ''}`}
            onClick={() => setDrawerTab((t) => (t === 'style' ? 'none' : 'style'))}
          >
            <Sliders size={13} /> 风格与角色
          </button>
          <button
            type="button"
            className="cw-btn is-sm"
            onClick={() => {
              setImmersiveOpen(true);
              setStageZoom(1);
              setStagePan({ x: 0, y: 0 });
            }}
            title="全屏沉浸放大查看小房间（支持滚轮缩放与拖拽平移）"
          >
            <Maximize2 size={13} /> 全屏
          </button>
          {snap.roomsSummary.length <= 1 && (
            <button
              type="button"
              className="cw-btn is-sm is-ghost"
              onClick={() => setSpaceModal('create')}
              title="新建书房、客厅、露台等更多自定义房间"
            >
              <Plus size={13} /> 新建房间
            </button>
          )}
          <button type="button" className="cw-icon-btn" onClick={() => void load()} title="刷新房间">
            <RefreshCw size={13} />
          </button>
        </div>
      </section>

      {/* 多房间门牌切换栏（仅在 ≥2 间房时渐进式显露，零额外负担；🐾 标出角色当前所在房） */}
      {snap.roomsSummary.length > 1 && (
        <section
          className="cw-card"
          style={{
            padding: '7px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {snap.roomsSummary.map((rm) => {
              const isViewing = rm.id === snap.viewingRoomId;
              return (
                <button
                  key={rm.id}
                  type="button"
                  className={`cw-chip${isViewing ? ' is-active' : ''}`}
                  onClick={() => void handleSwitchRoom(rm.id)}
                  title={rm.isOccupied ? `${petName}此刻在这间房里` : `点击切换到「${rm.name}」参观或装修`}
                >
                  {rm.isOccupied ? '🐾 ' : ''}{rm.name}
                </button>
              );
            })}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {!isPetInThisRoom && (
              <button
                type="button"
                className="cw-btn is-sm is-primary"
                onClick={() => void handleSwitchRoom(snap.occupiedRoomId)}
                title={`${petName}此刻在「${snap.presence.roomName}」，点此一键过去`}
              >
                去找{petName}（{snap.presence.roomName}）→
              </button>
            )}
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setSpaceModal('create')}>
              <Plus size={12} /> 新建房间
            </button>
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setSpaceModal('manage')}>
              <Sliders size={12} /> 管理
            </button>
          </div>
        </section>
      )}

      {error && <div className="cw-banner is-error">{error}</div>}
      {notice && <div className="cw-banner">{notice}</div>}

      {/* 当未开启衣柜或生图工坊时给出暖心联动引导提示 */}
      {!hintDismissed && (!dashboard?.builtins?.wardrobe || !dashboard?.builtins?.imggen) && (
        <div
          className="cw-banner"
          style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}
        >
          <span style={{ fontSize: 12.5 }}>
            💡 联动提示：
            {!dashboard?.builtins?.wardrobe && !dashboard?.builtins?.imggen
              ? '尚未开启「内置衣柜与素材库」和「内置生图工坊」，在左侧「配置 → 内置能力」开启后可解锁今日穿搭、人物人设卡 Q 版贴纸、墙上相册挂画与 AI 现画贴纸/底图。'
              : !dashboard?.builtins?.wardrobe
                ? '尚未开启「内置衣柜与素材库」，在左侧「配置 → 内置能力」开启后可联动今日穿搭与自定义人物人设卡 Q 版贴纸（目前使用内置猫猫/小鲸鱼预设）。'
                : '尚未开启「内置生图工坊」，在左侧「配置 → 内置能力」开启后可从相册挑选墙上挂画，或一键 AI 现画房间底图与透明贴纸。'}
          </span>
          <button
            type="button"
            className="cw-btn is-sm is-ghost"
            onClick={() => setHintDismissed(true)}
          >
            知道了
          </button>
        </div>
      )}

      {/* 可折叠设置抽屉：风格 / 户型壳 / 日夜双底图 / 角色预设 */}
      {drawerTab === 'style' && (
        <section className="cw-card cw-stack-sm" style={{ gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <b style={{ fontSize: 13.5 }}>「{activeRoom.name}」主题、户型底图与角色贴纸来源</b>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setSpaceModal('manage')}>
                管理房间与关键词
              </button>
              <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setDrawerTab('none')}>收起</button>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <div className="cw-stack-sm" style={{ gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>2.5D 手账配色 & 矢量户型壳</span>
              <div className="cw-chips">
                {(['cream', 'starlight', 'sea'] as RoomTheme[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`cw-chip${activeRoom.theme === t && activeRoom.background.mode === 'svg' ? ' is-active' : ''}`}
                    onClick={() => void saveActiveSpace({ theme: t, background: { ...activeRoom.background, mode: 'svg' } }, `已切换「${THEME_LABELS[t]}」主题`)}
                  >
                    {THEME_LABELS[t]}
                  </button>
                ))}
              </div>
              <div className="cw-chips">
                {(['bedroom', 'living', 'blank'] as RoomLayoutPreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`cw-chip${activeRoom.layoutPreset === preset && activeRoom.background.mode === 'svg' ? ' is-active' : ''}`}
                    title={LAYOUT_PRESET_LABELS[preset].desc}
                    onClick={() => void saveActiveSpace({ layoutPreset: preset, background: { ...activeRoom.background, mode: 'svg' } }, `已切换为「${LAYOUT_PRESET_LABELS[preset].title}」`)}
                  >
                    {LAYOUT_PRESET_LABELS[preset].title}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                <label className="cw-btn is-sm is-ghost" style={{ cursor: 'pointer' }}>
                  <Upload size={12} /> 上传白天/通用底图
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = async () => {
                        if (typeof reader.result === 'string') {
                          const filename = await handleUploadRoomAsset(reader.result, 'bg-day');
                          await saveActiveSpace(
                            { background: { ...activeRoom.background, mode: 'custom', dayAsset: filename } },
                            '已应用自定义房间底图',
                          );
                        }
                      };
                      reader.readAsDataURL(f);
                    }}
                  />
                </label>
                <label className="cw-btn is-sm is-ghost" style={{ cursor: 'pointer' }} title="可选：入夜后自动切换为这张夜景底图">
                  <Moon size={12} /> {activeRoom.background.nightAsset ? '更换夜景底图' : '上传夜景底图'}
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = async () => {
                        if (typeof reader.result === 'string') {
                          const filename = await handleUploadRoomAsset(reader.result, 'bg-night');
                          await saveActiveSpace(
                            { background: { ...activeRoom.background, mode: 'custom', nightAsset: filename } },
                            '已应用夜间专属底图（入夜自动切换）',
                          );
                        }
                      };
                      reader.readAsDataURL(f);
                    }}
                  />
                </label>
                {dashboard?.builtins?.imggen ? (
                  <>
                    <button
                      type="button"
                      className="cw-btn is-sm"
                      onClick={() => setAiModal({ kind: 'bg_day', roomName: activeRoom.name })}
                    >
                      <Sparkles size={12} /> AI 现画底图
                    </button>
                    <button
                      type="button"
                      className="cw-btn is-sm is-ghost"
                      onClick={() => setAiModal({ kind: 'bg_night', roomName: activeRoom.name })}
                    >
                      <Moon size={12} /> AI 现画夜景
                    </button>
                  </>
                ) : (
                  <span className="cw-time">（在「配置 → 内置能力」开启内置生图工坊后可 AI 现画底图）</span>
                )}
                {activeRoom.background.mode === 'custom' && (
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    onClick={() => void saveActiveSpace({ background: { ...activeRoom.background, mode: 'svg' } }, '已切回 2.5D 手账矢量房间')}
                  >
                    还原矢量房间
                  </button>
                )}
              </div>
            </div>

            <div className="cw-stack-sm" style={{ gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>房间 Q 版角色贴纸（当前：{snap.sprite.label}）</span>
              <div className="cw-chips">
                <button
                  type="button"
                  className={`cw-chip${snap.state.character.mode === 'library' ? ' is-active' : ''}`}
                  onClick={() => void saveState((prev) => ({ ...prev, character: { ...prev.character, mode: 'library' } }), '优先读取人物人设卡里的 Q 版贴纸')}
                >
                  跟随人物人设卡
                </button>
                <button
                  type="button"
                  className={`cw-chip${snap.state.character.mode === 'preset' && snap.state.character.presetId === 'cat' ? ' is-active' : ''}`}
                  onClick={() => void saveState((prev) => ({ ...prev, character: { ...prev.character, mode: 'preset', presetId: 'cat' } }), '已切换为猫猫内置 Q 版预设')}
                >
                  猫猫预设
                </button>
                <button
                  type="button"
                  className={`cw-chip${snap.state.character.mode === 'preset' && snap.state.character.presetId === 'whale' ? ' is-active' : ''}`}
                  onClick={() => void saveState((prev) => ({ ...prev, character: { ...prev.character, mode: 'preset', presetId: 'whale' } }), '已切换为小鲸鱼内置 Q 版预设')}
                >
                  小鲸鱼预设
                </button>
              </div>
              {snap.state.character.mode === 'library' && snap.availableCharacters.length > 0 && (() => {
                const primaryName = snap.activeCharacterId
                  ? snap.availableCharacters.find((c) => c.id === snap.activeCharacterId)?.name
                  : undefined;
                return (
                  <select
                    className="cw-select"
                    value={snap.state.character.characterId || ''}
                    onChange={(e) => void saveState((prev) => ({
                      ...prev,
                      character: { ...prev.character, characterId: e.target.value || undefined },
                    }))}
                  >
                    <option value="">
                      {primaryName ? `跟随当前主角色（${primaryName}）` : '自动选用已配 Q 版贴纸的人物卡'}
                    </option>
                    {snap.availableCharacters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}{c.id === snap.activeCharacterId ? ' ★主角色' : ''}（已配 {c.poses.length} 个姿态）
                      </option>
                    ))}
                  </select>
                );
              })()}
              <div className="cw-time">
                {dashboard?.builtins?.wardrobe ? (
                  <>
                    可在「衣柜与素材 → 人物人设」点击「设为主角色」指定默认房间主人，并上传或 AI 现画 Q 版透明贴纸；
                    <button
                      type="button"
                      className="cw-link-btn"
                      style={{ marginLeft: 4 }}
                      onClick={() => navigate('wardrobe')}
                    >
                      去人物人设卡 →
                    </button>
                  </>
                ) : (
                  '在「配置 → 内置能力」开启「内置衣柜与素材库」后可自定义人物人设卡与 Q 版贴纸；目前可直接使用猫猫或小鲸鱼内置预设。'
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 可折叠抽屉：墙上相框挑照片 & 轮播模式 */}
      {drawerTab === 'frame' && (
        <section className="cw-card cw-stack-sm" style={{ gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <b style={{ fontSize: 13.5 }}>「{activeRoom.name}」墙上相框挂画与轮播模式</b>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {dashboard?.builtins?.imggen && galleryList.length > 0 && (
                <button
                  type="button"
                  className="cw-btn is-sm is-primary"
                  onClick={() => setFramePickerOpen(true)}
                >
                  <ImageIcon size={12} /> 按分类浏览全部（{galleryList.length}）
                </button>
              )}
              {[snap.frame.mode, activeRoom.frameMode].some((mode) => mode === 'visit_shuffle' || mode === 'starred_shuffle') && (
                <button
                  type="button"
                  className="cw-btn is-sm"
                  onClick={() => void load(activeRoom.id, `shuffle-${Date.now()}-${Math.random()}`)}
                >
                  <Shuffle size={12} /> 换一幅
                </button>
              )}
              <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setDrawerTab('none')}>收起</button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span className="cw-time">展示模式：</span>
            {(['latest', 'daily_shuffle', 'visit_shuffle', 'starred_shuffle', 'pinned'] as RoomFrameMode[]).map((m) => {
              const curMode = activeRoom.frameMode ?? (activeRoom.frameGalleryId ? 'pinned' : 'latest');
              return (
                <button
                  key={m}
                  type="button"
                  className={`cw-chip${curMode === m ? ' is-active' : ''}`}
                  title={FRAME_MODE_LABELS[m].tip}
                  onClick={() => void saveActiveSpace(
                    {
                      frameMode: m,
                      ...(m !== 'pinned' ? { frameGalleryId: undefined } : {}),
                    },
                    `已切换相框模式：${FRAME_MODE_LABELS[m].label}`,
                  )}
                >
                  {FRAME_MODE_LABELS[m].label}
                </button>
              );
            })}
          </div>

          {!dashboard?.builtins?.imggen ? (
            <div className="cw-time">
              尚未开启「内置生图工坊」。在左侧「配置 → 内置能力」开启内置生图工坊后，就能把生图相册里的任意照片挂进墙上相框啦～
            </div>
          ) : galleryList.length === 0 ? (
            <div className="cw-time">相册里还没有照片，去生图工坊拍一张就会自动挂上来啦～</div>
          ) : (() => {
            const photoFirst = [
              ...galleryList.filter((g) => !g.category || g.category === 'photo'),
              ...galleryList.filter((g) => g.category && g.category !== 'photo'),
            ];
            return (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(76px, 1fr))', gap: 8 }}>
                {photoFirst.slice(0, 12).map((g) => {
                  const thumb = galleryThumbs[g.id];
                  const active = snap.frame.galleryId === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => void saveActiveSpace({ frameGalleryId: g.id, frameMode: 'pinned' }, `已把 ${g.filename} 固定挂进相框`)}
                      title={g.prompt}
                      style={{
                        padding: 0,
                        aspectRatio: '1 / 1',
                        borderRadius: 8,
                        overflow: 'hidden',
                        border: active ? '2px solid var(--cw-accent)' : '1px solid var(--cw-border)',
                        background: 'var(--cw-surface-muted)',
                        cursor: 'pointer',
                      }}
                    >
                      {thumb ? (
                        <img src={thumb} alt={g.filename} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <ImageIcon size={18} />
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })()}
        </section>
      )}

      {/* 可折叠抽屉：管理内置热点与新增自定义交互物件 */}
      {drawerTab === 'objects' && (
        <section className="cw-card cw-stack-sm" style={{ gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <b style={{ fontSize: 13.5 }}>房间物件与自定义点击联动</b>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="cw-btn is-sm is-primary"
                onClick={() => setEditingObj({
                  id: `custom-${Date.now().toString(36)}`,
                  label: '我的小摆件',
                  visible: true,
                  x: 56,
                  y: 64,
                  scale: 1,
                  zIndex: 24,
                  badge: 'none',
                  action: { type: 'send_cue', text: '我刚摸了摸房间里的小摆件，来看看它在干嘛～' },
                })}
              >
                <Plus size={12} /> 添个新摆件
              </button>
              <button
                type="button"
                className="cw-btn is-sm is-ghost"
                onClick={() => {
                  setDrawerTab('none');
                  setEditingObj(null);
                  setPickCoordMode(false);
                }}
              >
                收起
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {activeRoom.objects.map((o) => (
              <button
                key={o.id}
                type="button"
                className={`cw-chip${editingObj?.id === o.id ? ' is-active' : ''}`}
                style={{ opacity: o.visible ? 1 : 0.55 }}
                onClick={() => {
                  setEditingObj({ ...o });
                  setPickCoordMode(false);
                }}
              >
                {o.builtinKey ? '● ' : '★ '}{o.label}
              </button>
            ))}
          </div>

          {editingObj && (
            <div
              className="cw-stack-sm"
              style={{
                gap: 10,
                padding: 12,
                borderRadius: 'var(--cw-radius-sm)',
                background: 'var(--cw-surface-muted)',
                border: '1px solid var(--cw-border)',
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                <label className="cw-field">
                  <span>物件名称</span>
                  <input
                    type="text"
                    className="cw-input"
                    value={editingObj.label}
                    onChange={(e) => setEditingObj({ ...editingObj, label: e.target.value })}
                  />
                </label>
                <label className="cw-field">
                  <span>点击后做什么</span>
                  <select
                    className="cw-select"
                    value={editingObj.action.type}
                    disabled={editingObj.action.type === 'souvenir'}
                    onChange={(e) => {
                      const t = e.target.value as RoomAction['type'];
                      let nextAct: RoomAction;
                      if (t === 'navigate') nextAct = { type: 'navigate', target: 'journal' };
                      else if (t === 'open_lightbox') nextAct = { type: 'open_lightbox' };
                      else if (t === 'room_note') nextAct = { type: 'room_note' };
                      else if (t === 'toggle_lamp') nextAct = { type: 'toggle_lamp' };
                      else if (t === 'wear_outfit') nextAct = { type: 'wear_outfit' };
                      else if (t === 'invite') nextAct = { type: 'invite', kind: 'journal' };
                      else if (t === 'open_url') nextAct = { type: 'open_url', url: 'https://' };
                      else nextAct = { type: 'send_cue', text: `点击了小房间里的「${editingObj.label}」` };
                      setEditingObj({ ...editingObj, action: nextAct });
                    }}
                  >
                    {editingObj.action.type === 'souvenir' && <option value="souvenir">查看拾物记忆（已关联拾物架）</option>}
                    <option value="navigate">跳转到工作台指定页签</option>
                    <option value="send_cue">发一条轻提示给{petName}（可联动外接插件）</option>
                    <option value="open_url">打开外部网页 / 歌单链接</option>
                    <option value="open_lightbox">大图查看墙上相框照片</option>
                    <option value="room_note">定位到房间小纸条板</option>
                    <option value="toggle_lamp">开关房间暖光台灯</option>
                    <option value="wear_outfit">前往衣柜换装</option>
                    <option value="invite">向{petName}发出快捷邀请（手记/日程/画画）</option>
                  </select>
                </label>
              </div>

              {/* 按点击动作类型显示具体参数 */}
              {editingObj.action.type === 'navigate' && (
                <label className="cw-field">
                  <span>跳转目标</span>
                  <select
                    className="cw-select"
                    value={`${editingObj.action.target}:${editingObj.action.subTab || ''}`}
                    onChange={(e) => {
                      const [target, subTab] = e.target.value.split(':');
                      setEditingObj({
                        ...editingObj,
                        action: { type: 'navigate', target, ...(subTab ? { subTab } : {}) },
                      });
                    }}
                  >
                    {NAV_TARGETS.map((nt) => (
                      <option key={`${nt.id}:${nt.subTab || ''}`} value={`${nt.id}:${nt.subTab || ''}`}>
                        {nt.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {editingObj.action.type === 'send_cue' && (
                <label className="cw-field">
                  <span>发送给{petName}的轻提示文案</span>
                  <input
                    type="text"
                    className="cw-input"
                    value={editingObj.action.text}
                    onChange={(e) => setEditingObj({ ...editingObj, action: { type: 'send_cue', text: e.target.value } })}
                  />
                </label>
              )}
              {editingObj.action.type === 'open_url' && (
                <label className="cw-field">
                  <span>外部网址（http:// 或 https://）</span>
                  <input
                    type="url"
                    className="cw-input"
                    value={editingObj.action.url}
                    onChange={(e) => setEditingObj({ ...editingObj, action: { type: 'open_url', url: e.target.value } })}
                  />
                </label>
              )}
              {editingObj.action.type === 'invite' && (
                <div className="cw-stack-sm" style={{ gap: 8 }}>
                  <label className="cw-field">
                    <span>邀请类型</span>
                    <select
                      className="cw-select"
                      value={editingObj.action.kind}
                      onChange={(e) => setEditingObj({
                        ...editingObj,
                        action: {
                          type: 'invite',
                          kind: e.target.value as 'journal' | 'plan' | 'draw',
                          ...(editingObj.action.type === 'invite' && editingObj.action.prompt ? { prompt: editingObj.action.prompt } : {}),
                        },
                      })}
                    >
                      <option value="journal">邀请写一篇生活手记</option>
                      <option value="plan">邀请规划今日日程</option>
                      <option value="draw">邀请画一张图</option>
                    </select>
                  </label>
                  {editingObj.action.kind === 'draw' && (
                    <label className="cw-field">
                      <span>想让她画什么（可选，留空由她自由发挥）</span>
                      <input
                        className="cw-input"
                        value={editingObj.action.prompt ?? ''}
                        placeholder="如：画一张你在窗边喝热可可看雨的惬意午后"
                        onChange={(e) => setEditingObj({
                          ...editingObj,
                          action: {
                            type: 'invite',
                            kind: 'draw',
                            ...(e.target.value ? { prompt: e.target.value } : {}),
                          },
                        })}
                      />
                    </label>
                  )}
                </div>
              )}

              {/* 坐标、缩放与自定义贴纸图 */}
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', fontSize: 12 }}>
                <button
                  type="button"
                  className={`cw-btn is-sm${pickCoordMode ? ' is-primary' : ''}`}
                  onClick={() => setPickCoordMode((v) => !v)}
                >
                  <MapPin size={12} /> {pickCoordMode ? '请在下方房间画布点击落点…' : `画布点选位置（${Math.round(editingObj.x)}%, ${Math.round(editingObj.y)}%）`}
                </button>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span>大小 {editingObj.scale.toFixed(1)}×</span>
                  <input
                    type="range"
                    min={0.5}
                    max={1.8}
                    step={0.1}
                    value={editingObj.scale}
                    onChange={(e) => setEditingObj({ ...editingObj, scale: Number(e.target.value) })}
                  />
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={editingObj.visible}
                    onChange={(e) => setEditingObj({ ...editingObj, visible: e.target.checked })}
                  />
                  显示在房间中
                </label>
              </div>

              {!editingObj.builtinKey && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <label className="cw-btn is-sm is-ghost" style={{ cursor: 'pointer' }}>
                    <Upload size={12} /> 上传摆件透明图
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        const reader = new FileReader();
                        reader.onload = async () => {
                          if (typeof reader.result === 'string') {
                            const filename = await handleUploadRoomAsset(reader.result, 'obj');
                            setEditingObj((cur) => (cur ? { ...cur, image: { kind: 'room_asset', ref: filename } } : cur));
                            showToast('摆件贴图已上传，点击「保存物件」生效');
                          }
                        };
                        reader.readAsDataURL(f);
                      }}
                    />
                  </label>
                  {dashboard?.builtins?.imggen && (
                    <button
                      type="button"
                      className="cw-btn is-sm"
                      onClick={() => setAiModal({ kind: 'object_sticker', objectId: editingObj.id, objectName: editingObj.label })}
                    >
                      <Sparkles size={12} /> AI 现画透明贴纸
                    </button>
                  )}
                  {editingObj.image && (
                    <span className="cw-time">已绑贴图：{editingObj.image.ref}</span>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  {!editingObj.builtinKey && activeRoom.objects.some((o) => o.id === editingObj.id) && (
                    <button
                      type="button"
                      className="cw-btn is-sm is-danger"
                      onClick={() => void handleDeleteObj(editingObj.id)}
                    >
                      <Trash2 size={12} /> 删除此摆件
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    onClick={() => {
                      setEditingObj(null);
                      setPickCoordMode(false);
                    }}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="cw-btn is-sm is-primary"
                    disabled={saving || !editingObj.label.trim()}
                    onClick={() => void handleSaveEditingObj()}
                  >
                    保存物件
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 可折叠抽屉：内置可爱手账风摆件贴纸库（一键摆进房间 + 自动开启拖拽） */}
      {drawerTab === 'props' && (
        <section className="cw-card cw-stack-sm" style={{ gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <b style={{ fontSize: 13.5 }}>手账小摆件贴纸库（点一下直接摆进房间，并可鼠标拖拽定位）</b>
              <div className="cw-time">摆进去之后可在「物件与联动」里自由改写它的点击动作、上传自定义贴图或 AI 现画替换。</div>
            </div>
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setDrawerTab('none')}>
              收起
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))', gap: 8 }}>
            {BUILTIN_ROOM_PROPS.map((prop) => (
              <button
                key={prop.id}
                type="button"
                disabled={saving}
                onClick={() => void handleAddBuiltinProp(prop)}
                style={{
                  padding: '8px 6px',
                  borderRadius: 10,
                  border: '1px solid var(--cw-border)',
                  background: 'var(--cw-surface-muted)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 4,
                  color: 'var(--cw-ink)',
                }}
              >
                <RoomPropSvg propId={prop.id} size={52} />
                <span style={{ fontSize: 11.5, fontWeight: 600 }}>{prop.label}</span>
                <span className="cw-time" style={{ fontSize: 10.5 }}>{prop.desc}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 可折叠抽屉：自定义房间位置点位（支持拖拽对齐自定义底图 + 日程关键词自动联动） */}
      {drawerTab === 'spots' && (
        <section className="cw-card cw-stack-sm" style={{ gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <b style={{ fontSize: 13.5 }}>房间角落位置管理（内置 5 个 + 可自定义任意扩展）</b>
              <div className="cw-time">开启「装修布局」后，可直接用鼠标拖动蓝色位置锚点微调角色站位（换了自定义底图也能精准对齐）。</div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="cw-btn is-sm is-primary"
                onClick={() => {
                  const id = `spot-${Date.now().toString(36).slice(-5)}`;
                  openEditSpot({
                    id,
                    label: '新角落',
                    builtin: false,
                    isAway: false,
                    x: 56,
                    y: 72,
                    scale: 1,
                    defaultPose: 'idle',
                    keywords: [],
                  });
                }}
              >
                <Plus size={12} /> 新增位置
              </button>
              <button
                type="button"
                className="cw-btn is-sm is-ghost"
                onClick={() => {
                  setDrawerTab('none');
                  setEditingSpot(null);
                }}
              >
                收起
              </button>
            </div>
          </div>

          <div className="cw-chips">
            {activeRoom.spots.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`cw-chip${editingSpot?.id === s.id ? ' is-active' : ''}`}
                onClick={() => openEditSpot(s)}
              >
                {s.builtin ? '● ' : '★ '}{s.label}
                {!s.isAway && <span className="cw-chip-count">{Math.round(s.x)}%,{Math.round(s.y)}%</span>}
              </button>
            ))}
          </div>

          {editingSpot && (
            <div
              className="cw-stack-sm"
              style={{
                gap: 10,
                padding: 12,
                borderRadius: 'var(--cw-radius-sm)',
                background: 'var(--cw-surface-muted)',
                border: '1px solid var(--cw-border)',
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8 }}>
                <label className="cw-field">
                  <span>位置名称</span>
                  <input
                    type="text"
                    className="cw-input"
                    value={editingSpot.label}
                    placeholder="如：猫爬架 / 游戏角 / 飘窗"
                    onChange={(e) => setEditingSpot({ ...editingSpot, label: e.target.value })}
                  />
                </label>
                <label className="cw-field">
                  <span>落位默认姿态</span>
                  <select
                    className="cw-select"
                    value={editingSpot.defaultPose}
                    onChange={(e) => setEditingSpot({ ...editingSpot, defaultPose: e.target.value })}
                  >
                    {snap.activeCharacterPoses.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}{!p.builtin ? '（自定义）' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                {!editingSpot.isAway && (
                  <label className="cw-field">
                    <span>人物缩放（{editingSpot.scale.toFixed(2)}x）</span>
                    <input
                      type="range"
                      min={0.5}
                      max={1.6}
                      step={0.05}
                      value={editingSpot.scale}
                      onChange={(e) => setEditingSpot({ ...editingSpot, scale: Number(e.target.value) })}
                    />
                  </label>
                )}
              </div>

              <label className="cw-field">
                <span>日程自动联动关键词（逗号分隔，当今日日程活动或地点命中这些词时自动落位到此）</span>
                <input
                  type="text"
                  className="cw-input"
                  placeholder="如：游戏,开黑,手柄,Switch"
                  value={spotKeywordsText}
                  onChange={(e) => setSpotKeywordsText(e.target.value)}
                />
              </label>

              {!editingSpot.builtin && (
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(editingSpot.isAway)}
                    onChange={(e) => setEditingSpot({ ...editingSpot, isAway: e.target.checked })}
                  />
                  <span>属于「外出离房」点位（落位到此将隐藏室内角色并展示桌上外出留言纸条）</span>
                </label>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {!editingSpot.isAway && (
                    <button
                      type="button"
                      className="cw-btn is-sm is-ghost"
                      onClick={() => {
                        setDecorateMode(true);
                        showToast(`已开启拖拽微调，请在下方房间画布拖动「${editingSpot.label || '新角落'}」锚点定位`);
                        canvasRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }}
                    >
                      <Move size={12} /> 开启拖拽微调坐标（当前 {Math.round(editingSpot.x)}%, {Math.round(editingSpot.y)}%）
                    </button>
                  )}
                  {!editingSpot.builtin && activeRoom.spots.some((s) => s.id === editingSpot.id) && (
                    <button
                      type="button"
                      className="cw-btn is-sm is-danger"
                      onClick={() => void handleDeleteSpot(editingSpot.id)}
                    >
                      <Trash2 size={12} /> 删除此位置
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setEditingSpot(null)}>
                    取消
                  </button>
                  <button
                    type="button"
                    className="cw-btn is-sm is-primary"
                    disabled={saving || !editingSpot.label.trim()}
                    onClick={() => void handleSaveEditingSpot()}
                  >
                    保存位置
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 核心 16:9 2.5D 小房间沉浸画布 */}
      <section
        ref={canvasRef}
        className="cw-card"
        style={{
          padding: 0,
          overflow: 'hidden',
          position: 'relative',
          aspectRatio: '16 / 9',
          width: '100%',
          maxHeight: '64vh',
          cursor: pickCoordMode ? 'crosshair' : decorateMode ? 'grab' : 'default',
          outline: decorateMode ? '2px dashed var(--cw-accent)' : 'none',
          outlineOffset: -2,
          userSelect: 'none',
          touchAction: decorateMode ? 'none' : 'auto',
        }}
        onClick={(e) => {
          if (decorateMode) {
            setSelectedDecorId('');
            return;
          }
          if (!pickCoordMode || !editingObj) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const x = Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100));
          const y = Math.max(8, Math.min(92, ((e.clientY - rect.top) / rect.height) * 100));
          setEditingObj({ ...editingObj, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
          setPickCoordMode(false);
        }}
      >
        {/* 装修布局模式顶部浮条 + 选中物件微调条；非装修模式右上角悬浮快捷全屏按钮 */}
        {!decorateMode && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setImmersiveOpen(true);
              setStageZoom(1);
              setStagePan({ x: 0, y: 0 });
            }}
            title="全屏沉浸放大查看（支持滚轮缩放与平移）"
            style={{
              position: 'absolute',
              top: 10,
              right: 10,
              zIndex: 42,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px 9px',
              borderRadius: 999,
              border: '1px solid rgba(255, 255, 255, 0.35)',
              background: 'rgba(28, 24, 22, 0.56)',
              color: '#FFFDF8',
              fontSize: 11.5,
              cursor: 'pointer',
              backdropFilter: 'blur(4px)',
            }}
          >
            <Maximize2 size={12} /> 放大
          </button>
        )}
        {decorateMode && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              top: 10,
              left: 10,
              right: 10,
              zIndex: 55,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              padding: '6px 10px',
              borderRadius: 10,
              background: 'rgba(24, 28, 40, 0.84)',
              color: '#fff',
              backdropFilter: 'blur(6px)',
              fontSize: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <Move size={13} />
              <span><b>装修布局中</b> · 直接拖动物件或蓝色位置锚点，松手自动保存</span>
            </div>
            {selectedDecorObj && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                <span style={{ opacity: 0.88 }}>选中「{selectedDecorObj.label.split('·')[0].trim()}」</span>
                <button
                  type="button"
                  className="cw-room-decor-btn"
                  onClick={() => handleNudgeSelectedObj({ scale: Math.max(0.4, Math.round((selectedDecorObj.scale - 0.12) * 100) / 100) })}
                  title="缩小"
                >
                  −
                </button>
                <span style={{ minWidth: 36, textAlign: 'center', color: '#ffffff' }}>{selectedDecorObj.scale.toFixed(1)}x</span>
                <button
                  type="button"
                  className="cw-room-decor-btn"
                  onClick={() => handleNudgeSelectedObj({ scale: Math.min(2.2, Math.round((selectedDecorObj.scale + 0.12) * 100) / 100) })}
                  title="放大"
                >
                  +
                </button>
                <button
                  type="button"
                  className="cw-room-decor-btn"
                  onClick={() => handleNudgeSelectedObj({ zIndex: Math.max(2, selectedDecorObj.zIndex - 2) })}
                  title="下移图层"
                >
                  <Layers size={11} /> 后移
                </button>
                <button
                  type="button"
                  className="cw-room-decor-btn"
                  onClick={() => handleNudgeSelectedObj({ zIndex: Math.min(50, selectedDecorObj.zIndex + 2) })}
                  title="上移图层"
                >
                  <Layers size={11} /> 前移
                </button>
                <button
                  type="button"
                  className="cw-room-decor-btn"
                  onClick={() => {
                    setEditingObj({ ...selectedDecorObj });
                    setDrawerTab('objects');
                  }}
                >
                  编辑联动
                </button>
                {!selectedDecorObj.builtinKey && (
                  <button
                    type="button"
                    className="cw-room-decor-btn is-danger"
                    title="删除此摆件"
                    onClick={() => {
                      void handleDeleteObj(selectedDecorObj.id);
                      setSelectedDecorId('');
                    }}
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <RoomSceneSvg
          theme={activeRoom.theme}
          layoutPreset={activeRoom.layoutPreset}
          phase={snap.env.phase}
          weatherKind={snap.env.weatherKind}
          lampOn={snap.env.lampOn}
          frameDataUrl={snap.frame.dataUrl}
          customBgDataUrl={snap.backgroundDataUrl}
        />

        {/* 可交互物件与热点层（支持内置手账摆件、上传/AI去底贴纸与文字热点；装修模式下鼠标自由拖拽） */}
        {activeRoom.objects
          .filter((o) => o.visible)
          .map((obj) => {
            const draggingMe = dragState?.kind === 'object' && dragState.id === obj.id;
            const posX = draggingMe ? dragState.x : obj.x;
            const posY = draggingMe ? dragState.y : obj.y;
            const customImg = obj.image?.kind === 'room_asset'
              ? snap.links.customAssetDataUrls[obj.image.ref]
              : obj.image?.kind === 'gallery'
                ? snap.links.customAssetDataUrls[`gal:${obj.image.ref}`]
                : undefined;
            const builtinPropId = obj.image?.kind === 'builtin' ? obj.image.ref : undefined;
            const badge = badgeTextFor(obj);
            const isSelected = editingObj?.id === obj.id || (decorateMode && selectedDecorId === obj.id);
            return (
              <button
                key={obj.id}
                type="button"
                disabled={pickCoordMode}
                onPointerDown={(e) => handleStartDrag(e, 'object', obj.id, obj.x, obj.y)}
                onPointerMove={handleMoveDrag}
                onPointerUp={(e) => void handleEndDrag(e)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (decorateMode) {
                    setSelectedDecorId(obj.id);
                    return;
                  }
                  void runObjectAction(obj);
                }}
                title={decorateMode ? `拖动调整「${obj.label}」位置，点击可微调大小与层级` : `${obj.label}${badge ? `（${badge}）` : ''}`}
                style={{
                  position: 'absolute',
                  left: `${posX}%`,
                  top: `${posY}%`,
                  transform: `translate(-50%, -50%) scale(${obj.scale})`,
                  zIndex: draggingMe ? 50 : obj.zIndex,
                  border: isSelected ? '2px dashed var(--cw-accent)' : decorateMode ? '1px dashed rgba(120,95,72,0.45)' : 'none',
                  borderRadius: 10,
                  background: isSelected ? 'rgba(255, 255, 255, 0.22)' : 'transparent',
                  padding: 4,
                  cursor: pickCoordMode ? 'crosshair' : decorateMode ? (draggingMe ? 'grabbing' : 'grab') : 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 3,
                }}
              >
                {obj.action.type === 'souvenir' && !customImg ? (
                  <SouvenirBadge label={obj.label} icon={snap.links.souvenirIcons?.[obj.action.keepsakeId]} />
                ) : builtinPropId ? (
                  <div style={{ filter: 'drop-shadow(0 5px 8px rgba(40, 30, 20, 0.24))' }}>
                    <RoomPropSvg propId={builtinPropId} size={74} />
                  </div>
                ) : customImg ? (
                  <img
                    src={customImg}
                    alt={obj.label}
                    draggable={false}
                    style={{
                      width: 78,
                      height: 78,
                      objectFit: 'contain',
                      filter: 'drop-shadow(0 5px 8px rgba(40, 30, 20, 0.25))',
                    }}
                  />
                ) : (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '3px 9px',
                      borderRadius: 999,
                      fontSize: 11,
                      fontWeight: 600,
                      color: 'var(--cw-ink)',
                      background: 'rgba(255, 252, 246, 0.86)',
                      border: '1px solid rgba(120, 95, 72, 0.28)',
                      boxShadow: '0 2px 8px rgba(45, 32, 20, 0.14)',
                      backdropFilter: 'blur(4px)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span>{obj.label.split('·')[0].trim()}</span>
                    {badge && (
                      <span style={{ color: 'var(--cw-accent)', fontWeight: 700 }}>{badge}</span>
                    )}
                    {obj.action.type === 'open_url' && <ExternalLink size={10} />}
                  </span>
                )}
                {(builtinPropId || customImg) && badge && (
                  <span
                    style={{
                      padding: '1px 7px',
                      borderRadius: 999,
                      fontSize: 10,
                      fontWeight: 600,
                      color: 'var(--cw-accent)',
                      background: 'rgba(255, 252, 246, 0.9)',
                      border: '1px solid rgba(120, 95, 72, 0.22)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}

        {/* 装修模式下展示当前房间所有室内角色落位点锚点（含尚未保存的新增草稿位置，拖动即微调站位） */}
        {decorateMode && [
          ...activeRoom.spots.filter((s) => !s.isAway).map((s) => ({ spot: s, isDraft: false })),
          ...(editingSpot && !editingSpot.isAway && !activeRoom.spots.some((s) => s.id === editingSpot.id)
            ? [{ spot: editingSpot, isDraft: true }]
            : []),
        ].map(({ spot: spotCfg, isDraft }) => {
            const draggingMe = dragState?.kind === 'spot' && dragState.id === spotCfg.id;
            const sx = draggingMe ? dragState.x : spotCfg.x;
            const sy = draggingMe ? dragState.y : spotCfg.y;
            const isCurrent = isPetInThisRoom && snap.presence.spot === spotCfg.id;
            return (
              <button
                key={`anchor-${spotCfg.id}`}
                type="button"
                onPointerDown={(e) => handleStartDrag(e, 'spot', spotCfg.id, spotCfg.x, spotCfg.y)}
                onPointerMove={handleMoveDrag}
                onPointerUp={(e) => void handleEndDrag(e)}
                onClick={(e) => e.stopPropagation()}
                title={
                  isDraft
                    ? `拖动调整新位置「${spotCfg.label || '新角落'}」坐标，满意后点上方「保存位置」`
                    : `拖动调整角色在「${spotCfg.label}」的站位坐标；轻点可编辑关键词与默认姿态`
                }
                style={{
                  position: 'absolute',
                  left: `${sx}%`,
                  top: `${sy}%`,
                  transform: 'translate(-50%, -50%)',
                  zIndex: draggingMe ? 54 : isDraft ? 50 : 45,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '4px 9px',
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#fff',
                  background: isDraft
                    ? 'rgba(234, 88, 12, 0.95)'
                    : isCurrent
                      ? 'rgba(99, 102, 241, 0.94)'
                      : 'rgba(59, 130, 246, 0.88)',
                  border: isDraft ? '2px dashed #fff' : '2px solid #fff',
                  boxShadow: '0 4px 12px rgba(24, 34, 64, 0.34)',
                  cursor: draggingMe ? 'grabbing' : 'grab',
                  whiteSpace: 'nowrap',
                }}
              >
                <MapPin size={11} /> {isDraft ? `[新] ${spotCfg.label || '新角落'}` : spotCfg.label}
              </button>
            );
          })}

        {/* 透明底 Q 版角色本体（或外出时书桌上的外出留言纸条） */}
        {charCoords ? (
          <div
            style={{
              position: 'absolute',
              left: `${charCoords.x}%`,
              top: `${charCoords.y}%`,
              transform: `translate(-50%, -78%) scale(${charCoords.scale})`,
              zIndex: 30,
              transition: activeSpotDrag ? 'none' : 'left 0.7s ease, top 0.7s ease',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              pointerEvents: pickCoordMode || decorateMode ? 'none' : 'auto',
              opacity: decorateMode ? 0.75 : 1,
            }}
          >
            {/* 角色头上轻状态气泡 */}
            <div
              style={{
                marginBottom: 4,
                padding: '3px 10px',
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 600,
                background: 'rgba(255, 252, 247, 0.92)',
                color: 'var(--cw-ink)',
                border: '1px solid rgba(140, 105, 80, 0.24)',
                boxShadow: '0 3px 10px rgba(40, 28, 18, 0.14)',
                maxWidth: 220,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {snap.presence.pose === 'sleep' ? 'Zzz… ' : ''}{snap.presence.activity || snap.presence.statusText}
            </div>
            {snap.sprite.dataUrl ? (
              <img
                src={snap.sprite.dataUrl}
                alt={petName}
                style={{
                  width: 'clamp(108px, 17vw, 178px)',
                  height: 'clamp(108px, 17vw, 178px)',
                  objectFit: 'contain',
                  filter: 'drop-shadow(0 8px 12px rgba(42, 30, 20, 0.28))',
                  display: 'block',
                }}
              />
            ) : (
              <div
                style={{
                  width: 84,
                  height: 84,
                  borderRadius: '50%',
                  background: 'var(--cw-surface)',
                  border: '2px solid var(--cw-accent)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                {petName}
              </div>
            )}
          </div>
        ) : !isPetInThisRoom ? (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 14,
              transform: 'translateX(-50%)',
              zIndex: 35,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              padding: '7px 14px',
              borderRadius: 999,
              background: 'rgba(255, 251, 244, 0.92)',
              color: 'var(--cw-ink)',
              border: '1px solid rgba(140, 105, 80, 0.28)',
              boxShadow: '0 6px 18px rgba(40, 28, 16, 0.16)',
              fontSize: 12,
              backdropFilter: 'blur(6px)',
              maxWidth: '92%',
            }}
          >
            <span>
              🐾 {petName}此刻在「<b>{snap.presence.roomName}</b> · {snap.presence.spotLabel}」
            </span>
            <button
              type="button"
              className="cw-btn is-sm is-primary"
              onClick={() => void handleSwitchRoom(snap.occupiedRoomId)}
            >
              去找{petName} →
            </button>
            {activeRoom.spots.some((s) => !s.isAway) && (
              <button
                type="button"
                className="cw-btn is-sm is-ghost"
                disabled={saving}
                onClick={() => {
                  const first = activeRoom.spots.find((s) => !s.isAway);
                  if (first) handleMoveSpot(first.id, activeRoom.id);
                }}
              >
                请{petName}来这间房
              </button>
            )}
          </div>
        ) : (
          <div
            style={{
              position: 'absolute',
              left: '50%',
              top: '54%',
              transform: 'translate(-50%, -50%) rotate(-2deg)',
              zIndex: 30,
              padding: '12px 18px',
              borderRadius: 10,
              background: '#FFF8D6',
              color: '#5C442B',
              border: '1px solid #DFC484',
              boxShadow: '0 8px 20px rgba(40, 28, 16, 0.18)',
              maxWidth: '72%',
              fontSize: 13,
              lineHeight: 1.5,
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: 4 }}>✉️ 留在桌上的外出纸条</div>
            <div>{snap.presence.awayNote || `${petName}出门玩去啦，一会儿回来～`}</div>
          </div>
        )}
      </section>

      {/* 下方两栏互动区：左栏切换角落与联动入口，右栏房间小纸条板 */}
      <div className="cw-grid-2" style={{ gap: 12 }}>
        <section className="cw-card cw-stack-sm" style={{ gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <b style={{ fontSize: 13.5 }}>「{activeRoom.name}」角落与实时联动</b>
            <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
              <button
                type="button"
                className={`cw-btn is-sm${snap.presence.source !== 'manual' ? ' is-primary' : ' is-ghost'}`}
                disabled={saving || snap.presence.source !== 'manual'}
                onClick={() => handleMoveSpot('auto')}
                title="按今日日程与作息自动切换角色所在房间、角落与姿态"
              >
                自动跟随日程
              </button>
              <button
                type="button"
                className={`cw-btn is-sm${snap.presence.source === 'manual' ? ' is-primary' : ' is-ghost'}`}
                disabled={saving || snap.presence.source === 'manual'}
                onClick={() => handleMoveSpot(snap.presence.spot, snap.presence.roomId)}
                title="锁定为手动停留模式，自由挑选角落与姿态预览"
              >
                手动停留 / 预览
              </button>
            </div>
          </div>

          <div className="cw-time">
            {snap.presence.source === 'manual'
              ? `当前处于「手动停留 / 预览」（${snap.presence.roomName} · ${snap.presence.spotLabel}）：点击下方角落或姿态可即时切换；点右上「自动跟随日程」可随时恢复。`
              : `当前处于「自动跟随日程」：正按今日日程落位在「${snap.presence.roomName} · ${snap.presence.spotLabel}」，点任意角落即可切为手动预览。`}
          </div>

          <div className="cw-chips">
            {activeRoom.spots.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`cw-chip${isPetInThisRoom && snap.presence.spot === m.id ? ' is-active' : ''}`}
                disabled={saving}
                onClick={() => handleMoveSpot(m.id, activeRoom.id)}
              >
                {m.label}
              </button>
            ))}
          </div>

          {snap.presence.source === 'manual' && !snap.presence.isAway && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12 }}>
              <span className="cw-time">预览姿态：</span>
              {snap.activeCharacterPoses.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`cw-chip${snap.presence.pose === p.id ? ' is-active' : ''}`}
                  disabled={saving}
                  onClick={() => handlePreviewPose(p.id)}
                  title={p.hasSprite ? undefined : '该姿态尚未上传贴纸，预览时将自动回退到站立贴纸'}
                >
                  {p.label}{!p.builtin ? ' ★' : ''}
                </button>
              ))}
            </div>
          )}
          <div style={{ fontSize: 12.5, color: 'var(--cw-ink-2)', lineHeight: 1.6 }}>
            {snap.links.latestJournalText && (
              <div>
                <b>最近手记（{snap.links.latestJournalDate}）：</b>{snap.links.latestJournalText}
                {snap.links.latestJournalText.length >= 80 ? '…' : ''}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
              <button type="button" className="cw-btn is-sm is-ghost" onClick={() => navigate('journal')}>
                去生活手记
              </button>
              <button type="button" className="cw-btn is-sm is-ghost" onClick={() => navigate('schedule')}>
                看今日日程
              </button>
              {dashboard?.builtins?.wardrobe && (
                <button type="button" className="cw-btn is-sm is-ghost" onClick={() => navigate('wardrobe')}>
                  去衣柜换装
                </button>
              )}
              {dashboard?.builtins?.imggen && (
                <button type="button" className="cw-btn is-sm is-ghost" onClick={() => navigate('imggen', { subTab: 'gallery' })}>
                  翻历史相册
                </button>
              )}
            </div>
          </div>
        </section>

        <section id="cw-room-notes-card" className="cw-card cw-stack-sm" style={{ gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <b style={{ fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <StickyNote size={14} /> 书桌小纸条板
              {newNotesCount > 0 && <span className="cw-pill tone-warn">刚收到 {newNotesCount} 张新纸条</span>}
            </b>
            <span className="cw-time">共 {snap.state.notes.length} 张</span>
          </div>

          <form onSubmit={(e) => void handleAddNote(e)} style={{ display: 'flex', gap: 6 }}>
            <input
              type="text"
              className="cw-input"
              maxLength={200}
              placeholder={`在书桌上留一张小纸条给${petName}看…`}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
            />
            <button type="submit" className="cw-btn is-sm is-primary" disabled={addingNote || !noteInput.trim()}>
              <Send size={12} /> 贴上
            </button>
          </form>

          {snap.state.notes.length === 0 ? (
            <div className="cw-time">桌上还没有纸条；写一句留言贴上去，{petName}进房间时就能看到～</div>
          ) : (
            <div className="cw-stack-sm" style={{ gap: 6, maxHeight: 170, overflowY: 'auto' }}>
              {snap.state.notes.slice(0, 8).map((n) => (
                <div
                  key={n.id}
                  style={{
                    padding: '7px 10px',
                    borderRadius: 8,
                    background: n.by === 'companion' ? 'var(--cw-accent-soft, var(--cw-surface-muted))' : 'var(--cw-surface-muted)',
                    border: '1px solid var(--cw-border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 8,
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <span className="cw-time" style={{ marginRight: 6 }}>
                      {n.by === 'companion' ? petName : '你'} · {formatShortTime(n.at)}
                    </span>
                    <span>{n.text}</span>
                  </div>
                  <button
                    type="button"
                    className="cw-link-btn"
                    title="撕下这张纸条"
                    onClick={() => void handleDeleteNote(n.id)}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 全屏沉浸放大视口（独立蒙层，顶部留足客户端标题栏安全区，不复用灯箱 img 限制以确保底图严格居中） */}
      {immersiveOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 999,
            padding: '52px 18px 18px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            background: 'rgba(18, 15, 13, 0.92)',
            backdropFilter: 'blur(6px)',
          }}
          onClick={() => {
            setImmersiveOpen(false);
            setStageZoom(1);
            setStagePan({ x: 0, y: 0 });
          }}
        >
          {/* 悬浮极简顶栏 */}
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(96vw, 1320px)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
              padding: '7px 12px',
              borderRadius: 12,
              background: 'rgba(30, 26, 23, 0.88)',
              border: '1px solid rgba(255, 255, 255, 0.16)',
              color: '#FAF4EC',
              fontSize: 12.5,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 700 }}>🏠 {activeRoom.name}</span>
              {snap.roomsSummary.length > 1 && snap.roomsSummary.map((rm) => (
                <button
                  key={`fs-rm-${rm.id}`}
                  type="button"
                  className="cw-room-decor-btn"
                  style={rm.id === snap.viewingRoomId ? { background: 'var(--cw-accent)', color: '#fff', borderColor: 'var(--cw-accent)' } : undefined}
                  onClick={() => void handleSwitchRoom(rm.id)}
                >
                  {rm.isOccupied ? '🐾 ' : ''}{rm.name}
                </button>
              ))}
              {!isPetInThisRoom && (
                <button
                  type="button"
                  className="cw-room-decor-btn"
                  onClick={() => void handleSwitchRoom(snap.occupiedRoomId)}
                >
                  去找{petName} →
                </button>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="cw-room-decor-btn" onClick={handleToggleLamp}>
                <LampDesk size={12} /> {snap.env.lampOn ? '关灯' : '开灯'}
              </button>
              <button
                type="button"
                className="cw-room-decor-btn"
                title="缩小"
                onClick={() => setStageZoom((z) => {
                  const next = Math.max(1, Math.round((z - 0.25) * 100) / 100);
                  if (next <= 1) setStagePan({ x: 0, y: 0 });
                  return next;
                })}
              >
                <ZoomOut size={12} />
              </button>
              <span style={{ minWidth: 42, textAlign: 'center', color: '#fff' }}>{Math.round(stageZoom * 100)}%</span>
              <button
                type="button"
                className="cw-room-decor-btn"
                title="放大"
                onClick={() => setStageZoom((z) => Math.min(2.5, Math.round((z + 0.25) * 100) / 100))}
              >
                <ZoomIn size={12} />
              </button>
              <button
                type="button"
                className="cw-room-decor-btn"
                onClick={() => {
                  setStageZoom(1);
                  setStagePan({ x: 0, y: 0 });
                }}
              >
                1:1
              </button>
              <button
                type="button"
                className="cw-room-decor-btn"
                onClick={() => {
                  setImmersiveOpen(false);
                  setStageZoom(1);
                  setStagePan({ x: 0, y: 0 });
                }}
              >
                <Minimize2 size={12} /> 退出全屏 (Esc)
              </button>
            </div>
          </div>

          {/* 沉浸缩放画布视口 */}
          <div
            onClick={(e) => e.stopPropagation()}
            onWheel={(e: ReactWheelEvent<HTMLDivElement>) => {
              e.preventDefault();
              setStageZoom((z) => {
                const next = Math.max(1, Math.min(2.5, Math.round((z + (e.deltaY < 0 ? 0.18 : -0.18)) * 100) / 100));
                if (next <= 1) setStagePan({ x: 0, y: 0 });
                return next;
              });
            }}
            onPointerDown={(e) => {
              if (stageZoom <= 1) return;
              if ((e.target as HTMLElement).closest('button')) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              setPanDrag({ startX: e.clientX, startY: e.clientY, origX: stagePan.x, origY: stagePan.y });
            }}
            onPointerMove={(e) => {
              if (!panDrag) return;
              setStagePan({
                x: panDrag.origX + (e.clientX - panDrag.startX),
                y: panDrag.origY + (e.clientY - panDrag.startY),
              });
            }}
            onPointerUp={(e) => {
              if (!panDrag) return;
              if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
              setPanDrag(null);
            }}
            style={{
              width: 'min(96vw, 1320px)',
              flex: 1,
              minHeight: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              borderRadius: 16,
              cursor: stageZoom > 1 ? (panDrag ? 'grabbing' : 'grab') : 'default',
            }}
          >
            <div
              style={{
                position: 'relative',
                width: 'min(96vw, 1320px, calc((100vh - 132px) * 16 / 9))',
                aspectRatio: '16 / 9',
                flexShrink: 0,
                borderRadius: 14,
                overflow: 'hidden',
                boxShadow: '0 20px 60px rgba(0, 0, 0, 0.55)',
                transform: `translate(${stagePan.x}px, ${stagePan.y}px) scale(${stageZoom})`,
                transformOrigin: 'center center',
                transition: panDrag ? 'none' : 'transform 0.1s ease-out',
                userSelect: 'none',
              }}
            >
              <RoomSceneSvg
                theme={activeRoom.theme}
                layoutPreset={activeRoom.layoutPreset}
                phase={snap.env.phase}
                weatherKind={snap.env.weatherKind}
                lampOn={snap.env.lampOn}
                frameDataUrl={snap.frame.dataUrl}
                customBgDataUrl={snap.backgroundDataUrl}
              />
              {activeRoom.objects
                .filter((o) => o.visible)
                .map((obj) => {
                  const customImg = obj.image?.kind === 'room_asset'
                    ? snap.links.customAssetDataUrls[obj.image.ref]
                    : obj.image?.kind === 'gallery'
                      ? snap.links.customAssetDataUrls[`gal:${obj.image.ref}`]
                      : undefined;
                  const builtinPropId = obj.image?.kind === 'builtin' ? obj.image.ref : undefined;
                  const badge = badgeTextFor(obj);
                  return (
                    <button
                      key={`fs-obj-${obj.id}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void runObjectAction(obj);
                      }}
                      title={`${obj.label}${badge ? `（${badge}）` : ''}`}
                      style={{
                        position: 'absolute',
                        left: `${obj.x}%`,
                        top: `${obj.y}%`,
                        transform: `translate(-50%, -50%) scale(${obj.scale})`,
                        zIndex: obj.zIndex,
                        border: 'none',
                        borderRadius: 10,
                        background: 'transparent',
                        padding: 4,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 3,
                      }}
                    >
                      {obj.action.type === 'souvenir' && !customImg ? (
                        <SouvenirBadge label={obj.label} icon={snap.links.souvenirIcons?.[obj.action.keepsakeId]} />
                      ) : builtinPropId ? (
                        <div style={{ filter: 'drop-shadow(0 5px 8px rgba(40, 30, 20, 0.24))' }}>
                          <RoomPropSvg propId={builtinPropId} size={86} />
                        </div>
                      ) : customImg ? (
                        <img
                          src={customImg}
                          alt={obj.label}
                          draggable={false}
                          style={{
                            width: 90,
                            height: 90,
                            objectFit: 'contain',
                            filter: 'drop-shadow(0 5px 8px rgba(40, 30, 20, 0.25))',
                          }}
                        />
                      ) : (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '3px 10px',
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 600,
                            color: 'var(--cw-ink)',
                            background: 'rgba(255, 252, 246, 0.88)',
                            border: '1px solid rgba(120, 95, 72, 0.28)',
                            boxShadow: '0 2px 8px rgba(45, 32, 20, 0.14)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <span>{obj.label.split('·')[0].trim()}</span>
                          {badge && <span style={{ color: 'var(--cw-accent)', fontWeight: 700 }}>{badge}</span>}
                        </span>
                      )}
                    </button>
                  );
                })}
              {charCoords && (
                <div
                  style={{
                    position: 'absolute',
                    left: `${charCoords.x}%`,
                    top: `${charCoords.y}%`,
                    transform: `translate(-50%, -78%) scale(${charCoords.scale})`,
                    zIndex: 30,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                  }}
                >
                  <div
                    style={{
                      marginBottom: 4,
                      padding: '4px 12px',
                      borderRadius: 999,
                      fontSize: 12.5,
                      fontWeight: 600,
                      background: 'rgba(255, 252, 247, 0.94)',
                      color: 'var(--cw-ink)',
                      border: '1px solid rgba(140, 105, 80, 0.24)',
                      boxShadow: '0 3px 10px rgba(40, 28, 18, 0.16)',
                      maxWidth: 260,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {snap.presence.pose === 'sleep' ? 'Zzz… ' : ''}{snap.presence.activity || snap.presence.statusText}
                  </div>
                  {snap.sprite.dataUrl && (
                    <img
                      src={snap.sprite.dataUrl}
                      alt={petName}
                      draggable={false}
                      style={{
                        width: 'clamp(132px, 19vw, 224px)',
                        height: 'clamp(132px, 19vw, 224px)',
                        objectFit: 'contain',
                        filter: 'drop-shadow(0 10px 14px rgba(42, 30, 20, 0.3))',
                        display: 'block',
                      }}
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 多房间新建 / 管理弹窗 */}
      {spaceModal && (
        <RoomSpaceModal
          mode={spaceModal}
          rooms={snap.roomsSummary}
          defaultTheme={activeRoom.theme}
          imggenEnabled={Boolean(dashboard?.builtins?.imggen)}
          saving={saving}
          onCancel={() => setSpaceModal(null)}
          onCreate={handleCreateSpace}
          onUpdate={handleUpdateSpaceMeta}
          onDelete={handleDeleteSpace}
          onReorder={handleReorderSpaces}
        />
      )}

      {souvenirId && (
        <KeepsakeMemory ctx={ctx} id={souvenirId} close={() => setSouvenirId('')}
          openTrip={(targetId) => navigate('outing', { subTab: 'trips', targetId })}
          visitShelf={() => navigate('outing', { subTab: 'keepsakes' })}
          ai={dashboard?.builtins?.imggen === true}
          saveSticker={async (dataUrl) => {
            await ctx.invoke('outing_keepsake_set_sticker', [{ keepsakeId: souvenirId, dataUrl }]);
            await Promise.all([load(), refreshDashboard()]);
          }}
          onRemoved={async () => {
            if (editingObj?.action.type === 'souvenir' && editingObj.action.keepsakeId === souvenirId) setEditingObj(null);
            await Promise.all([load(), refreshDashboard()]);
          }} />
      )}

      {diningProp && (
        <DiningPropMemory
          ctx={ctx}
          dishId={diningProp.dishId}
          label={diningProp.label}
          cueText={diningProp.cueText}
          petName={petName}
          close={() => setDiningProp(null)}
          onSendCue={async (text) => {
            const res = await ctx.invoke<{ delivered: boolean }>('room_send_cue', [text]);
            showToast(res?.delivered ? `已把「${diningProp.label}」的想吃信号发给${petName}` : '轻互动已记录');
          }}
          onOpenMenu={(dishName) => navigate('dining', { subTab: 'menu', targetId: dishName })}
          onOpenMeal={(date, mealId) => navigate('dining', { subTab: 'meals', date, targetId: mealId })}
        />
      )}

      {/* 相框大图灯箱 */}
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
            <img src={lightbox.url} alt={lightbox.title} style={{ maxHeight: '76vh' }} />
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
              <div style={{ fontWeight: 600 }}>{lightbox.title}</div>
              {lightbox.subtitle && <div style={{ color: 'var(--cw-ink-2)', marginTop: 3 }}>{lightbox.subtitle}</div>}
            </div>
          </div>
        </div>
      )}

      {/* 复用生图工坊的 AI 现画贴纸 / 房间日夜底图弹窗 */}
      {aiModal && (
        <AiStickerModal
          ctx={ctx}
          title={
            aiModal.kind === 'object_sticker'
              ? `为「${aiModal.objectName}」现画透明底贴纸`
              : aiModal.kind === 'bg_night'
                ? `为「${aiModal.roomName || activeRoom.name}」AI 现画夜景底图`
                : `为「${aiModal.roomName || activeRoom.name}」AI 现画 2D 房间底图`
          }
          mode={aiModal.kind === 'object_sticker' ? 'sticker' : 'background'}
          galleryCategory={aiModal.kind === 'object_sticker' ? 'room_object' : 'room_bg'}
          defaultSize={aiModal.kind === 'object_sticker' ? '1024x1024' : '1280x768'}
          defaultPrompt={
            aiModal.kind === 'object_sticker'
              ? [
                  `手账温馨二次元插画风单个可爱房间小摆件贴纸：${aiModal.objectName}。`,
                  '必须使用绝对干净均匀的纯绿色背景（#00FF00 pure flat bright neon green chroma key background），四周留 10% 边距，无地板投影、无文字、无边框，边缘清晰方便自动去底。',
                ].join('\n')
              : aiModal.kind === 'bg_night'
                ? [
                    `一张温暖治愈的 2.5D 日系二次元「${aiModal.roomName || activeRoom.name}」夜间室内全景插画，空房间（画面中不要画人物），手账暖灯绘本风。`,
                    '窗外是静谧的深蓝星空夜色，室内点着温柔的琥珀色暖光台灯与小串灯，木地板和地毯映出柔和光晕，留出适合摆放家具和角色站立的空间，无文字无水印。',
                  ].join('\n')
                : [
                    `一张温暖治愈的 2.5D 日系二次元「${aiModal.roomName || activeRoom.name}」白天室内全景插画，空房间（画面中不要画人物），手账绘本风。`,
                    '光线柔和通透，有温馨的落地窗、原木地板与与该房间氛围契合的陈设，画面中央留出适合摆放摆件与 Q 版角色站立的空间，无文字无水印。',
                  ].join('\n')
          }
          onCancel={() => setAiModal(null)}
          onConfirm={async (dataUrl) => {
            if (aiModal.kind === 'object_sticker') {
              const filename = await handleUploadRoomAsset(dataUrl, 'obj');
              setEditingObj((cur) => (cur ? { ...cur, image: { kind: 'room_asset', ref: filename } } : cur));
              setAiModal(null);
              showToast('透明贴纸已生成并挂入当前摆件，点「保存物件」即可落位');
            } else if (aiModal.kind === 'bg_night') {
              const filename = await handleUploadRoomAsset(dataUrl, 'bg-night');
              await saveActiveSpace(
                { background: { ...activeRoom.background, mode: 'custom', nightAsset: filename } },
                `已为「${activeRoom.name}」应用 AI 夜景底图`,
              );
              setAiModal(null);
            } else {
              const filename = await handleUploadRoomAsset(dataUrl, 'bg-day');
              await saveActiveSpace(
                { background: { ...activeRoom.background, mode: 'custom', dayAsset: filename } },
                `已为「${activeRoom.name}」应用 AI 专属底图`,
              );
              setAiModal(null);
            }
          }}
        />
      )}

      {/* 墙上相框：全部分类分页相册选择器 */}
      {framePickerOpen && (
        <GalleryPickerModal
          ctx={ctx}
          title={`为「${activeRoom.name}」墙上相框挑选挂画`}
          records={galleryList}
          mode="single"
          selectedIds={snap.frame.galleryId ? [snap.frame.galleryId] : []}
          defaultCategory="photo"
          clearLabel="恢复自动展示最新工坊出图"
          onClear={() => {
            setFramePickerOpen(false);
            void saveActiveSpace({ frameGalleryId: undefined, frameMode: 'latest' }, '已切回自动展示最新工坊出图');
          }}
          onCancel={() => setFramePickerOpen(false)}
          onConfirm={(ids, recs) => {
            const id = ids[0];
            setFramePickerOpen(false);
            if (id) {
              void saveActiveSpace({ frameGalleryId: id, frameMode: 'pinned' }, `已把 ${recs[0]?.filename || id} 固定挂进相框`);
            }
          }}
        />
      )}
    </div>
  );
}
