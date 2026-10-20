import React, { useState, useEffect } from 'react';
import { FileSpreadsheet, Download, RefreshCw, Filter, ArrowRight, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../utils/api';

export const ReportsView: React.FC = () => {
  const [traceabilityRows, setTraceabilityRows] = useState<any[]>([]);
  const [overview, setOverview] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchReports = () => {
    setLoading(true);
    Promise.all([
      apiRequest('/api/reports/traceability?limit=50'),
      apiRequest('/api/reports/overview'),
    ])
      .then(([t, o]) => {
        setTraceabilityRows(t || []);
        setOverview(o);
      })
      .catch((err) => console.error('Failed to load reports:', err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchReports();
  }, []);

  const exportToCSV = () => {
    if (traceabilityRows.length === 0) return;
    const headers = [
      'Collection ID',
      'Date',
      'Shift',
      'Milk Type',
      'Farmer ID',
      'Farmer Name',
      'Accepted Litres',
      'Silo Batch ID',
      'Delivery ID',
      'Delivered Litres',
      'Company Name',
      'Invoice Number',
      'Invoice Status',
    ];

    const rows = traceabilityRows.map((r) => [
      `"${r.collection_id || ''}"`,
      `"${r.collection_date || ''}"`,
      `"${r.shift || ''}"`,
      `"${r.milk_type || ''}"`,
      `"${r.farmer_id || ''}"`,
      `"${r.farmer_name || ''}"`,
      r.accepted_quantity || 0,
      `"${r.batch_id || ''}"`,
      `"${r.delivery_id || ''}"`,
      r.delivered_quantity || 0,
      `"${r.company_name || ''}"`,
      `"${r.invoice_number || ''}"`,
      `"${r.invoice_status || ''}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `milkmetrics-traceability-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const finances = overview?.finances || {
    totalFarmerEarnings: 0,
    totalFarmerPaid: 0,
    totalCompanyInvoiced: 0,
    totalCompanyReceived: 0,
    totalExpenses: 0,
  };

  const grossMargin = finances.totalCompanyInvoiced - finances.totalFarmerEarnings;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Traceability & Financial Audits</h1>
          <p className="text-xs text-slate-500 mt-1">
            Complete farm-gate to buyer dispatch traceability, P&L calculations, and CSV data exports.
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={exportToCSV}
            disabled={traceabilityRows.length === 0}
            className="inline-flex items-center space-x-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>Export Traceability CSV</span>
          </button>
          <button
            onClick={fetchReports}
            title="Refresh"
            className="p-2.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Financial Health Summary */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
          Center Procurement P&L Ledger Summary
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[10px] uppercase font-bold text-slate-500">Commercial Revenue</span>
            <p className="text-xl font-extrabold text-slate-900 mt-1 font-mono">
              ₹{finances.totalCompanyInvoiced.toLocaleString()}
            </p>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Total invoiced to buyers</span>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[10px] uppercase font-bold text-slate-500">Procurement Cost</span>
            <p className="text-xl font-extrabold text-slate-900 mt-1 font-mono">
              ₹{finances.totalFarmerEarnings.toLocaleString()}
            </p>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Total farmer intake earnings</span>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[10px] uppercase font-bold text-slate-500">Operating Expenses</span>
            <p className="text-xl font-extrabold text-slate-900 mt-1 font-mono">
              ₹{finances.totalExpenses.toLocaleString()}
            </p>
            <span className="text-[10px] text-slate-400 mt-0.5 block">Electricity, transport, testing</span>
          </div>

          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
            <span className="text-[10px] uppercase font-bold text-emerald-800">Gross Procurement Margin</span>
            <p className="text-xl font-extrabold text-emerald-800 mt-1 font-mono">
              ₹{(grossMargin - finances.totalExpenses).toLocaleString()}
            </p>
            <span className="text-[10px] text-emerald-700 mt-0.5 block">After operating overhead</span>
          </div>
        </div>
      </div>

      {/* Traceability Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <h2 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Farm-to-Dairy Traceability Matrix ({traceabilityRows.length} Records)
            </h2>
          </div>
          <span className="text-[10px] text-slate-500 font-mono">
            Linked across collections, storage batches, dispatches & invoices
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Intake Collection</th>
                <th className="py-3 px-4">Contributing Farmer</th>
                <th className="py-3 px-4">Accepted Milk</th>
                <th className="py-3 px-4">Cold Storage Batch</th>
                <th className="py-3 px-4">Commercial Dispatch</th>
                <th className="py-3 px-4">Buyer Dairy</th>
                <th className="py-3 px-4">Invoice Reference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">Loading traceability logs...</td>
                </tr>
              ) : traceabilityRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No accepted collections recorded yet.
                  </td>
                </tr>
              ) : (
                traceabilityRows.map((r, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-mono font-bold text-emerald-800">{r.collection_id}</div>
                      <div className="text-[10px] text-slate-500">{r.collection_date} ({r.shift})</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{r.farmer_name}</div>
                      <div className="font-mono text-[10px] text-slate-500">{r.farmer_id}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold">
                      {r.accepted_quantity} L {r.milk_type}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-blue-800">
                      {r.batch_id || 'Merged In Tank'}
                    </td>
                    <td className="py-3.5 px-4 font-mono">
                      {r.delivery_id ? (
                        <div>
                          <span className="font-bold text-slate-900">{r.delivery_id}</span>
                          <span className="text-[10px] text-slate-500 block">({r.delivered_quantity} L)</span>
                        </div>
                      ) : (
                        <span className="text-slate-400 italic">In Cold Storage Silo</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-800">
                      {r.company_name || 'Unassigned Stock'}
                    </td>
                    <td className="py-3.5 px-4 font-mono">
                      {r.invoice_number ? (
                        <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-slate-700">
                          {r.invoice_number}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
