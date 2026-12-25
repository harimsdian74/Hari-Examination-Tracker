import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  FileText,
  Play,
  RefreshCw,
  Replace,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAnalyzer } from '../../context/AnalyzerContext';
import { analyzerApi } from '../../lib/analyzerApi';
import type { ExamType, UploadedDocument } from '../../types/analyzer';
import { computePaperTotals } from '../../utils/paperAnalytics';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { AnalyzerHeader, AnalyzerLoading, formatExamTypeLabel, formatStatusText, getStatusColorClass } from './AnalyzerUi';

interface PendingFileMeta {
  file: File;
  subjectId: string;
  academicYear: number;
  examType: ExamType;
  paperSet: string;
  sessionLabel: string;
  officialMaxMarks: string;
  officialMaxConfirmed: boolean;
}

function guessYearFromFilename(name: string): number {
  const match = name.match(/\b(19\d{2}|20\d{2})\b/);
  return match ? Number(match[1]) : new Date().getFullYear();
}

export function PaperImportPage() {
  const { state, loading, canEdit, refresh, setNotice } = useAnalyzer();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);

  const [pending, setPending] = useState<PendingFileMeta[]>([]);
  const [uploading, setUploading] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [batchRunning, setBatchRunning] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [deleteDoc, setDeleteDoc] = useState<UploadedDocument | null>(null);
  const [editDoc, setEditDoc] = useState<UploadedDocument | null>(null);
  const [editForm, setEditForm] = useState({
    subjectId: '',
    academicYear: '',
    examType: 'public' as ExamType,
    paperSet: 'Set A',
    sessionLabel: '',
    officialMaxMarks: '',
    officialMaxConfirmed: false,
  });

  if (loading || !state) return <AnalyzerLoading />;

  const addSelectedFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    const defaultSubject = state.subjects.find((s) => s.id === 'physics')?.id ?? state.subjects[0]?.id ?? 'physics';
    const next: PendingFileMeta[] = [];
    for (const file of Array.from(fileList)) {
      if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
        setFeedbackError(`Skipped non-PDF file: ${file.name}`);
        continue;
      }
      next.push({
        file,
        subjectId: defaultSubject,
        academicYear: guessYearFromFilename(file.name),
        examType: 'public',
        paperSet: 'Set A',
        sessionLabel: '',
        officialMaxMarks: '',
        officialMaxConfirmed: false,
      });
    }
    setPending((prev) => [...prev, ...next]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleUploadPending = async () => {
    if (pending.length === 0) return;
    setUploading(true);
    setFeedback(null);
    setFeedbackError(null);
    try {
      const res = await analyzerApi.uploadDocuments(
        pending.map((p) => p.file),
        pending.map((p) => ({
          subjectId: p.subjectId,
          academicYear: Number(p.academicYear) || new Date().getFullYear(),
          examType: p.examType,
          paperSet: p.paperSet || 'Set A',
          sessionLabel: p.sessionLabel,
          officialMaxMarks: p.officialMaxMarks ? Number(p.officialMaxMarks) : null,
          officialMaxConfirmed: p.officialMaxConfirmed,
        }))
      );
      const msgs: string[] = [];
      if (res.created.length > 0) msgs.push(`Uploaded ${res.created.length} PDF paper${res.created.length === 1 ? '' : 's'}.`);
      if (res.duplicates.length > 0) {
        msgs.push(
          `Skipped ${res.duplicates.length} duplicate${res.duplicates.length === 1 ? '' : 's'} (matching SHA-256: ${res.duplicates.map((d) => d.fileName).join(', ')}).`
        );
      }
      if (res.rejected.length > 0) {
        setFeedbackError(res.rejected.map((r) => `${r.fileName}: ${r.reason}`).join(' | '));
      }
      setFeedback(msgs.join(' '));
      setPending([]);
      await refresh();
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleProcessOne = async (docId: string) => {
    setProcessingId(docId);
    setFeedbackError(null);
    try {
      await analyzerApi.processDocument(docId);
      setNotice('Extraction and repeat comparison completed.');
      await refresh();
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Processing failed.');
      await refresh();
    } finally {
      setProcessingId(null);
    }
  };

  const handleBatchProcess = async () => {
    const pendingIds = state.documents
      .filter((d) => d.processingStatus === 'uploaded' || d.processingStatus === 'failed')
      .map((d) => d.id);
    if (pendingIds.length === 0) return;
    setBatchRunning(true);
    setFeedbackError(null);
    try {
      const res = await analyzerApi.processBatch(pendingIds);
      const okCount = res.results.filter((r) => r.ok).length;
      const failCount = res.results.length - okCount;
      setNotice(`Batch finished: ${okCount} processed${failCount > 0 ? `, ${failCount} failed` : ''}.`);
      await refresh();
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Batch processing failed.');
      await refresh();
    } finally {
      setBatchRunning(false);
    }
  };

  const handleReplaceFile = async (file: File | undefined) => {
    if (!file || !replaceTargetId) return;
    setFeedbackError(null);
    try {
      await analyzerApi.replaceDocument(replaceTargetId, file);
      setNotice('Replaced PDF file. Ready to re-process.');
      await refresh();
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Replace failed.');
    } finally {
      setReplaceTargetId(null);
      if (replaceInputRef.current) replaceInputRef.current.value = '';
    }
  };

  const openEdit = (doc: UploadedDocument) => {
    setEditDoc(doc);
    setEditForm({
      subjectId: doc.subjectId,
      academicYear: String(doc.academicYear),
      examType: doc.examType,
      paperSet: doc.paperSet,
      sessionLabel: doc.sessionLabel,
      officialMaxMarks: doc.officialMaxMarks !== null ? String(doc.officialMaxMarks) : '',
      officialMaxConfirmed: doc.officialMaxConfirmed,
    });
  };

  const saveEdit = async () => {
    if (!editDoc) return;
    try {
      await analyzerApi.updateDocument(editDoc.id, {
        subjectId: editForm.subjectId,
        academicYear: Number(editForm.academicYear),
        examType: editForm.examType,
        paperSet: editForm.paperSet,
        sessionLabel: editForm.sessionLabel,
        officialMaxMarks: editForm.officialMaxMarks ? Number(editForm.officialMaxMarks) : null,
        officialMaxConfirmed: editForm.officialMaxConfirmed,
      });
      setNotice('Updated paper metadata and recalculated totals.');
      setEditDoc(null);
      await refresh();
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Failed to update metadata.');
    }
  };

  const confirmDelete = async () => {
    if (!deleteDoc) return;
    try {
      await analyzerApi.deleteDocument(deleteDoc.id);
      setNotice(`Deleted "${deleteDoc.originalName}" and recalculated analysis.`);
      setDeleteDoc(null);
      await refresh();
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Failed to delete document.');
      setDeleteDoc(null);
    }
  };

  const pendingProcessCount = state.documents.filter(
    (d) => d.processingStatus === 'uploaded' || d.processingStatus === 'failed'
  ).length;

  return (
    <div>
      <AnalyzerHeader
        title="AI Question Paper Import"
        subtitle="Upload any number of PDF papers across unlimited academic years with duplicate detection"
        actions={
          canEdit && pendingProcessCount > 0 ? (
            <button
              type="button"
              disabled={batchRunning || Boolean(processingId)}
              onClick={() => void handleBatchProcess()}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap"
            >
              <Play className="w-4 h-4" />
              <span>{batchRunning ? 'Processing batch...' : `Process All Pending (${pendingProcessCount})`}</span>
            </button>
          ) : undefined
        }
      />

      {!state.modelConfig.geminiApiKeyConfigured && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Server-side <code className="font-mono-num">GEMINI_API_KEY</code> is not configured yet. You can still upload, organize, and inspect PDFs; add the key in AI Studio Secrets before running AI extraction.
          </span>
        </div>
      )}

      {feedback && (
        <div className="mb-4 rounded-xl border border-teal-500/30 bg-teal-500/10 px-4 py-3 text-sm text-teal-800 dark:text-teal-200">
          {feedback}
        </div>
      )}
      {feedbackError && (
        <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {feedbackError}
        </div>
      )}

      {canEdit && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 mb-6">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="hidden"
            onChange={(e) => addSelectedFiles(e.target.files)}
          />
          <input
            ref={replaceInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => void handleReplaceFile(e.target.files?.[0])}
          />

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              addSelectedFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
            }}
            className="cursor-pointer rounded-xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg)] px-6 py-8 text-center hover:border-[var(--accent)] transition-colors"
          >
            <Upload className="w-7 h-7 mx-auto text-[var(--accent)]" />
            <p className="mt-2 text-sm font-semibold text-[var(--text)]">
              Drop one or multiple PDF question papers here, or click to browse
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              PDF only · Up to 25 MB per file · Up to 20 files per batch · SHA-256 duplicate protection
            </p>
          </div>

          {pending.length > 0 && (
            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--text)]">
                  Confirm metadata before upload ({pending.length} file{pending.length === 1 ? '' : 's'})
                </h3>
                <button
                  type="button"
                  onClick={() => void handleUploadPending()}
                  disabled={uploading}
                  className="min-h-[40px] rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                >
                  {uploading ? 'Uploading...' : 'Upload Selected PDFs'}
                </button>
              </div>
              {pending.map((item, idx) => (
                <div
                  key={`${item.file.name}-${idx}`}
                  className="grid grid-cols-1 md:grid-cols-12 gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)]/50 p-3 items-center"
                >
                  <div className="md:col-span-3 min-w-0">
                    <p className="text-sm font-medium text-[var(--text)] truncate">{item.file.name}</p>
                    <p className="text-xs text-[var(--text-muted)] font-mono-num">
                      {(item.file.size / 1024).toFixed(0)} KB
                    </p>
                  </div>
                  <select
                    value={item.subjectId}
                    onChange={(e) =>
                      setPending((p) => p.map((x, i) => (i === idx ? { ...x, subjectId: e.target.value } : x)))
                    }
                    className="md:col-span-2 min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs text-[var(--text)]"
                  >
                    {state.subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    value={item.academicYear}
                    onChange={(e) =>
                      setPending((p) =>
                        p.map((x, i) => (i === idx ? { ...x, academicYear: Number(e.target.value) } : x))
                      )
                    }
                    aria-label="Academic year"
                    className="md:col-span-1 min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs font-mono-num text-[var(--text)]"
                  />
                  <select
                    value={item.examType}
                    onChange={(e) =>
                      setPending((p) =>
                        p.map((x, i) => (i === idx ? { ...x, examType: e.target.value as ExamType } : x))
                      )
                    }
                    className="md:col-span-2 min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs text-[var(--text)]"
                  >
                    <option value="public">Public Exam</option>
                    <option value="supplementary">Supplementary</option>
                    <option value="half_yearly">Half-Yearly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="revision">Revision</option>
                    <option value="model">Model Paper</option>
                    <option value="unit_test">Unit Test</option>
                    <option value="other">Other</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Set A"
                    value={item.paperSet}
                    onChange={(e) =>
                      setPending((p) => p.map((x, i) => (i === idx ? { ...x, paperSet: e.target.value } : x)))
                    }
                    className="md:col-span-2 min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs text-[var(--text)]"
                  />
                  <input
                    type="number"
                    placeholder="Max marks"
                    value={item.officialMaxMarks}
                    onChange={(e) =>
                      setPending((p) => p.map((x, i) => (i === idx ? { ...x, officialMaxMarks: e.target.value } : x)))
                    }
                    className="md:col-span-1 min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-2 text-xs font-mono-num text-[var(--text)]"
                  />
                  <button
                    type="button"
                    onClick={() => setPending((p) => p.filter((_, i) => i !== idx))}
                    aria-label="Remove file"
                    className="md:col-span-1 p-2 rounded-lg text-[var(--text-muted)] hover:text-red-500 justify-self-end"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Uploaded Documents List */}
      <div className="space-y-3">
        {state.documents.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-6 py-10 text-center text-sm text-[var(--text-muted)]">
            No uploaded PDFs yet. Add your first question paper above.
          </div>
        ) : (
          [...state.documents]
            .sort((a, b) => b.academicYear - a.academicYear || a.originalName.localeCompare(b.originalName))
            .map((doc) => {
              const subject = state.subjects.find((s) => s.id === doc.subjectId);
              const totals = computePaperTotals(doc, state.questions);
              const isBusy = processingId === doc.id || batchRunning;

              return (
                <div key={doc.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--text)] truncate">{doc.originalName}</p>
                        <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                          {subject?.name ?? doc.subjectId} · {doc.academicYear} · {formatExamTypeLabel(doc.examType)} ·{' '}
                          {doc.paperSet} · {(doc.fileSizeBytes / 1024).toFixed(0)} KB
                        </p>
                        <p className={`mt-1 text-xs font-medium ${getStatusColorClass(doc.processingStatus)}`}>
                          {formatStatusText(doc.processingStatus)}
                          {doc.extractionSummary
                            ? ` · ${totals.totalTopLevelQuestions} Qs · Offered ${totals.offeredMarks} / Max Examinable ${totals.maxExaminableMarks}`
                            : ''}
                          {doc.retryCount > 0 ? ` · Retries: ${doc.retryCount}` : ''}
                        </p>
                        {doc.errorMessage && (
                          <p className="mt-1 text-xs text-red-600 dark:text-red-400">{doc.errorMessage}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={analyzerApi.getDocumentFileUrl(doc.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-2.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-elevated)]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>View PDF</span>
                      </a>

                      {canEdit && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleProcessOne(doc.id)}
                            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${processingId === doc.id ? 'animate-spin' : ''}`} />
                            <span>
                              {doc.processingStatus === 'uploaded'
                                ? 'Extract'
                                : doc.processingStatus === 'failed'
                                  ? 'Retry'
                                  : 'Re-extract'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(doc)}
                            className="min-h-[36px] rounded-lg border border-[var(--border-strong)] px-2.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-elevated)]"
                          >
                            Edit Meta
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReplaceTargetId(doc.id);
                              replaceInputRef.current?.click();
                            }}
                            aria-label={`Replace ${doc.originalName}`}
                            className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-2.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-elevated)]"
                          >
                            <Replace className="w-3.5 h-3.5" />
                            <span>Replace</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteDoc(doc)}
                            aria-label={`Delete ${doc.originalName}`}
                            className="min-h-[36px] p-2 rounded-lg text-[var(--text-muted)] hover:text-red-600 hover:bg-red-500/10"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
        )}
      </div>

      {/* Recent Processing Jobs */}
      {state.jobs.length > 0 && (
        <div className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h2 className="text-base font-semibold text-[var(--text)] mb-3">Recent Processing Jobs</h2>
          <div className="divide-y divide-[var(--border)] text-sm">
            {state.jobs.slice(0, 6).map((job) => (
              <div key={job.id} className="py-2.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-medium text-[var(--text)] truncate">{job.stage}</p>
                  <p className="text-xs text-[var(--text-muted)] font-mono-num">
                    {new Date(job.startedAt).toLocaleString()} · {job.processedCount}/{job.totalCount} papers
                  </p>
                </div>
                <span className={`text-xs font-semibold capitalize ${getStatusColorClass(job.status)}`}>
                  {job.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Edit Metadata Modal */}
      {editDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditDoc(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-[var(--text)]">Edit Paper Metadata</h2>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-[var(--text-muted)]">Subject</label>
                <select
                  value={editForm.subjectId}
                  onChange={(e) => setEditForm((f) => ({ ...f, subjectId: e.target.value }))}
                  className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
                >
                  {state.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-[var(--text-muted)]">Academic Year</label>
                  <input
                    type="number"
                    value={editForm.academicYear}
                    onChange={(e) => setEditForm((f) => ({ ...f, academicYear: e.target.value }))}
                    className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-mono-num text-[var(--text)]"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-[var(--text-muted)]">Paper Set</label>
                  <input
                    type="text"
                    value={editForm.paperSet}
                    onChange={(e) => setEditForm((f) => ({ ...f, paperSet: e.target.value }))}
                    className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-[var(--text-muted)]">Exam Type</label>
                  <select
                    value={editForm.examType}
                    onChange={(e) => setEditForm((f) => ({ ...f, examType: e.target.value as ExamType }))}
                    className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
                  >
                    <option value="public">Public Exam</option>
                    <option value="supplementary">Supplementary</option>
                    <option value="half_yearly">Half-Yearly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="revision">Revision</option>
                    <option value="model">Model Paper</option>
                    <option value="unit_test">Unit Test</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-[var(--text-muted)]">Official Max Marks</label>
                  <input
                    type="number"
                    value={editForm.officialMaxMarks}
                    onChange={(e) => setEditForm((f) => ({ ...f, officialMaxMarks: e.target.value }))}
                    className="mt-1 w-full min-h-[40px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 text-sm font-mono-num text-[var(--text)]"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-[var(--text)]">
                <input
                  type="checkbox"
                  checked={editForm.officialMaxConfirmed}
                  onChange={(e) => setEditForm((f) => ({ ...f, officialMaxConfirmed: e.target.checked }))}
                />
                <span>Teacher confirmed official paper maximum marks</span>
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditDoc(null)}
                className="min-h-[40px] rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void saveEdit()}
                className="min-h-[40px] rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white"
              >
                Save Metadata
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteDoc)}
        title="Delete Question Paper?"
        message={`Delete "${deleteDoc?.originalName ?? ''}" and all questions extracted from it? Repeat counts and chapter totals will automatically recalculate.`}
        confirmLabel="Delete Paper"
        danger
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteDoc(null)}
      />
    </div>
  );
}
