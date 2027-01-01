import { formatClockMinutes, isValidDateKey, parseClockMinutes } from '../life/schedule.ts';
import type { SharedPlanAppointment, SharedPlanRsvpStatus, PublicMessage, TurnGrant, PublicPetCard, GuestSpriteRef, LoungeRoomState, CoGuestCard, CoVisitEmote, CoVisitRoster, VisitEmoteKind, PublicRecipeCard } from './shared-types.ts';
import { plain, publicName } from './public-text.ts';
export { plain } from './public-text.ts';
import { uuid } from './store.ts';
import { ingredientsById } from '../dining/ingredients.ts';
import type { SharedFridgeOffer, SharedFridgeTransfer, SharedWarmMeal } from './shared-types.ts';
import {
  MAX_LOUNGE_HOP, MAX_MEDIA_BYTES, type PublicImageAttachment, PUBLIC_MOODS, type PublicSpeechSegment, type LoungeRoundTrace,
  OUTING_ACTIONS, PUBLIC_OUTING_THEMES, type PublicOutingPlace, type SharedOutingActionRecord,
  type SharedOutingInvite, type SharedOutingSession, type SharedTripResult,
  DINING_PHASES, SHARED_DINING_MODES, diningPhaseIndex, NEIGHBOR_GIFT_CATALOG, type NeighborMail, type SharedDiningDish,
  type SharedDiningInvite, type SharedDiningSession, type SharedMealResult, type NeighborhoodMethods, VISIT_EMOTES,
} from './shared-types.ts';

export interface NeighborhoodCapabilities {
  activityFarewell?: 1;
  coVisit?: 1;
  scopedRoomInvite?: 1;
  recipeMail?: 1;
}

export type CoVisitFrame =
  | { op: 'roster'; roster: CoVisitRoster }
  | { op: 'emote_request'; visitId: string; rosterRevision: number; targetRef: string; kind: VisitEmoteKind; requestId: string }
  | { op: 'emote_delivery'; event: CoVisitEmote }
  | { op: 'emote_ack'; requestId: string; ok: boolean; reason?: string }
  | { op: 'clear'; visitId: string; revision: number };

const VALID_SEAT_IDS = ['guest-1', 'guest-2', 'guest-3'] as const;

/** 对同屋互见实时控制帧做严格白名单投影，阻止携带第三方真实 peerId、贴纸路径或额外私有字段。 */
export function coVisitFrame(raw: unknown): CoVisitFrame {
  if (!raw || typeof raw !== 'object') throw new Error('无效的同屋控制帧');
  const f = raw as Record<string, unknown>;
  if (f.op === 'roster') {
    const r = f.roster as Record<string, unknown> | undefined;
    if (!r || typeof r !== 'object' || !Array.isArray(r.guests) || r.guests.length > 8) {
      throw new Error('无效的同屋名单');
    }
    const seen = new Set<string>();
    const guests: CoGuestCard[] = r.guests.map((item) => {
      if (!item || typeof item !== 'object') throw new Error('无效的同屋身份卡');
      const g = item as Record<string, unknown>;
      const guestRef = uuid(g.guestRef as string);
      if (seen.has(guestRef)) throw new Error('重复的同屋临时标识');
      seen.add(guestRef);
      if (g.preset !== 'cat' && g.preset !== 'whale') throw new Error('无效的同屋预设形象');
      if (typeof g.seatId !== 'string' || !VALID_SEAT_IDS.includes(g.seatId as typeof VALID_SEAT_IDS[number])) {
        throw new Error('无效的同屋座位');
      }
      return {
        guestRef,
        displayName: plain(g.displayName, 32),
        preset: g.preset,
        seatId: g.seatId,
      };
    });
    return {
      op: 'roster',
      roster: {
        visitId: uuid(r.visitId as string),
        hostBootId: uuid(r.hostBootId as string),
        revision: positive(r.revision as number),
        expiresAt: num(r.expiresAt as number),
        guests,
      },
    };
  }
  if (f.op === 'emote_request') {
    if (typeof f.kind !== 'string' || !VISIT_EMOTES.includes(f.kind as VisitEmoteKind)) {
      throw new Error('无效的同屋轻互动');
    }
    return {
      op: 'emote_request',
      visitId: uuid(f.visitId as string),
      rosterRevision: positive(f.rosterRevision as number),
      targetRef: uuid(f.targetRef as string),
      kind: f.kind as VisitEmoteKind,
      requestId: uuid(f.requestId as string),
    };
  }
  if (f.op === 'emote_delivery') {
    const e = f.event as Record<string, unknown> | undefined;
    if (!e || typeof e !== 'object' || typeof e.kind !== 'string' || !VISIT_EMOTES.includes(e.kind as VisitEmoteKind)) {
      throw new Error('无效的同屋轻互动送达帧');
    }
    return {
      op: 'emote_delivery',
      event: {
        eventId: uuid(e.eventId as string),
        visitId: uuid(e.visitId as string),
        rosterRevision: positive(e.rosterRevision as number),
        fromRef: uuid(e.fromRef as string),
        toRef: uuid(e.toRef as string),
        fromName: plain(e.fromName, 32),
        kind: e.kind as VisitEmoteKind,
        at: num(e.at as number),
        expiresAt: num(e.expiresAt as number),
      },
    };
  }
  if (f.op === 'emote_ack') {
    if (typeof f.ok !== 'boolean') throw new Error('无效的同屋轻互动回执');
    return { op: 'emote_ack', requestId: uuid(f.requestId), ok: f.ok,
      ...(typeof f.reason === 'string' && { reason: plain(f.reason, 40) }) };
  }
  if (f.op === 'clear') {
    return {
      op: 'clear',
      visitId: uuid(f.visitId as string),
      revision: positive(f.revision as number),
    };
  }
  throw new Error('不支持的同屋控制帧');
}

export type MailContent = Pick<NeighborMail, 'id' | 'kind' | 'title' | 'body' | 'paper' | 'seal' | 'gift' | 'recipe' | 'createdAt' | 'replyTo'>;
export type MailEvent =
  | { kind: 'mail.deliver'; mail: MailContent }
  | { kind: 'mail.receipt'; mailId: string; read: boolean; recipeAccepted?: boolean };

export function visitNote(note: unknown) {
  return note === undefined ? {} : { note: plain(note, 200) };
}

export type VisitGesture = { visitId: string; kind: VisitEmoteKind; note?: string };

export function visitGesture(input: VisitGesture): VisitGesture {
  if (!VISIT_EMOTES.includes(input.kind)) throw new Error('无效的串门贴标');
  return { visitId: uuid(input.visitId), kind: input.kind, ...visitNote(input.note) };
}

export type VisitEvent = { kind: 'visit'; visitId: string } & (
  | { op: 'knock'; expiresAt: number }
  | { op: 'invite'; hostRoomId: string; roomName: string; roomBrief?: string; expiresAt: number; note?: string }
  | { op: 'accept'; displayName: string; sprite: GuestSpriteRef; groupPhoto?: boolean }
  | { op: 'photo'; groupPhoto: boolean }
  | { op: 'seated'; roomBrief?: string; untilAt?: number }
  | { op: 'extend'; addMinutes: number; untilAt: number; requestId?: string; autonomous?: boolean }
  | { op: 'extend_ack'; requestId: string; accepted: boolean }
  | { op: 'leave'; note?: string }
  | { op: 'decline' | 'hideSprite' }
);

