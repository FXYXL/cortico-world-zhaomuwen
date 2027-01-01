import { randomUUID } from 'node:crypto';
import { builtin, fridgeEvent, fridgeNote, maxOffers, plain, positive, type FridgeEvent } from './protocol.ts';
import type {
  BuiltinPantryItem, NeighborhoodFridgeState, NeighborhoodMethods, SharedFridgeOffer as Offer,
  SharedFridgeTransfer as Transfer, SharedWarmMeal as Meal,
} from './shared-types.ts';
import { uuid } from './store.ts';
import type { Transport } from './transport.ts';

export interface PantryBridge {
  enabled(): boolean;
  listBuiltinPantryItems(): BuiltinPantryItem[];
  takeFromLocalPantry(ingredientId: string, quantity: number, operationId?: string): void;
  putIntoLocalPantry(ingredientId: string, quantity: number, note?: string, operationId?: string): void;
}

type Input<K extends keyof NeighborhoodMethods> = NeighborhoodMethods[K][0];
type Pending = { op: 'offer' | 'recall'; offer: Offer } | { op: 'receive'; transferId: string };
type Entry = Transfer & { channelId: string };
type Ledger = { offers: Offer[]; transfers: Entry[]; pending?: Pending };
type TakeEvent = Extract<FridgeEvent, { transferId: string }>;
type Projection = Record<string, Offer[]>;
const ledgerFile = 'fridge/ledger.json';
const mealsFile = 'fridge/shared-meals.json';
const peersFile = 'fridge/peers.json';
const unavailable = '请先开启朝暮小灶，再使用共享格与暖心捎饭。';

function describe(ingredientId: string) {
  const { name, group } = builtin(ingredientId);
  return { ingredientName: name, unit: '份', category: group };
}

function matches(t: Transfer, e: TakeEvent) {
  return t.transferId === e.transferId && t.offerId === e.offerId && t.ingredientId === e.ingredientId
    && t.expectedRevision === e.expectedRevision && t.quantity === e.quantity;
}

function publicTransfer({ channelId, ...transfer }: Entry) {
  return { ...transfer, ingredientName: builtin(transfer.ingredientId).name };
}

const transitions: Record<Transfer['status'], Transfer['status'][]> = {
  offered: ['reserved', 'cancelled'],
  reserved: ['committed', 'cancelled'],
  committed: ['received'],
  received: [],
  cancelled: [],
};

function advance(t: Entry, status: Transfer['status']): Entry {
  if (!transitions[t.status].includes(status)) throw new Error('共享格交易状态无效。');
  return { ...t, status, updatedAt: Date.now() };
}

export class NeighborhoodFridge {
  private transport: Transport;
  private pantry?: PantryBridge;
  private paused: () => boolean;
  private ledger: Ledger;
  private projections: Projection;
  private meals: Meal[];
  private retrySync = new Set<string>();
  private lastRetry = 0;
  private wasEnabled: boolean;
  private nextExpiry = Infinity;

  constructor(transport: Transport, paused: () => boolean, pantry?: PantryBridge) {
    this.transport = transport;
    this.paused = paused;
    this.pantry = pantry;
    this.wasEnabled = this.enabled;
    const { local } = transport.store;
    this.ledger = local.read<Ledger>(ledgerFile, { offers: [], transfers: [] }, Infinity);
    this.projections = local.read(peersFile, {}, Infinity);
    this.meals = local.read(mealsFile, [], Infinity);
    this.updateExpiry();
  }

  private get me() { return this.transport.store.identity; }
  private get enabled() { return this.pantry?.enabled() === true; }

  private allowed(peer: string) {
    return this.enabled && this.transport.pairing.get(peer).sharedFridge === true;
  }

  private ready(peer?: string) {
    if (!this.enabled) throw new Error(unavailable);
    if (this.paused() || this.transport.conflict) throw new Error('请先恢复邻里并检查本机身份。');
    this.transport.store.assertUnique();
    if (peer && (!this.allowed(peer) || !this.projections[this.transport.pairing.binding(peer).channelId])) {
      throw new Error('请双方在「邻居与配对」中开放共享冰箱与暖心捎饭。');
    }
    this.recover();
  }

