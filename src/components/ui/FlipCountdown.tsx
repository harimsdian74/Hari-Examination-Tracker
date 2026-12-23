import { useEffect, useState } from 'react';
import { getCountdownParts, padTwo } from '../../utils/countdown';

export function useNowTick(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

interface FlipCountdownProps {
  targetIso: string;
  compact?: boolean;
  label?: string;
}

export function FlipCountdown({ targetIso, compact = false, label }: FlipCountdownProps) {
  const now = useNowTick();
  const parts = getCountdownParts(targetIso, now);

  const cells = [
    { label: 'Days', value: String(parts.days) },
    { label: 'Hrs', value: padTwo(parts.hours) },
    { label: 'Min', value: padTwo(parts.minutes) },
    { label: 'Sec', value: padTwo(parts.seconds) },
  ];

  return (
    <div className="w-full">
      {label && <p className="mb-2 text-xs font-medium text-[var(--text-muted)]">{label}</p>}
      <div className={`grid grid-cols-4 ${compact ? 'gap-2' : 'gap-3'}`} role="timer" aria-live="off">
        {cells.map((cell) => (
          <div key={cell.label} className="flex flex-col items-center">
            <div
              className={`flip-digit w-full flex items-center justify-center rounded-xl font-mono-num font-bold text-[var(--text)] ${
                compact ? 'h-12 text-lg' : 'h-16 sm:h-20 text-2xl sm:text-3xl'
              }`}
            >
              <span key={`${cell.label}-${cell.value}`} className="animate-flip-tick tabular-nums">
                {cell.value}
              </span>
            </div>
            <span className="mt-1.5 text-[11px] font-medium text-[var(--text-muted)]">{cell.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
