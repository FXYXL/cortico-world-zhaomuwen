import { createHash, randomUUID } from 'node:crypto';
import { mailContent, publicRecipeCard, type MailEvent } from './protocol.ts';
import type { NeighborMail, NeighborMailInput, NeighborhoodRecipeApplyResult, PublicRecipeCard } from './shared-types.ts';
import { uuid } from './store.ts';
import type { Transport } from './transport.ts';

const inbox = 'mailbox/mails.json';
const ledger = 'mailbox/gift-ledger.json';
const limit = 100;
type GiftState = { claimedAt: number; tastedAt?: number };
type SendIntent = {
  id: string; channelId: string; fingerprint: string; queued: boolean; deleted: boolean;
  createdAt?: number; giftId?: string;
};
type LegacyIntent = { mail: NeighborMail; channelId: string; fingerprint: string; queued?: true };
const digest = (text: string) => createHash('sha256').update(text).digest('hex');
const intentDir = 'mailbox/send-intents';
type RecipeIntent = { dishId: string; name?: string; applied?: NeighborMail['recipeApplied'] };

function fields(value: unknown, keys: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some(key => !keys.includes(key))) throw new Error('无效的邻里信件字段');
}

export class Mailbox {
  private transport: Transport;
  private paused: () => boolean;
  private mails: NeighborMail[];
  private intentKeys = new Map<string, string>();
  private gifts: Record<string, GiftState>;

  constructor(transport: Transport, paused: () => boolean) {
    this.transport = transport;
    this.paused = paused;
    const local = transport.store.local;
    this.gifts = local.read(ledger, {});
    // 旧版账本含信件和明文指纹，启动时一并清理已经删除的旧信。
    for (const file of local.list(intentDir)) {
      if (!/^[a-f0-9]{64}\.json$/.test(file)) continue;
      const key = intentDir + '/' + file;
      const prior = local.read<SendIntent | LegacyIntent | null>(key, null);
      if (!prior) continue;
      const legacy = 'mail' in prior;
      const id = legacy ? prior.mail.id : prior.id;
      if (!legacy && prior.deleted) continue;
      const deleted = local.read('mailbox/removed/' + id + '.json', false);
      if (legacy || deleted) {
        const { channelId, queued, fingerprint } = prior;
        local.write(key, { id, channelId, queued: !!queued, deleted,
          fingerprint: legacy ? digest(fingerprint) : fingerprint,
          ...(legacy && !deleted && { createdAt: prior.mail.createdAt, giftId: prior.mail.gift?.giftId }) });
      }
      if (!deleted) this.intentKeys.set(id, key);
    }
    // 先记账再更新信件。若在两次原子写之间退出，重启时用账本恢复状态。
    const saved = local.read<NeighborMail[]>(inbox, []);
    const retained = saved.filter(m => !local.read('mailbox/removed/' + m.id + '.json', false));
    if (retained.length !== saved.length) local.write(inbox, retained);
    this.mails = retained.map(m =>
      m.direction === 'in' && m.gift ? { ...m, ...this.gifts[m.gift.giftId] } : m);
  }

  snapshot() {
    const incoming = this.mails.filter(m => m.direction === 'in');
    return {
      mails: this.mails,
      unreadMailCount: incoming.filter(m => !m.readAt).length,
      unclaimedGiftCount: incoming.filter(m => m.gift && !m.claimedAt).length,
    };
  }

  private save(next: NeighborMail[], removed: NeighborMail[] = []) {
    const { local } = this.transport.store;
    // 删除与淘汰只保留标识，防止换事件号重投后信件或礼物复活。
    for (const m of removed) {
      local.write('mailbox/removed/' + m.id + '.json', true);
      const key = this.intentKeys.get(m.id);
      if (key) {
        const intent = local.read<SendIntent | null>(key, null);
        if (intent) {
          const { id, channelId, fingerprint, queued } = intent;
          local.write(key, { id, channelId, fingerprint, queued, deleted: true });
        }
        this.intentKeys.delete(m.id);
      }
      if (m.gift) local.write('mailbox/removed/' + m.gift.giftId + '.json', true);
    }
    local.write(inbox, next);
    this.mails = next;
    if (removed.some(m => m.gift)) {
      const gifts = { ...this.gifts };
      for (const m of removed) if (m.gift) delete gifts[m.gift.giftId];
      local.write(ledger, gifts);
      this.gifts = gifts;
    }
    this.transport.hooks.change();
  }

