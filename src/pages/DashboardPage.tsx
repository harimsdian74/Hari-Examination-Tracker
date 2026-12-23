import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { SEED_DATA } from '../lib/localStore';
import type { SubjectId } from '../types';
import { getChapterProgress, getSectionCount, mainCopyId } from '../utils/progress';

export function DashboardPage() {
  const { data } = useApp();
  const trackableSubjects = SEED_DATA.subjects.filter((s) => !s.comingSoon);
  const [selectedId, setSelectedId] = useState<SubjectId>('physics');

  const subject = trackableSubjects.find((s) => s.id === selectedId) ?? trackableSubjects[0];
  const mainTicks = data.ticks[mainCopyId(subject.id)] ?? {};

  // Gather unique section labels for table columns
  const sectionCols = subject.chapters.reduce<Array<{ id: string; label: string }>>((acc, ch) => {
    for (const sec of ch.sections) {
      if (!acc.some((x) => x.id === sec.id)) acc.push({ id: sec.id, label: sec.label });
    }
    return acc;
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">Dashboard</h1>
        <p className="mt-1 text-[15px] text-[var(--text-muted)]">
          Chapter-by-chapter completion tables showing finished and total questions per type.
        </p>
      </div>

      {/* Subject filter tabs */}
      <div className="flex flex-wrap gap-2">
        {trackableSubjects.map((sub) => (
          <button
            key={sub.id}
            type="button"
            onClick={() => setSelectedId(sub.id)}
            className={`min-h-[40px] rounded-xl px-4 text-sm font-medium transition-colors whitespace-nowrap ${
              sub.id === subject.id
                ? 'bg-[var(--accent)] text-white'
                : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            {sub.name}
          </button>
        ))}
      </div>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[540px]">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-elevated)]">
                <th className="py-3.5 px-5 text-xs font-semibold text-[var(--text-muted)]">Chapter</th>
                {sectionCols.map((col) => (
                  <th key={col.id} className="py-3.5 px-4 text-xs font-semibold text-[var(--text-muted)] text-right whitespace-nowrap">
                    {col.label}
                  </th>
                ))}
                <th className="py-3.5 px-4 text-xs font-semibold text-[var(--text-muted)] text-right whitespace-nowrap">
                  Added
                </th>
                <th className="py-3.5 px-5 text-xs font-semibold text-[var(--text-muted)] text-right whitespace-nowrap">
                  Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {subject.chapters.map((ch) => {
                const chTicks = mainTicks[ch.id];
                const doneMap = chTicks?.done ?? {};
                const chExtras = data.extras.filter((e) => e.subject === subject.id && e.chapterId === ch.id);
                const chExtraDone = chExtras.filter((e) => Boolean(doneMap[`x_${e.id}`])).length;
                const prog = getChapterProgress(ch, chExtras, chTicks);

                return (
                  <tr key={ch.id} className="hover:bg-[var(--surface-elevated)]/60 transition-colors">
                    <td className="py-3.5 px-5 text-sm font-medium text-[var(--text)]">
                      <Link
                        to={`/subjects/${subject.id}/${ch.id}`}
                        className={`hover:text-[var(--accent)] transition-colors ${subject.id === 'tamil' ? 'font-tamil' : ''}`}
                      >
                        {subject.mode === 'numbered' ? `${ch.number}. ${ch.title}` : ch.title}
                      </Link>
                    </td>
                    {sectionCols.map((col) => {
                      const sec = ch.sections.find((s) => s.id === col.id);
                      if (!sec) {
                        return (
                          <td key={col.id} className="py-3.5 px-4 text-sm text-right text-[var(--text-muted)]">
                            —
                          </td>
                        );
                      }
                      const c = getSectionCount(sec.id, sec.count, doneMap);
                      return (
                        <td key={col.id} className="py-3.5 px-4 text-sm text-right font-mono-num tabular-nums text-[var(--text)]">
                          {c.done} / {c.total}
                        </td>
                      );
                    })}
                    <td className="py-3.5 px-4 text-sm text-right font-mono-num tabular-nums text-[var(--text-muted)]">
                      {chExtras.length > 0 ? `${chExtraDone} / ${chExtras.length}` : '—'}
                    </td>
                    <td className="py-3.5 px-5 text-sm text-right font-mono-num font-semibold tabular-nums">
                      <span className="text-[var(--text)]">
                        {prog.done} / {prog.total}
                      </span>
                      <span className="ml-2 text-xs text-[var(--tick-text)]">{prog.percentage}%</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
