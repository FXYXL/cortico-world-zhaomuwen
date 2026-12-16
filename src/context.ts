/**
 * 陪伴上下文（每轮随事件投递的“此刻”）与它的语义指纹。
 * 指纹只认会改变模型判断的字段，忽略秒级时间与文件时间戳，
 * 否则每秒都在变，去重就失效、队列会被同样的文本灌满。
 */
import type { CompanionConfig } from './config.ts';
import type { JournalEntry, Profile } from './store.ts';
import { MAIN_KEY, profileText } from './store.ts';
import {
  agendaText, moodLabel, type CompanionState,
} from './state.ts';
import { formatLocal, localParts } from './time.ts';

export interface ContextInput {
  state: CompanionState;
  profile: Profile | undefined;
  profileKey: string;
  journal: JournalEntry[];
  cfg: CompanionConfig;
  tz: string;
  now: Date;
  memory?: {
    rules: string[];
    person?: string;
    model?: string;
    selfBeliefs?: string[];
    working?: string;
    echo?: string;
    recalled?: string[];
    recalledIds?: string[];
    recent: string[];
    stableModel?: string;
    followup?: string;
    conversationStats?: string;
  };
}

/** 按总字数上限拼装规则文本，避免常驻规则无限拉长陪伴上下文。 */
function formatContextRules(rules: string[], maxCharsRaw: unknown): string {
  const cleaned = rules.map((r) => String(r ?? '').trim()).filter(Boolean);
  if (!cleaned.length) return '';
  const num = Number(maxCharsRaw);
  const maxChars = Number.isFinite(num) ? Math.max(0, Math.min(2000, Math.round(num))) : 360;
  const full = cleaned.join('；');
  if (maxChars === 0 || full.length <= maxChars) return full;
  const kept: string[] = [];
  let used = 0;
  for (const rule of cleaned) {
    const sep = kept.length ? 1 : 0;
    if (used + sep + rule.length <= maxChars - 1) {
      kept.push(rule);
      used += sep + rule.length;
    } else {
      const remain = maxChars - 1 - used - sep;
      if (remain >= 16) kept.push(rule.slice(0, remain));
      break;
    }
  }
  const joined = kept.length ? kept.join('；') : full.slice(0, Math.max(1, maxChars - 1));
  return `${joined}…`;
}

export function buildContextText(input: ContextInput): string {
  const { state, profile, tz, now } = input;
  const p = localParts(now, tz);
  const lines: string[] = ['【陪伴上下文】'];
  lines.push(`记录时间：${p.date} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')} ${p.weekday}`);
  lines.push(
    `状态：精力 ${Math.round(state.energy)}/100 · 心情 ${moodLabel(state.mood)}`,
  );
  if (state.agenda.length) lines.push(`今日：${agendaText(state.agenda, p)}`);
  const rel = profileText(profile, input.profileKey ?? MAIN_KEY);
  if (rel) lines.push(`关系：${rel}`);
  if (input.memory) {
    const snippetMax = Math.max(60, Math.min(400, Math.round(Number(input.cfg.memorySnippetChars) || 160)));
    const rulesText = formatContextRules(input.memory.rules, input.cfg.contextRulesMaxChars);
    if (rulesText) lines.push(`规则：${rulesText}`);
    if (input.memory.model) lines.push(input.memory.model);
    else if (input.memory.person) lines.push(input.memory.person);
    if (input.memory.selfBeliefs?.length) {
      lines.push(`心底默契：${input.memory.selfBeliefs.map((s) => (s.length > snippetMax ? `${s.slice(0, snippetMax)}…` : s)).join('；')}`);
    }
    const today = input.memory.working || input.memory.conversationStats;
    if (today) lines.push(`今天：${today}`);
    if (input.memory.echo) lines.push(`情绪回声：${input.memory.echo}`);
    if (input.memory.recalled?.length) {
      lines.push(`相关旧事：${input.memory.recalled.map((n) => (n.length > snippetMax ? `${n.slice(0, snippetMax)}…` : n)).join('；')}`);
    }
    if (input.memory.followup) lines.push(`待复核话头：${input.memory.followup}`);
    if (input.memory.recent.length) {
      lines.push(`最近：${input.memory.recent.map((n) => (n.length > snippetMax ? `${n.slice(0, snippetMax)}…` : n)).join('；')}`);
    }
  }
  if (input.journal.length) {
    const maxPreview = Math.max(40, Math.min(800, Math.round(Number(input.cfg.lifeJournalContextChars) || 160)));
    lines.push(`最近日记：${input.journal.map((entry) => { const short = entry.text.length > maxPreview ? `${entry.text.slice(0, maxPreview)}…` : entry.text; return `${formatLocal(entry.ts, tz)} ${entry.kind}：${short}`; }).join('；')}`);
  }
  return lines.join('\n');
}

export function contextSignature(input: ContextInput): string {
  const { state, profile, memory, tz, now } = input;
  const p = localParts(now, tz);
  // 先取整再分档，避免 80.02 掉到 79.98 时面板显示不变却误判跨档重推。
  const roundedEnergy = Math.round(state.energy);
  const energyBand = roundedEnergy < 25 ? 'low' : roundedEnergy < 35 ? 'tired' : roundedEnergy < 80 ? 'normal' : 'high';
  return JSON.stringify([
    p.date,
    energyBand,
    moodLabel(state.mood),
    state.sleeping,
    Date.parse(state.restUntil) > now.getTime(),
    // 日程切段已由生活引擎时段提醒独立告知，不单独触发完整大上下文重推；正文仍随下次状态刷新带上最新今日日程。
    profileText(profile, input.profileKey),
    input.journal.map((entry) => {
      const maxPreview = Math.max(40, Math.min(800, Math.round(Number(input.cfg.lifeJournalContextChars) || 160)));
      return [entry.ts, entry.kind, entry.text.slice(0, maxPreview)];
    }),
    memory?.rules ? formatContextRules(memory.rules.slice().sort(), input.cfg.contextRulesMaxChars) : undefined,
    // 滚动摘要、派生近况、心底默契、话题联想与渠道切换只影响下一份正文，不单独投递。
    memory?.stableModel || memory?.person,
  ]);
}

/** 一次性上下文提示指纹（情绪回声、待复核话头）：仅出现新内容时触发推送，退场变空时不重推。 */
export function contextTransientKey(input: ContextInput): string {
  const echo = input.memory?.echo?.trim() ?? '';
  const followup = input.memory?.followup?.trim() ?? '';
  if (!echo && !followup) return '';
  return JSON.stringify([echo, followup]);
}

/** 主动消息正文：给模型看的一小段“为什么现在想开口”，不给用户看。 */
export function buildProactiveText(input: {
  state: CompanionState;
  reason: string;
  now: Date;
  tz: string;
  quiet: string;
  sinceTalk: string;
}): string {
  const p = localParts(input.now, input.tz);
  const lines = [
    '【想开口】',
    `现在：${p.date} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')} ${p.weekday}`,
    `你的状态：精力 ${Math.round(input.state.energy)}/100 · 心情 ${moodLabel(input.state.mood)}`,
    `离上一次说话：${input.sinceTalk}`,
    `想开口的由头：${input.reason}`,
    '这是你自己的念头，不是对方的请求。想说什么、要不要说，都由你决定；不想说就保持安静。',
  ];
  return lines.join('\n');
}
