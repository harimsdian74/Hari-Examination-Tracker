import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { attachAnalyzerAuth, requireRole } from './server/auth.ts';
import { extractQuestionsFromPdf, findSemanticRepeats, runExamAnalystChat } from './server/gemini.ts';
import {
  appendJobLog,
  computeBufferSha256,
  createId,
  loadState,
  recalculateDerivedState,
  resolveSafeUploadPath,
  saveState,
} from './server/store.ts';
import type {
  AnalysisJob,
  AnalyzerChapter,
  AnalyzerRole,
  AnalyzerState,
  AnalyzerSubject,
  AnalyzerTopic,
  ExamType,
  ExtractedQuestion,
  QuestionAppearance,
  QuestionCorrection,
  RepeatedQuestionGroup,
  ReportHistoryItem,
  ThinkingLevel,
  UploadedDocument,
} from './src/types/analyzer.ts';
import {
  buildChatGroundingContext,
  computeChapterYearMatrix,
  computeMarksDistribution,
  computeMultiYearComparison,
  computePaperTotals,
  computeRepeatedQuestionRanking,
  filterAndPaginateQuestions,
  findDuplicateDocument,
  formatMarksCategory,
  hasConsecutiveYears,
  normalizeQuestionText,
  round2,
} from './src/utils/paperAnalytics.ts';

const PORT = Number(process.env.PORT || 3000);
const MAX_PDF_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB per PDF

const VALID_EXAM_TYPES = new Set<ExamType>([
  'public',
  'half_yearly',
  'quarterly',
  'revision',
  'supplementary',
  'model',
  'unit_test',
  'other',
]);

const VALID_ROLES = new Set<AnalyzerRole>(['admin', 'teacher', 'student']);
const VALID_THINKING = new Set<ThinkingLevel>(['minimal', 'low', 'medium', 'high']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_SIZE_BYTES,
    files: 20,
  },
  fileFilter: (_req, file, cb) => {
    const isPdfMime = file.mimetype === 'application/pdf';
    const isPdfExt = file.originalname.toLowerCase().endsWith('.pdf');
    if (isPdfMime || isPdfExt) {
      cb(null, true);
    } else {
      cb(new Error(`Only PDF files are supported. Rejected: ${file.originalname}`));
    }
  },
});

function isPdfBuffer(buf: Buffer): boolean {
  if (buf.length < 5) return false;
  return buf.subarray(0, 5).toString('ascii') === '%PDF-';
}

function parseSafeYear(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1950 || n > 2100) return null;
  return n;
}

function sanitizeFilename(name: string): string {
  return path.basename(name).replace(/[^a-zA-Z0-9._\- ()]/g, '_').slice(0, 180) || 'paper.pdf';
}

function getSafeModelConfig(state: AnalyzerState) {
  return {
    ...state.modelConfig,
    geminiApiKeyConfigured: Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY.trim() !== '' &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    ),
  };
}

/**
 * Merges newly found AI semantic similarity matches into RepeatGroups
 * without destroying teacher confirmed/rejected decisions.
 */
