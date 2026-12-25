import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeterministicExactGroups,
  computeChapterYearMatrix,
  computeMarksDistribution,
  computeMultiYearComparison,
  computePaperTotals,
  computeRepeatedQuestionRanking,
  filterAndPaginateQuestions,
  findDuplicateDocument,
  normalizeQuestionText,
} from './paperAnalytics.ts';
import type {
  AnalyzerChapter,
  AnalyzerSubject,
  ExtractedQuestion,
  UploadedDocument,
} from '../types/analyzer.ts';

const NOW = '2026-12-22T00:00:00.000Z';

function makeSubject(id = 'physics', name = 'Physics'): AnalyzerSubject {
  return {
    id,
    name,
    code: 'PHY',
    altNames: [],
    syllabusVersion: 'TN-12-2025',
    color: '#3B82F6',
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function makeChapters(): AnalyzerChapter[] {
  return [
    { id: 'phy-1', subjectId: 'physics', number: 1, name: 'Electrostatics', altNames: [], syllabusVersion: 'TN-12-2025', createdAt: NOW, updatedAt: NOW },
    { id: 'phy-2', subjectId: 'physics', number: 2, name: 'Current Electricity', altNames: [], syllabusVersion: 'TN-12-2025', createdAt: NOW, updatedAt: NOW },
    { id: 'phy-3', subjectId: 'physics', number: 3, name: 'Optics', altNames: [], syllabusVersion: 'TN-12-2025', createdAt: NOW, updatedAt: NOW },
  ];
}

function makeDoc(id: string, year: number, paperSet = 'Set A', sha256 = `sha-${id}`, officialMaxMarks: number | null = 10, confirmed = true): UploadedDocument {
  return {
    id,
    fileName: `${id}.pdf`,
    originalName: `Physics_${year}_${paperSet}.pdf`,
    storageFileName: `${id}.pdf`,
    mimeType: 'application/pdf',
    fileSizeBytes: 1024,
    sha256,
    subjectId: 'physics',
    academicYear: year,
    examType: 'public',
    paperSet,
    sessionLabel: 'March',
    syllabusVersion: 'TN-12-2025',
    officialMaxMarks,
    officialMaxConfirmed: confirmed,
    pageCount: 4,
    processingStatus: 'completed',
    errorMessage: null,
    errorLogs: [],
    retryCount: 0,
    extractionSummary: null,
    uploadedBy: 'teacher',
    uploadedAt: NOW,
    updatedAt: NOW,
  };
}

function makeQ(overrides: Partial<ExtractedQuestion> & Pick<ExtractedQuestion, 'id' | 'documentId' | 'academicYear' | 'questionText' | 'marks'>): ExtractedQuestion {
  return {
    subjectId: 'physics',
    paperSet: 'Set A',
    questionNumber: '1',
    sortOrder: 1,
    sectionLabel: 'Part I',
    subQuestionLabel: null,
    parentQuestionId: null,
    isSubQuestion: false,
    marksCategory: `${overrides.marks}-Mark`,
    questionType: overrides.marks === 1 ? 'MCQ' : overrides.marks === 5 ? 'Long Answer' : 'Short Answer',
    pageNumber: 1,
    choiceGroupId: null,
    choiceLabel: null,
    choicePickCount: 1,
    isInternalChoice: false,
    isCompulsory: true,
    chapterId: 'phy-1',
    chapterNameSnapshot: 'Electrostatics',
    chapterCandidates: [],
    topicId: null,
    topicName: 'Gauss Law',
    confidence: 0.95,
    needsReview: false,
    reviewStatus: 'verified',
    reviewNotes: '',
    normalizedFingerprint: normalizeQuestionText(overrides.questionText),
    extractedByModel: 'gemini-helium',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

test('internal choice either/or questions are not double-counted in max examinable marks', () => {
  const doc = makeDoc('d1', 2024, 'Set A', 'h1', 10, true);
  const questions = [
    makeQ({ id: 'q1', documentId: 'd1', academicYear: 2024, questionNumber: '1', marks: 2, questionText: 'Define electric flux.' }),
    makeQ({ id: 'q2', documentId: 'd1', academicYear: 2024, questionNumber: '2', marks: 3, questionText: 'State Coulomb law.' }),
    // Either/Or pair: both 5 marks offered (10 offered), only 5 required!
    makeQ({
      id: 'q3a',
      documentId: 'd1',
      academicYear: 2024,
      questionNumber: '3(a)',
      marks: 5,
      isInternalChoice: true,
      isCompulsory: false,
      choiceGroupId: 'grp-3',
      choicePickCount: 1,
      questionText: 'Derive electric field due to infinite wire.',
    }),
    makeQ({
      id: 'q3b',
      documentId: 'd1',
      academicYear: 2024,
      questionNumber: '3(b)',
      marks: 5,
      isInternalChoice: true,
      isCompulsory: false,
      choiceGroupId: 'grp-3',
      choicePickCount: 1,
      questionText: 'Derive electric field due to dipole.',
    }),
  ];

  const totals = computePaperTotals(doc, questions);
  assert.equal(totals.totalTopLevelQuestions, 4);
  assert.equal(totals.offeredMarks, 15);
  assert.equal(totals.compulsoryMarks, 5);
  assert.equal(totals.internalChoiceOfferedMarks, 10);
  assert.equal(totals.internalChoiceRequiredMarks, 5);
  assert.equal(totals.maxExaminableMarks, 10);
  assert.equal(totals.validationStatus, 'matched');
});

test('parent question with positive marks prevents sub-question double counting', () => {
  const doc = makeDoc('d1', 2025, 'Set A', 'h1', 5, true);
  const questions = [
    makeQ({ id: 'q1', documentId: 'd1', academicYear: 2025, questionNumber: '1', marks: 5, questionText: 'Full long question.' }),
    makeQ({ id: 'q1a', documentId: 'd1', academicYear: 2025, questionNumber: '1(a)', marks: 2, isSubQuestion: true, parentQuestionId: 'q1', questionText: 'Part A.' }),
    makeQ({ id: 'q1b', documentId: 'd1', academicYear: 2025, questionNumber: '1(b)', marks: 3, isSubQuestion: true, parentQuestionId: 'q1', questionText: 'Part B.' }),
  ];

  const totals = computePaperTotals(doc, questions);
  assert.equal(totals.totalTopLevelQuestions, 1);
  assert.equal(totals.totalSubQuestions, 2);
  assert.equal(totals.maxExaminableMarks, 5);
});

test('unlimited years (7 years) chapter-wise matrix computes accurate totals and denominators', () => {
  const subject = makeSubject();
  const chapters = makeChapters();
  const years = [2019, 2020, 2021, 2022, 2023, 2024, 2025];
  const docs = years.map((y) => makeDoc(`d-${y}`, y));
  const questions: ExtractedQuestion[] = [];

  for (const y of years) {
    questions.push(
      makeQ({
        id: `q-${y}-1`,
        documentId: `d-${y}`,
        academicYear: y,
        chapterId: 'phy-1',
        chapterNameSnapshot: 'Electrostatics',
        marks: y === 2025 ? 10 : 5,
        questionText: `Electrostatics question ${y}`,
      }),
      makeQ({
        id: `q-${y}-2`,
        documentId: `d-${y}`,
        academicYear: y,
        chapterId: 'phy-2',
        chapterNameSnapshot: 'Current Electricity',
        marks: 4,
        questionText: `Current question ${y}`,
      })
    );
  }

  const matrix = computeChapterYearMatrix([subject], chapters, docs, questions, []);
  assert.deepEqual(matrix.years, years);
  assert.equal(matrix.papersCount, 7);

  const electro = matrix.rows.find((r) => r.chapterId === 'phy-1')!;
  assert.equal(electro.totalMarks, 40); // 6*5 + 10
  assert.equal(electro.averageDenominator, 7);
  assert.equal(electro.averageMarksPerYear, 5.71);
  assert.deepEqual(electro.peakYears, [2025]);
  assert.equal(electro.minYearMarks, 5);
  assert.equal(electro.maxYearMarks, 10);
});

test('repeated question ranking distinguishes total appearances from distinct academic years', () => {
  const chapters = makeChapters();
  const docs = [
    makeDoc('d2024a', 2024, 'Set A'),
    makeDoc('d2024b', 2024, 'Set B'),
    makeDoc('d2025a', 2025, 'Set A'),
    makeDoc('d2023a', 2023, 'Set A'),
  ];

  // Question A appears twice in 2024 (Set A and Set B) => 2 appearances, 1 distinct year.
  // Question B appears in 2023, 2024, 2025 => 3 appearances, 3 distinct years (consecutive).
  const questions = [
    makeQ({ id: 'qa1', documentId: 'd2024a', academicYear: 2024, paperSet: 'Set A', marks: 5, questionText: 'State and prove Gauss law.' }),
    makeQ({ id: 'qa2', documentId: 'd2024b', academicYear: 2024, paperSet: 'Set B', marks: 5, questionText: 'State and prove Gauss law!' }),
    makeQ({ id: 'qb1', documentId: 'd2023a', academicYear: 2023, marks: 3, questionText: 'Explain Wheatstone bridge balance condition.' }),
    makeQ({ id: 'qb2', documentId: 'd2024a', academicYear: 2024, marks: 3, questionText: 'Explain Wheatstone bridge balance condition.' }),
    makeQ({ id: 'qb3', documentId: 'd2025a', academicYear: 2025, marks: 3, questionText: 'Explain Wheatstone bridge balance condition.' }),
  ];

  const groups = buildDeterministicExactGroups(questions, docs, chapters, [], NOW);
  assert.equal(groups.length, 2);

  const ranked = computeRepeatedQuestionRanking(groups, docs);
  assert.equal(ranked[0].group.distinctYears, 3);
  assert.equal(ranked[0].group.totalAppearances, 3);
  assert.equal(ranked[0].group.consecutiveYears, true);

  assert.equal(ranked[1].group.distinctYears, 1);
  assert.equal(ranked[1].group.totalAppearances, 2);
  assert.equal(ranked[1].group.consecutiveYears, false);
});

test('dynamic marks distribution handles non-standard mark values like 4 and 7 marks', () => {
  const docs = [makeDoc('d1', 2025)];
  const questions = [
    makeQ({ id: 'q1', documentId: 'd1', academicYear: 2025, marks: 1, questionType: 'MCQ', questionText: 'MCQ 1' }),
    makeQ({ id: 'q2', documentId: 'd1', academicYear: 2025, marks: 4, questionType: 'Analytical', questionText: 'Four mark Q' }),
    makeQ({ id: 'q3', documentId: 'd1', academicYear: 2025, marks: 7, questionType: 'Case Study', questionText: 'Seven mark Q' }),
  ];

  const dist = computeMarksDistribution(docs, questions);
  assert.equal(dist.totalQuestions, 3);
  assert.equal(dist.totalMarks, 12);
  assert.deepEqual(
    dist.byMarks.map((m) => m.label),
    ['1-Mark', '4-Mark', '7-Mark']
  );
  assert.equal(dist.byMarks[2].totalMarks, 7);
  assert.equal(dist.byMarks[2].questionCount, 1);
});

test('multi-year comparison detects consistent, new, and disappeared topics', () => {
  const chapters = makeChapters();
  const docs = [makeDoc('d2022', 2022), makeDoc('d2023', 2023), makeDoc('d2024', 2024)];
  const questions = [
    makeQ({ id: 'q1', documentId: 'd2022', academicYear: 2022, topicName: 'Gauss Law', marks: 5, questionText: 'Gauss 2022' }),
    makeQ({ id: 'q2', documentId: 'd2023', academicYear: 2023, topicName: 'Gauss Law', marks: 5, questionText: 'Gauss 2023' }),
    makeQ({ id: 'q3', documentId: 'd2024', academicYear: 2024, topicName: 'Gauss Law', marks: 5, questionText: 'Gauss 2024' }),
    makeQ({ id: 'q4', documentId: 'd2022', academicYear: 2022, topicName: 'Van de Graaff', marks: 5, questionText: 'VDG 2022' }),
    makeQ({ id: 'q5', documentId: 'd2024', academicYear: 2024, topicName: 'Dielectrics', marks: 3, questionText: 'Dielectric 2024' }),
  ];

  const comp = computeMultiYearComparison([2022, 2023, 2024], docs, questions, chapters, []);
  const byName = new Map(comp.topics.map((t) => [t.topicName, t]));
  assert.equal(byName.get('Gauss Law')?.status, 'consistent');
  assert.equal(byName.get('Van de Graaff')?.status, 'disappeared');
  assert.equal(byName.get('Dielectrics')?.status, 'new');
});

test('duplicate document SHA-256 detection and question pagination', () => {
  const docs = [makeDoc('d1', 2024, 'Set A', 'abc123')];
  assert.equal(findDuplicateDocument(docs, 'abc123')?.id, 'd1');
  assert.equal(findDuplicateDocument(docs, 'xyz789'), undefined);
  assert.equal(findDuplicateDocument(docs, 'abc123', 'd1'), undefined);

  const questions = Array.from({ length: 12 }, (_, i) =>
    makeQ({ id: `q-${i}`, documentId: 'd1', academicYear: 2024, marks: i % 2 === 0 ? 2 : 5, questionText: `Question number ${i}` })
  );
  const res = filterAndPaginateQuestions(questions, { marks: 5, page: 2, pageSize: 4 });
  assert.equal(res.total, 6);
  assert.equal(res.totalPages, 2);
  assert.equal(res.items.length, 2);
});