type OfferRow = Pick<SharedFridgeOffer, 'offerId' | 'ingredientId' | 'quantity' | 'initialQuantity' | 'revision' | 'note' | 'createdAt' | 'updatedAt'>;
type Take = Pick<SharedFridgeTransfer, 'transferId' | 'offerId' | 'ingredientId' | 'quantity' | 'expectedRevision'>;
type Meal = Pick<SharedWarmMeal, 'shareId' | 'dishName' | 'note' | 'createdAt' | 'expiresAt'>;
export type FridgeEvent =
  | { kind: 'fridge.sync'; enabled: boolean; reply: boolean; offers: OfferRow[] }
  | ({ kind: 'fridge.take.request' | 'fridge.take.commit' | 'fridge.take.ack' | 'fridge.take.cancelled' } & Take)
  | { kind: 'fridge.meal'; meal: Meal };

export const activityReceipts = ['sent', 'pending', 'cooldown', 'recorded', 'rejected'] as const;
export type ActivityReceipt = typeof activityReceipts[number];
type ActivityRequest = { silent?: boolean; chat?: boolean; requestId?: string; manualConfirm?: boolean };
type ActivityFarewell = { op: 'farewell'; activityId: string; farewell: string };

export function activityFarewell(value: string) {
  return plain(Array.from(plain(value, 500).replace(/\s+/g, ' ')).slice(0, 300).join(''), 300);
}

function activityRequest(e: ActivityRequest) {
  return {
    ...(e.silent === true && { silent: true }),
    ...(typeof e.chat === 'boolean' && { chat: e.chat }),
    ...(e.manualConfirm === true && { manualConfirm: true }),
    ...(e.requestId !== undefined && { requestId: uuid(e.requestId) }),
  };
}

export type DiningEvent = { kind: 'dining' } & (
  | ActivityFarewell
  | { op: 'permission'; enabled: boolean; manualConfirm?: boolean }
  | { op: 'invite'; invite: SharedDiningInvite }
  | { op: 'accept'; activityId: string; lounge?: boolean; manualConfirm?: boolean }
  | { op: 'decline' | 'leave' | 'close' | 'stale' | 'result_ack'; activityId: string }
  | ({ op: 'add_dish' } & ActivityRequest & NeighborhoodMethods['neighborhood_dining_add_dish'][0])
  | ({ op: 'action'; actorName?: string } & ActivityRequest & NeighborhoodMethods['neighborhood_dining_action'][0])
  | { op: 'state'; silent?: boolean; session: SharedDiningSession }
  | { op: 'result'; result: SharedMealResult }
);

export type OutingEvent = { kind: 'outing' } & (
  | ActivityFarewell
  | { op: 'invite'; invite: SharedOutingInvite }
  | { op: 'accept'; activityId: string; lounge?: boolean; manualConfirm?: boolean }
  | { op: 'decline' | 'leave' | 'close' | 'stale' | 'result_ack'; activityId: string }
  | ({ op: 'add_moment' } & NeighborhoodMethods['neighborhood_outing_add_moment'][0])
  | ({ op: 'action'; actorName?: string } & ActivityRequest & NeighborhoodMethods['neighborhood_outing_action'][0])
  | { op: 'state'; silent?: boolean; session: SharedOutingSession }
  | { op: 'result'; result: SharedTripResult }
);

export type PlanEvent =
  | { kind: 'plan'; op: 'propose'; plan: SharedPlanAppointment }
  | {
    kind: 'plan'; op: 'rsvp'; planId: string; peerId: string; status: Exclude<SharedPlanRsvpStatus, 'invited'>;
    scheduleRevision?: number; proposedDate?: string; proposedStartHm?: string; proposedEndHm?: string; note?: string; updatedAt: number;
  }
  | {
    kind: 'plan'; op: 'reschedule'; planId: string; date: string; startHm: string; endHm: string;
    detail?: string; scheduleRevision?: number; updatedAt: number;
  }
  | {
    kind: 'plan'; op: 'status'; planId: string; status: 'active' | 'completed' | 'missed';
    linkedActivityId?: string; updatedAt: number;
  }
  | { kind: 'plan'; op: 'cancel'; planId: string; updatedAt: number; force?: boolean };

export type WireEvent =
  | PlanEvent
  | { kind: 'original_request'; requestId: string; mediaId: string }
  | { kind: 'original_response'; requestId: string; mediaId: string; digest?: string }
  | { kind: 'activity_control'; activity: 'outing' | 'dining'; activityId: string; op: 'owner_join' | 'pulse' | 'ask_finish'; text?: string; requestId: string }
  | { kind: 'activity_receipt'; requestId: string; result: ActivityReceipt; revision?: number }
  | OutingEvent
  | DiningEvent
  | FridgeEvent
  | MailEvent
  | VisitEvent
  | { kind: 'profile'; displayName: string }
  | { kind: 'room_rename'; roomId: string; name: string }
  | { kind: 'room_invite'; roomId: string; expiresAt: number; inviteToken?: string }
  | { kind: 'topic_request'; roomId: string; audiencePeerIds?: string[]; text: string; images?: PublicImageAttachment[]; requestId: string; expiresAt: number }
  | { kind: 'owner_request'; roomId: string; text: string; images?: PublicImageAttachment[]; ownerName?: string; activityRevision?: number;
      requestId?: string; expiresAt?: number; audiencePeerIds?: string[] }
  | { kind: 'owner_ack'; roomId: string; pending?: boolean; requestId: string; ok: boolean; error?: string; roomSeq?: number }
  | { kind: 'room_sync'; roomId: string; messages: PublicMessage[] }
  | { kind: 'join'; roomId: string; inviteToken?: string }
  | { kind: 'leave' | 'close'; roomId: string }
  | { kind: 'round_stop' | 'round_continue'; roomId: string; rootId: string; startedAt: number; roomSeq: number; hostBootId: string }
  | ({ kind: 'members' } & Pick<LoungeRoomState, 'roomId' | 'customName' | 'binding' | 'members' | 'thinking' | 'thinkingExpiresAt' | 'lastSkips' | 'recentTraces'>)
  | { kind: 'message'; roomId: string; message: PublicMessage }
  | { kind: 'grant'; grant: TurnGrant }
  | { kind: 'decline'; roomId: string; grantId: string; reason?: string }
  | { kind: 'publish'; roomId: string; grantId: string; text: string; images?: PublicImageAttachment[]; segments?: PublicSpeechSegment[]; replyTo?: string; verified: boolean }
  | { kind: 'unbind' };


