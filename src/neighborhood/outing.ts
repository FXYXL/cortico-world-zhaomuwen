import { spotDetail } from './sensory.ts';
import { actionPeople, attended, hostOnlyMessage, inviteParticipants, participation, publicParticipants, targetNotFoundError } from './activity-action.ts';
import { randomUUID } from 'node:crypto';
import { archivePath } from './lounge/archive.ts';
import { removeRecipient, resultForPeer, type Farewell, type PendingResult } from './activity-results.ts';
import { updateNote } from './activity-note.ts';
import { BUILTIN_OUTING_PLACES } from '../outing/presets.ts';
import { activityFarewell, maxOutingActions, outingAction, outingInvite, outingText, publicOutingPlace, publicKeepsake, type OutingEvent } from './protocol.ts';
import type {
  LocalNeighborhoodTrip, NeighborhoodMethods, NeighborhoodOutingState, SharedDiningParticipant, SharedOutingInvite,
  SharedOutingSession, SharedTripResult,
} from './shared-types.ts';
import { uuid } from './store.ts';
import type { Transport } from './transport.ts';

type Input<K extends keyof NeighborhoodMethods> = NeighborhoodMethods[K][0];
type Change = Input<'neighborhood_outing_depart'>;
type Action = Input<'neighborhood_outing_action'>;
type Session = SharedOutingSession;
type Ticket = Pick<SharedOutingInvite, 'activityId' | 'leaderId'>;
type LocalState = Pick<NeighborhoodOutingState, 'active' | 'invites' | 'pending' | 'notice' | 'noticeAt'> & {
  awaiting: (Ticket & { title?: string })[];
  pendingResults?: PendingResult<SharedTripResult>[];
  returningAt?: number;
  localPlaceIds?: Record<string, string>;
  // 本机在同游进行中画出的常规照片 ID（仅私有归档进本机手账，不发给邻居）。
  pendingLocalGalleryIds?: Record<string, string[]>;
};
const stateFile = 'activities/outing.json';
const tripsFile = 'activities/trips.json';
const stale = '同游版本已变化，请按最新进度再试。';
const ok = { ok: true } as const;

function outingName(displayName: string) {
  try {
    return outingText(displayName, 32, true);
  } catch {
    return '邻居';
  }
}

function publicSession(s: Session): Session {
  return { ...s, participants: publicParticipants(s.participants) };
}

function sameTrip(a: Ticket | undefined | null, b: Ticket) {
  return a?.activityId === b.activityId && a.leaderId === b.leaderId;
}

export interface OutingHooks {
  onArchive?: (result: SharedTripResult, localPlaceId?: string) => { settledSpots?: string[]; settledWishes?: string[] } | void;
  promoteMilestone?: (entry: LocalNeighborhoodTrip, opts?: { title?: string; theme?: 'rose' | 'amber' | 'sage' | 'plum' }) => { milestoneId: string };
  hasConflict?: () => string | undefined;
  onFinished?: (result: SharedTripResult) => void;
  ownerAliases?: () => string[];
}

export class NeighborhoodOuting {
  private transport: Transport;
  private paused: () => boolean;
  private allowed: (peer: string) => boolean;
  private state: LocalState;
  private trips: LocalNeighborhoodTrip[];
  private tripsVersion = randomUUID();

  private collect?: (result: SharedTripResult) => void;
  private resolvePlace?: (id: string) => Session['place'];
  private hooks?: OutingHooks;

  constructor(transport: Transport, paused: () => boolean, allowed: (peer: string) => boolean,
    collect?: (result: SharedTripResult) => void, resolvePlace?: (id: string) => Session['place'], hooks?: OutingHooks) {
    this.resolvePlace = resolvePlace;
    this.collect = collect;
    this.hooks = hooks;
    this.transport = transport;
    this.paused = paused;
    this.allowed = allowed;
    const { local } = transport.store;
    this.state = local.read<LocalState>(stateFile, { active: null, invites: [], awaiting: [] }, Infinity);
    // 旧存档可能带有更长的时间线，仅限制继续同步的部分。
    if (this.state.active) this.state.active.actions = this.state.active.actions.slice(-maxOutingActions);
    this.trips = local.read(tripsFile, [], Infinity);
    this.completeArchive();
  }

  get active() { return this.state.active; }

  rename(peer: string, name: string) {
    const displayName = outingName(name);
    const { active, invites, pending } = this.state;
    const renameLeader = (invite: SharedOutingInvite) => invite.leaderId === peer ? { ...invite, leaderName: displayName } : invite;
    if (pending?.leaderId === peer || invites.some(i => i.leaderId === peer)) {
      this.save({ invites: invites.map(renameLeader), pending: pending && renameLeader(pending) });
    }
    if (!active?.participants.some(p => p.peerId === peer && p.displayName !== displayName)) return;
    const patch = {
      leaderName: active.leaderId === peer ? displayName : active.leaderName,
      participants: active.participants.map(p => p.peerId === peer ? { ...p, displayName } : p),
    };
    if (active.leaderId === this.me) this.change(active, patch);
    else this.save({ active: { ...active, ...patch } });
  }

