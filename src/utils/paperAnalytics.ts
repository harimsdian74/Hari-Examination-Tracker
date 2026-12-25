import type {
  AnalyzerChapter,
  AnalyzerSubject,
  ExtractedQuestion,
  MarksCategoryStat,
  MultiYearComparisonResult,
  PaperTotalsSummary,
  QuestionAppearance,
  QuestionTypeStat,
  RankedRepeatItem,
  RepeatedQuestionGroup,
  TopicDeltaItem,
  UploadedDocument,
  ChapterYearStatsRow,
} from '../types/analyzer.ts';

/**
 * Normalizes question wording for deterministic exact-repeat matching
 * without altering the stored original wording.
 */
export function normalizeQuestionText(text: string): string {
  return text
    .toLowerCase()
    .replace(/^\s*(q\.?\s*)?\d+\s*[.):-]?\s*/i, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatMarksCategory(marks: number): string {
  const clean = Number.isInteger(marks) ? marks.toString() : marks.toFixed(1).replace(/\.0$/, '');
  return `${clean}-Mark`;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function hasConsecutiveYears(years: number[]): boolean {
  const sorted = [...new Set(years)].sort((a, b) => a - b);
  if (sorted.length < 2) return false;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === sorted[i - 1] + 1) return true;
  }
  return false;
}

export function getSortedUniqueYears(documents: UploadedDocument[]): number[] {
  return [...new Set(documents.map((d) => d.academicYear).filter((y) => Number.isFinite(y)))].sort((a, b) => a - b);
}

/**
 * Computes effective top-level questions for a document so parent questions
 * and their child sub-questions are never double-counted.
 */
export function getCountableQuestions(questions: ExtractedQuestion[]): ExtractedQuestion[] {
  const questionById = new Map(questions.map((q) => [q.id, q]));
  const childrenByParent = new Map<string, ExtractedQuestion[]>();

  for (const q of questions) {
    if (q.isSubQuestion && q.parentQuestionId && questionById.has(q.parentQuestionId)) {
      const list = childrenByParent.get(q.parentQuestionId) ?? [];
      list.push(q);
      childrenByParent.set(q.parentQuestionId, list);
    }
  }

  return questions.filter((q) => {
    if (!q.isSubQuestion || !q.parentQuestionId) return true;
    const parent = questionById.get(q.parentQuestionId);
    if (!parent) return true;
    // If parent carries positive marks, count the parent once to avoid double-counting.
    // If parent has 0 marks, count the child sub-questions instead.
    return parent.marks <= 0;
  });
}

/**
 * Computes deterministic paper totals separating marks offered vs
 * required/max examinable marks so either/or internal choices are never double-counted.
 */
export function computePaperTotals(
  doc: UploadedDocument,
  allQuestions: ExtractedQuestion[]
): PaperTotalsSummary {
  const docQuestions = allQuestions.filter((q) => q.documentId === doc.id);
  const subQuestions = docQuestions.filter((q) => q.isSubQuestion);
  const countable = getCountableQuestions(docQuestions);

  let offeredMarks = 0;
  let compulsoryMarks = 0;
  let internalChoiceOfferedMarks = 0;

  const choiceGroups = new Map<string, ExtractedQuestion[]>();

  for (const q of countable) {
    const marks = Math.max(0, Number(q.marks) || 0);
    offeredMarks += marks;
    if (q.isInternalChoice && q.choiceGroupId) {
      internalChoiceOfferedMarks += marks;
      const list = choiceGroups.get(q.choiceGroupId) ?? [];
      list.push(q);
      choiceGroups.set(q.choiceGroupId, list);
    } else {
      compulsoryMarks += marks;
    }
  }

  let internalChoiceRequiredMarks = 0;
  for (const [, groupItems] of choiceGroups.entries()) {
    const pickCount = Math.max(1, Math.min(groupItems.length, Math.max(...groupItems.map((item) => item.choicePickCount || 1))));
    const sortedMarks = groupItems.map((item) => Math.max(0, Number(item.marks) || 0)).sort((a, b) => b - a);
    const groupRequired = sortedMarks.slice(0, pickCount).reduce((sum, m) => sum + m, 0);
    internalChoiceRequiredMarks += groupRequired;
  }

  const maxExaminableMarks = round2(compulsoryMarks + internalChoiceRequiredMarks);
  const offeredRounded = round2(offeredMarks);

  let validationStatus: PaperTotalsSummary['validationStatus'] = 'unconfirmed';
  let differenceFromOfficial: number | null = null;
  let validationNote = 'Official paper maximum has not been confirmed by a teacher yet.';

  if (doc.officialMaxMarks !== null && Number.isFinite(doc.officialMaxMarks) && doc.officialMaxMarks > 0) {
    differenceFromOfficial = round2(maxExaminableMarks - doc.officialMaxMarks);
    if (!doc.officialMaxConfirmed) {
      validationStatus = 'unconfirmed';
      validationNote = `Max examinable is ${maxExaminableMarks} vs entered ${doc.officialMaxMarks} (awaiting teacher confirmation).`;
    } else if (Math.abs(differenceFromOfficial) < 0.01) {
      validationStatus = 'matched';
      validationNote = `Matches confirmed official paper max (${doc.officialMaxMarks} marks).`;
    } else {
      validationStatus = 'mismatch';
      validationNote = `Differs from confirmed official max (${doc.officialMaxMarks}) by ${differenceFromOfficial > 0 ? '+' : ''}${differenceFromOfficial} marks. Review extracted marks or internal choices.`;
    }
  }

  return {
    documentId: doc.id,
    academicYear: doc.academicYear,
    paperSet: doc.paperSet,
    totalTopLevelQuestions: countable.length,
    totalSubQuestions: subQuestions.length,
    offeredMarks: offeredRounded,
    compulsoryMarks: round2(compulsoryMarks),
    internalChoiceOfferedMarks: round2(internalChoiceOfferedMarks),
    internalChoiceRequiredMarks: round2(internalChoiceRequiredMarks),
    internalChoiceGroupCount: choiceGroups.size,
    maxExaminableMarks,
    officialMaxMarks: doc.officialMaxMarks,
    officialMaxConfirmed: doc.officialMaxConfirmed,
    differenceFromOfficial,
    validationStatus,
    validationNote,
  };
}

