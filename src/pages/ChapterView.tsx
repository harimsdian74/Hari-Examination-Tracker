import { useMemo, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SEED_DATA } from '../lib/localStore';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { getChapterProgress, getSectionCount, mainCopyId, makeExtraKey, makeQuestionKey } from '../utils/progress';

export function ChapterView() {
  const { subjectId, chapterId } = useParams<{ subjectId: string; chapterId: string }>();
  const [searchParams] = useSearchParams();
  const { data, toggleQuestionTick, addExtraQuestion, deleteExtraQuestion } = useApp();

  const subject = SEED_DATA.subjects.find((s) => s.id === subjectId);
  const chapter = subject?.chapters.find((c) => c.id === chapterId);
  const copyParam = searchParams.get('copy');
  const activeCopy = copyParam ? data.copies.find((c) => c.id === copyParam && c.subject === subject?.id) : undefined;
  const activeCopyId = activeCopy ? activeCopy.id : subject ? mainCopyId(subject.id) : '';

  // Extra question form (numbered subjects)
  const [extraName, setExtraName] = useState('');

  // Builder form (Tamil / English: Section > Title > Question)
  const [builderSection, setBuilderSection] = useState('');
  const [builderTitle, setBuilderTitle] = useState('');
  const [builderQuestion, setBuilderQuestion] = useState('');

  // Delete confirmation
  const [pendingDeleteExtraId, setPendingDeleteExtraId] = useState<string | null>(null);

  const chapterExtras = useMemo(
    () =>
      data.extras.filter(
        (e) => e.subject === subject?.id && e.chapterId === chapter?.id
      ),
    [data.extras, subject?.id, chapter?.id]
  );

  // Group Tamil/English entries by section > title
  const groupedBuilder = useMemo(() => {
    const map = new Map<string, Map<string, typeof chapterExtras>>();
    for (const item of chapterExtras) {
      const sec = item.section || 'General';
      const ttl = item.title || 'Questions';
      if (!map.has(sec)) map.set(sec, new Map());
      const tMap = map.get(sec)!;
      if (!tMap.has(ttl)) tMap.set(ttl, []);
      tMap.get(ttl)!.push(item);
    }
    return Array.from(map.entries());
  }, [chapterExtras]);

  if (!subject || !chapter) {
    return (
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
        <p className="text-[var(--text-muted)]">Chapter not found.</p>
        <Link to="/subjects" className="mt-4 inline-block text-sm font-semibold text-[var(--accent)] hover:underline">
          Back to Subjects
        </Link>
      </div>
    );
  }

  const chapterTicks = data.ticks[activeCopyId]?.[chapter.id];
  const doneMap = chapterTicks?.done ?? {};
  const progress = getChapterProgress(chapter, chapterExtras, chapterTicks);

  const handleAddSimpleExtra = async (e: FormEvent) => {
    e.preventDefault();
    if (!extraName.trim()) return;
    await addExtraQuestion({
      subject: subject.id,
      chapterId: chapter.id,
      name: extraName,
    });
    setExtraName('');
  };

  const handleAddBuilderQuestion = async (e: FormEvent) => {
    e.preventDefault();
    if (!builderQuestion.trim()) return;
    await addExtraQuestion({
      subject: subject.id,
      chapterId: chapter.id,
      section: builderSection.trim() || chapter.title,
      title: builderTitle.trim() || 'Questions',
      name: builderQuestion,
    });
    setBuilderQuestion('');
  };

  const backLink = activeCopy
    ? `/subjects/${subject.id}?copy=${encodeURIComponent(activeCopy.id)}`
    : `/subjects/${subject.id}`;

  return (
    <div className="space-y-8">
      <div>
        <Link
          to={backLink}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)] mb-3"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to {subject.name}
          {activeCopy ? ` (${activeCopy.name})` : ''}
        </Link>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className={`text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)] ${subject.id === 'tamil' ? 'font-tamil' : ''}`}>
              {subject.mode === 'numbered' ? `Chapter ${chapter.number}: ${chapter.title}` : chapter.title}
            </h1>
            <p className="mt-1 text-sm text-[var(--text-muted)] tabular-nums">
              {progress.done} / {progress.total} finished · {progress.percentage}%
              {activeCopy ? ` · Copy: ${activeCopy.name}` : ' · Main progress'}
            </p>
          </div>
          <div className="w-full sm:w-52 h-2.5 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${progress.percentage}%`, backgroundColor: 'var(--tick)' }}
            />
          </div>
        </div>
      </div>

      {/* Book-back Question Number Grids (8 per row desktop, 5 per row phone) */}
      {subject.mode === 'numbered' &&
        chapter.sections.map((sec) => {
          const counts = getSectionCount(sec.id, sec.count, doneMap);
          return (
            <section key={sec.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3 mb-4">
                <h2 className="text-base sm:text-lg font-semibold text-[var(--text)]">{sec.label}</h2>
                <span className="font-mono-num text-sm font-medium text-[var(--text-muted)] tabular-nums">
                  {counts.done} / {counts.total}
                </span>
              </div>
              <div className="grid grid-cols-5 sm:grid-cols-8 gap-2.5">
                {Array.from({ length: sec.count }, (_, idx) => {
                  const num = idx + 1;
                  const qKey = makeQuestionKey(sec.id, num);
                  const isDone = Boolean(doneMap[qKey]);
                  return (
                    <button
                      key={qKey}
                      type="button"
                      aria-pressed={isDone}
                      aria-label={`${sec.label} question ${num}${isDone ? ' finished' : ''}`}
                      onClick={() => void toggleQuestionTick(activeCopyId, subject.id, chapter.id, qKey)}
                      className={`min-h-[46px] rounded-xl border font-mono-num text-sm font-semibold tabular-nums flex items-center justify-center gap-1 transition-all duration-150 select-none ${
                        isDone
                          ? 'bg-[#14B8A6] border-[#14B8A6] text-[#052e2b] shadow-sm'
                          : 'bg-[var(--surface-elevated)] border-[var(--border-strong)] text-[var(--text)] hover:border-[#14B8A6]'
                      }`}
                    >
                      <span>{num}</span>
                      {isDone && <Check className="w-4 h-4 stroke-[2.5] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}

      {/* Tamil / English Hierarchical Builder */}
      {subject.mode === 'builder' && (
        <section className="space-y-6">
          <form
            onSubmit={handleAddBuilderQuestion}
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 space-y-4"
          >
            <div>
              <h2 className="text-lg font-semibold text-[var(--text)]">Add Question</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Build your own structure: Section &gt; Title &gt; Question (e.g.,{' '}
                <span className="font-tamil">இயல் 1 &gt; சிறுவினா &gt; Question name</span>).
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="bld-section" className="block text-sm font-medium mb-1">
                  Section
                </label>
                <input
                  id="bld-section"
                  value={builderSection}
                  onChange={(e) => setBuilderSection(e.target.value)}
                  placeholder={subject.id === 'tamil' ? 'இயல் 1' : 'Prose'}
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px] font-tamil"
                />
              </div>
              <div>
                <label htmlFor="bld-title" className="block text-sm font-medium mb-1">
                  Title / Type
                </label>
                <input
                  id="bld-title"
                  value={builderTitle}
                  onChange={(e) => setBuilderTitle(e.target.value)}
                  placeholder={subject.id === 'tamil' ? 'சிறுவினா' : 'Short Answer'}
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px] font-tamil"
                />
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                aria-label="Question name"
                value={builderQuestion}
                onChange={(e) => setBuilderQuestion(e.target.value)}
                placeholder={subject.id === 'tamil' ? 'வினா பெயரை உள்ளிடவும்...' : 'Enter question name...'}
                required
                className="flex-1 min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px] font-tamil"
              />
              <button
                type="submit"
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            </div>
          </form>

          {groupedBuilder.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
              <p className="text-sm text-[var(--text-muted)]">
                No questions added in this chapter yet. Use the form above to add your first section, title, and question.
              </p>
            </div>
          ) : (
            groupedBuilder.map(([secName, titleMap]) => (
              <div key={secName} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 space-y-5">
                <h2 className="text-lg font-bold text-[var(--text)] font-tamil">{secName}</h2>
                {Array.from(titleMap.entries()).map(([titleName, items]) => {
                  const doneInGroup = items.filter((it) => Boolean(doneMap[makeExtraKey(it.id)])).length;
                  return (
                    <div key={titleName} className="space-y-2.5">
                      <div className="flex items-center justify-between text-sm">
                        <h3 className="font-semibold text-[var(--text-muted)] font-tamil">{titleName}</h3>
                        <span className="font-mono-num text-xs text-[var(--text-muted)] tabular-nums">
                          {doneInGroup} / {items.length}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {items.map((item) => {
                          const key = makeExtraKey(item.id);
                          const isDone = Boolean(doneMap[key]);
                          return (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-3"
                            >
                              <button
                                type="button"
                                aria-pressed={isDone}
                                onClick={() => void toggleQuestionTick(activeCopyId, subject.id, chapter.id, key)}
                                className="flex-1 flex items-center gap-3 text-left min-h-[36px]"
                              >
                                <span
                                  className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                                    isDone
                                      ? 'bg-[#14B8A6] border-[#14B8A6] text-[#052e2b]'
                                      : 'border-[var(--border-strong)] bg-[var(--bg)]'
                                  }`}
                                >
                                  {isDone && <Check className="w-4 h-4 stroke-[2.5]" />}
                                </span>
                                <span className={`text-[15px] font-tamil ${isDone ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text)]'}`}>
                                  {item.name}
                                </span>
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${item.name}`}
                                onClick={() => setPendingDeleteExtraId(item.id)}
                                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-[var(--bg)] transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </section>
      )}

      {/* Additional Questions (Private, for numbered subjects) */}
      {subject.mode === 'numbered' && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-[var(--text)]">Additional Questions</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Private extra questions — type only the name to track them as tick boxes.
              </p>
            </div>
            <span className="font-mono-num text-sm text-[var(--text-muted)] tabular-nums">
              {chapterExtras.filter((e) => Boolean(doneMap[makeExtraKey(e.id)])).length} / {chapterExtras.length}
            </span>
          </div>

          <form onSubmit={handleAddSimpleExtra} className="flex flex-col sm:flex-row gap-3">
            <input
              aria-label="Additional question name"
              value={extraName}
              onChange={(e) => setExtraName(e.target.value)}
              placeholder="e.g. Derive electric field on axial line"
              className="flex-1 min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
            />
            <button
              type="submit"
              disabled={!extraName.trim()}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Save
            </button>
          </form>

          {chapterExtras.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)] py-2">No additional questions added for this chapter yet.</p>
          ) : (
            <div className="space-y-2">
              {chapterExtras.map((extra) => {
                const key = makeExtraKey(extra.id);
                const isDone = Boolean(doneMap[key]);
                return (
                  <div
                    key={extra.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-3"
                  >
                    <button
                      type="button"
                      aria-pressed={isDone}
                      onClick={() => void toggleQuestionTick(activeCopyId, subject.id, chapter.id, key)}
                      className="flex-1 flex items-center gap-3 text-left min-h-[36px]"
                    >
                      <span
                        className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                          isDone
                            ? 'bg-[#14B8A6] border-[#14B8A6] text-[#052e2b]'
                            : 'border-[var(--border-strong)] bg-[var(--bg)]'
                        }`}
                      >
                        {isDone && <Check className="w-4 h-4 stroke-[2.5]" />}
                      </span>
                      <span className={`text-[15px] ${isDone ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text)]'}`}>
                        {extra.name}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${extra.name}`}
                      onClick={() => setPendingDeleteExtraId(extra.id)}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-[var(--bg)] transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <ConfirmModal
        open={Boolean(pendingDeleteExtraId)}
        title="Delete question?"
        message="Are you sure you want to remove this custom question? This cannot be undone."
        confirmLabel="Delete"
        danger
        onCancel={() => setPendingDeleteExtraId(null)}
        onConfirm={() => {
          if (pendingDeleteExtraId) void deleteExtraQuestion(pendingDeleteExtraId);
          setPendingDeleteExtraId(null);
        }}
      />
    </div>
  );
}
