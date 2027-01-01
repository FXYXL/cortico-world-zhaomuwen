import type { SharedOutingActionKind, SharedOutingSession } from '../../../neighborhood/shared-types';

export const outingLabels: Record<SharedOutingActionKind, string> = {
  vote_spot: '投票',
  photo: '拍张合影',
  take_photo: '拍张合影',
  share_snack: '分享零食',
  point_view: '指给对方看',
  rest_bench: '歇歇脚',
  find_keepsake: '找找纪念品',
  custom: '自定义互动',
};

export function outingTimeline(s: SharedOutingSession) {
  const visits = s.visited.map(v => {
    const gift = s.keepsakes.find(k => k.spotName === v.spotName);
    return {
      at: v.at,
      revision: v.revision,
      text: v.spotName + ' · ' + v.moment + (gift ? ' 拾到「' + (gift.emoji ? gift.emoji + ' ' : '') + gift.name + '」' : ''),
    };
  });
  const actions = s.actions.map(a => {
    const who = a.actorName
      || (a.actorRole === 'owner' ? '主人' : s.participants.find(p => p.peerId === a.peerId)?.displayName)
      || '伙伴';
    const target = a.targetName && a.targetPeerId !== 'all' ? ` → ${a.targetName}` : '';
    const action = a.targetSpot
      ? '投给了 ' + a.targetSpot
      : a.action === 'custom' && a.customLabel
        ? '✨ ' + a.customLabel
        : outingLabels[a.action] || a.action;
    return { at: a.at, revision: a.revision, text: who + target + ' · ' + action + (a.note ? ' · ' + a.note : '') };
  });
  return [...visits, ...actions].sort((a, b) => b.revision - a.revision).slice(0, 72);
}
