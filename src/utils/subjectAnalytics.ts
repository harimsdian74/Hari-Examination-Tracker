import type {
  ChapterTicks,
  ExamRecord,
  ExtraQuestion,
  SubjectDef,
  SubjectId,
} from '../types';
import { getCountdownParts } from './countdown';
import {
  computeExamPercentage,
  getChapterProgress,
  getSectionCount,
  mainCopyId,
  makeExtraKey,
} from './progress';

export type ChapterStatus = 'completed' | 'in_progress' | 'not_started';

export interface SubjectSummaryRow {
  id: SubjectId;
  name: string;
  shortName: string;
  nativeName?: string;
  color: string;
  mode: 'numbered' | 'builder';
  comingSoon: boolean;
  done: number;
  total: number;
  remaining: number;
  percentage: number;
  extraCount: number;
  chaptersTotal: number;
  chaptersCompleted: number;
  chaptersInProgress: number;
  daysLeft: number | null;
  examIso: string;
  isPast: boolean;
}

export interface AllSubjectsAnalytics {
  subjects: SubjectSummaryRow[];
  activeSubjects: SubjectSummaryRow[];
  totalDone: number;
  totalQuestions: number;
  totalRemaining: number;
  overallPercentage: number;
  totalChaptersCompleted: number;
  totalChaptersTracked: number;
  mostProgressed: SubjectSummaryRow | null;
  needsFocus: SubjectSummaryRow | null;
  nextExam: SubjectSummaryRow | null;
}

export interface ChapterAnalyticsRow {
  id: string;
  number: number;
  shortLabel: string;
  title: string;
  done: number;
  total: number;
  remaining: number;
  percentage: number;
  extraCount: number;
  status: ChapterStatus;
  sectionCounts: Record<string, { label: string; done: number; total: number }>;
}

export interface SectionAnalyticsRow {
  id: string;
  label: string;
  shortLabel: string;
  done: number;
  total: number;
  remaining: number;
  percentage: number;
}

export interface SubjectDetailAnalytics {
  subject: SubjectDef;
  done: number;
  total: number;
  remaining: number;
  percentage: number;
  averageChapterPct: number;
  extraCount: number;
  chapters: ChapterAnalyticsRow[];
  sections: SectionAnalyticsRow[];
  strongestChapter: ChapterAnalyticsRow | null;
  focusChapter: ChapterAnalyticsRow | null;
  statusCounts: {
    completed: number;
    inProgress: number;
    notStarted: number;
  };
  daysLeft: number | null;
  isPast: boolean;
  examIso: string;
}

export interface ExamTrendPoint {
  id: string;
  name: string;
  shortName: string;
  month: string;
  overallPct: number;
  total: number;
  maxTotal: number;
  tamilPct: number;
  englishPct: number;
  mathsPct: number;
  physicsPct: number;
  chemistryPct: number;
  csPct: number;
}

function abbreviateSectionLabel(label: string): string {
  const clean = label.trim();
  if (clean.length <= 20) return clean;
  if (/choose the correct answer/i.test(clean)) return 'Choose Answer';
  if (/answer the following/i.test(clean)) return 'Answer Following';
  return `${clean.slice(0, 18).trimEnd()}…`;
}

