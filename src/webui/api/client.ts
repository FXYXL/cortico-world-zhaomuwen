/**
 * 面板上下文封装与通用数据辅助函数。
 */
import { createContext, useContext } from 'react';
import type {
  MemoryKind,
  MemoryRecordItem,
  MindEventItem,
  WebUiPanelContext,
} from './types';

export const PanelHostContext = createContext<WebUiPanelContext | null>(null);

export function usePanelHost(): WebUiPanelContext {
  const ctx = useContext(PanelHostContext);
  if (!ctx) {
    throw new Error('usePanelHost 必须在 PanelHostContext 内调用');
  }
  return ctx;
}

/** 情绪展示顺序与元信息。 */
export const EMO_ORDER = ['孤独', '焦虑', '疲惫', '难过', '烦躁', '开心'] as const;

export type EmotionKey = (typeof EMO_ORDER)[number] | '未标注';

export const KIND_META: Record<MemoryKind, { label: string; desc: string; tone: string }> = {
  episode: { label: '经历', desc: '发生过什么与当时的感觉', tone: 'episode' },
  fact: { label: '事实', desc: '客观记录下的信息', tone: 'fact' },
  thread: { label: '约定', desc: '说好要做或挂着的话头', tone: 'thread' },
  person: { label: '人物', desc: '关于你的习惯、性格与喜好', tone: 'person' },
  self: { label: '信念', desc: '她自己的想法与立场', tone: 'self' },
  rule: { label: '规矩', desc: '她给自己定下的约定', tone: 'rule' },
};

export const MIND_META: Record<string, { label: string; tone: string }> = {
  proactive: { label: '主动', tone: 'accent' },
  gate: { label: '被拦', tone: 'warn' },
  thought: { label: '念头', tone: 'soft' },
  trigger: { label: '触发', tone: 'info' },
  candidate: { label: '候选', tone: 'soft' },
  review: { label: '复盘', tone: 'violet' },
  followup: { label: '跟进', tone: 'info' },
  intention: { label: '意图', tone: 'accent' },
  action: { label: '动作', tone: 'ok' },
  echo: { label: '回声', tone: 'violet' },
  memory: { label: '记忆', tone: 'ok' },
  silent: { label: '静默', tone: 'muted' },
  musing: { label: '走神', tone: 'violet' },
  recap: { label: '回顾', tone: 'soft' },
  nightly: { label: '夜间整理', tone: 'soft' },
  error: { label: '异常', tone: 'danger' },
};

export const EDGE_TYPE_META: Record<string, { label: string; desc: string }> = {
  subject: { label: '同主题', desc: '围绕同一主题展开的记忆' },
  thread: { label: '约定关联', desc: '指向同一个话头或约定' },
  person: { label: '人物关联', desc: '关联到同一人物档案' },
  evidence: { label: '依据引用', desc: '信念或结论的证据出处' },
  tag: { label: '同标签', desc: '共享特定关键词标签' },
  day: { label: '同日经历', desc: '同一天同一会话内的片段' },
};

/** 将 UTC ISO 时间转为本地月/日 时:分。 */
export function formatLocalDateTime(ts: string | undefined): string {
  if (!ts) return '—';
  const d = new Date(ts);
  if (!Number.isFinite(d.getTime())) return String(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 将 UTC ISO 时间转为本地 YYYY-MM-DD。 */
export function formatLocalDayKey(ts: string | undefined): string {
  if (!ts) return '未知日期';
  const d = new Date(ts);
  if (!Number.isFinite(d.getTime())) return String(ts).slice(0, 10) || '未知日期';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 将 UTC ISO 时间转为本地 YYYY-MM。 */
export function formatLocalMonthKey(ts: string | undefined): string {
  if (!ts) return '未知月份';
  const d = new Date(ts);
  if (!Number.isFinite(d.getTime())) return '未知月份';
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月`;
}

/** 将 UTC ISO 时间转为本地 HH:mm:ss。 */
export function formatLocalClock(ts: string | undefined): string {
  if (!ts) return '';
  const d = new Date(ts);
  if (!Number.isFinite(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** 格式化日期标签为友好标题（今天 / 昨天 / M月D日 周X）。 */
export function formatFriendlyDay(dayKey: string): string {
  const match = dayKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dayKey;
  const now = new Date();
  const todayKey = formatLocalDayKey(now.toISOString());
  const yesterday = new Date(now.getTime() - 86_400_000);
  const yesterdayKey = formatLocalDayKey(yesterday.toISOString());
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const base = `${Number(match[2])} 月 ${Number(match[3])} 日 · ${weekdays[d.getDay()]}`;
  if (dayKey === todayKey) return `今天 · ${base}`;
  if (dayKey === yesterdayKey) return `昨天 · ${base}`;
  if (Number(match[1]) !== now.getFullYear()) return `${match[1]} 年 ${base}`;
  return base;
}

/** 解析自由文本 due 与今天的距离天数：正数=已过期，负数=还有几天，null=未定日期。 */
export function daysFromDue(due: string | undefined): number | null {
  if (!due) return null;
  const raw = String(due).trim();
  if (!raw) return null;
  let t = Date.parse(raw);
  if (!Number.isFinite(t)) {
    const match = raw.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (match) {
      t = Date.parse(`${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`);
    }
  }
  if (!Number.isFinite(t)) return null;
  return Math.round((Date.now() - t) / 86_400_000);
}

/** 从记录中提取用户情绪标签与强度。 */
export function pickUserEmotion(record: Pick<MemoryRecordItem, 'details'>): {
  label: string | null;
  intensity: number;
  cause: string;
} {
  const ue = record.details?.userEmotion;
  return {
    label: ue?.label ? String(ue.label) : null,
    intensity: typeof ue?.intensity === 'number' ? ue.intensity : 0,
    cause: ue?.cause ? String(ue.cause) : '',
  };
}

/**
 * 合并 5 秒内同一内容的心理活动记录（同一次思考常同时记录 thought 与 candidate），
 * 保留信息密度更高的一条，减少视觉重复。
 */
export function collapseMindEvents(events: MindEventItem[]): MindEventItem[] {
  const priority: Record<string, number> = {
    candidate: 3,
    gate: 3,
    proactive: 3,
    review: 2,
    thought: 1,
  };
  const bodyOf = (event: MindEventItem) => String(event.summary || event.text || '')
    .replace(/^(丢弃|保留|暂缓|没开口|\[shadow\][^：]*)[：:]\s*/, '')
    .trim();
  const kept: MindEventItem[] = [];
  for (const event of events) {
    const body = bodyOf(event);
    const at = Date.parse(event.ts || event.at || '');
    if (!body || !Number.isFinite(at)) {
      kept.push(event);
      continue;
    }
    const idx = kept.findIndex((item) => {
      const otherAt = Date.parse(item.ts || item.at || '');
      return bodyOf(item) === body && Number.isFinite(otherAt) && Math.abs(otherAt - at) < 5_000;
    });
    if (idx < 0) {
      kept.push(event);
    } else if ((priority[event.type] || 0) > (priority[kept[idx].type] || 0)) {
      kept[idx] = event;
    }
  }
  return kept;
}

/** 格式化字节数。 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** 清理旧版残留默认名称。 */
export function normalizeDisplayName(name: string | undefined): string {
  const clean = (name || '').trim();
  if (!clean) return '猫猫';
  return clean;
}

/** 简易错误消息提取。 */
export function toErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return String(err || '发生未知错误');
}
