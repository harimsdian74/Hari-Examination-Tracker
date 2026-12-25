export type AnalyzerRole = 'admin' | 'teacher' | 'student';

export type ExamType =
  | 'public'
  | 'half_yearly'
  | 'quarterly'
  | 'revision'
  | 'supplementary'
  | 'model'
  | 'unit_test'
  | 'other';

export type ProcessingStatus =
  | 'uploaded'
  | 'queued'
  | 'extracting'
  | 'classifying'
  | 'matching'
  | 'completed'
  | 'needs_review'
  | 'failed';

export type ReviewStatus = 'pending' | 'verified' | 'corrected' | 'flagged';

export type RepeatCategory = 'exact' | 'similar' | 'same_concept';

export type RepeatGroupStatus = 'auto' | 'confirmed' | 'rejected';

export interface AnalyzerUser {
  id: string;
  name: string;
  email: string;
  role: AnalyzerRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AnalyzerSubject {
  id: string;
  name: string;
  code: string;
  altNames: string[];
  syllabusVersion: string;
  color: string;
  defaultMaxMarks?: number;
  createdAt: string;
  updatedAt: string;
}

export interface AnalyzerChapter {
  id: string;
  subjectId: string;
  number: number;
  name: string;
  altNames: string[];
  syllabusVersion: string;
  createdAt: string;
  updatedAt: string;
}

export interface AnalyzerTopic {
  id: string;
  subjectId: string;
  chapterId: string;
  name: string;
  altNames: string[];
  createdAt: string;
  updatedAt: string;
}

export interface DocumentExtractionSummary {
  totalQuestionsExtracted: number;
  subQuestionsExtracted: number;
  lowConfidenceCount: number;
  needsReviewCount: number;
  internalChoiceGroups: number;
  offeredMarks: number;
  maxExaminableMarks: number;
  extractedAt: string;
  modelUsed: string;
}

export interface UploadedDocument {
  id: string;
  fileName: string;
  originalName: string;
  storageFileName: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
  subjectId: string;
  academicYear: number;
  examType: ExamType;
  paperSet: string;
  sessionLabel: string;
  syllabusVersion: string;
  officialMaxMarks: number | null;
  officialMaxConfirmed: boolean;
  pageCount: number | null;
  processingStatus: ProcessingStatus;
  errorMessage: string | null;
  errorLogs: string[];
  retryCount: number;
  extractionSummary: DocumentExtractionSummary | null;
  uploadedBy: string;
  uploadedAt: string;
  updatedAt: string;
}

export interface ChapterCandidate {
  chapterId: string;
  chapterName: string;
  confidence: number;
  reason: string;
}

export interface ExtractedQuestion {
  id: string;
  documentId: string;
  subjectId: string;
  academicYear: number;
  paperSet: string;
  questionNumber: string;
  sortOrder: number;
  sectionLabel: string;
  questionText: string;
  subQuestionLabel: string | null;
  parentQuestionId: string | null;
  isSubQuestion: boolean;
  marks: number;
  marksCategory: string;
  questionType: string;
  pageNumber: number | null;
  choiceGroupId: string | null;
  choiceLabel: string | null;
  choicePickCount: number;
  isInternalChoice: boolean;
  isCompulsory: boolean;
  chapterId: string | null;
  chapterNameSnapshot: string;
  chapterCandidates: ChapterCandidate[];
  topicId: string | null;
  topicName: string;
  confidence: number;
  needsReview: boolean;
  reviewStatus: ReviewStatus;
  reviewNotes: string;
  normalizedFingerprint: string;
  extractedByModel: string;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionAppearance {
  questionId: string;
  documentId: string;
  documentName: string;
  academicYear: number;
  examType: ExamType;
  paperSet: string;
  questionNumber: string;
  pageNumber: number | null;
  marks: number;
  questionText: string;
  chapterId: string | null;
  chapterName: string;
}

export interface RepeatedQuestionGroup {
  id: string;
  subjectId: string;
  chapterId: string | null;
  topicName: string;
  canonicalText: string;
  category: RepeatCategory;
  status: RepeatGroupStatus;
  questionIds: string[];
  appearances: QuestionAppearance[];
  totalAppearances: number;
  distinctYears: number;
  yearsList: number[];
  consecutiveYears: boolean;
  maxMarks: number;
  avgConfidence: number;
  explanation: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionSimilarityMatch {
  id: string;
  subjectId: string;
  questionAId: string;
  questionBId: string;
  category: RepeatCategory;
  similarityScore: number;
  reason: string;
  status: RepeatGroupStatus;
  modelUsed: string;
  createdAt: string;
}

export interface QuestionCorrection {
  id: string;
  questionId: string;
  documentId: string;
  field: string;
  previousValue: string;
  newValue: string;
  correctedBy: string;
  correctedByRole: AnalyzerRole;
  reason: string;
  timestamp: string;
}

export interface AnalysisJobLog {
  timestamp: string;
  level: 'info' | 'warning' | 'error';
  message: string;
}

export interface AnalysisJob {
  id: string;
  type: 'extract_document' | 'batch_extract' | 'recalculate' | 'similarity_match';
  documentIds: string[];
  status: 'queued' | 'running' | 'completed' | 'failed';
  stage: string;
  progressPct: number;
  processedCount: number;
  totalCount: number;
  errorMessage: string | null;
  logs: AnalysisJobLog[];
  startedAt: string;
  completedAt: string | null;
}

export interface ReportHistoryItem {
  id: string;
  reportType:
    | 'repeated_questions'
    | 'most_frequent'
    | 'chapter_year_marks'
    | 'marks_distribution'
    | 'year_comparison'
    | 'subject_summary'
    | 'study_priority';
  format: 'pdf' | 'xlsx' | 'csv';
  subjectId: string | 'all';
  subjectLabel: string;
  yearRange: string;
  recordCount: number;
  calculationMethod: string;
  generatedBy: string;
  generatedAt: string;
}

export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

export interface AnalyzerModelConfig {
  flashModel: string;
  proModel: string;
  flashThinkingLevel: ThinkingLevel;
  proThinkingLevel: ThinkingLevel;
  autoReanalyzeOnUpload: boolean;
  strictSyllabusMapping: boolean;
}

export interface AnalyzerState {
  version: number;
  users: AnalyzerUser[];
  subjects: AnalyzerSubject[];
  chapters: AnalyzerChapter[];
  topics: AnalyzerTopic[];
  documents: UploadedDocument[];
  questions: ExtractedQuestion[];
  appearances: QuestionAppearance[];
  repeatGroups: RepeatedQuestionGroup[];
  similarityMatches: QuestionSimilarityMatch[];
  corrections: QuestionCorrection[];
  jobs: AnalysisJob[];
  reportHistory: ReportHistoryItem[];
  modelConfig: AnalyzerModelConfig;
  lastRecalculatedAt: string | null;
}

export interface PaperTotalsSummary {
  documentId: string;
  academicYear: number;
  paperSet: string;
  totalTopLevelQuestions: number;
  totalSubQuestions: number;
  offeredMarks: number;
  compulsoryMarks: number;
  internalChoiceOfferedMarks: number;
  internalChoiceRequiredMarks: number;
  internalChoiceGroupCount: number;
  maxExaminableMarks: number;
  officialMaxMarks: number | null;
  officialMaxConfirmed: boolean;
  differenceFromOfficial: number | null;
  validationStatus: 'matched' | 'mismatch' | 'unconfirmed';
  validationNote: string;
}

export interface ChapterYearStatsRow {
  chapterId: string;
  chapterNumber: number;
  chapterName: string;
  subjectId: string;
  subjectName: string;
  yearMarks: Record<number, number>;
  yearQuestionCounts: Record<number, number>;
  totalMarks: number;
  totalQuestions: number;
  averageMarksPerYear: number;
  averageDenominator: number;
  averageDenominatorNote: string;
  percentOfPaperMarks: number;
  minYearMarks: number;
  maxYearMarks: number;
  peakYears: number[];
  yearsPresent: number;
  repeatAppearances: number;
  priorityTier: 'High Priority' | 'Medium Priority' | 'Standard Coverage' | 'Insufficient Data';
  priorityScore: number;
  priorityReason: string;
}

export interface MarksCategoryStat {
  marks: number;
  label: string;
  questionCount: number;
  totalMarks: number;
  percentOfQuestions: number;
  percentOfMarks: number;
}

export interface QuestionTypeStat {
  questionType: string;
  questionCount: number;
  totalMarks: number;
  percentOfQuestions: number;
  percentOfMarks: number;
}

export interface RankedRepeatItem {
  group: RepeatedQuestionGroup;
  rank: number;
  score: number;
  rankingExplanation: string;
}

export interface TopicDeltaItem {
  topicKey: string;
  topicName: string;
  chapterId: string | null;
  chapterName: string;
  marksByYear: Record<number, number>;
  totalMarks: number;
  yearsPresent: number[];
  status: 'consistent' | 'new' | 'disappeared' | 'returned' | 'intermittent';
}

export interface MultiYearComparisonResult {
  years: number[];
  yearTotals: Record<number, { documents: number; questions: number; offeredMarks: number; maxExaminableMarks: number }>;
  chapterDeltas: Array<{
    chapterId: string;
    chapterNumber: number;
    chapterName: string;
    marksByYear: Record<number, number>;
    deltaFirstToLast: number;
    deltaPercent: number | null;
  }>;
  topics: TopicDeltaItem[];
  repeatedAcrossAllSelected: RepeatedQuestionGroup[];
}

export interface ChatSourceCitation {
  documentId: string;
  documentName: string;
  academicYear: number;
  paperSet: string;
  questionNumber: string;
  pageNumber: number | null;
  chapterName: string;
}

export interface ChatStructuredTable {
  title: string;
  columns: string[];
  rows: Array<Array<string | number>>;
}

export interface ChatMessageRecord {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tables?: ChatStructuredTable[];
  citations?: ChatSourceCitation[];
  insufficientData?: boolean;
  modelUsed?: string;
  timestamp: string;
}
