import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, ArrowRight, Award, BarChart3, Flame } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SubjectAnalyticsView } from '../components/analytics/SubjectAnalyticsView';
import { useApp } from '../context/AppContext';
import { SEED_DATA } from '../lib/localStore';
import type { SubjectId } from '../types';
import { toLocalDateKey } from '../utils/countdown';
import {
  computeActivityBuckets,
  computeBadges,
  computeStudyStreak,
  getSubjectProgress,
  mainCopyId,
} from '../utils/progress';

const VALID_SUBJECT_IDS = new Set<string>(SEED_DATA.subjects.map((s) => s.id));

export function AnalysisPage() {
  const { data } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const subjectParam = searchParams.get('subject');
  const tabParam = searchParams.get('tab');

  const activeTab: 'overview' | 'subjects' =
    tabParam === 'subjects' || (subjectParam && VALID_SUBJECT_IDS.has(subjectParam))
      ? 'subjects'
      : 'overview';

  const selectedSubject: 'all' | SubjectId =
    subjectParam && VALID_SUBJECT_IDS.has(subjectParam)
      ? (subjectParam as SubjectId)
      : 'all';

  const setActiveTab = (tab: 'overview' | 'subjects') => {
    if (tab === 'overview') {
      setSearchParams({});
    } else {
      const next: Record<string, string> = { tab: 'subjects' };
      if (selectedSubject !== 'all') next.subject = selectedSubject;
      setSearchParams(next);
    }
  };

  const setSelectedSubject = (id: 'all' | SubjectId) => {
    const next: Record<string, string> = { tab: 'subjects' };
    if (id !== 'all') next.subject = id;
    setSearchParams(next);
  };

  const activity = computeActivityBuckets(data.ticks);
  const streak = computeStudyStreak(activity.byDate, data.sessions);
  const totalFocusMinutes = data.sessions.reduce((sum, s) => sum + s.minutes, 0);

  const badges = computeBadges({
    totalTicks: activity.total,
    streak,
    totalFocusMinutes,
    copiesCount: data.copies.length,
    examsCount: data.exams.length,
  });

  const last7DaysData = useMemo(() => {
    const now = Date.now();
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(now - (6 - i) * 86400 * 1000);
      const key = toLocalDateKey(d.getTime());
      return {
        day: d.toLocaleDateString('en-IN', { weekday: 'short' }),
        questions: activity.byDate[key] ?? 0,
      };
    });
  }, [activity.byDate]);

  const subjectChartData = useMemo(
    () =>
      SEED_DATA.subjects
        .filter((s) => !s.comingSoon)
        .map((s) => {
          const prog = getSubjectProgress(s, data.extras, data.ticks[mainCopyId(s.id)]);
          return {
            name: s.shortName,
            done: prog.done,
            remaining: Math.max(0, prog.total - prog.done),
          };
        }),
    [data.extras, data.ticks]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">Analysis</h1>
          <p className="mt-1 text-[15px] text-[var(--text-muted)]">
            {activeTab === 'subjects'
              ? 'Detailed chapter and question-type progress charts for every Tamil Nadu State Board Class 12 subject.'
              : 'See questions completed today, yesterday, and earlier alongside your streak and badges.'}
          </p>
        </div>

        {/* View switcher */}
        <div
          className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 self-start sm:self-auto"
          role="tablist"
          aria-label="Analysis view mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'overview'}
            onClick={() => setActiveTab('overview')}
            className={`min-h-[38px] inline-flex items-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'overview'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Activity className="h-4 w-4" />
            Overview
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'subjects'}
            onClick={() => setActiveTab('subjects')}
            className={`min-h-[38px] inline-flex items-center gap-2 rounded-lg px-3.5 text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'subjects'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            Subject Analytics
          </button>
        </div>
      </div>

      {activeTab === 'subjects' ? (
        <SubjectAnalyticsView
          selectedSubjectId={selectedSubject}
          onSelectSubject={setSelectedSubject}
        />
      ) : (
        <>
          {/* Buckets & Streak */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="text-xs font-medium text-[var(--text-muted)]">Today</p>
              <p className="mt-2 font-mono-num text-3xl font-bold tabular-nums text-[var(--tick-text)]">
                {activity.today}
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">questions ticked</p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="text-xs font-medium text-[var(--text-muted)]">Yesterday</p>
              <p className="mt-2 font-mono-num text-3xl font-bold tabular-nums text-[var(--text)]">
                {activity.yesterday}
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">questions ticked</p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="text-xs font-medium text-[var(--text-muted)]">Earlier</p>
              <p className="mt-2 font-mono-num text-3xl font-bold tabular-nums text-[var(--text)]">
                {activity.earlier}
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">previous days</p>
            </div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <p className="text-xs font-medium text-[var(--text-muted)]">Streak</p>
              <p className="mt-2 font-mono-num text-3xl font-bold tabular-nums text-[var(--text)] flex items-center gap-2">
                <Flame className="w-6 h-6 text-orange-500" />
                {streak}d
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">consecutive study days</p>
            </div>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
              <h2 className="text-lg font-semibold text-[var(--text)] mb-4">Last 7 Days Activity</h2>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={last7DaysData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                    <XAxis dataKey="day" stroke="#94a3b8" fontSize={12} />
                    <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--surface)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: 12,
                        color: 'var(--text)',
                      }}
                    />
                    <Bar dataKey="questions" fill="#14B8A6" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-[var(--text)]">Finished vs Remaining</h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('subjects')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline whitespace-nowrap"
                >
                  Deep subject charts
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={subjectChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                    <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                    <YAxis allowDecimals={false} stroke="#94a3b8" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--surface)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: 12,
                        color: 'var(--text)',
                      }}
                    />
                    <Bar dataKey="done" stackId="a" fill="#14B8A6" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="remaining" stackId="a" fill="#334155" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Achievement Badges */}
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[var(--text)]">Badges</h2>
              <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
                {badges.filter((b) => b.unlocked).length} / {badges.length} unlocked
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {badges.map((b) => (
                <div
                  key={b.id}
                  className={`rounded-xl border p-4 transition-colors ${
                    b.unlocked
                      ? 'border-[#14B8A6]/50 bg-[#14B8A6]/10'
                      : 'border-[var(--border)] bg-[var(--surface-elevated)] opacity-60'
                  }`}
                >
                  <Award className={`w-6 h-6 ${b.unlocked ? 'text-[#14B8A6]' : 'text-[var(--text-muted)]'}`} />
                  <p className="mt-2.5 text-sm font-semibold text-[var(--text)]">{b.title}</p>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)] leading-snug">{b.description}</p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
