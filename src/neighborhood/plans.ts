import { createHash, randomUUID } from 'node:crypto';
import { addDays, parseClockMinutes } from '../life/schedule.ts';
import { localParts } from '../time.ts';
import { dayOf, uuid } from './store.ts';
import { planEvent, planWindow, publicPlan, type PlanEvent } from './protocol.ts';
import { publicName } from './public-text.ts';
import type { NeighborhoodMethods, SharedPlanAppointment } from './shared-types.ts';
import type { Transport } from './transport.ts';

type Delivery = { planId: string; peer: string; channel: string; seq?: number };
const deliveriesFile = 'plan-deliveries.json';
type ProposeIntent = { key: string; planId: string; fingerprint: string; createdAt: number; pending?: Delivery[] };
const tombstonesFile = 'plan-tombstones.json';
type Tombstone = { planId: string; at: number };
const proposeIntentsFile = 'plan-propose-intents.json';

type Proposal = NeighborhoodMethods['neighborhood_plan_propose'][0];
type Response = NeighborhoodMethods['neighborhood_plan_rsvp'][0];
type Reschedule = NeighborhoodMethods['neighborhood_plan_reschedule'][0];
type TerminalOrLiveStatus = 'active' | 'completed' | 'missed';

export class NeighborhoodPlans {
  private transport: Transport;
  private paused: () => boolean;
  private today: () => string;
  private canActivity: (peerId: string) => boolean;

  constructor(
    transport: Transport,
    paused: () => boolean,
    today = () => dayOf(Date.now()),
    canActivity?: (peerId: string) => boolean,
  ) {
    this.transport = transport;
    this.paused = paused;
    this.today = today;
    this.canActivity = canActivity ?? (peer => this.transport.pairing.get(peer).sharedActivities === true);
  }

  allowed(peer: string, kind: SharedPlanAppointment['kind']) {
    if (!this.transport.pairing.list().some(p => p.peerId === peer)) return false;
    const perm = this.transport.pairing.get(peer);
    if (perm.muted) return false;
    if (kind === 'dining' || kind === 'outing') return perm.sharedActivities === true && this.canActivity(peer);
    if (kind === 'lounge' || kind === 'visit') return perm[kind] === true && this.transport.peerStatus(peer)[kind] !== false;
    return false;
  }

  private tombstones() {
    const cutoff = Date.now() - 14 * 86400_000;
    return this.transport.store.local.read<Tombstone[]>(tombstonesFile, [], Infinity).filter(t => t.at >= cutoff);
  }

  private rememberTerminal(planId: string) {
    this.transport.store.assertUnique();
    const rows = this.tombstones().filter(t => t.planId !== planId);
    this.transport.store.local.write(tombstonesFile, [...rows, { planId, at: Date.now() }]);
  }

  private get me() { return this.transport.store.identity.peerId; }

  list() {
    const cutoff = addDays(this.today(), -7);
    return this.transport.store.local.read<SharedPlanAppointment[]>('plans.json', [], 16 * 1024 * 1024)
      .filter(p => p.date >= cutoff)
      .sort((a, b) => a.date.localeCompare(b.date) || a.startHm.localeCompare(b.startHm));
  }

  activeOn(date: string) {
    return this.list().filter(plan => plan.date === date
      && (plan.status === 'proposed' || plan.status === 'confirmed' || plan.status === 'active')
      && plan.members.some(m => m.peerId === this.me && (m.status === 'invited' || m.status === 'accepted')));
  }

  private save(plan: SharedPlanAppointment, rows: SharedPlanAppointment[]) {
    this.transport.store.assertUnique();
    this.transport.store.local.write('plans.json', [...rows.filter(p => p.planId !== plan.planId), plan]);
    this.transport.hooks.change();
    return plan;
  }

  private deliveries() {
    const ids = new Set(this.list().map(plan => plan.planId));
    const local = this.transport.store.local;
    const rows = local.read<Delivery[]>(deliveriesFile, [], Infinity).filter(d => ids.has(d.planId));
    // 先把已落盘计划的待投名单移交投递账本，再清空意图里的副本。中断重放不能覆盖已有序号。
    const intents = this.readProposeIntents();
    let changed = false;
    for (const intent of intents) {
      if (!intent.pending?.length || !ids.has(intent.planId)) continue;
      for (const d of intent.pending) {
        if (!rows.some(row => row.planId === d.planId && row.peer === d.peer)) rows.push(d);
      }
      delete intent.pending;
      changed = true;
    }
    if (changed) {
      this.transport.store.assertUnique();
      local.write(deliveriesFile, rows);
      local.write(proposeIntentsFile, intents);
    }
    return rows;
  }

