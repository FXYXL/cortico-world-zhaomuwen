import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import { defaults } from '../src/index.ts';
import { futureFrame, Lookahead, reactionWindow } from '../src/channels/together-lookahead.ts';
import { resolveFfmpeg } from '../src/channels/image-view.ts';
import { TogetherBrowser } from '../src/channels/together.ts';

test('提前看默认关闭，按视频进度和播放速度留出真实反应时间', () => {
  assert.equal(defaults().biliTogetherLookahead, false);
  assert.equal(defaults().biliLookaheadSec, 10);
  assert.equal(reactionWindow(30, 29.99, 1), 'wait');
  assert.equal(reactionWindow(30, 30.79, 1), 'wait');
  assert.equal(reactionWindow(30, 30.81, 1), 'show');
  assert.equal(reactionWindow(30, 31.5, 2), 'wait');
  assert.equal(reactionWindow(30, 31.61, 2), 'show');
  assert.equal(reactionWindow(30, 34, 1), 'drop');
});

const edge = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
test('独立读取后面的蓝帧，Edge 暂停不弹、恢复延后显示、拖动取消', {
  skip: !existsSync(edge) || !resolveFfmpeg(), timeout: 25_000,
}, async t => {
  const ffmpeg = resolveFfmpeg()!;
  const clip = spawnSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=160x90:r=12:d=8',
    '-vf', "drawbox=color=blue:t=fill:enable='gte(t,3)'", '-c:v', 'libvpx', '-f', 'webm', 'pipe:1'],
  { windowsHide: true });
  assert.equal(clip.status, 0, clip.stderr.toString());
  const server = createServer((req, res) => {
    if (req.url !== '/clip') { res.setHeader('Content-Type', 'text/html'); res.end('<video muted src="/clip"></video>'); return; }
    const start = Number(req.headers.range?.match(/bytes=(\d+)-/)?.[1] || 0);
    const bytes = clip.stdout.subarray(start);
    res.setHeader('Content-Type', 'video/webm');
    res.setHeader('Content-Length', bytes.length);
    res.setHeader('Accept-Ranges', 'bytes');
    if (req.headers.range) { res.statusCode = 206; res.setHeader('Content-Range', `bytes ${start}-${clip.stdout.length - 1}/${clip.stdout.length}`); }
    res.end(bytes);
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  const future = await futureFrame(url + '/clip', 4, AbortSignal.timeout(4000));
  const pixel = spawnSync(ffmpeg, ['-v', 'error', '-i', 'pipe:0', '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    { input: future, windowsHide: true }).stdout;
  assert.ok(pixel[2] > 200 && pixel[0] < 20, '目标秒应是蓝色');
  const browser = await puppeteer.launch({ executablePath: edge, headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url);
  const together = new TogetherBrowser({ dataDir: '' });
  Object.assign(together, { page, videoPage: async () => page });
  const status = await together.status(true);
  assert.ok(status.scene);
  const ctrl = new AbortController();
  t.after(() => ctrl.abort());
  const send = (at: number) => together.showWhenDue(status.scene!, at, '鱼鱼', '这个颜色！', () => '', ctrl.signal, () => true);
  const scheduled = send(0.5);
  await delay(950);
  assert.equal(await page.$('#coo-together-reaction'), null);
  await page.evaluate(() => document.querySelector('video')!.play());
  assert.equal(await scheduled, true);
  const shown = await together.status(true);
  assert.ok(shown.time >= 1.3 && shown.time < 2.3, '按实际播放时间留出反应停顿');
  assert.match(await page.$eval('#coo-together-reaction', el => el.textContent || ''), /这个颜色/);
  const stale = send(5);
  await page.evaluate(() => { document.querySelector('video')!.currentTime = 6; });
  assert.equal(await stale, false);
  assert.equal(await page.$('#coo-together-reaction'), null);
  const next = await together.status(true);
  assert.notEqual(next.scene, status.scene);
  const changePart = together.showWhenDue(next.scene!, 7, '鱼鱼', '旧分 P', () => '', ctrl.signal, () => true);
  await page.evaluate(() => history.replaceState(null, '', '?p=2'));
  assert.equal(await changePart, false);
});

test('同一时间只准备一句，取消后过时的模型结果不能交给播放器', async () => {
  const look = new Lookahead();
  let finish!: (value: string) => void;
  let drafts = 0;
  let shows = 0;
  const prepare = async () => { drafts++; return new Promise<string>(resolve => { finish = resolve; }); };
  const show = async () => { shows++; return true; };
  look.observe(5, prepare, show, assert.fail);
  look.observe(5, prepare, show, assert.fail);
  assert.equal(drafts, 1);
  look.reset();
  finish('这一下真巧。');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(shows, 0);
});

test('选择安静时不发言，预读失败时让实时观察接手', async () => {
  const look = new Lookahead();
  const show = async () => { assert.fail('不应发送'); };
  assert.equal(look.observe(5, async () => '', show, assert.fail), true);
  await new Promise(resolve => setImmediate(resolve));
  look.reset();
  let warnings = 0;
  look.observe(5, async () => { throw new Error('unavailable'); }, show, () => { warnings++; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(warnings, 1);
  assert.equal(look.observe(5, async () => '不应重复请求', show, assert.fail), false);
});
