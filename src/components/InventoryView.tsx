import React, { useState, useEffect } from 'react';
import { Warehouse, ArrowUpRight, ArrowDownRight, RefreshCw, Plus, AlertCircle, History, X } from 'lucide-react';
import { apiRequest } from '../utils/api';
import type { InventoryBatch, InventoryMovement } from '../types';

export const InventoryView: React.FC = () => {
  const [summary, setSummary] = useState<any>(null);
  const [batches, setBatches] = useState<InventoryBatch[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [activeTab, setActiveTab] = useState<'batches' | 'movements'>('batches');
  const [loading, setLoading] = useState(false);

  // Adjustment Modal
  const [showAdjModal, setShowAdjModal] = useState(false);
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [adjType, setAdjType] = useState<'adjustment_loss' | 'adjustment_gain'>('adjustment_loss');
  const [adjQty, setAdjQty] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjLoading, setAdjLoading] = useState(false);
  const [adjError, setAdjError] = useState<string | null>(null);

  const fetchInventory = () => {
    setLoading(true);
    Promise.all([
      apiRequest('/api/inventory/summary'),
      apiRequest('/api/inventory/batches'),
      apiRequest('/api/inventory/movements?limit=50'),
    ])
      .then(([s, b, m]) => {
        setSummary(s);
        setBatches(b || []);
        setMovements(m || []);
        if (b && b.length > 0 && !selectedBatchId) {
          setSelectedBatchId(b[0].batch_id);
        }
      })
      .catch((err) => console.error('Failed to load inventory:', err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchInventory();
  }, []);

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdjLoading(true);
    setAdjError(null);

    const qty = parseFloat(adjQty);
    if (isNaN(qty) || qty <= 0) {
      setAdjError('Please enter a valid positive quantity.');
      setAdjLoading(false);
      return;
    }

    try {
      await apiRequest('/api/inventory/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          batchId: selectedBatchId,
          adjustmentType: adjType,
          quantity: qty,
          reason: adjReason.trim(),
        }),
      });

      setShowAdjModal(false);
      setAdjQty('');
      setAdjReason('');
      fetchInventory();
    } catch (err: any) {
      setAdjError(err.message || 'Failed to adjust inventory.');
    } finally {
      setAdjLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Cold Storage & Inventory</h1>
          <p className="text-xs text-slate-500 mt-1">
            Bulk milk storage silos, atomic batch tracking, dispatch deductions, and movement audit ledger.
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={() => setShowAdjModal(true)}
            className="inline-flex items-center space-x-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Record Stock Adjustment</span>
          </button>
          <button
            onClick={fetchInventory}
            title="Refresh"
            className="p-2.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Silo Summary Cards */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Chilled Stock</span>
            <div className="flex items-baseline space-x-1.5 mt-1">
              <span className="text-2xl font-extrabold text-slate-900">{summary.totalAvailableLitres.toLocaleString()}</span>
              <span className="text-xs text-slate-500 font-semibold">Litres</span>
            </div>
            <p className="text-[11px] text-emerald-700 mt-2 font-medium">In active cold storage batches</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Cow Milk Available</span>
            <div className="flex items-baseline space-x-1.5 mt-1">
              <span className="text-2xl font-extrabold text-slate-900">{(summary.availableByMilkType.Cow || 0).toLocaleString()}</span>
              <span className="text-xs text-slate-500 font-semibold">Litres</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-2">Silo #1 Chilled Tank</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Buffalo Milk Available</span>
            <div className="flex items-baseline space-x-1.5 mt-1">
              <span className="text-2xl font-extrabold text-slate-900">{(summary.availableByMilkType.Buffalo || 0).toLocaleString()}</span>
              <span className="text-xs text-slate-500 font-semibold">Litres</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-2">Silo #2 High Fat Tank</p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Excluded From Stock</span>
            <div className="flex items-baseline space-x-1.5 mt-1">
              <span className="text-2xl font-extrabold text-rose-700">{summary.rejectedLitres.toLocaleString()}</span>
              <span className="text-xs text-slate-500 font-semibold">L Rejected</span>
            </div>
            <p className="text-[11px] text-amber-700 mt-2 font-medium">{summary.pendingUnacceptedLitres} L awaiting quality decision</p>
          </div>
        </div>
      )}

      {/* View Toggle */}
      <div className="flex space-x-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('batches')}
          className={`px-4 py-2 text-xs font-bold rounded-xl transition-colors cursor-pointer ${
            activeTab === 'batches'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          Active Batches ({batches.length})
        </button>
        <button
          onClick={() => setActiveTab('movements')}
          className={`px-4 py-2 text-xs font-bold rounded-xl transition-colors cursor-pointer ${
            activeTab === 'movements'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          Movement Ledger ({movements.length})
        </button>
      </div>

      {/* Batches Table */}
      {activeTab === 'batches' ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Batch ID</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Storage Silo</th>
                  <th className="py-3 px-4">Available Qty</th>
                  <th className="py-3 px-4">Initial Qty</th>
                  <th className="py-3 px-4">Source Collection</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Created At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {batches.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No inventory batches created yet.
                    </td>
                  </tr>
                ) : (
                  batches.map((batch) => (
                    <tr key={batch.batch_id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-emerald-800">
                        {batch.batch_id}
                      </td>
                      <td className="py-3.5 px-4 font-medium">
                        {batch.milk_type}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {batch.storage_location}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900 text-sm">
                        {batch.available_quantity} L
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-500">
                        {batch.initial_quantity} L
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-slate-600">
                        {batch.source_collection_id || 'Merged'}
                      </td>
                      <td className="py-3.5 px-4">
                        {batch.status === 'active' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                            Depleted
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 text-[11px]">
                        {batch.created_at.slice(0, 16).replace('T', ' ')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Movements Ledger */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Movement ID</th>
                  <th className="py-3 px-4">Batch ID</th>
                  <th className="py-3 px-4">Movement Type</th>
                  <th className="py-3 px-4">Quantity</th>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Reason / Notes</th>
                  <th className="py-3 px-4">Operator</th>
                  <th className="py-3 px-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No stock movements recorded yet.
                    </td>
                  </tr>
                ) : (
                  movements.map((m) => (
                    <tr key={m.movement_id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                        {m.movement_id}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-emerald-800">
                        {m.batch_id}
                      </td>
                      <td className="py-3.5 px-4">
                        {m.movement_type === 'inward_collection' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                            <ArrowDownRight className="w-3.5 h-3.5" /> Inward Intake
                          </span>
                        ) : m.movement_type === 'outward_dispatch' ? (
                          <span className="inline-flex items-center gap-1 text-blue-700 font-bold">
                            <ArrowUpRight className="w-3.5 h-3.5" /> Outward Dispatch
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-bold">
                            Stock Adjustment
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                        {m.quantity} L
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-500">
                        {m.reference_id || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 max-w-xs truncate">
                        {m.reason}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-slate-700">
                        {m.recorded_by}
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 text-[11px]">
                        {m.created_at.slice(0, 16).replace('T', ' ')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {showAdjModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 flex items-center justify-between border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Audited Inventory Adjustment</h2>
              <button onClick={() => setShowAdjModal(false)} className="p-1 rounded-lg text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {adjError && (
              <div className="mx-6 mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{adjError}</span>
              </div>
            )}

            <form onSubmit={handleAdjustStock} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Target Batch *
                </label>
                <select
                  required
                  value={selectedBatchId}
                  onChange={(e) => setSelectedBatchId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white font-mono"
                >
                  {batches.map((b) => (
                    <option key={b.batch_id} value={b.batch_id}>
                      {b.batch_id} ({b.milk_type} - {b.available_quantity} L available)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Adjustment Type *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjType('adjustment_loss')}
                    className={`py-2 px-3 rounded-xl font-bold border text-xs cursor-pointer ${
                      adjType === 'adjustment_loss'
                        ? 'bg-rose-50 text-rose-700 border-rose-400 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    Loss / Spill / Test Sample
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjType('adjustment_gain')}
                    className={`py-2 px-3 rounded-xl font-bold border text-xs cursor-pointer ${
                      adjType === 'adjustment_gain'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-400 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    Stock Calibration Gain
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Quantity (Litres) *
                </label>
                <input
                  type="number"
                  step="0.1"
                  required
                  min="0.1"
                  value={adjQty}
                  onChange={(e) => setAdjQty(e.target.value)}
                  placeholder="e.g. 2.5"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-xs"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Justification / Audit Reason *
                </label>
                <textarea
                  required
                  rows={2}
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="e.g. Chilling pipe drainage evaporation loss verified by manager."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAdjModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjLoading}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold disabled:opacity-50"
                >
                  {adjLoading ? 'Saving...' : 'Apply Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
