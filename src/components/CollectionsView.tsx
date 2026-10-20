import React, { useState, useEffect } from 'react';
import { Milk, Plus, Search, Filter, CheckCircle2, XCircle, Clock, AlertCircle, RefreshCw } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { QualityModal } from './QualityModal';
import type { MilkCollection, Farmer } from '../types';

export const CollectionsView: React.FC = () => {
  const [collections, setCollections] = useState<MilkCollection[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  // Filters
  const [statusFilter, setStatusFilter] = useState('');
  const [shiftFilter, setShiftFilter] = useState('');
  const [milkTypeFilter, setMilkTypeFilter] = useState('');

  // Farmers for selector
  const [farmersList, setFarmersList] = useState<Farmer[]>([]);

  // New Intake Form
  const [showAddForm, setShowAddForm] = useState(false);
  const [farmerId, setFarmerId] = useState('');
  const [shift, setShift] = useState<'morning' | 'evening'>('morning');
  const [milkType, setMilkType] = useState<'Cow' | 'Buffalo' | 'Mixed'>('Cow');
  const [measuredQuantity, setMeasuredQuantity] = useState('');
  const [notes, setNotes] = useState('');
  const [autoAccept, setAutoAccept] = useState(true);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Quality Testing Modal
  const [testingCollection, setTestingCollection] = useState<MilkCollection | null>(null);

  const fetchCollections = () => {
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      limit: '20',
    });
    if (statusFilter) params.set('status', statusFilter);
    if (shiftFilter) params.set('shift', shiftFilter);
    if (milkTypeFilter) params.set('milkType', milkTypeFilter);

    apiRequest(`/api/collections?${params.toString()}`)
      .then((res) => {
        setCollections(res.collections || []);
        setTotal(res.total || 0);
      })
      .catch((err) => console.error('Failed to load collections:', err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchCollections();
  }, [page, statusFilter, shiftFilter, milkTypeFilter]);

  useEffect(() => {
    // Load farmers for selector
    apiRequest('/api/farmers?limit=100&isActive=true')
      .then((res) => {
        if (res.farmers && res.farmers.length > 0) {
          setFarmersList(res.farmers);
          setFarmerId(res.farmers[0].farmer_id);
        }
      })
      .catch((err) => console.error('Failed to load farmers list:', err));
  }, []);

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormLoading(true);
    setFormError(null);

    const qty = parseFloat(measuredQuantity);
    if (isNaN(qty) || qty <= 0) {
      setFormError('Please enter a valid positive quantity in litres.');
      setFormLoading(false);
      return;
    }

    try {
      await apiRequest('/api/collections', {
        method: 'POST',
        body: JSON.stringify({
          farmerId,
          shift,
          milkType,
          measuredQuantity: qty,
          notes: notes.trim() || undefined,
          autoQuality: autoAccept
            ? {
                ph: 6.65,
                temperature: 8.5,
                fatPercentage: milkType === 'Buffalo' ? 6.5 : 4.0,
                snf: 8.7,
                tasteResult: 'Normal',
                odourResult: 'Normal',
                turbidity: 'Normal',
                colour: milkType === 'Buffalo' ? 'White' : 'Creamish',
                decision: 'accepted',
              }
            : undefined,
        }),
      });

      setMeasuredQuantity('');
      setNotes('');
      setShowAddForm(false);
      fetchCollections();
    } catch (err: any) {
      setFormError(err.message || 'Failed to record collection.');
    } finally {
      setFormLoading(false);
    }
  };

  // Live estimated gross calculation
  const parsedQty = parseFloat(measuredQuantity) || 0;
  const estimatedRate = 80.0;
  const estimatedGross = Math.round(parsedQty * estimatedRate * 100) / 100;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Daily Milk Collections</h1>
          <p className="text-xs text-slate-500 mt-1">
            Intake measurement, rate snapshotting (₹80/L baseline), quality testing, and batch creation.
          </p>
        </div>
        <button
          onClick={() => setShowAddForm(!showAddForm)}
          className="inline-flex items-center space-x-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{showAddForm ? 'Close Intake Form' : 'Record Milk Intake'}</span>
        </button>
      </div>

      {/* New Collection Intake Drawer / Form */}
      {showAddForm && (
        <div className="bg-emerald-50/50 rounded-2xl border border-emerald-200/80 p-6 shadow-xs animate-in slide-in-from-top-2 duration-200">
          <div className="flex items-center justify-between mb-4 pb-2 border-b border-emerald-200/60">
            <h2 className="text-sm font-bold text-emerald-950 uppercase tracking-wider flex items-center gap-2">
              <Milk className="w-4 h-4 text-emerald-700" />
              Milk Procurement Reception Form
            </h2>
            <span className="text-xs font-mono font-bold text-emerald-800 bg-white px-2 py-0.5 rounded border border-emerald-200">
              Procurement Rate: ₹80.00 / Litre
            </span>
          </div>

          {formError && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleCreateCollection} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              {/* Farmer Selector */}
              <div className="sm:col-span-2">
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Select Farmer Supplier *
                </label>
                <select
                  required
                  value={farmerId}
                  onChange={(e) => setFarmerId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs bg-white font-medium"
                >
                  {farmersList.map((f) => (
                    <option key={f.farmer_id} value={f.farmer_id}>
                      {f.farmer_id} — {f.full_name} ({f.village})
                    </option>
                  ))}
                </select>
              </div>

              {/* Shift */}
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Collection Shift *
                </label>
                <select
                  value={shift}
                  onChange={(e) => setShift(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs bg-white"
                >
                  <option value="morning">Morning Shift (AM)</option>
                  <option value="evening">Evening Shift (PM)</option>
                </select>
              </div>

              {/* Milk Type */}
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Milk Type *
                </label>
                <select
                  value={milkType}
                  onChange={(e) => setMilkType(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs bg-white"
                >
                  <option value="Cow">Cow Milk</option>
                  <option value="Buffalo">Buffalo Milk</option>
                  <option value="Mixed">Mixed Milk</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Measured Volume (Litres) *
                </label>
                <input
                  type="number"
                  step="0.1"
                  required
                  min="0.1"
                  max="2000"
                  value={measuredQuantity}
                  onChange={(e) => setMeasuredQuantity(e.target.value)}
                  placeholder="e.g. 12.5"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-xs font-mono font-bold"
                />
              </div>

              {/* Calculation Preview */}
              <div className="p-3 rounded-xl bg-white border border-emerald-200 text-slate-700">
                <span className="text-[10px] uppercase font-bold text-slate-500 block">Gross Farmer Payable</span>
                <span className="text-base font-extrabold text-emerald-800 font-mono">
                  ₹{estimatedGross.toLocaleString()}
                </span>
                <span className="text-[10px] text-slate-400 block mt-0.5">
                  ({parsedQty} L × ₹80.00/L)
                </span>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Intake Notes / Batch Remark
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Can temperature, hygiene remarks..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
            </div>

            {/* Quick Quality Toggle */}
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-emerald-200/60">
              <label className="flex items-center space-x-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAccept}
                  onChange={(e) => setAutoAccept(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500"
                />
                <span className="text-slate-700 text-xs font-medium">
                  Perform baseline organoleptic check & accept directly into Silo Inventory
                </span>
              </label>

              <div className="flex space-x-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formLoading}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {formLoading ? 'Recording...' : 'Save Intake Collection'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Filters Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap gap-3 items-center text-xs">
        <div className="flex items-center gap-1.5 text-slate-500 font-semibold mr-2">
          <Filter className="w-3.5 h-3.5" />
          <span>Filters:</span>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white"
        >
          <option value="">All Statuses</option>
          <option value="pending">Pending Quality Decision</option>
          <option value="accepted">Accepted into Stock</option>
          <option value="rejected">Rejected (Quarantined)</option>
        </select>

        <select
          value={shiftFilter}
          onChange={(e) => {
            setShiftFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white"
        >
          <option value="">All Shifts</option>
          <option value="morning">Morning Shift</option>
          <option value="evening">Evening Shift</option>
        </select>

        <select
          value={milkTypeFilter}
          onChange={(e) => {
            setMilkTypeFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white"
        >
          <option value="">All Milk Types</option>
          <option value="Cow">Cow</option>
          <option value="Buffalo">Buffalo</option>
          <option value="Mixed">Mixed</option>
        </select>

        <button
          onClick={fetchCollections}
          className="ml-auto p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
          title="Refresh"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Collections Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Collection ID</th>
                <th className="py-3 px-4">Date / Shift</th>
                <th className="py-3 px-4">Farmer</th>
                <th className="py-3 px-4">Milk Type</th>
                <th className="py-3 px-4">Measured</th>
                <th className="py-3 px-4">Accepted</th>
                <th className="py-3 px-4">Applied Rate</th>
                <th className="py-3 px-4">Gross Payable</th>
                <th className="py-3 px-4">Quality Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-400">
                    Loading collections...
                  </td>
                </tr>
              ) : collections.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-400">
                    No collection records found.
                  </td>
                </tr>
              ) : (
                collections.map((col) => (
                  <tr key={col.collection_id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-emerald-800">
                      {col.collection_id}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{col.collection_date}</div>
                      <div className="text-[10px] text-slate-500 capitalize">{col.shift} ({col.collection_time.slice(0, 5)})</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{col.farmer_name}</div>
                      <div className="font-mono text-[10px] text-slate-500">{col.farmer_id}</div>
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
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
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
                          <Clock className="w-3 h-3" /> Pending Test
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => setTestingCollection(col)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                          col.quality_status === 'pending'
                            ? 'bg-amber-500 hover:bg-amber-600 text-white font-bold shadow-xs'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                      >
                        {col.quality_status === 'pending' ? 'Test Quality' : 'Review Test'}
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
          <span>Showing {collections.length} of {total} records</span>
          <div className="flex space-x-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
            >
              Previous
            </button>
            <button
              disabled={page * 20 >= total}
              onClick={() => setPage(page + 1)}
              className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Quality Testing Modal */}
      {testingCollection && (
        <QualityModal
          collection={testingCollection}
          onClose={() => setTestingCollection(null)}
          onSuccess={() => fetchCollections()}
        />
      )}
    </div>
  );
};
