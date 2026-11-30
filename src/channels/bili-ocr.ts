import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveFfmpeg } from './image-view.ts';

export type Subtitle = { from: number; to: number; text: string };
const exec = promisify(execFile);
const CHUNK_SECONDS = 8;

export function collectLine(lines: Subtitle[], from: number, until: number, raw: string) {
  const text = raw.trim().replace(/\s+/g, ' ');
  if (!text || text === '无' || text === '无字幕') return;
  const key = (s: string) => s.normalize('NFKC').replace(/[\s\p{P}]/gu, '').toLowerCase();
  const last = lines.at(-1);
  if (last && last.to === from && key(last.text) === key(text)) last.to = until;
  else lines.push({ from, to: until, text });
}

export async function readBurnedSubtitles(video: Uint8Array, duration: number, signal: AbortSignal,
  recognize: (frames: () => AsyncGenerator<{ at: number; until: number; image: Buffer }>) => Promise<Subtitle[]>) {
  const ffmpeg = resolveFfmpeg();
  if (!ffmpeg || !Number.isFinite(duration) || duration <= 0) throw new Error('无法解码视频或读取时长');
  const dir = await mkdtemp(join(tmpdir(), 'coo-subtitles-'));
  try {
    const input = join(dir, 'video.mp4');
    await writeFile(input, video);
    // Decode at source frame rate. Drop near-identical subtitle strips, without thinning out longer videos.
    // Short seek windows bound scratch space; a timestamp can cross a window boundary.
    return await recognize(async function* () {
      let pending: { at: number; image: Buffer } | undefined;
      for (let start = 0; start < duration; start += CHUNK_SECONDS) {
        signal.throwIfAborted();
        const { stderr } = await exec(ffmpeg, ['-hide_banner', '-nostats', '-protocol_whitelist', 'file,pipe',
          '-ss', String(start), '-t', String(Math.min(CHUNK_SECONDS, duration - start)), '-i', input, '-an',
          '-vf', "crop=iw:ih*0.46:0:ih-oh,scale='min(iw,960)':-2,mpdecimate=hi=128:lo=48:frac=0.005,showinfo",
          '-vsync', '0', '-q:v', '3', join(dir, '%05d.jpg')],
        { signal, timeout: 60000, maxBuffer: 8_000_000, windowsHide: true });
        const times = Array.from(stderr.matchAll(/\bn:\s*\d+\s+pts:\s*-?\d+\s+pts_time:\s*([\d.e+-]+)/g),
          m => start + Number(m[1]));
        for (const [i, at] of times.entries()) {
          signal.throwIfAborted();
          const file = join(dir, String(i + 1).padStart(5, '0') + '.jpg');
          const image = await readFile(file);
          await unlink(file);
          if (pending?.image.equals(image)) continue;
          if (pending) yield { ...pending, until: at };
          pending = { at, image };
        }
      }
      if (!pending) throw new Error('视频没有可识别的画面');
      yield { ...pending, until: Math.max(duration, pending.at) };
    });
  } finally { await rm(dir, { recursive: true, force: true }); }
}

