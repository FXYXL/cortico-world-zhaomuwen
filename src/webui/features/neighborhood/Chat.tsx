import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Attachments, PhotoGrid } from './Media';
import { AtSign, BadgeCheck, Clock3, Send } from 'lucide-react';
import { ROUND_CONTINUE_WINDOW_MS, type LoungeRoomState, type NeighborhoodSnapshot, type PublicMessage,
  type NeighborhoodImageInput, type PublicPetCard, PUBLIC_MOOD_NAMES as moodFallbacks } from '../../../neighborhood/shared-types';
import { Avatar, moodIcons, useAction, useSeconds, type NeighborhoodProps } from './shared';

interface ChatProps extends NeighborhoodProps {
  room: LoungeRoomState;
  embedded?: boolean;
  readOnly?: boolean;
  readOnlyHint?: string;
  stickSignal?: number;
  text: string;
  images?: NeighborhoodImageInput[];
  setImages?(value: NeighborhoodImageInput[]): void;
  setText(value: string): void;
}

const clock = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' });

export function Message({
  ctx, message, members, roomId, embedded, onRetryDone,
}: {
  ctx: NeighborhoodProps['ctx'];
  message: PublicMessage;
  members: PublicPetCard[];
  roomId?: string;
  embedded?: boolean;
  onRetryDone?: () => Promise<void> | void;
}) {
  const { role, text, sentAt, status, authorId } = message;
  if (!message.images?.length && (role === 'system' || message.authorName === '现场动态')) return <div className="cw-nb-system">{text}</div>;
  const pet = members.find(m => m.peerId === authorId);
  const owner = role === 'owner';
  const segments = !owner && message.segments?.length ? message.segments : [{ text }];
  return <div className={'cw-nb-message' + (owner ? ' is-owner' : '')}>
    {!owner && pet && <Avatar pet={pet} />}
    <div>
      <div className="cw-chips">
        <strong>{message.authorName || (owner ? '主人' : pet?.displayName ?? '邻居 · ' + authorId.slice(0, 6))}</strong>
        <time title={new Date(sentAt).toLocaleString('zh-CN')}>{clock.format(sentAt)}</time>
        {status === 'verified_bubble' && <span className="cw-nb-verified" role="img"
          title="已同步桌面气泡" aria-label="已同步桌面气泡"><BadgeCheck size={14} /></span>}
        {status === 'lounge_only' && !embedded && <span className="cw-pill tone-info">仅客厅</span>}
      </div>
      <PhotoGrid
        ctx={ctx}
        images={message.images}
        onRetry={roomId ? async (mediaId) => {
          await ctx.invoke('neighborhood_media_retry', [{ roomId, messageId: message.id, mediaId }]);
          await onRetryDone?.();
        } : undefined}
        onSaveOriginal={roomId ? (mediaId, caption) =>
          ctx.invoke('neighborhood_media_save_original', [{ mediaId, roomId, ...(caption ? { caption } : {}) }]) : undefined}
      />
      {text && segments.map((segment, i) => <div key={i} className="cw-nb-bubble">
        {segment.text}
        {(segment.mood || segment.moodLabel) && <span className="cw-nb-mood" data-mood={segment.mood ?? 'custom'}>
          {segment.mood ? moodIcons[segment.mood] : '✦'}{' '}
          {segment.moodLabel || (segment.mood ? moodFallbacks[segment.mood] : '')}
        </span>}
      </div>)}
    </div>
  </div>;
}

