import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readJournal, readJson, writeJsonAtomic } from '../store.ts';
import type { JournalComment } from './letter-types.ts';

export type { JournalComment } from './letter-types.ts';
type Notes = Record<string, JournalComment[]>;

function notesPath(dataDir: string) {
  return join(dataDir, 'life', 'journal-notes.json');
}

export function readJournalNotes(dataDir: string): Notes {
  const file = notesPath(dataDir);
  if (!existsSync(file)) return {};
  const notes = readJson<Notes | null>(file, null);
  if (!notes || typeof notes !== 'object' || Array.isArray(notes) || !Object.values(notes).every(Array.isArray)) {
    throw new Error('手记批注读取失败，已保留原文件');
  }
  return notes;
}

export function addJournalComment(dataDir: string, by: JournalComment['by'], journalTs: unknown, input: unknown) {
  const text = typeof input === 'string' ? input.trim() : '';
  if (!text || [...text].length > 600) throw new Error('悄悄话请写 1 至 600 字');
  const entries = readJournal(dataDir, Number.MAX_SAFE_INTEGER);
  const entry = by === 'companion' && !journalTs ? entries.at(-1) : entries.find(row => row.ts === journalTs);
  if (!entry?.ts || !Number.isFinite(Date.parse(entry.ts))) throw new Error('找不到这篇生活手记');
  const notes = readJournalNotes(dataDir);
  const comment: JournalComment = { id: randomUUID(), journalTs: entry.ts, by, text, at: Date.now() };
  (notes[entry.ts] ??= []).push(comment);
  writeJsonAtomic(notesPath(dataDir), notes);
  return { comment, summary: entry.text.slice(0, 120) };
}

export function deleteJournalComment(dataDir: string, journalTs: string, id: string) {
  const notes = readJournalNotes(dataDir);
  const group = notes[journalTs];
  if (!Array.isArray(group)) return false;
  const index = group.findIndex(c => c.id === id && c.by === 'owner');
  if (index < 0) return false;
  group.splice(index, 1);
  if (!group.length) delete notes[journalTs];
  writeJsonAtomic(notesPath(dataDir), notes);
  return true;
}
