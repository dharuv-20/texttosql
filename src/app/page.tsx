'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Database,
  FlaskConical,
  Layers,
  MessageSquareCode,
  ShieldCheck,
} from 'lucide-react';
import ArchitectureBlueprint from '@/components/ArchitectureBlueprint';
import DatabaseExplorer from '@/components/DatabaseExplorer';
import EvaluationSuite from '@/components/EvaluationSuite';
import QueryWorkspace from '@/components/QueryWorkspace';
import { DATASET_FIXTURES } from '@/lib/datasets';
import { processUserQuery } from '@/lib/engine';
import {
  ConversationTurn,
  DatasetPresetId,
  EngineMode,
  FaultInjectionMode,
  PendingSessionState,
  TraceEntry,
} from '@/lib/types';

type ActiveTab = 'workspace' | 'database' | 'evaluation' | 'architecture';

function createInitialSession(counter: number): PendingSessionState {
  return {
    sessionId: `sess-26114-${String(counter).padStart(2, '0')}`,
    pending: false,
    pendingType: null,
    originalQuery: null,
    year: null,
    entity: null,
    filters: [],
    limit: null,
    clarificationTurns: 0,
  };
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('workspace');
  const [mode, setMode] = useState<EngineMode>('full');
  const [presetId, setPresetId] = useState<DatasetPresetId>('base_fixture');
  const [faultMode, setFaultMode] = useState<FaultInjectionMode>('none');
  const [sessionCounter, setSessionCounter] = useState(1);
  const [session, setSession] = useState<PendingSessionState>(() => createInitialSession(1));
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [traces, setTraces] = useState<TraceEntry[]>([]);

  const activeFixture = DATASET_FIXTURES[presetId];

  const handleSubmitQuery = (rawMessage: string) => {
    const timestamp = new Date().toLocaleTimeString('en-IN', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    const userTurn: ConversationTurn = {
      id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: rawMessage,
      timestamp,
      selectQueriesThisTurn: 0,
    };

    const turnNumber = traces.length + 1;
    const output = processUserQuery({
      rawMessage,
      session,
      fixture: activeFixture,
      mode,
      faultMode,
      turnNumber,
    });

    setSession(output.nextSession);
    setTurns((prev) => [...prev, userTurn, output.assistantTurn]);
    setTraces((prev) => [...prev, output.traceEntry]);
  };

  const handleResetSession = () => {
    const nextCounter = sessionCounter + 1;
    setSessionCounter(nextCounter);
    setSession(createInitialSession(nextCounter));
    setTurns([]);
    setTraces([]);
  };

  const handleTrySensitivityQuery = (query: string) => {
    setActiveTab('workspace');
    handleSubmitQuery(query);
  };

  const navItems: Array<{ id: ActiveTab; label: string; icon: React.ReactNode }> = [
    { id: 'workspace', label: 'Query Workspace', icon: <MessageSquareCode className="w-4 h-4" /> },
    { id: 'database', label: 'Database & Sensitivity', icon: <Database className="w-4 h-4" /> },
    { id: 'evaluation', label: 'Verification & Metrics', icon: <FlaskConical className="w-4 h-4" /> },
    { id: 'architecture', label: 'Architecture & Java', icon: <Layers className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Application Header */}
      <header className="bg-slate-950 text-white border-b border-slate-800 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Brand & Project Title */}
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 flex items-center justify-center shadow-sm shrink-0">
              <Cpu className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base font-bold tracking-tight text-white">
                  Text-to-SQL with a Clarification Engine
                </h1>
                <span className="text-[10px] font-mono uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <CheckCircle2 className="w-2.5 h-2.5" />
                  Spring Boot + PostgreSQL Connected
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Project-II Viva Showcase · Nancy (Roll No. 26114) · CSE, Dronacharya College of Engineering, Gurugram
              </p>
            </div>
          </div>

          {/* Right Runtime Controls */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setMode('full')}
                className={`px-2.5 py-1 rounded-md font-medium transition ${
                  mode === 'full' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Full Java / LLM Mode
              </button>
              <button
                type="button"
                onClick={() => setMode('strict_poc')}
                className={`px-2.5 py-1 rounded-md font-medium transition ${
                  mode === 'strict_poc' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Strict PoC (Appendix B)
              </button>
            </div>

            <div className="hidden md:flex items-center gap-1.5 text-[11px] font-mono bg-slate-900 border border-slate-800 px-2.5 py-1.5 rounded-lg text-slate-300">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>JDBC: Read-Only</span>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-4 border-t border-slate-900 bg-slate-900/60 overflow-x-auto">
          <nav className="flex items-center gap-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-medium border-b-2 transition whitespace-nowrap ${
                    active
                      ? 'border-sky-400 text-white bg-slate-900/70'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="hidden lg:flex items-center gap-2 text-[11px] text-slate-400 font-mono">
            <span>Active Fixture:</span>
            <span className="text-sky-300">{activeFixture.label}</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-5">
        {activeTab === 'workspace' && (
          <QueryWorkspace
            fixture={activeFixture}
            mode={mode}
            faultMode={faultMode}
            onFaultModeChange={setFaultMode}
            session={session}
            turns={turns}
            traces={traces}
            onSubmitQuery={handleSubmitQuery}
            onResetSession={handleResetSession}
          />
        )}

        {activeTab === 'database' && (
          <DatabaseExplorer
            activePresetId={presetId}
            fixture={activeFixture}
            onSelectPreset={(id) => {
              setPresetId(id);
              handleResetSession();
            }}
            onTrySensitivityQuery={handleTrySensitivityQuery}
          />
        )}

        {activeTab === 'evaluation' && <EvaluationSuite />}

        {activeTab === 'architecture' && <ArchitectureBlueprint />}
      </main>

      {/* Subtle Footer */}
      <footer className="border-t border-slate-200 bg-white py-3 px-4 sm:px-6 text-[11px] text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>
            B.Tech CSE Mid-Term Project-II · Submitted to Dr. Ashima Mehta (HOD) & Prof. Mrs. Vimmi Malhotra
          </span>
          <span className="font-mono">
            Interactive Prototype · Deterministic Fixture + Read-Only SQL Gate
          </span>
        </div>
      </footer>
    </div>
  );
}
