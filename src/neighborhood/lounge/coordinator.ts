import { randomUUID } from 'node:crypto';
import type { ActivityBinding, LoungeInviteStatus, LoungeRoomState, PublicImageAttachment, PublicMessage, TurnGrant } from '../shared-types.ts';
import { MAX_LOUNGE_HOP, NEIGHBORHOOD_BUDGET_RANGES, ROUND_CONTINUE_WINDOW_MS } from '../shared-types.ts';
import { archiveRoom } from './archive.ts';
import { plain, speech, type ActivityReceipt, type FridgeEvent, type MailEvent, type WireEvent } from '../protocol.ts';
import { publicName } from '../public-text.ts';
import { uuid } from '../store.ts';
import type { Transport } from '../transport.ts';
import { hasConversationSince, isConversation, LocalSpeaker, retainRecentMessages, type Reply, type SpeakerHost } from './speaker.ts';
import type { FigureVocabLookup } from '../figure-vocab.ts';
import { TurnScheduler } from './scheduler.ts';

const maxGrantMs = NEIGHBORHOOD_BUDGET_RANGES.turnTimeoutSec[1] * 1000 + 5000;
type ScopedInvite = LoungeInviteStatus & { inviteToken?: string };
type InvitedRoom = LoungeRoomState & { inviteToken?: string };

type OwnerAck = Extract<WireEvent, { kind: 'owner_ack' }>;
function isTopic(m: PublicMessage) {
  return m.role === 'owner' || (m.role === 'companion' && m.id === m.rootId && m.hop === 1);
}

// 迟到的授权只能跨过连续、由房主发布的系统条，缺页或未来序号不能当成静默。
function sameConversation(room: LoungeRoomState, seq: number) {
  if (seq === room.roomSeq) return true;
  if (seq > room.roomSeq || hasConversationSince(room, seq)) return false;
  const newer = room.messages.filter(m => m.roomSeq > seq);
  return newer.length === room.roomSeq - seq && newer.every(m => m.authorId === room.hostId);
}

type OwnerRequest = Extract<WireEvent, { kind: 'owner_request' }>;

type Options = {
  busyReason(auto: boolean): string | undefined;
  activity(binding: ActivityBinding): { hostId: string; peerIds: string[]; revision: number; actor?: string; targetPeerId?: string } | undefined;
  onClose?(roomId: string): void;
  onMessage?(room: LoungeRoomState): void;
  sceneHeader?(room: LoungeRoomState): string | undefined;
  petSayScripts?(): string[];
  figureVocab?: FigureVocabLookup;
  change(): void;
  error(error: unknown): void;
};

export class LoungeCoordinator {
  readonly speaker: LocalSpeaker;
  readonly rooms = new Map<string, LoungeRoomState>();
  private transport: Transport;
  private options: Options;
  private scheduler: TurnScheduler;
  private inFlight = new WeakMap<LoungeRoomState, { grantId: string; through: number; messages: PublicMessage[] }>();
  private lastAnnouncement = new WeakMap<LoungeRoomState, number>();
  private pending = new Map<string, PublicMessage | TurnGrant>();
  private retry?: ReturnType<typeof setTimeout>;
  private paused = false;
  private requests = new Map<string, { host: string; roomId: string; done(error?: string, pending?: boolean): void }>();
  private replies = new Map<string, { ack: OwnerAck; expiresAt: number }>();

  constructor(transport: Transport, host: SpeakerHost, options: Options) {
    this.transport = transport;
    this.options = options;
    const local = transport.store.local;
    this.paused = local.read('paused.json', false);
    for (const id of local.list('rooms')) {
      if (id === 'archive') continue;
      const room = local.read<LoungeRoomState | null>('rooms/' + uuid(id) + '/room.json', null);
      if (!room) continue;
      const trace = room.recentTraces?.at(-1);
      if (trace && trace.endedAt === undefined) {
        trace.endedAt = Date.now();
        trace.stopReason = '会话已结束';
        this.persist(room);
      } else this.rooms.set(id, room);
    }
    this.scheduler = new TurnScheduler(this.me.bootId,
      (room, peer, auto) => this.eligible(room, peer, auto),
      (room, grant, nextOwner) => this.issue(room, grant, nextOwner), () => this.speaker.budget.getConfig());
    this.speaker = new LocalSpeaker(transport.store, host, {
      media: transport.media,
      petSayScripts: options.petSayScripts,
      figureVocab: options.figureVocab,
      busyReason: (auto, room) => this.isPaused ? '邻里已暂停' : options.busyReason(auto) ?? this.permissionReason(room, auto),
      sceneHeader: options.sceneHeader,
      valid: grant => this.valid(grant),
      manual: room => this.requiresConfirmation(room),
      finish: (grant, reply, reason) => this.finish(grant, reply, reason),
      ready: () => {
        if (this.pending.size) this.drain();
        options.change();
      },
      change: options.change,
    });
  }

  private get me() {
    return this.transport.store.identity;
  }

  get isPaused() {
    return this.paused || this.transport.conflict;
  }

  pause(value: boolean) {
    this.paused = value;
    this.transport.store.local.write('paused.json', value);
    if (value) this.reset();
    this.transport.refreshPresence();
    this.options.change();
  }

  private bound(peer: string) {
    return this.transport.pairing.list().some(p => p.peerId === peer);
  }

  private allowed(peer: string) {
    return this.bound(peer) && this.transport.pairing.get(peer).lounge;
  }

  private permissionReason(room: LoungeRoomState, auto: boolean) {
    for (const { peerId } of room.members) {
      if (peerId === this.me.peerId || !this.bound(peerId)) continue;
      const p = this.transport.pairing.get(peerId);
      if (!p.lounge) return '未开启客厅权限';
      if (peerId === room.hostId && p.muted) return '已静音';
      if (peerId === room.hostId && !p.wake) return '未开启唤醒';
      if (auto && !p.autoReply) return '未开启自动接话';
    }
  }

  private eligible(room: LoungeRoomState, peer: string, auto: boolean) {
    if (this.isPaused) return { reason: '邻里已暂停' };
    if (peer === this.me.peerId) {
      const reason = this.options.busyReason(auto) ?? this.permissionReason(room, auto);
      return reason ? { reason } : { bootId: this.me.bootId };
    }
    if (!this.allowed(peer)) return { reason: '未开启客厅权限' };
    const p = this.transport.pairing.get(peer);
    if (p.muted) return { reason: '已静音' };
    if (!p.wake) return { reason: '未开启唤醒' };
    if (auto && !p.autoReply) return { reason: '未开启自动接话' };
    const status = this.transport.peerStatus(peer);
    if (!status.bootId || status.busyReason) return { reason: status.busyReason || '离线' };
    return { bootId: status.bootId };
  }

  // 授权只使用发棒时的公开上下文。连续插话即使挤出最近六十四条，也不改变这一棒的内容。
  private grantContext(room: LoungeRoomState, grant: TurnGrant) {
    const held = this.inFlight.get(room);
    if (held?.grantId === grant.grantId && held.through === room.roomSeq) return held.messages;
    if (room.roomSeq === grant.contextThroughSeq) return room.messages;
    if (sameConversation(room, grant.contextThroughSeq)) {
      return room.messages.filter(m => m.roomSeq <= grant.contextThroughSeq);
    }
  }

