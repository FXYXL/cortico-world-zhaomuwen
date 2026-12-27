import type { DeferredOutingSegment } from '../outing/types.ts';

export interface FocusSession {
  id: string;
  taskTitle: string;
  todoId?: string;
  mode: 'pomodoro' | 'free';
  plannedMinutes: number;
  breakMinutes: number;
  startedAt: number;
  endsAt: number;
  pausedAt?: number;
  pausedTotalMs: number;
  status: 'running' | 'paused' | 'break';
  shieldActive: boolean;
  notifyOnStart: boolean;
  deferredSegment?: DeferredOutingSegment;
}

export interface FocusRecord {
  id: string;
  date: string;
  taskTitle: string;
  todoId?: string;
  plannedMinutes: number;
  actualMinutes: number;
  startedAt: number;
  endedAt: number;
  completed: boolean;
  note?: string;
}

export interface FocusState {
  active: FocusSession | null;
  history: FocusRecord[];
  updatedAt: number;
}

export type FocusStart = Partial<Pick<FocusSession,
  'taskTitle' | 'todoId' | 'mode' | 'plannedMinutes' | 'breakMinutes' | 'shieldActive' | 'notifyOnStart'>>;

export interface FocusFinish {
  completed?: boolean;
  startBreak?: boolean;
  note?: string;
}

export interface FocusSettlement {
  session: FocusSession;
  record?: FocusRecord;
}
