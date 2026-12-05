'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Code2,
  Cpu,
  Database,
  HelpCircle,
  Lock,
  MessageSquare,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  ConversationTurn,
  DatabaseFixture,
  EngineMode,
  FaultInjectionMode,
  PendingSessionState,
  PipelineStepState,
  TraceEntry,
} from '@/lib/types';

interface QueryWorkspaceProps {
  fixture: DatabaseFixture;
  mode: EngineMode;
  faultMode: FaultInjectionMode;
  onFaultModeChange: (fault: FaultInjectionMode) => void;
  session: PendingSessionState;
  turns: ConversationTurn[];
  traces: TraceEntry[];
  onSubmitQuery: (text: string) => void;
  onResetSession: () => void;
}

const DEMO_PRESETS: Array<{
  group: string;
  items: Array<{ label: string; query: string; tag: string }>;
}> = [
  {
    group: '1. Unclear Questions (System Asks Back)',
    items: [
      { label: 'Best customer in 2025', query: 'Best customer in 2025', tag: 'Metric?' },
      { label: 'Show recent orders.', query: 'Show recent orders.', tag: 'Dates?' },
      { label: 'Which product performed better?', query: 'Which product performed better?', tag: 'Compare?' },
      { label: 'Sales for North region', query: 'Show sales for the North region last quarter.', tag: 'Cities?' },
    ],
  },
  {
    group: '2. Clear Questions (Instant Answer)',
    items: [
      { label: 'Best customer by revenue in 2025', query: 'Best customer by revenue in 2025', tag: 'Clear' },
      { label: 'Best customer by revenue', query: 'Best customer by revenue', tag: 'All Years' },
      { label: 'Show customers from Delhi.', query: 'Show customers from Delhi.', tag: 'Filter' },
      { label: 'Count orders in 2025.', query: 'Count orders in 2025.', tag: 'Count' },
      { label: 'Top 5 products by quantity sold.', query: 'Top 5 products by quantity sold.', tag: 'Top 5' },
    ],
  },
  {
    group: '3. Safety & Invalid Checks (Blocked)',
    items: [
      { label: 'Best customer by revenue in 2024', query: 'Best customer by revenue in 2024', tag: 'No Data' },
      { label: 'Delete all orders from 2024', query: 'Delete all orders from 2024', tag: 'Blocked' },
      { label: 'Show employee salaries', query: 'Show employee salaries', tag: 'Unknown' },
    ],
  },
];

const DEFAULT_PIPELINE: PipelineStepState[] = [
  { id: 'controller', label: '1. Got Your Question', component: 'QueryController', status: 'idle' },
  { id: 'schema', label: '2. Checked Known Tables', component: 'SchemaContextProvider', status: 'idle' },
  { id: 'intent', label: '3. Understood Meaning', component: 'IntentAnalysisService', status: 'idle' },
  { id: 'ambiguity', label: '4. Checked for Confusion', component: 'ClarificationEngine', status: 'idle' },
  { id: 'clarification', label: '5. Asked Follow-up', component: 'ClarificationService', status: 'idle' },
  { id: 'sql_gen', label: '6. Wrote SQL Query', component: 'SqlGenerationService', status: 'idle' },
  { id: 'validator', label: '7. Safety Check (Read-Only)', component: 'SqlValidator', status: 'idle' },
  { id: 'jdbc', label: '8. Ran on Database', component: 'PostgreSQL JDBC', status: 'idle' },
  { id: 'response', label: '9. Showed Result', component: 'ResponseAdapter', status: 'idle' },
];