  private valid(grant: TurnGrant) {
    const room = this.rooms.get(grant.roomId);
    if (!room || this.isPaused || room.thinking !== this.me.peerId || grant.speakerId !== this.me.peerId
      || grant.bootId !== this.me.bootId || grant.expiresAt <= Date.now()
      || !Number.isInteger(grant.hop) || grant.hop < 1 || grant.hop > MAX_LOUNGE_HOP
      || grant.expiresAt > Date.now() + maxGrantMs || !room.members.some(m => m.peerId === this.me.peerId)) return false;
    const context = this.grantContext(room, grant);
    if (!context) return false;
    const owner = context.findLast(isTopic);
    const last = context.findLast(m => isConversation(m) && m.rootId === grant.rootId);
    if (!last) return false;
    const replies = context.filter(m => m.rootId === grant.rootId && m.role === 'companion' && isConversation(m));
    if (grant.manualContinue) {
      const trace = room.recentTraces?.at(-1);
      if (!trace || trace.rootId !== last.rootId || trace.modeLabel !== '手动续聊' || trace.endedAt !== undefined
        || last.authorId === this.me.peerId || grant.hop !== Math.min(MAX_LOUNGE_HOP, Math.max(2, last.hop + 1))) return false;
    } else if (grant.hop >= 2) {
      const trace = room.recentTraces?.at(-1);
      const continuedFromManual = trace?.rootId === grant.rootId && trace.modeLabel === '手动续聊' && trace.endedAt === undefined;
      if (!continuedFromManual && (!owner || owner.rootId !== grant.rootId)) return false;
      const lastReply = replies.at(-1);
      if (room.members.length < 2 || !lastReply || lastReply.authorId === this.me.peerId
        || lastReply.hop !== grant.hop - 1) return false;
    } else if (!owner || owner.rootId !== grant.rootId) return false;
    else if (replies.some(m => m.hop !== 1 || m.authorId === this.me.peerId)) return false;
    if (room.hostId === this.me.peerId) {
      if (this.scheduler.current(room.roomId)?.grantId !== grant.grantId) return false;
    } else {
      const found = this.transport.store.discover(room.hostId);
      if (found.length !== 1 || found[0].bootId !== grant.hostBootId) return false;
    }
    return !this.permissionReason(room, grant.hop >= 2);
  }

  private persist(room: LoungeRoomState) {
    const { roomId, hostId, roomSeq, messages, members, lastSkips, binding, recentTraces, joiningSince, autoInvited, inviteExpiresAt, initialInvitees } = room;
    this.transport.store.local.write('rooms/' + roomId + '/room.json', {
      roomId, hostId, roomSeq, messages, members, lastSkips, binding, recentTraces, joiningSince, autoInvited, inviteExpiresAt, initialInvitees,
      customName: room.customName, inviteStates: room.inviteStates, inviteToken: (room as InvitedRoom).inviteToken,
    });
    this.rooms.set(roomId, room);
  }

  private room(id: string) {
    const room = this.rooms.get(uuid(id));
    if (!room) throw new Error('客厅不存在');
    return room;
  }

  private send(peer: string, event: WireEvent) {
    try {
      // 实时与补发统一保留序号，隐藏图片、图注和原文。
      const visible = (m: PublicMessage): PublicMessage => m.imageAudience && !m.imageAudience.includes(peer)
        ? { id: m.id, roomSeq: m.roomSeq, rootId: m.rootId, role: m.role, hop: m.hop,
          authorId: m.authorId, sentAt: m.sentAt, text: '（仅原分享对象可见）' } : m;
      if (event.kind === 'message') event = { ...event, message: visible(event.message) };
      if (event.kind === 'room_sync') event = { ...event, messages: event.messages.map(visible) };
      this.transport.send(peer, event);
    } catch (error) {
      this.options.error(error);
    }
  }

  private broadcast(room: LoungeRoomState, event: WireEvent) {
    for (const member of room.members) {
      if (member.peerId !== this.me.peerId && this.allowed(member.peerId)) this.send(member.peerId, event);
    }
    this.options.change();
  }

  renameRoom(id: string, value: unknown) {
    const room = this.room(id);
    if (room.hostId !== this.me.peerId || room.binding || this.isPaused) throw new Error('仅公共客厅房主可改名');
    if (typeof value !== 'string') throw new Error('请提供客厅名称');
    const name = value.trim() ? publicName(value, 24) : '';
    room.customName = name || undefined;
    this.persist(room);
    this.broadcast(room, { kind: 'room_rename', roomId: id, name });
    return room;
  }

  rename(peer: string, displayName: string) {
    for (const room of this.rooms.values()) {
      const member = room.members.find(p => p.peerId === peer);
      if (!member) continue;
      member.displayName = displayName;
      for (const skip of room.lastSkips ?? []) if (skip.peerId === peer) skip.displayName = displayName;
      this.persist(room);
      if (room.hostId === this.me.peerId) this.members(room);
    }
  }

  activityRoom(binding: ActivityBinding) {
    return [...this.rooms.values()].find(r => r.binding?.kind === binding.kind && r.binding.activityId === binding.activityId);
  }

  closeActivityRoom(binding: ActivityBinding) {
    const room = this.activityRoom(binding);
    if (!room) return;
    if (room.hostId === this.me.peerId && !this.transport.conflict) this.broadcast(room, { kind: 'close', roomId: room.roomId });
    this.drop(room);
  }

  // 先发活动状态，再发成员和短前情。新成员只接收本次活动的公开消息。
  syncActivityRoom(binding: ActivityBinding, memberPeerIds: string[], accepted?: string) {
    const session = this.options.activity(binding);
    if (this.isPaused || session?.hostId !== this.me.peerId) return;
    const old = this.activityRoom(binding);
    const previous = new Set(old?.members.map(p => p.peerId));
    const { peerId, displayName } = this.me;
    const members = [{ peerId, displayName }];
    for (const id of new Set(memberPeerIds)) {
      if (id === peerId || !session.peerIds.includes(id) || !this.allowed(id)) continue;
      const status = this.transport.peerStatus(id);
      if (status.online ? !status.lounge : id !== accepted && !previous.has(id)) continue;
      members.push({ peerId: id, displayName: this.transport.pairing.binding(id).displayName });
    }
    if (members.length < 2) return this.closeActivityRoom(binding);
    if (old && members.length === previous.size && members.every(p => previous.has(p.peerId))) return old;
    const room: LoungeRoomState = old ?? {
      roomId: randomUUID(), binding, hostId: peerId, members: [], roomSeq: 0, messages: [],
    };
    this.speaker.clearTopics(room.roomId);
    this.cancel(room);
    for (const id of previous) {
      if (!members.some(p => p.peerId === id) && this.bound(id)) this.send(id, { kind: 'close', roomId: room.roomId });
    }
    room.members = members;
    room.lastSkips = [];
    this.persist(room);
    this.members(room);
    for (const member of members.slice(1)) {
      if (!previous.has(member.peerId)) {
        for (const message of room.messages.slice(-6)) this.send(member.peerId, { kind: 'message', roomId: room.roomId, message });
      }
    }
    return room;
  }

  private members(room: LoungeRoomState, peer?: string) {
    const event: WireEvent = { kind: 'members', roomId: room.roomId, customName: room.customName, binding: room.binding, members: room.members,
      thinking: room.thinking, thinkingExpiresAt: room.thinkingExpiresAt,
      lastSkips: room.lastSkips, recentTraces: room.recentTraces };
    // 大房间只补发通信帧装得下的最近轨迹，接收方保留已经同步过的旧轮次。
    while (event.recentTraces && event.recentTraces.length > 1 && Buffer.byteLength(JSON.stringify(event)) > 44 * 1024) {
      event.recentTraces = event.recentTraces.slice(1);
    }
    if (peer) this.send(peer, event);
    else this.broadcast(room, event);
  }

