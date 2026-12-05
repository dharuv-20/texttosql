'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  HelpCircle,
  Lock,
  MessageSquare,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  ConversationTurn,
  PendingSessionState,
  TraceEntry,
} from '@/lib/types';

interface QueryWorkspaceProps {
  session: PendingSessionState;
  turns: ConversationTurn[];
  traces: TraceEntry[];
  onSubmitQuery: (text: string) => void;
  onResetSession: () => void;
}

const EXAMPLE_QUESTIONS = [
  { label: 'Best customer in 2025', query: 'Best customer in 2025', tag: 'Asks Back', tone: 'bg-amber-100 text-amber-800' },
  { label: 'Most revenue', query: 'Most revenue', tag: 'Top Customer', tone: 'bg-emerald-100 text-emerald-800' },
  { label: 'Total revenue', query: 'Total revenue', tag: 'Sum', tone: 'bg-emerald-100 text-emerald-800' },
  { label: 'Show customers from Delhi.', query: 'Show customers from Delhi.', tag: 'Filter', tone: 'bg-sky-100 text-sky-800' },
  { label: 'Delete all orders from 2024', query: 'Delete all orders from 2024', tag: 'Blocked', tone: 'bg-rose-100 text-rose-800' },
];

export default function QueryWorkspace({
  session,
  turns,
  traces,
  onSubmitQuery,
  onResetSession,
}: QueryWorkspaceProps) {
  const [input, setInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns.length]);

  const lastAssistant = [...turns].reverse().find((t) => t.role === 'assistant');
  const totalSelects = traces.filter((t) => t.sqlExecuted).length;

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    onSubmitQuery(input.trim());
    setInput('');
  };

  const getSimpleStages = () => {
    if (!lastAssistant) {
      return [
        { title: '1. Understand Question', state: 'idle' as const, detail: 'Waiting for your question' },
        { title: '2. Check for Confusion', state: 'idle' as const, detail: 'Asks back if anything is unclear' },
        { title: '3. Safe SQL & Result', state: 'idle' as const, detail: 'Read-only SELECT only' },
      ];
    }

    const steps = lastAssistant.pipelineSteps ?? [];
    const byId = Object.fromEntries(steps.map((s) => [s.id, s]));

    const stage1State =
      byId.schema?.status === 'blocked' || byId.intent?.status === 'blocked'
        ? ('blocked' as const)
        : ('done' as const);

    const stage2State =
      byId.clarification?.status === 'waiting'
        ? ('waiting' as const)
        : byId.clarification?.status === 'completed' || byId.ambiguity?.status === 'completed'
        ? ('done' as const)
        : ('skipped' as const);

    const stage3State =
      byId.validator?.status === 'blocked' || byId.jdbc?.status === 'blocked'
        ? ('blocked' as const)
        : byId.jdbc?.status === 'completed'
        ? ('done' as const)
        : ('skipped' as const);

    return [
      {
        title: '1. Understand Question',
        state: stage1State,
        detail:
          stage1State === 'blocked'
            ? byId.schema?.note || byId.intent?.note || 'Outside supported tables or period'
            : 'Matched your question to known tables',
      },
      {
        title: '2. Check for Confusion',
        state: stage2State,
        detail:
          stage2State === 'waiting'
            ? 'Paused! Asking you to clarify before running SQL'
            : stage2State === 'done'
            ? byId.clarification?.note || 'All details are clear'
            : 'Skipped',
      },
      {
        title: '3. Safe SQL & Result',
        state: stage3State,
        detail:
          stage3State === 'blocked'
            ? 'Blocked unsafe database command'
            : stage3State === 'done'
            ? 'Passed safety checks & ran 1 SELECT query'
            : 'No SQL run (waiting for your reply)',
      },
    ];
  };

  const stages = getSimpleStages();

  const badgeToneClass = (tone?: 'info' | 'warning' | 'success' | 'danger' | 'neutral') => {
    switch (tone) {
      case 'success':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'warning':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'danger':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Example Bar */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 mr-1">
            <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
            Try an example:
          </span>
          {EXAMPLE_QUESTIONS.map((item) => (
            <button
              key={item.query}
              type="button"
              onClick={() => onSubmitQuery(item.query)}
              className="inline-flex items-center gap-1.5 text-xs bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 text-slate-800 border border-slate-200 rounded-lg px-2.5 py-1.5 transition"
            >
              <Play className="w-3 h-3 text-indigo-600" />
              <span className="font-medium">{item.label}</span>
              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${item.tone}`}>
                {item.tag}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Main Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Clean Chat Box (7 cols) */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col h-[590px]">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 rounded-t-xl">
            <div className="flex items-center gap-2 flex-wrap">
              {session.pending ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-full">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                  Waiting for your reply{session.year ? ` (saved year: ${session.year})` : ''}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-full">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Ready
                </span>
              )}

              <span className="inline-flex items-center gap-1.5 text-xs bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-1 rounded-full font-medium">
                <Database className="w-3 h-3 text-indigo-600" />
                Database queries run: {totalSelects}
              </span>
            </div>

            <button
              type="button"
              onClick={onResetSession}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear Chat
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
            {turns.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 py-6">
                <div className="w-11 h-11 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center mb-3">
                  <MessageSquare className="w-5 h-5 text-indigo-600" />
                </div>
                <h3 className="text-base font-semibold text-slate-900 mb-1">
                  Ask Any Question About Customers, Orders, or Products
                </h3>
                <p className="text-sm text-slate-500 max-w-md mb-5">
                  Ask naturally — like &ldquo;Total revenue&rdquo;, &ldquo;Most revenue&rdquo;, &ldquo;Revenue by city&rdquo;,
                  &ldquo;Asha orders&rdquo;, or &ldquo;Best customer in 2025&rdquo;.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-lg text-left">
                  <button
                    type="button"
                    onClick={() => onSubmitQuery('Best customer in 2025')}
                    className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/60 hover:bg-amber-50 transition group"
                  >
                    <div className="text-xs font-bold text-amber-800 flex items-center justify-between">
                      <span>See It Ask Back</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition" />
                    </div>
                    <div className="text-sm font-medium text-slate-800 mt-1">&ldquo;Best customer in 2025&rdquo;</div>
                    <div className="text-xs text-slate-600 mt-1">
                      Doesn&apos;t guess — asks if &ldquo;best&rdquo; means revenue or orders.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSubmitQuery('Total revenue')}
                    className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50 transition group"
                  >
                    <div className="text-xs font-bold text-emerald-800 flex items-center justify-between">
                      <span>See Instant Answer</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition" />
                    </div>
                    <div className="text-sm font-medium text-slate-800 mt-1">&ldquo;Total revenue&rdquo;</div>
                    <div className="text-xs text-slate-600 mt-1">
                      Clear already — runs safe SQL and shows totals.
                    </div>
                  </button>
                </div>
              </div>
            ) : (
              turns.map((turn) => {
                if (turn.role === 'user') {
                  return (
                    <div key={turn.id} className="flex justify-end">
                      <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-indigo-600 text-white px-4 py-2.5 shadow-sm">
                        <div className="text-sm font-medium">{turn.text}</div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={turn.id} className="flex justify-start">
                    <div className="w-full max-w-[96%] rounded-2xl rounded-tl-sm bg-slate-50 border border-slate-200 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-800">Assistant</span>
                          {turn.statusBadge && (
                            <span
                              className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${badgeToneClass(
                                turn.statusBadge.tone
                              )}`}
                            >
                              {turn.statusBadge.label}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400">{turn.timestamp}</span>
                      </div>

                      <p className="text-sm text-slate-900 font-medium leading-relaxed">{turn.text}</p>

                      {turn.clarificationOptions && turn.clarificationOptions.length > 0 && (
                        <div className="pt-1">
                          <div className="text-xs font-semibold text-amber-800 mb-2">
                            Click an option below (or type your reply):
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {turn.clarificationOptions.map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() => onSubmitQuery(opt.replyText)}
                                className={`text-xs px-3 py-1.5 rounded-lg border font-semibold transition ${
                                  opt.replyText === 'cancel'
                                    ? 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                                    : 'bg-amber-100/80 border-amber-300 text-amber-950 hover:bg-amber-200/80'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {turn.errorDetail && (
                        <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs space-y-1">
                          <div className="font-semibold text-rose-800 flex items-center gap-1.5">
                            <Lock className="w-3.5 h-3.5" />
                            Blocked ({turn.errorDetail.code})
                          </div>
                          <div className="text-rose-700">{turn.errorDetail.safeRecoveryHint}</div>
                        </div>
                      )}

                      {turn.result && (
                        <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
                          <div className="px-3 py-2 bg-slate-900 text-slate-100 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold">{turn.result.summaryHeadline}</span>
                          </div>

                          {turn.result.rows.length === 0 ? (
                            <div className="p-4 text-xs text-slate-600 bg-slate-50 flex items-center gap-2">
                              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                              <span>{turn.result.emptyReason ?? 'No matching rows found.'}</span>
                            </div>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs">
                                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-mono">
                                  <tr>
                                    {turn.result.columns.map((col) => (
                                      <th key={col} className="px-3 py-2 font-semibold">
                                        {col}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {turn.result.rows.map((row, idx) => (
                                    <tr key={idx} className="hover:bg-indigo-50/40">
                                      {turn.result!.columns.map((col) => (
                                        <td key={col} className="px-3 py-2 font-mono text-slate-800">
                                          {typeof row[col] === 'number'
                                            ? row[col].toLocaleString('en-IN')
                                            : String(row[col])}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleSend} className="p-3 border-t border-slate-200 bg-slate-50/70 rounded-b-xl">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  session.pending
                    ? 'Type your reply (e.g. "By revenue", "By order count", or "cancel")...'
                    : 'Ask anything (e.g. "Total revenue", "Most revenue", "Best customer in 2025")...'
                }
                className="flex-1 bg-white border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 rounded-lg px-3.5 py-2.5 text-sm outline-none transition"
              />
              <button
                type="submit"
                disabled={!input.trim()}
                className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-medium text-sm px-4 py-2.5 rounded-lg transition"
              >
                <Send className="w-4 h-4" />
                <span>Send</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right: Clean Progress & SQL Safety Card (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <h3 className="text-sm font-semibold text-slate-900 mb-3">How It Handled Your Question</h3>
            <div className="space-y-2">
              {stages.map((st) => (
                <div
                  key={st.title}
                  className={`p-3 rounded-lg border flex items-start gap-2.5 ${
                    st.state === 'done'
                      ? 'bg-emerald-50/60 border-emerald-200'
                      : st.state === 'waiting'
                      ? 'bg-amber-50 border-amber-300'
                      : st.state === 'blocked'
                      ? 'bg-rose-50 border-rose-300'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  {st.state === 'done' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : st.state === 'waiting' ? (
                    <HelpCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 animate-pulse" />
                  ) : st.state === 'blocked' ? (
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-slate-300 bg-white shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{st.title}</div>
                    <div className="text-xs text-slate-600 mt-0.5">{st.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-900 rounded-xl border border-slate-800 shadow-sm p-4 text-slate-100 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold flex items-center gap-1.5 text-emerald-300">
                <ShieldCheck className="w-4 h-4" />
                SQL &amp; Safety Check
              </span>
              {lastAssistant?.sql && (
                <span className="text-[10px] font-mono bg-slate-800 text-slate-300 px-2 py-0.5 rounded">
                  {lastAssistant.selectQueriesThisTurn === 1 ? 'Read-Only Executed' : 'Blocked'}
                </span>
              )}
            </div>

            {lastAssistant?.sql ? (
              <>
                <pre className="text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg p-3 text-emerald-300 whitespace-pre-wrap break-words">
                  {lastAssistant.sql}
                </pre>
                {lastAssistant.sqlParams && lastAssistant.sqlParams.length > 0 && (
                  <div className="text-[11px] font-mono text-amber-300">
                    Values: [{lastAssistant.sqlParams.map((p) => JSON.stringify(p)).join(', ')}]
                  </div>
                )}
              </>
            ) : (
              <div className="text-xs text-slate-400 py-8 text-center">
                The SQL query will appear here once your question is clear.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