  private get me() { return this.transport.store.identity.peerId; }

  private ready(peer?: string) {
    if (this.paused() || this.transport.conflict) throw new Error('邻里已暂停或身份冲突。');
    this.transport.store.assertUnique();
    if (peer && !this.allowed(peer)) throw new Error('请双方先开启允许共同聚餐与漫游的权限。');
  }

  snapshot(): NeighborhoodOutingState {
    const { active, pending, invites, notice, noticeAt } = this.state;
    return structuredClone({ active, pending, invites, notice, noticeAt, tripsVersion: this.tripsVersion, recentTrips: this.trips.slice(0, 5) });
  }

  private save(patch: Partial<LocalState>) {
    if ('notice' in patch) patch.noticeAt = patch.notice ? Date.now() : undefined;
    const state = { ...this.state, ...patch };
    this.transport.store.local.write(stateFile, state);
    const previous = this.state.active;
    this.state = state;
    if (patch.pendingResults) this.completeArchive();
    if (previous && !state.active) this.transport.hooks.closeActivity?.({ kind: 'outing', activityId: previous.activityId });
    this.transport.hooks.change();
  }

  private send(peer: string, event: OutingEvent) {
    try {
      this.transport.send(peer, event);
    } catch (error) {
      this.transport.hooks.error(error);
    }
  }

  private change(s: Session, patch: Partial<Session>, silent = false) {
    const active = { ...s, ...patch, revision: s.revision + 1 };
    this.save({ active, notice: undefined });
    const session = publicSession(active);
    for (const p of session.participants) {
      if (p.peerId !== this.me && p.status === 'joined' && this.allowed(p.peerId)) {
        this.send(p.peerId, { kind: 'outing', op: 'state', session, silent });
      }
    }
    return structuredClone(active);
  }

  private available() {
    if (this.state.active || this.state.pending) throw new Error('已有进行中的同游，请先离队或返程。');
    const conflict = this.hooks?.hasConflict?.();
    if (conflict) throw new Error(conflict);
  }

  joinOwner(activityId: string) {
    const s = this.active;
    if (!s || s.activityId !== activityId || s.leaderId !== this.me) throw new Error('活动已结束或主持人已变化。');
    return s.ownerJoined ? structuredClone(s) : this.change(s, { ownerJoined: true });
  }

  create({ peerIds, ownerJoined = true, title, place, localPlaceId }: Input<'neighborhood_outing_create'>) {
    this.ready();
    this.available();
    const guests = this.guests(peerIds);
    if (localPlaceId !== undefined) place = this.resolvePlace?.(localPlaceId);
    if (!place) throw new Error('请选择同游地点。');
    const publicPlace = publicOutingPlace(place);
    const invite = outingInvite({
      activityId: randomUUID(), leaderId: this.me, leaderName: outingName(this.transport.store.identity.displayName),
      title: title === undefined || !title.trim() ? '一起逛' + publicPlace.name : outingText(title, 60),
      place: publicPlace, createdAt: Date.now(),
    });
    const active: Session = { ...invite, ownerJoined: ownerJoined === true, revision: 1, stage: 'inviting', visited: [], keepsakes: [], actions: [], votes: [],
      participants: [{ peerId: this.me, displayName: invite.leaderName, joinedRevision: 1, status: 'joined' }, ...guests] };
    const localPlaceIds = localPlaceId !== undefined
      ? { ...(this.state.localPlaceIds ?? {}), [invite.activityId]: localPlaceId }
      : this.state.localPlaceIds;
    this.save({ active, notice: undefined, ...(localPlaceIds ? { localPlaceIds } : {}) });
    for (const p of guests) this.send(p.peerId, { kind: 'outing', op: 'invite', invite });
    return structuredClone(active);
  }

  private guests(peerIds: string[], current: SharedDiningParticipant[] = []) {
    return inviteParticipants(current, peerIds, id => {
      const { peerId, displayName } = this.transport.pairing.binding(id);
      this.ready(peerId);
      return { peerId, displayName: outingName(displayName) };
    });
  }

  inviteMore({ activityId, peerIds }: Input<'neighborhood_outing_invite_more'>) {
    this.ready();
    const s = this.active;
    if (!s || s.activityId !== uuid(activityId) || s.stage === 'returning') throw new Error('找不到进行中的同游。');
    if (s.leaderId !== this.me) throw new Error(hostOnlyMessage(s));
    const participants = this.guests(peerIds, s.participants);
    const next = this.change(s, { participants });
    for (const peer of peerIds) this.send(peer, { kind: 'outing', op: 'invite', invite: next });
    return next;
  }