  private syncRoom(room: LoungeRoomState, peer: string) {
    this.members(room, peer);
    this.send(peer, { kind: 'room_sync', roomId: room.roomId, messages: room.messages.slice(-6) });
  }

  private discardInvite(room: LoungeRoomState, now: number) {
    if (!room.autoInvited || room.members.length) return false;
    if ((room.inviteExpiresAt ?? 0) > now && this.allowed(room.hostId) && !this.transport.pairing.get(room.hostId).muted) return false;
    this.drop(room);
    return true;
  }

  onPeerOnline(peer: string) {
    for (const room of this.rooms.values()) if (room.hostId === peer) this.discardInvite(room, Date.now());
    if (this.isPaused || !this.allowed(peer)) return;
    if (this.transport.peerStatus(peer).lounge === false) {
      for (const room of this.rooms.values()) if (room.hostId === peer && !room.members.length) this.drop(room);
      return;
    }
    for (const room of this.rooms.values()) {
      if (room.hostId === this.me.peerId && room.members.some(p => p.peerId === peer)) this.syncRoom(room, peer);
      if (room.hostId === peer && !room.binding && !room.members.length) {
        this.send(peer, { kind: 'join', roomId: room.roomId, inviteToken: (room as InvitedRoom).inviteToken });
      }
    }
  }

  tick(now: number) {
    for (const [id, reply] of this.replies) if (reply.expiresAt <= now) this.replies.delete(id);
    for (const room of this.rooms.values()) {
      if (this.discardInvite(room, now)) continue;
      this.refreshInviteStates(room, now);
      if (!room.thinking || !room.thinkingExpiresAt || room.thinkingExpiresAt > now) continue;
      if (room.hostId === this.me.peerId && this.scheduler.current(room.roomId)) continue;
      delete room.thinking;
      delete room.thinkingExpiresAt;
      this.inFlight.delete(room);
      this.pending.delete(room.roomId);
      this.speaker.expire(room.roomId);
      this.options.change();
    }
  }

  create(peerIds: string[] = [], autoInvite = false, scoped = false) {
    if (this.isPaused || !Array.isArray(peerIds) || peerIds.length > 31 || peerIds.some(p => !this.allowed(p))) {
      throw new Error('邻里已暂停或成员无权加入');
    }
    const uniquePeers = [...new Set(peerIds)];
    const { peerId, displayName } = this.me;
    const room: LoungeRoomState = {
      roomId: randomUUID(), hostId: peerId, members: [{ peerId, displayName }], messages: [], roomSeq: 0,
    };
    if (uniquePeers.length) room.initialInvitees = uniquePeers;
    if (scoped) room.inviteStates = [];
    this.transport.store.local.write('rooms/' + room.roomId + '/allowed.json', uniquePeers);
    this.persist(room);
    if (autoInvite && uniquePeers.length) {
      const expiresAt = Date.now() + 30_000;
      for (const peer of uniquePeers) {
        if (!this.transport.pairing.get(peer).muted) {
          this.send(peer, { kind: 'room_invite', roomId: room.roomId, expiresAt });
        }
      }
    }
    this.options.change();
    return room;
  }

  private refreshInviteStates(room: LoungeRoomState, now: number) {
    let changed = false;
    for (const invite of room.inviteStates ?? []) {
      if (invite.state !== 'invited') continue;
      const status = this.transport.peerStatus(invite.peerId);
      if (!this.allowed(invite.peerId) || this.transport.pairing.get(invite.peerId).muted || (status.online && status.lounge !== true)) {
        Object.assign(invite, { state: 'revoked', reason: '客厅邀请权限已撤销' });
      } else if ((invite.expiresAt ?? 0) <= now) {
        Object.assign(invite, { state: 'expired', reason: '客厅邀请已过期' });
      } else continue;
      changed = true;
    }
    if (changed) {
      this.persist(room);
      this.options.change();
    }
  }

  inviteScoped(room: LoungeRoomState, candidates: Array<Pick<LoungeInviteStatus, 'peerId' | 'displayName' | 'visitId'>>) {
    if (!room.inviteStates || this.rooms.get(room.roomId) !== room || room.hostId !== this.me.peerId) throw new Error('客厅邀请已失效');
    const states = room.inviteStates as ScopedInvite[];
    if (new Set([...states.map(s => s.peerId), ...candidates.map(s => s.peerId)]).size > 31) throw new Error('公共客厅最多允许 31 位邻居。');
    const results: LoungeInviteStatus[] = [];
    for (const candidate of candidates) {
      const old = states.findIndex(s => s.peerId === candidate.peerId);
      if (room.members.some(m => m.peerId === candidate.peerId)) continue;
      const status = this.transport.peerStatus(candidate.peerId);
      const scoped = status.online && status.scopedRoomInviteCap;
      const entry: ScopedInvite = { ...candidate, state: 'invited', expiresAt: Date.now() + 30_000,
        ...(scoped && { inviteToken: randomUUID() }) };
      if (old < 0) states.push(entry);
      else if (scoped) states[old] = entry;
      else {
        results.push({ ...candidate, state: 'failed', reason: '对方版本暂不支持安全重发客厅邀请' });
        continue;
      }
      try {
        if (!this.allowed(entry.peerId) || this.transport.pairing.get(entry.peerId).muted || !status.online || status.lounge !== true) {
          throw new Error('伙伴离线或未开启公共客厅权限');
        }
        this.persist(room);
        this.transport.send(entry.peerId, { kind: 'room_invite', roomId: room.roomId, expiresAt: entry.expiresAt!, inviteToken: entry.inviteToken });
      } catch (error) {
        entry.state = 'failed';
        entry.reason = error instanceof Error ? error.message : '客厅邀请未能送出';
        this.persist(room);
      }
      results.push(entry);
    }
    this.persist(room);
    this.options.change();
    return results;
  }

  /** 房主向公共客厅追加邀请或重发邀请：仅在收到对方 join 确认后才计入在场成员。 */
  invite(roomId: string, peerIds: string[]) {
    const room = this.room(roomId);
    if (room.hostId !== this.me.peerId || room.binding) throw new Error('仅公共客厅房主可邀请邻居。');
    if (this.isPaused || !Array.isArray(peerIds) || !peerIds.length) throw new Error('请选择要邀请的在线邻居。');
    const unique = [...new Set(peerIds)];
    if (unique.some(p => p === this.me.peerId || !this.allowed(p))) throw new Error('所选邻居未开启客厅权限或无效。');
    if (room.inviteStates) {
      this.inviteScoped(room, unique.map(peerId => ({ peerId, displayName: this.transport.pairing.binding(peerId).displayName })));
      return room;
    }
    const existing = this.transport.store.local.read<string[]>('rooms/' + room.roomId + '/allowed.json', []);
    const merged = [...new Set([...existing, ...unique])];
    if (merged.length > 31) throw new Error('公共客厅最多允许 31 位邻居。');
    this.transport.store.local.write('rooms/' + room.roomId + '/allowed.json', merged);
    const expiresAt = Date.now() + 30_000;
    for (const peer of unique) {
      if (room.members.some(m => m.peerId === peer)) continue;
      if (this.transport.pairing.get(peer).muted) continue;
      this.send(peer, { kind: 'room_invite', roomId: room.roomId, expiresAt });
    }
    this.options.change();
    return room;
  }

