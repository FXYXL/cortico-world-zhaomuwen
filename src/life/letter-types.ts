export const LETTER_PAPERS = ['cream', 'sakura', 'starry', 'kraft'] as const;
export const LETTER_SEALS = ['wax_red', 'star', 'heart', 'cat', 'whale'] as const;
export type LetterPaperStyle = typeof LETTER_PAPERS[number];
export type LetterSealStyle = typeof LETTER_SEALS[number];

export interface LetterRecord {
  id: string;
  kind: 'letter' | 'capsule';
  from: 'owner' | 'companion';
  title: string;
  body: string;
  paper: LetterPaperStyle;
  seal: LetterSealStyle;
  photoGalleryIds?: string[];
  replyToId?: string;
  createdAt: number;
  readAt?: number;
  unlockAt?: number;
  unlockDate?: string;
  unlockHint?: string;
  unlockedAt?: number;
  notifiedDueAt?: number;
}

export interface LetterView extends LetterRecord {
  locked: boolean;
  due: boolean;
  daysLeft?: number;
  remainingText?: string;
  localTime: string;
}

export interface JournalComment {
  id: string;
  journalTs: string;
  by: 'owner' | 'companion';
  text: string;
  at: number;
}
