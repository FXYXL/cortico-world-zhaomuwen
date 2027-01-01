import { randomBytes, randomUUID } from 'node:crypto';
import type { BlobInput } from 'cortico/core/types.ts';
import type { FigureVocabLookup } from '../figure-vocab.ts';
import type { NeighborhoodMedia } from '../media.ts';
import type { SpeechCaptureOptions, SpeechImages } from '../speech.ts';
import type { CapturableEvent } from '../../event-filter.ts';
import { hasAttemptedPetSpeech, hasPrivateEvents, publicSpeechThrough, readVerifiedPetSpeech } from '../speech.ts';
import { dayOf, mergeAutonomySetting, normalizeRoundTimeout, uuid, type NeighborhoodStore } from '../store.ts';
import { plain } from '../protocol.ts';
import { AUTONOMY_RANGES, LOUNGE_TOOL_GROUPS, LOUNGE_TOOL_MODES, DEFAULT_LOUNGE_CONFIG, IMAGE_RANGES, DELIVERY_MODES, NEIGHBORHOOD_BUDGET_RANGES, PUBLIC_MOOD_NAMES as moodNames, TURN_ORDER_MODES } from '../shared-types.ts';
import type {
  ResolvedNeighborhoodBudgetConfig, PublicImageAttachment, PublicMessage, LocalGrant, LoungeRoomState, NeighborhoodBudget, PublicationStatus, TurnGrant,
} from '../shared-types.ts';

export function isConversation(message: PublicMessage) {
  return message.role !== 'system';
}

// 在途授权可能跨过整个消息窗口，记住移出窗口的最近一次对话，避免系统条冲掉插话证据。
const previousConversation = new WeakMap<LoungeRoomState, number>();

export function retainRecentMessages(room: LoungeRoomState, messages: PublicMessage[]) {
  const removed = messages.slice(0, -64).findLast(isConversation);
  if (removed) previousConversation.set(room, Math.max(previousConversation.get(room) ?? 0, removed.roomSeq));
  room.messages = messages.slice(-64);
}

export function hasConversationSince(room: LoungeRoomState, seq: number) {
  return (previousConversation.get(room) ?? 0) > seq || room.messages.some(m => m.roomSeq > seq && isConversation(m));
}

export interface SpeakerHost {
  blob?(handle: string): { bytes: Uint8Array; mime?: string } | null | undefined;
  pushDeferred(event: {
    type: 'companion.neighborhood.turn';
    origin: 'external';
    senderKey: 'neighborhood.lounge';
    meta: { neighborhood: true; grantId: string; rootId: string };
    render(): { text: string; blobs?: BlobInput[] } | null;
  } | {
    type: 'companion.neighborhood.notice';
    origin: 'external';
    senderKey: 'neighborhood.notice';
    meta: { neighborhood: true; noticeId: string };
    render(): { text: string } | null;
  } | {
    type: 'companion.neighborhood.event' | 'companion.neighborhood.autonomy';
    origin: 'external';
    senderKey: 'neighborhood.event' | 'neighborhood.autonomy';
    meta: { neighborhood: true; opportunity: string; visitInteractive?: boolean };
    render(): { text: string } | null;
  }, options: { trigger: 'flush' }): unknown;
  store: {
    latestCursor(): number;
    range(options: { source?: string; senderKey?: string; origin?: 'external'; fromCursor: number; toCursor?: number; limit: number }):
      ReadonlyArray<CapturableEvent & { cursor?: number; blobs?: readonly { handle: string; mime?: string }[] }>;
  };
}

export type Reply = Pick<PublicMessage, 'text' | 'segments' | 'replyTo' | 'images'> & { verified: boolean };
type Actions = {
  media: NeighborhoodMedia;
  petSayScripts?(): string[];
  figureVocab?: FigureVocabLookup;
  busyReason(auto: boolean, room: LoungeRoomState): string | undefined;
  sceneHeader?(room: LoungeRoomState): string | undefined;
  valid(grant: TurnGrant): boolean;
  manual(room: LoungeRoomState): boolean;
  finish(grant: TurnGrant, reply?: Reply, reason?: string): void;
  ready(): void;
  change(): void;
};

class BudgetLedger {
  private store: NeighborhoodStore;

