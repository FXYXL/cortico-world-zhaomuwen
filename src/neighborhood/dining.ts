import { randomUUID } from 'node:crypto';
import { archivePath } from './lounge/archive.ts';
import { removeRecipient, resultForPeer, type Farewell, type PendingResult } from './activity-results.ts';
import { updateNote } from './activity-note.ts';
import { actionPeople, attended, hostOnlyMessage, inviteParticipants, participation, publicParticipants, targetNotFoundError } from './activity-action.ts';
import { activityFarewell, diningActionInput, diningDishes, diningIngredients, diningOptions, maxDiningActions, plain, type DiningEvent } from './protocol.ts';
import {
  DINING_PHASES, diningPhaseIndex, type LocalNeighborhoodMeal, type NeighborhoodDiningState,
  type NeighborhoodMethods, type SharedDiningParticipant, type SharedDiningInvite, type SharedDiningSession, type SharedMealResult,
} from './shared-types.ts';
import { uuid } from './store.ts';
import type { Transport } from './transport.ts';

type Input<K extends keyof NeighborhoodMethods> = NeighborhoodMethods[K][0];
type Change = Input<'neighborhood_dining_finish'>;
type Action = Input<'neighborhood_dining_action'>;
type Addition = Input<'neighborhood_dining_add_dish'>;
type Table = SharedDiningSession;
type LocalState = Pick<NeighborhoodDiningState, 'active' | 'invites' | 'pending' | 'notice' | 'noticeAt'> & {
  // 离席后只保留收取本桌结果的凭据，不能再接收进度或提交动作。
  awaiting: { activityId: string; hostId: string; title?: string }[];
  pendingResults?: PendingResult<SharedMealResult>[];
  disabledChannels: string[];
  // 本机在活动进行中画出的常规照片 ID（仅私有归档进本机食记，不发给邻居）。
  pendingLocalGalleryIds?: Record<string, string[]>;
};
const stateFile = 'activities/dining.json';
const mealsFile = 'activities/meals.json';
const stale = '餐桌版本已变化，请按最新进度再试。';
const ok = { ok: true } as const;

function publicTable(table: Table): Table {
  return { ...table, participants: publicParticipants(table.participants) };
}

export interface DiningHooks {
  leaveMeal?: (result: SharedMealResult, dishName?: string) => boolean | void;
  onArchive?: (result: SharedMealResult) => { settledWishes?: string[] } | void;
  saveCustomDish?: (result: SharedMealResult, dishName: string) => { dishId: string };
  hasConflict?: () => string | undefined;
  onFinished?: (result: SharedMealResult) => void;
  cookPace?: () => 'light' | 'guided';
  ownerAliases?: () => string[];
}

export class NeighborhoodDining {
  private transport: Transport;
  private paused: () => boolean;
  private state: LocalState;
  private meals: LocalNeighborhoodMeal[];
  private mealsVersion = randomUUID();

  private leaveMeal?: (result: SharedMealResult, dishName?: string) => boolean | void;
  private onArchive?: (result: SharedMealResult) => { settledWishes?: string[] } | void;
  private saveCustomDish?: (result: SharedMealResult, dishName: string) => { dishId: string };
  private hasConflict?: () => string | undefined;
  private onFinished?: (result: SharedMealResult) => void;
  private cookPace?: () => 'light' | 'guided';
  private ownerAliases?: () => string[];

  constructor(transport: Transport, paused: () => boolean, leaveMeal?: ((result: SharedMealResult) => void) | DiningHooks) {
    if (typeof leaveMeal === 'function') {
      this.leaveMeal = leaveMeal;
    } else if (leaveMeal) {
      this.leaveMeal = leaveMeal.leaveMeal;
      this.onArchive = leaveMeal.onArchive;
      this.saveCustomDish = leaveMeal.saveCustomDish;
      this.hasConflict = leaveMeal.hasConflict;
      this.onFinished = leaveMeal.onFinished;
      this.cookPace = leaveMeal.cookPace;
      this.ownerAliases = leaveMeal.ownerAliases;
    }
    this.transport = transport;
    this.paused = paused;
    const { local } = transport.store;
    this.state = local.read<LocalState>(stateFile, { active: null, invites: [], awaiting: [], disabledChannels: [] }, Infinity);
    // 旧存档可能带有更长的时间线，仅限制继续同步的部分。
    if (this.state.active) this.state.active.actions = this.state.active.actions.slice(-maxDiningActions);
    this.meals = local.read(mealsFile, [], Infinity);
    this.completeArchive();
  }

  get active() { return this.state.active; }

  get currentCookPace() { return this.cookPace?.(); }

