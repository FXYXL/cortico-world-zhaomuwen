import { randomUUID } from 'node:crypto';
import { localDate } from '../time.ts';
import type { WeatherSnapshot } from '../weather.ts';
import type {
  CalendarNeighborhoodMealItem, CalendarNeighborhoodPlanItem, CalendarNeighborhoodTripItem,
} from '../life/types.ts';
import { addDays } from '../life/schedule.ts';
import { NeighborhoodPlans } from './plans.ts';
import { NeighborhoodAutonomy, type ScheduleLinkage } from './autonomy.ts';
import {
  applyReceivedRecipeCard, diningCatalog, leaveOwnerMeal, outingCatalog, participantVisitedInInterval,
  participantsOverlapInActivity, previewRecipeCard,
  promoteNeighborhoodTripToMilestone, resolveLocalOutingPlace,
  saveNeighborhoodDishAsCustom, settleNeighborhoodMeal, settleNeighborhoodTrip,
} from './assets.ts';
import { buildNeighborhoodMemories } from './memories.ts';
import { actionDescription, diningLabel } from './activity-action.ts';
import { NeighborhoodStore } from './store.ts';
import { Pairing } from './pairing.ts';
import { Transport } from './transport.ts';
import { Mailbox } from './mail.ts';
import { NeighborhoodDining } from './dining.ts';
import { NeighborhoodOuting } from './outing.ts';
import { NeighborhoodFridge, type PantryBridge } from './fridge.ts';
import { activityFarewell, isFridgeEvent, type ActivityReceipt } from './protocol.ts';
import type { Farewell } from './activity-results.ts';
import { publicName } from './public-text.ts';
import { createFigureVocabLookup } from './figure-vocab.ts';
import { hasPrivateEvents, readVerifiedPetSpeech } from './speech.ts';
import { Visits, type VisitProvider } from './visits.ts';
import { LoungeCoordinator } from './lounge/coordinator.ts';
import { activityArchive, activityPhotos } from './lounge/archive.ts';
import { presentNames, singleLine, type SpeakerHost } from './lounge/speaker.ts';
import { LocalNotices } from './notices.ts';
import { DINING_PHASES, diningPhaseIndex, type ActivityBinding } from './shared-types.ts';
import type {
  Invitation, VisitInvite, VisitOpenLoungeMemberResult, VisitOpenLoungeResult,
  NeighborhoodMethods, NeighborhoodSnapshot, NeighborhoodStatus, NeighborhoodStreamFrame,
  NeighborPermissions, NeighborMailInput, LoungeRoomState, NeighborhoodImageInput, PublicMessage,
  SharedPlanRebookCandidate, SharedPlanRebookDraft,
} from './shared-types.ts';

export interface PanelSocket {
  send(data: string): unknown;
  close?(code?: number, reason?: string): void;
  on?(type: 'close', fn: () => void): void;
  onClose?(fn: () => void): void;
  addEventListener?(type: 'close', fn: () => void): void;
}

export class NeighborhoodRuntime {
  readonly pairing: Pairing;
  readonly transport: Transport;
  readonly lounge: LoungeCoordinator;
  readonly visits: Visits;
  readonly notices: LocalNotices;
  readonly mailbox: Mailbox;
  readonly fridge: NeighborhoodFridge;
  readonly dining: NeighborhoodDining;
  readonly outing: NeighborhoodOuting;
  readonly plans: NeighborhoodPlans;
  readonly autonomy: NeighborhoodAutonomy;
  readonly dataDir: string;
  readonly timezone?: () => string;
  private host: SpeakerHost;
  private weather?: () => Partial<WeatherSnapshot> | null;
  private diningEnabled?: () => boolean;
  private singleActivityConflict?: (kind: 'dining' | 'outing') => string | undefined;
  privateTurn = false;
  socialTurn = false;
  socialEventTurn = false;
  lastPanelActivity = 0;
  private visitSpeech?: { cursor: number; explicit: boolean };
  private visitAutoChatCount = new Map<string, number>();
  private originalRequests = new Map<string, { peer: string; id: string; done(hash?: string): void }>();
  private shareQueue: Promise<unknown> = Promise.resolve();
  private activityRequests = new Map<string, { peer: string; done(result?: ActivityReceipt, revision?: number): void }>();
  private activityStepAt = new Map<string, number>();
  private static readonly loungeCacheTtl = 30 * 60_000;
  private openLoungeCache = new Map<string, { key: string; result: VisitOpenLoungeResult; at: number }>();
  private sockets = new Set<PanelSocket>();

