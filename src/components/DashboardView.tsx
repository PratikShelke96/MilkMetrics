import React, { useState, useEffect } from 'react';
import { Milk, CheckCircle2, XCircle, Clock, Warehouse, ArrowUpRight, ArrowDownRight, RefreshCw, Plus, Users, DollarSign, Truck } from 'lucide-react';
import { apiRequest } from '../utils/api';

interface DashboardViewProps {
  onNavigate: (tab: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchOverview = () => {
    setLoading(true);
    apiRequest('/api/reports/overview')
      .then((res) => setData(res))
      .catch((err) => console.error('Failed to load dashboard metrics:', err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchOverview();
  }, []);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center p-12 text-slate-500 space-x-2">
        <RefreshCw className="w-5 h-5 animate-spin text-emerald-600" />
        <span>Loading operational metrics from database...</span>
      </div>
    );
  }

  const { today, inventory, finances, farmers, charts, allTime } = data || {
    today: { totalQuantity: 0, acceptedQuantity: 0, rejectedQuantity: 0, pendingDecisionQuantity: 0, earnings: 0 },
    inventory: { availableStockLitres: 0 },
    finances: { totalFarmerEarnings: 0, totalFarmerPaid: 0, outstandingFarmerPayables: 0, totalCompanyInvoiced: 0, totalCompanyReceived: 0, outstandingCompanyReceivables: 0 },
    farmers: { total: 0, active: 0 },
    charts: { sevenDaysTrend: [], shiftSplit: [], milkTypeBreakdown: [] },
    allTime: { totalLitresCollected: 0, totalLitresAccepted: 0, totalLitresRejected: 0 },
  };

