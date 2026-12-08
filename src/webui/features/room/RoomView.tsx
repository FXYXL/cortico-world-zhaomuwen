/**
 * 朝暮温-夕拾温 · 内置 2D 温馨小房间主模块。
 * 融合实时昼夜天色/天气、24h 日程自动落位（含外出纸条）、衣柜人设卡透明 Q 版贴纸或内置猫猫/小鲸鱼预设、
 * 6 个实时联动内置热点、自定义新增摆件与点击动作、以及复用生图工坊的「AI 现画去底」闭环。
 */
import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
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
  Move,
  Package,
  Plus,
  RefreshCw,
  Send,
  Shirt,
  Sliders,
  Sparkles,
  StickyNote,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { toErrorMessage } from '../../api/client';
import type {
  RoomAction,
  RoomObject,
  RoomSnapshot,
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
import { BUILTIN_ROOM_PROPS, RoomPropSvg, type BuiltinRoomPropMeta } from './RoomPropCatalog';
import { RoomSceneSvg } from './RoomSceneSvg';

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
  const [snap, setSnap] = useState<RoomSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [notice, setNotice] = useState<string>('');
  const [hintDismissed, setHintDismissed] = useState<boolean>(false);

  /** 顶部工具抽屉与弹窗状态 */
  const [drawerTab, setDrawerTab] = useState<'none' | 'style' | 'objects' | 'frame' | 'props' | 'spots'>('none');
  const [noteInput, setNoteInput] = useState<string>('');
  const [addingNote, setAddingNote] = useState<boolean>(false);
  const [lightbox, setLightbox] = useState<{ url: string; title: string; subtitle?: string } | null>(null);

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

  /** 复用生图工坊的 AI 现画弹窗（贴纸或房间底图） */
  const [aiModal, setAiModal] = useState<
    | { kind: 'bg_day' | 'bg_night' }
    | { kind: 'object_sticker'; objectId: string; objectName: string }
    | null
  >(null);

  const showToast = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((cur) => (cur === msg ? '' : cur));
    }, 3400);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await ctx.invoke<RoomSnapshot>('room_snapshot');
      if (!ctx.signal.aborted) setSnap(res);
    } catch (err) {
      if (!ctx.signal.aborted) setError(toErrorMessage(err));
    } finally {
      if (!ctx.signal.aborted) setLoading(false);
    }
  }, [ctx]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadGalleryChoices = useCallback(async () => {
    try {
      const ov = await ctx.invoke<StudioImggenOverviewPayload>('studio_imggen_overview');
      if (!ctx.signal.aborted && Array.isArray(ov?.gallery)) {
        setGalleryList(ov.gallery);
        for (const g of ov.gallery.slice(0, 16)) {
          if (!galleryThumbs[g.id]) {
            void ctx
              .invoke<{ ok: boolean; dataUrl?: string }>('studio_gallery_image', [g.id])
              .then((img) => {
                if (!ctx.signal.aborted && img?.ok && img.dataUrl) {
                  setGalleryThumbs((prev) => ({ ...prev, [g.id]: img.dataUrl! }));
                }
              })
              .catch(() => {});
          }
        }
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

  const saveState = async (updater: (prev: RoomState) => RoomState, toast?: string) => {
    if (!snap) return;
    setSaving(true);
    setError('');
    try {
      const next = updater(snap.state);
      const updated = await ctx.invoke<RoomSnapshot>('room_save_state', [next]);
      if (!ctx.signal.aborted) setSnap(updated);
      if (toast) showToast(toast);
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
    void saveState(
      (prev) => ({ ...prev, lampMode: nextMode }),
      nextMode === 'on' ? '已点亮暖光台灯' : '已关掉台灯',
    );
  };

  const handleMoveSpot = (spot: RoomSpot | 'auto') => {
    if (spot === 'auto') {
      void saveState(
        (prev) => ({
          ...prev,
          character: {
            ...prev.character,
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
    const spotCfg = snap?.state.spots.find((s) => s.id === spot);
    const isAway = Boolean(spotCfg?.isAway || spot === 'away');
    void saveState(
      (prev) => ({
        ...prev,
        character: {
          ...prev.character,
          manualSpot: spot,
          manualPose: spotCfg?.defaultPose ?? 'idle',
          manualStatus: isAway ? '出门透透气，一会儿回来～' : `在${spotCfg?.label ?? spot}待着`,
          manualSetAt: Date.now(),
        },
      }),
      `已切换到「${spotCfg?.label ?? spot}」`,
    );
  };

  const handlePreviewPose = (pose: StudioChibiPose) => {
    if (!snap) return;
    const targetSpot = snap.presence.spot;
    const spotCfg = snap.state.spots.find((s) => s.id === targetSpot);
    const poseLabel = snap.activeCharacterPoses.find((p) => p.id === pose)?.label ?? pose;
    void saveState(
      (prev) => ({
        ...prev,
        character: {
          ...prev.character,
          manualSpot: targetSpot,
          manualPose: pose,
          manualStatus: prev.character.manualStatus
            || (spotCfg?.isAway ? '出门透透气，一会儿回来～' : `在${spotCfg?.label ?? targetSpot}待着`),
          manualSetAt: Date.now(),
        },
      }),
      `已切换预览姿态：${poseLabel}`,
    );
  };

  /** 从内置 12 款手账摆件贴纸库一键摆进房间，并自动进入装修布局模式方便拖拽定位。 */
  const handleAddBuiltinProp = async (prop: BuiltinRoomPropMeta) => {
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
    await saveState(
      (prev) => ({ ...prev, objects: [...prev.objects, newObj] }),
      `已把「${prop.label}」摆进房间，可直接拖动调整位置～`,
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
    if (!editingSpot || !editingSpot.label.trim()) return;
    const keywords = spotKeywordsText
      .split(/[,，、;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const nextSpot: RoomSpotConfig = { ...editingSpot, label: editingSpot.label.trim(), keywords };
    const exists = snap?.state.spots.some((s) => s.id === nextSpot.id);
    await saveState(
      (prev) => ({
        ...prev,
        spots: exists
          ? prev.spots.map((s) => (s.id === nextSpot.id ? nextSpot : s))
          : [...prev.spots, nextSpot],
      }),
      `已保存房间位置「${nextSpot.label}」`,
    );
    setEditingSpot(null);
  };

  const handleDeleteSpot = async (spotId: string) => {
    await saveState(
      (prev) => ({
        ...prev,
        spots: prev.spots.filter((s) => s.id !== spotId || s.builtin),
        character: prev.character.manualSpot === spotId
          ? { ...prev.character, manualSpot: undefined, manualPose: undefined, manualStatus: undefined, manualSetAt: undefined }
          : prev.character,
      }),
      '已移除自定义房间位置',
    );
    if (editingSpot?.id === spotId) setEditingSpot(null);
  };

  const handleNudgeSelectedObj = (patch: Partial<Pick<RoomObject, 'scale' | 'zIndex'>>) => {
    if (!snap || !selectedDecorId) return;
    void saveState((prev) => ({
      ...prev,
      objects: prev.objects.map((o) => (o.id === selectedDecorId ? { ...o, ...patch } : o)),
    }));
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
        const hit = snap.state.spots.find((s) => s.id === cur.id);
        if (hit) openEditSpot(hit);
      }
      return;
    }
    if (cur.kind === 'object') {
      await saveState(
        (prev) => ({
          ...prev,
          objects: prev.objects.map((o) => (o.id === cur.id ? { ...o, x: cur.x, y: cur.y } : o)),
        }),
        '已保存摆件新位置',
      );
      if (editingObj?.id === cur.id) {
        setEditingObj((prev) => (prev ? { ...prev, x: cur.x, y: cur.y } : null));
      }
    } else {
      // 未保存的新增位置草稿直接更新本地编辑坐标，已保存的位置立刻落盘
      const isSavedSpot = Boolean(snap?.state.spots.some((s) => s.id === cur.id));
      if (!isSavedSpot) {
        if (editingSpot?.id === cur.id) {
          setEditingSpot((prev) => (prev ? { ...prev, x: cur.x, y: cur.y } : null));
        }
        showToast(`已调整新位置坐标到 (${Math.round(cur.x)}%, ${Math.round(cur.y)}%)，点击「保存位置」生效`);
        return;
      }
      await saveState(
        (prev) => ({
          ...prev,
          spots: prev.spots.map((s) => (s.id === cur.id ? { ...s, x: cur.x, y: cur.y } : s)),
        }),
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
      const updated = await ctx.invoke<RoomSnapshot>('room_add_note', [{ by: 'owner', text: noteInput.trim() }]);
      setSnap(updated);
      setNoteInput('');
      showToast(`已把小纸条贴在书桌上，${petName}看房间时会看到`);
      void refreshDashboard();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      setAddingNote(false);
    }
  };

  const handleDeleteNote = async (id: string) => {
    try {
      const updated = await ctx.invoke<RoomSnapshot>('room_delete_note', [id]);
      setSnap(updated);
    } catch (err) {
      setError(toErrorMessage(err));
    }
  };

  const runObjectAction = async (obj: RoomObject) => {
    if (!snap) return;
    const act = obj.action;
    switch (act.type) {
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
        if (gid === snap.frame.galleryId && snap.frame.dataUrl) {
          setLightbox({
            url: snap.frame.dataUrl,
            title: snap.frame.filename || '墙上挂画',
            subtitle: snap.frame.prompt,
          });
          return;
        }
        const img = await ctx.invoke<{ ok: boolean; dataUrl?: string }>('studio_gallery_image', [gid]);
        if (img?.ok && img.dataUrl) {
          setLightbox({ url: img.dataUrl, title: obj.label });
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
          navigate('imggen', { subTab: 'draw' });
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
    if (!editingObj) return;
    const exists = snap?.state.objects.some((o) => o.id === editingObj.id);
    await saveState(
      (prev) => ({
        ...prev,
        objects: exists
          ? prev.objects.map((o) => (o.id === editingObj.id ? editingObj : o))
          : [...prev.objects, editingObj],
      }),
      exists ? `已更新「${editingObj.label}」` : `已将「${editingObj.label}」放进小房间`,
    );
    setEditingObj(null);
    setPickCoordMode(false);
  };

  const handleDeleteObj = async (id: string) => {
    await saveState(
      (prev) => ({ ...prev, objects: prev.objects.filter((o) => o.id !== id) }),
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

  const activeSpotDrag = dragState?.kind === 'spot' && dragState.id === snap.presence.spot ? dragState : null;
  const charCoords = !snap.presence.isAway
    ? {
        x: activeSpotDrag ? activeSpotDrag.x : snap.presence.x,
        y: activeSpotDrag ? activeSpotDrag.y : snap.presence.y,
        scale: snap.presence.scale,
      }
    : null;
  const selectedDecorObj = decorateMode && selectedDecorId
    ? snap.state.objects.find((o) => o.id === selectedDecorId) ?? null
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
          <button type="button" className="cw-icon-btn" onClick={() => void load()} title="刷新房间">
            <RefreshCw size={13} />
          </button>
        </div>
      </section>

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

      {/* 可折叠设置抽屉：风格 / 底图 / 角色预设 */}
      {drawerTab === 'style' && (
        <section className="cw-card cw-stack-sm" style={{ gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <b style={{ fontSize: 13.5 }}>房间主题、底图与角色贴纸来源</b>
            <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setDrawerTab('none')}>收起</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <div className="cw-stack-sm" style={{ gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>2.5D 手账房间配色</span>
              <div className="cw-chips">
                {(['cream', 'starlight', 'sea'] as RoomTheme[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={`cw-chip${snap.state.theme === t && snap.state.background.mode === 'svg' ? ' is-active' : ''}`}
                    onClick={() => void saveState((prev) => ({ ...prev, theme: t, background: { ...prev.background, mode: 'svg' } }), `已切换「${THEME_LABELS[t]}」主题`)}
                  >
                    {THEME_LABELS[t]}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                <label className="cw-btn is-sm is-ghost" style={{ cursor: 'pointer' }}>
                  <Upload size={12} /> 上传自定义底图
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
                          await saveState(
                            (prev) => ({ ...prev, background: { ...prev.background, mode: 'custom', dayAsset: filename } }),
                            '已应用自定义房间底图',
                          );
                        }
                      };
                      reader.readAsDataURL(f);
                    }}
                  />
                </label>
                {dashboard?.builtins?.imggen ? (
                  <button
                    type="button"
                    className="cw-btn is-sm"
                    onClick={() => setAiModal({ kind: 'bg_day' })}
                  >
                    <Sparkles size={12} /> AI 现画房间底图
                  </button>
                ) : (
                  <span className="cw-time">（在「配置 → 内置能力」开启内置生图工坊后可 AI 现画底图）</span>
                )}
                {snap.state.background.mode === 'custom' && (
                  <button
                    type="button"
                    className="cw-btn is-sm is-ghost"
                    onClick={() => void saveState((prev) => ({ ...prev, background: { ...prev.background, mode: 'svg' } }), '已切回 2.5D 手账矢量房间')}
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

      {/* 可折叠抽屉：墙上相框挑照片 */}
      {drawerTab === 'frame' && (
        <section className="cw-card cw-stack-sm" style={{ gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <b style={{ fontSize: 13.5 }}>挑选墙上相框挂画（默认优先展示工坊出图，支持按分类分页浏览全部）</b>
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
              {snap.state.frameGalleryId && (
                <button
                  type="button"
                  className="cw-btn is-sm is-ghost"
                  onClick={() => void saveState((prev) => ({ ...prev, frameGalleryId: undefined }), '已切回自动展示最新工坊出图')}
                >
                  自动最新
                </button>
              )}
              <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setDrawerTab('none')}>收起</button>
            </div>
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
                      onClick={() => void saveState((prev) => ({ ...prev, frameGalleryId: g.id }), `已把 ${g.filename} 挂进相框`)}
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
            {snap.state.objects.map((o) => (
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
                <label className="cw-field">
                  <span>邀请类型</span>
                  <select
                    className="cw-select"
                    value={editingObj.action.kind}
                    onChange={(e) => setEditingObj({
                      ...editingObj,
                      action: { type: 'invite', kind: e.target.value as 'journal' | 'plan' | 'draw' },
                    })}
                  >
                    <option value="journal">邀请写一篇生活手记</option>
                    <option value="plan">邀请规划今日日程</option>
                    <option value="draw">跳转生图工坊画一张</option>
                  </select>
                </label>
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
                  {!editingObj.builtinKey && snap.state.objects.some((o) => o.id === editingObj.id) && (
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
            {snap.state.spots.map((s) => (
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
                  {!editingSpot.builtin && snap.state.spots.some((s) => s.id === editingSpot.id) && (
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
        {/* 装修布局模式顶部浮条 + 选中物件微调条 */}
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
          theme={snap.state.theme}
          phase={snap.env.phase}
          weatherKind={snap.env.weatherKind}
          lampOn={snap.env.lampOn}
          frameDataUrl={snap.frame.dataUrl}
          customBgDataUrl={snap.backgroundDataUrl}
        />

        {/* 可交互物件与热点层（支持内置手账摆件、上传/AI去底贴纸与文字热点；装修模式下鼠标自由拖拽） */}
        {snap.state.objects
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
                {builtinPropId ? (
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

        {/* 装修模式下展示所有室内角色落位点锚点（含尚未保存的新增草稿位置，拖动即微调站位） */}
        {decorateMode && [
          ...snap.state.spots.filter((s) => !s.isAway).map((s) => ({ spot: s, isDraft: false })),
          ...(editingSpot && !editingSpot.isAway && !snap.state.spots.some((s) => s.id === editingSpot.id)
            ? [{ spot: editingSpot, isDraft: true }]
            : []),
        ].map(({ spot: spotCfg, isDraft }) => {
            const draggingMe = dragState?.kind === 'spot' && dragState.id === spotCfg.id;
            const sx = draggingMe ? dragState.x : spotCfg.x;
            const sy = draggingMe ? dragState.y : spotCfg.y;
            const isCurrent = snap.presence.spot === spotCfg.id;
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
            <b style={{ fontSize: 13.5 }}>房间角落与实时联动</b>
            <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
              <button
                type="button"
                className={`cw-btn is-sm${snap.presence.source !== 'manual' ? ' is-primary' : ' is-ghost'}`}
                disabled={saving || snap.presence.source !== 'manual'}
                onClick={() => handleMoveSpot('auto')}
                title="按今日日程与作息自动切换角色所在角落与姿态"
              >
                自动跟随日程
              </button>
              <button
                type="button"
                className={`cw-btn is-sm${snap.presence.source === 'manual' ? ' is-primary' : ' is-ghost'}`}
                disabled={saving || snap.presence.source === 'manual'}
                onClick={() => handleMoveSpot(snap.presence.spot)}
                title="锁定为手动停留模式，自由挑选角落与姿态预览"
              >
                手动停留 / 预览
              </button>
            </div>
          </div>

          <div className="cw-time">
            {snap.presence.source === 'manual'
              ? '当前处于「手动停留 / 预览」：点击下方角落或姿态可即时切换查看；点右上「自动跟随日程」可随时恢复。'
              : `当前处于「自动跟随日程」：正按今日日程落位在「${snap.presence.spotLabel}」，点任意角落即可切为手动预览。`}
          </div>

          <div className="cw-chips">
            {snap.state.spots.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`cw-chip${snap.presence.spot === m.id ? ' is-active' : ''}`}
                disabled={saving}
                onClick={() => handleMoveSpot(m.id)}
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

      {/* 复用生图工坊的 AI 现画贴纸 / 房间底图弹窗 */}
      {aiModal && (
        <AiStickerModal
          ctx={ctx}
          title={aiModal.kind === 'object_sticker' ? `为「${aiModal.objectName}」现画透明底贴纸` : 'AI 现画专属 2D 小房间底图'}
          mode={aiModal.kind === 'object_sticker' ? 'sticker' : 'background'}
          galleryCategory={aiModal.kind === 'object_sticker' ? 'room_object' : 'room_bg'}
          defaultSize={aiModal.kind === 'object_sticker' ? '1024x1024' : '1280x768'}
          defaultPrompt={
            aiModal.kind === 'object_sticker'
              ? [
                  `手账温馨二次元插画风单个可爱房间小摆件贴纸：${aiModal.objectName}。`,
                  '必须使用绝对干净均匀的纯绿色背景（#00FF00 pure flat bright neon green chroma key background），四周留 10% 边距，无地板投影、无文字、无边框，边缘清晰方便自动去底。',
                ].join('\n')
              : [
                  '一张温暖治愈的 2.5D 日系二次元温馨小房间室内全景插画，空房间（画面中不要画人物），手账暖灯绘本风。',
                  '左侧有带窗帘的大落地窗和靠窗原木书桌（有暖光台灯、笔记本、茶杯），中央有柔软地毯与懒人沙发，右侧有松软单人床，墙上有空画框和软木便利贴板，光线柔和通透，无文字无水印。',
                ].join('\n')
          }
          onCancel={() => setAiModal(null)}
          onConfirm={async (dataUrl) => {
            if (aiModal.kind === 'object_sticker') {
              const filename = await handleUploadRoomAsset(dataUrl, 'obj');
              setEditingObj((cur) => (cur ? { ...cur, image: { kind: 'room_asset', ref: filename } } : cur));
              setAiModal(null);
              showToast('透明贴纸已生成并挂入当前摆件，点「保存物件」即可落位');
            } else {
              const filename = await handleUploadRoomAsset(dataUrl, 'bg-day');
              await saveState(
                (prev) => ({ ...prev, background: { ...prev.background, mode: 'custom', dayAsset: filename } }),
                '专属房间底图已生成并应用',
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
          title="为墙上相框挑选挂画"
          records={galleryList}
          mode="single"
          selectedIds={snap.frame.galleryId ? [snap.frame.galleryId] : []}
          defaultCategory="photo"
          clearLabel="恢复自动展示最新工坊出图"
          onClear={() => {
            setFramePickerOpen(false);
            void saveState((prev) => ({ ...prev, frameGalleryId: undefined }), '已切回自动展示最新工坊出图');
          }}
          onCancel={() => setFramePickerOpen(false)}
          onConfirm={(ids, recs) => {
            const id = ids[0];
            setFramePickerOpen(false);
            if (id) {
              void saveState((prev) => ({ ...prev, frameGalleryId: id }), `已把 ${recs[0]?.filename || id} 挂进相框`);
            }
          }}
        />
      )}
    </div>
  );
}
