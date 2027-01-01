import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import * as THREE from 'three';
import { Camera } from 'lucide-react';
import { hoverTip, placeTooltip } from './diorama/interaction';
import { liveSceneKey } from './diorama/live';
import { capturePhoto, type PhotoOptions } from './diorama/photo';
import { backdropOffset, backdropScale, drawBackdrop, makeBackdrop } from './diorama/backdrop';
import { BackdropSvg } from './dioramaSvg/Backdrop';
import { companionHead, launchBurst } from './diorama/effects';
import { cameraFrame, cameraPreset, dioramaHomeView, homeView, roomComposition, type CameraShot } from '../../../room/diorama.ts';
import { Studio } from './diorama/kit';
import { RoomPropSvg } from './RoomPropCatalog';
import { aimRing, alignSurface, pick } from './diorama/placement';
import { buildScene } from './diorama/scene';
import type { RoomSceneSvgProps } from './RoomSceneSvg';

export type RoomViewAngle = typeof homeView & { aspect?: number };
interface Props extends RoomSceneSvgProps {
  interactiveDisabled?: boolean;
  onFallback: () => void;
  onViewChange?: (view: RoomViewAngle) => void;
  onContextChange?: (lost: boolean) => void;
}

export function createStage(host: HTMLDivElement, renderer: THREE.WebGLRenderer, initial: Props, setMoved: (v: boolean) => void,
  backdrop?: { current: SVGSVGElement | null }) {
  const canvas = renderer.domElement;
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 120);
  const view = dioramaHomeView(initial.isoConfig), target = { ...view };
  const listeners = new AbortController();
  const { signal } = listeners;
  let props = initial;
  let light = initial.ceilingLightOn ? 1 : 0;
  let studio: Studio | undefined;
  let resize: ResizeObserver | undefined, intersection: IntersectionObserver | undefined;
  let drag: { id: number; x: number; y: number; moved: boolean } | undefined;
  let pointer: { x: number; y: number } | undefined;
  let ring: THREE.Group | undefined;
  let sky: [string, string] = ['#fff', '#fff'];
  let burst: ReturnType<typeof launchBurst> | undefined;
  let burstAt = 0;
  const ray = new THREE.Raycaster();
  function hit(x: number, y: number, placing = !!props.aiming) {
    if (!studio) return;
    const rect = canvas.getBoundingClientRect();
    camera.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2((x - rect.left) * 2 / rect.width - 1, 1 - (y - rect.top) * 2 / rect.height), camera);
    return pick(studio.scene, ray, placing);
  }
  let pointerDirty = false;
  let width = 0, height = 0, frame = 0, previous = 0, time = 0;
  let visible = typeof IntersectionObserver === 'undefined', lost = false, failed = false;
  let backdropPaused = false;
  let timeout: number | undefined;
  let cameraDirty = true;
  const enabled = () => !props.compact && !props.interactiveDisabled && !props.paused && !lost && !failed;
  const active = () => !signal.aborted && !failed && !lost && visible && !document.hidden && !props.paused && width && height;
  let hoverTimer: number | undefined, lastHover = -Infinity;
  let hoverPoint: { x: number; y: number } | undefined;
  let hoverId = '';
  let tooltip: HTMLElement | null = null;
  function clearHover() {
    if (hoverTimer !== undefined) window.clearTimeout(hoverTimer);
    hoverTimer = hoverPoint = undefined;
    if (!hoverId) return;
    hoverId = '';
    canvas.style.cursor = '';
    if (tooltip) tooltip.hidden = true;
  }
  function showHover() {
    hoverTimer = undefined;
    if (!hoverPoint || !active() || !enabled() || props.aiming || drag) return clearHover();
    lastHover = performance.now();
    const result = hit(hoverPoint.x, hoverPoint.y, false);
    if (!result) return clearHover();
    const id = result.objectId ? 'obj/' + result.objectId : result.liveAction ? 'live/' + result.liveAction + result.livePart
      : result.cabinet ? 'cabinet' : result.furnitureKey;
    if (!id) return clearHover();
    if (hoverId !== id) {
      const tip = hoverTip(result, props);
      tooltip ??= host.querySelector('.cw-room-tooltip');
      if (!tip || !tooltip) return clearHover();
      hoverId = id;
      tooltip.children[0].textContent = tip[0];
      tooltip.children[1].textContent = tip[1];
      tooltip.hidden = false;
      canvas.style.cursor = 'pointer';
    }
    if (!tooltip) return;
    const rect = canvas.getBoundingClientRect();
    const x = (hoverPoint.x - rect.left) * width / rect.width;
    const y = (hoverPoint.y - rect.top) * height / rect.height;
    placeTooltip(tooltip, x, y, width, height);
  }
  function hover(e: PointerEvent) {
    if (e.pointerType !== 'mouse' || props.aiming || drag || !enabled() || !active()) return;
    if (hoverPoint?.x === e.clientX && hoverPoint.y === e.clientY) return;
    hoverPoint = { x: e.clientX, y: e.clientY };
    if (hoverTimer !== undefined) return;
    const remaining = lastHover + 45 - performance.now();
    if (remaining <= 0) showHover();
    else hoverTimer = window.setTimeout(showHover, remaining);
  }
  function stop() {
    clearHover();
    backdrop?.current?.pauseAnimations?.();
    backdropPaused = true;
    cancelAnimationFrame(frame);
    frame = previous = 0;
  }
  function invalidate() {
    if (!active()) stop();
    else if (!frame) {
      if (backdropPaused) backdrop?.current?.unpauseAnimations?.();
      backdropPaused = false;
      frame = requestAnimationFrame(draw);
    }
  }
  function fail() {
    if (failed || signal.aborted) return;
    failed = true;
    stop();
    props.onFallback();
  }

  function render() {
    if (!studio) return;
    studio.renderWindow?.(renderer, view);
    renderer.render(studio.scene, camera);
  }
  function capture(options?: PhotoOptions) {
    if (!active() || !studio || props.aiming) throw new Error('请等房间准备好后再拍照');
    const time = backdrop?.current?.getCurrentTime?.() ?? 0;
    return capturePhoto(host, renderer, sky, render, props.isoConfig?.exteriorMode === 'minimal' ? undefined :
      (ctx, w, h) => drawBackdrop(ctx, w, h, makeBackdrop(props), backdropOffset(view, props), time), options);
  }
  function alignBackdrop() {
    const svg = backdrop?.current;
    if (!svg) return;
    const { x, y } = backdropOffset(view, props);
    svg.style.transform = `translate3d(${x}%, ${y}%, 0) scale(${backdropScale})`;
  }
  function draw(now: number) {
    frame = 0;
    if (!active() || !studio) return;
    try {
      const dt = previous ? Math.min((now - previous) / 1000, .064) : 1 / 60;
      previous = now;

      let moving = false;
      const goal = props.ceilingLightOn ? 1 : 0;
      if (light !== goal) {
        light = props.isoConfig?.ambientMotion === false || Math.abs(goal - light) < .008
          ? goal : goal + (light - goal) * Math.exp(-9 * dt);
        studio.setCeiling?.(light);
        moving = light !== goal;
      }
      for (const key of ['yaw', 'pitch', 'zoom', 'panX', 'panY', 'panZ'] as const) {
        const diff = target[key] - view[key];
        if (!diff) continue;
        cameraDirty = true;
        if (props.isoConfig?.ambientMotion === false || Math.abs(diff) < (key === 'yaw' || key === 'pitch' ? .015 : .0005)) view[key] = target[key];
        else {
          view[key] += diff * (1 - Math.exp(-16 * dt));
          moving = true;
        }
      }
      if (cameraDirty) {
        alignBackdrop();
        clearHover();
        pointerDirty = true;
        // 四比三画布的布局尺寸会取整，避免一像素舍入使轻画和实时镜头错位。
        const aspect = Math.abs(width - height * 4 / 3) <= 1.5 ? 4 / 3 : width / height;
        const f = cameraFrame(view, props.isoConfig?.customBlueprint?.roomSize, aspect);
        camera.left = -f.width / 2;
        camera.right = f.width / 2;
        camera.top = f.height / 2;
        camera.bottom = -f.height / 2;
        const origin = new THREE.Vector3(...f.origin);
        camera.position.set(...f.direction).multiplyScalar(48).add(origin);
        camera.lookAt(origin);
        camera.updateProjectionMatrix();
        const dust = studio.backgroundDust;
        if (dust) {
          dust.quaternion.copy(camera.quaternion);
          dust.position.set(...f.direction).multiplyScalar(-16);
          dust.position.add(origin);
          dust.scale.setScalar(Math.max(f.width / 18, f.height / 13));
        }
        if (props.onViewChange) flushSync(() => props.onViewChange?.({ ...view, aspect }));
        const home = dioramaHomeView(props.isoConfig);
        setMoved((Object.keys(home) as (keyof typeof home)[]).some(k => view[k] !== home[k]));
        cameraDirty = false;
      }
      const motion = props.isoConfig?.ambientMotion !== false && studio.animated.length > 0;
      if (motion) {
        time += dt;
        for (const animate of studio.animated) animate(time);
      }
      if (ring && pointerDirty) {
        pointerDirty = false;
        const target = pointer && props.aiming && enabled() ? hit(pointer.x, pointer.y) : undefined;
        ring.visible = !!target && (props.aiming !== 'standee' || target.normal[1] > .94);
        if (ring.visible && target) alignSurface(ring, target.pos, target.normal);
      }
      if (burst) {
        const p = (now - burstAt) / 1400;
        if (p >= 1) {
          burst.dispose();
          burst = undefined;
        } else {
          burst.tick(p);
          moving = true;
        }
      }
      render();
      if (moving || motion) invalidate();
      else previous = 0;
    } catch { fail(); }
  }

  function reset(shot: CameraShot = 'home') {
    drag = undefined;
    Object.assign(target, cameraPreset(shot, props.layoutPreset, props.isoConfig));
    invalidate();
  }
  function measure() {
    try {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      if (!cameraDirty && width === host.clientWidth && height === host.clientHeight && renderer.getPixelRatio() === ratio) return;
      width = host.clientWidth;
      height = host.clientHeight;
      if (width && height && !lost) {
        renderer.setPixelRatio(ratio);
        renderer.setSize(width, height, false);
        cameraDirty = true;
      }
      invalidate();
    } catch { fail(); }
  }

  function init() {
    if (props.captureRef) props.captureRef.current = capture;
    if (props.spotRay) props.spotRay.current = (x, y) => hit(x, y, true);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    canvas.style.position = 'relative';
    host.appendChild(canvas);
    document.addEventListener('visibilitychange', invalidate, { signal });
    if (typeof IntersectionObserver !== 'undefined') {
      intersection = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        invalidate();
      });
      intersection.observe(host);
    }
    if (typeof ResizeObserver !== 'undefined') {
      resize = new ResizeObserver(measure);
      resize.observe(host);
    }
    window.addEventListener('resize', measure, { signal });
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault();
      lost = true;
      drag = undefined;
      stop();
      props.onContextChange?.(true);
      window.clearTimeout(timeout);
      timeout = window.setTimeout(fail, 3500);
    }, { signal });
    canvas.addEventListener('webglcontextrestored', () => {
      if (failed) return;
      window.clearTimeout(timeout);
      lost = false;
      if (props.captureRef) props.captureRef.current = capture;
      renderer.shadowMap.needsUpdate = true;
      cameraDirty = true;
      measure();
      props.onContextChange?.(false);
    }, { signal });
    canvas.addEventListener('pointerdown', e => {
      if (!enabled() || e.button !== 0 || !e.isPrimary) return;
      clearHover();
      canvas.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    }, { signal });
    canvas.addEventListener('pointermove', e => {
      hover(e);
      if (props.aiming && enabled()) {
        pointer = { x: e.clientX, y: e.clientY };
        pointerDirty = true;
        invalidate();
      }
      if (!drag || drag.id !== e.pointerId) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      if (!drag.moved) Object.assign(target, view);
      drag.moved = true;
      target.yaw = THREE.MathUtils.clamp(target.yaw - (e.clientX - drag.x) * .22, 18, 72);
      target.pitch = THREE.MathUtils.clamp(target.pitch + (e.clientY - drag.y) * .17, 20, 48);
      drag.x = e.clientX;
      drag.y = e.clientY;
      invalidate();
    }, { signal });
    canvas.addEventListener('pointerup', e => {
      if (!drag || drag.id !== e.pointerId) return;
      const click = !drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5;
      drag = undefined;
      if (!click || !enabled()) return;
      const result = hit(e.clientX, e.clientY);
      if (result && (props.aiming || result.liveAction || result.objectId || result.cabinet || result.furnitureKey)) props.onPick3d?.(result);
    }, { signal });
    canvas.addEventListener('pointerleave', () => {
      clearHover();
      pointer = undefined;
      pointerDirty = true;
      if (ring?.visible) invalidate();
    }, { signal });
    canvas.addEventListener('contextmenu', e => {
      if (!props.aiming) return;
      e.preventDefault();
      props.onCancelAim?.();
    }, { signal });
    canvas.addEventListener('lostpointercapture', () => { drag = undefined; }, { signal });
    // 立绘和热点与画布同级，指针经过这些元素时也要拦住外层滚动。
    const surface = host.parentElement ?? host;
    surface.addEventListener('wheel', e => {
      if (!enabled()) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1);
      target.zoom = THREE.MathUtils.clamp(target.zoom * Math.exp(-delta * .0012), .68, 2.65);
      invalidate();
    }, { passive: false, signal });
    canvas.addEventListener('dblclick', () => { if (enabled()) reset(); }, { signal });
    measure();
  }

  // 快照刷新经常带来内容相同的新配置对象。只在场景内容改变时重建模型，复用 WebGL 上下文。
  let configKey: string | undefined;
  function update(next: Props) {
    const old = props;
    props = next;
    if (old.paused !== next.paused || old.disableOrbit !== next.disableOrbit) alignBackdrop();
    if (old.isoConfig?.exteriorMode !== next.isoConfig?.exteriorMode
      && Math.hypot(target.panX, target.panY, target.panZ) < .05) {
      target.zoom = dioramaHomeView(next.isoConfig).zoom;
    }
    if (!enabled() || next.aiming || (hoverId && JSON.stringify(old.interactions) !== JSON.stringify(next.interactions))) clearHover();
    const key = studio && old.isoConfig === next.isoConfig ? configKey : JSON.stringify(next.isoConfig);
    if (!enabled() && (drag || old.interactiveDisabled !== next.interactiveDisabled || old.compact !== next.compact)) {
      reset();
      Object.assign(view, target);
      cameraDirty = true;
    }
    if (old.aiming !== next.aiming) {
      pointerDirty = true;
      invalidate();
    }
    const sameObjects = old.objects3d === next.objects3d || (
      JSON.stringify(old.objects3d) === JSON.stringify(next.objects3d) &&
      next.objects3d?.every(o => old.objectImages?.[o.id] === next.objectImages?.[o.id]));
    function playBurst() {
      const event = next.burst;
      if (!studio || !event || event.id === old.burst?.id || !active() || next.isoConfig?.ambientMotion === false) return;
      const pos = event.pos ?? companionHead(host, camera);
      if (!pos) return;
      burst?.dispose();
      burst = launchBurst(studio, event.kind, pos);
      burstAt = performance.now();
      invalidate();
    }
    if (studio && sameObjects && liveSceneKey(old.live) === liveSceneKey(next.live)
      && old.neighborhoodEnabled === next.neighborhoodEnabled
      && old.compact === next.compact && old.roomDate === next.roomDate && key === configKey && old.theme === next.theme && old.layoutPreset === next.layoutPreset
      && old.weatherKind === next.weatherKind && old.phase === next.phase && old.lampOn === next.lampOn
      && old.frameDataUrl === next.frameDataUrl) {
      playBurst();
      if (old.paused !== next.paused || old.ceilingLightOn !== next.ceilingLightOn) invalidate();
      return;
    }
    try {
      clearHover();
      configKey = key;
      const relighting = burst && old.lampOn !== next.lampOn && next.burst?.pos && old.burst?.id === next.burst.id;
      burst?.dispose();
      burst = undefined;
      studio?.dispose();
      studio = new Studio(invalidate, next.lampOn);
      const { skyTop, skyBottom } = buildScene(studio, next);
      sky = [skyTop, skyBottom];
      if (relighting && next.burst?.pos && studio.motion && active()) burst = launchBurst(studio, next.burst.kind, next.burst.pos);
      else playBurst();
      studio.setCeiling?.(light);
      ring = aimRing(studio);
      studio.scene.updateMatrixWorld(true);
      host.style.background = 'linear-gradient(' + skyTop + ', ' + skyBottom + ')';
      renderer.shadowMap.needsUpdate = true;
      cameraDirty = true;
      invalidate();
    } catch { fail(); }
  }
  function dispose() {
    if (props.spotRay) props.spotRay.current = null;
    if (props.captureRef?.current === capture) props.captureRef.current = null;
    burst?.dispose();
    listeners.abort();
    stop();
    window.clearTimeout(timeout);
    resize?.disconnect();
    intersection?.disconnect();
    studio?.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  }
  return { init, update, dispose, reset, capture };
}

