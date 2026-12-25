import { useMemo, useState } from 'react';
import { Check, ExternalLink, X } from 'lucide-react';
import { useAnalyzer } from '../../context/AnalyzerContext';
import { analyzerApi } from '../../lib/analyzerApi';
import { computeRepeatedQuestionRanking } from '../../utils/paperAnalytics';
import { AnalyzerEmptyState, AnalyzerHeader, AnalyzerLoading, getStatusColorClass } from './AnalyzerUi';

export function RepeatedQuestionsPage() {
  const { state, loading, canEdit, refresh, setNotice } = useAnalyzer();
  const [subjectId, setSubjectId] = useState<string>('all');
  const [category, setCategory] = useState<'all' | 'exact' | 'similar' | 'same_concept'>('all');
  const [minDistinctYears, setMinDistinctYears] = useState<number>(1);
  const [consecutiveOnly, setConsecutiveOnly] = useState(false);

  const ranked = useMemo(() => {
    if (!state) return [];
    return computeRepeatedQuestionRanking(state.repeatGroups, state.documents, {
      subjectId,
      category,
      minDistinctYears,
      consecutiveOnly,
    });
  }, [state, subjectId, category, minDistinctYears, consecutiveOnly]);

  if (loading || !state) return <AnalyzerLoading />;

  const handleReview = async (groupId: string, status: 'confirmed' | 'rejected') => {
    await analyzerApi.reviewRepeatGroup(groupId, status);
    setNotice(status === 'confirmed' ? 'Repeat match confirmed.' : 'Repeat match rejected.');
    await refresh();
  };

  return (
    <div>
      <AnalyzerHeader
        title="Repeated Questions & Frequency Ranking"
        subtitle="Distinguishes Exact, Similar, and Same Concept matches — counting distinct academic years separately from multiple paper sets"
      />

      {state.documents.length < 2 ? (
        <AnalyzerEmptyState
          title="Upload At Least Two Papers to Find Repeats"
          description="Repeat analysis compares questions across uploaded papers (different academic years or sets). Import and process more PDFs to see Exact, Similar, and Same Concept rankings."
        />
      ) : (
        <div className="space-y-4">
          {/* Category Tabs & Filters */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: 'All Repeats' },
                  { id: 'exact', label: 'Exact Repeat' },
                  { id: 'similar', label: 'Similar Wording' },
                  { id: 'same_concept', label: 'Same Concept' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`min-h-[38px] rounded-xl px-3.5 text-sm font-medium transition-colors ${
                    category === tab.id
                      ? 'bg-[var(--accent)] text-white'
                      : 'border border-[var(--border-strong)] text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm">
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
                value={minDistinctYears}
                onChange={(e) => setMinDistinctYears(Number(e.target.value))}
                className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs text-[var(--text)]"
              >
                <option value={1}>Any distinct years (incl. multiple sets)</option>
                <option value={2}>2+ distinct academic years</option>
                <option value={3}>3+ distinct academic years</option>
                <option value={4}>4+ distinct academic years</option>
              </select>
              <label className="flex items-center gap-2 text-xs text-[var(--text)]">
                <input
                  type="checkbox"
                  checked={consecutiveOnly}
                  onChange={(e) => setConsecutiveOnly(e.target.checked)}
                />
                <span>Consecutive years only</span>
              </label>
              <span className="ml-auto text-xs text-[var(--text-muted)] tabular-nums">
                {ranked.length} group{ranked.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          {ranked.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-10 text-center text-sm text-[var(--text-muted)]">
              No repeated question groups match the current filters.
            </div>
          ) : (
            <div className="space-y-3">
              {ranked.map(({ group, rank, rankingExplanation }) => (
                <div key={group.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-[var(--text-muted)] tabular-nums">
                        Rank #{rank} · <span className="capitalize font-medium text-[var(--accent)]">{group.category.replace('_', ' ')}</span>{' '}
                        · Max {group.maxMarks} mark{group.maxMarks === 1 ? '' : 's'} · Confidence {Math.round(group.avgConfidence * 100)}% ·{' '}
                        <span className={`capitalize font-medium ${getStatusColorClass(group.status)}`}>{group.status}</span>
                      </p>
                      <p className="mt-1.5 text-[15px] font-medium text-[var(--text)] leading-relaxed">{group.canonicalText}</p>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">{rankingExplanation}</p>
                      {group.explanation && (
                        <p className="mt-1 text-xs text-[var(--text-muted)] italic">{group.explanation}</p>
                      )}
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleReview(group.id, 'confirmed')}
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-teal-500/40 px-2.5 text-xs font-medium text-teal-700 dark:text-teal-300 hover:bg-teal-500/10"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Confirm</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReview(group.id, 'rejected')}
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-red-500/40 px-2.5 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-500/10"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Source Appearances */}
                  <div className="border-t border-[var(--border)] pt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                    {group.appearances.map((app) => (
                      <div
                        key={app.questionId}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-elevated)]/60 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[var(--text)] truncate">
                            {app.academicYear} ({app.paperSet}) · Q{app.questionNumber} · {app.marks}m
                          </p>
                          <p className="text-[var(--text-muted)] truncate">
                            {app.chapterName}{app.pageNumber ? ` · Page ${app.pageNumber}` : ''}
                          </p>
                        </div>
                        <a
                          href={`${analyzerApi.getDocumentFileUrl(app.documentId)}${app.pageNumber ? `#page=${app.pageNumber}` : ''}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 inline-flex items-center gap-1 text-[var(--accent)] hover:underline font-medium"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>PDF</span>
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