/**
 * Computes effective required marks contribution per question inside a document.
 * For internal-choice groups with N options and pick K, distributes K/N share proportionally
 * ONLY when requested for strict paper-max percentages, while keeping exact offered marks intact.
 */
function getChoiceShareFactor(q: ExtractedQuestion, allCountableInDoc: ExtractedQuestion[]): number {
  if (!q.isInternalChoice || !q.choiceGroupId) return 1;
  const peers = allCountableInDoc.filter((item) => item.choiceGroupId === q.choiceGroupId);
  if (peers.length === 0) return 1;
  const pickCount = Math.max(1, Math.min(peers.length, Math.max(...peers.map((p) => p.choicePickCount || 1))));
  return pickCount / peers.length;
}

export interface AnalyticsFilterOptions {
  subjectId?: string | 'all';
  years?: number[];
  examTypes?: string[];
  marksMode?: 'offered' | 'required_share';
}

export function filterDocuments(documents: UploadedDocument[], options?: AnalyticsFilterOptions): UploadedDocument[] {
  return documents.filter((doc) => {
    if (options?.subjectId && options.subjectId !== 'all' && doc.subjectId !== options.subjectId) return false;
    if (options?.years && options.years.length > 0 && !options.years.includes(doc.academicYear)) return false;
    if (options?.examTypes && options.examTypes.length > 0 && !options.examTypes.includes(doc.examType)) return false;
    return true;
  });
}

/**
 * Builds dynamic Chapter-Wise Year-by-Year Marks Table across unlimited academic years.
 * Average denominator is explicitly documented (number of distinct uploaded years).
 */