function Transcript({ room, ctx, embedded, refresh, stickSignal = 0 }: ChatProps) {
  const [older, setOlder] = useState<PublicMessage[]>([]);
  const [end, setEnd] = useState(false);
  const { run, busy, problem } = useAction();
  const list = useRef<HTMLDivElement>(null);
  const anchor = useRef<number | null>(null);
  const follow = useRef(true);
  const programmatic = useRef(false);
  const lastScrollTop = useRef(0);
  const lastStickSignal = useRef(stickSignal);
  const first = older[0]?.roomSeq ?? room.messages[0]?.roomSeq ?? 0;
  const thinking = room.members.find(p => p.peerId === room.thinking);
  const latestMsg = room.messages.at(-1);

  const stickToBottom = () => {
    const el = list.current;
    if (!el) return;
    programmatic.current = true;
    el.scrollTop = el.scrollHeight;
    lastScrollTop.current = el.scrollTop;
    requestAnimationFrame(() => {
      programmatic.current = false;
      if (list.current) lastScrollTop.current = list.current.scrollTop;
    });
  };

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    if (stickSignal !== lastStickSignal.current) {
      lastStickSignal.current = stickSignal;
      follow.current = true;
      anchor.current = null;
      stickToBottom();
      return;
    }
    if (anchor.current !== null) {
      programmatic.current = true;
      el.scrollTop = el.scrollHeight - anchor.current;
      lastScrollTop.current = el.scrollTop;
      anchor.current = null;
      requestAnimationFrame(() => {
        programmatic.current = false;
        if (list.current) lastScrollTop.current = list.current.scrollTop;
      });
    } else if (follow.current) {
      stickToBottom();
    }
  }, [older, room.roomSeq, room.messages.length, latestMsg?.id, latestMsg?.text, latestMsg?.images?.length, room.thinking, end, stickSignal]);

  // 监听图片懒加载、分段气泡或思考指示撑高容器，处于底部跟随时自动补拉到底部。
  useEffect(() => {
    const el = list.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (anchor.current === null && follow.current) stickToBottom();
    });
    ro.observe(el);
    for (const child of Array.from(el.children)) ro.observe(child);
    return () => ro.disconnect();
  }, [older.length, room.roomSeq, room.messages.length, room.thinking]);

  // 快照只保留最近的消息。翻页后把滑出窗口的记录一并保留，避免中间缺行。
  const previous = useRef(room.messages);
  useLayoutEffect(() => {
    const old = previous.current;
    previous.current = room.messages;
    const start = room.messages[0]?.roomSeq;
    if (!start || !old.length || old[0].roomSeq >= start) return;
    if (old[old.length - 1].roomSeq + 1 < start) {
      setOlder([]);
      setEnd(false);
    } else if (older.length || !follow.current) {
      const el = list.current;
      if (!follow.current && el && anchor.current === null) anchor.current = el.scrollHeight - el.scrollTop;
      setOlder(rows => rows.concat(old.filter(m => m.roomSeq < start)));
    }
  }, [room.messages, older.length]);

  async function load() {
    const rows = await ctx.invoke('neighborhood_history', [{ roomId: room.roomId, beforeSeq: first, limit: 40 }]);
    const el = list.current;
    if (el) anchor.current = el.scrollHeight - el.scrollTop;
    setEnd(rows.length < 40);
    setOlder(prev => [...rows, ...prev]);
  }

  return <div className="cw-nb-log" ref={list} role="log" aria-label={embedded ? '现场消息' : '公共消息'} onScroll={e => {
    const el = e.currentTarget;
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    const movedUp = el.scrollTop < lastScrollTop.current - 2;
    lastScrollTop.current = el.scrollTop;
    if (programmatic.current) return;
    if (gap <= 48) {
      follow.current = true;
    } else if (movedUp) {
      // 只有用户真的手动向上翻看历史时才暂停自动吸底，避免新消息/图片撑高误脱底。
      follow.current = false;
    }
  }}>
    {!end && first > 1 && <button type="button" className="cw-btn is-sm is-ghost" disabled={busy}
      onClick={() => run(load)}>{busy ? '正在读取…' : '加载更早记录'}</button>}
    {problem}
    {!room.messages.length && <div className="cw-empty">{embedded ? '想聊点什么？和在场的伙伴打个招呼吧。' : '客厅里还很安静，来打个招呼吧。'}</div>}
    {older.concat(room.messages).map(m => (
      <Message ctx={ctx} key={m.id} message={m} members={room.members} roomId={room.roomId} embedded={embedded || Boolean(room.binding)} onRetryDone={refresh} />
    ))}
    {room.thinking && <div className="cw-nb-thinking">
      <span aria-hidden="true"><i /><i /><i /></span>{thinking?.displayName || '邻居'}正在思考组织回复…
    </div>}
  </div>;
}

