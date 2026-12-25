import { useEffect, useState, type FormEvent } from 'react';
import { Save, UserPlus } from 'lucide-react';
import { useAnalyzer } from '../../context/AnalyzerContext';
import { analyzerApi } from '../../lib/analyzerApi';
import type { AnalyzerRole, ThinkingLevel } from '../../types/analyzer';
import { AnalyzerHeader, AnalyzerLoading } from './AnalyzerUi';

export function AnalyzerSettingsPage() {
  const { state, loading, isAdmin, refresh, setNotice } = useAnalyzer();
  const [flashModel, setFlashModel] = useState('gemini-helium');
  const [proModel, setProModel] = useState('gemini-helium');
  const [flashThinkingLevel, setFlashThinkingLevel] = useState<ThinkingLevel>('low');
  const [proThinkingLevel, setProThinkingLevel] = useState<ThinkingLevel>('high');
  const [autoReanalyzeOnUpload, setAutoReanalyzeOnUpload] = useState(true);
  const [strictSyllabusMapping, setStrictSyllabusMapping] = useState(true);

  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<AnalyzerRole>('teacher');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!state) return;
    setFlashModel(state.modelConfig.flashModel);
    setProModel(state.modelConfig.proModel);
    setFlashThinkingLevel(state.modelConfig.flashThinkingLevel);
    setProThinkingLevel(state.modelConfig.proThinkingLevel);
    setAutoReanalyzeOnUpload(state.modelConfig.autoReanalyzeOnUpload);
    setStrictSyllabusMapping(state.modelConfig.strictSyllabusMapping);
  }, [state]);

  if (loading || !state) return <AnalyzerLoading />;

  const saveModels = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await analyzerApi.updateConfig({
        flashModel,
        proModel,
        flashThinkingLevel,
        proThinkingLevel,
        autoReanalyzeOnUpload,
        strictSyllabusMapping,
      });
      setNotice('Saved AI model configuration.');
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update configuration.');
    }
  };

  const addUser = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await analyzerApi.createUser({
        name: newUserName,
        email: newUserEmail,
        role: newUserRole,
      });
      setNewUserName('');
      setNewUserEmail('');
      setNotice('Added user role entry.');
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add user.');
    }
  };

  const updateUserRole = async (id: string, role: AnalyzerRole) => {
    setErrorMsg(null);
    try {
      await analyzerApi.updateUser(id, { role });
      setNotice('Updated user role.');
      await refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update role.');
    }
  };

  return (
    <div className="space-y-6">
      <AnalyzerHeader
        title="Analyzer Settings & Roles"
        subtitle="Configure Gemini Flash / Pro model IDs and manage Administrator, Teacher, and Student permissions"
      />

      {errorMsg && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* AI Model Configuration (NO API key input UI) */}
      <form onSubmit={saveModels} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[var(--text)]">Gemini Model Configuration</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Model names can be swapped anytime without changing code. API keys stay strictly on the server via Secrets (
            {state.modelConfig.geminiApiKeyConfigured ? 'GEMINI_API_KEY detected' : 'GEMINI_API_KEY not configured yet'}).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-medium text-[var(--text-muted)]">Bulk Extraction Model (Flash role)</label>
            <input
              type="text"
              value={flashModel}
              disabled={!isAdmin}
              onChange={(e) => setFlashModel(e.target.value)}
              className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-mono-num text-[var(--text)] disabled:opacity-60"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[var(--text-muted)]">Extraction Thinking Level</label>
            <select
              value={flashThinkingLevel}
              disabled={!isAdmin}
              onChange={(e) => setFlashThinkingLevel(e.target.value as ThinkingLevel)}
              className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] disabled:opacity-60"
            >
              <option value="minimal">minimal</option>
              <option value="low">low (recommended for bulk extraction)</option>
              <option value="medium">medium</option>
              <option value="high">high</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-[var(--text-muted)]">Reasoning & Matching Model (Pro role)</label>
            <input
              type="text"
              value={proModel}
              disabled={!isAdmin}
              onChange={(e) => setProModel(e.target.value)}
              className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-mono-num text-[var(--text)] disabled:opacity-60"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[var(--text-muted)]">Reasoning Thinking Level</label>
            <select
              value={proThinkingLevel}
              disabled={!isAdmin}
              onChange={(e) => setProThinkingLevel(e.target.value as ThinkingLevel)}
              className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text)] disabled:opacity-60"
            >
              <option value="minimal">minimal</option>
              <option value="low">low</option>
              <option value="medium">medium</option>
              <option value="high">high (recommended for similarity & chat)</option>
            </select>
          </div>
        </div>

        <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2 text-[var(--text)]">
            <input
              type="checkbox"
              disabled={!isAdmin}
              checked={autoReanalyzeOnUpload}
              onChange={(e) => setAutoReanalyzeOnUpload(e.target.checked)}
            />
            <span>Automatically run incremental repeat comparison when a new PDF is extracted</span>
          </label>
          <label className="flex items-center gap-2 text-[var(--text)]">
            <input
              type="checkbox"
              disabled={!isAdmin}
              checked={strictSyllabusMapping}
              onChange={(e) => setStrictSyllabusMapping(e.target.checked)}
            />
            <span>Restrict AI chapter mapping strictly to configured syllabus chapters</span>
          </label>
        </div>

        {isAdmin && (
          <button
            type="submit"
            className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            <Save className="w-4 h-4" />
            <span>Save Model Settings</span>
          </button>
        )}
      </form>

      {/* Role Management */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[var(--text)]">User Roles & Access Control</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Administrators manage settings, subjects, and roles. Teachers upload/process papers, edit questions, and confirm repeats. Students have read-only analysis, chatbot, and export access.
          </p>
        </div>

        {isAdmin && (
          <form onSubmit={addUser} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              placeholder="Full name"
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              className="sm:col-span-4 min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm"
            />
            <input
              type="email"
              placeholder="Email address"
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              className="sm:col-span-4 min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm"
            />
            <select
              value={newUserRole}
              onChange={(e) => setNewUserRole(e.target.value as AnalyzerRole)}
              className="sm:col-span-2 min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-sm"
            >
              <option value="teacher">Teacher</option>
              <option value="student">Student</option>
              <option value="admin">Admin</option>
            </select>
            <button
              type="submit"
              className="sm:col-span-2 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 text-sm font-semibold text-white"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add</span>
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border)] text-xs text-[var(--text-muted)]">
              <tr>
                <th className="pb-2 pr-3 font-medium">Name</th>
                <th className="pb-2 pr-3 font-medium">Email</th>
                <th className="pb-2 font-medium">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {state.users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-3 font-medium text-[var(--text)]">{u.name}</td>
                  <td className="py-2.5 pr-3 text-[var(--text-muted)]">{u.email}</td>
                  <td className="py-2.5">
                    {isAdmin ? (
                      <select
                        value={u.role}
                        onChange={(e) => void updateUserRole(u.id, e.target.value as AnalyzerRole)}
                        className="min-h-[34px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs capitalize"
                      >
                        <option value="admin">admin</option>
                        <option value="teacher">teacher</option>
                        <option value="student">student</option>
                      </select>
                    ) : (
                      <span className="capitalize text-xs font-medium text-[var(--text)]">{u.role}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