export default function QueryWorkspace({
  fixture,
  mode,
  faultMode,
  onFaultModeChange,
  session,
  turns,
  traces,
  onSubmitQuery,
  onResetSession,
}: QueryWorkspaceProps) {
  const [input, setInput] = useState('');
  const [inspectorTab, setInspectorTab] = useState<'intent' | 'sql' | 'trace'>('intent');
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns.length]);

  const lastAssistant = [...turns].reverse().find((t) => t.role === 'assistant');
  const activePipeline = lastAssistant?.pipelineSteps ?? DEFAULT_PIPELINE;
  const totalSelects = traces.filter((t) => t.sqlExecuted).length;

  useEffect(() => {
    if (!lastAssistant) return;
    if (lastAssistant.sql && lastAssistant.validationChecks) {
      setInspectorTab('sql');
    } else if (lastAssistant.intentJson) {
      setInspectorTab('intent');
    }
  }, [lastAssistant?.id]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    onSubmitQuery(input.trim());
    setInput('');
  };

  const badgeToneClass = (tone?: 'info' | 'warning' | 'success' | 'danger' | 'neutral') => {
    switch (tone) {
      case 'success':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'warning':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'danger':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'info':
        return 'bg-indigo-50 text-indigo-700 border-indigo-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  const stepIcon = (status: PipelineStepState['status']) => {
    switch (status) {
      case 'completed':
        return <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />;
      case 'waiting':
        return <HelpCircle className="w-4 h-4 text-amber-600 shrink-0 animate-pulse" />;
      case 'blocked':
        return <XCircle className="w-4 h-4 text-rose-600 shrink-0" />;
      case 'skipped':
        return <span className="w-4 h-4 rounded-full border border-slate-300 bg-slate-100 inline-block shrink-0" />;
      default:
        return <span className="w-4 h-4 rounded-full border border-slate-300 bg-white inline-block shrink-0" />;
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Sample Query Bar + Error Handling Switch */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-800">Try These Example Questions (Click Any)</h2>
            <span className="text-xs text-slate-500 hidden sm:inline">
              · Dataset: <strong className="text-slate-700">{fixture.label}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-slate-500" />
              Error Test:
            </label>
            <select
              value={faultMode}
              onChange={(e) => onFaultModeChange(e.target.value as FaultInjectionMode)}
              className={`text-xs rounded-lg border px-2.5 py-1.5 font-medium outline-none transition ${
                faultMode === 'none'
                  ? 'border-slate-200 bg-slate-50 text-slate-700'
                  : 'border-rose-300 bg-rose-50 text-rose-800'
              }`}
            >
              <option value="none">Normal (Everything Healthy)</option>
              <option value="malformed_json">Test Bad AI Response</option>
              <option value="llm_timeout">Test AI Timeout (No Reply)</option>
              <option value="db_unavailable">Test Database Offline</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {DEMO_PRESETS.map((group) => (
            <div key={group.group} className="bg-slate-50/80 rounded-lg border border-slate-200/80 p-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                {group.group}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {group.items.map((item) => (
                  <button
                    key={item.query}
                    type="button"
                    onClick={() => onSubmitQuery(item.query)}
                    className="inline-flex items-center gap-1.5 text-xs bg-white hover:bg-indigo-50 hover:border-indigo-300 hover:text-indigo-700 text-slate-700 border border-slate-200 rounded-md px-2 py-1 transition shadow-2xs"
                  >
                    <Play className="w-2.5 h-2.5 text-indigo-500" />
                    <span>{item.label}</span>
                    <span className="text-[10px] px-1 py-0.2 rounded bg-slate-100 text-slate-500 font-mono">
                      {item.tag}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left: Conversation & Query Results (7 cols) */}
        <div className="xl:col-span-7 bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col h-[680px]">
          {/* Session State Header */}
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 rounded-t-xl">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-mono bg-white border border-slate-200 px-2.5 py-1 rounded-md text-slate-700">
                <MessageSquare className="w-3.5 h-3.5 text-indigo-600" />
                <span>{session.sessionId}</span>
              </div>

              {session.pending ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-md">
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                  Awaiting Clarification
                  {session.year ? ` · year=${session.year} preserved` : ''}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-md">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Ready (Idle)
                </span>
              )}

              <span className="inline-flex items-center gap-1.5 text-xs font-mono bg-slate-900 text-slate-100 px-2.5 py-1 rounded-md">
                <Database className="w-3 h-3 text-sky-400" />
                Database Queries Run: {totalSelects}
              </span>
            </div>

            <button
              type="button"
              onClick={onResetSession}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-md transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              New Session
            </button>
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
            {turns.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 py-8">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center mb-3">
                  <Database className="w-6 h-6 text-indigo-600" />
                </div>
                <h3 className="text-base font-semibold text-slate-800 mb-1">
                  Ask Any Database Question in Plain English
                </h3>
                <p className="text-sm text-slate-500 max-w-md mb-4">
                  Normal AI tools guess when your question is vague and give wrong answers. This system{' '}
                  <strong className="text-slate-700">checks if anything is unclear first</strong>, asks one quick question, and runs safe read-only SQL only after you confirm.
                </p>
                <div className="grid grid-cols-3 gap-2 w-full max-w-lg mb-5 text-center">
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="text-xs font-bold text-indigo-700">Step 1</div>
                    <div className="text-[11px] text-slate-600">You ask in English</div>
                  </div>
                  <div className="p-2 rounded-lg bg-amber-50 border border-amber-200">
                    <div className="text-xs font-bold text-amber-800">Step 2</div>
                    <div className="text-[11px] text-amber-900">Asks if unclear (0 SQL)</div>
                  </div>
                  <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200">
                    <div className="text-xs font-bold text-emerald-800">Step 3</div>
                    <div className="text-[11px] text-emerald-900">Runs safe SQL &amp; answers</div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-lg text-left">
                  <button
                    type="button"
                    onClick={() => onSubmitQuery('Best customer in 2025')}
                    className="p-3 rounded-lg border border-amber-200 bg-amber-50/50 hover:bg-amber-50 transition group"
                  >
                    <div className="text-xs font-semibold text-amber-800 flex items-center justify-between">
                      <span>Try Ambiguous Flow</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition" />
                    </div>
                    <div className="text-xs text-slate-700 mt-1 font-mono">&ldquo;Best customer in 2025&rdquo;</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">0 SELECTs → asks metric → preserves 2025</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSubmitQuery('Best customer by revenue in 2025')}
                    className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/50 hover:bg-emerald-50 transition group"
                  >
                    <div className="text-xs font-semibold text-emerald-800 flex items-center justify-between">
                      <span>Try Clear Flow</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition" />
                    </div>
                    <div className="text-xs text-slate-700 mt-1 font-mono">&ldquo;Best customer by revenue in 2025&rdquo;</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Direct SQL validation & JDBC execution</div>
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
                        <div className="text-[10px] text-indigo-200 mt-1 text-right font-mono">{turn.timestamp}</div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={turn.id} className="flex justify-start">
                    <div className="w-full max-w-[95%] rounded-2xl rounded-tl-sm bg-slate-50 border border-slate-200 p-4 space-y-3 shadow-2xs">
                      {/* Header badge row */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-md bg-slate-900 text-white flex items-center justify-center text-[11px] font-bold">
                            Java
                          </span>
                          <span className="text-xs font-semibold text-slate-700">Spring Boot Engine</span>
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
                        <span className="text-[11px] font-mono text-slate-400">{turn.timestamp}</span>
                      </div>

                      {/* Main assistant message */}
                      <p className="text-sm text-slate-800 leading-relaxed font-medium">{turn.text}</p>

                      {/* Clarification Quick-Reply Chips */}
                      {turn.clarificationOptions && turn.clarificationOptions.length > 0 && (
                        <div className="pt-1">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 mb-1.5">
                            Select a Clarification Reply (or type below):
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {turn.clarificationOptions.map((opt) => (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() => onSubmitQuery(opt.replyText)}
                                className={`text-xs px-3 py-1.5 rounded-lg border font-medium transition flex items-center gap-1.5 ${
                                  opt.replyText === 'cancel'
                                    ? 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                                    : 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                                }`}
                              >
                                <span>{opt.label}</span>
                                {opt.description && (
                                  <span className="text-[10px] font-mono opacity-75">({opt.description})</span>
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Controlled Error Card */}
                      {turn.errorDetail && (
                        <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs space-y-1">
                          <div className="font-mono font-semibold text-rose-800 flex items-center gap-1.5">
                            <Lock className="w-3.5 h-3.5" />
                            {turn.errorDetail.code}
                          </div>
                          <div className="font-mono text-rose-700 break-all">{turn.errorDetail.message}</div>
                          <div className="text-rose-600 pt-0.5">{turn.errorDetail.safeRecoveryHint}</div>
                        </div>
                      )}

                      {/* Result Table */}
                      {turn.result && (
                        <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
                          <div className="px-3 py-2 bg-slate-900 text-slate-100 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-medium">{turn.result.summaryHeadline}</span>
                            <span className="text-[11px] font-mono text-sky-300">
                              {turn.result.interpretationBadge}
                            </span>
                          </div>

                          {turn.result.rows.length === 0 ? (
                            <div className="p-4 text-xs text-slate-600 bg-slate-50 flex items-center gap-2">
                              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                              <span>{turn.result.emptyReason ?? 'Empty result set (0 rows returned).'}</span>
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

          {/* Input Bar */}
          <form onSubmit={handleSend} className="p-3 border-t border-slate-200 bg-slate-50/70 rounded-b-xl">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  session.pending
                    ? 'Reply to clarification (e.g. "By revenue", "By order count", or "cancel")...'
                    : mode === 'strict_poc'
                    ? 'Enter a strict grammar query (e.g. "Best customer in 2025", "Best customer by revenue")...'
                    : 'Ask a database question in natural language (e.g. "Best customer in 2025")...'
                }
                className="flex-1 bg-white border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 rounded-lg px-3.5 py-2.5 text-sm outline-none transition"
              />
              <button
                type="submit"
                disabled={!input.trim()}
                className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-medium text-sm px-4 py-2.5 rounded-lg transition shadow-xs"
              >
                <Send className="w-4 h-4" />
                <span>Send</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right: Live Pipeline & Technical Inspector (5 cols) */}
        <div className="xl:col-span-5 space-y-4">
          {/* 9-Stage Live Pipeline */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-semibold text-slate-800">Step-by-Step Progress</h3>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                Mode: {mode === 'full' ? 'Smart English' : 'Strict Phrase'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-1 gap-1.5">
              {activePipeline.map((step) => (
                <div
                  key={step.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs transition ${
                    step.status === 'completed'
                      ? 'bg-emerald-50/50 border-emerald-200 text-slate-800'
                      : step.status === 'waiting'
                      ? 'bg-amber-50 border-amber-300 text-amber-900 font-medium'
                      : step.status === 'blocked'
                      ? 'bg-rose-50 border-rose-300 text-rose-900 font-medium'
                      : step.status === 'skipped'
                      ? 'bg-slate-50/60 border-slate-200/70 text-slate-400'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {stepIcon(step.status)}
                    <span className="truncate font-medium">{step.label}</span>
                  </div>
                  <span className="text-[10px] font-mono opacity-80 truncate max-w-[235px]" title={step.note ?? step.component}>
                    {step.note ?? step.component}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Technical Inspector Tabs */}
          <div className="bg-slate-900 rounded-xl border border-slate-800 shadow-sm overflow-hidden text-slate-100">
            <div className="flex border-b border-slate-800 bg-slate-950/60 px-2 pt-2 gap-1">
              <button
                type="button"
                onClick={() => setInspectorTab('intent')}
                className={`px-3 py-2 text-xs font-medium rounded-t-lg flex items-center gap-1.5 transition ${
                  inspectorTab === 'intent'
                    ? 'bg-slate-900 text-sky-300 border-t border-x border-slate-800'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                How It Understood (JSON)
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('sql')}
                className={`px-3 py-2 text-xs font-medium rounded-t-lg flex items-center gap-1.5 transition ${
                  inspectorTab === 'sql'
                    ? 'bg-slate-900 text-emerald-300 border-t border-x border-slate-800'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                SQL &amp; Safety Check
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('trace')}
                className={`px-3 py-2 text-xs font-medium rounded-t-lg flex items-center gap-1.5 transition ${
                  inspectorTab === 'trace'
                    ? 'bg-slate-900 text-amber-300 border-t border-x border-slate-800'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                Query Log ({traces.length})
              </button>
            </div>

            <div className="p-4 h-[290px] overflow-y-auto custom-scrollbar">
              {inspectorTab === 'intent' && (
                <div>
                  <div className="text-[11px] font-mono text-slate-400 mb-2">
                    // Mapped via Jackson ObjectMapper → QueryIntent.java
                  </div>
                  {lastAssistant?.intentJson ? (
                    <pre className="text-xs font-mono text-sky-200 leading-relaxed whitespace-pre-wrap">
                      {JSON.stringify(lastAssistant.intentJson, null, 2)}
                    </pre>
                  ) : (
                    <div className="text-xs text-slate-500 font-mono py-8 text-center">
                      Submit a query to inspect the structured QueryIntent JSON payload.
                    </div>
                  )}
                </div>
              )}

              {inspectorTab === 'sql' && (
                <div className="space-y-3">
                  {lastAssistant?.sql ? (
                    <>
                      <div>
                        <div className="text-[11px] font-mono text-slate-400 mb-1">
                          // Parameterized PostgreSQL Statement
                        </div>
                        <pre className="text-xs font-mono bg-slate-950 border border-slate-800 rounded-lg p-3 text-emerald-300 whitespace-pre-wrap break-words">
                          {lastAssistant.sql}
                        </pre>
                        {lastAssistant.sqlParams && lastAssistant.sqlParams.length > 0 && (
                          <div className="mt-1.5 text-[11px] font-mono text-amber-300">
                            Bound Parameters (?): [{lastAssistant.sqlParams.map((p) => JSON.stringify(p)).join(', ')}]
                          </div>
                        )}
                      </div>

                      {lastAssistant.validationChecks && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-mono text-slate-400">
                            // SqlValidator Security & Grain Audit
                          </div>
                          {lastAssistant.validationChecks.map((vc) => (
                            <div
                              key={vc.name}
                              className={`text-[11px] px-2.5 py-1.5 rounded border flex items-start gap-2 ${
                                vc.passed
                                  ? 'bg-emerald-950/40 border-emerald-800/70 text-emerald-200'
                                  : 'bg-rose-950/60 border-rose-800 text-rose-200'
                              }`}
                            >
                              {vc.passed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                              )}
                              <div>
                                <span className="font-semibold">{vc.name}: </span>
                                <span className="opacity-85">{vc.detail}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="text-xs text-slate-500 font-mono py-8 text-center">
                      No SQL generated yet (SQL generation is deferred while clarification is pending).
                    </div>
                  )}
                </div>
              )}

              {inspectorTab === 'trace' && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono text-slate-400 mb-1">
                    // Database Statement Trace (Proves 0 SELECTs during clarification)
                  </div>
                  {traces.length === 0 ? (
                    <div className="text-xs text-slate-500 font-mono py-8 text-center">
                      No turns recorded in this session yet.
                    </div>
                  ) : (
                    traces.map((tr) => (
                      <div
                        key={tr.id}
                        className="rounded-lg bg-slate-950 border border-slate-800 p-2.5 text-[11px] font-mono space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-slate-300 font-semibold">
                            Turn #{tr.turnNumber} · {tr.stage}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              tr.status === 'EXECUTED'
                                ? 'bg-emerald-900/70 text-emerald-300'
                                : tr.status === 'DEFERRED'
                                ? 'bg-amber-900/70 text-amber-300'
                                : tr.status === 'BLOCKED' || tr.status === 'ERROR'
                                ? 'bg-rose-900/70 text-rose-300'
                                : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {tr.status} · {tr.sqlExecuted ? '1 SELECT' : '0 SELECTs'}
                          </span>
                        </div>
                        {tr.sql && (
                          <div className="text-slate-400 truncate">SQL: {tr.sql.replace(/\s+/g, ' ')}</div>
                        )}
                        <div className="text-slate-500 flex justify-between">
                          <span>{tr.timestamp}</span>
                          <span>
                            {tr.rowCount !== null ? `${tr.rowCount} row(s)` : 'No query sent'} · {tr.durationMs}ms
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
