import { conflictsWithNeighborhood } from '../event-filter.ts';
import { parseSpeechBubbles, type SpeechCaptureOptions } from '../speech-mood.ts';
export type { SpeechCaptureOptions } from '../speech-mood.ts';
import type { SpeakerHost } from './lounge/speaker.ts';
import { plain } from './public-text.ts';
import type { PublicImageAttachment, PublicMessage, PublicSpeechSegment } from './shared-types.ts';

// 宿主按游标返回有序记录，满页时补查两端，兼容取最近一页和取最早一页的实现。
function* records(host: SpeakerHost, fromCursor: number, filter: { origin: 'external' } | { source: string; senderKey: string }, toCursor?: number) {
  const limit = 64;
  const pages: { fromCursor: number; toCursor?: number }[] = [{ fromCursor, ...(toCursor !== undefined && { toCursor }) }];
  while (pages.length) {
    const bounds = pages.pop()!;
    const page = host.store.range({ ...filter, ...bounds, limit });
    if ('origin' in filter && page.some(e => !Number.isSafeInteger(e.cursor) && conflictsWithNeighborhood(e))) {
      throw new Error('私聊事件缺少有效游标');
    }
    const rows = page.filter(e => typeof e.cursor === 'number' && Number.isSafeInteger(e.cursor)
      && e.cursor >= bounds.fromCursor && (bounds.toCursor === undefined || e.cursor <= bounds.toCursor));
    if (page.length === limit) {
      if (!rows.length) throw new Error('无法核实宿主游标范围');
      const first = rows[0].cursor!, last = rows.at(-1)!.cursor!;
      if (last < first) throw new Error('宿主游标顺序异常');
      const end = bounds.toCursor ?? host.store.latestCursor();
      if (last < end) pages.push({ fromCursor: last + 1, toCursor: end });
      if (first > bounds.fromCursor) pages.push({ fromCursor: bounds.fromCursor, toCursor: first - 1 });
    }
    yield* rows;
  }
}

export function hasPrivateEvents(host: SpeakerHost, fromCursor: number) {
  try {
    for (const event of records(host, fromCursor, { origin: 'external' })) {
      if (conflictsWithNeighborhood(event)) return true;
    }
    return false;
  } catch {
    // 无法确认批次纯净时禁止自动分享。
    return true;
  }
}

// 中断时固定同一份快照的上界。分页可能从末页开始，必须取所有冲突游标的最小值。
export function publicSpeechThrough(host: SpeakerHost, fromCursor: number) {
  try {
    const latest = host.store.latestCursor();
    if (!Number.isSafeInteger(latest) || latest < fromCursor) return;
    let through = latest;
    for (const event of records(host, fromCursor, { origin: 'external' }, latest)) {
      if (conflictsWithNeighborhood(event)) through = Math.min(through, event.cursor! - 1);
    }
    if (through >= fromCursor) return through;
  } catch {
    // 私聊边界无法核实时不补发。
    return;
  }
}

export interface SpeechImages {
  limit: number;
  add(bytes: Buffer): PublicImageAttachment;
}

/** 判断本轮游标之后角色是否实际发起过非空 pet_say 气泡或图片输出，用于区分礼貌让话与安全拦截。 */
export function hasAttemptedPetSpeech(host: SpeakerHost, fromCursor: number, toCursor?: number): boolean {
  const source = 'desktop-pet', senderKey = 'desktop-pet.self';
  try {
    const rows = [...records(host, fromCursor, { source, senderKey }, toCursor)]
      .filter(e => e.source === source && e.senderKey === senderKey && e.meta?.kind === 'say');
    for (const row of rows) {
      if (row.blobs?.some(ref => typeof ref?.handle === 'string' && (!ref.mime || ref.mime.startsWith('image/')))) return true;
      const beats = row.meta?.beats;
      for (const beat of Array.isArray(beats) ? beats : beats === undefined ? [{ text: row.text }] : []) {
        if (typeof beat?.text === 'string' && beat.text.trim()) return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

export function readVerifiedPetSpeech(host: SpeakerHost, fromCursor: number, ticket?: string, media?: SpeechImages,
  toCursor?: number, options?: SpeechCaptureOptions): Pick<PublicMessage, 'text' | 'segments' | 'images'> | undefined {
  const source = 'desktop-pet', senderKey = 'desktop-pet.self';
  try {
    const rows = [...records(host, fromCursor, { source, senderKey }, toCursor)]
      .filter(e => e.source === source && e.senderKey === senderKey && e.meta?.kind === 'say')
      .sort((a, b) => a.cursor! - b.cursor!);
    const parts = parseSpeechBubbles(rows, options).flatMap(b => b.segments ?? []);
    const images: PublicImageAttachment[] = [];
    if (media && host.blob) {
      for (const row of rows) {
        for (const ref of row.blobs ?? []) {
          if (images.length >= media.limit) break;
          if (typeof ref?.handle !== 'string' || (ref.mime && !ref.mime.startsWith('image/'))) continue;
          try {
            const hit = host.blob(ref.handle);
            if (hit?.bytes && (!hit.mime || hit.mime.startsWith('image/'))) images.push(media.add(Buffer.from(hit.bytes)));
          } catch {
            // 过期句柄或不支持的图片不影响其他已核实的气泡。
          }
        }
      }
    }
    const photos = images.length ? { images } : {};
    if (!parts.length) return images.length ? { text: '', ...photos } : undefined;
    const full = parts.map(p => p.text).join('\n');
    // 先查完整原文和跨段拼接，避免截断、换行掩盖密钥或本轮票据。
    for (const content of [full, full.replaceAll('\n', '')]) {
      if (ticket && content.includes(ticket)) return;
      plain(content, content.length);
    }
    if (parts.length > 6) {
      const tail = parts.splice(5);
      parts.push({ ...tail[0], text: tail.map(p => p.text).join('\n') });
    }
    const segments: PublicSpeechSegment[] = [];
    let remaining = 500;
    for (const part of parts) {
      if (remaining <= 0) break;
      const chars = Array.from(part.text);
      const text = chars.slice(0, remaining).join('').trimEnd();
      if (!text) break;
      segments.push({ ...part, text });
      remaining -= chars.length + 1;
    }
    return { text: plain(segments.map(p => p.text).join('\n'), 500), segments, ...photos };
  } catch {
    return;
  }
}
