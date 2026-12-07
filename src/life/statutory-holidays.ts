/**
 * 中国法定节假日放假（「休」）与调休补班（「班」）按年缓存模块：
 * 1. 内置 2025–2026 年国务院办公厅放假与调休种子表，完全离线亦可正常标注；
 * 2. 支持双在线源（holiday-cn 主源 + timor.tech 备源）按年懒加载并落盘缓存；
 * 3. 与「节假日主动触发」开关解耦，日历随时可见。
 */
import { join } from 'node:path';
import { ensureDir, readJson, writeJsonAtomic } from '../store.ts';

export interface StatutoryDayInfo {
  name: string;
  /** true=法定放假「休」，false=调休补班「班」 */
  isOffDay: boolean;
}

export interface StatutoryYearEntry {
  fetchedAt: string;
  source: 'holiday-cn' | 'timor' | 'seed';
  days: Record<string, StatutoryDayInfo>;
}

type StatutoryCacheFile = Record<string, StatutoryYearEntry>;

const CACHE_FILE = 'statutory-holidays.json';
const REFRESH_TTL_MS = 14 * 86_400_000;

function expandRange(
  startDay: string,
  count: number,
  name: string,
  isOffDay: boolean,
): Array<[string, StatutoryDayInfo]> {
  const [y, m, d] = startDay.split('-').map(Number);
  const out: Array<[string, StatutoryDayInfo]> = [];
  for (let i = 0; i < count; i += 1) {
    const dt = new Date(Date.UTC(y, m - 1, d + i));
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    out.push([key, { name, isOffDay }]);
  }
  return out;
}

/** 2025–2026 年离线兜底种子表（基于国务院办公厅公布的节假日与调休安排）。 */
const SEED_STATUTORY: Record<number, Record<string, StatutoryDayInfo>> = {
  2025: Object.fromEntries([
    ...expandRange('2025-01-01', 1, '元旦', true),
    ...expandRange('2025-01-26', 1, '春节调休', false),
    ...expandRange('2025-01-28', 8, '春节', true),
    ...expandRange('2025-02-08', 1, '春节调休', false),
    ...expandRange('2025-04-04', 3, '清明节', true),
    ...expandRange('2025-04-27', 1, '劳动节调休', false),
    ...expandRange('2025-05-01', 5, '劳动节', true),
    ...expandRange('2025-05-31', 3, '端午节', true),
    ...expandRange('2025-09-28', 1, '国庆节调休', false),
    ...expandRange('2025-10-01', 8, '国庆中秋', true),
    ...expandRange('2025-10-11', 1, '国庆节调休', false),
  ]),
  2026: Object.fromEntries([
    ...expandRange('2026-01-01', 3, '元旦', true),
    ...expandRange('2026-01-04', 1, '元旦调休', false),
    ...expandRange('2026-02-14', 1, '春节调休', false),
    ...expandRange('2026-02-15', 9, '春节', true),
    ...expandRange('2026-02-28', 1, '春节调休', false),
    ...expandRange('2026-04-04', 3, '清明节', true),
    ...expandRange('2026-05-01', 5, '劳动节', true),
    ...expandRange('2026-05-09', 1, '劳动节调休', false),
    ...expandRange('2026-06-19', 3, '端午节', true),
    ...expandRange('2026-09-20', 1, '国庆节调休', false),
    ...expandRange('2026-09-25', 3, '中秋节', true),
    ...expandRange('2026-10-01', 7, '国庆节', true),
    ...expandRange('2026-10-10', 1, '国庆节调休', false),
  ]),
};

const inFlight = new Map<string, Promise<void>>();

function cachePath(dataDir: string): string {
  return join(dataDir, 'life', CACHE_FILE);
}

export function readStatutoryCache(dataDir: string): StatutoryCacheFile {
  const raw = readJson<StatutoryCacheFile | null>(cachePath(dataDir), null);
  return raw && typeof raw === 'object' ? raw : {};
}

function writeStatutoryCache(dataDir: string, cache: StatutoryCacheFile): void {
  ensureDir(join(dataDir, 'life'));
  writeJsonAtomic(cachePath(dataDir), cache);
}

