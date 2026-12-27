import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { FocusSession, FocusRecord, FocusState, FocusStart, FocusFinish, FocusSettlement } from './focus-types.ts';
import { readJson, writeJsonAtomic } from '../store.ts';
import { localParts, minutesToHm } from '../time.ts';
import { appendDayActual } from './store.ts';

export type * from './focus-types.ts';

const minute = 60_000;
const focusFile = (dir: string) => join(dir, 'life', 'focus.json');
const clean = (value: unknown, limit: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : '';

export function readFocusState(dataDir: string): FocusState {
  const file = focusFile(dataDir);
  if (!existsSync(file)) return { active: null, history: [], updatedAt: 0 };
  const state = readJson<FocusState | null>(file, null);
  if (!state || !Array.isArray(state.history)) throw new Error('专注记录无法读取，请检查本机备份');
  return state;
}

export function writeFocusState(dataDir: string, state: FocusState, now = Date.now()) {
  state.updatedAt = now;
  writeJsonAtomic(focusFile(dataDir), state);
  return state;
}

export function startFocusSession(dataDir: string, input: FocusStart, now = Date.now()): FocusSession {
  const state = readFocusState(dataDir);
  if (state.active) throw new Error('已有一轮专注或小憩，请先结束。想暂时离开可以暂停专注。');
  const { plannedMinutes = 25, breakMinutes = 5 } = input;
  if (!Number.isInteger(plannedMinutes) || plannedMinutes < 5 || plannedMinutes > 180) {
    throw new Error('专注时长需要是 5–180 之间的整数分钟');
  }
  if (!Number.isSafeInteger(breakMinutes) || breakMinutes < 0 || !Number.isSafeInteger(now + breakMinutes * minute)) {
    throw new Error('休息时长需要是非负整数分钟');
  }
  const todoId = clean(input.todoId, 64);
  const session: FocusSession = {
    id: randomUUID(), taskTitle: clean(input.taskTitle, 120) || '一起忙正事',
    ...(todoId && { todoId }), mode: input.mode === 'free' ? 'free' : 'pomodoro',
    plannedMinutes, breakMinutes, startedAt: now, endsAt: now + plannedMinutes * minute,
    pausedTotalMs: 0, status: 'running', shieldActive: input.shieldActive !== false,
    notifyOnStart: input.notifyOnStart !== false,
  };
  state.active = session;
  writeFocusState(dataDir, state, now);
  return session;
}

export function pauseFocusSession(dataDir: string, now = Date.now()) {
  const state = readFocusState(dataDir);
  const s = state.active;
  if (s?.status !== 'running' || s.endsAt <= now) throw new Error('当前没有可暂停的专注');
  s.pausedAt = now;
  s.status = 'paused';
  writeFocusState(dataDir, state, now);
  return s;
}

export function resumeFocusSession(dataDir: string, now = Date.now()) {
  const state = readFocusState(dataDir);
  const s = state.active;
  if (s?.status !== 'paused' || s.pausedAt === undefined) throw new Error('当前没有暂停的专注');
  const gap = Math.max(0, now - s.pausedAt);
  s.endsAt += gap;
  s.pausedTotalMs += gap;
  delete s.pausedAt;
  s.status = 'running';
  writeFocusState(dataDir, state, now);
  return s;
}

function makeBreak(record: FocusRecord, duration: number, now: number): FocusSession {
  return {
    id: record.id, taskTitle: record.taskTitle, todoId: record.todoId, mode: 'pomodoro',
    plannedMinutes: record.plannedMinutes, breakMinutes: duration, startedAt: now, endsAt: now + duration * minute,
    pausedTotalMs: 0, status: 'break', shieldActive: false, notifyOnStart: false,
  };
}

// 结算条允许稍后再休息，不重新结算已经完成的那一轮。
export function startFocusBreak(dataDir: string, recordId: string, now = Date.now()) {
  const state = readFocusState(dataDir);
  const last = state.history[0];
  if (state.active || !last?.completed || last.id !== recordId) throw new Error('这轮专注已更新');
  state.active = makeBreak(last, 5, now);
  writeFocusState(dataDir, state, now);
}

export function finishFocusSession(
  dataDir: string, tz: string, options: FocusFinish = {}, now = Date.now(),
): FocusSettlement | null {
  const state = readFocusState(dataDir);
  const s = state.active;
  if (!s || s.status === 'break') return null;
  // 后台延迟唤醒时按原定截止时间归日，暂停期间不计入有效时长。
  const endedAt = s.status === 'paused' ? now : Math.min(s.endsAt, now);
  const elapsed = (s.pausedAt ?? endedAt) - s.startedAt - s.pausedTotalMs;
  const p = localParts(new Date(endedAt), tz);
  const note = clean(options.note, 300);
  const record: FocusRecord = {
    id: s.id, date: p.date, taskTitle: s.taskTitle, todoId: s.todoId, plannedMinutes: s.plannedMinutes,
    actualMinutes: Math.max(0, Math.floor(elapsed / minute)), startedAt: s.startedAt, endedAt,
    completed: options.completed !== false, ...(note && { note }),
  };
  if (record.completed) {
    appendDayActual(dataDir, record.date, {
      sourceRef: 'focus:' + record.id, at: endedAt, hm: minutesToHm(p.minutes), category: 'work',
      activity: '一起专注：' + record.taskTitle, note: [`专注 ${record.actualMinutes} 分钟`, note].filter(Boolean).join(' · '),
    });
  }
  state.history.unshift(record);
  state.active = record.completed && options.startBreak && s.breakMinutes > 0
    ? makeBreak(record, s.breakMinutes, endedAt) : null;
  writeFocusState(dataDir, state, now);
  return { session: s, record };
}

export function endFocusBreak(dataDir: string, now = Date.now()): FocusSettlement | null {
  const state = readFocusState(dataDir);
  const session = state.active;
  if (session?.status !== 'break') return null;
  state.active = null;
  writeFocusState(dataDir, state, now);
  return { session };
}

export function settleExpiredFocus(dataDir: string, tz: string, now = Date.now()): FocusSettlement | null {
  const { active } = readFocusState(dataDir);
  if (!active || active.status === 'paused' || active.endsAt > now) return null;
  return active.status === 'break' ? endFocusBreak(dataDir, now) : finishFocusSession(dataDir, tz, {}, now);
}

export function deleteFocusRecord(dataDir: string, id: string) {
  const state = readFocusState(dataDir);
  const index = state.history.findIndex(r => r.id === id);
  if (index < 0) return false;
  state.history.splice(index, 1);
  writeFocusState(dataDir, state);
  return true;
}

export function summarizeFocusRange(dataDir: string, fromDate: string, toDate: string, state = readFocusState(dataDir)) {
  const sessions = state.history.filter(r => r.date >= fromDate && r.date <= toDate);
  return {
    totalMinutes: sessions.reduce((sum, r) => sum + r.actualMinutes, 0),
    completedSessions: sessions.filter(r => r.completed).length,
    sessions,
  };
}

export function summarizeFocusByDate(dataDir: string, date: string) {
  return summarizeFocusRange(dataDir, date, date);
}

export function focusNow(active: FocusSession | null, now: number) {
  if (!active) return null;
  const { id, taskTitle, status, shieldActive, endsAt, plannedMinutes, breakMinutes } = active;
  const remainingMs = Math.max(0, endsAt - (active.pausedAt ?? now));
  return { id, taskTitle, status, shieldActive, endsAt, plannedMinutes, breakMinutes, remainingMs };
}

export function buildFocusEnvLine(dataDir: string, now = Date.now()): string {
  const s = focusNow(readFocusState(dataDir).active, now);
  if (!s || s.status === 'paused') return '';
  const left = Math.ceil(s.remainingMs / minute);
  return s.status === 'break' ? `专注小憩中（剩${left}分）`
    : `专注中：「${s.taskTitle}」（剩${left}分${s.shieldActive ? '，安静陪伴中' : ''}）`;
}
