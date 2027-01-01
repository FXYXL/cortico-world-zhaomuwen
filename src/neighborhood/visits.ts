import { randomUUID } from 'node:crypto';
import { plain, visitNote, type VisitGesture, type CoVisitFrame, type VisitEvent } from './protocol.ts';
import { publishSprite, receiveSprite, removeSprite } from './sprites.ts';
import { VisitRosterManager } from './visit-roster.ts';
import { VISIT_EMOTES, type CoVisitEmote, type GuestPresence, type GuestSpriteRef, type OutgoingVisit,
  type VisitEmoteEvent, type VisitEmoteKind, type VisitInvite } from './shared-types.ts';
import type { Transport } from './transport.ts';

export interface VisitReminderInfo {
  role: 'guest' | 'host';
  visitId: string;
  displayName: string;
  roomName: string;
  minutes: number;
}

export interface VisitFarewellNoteInfo {
  visitId: string;
  displayName: string;
  roomName: string;
  note: string;
}

export interface VisitLeaveNoticeInfo {
  role: 'guest_left' | 'host_ended';
  visitId: string;
  displayName: string;
  roomName: string;
  note?: string;
}

export interface VisitProvider {
  room(id?: string): { id: string; name: string; brief?: string } | undefined;
  card(shareSprite: boolean): {
    displayName: string;
    preset: 'cat' | 'whale';
    source?: { dir: string; file: string };
  };
  visitDurationMin?(): number;
  isQuiet?(): boolean;
  isSleeping?(): boolean;
  shouldAutoReturn?(): boolean;
  onTea?(peer: string, id: string): void;
  onVisitReminder?(peer: string, info: VisitReminderInfo): void;
  onGuestFarewellNote?(peer: string, info: VisitFarewellNoteInfo): void;
  onVisitLeave?(peer: string, info: VisitLeaveNoticeInfo): void;
}

export const GUEST_REMINDER_DELAY_MS = 120_000;
export const visitEnded = '对方刚刚已道别回家，续杯未生效，想再聚可重新邀请。';
const lease = 45_000;
const grace = 12_000;
const invitationLife = 120_000;
const emoteLife = 3500;
const chatEmoteLife = 6000;
const cooldown = 1200;
const isEmote = (kind: unknown): kind is VisitEmoteKind => VISIT_EMOTES.some(k => k === kind);
function fallback(sprite: GuestSpriteRef): GuestSpriteRef {
  return sprite.kind === 'preset' ? sprite : { kind: 'preset', preset: sprite.fallbackPreset ?? 'cat' };
}

export class Visits {
  private transport: Transport;
  private provider: VisitProvider;
  private paused: () => boolean;
  private extensions = new Map<string, { requestId: string; done(ok: boolean): void }>();
  private autoCount = new Map<string, number>();
  private seated = new Set<string>();
  private invites = new Map<string, VisitInvite>();
  private guests = new Map<string, GuestPresence>();
  private visiting: OutgoingVisit | null = null;
  private visitingStartedInQuiet = false;
  private visitingExtendedAt = 0;
  private emotes: VisitEmoteEvent[] = [];
  private coEmotes: CoVisitEmote[] = [];
  private pendingCoEmoteIds = new Map<string, number>();
  private coEmoteAcks: Array<{ requestId: string; ok: boolean; reason?: string; at: number }> = [];
  private seenCoEmotes = new Map<string, number>();
  private lastCoSentAt = new Map<string, number>();
  private rosterFloor = new Map<string, { revision: number; cleared: boolean }>();
  private roster: VisitRosterManager;
  private images = new Map<string, string>();
  private published?: string;
  private plannedVisits = new Map<string, (attended: boolean) => void>();

  constructor(transport: Transport, paused: () => boolean, provider?: VisitProvider) {
    this.transport = transport;
    this.paused = paused;
    this.roster = new VisitRosterManager(transport, paused);
    this.provider = provider ?? {
      room: (id = 'main') => id === 'main' ? { id, name: '温馨主卧' } : undefined,
      card: () => ({ displayName: transport.store.identity.displayName, preset: 'cat' }),
    };
  }

  rename(peer: string, displayName: string) {
    let guestRenamed = false;
    for (const item of [...this.active(), ...this.invites.values()]) {
      if (item.peerId === peer) {
        item.displayName = displayName;
        if ('seatId' in item) guestRenamed = true;
      }
    }
    if (guestRenamed) this.syncCoVisit();
  }

  snapshot() {
    const now = Date.now();
    const visiting = this.visiting ? {
      ...this.visiting,
      ...(this.visiting.coVisit ? {
        coVisit: {
          ...this.visiting.coVisit,
          guests: this.visiting.coVisit.guests.map(g => ({ ...g })),
        },
      } : {}),
    } : null;
    return {
      guests: [...this.guests.values()].map(g => ({ ...g, sprite: { ...g.sprite },
        groupPhoto: this.canPhotograph(g.hostRoomId, g.visitId) })),
      visitEmotes: this.emotes.filter(e => e.expiresAt > now).map(e => ({ ...e })),
      coVisitEmotes: this.coEmotes.filter(e => e.expiresAt > now).map(e => ({ ...e })),
      coVisitEmoteAcks: this.coEmoteAcks.filter(a => now - a.at <= 120_000).map(a => ({ ...a })),
      visiting,
      visitInvites: [...this.invites.values()].map(i => ({ ...i })),
    };
  }