  respond(id: unknown, accept: boolean) {
    const activityId = uuid(id);
    const invite = this.state.invites.find(i => i.activityId === activityId);
    if (!invite) throw new Error('同游邀请已失效。');
    this.ready(invite.leaderId);
    if (accept) this.available();
    const peer = invite.leaderId;
    const invites = this.state.invites.filter(i => i !== invite);
    if (accept) {
      this.save({ invites, pending: invite, notice: undefined });
      this.send(peer, { kind: 'outing', op: 'accept', activityId, lounge: this.transport.pairing.get(peer).lounge });
    } else {
      this.transport.send(peer, { kind: 'outing', op: 'decline', activityId });
      this.save({ invites, notice: undefined });
    }
    return ok;
  }

  leave(id: unknown) {
    const activityId = uuid(id);
    const s = this.state.active ?? this.state.pending;
    if (!s || s.activityId !== activityId) throw new Error('找不到这次同游。');
    this.ready();
    if (s.leaderId === this.me) {
      this.end(this.state.active!);
    } else {
      this.transport.send(s.leaderId, { kind: 'outing', op: 'leave', activityId });
      const awaiting = [...this.state.awaiting.filter(i => i.activityId !== activityId), { activityId, leaderId: s.leaderId, title: s.title }];
      const notice = this.state.active ? '已离队，队伍返程后可查看同游手账。' : '已退出等待。';
      this.save({ active: null, pending: undefined, awaiting, notice });
    }
    return ok;
  }

  private session({ activityId, expectedRevision }: Change, leaderOnly = true) {
    this.ready();
    const s = this.state.active;
    if (!s || s.activityId !== uuid(activityId)) throw new Error('找不到这次同游。');
    if (s.leaderId !== this.me) {
      if (leaderOnly) throw new Error(hostOnlyMessage(s));
      this.ready(s.leaderId);
    }
    if (leaderOnly && s.revision !== expectedRevision) throw new Error(stale);
    return s;
  }

  // 只由队长选取一次公开片段。手填地点不查地图，也不访问单宠存档。
  private visit(s: Session, spotName: string, moment?: string, keepsakeName?: string, emoji?: string, story?: string, silent = false) {
    if (!s.place.spots.includes(spotName) || s.visited.some(v => v.spotName === spotName)) throw new Error('请选择尚未走过的站点。');
    const preset = BUILTIN_OUTING_PLACES.find(p => p.id === s.place.placeId && p.name === s.place.name);
    const text = moment === undefined || moment === ''
      ? spotDetail(preset, spotName)[0] : moment;
    const step = { spotName, moment: outingText(text, 200), at: Date.now(), revision: s.revision + 1 };
    if (keepsakeName && (s.keepsakes.length >= 16 || s.keepsakes.some(k => k.name === keepsakeName.trim()))) {
      throw new Error('这件拾物已收好或本次拾物已满。');
    }
    const keepsakes = keepsakeName === undefined || keepsakeName === '' ? s.keepsakes
      : [...s.keepsakes, { spotName, ...publicKeepsake(keepsakeName, emoji, story) }];
    return this.change(s, { stage: 'exploring',
      visited: [...s.visited, step], keepsakes, votes: [] }, silent);
  }

  depart(input: Change, silent = false) {
    const s = this.session(input);
    if (s.stage !== 'inviting') throw new Error('队伍已经出发。');
    if (!s.participants.some(p => p.peerId !== this.me && p.status === 'joined')) throw new Error('请等至少一位邻居入队。');
    const next = this.visit({ ...s, participants: s.participants.filter(p => p.status !== 'invited') }, s.place.spots[0], undefined, undefined, undefined, undefined, silent);
    for (const p of s.participants) {
      if (p.status === 'invited') this.send(p.peerId, { kind: 'outing', op: 'close', activityId: s.activityId });
    }
    return next;
  }

  advance(input: Input<'neighborhood_outing_advance'>, silent = false) {
    const s = this.session(input);
    if (s.stage !== 'exploring') throw new Error('请先出发。');
    return this.visit(s, input.spotName, input.moment, input.keepsakeName, input.keepsakeEmoji, input.keepsakeStory, silent);
  }

