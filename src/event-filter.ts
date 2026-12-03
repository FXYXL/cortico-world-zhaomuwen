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

/** 各世界自己的动作/通知/元事件，不算入站。 */
const SELF_KEYS = /\.(self|touch|answer)$/;

export function isHumanEvent(event: CapturableEvent): boolean {
  if (event.origin !== 'external' || event.tags?.some(tag => tag === 'snapshot' || tag === 'speak')) return false;
  const who = event.senderKey ?? '';
  const source = event.source ?? '';
  if (SELF_KEYS.test(who) || who === 'bili.together') return false;
  if (source === 'persona' || source === 'console') return false;
  if (/^(civ6-assistant|terrarium|bilibili)$/.test(source)) return false;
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
  if (source === 'qq' || source === 'onebot') {
    if (!/^\d+$/.test(who)) return false;
    // 2026-12-01 本地补丁：只认主人的号，群聊与陌生人私聊不进记忆
    if (who !== '2587509374') return false;
    // 早期 OneBot 记录缺 type，但保留了入站私聊/群聊前缀。
    return type ? /^(?:message|qq\.message|onebot\.message)$/.test(type) : /^\[(私聊|群聊|群)\]/.test(text);
  }
  // 2026-12-01 本地补丁：手机端（milkcoo-app）的真实输入不带 meta.role，单独放行
  if (source === 'milkcoo-app' || source === 'milkcoo_app') {
    return !type || type === 'coo_mobile.message' || type === 'message';
  }
  // 跨插件只认可结构化的用户消息；通知正文、时间戳和 senderKey 本身都不是聊天凭据。
  return Boolean(source && /(?:^|\.)(message|speech)$/.test(type) && meta.role === 'user');
}

/** QQ 号统一成 qq:<号>，其余沿用 senderKey/source。 */
export function scopeOfEvent(event: { senderKey?: string; source?: string }): string {
  // 2026-12-01 本地补丁：只和主人一个人相处，记忆统一放 main；
  // 原来按 qq:<号> 分域，会让「在 QQ 说的事，在桌宠查不到」。
  void event;
  return 'main';
}