  hasRoom(roomId?: string) {
    if (!roomId || typeof roomId !== 'string') return false;
    return this.provider.room(roomId)?.id === roomId;
  }

  getGuest(visitId: string) {
    const guest = this.guests.get(visitId);
    return guest ? { ...guest } : undefined;
  }

  /** 记录经过合影授权验证的本机私有合影参与者索引（含历史公开名与淘汰计数），供共同回忆档案读取。 */
  recordGroupPhoto(galleryId: string, roomId: unknown, visitIds: unknown[]) {
    if (!galleryId || typeof roomId !== 'string') return;
    const matched = visitIds
      .map(id => (typeof id === 'string' ? this.guests.get(id) : undefined))
      .filter((g): g is GuestPresence => !!g && g.hostRoomId === roomId);
    const peerIds = [...new Set(matched.map(g => g.peerId))];
    if (!peerIds.length) return;
    const peerNames: Record<string, string> = {};
    for (const g of matched) peerNames[g.peerId] = g.displayName;
    const raw = this.transport.store.local.read<
      | Array<{ galleryId: string; roomId: string; peerIds: string[]; peerNames?: Record<string, string>; at: number }>
      | { entries: Array<{ galleryId: string; roomId: string; peerIds: string[]; peerNames?: Record<string, string>; at: number }>; evicted?: number }
    >('group-photos.json', [], 16 * 1024 * 1024);
    const entries = Array.isArray(raw) ? raw : Array.isArray(raw?.entries) ? raw.entries : [];
    const prevEvicted = !Array.isArray(raw) && typeof raw?.evicted === 'number' && Number.isFinite(raw.evicted) ? raw.evicted : 0;
    if (entries.some(item => item.galleryId === galleryId)) return;
    const combined = [...entries, { galleryId, roomId, peerIds, peerNames, at: Date.now() }];
    const overflow = Math.max(0, combined.length - 500);
    const kept = overflow > 0 ? combined.slice(overflow) : combined;
    this.transport.store.local.write('group-photos.json', { entries: kept, evicted: prevEvicted + overflow });
  }

  guestInfo(visitId: string) {
    const guest = this.guests.get(visitId);
    const room = guest && this.provider.room(guest.hostRoomId);
    if (!guest || !room || !this.current(visitId)) throw new Error('这位访客已离开或暂时离线。');
    return { displayName: guest.displayName, roomName: room.name };
  }

  canPhotograph(roomId: unknown, visitId: unknown) {
    const guest = typeof visitId === 'string' && this.guests.get(visitId);
    return !!guest && guest.hostRoomId === roomId && !!this.current(visitId)
      && this.transport.pairing.get(guest.peerId).groupPhoto === true
      && this.transport.visitPhotoAllowed(guest.peerId, guest.visitId);
  }

  private active() {
    const items: (GuestPresence | OutgoingVisit)[] = [...this.guests.values()];
    if (this.visiting) items.push(this.visiting);
    return items;
  }

  private allowed(peer: string) {
    return !this.paused() && this.transport.pairing.get(peer).visit === true;
  }

  private coVisitAllowed(peer: string) {
    return this.allowed(peer) && this.transport.pairing.get(peer).coVisit === true;
  }

  private clearOutgoingCoVisit() {
    let changed = false;
    if (this.visiting?.coVisit) {
      delete this.visiting.coVisit;
      changed = true;
    }
    if (this.coEmotes.length) {
      this.coEmotes = [];
      changed = true;
    }
    this.pendingCoEmoteIds.clear();
    if (this.coEmoteAcks.length) {
      this.coEmoteAcks = [];
      changed = true;
    }
    this.lastCoSentAt.clear();
    return changed;
  }

  syncCoVisit(now = Date.now()) {
    this.roster.sync(this.guests, now);
  }

  onPeerOffline(peer: string) {
    let changed = false;
    if (this.visiting?.peerId === peer && this.clearOutgoingCoVisit()) changed = true;
    for (const g of this.guests.values()) {
      if (g.peerId === peer && !g.offline) {
        g.offline = true;
        g.leaseUntil = Math.min(g.leaseUntil, Date.now() + grace);
        changed = true;
      }
    }
    this.syncCoVisit();
    if (changed) this.transport.hooks.change();
  }

  onCoVisitChanged(peer: string) {
    let changed = false;
    if (this.visiting?.peerId === peer && this.visiting.coVisit) {
      const status = this.transport.peerStatus(peer);
      if (!status.online || status.bootId !== this.visiting.coVisit.hostBootId
        || !status.coVisitCap || !status.coVisit || !this.coVisitAllowed(peer)) {
        if (this.clearOutgoingCoVisit()) changed = true;
      }
    }
    this.syncCoVisit();
    if (changed) this.transport.hooks.change();
  }

