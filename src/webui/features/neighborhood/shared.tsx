import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { NeighborhoodSnapshot, PublicMood, PublicPetCard } from '../../../neighborhood/shared-types';
import type { WebUiPanelContext } from '../../api/types';
import { toErrorMessage } from '../../api/client';

export const moodIcons: Record<PublicMood, string> = {
  happy: '☀', shy: '🌸', surprised: '✦', thinking: '💭', sad: '💧', love: '♡',
};

export interface NeighborhoodProps {
  ctx: WebUiPanelContext;
  data: NeighborhoodSnapshot;
  refresh(): Promise<void> | undefined;
}

export function useAction() {
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(toErrorMessage(err));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return { busy, run, problem: error && <div className="cw-nb-alert" role="alert">{error}</div> };
}

export function confirmAction(ctx: WebUiPanelContext, title: string, body: string) {
  return ctx.ui?.confirm ? ctx.ui.confirm({ title, body, danger: true }) : window.confirm(title + '\n' + body);
}

export function useSeconds(expiresAt: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    if (expiresAt <= Date.now()) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= expiresAt) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);
  return Math.max(0, Math.ceil((expiresAt - now) / 1000));
}

export function Avatar({ pet }: { pet: PublicPetCard }) {
  const hue = pet.peerId.charCodeAt(0) % 4;
  return <span className="cw-nb-avatar" data-hue={hue} aria-hidden="true">{Array.from(pet.displayName)[0] || '邻'}</span>;
}

export function CopyText({ text, label }: { text: string; label: string }) {
  const [status, setStatus] = useState<'done' | 'manual'>();
  useEffect(() => { setStatus(undefined); }, [text]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('done');
    } catch {
      setStatus('manual');
    }
  }
  return <>
    <button type="button" className="cw-btn is-sm" onClick={copy}>
      {status === 'done' ? <><Check size={14} />已复制</> : <><Copy size={14} />{label}</>}
    </button>
    {status === 'manual' && <input className="cw-input" readOnly value={text} aria-label="请手动复制" onFocus={e => e.target.select()} />}
  </>;
}
