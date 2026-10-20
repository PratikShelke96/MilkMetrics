import React, { useState } from 'react';
import { X, Sparkles, AlertTriangle, ShieldCheck, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { apiRequest } from '../utils/api';
import type { MilkCollection } from '../types';

interface QualityModalProps {
  collection: MilkCollection;
  onClose: () => void;
  onSuccess: () => void;
}

export const QualityModal: React.FC<QualityModalProps> = ({ collection, onClose, onSuccess }) => {
  const [ph, setPh] = useState<string>(collection.quality_test?.ph?.toString() || '6.6');
  const [temperature, setTemperature] = useState<string>(collection.quality_test?.temperature?.toString() || '8.5');
  const [fatPercentage, setFatPercentage] = useState<string>(
    collection.quality_test?.fat_percentage?.toString() || (collection.milk_type === 'Buffalo' ? '6.5' : '4.0')
  );
  const [snf, setSnf] = useState<string>(collection.quality_test?.snf?.toString() || '8.7');
  const [tasteResult, setTasteResult] = useState<string>(collection.quality_test?.taste_result || 'Normal');
  const [odourResult, setOdourResult] = useState<string>(collection.quality_test?.odour_result || 'Normal');
  const [turbidity, setTurbidity] = useState<string>(collection.quality_test?.turbidity || 'Normal');
  const [colour, setColour] = useState<string>(collection.quality_test?.colour || (collection.milk_type === 'Buffalo' ? 'White' : 'Creamish'));

  const [decision, setDecision] = useState<'accepted' | 'rejected' | 'pending'>('accepted');
  const [rejectionReason, setRejectionReason] = useState<string>('');

  // ML Advisory Output
  const [mlResult, setMlResult] = useState<any | null>(null);
  const [mlLoading, setMlLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRunMLCheck = async () => {
    setMlLoading(true);
    setError(null);
    try {
      const res = await apiRequest('/api/ml/predict', {
        method: 'POST',
        body: JSON.stringify({
          milkType: collection.milk_type,
          ph: ph ? parseFloat(ph) : undefined,
          temperature: temperature ? parseFloat(temperature) : undefined,
          fatPercentage: fatPercentage ? parseFloat(fatPercentage) : undefined,
          snf: snf ? parseFloat(snf) : undefined,
          tasteResult,
          odourResult,
          turbidity,
          colour,
        }),
      });
      setMlResult(res);

      // If ML flags poor quality, hint rejection
      if (res.prediction === 'Poor') {
        setDecision('rejected');
        setRejectionReason(res.anomalyReasons?.join('; ') || 'Substandard quality measurements flagged.');
      } else if (res.prediction === 'Good') {
        setDecision('accepted');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to run ML advisory check.');
    } finally {
      setMlLoading(false);
    }
  };

  const handleSaveDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (decision === 'rejected' && !rejectionReason.trim()) {
      setError('Please provide a specific reason for milk rejection.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await apiRequest(`/api/collections/${collection.collection_id}/quality`, {
        method: 'POST',
        body: JSON.stringify({
          ph: ph ? parseFloat(ph) : null,
          temperature: temperature ? parseFloat(temperature) : null,
          fatPercentage: fatPercentage ? parseFloat(fatPercentage) : null,
          snf: snf ? parseFloat(snf) : null,
          tasteResult,
          odourResult,
          turbidity,
          colour,
          decision,
          rejectionReason: decision === 'rejected' ? rejectionReason.trim() : null,
        }),
      });
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to save quality test.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 flex items-center justify-between border-b border-slate-100 bg-slate-50">
          <div>
            <h2 className="text-base font-bold text-slate-900">Milk Quality Inspection & Decision</h2>
            <p className="text-xs text-slate-500 font-mono mt-0.5">
              Collection: <span className="font-bold text-emerald-700">{collection.collection_id}</span> • {collection.farmer_name} ({collection.measured_quantity} L {collection.milk_type})
            </p>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mx-6 mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSaveDecision} className="p-6 overflow-y-auto space-y-5 text-xs">
          {/* Physicochemical Measurements */}
          <div>
            <h3 className="font-bold text-slate-900 uppercase text-[11px] mb-2 tracking-wider">
              Physicochemical Measurements
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">pH (6.5 - 6.8)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={ph}
                  onChange={(e) => setPh(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Temp °C (≤10°C)</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={temperature}
                  onChange={(e) => setTemperature(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Fat % (≥3.5%)</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={fatPercentage}
                  onChange={(e) => setFatPercentage(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">SNF % (≥8.5%)</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={snf}
                  onChange={(e) => setSnf(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Sensory / Organoleptic Checks */}
          <div>
            <h3 className="font-bold text-slate-900 uppercase text-[11px] mb-2 tracking-wider">
              Organoleptic & Sensory Checks
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-slate-600 font-semibold mb-1">Taste</label>
                <select
                  value={tasteResult}
                  onChange={(e) => setTasteResult(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="Normal">Normal</option>
                  <option value="Sour">Sour (Defect)</option>
                  <option value="Bitter">Bitter (Defect)</option>
                  <option value="Slightly Off">Slightly Off</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Odour</label>
                <select
                  value={odourResult}
                  onChange={(e) => setOdourResult(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="Normal">Normal Fresh</option>
                  <option value="Acidic">Acidic</option>
                  <option value="Smoky">Smoky</option>
                  <option value="Pungent">Pungent</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Turbidity</label>
                <select
                  value={turbidity}
                  onChange={(e) => setTurbidity(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="Normal">Normal Uniform</option>
                  <option value="High">High Viscosity</option>
                  <option value="Low">Low / Watery</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-600 font-semibold mb-1">Colour</label>
                <select
                  value={colour}
                  onChange={(e) => setColour(e.target.value)}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="White">White</option>
                  <option value="Creamish">Creamish</option>
                  <option value="Yellowish">Yellowish</option>
                  <option value="Reddish">Reddish (Colostrum/Blood)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Machine Learning Advisory Model Integration */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-600" />
                  Calibrated Advisory ML Classifier
                </p>
                <p className="text-[11px] text-slate-500">Evaluates parameters against standard grade benchmarks</p>
              </div>
              <button
                type="button"
                onClick={handleRunMLCheck}
                disabled={mlLoading}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs disabled:opacity-50 cursor-pointer"
              >
                {mlLoading ? 'Analyzing...' : 'Run ML Evaluation'}
              </button>
            </div>

            {mlResult && (
              <div className="mt-3 pt-3 border-t border-slate-200 space-y-2">
                <div className="flex items-center space-x-2">
                  <span className="text-slate-600 font-semibold">Advisory Classification:</span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-bold text-xs ${
                      mlResult.prediction === 'Good'
                        ? 'bg-emerald-100 text-emerald-800'
                        : mlResult.prediction === 'Average'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {mlResult.prediction} Grade (Confidence: {Math.round(mlResult.confidence * 100)}%)
                  </span>
                </div>
                <p className="text-[11px] text-slate-700">{mlResult.advisoryNote}</p>
                <div className="p-2 rounded bg-amber-50/80 border border-amber-200/60 text-[10px] text-amber-900">
                  <ShieldCheck className="w-3.5 h-3.5 inline mr-1 text-amber-700" />
                  <strong>Important Notice:</strong> {mlResult.disclaimer}
                </div>
              </div>
            )}
          </div>

          {/* Authorized Decision Selector */}
          <div>
            <label className="block font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Authorized Decision *
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setDecision('accepted')}
                className={`py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center space-x-1.5 border transition-all cursor-pointer ${
                  decision === 'accepted'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Accept (Enter Stock)</span>
              </button>

              <button
                type="button"
                onClick={() => setDecision('rejected')}
                className={`py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center space-x-1.5 border transition-all cursor-pointer ${
                  decision === 'rejected'
                    ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-rose-50'
                }`}
              >
                <XCircle className="w-4 h-4" />
                <span>Reject (Quarantine)</span>
              </button>

              <button
                type="button"
                onClick={() => setDecision('pending')}
                className={`py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center space-x-1.5 border transition-all cursor-pointer ${
                  decision === 'pending'
                    ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>Keep Pending</span>
              </button>
            </div>
          </div>

          {decision === 'rejected' && (
            <div>
              <label className="block font-bold text-rose-700 uppercase tracking-wider mb-1">
                Reason for Rejection *
              </label>
              <textarea
                required
                rows={2}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g. Acidic pH 5.9 and sour smell indicating early spoilage."
                className="w-full px-3 py-2 rounded-lg border border-rose-300 text-xs focus:ring-2 focus:ring-rose-500"
              />
            </div>
          )}

          <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
            >
              {submitting ? 'Recording...' : 'Confirm Decision & Update Ledger'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