export function computeChapterYearMatrix(
  subjects: AnalyzerSubject[],
  chapters: AnalyzerChapter[],
  documents: UploadedDocument[],
  questions: ExtractedQuestion[],
  repeatGroups: RepeatedQuestionGroup[],
  options?: AnalyticsFilterOptions
): { years: number[]; rows: ChapterYearStatsRow[]; totalAnalyzedMarks: number; papersCount: number } {
  const filteredDocs = filterDocuments(documents, options);
  const years = getSortedUniqueYears(filteredDocs);
  const docIds = new Set(filteredDocs.map((d) => d.id));
  const filteredQuestions = questions.filter((q) => docIds.has(q.documentId));
  const subjectById = new Map(subjects.map((s) => [s.id, s]));

  const relevantChapters = chapters.filter((ch) =>
    !options?.subjectId || options.subjectId === 'all' ? true : ch.subjectId === options.subjectId
  );

  // Include an "Unassigned Chapter" row only when there are questions without a chapterId.
  const unassignedQuestions = filteredQuestions.filter((q) => !q.chapterId);

  const countableByDoc = new Map<string, ExtractedQuestion[]>();
  for (const doc of filteredDocs) {
    countableByDoc.set(doc.id, getCountableQuestions(filteredQuestions.filter((q) => q.documentId === doc.id)));
  }

  const repeatCountByChapter = new Map<string, number>();
  for (const group of repeatGroups) {
    if (group.status === 'rejected') continue;
    if (options?.subjectId && options.subjectId !== 'all' && group.subjectId !== options.subjectId) continue;
    const relevantApps = group.appearances.filter((app) => docIds.has(app.documentId));
    if (relevantApps.length >= 2 && group.chapterId) {
      repeatCountByChapter.set(group.chapterId, (repeatCountByChapter.get(group.chapterId) ?? 0) + relevantApps.length);
    }
  }

  const useRequiredShare = options?.marksMode === 'required_share';
  let grandTotalMarks = 0;

  const computeRow = (
    chapterId: string,
    chapterNumber: number,
    chapterName: string,
    subjectId: string,
    chapterQuestions: ExtractedQuestion[]
  ): ChapterYearStatsRow => {
    const yearMarks: Record<number, number> = {};
    const yearQuestionCounts: Record<number, number> = {};
    for (const y of years) {
      yearMarks[y] = 0;
      yearQuestionCounts[y] = 0;
    }

    let totalMarks = 0;
    let totalQuestions = 0;

    for (const doc of filteredDocs) {
      const docCountable = countableByDoc.get(doc.id) ?? [];
      for (const q of docCountable) {
        const belongs = chapterId === '__unassigned__' ? !q.chapterId : q.chapterId === chapterId;
        if (!belongs) continue;
        const rawMarks = Math.max(0, Number(q.marks) || 0);
        const factor = useRequiredShare ? getChoiceShareFactor(q, docCountable) : 1;
        const contribution = rawMarks * factor;
        yearMarks[doc.academicYear] = round2((yearMarks[doc.academicYear] ?? 0) + contribution);
        yearQuestionCounts[doc.academicYear] = (yearQuestionCounts[doc.academicYear] ?? 0) + 1;
        totalMarks += contribution;
        totalQuestions += 1;
      }
    }

    // Track total across full chapter set (all marks counted strictly).
    const unusedNote = chapterQuestions.length;
    void unusedNote;

    totalMarks = round2(totalMarks);
    grandTotalMarks += totalMarks;

    const yearValues = years.map((y) => yearMarks[y] ?? 0);
    const averageDenominator = years.length;
    const averageMarksPerYear = averageDenominator > 0 ? round2(totalMarks / averageDenominator) : 0;
    const minYearMarks = yearValues.length > 0 ? Math.min(...yearValues) : 0;
    const maxYearMarks = yearValues.length > 0 ? Math.max(...yearValues) : 0;
    const peakYears = maxYearMarks > 0 ? years.filter((y) => yearMarks[y] === maxYearMarks) : [];
    const yearsPresent = years.filter((y) => (yearMarks[y] ?? 0) > 0).length;
    const repeatAppearances = repeatCountByChapter.get(chapterId) ?? 0;

    const averageDenominatorNote =
      averageDenominator === 0
        ? 'No papers uploaded yet'
        : `Total marks ÷ ${averageDenominator} uploaded academic year${averageDenominator === 1 ? '' : 's'} (${years[0]}${years.length > 1 ? `–${years[years.length - 1]}` : ''})`;

    return {
      chapterId,
      chapterNumber,
      chapterName,
      subjectId,
      subjectName: subjectById.get(subjectId)?.name ?? (subjectId === '__mixed__' ? 'Multiple' : subjectId),
      yearMarks,
      yearQuestionCounts,
      totalMarks,
      totalQuestions,
      averageMarksPerYear,
      averageDenominator,
      averageDenominatorNote,
      percentOfPaperMarks: 0,
      minYearMarks,
      maxYearMarks,
      peakYears,
      yearsPresent,
      repeatAppearances,
      priorityTier: 'Insufficient Data',
      priorityScore: 0,
      priorityReason: 'Upload at least one analyzed question paper to compute historical priority.',
    };
  };

  const rows: ChapterYearStatsRow[] = relevantChapters
    .sort((a, b) => a.number - b.number || a.name.localeCompare(b.name))
    .map((ch) =>
      computeRow(
        ch.id,
        ch.number,
        ch.name,
        ch.subjectId,
        filteredQuestions.filter((q) => q.chapterId === ch.id)
      )
    );

  if (unassignedQuestions.length > 0) {
    rows.push(
      computeRow(
        '__unassigned__',
        999,
        'Unassigned / Needs Review',
        options?.subjectId && options.subjectId !== 'all' ? options.subjectId : '__mixed__',
        unassignedQuestions
      )
    );
  }

  // Second pass: percent of total marks & transparent historical-pattern priority tier
  const maxChapterTotal = Math.max(0, ...rows.map((r) => r.totalMarks));
  const maxRepeats = Math.max(0, ...rows.map((r) => r.repeatAppearances));

  for (const row of rows) {
    row.percentOfPaperMarks = grandTotalMarks > 0 ? round2((row.totalMarks / grandTotalMarks) * 100) : 0;

    if (years.length === 0 || row.totalQuestions === 0) {
      row.priorityTier = 'Insufficient Data';
      row.priorityScore = 0;
      row.priorityReason =
        years.length === 0
          ? 'No uploaded papers in this filter.'
          : 'No questions from this chapter appeared in the uploaded papers yet.';
      continue;
    }

    const weightComponent = maxChapterTotal > 0 ? (row.totalMarks / maxChapterTotal) * 45 : 0;
    const consistencyComponent = (row.yearsPresent / years.length) * 35;
    const repeatComponent = maxRepeats > 0 ? (row.repeatAppearances / maxRepeats) * 20 : 0;
    const score = round2(weightComponent + consistencyComponent + repeatComponent);
    row.priorityScore = score;

    if (score >= 65) {
      row.priorityTier = 'High Priority';
    } else if (score >= 38) {
      row.priorityTier = 'Medium Priority';
    } else {
      row.priorityTier = 'Standard Coverage';
    }

    row.priorityReason = `Based on historical pattern: ${row.percentOfPaperMarks}% of analyzed marks, appeared in ${row.yearsPresent}/${years.length} uploaded year${years.length === 1 ? '' : 's'}, ${row.repeatAppearances} repeated question appearances. Study the full syllabus alongside priority chapters.`;
  }

  return {
    years,
    rows,
    totalAnalyzedMarks: round2(grandTotalMarks),
    papersCount: filteredDocs.length,
  };
}