  receivedMeal(shareId: string) {
    return this.meals.find(m => m.direction === 'in' && m.shareId === shareId);
  }

  uneatenMeals(now = Date.now()) {
    return this.meals.filter(m => m.direction === 'in' && !m.eatenAt && m.expiresAt > now);
  }

  sharedPeers() {
    return this.transport.pairing.list().filter(p => this.allowed(p.peerId) && this.projections[p.channelId]);
  }

  transfer(transferId: string) {
    const row = this.ledger.transfers.find(item => item.transferId === transferId);
    return row && publicTransfer(row);
  }

  snapshot(): NeighborhoodFridgeState {
    const enabled = this.enabled;
    const peers = this.sharedPeers();
    const transfers = this.ledger.transfers;
    return {
      enabled, pantryItems: enabled ? this.pantry!.listBuiltinPantryItems() : [],
      sharedPeers: peers.map(({ peerId, displayName }) => ({ peerId, displayName })),
      myOffers: this.ledger.offers.map(o => ({ ...o })),
      peerOffers: peers.flatMap(p => this.projections[p.channelId].map(o => ({ ...o }))),
      transfers: transfers.filter((t, i) => i < 40 || t.status === 'reserved' || t.status === 'committed').map(publicTransfer),
      warmMeals: this.meals.map(m => ({ ...m })),
      uneatenWarmMealCount: this.uneatenMeals().length,
    };
  }

  private save(next: Ledger) {
    this.transport.store.local.write(ledgerFile, next);
    this.ledger = next;
  }

  private record(entry: Entry, offers = this.ledger.offers, pending?: Pending) {
    this.save({ offers, transfers: [entry, ...this.ledger.transfers.filter(t => t.transferId !== entry.transferId)], pending });
  }

  // 先写意图，再用同一操作标识更新私人库存，最后发布账本。中间退出时只重放这一笔。
  private recover() {
    const { pending, offers, transfers } = this.ledger;
    if (!pending || !this.enabled) return;
    if (pending.op === 'receive') {
      const t = transfers.find(t => t.transferId === pending.transferId)!;
      this.pantry!.putIntoLocalPantry(t.ingredientId, t.quantity, '邻居分享', 'receive:' + t.transferId);
      this.record(advance(t, 'received'));
      this.sendTake(t.ownerPeerId, 'fridge.take.ack', t);
    } else {
      const o = pending.offer;
      const key = [pending.op, o.offerId, o.revision].join(':');
      if (pending.op === 'offer') {
        this.pantry!.takeFromLocalPantry(o.ingredientId, o.quantity, key);
        this.save({ offers: [o, ...offers], transfers });
      } else {
        this.pantry!.putIntoLocalPantry(o.ingredientId, o.quantity, '撤回共享格', key);
        const recalled: Offer = { ...o, quantity: 0, revision: o.revision + 1, status: 'recalled', updatedAt: Date.now() };
        this.save({ offers: offers.map(row => row.offerId === o.offerId ? recalled : row), transfers });
      }
      this.broadcast();
    }
    this.transport.hooks.change();
  }

  offer({ ingredientId, quantity, note }: Input<'neighborhood_fridge_offer'>) {
    this.ready();
    const info = describe(ingredientId);
    positive(quantity);
    const item = this.pantry!.listBuiltinPantryItems().find(i => i.id === ingredientId);
    if (!item || item.quantity < quantity) throw new Error('私人冰箱里的食材不够了，请刷新后再试。');
    if (this.ledger.offers.filter(o => o.status === 'active').length >= maxOffers) throw new Error('共享格已满，请先撤回部分食材。');
    const now = Date.now();
    const offer: Offer = { offerId: randomUUID(), ownerPeerId: this.me.peerId, ownerName: this.me.displayName,
      ingredientId, ...info, quantity, initialQuantity: quantity, revision: 1, status: 'active',
      note: fridgeNote(note) || undefined, createdAt: now, updatedAt: now };
    this.save({ ...this.ledger, pending: { op: 'offer', offer } });
    this.recover();
    return { ...offer };
  }

