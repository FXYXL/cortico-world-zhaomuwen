import { useState } from 'react';
import type { ActivityBinding, NeighborhoodImageInput } from '../../../neighborhood/shared-types';
import { Chat } from './Chat';
import type { NeighborhoodProps } from './shared';

export type ActivityControls = NeighborhoodProps & { disabled: boolean; act(work: () => Promise<unknown>): void };

export function useActivityChat(
  props: ActivityControls,
  kind: ActivityBinding['kind'],
  activityId: string,
  ownerJoined = true,
) {
  const { data, ctx, disabled, act } = props;
  const room = data.rooms.find(r => r.binding?.kind === kind && r.binding.activityId === activityId);
  const [auto, setAuto] = useState(true);
  const [images, setImages] = useState<NeighborhoodImageInput[]>([]);
  const [text, setText] = useState('');
  const [stickSignal, setStickSignal] = useState(0);
  const stickChat = () => setStickSignal(n => n + 1);
  const available = room && (room.hostId === data.identity.peerId
    || data.online.includes(room.hostId) && !data.pausedPeers?.includes(room.hostId));

  function interact(work: () => Promise<unknown>, message: string, mentionPeerIds?: string[], alwaysSpeak = false) {
    act(async () => {
      const res = await work();
      stickChat();
      if (!ownerJoined || !available || (!alwaysSpeak && !auto)) return;
      const latestRev = res && typeof res === 'object' && 'revision' in res && typeof (res as { revision?: unknown }).revision === 'number'
        ? (res as { revision: number }).revision
        : undefined;
      await ctx.invoke('neighborhood_send', [{
        roomId: room.roomId,
        text: message,
        ...(!alwaysSpeak && latestRev !== undefined ? { activityRevision: latestRev } : {}),
        ...(mentionPeerIds?.length ? { mentionPeerIds } : {}),
      }]);
      stickChat();
    });
  }

  const chat = <section className="cw-nb-chat cw-nb-activity" aria-label="现场对话">
    <header className="cw-stack-sm">
      <div className="cw-nb-between">
        <strong>{ownerJoined ? '现场对话' : '她们的现场实况'}</strong>
        {room && <small>公开给 {room.members.map(p => p.displayName).join('、')}{ownerJoined ? '、你' : ''}</small>}
      </div>
      {room ? (ownerJoined ? <label>
        <input type="checkbox" checked={auto} disabled={disabled} onChange={event => setAuto(event.target.checked)} />
        {kind === 'dining' ? '切阶段 / 做动作时顺带同步到现场对话并喊伙伴回应' : '出发 / 换站点 / 互动时顺带同步到现场对话并喊伙伴回应'}
        <small role="status">{auto ? '已开启 · 主人互动默认实时同步' : '已静音 · 仅记录动作不触发对话'}</small>
      </label> : null) : <small>等伙伴{kind === 'dining' ? '入席' : '入队'}，双方开启「允许加入客厅」后，就能在这里看到现场对话啦。</small>}
    </header>
    {room && <Chat key={room.roomId} {...props} embedded readOnly={!ownerJoined} stickSignal={stickSignal}
      readOnlyHint={kind === 'dining' ? '点上方「中途加入一起下厨 / 一起吃」后，就能直接插话与互动啦～' : '点上方「中途加入同行」后，就能直接插话、投票与互动啦～'}
      room={room} images={images} setImages={setImages} text={text} setText={setText} />}
  </section>;
  return { interact, chat, stickChat };
}