/**
 * Dynamic marks category and question type distributions.
 * Never hardcodes 2/3/5 marks; keeps question count strictly separate from total marks.
 */
export function computeMarksDistribution(
  documents: UploadedDocument[],
  questions: ExtractedQuestion[],
  options?: AnalyticsFilterOptions & { chapterId?: string | 'all' }
): {
  byMarks: MarksCategoryStat[];
  byQuestionType: QuestionTypeStat[];
  byYear: Array<{ year: number; questionCount: number; totalMarks: number; categories: Record<string, { count: number; marks: number }> }>;
  totalQuestions: number;
  totalMarks: number;
} {
  const filteredDocs = filterDocuments(documents, options);
  const docIds = new Set(filteredDocs.map((d) => d.id));
  const useRequiredShare = options?.marksMode === 'required_share';

  const marksMap = new Map<number, { count: number; marks: number }>();
  const typeMap = new Map<string, { count: number; marks: number }>();
  const yearMap = new Map<number, { count: number; marks: number; categories: Record<string, { count: number; marks: number }> }>();

  let totalQuestions = 0;
  let totalMarks = 0;

  for (const doc of filteredDocs) {
    const docQuestions = questions.filter((q) => q.documentId === doc.id && docIds.has(q.documentId));
    const countable = getCountableQuestions(docQuestions);

    for (const q of countable) {
      if (options?.chapterId && options.chapterId !== 'all') {
        if (options.chapterId === '__unassigned__' ? q.chapterId : q.chapterId !== options.chapterId) continue;
      }

      const rawMarks = Math.max(0, Number(q.marks) || 0);
      const factor = useRequiredShare ? getChoiceShareFactor(q, countable) : 1;
      const effective = rawMarks * factor;
      const catLabel = formatMarksCategory(rawMarks);

      const mEntry = marksMap.get(rawMarks) ?? { count: 0, marks: 0 };
      mEntry.count += 1;
      mEntry.marks += effective;
      marksMap.set(rawMarks, mEntry);

      const typeKey = (q.questionType || 'Unclassified').trim();
      const tEntry = typeMap.get(typeKey) ?? { count: 0, marks: 0 };
      tEntry.count += 1;
      tEntry.marks += effective;
      typeMap.set(typeKey, tEntry);

      const yEntry = yearMap.get(doc.academicYear) ?? { count: 0, marks: 0, categories: {} };
      yEntry.count += 1;
      yEntry.marks += effective;
      if (!yEntry.categories[catLabel]) yEntry.categories[catLabel] = { count: 0, marks: 0 };
      yEntry.categories[catLabel].count += 1;
      yEntry.categories[catLabel].marks = round2(yEntry.categories[catLabel].marks + effective);
      yearMap.set(doc.academicYear, yEntry);

      totalQuestions += 1;
      totalMarks += effective;
    }
  }

  totalMarks = round2(totalMarks);

  const byMarks: MarksCategoryStat[] = [...marksMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([marks, entry]) => ({
      marks,
      label: formatMarksCategory(marks),
      questionCount: entry.count,
      totalMarks: round2(entry.marks),
      percentOfQuestions: totalQuestions > 0 ? round2((entry.count / totalQuestions) * 100) : 0,
      percentOfMarks: totalMarks > 0 ? round2((entry.marks / totalMarks) * 100) : 0,
    }));

  const byQuestionType: QuestionTypeStat[] = [...typeMap.entries()]
    .sort((a, b) => b[1].marks - a[1].marks || a[0].localeCompare(b[0]))
    .map(([questionType, entry]) => ({
      questionType,
      questionCount: entry.count,
      totalMarks: round2(entry.marks),
      percentOfQuestions: totalQuestions > 0 ? round2((entry.count / totalQuestions) * 100) : 0,
      percentOfMarks: totalMarks > 0 ? round2((entry.marks / totalMarks) * 100) : 0,
    }));

  const byYear = [...yearMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, entry]) => ({
      year,
      questionCount: entry.count,
      totalMarks: round2(entry.marks),
      categories: entry.categories,
    }));

  return {
    byMarks,
    byQuestionType,
    byYear,
    totalQuestions,
    totalMarks,
  };
}