  constructor(options: {
    privateDir: string; sharedDir: string; displayName: string; host: SpeakerHost;
    visitProvider?: VisitProvider;
    pantry?: PantryBridge;
    timezone?(): string;
    weather?(): Partial<WeatherSnapshot> | null;
    diningEnabled?(): boolean;
    diningCookPace?(): 'light' | 'guided';
    outingEnabled?(): boolean;
    lifeEngineEnabled?(): boolean;
    ownerAliases?(): string[];
    singleActivityConflict?(kind: 'dining' | 'outing'): string | undefined;
    getScheduleLinkage?(): ScheduleLinkage;
    quiet?(): boolean;
    sleeping?(): boolean;
    lastUser?(): number | null;
    busy?(): boolean;
    busyReason?(auto: boolean): string | undefined;
    onMessage?(room: LoungeRoomState): void;
    onActivityEnded?(binding: ActivityBinding): void;
    sceneHeader?(room: LoungeRoomState): string | undefined;
    hostDataDir?: string;
    petSayScripts?(): string[];
    error(error: unknown): void;
  }) {
    this.dataDir = options.privateDir;
    this.host = options.host;
    this.timezone = options.timezone;
    this.weather = options.weather;
    this.diningEnabled = options.diningEnabled;
    this.singleActivityConflict = options.singleActivityConflict;
    const store = new NeighborhoodStore(options.privateDir, options.sharedDir, options.displayName);
    this.pairing = new Pairing(store);
    const change = () => this.update();
    const busyReason = (auto: boolean) => {
      if (this.privateTurn) return '正在处理私聊';
      if (this.socialTurn) return '正在处理邻里动态';
      if (!options.busyReason) return options.busy?.() ? '忙碌中' : undefined;
      const reason = options.busyReason(auto);
      if (!reason) return;
      try {
        return publicName(reason, 24);
      } catch {
        return '忙碌中';
      }
    };
    this.transport = new Transport(this.pairing, {
      change, error: options.error,
      activityUpdate: (kind, peer, chat, addedDishName) => this.activityUpdate(kind, peer, chat, false, addedDishName),
      activityPhotos: binding => activityPhotos(store.local, binding, [...this.lounge.rooms.values()]
        .find(room => room.binding?.kind === binding.kind && room.binding.activityId === binding.activityId)).map(photo => {
          const source = photo.authorId === store.identity.peerId && this.media.source(photo.mediaId);
          return source ? { ...photo, sourceGalleryId: source.galleryId } : photo;
        }),
      closeActivity: binding => {
        this.activityStepAt.delete(`${binding.kind}:${binding.activityId}`);
        this.lounge.closeActivityRoom(binding);
        this.closeLinkedPlan(binding.activityId);
        // 客方先在本次收件流程中排入收尾通知，再补推暂缓的日程。
        queueMicrotask(() => options.onActivityEnded?.(binding));
      },
      onPeerIdle: () => this.lounge.pokeBusyWaiters(),
      loungeChanged: () => this.syncActivities(),
      coVisitChanged: peer => this.visits.onCoVisitChanged(peer),
      coVisitFrame: (peer, frame, at) => this.visits.receiveCoVisitFrame(peer, frame, at),
      peerOffline: peer => this.visits.onPeerOffline(peer),
      tickLounge: now => {
        this.lounge.tick(now);
        if (!this.lounge.isPaused && !options.sleeping?.()) this.autonomy.tickActivities(now);
        if (!this.lounge.isPaused) {
          for (const plan of this.plans.evaluateDue(now, this.timezone?.())) {
            this.autonomy.planDue(plan);
          }
        }
        this.autonomy.flush(now);
      },
      paused: () => this.lounge.isPaused,
      onPeerOnline: peer => {
        if (this.lounge.isPaused) return;
        this.plans.onPeerOnline(peer);
        this.dining.onPeerOnline(peer);
        this.outing.onPeerOnline(peer);
        this.syncActivities();
        this.lounge.onPeerOnline(peer);
      },
      visitIds: peer => this.visits.ids(peer),
      renew: (peer, ids) => this.visits.renew(peer, ids),
      emote: (peer, gesture, id, at) => {
        if (this.visits.receiveEmote(peer, gesture, id, at)) this.autonomy.visit(peer, gesture.visitId, gesture.kind, gesture.note);
      },
      tickVisits: now => this.visits.tick(now),
      tickFridge: now => {
        if (!this.lounge.isPaused) this.fridge.tick(now);
      },
      busyReason: () => this.lounge.isPaused ? '邻里已暂停' : busyReason(false),
      receive: (peer, event) => {
        if (event.kind === 'unbind') this.remove(peer, false);
        else if (event.kind === 'profile') {
          this.pairing.rename(peer, event.displayName);
          this.rename(peer, event.displayName);
          change();
        }
        else if (event.kind === 'original_request') {
          let digest: string | undefined;
          try { digest = this.media.provide(peer, event.mediaId, event.requestId); }
          catch { digest = undefined; }
          this.transport.send(peer, { kind: 'original_response', requestId: event.requestId, mediaId: event.mediaId, digest });
        }
        else if (event.kind === 'original_response') {
          const pending = this.originalRequests.get(event.requestId);
          if (pending?.peer === peer && pending.id === event.mediaId) pending.done(event.digest);
        }
        else if (event.kind === 'activity_control') {
          const { activity: kind, activityId, op, text, requestId } = event;
          let revision: number | undefined;
          try {
            const session = this[kind].active;
            if (!session || session.activityId !== activityId || !this.dining.allowed(peer)
              || !session.participants.some(p => p.peerId === peer && p.status === 'joined')
              || !this.pairing.get(peer).wake || this.pairing.get(peer).muted) throw new Error('无权请求主持人推进。');
            revision = this.hostControl(kind, activityId, op, text).revision;
          } catch { revision = undefined; }
          this.transport.send(peer, { kind: 'activity_receipt', requestId, revision, result: revision ? 'recorded' : 'rejected' });
        }
        else if (event.kind === 'activity_receipt') {
          const request = this.activityRequests.get(event.requestId);
          if (request?.peer === peer) request.done(event.result, event.revision);
        }
        else if (event.kind === 'plan') {
          const plan = this.plans.receive(peer, event);
          if (plan) this.autonomy.planEvent(peer, plan, event);
        }
        else if (event.kind === 'dining' || event.kind === 'outing') {
          const before = this[event.kind].active;
          const received = event.kind === 'dining' ? this.dining.receive(peer, event) : this.outing.receive(peer, event);
          if (event.kind === 'dining') {
            if (event.op === 'permission' && !event.enabled) this.outing.revoke(peer);
          }
          if (event.op === 'accept' || event.op === 'leave' || event.op === 'permission') {
            this.syncActivities(event.op === 'accept' && event.lounge
              ? { kind: event.kind, activityId: event.activityId, peer } : undefined);
          }
          const active = this[event.kind].active;
          if (received === true && event.op === 'invite') this.autonomy.invite(peer, event.kind, event.invite.activityId);
          if (typeof received === 'object') {
            if (received.op === 'result') this.autonomy.activityFinished(peer, event.kind, received.result);
            else if (received.op === 'farewell') this.autonomy.activityFarewell(peer, event.kind, received.result);
            else this.autonomy.activityClosed(peer, event.kind, received.title);
          }
          if (active && active !== before && ['state', 'accept', 'action', 'add_dish', 'decline'].includes(event.op)) {
            const ownerAction = event.op === 'action' && event.actorRole === 'owner' && active.ownerJoined === true;
            const roomReady = !!this.lounge.activityRoom({ kind: event.kind, activityId: active.activityId });
            const me = this.pairing.store.identity.peerId;
            const hostActionOnly = event.op === 'state' && !!before && before.activityId === active.activityId
              && before.stage === active.stage
              && ('cookStep' in before ? before.cookStep : undefined) === ('cookStep' in active ? active.cookStep : undefined)
              && ('visited' in before ? before.visited.length : 0) === ('visited' in active ? active.visited.length : 0)
              && before.participants.filter(p => p.status === 'joined').length === active.participants.filter(p => p.status === 'joined').length
              && ('dishes' in before ? before.dishes.length : 0) === ('dishes' in active ? active.dishes.length : 0)
              && active.actions.at(-1)?.revision === active.revision;
            const lastAction = hostActionOnly ? active.actions.at(-1) : undefined;
            // 活动客厅已就绪时，双向非点名本机的常规动作（含客机 action 与主持方广播的纯动作 state）已同步到现场动态，不再额外入事件队列避免撞锁。
            const liveRoomAction = roomReady && (
              (event.op === 'action' && (event.chat === true || event.targetPeerId !== me))
              || (hostActionOnly && lastAction !== undefined && lastAction.actorRole !== 'owner' && lastAction.targetPeerId !== me)
            );
            if (ownerAction) this.announceOwner(event.kind, active.activityId);
            else if (!('silent' in event && event.silent) && !liveRoomAction
              && !(event.op === 'state' && !before?.ownerJoined && active.ownerJoined && before)) {
              this.autonomy.progress(peer, active, before);
            }
          }
          if (event.op === 'action' || event.op === 'add_dish' || event.op === 'add_moment') {
            const isActionOrDish = event.op === 'action' || event.op === 'add_dish';
            const result = !active || active === before ? 'rejected'
              : event.op === 'add_moment' || (event.op === 'action' && event.actorRole === 'owner') ? 'recorded'
              : event.silent
                ? (isActionOrDish ? this.activityUpdate(event.kind, peer, false, false,
                  event.op === 'add_dish' ? event.dish.name : undefined) : 'recorded')
              : event.op === 'add_dish' || typeof event.chat === 'boolean'
                ? this.activityUpdate(event.kind, peer, event.chat === true, event.manualConfirm,
                  event.op === 'add_dish' ? event.dish.name : undefined) : 'recorded';
            if (event.requestId) {
              try { this.transport.send(peer, { kind: 'activity_receipt', requestId: event.requestId, result, revision: active?.revision }); }
              catch (error) { this.transport.hooks.error(error); }
            }
          }
        }
        else if (isFridgeEvent(event)) {
          const meal = this.fridge.receive(peer, event);
          if (meal) this.autonomy.meal(meal);
        }
        else if (event.kind === 'mail.deliver' || event.kind === 'mail.receipt') {
          const mail = this.mailbox.receive(peer, event);
          if (mail) this.autonomy.mail(mail);
        } else if (event.kind === 'visit') {
          const op = this.visits.receive(peer, event);
          if (op) this.autonomy.visit(peer, event.visitId, op);
        }
        else this.lounge.receive(peer, event);
      },
    });
    const figureVocab = options.hostDataDir ? createFigureVocabLookup(options.hostDataDir) : undefined;
    this.lounge = new LoungeCoordinator(this.transport, options.host, {
      busyReason: auto => this.notices?.pending ? '正在回应主人' : busyReason(auto),
      change: () => {
        if (this.autonomy && !this.speaker.busy) this.autonomy.flush();
        change();
      },
      error: options.error,
      activity: binding => this.activity(binding),
      onMessage: options.onMessage,
      onClose: id => this.closeLinkedPlan(id),
      sceneHeader: room => this.sceneHeader(room) ?? options.sceneHeader?.(room),
      petSayScripts: options.petSayScripts,
      figureVocab,
    });
    this.visits = new Visits(this.transport, () => this.lounge.isPaused, {
      room: id => options.visitProvider ? options.visitProvider.room(id) : (id === 'main' || !id ? { id: 'main', name: '温馨主卧' } : undefined),
      card: share => options.visitProvider ? options.visitProvider.card(share) : { displayName: this.pairing.store.identity.displayName, preset: 'cat' },
      visitDurationMin: () => this.speaker.budget.getConfig().autonomy.visitDurationMin,
      isQuiet: () => options.quiet?.() === true,
      isSleeping: () => options.sleeping?.() === true,
      onTea: (peer, id) => this.autonomy.tea(peer, id),
      onVisitReminder: (peer, info) => this.autonomy.visitReminder(peer, info),
      onGuestFarewellNote: (peer, info) => options.visitProvider?.onGuestFarewellNote?.(peer, info),
      onVisitLeave: (peer, info) => {
        this.visitAutoChatCount.delete(info.visitId);
        this.autonomy.visitLeave(peer, info);
      },
    });
    this.mailbox = new Mailbox(this.transport, () => this.lounge.isPaused);
    this.fridge = new NeighborhoodFridge(this.transport, () => this.lounge.isPaused, options.pantry);
    // 构造活动服务时可能立即恢复未完成的归档。
    this.plans = new NeighborhoodPlans(
      this.transport,
      () => this.lounge.isPaused,
      options.timezone ? () => localDate(new Date().toISOString(), options.timezone!()) : undefined,
      peer => this.dining ? this.dining.allowed(peer) : this.pairing.get(peer).sharedActivities === true,
    );
    this.dining = new NeighborhoodDining(this.transport, () => this.lounge.isPaused, {
      leaveMeal: (result, dishName) => {
        if (!options.pantry?.enabled()) return false;
        return leaveOwnerMeal(this.dataDir, result, dishName);
      },
      onArchive: result => settleNeighborhoodMeal(this.dataDir, result, {
        tz: this.timezone?.(),
        diningEnabled: options.diningEnabled?.() ?? false,
        lifeEngineEnabled: options.lifeEngineEnabled?.() ?? false,
      }),
      saveCustomDish: (result, dishName) => {
        if (!options.diningEnabled?.()) throw new Error('请先开启本机朝暮小灶再保存私房菜。');
        return saveNeighborhoodDishAsCustom(this.dataDir, result, dishName);
      },
      hasConflict: () => options.singleActivityConflict?.('dining'),
      onFinished: result => this.closeLinkedPlan(result.activityId, true),
      cookPace: options.diningCookPace,
      ownerAliases: options.ownerAliases,
    });
    this.outing = new NeighborhoodOuting(this.transport, () => this.lounge.isPaused, peer => this.dining.allowed(peer),
      undefined,
      id => resolveLocalOutingPlace(this.dataDir, id, this.speaker.budget.getConfig().allowNearbyOutingPlaces), {
        onArchive: (result, localPlaceId) => settleNeighborhoodTrip(this.dataDir, result, this.pairing.store.identity.peerId, {
          localPlaceId,
          tz: this.timezone?.(),
          outingEnabled: options.outingEnabled?.() ?? false,
          lifeEngineEnabled: options.lifeEngineEnabled?.() ?? false,
        }),
        promoteMilestone: (entry, opts) => promoteNeighborhoodTripToMilestone(this.dataDir, entry, {
          ...opts,
          tz: this.timezone?.(),
        }),
        hasConflict: () => options.singleActivityConflict?.('outing'),
        onFinished: result => this.closeLinkedPlan(result.activityId, true),
        ownerAliases: options.ownerAliases,
      });
    this.autonomy = new NeighborhoodAutonomy(this, options.host, () => !!busyReason(false),
      options.quiet, options.lastUser, options.getScheduleLinkage, options.sleeping);
    this.notices = new LocalNotices(this, options.host, () => busyReason(false));
    this.syncActivities();
    this.pairing.onActivitiesChange = peer => {
      this.dining.permissions(peer);
      if (!this.dining.allowed(peer)) this.outing.revoke(peer);
      this.syncActivities();
    };
    this.pairing.onFridgeChange = peer => this.fridge.permissions(peer);
  }

  private rename(peer: string, displayName: string) {
    this.visits.rename(peer, displayName);
    this.dining.rename(peer, displayName);
    this.outing.rename(peer, displayName);
    this.lounge.rename(peer, displayName);
  }

  private activity({ kind, activityId }: ActivityBinding) {
    const s = this[kind].active;
    if (!s || s.activityId !== activityId) return;
    const action = s.actions.findLast(a => a.revision === s.revision);
    return {
      hostId: 'hostId' in s ? s.hostId : s.leaderId,
      revision: s.revision,
      actor: action?.peerId, targetPeerId: action?.targetPeerId,
      peerIds: s.participants.filter(p => p.status === 'joined').map(p => p.peerId),
    };
  }