  return (
    <div className="space-y-6">
      {/* Top Banner with Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Operations Dashboard</h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time dairy procurement, quality assurance, inventory status, and settlement ledgers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onNavigate('collections')}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Collection</span>
          </button>
          <button
            onClick={() => onNavigate('inventory')}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
          >
            <Warehouse className="w-4 h-4" />
            <span>Silo Stock</span>
          </button>
          <button
            onClick={() => onNavigate('payments')}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
          >
            <DollarSign className="w-4 h-4" />
            <span>Pay Farmers</span>
          </button>
          <button
            onClick={fetchOverview}
            title="Refresh metrics"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Primary KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Today's Collection */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Today's Milk Intake</span>
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
              <Milk className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-2xl font-extrabold text-slate-900">{today.totalQuantity.toLocaleString()}</span>
            <span className="text-xs font-semibold text-slate-500">Litres</span>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] pt-3 border-t border-slate-100">
            <span className="text-emerald-700 font-semibold flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> {today.acceptedQuantity} L accepted
            </span>
            <span className="text-rose-600 font-semibold flex items-center gap-1">
              <XCircle className="w-3.5 h-3.5" /> {today.rejectedQuantity} L rejected
            </span>
          </div>
        </div>

        {/* Card 2: Quality Queue */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Pending Quality Decisions</span>
            <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-2xl font-extrabold text-slate-900">{today.pendingDecisionQuantity.toLocaleString()}</span>
            <span className="text-xs font-semibold text-slate-500">Litres</span>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] pt-3 border-t border-slate-100">
            <span className="text-amber-700">Awaiting test approval</span>
            <button
              onClick={() => onNavigate('collections')}
              className="text-emerald-600 font-bold hover:underline"
            >
              Test Now →
            </button>
          </div>
        </div>

        {/* Card 3: Available Saleable Inventory */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Cold Storage Stock</span>
            <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
              <Warehouse className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline space-x-2">
            <span className="text-2xl font-extrabold text-slate-900">{inventory.availableStockLitres.toLocaleString()}</span>
            <span className="text-xs font-semibold text-slate-500">Available Litres</span>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] pt-3 border-t border-slate-100">
            <span className="text-slate-600">Chilled in silos #1 & #2</span>
            <button
              onClick={() => onNavigate('companies')}
              className="text-blue-600 font-bold hover:underline"
            >
              Dispatch →
            </button>
          </div>
        </div>

        {/* Card 4: Farmer Outstandings */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider">Farmer Payables</span>
            <div className="p-2 rounded-xl bg-purple-50 text-purple-600">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
          <div className="flex items-baseline space-x-1">
            <span className="text-xs font-bold text-slate-500">₹</span>
            <span className="text-2xl font-extrabold text-slate-900">{finances.outstandingFarmerPayables.toLocaleString()}</span>
          </div>
          <div className="mt-3 flex items-center justify-between text-[11px] pt-3 border-t border-slate-100">
            <span className="text-slate-500">Total Paid: ₹{finances.totalFarmerPaid.toLocaleString()}</span>
            <button
              onClick={() => onNavigate('payments')}
              className="text-purple-600 font-bold hover:underline"
            >
              Settle →
            </button>
          </div>
        </div>
      </div>

      {/* Secondary Financial Ledger Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs font-bold text-slate-500 uppercase">Commercial Sales Invoiced</p>
            <ArrowUpRight className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-xl font-extrabold text-slate-900">₹{finances.totalCompanyInvoiced.toLocaleString()}</p>
          <p className="text-[11px] text-slate-500 mt-1">
            Received: ₹{finances.totalCompanyReceived.toLocaleString()}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs font-bold text-slate-500 uppercase">Company Receivables</p>
            <ArrowDownRight className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-xl font-extrabold text-amber-700">₹{finances.outstandingCompanyReceivables.toLocaleString()}</p>
          <p className="text-[11px] text-slate-500 mt-1">Pending payments from dairy companies</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs font-bold text-slate-500 uppercase">Registered Suppliers</p>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-xl font-extrabold text-slate-900">{farmers.active} <span className="text-xs font-medium text-slate-400">/ {farmers.total} Total</span></p>
          <p className="text-[11px] text-slate-500 mt-1">Active registered farmers supplying milk</p>
        </div>
      </div>

      {/* Visual Charts: SVG Based (Zero Mock / Sourced Live from DB) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Trend Bar Chart */}
        <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Recent Daily Milk Intake Trend</h3>
              <p className="text-xs text-slate-500 mt-0.5">Sourced from collection records</p>
            </div>
            <div className="flex items-center space-x-3 text-xs">
              <span className="flex items-center gap-1.5 text-emerald-700 font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> Accepted
              </span>
              <span className="flex items-center gap-1.5 text-rose-600 font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-400"></span> Rejected
              </span>
            </div>
          </div>

          {charts.sevenDaysTrend && charts.sevenDaysTrend.length > 0 ? (
            <div className="h-48 flex items-end justify-between gap-2 pt-4 px-2">
              {charts.sevenDaysTrend.map((day: any, idx: number) => {
                const maxVal = Math.max(...charts.sevenDaysTrend.map((d: any) => d.total_litres || 1), 50);
                const acceptedHeight = Math.max(8, ((day.accepted_litres || 0) / maxVal) * 160);
                const rejectedHeight = Math.max(0, ((day.rejected_litres || 0) / maxVal) * 160);

                return (
                  <div key={idx} className="flex-1 flex flex-col items-center">
                    <div className="text-[10px] font-bold text-slate-600 mb-1">
                      {Math.round(day.total_litres)}L
                    </div>
                    <div className="w-full max-w-[40px] flex flex-col-reverse items-center gap-0.5">
                      <div
                        style={{ height: `${acceptedHeight}px` }}
                        className="w-full rounded-t-md bg-emerald-500 hover:bg-emerald-600 transition-all"
                        title={`Accepted: ${day.accepted_litres} L`}
                      ></div>
                      {rejectedHeight > 0 && (
                        <div
                          style={{ height: `${rejectedHeight}px` }}
                          className="w-full rounded-t-xs bg-rose-400 hover:bg-rose-500 transition-all"
                          title={`Rejected: ${day.rejected_litres} L`}
                        ></div>
                      )}
                    </div>
                    <span className="text-[10px] font-medium text-slate-500 mt-2 truncate max-w-[50px]">
                      {day.date.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="h-48 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
              No historical collection days recorded yet. Record your first collection to view trends.
            </div>
          )}
        </div>

        {/* Shift Distribution & Milk Type */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
          <div>
            <h3 className="text-sm font-bold text-slate-900 mb-3">Shift Collection Split</h3>
            {charts.shiftSplit && charts.shiftSplit.length > 0 ? (
              <div className="space-y-3">
                {charts.shiftSplit.map((s: any) => {
                  const total = allTime.totalLitresCollected || 1;
                  const pct = Math.round((s.quantity / total) * 100);
                  return (
                    <div key={s.shift}>
                      <div className="flex justify-between text-xs font-semibold mb-1">
                        <span className="capitalize">{s.shift} Shift</span>
                        <span className="text-slate-500">{s.quantity} L ({pct}%)</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full ${s.shift === 'morning' ? 'bg-amber-500' : 'bg-indigo-600'}`}
                        ></div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-400">No shift data recorded yet.</p>
            )}
          </div>

          <div className="pt-4 border-t border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 mb-3">Milk Type Breakdown</h3>
            {charts.milkTypeBreakdown && charts.milkTypeBreakdown.length > 0 ? (
              <div className="space-y-2">
                {charts.milkTypeBreakdown.map((m: any) => (
                  <div key={m.milk_type} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 text-xs">
                    <span className="font-semibold text-slate-700">{m.milk_type} Milk</span>
                    <span className="font-mono font-bold text-emerald-700">{m.accepted_quantity} L</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">No milk type data recorded.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
