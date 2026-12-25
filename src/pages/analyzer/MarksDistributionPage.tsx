import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAnalyzer } from '../../context/AnalyzerContext';
import { computeMarksDistribution } from '../../utils/paperAnalytics';
import { AnalyzerEmptyState, AnalyzerHeader, AnalyzerLoading } from './AnalyzerUi';

export function MarksDistributionPage() {
  const { state, loading } = useAnalyzer();
  const [subjectId, setSubjectId] = useState<string>('all');
  const [chapterId, setChapterId] = useState<string>('all');

  const dist = useMemo(() => {
    if (!state) return null;
    return computeMarksDistribution(state.documents, state.questions, { subjectId, chapterId });
  }, [state, subjectId, chapterId]);

  if (loading || !state || !dist) return <AnalyzerLoading />;

  const chapters = state.chapters
    .filter((c) => subjectId === 'all' || c.subjectId === subjectId)
    .sort((a, b) => a.number - b.number);

  return (
    <div>
      <AnalyzerHeader
        title="Marks & Question-Type Distribution"
        subtitle="Dynamically detects every mark category from uploaded papers — keeping question count strictly separate from total marks"
      />

      {dist.totalQuestions === 0 ? (
        <AnalyzerEmptyState
          title="No Question Data Available"
          description="Import and process question papers to calculate exact dynamic marks and question-type distributions."
        />
      ) : (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-wrap gap-3 items-center">
            <select
              value={subjectId}
              onChange={(e) => {
                setSubjectId(e.target.value);
                setChapterId('all');
              }}
              className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs text-[var(--text)]"
            >
              <option value="all">All Subjects</option>
              {state.subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <select
              value={chapterId}
              onChange={(e) => setChapterId(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs text-[var(--text)]"
            >
              <option value="all">All Chapters</option>
              {chapters.map((c) => (
                <option key={c.id} value={c.id}>Ch {c.number}: {c.name}</option>
              ))}
            </select>
            <span className="ml-auto text-xs text-[var(--text-muted)] tabular-nums">
              {dist.totalQuestions} questions · {dist.totalMarks} total marks
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <h2 className="text-base font-semibold text-[var(--text)] mb-4">Question Count vs Total Marks</h2>
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dist.byMarks}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--text-muted)' }} />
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
                    <Bar dataKey="questionCount" name="Question Count" fill="#14B8A6" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="totalMarks" name="Total Marks" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <h2 className="text-base font-semibold text-[var(--text)] mb-4">Marks Categories Table</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--border)] text-xs text-[var(--text-muted)]">
                    <tr>
                      <th className="pb-2.5 pr-3 font-medium">Category</th>
                      <th className="pb-2.5 pr-3 font-medium text-right">Questions</th>
                      <th className="pb-2.5 pr-3 font-medium text-right">% of Qs</th>
                      <th className="pb-2.5 pr-3 font-medium text-right">Total Marks</th>
                      <th className="pb-2.5 font-medium text-right">% of Marks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {dist.byMarks.map((row) => (
                      <tr key={row.label}>
                        <td className="py-2.5 pr-3 font-medium text-[var(--text)]">{row.label}</td>
                        <td className="py-2.5 pr-3 font-mono-num text-right">{row.questionCount}</td>
                        <td className="py-2.5 pr-3 font-mono-num text-right text-[var(--text-muted)]">{row.percentOfQuestions}%</td>
                        <td className="py-2.5 pr-3 font-mono-num font-semibold text-right">{row.totalMarks}</td>
                        <td className="py-2.5 font-mono-num text-right text-[var(--text-muted)]">{row.percentOfMarks}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <h2 className="text-base font-semibold text-[var(--text)] mb-3">Question Type Breakdown</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="pb-2.5 pr-4 font-medium">Question Type</th>
                    <th className="pb-2.5 pr-4 font-medium text-right">Question Count</th>
                    <th className="pb-2.5 pr-4 font-medium text-right">% of Questions</th>
                    <th className="pb-2.5 pr-4 font-medium text-right">Total Marks</th>
                    <th className="pb-2.5 font-medium text-right">% of Marks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {dist.byQuestionType.map((t) => (
                    <tr key={t.questionType}>
                      <td className="py-2.5 pr-4 font-medium text-[var(--text)]">{t.questionType}</td>
                      <td className="py-2.5 pr-4 font-mono-num text-right">{t.questionCount}</td>
                      <td className="py-2.5 pr-4 font-mono-num text-right text-[var(--text-muted)]">{t.percentOfQuestions}%</td>
                      <td className="py-2.5 pr-4 font-mono-num font-semibold text-right">{t.totalMarks}</td>
                      <td className="py-2.5 font-mono-num text-right text-[var(--text-muted)]">{t.percentOfMarks}%</td>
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
