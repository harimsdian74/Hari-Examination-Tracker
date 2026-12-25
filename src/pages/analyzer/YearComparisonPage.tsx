import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAnalyzer } from '../../context/AnalyzerContext';
import { computeMultiYearComparison, getSortedUniqueYears } from '../../utils/paperAnalytics';
import { AnalyzerEmptyState, AnalyzerHeader, AnalyzerLoading } from './AnalyzerUi';

const BAR_COLORS = ['#3B82F6', '#14B8A6', '#8B5CF6', '#F59E0B', '#EC4899', '#06B6D4', '#EF4444'];

export function YearComparisonPage() {
  const { state, loading } = useAnalyzer();
  const [subjectId, setSubjectId] = useState<string>('all');
  const [selectedYears, setSelectedYears] = useState<number[]>([]);

  const allYears = useMemo(() => (state ? getSortedUniqueYears(state.documents) : []), [state]);
  const activeYears = selectedYears.length >= 2 ? selectedYears.filter((y) => allYears.includes(y)) : allYears;

  const comparison = useMemo(() => {
    if (!state || activeYears.length < 2) return null;
    return computeMultiYearComparison(activeYears, state.documents, state.questions, state.chapters, state.repeatGroups, {
      subjectId,
    });
  }, [state, activeYears, subjectId]);

  if (loading || !state) return <AnalyzerLoading />;

  const toggleYear = (y: number) => {
    setSelectedYears((prev) => {
      const base = prev.length > 0 ? prev : allYears;
      if (base.includes(y)) {
        const next = base.filter((x) => x !== y);
        return next.length >= 2 ? next : base;
      }
      return [...base, y].sort((a, b) => a - b);
    });
  };

  const chartData = comparison
    ? comparison.chapterDeltas
        .filter((d) => activeYears.some((y) => (d.marksByYear[y] ?? 0) > 0))
        .slice(0, 12)
        .map((d) => {
          const obj: Record<string, string | number> = {
            chapter: d.chapterName.length > 18 ? `${d.chapterName.slice(0, 18)}…` : d.chapterName,
          };
          for (const y of comparison.years) obj[String(y)] = d.marksByYear[y] ?? 0;
          return obj;
        })
    : [];

  return (
    <div>
      <AnalyzerHeader
        title="Year Comparison Analysis"
        subtitle="Compare any 2 or more uploaded academic years to spot marks shifts, new topics, and disappearing areas"
      />

      {allYears.length < 2 ? (
        <AnalyzerEmptyState
          title="Need At Least 2 Uploaded Academic Years"
          description="Year comparison becomes active once you upload and process question papers from two or more different academic years."
        />
      ) : (
        <div className="space-y-6">
          {/* Year Picker */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-wrap items-center gap-3">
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
            <div className="flex flex-wrap items-center gap-2">
              {allYears.map((y) => {
                const active = activeYears.includes(y);
                return (
                  <button
                    key={y}
                    type="button"
                    onClick={() => toggleYear(y)}
                    className={`min-h-[36px] rounded-lg px-3 text-xs font-mono-num font-semibold transition-colors ${
                      active
                        ? 'bg-[var(--accent)] text-white'
                        : 'border border-[var(--border-strong)] text-[var(--text-muted)]'
                    }`}
                  >
                    {y}
                  </button>
                );
              })}
            </div>
          </div>

          {comparison && (
            <>
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                <h2 className="text-base font-semibold text-[var(--text)] mb-4">Chapter Marks Side-by-Side</h2>
                <div className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                      <XAxis dataKey="chapter" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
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
                      {comparison.years.map((y, idx) => (
                        <Bar key={y} dataKey={String(y)} fill={BAR_COLORS[idx % BAR_COLORS.length]} radius={[4, 4, 0, 0]} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <h2 className="text-base font-semibold text-[var(--text)] mb-3">
                    Chapter Change ({comparison.years[0]} → {comparison.years[comparison.years.length - 1]})
                  </h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-[var(--border)] text-xs text-[var(--text-muted)]">
                        <tr>
                          <th className="pb-2 pr-3 font-medium">Chapter</th>
                          {comparison.years.map((y) => (
                            <th key={y} className="pb-2 px-2 font-medium font-mono-num text-right">{y}</th>
                          ))}
                          <th className="pb-2 pl-2 font-medium text-right">Delta</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {comparison.chapterDeltas.map((d) => (
                          <tr key={d.chapterId}>
                            <td className="py-2 pr-3 text-[var(--text)] truncate max-w-[200px]">{d.chapterName}</td>
                            {comparison.years.map((y) => (
                              <td key={y} className="py-2 px-2 font-mono-num text-right">{d.marksByYear[y] ?? 0}</td>
                            ))}
                            <td
                              className={`py-2 pl-2 font-mono-num font-semibold text-right ${
                                d.deltaFirstToLast > 0
                                  ? 'text-teal-700 dark:text-teal-300'
                                  : d.deltaFirstToLast < 0
                                    ? 'text-red-700 dark:text-red-300'
                                    : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {d.deltaFirstToLast > 0 ? `+${d.deltaFirstToLast}` : d.deltaFirstToLast}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <h2 className="text-base font-semibold text-[var(--text)] mb-3">Topic Continuity Tracker</h2>
                  {comparison.topics.length === 0 ? (
                    <p className="text-sm text-[var(--text-muted)]">No topic tags found in the selected years.</p>
                  ) : (
                    <div className="divide-y divide-[var(--border)] max-h-[360px] overflow-y-auto">
                      {comparison.topics.slice(0, 40).map((t) => (
                        <div key={t.topicKey} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[var(--text)] truncate">{t.topicName}</p>
                            <p className="text-xs text-[var(--text-muted)] truncate">
                              {t.chapterName} · {t.yearsPresent.join(', ')}
                            </p>
                          </div>
                          <span className="text-xs font-medium capitalize text-[var(--accent)] shrink-0">
                            {t.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
