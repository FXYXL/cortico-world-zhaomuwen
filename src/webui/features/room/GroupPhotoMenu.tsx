import { useEffect, useRef, useState } from 'react';
import type { GuestPresence } from '../../../neighborhood/shared-types';

interface Props {
  guests: GuestPresence[];
  close(): void;
  closer: boolean;
  preview(value: boolean): void;
  shoot(includeBubbles: boolean): void;
  busy: boolean;
}

export function GroupPhotoMenu({ guests, close, closer, preview, shoot, busy }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [bubbles, setBubbles] = useState(false);
  const allowedGuests = guests.filter(g => g.groupPhoto !== false);
  const blockedGuests = guests.filter(g => g.groupPhoto === false);
  const soloOnly = allowedGuests.length === 0;
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={dialog} className="cw-group-photo cw-stack-sm" aria-label="同框拍立得"
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}
    onKeyDown={e => e.stopPropagation()}>
    <strong>{soloOnly ? '📷 单宠拍立得' : '📷 同框拍立得'}</strong>
    {!soloOnly && <>
      <div className="cw-chips">
        {[false, true].map(value => <button type="button" key={String(value)} disabled={busy}
          className={'cw-btn is-sm' + (closer === value ? ' is-primary' : '')}
          aria-pressed={closer === value} onClick={() => preview(value)}>
          {value ? '靠近贴贴合影' : '原生站位合影'}
        </button>)}
      </div>
      <label title="仅收录已验证且允许入镜的公开发言"><input type="checkbox" checked={bubbles} disabled={busy}
        onChange={e => setBubbles(e.target.checked)} /> 带上当前公开气泡</label>
    </>}
    {soloOnly && <small role="status">当前在场访客均已关闭同框合影权限，本次将仅拍摄本宠单人拍立得。</small>}
    {!soloOnly && blockedGuests.map(g => <small key={g.visitId} role="status">
      {g.displayName}已关闭同框合影权限，将不入镜
    </small>)}
    <div className="cw-chips">
      <button type="button" className="cw-btn is-sm" disabled={busy} onClick={close}>取消</button>
      <button type="button" className="cw-btn is-primary is-sm" disabled={busy}
        onClick={() => shoot(soloOnly ? false : bubbles)}>{busy ? '拍摄中…' : soloOnly ? '拍摄单宠拍立得' : '拍进时光相册'}</button>
    </div>
  </dialog>;
}
