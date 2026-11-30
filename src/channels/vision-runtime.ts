import { spawn, type ChildProcess } from 'node:child_process';
import { dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { connect } from 'node:net';

export interface VisionProfile { executable: string; weights: string; projector: string; model: string; base: string; gpuLayers?: number }

async function listening(port: number, host: string): Promise<boolean> {
  return new Promise(resolve => {
    const socket = connect(port, host);
    const finish = (ok: boolean) => { socket.destroy(); resolve(ok); };
    socket.once('connect', () => finish(true)).once('error', () => finish(false)).setTimeout(1000, () => finish(false));
  });
}

/** One lease per job, including all frames of a video. Only terminate our own child handle. */
export class VisionRuntime {
  private users = 0;
  private starting?: Promise<void>;
  private closing?: Promise<void>;
  private child?: ChildProcess;
  private ended?: Promise<void>;
  private stopped = false;

  async use<T>(profile: VisionProfile | null, base: string, model: string, job: () => Promise<T>): Promise<T> {
    if (this.stopped) throw new Error('视觉服务已停止');
    if (!profile || profile.base !== base || (model && profile.model !== model)) return job();
    const url = new URL(base);
    if (url.hostname !== '127.0.0.1' || url.protocol !== 'http:') throw new Error('托管视觉服务需要本机回环地址');
    this.users++;
    try {
      await this.closing;
      if (this.stopped) throw new Error('视觉任务已取消');
      this.starting ??= this.start(profile, url);
      await this.starting;
      return await job();
    } finally {
      if (--this.users === 0) await this.release();
    }
  }

  private async start(profile: VisionProfile, url: URL) {
    const port = Number(url.port || 80);
    if (await listening(port, url.hostname)) return;
    if (this.stopped) throw new Error('视觉任务已取消');
    const child = spawn(profile.executable, ['-m', profile.weights, '--mmproj', profile.projector,
      '--host', url.hostname, '--port', String(port), '--alias', profile.model,
      '-ngl', String(profile.gpuLayers ?? 24), '-c', '4096', '-np', '1', '--jinja', '--no-warmup'],
    { cwd: dirname(profile.executable), stdio: 'ignore', windowsHide: true });
    this.child = child;
    const kill = () => { if (child.exitCode === null && !child.killed) child.kill(); };
    process.once('exit', kill);
    let ended = false;
    this.ended = new Promise(resolve => {
      child.once('error', () => { ended = true; });
      child.once('close', () => { ended = true; process.off('exit', kill); resolve(); });
    });
    const deadline = Date.now() + 120000;
    while (!ended && !this.stopped && Date.now() < deadline) {
      try {
        const response = await fetch(url.origin + '/health', { signal: AbortSignal.timeout(1500) });
        await response.body?.cancel();
        if (response.ok && !ended) return;
      } catch { /* loading */ }
      await delay(350);
    }
    throw new Error('本地视觉服务启动失败或超时，请检查模型路径和可用显存');
  }

  private release(): Promise<void> {
    if (this.closing) return this.closing;
    this.starting = undefined;
    const child = this.child;
    this.child = undefined;
    if (!child) return Promise.resolve();
    if (child.exitCode === null && !child.killed) child.kill();
    this.closing = this.ended!.finally(() => { this.closing = undefined; });
    return this.closing;
  }

  async stop() { this.stopped = true; await this.release(); }
}

