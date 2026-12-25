import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  clearLocalState,
  createDefaultProfile,
  getDefaultExamDates,
  loadLocalState,
  saveLocalState,
  SEED_DATA,
} from '../lib/localStore';
import { clearUserMusicTracks } from '../lib/musicStore';
import type {
  AccentColor,
  AppDataState,
  ChapterTicks,
  ExamRecord,
  ExtraQuestion,
  FocusSession,
  StudyPlan,
  SubjectCopy,
  SubjectId,
  TextColorMode,
  ThemeMode,
  UserProfile,
} from '../types';
import { mainCopyId } from '../utils/progress';

interface SignUpPayload {
  name: string;
  username: string;
  email: string;
  password: string;
  className: string;
  section: string;
  phone?: string;
}

interface AppContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  needsOnboarding: boolean;
  isLocalGuest: boolean;
  isAuthenticated: boolean;
  isSyncing: boolean;
  data: AppDataState;
  enterLocalWorkspace: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithIdentifier: (identifier: string, password: string) => Promise<void>;
  signUpWithEmail: (payload: SignUpPayload) => Promise<void>;
  completeGoogleOnboarding: (payload: { username: string; className: string; section: string; name?: string }) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  changeUserPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  updateProfileSettings: (patch: Partial<UserProfile>) => Promise<void>;
  toggleQuestionTick: (copyId: string, subject: SubjectId, chapterId: string, questionKey: string, forceValue?: boolean) => Promise<void>;
  addExtraQuestion: (payload: { subject: SubjectId; chapterId: string; section?: string; title?: string; name: string }) => Promise<ExtraQuestion>;
  deleteExtraQuestion: (extraId: string) => Promise<void>;
  createSubjectCopy: (payload: { subject: SubjectId; name: string; chapterIds: string[] }) => Promise<SubjectCopy>;
  renameSubjectCopy: (copyId: string, name: string) => Promise<void>;
  deleteSubjectCopy: (copyId: string) => Promise<void>;
  saveStudyPlan: (plan: Omit<StudyPlan, 'id' | 'createdAt'> & { id?: string }) => Promise<StudyPlan>;
  deleteStudyPlan: (planId: string) => Promise<void>;
  togglePlanItem: (planId: string, itemIndex: number, done: boolean, alsoTickSubject: boolean) => Promise<void>;
  reschedulePlanItem: (sourcePlanId: string, itemIndex: number, targetDate: string) => Promise<void>;
  addFocusSession: (session: Omit<FocusSession, 'id'>) => Promise<FocusSession>;
  saveExamRecord: (record: Omit<ExamRecord, 'id' | 'createdAt'> & { id?: string }) => Promise<ExamRecord>;
  deleteExamRecord: (examId: string) => Promise<void>;
  savePushToken: (token: string) => Promise<void>;
  exportBackupJson: () => string;
  deleteEntireAccount: (password?: string) => Promise<void>;
  toast: string | null;
  showToast: (msg: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const LOCAL_SESSION_KEY = 'hari_exam_use_local_mode';

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 40);
}

function buildRemoteProfilePayload(p: UserProfile) {
  const payload: Record<string, unknown> = {
    name: p.name.trim().slice(0, 100) || 'Student',
    username: normalizeUsername(p.username) || 'student',
    email: p.email.trim().slice(0, 254),
    className: p.className.trim().slice(0, 20) || '12',
    section: p.section.trim().slice(0, 20) || 'A',
    theme: p.theme,
    accent: p.accent,
    textColor: p.textColor,
    motion: p.motion,
    examDates: p.examDates,
  };
  if (p.phone && p.phone.trim()) {
    payload.phone = p.phone.trim().slice(0, 24);
  }
  return payload;
}

