import { watch, type FSWatcher } from 'node:fs';
import { createServer, createConnection, type Socket } from 'node:net';
import { randomUUID } from 'node:crypto';
import { NeighborhoodMedia } from './media.ts';
import { Pairing, type Packet } from './pairing.ts';
import { dayOf, type NeighborhoodStore } from './store.ts';
import { coVisitFrame, plain, project, visitGesture, type VisitGesture as Gesture, type CoVisitFrame, type NeighborhoodCapabilities, type WireEvent } from './protocol.ts';
import type { ActivityBinding, SharedActivityPhoto } from './shared-types.ts';

type Link = {
  socket: Socket;
  peer?: string;
  boot?: string;
  challenge: string;
  remote?: string;
  available: boolean;
  busyReason?: string;
  lounge?: boolean;
  visit?: boolean;
  coVisit?: boolean;
  visitPhoto?: Map<string, boolean>;
  caps?: NeighborhoodCapabilities;
  manualConfirm?: boolean;
  lastHeartbeat: number;
  sentSeq?: number;
  ackDue?: number;
  lastSeen: number;
  active: number;
};
type Cursor = { channel: string; seq: number };
type Outbox = { seq: number; pending?: Packet; ackedSeq?: number; mailId?: string };
const maxPending = 4096;
type Hooks = {
  activityUpdate?(kind: ActivityBinding['kind'], peer: string, chat: boolean, addedDishName?: string): void;
  activityPhotos?(binding: ActivityBinding): SharedActivityPhoto[];
  closeActivity?(binding: ActivityBinding): void;
  onPeerOnline?(peer: string): void;
  tickLounge?(now: number): void;
  loungeChanged?(peer: string): void;
  coVisitChanged?(peer: string): void;
  coVisitFrame?(peer: string, frame: CoVisitFrame, at: number): void;
  peerOffline?(peer: string): void;
  visitIds?(peer: string): string[];
  renew?(peer: string, visitIds: string[]): void;
  emote?(peer: string, gesture: Gesture, id: string, at: number): void;
  tickVisits?(now: number): void;
  tickFridge?(now: number): void;
  receive(peer: string, event: WireEvent): void;
  paused?(): boolean;
  available?(): boolean;
  onPeerIdle?(): void;
  busyReason?(): string | undefined;
  change(): void;
  error(error: unknown): void;
};

const MAX_FRAME = 64 * 1024;

// 只接管明确拒绝连接的旧公告，超时或其他网络异常不能证明对方已退出。
function refused(port: number) {
  return new Promise<boolean>(resolve => {
    const socket = createConnection(port, '127.0.0.1');
    const finish = (dead: boolean) => {
      socket.destroy();
      resolve(dead);
    };
    socket.once('connect', () => finish(false));
    socket.once('error', error => finish((error as NodeJS.ErrnoException).code === 'ECONNREFUSED'));
    socket.setTimeout(2500, () => finish(false));
  });
}

export class Transport {
  readonly store: NeighborhoodStore;
  readonly pairing: Pairing;
  readonly media: NeighborhoodMedia;
  readonly hooks: Hooks;
  readonly server = createServer(socket => this.attach(socket));
  private links = new Set<Link>();
  private live = new Map<string, Link>();
  private backoff = new Map<string, { until: number; delay: number }>();
  private watcher?: FSWatcher;
  private timer?: ReturnType<typeof setInterval>;
  private queued?: ReturnType<typeof setTimeout>;
  private gaps = new Map<string, string>();
  private missing = new Map<string, string>();
  private lastScan = 0;
  private lastAd = 0;
  private startedAt = 0;
  private stopped = false;
  conflict = false;
  port = 0;

  constructor(pairing: Pairing, hooks: Hooks) {
    this.pairing = pairing;
    this.media = new NeighborhoodMedia(pairing);
    this.store = pairing.store;
    this.hooks = hooks;
  }