export function buildAllSubjectsAnalytics(
  subjects: SubjectDef[],
  extras: ExtraQuestion[],
  ticksByCopy: Record<string, Record<string, ChapterTicks>>,
  examDates: Partial<Record<SubjectId, string>>,
  nowMs: number = Date.now()
): AllSubjectsAnalytics {
  const rows: SubjectSummaryRow[] = subjects.map((subject) => {
    const copyTicks = ticksByCopy[mainCopyId(subject.id)];
    const subjectExtras = extras.filter((e) => e.subject === subject.id);
    const examIso = examDates[subject.id] || subject.defaultExamDate;
    const countdown = getCountdownParts(examIso, nowMs);

    let done = 0;
    let total = 0;
    let chaptersCompleted = 0;
    let chaptersInProgress = 0;

    if (!subject.comingSoon) {
      for (const ch of subject.chapters) {
        const chExtras = subjectExtras.filter((e) => e.chapterId === ch.id);
        const prog = getChapterProgress(ch, chExtras, copyTicks?.[ch.id]);
        done += prog.done;
        total += prog.total;
        if (prog.total > 0 && prog.done >= prog.total) {
          chaptersCompleted += 1;
        } else if (prog.done > 0) {
          chaptersInProgress += 1;
        }
      }
    }

    const remaining = Math.max(0, total - done);
    const percentage = total > 0 ? Math.round((done / total) * 100) : 0;

    return {
      id: subject.id,
      name: subject.name,
      shortName: subject.shortName,
      nativeName: subject.nativeName,
      color: subject.color,
      mode: subject.mode,
      comingSoon: Boolean(subject.comingSoon),
      done,
      total,
      remaining,
      percentage,
      extraCount: subjectExtras.length,
      chaptersTotal: subject.chapters.length,
      chaptersCompleted,
      chaptersInProgress,
      daysLeft: countdown.isPast ? 0 : countdown.days,
      examIso,
      isPast: countdown.isPast,
    };
  });

  const activeSubjects = rows.filter((r) => !r.comingSoon);
  const totalDone = activeSubjects.reduce((s, r) => s + r.done, 0);
  const totalQuestions = activeSubjects.reduce((s, r) => s + r.total, 0);
  const totalRemaining = Math.max(0, totalQuestions - totalDone);
  const overallPercentage =
    totalQuestions > 0 ? Math.round((totalDone / totalQuestions) * 100) : 0;
  const totalChaptersCompleted = activeSubjects.reduce(
    (s, r) => s + r.chaptersCompleted,
    0
  );
  const totalChaptersTracked = activeSubjects.reduce(
    (s, r) => s + (r.total > 0 ? r.chaptersTotal : 0),
    0
  );

  const trackable = activeSubjects.filter((r) => r.total > 0);
  const mostProgressed =
    trackable.length > 0
      ? [...trackable].sort((a, b) => b.percentage - a.percentage || b.done - a.done)[0]
      : null;

  const unfinished = trackable.filter((r) => r.remaining > 0);
  const needsFocus =
    unfinished.length > 0
      ? [...unfinished].sort((a, b) => a.percentage - b.percentage || b.remaining - a.remaining)[0]
      : null;

  const upcomingExams = rows
    .filter((r) => !r.isPast && r.daysLeft !== null)
    .sort((a, b) => new Date(a.examIso).getTime() - new Date(b.examIso).getTime());
  const nextExam = upcomingExams[0] ?? null;

  return {
    subjects: rows,
    activeSubjects,
    totalDone,
    totalQuestions,
    totalRemaining,
    overallPercentage,
    totalChaptersCompleted,
    totalChaptersTracked,
    mostProgressed,
    needsFocus,
    nextExam,
  };
}

