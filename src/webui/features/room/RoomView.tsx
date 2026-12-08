/**
 * 朝暮温-夕拾温 · 内置 2D 温馨小房间主模块。
 * 融合实时昼夜天色/天气、24h 日程自动落位（含外出纸条）、衣柜人设卡透明 Q 版贴纸或内置猫猫/小鲸鱼预设、
 * 6 个实时联动内置热点、自定义新增摆件与点击动作、以及复用生图工坊的「AI 现画去底」闭环。
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Camera,
  Cloud,
  CloudRain,
  CloudSnow,
  ExternalLink,
  Home,
  Image as ImageIcon,
  LampDesk,
  MapPin,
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
  RoomState,
  RoomTheme,
  StudioChibiPose,
  StudioGalleryRecord,
  StudioImggenOverviewPayload,
} from '../../api/types';
import { AiStickerModal } from '../../components/AiStickerModal';
import type { ModuleRuntimeProps } from '../../shell/types';
import { RoomSceneSvg } from './RoomSceneSvg';

const SPOT_COORDS: Record<Exclude<RoomSpot, 'away'>, { x: number; y: number; scale: number }> = {
  desk: { x: 24, y: 74, scale: 1 },
  sofa: { x: 49, y: 76, scale: 1.04 },
  bed: { x: 76, y: 69, scale: 0.96 },
  window: { x: 35, y: 64, scale: 0.96 },
};

const SPOT_META: ReadonlyArray<{ id: RoomSpot; label: string; pose: StudioChibiPose }> = [
  { id: 'desk', label: '书桌前', pose: 'sit' },
  { id: 'sofa', label: '懒人沙发', pose: 'idle' },
  { id: 'window', label: '落地窗边', pose: 'idle' },
  { id: 'bed', label: '软床上', pose: 'sleep' },
  { id: 'away', label: '出门在外', pose: 'wave' },
];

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

  /** 顶部工具抽屉与弹窗状态 */
  const [drawerTab, setDrawerTab] = useState<'none' | 'style' | 'objects' | 'frame'>('none');
  const [noteInput, setNoteInput] = useState<string>('');
  const [addingNote, setAddingNote] = useState<boolean>(false);
  const [lightbox, setLightbox] = useState<{ url: string; title: string; subtitle?: string } | null>(null);

  /** 相册供相框挑图与自定义摆件选图 */
  const [galleryList, setGalleryList] = useState<StudioGalleryRecord[]>([]);
  const [galleryThumbs, setGalleryThumbs] = useState<Record<string, string>>({});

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
    const meta = SPOT_META.find((m) => m.id === spot);
    void saveState(
      (prev) => ({
        ...prev,
        character: {
          ...prev.character,
          manualSpot: spot,
          manualPose: meta?.pose ?? 'idle',
          manualStatus: spot === 'away' ? '出门透透气，一会儿回来～' : `在${meta?.label ?? spot}待着`,
          manualSetAt: Date.now(),
        },
      }),
      `已切换到「${meta?.label ?? spot}」`,
    );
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

  const charCoords = snap.presence.spot !== 'away' ? SPOT_COORDS[snap.presence.spot] : null;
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
                {dashboard?.builtins?.imggen && (
                  <button
                    type="button"
                    className="cw-btn is-sm"
                    onClick={() => setAiModal({ kind: 'bg_day' })}
                  >
                    <Sparkles size={12} /> AI 现画房间底图
                  </button>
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
              {snap.state.character.mode === 'library' && snap.availableCharacters.length > 0 && (
                <select
                  className="cw-select"
                  value={snap.state.character.characterId || ''}
                  onChange={(e) => void saveState((prev) => ({
                    ...prev,
                    character: { ...prev.character, characterId: e.target.value || undefined },
                  }))}
                >
                  <option value="">自动选用已配 Q 版贴纸的人物卡</option>
                  {snap.availableCharacters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}（已配 {c.poses.length} 个姿态）
                    </option>
                  ))}
                </select>
              )}
              <div className="cw-time">
                去「衣柜与素材 → 人物人设」可自由上传或 AI 现画各姿态透明 Q 版贴纸；默认也内置了猫猫与小鲸鱼预设兜底。
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 可折叠抽屉：墙上相框挑照片 */}
      {drawerTab === 'frame' && (
        <section className="cw-card cw-stack-sm" style={{ gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <b style={{ fontSize: 13.5 }}>挑选墙上相框挂画（来自生图相册）</b>
            <div style={{ display: 'flex', gap: 6 }}>
              {snap.state.frameGalleryId && (
                <button
                  type="button"
                  className="cw-btn is-sm is-ghost"
                  onClick={() => void saveState((prev) => ({ ...prev, frameGalleryId: undefined }), '已切回自动展示最新相册照片')}
                >
                  自动最新
                </button>
              )}
              <button type="button" className="cw-btn is-sm is-ghost" onClick={() => setDrawerTab('none')}>收起</button>
            </div>
          </div>
          {galleryList.length === 0 ? (
            <div className="cw-time">相册里还没有照片，去生图工坊拍一张就会自动挂上来啦～</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(76px, 1fr))', gap: 8 }}>
              {galleryList.slice(0, 16).map((g) => {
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
          )}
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

      {/* 核心 16:9 2.5D 小房间沉浸画布 */}
      <section
        className="cw-card"
        style={{
          padding: 0,
          overflow: 'hidden',
          position: 'relative',
          aspectRatio: '16 / 9',
          width: '100%',
          maxHeight: '64vh',
          cursor: pickCoordMode ? 'crosshair' : 'default',
          userSelect: 'none',
        }}
        onClick={(e) => {
          if (!pickCoordMode || !editingObj) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const x = Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100));
          const y = Math.max(8, Math.min(92, ((e.clientY - rect.top) / rect.height) * 100));
          setEditingObj({ ...editingObj, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
          setPickCoordMode(false);
        }}
      >
        <RoomSceneSvg
          theme={snap.state.theme}
          phase={snap.env.phase}
          weatherKind={snap.env.weatherKind}
          lampOn={snap.env.lampOn}
          frameDataUrl={snap.frame.dataUrl}
          customBgDataUrl={snap.backgroundDataUrl}
        />

        {/* 可交互物件与热点层 */}
        {snap.state.objects
          .filter((o) => o.visible)
          .map((obj) => {
            const customImg = obj.image?.kind === 'room_asset'
              ? snap.links.customAssetDataUrls[obj.image.ref]
              : obj.image?.kind === 'gallery'
                ? snap.links.customAssetDataUrls[`gal:${obj.image.ref}`]
                : undefined;
            const badge = badgeTextFor(obj);
            const isSelected = editingObj?.id === obj.id;
            return (
              <button
                key={obj.id}
                type="button"
                disabled={pickCoordMode}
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
                  border: isSelected ? '2px dashed var(--cw-accent)' : 'none',
                  background: 'transparent',
                  padding: 4,
                  cursor: pickCoordMode ? 'crosshair' : 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 3,
                }}
              >
                {customImg ? (
                  <img
                    src={customImg}
                    alt={obj.label}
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
              transition: 'left 0.7s ease, top 0.7s ease',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              pointerEvents: pickCoordMode ? 'none' : 'auto',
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <b style={{ fontSize: 13.5 }}>房间角落与实时联动</b>
            <span className="cw-time">
              当前落位来源：{snap.presence.source === 'manual' ? '手动 / 角色移动' : '自动跟随今日日程'}
            </span>
          </div>
          <div className="cw-chips">
            {SPOT_META.map((m) => (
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
            {snap.presence.source === 'manual' && (
              <button
                type="button"
                className="cw-chip"
                disabled={saving}
                onClick={() => handleMoveSpot('auto')}
              >
                恢复跟随日程
              </button>
            )}
          </div>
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
    </div>
  );
}
