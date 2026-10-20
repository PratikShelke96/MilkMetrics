import React, { useState, useEffect } from 'react';
import { DollarSign, Plus, CheckCircle2, Clock, XCircle, Search, AlertCircle, RefreshCw, X } from 'lucide-react';
import { apiRequest } from '../utils/api';
import type { FarmerPayment, Farmer } from '../types';

export const PaymentsView: React.FC = () => {
  const [payments, setPayments] = useState<(FarmerPayment & { farmer_name: string })[]>([]);
  const [farmersList, setFarmersList] = useState<Farmer[]>([]);
  const [loading, setLoading] = useState(false);

  // Record Payment Modal
  const [showModal, setShowModal] = useState(false);
  const [farmerId, setFarmerId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Bank Transfer' | 'UPI'>('UPI');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPayments = () => {
    setLoading(true);
    apiRequest('/api/payments')
      .then((res) => setPayments(res || []))
      .catch((err) => console.error('Failed to load payments:', err))
      .finally(() => setLoading(false));
  };

  const fetchFarmers = () => {
    apiRequest('/api/farmers?limit=100&isActive=true')
      .then((res) => {
        if (res.farmers && res.farmers.length > 0) {
          setFarmersList(res.farmers);
          if (!farmerId) setFarmerId(res.farmers[0].farmer_id);
        }
      })
      .catch((err) => console.error('Failed to load farmers:', err));
  };

  useEffect(() => {
    fetchPayments();
    fetchFarmers();
  }, []);

  const selectedFarmer = farmersList.find((f) => f.farmer_id === farmerId);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const val = parseFloat(amount);
    if (isNaN(val) || val <= 0) {
      setError('Please enter a valid amount greater than zero.');
      setSubmitting(false);
      return;
    }

    try {
      await apiRequest('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          farmerId,
          amount: val,
          paymentMethod,
          paymentDate,
          transactionReference: reference.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });

      setShowModal(false);
      setAmount('');
      setReference('');
      setNotes('');
      fetchPayments();
      fetchFarmers();
    } catch (err: any) {
      setError(err.message || 'Failed to record payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const totalPaid = payments.reduce((acc, p) => (p.status === 'completed' ? acc + p.amount : acc), 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Farmer Payments & Settlements</h1>
          <p className="text-xs text-slate-500 mt-1">
            Settlement allocations, UPI / Bank transfers, cash receipts, and auditable ledger balances.
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center space-x-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Record Farmer Payment</span>
          </button>
          <button
            onClick={fetchPayments}
            title="Refresh"
            className="p-2.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Top Metric Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Settled To Farmers</span>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">₹{totalPaid.toLocaleString()}</p>
          <p className="text-[11px] text-emerald-700 mt-1 font-medium">From {payments.length} ledger transactions</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Active Suppliers with Balances</span>
          <p className="text-2xl font-extrabold text-amber-700 mt-1">
            {farmersList.filter((f) => (f.outstanding_balance || 0) > 0).length} Farmers
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Awaiting partial or full payout</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Payment Methods Supported</span>
          <div className="flex gap-2 mt-2">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-bold text-xs text-slate-700">UPI Instant</span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-bold text-xs text-slate-700">NEFT / RTGS</span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-bold text-xs text-slate-700">Cash Voucher</span>
          </div>
        </div>
      </div>

      {/* Payment Ledger Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Payment ID</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Farmer Supplier</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4">Txn / UTR Reference</th>
                <th className="py-3 px-4">Amount Paid</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Recorded By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">Loading payment ledger...</td>
                </tr>
              ) : payments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">No payment transactions recorded yet.</td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.payment_id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-emerald-800">
                      {p.payment_id}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">
                      {p.payment_date}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{p.farmer_name}</div>
                      <div className="font-mono text-[10px] text-slate-500">{p.farmer_id}</div>
                    </td>
                    <td className="py-3.5 px-4 font-medium">
                      {p.payment_method}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-600">
                      {p.transaction_reference || 'Cash On Hand'}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900 text-sm">
                      ₹{p.amount.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4">
                      {p.status === 'completed' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          <CheckCircle2 className="w-3 h-3" /> Completed
                        </span>
                      ) : p.status === 'pending' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          <Clock className="w-3 h-3" /> Pending
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                          <XCircle className="w-3 h-3" /> Failed
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-600">
                      {p.recorded_by}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Payment Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 flex items-center justify-between border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Record Farmer Payment</h2>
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

            <form onSubmit={handleRecordPayment} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Select Farmer *
                </label>
                <select
                  required
                  value={farmerId}
                  onChange={(e) => setFarmerId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white font-medium"
                >
                  {farmersList.map((f) => (
                    <option key={f.farmer_id} value={f.farmer_id}>
                      {f.farmer_id} — {f.full_name} (Outstanding: ₹{(f.outstanding_balance || 0).toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>

              {selectedFarmer && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center">
                  <div>
                    <span className="text-slate-500 text-[10px] uppercase font-bold block">Current Ledger Balance</span>
                    <span className="text-sm font-bold text-slate-900">
                      ₹{(selectedFarmer.outstanding_balance || 0).toLocaleString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAmount(String(selectedFarmer.outstanding_balance || 0))}
                    className="text-xs font-bold text-emerald-700 hover:underline"
                  >
                    Pay Full Balance
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Amount (INR) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 font-bold text-slate-500">₹</span>
                    <input
                      type="number"
                      step="1"
                      required
                      min="1"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="e.g. 1000"
                      className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 font-mono text-xs font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Payment Method *
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="UPI">UPI Transfer</option>
                    <option value="Bank Transfer">Bank Transfer (NEFT)</option>
                    <option value="Cash">Cash Voucher</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Payment Date *
                </label>
                <input
                  type="date"
                  required
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Transaction / UTR Reference
                </label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="e.g. UPI/6290192837 or Bank Ref"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Remarks / Notes
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Weekly collection settlement"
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
                  {submitting ? 'Recording...' : 'Complete Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