  private config: ResolvedNeighborhoodBudgetConfig;

  constructor(store: NeighborhoodStore) {
    this.store = store;
    const saved = store.local.read<Partial<ResolvedNeighborhoodBudgetConfig> | null>('budget-config.json', null);
    const legacy = saved ?? store.local.read('budget.json', {});
    const config = saved ?? Object.fromEntries(Object.entries(legacy).filter(([k]) => Object.hasOwn(DEFAULT_LOUNGE_CONFIG, k)));
    this.config = this.validate(DEFAULT_LOUNGE_CONFIG, config);
  }

  private validate(base: ResolvedNeighborhoodBudgetConfig, patch: Partial<ResolvedNeighborhoodBudgetConfig>) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('预算配置无效');
    const next = structuredClone(base);
    const entries = (v: unknown) => {
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('邻里设置须为对象');
      return Object.entries(v);
    };
    for (const [key, value] of Object.entries(patch)) {
      if (key === 'loungeToolPolicy') {
        for (const [k, v] of entries(value)) {
          if (k === 'mode') {
            const mode = LOUNGE_TOOL_MODES.find(m => m === v);
            if (!mode) throw new Error('未知客厅工具模式');
            next.loungeToolPolicy.mode = mode;
          } else if (k === 'allowGroups') {
            for (const [name, enabled] of entries(v)) {
              const group = LOUNGE_TOOL_GROUPS.find(g => g === name);
              if (!group || typeof enabled !== 'boolean') throw new Error('工具组须为已知布尔开关');
              next.loungeToolPolicy.allowGroups[group] = enabled;
            }
          } else throw new Error('未知客厅权限项');
        }
        continue;
      }
      if (key === 'autonomy') {
        for (const [k, v] of entries(value)) {
          if (k === 'eventKinds' || k === 'autonomousActions' || k === 'styleNote') {
            mergeAutonomySetting(next.autonomy, k, v);
          } else if (Object.hasOwn(AUTONOMY_RANGES, k)) {
            if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('自主频率须为数字');
            const field = k as keyof typeof AUTONOMY_RANGES;
            const [min, max] = AUTONOMY_RANGES[field];
            next.autonomy[field] = Math.max(min, Math.min(max, Math.round(v)));
          } else if (k === 'eventNotifyEnabled' || k === 'autonomousEnabled'
            || k === 'autoAcceptActivityInvites' || k === 'scheduleLinkageEnabled') {
            if (typeof v !== 'boolean') throw new Error('自主开关须为布尔值');
            next.autonomy[k] = v;
          } else throw new Error('未知自主设置');
        }
        continue;
      }
      if (key === 'turnOrderMode') {
        const mode = TURN_ORDER_MODES.find(mode => mode === value);
        if (!mode) throw new Error('未知先手顺位策略');
        next.turnOrderMode = mode;
        continue;
      }
      if (key === 'fixedSpeakerOrder') {
        if (!Array.isArray(value) || new Set(value).size !== value.length) throw new Error('固定顺序不能重复');
        next.fixedSpeakerOrder = Array.from(value, uuid);
        continue;
      }
      if (key === 'deliveryMode') {
        const mode = DELIVERY_MODES.find(mode => mode === value);
        if (!mode) throw new Error('未知消息接收模式');
        next.deliveryMode = mode;
        continue;
      }
      if (Object.hasOwn(IMAGE_RANGES, key)) {
        if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('图片设置须为数字');
        const field = key as keyof typeof IMAGE_RANGES;
        const [min, max] = IMAGE_RANGES[field];
        next[field] = Math.min(max, Math.max(min, Math.round(value)));
        continue;
      }
      if (key === 'enableVisionInput' || key === 'includeMoodInPrompt' || key === 'firstTurnRuleHintOnly'
        || key === 'allowLoungeWhileSleeping' || key === 'allowNearbyOutingPlaces') {
        if (typeof value !== 'boolean') throw new Error('提示设置须为布尔值');
        next[key] = value;
        continue;
      }
      if (key === 'roundTimeoutSec' && typeof value === 'number' && Number.isFinite(value) && value >= 0) {
        next.roundTimeoutSec = normalizeRoundTimeout(value);
        continue;
      }
      if (!Object.hasOwn(NEIGHBORHOOD_BUDGET_RANGES, key)) throw new Error('未知预算项');
      const field = key as keyof typeof NEIGHBORHOOD_BUDGET_RANGES;
      const [min, max] = NEIGHBORHOOD_BUDGET_RANGES[field];
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
        throw new Error('请填写 ' + min + ' 到 ' + max + ' 之间的整数');
      }
      next[field] = value;
    }
    return next;
  }

  getConfig() {
    return structuredClone(this.config);
  }

  saveConfig(patch: Partial<ResolvedNeighborhoodBudgetConfig>) {
    const next = this.validate(this.config, patch);
    this.store.local.write('budget-config.json', next);
    this.config = next;
    return this.getConfig();
  }

  reset({ clearBreaker = false, resetCounters = false }: { clearBreaker?: boolean; resetCounters?: boolean }) {
    if (typeof clearBreaker !== 'boolean' || typeof resetCounters !== 'boolean') throw new Error('复位参数无效');
    const budget = this.get();
    if (clearBreaker) {
      budget.blockedUntil = 0;
      budget.failures = 0;
    }
    if (resetCounters) {
      budget.wakes = 0;
      budget.autoReplies = 0;
      budget.lastAutoAt = 0;
      budget.autonomousCount = budget.lastAutonomousAt = 0;
    }
    this.save(budget);
    return budget;
  }

  recordAutonomous(now: number) {
    const budget = this.get(now);
    budget.autonomousCount = (budget.autonomousCount ?? 0) + 1;
    budget.lastAutonomousAt = now;
    this.save(budget);
  }

  get(now = Date.now()): NeighborhoodBudget {
    const day = dayOf(now);
    const previous = new Date(now);
    previous.setDate(previous.getDate() - 1);
    const old = this.store.local.read<NeighborhoodBudget | null>('budgets/' + dayOf(+previous) + '.json', null);
    const budget = this.store.local.read<NeighborhoodBudget>('budgets/' + day + '.json', {
      day, wakes: 0, autoReplies: 0, lastAutoAt: old?.lastAutoAt ?? 0, failures: old?.failures ?? 0,
      blockedUntil: old?.blockedUntil ?? 0,
    });
    budget.autonomousCount ??= 0;
    budget.lastAutonomousAt ??= old?.lastAutonomousAt ?? 0;
    if (budget.day !== day || [budget.autonomousCount, budget.lastAutonomousAt, budget.wakes, budget.autoReplies, budget.lastAutoAt, budget.failures, budget.blockedUntil]
      .some(n => !Number.isSafeInteger(n) || n < 0)) throw new Error('邻里预算数据损坏');
    return budget;
  }

  private save(budget: NeighborhoodBudget) {
    this.store.local.write('budgets/' + budget.day + '.json', budget);
  }

  reserve(grant: TurnGrant) {
    const budget = this.get();
    const now = Date.now();
    const config = this.config;
    if (budget.blockedUntil > now) return '熔断冷静期';
    if (config.dailyWakeLimit && budget.wakes >= config.dailyWakeLimit) return '已达今日唤醒上限';
    if (grant.hop >= 2) {
      if (!config.dailyAutoReplyLimit) return '未开启自动接话';
      if (budget.autoReplies >= config.dailyAutoReplyLimit) return '已达今日自动搭话上限';
      if (now - budget.lastAutoAt < config.autoReplyCooldownSec * 1000) return '自动搭话冷却中';
    }
    const key = 'ledger/grants/' + uuid(grant.grantId) + '.json';
    const slot = grant.manualContinue ? 'manual-' + grant.contextThroughSeq : grant.hop;
    const root = 'ledger/roots/' + uuid(grant.rootId) + '-' + slot + '.json';
    if (this.store.local.read(key, false) || this.store.local.read(root, false)) return '重复授权';
    this.store.local.write(key, { bootId: grant.bootId, at: now }, true);
    this.store.local.write(root, grant.grantId, true);
    return true;
  }

  releaseRoot(grant: TurnGrant) {
    const slot = grant.manualContinue ? 'manual-' + grant.contextThroughSeq : grant.hop;
    const key = 'ledger/roots/' + uuid(grant.rootId) + '-' + slot + '.json';
    if (this.store.local.read<string>(key, '') === grant.grantId) this.store.local.remove(key);
  }

  confirm(grant: TurnGrant) {
    const budget = this.get();
    if (grant.hop >= 2) {
      budget.autoReplies++;
      budget.lastAutoAt = Date.now();
    }
    budget.wakes++;
    this.save(budget);
  }

  record(success: boolean) {
    const budget = this.get();
    budget.failures = success ? 0 : budget.failures + 1;
    if (budget.failures >= this.config.breakerFailures) {
      budget.blockedUntil = Date.now() + this.config.breakerCooldownMin * 60_000;
      budget.failures = 0;
    }
    this.save(budget);
  }
}

