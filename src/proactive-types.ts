/**
 * 主动开口精细化配置、能力口子与自定义规则的纯类型定义（供前后端共同引用，无 Node 依赖）。
 */
import type { TimeWindowTag, ToolStepSpec } from './life/types.ts';

export type ProactiveTriggerGroupId =
  | 'promises'
  | 'celebration'
  | 'weather'
  | 'routine'
  | 'mood'
  | 'agenda'
  | 'silence'
  | 'heartbeat';

export type ProactiveTriggerBias = 'low' | 'normal' | 'high';

export interface ProactiveTriggerSetting {
  enabled: boolean;
  bias: ProactiveTriggerBias;
}

export type ProactiveCapabilityPriority = 'optional' | 'prefer';

export interface ProactiveCapabilitySlot {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  builtin?: boolean;
  /** 适用的内置由头分类；为空表示任意主动由头均可触发。 */
  triggerGroups: ProactiveTriggerGroupId[];
  /** 适用时段；为空表示全天均可触发。 */
  timeWindows: TimeWindowTag[];
  priority: ProactiveCapabilityPriority;
  tools: ToolStepSpec[];
  promptNote: string;
}

export interface CustomProactiveRule {
  id: string;
  name: string;
  enabled: boolean;
  /** 给角色看的自然第一人称由头与引导。 */
  reason: string;
  /** 适用星期（0=周日..6=周六）；为空表示每天。 */
  days: number[];
  /** 允许触发的开始时间 HH:MM（含）。 */
  start: string;
  /** 允许触发的结束时间 HH:MM（不含，支持跨午夜）。 */
  end: string;
  /** 至少多久没聊天才触发（分钟）。 */
  minIdleMinutes: number;
  /** 同一规则触发后的冷却小时数。 */
  cooldownHours: number;
  /** 显著性（0.4–0.98），影响效用模型得分。 */
  salience: number;
  /** 是否绕过“刚聊过”打扰成本。 */
  bypassRecentChat?: boolean;
  /** 该规则专属推荐工具步骤。 */
  tools: ToolStepSpec[];
  /** 附加提示词约束（可选）。 */
  promptNote?: string;
}

export interface ProactiveConfig {
  version: 1;
  /** 久未聊天触发阈值（小时），默认 6。 */
  silenceHours: number;
  triggers: Record<ProactiveTriggerGroupId, ProactiveTriggerSetting>;
  capabilities: ProactiveCapabilitySlot[];
  customRules: CustomProactiveRule[];
}
