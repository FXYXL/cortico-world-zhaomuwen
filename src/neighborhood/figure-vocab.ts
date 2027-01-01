import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface FigureVocabEntry {
  id?: string;
  zh: string;
  kind?: string;
}

export type FigureVocabLookup = (rawTag: string) => FigureVocabEntry | undefined;

const CACHE_TTL_MS = 15_000;

function extractActiveFigureId(node: unknown, depth = 0): string | undefined {
  if (!node || typeof node !== 'object' || depth > 5) return undefined;
  const obj = node as Record<string, unknown>;
  if (typeof obj.figure === 'string' && obj.figure.trim()) return obj.figure.trim();
  for (const value of Object.values(obj)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const hit = extractActiveFigureId(value, depth + 1);
      if (hit) return hit;
    }
  }
  return undefined;
}

function readActiveFigureId(configPath: string): string | undefined {
  try {
    if (!existsSync(configPath)) return undefined;
    const raw = JSON.parse(readFileSync(configPath, 'utf8'));
    return extractActiveFigureId(raw);
  } catch {
    return undefined;
  }
}

function safeMtime(path: string): number {
  try {
    return existsSync(path) ? statSync(path).mtimeMs : 0;
  } catch {
    return 0;
  }
}

function registerVocabFromFigure(map: Map<string, FigureVocabEntry>, figureJsonPath: string) {
  try {
    if (!existsSync(figureJsonPath)) return;
    const data = JSON.parse(readFileSync(figureJsonPath, 'utf8')) as {
      vocab?: Array<{ id?: unknown; kind?: unknown; names?: { zh?: unknown; en?: unknown } }>;
    };
    if (!Array.isArray(data?.vocab)) return;
    for (const item of data.vocab) {
      const zhList = Array.isArray(item?.names?.zh)
        ? item.names.zh.map(v => (typeof v === 'string' ? v.trim() : '')).filter(Boolean)
        : [];
      const primaryZh = zhList[0];
      if (!primaryZh) continue;
      const id = typeof item?.id === 'string' && item.id.trim() ? item.id.trim() : undefined;
      const kind = typeof item?.kind === 'string' && item.kind.trim() ? item.kind.trim() : undefined;
      const entry: FigureVocabEntry = { ...(id ? { id } : {}), zh: primaryZh, ...(kind ? { kind } : {}) };
      const enList = Array.isArray(item?.names?.en)
        ? item.names.en.map(v => (typeof v === 'string' ? v.trim() : '')).filter(Boolean)
        : [];
      for (const alias of [id, ...zhList, ...enList]) {
        if (!alias) continue;
        const key = alias.toLowerCase();
        if (!map.has(key)) map.set(key, entry);
      }
    }
  } catch {
    // 单个形象包清单损坏或不可读时不阻断其余词表加载。
  }
}

function stripDecorators(raw: string): string {
  let text = raw.replace(/^[\s(（【\[]+|[\s)）】\]]+$/gu, '');
  for (let i = 0; i < 2; i++) {
    const next = text
      .replace(/(?::|：)\s*[左右前后上下]\s*$/u, '')
      .replace(/\s*[×xX]\s*\d+\s*$/u, '')
      .trim();
    if (next === text) break;
    text = next;
  }
  return text;
}

/** 从本机宿主数据目录的 figures/<id>/figure.json 只读构建形象包原装词表查询器（当前激活形象优先）。 */
export function createFigureVocabLookup(hostDataDir: string): FigureVocabLookup {
  const figuresDir = join(hostDataDir, 'figures');
  const configPath = join(dirname(hostDataDir), 'config.json');
  let cachedAt = 0;
  let lastSig = '';
  let table = new Map<string, FigureVocabEntry>();

  const ensureLoaded = () => {
    const now = Date.now();
    if (now - cachedAt < CACHE_TTL_MS && lastSig) return;
    cachedAt = now;
    const sig = `${safeMtime(figuresDir)}:${safeMtime(configPath)}`;
    if (sig === lastSig) return;
    lastSig = sig;
    const next = new Map<string, FigureVocabEntry>();
    try {
      if (!existsSync(figuresDir)) {
        table = next;
        return;
      }
      const activeId = readActiveFigureId(configPath);
      const dirs = readdirSync(figuresDir, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .map(d => d.name)
        .sort((a, b) => a.localeCompare(b));
      const ordered = activeId && dirs.includes(activeId)
        ? [activeId, ...dirs.filter(d => d !== activeId)]
        : dirs;
      for (const dir of ordered) {
        registerVocabFromFigure(next, join(figuresDir, dir, 'figure.json'));
      }
    } catch {
      // 无形象目录或读取异常时安全返回空表。
    }
    table = next;
  };

  return (rawTag: string): FigureVocabEntry | undefined => {
    const clean = rawTag.replace(/^[\s(（【\[]+|[\s)）】\]]+$/gu, '');
    if (!clean) return undefined;
    ensureLoaded();
    if (!table.size) return undefined;
    const direct = table.get(clean.toLowerCase());
    if (direct) return direct;
    const stripped = stripDecorators(clean);
    if (stripped && stripped !== clean) {
      const hit = table.get(stripped.toLowerCase());
      if (hit) return hit;
    }
    const base = stripped || clean;
    const prefixed = base.match(/^[微大快慢](.+)$/u);
    if (prefixed?.[1]) {
      const hit = table.get(prefixed[1].trim().toLowerCase());
      if (hit) {
        const keepModified = /^[\p{Script=Han}]{2,12}$/u.test(base);
        return keepModified ? { ...hit, zh: base } : hit;
      }
    }
    return undefined;
  };
}