export function singleLine(text: string) {
  return text.replace(/\s+/g, ' ').trim().replaceAll('<', '＜').replaceAll('>', '＞');
}

export function presentNames(room: LoungeRoomState, self: string) {
  return room.members.map(m => singleLine(m.displayName) + (m.peerId === self ? '（你）' : '')).join('、');
}

function prompt(room: LoungeRoomState, grant: LocalGrant, lastSeq: number, config: ResolvedNeighborhoodBudgetConfig, media: NeighborhoodMedia, header?: string) {
  const { deliveryMode, contextWindowMessages: limit } = config;
  const time = new Date().toTimeString().slice(0, 5);
  const roomLabel = room.customName ? singleLine(room.customName) : '朝暮客厅';
  const title = header || '【' + roomLabel + ' · 在场：' + presentNames(room, grant.speakerId) + ' · ' + time + '】';
  const self = (m: PublicMessage) => m.role === 'companion' && m.authorId === grant.speakerId;
  const author = (m: PublicMessage) => {
    const name = singleLine(m.authorName || (m.role === 'owner' ? '主人'
      : room.members.find(p => p.peerId === m.authorId)?.displayName || '邻居'));
    if (m.role === 'owner' && name !== '主人' && name !== '现场动态') return name + '（主人）';
    return self(m) ? name + '（你）' : name;
  };
  const messages = room.messages.filter(m => m.roomSeq <= grant.contextThroughSeq);
  const compact = deliveryMode === 'compact_incremental';
  const rows = messages.filter(m => {
    if (deliveryMode === 'sliding_window') return true;
    if (deliveryMode === 'current_round') return m.rootId === grant.rootId;
    return m.roomSeq > lastSeq && !(compact && lastSeq && self(m));
  }).slice(-(compact && !lastSeq ? Math.min(4, limit) : limit));
  // 迟到的上一轮回复可能排在最新插话之后，窄窗口也要给本轮问题留一个位置。
  const owner = messages.findLast(m => (m.role === 'owner' || m.id === m.rootId) && m.rootId === grant.rootId);
  if (owner && owner.roomSeq > lastSeq && !rows.some(m => m.rootId === grant.rootId)) rows.splice(0, 1, owner);
  if (!rows.length) {
    const current = messages.filter(m => m.rootId === grant.rootId);
    rows.push(...(current.length >= 2 ? current : messages).slice(-3));
    if (owner && !rows.includes(owner)) rows.unshift(owner);
  }
  const lines = [grant.hop >= 2 ? title.replace(/】$/, ' · 自由接话】') : title];
  const unread = rows.filter(m => m.roomSeq > lastSeq).flatMap(m => m.images ?? []).slice(-4);
  const blobs: BlobInput[] = [];
  if (config.enableVisionInput) {
    for (const image of unread) {
      if (image.missing) continue;
      try {
        blobs.push(media.vision(image, config));
      } catch {
        // 缓存不可用时仍保留文字和图片数量。
      }
    }
  }
  for (const m of rows) {
    const target = m.replyTo && messages.find(other => other.id === m.replyTo);
    const moodList = config.includeMoodInPrompt
      ? [...new Set((m.segments ?? [])
        .map(s => (s.moodLabel ? singleLine(s.moodLabel) : s.mood ? moodNames[s.mood] : ''))
        .filter(Boolean))]
      : [];
    const moodText = moodList.join(' → ');
    lines.push(author(m) + (moodText ? '（' + moodText + '）' : '')
      + (target ? '（回复' + author(target) + '）' : '') + '：' + singleLine(m.text)
      + (m.images?.length ? '（附 ' + m.images.length + ' 张图' + (config.enableVisionInput ? '' : '，已关闭模型看图') + '）' : ''));
  }
  if (grant.manualContinue) lines.push('（主人点了再聊一句，请接着刚才的话题自然续聊）');
  const received = rows.flatMap(m => self(m) || (m.role === 'owner' && (m.ownerPeerId ?? m.authorId) === grant.speakerId)
    ? [] : (m.images ?? []).filter(img => img.sourcePeerId !== grant.speakerId));
  if (received.length) lines.push(received.slice(-4).map(i => '[图 id=' + i.mediaId + ']').join(' ')
    + ' 可用 media_save 按 mediaId 收录原图到「邻里珍藏」。');
  if (!lastSeq || !config.firstTurnRuleHintOnly) lines.push('（请用 pet_say 自然回应，气泡会同步到客厅，请勿透露私事。）');
  return { text: lines.join('\n'), ...(blobs.length && { blobs }) };
}

