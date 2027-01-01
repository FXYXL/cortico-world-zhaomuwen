import type { NeighborMemorySummary } from '../neighborhood/shared-types.ts';
import type { YearBookInviteConfig, YearBookOverview } from './bond-types.ts';

export const DEFAULT_YEARBOOK_INVITE_CONFIG: Required<YearBookInviteConfig> = {
  intro: '主人邀你一起封存这段时光，请用第一人称、面向「你」，写一封给明年的我们的年度回信。',
  guidance: '沿着时间慢慢回想。先用 companion_recall(action="browse", kind="episode", sort="importance", from="起始日", to="结束日") 找出重要经历，看看自己当时的感受。再用 companion_journal(action="read", from="起始日", to="结束日", order="oldest") 翻翻早期手记。用 companion_milestone(action="list", from="起始日", to="结束日") 找到卡片，再用 companion_milestone(action="read", id="卡片编号") 读完彼此的寄语。想起某顿饭或某次散步，也可以查 companion_dining(action="diary") 或 companion_outing(action="journal")。挑几件真正打动你的事，按时间写给我吧。',
  closing: '',
  includeStats: true,
  includeOuting: true,
  includeDining: true,
  includeMilestones: true,
  includeOwnerNote: true,
  includeNeighborhood: false,
};

function cleanBlock(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen);
}

/** 归一化年度回信邀请配置，供存储、预览与实际推送三端同源使用。 */
export function normalizeYearBookInviteConfig(raw?: YearBookInviteConfig | null): Required<YearBookInviteConfig> {
  const src = raw && typeof raw === 'object' ? raw : {};
  const intro = cleanBlock(src.intro, DEFAULT_YEARBOOK_INVITE_CONFIG.intro, 2000);
  return {
    intro: intro || DEFAULT_YEARBOOK_INVITE_CONFIG.intro,
    guidance: typeof src.guidance === 'string' ? src.guidance.trim().slice(0, 4000) : DEFAULT_YEARBOOK_INVITE_CONFIG.guidance,
    closing: typeof src.closing === 'string' ? src.closing.trim().slice(0, 2000) : DEFAULT_YEARBOOK_INVITE_CONFIG.closing,
    includeStats: typeof src.includeStats === 'boolean' ? src.includeStats : DEFAULT_YEARBOOK_INVITE_CONFIG.includeStats,
    includeOuting: typeof src.includeOuting === 'boolean' ? src.includeOuting : DEFAULT_YEARBOOK_INVITE_CONFIG.includeOuting,
    includeDining: typeof src.includeDining === 'boolean' ? src.includeDining : DEFAULT_YEARBOOK_INVITE_CONFIG.includeDining,
    includeMilestones: typeof src.includeMilestones === 'boolean' ? src.includeMilestones : DEFAULT_YEARBOOK_INVITE_CONFIG.includeMilestones,
    includeOwnerNote: typeof src.includeOwnerNote === 'boolean' ? src.includeOwnerNote : DEFAULT_YEARBOOK_INVITE_CONFIG.includeOwnerNote,
    includeNeighborhood: typeof src.includeNeighborhood === 'boolean' ? src.includeNeighborhood : DEFAULT_YEARBOOK_INVITE_CONFIG.includeNeighborhood,
  };
}

/** 同名伙伴自动补 #peerId6 消歧，严格只基于稳定 peerId 汇总，绝不含私信原文。 */
export function formatNeighborMemoryBrief(summaries: NeighborMemorySummary[]): string[] {
  const active = summaries.filter(s => s.activeDays > 0 || s.sharedMeals > 0 || s.sharedTrips > 0
    || s.sentLetters + s.receivedLetters > 0 || s.verifiedGroupPhotos > 0 || s.fridgeTransfers > 0);
  if (!active.length) return [];
  const nameCounts = new Map<string, number>();
  for (const s of active) nameCounts.set(s.displayName, (nameCounts.get(s.displayName) ?? 0) + 1);
  return active.map(s => {
    const label = (nameCounts.get(s.displayName) ?? 0) > 1
      ? `${s.displayName}#${s.peerId.slice(0, 6)}`
      : s.displayName;
    const parts: string[] = [];
    if (s.activeDays > 0) parts.push(`共同活跃 ${s.activeDays} 天`);
    if (s.sharedMeals > 0) parts.push(`聚餐 ${s.sharedMeals} 顿`);
    if (s.sharedTrips > 0) parts.push(s.commonSpots > 0 ? `同游 ${s.sharedTrips} 次（${s.commonSpots} 处角落）` : `同游 ${s.sharedTrips} 次`);
    const letters = s.sentLetters + s.receivedLetters;
    if (letters > 0) parts.push(`通信 ${letters} 封`);
    if (s.fridgeTransfers > 0) parts.push(`互赠食材 ${s.fridgeTransfers} 次`);
    if (s.verifiedGroupPhotos > 0) parts.push(`留存合影 ${s.verifiedGroupPhotos} 张`);
    const topHighlights = s.highlights.slice(0, 3).map(h => `${h.date} ${h.title}`);
    const tail = topHighlights.length ? `；高光：${topHighlights.join(' / ')}` : '';
    return `${label}${s.unbound ? '（已解绑）' : ''}：${parts.join('、')}${tail}`;
  });
}

