import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Music, Pause, Play, RotateCcw, Square, Trash2, Upload, Volume2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { playFocusAlarmChime } from '../lib/alarm';
import {
  deleteMusicTrack,
  listMusicTracks,
  saveMusicTrack,
  type StoredMusicTrack,
} from '../lib/musicStore';
import type { FocusMode } from '../types';
import { padTwo, toLocalDateKey } from '../utils/countdown';

const FocusParticlesCanvas = lazy(() => import('../components/three/FocusParticlesCanvas'));

export function FocusPage() {
  const { data, addFocusSession, showToast } = useApp();
  const uid = data.profile.uid;

  const [mode, setMode] = useState<FocusMode>('short');
  const [shortWork, setShortWork] = useState(25);
  const [shortBreak, setShortBreak] = useState(5);
  const [longWork, setLongWork] = useState(50);
  const [longBreak, setLongBreak] = useState(10);
  const [questionsCount, setQuestionsCount] = useState(5);
  const [minutesPerQuestion, setMinutesPerQuestion] = useState(6);

  const [phase, setPhase] = useState<'focus' | 'break'>('focus');
  const [isRunning, setIsRunning] = useState(false);
  const [endTimeMs, setEndTimeMs] = useState<number | null>(null);
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);
  const [remainingMs, setRemainingMs] = useState(25 * 60 * 1000);

  // Music stored in IndexedDB under user's uid
  const [tracks, setTracks] = useState<StoredMusicTrack[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [isPlayingMusic, setIsPlayingMusic] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  const activeDurationMinutes = useMemo(() => {
    if (phase === 'break') return mode === 'long' ? longBreak : shortBreak;
    if (mode === 'short') return shortWork;
    if (mode === 'long') return longWork;
    return Math.max(1, questionsCount) * Math.max(1, minutesPerQuestion);
  }, [mode, phase, shortWork, shortBreak, longWork, longBreak, questionsCount, minutesPerQuestion]);

  // Reset displayed remaining time when idle and user switches mode or duration
  useEffect(() => {
    if (!isRunning && endTimeMs === null) {
      setRemainingMs(activeDurationMinutes * 60 * 1000);
    }
  }, [activeDurationMinutes, isRunning, endTimeMs]);

  // Timestamp-based timer tick (immune to tab sleep)
  useEffect(() => {
    if (!isRunning || endTimeMs === null) return;
    const id = window.setInterval(() => {
      const left = endTimeMs - Date.now();
      if (left <= 0) {
        setIsRunning(false);
        setEndTimeMs(null);
        setRemainingMs(0);
        playFocusAlarmChime();
        if (phase === 'focus') {
          void addFocusSession({
            date: toLocalDateKey(),
            mode,
            minutes: activeDurationMinutes,
            startedAt: startedAtMs ?? Date.now(),
            ...(mode === 'questions' ? { questionCount: questionsCount } : {}),
          });
          setPhase('break');
        } else {
          showToast('Break finished. Ready for the next focus session!');
          setPhase('focus');
        }
      } else {
        setRemainingMs(left);
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [isRunning, endTimeMs, phase, mode, activeDurationMinutes, startedAtMs, questionsCount, addFocusSession, showToast]);

  // Load user's music tracks from IndexedDB
  useEffect(() => {
    let mounted = true;
    listMusicTracks(uid)
      .then((list) => {
        if (mounted) setTracks(list);
      })
      .catch(() => {});
    return () => {
      mounted = false;
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    };
  }, [uid]);

  const handleStart = () => {
    const baseMs = remainingMs > 0 ? remainingMs : activeDurationMinutes * 60 * 1000;
    setStartedAtMs(startedAtMs ?? Date.now());
    setEndTimeMs(Date.now() + baseMs);
    setIsRunning(true);
  };

  const handlePause = () => {
    if (endTimeMs !== null) {
      setRemainingMs(Math.max(0, endTimeMs - Date.now()));
    }
    setIsRunning(false);
    setEndTimeMs(null);
  };

  const handleStopAndSave = () => {
    if (startedAtMs !== null && phase === 'focus') {
      const elapsedMin = Math.round((Date.now() - startedAtMs) / 60000);
      if (elapsedMin >= 1) {
        void addFocusSession({
          date: toLocalDateKey(),
          mode,
          minutes: elapsedMin,
          startedAt: startedAtMs,
          ...(mode === 'questions' ? { questionCount: questionsCount } : {}),
        });
      }
    }
    setIsRunning(false);
    setEndTimeMs(null);
    setStartedAtMs(null);
    setPhase('focus');
    setRemainingMs(activeDurationMinutes * 60 * 1000);
  };

  const handleUploadTrack = async (file: File | undefined) => {
    if (!file) return;
    try {
      const saved = await saveMusicTrack(uid, file);
      setTracks((prev) => [saved, ...prev]);
      showToast(`Added "${file.name}" to your local library.`);
    } catch {
      showToast('Could not save audio file on this device.');
    }
  };

  const handleTogglePlayTrack = (track: StoredMusicTrack) => {
    if (!audioRef.current) return;
    if (activeTrackId === track.id && isPlayingMusic) {
      audioRef.current.pause();
      setIsPlayingMusic(false);
      return;
    }
    if (activeTrackId !== track.id) {
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      const url = URL.createObjectURL(track.blob);
      audioUrlRef.current = url;
      audioRef.current.src = url;
      setActiveTrackId(track.id);
    }
    void audioRef.current.play().then(() => setIsPlayingMusic(true)).catch(() => {});
  };

  const handleDeleteTrack = async (id: string) => {
    await deleteMusicTrack(id);
    if (activeTrackId === id) {
      audioRef.current?.pause();
      setIsPlayingMusic(false);
      setActiveTrackId(null);
    }
    setTracks((prev) => prev.filter((t) => t.id !== id));
  };

  // Focus calendar heatmap (last 28 days)
  const calendarDays = useMemo(() => {
    const minsByDate: Record<string, number> = {};
    for (const s of data.sessions) {
      minsByDate[s.date] = (minsByDate[s.date] ?? 0) + s.minutes;
    }
    const now = Date.now();
    return Array.from({ length: 28 }, (_, i) => {
      const d = new Date(now - (27 - i) * 86400 * 1000);
      const key = toLocalDateKey(d.getTime());
      return { key, day: d.getDate(), minutes: minsByDate[key] ?? 0 };
    });
  }, [data.sessions]);

  const totalFocusMinutes = data.sessions.reduce((sum, s) => sum + s.minutes, 0);
  const displayTotalSec = Math.ceil(Math.max(0, remainingMs) / 1000);
  const displayMin = Math.floor(displayTotalSec / 60);
  const displaySec = displayTotalSec % 60;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">Focus Timer</h1>
        <p className="mt-1 text-[15px] text-[var(--text-muted)]">
          Choose short, long, or timed questions mode. Custom music stays private on this device.
        </p>
      </div>

      {/* Timer Hero Card */}
      <section className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-10 text-center">
        {data.profile.motion && (
          <Suspense fallback={null}>
            <FocusParticlesCanvas active={isRunning} />
          </Suspense>
        )}

        <div className="relative z-10 space-y-6">
          <div className="inline-flex flex-wrap items-center justify-center gap-1.5 p-1 rounded-xl bg-[var(--surface-elevated)]">
            {([
              { id: 'short', label: `Short (${shortWork}/${shortBreak})` },
              { id: 'long', label: `Long (${longWork}/${longBreak})` },
              { id: 'questions', label: 'Questions Mode' },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (isRunning) return;
                  setMode(item.id);
                  setPhase('focus');
                  setEndTimeMs(null);
                }}
                className={`min-h-[40px] rounded-lg px-4 text-sm font-medium transition-colors whitespace-nowrap ${
                  mode === item.id
                    ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div>
            <p className="text-sm font-medium text-[var(--accent)]">
              {phase === 'focus' ? 'Focus Session' : 'Break Time'}
            </p>
            <p
              className="mt-2 font-mono-num text-6xl sm:text-7xl font-bold tracking-tight text-[var(--text)] tabular-nums"
              role="timer"
            >
              {padTwo(displayMin)}:{padTwo(displaySec)}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            {!isRunning ? (
              <button
                type="button"
                onClick={handleStart}
                className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-7 text-base font-semibold text-white hover:bg-[var(--accent-hover)] transition-colors"
              >
                <Play className="w-5 h-5" />
                Start
              </button>
            ) : (
              <button
                type="button"
                onClick={handlePause}
                className="min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-amber-500 px-7 text-base font-semibold text-slate-950 hover:bg-amber-400 transition-colors"
              >
                <Pause className="w-5 h-5" />
                Pause
              </button>
            )}
            <button
              type="button"
              onClick={handleStopAndSave}
              className="min-h-[48px] inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-5 text-sm font-semibold text-[var(--text)] hover:bg-[var(--bg)]"
            >
              <Square className="w-4 h-4" />
              Stop & Save
            </button>
            <button
              type="button"
              onClick={() => {
                setIsRunning(false);
                setEndTimeMs(null);
                setRemainingMs(activeDurationMinutes * 60 * 1000);
              }}
              aria-label="Reset timer"
              className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={playFocusAlarmChime}
              aria-label="Test alarm sound"
              className="min-h-[48px] inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              <Volume2 className="w-4 h-4" />
              Test alarm
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Editable durations */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
          <h2 className="text-lg font-semibold text-[var(--text)]">Edit Timer Durations</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="f-sw" className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Short focus (min)
              </label>
              <input
                id="f-sw"
                type="number"
                min={1}
                max={180}
                value={shortWork}
                onChange={(e) => setShortWork(Math.max(1, Number(e.target.value) || 25))}
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="f-sb" className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Short break (min)
              </label>
              <input
                id="f-sb"
                type="number"
                min={1}
                max={60}
                value={shortBreak}
                onChange={(e) => setShortBreak(Math.max(1, Number(e.target.value) || 5))}
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="f-lw" className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Long focus (min)
              </label>
              <input
                id="f-lw"
                type="number"
                min={1}
                max={240}
                value={longWork}
                onChange={(e) => setLongWork(Math.max(1, Number(e.target.value) || 50))}
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="f-lb" className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Long break (min)
              </label>
              <input
                id="f-lb"
                type="number"
                min={1}
                max={60}
                value={longBreak}
                onChange={(e) => setLongBreak(Math.max(1, Number(e.target.value) || 10))}
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="f-qc" className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Questions count
              </label>
              <input
                id="f-qc"
                type="number"
                min={1}
                max={100}
                value={questionsCount}
                onChange={(e) => setQuestionsCount(Math.max(1, Number(e.target.value) || 5))}
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="f-mq" className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                Minutes per question
              </label>
              <input
                id="f-mq"
                type="number"
                min={1}
                max={60}
                value={minutesPerQuestion}
                onChange={(e) => setMinutesPerQuestion(Math.max(1, Number(e.target.value) || 6))}
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-mono-num"
              />
            </div>
          </div>
        </section>

        {/* Local Music Player (IndexedDB) */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[var(--text)]">Study Music</h2>
              <p className="text-xs text-[var(--text-muted)]">Stored locally in IndexedDB (never uploaded).</p>
            </div>
            <label className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[var(--accent-soft)] px-3.5 text-xs font-semibold text-[var(--accent)] cursor-pointer whitespace-nowrap">
              <Upload className="w-4 h-4" />
              Add audio
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  void handleUploadTrack(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <audio
            ref={audioRef}
            loop
            onEnded={() => setIsPlayingMusic(false)}
            className="hidden"
          />

          {tracks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-6 text-center text-sm text-[var(--text-muted)]">
              <Music className="w-7 h-7 mx-auto mb-2 opacity-60" />
              Add MP3/M4A/WAV study tracks from this device.
            </div>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {tracks.map((track) => {
                const playingThis = activeTrackId === track.id && isPlayingMusic;
                return (
                  <div
                    key={track.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-[var(--surface-elevated)] px-3.5 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => handleTogglePlayTrack(track)}
                      className="flex-1 flex items-center gap-3 text-left min-w-0"
                    >
                      {playingThis ? (
                        <Pause className="w-4 h-4 text-[var(--accent)] shrink-0" />
                      ) : (
                        <Play className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                      )}
                      <span className="text-sm text-[var(--text)] truncate">{track.name}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete track ${track.name}`}
                      onClick={() => void handleDeleteTrack(track.id)}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-red-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Focused Hours Calendar (Last 28 days) */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-[var(--text)]">Focus Calendar (Last 28 Days)</h2>
          <p className="font-mono-num text-sm text-[var(--text-muted)] tabular-nums">
            Total: {(totalFocusMinutes / 60).toFixed(1)} hrs ({totalFocusMinutes} min)
          </p>
        </div>
        <div className="grid grid-cols-7 gap-2">
          {calendarDays.map((d) => {
            const intensity =
              d.minutes >= 120
                ? 'bg-[#14B8A6] text-[#052e2b]'
                : d.minutes >= 60
                ? 'bg-[#14B8A6]/65 text-[var(--text)]'
                : d.minutes > 0
                ? 'bg-[#14B8A6]/25 text-[var(--text)]'
                : 'bg-[var(--surface-elevated)] text-[var(--text-muted)]';
            return (
              <div
                key={d.key}
                title={`${d.key}: ${d.minutes} min`}
                className={`min-h-[52px] rounded-xl p-2 flex flex-col justify-between text-xs ${intensity}`}
              >
                <span className="font-mono-num tabular-nums opacity-80">{d.day}</span>
                <span className="font-mono-num font-semibold tabular-nums">
                  {d.minutes > 0 ? `${d.minutes}m` : '—'}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
