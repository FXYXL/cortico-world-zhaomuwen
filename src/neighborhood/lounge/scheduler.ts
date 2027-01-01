import { randomUUID } from 'node:crypto';
import {
  DEFAULT_LOUNGE_CONFIG, MAX_LOUNGE_HOP, TURN_ORDER_LABELS, type NeighborhoodBudgetConfig, type LoungeRoundTrace,
  type LoungeRoomState, type LoungeTraceStep, type PublicMessage, type PublicPetCard, type TurnGrant,
} from '../shared-types.ts';

type Round = {
  room: LoungeRoomState;
  trace: LoungeRoundTrace;
  queue: string[];
  named: Set<string>;
  spoken: string[];
  passed: string[];
  unavailable: Set<string>;
  busySince: Map<string, number>;
  followUps: number;
  nextHop?: number;
  manualHop?: number;
  current?: TurnGrant;
  issuedAt?: number;
  timer?: ReturnType<typeof setTimeout>;
  retryTimer?: ReturnType<typeof setTimeout>;
};

const TRANSIENT_BUSY_REASONS = new Set(['正在处理私聊', '正在处理邻里动态', '正在回应主人']);
const TRANSIENT_BUSY_WAIT_MS = 28_000;
const TRANSIENT_BUSY_RETRY_MS = 1_500;

type Eligibility = { bootId: string } | { reason: string };

function mentions(text: string, members: PublicPetCard[]) {
  const names = ['大家', ...members.map(m => m.displayName)].sort((a, b) => b.length - a.length);
  const matches = new Set<string>();
  for (const { index } of text.matchAll(/@/g)) {
    const rest = text.slice(index + 1);
    const name = names.find(n => rest.startsWith(n) && !/^[\p{L}\p{N}\p{M}_]/u.test(rest.slice(n.length)));
    if (name) matches.add(name);
  }
  return new Set(members.filter(m => matches.has('大家') || matches.has(m.displayName)).map(m => m.peerId));
}