  private retain(rows: NeighborMail[], protectId?: string) {
    // 收件与发件分池各自保留上限，避免发件挤掉未读来信；收件池优先保护未读、未领礼与刚送达的信。
    const keepDirection = (direction: NeighborMail['direction']) => {
      const list = rows.filter(m => m.direction === direction);
      if (direction === 'out') {
        const sorted = [...list].sort((a, b) => b.createdAt - a.createdAt);
        return { kept: sorted.slice(0, limit), dropped: sorted.slice(limit) };
      }
      const priority = (m: NeighborMail) => {
        if (m.id === protectId) return 3;
        if (!m.readAt || (m.gift && !m.claimedAt)) return 2;
        return 1;
      };
      const sorted = [...list].sort((a, b) => priority(b) - priority(a) || b.createdAt - a.createdAt);
      return { kept: sorted.slice(0, limit), dropped: sorted.slice(limit) };
    };
    const incoming = keepDirection('in');
    const outgoing = keepDirection('out');
    const kept = [...incoming.kept, ...outgoing.kept].sort((a, b) => b.createdAt - a.createdAt);
    const dropped = [...incoming.dropped, ...outgoing.dropped];
    return { kept, dropped };
  }

  private add(mail: NeighborMail) {
    const { kept, dropped } = this.retain([mail, ...this.mails], mail.id);
    this.save(kept, dropped);
    return { mail, kept: kept.some(m => m.id === mail.id) };
  }

  private replace(mail: NeighborMail) {
    this.save(this.mails.map(m => m.id === mail.id ? mail : m));
    return mail;
  }

  send(input: NeighborMailInput, buildRecipe?: (dishId: string, hash?: string) => PublicRecipeCard) {
    if (input && Object.hasOwn(input, 'recipe')) throw new Error('请通过 recipeDishId 寄出菜谱卡，不能直接提交 recipe');
    fields(input, ['peerId', 'kind', 'title', 'body', 'paper', 'seal', 'gift', 'recipeDishId', 'recipePreviewHash', 'clientRequestId', 'replyTo']);
    const { peerId, kind, title = '', body, paper = 'cream', seal = 'wax_red', gift, replyTo,
      recipeDishId, recipePreviewHash, clientRequestId } = input;
    if (gift !== undefined) fields(gift, ['itemCode', 'quantity']);
    if (clientRequestId !== undefined && (typeof clientRequestId !== 'string' || !clientRequestId.trim() || clientRequestId.length > 128)) {
      throw new Error('无效的发信请求编号');
    }
    if ((recipeDishId !== undefined && (typeof recipeDishId !== 'string' || !recipeDishId.trim()))
      || (recipePreviewHash !== undefined && (typeof recipePreviewHash !== 'string' || !recipeDishId))) {
      throw new Error('无效的菜谱编号或预览摘要');
    }
    if (recipeDishId && (!recipePreviewHash?.trim() || !clientRequestId)) {
      throw new Error('菜谱信必须提供预览摘要 recipePreviewHash 和请求编号 clientRequestId');
    }
    const { pairing, store: { identity, local } } = this.transport;
    const peer = pairing.binding(peerId);
    const key = clientRequestId === undefined ? undefined : intentDir + '/' + digest(JSON.stringify([peerId, clientRequestId])) + '.json';
    const fingerprint = digest(JSON.stringify([kind, title, body, paper, seal, gift?.itemCode, gift?.quantity ?? 1, replyTo, recipeDishId, recipePreviewHash]));
    const prior = key ? local.read<SendIntent | null>(key, null) : null;
    if (prior && (prior.fingerprint !== fingerprint || prior.channelId !== peer.channelId)) throw new Error('发信请求编号冲突');
    if (prior && (prior.deleted || local.read('mailbox/removed/' + prior.id + '.json', false))) {
      throw new Error('该信件已删除，不能重复寄出');
    }
    const queued = prior && (prior.queued || this.transport.mailQueued(peerId, prior.id));
    if (queued) {
      const recent = this.mails.find(m => m.direction === 'out' && m.id === prior.id);
      if (recent) return recent;
    }
    const permissions = pairing.get(peerId);
    if (!queued && (this.paused() || permissions.mail !== true)) throw new Error('请先允许收发信件并恢复邻里');
    if (!queued && gift && permissions.gift !== true) throw new Error('请先允许互赠伴手礼');
    const capability = recipeDishId ? this.transport.recipeMailCapability(peerId) : undefined;
    if (!queued && capability === 'unsupported') {
      throw new Error('对方当前版本暂不支持手抄菜谱卡片，请升级后再寄送菜谱');
    }
    if (!prior && replyTo !== undefined && !this.mails.some(m => m.id === replyTo && m.fromPeerId === peerId)) {
      throw new Error('请回复这位邻居的来信');
    }
    if (recipeDishId && !buildRecipe) throw new Error('请通过本机菜谱寄出手抄卡');
    const recipe = recipeDishId ? buildRecipe!(recipeDishId, recipePreviewHash) : undefined;
    const mail = mailContent({
      id: prior?.id ?? randomUUID(), kind, title, body, paper, seal, createdAt: prior?.createdAt ?? Date.now(), replyTo,
      gift: gift && { giftId: prior?.giftId ?? randomUUID(), itemCode: gift.itemCode, quantity: gift.quantity === undefined ? 1 : gift.quantity },
      ...(recipe !== undefined ? { recipe: publicRecipeCard(recipe) } : {}),
    });
    const outgoing: NeighborMail = { ...mail, direction: 'out', fromPeerId: identity.peerId, fromName: identity.displayName,
      toPeerId: peerId, toName: peer.displayName, ...(capability === 'unknown' && { recipeCapabilityPending: true }) };
    const intent: SendIntent = { id: mail.id, channelId: peer.channelId, fingerprint, queued: false, deleted: false,
      createdAt: mail.createdAt, giftId: mail.gift?.giftId };
    if (key) this.intentKeys.set(mail.id, key);
    if (!queued) {
      if (key) local.write(key, intent);
      this.transport.send(peerId, { kind: 'mail.deliver', mail });
    }
    if (key) local.write(key, { ...intent, queued: true });
    this.add(outgoing);
    return outgoing;
  }

