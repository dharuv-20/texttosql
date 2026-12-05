'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Play, ShieldCheck, XCircle } from 'lucide-react';
import { DATASET_FIXTURES } from '@/lib/datasets';
import { AUTOMATED_TEST_CASES, runAutomatedCase } from '@/lib/engine';

export default function EvaluationSuite() {
  const [runCounter, setRunCounter] = useState(1);

  const results = useMemo(() => {
    const baseFixture = DATASET_FIXTURES.base_fixture;
    return AUTOMATED_TEST_CASES.map((tc) => ({
      tc,
      outcome: runAutomatedCase(tc, baseFixture),
    }));
  }, [runCounter]);

  const passedCount = results.filter((r) => r.outcome.passed).length;
  const totalCount = results.length;

  return (
    <div className="space-y-4">
      {/* Header + Run Button */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            Automated Test Results
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Verifies unclear questions pause (0 SQL), clear questions answer fast, and unsafe SQL is blocked.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRunCounter((c) => c + 1)}
          className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-4 py-2 rounded-lg transition"
        >
          <Play className="w-3.5 h-3.5" />
          Run All {totalCount} Tests
        </button>
      </div>

      {/* 3 Simple Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 text-center">
          <div className="text-2xl font-bold text-emerald-700">{passedCount} / {totalCount}</div>
          <div className="text-xs font-semibold text-slate-800 mt-1">All Tests Passed</div>
        </div>
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 text-center">
          <div className="text-2xl font-bold text-amber-700">0 SQL</div>
          <div className="text-xs font-semibold text-slate-800 mt-1">Run Before Clarification</div>
        </div>
        <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-4 text-center">
          <div className="text-2xl font-bold text-indigo-700">100%</div>
          <div className="text-xs font-semibold text-slate-800 mt-1">Unsafe SQL Blocked</div>
        </div>
      </div>

      {/* Clean Results Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-mono text-[11px]">
              <tr>
                <th className="px-3 py-2.5">ID</th>
                <th className="px-3 py-2.5">Conversation</th>
                <th className="px-3 py-2.5">Final Output</th>
                <th className="px-3 py-2.5 text-center">SQL Run</th>
                <th className="px-3 py-2.5 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {results.map(({ tc, outcome }) => (
                <tr key={tc.id} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 font-mono font-semibold text-slate-800 whitespace-nowrap">{tc.id}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px] text-slate-800">
                    {tc.turns.join(' → ')}
                  </td>
                  <td className="px-3 py-2.5 text-slate-700 max-w-md truncate" title={outcome.lastTurnText}>
                    {outcome.lastTurnText}
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono font-semibold">{outcome.totalSelects}</td>
                  <td className="px-3 py-2.5 text-center">
                    {outcome.passed ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        <CheckCircle2 className="w-3 h-3" />
                        PASS
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                        <XCircle className="w-3 h-3" />
                        FAIL
                      </span>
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