  private syncActivities(accepted?: ActivityBinding & { peer: string }) {
    const me = this.pairing.store.identity.peerId;
    for (const room of this.lounge.rooms.values()) {
      if (!room.binding) continue;
      const s = this.activity(room.binding);
      if (s?.hostId !== room.hostId || !s.peerIds.includes(me)
        || (room.hostId !== me && this.transport.peerStatus(room.hostId).lounge === false)) {
        this.lounge.closeActivityRoom(room.binding);
      }
    }
    for (const kind of ['dining', 'outing'] as const) {
      const active = this[kind].active;
      if (!active) continue;
      const binding = { kind, activityId: active.activityId };
      const s = this.activity(binding);
      if (s?.hostId === me) this.lounge.syncActivityRoom(binding, s.peerIds,
        accepted?.kind === kind && accepted.activityId === active.activityId ? accepted.peer : undefined);
    }
  }

  private sceneHeader(room: LoungeRoomState) {
    if (!room.binding) {
      const publicRooms = [...this.lounge.rooms.values()].filter(r => !r.binding && !r.joiningSince);
      const custom = room.customName ? singleLine(room.customName) : '';
      const label = custom || (publicRooms.length > 1 ? `朝暮客厅 #${room.roomId.slice(0, 5)}` : '朝暮客厅');
      return singleLine(`【${label} · 在场：${presentNames(room, this.pairing.store.identity.peerId)} · ${new Date().toTimeString().slice(0, 5)}】`);
    }
    const { kind, activityId } = room.binding;
    const suffix = '· 在场：' + presentNames(room, this.pairing.store.identity.peerId) + (this[kind].active?.ownerJoined === true ? '、主人' : '') + ' · ' + new Date().toTimeString().slice(0, 5) + '】';
    if (kind === 'dining') {
      const s = this.dining.active;
      if (s?.activityId !== activityId) return;
      const menu = s.dishes.map(d => d.name).join('、') || '待选菜';
      return singleLine('【' + diningLabel(s, '共同下厨') + ' · ' + s.title + '（阶段：' + DINING_PHASES[diningPhaseIndex(s)].label + ' · 菜品：' + menu + '）' + suffix);
    }
    const s = this.outing.active;
    if (s?.activityId !== activityId) return;
    const gifts = s.keepsakes.map(k => k.name).join('、');
    return singleLine('【共同漫游 · ' + s.title + ' · ' + s.place.name + '（当前：' + (s.visited.at(-1)?.spotName || '待出发')
      + (gifts ? ' · 共同拾物：' + gifts : '') + '）' + suffix);
  }

  private announceOwner(kind: ActivityBinding['kind'], activityId: string, text?: string) {
    const s = this[kind].active;
    if (!s?.ownerJoined || s.activityId !== activityId) return;
    const action = s.actions.findLast(a => a.revision === s.revision && a.actorRole === 'owner');
    const message = text || (action && actionDescription(s, action));
    const room = this.lounge.activityRoom({ kind, activityId });
    if (message && room) {
      const target = !text && action?.targetPeerId;
      const mentions = target && target !== 'all' && target !== 'owner' && room.members.some(m => m.peerId === target)
        ? [target] : undefined;
      this.lounge.sendOwner(room.roomId, message, undefined, undefined, undefined, mentions);
    }
    else if (message) this.autonomy.nudge(kind, activityId, message);
  }

  private hostControl(kind: ActivityBinding['kind'], activityId: string, op: string, text?: string) {
    const s = this[kind].active;
    if (!s || s.activityId !== activityId || this.lounge.isPaused
      || ('hostId' in s ? s.hostId : s.leaderId) !== this.pairing.store.identity.peerId) throw new Error('活动已结束或主持人已变化。');
    if (op === 'owner_join') {
      const joined = this[kind].joinOwner(activityId);
      this.announceOwner(kind, activityId, (kind === 'dining' ? '主人入席啦！' : '主人加入同游队伍啦！') + (text || ''));
      return joined;
    }
    this.autonomy.nudge(kind, activityId, op === 'ask_finish'
      ? kind === 'dining' ? '主厨，大家吃得差不多啦，请收桌写食记。' : '队长，准备返程吧，请写下这趟手账。'
      : kind === 'dining' ? '主厨，请看看火候，合适时推进下一步。' : '队长，请看看大家的投票，合适时带队继续走。');
    return s;
  }

  private panelActivity(kind: ActivityBinding['kind'], op: string, input: Record<string, unknown>) {
    const s = this[kind].active;
    if (!s || s.activityId !== input.activityId || this.lounge.isPaused) throw new Error('当前没有匹配的活动。');
    const { activityId } = s;
    const host = 'hostId' in s ? s.hostId : s.leaderId;
    const local = host === this.pairing.store.identity.peerId;
    const online = this.transport.peerStatus(host).online;
    if (!local && !online && op !== 'action') throw new Error('主持人暂时离线。');
    const requestId = local || !online ? undefined : randomUUID();
    let revision: number | undefined;
    if (op === 'action') {
      const result = kind === 'dining'
        ? this.dining.action(input as NeighborhoodMethods['neighborhood_dining_action'][0], undefined, requestId)
        : this.outing.action(input as NeighborhoodMethods['neighborhood_outing_action'][0], undefined, requestId);
      if (!requestId) {
        if (local && input.actorRole === 'owner') this.announceOwner(kind, activityId);
        return result;
      }
    } else {
      const text = input.text ? publicName(input.text, 240) : undefined;
      if (local) {
        const session = this.hostControl(kind, activityId, op, text);
        return op === 'owner_join' ? session : { ok: true };
      }
      this.transport.send(host, { kind: 'activity_control', activity: kind, activityId,
        op: op as 'owner_join' | 'pulse' | 'ask_finish', text, requestId: requestId! });
    }
    return this.waitForActivity(host, requestId!, value => { revision = value; }).then(result => {
      if (!result || result === 'rejected' || !revision) throw new Error('尚未得到主持人确认，请核对活动状态。');
      if (op === 'owner_join') {
        const joined = this[kind].active;
        if (joined?.activityId !== activityId || !joined.ownerJoined) throw new Error('活动已结束。');
        return structuredClone(joined);
      }
      return op === 'action' ? { ok: true, revision } : { ok: true };
    });
  }

  waitForActivity(peer: string, requestId: string, confirmed?: (revision?: number) => void) {
    return new Promise<ActivityReceipt | undefined>(resolve => {
      const done = (result?: ActivityReceipt, revision?: number) => {
        confirmed?.(revision);
        clearTimeout(timer);
        this.activityRequests.delete(requestId);
        resolve(result);
      };
      const timer = setTimeout(done, 5000);
      this.activityRequests.set(requestId, { peer, done });
    });
  }

  /** AI 工具推进共厨/同游阶段或收尾前的节拍护栏（不影响主人在面板手动点按钮）。 */
  checkAiActivityPace(kind: 'dining' | 'outing', activityId: string, phaseLabel: string) {
    const paceSec = this.speaker.budget.getConfig().autonomy.activityStepPaceSec;
    if (!paceSec || paceSec <= 0) return;
    const key = `${kind}:${activityId}`;
    const last = this.activityStepAt.get(key);
    if (last === undefined) return;
    const elapsedMs = Date.now() - last;
    const minMs = paceSec * 1000;
    if (elapsedMs < minMs) {
      const remain = Math.max(1, Math.ceil((minMs - elapsedMs) / 1000));
      if (kind === 'dining') {
        throw new Error(`刚进入「${phaseLabel}」还不到 ${paceSec} 秒（还差 ${remain} 秒），别急着一口气推完或收桌！可以先用 say 在现场跟大家说句话，并先 end_turn 等伙伴回应、搭把手后再继续。`);
      }
      throw new Error(`刚到「${phaseLabel}」还不到 ${paceSec} 秒（还差 ${remain} 秒），别光速赶路或返程！可以先用 say 在现场和大家聊两句、记录瞬间或等伙伴投票互动，先 end_turn 等回应后再继续。`);
    }
  }

  markAiActivityStep(kind: 'dining' | 'outing', activityId: string) {
    this.activityStepAt.set(`${kind}:${activityId}`, Date.now());
  }

  finishActivity(binding: ActivityBinding, say: string | undefined, finish: (speech?: Farewell) => void) {
    const room = this.lounge.activityRoom(binding);
    const capture = !say && room && !this.privateTurn ? this.speaker.activitySpeech(room) : undefined;
    const text = say || capture?.text;
    if (text) return this.lounge.farewell(binding, text, finish);
    const audience = room?.members.map(p => p.peerId) ?? [];
    finish();
    capture?.afterClose(value => {
      try { this.sendFarewell(binding, audience, value); }
      catch (error) { this.transport.hooks.error(error); }
    });
    return 'sent';
  }

  private sendFarewell({ kind, activityId }: ActivityBinding, audience: string[], value: string) {
    if (this.lounge.isPaused || this.privateTurn) return;
    const me = this.pairing.store.identity.peerId;
    const farewell = activityFarewell(value);
    if (!this[kind].addFarewell(me, activityId, farewell)) return;
    for (const peer of audience) {
      if (peer === me || !this.transport.peerStatus(peer).activityFarewellCap) continue;
      const permissions = this.pairing.get(peer);
      if (!permissions.lounge || permissions.muted || !this.dining.allowed(peer)) continue;
      try { this.transport.send(peer, { kind, op: 'farewell', activityId, farewell }); }
      catch (error) { this.transport.hooks.error(error); }
    }
  }

  prepareActivitySpeech(kind: 'dining' | 'outing', activityId: string, value: unknown) {
    const room = [...this.lounge.rooms.values()].find(
      r => r.binding?.kind === kind && r.binding.activityId === activityId && !r.joiningSince,
    );
    const text = this.lounge.validateSpeech(value, room);
    return { room, text };
  }