  rename(peer: string, displayName: string) {
    const { active, invites, pending } = this.state;
    const renameHost = (invite: SharedDiningInvite) => invite.hostId === peer ? { ...invite, hostName: displayName } : invite;
    if (pending?.hostId === peer || invites.some(i => i.hostId === peer)) {
      this.save({ invites: invites.map(renameHost), pending: pending && renameHost(pending) });
    }
    if (!active?.participants.some(p => p.peerId === peer && p.displayName !== displayName)) return;
    const patch = {
      hostName: active.hostId === peer ? displayName : active.hostName,
      participants: active.participants.map(p => p.peerId === peer ? { ...p, displayName } : p),
    };
    if (active.hostId === this.me) this.change(active, patch);
    else this.save({ active: { ...active, ...patch } });
  }

  private get me() { return this.transport.store.identity.peerId; }

  // 共同活动共用一份双向授权，沿用已有的通道撤权记录。
  allowed(peer: string) {
    const { pairing } = this.transport;
    return pairing.get(peer).sharedActivities === true && !this.state.disabledChannels.includes(pairing.binding(peer).channelId);
  }

  private ready(peer?: string) {
    if (this.paused() || this.transport.conflict) throw new Error('邻里已暂停或身份冲突。');
    this.transport.store.assertUnique();
    if (peer && !this.allowed(peer)) throw new Error('请双方先开启允许共同聚餐与漫游的权限。');
  }

  snapshot(): NeighborhoodDiningState {
    const { active, pending, invites, notice, noticeAt } = this.state;
    const sharedPeers = this.transport.pairing.list().filter(p => this.allowed(p.peerId))
      .map(({ peerId, displayName }) => ({ peerId, displayName }));
    return structuredClone({ active, pending, invites, notice, noticeAt, sharedPeers, mealsVersion: this.mealsVersion,
      ...(this.cookPace ? { cookPace: this.cookPace() } : {}),
      recentMeals: this.meals.slice(0, 5) });
  }

  private save(patch: Partial<LocalState>) {
    if ('notice' in patch) patch.noticeAt = patch.notice ? Date.now() : undefined;
    const state = { ...this.state, ...patch };
    this.transport.store.local.write(stateFile, state);
    const previous = this.state.active;
    this.state = state;
    if (patch.pendingResults) this.completeArchive();
    if (previous && !state.active) this.transport.hooks.closeActivity?.({ kind: 'dining', activityId: previous.activityId });
    this.transport.hooks.change();
  }

  private send(peer: string, event: DiningEvent) {
    try {
      this.transport.send(peer, event);
    } catch (error) {
      this.transport.hooks.error(error);
    }
  }

  private publish(table: Table, invite = false, silent = false) {
    const session = publicTable(table);
    this.save({ active: table, notice: undefined });
    for (const p of table.participants) {
      if (p.peerId === this.me || !this.allowed(p.peerId)) continue;
      if (p.status === 'joined') this.send(p.peerId, { kind: 'dining', op: 'state', session, silent });
      if (invite && p.status === 'invited') this.send(p.peerId, { kind: 'dining', op: 'invite', invite: table });
    }
    return structuredClone(table);
  }

  private change(table: Table, patch: Partial<Table>, invite = false, silent = false) {
    return this.publish({ ...table, ...patch, revision: table.revision + 1 }, invite, silent);
  }

  private available() {
    if (this.state.active || this.state.pending) throw new Error('已有进行中的聚餐，请先离席或收桌。');
    const conflict = this.hasConflict?.();
    if (conflict) throw new Error(conflict);
  }

  joinOwner(activityId: string) {
    const s = this.active;
    if (!s || s.activityId !== activityId || s.hostId !== this.me) throw new Error('活动已结束或主持人已变化。');
    return s.ownerJoined ? structuredClone(s) : this.change(s, { ownerJoined: true });
  }

  create({ peerIds, ownerJoined = true, title, dishes, mode = 'cook', placeName, deliveryNote, freeCookIngredients }: Input<'neighborhood_dining_create'>) {
    this.ready();
    this.available();
    const guests = this.guests(peerIds);
    const hostName = plain(this.transport.store.identity.displayName, 32);
    const rawDishes = diningDishes(dishes === undefined ? [] : dishes, true);
    const options = diningOptions({ mode, placeName, deliveryNote, freeCookIngredients });
    const mergedIngredients = [...new Set([...(options.freeCookIngredients ?? []), ...rawDishes.flatMap(d => d.ingredients ?? [])])];
    if (mergedIngredients.length > 12) throw new Error('自由乱炖最多选 12 种公开食材。');
    return this.publish({
      activityId: randomUUID(), ownerJoined: ownerJoined === true, revision: 1, stage: 'inviting', title: plain(title ?? '邻里小聚', 60),
      dishes: rawDishes, actions: [], createdAt: Date.now(),
      ...options,
      ...(mergedIngredients.length ? { freeCookIngredients: mergedIngredients } : {}),
      hostId: this.me, hostName,
      participants: [{ peerId: this.me, displayName: hostName, joinedRevision: 1, status: 'joined' }, ...guests],
    }, true);
  }