  private receipt(m: NeighborMail) {
    const { pairing, hooks } = this.transport;
    if (!pairing.list().some(p => p.peerId === m.fromPeerId) || !pairing.get(m.fromPeerId).mail) return;
    try {
      this.transport.send(m.fromPeerId, { kind: 'mail.receipt', mailId: m.id, read: !!m.readAt,
        ...(m.recipe && { recipeAccepted: true }) });
    } catch (error) {
      // 共享目录暂时不可写时，已落盘的来信仍可阅读。
      hooks.error(error);
    }
  }

  receive(peerId: string, event: MailEvent) {
    const { pairing, store: { identity, local } } = this.transport;
    const permissions = pairing.get(peerId);
    if (permissions.mail !== true) return;
    if (event.kind === 'mail.receipt') {
      const m = this.mails.find(m => m.direction === 'out' && m.id === event.mailId && m.toPeerId === peerId);
      if (!m) return;
      const accepted = !!m.recipe && event.recipeAccepted === true;
      if (m.deliveredAt && (!event.read || m.readAt) && (!accepted || m.recipeDeliveredAt)) return;
      const now = Date.now();
      this.replace({ ...m, deliveredAt: m.deliveredAt ?? now, ...(event.read && { readAt: m.readAt ?? now }),
        ...(accepted && { recipeDeliveredAt: m.recipeDeliveredAt ?? now, recipeCapabilityPending: undefined }) });
      return;
    }
    const mail = mailContent(event.mail);
    const giftId = mail.gift?.giftId;
    if (giftId && permissions.gift !== true) return;
    const seen = (id: string) => local.read('mailbox/removed/' + id + '.json', false);
    const existing = this.mails.find(m => m.id === mail.id);
    if (existing) {
      if (existing.direction === 'in' && existing.fromPeerId === peerId) this.receipt(existing);
      return;
    }
    if (seen(mail.id)) return;
    if (giftId && (this.mails.some(m => m.gift?.giftId === giftId) || seen(giftId))) return;
    const result = this.add({ ...mail, direction: 'in', fromPeerId: peerId, fromName: pairing.binding(peerId).displayName,
      toPeerId: identity.peerId, toName: identity.displayName });
    // 只有确认成功持久化并保留在收件箱中的信件，才回发已送达回执。
    if (result.kept) {
      this.receipt(result.mail);
      return result.mail;
    }
  }

