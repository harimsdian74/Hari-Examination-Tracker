import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Pencil, Check, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SEED_DATA } from '../lib/localStore';
import type { SubjectId } from '../types';
import {
  formatExamDateDisplay,
  isoToIstLocalInput,
  istLocalInputToIso,
} from '../utils/countdown';
import { FlipCountdown } from '../components/ui/FlipCountdown';

gsap.registerPlugin(ScrollTrigger);

export function TimetablePage() {
  const { data, updateProfileSettings, showToast } = useApp();
  const listRef = useRef<HTMLDivElement | null>(null);
  const [editingSubject, setEditingSubject] = useState<SubjectId | null>(null);
  const [dateInput, setDateInput] = useState('');

  useEffect(() => {
    if (!data.profile.motion || !listRef.current) return;
    const ctx = gsap.context(() => {
      gsap.from('.tt-card', {
        y: 14,
        opacity: 0,
        duration: 0.32,
        stagger: 0.04,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      });
    }, listRef);
    return () => ctx.revert();
  }, [data.profile.motion]);

  const sorted = [...SEED_DATA.subjects].sort((a, b) => {
    const da = new Date(data.profile.examDates[a.id] || a.defaultExamDate).getTime();
    const db = new Date(data.profile.examDates[b.id] || b.defaultExamDate).getTime();
    return da - db;
  });

  const saveDate = async (sid: SubjectId) => {
    if (!dateInput) return;
    const iso = istLocalInputToIso(dateInput);
    await updateProfileSettings({
      examDates: {
        ...data.profile.examDates,
        [sid]: iso,
      },
    });
    setEditingSubject(null);
    showToast('Exam date updated.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">Exam Timetable</h1>
        <p className="mt-1 text-[15px] text-[var(--text-muted)]">
          Live countdowns in IST (10:00 AM start). Tap edit on any paper to customize your schedule.
        </p>
      </div>

      <div ref={listRef} className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {sorted.map((sub) => {
          const iso = data.profile.examDates[sub.id] || sub.defaultExamDate;
          const isEditing = editingSubject === sub.id;

          return (
            <article
              key={sub.id}
              className="tt-card rounded-2xl border p-6 space-y-5 bg-[var(--surface)]"
              style={{
                borderColor: `${sub.color}55`,
                backgroundImage: `linear-gradient(135deg, ${sub.softColor} 0%, transparent 65%)`,
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold" style={{ color: sub.color }}>
                    {sub.examLabel}
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-[var(--text)]">
                    {sub.name}
                    {sub.nativeName ? <span className="ml-2 font-tamil text-base font-medium text-[var(--text-muted)]">{sub.nativeName}</span> : null}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">{formatExamDateDisplay(iso)} IST</p>
                </div>

                {!isEditing && (
                  <button
                    type="button"
                    aria-label={`Edit ${sub.name} exam date`}
                    onClick={() => {
                      setEditingSubject(sub.id);
                      setDateInput(isoToIstLocalInput(iso));
                    }}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] shrink-0"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                )}
              </div>

              {isEditing ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="datetime-local"
                    aria-label={`${sub.name} date and time (IST)`}
                    value={dateInput}
                    onChange={(e) => setDateInput(e.target.value)}
                    className="flex-1 min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
                  />
                  <button
                    type="button"
                    onClick={() => void saveDate(sub.id)}
                    aria-label="Save date"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[var(--accent)] text-white"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingSubject(null)}
                    aria-label="Cancel edit"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[var(--border-strong)] text-[var(--text-muted)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <FlipCountdown targetIso={iso} compact />
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
