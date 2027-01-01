import { useCallback, useEffect, useRef, useState } from 'react';
import type { NeighborMail, NeighborhoodSnapshot, NeighborhoodStreamFrame } from '../../../neighborhood/shared-types';
import type { Disposable, WebUiPanelContext } from '../../api/types';
import { toErrorMessage } from '../../api/client';

type Connection = '实时连接' | '增量同步' | '连接重连中';

interface Listener<T> {
  snapshot(value: T): void;
  connection(value: Connection): void;
  error(text: string): void;
}

interface Source<T> {
  pull(ctx: WebUiPanelContext): Promise<T>;
  select(value: NeighborhoodSnapshot): T;
  normalize(value: T): T | undefined;
}

const neighborhood: Source<NeighborhoodSnapshot> = {
  pull: ctx => ctx.invoke('neighborhood_snapshot'),
  select: value => value,
  normalize(value) {
    if (!value?.identity || !value.budget || !Array.isArray(value.rooms) || !Array.isArray(value.bindings)
      || !Array.isArray(value.pending) || !Array.isArray(value.online) || !Array.isArray(value.drafts)) return;
    return { ...value, guests: value.guests ?? [], visitEmotes: value.visitEmotes ?? [],
      visitInvites: value.visitInvites ?? [], visiting: value.visiting ?? null,
      mails: Array.isArray(value.mails) ? value.mails : [], unreadMailCount: value.unreadMailCount ?? 0,
      unclaimedGiftCount: value.unclaimedGiftCount ?? 0 };
  },
};
const mailbox: Source<NeighborMail[]> = {
  pull: ctx => ctx.invoke('neighborhood_mail_list'),
  select: value => value.mails,
  normalize: value => Array.isArray(value) ? value : undefined,
};

function subscribe<T>(ctx: WebUiPanelContext, listener: Listener<T>, source: Source<T>) {
  let disposed = false;
  let version = 0;
  let pending = 0;
  let opened = false;
  let stream: Disposable | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  const active = () => !disposed && !ctx.signal.aborted;

  function receive(raw: T) {
    const value = source.normalize(raw);
    if (value === undefined) return;
    version++;
    listener.snapshot(value);
    listener.error('');
  }

  // 推送可能先于在途请求到达，禁止旧响应覆盖新消息或已撤销的草稿。
  async function refresh() {
    if (!active()) return;
    const request = ++version;
    pending = request;
    try {
      const value = await source.pull(ctx);
      if (active() && request === version) receive(value);
    } catch (err) {
      if (active() && request === version) listener.error(toErrorMessage(err));
    } finally {
      if (pending === request) pending = 0;
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    ctx.signal.removeEventListener('abort', dispose);
    clearInterval(timer);
    stream?.dispose();
  }

  if (active()) {
    ctx.signal.addEventListener('abort', dispose);
    void refresh();
    // 配置页也能调用邻里方法，但宿主只允许生活面板打开推送。
    if (ctx.stream && ctx.panelId !== 'settings') {
      listener.connection('连接重连中');
      try {
        stream = ctx.stream({
          open() {
            if (!active()) return;
            listener.connection('实时连接');
            if (opened) void refresh();
            opened = true;
          },
          message(text) {
            if (!active()) return;
            try {
              const frame = JSON.parse(text) as NeighborhoodStreamFrame;
              if (frame?.type === 'neighborhood.snapshot') receive(source.select(frame.snapshot));
            } catch {
              // 忽略损坏或不属于邻里的帧。
            }
          },
          close() {
            if (active()) listener.connection('连接重连中');
          },
        });
      } catch {
        // 老宿主可能只提供占位接口，转用定时同步。
      }
    }
    if (!stream) {
      listener.connection('增量同步');
      timer = setInterval(() => { if (!pending) void refresh(); }, 1800);
    }
  }
  return { dispose, refresh };
}

export function subscribeNeighborhood(ctx: WebUiPanelContext, listener: Listener<NeighborhoodSnapshot>) {
  return subscribe(ctx, listener, neighborhood);
}

function useSource<T>(ctx: WebUiPanelContext, source: Source<T>, initial?: T) {
  const [snapshot, setSnapshot] = useState(initial);
  const [error, setError] = useState('');
  const [connection, setConnection] = useState<Connection>(ctx.stream && ctx.panelId !== 'settings' ? '连接重连中' : '增量同步');
  const subscription = useRef<ReturnType<typeof subscribeNeighborhood> | null>(null);
  useEffect(() => {
    const sub = subscribe(ctx, { snapshot: setSnapshot, connection: setConnection, error: setError }, source);
    subscription.current = sub;
    return () => {
      subscription.current = null;
      sub.dispose();
    };
  }, [ctx, source]);
  const refresh = useCallback(() => subscription.current?.refresh(), []);
  return { snapshot, error, connection, refresh };
}

export function useNeighborhoodStream(ctx: WebUiPanelContext, initial?: NeighborhoodSnapshot) {
  return useSource(ctx, neighborhood, initial);
}

export function useMailboxStream(ctx: WebUiPanelContext, initial?: NeighborMail[]) {
  return useSource(ctx, mailbox, initial);
}
