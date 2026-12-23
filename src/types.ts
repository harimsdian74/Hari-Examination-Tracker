export type SubjectId = 'tamil' | 'english' | 'maths' | 'physics' | 'chemistry' | 'cs';

export type ThemeMode = 'dark' | 'light' | 'system';
export type AccentColor = 'blue' | 'purple' | 'green' | 'orange' | 'pink';
export type TextColorMode = 'default' | 'soft' | 'warm' | 'cool';
export type FocusMode = 'short' | 'long' | 'questions';

export interface QuestionTypeDef {
  id: string;
  label: string;
  count: number;
}

export interface ChapterDef {
  id: string;
  number: number;
  title: string;
  sections: QuestionTypeDef[];
}

export interface SubjectDef {
  id: SubjectId;
  name: string;
  shortName: string;
  nativeName?: string;
  color: string;
  softColor: string;
  mode: 'numbered' | 'builder';
  comingSoon?: boolean;
  defaultExamDate: string;
  examLabel: string;
  chapters: ChapterDef[];
}

export interface SeedData {
  examYear: number;
  firstPaperDate: string;
  firstPaperLabel: string;
  subjects: SubjectDef[];
}

export interface UserProfile {
  uid: string;
  name: string;
  username: string;
  email: string;
  phone?: string;
  className: string;
  section: string;
  theme: ThemeMode;
  accent: AccentColor;
  textColor: TextColorMode;
  motion: boolean;
  examDates: Record<SubjectId, string>;
  isLocalGuest?: boolean;
  emailVerified?: boolean;
}

export interface SubjectCopy {
  id: string;
  subject: SubjectId;
  name: string;
  chapterIds: string[];
  createdAt: number;
}

export interface ChapterTicks {
  done: Record<string, number>; // questionKey -> epoch ms timestamp
}

export interface ExtraQuestion {
  id: string;
  subject: SubjectId;
  chapterId: string;
  section?: string;
  title?: string;
  name: string;
  createdAt: number;
}

export interface PlanItem {
  subject: SubjectId;
  chapterId: string;
  key: string;
  label: string;
  done: boolean;
}

export interface StudyPlan {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  subjects: SubjectId[];
  start?: string;
  end?: string;
  description: string;
  items: PlanItem[];
  createdAt: number;
}

export interface FocusSession {
  id: string;
  date: string; // YYYY-MM-DD
  mode: FocusMode;
  minutes: number;
  startedAt: number;
  questionCount?: number;
}

export interface ExamRecord {
  id: string;
  name: string;
  month: string; // YYYY-MM
  max: number;
  marks: Record<SubjectId, number>;
  total: number;
  createdAt: number;
}

export interface AppDataState {
  profile: UserProfile;
  copies: SubjectCopy[];
  // copyId -> chapterId -> ChapterTicks
  ticks: Record<string, Record<string, ChapterTicks>>;
  extras: ExtraQuestion[];
  plans: StudyPlan[];
  sessions: FocusSession[];
  exams: ExamRecord[];
}
