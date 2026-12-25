import { lazy, Suspense, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Eye, EyeOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { FlipCountdown } from '../components/ui/FlipCountdown';
import { SEED_DATA } from '../lib/localStore';

const LoginSceneCanvas = lazy(() => import('../components/three/LoginSceneCanvas'));

type AuthTab = 'signin' | 'signup' | 'forgot';

export function LoginPage() {
  const {
    data,
    needsOnboarding,
    signInWithGoogle,
    signInWithIdentifier,
    signUpWithEmail,
    completeGoogleOnboarding,
    sendPasswordReset,
    enterLocalWorkspace,
  } = useApp();
  const navigate = useNavigate();

  const [tab, setTab] = useState<AuthTab>('signin');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [showPwd, setShowPwd] = useState(false);

  // Sign-in form
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Sign-up form
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [className, setClassName] = useState('12');
  const [section, setSection] = useState('A');
  const [phone, setPhone] = useState('');

  // Onboarding (Google first-time)
  const [obUsername, setObUsername] = useState(data.profile.username || '');
  const [obClass, setObClass] = useState('12');
  const [obSection, setObSection] = useState('A');

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!identifier.trim() || !password) {
      setError('Enter your username or email and password.');
      return;
    }
    setBusy(true);
    try {
      await signInWithIdentifier(identifier, password);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!name.trim() || !username.trim() || !email.trim() || password.length < 6) {
      setError('Fill in name, username, email, and a password of at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      await signUpWithEmail({ name, username, email, password, className, section, phone });
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!email.trim()) {
      setError('Enter your registered email address or username to receive a reset link.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordReset(email);
      setInfo(
        'Reset link requested. Note: Firebase sends a reset link (not a 6-digit OTP code). Check Inbox, Spam/Junk, and Promotions. If nothing arrives, make sure this account uses Email & Password (not Google Sign-In only) and verify your Custom SMTP uses a 16-character Gmail App Password.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset email.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleOnboarding = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!obUsername.trim()) {
      setError('Please choose a username.');
      return;
    }
    setBusy(true);
    try {
      await completeGoogleOnboarding({
        username: obUsername,
        className: obClass,
        section: obSection,
      });
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete profile.');
    } finally {
      setBusy(false);
    }
  };

  if (needsOnboarding) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)] p-4">
        <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 shadow-2xl">
          <h1 className="text-2xl font-bold text-[var(--text)]">Complete your profile</h1>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">
            Choose a username, class, and section to finish setting up your tracker.
          </p>
          <form onSubmit={handleOnboarding} className="mt-6 space-y-4">
            <div>
              <label htmlFor="ob-username" className="block text-sm font-medium text-[var(--text)] mb-1.5">
                Username
              </label>
              <input
                id="ob-username"
                value={obUsername}
                onChange={(e) => setObUsername(e.target.value)}
                required
                placeholder="hari.12a"
                className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px] text-[var(--text)]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ob-class" className="block text-sm font-medium text-[var(--text)] mb-1.5">
                  Class
                </label>
                <input
                  id="ob-class"
                  value={obClass}
                  onChange={(e) => setObClass(e.target.value)}
                  required
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px] text-[var(--text)]"
                />
              </div>
              <div>
                <label htmlFor="ob-section" className="block text-sm font-medium text-[var(--text)] mb-1.5">
                  Section
                </label>
                <input
                  id="ob-section"
                  value={obSection}
                  onChange={(e) => setObSection(e.target.value)}
                  required
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px] text-[var(--text)]"
                />
              </div>
            </div>
            {error && <p className="text-sm text-red-500">{error}</p>}
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] w-full rounded-xl bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
            >
              {busy ? 'Saving...' : 'Save and continue'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] grid lg:grid-cols-2 items-stretch">
      {/* Left showcase panel with 3D floating books & atom */}
      <div className="hidden lg:flex flex-col justify-between p-12 border-r border-[var(--border)] relative overflow-hidden">
        <div>
          <div className="flex items-center gap-2.5 text-[var(--text)]">
            <BookOpen className="w-6 h-6 text-[var(--accent)]" />
            <span className="text-lg font-bold tracking-tight">Hari Examination Tracker</span>
          </div>
          <h1 className="mt-8 text-4xl font-bold leading-tight tracking-tight text-balance max-w-md">
            Track every Class 12 chapter, question, and revision pass.
          </h1>
          <p className="mt-4 text-base text-[var(--text-muted)] max-w-md leading-relaxed">
            Built for Tamil Nadu State Board Class 12 (2027). Offline-ready question grids, custom revision copies, daily plans, focus timer, and private exam records.
          </p>
        </div>

        <div className="my-6 h-[290px] w-full relative">
          {data.profile.motion ? (
            <Suspense fallback={<div className="w-full h-full rounded-2xl bg-[var(--surface)]/40" />}>
              <LoginSceneCanvas />
            </Suspense>
          ) : (
            <div className="w-full h-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center">
              <BookOpen className="w-16 h-16 text-[var(--accent)] opacity-70" />
            </div>
          )}
        </div>

        <div className="max-w-sm">
          <FlipCountdown targetIso={SEED_DATA.firstPaperDate} compact label="First Board Paper · 3 Mar 2027, 10:00 AM IST" />
        </div>
      </div>

      {/* Right auth form panel */}
      <div className="flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-md">
          <div className="lg:hidden mb-6">
            <div className="flex items-center gap-2 text-[var(--text)]">
              <BookOpen className="w-5 h-5 text-[var(--accent)]" />
              <span className="text-base font-bold">Hari Examination Tracker</span>
            </div>
            <p className="mt-1 text-sm text-[var(--text-muted)]">TN Class 12 · 2027 Board Exam Companion</p>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 shadow-xl">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-elevated)] mb-6" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signin'}
                onClick={() => {
                  setTab('signin');
                  setError('');
                  setInfo('');
                }}
                className={`flex-1 min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  tab === 'signin' ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm' : 'text-[var(--text-muted)]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signup'}
                onClick={() => {
                  setTab('signup');
                  setError('');
                  setInfo('');
                }}
                className={`flex-1 min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  tab === 'signup' ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm' : 'text-[var(--text-muted)]'
                }`}
              >
                Create account
              </button>
            </div>

            {tab === 'signin' && (
              <form onSubmit={handleSignIn} className="space-y-4">
                <div>
                  <label htmlFor="signin-id" className="block text-sm font-medium mb-1.5">
                    Username or email
                  </label>
                  <input
                    id="signin-id"
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="you@example.com or username"
                    autoComplete="username"
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px] text-[var(--text)]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="signin-pwd" className="text-sm font-medium">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (identifier.trim() && !email.trim()) {
                          setEmail(identifier.trim());
                        }
                        setTab('forgot');
                        setError('');
                        setInfo('');
                      }}
                      className="text-xs font-medium text-[var(--accent)] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="signin-pwd"
                      type={showPwd ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 pr-11 text-[15px] text-[var(--text)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((v) => !v)}
                      aria-label={showPwd ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-[var(--text-muted)]"
                    >
                      {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {error && <p className="text-sm text-red-500">{error}</p>}
                {info && <p className="text-sm text-teal-500">{info}</p>}

                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] w-full rounded-xl bg-[var(--accent)] px-4 text-[15px] font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
                >
                  {busy ? 'Signing in...' : 'Sign in'}
                </button>

                <button
                  type="button"
                  onClick={() => void handleGoogle()}
                  disabled={busy}
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 text-[15px] font-medium text-[var(--text)] hover:bg-[var(--bg)] transition-colors"
                >
                  Continue with Google
                </button>
              </form>
            )}

            {tab === 'signup' && (
              <form onSubmit={handleSignUp} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="su-name" className="block text-sm font-medium mb-1">
                      Full name
                    </label>
                    <input
                      id="su-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-[15px]"
                    />
                  </div>
                  <div>
                    <label htmlFor="su-username" className="block text-sm font-medium mb-1">
                      Username
                    </label>
                    <input
                      id="su-username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="hari_12"
                      required
                      className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-[15px]"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="su-email" className="block text-sm font-medium mb-1">
                    Email
                  </label>
                  <input
                    id="su-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-[15px]"
                  />
                </div>
                <div>
                  <label htmlFor="su-pwd" className="block text-sm font-medium mb-1">
                    Password (min 6 chars)
                  </label>
                  <input
                    id="su-pwd"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-[15px]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label htmlFor="su-class" className="block text-sm font-medium mb-1">
                      Class
                    </label>
                    <input
                      id="su-class"
                      value={className}
                      onChange={(e) => setClassName(e.target.value)}
                      required
                      className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-[15px]"
                    />
                  </div>
                  <div>
                    <label htmlFor="su-sec" className="block text-sm font-medium mb-1">
                      Section
                    </label>
                    <input
                      id="su-sec"
                      value={section}
                      onChange={(e) => setSection(e.target.value)}
                      required
                      className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-[15px]"
                    />
                  </div>
                  <div>
                    <label htmlFor="su-phone" className="block text-sm font-medium mb-1">
                      Phone (opt)
                    </label>
                    <input
                      id="su-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-[15px]"
                    />
                  </div>
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  Username sign-in looks up the email linked to a username. Avoid sharing your username if you want your email kept private. Phone number is profile-only.
                </p>
                {error && <p className="text-sm text-red-500">{error}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] w-full rounded-xl bg-[var(--accent)] px-4 text-[15px] font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
                >
                  {busy ? 'Creating...' : 'Create account'}
                </button>
              </form>
            )}

            {tab === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-4">
                <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                  Enter your registered email or username. Firebase will email you a <strong className="text-[var(--text)]">password reset link</strong> (not a 6-digit OTP code).
                </p>
                <div>
                  <label htmlFor="fp-email" className="block text-sm font-medium mb-1.5">
                    Email or username
                  </label>
                  <input
                    id="fp-email"
                    type="text"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com or username"
                    autoComplete="username"
                    required
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
                  />
                </div>
                {error && <p className="text-sm text-red-500">{error}</p>}
                {info && <p className="text-sm leading-relaxed text-teal-600 dark:text-teal-400">{info}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] w-full rounded-xl bg-[var(--accent)] font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                >
                  {busy ? 'Sending...' : 'Send reset link'}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('signin')}
                  className="w-full text-center text-sm text-[var(--text-muted)] hover:text-[var(--text)]"
                >
                  Back to sign in
                </button>
              </form>
            )}

            <div className="mt-6 pt-5 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => {
                  enterLocalWorkspace();
                  navigate('/');
                }}
                className="min-h-[44px] w-full flex items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--accent)] transition-colors"
              >
                <span>Open offline workspace (no login)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