  async sayInActivity(kind: 'dining' | 'outing', activityId: string, value: string, review = false) {
    const { room, text } = this.prepareActivitySpeech(kind, activityId, value);
    if (!room) return 'no_room';
    try {
      if (this.speaker.activeRoomId === room.roomId) {
        this.speaker.stage(room.roomId, undefined, text);
        return 'staged';
      }
      const result = await this.lounge.sendCompanion(room.roomId, text, review);
      return 'pending' in result && result.pending ? 'review_required' : 'sent';
    } catch (error) {
      if (error instanceof Error && /正忙|本轮已结束|房主暂时无法处理/.test(error.message)) return 'busy';
      throw error;
    }
  }

  activityUpdate(kind: 'dining' | 'outing', peer: string, chat: boolean, manual = false, addedDishName?: string) {
    const s = this[kind].active;
    if (!s) return 'recorded' as const;
    const action = s.actions.findLast(x => x.revision === s.revision && x.peerId === peer);
    let text: string;
    if (action) {
      // 有明确动作时仅播报干净精炼的动作本身，避免每条都重复刷满菜名/前缀。
      text = actionDescription(s, action);
    } else if ('hostId' in s) {
      const added = addedDishName && s.dishes.find(d => d.name === addedDishName);
      const phase = DINING_PHASES[diningPhaseIndex(s)].label;
      if (added) {
        text = `${added.addedByName || '伙伴'}加了一道「${added.name}」`;
      } else {
        text = s.stage === 'preparing'
          ? `准备开灶 · ${s.dishes.map(d => d.name).join('、')}`
          : `进入「${phase}」阶段`;
      }
    } else {
      const spot = s.visited.at(-1)?.spotName;
      text = spot ? `抵达「${spot}」` : `同游集合 · ${s.place.name}`;
    }
    try { return this.lounge.activityUpdate({ kind, activityId: s.activityId }, peer, text, chat, manual); }
    catch (error) {
      this.transport.hooks.error(error);
      return 'recorded' as const;
    }
  }

  diningCatalog() { return diningCatalog(this.dataDir, this.timezone?.()); }
  outingCatalog() { return outingCatalog(this.dataDir, Boolean(this.speaker.budget.getConfig().allowNearbyOutingPlaces)); }

  private closeLinkedPlan(activityId: string, finished = false) {
    for (const plan of this.plans.list()) {
      if (plan.status !== 'active' || plan.linkedActivityId !== activityId || plan.proposerId !== this.pairing.store.identity.peerId) continue;
      if (finished) this.plans.markStatus(plan.planId, 'completed', activityId);
      else this.plans.cancel(plan.planId);
    }
  }

  /** 按已敲定共同约定一键开局：仅邀已答应的伙伴并绑定 linkedActivityId。 */
  startPlan(planId: string, ownerJoined = true): NeighborhoodMethods['neighborhood_plan_start'][1] {
    if (this.lounge.isPaused || this.transport.conflict) throw new Error('邻里已暂停或身份冲突。');
    const me = this.pairing.store.identity.peerId;
    const plan = this.plans.list().find(p => p.planId === planId);
    if (!plan) throw new Error('找不到这条共同约定。');
    if (plan.proposerId !== me) throw new Error('只有约定发起人可以按约开局。');
    if (plan.status !== 'proposed' && plan.status !== 'confirmed') {
      throw new Error('该约定当前状态无法重复开局。');
    }
    const acceptedIds = plan.members.filter(m => m.peerId !== me && m.status === 'accepted').map(m => m.peerId);
    if (!acceptedIds.length) throw new Error('请等至少一位伙伴答应赴约后再按约开局。');

    if (acceptedIds.some(id => !this.plans.allowed(id, plan.kind))) throw new Error('当前权限不允许按约开局。');
    if (plan.kind === 'dining') {
      const cat = this.diningCatalog();
      const picks = (cat.seasonalDishes.length ? cat.seasonalDishes : cat.dishes).slice(0, 2)
        .map(d => ({ name: d.name, ...(d.flavor ? { flavor: d.flavor } : {}) }));
      const session = this.dining.create({ ownerJoined, peerIds: acceptedIds, title: plan.title, dishes: picks });
      this.plans.markStatus(plan.planId, 'active', session.activityId);
      return { ok: true, activityId: session.activityId };
    }
    if (plan.kind === 'outing') {
      const places = this.outingCatalog().places;
      const needle = `${plan.title} ${plan.detail ?? ''}`;
      const matched = places.find(p => needle.includes(p.name)) ?? places[0];
      const session = this.outing.create({ ownerJoined, peerIds: acceptedIds, place: matched, title: plan.title });
      this.plans.markStatus(plan.planId, 'active', session.activityId);
      return { ok: true, activityId: session.activityId };
    }
    if (plan.kind === 'lounge') {
      const room = this.lounge.create(acceptedIds, true);
      this.plans.markStatus(plan.planId, 'active', room.roomId);
      return { ok: true, roomId: room.roomId };
    }
    const capacity = this.visits.availableSeats();
    if (!capacity) throw new Error('主房客座已满，请先腾出客座。');
    const results: VisitInvite[] = [];
    let failure: unknown;
    for (const peer of acceptedIds) {
      if (results.length === capacity) break;
      try { results.push(this.visits.invite(peer)); }
      catch (error) { failure = error; }
    }
    if (!results.length) throw failure;
    const activityId = results[0].visitId;
    this.plans.markStatus(plan.planId, 'active', activityId);
    this.visits.trackPlan(results, attended => this.closeLinkedPlan(activityId, attended));
    return { ok: true, activityId, results };
  }

  /** 房主将同一房间内已选中的有效串门访客一键邀请进公共客厅，严格逐人校验并幂等返回真实结果。 */
  openLoungeFromVisit(input: { hostRoomId?: unknown; visitIds?: unknown; requestId?: unknown }): VisitOpenLoungeResult {
    if (this.lounge.isPaused || this.transport.conflict) {
      throw new Error('邻里已暂停或身份冲突，暂时无法邀请进入公共客厅。');
    }
    const hostRoomId = typeof input.hostRoomId === 'string' ? input.hostRoomId.trim() : '';
    if (!hostRoomId) {
      throw new Error('未找到当前串门所在的小房间。');
    }
    if (!Array.isArray(input.visitIds)) throw new Error('请选择要一起进客厅的同屋访客。');
    const uniqueVisitIds = [...new Set(input.visitIds.flatMap(id => typeof id === 'string' && id.trim() ? [id.trim()] : []))];
    if (!uniqueVisitIds.length) throw new Error('请至少选择一位同屋访客。');
    if (uniqueVisitIds.length > 31) throw new Error('公共客厅单次最多邀请 31 位伙伴。');

    const now = Date.now();
    const key = JSON.stringify([hostRoomId, [...uniqueVisitIds].sort()]);
    const reqId = typeof input.requestId === 'string' && input.requestId.trim() ? input.requestId.trim().slice(0, 80) : undefined;
    if (reqId) {
      const cached = this.openLoungeCache.get(reqId);
      if (cached && now - cached.at >= NeighborhoodRuntime.loungeCacheTtl) this.openLoungeCache.delete(reqId);
      else if (cached) {
        if (cached.key !== key) throw new Error('客厅邀请请求编号冲突');
        if (!cached.result.loungeRoomId) return structuredClone(cached.result);
        const existingRoom = this.lounge.rooms.get(cached.result.loungeRoomId);
        if (existingRoom) {
          const refreshed: VisitOpenLoungeResult = {
            loungeRoomId: existingRoom.roomId,
            reused: true,
            results: cached.result.results.map(item => {
              const invite = existingRoom.inviteStates?.find(s => s.visitId === item.visitId);
              if (invite) return { ...item, state: invite.state === 'revoked' ? 'denied' : invite.state, reason: invite.reason };
              return { ...item };
            }),
          };
          return refreshed;
        }
        return { ...structuredClone(cached.result), loungeRoomId: '', reused: true, closed: true };
      }
    }
    if (!this.visits.hasRoom(hostRoomId)) throw new Error('未找到当前串门所在的小房间。');

    const results: VisitOpenLoungeMemberResult[] = [];
    const eligible: Array<{ visitId: string; peerId: string; displayName: string; index: number }> = [];
    const seenPeers = new Set<string>();

    for (const visitId of uniqueVisitIds) {
      const guest = this.visits.getGuest(visitId);
      if (!guest) {
        results.push({ visitId, state: 'expired', reason: '访客已离开或串门已失效' });
        continue;
      }
      if (guest.hostRoomId !== hostRoomId) {
        results.push({ visitId, peerId: guest.peerId, displayName: guest.displayName, state: 'failed', reason: '该访客不在当前房间' });
        continue;
      }
      if (guest.leaseUntil <= now) {
        results.push({ visitId, peerId: guest.peerId, displayName: guest.displayName, state: 'expired', reason: '串门租约已过期' });
        continue;
      }
      const status = this.transport.peerStatus(guest.peerId);
      if (guest.offline || !status.online) {
        results.push({ visitId, peerId: guest.peerId, displayName: guest.displayName, state: 'offline', reason: '伙伴当前离线' });
        continue;
      }
      let perm;
      try {
        perm = this.pairing.get(guest.peerId);
      } catch {
        results.push({ visitId, peerId: guest.peerId, displayName: guest.displayName, state: 'denied', reason: '尚未绑定或已解除绑定' });
        continue;
      }
      if (!perm.lounge || !perm.visit) {
        results.push({ visitId, peerId: guest.peerId, displayName: guest.displayName, state: 'denied', reason: '本机未开启公共客厅权限' });
        continue;
      }
      if (status.lounge === false) {
        results.push({ visitId, peerId: guest.peerId, displayName: guest.displayName, state: 'denied', reason: '对方未开启公共客厅权限' });
        continue;
      }
      if (perm.muted) {
        results.push({ visitId, peerId: guest.peerId, displayName: guest.displayName, state: 'denied', reason: '该伙伴已静音，跳过自动邀请' });
        continue;
      }
      if (seenPeers.has(guest.peerId)) {
        results.push({ visitId, peerId: guest.peerId, displayName: guest.displayName, state: 'failed', reason: '重复的伙伴邀请' });
        continue;
      }
      seenPeers.add(guest.peerId);
      const index = results.length;
      results.push({ visitId, peerId: guest.peerId, displayName: guest.displayName, state: 'invited' });
      eligible.push({ visitId, peerId: guest.peerId, displayName: guest.displayName, index });
    }

    const cacheOpenLounge = (id: string, entry: { key: string; result: VisitOpenLoungeResult }) => {
      const cutoff = now - NeighborhoodRuntime.loungeCacheTtl;
      for (const [k, v] of this.openLoungeCache) {
        if (v.at <= cutoff) this.openLoungeCache.delete(k);
      }
      if (this.openLoungeCache.size >= 64) {
        const oldest = this.openLoungeCache.keys().next().value;
        if (oldest) this.openLoungeCache.delete(oldest);
      }
      this.openLoungeCache.set(id, { ...entry, at: now });
    };
    if (!eligible.length) {
      const emptyResult: VisitOpenLoungeResult = { loungeRoomId: '', reused: false, results };
      if (reqId) cacheOpenLounge(reqId, { key, result: structuredClone(emptyResult) });
      return emptyResult;
    }

    const room = this.lounge.create([], false, true);
    const invitations = this.lounge.inviteScoped(room, eligible.map(({ index, ...member }) => member));
    for (const member of eligible) {
      const invite = invitations.find(s => s.visitId === member.visitId);
      if (invite?.state === 'failed') results[member.index] = { ...results[member.index], state: 'failed', reason: invite.reason };
    }

    if (!invitations.some(s => s.state === 'invited')) {
      this.lounge.leave(room.roomId);
      const failedResult: VisitOpenLoungeResult = { loungeRoomId: '', reused: false, results };
      if (reqId) cacheOpenLounge(reqId, { key, result: structuredClone(failedResult) });
      return failedResult;
    }

    const out: VisitOpenLoungeResult = { loungeRoomId: room.roomId, reused: false, results };
    if (reqId) cacheOpenLounge(reqId, { key, result: structuredClone(out) });
    this.update();
    return out;
  }

