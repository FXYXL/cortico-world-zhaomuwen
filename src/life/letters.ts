import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, writeJsonAtomic } from '../store.ts';
import { formatLocal, localParts } from '../time.ts';
import { isValidDateKey } from './schedule.ts';
import { LETTER_PAPERS, LETTER_SEALS, type LetterRecord, type LetterView } from './letter-types.ts';

export type { LetterPaperStyle, LetterSealStyle, LetterRecord, LetterView } from './letter-types.ts';

const minuteMs = 60_000;
const dayMs = 86_400_000;
const filePath = (dir: string) => join(dir, 'life', 'letters.json');

function formatRemaining(ms: number): string {
  const totalMinutes = Math.max(0, Math.ceil(ms / minuteMs));
  if (totalMinutes <= 1) return '不到 1 分钟';
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return hours > 0 ? `还有 ${days} 天 ${hours} 小时` : `还有 ${days} 天`;
  if (hours > 0) return mins > 0 ? `还有 ${hours} 小时 ${mins} 分钟` : `还有 ${hours} 小时`;
  return `还有 ${mins} 分钟`;
}

// 原件只在本模块内部流转，读写结果都经过同一个信封视图。
function load(dir: string, background = false): LetterRecord[] {
  const file = filePath(dir);
  if (!existsSync(file)) return [];
  const records = readJson<LetterRecord[] | null>(file, null);
  if (!Array.isArray(records) || records.some(r => !r || (r.kind !== 'letter' && r.kind !== 'capsule'))) {
    // 损坏的信箱不能中断仪表盘、环境提示或其他生活任务。
    if (background) return [];
    throw new Error('慢邮局读取失败，已保留原文件');
  }
  return records;
}

function isDue(r: LetterRecord, now: number) {
  return r.kind === 'capsule' && !r.unlockedAt && Number.isFinite(r.unlockAt) && r.unlockAt! <= now;
}

function view(r: LetterRecord, now: number, tz: string): LetterView {
  const localTime = formatLocal(new Date(r.createdAt).toISOString(), tz);
  if (r.kind === 'letter' || r.unlockedAt) return { ...r, localTime, locked: false, due: false };
  const { id, kind, from, title, seal, paper, createdAt, unlockDate, unlockAt, unlockHint } = r;
  const today = localParts(new Date(now), tz).date;
  const due = isDue(r, now);
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(unlockDate ?? '');
  const remainMs = Math.max(0, (unlockAt ?? now) - now);
  const daysLeft = due
    ? 0
    : dateOnly
      ? Math.max(1, (Date.parse(unlockDate!) - Date.parse(today)) / dayMs)
      : Math.max(0, Math.floor(remainMs / dayMs));
  const remainingText = due
    ? '已到期'
    : dateOnly && daysLeft >= 1
      ? `还有 ${daysLeft} 天`
      : formatRemaining(remainMs);
  return {
    id, kind, from, title, seal, paper, createdAt, localTime, unlockDate, unlockAt, unlockHint,
    locked: true, due, daysLeft, remainingText, body: '', photoGalleryIds: [],
  };
}

// 按部署时区寻找目标日期（YYYY-MM-DD）或精确到分钟（YYYY-MM-DD HH:mm / YYYY-MM-DDTHH:mm）对应的有效时刻，兼容夏令时。
function parseUnlockInput(raw: string, now: number, tz: string): { unlockDate: string; unlockAt: number } {
  const text = raw.trim();
  const minuteMatch = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})$/.exec(text);
  if (minuteMatch) {
    const [, date, hhStr, mmStr] = minuteMatch;
    const hour = Number(hhStr);
    const minute = Number(mmStr);
    if (!isValidDateKey(date) || hour > 23 || minute > 59) {
      throw new Error('拆封日期时间格式无效，请使用 YYYY-MM-DD HH:mm');
    }
    const targetMinutes = hour * 60 + minute;
    const approx = Date.parse(`${date}T${hhStr}:${mmStr}:00Z`);
    let low = approx - dayMs;
    let high = approx + dayMs;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      const lp = localParts(new Date(mid), tz);
      if (lp.date < date || (lp.date === date && lp.minutes < targetMinutes)) low = mid + 1;
      else high = mid;
    }
    const check = localParts(new Date(low), tz);
    if (check.date !== date) throw new Error('部署时区不存在该拆封日期时间');
    if (low <= now) throw new Error('拆封日期时间须晚于当前时刻');
    return { unlockDate: `${date} ${hhStr}:${mmStr}`, unlockAt: low };
  }
  if (!isValidDateKey(text) || text <= localParts(new Date(now), tz).date) {
    throw new Error('拆封日期须为晚于今天的有效日期（YYYY-MM-DD 或 YYYY-MM-DD HH:mm）');
  }
  const midnight = Date.parse(text);
  let low = midnight - dayMs;
  let high = midnight + dayMs;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (localParts(new Date(mid), tz).date < text) low = mid + 1;
    else high = mid;
  }
  if (localParts(new Date(low), tz).date !== text) throw new Error('部署时区不存在该日期');
  return { unlockDate: text, unlockAt: low };
}

