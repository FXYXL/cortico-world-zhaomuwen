import { useEffect, useState } from 'react';
import type { GuestPresence, VisitEmoteEvent, VisitEmoteKind } from '../../../neighborhood/shared-types';
import type { WebUiPanelContext } from '../../api/types';

export type SpriteCache = Map<string, Promise<string>>;

export const emoteLabels: Record<VisitEmoteKind, string> = {
  wave: '👋 挥挥手', closer: '💞 靠过来贴贴', tea: '🍵 递杯热茶', heart: '🫶 一起比心', cheer: '✨ 举杯干杯', chat: '💬 聊了两句',
};

export function EmoteBadge({ event, motion }: { event: VisitEmoteEvent; motion: boolean }) {
  const [delay] = useState(() => Math.min(0, event.at - Date.now()));
  const [expired, setExpired] = useState(false);
  const maxShow = event.kind === 'chat' ? 5500 : 3000;
  const end = Math.min(event.at + maxShow, event.expiresAt);
  useEffect(() => {
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, end - Date.now()));
    return () => window.clearTimeout(timer);
  }, [end]);
  if (expired || end <= Date.now()) return null;
  const label = event.kind === 'chat' && event.note
    ? `💬 ${event.note.length > 28 ? event.note.slice(0, 28) + '…' : event.note}`
    : emoteLabels[event.kind];
  return <span role="status" className="cw-visit-emote" data-motion={motion}
    style={{ animationDelay: delay + 'ms' }}>{label}</span>;
}

interface Props {
  guest: GuestPresence;
  point: { x: number; y: number; scale: number };
  ctx: WebUiPanelContext;
  cache: SpriteCache;
  opacity: number;
  motion: boolean;
  spatial: boolean;
  emote?: VisitEmoteEvent;
}

export function GuestStand({ guest, point, ctx, cache, opacity, motion, spatial, emote }: Props) {
  const { peerId, displayName, sprite, offline } = guest;
  // 自定义贴纸加载失败或撤权时回退到角色原始预设，避免鲸鱼形象误串成猫猫。
  const preset = sprite.kind === 'preset' ? sprite.preset : (sprite.fallbackPreset ?? 'cat');
  const hash = sprite.kind === 'asset' ? sprite.sha256 : '';
  const key = hash ? guest.visitId + '/' + hash : preset;
  const [image, setImage] = useState<{ key: string; url: string }>();
  const url = image?.key === key ? image.url : '';
  useEffect(() => {
    let active = true;
    async function load() {
      if (hash) {
        try {
          const data = await ctx.invoke('neighborhood_sprite_get', [{ peerId, sha256: hash }]);
          if (data.startsWith('data:image/png;base64,')) return data;
        } catch {
          // 撤销授权或读取失败时只显示原始预设形象，不锁死失败缓存。
        }
      }
      const res = await ctx.invoke<{ dataUrl?: string }>('room_preset_sprite', [preset, 'sit']);
      return res.dataUrl ?? '';
    }
    if (!cache.has(key)) {
      const pending = load().then(loaded => {
        if (!loaded) cache.delete(key);
        return loaded;
      }).catch(() => {
        cache.delete(key);
        return '';
      });
      cache.set(key, pending);
    }
    void cache.get(key)!.then(loaded => { if (active) setImage({ key, url: loaded }); });
    return () => { active = false; };
  }, [key, cache, ctx, peerId, hash, preset]);
  return <div className={'cw-room-guest-stand' + (spatial ? ' is-3d' : '')} data-action={guest.action}
    data-actor-kind="guest" data-peer-id={peerId} data-visit-id={guest.visitId} data-depth={point.y}
    data-allow-photo={guest.groupPhoto !== false && !offline && guest.action !== 'leaving'} style={{
    left: point.x + '%', top: point.y + '%', opacity: opacity * (offline ? .56 : 1),
    transform: 'translate(-50%, -94%) scale(' + point.scale + ')',
  }}>
    {emote && <EmoteBadge key={emote.emoteId} event={emote} motion={motion} />}
    <span className="cw-room-guest-name">{displayName}{offline && ' · 离线'}</span>
    {url ? <img alt={displayName} draggable={false} src={url} onError={() => setImage(undefined)} />
      : <span aria-hidden="true">{preset === 'whale' ? '🐳' : '🐱'}</span>}
  </div>;
}
