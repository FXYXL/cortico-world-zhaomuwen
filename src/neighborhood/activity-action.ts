import type { PublicPetCard, SharedDiningParticipant, SharedDiningActionRecord, SharedDiningInvite, SharedDiningSession, SharedOutingActionRecord, SharedOutingSession } from './shared-types.ts';

// 召回期间仍保留原席位的结算资格，其他成员只看到已离席的公开记录。
export function attended(p: SharedDiningParticipant) {
  return p.status === 'joined' || p.status === 'left' || p.previouslyJoined === true;
}

export function hostOnlyMessage(s: SharedDiningSession | SharedOutingSession) {
  return 'hostId' in s
    ? `只有主厨「${s.hostName}」可以操作；推进或收桌请等主厨发起，收桌归档后再用 dining_write_note 写你的本机食记感想与评分。`
    : `只有队长「${s.leaderName}」可以操作；推进或返程请等队长发起，返程归档后再用 outing_write_note 写你的本机手账感想。`;
}

export function publicParticipants(rows: SharedDiningParticipant[]) {
  return rows.filter(attended).map(p => p.previouslyJoined
    ? participation(p, 'left', p.leftRevision) : p);
}

export function participation(p: SharedDiningParticipant, status: 'joined' | 'left' | 'declined', revision?: number,
  visited?: SharedOutingSession['visited']): SharedDiningParticipant {
  const { previouslyJoined, ...member } = p;
  if (status === 'joined') {
    // 共厨按每次实际入席记录，同游只保留走过站点的区间。
    if (p.leftRevision !== undefined) {
      const start = p.joinedRevision ?? 1, end = p.leftRevision;
      if (!visited || visited.some(v => v.revision >= start && v.revision < end)) {
        member.previousIntervals = [...(p.previousIntervals ?? []), [start, end]];
      }
    }
    member.joinedRevision = revision;
    delete member.leftRevision;
  } else if (status === 'left') member.leftRevision ??= revision;
  return { ...member, status };
}

export function inviteParticipants(current: SharedDiningParticipant[], peerIds: string[], resolve: (id: string) => PublicPetCard) {
  if (!Array.isArray(peerIds) || !peerIds.length || peerIds.length > 31 || new Set(peerIds).size !== peerIds.length) {
    throw new Error('请选择 1 至 31 位不同的邻居。');
  }
  const rows = new Map(current.map(p => [p.peerId, p]));
  for (const id of peerIds) {
    const card = resolve(id);
    const prior = rows.get(card.peerId);
    if (prior?.status === 'joined') throw new Error('这位伙伴已经在场。');
    rows.set(card.peerId, { ...prior, ...card, status: 'invited', ...(prior && attended(prior) && { previouslyJoined: true }) });
  }
  if (rows.size > 32) throw new Error('共同活动最多 32 位成员。');
  return [...rows.values()];
}

type Session = SharedDiningSession | SharedOutingSession;
type Action = SharedDiningActionRecord | SharedOutingActionRecord;

export function diningLabel(s: SharedDiningInvite, cooking = '共厨') {
  if (s.mode === 'delivery') return '外卖聚餐';
  if (s.mode === 'dine_out') return '外出聚餐' + (s.placeName ? '（' + s.placeName + '）' : '');
  return cooking;
}

// 主持方按发件人的席位重新核对，不能用附带的名字冒充另一位伙伴。
export function actionPeople(
  s: Session,
  peerId: string,
  a: Pick<Action, 'actorRole' | 'targetPeerId' | 'targetName'>,
  ownerName?: string,
  ownerAliases?: string[],
) {
  const present = s.participants.filter(p => p.status === 'joined');
  const actor = present.find(p => p.peerId === peerId);
  if (!actor) return;
  const actorRole = a.actorRole ?? 'companion';
  const actorName = actorRole === 'owner' ? ownerName || '主人' : actor.displayName;
  let targetPeerId = a.targetPeerId;
  if (!targetPeerId && a.targetName) {
    const cleanTarget = a.targetName.trim();
    if (cleanTarget === '大家' || cleanTarget === 'all') targetPeerId = 'all';
    else if (cleanTarget === '主人' || cleanTarget === 'owner') targetPeerId = 'owner';
    else {
      const matches = present.filter(p => p.displayName === cleanTarget);
      if (matches.length === 1) {
        targetPeerId = matches[0].peerId;
      } else if (matches.length === 0 && s.ownerJoined === true) {
        const aliases = [ownerName, ...(ownerAliases ?? [])]
          .map(name => (typeof name === 'string' ? name.trim() : ''))
          .filter(Boolean);
        if (aliases.includes(cleanTarget)) targetPeerId = 'owner';
        else return;
      } else {
        return;
      }
    }
  }
  if (!targetPeerId) return { actorRole, actorName };
  const targetName = targetPeerId === 'all' ? '大家' : targetPeerId === 'owner' ? '主人'
    : present.find(p => p.peerId === targetPeerId)?.displayName;
  if (targetName) return { actorRole, actorName, targetPeerId, targetName };
}

