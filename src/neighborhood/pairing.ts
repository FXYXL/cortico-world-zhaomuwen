import { gzipSync, gunzipSync } from 'node:zlib';
import { MAX_ORIGINAL_BYTES } from './shared-types.ts';
import { MAX_MEDIA_BYTES } from './shared-types.ts';
import { createHash, createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { uuid, type NeighborhoodStore } from './store.ts';
import { publicName } from './public-text.ts';
import type {
  Invitation, NeighborBinding, NeighborEnvelope, NeighborPermissions, PeerIdentity,
} from './shared-types.ts';

export const recommended: NeighborPermissions = {
  visit: true, coVisit: false, shareSprite: false, groupPhoto: true, mail: true, gift: true, sharedFridge: false, sharedActivities: true,
  lounge: true, wake: true, autoReply: true, muted: false, publishMode: 'trusted_auto',
};

type Pending = { card: Invitation; guest?: PeerIdentity; confirmed?: boolean };
type Ciphertext = { iv: string; data: string; tag: string };
export type Packet = NeighborEnvelope<Ciphertext>;

function mac(secret: string, ...values: unknown[]) {
  return createHmac('sha256', Buffer.from(secret, 'base64url')).update(JSON.stringify(values)).digest('base64url');
}

function equal(a: string, b: unknown) {
  return typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b)
    && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function identity(input: PeerIdentity): PeerIdentity {
  if (input.version !== 1) throw new Error('无效身份');
  return { version: 1, peerId: uuid(input.peerId), bootId: uuid(input.bootId), displayName: publicName(input.displayName) };
}

function header(packet: Packet) {
  return Buffer.from(JSON.stringify([packet.version, packet.senderId, packet.recipientId, packet.channelId,
    packet.eventId, packet.seq, packet.sentAt]));
}

export class Pairing {
  onFridgeChange?: (peer: string) => void;
  onActivitiesChange?: (peer: string) => void;
  readonly store: NeighborhoodStore;
  private pending = new Map<string, Pending>();
  private bindings: Record<string, NeighborBinding>;
  private permissions: Record<string, NeighborPermissions>;

  constructor(store: NeighborhoodStore) {
    this.store = store;
    this.bindings = store.local.read('bindings.json', {});
    this.permissions = store.local.read('permissions.json', {});
    const saved = store.local.read<Pending[]>('pairing-pending.json', []);
    for (const { card, guest, confirmed } of saved) {
      if (!this.validTime(card) || (card.inviter.peerId !== store.identity.peerId && guest?.peerId !== store.identity.peerId)) continue;
      this.pending.set(uuid(card.inviteId), { card: { ...card, inviter: identity(card.inviter) },
        guest: guest && identity(guest), confirmed: confirmed === true });
    }
    if (saved.length !== this.pending.size) this.persist();
  }

  private validTime(card: Invitation) {
    const now = Date.now();
    return Number.isSafeInteger(card.expiresAt) && card.expiresAt > now && card.expiresAt <= now + 120_000;
  }

  private persist() {
    if (this.pending.size) this.store.local.write('pairing-pending.json', [...this.pending.values()]);
    else this.store.local.remove('pairing-pending.json');
  }

  private remember(item: Pending) {
    this.pending.set(item.card.inviteId, item);
    this.persist();
  }

  private forget(id: string) {
    this.pending.delete(id);
    this.persist();
  }

  list() {
    return Object.values(this.bindings);
  }

  binding(peerId: string) {
    const binding = this.bindings[uuid(peerId)];
    if (!binding) throw new Error('未绑定的邻居');
    return binding;
  }

  get(peerId: string) {
    this.binding(peerId);
    return { ...recommended, ...this.permissions[peerId] };
  }

  save(peerId: string, patch: Partial<NeighborPermissions>) {
    const next = this.get(peerId);
    const shared = next.sharedFridge;
    const activities = next.sharedActivities;
    for (const key of ['lounge', 'wake', 'autoReply', 'muted', 'visit', 'coVisit', 'shareSprite', 'groupPhoto', 'mail', 'gift', 'sharedFridge', 'sharedActivities'] as const) {
      if (typeof patch[key] === 'boolean') next[key] = patch[key];
    }
    if (patch.publishMode === 'manual_confirm' || patch.publishMode === 'trusted_auto') next.publishMode = patch.publishMode;
    const permissions = { ...this.permissions, [peerId]: next };
    this.store.local.write('permissions.json', permissions);
    this.permissions = permissions;
    if (shared !== next.sharedFridge) this.onFridgeChange?.(peerId);
    if (activities !== next.sharedActivities) this.onActivitiesChange?.(peerId);
    return next;
  }

  rename(peerId: string, displayName: string) {
    const next = { ...this.binding(peerId), displayName: publicName(displayName) };
    const bindings = { ...this.bindings, [peerId]: next };
    this.store.local.write('bindings.json', bindings);
    this.bindings = bindings;
  }

  remove(peerId: string) {
    const { channelId } = this.binding(peerId);
    delete this.bindings[peerId];
    delete this.permissions[peerId];
    this.store.local.write('bindings.json', this.bindings);
    this.store.local.write('permissions.json', this.permissions);
    this.store.local.remove('keys/' + channelId + '.json');
    // 密钥已撤销，旧通道不再重发。保留共享区已经投递的解绑通知。
    const dir = 'outbox/pending/' + channelId;
    for (const name of this.store.local.list(dir)) {
      if (/^\d{12}\.json$/.test(name)) this.store.local.remove(dir + '/' + name);
    }
    this.store.local.remove('outbox/' + channelId + '.json');
  }

  create(): Invitation {
    this.store.assertUnique();
    const card: Invitation = {
      inviteId: randomUUID(), inviter: { ...this.store.identity }, expiresAt: Date.now() + 120_000,
      token: randomBytes(32).toString('base64url'), code: String(randomInt(1_000_000)).padStart(6, '0'),
    };
    this.remember({ card });
    return structuredClone(card);
  }

  accept(input: Invitation) {
    this.store.assertUnique();
    const guest = { ...this.store.identity };
    const card: Invitation = {
      inviteId: uuid(input.inviteId), inviter: identity(input.inviter), expiresAt: input.expiresAt,
      token: input.token, code: input.code,
    };
    const host = card.inviter.peerId;
    const instances = this.store.discover(host);
    const boot = instances[0]?.bootId;
    if (host === guest.peerId || this.bindings[host] || !/^[\w-]{43}$/.test(card.token) || !/^\d{6}$/.test(card.code)
      || !this.validTime(card) || this.pending.has(card.inviteId)
      || instances.length !== 1 || (boot !== card.inviter.bootId
        && !equal(mac(card.token, 'resume', card.inviteId, boot, card.expiresAt),
          this.store.shared.read('pairing/' + card.inviteId + '/resume.json', '')))) {
      throw new Error('邀请无效、已过期或身份冲突');
    }
    this.remember({ card, guest });
    try {
      this.claim(card, guest, true);
    } catch (error) {
      this.forget(card.inviteId);
      throw error;
    }
  }

  private claim(card: Invitation, guest: PeerIdentity, fresh = false) {
    const proof = mac(card.token, 'accept', card.inviteId, card.inviter, guest, card.expiresAt, card.code);
    const file = 'pairing/' + card.inviteId + '/accept.json';
    const prior = this.store.shared.read<{ proof: string } | null>(file, null);
    if (!prior) this.store.shared.write(file, { guest, proof }, true);
    else if (fresh || !equal(proof, prior.proof)) throw new Error('邀请已被其他实例接受');
  }

  private refresh(item: Pending) {
    const { card } = item;
    const dir = 'pairing/' + card.inviteId + '/';
    if (!item.guest) {
      const { bootId } = this.store.identity;
      if (bootId !== card.inviter.bootId) {
        // 发起端重启后证明仍持有原邀请，不公开令牌，也不延长有效期。
        const proof = mac(card.token, 'resume', card.inviteId, bootId, card.expiresAt);
        if (!equal(proof, this.store.shared.read(dir + 'resume.json', ''))) this.store.shared.write(dir + 'resume.json', proof);
      }
      const claim = this.store.shared.read<{ guest: PeerIdentity; proof: string } | null>(dir + 'accept.json', null);
      if (!claim) return;
      const guest = identity(claim.guest);
      if (!equal(mac(card.token, 'accept', card.inviteId, card.inviter, guest, card.expiresAt, card.code), claim.proof)) return;
      item.guest = guest;
      this.persist();
    }
    const guest = item.guest;
    const self = this.store.identity.peerId;
    const peer = self === guest.peerId ? card.inviter : guest;
    if (this.bindings[peer.peerId] || self === peer.peerId) {
      this.forget(card.inviteId);
      return;
    }
    if (self === guest.peerId) this.claim(card, guest);
    if (!item.confirmed) return;
    const key = mac(card.token, 'zhaomuwen-v1', card.inviteId, card.inviter, guest);
    const proof = mac(key, 'confirm', self);
    const file = dir + self + '.json';
    if (!equal(proof, this.store.shared.read(file, ''))) this.store.shared.write(file, proof);
    if (!equal(mac(key, 'confirm', peer.peerId), this.store.shared.read(dir + peer.peerId + '.json', ''))) return;
    if (!this.validTime(card)) return this.forget(card.inviteId);
    const channelId = card.inviteId;
    this.store.local.write('keys/' + channelId + '.json', key);
    this.bindings[peer.peerId] = { peerId: peer.peerId, displayName: peer.displayName, pairedAt: Date.now(), channelId };
    this.store.local.write('bindings.json', this.bindings);
    this.save(peer.peerId, recommended);
    this.forget(channelId);
  }

  expire() {
    let changed = false;
    for (const [id, item] of this.pending) {
      if (this.validTime(item.card)) continue;
      this.pending.delete(id);
      changed = true;
    }
    if (changed) this.persist();
    return changed;
  }

  poll() {
    this.expire();
    const result = [];
    for (const [inviteId, item] of this.pending) {
      this.store.assertUnique();
      this.refresh(item);
      if (!item.guest || !this.pending.has(inviteId)) continue;
      const { peerId, displayName } = item.guest.peerId === this.store.identity.peerId ? item.card.inviter : item.guest;
      result.push({ inviteId, peer: { peerId, displayName }, confirmed: !!item.confirmed });
    }
    return result;
  }

  confirm(inviteId: string, code: string) {
    this.poll();
    const item = this.pending.get(uuid(inviteId));
    if (!item?.guest || item.confirmed || !equal(item.card.code, code)) throw new Error('核对码错误或邀请不可用');
    // 先保存核对意图，重启沿用邀请双方原来的身份与截止时间。
    item.confirmed = true;
    this.persist();
    this.refresh(item);
  }

  private key(channel: string, sender: string) {
    const secret = this.store.local.read('keys/' + uuid(channel) + '.json', '');
    if (!secret) throw new Error('邻居密钥缺失');
    return Buffer.from(mac(secret, 'aes-256-gcm', sender), 'base64url');
  }

  private mediaKey(peer: string, sha256: string) {
    if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error('图片摘要无效');
    const { channelId } = this.binding(peer);
    const secret = this.store.local.read('keys/' + uuid(channelId) + '.json', '');
    if (!secret) throw new Error('邻居密钥缺失');
    return Buffer.from(mac(secret, 'media-v1', channelId, sha256), 'base64url');
  }

  sealMedia(peer: string, sha256: string, bytes: Buffer, original = false) {
    if (!bytes.length || bytes.length > (original ? MAX_ORIGINAL_BYTES : MAX_MEDIA_BYTES) || createHash('sha256').update(bytes).digest('hex') !== sha256) {
      throw new Error('图片大小或摘要无效');
    }
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.mediaKey(peer, sha256), iv);
    cipher.setAAD(Buffer.from((original ? 'original:' : 'media:') + sha256));
    return Buffer.concat([iv, cipher.update(bytes), cipher.final(), cipher.getAuthTag()]);
  }

  openMedia(peer: string, sha256: string, cipher: Buffer, original = false) {
    if (cipher.length <= 28 || cipher.length > (original ? MAX_ORIGINAL_BYTES : MAX_MEDIA_BYTES) + 28) throw new Error('图片大小无效');
    const decipher = createDecipheriv('aes-256-gcm', this.mediaKey(peer, sha256), cipher.subarray(0, 12), { authTagLength: 16 });
    decipher.setAAD(Buffer.from((original ? 'original:' : 'media:') + sha256));
    decipher.setAuthTag(cipher.subarray(-16));
    const bytes = Buffer.concat([decipher.update(cipher.subarray(12, -16)), decipher.final()]);
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error('图片摘要不符');
    return bytes;
  }

  private spriteKey(peer: string, sha256: string) {
    const { channelId } = this.binding(peer);
    const secret = this.store.local.read('keys/' + uuid(channelId) + '.json', '');
    if (!secret) throw new Error('邻居密钥缺失');
    return Buffer.from(mac(secret, 'sprite-v1', channelId, sha256), 'base64url');
  }

  sealSprite(peer: string, sha256: string, png: Buffer) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.spriteKey(peer, sha256), iv);
    return Buffer.concat([iv, cipher.update(png), cipher.final(), cipher.getAuthTag()]);
  }

  openSprite(peer: string, sha256: string, bytes: Buffer) {
    const decipher = createDecipheriv('aes-256-gcm', this.spriteKey(peer, sha256), bytes.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]);
  }

  seal(peer: string, seq: number, value: unknown): Packet {
    const { channelId } = this.binding(peer);
    const senderId = this.store.identity.peerId;
    const packet: Packet = {
      version: 1, channelId, senderId, recipientId: peer, seq, sentAt: Date.now(), eventId: randomUUID(),
      payload: { iv: randomBytes(12).toString('base64url'), data: '', tag: '' },
    };
    const cipher = createCipheriv('aes-256-gcm', this.key(channelId, senderId), Buffer.from(packet.payload.iv, 'base64url'));
    cipher.setAAD(header(packet));
    // 大包先压缩再封装，给密文编码、信封字段和长度前缀留出空间。
    const bytes = Buffer.from(JSON.stringify(value));
    const content = bytes.length > 47 * 1024 && bytes.length <= 1024 * 1024 ? gzipSync(bytes) : bytes;
    packet.payload.data = Buffer.concat([cipher.update(content), cipher.final()]).toString('base64url');
    packet.payload.tag = cipher.getAuthTag().toString('base64url');
    return packet;
  }

  open(packet: Packet, control = false): unknown {
    const opened = this.authenticate(packet, control);
    if (opened.expired) throw new Error('邻里事件超过接收时间窗');
    return opened.value;
  }

  authenticate(packet: Packet, control = false): { expired: boolean; value: unknown } {
    const { senderId, recipientId, channelId, sentAt, seq, payload } = packet;
    const age = Date.now() - sentAt;
    uuid(packet.eventId);
    if (packet.version !== 1 || this.binding(senderId).channelId !== channelId || recipientId !== this.store.identity.peerId
      || !Number.isSafeInteger(seq) || (control ? seq !== 0 : seq < 1 || seq > 999_999_999_999)
      || !Number.isSafeInteger(sentAt) || age < -5000 || (control && age > 45_000)
      || !/^[\w-]{16}$/.test(payload.iv) || !/^[\w-]{22}$/.test(payload.tag)) throw new Error('无效邻里信封');
    const data = Buffer.from(payload.data, 'base64url');
    const tag = Buffer.from(payload.tag, 'base64url');
    if (data.toString('base64url') !== payload.data || tag.toString('base64url') !== payload.tag) throw new Error('非法编码');
    const decipher = createDecipheriv('aes-256-gcm', this.key(channelId, senderId), Buffer.from(payload.iv, 'base64url'), { authTagLength: 16 });
    decipher.setAAD(header(packet));
    decipher.setAuthTag(tag);
    const bytes = Buffer.concat([decipher.update(data), decipher.final()]);
    if (age > 30 * 86400_000) return { expired: true, value: null };
    // 校验通过后才解压，限制解压大小，同时兼容旧版纯文本载荷。
    const content = bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes, { maxOutputLength: 1024 * 1024 }) : bytes;
    return { expired: false, value: JSON.parse(content.toString()) };
  }
}
