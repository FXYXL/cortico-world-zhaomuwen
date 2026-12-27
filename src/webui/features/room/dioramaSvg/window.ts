import type { RoomSceneSvgProps } from '../RoomSceneSvg';
import type { rooms } from './rooms';
import { surfaceMatrix } from './math';

export type Scene = ReturnType<typeof rooms>;

export function windowGlass(scene: Scene, props: RoomSceneSvgProps) {
  const { layout: { plan: { pane, unit }, size, terrace }, frame } = scene;
  const style = props.isoConfig?.windowStyle ?? 'bay';
  const height = pane.top - pane.sill;
  const rise = Math.min(pane.width / 2, height * .43) / height * 100;
  const shape = style === 'arch' ? 'M0 100V' + rise + 'A80 ' + rise + ' 0 0 1 160 ' + rise + 'V100Z' : 'M0 0H160V100H0Z';
  const back = surfaceMatrix(frame, [pane.x, pane.sill + height / 2, -size.depth / 2 - .015],
    [0, 0, 1], pane.width, height);
  const left = terrace ? surfaceMatrix(frame, [-size.width / 2, (size.height + .86 * unit) / 2, 0],
    [1, 0, 0], size.depth, size.height - .86 * unit) : undefined;
  return { back, left, shape, style };
}

export function skyColors(scene: Scene, props: RoomSceneSvgProps) {
  const scenic = props.isoConfig?.windowScenic ?? 'auto';
  const night = props.phase === 'night', dusk = props.phase === 'dusk';
  const horizon = scene.windowSky?.[1] ?? scene.skyBottom;
  return { scenic, night, dusk, horizon, sunY: night ? 24 : dusk || scenic === 'sunset_sea' ? 53 : props.phase === 'morning' ? 34 : 19 };
}
