/**
 * 纪念日与双向纪念卡片存储与计算模块：
 * 独立落盘在 `<dataDir>/private-companion/life/milestones.json`，
 * 支持周年循环计算、倒数日与日历按日匹配。
 */
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { ensureDir, readJson, writeJsonAtomic } from '../store.ts';
import { isValidDateKey } from './schedule.ts';
import type { MilestoneCard, MilestoneKind, MilestoneTheme, UpcomingMilestone } from './types.ts';

const MILESTONES_FILE = 'milestones.json';

const VALID_KINDS = new Set<MilestoneKind>(['anniversary', 'moment', 'countdown']);
const VALID_THEMES = new Set<MilestoneTheme>(['rose', 'amber', 'sage', 'plum']);

function milestonesPath(dataDir: string): string {
  return join(dataDir, 'life', MILESTONES_FILE);
}

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function sanitizeCard(raw: unknown): MilestoneCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const date = cleanStr(r.date, 10);
  const title = cleanStr(r.title, 80);
  if (!isValidDateKey(date) || !title) return null;
  const kind: MilestoneKind = VALID_KINDS.has(r.kind as MilestoneKind)
    ? (r.kind as MilestoneKind)
    : 'moment';
  const theme: MilestoneTheme = VALID_THEMES.has(r.theme as MilestoneTheme)
    ? (r.theme as MilestoneTheme)
    : 'rose';
  const userNote = cleanStr(r.userNote, 800);
  const companionNote = cleanStr(r.companionNote, 800);
  const author: MilestoneCard['author'] =
    userNote && companionNote
      ? 'both'
      : companionNote
        ? 'companion'
        : 'user';
  const nowIso = new Date().toISOString();
  return {
    id: cleanStr(r.id, 64) || randomUUID(),
    date,
    title,
    kind,
    repeatYearly: typeof r.repeatYearly === 'boolean' ? r.repeatYearly : kind === 'anniversary',
    theme,
    userNote,
    companionNote,
    companionMood: cleanStr(r.companionMood, 24) || undefined,
    companionUpdatedAt: cleanStr(r.companionUpdatedAt, 40) || undefined,
    author,
    memoryId: cleanStr(r.memoryId, 64) || undefined,
    coverGalleryId: cleanStr(r.coverGalleryId, 80) || undefined,
    createdAt: cleanStr(r.createdAt, 40) || nowIso,
    updatedAt: cleanStr(r.updatedAt, 40) || nowIso,
  };
}

