import { useEffect, useState } from 'react';
import type { PublicMessage, PublicSpeechSegment } from '../../../neighborhood/shared-types';
import { moodIcons } from '../neighborhood/shared';

const BASE_DURATION = 8000;
const SEGMENT_MS = 3500;
type Anchor = { x: number; y: number; peerId: string };

function messageSegments(message: PublicMessage): PublicSpeechSegment[] {
  if (message.segments?.length) return message.segments;
  const parts = message.text.split(/\n+/).map(s => s.trim()).filter(Boolean);
  return parts.length ? parts.map(text => ({ text })) : [{ text: message.text }];
}

function messageDuration(message: PublicMessage) {
  const segs = messageSegments(message);
  return Math.max(BASE_DURATION, segs.length * SEGMENT_MS + 1000);
}

export function bubblePositions(anchors: Anchor[]) {
  const placed: Anchor[] = [];
  for (const anchor of anchors) {
    let best = Infinity, target = anchor;
    const x = Math.max(15, Math.min(85, anchor.x));
    const y = Math.max(17, Math.min(96, anchor.y));
    for (const dy of [0, -17, 17, -34, 34]) {
      for (const dx of [0, -15, 15, -30, 30, -45, 45]) {
        const a = Math.max(15, Math.min(85, x + dx)), b = Math.max(17, Math.min(96, y + dy));
        if (placed.some(p => Math.abs(p.x - a) < 30 && Math.abs(p.y - b) < 17)) continue;
        const cost = Math.hypot(a - x, b - y) + (dy > 0 ? 6 : 0);
        if (cost < best) {
          target = { ...anchor, x: a, y: b };
          best = cost;
        }
      }
    }
    placed.push(target);
  }
  return placed;
}

function Speech({ x, y, message }: { x: number; y: number; message: PublicMessage }) {
  const segments = messageSegments(message);
  const totalMs = messageDuration(message);
  const [tick, setTick] = useState(0);
  const elapsed = Math.max(0, Date.now() - message.sentAt);
  const segIndex = Math.min(segments.length - 1, Math.floor(elapsed / SEGMENT_MS));
  const current = segments[segIndex] ?? segments[0];
  useEffect(() => {
    if (segments.length <= 1 || segIndex >= segments.length - 1) return;
    const nextAt = message.sentAt + (segIndex + 1) * SEGMENT_MS;
    const timer = window.setTimeout(() => setTick(n => n + 1), Math.max(60, nextAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [message.sentAt, segIndex, segments.length, tick]);
  const [delay] = useState(() => -elapsed);
  return <div className="cw-room-guest-bubble" data-public={message.status === 'verified_bubble'}
    data-peer-id={message.authorId} data-mood={current.mood ?? (current.moodLabel ? 'custom' : undefined)} title={message.text}
    style={{ left: x + '%', top: y + '%', animationDuration: totalMs + 'ms', animationDelay: delay + 'ms' }}>
    {(current.mood || current.moodLabel) && <span className="cw-guest-mood" title={current.moodLabel}>
      {current.mood ? moodIcons[current.mood] : '✦ ' + current.moodLabel}
    </span>}
    <span>{current.text}</span>
    {segments.length > 1 && <span className="cw-guest-step">{segIndex + 1}/{segments.length}</span>}
  </div>;
}

export function GuestBubble({ anchors, messages }: { anchors: Anchor[]; messages: PublicMessage[] }) {
  const [, redraw] = useState(0);
  const now = Date.now();
  const latest = new Map<string, PublicMessage>();
  const seen = new Set<string>();
  for (const m of messages) {
    const span = messageDuration(m);
    if (m.role !== 'companion' || m.sentAt <= now - span || m.sentAt > now + 5000 || seen.has(m.id)) continue;
    seen.add(m.id);
    const prev = latest.get(m.authorId);
    if (!prev || prev.roomSeq < m.roomSeq) latest.set(m.authorId, m);
  }
  const positions = bubblePositions(anchors.filter(p => latest.has(p.peerId)));
  const next = Math.min(...positions.map(p => {
    const msg = latest.get(p.peerId)!;
    return msg.sentAt + messageDuration(msg);
  }));
  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => redraw(n => n + 1), Math.max(1, next - Date.now()));
    return () => window.clearTimeout(timer);
  }, [next]);
  return <>{positions.map(({ x, y, peerId }) => {
    const message = latest.get(peerId)!;
    return <Speech key={message.id} x={x} y={y} message={message} />;
  })}</>;
}