/**
 * Ranks repeated question groups transparently, clearly separating
 * totalAppearances (all sets/papers) from distinctYears (unique academic years).
 */
export function computeRepeatedQuestionRanking(
  repeatGroups: RepeatedQuestionGroup[],
  documents: UploadedDocument[],
  options?: {
    subjectId?: string | 'all';
    chapterId?: string | 'all';
    category?: 'all' | 'exact' | 'similar' | 'same_concept';
    minMarks?: number;
    minDistinctYears?: number;
    consecutiveOnly?: boolean;
    includeUnconfirmed?: boolean;
    years?: number[];
  }
): RankedRepeatItem[] {
  const validDocIds = new Set(filterDocuments(documents, { subjectId: options?.subjectId, years: options?.years }).map((d) => d.id));

  const ranked: RankedRepeatItem[] = [];

  for (const group of repeatGroups) {
    if (group.status === 'rejected') continue;
    if (options?.includeUnconfirmed === false && group.status !== 'confirmed') continue;
    if (options?.subjectId && options.subjectId !== 'all' && group.subjectId !== options.subjectId) continue;
    if (options?.chapterId && options.chapterId !== 'all' && group.chapterId !== options.chapterId) continue;
    if (options?.category && options.category !== 'all' && group.category !== options.category) continue;

    const filteredAppearances = group.appearances.filter((a) => validDocIds.has(a.documentId));
    if (filteredAppearances.length < 2) continue;

    const yearsList = [...new Set(filteredAppearances.map((a) => a.academicYear))].sort((a, b) => a - b);
    const distinctYears = yearsList.length;
    const totalAppearances = filteredAppearances.length;
    const consecutive = hasConsecutiveYears(yearsList);
    const maxMarks = Math.max(0, ...filteredAppearances.map((a) => a.marks));

    if (options?.minMarks && maxMarks < options.minMarks) continue;
    if (options?.minDistinctYears && distinctYears < options.minDistinctYears) continue;
    if (options?.consecutiveOnly && !consecutive) continue;

    // Score gives higher weight to distinct academic years than multiple sets in the same year.
    const categoryBonus = group.category === 'exact' ? 8 : group.category === 'similar' ? 4 : 2;
    const consecutiveBonus = consecutive ? 10 : 0;
    const score = round2(distinctYears * 30 + totalAppearances * 8 + maxMarks * 2 + consecutiveBonus + categoryBonus);

    const rankingExplanation = `${distinctYears} distinct academic year${distinctYears === 1 ? '' : 's'} (${yearsList.join(', ')}), ${totalAppearances} total appearance${totalAppearances === 1 ? '' : 's'}${totalAppearances > distinctYears ? ' (includes multiple sets/papers in same year)' : ''}, up to ${maxMarks} mark${maxMarks === 1 ? '' : 's'}${consecutive ? ', consecutive years detected' : ''}.`;

    ranked.push({
      group: {
        ...group,
        appearances: filteredAppearances,
        totalAppearances,
        distinctYears,
        yearsList,
        consecutiveYears: consecutive,
        maxMarks,
      },
      rank: 0,
      score,
      rankingExplanation,
    });
  }

  ranked.sort((a, b) => {
    if (b.group.distinctYears !== a.group.distinctYears) return b.group.distinctYears - a.group.distinctYears;
    if (b.group.totalAppearances !== a.group.totalAppearances) return b.group.totalAppearances - a.group.totalAppearances;
    if (b.group.maxMarks !== a.group.maxMarks) return b.group.maxMarks - a.group.maxMarks;
    return b.score - a.score;
  });

  return ranked.map((item, idx) => ({ ...item, rank: idx + 1 }));
}

/**
 * Compares any 2 or more selected academic years dynamically.
 */