  private appendMoment(s: Session, peerId: string, text: string, spotName?: string) {
    const member = s.participants.find(p => p.peerId === peerId && p.status === 'joined');
    if (!member || (s.stage !== 'exploring' && s.stage !== 'returning') || !s.visited.length) return false;
    const targetName = spotName ?? s.visited.at(-1)!.spotName;
    const idx = s.visited.findIndex(v => v.spotName === targetName);
    if (idx < 0) return false;
    const existing = s.visited[idx].notes ?? [];
    if (existing.length >= 12) return false;
    const note = { peerId, displayName: member.displayName, text: outingText(text, 200), at: Date.now() };
    const visited = s.visited.map((step, i) => i === idx ? { ...step, notes: [...existing, note] } : step);
    this.change(s, { visited });
    return true;
  }

  addMoment({ activityId, spotName, text, requestId }: Input<'neighborhood_outing_add_moment'>) {
    this.ready();
    const s = this.state.active;
    if (!s || s.activityId !== uuid(activityId)) throw new Error('找不到这次同游。');
    if (s.leaderId !== this.me) this.ready(s.leaderId);
    const cleaned = outingText(text, 200);
    const target = spotName !== undefined && spotName !== '' ? outingText(spotName, 16) : s.visited.at(-1)?.spotName;
    if (!target || !s.visited.some(v => v.spotName === target)) throw new Error('请先抵达站点再记下此刻瞬间。');
    if (!s.participants.some(p => p.peerId === this.me && p.status === 'joined')) throw new Error('只有当前在队成员可以补记瞬间。');
    if (s.leaderId === this.me) {
      if (!this.appendMoment(s, this.me, cleaned, target)) throw new Error('当前站点瞬间已记满（最多 12 条）。');
    } else {
      this.transport.send(s.leaderId, { kind: 'outing', op: 'add_moment', activityId: s.activityId, spotName: target, text: cleaned, requestId });
    }
    return ok;
  }

  private canAct(s: Session, peer: string, a: Action) {
    return s.stage === 'exploring'
      && s.participants.some(p => p.peerId === peer && p.status === 'joined')
      && (a.action !== 'vote_spot' || (typeof a.targetSpot === 'string' && s.place.spots.includes(a.targetSpot)
        && !s.visited.some(v => v.spotName === a.targetSpot)));
  }

  private append(s: Session, peerId: string, input: Action, ownerName?: string, silent = false) {
    const fields = outingAction(input);
    const aliases = [this.transport.store.ownerName, ...(this.hooks?.ownerAliases?.() ?? [])];
    const people = actionPeople(s, peerId, fields, ownerName, aliases);
    if (!people) return false;
    const row = { peerId, at: Date.now(), revision: s.revision + 1, ...fields, ...people };
    const votes = row.targetSpot
      ? [...s.votes.filter(v => v.peerId !== peerId), { peerId, targetSpot: row.targetSpot }] : s.votes;
    let keepsakes = s.keepsakes;
    if (row.action === 'find_keepsake') {
      const hint = s.place.keepsakeHints?.find(h => !keepsakes.some(k => k.name === h.name));
      const spotName = s.visited.at(-1)!.spotName;
      const name = row.keepsakeName ?? hint?.name ?? (spotName + '纪念签');
      if (keepsakes.length >= 16 || keepsakes.some(k => k.name === name)) return false;
      const gift = publicKeepsake(name, row.keepsakeEmoji ?? (!row.keepsakeName ? hint?.emoji : undefined),
        row.keepsakeStory ?? (!row.keepsakeName ? hint?.story : undefined));
      row.keepsakeName = gift.name;
      keepsakes = [...keepsakes, { spotName, ...gift }];
    }
    this.change(s, { votes, keepsakes, actions: [...s.actions, row].slice(-maxOutingActions) }, silent);
    return true;
  }

  action(input: Action, chat?: boolean, requestId?: string, silent = false) {
    const s = this.session(input, false);
    if (!this.canAct(s, this.me, input)) {
      if (!s.participants.some(p => p.peerId === this.me && p.status === 'joined')) {
        throw new Error('当前不在队伍中，无法进行此动作。');
      }
      if (s.stage !== 'exploring') {
        throw new Error(s.stage === 'inviting'
          ? '当前处于集合阶段尚未出发，请等队长出发后再做同游互动。'
          : '同游已接近尾声或处于返程阶段，当前无法进行此动作。');
      }
      if (input.action === 'vote_spot') {
        const remain = s.place.spots.filter(spot => !s.visited.some(v => v.spotName === spot));
        throw new Error(remain.length
          ? `站点「${String(input.targetSpot ?? '')}」不可投（已去过或不在路线中）；当前可投：${remain.join('、')}。`
          : '全部站点都已逛完，暂无需再投票，可做其他互动或等队长返程。');
      }
      throw new Error('当前阶段、队员或投票站点无效。');
    }
    const owner = input.actorRole === 'owner' ? outingName(this.transport.store.ownerName) : undefined;
    const aliases = [this.transport.store.ownerName, ...(this.hooks?.ownerAliases?.() ?? [])];
    const fields = outingAction(input);
    const people = actionPeople(s, this.me, fields, owner, aliases);
    if (!people) throw new Error(targetNotFoundError(s, input.targetName));
    if (s.leaderId === this.me) {
      if (!this.append(s, this.me, input, owner, silent || (input.actorRole === 'owner' && s.ownerJoined === true))) {
        throw new Error(input.action === 'find_keepsake' ? '拾物已收好或背包已满，请核对拾物。' : targetNotFoundError(s, input.targetName));
      }
      if (chat !== undefined) this.transport.hooks.activityUpdate?.('outing', this.me, chat);
    } else {
      this.transport.send(s.leaderId, { kind: 'outing', op: 'action', activityId: s.activityId,
        expectedRevision: s.revision, ...fields, ...people, chat, silent, requestId });
    }
    return { ...ok, revision: this.active!.revision };
  }

