import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, FileUp, RefreshCw, X } from 'lucide-react';
import { useAnalyzer } from '../../context/AnalyzerContext';

export function AnalyzerHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle: string;
  actions?: ReactNode;
}) {
  const { state, busy, error, notice, clearNotice, canEdit, effectiveRole, recalculate } = useAnalyzer();

  return (
    <div className="space-y-4 mb-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text)]">{title}</h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {subtitle}
            {state?.lastRecalculatedAt && (
              <>
                {' · '}
                <span className="tabular-nums">
                  Updated {new Date(state.lastRecalculatedAt).toLocaleDateString()}
                </span>
              </>
            )}
            {' · '}
            <span className="capitalize">{effectiveRole} view</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actions}
          {canEdit && (
            <button
              type="button"
              onClick={() => void recalculate()}
              disabled={busy}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-elevated)] disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
              <span>Recalculate</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span className="flex-1">{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2.5 rounded-xl border border-teal-500/30 bg-teal-500/10 px-4 py-2.5 text-sm text-teal-800 dark:text-teal-200"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="truncate">{notice}</span>
          </div>
          <button
            type="button"
            onClick={clearNotice}
            aria-label="Dismiss message"
            className="p-1 rounded-lg hover:bg-black/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

export function AnalyzerEmptyState({
  title,
  description,
  showImportButton = true,
}: {
  title: string;
  description: string;
  showImportButton?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
        <FileUp className="w-5 h-5" />
      </div>
      <h2 className="text-lg font-semibold text-[var(--text)]">{title}</h2>
      <p className="mx-auto mt-1.5 max-w-lg text-sm leading-relaxed text-[var(--text-muted)]">{description}</p>
      {showImportButton && (
        <div className="mt-5">
          <Link
            to="/analyzer/import"
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] transition-colors"
          >
            <FileUp className="w-4 h-4" />
            <span>Import Question Papers (PDF)</span>
          </Link>
        </div>
      )}
    </div>
  );
}

export function AnalyzerLoading() {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center text-sm text-[var(--text-muted)]">
      Loading exam paper analyzer...
    </div>
  );
}

export function formatExamTypeLabel(examType: string): string {
  switch (examType) {
    case 'public':
      return 'Public Exam';
    case 'half_yearly':
      return 'Half-Yearly';
    case 'quarterly':
      return 'Quarterly';
    case 'revision':
      return 'Revision';
    case 'supplementary':
      return 'Supplementary';
    case 'model':
      return 'Model Paper';
    case 'unit_test':
      return 'Unit Test';
    default:
      return 'Other';
  }
}

export function formatStatusText(status: string): string {
  switch (status) {
    case 'uploaded':
      return 'Ready to process';
    case 'queued':
      return 'Queued';
    case 'extracting':
      return 'Extracting PDF';
    case 'classifying':
      return 'Classifying';
    case 'matching':
      return 'Matching repeats';
    case 'completed':
      return 'Completed';
    case 'needs_review':
      return 'Needs review';
    case 'failed':
      return 'Failed';
    default:
      return status;
  }
}

export function getStatusColorClass(status: string): string {
  switch (status) {
    case 'completed':
    case 'verified':
    case 'matched':
    case 'confirmed':
      return 'text-teal-700 dark:text-teal-300';
    case 'needs_review':
    case 'pending':
    case 'unconfirmed':
    case 'auto':
      return 'text-amber-700 dark:text-amber-300';
    case 'failed':
    case 'mismatch':
    case 'rejected':
    case 'flagged':
      return 'text-red-700 dark:text-red-300';
    default:
      return 'text-[var(--text-muted)]';
  }
}
