/**
 * 判断一条宿主事件是不是“人说的话”。捕获层只记这个，其余都是遥测。
 * 单独成文件便于单测（不依赖 World / host）。
 */
export interface CapturableEvent {
  type?: string;
  origin?: string;
  source?: string;
  senderKey?: string;
  text?: string;
  meta?: Record<string, unknown>;
  tags?: readonly string[];
  contextDelivery?: 'deliver' | 'archive-only';
}

export function conflictsWithNeighborhood(event: CapturableEvent) {
  const type = event.type ?? '';
  if (event.contextDelivery === 'archive-only' || type === 'companion.context'
    || type.startsWith('companion.neighborhood.')) return false;
  return type.startsWith('companion.') || isHumanEvent(event);
}

/** 各世界自己的动作/通知/元事件，不算入站。 */
const SELF_KEYS = /\.(self|touch|answer)$/;

export function isHumanEvent(event: CapturableEvent): boolean {
  if (event.type?.startsWith('companion.neighborhood.') || event.meta?.neighborhood === true) return false;
  if (event.origin !== 'external' || event.tags?.some(tag => tag === 'snapshot' || tag === 'speak')) return false;
  const who = event.senderKey ?? '';
  const source = event.source ?? '';
  if (SELF_KEYS.test(who)) return false;
  if (source === 'persona' || source === 'console') return false;
  const text = (event.text ?? '').trim();
  if (!text) return false;
  if (text.startsWith('[system]') || text.startsWith('[系统]')) return false;
  if (/^\[(notice|request|meta_event)\//.test(text)) return false;
  const meta = event.meta ?? {};
  if (meta.kind === 'activity' || meta.kind === 'delivered' || meta.direction === 'outgoing' ||
    meta.direction === 'outbound' || meta.isBot === true || meta.fromSelf === true ||
    ['assistant', 'bot', 'system', 'tool'].includes(String(meta.role))) return false;
  const type = event.type || '';
  if (source === 'desktop-pet') {
    if (who === 'desktop-pet.voice') return !type || type === 'desktop-pet.speech';
    return (who === 'desktop-pet.text' || who === 'desktop-pet.chat') && (!type || type === 'desktop-pet.message');
  }
  // 2026-12-01 本地补丁：手机端（milkcoo-app）的真实输入不带 meta.role，单独放行
  if (source === 'milkcoo-app' || source === 'milkcoo_app') {
    return !type || type === 'coo_mobile.message' || type === 'message';
  }
  // 跨插件只认可结构化的用户消息；通知正文、时间戳和 senderKey 本身都不是聊天凭据。
  return Boolean(source && /(?:^|\.)(message|speech)$/.test(type) && meta.role === 'user');
}

/** 所有会话共用主人的记忆空间，桌面与其他输入端可以互相回忆。 */
export function scopeOfEvent(event: { senderKey?: string; source?: string }): string {
  void event;
  return 'main';
}
