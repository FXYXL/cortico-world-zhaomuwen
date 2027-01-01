/**
 * 内置衣柜与穿搭状态管理 + companion_wardrobe 工具实现。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeJsonAtomic } from '../store.ts';
import {
  addStudioEntryImage,
  findStudioEntry,
  isValidLibraryCategory,
  removeStudioEntry,
  resolveRecommendedOutfit,
  scanStudioLibrary,
  studioRootDir,
  upsertStudioEntry,
} from './library.ts';
import {
  STUDIO_CATEGORY_LABELS,
  type StudioLibraryCategory,
  type WardrobeHistoryItem,
  type WardrobeState,
} from './types.ts';

const WARDROBE_STATE_FILE = 'wardrobe-state.json';

function cleanStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

export function wardrobeStatePath(dataDir: string): string {
  return join(studioRootDir(dataDir), WARDROBE_STATE_FILE);
}

export function emptyWardrobeState(): WardrobeState {
  return {
    currentOutfit: '',
    changedAt: 0,
    changedBy: 'owner',
    history: [],
  };
}

export function readWardrobeState(dataDir: string): WardrobeState {
  const file = wardrobeStatePath(dataDir);
  if (!existsSync(file)) return emptyWardrobeState();
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<WardrobeState>;
    if (!raw || typeof raw !== 'object') return emptyWardrobeState();
    const history: WardrobeHistoryItem[] = Array.isArray(raw.history)
      ? raw.history
          .filter((h): h is WardrobeHistoryItem => Boolean(h && typeof h === 'object' && cleanStr(h.outfit, 60)))
          .slice(-24)
          .map((h) => ({
            at: Number(h.at) || 0,
            outfit: cleanStr(h.outfit, 60),
            by: h.by === 'companion' || h.by === 'schedule' ? h.by : 'owner',
            ...(cleanStr(h.note, 120) ? { note: cleanStr(h.note, 120) } : {}),
          }))
      : [];
    return {
      currentOutfit: cleanStr(raw.currentOutfit, 60),
      ...(cleanStr(raw.currentOutfitId, 60) ? { currentOutfitId: cleanStr(raw.currentOutfitId, 60) } : {}),
      ...(cleanStr(raw.activeCharacterId, 80) ? { activeCharacterId: cleanStr(raw.activeCharacterId, 80) } : {}),
      ...(cleanStr(raw.situation, 32) ? { situation: cleanStr(raw.situation, 32) } : {}),
      ...(cleanStr(raw.note, 140) ? { note: cleanStr(raw.note, 140) } : {}),
      changedAt: Number(raw.changedAt) || 0,
      changedBy: raw.changedBy === 'companion' || raw.changedBy === 'schedule' ? raw.changedBy : 'owner',
      ...(cleanStr(raw.syncedSegmentKey, 160) ? { syncedSegmentKey: cleanStr(raw.syncedSegmentKey, 160) } : {}),
      history,
    };
  } catch {
    return emptyWardrobeState();
  }
}

export function writeWardrobeState(dataDir: string, next: WardrobeState): WardrobeState {
  const normalized: WardrobeState = {
    currentOutfit: cleanStr(next.currentOutfit, 60),
    ...(cleanStr(next.currentOutfitId, 60) ? { currentOutfitId: cleanStr(next.currentOutfitId, 60) } : {}),
    ...(cleanStr(next.activeCharacterId, 80) ? { activeCharacterId: cleanStr(next.activeCharacterId, 80) } : {}),
    ...(cleanStr(next.situation, 32) ? { situation: cleanStr(next.situation, 32) } : {}),
    ...(cleanStr(next.note, 140) ? { note: cleanStr(next.note, 140) } : {}),
    changedAt: Number(next.changedAt) || Date.now(),
    changedBy: next.changedBy === 'companion' || next.changedBy === 'schedule' ? next.changedBy : 'owner',
    ...(cleanStr(next.syncedSegmentKey, 160) ? { syncedSegmentKey: cleanStr(next.syncedSegmentKey, 160) } : {}),
    history: (next.history ?? []).slice(-24),
  };
  writeJsonAtomic(wardrobeStatePath(dataDir), normalized);
  return normalized;
}

/** 换装：支持按衣柜正名/别名自动关联服饰条目，也可记一套临时穿搭。 */
export function wearOutfit(
  dataDir: string,
  input: {
    outfit: string;
    situation?: string;
    note?: string;
    by?: 'owner' | 'companion' | 'schedule';
    syncedSegmentKey?: string;
    nowMs?: number;
  },
): { state: WardrobeState; matchedId?: string; matchedName: string; inLibrary: boolean } {
  const rawOutfit = cleanStr(input.outfit, 60);
  if (!rawOutfit) {
    throw new Error('换装需要指定服饰名称');
  }
  const snap = scanStudioLibrary(dataDir);
  const found = findStudioEntry(snap, rawOutfit, 'outfits');
  const displayName = found ? found.name : rawOutfit;
  const cur = readWardrobeState(dataDir);
  const now = typeof input.nowMs === 'number' && Number.isFinite(input.nowMs) ? input.nowMs : Date.now();
  const by = input.by ?? 'companion';
  const note = cleanStr(input.note, 140);
  const situation = cleanStr(input.situation, 32);
  const syncedSegmentKey = cleanStr(input.syncedSegmentKey, 160) || cur.syncedSegmentKey;

  const history: WardrobeHistoryItem[] = [
    ...cur.history,
    { at: now, outfit: displayName, by, ...(note ? { note } : {}) },
  ].slice(-24);

  const saved = writeWardrobeState(dataDir, {
    currentOutfit: displayName,
    ...(found ? { currentOutfitId: found.id } : {}),
    ...(cur.activeCharacterId ? { activeCharacterId: cur.activeCharacterId } : {}),
    ...(situation ? { situation } : {}),
    ...(note ? { note } : {}),
    changedAt: now,
    changedBy: by,
    ...(syncedSegmentKey ? { syncedSegmentKey } : {}),
    history,
  });

  return {
    state: saved,
    matchedId: found?.id,
    matchedName: displayName,
    inLibrary: Boolean(found),
  };
}