  private schedule(plan: SharedPlanAppointment): PlanEvent {
    return {
      kind: 'plan', op: 'reschedule', planId: plan.planId,
      date: plan.date, startHm: plan.startHm, endHm: plan.endHm, detail: plan.detail,
      scheduleRevision: plan.scheduleRevision ?? 1, updatedAt: plan.scheduleUpdatedAt ?? plan.updatedAt,
    };
  }

  // 取消独立投递，不能先用旧提案唤醒伙伴。
  private latest(plan: SharedPlanAppointment): PlanEvent[] {
    const { planId, proposerId, updatedAt } = plan;
    const host = proposerId === this.me;
    if (plan.status === 'cancelled') return [{ kind: 'plan', op: 'cancel', planId, updatedAt, ...(!host && { force: true }) }];
    if (plan.status === 'completed' || plan.status === 'missed') {
      return host ? [{ kind: 'plan', op: 'status', planId, status: plan.status, updatedAt,
        ...(plan.linkedActivityId && { linkedActivityId: plan.linkedActivityId }) }] : [];
    }
    const events: PlanEvent[] = host ? [{ kind: 'plan', op: 'propose', plan: publicPlan(plan) }] : [];
    if (host && (plan.scheduleRevision ?? 1) > 1) events.push(this.schedule(plan));
    for (const m of plan.members) {
      if (m.peerId === proposerId || m.status === 'invited' || (!host && m.peerId !== this.me)) continue;
      events.push({
        kind: 'plan', op: 'rsvp', planId, peerId: m.peerId, status: m.status,
        ...(m.proposedDate ? { proposedDate: m.proposedDate, proposedStartHm: m.proposedStartHm, proposedEndHm: m.proposedEndHm } : {}),
        note: m.note, updatedAt: m.updatedAt, scheduleRevision: plan.scheduleRevision ?? 1,
      });
    }
    if (host && plan.status === 'active') {
      events.push({
        kind: 'plan', op: 'status', planId, status: plan.status,
        ...(plan.linkedActivityId ? { linkedActivityId: plan.linkedActivityId } : {}),
        updatedAt,
      });
    }
    return events;
  }

  private deliver(plan: SharedPlanAppointment, peers: string[], event?: PlanEvent) {
    const rows = this.deliveries();
    const { planId } = plan;
    for (const peer of peers) {
      const { channelId: channel } = this.transport.pairing.binding(peer);
      const index = rows.findIndex(d => d.planId === planId && d.peer === peer);
      const previous = rows[index];
      const latest = event && (!previous || previous.seq !== undefined) ? [event] : this.latest(plan);
      const events = this.allowed(peer, plan.kind) ? latest : latest.flatMap((item): PlanEvent[] => {
        if (item.op === 'cancel') return [item];
        if (item.op !== 'rsvp' || item.status !== 'declined' || item.peerId !== this.me) return [];
        return [{ ...item, note: undefined, proposedDate: undefined, proposedStartHm: undefined, proposedEndHm: undefined }];
      });
      if (!events.length) continue;
      if (index >= 0) rows.splice(index, 1);
      const delivery: Delivery = { planId, peer, channel };
      rows.push(delivery);
      try {
        for (const item of events) delivery.seq = this.transport.send(peer, item).seq;
      } catch (error) {
        delete delivery.seq;
        this.transport.hooks.error(error);
      }
    }
    this.transport.store.local.write(deliveriesFile, rows);
    const warning = rows.some(d => d.planId === planId && d.seq === undefined)
      ? '部分约定未送达，伙伴重连时将自动补发。' : undefined;
    if (warning !== plan.deliveryWarning) {
      if (warning) plan.deliveryWarning = warning;
      else delete plan.deliveryWarning;
      this.save(plan, this.list());
    }
  }

