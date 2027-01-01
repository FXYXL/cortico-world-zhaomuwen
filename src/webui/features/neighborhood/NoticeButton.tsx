import { useEffect, useState } from 'react';
import type { ActivityBinding, NeighborhoodMethods } from '../../../neighborhood/shared-types';
import type { WebUiPanelContext } from '../../api/types';
import { useAction } from './shared';

type Props = {
  ctx: WebUiPanelContext;
  petName?: string;
  disabled?: boolean;
  beforeSend?: () => Promise<void>;
} & (ActivityBinding | NeighborhoodMethods['neighborhood_react'][0]);

export function NoticeButton(props: Props) {
  const { ctx, kind, petName, disabled, beforeSend } = props;
  const { run, busy, problem } = useAction();
  const [sent, setSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const note = 'activityId' in props;

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown(c => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const label = note ? petName ? '✨ 请 ' + petName + ' 写感言' : '✨ 请她亲笔写感言'
    : '💬 告诉' + (petName || '她') + (kind === 'mail' || kind === 'gift' ? '，听她回一句' : '');
  return <div className="cw-stack-sm">
    <button type="button" className="cw-btn is-sm" disabled={disabled || busy || cooldown > 0} onClick={() => run(async () => {
      setSent(false);
      if (beforeSend) await beforeSend();
      if ('activityId' in props) {
        await ctx.invoke(kind === 'dining' ? 'neighborhood_dining_ask_note' : 'neighborhood_outing_ask_note',
          [{ activityId: props.activityId }]);
      } else {
        await ctx.invoke('neighborhood_react', [{ kind: props.kind, id: props.id }]);
      }
      setSent(true);
      setCooldown(8);
    })}>{cooldown > 0 ? `${label}（${cooldown}s）` : label}</button>
    {sent && <small role="status">{note ? '已请她写感言，留意桌面气泡，写完会自动记入本篇~' : '已告诉她，留意桌面气泡~'}</small>}
    {problem}
  </div>;
}
