import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StudioComfyQueue, type ComfyIdleFreeResult } from '../src/studio/comfy-queue.ts';
import { freeComfyMemoryIfIdle, isComfyServerIdle } from '../src/studio/comfy-provider.ts';
import { readImggenSettings, writeImggenSettings } from '../src/studio/imggen-store.ts';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('comfyIdleFreeMinutes 配置默认关闭并按 0..1440 安全归一化持久化', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cw-comfy-idle-cfg-'));
  try {
    assert.equal(readImggenSettings(dir).comfyIdleFreeMinutes, 0);

    const saved1 = writeImggenSettings(dir, { ...readImggenSettings(dir), comfyIdleFreeMinutes: 15 });
    assert.equal(saved1.comfyIdleFreeMinutes, 15);
    assert.equal(readImggenSettings(dir).comfyIdleFreeMinutes, 15);

    const savedNeg = writeImggenSettings(dir, { ...readImggenSettings(dir), comfyIdleFreeMinutes: -10 });
    assert.equal(savedNeg.comfyIdleFreeMinutes, 0);

    const savedOver = writeImggenSettings(dir, { ...readImggenSettings(dir), comfyIdleFreeMinutes: 9999 });
    assert.equal(savedOver.comfyIdleFreeMinutes, 1440);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('队列清空后按设定空闲时长自动卸载；新任务入队重置倒计时，繁忙则顺延不误伤', async () => {
  let idleMinutes = 2;
  const calls: string[] = [];
  const results: ComfyIdleFreeResult[] = ['busy', 'freed'];

  const queue = new StudioComfyQueue({
    getIdleFreeMinutes: () => idleMinutes,
    idleMsPerMinute: 25,
    freeIfIdle: async (url) => {
      calls.push(url);
      return results.shift() ?? 'freed';
    },
  });

  const jobMeta = {
    profileId: 'p1',
    profileName: '本地测试',
    arch: 'flux_klein',
    prompt: 'test',
    source: 'panel' as const,
    comfyUrl: 'http://127.0.0.1:8188',
  };

  // 第一个任务完成后开始 50ms 倒计时，但在 20ms 时新任务入队取消旧倒计时
  const first = queue.enqueue(jobMeta, async () => ({ recordIds: ['r1'], filenames: ['a.png'] }));
  await first.wait;
  await sleep(20);
  assert.equal(calls.length, 0);

  const second = queue.enqueue(jobMeta, async () => {
    await sleep(30);
    return { recordIds: ['r2'], filenames: ['b.png'] };
  });
  await second.wait;
  assert.equal(calls.length, 0);

  // 第一个 50ms 到点：遇到 busy，应记录一次探测并自动顺延再查，最终 freed 后不再重复触发
  await sleep(75);
  assert.equal(calls.length, 1);
  await sleep(80);
  assert.equal(calls.length, 2);
  await sleep(90);
  assert.equal(calls.length, 2);

  // 关闭空闲卸载或 clearAll 后不再触发
  idleMinutes = 0;
  const third = queue.enqueue(jobMeta, async () => ({ recordIds: ['r3'], filenames: ['c.png'] }));
  await third.wait;
  await sleep(75);
  assert.equal(calls.length, 2);
  queue.clearAll();
});

test('freeComfyMemoryIfIdle 先探测 GET /queue，仅在全局空闲时发送 POST /free', async () => {
  let queueBusy = true;
  const freePayloads: Array<Record<string, unknown>> = [];

  const server = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/queue') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        queue_running: queueBusy ? [['prompt-1']] : [],
        queue_pending: [],
      }));
      return;
    }
    if (req.method === 'POST' && req.url === '/free') {
      let body = '';
      req.on('data', (chunk) => { body += String(chunk); });
      req.on('end', () => {
        freePayloads.push(JSON.parse(body || '{}') as Record<string, unknown>);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{}');
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    assert.equal(await isComfyServerIdle(baseUrl), 'busy');
    assert.equal(await freeComfyMemoryIfIdle(baseUrl), 'busy');
    assert.equal(freePayloads.length, 0);

    queueBusy = false;
    assert.equal(await isComfyServerIdle(baseUrl), 'idle');
    assert.equal(await freeComfyMemoryIfIdle(baseUrl), 'freed');
    assert.equal(freePayloads.length, 1);
    assert.deepEqual(freePayloads[0], { unload_models: true, free_memory: true });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
