import React, { useState, useEffect } from 'react';
import { Milk, ShieldCheck, CheckCircle2, ArrowRight, Activity, Users, Truck, Sparkles, Building2, Phone, Mail, MapPin, Send, AlertCircle } from 'lucide-react';
import { apiRequest } from '../utils/api';

interface LandingPageProps {
  onOpenLogin: () => void;
  onEnterApp: () => void;
  isAuthenticated: boolean;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onOpenLogin, onEnterApp, isAuthenticated }) => {
  const [stats, setStats] = useState({
    registeredFarmers: 4,
    partnerCompanies: 2,
    totalLitresTracked: 0,
    totalCollections: 0,
    centerCode: 'CC-PUNE-01',
    demonstrationDataNotice: 'Verified records sourced from live database.',
  });

  const [enquiryForm, setEnquiryForm] = useState({
    name: '',
    contact: '',
    category: 'Farmer Registration',
    message: '',
  });
  const [enquirySubmitting, setEnquirySubmitting] = useState(false);
  const [enquirySuccess, setEnquirySuccess] = useState<string | null>(null);
  const [enquiryError, setEnquiryError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest('/api/public/stats')
      .then((res) => {
        if (res && res.registeredFarmers !== undefined) {
          setStats(res);
        }
      })
      .catch((err) => console.error('Failed to load public stats:', err));
  }, []);

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnquirySubmitting(true);
    setEnquirySuccess(null);
    setEnquiryError(null);

    try {
      const res = await apiRequest('/api/public/enquiry', {
        method: 'POST',
        body: JSON.stringify(enquiryForm),
      });
      setEnquirySuccess(res.message || 'Your enquiry has been received.');
      setEnquiryForm({ name: '', contact: '', category: 'Farmer Registration', message: '' });
    } catch (err: any) {
      setEnquiryError(err.message || 'Failed to submit enquiry. Please try again.');
    } finally {
      setEnquirySubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col text-slate-800">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-emerald-900 via-emerald-800 to-slate-900 text-white pt-20 pb-24 px-4 sm:px-6 lg:px-10 xl:px-12">
        <div className="absolute inset-0 bg-[radial-gradient(#10b981_1px,transparent_1px)] [background-size:24px_24px] opacity-15"></div>
        <div className="relative w-full text-center">
          <div className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-semibold uppercase tracking-wider mb-6">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <span>Digital Milk Procurement & Intermediary Distribution</span>
          </div>

          <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white mb-6 leading-tight">
            Smarter Milk Procurement. <br />
            <span className="text-emerald-400">Transparent Dairy Operations.</span>
          </h1>

          <p className="max-w-2xl mx-auto text-lg sm:text-xl text-emerald-100/90 mb-10 leading-relaxed">
            MilkMetrics bridges local dairy farmers and commercial buyers with real-time intake recording, calibrated quality testing, strict rate snapshotting, batch inventory, and verifiable payouts.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            {isAuthenticated ? (
              <button
                onClick={onEnterApp}
                className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-base shadow-lg shadow-emerald-500/30 transition-all flex items-center justify-center space-x-2 cursor-pointer"
              >
                <span>Enter Operations Workspace</span>
                <ArrowRight className="w-5 h-5" />
              </button>
            ) : (
              <button
                onClick={onOpenLogin}
                className="w-full sm:w-auto px-8 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-base shadow-lg shadow-emerald-500/30 transition-all flex items-center justify-center space-x-2 cursor-pointer"
              >
                <span>Sign In to Center Portal</span>
                <ArrowRight className="w-5 h-5" />
              </button>
            )}
            <a
              href="#how-it-works"
              className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-base border border-white/20 transition-all text-center"
            >
              How It Works
            </a>
          </div>

          {/* Quick Stats Banner */}
          <div className="mt-16 grid grid-cols-2 md:grid-cols-4 gap-4 w-full max-w-6xl mx-auto text-left">
            <div className="bg-white/10 backdrop-blur-md border border-white/10 rounded-2xl p-4">
              <p className="text-xs font-medium text-emerald-200">Registered Farmers</p>
              <p className="text-2xl font-extrabold text-white mt-1">{stats.registeredFarmers}</p>
              <p className="text-[11px] text-emerald-300/70 mt-0.5">Active suppliers</p>
            </div>
            <div className="bg-white/10 backdrop-blur-md border border-white/10 rounded-2xl p-4">
              <p className="text-xs font-medium text-emerald-200">Default Rate</p>
              <p className="text-2xl font-extrabold text-white mt-1">₹80.00</p>
              <p className="text-[11px] text-emerald-300/70 mt-0.5">Per accepted litre</p>
            </div>
            <div className="bg-white/10 backdrop-blur-md border border-white/10 rounded-2xl p-4">
              <p className="text-xs font-medium text-emerald-200">Litres Tracked</p>
              <p className="text-2xl font-extrabold text-white mt-1">{stats.totalLitresTracked.toLocaleString()} L</p>
              <p className="text-[11px] text-emerald-300/70 mt-0.5">From intake collections</p>
            </div>
            <div className="bg-white/10 backdrop-blur-md border border-white/10 rounded-2xl p-4">
              <p className="text-xs font-medium text-emerald-200">Partner Dairies</p>
              <p className="text-2xl font-extrabold text-white mt-1">{stats.partnerCompanies}</p>
              <p className="text-[11px] text-emerald-300/70 mt-0.5">Institutional buyers</p>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section id="how-it-works" className="py-20 w-full px-4 sm:px-6 lg:px-10 xl:px-12">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <span className="text-xs font-bold text-emerald-600 uppercase tracking-widest bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
            End-To-End Workflow
          </span>
          <h2 className="text-3xl font-extrabold text-slate-900 mt-4 sm:text-4xl">
            Traceable from Farm Gate to Distribution Tanker
          </h2>
          <p className="text-slate-600 mt-3 text-base sm:text-lg">
            Every litre is tracked with immutable rate snapshots, organoleptic and physicochemical testing, and auditable inventory ledgers.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Step 1 */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm relative hover:border-emerald-500/50 transition-all">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-lg mb-4">
              1
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-2">Farmer Identification & Intake</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Farmer brings milk in morning or evening shift. Operator verifies identity via human-readable ID (e.g. <span className="font-mono text-emerald-700">FMR-00001</span>), selects milk type (Cow/Buffalo/Mixed), and records exact measured volume.
            </p>
          </div>

          {/* Step 2 */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm relative hover:border-emerald-500/50 transition-all">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-lg mb-4">
              2
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-2">Quality Inspection & Heuristics</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Physicochemical testing (pH, temperature, fat %, SNF) and sensory evaluations are entered. Calibrated advisory ML analyzes sample compliance without bypassing human inspection.
            </p>
          </div>

          {/* Step 3 */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm relative hover:border-emerald-500/50 transition-all">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-lg mb-4">
              3
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-2">Acceptance & Silo Storage</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Accepted milk immediately forms a batch in cold storage inventory. Gross payable is locked at the snapshot procurement rate (₹80/L). Rejected milk is quarantined and barred from saleable inventory.
            </p>
          </div>

          {/* Step 4 */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm relative hover:border-emerald-500/50 transition-all">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-lg mb-4">
              4
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-2">Farmer Payment Ledger</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Farmer earnings accumulate in an auditable ledger. Payments via UPI, Bank Transfer, or Cash automatically deduct from outstanding balance with complete transaction statements.
            </p>
          </div>

          {/* Step 5 */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm relative hover:border-emerald-500/50 transition-all">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-lg mb-4">
              5
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-2">Commercial Distribution</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Partner dairy companies place volume supply orders. Dispatch dispatches milk from available batches with atomic deduction, preventing negative stock or double allocation.
            </p>
          </div>

          {/* Step 6 */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm relative hover:border-emerald-500/50 transition-all">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-lg mb-4">
              6
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-2">Invoicing & Traceability</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Invoices are automatically issued per dispatch. Company receipts update receivables. Traceability records connect the dispatched batch back to the contributing farmers.
            </p>
          </div>
        </div>
      </section>

      {/* Verified Partner Companies Section */}
      <section className="py-16 bg-white border-y border-slate-200">
        <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12">
          <div className="text-center mb-10">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Verified Dairy Procurement Partners</p>
            <h3 className="text-xl font-bold text-slate-900 mt-1">Supplying Regional Dairy Processors</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-5xl mx-auto">
            <div className="flex items-center space-x-4 p-5 rounded-2xl border border-slate-200 bg-slate-50/50">
              <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-lg shrink-0">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <p className="font-bold text-slate-900">Sahyadri Agro & Dairy Products Ltd.</p>
                <p className="text-xs text-slate-500 mt-0.5">MIDC Kurkumbh, Sector B • GSTIN: 27AAACS1234F1Z5</p>
                <span className="inline-block mt-2 text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                  Registered Institutional Buyer
                </span>
              </div>
            </div>

            <div className="flex items-center space-x-4 p-5 rounded-2xl border border-slate-200 bg-slate-50/50">
              <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-lg shrink-0">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <p className="font-bold text-slate-900">Panchamrut Foods & Milk Union</p>
                <p className="text-xs text-slate-500 mt-0.5">Baramati Industrial Area • GSTIN: 27AABCP5678G2Z3</p>
                <span className="inline-block mt-2 text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                  Registered Institutional Buyer
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Enquiry Form & Contact Section */}
      <section className="py-20 w-full px-4 sm:px-6 lg:px-10 xl:px-12">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
          <div>
            <span className="text-xs font-bold text-emerald-600 uppercase tracking-widest bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
              Collection Center Office
            </span>
            <h2 className="text-3xl font-extrabold text-slate-900 mt-4">
              Get in Touch with Center Operations
            </h2>
            <p className="text-slate-600 mt-3 text-base">
              Whether you are a dairy farmer seeking fair daily procurement or a milk packaging company needing steady chilled supply, our center operations team is here to assist.
            </p>

            <div className="mt-8 space-y-4">
              <div className="flex items-center space-x-3 text-slate-700">
                <MapPin className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="text-sm">Main Collection Center, Shirwal-Khandala Road, Dist. Satara / Pune, Maharashtra</span>
              </div>
              <div className="flex items-center space-x-3 text-slate-700">
                <Phone className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="text-sm">+91 98220 12345 (Operations Hotline)</span>
              </div>
              <div className="flex items-center space-x-3 text-slate-700">
                <Mail className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="text-sm">operations@milkmetrics.in</span>
              </div>
            </div>

            <div className="mt-8 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-700" />
                Transparent Procurement Standard
              </p>
              <p className="mt-1 text-amber-800">
                Farmer milk is purchased strictly on verified measurement and quality standards at configured baseline rates (₹80/L).
              </p>
            </div>
          </div>

          {/* Form */}
          <div className="bg-white rounded-2xl p-8 border border-slate-200 shadow-sm">
            <h3 className="text-xl font-bold text-slate-900 mb-1">Submit an Operational Enquiry</h3>
            <p className="text-xs text-slate-500 mb-6">Our center coordinator will verify and respond within 24 hours.</p>

            {enquirySuccess && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center space-x-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <span>{enquirySuccess}</span>
              </div>
            )}

            {enquiryError && (
              <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center space-x-2">
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
                <span>{enquiryError}</span>
              </div>
            )}

            <form onSubmit={handleEnquirySubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Full Name / Entity
                </label>
                <input
                  type="text"
                  required
                  value={enquiryForm.name}
                  onChange={(e) => setEnquiryForm({ ...enquiryForm, name: e.target.value })}
                  placeholder="e.g. Ramesh Patil or Sahyadri Agro"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Phone Number or Email
                </label>
                <input
                  type="text"
                  required
                  value={enquiryForm.contact}
                  onChange={(e) => setEnquiryForm({ ...enquiryForm, contact: e.target.value })}
                  placeholder="e.g. 98220 98765 or contact@example.com"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Enquiry Category
                </label>
                <select
                  value={enquiryForm.category}
                  onChange={(e) => setEnquiryForm({ ...enquiryForm, category: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm bg-white"
                >
                  <option value="Farmer Registration">Farmer Registration & Supply</option>
                  <option value="Dairy Supply Contract">Dairy Bulk Procurement Contract</option>
                  <option value="Payment Inquiry">Payment or Settlement Inquiry</option>
                  <option value="General Question">General Operations Question</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Message Details
                </label>
                <textarea
                  required
                  rows={3}
                  value={enquiryForm.message}
                  onChange={(e) => setEnquiryForm({ ...enquiryForm, message: e.target.value })}
                  placeholder="Describe your daily supply volume, village location, or buyer requirements..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={enquirySubmitting}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm transition-colors flex items-center justify-center space-x-2 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{enquirySubmitting ? 'Sending...' : 'Send Message'}</span>
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto bg-slate-900 text-slate-400 py-12 border-t border-slate-800 text-xs">
        <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center space-x-2">
            <Milk className="w-5 h-5 text-emerald-400" />
            <span className="text-white font-bold text-base tracking-tight">MilkMetrics</span>
            <span className="text-slate-500">• Dairy Management Platform</span>
          </div>
          <p className="text-slate-500 text-center">
            Standard baseline rate: ₹80.00/L. Sourced and managed via MilkMetrics Center Pune-01.
          </p>
          <div className="flex space-x-4">
            <button onClick={onOpenLogin} className="hover:text-emerald-400 underline">
              Staff & Farmer Login
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