  onPeerOnline(peer: string) {
    if (this.paused()) return;
    const channel = this.transport.pairing.binding(peer).channelId;
    const rows = this.deliveries();
    const pending = rows.filter(d => d.peer === peer && d.channel === channel
      && (d.seq === undefined || !this.transport.confirmed(channel, d.seq)));
    const remain = rows.filter(d => d.peer !== peer || pending.includes(d));
    if (remain.length !== rows.length) this.transport.store.local.write(deliveriesFile, remain);
    for (const { planId } of pending) {
      const plan = this.list().find(p => p.planId === planId);
      if (plan) this.deliver(plan, [peer]);
    }
  }

  // 普通成员只向发起人提交自己的决定，发起人再转发给其余成员。
  private send(plan: SharedPlanAppointment, event: PlanEvent, source?: string) {
    const paired = new Set(this.transport.pairing.list().map(p => p.peerId));
    const peers = plan.proposerId === this.me
      ? plan.members.map(m => m.peerId).filter(id => id !== source && paired.has(id))
      : source ? [] : [plan.proposerId];
    if (peers.length) this.deliver(plan, peers, event);
  }

  private readProposeIntents(now = Date.now()) {
    const cutoff = now - 7 * 86400_000;
    return this.transport.store.local
      .read<ProposeIntent[]>(proposeIntentsFile, [], Infinity)
      .filter(i => i && typeof i.key === 'string' && typeof i.planId === 'string' && i.createdAt >= cutoff);
  }

  private writeProposeIntent(intent: ProposeIntent) {
    const rows = this.readProposeIntents(intent.createdAt).filter(i => i.key !== intent.key);
    this.transport.store.local.write(proposeIntentsFile, [...rows, intent]);
  }

  propose(input: Proposal) {
    if (this.paused()) throw new Error('邻里已暂停');
    this.transport.store.assertUnique();
    const clientRequestId = input.clientRequestId;
    if (clientRequestId !== undefined
      && (typeof clientRequestId !== 'string' || !clientRequestId.trim() || clientRequestId.length > 128)) {
      throw new Error('无效的发约请求编号');
    }
    const pairing = this.transport.pairing;
    const available = pairing.list().filter(p => !pairing.get(p.peerId).muted);
    const ids = input.peerIds === undefined ? available.map(p => p.peerId) : input.peerIds;
    if (!Array.isArray(ids)) throw new Error('请填写伙伴列表');
    const normalizedIds = ids.map(id => uuid(id));
    if (normalizedIds.includes(this.me)) throw new Error('不能邀请自己参加共同约定');
    const uniqueIds = [...new Set(normalizedIds)];
    if (!uniqueIds.length) throw new Error('请至少邀请一位伙伴');
    if (uniqueIds.length > 31) throw new Error('单次共同约定最多邀请 31 位伙伴');

    const normWindow = planWindow(input.date, input.startHm, input.endHm);
    if (!['dining', 'outing', 'lounge', 'visit'].includes(input.kind)) throw new Error('约定类型无效');
    const normTitle = publicName(input.title, 60);
    const rawDetail = typeof input.detail === 'string' ? input.detail.trim() : '';
    const normDetail = rawDetail ? publicName(rawDetail, 300) : undefined;

    const intentKey = clientRequestId === undefined
      ? undefined
      : createHash('sha256').update(clientRequestId.trim()).digest('hex');
    const fingerprint = JSON.stringify([
      normWindow.date, normWindow.startHm, normWindow.endHm, input.kind, normTitle, normDetail ?? '', [...uniqueIds].sort(),
    ]);
    const prior = intentKey ? this.readProposeIntents().find(i => i.key === intentKey) : undefined;
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw new Error('发约请求编号冲突，请刷新后重新发起');
      const existing = this.list().find(p => p.planId === prior.planId);
      if (existing) {
        if (['cancelled', 'completed', 'missed'].includes(existing.status)) return existing;
        const pending = this.deliveries().filter(d => d.planId === existing.planId && d.seq === undefined
          && this.allowed(d.peer, existing.kind) && pairing.binding(d.peer).channelId === d.channel);
        if (pending.length) this.deliver(existing, pending.map(d => d.peer));
        return this.list().find(p => p.planId === existing.planId) ?? existing;
      }
      if (!prior.pending?.length || this.tombstones().some(t => t.planId === prior.planId)
        || prior.pending.some(d => pairing.binding(d.peer).channelId !== d.channel)) {
        throw new Error('原共同约定记录已过期或不存在，请更换请求后重新发起');
      }
    }