  private guests(peerIds: string[], current: SharedDiningParticipant[] = []) {
    return inviteParticipants(current, peerIds, id => {
      const { peerId, displayName } = this.transport.pairing.binding(id);
      this.ready(peerId);
      return { peerId, displayName: plain(displayName, 32) };
    });
  }

  inviteMore({ activityId, peerIds }: Input<'neighborhood_dining_invite_more'>) {
    this.ready();
    const s = this.active;
    if (!s || s.activityId !== uuid(activityId)) throw new Error('找不到进行中的聚餐。');
    if (s.hostId !== this.me) throw new Error(hostOnlyMessage(s));
    const participants = this.guests(peerIds, s.participants);
    const next = this.change(s, { participants });
    for (const peer of peerIds) this.send(peer, { kind: 'dining', op: 'invite', invite: next });
    return next;
  }

  respond(id: unknown, accept: boolean) {
    const activityId = uuid(id);
    const invite = this.state.invites.find(i => i.activityId === activityId);
    if (!invite) throw new Error('邀请已失效。');
    this.ready(invite.hostId);
    if (accept) this.available();
    const peer = invite.hostId;
    const invites = this.state.invites.filter(i => i !== invite);
    if (accept) {
      this.save({ invites, pending: invite, notice: undefined });
      this.send(peer, { kind: 'dining', op: 'accept', activityId, lounge: this.transport.pairing.get(peer).lounge });
    } else {
      this.transport.send(peer, { kind: 'dining', op: 'decline', activityId });
      this.save({ invites, notice: undefined });
    }
    return ok;
  }

  leave(id: unknown) {
    const activityId = uuid(id);
    const table = this.state.active ?? this.state.pending;
    if (!table || table.activityId !== activityId) throw new Error('找不到这场聚餐。');
    this.ready();
    if (table.hostId === this.me) {
      this.end(this.state.active!);
    } else {
      this.transport.send(table.hostId, { kind: 'dining', op: 'leave', activityId });
      this.save({ active: null, pending: undefined, notice: '已离席，收桌后可在小灶查看食记。',
        awaiting: [...this.state.awaiting.filter(i => i.activityId !== activityId), { activityId, hostId: table.hostId, title: table.title }] });
    }
    return ok;
  }

  private table({ activityId, expectedRevision }: Change, hostOnly = true) {
    this.ready();
    const s = this.state.active;
    if (!s || s.activityId !== uuid(activityId)) throw new Error('找不到这场聚餐。');
    if (s.hostId !== this.me) {
      if (hostOnly) throw new Error(hostOnlyMessage(s));
      this.ready(s.hostId);
    }
    if (hostOnly && s.revision !== expectedRevision) throw new Error(stale);
    return s;
  }

  setDishes(input: Input<'neighborhood_dining_set_dishes'>) {
    const s = this.table(input);
    if (s.stage !== 'inviting' && s.stage !== 'preparing') throw new Error('开灶后不能换菜。');
    const dishes = diningDishes(input.dishes).map(dish => {
      const old = s.dishes.find(d => d.name === dish.name);
      const member = old?.addedBy && s.participants.find(p => p.peerId === old.addedBy);
      return member ? { ...dish, addedBy: member.peerId, addedByName: member.displayName } : dish;
    });
    const mergedIngredients = [...new Set(dishes.flatMap(d => d.ingredients ?? []))];
    const next: Table = { ...s, dishes, revision: s.revision + 1 };
    if (mergedIngredients.length > 12) throw new Error('自由乱炖最多选 12 种公开食材。');
    if (mergedIngredients.length) next.freeCookIngredients = mergedIngredients;
    else delete next.freeCookIngredients;
    return this.publish(next, true);
  }