  openPublic(peerIds: string[]) {
    return this.create(peerIds, true);
  }

  join(roomId: string, hostId: string) {
    if (this.isPaused || !this.allowed(hostId) || this.rooms.has(uuid(roomId))) throw new Error('无法加入客厅');
    const room: LoungeRoomState = { roomId, hostId, joiningSince: Date.now(), members: [], roomSeq: 0, messages: [] };
    this.persist(room);
    try {
      this.transport.send(hostId, { kind: 'join', roomId });
    } catch (error) {
      this.drop(room);
      throw error;
    }
    this.options.change();
    return room;
  }

  private drop(room: LoungeRoomState) {
    for (const request of this.requests.values()) if (request.roomId === room.roomId) request.done('客厅已关闭');
    archiveRoom(this.transport.store.local, room, true);
    this.pending.delete(room.roomId);
    this.scheduler.forget(room.roomId);
    this.speaker.forget(room.roomId);
    this.rooms.delete(room.roomId);
    this.transport.store.local.remove('rooms/' + room.roomId + '/room.json');
    if (!room.binding && room.hostId === this.me.peerId) this.options.onClose?.(room.roomId);
    this.options.change();
  }

  leave(roomId: string) {
    const room = this.room(roomId);
    if (room.binding) throw new Error('请从活动卡片离席或离队');
    if (room.hostId === this.me.peerId) this.broadcast(room, { kind: 'close', roomId });
    else this.send(room.hostId, { kind: 'leave', roomId });
    this.drop(room);
  }

  private eject(room: LoungeRoomState, peer: string) {
    if (room.binding && room.members.length <= 2) return this.drop(room);
    room.lastSkips = room.lastSkips?.filter(p => p.peerId !== peer);
    this.cancel(room);
    delete room.initialInvitees;
    room.members = room.members.filter(m => m.peerId !== peer);
    const invite = room.inviteStates?.find(s => s.peerId === peer && s.state === 'joined');
    if (invite) Object.assign(invite, { state: 'revoked', reason: '伙伴已离开客厅' });
    this.persist(room);
    this.members(room);
  }

  revoke(peer: string, notify = false) {
    for (const room of this.rooms.values()) {
      const invite = room.inviteStates?.find(s => s.peerId === peer && s.state === 'invited');
      if (invite) {
        Object.assign(invite, { state: 'revoked', reason: '客厅邀请权限已撤销' });
        this.persist(room);
        if (notify) this.send(peer, { kind: 'close', roomId: room.roomId });
      }
      if (room.hostId === peer) {
        if (notify) this.send(peer, { kind: 'leave', roomId: room.roomId });
        this.drop(room);
      } else if (room.hostId === this.me.peerId && room.members.some(p => p.peerId === peer)) {
        if (notify) this.send(peer, { kind: 'close', roomId: room.roomId });
        this.eject(room, peer);
      }
    }
  }

  history(roomId: string, before = Number.MAX_SAFE_INTEGER, limit = 50) {
    const room = this.room(roomId);
    if (!Number.isSafeInteger(before) || !Number.isSafeInteger(limit)) throw new Error('非法分页');
    const result: PublicMessage[] = [];
    for (let seq = Math.min(before - 1, room.roomSeq); seq > 0 && result.length < Math.min(100, limit); seq--) {
      const message = this.transport.store.local.read<PublicMessage | null>('rooms/' + roomId + '/history/' + seq + '.json', null);
      if (!message) break;
      result.unshift(message);
    }
    return result;
  }

  // 主人插话保留原授权供核实旧气泡，现场动态只推进同步序号。
  private advanceInFlight(room: LoungeRoomState, message: PublicMessage) {
    const held = this.inFlight.get(room);
    if (held && message.authorId === room.hostId && message.roomSeq === held.through + 1
      && (message.role === 'owner' || !isConversation(message))) held.through = message.roomSeq;
  }

  private append(room: LoungeRoomState, message: PublicMessage) {
    if (message.roomSeq <= room.roomSeq || (room.roomSeq && message.roomSeq !== room.roomSeq + 1)) return;
    this.transport.store.local.write('rooms/' + room.roomId + '/history/' + message.roomSeq + '.json', message);
    this.advanceInFlight(room, message);
    delete room.initialInvitees;
    retainRecentMessages(room, [...room.messages, message]);
    room.roomSeq = message.roomSeq;
    this.persist(room);
    this.transport.media.remember(room.roomId, message,
      room.members.find(m => m.peerId === (message.ownerPeerId ?? message.authorId))?.displayName);
    this.options.onMessage?.(room);
    if (room.hostId === this.me.peerId) this.broadcast(room, { kind: 'message', roomId: room.roomId, message });
    else this.options.change();
  }

  // 联动只认房主已经采纳的活动版本，双方共用冷却，手动发言不受影响。
  private announce(room: LoungeRoomState, peer: string, revision: number, text: string) {
    const session = room.binding && this.options.activity(room.binding);
    const now = Date.now();
    if (!session || revision !== session.revision || (peer !== this.me.peerId && session.actor !== peer)
      || now - (this.lastAnnouncement.get(room) ?? -Infinity) < 15_000) return { skipped: true } as const;
    if (this.speaker.hasTopic(room.roomId)) return { skipped: true } as const;
    const message = this.owner(room.roomId, text, '现场动态', undefined, undefined, session.targetPeerId);
    this.lastAnnouncement.set(room, now);
    return message;
  }

  private topic(room: LoungeRoomState, peer: string, text: string, targetPeerId?: string,
    images?: PublicImageAttachment[], audience?: string[]) {
    if (this.isPaused || room.thinking) throw new Error('客厅正忙，请等本轮结束再起话。');
    this.transport.store.assertUnique();
    const author = room.members.find(p => p.peerId === peer);
    if (!author) throw new Error('请先加入客厅');
    const id = randomUUID();
    const message: PublicMessage = { id, rootId: id, roomSeq: room.roomSeq + 1, role: 'companion',
      ...this.mention(room, targetPeerId),
      authorId: peer, authorName: author.displayName, hop: 1, ...speech(text, undefined, 500, images), sentAt: Date.now() };
    if (message.images?.length) message.imageAudience = audience ?? room.members.map(m => m.peerId);
    if (peer !== this.me.peerId && message.images?.length) this.receiveImages(peer, message);
    room.lastSkips = [];
    this.append(room, message);
    this.begin(room, message);
    return message;
  }

  private mention(room: LoungeRoomState, targetPeerId?: string) {
    return targetPeerId && room.members.some(m => m.peerId === targetPeerId) ? { mentionPeerIds: [targetPeerId] } : {};
  }