  recall(id: unknown) {
    this.ready();
    const offerId = uuid(id);
    const offer = this.ledger.offers.find(o => o.offerId === offerId);
    if (!offer) throw new Error('找不到这个共享格。');
    if (offer.status !== 'active') return { ...offer };
    this.save({ ...this.ledger, pending: { op: 'recall', offer } });
    this.recover();
    return { ...this.ledger.offers.find(o => o.offerId === offerId)! };
  }

  private send(peer: string, event: FridgeEvent) {
    try {
      this.transport.send(peer, event);
      return true;
    } catch (error) {
      this.transport.hooks.error(error);
      return false;
    }
  }

  private sync(peer: string, reply: boolean) {
    const enabled = this.allowed(peer);
    const { channelId } = this.transport.pairing.binding(peer);
    const offers = enabled && this.projections[channelId] ? this.ledger.offers.filter(o => o.status === 'active') : [];
    if (this.send(peer, { kind: 'fridge.sync', enabled, offers, reply })) this.retrySync.delete(peer);
    else this.retrySync.add(peer);
  }

  private broadcast() {
    for (const p of this.transport.pairing.list()) {
      if (this.allowed(p.peerId) && this.projections[p.channelId]) this.sync(p.peerId, false);
    }
  }

  private project(peer: string, offers?: Offer[]) {
    const { channelId } = this.transport.pairing.binding(peer);
    if (!offers && !this.projections[channelId]) return;
    const next = { ...this.projections };
    if (offers) next[channelId] = offers;
    else delete next[channelId];
    this.transport.store.local.write(peersFile, next);
    this.projections = next;
    this.transport.hooks.change();
  }

  unsettled(peer: string) {
    const { channelId } = this.transport.pairing.binding(peer);
    return this.ledger.transfers.filter(t => t.channelId === channelId && !t.review
      && (t.status === 'reserved' || t.status === 'committed')).map(publicTransfer);
  }

  private suspend(peer: string) {
    const ids = new Set(this.unsettled(peer).map(t => t.transferId));
    if (!ids.size) return;
    const review = { peerName: this.transport.pairing.binding(peer).displayName, at: Date.now() };
    const { pending, transfers } = this.ledger;
    // 保留原始阶段与交易号，解绑后禁止继续重试或自动退款。
    this.save({ ...this.ledger,
      pending: pending?.op === 'receive' && ids.has(pending.transferId) ? undefined : pending,
      transfers: transfers.map(t => ids.has(t.transferId) ? { ...t, review,
        reason: t.status === 'reserved' ? '已解绑，领取尚未确认，请人工核对。' : '已解绑，入库回执未确认，请人工核对。' } : t) });
  }

  permissions(peer: string, removing = false) {
    if (removing) this.suspend(peer);
    if (!removing) this.sync(peer, true);
    if (removing || !this.allowed(peer)) this.project(peer);
    if (removing) this.retrySync.delete(peer);
  }

  private sendTake(peer: string, kind: TakeEvent['kind'], t: Transfer) {
    const { transferId, offerId, ingredientId, quantity, expectedRevision } = t;
    this.send(peer, { kind, transferId, offerId, ingredientId, quantity, expectedRevision });
  }

  take({ ownerPeerId, offerId, quantity, expectedRevision }: Input<'neighborhood_fridge_take'>) {
    const peer = uuid(ownerPeerId);
    this.ready(peer);
    const { channelId } = this.transport.pairing.binding(peer);
    const offer = this.projections[channelId].find(o => o.offerId === offerId);
    if (!offer || offer.revision !== positive(expectedRevision) || offer.quantity < positive(quantity)) {
      throw new Error('共享格余量已变化，请刷新后再领。');
    }
    const existing = this.ledger.transfers.find(t => t.channelId === channelId && t.offerId === offerId
      && t.expectedRevision === expectedRevision && t.takerPeerId === this.me.peerId && t.status === 'reserved');
    if (existing) return publicTransfer(existing);
    const now = Date.now();
    const t = advance({ transferId: randomUUID(), channelId, ownerPeerId, takerPeerId: this.me.peerId,
      offerId, ingredientId: offer.ingredientId, quantity, expectedRevision, status: 'offered', createdAt: now, updatedAt: now }, 'reserved');
    this.record(t);
    this.sendTake(peer, 'fridge.take.request', t);
    this.transport.hooks.change();
    return publicTransfer(t);
  }

