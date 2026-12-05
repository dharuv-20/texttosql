'use client';

import React, { useState } from 'react';
import { ArrowDown, ArrowRight, Code2, Layers, Shield } from 'lucide-react';
import { JAVA_MODULES } from '@/lib/javaBlueprints';

export default function ArchitectureBlueprint() {
  const [selectedId, setSelectedId] = useState(JAVA_MODULES[0].id);
  const activeModule = JAVA_MODULES.find((m) => m.id === selectedId) ?? JAVA_MODULES[0];

  const techStack = [
    { layer: 'Language & Control', tech: 'Java 21', role: 'Workflow orchestration, session state, validation' },
    { layer: 'Web Framework', tech: 'Spring Boot 3.3', role: 'REST controller (/api/v1/query) and DI services' },
    { layer: 'Relational DB', tech: 'PostgreSQL 16', role: '4-table schema storage and analytical SQL execution' },
    { layer: 'Connectivity', tech: 'Spring JDBC / JdbcTemplate', role: 'Parameterized queries via read-only DB role' },
    { layer: 'JSON Mapping', tech: 'Jackson ObjectMapper', role: 'Maps structured LLM output into Java QueryIntent records' },
    { layer: 'NLU / LLM Layer', tech: 'LLM API (Gemini / OpenAI)', role: 'Intent extraction, ambiguity detection & SQL drafting' },
  ];

  return (
    <div className="space-y-5">
      {/* Architecture Flowchart (Fig 3.1 / Fig 4.1) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600" />
              System Architecture & Clarification Workflow (Fig. 3.1 & Fig. 4.1)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Probabilistic LLM interpretation is isolated from deterministic Java workflow control, schema validation, and PostgreSQL JDBC execution.
            </p>
          </div>
          <span className="text-[11px] font-mono bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-full flex items-center gap-1">
            <Shield className="w-3 h-3" />
            Read-Only Least-Privilege DB Role
          </span>
        </div>

        {/* Visual Flow Diagram */}
        <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 overflow-x-auto">
          <div className="min-w-[760px] space-y-4">
            {/* Row 1 */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex-1 bg-white border border-slate-300 rounded-lg p-3 text-center shadow-2xs">
                <div className="text-xs font-semibold text-slate-800">1. User Query</div>
                <div className="text-[10px] text-slate-500 font-mono">Natural Language</div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              <div className="flex-1 bg-white border border-indigo-300 rounded-lg p-3 text-center shadow-2xs">
                <div className="text-xs font-semibold text-indigo-900">2. Spring Boot Controller</div>
                <div className="text-[10px] text-indigo-600 font-mono">QueryController.java</div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              <div className="flex-1 bg-white border border-sky-300 rounded-lg p-3 text-center shadow-2xs">
                <div className="text-xs font-semibold text-sky-900">3. LLM Intent + Schema</div>
                <div className="text-[10px] text-sky-600 font-mono">Jackson QueryIntent</div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              <div className="flex-1 bg-amber-50 border-2 border-amber-400 rounded-lg p-3 text-center shadow-2xs">
                <div className="text-xs font-bold text-amber-900">4. Ambiguous?</div>
                <div className="text-[10px] text-amber-700 font-mono">Metric / Time / Scope</div>
              </div>
            </div>

            {/* Branch Arrows */}
            <div className="grid grid-cols-2 gap-6 pt-1">
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase text-amber-800">Yes → Clarification Loop (0 SELECTs)</div>
                  <div className="text-xs text-slate-700 mt-0.5">
                    ClarificationService retains saved constraints (e.g., <code className="font-mono">year=2025</code>), asks focused follow-up, and merges user reply.
                  </div>
                </div>
                <ArrowDown className="w-4 h-4 text-amber-600 shrink-0" />
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-bold uppercase text-emerald-800">No (Or Resolved) → SQL & JDBC Execution</div>
                  <div className="text-xs text-slate-700 mt-0.5">
                    SqlGenerationService → SqlValidator (Read-only + Schema allowlist) → JdbcTemplate (PostgreSQL) → Formatted Result.
                  </div>
                </div>
                <ArrowDown className="w-4 h-4 text-emerald-600 shrink-0" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Java / Spring Boot Code Viewer + Tech Stack */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-7 bg-slate-900 rounded-xl border border-slate-800 shadow-sm overflow-hidden text-slate-100">
          <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-sky-400" />
              <span className="text-xs font-semibold">Spring Boot & Jackson Java Module Blueprint</span>
            </div>
            <span className="text-[11px] font-mono text-slate-400">{activeModule.packagePath}</span>
          </div>

          {/* File Selector Tabs */}
          <div className="flex flex-wrap gap-1 px-3 pt-2.5 border-b border-slate-800 bg-slate-950/40">
            {JAVA_MODULES.map((mod) => (
              <button
                key={mod.id}
                type="button"
                onClick={() => setSelectedId(mod.id)}
                className={`px-2 py-1.5 text-[11px] font-mono rounded-t-lg transition whitespace-nowrap ${
                  mod.id === selectedId
                    ? 'bg-slate-900 text-sky-300 border-t border-x border-slate-700'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mod.fileName}
              </button>
            ))}
          </div>

          <div className="p-4 space-y-3">
            <p className="text-xs text-slate-300 bg-slate-950/60 border border-slate-800 rounded-lg p-2.5">
              {activeModule.responsibility}
            </p>
            <pre className="text-xs font-mono text-emerald-200 overflow-x-auto leading-relaxed bg-slate-950 border border-slate-800 rounded-lg p-3.5">
              {activeModule.code}
            </pre>
          </div>
        </div>

        {/* Tech Stack Justification Table */}
        <div className="xl:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Technology Stack (Chapter 2 / Section 5)</h3>
          <div className="divide-y divide-slate-100">
            {techStack.map((item) => (
              <div key={item.layer} className="py-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">{item.tech}</span>
                  <span className="text-[11px] font-mono text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">
                    {item.layer}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">{item.role}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
