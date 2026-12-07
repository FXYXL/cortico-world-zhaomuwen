/**
 * 记忆库只读健康体检引擎：
 * 识别疑似重复记忆对、逾期或久挂未结的约定、正在淡忘的高价值回忆与长期休眠的低权碎片。
 * 本模块只做纯计算分析，绝不自动删除或改写任何记忆。
 */
import type { MemoryKind, MemoryRecord } from './memory-store.ts';
import { formatLocal } from './time.ts';

export interface MemoryHealthRecordBrief {
  id: string;
  kind: MemoryKind;
  date: string;
  ts: string;
  text: string;
  importance: number;
  useCount: number;
  tags: string[];
  pinned: boolean;
  howIFelt?: string;
}

export interface DuplicateMemoryPair {
  id: string;
  kind: MemoryKind;
  similarity: number;
  reason: string;
  newer: MemoryHealthRecordBrief;
  older: MemoryHealthRecordBrief;
}

export interface StaleThreadIssue {
  id: string;
  date: string;
  text: string;
  what: string;
  due: string;
  overdueDays: number | null;
  idleDays: number;
  reason: 'overdue' | 'stagnant';
  importance: number;
}

export interface FadingMemoryIssue extends MemoryHealthRecordBrief {
  strength: number;
  ageDays: number;
}

export interface LowValueFragmentIssue extends MemoryHealthRecordBrief {
  ageDays: number;
}

export interface MemoryHealthReport {
  generatedAt: string;
  score: number;
  summary: string;
  totals: {
    active: number;
    archived: number;
    pinned: number;
    openThreads: number;
  };
  duplicates: DuplicateMemoryPair[];
  staleThreads: StaleThreadIssue[];
  fadingImportant: FadingMemoryIssue[];
  lowValueFragments: LowValueFragmentIssue[];
}

export interface MemoryHealthOptions {
  now?: number;
  tz?: string;
  strengthOf?: (record: MemoryRecord, now: number) => number;
}

const DAY_MS = 86_400_000;