  read(id: unknown) {
    const mailId = uuid(id);
    const m = this.mails.find(m => m.id === mailId);
    if (!m) throw new Error('找不到这封信');
    if (m.direction === 'out' || m.readAt) return m;
    const read = this.replace({ ...m, readAt: Date.now() });
    this.receipt(read);
    return read;
  }

  delete(id: unknown) {
    const mailId = uuid(id);
    this.save(this.mails.filter(m => m.id !== mailId), this.mails.filter(m => m.id === mailId));
    return { ok: true };
  }

  gift(id: unknown, taste: boolean) {
    const giftId = uuid(id);
    const m = this.mails.find(m => m.direction === 'in' && m.gift?.giftId === giftId);
    if (!m) throw new Error('找不到这份伴手礼');
    const state = this.gifts[giftId];
    if (taste && !state) throw new Error('请先收下礼物');
    if (state && (!taste || state.tastedAt)) {
      if (m.claimedAt !== state.claimedAt || m.tastedAt !== state.tastedAt) return this.replace({ ...m, ...state });
      return m;
    }
    const next = taste ? { ...state, tastedAt: Date.now() } : { claimedAt: Date.now() };
    const gifts = { ...this.gifts, [giftId]: next };
    this.transport.store.local.write(ledger, gifts);
    this.gifts = gifts;
    return this.replace({ ...m, ...next });
  }

  /**
   * 接收端从本机已收信件中取出并复验手抄菜谱卡，绝不信任前端回传菜谱体，且不向寄件人回传学习结果。
   */
  applyRecipe(
    id: unknown,
    action: unknown,
    newName: unknown,
    applyFn: (card: PublicRecipeCard, fromName: string, action: 'save' | 'wish', newName?: string,
      source?: { dishId: string; name?: string; beforeSave(name: string): void }) => NeighborhoodRecipeApplyResult,
  ): NeighborhoodRecipeApplyResult {
    const mailId = uuid(id);
    if (action !== 'save' && action !== 'wish') throw new Error('不支持的菜谱应用方式');
    const mail = this.mails.find(m => m.direction === 'in' && m.id === mailId);
    if (!mail?.recipe) throw new Error('这封来信没有附带手抄菜谱卡');
    const cleanRename = typeof newName === 'string' && newName.trim() ? newName.trim() : undefined;
    const { local } = this.transport.store;
    const key = 'mailbox/recipe-applied/' + mailId + '.json';
    const intent = local.read<RecipeIntent>(key, { dishId: 'custom-' + randomUUID() });
    const already = intent.applied ?? mail.recipeApplied;
    if (already && (already.action === 'save' || already.action === action)) {
      if (intent.applied && mail.recipeApplied?.action !== 'save') this.replace({ ...mail, recipeApplied: already });
      return {
        state: 'already_applied',
        dishId: already.dishId,
        savedName: already.savedName,
        message: already.action === 'save' ? '这张菜谱卡已经收进本机私房菜啦。' : '这张菜谱卡已经加入馋虫心愿啦。',
      };
    }
    const card = publicRecipeCard(mail.recipe);
    const result = applyFn(card, mail.fromName, action, cleanRename, action === 'save' ? {
      ...intent, beforeSave: name => {
        intent.name = name;
        local.write(key, intent);
      },
    } : undefined);
    if (result.state === 'saved' || result.state === 'wished' || result.state === 'already_applied') {
      const applied: NonNullable<NeighborMail['recipeApplied']> = { action, dishId: result.dishId, savedName: result.savedName, at: Date.now() };
      if (action === 'save') local.write(key, { ...intent, applied });
      this.replace({ ...mail, recipeApplied: applied });
    }
    return result;
  }
}