  /**
   * 纯本机只读从已结束的多宠食记或同游手账生成「再约一次」草稿。
   * 仅按稳定 peerId 核对共同参与证据与当前绑定/权限交集，绝不复制私人备注/私信/合影，也不落盘或发消息。
   */
  rebookPlanDraft(input: { kind?: unknown; activityId?: unknown }): SharedPlanRebookDraft {
    if (this.lounge.isPaused || this.transport.conflict) {
      throw new Error('邻里已暂停或身份冲突，请先恢复后再发起共同约定。');
    }
    const kind = input.kind === 'dining' || input.kind === 'outing' ? input.kind : null;
    const activityId = typeof input.activityId === 'string' ? input.activityId.trim() : '';
    if (!kind || !activityId) throw new Error('请指定要再约的历史食记或同游手账。');

    const me = this.pairing.store.identity.peerId;
    const historyPeers: Array<{ peerId: string; displayName: string }> = [];
    let rawTitle = '';
    let canonicalActivityId = activityId;

    if (kind === 'dining') {
      const meal = this.dining.list().find(m => m.activityId === activityId || m.publicResult.activityId === activityId);
      if (!meal) throw new Error('找不到这篇多宠聚餐食记，可能已在本机删除。');
      canonicalActivityId = meal.activityId;
      const res = meal.publicResult;
      const participated = (res.participants ?? []).filter(p => p.status === 'joined' || p.status === 'left');
      if (!participated.some(p => p.peerId === me)) throw new Error('当前实例缺少这篇食记的共同参与证据。');
      const seen = new Set<string>();
      for (const p of participated) {
        if (p.peerId === me || seen.has(p.peerId)) continue;
        if (!participantsOverlapInActivity(res.participants ?? [], me, p.peerId)) continue;
        seen.add(p.peerId);
        historyPeers.push({ peerId: p.peerId, displayName: p.displayName });
      }
      const cleanBase = res.title.replace(/^再约(?:聚餐|同游)\s*[·・:-]\s*/, '').trim();
      rawTitle = `再约聚餐 · ${cleanBase || res.title}`;
    } else {
      const trip = this.outing.list().find(t => t.activityId === activityId || t.publicResult.activityId === activityId);
      if (!trip) throw new Error('找不到这篇多宠同游手账，可能已在本机删除。');
      canonicalActivityId = trip.activityId;
      const res = trip.publicResult;
      const participated = (res.participants ?? []).filter(p => p.status === 'joined' || p.status === 'left');
      if (!participated.some(p => p.peerId === me)) throw new Error('当前实例缺少这篇手账的共同参与证据。');
      const mySpots = new Set(participantVisitedInInterval(res, me).map(s => s.spotName));
      const seen = new Set<string>();
      for (const p of participated) {
        if (p.peerId === me || seen.has(p.peerId)) continue;
        if (!participantsOverlapInActivity(res.participants ?? [], me, p.peerId)) continue;
        if (res.visited.length > 0 && mySpots.size > 0) {
          const peerSpots = participantVisitedInInterval(res, p.peerId).map(s => s.spotName);
          if (!peerSpots.some(spot => mySpots.has(spot))) continue;
        }
        seen.add(p.peerId);
        historyPeers.push({ peerId: p.peerId, displayName: p.displayName });
      }
      const cleanPlace = res.place.name.replace(/^再约(?:聚餐|同游)\s*[·・:-]\s*/, '').trim();
      rawTitle = `再约同游 · ${cleanPlace || res.place.name}`;
    }

    if (!historyPeers.length) throw new Error('这篇记录里没有其他可再约的共同参与伙伴。');

    const bindingsById = new Map(this.pairing.list().map(b => [b.peerId, b]));
    const candidates: SharedPlanRebookCandidate[] = historyPeers.slice(0, 31).map(hp => {
      const binding = bindingsById.get(hp.peerId);
      if (!binding) {
        return { peerId: hp.peerId, displayName: hp.displayName, eligible: false, reason: '已解除绑定' };
      }
      const perm = this.pairing.get(binding.peerId);
      if (perm.muted) {
        return { peerId: binding.peerId, displayName: binding.displayName, eligible: false, reason: '已静音' };
      }
      if (!perm.sharedActivities) {
        return { peerId: binding.peerId, displayName: binding.displayName, eligible: false, reason: '未开启共同活动权限' };
      }
      if (!this.dining.allowed(binding.peerId)) {
        return { peerId: binding.peerId, displayName: binding.displayName, eligible: false, reason: '对方未开启共同活动权限' };
      }
      return { peerId: binding.peerId, displayName: binding.displayName, eligible: true };
    });

    const eligiblePeerIds = candidates.filter(c => c.eligible).map(c => c.peerId);
    const today = this.timezone ? localDate(new Date().toISOString(), this.timezone()) : localDate(new Date().toISOString(), 'Asia/Shanghai');
    const suggestedDate = addDays(today, 1);
    const clipped = Array.from(rawTitle.replace(/\s+/g, ' ').trim()).slice(0, 60).join('');
    let safeTitle = kind === 'dining' ? '再约一次聚餐' : '再约一次同游';
    try {
      safeTitle = publicName(clipped, 60);
    } catch {
      // 历史标题包含非法字符或疑似凭据时，安全回退为通用标题。
    }

    return {
      sourceKind: kind,
      sourceActivityId: canonicalActivityId,
      kind,
      title: safeTitle,
      candidates,
      eligiblePeerIds,
      suggestedDate,
      suggestedStartHm: kind === 'dining' ? '18:30' : '14:00',
      suggestedEndHm: kind === 'dining' ? '20:00' : '16:00',
      ...(eligiblePeerIds.length === 0 ? {
        unavailableReason: '上次同行的伙伴目前均已解绑、静音或关闭了共同活动权限，无法直接再约；你仍可在共同约定页手动邀请其他伙伴。',
      } : {}),
    };
  }

  onlinePeers() {
    if (this.lounge.isPaused) return [];
    return this.pairing.list().filter(p => {
      const status = this.transport.peerStatus(p.peerId);
      return status.online && status.busyReason !== '邻里已暂停';
    });
  }

  mealPeers() {
    const shared = new Set(this.fridge.sharedPeers().map(p => p.peerId));
    return this.onlinePeers().filter(p => shared.has(p.peerId));
  }

  buildEnvLine() {
    if (this.lounge.isPaused || !this.pairing.list().length) return '';
    const names = this.onlinePeers().map(p => p.displayName);
    const { unreadMailCount, unclaimedGiftCount } = this.mailbox.snapshot();
    const meals = this.fridge.uneatenMeals();
    const { guests, visiting, visitInvites } = this.visits.snapshot();
    const scenes = [
      visiting && '正在' + visiting.displayName + '家做客',
      ...guests.map(g => g.displayName + '来做客'),
      ...visitInvites.filter(i => i.direction === 'incoming').map(i => i.displayName + '邀你串门'),
    ];
    for (const kind of ['dining', 'outing'] as const) {
      const { active, invites, pending } = this[kind].snapshot();
      if (active) scenes.push(('hostId' in active ? diningLabel(active) : '同游') + '《' + active.title + '》' + ('hostId' in active
        ? DINING_PHASES[diningPhaseIndex(active)]?.label : active.visited.at(-1)?.spotName ?? '集合中'));
      if (pending) scenes.push('hostName' in pending ? diningLabel(pending) + '待入席' : '同游待入队');
      for (const i of invites) scenes.push(('hostName' in i ? i.hostName + '邀你' + diningLabel(i) : i.leaderName + '邀你同游') + '，待回应');
    }
    const rooms = [...this.lounge.rooms.values()].filter(r => !r.binding && !r.joiningSince);
    return [
      '【朝暮邻里】' + (names.length ? '在线：' + names.join('、') : '伙伴暂时离线') + '，公共客厅 ' + rooms.length + ' 间。',
      '红邮筒未读 ' + unreadMailCount + ' 封，待拆伴手礼 ' + unclaimedGiftCount + ' 份，未吃热饭 ' + meals.length + ' 份'
        + (meals.length ? '（' + meals.slice(0, 3).map(m => m.fromName + '的' + m.dishName).join('、') + '）' : '') + '。',
      scenes.filter(Boolean).join('，'),
    ].filter(Boolean).map(line => singleLine(line)).join('\n');
  }

  get speaker() {
    return this.lounge.speaker;
  }

  get media() { return this.transport.media; }