  private request(peer: string, e: TakeEvent, prior?: Entry) {
    if (prior) {
      if (prior.ownerPeerId === this.me.peerId && prior.takerPeerId === peer) {
        this.sendTake(peer, prior.status === 'cancelled' ? 'fridge.take.cancelled' : 'fridge.take.commit', prior);
      }
      return;
    }
    const { channelId } = this.transport.pairing.binding(peer);
    const { offerId, quantity, expectedRevision, transferId, ingredientId } = e;
    const now = Date.now();
    const t: Entry = { channelId, transferId, ownerPeerId: this.me.peerId, takerPeerId: peer, offerId,
      ingredientId, quantity, expectedRevision, status: 'offered', createdAt: now, updatedAt: now };
    const offer = this.ledger.offers.find(o => o.offerId === offerId);
    if (this.paused() || !this.allowed(peer) || !this.projections[channelId] || !offer || offer.status !== 'active'
      || offer.ingredientId !== ingredientId || offer.revision !== expectedRevision || offer.quantity < quantity) {
      this.record(advance(t, 'cancelled'));
      this.sendTake(peer, 'fridge.take.cancelled', t);
      if (this.allowed(peer) && this.projections[channelId]) this.sync(peer, false);
    } else {
      // 单写者同步校验与扣减，余量、版本、提交记录在同一次替换中生效。
      const reserved = advance(t, 'reserved');
      const left = offer.quantity - quantity;
      const next: Offer = { ...offer, quantity: left, revision: expectedRevision + 1, updatedAt: now,
        status: left ? 'active' : 'empty' };
      this.record(advance(reserved, 'committed'), this.ledger.offers.map(o => o === offer ? next : o));
      this.sendTake(peer, 'fridge.take.commit', t);
      this.broadcast();
    }
    this.transport.hooks.change();
  }

  receive(peer: string, raw: FridgeEvent) {
    const e = fridgeEvent(raw);
    const binding = this.transport.pairing.binding(peer);
    if (e.kind === 'fridge.sync') {
      const offers = this.allowed(peer) && e.enabled ? e.offers.map(o => ({
        ...o, ...describe(o.ingredientId), ownerPeerId: peer, ownerName: binding.displayName, status: 'active' as const,
      })) : undefined;
      const opened = !!offers && !this.projections[binding.channelId];
      this.project(peer, offers);
      if (e.reply || opened) this.sync(peer, false);
      return;
    }
    if (e.kind === 'fridge.meal') {
      if (!this.allowed(peer) || !this.projections[binding.channelId]) return;
      const { meal } = e;
      if (this.meals.some(m => m.shareId === meal.shareId) || this.transport.store.local.read(this.removed(meal.shareId), false)) return;
      this.saveMeals([{ ...meal, direction: 'in', fromPeerId: peer, fromName: binding.displayName,
        toPeerId: this.me.peerId, toName: this.me.displayName, claimedAt: Date.now() }, ...this.meals]);
      return this.receivedMeal(meal.shareId);
    }
    this.recover();
    if (this.ledger.pending) return;
    const prior = this.ledger.transfers.find(t => t.transferId === e.transferId);
    if (prior && (prior.review || !matches(prior, e) || prior.channelId !== binding.channelId)) return;
    if (e.kind === 'fridge.take.request') return this.request(peer, e, prior);
    if (!prior) return;
    if (e.kind === 'fridge.take.ack') {
      if (prior.takerPeerId !== peer || prior.ownerPeerId !== this.me.peerId || prior.status !== 'committed') return;
      this.record(advance(prior, 'received'));
    } else {
      if (prior.ownerPeerId !== peer || prior.takerPeerId !== this.me.peerId) return;
      if (e.kind === 'fridge.take.commit' && prior.status === 'received') {
        this.sendTake(peer, 'fridge.take.ack', prior);
        return;
      }
      if (prior.status !== 'reserved') return;
      if (e.kind === 'fridge.take.commit') {
        // 撤权不回滚已提交的交易，只能结算本机此前持久化且完全匹配的申请。
        this.record(advance(prior, 'committed'), this.ledger.offers,
          { op: 'receive', transferId: prior.transferId });
        this.recover();
        return;
      }
      this.record({ ...advance(prior, 'cancelled'), reason: '余量或共享权限已变化，未能领取。' });
    }
    this.transport.hooks.change();
  }