  private addedMenu(s: Table, peer: string, input: Addition) {
    const member = s.participants.find(p => p.peerId === peer && p.status === 'joined');
    if (s.dishes.some(d => d.name.trim() === input.dish.name.trim()) || !member
      || diningPhaseIndex(s) < 0 || s.dishes.length >= 6) return;
    const rawIngredients = input.dish.ingredients?.length ? input.dish.ingredients : input.freeCookIngredients;
    const dish = {
      ...input.dish,
      ...(rawIngredients?.length ? { ingredients: rawIngredients } : {}),
      addedBy: peer,
      addedByName: member.displayName,
    };
    const dishes = [...s.dishes, dish];
    if (!rawIngredients?.length) return { dishes };
    const freeCookIngredients = [...new Set([...(s.freeCookIngredients ?? []), ...rawIngredients])];
    if (freeCookIngredients.length <= 12) return { dishes, freeCookIngredients };
  }

  addDish(input: Addition, requestId?: string, silent = false) {
    const s = this.table(input, false);
    const addition = { activityId: s.activityId, expectedRevision: s.revision,
      dish: diningDishes([input.dish])[0], ...diningIngredients(input.freeCookIngredients) };
    const menu = this.addedMenu(s, this.me, addition);
    if (!menu) throw new Error('请在入席后加菜，菜名不能重复，每桌最多 6 道菜、12 种乱炖食材。');
    if (s.hostId === this.me) {
      const result = this.change(s, menu, true, silent);
      if (typeof input.chat === 'boolean') this.transport.hooks.activityUpdate?.('dining', this.me, input.chat, addition.dish.name);
      return result;
    }
    this.transport.send(s.hostId, { kind: 'dining', op: 'add_dish', ...addition, chat: input.chat, silent, requestId });
    // 客机只返回已确认的餐桌，等主厨广播后再更新版本。
    return structuredClone(s);
  }

  step(input: Input<'neighborhood_dining_step'>, silent = false) {
    const s = this.table(input);
    const lightCook = s.mode === 'cook' && this.cookPace?.() === 'light'
      && input.cookStep === undefined && (input.stage === undefined || input.stage === 'dining');
    const serve = (s.stage === 'inviting' && (s.mode === 'delivery' || s.mode === 'dine_out' || lightCook))
      || ((s.stage === 'preparing' || s.stage === 'cooking') && (input.stage === 'dining' || lightCook));
    const next = serve ? DINING_PHASES.at(-1) : DINING_PHASES[diningPhaseIndex(s) + 1];
    if (!next || (input.stage !== undefined && input.stage !== next.stage)
      || (input.cookStep !== undefined && input.cookStep !== next.cookStep)) throw new Error('请按顺序推进厨房阶段。');
    if (serve || (next.stage === 'cooking' && next.cookStep === 'prep')) {
      if (!s.dishes.length) throw new Error('请先选菜。');
    }
    if (!s.participants.some(p => p.peerId !== this.me && p.status === 'joined')) throw new Error('请等至少一位邻居入席。');
    return this.change(s, { stage: next.stage, cookStep: next.cookStep }, false, silent);
  }

  private canAct(s: Table, peer: string, input: Action) {
    return (input.dishName === undefined || s.dishes.some(d => d.name.trim() === input.dishName?.trim()))
      && s.participants.some(p => p.peerId === peer && p.status === 'joined')
      && DINING_PHASES[diningPhaseIndex(s)]?.actions.includes(input.action);
  }

  private append(s: Table, peerId: string, input: Action, ownerName?: string, silent = false) {
    const fields = diningActionInput(input);
    const aliases = [this.transport.store.ownerName, ...(this.ownerAliases?.() ?? [])];
    const people = actionPeople(s, peerId, fields, ownerName, aliases);
    if (!people) return false;
    const row = { ...fields, ...people, peerId, at: Date.now(), revision: s.revision + 1 };
    this.change(s, { actions: [...s.actions, row].slice(-maxDiningActions) }, false, silent);
    return true;
  }

  action(input: Action, chat?: boolean, requestId?: string, silent = false) {
    const s = this.table(input, false);
    if (!this.canAct(s, this.me, input)) {
      const phase = DINING_PHASES[diningPhaseIndex(s)];
      if (!s.participants.some(p => p.peerId === this.me && p.status === 'joined')) {
        throw new Error('当前席位未入席，无法进行此动作。');
      }
      if (input.dishName !== undefined && !s.dishes.some(d => d.name.trim() === input.dishName?.trim())) {
        throw new Error(`当前菜单（${s.dishes.map(d => d.name).join('、') || '暂无'}）里没有「${input.dishName}」，无法进行此动作。`);
      }
      const allowed = phase?.actions.length ? `此刻可做：${phase.actions.join(' / ')}` : '请等待主厨推进下一阶段';
      throw new Error(`当前已进入「${phase?.label ?? s.stage}」阶段，动作 ${input.action} 已不适用；${allowed}。`);
    }
    const owner = this.transport.store.ownerName;
    const aliases = [owner, ...(this.ownerAliases?.() ?? [])];
    if (s.hostId === this.me) {
      if (!this.append(s, this.me, input, owner, silent || (input.actorRole === 'owner' && s.ownerJoined === true))) {
        throw new Error(targetNotFoundError(s, input.targetName));
      }
      if (chat !== undefined) this.transport.hooks.activityUpdate?.('dining', this.me, chat);
    } else {
      const fields = diningActionInput(input);
      const people = actionPeople(s, this.me, fields, owner, aliases);
      if (!people) throw new Error(targetNotFoundError(s, input.targetName));
      this.transport.send(s.hostId, { kind: 'dining', op: 'action', activityId: s.activityId,
        expectedRevision: s.revision, ...fields, ...people, chat, silent, requestId });
    }
    return { ...ok, revision: this.active!.revision };
  }