export function Room3dDiorama(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const backdrop = useRef<SVGSVGElement>(null);
  const stage = useRef<ReturnType<typeof createStage> | null>(null);
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    try {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
      stage.current = createStage(host.current!, renderer, props, setMoved, backdrop);
      stage.current.init();
    } catch { props.onFallback(); }
    return () => {
      stage.current?.dispose();
      stage.current = null;
    };
  }, []);
  const vectors = useRef<HTMLDivElement>(null);
  const refs = new Set(props.objects3d?.flatMap(o => o.visible && !o.placement3d?.storedInCabinet &&
    o.image?.kind === 'builtin' ? [o.image.ref] : []));
  useEffect(() => {
    stage.current?.update({ ...props, builtinTexture(ref) {
      const svg = Array.from(vectors.current?.querySelectorAll('svg') ?? []).find(el => el.parentElement?.dataset.ref === ref);
      return svg ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg)) : undefined;
    } });
  }, [props]);
  const layout = roomComposition(props.layoutPreset, props.isoConfig);
  const tableName = layout.kotatsu ? '被炉桌' : layout.terrace && layout.dining ? '下午茶桌' : layout.dining ? '餐桌' : layout.desk || layout.customTable?.kind === 'desk' ? '书桌' : '茶几';
  const interactive = !props.compact && !props.interactiveDisabled;
  return <>
    {refs.size > 0 && <div ref={vectors} hidden>{Array.from(refs).map(ref =>
      <span key={ref} data-ref={ref}><RoomPropSvg propId={ref} size={384} /></span>)}</div>}
    <div ref={host} className={'cw-room-3d' + (interactive ? ' is-interactive' : '') + (props.aiming ? ' is-aiming' : '')}
      aria-hidden="true">
      {props.isoConfig?.exteriorMode !== 'minimal' && <BackdropSvg props={props} svgRef={backdrop}/>}
      <div className="cw-room-tooltip" hidden><strong /><span /></div>
    </div>
    {!props.compact && !props.interactiveDisabled && <div className="cw-room-3d-tools">
      {props.aiming ? <>
        <span>{props.aiming === 'surface' ? '点击表面贴放' : '点击水平面立放'} · 右键或 Esc 取消</span>
        <button type="button" onClick={props.onCancelAim}>取消</button>
      </> : <>
        <span title="拖动旋转 · 滚轮缩放 · 双击归位">3D 盲盒</span>
        {props.onSwitch3d && <button type="button" disabled={props.switching3d}
          onClick={() => props.onSwitch3d?.(false)}>切为 2.5D 轻画</button>}
        <select aria-label="切换电影机位" value="" onChange={e => stage.current?.reset(e.target.value as CameraShot)}>
          <option value="" disabled>机位</option>
          <option value="home">全景</option>
          {(layout.kotatsu || layout.dining || layout.desk || layout.customTable || layout.tea) &&
            <option value="table">{tableName}</option>}
          <option value="window">{layout.tatami ? '窗边庭院' : '窗边'}</option>
          {!layout.hidden.has('cabinet') && (layout.base !== 'empty' || layout.cabinet || props.objects3d?.some(o =>
            o.placement3d?.mode === 'cabinet' && !o.placement3d.storedInCabinet)) && <option value="cabinet">展示柜</option>}
        </select>
        {props.captureRef && props.onCapture && <button type="button" className="cw-room-shutter"
          disabled={props.capturing} title="拍进时光相册" aria-label="拍进时光相册"
          onClick={() => props.onCapture?.(props.captureRef!)}><Camera size={15} /></button>}
      </>}
      {interactive && moved && <button type="button" title="归位视角" aria-label="归位视角" onClick={() => stage.current?.reset()}>↺<span> 归位视角</span></button>}
    </div>}
  </>;
}
