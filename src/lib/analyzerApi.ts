import { auth } from './firebase';
import type {
  AnalysisJob,
  AnalyzerChapter,
  AnalyzerModelConfig,
  AnalyzerRole,
  AnalyzerState,
  AnalyzerSubject,
  AnalyzerTopic,
  AnalyzerUser,
  ChatMessageRecord,
  ChatSourceCitation,
  ChatStructuredTable,
  ExtractedQuestion,
  PaperTotalsSummary,
  RepeatGroupStatus,
  RepeatedQuestionGroup,
  ReportHistoryItem,
  UploadedDocument,
} from '../types/analyzer';

export interface SafeModelConfig extends AnalyzerModelConfig {
  geminiApiKeyConfigured: boolean;
}

export interface AnalyzerStateResponse extends Omit<AnalyzerState, 'modelConfig'> {
  modelConfig: SafeModelConfig;
  currentUser: {
    userId: string;
    email: string;
    name: string;
    role: AnalyzerRole;
    isAuthenticatedFirebase: boolean;
  };
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  try {
    const user = auth?.currentUser;
    if (user) {
      const token = await user.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Offline/guest mode works without bearer token.
  }
  return headers;
}

async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const authHeaders = await getAuthHeaders();
  const isFormData = init.body instanceof FormData;
  const headers: Record<string, string> = {
    ...authHeaders,
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...((init.headers as Record<string, string>) || {}),
  };

  const res = await fetch(url, { ...init, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    if (!res.ok) throw new Error(text || `Request failed (${res.status})`);
  }

  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export const analyzerApi = {
  getState: () => apiFetch<AnalyzerStateResponse>('/api/analyzer/state'),

  updateConfig: (patch: Partial<AnalyzerModelConfig>) =>
    apiFetch<{ modelConfig: SafeModelConfig }>('/api/analyzer/config', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  createSubject: (payload: {
    name: string;
    code?: string;
    altNames?: string[];
    syllabusVersion?: string;
    color?: string;
    defaultMaxMarks?: number;
  }) =>
    apiFetch<{ subject: AnalyzerSubject }>('/api/analyzer/subjects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSubject: (id: string, payload: Partial<AnalyzerSubject>) =>
    apiFetch<{ subject: AnalyzerSubject }>(`/api/analyzer/subjects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteSubject: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/analyzer/subjects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createChapter: (payload: {
    subjectId: string;
    number: number;
    name: string;
    altNames?: string[];
    syllabusVersion?: string;
  }) =>
    apiFetch<{ chapter: AnalyzerChapter }>('/api/analyzer/chapters', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateChapter: (id: string, payload: Partial<AnalyzerChapter>) =>
    apiFetch<{ chapter: AnalyzerChapter }>(`/api/analyzer/chapters/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteChapter: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/analyzer/chapters/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createTopic: (payload: { subjectId: string; chapterId: string; name: string; altNames?: string[] }) =>
    apiFetch<{ topic: AnalyzerTopic }>('/api/analyzer/topics', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteTopic: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/analyzer/topics/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  uploadDocuments: (
    files: File[],
    metadata: Array<{
      subjectId: string;
      academicYear: number;
      examType: string;
      paperSet: string;
      sessionLabel?: string;
      syllabusVersion?: string;
      officialMaxMarks?: number | null;
      officialMaxConfirmed?: boolean;
    }>
  ) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    fd.append('metadata', JSON.stringify(metadata));
    return apiFetch<{
      created: UploadedDocument[];
      duplicates: Array<{ fileName: string; existingDocumentId: string; existingName: string; year: number }>;
      rejected: Array<{ fileName: string; reason: string }>;
    }>('/api/analyzer/documents/upload', {
      method: 'POST',
      body: fd,
    });
  },

  updateDocument: (id: string, payload: Partial<UploadedDocument>) =>
    apiFetch<{ document: UploadedDocument; totals: PaperTotalsSummary }>(
      `/api/analyzer/documents/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  replaceDocument: (id: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiFetch<{ document: UploadedDocument }>(`/api/analyzer/documents/${encodeURIComponent(id)}/replace`, {
      method: 'POST',
      body: fd,
    });
  },

  deleteDocument: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/analyzer/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  processDocument: (id: string) =>
    apiFetch<{ document: UploadedDocument; job: AnalysisJob }>(
      `/api/analyzer/documents/${encodeURIComponent(id)}/process`,
      { method: 'POST' }
    ),

  processBatch: (documentIds?: string[]) =>
    apiFetch<{ job: AnalysisJob; results: Array<{ documentId: string; ok: boolean; error?: string }> }>(
      '/api/analyzer/documents/process-batch',
      {
        method: 'POST',
        body: JSON.stringify({ documentIds }),
      }
    ),

  updateQuestion: (
    id: string,
    payload: Partial<ExtractedQuestion> & { reason?: string }
  ) =>
    apiFetch<{ question: ExtractedQuestion; correctionsAdded: number }>(
      `/api/analyzer/questions/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  deleteQuestion: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/analyzer/questions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  reviewRepeatGroup: (id: string, status: RepeatGroupStatus) =>
    apiFetch<{ group: RepeatedQuestionGroup }>(`/api/analyzer/repeats/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),

  recalculate: () =>
    apiFetch<{ ok: boolean; lastRecalculatedAt: string; repeatGroupsCount: number; appearancesCount: number }>(
      '/api/analyzer/recalculate',
      { method: 'POST' }
    ),

  askAnalyst: (payload: {
    question: string;
    history: ChatMessageRecord[];
    subjectId?: string;
    years?: number[];
  }) =>
    apiFetch<{
      answer: string;
      insufficientData: boolean;
      tables: ChatStructuredTable[];
      citations: ChatSourceCitation[];
      modelUsed: string;
    }>('/api/analyzer/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logReport: (payload: Omit<ReportHistoryItem, 'id' | 'generatedBy' | 'generatedAt'>) =>
    apiFetch<{ report: ReportHistoryItem }>('/api/analyzer/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createUser: (payload: { name: string; email: string; role: AnalyzerRole }) =>
    apiFetch<{ user: AnalyzerUser }>('/api/analyzer/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUser: (id: string, payload: Partial<AnalyzerUser>) =>
    apiFetch<{ user: AnalyzerUser }>(`/api/analyzer/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getDocumentFileUrl: (id: string) => `/api/analyzer/documents/${encodeURIComponent(id)}/file`,
};