export function readMilestones(dataDir: string): MilestoneCard[] {
  const raw = readJson<unknown[] | null>(milestonesPath(dataDir), null);
  if (!Array.isArray(raw)) return [];
  const out: MilestoneCard[] = [];
  for (const item of raw) {
    const clean = sanitizeCard(item);
    if (clean) out.push(clean);
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
}

function writeMilestones(dataDir: string, list: MilestoneCard[]): void {
  ensureDir(join(dataDir, 'life'));
  writeJsonAtomic(milestonesPath(dataDir), list);
}

export interface UpsertMilestoneInput {
  id?: string;
  date?: string;
  title?: string;
  kind?: MilestoneKind;
  repeatYearly?: boolean;
  theme?: MilestoneTheme;
  userNote?: string;
  companionNote?: string;
  companionMood?: string;
  companionUpdatedAt?: string;
  memoryId?: string;
  coverGalleryId?: string;
}

export function upsertMilestone(dataDir: string, input: UpsertMilestoneInput): MilestoneCard {
  const list = readMilestones(dataDir);
  const nowIso = new Date().toISOString();
  const idx = input.id ? list.findIndex((c) => c.id === input.id) : -1;

  if (idx >= 0) {
    const prev = list[idx];
    const nextDate = input.date && isValidDateKey(input.date) ? input.date : prev.date;
    const nextTitle = cleanStr(input.title, 80) || prev.title;
    const nextKind: MilestoneKind = input.kind && VALID_KINDS.has(input.kind) ? input.kind : prev.kind;
    const nextTheme: MilestoneTheme = input.theme && VALID_THEMES.has(input.theme) ? input.theme : prev.theme;
    const userNote = input.userNote !== undefined ? cleanStr(input.userNote, 800) : prev.userNote;
    const companionNote = input.companionNote !== undefined ? cleanStr(input.companionNote, 800) : prev.companionNote;
    const author: MilestoneCard['author'] =
      userNote && companionNote ? 'both' : companionNote ? 'companion' : 'user';
    const updated: MilestoneCard = {
      ...prev,
      date: nextDate,
      title: nextTitle,
      kind: nextKind,
      repeatYearly: typeof input.repeatYearly === 'boolean' ? input.repeatYearly : prev.repeatYearly,
      theme: nextTheme,
      userNote,
      companionNote,
      companionMood: input.companionMood !== undefined ? cleanStr(input.companionMood, 24) || undefined : prev.companionMood,
      companionUpdatedAt: input.companionUpdatedAt ?? prev.companionUpdatedAt,
      memoryId: input.memoryId ?? prev.memoryId,
      coverGalleryId: input.coverGalleryId !== undefined ? cleanStr(input.coverGalleryId, 80) || undefined : prev.coverGalleryId,
      author,
      updatedAt: nowIso,
    };
    list[idx] = updated;
    writeMilestones(dataDir, list);
    return updated;
  }

  const date = cleanStr(input.date, 10);
  const title = cleanStr(input.title, 80);
  if (!isValidDateKey(date)) throw new Error('纪念日期格式需为 YYYY-MM-DD');
  if (!title) throw new Error('纪念卡片标题不能为空');
  const kind: MilestoneKind = input.kind && VALID_KINDS.has(input.kind) ? input.kind : 'moment';
  const theme: MilestoneTheme = input.theme && VALID_THEMES.has(input.theme) ? input.theme : 'rose';
  const userNote = cleanStr(input.userNote, 800);
  const companionNote = cleanStr(input.companionNote, 800);
  const author: MilestoneCard['author'] =
    userNote && companionNote ? 'both' : companionNote ? 'companion' : 'user';

  const created: MilestoneCard = {
    id: input.id && cleanStr(input.id, 64) ? cleanStr(input.id, 64) : randomUUID(),
    date,
    title,
    kind,
    repeatYearly: typeof input.repeatYearly === 'boolean' ? input.repeatYearly : kind === 'anniversary',
    theme,
    userNote,
    companionNote,
    companionMood: cleanStr(input.companionMood, 24) || undefined,
    companionUpdatedAt: companionNote ? (input.companionUpdatedAt || nowIso) : undefined,
    author,
    memoryId: cleanStr(input.memoryId, 64) || undefined,
    coverGalleryId: cleanStr(input.coverGalleryId, 80) || undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  list.unshift(created);
  writeMilestones(dataDir, list);
  return created;
}

export function deleteMilestone(dataDir: string, id: string): boolean {
  const list = readMilestones(dataDir);
  const next = list.filter((c) => c.id !== id);
  if (next.length === list.length) return false;
  writeMilestones(dataDir, next);
  return true;
}

function diffDaysUtc(fromDate: string, toDate: string): number {
  const a = Date.parse(`${fromDate}T00:00:00Z`);
  const b = Date.parse(`${toDate}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** 匹配某一天应当展示的纪念卡片（含同月同日的每年循环纪念日）。 */
export function matchMilestonesForDate(
  cards: readonly MilestoneCard[],
  date: string,
): Array<MilestoneCard & { years?: number; occurrenceLabel: string }> {
  const out: Array<MilestoneCard & { years?: number; occurrenceLabel: string }> = [];
  const targetYear = Number(date.slice(0, 4));
  const targetMmdd = date.slice(5, 10);

  for (const card of cards) {
    if (card.date === date) {
      out.push({
        ...card,
        years: 0,
        occurrenceLabel: card.title,
      });
      continue;
    }
    if (card.repeatYearly && card.date.slice(5, 10) === targetMmdd) {
      const originYear = Number(card.date.slice(0, 4));
      const years = targetYear - originYear;
      if (years > 0) {
        out.push({
          ...card,
          years,
          occurrenceLabel: `${card.title} · 第 ${years} 周年`,
        });
      }
    }
  }
  return out;
}

/** 计算从 today 起未来 horizonDays 天内即将到来的纪念日与倒数日。 */
export function listUpcomingMilestones(
  cards: readonly MilestoneCard[],
  today: string,
  horizonDays = 30,
): UpcomingMilestone[] {
  const todayYear = Number(today.slice(0, 4));
  const results: UpcomingMilestone[] = [];

  for (const card of cards) {
    let nextDate = '';
    let years: number | undefined;

    if (card.repeatYearly) {
      const mmdd = card.date.slice(5, 10);
      const originYear = Number(card.date.slice(0, 4));
      let cand = `${todayYear}-${mmdd}`;
      if (cand < today) {
        cand = `${todayYear + 1}-${mmdd}`;
      }
      if (cand >= card.date) {
        nextDate = cand;
        years = Number(cand.slice(0, 4)) - originYear;
      }
    } else if (card.date >= today) {
      nextDate = card.date;
    }

    if (!nextDate) continue;
    const daysLeft = diffDaysUtc(today, nextDate);
    if (daysLeft < 0 || daysLeft > horizonDays) continue;

    results.push({
      id: card.id,
      title: card.title,
      kind: card.kind,
      theme: card.theme,
      originDate: card.date,
      nextDate,
      daysLeft,
      years: years && years > 0 ? years : undefined,
      label: years && years > 0 ? `${card.title}（第 ${years} 周年）` : card.title,
    });
  }

  return results.sort((a, b) => a.daysLeft - b.daysLeft || a.title.localeCompare(b.title));
}
