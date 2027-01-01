import { randomUUID } from 'node:crypto';
import type { CoVisitFrame } from './protocol.ts';
import {
  VISIT_EMOTES, type CoGuestCard, type CoVisitEmote, type CoVisitRoster,
  type GuestPresence, type VisitEmoteKind,
} from './shared-types.ts';
import type { Transport } from './transport.ts';

const CO_ROSTER_RESYNC_MS = 15_000;
const CO_EMOTE_LIFE_MS = 3500;
const CO_EMOTE_COOLDOWN_MS = 1200;
const CO_REQUEST_TTL_MS = 60_000;
const CO_LEASE_MS = 45_000;

const isEmote = (kind: unknown): kind is VisitEmoteKind => VISIT_EMOTES.some(k => k === kind);

function guestPreset(guest: GuestPresence): 'cat' | 'whale' {
  return guest.sprite.kind === 'preset' ? guest.sprite.preset : (guest.sprite.fallbackPreset ?? 'cat');
}

interface SentRosterMeta {
  roomId: string;
  peerId: string;
  revision: number;
  signature: string;
  sentAt: number;
}

/**
 * 房主端同屋互见名单与客客轻互动单跳中继管理器。
 * 仅驻留内存，房主重启后临时 guestRef 与名单自动失效，不写入共享目录也不消耗 Token。
 */
export class VisitRosterManager {
  private transport: Transport;
  private paused: () => boolean;
  private guestRefs = new Map<string, string>();
  private refToVisit = new Map<string, string>();
  private roomRevisions = new Map<string, number>();
  private roomSignatures = new Map<string, string>();
  private sentRosters = new Map<string, SentRosterMeta>();
  private lastRelayAt = new Map<string, number>();
  private seenRequests = new Map<string, number>();

  constructor(transport: Transport, paused: () => boolean) {
    this.transport = transport;
    this.paused = paused;
  }

  private ensureRef(visitId: string, existingPeerIds: Set<string>, existingVisitIds: Set<string>) {
    const existing = this.guestRefs.get(visitId);
    if (existing) return existing;
    let ref = randomUUID();
    while (this.refToVisit.has(ref) || existingPeerIds.has(ref) || existingVisitIds.has(ref)) {
      ref = randomUUID();
    }
    this.guestRefs.set(visitId, ref);
    this.refToVisit.set(ref, visitId);
    return ref;
  }

  private deleteRef(visitId: string) {
    const ref = this.guestRefs.get(visitId);
    if (ref) {
      this.guestRefs.delete(visitId);
      this.refToVisit.delete(ref);
    }
  }

  private nextRoomRevision(roomId: string) {
    const next = (this.roomRevisions.get(roomId) ?? 0) + 1;
    this.roomRevisions.set(roomId, next);
    return next;
  }

  private isEligible(guest: GuestPresence, now: number) {
    if (this.paused() || guest.offline || guest.leaseUntil <= now) return false;
    let perm;
    try {
      perm = this.transport.pairing.get(guest.peerId);
    } catch {
      return false;
    }
    if (perm.visit !== true || perm.coVisit !== true) return false;
    const status = this.transport.peerStatus(guest.peerId);
    return status.online && status.coVisitCap === true && status.coVisit === true;
  }

  private sendFrameSafe(peerId: string, frame: CoVisitFrame) {
    const status = this.transport.peerStatus(peerId);
    if (!status.online || status.coVisitCap !== true) return false;
    try {
      this.transport.sendCoVisit(peerId, frame);
      return true;
    } catch {
      return false;
    }
  }