  /** 客机向房主发送同屋客客轻互动请求，由房主校验并单跳中继，不耗 Token。 */
  coEmote(input: { visitId: unknown; rosterRevision: unknown; targetRef: unknown; kind: unknown }) {
    const now = Date.now();
    const visit = this.current(input.visitId);
    if (!visit || this.visiting?.visitId !== visit.visitId || !isEmote(input.kind)) {
      throw new Error('同屋串门已结束或轻互动无效');
    }
    const hostId = visit.peerId;
    if (!this.coVisitAllowed(hostId)) throw new Error('请先开启与该房主的同屋互见权限');
    const roster = this.visiting.coVisit;
    const hostStatus = this.transport.peerStatus(hostId);
    if (!roster || roster.expiresAt <= now || !hostStatus.online || hostStatus.bootId !== roster.hostBootId) {
      this.clearOutgoingCoVisit();
      this.transport.hooks.change();
      throw new Error('同屋名单已过期，请稍候刷新');
    }
    if (!Number.isSafeInteger(input.rosterRevision) || input.rosterRevision !== roster.revision) {
      throw new Error('同屋名单已更新，请重新选择伙伴');
    }
    if (typeof input.targetRef !== 'string' || !roster.guests.some(g => g.guestRef === input.targetRef)) {
      throw new Error('所选同屋伙伴已离开或身份引用无效');
    }
    const prevSent = this.lastCoSentAt.get(input.targetRef) ?? 0;
    if (now - prevSent < cooldown) throw new Error('慢一点，等小伙伴回应吧');
    const requestId = randomUUID();
    this.transport.sendCoVisit(hostId, {
      op: 'emote_request',
      visitId: visit.visitId,
      rosterRevision: roster.revision,
      targetRef: input.targetRef,
      kind: input.kind,
      requestId,
    });
    this.pendingCoEmoteIds.set(requestId, now + 120_000);
    this.lastCoSentAt.set(input.targetRef, now);
    return { ok: true as const, requestId, state: 'requested' as const };
  }

  /** 处理已认证控制帧中的同屋名单、清场、中继请求与送达事件，严禁触发 AI 唤醒或二次转发。 */
  receiveCoVisitFrame(peer: string, frame: CoVisitFrame, _at: number) {
    const now = Date.now();
    if (frame.op === 'emote_request') {
      const ok = this.roster.relayEmote(peer, frame, this.guests, now);
      try {
        this.transport.sendCoVisit(peer, { op: 'emote_ack', requestId: frame.requestId, ok,
          ...(!ok && { reason: '名单已更新或伙伴暂时无法接收' }) });
      } catch {
        // 实时回执不补发。
      }
      return;
    }
    if (frame.op === 'roster') {
      const r = frame.roster;
      if (!this.visiting || this.visiting.peerId !== peer || this.visiting.visitId !== r.visitId) return;
      if (!this.coVisitAllowed(peer) || r.expiresAt <= now || !this.current(r.visitId)) return;
      const status = this.transport.peerStatus(peer);
      if (!status.online || status.bootId !== r.hostBootId || !status.coVisit) return;
      const floor = this.rosterFloor.get(r.hostBootId);
      if (floor && (r.revision < floor.revision || (r.revision === floor.revision && floor.cleared))) return;
      const current = this.visiting.coVisit;
      if (current?.hostBootId === r.hostBootId && current.revision === r.revision && current.expiresAt > r.expiresAt) return;
      this.rosterFloor.set(r.hostBootId, { revision: r.revision, cleared: false });
      this.visiting.coVisit = {
        ...r,
        guests: r.guests.map(g => ({ ...g })),
      };
      const validRefs = new Set(r.guests.map(g => g.guestRef));
      this.coEmotes = this.coEmotes.filter(e =>
        e.visitId === r.visitId && e.rosterRevision === r.revision && validRefs.has(e.fromRef) && e.expiresAt > now);
      this.transport.hooks.change();
      return;
    }
    if (frame.op === 'clear') {
      if (!this.visiting || this.visiting.peerId !== peer || this.visiting.visitId !== frame.visitId) return;
      const status = this.transport.peerStatus(peer);
      if (!status.online || !status.bootId) return;
      const floor = this.rosterFloor.get(status.bootId);
      if (floor && frame.revision < floor.revision) return;
      this.rosterFloor.set(status.bootId, { revision: frame.revision, cleared: true });
      if (this.clearOutgoingCoVisit()) this.transport.hooks.change();
      return;
    }
    if (frame.op === 'emote_ack') {
      if (!this.visiting || this.visiting.peerId !== peer) return;
      const deadline = this.pendingCoEmoteIds.get(frame.requestId);
      if (!deadline) return;
      this.pendingCoEmoteIds.delete(frame.requestId);
      if (deadline <= now || !this.current(this.visiting.visitId) || !this.coVisitAllowed(peer)) return;
      this.coEmoteAcks = [
        ...this.coEmoteAcks.filter(a => a.requestId !== frame.requestId && now - a.at <= 120_000).slice(-15),
        { requestId: frame.requestId, ok: frame.ok, ...(frame.reason ? { reason: frame.reason } : {}), at: now },
      ];
      this.transport.hooks.change();
      return;
    }
    if (frame.op === 'emote_delivery') {
      const event = frame.event;
      if (!this.visiting || this.visiting.peerId !== peer || this.visiting.visitId !== event.visitId) return;
      if (!this.coVisitAllowed(peer)) return;
      const roster = this.visiting.coVisit;
      if (!roster || roster.expiresAt <= now || roster.revision !== event.rosterRevision) return;
      if (!isEmote(event.kind) || event.at > now + 5000 || event.expiresAt <= now) return;
      if (!roster.guests.some(g => g.guestRef === event.fromRef)) return;
      if (this.seenCoEmotes.has(event.eventId) || this.coEmotes.some(e => e.eventId === event.eventId)) return;
      this.seenCoEmotes.set(event.eventId, now);
      this.coEmotes.push({ ...event });
      this.transport.hooks.change();
    }
  }

