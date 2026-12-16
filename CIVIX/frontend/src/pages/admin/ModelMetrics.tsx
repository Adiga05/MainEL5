import React, { useEffect, useState } from 'react';
import { dataStore, ModelMetricEntry, ModelMetrics } from '../../services/dataStore';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import { Cpu, CheckCircle2, BarChart3, Sparkles, Info } from 'lucide-react';

const RadialGauge: React.FC<{
  label: string;
  pct: number;
  color: string;
}> = ({ label, pct, color }) => {
  const r = 24;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = circ - (clamped / 100) * circ;

  return (
    <div className="bg-white/95 rounded-2xl p-3 border border-slate-100 shadow-2xs flex flex-col items-center text-center">
      <div className="relative w-16 h-16 flex items-center justify-center">
        <svg className="w-16 h-16 -rotate-90" viewBox="0 0 60 60">
          <circle cx="30" cy="30" r={r} fill="none" stroke="#E2E8F0" strokeWidth="5.5" />
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 0.9s cubic-bezier(0.22, 1, 0.36, 1)' }}
          />
        </svg>
        <span className="absolute text-[11px] font-extrabold text-slate-900">
          {clamped.toFixed(2)}%
        </span>
      </div>
      <span className="text-[11px] font-bold text-slate-600 mt-1">{label}</span>
    </div>
  );
};

export const ModelMetricsPage: React.FC = () => {
  const [metrics, setMetrics] = useState<ModelMetrics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const met = await dataStore.getModelMetrics();
      setMetrics(met);
      setLoading(false);
    }
    load();
  }, []);

  if (loading || !metrics) {
    return <LoadingSpinner message="Loading Flood Prediction Model Evaluation Metrics..." />;
  }

  // Sort models one below the other (ranked by F1-Score, then Accuracy)
  const orderedEntries: { key: string; entry: ModelMetricEntry }[] = Object.entries(
    metrics.models
  )
    .filter(([, entry]) => Boolean(entry))
    .map(([key, entry]) => ({ key, entry }))
    .sort(
      (a, b) =>
        b.entry.f1_score - a.entry.f1_score || b.entry.accuracy - a.entry.accuracy
    );

  return (
    <div className="space-y-6 pb-8 animate-screen-enter">
      {/* Header Banner */}
      <div className="glass-panel-strong rounded-3xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-sky-200/80">
        <div className="flex items-center space-x-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#7C3AED] to-[#0B5FFF] flex items-center justify-center text-white shadow-lg">
            <Cpu className="w-6 h-6" />
          </div>
          <div>
            <div className="inline-flex items-center space-x-1.5 text-[11px] font-bold text-[#0B5FFF] mb-0.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Multi-Model Pluvial Flood Evaluation</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
              AI Model Evaluation Metrics
            </h2>
            <p className="text-xs text-slate-600">
              Trained on {metrics.train_samples.toLocaleString()} samples &amp; evaluated on{' '}
              {metrics.test_samples.toLocaleString()} held-out test samples across{' '}
              {orderedEntries.length} classifiers ({new Date(metrics.trained_at).toLocaleDateString()}).
            </p>
          </div>
        </div>
        <span className="self-start md:self-auto px-3.5 py-1.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 text-xs font-extrabold flex items-center space-x-1.5">
          <CheckCircle2 className="w-4 h-4 text-[#14B8A6]" />
          <span>Real Trained Metrics</span>
        </span>
      </div>

      {/* Models Sorted One Below the Other */}
      <div className="space-y-4">
        {orderedEntries.map(({ key, entry }, idx) => {
          const isActive = key === metrics.active_model;
          return (
            <div
              key={key}
              className={`glass-panel-strong rounded-3xl p-5 sm:p-6 space-y-4 ${
                isActive ? 'border-2 border-[#0B5FFF]' : 'border border-sky-100'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="w-6 h-6 rounded-lg bg-sky-100 text-[#0B5FFF] text-xs font-extrabold flex items-center justify-center">
                      #{idx + 1}
                    </span>
                    <h3 className="text-base font-extrabold text-slate-900">{entry.name}</h3>
                  </div>
                  {entry.use && (
                    <p className="text-xs text-slate-600 mt-1.5 flex items-start space-x-1.5">
                      <Info className="w-3.5 h-3.5 text-[#0B5FFF] shrink-0 mt-0.5" />
                      <span>
                        <strong className="text-slate-800">Use in System:</strong> {entry.use}
                      </span>
                    </p>
                  )}
                </div>
                <span
                  className={`self-start sm:self-center px-3 py-1 rounded-full text-[11px] font-extrabold shrink-0 ${
                    isActive
                      ? 'bg-[#0B5FFF] text-white'
                      : 'bg-sky-50 text-[#0B5FFF] border border-sky-200'
                  }`}
                >
                  {isActive ? 'Active Production Model' : 'Evaluated Benchmark'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <RadialGauge label="Accuracy" pct={entry.accuracy * 100} color="#0B5FFF" />
                <RadialGauge label="Precision" pct={entry.precision * 100} color="#38BDF8" />
                <RadialGauge label="Recall" pct={entry.recall * 100} color="#14B8A6" />
                <RadialGauge label="F1-Score" pct={entry.f1_score * 100} color="#7C3AED" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Feature Importances */}
      {metrics.feature_importances && metrics.feature_importances.length > 0 && (
        <div className="glass-panel-strong rounded-3xl p-6 space-y-4">
          <div className="flex items-center space-x-2">
            <BarChart3 className="w-5 h-5 text-[#0B5FFF]" />
            <h3 className="text-base font-extrabold text-slate-900">
              Top Spatial &amp; Hydrological Feature Importances (XGBoost)
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {metrics.feature_importances.map((f) => {
              const pct = Math.min(100, f.importance * 100);
              return (
                <div
                  key={f.feature}
                  className="bg-white/90 p-3 rounded-2xl border border-slate-100 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-800 font-mono">{f.feature}</span>
                    <span className="text-[#0B5FFF]">{pct.toFixed(2)}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-sky-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0B5FFF] to-[#14B8A6]"
                      style={{ width: `${Math.max(2, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
