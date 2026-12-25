import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AnalysisJob,
  AnalyzerChapter,
  AnalyzerModelConfig,
  AnalyzerState,
  AnalyzerSubject,
  QuestionAppearance,
  RepeatedQuestionGroup,
} from '../src/types/analyzer.ts';
import {
  buildDeterministicExactGroups,
  hasConsecutiveYears,
  normalizeQuestionText,
  round2,
} from '../src/utils/paperAnalytics.ts';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_FILE = path.resolve(DATA_DIR, 'analyzer-db.json');
const SEED_FILE = path.resolve(process.cwd(), 'src/data/seed-data.json');

interface SeedSubject {
  id: string;
  name: string;
  shortName?: string;
  color?: string;
  chapters?: Array<{ id: string; number: number; title: string }>;
}

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export function resolveSafeUploadPath(storageFileName: string): string {
  const safeBase = path.basename(storageFileName);
  const target = path.resolve(UPLOADS_DIR, safeBase);
  if (!target.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid storage file path');
  }
  return target;
}

export function computeBufferSha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function createId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function getDefaultModelConfig(): AnalyzerModelConfig {
  return {
    flashModel: (process.env.GEMINI_FLASH_MODEL || 'gemini-helium').trim(),
    proModel: (process.env.GEMINI_PRO_MODEL || 'gemini-helium').trim(),
    flashThinkingLevel: 'low',
    proThinkingLevel: 'high',
    autoReanalyzeOnUpload: true,
    strictSyllabusMapping: true,
  };
}

