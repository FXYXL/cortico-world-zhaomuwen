import type { MilestoneCard, MilestoneKind } from '../../api/types.ts';

export function matchesMilestoneKind(item: Pick<MilestoneCard, 'kind' | 'repeatYearly'>, kind: MilestoneKind) {
  if (kind === 'anniversary') return item.kind === 'anniversary' || item.repeatYearly === true;
  if (kind === 'moment') return item.kind === 'moment' && !item.repeatYearly;
  return item.kind === 'countdown';
}