export function listLetters(dir: string, now: number, tz: string) {
  return load(dir).map(r => view(r, now, tz));
}

function trimmed(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function style<T extends string>(options: readonly T[], value: unknown): T {
  if (value == null) return options[0];
  if (!options.includes(value as T)) throw new Error('请选择已有的信纸和火漆');
  return value as T;
}

export function sendLetter(dir: string, from: LetterRecord['from'], kind: LetterRecord['kind'],
  input: Record<string, unknown>, now: number, tz: string): LetterView {
  const title = trimmed(input.title);
  const body = trimmed(input.body);
  if (!title || !body) throw new Error('请填写标题和正文');
  const photoGalleryIds = Array.isArray(input.photoGalleryIds)
    ? [...new Set(input.photoGalleryIds.map(trimmed).filter(Boolean))] : [];
  if (photoGalleryIds.length > 4) throw new Error('最多可选 4 张配图');
  const records = load(dir);
  const record: LetterRecord = {
    id: randomUUID(), kind, from, title, body, createdAt: now, photoGalleryIds,
    paper: style(LETTER_PAPERS, input.paper), seal: style(LETTER_SEALS, input.seal),
  };
  if (kind === 'capsule') {
    const parsed = parseUnlockInput(trimmed(input.unlockDate), now, tz);
    record.unlockDate = parsed.unlockDate;
    record.unlockAt = parsed.unlockAt;
    record.unlockHint = trimmed(input.unlockHint);
  } else if (trimmed(input.replyToId)) {
    const original = records.find(r => r.id === trimmed(input.replyToId));
    if (!original || (original.kind === 'capsule' && !original.unlockedAt)) throw new Error('找不到可回复的原信');
    if (original.kind === 'letter' && original.from === from) throw new Error('不能给自己寄出的长信写回信');
    record.replyToId = original.id;
  }
  writeJsonAtomic(filePath(dir), [record, ...records]);
  return view(record, now, tz);
}

export function readLetter(dir: string, id: string, reader: LetterRecord['from'], now: number, tz: string, open = false) {
  const records = load(dir);
  const record = records.find(r => r.id === id);
  if (!record) throw new Error('找不到这封信');
  let opened = false;
  if (open) {
    if (record.kind !== 'capsule') throw new Error('这不是时光胶囊');
    if (!record.unlockedAt) {
      const envelope = view(record, now, tz);
      if (!envelope.due) {
        const waitText = envelope.remainingText || `还有 ${envelope.daysLeft} 天`;
        throw new Error(`胶囊尚未到期，距拆封${waitText}（${record.unlockDate}）`);
      }
      record.unlockedAt = now;
      opened = true;
    }
  }
  const markRead = record.kind === 'letter' && record.from !== reader && !record.readAt;
  if (markRead) record.readAt = now;
  if (markRead || opened) writeJsonAtomic(filePath(dir), records);
  return { letter: view(record, now, tz), opened };
}

export function deleteLetter(dir: string, id: string) {
  const records = load(dir);
  const index = records.findIndex(r => r.id === id);
  if (index < 0) return false;
  records.splice(index, 1);
  writeJsonAtomic(filePath(dir), records);
  return true;
}

export function cleanupLetterPhotos(dir: string, galleryId: string) {
  const records = load(dir);
  let changed = false;
  for (const r of records) {
    if (!r.photoGalleryIds?.includes(galleryId)) continue;
    r.photoGalleryIds = r.photoGalleryIds.filter(id => id !== galleryId);
    changed = true;
  }
  if (changed) writeJsonAtomic(filePath(dir), records);
}

export function claimDueCapsules(dir: string, now: number) {
  const records = load(dir, true);
  const due = records.filter(r => isDue(r, now) && !r.notifiedDueAt);
  for (const r of due) r.notifiedDueAt = now;
  if (due.length) writeJsonAtomic(filePath(dir), records);
  return due.map(({ id, title }) => ({ id, title }));
}

function counts(dir: string, now: number, reader: LetterRecord['from']) {
  let unread = 0;
  let due = 0;
  let latestTitle: string | undefined;
  for (const r of load(dir, true)) {
    if (r.kind === 'letter' && r.from !== reader && !r.readAt) {
      unread++;
      latestTitle ??= r.title;
    }
    if (isDue(r, now)) due++;
  }
  return { unread, due, latestTitle };
}

export function roomLetterSummary(dir: string, now: number) {
  const { unread, due, latestTitle } = counts(dir, now, 'owner');
  return { unreadCount: unread, dueCapsuleCount: due, ...(latestTitle && { latestTitle }) };
}

export function lettersUnreadCount(dir: string, now: number) {
  const { unread, due } = counts(dir, now, 'owner');
  return unread + due;
}

export function buildLettersEnvLine(dir: string, now: number | Date) {
  const { unread, due } = counts(dir, Number(now), 'companion');
  const parts = [unread && `${unread}封未读来信`, due && `${due}个时光胶囊已到期可拆封`].filter(Boolean);
  return parts.length ? '慢邮局：' + parts.join('，') : '';
}