/** 根据当前进行中的日程时段自动同步衣柜穿搭（仅匹配库内有效服饰，且尊重本时段内的手动/角色换装）。 */
export function syncWardrobeFromScheduleSegment(
  dataDir: string,
  input: {
    segmentKey: string;
    outfit?: string;
    situation?: string;
    segmentStartMs?: number;
    nowMs?: number;
  },
): {
  synced: boolean;
  reason: 'synced' | 'empty' | 'not_in_library' | 'already_synced' | 'manual_override' | 'same_outfit';
  state?: WardrobeState;
} {
  const segKey = cleanStr(input.segmentKey, 160);
  const rawOutfit = cleanStr(input.outfit, 60);
  if (!segKey || !rawOutfit) {
    return { synced: false, reason: 'empty' };
  }
  const cur = readWardrobeState(dataDir);
  if (cur.syncedSegmentKey === segKey) {
    return { synced: false, reason: 'already_synced', state: cur };
  }
  const snap = scanStudioLibrary(dataDir);
  const found = findStudioEntry(snap, rawOutfit, 'outfits');
  if (!found) {
    return { synced: false, reason: 'not_in_library', state: cur };
  }
  if (
    cur.changedBy !== 'schedule'
    && typeof input.segmentStartMs === 'number'
    && Number.isFinite(input.segmentStartMs)
    && cur.changedAt >= input.segmentStartMs
  ) {
    const marked = writeWardrobeState(dataDir, { ...cur, syncedSegmentKey: segKey });
    return { synced: false, reason: 'manual_override', state: marked };
  }
  if (cur.currentOutfit === found.name || (cur.currentOutfitId && cur.currentOutfitId === found.id)) {
    const marked = writeWardrobeState(dataDir, {
      ...cur,
      currentOutfit: found.name,
      currentOutfitId: found.id,
      syncedSegmentKey: segKey,
    });
    return { synced: false, reason: 'same_outfit', state: marked };
  }
  const res = wearOutfit(dataDir, {
    outfit: found.name,
    situation: cleanStr(input.situation, 32) || undefined,
    note: '随日程时段自动换装',
    by: 'schedule',
    syncedSegmentKey: segKey,
    nowMs: input.nowMs,
  });
  return { synced: true, reason: 'synced', state: res.state };
}

