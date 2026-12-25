import { useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Atom, BarChart3, BookA, Calculator, Code2, FlaskConical, Languages, Plus, ChevronRight, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SEED_DATA } from '../lib/localStore';
import type { SubjectId } from '../types';
import { getChapterProgress, getSubjectProgress, mainCopyId } from '../utils/progress';

function SubjectIcon({ id, color }: { id: SubjectId; color: string }) {
  const cls = 'w-6 h-6';
  switch (id) {
    case 'tamil':
      return <Languages className={cls} style={{ color }} />;
    case 'english':
      return <BookA className={cls} style={{ color }} />;
    case 'maths':
      return <Calculator className={cls} style={{ color }} />;
    case 'physics':
      return <Atom className={cls} style={{ color }} />;
    case 'chemistry':
      return <FlaskConical className={cls} style={{ color }} />;
    case 'cs':
      return <Code2 className={cls} style={{ color }} />;
  }
}

export function SubjectsPage() {
  const { subjectId } = useParams<{ subjectId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data, createSubjectCopy } = useApp();

  const [copyModalOpen, setCopyModalOpen] = useState(false);
  const [copyName, setCopyName] = useState('');
  const [copySubject, setCopySubject] = useState<SubjectId>('physics');
  const [selectAllChapters, setSelectAllChapters] = useState(true);
  const [selectedChapterIds, setSelectedChapterIds] = useState<string[]>([]);

  const activeSubject = subjectId ? SEED_DATA.subjects.find((s) => s.id === subjectId) : undefined;

  const openCopyModal = (defaultSub: SubjectId) => {
    setCopySubject(defaultSub);
    setCopyName('');
    setSelectAllChapters(true);
    const sub = SEED_DATA.subjects.find((s) => s.id === defaultSub);
    setSelectedChapterIds(sub ? sub.chapters.map((c) => c.id) : []);
    setCopyModalOpen(true);
  };

  const handleCreateCopy = async (e: FormEvent) => {
    e.preventDefault();
    const sub = SEED_DATA.subjects.find((s) => s.id === copySubject);
    if (!sub || sub.comingSoon || !copyName.trim()) return;
    const chapterIds = selectAllChapters ? sub.chapters.map((c) => c.id) : selectedChapterIds;
    if (chapterIds.length === 0) return;
    const created = await createSubjectCopy({ subject: copySubject, name: copyName, chapterIds });
    setCopyModalOpen(false);
    setSearchParams({ copy: created.id });
  };

  // All six subjects grid
  if (!activeSubject) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">Subjects</h1>
            <p className="mt-1 text-[15px] text-[var(--text-muted)]">
              Choose a subject to tick book-back questions, add private notes, or start a revision copy.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/analysis?tab=subjects"
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface-elevated)] transition-colors whitespace-nowrap"
            >
              <BarChart3 className="w-4 h-4 text-[var(--accent)]" />
              Subject analytics
            </Link>
            <button
              type="button"
              onClick={() => openCopyModal('physics')}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              New copy
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {SEED_DATA.subjects.map((sub) => {
            const progress = getSubjectProgress(sub, data.extras, data.ticks[mainCopyId(sub.id)]);
            const copyCount = data.copies.filter((c) => c.subject === sub.id).length;

            if (sub.comingSoon) {
              return (
                <div
                  key={sub.id}
                  className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 opacity-80 flex flex-col justify-between min-h-[190px]"
                >
                  <div>
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center"
                      style={{ backgroundColor: sub.softColor }}
                    >
                      <SubjectIcon id={sub.id} color={sub.color} />
                    </div>
                    <h2 className="mt-4 text-xl font-semibold text-[var(--text)]">{sub.name}</h2>
                    <p className="mt-1 text-sm text-[var(--text-muted)]">Coming soon</p>
                  </div>
                  <p className="mt-5 text-xs text-[var(--text-muted)]">
                    Exam date is tracked in your timetable.
                  </p>
                </div>
              );
            }

            return (
              <Link
                key={sub.id}
                to={`/subjects/${sub.id}`}
                className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 hover:border-[var(--border-strong)] hover:-translate-y-0.5 transition-all flex flex-col justify-between min-h-[190px]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center"
                      style={{ backgroundColor: sub.softColor }}
                    >
                      <SubjectIcon id={sub.id} color={sub.color} />
                    </div>
                    <ChevronRight className="w-5 h-5 text-[var(--text-muted)] group-hover:text-[var(--text)] transition-colors" />
                  </div>
                  <h2 className="mt-4 text-xl font-semibold text-[var(--text)]">
                    {sub.name}
                    {sub.nativeName ? <span className="ml-2 font-tamil text-base font-medium text-[var(--text-muted)]">{sub.nativeName}</span> : null}
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                    {sub.chapters.length} chapters
                    {copyCount > 0 ? ` · ${copyCount} ${copyCount === 1 ? 'copy' : 'copies'}` : ''}
                    {sub.mode === 'builder' ? ' · Custom builder' : ''}
                  </p>
                </div>

                <div className="mt-5">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-[var(--text-muted)] tabular-nums">
                      {progress.done} / {progress.total} finished
                    </span>
                    <span className="font-mono-num font-semibold text-[var(--text)] tabular-nums">
                      {progress.percentage}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${progress.percentage}%`, backgroundColor: sub.color }}
                    />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        {/* New Copy Modal */}
        {copyModalOpen && (
          <NewCopyModal
            subject={copySubject}
            setSubject={(s) => {
              setCopySubject(s);
              const found = SEED_DATA.subjects.find((x) => x.id === s);
              setSelectedChapterIds(found ? found.chapters.map((c) => c.id) : []);
            }}
            name={copyName}
            setName={setCopyName}
            selectAll={selectAllChapters}
            setSelectAll={setSelectAllChapters}
            selectedIds={selectedChapterIds}
            setSelectedIds={setSelectedChapterIds}
            onClose={() => setCopyModalOpen(false)}
            onSubmit={handleCreateCopy}
          />
        )}
      </div>
    );
  }

  // Specific subject view (tabs: Main, copies, +)
  const subjectCopies = data.copies.filter((c) => c.subject === activeSubject.id);
  const requestedCopy = searchParams.get('copy');
  const activeCopy = subjectCopies.find((c) => c.id === requestedCopy);
  const activeCopyId = activeCopy ? activeCopy.id : mainCopyId(activeSubject.id);
  const visibleChapters = activeCopy
    ? activeSubject.chapters.filter((ch) => activeCopy.chapterIds.includes(ch.id))
    : activeSubject.chapters;

  const subjectProg = getSubjectProgress(
    activeSubject,
    data.extras,
    data.ticks[activeCopyId],
    activeCopy?.chapterIds
  );

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/subjects"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)] mb-3"
        >
          <ArrowLeft className="w-4 h-4" />
          All Subjects
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">
              {activeSubject.name}
              {activeSubject.nativeName ? (
                <span className="ml-2.5 font-tamil text-xl font-medium text-[var(--text-muted)]">
                  {activeSubject.nativeName}
                </span>
              ) : null}
            </h1>
            <p className="mt-1 text-sm text-[var(--text-muted)] tabular-nums">
              {subjectProg.done} / {subjectProg.total} finished · {subjectProg.percentage}%
              {activeCopy ? ` · Copy: ${activeCopy.name}` : ' · Main progress'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <Link
              to={`/analysis?tab=subjects&subject=${activeSubject.id}`}
              className="min-h-[38px] inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-elevated)] transition-colors whitespace-nowrap"
            >
              <BarChart3 className="w-3.5 h-3.5 text-[var(--accent)]" />
              View analytics
            </Link>
            <div className="flex-1 sm:w-48 h-2.5 rounded-full bg-[var(--surface-elevated)] overflow-hidden min-w-[120px]">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${subjectProg.percentage}%`, backgroundColor: activeSubject.color }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Tabs: Main | Copies | + */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] pb-3">
        <button
          type="button"
          onClick={() => setSearchParams({})}
          className={`min-h-[40px] rounded-xl px-4 text-sm font-medium transition-colors whitespace-nowrap ${
            !activeCopy
              ? 'bg-[var(--accent)] text-white'
              : 'bg-[var(--surface-elevated)] text-[var(--text-muted)] hover:text-[var(--text)]'
          }`}
        >
          Main
        </button>
        {subjectCopies.map((copy) => (
          <button
            key={copy.id}
            type="button"
            onClick={() => setSearchParams({ copy: copy.id })}
            className={`min-h-[40px] rounded-xl px-4 text-sm font-medium transition-colors whitespace-nowrap ${
              activeCopy?.id === copy.id
                ? 'bg-[var(--accent)] text-white'
                : 'bg-[var(--surface-elevated)] text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            {copy.name}
          </button>
        ))}
        <button
          type="button"
          onClick={() => openCopyModal(activeSubject.id)}
          aria-label="Create new subject copy"
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-dashed border-[var(--border-strong)] px-3.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--accent)] transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          New copy
        </button>
      </div>

      {/* Chapter list */}
      <div className="space-y-3">
        {visibleChapters.map((ch) => {
          const chExtras = data.extras.filter(
            (e) => e.subject === activeSubject.id && e.chapterId === ch.id
          );
          const chProg = getChapterProgress(ch, chExtras, data.ticks[activeCopyId]?.[ch.id]);
          const linkTarget = activeCopy
            ? `/subjects/${activeSubject.id}/${ch.id}?copy=${encodeURIComponent(activeCopy.id)}`
            : `/subjects/${activeSubject.id}/${ch.id}`;

          return (
            <Link
              key={ch.id}
              to={linkTarget}
              className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-5 py-4 hover:border-[var(--border-strong)] transition-colors"
            >
              <div className="min-w-0">
                <p className={`text-[15px] font-semibold text-[var(--text)] ${activeSubject.id === 'tamil' ? 'font-tamil' : ''}`}>
                  {activeSubject.mode === 'numbered' ? `Chapter ${ch.number} · ${ch.title}` : ch.title}
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                  {chProg.done} / {chProg.total} finished
                  {chExtras.length > 0 ? ` · ${chExtras.length} added` : ''}
                </p>
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <div className="w-32 h-2 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${chProg.percentage}%`, backgroundColor: 'var(--tick)' }}
                  />
                </div>
                <span className="font-mono-num text-sm font-semibold w-11 text-right tabular-nums text-[var(--text)]">
                  {chProg.percentage}%
                </span>
                <ChevronRight className="w-5 h-5 text-[var(--text-muted)] group-hover:text-[var(--text)]" />
              </div>
            </Link>
          );
        })}
      </div>

      {copyModalOpen && (
        <NewCopyModal
          subject={copySubject}
          setSubject={(s) => {
            setCopySubject(s);
            const found = SEED_DATA.subjects.find((x) => x.id === s);
            setSelectedChapterIds(found ? found.chapters.map((c) => c.id) : []);
          }}
          name={copyName}
          setName={setCopyName}
          selectAll={selectAllChapters}
          setSelectAll={setSelectAllChapters}
          selectedIds={selectedChapterIds}
          setSelectedIds={setSelectedChapterIds}
          onClose={() => setCopyModalOpen(false)}
          onSubmit={handleCreateCopy}
        />
      )}
    </div>
  );
}