export interface BuildYearBookInviteInput {
  book: YearBookOverview;
  cardId: string;
  prompt?: string;
  config?: YearBookInviteConfig;
  ownerNote?: string;
  selectedMilestoneIds?: string[];
  neighborhoodEnabled?: boolean;
  neighborhoodSummaries?: NeighborMemorySummary[];
}

/** 构造发给本宠的年度回信邀请完整正文（前后端完全同源，保证预览与真实发送一字不差）。 */
export function buildYearBookInviteText(input: BuildYearBookInviteInput): string {
  const { book, cardId } = input;
  const cfg = normalizeYearBookInviteConfig(input.config ?? book.inviteConfig);
  const topPlaceStr = book.outing.topPlaces.slice(0, 3).map(p => p.name).join('、');
  const topDishStr = book.dining.topDishes.slice(0, 3).map(d => d.name).join('、');

  const milestoneList = input.selectedMilestoneIds
    ? (() => {
      const set = new Set(input.selectedMilestoneIds);
      return book.allMilestones.filter(m => set.has(m.id));
    })()
    : book.highlights.milestones;

  const milestoneIndex = milestoneList
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 8)
    .map(m => `${m.date} · ${m.title}`);

  const ownerNote = (input.ownerNote !== undefined ? input.ownerNote : book.ownerNote).trim();
  const promptText = typeof input.prompt === 'string' ? input.prompt.trim().slice(0, 2000) : '';
  const allowNeighborhood = input.neighborhoodEnabled === true && cfg.includeNeighborhood;
  const neighborLines = allowNeighborhood && input.neighborhoodSummaries?.length
    ? formatNeighborMemoryBrief(input.neighborhoodSummaries)
    : [];

  return [
    `【时光年鉴 · ${book.from} 至 ${book.to}】${cfg.intro}`,
    cfg.includeStats
      ? `这段时光坐标：相伴 ${book.stats.daysTogether} 天（活跃 ${book.stats.activeDays} 天），记下 ${book.stats.memoryCount} 条记忆、${book.stats.journalCount} 篇手记、${book.stats.milestoneCount} 张纪念卡。`
      : '',
    cfg.includeOuting && book.outing.total > 0
      ? `一起走过 ${book.outing.total} 趟漫游（同游 ${book.outing.together} 趟${topPlaceStr ? `，常去 ${topPlaceStr}` : ''}）；`
      : '',
    cfg.includeDining && book.dining.total > 0
      ? `开饭 ${book.dining.total} 顿（共餐 ${book.dining.together} 顿、下厨 ${book.dining.cooked} 顿${topDishStr ? `，常吃 ${topDishStr}` : ''}，灵魂风味：${book.dining.soulFlavor}）。`
      : '',
    cfg.includeMilestones && milestoneIndex.length > 0
      ? `本期挑出的年度线索：\n${milestoneIndex.map(s => '- ' + s).join('\n')}`
      : '',
    neighborLines.length > 0
      ? `同期朝暮邻里共同回忆摘要（不含私信原文）：\n${neighborLines.map(s => '- ' + s).join('\n')}`
      : '',
    cfg.includeOwnerNote && ownerNote ? '主人寄语：' + ownerNote : '',
    promptText ? '主人想和你聊的引子：' + promptText : '',
    cfg.guidance === DEFAULT_YEARBOOK_INVITE_CONFIG.guidance
      ? cfg.guidance.replaceAll('起始日', book.from).replaceAll('结束日', book.to)
      : cfg.guidance,
    cfg.closing ? '补充叮嘱：' + cfg.closing : '',
    `写好后请调用 companion_milestone，action="update"，id="${cardId}"，在 companionNote 中写下给两人一起看的回信，可附 companionMood。`,
  ].filter(Boolean).join('\n');
}