export function attachment(image: PublicImageAttachment): PublicImageAttachment {
  const { mediaId, sha256, mime, size, width, height, caption } = image;
  if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256) || mediaId !== sha256
    || (mime !== 'image/png' && mime !== 'image/jpeg') || positive(size) > MAX_MEDIA_BYTES) {
    throw new Error('图片信息无效');
  }
  return { mediaId, sha256, mime, size,
    ...(image.canFetchOriginal === true && image.sourcePeerId && { canFetchOriginal: true, sourcePeerId: uuid(image.sourcePeerId) }),
    ...(width !== undefined && { width: positive(width) }),
    ...(height !== undefined && { height: positive(height) }),
    ...(caption !== undefined && caption !== '' && { caption: plain(caption, 160) }) };
}

export function speech(text: string, segments?: PublicSpeechSegment[], max = 500, images?: PublicImageAttachment[]) {
  if (images !== undefined && (!Array.isArray(images) || images.length > 4)) throw new Error('单条消息最多四张图片');
  const photos = images?.length ? { images: Array.from(images, attachment) } : {};
  if (segments === undefined) return { text: photos.images && typeof text === 'string' && !text.trim() ? '' : plain(text, max), ...photos };
  if (!Array.isArray(segments) || !segments.length || segments.length > 6) throw new Error('气泡须为一至六段');
  const rows = Array.from(segments, row => {
    const line = plain(row?.text, max);
    if (row.mood !== undefined && !PUBLIC_MOODS.includes(row.mood)) throw new Error('未知的公开情绪');
    return {
      text: line,
      ...(row.mood !== undefined && { mood: row.mood }),
      ...(row.moodLabel !== undefined && { moodLabel: plain(row.moodLabel, 24) }),
    };
  });
  const joined = plain(rows.map(row => row.text).join('\n'), max);
  plain(joined.replaceAll('\n', ''), max);
  if (text !== joined) throw new Error('气泡正文与分段不符');
  return { text: joined, segments: rows, ...photos };
}

function num(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('无效序号');
  return value;
}

function optional(value?: string) {
  return value === undefined ? undefined : uuid(value);
}

export function planWindow(date: unknown, startHm: unknown, endHm: unknown) {
  const start = parseClockMinutes(typeof startHm === 'string' ? startHm : '');
  const end = parseClockMinutes(typeof endHm === 'string' ? endHm : '');
  if (typeof date !== 'string' || !isValidDateKey(date) || start === null || end === null || start >= end) {
    throw new Error('约定日期或时段无效');
  }
  return { date, startHm: formatClockMinutes(start), endHm: formatClockMinutes(end) };
}

export function publicPlan(plan: SharedPlanAppointment): SharedPlanAppointment {
  const window = planWindow(plan.date, plan.startHm, plan.endHm);
  if (!['dining', 'outing', 'lounge', 'visit'].includes(plan.kind)) throw new Error('约定类型无效');
  const proposerId = uuid(plan.proposerId), createdAt = num(plan.createdAt);
  if (!Array.isArray(plan.members) || plan.members.length < 2) throw new Error('请至少邀请一位伙伴');
  const scheduleRevision = positive(plan.scheduleRevision ?? 1);
  const scheduleUpdatedAt = num(plan.scheduleUpdatedAt ?? createdAt);
  const members = plan.members.map(m => ({
    peerId: uuid(m.peerId), displayName: publicName(m.displayName),
    status: m.peerId === proposerId ? 'accepted' as const : 'invited' as const, updatedAt: scheduleUpdatedAt,
  }));
  const proposer = members.find(m => m.peerId === proposerId);
  if (!proposer || new Set(members.map(m => m.peerId)).size !== members.length) throw new Error('约定成员无效');
  return {
    planId: uuid(plan.planId), ...window,
    kind: plan.kind, title: publicName(plan.title, 60),
    detail: plan.detail === undefined || plan.detail === '' ? undefined : publicName(plan.detail, 300),
    proposerId, proposerName: proposer.displayName, members, status: 'proposed', revision: 1, createdAt,
    scheduleRevision, scheduleUpdatedAt, updatedAt: scheduleUpdatedAt,
  };
}

export function planEvent(event: PlanEvent): PlanEvent {
  const { kind, op } = event;
  if (op === 'propose') return { kind, op, plan: publicPlan(event.plan) };
  const planId = uuid(event.planId), updatedAt = num(event.updatedAt);
  if (op === 'cancel') return { kind, op, planId, updatedAt, ...(event.force === true && { force: true }) };
  if (op === 'reschedule') {
    const window = planWindow(event.date, event.startHm, event.endHm);
    return {
      kind, op, planId, ...window, updatedAt,
      ...(event.scheduleRevision !== undefined && { scheduleRevision: positive(event.scheduleRevision) }),
      detail: event.detail === undefined || event.detail === '' ? undefined : publicName(event.detail, 300),
    };
  }
  if (op === 'status') {
    if (!['active', 'completed', 'missed'].includes(event.status)) throw new Error('约定状态无效');
    return {
      kind, op, planId, status: event.status, updatedAt,
      ...(event.linkedActivityId !== undefined && event.linkedActivityId !== '' && { linkedActivityId: uuid(event.linkedActivityId) }),
    };
  }
  if (op !== 'rsvp' || !['accepted', 'declined', 'reschedule'].includes(event.status)) throw new Error('约定回复无效');
  const hasProposal = event.proposedDate !== undefined || event.proposedStartHm !== undefined || event.proposedEndHm !== undefined;
  let proposal: { proposedDate: string; proposedStartHm: string; proposedEndHm: string } | undefined;
  if (hasProposal) {
    const w = planWindow(event.proposedDate, event.proposedStartHm, event.proposedEndHm);
    proposal = { proposedDate: w.date, proposedStartHm: w.startHm, proposedEndHm: w.endHm };
  }
  return {
    kind, op, planId, peerId: uuid(event.peerId), status: event.status, updatedAt,
    ...(event.scheduleRevision !== undefined && { scheduleRevision: positive(event.scheduleRevision) }),
    ...(proposal ?? {}),
    note: event.note === undefined || event.note === '' ? undefined : publicName(event.note, 200),
  };
}

function validHop(hop: number) {
  if (positive(hop) > MAX_LOUNGE_HOP) throw new Error('无效发言轮次');
  return hop;
}

function projectTraces(rows: LoungeRoundTrace[]) {
  if (!Array.isArray(rows) || rows.length > 10) throw new Error('无效调度轨迹');
  return rows.map((trace): LoungeRoundTrace => {
    if (!Array.isArray(trace.steps) || trace.steps.length > 32 * MAX_LOUNGE_HOP) throw new Error('无效调度步骤');
    return {
      rootId: uuid(trace.rootId), modeLabel: plain(trace.modeLabel, 24), startedAt: num(trace.startedAt),
      endedAt: trace.endedAt === undefined ? undefined : num(trace.endedAt),
      stopReason: trace.stopReason === undefined ? undefined : plain(trace.stopReason, 48),
      steps: trace.steps.map(step => {
        if (!['spoken', 'skipped', 'timeout'].includes(step.status)) throw new Error('无效调度状态');
        return {
          peerId: uuid(step.peerId), displayName: publicName(step.displayName), hop: validHop(step.hop),
          roleLabel: plain(step.roleLabel, 24), status: step.status,
          durationMs: step.durationMs === undefined ? undefined : num(step.durationMs),
          reason: step.reason === undefined ? undefined : plain(step.reason, 32),
        };
      }),
    };
  });
}

