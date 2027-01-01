import type { SharedMealResult, SharedTripResult } from './shared-types.ts';

type Result = SharedMealResult | SharedTripResult;

export type Farewell = { text: string; audience: string[] };

export type PendingResult<T extends Result> = {
  result: T;
  peers: string[];
  audience?: string[];
  archivePending?: boolean;
  leaveForOwner?: boolean;
};

// 已离席或未加入活动房的伙伴仍可收取结算，但不转发房内发言。
export function resultForPeer<T extends Result>(result: T, peer: string, audience?: string[]): T {
  if (!result.farewell || audience?.includes(peer)) return result;
  const copy = { ...result };
  delete copy.farewell;
  return copy;
}

// 主持方只保存一份公开结果。回执仅移除对应的收件人，撤权时一并撤销该邻居的待发项。
export function removeRecipient<T extends Result>(rows: PendingResult<T>[], peer: string, activityId?: string) {
  return rows.map(row => activityId && row.result.activityId !== activityId ? row
    : { ...row, peers: row.peers.filter(id => id !== peer) })
    .filter(row => row.archivePending || row.peers.length);
}