  finish(input: Change, farewell?: Farewell) {
    const s = this.session(input);
    if (s.stage !== 'exploring' && s.stage !== 'returning') throw new Error('出发后才可以返程。');
    // 先冻结返程时间与路线，重启后重试仍得到相同的公开结果。
    const finishedAt = this.state.returningAt ?? Date.now();
    const returning: Session = { ...s, stage: 'returning', votes: [] };
    const result: SharedTripResult = { ...publicSession(returning), stage: 'finished', revision: s.revision + 1, finishedAt };
    if (farewell) result.farewell = activityFarewell(farewell.text);
    const peers = result.participants.filter(p => p.peerId !== this.me && this.allowed(p.peerId)).map(p => p.peerId);
    // 活动关闭和冻结结果一次提交，归档中断可继续完成，不重新计算版本和结束时间。
    this.save({ active: null, returningAt: undefined, notice: '平安返程，同游手账已收好。',
      pendingResults: [...(this.state.pendingResults ?? []), { result, peers, audience: farewell?.audience, archivePending: true }] });
    this.end(s, result, farewell?.audience);
    return structuredClone(result);
  }

  private completeArchive() {
    const rows = this.state.pendingResults;
    if (!rows?.some(row => row.archivePending)) return;
    for (const row of rows) if (row.archivePending) {
      this.archive(row.result);
      this.hooks?.onFinished?.(row.result);
    }
    const pendingResults = rows.filter(row => row.peers.length).map(({ result, peers, audience }) => ({ result, peers, audience }));
    const state = { ...this.state, pendingResults };
    this.transport.store.local.write(stateFile, state);
    this.state = state;
  }

  onPeerOnline(peer: string) {
    if (this.paused() || !this.allowed(peer)) return;
    const { pending, active, pendingResults } = this.state;
    if (pending?.leaderId === peer) this.send(peer, { kind: 'outing', op: 'accept', activityId: pending.activityId,
      lounge: this.transport.pairing.get(peer).lounge });
    for (const { result, peers, audience } of pendingResults ?? []) {
      if (peers.includes(peer)) this.send(peer, { kind: 'outing', op: 'result',
        result: { ...resultForPeer(result, peer, audience), actions: result.actions.slice(-maxOutingActions) } });
    }
    if (active?.leaderId === this.me && active.participants.some(p => p.peerId === peer && p.status === 'invited')) {
      this.send(peer, { kind: 'outing', op: 'invite', invite: active });
    }
    if (active?.leaderId === this.me && active.participants.some(p => p.peerId === peer && p.status === 'joined')) {
      this.send(peer, { kind: 'outing', op: 'state', session: publicSession(active) });
    }
  }

  private end(s: Session, result?: SharedTripResult, audience?: string[]) {
    for (const p of s.participants) {
      if (p.peerId === this.me || p.status === 'declined' || !this.allowed(p.peerId)) continue;
      if (result && attended(p)) this.send(p.peerId, { kind: 'outing', op: 'result', result: resultForPeer(result, p.peerId, audience) });
      else this.send(p.peerId, { kind: 'outing', op: 'close', activityId: s.activityId });
    }
    if (!result) {
      const nextPending = this.state.pendingLocalGalleryIds ? { ...this.state.pendingLocalGalleryIds } : undefined;
      if (nextPending) delete nextPending[s.activityId];
      this.save({
        active: null,
        returningAt: undefined,
        notice: '同游已结束，下次再约。',
        pendingLocalGalleryIds: nextPending && Object.keys(nextPending).length ? nextPending : undefined,
      });
    }
  }