function applyThemeAttributes(theme: ThemeMode, accent: AccentColor, textColor: TextColorMode, motion: boolean) {
  const root = document.documentElement;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolvedDark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', resolvedDark);
  root.setAttribute('data-accent', accent);
  root.setAttribute('data-text-color', textColor);
  root.classList.toggle('reduce-motion', !motion);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolvedDark ? '#0B1020' : '#F7F8FC');
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isLocalGuest, setIsLocalGuest] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (new URLSearchParams(window.location.search).get('autostart') === '1') return true;
    return localStorage.getItem(LOCAL_SESSION_KEY) === '1';
  });
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [data, setData] = useState<AppDataState>(() => loadLocalState());
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Apply theme, accent, text color, and motion settings immediately
  useEffect(() => {
    applyThemeAttributes(data.profile.theme, data.profile.accent, data.profile.textColor, data.profile.motion);
    if (data.profile.theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = () =>
        applyThemeAttributes(data.profile.theme, data.profile.accent, data.profile.textColor, data.profile.motion);
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
  }, [data.profile.theme, data.profile.accent, data.profile.textColor, data.profile.motion]);

  // Persist local guest mode state whenever it changes
  useEffect(() => {
    if (isLocalGuest && !firebaseUser) {
      saveLocalState(data);
    }
  }, [data, isLocalGuest, firebaseUser]);

  // Watch Firebase auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setIsLocalGuest(false);
        localStorage.removeItem(LOCAL_SESSION_KEY);
        setIsSyncing(true);
        try {
          const userSnap = await getDoc(doc(db, 'users', user.uid));
          if (!userSnap.exists()) {
            setNeedsOnboarding(true);
            setData((prev) => ({
              ...prev,
              profile: createDefaultProfile({
                uid: user.uid,
                name: user.displayName || 'Student',
                email: user.email || '',
                username: normalizeUsername((user.email || 'student').split('@')[0]),
                isLocalGuest: false,
                emailVerified: user.emailVerified,
              }),
            }));
          } else {
            setNeedsOnboarding(false);
          }
        } catch (err) {
          console.error('Failed to check profile:', err);
        } finally {
          setIsSyncing(false);
        }
      } else {
        setNeedsOnboarding(false);
        if (localStorage.getItem(LOCAL_SESSION_KEY) === '1' || new URLSearchParams(window.location.search).get('autostart') === '1') {
          setData(loadLocalState());
        }
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  // Subscribe to Firestore collections when authenticated and onboarded
  useEffect(() => {
    if (!authReady || !firebaseUser || needsOnboarding) return;
    const uid = firebaseUser.uid;
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            const raw = snap.data() as Partial<UserProfile>;
            setData((prev) => ({
              ...prev,
              profile: {
                ...createDefaultProfile({ uid, email: firebaseUser.email || '', isLocalGuest: false }),
                ...raw,
                uid,
                email: raw.email || firebaseUser.email || '',
                examDates: {
                  ...getDefaultExamDates(),
                  ...(raw.examDates ?? {}),
                },
                isLocalGuest: false,
                emailVerified: firebaseUser.emailVerified,
              },
            }));
          }
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, `users/${uid}`);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'users', uid, 'copies'),
        (snap) => {
          const copies: SubjectCopy[] = snap.docs
            .map((d) => ({ ...(d.data() as Omit<SubjectCopy, 'id'>), id: d.id }))
            .filter((c) => !c.id.startsWith('main-'));
          setData((prev) => ({ ...prev, copies }));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/copies`)
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'users', uid, 'extras'),
        (snap) => {
          const extras: ExtraQuestion[] = snap.docs.map((d) => ({
            ...(d.data() as Omit<ExtraQuestion, 'id'>),
            id: d.id,
          }));
          setData((prev) => ({ ...prev, extras }));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/extras`)
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'users', uid, 'plans'),
        (snap) => {
          const plans: StudyPlan[] = snap.docs.map((d) => ({
            ...(d.data() as Omit<StudyPlan, 'id'>),
            id: d.id,
          }));
          setData((prev) => ({ ...prev, plans }));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/plans`)
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'users', uid, 'sessions'),
        (snap) => {
          const sessions: FocusSession[] = snap.docs.map((d) => ({
            ...(d.data() as Omit<FocusSession, 'id'>),
            id: d.id,
          }));
          setData((prev) => ({ ...prev, sessions }));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/sessions`)
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'users', uid, 'exams'),
        (snap) => {
          const exams: ExamRecord[] = snap.docs.map((d) => ({
            ...(d.data() as Omit<ExamRecord, 'id'>),
            id: d.id,
          }));
          setData((prev) => ({ ...prev, exams }));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/exams`)
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser, needsOnboarding]);

  // Subscribe to ticks subcollections for main copies + custom copies
  const copyIdsKey = useMemo(() => {
    const mainIds = SEED_DATA.subjects.filter((s) => !s.comingSoon).map((s) => mainCopyId(s.id));
    const customIds = data.copies.map((c) => c.id).sort();
    return [...mainIds, ...customIds].join('|');
  }, [data.copies]);

  useEffect(() => {
    if (!authReady || !firebaseUser || needsOnboarding) return;
    const uid = firebaseUser.uid;
    const ids = copyIdsKey.split('|').filter(Boolean);
    const unsubs = ids.map((copyId) =>
      onSnapshot(
        collection(db, 'users', uid, 'copies', copyId, 'ticks'),
        (snap) => {
          const nextMap: Record<string, ChapterTicks> = {};
          snap.docs.forEach((d) => {
            const raw = d.data() as { done?: Record<string, number> };
            nextMap[d.id] = { done: raw.done ?? {} };
          });
          setData((prev) => ({
            ...prev,
            ticks: {
              ...prev.ticks,
              [copyId]: nextMap,
            },
          }));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `users/${uid}/copies/${copyId}/ticks`)
      )
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser, needsOnboarding, copyIdsKey]);

  const enterLocalWorkspace = useCallback(() => {
    localStorage.setItem(LOCAL_SESSION_KEY, '1');
    setIsLocalGuest(true);
    setData(loadLocalState());
    showToast('Using offline local study mode. Sign in anytime to sync across devices.');
  }, [showToast]);

  const signInWithGoogle = useCallback(async () => {
    await signInWithPopup(auth, googleProvider);
  }, []);

  const signInWithIdentifier = useCallback(async (identifier: string, password: string) => {
    const clean = identifier.trim();
    let email = clean;
    if (!clean.includes('@')) {
      const uname = normalizeUsername(clean);
      const snap = await getDoc(doc(db, 'usernames', uname));
      if (!snap.exists()) {
        throw new Error('No account found with that username.');
      }
      email = String(snap.data().email || '');
    }
    await signInWithEmailAndPassword(auth, email, password);
  }, []);

  const signUpWithEmail = useCallback(async (payload: SignUpPayload) => {
    const uname = normalizeUsername(payload.username);
    if (uname.length < 2) throw new Error('Username must be at least 2 characters (letters, numbers, _, .).');

    const existingUname = await getDoc(doc(db, 'usernames', uname));
    if (existingUname.exists()) {
      throw new Error('That username is already taken. Please choose another.');
    }

    const cred = await createUserWithEmailAndPassword(auth, payload.email.trim(), payload.password);
    const uid = cred.user.uid;
    const profile: UserProfile = createDefaultProfile({
      uid,
      name: payload.name.trim(),
      username: uname,
      email: payload.email.trim(),
      phone: payload.phone?.trim() || '',
      className: payload.className.trim() || '12',
      section: payload.section.trim() || 'A',
      isLocalGuest: false,
      emailVerified: false,
    });

    await setDoc(doc(db, 'usernames', uname), { uid, email: payload.email.trim() });
    await setDoc(doc(db, 'users', uid), buildRemoteProfilePayload(profile));
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // Verification email best-effort
    }
    setNeedsOnboarding(false);
    setData((prev) => ({ ...prev, profile }));
    showToast('Account created. Check your inbox for the verification link.');
  }, [showToast]);

  const completeGoogleOnboarding = useCallback(
    async (payload: { username: string; className: string; section: string; name?: string }) => {
      const user = auth.currentUser;
      if (!user) throw new Error('Not signed in.');
      const uname = normalizeUsername(payload.username);
      if (uname.length < 2) throw new Error('Username must be at least 2 characters.');

      const existing = await getDoc(doc(db, 'usernames', uname));
      if (existing.exists() && existing.data().uid !== user.uid) {
        throw new Error('That username is already taken.');
      }

      const profile = createDefaultProfile({
        uid: user.uid,
        name: payload.name?.trim() || user.displayName || 'Student',
        username: uname,
        email: user.email || '',
        className: payload.className.trim() || '12',
        section: payload.section.trim() || 'A',
        isLocalGuest: false,
        emailVerified: user.emailVerified,
      });

      if (!existing.exists()) {
        await setDoc(doc(db, 'usernames', uname), { uid: user.uid, email: user.email || '' });
      }
      await setDoc(doc(db, 'users', user.uid), buildRemoteProfilePayload(profile));
      setNeedsOnboarding(false);
      setData((prev) => ({ ...prev, profile }));
      showToast('Profile ready. Welcome to Hari Examination Tracker!');
    },
    [showToast]
  );

  const sendPasswordReset = useCallback(async (identifierOrEmail: string) => {
    const clean = identifierOrEmail.trim();
    if (!clean) {
      throw new Error('Enter your registered email address or username.');
    }

    let targetEmail = clean;
    if (!clean.includes('@')) {
      const uname = normalizeUsername(clean);
      const snap = await getDoc(doc(db, 'usernames', uname));
      if (!snap.exists()) {
        throw new Error('No account found with that username.');
      }
      targetEmail = String(snap.data().email || '').trim();
      if (!targetEmail) {
        throw new Error('No email address is linked to that username.');
      }
    }

    try {
      await sendPasswordResetEmail(auth, targetEmail, {
        url: `${window.location.origin}/login`,
        handleCodeInApp: false,
      });
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      // If current preview/dev origin is not yet in Firebase Authorized Domains, retry with default Firebase action URL.
      if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri') {
        await sendPasswordResetEmail(auth, targetEmail);
        return;
      }
      if (code === 'auth/invalid-email') {
        throw new Error('Please enter a valid email address.');
      }
      if (code === 'auth/user-not-found') {
        throw new Error('No Email/Password account was found for that email address.');
      }
      if (code === 'auth/too-many-requests') {
        throw new Error('Too many reset requests. Please wait a few minutes and try again.');
      }
      if (code === 'auth/network-request-failed') {
        throw new Error('Network error while sending reset email. Check your internet connection and retry.');
      }
      throw new Error(
        err instanceof Error
          ? err.message
          : 'Could not send the password reset email. Check Firebase Authentication SMTP settings.'
      );
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Please sign in first.');
    await sendEmailVerification(auth.currentUser);
    showToast('Verification link sent to your email.');
  }, [showToast]);

  const changeUserPassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const user = auth.currentUser;
    if (!user || !user.email) throw new Error('Password change is available for email accounts.');
    const cred = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, cred);
    await updatePassword(user, newPassword);
    showToast('Password updated.');
  }, [showToast]);

  const signOutUser = useCallback(async () => {
    if (firebaseUser) {
      await firebaseSignOut(auth);
    }
    setIsLocalGuest(false);
    localStorage.removeItem(LOCAL_SESSION_KEY);
    setNeedsOnboarding(false);
  }, [firebaseUser]);

  const updateProfileSettings = useCallback(
    async (patch: Partial<UserProfile>) => {
      const nextProfile: UserProfile = {
        ...data.profile,
        ...patch,
        examDates: {
          ...data.profile.examDates,
          ...(patch.examDates ?? {}),
        },
      };
      setData((prev) => ({ ...prev, profile: nextProfile }));

      if (firebaseUser && !needsOnboarding) {
        const uid = firebaseUser.uid;
        try {
          if (patch.username && normalizeUsername(patch.username) !== data.profile.username) {
            const newUname = normalizeUsername(patch.username);
            const snap = await getDoc(doc(db, 'usernames', newUname));
            if (snap.exists() && snap.data().uid !== uid) {
              throw new Error('Username already taken.');
            }
            await setDoc(doc(db, 'usernames', newUname), { uid, email: firebaseUser.email || '' });
            if (data.profile.username) {
              await deleteDoc(doc(db, 'usernames', data.profile.username)).catch(() => {});
            }
            nextProfile.username = newUname;
          }
          await setDoc(doc(db, 'users', uid), buildRemoteProfilePayload(nextProfile));
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
        }
      }
    },
    [data.profile, firebaseUser, needsOnboarding]
  );

  const toggleQuestionTick = useCallback(
    async (copyId: string, subject: SubjectId, chapterId: string, questionKey: string, forceValue?: boolean) => {
      const currentDone = Boolean(data.ticks[copyId]?.[chapterId]?.done?.[questionKey]);
      const nextDone = forceValue !== undefined ? forceValue : !currentDone;
      const nowMs = Date.now();

      // Optimistic local state update (instant feedback)
      setData((prev) => {
        const copyMap = { ...(prev.ticks[copyId] ?? {}) };
        const ch = { done: { ...(copyMap[chapterId]?.done ?? {}) } };
        if (nextDone) {
          ch.done[questionKey] = nowMs;
        } else {
          delete ch.done[questionKey];
        }
        copyMap[chapterId] = ch;
        return {
          ...prev,
          ticks: { ...prev.ticks, [copyId]: copyMap },
        };
      });

      if (firebaseUser && !needsOnboarding) {
        const uid = firebaseUser.uid;
        const copyRef = doc(db, 'users', uid, 'copies', copyId);
        const tickRef = doc(db, 'users', uid, 'copies', copyId, 'ticks', chapterId);
        try {
          if (copyId.startsWith('main-')) {
            await setDoc(
              copyRef,
              {
                subject,
                name: 'Main',
                chapterIds: [],
                createdAt: 0,
              },
              { merge: true }
            ).catch(() => {});
          }
          if (nextDone) {
            await setDoc(tickRef, { done: { [questionKey]: nowMs } }, { merge: true });
          } else {
            await updateDoc(tickRef, { [`done.${questionKey}`]: deleteField() });
          }
        } catch (err) {
          // If doc did not exist on delete, safely ignore
          if (!nextDone) return;
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}/copies/${copyId}/ticks/${chapterId}`);
        }
      }
    },
    [data.ticks, firebaseUser, needsOnboarding]
  );

  const addExtraQuestion = useCallback(
    async (payload: { subject: SubjectId; chapterId: string; section?: string; title?: string; name: string }): Promise<ExtraQuestion> => {
      const id = `ext_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const extra: ExtraQuestion = {
        id,
        subject: payload.subject,
        chapterId: payload.chapterId,
        name: payload.name.trim().slice(0, 240),
        createdAt: Date.now(),
        ...(payload.section?.trim() ? { section: payload.section.trim().slice(0, 80) } : {}),
        ...(payload.title?.trim() ? { title: payload.title.trim().slice(0, 120) } : {}),
      };
      setData((prev) => ({ ...prev, extras: [...prev.extras, extra] }));

      if (firebaseUser && !needsOnboarding) {
        const uid = firebaseUser.uid;
        try {
          const { id: _id, ...docData } = extra;
          await setDoc(doc(db, 'users', uid, 'extras', id), docData);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${uid}/extras/${id}`);
        }
      }
      return extra;
    },
    [firebaseUser, needsOnboarding]
  );

  const deleteExtraQuestion = useCallback(
    async (extraId: string) => {
      setData((prev) => ({
        ...prev,
        extras: prev.extras.filter((e) => e.id !== extraId),
      }));
      if (firebaseUser && !needsOnboarding) {
        const uid = firebaseUser.uid;
        try {
          await deleteDoc(doc(db, 'users', uid, 'extras', extraId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/extras/${extraId}`);
        }
      }
    },
    [firebaseUser, needsOnboarding]
  );

  const createSubjectCopy = useCallback(
    async (payload: { subject: SubjectId; name: string; chapterIds: string[] }): Promise<SubjectCopy> => {
      const id = `copy_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const copy: SubjectCopy = {
        id,
        subject: payload.subject,
        name: payload.name.trim().slice(0, 80),
        chapterIds: payload.chapterIds,
        createdAt: Date.now(),
      };
      setData((prev) => ({
        ...prev,
        copies: [...prev.copies, copy],
        ticks: { ...prev.ticks, [id]: {} },
      }));

      if (firebaseUser && !needsOnboarding) {
        const uid = firebaseUser.uid;
        try {
          const { id: _id, ...docData } = copy;
          await setDoc(doc(db, 'users', uid, 'copies', id), docData);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${uid}/copies/${id}`);
        }
      }
      showToast(`Created copy "${copy.name}".`);
      return copy;
    },
    [firebaseUser, needsOnboarding, showToast]
  );

  const renameSubjectCopy = useCallback(
    async (copyId: string, name: string) => {
      const cleanName = name.trim().slice(0, 80);
      if (!cleanName) return;
      const target = data.copies.find((c) => c.id === copyId);
      setData((prev) => ({
        ...prev,
        copies: prev.copies.map((c) => (c.id === copyId ? { ...c, name: cleanName } : c)),
      }));
      if (firebaseUser && !needsOnboarding && target) {
        const uid = firebaseUser.uid;
        try {
          await setDoc(doc(db, 'users', uid, 'copies', copyId), {
            subject: target.subject,
            name: cleanName,
            chapterIds: target.chapterIds,
            createdAt: target.createdAt,
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/copies/${copyId}`);
        }
      }
      showToast('Copy renamed.');
    },
    [data.copies, firebaseUser, needsOnboarding, showToast]
  );

  const deleteSubjectCopy = useCallback(
    async (copyId: string) => {
      setData((prev) => {
        const nextTicks = { ...prev.ticks };
        delete nextTicks[copyId];
        return {
          ...prev,
          copies: prev.copies.filter((c) => c.id !== copyId),
          ticks: nextTicks,
        };
      });
      if (firebaseUser && !needsOnboarding) {
        const uid = firebaseUser.uid;
        try {
          const ticksSnap = await getDocs(collection(db, 'users', uid, 'copies', copyId, 'ticks'));
          const batch = writeBatch(db);
          ticksSnap.docs.forEach((d) => batch.delete(d.ref));
          batch.delete(doc(db, 'users', uid, 'copies', copyId));
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/copies/${copyId}`);
        }
      }
      showToast('Copy deleted.');
    },
    [firebaseUser, needsOnboarding, showToast]
  );

  const saveStudyPlan = useCallback(
    async (planInput: Omit<StudyPlan, 'id' | 'createdAt'> & { id?: string }): Promise<StudyPlan> => {
      const existing = planInput.id ? data.plans.find((p) => p.id === planInput.id) : undefined;
      const id = existing?.id ?? `plan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const plan: StudyPlan = {
        id,
        date: planInput.date,
        title: planInput.title.trim().slice(0, 120),
        subjects: planInput.subjects,
        description: planInput.description.trim().slice(0, 600),
        items: planInput.items,
        createdAt: existing?.createdAt ?? Date.now(),
        ...(planInput.start ? { start: planInput.start } : {}),
        ...(planInput.end ? { end: planInput.end } : {}),
      };

      setData((prev) => {
        const has = prev.plans.some((p) => p.id === id);
        return {
          ...prev,
          plans: has ? prev.plans.map((p) => (p.id === id ? plan : p)) : [...prev.plans, plan],
        };
      });

      if (firebaseUser && !needsOnboarding) {
        const uid = firebaseUser.uid;
        try {
          const { id: _id, ...docData } = plan;
          await setDoc(doc(db, 'users', uid, 'plans', id), docData);
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}/plans/${id}`);
        }
      }
      return plan;
    },
    [data.plans, firebaseUser, needsOnboarding]
  );

  const deleteStudyPlan = useCallback(
    async (planId: string) => {
      setData((prev) => ({
        ...prev,
        plans: prev.plans.filter((p) => p.id !== planId),
      }));
      if (firebaseUser && !needsOnboarding) {
        const uid = firebaseUser.uid;
        try {
          await deleteDoc(doc(db, 'users', uid, 'plans', planId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/plans/${planId}`);
        }
      }
      showToast('Plan deleted.');
    },
    [firebaseUser, needsOnboarding, showToast]
  );

  const togglePlanItem = useCallback(
    async (planId: string, itemIndex: number, done: boolean, alsoTickSubject: boolean) => {
      const plan = data.plans.find((p) => p.id === planId);
      if (!plan || !plan.items[itemIndex]) return;
      const targetItem = plan.items[itemIndex];
      const updatedItems = plan.items.map((it, idx) => (idx === itemIndex ? { ...it, done } : it));
      await saveStudyPlan({ ...plan, items: updatedItems });
      if (alsoTickSubject) {
        await toggleQuestionTick(
          mainCopyId(targetItem.subject),
          targetItem.subject,
          targetItem.chapterId,
          targetItem.key,
          done
        );
      }
    },
    [data.plans, saveStudyPlan, toggleQuestionTick]
  );

  const reschedulePlanItem = useCallback(
    async (sourcePlanId: string, itemIndex: number, targetDate: string) => {
      const source = data.plans.find((p) => p.id === sourcePlanId);
      if (!source || !source.items[itemIndex]) return;
      const item = { ...source.items[itemIndex], done: false };
      const updatedSourceItems = source.items.filter((_, idx) => idx !== itemIndex);
      await saveStudyPlan({ ...source, items: updatedSourceItems });

      const existingCarry = data.plans.find(
        (p) => p.date === targetDate && p.id !== sourcePlanId && p.title === `Carried forward (${targetDate})`
      );
      if (existingCarry) {
        await saveStudyPlan({
          ...existingCarry,
          subjects: Array.from(new Set([...existingCarry.subjects, item.subject])),
          items: [...existingCarry.items, item],
        });
      } else {
        await saveStudyPlan({
          date: targetDate,
          title: `Carried forward (${targetDate})`,
          subjects: [item.subject],
          description: `Moved from ${source.title} (${source.date}).`,
          items: [item],
        });
      }
      showToast(`Moved to ${targetDate}.`);
    },
    [data.plans, saveStudyPlan, showToast]
  );

  const addFocusSession = useCallback(
    async (sessionInput: Omit<FocusSession, 'id'>): Promise<FocusSession> => {
      const id = `ses_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const session: FocusSession = {
        id,
        date: sessionInput.date,
        mode: sessionInput.mode,
        minutes: Math.max(1, Math.round(sessionInput.minutes)),
        startedAt: sessionInput.startedAt,
        ...(sessionInput.questionCount !== undefined ? { questionCount: sessionInput.questionCount } : {}),
      };
      setData((prev) => ({ ...prev, sessions: [session, ...prev.sessions] }));
      if (firebaseUser && !needsOnboarding) {
        const uid = firebaseUser.uid;
        try {
          const { id: _id, ...docData } = session;
          await setDoc(doc(db, 'users', uid, 'sessions', id), docData);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${uid}/sessions/${id}`);
        }
      }
      showToast(`Saved ${session.minutes}m focus session.`);
      return session;
    },
    [firebaseUser, needsOnboarding, showToast]
  );

  const saveExamRecord = useCallback(
    async (recordInput: Omit<ExamRecord, 'id' | 'createdAt'> & { id?: string }): Promise<ExamRecord> => {
      const existing = recordInput.id ? data.exams.find((e) => e.id === recordInput.id) : undefined;
      const id = existing?.id ?? `exam_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const record: ExamRecord = {
        id,
        name: recordInput.name.trim().slice(0, 100),
        month: recordInput.month,
        max: recordInput.max,
        marks: recordInput.marks,
        total: recordInput.total,
        createdAt: existing?.createdAt ?? Date.now(),
      };
      setData((prev) => {
        const has = prev.exams.some((e) => e.id === id);
        return {
          ...prev,
          exams: has ? prev.exams.map((e) => (e.id === id ? record : e)) : [...prev.exams, record],
        };
      });
      if (firebaseUser && !needsOnboarding) {
        const uid = firebaseUser.uid;
        try {
          const { id: _id, ...docData } = record;
          await setDoc(doc(db, 'users', uid, 'exams', id), docData);
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}/exams/${id}`);
        }
      }
      showToast(existing ? 'Exam record updated.' : 'Exam record saved.');
      return record;
    },
    [data.exams, firebaseUser, needsOnboarding, showToast]
  );

  const deleteExamRecord = useCallback(
    async (examId: string) => {
      setData((prev) => ({
        ...prev,
        exams: prev.exams.filter((e) => e.id !== examId),
      }));
      if (firebaseUser && !needsOnboarding) {
        const uid = firebaseUser.uid;
        try {
          await deleteDoc(doc(db, 'users', uid, 'exams', examId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `users/${uid}/exams/${examId}`);
        }
      }
      showToast('Exam record deleted.');
    },
    [firebaseUser, needsOnboarding, showToast]
  );

  const savePushToken = useCallback(
    async (token: string) => {
      if (!firebaseUser || needsOnboarding) return;
      const uid = firebaseUser.uid;
      const safeId = token.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
      await setDoc(doc(db, 'users', uid, 'tokens', safeId), { createdAt: Date.now() });
    },
    [firebaseUser, needsOnboarding]
  );

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'Hari Examination Tracker',
        data,
      },
      null,
      2
    );
  }, [data]);

  const deleteEntireAccount = useCallback(
    async (password?: string) => {
      const uid = firebaseUser?.uid ?? data.profile.uid;
      await clearUserMusicTracks(uid).catch(() => {});

      if (!firebaseUser) {
        clearLocalState();
        localStorage.removeItem(LOCAL_SESSION_KEY);
        setIsLocalGuest(false);
        setData(createInitialLocalStateSafe());
        showToast('Local workspace data cleared.');
        return;
      }

      // Re-authenticate before destructive deletion
      const usesPassword = firebaseUser.providerData.some((p) => p.providerId === 'password');
      if (usesPassword && firebaseUser.email) {
        if (!password) throw new Error('Please enter your password to confirm deletion.');
        const cred = EmailAuthProvider.credential(firebaseUser.email, password);
        await reauthenticateWithCredential(firebaseUser, cred);
      } else {
        await reauthenticateWithPopup(firebaseUser, googleProvider);
      }

      // Cascade delete subcollections
      const copiesSnap = await getDocs(collection(db, 'users', firebaseUser.uid, 'copies'));
      for (const copyDoc of copiesSnap.docs) {
        const ticksSnap = await getDocs(collection(db, 'users', firebaseUser.uid, 'copies', copyDoc.id, 'ticks'));
        const batch = writeBatch(db);
        ticksSnap.docs.forEach((d) => batch.delete(d.ref));
        batch.delete(copyDoc.ref);
        await batch.commit();
      }

      const subNames = ['extras', 'plans', 'sessions', 'exams', 'tokens'];
      for (const name of subNames) {
        const snap = await getDocs(collection(db, 'users', firebaseUser.uid, name));
        if (!snap.empty) {
          const batch = writeBatch(db);
          snap.docs.forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      }

      if (data.profile.username) {
        await deleteDoc(doc(db, 'usernames', normalizeUsername(data.profile.username))).catch(() => {});
      }
      await deleteDoc(doc(db, 'users', firebaseUser.uid)).catch(() => {});
      await deleteUser(firebaseUser);
      clearLocalState();
      localStorage.removeItem(LOCAL_SESSION_KEY);
      setIsLocalGuest(false);
      setNeedsOnboarding(false);
      showToast('Account and all data permanently deleted.');
    },
    [firebaseUser, data.profile.uid, data.profile.username, showToast]
  );

  const value: AppContextValue = {
    authReady,
    firebaseUser,
    needsOnboarding,
    isLocalGuest,
    isAuthenticated: Boolean(firebaseUser && !needsOnboarding) || isLocalGuest,
    isSyncing,
    data,
    enterLocalWorkspace,
    signInWithGoogle,
    signInWithIdentifier,
    signUpWithEmail,
    completeGoogleOnboarding,
    sendPasswordReset,
    resendVerificationEmail,
    changeUserPassword,
    signOutUser,
    updateProfileSettings,
    toggleQuestionTick,
    addExtraQuestion,
    deleteExtraQuestion,
    createSubjectCopy,
    renameSubjectCopy,
    deleteSubjectCopy,
    saveStudyPlan,
    deleteStudyPlan,
    togglePlanItem,
    reschedulePlanItem,
    addFocusSession,
    saveExamRecord,
    deleteExamRecord,
    savePushToken,
    exportBackupJson,
    deleteEntireAccount,
    toast,
    showToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

function createInitialLocalStateSafe(): AppDataState {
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

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
