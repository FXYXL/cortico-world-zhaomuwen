import { project } from '../protocol.ts';
import type { ActivityBinding, LoungeRoomState, PublicMessage, SharedActivityPhoto } from '../shared-types.ts';
import { uuid, type Area } from '../store.ts';

export function archivePath({ kind, activityId }: ActivityBinding) {
  if (kind !== 'dining' && kind !== 'outing') throw new Error('未知活动类型');
  return 'rooms/archive/' + kind + '-' + uuid(activityId) + '.json';
}

function read(local: Area, binding: ActivityBinding) {
  return local.read<PublicMessage[]>(archivePath(binding), [], 64 * 1024 * 1024);
}

// 结算可能先于关房，也可能在离席后才到达，只汇总本机获准接收的活动历史。
export function activityPhotos(local: Area, binding: ActivityBinding, room?: LoungeRoomState): SharedActivityPhoto[] {
  if (room) archiveRoom(local, room, false);
  return read(local, binding).flatMap(m => (m.images ?? []).map(({ mediaId, sha256, mime, caption }) => ({
    mediaId, sha256, mime, authorId: m.ownerPeerId ?? m.authorId,
    authorName: m.authorName || (m.role === 'owner' ? '主人' : '邻居'), at: m.sentAt,
    ...(caption && { caption }),
  })));
}

export function activityArchive(local: Area, binding: ActivityBinding, offset = 0, limit = 10) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new Error('非法分页');
  }
  const rows = read(local, binding);
  return { total: rows.length, messages: rows.slice(offset, offset + limit) };
}

// 客机可能中途入席或漏收消息，按实际收到的文件枚举，不能依赖连续序号或快照窗口。
export function archiveRoom(local: Area, room: LoungeRoomState, closing: boolean) {
  if (!room.binding) return;
  const folder = 'rooms/' + uuid(room.roomId) + '/history';
  const files = local.list(folder).filter(name => /^[1-9]\d*\.json$/.test(name));
  if (!files.length && !room.messages.length) return;
  const rows = read(local, room.binding);
  const seen = new Set(rows.map(m => m.id));
  const bySeq = new Map(room.messages.map(m => [m.roomSeq, m]));
  for (const file of files) {
    const message = local.read<PublicMessage | null>(folder + '/' + file, null);
    if (message) bySeq.set(message.roomSeq, message);
  }
  const count = rows.length;
  for (const message of [...bySeq.values()].sort((a, b) => a.roomSeq - b.roomSeq)) {
    if (seen.has(message.id)) continue;
    const event = project({ kind: 'message', roomId: room.roomId, message });
    if (event.kind !== 'message') throw new Error('无效的活动消息');
    const row = event.message;
    if (!row.authorName && row.role === 'companion') {
      row.authorName = room.members.find(p => p.peerId === row.authorId)?.displayName;
    }
    rows.push({ ...row, roomSeq: rows.length + 1 });
    seen.add(row.id);
  }
  if (rows.length !== count) local.write(archivePath(room.binding), rows);
  // 先原子落盘再清理源文件。重启恢复中的活动仍需要原房间的翻页历史。
  if (closing) for (const file of files) local.remove(folder + '/' + file);
}
