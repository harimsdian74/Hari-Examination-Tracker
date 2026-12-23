import { useMemo, useState, type FormEvent } from 'react';
import { Calendar, Check, Plus, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SEED_DATA } from '../lib/localStore';
import type { PlanItem, SubjectId } from '../types';
import { toLocalDateKey } from '../utils/countdown';
import { findOverdueUnfinishedItems, formatReadableDate } from '../utils/planner';
import { makeExtraKey, makeQuestionKey } from '../utils/progress';
import { ConfirmModal } from '../components/ui/ConfirmModal';

export function PlannerPage() {
  const { data, saveStudyPlan, deleteStudyPlan, togglePlanItem, reschedulePlanItem } = useApp();
  const todayKey = toLocalDateKey();

  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [formOpen, setFormOpen] = useState(false);

  // Plan builder fields
  const [title, setTitle] = useState('');
  const [subjects, setSubjects] = useState<SubjectId[]>(['physics']);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [description, setDescription] = useState('');
  const [pickedItems, setPickedItems] = useState<PlanItem[]>([]);

  // Question picker helper
  const [pickerSubject, setPickerSubject] = useState<SubjectId>('physics');
  const [pickerChapterId, setPickerChapterId] = useState('phy-1');
  const [pickerSectionId, setPickerSectionId] = useState('mcq');
  const [pickerQNum, setPickerQNum] = useState('1');

  // Tick confirmation modal ("Also tick in subject? Yes / No" — asked EVERY time!)
  const [tickPrompt, setTickPrompt] = useState<{
    planId: string;
    itemIndex: number;
    nextDone: boolean;
    label: string;
  } | null>(null);

  // Delete plan confirmation
  const [deletePlanId, setDeletePlanId] = useState<string | null>(null);

  // Overdue items dismiss map (session-local "Leave")
  const [leftOverdueKeys, setLeftOverdueKeys] = useState<Record<string, boolean>>({});
  const [customMoveDates, setCustomMoveDates] = useState<Record<string, string>>({});

  const plansForDate = useMemo(
    () =>
      data.plans
        .filter((p) => p.date === selectedDate)
        .sort((a, b) => (a.start || '99:99').localeCompare(b.start || '99:99')),
    [data.plans, selectedDate]
  );

  const overdueItems = useMemo(
    () =>
      findOverdueUnfinishedItems(data.plans, todayKey).filter(
        (o) => !leftOverdueKeys[`${o.planId}-${o.itemIndex}`]
      ),
    [data.plans, todayKey, leftOverdueKeys]
  );

  // Build quick 7-day strip around selectedDate
  const dateStrip = useMemo(() => {
    const base = new Date(`${selectedDate}T12:00:00`);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base.getTime() + (i - 3) * 86400 * 1000);
      const key = toLocalDateKey(d.getTime());
      const count = data.plans.filter((p) => p.date === key).length;
      return {
        key,
        dayName: d.toLocaleDateString('en-IN', { weekday: 'short' }),
        dayNum: d.getDate(),
        count,
      };
    });
  }, [selectedDate, data.plans]);

  const pickerSubDef = SEED_DATA.subjects.find((s) => s.id === pickerSubject);
  const pickerChDef = pickerSubDef?.chapters.find((c) => c.id === pickerChapterId);
  const pickerExtras = data.extras.filter((e) => e.subject === pickerSubject && e.chapterId === pickerChapterId);

  const addPickedQuestion = () => {
    if (!pickerSubDef || !pickerChDef) return;
    const sec = pickerChDef.sections.find((s) => s.id === pickerSectionId);
    if (!sec) return;
    const num = Math.min(sec.count, Math.max(1, Number(pickerQNum) || 1));
    const key = makeQuestionKey(sec.id, num);
    const label = `${pickerSubDef.shortName} Ch ${pickerChDef.number} · ${sec.label} Q${num}`;
    if (pickedItems.some((p) => p.subject === pickerSubject && p.chapterId === pickerChapterId && p.key === key)) return;
    setPickedItems((prev) => [
      ...prev,
      { subject: pickerSubject, chapterId: pickerChapterId, key, label, done: false },
    ]);
  };

  const addPickedExtra = (extraId: string, extraName: string) => {
    const key = makeExtraKey(extraId);
    if (pickedItems.some((p) => p.subject === pickerSubject && p.chapterId === pickerChapterId && p.key === key)) return;
    setPickedItems((prev) => [
      ...prev,
      {
        subject: pickerSubject,
        chapterId: pickerChapterId,
        key,
        label: `${pickerSubDef?.shortName ?? ''} · ${extraName}`,
        done: false,
      },
    ]);
  };

  const handleSavePlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await saveStudyPlan({
      date: selectedDate,
      title,
      subjects,
      start: start || undefined,
      end: end || undefined,
      description,
      items: pickedItems,
    });
    setTitle('');
    setStart('');
    setEnd('');
    setDescription('');
    setPickedItems([]);
    setFormOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">Daily Planner</h1>
          <p className="mt-1 text-[15px] text-[var(--text-muted)]">
            Schedule multiple study blocks per day with hand-picked questions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFormOpen(true)}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          New plan
        </button>
      </div>

      {/* Overdue Unfinished Items Prompt */}
      {overdueItems.length > 0 && (
        <section className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 space-y-3">
          <h2 className="text-base font-semibold text-[var(--text)]">
            Unfinished items from earlier days ({overdueItems.length})
          </h2>
          <p className="text-sm text-[var(--text-muted)]">
            Would you like to move them to today, pick another date, or leave them where they are?
          </p>
          <div className="space-y-2.5">
            {overdueItems.slice(0, 6).map((item) => {
              const rowKey = `${item.planId}-${item.itemIndex}`;
              const moveTarget = customMoveDates[rowKey] || todayKey;
              return (
                <div
                  key={rowKey}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text)] truncate">{item.label}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {item.planTitle} · {item.planDate}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void reschedulePlanItem(item.planId, item.itemIndex, todayKey)}
                      className="min-h-[38px] rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white whitespace-nowrap"
                    >
                      Move to today
                    </button>
                    <input
                      type="date"
                      aria-label="Choose date to move item"
                      value={moveTarget}
                      onChange={(e) => setCustomMoveDates((prev) => ({ ...prev, [rowKey]: e.target.value }))}
                      className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs text-[var(--text)]"
                    />
                    <button
                      type="button"
                      onClick={() => void reschedulePlanItem(item.planId, item.itemIndex, moveTarget)}
                      className="min-h-[38px] rounded-lg border border-[var(--border-strong)] px-3 text-xs font-medium text-[var(--text)] whitespace-nowrap"
                    >
                      Move
                    </button>
                    <button
                      type="button"
                      onClick={() => setLeftOverdueKeys((prev) => ({ ...prev, [rowKey]: true }))}
                      className="min-h-[38px] rounded-lg px-2.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
                    >
                      Leave
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Calendar Picker + 7-Day Strip */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[var(--text)] font-semibold">
            <Calendar className="w-5 h-5 text-[var(--accent)]" />
            <span>{formatReadableDate(selectedDate)}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedDate(todayKey)}
              className="min-h-[38px] rounded-lg bg-[var(--surface-elevated)] px-3 text-xs font-medium text-[var(--text)]"
            >
              Today
            </button>
            <input
              type="date"
              aria-label="Pick planner date"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 text-sm text-[var(--text)]"
            />
          </div>
        </div>

        <div className="grid grid-cols-7 gap-2">
          {dateStrip.map((day) => {
            const active = day.key === selectedDate;
            return (
              <button
                key={day.key}
                type="button"
                onClick={() => setSelectedDate(day.key)}
                className={`min-h-[64px] rounded-xl border flex flex-col items-center justify-center transition-colors ${
                  active
                    ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                    : 'bg-[var(--surface-elevated)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]'
                }`}
              >
                <span className={`text-[11px] ${active ? 'text-white/85' : 'text-[var(--text-muted)]'}`}>
                  {day.dayName}
                </span>
                <span className="font-mono-num text-base font-bold tabular-nums">{day.dayNum}</span>
                {day.count > 0 && (
                  <span className={`text-[10px] font-medium ${active ? 'text-white/90' : 'text-[var(--accent)]'}`}>
                    {day.count} plan{day.count === 1 ? '' : 's'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Plans for Selected Date */}
      {plansForDate.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
          <p className="text-[var(--text-muted)]">No study plans scheduled for {selectedDate}.</p>
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white"
          >
            <Plus className="w-4 h-4" />
            Add a plan
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {plansForDate.map((plan) => {
            const doneCount = plan.items.filter((i) => i.done).length;
            return (
              <article key={plan.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold text-[var(--text)]">{plan.title}</h2>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {plan.subjects.map((id) => SEED_DATA.subjects.find((s) => s.id === id)?.name || id).join(' · ')}
                      {plan.start || plan.end ? ` · ${plan.start || '--:--'} to ${plan.end || '--:--'}` : ''}
                      {` · ${doneCount} / ${plan.items.length} done`}
                    </p>
                    {plan.description && (
                      <p className="mt-2 text-sm text-[var(--text-muted)] leading-relaxed">{plan.description}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete plan ${plan.title}`}
                    onClick={() => setDeletePlanId(plan.id)}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-[var(--surface-elevated)] shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {plan.items.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[var(--border)]">
                    {plan.items.map((item, idx) => (
                      <button
                        key={`${plan.id}-${item.key}-${idx}`}
                        type="button"
                        aria-pressed={item.done}
                        onClick={() =>
                          setTickPrompt({
                            planId: plan.id,
                            itemIndex: idx,
                            nextDone: !item.done,
                            label: item.label,
                          })
                        }
                        className="w-full min-h-[46px] flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5 text-left hover:border-[#14B8A6] transition-colors"
                      >
                        <span
                          className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                            item.done
                              ? 'bg-[#14B8A6] border-[#14B8A6] text-[#052e2b]'
                              : 'border-[var(--border-strong)] bg-[var(--bg)]'
                          }`}
                        >
                          {item.done && <Check className="w-4 h-4 stroke-[2.5]" />}
                        </span>
                        <span className={`text-[15px] ${item.done ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text)]'}`}>
                          {item.label}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* New Plan Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setFormOpen(false)}
        >
          <form
            onSubmit={handleSavePlan}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
              <h2 className="text-lg font-semibold text-[var(--text)]">New Study Plan · {selectedDate}</h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-elevated)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div>
                <label htmlFor="plan-title" className="block text-sm font-medium mb-1">
                  Plan title
                </label>
                <input
                  id="plan-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Morning Physics Revision"
                  required
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
                />
              </div>

              <div>
                <p className="text-sm font-medium mb-2">Subjects</p>
                <div className="flex flex-wrap gap-2">
                  {SEED_DATA.subjects
                    .filter((s) => !s.comingSoon)
                    .map((s) => {
                      const active = subjects.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() =>
                            setSubjects((prev) =>
                              prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id]
                            )
                          }
                          className={`min-h-[38px] rounded-xl px-3.5 text-sm font-medium transition-colors ${
                            active
                              ? 'bg-[var(--accent)] text-white'
                              : 'bg-[var(--surface-elevated)] text-[var(--text-muted)]'
                          }`}
                        >
                          {s.name}
                        </button>
                      );
                    })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="plan-start" className="block text-sm font-medium mb-1">
                    Start time (optional)
                  </label>
                  <input
                    id="plan-start"
                    type="time"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
                  />
                </div>
                <div>
                  <label htmlFor="plan-end" className="block text-sm font-medium mb-1">
                    End time (optional)
                  </label>
                  <input
                    id="plan-end"
                    type="time"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="plan-desc" className="block text-sm font-medium mb-1">
                  Description (optional)
                </label>
                <textarea
                  id="plan-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Goals or notes for this session..."
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-2.5 text-[15px]"
                />
              </div>

              {/* Hand-picked questions */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-4 space-y-3">
                <p className="text-sm font-semibold text-[var(--text)]">Hand-pick questions</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <select
                    aria-label="Pick subject"
                    value={pickerSubject}
                    onChange={(e) => {
                      const next = e.target.value as SubjectId;
                      setPickerSubject(next);
                      const sub = SEED_DATA.subjects.find((s) => s.id === next);
                      const firstCh = sub?.chapters[0];
                      setPickerChapterId(firstCh?.id ?? '');
                      setPickerSectionId(firstCh?.sections[0]?.id ?? '');
                    }}
                    className="min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm"
                  >
                    {SEED_DATA.subjects
                      .filter((s) => !s.comingSoon)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                  <select
                    aria-label="Pick chapter"
                    value={pickerChapterId}
                    onChange={(e) => {
                      const nextCh = e.target.value;
                      setPickerChapterId(nextCh);
                      const ch = pickerSubDef?.chapters.find((c) => c.id === nextCh);
                      setPickerSectionId(ch?.sections[0]?.id ?? '');
                    }}
                    className="min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm"
                  >
                    {pickerSubDef?.chapters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {pickerSubDef.mode === 'numbered' ? `Ch ${c.number}: ${c.title}` : c.title}
                      </option>
                    ))}
                  </select>
                </div>

                {pickerChDef && pickerChDef.sections.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Pick question type"
                      value={pickerSectionId}
                      onChange={(e) => setPickerSectionId(e.target.value)}
                      className="min-h-[42px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm"
                    >
                      {pickerChDef.sections.map((sec) => (
                        <option key={sec.id} value={sec.id}>
                          {sec.label} (1–{sec.count})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      aria-label="Question number"
                      value={pickerQNum}
                      onChange={(e) => setPickerQNum(e.target.value)}
                      className="min-h-[42px] w-24 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-mono-num"
                    />
                    <button
                      type="button"
                      onClick={addPickedQuestion}
                      className="min-h-[42px] rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white"
                    >
                      Add Q
                    </button>
                  </div>
                )}

                {pickerExtras.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {pickerExtras.map((ex) => (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => addPickedExtra(ex.id, ex.name)}
                        className="min-h-[34px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)]"
                      >
                        + {ex.name}
                      </button>
                    ))}
                  </div>
                )}

                {pickedItems.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-[var(--border)]">
                    {pickedItems.map((item, idx) => (
                      <div
                        key={`${item.key}-${idx}`}
                        className="flex items-center justify-between gap-2 text-sm bg-[var(--bg)] rounded-lg px-3 py-2"
                      >
                        <span className="truncate">{item.label}</span>
                        <button
                          type="button"
                          onClick={() => setPickedItems((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`Remove ${item.label}`}
                          className="text-[var(--text-muted)] hover:text-red-500"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2.5 px-6 py-4 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="min-h-[44px] rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
              >
                Save plan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Ask EVERY TIME: Also tick in subject? Yes / No */}
      <ConfirmModal
        open={Boolean(tickPrompt)}
        title={tickPrompt?.nextDone ? 'Also tick in subject?' : 'Also untick in subject?'}
        message={
          tickPrompt
            ? `"${tickPrompt.label}" — would you like to update this question inside your main subject tracker too?`
            : ''
        }
        confirmLabel="Yes"
        secondaryLabel="No"
        cancelLabel="Cancel"
        onCancel={() => setTickPrompt(null)}
        onSecondary={() => {
          if (tickPrompt) {
            void togglePlanItem(tickPrompt.planId, tickPrompt.itemIndex, tickPrompt.nextDone, false);
          }
          setTickPrompt(null);
        }}
        onConfirm={() => {
          if (tickPrompt) {
            void togglePlanItem(tickPrompt.planId, tickPrompt.itemIndex, tickPrompt.nextDone, true);
          }
          setTickPrompt(null);
        }}
      />

      <ConfirmModal
        open={Boolean(deletePlanId)}
        title="Delete study plan?"
        message="Are you sure you want to delete this plan? Your ticked subject questions will remain untouched."
        confirmLabel="Delete"
        danger
        onCancel={() => setDeletePlanId(null)}
        onConfirm={() => {
          if (deletePlanId) void deleteStudyPlan(deletePlanId);
          setDeletePlanId(null);
        }}
      />
    </div>
  );
}
