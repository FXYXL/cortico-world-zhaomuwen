import * as T from 'three';
import { local, round, type Frame } from './math';

type Particle = 'steam' | 'note' | 'spark' | 'firefly' | 'petal' | 'halo';

function particle(kind: Particle, x: number, y: number, r: number, color: string, opacity: number,
  id: string, motion: boolean, index: number) {
  const anim = kind === 'halo' ? 'pulse' : kind === 'note' ? 'spark' : kind;
  const radius = round(r);
  const aura = kind === 'steam' ? 'mist' : color === '#ff469d' ? 'rose'
    : color.startsWith('#ff7') || color === '#ff8a32' || color === '#ff8758' ? 'coral'
    : color === '#59cfff' ? 'ice' : color === '#61ffd1' || color === '#74ffd6' ? 'mint' : 'amber';
  return <g key={index} transform={'translate(' + round(x) + ' ' + round(y) + ')'} opacity={opacity} pointerEvents="none" data-particle={kind}>
    <g className={motion ? 'cw-svg-' + anim : undefined} style={motion ? { animationDelay: -(index * .73 % 3) + 's' } : undefined}>
      {kind === 'halo' || kind === 'firefly' ? <>
        <circle r={radius} fill={'url(#' + id + aura + ')'}/>
        {kind === 'firefly' && <circle r="1.1" fill="#fffbb4"/>}
      </> : kind === 'steam' ? <>
        <circle r={radius} fill={'url(#' + id + aura + ')'}/>
        <path d="M-1 5Q2 2 0 0T1-5" stroke={color} strokeWidth="1.3" fill="none" strokeLinecap="round" opacity=".85"/>
      </> : kind === 'petal' ? <ellipse rx={radius} ry={round(r * .54)} transform={'rotate(' + index * 71 + ')'} fill={color}/>
        : <path fill={color} stroke="#a66137" strokeOpacity=".25" strokeWidth=".35" transform={'scale(' + round(r / 5) + ')'}
          d={kind === 'note' ? 'M1-5Q6-4 5 0L2-2V3a2.6 2-20 1 1-1.3-1.6Z' : 'M0-5Q.6-.6 4 0Q.6.6 0 5Q-.6.6-4 0Q-.6-.6 0-5'}/>}
    </g>
  </g>;
}

export function sprite(obj: T.Sprite, frame: Frame, id: string, motion: boolean, index: number) {
  const [x, y] = local(frame, obj.matrixWorld)();
  const r = obj.matrixWorld.getMaxScaleOnAxis() * 300 / frame.height;
  const glyph = obj.userData.glyph;
  const kind = glyph === undefined ? 'halo' : !glyph ? 'steam' : glyph === '♪' ? 'note' : 'spark';
  return particle(kind, x, y, kind === 'spark' ? r * .72 : r, '#' + obj.material.color.getHexString(),
    kind === 'halo' ? obj.material.opacity * .76 : kind === 'steam' ? .58 : .95, id, motion, index);
}

// 实例矩阵已经由三维场景算好首帧。沿用相同位置，减少蒸汽和花瓣的采样数量。
export function motes(obj: T.InstancedMesh, frame: Frame, id: string, motion: boolean, season: string) {
  const material = obj.material as T.MeshBasicMaterial;
  const exterior = obj.userData.exteriorParticle;
  const kind = exterior ?? (material.map?.name === 'glow' ? 'firefly' : season === 'spring' ? 'petal'
    : season === 'qixi' ? 'spark' : 'steam');
  const matrix = new T.Matrix4(), nodes = [];
  for (let i = 0; i < obj.count; i += exterior ? 1 : kind === 'steam' ? 3 : kind === 'firefly' ? 1 : 2) {
    obj.getMatrixAt(i, matrix);
    matrix.premultiply(obj.matrixWorld);
    const radius = matrix.getMaxScaleOnAxis() * 600 / frame.height;
    if (radius < .35) continue;
    const [x, y] = local(frame, matrix)();
    if (kind === 'rain' || kind === 'snow') {
      nodes.push(<g key={i} data-particle={kind} className={motion ? 'cw-svg-' + kind : undefined}
        style={motion ? { animationDelay: -i * .73 + 's' } : undefined}>
        {kind === 'rain' ? <path d={'M' + round(x) + ' ' + round(y) + 'l-2 9'} stroke="#def5ff" strokeLinecap="round"/>
          : <circle cx={round(x)} cy={round(y)} r={round(radius)} fill="#fff"/>}
      </g>);
      continue;
    }
    nodes.push(particle(kind, x, y, radius, '#' + material.color.getHexString(), material.opacity, id, motion, i));
  }
  return <g pointerEvents="none">{nodes}</g>;
}
