import { useState, type FormEvent } from 'react';
import { ExternalLink, Send, Sparkles } from 'lucide-react';
import { useAnalyzer } from '../../context/AnalyzerContext';
import { analyzerApi } from '../../lib/analyzerApi';
import type { ChatMessageRecord } from '../../types/analyzer';
import { getSortedUniqueYears } from '../../utils/paperAnalytics';
import { AnalyzerHeader, AnalyzerLoading } from './AnalyzerUi';

const EXAMPLE_PROMPTS = [
  'Which chapters have the highest average marks across all uploaded years?',
  'List the top repeated questions and tell me which exact years they appeared in.',
  'Compare marks distribution across question types (1-mark, 2-mark, 3-mark, 5-mark, etc.).',
  'Which topics appear consistently every year?',
];

export function AiAnalystChatPage() {
  const { state, loading } = useAnalyzer();
  const [subjectId, setSubjectId] = useState<string>('all');
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);

  if (loading || !state) return <AnalyzerLoading />;

  const years = getSortedUniqueYears(state.documents);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setError(null);

    const userMsg: ChatMessageRecord = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const reply = await analyzerApi.askAnalyst({
        question: trimmed,
        history: nextHistory,
        subjectId,
        years: selectedYear === 'all' ? undefined : [Number(selectedYear)],
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: reply.answer,
          tables: reply.tables,
          citations: reply.citations,
          insufficientData: reply.insufficientData,
          modelUsed: reply.modelUsed,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Hari AI Exam Analyst.');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <div className="flex flex-col min-h-[calc(100vh-140px)]">
      <AnalyzerHeader
        title="Hari AI Exam Analyst"
        subtitle="Ask questions strictly grounded in your uploaded papers and verified database calculations"
        actions={
          <div className="flex flex-wrap gap-2">
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text)]"
            >
              <option value="all">All Subjects</option>
              {state.subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text)]"
            >
              <option value="all">All Uploaded Years</option>
              {years.map((y) => (
                <option key={y} value={String(y)}>{y}</option>
              ))}
            </select>
          </div>
        }
      />

      <div className="flex-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {messages.length === 0 ? (
            <div className="py-6 space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                <Sparkles className="w-4 h-4 text-[var(--accent)]" />
                <span>Try asking about your uploaded question papers</span>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                {state.documents.length === 0
                  ? 'No PDFs are uploaded yet — I will honestly let you know when data is insufficient instead of inventing numbers.'
                  : `Grounded across ${state.documents.length} uploaded paper${state.documents.length === 1 ? '' : 's'} and ${state.questions.length} extracted question${state.questions.length === 1 ? '' : 's'}.`}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {EXAMPLE_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void sendMessage(p)}
                    className="text-left rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-3 text-xs text-[var(--text)] hover:border-[var(--accent)] transition-colors"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'ml-auto max-w-[85%] bg-[var(--accent)] text-white'
                    : 'max-w-full border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] space-y-3'
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.content}</p>

                {msg.tables &&
                  msg.tables.map((tbl, i) => (
                    <div key={`${tbl.title}-${i}`} className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                      <p className="text-xs font-semibold text-[var(--text)] mb-2">{tbl.title}</p>
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[var(--border)] text-[var(--text-muted)]">
                          <tr>
                            {tbl.columns.map((c) => (
                              <th key={c} className="pb-1.5 pr-3 font-medium">{c}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]">
                          {tbl.rows.map((r, ri) => (
                            <tr key={ri}>
                              {r.map((cell, ci) => (
                                <td key={ci} className="py-1.5 pr-3 font-mono-num">{cell}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}

                {msg.citations && msg.citations.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border)] space-y-1">
                    <p className="text-[11px] font-semibold text-[var(--text-muted)]">Source References</p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                      {msg.citations.map((cit, ci) => (
                        <a
                          key={`${cit.documentId}-${ci}`}
                          href={`${analyzerApi.getDocumentFileUrl(cit.documentId)}${cit.pageNumber ? `#page=${cit.pageNumber}` : ''}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>
                            {cit.academicYear} ({cit.paperSet}) Q{cit.questionNumber}
                            {cit.pageNumber ? ` p.${cit.pageNumber}` : ''}
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {msg.role === 'assistant' && msg.modelUsed && (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Model: {msg.modelUsed}
                    {msg.insufficientData ? ' · Insufficient uploaded data noted' : ''}
                  </p>
                )}
              </div>
            ))
          )}

          {sending && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-3 text-xs text-[var(--text-muted)]">
              Querying verified database records and generating cited response...
            </div>
          )}
          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="border-t border-[var(--border)] p-3 flex items-center gap-2 bg-[var(--surface)]">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about chapter marks, repeated questions, or year trends..."
            className="flex-1 min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 text-sm text-[var(--text)]"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>Ask</span>
          </button>
        </form>
      </div>
    </div>
  );
}
