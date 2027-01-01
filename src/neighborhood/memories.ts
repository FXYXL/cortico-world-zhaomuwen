import { addDays, isValidDateKey } from '../life/schedule.ts';
import { readGalleryRecords } from '../studio/imggen-store.ts';
import { localParts } from '../time.ts';
import { participantVisitedInInterval } from './assets.ts';
import type {
  LocalNeighborhoodMeal, LocalNeighborhoodTrip, NeighborhoodMemoriesQuery, NeighborhoodMemoriesResult,
  NeighborMail, NeighborMemoryHighlight, NeighborMemoryRange, NeighborMemorySummary, PublicPetCard,
  SharedFridgeTransfer, SharedPlanAppointment,
} from './shared-types.ts';
import type { NeighborhoodStore } from './store.ts';

const MAX_READ_BYTES = 16 * 1024 * 1024;
const VALID_RANGES: readonly NeighborMemoryRange[] = ['30d', '90d', '365d', 'all'];

interface GroupPhotoIndexEntry {
  galleryId: string;
  roomId: string;
  peerIds: string[];
  peerNames?: Record<string, string>;
  at: number;
}

interface MemoriesSources {
  me: string;
  dataDir: string;
  store: NeighborhoodStore;
  bindings: PublicPetCard[];
  meals: LocalNeighborhoodMeal[];
  trips: LocalNeighborhoodTrip[];
  mails: NeighborMail[];
  tz?: string;
  now?: Date;
}

interface PeerAccumulator {
  peerId: string;
  displayName?: string;
  unbound: boolean;
  dayCounts: Map<string, number>;
  sharedMeals: number;
  sharedTrips: number;
  commonSpots: number;
  sentLetters: number;
  receivedLetters: number;
  completedPlans: number;
  fridgeTransfers: number;
  verifiedGroupPhotos: number;
  deletedGroupPhotos: number;
  firstEvidenceAt?: number;
  lastEvidenceAt?: number;
  highlights: NeighborMemoryHighlight[];
  seenHighlightKeys: Set<string>;
}

function dateOf(ts: number, tz: string) {
  return localParts(new Date(ts), tz).date;
}