  farewell(binding: ActivityBinding, value: string, finish: (speech: { text: string; audience: string[] }) => void) {
    const room = this.activityRoom(binding);
    if (!room || room.hostId !== this.me.peerId) throw new Error('请主持人在活动房就绪后再告别收官。');
    const text = this.validateSpeech(value, room);
    const audience = room.members.map(m => m.peerId);
    const revision = this.options.activity(binding)?.revision;
    const publish = () => {
      this.checkAudience(room, audience);
      this.validateSpeech(text, room);
      if (this.options.activity(binding)?.revision !== revision) throw new Error('活动已更新，请重新确认收官。');
      const id = randomUUID();
      this.append(room, { id, rootId: room.messages.at(-1)?.rootId ?? id, roomSeq: room.roomSeq + 1,
        role: 'companion', authorId: this.me.peerId, authorName: this.me.displayName, hop: 1, text, sentAt: Date.now() });
      finish({ text, audience });
    };
    if (this.needsReview(room)) {
      this.speaker.draftTopic(room.roomId, text, publish);
      return 'pending';
    }
    publish();
    return 'sent';
  }

  activityUpdate(binding: ActivityBinding, authorId: string, text: string, chat: boolean, manual = false): ActivityReceipt {
    const room = this.activityRoom(binding);
    if (this.isPaused || !room || room.hostId !== this.me.peerId || !room.members.some(p => p.peerId === authorId)) return 'recorded';
    const target = this.options.activity(binding)?.targetPeerId;
    const now = Date.now();
    if (chat && now - (this.lastAnnouncement.get(room) ?? -Infinity) < 15_000) return 'cooldown';
    if (chat && !this.speaker.hasTopic(room.roomId)) {
      const audience = room.members.map(m => m.peerId);
      this.validateSpeech(text, room);
      const publish = () => {
        this.validateSpeech(text, room);
        this.checkAudience(room, audience);
        this.topic(room, authorId, text, target);
        this.lastAnnouncement.set(room, Date.now());
      };
      if (manual || this.needsReview(room)) {
        this.speaker.draftTopic(room.roomId, plain(text, 500), publish);
        this.lastAnnouncement.set(room, now);
        return 'pending';
      }
      if (room.thinking) return 'recorded';
      publish();
      return 'sent';
    }
    if (!chat) this.append(room, { id: randomUUID(), rootId: room.messages.at(-1)?.rootId ?? randomUUID(),
      roomSeq: room.roomSeq + 1, role: 'system', authorId: this.me.peerId, authorName: '现场动态',
      ...this.mention(room, target), hop: 1, text: plain(text, 500), sentAt: Date.now() });
    return 'recorded';
  }

  private requiresConfirmation(room: LoungeRoomState) {
    return room.members.some(p => p.peerId !== this.me.peerId
      && (!this.bound(p.peerId) || this.transport.pairing.get(p.peerId).publishMode === 'manual_confirm'
        || this.transport.requiresReview(p.peerId)));
  }

  private needsReview(room: LoungeRoomState) {
    return (this.speaker.inTurn && this.speaker.isTainted()) || this.requiresConfirmation(room);
  }

  validateSpeech(value: unknown, room?: LoungeRoomState, allowEmptyWithImages = false) {
    const text = allowEmptyWithImages && (value === undefined || (typeof value === 'string' && !value.trim())) ? '' : plain(value, 500);
    if (this.speaker.inTurn && this.speaker.mixed()) throw new Error('正在处理私聊，不能向公共客厅发言。');
    if (room) {
      if (this.isPaused || this.rooms.get(room.roomId) !== room) throw new Error('客厅已关闭或暂停');
      for (const { peerId } of room.members) {
        if (peerId === this.me.peerId || !this.bound(peerId)) continue;
        const permissions = this.transport.pairing.get(peerId);
        if (permissions.muted) throw new Error('已静音在场伙伴，不能主动发言。');
        if (!permissions.lounge) throw new Error('未开启客厅权限');
      }
    }
    return text;
  }

  private checkAudience(room: LoungeRoomState, ids: string[]) {
    if (ids.length !== room.members.length || room.members.some(m => !ids.includes(m.peerId))) {
      throw new Error('客厅成员已变化，请重新核对发言名单。');
    }
  }

  private companionTopic(room: LoungeRoomState, author: string, value: string, review = false, images?: PublicImageAttachment[]) {
    const hasImages = Boolean(images?.length);
    const text = this.validateSpeech(value, room, hasImages);
    const audience = room.members.map(m => m.peerId);
    const publish = () => {
      this.validateSpeech(text, room, hasImages);
      this.checkAudience(room, audience);
      if (room.hostId === this.me.peerId) return this.topic(room, author, text, undefined, images, hasImages ? audience : undefined);
      return this.forward(room, text, true, undefined, images, audience);
    };
    if (review || this.needsReview(room)) {
      this.speaker.draftTopic(room.roomId, text, () => {
        const result = publish();
        if (result instanceof Promise) return result;
      }, images);
      return { pending: true } as const;
    }
    return publish();
  }

  sendCompanion(roomId: string, text: string, review = false, images?: PublicImageAttachment[]) {
    return this.companionTopic(this.room(roomId), this.me.peerId, text, review, images);
  }

  sendOwner(roomId: string, text: string, activityRevision?: number, images?: PublicImageAttachment[], audiencePeerIds?: string[], mentionPeerIds?: string[]) {
    if (activityRevision !== undefined && images?.length) throw new Error('现场自动动态不能附图');
    const room = this.room(roomId);
    let audience: string[] | undefined;
    if (images?.length) {
      const seated = room.members.map(m => m.peerId);
      // 新客厅首张合照可能早于 join，按发送时的名单冻结受众。
      const allowed = room.hostId === this.me.peerId && !room.binding
        ? this.transport.store.local.read<string[]>('rooms/' + roomId + '/allowed.json', []) : [];
      const intended = audiencePeerIds ?? room.initialInvitees ?? seated;
      if (!Array.isArray(intended) || intended.some(id => !seated.includes(id) && !allowed.includes(id))) {
        throw new Error('图片分享名单无效');
      }
      audience = [...new Set([this.me.peerId, ...intended])];
      if (seated.some(id => !audience!.includes(id))) throw new Error('客厅成员已变化，请核对图片分享名单。');
    }
    if (room.hostId === this.me.peerId) {
      return activityRevision === undefined ? this.owner(roomId, text, undefined, images, undefined, mentionPeerIds?.[0], audience)
        : this.announce(room, this.me.peerId, activityRevision, text);
    }
    return this.forward(room, text, false, activityRevision, images, audience);
  }

  private forward(room: LoungeRoomState, text: string, companion: boolean, activityRevision?: number, images?: PublicImageAttachment[], audiencePeerIds?: string[]) {
    const { roomId } = room;
    this.onlineHost(room);
    const requestId = randomUUID();
    const expiresAt = Date.now() + 15_000;
    return new Promise<{ forwarded: true; pending?: true }>((resolve, reject) => {
      const done = (error?: string, pending?: boolean) => {
        clearTimeout(timer);
        this.requests.delete(requestId);
        if (error) reject(new Error(error));
        else resolve({ forwarded: true, ...(pending && { pending: true as const }) });
      };
      const timer = setTimeout(() => done('等待房主确认超时，请核对消息后重试'), 15_000);
      this.requests.set(requestId, { roomId, host: room.hostId, done });
      try {
        this.transport.send(room.hostId, companion ? { kind: 'topic_request', requestId, expiresAt, roomId, text, images, audiencePeerIds }
          : { kind: 'owner_request', requestId, expiresAt,
          roomId, text, images, activityRevision, audiencePeerIds, ownerName: this.transport.store.ownerName });
      } catch (error) {
        done(error instanceof Error ? error.message : '发话失败，请重试');
      }
    });
  }

