import seedDataJson from '../data/seed-data.json';
import type { AppDataState, SeedData, SubjectId, UserProfile } from '../types';

export const SEED_DATA = seedDataJson as SeedData;

const STORAGE_KEY = 'hari_exam_tracker_local_v1';

export function getDefaultExamDates(): Record<SubjectId, string> {
  return SEED_DATA.subjects.reduce(
    (acc, s) => {
      acc[s.id] = s.defaultExamDate;
      return acc;
    },
    {} as Record<SubjectId, string>
  );
}

export function createDefaultProfile(overrides?: Partial<UserProfile>): UserProfile {
  const prefersReduced =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;

  return {
    uid: 'local-workspace',
    name: 'Student',
    username: 'student',
    email: '',
    phone: '',
    className: '12',
    section: 'A',
    theme: 'dark',
    accent: 'blue',
    textColor: 'default',
    motion: !prefersReduced,
    examDates: getDefaultExamDates(),
    isLocalGuest: true,
    emailVerified: false,
    ...overrides,
  };
}

export function createInitialLocalState(): AppDataState {
  return {
    profile: createDefaultProfile(),
    copies: [],
    ticks: {},
    extras: [],
    plans: [],
    sessions: [],
    exams: [],
  };
}

export function loadLocalState(): AppDataState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialLocalState();
    const parsed = JSON.parse(raw) as Partial<AppDataState>;
    return {
      profile: {
        ...createDefaultProfile(),
        ...(parsed.profile ?? {}),
        examDates: {
          ...getDefaultExamDates(),
          ...(parsed.profile?.examDates ?? {}),
        },
        isLocalGuest: true,
      },
      copies: Array.isArray(parsed.copies) ? parsed.copies : [],
      ticks: parsed.ticks && typeof parsed.ticks === 'object' ? parsed.ticks : {},
      extras: Array.isArray(parsed.extras) ? parsed.extras : [],
      plans: Array.isArray(parsed.plans) ? parsed.plans : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      exams: Array.isArray(parsed.exams) ? parsed.exams : [],
    };
  } catch {
    return createInitialLocalState();
  }
}

export function saveLocalState(state: AppDataState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors safely
  }
}

export function clearLocalState(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
