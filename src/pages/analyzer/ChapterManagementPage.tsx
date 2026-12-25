import { useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useAnalyzer } from '../../context/AnalyzerContext';
import { analyzerApi } from '../../lib/analyzerApi';
import type { AnalyzerChapter } from '../../types/analyzer';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { AnalyzerHeader, AnalyzerLoading } from './AnalyzerUi';

export function ChapterManagementPage() {
  const { state, loading, canEdit, refresh, setNotice } = useAnalyzer();
  const [subjectId, setSubjectId] = useState<string>('physics');
  const [number, setNumber] = useState('1');
  const [name, setName] = useState('');
  const [altNames, setAltNames] = useState('');
  const [syllabusVersion, setSyllabusVersion] = useState('TN-Class12-2025');
  const [editing, setEditing] = useState<AnalyzerChapter | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AnalyzerChapter | null>(null);
  const [topicInputs, setTopicInputs] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const selectedSubjectId = state?.subjects.some((s) => s.id === subjectId)
    ? subjectId
    : state?.subjects[0]?.id ?? '';

  const chapters = useMemo(() => {
    if (!state) return [];
    return state.chapters
      .filter((c) => c.subjectId === selectedSubjectId)
      .sort((a, b) => a.number - b.number || a.name.localeCompare(b.name));
  }, [state, selectedSubjectId]);

  if (loading || !state) return <AnalyzerLoading />;

  const resetForm = () => {
    setEditing(null);
    setNumber(String(chapters.length + 1));
    setName('');
    setAltNames('');
    setFormError(null);
  };

  const handleSaveChapter = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Chapter name is required.');
      return;
    }
    setFormError(null);
    try {
      const payload = {
        subjectId: selectedSubjectId,
        number: Math.max(1, Number(number) || 1),
        name: name.trim(),
        altNames: altNames.split(',').map((x) => x.trim()).filter(Boolean),
        syllabusVersion: syllabusVersion.trim() || 'TN-Class12-2025',
      };
      if (editing) {
        await analyzerApi.updateChapter(editing.id, payload);
        setNotice(`Updated chapter ${payload.number}: ${payload.name}`);
      } else {
        await analyzerApi.createChapter(payload);
        setNotice(`Added chapter ${payload.number}: ${payload.name}`);
      }
      resetForm();
      await refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save chapter.');
    }
  };

  const handleAddTopic = async (chapterId: string) => {
    const val = (topicInputs[chapterId] || '').trim();
    if (!val) return;
    try {
      await analyzerApi.createTopic({ subjectId: selectedSubjectId, chapterId, name: val });
      setTopicInputs((p) => ({ ...p, [chapterId]: '' }));
      setNotice(`Added topic "${val}".`);
      await refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to add topic.');
    }
  };

  const handleDeleteChapter = async () => {
    if (!deleteTarget) return;
    try {
      await analyzerApi.deleteChapter(deleteTarget.id);
      setNotice(`Removed chapter "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to delete chapter.');
      setDeleteTarget(null);
    }
  };

  return (
    <div>
      <AnalyzerHeader
        title="Chapter & Topic Management"
        subtitle="AI mapping uses only these configured chapters so names are never invented"
        actions={
          <select
            value={selectedSubjectId}
            onChange={(e) => {
              setSubjectId(e.target.value);
              setEditing(null);
            }}
            aria-label="Select subject"
            className="min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]"
          >
            {state.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        }
      />

      {canEdit && (
        <form onSubmit={handleSaveChapter} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 mb-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--text)]">
              {editing ? `Edit Chapter ${editing.number}` : 'Add Chapter'}
            </h2>
            {editing && (
              <button type="button" onClick={resetForm} className="text-xs font-medium text-[var(--accent)] hover:underline">
                Cancel edit
              </button>
            )}
          </div>
          {formError && <p className="text-sm text-red-600 dark:text-red-400">{formError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <input
              type="number"
              min="1"
              placeholder="No."
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              className="min-h-[42px] sm:col-span-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-mono-num text-[var(--text)]"
            />
            <input
              type="text"
              placeholder="Chapter name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[42px] sm:col-span-6 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
            />
            <input
              type="text"
              placeholder="Syllabus version"
              value={syllabusVersion}
              onChange={(e) => setSyllabusVersion(e.target.value)}
              className="min-h-[42px] sm:col-span-4 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              placeholder="Alternate names / keywords (comma separated)"
              value={altNames}
              onChange={(e) => setAltNames(e.target.value)}
              className="flex-1 min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
            />
            <button
              type="submit"
              className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{editing ? 'Save Chapter' : 'Add Chapter'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {chapters.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-10 text-center text-sm text-[var(--text-muted)]">
            No chapters configured for this subject yet. Add chapters above before importing PDFs for accurate chapter mapping.
          </div>
        ) : (
          chapters.map((ch) => {
            const chTopics = state.topics.filter((t) => t.chapterId === ch.id);
            const qCount = state.questions.filter((q) => q.chapterId === ch.id).length;
            return (
              <div key={ch.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold text-[var(--text)]">
                      <span className="font-mono-num text-[var(--accent)] mr-2">{ch.number}.</span>
                      {ch.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                      {qCount} mapped question{qCount === 1 ? '' : 's'} · {ch.syllabusVersion}
                      {ch.altNames.length > 0 ? ` · Alt: ${ch.altNames.join(', ')}` : ''}
                    </p>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(ch);
                          setNumber(String(ch.number));
                          setName(ch.name);
                          setAltNames(ch.altNames.join(', '));
                          setSyllabusVersion(ch.syllabusVersion);
                        }}
                        aria-label={`Edit chapter ${ch.name}`}
                        className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-elevated)]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(ch)}
                        aria-label={`Delete chapter ${ch.name}`}
                        className="p-2 rounded-lg text-[var(--text-muted)] hover:text-red-600 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {(chTopics.length > 0 || canEdit) && (
                  <div className="mt-3 pt-3 border-t border-[var(--border)] flex flex-col gap-2">
                    {chTopics.length > 0 && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
                        <span className="font-medium text-[var(--text)]">Topics:</span>
                        {chTopics.map((t) => (
                          <span key={t.id} className="inline-flex items-center gap-1">
                            {t.name}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => void analyzerApi.deleteTopic(t.id).then(refresh)}
                                aria-label={`Remove topic ${t.name}`}
                                className="text-[var(--text-muted)] hover:text-red-500"
                              >
                                ×
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                    {canEdit && (
                      <div className="flex items-center gap-2 max-w-md">
                        <input
                          type="text"
                          placeholder="Add topic name..."
                          value={topicInputs[ch.id] || ''}
                          onChange={(e) => setTopicInputs((p) => ({ ...p, [ch.id]: e.target.value }))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleAddTopic(ch.id);
                            }
                          }}
                          className="flex-1 min-h-[36px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 text-xs text-[var(--text)]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleAddTopic(ch.id)}
                          className="min-h-[36px] rounded-lg border border-[var(--border-strong)] px-3 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-elevated)]"
                        >
                          Add topic
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Chapter?"
        message={`Remove "${deleteTarget?.name ?? ''}"? Any questions currently mapped to it will become Unassigned and flagged for review.`}
        confirmLabel="Delete Chapter"
        danger
        onConfirm={() => void handleDeleteChapter()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
