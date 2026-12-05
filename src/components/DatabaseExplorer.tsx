'use client';

import React from 'react';
import { ArrowRight, Database } from 'lucide-react';
import { DATASET_FIXTURES } from '@/lib/datasets';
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
    <div className="space-y-4">
      {/* Compact Dataset Switcher */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Database className="w-4 h-4 text-indigo-600" />
            <span>Active Data:</span>
          </div>
          <select
            value={activePresetId}
            onChange={(e) => onSelectPreset(e.target.value as DatasetPresetId)}
            className="text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-800 outline-none focus:border-indigo-500"
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-500">{fixture.subtitle}</span>
        </div>

        <button
          type="button"
          onClick={() => onTrySensitivityQuery('Best customer by revenue in 2025')}
          className="inline-flex items-center gap-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 rounded-lg transition"
        >
          <span>Ask About This Data</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 4 Clean Data Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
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