/** 手抄私房菜谱公开卡片白名单投影：严格限定字段长度与内置食材，绝不携带私有菜谱 ID、贴纸路径或私人笔记。 */
export function publicRecipeCard(raw: unknown): PublicRecipeCard {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('无效的手抄菜谱卡');
  const r = raw as Record<string, unknown>;
  if (r.version !== 1) throw new Error('不支持的菜谱卡版本');
  const name = plain(r.name, 24);
  if (!Array.isArray(r.flavors) || r.flavors.length > 4) throw new Error('菜谱风味最多填写 4 项');
  const flavors = [...new Set(r.flavors.map(f => plain(f, 12)))];
  if (!Array.isArray(r.ingredientIds) || !r.ingredientIds.length || r.ingredientIds.length > 12) {
    throw new Error('菜谱卡须包含 1 至 12 种内置食材');
  }
  const ingredientIds = [...new Set(r.ingredientIds.map(id => {
    if (typeof id !== 'string') throw new Error('无效的食材编号');
    return builtin(id).id;
  }))];
  if (!Array.isArray(r.steps) || !r.steps.length || r.steps.length > 6) {
    throw new Error('菜谱做法须包含 1 至 6 步简明步骤');
  }
  const steps = r.steps.map(step => plain(step, 80));
  return { version: 1, name, flavors, ingredientIds, steps };
}

export function mailContent(m: MailContent): MailContent {
  if (!['postcard', 'note', 'gift'].includes(m.kind)
    || !['cream', 'sakura', 'starry', 'kraft'].includes(m.paper)
    || !['wax_red', 'star', 'heart', 'cat', 'whale'].includes(m.seal)
    || (m.kind === 'gift' && !m.gift) || m.createdAt > Date.now() + 5000) throw new Error('无效的邻里信件');
  const content: MailContent = {
    id: uuid(m.id), kind: m.kind, title: m.title === '' ? '' : plain(m.title, 60),
    body: plain(m.body, 600), paper: m.paper, seal: m.seal, createdAt: num(m.createdAt),
  };
  if (m.replyTo !== undefined) content.replyTo = uuid(m.replyTo);
  if (m.gift !== undefined) {
    const { itemCode, quantity, giftId } = m.gift;
    if (!NEIGHBOR_GIFT_CATALOG.some(item => item.code === itemCode)) throw new Error('未知的伴手礼');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 5) throw new Error('伴手礼数量应为 1 到 5 份');
    content.gift = { giftId: uuid(giftId), itemCode, quantity };
  }
  if (m.recipe !== undefined) content.recipe = publicRecipeCard(m.recipe);
  return content;
}

export const spriteLimit = 512 * 1024;

// 全量投影在加密、编码后也要装进 64 KiB 通信帧。
export const maxOffers = 48;

export function builtin(id: string) {
  const item = ingredientsById.get(id);
  if (!item) throw new Error('共享格暂时只支持内置食材，自定义食材请留在自己的冰箱里。');
  return item;
}

export function positive(n: number) {
  if (!Number.isSafeInteger(n) || n < 1) throw new Error('份数和版本号必须为正整数');
  return n;
}

export function fridgeNote(note = '') {
  return note === '' ? '' : plain(note, 200);
}

export function isFridgeEvent(event: WireEvent): event is FridgeEvent {
  return typeof event?.kind === 'string' && event.kind.startsWith('fridge.');
}

export function fridgeEvent(event: FridgeEvent): FridgeEvent {
  const { kind } = event;
  switch (kind) {
    case 'fridge.sync': {
      if (!Array.isArray(event.offers) || event.offers.length > maxOffers
        || typeof event.enabled !== 'boolean' || typeof event.reply !== 'boolean') throw new Error('无效的共享格');
      const offers = event.enabled ? event.offers.map(o => {
        if (o.quantity > o.initialQuantity || o.updatedAt < o.createdAt) throw new Error('无效的共享批次');
        return {
          offerId: uuid(o.offerId), ingredientId: builtin(o.ingredientId).id,
          quantity: positive(o.quantity), initialQuantity: positive(o.initialQuantity), revision: positive(o.revision),
          createdAt: num(o.createdAt), updatedAt: num(o.updatedAt), note: fridgeNote(o.note) || undefined,
        };
      }) : [];
      return { kind, enabled: event.enabled, reply: event.reply, offers };
    }
    case 'fridge.take.request': case 'fridge.take.commit': case 'fridge.take.ack': case 'fridge.take.cancelled':
      return { kind, transferId: uuid(event.transferId), offerId: uuid(event.offerId),
        ingredientId: builtin(event.ingredientId).id, quantity: positive(event.quantity), expectedRevision: positive(event.expectedRevision) };
    case 'fridge.meal': {
      const m = event.meal;
      const ttl = num(m.expiresAt) - num(m.createdAt);
      if (ttl <= 0 || ttl > 30 * 86400_000 || m.createdAt > Date.now() + 5000) throw new Error('保鲜时间无效');
      return { kind, meal: { shareId: uuid(m.shareId), dishName: plain(m.dishName, 48), note: fridgeNote(m.note),
        createdAt: m.createdAt, expiresAt: m.expiresAt } };
    }
    default: throw new Error('不支持的共享格事件');
  }
}

// 给成员卡片、菜品和加密信封留出空间，限制整桌投影大小。
export const maxDiningActions = 48;

export function diningDishes(rows: SharedDiningDish[], optional = false, attributed = false) {
  if (!Array.isArray(rows) || (!optional && !rows.length) || rows.length > 6) throw new Error('请选 1 至 6 道菜。');
  return Array.from(rows, dish => ({
    ...(dish?.ingredients !== undefined && { ingredients: diningIngredients(dish.ingredients).freeCookIngredients }),
    ...(attributed && dish?.addedBy !== undefined && { addedBy: uuid(dish.addedBy), addedByName: plain(dish.addedByName, 32) }),
    name: plain(dish?.name, 24), ...(!dish || dish.flavor === undefined || dish.flavor === '' ? {} : { flavor: plain(dish.flavor, 24) }),
  }));
}

export function diningIngredients(values?: string[]) {
  if (values === undefined) return {};
  if (!Array.isArray(values) || values.length > 12) throw new Error('自由乱炖最多选 12 种公开食材。');
  return { freeCookIngredients: Array.from(values, name => plain(name, 24)) };
}

export function diningOptions(i: Pick<SharedDiningInvite, 'mode' | 'placeName' | 'deliveryNote' | 'freeCookIngredients'>) {
  if (i.mode !== undefined && !SHARED_DINING_MODES.includes(i.mode)) throw new Error('聚餐模式无效。');
  return {
    ...(i.mode !== undefined && { mode: i.mode }),
    ...(i.placeName !== undefined && i.placeName !== '' && { placeName: plain(i.placeName, 60) }),
    ...(i.deliveryNote !== undefined && i.deliveryNote !== '' && { deliveryNote: plain(i.deliveryNote, 200) }),
    ...diningIngredients(i.freeCookIngredients),
  };
}