function buildInitialSyllabusFromSeed(): { subjects: AnalyzerSubject[]; chapters: AnalyzerChapter[] } {
  const now = new Date().toISOString();
  const subjects: AnalyzerSubject[] = [];
  const chapters: AnalyzerChapter[] = [];

  try {
    if (fs.existsSync(SEED_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8')) as { subjects?: SeedSubject[] };
      for (const s of parsed.subjects ?? []) {
        subjects.push({
          id: s.id,
          name: s.name,
          code: s.shortName || s.id.slice(0, 3).toUpperCase(),
          altNames: [],
          syllabusVersion: 'TN-Class12-2025',
          color: s.color || '#3B82F6',
          defaultMaxMarks: s.id === 'physics' || s.id === 'chemistry' || s.id === 'cs' ? 70 : 90,
          createdAt: now,
          updatedAt: now,
        });

        for (const ch of s.chapters ?? []) {
          chapters.push({
            id: ch.id,
            subjectId: s.id,
            number: ch.number,
            name: ch.title,
            altNames: [],
            syllabusVersion: 'TN-Class12-2025',
            createdAt: now,
            updatedAt: now,
          });
        }
      }
    }
  } catch (err) {
    console.warn('[analyzer-store] Could not read seed syllabus:', err);
  }

  return { subjects, chapters };
}

function createEmptyState(): AnalyzerState {
  const now = new Date().toISOString();
  const { subjects, chapters } = buildInitialSyllabusFromSeed();
  return {
    version: 1,
    users: [
      {
        id: 'user-owner-admin',
        name: 'Hari (Administrator)',
        email: 'hariharan2009118@gmail.com',
        role: 'admin',
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    subjects,
    chapters,
    topics: [],
    documents: [],
    questions: [],
    appearances: [],
    repeatGroups: [],
    similarityMatches: [],
    corrections: [],
    jobs: [],
    reportHistory: [],
    modelConfig: getDefaultModelConfig(),
    lastRecalculatedAt: null,
  };
}

let cachedState: AnalyzerState | null = null;

export function loadState(): AnalyzerState {
  ensureDirs();
  if (cachedState) return cachedState;

  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AnalyzerState>;
      const base = createEmptyState();
      cachedState = {
        ...base,
        ...parsed,
        modelConfig: {
          ...base.modelConfig,
          ...(parsed.modelConfig ?? {}),
          flashModel: parsed.modelConfig?.flashModel || process.env.GEMINI_FLASH_MODEL || 'gemini-helium',
          proModel: parsed.modelConfig?.proModel || process.env.GEMINI_PRO_MODEL || 'gemini-helium',
        },
      };
      return cachedState;
    } catch (err) {
      console.error('[analyzer-store] Failed to parse DB file, initializing fresh store:', err);
    }
  }

  cachedState = createEmptyState();
  saveState(cachedState);
  return cachedState;
}

export function saveState(state: AnalyzerState): void {
  ensureDirs();
  const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
  cachedState = state;
}

/**
 * Deterministically rebuilds question appearances, exact-repeat groups, and
 * refreshes semantic repeat group aggregates after any upload, edit, or delete.
 */
export function recalculateDerivedState(state: AnalyzerState): AnalyzerState {
  const now = new Date().toISOString();
  const docById = new Map(state.documents.map((d) => [d.id, d]));
  const chapterById = new Map(state.chapters.map((c) => [c.id, c]));
  const questionById = new Map(state.questions.map((q) => [q.id, q]));

  // Keep only questions whose document still exists and sync chapter snapshot/year/paperSet
  state.questions = state.questions
    .filter((q) => docById.has(q.documentId))
    .map((q) => {
      const doc = docById.get(q.documentId)!;
      const chapter = q.chapterId ? chapterById.get(q.chapterId) : undefined;
      return {
        ...q,
        subjectId: doc.subjectId,
        academicYear: doc.academicYear,
        paperSet: doc.paperSet,
        chapterNameSnapshot: chapter ? chapter.name : q.chapterId ? q.chapterNameSnapshot : 'Unassigned',
        normalizedFingerprint: normalizeQuestionText(q.questionText),
      };
    });

  // Rebuild appearances
  const appearances: QuestionAppearance[] = state.questions
    .map((q) => {
      const doc = docById.get(q.documentId);
      if (!doc) return null;
      return {
        questionId: q.id,
        documentId: doc.id,
        documentName: doc.originalName,
        academicYear: doc.academicYear,
        examType: doc.examType,
        paperSet: doc.paperSet,
        questionNumber: q.questionNumber,
        pageNumber: q.pageNumber,
        marks: q.marks,
        questionText: q.questionText,
        chapterId: q.chapterId,
        chapterName: q.chapterId ? chapterById.get(q.chapterId)?.name ?? q.chapterNameSnapshot : 'Unassigned',
      };
    })
    .filter((a): a is QuestionAppearance => a !== null);

  state.appearances = appearances;

  // Clean up similarity matches referencing deleted questions
  state.similarityMatches = state.similarityMatches.filter(
    (m) => questionById.has(m.questionAId) && questionById.has(m.questionBId)
  );

  // Build deterministic exact-repeat groups
  const exactGroups = buildDeterministicExactGroups(
    state.questions,
    state.documents,
    state.chapters,
    state.repeatGroups,
    now
  );

  // Track exact group fingerprints so semantic groups don't duplicate them
  const exactPairs = new Set<string>();
  for (const eg of exactGroups) {
    const sorted = [...eg.questionIds].sort();
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        exactPairs.add(`${sorted[i]}::${sorted[j]}`);
      }
    }
  }

  // Refresh AI-generated semantic groups (similar / same_concept) against live questions
  const refreshedSemantic: RepeatedQuestionGroup[] = [];
  for (const grp of state.repeatGroups) {
    if (grp.category === 'exact') continue;
    const liveQs = grp.questionIds
      .map((id) => questionById.get(id))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));
    if (liveQs.length < 2) continue;

    // Skip if every pair is already in an exact group
    let allExact = true;
    const sortedIds = liveQs.map((q) => q.id).sort();
    for (let i = 0; i < sortedIds.length; i++) {
      for (let j = i + 1; j < sortedIds.length; j++) {
        if (!exactPairs.has(`${sortedIds[i]}::${sortedIds[j]}`)) {
          allExact = false;
        }
      }
    }
    if (allExact) continue;

    const grpApps: QuestionAppearance[] = liveQs
      .map((q) => {
        const doc = docById.get(q.documentId);
        if (!doc) return null;
        return {
          questionId: q.id,
          documentId: doc.id,
          documentName: doc.originalName,
          academicYear: doc.academicYear,
          examType: doc.examType,
          paperSet: doc.paperSet,
          questionNumber: q.questionNumber,
          pageNumber: q.pageNumber,
          marks: q.marks,
          questionText: q.questionText,
          chapterId: q.chapterId,
          chapterName: q.chapterId ? chapterById.get(q.chapterId)?.name ?? q.chapterNameSnapshot : 'Unassigned',
        };
      })
      .filter((a): a is QuestionAppearance => a !== null)
      .sort((a, b) => a.academicYear - b.academicYear || a.paperSet.localeCompare(b.paperSet));

    if (grpApps.length < 2) continue;

    const yearsList = [...new Set(grpApps.map((a) => a.academicYear))].sort((a, b) => a - b);
    refreshedSemantic.push({
      ...grp,
      questionIds: liveQs.map((q) => q.id),
      appearances: grpApps,
      totalAppearances: grpApps.length,
      distinctYears: yearsList.length,
      yearsList,
      consecutiveYears: hasConsecutiveYears(yearsList),
      maxMarks: Math.max(...grpApps.map((a) => a.marks)),
      avgConfidence: round2(liveQs.reduce((s, q) => s + q.confidence, 0) / liveQs.length),
      updatedAt: now,
    });
  }

  state.repeatGroups = [...exactGroups, ...refreshedSemantic];
  state.lastRecalculatedAt = now;
  return state;
}

export function appendJobLog(job: AnalysisJob, level: 'info' | 'warning' | 'error', message: string) {
  job.logs.push({
    timestamp: new Date().toISOString(),
    level,
    message,
  });
}