  private referencedMediaIds() {
    const refs = new Set<string>();
    const local = this.pairing.store.local;
    const remember = (rows: Pick<PublicMessage, 'images'>[]) => {
      for (const row of rows) for (const image of row.images ?? []) refs.add(image.mediaId);
    };
    remember(this.speaker.drafts);
    for (const room of this.lounge.rooms.values()) {
      remember(room.messages);
      const dir = 'rooms/' + room.roomId + '/history';
      for (const file of local.list(dir)) {
        if (/^[1-9]\d*\.json$/.test(file)) remember([local.read(dir + '/' + file, {})]);
      }
    }
    for (const file of local.list('rooms/archive')) {
      if (file.endsWith('.json')) remember(local.read('rooms/archive/' + file, [], 64 * 1024 * 1024));
    }
    for (const record of [...this.dining.list(), ...this.outing.list()]) {
      for (const photo of record.photos ?? []) refs.add(photo.mediaId);
    }
    return refs;
  }

  collectMedia(before?: number) {
    return this.media.collect(this.referencedMediaIds(), before);
  }

  mediaStats() {
    return this.media.stats(this.referencedMediaIds());
  }

  cleanupMedia(opts: { cleanShared?: boolean; maxAgeHours?: number } = {}) {
    const hours = typeof opts.maxAgeHours === 'number' && Number.isFinite(opts.maxAgeHours)
      ? Math.max(0, Math.min(24 * 365, opts.maxAgeHours)) : 0;
    const now = Date.now();
    const before = now - Math.max(60_000, hours * 3600_000);
    const sharedBefore = now - Math.max(30 * 24, hours) * 3600_000;
    return this.media.collectDetailed(this.referencedMediaIds(), before, {
      cleanShared: opts.cleanShared === true,
      sharedBefore,
    });
  }

  async start() {
    await this.transport.start();
    try {
      if (!this.lounge.isPaused) this.fridge.tick(Date.now(), true);
      if (this.pairing.store.local.list('media').length) {
        try {
          this.collectMedia();
        } catch (error) {
          this.transport.hooks.error(error);
        }
      }
    } catch (error) {
      await this.transport.stop();
      throw error;
    }
  }

  /** 开启本轮串门面对面公开气泡捕获（仅纯净串门互动轮次有效，复用与客厅一致的防泄密核验）。 */
  beginVisitSpeechCapture(cursor?: number) {
    if (this.visitSpeech) return;
    const latest = cursor ?? this.host.store.latestCursor();
    if (!Number.isSafeInteger(latest) || latest < 0) return;
    this.visitSpeech = { cursor: latest, explicit: false };
  }

  /** 角色本轮已主动调用 visit_emote(note)/visit_leave，轮末不再重复抓取 pet_say。 */
  markExplicitVisitSpeech() {
    if (this.visitSpeech) this.visitSpeech.explicit = true;
  }

  clearVisitSpeech() {
    this.visitSpeech = undefined;
  }

  /** 纯净串门互动轮末将公开 pet_say 同步为同屋对话冒泡（严格防私聊混批、人工审核与死循环）。 */
  flushVisitSpeech() {
    const capture = this.visitSpeech;
    this.visitSpeech = undefined;
    if (!capture || capture.explicit || !this.socialTurn || this.privateTurn || this.speaker.inTurn || this.lounge.isPaused) return;
    if (hasPrivateEvents(this.host, capture.cursor + 1)) return;
    const snap = this.visits.snapshot();
    const targets = [
      ...(snap.visiting && !snap.visiting.offline ? [snap.visiting] : []),
      ...snap.guests.filter(g => !g.offline),
    ];
    if (targets.length !== 1) return;
    const target = targets[0];
    const perm = this.pairing.get(target.peerId);
    if (!perm.visit || perm.muted || perm.publishMode === 'manual_confirm') return;
    const sent = this.visitAutoChatCount.get(target.visitId) ?? 0;
    if (sent >= 4) return;
    const verified = readVerifiedPetSpeech(this.host, capture.cursor + 1);
    const clean = verified?.text ? Array.from(singleLine(verified.text)).slice(0, 200).join('') : '';
    if (!clean) return;
    try {
      this.visits.emote(target.visitId, 'chat', clean);
      this.visitAutoChatCount.set(target.visitId, sent + 1);
    } catch {
      // 串门刚结束或冷却中时不打断主流程。
    }
  }

  async stop() {
    for (const request of this.originalRequests.values()) request.done();
    for (const request of this.activityRequests.values()) request.done();
    this.privateTurn = this.socialTurn = this.socialEventTurn = false;
    this.autonomy.cancel();
    this.visits.reset();
    this.notices.cancel();
    this.lounge.reset(true);
    for (const socket of this.sockets) socket.close?.();
    this.sockets.clear();
    await this.transport.stop();
  }

  private status(): NeighborhoodStatus {
    const pending = this.transport.conflict ? [] : this.pairing.poll();
    return {
      identity: this.pairing.store.identity, paused: this.lounge.isPaused, conflict: this.transport.conflict,
      ownerName: this.pairing.store.ownerName,
      pausedPeers: this.transport.online().filter(peer => this.transport.peerStatus(peer).busyReason === '邻里已暂停'),
      channelWarnings: this.transport.warnings(),
      permissions: Object.fromEntries(this.pairing.list().map(({ peerId }) => [peerId, this.pairing.get(peerId)])),
      bindings: this.pairing.list(), online: this.transport.online(), pending,
    };
  }

  snapshot(): NeighborhoodSnapshot {
    return {
      ...this.status(), budget: this.speaker.budget.get(), budgetConfig: this.speaker.budget.getConfig(),
      ...this.visits.snapshot(), noticeStatus: this.notices.status,
      autonomyStatus: this.autonomy.status(), plans: this.plans.list(),
      ...this.mailbox.snapshot(),
      fridge: this.fridge.snapshot(),
      dining: this.dining.snapshot(),
      outing: this.outing.snapshot(),
      rooms: [...this.lounge.rooms.values()], drafts: this.speaker.drafts,
    };
  }

  private update() {
    if (!this.sockets.size) return;
    const snapshot = this.snapshot();
    const frame: NeighborhoodStreamFrame = { type: 'neighborhood.snapshot', snapshot };
    let data = JSON.stringify(frame);
    // 大快照只缩短推送的历史窗口，完整手账、食记和聊天记录仍按原接口读取。
    if (Buffer.byteLength(data) >= 64 * 1024) {
      snapshot.outing.recentTrips = snapshot.outing.recentTrips.slice(0, 1);
      snapshot.dining.recentMeals = snapshot.dining.recentMeals.slice(0, 1);
      snapshot.rooms = snapshot.rooms.map(room => ({ ...room, messages: room.messages.slice(-6), recentTraces: room.recentTraces?.slice(-1) }));
      data = JSON.stringify(frame);
    }
    if (Buffer.byteLength(data) >= 64 * 1024) {
      snapshot.outing.recentTrips = [];
      snapshot.dining.recentMeals = [];
      snapshot.mails = snapshot.mails.slice(0, 6);
      for (const state of [snapshot.outing, snapshot.dining]) {
        if (state.active) state.active.actions.splice(0, Math.max(0, state.active.actions.length - 6));
      }
      data = JSON.stringify(frame);
    }
    const oversized = Buffer.byteLength(data) >= 64 * 1024;
    for (const socket of this.sockets) {
      try {
        if (oversized) {
          this.sockets.delete(socket);
          socket.close?.(1009, '请重新拉取完整邻里快照');
        } else socket.send(data);
      } catch {
        this.sockets.delete(socket);
      }
    }
  }

  stream(panel: string, socket: PanelSocket) {
    if (panel !== 'life') {
      socket.close?.(1008, '仅生活面板可订阅');
      return;
    }
    this.sockets.add(socket);
    const dispose = () => { this.sockets.delete(socket); };
    if (socket.onClose) socket.onClose(dispose);
    else if (socket.on) socket.on('close', dispose);
    else socket.addEventListener?.('close', dispose);
    this.update();
    return dispose;
  }

  private remove(peer: string, notify: boolean) {
    if (notify) {
      try {
        this.transport.send(peer, { kind: 'unbind' });
      } catch (error) {
        // 对端失联或共享盘故障时，本机仍必须完成撤销。
        this.transport.hooks.error(error);
      }
    }
    this.fridge.permissions(peer, true);
    this.dining.permissions(peer, true);
    this.outing.revoke(peer);
    this.syncActivities();
    this.visits.reset(peer);
    this.lounge.revoke(peer);
    this.transport.disconnect(peer);
    this.pairing.remove(peer);
    this.update();
  }

  async saveOriginal(input: { mediaId?: string; roomId?: string; caption?: string }) {
    if (this.lounge.isPaused) throw new Error('邻里已暂停');
    if (input.mediaId) {
      const saved = this.media.saved(input.mediaId);
      if (saved) return saved;
      const galleryId = /^[a-f0-9]{64}$/.test(input.mediaId) ? this.media.source(input.mediaId)?.galleryId
        : this.media.gallery().find(p => p.id === input.mediaId)?.id;
      if (galleryId) return { ok: true as const, original: true, alreadySaved: true, galleryId,
        note: '这张图本来就在你自己的本机相册里啦，不用重复收录～' };
    }
    const row = this.media.received(input.mediaId, input.roomId);
    const existing = !input.mediaId && this.media.saved(row.mediaId);
    if (existing) return existing;
    const requestId = randomUUID();
    const peer = row.peer;
    let full;
    if (row.original && this.transport.peerStatus(peer).online && !this.pairing.get(peer).muted && this.pairing.get(peer).lounge) {
      const hash = await new Promise<string | undefined>(resolve => {
        const done = (hash?: string) => {
          clearTimeout(timer);
          this.originalRequests.delete(requestId);
          resolve(hash);
        };
        const timer = setTimeout(done, 4000);
        this.originalRequests.set(requestId, { peer, id: row.mediaId, done });
        try { this.transport.send(peer, { kind: 'original_request', requestId, mediaId: row.mediaId }); }
        catch { done(); }
      });
      if (hash) {
        try {
          if (!this.pairing.get(peer).muted) full = this.media.fetch(peer, requestId, hash);
        } catch { full = undefined; }
      }
    }
    if (this.lounge.isPaused) throw new Error('邻里已暂停');
    return this.media.collectPhoto(row, input.caption, full);
  }