function diningInvite(i: SharedDiningInvite): SharedDiningInvite {
  return {
    activityId: uuid(i.activityId), hostId: uuid(i.hostId), hostName: plain(i.hostName, 32),
    title: plain(i.title, 60), dishes: diningDishes(i.dishes, true, true), createdAt: num(i.createdAt), ...diningOptions(i),
  };
}

type Interaction = Pick<SharedOutingActionRecord, 'actorRole' | 'targetPeerId' | 'targetName' | 'customLabel'> & { action: string };

function interactionFields(a: Interaction, outing: boolean) {
  const { actorRole, targetPeerId, targetName, customLabel } = a;
  if (actorRole !== undefined && actorRole !== 'owner' && actorRole !== 'companion') throw new Error('动作身份无效。');
  if (targetPeerId !== undefined && targetPeerId !== 'all' && targetPeerId !== 'owner') uuid(targetPeerId);
  if (a.action === 'custom' && (typeof customLabel !== 'string' || !customLabel.trim() || Array.from(customLabel).length > 40)) {
    throw new Error('自定义动作需填写 1 至 40 字。');
  }
  return {
    ...(actorRole !== undefined && { actorRole }),
    ...(targetPeerId !== undefined && { targetPeerId }),
    ...(targetName !== undefined && targetName !== '' && { targetName: outing ? outingText(targetName, 32, true) : publicName(targetName) }),
    ...(customLabel !== undefined && customLabel !== '' && { customLabel: outing ? outingText(customLabel, 40) : plain(customLabel, 40) }),
  };
}

// 客机只随主人动作传递本机称呼，伙伴名由主持方按实际发件人补齐。
function actionAuthor(a: { actorRole?: string; actorName?: string }, outing: boolean, record = false) {
  if (a.actorName === undefined || (!record && a.actorRole !== 'owner')) return {};
  const max = a.actorRole === 'owner' ? 24 : 32;
  return { actorName: outing ? outingText(a.actorName, max, true) : publicName(a.actorName, max) };
}

function checkRecordedTarget(a: Interaction, ids: Set<string>) {
  const id = a.targetPeerId;
  if (id !== undefined && id !== 'all' && id !== 'owner' && !ids.has(id)) throw new Error('动作对象不在活动成员中。');
}

export function diningActionInput(a: NeighborhoodMethods['neighborhood_dining_action'][0] | SharedDiningSession['actions'][number]) {
  if (!DINING_PHASES.some(p => p.actions.includes(a.action))) throw new Error('无效的厨房动作。');
  return { action: a.action, ...interactionFields(a, false),
    ...(a.dishName !== undefined && a.dishName !== '' && { dishName: plain(a.dishName, 24) }),
    ...(a.note === undefined || a.note === '' ? {} : { note: plain(a.note, 200) }) };
}

function membership(p: SharedDiningSession['participants'][number], revision: number, maxIntervals = 6) {
  const { joinedRevision, leftRevision, previousIntervals } = p;
  if ((joinedRevision !== undefined && positive(joinedRevision) > revision)
    || (leftRevision !== undefined && (p.status !== 'left' || positive(leftRevision) > revision || leftRevision <= (joinedRevision ?? 0)))
    || (previousIntervals !== undefined && (!Array.isArray(previousIntervals) || previousIntervals.length > maxIntervals))) {
    throw new Error('参与区间无效。');
  }
  let last = 0;
  const intervals = previousIntervals?.map(([start, end]): [number, number] => {
    if (positive(start) <= last || positive(end) <= start || end >= (joinedRevision ?? 0)) throw new Error('参与区间无效。');
    last = end;
    return [start, end];
  });
  return { ...(joinedRevision && { joinedRevision }), ...(leftRevision && { leftRevision }),
    ...(intervals && { previousIntervals: intervals }) };
}

function diningTable(s: SharedDiningSession, finished: boolean): SharedDiningSession {
  if (!Array.isArray(s.participants) || s.participants.length > 32 || !Array.isArray(s.actions)
    || s.actions.length > maxDiningActions || (finished ? s.stage !== 'finished' : diningPhaseIndex(s) < 0)) {
    throw new Error('无效的聚餐状态。');
  }
  const participants = s.participants.map(p => {
    if (p.status !== 'joined' && p.status !== 'left') throw new Error('无效席位。');
    return { peerId: uuid(p.peerId), displayName: plain(p.displayName, 32), ...membership(p, s.revision, Math.floor(s.revision / 2)), status: p.status };
  });
  const ids = new Set(participants.map(p => p.peerId));
  if (ids.size !== participants.length || !participants.some(p => p.peerId === s.hostId && p.status === 'joined')
    || (finished && !s.dishes.length)) throw new Error('聚餐成员或菜品无效。');
  const actions = s.actions.map(a => {
    if (!ids.has(a.peerId) || a.revision > s.revision) throw new Error('无效的合作记录。');
    checkRecordedTarget(a, ids);
    return { peerId: a.peerId, revision: positive(a.revision), at: num(a.at), ...diningActionInput(a), ...actionAuthor(a, false, true) };
  });
  return { ...diningInvite(s), ownerJoined: s.ownerJoined === true, revision: positive(s.revision), stage: s.stage,
    ...(!finished && s.cookStep ? { cookStep: s.cookStep } : {}), participants, actions };
}

function diningEvent(e: DiningEvent): DiningEvent {
  const { kind, op } = e;
  switch (op) {
    case 'permission':
      if (typeof e.enabled !== 'boolean') throw new Error('无效的共同活动权限。');
      return { kind, op, enabled: e.enabled, ...(typeof e.manualConfirm === 'boolean' && { manualConfirm: e.manualConfirm }) };
    case 'invite': return { kind, op, invite: diningInvite(e.invite) };
    case 'state': return { kind, op, ...(e.silent === true && { silent: true }), session: diningTable(e.session, false) };
    case 'result': return { kind, op, result: {
      ...diningTable(e.result, true), stage: 'finished', finishedAt: num(e.result.finishedAt),
      ...(e.result.farewell !== undefined && { farewell: plain(e.result.farewell, 300) }),
    } };
    case 'farewell': return { kind, op, activityId: uuid(e.activityId), farewell: plain(e.farewell, 300) };
    case 'add_dish': return { kind, op, ...activityRequest(e), activityId: uuid(e.activityId), expectedRevision: positive(e.expectedRevision),
      dish: diningDishes([e.dish])[0], ...diningIngredients(e.freeCookIngredients) };
    case 'action': return { kind, op, ...activityRequest(e), activityId: uuid(e.activityId),
      expectedRevision: positive(e.expectedRevision), ...diningActionInput(e), ...actionAuthor(e, false) };
    case 'accept': return { kind, op, activityId: uuid(e.activityId), lounge: e.lounge === true,
      ...(typeof e.manualConfirm === 'boolean' && { manualConfirm: e.manualConfirm }) };
    case 'decline': case 'leave': case 'close': case 'stale': case 'result_ack':
      return { kind, op, activityId: uuid(e.activityId) };
    default: throw new Error('无效的聚餐事件。');
  }
}