/** 设定当前默认主角色人设卡（供 2D 小房间与生图工坊自动跟随）。 */
export function setActiveCharacter(dataDir: string, characterId: string): WardrobeState {
  const id = cleanStr(characterId, 80);
  const cur = readWardrobeState(dataDir);
  if (!id) {
    return writeWardrobeState(dataDir, { ...cur, activeCharacterId: undefined });
  }
  const snap = scanStudioLibrary(dataDir);
  const hit = snap.byCategory.characters.find((c) => c.id === id || c.name === id);
  if (!hit) {
    throw new Error(`未找到对应人物人设卡：${id}`);
  }
  return writeWardrobeState(dataDir, { ...cur, activeCharacterId: hit.id });
}

/** 构造给环境提示词的极简穿搭摘要（不开内置衣柜时不调用；绝不常驻平铺整份衣柜清单）。 */
export function buildWardrobeEnvLine(dataDir: string): string {
  const snap = scanStudioLibrary(dataDir);
  const state = readWardrobeState(dataDir);
  const outfitCount = snap.byCategory.outfits.length;
  const charCount = snap.byCategory.characters.length;
  const parts: string[] = [];
  if (state.currentOutfit) {
    parts.push(`此刻穿着「${state.currentOutfit}」${state.situation ? `（${state.situation}）` : ''}`);
  }
  parts.push(`共 ${outfitCount} 套服装、${charCount} 张人物卡`);
  return `衣柜：${parts.join('；')}（查/换装用 companion_wardrobe）。`;
}

export interface WardrobeListOptions {
  includeTags?: boolean;
  includeSeasonsOccasions?: boolean;
  includeDesc?: boolean;
  limit?: number;
}

