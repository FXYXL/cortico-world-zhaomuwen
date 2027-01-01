import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Coffee, HandHeart, Home, LampDesk, StickyNote } from 'lucide-react';
import type { NeighborhoodSnapshot } from '../../../neighborhood/shared-types';
import { toErrorMessage } from '../../api/client';
import type { RoomInteractionResult, RoomNowPreview, RoomObject, RoomSnapshot } from '../../api/types';
import type { ModuleRuntimeProps } from '../../shell/types';
import { getViewCache, setViewCache } from '../../utils/viewCache';
import { useNeighborhoodStream } from '../neighborhood/useNeighborhoodStream';
import { GuestLayer } from '../room/GuestLayer';
import type { SpriteCache } from '../room/GuestStand';
import { RoomPropSvg } from '../room/RoomPropCatalog';
import { RoomSceneSvg } from '../room/RoomSceneSvg';
import { isDiorama, isIso } from '../../../room/diorama.ts';
import '../room/visits.css';

const MINI_SPOT_POS: Record<string, { x: number; y: number }> = {
  desk: { x: 24, y: 74 },
  sofa: { x: 49, y: 76 },
  bed: { x: 76, y: 70 },
  window: { x: 35, y: 66 },
};

type Actions = Pick<ModuleRuntimeProps, 'ctx' | 'refreshDashboard' | 'navigate'>;

