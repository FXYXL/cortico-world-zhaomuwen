import { randomUUID } from 'node:crypto';
import { actionDescription, diningLabel } from './activity-action.ts';
import { singleLine, type SpeakerHost } from './lounge/speaker.ts';
import { hasPrivateEvents, readVerifiedPetSpeech } from './speech.ts';
import type { NeighborhoodRuntime } from './runtime.ts';
import { NEIGHBOR_GIFT_CATALOG, type ActivityBinding, type NeighborhoodMethods } from './shared-types.ts';
import { uuid } from './store.ts';

type Reaction = NeighborhoodMethods['neighborhood_react'][0];
export type PendingNeighborhoodNote = ActivityBinding & { fromCursor: number; expiresAt: number; noticeId: string };
type Request = { noticeId: string; expiresAt: number; fromCursor?: number; target?: ActivityBinding };

function excerpt(text: string, limit: number) {
  return Array.from(singleLine(text)).slice(0, limit).join('');
}

function notice(label: string, content: string, action = '自然回一句') {
  const quote = singleLine(content).replaceAll('“', '「').replaceAll('”', '」');
  return '【' + label + '】\n“' + quote + '”。请用 pet_say ' + action + '。';
}

// 私房通知仅投递到本机宿主，不进入邻里协议、调度器或发件箱。
export class LocalNotices {
  private runtime: NeighborhoodRuntime;
  private host: SpeakerHost;
  private busy: () => string | undefined;
  private lastAt = -Infinity;
  private request?: Request;

  constructor(runtime: NeighborhoodRuntime, host: SpeakerHost, busy: () => string | undefined) {
    this.runtime = runtime;
    this.host = host;
    this.busy = busy;
  }

  get pending() {
    return !!this.request && this.request.expiresAt > Date.now();
  }

  get status() {
    return {
      pending: this.pending, cooldownRemainingMs: Math.max(0, this.lastAt + 8000 - Date.now()),
      expiresAt: this.pending ? this.request?.expiresAt : undefined,
    };
  }

  cancel() {
    if (!this.request) return;
    this.request = undefined;
    this.runtime.transport.hooks.change();
  }

  private check() {
    const r = this.runtime;
    if (r.lounge.isPaused) throw new Error('邻里已暂停或身份冲突。');
    r.pairing.store.assertUnique();
    const reason = this.busy();
    if (reason) throw new Error(reason);
    if (r.speaker.busy) throw new Error('正在客厅发言，请稍后再试。');
  }

  private notify(build: () => string, target?: ActivityBinding) {
    this.check();
    build();
    const now = Date.now();
    if (now - this.lastAt < 8000) throw new Error('请稍等，隔 8 秒再告诉她吧。');
    if (this.pending) throw new Error('正在等她回应，请稍后再试。');
    const noticeId = randomUUID();
    const request: Request = { noticeId, target, expiresAt: now + 120_000 };
    this.request = request;
    const failed = () => {
      if (this.request === request) this.cancel();
    };
    try {
      const pushed = this.host.pushDeferred({
        type: 'companion.neighborhood.notice', origin: 'external', senderKey: 'neighborhood.notice',
        meta: { neighborhood: true, noticeId },
        render: () => {
          if (this.request !== request || request.fromCursor !== undefined) return null;
          try {
            this.check();
            if (!this.pending) {
              failed();
              return null;
            }
            const text = build();
            const cursor = this.host.store.latestCursor();
            if (!Number.isSafeInteger(cursor) || cursor < 0) throw new Error('宿主游标无效');
            request.fromCursor = cursor + 1;
            return { text };
          } catch {
            failed();
            return null;
          }
        },
      }, { trigger: 'flush' });
      this.lastAt = now;
      this.runtime.transport.hooks.change();
      void Promise.resolve(pushed).catch(failed);
    } catch (error) {
      failed();
      throw error;
    }
    return { ok: true } as const;
  }

  react({ kind, id }: Reaction) {
    uuid(id);
    return this.notify(() => {
      const r = this.runtime;
      if (kind === 'visit') {
        const guest = r.visits.guestInfo(id);
        return notice('小房间串门', guest.displayName + '正在咱们的「' + guest.roomName + '」做客', '打个招呼');
      }
      if (kind === 'warm_meal') {
        const m = r.fridge.receivedMeal(id);
        if (!m) throw new Error('找不到邻居捎来的这份饭，可能已经删除。');
        return notice('邻居暖心捎饭', m.fromName + '捎来热乎的「' + m.dishName + '」（'
          + (m.eatenAt ? '已吃掉' : m.expiresAt <= Date.now() ? '已过保鲜期' : '刚收到') + '）'
          + (m.note ? '，留言：“' + excerpt(m.note, 100) + '”' : ''));
      }
      if (kind !== 'mail' && kind !== 'gift') throw new Error('未知的邻里通知。');
      const m = r.mailbox.snapshot().mails.find(row => row.direction === 'in' && (kind === 'mail' ? row.id : row.gift?.giftId) === id);
      if (!m) throw new Error('找不到这封来信或伴手礼，可能已经删除。');
      if (kind === 'gift' && m.gift) {
        const item = NEIGHBOR_GIFT_CATALOG.find(i => i.code === m.gift?.itemCode);
        if (!item) throw new Error('找不到这份伴手礼。');
        return notice('红邮筒伴手礼', m.fromName + '捎来 ' + item.name + ' × ' + m.gift.quantity
          + (m.tastedAt ? '（刚尝过）' : '（刚收到）') + '，附言：' + excerpt(m.body, 100));
      }
      const label = { gift: '伴手礼信', note: '纸条', postcard: '明信片' }[m.kind];
      return notice('红邮筒来信', m.fromName + '寄来一封' + label + (m.title ? '「' + m.title + '」' : '')
        + '：' + excerpt(m.body, 120));
    });
  }

