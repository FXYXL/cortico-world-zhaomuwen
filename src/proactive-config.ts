/**
 * 主动开口精细化配置、能力口子与自定义开口规则引擎。
 * 独立落盘至 proactive-config.json，默认行为与现行主动开口逻辑完全兼容。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TimeWindowTag, ToolStepSpec } from './life/types.ts';
import type {
  CustomProactiveRule,
  ProactiveCapabilityPriority,
  ProactiveCapabilitySlot,
  ProactiveConfig,
  ProactiveTriggerBias,
  ProactiveTriggerGroupId,
  ProactiveTriggerSetting,
} from './proactive-types.ts';
import { writeJsonAtomic } from './store.ts';
import { inWindow, localParts } from './time.ts';

export type {
  CustomProactiveRule,
  ProactiveCapabilityPriority,
  ProactiveCapabilitySlot,
  ProactiveConfig,
  ProactiveTriggerBias,
  ProactiveTriggerGroupId,
  ProactiveTriggerSetting,
};

export const PROACTIVE_TRIGGER_GROUPS: readonly {
  id: ProactiveTriggerGroupId;
  label: string;
  desc: string;
  source: string;
}[] = [
  { id: 'promises', label: '约定与挂念话头', desc: '到期约定、临期提醒与 3 天无下文的话头', source: 'memory' },
  { id: 'celebration', label: '节日、纪念日与生日', desc: '节假日、去年今日重要记忆与你的生日', source: 'social' },
  { id: 'weather', label: '天气突变关心', desc: '开始下雨、明显降温、高低温与明日天气提醒', source: 'weather' },
  { id: 'routine', label: '作息与三餐问候', desc: '刚醒来、午饭/晚饭点与 21 点睡前晚安', source: 'body' },
  { id: 'mood', label: '心情与状态分享', desc: '状态特别好想分享，或心里发闷想被陪一会儿', source: 'body' },
  { id: 'agenda', label: '日程切换冒泡', desc: '自然切入新日程片段时顺手聊一句', source: 'agenda' },
  { id: 'silence', label: '久未聊天想念', desc: '超过设定小时数没说话时，主动想念找你', source: 'social' },
  { id: 'heartbeat', label: '低频随心心跳', desc: '没有明确由头时，按空闲时长与概率偶发轻唤（需同时开启轻心跳开关）', source: 'social' },
];

const GROUP_SET = new Set<string>(PROACTIVE_TRIGGER_GROUPS.map((g) => g.id));
const WINDOW_SET = new Set<string>(['morning', 'noon', 'afternoon', 'evening', 'night']);
const HM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function defaultTriggers(): Record<ProactiveTriggerGroupId, ProactiveTriggerSetting> {
  return {
    promises: { enabled: true, bias: 'normal' },
    celebration: { enabled: true, bias: 'normal' },
    weather: { enabled: true, bias: 'normal' },
    routine: { enabled: true, bias: 'normal' },
    mood: { enabled: true, bias: 'normal' },
    agenda: { enabled: true, bias: 'normal' },
    silence: { enabled: true, bias: 'normal' },
    heartbeat: { enabled: true, bias: 'normal' },
  };
}

function defaultCapabilities(): ProactiveCapabilitySlot[] {
  return [
    {
      id: 'proactive_room_note',
      name: '顺手在小房间留纸条',
      description: '想念或久未聊天时，如果不想打扰太重，也可以顺手在小房间留张便签。',
      enabled: false,
      builtin: true,
      triggerGroups: ['silence', 'routine', 'mood'],
      timeWindows: [],
      priority: 'optional',
      tools: [{ toolName: 'companion_room', purpose: '在温馨小房间留一张纸条', argsHint: 'action="note", text="..."' }],
      promptNote: '只在觉得留张小纸条很应景时顺手调用，不必每次都留。',
    },
    {
      id: 'proactive_draw_share',
      name: '顺手拍张近照分享',
      description: '开心分享日常、换了新造型或节日问候时，可顺手拍张小照一起发给你。',
      enabled: false,
      builtin: true,
      triggerGroups: ['celebration', 'mood', 'agenda'],
      timeWindows: [],
      priority: 'optional',
      tools: [{ toolName: 'companion_draw', purpose: '按此刻状态拍一张生活近照', argsHint: 'prompt="...", situation="..."' }],
      promptNote: '确有画面感再顺手拍一张，日常纯闲聊不用强行出图。',
    },
    {
      id: 'proactive_external_channel',
      name: '外发或娱乐插件衔接',
      description: '挂接 QQ 私聊/空间、B 站伴侣、音乐等任意外部插件工具，让主动开口不止于文字。',
      enabled: false,
      builtin: true,
      triggerGroups: [],
      timeWindows: [],
      priority: 'optional',
      tools: [],
      promptNote: '从下方下拉选择已装插件的工具后开启，主动开口时会自动带给角色按需调用。',
    },
  ];
}

export function defaultProactiveConfig(): ProactiveConfig {
  return {
    version: 1,
    silenceHours: 6,
    triggers: defaultTriggers(),
    capabilities: defaultCapabilities(),
    customRules: [],
  };
}

function trimStr(raw: unknown, max: number): string {
  return typeof raw === 'string' ? raw.trim().slice(0, max) : '';
}

function clampNum(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeTools(raw: unknown): ToolStepSpec[] {
  if (!Array.isArray(raw)) return [];
  const out: ToolStepSpec[] = [];
  for (const item of raw.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const toolName = trimStr(obj.toolName, 80);
    if (!toolName) continue;
    const purpose = trimStr(obj.purpose, 160);
    const argsHint = trimStr(obj.argsHint, 200);
    out.push({ toolName, purpose, ...(argsHint ? { argsHint } : {}) });
  }
  return out;
}

function sanitizeTriggerGroups(raw: unknown): ProactiveTriggerGroupId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<ProactiveTriggerGroupId>();
  for (const item of raw) {
    if (typeof item === 'string' && GROUP_SET.has(item)) {
      seen.add(item as ProactiveTriggerGroupId);
    }
  }
  return [...seen];
}

function sanitizeTimeWindows(raw: unknown): TimeWindowTag[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<TimeWindowTag>();
  for (const item of raw) {
    if (typeof item === 'string' && WINDOW_SET.has(item)) {
      seen.add(item as TimeWindowTag);
    }
  }
  return [...seen];
}

export function sanitizeProactiveConfig(raw: unknown): ProactiveConfig {
  const base = defaultProactiveConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const obj = raw as Record<string, unknown>;

  const silenceHours = Math.round(clampNum(obj.silenceHours, 1, 48, base.silenceHours));

  const triggers = defaultTriggers();
  const rawTriggers = obj.triggers && typeof obj.triggers === 'object' && !Array.isArray(obj.triggers)
    ? (obj.triggers as Record<string, unknown>)
    : {};
  for (const g of PROACTIVE_TRIGGER_GROUPS) {
    const item = rawTriggers[g.id];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const bias = rec.bias === 'low' || rec.bias === 'high' ? rec.bias : 'normal';
    triggers[g.id] = {
      enabled: typeof rec.enabled === 'boolean' ? rec.enabled : true,
      bias,
    };
  }

  let capabilities: ProactiveCapabilitySlot[] = base.capabilities;
  if (Array.isArray(obj.capabilities)) {
    const seen = new Set<string>();
    const list: ProactiveCapabilitySlot[] = [];
    for (const item of obj.capabilities.slice(0, 24)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = trimStr(rec.id, 64);
      const name = trimStr(rec.name, 60);
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      list.push({
        id,
        name,
        description: trimStr(rec.description, 200),
        enabled: rec.enabled === true,
        ...(rec.builtin === true ? { builtin: true } : {}),
        triggerGroups: sanitizeTriggerGroups(rec.triggerGroups),
        timeWindows: sanitizeTimeWindows(rec.timeWindows),
        priority: rec.priority === 'prefer' ? 'prefer' : 'optional',
        tools: sanitizeTools(rec.tools),
        promptNote: trimStr(rec.promptNote, 320),
      });
    }
    capabilities = list;
  }

  const customRules: CustomProactiveRule[] = [];
  if (Array.isArray(obj.customRules)) {
    const seen = new Set<string>();
    for (const item of obj.customRules.slice(0, 30)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = trimStr(rec.id, 64);
      const name = trimStr(rec.name, 60);
      const reason = trimStr(rec.reason, 260);
      if (!id || !name || !reason || seen.has(id)) continue;
      seen.add(id);
      const days = Array.isArray(rec.days)
        ? [...new Set(rec.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
        : [];
      const start = typeof rec.start === 'string' && HM_RE.test(rec.start.trim()) ? rec.start.trim() : '09:00';
      const end = typeof rec.end === 'string' && HM_RE.test(rec.end.trim()) ? rec.end.trim() : '22:00';
      const promptNote = trimStr(rec.promptNote, 320);
      customRules.push({
        id,
        name,
        enabled: rec.enabled !== false,
        reason,
        days,
        start,
        end,
        minIdleMinutes: Math.round(clampNum(rec.minIdleMinutes, 0, 1440, 45)),
        cooldownHours: Math.round(clampNum(rec.cooldownHours, 1, 168, 24)),
        salience: Math.round(clampNum(rec.salience, 0.4, 0.98, 0.78) * 100) / 100,
        ...(rec.bypassRecentChat === true ? { bypassRecentChat: true } : {}),
        tools: sanitizeTools(rec.tools),
        ...(promptNote ? { promptNote } : {}),
      });
    }
  }

  return {
    version: 1,
    silenceHours,
    triggers,
    capabilities,
    customRules,
  };
}

export function proactiveConfigPath(dataDir: string): string {
  return join(dataDir, 'proactive-config.json');
}

export function readProactiveConfig(dataDir: string): ProactiveConfig {
  const path = proactiveConfigPath(dataDir);
  if (!existsSync(path)) return defaultProactiveConfig();
  try {
    return sanitizeProactiveConfig(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    return defaultProactiveConfig();
  }
}

export function writeProactiveConfig(dataDir: string, cfg: ProactiveConfig): ProactiveConfig {
  const clean = sanitizeProactiveConfig(cfg);
  writeJsonAtomic(proactiveConfigPath(dataDir), clean);
  return clean;
}

export function timeWindowForHour(hour: number): TimeWindowTag {
  if (hour >= 6 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 14) return 'noon';
  if (hour >= 14 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour < 21) return 'evening';
  return 'night';
}

export function applyTriggerBias(baseSalience: number, bias: ProactiveTriggerBias): number {
  const delta = bias === 'high' ? 0.14 : bias === 'low' ? -0.14 : 0;
  return Math.round(Math.min(0.98, Math.max(0.2, baseSalience + delta)) * 100) / 100;
}

export function resolveTriggerGroup(key: string, source: string): ProactiveTriggerGroupId | 'custom' {
  if (key.startsWith('custom:')) return 'custom';
  if (key.startsWith('thread-') || source === 'thread' || source === 'promise') return 'promises';
  if (key.startsWith('holiday:') || key.startsWith('anniversary:') || key.startsWith('birthday:')) return 'celebration';
  if (key.startsWith('weather:') || source === 'weather') return 'weather';
  if (key === 'wake' || key.startsWith('meal:') || key.startsWith('time:evening:')) return 'routine';
  if (key === 'body:low-mood' || key === 'body:high') return 'mood';
  if (key.startsWith('agenda:') || source === 'agenda') return 'agenda';
  if (key === 'social:long-silence') return 'silence';
  if (key.startsWith('heartbeat:')) return 'heartbeat';
  if (source === 'memory') return 'promises';
  return 'mood';
}

const WEEKDAY_INDEX: Record<string, number> = {
  周日: 0, 星期日: 0, 星期天: 0,
  周一: 1, 星期一: 1,
  周二: 2, 星期二: 2,
  周三: 3, 星期三: 3,
  周四: 4, 星期四: 4,
  周五: 5, 星期五: 5,
  周六: 6, 星期六: 6,
};

export function localWeekdayIndex(now: Date, tz: string): number {
  const p = localParts(now, tz);
  if (p.weekday in WEEKDAY_INDEX) return WEEKDAY_INDEX[p.weekday];
  return now.getDay();
}

export interface MatchedCustomRule {
  rule: CustomProactiveRule;
  key: string;
}

/** 评估当前时刻满足条件的自定义主动开口规则，按显著性降序返回。 */
export function evaluateCustomProactiveRules(
  rules: readonly CustomProactiveRule[],
  input: {
    now: Date;
    tz: string;
    lastUserAt: number | null;
    triggerSeen: Record<string, string>;
  },
): MatchedCustomRule[] {
  const p = localParts(input.now, input.tz);
  const dayIdx = localWeekdayIndex(input.now, input.tz);
  const nowMs = input.now.getTime();
  const matched: MatchedCustomRule[] = [];

  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.days.length > 0 && !rule.days.includes(dayIdx)) continue;
    if (!inWindow(p.minutes, rule.start, rule.end)) continue;
    if (rule.minIdleMinutes > 0 && input.lastUserAt !== null) {
      if (nowMs - input.lastUserAt < rule.minIdleMinutes * 60_000) continue;
    }
    const key = `custom:${rule.id}`;
    const lastAt = Date.parse(input.triggerSeen[key] ?? '');
    if (Number.isFinite(lastAt) && nowMs - lastAt < rule.cooldownHours * 3_600_000) continue;
    matched.push({ rule, key });
  }

  return matched.sort((a, b) => b.rule.salience - a.rule.salience);
}