function Draft({ draft, ctx, refresh, data }: NeighborhoodProps & { draft: NeighborhoodSnapshot['drafts'][number] }) {
  const { busy, run, problem } = useAction();
  const seconds = useSeconds(draft.expiresAt);
  const disabled = !seconds || busy || data.paused || data.conflict;
  const decide = (approve: boolean) => run(async () => {
    await ctx.invoke(approve ? 'neighborhood_draft_approve' : 'neighborhood_draft_reject', [{ grantId: draft.grantId }]);
    await refresh();
  });
  return <div className="cw-nb-draft cw-stack-sm">
    <div className="cw-chips"><Clock3 size={15} /><strong>待确认草稿</strong>
      <span className="cw-pill tone-warn">{seconds ? seconds + ' 秒后失效' : '已过期'}</span>
    </div>
    <div>{draft.text}</div>
    <PhotoGrid ctx={ctx} images={draft.images} />
    <div className="cw-chips">
      <button type="button" className="cw-btn is-primary is-sm" disabled={disabled} onClick={() => decide(true)}>批准公开发布</button>
      <button type="button" className="cw-btn is-sm" disabled={disabled} onClick={() => decide(false)}>丢弃</button>
    </div>
    {problem}
  </div>;
}

function RoundTrace({ room, ctx, refresh, disabled }: ChatProps & { disabled: boolean }) {
  const trace = room.recentTraces?.at(-1);
  const { run, busy, problem } = useAction();
  const seconds = useSeconds(trace?.endedAt === undefined ? 0 : trace.endedAt + ROUND_CONTINUE_WINDOW_MS);
  const active = !!room.thinking || trace?.endedAt === undefined;
  const steps = trace?.steps ?? [];
  const count = steps.filter(s => s.status === 'spoken').length;
  const current = room.members.find(p => p.peerId === room.thinking);
  const stopHint = !active && trace?.stopReason && /正在处理|忙碌中|刚在私聊中/.test(trace.stopReason)
    ? `上轮止于：${trace.stopReason}（空闲后可点「再聊一句」）`
    : (active ? '进行中' : trace?.stopReason);
  return <div className="cw-nb-trace">
    <details>
      <summary aria-label="本轮调度轨迹">🍵 {trace?.modeLabel ?? '客厅聊天'} · 本轮 {count} 次回复 · {stopHint}</summary>
      <ol aria-label="本轮调度轨迹">
        {steps.map((step, i) => <li key={i}>
          {i < 20 ? String.fromCharCode(0x2460 + i) : i + 1 + '.'} {step.displayName} · {step.roleLabel} · {step.status === 'spoken'
            ? '✓' : (step.status === 'timeout' ? '超时' : '跳过') + (step.reason ? '：' + step.reason : '')}
          {step.durationMs !== undefined && ' ' + (step.durationMs / 1000).toFixed(1) + 's'}
        </li>)}
        {current && <li>{current.displayName} · 正在回应…</li>}
        {!steps.length && !current && <li>{trace?.stopReason ?? '正在等待发言'}</li>}
      </ol>
    </details>
    {(active || (seconds > 0 && room.messages.at(-1)?.rootId === trace?.rootId)) &&
      <button type="button" className="cw-btn is-sm is-ghost" disabled={busy || disabled} onClick={() => run(async () => {
        await ctx.invoke(active ? 'neighborhood_round_stop' : 'neighborhood_round_continue', [{ roomId: room.roomId }]);
        await refresh();
      })}>{active ? '停止本轮' : '再聊一句'}</button>}
    {problem}
  </div>;
}

