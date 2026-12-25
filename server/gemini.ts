import { GoogleGenAI } from '@google/genai';
import type {
  AnalyzerChapter,
  AnalyzerModelConfig,
  AnalyzerSubject,
  ChatSourceCitation,
  ChatStructuredTable,
  ExtractedQuestion,
  RepeatCategory,
  ThinkingLevel,
} from '../src/types/analyzer.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in AI Studio Secrets and restart.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable = /429|500|502|503|504|temporarily|rate limit|timeout/i.test(msg);
      if (!retryable || attempt === maxRetries) break;
      await new Promise((r) => setTimeout(r, 800 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

function getSafeThinkingLevel(level: ThinkingLevel | undefined): ThinkingLevel {
  if (level === 'minimal' || level === 'low' || level === 'medium' || level === 'high') return level;
  return 'low';
}

export interface RawExtractedQuestionItem {
  questionNumber: string;
  sectionLabel: string;
  questionText: string;
  parentQuestionNumber?: string | null;
  subQuestionLabel?: string | null;
  isSubQuestion: boolean;
  marks: number;
  questionType: string;
  pageNumber?: number | null;
  choiceGroupKey?: string | null;
  choiceLabel?: string | null;
  choicePickCount?: number;
  isInternalChoice: boolean;
  isCompulsory: boolean;
  chapterId?: string | null;
  chapterCandidates?: Array<{ chapterId: string; chapterName: string; confidence: number; reason: string }>;
  topicName: string;
  confidence: number;
  needsReview: boolean;
  reviewReason?: string;
}

export interface PdfExtractionResult {
  pageCount: number | null;
  detectedMaxMarks: number | null;
  questions: RawExtractedQuestionItem[];
  modelUsed: string;
}

const PDF_EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    pageCount: { type: ['integer', 'null'] },
    detectedMaxMarks: { type: ['number', 'null'] },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          questionNumber: { type: 'string' },
          sectionLabel: { type: 'string' },
          questionText: { type: 'string' },
          parentQuestionNumber: { type: ['string', 'null'] },
          subQuestionLabel: { type: ['string', 'null'] },
          isSubQuestion: { type: 'boolean' },
          marks: { type: 'number' },
          questionType: { type: 'string' },
          pageNumber: { type: ['integer', 'null'] },
          choiceGroupKey: { type: ['string', 'null'] },
          choiceLabel: { type: ['string', 'null'] },
          choicePickCount: { type: 'integer' },
          isInternalChoice: { type: 'boolean' },
          isCompulsory: { type: 'boolean' },
          chapterId: { type: ['string', 'null'] },
          chapterCandidates: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                chapterId: { type: 'string' },
                chapterName: { type: 'string' },
                confidence: { type: 'number' },
                reason: { type: 'string' },
              },
              required: ['chapterId', 'chapterName', 'confidence', 'reason'],
            },
          },
          topicName: { type: 'string' },
          confidence: { type: 'number' },
          needsReview: { type: 'boolean' },
          reviewReason: { type: 'string' },
        },
        required: [
          'questionNumber',
          'sectionLabel',
          'questionText',
          'isSubQuestion',
          'marks',
          'questionType',
          'isInternalChoice',
          'isCompulsory',
          'topicName',
          'confidence',
          'needsReview',
        ],
      },
    },
  },
  required: ['questions'],
};

/**
 * Extracts all individual questions, sub-questions, internal choices, marks,
 * and grounded chapter mappings from a real uploaded PDF question paper.
 */