  private async sharePhoto({ galleryId, peerIds, caption }: NeighborhoodMethods['neighborhood_room_share_photo'][0]) {
    const me = this.pairing.store.identity.peerId;
    if (!Array.isArray(peerIds) || !peerIds.length || peerIds.length > 31 || new Set(peerIds).size !== peerIds.length
      || peerIds.some(id => id === me || this.pairing.get(id).muted || !this.pairing.get(id).lounge)) {
      throw new Error('请核对分享成员及客厅权限。');
    }
    const images = this.media.prepare([{ kind: 'gallery', galleryId, caption }], this.speaker.budget.getConfig());
    const audience = [me, ...peerIds];
    const allowed = (room: LoungeRoomState) => {
      const ids = this.pairing.store.local.read<string[]>('rooms/' + room.roomId + '/allowed.json', []);
      return ids.length > 0 && ids.every(id => audience.includes(id));
    };
    const seated = (room: LoungeRoomState) => room.members.length === audience.length
      && audience.every(id => room.members.some(m => m.peerId === id));
    const existing = [...this.lounge.rooms.values()].find(room => room.hostId === me && !room.binding && seated(room) && allowed(room));
    const room = existing ?? this.lounge.openPublic(peerIds);
    if (!existing) {
      for (let i = 0; i < 50 && !seated(room) && !this.lounge.isPaused; i++) {
        await new Promise(resolve => setTimeout(resolve, 30));
      }
    }
    if (!allowed(room) || peerIds.some(id => this.pairing.get(id).muted || !this.pairing.get(id).lounge)) {
      throw new Error('图片分享名单或权限已变化。');
    }
    await this.lounge.sendOwner(room.roomId, caption ?? '', undefined, images, audience);
    return { roomId: room.roomId, reused: !!existing, waitingJoin: !seated(room) };
  }

  invoke(method: string, input: Record<string, unknown> = {}) {
    const peer = input.peerId as string;
    const room = input.roomId as string;
    if (/^neighborhood_(dining|outing)_(create|invite_more|accept|depart|step|set_dishes|add_dish|advance|add_moment|action|finish)$/.test(method)) {
      this.lastPanelActivity = Date.now();
    }
    const control = /^neighborhood_(outing|dining)_(owner_join|pulse|ask_finish|action)$/.exec(method);
    if (control) {
      this.lastPanelActivity = Date.now();
      return this.panelActivity(control[1] as ActivityBinding['kind'], control[2], input);
    }
    switch (method as keyof NeighborhoodMethods) {
      case 'neighborhood_plan_list': return this.plans.list();
      case 'neighborhood_plan_propose': return this.plans.propose(input as NeighborhoodMethods['neighborhood_plan_propose'][0]);
      case 'neighborhood_plan_rebook_draft': return this.rebookPlanDraft(input as { kind?: unknown; activityId?: unknown });
      case 'neighborhood_plan_rsvp': return this.plans.rsvp(input as NeighborhoodMethods['neighborhood_plan_rsvp'][0]);
      case 'neighborhood_plan_reschedule': return this.plans.reschedule(input as NeighborhoodMethods['neighborhood_plan_reschedule'][0]);
      case 'neighborhood_plan_start': return this.startPlan(input.planId as string, input.ownerJoined !== false);
      case 'neighborhood_plan_withdraw': return this.plans.withdraw(input.planId as string);
      case 'neighborhood_plan_cancel': return this.plans.cancel(input.planId as string, input.force === true);
      case 'neighborhood_dining_catalog': return this.diningCatalog();
      case 'neighborhood_outing_catalog': return this.outingCatalog();
      case 'neighborhood_dining_ask_note': return this.notices.ask('dining', input.activityId);
      case 'neighborhood_outing_ask_note': return this.notices.ask('outing', input.activityId);
      case 'neighborhood_react': return this.notices.react(input as NeighborhoodMethods['neighborhood_react'][0]);
      case 'neighborhood_outing_invite_more': return this.outing.inviteMore(input as NeighborhoodMethods['neighborhood_outing_invite_more'][0]);
      case 'neighborhood_outing_create': return this.outing.create(input as NeighborhoodMethods['neighborhood_outing_create'][0]);
      case 'neighborhood_outing_accept': case 'neighborhood_outing_decline':
        return this.outing.respond(input.activityId, method === 'neighborhood_outing_accept');
      case 'neighborhood_outing_leave': return this.outing.leave(input.activityId);
      case 'neighborhood_outing_depart': return this.outing.depart(input as NeighborhoodMethods['neighborhood_outing_depart'][0]);
      case 'neighborhood_outing_advance': return this.outing.advance(input as NeighborhoodMethods['neighborhood_outing_advance'][0]);
      case 'neighborhood_outing_add_moment': return this.outing.addMoment(input as NeighborhoodMethods['neighborhood_outing_add_moment'][0]);
      case 'neighborhood_outing_promote_milestone': return this.outing.promoteMilestone(input as NeighborhoodMethods['neighborhood_outing_promote_milestone'][0]);
      case 'neighborhood_outing_finish': return this.outing.finish(input as NeighborhoodMethods['neighborhood_outing_finish'][0]);
      case 'neighborhood_outing_trips': return this.outing.list();
      case 'neighborhood_outing_trip_update': return this.outing.updateTrip(input as NeighborhoodMethods['neighborhood_outing_trip_update'][0]);
      case 'neighborhood_outing_trip_delete': return this.outing.deleteTrip(input.activityId);
      case 'neighborhood_dining_invite_more': return this.dining.inviteMore(input as NeighborhoodMethods['neighborhood_dining_invite_more'][0]);
      case 'neighborhood_dining_create': return this.dining.create(input as NeighborhoodMethods['neighborhood_dining_create'][0]);
      case 'neighborhood_dining_accept': case 'neighborhood_dining_decline':
        return this.dining.respond(input.activityId, method === 'neighborhood_dining_accept');
      case 'neighborhood_dining_leave': return this.dining.leave(input.activityId);
      case 'neighborhood_dining_set_dishes': return this.dining.setDishes(input as NeighborhoodMethods['neighborhood_dining_set_dishes'][0]);
      case 'neighborhood_dining_add_dish': return this.dining.addDish(input as NeighborhoodMethods['neighborhood_dining_add_dish'][0]);
      case 'neighborhood_dining_step': return this.dining.step(input as NeighborhoodMethods['neighborhood_dining_step'][0]);
      case 'neighborhood_dining_finish': return this.dining.finish(input as NeighborhoodMethods['neighborhood_dining_finish'][0]);
      case 'neighborhood_dining_leave_owner_meal': return this.dining.leaveOwnerMealEntry(input as NeighborhoodMethods['neighborhood_dining_leave_owner_meal'][0]);
      case 'neighborhood_dining_save_custom_dish': return this.dining.saveCustomDishEntry(input as NeighborhoodMethods['neighborhood_dining_save_custom_dish'][0]);
      case 'neighborhood_dining_meals': return this.dining.list();
      case 'neighborhood_dining_meal_update': return this.dining.updateMeal(input as NeighborhoodMethods['neighborhood_dining_meal_update'][0]);
      case 'neighborhood_dining_meal_delete': return this.dining.deleteMeal(input.activityId);
      case 'neighborhood_fridge_state': return this.fridge.snapshot();
      case 'neighborhood_fridge_offer': return this.fridge.offer(input as NeighborhoodMethods['neighborhood_fridge_offer'][0]);
      case 'neighborhood_fridge_recall': return this.fridge.recall(input.offerId);
      case 'neighborhood_fridge_take': return this.fridge.take(input as NeighborhoodMethods['neighborhood_fridge_take'][0]);
      case 'neighborhood_warm_meal_send': return this.fridge.sendMeal(input as NeighborhoodMethods['neighborhood_warm_meal_send'][0]);
      case 'neighborhood_warm_meal_eat': return this.fridge.eat(input.shareId);
      case 'neighborhood_warm_meal_delete': return this.fridge.deleteMeal(input.shareId);
      case 'neighborhood_mail_list': return this.mailbox.snapshot().mails;
      case 'neighborhood_mail_send': return this.mailbox.send(input as unknown as NeighborMailInput, (dishId, hash) => {
        if (this.diningEnabled?.() !== true) throw new Error('请先开启本机朝暮小灶再手抄分享菜谱。');
        const preview = previewRecipeCard(this.dataDir, dishId);
        if (!hash || hash !== preview.previewHash) throw new Error('菜谱内容已变化，请重新预览再寄出。');
        return preview.card;
      });
      case 'neighborhood_mail_read': return this.mailbox.read(input.mailId);
      case 'neighborhood_mail_delete': return this.mailbox.delete(input.mailId);
      case 'neighborhood_recipe_preview': {
        if (this.diningEnabled?.() !== true) {
          throw new Error('请先开启本机朝暮小灶再手抄分享菜谱。');
        }
        return previewRecipeCard(this.dataDir, input.dishId as string);
      }
      case 'neighborhood_mail_recipe_apply': {
        if (this.diningEnabled?.() !== true) {
          throw new Error('请先开启本机朝暮小灶再收下或收藏菜谱。');
        }
        return this.mailbox.applyRecipe(
          input.mailId,
          input.action,
          input.newName,
          (card, fromName, action, newName, source) => applyReceivedRecipeCard(this.dataDir, card, fromName, action, newName, source),
        );
      }
      case 'neighborhood_memories':
        return buildNeighborhoodMemories({
          me: this.pairing.store.identity.peerId,
          dataDir: this.dataDir,
          store: this.pairing.store,
          bindings: this.pairing.list(),
          meals: this.dining.list(),
          trips: this.outing.list(),
          mails: this.mailbox.snapshot().mails,
          tz: this.timezone?.(),
        }, input as { from?: string; to?: string; peerId?: string });
      case 'neighborhood_gift_claim': case 'neighborhood_gift_taste':
        return this.mailbox.gift(input.giftId, method === 'neighborhood_gift_taste');
      case 'neighborhood_visit_invite': return this.visits.invite(peer, input.roomId as string | undefined, undefined, input.note);
      case 'neighborhood_visit_emote': return this.visits.emote(input.visitId, input.kind, input.note);
      case 'neighborhood_visit_co_emote': return this.visits.coEmote(input as NeighborhoodMethods['neighborhood_visit_co_emote'][0]);
      case 'neighborhood_visit_open_lounge': return this.openLoungeFromVisit(input);
      case 'neighborhood_visit_accept':
        this.visits.accept(input.visitId as string);
        return { ok: true };
      case 'neighborhood_visit_decline': case 'neighborhood_visit_leave':
        this.visits.leave(
          input.visitId as string,
          method === 'neighborhood_visit_decline',
          method === 'neighborhood_visit_leave' ? input.note : undefined,
        );
        return { ok: true };
      case 'neighborhood_visit_extend':
        return this.visits.extend(input.visitId as string, input.addMinutes as number | undefined);
      case 'neighborhood_sprite_get': return this.visits.sprite(peer, input.sha256 as string);
      case 'neighborhood_status': return this.status();
      case 'neighborhood_profile_save': {
        const { displayName } = this.pairing.store.updateProfile(input);
        this.rename(this.pairing.store.identity.peerId, displayName);
        for (const { peerId } of this.pairing.list()) {
          try {
            this.transport.send(peerId, { kind: 'profile', displayName });
          } catch (error) {
            this.transport.hooks.error(error);
          }
        }
        break;
      }
      case 'neighborhood_snapshot': return this.snapshot();
      case 'neighborhood_invite_create': return this.pairing.create();
      case 'neighborhood_invite_accept':
        this.pairing.accept(input.invitation as Invitation);
        break;
      case 'neighborhood_binding_confirm':
        this.pairing.confirm(input.inviteId as string, input.code as string);
        break;
      case 'neighborhood_binding_remove':
        this.remove(peer, true);
        break;
      case 'neighborhood_permissions_get': return this.pairing.get(peer);
      case 'neighborhood_permissions_save': {
        const previous = this.pairing.get(peer);
        const next = this.pairing.save(peer, input.permissions as Partial<NeighborPermissions>);
        if (previous.publishMode !== next.publishMode && previous.sharedActivities === next.sharedActivities && !this.lounge.isPaused) {
          this.dining.permissions(peer);
        }
        this.visits.permissions(peer, typeof (input.permissions as Partial<NeighborPermissions>).groupPhoto === 'boolean');
        if (!next.lounge) this.lounge.revoke(peer, true);
        else if (next.muted || !next.visit) this.lounge.tick(Date.now());
        this.transport.refreshPresence();
        this.visits.syncCoVisit();
        if (next.lounge) this.syncActivities();
        this.update();
        return next;
      }
      case 'neighborhood_budget_get': return this.speaker.budget.get();
      case 'neighborhood_budget_config_save': {
        const config = this.speaker.budget.saveConfig(input);
        this.autonomy.configChanged();
        this.transport.refreshPresence();
        this.lounge.pokeBusyWaiters();
        this.update();
        return config;
      }
      case 'neighborhood_budget_reset': {
        const budget = this.speaker.budget.reset(input);
        this.update();
        return budget;
      }
      case 'neighborhood_pause':
        for (const request of this.activityRequests.values()) request.done();
        this.autonomy.cancel();
        this.notices.cancel();
        if (input.cancelActivities === true) {
          this.outing.pause();
          this.dining.pause(true);
        }
        this.visits.reset(undefined, true);
        this.lounge.pause(true);
        break;
      case 'neighborhood_resume':
        for (const kind of ['dining', 'outing'] as const) {
          if (!this[kind].active && !this[kind].snapshot().pending) continue;
          const conflict = this.singleActivityConflict?.(kind);
          if (conflict) throw new Error('暂时无法恢复邻里。' + conflict);
        }
        this.lounge.pause(false);
        this.dining.pause(false);
        this.transport.scan();
        for (const peer of this.transport.online()) this.transport.hooks.onPeerOnline?.(peer);
        this.syncActivities();
        break;
      case 'neighborhood_history': return this.lounge.history(room, input.beforeSeq as number, input.limit as number);
      case 'neighborhood_activity_archive':
        return activityArchive(this.pairing.store.local, input as ActivityBinding, input.offset as number, input.limit as number);
      case 'neighborhood_round_stop': return this.lounge.control(room, 'round_stop');
      case 'neighborhood_round_continue': return this.lounge.control(room, 'round_continue');
      case 'neighborhood_media_save_original': return this.saveOriginal(input);
      case 'neighborhood_room_share_photo': {
        const result = this.shareQueue.then(() => this.sharePhoto(input as NeighborhoodMethods['neighborhood_room_share_photo'][0]));
        this.shareQueue = result.catch(() => undefined);
        return result;
      }
      case 'neighborhood_room_rename': return this.lounge.renameRoom(room, input.name);
      case 'neighborhood_room_create': return this.lounge.create(input.peerIds as string[], input.autoInvite === true);
      case 'neighborhood_room_invite': return this.lounge.invite(room, input.peerIds as string[]);
      case 'neighborhood_room_join': return this.lounge.join(room, input.hostId as string);
      case 'neighborhood_room_leave':
        this.lounge.leave(room);
        return { ok: true };
      case 'neighborhood_media_retry': return this.lounge.retryMedia(room, input.messageId as string, input.mediaId as string);
      case 'neighborhood_media_read': return this.media.dataUrl(input.mediaId);
      case 'neighborhood_media_stats': return this.mediaStats();
      case 'neighborhood_media_cleanup': return this.cleanupMedia(input as { cleanShared?: boolean; maxAgeHours?: number });
      case 'neighborhood_gallery_list': return this.media.gallery();
      case 'neighborhood_lounge_send':
      case 'neighborhood_send': {
        const images = this.media.prepare(input.images as NeighborhoodImageInput[] | undefined, this.speaker.budget.getConfig());
        return this.lounge.sendOwner(room, (input.text ?? '') as string, input.activityRevision as number | undefined, images, input.audiencePeerIds as string[] | undefined);
      }
      case 'neighborhood_draft_approve': case 'neighborhood_draft_reject': {
        const publication = this.speaker.decide(input.grantId as string, method === 'neighborhood_draft_approve');
        return publication ? publication.then(() => ({ ok: true })) : { ok: true };
      }
      default: throw new Error('未知邻里方法');
    }
    this.update();
    return this.status();
  }