export function computeMultiYearComparison(
  selectedYears: number[],
  documents: UploadedDocument[],
  questions: ExtractedQuestion[],
  chapters: AnalyzerChapter[],
  repeatGroups: RepeatedQuestionGroup[],
  options?: { subjectId?: string | 'all'; marksMode?: 'offered' | 'required_share' }
): MultiYearComparisonResult {
  const years = [...new Set(selectedYears)].sort((a, b) => a - b);
  const filteredDocs = filterDocuments(documents, { subjectId: options?.subjectId, years });
  const docIds = new Set(filteredDocs.map((d) => d.id));
  const useRequiredShare = options?.marksMode === 'required_share';

  const yearTotals: MultiYearComparisonResult['yearTotals'] = {};
  for (const y of years) {
    const yDocs = filteredDocs.filter((d) => d.academicYear === y);
    let qCount = 0;
    let offered = 0;
    let maxEx = 0;
    for (const d of yDocs) {
      const t = computePaperTotals(d, questions);
      qCount += t.totalTopLevelQuestions;
      offered += t.offeredMarks;
      maxEx += t.maxExaminableMarks;
    }
    yearTotals[y] = {
      documents: yDocs.length,
      questions: qCount,
      offeredMarks: round2(offered),
      maxExaminableMarks: round2(maxEx),
    };
  }

  const relevantChapters = chapters
    .filter((ch) => (!options?.subjectId || options.subjectId === 'all' ? true : ch.subjectId === options.subjectId))
    .sort((a, b) => a.number - b.number || a.name.localeCompare(b.name));

  const chapterById = new Map(relevantChapters.map((c) => [c.id, c]));
  const topicMap = new Map<string, TopicDeltaItem>();

  const chapterDeltas = relevantChapters.map((ch) => {
    const marksByYear: Record<number, number> = {};
    for (const y of years) marksByYear[y] = 0;

    for (const doc of filteredDocs) {
      const docQ = questions.filter((q) => q.documentId === doc.id);
      const countable = getCountableQuestions(docQ);
      for (const q of countable) {
        if (q.chapterId !== ch.id) continue;
        const factor = useRequiredShare ? getChoiceShareFactor(q, countable) : 1;
        marksByYear[doc.academicYear] = round2((marksByYear[doc.academicYear] ?? 0) + Math.max(0, q.marks) * factor);
      }
    }

    const first = years.length > 0 ? marksByYear[years[0]] ?? 0 : 0;
    const last = years.length > 0 ? marksByYear[years[years.length - 1]] ?? 0 : 0;
    const deltaFirstToLast = round2(last - first);
    const deltaPercent = first > 0 ? round2((deltaFirstToLast / first) * 100) : null;

    return {
      chapterId: ch.id,
      chapterNumber: ch.number,
      chapterName: ch.name,
      marksByYear,
      deltaFirstToLast,
      deltaPercent,
    };
  });

  // Topic tracking across selected years
  for (const doc of filteredDocs) {
    const docQ = questions.filter((q) => q.documentId === doc.id);
    const countable = getCountableQuestions(docQ);
    for (const q of countable) {
      const cleanTopic = (q.topicName || '').trim();
      if (!cleanTopic) continue;
      const key = `${q.chapterId ?? 'unassigned'}::${cleanTopic.toLowerCase()}`;
      if (!topicMap.has(key)) {
        const initMarks: Record<number, number> = {};
        for (const y of years) initMarks[y] = 0;
        topicMap.set(key, {
          topicKey: key,
          topicName: cleanTopic,
          chapterId: q.chapterId,
          chapterName: q.chapterId ? chapterById.get(q.chapterId)?.name ?? q.chapterNameSnapshot : 'Unassigned',
          marksByYear: initMarks,
          totalMarks: 0,
          yearsPresent: [],
          status: 'intermittent',
        });
      }
      const entry = topicMap.get(key)!;
      const factor = useRequiredShare ? getChoiceShareFactor(q, countable) : 1;
      const val = Math.max(0, q.marks) * factor;
      entry.marksByYear[doc.academicYear] = round2((entry.marksByYear[doc.academicYear] ?? 0) + val);
      entry.totalMarks = round2(entry.totalMarks + val);
    }
  }

  const topics: TopicDeltaItem[] = [...topicMap.values()].map((entry) => {
    const present = years.filter((y) => (entry.marksByYear[y] ?? 0) > 0);
    entry.yearsPresent = present;
    if (years.length >= 2) {
      const latest = years[years.length - 1];
      const earliest = years[0];
      const inLatest = present.includes(latest);
      if (present.length === years.length) {
        entry.status = 'consistent';
      } else if (present.length === 1 && present[0] === latest) {
        entry.status = 'new';
      } else if (!inLatest && present.includes(earliest)) {
        entry.status = 'disappeared';
      } else if (inLatest && years.length >= 3) {
        // Check for gap before latest appearance
        let sawGap = false;
        const firstIdx = years.indexOf(present[0]);
        for (let i = firstIdx + 1; i < years.length - 1; i++) {
          if (!present.includes(years[i])) sawGap = true;
        }
        entry.status = sawGap ? 'returned' : 'intermittent';
      } else {
        entry.status = 'intermittent';
      }
    }
    return entry;
  });

  topics.sort((a, b) => b.totalMarks - a.totalMarks || a.topicName.localeCompare(b.topicName));

  const repeatedAcrossAllSelected = repeatGroups.filter((g) => {
    if (g.status === 'rejected') return false;
    if (options?.subjectId && options.subjectId !== 'all' && g.subjectId !== options.subjectId) return false;
    const apps = g.appearances.filter((a) => docIds.has(a.documentId));
    const appYears = new Set(apps.map((a) => a.academicYear));
    return years.length >= 2 && years.every((y) => appYears.has(y));
  });

  return {
    years,
    yearTotals,
    chapterDeltas,
    topics,
    repeatedAcrossAllSelected,
  };
}