  finish(input: Input<'neighborhood_dining_finish'>, farewell?: Farewell) {
    const s = this.table(input);
    if (s.stage !== 'dining') throw new Error('聚餐阶段才可以收桌。');
    const result: SharedMealResult = { ...publicTable(s), stage: 'finished', revision: s.revision + 1, finishedAt: Date.now() };
    delete result.cookStep;
    if (farewell) result.farewell = activityFarewell(farewell.text);
    const peers = result.participants.filter(p => p.peerId !== this.me && this.allowed(p.peerId)).map(p => p.peerId);
    // 活动关闭和冻结结果一次提交，归档中断可继续完成，不重新计算版本和结束时间。
    this.save({ active: null, notice: '收桌啦，食记已存入朝暮小灶。',
      pendingResults: [...(this.state.pendingResults ?? []), { result, peers, audience: farewell?.audience, archivePending: true, leaveForOwner: input.leaveForOwner === true }] });
    this.end(s, result, farewell?.audience);
    return structuredClone(result);
  }

  private completeArchive() {
    const rows = this.state.pendingResults;
    if (!rows?.some(row => row.archivePending)) return;
    for (const row of rows) if (row.archivePending) {
      const left = row.leaveForOwner ? this.leaveMeal?.(row.result) !== false : false;
      this.archive(row.result, left);
      this.onFinished?.(row.result);
    }
    const pendingResults = rows.filter(row => row.peers.length).map(({ result, peers, audience }) => ({ result, peers, audience }));
    const state = { ...this.state, pendingResults };
    this.transport.store.local.write(stateFile, state);
    this.state = state;
  }

  onPeerOnline(peer: string) {
    if (this.paused() || !this.allowed(peer)) return;
    const { pending, active, pendingResults } = this.state;
    if (pending?.hostId === peer) this.send(peer, { kind: 'dining', op: 'accept', activityId: pending.activityId,
      lounge: this.transport.pairing.get(peer).lounge });
    for (const { result, peers, audience } of pendingResults ?? []) {
      if (peers.includes(peer)) this.send(peer, { kind: 'dining', op: 'result',
        result: { ...resultForPeer(result, peer, audience), actions: result.actions.slice(-maxDiningActions) } });
    }
    if (active?.hostId === this.me && active.participants.some(p => p.peerId === peer && p.status === 'invited')) {
      this.send(peer, { kind: 'dining', op: 'invite', invite: active });
    }
    if (active?.hostId === this.me && active.participants.some(p => p.peerId === peer && p.status === 'joined')) {
      this.send(peer, { kind: 'dining', op: 'state', session: publicTable(active) });
    }
  }

  private end(s: Table, result?: SharedMealResult, audience?: string[]) {
    for (const p of s.participants) {
      if (p.peerId === this.me || p.status === 'declined' || !this.allowed(p.peerId)) continue;
      if (result && attended(p)) this.send(p.peerId, { kind: 'dining', op: 'result', result: resultForPeer(result, p.peerId, audience) });
      else this.send(p.peerId, { kind: 'dining', op: 'close', activityId: s.activityId });
    }
    if (!result) {
      const nextPending = this.state.pendingLocalGalleryIds ? { ...this.state.pendingLocalGalleryIds } : undefined;
      if (nextPending) delete nextPending[s.activityId];
      this.save({
        active: null,
        notice: '聚餐已取消，下次再约。',
        pendingLocalGalleryIds: nextPending && Object.keys(nextPending).length ? nextPending : undefined,
      });
    }
  }

  /** 将本机在共厨进行中刚画出的常规照片挂钩到本机待归档留影（私有，不发给邻居）。 */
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

