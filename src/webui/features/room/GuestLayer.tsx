import { useLayoutEffect, useMemo, useState } from 'react';
import { cameraFrame, guestSeatsForRoom, homeView, roomComposition } from '../../../room/diorama';
import type { RoomIsoConfig, RoomLayoutPreset, RoomVector } from '../../../room/types';
import type { GuestPresence, NeighborhoodSnapshot, PublicMessage } from '../../../neighborhood/shared-types';
import type { WebUiPanelContext } from '../../api/types';
import type { RoomProjector } from './RoomSceneSvg';
import { GuestStand, type SpriteCache } from './GuestStand';
import { GuestBubble } from './GuestBubble';
import { photoPose } from './diorama/photo';

export interface SceneProps {
  roomId: string;
  layout: RoomLayoutPreset;
  config?: RoomIsoConfig;
  main: Parameters<RoomProjector>[0] | null;
  spot: string;
  project: RoomProjector;
  spatial: boolean;
  motion: boolean;
  lineup?: string[];
}

interface Props extends SceneProps {
  ctx: WebUiPanelContext;
  data: NeighborhoodSnapshot;
  messages: PublicMessage[];
  cache: SpriteCache;
}

type Walker = { guest: GuestPresence; progress: number };

function useWalkers(guests: GuestPresence[], motion: boolean, bindings: NeighborhoodSnapshot['bindings']) {
  const [walkers, setWalkers] = useState<Walker[]>(() => guests.map(guest => ({ guest, progress: motion ? 0 : 1 })));
  useLayoutEffect(() => {
    const walk = motion && !document.hidden && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setWalkers(old => {
      const current = guests.map(guest => ({
        guest, progress: walk ? old.find(w => w.guest.visitId === guest.visitId)?.progress ?? 0 : 1,
      }));
      if (walk) for (const w of old) {
        if (w.progress && bindings.some(b => b.peerId === w.guest.peerId) && !guests.some(g => g.visitId === w.guest.visitId)) {
          current.push({ guest: { ...w.guest, action: 'leaving' }, progress: w.progress });
        }
      }
      return current;
    });
  }, [guests, motion, bindings]);
  const walking = walkers.some(w => w.guest.action === 'leaving' || w.progress < 1);
  useLayoutEffect(() => {
    if (!walking) return;
    let previous = performance.now(), frame = requestAnimationFrame(step);
    function step(time: number) {
      const dt = Math.max(0, time - previous) / 820;
      previous = time;
      setWalkers(old => old.map(({ guest, progress }) => ({
        guest, progress: Math.min(1, progress + (guest.action === 'leaving' ? -dt : dt)),
      })).filter(w => w.progress > 0 || w.guest.action !== 'leaving'));
      frame = requestAnimationFrame(step);
    }
    return () => cancelAnimationFrame(frame);
  }, [walking]);
  return walkers;
}

export function GuestLayer({ ctx, data, cache, roomId, layout, config, main, spot, spatial, motion, project, messages, lineup }: Props) {
  const guests = useMemo(() => data.guests.filter(g => g.hostRoomId === roomId), [data.guests, roomId]);
  const walkers = useWalkers(guests, motion, data.bindings);
  const seats = useMemo(() => {
    const { size, plan } = roomComposition(layout, config);
    let position: RoomVector | undefined = main?.pos3d ?? (main && spatial ? plan.anchors[spot] : undefined);
    if (main && !position) {
      const frame = cameraFrame(homeView, size);
      const side = (main.x - 50) * frame.width / 100;
      const depth = ((main.y - 50) * frame.height / 100 - frame.center * Math.cos(Math.PI / 6)) * 2;
      position = [(depth + side) / Math.SQRT2, 0, (depth - side) / Math.SQRT2];
    }
    return guestSeatsForRoom(layout, size, position);
  }, [layout, config, main, spot, spatial]);
  const anchors = [];
  if (main) {
    const projected = project(main, spot);
    const { x, y, scale } = lineup ? photoPose(0, lineup.length, projected.scale) : projected;
    anchors.push({ x, y: y - scale * 23, peerId: data.identity.peerId });
  }
  const stands = walkers.map(({ guest, progress }) => {
    const seat = seats.find(s => s.seatId === guest.seatId);
    if (!seat || guest.hostRoomId !== roomId) return null;
    const from = project({ x: seat.entryX, y: seat.entryY, scale: .78, pos3d: seat.entryPos3d });
    const to = project({ ...seat, scale: .92 });
    const t = progress * progress * (3 - 2 * progress);
    const index = lineup?.indexOf(guest.peerId) ?? -1;
    const point = lineup && index >= 0 ? photoPose(index, lineup.length, to.scale) : {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t - Math.sin(progress * Math.PI * 4) ** 2,
      scale: from.scale + (to.scale - from.scale) * t,
    };
    if (guest.action !== 'leaving') anchors.push({ x: point.x, y: point.y - point.scale * 21, peerId: guest.peerId });
    return <GuestStand key={guest.visitId} guest={data.online.includes(guest.peerId) ? guest : { ...guest, offline: true }}
      point={point} ctx={ctx} cache={cache}
      spatial={spatial} motion={motion} emote={data.visitEmotes?.filter(e => e.visitId === guest.visitId).at(-1)}
      opacity={guest.action === 'leaving' ? t : 1} />;
  });
  return <>{stands}<GuestBubble anchors={anchors} messages={messages} /></>;
}
