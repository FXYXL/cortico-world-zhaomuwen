import type { OutingPlace } from './types.ts';

/** 地点册只支持一段营业时间，保留原文另外展示。 */
export function parseBusinessHours(raw?: string): OutingPlace['hours'] | null {
  if (typeof raw !== 'string' || !raw) return null;
  const match = raw.replace(/：/g, ':').match(
    /(?<!\d)(?:24\s*小时|全天|24\/7|((?:[01]?\d|2[0-3]):[0-5]\d|24:00)\s*[-–—~～至到]\s*((?:[01]?\d|2[0-3]):[0-5]\d|24:00)(?!\d))/,
  );
  if (!match) return null;
  const clock = (s?: string) => !s || s === '24:00' ? '00:00' : s.padStart(5, '0');
  return { open: clock(match[1]), close: clock(match[2]) };
}