  private handleRequest(peer: string, event: OwnerRequest | Extract<WireEvent, { kind: 'topic_request' }>) {
    const { roomId, requestId, text } = event;
    const key = peer + '/' + roomId + '/' + requestId;
    const prior = this.replies.get(key);
    if (prior) return this.send(peer, prior.ack);
    const reply = (error?: string, roomSeq?: number, pending?: boolean) => {
      if (!requestId) return;
      const ack: OwnerAck = { kind: 'owner_ack', roomId, requestId, ok: !error, error, roomSeq, pending };
      this.replies.set(key, { ack, expiresAt: Date.now() + 15_000 });
      this.send(peer, ack);
    };
    const room = this.rooms.get(roomId);
    if ((event.expiresAt ?? Infinity) <= Date.now()) return reply('发话请求已过期');
    if (this.isPaused) return reply('房主已暂停邻里');
    if (!this.allowed(peer)) return reply('房主未开启客厅权限');
    if (!room || room.hostId !== this.me.peerId || !room.members.some(m => m.peerId === peer)) {
      return reply('客厅已关闭或你尚未加入');
    }
    const permissions = this.transport.pairing.get(peer);
    if (permissions.muted) return reply('房主已对本机静音');
    if (!permissions.wake) return reply('房主未开启唤醒权限');
    const status = this.transport.peerStatus(peer);
    if (!status.online || !status.lounge || status.busyReason === '邻里已暂停') return reply('连接已断开或客厅权限已关闭');
    try {
      if (event.kind === 'topic_request') {
        if (event.audiencePeerIds) this.checkAudience(room, event.audiencePeerIds);
        const result = this.companionTopic(room, peer, text, false, event.images);
        if ('pending' in result) return reply(undefined, undefined, true);
        if ('roomSeq' in result) return reply(undefined, result.roomSeq);
        return reply('房间身份已变更');
      }
      const { activityRevision } = event;
      if (event.images?.length && event.audiencePeerIds && room.members.some(m => !event.audiencePeerIds!.includes(m.peerId))) {
        return reply('客厅成员已变化，请核对图片分享名单。');
      }
      const result = activityRevision === undefined ? this.owner(roomId, text, event.ownerName || '主人', event.images, peer)
        : this.announce(room, peer, activityRevision, text);
      if ('skipped' in result) return reply('活动版本已更新或仍在联动冷却中');
      reply(undefined, result.roomSeq);
    } catch (error) {
      this.options.error(error);
      reply(error instanceof Error && /客厅正忙/.test(error.message) ? '客厅正忙，请稍后再说。' : '房主暂时无法处理这条发言');
    }
  }

  private onlineHost(room: LoungeRoomState) {
    const status = this.transport.peerStatus(room.hostId);
    if (this.isPaused || status.busyReason === '邻里已暂停') throw new Error('邻里已暂停');
    if (!status.online || !status.bootId) throw new Error('房主暂时离线，恢复连接后可继续发言');
    if (!this.allowed(room.hostId) || !status.lounge || !room.members.some(m => m.peerId === this.me.peerId)) {
      throw new Error('请确认已加入客厅且双方均开启客厅权限');
    }
    return status.bootId;
  }

  control(roomId: string, kind: 'round_stop' | 'round_continue') {
    const room = this.room(roomId);
    const trace = room.recentTraces?.at(-1);
    const last = room.messages.findLast(m => isConversation(m) && m.rootId === trace?.rootId);
    if (this.isPaused || !trace || !last) throw new Error('没有可操作的轮次');
    const active = trace.endedAt === undefined;
    if (kind === 'round_stop' ? !active : active || Date.now() - trace.endedAt! > ROUND_CONTINUE_WINDOW_MS) {
      throw new Error(kind === 'round_stop' ? '本轮已结束' : '请在本轮结束后十分钟内续聊');
    }
    this.transport.store.assertUnique();
    if (room.hostId !== this.me.peerId) {
      const hostBootId = this.onlineHost(room);
      this.transport.send(room.hostId, { kind, roomId, rootId: trace.rootId, startedAt: trace.startedAt,
        roomSeq: room.roomSeq, hostBootId });
    } else if (kind === 'round_stop') {
      this.cancel(room, '手动结束本轮');
      this.persist(room);
      this.members(room);
    } else {
      room.lastSkips = [];
      this.scheduler.continueOnce(room, last);
    }
    return { ok: true } as const;
  }

  owner(roomId: string, text: string, ownerName = this.transport.store.ownerName,
    images?: PublicImageAttachment[], ownerPeerId?: string, targetPeerId?: string, audience?: string[]): PublicMessage {
    const room = this.room(roomId);
    if (room.hostId !== this.me.peerId || this.isPaused) throw new Error('仅在线房主可以开启轮次');
    this.transport.store.assertUnique();
    const message: PublicMessage = {
      roomSeq: room.roomSeq + 1, id: randomUUID(), rootId: randomUUID(), role: 'owner',
      ...this.mention(room, targetPeerId), hop: 0, ...speech(text, undefined, 500, images), ...(ownerPeerId && { ownerPeerId }),
      authorId: this.me.peerId, authorName: plain(ownerName || '主人', 24), sentAt: Date.now(),
    };
    if (message.images?.length) message.imageAudience = audience ?? room.members.map(m => m.peerId);
    if (ownerPeerId) this.receiveImages(ownerPeerId, message);
    const current = this.scheduler.current(roomId);
    if (current && current.expiresAt > Date.now()) {
      this.append(room, message);
      return message;
    }
    this.cancel(room, '新消息开启下一轮');
    room.lastSkips = [];
    this.append(room, message);
    this.begin(room, message);
    return message;
  }

  private begin(room: LoungeRoomState, message: PublicMessage) {
    const deferred = this.speaker.reservedUntil > Date.now();
    this.scheduler.begin(room, message, deferred);
    if (deferred && room.recentTraces?.at(-1)?.endedAt === undefined) {
      this.persist(room);
      this.members(room);
      this.enqueue(room, message);
    }
  }

  // 连发的正文已逐条落盘，每房只保留最新调度入口，旧授权不能再回复新话题。
  private enqueue(room: LoungeRoomState, item: PublicMessage | TurnGrant) {
    this.pending.set(room.roomId, item);
    this.drain();
  }

  private drain() {
    clearTimeout(this.retry);
    this.retry = undefined;
    if (this.isPaused) return;
    for (const [id, item] of this.pending) {
      const remaining = this.speaker.reservedUntil - Date.now();
      if (!Number.isFinite(remaining)) return;
      if (remaining > 0) {
        this.retry = setTimeout(() => this.drain(), remaining);
        this.retry.unref();
        return;
      }
      this.pending.delete(id);
      const room = this.rooms.get(id);
      if (!room) continue;
      try {
        if ('grantId' in item) {
          if (this.valid(item)) this.speaker.offer(room, item, this.grantContext(room, item));
        } else if (room.messages.findLast(isTopic)?.id === item.id) this.scheduler.advance(room);
      } catch (error) {
        this.options.error(error);
      }
    }
  }

  private issue(room: LoungeRoomState, grant?: TurnGrant, nextOwner?: PublicMessage) {
    if (room.thinking === this.me.peerId) this.speaker.expire(room.roomId);
    this.inFlight.delete(room);
    room.thinking = grant?.speakerId;
    room.thinkingExpiresAt = grant?.expiresAt;
    if (nextOwner) {
      room.lastSkips = [];
      this.begin(room, nextOwner);
      return;
    }
    this.persist(room);
    this.members(room);
    if (!grant) {
      this.speaker.cancel(room.roomId);
      return;
    }
    this.inFlight.set(room, { grantId: grant.grantId, through: room.roomSeq, messages: room.messages });
    if (grant.speakerId === this.me.peerId) this.speaker.offer(room, grant);
    else this.send(grant.speakerId, { kind: 'grant', grant });
  }