export class PublicationGate {
  private host: SpeakerHost;
  consumed = false;

  private media?: SpeechImages;
  private captureOptions?: () => SpeechCaptureOptions | undefined;

  constructor(host: SpeakerHost, media?: SpeechImages, captureOptions?: () => SpeechCaptureOptions | undefined) {
    this.media = media;
    this.host = host;
    this.captureOptions = captureOptions;
  }

  capture(grant: LocalGrant, through?: number): Reply | undefined {
    if (this.consumed || grant.deliveredCursor < 0) return;
    const speech = readVerifiedPetSpeech(this.host, grant.deliveredCursor + 1, grant.ticket, this.media, through, this.captureOptions?.());
    if (!speech) return;
    this.consumed = true;
    return { ...speech, verified: true };
  }

  consume(grant: LocalGrant, args: Record<string, unknown>, room: LoungeRoomState, messages = room.messages): Reply {
    if (this.consumed || grant.deliveredCursor < 0 || (args.ticket !== undefined && args.ticket !== grant.ticket)) {
      throw new Error('票据无效或已消费');
    }
    const text = plain(args.text, 500);
    if (text.includes(grant.ticket)) throw new Error('禁止公开票据');
    const replyTo = args.replyTo === undefined ? undefined : uuid(args.replyTo);
    if (replyTo && !messages.some(m => m.id === replyTo)) throw new Error('引用消息不存在');
    const speech = readVerifiedPetSpeech(this.host, grant.deliveredCursor + 1, grant.ticket, this.media, undefined, this.captureOptions?.());
    if (hasConversationSince(room, grant.contextThroughSeq) && speech?.text !== text) throw new Error('插话后只能同步已核实的原轮气泡');
    this.consumed = true;
    return speech?.text === text ? { ...speech, replyTo, verified: true } : { text, replyTo, verified: false };
  }
}