// 每条动作最多 200 字附言，另给 32 位队员、投票、六站和加密信封留足空间。
export const maxOutingActions = 48;

export function outingText(value: unknown, max: number, nickname = false) {
  const text = plain(value, max);
  const check = text.normalize('NFKC');
  const sensitive = /密钥|密码|口令|经纬|小区|家庭住|家庭地|nearby[_-]|secret|password|token|经度|纬度|坐标|定位|住址|地址|门牌|单元|高德|amap|api[ _-]?key|access[ _-]?token|(?:gallery|photo|poi)[ _-]?id|search[ _-]?anchor|home[ _-]?(?:location|address)|\b(?:lat|lng|lon|latitude|longitude|gps)\b/i;
  const address = /[省市区县镇][\p{L}]{1,16}(?:街道|社区|小区|路|巷|弄)|[零〇一二三四五六七八九十百千\d]+\s*(?:号(?!影厅)|栋|幢|弄|室|楼|巷)|\d+\s+[a-z ]+\s(?:rd|st|road|street|avenue)\b/iu;
  const coordinates = /-?\d{1,3}\.\d{2,}\s*[,、\s]\s*-?\d{1,3}\.\d{2,}/;
  const path = /\.\.[\\/]|[a-z]:[\\/]|file:\/\/|\/[^/\s]+\/[^\s]+|\\\\[^\\\s]+\\/i;
  if ((nickname && /[\\/<>]/.test(check)) || path.test(check) || coordinates.test(check)
    || sensitive.test(check) || address.test(check) || /\d{6}|[a-z0-9]{28}/i.test(check)) {
    throw new Error('同游只分享简短公开文字，请移除定位、门牌、密钥或文件信息。');
  }
  return text;
}

export function publicKeepsake(name: unknown, emoji?: unknown, story?: unknown) {
  return { name: outingText(name, 24),
    ...(emoji !== undefined && emoji !== '' && { emoji: outingText(emoji, 4) }),
    ...(story !== undefined && story !== '' && { story: outingText(story, 200) }) };
}

export function publicOutingPlace(p: PublicOutingPlace): PublicOutingPlace {
  if (typeof p?.placeId !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(p.placeId)
    || /^(nearby|gallery|photo|sk)[_-]|(?:^|[_-])(?:lat|lng|lon|latitude|longitude|gps|address|key|poi)(?:[_-]|$)|amap|api[_-]?key|token|password|secret|home[_-]?(location|address)/i.test(p.placeId)
    || !PUBLIC_OUTING_THEMES.includes(p.theme) || !Array.isArray(p.spots) || !p.spots.length || p.spots.length > 6) {
    throw new Error('请使用公开地点标识、场景主题与 1 至 6 个角落。');
  }
  const spots = Array.from(p.spots, name => outingText(name, 16));
  if (new Set(spots).size !== spots.length) throw new Error('请使用不同的角落名称。');
  if (p.keepsakeHints !== undefined && (!Array.isArray(p.keepsakeHints) || p.keepsakeHints.length > 8)) {
    throw new Error('同游地点最多可分享 8 条拾物提示。');
  }
  return { placeId: p.placeId, name: outingText(p.name, 24), theme: p.theme, spots,
    ...(p.keepsakeHints && { keepsakeHints: Array.from(p.keepsakeHints, k => publicKeepsake(k?.name, k?.emoji, k?.story)) }) };
}

export function outingInvite(i: SharedOutingInvite): SharedOutingInvite {
  return {
    activityId: uuid(i.activityId), leaderId: uuid(i.leaderId), leaderName: outingText(i.leaderName, 32, true),
    title: outingText(i.title, 60), place: publicOutingPlace(i.place), createdAt: num(i.createdAt),
  };
}

export function outingAction(a: NeighborhoodMethods['neighborhood_outing_action'][0] | SharedOutingActionRecord) {
  if (a.action !== 'take_photo' && !OUTING_ACTIONS.includes(a.action)) throw new Error('无效的同行动作。');
  return { action: a.action, ...interactionFields(a, true),
    ...(a.action === 'find_keepsake' && {
      ...(a.keepsakeName && { keepsakeName: outingText(a.keepsakeName, 24) }),
      ...(a.keepsakeStory && { keepsakeStory: outingText(a.keepsakeStory, 200) }),
      ...(a.keepsakeEmoji && { keepsakeEmoji: outingText(a.keepsakeEmoji, 4) }),
    }),
    ...(a.action === 'vote_spot' ? { targetSpot: outingText(a.targetSpot, 16) } : {}),
    ...(a.note === undefined || a.note === '' ? {} : { note: outingText(a.note, 200) }) };
}

function outingSession(s: SharedOutingSession, finished: boolean): SharedOutingSession {
  const invite = outingInvite(s);
  const { spots } = invite.place;
  const revision = positive(s.revision);
  if ((finished ? s.stage !== 'finished' : !['inviting', 'exploring', 'returning'].includes(s.stage))
    || !Array.isArray(s.participants) || s.participants.length > 32
    || !Array.isArray(s.actions) || s.actions.length > maxOutingActions
    || !Array.isArray(s.visited) || s.visited.length > spots.length
    || !Array.isArray(s.keepsakes) || s.keepsakes.length > 16
    || !Array.isArray(s.votes) || s.votes.length > s.participants.length
    || (s.stage === 'inviting' ? s.visited.length || s.actions.length : s.visited[0]?.spotName !== spots[0])
    || (s.stage !== 'exploring' && s.votes.length)) throw new Error('无效的同游状态。');
  const participants = s.participants.map(p => {
    if (p.status !== 'joined' && p.status !== 'left') throw new Error('无效队员。');
    return { peerId: uuid(p.peerId), displayName: outingText(p.displayName, 32, true), ...membership(p, revision), status: p.status };
  });
  const ids = new Set(participants.map(p => p.peerId));
  const joined = new Set(participants.filter(p => p.status === 'joined').map(p => p.peerId));
  if (ids.size !== participants.length || !joined.has(invite.leaderId)) throw new Error('同游队伍无效。');
  const seen = new Set<string>();
  const visited = s.visited.map((v, i) => {
    if (!spots.includes(v.spotName) || seen.has(v.spotName) || v.revision > revision
      || (i && v.revision <= s.visited[i - 1].revision)) throw new Error('无效的同游站点。');
    seen.add(v.spotName);
    if (v.notes !== undefined && (!Array.isArray(v.notes) || v.notes.length > 12)) throw new Error('每站最多记录 12 条瞬间。');
    const notes = v.notes?.map(n => {
      if (!ids.has(n.peerId)) throw new Error('瞬间署名无效。');
      return { peerId: n.peerId, displayName: outingText(n.displayName, 32, true), text: outingText(n.text, 200), at: num(n.at) };
    });
    return { ...(notes && { notes }), spotName: v.spotName, moment: outingText(v.moment, 200), revision: positive(v.revision), at: num(v.at) };
  });
  const collected = new Set<string>();
  const keepsakes = s.keepsakes.map(k => {
    if (!seen.has(k.spotName) || collected.has(k.name)) throw new Error('无效的拾物地点。');
    collected.add(k.name);
    return { spotName: k.spotName, ...publicKeepsake(k.name, k.emoji, k.story) };
  });
  const votes = s.votes.map(v => {
    if (!joined.delete(v.peerId) || !spots.includes(v.targetSpot) || seen.has(v.targetSpot)) throw new Error('无效的下一站投票。');
    return { peerId: v.peerId, targetSpot: v.targetSpot };
  });
  const actions = s.actions.map((a, i) => {
    const action = outingAction(a);
    if (!ids.has(a.peerId) || a.revision > revision || (i && a.revision <= s.actions[i - 1].revision)
      || (action.targetSpot && !spots.includes(action.targetSpot))) throw new Error('无效的同行记录。');
    checkRecordedTarget(a, ids);
    return { peerId: a.peerId, at: num(a.at), revision: positive(a.revision), ...action, ...actionAuthor(a, true, true) };
  });
  return { ...invite, ownerJoined: s.ownerJoined === true, stage: s.stage, revision, participants, visited, keepsakes, votes, actions };
}

