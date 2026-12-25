import { useMemo, useState } from 'react';
import { ExternalLink, Pencil, Search, Trash2, X } from 'lucide-react';
import { useAnalyzer } from '../../context/AnalyzerContext';
import { analyzerApi } from '../../lib/analyzerApi';
import type { ExtractedQuestion, ReviewStatus } from '../../types/analyzer';
import { filterAndPaginateQuestions, getSortedUniqueYears } from '../../utils/paperAnalytics';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { AnalyzerEmptyState, AnalyzerHeader, AnalyzerLoading, getStatusColorClass } from './AnalyzerUi';

export function QuestionBankPage() {
  const { state, loading, canEdit, refresh, setNotice } = useAnalyzer();
  const [search, setSearch] = useState('');
  const [subjectId, setSubjectId] = useState<string>('all');
  const [chapterId, setChapterId] = useState<string>('all');
  const [year, setYear] = useState<string>('all');
  const [marks, setMarks] = useState<string>('all');
  const [reviewStatus, setReviewStatus] = useState<string>('all');
  const [onlyInternalChoice, setOnlyInternalChoice] = useState(false);
  const [sortBy, setSortBy] = useState<'year_desc' | 'year_asc' | 'marks_desc' | 'marks_asc' | 'confidence_asc'>('year_desc');
  const [page, setPage] = useState(1);

  const [editing, setEditing] = useState<ExtractedQuestion | null>(null);
  const [editDraft, setEditDraft] = useState({
    questionText: '',
    questionNumber: '',
    marks: '',
    questionType: '',
    chapterId: '',
    topicName: '',
    isInternalChoice: false,
    choiceGroupId: '',
    choicePickCount: '1',
    reviewStatus: 'verified' as ReviewStatus,
    reviewNotes: '',
    reason: '',
  });
  const [deleteTarget, setDeleteTarget] = useState<ExtractedQuestion | null>(null);

  const years = useMemo(() => (state ? getSortedUniqueYears(state.documents) : []), [state]);
  const distinctMarks = useMemo(
    () => (state ? [...new Set(state.questions.map((q) => q.marks))].sort((a, b) => a - b) : []),
    [state]
  );

  const result = useMemo(() => {
    if (!state) return null;
    return filterAndPaginateQuestions(state.questions, {
      search,
      subjectId,
      chapterId,
      year: year === 'all' ? 'all' : Number(year),
      marks: marks === 'all' ? 'all' : Number(marks),
      reviewStatus,
      onlyInternalChoice,
      sortBy,
      page,
      pageSize: 20,
    });
  }, [state, search, subjectId, chapterId, year, marks, reviewStatus, onlyInternalChoice, sortBy, page]);

  if (loading || !state || !result) return <AnalyzerLoading />;

  const availableChapters = state.chapters
    .filter((c) => subjectId === 'all' || c.subjectId === subjectId)
    .sort((a, b) => a.number - b.number);

  const openEditor = (q: ExtractedQuestion) => {
    setEditing(q);
    setEditDraft({
      questionText: q.questionText,
      questionNumber: q.questionNumber,
      marks: String(q.marks),
      questionType: q.questionType,
      chapterId: q.chapterId ?? '',
      topicName: q.topicName,
      isInternalChoice: q.isInternalChoice,
      choiceGroupId: q.choiceGroupId ?? '',
      choicePickCount: String(q.choicePickCount || 1),
      reviewStatus: q.reviewStatus,
      reviewNotes: q.reviewNotes,
      reason: '',
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    await analyzerApi.updateQuestion(editing.id, {
      questionText: editDraft.questionText,
      questionNumber: editDraft.questionNumber,
      marks: Number(editDraft.marks),
      questionType: editDraft.questionType,
      chapterId: editDraft.chapterId || null,
      topicName: editDraft.topicName,
      isInternalChoice: editDraft.isInternalChoice,
      choiceGroupId: editDraft.choiceGroupId || null,
      choicePickCount: Number(editDraft.choicePickCount) || 1,
      reviewStatus: editDraft.reviewStatus,
      reviewNotes: editDraft.reviewNotes,
      reason: editDraft.reason || 'Teacher review adjustment',
    });
    setEditing(null);
    setNotice('Question updated, logged in audit history, and analytics recalculated.');
    await refresh();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    await analyzerApi.deleteQuestion(deleteTarget.id);
    setDeleteTarget(null);
    setNotice('Question removed and statistics recalculated.');
    await refresh();
  };

  return (
    <div>
      <AnalyzerHeader
        title="Question Bank & Teacher Review"
        subtitle="Search, filter, inspect original PDF references, and correct extracted questions with full audit logs"
      />

      {state.questions.length === 0 ? (
        <AnalyzerEmptyState
          title="No Extracted Questions Yet"
          description="Import and process one or more PDF question papers to populate the searchable question bank."
        />
      ) : (
        <div className="space-y-4">
          {/* Filters */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search question wording, chapter, topic, year, or Q number..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] pl-9 pr-3 text-sm text-[var(--text)]"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <select
                value={subjectId}
                onChange={(e) => {
                  setSubjectId(e.target.value);
                  setChapterId('all');
                  setPage(1);
                }}
                className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs text-[var(--text)]"
              >
                <option value="all">All Subjects</option>
                {state.subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <select
                value={chapterId}
                onChange={(e) => {
                  setChapterId(e.target.value);
                  setPage(1);
                }}
                className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs text-[var(--text)]"
              >
                <option value="all">All Chapters</option>
                <option value="__unassigned__">Unassigned</option>
                {availableChapters.map((c) => (
                  <option key={c.id} value={c.id}>Ch {c.number}: {c.name}</option>
                ))}
              </select>
              <select
                value={year}
                onChange={(e) => {
                  setYear(e.target.value);
                  setPage(1);
                }}
                className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs text-[var(--text)]"
              >
                <option value="all">All Years</option>
                {years.map((y) => (
                  <option key={y} value={String(y)}>{y}</option>
                ))}
              </select>
              <select
                value={marks}
                onChange={(e) => {
                  setMarks(e.target.value);
                  setPage(1);
                }}
                className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs text-[var(--text)]"
              >
                <option value="all">All Marks</option>
                {distinctMarks.map((m) => (
                  <option key={m} value={String(m)}>{m}-Mark</option>
                ))}
              </select>
              <select
                value={reviewStatus}
                onChange={(e) => {
                  setReviewStatus(e.target.value);
                  setPage(1);
                }}
                className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs text-[var(--text)]"
              >
                <option value="all">All Statuses</option>
                <option value="pending">Needs Review</option>
                <option value="verified">Verified</option>
                <option value="corrected">Corrected</option>
                <option value="flagged">Flagged</option>
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs text-[var(--text)]"
              >
                <option value="year_desc">Newest Year</option>
                <option value="year_asc">Oldest Year</option>
                <option value="marks_desc">Highest Marks</option>
                <option value="marks_asc">Lowest Marks</option>
                <option value="confidence_asc">Lowest Confidence</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
              <label className="flex items-center gap-2 text-[var(--text)]">
                <input
                  type="checkbox"
                  checked={onlyInternalChoice}
                  onChange={(e) => {
                    setOnlyInternalChoice(e.target.checked);
                    setPage(1);
                  }}
                />
                <span>Internal choice (either/or) only</span>
              </label>
              <span className="tabular-nums">
                Showing {result.items.length} of {result.total} question{result.total === 1 ? '' : 's'}
              </span>
            </div>
          </div>

          {/* Question List */}
          <div className="space-y-3">
            {result.items.map((q) => {
              const doc = state.documents.find((d) => d.id === q.documentId);
              const qHistory = state.corrections.filter((c) => c.questionId === q.id);
              return (
                <div key={q.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-[var(--text-muted)] tabular-nums">
                        Q{q.questionNumber} · {q.academicYear} ({q.paperSet}) · {q.marks} Mark{q.marks === 1 ? '' : 's'} ·{' '}
                        {q.questionType} · {q.chapterNameSnapshot}
                        {q.isInternalChoice ? ' · Internal Choice' : ''}
                        {q.isSubQuestion ? ' · Sub-question' : ''}
                        {q.pageNumber ? ` · Page ${q.pageNumber}` : ''}
                      </p>
                      <p className="mt-1.5 text-sm leading-relaxed text-[var(--text)] whitespace-pre-wrap">{q.questionText}</p>
                      <p className="mt-1.5 text-xs text-[var(--text-muted)] tabular-nums">
                        Topic: {q.topicName || 'General'} · Confidence: {Math.round(q.confidence * 100)}% ·{' '}
                        <span className={`font-medium capitalize ${getStatusColorClass(q.reviewStatus)}`}>
                          {q.reviewStatus}
                        </span>
                        {qHistory.length > 0 ? ` · ${qHistory.length} audit edit${qHistory.length === 1 ? '' : 's'}` : ''}
                      </p>
                      {q.reviewNotes && (
                        <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">{q.reviewNotes}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {doc && (
                        <a
                          href={`${analyzerApi.getDocumentFileUrl(doc.id)}${q.pageNumber ? `#page=${q.pageNumber}` : ''}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-2.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-elevated)]"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Source</span>
                        </a>
                      )}
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditor(q)}
                            className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-2.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-elevated)]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Review</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(q)}
                            aria-label={`Delete question ${q.questionNumber}`}
                            className="min-h-[36px] p-2 rounded-lg text-[var(--text-muted)] hover:text-red-600 hover:bg-red-500/10"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination */}
          {result.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={result.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="min-h-[40px] rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text)] disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-xs font-mono-num text-[var(--text-muted)]">
                Page {result.page} of {result.totalPages}
              </span>
              <button
                type="button"
                disabled={result.page >= result.totalPages}
                onClick={() => setPage((p) => Math.min(result.totalPages, p + 1))}
                className="min-h-[40px] rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text)] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {/* Teacher Review & Correction Drawer */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/60"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditing(null)}
        >
          <div
            className="w-full max-w-lg h-full bg-[var(--surface)] border-l border-[var(--border)] p-6 overflow-y-auto shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[var(--text)]">Teacher Review & Correction</h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close drawer"
                className="p-2 rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-elevated)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <label className="text-xs font-medium text-[var(--text-muted)]">Question Wording</label>
                <textarea
                  rows={4}
                  value={editDraft.questionText}
                  onChange={(e) => setEditDraft((d) => ({ ...d, questionText: e.target.value }))}
                  className="mt-1 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-3 text-sm text-[var(--text)]"
                />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="text-xs font-medium text-[var(--text-muted)]">Q Number</label>
                  <input
                    type="text"
                    value={editDraft.questionNumber}
                    onChange={(e) => setEditDraft((d) => ({ ...d, questionNumber: e.target.value }))}
                    className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[var(--text-muted)]">Marks</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={editDraft.marks}
                    onChange={(e) => setEditDraft((d) => ({ ...d, marks: e.target.value }))}
                    className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[var(--text-muted)]">Type</label>
                  <input
                    type="text"
                    value={editDraft.questionType}
                    onChange={(e) => setEditDraft((d) => ({ ...d, questionType: e.target.value }))}
                    className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--text-muted)]">Mapped Chapter</label>
                <select
                  value={editDraft.chapterId}
                  onChange={(e) => setEditDraft((d) => ({ ...d, chapterId: e.target.value }))}
                  className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm"
                >
                  <option value="">Unassigned</option>
                  {state.chapters
                    .filter((c) => c.subjectId === editing.subjectId)
                    .sort((a, b) => a.number - b.number)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        Ch {c.number}: {c.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-medium text-[var(--text-muted)]">Topic</label>
                  <input
                    type="text"
                    value={editDraft.topicName}
                    onChange={(e) => setEditDraft((d) => ({ ...d, topicName: e.target.value }))}
                    className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[var(--text-muted)]">Review Status</label>
                  <select
                    value={editDraft.reviewStatus}
                    onChange={(e) => setEditDraft((d) => ({ ...d, reviewStatus: e.target.value as ReviewStatus }))}
                    className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm"
                  >
                    <option value="verified">Verified</option>
                    <option value="corrected">Corrected</option>
                    <option value="pending">Pending Review</option>
                    <option value="flagged">Flagged</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editDraft.isInternalChoice}
                  onChange={(e) => setEditDraft((d) => ({ ...d, isInternalChoice: e.target.checked }))}
                />
                <span>Internal choice (either/or)</span>
              </label>
              {editDraft.isInternalChoice && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-xs font-medium text-[var(--text-muted)]">Choice Group ID</label>
                    <input
                      type="text"
                      value={editDraft.choiceGroupId}
                      onChange={(e) => setEditDraft((d) => ({ ...d, choiceGroupId: e.target.value }))}
                      className="mt-1 w-full min-h-[38px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-[var(--text-muted)]">Pick Count</label>
                    <input
                      type="number"
                      min="1"
                      value={editDraft.choicePickCount}
                      onChange={(e) => setEditDraft((d) => ({ ...d, choicePickCount: e.target.value }))}
                      className="mt-1 w-full min-h-[38px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs font-mono-num"
                    />
                  </div>
                </div>
              )}
              <div>
                <label className="text-xs font-medium text-[var(--text-muted)]">Correction Reason (Audit Log)</label>
                <input
                  type="text"
                  placeholder="Why was this correction made?"
                  value={editDraft.reason}
                  onChange={(e) => setEditDraft((d) => ({ ...d, reason: e.target.value }))}
                  className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="min-h-[42px] rounded-xl border border-[var(--border-strong)] px-4 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void saveEdit()}
                  className="min-h-[42px] rounded-xl bg-[var(--accent)] px-4 font-semibold text-white"
                >
                  Save & Recalculate
                </button>
              </div>
            </div>

            {/* Audit History */}
            <div className="pt-4 border-t border-[var(--border)]">
              <h3 className="text-sm font-semibold text-[var(--text)] mb-2">Correction Audit History</h3>
              {state.corrections.filter((c) => c.questionId === editing.id).length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No teacher edits recorded for this question yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {state.corrections
                    .filter((c) => c.questionId === editing.id)
                    .map((c) => (
                      <div key={c.id} className="rounded-lg bg-[var(--surface-elevated)] p-2.5">
                        <p className="font-medium text-[var(--text)]">
                          {c.field}: <span className="line-through text-[var(--text-muted)]">{c.previousValue || '(empty)'}</span>{' '}
                          → <span>{c.newValue || '(empty)'}</span>
                        </p>
                        <p className="mt-0.5 text-[var(--text-muted)]">
                          {c.correctedBy} ({c.correctedByRole}) · {new Date(c.timestamp).toLocaleString()} · {c.reason}
                        </p>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Question?"
        message="Remove this extracted question from the database? Totals and repeat counts will automatically recalculate."
        confirmLabel="Delete"
        danger
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