function formatToolStep(step: ToolStepSpec): string {
  const head = step.argsHint ? `${step.toolName}（${step.argsHint}）` : step.toolName;
  return step.purpose ? `${head} — ${step.purpose}` : head;
}

/** 按命中的由头分类、时段与自定义规则，拼出极简且克制的「顺手可用动作/工具」引导段。 */
export function buildProactiveExtras(
  config: ProactiveConfig,
  input: {
    group?: ProactiveTriggerGroupId | 'custom';
    now: Date;
    tz: string;
    customRuleId?: string;
  },
): string {
  const lines: string[] = [];
  const p = localParts(input.now, input.tz);
  const win = timeWindowForHour(p.hour);

  if (input.customRuleId) {
    const rule = config.customRules.find((r) => r.id === input.customRuleId);
    if (rule) {
      if (rule.tools.length > 0) {
        lines.push(`本次开口可顺手配合的工具：${rule.tools.map(formatToolStep).join('；')}`);
      }
      if (rule.promptNote) {
        lines.push(`本次开口小约定：${rule.promptNote}`);
      }
    }
  }

  const matchedSlots = config.capabilities.filter((slot) => {
    if (!slot.enabled) return false;
    if (slot.tools.length === 0 && !slot.promptNote) return false;
    if (slot.triggerGroups.length > 0) {
      if (!input.group || input.group === 'custom' || !slot.triggerGroups.includes(input.group)) {
        return false;
      }
    }
    if (slot.timeWindows.length > 0 && !slot.timeWindows.includes(win)) return false;
    return true;
  });

  if (matchedSlots.length > 0) {
    lines.push('你此刻主动开口时，也可以按需顺手使用以下能力：');
    for (const slot of matchedSlots) {
      const tag = slot.priority === 'prefer' ? '优先可试' : '按需顺手';
      const parts: string[] = [`[${tag}] ${slot.name}`];
      if (slot.tools.length > 0) {
        parts.push(`工具：${slot.tools.map(formatToolStep).join('；')}`);
      }
      if (slot.promptNote) {
        parts.push(slot.promptNote);
      }
      lines.push(`- ${parts.join('｜')}`);
    }
  }

  return lines.join('\n');
}