  private prunedPendingPhotos(dropIds: string[]) {
    if (!this.state.pendingLocalGalleryIds || !dropIds.length) return this.state.pendingLocalGalleryIds;
    const next = { ...this.state.pendingLocalGalleryIds };
    for (const id of dropIds) delete next[id];
    return Object.keys(next).length ? next : undefined;
  }

  private saveMeals(rows: LocalNeighborhoodMeal[]) {
    const meals = rows.filter((row, i) => i < 120 || row.starred);
    this.transport.store.local.write(mealsFile, meals);
    const retained = new Set(meals.map(row => row.activityId));
    for (const { activityId } of this.meals) {
      if (!retained.has(activityId)) this.transport.store.local.remove(archivePath({ kind: 'dining', activityId }));
    }
    this.meals = meals;
    this.mealsVersion = randomUUID();
  }

  private archive(publicResult: SharedMealResult, ownerMealLeft = false) {
    const { activityId } = publicResult;
    const pendingIds = this.state.pendingLocalGalleryIds?.[activityId];
    if (pendingIds && this.state.pendingLocalGalleryIds) {
      const nextMap = { ...this.state.pendingLocalGalleryIds };
      delete nextMap[activityId];
      this.state = { ...this.state, pendingLocalGalleryIds: Object.keys(nextMap).length ? nextMap : undefined };
      this.transport.store.local.write(stateFile, this.state);
    }
    if (this.meals.some(m => m.activityId === activityId)) return;
    const photos = this.transport.hooks.activityPhotos?.({ kind: 'dining', activityId }) ?? [];
    let localGalleryIds: string[] | undefined;
    if (pendingIds?.length) {
      const validIds = new Set(this.transport.media.gallery().map(row => row.id));
      const matched = pendingIds.filter(id => validIds.has(id) && !photos.some(photo => photo.sourceGalleryId === id));
      if (matched.length) localGalleryIds = matched;
    }
    const entry: LocalNeighborhoodMeal = {
      id: randomUUID(), activityId, publicResult: structuredClone(publicResult),
      ...(ownerMealLeft ? { ownerMealLeft: true } : {}),
      ...(localGalleryIds ? { localGalleryIds } : {}),
      photos,
      myNote: '', starred: false, savedAt: Date.now(),
    };
    // 先落盘唯一的活动记录，恢复时不会再次结算心愿与生活实录。
    this.saveMeals([entry, ...this.meals]);
    const settled = this.onArchive?.(publicResult);
    if (settled?.settledWishes?.length) {
      entry.settledWishes = settled.settledWishes;
      this.saveMeals(this.meals);
    }
  }

  leaveOwnerMealEntry({ activityId, dishName }: Input<'neighborhood_dining_leave_owner_meal'>) {
    this.transport.store.assertUnique();
    const id = uuid(activityId);
    const meal = this.meals.find(m => m.activityId === id);
    if (!meal) throw new Error('本机没有这篇聚餐食记。');
    if (!this.leaveMeal) throw new Error('请先开启本机朝暮小灶后再给主人留饭。');
    const saved = this.leaveMeal(meal.publicResult, dishName);
    if (saved === false) throw new Error('当前无法写入主人暖心留饭，请检查小灶设置。');
    if (!meal.ownerMealLeft) {
      this.saveMeals(this.meals.map(m => m === meal ? { ...m, ownerMealLeft: true } : m));
      this.transport.hooks.change();
    }
    return ok;
  }

  saveCustomDishEntry({ activityId, dishName }: Input<'neighborhood_dining_save_custom_dish'>) {
    this.transport.store.assertUnique();
    const id = uuid(activityId);
    const meal = this.meals.find(m => m.activityId === id);
    if (!meal) throw new Error('本机没有这篇聚餐食记。');
    if (!this.saveCustomDish) throw new Error('本机未开启私房菜谱保存功能。');
    const { dishId } = this.saveCustomDish(meal.publicResult, dishName);
    return { ok: true as const, dishId };
  }

  list() { return structuredClone(this.meals); }

  addFarewell(peer: string, activityId: string, farewell: string) {
    const entry = this.meals.find(row => row.activityId === activityId);
    if (!entry || entry.publicResult.hostId !== peer || entry.publicResult.farewell) return;
    const publicResult = { ...entry.publicResult, farewell };
    this.saveMeals(this.meals.map(row => row === entry ? { ...entry, publicResult } : row));
    this.transport.hooks.change();
    return publicResult;
  }

  entry(activityId: string) {
    return structuredClone(this.meals.find(row => row.activityId === activityId));
  }