function normalizeForMatch(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

function buildMatchTokens(text: string): Set<string> {
  const out = new Set<string>();
  const raw = String(text || '').toLowerCase();
  const latin = raw.match(/[a-z0-9]{2,}/g) ?? [];
  for (const w of latin) out.add(w);
  const cjkChunks = raw.match(/[\u4e00-\u9fff]+/g) ?? [];
  for (const chunk of cjkChunks) {
    if (chunk.length === 1) {
      out.add(chunk);
      continue;
    }
    for (let i = 0; i < chunk.length - 1; i += 1) {
      out.add(chunk.slice(i, i + 2));
    }
  }
  return out;
}

function jaccardSet(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const t of small) {
    if (large.has(t)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
}

function parseDueDayMs(due: string | undefined): number | null {
  if (!due) return null;
  const raw = String(due).trim();
  if (!raw) return null;
  const m = raw.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    const iso = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}T23:59:59Z`;
    const parsed = Date.parse(iso);
    return Number.isFinite(parsed) ? parsed : null;
  }
  const direct = Date.parse(raw);
  return Number.isFinite(direct) ? direct : null;
}

function defaultStrength(record: MemoryRecord, now: number): number {
  if (record.details?.pinned === true || record.tags.includes('milestone')) return 1;
  const ageDays = Math.max(0, (now - Date.parse(record.ts)) / DAY_MS) || 0;
  const base = record.kind === 'episode' ? 28 : record.kind === 'fact' ? 240 : 540;
  const half = base * (1 + 0.6 * Math.min(record.useCount, 6));
  const use = 0.6 + 0.4 * Math.min(record.useCount, 5) / 5;
  return record.importance * use * Math.exp(-ageDays / half);
}

function toBrief(record: MemoryRecord, tz: string): MemoryHealthRecordBrief {
  return {
    id: record.id,
    kind: record.kind,
    date: formatLocal(record.ts, tz).slice(0, 10),
    ts: record.ts,
    text: record.text,
    importance: record.importance,
    useCount: record.useCount ?? 0,
    tags: record.tags ?? [],
    pinned: record.details?.pinned === true,
    howIFelt: record.details?.howIFelt?.trim() || undefined,
  };
}

/** 对记忆库执行一次只读健康体检。 */
export function analyzeMemoryHealth(
  allRecords: readonly MemoryRecord[],
  options: MemoryHealthOptions = {},
): MemoryHealthReport {
  const now = options.now ?? Date.now();
  const tz = options.tz || 'Asia/Shanghai';
  const strengthFn = options.strengthOf ?? defaultStrength;

  const approved = allRecords.filter((r) => r.reviewStatus === 'approved');
  const active = approved.filter((r) => !r.archived);
  const archivedCount = approved.length - active.length;
  const pinnedCount = active.filter((r) => r.details?.pinned === true).length;
  const openThreadsList = active.filter(
    (r) => r.kind === 'thread' && !['done', 'dropped'].includes(r.details?.status ?? 'open'),
  );

  // 1. 检出同类型疑似重复 / 高度相似记忆对（限制最近 300 条以保证瞬时响应）
  const candidates = active
    .slice()
    .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
    .slice(0, 300);

  const normMap = new Map<string, string>();
  const tokenMap = new Map<string, Set<string>>();
  for (const r of candidates) {
    normMap.set(r.id, normalizeForMatch(r.text));
    tokenMap.set(r.id, buildMatchTokens(r.text));
  }

  const duplicates: DuplicateMemoryPair[] = [];
  const usedInPair = new Set<string>();
  for (let i = 0; i < candidates.length; i += 1) {
    const a = candidates[i];
    const normA = normMap.get(a.id) ?? '';
    if (normA.length < 4) continue;
    const tokA = tokenMap.get(a.id)!;

    for (let j = i + 1; j < candidates.length; j += 1) {
      const b = candidates[j];
      if (a.kind !== b.kind) continue;
      if (usedInPair.has(`${a.id}:${b.id}`)) continue;
      const normB = normMap.get(b.id) ?? '';
      if (normB.length < 4) continue;

      const sim = jaccardSet(tokA, tokenMap.get(b.id)!);
      const shorter = normA.length <= normB.length ? normA : normB;
      const longer = normA.length <= normB.length ? normB : normA;
      const contains = shorter.length >= 8 && longer.includes(shorter);

      if (sim >= 0.48 || contains) {
        const tsA = Date.parse(a.ts) || 0;
        const tsB = Date.parse(b.ts) || 0;
        const [newerRec, olderRec] = tsA >= tsB ? [a, b] : [b, a];
        const score = contains ? Math.max(sim, 0.85) : sim;
        const reason = normA === normB
          ? '正文完全一致'
          : contains
            ? '一条内容几乎包含另一条'
            : `语义词元重合度 ${Math.round(score * 100)}%`;
        usedInPair.add(`${a.id}:${b.id}`);
        duplicates.push({
          id: `${newerRec.id}__${olderRec.id}`,
          kind: a.kind,
          similarity: Number(score.toFixed(2)),
          reason,
          newer: toBrief(newerRec, tz),
          older: toBrief(olderRec, tz),
        });
      }
    }
  }
  duplicates.sort((x, y) => y.similarity - x.similarity);
  const topDuplicates = duplicates.slice(0, 25);

  // 2. 检出逾期或久挂未结的约定（thread）
  const staleThreads: StaleThreadIssue[] = [];
  for (const r of openThreadsList) {
    const due = String(r.details?.due ?? '').trim();
    const dueMs = parseDueDayMs(due);
    const overdueDays = dueMs !== null ? Math.floor((now - dueMs) / DAY_MS) : null;
    const touchedIso = r.details?.lastTouchedAt || r.updatedAt || r.ts;
    const touchedMs = Date.parse(touchedIso) || Date.parse(r.ts) || now;
    const idleDays = Math.max(0, Math.floor((now - touchedMs) / DAY_MS));

    if (overdueDays !== null && overdueDays > 0) {
      staleThreads.push({
        id: r.id,
        date: formatLocal(r.ts, tz).slice(0, 10),
        text: r.text,
        what: String(r.details?.what ?? '').trim() || r.text,
        due,
        overdueDays,
        idleDays,
        reason: 'overdue',
        importance: r.importance,
      });
    } else if (idleDays >= 14) {
      staleThreads.push({
        id: r.id,
        date: formatLocal(r.ts, tz).slice(0, 10),
        text: r.text,
        what: String(r.details?.what ?? '').trim() || r.text,
        due,
        overdueDays,
        idleDays,
        reason: 'stagnant',
        importance: r.importance,
      });
    }
  }
  staleThreads.sort((a, b) => {
    if (a.reason !== b.reason) return a.reason === 'overdue' ? -1 : 1;
    return (b.overdueDays ?? b.idleDays) - (a.overdueDays ?? a.idleDays);
  });

  // 3. 检出正在淡忘的高价值回忆（未锁定且重要度高、强度下降或长期未被想起）
  const fadingImportant: FadingMemoryIssue[] = [];
  for (const r of active) {
    if (r.details?.pinned === true || r.kind === 'rule') continue;
    if (r.importance < 0.65) continue;
    const ageDays = Math.max(0, Math.floor((now - (Date.parse(r.ts) || now)) / DAY_MS));
    const strength = Number(strengthFn(r, now).toFixed(2));
    if (ageDays >= 14 && (strength < 0.45 || (ageDays >= 21 && (r.useCount ?? 0) === 0))) {
      fadingImportant.push({
        ...toBrief(r, tz),
        strength,
        ageDays,
      });
    }
  }
  fadingImportant.sort((a, b) => a.strength - b.strength || b.importance - a.importance);
  const topFading = fadingImportant.slice(0, 20);

  // 4. 检出长期休眠的低重要度零散碎片（仅针对 episode，不含感受与纪念标签）
  const lowValueFragments: LowValueFragmentIssue[] = [];
  for (const r of active) {
    if (r.details?.pinned === true || r.kind !== 'episode') continue;
    if (r.importance >= 0.35 || (r.useCount ?? 0) > 0) continue;
    if (r.details?.howIFelt?.trim() || r.tags.includes('milestone')) continue;
    const ageDays = Math.max(0, Math.floor((now - (Date.parse(r.ts) || now)) / DAY_MS));
    if (ageDays >= 30) {
      lowValueFragments.push({
        ...toBrief(r, tz),
        ageDays,
      });
    }
  }
  lowValueFragments.sort((a, b) => b.ageDays - a.ageDays || a.importance - b.importance);
  const topFragments = lowValueFragments.slice(0, 25);

  // 综合健康评分（温和扣分，不制造焦虑）
  const penalty = Math.min(25, topDuplicates.length * 5)
    + Math.min(25, staleThreads.filter((t) => t.reason === 'overdue').length * 6 + staleThreads.filter((t) => t.reason === 'stagnant').length * 3)
    + Math.min(10, Math.floor(topFading.length / 2) * 2)
    + Math.min(10, Math.floor(topFragments.length / 3) * 2);
  const score = Math.max(40, Math.min(100, 100 - penalty));

  const parts: string[] = [];
  if (topDuplicates.length > 0) parts.push(`${topDuplicates.length} 组疑似重复记忆`);
  if (staleThreads.length > 0) parts.push(`${staleThreads.length} 条逾期或久挂约定`);
  if (topFading.length > 0) parts.push(`${topFading.length} 条正在淡忘的高价值回忆`);
  if (topFragments.length > 0) parts.push(`${topFragments.length} 条休眠低权碎片`);
  const summary = parts.length === 0
    ? '记忆库目前很清爽，没有发现重复、逾期约定或需要保鲜的隐患。'
    : `本次体检发现 ${parts.join('、')}，所有整理操作均可归档或撤销，不会误删原文。`;

  return {
    generatedAt: new Date(now).toISOString(),
    score,
    summary,
    totals: {
      active: active.length,
      archived: archivedCount,
      pinned: pinnedCount,
      openThreads: openThreadsList.length,
    },
    duplicates: topDuplicates,
    staleThreads: staleThreads.slice(0, 25),
    fadingImportant: topFading,
    lowValueFragments: topFragments,
  };
}