  tick(now: number, startup = false) {
    if (now >= this.nextExpiry) {
      this.updateExpiry();
      this.transport.hooks.change();
    }
    this.recover();
    const changed = this.wasEnabled !== this.enabled;
    this.wasEnabled = this.enabled;
    const bindings = this.transport.pairing.list();
    for (const { peerId, channelId } of bindings) {
      if ((startup || changed) && (this.transport.pairing.get(peerId).sharedFridge || this.projections[channelId])) {
        this.permissions(peerId);
      } else if (this.retrySync.has(peerId)) this.sync(peerId, true);
    }
    if (!this.enabled || (!startup && now - this.lastRetry < 15000)) return;
    this.lastRetry = now;
    const online = this.transport.online();
    for (const t of this.ledger.transfers) {
      if (t.review || (t.status !== 'committed' && t.status !== 'reserved')) continue;
      const peer = t.ownerPeerId === this.me.peerId ? t.takerPeerId : t.ownerPeerId;
      if (!bindings.some(b => b.peerId === peer && b.channelId === t.channelId)) continue;
      if (!startup && !online.includes(peer) && !this.transport.store.discover(peer).length) continue;
      if (t.status === 'committed' && t.ownerPeerId === this.me.peerId) this.sendTake(peer, 'fridge.take.commit', t);
      if (t.status === 'reserved' && !this.paused()) this.sendTake(peer, 'fridge.take.request', t);
    }
  }

  private updateExpiry() {
    const now = Date.now();
    this.nextExpiry = this.meals.reduce((expiry, m) => m.direction === 'in' && !m.eatenAt && m.expiresAt > now
      ? Math.min(expiry, m.expiresAt) : expiry, Infinity);
  }

  private saveMeals(next: Meal[]) {
    this.transport.store.local.write(mealsFile, next);
    this.meals = next;
    this.updateExpiry();
    this.transport.hooks.change();
  }

  sendMeal({ peerId, dishName, note, ttlHours = 24 }: Input<'neighborhood_warm_meal_send'>) {
    const peer = this.transport.pairing.binding(peerId);
    this.ready(peerId);
    const createdAt = Date.now();
    if (!Number.isFinite(ttlHours) || ttlHours <= 0 || ttlHours > 720) throw new Error('保鲜时间应在 30 天以内。');
    const meal: Meal = { shareId: randomUUID(), direction: 'out', fromPeerId: this.me.peerId, fromName: this.me.displayName,
      toPeerId: peerId, toName: peer.displayName, dishName: plain(dishName, 48), note: fridgeNote(note),
      createdAt, expiresAt: createdAt + Math.round(ttlHours * 3600000) };
    this.transport.send(peerId, { kind: 'fridge.meal', meal });
    this.saveMeals([meal, ...this.meals]);
    return { ...meal };
  }

  eat(id: unknown) {
    this.ready();
    const shareId = uuid(id);
    const meal = this.meals.find(m => m.shareId === shareId && m.direction === 'in');
    if (!meal) throw new Error('找不到这份捎饭。');
    if (meal.eatenAt) return { ...meal };
    const eatenAt = Date.now();
    if (meal.expiresAt <= eatenAt) throw new Error('这份饭已过保鲜期。');
    const eaten = { ...meal, eatenAt };
    this.saveMeals(this.meals.map(m => m === meal ? eaten : m));
    return { ...eaten };
  }

  private removed(id: string) { return 'fridge/removed/' + id + '.json'; }

  deleteMeal(id: unknown) {
    const shareId = uuid(id);
    if (this.meals.some(m => m.shareId === shareId)) {
      this.transport.store.local.write(this.removed(shareId), true);
      this.saveMeals(this.meals.filter(m => m.shareId !== shareId));
    }
    return { ok: true };
  }
}