  /** 重新计算所有房间的权威同屋名单，变化时主动推送，未变化时按心跳周期补全。 */
  sync(guests: Map<string, GuestPresence>, now = Date.now()) {
    for (const [id, at] of this.seenRequests) {
      if (now - at > CO_REQUEST_TTL_MS) this.seenRequests.delete(id);
    }
    for (const [key, at] of this.lastRelayAt) {
      if (now - at > CO_REQUEST_TTL_MS) this.lastRelayAt.delete(key);
    }
    const existingPeerIds = new Set<string>();
    const existingVisitIds = new Set<string>();
    for (const g of guests.values()) {
      existingPeerIds.add(g.peerId);
      existingVisitIds.add(g.visitId);
    }
    for (const visitId of [...this.guestRefs.keys()]) {
      if (!guests.has(visitId)) this.deleteRef(visitId);
    }

    const byRoom = new Map<string, GuestPresence[]>();
    for (const guest of guests.values()) {
      if (!this.isEligible(guest, now)) {
        this.deleteRef(guest.visitId);
        continue;
      }
      const list = byRoom.get(guest.hostRoomId) ?? [];
      list.push(guest);
      byRoom.set(guest.hostRoomId, list);
    }

    const activeRosterVisitIds = new Set<string>();
    const hostBootId = this.transport.store.identity.bootId;

    for (const roomId of new Set([...byRoom.keys(), ...this.roomSignatures.keys()])) {
      const members = byRoom.get(roomId) ?? [];
      if (members.length < 2) {
        if (this.roomSignatures.delete(roomId)) this.nextRoomRevision(roomId);
        continue;
      }
      members.sort((a, b) => a.seatId.localeCompare(b.seatId) || a.visitId.localeCompare(b.visitId));
      const cards = members.map(member => ({
        member,
        card: {
          guestRef: this.ensureRef(member.visitId, existingPeerIds, existingVisitIds),
          displayName: member.displayName,
          preset: guestPreset(member),
          seatId: member.seatId,
        } satisfies CoGuestCard,
      }));
      const roomSig = JSON.stringify(cards.map(c => [c.member.visitId, c.card]));
      let revision = this.roomRevisions.get(roomId) ?? 0;
      if (this.roomSignatures.get(roomId) !== roomSig || revision < 1) {
        revision = this.nextRoomRevision(roomId);
        this.roomSignatures.set(roomId, roomSig);
      }

      for (const { member } of cards) {
        activeRosterVisitIds.add(member.visitId);
        const others = cards.filter(c => c.member.visitId !== member.visitId).map(c => c.card);
        const sig = revision + ':' + JSON.stringify(others);
        const prev = this.sentRosters.get(member.visitId);
        if (prev && prev.signature === sig && now - prev.sentAt < CO_ROSTER_RESYNC_MS) continue;
        const roster: CoVisitRoster = {
          visitId: member.visitId,
          hostBootId,
          revision,
          expiresAt: Math.min(member.leaseUntil, now + CO_LEASE_MS),
          guests: others,
        };
        if (this.sendFrameSafe(member.peerId, { op: 'roster', roster })) {
          this.sentRosters.set(member.visitId, {
            roomId,
            peerId: member.peerId,
            revision,
            signature: sig,
            sentAt: now,
          });
        }
      }
    }

    for (const [visitId, meta] of [...this.sentRosters.entries()]) {
      if (activeRosterVisitIds.has(visitId)) continue;
      const revision = this.roomRevisions.get(meta.roomId)!;
      if (this.sendFrameSafe(meta.peerId, { op: 'clear', visitId, revision }) || !guests.has(visitId)) {
        this.sentRosters.delete(visitId);
      }
    }
  }

  /**
   * 房主按 9 步顺序校验并单跳中继客客轻互动。
   * 严禁触发 AI 唤醒或持久化队列，严禁泄露真实 peerId 与 visitId。
   */
  relayEmote(
    senderPeerId: string,
    frame: Extract<CoVisitFrame, { op: 'emote_request' }>,
    guests: Map<string, GuestPresence>,
    now = Date.now(),
  ): boolean {
    // 1. 已认证在线连接
    const senderStatus = this.transport.peerStatus(senderPeerId);
    if (!senderStatus.online || senderStatus.coVisitCap !== true) return false;
    // 2. 发送者与 visitId 归属一致
    const senderGuest = guests.get(frame.visitId);
    if (!senderGuest || senderGuest.peerId !== senderPeerId) return false;
    // 3. 发送者与目标均在线、租约有效、且双方及房主均授权同屋互动
    if (!this.isEligible(senderGuest, now)) return false;
    // 7. targetRef 仅从房主本机维护的临时映射表解析，禁止直接当 peerId 或 visitId
    const targetVisitId = this.refToVisit.get(frame.targetRef);
    if (!targetVisitId || targetVisitId === senderGuest.visitId) return false;
    const targetGuest = guests.get(targetVisitId);
    if (!targetGuest || !this.isEligible(targetGuest, now)) return false;
    // 4. 两者必须位于同一物理房间
    if (senderGuest.hostRoomId !== targetGuest.hostRoomId) return false;
    // 5-6. 当前名单版本必须与房主权威版本及已下发名单匹配
    const currentRevision = this.roomRevisions.get(senderGuest.hostRoomId);
    const senderMeta = this.sentRosters.get(senderGuest.visitId);
    const targetMeta = this.sentRosters.get(targetGuest.visitId);
    if (!currentRevision || frame.rosterRevision !== currentRevision
      || senderMeta?.revision !== currentRevision || targetMeta?.revision !== currentRevision) {
      return false;
    }
    const senderRef = this.guestRefs.get(senderGuest.visitId);
    if (!senderRef) return false;
    // 8. 互动枚举及冷却校验
    if (!isEmote(frame.kind)) return false;
    const cooldownKey = senderGuest.visitId + ':' + targetGuest.visitId;
    if (now - (this.lastRelayAt.get(cooldownKey) ?? 0) < CO_EMOTE_COOLDOWN_MS) return false;
    // 9. 请求幂等去重
    if (this.seenRequests.has(frame.requestId)) return false;
    this.seenRequests.set(frame.requestId, now);
    this.lastRelayAt.set(cooldownKey, now);

    const event: CoVisitEmote = {
      eventId: frame.requestId,
      visitId: targetGuest.visitId,
      rosterRevision: currentRevision,
      fromRef: senderRef,
      toRef: frame.targetRef,
      fromName: senderGuest.displayName,
      kind: frame.kind,
      at: now,
      expiresAt: now + CO_EMOTE_LIFE_MS,
    };
    return this.sendFrameSafe(targetGuest.peerId, { op: 'emote_delivery', event });
  }
}