/** 同步读取指定年份的法定放假/调休映射（优先落盘缓存，缺失时回退内置种子）。 */
export function getStatutoryYearDays(dataDir: string, year: number): Record<string, StatutoryDayInfo> {
  const cache = readStatutoryCache(dataDir);
  const entry = cache[String(year)];
  if (entry?.days && Object.keys(entry.days).length > 0) {
    return entry.days;
  }
  return SEED_STATUTORY[year] ?? {};
}

async function fetchFromHolidayCn(year: number): Promise<Record<string, StatutoryDayInfo> | null> {
  const signal = AbortSignal.timeout(7000);
  const res = await fetch(
    `https://cdn.jsdelivr.net/gh/NateScarlet/holiday-cn@master/${year}.json`,
    { signal },
  );
  if (!res.ok) return null;
  const json = await res.json() as {
    days?: Array<{ name?: string; date?: string; isOffDay?: boolean }>;
  };
  if (!Array.isArray(json.days) || json.days.length === 0) return null;
  const out: Record<string, StatutoryDayInfo> = {};
  for (const row of json.days) {
    if (typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
    out[row.date] = {
      name: String(row.name || '').trim() || (row.isOffDay ? '法定假日' : '调休补班'),
      isOffDay: row.isOffDay === true,
    };
  }
  return Object.keys(out).length > 0 ? out : null;
}

async function fetchFromTimor(year: number): Promise<Record<string, StatutoryDayInfo> | null> {
  const signal = AbortSignal.timeout(7000);
  const res = await fetch(`https://timor.tech/api/holiday/year/${year}`, { signal });
  if (!res.ok) return null;
  const json = await res.json() as {
    code?: number;
    holiday?: Record<string, { holiday?: boolean; name?: string; date?: string }>;
  };
  if (json.code !== 0 || !json.holiday || typeof json.holiday !== 'object') return null;
  const out: Record<string, StatutoryDayInfo> = {};
  for (const row of Object.values(json.holiday)) {
    if (typeof row?.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
    out[row.date] = {
      name: String(row.name || '').trim() || (row.holiday ? '法定假日' : '调休补班'),
      isOffDay: row.holiday === true,
    };
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * 异步确保某年的法定放假/调休数据已缓存：
 * - 若已有在线拉取记录且未过 TTL，直接跳过；
 * - 拉取失败不抛错，保留种子或既有缓存。
 */
export async function ensureStatutoryYear(
  dataDir: string,
  year: number,
  opts: { force?: boolean; allowNetwork?: boolean } = {},
): Promise<Record<string, StatutoryDayInfo>> {
  if (year < 2015 || year > 2035) return {};
  const cache = readStatutoryCache(dataDir);
  const existing = cache[String(year)];
  const fetchedMs = Date.parse(existing?.fetchedAt ?? '');
  const freshOnline = Boolean(
    existing
    && existing.source !== 'seed'
    && Number.isFinite(fetchedMs)
    && Date.now() - fetchedMs < REFRESH_TTL_MS,
  );
  if (!opts.force && freshOnline) {
    return existing.days;
  }
  if (opts.allowNetwork === false) {
    return getStatutoryYearDays(dataDir, year);
  }

  const key = `${dataDir}::${year}`;
  if (!inFlight.has(key)) {
    const task = (async () => {
      try {
        let days = await fetchFromHolidayCn(year);
        let source: StatutoryYearEntry['source'] = 'holiday-cn';
        if (!days) {
          days = await fetchFromTimor(year);
          source = 'timor';
        }
        if (days && Object.keys(days).length > 0) {
          const latest = readStatutoryCache(dataDir);
          latest[String(year)] = {
            fetchedAt: new Date().toISOString(),
            source,
            days,
          };
          writeStatutoryCache(dataDir, latest);
        } else if (!existing && SEED_STATUTORY[year]) {
          const latest = readStatutoryCache(dataDir);
          latest[String(year)] = {
            fetchedAt: new Date().toISOString(),
            source: 'seed',
            days: SEED_STATUTORY[year],
          };
          writeStatutoryCache(dataDir, latest);
        }
      } catch {
        // 离线或接口波动时静默退回种子或旧缓存
      } finally {
        inFlight.delete(key);
      }
    })();
    inFlight.set(key, task);
  }
  await inFlight.get(key);
  return getStatutoryYearDays(dataDir, year);
}
