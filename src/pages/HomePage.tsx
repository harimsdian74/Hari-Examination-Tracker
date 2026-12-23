import { lazy, Suspense, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import { ArrowRight, BookOpen, CalendarDays, Flame, Layers } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SEED_DATA } from '../lib/localStore';
import { FlipCountdown } from '../components/ui/FlipCountdown';
import { PWAInstallButton } from '../components/ui/PWAInstallButton';
import { toLocalDateKey } from '../utils/countdown';
import {
  computeActivityBuckets,
  computeStudyStreak,
  getSubjectProgress,
  mainCopyId,
} from '../utils/progress';

const StudyGlobeCanvas = lazy(() => import('../components/three/StudyGlobeCanvas'));

const ACCENT_HEX: Record<string, string> = {
  blue: '#3B82F6',
  purple: '#8B5CF6',
  green: '#10B981',
  orange: '#F97316',
  pink: '#EC4899',
};

export function HomePage() {
  const { data } = useApp();
  const rootRef = useRef<HTMLDivElement | null>(null);

  const firstPaperIso = data.profile.examDates.tamil || SEED_DATA.firstPaperDate;
  const activity = computeActivityBuckets(data.ticks);
  const streak = computeStudyStreak(activity.byDate, data.sessions);
  const todayKey = toLocalDateKey();
  const todaysPlans = data.plans.filter((p) => p.date === todayKey);

  const subjectSummaries = SEED_DATA.subjects
    .filter((s) => !s.comingSoon)
    .map((s) => ({
      subject: s,
      ...getSubjectProgress(s, data.extras, data.ticks[mainCopyId(s.id)]),
    }));

  const overallDone = subjectSummaries.reduce((a, b) => a + b.done, 0);
  const overallTotal = subjectSummaries.reduce((a, b) => a + b.total, 0);
  const overallPct = overallTotal > 0 ? Math.round((overallDone / overallTotal) * 100) : 0;

  useEffect(() => {
    if (!data.profile.motion || !rootRef.current) return;
    const ctx = gsap.context(() => {
      gsap.from('.home-reveal', {
        y: 16,
        opacity: 0,
        duration: 0.45,
        stagger: 0.06,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
      });
    }, rootRef);
    return () => ctx.revert();
  }, [data.profile.motion]);

  return (
    <div ref={rootRef} className="space-y-8">
      {/* Hero Section with 3D Globe & Live Countdown */}
      <section className="home-reveal grid grid-cols-1 lg:grid-cols-12 gap-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 items-stretch overflow-hidden">
        <div className="lg:col-span-7 flex flex-col justify-between gap-6">
          <div>
            <p className="text-sm font-medium text-[var(--text-muted)]">
              Welcome back, {data.profile.name} · Class {data.profile.className}-{data.profile.section}
            </p>
            <h1 className="mt-2 text-3xl sm:text-4xl font-bold tracking-tight text-balance text-[var(--text)]">
              2027 Board Exam Countdown
            </h1>
            <p className="mt-2 text-[15px] text-[var(--text-muted)] max-w-xl leading-relaxed">
              First paper begins on 3 March 2027 at 10:00 AM IST. Keep every chapter moving one question at a time.
            </p>
          </div>

          <FlipCountdown targetIso={firstPaperIso} />

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/subjects"
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4" />
              Open Subjects
            </Link>
            <Link
              to="/planner"
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-5 py-2.5 text-sm font-medium text-[var(--text)] hover:bg-[var(--bg)] transition-colors whitespace-nowrap"
            >
              <CalendarDays className="w-4 h-4" />
              Today&apos;s Plan
            </Link>
            <div className="xl:hidden">
              <PWAInstallButton />
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 min-h-[240px] lg:min-h-[280px] flex items-center justify-center relative">
          {data.profile.motion ? (
            <Suspense
              fallback={
                <div className="w-44 h-44 rounded-full border border-[var(--border-strong)] bg-[var(--surface-elevated)]" />
              }
            >
              <StudyGlobeCanvas accentHex={ACCENT_HEX[data.profile.accent] ?? '#3B82F6'} />
            </Suspense>
          ) : (
            <div className="w-52 h-52 rounded-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] flex items-center justify-center">
              <div className="text-center">
                <p className="font-mono-num text-3xl font-bold text-[var(--accent)] tabular-nums">{overallPct}%</p>
                <p className="text-xs text-[var(--text-muted)] mt-1">Syllabus done</p>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Key Metrics Strip */}
      <section className="home-reveal grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Finished Questions</p>
          <p className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold tabular-nums text-[var(--text)]">
            {overallDone}
            <span className="text-base font-normal text-[var(--text-muted)]"> / {overallTotal}</span>
          </p>
          <p className="mt-1 text-xs text-[var(--tick-text)] tabular-nums">{overallPct}% overall</p>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Current Streak</p>
          <p className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold tabular-nums text-[var(--text)] flex items-center gap-2">
            <Flame className="w-6 h-6 text-orange-500 shrink-0" />
            {streak} <span className="text-base font-normal text-[var(--text-muted)]">days</span>
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">Today: {activity.today} ticked</p>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Today&apos;s Plans</p>
          <p className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold tabular-nums text-[var(--text)]">
            {todaysPlans.length}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {todaysPlans.reduce((n, p) => n + p.items.filter((i) => !i.done).length, 0)} items remaining
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">Revision Copies</p>
          <p className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold tabular-nums text-[var(--text)] flex items-center gap-2">
            <Layers className="w-5 h-5 text-[var(--accent)] shrink-0" />
            {data.copies.length}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">Custom chapter sets</p>
        </div>
      </section>

      {/* Two-column lower section: Today's Plan + Subject Progress */}
      <div className="home-reveal grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <h2 className="text-lg font-semibold text-[var(--text)]">Subject Progress</h2>
            <Link to="/dashboard" className="text-sm font-medium text-[var(--accent)] hover:underline whitespace-nowrap">
              View tables
            </Link>
          </div>
          <div className="space-y-4">
            {SEED_DATA.subjects.map((sub) => {
              const summary = subjectSummaries.find((s) => s.subject.id === sub.id);
              return (
                <Link
                  key={sub.id}
                  to={sub.comingSoon ? '/subjects' : `/subjects/${sub.id}`}
                  className="block rounded-xl p-3 -mx-3 hover:bg-[var(--surface-elevated)] transition-colors"
                >
                  <div className="flex items-center justify-between gap-3 text-sm mb-2">
                    <span className="font-medium text-[var(--text)]">
                      {sub.name}
                      {sub.nativeName ? <span className="ml-2 font-tamil text-[var(--text-muted)]">{sub.nativeName}</span> : null}
                    </span>
                    <span className="font-mono-num text-xs text-[var(--text-muted)] tabular-nums">
                      {sub.comingSoon ? 'Coming soon' : `${summary?.done ?? 0} / ${summary?.total ?? 0}`}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: sub.comingSoon ? '0%' : `${summary?.percentage ?? 0}%`,
                        backgroundColor: sub.color,
                      }}
                    />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <h2 className="text-lg font-semibold text-[var(--text)]">Today&apos;s Plan</h2>
            <Link to="/planner" className="text-sm font-medium text-[var(--accent)] hover:underline whitespace-nowrap">
              Open planner
            </Link>
          </div>

          {todaysPlans.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-[var(--text-muted)]">No study plan added for today yet.</p>
              <Link
                to="/planner"
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent-soft)] px-4 text-sm font-semibold text-[var(--accent)] hover:opacity-90 transition-opacity"
              >
                Plan today
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {todaysPlans.map((plan) => {
                const doneCount = plan.items.filter((i) => i.done).length;
                return (
                  <Link
                    key={plan.id}
                    to="/planner"
                    className="block rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-4 hover:border-[var(--accent)] transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-[15px] text-[var(--text)] truncate">{plan.title}</p>
                      <span className="font-mono-num text-xs text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                        {doneCount}/{plan.items.length}
                      </span>
                    </div>
                    {(plan.start || plan.end) && (
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        {plan.start || '--:--'} – {plan.end || '--:--'}
                      </p>
                    )}
                    {plan.description && (
                      <p className="mt-1.5 text-sm text-[var(--text-muted)] line-clamp-2">{plan.description}</p>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
