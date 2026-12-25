import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Flame,
  Layers,
  MoveHorizontal,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SEED_DATA } from '../lib/localStore';
import { useNowTick } from '../components/ui/FlipCountdown';
import { PWAInstallButton } from '../components/ui/PWAInstallButton';
import {
  formatExamDateDisplay,
  getCountdownParts,
  getEarliestUpcomingExam,
  padTwo,
  toLocalDateKey,
} from '../utils/countdown';
import {
  computeActivityBuckets,
  computeStudyStreak,
  getSubjectProgress,
  mainCopyId,
} from '../utils/progress';

gsap.registerPlugin(ScrollTrigger);

const Home3D = lazy(() => import('../components/three/Home3D'));

const ACCENT_HEX: Record<string, string> = {
  blue: '#3B82F6',
  purple: '#8B5CF6',
  green: '#10B981',
  orange: '#F97316',
  pink: '#EC4899',
};

function ProgressRing({
  percentage,
  color,
  size = 84,
  stroke = 7,
  trackColor = 'rgba(255,255,255,0.12)',
  textClass = 'text-slate-100',
  subLabel,
}: {
  percentage: number;
  color: string;
  size?: number;
  stroke?: number;
  trackColor?: string;
  textClass?: string;
  subLabel?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={trackColor} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className={`font-mono-num font-bold tabular-nums leading-none ${size >= 140 ? 'text-4xl' : 'text-lg'} ${textClass}`}>
          {clamped}%
        </span>
        {subLabel && <span className="mt-1 text-[11px] opacity-70">{subLabel}</span>}
      </div>
    </div>
  );
}

