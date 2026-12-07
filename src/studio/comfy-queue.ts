/**
 * 本地 ComfyUI 单卡 FIFO 异步任务队列管理器。
 * 保证同一时间只有 1 个本地推理任务占卡，支持进度追踪、取消排队/中断运行中任务、最近完成记录。
 */
import { randomUUID } from 'node:crypto';
import type { ComfyQueueJobView, ComfyQueueSnapshot } from './imggen-types.ts';

export interface ComfyQueueJobMeta {
  profileId: string;
  profileName: string;
  arch: string;
  prompt: string;
  source: 'tool' | 'panel';
  isRedraw?: boolean;
}

export interface ComfyQueueJobResult {
  recordIds: string[];
  filenames: string[];
}

interface InternalQueueEntry {
  view: ComfyQueueJobView;
  controller: AbortController;
  run: (ctx: { signal: AbortSignal; setProgress: (text: string) => void }) => Promise<ComfyQueueJobResult>;
  onSettled?: (
    outcome:
      | { ok: true; job: ComfyQueueJobView; result: ComfyQueueJobResult }
      | { ok: false; job: ComfyQueueJobView; error: string; cancelled: boolean },
  ) => void | Promise<void>;
  resolveWait: (v: { ok: true; result: ComfyQueueJobResult } | { ok: false; error: string }) => void;
}

const MAX_RECENT = 20;

export class StudioComfyQueue {
  private running: InternalQueueEntry | null = null;
  private queued: InternalQueueEntry[] = [];
  private recent: ComfyQueueJobView[] = [];

  enqueue(
    meta: ComfyQueueJobMeta,
    run: InternalQueueEntry['run'],
    onSettled?: InternalQueueEntry['onSettled'],
  ): {
    job: ComfyQueueJobView;
    position: number;
    wait: Promise<{ ok: true; result: ComfyQueueJobResult } | { ok: false; error: string }>;
  } {
    const id = `job-${Date.now().toString(36)}-${randomUUID().slice(0, 5)}`;
    const view: ComfyQueueJobView = {
      id,
      status: 'queued',
      profileId: meta.profileId,
      profileName: meta.profileName,
      arch: meta.arch,
      prompt: meta.prompt.slice(0, 140),
      source: meta.source,
      ...(meta.isRedraw ? { isRedraw: true } : {}),
      createdAt: Date.now(),
      progressText: '排队等待显卡空闲…',
    };

    let resolveWait!: InternalQueueEntry['resolveWait'];
    const wait = new Promise<{ ok: true; result: ComfyQueueJobResult } | { ok: false; error: string }>((resolve) => {
      resolveWait = resolve;
    });

    const entry: InternalQueueEntry = {
      view,
      controller: new AbortController(),
      run,
      onSettled,
      resolveWait,
    };

    this.queued.push(entry);
    const position = (this.running ? 1 : 0) + this.queued.length;
    this.pump();
    return { job: { ...view }, position, wait };
  }

  private pushRecent(job: ComfyQueueJobView): void {
    this.recent = [{ ...job }, ...this.recent].slice(0, MAX_RECENT);
  }

  private pump(): void {
    if (this.running) return;
    const next = this.queued.shift();
    if (!next) return;
    this.running = next;
    next.view.status = 'running';
    next.view.startedAt = Date.now();
    next.view.progressText = '已启动本地 ComfyUI 任务…';

    void (async () => {
      try {
        const result = await next.run({
          signal: next.controller.signal,
          setProgress: (text: string) => {
            next.view.progressText = text;
          },
        });
        next.view.status = 'done';
        next.view.finishedAt = Date.now();
        next.view.progressText = `已完成（${result.filenames.length} 张）`;
        next.view.recordIds = result.recordIds;
        next.view.filenames = result.filenames;
        this.pushRecent(next.view);
        next.resolveWait({ ok: true, result });
        try {
          await next.onSettled?.({ ok: true, job: { ...next.view }, result });
        } catch {
          // 回调异常不影响后续队列推进
        }
      } catch (err) {
        const cancelled = next.controller.signal.aborted;
        const msg = err instanceof Error ? err.message : String(err);
        next.view.status = cancelled ? 'cancelled' : 'error';
        next.view.finishedAt = Date.now();
        next.view.error = msg;
        next.view.progressText = cancelled ? '已取消' : `失败：${msg.slice(0, 80)}`;
        this.pushRecent(next.view);
        next.resolveWait({ ok: false, error: msg });
        try {
          await next.onSettled?.({ ok: false, job: { ...next.view }, error: msg, cancelled });
        } catch {
          // 忽略回调异常
        }
      } finally {
        this.running = null;
        this.pump();
      }
    })();
  }

  /** 取消指定任务；未传 jobId 时优先中断当前运行中的任务，否则取消队尾排队任务。 */
  cancel(jobId?: string): { ok: boolean; note: string; cancelledId?: string } {
    const q = String(jobId ?? '').trim();
    if (q) {
      const idx = this.queued.findIndex((e) => e.view.id === q);
      if (idx >= 0) {
        const [removed] = this.queued.splice(idx, 1);
        removed.view.status = 'cancelled';
        removed.view.finishedAt = Date.now();
        removed.view.progressText = '已从排队中取消';
        this.pushRecent(removed.view);
        removed.resolveWait({ ok: false, error: '已取消排队任务' });
        void removed.onSettled?.({ ok: false, job: { ...removed.view }, error: '已取消排队任务', cancelled: true });
        return { ok: true, note: `已取消排队任务 ${q}`, cancelledId: q };
      }
      if (this.running && this.running.view.id === q) {
        this.running.controller.abort();
        return { ok: true, note: `已向运行中的任务 ${q} 发送中断指令`, cancelledId: q };
      }
      return { ok: false, note: `未找到排队或运行中的任务 ${q}` };
    }

    if (this.running) {
      const id = this.running.view.id;
      this.running.controller.abort();
      return { ok: true, note: `已中断当前运行中的任务 ${id}`, cancelledId: id };
    }
    const last = this.queued.pop();
    if (last) {
      last.view.status = 'cancelled';
      last.view.finishedAt = Date.now();
      last.view.progressText = '已取消';
      this.pushRecent(last.view);
      last.resolveWait({ ok: false, error: '已取消排队任务' });
      return { ok: true, note: `已取消排队任务 ${last.view.id}`, cancelledId: last.view.id };
    }
    return { ok: false, note: '当前队列为空，没有可取消的任务' };
  }

  /** 停止世界时清空所有未开始任务并中断运行中任务。 */
  clearAll(): void {
    while (this.queued.length > 0) {
      const item = this.queued.shift()!;
      item.view.status = 'cancelled';
      item.view.finishedAt = Date.now();
      item.resolveWait({ ok: false, error: '世界已停止，取消排队任务' });
    }
    if (this.running) {
      this.running.controller.abort();
    }
  }

  snapshot(): ComfyQueueSnapshot {
    return {
      running: this.running ? { ...this.running.view } : null,
      queued: this.queued.map((e) => ({ ...e.view })),
      recent: this.recent.map((e) => ({ ...e })),
    };
  }
}