export async function sendDraft({ ctx, room, text, setText, images, setImages }: Pick<ChatProps, 'ctx' | 'room' | 'text' | 'setText' | 'images' | 'setImages'>) {
  try {
    const result = await ctx.invoke('neighborhood_lounge_send', [{ roomId: room.roomId, text: text.trim(), images }]);
    if (!result || !('roomSeq' in result || ('forwarded' in result && result.forwarded))) {
      throw new Error('本次发话未被接收');
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(reason + '。草稿已保留，可重试。');
  }
  setText('');
  setImages?.([]);
}

/** 识别光标前正在输入的 @ 点名片段（类似 QQ：开头或空白/标点后输入 @ 唤起选人浮层）。 */
export function findMentionQuery(text: string, cursor: number): { start: number; end: number; query: string } | null {
  if (cursor <= 0 || cursor > text.length) return null;
  const before = text.slice(0, cursor);
  const match = /(^|[\s，。！？、,.!?:;；：()（）【】[\]])@([^@\s]{0,20})$/.exec(before);
  if (!match) return null;
  const start = before.length - match[2].length - 1;
  return { start, end: cursor, query: match[2] };
}

export function Chat(props: ChatProps) {
  const [local, setLocal] = useState<NeighborhoodImageInput[]>([]);
  const { data, refresh, text, setText, images = local, setImages = setLocal } = props;
  const seconds = useSeconds(props.room.thinkingExpiresAt ?? 0);
  const room = props.room.thinkingExpiresAt !== undefined && !seconds ? { ...props.room, thinking: undefined } : props.room;
  const input = useRef<HTMLTextAreaElement>(null);
  const { run, busy, problem } = useAction();
  const length = Array.from(text).length;
  const guest = room.hostId !== data.identity.peerId;
  const reason = data.conflict ? '身份冲突，暂时无法发言' : data.paused ? '邻里已暂停，恢复后就能发言'
    : guest && !data.online.includes(room.hostId) ? '房主暂时离线，恢复连接后可继续发言'
    : guest && data.pausedPeers?.includes(room.hostId) ? '房主已暂停邻里'
    : guest && !room.members.some(m => m.peerId === data.identity.peerId) ? '正在等待房主确认加入' : '';
  const [reading, setReading] = useState(false);
  const [sendTick, setSendTick] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [mentionDismissedAt, setMentionDismissedAt] = useState(-1);
  const [mentionIndex, setMentionIndex] = useState(0);
  const limit = data.budgetConfig?.maxImagesPerMessage ?? 2;
  const disabled = busy || reading || !!reason || (!text.trim() && !images.length) || images.length > limit || length > 500;

  const mentionMatch = useMemo(() => (reason ? null : findMentionQuery(text, cursor)), [reason, text, cursor]);
  const mentionOptions = useMemo(() => {
    if (!mentionMatch || mentionDismissedAt === mentionMatch.start) return [];
    const q = mentionMatch.query.trim().toLowerCase();
    const all: Array<{ key: string; name: string; hint?: string; pet?: PublicPetCard }> = [
      { key: '__all__', name: '大家', hint: '提醒全部成员' },
      ...room.members.map(p => ({ key: p.peerId, name: p.displayName, pet: p })),
    ];
    return q ? all.filter(item => item.name.toLowerCase().includes(q) || (item.hint && item.hint.includes(q))) : all;
  }, [mentionMatch, mentionDismissedAt, room.members]);
  const activeMentionIdx = mentionOptions.length ? Math.min(mentionIndex, mentionOptions.length - 1) : 0;

  function applyMention(name: string) {
    const el = input.current;
    const start = mentionMatch ? mentionMatch.start : (el?.selectionStart ?? text.length);
    const end = mentionMatch ? mentionMatch.end : (el?.selectionEnd ?? text.length);
    const prefix = text.slice(0, start) + '@' + name + ' ';
    const next = prefix + text.slice(end);
    setText(next);
    setCursor(prefix.length);
    setMentionDismissedAt(-1);
    setMentionIndex(0);
    el?.focus();
    requestAnimationFrame(() => el?.setSelectionRange(prefix.length, prefix.length));
  }

  function triggerMention() {
    const el = input.current;
    if (!el || busy || !!reason) return;
    const pos = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? pos;
    const prevChar = pos > 0 ? text[pos - 1] : '';
    const needSpace = Boolean(prevChar && !/[\s，。！？、,.!?:;；：()（）【】[\]]/.test(prevChar));
    const inserted = (needSpace ? ' @' : '@');
    const prefix = text.slice(0, pos) + inserted;
    setText(prefix + text.slice(end));
    setCursor(prefix.length);
    setMentionDismissedAt(-1);
    setMentionIndex(0);
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(prefix.length, prefix.length));
  }

  function send() {
    if (disabled) return;
    setSendTick(n => n + 1);
    void run(async () => {
      await sendDraft({ ...props, images, setImages });
      await refresh();
      setSendTick(n => n + 1);
      setCursor(0);
      setMentionDismissedAt(-1);
      input.current?.focus({ preventScroll: true });
    });
  }

  return <>
    <Transcript {...props} room={room} stickSignal={(props.stickSignal ?? 0) + sendTick} />
    {!room.recentTraces?.length && !!room.lastSkips?.length && <div className="cw-nb-skips" role="status">
      本轮跳过：{room.lastSkips.map(s => `${s.displayName}（${s.reason}）${s.at ? ' ' + new Date(s.at).toTimeString().slice(0, 5) : ''}`).join('、')}
    </div>}
    {data.drafts.filter(d => d.roomId === room.roomId).map(d => <Draft key={d.grantId} {...props} draft={d} />)}
    {!props.readOnly && (!!room.recentTraces?.length || !!room.thinking) && <RoundTrace {...props} room={room} disabled={!!reason || busy} />}
    {props.readOnly ? (
      props.readOnlyHint ? <small role="status" style={{ padding: '4px 2px' }}>{props.readOnlyHint}</small> : null
    ) : <footer className="cw-stack-sm cw-nb-composer">
      {reason && <small role="status">{reason}</small>}
      {!!images.length && <PhotoGrid ctx={props.ctx} images={images} compact disabled={busy || !!reason}
        remove={index => setImages(images.filter((_, i) => i !== index))} />}
      <div className="cw-nb-input-box">
        {mentionOptions.length > 0 && <div className="cw-nb-mention-pop" role="listbox" aria-label="选择要 @ 的成员">
          {mentionOptions.map((item, idx) => <button
            key={item.key}
            type="button"
            role="option"
            aria-selected={idx === activeMentionIdx}
            className={'cw-nb-mention-item' + (idx === activeMentionIdx ? ' is-active' : '')}
            onMouseDown={e => { e.preventDefault(); applyMention(item.name); }}
            onMouseEnter={() => setMentionIndex(idx)}
          >
            {item.pet ? <Avatar pet={item.pet} /> : <span className="cw-nb-mention-all">@</span>}
            <strong>@{item.name}</strong>
            {item.hint && <small>{item.hint}</small>}
          </button>)}
        </div>}
        <textarea className="cw-input" rows={props.embedded ? 1 : 2} ref={input}
          aria-label={props.embedded ? '现场消息内容' : '公共消息内容'}
          placeholder={props.embedded ? '说给在场的伙伴听…（输入 @ 可点名）' : '说给客厅里的大家听…（输入 @ 可点名）'}
          value={text} disabled={!!reason} readOnly={busy}
          onChange={e => {
            setText(e.target.value);
            setCursor(e.target.selectionStart ?? e.target.value.length);
            setMentionDismissedAt(-1);
            setMentionIndex(0);
          }}
          onClick={e => setCursor(e.currentTarget.selectionStart ?? 0)}
          onKeyUp={e => setCursor(e.currentTarget.selectionStart ?? 0)}
          onKeyDown={e => {
            if (mentionOptions.length > 0 && !e.nativeEvent.isComposing) {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setMentionIndex(i => (i + 1) % mentionOptions.length);
                return;
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setMentionIndex(i => (i - 1 + mentionOptions.length) % mentionOptions.length);
                return;
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault();
                applyMention(mentionOptions[activeMentionIdx].name);
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                setMentionDismissedAt(mentionMatch?.start ?? -1);
                return;
              }
            }
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault();
              if (!e.repeat) send();
            }
          }} />
      </div>
      <div className="cw-nb-between cw-nb-toolbar">
        <div className="cw-chips">
          <button type="button" className="cw-btn is-sm is-ghost cw-nb-tool-btn"
            aria-label="点名成员" title="输入 @ 或点此选择成员"
            disabled={busy || !!reason} onClick={triggerMention}>
            <AtSign size={14} /><span>点名</span>
          </button>
          <Attachments ctx={props.ctx} images={images} change={setImages} setReading={setReading} limit={limit} disabled={busy || !!reason} />
        </div>
        <div className="cw-chips">
          <small className="cw-nb-enter-hint">Enter 发送</small>
          <span className={'cw-pill' + (length > 500 ? ' tone-danger' : '')}>{length} / 500</span>
          <button className="cw-btn is-primary is-sm" type="button" disabled={disabled} onClick={send}><Send size={14} />发送</button>
        </div>
      </div>
      {problem}
    </footer>}
  </>;
}