function QuickActions({ ctx, refreshDashboard, navigate, roomId }: Actions & { roomId?: string }) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function send(action: 'pet' | 'tea' | 'note') {
    if (busy || (action === 'note' && !note.trim())) return;
    setBusy(true);
    setNotice('');
    try {
      if (action === 'note') {
        const snapshot = await ctx.invoke<RoomSnapshot>('room_add_note', [
          { by: 'owner', text: note.trim(), viewingRoomId: roomId },
        ]);
        if (ctx.signal.aborted) return;
        setViewCache('room_snapshot', snapshot);
        setNote('');
        setEditing(false);
        setNotice('便签已贴好');
      } else {
        const result = await ctx.invoke<RoomInteractionResult>('room_character_interact', [{ action, roomId }]);
        if (ctx.signal.aborted) return;
        setViewCache('room_snapshot', result.snapshot);
        setNotice(result.delivered ? result.message : '互动通知未送达');
      }
      void refreshDashboard();
    } catch (error) {
      if (!ctx.signal.aborted) setNotice(toErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className="cw-now-actions" role="group" aria-label="小房间快捷互动">
      <button type="button" disabled={busy} onClick={() => void send('pet')}><HandHeart size={14} />摸摸头</button>
      <button type="button" disabled={busy} onClick={() => void send('tea')}><Coffee size={14} />递杯热茶</button>
      <button type="button" disabled={busy} aria-expanded={editing} onClick={() => setEditing(!editing)}>
        <StickyNote size={14} />留张便签
      </button>
      <button type="button" onClick={() => navigate('room')}>进大房间 <ArrowRight size={13} /></button>
    </div>
    {editing && <form className="cw-now-note" onSubmit={e => { e.preventDefault(); void send('note'); }}>
      <input autoFocus className="cw-input" aria-label="便签内容" placeholder="写一句想说的话…" maxLength={200}
        value={note} disabled={busy} onChange={e => setNote(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') setEditing(false); }} />
      <button className="cw-btn is-sm is-primary" disabled={busy || !note.trim()}>贴上</button>
    </form>}
    {notice && <div role="status" className="cw-now-notice">{notice}</div>}
  </>;
}

type NowRoomProps = Actions & {
  preview: RoomNowPreview;
  name: string;
  enable3d: boolean;
  unread?: number;
  neighborhoodEnabled?: boolean;
  initialNeighborhood?: NeighborhoodSnapshot | null;
};

/** 仅在开启朝暮邻里时挂载，订阅实时来客与外出串门态；单宠关闭态零挂载、零订阅、零请求。 */
function NowRoomNeighborhoodBridge({
  ctx,
  initialNeighborhood,
  children,
}: {
  ctx: ModuleRuntimeProps['ctx'];
  initialNeighborhood?: NeighborhoodSnapshot | null;
  children: (snap: NeighborhoodSnapshot | null) => React.ReactNode;
}) {
  const { snapshot } = useNeighborhoodStream(ctx);
  return <>{children(snapshot ?? initialNeighborhood ?? null)}</>;
}

function NowRoomBody({
  preview: rp,
  name,
  enable3d,
  unread,
  neighborhoodSnap,
  ...actions
}: Actions & {
  preview: RoomNowPreview;
  name: string;
  enable3d: boolean;
  unread?: number;
  neighborhoodSnap: NeighborhoodSnapshot | null;
}) {
  const isoScene = !rp.backgroundDataUrl && isIso(rp.layoutPreset);
  const diorama = isoScene && isDiorama(rp.layoutPreset);
  const roomSnap = getViewCache<RoomSnapshot>('room_snapshot');
  const spriteCache = useRef<SpriteCache>(new Map());
  const unreadNotes = roomSnap?.stats.unreadCompanionNotesCount ?? unread ?? 0;
  const activeVisiting = neighborhoodSnap?.visiting && !neighborhoodSnap.visiting.offline
    ? neighborhoodSnap.visiting
    : undefined;
  const visitingInfo = activeVisiting
    ? { displayName: activeVisiting.displayName, roomName: activeVisiting.roomName }
    : rp.visiting;
  const isAway = (rp.isAway ?? rp.spot === 'away') || Boolean(visitingInfo);
  const fallbackPos = MINI_SPOT_POS[rp.spot] ?? { x: 49, y: 76 };
  const spot = !isAway
    ? { pos3d: rp.pos3d, x: rp.spotX ?? fallbackPos.x, y: rp.spotY ?? fallbackPos.y, scale: rp.spotScale ?? 1 }
    : null;
  const roomId = rp.roomId || 'main';
  const layoutPreset = rp.layoutPreset || 'iso_bedroom';
  const roomGuests = useMemo(
    () => (neighborhoodSnap?.guests ?? []).filter(g => g.hostRoomId === roomId),
    [neighborhoodSnap?.guests, roomId],
  );
  // 将带 3D 摆放坐标的贴纸与实体摆件交给 3D 引擎直接渲染到墙面、桌面与展示柜上
  const spatial = useMemo(() => {
    const objects3d: RoomObject[] = [];
    const objectImages: Record<string, string> = {};
    for (const prop of rp.props ?? []) {
      if (!prop.placement3d || prop.placement3d.storedInCabinet) continue;
      if (prop.imageDataUrl) objectImages[prop.id] = prop.imageDataUrl;
      objects3d.push({
        id: prop.id,
        label: prop.label,
        visible: true,
        x: prop.x,
        y: prop.y,
        scale: prop.scale,
        zIndex: prop.zIndex,
        ...(prop.model3d ? { model3d: prop.model3d } : {}),
        placement3d: prop.placement3d,
        ...(prop.builtinRef
          ? { image: { kind: 'builtin' as const, ref: prop.builtinRef } }
          : prop.imageDataUrl
            ? { image: { kind: 'room_asset' as const, ref: prop.id } }
            : {}),
        action: { type: 'navigate', target: 'room' },
      });
    }
    return { objects3d, objectImages };
  }, [rp.props]);
  return <section className="cw-card cw-now-room">
    <div className="cw-now-room-heading">
      <h3><Home size={15} />{name}的小房间</h3>
      {roomGuests.length > 0 && (
        <span className="cw-pill tone-accent">
          🏠 {roomGuests.map(g => g.displayName).join('、')}来串门
        </span>
      )}
      {unreadNotes > 0 && <span className="cw-pill tone-warn">新纸条 ×{unreadNotes}</span>}
      <span><LampDesk size={13} />{rp.ceilingLightOn ? '顶灯亮着' : rp.lampOn ? '暖灯亮着' : '自然光'}</span>
    </div>
    <div className="cw-now-window" style={{ aspectRatio: isoScene ? '4 / 3' : '16 / 9' }}
      role="button" tabIndex={0} title="点击推门进入小房间" aria-label="推门进入小房间"
      onClick={() => actions.navigate('room')}
      onKeyDown={e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          actions.navigate('room');
        }
      }}>
      <RoomSceneSvg
        enable3d={enable3d}
        theme={rp.theme}
        layoutPreset={rp.layoutPreset}
        isoConfig={rp.isoConfig}
        customBgDataUrl={rp.backgroundDataUrl}
        phase={rp.phase}
        weatherKind={rp.weatherKind}
        lampOn={rp.lampOn}
        ceilingLightOn={rp.ceilingLightOn}
        live={rp.live}
        roomDate={rp.roomDate}
        frameDataUrl={rp.frameDataUrl}
        objects3d={spatial.objects3d}
        objectImages={spatial.objectImages}
        compact
      >
        {(project, live3d) => {
          const pos = spot && project(spot, rp.spot);
          return <>
            {(rp.props ?? []).map((prop) => {
              // 两种盲盒渲染器都直接处理空间物件。
              if (diorama && prop.placement3d) return null;
              // 非 3D 降级预览时，不把已放进 3D 展示柜或纯 3D 模型的物件按旧 2D 坐标散落到地板
              if (!live3d && (prop.model3d || prop.placement3d?.mode === 'cabinet')) return null;
              const projected = isoScene && prop.placement3d
                ? project({ pos3d: prop.placement3d.pos, x: prop.x, y: prop.y, scale: prop.scale })
                : { x: prop.x, y: prop.y, scale: prop.scale };
              return (
                <div
                  key={prop.id}
                  style={{
                    position: 'absolute',
                    left: `${projected.x}%`,
                    top: `${projected.y}%`,
                    transform: `translate(-50%, -50%) scale(${projected.scale})`,
                    zIndex: Math.min(28, prop.zIndex),
                    pointerEvents: 'none',
                    filter: 'drop-shadow(0 3px 5px rgba(40, 28, 18, 0.24))',
                  }}
                >
                  {prop.builtinRef ? (
                    <RoomPropSvg propId={prop.builtinRef} size={36} />
                  ) : prop.imageDataUrl ? (
                    <img
                      src={prop.imageDataUrl}
                      alt={prop.label}
                      style={{ width: 38, height: 38, objectFit: 'contain', display: 'block' }}
                    />
                  ) : null}
                </div>
              );
            })}
            {pos && rp.spriteDataUrl ? (
              <div className="cw-room-character" style={{
                position: 'absolute', left: `${pos.x}%`, top: `${pos.y}%`,
                transform: `translate(-50%, ${isoScene ? '-94%' : '-78%'}) scale(${pos.scale})`,
                transformOrigin: isoScene ? '50% 94%' : 'center',
                width: diorama ? '17%' : isoScene ? '22%' : '32%', maxWidth: 112, pointerEvents: 'none', zIndex: 30,
              }}>
                <img src={rp.spriteDataUrl} alt={name} className={rp.isoConfig?.ambientMotion !== false ? 'cw-room-breathe' : undefined} />
              </div>
            ) : !pos ? (
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '54%',
                  transform: 'translate(-50%, -50%) rotate(-2deg)',
                  padding: '6px 12px',
                  borderRadius: 8,
                  background: 'var(--cw-note)',
                  color: 'var(--cw-ink)',
                  border: '1px solid var(--cw-amber)',
                  fontSize: 11.5,
                  fontWeight: 600,
                  boxShadow: 'var(--cw-shadow-md)',
                }}
              >
                {visitingInfo
                  ? `🐾 正在 ${visitingInfo.displayName} 的『${visitingInfo.roomName}』串门做客`
                  : '✉️ 出门在外 · 留了张纸条'}
              </div>
            ) : null}
            {neighborhoodSnap && roomGuests.length > 0 && (
              <GuestLayer
                key={roomId}
                ctx={actions.ctx}
                data={neighborhoodSnap}
                cache={spriteCache.current}
                roomId={roomId}
                layout={layoutPreset}
                config={rp.isoConfig}
                main={spot}
                spot={rp.spot}
                spatial={isoScene}
                motion={rp.isoConfig?.ambientMotion !== false}
                project={project}
                messages={[]}
              />
            )}
          </>;
        }}
      </RoomSceneSvg>
    </div>
    <QuickActions {...actions} roomId={rp.roomId} />
    <div className="cw-now-caption">
      {rp.statusText}
      {rp.awayNote && <div>{rp.awayNote}</div>}
      {rp.latestNoteText && (
        <div>
          <StickyNote size={12} />{' '}
          {rp.latestNoteSource === 'neighborhood_visit' && rp.latestNoteGuestName
            ? `访客 · ${rp.latestNoteGuestName}留的告别纸条`
            : `${rp.latestNoteBy === 'companion' ? name : '你'}留的纸条`}
          ：{rp.latestNoteText}
        </div>
      )}
    </div>
  </section>;
}

export function NowRoom({ neighborhoodEnabled = false, initialNeighborhood, ...rest }: NowRoomProps) {
  if (!neighborhoodEnabled) {
    return <NowRoomBody {...rest} neighborhoodSnap={null} />;
  }
  return (
    <NowRoomNeighborhoodBridge ctx={rest.ctx} initialNeighborhood={initialNeighborhood}>
      {snap => <NowRoomBody {...rest} neighborhoodSnap={snap} />}
    </NowRoomNeighborhoodBridge>
  );
}
