import React, { useState, useEffect } from 'react';
import { Settings, Plus, CheckCircle2, ShieldCheck, AlertCircle, RefreshCw, X } from 'lucide-react';
import { apiRequest } from '../utils/api';
import type { ProcurementRate } from '../types';

export const RatesView: React.FC = () => {
  const [rates, setRates] = useState<ProcurementRate[]>([]);
  const [loading, setLoading] = useState(false);

  // New Rate Modal
  const [showModal, setShowModal] = useState(false);
  const [milkType, setMilkType] = useState<'Cow' | 'Buffalo' | 'Mixed'>('Cow');
  const [ratePerLitre, setRatePerLitre] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchRates = () => {
    setLoading(true);
    apiRequest('/api/procurement-rates')
      .then((res) => setRates(res || []))
      .catch((err) => console.error('Failed to load rates:', err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchRates();
  }, []);

  const handleCreateRate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const val = parseFloat(ratePerLitre);
    if (isNaN(val) || val <= 0) {
      setError('Please enter a valid rate greater than zero.');
      setSubmitting(false);
      return;
    }

    try {
      await apiRequest('/api/procurement-rates', {
        method: 'POST',
        body: JSON.stringify({
          milkType,
          ratePerLitre: val,
          effectiveFrom,
          reason: reason.trim() || 'Scheduled procurement revision',
        }),
      });

      setShowModal(false);
      setRatePerLitre('');
      setReason('');
      fetchRates();
    } catch (err: any) {
      setError(err.message || 'Failed to update rate.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Procurement Rates</h1>
          <p className="text-xs text-slate-500 mt-1">
            Configurable purchase rates per accepted litre. Default baseline: <span className="font-bold text-emerald-700">₹80.00/L</span>.
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center space-x-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Set New Rate</span>
        </button>
      </div>

      {/* Historical Integrity Notice */}
      <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 flex items-start space-x-3">
        <ShieldCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold">Historical Rate Immutability Guarantee</p>
          <p className="mt-0.5 text-amber-800 leading-relaxed">
            Changing procurement rates takes effect only for new collections from the configured effective date. Historical collection amounts remain fixed to protect farmer financial accounting integrity.
          </p>
        </div>
      </div>

      {/* Rates Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Milk Type</th>
                <th className="py-3 px-4">Rate Per Litre</th>
                <th className="py-3 px-4">Effective From</th>
                <th className="py-3 px-4">Effective To</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Updated By</th>
                <th className="py-3 px-4">Audit Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">Loading rates...</td>
                </tr>
              ) : rates.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">No rates configured.</td>
                </tr>
              ) : (
                rates.map((rate) => (
                  <tr key={rate.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-slate-900">
                      {rate.milk_type} Milk
                    </td>
                    <td className="py-3.5 px-4 font-mono font-extrabold text-sm text-emerald-800">
                      ₹{rate.rate_per_litre.toFixed(2)}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-600">
                      {rate.effective_from.slice(0, 10)}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-400">
                      {rate.effective_to ? rate.effective_to.slice(0, 10) : 'Current Active'}
                    </td>
                    <td className="py-3.5 px-4">
                      {rate.is_active === 1 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          <CheckCircle2 className="w-3 h-3" /> Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500">
                          Superseded
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-600">
                      {rate.changed_by}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 max-w-xs truncate">
                      {rate.reason}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Set Rate Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 flex items-center justify-between border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Configure Procurement Rate</h2>
              <button onClick={() => setShowModal(false)} className="p-1 rounded-lg text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="mx-6 mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleCreateRate} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Milk Type *
                </label>
                <select
                  value={milkType}
                  onChange={(e) => setMilkType(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="Cow">Cow Milk</option>
                  <option value="Buffalo">Buffalo Milk</option>
                  <option value="Mixed">Mixed Milk</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Rate Per Accepted Litre (INR) *
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 font-bold text-slate-500">₹</span>
                  <input
                    type="number"
                    step="0.5"
                    required
                    min="1"
                    value={ratePerLitre}
                    onChange={(e) => setRatePerLitre(e.target.value)}
                    placeholder="80.00"
                    className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 font-mono text-xs font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Effective From Date *
                </label>
                <input
                  type="date"
                  required
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Reason for Revision *
                </label>
                <input
                  type="text"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Seasonal price support revision approved by board"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
                >
                  {submitting ? 'Applying...' : 'Apply Rate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