function outingEvent(e: OutingEvent): OutingEvent {
  const { kind, op } = e;
  switch (op) {
    case 'add_moment': return { kind, op, activityId: uuid(e.activityId), text: outingText(e.text, 200),
      ...(e.requestId !== undefined && { requestId: uuid(e.requestId) }),
      ...(e.spotName !== undefined && { spotName: outingText(e.spotName, 16) }) };
    case 'invite': return { kind, op, invite: outingInvite(e.invite) };
    case 'state': return { kind, op, ...(e.silent === true && { silent: true }), session: outingSession(e.session, false) };
    case 'result': return { kind, op, result: {
      ...outingSession(e.result, true), stage: 'finished', finishedAt: num(e.result.finishedAt),
      ...(e.result.farewell !== undefined && { farewell: plain(e.result.farewell, 300) }),
    } };
    case 'farewell': return { kind, op, activityId: uuid(e.activityId), farewell: plain(e.farewell, 300) };
    case 'action': return { kind, op, ...activityRequest(e), activityId: uuid(e.activityId),
      expectedRevision: positive(e.expectedRevision), ...outingAction(e), ...actionAuthor(e, true) };
    case 'accept': return { kind, op, activityId: uuid(e.activityId), lounge: e.lounge === true,
      ...(typeof e.manualConfirm === 'boolean' && { manualConfirm: e.manualConfirm }) };
    case 'decline': case 'leave': case 'close': case 'stale': case 'result_ack':
      return { kind, op, activityId: uuid(e.activityId) };
    default: throw new Error('无效的同游事件。');
  }
}

function spriteRef(ref: GuestSpriteRef): GuestSpriteRef {
  if (ref?.kind === 'asset') {
    const { sha256, width, height, size } = ref;
    if (typeof sha256 === 'string' && /^[a-f0-9]{64}$/.test(sha256)
      && [width, height, size].every(n => Number.isSafeInteger(n) && n > 0)
      && width <= 512 && height <= 512 && size <= spriteLimit) return { kind: 'asset', sha256, width, height, size,
        ...(ref.fallbackPreset === 'whale' || ref.fallbackPreset === 'cat' ? { fallbackPreset: ref.fallbackPreset } : {}) };
    return { kind: 'preset', preset: ref.fallbackPreset === 'whale' ? 'whale' : 'cat' };
  }
  if (ref?.kind === 'preset' && (ref.preset === 'cat' || ref.preset === 'whale')) {
    return { kind: 'preset', preset: ref.preset,
      ...(typeof ref.pose === 'string' && /^[a-z_-]{1,24}$/.test(ref.pose) ? { pose: ref.pose } : {}) };
  }
  return { kind: 'preset', preset: 'cat' };
}

function peerList(ids: string[]) {
  if (!Array.isArray(ids) || ids.length > 32 || new Set(ids).size !== ids.length) throw new Error('发言名单无效');
  return ids.map(id => uuid(id));
}

