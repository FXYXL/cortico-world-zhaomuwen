import type { StudioGalleryRecord } from '../studio/imggen-types.ts';

export interface BondProfile {
  name: string;
  relation: string;
  birthday: string;
  notes: string[];
  updatedAt: string;
}

export type BondRange = '30d' | '90d' | '365d' | 'all';
export interface EmotionPoint {
  date: string;
  label: string;
  score: number;
  count: number;
  mood: string;
  highlight?: 'high' | 'low';
}

export interface BondMilestone {
  id: string;
  date: string;
  kind: 'milestone' | 'episode' | 'outing' | 'dining' | 'secret';
  title: string;
  summary: string;
  tone: string;
}

export interface BondAnalytics {
  range: BondRange;
  emotionCurve: EmotionPoint[];
  activeHours: { hour: number; count: number; ratio: number }[];
  milestoneTimeline: BondMilestone[];
  sharedWords: { word: string; count: number }[];
}

export interface YearBookPeriod {
  year?: string;
  from?: string;
  to?: string;
}

export interface YearBookInviteConfig {
  intro?: string;
  guidance?: string;
  closing?: string;
  includeStats?: boolean;
  includeOuting?: boolean;
  includeDining?: boolean;
  includeMilestones?: boolean;
  includeOwnerNote?: boolean;
  includeNeighborhood?: boolean;
}

export interface YearBookSave {
  key: string;
  title?: string;
  ownerNote?: string;
  companionNote?: string;
  companionMood?: string;
  selectedPhotoIds?: string[];
  selectedMilestoneIds?: string[];
  selectedJournalTs?: string[];
  includeNeighborhoodInExport?: boolean;
  includeNeighborhoodInInvite?: boolean;
  inviteConfig?: YearBookInviteConfig;
}

export interface YearBookNotes {
  key: string;
  title: string;
  ownerNote: string;
  companionNote: string;
  companionMood: string;
  selectedPhotoIds: string[];
  selectedMilestoneIds?: string[];
  selectedJournalTs?: string[];
  includeNeighborhoodInExport?: boolean;
  includeNeighborhoodInInvite?: boolean;
  inviteConfig?: YearBookInviteConfig;
  updatedAt: string;
}

export interface YearBookMilestoneNote {
  author: 'user' | 'companion';
  text: string;
  mood?: string;
  at?: string;
}

export interface YearBookMilestoneItem {
  id: string;
  date: string;
  title: string;
  kind?: string;
  theme?: string;
  text: string;
  notes?: YearBookMilestoneNote[];
}

export interface YearBookJournalItem {
  ts: string;
  date: string;
  kind?: string;
  text: string;
}

export interface YearBookStats {
  activeDays: number;
  daysTogether: number;
  memoryCount: number;
  journalCount: number;
  milestoneCount: number;
  fulfilledTodosCount: number;
  weatherSummary: { recordedDays: number; sunny: number; cloudy: number; rainy: number; snowy: number };
  focusMinutes?: number;
  focusSessions?: number;
}

export interface YearBookOverview extends YearBookNotes {
  from: string;
  to: string;
  availableYears: string[];
  stats: YearBookStats;
  outing: {
    total: number;
    together: number;
    solo: number;
    topPlaces: { name: string; count: number }[];
    keepsakeCount: number;
    photoCount: number;
  };
  dining: {
    total: number;
    together: number;
    cooked: number;
    topDishes: { name: string; count: number }[];
    topRated: { name: string; rating: number }[];
    secretCount: number;
    tasteMatch: number | null;
    soulFlavor: string;
  };
  highlights: {
    milestones: YearBookMilestoneItem[];
    journals: YearBookJournalItem[];
  };
  allMilestones: YearBookMilestoneItem[];
  allJournals: YearBookJournalItem[];
  selectedMilestoneIds: string[];
  selectedJournalTs: string[];
  photos: StudioGalleryRecord[];
}

export type YearBookTheme = 'cream' | 'starry';
export interface YearBookExport extends YearBookPeriod {
  format: 'html' | 'markdown';
  theme?: YearBookTheme;
  includeImages?: boolean;
  deferImages?: boolean;
  selectedPhotoIds?: string[];
  selectedMilestoneIds?: string[];
  selectedJournalTs?: string[];
  includeNeighborhood?: boolean;
  petName?: string;
}

export interface YearBookInviteRequest {
  key: string;
  prompt?: string;
  inviteConfig?: YearBookInviteConfig;
  includeNeighborhoodInInvite?: boolean;
  ownerNote?: string;
  selectedMilestoneIds?: string[];
}

export interface YearBookExportResult {
  key: string;
  format: YearBookExport['format'];
  filename: string;
  mime: string;
  content: string;
  pendingImageIds?: string[];
}

export type BondProfileSave = Partial<Pick<BondProfile, 'name' | 'relation' | 'birthday' | 'notes'>>;

export interface BondPanelMethods {
  bond_profile_save: [BondProfileSave, { ok: true; profile: BondProfile }];
  bond_analytics: [{ range?: BondRange }, BondAnalytics];
  life_year_book_overview: [YearBookPeriod, YearBookOverview];
  life_year_book_save: [YearBookSave, { ok: true; notes: YearBookNotes }];
  life_year_book_invite_preview: [YearBookInviteRequest, { text: string; defaultConfig: Required<YearBookInviteConfig> }];
  life_year_book_invite: [YearBookInviteRequest, { ok: boolean; delivered: boolean; cardId: string; invitedAt: number }];
  life_year_book_export: [YearBookExport, YearBookExportResult];
}