export function buildSubjectDetailAnalytics(
  subject: SubjectDef,
  extras: ExtraQuestion[],
  copyTicks: Record<string, ChapterTicks> | undefined,
  examDates: Partial<Record<SubjectId, string>>,
  chapterIdFilter?: string[],
  nowMs: number = Date.now()
): SubjectDetailAnalytics {
  const examIso = examDates[subject.id] || subject.defaultExamDate;
  const countdown = getCountdownParts(examIso, nowMs);

  const allowedChapters = chapterIdFilter
    ? subject.chapters.filter((ch) => chapterIdFilter.includes(ch.id))
    : subject.chapters;

  const sectionBuckets = new Map<string, { id: string; label: string; done: number; total: number }>();

  let totalDone = 0;
  let totalQuestions = 0;
  let extraCount = 0;
  let completed = 0;
  let inProgress = 0;
  let notStarted = 0;

  const chapters: ChapterAnalyticsRow[] = allowedChapters.map((ch) => {
    const chExtras = extras.filter(
      (e) => e.subject === subject.id && e.chapterId === ch.id
    );
    const doneMap = copyTicks?.[ch.id]?.done ?? {};
    const sectionCounts: Record<string, { label: string; done: number; total: number }> = {};

    let chDone = 0;
    let chTotal = 0;

    for (const sec of ch.sections) {
      const sc = getSectionCount(sec.id, sec.count, doneMap);
      chDone += sc.done;
      chTotal += sc.total;
      sectionCounts[sec.id] = { label: sec.label, done: sc.done, total: sc.total };

      const prev = sectionBuckets.get(sec.id);
      if (prev) {
        prev.done += sc.done;
        prev.total += sc.total;
      } else {
        sectionBuckets.set(sec.id, {
          id: sec.id,
          label: sec.label,
          done: sc.done,
          total: sc.total,
        });
      }
    }

    let chExtraDone = 0;
    for (const extra of chExtras) {
      chTotal += 1;
      extraCount += 1;
      if (doneMap[makeExtraKey(extra.id)]) {
        chDone += 1;
        chExtraDone += 1;
      }
    }

    if (chExtras.length > 0) {
      const prev = sectionBuckets.get('__extras__');
      if (prev) {
        prev.done += chExtraDone;
        prev.total += chExtras.length;
      } else {
        sectionBuckets.set('__extras__', {
          id: '__extras__',
          label: subject.mode === 'builder' ? 'Added Questions' : 'Extra Notes / Questions',
          done: chExtraDone,
          total: chExtras.length,
        });
      }
    }

    totalDone += chDone;
    totalQuestions += chTotal;

    const remaining = Math.max(0, chTotal - chDone);
    const percentage = chTotal > 0 ? Math.round((chDone / chTotal) * 100) : 0;

    let status: ChapterStatus = 'not_started';
    if (chTotal > 0 && chDone >= chTotal) {
      status = 'completed';
      completed += 1;
    } else if (chDone > 0) {
      status = 'in_progress';
      inProgress += 1;
    } else {
      notStarted += 1;
    }

    return {
      id: ch.id,
      number: ch.number,
      shortLabel: `Ch ${ch.number}`,
      title: ch.title,
      done: chDone,
      total: chTotal,
      remaining,
      percentage,
      extraCount: chExtras.length,
      status,
      sectionCounts,
    };
  });

  const sections: SectionAnalyticsRow[] = Array.from(sectionBuckets.values()).map((b) => {
    const remaining = Math.max(0, b.total - b.done);
    return {
      id: b.id,
      label: b.label,
      shortLabel: abbreviateSectionLabel(b.label),
      done: b.done,
      total: b.total,
      remaining,
      percentage: b.total > 0 ? Math.round((b.done / b.total) * 100) : 0,
    };
  });

  const withQuestions = chapters.filter((c) => c.total > 0);
  const averageChapterPct =
    withQuestions.length > 0
      ? Math.round(
          withQuestions.reduce((sum, c) => sum + c.percentage, 0) / withQuestions.length
        )
      : 0;

  const strongestChapter =
    withQuestions.some((c) => c.done > 0)
      ? [...withQuestions].sort((a, b) => b.percentage - a.percentage || b.done - a.done)[0]
      : null;

  const incomplete = withQuestions.filter((c) => c.remaining > 0);
  const focusChapter =
    incomplete.length > 0
      ? [...incomplete].sort((a, b) => a.percentage - b.percentage || b.remaining - a.remaining)[0]
      : null;

  const totalRemaining = Math.max(0, totalQuestions - totalDone);
  const percentage =
    totalQuestions > 0 ? Math.round((totalDone / totalQuestions) * 100) : 0;

  return {
    subject,
    done: totalDone,
    total: totalQuestions,
    remaining: totalRemaining,
    percentage,
    averageChapterPct,
    extraCount,
    chapters,
    sections,
    strongestChapter,
    focusChapter,
    statusCounts: { completed, inProgress, notStarted },
    daysLeft: countdown.isPast ? 0 : countdown.days,
    isPast: countdown.isPast,
    examIso,
  };
}

export function buildExamTrendData(exams: ExamRecord[]): ExamTrendPoint[] {
  const sorted = [...exams].sort((a, b) => {
    const monthCmp = (a.month || '').localeCompare(b.month || '');
    if (monthCmp !== 0) return monthCmp;
    return a.createdAt - b.createdAt;
  });

  return sorted.map((record) => {
    const safeMax = Math.max(1, record.max);
    const pct = (sid: SubjectId) => {
      const val = Number(record.marks[sid]) || 0;
      return Math.round((Math.min(safeMax, Math.max(0, val)) / safeMax) * 1000) / 10;
    };
    return {
      id: record.id,
      name: record.name,
      shortName: record.name.length > 14 ? `${record.name.slice(0, 12).trimEnd()}…` : record.name,
      month: record.month,
      overallPct: computeExamPercentage(record),
      total: record.total,
      maxTotal: safeMax * 6,
      tamilPct: pct('tamil'),
      englishPct: pct('english'),
      mathsPct: pct('maths'),
      physicsPct: pct('physics'),
      chemistryPct: pct('chemistry'),
      csPct: pct('cs'),
    };
  });
}