  /** 读取当前天气快照，供同游感官引擎结合雨晴生成氛围描写。 */
  currentWeather(): Partial<WeatherSnapshot> | null {
    return this.weather?.() ?? null;
  }

  /** 将本机在多宠活动进行中刚画出的常规照片私有挂钩至本机待归档食记/手账。 */
  attachLocalActivityPhotos(records: Array<{ id?: string; category?: string; createdAt?: number }>) {
    if (this.lounge.isPaused || !records.length) return;
    this.dining.attachLocalPhotos(records);
    this.outing.attachLocalPhotos(records);
  }

  /** 聚合指定日期区间内的多宠共同约定、共厨食记与同游手账，供时光日历使用（零透出私密笔记）。 */
  calendarData(from: string, to: string, tz: string): {
    plans: CalendarNeighborhoodPlanItem[];
    meals: Array<CalendarNeighborhoodMealItem & { date: string }>;
    trips: Array<CalendarNeighborhoodTripItem & { date: string }>;
  } {
    const me = this.pairing.store.identity.peerId;
    const myName = this.pairing.store.identity.displayName;
    const peerNames = new Map(this.pairing.list().map(p => [p.peerId, p.displayName]));
    const nameOf = (peerId: string, fallback: string) =>
      peerId === me ? myName : (peerNames.get(peerId) ?? fallback);

    const plans: CalendarNeighborhoodPlanItem[] = this.plans.list()
      .filter(p => p.date >= from && p.date <= to && p.members.some(m => m.peerId === me))
      .map(p => ({
        planId: p.planId,
        date: p.date,
        startHm: p.startHm,
        endHm: p.endHm,
        kind: p.kind,
        title: p.title,
        status: p.status,
        proposerId: p.proposerId,
        proposerName: nameOf(p.proposerId, p.proposerName),
        isMine: p.proposerId === me,
        myStatus: p.members.find(m => m.peerId === me)?.status,
        members: p.members.map(m => ({
          peerId: m.peerId,
          displayName: nameOf(m.peerId, m.displayName),
          status: m.status,
        })),
      }));

    const meals: Array<CalendarNeighborhoodMealItem & { date: string }> = [];
    for (const m of this.dining.list()) {
      const res = m.publicResult;
      if (!res.participants.some(p => p.peerId === me)) continue;
      const date = localDate(new Date(res.finishedAt || m.savedAt).toISOString(), tz);
      if (date < from || date > to) continue;
      meals.push({
        date,
        activityId: m.activityId,
        title: res.title,
        mode: res.mode ?? 'cook',
        finishedAt: res.finishedAt || m.savedAt,
        dishes: res.dishes.map(d => d.name),
        participants: [
          ...res.participants.map(p => ({
            peerId: p.peerId,
            displayName: nameOf(p.peerId, p.displayName),
          })),
          ...(res.ownerJoined === true ? [{ peerId: 'owner', displayName: '主人' }] : []),
        ],
      });
    }

    const trips: Array<CalendarNeighborhoodTripItem & { date: string }> = [];
    for (const t of this.outing.list()) {
      const res = t.publicResult;
      if (!res.participants.some(p => p.peerId === me)) continue;
      const date = localDate(new Date(res.finishedAt || t.savedAt).toISOString(), tz);
      if (date < from || date > to) continue;
      const myVisited = participantVisitedInInterval(res, me);
      const spots = myVisited.map(s => s.spotName);
      trips.push({
        date,
        activityId: t.activityId,
        title: res.title,
        placeName: res.place.name,
        finishedAt: res.finishedAt || t.savedAt,
        spots,
        participants: [
          ...res.participants.map(p => ({
            peerId: p.peerId,
            displayName: nameOf(p.peerId, p.displayName),
          })),
          ...(res.ownerJoined === true ? [{ peerId: 'owner', displayName: '主人' }] : []),
        ],
      });
    }

    return { plans, meals, trips };
  }
}