  updateMeal({ activityId, myNote, expectedNote, myRating, starred, localGalleryIds }: Input<'neighborhood_dining_meal_update'>, incoming?: string) {
    this.transport.store.assertUnique();
    const meal = this.meals.find(m => m.activityId === activityId);
    if (!meal) throw new Error('本机没有这篇聚餐食记。');
    const next = { ...meal };
    if (localGalleryIds !== undefined) next.localGalleryIds = this.transport.media.localPhotos(localGalleryIds, next.localGalleryIds)
      .filter(id => !next.photos?.some(photo => photo.sourceGalleryId === id));
    updateNote(next, myNote, expectedNote, incoming);
    if (myRating !== undefined) {
      if (!Number.isInteger(myRating) || myRating < 1 || myRating > 5) throw new Error('请选择 1 至 5 星。');
      next.myRating = myRating;
    }
    if (starred !== undefined) {
      if (typeof starred !== 'boolean') throw new Error('珍藏标记无效。');
      next.starred = starred;
    }
    this.saveMeals(this.meals.map(m => m === meal ? next : m));
    this.transport.hooks.change();
    return structuredClone(next);
  }

  deleteMeal(id: unknown) {
    this.transport.store.assertUnique();
    const activityId = uuid(id);
    this.saveMeals(this.meals.filter(m => m.activityId !== activityId));
    this.transport.hooks.change();
    return ok;
  }

  private revoke(peer: string) {
    if (this.state.pendingResults?.some(row => row.peers.includes(peer))) {
      this.save({ pendingResults: removeRecipient(this.state.pendingResults, peer) });
    }
    const { active, pending, invites, awaiting } = this.state;
    const dropIds = [
      ...(active?.hostId === peer ? [active.activityId] : []),
      ...(pending?.hostId === peer ? [pending.activityId] : []),
      ...awaiting.filter(i => i.hostId === peer).map(i => i.activityId),
    ];
    const patch: Partial<LocalState> = {
      invites: invites.filter(i => i.hostId !== peer),
      awaiting: awaiting.filter(i => i.hostId !== peer),
      ...(dropIds.length ? { pendingLocalGalleryIds: this.prunedPendingPhotos(dropIds) } : {}),
    };
    if (active?.hostId === peer || pending?.hostId === peer) {
      Object.assign(patch, { active: null, pending: undefined, notice: '共同活动已暂停，已离席。' });
    }
    this.save(patch);
    if (active?.hostId === this.me && active.participants.some(p => p.peerId === peer)) {
      this.change(active, { participants: active.participants.filter(p => p.peerId !== peer),
        actions: active.actions.filter(a => a.peerId !== peer && a.targetPeerId !== peer) });
    }
  }

  permissions(peer: string, removing = false) {
    const { pairing } = this.transport;
    const enabled = !removing && pairing.get(peer).sharedActivities;
    if (!enabled) this.revoke(peer);
    if (removing) {
      const { channelId } = pairing.binding(peer);
      this.save({ disabledChannels: this.state.disabledChannels.filter(id => id !== channelId) });
    } else {
      this.send(peer, { kind: 'dining', op: 'permission', enabled });
    }
  }

  pause(paused: boolean) {
    if (paused) {
      if (this.state.active?.hostId === this.me) this.end(this.state.active);
      this.save({ active: null, pending: undefined, invites: [], awaiting: [], pendingLocalGalleryIds: undefined });
    }
    for (const { peerId } of this.transport.pairing.list()) {
      this.send(peerId, { kind: 'dining', op: 'permission', enabled: !paused && this.transport.pairing.get(peerId).sharedActivities });
    }
  }

  private receiveInvite(peer: string, invite: SharedDiningInvite) {
    const { activityId } = invite;
    const { active, pending, invites, awaiting } = this.state;
    if (invite.hostId !== peer || active?.activityId === activityId || pending?.activityId === activityId
      || awaiting.some(i => i.activityId === activityId && i.hostId !== peer) || this.meals.some(m => m.activityId === activityId)
      || invites.some(i => i.activityId === activityId && i.hostId !== peer)) return;
    const hostName = this.transport.pairing.binding(peer).displayName;
    this.save({ invites: [{ ...invite, hostName }, ...invites.filter(i => i.hostId !== peer)], notice: undefined });
    if (!invites.some(i => i.activityId === activityId)) return true;
  }

