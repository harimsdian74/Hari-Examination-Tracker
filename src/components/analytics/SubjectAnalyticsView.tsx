import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  Layers,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import { SEED_DATA } from '../../lib/localStore';
import type { SubjectId } from '../../types';
import { formatExamDateDisplay } from '../../utils/countdown';
import { mainCopyId } from '../../utils/progress';
import {
  buildAllSubjectsAnalytics,
  buildExamTrendData,
  buildSubjectDetailAnalytics,
  type ChapterStatus,
} from '../../utils/subjectAnalytics';

interface SubjectAnalyticsViewProps {
  selectedSubjectId: 'all' | SubjectId;
  onSelectSubject: (id: 'all' | SubjectId) => void;
}

type ChapterSortKey = 'order' | 'lowest' | 'highest' | 'remaining';

interface TooltipPayloadItem {
  name?: string;
  value?: number | string;
  color?: string;
  payload?: Record<string, unknown>;
}

function ChartTooltipCard({
  active,
  payload,
  label,
  valueSuffix = '',
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
  valueSuffix?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const firstPayload = payload[0]?.payload;
  const heading =
    typeof firstPayload?.fullTitle === 'string'
      ? firstPayload.fullTitle
      : typeof firstPayload?.fullName === 'string'
      ? firstPayload.fullName
      : label;

  return (
    <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2.5 text-xs shadow-xl">
      {heading ? (
        <p className="mb-1.5 font-semibold text-[var(--text)] leading-snug max-w-[240px]">
          {heading}
        </p>
      ) : null}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.name ?? idx}-${idx}`} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[var(--text-muted)]">
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || 'var(--accent)' }}
              />
              {entry.name}
            </span>
            <span className="font-mono-num font-semibold tabular-nums text-[var(--text)]">
              {entry.value}
              {valueSuffix}
            </span>
          </div>
        ))}
      </div>
      {typeof firstPayload?.extraMeta === 'string' ? (
        <p className="mt-1.5 border-t border-[var(--border)] pt-1.5 text-[11px] text-[var(--text-muted)]">
          {firstPayload.extraMeta}
        </p>
      ) : null}
    </div>
  );
}

const GRID_STROKE = 'rgba(148, 163, 184, 0.16)';
const AXIS_STROKE = '#94a3b8';
const REMAINING_FILL = 'rgba(100, 116, 139, 0.34)';

export function SubjectAnalyticsView({
  selectedSubjectId,
  onSelectSubject,
}: SubjectAnalyticsViewProps) {
  const { data } = useApp();
  const [selectedCopyBySubject, setSelectedCopyBySubject] = useState<Record<string, string>>({});
  const [chapterStatusFilter, setChapterStatusFilter] = useState<'all' | ChapterStatus>('all');
  const [chapterSort, setChapterSort] = useState<ChapterSortKey>('order');
  const [showSubjectExamLines, setShowSubjectExamLines] = useState(false);

  const allAnalytics = useMemo(
    () =>
      buildAllSubjectsAnalytics(
        SEED_DATA.subjects,
        data.extras,
        data.ticks,
        data.profile.examDates
      ),
    [data.extras, data.profile.examDates, data.ticks]
  );

  const examTrend = useMemo(() => buildExamTrendData(data.exams), [data.exams]);

  const activeSubjectDef = useMemo(
    () =>
      selectedSubjectId === 'all'
        ? undefined
        : SEED_DATA.subjects.find((s) => s.id === selectedSubjectId),
    [selectedSubjectId]
  );

  const subjectCopies = useMemo(
    () =>
      activeSubjectDef
        ? data.copies.filter((c) => c.subject === activeSubjectDef.id)
        : [],
    [activeSubjectDef, data.copies]
  );

  const requestedCopyId = activeSubjectDef ? selectedCopyBySubject[activeSubjectDef.id] : undefined;
  const activeCopy = subjectCopies.find((c) => c.id === requestedCopyId);
  const activeCopyId = activeSubjectDef
    ? activeCopy
      ? activeCopy.id
      : mainCopyId(activeSubjectDef.id)
    : undefined;

  const subjectDetail = useMemo(() => {
    if (!activeSubjectDef || activeSubjectDef.comingSoon || !activeCopyId) return null;
    return buildSubjectDetailAnalytics(
      activeSubjectDef,
      data.extras,
      data.ticks[activeCopyId],
      data.profile.examDates,
      activeCopy?.chapterIds
    );
  }, [activeCopy?.chapterIds, activeCopyId, activeSubjectDef, data.extras, data.profile.examDates, data.ticks]);

  const subjectCompletionData = useMemo(
    () =>
      allAnalytics.activeSubjects.map((s) => ({
        name: s.shortName,
        fullName: s.name,
        completion: s.percentage,
        color: s.color,
        extraMeta:
          s.total > 0
            ? `${s.done} / ${s.total} done · ${s.remaining} remaining`
            : s.mode === 'builder'
            ? 'No custom questions added yet'
            : '0 questions',
      })),
    [allAnalytics.activeSubjects]
  );

  const syllabusShareData = useMemo(
    () =>
      allAnalytics.activeSubjects
        .filter((s) => s.total > 0)
        .map((s) => ({
          name: s.name,
          value: s.total,
          color: s.color,
          extraMeta: `${s.done} finished (${s.percentage}%)`,
        })),
    [allAnalytics.activeSubjects]
  );

  const radarData = useMemo(
    () =>
      allAnalytics.activeSubjects.map((s) => ({
        subject: s.shortName,
        completion: s.percentage,
        fullName: s.name,
        extraMeta: `${s.done} / ${s.total} finished`,
      })),
    [allAnalytics.activeSubjects]
  );

  const filteredChapters = useMemo(() => {
    if (!subjectDetail) return [];
    let list = subjectDetail.chapters;
    if (chapterStatusFilter !== 'all') {
      list = list.filter((c) => c.status === chapterStatusFilter);
    }
    const sorted = [...list];
    switch (chapterSort) {
      case 'lowest':
        sorted.sort((a, b) => a.percentage - b.percentage || b.remaining - a.remaining || a.number - b.number);
        break;
      case 'highest':
        sorted.sort((a, b) => b.percentage - a.percentage || b.done - a.done || a.number - b.number);
        break;
      case 'remaining':
        sorted.sort((a, b) => b.remaining - a.remaining || a.number - b.number);
        break;
      default:
        sorted.sort((a, b) => a.number - b.number);
    }
    return sorted;
  }, [chapterSort, chapterStatusFilter, subjectDetail]);

  const handleSelectSubject = (id: 'all' | SubjectId) => {
    setChapterStatusFilter('all');
    setChapterSort('order');
    onSelectSubject(id);
  };

  return (
    <div className="space-y-6">
      {/* Subject Selector Strip */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Choose a subject for detailed analytics"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedSubjectId === 'all'}
            onClick={() => handleSelectSubject('all')}
            className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-xl px-3 text-xs sm:text-[13px] font-medium transition-colors whitespace-nowrap ${
              selectedSubjectId === 'all'
                ? 'bg-[var(--accent)] text-white'
                : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--border-strong)]'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            All Subjects
          </button>

          {SEED_DATA.subjects.map((sub) => {
            const active = selectedSubjectId === sub.id;
            const pillLabel = sub.id === 'cs' ? 'CS' : sub.name;
            return (
              <button
                key={sub.id}
                type="button"
                role="tab"
                aria-selected={active}
                title={sub.name}
                aria-label={sub.name}
                onClick={() => handleSelectSubject(sub.id)}
                className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-xl px-3 text-xs sm:text-[13px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'text-white shadow-sm'
                    : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--border-strong)]'
                }`}
                style={active ? { backgroundColor: sub.color } : undefined}
              >
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: active ? '#FFFFFF' : sub.color }}
                />
                <span>{pillLabel}</span>
                {sub.comingSoon ? (
                  <span
                    className={`text-[9px] font-semibold uppercase tracking-wide ${
                      active ? 'text-white/80' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Soon
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Revision copy selector for individual subjects */}
        {activeSubjectDef && !activeSubjectDef.comingSoon && subjectCopies.length > 0 ? (
          <label className="flex items-center gap-2 text-xs font-medium text-[var(--text-muted)] shrink-0">
            <span>Copy</span>
            <select
              value={activeCopy?.id ?? 'main'}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedCopyBySubject((prev) => ({
                  ...prev,
                  [activeSubjectDef.id]: val === 'main' ? '' : val,
                }));
              }}
              aria-label="Filter analytics by revision copy"
              className="min-h-[38px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            >
              <option value="main">Main progress</option>
              {subjectCopies.map((copy) => (
                <option key={copy.id} value={copy.id}>
                  {copy.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {/* ALL SUBJECTS OVERVIEW */}
      {selectedSubjectId === 'all' ? (
        <div className="space-y-6">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-[var(--text-muted)]">Overall Completion</p>
                <TrendingUp className="h-4 w-4 text-[var(--tick-text)]" />
              </div>
              <p className="mt-2 font-mono-num text-3xl font-bold tabular-nums text-[var(--tick-text)]">
                {allAnalytics.overallPercentage}%
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                {allAnalytics.totalDone} / {allAnalytics.totalQuestions} questions done
              </p>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                <div
                  className="h-full rounded-full bg-[var(--tick)] transition-all duration-300"
                  style={{ width: `${allAnalytics.overallPercentage}%` }}
                />
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-[var(--text-muted)]">Remaining Questions</p>
                <Target className="h-4 w-4 text-[var(--text-muted)]" />
              </div>
              <p className="mt-2 font-mono-num text-3xl font-bold tabular-nums text-[var(--text)]">
                {allAnalytics.totalRemaining}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)] truncate">
                {allAnalytics.needsFocus
                  ? `Focus next: ${allAnalytics.needsFocus.name}`
                  : 'All active questions finished'}
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-[var(--text-muted)]">Chapters Mastered</p>
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              </div>
              <p className="mt-2 font-mono-num text-3xl font-bold tabular-nums text-[var(--text)]">
                {allAnalytics.totalChaptersCompleted}
                <span className="text-lg font-medium text-[var(--text-muted)]">
                  {' '}
                  / {allAnalytics.totalChaptersTracked}
                </span>
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)] truncate">
                {allAnalytics.mostProgressed && allAnalytics.mostProgressed.done > 0
                  ? `Leading: ${allAnalytics.mostProgressed.name} (${allAnalytics.mostProgressed.percentage}%)`
                  : 'Finish a chapter to unlock milestone'}
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-[var(--text-muted)]">Next Board Exam</p>
                <CalendarClock className="h-4 w-4 text-[var(--accent)]" />
              </div>
              <p className="mt-2 font-mono-num text-3xl font-bold tabular-nums text-[var(--text)]">
                {allAnalytics.nextExam ? `${allAnalytics.nextExam.daysLeft}d` : '—'}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)] truncate">
                {allAnalytics.nextExam
                  ? `${allAnalytics.nextExam.name} · ${formatExamDateDisplay(allAnalytics.nextExam.examIso).split(',')[0]}`
                  : 'All dates passed'}
              </p>
            </div>
          </div>

          {/* 2x2 Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Subject Completion % */}
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 min-w-0">
              <div className="mb-4">
                <h2 className="text-lg font-semibold text-[var(--text)]">Subject Completion Rate</h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Percentage of tracked questions completed per active subject
                </p>
              </div>
              <div className="h-[270px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={subjectCompletionData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
                    <XAxis dataKey="name" stroke={AXIS_STROKE} fontSize={12} tickLine={false} />
                    <YAxis
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
                      stroke={AXIS_STROKE}
                      fontSize={12}
                      tickLine={false}
                    />
                    <Tooltip content={<ChartTooltipCard valueSuffix="%" />} cursor={{ fill: 'rgba(148,163,184,0.08)' }} />
                    <Bar
                      dataKey="completion"
                      name="Completion"
                      radius={[8, 8, 0, 0]}
                      maxBarSize={56}
                      isAnimationActive={false}
                    >
                      {subjectCompletionData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Syllabus Share Donut */}
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 min-w-0">
              <div className="mb-4">
                <h2 className="text-lg font-semibold text-[var(--text)]">Question Volume Share</h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Distribution of all {allAnalytics.totalQuestions} tracked questions across subjects
                </p>
              </div>
              {syllabusShareData.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] items-center gap-4">
                  <div className="h-[240px] w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={syllabusShareData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={62}
                          outerRadius={94}
                          paddingAngle={3}
                          stroke="none"
                          isAnimationActive={false}
                        >
                          {syllabusShareData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip content={<ChartTooltipCard valueSuffix=" Qs" />} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="space-y-2.5 sm:min-w-[165px]">
                    {syllabusShareData.map((entry) => {
                      const share =
                        allAnalytics.totalQuestions > 0
                          ? Math.round((entry.value / allAnalytics.totalQuestions) * 100)
                          : 0;
                      return (
                        <div key={entry.name} className="flex items-center justify-between gap-3 text-xs">
                          <span className="flex items-center gap-2 text-[var(--text)] truncate">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: entry.color }}
                            />
                            {entry.name}
                          </span>
                          <span className="font-mono-num tabular-nums text-[var(--text-muted)] shrink-0">
                            {entry.value} ({share}%)
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex h-[240px] items-center justify-center text-sm text-[var(--text-muted)]">
                  No tracked questions available yet.
                </div>
              )}
            </section>

            {/* Balance Radar */}
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 min-w-0">
              <div className="mb-4">
                <h2 className="text-lg font-semibold text-[var(--text)]">Subject Balance Radar</h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Spot whether one subject is pulling ahead while another lags behind
                </p>
              </div>
              <div className="h-[270px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={radarData} cx="50%" cy="50%" outerRadius="74%">
                    <PolarGrid stroke={GRID_STROKE} />
                    <PolarAngleAxis dataKey="subject" stroke={AXIS_STROKE} fontSize={12} />
                    <PolarRadiusAxis
                      angle={90}
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
                      stroke={AXIS_STROKE}
                      fontSize={10}
                    />
                    <Radar
                      name="Completion"
                      dataKey="completion"
                      stroke="#14B8A6"
                      fill="#14B8A6"
                      fillOpacity={0.28}
                      strokeWidth={2}
                      isAnimationActive={false}
                    />
                    <Tooltip content={<ChartTooltipCard valueSuffix="%" />} />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Exam Score Trend */}
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 min-w-0 flex flex-col">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-[var(--text)]">Exam Score Trend</h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Historical marks percentage from your logged exams
                  </p>
                </div>
                {examTrend.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setShowSubjectExamLines((v) => !v)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
                  >
                    {showSubjectExamLines ? 'Show overall only' : 'Compare subjects'}
                  </button>
                ) : null}
              </div>

              {examTrend.length > 0 ? (
                <div className="h-[270px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={examTrend} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
                      <XAxis dataKey="shortName" stroke={AXIS_STROKE} fontSize={12} tickLine={false} />
                      <YAxis
                        domain={[0, 100]}
                        tickFormatter={(v) => `${v}%`}
                        stroke={AXIS_STROKE}
                        fontSize={12}
                        tickLine={false}
                      />
                      <Tooltip content={<ChartTooltipCard valueSuffix="%" />} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Line
                        type="monotone"
                        dataKey="overallPct"
                        name="Overall"
                        stroke="#14B8A6"
                        strokeWidth={2.5}
                        dot={{ r: 4 }}
                        activeDot={{ r: 6 }}
                      />
                      {showSubjectExamLines ? (
                        <>
                          <Line type="monotone" dataKey="physicsPct" name="Physics" stroke="#3B82F6" strokeWidth={1.75} dot={false} />
                          <Line type="monotone" dataKey="chemistryPct" name="Chemistry" stroke="#10B981" strokeWidth={1.75} dot={false} />
                          <Line type="monotone" dataKey="csPct" name="CS" stroke="#06B6D4" strokeWidth={1.75} dot={false} />
                          <Line type="monotone" dataKey="mathsPct" name="Maths" stroke="#8B5CF6" strokeWidth={1.75} dot={false} />
                        </>
                      ) : null}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-elevated)]/50 px-6 py-10 text-center">
                  <TrendingUp className="h-7 w-7 text-[var(--text-muted)]" />
                  <p className="mt-3 text-sm font-semibold text-[var(--text)]">No exam records yet</p>
                  <p className="mt-1 max-w-xs text-xs text-[var(--text-muted)]">
                    Log your Quarterly, Half-Yearly, or Revision test marks to see your score curve here.
                  </p>
                  <Link
                    to="/exams"
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] transition-colors"
                  >
                    Go to Exam Records
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )}
            </section>
          </div>

          {/* All Subjects Summary Table */}
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
            <div className="border-b border-[var(--border)] px-5 py-4 sm:px-6">
              <h2 className="text-lg font-semibold text-[var(--text)]">
                Tamil Nadu Class 12 Subjects Breakdown
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Select any subject to inspect chapter-by-chapter and question-type analytics
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-[var(--border)] bg-[var(--surface-elevated)]/60 text-xs font-medium text-[var(--text-muted)]">
                  <tr>
                    <th className="px-5 py-3">Subject</th>
                    <th className="px-4 py-3 text-right">Completed</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 w-[190px]">Progress</th>
                    <th className="px-4 py-3 text-right">Chapters Done</th>
                    <th className="px-4 py-3 text-right">Exam In</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {allAnalytics.subjects.map((sub) => (
                    <tr
                      key={sub.id}
                      className="hover:bg-[var(--surface-elevated)]/40 transition-colors"
                    >
                      <td className="px-5 py-3.5 font-medium text-[var(--text)] whitespace-nowrap">
                        <span className="inline-flex items-center gap-2.5">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: sub.color }}
                          />
                          {sub.name}
                          {sub.nativeName ? (
                            <span className="font-tamil text-xs text-[var(--text-muted)]">
                              {sub.nativeName}
                            </span>
                          ) : null}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num tabular-nums text-[var(--text)]">
                        {sub.comingSoon ? '—' : sub.done}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num tabular-nums text-[var(--text-muted)]">
                        {sub.comingSoon ? '—' : sub.total}
                      </td>
                      <td className="px-4 py-3.5">
                        {sub.comingSoon ? (
                          <span className="text-xs text-[var(--text-muted)]">Coming soon</span>
                        ) : sub.total === 0 ? (
                          <span className="text-xs text-[var(--text-muted)]">Custom builder</span>
                        ) : (
                          <div className="flex items-center gap-2.5">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{ width: `${sub.percentage}%`, backgroundColor: sub.color }}
                              />
                            </div>
                            <span className="w-9 text-right font-mono-num text-xs font-semibold tabular-nums text-[var(--text)]">
                              {sub.percentage}%
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num tabular-nums text-[var(--text-muted)]">
                        {sub.comingSoon ? '—' : `${sub.chaptersCompleted} / ${sub.chaptersTotal}`}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono-num tabular-nums text-[var(--text-muted)]">
                        {sub.isPast ? 'Done' : `${sub.daysLeft}d`}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleSelectSubject(sub.id)}
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
                        >
                          Analyze
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : activeSubjectDef?.comingSoon ? (
        /* MATHEMATICS COMING SOON STATE */
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center">
          <div
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl"
            style={{ backgroundColor: activeSubjectDef.softColor }}
          >
            <Clock className="h-6 w-6" style={{ color: activeSubjectDef.color }} />
          </div>
          <h2 className="mt-4 text-xl font-semibold text-[var(--text)]">
            {activeSubjectDef.name} analytics are coming soon
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--text-muted)]">
            Chapter-wise syllabus checklists for Mathematics are not published yet. Your board exam date ({formatExamDateDisplay(data.profile.examDates.maths || activeSubjectDef.defaultExamDate)}) is already tracked on your timetable.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => handleSelectSubject('all')}
              className="min-h-[40px] rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-elevated)] transition-colors"
            >
              Back to All Subjects
            </button>
            <Link
              to="/timetable"
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] transition-colors"
            >
              View Exam Timetable
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      ) : subjectDetail ? (
        /* INDIVIDUAL SUBJECT DEEP ANALYTICS */
        <div className="space-y-6">
          {/* Subject Banner */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                style={{ backgroundColor: subjectDetail.subject.softColor }}
              >
                <Layers className="h-5 w-5" style={{ color: subjectDetail.subject.color }} />
              </div>
              <div>
                <h2 className="text-xl font-bold text-[var(--text)]">
                  {subjectDetail.subject.name}
                  {subjectDetail.subject.nativeName ? (
                    <span className="ml-2 font-tamil text-base font-medium text-[var(--text-muted)]">
                      {subjectDetail.subject.nativeName}
                    </span>
                  ) : null}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                  {activeCopy ? `Copy: ${activeCopy.name}` : 'Main progress'} ·{' '}
                  {subjectDetail.chapters.length} chapters · Exam{' '}
                  {subjectDetail.isPast
                    ? 'date passed'
                    : `in ${subjectDetail.daysLeft} days (${formatExamDateDisplay(subjectDetail.examIso).split(',')[0]})`}
                </p>
              </div>
            </div>
            <Link
              to={
                activeCopy
                  ? `/subjects/${subjectDetail.subject.id}?copy=${activeCopy.id}`
                  : `/subjects/${subjectDetail.subject.id}`
              }
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: subjectDetail.subject.color }}
            >
              <BookOpen className="h-4 w-4" />
              Open chapters
            </Link>
          </div>

          {subjectDetail.total === 0 ? (
            /* Empty builder subject state (Tamil / English before questions are added) */
            <section className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)] p-8 text-center">
              <BookOpen className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
              <h3 className="mt-3 text-lg font-semibold text-[var(--text)]">
                No {subjectDetail.subject.name} questions added yet
              </h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-[var(--text-muted)]">
                {subjectDetail.subject.name} uses a custom question builder across {subjectDetail.chapters.length} units. Add your important questions inside any chapter to unlock live Recharts analytics.
              </p>
              <Link
                to={`/subjects/${subjectDetail.subject.id}`}
                className="mt-5 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
                style={{ backgroundColor: subjectDetail.subject.color }}
              >
                Add {subjectDetail.subject.name} questions
                <ArrowRight className="h-4 w-4" />
              </Link>
            </section>
          ) : (
            <>
              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <p className="text-xs font-medium text-[var(--text-muted)]">Completion</p>
                  <p
                    className="mt-2 font-mono-num text-3xl font-bold tabular-nums"
                    style={{ color: subjectDetail.subject.color }}
                  >
                    {subjectDetail.percentage}%
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                    {subjectDetail.done} / {subjectDetail.total} finished
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <p className="text-xs font-medium text-[var(--text-muted)]">Chapter Status</p>
                  <p className="mt-2 font-mono-num text-3xl font-bold tabular-nums text-[var(--text)]">
                    {subjectDetail.statusCounts.completed}
                    <span className="text-lg font-medium text-[var(--text-muted)]">
                      {' '}
                      / {subjectDetail.chapters.length}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                    {subjectDetail.statusCounts.inProgress} in progress ·{' '}
                    {subjectDetail.statusCounts.notStarted} not started
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <p className="text-xs font-medium text-[var(--text-muted)]">Strongest Chapter</p>
                  <p className="mt-2 font-mono-num text-3xl font-bold tabular-nums text-[var(--text)] whitespace-nowrap">
                    {subjectDetail.strongestChapter
                      ? subjectDetail.strongestChapter.shortLabel
                      : '—'}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)] truncate">
                    {subjectDetail.strongestChapter
                      ? `${subjectDetail.strongestChapter.percentage}% · ${subjectDetail.strongestChapter.title}`
                      : 'Start ticking questions'}
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
                  <p className="text-xs font-medium text-[var(--text-muted)]">Next Focus Chapter</p>
                  <p className="mt-2 font-mono-num text-3xl font-bold tabular-nums text-[var(--text)] whitespace-nowrap">
                    {subjectDetail.focusChapter
                      ? subjectDetail.focusChapter.shortLabel
                      : 'All done'}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)] truncate">
                    {subjectDetail.focusChapter
                      ? `${subjectDetail.focusChapter.remaining} left · ${subjectDetail.focusChapter.title}`
                      : 'Every tracked question is ticked'}
                  </p>
                </div>
              </div>

              {/* Full-width Chapter Progress Stacked BarChart */}
              <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 min-w-0">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-semibold text-[var(--text)]">
                      Chapter-by-Chapter Progress
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Completed vs remaining questions across all {subjectDetail.chapters.length} chapters
                    </p>
                  </div>
                  <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
                    {subjectDetail.remaining} questions left overall
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <div className="h-[300px] min-w-[560px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={subjectDetail.chapters.map((c) => ({
                          ...c,
                          fullTitle: `Ch ${c.number}: ${c.title}`,
                          extraMeta: `${c.done} / ${c.total} done (${c.percentage}%)`,
                        }))}
                        margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
                        <XAxis dataKey="shortLabel" stroke={AXIS_STROKE} fontSize={12} tickLine={false} />
                        <YAxis allowDecimals={false} stroke={AXIS_STROKE} fontSize={12} tickLine={false} />
                        <Tooltip
                          content={<ChartTooltipCard />}
                          cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar
                          dataKey="done"
                          name="Completed"
                          stackId="ch"
                          fill={subjectDetail.subject.color}
                          radius={[0, 0, 0, 0]}
                          isAnimationActive={false}
                        />
                        <Bar
                          dataKey="remaining"
                          name="Remaining"
                          stackId="ch"
                          fill={REMAINING_FILL}
                          radius={[6, 6, 0, 0]}
                          isAnimationActive={false}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </section>

              {/* 2-Column Detail Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Question-Type Breakdown */}
                <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 min-w-0">
                  <div className="mb-4">
                    <h3 className="text-lg font-semibold text-[var(--text)]">
                      Question-Type Breakdown
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Progress grouped by section across {subjectDetail.subject.name}
                    </p>
                  </div>

                  <div className="h-[220px] w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={subjectDetail.sections.map((sec) => ({
                          ...sec,
                          fullTitle: sec.label,
                          extraMeta: `${sec.done} / ${sec.total} done (${sec.percentage}%)`,
                        }))}
                        margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
                        <XAxis dataKey="shortLabel" stroke={AXIS_STROKE} fontSize={12} tickLine={false} />
                        <YAxis allowDecimals={false} stroke={AXIS_STROKE} fontSize={12} tickLine={false} />
                        <Tooltip
                          content={<ChartTooltipCard />}
                          cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                        />
                        <Bar
                          dataKey="done"
                          name="Completed"
                          stackId="sec"
                          fill={subjectDetail.subject.color}
                          maxBarSize={68}
                          isAnimationActive={false}
                        />
                        <Bar
                          dataKey="remaining"
                          name="Remaining"
                          stackId="sec"
                          fill={REMAINING_FILL}
                          radius={[6, 6, 0, 0]}
                          maxBarSize={68}
                          isAnimationActive={false}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="mt-4 space-y-3 border-t border-[var(--border)] pt-4">
                    {subjectDetail.sections.map((sec) => (
                      <div key={sec.id}>
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="font-medium text-[var(--text)] truncate">{sec.label}</span>
                          <span className="font-mono-num tabular-nums text-[var(--text-muted)] shrink-0">
                            {sec.done} / {sec.total} ({sec.percentage}%)
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${sec.percentage}%`,
                              backgroundColor: subjectDetail.subject.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Completion Rate Area Chart */}
                <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 min-w-0">
                  <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-semibold text-[var(--text)]">
                        Chapter Completion Rate
                      </h3>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">
                        Percentage completed per chapter vs subject average
                      </p>
                    </div>
                    <span className="rounded-lg bg-[var(--surface-elevated)] px-2.5 py-1 font-mono-num text-xs font-medium tabular-nums text-[var(--text-muted)]">
                      Avg {subjectDetail.averageChapterPct}%
                    </span>
                  </div>
                  <div className="h-[260px] w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={subjectDetail.chapters.map((c) => ({
                          ...c,
                          fullTitle: `Ch ${c.number}: ${c.title}`,
                          extraMeta: `${c.done} / ${c.total} finished`,
                        }))}
                        margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id={`grad-${subjectDetail.subject.id}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={subjectDetail.subject.color} stopOpacity={0.35} />
                            <stop offset="95%" stopColor={subjectDetail.subject.color} stopOpacity={0.03} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
                        <XAxis dataKey="shortLabel" stroke={AXIS_STROKE} fontSize={12} tickLine={false} />
                        <YAxis
                          domain={[0, 100]}
                          tickFormatter={(v) => `${v}%`}
                          stroke={AXIS_STROKE}
                          fontSize={12}
                          tickLine={false}
                        />
                        <Tooltip content={<ChartTooltipCard valueSuffix="%" />} />
                        <ReferenceLine
                          y={subjectDetail.averageChapterPct}
                          stroke={AXIS_STROKE}
                          strokeDasharray="4 4"
                        />
                        <Area
                          type="monotone"
                          dataKey="percentage"
                          name="Completion"
                          stroke={subjectDetail.subject.color}
                          strokeWidth={2.5}
                          fill={`url(#grad-${subjectDetail.subject.id})`}
                          activeDot={{ r: 5 }}
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              </div>

              {/* Filterable Chapter Table */}
              <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
                <div className="flex flex-col gap-3 border-b border-[var(--border)] px-5 py-4 lg:flex-row lg:items-center lg:justify-between sm:px-6">
                  <div className="min-w-0">
                    <h3 className="text-lg font-semibold text-[var(--text)]">Chapter Priority Table</h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Filter or sort chapters to jump directly into your next revision target
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {(['all', 'not_started', 'in_progress', 'completed'] as const).map((status) => {
                      const label =
                        status === 'all'
                          ? 'All'
                          : status === 'not_started'
                          ? 'Not Started'
                          : status === 'in_progress'
                          ? 'In Progress'
                          : 'Completed';
                      const active = chapterStatusFilter === status;
                      return (
                        <button
                          key={status}
                          type="button"
                          onClick={() => setChapterStatusFilter(status)}
                          className={`min-h-[32px] rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[var(--accent)] text-white'
                              : 'bg-[var(--surface-elevated)] text-[var(--text-muted)] hover:text-[var(--text)]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                    <select
                      value={chapterSort}
                      onChange={(e) => setChapterSort(e.target.value as ChapterSortKey)}
                      aria-label="Sort chapters"
                      className="min-h-[32px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text)]"
                    >
                      <option value="order">Chapter order</option>
                      <option value="lowest">Lowest % first</option>
                      <option value="highest">Highest % first</option>
                      <option value="remaining">Most remaining</option>
                    </select>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[740px] text-left text-sm">
                    <thead className="border-b border-[var(--border)] bg-[var(--surface-elevated)]/60 text-xs font-medium text-[var(--text-muted)]">
                      <tr>
                        <th className="px-5 py-3 min-w-[230px]">Chapter</th>
                        {subjectDetail.sections
                          .filter((s) => s.id !== '__extras__')
                          .map((sec) => (
                            <th key={sec.id} className="px-3 py-3 text-right whitespace-nowrap">
                              {sec.shortLabel}
                            </th>
                          ))}
                        <th className="px-4 py-3 text-right">Total</th>
                        <th className="px-4 py-3 w-[140px]">Progress</th>
                        <th className="px-4 py-3 text-right whitespace-nowrap">Status</th>
                        <th className="px-5 py-3 text-right">Open</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {filteredChapters.length === 0 ? (
                        <tr>
                          <td
                            colSpan={subjectDetail.sections.length + 5}
                            className="px-5 py-8 text-center text-sm text-[var(--text-muted)]"
                          >
                            No chapters match this filter.
                          </td>
                        </tr>
                      ) : (
                        filteredChapters.map((ch) => (
                          <tr
                            key={ch.id}
                            className="hover:bg-[var(--surface-elevated)]/40 transition-colors"
                          >
                            <td className="px-5 py-3.5">
                              <span className="font-mono-num text-xs text-[var(--text-muted)] mr-2">
                                {ch.number}.
                              </span>
                              <span className="font-medium text-[var(--text)]">{ch.title}</span>
                            </td>
                            {subjectDetail.sections
                              .filter((s) => s.id !== '__extras__')
                              .map((sec) => {
                                const sc = ch.sectionCounts[sec.id];
                                return (
                                  <td
                                    key={sec.id}
                                    className="px-3 py-3.5 text-right font-mono-num text-xs tabular-nums text-[var(--text-muted)]"
                                  >
                                    {sc ? `${sc.done}/${sc.total}` : '—'}
                                  </td>
                                );
                              })}
                            <td className="px-4 py-3.5 text-right font-mono-num text-xs font-semibold tabular-nums text-[var(--text)]">
                              {ch.done}/{ch.total}
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2">
                                <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                                  <div
                                    className="h-full rounded-full transition-all duration-300"
                                    style={{
                                      width: `${ch.percentage}%`,
                                      backgroundColor: subjectDetail.subject.color,
                                    }}
                                  />
                                </div>
                                <span className="w-9 text-right font-mono-num text-xs font-semibold tabular-nums text-[var(--text)]">
                                  {ch.percentage}%
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <span
                                className={`inline-block rounded-lg px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                                  ch.status === 'completed'
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                    : ch.status === 'in_progress'
                                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                    : 'bg-[var(--surface-elevated)] text-[var(--text-muted)]'
                                }`}
                              >
                                {ch.status === 'completed'
                                  ? 'Completed'
                                  : ch.status === 'in_progress'
                                  ? 'In Progress'
                                  : 'Not Started'}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <Link
                                to={
                                  activeCopy
                                    ? `/subjects/${subjectDetail.subject.id}/${ch.id}?copy=${activeCopy.id}`
                                    : `/subjects/${subjectDetail.subject.id}/${ch.id}`
                                }
                                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
                              >
                                Track
                                <ArrowRight className="h-3.5 w-3.5" />
                              </Link>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