function NewCopyModal({
  subject,
  setSubject,
  name,
  setName,
  selectAll,
  setSelectAll,
  selectedIds,
  setSelectedIds,
  onClose,
  onSubmit,
}: {
  subject: SubjectId;
  setSubject: (s: SubjectId) => void;
  name: string;
  setName: (n: string) => void;
  selectAll: boolean;
  setSelectAll: (v: boolean) => void;
  selectedIds: string[];
  setSelectedIds: (ids: string[]) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => Promise<void>;
}) {
  const sub = SEED_DATA.subjects.find((s) => s.id === subject);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-copy-title"
      onClick={onClose}
    >
      <form
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border)]">
          <h2 id="new-copy-title" className="text-lg font-semibold text-[var(--text)]">
            Create Subject Copy
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-elevated)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div>
            <label htmlFor="copy-name" className="block text-sm font-medium mb-1.5">
              Copy name
            </label>
            <input
              id="copy-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Revision Pass 2, Half-Yearly"
              required
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
            />
          </div>

          <div>
            <label htmlFor="copy-subject" className="block text-sm font-medium mb-1.5">
              Subject
            </label>
            <select
              id="copy-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value as SubjectId)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
            >
              {SEED_DATA.subjects
                .filter((s) => !s.comingSoon)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <div className="flex items-center gap-3 mb-2">
              <button
                type="button"
                onClick={() => setSelectAll(true)}
                className={`min-h-[38px] rounded-lg px-3 text-sm font-medium ${
                  selectAll ? 'bg-[var(--accent)] text-white' : 'bg-[var(--surface-elevated)] text-[var(--text-muted)]'
                }`}
              >
                All chapters
              </button>
              <button
                type="button"
                onClick={() => setSelectAll(false)}
                className={`min-h-[38px] rounded-lg px-3 text-sm font-medium ${
                  !selectAll ? 'bg-[var(--accent)] text-white' : 'bg-[var(--surface-elevated)] text-[var(--text-muted)]'
                }`}
              >
                Choose chapters
              </button>
            </div>
            {!selectAll && sub && (
              <div className="max-h-56 overflow-y-auto space-y-1.5 rounded-xl border border-[var(--border)] p-3 bg-[var(--bg)]">
                {sub.chapters.map((ch) => {
                  const checked = selectedIds.includes(ch.id);
                  return (
                    <label
                      key={ch.id}
                      className="flex items-center gap-2.5 text-sm py-1.5 cursor-pointer text-[var(--text)]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedIds(
                            checked ? selectedIds.filter((x) => x !== ch.id) : [...selectedIds, ch.id]
                          )
                        }
                        className="w-4 h-4 accent-[var(--accent)]"
                      />
                      <span className="truncate">{ch.title}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Copies include all book-back and additional questions. Ticks start empty so you can track a fresh revision pass.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim() || (!selectAll && selectedIds.length === 0)}
            className="min-h-[44px] rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            Create copy
          </button>
        </div>
      </form>
    </div>
  );
}
