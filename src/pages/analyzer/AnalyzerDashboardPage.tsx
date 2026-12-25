import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, FileUp, MessageSquare, Repeat, TableProperties } from 'lucide-react';
import { useAnalyzer } from '../../context/AnalyzerContext';
import {
  computeChapterYearMatrix,
  computeMarksDistribution,
  computePaperTotals,
  computeRepeatedQuestionRanking,
  getSortedUniqueYears,
} from '../../utils/paperAnalytics';
import { AnalyzerEmptyState, AnalyzerHeader, AnalyzerLoading, formatStatusText, getStatusColorClass } from './AnalyzerUi';

const CHART_COLORS = ['#3B82F6', '#14B8A6', '#8B5CF6', '#F59E0B', '#EC4899', '#06B6D4'];

export function AnalyzerDashboardPage() {
  const { state, loading } = useAnalyzer();
  const [subjectId, setSubjectId] = useState<string>('all');

  const analytics = useMemo(() => {
    if (!state) return null;
    const matrix = computeChapterYearMatrix(
      state.subjects,
      state.chapters,
      state.documents,
      state.questions,
      state.repeatGroups,
      { subjectId }
    );
    const dist = computeMarksDistribution(state.documents, state.questions, { subjectId });
    const ranked = computeRepeatedQuestionRanking(state.repeatGroups, state.documents, { subjectId });
    const allYears = getSortedUniqueYears(state.documents);
    const paperSummaries = state.documents
      .filter((d) => subjectId === 'all' || d.subjectId === subjectId)
      .map((d) => ({ doc: d, totals: computePaperTotals(d, state.questions) }));

    const pendingReviewCount = state.questions.filter(
      (q) => (subjectId === 'all' || q.subjectId === subjectId) && (q.needsReview || q.reviewStatus === 'pending')
    ).length;

    const repeatCategoryCounts = {
      exact: ranked.filter((r) => r.group.category === 'exact').length,
      similar: ranked.filter((r) => r.group.category === 'similar').length,
      same_concept: ranked.filter((r) => r.group.category === 'same_concept').length,
    };

    const yearTrendData = dist.byYear.map((y) => ({
      year: String(y.year),
      questions: y.questionCount,
      marks: y.totalMarks,
    }));

    const topChapters = matrix.rows
      .filter((r) => r.totalMarks > 0)
      .sort((a, b) => b.totalMarks - a.totalMarks)
      .slice(0, 8)
      .map((r) => ({
        name: r.chapterName.length > 22 ? `${r.chapterName.slice(0, 22)}…` : r.chapterName,
        totalMarks: r.totalMarks,
        avgPerYear: r.averageMarksPerYear,
      }));

    return {
      matrix,
      dist,
      ranked,
      allYears,
      paperSummaries,
      pendingReviewCount,
      repeatCategoryCounts,
      yearTrendData,
      topChapters,
    };
  }, [state, subjectId]);

  if (loading || !state || !analytics) return <AnalyzerLoading />;

  const hasDocs = state.documents.length > 0;
  const hasQuestions = state.questions.length > 0;

  return (
    <div>
      <AnalyzerHeader
        title="AI Exam Trend Analyzer"
        subtitle="Multi-year question paper analysis with zero fixed year limits"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              aria-label="Filter by subject"
              className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]"
            >
              <option value="all">All Subjects</option>
              {state.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <Link
              to="/analyzer/import"
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
            >
              <FileUp className="w-4 h-4" />
              <span>Import PDFs</span>
            </Link>
          </div>
        }
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">Uploaded Papers</p>
          <p className="mt-1.5 text-2xl font-bold font-mono-num text-[var(--text)]">{analytics.paperSummaries.length}</p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {analytics.matrix.years.length > 0
              ? `${analytics.matrix.years.length} year${analytics.matrix.years.length === 1 ? '' : 's'} · ${analytics.matrix.years[0]}–${analytics.matrix.years[analytics.matrix.years.length - 1]}`
              : 'Unlimited years supported'}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">Extracted Questions</p>
          <p className="mt-1.5 text-2xl font-bold font-mono-num text-[var(--text)]">{analytics.dist.totalQuestions}</p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {analytics.pendingReviewCount > 0
              ? `${analytics.pendingReviewCount} pending teacher review`
              : 'Verified structured items'}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">Repeated Question Groups</p>
          <p className="mt-1.5 text-2xl font-bold font-mono-num text-[var(--text)]">{analytics.ranked.length}</p>
          <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
            {analytics.repeatCategoryCounts.exact} exact · {analytics.repeatCategoryCounts.similar} similar ·{' '}
            {analytics.repeatCategoryCounts.same_concept} concept
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-xs font-medium text-[var(--text-muted)]">Total Offered Marks</p>
          <p className="mt-1.5 text-2xl font-bold font-mono-num text-[var(--text)]">{analytics.dist.totalMarks}</p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {analytics.dist.byMarks.length} dynamic mark categories
          </p>
        </div>
      </div>

      {!hasDocs ? (
        <div className="space-y-6">
          <AnalyzerEmptyState
            title="No Question Papers Uploaded Yet"
            description="Upload any number of previous-year PDF question papers across unlimited academic years. Hari Examination Tracker extracts every question with Gemini, maps it to your real syllabus chapters, detects repeated questions across years, and calculates all marks totals deterministically."
          />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Link
              to="/analyzer/chapters"
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 hover:border-[var(--border-strong)] transition-colors"
            >
              <TableProperties className="w-5 h-5 text-[var(--accent)]" />
              <h3 className="mt-3 text-base font-semibold text-[var(--text)]">1. Check Syllabus Chapters</h3>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                {state.subjects.length} subjects and {state.chapters.length} chapters configured for accurate chapter mapping.
              </p>
            </Link>
            <Link
              to="/analyzer/import"
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 hover:border-[var(--border-strong)] transition-colors"
            >
              <FileUp className="w-5 h-5 text-[var(--accent)]" />
              <h3 className="mt-3 text-base font-semibold text-[var(--text)]">2. Import & Process PDFs</h3>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Upload 2, 5, 10, or more years at once with duplicate SHA-256 detection and paper-total verification.
              </p>
            </Link>
            <Link
              to="/analyzer/chat"
              className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 hover:border-[var(--border-strong)] transition-colors"
            >
              <MessageSquare className="w-5 h-5 text-[var(--accent)]" />
              <h3 className="mt-3 text-base font-semibold text-[var(--text)]">3. Ask Hari AI Exam Analyst</h3>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                Query your verified exam database for chapter trends, repeats, and source-cited tables.
              </p>
            </Link>
          </div>
        </div>
      ) : !hasQuestions ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <h2 className="text-lg font-semibold text-[var(--text)]">Papers Uploaded — Ready for AI Extraction</h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {state.documents.length} PDF paper{state.documents.length === 1 ? '' : 's'} uploaded. Process them in AI Question Paper Import to extract questions and build charts.
          </p>
          <div className="mt-4">
            <Link
              to="/analyzer/import"
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
            >
              <span>Go to Paper Import</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text)]">Top Chapters by Total Marks</h2>
                  <p className="text-xs text-[var(--text-muted)]">Deterministic sum across uploaded papers</p>
                </div>
                <Link to="/analyzer/chapter-marks" className="text-xs font-medium text-[var(--accent)] hover:underline">
                  Full table
                </Link>
              </div>
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.topChapters} layout="vertical" margin={{ left: 10, right: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                    <XAxis type="number" tick={{ fontSize: 12, fill: 'var(--text-muted)' }} />
                    <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--surface-elevated)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: '12px',
                        color: 'var(--text)',
                      }}
                    />
                    <Bar dataKey="totalMarks" name="Total Marks" fill="#3B82F6" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text)]">Marks Distribution by Category</h2>
                  <p className="text-xs text-[var(--text-muted)]">Dynamic categories detected from real papers</p>
                </div>
                <Link to="/analyzer/marks-distribution" className="text-xs font-medium text-[var(--accent)] hover:underline">
                  Details
                </Link>
              </div>
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={analytics.dist.byMarks}
                      dataKey="totalMarks"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      outerRadius={88}
                      innerRadius={48}
                      paddingAngle={2}
                    >
                      {analytics.dist.byMarks.map((entry, idx) => (
                        <Cell key={entry.label} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--surface-elevated)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: '12px',
                        color: 'var(--text)',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Year Trend + Top Repeated */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-semibold text-[var(--text)]">Year-by-Year Volume</h2>
                  <p className="text-xs text-[var(--text-muted)]">Questions and offered marks across uploaded years</p>
                </div>
                <Link to="/analyzer/compare" className="text-xs font-medium text-[var(--accent)] hover:underline">
                  Compare years
                </Link>
              </div>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={analytics.yearTrendData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                    <XAxis dataKey="year" tick={{ fontSize: 12, fill: 'var(--text-muted)' }} />
                    <YAxis tick={{ fontSize: 12, fill: 'var(--text-muted)' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--surface-elevated)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: '12px',
                        color: 'var(--text)',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Line type="monotone" dataKey="marks" name="Offered Marks" stroke="#3B82F6" strokeWidth={2} dot={{ r: 4 }} />
                    <Line type="monotone" dataKey="questions" name="Questions" stroke="#14B8A6" strokeWidth={2} dot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Repeat className="w-4 h-4 text-[var(--accent)]" />
                  <h2 className="text-base font-semibold text-[var(--text)]">Most Frequently Asked</h2>
                </div>
                <Link to="/analyzer/repeats" className="text-xs font-medium text-[var(--accent)] hover:underline">
                  View all
                </Link>
              </div>
              {analytics.ranked.length === 0 ? (
                <p className="text-sm text-[var(--text-muted)] py-6">
                  Upload at least two papers for the same subject to detect exact, similar, and concept-level repeats.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {analytics.ranked.slice(0, 5).map((item) => (
                    <div key={item.group.id} className="py-3 first:pt-0 last:pb-0">
                      <p className="text-sm text-[var(--text)] line-clamp-2">{item.group.canonicalText}</p>
                      <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                        #{item.rank} · {item.group.distinctYears} distinct year{item.group.distinctYears === 1 ? '' : 's'} ({item.group.yearsList.join(', ')}) · {item.group.totalAppearances} appearances · {item.group.maxMarks} marks
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Paper Validation Summary */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <h2 className="text-base font-semibold text-[var(--text)] mb-3">Uploaded Papers & Total Verification</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="pb-2.5 pr-4 font-medium">Paper</th>
                    <th className="pb-2.5 pr-4 font-medium">Year</th>
                    <th className="pb-2.5 pr-4 font-medium">Questions</th>
                    <th className="pb-2.5 pr-4 font-medium">Offered / Max Examinable</th>
                    <th className="pb-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {analytics.paperSummaries.map(({ doc, totals }) => (
                    <tr key={doc.id}>
                      <td className="py-3 pr-4 font-medium text-[var(--text)] truncate max-w-[260px]">{doc.originalName}</td>
                      <td className="py-3 pr-4 font-mono-num text-[var(--text-muted)]">{doc.academicYear} · {doc.paperSet}</td>
                      <td className="py-3 pr-4 font-mono-num text-[var(--text)]">{totals.totalTopLevelQuestions}</td>
                      <td className="py-3 pr-4 font-mono-num text-[var(--text)]">
                        {totals.offeredMarks} / {totals.maxExaminableMarks}
                      </td>
                      <td className={`py-3 text-xs font-medium ${getStatusColorClass(doc.processingStatus)}`}>
                        {formatStatusText(doc.processingStatus)}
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
