import type { PlanContextConfig } from './types.ts';

export const DEFAULT_PLAN_CONTEXT_CONFIG: PlanContextConfig = {
  sections: {
    dayTypeAndWeight: true, holidayAndSpecial: true, upcomingMilestones: true, weather: true,
    recentEmotion: true, recentMemories: true, onThisDayMemories: true, recentActuals: true,
    dueTodos: true, preferences: true, capabilityTools: true, suggestedActions: true, neighborhood: true,
  },
  limits: {
    recentMemories: 4, onThisDayMemories: 2, recentActuals: 5, dueTodos: 6,
    preferences: 4, suggestedActions: 4, upcomingMilestones: 3,
  },
  standingPrompt: '',
};

export function normalizePlanContextConfig(raw: unknown, base = DEFAULT_PLAN_CONTEXT_CONFIG): PlanContextConfig {
  const config = raw as Partial<PlanContextConfig> | null;
  const sections = { ...base.sections }, limits = { ...base.limits };
  for (const key of Object.keys(sections) as (keyof typeof sections)[]) {
    const value = config?.sections?.[key];
    if (typeof value === 'boolean') sections[key] = value;
  }
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
    const value = config?.limits?.[key];
    if (typeof value === 'number' && Number.isFinite(value)) limits[key] = Math.max(0, Math.min(20, Math.round(value)));
  }
  const prompt = typeof config?.standingPrompt === 'string' ? config.standingPrompt : base.standingPrompt;
  return { sections, limits, standingPrompt: Array.from(prompt.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim()).slice(0, 600).join('') };
}
