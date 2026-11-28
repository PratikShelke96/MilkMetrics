import React, { useState, useEffect } from 'react';
import {
  Building2,
  Plus,
  Truck,
  FileText,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  X,
  ChevronDown,
  ChevronUp,
  PackageCheck,
  Warehouse,
  ArrowUpRight,
  TrendingUp,
  Calendar,
  Filter
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import type { Company, CompanyOrder, InventoryBatch, CompanyDelivery } from '../types';

export const CompaniesView: React.FC = () => {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [orders, setOrders] = useState<CompanyOrder[]>([]);
  const [deliveries, setDeliveries] = useState<CompanyDelivery[]>([]);
  const [batches, setBatches] = useState<InventoryBatch[]>([]);
  const [activeTab, setActiveTab] = useState<'companies' | 'orders' | 'deliveries'>('companies');
  const [loading, setLoading] = useState(false);
  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'partially_delivered' | 'completed'>('all');
  const [expandedCompanyId, setExpandedCompanyId] = useState<string | null>(null);

  // Success Feedback Message
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Register Company Modal
  const [showCompanyModal, setShowCompanyModal] = useState(false);
  const [companyForm, setCompanyForm] = useState({
    companyName: '',
    contactPerson: '',
    phoneNumber: '',
    email: '',
    address: '',
    city: 'Pune',
    state: 'Maharashtra',
    gstin: '',
    paymentTerms: 'Net 15 Days',
    notes: '',
  });

  // Create Order Modal
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [orderCompanyId, setOrderCompanyId] = useState('');
  const [orderMilkType, setOrderMilkType] = useState<'Cow' | 'Buffalo' | 'Mixed'>('Cow');
  const [orderQuantity, setOrderQuantity] = useState('');
  const [sellingRate, setSellingRate] = useState('95.00');
  const [dispatchImmediately, setDispatchImmediately] = useState(true);
  const [orderBatchId, setOrderBatchId] = useState('');
  const [orderVehicleNumber, setOrderVehicleNumber] = useState('');
  const [orderDispatchNotes, setOrderDispatchNotes] = useState('');

  // Dispatch / Delivery Modal
  const [showDispatchModal, setShowDispatchModal] = useState(false);
  const [dispatchOrder, setDispatchOrder] = useState<CompanyOrder | null>(null);
  const [dispatchBatchId, setDispatchBatchId] = useState('');
  const [dispatchQuantity, setDispatchQuantity] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [dispatchNotes, setDispatchNotes] = useState('');

  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const fetchAll = () => {
    setLoading(true);
    Promise.all([
      apiRequest('/api/companies'),
      apiRequest('/api/orders'),
      apiRequest('/api/deliveries'),
      apiRequest('/api/inventory/batches?status=active'),
    ])
      .then(([c, o, d, b]) => {
        setCompanies(c || []);
        if (c && c.length > 0 && !orderCompanyId) {
          setOrderCompanyId(c[0].company_id);
        }
        setOrders(o || []);
        setDeliveries(d || []);
        setBatches(b || []);

        // Pre-select matching batch for orders
        if (b && b.length > 0 && !orderBatchId) {
          const matching = b.find((batch: InventoryBatch) => batch.milk_type === orderMilkType && batch.available_quantity > 0);
          setOrderBatchId(matching ? matching.batch_id : b[0].batch_id);
        }
      })
      .catch((err) => console.error('Failed to load distribution data:', err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchAll();
  }, []);

  // Update batch selection when milk type changes in order modal
  useEffect(() => {
    if (batches.length > 0) {
      const matching = batches.find((b) => b.milk_type === orderMilkType && b.available_quantity > 0);
      if (matching) {
        setOrderBatchId(matching.batch_id);
      } else {
        setOrderBatchId(batches[0].batch_id);
      }
    }
  }, [orderMilkType, batches]);

  const handleRegisterCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalLoading(true);
    setModalError(null);

    try {
      const created = await apiRequest('/api/companies', {
        method: 'POST',
        body: JSON.stringify(companyForm),
      });
      setShowCompanyModal(false);
      setCompanyForm({
        companyName: '',
        contactPerson: '',
        phoneNumber: '',
        email: '',
        address: '',
        city: 'Pune',
        state: 'Maharashtra',
        gstin: '',
        paymentTerms: 'Net 15 Days',
        notes: '',
      });
      setSuccessBanner(`Buyer company '${created.company_name}' registered successfully.`);
      setTimeout(() => setSuccessBanner(null), 5000);
      fetchAll();
    } catch (err: any) {
      setModalError(err.message || 'Failed to register company.');
    } finally {
      setModalLoading(false);
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalLoading(true);
    setModalError(null);

    const qty = parseFloat(orderQuantity);
    const rate = parseFloat(sellingRate);
    if (isNaN(qty) || qty <= 0 || isNaN(rate) || rate <= 0) {
      setModalError('Please enter valid positive quantity and selling rate.');
      setModalLoading(false);
      return;
    }

    if (dispatchImmediately) {
      if (!orderBatchId) {
        setModalError('Please select an active cold storage silo batch for instant stock deduction.');
        setModalLoading(false);
        return;
      }
      const selBatch = batches.find((b) => b.batch_id === orderBatchId);
      if (selBatch && selBatch.available_quantity < qty) {
        setModalError(
          `Insufficient stock in batch ${orderBatchId}. Available: ${selBatch.available_quantity} L, Requested: ${qty} L. Please reduce quantity or choose another batch.`
        );
        setModalLoading(false);
        return;
      }
    }

    try {
      const res = await apiRequest(`/api/companies/${orderCompanyId}/orders`, {
        method: 'POST',
        body: JSON.stringify({
          milkType: orderMilkType,
          orderedQuantity: qty,
          sellingRate: rate,
          dispatchImmediately,
          batchId: dispatchImmediately ? orderBatchId : undefined,
          vehicleNumber: dispatchImmediately ? orderVehicleNumber.trim() || undefined : undefined,
          dispatchNotes: dispatchImmediately ? orderDispatchNotes.trim() || undefined : undefined,
        }),
      });

      setShowOrderModal(false);
      setOrderQuantity('');
      setOrderVehicleNumber('');
      setOrderDispatchNotes('');

      if (dispatchImmediately) {
        setSuccessBanner(
          `Order ${res.order_id || res.order?.order_id} created & ${qty} L atomically deducted from Silo batch ${orderBatchId}. Commercial invoice generated.`
        );
      } else {
        setSuccessBanner(`Order ${res.order_id || res.order?.order_id} recorded as 'Pending Dispatch' for ${qty} L.`);
      }
      setTimeout(() => setSuccessBanner(null), 6000);

      fetchAll();
    } catch (err: any) {
      setModalError(err.message || 'Failed to place order.');
    } finally {
      setModalLoading(false);
    }
  };

  const openDispatchForOrder = (order: CompanyOrder) => {
    setDispatchOrder(order);
    const remaining = Math.round((order.ordered_quantity - order.delivered_quantity) * 100) / 100;
    setDispatchQuantity(String(remaining > 0 ? remaining : order.ordered_quantity));

    // Auto-select batch matching order's milk type with stock
    const matching = batches.find((b) => b.milk_type === order.milk_type && b.available_quantity > 0);
    if (matching) {
      setDispatchBatchId(matching.batch_id);
    } else if (batches.length > 0) {
      setDispatchBatchId(batches[0].batch_id);
    }

    setModalError(null);
    setShowDispatchModal(true);
  };

  const handleDispatchDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchOrder) return;

    setModalLoading(true);
    setModalError(null);

    const qty = parseFloat(dispatchQuantity);
    if (isNaN(qty) || qty <= 0) {
      setModalError('Please enter a valid delivered quantity.');
      setModalLoading(false);
      return;
    }

    const selBatch = batches.find((b) => b.batch_id === dispatchBatchId);
    if (selBatch && selBatch.available_quantity < qty) {
      setModalError(
        `Insufficient inventory in batch ${dispatchBatchId}. Available: ${selBatch.available_quantity} L, Requested: ${qty} L.`
      );
      setModalLoading(false);
      return;
    }

    try {
      await apiRequest(`/api/deliveries`, {
        method: 'POST',
        body: JSON.stringify({
          orderId: dispatchOrder.order_id,
          batchId: dispatchBatchId,
          deliveredQuantity: qty,
          vehicleNumber: vehicleNumber.trim() || undefined,
          dispatchNotes: dispatchNotes.trim() || undefined,
        }),
      });

      setShowDispatchModal(false);
      setDispatchOrder(null);
      setVehicleNumber('');
      setDispatchNotes('');

      setSuccessBanner(
        `Successfully dispatched ${qty} L from cold storage batch ${dispatchBatchId} for Order ${dispatchOrder.order_id}. Silo stock deducted and commercial invoice issued.`
      );
      setTimeout(() => setSuccessBanner(null), 6000);

      fetchAll();
    } catch (err: any) {
      setModalError(err.message || 'Failed to dispatch delivery.');
    } finally {
      setModalLoading(false);
    }
  };

  // Metrics calculations
  const totalPendingOrders = orders.filter((o) => o.status === 'pending' || o.status === 'partially_delivered');
  const totalPendingLitres = totalPendingOrders.reduce(
    (acc, o) => acc + Math.max(0, o.ordered_quantity - o.delivered_quantity),
    0
  );
  const totalDispatchedLitres = deliveries.reduce((acc, d) => acc + (d.delivered_quantity || 0), 0);
  const totalInvoiced = companies.reduce((acc, c) => acc + (c.total_invoiced || 0), 0);
  const totalReceivables = companies.reduce((acc, c) => acc + (c.outstanding_receivables || 0), 0);

  // Filtered orders
  const filteredOrders = orders.filter((o) => {
    if (orderFilter === 'all') return true;
    return o.status === orderFilter;
  });

  return (
    <div className="space-y-6">
      {/* Success Notification Banner */}
      {successBanner && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between shadow-xs animate-in fade-in duration-200">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successBanner}</span>
          </div>
          <button onClick={() => setSuccessBanner(null)} className="p-1 text-emerald-700 hover:text-emerald-900">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Institutional Distribution & Sales</h1>
          <p className="text-xs text-slate-500 mt-1">
            Dairy company registry, commercial bulk supply orders, atomic cold storage inventory dispatches, and automatic invoicing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowCompanyModal(true)}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Building2 className="w-4 h-4" />
            <span>Add Buyer Company</span>
          </button>
          <button
            onClick={() => {
              if (companies.length > 0 && !orderCompanyId) {
                setOrderCompanyId(companies[0].company_id);
              }
              setShowOrderModal(true);
            }}
            className="inline-flex items-center space-x-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Supply Order</span>
          </button>
          <button
            onClick={fetchAll}
            title="Refresh distribution data"
            className="p-2.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Key Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider">Registered Dairy Buyers</span>
            <Building2 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="flex items-baseline space-x-1.5">
            <span className="text-2xl font-extrabold text-slate-900">{companies.length}</span>
            <span className="text-xs text-slate-500 font-semibold">Buyers</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-2 font-medium">Commercial institutional partners</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider">Active Supply Orders</span>
            <Truck className="w-4 h-4 text-amber-600" />
          </div>
          <div className="flex items-baseline space-x-1.5">
            <span className="text-2xl font-extrabold text-amber-700">{totalPendingOrders.length}</span>
            <span className="text-xs text-slate-500 font-semibold">Orders ({totalPendingLitres} L Pending)</span>
          </div>
          <p className="text-[11px] text-amber-700 mt-2 font-medium">Awaiting cold storage fulfillment</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider">Total Dispatched Milk</span>
            <PackageCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="flex items-baseline space-x-1.5">
            <span className="text-2xl font-extrabold text-emerald-700">{totalDispatchedLitres.toLocaleString()}</span>
            <span className="text-xs text-slate-500 font-semibold">Litres</span>
          </div>
          <p className="text-[11px] text-emerald-700 mt-2 font-medium">Deducted from storage & delivered</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider">Outstanding Receivables</span>
            <TrendingUp className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="flex items-baseline space-x-1">
            <span className="text-xs font-bold text-slate-500">₹</span>
            <span className="text-2xl font-extrabold text-slate-900">{totalReceivables.toLocaleString()}</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-2 font-medium">
            Total Invoiced: ₹{totalInvoiced.toLocaleString()}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <div className="flex space-x-2">
          <button
            onClick={() => setActiveTab('companies')}
            className={`px-4 py-2 text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center space-x-1.5 ${
              activeTab === 'companies'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Registered Dairy Takers / Buyers ({companies.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('orders')}
            className={`px-4 py-2 text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center space-x-1.5 ${
              activeTab === 'orders'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Supply Orders & Dispatches ({orders.length})</span>
            {totalPendingOrders.length > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full text-[10px] bg-amber-400 text-slate-900 font-extrabold">
                {totalPendingOrders.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('deliveries')}
            className={`px-4 py-2 text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center space-x-1.5 ${
              activeTab === 'deliveries'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Delivery Receipts & Silo Deductions ({deliveries.length})</span>
          </button>
        </div>

        {activeTab === 'orders' && (
          <div className="flex items-center space-x-1 text-xs">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={orderFilter}
              onChange={(e) => setOrderFilter(e.target.value as any)}
              className="px-2 py-1 rounded-lg border border-slate-200 text-xs bg-white text-slate-700"
            >
              <option value="all">All Orders</option>
              <option value="pending">Pending Dispatch</option>
              <option value="partially_delivered">Partially Dispatched</option>
              <option value="completed">Completed / Fulfilled</option>
            </select>
          </div>
        )}
      </div>

      {/* Tab 1: Companies Directory */}
      {activeTab === 'companies' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
            <div>
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Registered Dairy Takers / Buyers ({companies.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                Institutional buyers, pending commercial demand, and cumulative financial ledger.
              </p>
            </div>
            <span className="text-[11px] text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
              Live Relational Ledger Active
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Buyer ID</th>
                  <th className="py-3 px-4">Dairy Company Name</th>
                  <th className="py-3 px-4">Contact Person</th>
                  <th className="py-3 px-4">City / State</th>
                  <th className="py-3 px-4">Order Demand & Status</th>
                  <th className="py-3 px-4">Total Invoiced</th>
                  <th className="py-3 px-4">Total Received</th>
                  <th className="py-3 px-4">Receivables</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">Loading buyers...</td>
                  </tr>
                ) : companies.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">No buyer companies registered.</td>
                  </tr>
                ) : (
                  companies.map((comp) => {
                    const compOrders = orders.filter((o) => o.company_id === comp.company_id);
                    const pendingCompOrders = compOrders.filter((o) => o.status === 'pending' || o.status === 'partially_delivered');
                    const isExpanded = expandedCompanyId === comp.company_id;

                    return (
                      <React.Fragment key={comp.company_id}>
                        <tr className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-blue-800">
                            {comp.company_id}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-slate-900">{comp.company_name}</div>
                            <div className="font-mono text-[10px] text-slate-500">{comp.gstin || 'GSTIN Not Set'}</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-slate-800">{comp.contact_person}</div>
                            <div className="text-[10px] text-slate-500 font-mono">{comp.phone_number}</div>
                          </td>
                          <td className="py-3.5 px-4 text-slate-600">
                            {comp.city}, {comp.state}
                          </td>
                          <td className="py-3.5 px-4">
                            {pendingCompOrders.length > 0 ? (
                              <div className="space-y-1">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                  <Clock className="w-3 h-3 text-amber-600" />
                                  {pendingCompOrders.length} Order Pending ({comp.pending_litres || compOrders.reduce((a, b) => a + (b.ordered_quantity - b.delivered_quantity), 0)} L)
                                </span>
                                <div className="text-[10px] text-slate-500">
                                  {comp.total_orders_count || compOrders.length} orders total ({comp.total_delivered_litres || 0} L delivered)
                                </div>
                              </div>
                            ) : (comp.total_orders_count || compOrders.length) > 0 ? (
                              <div className="space-y-1">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                  {comp.total_orders_count || compOrders.length} Fulfilled ({comp.total_delivered_litres || 0} L)
                                </span>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400 italic">No supply orders yet</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                            ₹{(comp.total_invoiced || 0).toLocaleString()}
                          </td>
                          <td className="py-3.5 px-4 font-mono font-bold text-emerald-700">
                            ₹{(comp.total_received || 0).toLocaleString()}
                          </td>
                          <td className="py-3.5 px-4 font-mono font-bold text-amber-700 text-sm">
                            ₹{(comp.outstanding_receivables || 0).toLocaleString()}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end space-x-1.5">
                              <button
                                onClick={() => {
                                  setOrderCompanyId(comp.company_id);
                                  setShowOrderModal(true);
                                }}
                                className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer"
                              >
                                + Order
                              </button>
                              {pendingCompOrders.length > 0 && (
                                <button
                                  onClick={() => openDispatchForOrder(pendingCompOrders[0])}
                                  className="px-2.5 py-1 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-lg transition-colors cursor-pointer shadow-xs inline-flex items-center gap-1"
                                >
                                  <Truck className="w-3 h-3" />
                                  <span>Dispatch</span>
                                </button>
                              )}
                              <button
                                onClick={() => setExpandedCompanyId(isExpanded ? null : comp.company_id)}
                                title="Expand orders & dispatches"
                                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                              >
                                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* Collapsible drawer showing company orders */}
                        {isExpanded && (
                          <tr className="bg-slate-50/80">
                            <td colSpan={9} className="p-4 border-t border-b border-slate-200">
                              <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
                                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                                  <div className="flex items-center space-x-2">
                                    <Truck className="w-4 h-4 text-emerald-600" />
                                    <h4 className="text-xs font-bold text-slate-900 uppercase">
                                      Orders & Dispatches for {comp.company_name}
                                    </h4>
                                  </div>
                                  <span className="text-[11px] text-slate-500 font-medium">
                                    Payment Terms: {comp.payment_terms}
                                  </span>
                                </div>

                                {compOrders.length === 0 ? (
                                  <p className="text-xs text-slate-400 py-2">
                                    No bulk orders placed yet for this dairy buyer. Click '+ Order' to create a supply order.
                                  </p>
                                ) : (
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs">
                                      <thead className="text-[10px] text-slate-500 uppercase border-b border-slate-100">
                                        <tr>
                                          <th className="py-2">Order ID</th>
                                          <th className="py-2">Milk Type</th>
                                          <th className="py-2">Ordered (L)</th>
                                          <th className="py-2">Delivered (L)</th>
                                          <th className="py-2">Pending (L)</th>
                                          <th className="py-2">Selling Rate</th>
                                          <th className="py-2">Status</th>
                                          <th className="py-2 text-right">Action</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {compOrders.map((ord) => {
                                          const remaining = Math.round((ord.ordered_quantity - ord.delivered_quantity) * 100) / 100;
                                          return (
                                            <tr key={ord.order_id}>
                                              <td className="py-2 font-mono font-bold text-blue-700">{ord.order_id}</td>
                                              <td className="py-2 font-medium">{ord.milk_type} Milk</td>
                                              <td className="py-2 font-mono font-bold">{ord.ordered_quantity} L</td>
                                              <td className="py-2 font-mono text-emerald-700 font-bold">{ord.delivered_quantity} L</td>
                                              <td className="py-2 font-mono text-amber-700 font-bold">{remaining > 0 ? `${remaining} L` : '0 L'}</td>
                                              <td className="py-2 font-mono">₹{ord.selling_rate}/L</td>
                                              <td className="py-2">
                                                {ord.status === 'completed' ? (
                                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                                    Fulfilled
                                                  </span>
                                                ) : ord.status === 'partially_delivered' ? (
                                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                                                    Partial
                                                  </span>
                                                ) : (
                                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                                                    Pending Dispatch
                                                  </span>
                                                )}
                                              </td>
                                              <td className="py-2 text-right">
                                                {ord.status !== 'completed' && (
                                                  <button
                                                    onClick={() => openDispatchForOrder(ord)}
                                                    className="px-2 py-1 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors cursor-pointer"
                                                  >
                                                    Dispatch & Deduct Stock
                                                  </button>
                                                )}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Supply Orders & Dispatches */}
      {activeTab === 'orders' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
            <div>
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Supply Orders Ledger ({filteredOrders.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                Track bulk milk orders, remaining demand, and trigger real-time stock deductions from cold storage.
              </p>
            </div>
            <button
              onClick={() => {
                if (companies.length > 0 && !orderCompanyId) {
                  setOrderCompanyId(companies[0].company_id);
                }
                setShowOrderModal(true);
              }}
              className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Order</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Order ID</th>
                  <th className="py-3 px-4">Target Dairy Buyer</th>
                  <th className="py-3 px-4">Milk Type</th>
                  <th className="py-3 px-4">Ordered Qty</th>
                  <th className="py-3 px-4">Delivered Qty</th>
                  <th className="py-3 px-4">Remaining to Fulfill</th>
                  <th className="py-3 px-4">Selling Rate</th>
                  <th className="py-3 px-4">Total Value</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Fulfillment Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-400">Loading supply orders...</td>
                  </tr>
                ) : filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-slate-400">
                      No supply orders found. Click 'New Supply Order' to place an order.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((ord) => {
                    const remaining = Math.round((ord.ordered_quantity - ord.delivered_quantity) * 100) / 100;
                    const totalVal = Math.round(ord.ordered_quantity * ord.selling_rate * 100) / 100;

                    return (
                      <tr key={ord.order_id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-blue-800">
                          {ord.order_id}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900">{ord.company_name || ord.company_id}</div>
                          <div className="font-mono text-[10px] text-slate-500">{ord.company_id}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              ord.milk_type === 'Cow'
                                ? 'bg-amber-100 text-amber-900'
                                : ord.milk_type === 'Buffalo'
                                ? 'bg-slate-200 text-slate-800'
                                : 'bg-purple-100 text-purple-900'
                            }`}
                          >
                            {ord.milk_type}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900 text-sm">
                          {ord.ordered_quantity} L
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-emerald-700">
                          {ord.delivered_quantity} L
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-amber-700">
                          {remaining > 0 ? `${remaining} L` : '0 L (Fulfilled)'}
                        </td>
                        <td className="py-3.5 px-4 font-mono">
                          ₹{ord.selling_rate}/L
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                          ₹{totalVal.toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4">
                          {ord.status === 'completed' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Fulfilled
                            </span>
                          ) : ord.status === 'partially_delivered' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-300">
                              <Clock className="w-3 h-3 text-blue-600" /> Partial ({ord.delivered_quantity} L)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                              <Clock className="w-3 h-3 text-amber-600" /> Pending Dispatch
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {ord.status !== 'completed' ? (
                            <button
                              onClick={() => openDispatchForOrder(ord)}
                              className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              <span>Dispatch Milk</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-emerald-700 font-semibold flex items-center justify-end gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Invoiced
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Completed Dispatches & Silo Stock Deductions */}
      {activeTab === 'deliveries' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
            <div>
              <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Completed Dispatches & Delivery Receipts ({deliveries.length})
              </h2>
              <p className="text-[11px] text-slate-500">
                Audited records of milk taken away from cold storage batches with tanker details and invoices.
              </p>
            </div>
            <span className="text-[11px] text-slate-600 font-mono">
              Total Volume Deducted: {totalDispatchedLitres.toLocaleString()} L
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Delivery Note ID</th>
                  <th className="py-3 px-4">Order Ref</th>
                  <th className="py-3 px-4">Dairy Buyer</th>
                  <th className="py-3 px-4">Deducted Silo Batch</th>
                  <th className="py-3 px-4">Dispatched Qty</th>
                  <th className="py-3 px-4">Selling Rate</th>
                  <th className="py-3 px-4">Total Amount</th>
                  <th className="py-3 px-4">Vehicle / Tanker</th>
                  <th className="py-3 px-4">Dispatch Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">Loading delivery notes...</td>
                  </tr>
                ) : deliveries.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-slate-400">
                      No milk dispatches executed yet. Use 'Dispatch Milk' on any pending order to deduct cold storage stock.
                    </td>
                  </tr>
                ) : (
                  deliveries.map((del) => (
                    <tr key={del.delivery_id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-blue-800">
                        {del.delivery_id}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-700">
                        {del.order_id}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-900">
                        {del.company_name || del.company_id}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-emerald-800 font-bold flex items-center gap-1">
                        <Warehouse className="w-3.5 h-3.5 text-emerald-600" />
                        {del.batch_id}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900 text-sm">
                        {del.delivered_quantity} L
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-600">
                        ₹{del.selling_rate}/L
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-emerald-800">
                        ₹{(del.total_amount || 0).toLocaleString()}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-600">
                        {del.vehicle_number || 'Standard Tanker'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 font-mono text-[11px]">
                        {del.delivery_date}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Register Company Modal */}
      {showCompanyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 flex items-center justify-between border-b border-slate-100 shrink-0">
              <h2 className="text-base font-bold text-slate-900">Register Dairy Company Buyer</h2>
              <button onClick={() => setShowCompanyModal(false)} className="p-1 rounded-lg text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="mx-6 mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2 shrink-0">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleRegisterCompany} className="p-6 space-y-4 text-xs overflow-y-auto">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">Company Legal Name *</label>
                <input
                  type="text"
                  required
                  value={companyForm.companyName}
                  onChange={(e) => setCompanyForm({ ...companyForm, companyName: e.target.value })}
                  placeholder="e.g. Sahyadri Agro & Dairy Products Ltd."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">Contact Person *</label>
                  <input
                    type="text"
                    required
                    value={companyForm.contactPerson}
                    onChange={(e) => setCompanyForm({ ...companyForm, contactPerson: e.target.value })}
                    placeholder="Vikramaditya Mane"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">Phone Number *</label>
                  <input
                    type="text"
                    required
                    value={companyForm.phoneNumber}
                    onChange={(e) => setCompanyForm({ ...companyForm, phoneNumber: e.target.value })}
                    placeholder="9850022334"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">Official Email *</label>
                  <input
                    type="email"
                    required
                    value={companyForm.email}
                    onChange={(e) => setCompanyForm({ ...companyForm, email: e.target.value })}
                    placeholder="procurement@sahyadri.com"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">GSTIN Number</label>
                  <input
                    type="text"
                    value={companyForm.gstin}
                    onChange={(e) => setCompanyForm({ ...companyForm, gstin: e.target.value })}
                    placeholder="27AAACS1234F1Z5"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">Facility Address *</label>
                <input
                  type="text"
                  required
                  value={companyForm.address}
                  onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })}
                  placeholder="MIDC Kurkumbh, Sector B"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">City</label>
                  <input
                    type="text"
                    value={companyForm.city}
                    onChange={(e) => setCompanyForm({ ...companyForm, city: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">State</label>
                  <input
                    type="text"
                    value={companyForm.state}
                    onChange={(e) => setCompanyForm({ ...companyForm, state: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">Payment Terms</label>
                  <input
                    type="text"
                    value={companyForm.paymentTerms}
                    onChange={(e) => setCompanyForm({ ...companyForm, paymentTerms: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCompanyModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalLoading}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {modalLoading ? 'Saving...' : 'Register Buyer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Order Modal */}
      {showOrderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 flex items-center justify-between border-b border-slate-100 bg-slate-50 shrink-0">
              <div>
                <h2 className="text-base font-bold text-slate-900">Create Bulk Milk Supply Order</h2>
                <p className="text-[11px] text-slate-500">Commercial supply contract with optional instant cold storage deduction.</p>
              </div>
              <button onClick={() => setShowOrderModal(false)} className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="mx-6 mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2 shrink-0">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateOrder} className="p-6 space-y-4 text-xs overflow-y-auto">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">Target Dairy Company Buyer *</label>
                <select
                  required
                  value={orderCompanyId}
                  onChange={(e) => setOrderCompanyId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white font-medium"
                >
                  {companies.map((c) => (
                    <option key={c.company_id} value={c.company_id}>
                      {c.company_name} ({c.company_id}) — {c.city}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">Milk Type *</label>
                  <select
                    value={orderMilkType}
                    onChange={(e) => setOrderMilkType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white font-medium"
                  >
                    <option value="Cow">Cow Milk</option>
                    <option value="Buffalo">Buffalo Milk</option>
                    <option value="Mixed">Mixed Milk</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">Ordered Volume (L) *</label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    min="0.1"
                    value={orderQuantity}
                    onChange={(e) => setOrderQuantity(e.target.value)}
                    placeholder="e.g. 50"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">Selling Rate (₹/L) *</label>
                  <input
                    type="number"
                    step="0.5"
                    required
                    min="1"
                    value={sellingRate}
                    onChange={(e) => setSellingRate(e.target.value)}
                    placeholder="95.00"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-xs font-bold"
                  />
                </div>
              </div>

              {/* Calculated Value */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center">
                <span className="text-slate-600 font-medium">Estimated Invoiced Amount:</span>
                <span className="text-sm font-extrabold text-slate-900 font-mono">
                  ₹{((parseFloat(orderQuantity) || 0) * (parseFloat(sellingRate) || 0)).toLocaleString()}
                </span>
              </div>

              {/* Instant Silo Stock Deduction Option */}
              <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="flex items-center space-x-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dispatchImmediately}
                      onChange={(e) => setDispatchImmediately(e.target.checked)}
                      className="w-4 h-4 text-emerald-600 rounded-md border-slate-300 focus:ring-emerald-500 cursor-pointer"
                    />
                    <span className="font-extrabold text-slate-900 text-xs">
                      ⚡ Deduct & Dispatch Immediately from Cold Storage
                    </span>
                  </label>
                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                    Recommended
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">
                  {dispatchImmediately
                    ? 'Atomically deducts this milk volume from cold storage now, records an outward dispatch movement, and issues a commercial invoice.'
                    : 'Order will be stored as Pending Dispatch. You can dispatch and deduct milk later from the Orders list.'}
                </p>

                {dispatchImmediately && (
                  <div className="space-y-3 pt-2 border-t border-emerald-200/70">
                    <div>
                      <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                        Select Cold Storage Silo Batch to Deduct From *
                      </label>
                      <select
                        required
                        value={orderBatchId}
                        onChange={(e) => setOrderBatchId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white font-mono"
                      >
                        {batches.length === 0 ? (
                          <option value="">No active batches in inventory</option>
                        ) : (
                          batches.map((b) => (
                            <option key={b.batch_id} value={b.batch_id}>
                              {b.batch_id} — {b.milk_type} ({b.available_quantity} L in {b.storage_location})
                            </option>
                          ))
                        )}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                          Tanker / Vehicle Number
                        </label>
                        <input
                          type="text"
                          value={orderVehicleNumber}
                          onChange={(e) => setOrderVehicleNumber(e.target.value)}
                          placeholder="e.g. MH-12-AB-9876"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs uppercase font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                          Dispatch Notes
                        </label>
                        <input
                          type="text"
                          value={orderDispatchNotes}
                          onChange={(e) => setOrderDispatchNotes(e.target.value)}
                          placeholder="Departure temp 4.1°C"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowOrderModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalLoading}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer shadow-xs inline-flex items-center space-x-1.5"
                >
                  {modalLoading ? (
                    <span>Processing...</span>
                  ) : dispatchImmediately ? (
                    <>
                      <Truck className="w-3.5 h-3.5" />
                      <span>Place & Deduct Stock Now</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      <span>Save Pending Order</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dispatch / Delivery Modal */}
      {showDispatchModal && dispatchOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 flex items-center justify-between border-b border-slate-100 bg-slate-50 shrink-0">
              <div>
                <h2 className="text-base font-bold text-slate-900">Dispatch Milk from Cold Storage</h2>
                <p className="text-[11px] text-slate-500">Atomically deducts silo stock, logs outward dispatch, and issues invoice.</p>
              </div>
              <button onClick={() => setShowDispatchModal(false)} className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {modalError && (
              <div className="mx-6 mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2 shrink-0">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleDispatchDelivery} className="p-6 space-y-4 text-xs overflow-y-auto">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-mono font-bold text-blue-800">{dispatchOrder.order_id}</p>
                <p className="font-bold text-slate-900">Buyer: {dispatchOrder.company_name || dispatchOrder.company_id}</p>
                <p className="text-slate-600">
                  Milk Type: {dispatchOrder.milk_type} • Selling Rate: ₹{dispatchOrder.selling_rate}/L • Remaining: {Math.max(0, dispatchOrder.ordered_quantity - dispatchOrder.delivered_quantity)} L
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Source Silo Batch (Cold Storage Inventory) *
                </label>
                <select
                  required
                  value={dispatchBatchId}
                  onChange={(e) => setDispatchBatchId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white font-mono"
                >
                  {batches.map((b) => (
                    <option key={b.batch_id} value={b.batch_id}>
                      {b.batch_id} — {b.milk_type} ({b.available_quantity} L in {b.storage_location})
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-slate-500 mt-1">
                  This stock will be atomically deducted from cold storage upon dispatch.
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Quantity to Deliver (Litres) *
                </label>
                <input
                  type="number"
                  step="0.1"
                  required
                  min="0.1"
                  value={dispatchQuantity}
                  onChange={(e) => setDispatchQuantity(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-xs font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Transport Vehicle Number
                </label>
                <input
                  type="text"
                  value={vehicleNumber}
                  onChange={(e) => setVehicleNumber(e.target.value)}
                  placeholder="e.g. MH-12-AB-9876 (Insulated Tanker)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs uppercase font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Dispatch Remarks
                </label>
                <input
                  type="text"
                  value={dispatchNotes}
                  onChange={(e) => setDispatchNotes(e.target.value)}
                  placeholder="Temperature at departure 4.2°C, seal #8291"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowDispatchModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalLoading}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer shadow-xs inline-flex items-center space-x-1.5"
                >
                  {modalLoading ? 'Deducting Stock...' : 'Dispatch & Issue Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