  /** 将本机在同游进行中刚画出的常规照片挂钩到本机待归档留影（私有，不发给邻居）。 */
  attachLocalPhotos(records: Array<{ id?: string; category?: string; createdAt?: number }>) {
    const active = this.state.active;
    if (!active || !active.participants.some(p => p.peerId === this.me && p.status === 'joined')) return;
    const ids = records
      .filter(r => r.id && (!r.category || r.category === 'photo') && typeof r.createdAt === 'number' && r.createdAt >= active.createdAt)
      .map(r => r.id as string);
    if (!ids.length) return;
    const prev = this.state.pendingLocalGalleryIds?.[active.activityId] ?? [];
    const merged = [...new Set([...prev, ...ids])].slice(0, 100);
    if (merged.length === prev.length) return;
    this.save({ pendingLocalGalleryIds: { ...(this.state.pendingLocalGalleryIds ?? {}), [active.activityId]: merged } });
  }

  private prunedRecord<T>(map: Record<string, T> | undefined, dropIds: string[]) {
    if (!map || !dropIds.length) return map;
    const next = { ...map };
    for (const id of dropIds) delete next[id];
    return Object.keys(next).length ? next : undefined;
  }

  private saveTrips(rows: LocalNeighborhoodTrip[]) {
    const trips = rows.filter((row, i) => i < 120 || row.starred);
    this.transport.store.local.write(tripsFile, trips);
    const retained = new Set(trips.map(row => row.activityId));
    for (const { activityId } of this.trips) {
      if (!retained.has(activityId)) this.transport.store.local.remove(archivePath({ kind: 'outing', activityId }));
    }
    this.trips = trips;
    this.tripsVersion = randomUUID();
  }

  private archive(publicResult: SharedTripResult) {
    const { activityId } = publicResult;
    const localPlaceId = this.state.localPlaceIds?.[activityId];
    const pendingIds = this.state.pendingLocalGalleryIds?.[activityId];
    if (!this.trips.some(t => t.activityId === activityId)) {
      const photos = this.transport.hooks.activityPhotos?.({ kind: 'outing', activityId }) ?? [];
      let localGalleryIds: string[] | undefined;
      if (pendingIds?.length) {
        const validIds = new Set(this.transport.media.gallery().map(row => row.id));
        const matched = pendingIds.filter(id => validIds.has(id) && !photos.some(photo => photo.sourceGalleryId === id));
        if (matched.length) localGalleryIds = matched;
      }
      const entry: LocalNeighborhoodTrip = {
        id: randomUUID(), activityId, publicResult: structuredClone(publicResult),
        ...(localGalleryIds ? { localGalleryIds } : {}),
        photos,
        myNote: '', starred: false, savedAt: Date.now(),
      };
      // 足迹等副作用只能在首次落盘后执行，重启只补推进关联约定。
      this.saveTrips([entry, ...this.trips]);
      if (this.hooks?.onArchive) {
        const settled = this.hooks.onArchive(publicResult, localPlaceId);
        if (settled?.settledSpots?.length) entry.settledSpots = settled.settledSpots;
        if (settled?.settledWishes?.length) entry.settledWishes = settled.settledWishes;
        if (entry.settledSpots || entry.settledWishes) this.saveTrips(this.trips);
      } else this.collect?.(publicResult);
    }
    if ((localPlaceId && this.state.localPlaceIds) || (pendingIds && this.state.pendingLocalGalleryIds)) {
      const nextPlaceMap = this.state.localPlaceIds ? { ...this.state.localPlaceIds } : undefined;
      if (nextPlaceMap) delete nextPlaceMap[activityId];
      const nextPendingMap = this.state.pendingLocalGalleryIds ? { ...this.state.pendingLocalGalleryIds } : undefined;
      if (nextPendingMap) delete nextPendingMap[activityId];
      this.state = {
        ...this.state,
        localPlaceIds: nextPlaceMap && Object.keys(nextPlaceMap).length ? nextPlaceMap : undefined,
        pendingLocalGalleryIds: nextPendingMap && Object.keys(nextPendingMap).length ? nextPendingMap : undefined,
      };
      this.transport.store.local.write(stateFile, this.state);
    }
  }

  promoteMilestone({ activityId, title, theme }: Input<'neighborhood_outing_promote_milestone'>) {
    this.transport.store.assertUnique();
    const id = uuid(activityId);
    const trip = this.trips.find(t => t.activityId === id);
    if (!trip) throw new Error('本机没有这篇同游手账。');
    if (!this.hooks?.promoteMilestone) throw new Error('当前未开启纪念墙写入能力。');
    const { milestoneId } = this.hooks.promoteMilestone(structuredClone(trip), { title, theme });
    if (trip.milestoneId !== milestoneId) {
      this.saveTrips(this.trips.map(t => t === trip ? { ...t, milestoneId } : t));
      this.transport.hooks.change();
    }
    return { ok: true as const, milestoneId };
  }

  list() { return structuredClone(this.trips); }

