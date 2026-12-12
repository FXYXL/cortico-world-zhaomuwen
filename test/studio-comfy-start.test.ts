import assert from 'node:assert/strict';
import test from 'node:test';
import { ensureComfyReady } from '../src/studio/comfy-provider.ts';
import { normalizeImggenSettings } from '../src/studio/imggen-store.ts';

const local = 'http://127.0.0.1:8188';
const refused = () => Promise.reject(Object.assign(new TypeError('fetch failed'), {
  cause: { code: 'ECONNREFUSED' },
}));

test('自动启动独立于跨架构重启，旧配置默认关闭', () => {
  assert.equal(normalizeImggenSettings({ comfyRestartOnArchSwitch: true }).comfyAutoStart, false);
  const settings = normalizeImggenSettings({ comfyAutoStart: true });
  assert.equal(settings.comfyAutoStart, true);
  assert.equal(settings.comfyRestartOnArchSwitch, false);
});

test('服务在线时直接复用，无需启动命令', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ devices: [] }));
  assert.equal(await ensureComfyReady(local, ''), false);
});

test('连接拒绝时校验开关、地址、命令和端口', async (t) => {
  t.mock.method(globalThis, 'fetch', refused);
  await assert.rejects(ensureComfyReady(local), /连接被拒绝/);
  await assert.rejects(ensureComfyReady('http://example.invalid:8188', ''), /只能唤醒本机/);
  await assert.rejects(ensureComfyReady(local, ''), /启动命令/);
  await assert.rejects(ensureComfyReady(local, `"${process.execPath}" --port 8199`), /端口与档案/);
  await assert.rejects(ensureComfyReady(local, `"${process.execPath}" --listen 0.0.0.0`), /回环地址/);
});

test('接口异常和超时不触发启动', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }));
  await assert.rejects(ensureComfyReady(local, ''), /HTTP 503/);
  fetchMock.mock.mockImplementation(async () => { throw new DOMException('超时', 'TimeoutError'); });
  await assert.rejects(ensureComfyReady(local, ''), /请求 ComfyUI 超时/);
});

test('取得锁后发现服务已恢复，不重复启动', async (t) => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls += 1;
    return calls === 1 ? refused() : Response.json({ devices: [] });
  });
  assert.equal(await ensureComfyReady('http://127.0.0.1:38188', `"${process.execPath}" --port 38188`), false);
  assert.equal(calls, 2);
});