export async function extractQuestionsFromPdf(params: {
  pdfBase64: string;
  originalName: string;
  subject: AnalyzerSubject;
  chapters: AnalyzerChapter[];
  academicYear: number;
  examType: string;
  paperSet: string;
  modelConfig: AnalyzerModelConfig;
}): Promise<PdfExtractionResult> {
  const ai = getAiClient();
  const model = params.modelConfig.flashModel || process.env.GEMINI_FLASH_MODEL || 'gemini-helium';

  const chapterCatalog = params.chapters.map((c) => ({
    chapterId: c.id,
    chapterNumber: c.number,
    chapterName: c.name,
    altNames: c.altNames,
  }));

  const systemInstruction = `You are a meticulous academic exam-paper extractor for Hari Examination Tracker.
Rules:
1. Extract EVERY visible question and sub-question from the uploaded PDF verbatim — do NOT paraphrase, invent, or skip questions.
2. Preserve original wording, numbers, symbols, Tamil/English text, and question numbers.
3. For internal choices ("OR", "either/or", "answer any N of M"), assign the exact same non-null choiceGroupKey to all competing options in that group, set isInternalChoice=true, isCompulsory=false, and set choicePickCount to the number required (usually 1 for either/or).
4. For multi-part questions with sub-questions (a), (b), (i), (ii): include the parent question with isSubQuestion=false and each sub-question with isSubQuestion=true and parentQuestionNumber pointing to the parent. If sub-questions carry the marks individually, set parent marks to 0 so marks are never double-counted.
5. Map each question ONLY to chapterId values present in the provided syllabus catalog. Do NOT invent chapter IDs or names. If uncertain or spanning multiple chapters, set confidence below 0.7, needsReview=true, and populate chapterCandidates.
6. Flag unreadable, blurry, cut-off, or scanned text with needsReview=true and explain in reviewReason.
7. Output strictly JSON matching the schema. Do NOT calculate final summary totals by guessing — extract each item accurately.`;

  const promptText = `Document: ${params.originalName}
Subject: ${params.subject.name} (Code: ${params.subject.code})
Academic Year: ${params.academicYear}
Exam Type: ${params.examType}
Paper Set: ${params.paperSet}

Configured Syllabus Chapters (use ONLY these chapterId values):
${JSON.stringify(chapterCatalog, null, 2)}

Extract every question from the attached PDF accurately with marks, questionType (e.g., MCQ, Very Short Answer, Short Answer, Long Answer, Numerical, Derivation, Diagram, Case Study, Proof, Programming, Comprehension), sectionLabel, pageNumber, internal choice grouping, and chapter mapping.`;

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model,
      store: false,
      system_instruction: systemInstruction,
      input: [
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: params.pdfBase64,
        },
        {
          type: 'text',
          text: promptText,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: PDF_EXTRACTION_SCHEMA,
      },
      generation_config: {
        thinking_level: getSafeThinkingLevel(params.modelConfig.flashThinkingLevel),
      },
    })
  );

  const rawText = interaction.output_text;
  if (!rawText) {
    throw new Error('Gemini returned an empty response while extracting the PDF.');
  }

  let parsed: { pageCount?: number | null; detectedMaxMarks?: number | null; questions?: RawExtractedQuestionItem[] };
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini returned invalid JSON during PDF extraction. Please retry processing.');
  }

  if (!Array.isArray(parsed.questions)) {
    throw new Error('Extraction response did not contain a questions array.');
  }

  return {
    pageCount: typeof parsed.pageCount === 'number' ? parsed.pageCount : null,
    detectedMaxMarks: typeof parsed.detectedMaxMarks === 'number' ? parsed.detectedMaxMarks : null,
    questions: parsed.questions,
    modelUsed: model,
  };
}

export interface SemanticMatchCandidate {
  newQuestionId: string;
  existingQuestionId: string;
  category: RepeatCategory;
  similarityScore: number;
  reason: string;
}

const SEMANTIC_MATCH_SCHEMA = {
  type: 'object',
  properties: {
    matches: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          newQuestionId: { type: 'string' },
          existingQuestionId: { type: 'string' },
          category: { type: 'string', enum: ['exact', 'similar', 'same_concept'] },
          similarityScore: { type: 'number' },
          reason: { type: 'string' },
        },
        required: ['newQuestionId', 'existingQuestionId', 'category', 'similarityScore', 'reason'],
      },
    },
  },
  required: ['matches'],
};

/**
 * Compares newly extracted questions against existing stored questions in the same subject
 * to discover similar wording and same-concept repeats without re-processing old PDFs.
 */
export async function findSemanticRepeats(params: {
  newQuestions: ExtractedQuestion[];
  existingQuestions: ExtractedQuestion[];
  modelConfig: AnalyzerModelConfig;
}): Promise<{ matches: SemanticMatchCandidate[]; modelUsed: string }> {
  const model = params.modelConfig.proModel || process.env.GEMINI_PRO_MODEL || 'gemini-helium';
  if (params.newQuestions.length === 0 || params.existingQuestions.length === 0) {
    return { matches: [], modelUsed: model };
  }

  const ai = getAiClient();

  // Bound payload cleanly to avoid context bloat while still comparing full candidate sets
  const newPayload = params.newQuestions.slice(0, 120).map((q) => ({
    id: q.id,
    year: q.academicYear,
    marks: q.marks,
    chapterId: q.chapterId,
    topic: q.topicName,
    text: q.questionText.slice(0, 400),
  }));

  const existingPayload = params.existingQuestions.slice(-240).map((q) => ({
    id: q.id,
    year: q.academicYear,
    marks: q.marks,
    chapterId: q.chapterId,
    topic: q.topicName,
    text: q.questionText.slice(0, 400),
  }));

  const systemInstruction = `You are an expert exam analyst comparing NEW questions against EXISTING questions from earlier uploads of the same subject.
Classify genuine matches into one of:
- "exact": essentially identical wording (ignore punctuation/numbering).
- "similar": same core question asked with different wording or rearranged clauses.
- "same_concept": asks the student to test the same formula, law, theorem, or concept in a different way or format.

Rules:
- Only return real matches with similarityScore >= 0.72.
- Never match a question with itself.
- Never fabricate question IDs. Return only IDs from the provided lists.
- Provide a brief factual reason for every match.`;

  const promptText = `NEW QUESTIONS:
${JSON.stringify(newPayload)}

EXISTING QUESTIONS:
${JSON.stringify(existingPayload)}

Find all exact, similar, or same_concept matches between NEW QUESTIONS and EXISTING QUESTIONS.`;

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model,
      store: false,
      system_instruction: systemInstruction,
      input: promptText,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: SEMANTIC_MATCH_SCHEMA,
      },
      generation_config: {
        thinking_level: getSafeThinkingLevel(params.modelConfig.proThinkingLevel),
      },
    })
  );

  const rawText = interaction.output_text;
  if (!rawText) return { matches: [], modelUsed: model };

  try {
    const parsed = JSON.parse(rawText) as { matches?: SemanticMatchCandidate[] };
    const newIds = new Set(params.newQuestions.map((q) => q.id));
    const existingIds = new Set(params.existingQuestions.map((q) => q.id));
    const valid = (parsed.matches ?? []).filter(
      (m) =>
        newIds.has(m.newQuestionId) &&
        existingIds.has(m.existingQuestionId) &&
        m.newQuestionId !== m.existingQuestionId &&
        m.similarityScore >= 0.72
    );
    return { matches: valid, modelUsed: model };
  } catch {
    return { matches: [], modelUsed: model };
  }
}