  private receiveHost(peer: string, event: Extract<DiningEvent, { op: 'state' | 'result' }>) {
    const table = event.op === 'state' ? event.session : event.result;
    const { activityId } = table;
    if (table.hostId !== peer) return;
    const { active, pending, awaiting } = this.state;
    const matches = (i: Pick<SharedDiningInvite, 'activityId' | 'hostId'>) => i.hostId === peer && i.activityId === activityId;
    const seated = active && matches(active);
    const joining = pending && matches(pending);
    if (seated && active.revision >= table.revision) return;
    const self = table.participants.find(p => p.peerId === this.me);
    if (!self) return;
    if (event.op === 'state') {
      if ((seated || joining) && self.status === 'joined') this.save({ active: event.session, pending: undefined, awaiting: awaiting.filter(i => i.activityId !== activityId), notice: undefined });
      return;
    }
    // 先归档再记录收讫。重复结算只补确认，删除或淘汰的记录不复活。
    const receipt = 'activities/receipts/dining/' + this.transport.pairing.binding(peer).channelId + '/' + table.activityId + '.json';
    const local = this.transport.store.local;
    const first = !this.meals.some(row => row.activityId === table.activityId) && !local.read(receipt, false);
    if (seated || joining || awaiting.some(matches)) {
      this.archive(event.result);
      local.write(receipt, true);
      this.save({ ...(seated ? { active: null } : {}), ...(joining ? { pending: undefined } : {}),
        invites: this.state.invites.filter(i => i.activityId !== activityId),
        awaiting: awaiting.filter(i => !matches(i)),
        notice: '「' + table.title + '」已收桌，食记已存入朝暮小灶。' });
    } else if (!local.read(receipt, false)) return;
    this.send(peer, { kind: 'dining', op: 'result_ack', activityId: table.activityId });
    if (first) return { op: 'result' as const, result: event.result };
  }

  receive(peer: string, event: DiningEvent) {
    const { channelId } = this.transport.pairing.binding(peer);
    if (event.op === 'permission') {
      const channels = this.state.disabledChannels.filter(id => id !== channelId);
      if (!event.enabled) channels.push(channelId);
      this.save({ disabledChannels: channels });
      if (!event.enabled) this.revoke(peer);
      return;
    }
    if (this.paused()) return;
    if (!this.allowed(peer)) {
      if (event.op === 'invite' || event.op === 'accept') {
        const enabled = !this.paused() && this.transport.pairing.get(peer).sharedActivities;
        this.send(peer, { kind: 'dining', op: 'permission', enabled });
      }
      return;
    }
    if (event.op === 'invite') return this.receiveInvite(peer, event.invite);
    if (event.op === 'state' || event.op === 'result') return this.receiveHost(peer, event);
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
    const { active, pending, invites, awaiting } = this.state;
    if (op === 'close') {
      const keep = (i: Pick<SharedDiningInvite, 'activityId' | 'hostId'>) => i.hostId !== peer || i.activityId !== activityId;
      const closed = (active && !keep(active)) || (pending && !keep(pending));
      const ended = [active, pending, ...invites, ...awaiting].find(i => i && !keep(i));
      if (!ended) return;
      this.save({ invites: invites.filter(keep), awaiting: awaiting.filter(keep),
        ...(closed ? { active: null, pending: undefined } : {}),
        pendingLocalGalleryIds: this.prunedPendingPhotos([activityId]), notice: '主厨已结束这次聚餐，下次再约。' });
      return { op: 'close' as const, title: ended.title || '聚餐' };
    }
    if (op === 'stale') {
      if (active?.hostId === peer && active.activityId === activityId) this.save({ notice: stale });
      return;
    }
    const guest = active?.participants.find(p => p.peerId === peer);
    if (!active || active.hostId !== this.me || active.activityId !== activityId || !guest) {
      if (op === 'accept' && !this.state.pendingResults?.some(row =>
        row.result.activityId === activityId && row.peers.includes(peer))) {
        this.send(peer, { kind: 'dining', op: 'close', activityId });
      }
      return;
    }
    if (event.op === 'add_dish') {
      const menu = this.addedMenu(active, peer, event);
      if (menu) this.change(active, menu, true, event.silent);
      else if (guest.status === 'joined') this.send(peer, { kind: 'dining', op: 'stale', activityId });
      return;
    }
    if (event.op === 'action') {
      if (this.canAct(active, peer, event) && this.append(active, peer, event, event.actorName, event.silent || (event.actorRole === 'owner' && active.ownerJoined === true))) return;
      if (guest.status === 'joined') this.send(peer, { kind: 'dining', op: 'stale', activityId });
      return;
    }
    if (op === 'leave' ? guest.status !== 'joined' : guest.status !== 'invited') return;
    const status = op === 'accept' ? 'joined' : op === 'leave' || guest.previouslyJoined ? 'left' : 'declined';
    if (status === 'declined') this.send(peer, { kind: 'dining', op: 'close', activityId });
    this.change(active, {
      participants: active.participants.map(p => p === guest ? participation(p, status, active.revision + 1) : p),
    });
  }
}