    const peers = uniqueIds.map(id => {
      const peer = available.find(p => p.peerId === id);
      if (!peer) throw new Error('伙伴未配对或已静音');
      if (!this.allowed(id, input.kind)) {
        const label = input.kind === 'lounge' ? '客厅' : input.kind === 'visit' ? '串门' : '共同聚餐与漫游';
        throw new Error(peer.displayName + ' 未开启' + label + '权限（需双方开启）');
      }
      return peer;
    });
    const now = prior?.createdAt ?? Date.now(), self = this.transport.store.identity;
    const plan = publicPlan({
      ...input,
      date: normWindow.date,
      startHm: normWindow.startHm,
      endHm: normWindow.endHm,
      title: normTitle,
      detail: normDetail,
      planId: prior?.planId ?? randomUUID(), proposerId: this.me, proposerName: self.displayName,
      members: [self, ...peers].map(({ peerId, displayName }) => ({ peerId, displayName, status: 'invited', updatedAt: now })),
      status: 'proposed', revision: 1, scheduleRevision: 1, scheduleUpdatedAt: now, createdAt: now, updatedAt: now,
    });
    if (plan.date < addDays(this.today(), -7)) throw new Error('约定已经过期');
    if (intentKey && !prior) {
      const pending = peers.map(p => ({ planId: plan.planId, peer: p.peerId, channel: p.channelId }));
      this.writeProposeIntent({ key: intentKey, planId: plan.planId, fingerprint, createdAt: now, pending });
    }
    this.save(plan, this.list());
    this.send(plan, { kind: 'plan', op: 'propose', plan });
    return this.list().find(p => p.planId === plan.planId) ?? plan;
  }

  private current(id: string) {
    if (this.paused()) throw new Error('邻里已暂停');
    const rows = this.list(), planId = uuid(id);
    const plan = rows.find(p => p.planId === planId);
    if (!plan || plan.status === 'cancelled') throw new Error('约定不存在或已取消');
    return { plan, rows };
  }

  rsvp(input: Response) {
    const { plan, rows } = this.current(input.planId);
    if (this.me === plan.proposerId) throw new Error('发起人已默认赴约');
    if (plan.status === 'completed' || plan.status === 'missed') throw new Error('该约定已经结束');
    this.transport.pairing.binding(plan.proposerId);
    const allowed = this.allowed(plan.proposerId, plan.kind);
    if (!allowed && input.status !== 'declined') throw new Error('当前权限不允许答复该约定');
    const event = planEvent({
      kind: 'plan', op: 'rsvp', planId: plan.planId, peerId: this.me,
      status: input.status, scheduleRevision: plan.scheduleRevision ?? 1,
      ...(input.status === 'reschedule' && (input.proposedDate || input.proposedStartHm || input.proposedEndHm) ? {
        proposedDate: input.proposedDate || plan.date,
        proposedStartHm: input.proposedStartHm,
        proposedEndHm: input.proposedEndHm,
      } : {}),
      note: allowed ? input.note : undefined,
      updatedAt: Math.max(Date.now(), plan.updatedAt + 1),
    });
    if (event.op !== 'rsvp') throw new Error('约定回复无效');
    const updated = this.apply(plan, rows, event);
    if (!updated) throw new Error('当前无法回应约定');
    return updated;
  }

  reschedule(input: Reschedule) {
    const { plan, rows } = this.current(input.planId);
    if (this.me !== plan.proposerId) throw new Error('仅发起人可以修改约定时间');
    if (plan.status === 'active' || plan.status === 'completed' || plan.status === 'missed') throw new Error('进行中或已结束的约定不能改期');
    if (plan.members.some(m => m.peerId !== this.me && !this.allowed(m.peerId, plan.kind))) {
      throw new Error('当前权限不允许向全部成员发送改期');
    }
    const event = planEvent({
      kind: 'plan', op: 'reschedule', planId: plan.planId,
      scheduleRevision: (plan.scheduleRevision ?? 1) + 1,
      date: input.date, startHm: input.startHm, endHm: input.endHm,
      detail: input.detail !== undefined ? input.detail : plan.detail,
      updatedAt: Math.max(Date.now(), plan.updatedAt + 1),
    });
    if (event.op !== 'reschedule') throw new Error('改期参数无效');
    if (event.date < addDays(this.today(), -7)) throw new Error('约定已经过期');
    const updated = this.apply(plan, rows, event);
    if (!updated) throw new Error('改期失败');
    return updated;
  }

  markStatus(id: string, status: TerminalOrLiveStatus, linkedActivityId?: string) {
    const rows = this.list(), planId = uuid(id);
    const plan = rows.find(p => p.planId === planId);
    if (!plan || plan.status === 'cancelled') throw new Error('约定不存在或已取消');
    if (this.me !== plan.proposerId) throw new Error('仅发起人可以推进约定状态');
    const event = planEvent({
      kind: 'plan', op: 'status', planId: plan.planId, status,
      ...(linkedActivityId ? { linkedActivityId } : {}),
      updatedAt: Math.max(Date.now(), plan.updatedAt + 1),
    });
    if (event.op !== 'status') throw new Error('约定状态无效');
    const updated = this.apply(plan, rows, event);
    if (!updated) throw new Error('更新约定状态失败');
    return updated;
  }

  isDue(plan: SharedPlanAppointment, nowMs: number, tz = 'Asia/Shanghai') {
    const { date, minutes } = localParts(new Date(nowMs), tz);
    const start = parseClockMinutes(plan.startHm), end = parseClockMinutes(plan.endHm);
    return plan.status === 'confirmed' && plan.members.some(m => m.peerId === this.me && m.status === 'accepted')
      && start !== null && end !== null && date === plan.date && minutes >= start - 5 && minutes < end;
  }

  /** 按当前时刻扫描已确认约定的到点提醒（全局唯一一次）与超时未开始的 missed 标记。 */
  evaluateDue(nowMs = Date.now(), tz = 'Asia/Shanghai'): SharedPlanAppointment[] {
    if (this.paused()) return [];
    const { date, minutes } = localParts(new Date(nowMs), tz);
    const rows = this.list();
    const due: SharedPlanAppointment[] = [];
    for (const plan of rows) {
      if (plan.status === 'cancelled' || plan.status === 'completed' || plan.status === 'missed') continue;
      const end = parseClockMinutes(plan.endHm);
      if (end === null) continue;
      // 已敲定且临近或处于约定窗口内：全局只触发一次到点提醒。
      if (!plan.dueNotifiedAt && this.isDue(plan, nowMs, tz)) {
        const marked: SharedPlanAppointment = { ...plan, dueNotifiedAt: nowMs };
        this.save(marked, this.list());
        due.push(marked);
        continue;
      }
      // 超过结束时间 30 分钟仍未开局，则标记为已错过。
      const expired = plan.date < date || (plan.date === date && minutes >= end + 30);
      if (expired && plan.proposerId === this.me && (plan.status === 'proposed' || plan.status === 'confirmed')) {
        this.markStatus(plan.planId, 'missed');
      }
    }
    return due;
  }

  withdraw(planId: string) {
    return this.rsvp({ planId, status: 'declined' });
  }

  cancel(id: string, force = false) {
    const { plan, rows } = this.current(id);
    if (force !== true && this.me !== plan.proposerId) throw new Error('仅发起人可取消约定，普通成员请用 withdraw 退出。');
    if (this.me !== plan.proposerId) this.transport.pairing.binding(plan.proposerId);
    this.apply(plan, rows, { kind: 'plan', op: 'cancel', planId: plan.planId, force: this.me !== plan.proposerId, updatedAt: Math.max(Date.now(), plan.updatedAt + 1) });
    return { ok: true } as const;
  }

  private apply(plan: SharedPlanAppointment, rows: SharedPlanAppointment[], event: Exclude<PlanEvent, { op: 'propose' }>, source?: string) {
    if (event.op !== 'cancel' && (plan.status === 'completed' || plan.status === 'missed')) return;
    if (event.op === 'cancel') {
      plan.status = 'cancelled';
    } else if (event.op === 'reschedule') {
      if (plan.status === 'active') return;
      const current = plan.scheduleRevision ?? 1;
      if (event.scheduleRevision !== undefined ? event.scheduleRevision <= current
        : event.updatedAt <= (plan.scheduleUpdatedAt ?? plan.createdAt)) return;
      plan.scheduleRevision = event.scheduleRevision ?? current + 1;
      plan.scheduleUpdatedAt = plan.updatedAt = event.updatedAt;
      plan.date = event.date;
      plan.startHm = event.startHm;
      plan.endHm = event.endHm;
      if (event.detail !== undefined) plan.detail = event.detail;
      else delete plan.detail;
      delete plan.dueNotifiedAt;
      delete plan.linkedActivityId;
      plan.status = 'proposed';
      for (const m of plan.members) {
        if (m.peerId === plan.proposerId) {
          m.status = 'accepted';
          m.updatedAt = event.updatedAt;
        } else {
          m.status = 'invited';
          delete m.note;
          delete m.proposedDate;
          delete m.proposedStartHm;
          delete m.proposedEndHm;
          m.updatedAt = event.updatedAt;
        }
      }
    } else if (event.op === 'status') {
      // 客机本地答复的时钟不能否决发起人发来的终态。
      if (event.updatedAt < (plan.scheduleUpdatedAt ?? plan.createdAt)
        || (plan.status === 'active' && event.status === 'missed')) return;
      plan.status = event.status;
      if (event.linkedActivityId) plan.linkedActivityId = event.linkedActivityId;
    } else {
      if ((event.scheduleRevision ?? 1) !== (plan.scheduleRevision ?? 1)) {
        if (source && this.me === plan.proposerId) this.deliver(plan, [source], this.schedule(plan));
        return;
      }
      const member = plan.members.find(m => m.peerId === event.peerId);
      if (!member || event.peerId === plan.proposerId || event.updatedAt <= member.updatedAt) return;
      member.status = event.status;
      member.updatedAt = event.updatedAt;
      if (event.note !== undefined) member.note = event.note;
      else delete member.note;
      if (event.status === 'reschedule' && event.proposedDate) {
        member.proposedDate = event.proposedDate;
        member.proposedStartHm = event.proposedStartHm;
        member.proposedEndHm = event.proposedEndHm;
      } else {
        delete member.proposedDate;
        delete member.proposedStartHm;
        delete member.proposedEndHm;
      }
      if (plan.status === 'proposed' || plan.status === 'confirmed') {
        plan.status = plan.members.some(m => m.peerId !== plan.proposerId && m.status === 'accepted') ? 'confirmed' : 'proposed';
      }
    }
    plan.updatedAt = Math.max(plan.updatedAt, event.updatedAt);
    plan.revision++;
    if (['cancelled', 'completed', 'missed'].includes(plan.status)) this.rememberTerminal(plan.planId);
    this.save(plan, rows);
    this.send(plan, event, source);
    return plan;
  }

  receive(peer: string, event: PlanEvent) {
    const rows = this.list();
    if (event.op === 'propose') {
      const { plan } = event;
      if (peer !== plan.proposerId || !plan.members.some(m => m.peerId === this.me)
        || plan.date < addDays(this.today(), -7) || rows.some(p => p.planId === plan.planId)) return;
      if (!this.allowed(peer, plan.kind) || this.tombstones().some(t => t.planId === plan.planId)) return;
      const proposer = plan.members.find(m => m.peerId === peer)!;
      proposer.displayName = plan.proposerName = this.transport.pairing.binding(peer).displayName;
      plan.members.find(m => m.peerId === this.me)!.displayName = this.transport.store.identity.displayName;
      return this.save(plan, rows);
    }
    const { planId } = event;
    const plan = rows.find(p => p.planId === planId);
    if (!plan) {
      if (event.op === 'cancel' || (event.op === 'status' && event.status !== 'active')) {
        this.rememberTerminal(event.planId);
      }
      return;
    }
    if (plan.status === 'cancelled' || !plan.members.some(m => m.peerId === peer)) return;
    if (event.op !== 'cancel' && !this.allowed(peer, plan.kind)) {
      if (event.op !== 'rsvp' || event.status !== 'declined' || event.peerId !== peer) return;
      event = { ...event, note: undefined, proposedDate: undefined, proposedStartHm: undefined, proposedEndHm: undefined };
    }
    if (this.me === plan.proposerId) {
      if (event.op === 'reschedule' || event.op === 'status') return;
      if (event.op === 'cancel' && event.force !== true) return;
      if (event.op === 'rsvp' && event.peerId !== peer) return;
    } else if (peer !== plan.proposerId || (event.op === 'rsvp' && event.peerId === this.me)) return;
    return this.apply(plan, rows, event, peer);
  }
}