  addFarewell(peer: string, activityId: string, farewell: string) {
    const entry = this.trips.find(row => row.activityId === activityId);
    if (!entry || entry.publicResult.leaderId !== peer || entry.publicResult.farewell) return;
    const publicResult = { ...entry.publicResult, farewell };
    this.saveTrips(this.trips.map(row => row === entry ? { ...entry, publicResult } : row));
    this.transport.hooks.change();
    return publicResult;
  }

  entry(activityId: string) {
    return structuredClone(this.trips.find(row => row.activityId === activityId));
  }

  updateTrip({ activityId, myNote, expectedNote, starred, localGalleryIds }: Input<'neighborhood_outing_trip_update'>, incoming?: string) {
    this.transport.store.assertUnique();
    const trip = this.trips.find(t => t.activityId === activityId);
    if (!trip) throw new Error('本机没有这篇同游手账。');
    const next = { ...trip };
    if (localGalleryIds !== undefined) next.localGalleryIds = this.transport.media.localPhotos(localGalleryIds, next.localGalleryIds)
      .filter(id => !next.photos?.some(photo => photo.sourceGalleryId === id));
    updateNote(next, myNote, expectedNote, incoming);
    if (starred !== undefined) {
      if (typeof starred !== 'boolean') throw new Error('珍藏标记无效。');
      next.starred = starred;
    }
    this.saveTrips(this.trips.map(t => t === trip ? next : t));
    this.transport.hooks.change();
    return structuredClone(next);
  }

  deleteTrip(id: unknown) {
    this.transport.store.assertUnique();
    const activityId = uuid(id);
    this.saveTrips(this.trips.filter(t => t.activityId !== activityId));
    this.transport.hooks.change();
    return ok;
  }

  revoke(peer: string) {
    if (this.state.pendingResults?.some(row => row.peers.includes(peer))) {
      this.save({ pendingResults: removeRecipient(this.state.pendingResults, peer) });
    }
    const { active, pending, invites, awaiting } = this.state;
    const closed = active?.leaderId === peer || pending?.leaderId === peer;
    const dropIds = [
      ...(active?.leaderId === peer ? [active.activityId] : []),
      ...(pending?.leaderId === peer ? [pending.activityId] : []),
      ...awaiting.filter(i => i.leaderId === peer).map(i => i.activityId),
    ];
    if (closed || invites.some(i => i.leaderId === peer) || awaiting.some(i => i.leaderId === peer)) {
      this.save({ invites: invites.filter(i => i.leaderId !== peer), awaiting: awaiting.filter(i => i.leaderId !== peer),
        ...(dropIds.length ? {
          pendingLocalGalleryIds: this.prunedRecord(this.state.pendingLocalGalleryIds, dropIds),
          localPlaceIds: this.prunedRecord(this.state.localPlaceIds, dropIds),
        } : {}),
        ...(closed ? { active: null, pending: undefined, notice: '共同活动权限已关闭，已离队。' } : {}) });
    }
    if (active?.leaderId === this.me && active.participants.some(p => p.peerId === peer)) {
      this.change(active, { participants: active.participants.filter(p => p.peerId !== peer),
        visited: active.visited.map(step => step.notes ? { ...step, notes: step.notes.filter(n => n.peerId !== peer) } : step),
        votes: active.votes.filter(v => v.peerId !== peer), actions: active.actions.filter(a => a.peerId !== peer && a.targetPeerId !== peer) });
    }
  }

  pause() {
    if (this.state.active?.leaderId === this.me) this.end(this.state.active);
    this.save({ active: null, pending: undefined, invites: [], awaiting: [], pendingLocalGalleryIds: undefined, localPlaceIds: undefined });
  }

  private receiveLeader(peer: string, event: Extract<OutingEvent, { op: 'state' | 'result' }>) {
    const s = event.op === 'state' ? event.session : event.result;
    const { active, pending, awaiting } = this.state;
    const current = sameTrip(active, s);
    if (s.leaderId !== peer || (current && active!.revision >= s.revision)) return;
    const self = s.participants.find(p => p.peerId === this.me);
    if (!self) return;
    if (event.op === 'state') {
      if ((current || sameTrip(pending, s)) && self.status === 'joined') {
        this.save({ active: event.session, pending: undefined, awaiting: awaiting.filter(i => i.activityId !== s.activityId), notice: undefined });
      }
      return;
    }
    // 先归档再记录收讫。重复结算只补确认，删除或淘汰的记录不复活。
    const receipt = 'activities/receipts/outing/' + this.transport.pairing.binding(peer).channelId + '/' + s.activityId + '.json';
    const local = this.transport.store.local;
    const first = !this.trips.some(row => row.activityId === s.activityId) && !local.read(receipt, false);
    if (current || sameTrip(pending, s) || awaiting.some(i => sameTrip(i, s))) {
      this.archive(event.result);
      local.write(receipt, true);
      this.save({ ...(current ? { active: null } : {}), ...(sameTrip(pending, s) ? { pending: undefined } : {}),
        invites: this.state.invites.filter(i => i.activityId !== s.activityId),
        awaiting: awaiting.filter(i => !sameTrip(i, s)),
        notice: '「' + s.title + '」已返程，手账已存入漫游手账。' });
    } else if (!local.read(receipt, false)) return;
    this.send(peer, { kind: 'outing', op: 'result_ack', activityId: s.activityId });
    if (first) return { op: 'result' as const, result: event.result };
  }

