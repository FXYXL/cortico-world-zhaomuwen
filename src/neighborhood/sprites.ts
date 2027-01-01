import { createHash } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { crc32, inflateSync } from 'node:zlib';
import { Area, uuid } from './store.ts';
import { spriteLimit } from './protocol.ts';
import type { Pairing } from './pairing.ts';
import type { GuestSpriteRef } from './shared-types.ts';

type Asset = Extract<GuestSpriteRef, { kind: 'asset' }>;

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('无效的透明 PNG 贴纸');
}

function unfilter(row: Buffer, previous: Buffer | undefined, step: number, filter: number) {
  check(filter <= 4);
  if (!filter) return;
  for (let i = 0; i < row.length; i++) {
    const a = row[i - step] ?? 0, b = previous?.[i] ?? 0, c = previous?.[i - step] ?? 0;
    if (filter === 1) row[i] += a;
    else if (filter === 2) row[i] += b;
    else if (filter === 3) row[i] += (a + b) >> 1;
    else {
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      row[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    }
  }
}

// 仅保留绘制像素所需的块，避免携带 EXIF、提示词、文本或其他私有元数据。
export function staticSprite(bytes: Buffer) {
  check(bytes.length <= spriteLimit && bytes.length >= 57
    && bytes.toString('hex', 0, 16) === '89504e470d0a1a0a0000000d49484452');
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  const depth = bytes[24], color = bytes[25], interlace = bytes[28];
  const channels = [1, 0, 3, 1, 2, 0, 4][color];
  check(width && height && width <= 512 && height <= 512 && channels && !bytes[26] && !bytes[27] && interlace <= 1);
  check((color === 3 ? [1, 2, 4, 8] : color === 0 ? [1, 2, 4, 8, 16] : [8, 16]).includes(depth));
  const chunks = [bytes.subarray(0, 8)], data: Buffer[] = [];
  let palette = 0, ended = false, dataClosed = false;
  let transparent: Buffer | undefined;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const size = bytes.readUInt32BE(offset), end = offset + 8 + size;
    check(end + 4 <= bytes.length && crc32(bytes.subarray(offset + 4, end)) === bytes.readUInt32BE(end));
    const type = bytes.toString('latin1', offset + 4, offset + 8);
    const payload = bytes.subarray(offset + 8, end);
    if (data.length && type !== 'IDAT') dataClosed = true;
    let keep = true;
    switch (type) {
      case 'IHDR': check(offset === 8); break;
      case 'PLTE':
        check(!palette && !data.length && !transparent && color !== 0 && color !== 4
          && size && size % 3 === 0 && size <= 768);
        palette = size / 3;
        check(color !== 3 || palette <= 2 ** depth);
        break;
      case 'tRNS':
        check(!transparent && !data.length && (color === 3 ? size && size <= palette && payload.some(v => v < 255)
          : color === 0 ? size === 2 : color === 2 && size === 6));
        transparent = payload;
        break;
      case 'IDAT':
        check(!dataClosed && (color !== 3 || palette));
        data.push(payload);
        break;
      case 'IEND': check(!size && data.length && end + 4 === bytes.length); ended = true; break;
      default:
        check(/^[a-z][a-zA-Z]{3}$/.test(type) && !['acTL', 'fcTL', 'fdAT'].includes(type));
        keep = false;
    }
    if (keep) chunks.push(bytes.subarray(offset, end + 4));
    offset = end + 4;
  }
  check(ended && (transparent || color === 4 || color === 6));
  // 按普通扫描行或 Adam7 的七遍扫描计算精确解压上界。
  const passes = interlace ? [[0,0,8,8], [4,0,8,8], [0,4,4,8], [2,0,4,4], [0,2,2,4], [1,0,2,2], [0,1,1,2]] : [[0,0,1,1]];
  const rows: { stride: number; pixels: number; first: boolean }[] = [];
  for (const [x, y, dx, dy] of passes) {
    if (x >= width) continue;
    const pixels = Math.ceil((width - x) / dx);
    const stride = 1 + Math.ceil(pixels * channels * depth / 8);
    for (let line = y; line < height; line += dy) rows.push({ stride, pixels, first: line === y });
  }
  const maxOutputLength = rows.reduce((n, row) => n + row.stride, 0);
  const packed = Buffer.concat(data);
  // 部分 Node 类型声明遗漏了 info 为 true 时返回的解压引擎。
  const { buffer, engine } = inflateSync(packed, { maxOutputLength, info: true }) as unknown as {
    buffer: Buffer; engine: { bytesWritten: number };
  };
  check(buffer.length === maxOutputLength && engine.bytesWritten === packed.length);
  // 还原滤波后确认实际存在透明像素，不能仅凭颜色类型放行全不透明的照片。
  let start = 0, hasAlpha = false;
  let previous: Buffer | undefined;
  const max = 2 ** depth - 1;
  for (const { stride, pixels, first } of rows) {
    const row = buffer.subarray(start + 1, start + stride);
    unfilter(row, first ? undefined : previous, Math.ceil(channels * depth / 8), buffer[start]);
    const sample = (i: number) => depth === 16 ? row.readUInt16BE(i * 2)
      : (row[(i * depth) >> 3] >> (8 - depth - (i * depth % 8))) & max;
    for (let x = 0; x < pixels; x++) {
      if (color === 3) {
        const index = sample(x);
        check(index < palette);
        if ((transparent?.[index] ?? 255) < 255) hasAlpha = true;
      } else if (transparent) {
        if (sample(x * channels) === transparent.readUInt16BE(0) && (channels === 1 ||
          (sample(x * 3 + 1) === transparent.readUInt16BE(2) && sample(x * 3 + 2) === transparent.readUInt16BE(4)))) hasAlpha = true;
      } else if (sample((x + 1) * channels - 1) < max) hasAlpha = true;
    }
    previous = row;
    start += stride;
  }
  check(hasAlpha);
  const png = Buffer.concat(chunks);
  const ref: Asset = { kind: 'asset', width, height, size: png.length, sha256: createHash('sha256').update(png).digest('hex') };
  return { png, ref };
}

function blob(pairing: Pairing, peer: string, hash: string) {
  check(/^[a-f0-9]{64}$/.test(hash));
  return 'blobs/' + uuid(pairing.binding(peer).channelId) + '/' + hash + '.png';
}

export function publishSprite(pairing: Pairing, peer: string, source: { dir: string; file: string }) {
  check(isAbsolute(source.dir) && !source.dir.split(/[\\/]/).includes('..'));
  check(pairing.get(peer).shareSprite === true && /^(idle|sit|wave|sleep)\.png$/i.test(source.file));
  const { png, ref } = staticSprite(new Area(source.dir).readBytes(source.file, spriteLimit));
  pairing.store.shared.writeBytes(blob(pairing, peer, ref.sha256), pairing.sealSprite(peer, ref.sha256, png));
  return ref;
}

export function receiveSprite(pairing: Pairing, peer: string, asset: Asset) {
  const bytes = pairing.store.shared.readBytes(blob(pairing, peer, asset.sha256), spriteLimit + 28);
  check(bytes.length === asset.size + 28);
  const { png, ref } = staticSprite(pairing.openSprite(peer, asset.sha256, bytes));
  check(ref.sha256 === asset.sha256 && ref.size === asset.size && ref.width === asset.width && ref.height === asset.height);
  return 'data:image/png;base64,' + png.toString('base64');
}

export function removeSprite(pairing: Pairing, peer: string, hash: string) {
  pairing.store.shared.remove(blob(pairing, peer, hash));
}
