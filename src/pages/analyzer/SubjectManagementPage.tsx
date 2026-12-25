import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useAnalyzer } from '../../context/AnalyzerContext';
import { analyzerApi } from '../../lib/analyzerApi';
import type { AnalyzerSubject } from '../../types/analyzer';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { AnalyzerHeader, AnalyzerLoading } from './AnalyzerUi';

export function SubjectManagementPage() {
  const { state, loading, canEdit, isAdmin, refresh, setNotice } = useAnalyzer();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [altNames, setAltNames] = useState('');
  const [syllabusVersion, setSyllabusVersion] = useState('TN-Class12-2025');
  const [defaultMaxMarks, setDefaultMaxMarks] = useState('70');
  const [editing, setEditing] = useState<AnalyzerSubject | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AnalyzerSubject | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (loading || !state) return <AnalyzerLoading />;

  const resetForm = () => {
    setEditing(null);
    setName('');
    setCode('');
    setAltNames('');
    setSyllabusVersion('TN-Class12-2025');
    setDefaultMaxMarks('70');
    setFormError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Subject name is required.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim() || undefined,
        altNames: altNames
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        syllabusVersion: syllabusVersion.trim() || 'TN-Class12-2025',
        defaultMaxMarks: Number(defaultMaxMarks) > 0 ? Number(defaultMaxMarks) : 70,
      };
      if (editing) {
        await analyzerApi.updateSubject(editing.id, payload);
        setNotice(`Updated subject "${payload.name}".`);
      } else {
        await analyzerApi.createSubject(payload);
        setNotice(`Created subject "${payload.name}".`);
      }
      resetForm();
      await refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save subject.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (s: AnalyzerSubject) => {
    setEditing(s);
    setName(s.name);
    setCode(s.code);
    setAltNames(s.altNames.join(', '));
    setSyllabusVersion(s.syllabusVersion);
    setDefaultMaxMarks(String(s.defaultMaxMarks ?? 70));
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await analyzerApi.deleteSubject(deleteTarget.id);
      setNotice(`Deleted subject "${deleteTarget.name}".`);
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not delete subject.');
      setDeleteTarget(null);
    }
  };

  return (
    <div>
      <AnalyzerHeader
        title="Subject Management"
        subtitle="Configure subjects, alternate names, syllabus versions, and default exam max marks"
      />

      {canEdit && (
        <form onSubmit={handleSubmit} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 mb-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--text)]">
              {editing ? `Edit Subject: ${editing.name}` : 'Add Subject'}
            </h2>
            {editing && (
              <button type="button" onClick={resetForm} className="text-xs font-medium text-[var(--accent)] hover:underline">
                Cancel edit
              </button>
            )}
          </div>
          {formError && <p className="text-sm text-red-600 dark:text-red-400">{formError}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              type="text"
              placeholder="Subject name (e.g. Biology)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] lg:col-span-2"
            />
            <input
              type="text"
              placeholder="Code (e.g. BIO)"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
            />
            <input
              type="text"
              placeholder="Syllabus version"
              value={syllabusVersion}
              onChange={(e) => setSyllabusVersion(e.target.value)}
              className="min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
            />
            <input
              type="number"
              min="1"
              max="500"
              placeholder="Max marks"
              value={defaultMaxMarks}
              onChange={(e) => setDefaultMaxMarks(e.target.value)}
              className="min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] font-mono-num"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              placeholder="Alternate names (comma separated, e.g. Bio-Botany, Natural Science)"
              value={altNames}
              onChange={(e) => setAltNames(e.target.value)}
              className="flex-1 min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
            />
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{editing ? 'Save Changes' : 'Add Subject'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-elevated)] text-xs text-[var(--text-muted)]">
              <tr>
                <th className="py-3 px-4 font-medium">Subject</th>
                <th className="py-3 px-4 font-medium">Code</th>
                <th className="py-3 px-4 font-medium">Chapters</th>
                <th className="py-3 px-4 font-medium">Uploaded Papers</th>
                <th className="py-3 px-4 font-medium">Default Max</th>
                <th className="py-3 px-4 font-medium">Syllabus</th>
                {canEdit && <th className="py-3 px-4 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {state.subjects.map((sub) => {
                const chCount = state.chapters.filter((c) => c.subjectId === sub.id).length;
                const docCount = state.documents.filter((d) => d.subjectId === sub.id).length;
                return (
                  <tr key={sub.id} className="hover:bg-[var(--surface-elevated)]/50">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[var(--text)]">{sub.name}</p>
                      {sub.altNames.length > 0 && (
                        <p className="text-xs text-[var(--text-muted)]">{sub.altNames.join(', ')}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-[var(--text-muted)]">{sub.code}</td>
                    <td className="py-3 px-4 font-mono-num text-[var(--text)]">{chCount}</td>
                    <td className="py-3 px-4 font-mono-num text-[var(--text)]">{docCount}</td>
                    <td className="py-3 px-4 font-mono-num text-[var(--text)]">{sub.defaultMaxMarks ?? '—'}</td>
                    <td className="py-3 px-4 text-xs text-[var(--text-muted)]">{sub.syllabusVersion}</td>
                    {canEdit && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => startEdit(sub)}
                          aria-label={`Edit ${sub.name}`}
                          className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-elevated)]"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(sub)}
                            aria-label={`Delete ${sub.name}`}
                            className="p-2 rounded-lg text-[var(--text-muted)] hover:text-red-600 hover:bg-red-500/10"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Subject?"
        message={`Remove "${deleteTarget?.name ?? ''}" and its configured chapters? Subjects with uploaded papers cannot be deleted.`}
        confirmLabel="Delete"
        danger
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
