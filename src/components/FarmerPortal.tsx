import React, { useState, useEffect } from 'react';
import { Milk, DollarSign, Calendar, CheckCircle2, FileText, User, RefreshCw, XCircle, Clock, MapPin, Phone } from 'lucide-react';
import { apiRequest } from '../utils/api';
import type { UserSession, MilkCollection, FarmerPayment } from '../types';

interface FarmerPortalProps {
  user: UserSession;
}

export const FarmerPortal: React.FC<FarmerPortalProps> = ({ user }) => {
  const [profile, setProfile] = useState<any | null>(null);
  const [collections, setCollections] = useState<MilkCollection[]>([]);
  const [payments, setPayments] = useState<FarmerPayment[]>([]);
  const [activeSubTab, setActiveSubTab] = useState<'collections' | 'payments'>('collections');
  const [loading, setLoading] = useState(true);

  const farmerId = user.farmer_id || 'FMR-00001';

  const fetchFarmerData = () => {
    setLoading(true);
    Promise.all([
      apiRequest(`/api/farmers/${farmerId}`),
      apiRequest(`/api/farmers/${farmerId}/collections`),
      apiRequest(`/api/farmers/${farmerId}/payments`),
    ])
      .then(([prof, cols, pays]) => {
        setProfile(prof);
        setCollections(cols || []);
        setPayments(pays || []);
      })
      .catch((err) => console.error('Failed to load farmer portal data:', err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchFarmerData();
  }, [farmerId]);

  if (loading && !profile) {
    return (
      <div className="flex items-center justify-center p-12 text-slate-500 space-x-2">
        <RefreshCw className="w-5 h-5 animate-spin text-emerald-600" />
        <span>Loading your personal supplier records...</span>
      </div>
    );
  }

  const fin = profile?.financial_summary || {
    totalAcceptedLitres: 0,
    totalEarnings: 0,
    completedPayments: 0,
    outstandingBalance: 0,
    totalCollections: 0,
  };

  const todayStr = new Date().toISOString().split('T')[0];
  const todayCollections = collections.filter((c) => c.collection_date === todayStr);
  const todayAccepted = todayCollections.reduce((acc, c) => acc + c.accepted_quantity, 0);

  return (
    <div className="space-y-6">
      {/* Top Welcome Banner */}
      <div className="bg-gradient-to-r from-emerald-800 to-emerald-950 rounded-2xl p-6 text-white shadow-md border border-emerald-700/50 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/20">
            Farmer Self-Service Account
          </span>
          <h1 className="text-2xl font-black tracking-tight mt-1">
            {profile?.full_name || user.full_name}
          </h1>
          <p className="text-xs text-emerald-100/80 flex items-center gap-3 mt-1 font-mono">
            <span>Farmer ID: <strong>{farmerId}</strong></span>
            <span>•</span>
            <span>Village: {profile?.village || 'Shirwal'}</span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => window.print()}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>Print Ledger Statement</span>
          </button>
          <button
            onClick={fetchFarmerData}
            title="Refresh"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Outstanding Balance */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Your Pending Balance</span>
          <div className="flex items-baseline space-x-1 mt-1">
            <span className="text-xs font-bold text-emerald-700">₹</span>
            <span className="text-2xl font-black text-emerald-700">{fin.outstandingBalance.toLocaleString()}</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-2">Amount to be disbursed by center</p>
        </div>

        {/* Total Gross Earnings */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Milk Earnings</span>
          <div className="flex items-baseline space-x-1 mt-1">
            <span className="text-xs font-bold text-slate-500">₹</span>
            <span className="text-2xl font-black text-slate-900">{fin.totalEarnings.toLocaleString()}</span>
          </div>
          <p className="text-[11px] text-emerald-600 mt-2 font-medium">Standard baseline: ₹80.00/L</p>
        </div>

        {/* Total Accepted Litres */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Accepted Milk Volume</span>
          <div className="flex items-baseline space-x-1.5 mt-1">
            <span className="text-2xl font-black text-slate-900">{fin.totalAcceptedLitres.toLocaleString()}</span>
            <span className="text-xs font-semibold text-slate-500">Litres</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-2">Across {fin.totalCollections} supply sessions</p>
        </div>

        {/* Payments Received */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Payments Disbursed</span>
          <div className="flex items-baseline space-x-1 mt-1">
            <span className="text-xs font-bold text-slate-500">₹</span>
            <span className="text-2xl font-black text-slate-900">{fin.completedPayments.toLocaleString()}</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-2">{payments.length} settled payouts</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex space-x-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveSubTab('collections')}
          className={`px-4 py-2 text-xs font-bold rounded-xl transition-colors cursor-pointer ${
            activeSubTab === 'collections'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          My Milk Collections ({collections.length})
        </button>
        <button
          onClick={() => setActiveSubTab('payments')}
          className={`px-4 py-2 text-xs font-bold rounded-xl transition-colors cursor-pointer ${
            activeSubTab === 'payments'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          My Payment Settlements ({payments.length})
        </button>
      </div>

      {/* Table Content */}
      {activeSubTab === 'collections' ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Date / Shift</th>
                  <th className="py-3 px-4">Collection ID</th>
                  <th className="py-3 px-4">Milk Type</th>
                  <th className="py-3 px-4">Measured</th>
                  <th className="py-3 px-4">Accepted</th>
                  <th className="py-3 px-4">Rate Applied</th>
                  <th className="py-3 px-4">Gross Payable</th>
                  <th className="py-3 px-4">Quality Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {collections.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No milk collections recorded for your account yet.
                    </td>
                  </tr>
                ) : (
                  collections.map((col) => (
                    <tr key={col.collection_id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900">{col.collection_date}</div>
                        <div className="text-[10px] text-slate-500 capitalize">{col.shift} Shift</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-emerald-800">
                        {col.collection_id}
                      </td>
                      <td className="py-3.5 px-4 font-medium">
                        {col.milk_type}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold">
                        {col.measured_quantity} L
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-emerald-800">
                        {col.accepted_quantity} L
                      </td>
                      <td className="py-3.5 px-4 font-mono">
                        ₹{col.applied_rate}/L
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900 text-sm">
                        ₹{col.gross_payable.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4">
                        {col.quality_status === 'accepted' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-3 h-3" /> Accepted
                          </span>
                        ) : col.quality_status === 'rejected' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                            <XCircle className="w-3 h-3" /> Rejected
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            <Clock className="w-3 h-3" /> In Testing
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Payments Table */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Payment ID</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Txn / UTR Reference</th>
                  <th className="py-3 px-4">Amount Paid</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      No payment settlements recorded yet.
                    </td>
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
                      <td className="py-3.5 px-4 font-medium">
                        {p.payment_method}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-600">
                        {p.transaction_reference || 'Cash On Hand'}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-extrabold text-emerald-700 text-sm">
                        ₹{p.amount.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          <CheckCircle2 className="w-3 h-3" /> Completed
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
