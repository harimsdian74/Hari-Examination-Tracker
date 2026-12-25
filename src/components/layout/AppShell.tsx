import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  Clock,
  Database,
  FileBarChart2,
  FileSpreadsheet,
  FileUp,
  FolderKanban,
  GitCompare,
  Home,
  LayoutGrid,
  ListTree,
  LogOut,
  Menu,
  MessageSquare,
  Layers,
  PieChart,
  Repeat,
  Settings,
  Sliders,
  Sparkles,
  Trophy,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SEED_DATA } from '../../lib/localStore';
import { useOnlineStatus } from '../../lib/pwa';
import { formatExamDateDisplay, getCountdownParts, getEarliestUpcomingExam, padTwo } from '../../utils/countdown';
import { FlipCountdown, useNowTick } from '../ui/FlipCountdown';
import { PWAInstallButton } from '../ui/PWAInstallButton';

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/subjects', label: 'Subjects', icon: BookOpen },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutGrid },
  { to: '/revision', label: 'Revision', icon: Layers },
  { to: '/planner', label: 'Planner', icon: CalendarDays },
  { to: '/focus', label: 'Focus', icon: Clock },
  { to: '/analysis', label: 'Analysis', icon: BarChart3 },
  { to: '/records', label: 'Exam Records', icon: Trophy },
  { to: '/timetable', label: 'Timetable', icon: CalendarClock },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const ANALYZER_NAV_ITEMS = [
  { to: '/analyzer', label: 'AI Trend Analyzer', icon: Sparkles, end: true },
  { to: '/analyzer/import', label: 'AI Paper Import', icon: FileUp },
  { to: '/analyzer/subjects', label: 'Subject Management', icon: FolderKanban },
  { to: '/analyzer/chapters', label: 'Chapter Management', icon: ListTree },
  { to: '/analyzer/questions', label: 'Question Bank', icon: Database },
  { to: '/analyzer/repeats', label: 'Repeated Questions', icon: Repeat },
  { to: '/analyzer/chapter-marks', label: 'Chapter-Wise Marks', icon: FileSpreadsheet },
  { to: '/analyzer/marks-distribution', label: 'Marks Distribution', icon: PieChart },
  { to: '/analyzer/compare', label: 'Year Comparison', icon: GitCompare },
  { to: '/analyzer/trends', label: 'Study Priority', icon: BarChart3 },
  { to: '/analyzer/chat', label: 'Hari AI Analyst', icon: MessageSquare },
  { to: '/analyzer/reports', label: 'Reports', icon: FileBarChart2 },
  { to: '/analyzer/settings', label: 'Analyzer Settings', icon: Sliders },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { data, isLocalGuest, signOutUser, toast } = useApp();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [analyzerOpen, setAnalyzerOpen] = useState(true);
  const isOnline = useOnlineStatus();
  const navigate = useNavigate();
  const now = useNowTick();

  const firstPaperIso = data.profile.examDates.tamil || SEED_DATA.firstPaperDate;
  const nextExam = getEarliestUpcomingExam(SEED_DATA.subjects, data.profile.examDates, now);
  const compactParts = getCountdownParts(nextExam?.iso ?? firstPaperIso, now);

  const navContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-4 pt-5 pb-4">
        <div className="min-w-0">
          <p className="text-[17px] font-bold tracking-tight text-[var(--text)] truncate">Hari Tracker</p>
          <p className="text-xs text-[var(--text-muted)] truncate">TN Class 12 · 2027</p>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close menu"
          className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--surface-elevated)]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1" aria-label="Main navigation">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setDrawerOpen(false)}
            className={({ isActive }) =>
              `min-h-[42px] flex items-center gap-3 rounded-xl px-3.5 py-2 text-[14px] font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]'
              }`
            }
          >
            <Icon className="w-[17px] h-[17px] shrink-0" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}

        <div className="pt-3 mt-3 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={() => setAnalyzerOpen((o) => !o)}
            className="w-full min-h-[38px] flex items-center justify-between px-3.5 py-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] transition-colors"
            aria-expanded={analyzerOpen}
          >
            <span>AI Paper Analyzer</span>
            <ChevronDown className={`w-4 h-4 transition-transform ${analyzerOpen ? 'rotate-180' : ''}`} />
          </button>
          {analyzerOpen && (
            <div className="mt-1 space-y-0.5">
              {ANALYZER_NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    `min-h-[40px] flex items-center gap-3 rounded-xl px-3.5 py-2 text-[13.5px] font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]'
                    }`
                  }
                >
                  <Icon className="w-[16px] h-[16px] shrink-0" />
                  <span className="truncate">{label}</span>
                </NavLink>
              ))}
            </div>
          )}
        </div>
      </nav>

      <div className="border-t border-[var(--border)] p-4 space-y-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--text)] truncate">{data.profile.name}</p>
          <p className="text-xs text-[var(--text-muted)] truncate">
            {isLocalGuest ? 'Local offline mode' : `@${data.profile.username} · Class ${data.profile.className}-${data.profile.section}`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setDrawerOpen(false);
            void signOutUser().then(() => navigate('/login'));
          }}
          className="min-h-[44px] w-full flex items-center gap-2.5 rounded-xl border border-[var(--border)] px-3.5 py-2 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-elevated)] transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>{isLocalGuest ? 'Sign in / Sync' : 'Sign out'}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 border-r border-[var(--border)] bg-[var(--surface)] sticky top-0 h-screen">
        {navContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
          <aside className="relative w-[272px] max-w-[85vw] h-full bg-[var(--surface)] border-r border-[var(--border)] shadow-2xl">
            {navContent}
          </aside>
        </div>
      )}

      {/* Center Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Compact Top Bar (<= 56px, well below 15% viewport height cap) */}
        <header className="lg:hidden sticky top-0 z-30 h-14 flex items-center justify-between gap-3 px-3 border-b border-[var(--border)] bg-[var(--surface)]">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[var(--text)] hover:bg-[var(--surface-elevated)] shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-[15px] font-semibold truncate">Hari Tracker</span>
          </div>
          <NavLink
            to="/timetable"
            className="font-mono-num text-xs font-semibold text-[var(--accent)] whitespace-nowrap shrink-0 px-2.5 py-1.5 rounded-lg bg-[var(--accent-soft)]"
          >
            {compactParts.days}d {padTwo(compactParts.hours)}h {padTwo(compactParts.minutes)}m
          </NavLink>
        </header>

        {/* Offline Banner */}
        {!isOnline && (
          <div className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/15 px-4 py-2 text-sm text-amber-700 dark:text-amber-300">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>Saved on this device, will sync when back online.</span>
          </div>
        )}

        {/* Main Scrollable Content */}
        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-20 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Right Countdown Side Panel (wide desktop) */}
      <aside className="hidden xl:flex w-[280px] shrink-0 flex-col border-l border-[var(--border)] bg-[var(--surface)] sticky top-0 h-screen p-5 overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--text)]">Board Exam Timer</h2>
          <NavLink to="/timetable" className="text-xs font-medium text-[var(--accent)] hover:underline whitespace-nowrap">
            Edit dates
          </NavLink>
        </div>

        <div className="mt-4">
          <FlipCountdown targetIso={firstPaperIso} compact label="First Paper · 3 Mar 2027, 10:00 AM" />
        </div>

        <div className="mt-6 pt-5 border-t border-[var(--border)] space-y-3">
          <h3 className="text-xs font-semibold text-[var(--text-muted)]">Subject Schedule</h3>
          {SEED_DATA.subjects.map((sub) => {
            const iso = data.profile.examDates[sub.id] || sub.defaultExamDate;
            const p = getCountdownParts(iso, now);
            return (
              <div key={sub.id} className="flex items-center justify-between gap-2 text-sm">
                <div className="min-w-0 flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: sub.color }} />
                  <span className="truncate text-[var(--text)]">{sub.name}</span>
                </div>
                <span className="font-mono-num text-xs text-[var(--text-muted)] whitespace-nowrap">
                  {p.isPast ? 'Done' : `${p.days}d`}
                </span>
              </div>
            );
          })}
          {nextExam && (
            <p className="pt-2 text-xs text-[var(--text-muted)] leading-relaxed">
              Next up: <span className="font-medium text-[var(--text)]">{nextExam.subject.name}</span> on{' '}
              {formatExamDateDisplay(nextExam.iso)}
            </p>
          )}
        </div>

        <div className="mt-auto pt-6 space-y-3">
          <PWAInstallButton compact />
          {isLocalGuest && (
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Progress is stored locally on this device. Sign in to sync across phone and laptop.
            </p>
          )}
        </div>
      </aside>

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-3 text-sm font-medium text-[var(--text)] shadow-2xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