export function availableActionTargets(s: Session) {
  const present = s.participants.filter(p => p.status === 'joined').map(p => p.displayName);
  return [...present, ...(s.ownerJoined === true ? ['主人'] : []), '大家'];
}

export function targetNotFoundError(s: Session, rawTarget?: string) {
  const choices = availableActionTargets(s).join('、');
  const clean = typeof rawTarget === 'string' ? rawTarget.trim() : '';
  const ownerHint = s.ownerJoined === true ? '（指向主人请填「主人」或 targetPeerId="owner"）' : '';
  return clean
    ? `未找到在场互动对象「${clean}」；当前可选：${choices}${ownerHint}。`
    : `请选择唯一在场的互动对象；当前可选：${choices}${ownerHint}。`;
}

function formatActionPhrase(a: Action, person: string, item?: string) {
  const quoted = item ? '「' + item + '」' : '';
  const hasPerson = Boolean(person);
  switch (a.action) {
    case 'serve_food': return hasPerson ? `给${person}夹了一筷子${quoted || '菜'}` : `给大家夹了${quoted || '菜'}`;
    case 'pass_dish': return hasPerson ? `给${person}递了${quoted || '菜'}` : `给大家递了${quoted || '菜'}`;
    case 'share_bite': return hasPerson ? `分给${person}一口${quoted || '好吃的'}` : `给大家分享了一口${quoted || '好吃的'}`;
    case 'share_snack': return hasPerson ? `给${person}分了点零食` : '给大家分了点零食';
    case 'prep_help': return hasPerson ? `帮${person}一起备菜` : '帮忙备菜';
    case 'wash_cut': return hasPerson ? `和${person}一起洗菜切菜` : '洗菜切菜';
    case 'stir_fry':
    case 'stir': return hasPerson ? `和${person}一起翻炒${quoted}` : `翻炒${quoted}`;
    case 'watch_fire': return hasPerson ? `帮${person}照看火候` : '照看火候';
    case 'taste_season':
    case 'season': return hasPerson ? `和${person}一起尝味调味${quoted}` : `尝味调味${quoted}`;
    case 'plate_dish': return hasPerson ? `和${person}一起给${quoted || '菜'}装盘` : (quoted ? `给${quoted}装盘` : '装盘摆好');
    case 'set_table': return hasPerson ? `和${person}一起摆好碗筷` : '摆好碗筷';
    case 'clink_glasses':
    case 'toast': return hasPerson ? `和${person}碰了碰杯` : '和大家碰了碰杯';
    case 'taste': return hasPerson ? `邀${person}一起尝了口${quoted || '菜'}` : `尝了一口${quoted}`;
    case 'praise': return hasPerson ? `夸了夸${person}${quoted ? '做的' + quoted : '的手艺'}` : `夸了夸${quoted || '这桌菜'}`;
    case 'vote_spot': return hasPerson ? `向${person}提议下一站去${quoted}` : `把下一站的票投给了${quoted}`;
    case 'photo':
    case 'take_photo': return hasPerson ? `给${person}拍了张照` : '和大家拍了张合影';
    case 'point_view': return hasPerson ? `向${person}指了指风景` : '指了指眼前的风景';
    case 'rest_bench': return hasPerson ? `和${person}一起坐下歇了歇脚` : '和大家坐下歇了歇脚';
    case 'find_keepsake': return hasPerson ? `向${person}展示了发现的${quoted || '纪念品'}` : `发现了纪念品${quoted}`;
    case 'custom': return (hasPerson ? '对' + person : '') + (a.customLabel || '互动') + quoted;
  }
}

export function actionDescription(s: Session, a: Action) {
  const actor = a.actorName || s.participants.find(p => p.peerId === a.peerId)?.displayName || '伙伴';
  const named = s.participants.find(p => p.peerId === a.targetPeerId && p.status === 'joined');
  const isAll = a.targetPeerId === 'all' || (!a.targetPeerId && a.targetName === '大家');
  const person = isAll ? '' : named ? '@' + named.displayName + ' ' : (a.targetName || '');
  const item = 'dishName' in a ? a.dishName : 'targetSpot' in a ? a.targetSpot : 'keepsakeName' in a ? a.keepsakeName : undefined;
  return actor + formatActionPhrase(a, person, item) + (a.note ? '：“' + a.note + '”' : '');
}