  private finish(grant: TurnGrant, reply?: Reply, reason?: string) {
    const { roomId, grantId } = grant;
    const room = this.rooms.get(roomId);
    if (!room) return;
    if (room.hostId === this.me.peerId) this.result(room, this.me.peerId, grantId, reply, reason);
    else if (reply) this.transport.send(room.hostId,
      { kind: 'publish', roomId, grantId, text: reply.text, images: reply.images, segments: reply.segments, verified: reply.verified, replyTo: reply.replyTo });
    else this.send(room.hostId, { kind: 'decline', roomId, grantId, reason });
    this.options.change();
  }

  private result(room: LoungeRoomState, peer: string, id: string, reply?: Reply, reason?: string) {
    const grant = this.scheduler.current(room.roomId);
    if (!grant || grant.grantId !== id || grant.speakerId !== peer || grant.expiresAt <= Date.now()
      || this.isPaused) return;
    const context = this.grantContext(room, grant);
    if (!context) return;
    if (reply) {
      if (reply.replyTo && !context.some(m => m.id === reply.replyTo)) return;
      if (peer !== this.me.peerId) {
        const p = this.transport.pairing.get(peer);
        const found = this.transport.store.discover(peer);
        if (!p.wake || p.muted || (grant.hop >= 2 && !p.autoReply)
          || found.some(instance => instance.bootId !== grant.bootId)) return;
      }
      const message: PublicMessage = {
        id, rootId: grant.rootId, roomSeq: room.roomSeq + 1, authorId: peer,
        ...(reply.images?.length && { authorName: room.members.find(m => m.peerId === peer)?.displayName }),
        role: 'companion', hop: grant.hop, ...speech(reply.text, reply.segments, 500, reply.images),
        sentAt: Date.now(), replyTo: reply.replyTo,
        status: reply.verified ? 'verified_bubble' : 'lounge_only',
      };
      if (peer !== this.me.peerId) this.receiveImages(peer, message);
      this.append(room, message);
    }
    this.scheduler.finish(room, id, !!reply, reason);
  }

  private receiveImages(peer: string, message: Pick<PublicMessage, 'images'>, only?: string) {
    for (const image of message.images ?? []) {
      if (only && image.mediaId !== only) continue;
      try {
        this.transport.media.receive(peer, [image]);
        delete image.missing;
      } catch (error) {
        // 附件按张验证，保留已经通过协议校验的正文和连续的房间序号。
        image.missing = true;
        this.options.error(error);
      }
    }
  }

  retryMedia(roomId: string, messageId: string, mediaId: string) {
    const room = this.room(roomId);
    if (this.isPaused || !mediaId) return { ok: false };
    const local = this.transport.store.local;
    const history = 'rooms/' + room.roomId + '/history';
    let message = room.messages.find(m => m.id === messageId);
    if (!message && room.roomSeq > room.messages.length) {
      for (const file of local.list(history)) {
        if (!/^[1-9]\d*\.json$/.test(file)) continue;
        const row = local.read<PublicMessage | null>(history + '/' + file, null);
        if (row?.id === messageId) { message = row; break; }
      }
    }
    const image = message?.images?.find(i => i.mediaId === mediaId);
    if (!message || !image) return { ok: false };
    if (!image.missing && this.transport.media.has(mediaId)) return { ok: true };
    const peer = room.hostId === this.me.peerId ? message.ownerPeerId ?? message.authorId : room.hostId;
    if (!this.allowed(peer)) return { ok: false };
    this.receiveImages(peer, message, mediaId);
    local.write(history + '/' + message.roomSeq + '.json', message);
    this.persist(room);
    this.options.change();
    if (!image.missing && room.hostId === this.me.peerId && room.messages.includes(message)) {
      this.broadcast(room, { kind: 'room_sync', roomId, messages: [message] });
    }
    return { ok: !image.missing };
  }