  private entry({ kind, activityId }: ActivityBinding) {
    const entry = this.runtime[kind].entry(activityId);
    if (!entry) throw new Error(kind === 'dining' ? '本机没有这篇聚餐食记。' : '本机没有这篇同游手账。');
    return entry;
  }

  ask(kind: ActivityBinding['kind'], id: unknown) {
    const target = { kind, activityId: uuid(id) };
    return this.notify(() => {
      const entry = this.entry(target);
      if (entry.pendingNote) throw new Error('请先处理上次写的感言。');
      const s = entry.publicResult;
      const names = s.participants.filter(p => p.peerId !== this.runtime.pairing.store.identity.peerId).map(p => p.displayName);
      let subject: string;
      if ('dishes' in s) {
        const menu = s.dishes.map(d => d.name).join('、');
        const dishExtras = s.dishes.map(d => {
          const parts = [
            d.addedByName ? d.addedByName + '添菜' : '',
            d.ingredients?.length ? '食材：' + d.ingredients.join('、') : '',
          ].filter(Boolean);
          return parts.length ? `${d.name}（${parts.join('，')}）` : '';
        }).filter(Boolean).join('；');
        const actions = s.actions.slice(-5).map(a => actionDescription(s, a)).join('；');
        subject = [
          `${diningLabel(s)}「${s.title}」`,
          `菜单：${menu}`,
          dishExtras ? `添菜详情：${dishExtras}` : '',
          s.placeName ? `店名：${s.placeName}` : '',
          s.deliveryNote ? `外卖备注：${s.deliveryNote}` : '',
          s.freeCookIngredients?.length ? `乱炖食材：${s.freeCookIngredients.join('、')}` : '',
          actions ? `席间片段：${actions}` : '',
        ].filter(Boolean).join(' · ');
      } else {
        const spots = s.visited.map(v => v.spotName).join('、');
        const moments = s.visited.map(v => {
          const memberNotes = (v.notes ?? []).slice(-2).map(n => `${n.displayName}记「${n.text}」`).join('，');
          return `${v.spotName}：${v.moment}${memberNotes ? '；' + memberNotes : ''}`;
        }).join(' | ');
        const keepsakes = s.keepsakes.map(k => k.story ? `${k.name}（${k.story}）` : k.name).join('、') || '无';
        const actions = s.actions.slice(-5).map(a => actionDescription(s, a)).join('；');
        subject = [
          `同游「${s.title}」· ${s.place.name}`,
          `走过：${spots}`,
          moments ? `沿途瞬间：${moments}` : '',
          `共同拾物：${keepsakes}`,
          actions ? `同行片段：${actions}` : '',
        ].filter(Boolean).join(' · ');
      }
      return notice(kind === 'dining' ? '聚餐食记' : '同游手账', subject + ' · 同伴：' + names.join('、'),
        '说一两句真实感想，记在本机');
    }, target);
  }

  settled(id: unknown, delivered: boolean): PendingNeighborhoodNote | undefined {
    const request = this.request;
    if (!request || request.noticeId !== id) return;
    if (!delivered || !this.pending || request.fromCursor === undefined || hasPrivateEvents(this.host, request.fromCursor)) {
      this.cancel();
      return;
    }
    const { target, fromCursor, expiresAt, noticeId } = request;
    if (target) return { ...target, fromCursor, expiresAt, noticeId };
  }

  finish(note?: PendingNeighborhoodNote) {
    const request = this.request;
    if (request?.fromCursor === undefined) return;
    this.cancel();
    if (!note || request.noticeId !== note.noticeId || note.expiresAt <= Date.now() || this.runtime.lounge.isPaused) return;
    const { fromCursor, activityId } = note;
    if (hasPrivateEvents(this.host, fromCursor)) return;
    const speech = readVerifiedPetSpeech(this.host, fromCursor);
    if (!speech) return;
    if (!this.runtime[note.kind].entry(activityId)) return;
    if (note.kind === 'dining') this.runtime.dining.updateMeal({ activityId }, speech.text);
    else this.runtime.outing.updateTrip({ activityId }, speech.text);
  }
}