/**
 * Deterministic exact-match repeater pre-grouping by normalized fingerprint.
 * Preserves existing confirmed/rejected teacher decisions by matching fingerprints.
 */
export function buildDeterministicExactGroups(
  questions: ExtractedQuestion[],
  documents: UploadedDocument[],
  chapters: AnalyzerChapter[],
  existingGroups: RepeatedQuestionGroup[],
  nowIso: string
): RepeatedQuestionGroup[] {
  const docById = new Map(documents.map((d) => [d.id, d]));
  const chapterById = new Map(chapters.map((c) => [c.id, c]));

  const existingByKey = new Map<string, RepeatedQuestionGroup>();
  for (const g of existingGroups) {
    if (g.category === 'exact') {
      existingByKey.set(`${g.subjectId}::${normalizeQuestionText(g.canonicalText)}`, g);
    }
  }

  const buckets = new Map<string, ExtractedQuestion[]>();
  for (const q of questions) {
    const fp = q.normalizedFingerprint || normalizeQuestionText(q.questionText);
    if (!fp || fp.length < 10) continue;
    const key = `${q.subjectId}::${fp}`;
    const list = buckets.get(key) ?? [];
    list.push(q);
    buckets.set(key, list);
  }

  const groups: RepeatedQuestionGroup[] = [];
  for (const [key, items] of buckets.entries()) {
    if (items.length < 2) continue;
    const first = items[0];
    const appearances: QuestionAppearance[] = items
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

    if (appearances.length < 2) continue;

    const yearsList = [...new Set(appearances.map((a) => a.academicYear))].sort((a, b) => a - b);
    const existing = existingByKey.get(key);
    groups.push({
      id: existing?.id ?? `grp-exact-${hashShort(key)}`,
      subjectId: first.subjectId,
      chapterId: first.chapterId,
      topicName: first.topicName || 'General',
      canonicalText: first.questionText,
      category: 'exact',
      status: existing?.status ?? 'auto',
      questionIds: items.map((q) => q.id),
      appearances,
      totalAppearances: appearances.length,
      distinctYears: yearsList.length,
      yearsList,
      consecutiveYears: hasConsecutiveYears(yearsList),
      maxMarks: Math.max(...appearances.map((a) => a.marks)),
      avgConfidence: round2(items.reduce((s, q) => s + q.confidence, 0) / items.length),
      explanation: `Exact normalized wording match across ${appearances.length} appearance${appearances.length === 1 ? '' : 's'} in ${yearsList.length} distinct academic year${yearsList.length === 1 ? '' : 's'}.`,
      reviewedBy: existing?.reviewedBy ?? null,
      reviewedAt: existing?.reviewedAt ?? null,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    });
  }

  return groups;
}

