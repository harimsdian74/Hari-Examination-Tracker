import { useState, type FormEvent } from 'react';
import { Bell, Download, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AccentColor, TextColorMode, ThemeMode } from '../types';
import { PWAInstallButton } from '../components/ui/PWAInstallButton';

const ACCENTS: Array<{ id: AccentColor; label: string; hex: string }> = [
  { id: 'blue', label: 'Blue', hex: '#3B82F6' },
  { id: 'purple', label: 'Purple', hex: '#8B5CF6' },
  { id: 'green', label: 'Green', hex: '#10B981' },
  { id: 'orange', label: 'Orange', hex: '#F97316' },
  { id: 'pink', label: 'Pink', hex: '#EC4899' },
];

export function SettingsPage() {
  const {
    data,
    firebaseUser,
    isLocalGuest,
    updateProfileSettings,
    resendVerificationEmail,
    changeUserPassword,
    exportBackupJson,
    deleteEntireAccount,
    showToast,
  } = useApp();

  const [name, setName] = useState(data.profile.name);
  const [username, setUsername] = useState(data.profile.username);
  const [phone, setPhone] = useState(data.profile.phone ?? '');
  const [className, setClassName] = useState(data.profile.className);
  const [section, setSection] = useState(data.profile.section);
  const [saving, setSaving] = useState(false);

  // Password change
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdMsg, setPwdMsg] = useState('');

  // Delete account flow
  const [showDeleteBox, setShowDeleteBox] = useState(false);
  const [deletePwd, setDeletePwd] = useState('');
  const [deleteErr, setDeleteErr] = useState('');
  const [deleting, setDeleting] = useState(false);

  const [notifStatus, setNotifStatus] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const usesPassword = firebaseUser?.providerData.some((p) => p.providerId === 'password') ?? false;

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfileSettings({ name, username, phone, className, section });
      showToast('Profile saved.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setPwdMsg('');
    if (newPwd.length < 6) {
      setPwdMsg('New password must be at least 6 characters.');
      return;
    }
    try {
      await changeUserPassword(currentPwd, newPwd);
      setCurrentPwd('');
      setNewPwd('');
      setPwdMsg('Password updated successfully.');
    } catch (err) {
      setPwdMsg(err instanceof Error ? err.message : 'Unable to update password.');
    }
  };

  const handleRequestNotifications = async () => {
    if (typeof Notification === 'undefined') {
      showToast('Notifications are not supported in this browser.');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifStatus(perm);
    if (perm === 'granted') {
      showToast('Reminder notifications enabled for 6 AM and 6 PM IST.');
    } else {
      showToast('Notification permission was not granted.');
    }
  };

  const handleDownloadBackup = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hari-exam-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Backup downloaded.');
  };

  const handleDeleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    setDeleteErr('');
    setDeleting(true);
    try {
      await deleteEntireAccount(usesPassword ? deletePwd : undefined);
    } catch (err) {
      setDeleteErr(err instanceof Error ? err.message : 'Could not delete account.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">Settings</h1>
        <p className="mt-1 text-[15px] text-[var(--text-muted)]">
          Manage your profile, theme, accents, motion preference, backup, and account.
        </p>
      </div>

      {/* Appearance */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5">
        <h2 className="text-lg font-semibold text-[var(--text)]">Appearance</h2>

        <div>
          <p className="text-sm font-medium mb-2">Theme</p>
          <div className="inline-flex p-1 rounded-xl bg-[var(--surface-elevated)] gap-1">
            {(['dark', 'light', 'system'] as ThemeMode[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => void updateProfileSettings({ theme: t })}
                className={`min-h-[40px] rounded-lg px-4 text-sm font-medium capitalize transition-colors ${
                  data.profile.theme === t
                    ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-sm font-medium mb-2">Accent colour</p>
          <div className="flex flex-wrap gap-2.5">
            {ACCENTS.map((a) => {
              const active = data.profile.accent === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => void updateProfileSettings({ accent: a.id })}
                  className={`min-h-[42px] inline-flex items-center gap-2 rounded-xl border px-3.5 text-sm font-medium transition-colors ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text)]'
                      : 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-muted)]'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full" style={{ backgroundColor: a.hex }} />
                  {a.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="text-sm font-medium mb-2">Text tone</p>
          <div className="flex flex-wrap gap-2">
            {(['default', 'soft', 'warm', 'cool'] as TextColorMode[]).map((tc) => (
              <button
                key={tc}
                type="button"
                onClick={() => void updateProfileSettings({ textColor: tc })}
                className={`min-h-[40px] rounded-xl px-4 text-sm font-medium capitalize border transition-colors ${
                  data.profile.textColor === tc
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text)]'
                    : 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--text-muted)]'
                }`}
              >
                {tc}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center justify-between gap-4 pt-2 border-t border-[var(--border)] cursor-pointer">
          <div>
            <p className="text-sm font-medium text-[var(--text)]">3D and motion</p>
            <p className="text-xs text-[var(--text-muted)]">
              Turn off the 3D Earth cutaway, starfield, smooth jelly scrolling, and depth animations for faster performance and reduced motion.
            </p>
          </div>
          <input
            type="checkbox"
            checked={data.profile.motion}
            onChange={(e) => void updateProfileSettings({ motion: e.target.checked })}
            className="w-5 h-5 accent-[var(--accent)] shrink-0"
          />
        </label>
      </section>

      {/* Profile */}
      <form onSubmit={handleSaveProfile} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
        <h2 className="text-lg font-semibold text-[var(--text)]">Profile</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="st-name" className="block text-sm font-medium mb-1">
              Full name
            </label>
            <input
              id="st-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
            />
          </div>
          <div>
            <label htmlFor="st-user" className="block text-sm font-medium mb-1">
              Username
            </label>
            <input
              id="st-user"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
            />
          </div>
          <div>
            <label htmlFor="st-email" className="block text-sm font-medium mb-1">
              Email
            </label>
            <input
              id="st-email"
              value={data.profile.email || (isLocalGuest ? 'Local offline mode' : '')}
              disabled
              className="min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 text-[15px] text-[var(--text-muted)]"
            />
          </div>
          <div>
            <label htmlFor="st-phone" className="block text-sm font-medium mb-1">
              Phone (optional, profile-only)
            </label>
            <input
              id="st-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
            />
          </div>
          <div>
            <label htmlFor="st-class" className="block text-sm font-medium mb-1">
              Class
            </label>
            <input
              id="st-class"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
            />
          </div>
          <div>
            <label htmlFor="st-sec" className="block text-sm font-medium mb-1">
              Section
            </label>
            <input
              id="st-sec"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save profile'}
          </button>
          {firebaseUser && !firebaseUser.emailVerified && (
            <button
              type="button"
              onClick={() => void resendVerificationEmail()}
              className="min-h-[44px] rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium"
            >
              Resend verification email
            </button>
          )}
        </div>
      </form>

      {/* Password Change (email accounts) */}
      {usesPassword && (
        <form onSubmit={handlePasswordChange} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
          <h2 className="text-lg font-semibold text-[var(--text)]">Change Password</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <input
              type="password"
              aria-label="Current password"
              placeholder="Current password"
              value={currentPwd}
              onChange={(e) => setCurrentPwd(e.target.value)}
              required
              className="min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
            />
            <input
              type="password"
              aria-label="New password"
              placeholder="New password (min 6 chars)"
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              required
              minLength={6}
              className="min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-[15px]"
            />
          </div>
          {pwdMsg && <p className="text-sm text-[var(--text-muted)]">{pwdMsg}</p>}
          <button
            type="submit"
            className="min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-5 text-sm font-semibold"
          >
            Update password
          </button>
        </form>
      )}

      {/* App, Notifications & Backup */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
        <h2 className="text-lg font-semibold text-[var(--text)]">App & Backup</h2>
        <div className="flex flex-wrap gap-3">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => void handleRequestNotifications()}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 text-sm font-medium text-[var(--text)]"
          >
            <Bell className="w-4 h-4" />
            {notifStatus === 'granted' ? 'Notifications enabled' : 'Enable 6 AM / 6 PM reminders'}
          </button>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 text-sm font-medium text-[var(--text)]"
          >
            <Download className="w-4 h-4" />
            Download backup (JSON)
          </button>
        </div>
      </section>

      {/* Delete Account */}
      <section className="rounded-2xl border border-red-500/35 bg-red-500/5 p-6 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-lg font-semibold text-[var(--text)]">
              {isLocalGuest ? 'Clear Local Data' : 'Delete Account'}
            </h2>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Immediately deletes all ticks, copies, extra questions, study plans, focus sessions, exam records, push tokens, and local music files.
            </p>
          </div>
        </div>

        {!showDeleteBox ? (
          <button
            type="button"
            onClick={() => setShowDeleteBox(true)}
            className="min-h-[44px] rounded-xl bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700"
          >
            {isLocalGuest ? 'Clear all local data' : 'Delete my account'}
          </button>
        ) : (
          <form onSubmit={handleDeleteAccount} className="space-y-3 max-w-sm">
            {usesPassword && (
              <div>
                <label htmlFor="del-pwd" className="block text-sm font-medium mb-1">
                  Re-enter password to confirm
                </label>
                <input
                  id="del-pwd"
                  type="password"
                  value={deletePwd}
                  onChange={(e) => setDeletePwd(e.target.value)}
                  required
                  className="min-h-[44px] w-full rounded-xl border border-red-500/40 bg-[var(--bg)] px-3.5 text-[15px]"
                />
              </div>
            )}
            {deleteErr && <p className="text-sm text-red-500">{deleteErr}</p>}
            <div className="flex gap-2.5">
              <button
                type="submit"
                disabled={deleting}
                className="min-h-[44px] rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Confirm permanent delete'}
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteBox(false)}
                className="min-h-[44px] rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