type Active = {
  grant: LocalGrant;
  room: LoungeRoomState;
  messages: PublicMessage[];
  gate: PublicationGate;
  draft?: Reply;
  attachments?: PublicImageAttachment[];
  say?: string;
  delivered?: boolean;
  taintedTool?: boolean;
  timer?: ReturnType<typeof setTimeout>;
};

export class LocalSpeaker {
  readonly budget: BudgetLedger;
  private host: SpeakerHost;
  private actions: Actions;
  private active?: Active;
  private topics = new Map<string, { roomId: string; text: string; images?: PublicImageAttachment[]; expiresAt: number; publish(): void | Promise<unknown> }>();
  // 宿主可能在中止后重试，同批工具隔离要独立于已经撤销的发言授权。
  private context?: { grant: LocalGrant; aborted?: boolean; tainted?: boolean; farewell?: () => void };
  private deliveredSeqs = new Map<string, number>();

  resetContext() {
    this.deliveredSeqs.clear();
    this.context = undefined;
  }

  handoff() {
    try {
      this.cancel(undefined, '会话已交接');
    } finally {
      this.resetContext();
      this.actions.ready();
    }
  }

  constructor(store: NeighborhoodStore, host: SpeakerHost, actions: Actions) {
    this.host = host;
    this.actions = actions;
    this.budget = new BudgetLedger(store);
  }

  get busy() {
    return !!this.active || this.inTurn;
  }

