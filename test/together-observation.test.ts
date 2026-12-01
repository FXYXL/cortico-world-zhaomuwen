import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { create, defaults } from '../src/index.ts';
import { resolveFfmpeg } from '../src/channels/image-view.ts';
import { isHumanEvent } from '../src/event-filter.ts';

test('实时陪看只投递最新图集，暂停后不补讲旧画面', { skip: !resolveFfmpeg() }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'companion-together-'));
  const w = create({ id: 'companion', cfg: { ...defaults(), biliChannelEnabled: true },
    timezone: 'Asia/Shanghai', botName: 'coo', botDir: dir, packageDir: dir, dataDir: dir,
    repoRoot: dir, secret: () => '', storeSecret() {}, persist() {}, async restart() {} } as never) as any;
  t.after(() => { w.stopTogetherObserver(); w.memoryStore.close(); rmSync(dir, { recursive: true, force: true }); });
  const queued: Array<() => any> = [];
  w.host = { modelFacts: { accepts: () => true }, log: { warn: assert.fail },
    pushEvent: async (event: any) => { queued.push(() => event); },
    pushDeferred: (event: any, options: any) => {
      assert.equal(options.trigger, 'debounce');
      queued.push(event.render);
    } };
  const status = { open: true, paused: false, url: 'https://www.bilibili.com/video/BV1test',
    title: 'test', time: 0, duration: 300 };
  w.together.status = async () => status;
  w.together.frame = async () => {
    const bytes = Buffer.concat([Buffer.from('P6\n854 480\n255\n'), Buffer.alloc(854 * 480 * 3, 100)]);
    const dest = join(dir, String(status.time) + '.ppm');
    writeFileSync(dest, bytes);
    return { path: dest, bytes };
  };
  async function nextMontage() {
    w.lastTogetherObserveAt = 0;
    for (let i = 0; i < 2; i++) { status.time++; await w.captureTogetherObservation(); }
  }
  await nextMontage();
  await nextMontage();
  assert.equal(queued.length, 2);
  assert.equal(await queued[0](), null);
  const fresh = await queued[1]();
  assert.match(fresh.text, /4\/300/);
  assert.equal(fresh.blobs.length, 1);
  const probe = spawnSync(resolveFfmpeg()!, ['-hide_banner', '-i', 'pipe:0', '-f', 'null', '-'],
    { input: fresh.blobs[0].bytes, windowsHide: true });
  assert.equal(probe.status, 0);
  assert.match(probe.stderr.toString(), /1280x360/);
  await nextMontage();
  status.paused = true;
  await w.captureTogetherObservation();
  assert.equal(await queued[2](), null);
  status.paused = false;
  await nextMontage();
  status.time = 100;
  await w.captureTogetherObservation();
  assert.equal(await queued[3](), null);
  assert.equal(queued.length, 4);
  status.time++;
  await w.captureTogetherObservation();
  w.stopTogetherObserver();
  assert.equal(await queued[4](), null);
});

test('宿主投递的陪看画面不算主人开口', () => {
  assert.equal(isHumanEvent({ origin: 'external', source: 'companion', senderKey: 'bili.together',
    text: '[一起看 · 观察] test' }), false);
});
