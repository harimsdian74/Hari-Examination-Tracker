import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAnalyzer } from '../../context/AnalyzerContext';
import { computeChapterYearMatrix } from '../../utils/paperAnalytics';
import { AnalyzerEmptyState, AnalyzerHeader, AnalyzerLoading } from './AnalyzerUi';

export function TrendAnalyzerPage() {
  const { state, loading } = useAnalyzer();
  const [subjectId, setSubjectId] = useState<string>('all');

  const matrix = useMemo(() => {
    if (!state) return null;
    return computeChapterYearMatrix(
      state.subjects,
      state.chapters,
      state.documents,
      state.questions,
      state.repeatGroups,
      { subjectId }
    );
  }, [state, subjectId]);

  if (loading || !state || !matrix) return <AnalyzerLoading />;

  const ranked = [...matrix.rows].sort((a, b) => b.priorityScore - a.priorityScore);
  const chartData = ranked
    .filter((r) => r.totalQuestions > 0)
    .slice(0, 12)
    .map((r) => ({
      name: r.chapterName.length > 20 ? `${r.chapterName.slice(0, 20)}…` : r.chapterName,
      score: r.priorityScore,
      percent: r.percentOfPaperMarks,
    }));

  return (
    <div>
      <AnalyzerHeader
        title="AI Study Priority Analyzer"
        subtitle="Historical-pattern priority rankings based on uploaded mark weightage, year consistency, and repeated appearances"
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

      <div className="mb-5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-3 text-xs leading-relaxed text-[var(--text-muted)]">
        <strong className="text-[var(--text)]">Historical Pattern Notice:</strong> Priority labels summarize past exam weightage, frequency across uploaded years, and repeated question counts. They never guarantee what will appear in a future exam. Always prepare the complete syllabus.
      </div>

      {matrix.years.length === 0 ? (
        <AnalyzerEmptyState
          title="No Historical Papers to Analyze"
          description="Upload and process question papers to calculate transparent historical-pattern study priority rankings."
        />
      ) : (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <h2 className="text-base font-semibold text-[var(--text)] mb-4">Historical Priority Score (0–100)</h2>
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} layout="vertical" margin={{ left: 10, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 12, fill: 'var(--text-muted)' }} />
                  <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--surface-elevated)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '12px',
                      color: 'var(--text)',
                    }}
                  />
                  <Bar dataKey="score" name="Priority Score" fill="#3B82F6" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="space-y-3">
            {ranked.map((row) => (
              <div key={row.chapterId} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <h3 className="text-[15px] font-semibold text-[var(--text)]">
                      {row.chapterNumber === 999 ? '' : `${row.chapterNumber}. `}
                      {row.chapterName}
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                      Score {row.priorityScore}/100 · {row.percentOfPaperMarks}% of marks · {row.yearsPresent}/{matrix.years.length} years · {row.repeatAppearances} repeated appearances
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      row.priorityTier === 'High Priority'
                        ? 'text-teal-700 dark:text-teal-300'
                        : row.priorityTier === 'Medium Priority'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {row.priorityTier}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">{row.priorityReason}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