  forget(roomId: string) {
    this.clearTopics(roomId);
    this.cancel(roomId);
    this.deliveredSeqs.delete(roomId);
  }

  get activeRoomId() {
    return this.context?.aborted ? undefined : this.context?.grant.roomId;
  }

  // 只认同一活动房已送达的公开轮次，关房后仍按原票据和游标核实气泡。
  activitySpeech(room: LoungeRoomState) {
    const active = this.active, context = this.context;
    if (!context || !active?.delivered || active.room !== room || context.grant !== active.grant
      || active.gate.consumed || this.isTainted() || this.mixed() || !this.valid(active)) return;
    const { grant } = active;
    const read = () => readVerifiedPetSpeech(this.host, grant.deliveredCursor + 1, grant.ticket)?.text;
    return {
      text: read() || (!hasConversationSince(room, grant.contextThroughSeq) ? active.say : undefined),
      afterClose: (send: (text: string) => void) => {
        if (this.actions.manual(room)) return;
        context.farewell = () => {
          if (grant.expiresAt <= Date.now() || this.isTainted() || this.mixed() || this.actions.manual(room)) return;
          const text = read();
          if (text) send(text);
        };
      },
    };
  }

  stage(roomId: string, images?: PublicImageAttachment[], say?: string) {
    const active = this.active;
    if (!active?.delivered || this.activeRoomId !== roomId || active.gate.consumed || this.mixed() || !this.valid(active)) {
      throw new Error('本轮已结束或发言已提交，请稍后再试。');
    }
    if (images) {
      const next = [...(active.attachments ?? []), ...images];
      if (next.length > this.budget.getConfig().maxImagesPerMessage) throw new Error('本轮附图数量已达上限');
      active.attachments = next;
    }
    if (say) active.say = say;
  }

  get inTurn() {
    return !!this.context;
  }

  get reservedUntil() {
    if (this.context?.aborted) return Infinity;
    return Math.max(this.context?.grant.expiresAt ?? 0, this.active?.grant.expiresAt ?? 0);
  }

  isTainted() {
    return this.context?.tainted === true || this.context?.aborted === true;
  }

  taintTool() {
    if (this.context) this.context.tainted = true;
    if (this.active && this.context?.grant === this.active.grant) this.active.taintedTool = true;
  }

  abort(recover = true) {
    if (!this.context || this.context.aborted) return;
    this.context.aborted = true;
    const active = this.active;
    if (recover && active?.grant === this.context.grant && active.delivered && !active.taintedTool
      && !active.gate.consumed && this.valid(active) && !this.actions.manual(active.room)) {
      const through = publicSpeechThrough(this.host, active.grant.deliveredCursor + 1);
      const reply = through === undefined ? undefined : active.gate.capture(active.grant, through);
      if (reply) {
        this.complete(active, reply);
        return;
      }
    }
    this.cancelCurrent('发言已中止');
  }

  cancelCurrent(reason: string) {
    if (this.context && this.active?.grant === this.context.grant) this.cancel(undefined, reason);
  }

  mixed() {
    const cursor = this.context?.grant.deliveredCursor;
    return cursor !== undefined && hasPrivateEvents(this.host, cursor + 1);
  }

  clearTopics(roomId?: string) {
    for (const [id, draft] of this.topics) if (!roomId || draft.roomId === roomId) this.topics.delete(id);
  }

  hasTopic(roomId: string) {
    return [...this.topics.values()].some(d => d.roomId === roomId && d.expiresAt > Date.now());
  }

  draftTopic(roomId: string, text: string, publish: () => void | Promise<unknown>, images?: PublicImageAttachment[]) {
    // 每句话独立审核，后来的发言不能覆盖尚未处理的草稿。
    for (const [id, topic] of this.topics) if (topic.expiresAt <= Date.now()) this.topics.delete(id);
    const expiresAt = Date.now() + this.budget.getConfig().turnTimeoutSec * 1000;
    this.topics.set(randomUUID(), { roomId, text, ...(images?.length ? { images } : {}), expiresAt, publish });
    this.actions.change();
  }

