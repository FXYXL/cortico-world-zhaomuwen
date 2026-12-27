import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inspectSessionBlobs, stripSessionBlobs } from '../src/studio/session-blobs.ts';
import { executeStudioDraw } from '../src/studio/imggen-service.ts';
import { defaultStudioImggenSettings, saveProfileApiKey, writeImggenSettings } from '../src/studio/imggen-store.ts';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { deflateSync } from 'node:zlib';

/** 构造一张指定宽高的有效 PNG（带杂色像素以保证原始体积 > 100KB，测试真实压缩与高清分流）。 */
function makeNoisyPng(width: number, height: number): Buffer {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer): number => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  let seed = 1234567;
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 3 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const off = rowStart + 1 + x * 3;
      raw[off] = (x + (seed & 0x3f)) & 0xff;
      raw[off + 1] = (y + ((seed >>> 8) & 0x3f)) & 0xff;
      raw[off + 2] = ((x ^ y) + ((seed >>> 16) & 0x3f)) & 0xff;
    }
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('主会话图片附件体检与安全剥离（保留最近 N 条 / 全部移出 + 自动备份 + 不伤正文）', () => {
  const root = mkdtempSync(join(tmpdir(), 'cw-session-blobs-'));
  const dataDir = join(root, 'private-companion');
  mkdirSync(dataDir, { recursive: true });
  const sessionPath = join(root, 'session-main.jsonl');

  try {
    // 1. 不存在文件时优雅返回 available: false
    const missing = inspectSessionBlobs(dataDir);
    assert.equal(missing.available, false);
    assert.equal(missing.totalBlobs, 0);

    // 2. 写入混合记录：普通对话 + 3 条工坊生图 + 1 条视频分镜图，并在同级 media/ 落盘对应图片体积
    const mediaDir = join(root, 'media');
    mkdirSync(mediaDir, { recursive: true });
    writeFileSync(join(mediaDir, '1.png'), Buffer.alloc(120 * 1024));
    writeFileSync(join(mediaDir, '2.png'), Buffer.alloc(380 * 1024));
    writeFileSync(join(mediaDir, '3.png'), Buffer.alloc(240 * 1024));
    writeFileSync(join(mediaDir, '4.png'), Buffer.alloc(260 * 1024));
    const rows = [
      JSON.stringify({ version: 1, item: { role: 'user', content: '早安' }, context: { ts: '2026-12-11T01:00:00Z' } }),
      JSON.stringify({
        version: 1,
        item: { role: 'user', content: '[工坊生图 img-100001-aaaa.png]' },
        context: { ts: '2026-12-11T01:01:00Z', blobs: [{ handle: 'log:1.png', mime: 'image/png', name: 'img-100001-aaaa.png', fallbackText: '[工坊生图 img-100001-aaaa.png]' }] },
      }),
      JSON.stringify({
        version: 1,
        item: { role: 'user', content: '视频分镜' },
        context: { ts: '2026-12-11T01:02:00Z', blobs: [{ handle: 'log:2.png', mime: 'image/png', name: 'storyboard-1.png', fallbackText: '视频分镜图' }] },
      }),
      JSON.stringify({
        version: 1,
        item: { role: 'user', content: '[工坊生图 img-100003-cccc.png]' },
        context: { ts: '2026-12-11T01:03:00Z', blobs: [{ handle: 'log:3.png', mime: 'image/png', name: 'img-100003-cccc.png', fallbackText: '[工坊生图 img-100003-cccc.png]' }] },
      }),
      JSON.stringify({
        version: 1,
        item: { role: 'user', content: '[工坊生图 img-100004-dddd.png]' },
        context: { ts: '2026-12-11T01:04:00Z', blobs: [{ handle: 'log:4.png', mime: 'image/png', name: 'img-100004-dddd.png', fallbackText: '[工坊生图 img-100004-dddd.png]' }] },
      }),
    ];
    writeFileSync(sessionPath, `${rows.join('\n')}\n`, 'utf8');

    const st1 = inspectSessionBlobs(dataDir);
    assert.equal(st1.available, true);
    assert.equal(st1.totalLines, 5);
    assert.equal(st1.blobLines, 4);
    assert.equal(st1.totalBlobs, 4);
    assert.equal(st1.studioBlobs, 3);
    assert.equal(st1.otherBlobs, 1);
    assert.equal(st1.sizedBlobs, 4);
    assert.equal(st1.totalBytes, 1000 * 1024);
    assert.equal(st1.studioBytes, 620 * 1024);
    assert.equal(st1.otherBytes, 380 * 1024);
    assert.equal(st1.warning, false);

    // 3. 保留最近 2 条含图消息，移出更早的 2 条
    const resKeep = stripSessionBlobs(dataDir, { keepRecent: 2 });
    assert.equal(resKeep.ok, true);
    assert.equal(resKeep.removedBlobs, 2);
    assert.equal(resKeep.keptBlobs, 2);
    assert.equal(resKeep.status.totalBlobs, 2);
    assert.equal(resKeep.status.totalBytes, 500 * 1024);
    assert.ok(resKeep.backupFile.startsWith('session-main.jsonl.bak-'));
    assert.equal(existsSync(join(root, resKeep.backupFile)), true);

    // 正文文字与总行数完整保留
    const afterKeep = readFileSync(sessionPath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.equal(afterKeep.length, 5);
    assert.equal(afterKeep[1].item.content, '[工坊生图 img-100001-aaaa.png]');
    assert.equal(afterKeep[1].context.blobs, undefined);
    assert.equal(afterKeep[3].context.blobs.length, 1);
    assert.equal(afterKeep[4].context.blobs.length, 1);

    // 4. 全部移出
    const resAll = stripSessionBlobs(dataDir, { keepRecent: 0 });
    assert.equal(resAll.removedBlobs, 2);
    assert.equal(resAll.keptBlobs, 0);
    assert.equal(resAll.status.totalBlobs, 0);
    assert.equal(resAll.status.totalBytes, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('双通道预览压缩：模型上下文收到轻巧压缩预览图，同时通过 registerHdBlob 拿到无损高清原图句柄供 pet_say 使用', async (t) => {
  const bigPng = makeNoisyPng(640, 640);
  assert.ok(bigPng.length > 120 * 1024, `测试 PNG 体积应 > 120KB，实际 ${bigPng.length}`);

  const server = createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ data: [{ b64_json: bigPng.toString('base64') }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = server.address() as AddressInfo;
  t.after(() => server.close());

  const dir = mkdtempSync(join(tmpdir(), 'cw-dual-blob-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const settings = defaultStudioImggenSettings();
  settings.returnBlobToSession = true;
  settings.compressSessionBlob = true;
  settings.sessionBlobMaxEdge = 512;
  settings.cloudAsyncTool = false;
  settings.profiles[0] = {
    ...settings.profiles[0],
    endpoint: `http://127.0.0.1:${port}/v1/images/generations`,
    model: 'mock-model',
    requestStyle: 'openai',
    refMode: 'none',
  };
  writeImggenSettings(dir, settings);
  saveProfileApiKey(dir, settings.profiles[0].id, 'test-mock-key');

  const hdRegistered: Array<{ size: number; mime: string; name: string }> = [];
  const res = await executeStudioDraw(
    dir,
    {
      prompt: '测试双通道压缩预览与高清原图分离',
      source: 'tool',
      asyncMode: false,
    },
    {
      registerHdBlob: async (blob) => {
        hdRegistered.push({ size: blob.bytes.length, mime: blob.mime, name: blob.name });
        return 'log:hd-fullres-0001.png';
      },
    },
  );

  assert.equal(res.ok, true);
  assert.equal(res.records.length, 1);
  assert.equal(res.blobs?.length, 1);

  if (process.platform === 'win32') {
    // Windows 下自动压成小 JPEG 预览图，同时把完整无损 PNG 注册到 archive-only 拿到高清句柄
    assert.equal(res.blobs![0].mime, 'image/jpeg');
    assert.ok(res.blobs![0].bytes.length < bigPng.length, '预览图体积应显著小于无损原图');
    assert.equal(hdRegistered.length, 1);
    assert.equal(hdRegistered[0].mime, 'image/png');
    assert.equal(hdRegistered[0].size, bigPng.length);
    assert.match(res.message, /log:hd-fullres-0001\.png/);
    assert.match(res.message, /无损高清原图/);
  }
});
