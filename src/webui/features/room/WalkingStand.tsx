import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type { RoomProjector } from './RoomSceneSvg';

type Point = Parameters<RoomProjector>[0];

export function stride(from: Point, to: Point, elapsed: number) {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const duration = Math.min(950, 580 + distance * 7);
  if (elapsed >= duration || distance < .01) return to;
  const t = Math.max(0, elapsed / duration);
  const ease = t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  const phase = Math.PI * t * Math.min(5, 3 + Math.floor(distance / 19));
  const weight = Math.sin(t * Math.PI);
  return {
    x: from.x + (to.x - from.x) * ease + .42 * weight * Math.sin(phase),
    y: from.y + (to.y - from.y) * ease - 1.42 * weight * Math.sin(phase) ** 2,
    scale: from.scale + (to.scale - from.scale) * ease,
  };
}

interface Props {
  point: Point;
  preview?: Point;
  peerId?: string;
  spot: string;
  project: RoomProjector;
  walk: boolean;
  iso: boolean;
  three: boolean;
  decorating: boolean;
  children: ReactNode;
}

export function WalkingStand({ point, preview, peerId, spot, project, walk, iso, three, decorating, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const previous = useRef<{ point: Point; spot: string } | null>(null);
  const projection = useRef(project);
  const current = useRef<Point | null>(null);
  const destination = preview ?? project(point, spot);
  const anchor = iso ? '-94%' : '-78%';
  const transform = (scale: number) => `translate(-50%, ${anchor}) scale(${scale})`;

  // 镜头移动只更新投影。换点才开始走动，连续换点时从当前落脚处接续。
  useLayoutEffect(() => { projection.current = project; });
  useLayoutEffect(() => {
    if (preview) return;
    const last = previous.current;
    previous.current = { point, spot };
    const node = ref.current!;
    const resume = current.current;
    current.current = null;
    const place = (p: Point) => {
      node.style.left = p.x + '%';
      node.style.top = p.y + '%';
      node.dataset.depth = String(p.y);
      node.style.transform = transform(p.scale);
    };
    const finish = () => {
      place(projection.current(point, spot));
      current.current = null;
    };
    if (!walk || !last || document.hidden || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    let frame = 0;
    const start = performance.now();
    function step(now: number) {
      const from = resume ?? projection.current(last!.point, last!.spot);
      const to = projection.current(point, spot);
      const next = stride(from, to, now - start);
      if (next === to) {
        document.removeEventListener('visibilitychange', stop);
        return finish();
      }
      current.current = next;
      place(next);
      frame = requestAnimationFrame(step);
    }
    function stop() {
      cancelAnimationFrame(frame);
      finish();
    }
    document.addEventListener('visibilitychange', stop, { once: true });
    step(start);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', stop);
    };
  }, [!!preview, walk, spot, point.x, point.y, point.scale, point.pos3d?.[0], point.pos3d?.[1], point.pos3d?.[2]]);

  return <div ref={ref} data-actor-kind="self" data-peer-id={peerId} data-allow-photo="true" data-depth={destination.y}
    data-floor={point.pos3d?.[1]} className={`cw-room-stand${three ? ' is-iso is-3d' : iso ? ' is-iso' : ''}`} style={{
    left: destination.x + '%', top: destination.y + '%',
    transform: transform(destination.scale), transformOrigin: iso ? '50% 94%' : 'center',
    transition: iso || decorating ? 'none' : 'left .7s ease, top .7s ease',
    opacity: decorating ? .75 : 1,
  }}>{children}</div>;
}