  get drafts() {
    const active = this.active;
    const drafts = [];
    if (active?.draft) {
      const { grantId, roomId, expiresAt } = active.grant;
      drafts.push({ grantId, roomId, expiresAt, text: active.draft.text, images: active.draft.images, status: 'pending_confirm' as const });
    }
    for (const [grantId, { roomId, text, images, expiresAt }] of this.topics) {
      if (expiresAt <= Date.now()) this.topics.delete(grantId);
      else drafts.push({ grantId, roomId, text, ...(images?.length ? { images } : {}), expiresAt, status: 'pending_confirm' as const });
    }
    return drafts;
  }

  private valid(active: Active) {
    return this.active === active && active.grant.expiresAt > Date.now()
      && !this.actions.busyReason(active.grant.hop >= 2, active.room) && this.actions.valid(active.grant);
  }

  offer(room: LoungeRoomState, grant: TurnGrant, messages = room.messages) {
    const reason = this.actions.busyReason(grant.hop >= 2, room)
      ?? (this.active ? '正在其他轮次发言' : !this.actions.valid(grant) ? '授权已失效' : undefined);
    const reservation = reason ?? this.budget.reserve(grant);
    if (reservation !== true) {
      this.actions.finish(grant, undefined, reservation);
      return;
    }
    const local: LocalGrant = { ...grant, ticket: randomBytes(32).toString('base64url'), deliveredCursor: -1 };
    const config = this.budget.getConfig();
    const gate = new PublicationGate(this.host, {
      limit: config.maxImagesPerMessage, add: bytes => this.actions.media.add(bytes, config),
    }, () => ({ petSayScripts: this.actions.petSayScripts?.(), figureVocab: this.actions.figureVocab }));
    const active: Active = { grant: local, room, messages, gate };
    this.active = active;
    active.timer = setTimeout(() => this.fail(active, !active.draft, active.draft ? '草稿确认超时' : '发言超时'), grant.expiresAt - Date.now());
    active.timer.unref();
    this.actions.change();
    try {
      const pushed = this.host.pushDeferred({
        type: 'companion.neighborhood.turn', origin: 'external', senderKey: 'neighborhood.lounge',
        meta: { neighborhood: true, grantId: grant.grantId, rootId: grant.rootId },
        render: () => {
          if (local.deliveredCursor >= 0) return null;
          if (!this.valid(active)) {
            this.fail(active, false, this.actions.busyReason(grant.hop >= 2, room) ?? '授权已失效');
            return null;
          }
          const prevDeliveredSeq = this.deliveredSeqs.get(room.roomId) ?? 0;
          if (!messages.some(m => m.roomSeq <= grant.contextThroughSeq)) {
            this.fail(active, false, '事件未送达');
            return null;
          }
          const rendered = prompt({ ...room, messages }, local, prevDeliveredSeq, this.budget.getConfig(), this.actions.media,
            this.actions.sceneHeader?.(room));
          const cursor = this.host.store.latestCursor();
          if (!Number.isSafeInteger(cursor) || cursor < 0) {
            this.fail(active, false, '宿主游标无效');
            return null;
          }
          local.deliveredCursor = cursor;
          this.context = { grant: local };
          return rendered;
        },
      }, { trigger: 'flush' });
      void Promise.resolve(pushed).catch(() => this.fail(active, true));
    } catch {
      this.fail(active, true);
    }
  }

  publish(args: Record<string, unknown>, signal?: AbortSignal): PublicationStatus {
    const active = this.active;
    if (signal?.aborted || !active || !active.delivered || this.context?.grant !== active.grant
      || this.context.aborted || !this.valid(active)) throw new Error('发言已取消或过期');
    if (this.mixed()) {
      this.fail(active, false, '正在处理私聊');
      throw new Error('正在处理私聊');
    }
    return this.submit(active, active.gate.consume(active.grant, args, active.room, active.messages));
  }

  private submit(active: Active, reply: Reply): PublicationStatus {
    if (active.attachments) {
      const images = [...active.attachments, ...(reply.images ?? [])];
      reply = { ...reply, images: images.slice(0, this.budget.getConfig().maxImagesPerMessage) };
    }
    if (active.taintedTool || this.actions.manual(active.room)) {
      active.draft = reply;
      this.actions.change();
      return 'pending_confirm';
    }
    return this.complete(active, reply);
  }