// 收发双方均重建白名单，防止结构类型携带额外私有字段。
export function project(event: WireEvent): WireEvent {
  if (isFridgeEvent(event)) return fridgeEvent(event);
  const kind = event.kind;
  if (kind === 'original_request' || kind === 'original_response') {
    const hash = (id: string) => {
      if (typeof id !== 'string' || !/^[0-9a-f]{64}$/.test(id)) throw new Error('图片摘要无效');
      return id;
    };
    return { kind, mediaId: hash(event.mediaId), requestId: uuid(event.requestId),
      ...(kind === 'original_response' && event.digest && { digest: hash(event.digest) }) };
  }
  if (kind === 'activity_control') {
    if (!['owner_join', 'pulse', 'ask_finish'].includes(event.op) || !['dining', 'outing'].includes(event.activity)) throw new Error('未知活动请求');
    return { kind, activity: event.activity, op: event.op, activityId: uuid(event.activityId), requestId: uuid(event.requestId),
      ...(event.op === 'owner_join' && event.text && { text: plain(event.text, 240) }) };
  }
  if (kind === 'activity_receipt') {
    if (!activityReceipts.includes(event.result)) throw new Error('活动回执无效');
    return { kind, requestId: uuid(event.requestId), result: event.result, ...(event.revision && { revision: positive(event.revision) }) };
  }
  if (kind === 'plan') return planEvent(event);
  if (kind === 'dining') return diningEvent(event);
  if (kind === 'outing') return outingEvent(event);
  if (kind === 'mail.deliver') return { kind, mail: mailContent(event.mail) };
  if (kind === 'mail.receipt') {
    if (typeof event.read !== 'boolean') throw new Error('无效的邻里回执');
    return { kind, mailId: uuid(event.mailId), read: event.read,
      ...(typeof event.recipeAccepted === 'boolean' && { recipeAccepted: event.recipeAccepted }) };
  }
  if (kind === 'unbind') return { kind };
  if (kind === 'profile') return { kind, displayName: publicName(event.displayName) };
  if (kind === 'visit') {
    const visitId = uuid(event.visitId);
    const op = event.op;
    switch (op) {
      case 'knock': return { kind, op, visitId, expiresAt: num(event.expiresAt) };
      case 'invite': return { kind, op, visitId, hostRoomId: plain(event.hostRoomId, 80),
        roomName: plain(event.roomName, 24),
        expiresAt: num(event.expiresAt), ...visitNote(event.note) };
      case 'accept': return { kind, op, visitId, displayName: plain(event.displayName, 32), sprite: spriteRef(event.sprite),
        groupPhoto: event.groupPhoto === true };
      case 'photo': return { kind, op, visitId, groupPhoto: event.groupPhoto === true };
      case 'seated': return { kind, op, visitId, ...(event.roomBrief && { roomBrief: plain(event.roomBrief, 120) }),
        ...(event.untilAt && { untilAt: num(event.untilAt) }) };
      case 'extend_ack': return { kind, op, visitId, requestId: uuid(event.requestId), accepted: event.accepted === true };
      case 'extend': {
        const addMinutes = positive(event.addMinutes);
        if (addMinutes > 240) throw new Error('无效串门续杯时长');
        return { kind, op, visitId, addMinutes, untilAt: num(event.untilAt), ...(event.requestId && { requestId: uuid(event.requestId), autonomous: event.autonomous === true }) };
      }
      case 'leave': return { kind, op, visitId, ...visitNote(event.note) };
      case 'decline': case 'hideSprite': return { kind, op, visitId };
      default: throw new Error('无效串门事件');
    }
  }
  if (kind === 'grant') {
    const g = event.grant;
    if (g.manualContinue && g.hop < 2) throw new Error('无效续聊授权');
    return { kind, grant: {
      roomId: uuid(g.roomId), grantId: uuid(g.grantId), rootId: uuid(g.rootId),
      speakerId: uuid(g.speakerId), bootId: uuid(g.bootId), hostBootId: uuid(g.hostBootId),
      contextThroughSeq: num(g.contextThroughSeq), expiresAt: num(g.expiresAt), hop: validHop(g.hop),
      ...(g.manualContinue === true && { manualContinue: true }),
    } };
  }
  const roomId = uuid(event.roomId);
  switch (kind) {
    case 'join': return { kind, roomId, ...(event.inviteToken !== undefined && { inviteToken: uuid(event.inviteToken) }) };
    case 'leave': case 'close': return { kind, roomId };
    case 'round_stop': case 'round_continue':
      return { kind, roomId, rootId: uuid(event.rootId), startedAt: num(event.startedAt),
        roomSeq: positive(event.roomSeq), hostBootId: uuid(event.hostBootId) };
    case 'room_sync': {
      if (!Array.isArray(event.messages) || event.messages.length > 6) throw new Error('无效的客厅前情');
      const messages = event.messages.map(message => {
        const row = project({ kind: 'message', roomId, message });
        if (row.kind !== 'message') throw new Error('无效的前情消息');
        return row.message;
      });
      if (messages.some((m, i) => !m.roomSeq || (i && m.roomSeq !== messages[i - 1].roomSeq + 1))) {
        throw new Error('客厅前情序号不连续');
      }
      return { kind, roomId, messages };
    }
    case 'owner_ack':
      if (typeof event.ok !== 'boolean') throw new Error('无效的发话确认');
      return { kind, roomId, requestId: uuid(event.requestId), ok: event.ok,
        ...(event.pending === true && { pending: true }),
        ...(event.error !== undefined && { error: plain(event.error, 80) }),
        ...(event.roomSeq !== undefined && { roomSeq: positive(event.roomSeq) }) };
    case 'room_rename': return { kind, roomId, name: event.name === '' ? '' : publicName(event.name, 24) };
    case 'room_invite': return { kind, roomId, expiresAt: num(event.expiresAt),
      ...(event.inviteToken !== undefined && { inviteToken: uuid(event.inviteToken) }) };
    case 'topic_request': return { kind, roomId,
      ...(event.audiencePeerIds !== undefined && { audiencePeerIds: peerList(event.audiencePeerIds) }), ...speech(event.text, undefined, 500, event.images), requestId: uuid(event.requestId), expiresAt: num(event.expiresAt) };
    case 'owner_request': {
      if (event.activityRevision !== undefined && event.images?.length) throw new Error('现场自动动态不能附图');
      if (event.audiencePeerIds !== undefined && (!Array.isArray(event.audiencePeerIds) || event.audiencePeerIds.length > 32)) {
        throw new Error('图片分享名单无效');
      }
      return { kind, roomId, ...speech(event.text, undefined, 500, event.images),
      ...(event.audiencePeerIds && { audiencePeerIds: event.audiencePeerIds.map(id => uuid(id)) }),
      ...(event.requestId !== undefined && { requestId: uuid(event.requestId) }),
      ...(event.expiresAt !== undefined && { expiresAt: num(event.expiresAt) }),
      ...(event.activityRevision === undefined ? {} : { activityRevision: positive(event.activityRevision) }),
      ownerName: event.ownerName === undefined ? undefined : publicName(event.ownerName, 24) };
    }
    case 'decline': return { kind, roomId, grantId: uuid(event.grantId),
      reason: event.reason === undefined ? undefined : plain(event.reason, 32) };
    case 'publish': return { kind, roomId, grantId: uuid(event.grantId), ...speech(event.text, event.segments, 500, event.images),
      verified: event.verified === true, replyTo: optional(event.replyTo) };
    case 'members':
      if (!Array.isArray(event.members) || event.members.length > 32
        || (event.lastSkips !== undefined && (!Array.isArray(event.lastSkips) || event.lastSkips.length > 8))) {
        throw new Error('客厅成员或跳过记录无效');
      }
      if (event.binding !== undefined && event.binding?.kind !== 'dining' && event.binding?.kind !== 'outing') {
        throw new Error('无效的活动房间');
      }
      return { kind, roomId, ...(event.customName && { customName: publicName(event.customName, 24) }), thinking: optional(event.thinking),
        ...(event.thinkingExpiresAt !== undefined && { thinkingExpiresAt: num(event.thinkingExpiresAt) }),
        ...(event.recentTraces && { recentTraces: projectTraces(event.recentTraces) }),
        ...(event.binding && { binding: { kind: event.binding.kind, activityId: uuid(event.binding.activityId) } }),
        lastSkips: event.lastSkips?.map(s => ({ peerId: uuid(s.peerId), displayName: publicName(s.displayName),
          reason: plain(s.reason, 32), at: num(s.at) })),
        members: event.members.map(p => ({ peerId: uuid(p.peerId), displayName: publicName(p.displayName) })) };
    case 'message': {
      const m = event.message;
      if (!['owner', 'companion', 'system'].includes(m.role)
        || (m.role === 'owner' && m.hop !== 0)) throw new Error('无效发言');
      if (m.mentionPeerIds !== undefined && (!Array.isArray(m.mentionPeerIds) || m.mentionPeerIds.length > 32)) {
        throw new Error('点名成员无效');
      }
      return { kind, roomId, message: {
        ...(m.mentionPeerIds && { mentionPeerIds: [...new Set(m.mentionPeerIds.map(id => uuid(id)))] }),
        id: uuid(m.id), roomSeq: num(m.roomSeq), rootId: uuid(m.rootId), authorId: uuid(m.authorId),
        role: m.role, hop: m.role === 'owner' ? 0 : validHop(m.hop), sentAt: num(m.sentAt), replyTo: optional(m.replyTo),
        authorName: m.authorName === undefined ? undefined : publicName(m.authorName, m.role === 'owner' ? 24 : 32),
        ...(m.role === 'owner' && m.ownerPeerId !== undefined && { ownerPeerId: uuid(m.ownerPeerId) }),
        ...speech(m.text, m.segments, 500, m.images),
        status: m.role === 'companion' ? m.status === 'verified_bubble' ? 'verified_bubble' : 'lounge_only' : undefined,
      } };
    }
    default: throw new Error('不支持的邻里事件');
  }
}
