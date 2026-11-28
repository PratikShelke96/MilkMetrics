import React, { useState, useEffect } from 'react';
import { FileText, Plus, CheckCircle2, Clock, XCircle, Printer, AlertCircle, RefreshCw, X, DollarSign } from 'lucide-react';
import { apiRequest } from '../utils/api';
import type { CompanyInvoice, Company } from '../types';

export const InvoicesView: React.FC = () => {
  const [invoices, setInvoices] = useState<CompanyInvoice[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(false);

  // Print Invoice Modal
  const [selectedInvoice, setSelectedInvoice] = useState<CompanyInvoice | null>(null);

  // Record Receipt Modal
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [receiptInvoiceNumber, setReceiptInvoiceNumber] = useState('');
  const [receiptAmount, setReceiptAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('NEFT / RTGS');
  const [refNumber, setRefNumber] = useState('');
  const [receiptNotes, setReceiptNotes] = useState('');
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  const fetchInvoices = () => {
    setLoading(true);
    Promise.all([apiRequest('/api/invoices'), apiRequest('/api/companies')])
      .then(([inv, comp]) => {
        setInvoices(inv || []);
        setCompanies(comp || []);
        if (inv && inv.length > 0 && !receiptInvoiceNumber) {
          setReceiptInvoiceNumber(inv[0].invoice_number);
        }
      })
      .catch((err) => console.error('Failed to load invoices:', err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchInvoices();
  }, []);

  const selectedInvForReceipt = invoices.find((i) => i.invoice_number === receiptInvoiceNumber);

  const handleRecordReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    setReceiptLoading(true);
    setReceiptError(null);

    const val = parseFloat(receiptAmount);
    if (isNaN(val) || val <= 0) {
      setReceiptError('Please enter a valid positive payment amount.');
      setReceiptLoading(false);
      return;
    }

    try {
      if (!selectedInvForReceipt) throw new Error('Selected invoice not found');
      await apiRequest(`/api/companies/${selectedInvForReceipt.company_id}/receipts`, {
        method: 'POST',
        body: JSON.stringify({
          invoiceNumber: receiptInvoiceNumber,
          amount: val,
          paymentMethod,
          referenceNumber: refNumber.trim() || undefined,
          notes: receiptNotes.trim() || undefined,
        }),
      });

      setShowReceiptModal(false);
      setReceiptAmount('');
      setRefNumber('');
      setReceiptNotes('');
      fetchInvoices();
    } catch (err: any) {
      setReceiptError(err.message || 'Failed to record receipt.');
    } finally {
      setReceiptLoading(false);
    }
  };

  const totalInvoiced = invoices.reduce((acc, i) => acc + (i.total_amount || 0), 0);
  const totalReceived = invoices.reduce((acc, i) => acc + (i.amount_received || 0), 0);
  const totalReceivables = Math.max(0, totalInvoiced - totalReceived);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Invoices & Commercial Receipts</h1>
          <p className="text-xs text-slate-500 mt-1">
            Institutional sales invoicing, GSTIN accounting, payment receipts, and outstanding receivables.
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={() => setShowReceiptModal(true)}
            className="inline-flex items-center space-x-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <DollarSign className="w-4 h-4" />
            <span>Record Company Payment</span>
          </button>
          <button
            onClick={fetchInvoices}
            title="Refresh"
            className="p-2.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Financial Metric Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Invoiced Sales</span>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">₹{totalInvoiced.toLocaleString()}</p>
          <p className="text-[11px] text-slate-400 mt-1">From {invoices.length} delivery dispatches</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Collected Receipts</span>
          <p className="text-2xl font-extrabold text-emerald-700 mt-1">₹{totalReceived.toLocaleString()}</p>
          <p className="text-[11px] text-emerald-600/80 mt-1 font-medium">Verified bank settlements</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Outstanding Receivables</span>
          <p className="text-2xl font-extrabold text-amber-700 mt-1">₹{totalReceivables.toLocaleString()}</p>
          <p className="text-[11px] text-amber-600/80 mt-1 font-medium">Pending institutional payment</p>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Invoice #</th>
                <th className="py-3 px-4">Invoice Date</th>
                <th className="py-3 px-4">Buyer Company</th>
                <th className="py-3 px-4">Milk Type</th>
                <th className="py-3 px-4">Delivered Qty</th>
                <th className="py-3 px-4">Selling Rate</th>
                <th className="py-3 px-4">Total Amount</th>
                <th className="py-3 px-4">Received</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Invoice</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-400">Loading invoices...</td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-400">
                    No commercial invoices issued yet. Dispatches automatically generate invoices.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.invoice_number} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                      {inv.invoice_number}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">
                      <div>{inv.invoice_date}</div>
                      <div className="text-[10px] text-slate-400">Due: {inv.due_date}</div>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-900">
                      {inv.company_name}
                    </td>
                    <td className="py-3.5 px-4">
                      {inv.milk_type}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold">
                      {inv.quantity} L
                    </td>
                    <td className="py-3.5 px-4 font-mono">
                      ₹{inv.selling_rate}/L
                    </td>
                    <td className="py-3.5 px-4 font-mono font-extrabold text-slate-900 text-sm">
                      ₹{inv.total_amount.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-bold text-emerald-700">
                      ₹{inv.amount_received.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4">
                      {inv.status === 'paid' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          <CheckCircle2 className="w-3 h-3" /> Paid
                        </span>
                      ) : inv.status === 'partially_paid' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          <Clock className="w-3 h-3" /> Partial
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                          <XCircle className="w-3 h-3" /> Unpaid
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => setSelectedInvoice(inv)}
                        className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                      >
                        Print PDF
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Receipt Modal */}
      {showReceiptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 flex items-center justify-between border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Record Company Receipt</h2>
              <button onClick={() => setShowReceiptModal(false)} className="p-1 rounded-lg text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {receiptError && (
              <div className="mx-6 mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{receiptError}</span>
              </div>
            )}

            <form onSubmit={handleRecordReceipt} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Select Pending Invoice *
                </label>
                <select
                  required
                  value={receiptInvoiceNumber}
                  onChange={(e) => setReceiptInvoiceNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white font-mono font-medium"
                >
                  {invoices.map((inv) => (
                    <option key={inv.invoice_number} value={inv.invoice_number}>
                      {inv.invoice_number} — {inv.company_name} (Due: ₹{inv.total_amount - inv.amount_received})
                    </option>
                  ))}
                </select>
              </div>

              {selectedInvForReceipt && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between items-center">
                  <div>
                    <span className="text-slate-500 text-[10px] uppercase font-bold block">Outstanding On Invoice</span>
                    <span className="text-sm font-bold text-amber-700 font-mono">
                      ₹{(selectedInvForReceipt.total_amount - selectedInvForReceipt.amount_received).toLocaleString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReceiptAmount(String(selectedInvForReceipt.total_amount - selectedInvForReceipt.amount_received))}
                    className="text-xs font-bold text-emerald-700 hover:underline"
                  >
                    Pay Full Due
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Amount Received *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-2.5 font-bold text-slate-500">₹</span>
                    <input
                      type="number"
                      step="1"
                      required
                      min="1"
                      value={receiptAmount}
                      onChange={(e) => setReceiptAmount(e.target.value)}
                      placeholder="e.g. 5000"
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
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="NEFT / RTGS">NEFT / RTGS</option>
                    <option value="Bank Cheque">Bank Cheque</option>
                    <option value="UPI Business">UPI Business</option>
                    <option value="Direct Deposit">Direct Deposit</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Bank Reference / UTR Number
                </label>
                <input
                  type="text"
                  value={refNumber}
                  onChange={(e) => setRefNumber(e.target.value)}
                  placeholder="e.g. UTR/BARB26091823"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Remarks / Deposit Account
                </label>
                <input
                  type="text"
                  value={receiptNotes}
                  onChange={(e) => setReceiptNotes(e.target.value)}
                  placeholder="e.g. Credited to Bank of Maharashtra Current A/C"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowReceiptModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={receiptLoading}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
                >
                  {receiptLoading ? 'Processing...' : 'Confirm Receipt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Tax Invoice Modal */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 flex items-center justify-between border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-bold text-slate-900">Commercial Tax Invoice</h2>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => window.print()}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print PDF</span>
                </button>
                <button onClick={() => setSelectedInvoice(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-8 overflow-y-auto space-y-6 text-xs font-sans print:p-0">
              {/* Invoice Header */}
              <div className="border-b border-slate-200 pb-6 flex justify-between items-start">
                <div>
                  <h3 className="text-xl font-black text-slate-900 tracking-tight">MilkMetrics Dairy Operations</h3>
                  <p className="text-slate-500 mt-1">Raw Milk Bulk Procurement & Distribution</p>
                  <p className="text-slate-500">Center Code: CC-PUNE-01 • Shirwal Facility</p>
                  <p className="text-slate-500">GSTIN: 27AABCM9988D1Z8</p>
                </div>
                <div className="text-right">
                  <span className="text-xs uppercase font-extrabold px-2.5 py-1 rounded bg-slate-100 text-slate-700 font-mono">
                    ORIGINAL FOR RECIPIENT
                  </span>
                  <p className="font-mono font-bold text-base text-slate-900 mt-2">{selectedInvoice.invoice_number}</p>
                  <p className="text-slate-500 mt-0.5">Date: {selectedInvoice.invoice_date}</p>
                  <p className="text-slate-500">Due: {selectedInvoice.due_date}</p>
                </div>
              </div>

              {/* Bill To */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Billed To (Customer):</span>
                <p className="text-sm font-bold text-slate-900 mt-1">{selectedInvoice.company_name}</p>
                <p className="text-slate-600">Customer ID: {selectedInvoice.company_id}</p>
                <p className="text-slate-600">Dispatch Reference: {selectedInvoice.delivery_id}</p>
              </div>

              {/* Line Items Table */}
              <table className="w-full text-left text-xs border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Description</th>
                    <th className="p-3">HSN Code</th>
                    <th className="p-3">Quantity</th>
                    <th className="p-3">Rate (INR)</th>
                    <th className="p-3 text-right">Amount (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="p-3">
                      <p className="font-bold text-slate-900">Bulk Chilled Raw {selectedInvoice.milk_type} Milk</p>
                      <p className="text-[10px] text-slate-500">Chilled to ≤4°C, batch dispatch via insulated milk tanker</p>
                    </td>
                    <td className="p-3 font-mono">04012000</td>
                    <td className="p-3 font-mono font-bold">{selectedInvoice.quantity} Litres</td>
                    <td className="p-3 font-mono">₹{selectedInvoice.selling_rate.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-bold text-slate-900">
                      ₹{selectedInvoice.subtotal.toLocaleString()}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Totals */}
              <div className="flex justify-end">
                <div className="w-full sm:w-64 space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal:</span>
                    <span className="font-mono">₹{selectedInvoice.subtotal.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>GST (Exempt Raw Milk):</span>
                    <span className="font-mono">₹0.00</span>
                  </div>
                  <div className="flex justify-between text-slate-900 font-bold pt-2 border-t border-slate-200 text-sm">
                    <span>Total Invoiced:</span>
                    <span className="font-mono font-extrabold">₹{selectedInvoice.total_amount.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Amount Received:</span>
                    <span className="font-mono">₹{selectedInvoice.amount_received.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-amber-700 font-bold pt-1 border-t border-slate-100">
                    <span>Balance Due:</span>
                    <span className="font-mono">₹{(selectedInvoice.total_amount - selectedInvoice.amount_received).toLocaleString()}</span>
                  </div>
                </div>
              </div>

              {/* Footer Note */}
              <div className="pt-6 border-t border-slate-200 text-[11px] text-slate-500 flex justify-between items-end">
                <div>
                  <p className="font-bold text-slate-700">Bank Settlement Details:</p>
                  <p>Bank: State Bank of India • A/C: 9821000129381 • IFSC: SBIN0001234</p>
                  <p>Authorized Signatory: MilkMetrics Center Manager</p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-[10px] text-slate-400">Computer Generated Tax Invoice</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