/** 未显式 @ 时识别口语直呼其名的成员，长名称优先占位避免短名误命中。 */
function informalNames(text: string, members: PublicPetCard[]) {
  const normalized = text.toLowerCase();
  const occupied = new Uint8Array(normalized.length);
  const hitNames = new Set<string>();
  const uniqueNames = [...new Set(members.map(m => m.displayName).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  for (const name of uniqueNames) {
    const needle = name.toLowerCase();
    let from = 0;
    while (from < normalized.length) {
      const idx = normalized.indexOf(needle, from);
      if (idx < 0) break;
      let overlaps = false;
      for (let i = idx; i < idx + needle.length; i++) {
        if (occupied[i]) { overlaps = true; break; }
      }
      if (!overlaps) {
        for (let i = idx; i < idx + needle.length; i++) occupied[i] = 1;
        hitNames.add(name);
      }
      from = idx + needle.length;
    }
  }
  return new Set(members.filter(m => hitNames.has(m.displayName)).map(m => m.peerId));
}

// 轨迹和跳过记录只发布已知状态，不转发宿主异常、模型正文或自定义忙碌详情。
const publicReasons = new Set([
  '邻里已暂停', '邻里未就绪', '未开启客厅权限', '已静音', '未开启唤醒', '未开启自动接话', '离线',
  '忙碌中', '正在睡觉', '专注护盾中', '正在组织主动开口', '正在处理私聊', '正在处理邻里动态', '刚在私聊中', '正在回应主人',
  '熔断冷静期', '已达今日唤醒上限', '已达今日自动搭话上限', '自动搭话冷却中', '重复授权',
  '正在其他轮次发言', '授权已失效', '会话已交接', '发言已中止', '发言超时', '整轮超时', '草稿确认超时',
  '草稿已丢弃', '宿主游标无效', '投递失败', '事件未送达', '本轮未输出有效气泡', '礼貌让话', '暂不接话',
  '暂时无法发言', '手动结束本轮', '新消息开启下一轮', '成员已变更', '会话已结束', '已达单轮最大接话次数',
]);

export class TurnScheduler {
  private rounds = new Map<string, Round>();
  private offset = new Map<string, number>();
  private hostBoot: string;
  private eligible: (room: LoungeRoomState, peer: string, auto: boolean) => Eligibility;
  private issue: (room: LoungeRoomState, grant?: TurnGrant, nextOwner?: PublicMessage) => void;
  private getConfig: () => NeighborhoodBudgetConfig;

  constructor(hostBoot: string, eligible: TurnScheduler['eligible'], issue: TurnScheduler['issue'],
    getConfig: TurnScheduler['getConfig'] = () => DEFAULT_LOUNGE_CONFIG) {
    this.hostBoot = hostBoot;
    this.eligible = eligible;
    this.issue = issue;
    this.getConfig = getConfig;
  }

  begin(room: LoungeRoomState, owner: PublicMessage, deferred = false) {
    this.cancel(room.roomId, '新消息开启下一轮');
    const { turnOrderMode: mode, fixedSpeakerOrder } = { ...DEFAULT_LOUNGE_CONFIG, ...this.getConfig() };
    const ids = new Set(room.members.map(m => m.peerId));
    const explicit = new Set(owner.mentionPeerIds?.filter(id => ids.has(id)));
    const named = explicit.size ? explicit : mentions(owner.text, room.members);
    let ordered = room.members.map(m => m.peerId).filter(id => owner.role !== 'companion' || id !== owner.authorId);
    if (mode === 'fixed') {
      const rank = new Map(fixedSpeakerOrder.map((id, i) => [id, i]));
      ordered.sort((a, b) => (rank.get(a) ?? rank.size) - (rank.get(b) ?? rank.size));
    } else if (mode === 'mention_only') {
      ordered = ordered.filter(id => named.has(id));
    } else if (ordered.length) {
      const first = mode === 'random' ? Math.floor(Math.random() * ordered.length)
        : (this.offset.get(room.roomId) ?? 0) % ordered.length;
      if (mode === 'round_robin') this.offset.set(room.roomId, first + 1);
      ordered = ordered.slice(first).concat(ordered.slice(0, first));
    }
    if (named.size) {
      ordered.sort((a, b) => Number(named.has(b)) - Number(named.has(a)));
    } else if (mode !== 'mention_only' && ordered.length > 1) {
      const direct = informalNames(owner.text, room.members.filter(m => ordered.includes(m.peerId)));
      if (direct.size > 0 && direct.size < ordered.length) {
        ordered.sort((a, b) => Number(direct.has(b)) - Number(direct.has(a)));
      }
    }
    const spoken = owner.role === 'companion' && room.members.some(m => m.peerId === owner.authorId) ? [owner.authorId] : [];
    const round = this.start(room, owner.rootId, TURN_ORDER_LABELS[mode], ordered, named, spoken);
    if (mode === 'mention_only' && !ordered.length) return this.end(round, '仅回应点名模式（未点名成员）');
    if (!deferred) this.advance(room);
  }

  continueOnce(room: LoungeRoomState, last: PublicMessage) {
    const memberIds = new Set(room.members.map(m => m.peerId));
    const spoken: string[] = [];
    for (const msg of room.messages) {
      if (msg.rootId !== last.rootId || msg.role !== 'companion' || !memberIds.has(msg.authorId)) continue;
      const idx = spoken.indexOf(msg.authorId);
      if (idx >= 0) spoken.splice(idx, 1);
      spoken.push(msg.authorId);
    }
    const queue = room.members.map(m => m.peerId).filter(id => id !== last.authorId);
    const round = this.start(room, last.rootId, '手动续聊', queue, new Set(), spoken);
    round.manualHop = Math.min(MAX_LOUNGE_HOP, Math.max(2, last.hop + 1));
    this.advance(room);
  }

  private start(room: LoungeRoomState, rootId: string, modeLabel: string, queue: string[], named: Set<string>, spoken: string[] = []): Round {
    const trace: LoungeRoundTrace = { rootId, modeLabel, startedAt: Date.now(), steps: [] };
    room.recentTraces = [...(room.recentTraces ?? []).slice(-9), trace];
    const round = { room, trace, queue, named, spoken, passed: [], unavailable: new Set<string>(), busySince: new Map<string, number>(), followUps: 0 };
    this.rounds.set(room.roomId, round);
    return round;
  }

  private record(round: Round, peerId: string, hop: number, status: LoungeTraceStep['status'], reason?: string) {
    const { room, trace } = round;
    const member = room.members.find(p => p.peerId === peerId);
    if (!member) return;
    const at = Date.now();
    const durationMs = round.issuedAt === undefined ? 0 : Math.max(0, at - round.issuedAt);
    const roleLabel = round.manualHop ? '手动续聊' : hop > 1 ? '自动接话' : round.named.has(peerId) ? '点名回应'
      : trace.steps.length ? '顺位回应' : trace.modeLabel.endsWith('先手') ? trace.modeLabel : trace.modeLabel + '先手';
    if (reason && !publicReasons.has(reason)) reason = '暂时无法发言';
    trace.steps.push({ peerId, displayName: member.displayName, hop, roleLabel, status, durationMs, reason });
    if (!reason) return;
    if (hop > 1) round.unavailable.add(peerId);
    const rest = (room.lastSkips ?? []).filter(s => s.peerId !== peerId);
    room.lastSkips = [...rest.slice(-7), { peerId, displayName: member.displayName, reason, at }];
  }

  private end(round: Round, reason: string) {
    this.cancel(round.room.roomId, reason);
    this.issue(round.room);
  }

  private exhausted(round: Round) {
    const reasons = round.trace.steps.filter(s => s.status !== 'spoken').map(s => s.reason);
    if (!reasons.length) return this.end(round, '没有其他可接话成员');
    if (reasons.every(r => r === '未开启自动接话')) return this.end(round, '自动接话已关闭');
    if (reasons.every(r => r && /冷却|上限|熔断/.test(r))) return this.end(round, '所有候选处于冷却或预算限制');
    this.end(round, reasons.every(r => r === reasons[0]) ? reasons[0]! : '没有其他可接话成员');
  }

  advance(room: LoungeRoomState) {
    const round = this.rounds.get(room.roomId);
    if (!round || round.current) return;
    clearTimeout(round.retryTimer);
    round.retryTimer = undefined;
    const config = this.getConfig();
    const deadline = config.roundTimeoutSec > 0 ? round.trace.startedAt + config.roundTimeoutSec * 1000 : Infinity;
    // 首轮逐位邀请。额外接话优先把接力棒交给首轮礼貌让话的伙伴，再按上次发言先后轮换，绝不连续邀请同一位。
    const mentionOnly = round.trace.modeLabel === TURN_ORDER_LABELS.mention_only;
    const lastSpeaker = round.spoken.at(-1);
    const passedCandidates = mentionOnly
      ? []
      : round.passed.filter(id => id !== lastSpeaker && !round.spoken.includes(id) && !round.unavailable.has(id));
    const spokenCandidates = round.spoken.slice(0, -1).filter(id => !round.unavailable.has(id));
    const candidates = [...passedCandidates, ...spokenCandidates];
    const deferredQueue: string[] = [];
    const deferredAuto: string[] = [];
    while (Date.now() < deadline) {
      const auto = !!round.manualHop || (!round.queue.length && !deferredQueue.length);
      if (auto && !round.manualHop) {
        if (!round.spoken.length) return this.exhausted(round);
        if (mentionOnly && round.spoken.length < 2) {
          if (round.trace.steps.some(s => s.status !== 'spoken')) return this.exhausted(round);
          return this.end(round, '仅回应点名模式');
        }
        if (!candidates.length && !deferredAuto.length) {
          if (round.trace.steps.some(s => s.status !== 'spoken')) return this.exhausted(round);
          return this.end(round, '全员已回应');
        }
        if (!config.maxFollowUpsPerRound) return this.end(round, '自动接话已关闭');
        if (round.followUps >= config.maxFollowUpsPerRound) return this.end(round, '已达额外接话上限');
        if ((round.nextHop ?? (round.followUps + 2)) > MAX_LOUNGE_HOP) return this.end(round, '已达单轮最大接话次数');
      }
      const fromQueue = Boolean(round.manualHop || !auto);
      const peer = fromQueue ? round.queue.shift() : candidates.shift();
      if (!peer) {
        const waiting = fromQueue ? deferredQueue : deferredAuto;
        if (waiting.length) {
          if (fromQueue) round.queue.unshift(...waiting);
          const now = Date.now();
          const minRemaining = Math.min(...waiting.map(id => {
            const since = round.busySince.get(id) ?? now;
            return Math.max(0, since + TRANSIENT_BUSY_WAIT_MS - now);
          }), Math.max(0, deadline - now));
          const waitMs = Math.max(150, Math.min(TRANSIENT_BUSY_RETRY_MS, minRemaining));
          round.retryTimer = setTimeout(() => {
            round.retryTimer = undefined;
            this.advance(room);
          }, waitMs);
          round.retryTimer.unref();
          return;
        }
        return this.exhausted(round);
      }
      const hop = round.manualHop ?? (auto ? (round.nextHop ?? (round.followUps + 2)) : 1);
      const result = this.eligible(room, peer, auto);
      if ('reason' in result) {
        const now = Date.now();
        if (room.members.length >= 2 && TRANSIENT_BUSY_REASONS.has(result.reason)) {
          const since = round.busySince.get(peer) ?? now;
          if (!round.busySince.has(peer)) round.busySince.set(peer, since);
          if (now - since < TRANSIENT_BUSY_WAIT_MS && now + 200 < deadline) {
            if (fromQueue) deferredQueue.push(peer);
            else deferredAuto.push(peer);
            continue;
          }
        }
        round.busySince.delete(peer);
        this.record(round, peer, hop, 'skipped', result.reason);
        continue;
      }
      if (deferredQueue.length) round.queue.push(...deferredQueue);
      round.issuedAt = Date.now();
      const grant: TurnGrant = {
        roomId: room.roomId, rootId: round.trace.rootId, speakerId: peer, grantId: randomUUID(),
        bootId: result.bootId, hostBootId: this.hostBoot, hop, ...(round.manualHop && { manualContinue: true }),
        contextThroughSeq: room.roomSeq, expiresAt: Math.min(round.issuedAt + config.turnTimeoutSec * 1000, deadline),
      };
      round.current = grant;
      round.timer = setTimeout(() => this.finish(room, grant.grantId, false, '发言超时'), grant.expiresAt - Date.now());
      round.timer.unref();
      this.issue(room, grant);
      return;
    }
    for (const peer of round.queue) this.record(round, peer, round.manualHop ?? 1, 'timeout', '整轮超时');
    this.end(round, '整轮超时');
  }

  current(roomId: string) {
    return this.rounds.get(roomId)?.current;
  }

  finish(room: LoungeRoomState, grantId: string, spoken: boolean, reason = '暂时无法发言') {
    const round = this.rounds.get(room.roomId);
    const grant = round?.current;
    if (!round || !grant || grant.grantId !== grantId) return;
    clearTimeout(round.timer);
    const timeout = Date.now() >= grant.expiresAt || reason === '发言超时' || reason === '草稿确认超时';
    if (timeout) spoken = false;
    const now = Date.now();
    const seconds = this.getConfig().roundTimeoutSec;
    const deadline = seconds > 0 ? round.trace.startedAt + seconds * 1000 : Infinity;
    const since = round.busySince.get(grant.speakerId) ?? now;
    const interrupted = room.messages.some(m => m.role === 'owner' && m.roomSeq > grant.contextThroughSeq);
    if (!spoken && !timeout && !interrupted && room.members.length >= 2 && TRANSIENT_BUSY_REASONS.has(reason)
      && now < Math.min(since + TRANSIENT_BUSY_WAIT_MS, deadline)) {
      round.busySince.set(grant.speakerId, since);
      round.current = undefined;
      round.issuedAt = undefined;
      if (round.manualHop || grant.hop === 1) round.queue.unshift(grant.speakerId);
      round.retryTimer = setTimeout(() => this.advance(room),
        Math.min(TRANSIENT_BUSY_RETRY_MS, since + TRANSIENT_BUSY_WAIT_MS - now, deadline - now));
      round.retryTimer.unref();
      return;
    }
    round.busySince.delete(grant.speakerId);
    this.record(round, grant.speakerId, grant.hop, spoken ? 'spoken' : timeout ? 'timeout' : 'skipped',
      spoken ? undefined : timeout && reason !== '草稿确认超时' ? '发言超时' : reason);
    round.current = undefined;
    round.issuedAt = undefined;
    // 插话只替换后续调度。当前一棒无论发布、拒绝还是超时，都先按原轮记账。
    const nextOwner = room.messages.findLast(m => m.role === 'owner');
    if (nextOwner && nextOwner.roomSeq > grant.contextThroughSeq) {
      this.cancel(room.roomId, '新消息开启下一轮');
      this.issue(room, undefined, nextOwner);
      return;
    }
    if (spoken) {
      round.passed = round.passed.filter(id => id !== grant.speakerId);
      round.spoken = [...round.spoken.filter(id => id !== grant.speakerId), grant.speakerId];
      if (round.manualHop) {
        const config = this.getConfig();
        const hasOtherMembers = room.members.some(m => m.peerId !== grant.speakerId);
        if (config.maxFollowUpsPerRound > 0 && grant.hop < MAX_LOUNGE_HOP && hasOtherMembers) {
          // 手动续聊有人开口后平滑接回自动接话循环，未发过言的在场伙伴也可顺位接话。
          round.manualHop = undefined;
          round.queue = [];
          round.nextHop = grant.hop + 1;
          for (const member of room.members) {
            if (member.peerId !== grant.speakerId && !round.spoken.includes(member.peerId)
              && !round.unavailable.has(member.peerId) && !round.passed.includes(member.peerId)) {
              round.passed.push(member.peerId);
            }
          }
        } else {
          return this.end(round, '已完成手动续聊');
        }
      } else if (grant.hop >= 2) {
        round.followUps++;
        round.nextHop = grant.hop + 1;
      }
    } else if (grant.hop === 1 && !round.manualHop && reason === '礼貌让话') {
      if (!round.passed.includes(grant.speakerId)) round.passed.push(grant.speakerId);
    } else if (grant.hop >= 2 && !round.manualHop) {
      round.passed = round.passed.filter(id => id !== grant.speakerId);
      if (!timeout && !/冷却|上限|熔断|未开启自动接话/.test(reason)) {
        return this.end(round, round.trace.steps.at(-1)?.reason ?? '接话已跳过');
      }
    }
    this.advance(room);
  }

  /** 当伙伴结束短瞬态忙（如结束私聊/读完明信片）时提前唤醒处于缓冲等待的轮次。 */
  poke(roomId?: string) {
    for (const [id, round] of this.rounds) {
      if (roomId && id !== roomId) continue;
      if (!round.current && round.retryTimer) this.advance(round.room);
    }
  }

  forget(roomId: string) {
    this.cancel(roomId);
    this.offset.delete(roomId);
  }

  cancel(roomId: string, reason = '成员已变更') {
    const round = this.rounds.get(roomId);
    if (!round) return;
    clearTimeout(round.timer);
    clearTimeout(round.retryTimer);
    if (round.current) this.record(round, round.current.speakerId, round.current.hop, 'skipped', reason);
    round.trace.endedAt = Date.now();
    round.trace.stopReason = reason;
    this.rounds.delete(roomId);
  }
}
