import type {
  ChapterDef,
  ChapterTicks,
  ExamRecord,
  ExtraQuestion,
  FocusSession,
  SubjectDef,
  SubjectId,
} from '../types';
import { toLocalDateKey } from './countdown';

export function makeQuestionKey(sectionId: string, indexOneBased: number): string {
  return `${sectionId}_${indexOneBased}`;
}

export function makeExtraKey(extraId: string): string {
  return `x_${extraId}`;
}

export function mainCopyId(subject: SubjectId): string {
  return `main-${subject}`;
}

export function getSectionCount(
  sectionId: string,
  count: number,
  doneMap: Record<string, number>
): { done: number; total: number } {
  let done = 0;
  for (let i = 1; i <= count; i++) {
    if (doneMap[makeQuestionKey(sectionId, i)]) done += 1;
  }
  return { done, total: count };
}

export function getChapterProgress(
  chapter: ChapterDef,
  extrasForChapter: ExtraQuestion[],
  chapterTicks?: ChapterTicks
): { done: number; total: number; percentage: number } {
  const doneMap = chapterTicks?.done ?? {};
  let total = 0;
  let done = 0;

  for (const section of chapter.sections) {
    total += section.count;
    for (let i = 1; i <= section.count; i++) {
      if (doneMap[makeQuestionKey(section.id, i)]) done += 1;
    }
  }

  for (const extra of extrasForChapter) {
    total += 1;
    if (doneMap[makeExtraKey(extra.id)]) done += 1;
  }

  return {
    done,
    total,
    percentage: total > 0 ? Math.round((done / total) * 100) : 0,
  };
}

export function getSubjectProgress(
  subject: SubjectDef,
  extras: ExtraQuestion[],
  copyTicks: Record<string, ChapterTicks> | undefined,
  chapterIdFilter?: string[]
): { done: number; total: number; percentage: number } {
  const allowedChapters = chapterIdFilter
    ? subject.chapters.filter((ch) => chapterIdFilter.includes(ch.id))
    : subject.chapters;

  let done = 0;
  let total = 0;
  for (const chapter of allowedChapters) {
    const chExtras = extras.filter((e) => e.subject === subject.id && e.chapterId === chapter.id);
    const chProg = getChapterProgress(chapter, chExtras, copyTicks?.[chapter.id]);
    done += chProg.done;
    total += chProg.total;
  }

  return {
    done,
    total,
    percentage: total > 0 ? Math.round((done / total) * 100) : 0,
  };
}

export interface ActivityBuckets {
  today: number;
  yesterday: number;
  earlier: number;
  total: number;
  byDate: Record<string, number>;
}

export function computeActivityBuckets(
  ticks: Record<string, Record<string, ChapterTicks>>,
  nowMs: number = Date.now()
): ActivityBuckets {
  const todayKey = toLocalDateKey(nowMs);
  const yesterdayKey = toLocalDateKey(nowMs - 86400 * 1000);
  const byDate: Record<string, number> = {};
  let today = 0;
  let yesterday = 0;
  let earlier = 0;
  let total = 0;

  for (const copyMap of Object.values(ticks)) {
    for (const chTicks of Object.values(copyMap)) {
      for (const ts of Object.values(chTicks.done ?? {})) {
        if (typeof ts !== 'number' || ts <= 0) continue;
        const dKey = toLocalDateKey(ts);
        byDate[dKey] = (byDate[dKey] ?? 0) + 1;
        total += 1;
        if (dKey === todayKey) today += 1;
        else if (dKey === yesterdayKey) yesterday += 1;
        else earlier += 1;
      }
    }
  }

  return { today, yesterday, earlier, total, byDate };
}

export function computeStudyStreak(
  ticksByDate: Record<string, number>,
  sessions: FocusSession[],
  nowMs: number = Date.now()
): number {
  const activeDates = new Set<string>();
  for (const [date, count] of Object.entries(ticksByDate)) {
    if (count > 0) activeDates.add(date);
  }
  for (const s of sessions) {
    if (s.minutes > 0) activeDates.add(s.date);
  }

  const todayKey = toLocalDateKey(nowMs);
  const yesterdayKey = toLocalDateKey(nowMs - 86400 * 1000);

  let cursorMs = activeDates.has(todayKey)
    ? nowMs
    : activeDates.has(yesterdayKey)
    ? nowMs - 86400 * 1000
    : 0;

  if (cursorMs === 0) return 0;

  let streak = 0;
  while (true) {
    const key = toLocalDateKey(cursorMs);
    if (activeDates.has(key)) {
      streak += 1;
      cursorMs -= 86400 * 1000;
    } else {
      break;
    }
  }
  return streak;
}

export interface BadgeStatus {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
}

export function computeBadges(params: {
  totalTicks: number;
  streak: number;
  totalFocusMinutes: number;
  copiesCount: number;
  examsCount: number;
}): BadgeStatus[] {
  const { totalTicks, streak, totalFocusMinutes, copiesCount, examsCount } = params;
  return [
    {
      id: 'first-tick',
      title: 'First Step',
      description: 'Tick your first question.',
      unlocked: totalTicks >= 1,
    },
    {
      id: 'fifty-done',
      title: 'Half Century',
      description: 'Finish 50 questions across chapters.',
      unlocked: totalTicks >= 50,
    },
    {
      id: 'two-hundred',
      title: 'Syllabus Sprinter',
      description: 'Finish 200 questions.',
      unlocked: totalTicks >= 200,
    },
    {
      id: 'streak-3',
      title: 'Consistent 3',
      description: 'Study for 3 consecutive days.',
      unlocked: streak >= 3,
    },
    {
      id: 'streak-7',
      title: 'Weekly Discipline',
      description: 'Maintain a 7-day study streak.',
      unlocked: streak >= 7,
    },
    {
      id: 'focus-60',
      title: 'Deep Focus',
      description: 'Log 60 focused minutes.',
      unlocked: totalFocusMinutes >= 60,
    },
    {
      id: 'revision-copy',
      title: 'Revision Ready',
      description: 'Create a custom revision copy.',
      unlocked: copiesCount >= 1,
    },
    {
      id: 'exam-logger',
      title: 'Score Tracker',
      description: 'Record an exam result.',
      unlocked: examsCount >= 1,
    },
  ];
}

export function calculateExamTotal(marks: Record<SubjectId, number>, maxPerSubject: number): number {
  const safeMax = Math.max(1, maxPerSubject);
  const subjects: SubjectId[] = ['tamil', 'english', 'maths', 'physics', 'chemistry', 'cs'];
  return subjects.reduce((sum, sid) => {
    const val = Number(marks[sid]) || 0;
    return sum + Math.min(safeMax, Math.max(0, val));
  }, 0);
}

export function computeExamPercentage(record: ExamRecord): number {
  const maxTotal = Math.max(1, record.max) * 6;
  return Math.round((record.total / maxTotal) * 1000) / 10;
}
