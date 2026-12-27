import type { Room3dBlueprint, Room3dBlueprintItem, RoomVector } from './types.ts';

export const itemKinds = [
  'bed', 'desk', 'sofa', 'bookshelf', 'cabinet', 'plant', 'lamp', 'rug', 'table', 'chair', 'box',
  'cylinder', 'sphere', 'arch', 'pillow', 'framed_art', 'lights',
] as const;

export const defaultSize = { width: 8.4, depth: 8.0, height: 4.0 };

function record(value: unknown, path: string, keys: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype)
    throw Error(path + ' 应为 JSON 对象');
  const extra = Object.keys(value).find(k => !keys.includes(k));
  if (extra !== undefined) throw Error(path + ' 含未知字段 ' + extra.slice(0, 32));
  return value as Record<string, unknown>;
}

function num(value: unknown, low: number, high: number, path: string) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw Error(path + ' 应为有限数字');
  return Math.min(high, Math.max(low, value));
}

function label(value: unknown, path: string) {
  if (typeof value !== 'string') throw Error(path + ' 应为文本');
  return value.trim().slice(0, 48);
}

function color(value: unknown, path: string) {
  if (typeof value !== 'string' || !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value))
    throw Error(path + ' 应为 #RGB 或 #RRGGBB 色值');
  return value;
}

function vector(v: unknown, min: RoomVector, max: RoomVector, path: string): RoomVector {
  if (!Array.isArray(v) || v.length !== 3) throw Error(path + ' 应包含三个坐标');
  return [num(v[0], min[0], max[0], path), num(v[1], min[1], max[1], path), num(v[2], min[2], max[2], path)];
}

/** 前后端共用白名单。只构造新数据，拒绝整份不完整或含扩展指令的蓝图。 */
export function parseBlueprint(raw: unknown): Room3dBlueprint {
  const r = record(raw, '蓝图', ['name', 'basePreset', 'palette', 'roomSize', 'items']);
  if (!Array.isArray(r.items) || r.items.length > 60) throw Error('items 应为数组，最多 60 件');
  const result: Room3dBlueprint = { items: [] };
  if (r.name !== undefined) result.name = label(r.name, 'name');
  if (r.basePreset !== undefined) {
    if (r.basePreset !== 'empty' && r.basePreset !== 'bedroom' && r.basePreset !== 'living')
      throw Error('basePreset 仅支持 empty、bedroom 或 living');
    result.basePreset = r.basePreset;
  }
  if (r.roomSize !== undefined) {
    const s = record(r.roomSize, 'roomSize', Object.keys(defaultSize));
    result.roomSize = {
      width: num(s.width, 4, 12, 'width'), depth: num(s.depth, 4, 12, 'depth'),
      height: num(s.height, 3.2, 6, 'height'),
    };
  }
  if (r.palette !== undefined) {
    const keys = ['wall', 'floor', 'accent', 'wood', 'skyTop', 'skyBottom'] as const;
    const palette = record(r.palette, 'palette', [...keys]);
    result.palette = {};
    for (const k of keys) if (palette[k] !== undefined) result.palette[k] = color(palette[k], k);
  }
  const { width: w, depth: d, height: h } = result.roomSize ?? defaultSize;
  for (const [i, value] of r.items.entries()) {
    const path = 'items[' + i + '].';
    const o = record(value, path, ['id', 'label', 'kind', 'pos', 'rotY', 'size', 'color', 'secondaryColor',
      'emissive', 'emissiveIntensity', 'roughness', 'metalness']);
    const kind = itemKinds.find(k => k === o.kind);
    if (!kind) throw Error(path + 'kind 未知');
    const item: Room3dBlueprintItem = {
      kind, pos: vector(o.pos, [-w / 2, 0, -d / 2], [w / 2, h, d / 2], path + 'pos'),
    };
    if (o.size !== undefined) item.size = vector(o.size, [.02, .02, .02], [w, h, d], path + 'size');
    if (o.rotY !== undefined) item.rotY = num(o.rotY, -360, 360, path + 'rotY');
    for (const k of ['id', 'label'] as const) if (o[k] !== undefined) item[k] = label(o[k], path + k);
    for (const k of ['color', 'secondaryColor', 'emissive'] as const)
      if (o[k] !== undefined) item[k] = color(o[k], path + k);
    for (const k of ['metalness', 'roughness', 'emissiveIntensity'] as const)
      if (o[k] !== undefined) item[k] = num(o[k], 0, k === 'emissiveIntensity' ? 5 : 1, path + k);
    result.items.push(item);
  }
  return result;
}