  decide(id: string, approve: boolean) {
    const topic = this.topics.get(id);
    if (topic) {
      if (topic.expiresAt <= Date.now()) throw new Error('草稿已失效');
      const publication = approve ? topic.publish() : undefined;
      this.topics.delete(id);
      this.actions.change();
      return publication;
    }
    const active = this.active;
    if (!active?.draft || id !== active.grant.grantId || !this.valid(active)) throw new Error('草稿已失效');
    if (this.context?.grant === active.grant && this.mixed()) return this.fail(active, false, '正在处理私聊');
    if (approve) this.complete(active, active.draft);
    else this.fail(active, false, '草稿已丢弃');
  }

  private complete(active: Active, reply: Reply): PublicationStatus {
    if (!this.valid(active)) throw new Error('发言已取消或过期');
    this.cancel(active.room.roomId);
    try {
      this.actions.finish(active.grant, reply);
    } catch (error) {
      this.budget.record(false);
      throw error;
    }
    this.budget.record(true);
    this.actions.change();
    return reply.verified ? 'verified_bubble' : 'lounge_only';
  }

  private fail(active: Active, abnormal: boolean, reason = '投递失败') {
    if (this.active !== active) return;
    this.cancel(active.room.roomId);
    if (reason === '正在处理私聊' || reason === '正在处理邻里动态' || reason === '正在回应主人') {
      this.budget.releaseRoot(active.grant);
    }
    if (abnormal && active.delivered) this.budget.record(false);
    this.actions.finish(active.grant, undefined, reason);
    this.actions.change();
  }

  cancel(roomId?: string, reason?: string) {
    if (!this.active || (roomId && this.active.room.roomId !== roomId)) return;
    const active = this.active;
    clearTimeout(active.timer);
    this.active = undefined;
    if (reason) this.actions.finish(active.grant, undefined, reason);
    if (!this.context) queueMicrotask(this.actions.ready);
  }

  expire(roomId: string) {
    const active = this.active;
    if (active?.room.roomId === roomId && active.grant.expiresAt <= Date.now()) {
      this.cancel(roomId);
      if (active.delivered && !active.draft) this.budget.record(false);
    }
  }

  settled(id: unknown, discarded: boolean, conflict = false) {
    if (typeof id !== 'string') return;
    const active = this.active;
    const current = this.context?.grant.grantId === id;
    if (discarded) {
      if (current) this.context = undefined;
      if (active?.grant.grantId === id) this.fail(active, false, '事件未送达');
      if (current) this.actions.ready();
      return;
    }
    if (!current || !active || active.grant.grantId !== id || active.delivered) return;
    if (conflict || this.mixed()) {
      this.fail(active, false, '正在处理私聊');
      return true;
    }
    if (!this.valid(active)) return this.fail(active, false, '授权已失效');
    this.budget.confirm(active.grant);
    active.delivered = true;
    this.deliveredSeqs.set(active.room.roomId, active.grant.contextThroughSeq);
    this.actions.change();
  }

  end(abort = false) {
    const active = this.active;
    try {
      if (!abort) this.context?.farewell?.();
      if (!active || this.context?.grant !== active.grant) return;
      if (abort || this.context.aborted || !active.delivered) return this.fail(active, false, '发言已中止');
      if (this.mixed()) return this.fail(active, false, '正在处理私聊');
      if (active.draft || active.gate.consumed) return;
      if (!this.valid(active)) {
        return this.fail(active, false, this.actions.busyReason(active.grant.hop >= 2, active.room) ?? '授权已失效');
      }
      const reply = active.gate.capture(active.grant);
      const interrupted = hasConversationSince(active.room, active.grant.contextThroughSeq);
      if (reply) this.submit(active, reply);
      else if (active.say && !interrupted) {
        this.submit(active, { text: active.say, verified: false });
      }
      else if (interrupted) this.fail(active, false, '新消息开启下一轮');
      else if (active.grant.hop >= 2) this.fail(active, false, '暂不接话');
      else if (active.room.members.length >= 2 && !hasAttemptedPetSpeech(this.host, active.grant.deliveredCursor + 1)) {
        this.fail(active, false, '礼貌让话');
      } else this.fail(active, true, '本轮未输出有效气泡');
    } finally {
      this.context = undefined;
      this.actions.ready();
    }
  }
}