function inRange(date: string, from?: string, to?: string) {
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

function mailPublicTitle(mail: NeighborMail) {
  if (mail.recipe) return `手抄菜谱 · ${mail.recipe.name}`;
  if (mail.title && mail.title.trim()) return mail.title.trim();
  if (mail.kind === 'gift') return '附带伴手礼的来信';
  return mail.kind === 'postcard' ? '一张明信片' : '一张小纸条';
}

function resolveBounds(query: NeighborhoodMemoriesQuery, tz: string, now: Date) {
  const hasExplicit = typeof query.from === 'string' || typeof query.to === 'string';
  if (hasExplicit) {
    const from = typeof query.from === 'string' && isValidDateKey(query.from) ? query.from : undefined;
    const to = typeof query.to === 'string' && isValidDateKey(query.to) ? query.to : undefined;
    return { from, to, range: undefined as NeighborMemoryRange | undefined };
  }
  if (query.range !== undefined) {
    if (!VALID_RANGES.includes(query.range)) throw new Error('无效的共同回忆时间范围');
    if (query.range === 'all') return { from: undefined, to: undefined, range: 'all' as NeighborMemoryRange };
    const today = localParts(now, tz).date;
    const from = addDays(today, 1 - parseInt(query.range, 10));
    return { from, to: today, range: query.range };
  }
  return { from: undefined, to: undefined, range: undefined as NeighborMemoryRange | undefined };
}

function fallbackPeerLabel(peerId: string) {
  const clean = peerId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || 'unknown';
  return `邻里伙伴 #${clean}`;
}

/**
 * 纯本机只读聚合邻里共同回忆档案。
 * 严格使用稳定 peerId / activityId / transferId / galleryId 去重与统计，支持单源损坏降级与实例时区范围计算，不虚构亲密分，也不写入或外发任何数据。
 */
export function buildNeighborhoodMemories(
  sources: MemoriesSources,
  query: NeighborhoodMemoriesQuery = {},
): NeighborhoodMemoriesResult {
  const tz = sources.tz ?? 'Asia/Shanghai';
  const now = sources.now ?? new Date();
  const { from, to, range } = resolveBounds(query, tz, now);
  const filterPeerId = typeof query.peerId === 'string' && query.peerId.trim() ? query.peerId.trim() : undefined;
  const me = sources.me;
  const local = sources.store.local;

  const missingSources: string[] = [];
  const boundMap = new Map(sources.bindings.map(b => [b.peerId, b.displayName]));
  const accs = new Map<string, PeerAccumulator>();

  const ensure = (peerId: string, candidateName?: string): PeerAccumulator | undefined => {
    if (!peerId || peerId === me) return undefined;
    if (filterPeerId && peerId !== filterPeerId) return undefined;
    const boundName = boundMap.get(peerId);
    let acc = accs.get(peerId);
    if (!acc) {
      acc = {
        peerId,
        displayName: boundName ?? (candidateName?.trim() || undefined),
        unbound: boundName === undefined,
        dayCounts: new Map(),
        sharedMeals: 0,
        sharedTrips: 0,
        commonSpots: 0,
        sentLetters: 0,
        receivedLetters: 0,
        completedPlans: 0,
        fridgeTransfers: 0,
        verifiedGroupPhotos: 0,
        deletedGroupPhotos: 0,
        highlights: [],
        seenHighlightKeys: new Set(),
      };
      accs.set(peerId, acc);
    } else if (acc.unbound && !acc.displayName && candidateName?.trim()) {
      acc.displayName = candidateName.trim();
    }
    return acc;
  };

  for (const b of sources.bindings) {
    ensure(b.peerId, b.displayName);
  }

  const recordEvidence = (
    acc: PeerAccumulator,
    at: number,
    date: string,
    highlight?: NeighborMemoryHighlight,
    countDay = true,
  ) => {
    if (acc.firstEvidenceAt === undefined || at < acc.firstEvidenceAt) acc.firstEvidenceAt = at;
    if (acc.lastEvidenceAt === undefined || at > acc.lastEvidenceAt) acc.lastEvidenceAt = at;
    if (countDay) {
      acc.dayCounts.set(date, (acc.dayCounts.get(date) ?? 0) + 1);
    }
    if (highlight) {
      const key = `${highlight.kind}:${highlight.sourceId}`;
      if (!acc.seenHighlightKeys.has(key)) {
        acc.seenHighlightKeys.add(key);
        acc.highlights.push(highlight);
      }
    }
  };

  // 按 (kind, activityId) 记录实际参与成员，供完成约定按人精准校验与去重（P2-11）。
  const mealArchiveParticipants = new Map<string, Set<string>>();
  const tripArchiveParticipants = new Map<string, Set<string>>();
  const countedActivityKeys = new Set<string>();

  // 1. 多宠食记（按 activityId 去重，统计共同参与场次）
  try {
    const seenMeals = new Set<string>();
    for (const meal of sources.meals ?? []) {
      const id = meal?.activityId || meal?.publicResult?.activityId;
      if (!id || seenMeals.has(id)) continue;
      seenMeals.add(id);
      const res = meal.publicResult;
      const participated = (res.participants ?? []).filter(p => p.status === 'joined' || p.status === 'left');
      const peerSet = new Set(participated.map(p => p.peerId));
      mealArchiveParticipants.set(id, peerSet);
      const at = res.finishedAt || meal.savedAt || res.createdAt;
      const date = dateOf(at, tz);
      if (!inRange(date, from, to) || !peerSet.has(me)) continue;
      const dishPreview = (res.dishes ?? []).map(d => d.name).slice(0, 3).join('、');
      for (const p of participated) {
        const acc = ensure(p.peerId, p.displayName);
        if (!acc) continue;
        acc.sharedMeals++;
        countedActivityKeys.add(`${p.peerId}:dining:${id}`);
        recordEvidence(acc, at, date, {
          kind: 'meal',
          sourceId: id,
          at,
          date,
          title: `一起聚餐 · ${res.title}`,
          subtitle: dishPreview ? `共参与菜品：${dishPreview}` : undefined,
        });
      }
    }
  } catch {
    missingSources.push('多宠食记');
  }

  // 2. 多宠同游（按 activityId 去重，并用 participantVisitedInInterval 精确求共同到访站点交集）
  try {
    const seenTrips = new Set<string>();
    for (const trip of sources.trips ?? []) {
      const id = trip?.activityId || trip?.publicResult?.activityId;
      if (!id || seenTrips.has(id)) continue;
      seenTrips.add(id);
      const res = trip.publicResult;
      const participated = (res.participants ?? []).filter(p => p.status === 'joined' || p.status === 'left');
      const peerSet = new Set(participated.map(p => p.peerId));
      tripArchiveParticipants.set(id, peerSet);
      const at = res.finishedAt || trip.savedAt || res.createdAt;
      const date = dateOf(at, tz);
      if (!inRange(date, from, to) || !peerSet.has(me)) continue;
      const mySpots = new Set(participantVisitedInInterval(res, me).map(s => s.spotName));
      for (const p of participated) {
        const acc = ensure(p.peerId, p.displayName);
        if (!acc) continue;
        const peerSpots = participantVisitedInInterval(res, p.peerId).map(s => s.spotName);
        const common = peerSpots.filter(spot => mySpots.has(spot));
        acc.sharedTrips++;
        acc.commonSpots += common.length;
        countedActivityKeys.add(`${p.peerId}:outing:${id}`);
        recordEvidence(acc, at, date, {
          kind: 'trip',
          sourceId: id,
          at,
          date,
          title: `同游「${res.place.name}」`,
          subtitle: common.length ? `共同走过 ${common.length} 处：${common.slice(0, 3).join('、')}` : '共同参与了这趟出行',
        });
      }
    }
  } catch {
    missingSources.push('多宠同游手账');
  }

  // 3. 红邮筒（按 id + direction 去重，不泄露私信正文）
  try {
    const seenMails = new Set<string>();
    for (const mail of sources.mails ?? []) {
      const key = `${mail?.direction}:${mail?.id}`;
      if (!mail?.id || seenMails.has(key)) continue;
      seenMails.add(key);
      const at = mail.createdAt;
      const date = dateOf(at, tz);
      if (!inRange(date, from, to)) continue;
      const peerId = mail.direction === 'out' ? mail.toPeerId : mail.fromPeerId;
      const peerName = mail.direction === 'out' ? mail.toName : mail.fromName;
      const acc = ensure(peerId, peerName);
      if (!acc) continue;
      if (mail.direction === 'out') acc.sentLetters++;
      else acc.receivedLetters++;
      const label = mailPublicTitle(mail);
      recordEvidence(acc, at, date, {
        kind: 'mail',
        sourceId: key,
        at,
        date,
        title: `${mail.direction === 'out' ? '寄出' : '收到'} · ${label}`,
        subtitle: mail.gift ? '附带小伴手礼' : mail.recipe ? '附带手抄私房菜谱' : undefined,
      });
    }
  } catch {
    missingSources.push('红邮筒记录');
  }

  // 4. 共同约定（只计 completed；若关联聚餐或同游归档存在，仅计实际到场成员并按人/类型/活动 ID 精准去重）
  try {
    const rawPlans = local.read<SharedPlanAppointment[]>('plans.json', [], MAX_READ_BYTES);
    if (!Array.isArray(rawPlans)) throw new Error('约定数据损坏');
    const seenPlans = new Set<string>();
    for (const plan of rawPlans) {
      if (!plan?.planId || seenPlans.has(plan.planId) || plan.status !== 'completed') continue;
      seenPlans.add(plan.planId);
      const at = plan.updatedAt || plan.createdAt;
      const date = isValidDateKey(plan.date) ? plan.date : dateOf(at, tz);
      if (!inRange(date, from, to)) continue;
      const accepted = (plan.members ?? []).filter(m => m.peerId === plan.proposerId || m.status === 'accepted');
      if (!accepted.some(m => m.peerId === me)) continue;

      const linkedId = plan.linkedActivityId;
      const actualAttendance = linkedId && plan.kind === 'dining'
        ? mealArchiveParticipants.get(linkedId)
        : linkedId && plan.kind === 'outing'
          ? tripArchiveParticipants.get(linkedId)
          : undefined;
      if (actualAttendance && !actualAttendance.has(me)) continue;

      for (const m of accepted) {
        // 关联了已归档聚餐或同游时，答应却未实际入席/入队的伙伴绝不虚记共同履约。
        if (actualAttendance && !actualAttendance.has(m.peerId)) continue;
        const acc = ensure(m.peerId, m.displayName);
        if (!acc) continue;
        acc.completedPlans++;
        const activityKey = linkedId && (plan.kind === 'dining' || plan.kind === 'outing')
          ? `${m.peerId}:${plan.kind}:${linkedId}` : '';
        const alreadyCountedForPeer = Boolean(activityKey && countedActivityKeys.has(activityKey));
        recordEvidence(
          acc,
          at,
          date,
          alreadyCountedForPeer ? undefined : {
            kind: 'plan',
            sourceId: plan.planId,
            at,
            date,
            title: `如约相见 · ${plan.title}`,
            subtitle: !actualAttendance && (plan.kind === 'dining' || plan.kind === 'outing') ? '缺少关联归档，按约定完成记录' : undefined,
          },
          !alreadyCountedForPeer,
        );
      }
    }
  } catch {
    missingSources.push('共同约定记录');
  }

  // 5. 共享冰箱（严格只计最终 received 且无人工复核挂起的成功互赠，单源异常降级）
  try {
    const ledger = local.read<{ transfers?: Array<SharedFridgeTransfer & { channelId?: string }> }>('fridge/ledger.json', {}, MAX_READ_BYTES);
    if (!ledger || typeof ledger !== 'object') throw new Error('冰箱账本损坏');
    const seenTransfers = new Set<string>();
    for (const tr of ledger.transfers ?? []) {
      if (!tr?.transferId || seenTransfers.has(tr.transferId)) continue;
      seenTransfers.add(tr.transferId);
      if (tr.status !== 'received' || tr.review) continue;
      const at = tr.updatedAt || tr.createdAt;
      const date = dateOf(at, tz);
      if (!inRange(date, from, to)) continue;
      const peerId = tr.ownerPeerId === me ? tr.takerPeerId : tr.takerPeerId === me ? tr.ownerPeerId : '';
      const acc = ensure(peerId);
      if (!acc) continue;
      acc.fridgeTransfers++;
      recordEvidence(acc, at, date, {
        kind: 'fridge',
        sourceId: tr.transferId,
        at,
        date,
        title: tr.ownerPeerId === me ? '从共享格分享了食材' : '从共享格领到了食材',
        subtitle: tr.ingredientName ? `${tr.ingredientName} × ${tr.quantity}` : `${tr.quantity} 份食材`,
      });
    }
  } catch {
    missingSources.push('共享冰箱账本');
  }

  // 6. 可验证同框合影（按 galleryId 去重，复用相册索引区分原图仍在与已删，单源异常降级）
  let galleryRecords: ReturnType<typeof readGalleryRecords> = [];
  let galleryReadable = true;
  try {
    galleryRecords = readGalleryRecords(sources.dataDir);
  } catch {
    galleryReadable = false;
    missingSources.push('本机相册索引');
  }
  const existingGalleryIds = new Set(galleryRecords.map(r => r.id));

  const indexedPhotoIds = new Set<string>();
  let evictedGroupPhotos = 0;
  try {
    const rawPhotoIndex = local.read<GroupPhotoIndexEntry[] | { entries?: GroupPhotoIndexEntry[]; evicted?: number }>(
      'group-photos.json', [], MAX_READ_BYTES,
    );
    const photoEntries = Array.isArray(rawPhotoIndex)
      ? rawPhotoIndex
      : Array.isArray(rawPhotoIndex?.entries) ? rawPhotoIndex.entries : [];
    evictedGroupPhotos = !Array.isArray(rawPhotoIndex) && typeof rawPhotoIndex?.evicted === 'number' && rawPhotoIndex.evicted > 0
      ? rawPhotoIndex.evicted : 0;

    for (const entry of photoEntries) {
      if (!entry?.galleryId || !Array.isArray(entry.peerIds)) continue;
      // 严格按 galleryId 去重，避免历史重复行虚增计数与热力。
      if (indexedPhotoIds.has(entry.galleryId)) continue;
      indexedPhotoIds.add(entry.galleryId);
      const at = entry.at;
      const date = dateOf(at, tz);
      if (!inRange(date, from, to)) continue;
      const stillExists = !galleryReadable || existingGalleryIds.has(entry.galleryId);
      for (const pid of new Set(entry.peerIds)) {
        const acc = ensure(pid, entry.peerNames?.[pid]);
        if (!acc) continue;
        if (stillExists) acc.verifiedGroupPhotos++;
        else acc.deletedGroupPhotos++;
        recordEvidence(acc, at, date, {
          kind: 'photo',
          sourceId: entry.galleryId,
          at,
          date,
          title: stillExists ? '拍下了一张邻里同框拍立得' : '曾拍下一张邻里同框拍立得（原图已删除）',
        });
      }
    }
  } catch {
    missingSources.push('合影参与者索引');
  }

  // 计算早期未记录稳定参与者编号的历史合影（若索引发生过 500 条淘汰，额外在说明中写明）。
  let unattributedGroupPhotos = 0;
  if (!filterPeerId && galleryReadable) {
    for (const r of galleryRecords) {
      if (r.profileName !== '邻里同框拍立得' || indexedPhotoIds.has(r.id)) continue;
      const at = typeof r.createdAt === 'number' && r.createdAt > 0 ? r.createdAt : Date.parse(r.date || '');
      if (!Number.isFinite(at)) continue;
      if (!inRange(dateOf(at, tz), from, to)) continue;
      unattributedGroupPhotos++;
    }
  }

  // 7. 如实说明数据留存边界与降级来源
  const reasons: string[] = [
    '食记与同游手账按本机留存策略保留最近 120 篇及珍藏记录，红邮筒收发各保留最近 100 封，合影参与者索引最多保留 500 条。',
    '共同约定按近 7 天窗口滚动保留；多宠食记统计为「共同参与」场次，同游共同角落按在队区间交集精确计算。',
  ];
  if (evictedGroupPhotos > 0) {
    reasons.push(`合影索引历史上曾超出 500 条上限并淘汰过 ${evictedGroupPhotos} 条较早记录，原图仍在相册中的旧照将不计入单人归属。`);
  }
  if (unattributedGroupPhotos > 0) {
    reasons.push(`另有 ${unattributedGroupPhotos} 张同框拍立得不在当前稳定编号索引中（早期拍摄或已超出 500 条索引留存），未按昵称猜测归属。`);
  }
  if (missingSources.length > 0) {
    reasons.push(`本次读取中以下来源损坏或超出大小上限，已自动降级略过：${missingSources.join('、')}。`);
  }

  const summaries: NeighborMemorySummary[] = [...accs.values()]
    .map((acc) => {
      const dailyCounts = [...acc.dayCounts.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([date, count]) => ({ date, count }));
      const highlights = acc.highlights
        .sort((a, b) => b.at - a.at)
        .slice(0, 16);
      return {
        peerId: acc.peerId,
        displayName: acc.displayName || fallbackPeerLabel(acc.peerId),
        ...(acc.unbound ? { unbound: true } : {}),
        activeDays: dailyCounts.length,
        dailyCounts,
        sharedMeals: acc.sharedMeals,
        sharedTrips: acc.sharedTrips,
        commonSpots: acc.commonSpots,
        sentLetters: acc.sentLetters,
        receivedLetters: acc.receivedLetters,
        completedPlans: acc.completedPlans,
        fridgeTransfers: acc.fridgeTransfers,
        verifiedGroupPhotos: acc.verifiedGroupPhotos,
        ...(acc.deletedGroupPhotos > 0 ? { deletedGroupPhotos: acc.deletedGroupPhotos } : {}),
        ...(acc.firstEvidenceAt !== undefined ? { firstEvidenceAt: acc.firstEvidenceAt } : {}),
        ...(acc.lastEvidenceAt !== undefined ? { lastEvidenceAt: acc.lastEvidenceAt } : {}),
        highlights,
        partial: true,
      };
    })
    .sort((a, b) => (b.lastEvidenceAt ?? 0) - (a.lastEvidenceAt ?? 0) || b.activeDays - a.activeDays);

  return {
    ...(range ? { range } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    summaries,
    unattributedGroupPhotos,
    ...(evictedGroupPhotos > 0 ? { evictedGroupPhotos } : {}),
    coverage: {
      partial: true,
      reasons,
      ...(missingSources.length ? { missingSources } : {}),
    },
  };
}
