/**
 * 快照去重：内容没变就不推；推新的之前撤回上一条尚未投递的。
 * 结论来自 cortico-world-memory 的实测（piggyback 事件不会自动合并且会积压），
 * 这里只保留最小实现。
 */
export interface SnapshotSink {
  push(text: string): Promise<number | null>;
  withdraw(cursor: number): Promise<boolean>;
}

export interface SnapshotInitialState {
  sig?: string | null;
  transient?: string | null;
}

export class SnapshotPusher {
  private lastSig: string | null = null;
  private lastTransient = '';
  private generation = 0;
  private pending: number | null = null;
  private inFlight = false;
  private closed = false;
  private readonly sink: SnapshotSink;

  constructor(sink: SnapshotSink, initial?: SnapshotInitialState) {
    this.sink = sink;
    this.lastSig = initial?.sig ? initial.sig : null;
    this.lastTransient = initial?.transient ? initial.transient : '';
  }

  get hasPending(): boolean {
    return this.pending !== null;
  }

  async maybePush(signature: string, text: string, force = false, transientKey = ''): Promise<boolean> {
    if (this.closed) return false;
    if (this.inFlight) return false;
    const baseChanged = signature !== this.lastSig;
    const hasNewTransient = Boolean(transientKey) && transientKey !== this.lastTransient;
    if (!force && !baseChanged && !hasNewTransient) {
      // 一次性提示自然退场变空时不触发重推，仅复位记录以便后续出现新提示可正常推送。
      if (!transientKey && this.lastTransient) this.lastTransient = '';
      return false;
    }
    this.inFlight = true;
    const generation = this.generation;
    try {
      if (this.pending !== null) {
        const cur = this.pending;
        this.pending = null;
        try {
          if (await this.sink.withdraw(cur)) {
            this.lastSig = null;
            this.lastTransient = '';
          }
        } catch {
          // 已投递或宿主不支持撤回：无需处理
        }
      }
      const cursor = await this.sink.push(text);
      if (cursor === null) return false;
      if (generation === this.generation) {
        this.lastSig = signature;
        this.lastTransient = transientKey;
      }
      this.pending = cursor;
      return true;
    } finally {
      this.inFlight = false;
    }
  }

  invalidate(): void {
    this.generation++;
    this.lastSig = null;
    this.lastTransient = '';
  }

  /** 世界停止时撤回尚未投递的 context，避免卸载后旧上下文继续进模型；返回是否真的撤回了未投递项。 */
  async close(): Promise<boolean> {
    this.closed = true;
    if (this.pending === null) return false;
    const cursor = this.pending;
    this.pending = null;
    try {
      return await this.sink.withdraw(cursor);
    } catch {
      // 已投递或宿主不支持撤回：无需处理
      return false;
    }
  }
}
