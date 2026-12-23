import type { SubjectDef, SubjectId } from '../types';

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalMs: number;
  isPast: boolean;
}

export function getCountdownParts(targetIso: string, nowMs: number = Date.now()): CountdownParts {
  const targetMs = new Date(targetIso).getTime();
  if (Number.isNaN(targetMs)) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, totalMs: 0, isPast: true };
  }
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, totalMs: 0, isPast: true };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds, totalMs: diff, isPast: false };
}

export function padTwo(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function getEarliestUpcomingExam(
  subjects: SubjectDef[],
  examDates: Partial<Record<SubjectId, string>>,
  nowMs: number = Date.now()
): { subject: SubjectDef; iso: string; parts: CountdownParts } | null {
  const entries = subjects.map((subject) => {
    const iso = examDates[subject.id] || subject.defaultExamDate;
    return { subject, iso, targetMs: new Date(iso).getTime() };
  });
  const upcoming = entries
    .filter((e) => !Number.isNaN(e.targetMs) && e.targetMs > nowMs)
    .sort((a, b) => a.targetMs - b.targetMs);
  const pick = upcoming[0] ?? entries.sort((a, b) => a.targetMs - b.targetMs)[0];
  if (!pick) return null;
  return { subject: pick.subject, iso: pick.iso, parts: getCountdownParts(pick.iso, nowMs) };
}

export function formatExamDateDisplay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Date not set';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(d);
}

/** Convert an ISO timestamp to an `input[type="datetime-local"]` string in IST (+05:30). */
export function isoToIstLocalInput(iso: string): string {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return '2027-03-03T10:00';
  const istMs = ms + 5.5 * 3600 * 1000;
  const d = new Date(istMs);
  const y = d.getUTCFullYear();
  const m = padTwo(d.getUTCMonth() + 1);
  const day = padTwo(d.getUTCDate());
  const hh = padTwo(d.getUTCHours());
  const mm = padTwo(d.getUTCMinutes());
  return `${y}-${m}-${day}T${hh}:${mm}`;
}

/** Convert an `input[type="datetime-local"]` string interpreted as IST into ISO string with +05:30. */
export function istLocalInputToIso(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    return '2027-03-03T10:00:00+05:30';
  }
  return `${value}:00+05:30`;
}

export function toLocalDateKey(ms: number = Date.now()): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = padTwo(d.getMonth() + 1);
  const day = padTwo(d.getDate());
  return `${y}-${m}-${day}`;
}
