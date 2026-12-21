import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { OutingNearbyMapResult, OutingNearbySearchResult } from '../../api/types.ts';
import type { OutingProps } from './OutingView.tsx';
import { mapOffset, mapPosition, panCenter } from './presentation.ts';

type MapImage = Extract<OutingNearbyMapResult, { ok: true }>;
type View = Pick<MapImage, 'zoom' | 'center'>;
export type MapCenter = View['center'];

export function StreetMap({ ctx, result, index, focus, searchArea, busy, children }: Pick<OutingProps, 'ctx' | 'busy'> & {
  result: OutingNearbySearchResult; index: number; focus: (index: number) => void;
  searchArea: (center: MapCenter) => void; children: ReactNode;
}) {
  const [enabled, setEnabled] = useState(false);
  const [map, setMap] = useState<MapImage>();
  const [target, setTarget] = useState<View & { debounce?: boolean }>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [drag, setDrag] = useState<{ x: number; y: number }>();
  const canvas = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ id: number; x: number; y: number } | undefined>(undefined);
  const moved = useRef(false);
  const { anchor, candidates } = result;
  const view = target ?? map;

  function reset(failed: boolean) {
    setEnabled(false);
    setFailed(failed);
    setLoading(false);
    setMap(undefined);
    setTarget(undefined);
    pointer.current = undefined;
    setDrag(undefined);
  }

  useEffect(() => {
    if (!enabled || !anchor) return;
    let active = true;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      const markers = candidates.map(({ id, geoMeta }, i) => ({
        id, latitude: geoMeta.latitude, longitude: geoMeta.longitude, label: String(i + 1),
      }));
      try {
        const res = await ctx.invoke('outing_nearby_map', [{
          anchor: target?.center ?? anchor, markers, zoom: target?.zoom, width: 640, height: 480,
        }]);
        if (!active) return;
        if (!res.ok || !res.dataUrl) return reset(true);
        const image = new Image();
        image.src = res.dataUrl;
        await image.decode();
        if (active) {
          setMap(res);
          setLoading(false);
        }
      } catch {
        if (active) reset(true);
      }
    }, target?.debounce ? 280 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [ctx, enabled, anchor, candidates, target]);

  function zoomBy(delta: number) {
    if (!map || pointer.current) return;
    setTarget((previous) => {
      const current = previous ?? map;
      const zoom = Math.max(1, Math.min(17, current.zoom + delta));
      return zoom === current.zoom ? previous : { center: current.center, zoom, debounce: true };
    });
  }

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      e.stopPropagation();
      if (e.deltaY) zoomBy(-Math.sign(e.deltaY));
    }
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [map]);

  // 高德高清底图在 16 级和 17 级使用相同的地理范围。
  const scale = map && view ? 2 ** (Math.min(view.zoom, 16) - Math.min(map.zoom, 16)) : 1;
  const offset = map && view && mapOffset(map.center, view.center, map.bounds);
  const displacement = anchor && view && map && mapOffset(anchor, view.center, map.bounds);
  const canSearch = displacement && Math.hypot(displacement.x, displacement.y) * scale > 0.1;
  const preview = offset && `translate(${offset.x * scale * 100}%, ${offset.y * scale * 100}%) scale(${scale})`;

  function release(e: PointerEvent<HTMLDivElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  }

  function move(e: PointerEvent<HTMLDivElement>, finish = false) {
    const start = pointer.current;
    if (!start || start.id !== e.pointerId || !map || !view) return;
    const x = e.clientX - start.x;
    const y = e.clientY - start.y;
    if (Math.hypot(x, y) > 5) moved.current = true;
    if (!finish) {
      if (moved.current) setDrag({ x, y });
      return;
    }
    pointer.current = undefined;
    setDrag(undefined);
    if (!moved.current) return;
    const { width, height } = e.currentTarget.getBoundingClientRect();
    const center = panCenter(view.center, map.bounds, x / width, y / height, scale);
    setTarget({ center, zoom: view.zoom });
  }

  return (
    <div className="cw-stack-sm cw-outing-map">
      <div className="cw-chips">
        {loading && !map && <small role="status">正在铺开街区底图…</small>}
        <button className="cw-btn is-sm" onClick={() => {
          if (enabled) reset(false);
          else { setFailed(false); setEnabled(true); }
        }}>{enabled ? '手账方位图' : '高德实景底图'}</button>
        {enabled && <>
          <button className="cw-btn is-sm" aria-label="放大底图" disabled={!view || view.zoom >= 17} onClick={() => zoomBy(1)}>+</button>
          <button className="cw-btn is-sm" aria-label="缩小底图" disabled={!view || view.zoom <= 1} onClick={() => zoomBy(-1)}>−</button>
        </>}
      </div>
      {failed && <small role="status">底图暂时不可用，已切回手账方位图。</small>}
      {map && view && offset ? (
        <div className="cw-outing-street" ref={canvas} aria-busy={loading}>
          {canSearch && <button className="cw-btn is-sm cw-map-search" disabled={busy}
            onClick={() => searchArea(view.center)}>🔍 搜索这片区域</button>}
          <div className="cw-map-canvas" onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            moved.current = false;
            if ((e.target as Element).closest('button')) return;
            pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
            e.currentTarget.setPointerCapture(e.pointerId);
          }} onPointerMove={(e) => move(e)} onPointerUp={(e) => { release(e); move(e, true); }}
            onPointerCancel={(e) => {
              release(e);
              if (pointer.current?.id === e.pointerId) { pointer.current = undefined; setDrag(undefined); }
            }}
            onLostPointerCapture={(e) => {
              if (pointer.current?.id !== e.pointerId) return;
              pointer.current = undefined;
              setDrag(undefined);
            }} onClickCapture={(e) => {
              if (moved.current && e.detail) { e.preventDefault(); e.stopPropagation(); }
            }}>
            <div className="cw-map-layer" style={{
              transform: drag ? `translate(${drag.x}px, ${drag.y}px) ${preview}` : preview,
              transition: !drag && scale !== 1 ? 'transform 160ms ease-out' : undefined,
            }}>
              <img src={map.dataUrl} draggable={false} alt={'高德地图 · ' + anchor?.label} />
              {candidates.map((p, i) => {
                const position = mapPosition(map.bounds, p.geoMeta);
                return position && <button key={p.id} className="cw-outing-dot" style={position} title={p.name}
                  aria-label={p.name} aria-pressed={index === i} onClick={() => focus(i)} />;
              })}
            </div>
          </div>
        </div>
      ) : children}
    </div>
  );
}
