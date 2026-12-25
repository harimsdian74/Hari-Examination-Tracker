import { useState } from 'react';
import { Download } from 'lucide-react';
import { useAnalyzer } from '../../context/AnalyzerContext';
import { analyzerApi } from '../../lib/analyzerApi';
import {
  exportReportCsv,
  exportReportPdf,
  exportReportXlsx,
  type ReportExportMeta,
  type ReportTableDataset,
} from '../../lib/reportExport';
import type { ReportHistoryItem } from '../../types/analyzer';
import {
  computeChapterYearMatrix,
  computeMarksDistribution,
  computeMultiYearComparison,
  computeRepeatedQuestionRanking,
  getSortedUniqueYears,
} from '../../utils/paperAnalytics';
import { AnalyzerEmptyState, AnalyzerHeader, AnalyzerLoading } from './AnalyzerUi';

const REPORT_TYPES: Array<{
  id: ReportHistoryItem['reportType'];
  title: string;
  description: string;
}> = [
  { id: 'repeated_questions', title: 'Repeated Questions Report', description: 'Exact, similar, and same-concept groups with years and sources.' },
  { id: 'most_frequent', title: 'Most Frequently Asked Ranking', description: 'Ranked by distinct academic years, appearances, and marks.' },
  { id: 'chapter_year_marks', title: 'Chapter-Wise Year Comparison', description: 'Dynamic matrix for all uploaded years, avg, min, max, and peak year.' },
  { id: 'marks_distribution', title: 'Marks & Type Distribution', description: 'Question counts separated cleanly from total marks per category.' },
  { id: 'year_comparison', title: 'Year-over-Year Deltas', description: 'Chapter deltas and topic continuity across uploaded years.' },
  { id: 'subject_summary', title: 'Subject Overview Summary', description: 'Totals of uploaded papers, extracted questions, and repeats per subject.' },
  { id: 'study_priority', title: 'Historical Study Priority Report', description: 'Priority scores based strictly on past uploaded papers.' },
];