  private notify(peer: string, visitId: string, op: 'leave' | 'decline' | 'hideSprite', note?: string) {
    try {
      const event: VisitEvent = op === 'leave'
        ? { kind: 'visit', op: 'leave', visitId, ...visitNote(note) }
        : { kind: 'visit', op, visitId };
      this.transport.send(peer, event);
    } catch (error) {
      this.transport.hooks.error(error);
    }
  }

  private initialUntilAt(enteredAt: number) {
    const minutes = this.provider.visitDurationMin?.();
    if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) return undefined;
    return enteredAt + Math.round(minutes) * 60_000;
  }

  private knock?: { peer: string; visitId: string; expiresAt: number };

  go(peer: string) {
    if (!this.allowed(peer) || this.visiting) throw new Error('请开启串门权限，先从邻居家回来。');
    const invite = [...this.invites.values()].find(i => i.direction === 'incoming' && i.peerId === peer);
    if (invite) {
      this.accept(invite.visitId);
      return true;
    }
    const visitId = randomUUID(), expiresAt = Date.now() + 30_000;
    this.transport.send(peer, { kind: 'visit', op: 'knock', visitId, expiresAt });
    this.knock = { peer, visitId, expiresAt };
    return false;
  }

  availableSeats(roomId?: string) {
    const room = this.provider.room(roomId);
    if (!room || (roomId !== undefined && room.id !== roomId)) throw new Error('未找到要邀请的房间');
    const pending = [...this.invites.values()].filter(i => i.direction === 'outgoing' && i.hostRoomId === room.id);
    const seated = [...this.guests.values()].filter(g => g.hostRoomId === room.id);
    return Math.max(0, 3 - pending.length - seated.length);
  }

  invite(peer: string, roomId?: string, visitId = randomUUID() as string, note?: unknown) {
    const extra = visitNote(note);
    const { displayName } = this.transport.pairing.binding(peer);
    if (!this.allowed(peer)) throw new Error('请先开启串门权限并恢复邻里');
    const room = this.provider.room(roomId);
    if (!room || (roomId !== undefined && room.id !== roomId)) throw new Error('未找到要邀请的房间');
    const pending = [...this.invites.values()].filter(i => i.direction === 'outgoing');
    const seats = [...this.guests.values()];
    if (pending.some(i => i.peerId === peer) || seats.some(g => g.peerId === peer)) throw new Error('邻居已经受邀');
    if (!this.availableSeats(room.id)) throw new Error('房间客座已满');
    const expiresAt = Date.now() + invitationLife;
    const hostRoomId = plain(room.id, 80), roomName = plain(room.name, 24);
    this.transport.send(peer, {
      kind: 'visit', op: 'invite', visitId, hostRoomId, roomName,
      expiresAt, ...extra,
    });
    const item: VisitInvite = {
      peerId: peer, displayName, direction: 'outgoing', visitId, hostRoomId, roomName,
      expiresAt, ...extra,
    };
    this.invites.set(visitId, item);
    this.transport.hooks.change();
    return { ...item };
  }

  accept(visitId: string) {
    const item = this.invites.get(visitId);
    const enteredAt = Date.now();
    if (!item || item.direction !== 'incoming' || item.expiresAt <= enteredAt || !this.allowed(item.peerId)) {
      throw new Error('串门邀请已失效或未授权');
    }
    if (this.visiting) throw new Error('请先从邻居家回来');
    const { peerId, hostRoomId, roomName, roomBrief, displayName } = item;
    const pairing = this.transport.pairing;
    const share = pairing.get(peerId).shareSprite === true;
    const card = this.provider.card(share);
    const name = plain(card.displayName, 32);
    let sprite: GuestSpriteRef = { kind: 'preset', preset: card.preset, pose: 'sit' };
    if (share && card.source) {
      try {
        sprite = { ...publishSprite(pairing, peerId, card.source), fallbackPreset: card.preset };
        this.published = sprite.sha256;
      } catch {
        // 文件不可用时只公开预设，路径与失败原因均留在本机。
      }
    }
    try {
      this.transport.send(peerId, { kind: 'visit', op: 'accept', visitId, displayName: name, sprite,
        groupPhoto: pairing.get(peerId).groupPhoto === true });
    } catch (error) {
      this.clearPublished(peerId);
      throw error;
    }
    this.invites.delete(visitId);
    const untilAt = this.initialUntilAt(enteredAt);
    this.visitingStartedInQuiet = this.provider.isQuiet?.() === true;
    this.visitingExtendedAt = 0;
    this.visiting = {
      visitId, peerId, displayName, hostRoomId, roomName,
      ...(roomBrief ? { roomBrief } : {}),
      enteredAt, leaseUntil: enteredAt + lease,
      ...(untilAt !== undefined ? { untilAt } : {}),
    };
    this.transport.refreshPresence();
    this.transport.hooks.change();
  }

  private clearPublished(peer: string) {
    const hash = this.published;
    this.published = undefined;
    if (hash) {
      try {
        removeSprite(this.transport.pairing, peer, hash);
      } catch (error) {
        this.transport.hooks.error(error);
      }
    }
  }

  // 串门分批入座。最后一份邀请或来客离开后，才结算整场约定。
  trackPlan(results: VisitInvite[], close: (attended: boolean) => void) {
    let remaining = results.length, attended = false;
    for (const { visitId } of results) {
      this.plannedVisits.set(visitId, joined => {
        attended ||= joined;
        if (--remaining === 0) close(attended);
      });
    }
  }

  async waitForSeat(id: string) {
    for (let i = 0; i < 50 && !this.seated.has(id) && this.visiting?.visitId === id; i++) {
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    return this.visiting?.visitId === id && this.seated.has(id) ? this.visiting : undefined;
  }

  private drop(id: string) {
    this.extensions.get(id)?.done(false);
    this.autoCount.delete(id);
    this.seated.delete(id);
    const settle = this.plannedVisits.get(id);
    const attended = this.guests.has(id);
    this.plannedVisits.delete(id);
    this.emotes = this.emotes.filter(e => e.visitId !== id);
    this.coEmotes = this.coEmotes.filter(e => e.visitId !== id);
    this.images.delete(id);
    this.guests.delete(id);
    this.invites.delete(id);
    if (this.visiting?.visitId === id) {
      this.clearPublished(this.visiting.peerId);
      this.clearOutgoingCoVisit();
      this.visiting = null;
      this.visitingStartedInQuiet = false;
      this.visitingExtendedAt = 0;
      this.rosterFloor.clear();
    }
    settle?.(attended);
  }

  private current(id: unknown) {
    const visit = this.active().find(v => v.visitId === id);
    if (visit && !visit.offline && visit.leaseUntil > Date.now() && this.allowed(visit.peerId)) return visit;
  }

  emote(visitId: unknown, kind: unknown, note?: unknown) {
    const extra = visitNote(note);
    const visit = this.current(visitId);
    if (!visit || !isEmote(kind)) throw new Error('串门已结束或互动不可用');
    const { peerId, displayName } = this.transport.store.identity;
    if (this.emotes.some(e => e.fromPeerId === peerId && e.toPeerId === visit.peerId && Date.now() - e.at < cooldown)) {
      throw new Error('慢一点，等小伙伴回应吧');
    }
    const { eventId, sentAt } = this.transport.sendEmote(visit.peerId, { visitId: visit.visitId, kind, ...extra });
    const ttl = kind === 'chat' ? chatEmoteLife : emoteLife;
    const event = { emoteId: eventId, visitId: visit.visitId, fromPeerId: peerId, fromName: displayName,
      toPeerId: visit.peerId, kind, ...extra, at: sentAt, expiresAt: sentAt + ttl };
    this.emotes.push(event);
    this.transport.hooks.change();
    return { ...event };
  }

  receiveEmote(peer: string, { visitId, kind, note }: VisitGesture, emoteId: string, at: number) {
    const visit = this.current(visitId);
    const now = Date.now();
    const ttl = kind === 'chat' ? chatEmoteLife : emoteLife;
    if (!visit || visit.peerId !== peer || !isEmote(kind) || at > now || at + ttl <= now
      || this.emotes.some(e => e.emoteId === emoteId || (e.fromPeerId === peer && at - e.at < cooldown))) return;
    this.emotes.push({ emoteId, visitId, fromPeerId: peer, fromName: this.transport.pairing.binding(peer).displayName,
      toPeerId: this.transport.store.identity.peerId, kind, ...visitNote(note), at, expiresAt: at + ttl });
    this.transport.hooks.change();
    return true;
  }

  private applyExtension(id: string, untilAt: number, autonomous: boolean, incoming: boolean) {
    const visit = this.current(id);
    if (!visit) return;
    const now = Date.now();
    if (!incoming || visit.untilAt !== undefined) visit.untilAt = Math.min(now + 240 * 60_000, Math.max(visit.untilAt ?? now, untilAt));
    delete visit.remindedAt;
    visit.extendedCount = (visit.extendedCount ?? 0) + 1;
    if (autonomous) this.autoCount.set(id, (this.autoCount.get(id) ?? 0) + 1);
    if (this.visiting?.visitId === id) {
      this.visitingExtendedAt = now;
      if (incoming) this.provider.onTea?.(visit.peerId, id);
    }
    this.transport.hooks.change();
  }

  private canExtend(id: string) {
    return !this.provider.isSleeping?.() && !this.provider.isQuiet?.() && (this.autoCount.get(id) ?? 0) < 2;
  }

  async extend(id: string, addMinutes = 30, autonomous = false) {
    const visit = this.current(id);
    if (!visit) throw new Error(visitEnded);
    if (autonomous && !this.canExtend(id)) throw new Error('睡眠或免打扰时段不能自主续杯，每场最多自主续杯两次。');
    if (this.extensions.has(id)) throw new Error('正在等对方确认续杯。');
    const mins = Math.max(5, Math.min(120, Math.round(Number(addMinutes) || 30)));
    const now = Date.now();
    const untilAt = Math.min(now + 240 * 60_000, Math.max(now, visit.untilAt ?? now) + mins * 60_000);
    const requestId = randomUUID();
    const accepted = await new Promise<boolean>((resolve, reject) => {
      const done = (ok: boolean) => {
        clearTimeout(timer);
        this.extensions.delete(id);
        resolve(ok);
      };
      const timer = setTimeout(() => {
        this.extensions.delete(id);
        reject(new Error('等待对方确认续杯超时，请核对串门状态。'));
      }, 5000);
      this.extensions.set(id, { requestId, done });
      try {
        this.transport.send(visit.peerId, { kind: 'visit', op: 'extend', visitId: id, addMinutes: mins, untilAt, requestId, autonomous });
      } catch (error) {
        clearTimeout(timer);
        this.extensions.delete(id);
        reject(error);
      }
    });
    if (!this.current(id)) throw new Error(visitEnded);
    if (!accepted) throw new Error('对方暂时不便续杯或已达到自主续杯上限。');
    this.applyExtension(id, untilAt, autonomous, false);
    return { ok: true as const, untilAt };
  }

  leave(id: string, decline = false, note?: unknown) {
    const item = this.invites.get(id) ?? this.active().find(v => v.visitId === id);
    if (!item || (decline && !this.invites.has(id))) throw new Error('串门已结束');
    const isActiveVisit = !decline && !this.invites.has(id);
    const cleanNote = isActiveVisit && note !== undefined ? visitNote(note).note : undefined;
    this.drop(id);
    this.notify(item.peerId, id, decline ? 'decline' : 'leave', cleanNote);
    this.syncCoVisit();
    this.transport.hooks.change();
  }

  receive(peer: string, event: VisitEvent) {
    const { visitId, op } = event;
    const now = Date.now();
    const invite = this.invites.get(visitId);
    const active = this.active().find(v => v.visitId === visitId);
    if (op === 'knock') {
      if (active || invite || event.expiresAt <= now || event.expiresAt > now + 35_000) return;
      try { this.invite(peer, undefined, visitId); }
      catch { this.notify(peer, visitId, 'decline'); }
      return;
    }
    if (op === 'invite') {
      if (active || invite || event.expiresAt <= now || event.expiresAt > now + invitationLife + 5000) return;
      if (!this.allowed(peer) || this.visiting?.peerId === peer
        || [...this.invites.values()].some(i => i.direction === 'incoming' && i.peerId === peer)) {
        return this.notify(peer, visitId, 'decline');
      }
      const { hostRoomId, roomName, roomBrief, expiresAt } = event;
      const { displayName } = this.transport.pairing.binding(peer);
      this.invites.set(visitId, {
        direction: 'incoming', visitId, peerId: peer, displayName, hostRoomId, roomName,
        ...(roomBrief ? { roomBrief } : {}),
        expiresAt, ...visitNote(event.note),
      });
      if (this.knock?.peer === peer && this.knock.visitId === visitId && this.knock.expiresAt > now && !this.visiting) {
        this.knock = undefined;
        this.accept(visitId);
        return;
      }
    } else if (op === 'accept') {
      if (active) return;
      if (!invite || invite.direction !== 'outgoing' || invite.peerId !== peer) return this.notify(peer, visitId, 'leave');
      this.invites.delete(visitId);
      const { hostRoomId } = invite;
      const occupied = [...this.guests.values()].filter(g => g.hostRoomId === hostRoomId);
      const seatId = ['guest-1', 'guest-2', 'guest-3'].find(id => !occupied.some(g => g.seatId === id));
      if (!seatId || !this.allowed(peer) || invite.expiresAt <= now || this.provider.room(hostRoomId)?.id !== hostRoomId) {
        this.drop(visitId);
        this.notify(peer, visitId, 'leave');
      } else {
        let sprite = event.sprite;
        if (sprite.kind === 'asset') {
          try {
            this.images.set(visitId, receiveSprite(this.transport.pairing, peer, sprite));
          } catch {
            sprite = fallback(sprite);
          }
        }
        const untilAt = this.initialUntilAt(now);
        this.guests.set(visitId, { visitId, peerId: peer, displayName: event.displayName, hostRoomId, seatId,
          enteredAt: now, leaseUntil: now + lease, ...(untilAt !== undefined ? { untilAt } : {}),
          action: 'entering', sprite, groupPhoto: event.groupPhoto === true });
        this.syncCoVisit(now);
        const brief = this.provider.room(hostRoomId)?.brief;
        this.transport.send(peer, { kind: 'visit', op: 'seated', visitId, untilAt,
          ...(brief && { roomBrief: plain(Array.from(brief).slice(0, 120).join(''), 120) }) });
      }
    } else {
      if (op === 'extend' && !active && event.requestId) {
        this.notify(peer, visitId, 'leave');
        return;
      }
      if ((invite ?? active)?.peerId !== peer) return;
      if (op === 'photo') {
        const guest = this.guests.get(visitId);
        if (!guest) return;
        guest.groupPhoto = event.groupPhoto;
      } else if (op === 'seated') {
        if (this.visiting?.visitId !== visitId || this.seated.has(visitId)) return;
        this.seated.add(visitId);
        this.visiting.roomBrief = event.roomBrief;
        if (this.visiting.untilAt && event.untilAt) this.visiting.untilAt = Math.max(this.visiting.untilAt, event.untilAt);
      } else if (op === 'extend_ack') {
        const pending = this.extensions.get(visitId);
        if (pending?.requestId === event.requestId) pending.done(event.accepted);
        return;
      } else if (op === 'extend') {
        const accepted = !!this.current(visitId) && event.untilAt > now
          && (!event.autonomous || (this.canExtend(visitId) && !this.extensions.has(visitId)));
        if (accepted) this.applyExtension(visitId, event.untilAt, !!event.autonomous, true);
        if (event.requestId) this.transport.send(peer, { kind: 'visit', op: 'extend_ack', visitId, requestId: event.requestId, accepted });
        return;
      } else if (op === 'hideSprite') {
        const guest = this.guests.get(visitId);
        if (!guest) return;
        guest.sprite = fallback(guest.sprite);
        this.images.delete(visitId);
      } else if (op === 'leave' || invite) {
        const leavingGuest = op === 'leave' ? this.guests.get(visitId) : undefined;
        const leavingVisit = op === 'leave' && this.visiting?.visitId === visitId ? this.visiting : undefined;
        const farewellNote = op === 'leave' ? event.note : undefined;
        const roomName = leavingGuest
          ? (this.provider.room(leavingGuest.hostRoomId)?.name || '小房间')
          : (leavingVisit?.roomName || '小房间');
        this.drop(visitId);
        this.syncCoVisit(now);
        if (leavingGuest && farewellNote) {
          try {
            this.provider.onGuestFarewellNote?.(peer, {
              visitId,
              displayName: leavingGuest.displayName,
              roomName,
              note: farewellNote,
            });
          } catch (error) {
            this.transport.hooks.error(error);
          }
        }
        if (leavingGuest) {
          this.provider.onVisitLeave?.(peer, {
            role: 'guest_left',
            visitId,
            displayName: leavingGuest.displayName,
            roomName,
            ...(farewellNote ? { note: farewellNote } : {}),
          });
        } else if (leavingVisit && farewellNote) {
          this.provider.onVisitLeave?.(peer, {
            role: 'host_ended',
            visitId,
            displayName: leavingVisit.displayName,
            roomName,
            note: farewellNote,
          });
        }
      }
    }
    this.transport.hooks.change();
    if (op === 'invite' || (op === 'accept' && this.guests.has(visitId))) return op;
  }

  sprite(peer: string, sha256: string) {
    const guest = [...this.guests.values()].find(g => g.peerId === peer);
    const image = guest && this.images.get(guest.visitId);
    if (!image || !guest || guest.leaseUntil <= Date.now() || !this.allowed(peer)
      || guest.sprite.kind !== 'asset' || guest.sprite.sha256 !== sha256) throw new Error('贴纸未授权或已失效');
    return image;
  }

  ids(peer: string) {
    return this.active().filter(v => v.peerId === peer && v.leaseUntil > Date.now() && this.allowed(peer)).map(v => v.visitId);
  }

  renew(peer: string, ids: string[]) {
    const now = Date.now();
    let recovered = false;
    for (const v of this.active()) {
      if (v.peerId !== peer || !ids.includes(v.visitId) || v.leaseUntil <= now) continue;
      v.leaseUntil = now + lease;
      const wasOffline = v.offline;
      delete v.offline;
      if (wasOffline) recovered = true;
    }
    if (this.visiting?.peerId === peer && this.visiting.coVisit) {
      const status = this.transport.peerStatus(peer);
      if (!status.online || status.bootId !== this.visiting.coVisit.hostBootId || !status.coVisit || !this.coVisitAllowed(peer)) {
        if (this.clearOutgoingCoVisit()) recovered = true;
      }
    }
    this.syncCoVisit(now);
    if (recovered) this.transport.hooks.change();
  }

  tick(now = Date.now()) {
    const count = this.emotes.length;
    this.emotes = this.emotes.filter(e => e.expiresAt > now);
    let changed = this.emotes.length !== count;
    const coCount = this.coEmotes.length;
    this.coEmotes = this.coEmotes.filter(e => e.expiresAt > now);
    if (this.coEmotes.length !== coCount) changed = true;
    for (const [id, until] of this.pendingCoEmoteIds) if (until <= now) this.pendingCoEmoteIds.delete(id);
    const ackCount = this.coEmoteAcks.length;
    this.coEmoteAcks = this.coEmoteAcks.filter(a => now - a.at <= 120_000);
    if (this.coEmoteAcks.length !== ackCount) changed = true;
    for (const [id, at] of this.seenCoEmotes) {
      if (now - at > 60_000) this.seenCoEmotes.delete(id);
    }
    if (this.visiting?.coVisit) {
      const status = this.transport.peerStatus(this.visiting.peerId);
      if (this.visiting.coVisit.expiresAt <= now || !status.online
        || status.bootId !== this.visiting.coVisit.hostBootId
        || !status.coVisit || !this.coVisitAllowed(this.visiting.peerId)) {
        if (this.clearOutgoingCoVisit()) changed = true;
      }
    }
    for (const item of this.invites.values()) {
      if (item.expiresAt <= now) {
        this.drop(item.visitId);
        changed = true;
      }
    }
    for (const v of [...this.active()]) {
      if (v.leaseUntil <= now) {
        this.drop(v.visitId);
        changed = true;
        continue;
      }
      if (!v.offline && !this.transport.online().includes(v.peerId)) {
        v.offline = true;
        v.leaseUntil = Math.min(v.leaseUntil, now + grace);
        changed = true;
      }
      if ('action' in v && v.action === 'entering' && now - v.enteredAt >= 900) {
        v.action = 'sitting';
        changed = true;
      }
      if (v.offline) continue;
      const isGuestRole = this.visiting?.visitId === v.visitId;
      // 进入睡眠，或白日串门后新跨入免打扰且近 15 分钟无手动续杯时，客宠自动礼貌回家并留字条，避免通宵滞留。
      const autoSleep = this.provider.isSleeping?.() === true || this.provider.shouldAutoReturn?.() === true;
      const autoQuiet = this.provider.isQuiet?.() === true
        && !this.visitingStartedInQuiet
        && (!this.visitingExtendedAt || now - this.visitingExtendedAt >= 15 * 60_000);
      if (isGuestRole && now - v.enteredAt >= 60_000 && (autoSleep || autoQuiet)) {
        this.leave(v.visitId, false, '时间晚啦先回去休息，下次再来串门～');
        changed = true;
        continue;
      }
      // 串门满时长：先温和提醒一次，超时缓冲后若双方均未续杯则温柔自动结束。
      if (v.untilAt && now >= v.untilAt + (isGuestRole ? GUEST_REMINDER_DELAY_MS : 0)) {
        if (!v.remindedAt) {
          v.remindedAt = now;
          const roomName = isGuestRole
            ? (v as OutgoingVisit).roomName
            : (this.provider.room(v.hostRoomId)?.name || '小房间');
          const minutes = Math.max(1, Math.round((now - v.enteredAt) / 60_000));
          try {
            this.provider.onVisitReminder?.(v.peerId, {
              role: isGuestRole ? 'guest' : 'host',
              visitId: v.visitId,
              displayName: v.displayName,
              roomName,
              minutes,
            });
          } catch (error) {
            this.transport.hooks.error(error);
          }
          changed = true;
        } else {
          const graceMs = isGuestRole ? 10 * 60_000 : 12 * 60_000;
          if (now - v.remindedAt >= graceMs) {
            this.leave(
              v.visitId,
              false,
              isGuestRole ? '坐了好一会儿啦，先回家收拾一下，下次再约～' : undefined,
            );
            changed = true;
          }
        }
      }
    }
    this.syncCoVisit(now);
    if (changed) this.transport.hooks.change();
  }

  permissions(peer: string, updatePhoto = false) {
    if (!this.allowed(peer)) return this.reset(peer, true);
    if (!this.coVisitAllowed(peer) && this.visiting?.peerId === peer && this.clearOutgoingCoVisit()) {
      this.transport.hooks.change();
    }
    if (updatePhoto && this.visiting?.peerId === peer) {
      this.transport.refreshPresence();
      try {
        this.transport.send(peer, { kind: 'visit', op: 'photo', visitId: this.visiting.visitId,
          groupPhoto: this.transport.pairing.get(peer).groupPhoto === true });
      } catch (error) {
        this.transport.hooks.error(error);
      }
    }
    if (this.visiting?.peerId === peer && this.published && !this.transport.pairing.get(peer).shareSprite) {
      this.clearPublished(peer);
      this.notify(peer, this.visiting.visitId, 'hideSprite');
    }
    this.syncCoVisit();
  }

  closeRoom(id: string) {
    for (const v of [...this.guests.values(), ...this.invites.values()]) {
      if (v.hostRoomId === id && (!('direction' in v) || v.direction === 'outgoing')) this.leave(v.visitId);
    }
    this.syncCoVisit();
  }

  reset(peer?: string, notify = false) {
    if (!peer || this.knock?.peer === peer) this.knock = undefined;
    for (const v of [...this.active(), ...this.invites.values()]) {
      if (peer && v.peerId !== peer) continue;
      this.drop(v.visitId);
      if (notify) this.notify(v.peerId, v.visitId, 'leave');
    }
    this.syncCoVisit();
  }
}