  async start() {
    this.startedAt = Date.now();
    await this.store.clearDeadAnnouncements(refused);
    this.store.assertUnique();
    this.server.maxConnections = 96;
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(0, '127.0.0.1', () => {
        this.server.off('error', reject);
        this.server.on('error', this.hooks.error);
        resolve();
      });
    });
    try {
      const address = this.server.address();
      if (!address || typeof address === 'string') throw new Error('邻里端口不可用');
      this.port = address.port;
      this.advertise();
      this.store.assertUnique();
      this.guard(() => {
        this.watcher = watch(this.store.shared.root, { recursive: true }, (_, path) => {
          if (this.stopped || this.queued || (path && !path.endsWith('.evt') && !path.startsWith('pairing'))) return;
          this.queued = setTimeout(() => {
            this.queued = undefined;
            this.guard(() => this.scan());
          }, 35);
        });
        this.watcher.on('error', this.hooks.error);
      });
      this.scan();
      this.timer = setInterval(() => this.guard(() => this.tick()), 1000);
      this.timer.unref();
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  private guard(action: () => void) {
    if (this.stopped || this.conflict) return;
    try {
      action();
    } catch (error) {
      this.hooks.error(error);
    }
  }

  private check(peer?: string) {
    if (this.stopped || this.conflict) throw new Error('邻里通信已停止，请检查身份');
    try {
      this.store.assertUnique();
    } catch (error) {
      this.conflict = true;
      for (const link of this.links) link.socket.destroy();
      this.hooks.change();
      throw error;
    }
    if (peer && this.store.discover(peer).length > 1) throw new Error('邻居身份冲突，请重新生成身份');
  }

  private advertise() {
    this.store.announce(this.port);
    this.lastAd = Date.now();
  }

  warnings() {
    return Object.fromEntries([...this.missing, ...this.gaps]);
  }

  private warn(map: Map<string, string>, peer: string, warning?: string) {
    if (map.get(peer) === warning) return;
    if (warning) map.set(peer, warning);
    else map.delete(peer);
    this.hooks.change();
  }

  online() {
    return [...this.live.keys()];
  }

  peerStatus(peer: string) {
    const link = this.live.get(peer);
    if (!link?.boot || !link.socket.writable) return { online: false, busyReason: '离线', coVisit: false, coVisitCap: false, recipeMailCap: false };
    return { online: true, bootId: link.boot, lounge: link.lounge, visit: link.visit, manualConfirm: link.manualConfirm,
      coVisit: link.coVisit === true, coVisitCap: link.caps?.coVisit === 1, recipeMailCap: link.caps?.recipeMail === 1,
      scopedRoomInviteCap: link.caps?.scopedRoomInvite === 1,
      activityFarewellCap: link.caps?.activityFarewell === 1,
      busyReason: link.available ? undefined : link.busyReason || '忙碌中' };
  }

  /** 判断对端是否支持手抄菜谱卡片：已知不支持的旧版客户端直接拦截，避免丢包或整信被拒。 */
  recipeMailCapability(peer: string): 'supported' | 'unsupported' | 'unknown' {
    const status = this.peerStatus(peer);
    if (status.online) return status.recipeMailCap ? 'supported' : 'unsupported';
    const channel = this.pairing.binding(peer).channelId;
    const cached = this.store.local.read<{ recipeMail?: boolean } | null>('caps/' + channel + '.json', null);
    return cached?.recipeMail === true ? 'supported' : cached?.recipeMail === false ? 'unsupported' : 'unknown';
  }

  visitPhotoAllowed(peer: string, visitId: string) {
    const link = this.live.get(peer);
    return !!link?.boot && link.socket.writable && !link.socket.destroyed
      && Date.now() - link.lastSeen <= 45_000 && link.visitPhoto?.get(visitId) === true;
  }

  // 纯共享目录通信也要遵守对端的审核设置，按配对通道隔离旧授权。
  requiresReview(peer: string) {
    const channel = this.pairing.binding(peer).channelId;
    return this.peerStatus(peer).manualConfirm ?? this.store.local.read('review/' + channel + '.json', false);
  }

  refreshPresence() {
    for (const link of this.live.values()) this.guard(() => this.heartbeat(link));
  }

  disconnect(peer: string) {
    this.gaps.delete(peer);
    this.missing.delete(peer);
    for (const link of this.links) if (link.peer === peer) link.socket.destroy();
    this.live.delete(peer);
  }

  private tick() {
    this.check();
    const now = Date.now();
    if (this.pairing.expire()) this.hooks.change();
    this.guard(() => this.hooks.tickLounge?.(now));
    this.guard(() => this.hooks.tickVisits?.(now));
    this.guard(() => this.hooks.tickFridge?.(now));
    if (now - this.lastAd >= 15_000) this.guard(() => this.advertise());
    if (now - this.lastScan >= 25_000) this.guard(() => this.scan());
    for (const link of this.links) {
      const interval = now - link.active < 30_000 ? 5000 : 15_000;
      if (now - link.lastSeen > (link.boot ? 45_000 : 5000)) link.socket.destroy();
      else if (link.boot && (now - link.lastHeartbeat >= interval || (link.ackDue ?? Infinity) <= now)) this.guard(() => this.heartbeat(link));
    }
    for (const { peerId } of this.pairing.list()) {
      if (peerId < this.store.identity.peerId || this.live.has(peerId)
        || (this.backoff.get(peerId)?.until ?? 0) > now || [...this.links].some(link => link.peer === peerId)) continue;
      const found = this.store.discover(peerId);
      if (found.length !== 1) continue;
      const socket = createConnection(found[0].port, '127.0.0.1');
      const link = this.attach(socket, peerId);
      socket.once('connect', () => this.guard(() => this.heartbeat(link)));
    }
  }

  private attach(socket: Socket, peer?: string): Link {
    const link: Link = { socket, peer, challenge: randomUUID(), lastHeartbeat: 0, lastSeen: Date.now(), active: 0, available: false };
    this.links.add(link);
    let buffer = Buffer.alloc(0);
    socket.setNoDelay(true);
    socket.on('error', () => socket.destroy());
    socket.on('close', () => {
      this.links.delete(link);
      if (this.stopped) return;
      if (peer) {
        const delay = Math.min((this.backoff.get(peer)?.delay ?? 500) * 2, 30_000);
        this.backoff.set(peer, { until: Date.now() + delay, delay });
      }
      if (link.peer && this.live.get(link.peer) === link) {
        this.live.delete(link.peer);
        this.guard(() => this.hooks.peerOffline?.(link.peer!));
        this.guard(this.hooks.change);
      }
    });
    socket.on('data', chunk => {
      try {
        buffer = Buffer.concat([buffer, typeof chunk === 'string' ? Buffer.from(chunk) : chunk]);
        while (buffer.length >= 4) {
          const size = buffer.readUInt32BE();
          if (!size || size + 4 >= MAX_FRAME) throw new Error('非法帧长');
          if (buffer.length < size + 4) return;
          this.frame(link, JSON.parse(buffer.toString('utf8', 4, size + 4)));
          buffer = buffer.subarray(size + 4);
        }
      } catch {
        socket.destroy();
      }
    });
    return link;
  }

  private write(link: Link, packet: Packet) {
    const bytes = Buffer.from(JSON.stringify(packet));
    if (bytes.length + 4 >= MAX_FRAME || link.socket.writableLength > MAX_FRAME * 4) return link.socket.destroy();
    const prefix = Buffer.alloc(4);
    prefix.writeUInt32BE(bytes.length);
    link.socket.write(Buffer.concat([prefix, bytes]));
  }

  // 复用已认证连接的控制帧，轻互动不占业务序号，不进共享目录，也不离线补发。
  sendEmote(peer: string, gesture: Gesture) {
    this.check(peer);
    const link = this.live.get(peer);
    if (!link?.boot || !link.socket.writable) throw new Error('邻居暂时离线了');
    return this.heartbeat(link, visitGesture(gesture));
  }

  // 复用已认证连接的控制帧，同屋名单和客客轻互动不占业务序号，也不写入共享目录。
  sendCoVisit(peer: string, frame: CoVisitFrame) {
    this.check(peer);
    const link = this.live.get(peer);
    if (!link?.boot || !link.socket.writable) throw new Error('邻居暂时离线了');
    if (link.caps?.coVisit !== 1) throw new Error('对端当前版本暂不支持同屋互见');
    return this.heartbeat(link, undefined, coVisitFrame(frame));
  }

  private heartbeat(link: Link, gesture?: Gesture, coVisit?: CoVisitFrame) {
    link.lastHeartbeat = Date.now();
    const busyReason = this.hooks.busyReason?.();
    const channel = this.pairing.binding(link.peer!).channelId;
    const perm = this.pairing.get(link.peer!);
    const visits = this.hooks.visitIds?.(link.peer!);
    link.ackDue = undefined;
    const packet = this.pairing.seal(link.peer!, 0, {
      ackedSeq: this.cursor(link.peer!, channel),
      sentSeq: this.box(channel).seq,
      gesture,
      coVisitFrame: coVisit,
      caps: { coVisit: 1, scopedRoomInvite: 1, recipeMail: 1, activityFarewell: 1 } satisfies NeighborhoodCapabilities,
      coVisit: perm.coVisit === true,
      visits,
      visitPhoto: Object.fromEntries((visits ?? []).map(id => [id, perm.groupPhoto === true])),
      boot: this.store.identity.bootId, challenge: link.challenge, echo: link.remote,
      lounge: perm.lounge, visit: perm.visit,
      manualConfirm: perm.publishMode === 'manual_confirm',
      available: !busyReason && (this.hooks.available?.() ?? true),
      busyReason: busyReason ? plain(busyReason, 24) : undefined,
    });
    this.write(link, packet);
    return packet;
  }

  private frame(link: Link, packet: Packet) {
    const peer = packet.senderId;
    if (link.peer && link.peer !== peer) throw new Error('连接身份不匹配');
    this.pairing.binding(peer);
    this.check(peer);
    if (packet.seq === 0) {
      const hello = this.pairing.open(packet, true) as {
        boot: string; challenge: string; echo?: string; available: boolean; visits?: string[]; gesture?: Gesture;
        coVisit?: boolean; caps?: NeighborhoodCapabilities; coVisitFrame?: unknown; visitPhoto?: Record<string, unknown>;
        busyReason?: string; lounge?: boolean; visit?: boolean; manualConfirm?: boolean; ackedSeq?: number; sentSeq?: number;
      };
      if (typeof hello.challenge !== 'string' || this.store.discover(peer)[0]?.bootId !== hello.boot
        || (link.remote && link.remote !== hello.challenge)) throw new Error('无效握手');
      link.peer = peer;
      const first = !link.remote;
      link.remote = hello.challenge;
      if (first) this.heartbeat(link);
      if (hello.echo !== link.challenge) {
        if (!first) throw new Error('无效应答');
        return;
      }
      const reason = hello.available || hello.busyReason === undefined ? undefined : plain(hello.busyReason, 24);
      const connected = !link.boot;
      const loungeChanged = connected || link.lounge !== hello.lounge;
      const changed = !link.boot || link.available !== hello.available || link.busyReason !== reason || link.lounge !== hello.lounge;
      const resumed = link.busyReason === '邻里已暂停' && reason !== '邻里已暂停';
      if (typeof hello.manualConfirm === 'boolean' && link.manualConfirm !== hello.manualConfirm) {
        this.store.local.write('review/' + packet.channelId + '.json', hello.manualConfirm);
        link.manualConfirm = hello.manualConfirm;
      }
      const nextCoVisit = hello.coVisit === true;
      const nextCaps: NeighborhoodCapabilities = {
        ...(hello.caps?.coVisit === 1 && { coVisit: 1 as const }),
        ...(hello.caps?.scopedRoomInvite === 1 && { scopedRoomInvite: 1 as const }),
        ...(hello.caps?.recipeMail === 1 && { recipeMail: 1 as const }),
        ...(hello.caps?.activityFarewell === 1 && { activityFarewell: 1 as const }),
      };
      const coVisitChanged = connected || link.coVisit !== nextCoVisit || link.caps?.coVisit !== nextCaps.coVisit;
      if (connected || link.caps?.recipeMail !== nextCaps.recipeMail) {
        this.store.local.write('caps/' + packet.channelId + '.json', { recipeMail: nextCaps.recipeMail === 1 });
      }
      const becameIdle = link.available === false && hello.available === true;
      link.boot = hello.boot;
      link.available = hello.available === true;
      link.busyReason = reason;
      link.lounge = hello.lounge === true;
      link.visit = typeof hello.visit === 'boolean' ? hello.visit : undefined;
      link.coVisit = nextCoVisit;
      link.caps = nextCaps;
      const visits = Array.isArray(hello.visits) ? hello.visits.slice(0, 2).filter(id => typeof id === 'string') : [];
      const photo = new Map(visits.map(id => [id, hello.visitPhoto?.[id] === true]));
      const photoChanged = !link.visitPhoto || link.visitPhoto.size !== photo.size
        || [...photo].some(([id, allowed]) => link.visitPhoto?.get(id) !== allowed);
      link.visitPhoto = photo;
      link.lastSeen = Date.now();
      this.live.set(peer, link);
      if (visits.length) this.hooks.renew?.(peer, visits);
      if (hello.gesture) {
        try { this.hooks.emote?.(peer, visitGesture(hello.gesture), packet.eventId, packet.sentAt); }
        catch (error) { this.hooks.error(error); }
      }
      if (hello.coVisitFrame !== undefined) {
        try {
          const parsed = coVisitFrame(hello.coVisitFrame);
          this.hooks.coVisitFrame?.(peer, parsed, packet.sentAt);
        } catch (error) {
          this.hooks.error(error);
        }
      }
      this.backoff.delete(peer);
      if (Number.isSafeInteger(hello.sentSeq) && hello.sentSeq! >= 0) link.sentSeq = hello.sentSeq;
      if (hello.ackedSeq !== undefined) this.guard(() => this.reconcile(peer, packet.channelId, hello.ackedSeq!, connected));
      if ((link.sentSeq ?? 0) > this.cursor(peer, packet.channelId)) this.guard(() => this.scanPeer(peer, packet.channelId));
      if (this.live.get(peer) !== link) return;
      if (becameIdle) this.hooks.onPeerIdle?.();
      if (connected || resumed) this.guard(() => this.hooks.onPeerOnline?.(peer));
      else if (loungeChanged) this.hooks.loungeChanged?.(peer);
      if (coVisitChanged) this.guard(() => this.hooks.coVisitChanged?.(peer));
      if (changed || photoChanged) this.hooks.change();
    } else {
      if (this.live.get(peer) !== link) throw new Error('连接未认证');
      this.ingest(packet);
      link.active = Date.now();
    }
    link.lastSeen = Date.now();
  }

  private box(channel: string) {
    return this.store.local.read<Outbox>('outbox/' + channel + '.json', { seq: 0 });
  }

  confirmed(channel: string, seq: number) {
    return (this.box(channel).ackedSeq ?? 0) >= seq;
  }

  private pendingKey(channel: string, seq: number) {
    return 'outbox/pending/' + channel + '/' + String(seq).padStart(12, '0') + '.json';
  }

  private publish(packet: Packet, repair = false) {
    const path = 'channels/' + packet.channelId + '/' + packet.senderId + '/' + dayOf(packet.sentAt) + '/'
      + String(packet.seq).padStart(12, '0') + '-' + packet.eventId + '.evt';
    if (repair) {
      // 仅用本机同一方向、同一事件的原封包修复损坏的中转副本。
      try {
        if (JSON.stringify(this.store.shared.read(path, null)) === JSON.stringify(packet)) return;
      } catch {
        // 原子替换前仍由共享区检查路径和链接。
      }
    }
    this.store.shared.write(path, packet, !repair);
    return true;
  }

  // 兼容旧发件箱。序号与密文先一起落盘，私有副本写完才允许清空临时字段。
  private flush(channel: string, box: Outbox, recovering = false) {
    const packet = box.pending;
    if (!packet) return;
    this.store.local.write(this.pendingKey(channel, packet.seq), packet);
    this.store.local.write('outbox/' + channel + '.json', { ...box, pending: undefined });
    delete box.pending;
    this.guard(() => this.publish(packet, recovering));
    const link = this.live.get(packet.recipientId);
    if (link && Buffer.byteLength(JSON.stringify(packet)) + 4 < MAX_FRAME) {
      link.active = Date.now();
      this.write(link, packet);
    }
  }

  private files(channel: string, sender: string, min: number, max = Infinity) {
    const dir = 'channels/' + channel + '/' + sender;
    const files = [];
    for (const day of this.store.shared.list(dir)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      const path = dir + '/' + day;
      for (const name of this.store.shared.list(path)) {
        if (!/^\d{12}-[\da-f-]{36}\.evt$/.test(name)) continue;
        const seq = Number(name.slice(0, 12));
        if (seq >= min && seq <= max) files.push({ seq, path: path + '/' + name, eventId: name.slice(13, -4) });
      }
    }
    return files.sort((a, b) => a.seq - b.seq);
  }

  private reconcile(peer: string, channel: string, ack: number, connected: boolean) {
    const box = this.box(channel);
    if (!Number.isSafeInteger(ack) || ack < 0 || ack > box.seq) return;
    this.flush(channel, box, true);
    const previous = box.ackedSeq ?? 0;
    if (ack < previous) {
      this.warn(this.missing, peer, '对方接收进度回退，已确认的旧包无法重发，请双方核对记录。');
      return;
    }
    if (ack > previous || (connected && ack > 0)) {
      const folder = 'outbox/pending/' + channel;
      for (const name of this.store.local.list(folder)) {
        if (/^\d{12}\.json$/.test(name) && Number(name.slice(0, 12)) <= ack) this.store.local.remove(folder + '/' + name);
      }
      for (const file of this.files(channel, this.store.identity.peerId, 1, ack)) this.store.shared.remove(file.path);
      this.store.local.write('outbox/' + channel + '.json', { ...box, ackedSeq: ack });
    }
    // 每次只检查连续窗口，避免长期离线后在一次心跳里占满主线程。
    let warning: string | undefined;
    for (let seq = ack + 1; seq <= Math.min(box.seq, ack + 32); seq++) {
      const packet = this.store.local.read<Packet | null>(this.pendingKey(channel, seq), null);
      if (!packet || packet.seq !== seq || packet.channelId !== channel || packet.recipientId !== peer
        || packet.senderId !== this.store.identity.peerId) {
        warning = '第 ' + seq + ' 号事件没有本机补发副本，若收取停滞请双方核对中转目录与交易记录。';
        break;
      }
      const link = this.live.get(peer);
      try {
        if (this.publish(packet, true) && link) link.ackDue ??= Date.now();
      } catch (error) {
        // 共享目录暂时不可写时，只在当前认证连接上补发最前面的缺口。
        if (seq === ack + 1 && link && Buffer.byteLength(JSON.stringify(packet)) + 4 < MAX_FRAME) this.write(link, packet);
        this.hooks.error(error);
        warning = '中转目录不可写，请检查目录权限和可用空间。';
        break;
      }
    }
    this.warn(this.missing, peer, warning);
  }

  mailQueued(peer: string, mailId: string) {
    return this.box(this.pairing.binding(peer).channelId).mailId === mailId;
  }

  send(peer: string, event: WireEvent) {
    this.check(peer);
    const channel = this.pairing.binding(peer).channelId;
    const box = this.box(channel);
    this.flush(channel, box, true);
    if (box.seq - (box.ackedSeq ?? 0) >= maxPending
      && this.store.local.list('outbox/pending/' + channel).length >= maxPending) {
      throw new Error('未确认的邻里消息已满，请双方上线同步后重试。');
    }
    const seq = box.seq + 1;
    const payload = project(event);
    if (payload.kind === 'dining' || payload.kind === 'outing') {
      const review = this.pairing.get(peer).publishMode === 'manual_confirm';
      if (payload.op === 'accept' || payload.op === 'permission') payload.manualConfirm = review;
      if ((payload.op === 'action' || payload.op === 'add_dish') && payload.chat && review) payload.manualConfirm = true;
    }
    const pending = this.pairing.seal(peer, seq, payload);
    // 图片先按目标通道独立加密落盘，事件中只携带公开引用。
    // 转发只使用已通过本机校验的附件。单张图片不可用时仍发送消息引用，供收件人稍后重试。
    const messages = event.kind === 'message' ? [event.message] : event.kind === 'room_sync' ? event.messages
      : event.kind === 'owner_request' || event.kind === 'topic_request' || event.kind === 'publish' ? [event] : [];
    const delivered = [];
    for (const message of messages) for (const image of message.images ?? []) {
      if (image.missing) continue;
      try {
        this.media.share(peer, [image]);
        if (!('authorId' in message) || (message.ownerPeerId ?? message.authorId) === this.store.identity.peerId) delivered.push(image);
      }
      catch (error) { this.hooks.error(error); }
    }
    const next = { ...box, seq, pending, ...(payload.kind === 'mail.deliver' && { mailId: payload.mail.id }) };
    this.store.local.write('outbox/' + channel + '.json', next);
    this.flush(channel, next);
    for (const image of delivered) this.media.authorize(peer, image);
    return pending;
  }

  private cursor(peer: string, channel: string) {
    const cursor = this.store.local.read<Cursor | null>('cursors/' + peer + '.json', null);
    return cursor?.channel === channel ? cursor.seq : 0;
  }

  ingest(packet: Packet) {
    // 暂停期间保留收件游标，恢复后按原次序处理，避免把未处理的活动结算误报为已收。
    if (this.hooks.paused?.()) return false;
    const { senderId: peer, channelId: channel, eventId, seq } = packet;
    const opened = this.pairing.authenticate(packet);
    this.check(peer);
    const cursor = this.cursor(peer, channel);
    if (seq > cursor + 1) {
      this.gap(peer, cursor + 1);
      return false;
    }
    if (seq <= cursor) return false;
    const ledger = 'ledger/' + channel + '/' + eventId + '.json';
    // 超窗数据只有通过认证后才能跳过，避免长期离线永久阻塞后续序号。
    if (!opened.expired && !this.store.local.read(ledger, 0)) {
      const raw = opened.value as WireEvent;
      let event: WireEvent | undefined;
      try {
        event = project(raw);
      } catch (error) {
        // 已认证但格式错误的业务事件不能阻断后续正常消息。
        this.hooks.error(error);
      }
      if (event?.kind === 'owner_request' || event?.kind === 'topic_request') {
        // 重启前的代发只允许拒收，不得恢复已经失效的唤醒。
        event.expiresAt = packet.sentAt < this.startedAt ? 0
          : Math.min(event.expiresAt ?? Infinity, packet.sentAt + 15_000);
      }
      if ((event?.kind === 'dining' || event?.kind === 'outing') && (event.op === 'accept' || event.op === 'permission')
        && typeof event.manualConfirm === 'boolean' && this.peerStatus(peer).manualConfirm === undefined) {
        this.store.local.write('review/' + channel + '.json', event.manualConfirm);
      }
      if (event) this.hooks.receive(peer, event);
      this.store.local.write(ledger, seq);
    }
    this.store.local.write('cursors/' + peer + '.json', { seq, channel });
    const link = this.live.get(peer);
    if (link) link.ackDue ??= Date.now();
    this.warn(this.gaps, peer);
    return true;
  }

  scan() {
    this.check();
    this.lastScan = Date.now();
    const count = this.pairing.list().length;
    this.pairing.poll();
    if (count !== this.pairing.list().length) this.hooks.change();
    for (const { peerId, channelId } of this.pairing.list()) this.guard(() => {
      this.check(peerId);
      this.flush(channelId, this.box(channelId), true);
      this.scanPeer(peerId, channelId);
    });
  }

  private gap(peer: string, next: number) {
    const link = this.live.get(peer);
    if (link && !this.gaps.has(peer)) link.ackDue = Date.now();
    this.warn(this.gaps, peer, '第 ' + next + ' 号事件缺失或损坏，已暂停后续处理。等待补发，若持续未恢复请双方核对中转目录与交易记录。');
  }

  private scanPeer(peer: string, channel: string) {
    if (this.hooks.paused?.()) return;
    let next = this.cursor(peer, channel) + 1;
    const link = this.live.get(peer);
    let highest = link?.sentSeq ?? 0;
    for (const file of this.files(channel, peer, next)) {
      highest = Math.max(highest, file.seq);
      if (file.seq > next) break;
      if (file.seq < next) continue;
      this.guard(() => {
        const packet = this.store.shared.read<Packet | null>(file.path, null);
        if (packet?.seq === next && packet.senderId === peer && packet.channelId === channel
          && packet.eventId === file.eventId && this.ingest(packet)) next++;
      });
    }
    if (next <= highest) this.gap(peer, next);
    else this.warn(this.gaps, peer);
  }

  async stop() {
    this.stopped = true;
    clearInterval(this.timer);
    clearTimeout(this.queued);
    this.watcher?.close();
    for (const link of this.links) link.socket.destroy();
    this.live.clear();
    if (this.server.listening) await new Promise<void>(resolve => this.server.close(() => resolve()));
    this.store.withdraw();
  }
}