  receive(peer: string, event: OutingEvent) {
    if (this.paused()) return;
    if (!this.allowed(peer)) {
      if (event.op === 'invite' || event.op === 'accept') {
        const activityId = event.op === 'invite' ? event.invite.activityId : event.activityId;
        this.send(peer, { kind: 'outing', op: 'close', activityId });
      }
      return;
    }
    const { active, pending, invites, awaiting } = this.state;
    if (event.op === 'invite') {
      const { invite } = event;
      const { activityId } = invite;
      if (invite.leaderId !== peer || active?.activityId === activityId || pending?.activityId === activityId
        || awaiting.some(i => i.activityId === activityId && i.leaderId !== peer) || this.trips.some(t => t.activityId === activityId)
        || invites.some(i => i.activityId === activityId)) return;
      const leaderName = outingName(this.transport.pairing.binding(peer).displayName);
      this.save({ invites: [{ ...invite, leaderName }, ...invites.filter(i => i.leaderId !== peer)], notice: undefined });
      return true;
    }
    if (event.op === 'state' || event.op === 'result') return this.receiveLeader(peer, event);
    if (event.op === 'farewell') {
      const permissions = this.transport.pairing.get(peer);
      if (!permissions.lounge || permissions.muted) return;
      const result = this.addFarewell(peer, event.activityId, event.farewell);
      if (result) return { op: 'farewell' as const, result };
      return;
    }
    const { activityId, op } = event;
    if (op === 'result_ack') {
      const rows = this.state.pendingResults;
      if (rows?.some(row => row.result.activityId === activityId && row.peers.includes(peer))) {
        this.save({ pendingResults: removeRecipient(rows, peer, activityId) });
      }
      return;
    }
    const ticket = { activityId, leaderId: peer };
    if (op === 'close') {
      const closed = sameTrip(active, ticket) || sameTrip(pending, ticket);
      const ended = [active, pending, ...invites, ...awaiting].find(i => i && sameTrip(i, ticket));
      if (!ended) return;
      this.save({ invites: invites.filter(i => !sameTrip(i, ticket)), awaiting: awaiting.filter(i => !sameTrip(i, ticket)),
        pendingLocalGalleryIds: this.prunedRecord(this.state.pendingLocalGalleryIds, [activityId]),
        localPlaceIds: this.prunedRecord(this.state.localPlaceIds, [activityId]),
        ...(closed ? { active: null, pending: undefined } : {}), notice: '队长已结束这次邀约，下次再约。' });
      return { op: 'close' as const, title: ended.title || '同游' };
    }
    if (op === 'stale') {
      if (sameTrip(active, ticket)) this.save({ notice: stale });
      return;
    }
    const guest = active?.participants.find(p => p.peerId === peer);
    if (!active || active.leaderId !== this.me || active.activityId !== activityId || !guest) {
      if (op === 'accept' && !this.state.pendingResults?.some(row =>
        row.result.activityId === activityId && row.peers.includes(peer))) {
        this.send(peer, { kind: 'outing', op: 'close', activityId });
      }
      return;
    }
    if (event.op === 'add_moment') {
      if (this.appendMoment(active, peer, event.text, event.spotName)) return;
      if (guest.status === 'joined') this.send(peer, { kind: 'outing', op: 'stale', activityId });
      return;
    }
    if (event.op === 'action') {
      if (this.canAct(active, peer, event) && this.append(active, peer, event, event.actorName, event.silent || (event.actorRole === 'owner' && active.ownerJoined === true))) return;
      if (guest.status === 'joined') this.send(peer, { kind: 'outing', op: 'stale', activityId });
      return;
    }
    if (op === 'leave' ? guest.status !== 'joined' : active.stage === 'returning' || guest.status !== 'invited') return;
    const status = op === 'accept' ? 'joined' : op === 'leave' || guest.previouslyJoined ? 'left' : 'declined';
    this.change(active, {
      participants: active.participants.map(p => p === guest ? participation(p, status, active.revision + 1, active.visited) : p),
      votes: active.votes.filter(v => v.peerId !== peer),
    });
  }
}
