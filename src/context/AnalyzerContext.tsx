import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { analyzerApi, type AnalyzerStateResponse } from '../lib/analyzerApi';
import type { AnalyzerRole } from '../types/analyzer';

interface AnalyzerContextValue {
  state: AnalyzerStateResponse | null;
  loading: boolean;
  error: string | null;
  busy: boolean;
  notice: string | null;
  effectiveRole: AnalyzerRole;
  canEdit: boolean;
  isAdmin: boolean;
  refresh: () => Promise<void>;
  recalculate: () => Promise<void>;
  clearNotice: () => void;
  setNotice: (msg: string) => void;
}

const AnalyzerContext = createContext<AnalyzerContextValue | null>(null);

export function AnalyzerProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AnalyzerStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNoticeRaw] = useState<string | null>(null);

  const setNotice = useCallback((msg: string) => {
    setNoticeRaw(msg);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNoticeRaw(null), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const next = await analyzerApi.getState();
      setState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach analyzer server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const recalculate = useCallback(async () => {
    setBusy(true);
    try {
      const res = await analyzerApi.recalculate();
      await refresh();
      setNotice(`Recalculated ${res.appearancesCount} appearances and ${res.repeatGroupsCount} repeat groups.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to recalculate analysis.');
    } finally {
      setBusy(false);
    }
  }, [refresh, setNotice]);

  const effectiveRole: AnalyzerRole = state?.currentUser?.role ?? 'student';
  const canEdit = effectiveRole === 'admin' || effectiveRole === 'teacher';
  const isAdmin = effectiveRole === 'admin';

  return (
    <AnalyzerContext.Provider
      value={{
        state,
        loading,
        error,
        busy,
        notice,
        effectiveRole,
        canEdit,
        isAdmin,
        refresh,
        recalculate,
        clearNotice: () => setNoticeRaw(null),
        setNotice,
      }}
    >
      {children}
    </AnalyzerContext.Provider>
  );
}

export function useAnalyzer() {
  const ctx = useContext(AnalyzerContext);
  if (!ctx) throw new Error('useAnalyzer must be used inside AnalyzerProvider');
  return ctx;
}