const CHAT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    insufficientData: { type: 'boolean' },
    tables: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          columns: { type: 'array', items: { type: 'string' } },
          rows: {
            type: 'array',
            items: {
              type: 'array',
              items: { type: ['string', 'number'] },
            },
          },
        },
        required: ['title', 'columns', 'rows'],
      },
    },
    citations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          documentId: { type: 'string' },
          documentName: { type: 'string' },
          academicYear: { type: 'integer' },
          paperSet: { type: 'string' },
          questionNumber: { type: 'string' },
          pageNumber: { type: ['integer', 'null'] },
          chapterName: { type: 'string' },
        },
        required: ['documentId', 'documentName', 'academicYear', 'paperSet', 'questionNumber', 'chapterName'],
      },
    },
  },
  required: ['answer', 'insufficientData', 'tables', 'citations'],
};

export interface AnalystChatReply {
  answer: string;
  insufficientData: boolean;
  tables: ChatStructuredTable[];
  citations: ChatSourceCitation[];
  modelUsed: string;
}

/**
 * Answers student and teacher questions strictly from verified deterministic
 * database metrics and extracted questions.
 */
export async function runExamAnalystChat(params: {
  question: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  groundingContext: unknown;
  modelConfig: AnalyzerModelConfig;
}): Promise<AnalystChatReply> {
  const ai = getAiClient();
  const model = params.modelConfig.proModel || process.env.GEMINI_PRO_MODEL || 'gemini-helium';

  const systemInstruction = `You are "Hari AI Exam Analyst", an educational exam-paper analysis assistant inside Hari Examination Tracker.
CRITICAL RULES:
1. Answer ONLY using the VERIFIED_DATABASE_CONTEXT JSON provided below. Every count, total, average, percentage, year, chapter name, and repeated question must match that JSON exactly.
2. NEVER invent example questions, fake statistics, or missing academic years.
3. If the database does not contain enough uploaded papers or matching data to answer the user's question accurately, set insufficientData=true and clearly state what papers need to be uploaded.
4. Never guarantee or claim which questions WILL appear in a future exam. Frame insights purely as historical patterns and encourage studying the complete syllabus.
5. Cite source papers (documentId, documentName, academicYear, paperSet, questionNumber, pageNumber, chapterName) whenever referencing specific questions. Only cite records present in VERIFIED_DATABASE_CONTEXT.
6. Provide concise, structured tables in the tables array when comparing chapters, marks, or years.`;

  const recentHistory = params.history
    .slice(-6)
    .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.content}`)
    .join('\n');

  const prompt = `VERIFIED_DATABASE_CONTEXT:
${JSON.stringify(params.groundingContext)}

${recentHistory ? `RECENT CONVERSATION:\n${recentHistory}\n\n` : ''}USER QUESTION:
${params.question}`;

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model,
      store: false,
      system_instruction: systemInstruction,
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: CHAT_RESPONSE_SCHEMA,
      },
      generation_config: {
        thinking_level: getSafeThinkingLevel(params.modelConfig.proThinkingLevel),
      },
    })
  );

  const rawText = interaction.output_text;
  if (!rawText) {
    throw new Error('Hari AI Exam Analyst returned an empty response.');
  }

  try {
    const parsed = JSON.parse(rawText) as Omit<AnalystChatReply, 'modelUsed'>;
    return {
      answer: parsed.answer || 'No response generated.',
      insufficientData: Boolean(parsed.insufficientData),
      tables: Array.isArray(parsed.tables) ? parsed.tables : [],
      citations: Array.isArray(parsed.citations) ? parsed.citations : [],
      modelUsed: model,
    };
  } catch {
    return {
      answer: rawText,
      insufficientData: false,
      tables: [],
      citations: [],
      modelUsed: model,
    };
  }
}
