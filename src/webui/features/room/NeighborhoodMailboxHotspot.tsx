import { Mailbox } from 'lucide-react';
import { exteriorTheme, mailboxHotspotPos3d } from '../../../room/diorama';
import type { RoomTheme } from '../../../room/types';
import type { NeighborhoodSnapshot } from '../../../neighborhood/shared-types';
import type { SceneProps } from './GuestLayer';

type Counts = Pick<NeighborhoodSnapshot, 'unreadMailCount' | 'unclaimedGiftCount'>;

export function MailBadges({ data }: { data?: Counts }) {
  return <>
    {!!data?.unreadMailCount && <span className="cw-pill tone-danger" aria-label={data.unreadMailCount + ' 封未读'}>{data.unreadMailCount}</span>}
    {!!data?.unclaimedGiftCount && <span className="cw-pill tone-warn" aria-label={data.unclaimedGiftCount + ' 份待收'}>🎁{data.unclaimedGiftCount}</span>}
  </>;
}

interface Props extends Pick<SceneProps, 'layout' | 'config' | 'project'> {
  theme: RoomTheme;
  data?: Counts;
  onOpen(): void;
}

export function NeighborhoodMailboxHotspot({ layout, config, theme, project, data, onOpen }: Props) {
  const pos3d = mailboxHotspotPos3d(layout, config?.customBlueprint?.roomSize, config?.exteriorMode,
    exteriorTheme(theme, config?.windowScenic));
  if (!pos3d) return null;
  const { x, y } = project({ pos3d, x: 0, y: 0, scale: 1 });
  const title = '邻里红邮筒 · ' + (data?.unreadMailCount ?? 0) + ' 封未读 · ' + (data?.unclaimedGiftCount ?? 0) + ' 份待收礼物';
  return <button type="button" className="cw-room-mailbox" title={title} aria-label={title}
    style={{ left: x + '%', top: y + '%' }} onPointerDown={e => e.stopPropagation()}
    onClick={e => { e.stopPropagation(); onOpen(); }}>
    <Mailbox size={19} />
    <span><MailBadges data={data} /></span>
  </button>;
}