function mergeSemanticMatchesIntoGroups(
  state: AnalyzerState,
  matches: Array<{
    newQuestionId: string;
    existingQuestionId: string;
    category: 'exact' | 'similar' | 'same_concept';
    similarityScore: number;
    reason: string;
  }>,
  modelUsed: string
) {
  const now = new Date().toISOString();
  const qById = new Map(state.questions.map((q) => [q.id, q]));
  const docById = new Map(state.documents.map((d) => [d.id, d]));
  const chapterById = new Map(state.chapters.map((c) => [c.id, c]));

  for (const m of matches) {
    const qA = qById.get(m.newQuestionId);
    const qB = qById.get(m.existingQuestionId);
    if (!qA || !qB) continue;

    // Store pairwise match record (avoid duplicates)
    const existsMatch = state.similarityMatches.some(
      (sm) =>
        (sm.questionAId === qA.id && sm.questionBId === qB.id) ||
        (sm.questionAId === qB.id && sm.questionBId === qA.id)
    );
    if (!existsMatch) {
      state.similarityMatches.push({
        id: createId('sim'),
        subjectId: qA.subjectId,
        questionAId: qA.id,
        questionBId: qB.id,
        category: m.category,
        similarityScore: round2(m.similarityScore),
        reason: m.reason,
        status: 'auto',
        modelUsed,
        createdAt: now,
      });
    }

    // If exact wording already grouped deterministically, skip duplicate semantic group
    if (m.category === 'exact' && qA.normalizedFingerprint === qB.normalizedFingerprint) continue;

    // Check if either question already belongs to a semantic group of the same category
    const existingGroup = state.repeatGroups.find(
      (g) =>
        g.category === m.category &&
        g.subjectId === qA.subjectId &&
        (g.questionIds.includes(qA.id) || g.questionIds.includes(qB.id))
    );

    if (existingGroup) {
      if (!existingGroup.questionIds.includes(qA.id)) existingGroup.questionIds.push(qA.id);
      if (!existingGroup.questionIds.includes(qB.id)) existingGroup.questionIds.push(qB.id);
      existingGroup.updatedAt = now;
    } else {
      const pairQs = [qB, qA];
      const apps: QuestionAppearance[] = pairQs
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

      const yearsList = [...new Set(apps.map((a) => a.academicYear))].sort((a, b) => a - b);
      state.repeatGroups.push({
        id: createId(`grp-${m.category}`),
        subjectId: qA.subjectId,
        chapterId: qA.chapterId ?? qB.chapterId,
        topicName: qA.topicName || qB.topicName || 'General',
        canonicalText: qB.questionText,
        category: m.category,
        status: 'auto',
        questionIds: [qB.id, qA.id],
        appearances: apps,
        totalAppearances: apps.length,
        distinctYears: yearsList.length,
        yearsList,
        consecutiveYears: hasConsecutiveYears(yearsList),
        maxMarks: Math.max(qA.marks, qB.marks),
        avgConfidence: round2(m.similarityScore),
        explanation: m.reason,
        reviewedBy: null,
        reviewedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    }
  }
}

/**
 * Processes a single uploaded PDF document using Gemini Flash for extraction
 * and Gemini Pro (configurable) for incremental semantic repeat matching.
 */
async function processSingleDocument(documentId: string, job: AnalysisJob): Promise<UploadedDocument> {
  const state = loadState();
  const doc = state.documents.find((d) => d.id === documentId);
  if (!doc) throw new Error(`Document ${documentId} not found.`);

  const subject = state.subjects.find((s) => s.id === doc.subjectId);
  if (!subject) throw new Error(`Configured subject "${doc.subjectId}" not found.`);

  const subjectChapters = state.chapters.filter((c) => c.subjectId === subject.id);
  const validChapterIds = new Set(subjectChapters.map((c) => c.id));
  const chapterById = new Map(subjectChapters.map((c) => [c.id, c]));

  const filePath = resolveSafeUploadPath(doc.storageFileName);
  if (!fs.existsSync(filePath)) {
    throw new Error('Stored PDF file is missing on disk. Please replace or re-upload the paper.');
  }

  doc.processingStatus = 'extracting';
  doc.errorMessage = null;
  doc.updatedAt = new Date().toISOString();
  job.stage = `Extracting questions from ${doc.originalName}...`;
  appendJobLog(job, 'info', `Starting PDF extraction for ${doc.originalName} (${doc.academicYear} ${doc.paperSet})`);
  saveState(state);

  try {
    const pdfBuf = fs.readFileSync(filePath);
    const pdfBase64 = pdfBuf.toString('base64');

    const extracted = await extractQuestionsFromPdf({
      pdfBase64,
      originalName: doc.originalName,
      subject,
      chapters: subjectChapters,
      academicYear: doc.academicYear,
      examType: doc.examType,
      paperSet: doc.paperSet,
      modelConfig: state.modelConfig,
    });

    doc.processingStatus = 'classifying';
    job.stage = `Structuring ${extracted.questions.length} extracted items...`;
    appendJobLog(job, 'info', `Extracted ${extracted.questions.length} items using ${extracted.modelUsed}.`);
    saveState(state);

    const now = new Date().toISOString();
    // Remove previous extracted items for this document (clean re-processing / retry)
    state.questions = state.questions.filter((q) => q.documentId !== doc.id);

    const qIdByNumber = new Map<string, string>();
    const newQuestions: ExtractedQuestion[] = [];
    const choiceGroupIds = new Set<string>();

    // First pass: create IDs and build parent lookup
    const prepared = extracted.questions.map((raw, idx) => {
      const id = createId('q');
      const qNum = String(raw.questionNumber || `${idx + 1}`).trim();
      if (!raw.isSubQuestion && qNum) {
        qIdByNumber.set(qNum.toLowerCase(), id);
      }
      return { id, raw, qNum, idx };
    });

    // Second pass: map safely against configured syllabus chapters ONLY
    for (const { id, raw, qNum, idx } of prepared) {
      const hasValidChapter = Boolean(raw.chapterId && validChapterIds.has(raw.chapterId));
      const matchedChapter = hasValidChapter ? chapterById.get(raw.chapterId!) : undefined;
      const safeCandidates = (raw.chapterCandidates ?? [])
        .filter((c) => validChapterIds.has(c.chapterId))
        .map((c) => ({
          chapterId: c.chapterId,
          chapterName: chapterById.get(c.chapterId)?.name ?? c.chapterName,
          confidence: Math.max(0, Math.min(1, Number(c.confidence) || 0)),
          reason: String(c.reason || ''),
        }));

      const parentKey = raw.parentQuestionNumber ? raw.parentQuestionNumber.trim().toLowerCase() : null;
      const parentQuestionId = raw.isSubQuestion && parentKey ? qIdByNumber.get(parentKey) ?? null : null;

      const marks = Math.max(0, Number(raw.marks) || 0);
      const confidence = Math.max(0, Math.min(1, Number(raw.confidence) || 0));
      const choiceGroupId =
        raw.isInternalChoice && raw.choiceGroupKey ? `${doc.id}::${String(raw.choiceGroupKey).trim()}` : null;
      if (choiceGroupId) choiceGroupIds.add(choiceGroupId);

      const needsReview =
        Boolean(raw.needsReview) ||
        confidence < 0.72 ||
        !hasValidChapter ||
        (marks === 0 && !raw.isSubQuestion);

      const q: ExtractedQuestion = {
        id,
        documentId: doc.id,
        subjectId: doc.subjectId,
        academicYear: doc.academicYear,
        paperSet: doc.paperSet,
        questionNumber: qNum,
        sortOrder: idx + 1,
        sectionLabel: String(raw.sectionLabel || 'General').trim(),
        questionText: String(raw.questionText || '').trim(),
        subQuestionLabel: raw.subQuestionLabel ? String(raw.subQuestionLabel).trim() : null,
        parentQuestionId,
        isSubQuestion: Boolean(raw.isSubQuestion),
        marks,
        marksCategory: formatMarksCategory(marks),
        questionType: String(raw.questionType || 'Unclassified').trim(),
        pageNumber: typeof raw.pageNumber === 'number' && raw.pageNumber > 0 ? Math.floor(raw.pageNumber) : null,
        choiceGroupId,
        choiceLabel: raw.choiceLabel ? String(raw.choiceLabel).trim() : null,
        choicePickCount: Math.max(1, Number(raw.choicePickCount) || 1),
        isInternalChoice: Boolean(raw.isInternalChoice && choiceGroupId),
        isCompulsory: !Boolean(raw.isInternalChoice && choiceGroupId),
        chapterId: hasValidChapter ? raw.chapterId! : null,
        chapterNameSnapshot: matchedChapter ? matchedChapter.name : 'Unassigned',
        chapterCandidates: safeCandidates,
        topicId: null,
        topicName: String(raw.topicName || 'General').trim(),
        confidence: round2(confidence),
        needsReview,
        reviewStatus: needsReview ? 'pending' : 'verified',
        reviewNotes: raw.reviewReason ? String(raw.reviewReason) : needsReview && !hasValidChapter ? 'Chapter could not be matched confidently to syllabus.' : '',
        normalizedFingerprint: normalizeQuestionText(String(raw.questionText || '')),
        extractedByModel: extracted.modelUsed,
        createdAt: now,
        updatedAt: now,
      };
      newQuestions.push(q);
    }

    state.questions.push(...newQuestions);
    doc.pageCount = extracted.pageCount ?? doc.pageCount;
    if (doc.officialMaxMarks === null && extracted.detectedMaxMarks && extracted.detectedMaxMarks > 0) {
      doc.officialMaxMarks = extracted.detectedMaxMarks;
      doc.officialMaxConfirmed = false;
    }

    // Recalculate exact groups immediately
    recalculateDerivedState(state);

    // Incremental semantic similarity check against existing papers of the same subject ONLY
    const existingOtherQuestions = state.questions.filter(
      (q) => q.subjectId === doc.subjectId && q.documentId !== doc.id
    );

    if (existingOtherQuestions.length > 0 && state.modelConfig.autoReanalyzeOnUpload) {
      doc.processingStatus = 'matching';
      job.stage = `Comparing ${newQuestions.length} questions against ${existingOtherQuestions.length} existing records...`;
      appendJobLog(job, 'info', `Running incremental semantic comparison against ${existingOtherQuestions.length} earlier questions.`);
      saveState(state);

      try {
        const sem = await findSemanticRepeats({
          newQuestions,
          existingQuestions: existingOtherQuestions,
          modelConfig: state.modelConfig,
        });
        mergeSemanticMatchesIntoGroups(state, sem.matches, sem.modelUsed);
        recalculateDerivedState(state);
        appendJobLog(job, 'info', `Discovered ${sem.matches.length} semantic repeat matches using ${sem.modelUsed}.`);
      } catch (semErr) {
        const msg = semErr instanceof Error ? semErr.message : String(semErr);
        appendJobLog(job, 'warning', `Semantic comparison skipped (${msg}). Exact matches were still calculated.`);
      }
    }

    const totals = computePaperTotals(doc, state.questions);
    const lowConfidenceCount = newQuestions.filter((q) => q.confidence < 0.72).length;
    const needsReviewCount = newQuestions.filter((q) => q.needsReview).length;

    doc.extractionSummary = {
      totalQuestionsExtracted: newQuestions.length,
      subQuestionsExtracted: newQuestions.filter((q) => q.isSubQuestion).length,
      lowConfidenceCount,
      needsReviewCount,
      internalChoiceGroups: choiceGroupIds.size,
      offeredMarks: totals.offeredMarks,
      maxExaminableMarks: totals.maxExaminableMarks,
      extractedAt: now,
      modelUsed: extracted.modelUsed,
    };

    doc.processingStatus =
      needsReviewCount > 0 || totals.validationStatus === 'mismatch' ? 'needs_review' : 'completed';
    doc.errorMessage = null;
    doc.updatedAt = now;
    saveState(state);
    return doc;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    doc.processingStatus = 'failed';
    doc.errorMessage = msg;
    doc.retryCount = (doc.retryCount || 0) + 1;
    doc.errorLogs.push(`${new Date().toISOString()}: ${msg}`);
    doc.updatedAt = new Date().toISOString();
    appendJobLog(job, 'error', `Failed ${doc.originalName}: ${msg}`);
    saveState(state);
    throw err;
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  // Basic security headers on API responses
  app.use('/api/analyzer', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use('/api/analyzer', attachAnalyzerAuth);

  // Health & config
  app.get('/api/analyzer/health', (_req, res) => {
    const state = loadState();
    res.json({
      ok: true,
      documentsCount: state.documents.length,
      questionsCount: state.questions.length,
      lastRecalculatedAt: state.lastRecalculatedAt,
      modelConfig: getSafeModelConfig(state),
    });
  });

  app.get('/api/analyzer/state', (req, res) => {
    const state = loadState();
    res.json({
      ...state,
      modelConfig: getSafeModelConfig(state),
      currentUser: req.analyzerAuth,
    });
  });

  app.get('/api/analyzer/config', (req, res) => {
    const state = loadState();
    res.json({
      modelConfig: getSafeModelConfig(state),
      currentUser: req.analyzerAuth,
    });
  });

  app.put('/api/analyzer/config', requireRole(['admin']), (req, res) => {
    const state = loadState();
    const { flashModel, proModel, flashThinkingLevel, proThinkingLevel, autoReanalyzeOnUpload, strictSyllabusMapping } =
      req.body ?? {};

    if (typeof flashModel === 'string' && flashModel.trim()) {
      state.modelConfig.flashModel = flashModel.trim().slice(0, 80);
    }
    if (typeof proModel === 'string' && proModel.trim()) {
      state.modelConfig.proModel = proModel.trim().slice(0, 80);
    }
    if (VALID_THINKING.has(flashThinkingLevel)) {
      state.modelConfig.flashThinkingLevel = flashThinkingLevel;
    }
    if (VALID_THINKING.has(proThinkingLevel)) {
      state.modelConfig.proThinkingLevel = proThinkingLevel;
    }
    if (typeof autoReanalyzeOnUpload === 'boolean') {
      state.modelConfig.autoReanalyzeOnUpload = autoReanalyzeOnUpload;
    }
    if (typeof strictSyllabusMapping === 'boolean') {
      state.modelConfig.strictSyllabusMapping = strictSyllabusMapping;
    }
    saveState(state);
    res.json({ modelConfig: getSafeModelConfig(state) });
  });

  // User Role Management (Admin only)
  app.get('/api/analyzer/users', requireRole(['admin', 'teacher']), (_req, res) => {
    const state = loadState();
    res.json({ users: state.users });
  });

  app.post('/api/analyzer/users', requireRole(['admin']), (req, res) => {
    const { name, email, role } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !email.includes('@')) {
      res.status(400).json({ error: 'Valid name and email are required.' });
      return;
    }
    if (!VALID_ROLES.has(role)) {
      res.status(400).json({ error: 'Role must be admin, teacher, or student.' });
      return;
    }
    const state = loadState();
    if (state.users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase())) {
      res.status(409).json({ error: 'A user with this email already exists.' });
      return;
    }
    const now = new Date().toISOString();
    const newUser = {
      id: createId('user'),
      name: name.trim().slice(0, 120),
      email: email.trim().toLowerCase().slice(0, 160),
      role: role as AnalyzerRole,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    state.users.push(newUser);
    saveState(state);
    res.status(201).json({ user: newUser });
  });

  app.patch('/api/analyzer/users/:id', requireRole(['admin']), (req, res) => {
    const state = loadState();
    const user = state.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const { name, role, active } = req.body ?? {};
    if (typeof name === 'string' && name.trim()) user.name = name.trim().slice(0, 120);
    if (VALID_ROLES.has(role)) user.role = role;
    if (typeof active === 'boolean') user.active = active;
    user.updatedAt = new Date().toISOString();
    saveState(state);
    res.json({ user });
  });

  // Subjects CRUD
  app.post('/api/analyzer/subjects', requireRole(['admin', 'teacher']), (req, res) => {
    const { name, code, altNames, syllabusVersion, color, defaultMaxMarks } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Subject name is required.' });
      return;
    }
    const state = loadState();
    const id = name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || createId('sub');
    if (state.subjects.some((s) => s.id === id)) {
      res.status(409).json({ error: 'Subject already exists.' });
      return;
    }
    const now = new Date().toISOString();
    const subject: AnalyzerSubject = {
      id,
      name: name.trim().slice(0, 100),
      code: typeof code === 'string' && code.trim() ? code.trim().toUpperCase().slice(0, 12) : id.slice(0, 3).toUpperCase(),
      altNames: Array.isArray(altNames) ? altNames.map((x) => String(x).trim()).filter(Boolean) : [],
      syllabusVersion: typeof syllabusVersion === 'string' && syllabusVersion.trim() ? syllabusVersion.trim() : 'TN-Class12-2025',
      color: typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#3B82F6',
      defaultMaxMarks: Number.isFinite(Number(defaultMaxMarks)) && Number(defaultMaxMarks) > 0 ? Number(defaultMaxMarks) : 70,
      createdAt: now,
      updatedAt: now,
    };
    state.subjects.push(subject);
    saveState(state);
    res.status(201).json({ subject });
  });

  app.patch('/api/analyzer/subjects/:id', requireRole(['admin', 'teacher']), (req, res) => {
    const state = loadState();
    const subject = state.subjects.find((s) => s.id === req.params.id);
    if (!subject) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    const { name, code, altNames, syllabusVersion, color, defaultMaxMarks } = req.body ?? {};
    if (typeof name === 'string' && name.trim()) subject.name = name.trim().slice(0, 100);
    if (typeof code === 'string' && code.trim()) subject.code = code.trim().toUpperCase().slice(0, 12);
    if (Array.isArray(altNames)) subject.altNames = altNames.map((x) => String(x).trim()).filter(Boolean);
    if (typeof syllabusVersion === 'string' && syllabusVersion.trim()) subject.syllabusVersion = syllabusVersion.trim();
    if (typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color)) subject.color = color;
    if (defaultMaxMarks !== undefined && Number.isFinite(Number(defaultMaxMarks)) && Number(defaultMaxMarks) > 0) {
      subject.defaultMaxMarks = Number(defaultMaxMarks);
    }
    subject.updatedAt = new Date().toISOString();
    saveState(state);
    res.json({ subject });
  });

  app.delete('/api/analyzer/subjects/:id', requireRole(['admin']), (req, res) => {
    const state = loadState();
    const hasDocs = state.documents.some((d) => d.subjectId === req.params.id);
    if (hasDocs) {
      res.status(409).json({ error: 'Cannot delete a subject that has uploaded question papers. Delete or reassign those papers first.' });
      return;
    }
    state.subjects = state.subjects.filter((s) => s.id !== req.params.id);
    state.chapters = state.chapters.filter((c) => c.subjectId !== req.params.id);
    state.topics = state.topics.filter((t) => t.subjectId !== req.params.id);
    saveState(state);
    res.json({ ok: true });
  });

  // Chapters & Topics CRUD
  app.post('/api/analyzer/chapters', requireRole(['admin', 'teacher']), (req, res) => {
    const { subjectId, number, name, altNames, syllabusVersion } = req.body ?? {};
    const state = loadState();
    if (!state.subjects.some((s) => s.id === subjectId)) {
      res.status(400).json({ error: 'Valid subjectId is required.' });
      return;
    }
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Chapter name is required.' });
      return;
    }
    const chNum = Math.max(1, Math.floor(Number(number) || 1));
    const now = new Date().toISOString();
    const chapter: AnalyzerChapter = {
      id: createId('ch'),
      subjectId,
      number: chNum,
      name: name.trim().slice(0, 180),
      altNames: Array.isArray(altNames) ? altNames.map((x) => String(x).trim()).filter(Boolean) : [],
      syllabusVersion: typeof syllabusVersion === 'string' && syllabusVersion.trim() ? syllabusVersion.trim() : 'TN-Class12-2025',
      createdAt: now,
      updatedAt: now,
    };
    state.chapters.push(chapter);
    recalculateDerivedState(state);
    saveState(state);
    res.status(201).json({ chapter });
  });

  app.patch('/api/analyzer/chapters/:id', requireRole(['admin', 'teacher']), (req, res) => {
    const state = loadState();
    const ch = state.chapters.find((c) => c.id === req.params.id);
    if (!ch) {
      res.status(404).json({ error: 'Chapter not found.' });
      return;
    }
    const { number, name, altNames, syllabusVersion } = req.body ?? {};
    if (number !== undefined && Number.isFinite(Number(number))) ch.number = Math.max(1, Math.floor(Number(number)));
    if (typeof name === 'string' && name.trim()) ch.name = name.trim().slice(0, 180);
    if (Array.isArray(altNames)) ch.altNames = altNames.map((x) => String(x).trim()).filter(Boolean);
    if (typeof syllabusVersion === 'string' && syllabusVersion.trim()) ch.syllabusVersion = syllabusVersion.trim();
    ch.updatedAt = new Date().toISOString();
    recalculateDerivedState(state);
    saveState(state);
    res.json({ chapter: ch });
  });

  app.delete('/api/analyzer/chapters/:id', requireRole(['admin', 'teacher']), (req, res) => {
    const state = loadState();
    const chId = req.params.id;
    state.chapters = state.chapters.filter((c) => c.id !== chId);
    state.topics = state.topics.filter((t) => t.chapterId !== chId);
    for (const q of state.questions) {
      if (q.chapterId === chId) {
        q.chapterId = null;
        q.chapterNameSnapshot = 'Unassigned';
        q.needsReview = true;
      }
    }
    recalculateDerivedState(state);
    saveState(state);
    res.json({ ok: true });
  });

  app.post('/api/analyzer/topics', requireRole(['admin', 'teacher']), (req, res) => {
    const { subjectId, chapterId, name, altNames } = req.body ?? {};
    const state = loadState();
    if (!state.chapters.some((c) => c.id === chapterId)) {
      res.status(400).json({ error: 'Valid chapterId is required.' });
      return;
    }
    if (typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Topic name is required.' });
      return;
    }
    const now = new Date().toISOString();
    const topic: AnalyzerTopic = {
      id: createId('top'),
      subjectId,
      chapterId,
      name: name.trim().slice(0, 140),
      altNames: Array.isArray(altNames) ? altNames.map((x) => String(x).trim()).filter(Boolean) : [],
      createdAt: now,
      updatedAt: now,
    };
    state.topics.push(topic);
    saveState(state);
    res.status(201).json({ topic });
  });

  app.delete('/api/analyzer/topics/:id', requireRole(['admin', 'teacher']), (req, res) => {
    const state = loadState();
    state.topics = state.topics.filter((t) => t.id !== req.params.id);
    saveState(state);
    res.json({ ok: true });
  });

  // Multi-PDF Upload with SHA-256 Duplicate Detection
  app.post(
    '/api/analyzer/documents/upload',
    requireRole(['admin', 'teacher']),
    upload.array('files', 20),
    (req, res) => {
      const files = (req.files as Express.Multer.File[]) ?? [];
      if (files.length === 0) {
        res.status(400).json({ error: 'Please select at least one PDF question paper to upload.' });
        return;
      }

      const state = loadState();
      let metadataList: Array<{
        subjectId?: string;
        academicYear?: number | string;
        examType?: string;
        paperSet?: string;
        sessionLabel?: string;
        syllabusVersion?: string;
        officialMaxMarks?: number | string | null;
        officialMaxConfirmed?: boolean;
      }> = [];

      if (typeof req.body?.metadata === 'string') {
        try {
          const parsed = JSON.parse(req.body.metadata);
          if (Array.isArray(parsed)) metadataList = parsed;
        } catch {
          res.status(400).json({ error: 'Invalid metadata JSON.' });
          return;
        }
      }

      const created: UploadedDocument[] = [];
      const duplicates: Array<{ fileName: string; existingDocumentId: string; existingName: string; year: number }> = [];
      const rejected: Array<{ fileName: string; reason: string }> = [];

      const now = new Date().toISOString();

      files.forEach((file, idx) => {
        if (!isPdfBuffer(file.buffer)) {
          rejected.push({ fileName: file.originalname, reason: 'File is not a valid PDF document (invalid header).' });
          return;
        }

        const sha256 = computeBufferSha256(file.buffer);
        const dup = findDuplicateDocument(state.documents, sha256);
        if (dup) {
          duplicates.push({
            fileName: file.originalname,
            existingDocumentId: dup.id,
            existingName: dup.originalName,
            year: dup.academicYear,
          });
          return;
        }

        const meta = metadataList[idx] ?? metadataList[0] ?? {};
        const subjectId =
          typeof meta.subjectId === 'string' && state.subjects.some((s) => s.id === meta.subjectId)
            ? meta.subjectId
            : state.subjects[0]?.id ?? 'physics';

        const parsedYear = parseSafeYear(meta.academicYear) ?? new Date().getFullYear();
        const examType: ExamType = VALID_EXAM_TYPES.has(meta.examType as ExamType)
          ? (meta.examType as ExamType)
          : 'public';
        const paperSet = typeof meta.paperSet === 'string' && meta.paperSet.trim() ? meta.paperSet.trim().slice(0, 40) : 'Set A';
        const sessionLabel = typeof meta.sessionLabel === 'string' ? meta.sessionLabel.trim().slice(0, 60) : '';
        const subject = state.subjects.find((s) => s.id === subjectId);
        const syllabusVersion =
          typeof meta.syllabusVersion === 'string' && meta.syllabusVersion.trim()
            ? meta.syllabusVersion.trim()
            : subject?.syllabusVersion || 'TN-Class12-2025';
        const officialMaxRaw = meta.officialMaxMarks;
        const officialMaxMarks =
          officialMaxRaw !== null && officialMaxRaw !== undefined && officialMaxRaw !== '' && Number(officialMaxRaw) > 0
            ? Number(officialMaxRaw)
            : null;

        const docId = createId('doc');
        const storageFileName = `${docId}.pdf`;
        const safePath = resolveSafeUploadPath(storageFileName);
        fs.writeFileSync(safePath, file.buffer);

        const doc: UploadedDocument = {
          id: docId,
          fileName: sanitizeFilename(file.originalname),
          originalName: file.originalname.slice(0, 200),
          storageFileName,
          mimeType: 'application/pdf',
          fileSizeBytes: file.size,
          sha256,
          subjectId,
          academicYear: parsedYear,
          examType,
          paperSet,
          sessionLabel,
          syllabusVersion,
          officialMaxMarks,
          officialMaxConfirmed: Boolean(officialMaxMarks && meta.officialMaxConfirmed),
          pageCount: null,
          processingStatus: 'uploaded',
          errorMessage: null,
          errorLogs: [],
          retryCount: 0,
          extractionSummary: null,
          uploadedBy: req.analyzerAuth?.name || 'Teacher',
          uploadedAt: now,
          updatedAt: now,
        };

        state.documents.push(doc);
        created.push(doc);
      });

      saveState(state);
      res.status(created.length > 0 ? 201 : 200).json({
        created,
        duplicates,
        rejected,
      });
    }
  );

  // Serve original PDF safely for side-by-side teacher/student verification
  app.get('/api/analyzer/documents/:id/file', (req, res) => {
    const state = loadState();
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    try {
      const filePath = resolveSafeUploadPath(doc.storageFileName);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'PDF binary missing on server.' });
        return;
      }
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${sanitizeFilename(doc.originalName)}"`);
      fs.createReadStream(filePath).pipe(res);
    } catch {
      res.status(400).json({ error: 'Invalid file path.' });
    }
  });

  // Update document metadata (year, subject, examType, paperSet, official max)
  app.patch('/api/analyzer/documents/:id', requireRole(['admin', 'teacher']), (req, res) => {
    const state = loadState();
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    const { subjectId, academicYear, examType, paperSet, sessionLabel, syllabusVersion, officialMaxMarks, officialMaxConfirmed } =
      req.body ?? {};

    if (typeof subjectId === 'string' && state.subjects.some((s) => s.id === subjectId)) {
      doc.subjectId = subjectId;
    }
    if (academicYear !== undefined) {
      const y = parseSafeYear(academicYear);
      if (!y) {
        res.status(400).json({ error: 'Academic year must be a valid integer between 1950 and 2100.' });
        return;
      }
      doc.academicYear = y;
    }
    if (VALID_EXAM_TYPES.has(examType)) doc.examType = examType;
    if (typeof paperSet === 'string' && paperSet.trim()) doc.paperSet = paperSet.trim().slice(0, 40);
    if (typeof sessionLabel === 'string') doc.sessionLabel = sessionLabel.trim().slice(0, 60);
    if (typeof syllabusVersion === 'string' && syllabusVersion.trim()) doc.syllabusVersion = syllabusVersion.trim();
    if (officialMaxMarks !== undefined) {
      doc.officialMaxMarks =
        officialMaxMarks === null || officialMaxMarks === ''
          ? null
          : Number.isFinite(Number(officialMaxMarks)) && Number(officialMaxMarks) > 0
            ? Number(officialMaxMarks)
            : doc.officialMaxMarks;
    }
    if (typeof officialMaxConfirmed === 'boolean') doc.officialMaxConfirmed = officialMaxConfirmed;

    doc.updatedAt = new Date().toISOString();
    recalculateDerivedState(state);
    saveState(state);
    res.json({ document: doc, totals: computePaperTotals(doc, state.questions) });
  });

  // Replace existing PDF file while preserving ID/metadata
  app.post(
    '/api/analyzer/documents/:id/replace',
    requireRole(['admin', 'teacher']),
    upload.single('file'),
    (req, res) => {
      const state = loadState();
      const doc = state.documents.find((d) => d.id === req.params.id);
      if (!doc) {
        res.status(404).json({ error: 'Document not found.' });
        return;
      }
      const file = req.file;
      if (!file || !isPdfBuffer(file.buffer)) {
        res.status(400).json({ error: 'Please provide a valid PDF file.' });
        return;
      }
      const sha256 = computeBufferSha256(file.buffer);
      const dup = findDuplicateDocument(state.documents, sha256, doc.id);
      if (dup) {
        res.status(409).json({
          error: `This PDF is identical to existing document "${dup.originalName}" (${dup.academicYear}).`,
        });
        return;
      }

      const filePath = resolveSafeUploadPath(doc.storageFileName);
      fs.writeFileSync(filePath, file.buffer);

      doc.originalName = file.originalname.slice(0, 200);
      doc.fileName = sanitizeFilename(file.originalname);
      doc.fileSizeBytes = file.size;
      doc.sha256 = sha256;
      doc.processingStatus = 'uploaded';
      doc.errorMessage = null;
      doc.extractionSummary = null;
      doc.updatedAt = new Date().toISOString();

      // Remove stale extracted questions until re-processed
      state.questions = state.questions.filter((q) => q.documentId !== doc.id);
      recalculateDerivedState(state);
      saveState(state);
      res.json({ document: doc });
    }
  );

  // Delete document and cascade cleanly
  app.delete('/api/analyzer/documents/:id', requireRole(['admin', 'teacher']), (req, res) => {
    const state = loadState();
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    try {
      const filePath = resolveSafeUploadPath(doc.storageFileName);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch (err) {
      console.warn('[analyzer] Failed removing PDF file:', err);
    }

    state.documents = state.documents.filter((d) => d.id !== doc.id);
    state.questions = state.questions.filter((q) => q.documentId !== doc.id);
    state.corrections = state.corrections.filter((c) => c.documentId !== doc.id);
    recalculateDerivedState(state);
    saveState(state);
    res.json({ ok: true });
  });

  // Process single document via Gemini (supports retry)
  app.post('/api/analyzer/documents/:id/process', requireRole(['admin', 'teacher']), async (req, res) => {
    const state = loadState();
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    const job: AnalysisJob = {
      id: createId('job'),
      type: 'extract_document',
      documentIds: [doc.id],
      status: 'running',
      stage: `Queued ${doc.originalName}`,
      progressPct: 10,
      processedCount: 0,
      totalCount: 1,
      errorMessage: null,
      logs: [],
      startedAt: new Date().toISOString(),
      completedAt: null,
    };
    state.jobs.unshift(job);
    if (state.jobs.length > 40) state.jobs = state.jobs.slice(0, 40);
    saveState(state);

    try {
      const updatedDoc = await processSingleDocument(doc.id, job);
      job.status = 'completed';
      job.progressPct = 100;
      job.processedCount = 1;
      job.stage = 'Completed';
      job.completedAt = new Date().toISOString();
      saveState(state);
      res.json({ document: updatedDoc, job });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      job.status = 'failed';
      job.errorMessage = msg;
      job.stage = 'Failed';
      job.completedAt = new Date().toISOString();
      saveState(state);
      res.status(502).json({ error: msg, job });
    }
  });

  // Batch process multiple documents sequentially
  app.post('/api/analyzer/documents/process-batch', requireRole(['admin', 'teacher']), async (req, res) => {
    const { documentIds } = req.body ?? {};
    const state = loadState();
    const targetIds: string[] = Array.isArray(documentIds) && documentIds.length > 0
      ? documentIds.filter((id: unknown) => typeof id === 'string' && state.documents.some((d) => d.id === id))
      : state.documents.filter((d) => d.processingStatus === 'uploaded' || d.processingStatus === 'failed').map((d) => d.id);

    if (targetIds.length === 0) {
      res.status(400).json({ error: 'No pending documents selected for processing.' });
      return;
    }

    const job: AnalysisJob = {
      id: createId('job'),
      type: 'batch_extract',
      documentIds: targetIds,
      status: 'running',
      stage: `Processing 0/${targetIds.length} papers...`,
      progressPct: 0,
      processedCount: 0,
      totalCount: targetIds.length,
      errorMessage: null,
      logs: [],
      startedAt: new Date().toISOString(),
      completedAt: null,
    };
    state.jobs.unshift(job);
    if (state.jobs.length > 40) state.jobs = state.jobs.slice(0, 40);
    saveState(state);

    const results: Array<{ documentId: string; ok: boolean; error?: string }> = [];
    for (let i = 0; i < targetIds.length; i++) {
      const id = targetIds[i];
      job.progressPct = Math.round((i / targetIds.length) * 100);
      saveState(state);
      try {
        await processSingleDocument(id, job);
        results.push({ documentId: id, ok: true });
      } catch (err) {
        results.push({ documentId: id, ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      job.processedCount = i + 1;
    }

    const failedCount = results.filter((r) => !r.ok).length;
    job.progressPct = 100;
    job.status = failedCount === targetIds.length ? 'failed' : 'completed';
    job.stage = `Finished ${targetIds.length - failedCount}/${targetIds.length} papers${failedCount > 0 ? ` (${failedCount} failed)` : ''}.`;
    job.completedAt = new Date().toISOString();
    saveState(state);

    res.json({ job, results });
  });

  // Questions search / filter / sort / pagination
  app.get('/api/analyzer/questions', (req, res) => {
    const state = loadState();
    const result = filterAndPaginateQuestions(state.questions, {
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      subjectId: typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined,
      chapterId: typeof req.query.chapterId === 'string' ? req.query.chapterId : undefined,
      year: req.query.year && req.query.year !== 'all' ? Number(req.query.year) : 'all',
      marks: req.query.marks && req.query.marks !== 'all' ? Number(req.query.marks) : 'all',
      questionType: typeof req.query.questionType === 'string' ? req.query.questionType : undefined,
      reviewStatus: typeof req.query.reviewStatus === 'string' ? req.query.reviewStatus : undefined,
      onlyInternalChoice: req.query.onlyInternalChoice === 'true',
      sortBy: typeof req.query.sortBy === 'string' ? (req.query.sortBy as 'year_desc') : 'year_desc',
      page: req.query.page ? Number(req.query.page) : 1,
      pageSize: req.query.pageSize ? Number(req.query.pageSize) : 25,
    });
    res.json(result);
  });

  // Teacher review & correction with full audit log + auto recalculation
  app.patch('/api/analyzer/questions/:id', requireRole(['admin', 'teacher']), (req, res) => {
    const state = loadState();
    const q = state.questions.find((item) => item.id === req.params.id);
    if (!q) {
      res.status(404).json({ error: 'Question not found.' });
      return;
    }

    const {
      questionText,
      questionNumber,
      sectionLabel,
      marks,
      questionType,
      chapterId,
      topicName,
      isInternalChoice,
      choiceGroupId,
      choicePickCount,
      reviewStatus,
      reviewNotes,
      reason,
    } = req.body ?? {};

    const now = new Date().toISOString();
    const auditEntries: QuestionCorrection[] = [];
    const logChange = (field: string, prevVal: unknown, nextVal: unknown) => {
      if (String(prevVal ?? '') === String(nextVal ?? '')) return;
      auditEntries.push({
        id: createId('corr'),
        questionId: q.id,
        documentId: q.documentId,
        field,
        previousValue: String(prevVal ?? ''),
        newValue: String(nextVal ?? ''),
        correctedBy: req.analyzerAuth?.name || 'Teacher',
        correctedByRole: req.analyzerAuth?.role || 'teacher',
        reason: typeof reason === 'string' && reason.trim() ? reason.trim() : 'Teacher review correction',
        timestamp: now,
      });
    };

    if (typeof questionText === 'string' && questionText.trim()) {
      logChange('questionText', q.questionText, questionText.trim());
      q.questionText = questionText.trim();
      q.normalizedFingerprint = normalizeQuestionText(q.questionText);
    }
    if (typeof questionNumber === 'string' && questionNumber.trim()) {
      logChange('questionNumber', q.questionNumber, questionNumber.trim());
      q.questionNumber = questionNumber.trim();
    }
    if (typeof sectionLabel === 'string' && sectionLabel.trim()) {
      logChange('sectionLabel', q.sectionLabel, sectionLabel.trim());
      q.sectionLabel = sectionLabel.trim();
    }
    if (marks !== undefined && Number.isFinite(Number(marks)) && Number(marks) >= 0) {
      const m = Number(marks);
      logChange('marks', q.marks, m);
      q.marks = m;
      q.marksCategory = formatMarksCategory(m);
    }
    if (typeof questionType === 'string' && questionType.trim()) {
      logChange('questionType', q.questionType, questionType.trim());
      q.questionType = questionType.trim();
    }
    if (chapterId !== undefined) {
      const validCh = chapterId === null || chapterId === '' ? null : state.chapters.find((c) => c.id === chapterId);
      logChange('chapterId', q.chapterId ?? '', validCh ? validCh.id : '');
      q.chapterId = validCh ? validCh.id : null;
      q.chapterNameSnapshot = validCh ? validCh.name : 'Unassigned';
    }
    if (typeof topicName === 'string' && topicName.trim()) {
      logChange('topicName', q.topicName, topicName.trim());
      q.topicName = topicName.trim();
    }
    if (typeof isInternalChoice === 'boolean') {
      logChange('isInternalChoice', q.isInternalChoice, isInternalChoice);
      q.isInternalChoice = isInternalChoice;
      q.isCompulsory = !isInternalChoice;
    }
    if (choiceGroupId !== undefined) {
      const gId = choiceGroupId ? String(choiceGroupId).trim() : null;
      logChange('choiceGroupId', q.choiceGroupId ?? '', gId ?? '');
      q.choiceGroupId = gId;
    }
    if (choicePickCount !== undefined && Number.isFinite(Number(choicePickCount))) {
      q.choicePickCount = Math.max(1, Math.floor(Number(choicePickCount)));
    }
    if (typeof reviewNotes === 'string') {
      q.reviewNotes = reviewNotes;
    }

    if (reviewStatus && ['pending', 'verified', 'corrected', 'flagged'].includes(reviewStatus)) {
      q.reviewStatus = reviewStatus;
      q.needsReview = reviewStatus === 'pending' || reviewStatus === 'flagged';
    } else if (auditEntries.length > 0) {
      q.reviewStatus = 'corrected';
      q.needsReview = false;
    }

    q.updatedAt = now;
    if (auditEntries.length > 0) {
      state.corrections.unshift(...auditEntries);
    }

    recalculateDerivedState(state);
    saveState(state);
    res.json({ question: q, correctionsAdded: auditEntries.length });
  });

  app.delete('/api/analyzer/questions/:id', requireRole(['admin', 'teacher']), (req, res) => {
    const state = loadState();
    state.questions = state.questions.filter((q) => q.id !== req.params.id);
    recalculateDerivedState(state);
    saveState(state);
    res.json({ ok: true });
  });

  // Confirm or reject repeat group match
  app.post('/api/analyzer/repeats/:id/review', requireRole(['admin', 'teacher']), (req, res) => {
    const { status } = req.body ?? {};
    if (!['auto', 'confirmed', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'Status must be auto, confirmed, or rejected.' });
      return;
    }
    const state = loadState();
    const grp = state.repeatGroups.find((g) => g.id === req.params.id);
    if (!grp) {
      res.status(404).json({ error: 'Repeat group not found.' });
      return;
    }
    grp.status = status;
    grp.reviewedBy = req.analyzerAuth?.name || 'Teacher';
    grp.reviewedAt = new Date().toISOString();
    grp.updatedAt = grp.reviewedAt;
    saveState(state);
    res.json({ group: grp });
  });

  // Manual full deterministic recalculation
  app.post('/api/analyzer/recalculate', requireRole(['admin', 'teacher']), (_req, res) => {
    const state = loadState();
    recalculateDerivedState(state);
    saveState(state);
    res.json({
      ok: true,
      lastRecalculatedAt: state.lastRecalculatedAt,
      repeatGroupsCount: state.repeatGroups.length,
      appearancesCount: state.appearances.length,
    });
  });

  // Deterministic Analytics Endpoint
  app.get('/api/analyzer/analytics', (req, res) => {
    const state = loadState();
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId : 'all';
    const marksMode = req.query.marksMode === 'required_share' ? 'required_share' : 'offered';
    const yearsParam = typeof req.query.years === 'string' && req.query.years.trim()
      ? req.query.years.split(',').map((y) => Number(y.trim())).filter((n) => Number.isFinite(n))
      : undefined;

    const chapterYearMatrix = computeChapterYearMatrix(
      state.subjects,
      state.chapters,
      state.documents,
      state.questions,
      state.repeatGroups,
      { subjectId, years: yearsParam, marksMode }
    );
    const marksDistribution = computeMarksDistribution(state.documents, state.questions, {
      subjectId,
      years: yearsParam,
      marksMode,
    });
    const rankedRepeats = computeRepeatedQuestionRanking(state.repeatGroups, state.documents, {
      subjectId,
      years: yearsParam,
    });
    const paperTotals = state.documents.map((d) => computePaperTotals(d, state.questions));
    const comparisonYears = yearsParam && yearsParam.length >= 2 ? yearsParam : chapterYearMatrix.years;
    const yearComparison = computeMultiYearComparison(
      comparisonYears,
      state.documents,
      state.questions,
      state.chapters,
      state.repeatGroups,
      { subjectId, marksMode }
    );

    res.json({
      chapterYearMatrix,
      marksDistribution,
      rankedRepeats,
      paperTotals,
      yearComparison,
    });
  });

  // Hari AI Exam Analyst Chatbot (strictly grounded in verified DB records)
  app.post('/api/analyzer/chat', async (req, res) => {
    const { question, history, subjectId, years } = req.body ?? {};
    if (typeof question !== 'string' || !question.trim()) {
      res.status(400).json({ error: 'Please enter a question.' });
      return;
    }

    const state = loadState();
    const safeYears = Array.isArray(years)
      ? years.map((y: unknown) => Number(y)).filter((y: number) => Number.isFinite(y))
      : undefined;
    const groundingContext = buildChatGroundingContext(
      state.subjects,
      state.chapters,
      state.documents,
      state.questions,
      state.repeatGroups,
      { subjectId: typeof subjectId === 'string' ? subjectId : 'all', years: safeYears }
    );

    // Honest deterministic fast-path if zero papers are uploaded
    if (state.documents.length === 0) {
      res.json({
        answer:
          'There are no uploaded question papers in the database yet. Please upload one or more PDF question papers in "AI Question Paper Import" and process them first so I can answer using real verified records.',
        insufficientData: true,
        tables: [],
        citations: [],
        modelUsed: 'deterministic-empty-check',
      });
      return;
    }

    try {
      const reply = await runExamAnalystChat({
        question: question.trim().slice(0, 1500),
        history: Array.isArray(history) ? history.slice(-8) : [],
        groundingContext,
        modelConfig: state.modelConfig,
      });
      res.json(reply);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(502).json({ error: msg });
    }
  });

  // Report History logging
  app.post('/api/analyzer/reports', (req, res) => {
    const state = loadState();
    const { reportType, format, subjectId, subjectLabel, yearRange, recordCount, calculationMethod } = req.body ?? {};
    const item: ReportHistoryItem = {
      id: createId('rep'),
      reportType: String(reportType || 'subject_summary') as ReportHistoryItem['reportType'],
      format: ['pdf', 'xlsx', 'csv'].includes(format) ? format : 'csv',
      subjectId: typeof subjectId === 'string' ? subjectId : 'all',
      subjectLabel: typeof subjectLabel === 'string' ? subjectLabel : 'All Subjects',
      yearRange: typeof yearRange === 'string' ? yearRange : 'All uploaded years',
      recordCount: Math.max(0, Number(recordCount) || 0),
      calculationMethod: typeof calculationMethod === 'string' ? calculationMethod : 'Deterministic database aggregation',
      generatedBy: req.analyzerAuth?.name || 'User',
      generatedAt: new Date().toISOString(),
    };
    state.reportHistory.unshift(item);
    if (state.reportHistory.length > 100) state.reportHistory = state.reportHistory.slice(0, 100);
    saveState(state);
    res.status(201).json({ report: item });
  });

  // Centralized error handler for Multer/API errors
  app.use('/api/analyzer', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const msg = err instanceof Error ? err.message : 'Unexpected server error.';
    const status = msg.includes('File too large') ? 413 : 400;
    res.status(status).json({ error: msg });
  });

  // Mount Vite middlewares in dev OR static dist/ in production
  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    // Serve a clean WebSocket-free @vite/client shim when HMR is disabled so browsers
    // behind Cloud Run proxies never log "WebSocket closed without opened." errors.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url || !url.startsWith('/') || url.startsWith('//')) return url;
  const sep = url.includes('?') ? '&' : '?';
  return url + sep + queryToInject;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Hari Examination Tracker] Server running on http://localhost:${PORT}`);
  });
}

void startServer();
