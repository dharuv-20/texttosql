'use client';

import React from 'react';
import { AlertCircle, ArrowRight, Database, GitBranch, Key, Table2 } from 'lucide-react';
import { DATASET_FIXTURES, SCHEMA_METADATA } from '@/lib/datasets';
import { DatabaseFixture, DatasetPresetId } from '@/lib/types';

interface DatabaseExplorerProps {
  activePresetId: DatasetPresetId;
  fixture: DatabaseFixture;
  onSelectPreset: (id: DatasetPresetId) => void;
  onTrySensitivityQuery: (query: string) => void;
}

export default function DatabaseExplorer({
  activePresetId,
  fixture,
  onSelectPreset,
  onTrySensitivityQuery,
}: DatabaseExplorerProps) {
  const presets = Object.values(DATASET_FIXTURES);

  return (
    <div className="space-y-5">
      {/* Section 5.4 Sensitivity Fixture Switcher */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Database className="w-4 h-4 text-indigo-600" />
              PostgreSQL Fixture & Sensitivity Simulator (Appendix A + Section 5.4)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Switch live database configurations to demonstrate tie-breaking, 1-unit winner flips, empty populations, and extended multi-city tables.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onTrySensitivityQuery('Best customer by revenue in 2025')}
            className="inline-flex items-center gap-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-lg transition shadow-xs"
          >
            <span>Test Active Fixture in Workspace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {presets.map((preset) => {
            const selected = preset.id === activePresetId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                className={`text-left p-3.5 rounded-xl border transition ${
                  selected
                    ? 'bg-indigo-50/70 border-indigo-400 ring-2 ring-indigo-100'
                    : 'bg-slate-50/60 border-slate-200 hover:bg-slate-100/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-semibold ${selected ? 'text-indigo-900' : 'text-slate-800'}`}>
                    {preset.label}
                  </span>
                  {selected && (
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                      Active
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">{preset.subtitle}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Relational ER Schema + Grain Note */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-indigo-600" />
            Controlled 4-Table Relational Schema (Fig. 4.2)
          </h3>
          <span className="text-xs font-mono bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md border border-slate-200">
            customers (1:N) → orders (1:N) → order_items (N:1) ← products
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 mb-4">
          {SCHEMA_METADATA.map((tbl) => (
            <div key={tbl.table} className="rounded-lg border border-slate-200 bg-slate-50/60 overflow-hidden">
              <div className="px-3 py-2 bg-slate-900 text-white flex items-center justify-between">
                <span className="text-xs font-mono font-semibold flex items-center gap-1.5">
                  <Table2 className="w-3.5 h-3.5 text-sky-400" />
                  {tbl.table}
                </span>
              </div>
              <div className="p-2.5 space-y-1.5">
                <p className="text-[11px] text-slate-500">{tbl.purpose}</p>
                <div className="divide-y divide-slate-200/70 border-t border-slate-200 pt-1">
                  {tbl.columns.map((col) => (
                    <div key={col.name} className="py-1 flex items-center justify-between text-[11px] font-mono">
                      <span className="text-slate-800 flex items-center gap-1">
                        {col.key && <Key className="w-3 h-3 text-amber-500" />}
                        {col.name}
                      </span>
                      <span className="text-slate-500 text-[10px]">
                        {col.key ? `${col.key} · ` : ''}
                        {col.type}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 flex items-start gap-2.5 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong>Observation Grain Integrity (Section 2.3):</strong> Customer rankings query{' '}
            <code className="font-mono bg-amber-100/80 px-1 rounded">customers</code> +{' '}
            <code className="font-mono bg-amber-100/80 px-1 rounded">orders</code> only and intentionally omit{' '}
            <code className="font-mono bg-amber-100/80 px-1 rounded">order_items</code> so multi-item orders are never double-counted in order counts or header amounts. Date filtering uses half-open calendar bounds{' '}
            <code className="font-mono bg-amber-100/80 px-1 rounded">[YYYY-01-01, (YYYY+1)-01-01)</code>.
          </div>
        </div>
      </div>

      {/* Live Table Rows */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Customers */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <span className="text-xs font-mono font-semibold text-slate-800">
              customers ({fixture.customers.length} rows)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-mono text-slate-600">
                <tr>
                  <th className="px-3 py-2">customer_id</th>
                  <th className="px-3 py-2">customer_name</th>
                  <th className="px-3 py-2">city</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {fixture.customers.map((c) => (
                  <tr key={c.customer_id} className="hover:bg-slate-50">
                    <td className="px-3 py-2">{c.customer_id}</td>
                    <td className="px-3 py-2 font-semibold text-slate-800">{c.customer_name}</td>
                    <td className="px-3 py-2">{c.city}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Orders */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <span className="text-xs font-mono font-semibold text-slate-800">
              orders ({fixture.orders.length} rows)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-mono text-slate-600">
                <tr>
                  <th className="px-3 py-2">order_id</th>
                  <th className="px-3 py-2">customer_id</th>
                  <th className="px-3 py-2">order_date</th>
                  <th className="px-3 py-2">order_amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {fixture.orders.map((o) => (
                  <tr key={o.order_id} className="hover:bg-slate-50">
                    <td className="px-3 py-2">{o.order_id}</td>
                    <td className="px-3 py-2">{o.customer_id}</td>
                    <td className="px-3 py-2">{o.order_date}</td>
                    <td className="px-3 py-2 font-semibold text-slate-800">
                      {o.order_amount.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Products */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <span className="text-xs font-mono font-semibold text-slate-800">
              products ({fixture.products.length} rows)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-mono text-slate-600">
                <tr>
                  <th className="px-3 py-2">product_id</th>
                  <th className="px-3 py-2">product_name</th>
                  <th className="px-3 py-2">category</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {fixture.products.map((p) => (
                  <tr key={p.product_id} className="hover:bg-slate-50">
                    <td className="px-3 py-2">{p.product_id}</td>
                    <td className="px-3 py-2 font-semibold text-slate-800">{p.product_name}</td>
                    <td className="px-3 py-2">{p.category}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Order Items */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <span className="text-xs font-mono font-semibold text-slate-800">
              order_items ({fixture.order_items.length} rows)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 font-mono text-slate-600">
                <tr>
                  <th className="px-3 py-2">order_id</th>
                  <th className="px-3 py-2">product_id</th>
                  <th className="px-3 py-2">quantity</th>
                  <th className="px-3 py-2">unit_price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {fixture.order_items.map((oi, i) => (
                  <tr key={`${oi.order_id}-${oi.product_id}-${i}`} className="hover:bg-slate-50">
                    <td className="px-3 py-2">{oi.order_id}</td>
                    <td className="px-3 py-2">{oi.product_id}</td>
                    <td className="px-3 py-2">{oi.quantity}</td>
                    <td className="px-3 py-2">{oi.unit_price}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