export function ReportsPage() {
  const { state, loading, refresh, setNotice } = useAnalyzer();
  const [subjectId, setSubjectId] = useState<string>('all');

  if (loading || !state) return <AnalyzerLoading />;

  const years = getSortedUniqueYears(state.documents);
  const yearRange = years.length > 0 ? `${years[0]}–${years[years.length - 1]}` : 'No papers uploaded';
  const subjectLabel =
    subjectId === 'all' ? 'All Subjects' : state.subjects.find((s) => s.id === subjectId)?.name ?? subjectId;

  const buildDataset = (reportType: ReportHistoryItem['reportType']): { meta: ReportExportMeta; data: ReportTableDataset } => {
    const generatedAt = new Date().toLocaleString();
    const baseMeta = (title: string, calculationMethod: string): ReportExportMeta => ({
      title,
      subjectLabel,
      yearRange,
      calculationMethod,
      generatedAt,
      sourceNote: 'Generated deterministically from uploaded verified database records. Historical patterns never guarantee future exam questions.',
    });

    if (reportType === 'repeated_questions' || reportType === 'most_frequent') {
      const ranked = computeRepeatedQuestionRanking(state.repeatGroups, state.documents, { subjectId });
      return {
        meta: baseMeta(
          reportType === 'most_frequent' ? 'Most Frequently Asked Questions' : 'Repeated Questions Report',
          'Distinct academic years counted separately from total paper-set appearances'
        ),
        data: {
          columns: ['Rank', 'Category', 'Question', 'Distinct Years', 'Appearances', 'Years', 'Max Marks', 'Status'],
          rows: ranked.map((r) => [
            r.rank,
            r.group.category,
            r.group.canonicalText,
            r.group.distinctYears,
            r.group.totalAppearances,
            r.group.yearsList.join(', '),
            r.group.maxMarks,
            r.group.status,
          ]),
        },
      };
    }

    if (reportType === 'chapter_year_marks' || reportType === 'study_priority') {
      const matrix = computeChapterYearMatrix(
        state.subjects,
        state.chapters,
        state.documents,
        state.questions,
        state.repeatGroups,
        { subjectId }
      );
      return {
        meta: baseMeta(
          reportType === 'study_priority' ? 'Historical Study Priority Report' : 'Chapter-Wise Year Comparison',
          `Deterministic chapter sums · Avg denominator = ${matrix.years.length} uploaded year(s)`
        ),
        data: {
          columns:
            reportType === 'study_priority'
              ? ['Ch #', 'Chapter', 'Total Marks', 'Avg/Yr', '% Share', 'Years Present', 'Repeats', 'Score', 'Priority']
              : ['Ch #', 'Chapter', ...matrix.years.map(String), 'Total', 'Avg/Yr', '% Share', 'Peak Year(s)'],
          rows: matrix.rows.map((r) =>
            reportType === 'study_priority'
              ? [
                  r.chapterNumber === 999 ? '—' : r.chapterNumber,
                  r.chapterName,
                  r.totalMarks,
                  r.averageMarksPerYear,
                  `${r.percentOfPaperMarks}%`,
                  `${r.yearsPresent}/${matrix.years.length}`,
                  r.repeatAppearances,
                  r.priorityScore,
                  r.priorityTier,
                ]
              : [
                  r.chapterNumber === 999 ? '—' : r.chapterNumber,
                  r.chapterName,
                  ...matrix.years.map((y) => r.yearMarks[y] ?? 0),
                  r.totalMarks,
                  r.averageMarksPerYear,
                  `${r.percentOfPaperMarks}%`,
                  r.peakYears.join(', ') || '—',
                ]
          ),
        },
      };
    }

    if (reportType === 'marks_distribution') {
      const dist = computeMarksDistribution(state.documents, state.questions, { subjectId });
      return {
        meta: baseMeta('Marks & Category Distribution', 'Dynamic mark categories separating question counts from total marks'),
        data: {
          columns: ['Category', 'Question Count', '% of Questions', 'Total Marks', '% of Marks'],
          rows: dist.byMarks.map((m) => [
            m.label,
            m.questionCount,
            `${m.percentOfQuestions}%`,
            m.totalMarks,
            `${m.percentOfMarks}%`,
          ]),
        },
      };
    }

    if (reportType === 'year_comparison') {
      const comp = computeMultiYearComparison(years, state.documents, state.questions, state.chapters, state.repeatGroups, {
        subjectId,
      });
      return {
        meta: baseMeta('Year-over-Year Chapter Deltas', 'Difference between earliest and latest uploaded academic years'),
        data: {
          columns: ['Chapter', ...comp.years.map(String), 'Delta'],
          rows: comp.chapterDeltas.map((d) => [
            d.chapterName,
            ...comp.years.map((y) => d.marksByYear[y] ?? 0),
            d.deltaFirstToLast,
          ]),
        },
      };
    }

    // subject_summary
    return {
      meta: baseMeta('Subject Summary Report', 'Counts aggregated across stored documents, questions, and repeat groups'),
      data: {
        columns: ['Subject', 'Code', 'Chapters', 'Uploaded Papers', 'Extracted Qs', 'Repeat Groups'],
        rows: state.subjects.map((s) => [
          s.name,
          s.code,
          state.chapters.filter((c) => c.subjectId === s.id).length,
          state.documents.filter((d) => d.subjectId === s.id).length,
          state.questions.filter((q) => q.subjectId === s.id).length,
          state.repeatGroups.filter((g) => g.subjectId === s.id && g.status !== 'rejected').length,
        ]),
      },
    };
  };

  const handleDownload = async (reportType: ReportHistoryItem['reportType'], format: 'csv' | 'xlsx' | 'pdf') => {
    const { meta, data } = buildDataset(reportType);
    if (format === 'csv') exportReportCsv(meta, data);
    if (format === 'xlsx') exportReportXlsx(meta, data);
    if (format === 'pdf') exportReportPdf(meta, data);
    await analyzerApi.logReport({
      reportType,
      format,
      subjectId,
      subjectLabel,
      yearRange,
      recordCount: data.rows.length,
      calculationMethod: meta.calculationMethod,
    });
    setNotice(`Downloaded ${meta.title} (${format.toUpperCase()}).`);
    await refresh();
  };

  return (
    <div>
      <AnalyzerHeader
        title="Reports & Exports"
        subtitle="Download verified analysis reports as PDF, Excel (.xlsx), or CSV with full metadata headers"
        actions={
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]"
          >
            <option value="all">All Subjects</option>
            {state.subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        }
      />

      {state.documents.length === 0 ? (
        <AnalyzerEmptyState
          title="No Question Paper Data to Export Yet"
          description="Upload and process PDF question papers first so exported reports reflect verified real exam data."
        />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {REPORT_TYPES.map((rep) => (
              <div key={rep.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 flex flex-col justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text)]">{rep.title}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">{rep.description}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(['pdf', 'xlsx', 'csv'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => void handleDownload(rep.id, fmt)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-3 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-elevated)] uppercase"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{fmt === 'xlsx' ? 'Excel' : fmt}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {state.reportHistory.length > 0 && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <h2 className="text-base font-semibold text-[var(--text)] mb-3">Export History</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--border)] text-xs text-[var(--text-muted)]">
                    <tr>
                      <th className="pb-2 pr-3 font-medium">Report</th>
                      <th className="pb-2 pr-3 font-medium">Format</th>
                      <th className="pb-2 pr-3 font-medium">Subject</th>
                      <th className="pb-2 pr-3 font-medium">Years</th>
                      <th className="pb-2 pr-3 font-medium text-right">Rows</th>
                      <th className="pb-2 font-medium">Generated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {state.reportHistory.slice(0, 20).map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 pr-3 font-medium text-[var(--text)] capitalize">
                          {item.reportType.replace(/_/g, ' ')}
                        </td>
                        <td className="py-2.5 pr-3 uppercase font-mono-num text-xs text-[var(--accent)]">{item.format}</td>
                        <td className="py-2.5 pr-3 text-[var(--text-muted)]">{item.subjectLabel}</td>
                        <td className="py-2.5 pr-3 font-mono-num text-xs text-[var(--text-muted)]">{item.yearRange}</td>
                        <td className="py-2.5 pr-3 font-mono-num text-right">{item.recordCount}</td>
                        <td className="py-2.5 text-xs text-[var(--text-muted)] font-mono-num">
                          {new Date(item.generatedAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
