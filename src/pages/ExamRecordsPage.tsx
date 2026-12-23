import { useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2, Trophy, X } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { SEED_DATA } from '../lib/localStore';
import type { ExamRecord, SubjectId } from '../types';
import { calculateExamTotal, computeExamPercentage } from '../utils/progress';
import { ConfirmModal } from '../components/ui/ConfirmModal';

const SUBJECT_KEYS: SubjectId[] = ['tamil', 'english', 'maths', 'physics', 'chemistry', 'cs'];

function emptyMarks(): Record<SubjectId, number> {
  return { tamil: 0, english: 0, maths: 0, physics: 0, chemistry: 0, cs: 0 };
}

export function ExamRecordsPage() {
  const { data, saveExamRecord, deleteExamRecord } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [month, setMonth] = useState('2026-12');
  const [maxMarks, setMaxMarks] = useState(100);
  const [marks, setMarks] = useState<Record<SubjectId, number>>(emptyMarks());
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const sortedExams = useMemo(
    () => [...data.exams].sort((a, b) => a.month.localeCompare(b.month) || a.createdAt - b.createdAt),
    [data.exams]
  );

  const chartData = useMemo(
    () =>
      sortedExams.map((ex) => ({
        name: ex.name,
        percentage: computeExamPercentage(ex),
        total: ex.total,
      })),
    [sortedExams]
  );

  const openAdd = () => {
    setEditingId(undefined);
    setName('');
    setMonth('2026-12');
    setMaxMarks(100);
    setMarks(emptyMarks());
    setModalOpen(true);
  };

  const openEdit = (ex: ExamRecord) => {
    setEditingId(ex.id);
    setName(ex.name);
    setMonth(ex.month);
    setMaxMarks(ex.max);
    setMarks({ ...ex.marks });
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const safeMax = Math.max(1, Number(maxMarks) || 100);
    const total = calculateExamTotal(marks, safeMax);
    await saveExamRecord({ id: editingId, name, month, max: safeMax, marks, total });
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">Exam Records</h1>
          <p className="mt-1 text-[15px] text-[var(--text-muted)]">
            Private marks log for unit tests, mid-terms, and model exams. Editable maximum (default 100).
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Add exam
        </button>
      </div>

      {/* Progress Line Graph */}
      {sortedExams.length > 0 && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <h2 className="text-lg font-semibold text-[var(--text)] mb-4">Marks Progress (%)</h2>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                <YAxis domain={[0, 100]} stroke="#94a3b8" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#151C32',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 12,
                    color: '#E8ECF8',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="percentage"
                  stroke="#3B82F6"
                  strokeWidth={3}
                  dot={{ r: 5, fill: '#14B8A6' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Records List / Table */}
      {sortedExams.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
          <Trophy className="w-10 h-10 text-[var(--text-muted)] mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-[var(--text)]">No exam records yet</h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Record your test marks across all 6 subjects to track your improvement over time.
          </p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white"
          >
            <Plus className="w-4 h-4" />
            Add first exam
          </button>
        </div>
      ) : (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-elevated)] text-xs font-semibold text-[var(--text-muted)]">
                  <th className="py-3.5 px-5">Exam</th>
                  <th className="py-3.5 px-3">Month</th>
                  {SEED_DATA.subjects.map((s) => (
                    <th key={s.id} className="py-3.5 px-3 text-right">
                      {s.shortName}
                    </th>
                  ))}
                  <th className="py-3.5 px-4 text-right">Total</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {sortedExams.map((ex) => {
                  const pct = computeExamPercentage(ex);
                  return (
                    <tr key={ex.id} className="hover:bg-[var(--surface-elevated)]/60">
                      <td className="py-3.5 px-5 text-sm font-semibold text-[var(--text)]">{ex.name}</td>
                      <td className="py-3.5 px-3 text-sm font-mono-num text-[var(--text-muted)]">{ex.month}</td>
                      {SUBJECT_KEYS.map((sid) => (
                        <td key={sid} className="py-3.5 px-3 text-sm text-right font-mono-num tabular-nums text-[var(--text)]">
                          {ex.marks[sid] ?? 0}
                        </td>
                      ))}
                      <td className="py-3.5 px-4 text-sm text-right font-mono-num font-semibold tabular-nums">
                        {ex.total} / {ex.max * 6}
                        <span className="ml-2 text-xs text-[var(--tick-text)]">{pct}%</span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Edit ${ex.name}`}
                            onClick={() => openEdit(ex)}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-elevated)]"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${ex.name}`}
                            onClick={() => setDeleteId(ex.id)}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-[var(--surface-elevated)]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Add / Edit Exam Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[92vh] flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
              <h2 className="text-lg font-semibold text-[var(--text)]">
                {editingId ? 'Edit Exam Record' : 'Add Exam Record'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-elevated)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div>
                <label htmlFor="ex-name" className="block text-sm font-medium mb-1">
                  Exam name
                </label>
                <input
                  id="ex-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Half-Yearly Exam"
                  required
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ex-month" className="block text-sm font-medium mb-1">
                    Month
                  </label>
                  <input
                    id="ex-month"
                    type="month"
                    value={month}
                    onChange={(e) => setMonth(e.target.value)}
                    required
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
                  />
                </div>
                <div>
                  <label htmlFor="ex-max" className="block text-sm font-medium mb-1">
                    Max per subject
                  </label>
                  <input
                    id="ex-max"
                    type="number"
                    min={1}
                    max={1000}
                    value={maxMarks}
                    onChange={(e) => setMaxMarks(Math.max(1, Number(e.target.value) || 100))}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px] font-mono-num"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                {SEED_DATA.subjects.map((sub) => (
                  <div key={sub.id}>
                    <label htmlFor={`ex-m-${sub.id}`} className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      {sub.name}
                    </label>
                    <input
                      id={`ex-m-${sub.id}`}
                      type="number"
                      min={0}
                      max={maxMarks}
                      value={marks[sub.id]}
                      onChange={(e) =>
                        setMarks((prev) => ({
                          ...prev,
                          [sub.id]: Math.max(0, Math.min(maxMarks, Number(e.target.value) || 0)),
                        }))
                      }
                      className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-mono-num"
                    />
                  </div>
                ))}
              </div>

              <p className="text-sm font-medium text-[var(--text)] font-mono-num tabular-nums pt-1">
                Total: {calculateExamTotal(marks, maxMarks)} / {maxMarks * 6}
              </p>
            </div>

            <div className="flex justify-end gap-2.5 px-6 py-4 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white"
              >
                Save record
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteId)}
        title="Delete exam record?"
        message="Are you sure you want to delete this exam record permanently?"
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) void deleteExamRecord(deleteId);
          setDeleteId(null);
        }}
      />
    </div>
  );
}