/** Floating 3D-tilting countdown card (mouse/touch tilt, no globe in Hero) */
function TiltCountdownTile({
  label,
  value,
  sub,
  motionEnabled,
}: {
  label: string;
  value: string;
  sub: string;
  motionEnabled: boolean;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  const handleMove = (clientX: number, clientY: number) => {
    if (!motionEnabled || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const px = (clientX - rect.left) / rect.width - 0.5;
    const py = (clientY - rect.top) / rect.height - 0.5;
    cardRef.current.style.transform = `perspective(720px) rotateX(${(-py * 16).toFixed(2)}deg) rotateY(${(px * 16).toFixed(2)}deg) translateZ(14px)`;
  };

  const resetTilt = () => {
    if (!cardRef.current) return;
    cardRef.current.style.transform = '';
  };

  return (
    <div
      ref={cardRef}
      onPointerMove={(e) => handleMove(e.clientX, e.clientY)}
      onPointerLeave={resetTilt}
      onPointerCancel={resetTilt}
      className={`rounded-2xl p-4 sm:p-5 text-center transition-transform duration-200 ease-out will-change-transform select-none ${
        motionEnabled
          ? 'bg-[#0e1730]/85 border border-white/15 shadow-[0_18px_40px_rgba(2,6,23,0.6),inset_0_1px_0_rgba(255,255,255,0.14)]'
          : 'bg-[var(--surface)] border border-[var(--border)] shadow-sm'
      }`}
    >
      <p
        className={`font-mono-num text-3xl sm:text-5xl font-bold tracking-tight tabular-nums leading-none ${
          motionEnabled ? 'text-white' : 'text-[var(--text)]'
        }`}
      >
        {value}
      </p>
      <p
        className={`mt-2 text-xs font-semibold uppercase tracking-[0.14em] ${
          motionEnabled ? 'text-blue-300' : 'text-[var(--accent)]'
        }`}
      >
        {label}
      </p>
      <p className={`mt-0.5 text-[11px] truncate ${motionEnabled ? 'text-slate-400' : 'text-[var(--text-muted)]'}`}>
        {sub}
      </p>
    </div>
  );
}

export function HomePage() {
  const { data } = useApp();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const now = useNowTick();
  const motionEnabled = Boolean(data.profile.motion);

  const [carouselIdx, setCarouselIdx] = useState(0);
  const [activeExamIdx, setActiveExamIdx] = useState(0);

  const firstPaperIso = data.profile.examDates.tamil || SEED_DATA.firstPaperDate;
  const nextExam = getEarliestUpcomingExam(SEED_DATA.subjects, data.profile.examDates, now);
  const parts = getCountdownParts(nextExam?.iso ?? firstPaperIso, now);
  const activity = computeActivityBuckets(data.ticks);
  const streak = computeStudyStreak(activity.byDate, data.sessions);
  const todayKey = toLocalDateKey();
  const todaysPlans = data.plans.filter((p) => p.date === todayKey);

  const subjectSummaries = useMemo(
    () =>
      SEED_DATA.subjects
        .filter((s) => !s.comingSoon)
        .map((s) => ({
          subject: s,
          ...getSubjectProgress(s, data.extras, data.ticks[mainCopyId(s.id)]),
        })),
    [data.extras, data.ticks]
  );

  const overallDone = subjectSummaries.reduce((a, b) => a + b.done, 0);
  const overallTotal = subjectSummaries.reduce((a, b) => a + b.total, 0);
  const overallPct = overallTotal > 0 ? Math.round((overallDone / overallTotal) * 100) : 0;

  const sortedExams = useMemo(() => {
    return [...SEED_DATA.subjects]
      .map((s) => ({
        subject: s,
        iso: data.profile.examDates[s.id] || s.defaultExamDate,
      }))
      .sort((a, b) => new Date(a.iso).getTime() - new Date(b.iso).getTime());
  }, [data.profile.examDates]);

  const accentHex = ACCENT_HEX[data.profile.accent] ?? '#3B82F6';

  // Surface token helpers (zero backdrop-filter over active WebGL canvas for silky performance)
  const glassCard = motionEnabled
    ? 'bg-[#0b1328]/82 border border-white/14 shadow-[0_20px_50px_rgba(2,6,23,0.55),inset_0_1px_0_rgba(255,255,255,0.1)] text-slate-100'
    : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]';
  const mutedText = motionEnabled ? 'text-slate-300' : 'text-[var(--text-muted)]';
  const headingText = motionEnabled ? 'text-white' : 'text-[var(--text)]';

  // GSAP ScrollTrigger depth fly-ins & exam timeline highlight
  useEffect(() => {
    if (!motionEnabled || !rootRef.current) return;

    const ctx = gsap.context(() => {
      // Hero entrance (no globe here)
      gsap.from('.hero-float-item', {
        y: 26,
        opacity: 0,
        duration: 0.7,
        stagger: 0.08,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });

      // Today's plan glass cards fly in from depth
      gsap.from('.plan-depth-card', {
        y: 44,
        scale: 0.92,
        opacity: 0,
        duration: 0.7,
        stagger: 0.09,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '#home-plan-section',
          start: 'top 80%',
          once: true,
        },
      });

      // Exam timetable items light up as each reaches viewport middle
      const examNodes = gsap.utils.toArray<HTMLElement>('.exam-timeline-node');
      examNodes.forEach((node, idx) => {
        ScrollTrigger.create({
          trigger: node,
          start: 'top 62%',
          end: 'bottom 38%',
          onEnter: () => setActiveExamIdx(idx),
          onEnterBack: () => setActiveExamIdx(idx),
        });
      });
    }, rootRef);

    return () => ctx.revert();
  }, [motionEnabled]);

  const totalSubjects = SEED_DATA.subjects.length;
  const shiftCarousel = (delta: number) => {
    setCarouselIdx((prev) => (prev + delta + totalSubjects) % totalSubjects);
  };

  return (
    <div ref={rootRef} className="relative" data-home-motion={motionEnabled ? 'on' : 'off'}>
      {/* Fixed full-viewport 3D background (only when 3D and motion is ON) */}
      {motionEnabled && (
        <Suspense
          fallback={
            <div
              className="fixed inset-x-0 bottom-0 top-14 lg:top-0 lg:left-[248px] xl:right-[280px] z-0 bg-[#060b18] flex items-center justify-center pointer-events-none"
              aria-hidden="true"
            >
              <div className="w-12 h-12 rounded-full border-2 border-blue-400/25 border-t-blue-400 animate-spin" />
            </div>
          }
        >
          <Home3D
            ticked={overallDone}
            total={overallTotal}
            motionEnabled={motionEnabled}
            accentHex={accentHex}
          />
        </Suspense>
      )}

      {/* Scrollable HTML Story over 3D Universe */}
      <div className={`relative z-10 ${motionEnabled ? 'space-y-24 sm:space-y-32' : 'space-y-10'}`}>
        {/* ============ 1. HERO: Floating 3D Countdown Cards (NO GLOBE) ============ */}
        <section className={`s3d ${motionEnabled ? 'min-h-[78vh] flex items-center' : ''}`}>
          <div className="w-full space-y-7 py-4 sm:py-6">
            <div className="hero-float-item max-w-2xl">
              <p className={`text-sm font-medium ${mutedText}`}>
                Welcome back, {data.profile.name} · Class {data.profile.className}-{data.profile.section}
              </p>
              <h1
                className={`mt-2.5 text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-balance leading-[1.08] ${headingText}`}
              >
                2027 Board Exam Countdown
              </h1>
              <p className={`mt-3 text-[15px] sm:text-base max-w-xl leading-relaxed ${mutedText}`}>
                {nextExam
                  ? `Next paper: ${nextExam.subject.name} on ${formatExamDateDisplay(nextExam.iso)}. Keep every chapter moving one question at a time.`
                  : 'First paper begins on 3 March 2027 at 10:00 AM IST. Keep every chapter moving one question at a time.'}
              </p>
            </div>

            {/* Four interactive floating 3D-tilting countdown tiles */}
            <div className="hero-float-item grid grid-cols-2 sm:grid-cols-4 gap-3.5 sm:gap-5 max-w-3xl">
              <TiltCountdownTile
                label="Days"
                value={String(parts.days)}
                sub="Until exam day"
                motionEnabled={motionEnabled}
              />
              <TiltCountdownTile
                label="Hours"
                value={padTwo(parts.hours)}
                sub="IST clock"
                motionEnabled={motionEnabled}
              />
              <TiltCountdownTile
                label="Minutes"
                value={padTwo(parts.minutes)}
                sub="Live tick"
                motionEnabled={motionEnabled}
              />
              <TiltCountdownTile
                label="Seconds"
                value={padTwo(parts.seconds)}
                sub="Every second counts"
                motionEnabled={motionEnabled}
              />
            </div>

            {/* Hero Actions */}
            <div className="hero-float-item flex flex-wrap items-center gap-3">
              <Link
                to="/subjects"
                className="min-h-[46px] inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shadow-lg"
              >
                <BookOpen className="w-4 h-4" />
                Open Subjects
              </Link>
              <Link
                to="/planner"
                className={`min-h-[46px] inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  motionEnabled
                    ? 'bg-white/10 border border-white/20 text-white hover:bg-white/16'
                    : 'border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--text)] hover:bg-[var(--bg)]'
                }`}
              >
                <CalendarDays className="w-4 h-4" />
                Today&apos;s Plan
              </Link>
              <div className="xl:hidden">
                <PWAInstallButton />
              </div>
            </div>

            {/* Key Quick Metrics */}
            <div className="hero-float-item grid grid-cols-2 lg:grid-cols-4 gap-3.5 max-w-4xl pt-2">
              <div className={`rounded-2xl p-4 sm:p-5 ${glassCard}`}>
                <p className={`text-xs font-medium ${mutedText}`}>Finished Questions</p>
                <p className={`mt-1.5 font-mono-num text-2xl font-bold tabular-nums ${headingText}`}>
                  {overallDone}
                  <span className={`text-sm font-normal ${mutedText}`}> / {overallTotal}</span>
                </p>
                <p className={`mt-0.5 text-xs tabular-nums ${motionEnabled ? 'text-teal-300' : 'text-[var(--tick-text)]'}`}>
                  {overallPct}% overall
                </p>
              </div>
              <div className={`rounded-2xl p-4 sm:p-5 ${glassCard}`}>
                <p className={`text-xs font-medium ${mutedText}`}>Current Streak</p>
                <p className={`mt-1.5 font-mono-num text-2xl font-bold tabular-nums flex items-center gap-2 ${headingText}`}>
                  <Flame className="w-5 h-5 text-orange-400 shrink-0" />
                  {streak} <span className={`text-sm font-normal ${mutedText}`}>days</span>
                </p>
                <p className={`mt-0.5 text-xs ${mutedText}`}>Today: {activity.today} ticked</p>
              </div>
              <div className={`rounded-2xl p-4 sm:p-5 ${glassCard}`}>
                <p className={`text-xs font-medium ${mutedText}`}>Today&apos;s Plans</p>
                <p className={`mt-1.5 font-mono-num text-2xl font-bold tabular-nums ${headingText}`}>
                  {todaysPlans.length}
                </p>
                <p className={`mt-0.5 text-xs ${mutedText}`}>
                  {todaysPlans.reduce((n, p) => n + p.items.filter((i) => !i.done).length, 0)} remaining
                </p>
              </div>
              <div className={`rounded-2xl p-4 sm:p-5 ${glassCard}`}>
                <p className={`text-xs font-medium ${mutedText}`}>Revision Copies</p>
                <p className={`mt-1.5 font-mono-num text-2xl font-bold tabular-nums flex items-center gap-2 ${headingText}`}>
                  <Layers className={`w-5 h-5 shrink-0 ${motionEnabled ? 'text-blue-400' : 'text-[var(--accent)]'}`} />
                  {data.copies.length}
                </p>
                <p className={`mt-0.5 text-xs ${mutedText}`}>Custom chapter sets</p>
              </div>
            </div>
          </div>
        </section>

        {/* ============ 2. TODAY'S PLAN: Glass Cards Flying in from Depth ============ */}
        <section id="home-plan-section" className="s3d">
          <div className="space-y-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className={`text-xs font-semibold uppercase tracking-[0.16em] ${motionEnabled ? 'text-blue-300' : 'text-[var(--accent)]'}`}>
                  Daily Focus
                </p>
                <h2 className={`mt-1 text-2xl sm:text-3xl font-bold tracking-tight ${headingText}`}>
                  Today&apos;s Plan
                </h2>
              </div>
              <Link
                to="/planner"
                className={`inline-flex items-center gap-1.5 text-sm font-semibold hover:underline whitespace-nowrap ${
                  motionEnabled ? 'text-blue-300' : 'text-[var(--accent)]'
                }`}
              >
                Open planner
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            {todaysPlans.length === 0 ? (
              <div className={`plan-depth-card rounded-2xl p-8 sm:p-10 text-center ${glassCard}`}>
                <CalendarDays className={`w-10 h-10 mx-auto ${motionEnabled ? 'text-blue-300/80' : 'text-[var(--accent)]'}`} />
                <p className={`mt-3 text-base font-medium ${headingText}`}>No study plan added for today yet.</p>
                <p className={`mt-1 text-sm ${mutedText}`}>
                  Map out a few chapters and time blocks so your day has clear momentum.
                </p>
                <Link
                  to="/planner"
                  className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] transition-colors"
                >
                  Plan today
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {todaysPlans.map((plan) => {
                  const doneCount = plan.items.filter((i) => i.done).length;
                  const pct = plan.items.length > 0 ? Math.round((doneCount / plan.items.length) * 100) : 0;
                  return (
                    <Link
                      key={plan.id}
                      to="/planner"
                      className={`plan-depth-card block rounded-2xl p-5 sm:p-6 transition-transform duration-200 hover:-translate-y-1 ${glassCard}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h3 className={`font-semibold text-lg leading-snug ${headingText}`}>{plan.title}</h3>
                        <span className={`font-mono-num text-xs font-semibold tabular-nums whitespace-nowrap ${motionEnabled ? 'text-teal-300' : 'text-[var(--tick-text)]'}`}>
                          {doneCount}/{plan.items.length}
                        </span>
                      </div>
                      {(plan.start || plan.end) && (
                        <p className={`mt-1.5 text-xs font-mono-num ${mutedText}`}>
                          {plan.start || '--:--'} – {plan.end || '--:--'}
                        </p>
                      )}
                      {plan.description && (
                        <p className={`mt-2.5 text-sm line-clamp-2 ${mutedText}`}>{plan.description}</p>
                      )}
                      <div className={`mt-4 h-1.5 w-full rounded-full overflow-hidden ${motionEnabled ? 'bg-white/10' : 'bg-[var(--surface-elevated)]'}`}>
                        <div
                          className="h-full rounded-full bg-teal-400 transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* ============ 3. SUBJECTS: Curved 3D Glass Carousel with Progress Rings ============ */}
        <section className="s3d">
          <div className="space-y-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className={`text-xs font-semibold uppercase tracking-[0.16em] ${motionEnabled ? 'text-teal-300' : 'text-[var(--accent)]'}`}>
                  Syllabus Orbit
                </p>
                <h2 className={`mt-1 text-2xl sm:text-3xl font-bold tracking-tight ${headingText}`}>
                  Six Subjects
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {motionEnabled && (
                  <>
                    <button
                      type="button"
                      onClick={() => shiftCarousel(-1)}
                      aria-label="Previous subject"
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-white/10 border border-white/15 text-white hover:bg-white/20 transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => shiftCarousel(1)}
                      aria-label="Next subject"
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-white/10 border border-white/15 text-white hover:bg-white/20 transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}
                <Link
                  to="/dashboard"
                  className={`ml-1 text-sm font-semibold hover:underline whitespace-nowrap ${
                    motionEnabled ? 'text-blue-300' : 'text-[var(--accent)]'
                  }`}
                >
                  View tables
                </Link>
              </div>
            </div>

            {motionEnabled ? (
              <div className="relative" style={{ perspective: '1200px' }}>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 py-2">
                  {SEED_DATA.subjects.map((sub, idx) => {
                    const summary = subjectSummaries.find((s) => s.subject.id === sub.id);
                    const pct = sub.comingSoon ? 0 : summary?.percentage ?? 0;
                    // Subtle curved 3D arc angle across the carousel
                    const rel = (idx - carouselIdx + totalSubjects) % totalSubjects;
                    const centered = rel > totalSubjects / 2 ? rel - totalSubjects : rel;
                    const isFocus = idx === carouselIdx;
                    const rotY = Math.max(-14, Math.min(14, centered * 6));
                    const arcZ = isFocus ? 18 : -Math.abs(centered) * 14;

                    return (
                      <Link
                        key={sub.id}
                        to={sub.comingSoon ? '/subjects' : `/subjects/${sub.id}`}
                        onMouseEnter={() => setCarouselIdx(idx)}
                        style={{
                          transform: `rotateY(${rotY}deg) translateZ(${arcZ}px)`,
                          transformStyle: 'preserve-3d',
                          borderColor: isFocus ? `${sub.color}99` : undefined,
                        }}
                        className={`group rounded-2xl p-5 sm:p-6 transition-all duration-300 will-change-transform flex items-center gap-4 ${glassCard}`}
                      >
                        <ProgressRing
                          percentage={pct}
                          color={sub.comingSoon ? '#64748b' : sub.color}
                          size={78}
                          stroke={7}
                          trackColor="rgba(255,255,255,0.1)"
                          textClass="text-white"
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="text-[15px] font-bold text-white leading-snug">{sub.name}</h3>
                          {sub.nativeName && (
                            <p className="text-xs font-tamil text-slate-300 truncate">{sub.nativeName}</p>
                          )}
                          <p className="mt-2 font-mono-num text-xs text-slate-300 tabular-nums">
                            {sub.comingSoon ? 'Coming soon' : `${summary?.done ?? 0} of ${summary?.total ?? 0}`}
                          </p>
                          <div className="mt-2 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{ width: `${pct}%`, backgroundColor: sub.color }}
                            />
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {SEED_DATA.subjects.map((sub) => {
                  const summary = subjectSummaries.find((s) => s.subject.id === sub.id);
                  const pct = sub.comingSoon ? 0 : summary?.percentage ?? 0;
                  return (
                    <Link
                      key={sub.id}
                      to={sub.comingSoon ? '/subjects' : `/subjects/${sub.id}`}
                      className={`rounded-2xl p-5 flex items-center gap-4 hover:border-[var(--accent)] transition-colors ${glassCard}`}
                    >
                      <ProgressRing
                        percentage={pct}
                        color={sub.comingSoon ? '#94a3b8' : sub.color}
                        size={72}
                        stroke={6}
                        trackColor="var(--surface-elevated)"
                        textClass="text-[var(--text)]"
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-base font-semibold text-[var(--text)] truncate">{sub.name}</h3>
                        {sub.nativeName && (
                          <p className="text-xs font-tamil text-[var(--text-muted)] truncate">{sub.nativeName}</p>
                        )}
                        <p className="mt-1.5 font-mono-num text-xs text-[var(--text-muted)] tabular-nums">
                          {sub.comingSoon ? 'Coming soon' : `${summary?.done ?? 0} / ${summary?.total ?? 0}`}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* ============ 4. EXAM TIMETABLE: Glowing 3D Timeline ============ */}
        <section className="s3d">
          <div className="space-y-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className={`text-xs font-semibold uppercase tracking-[0.16em] ${motionEnabled ? 'text-amber-300' : 'text-[var(--accent)]'}`}>
                  Public Exams 2027
                </p>
                <h2 className={`mt-1 text-2xl sm:text-3xl font-bold tracking-tight ${headingText}`}>
                  Exam Timetable
                </h2>
              </div>
              <Link
                to="/timetable"
                className={`inline-flex items-center gap-1.5 text-sm font-semibold hover:underline whitespace-nowrap ${
                  motionEnabled ? 'text-blue-300' : 'text-[var(--accent)]'
                }`}
              >
                <CalendarClock className="w-4 h-4" />
                Edit dates
              </Link>
            </div>

            <div className="relative pl-8 sm:pl-10 space-y-4">
              {/* Glowing central track */}
              <div
                aria-hidden="true"
                className={`absolute left-[11px] sm:left-[15px] top-3 bottom-3 w-[2px] ${
                  motionEnabled
                    ? 'bg-gradient-to-b from-blue-400/20 via-cyan-300/80 to-teal-300/20 shadow-[0_0_12px_rgba(56,189,248,0.65)]'
                    : 'bg-[var(--border-strong)]'
                }`}
              />

              {sortedExams.map(({ subject, iso }, idx) => {
                const ep = getCountdownParts(iso, now);
                const isLit = motionEnabled && idx === activeExamIdx;

                return (
                  <div
                    key={subject.id}
                    className={`exam-timeline-node relative rounded-2xl p-4 sm:p-5 transition-all duration-300 ${glassCard} ${
                      isLit
                        ? 'scale-[1.015] border-cyan-300/60 shadow-[0_0_32px_rgba(56,189,248,0.28),0_18px_40px_rgba(2,6,23,0.65)]'
                        : ''
                    }`}
                  >
                    {/* Node dot on timeline spine */}
                    <span
                      aria-hidden="true"
                      className="absolute -left-[27px] sm:-left-[31px] top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 transition-all duration-300"
                      style={{
                        backgroundColor: isLit ? subject.color : motionEnabled ? '#0b1328' : 'var(--surface)',
                        borderColor: subject.color,
                        boxShadow: isLit ? `0 0 16px ${subject.color}` : 'none',
                      }}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2.5">
                          <span className={`text-base sm:text-lg font-bold ${headingText}`}>
                            {subject.name}
                          </span>
                          {subject.nativeName && (
                            <span className={`text-xs font-tamil ${mutedText}`}>{subject.nativeName}</span>
                          )}
                        </div>
                        <p className={`mt-0.5 text-sm ${mutedText}`}>{formatExamDateDisplay(iso)}</p>
                      </div>
                      <div className="text-right">
                        <p
                          className={`font-mono-num text-lg sm:text-xl font-bold tabular-nums ${
                            isLit ? 'text-cyan-300' : headingText
                          }`}
                        >
                          {ep.isPast ? 'Completed' : `${ep.days}d ${padTwo(ep.hours)}h`}
                        </p>
                        <p className={`text-[11px] ${mutedText}`}>
                          {ep.isPast ? 'Finished paper' : 'remaining'}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ============ 5. FINALE: Rising 3D Cutaway Earth & Syllabus Completion ============ */}
        <section
          className={`s3d ${
            motionEnabled ? 'min-h-[82vh] flex flex-col justify-between py-10 sm:py-14' : 'py-4'
          }`}
          data-testid="home-finale-section"
        >
          <div className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div>
                <p
                  className={`text-xs font-semibold uppercase tracking-[0.16em] ${
                    overallPct >= 100
                      ? 'text-teal-300'
                      : motionEnabled
                        ? 'text-blue-300'
                        : 'text-[var(--accent)]'
                  }`}
                >
                  {overallPct >= 100 ? 'Complete Planet Unlocked' : 'Syllabus Cutaway'}
                </p>
                <h2 className={`mt-1 text-3xl sm:text-4xl font-bold tracking-tight ${headingText}`}>
                  {overallPct}% complete: {overallDone} of {overallTotal}
                </h2>
                <p className={`mt-2 max-w-xl text-sm sm:text-base leading-relaxed ${mutedText}`}>
                  {overallPct >= 100
                    ? 'Every tracked question across your Main copies is ticked. Your planet is complete!'
                    : overallPct === 0
                      ? 'Tick your first questions to begin building Earth’s surface shell over its glowing core.'
                      : 'Each ticked question wraps more of Earth around its crust, mantle, outer core, and inner core.'}
                </p>
                {motionEnabled && (
                  <p className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-cyan-200/90 whitespace-nowrap">
                    <MoveHorizontal className="w-4 h-4 text-cyan-300" />
                    Drag horizontally to rotate Earth
                  </p>
                )}
              </div>
            </div>

            {/* Static fallback ring when 3D and motion is OFF */}
            {!motionEnabled && (
              <div className={`rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-6 ${glassCard}`}>
                <ProgressRing
                  percentage={overallPct}
                  color="var(--accent)"
                  size={156}
                  stroke={12}
                  trackColor="var(--surface-elevated)"
                  textClass="text-[var(--text)]"
                  subLabel="complete"
                />
                <div className="space-y-2 text-center sm:text-left">
                  <p className="text-lg font-semibold text-[var(--text)]">
                    {overallDone} of {overallTotal} questions completed
                  </p>
                  <p className="text-sm text-[var(--text-muted)] max-w-md">
                    3D Earth and motion effects are turned off. Enable &ldquo;3D and motion&rdquo; in Settings anytime to explore the interactive cutaway globe.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Per-subject breakdown pinned neatly along bottom of Finale (keeps center viewport wide open for Earth!) */}
          <div className={`${motionEnabled ? 'mt-[380px] sm:mt-64' : 'mt-6'} grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3`}>
            {subjectSummaries.map(({ subject, done, total, percentage }) => (
              <Link
                key={subject.id}
                to={`/subjects/${subject.id}`}
                className={`rounded-2xl p-4 transition-transform duration-200 hover:-translate-y-0.5 ${glassCard}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[13px] font-semibold leading-tight ${headingText}`}>{subject.name}</span>
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: subject.color }} />
                </div>
                <p
                  className="mt-1.5 font-mono-num text-xl font-bold tabular-nums"
                  style={{ color: subject.color }}
                >
                  {percentage}%
                </p>
                <p className={`text-[11px] font-mono-num tabular-nums ${mutedText}`}>
                  {done} of {total}
                </p>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
