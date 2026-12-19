import assert from 'node:assert/strict';
import test from 'node:test';
import { ensureComfyReady, formatComfyExecutionError, generateComfyImages } from '../src/studio/comfy-provider.ts';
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
  await assert.rejects(ensureComfyReady(local, ''), /出图与 QQ.*启动命令/);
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

test('入队后轮询连续断连只重试一次，并提示重新启动 ComfyUI', { timeout: 5000 }, async (t) => {
  const { profiles } = normalizeImggenSettings({
    profiles: [{ backend: 'comfyui', comfyUrl: local, comfyArch: 'illustrious', comfyDefaultModel: 'test.safetensors' }],
  });
  let submissions = 0;
  let polls = 0;
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === `${local}/system_stats`) return Response.json({ devices: [] });
    if (url === `${local}/history?max_items=6`) return Response.json({});
    if (url === `${local}/prompt`) {
      submissions++;
      return Response.json({ prompt_id: 'job-1' });
    }
    if (url === `${local}/history/job-1`) {
      polls++;
      if (polls === 1) return refused();
      throw new TypeError('fetch failed');
    }
    return new Response('', { status: 404 });
  });
  await assert.rejects(
    generateComfyImages({ profile: profiles[0], prompt: 'cat', negative: '', size: '1024x1024', count: 1, loras: [] }),
    { message: '本地 ComfyUI 在生图过程中断开连接（可能因虚拟内存或显存不足崩溃退出），可点击「启动 ComfyUI」重新拉起后再试；若频繁发生，建议扩容 Windows 页面文件或在启动参数加入 --disable-pinned-memory。' },
  );
  assert.equal(submissions, 1);
  assert.equal(polls, 2);
});

test('执行报错清理换行，仅对疑似内存不足的错误附加排查提示', () => {
  const format = (message: string) => formatComfyExecutionError(
    JSON.stringify([['execution_error', { exception_message: message }]]),
  );
  const failed = 'HostBuffer.read_file_slice failed';
  const hint = '（疑似本机虚拟内存或显存不足：可先点「释放显存」或重启 ComfyUI；若频繁出现，建议扩容 Windows 页面文件或在启动参数加入 --disable-pinned-memory）';
  assert.equal(format(failed + '\n'), failed + hint);
  assert.equal(format(failed + '\\r\\n'), failed + hint);
  assert.equal(format('Missing node "Sampler"'), 'Missing node "Sampler"');
});
