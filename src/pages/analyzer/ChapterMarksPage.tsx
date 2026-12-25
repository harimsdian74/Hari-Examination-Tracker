import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useAnalyzer } from '../../context/AnalyzerContext';
import { analyzerApi } from '../../lib/analyzerApi';
import { exportReportCsv, exportReportPdf, exportReportXlsx } from '../../lib/reportExport';
import { computeChapterYearMatrix, computePaperTotals } from '../../utils/paperAnalytics';
import { AnalyzerEmptyState, AnalyzerHeader, AnalyzerLoading, getStatusColorClass } from './AnalyzerUi';

export function ChapterMarksPage() {
  const { state, loading, setNotice } = useAnalyzer();
  const [subjectId, setSubjectId] = useState<string>('all');
  const [marksMode, setMarksMode] = useState<'offered' | 'required_share'>('offered');
  const [sortKey, setSortKey] = useState<'chapter' | 'total' | 'avg' | 'percent'>('total');

  const matrix = useMemo(() => {
    if (!state) return null;
    return computeChapterYearMatrix(
      state.subjects,
      state.chapters,
      state.documents,
      state.questions,
      state.repeatGroups,
      { subjectId, marksMode }
    );
  }, [state, subjectId, marksMode]);

  const paperTotals = useMemo(() => {
    if (!state) return [];
    return state.documents
      .filter((d) => subjectId === 'all' || d.subjectId === subjectId)
      .map((d) => ({ doc: d, totals: computePaperTotals(d, state.questions) }))
      .sort((a, b) => a.doc.academicYear - b.doc.academicYear);
  }, [state, subjectId]);

  if (loading || !state || !matrix) return <AnalyzerLoading />;

  const sortedRows = [...matrix.rows].sort((a, b) => {
    switch (sortKey) {
      case 'chapter':
        return a.chapterNumber - b.chapterNumber || a.chapterName.localeCompare(b.chapterName);
      case 'avg':
        return b.averageMarksPerYear - a.averageMarksPerYear;
      case 'percent':
        return b.percentOfPaperMarks - a.percentOfPaperMarks;
      case 'total':
      default:
        return b.totalMarks - a.totalMarks;
    }
  });

  const handleExport = async (format: 'csv' | 'xlsx' | 'pdf') => {
    const columns = [
      'Ch #',
      'Chapter',
      ...matrix.years.map(String),
      'Total',
      'Avg/Yr',
      'Qs',
      '% Share',
      'Min',
      'Max',
      'Peak Year(s)',
    ];
    const rows = sortedRows.map((r) => [
      r.chapterNumber === 999 ? '—' : r.chapterNumber,
      r.chapterName,
      ...matrix.years.map((y) => r.yearMarks[y] ?? 0),
      r.totalMarks,
      r.averageMarksPerYear,
      r.totalQuestions,
      `${r.percentOfPaperMarks}%`,
      r.minYearMarks,
      r.maxYearMarks,
      r.peakYears.length > 0 ? r.peakYears.join(', ') : '—',
    ]);
    const subjectLabel = subjectId === 'all' ? 'All Subjects' : state.subjects.find((s) => s.id === subjectId)?.name ?? subjectId;
    const yearRange = matrix.years.length > 0 ? `${matrix.years[0]}–${matrix.years[matrix.years.length - 1]}` : 'None';
    const meta = {
      title: 'Chapter-Wise Year-by-Year Marks',
      subjectLabel,
      yearRange,
      calculationMethod:
        marksMode === 'required_share'
          ? 'Proportional internal-choice required share (no double counting)'
          : 'Total offered marks per chapter across uploaded papers',
      generatedAt: new Date().toLocaleString(),
      sourceNote: `Average denominator = ${matrix.years.length} uploaded academic year(s).`,
    };
    if (format === 'csv') exportReportCsv(meta, { columns, rows });
    if (format === 'xlsx') exportReportXlsx(meta, { columns, rows });
    if (format === 'pdf') exportReportPdf(meta, { columns, rows });
    await analyzerApi.logReport({
      reportType: 'chapter_year_marks',
      format,
      subjectId,
      subjectLabel,
      yearRange,
      recordCount: rows.length,
      calculationMethod: meta.calculationMethod,
    });
    setNotice(`Exported Chapter-Wise Marks (${format.toUpperCase()}).`);
  };

  return (
    <div>
      <AnalyzerHeader
        title="Chapter-Wise Marks Analysis"
        subtitle="Dynamic columns grow automatically for every uploaded academic year with transparent averages"
        actions={
          matrix.years.length > 0 ? (
            <div className="flex items-center gap-1.5">
              {(['csv', 'xlsx', 'pdf'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => void handleExport(fmt)}
                  className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-elevated)] uppercase"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{fmt}</span>
                </button>
              ))}
            </div>
          ) : undefined
        }
      />

      {matrix.years.length === 0 ? (
        <AnalyzerEmptyState
          title="No Analyzed Years Available"
          description="Upload and extract question papers to generate the dynamic year-by-year chapter marks table."
        />
      ) : (
        <div className="space-y-6">
          {/* Controls */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-wrap items-center gap-3 text-sm">
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs text-[var(--text)]"
            >
              <option value="all">All Subjects</option>
              {state.subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <select
              value={marksMode}
              onChange={(e) => setMarksMode(e.target.value as typeof marksMode)}
              className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs text-[var(--text)]"
            >
              <option value="offered">Marks Offered (including both either/or options)</option>
              <option value="required_share">Required Share (no internal-choice double count)</option>
            </select>
            <select
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as typeof sortKey)}
              className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs text-[var(--text)]"
            >
              <option value="total">Sort: Highest Total</option>
              <option value="avg">Sort: Highest Average</option>
              <option value="percent">Sort: Highest % Share</option>
              <option value="chapter">Sort: Chapter Number</option>
            </select>
            <span className="ml-auto text-xs text-[var(--text-muted)] tabular-nums">
              Avg denominator: {matrix.years.length} uploaded year{matrix.years.length === 1 ? '' : 's'} ({matrix.years[0]}–{matrix.years[matrix.years.length - 1]})
            </span>
          </div>

          {/* Matrix Table */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-elevated)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="py-3 px-4 font-medium sticky left-0 bg-[var(--surface-elevated)] z-10">Chapter</th>
                    {matrix.years.map((y) => (
                      <th key={y} className="py-3 px-3 font-medium font-mono-num text-right">{y}</th>
                    ))}
                    <th className="py-3 px-3 font-medium text-right">Total</th>
                    <th className="py-3 px-3 font-medium text-right">Avg/Yr</th>
                    <th className="py-3 px-3 font-medium text-right">Qs</th>
                    <th className="py-3 px-3 font-medium text-right">% Share</th>
                    <th className="py-3 px-3 font-medium text-right">Min–Max</th>
                    <th className="py-3 px-4 font-medium text-right">Peak Year</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {sortedRows.map((row) => (
                    <tr key={row.chapterId} className="hover:bg-[var(--surface-elevated)]/40">
                      <td className="py-3 px-4 sticky left-0 bg-[var(--surface)] z-10 max-w-[260px]">
                        <p className="font-medium text-[var(--text)] truncate">
                          {row.chapterNumber === 999 ? '' : `${row.chapterNumber}. `}
                          {row.chapterName}
                        </p>
                      </td>
                      {matrix.years.map((y) => (
                        <td key={y} className="py-3 px-3 font-mono-num text-right text-[var(--text)]">
                          {row.yearMarks[y] || 0}
                        </td>
                      ))}
                      <td className="py-3 px-3 font-mono-num font-semibold text-right text-[var(--text)]">
                        {row.totalMarks}
                      </td>
                      <td className="py-3 px-3 font-mono-num text-right text-[var(--text)]" title={row.averageDenominatorNote}>
                        {row.averageMarksPerYear}
                      </td>
                      <td className="py-3 px-3 font-mono-num text-right text-[var(--text-muted)]">{row.totalQuestions}</td>
                      <td className="py-3 px-3 font-mono-num text-right text-[var(--text)]">{row.percentOfPaperMarks}%</td>
                      <td className="py-3 px-3 font-mono-num text-right text-[var(--text-muted)]">
                        {row.minYearMarks}–{row.maxYearMarks}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-right text-[var(--text)]">
                        {row.peakYears.length > 0 ? row.peakYears.join(', ') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Paper Total & Internal Choice Validation */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <h2 className="text-base font-semibold text-[var(--text)] mb-1">Internal Choice & Paper Total Accuracy</h2>
            <p className="text-xs text-[var(--text-muted)] mb-4">
              Either/or internal choice questions are separated into Offered Marks vs Max Examinable (Required) Marks so totals are never double-counted.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="pb-2.5 pr-4 font-medium">Paper</th>
                    <th className="pb-2.5 pr-4 font-medium text-right">Compulsory</th>
                    <th className="pb-2.5 pr-4 font-medium text-right">Choice Offered</th>
                    <th className="pb-2.5 pr-4 font-medium text-right">Choice Required</th>
                    <th className="pb-2.5 pr-4 font-medium text-right">Total Offered</th>
                    <th className="pb-2.5 pr-4 font-medium text-right">Max Examinable</th>
                    <th className="pb-2.5 font-medium">Official Max Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {paperTotals.map(({ doc, totals }) => (
                    <tr key={doc.id}>
                      <td className="py-3 pr-4 font-medium text-[var(--text)] truncate max-w-[220px]">
                        {doc.academicYear} · {doc.paperSet} · {doc.originalName}
                      </td>
                      <td className="py-3 pr-4 font-mono-num text-right">{totals.compulsoryMarks}</td>
                      <td className="py-3 pr-4 font-mono-num text-right">{totals.internalChoiceOfferedMarks}</td>
                      <td className="py-3 pr-4 font-mono-num text-right">{totals.internalChoiceRequiredMarks}</td>
                      <td className="py-3 pr-4 font-mono-num text-right">{totals.offeredMarks}</td>
                      <td className="py-3 pr-4 font-mono-num font-semibold text-right">{totals.maxExaminableMarks}</td>
                      <td className={`py-3 text-xs ${getStatusColorClass(totals.validationStatus)}`}>
                        {totals.validationNote}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