function hashShort(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Checks whether an incoming SHA-256 hash already exists in uploaded documents.
 */
export function findDuplicateDocument(documents: UploadedDocument[], sha256: string, excludeId?: string): UploadedDocument | undefined {
  return documents.find((d) => d.sha256 === sha256 && d.id !== excludeId);
}

export interface QuestionFilterParams {
  search?: string;
  subjectId?: string | 'all';
  chapterId?: string | 'all';
  year?: number | 'all';
  marks?: number | 'all';
  questionType?: string | 'all';
  reviewStatus?: string | 'all';
  onlyInternalChoice?: boolean;
  sortBy?: 'year_desc' | 'year_asc' | 'marks_desc' | 'marks_asc' | 'confidence_asc' | 'question_num';
  page?: number;
  pageSize?: number;
}

export function filterAndPaginateQuestions(
  questions: ExtractedQuestion[],
  filters: QuestionFilterParams
): { items: ExtractedQuestion[]; total: number; page: number; pageSize: number; totalPages: number } {
  const search = (filters.search ?? '').trim().toLowerCase();

  let filtered = questions.filter((q) => {
    if (filters.subjectId && filters.subjectId !== 'all' && q.subjectId !== filters.subjectId) return false;
    if (filters.chapterId && filters.chapterId !== 'all') {
      if (filters.chapterId === '__unassigned__' ? q.chapterId : q.chapterId !== filters.chapterId) return false;
    }
    if (filters.year && filters.year !== 'all' && q.academicYear !== filters.year) return false;
    if (filters.marks !== undefined && filters.marks !== 'all' && q.marks !== filters.marks) return false;
    if (filters.questionType && filters.questionType !== 'all' && q.questionType !== filters.questionType) return false;
    if (filters.reviewStatus && filters.reviewStatus !== 'all' && q.reviewStatus !== filters.reviewStatus) return false;
    if (filters.onlyInternalChoice && !q.isInternalChoice) return false;

    if (search) {
      const hay = `${q.questionText} ${q.questionNumber} ${q.chapterNameSnapshot} ${q.topicName} ${q.sectionLabel} ${q.academicYear} ${q.paperSet}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const sortBy = filters.sortBy ?? 'year_desc';
  filtered = [...filtered].sort((a, b) => {
    switch (sortBy) {
      case 'year_asc':
        return a.academicYear - b.academicYear || a.sortOrder - b.sortOrder;
      case 'marks_desc':
        return b.marks - a.marks || b.academicYear - a.academicYear;
      case 'marks_asc':
        return a.marks - b.marks || b.academicYear - a.academicYear;
      case 'confidence_asc':
        return a.confidence - b.confidence || b.academicYear - a.academicYear;
      case 'question_num':
        return a.academicYear - b.academicYear || a.sortOrder - b.sortOrder;
      case 'year_desc':
      default:
        return b.academicYear - a.academicYear || a.sortOrder - b.sortOrder;
    }
  });

  const pageSize = Math.max(1, Math.min(200, filters.pageSize ?? 25));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(totalPages, filters.page ?? 1));
  const start = (page - 1) * pageSize;

  return {
    items: filtered.slice(start, start + pageSize),
    total,
    page,
    pageSize,
    totalPages,
  };
}

/**
 * Generates compact verified database context for the Hari AI Exam Analyst chatbot
 * so the model cites actual figures and never hallucinates missing years or marks.
 */
export function buildChatGroundingContext(
  subjects: AnalyzerSubject[],
  chapters: AnalyzerChapter[],
  documents: UploadedDocument[],
  questions: ExtractedQuestion[],
  repeatGroups: RepeatedQuestionGroup[],
  options?: { subjectId?: string | 'all'; years?: number[] }
) {
  const filteredDocs = filterDocuments(documents, options);
  const matrix = computeChapterYearMatrix(subjects, chapters, documents, questions, repeatGroups, options);
  const dist = computeMarksDistribution(documents, questions, options);
  const rankedRepeats = computeRepeatedQuestionRanking(repeatGroups, documents, {
    subjectId: options?.subjectId,
    years: options?.years,
  });

  const docIds = new Set(filteredDocs.map((d) => d.id));
  const filteredQuestions = questions.filter((q) => docIds.has(q.documentId));

  return {
    uploadedPapers: filteredDocs.map((d) => ({
      documentId: d.id,
      fileName: d.originalName,
      subject: subjects.find((s) => s.id === d.subjectId)?.name ?? d.subjectId,
      academicYear: d.academicYear,
      examType: d.examType,
      paperSet: d.paperSet,
      status: d.processingStatus,
      totals: computePaperTotals(d, questions),
    })),
    yearsAvailable: matrix.years,
    totalQuestions: filteredQuestions.length,
    totalOfferedMarks: dist.totalMarks,
    marksDistribution: dist.byMarks,
    questionTypeDistribution: dist.byQuestionType,
    chapterYearSummary: matrix.rows.filter((r) => r.totalQuestions > 0).map((r) => ({
      chapter: r.chapterName,
      chapterNumber: r.chapterNumber,
      subject: r.subjectName,
      totalMarks: r.totalMarks,
      averageMarksPerYear: r.averageMarksPerYear,
      denominatorNote: r.averageDenominatorNote,
      percentOfMarks: r.percentOfPaperMarks,
      yearMarks: r.yearMarks,
      peakYears: r.peakYears,
      repeatAppearances: r.repeatAppearances,
      priorityTier: r.priorityTier,
    })),
    topRepeatedQuestions: rankedRepeats.slice(0, 25).map((r) => ({
      rank: r.rank,
      category: r.group.category,
      questionText: r.group.canonicalText,
      distinctYears: r.group.distinctYears,
      totalAppearances: r.group.totalAppearances,
      yearsList: r.group.yearsList,
      maxMarks: r.group.maxMarks,
      sources: r.group.appearances.map((a) => ({
        documentId: a.documentId,
        documentName: a.documentName,
        year: a.academicYear,
        paperSet: a.paperSet,
        questionNumber: a.questionNumber,
        pageNumber: a.pageNumber,
        chapterName: a.chapterName,
      })),
    })),
  };
}