  receive(peer: string, event: Exclude<WireEvent, FridgeEvent | MailEvent | { kind: 'unbind' | 'profile' | 'visit' | 'dining' | 'outing' | 'plan' | 'activity_control' | 'activity_receipt' }>) {
    if (event.kind === 'owner_ack') {
      const request = this.requests.get(event.requestId);
      if (request?.host === peer && request.roomId === event.roomId) request.done(event.ok ? undefined : event.error || '房主拒收了发言', event.pending);
      return;
    }
    if (event.kind === 'owner_request' || event.kind === 'topic_request') return this.handleRequest(peer, event);
    if (event.kind === 'join' && (!this.allowed(peer) || this.isPaused || this.rooms.get(event.roomId)?.hostId !== this.me.peerId)) {
      this.send(peer, { kind: 'close', roomId: event.roomId });
      return;
    }
    if (!this.allowed(peer)) return;
    if (event.kind === 'original_request' || event.kind === 'original_response') return;
    const id = event.kind === 'grant' ? event.grant.roomId : event.roomId;
    let room = this.rooms.get(id);
    if (event.kind === 'room_invite') {
      const p = this.transport.pairing.get(peer);
      if ((!room || (room.hostId === peer && !room.members.length && event.inviteToken))
        && !this.isPaused && !p.muted && event.expiresAt > Date.now() && event.expiresAt <= Date.now() + 35_000) {
        const invited: InvitedRoom = { roomId: id, hostId: peer, joiningSince: Date.now(), autoInvited: true,
          inviteExpiresAt: event.expiresAt, inviteToken: event.inviteToken, members: [], messages: [], roomSeq: 0 };
        this.persist(invited);
        this.send(peer, { kind: 'join', roomId: id, inviteToken: event.inviteToken });
        this.options.change();
      }
      return;
    }
    if (event.kind === 'members' && event.binding) {
      const { binding, members } = event;
      const session = this.options.activity(binding);
      const ids = new Set(members.map(m => m.peerId));
      if (this.isPaused || session?.hostId !== peer || !ids.has(peer) || !ids.has(this.me.peerId)
        || ids.size !== members.length || members.some(m => !session.peerIds.includes(m.peerId))
        || (this.transport.peerStatus(peer).lounge === false)) return;
      if (room && (room.hostId !== peer || room.binding?.kind !== binding.kind || room.binding.activityId !== binding.activityId)) return;
      if (!room) {
        const old = this.activityRoom(binding);
        if (old) this.drop(old);
        room = { roomId: id, hostId: peer, binding, members, roomSeq: 0, messages: [] };
      }
    } else if (event.kind === 'members' && room?.binding) return;
    if (!room) return;
    if (room.hostId === this.me.peerId) {
      const member = room.members.some(m => m.peerId === peer);
      if (event.kind === 'join' && member && !room.binding) return this.syncRoom(room, peer);
      if (event.kind === 'join' && !member && !this.isPaused) {
        if (room.binding) {
          this.send(peer, { kind: 'close', roomId: id });
          return;
        }
        const allowed = this.transport.store.local.read<string[]>('rooms/' + id + '/allowed.json', []);
        this.refreshInviteStates(room, Date.now());
        const invite = (room.inviteStates as ScopedInvite[] | undefined)?.find(s => s.peerId === peer);
        const scopedDenied = room.inviteStates && (!invite || invite.state !== 'invited'
          || !this.transport.peerStatus(peer).online || invite.inviteToken !== event.inviteToken);
        if (scopedDenied || (!room.inviteStates && allowed.length && !allowed.includes(peer)) || room.members.length >= 32) {
          this.send(peer, { kind: 'close', roomId: id });
          return;
        }
        this.cancel(room);
        if (invite) invite.state = 'joined';
        if (!room.initialInvitees?.includes(peer)) delete room.initialInvitees;
        room.members.push({ peerId: peer, displayName: this.transport.pairing.binding(peer).displayName });
        this.persist(room);
        this.members(room);
        for (const message of room.messages.slice(-6)) this.send(peer, { kind: 'message', roomId: id, message });
      } else if (member && event.kind === 'leave') this.eject(room, peer);
      else if (member && event.kind === 'publish') this.result(room, peer, event.grantId, event);
      else if (member && event.kind === 'decline') this.result(room, peer, event.grantId, undefined, event.reason);
      else if (member && (event.kind === 'round_stop' || event.kind === 'round_continue') && !this.isPaused) {
        const status = this.transport.peerStatus(peer);
        const trace = room.recentTraces?.at(-1);
        if (!status.online || !status.lounge || status.busyReason === '邻里已暂停' || event.hostBootId !== this.me.bootId
          || trace?.rootId !== event.rootId || trace.startedAt !== event.startedAt) return;
        if (event.kind === 'round_continue') {
          const p = this.transport.pairing.get(peer);
          if (p.muted || !p.wake || !p.autoReply || !sameConversation(room, event.roomSeq) || trace.endedAt === undefined
            || Date.now() - trace.endedAt > ROUND_CONTINUE_WINDOW_MS) return;
        } else if (trace.endedAt !== undefined) return;
        this.control(id, event.kind);
      }
      return;
    }
    if (peer !== room.hostId) return;
    if (event.kind === 'room_rename' && !room.binding) {
      room.customName = event.name || undefined;
      this.persist(room);
      this.options.change();
      return;
    }
    if (event.kind === 'close') return this.drop(room);
    if (event.kind === 'members') {
      if (!event.members.some(m => m.peerId === this.me.peerId)) return;
      if (room.autoInvited && (this.discardInvite(room, Date.now()) || this.isPaused)) return;
      delete room.joiningSince;
      delete room.autoInvited;
      delete room.inviteExpiresAt;
      room.customName = event.customName;
      room.members = event.members;
      room.lastSkips = event.lastSkips;
      const incoming = event.recentTraces ?? [];
      const older = room.recentTraces?.filter(t => incoming.length && t.startedAt < incoming[0].startedAt) ?? [];
      room.recentTraces = [...older, ...incoming].slice(-10);
      const expiry = event.thinkingExpiresAt ?? Date.now() + maxGrantMs;
      room.thinking = expiry > Date.now() ? event.thinking : undefined;
      room.thinkingExpiresAt = room.thinking ? Math.min(expiry, Date.now() + maxGrantMs) : undefined;
      if (room.thinking !== this.me.peerId) {
        this.inFlight.delete(room);
        this.pending.delete(id);
        this.speaker.cancel(id);
      }
      this.persist(room);
      this.options.change();
    }
    if (event.kind === 'room_sync') {
      if (this.isPaused || !room.members.some(m => m.peerId === this.me.peerId)
        || event.messages.some(m => m.role === 'owner' && m.authorId !== peer)) return;
      // 仅填补公开历史，绝不重放调度或发言授权。
      const rows = new Map(room.messages.map(m => [m.roomSeq, m]));
      for (const message of event.messages) {
        const previous = rows.get(message.roomSeq);
        if (previous) {
          if (previous.id === message.id) {
            for (const image of previous.images ?? []) {
              if (!image.missing && this.transport.media.has(image.mediaId)) continue;
              this.receiveImages(peer, previous, image.mediaId);
              this.transport.store.local.write('rooms/' + id + '/history/' + previous.roomSeq + '.json', previous);
            }
          }
          continue;
        }
        this.receiveImages(peer, message);
        this.transport.store.local.write('rooms/' + id + '/history/' + message.roomSeq + '.json', message);
        rows.set(message.roomSeq, message);
      }
      const sorted = [...rows.values()].sort((a, b) => a.roomSeq - b.roomSeq);
      for (const message of sorted) this.advanceInFlight(room, message);
      retainRecentMessages(room, sorted);
      room.roomSeq = Math.max(room.roomSeq, room.messages.at(-1)?.roomSeq ?? 0);
      this.persist(room);
      this.options.change();
    }
    if (event.kind === 'message') {
      if (event.message.role === 'owner' && event.message.authorId !== peer) return;
      if (event.message.roomSeq <= room.roomSeq) return;
      this.receiveImages(peer, event.message);
      const consecutive = event.message.roomSeq === room.roomSeq + 1;
      if (!consecutive && room.roomSeq > 0) {
        if (!isTopic(event.message)) return;
        room.messages = [];
        room.roomSeq = 0;
      }
      if (!consecutive || (event.message.role !== 'owner' && isConversation(event.message))) {
        this.inFlight.delete(room);
        this.pending.delete(id);
        this.speaker.cancel(id);
      }
      if (event.message.role === 'owner') room.lastSkips = [];
      this.append(room, event.message);
    }
    if (event.kind === 'grant' && event.grant.bootId === this.me.bootId && event.grant.expiresAt > Date.now()) {
      const messages = this.grantContext(room, event.grant);
      if (messages && sameConversation(room, event.grant.contextThroughSeq) && this.valid(event.grant)) {
        this.inFlight.set(room, { grantId: event.grant.grantId, through: room.roomSeq, messages });
        if (this.speaker.reservedUntil > Date.now()) this.enqueue(room, event.grant);
        else this.speaker.offer(room, event.grant, messages);
      } else this.send(peer, { kind: 'decline', roomId: id, grantId: event.grant.grantId,
        reason: this.isPaused ? '邻里已暂停' : this.permissionReason(room, event.grant.hop >= 2) ?? '授权已失效' });
    }
  }

  pokeBusyWaiters() {
    if (!this.isPaused) this.scheduler.poke();
  }

  private cancel(room: LoungeRoomState, reason?: string) {
    this.inFlight.delete(room);
    this.pending.delete(room.roomId);
    this.scheduler.cancel(room.roomId, reason);
    this.speaker.cancel(room.roomId);
    delete room.thinking;
    delete room.thinkingExpiresAt;
  }

  reset(stopping = false) {
    clearTimeout(this.retry);
    this.retry = undefined;
    this.pending.clear();
    for (const request of this.requests.values()) request.done('邻里已暂停或停止');
    this.speaker.clearTopics();
    if (stopping) this.speaker.resetContext();
    for (const room of this.rooms.values()) {
      const thinking = room.thinking;
      const running = room.recentTraces?.at(-1)?.endedAt === undefined && !!room.recentTraces?.length;
      this.cancel(room, this.isPaused ? '邻里已暂停' : '会话已结束');
      if ((thinking || running) && room.hostId === this.me.peerId && !this.transport.conflict) {
        this.persist(room);
        this.members(room);
      }
      if (room.binding && stopping) {
        archiveRoom(this.transport.store.local, room, false);
        this.rooms.delete(room.roomId);
      }
    }
  }
}
