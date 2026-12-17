import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';

import { imageHasContent } from '../src/world.ts';

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const head = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head, data])), 0);
  return Buffer.concat([len, head, data, crc]);
}

function makeRgbPng(width: number, height: number, pixel: (x: number, y: number) => [number, number, number]): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3);
    row[0] = 0;
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = pixel(x, y);
      row[1 + x * 3] = r;
      row[2 + x * 3] = g;
      row[3 + x * 3] = b;
    }
    rows.push(row);
  }
  const idat = deflateSync(Buffer.concat(rows));
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

test('imageHasContent 能正确识别黑屏、纯色帧、有内容画面和损坏文件', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'companion-screen-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const black = join(dir, 'black.png');
  writeFileSync(black, makeRgbPng(16, 16, () => [0, 0, 0]));
  assert.equal(imageHasContent(black), false);

  const solid = join(dir, 'solid.png');
  writeFileSync(solid, makeRgbPng(16, 16, () => [120, 140, 160]));
  assert.equal(imageHasContent(solid), false);

  const desktop = join(dir, 'desktop.png');
  writeFileSync(desktop, makeRgbPng(16, 16, (x, y) => (x < 8 && y < 8 ? [240, 240, 240] : [30, 40, 60])));
  assert.equal(imageHasContent(desktop), true);

  const broken = join(dir, 'broken.png');
  writeFileSync(broken, Buffer.from('not-a-png'));
  assert.equal(imageHasContent(broken), false);
  assert.equal(imageHasContent(join(dir, 'missing.png')), false);
});
