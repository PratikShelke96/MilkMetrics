import React, { useState, useEffect } from 'react';
import { Users, Search, Plus, Phone, MapPin, CheckCircle2, XCircle, ArrowRight, FileText, X, AlertCircle } from 'lucide-react';
import { apiRequest } from '../utils/api';
import type { Farmer } from '../types';

export const FarmersView: React.FC = () => {
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [villageFilter, setVillageFilter] = useState('');
  const [loading, setLoading] = useState(false);

  // Add Farmer Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [addForm, setAddForm] = useState({
    fullName: '',
    mobileNumber: '',
    address: '',
    village: '',
    taluka: 'Purandar',
    district: 'Pune',
    state: 'Maharashtra',
    pinCode: '412301',
    emergencyContact: '',
    notes: '',
  });
  const [addLoading, setAddLoading] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Farmer Details Drawer
  const [selectedFarmer, setSelectedFarmer] = useState<any | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // Statement Modal
  const [showStatementModal, setShowStatementModal] = useState(false);
  const [statementData, setStatementData] = useState<any | null>(null);

  const fetchFarmers = () => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      limit: '15',
    });
    if (search.trim()) params.set('search', search.trim());
    if (villageFilter.trim()) params.set('village', villageFilter.trim());

    apiRequest(`/api/farmers?${params.toString()}`)
      .then((res) => {
        setFarmers(res.farmers || []);
        setTotal(res.total || 0);
      })
      .catch((err) => console.error('Failed to fetch farmers:', err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchFarmers();
  }, [page, villageFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchFarmers();
  };

  const handleCreateFarmer = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddLoading(true);
    setAddError(null);

    try {
      await apiRequest('/api/farmers', {
        method: 'POST',
        body: JSON.stringify(addForm),
      });
      setShowAddModal(false);
      setAddForm({
        fullName: '',
        mobileNumber: '',
        address: '',
        village: '',
        taluka: 'Purandar',
        district: 'Pune',
        state: 'Maharashtra',
        pinCode: '412301',
        emergencyContact: '',
        notes: '',
      });
      fetchFarmers();
    } catch (err: any) {
      setAddError(err.message || 'Failed to register farmer.');
    } finally {
      setAddLoading(false);
    }
  };

  const openFarmerDetails = async (farmerId: string) => {
    setDetailsLoading(true);
    try {
      const data = await apiRequest(`/api/farmers/${farmerId}`);
      setSelectedFarmer(data);
    } catch (err) {
      console.error('Failed to load farmer details:', err);
    } finally {
      setDetailsLoading(false);
    }
  };

  const openStatement = async (farmerId: string) => {
    try {
      const data = await apiRequest(`/api/farmers/${farmerId}/statement`);
      setStatementData(data);
      setShowStatementModal(true);
    } catch (err) {
      console.error('Failed to load statement:', err);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Farmer Management</h1>
          <p className="text-xs text-slate-500 mt-1">
            Registered milk producers, village collection routes, supply totals, and payment balances.
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center space-x-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Register New Farmer</span>
        </button>
      </div>

      {/* Filters & Search */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-3">
        <form onSubmit={handleSearchSubmit} className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Farmer ID, Name, or Mobile..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </form>

        <input
          type="text"
          value={villageFilter}
          onChange={(e) => setVillageFilter(e.target.value)}
          placeholder="Filter by Village (e.g. Shirwal)"
          className="sm:w-60 px-3.5 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />
      </div>

      {/* Farmers Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Farmer ID</th>
                <th className="py-3 px-4">Full Name</th>
                <th className="py-3 px-4">Mobile</th>
                <th className="py-3 px-4">Village / District</th>
                <th className="py-3 px-4">Total Accepted</th>
                <th className="py-3 px-4">Outstanding Balance</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Loading farmers...
                  </td>
                </tr>
              ) : farmers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    No farmers found matching criteria.
                  </td>
                </tr>
              ) : (
                farmers.map((farmer) => (
                  <tr key={farmer.farmer_id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-emerald-800">
                      {farmer.farmer_id}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-900">
                      {farmer.full_name}
                    </td>
                    <td className="py-3.5 px-4 font-mono">
                      {farmer.mobile_number}
                    </td>
                    <td className="py-3.5 px-4">
                      {farmer.village}, {farmer.district}
                    </td>
                    <td className="py-3.5 px-4 font-mono">
                      {(farmer.total_accepted_litres || 0).toLocaleString()} L
                    </td>
                    <td className="py-3.5 px-4 font-bold">
                      <span className={farmer.outstanding_balance && farmer.outstanding_balance > 0 ? 'text-amber-700' : 'text-slate-600'}>
                        ₹{(farmer.outstanding_balance || 0).toLocaleString()}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      {farmer.is_active === 1 ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                          Inactive
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => openFarmerDetails(farmer.farmer_id)}
                        className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer"
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>Showing {farmers.length} of {total} farmers</span>
          <div className="flex space-x-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
            >
              Previous
            </button>
            <button
              disabled={page * 15 >= total}
              onClick={() => setPage(page + 1)}
              className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Add Farmer Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 flex items-center justify-between border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-900">Register New Milk Supplier (Farmer)</h2>
              <button onClick={() => setShowAddModal(false)} className="p-1 rounded-lg text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {addError && (
              <div className="mx-6 mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{addError}</span>
              </div>
            )}

            <form onSubmit={handleCreateFarmer} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={addForm.fullName}
                    onChange={(e) => setAddForm({ ...addForm, fullName: e.target.value })}
                    placeholder="e.g. Anand Vithalrao Kadam"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Mobile Number (10 digits) *
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    value={addForm.mobileNumber}
                    onChange={(e) => setAddForm({ ...addForm, mobileNumber: e.target.value })}
                    placeholder="9822011005"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Address Details *
                </label>
                <input
                  type="text"
                  required
                  value={addForm.address}
                  onChange={(e) => setAddForm({ ...addForm, address: e.target.value })}
                  placeholder="Gat No. or Street Name"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">Village *</label>
                  <input
                    type="text"
                    required
                    value={addForm.village}
                    onChange={(e) => setAddForm({ ...addForm, village: e.target.value })}
                    placeholder="Shirwal"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">Taluka</label>
                  <input
                    type="text"
                    value={addForm.taluka}
                    onChange={(e) => setAddForm({ ...addForm, taluka: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">District</label>
                  <input
                    type="text"
                    value={addForm.district}
                    onChange={(e) => setAddForm({ ...addForm, district: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">PIN Code</label>
                  <input
                    type="text"
                    value={addForm.pinCode}
                    onChange={(e) => setAddForm({ ...addForm, pinCode: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Livestock / Herd Notes (Optional)
                </label>
                <input
                  type="text"
                  value={addForm.notes}
                  onChange={(e) => setAddForm({ ...addForm, notes: e.target.value })}
                  placeholder="e.g. 5 Murrah Buffaloes, regular morning supplier"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="pt-2 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addLoading}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
                >
                  {addLoading ? 'Saving...' : 'Register Farmer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Farmer Details Modal */}
      {selectedFarmer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 flex items-center justify-between border-b border-slate-100 bg-slate-50">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-sm">
                  {selectedFarmer.full_name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">{selectedFarmer.full_name}</h2>
                  <p className="text-xs font-mono text-emerald-700 font-bold">{selectedFarmer.farmer_id}</p>
                </div>
              </div>
              <button onClick={() => setSelectedFarmer(null)} className="p-1 rounded-lg text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 text-xs">
              {/* Financial Snapshot */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <p className="text-slate-500 text-[10px] uppercase font-bold">Total Earnings</p>
                  <p className="text-base font-extrabold text-slate-900 mt-0.5">
                    ₹{(selectedFarmer.financial_summary?.totalEarnings || 0).toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 text-[10px] uppercase font-bold">Completed Payments</p>
                  <p className="text-base font-extrabold text-emerald-700 mt-0.5">
                    ₹{(selectedFarmer.financial_summary?.completedPayments || 0).toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 text-[10px] uppercase font-bold">Outstanding Payable</p>
                  <p className="text-base font-extrabold text-amber-700 mt-0.5">
                    ₹{(selectedFarmer.financial_summary?.outstandingBalance || 0).toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Farmer Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <p className="font-bold text-slate-500 uppercase text-[10px]">Mobile Number</p>
                  <p className="font-mono text-slate-900 mt-0.5">{selectedFarmer.mobile_number}</p>
                </div>
                <div>
                  <p className="font-bold text-slate-500 uppercase text-[10px]">Registration Date</p>
                  <p className="text-slate-900 mt-0.5">{selectedFarmer.registration_date}</p>
                </div>
                <div>
                  <p className="font-bold text-slate-500 uppercase text-[10px]">Address</p>
                  <p className="text-slate-900 mt-0.5">{selectedFarmer.address}</p>
                </div>
                <div>
                  <p className="font-bold text-slate-500 uppercase text-[10px]">Location</p>
                  <p className="text-slate-900 mt-0.5">{selectedFarmer.village}, {selectedFarmer.taluka}, {selectedFarmer.district}</p>
                </div>
              </div>

              {selectedFarmer.notes && (
                <div className="p-3 rounded-lg bg-amber-50/60 border border-amber-200/60 text-slate-700">
                  <p className="font-bold text-amber-900 text-[10px] uppercase">Notes</p>
                  <p className="mt-0.5">{selectedFarmer.notes}</p>
                </div>
              )}

              <div className="pt-2 flex justify-between items-center border-t border-slate-100">
                <button
                  onClick={() => openStatement(selectedFarmer.farmer_id)}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs flex items-center space-x-1.5 hover:bg-slate-800 transition-colors"
                >
                  <FileText className="w-4 h-4" />
                  <span>Generate Account Statement</span>
                </button>
                <button
                  onClick={() => setSelectedFarmer(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Account Statement Printable Modal */}
      {showStatementModal && statementData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 flex items-center justify-between border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-bold text-slate-900">Farmer Ledger Statement</h2>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-xs hover:bg-emerald-700"
                >
                  Print Statement
                </button>
                <button onClick={() => setShowStatementModal(false)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-6 text-xs font-sans print:p-0">
              {/* Statement Header */}
              <div className="border-b border-slate-200 pb-4 flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-black text-slate-900 tracking-tight">MilkMetrics Dairy Operations</h3>
                  <p className="text-slate-500">Center: CC-PUNE-01 • Shirwal Center</p>
                  <p className="text-slate-500">Statement Period: {statementData.startDate} to {statementData.endDate}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-slate-900">{statementData.farmer.full_name}</p>
                  <p className="font-mono text-emerald-800 font-bold">{statementData.farmer.farmer_id}</p>
                  <p className="text-slate-500">{statementData.farmer.village}</p>
                </div>
              </div>

              {/* Balance Summary Box */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <p className="text-slate-500 uppercase font-bold text-[10px]">Total Accepted Milk</p>
                  <p className="text-base font-extrabold text-slate-900 mt-0.5">
                    {statementData.summary.totalAcceptedLitres} L
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 uppercase font-bold text-[10px]">Total Gross Earnings</p>
                  <p className="text-base font-extrabold text-slate-900 mt-0.5">
                    ₹{statementData.summary.totalEarnings.toLocaleString()}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 uppercase font-bold text-[10px]">Closing Outstanding Balance</p>
                  <p className="text-base font-extrabold text-emerald-700 mt-0.5">
                    ₹{statementData.summary.outstandingBalance.toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Collections Table */}
              <div>
                <h4 className="font-bold text-slate-900 uppercase text-[11px] mb-2">Supply Collections</h4>
                <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
                  <thead className="bg-slate-100 text-slate-700 font-bold">
                    <tr>
                      <th className="p-2">Date / Shift</th>
                      <th className="p-2">Type</th>
                      <th className="p-2">Measured</th>
                      <th className="p-2">Accepted</th>
                      <th className="p-2">Rate/L</th>
                      <th className="p-2 text-right">Gross Payable</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {statementData.collections && statementData.collections.length > 0 ? (
                      statementData.collections.map((col: any) => (
                        <tr key={col.collection_id}>
                          <td className="p-2">{col.collection_date} ({col.shift})</td>
                          <td className="p-2">{col.milk_type}</td>
                          <td className="p-2 font-mono">{col.measured_quantity} L</td>
                          <td className="p-2 font-mono text-emerald-800 font-bold">{col.accepted_quantity} L</td>
                          <td className="p-2 font-mono">₹{col.applied_rate}</td>
                          <td className="p-2 text-right font-bold font-mono">₹{col.gross_payable}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="p-4 text-center text-slate-400">No collections in this period.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Payments Table */}
              <div>
                <h4 className="font-bold text-slate-900 uppercase text-[11px] mb-2">Payments Received</h4>
                <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
                  <thead className="bg-slate-100 text-slate-700 font-bold">
                    <tr>
                      <th className="p-2">Payment ID</th>
                      <th className="p-2">Date</th>
                      <th className="p-2">Method</th>
                      <th className="p-2">Ref Number</th>
                      <th className="p-2 text-right">Amount Paid</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {statementData.payments && statementData.payments.length > 0 ? (
                      statementData.payments.map((p: any) => (
                        <tr key={p.payment_id}>
                          <td className="p-2 font-mono font-bold text-slate-700">{p.payment_id}</td>
                          <td className="p-2">{p.payment_date}</td>
                          <td className="p-2">{p.payment_method}</td>
                          <td className="p-2 font-mono text-slate-500">{p.transaction_reference || 'N/A'}</td>
                          <td className="p-2 text-right font-bold text-emerald-700 font-mono">₹{p.amount}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} className="p-4 text-center text-slate-400">No payment transactions recorded.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