/** companion_wardrobe 工具分发器。 */
export function handleWardrobeTool(
  dataDir: string,
  args: Record<string, unknown>,
  listOpts: WardrobeListOptions = {},
): string {
  const action = cleanStr(args.action, 20) || 'status';
  const category: StudioLibraryCategory = isValidLibraryCategory(args.category) ? args.category : 'outfits';
  const snap = scanStudioLibrary(dataDir);

  const includeTags = listOpts.includeTags !== false;
  const includeSeasonsOccasions = listOpts.includeSeasonsOccasions !== false;
  const includeDesc = listOpts.includeDesc === true;
  const defaultLimit = Math.max(5, Math.min(50, Math.round(Number(listOpts.limit ?? 20)) || 20));

  if (action === 'status') {
    const st = readWardrobeState(dataDir);
    const rec = resolveRecommendedOutfit(snap, {
      character: cleanStr(args.character, 48) || undefined,
      situation: cleanStr(args.situation, 32) || undefined,
      scene: cleanStr(args.scene, 48) || undefined,
    });
    const lines: string[] = [];
    lines.push(
      st.currentOutfit
        ? `当前穿着：${st.currentOutfit}${st.situation ? `（情境：${st.situation}）` : ''}${st.note ? ` · ${st.note}` : ''}`
        : '当前穿着：暂未设定。',
    );
    if (rec && rec !== st.currentOutfit) {
      lines.push(`按当前情境/人设推荐搭配：${rec}`);
    }
    const outfits = snap.byCategory.outfits;
    if (outfits.length > 0) {
      const preview = outfits.slice(0, 12).map((o) => {
        const tagPart = includeTags && o.tags.length > 0 ? `(${o.tags.slice(0, 3).join('/')})` : '';
        return `${o.name}${tagPart}`;
      });
      lines.push(
        `衣柜服装（共 ${outfits.length} 套${outfits.length > 12 ? '，仅列前 12 套，可按 season/tag/q 调 list 筛选' : ''}）：${preview.join('、')}`,
      );
    } else {
      lines.push('衣柜里还没有收录服装，可用 action="add" 收录或请主人在工坊面板添加。');
    }
    const chars = snap.byCategory.characters;
    if (chars.length > 0) {
      const charLabels = chars.slice(0, 8).map((c) => (
        c.memberCharacters?.length ? `${c.name}[多人:${c.memberCharacters.join('+')}]` : c.name
      ));
      lines.push(`人物人设卡（共 ${chars.length} 张）：${charLabels.join('、')}`);
    }
    return lines.join('\n');
  }

  if (action === 'list') {
    const seasonFilter = cleanStr(args.season, 16);
    const tagFilter = cleanStr(args.tag, 24);
    const queryFilter = cleanStr(args.q, 32).toLowerCase();
    const withDesc = typeof args.withDesc === 'boolean' ? args.withDesc : includeDesc;
    const rawLimit = Number(args.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.max(1, Math.min(defaultLimit, Math.round(rawLimit)))
      : defaultLimit;

    let items = snap.byCategory[category];
    if (seasonFilter) {
      items = items.filter((it) => it.seasons.some((s) => s.includes(seasonFilter)));
    }
    if (tagFilter) {
      items = items.filter(
        (it) => it.tags.some((t) => t.includes(tagFilter)) || it.occasions.some((o) => o.includes(tagFilter)),
      );
    }
    if (queryFilter) {
      items = items.filter((it) => {
        const hay = [it.name, ...it.aliases, ...it.tags, ...it.occasions, it.desc].join(' ').toLowerCase();
        return hay.includes(queryFilter);
      });
    }
    const label = STUDIO_CATEGORY_LABELS[category];
    if (items.length === 0) {
      return `${label}暂无符合条件的条目。`;
    }
    const shown = items.slice(0, limit);
    const header = items.length > shown.length
      ? `【${label} · 共 ${items.length} 项，本次显示前 ${shown.length} 项（可带 q/season/tag 筛选，查单条详情用 action="get"）】`
      : `【${label} · 共 ${items.length} 项（查单条详情用 action="get"）】`;
    const lines = [header];
    for (const it of shown) {
      const meta: string[] = [];
      if (includeSeasonsOccasions) {
        if (it.seasons.length) meta.push(`季节:${it.seasons.join('/')}`);
        if (it.occasions.length) meta.push(`场合:${it.occasions.join('/')}`);
      }
      if (includeTags && it.tags.length) {
        meta.push(`标签:${it.tags.slice(0, 6).join('/')}`);
      }
      if (it.memberCharacters?.length) meta.push(`多人串:${it.memberCharacters.join('+')}`);
      if (it.defaultOutfit) meta.push(`默认穿搭:${it.defaultOutfit}`);
      const descPart = withDesc && it.desc ? ` — ${it.desc.slice(0, 60)}${it.desc.length > 60 ? '…' : ''}` : '';
      lines.push(`- ${it.name}${meta.length ? `（${meta.join(' · ')}）` : ''}${descPart}`);
    }
    return lines.join('\n');
  }

  if (action === 'get') {
    const query = cleanStr(args.name ?? args.outfit, 60);
    if (!query) return '查询详情需要提供 name（条目名或别名）。';
    const hit = findStudioEntry(snap, query, isValidLibraryCategory(args.category) ? args.category : null);
    if (!hit) return `未在素材库中找到「${query}」，可先用 action="list" 查看正名。`;
    const lines = [
      `【${STUDIO_CATEGORY_LABELS[hit.category]}】${hit.name}（id: ${hit.id}）`,
      hit.aliases.length ? `别名：${hit.aliases.join('、')}` : '',
      hit.seasons.length ? `季节：${hit.seasons.join('、')}` : '',
      hit.occasions.length ? `场合：${hit.occasions.join('、')}` : '',
      hit.tags.length ? `标签：${hit.tags.join('、')}` : '',
      hit.desc ? `外观/款式描述：${hit.desc}` : '',
      hit.expressions ? `神态特点：${hit.expressions}` : '',
      hit.persona ? `人设备注：${hit.persona}` : '',
      hit.memberCharacters?.length ? `多人串成员：${hit.memberCharacters.join('、')}` : '',
      hit.defaultOutfit ? `默认服饰：${hit.defaultOutfit}` : '',
      Object.keys(hit.outfitByContext).length
        ? `情境穿搭：${Object.entries(hit.outfitByContext).map(([k, v]) => `${k}→${v}`).join('、')}`
        : '',
      `参考图：${hit.images.length ? `${hit.images.length} 张（封面：${hit.cover || hit.images[0]}）` : '暂无'}`,
    ].filter(Boolean);
    return lines.join('\n');
  }

  if (action === 'wear') {
    const outfit = cleanStr(args.outfit ?? args.name, 60);
    if (!outfit) return '换装需要提供 outfit（服饰名称）。';
    const res = wearOutfit(dataDir, {
      outfit,
      situation: cleanStr(args.situation, 32) || undefined,
      note: cleanStr(args.note, 140) || undefined,
      by: 'companion',
    });
    return res.inLibrary
      ? `已换上衣柜里的「${res.matchedName}」，后续日程与生图都会自动沿用这套穿搭。`
      : `已记录此刻穿着「${res.matchedName}」（衣柜里尚未建档，如需长期保存并配参考图可用 action="add" 收录）。`;
  }

  if (action === 'add' || action === 'update') {
    const name = cleanStr(args.name ?? args.outfit, 48);
    if (!name) return `${action === 'add' ? '新增' : '更新'}条目需要提供 name。`;
    const existing = findStudioEntry(snap, name, category);
    if (action === 'update' && !existing) {
      return `在${STUDIO_CATEGORY_LABELS[category]}中未找到「${name}」，无法更新；如需新建请用 action="add"。`;
    }
    const saved = upsertStudioEntry(
      dataDir,
      {
        category,
        id: existing?.id,
        name: existing ? existing.name : name,
        aliases: args.aliases as string[] | string | undefined,
        tags: args.tags as string[] | string | undefined,
        seasons: args.seasons as string[] | string | undefined,
        occasions: args.occasions as string[] | string | undefined,
        desc: typeof args.description === 'string' ? args.description : typeof args.desc === 'string' ? args.desc : undefined,
        persona: typeof args.persona === 'string' ? args.persona : undefined,
        expressions: typeof args.expressions === 'string' ? args.expressions : undefined,
        defaultOutfit: typeof args.defaultOutfit === 'string' ? args.defaultOutfit : undefined,
        outfitByContext: args.outfitByContext as Record<string, string> | string | undefined,
      },
      'merge',
    );
    let imgNote = '';
    const filePath = cleanStr(args.file, 260);
    if (filePath) {
      try {
        const added = addStudioEntryImage(dataDir, category, saved.id, { filePath, setAsCover: saved.images.length === 0 });
        imgNote = `，并已收录参考图 ${added.filename}`;
      } catch (err) {
        imgNote = `（参考图导入未成功：${err instanceof Error ? err.message : String(err)}）`;
      }
    }
    return `已${existing ? '更新' : '收录'}${STUDIO_CATEGORY_LABELS[category]}「${saved.name}」${imgNote}。`;
  }

  if (action === 'remove') {
    const name = cleanStr(args.name ?? args.outfit, 60);
    if (!name) return '移除条目需要提供 name。';
    const hit = findStudioEntry(snap, name, category);
    if (!hit) return `在${STUDIO_CATEGORY_LABELS[category]}中未找到「${name}」。`;
    removeStudioEntry(dataDir, category, hit.id);
    return `已将「${hit.name}」移入素材库回收站（.trash），不会永久丢失。`;
  }

  return `不支持的操作 action="${action}"，可选：status / list / get / wear / add / update / remove。`;
}
