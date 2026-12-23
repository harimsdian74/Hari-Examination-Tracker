import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SEED_DATA } from '../lib/localStore';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { getSubjectProgress } from '../utils/progress';

export function RevisionPage() {
  const { data, renameSubjectCopy, deleteSubjectCopy } = useApp();
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const handleRename = async (e: FormEvent) => {
    e.preventDefault();
    if (!renamingId || !newName.trim()) return;
    await renameSubjectCopy(renamingId, newName);
    setRenamingId(null);
    setNewName('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">Revision Manager</h1>
          <p className="mt-1 text-[15px] text-[var(--text-muted)]">
            Track every revision copy independently. Ticks in a copy never overwrite your main progress.
          </p>
        </div>
        <Link
          to="/subjects"
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          New copy
        </Link>
      </div>

      {data.copies.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
          <Layers className="w-10 h-10 text-[var(--text-muted)] mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-[var(--text)]">No revision copies yet</h2>
          <p className="mt-1 text-sm text-[var(--text-muted)] max-w-md mx-auto">
            Create unlimited copies of any subject with selected chapters — great for quarterly, half-yearly, or final revision passes.
          </p>
          <Link
            to="/subjects"
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            Go to Subjects to add a copy
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {data.copies.map((copy) => {
            const sub = SEED_DATA.subjects.find((s) => s.id === copy.subject);
            if (!sub) return null;
            const prog = getSubjectProgress(sub, data.extras, data.ticks[copy.id], copy.chapterIds);

            return (
              <div
                key={copy.id}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 flex flex-col justify-between gap-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--text-muted)]">
                        {sub.name} · {copy.chapterIds.length} chapters
                      </p>
                      <h2 className="mt-1 text-xl font-semibold text-[var(--text)] truncate">{copy.name}</h2>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Rename ${copy.name}`}
                        onClick={() => {
                          setRenamingId(copy.id);
                          setNewName(copy.name);
                        }}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${copy.name}`}
                        onClick={() => setDeleteId(copy.id)}
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-red-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[var(--text-muted)] tabular-nums">
                        {prog.done} / {prog.total} finished
                      </span>
                      <span className="font-mono-num font-semibold tabular-nums text-[var(--text)]">
                        {prog.percentage}%
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${prog.percentage}%`, backgroundColor: sub.color }}
                      />
                    </div>
                  </div>
                </div>

                <Link
                  to={`/subjects/${sub.id}?copy=${encodeURIComponent(copy.id)}`}
                  className="min-h-[44px] inline-flex items-center justify-center rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-strong)] px-4 text-sm font-semibold text-[var(--text)] hover:border-[var(--accent)] transition-colors"
                >
                  Open copy
                </Link>
              </div>
            );
          })}
        </div>
      )}

      {/* Rename Modal */}
      {renamingId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setRenamingId(null)}
        >
          <form
            onSubmit={handleRename}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl space-y-4"
          >
            <h2 className="text-lg font-semibold text-[var(--text)]">Rename copy</h2>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
              autoFocus
              aria-label="New copy name"
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
            />
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRenamingId(null)}
                className="min-h-[44px] rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteId)}
        title="Delete revision copy?"
        message="Are you sure? All ticks inside this copy will be permanently removed. Your main subject ticks will stay safe."
        confirmLabel="Delete copy"
        danger
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) void deleteSubjectCopy(deleteId);
          setDeleteId(null);
        }}
      />
    </div>
  );
}
