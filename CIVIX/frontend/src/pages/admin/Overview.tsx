import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BengaluruWeatherForecast,
  dataStore,
  ModelMetrics,
} from '../../services/dataStore';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import {
  Cpu,
  Route,
  Droplets,
  ShieldAlert,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Activity,
  CloudRain,
  Thermometer,
  Wind,
  Clock,
  RefreshCw,
} from 'lucide-react';

function useCountUp(target: number, durationMs = 900): number {
  const [val, setVal] = useState(0);
  useEffect(() => {
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || target === 0) {
      setVal(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setVal(Math.round(target * eased));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);
  return val;
}

const RadialGauge: React.FC<{
  label: string;
  pct: number;
  color: string;
  trackColor?: string;
}> = ({ label, pct, color, trackColor = '#E2E8F0' }) => {
  const r = 24;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = circ - (clamped / 100) * circ;

  return (
    <div className="bg-white/90 rounded-2xl p-3 border border-slate-100 shadow-2xs flex flex-col items-center text-center">
      <div className="relative w-16 h-16 flex items-center justify-center">
        <svg className="w-16 h-16 -rotate-90" viewBox="0 0 60 60">
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            stroke={trackColor}
            strokeWidth="5.5"
          />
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
          {clamped.toFixed(1)}%
        </span>
      </div>
      <span className="text-[11px] font-bold text-slate-600 mt-1">{label}</span>
    </div>
  );
};

export const Overview: React.FC = () => {
  const navigate = useNavigate();
  const [roadCount, setRoadCount] = useState(0);
  const [metrics, setMetrics] = useState<ModelMetrics | null>(null);
  const [hospitalCount, setHospitalCount] = useState(0);
  const [manualBlockedCount, setManualBlockedCount] = useState(0);
  const [weather, setWeather] = useState<BengaluruWeatherForecast | null>(null);
  const [refreshingWeather, setRefreshingWeather] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadWeather = async () => {
    setRefreshingWeather(true);
    const w = await dataStore.fetchBengaluruWeatherForecast();
    setWeather(w);
    setRefreshingWeather(false);
  };

  useEffect(() => {
    async function load() {
      const [rds, met, hosps, w] = await Promise.all([
        dataStore.getRoads(),
        dataStore.getModelMetrics(),
        dataStore.getHospitals(),
        dataStore.fetchBengaluruWeatherForecast(),
      ]);
      setRoadCount(rds.length);
      setMetrics(met);
      setHospitalCount(hosps.length);
      setWeather(w);
      setManualBlockedCount(dataStore.getManualBlockedRoadIds().size);
      setLoading(false);
    }
    load();
    return dataStore.subscribeSync(() => {
      setManualBlockedCount(dataStore.getManualBlockedRoadIds().size);
    });
  }, []);

  const animRoads = useCountUp(roadCount);
  const animDrains = useCountUp(loading ? 0 : 6767);
  const animHospitals = useCountUp(hospitalCount);
  const animBlocked = useCountUp(manualBlockedCount, 400);

  if (loading || !metrics) {
    return <LoadingSpinner message="Loading Bengaluru Command Overview..." />;
  }

  const xgb = metrics.models.xgboost;
  const rf = metrics.models.random_forest;

  return (
    <div className="space-y-6 pb-8 animate-screen-enter">
      {/* Bright Daylight Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl glass-panel-strong p-6 sm:p-8 border border-sky-200/80">
        <div
          className="absolute -right-16 -top-16 w-72 h-72 rounded-full pointer-events-none opacity-45 blur-3xl"
          style={{ background: 'radial-gradient(circle, #38BDF8, transparent 70%)' }}
        />
        <div
          className="absolute -left-16 -bottom-16 w-72 h-72 rounded-full pointer-events-none opacity-35 blur-3xl"
          style={{ background: 'radial-gradient(circle, #14B8A6, transparent 70%)' }}
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-sky-100/90 border border-sky-200 text-xs font-bold text-[#0B5FFF]">
              <Sparkles className="w-3.5 h-3.5 text-[#0B5FFF]" />
              <span>Bengaluru City-Wide AI Flood &amp; Routing Command</span>
            </div>
            <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
              Flood Risk Prediction and Routing
            </h2>
            <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
              Monitor city-wide Bengaluru street networks in 3D, inspect live rainfall &amp;
              drainage-calibrated flooding thresholds, or launch dynamic emergency routing simulations.
            </p>
          </div>

          <div className="flex flex-wrap gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/admin/live-risk-map')}
              className="group px-5 py-3.5 rounded-2xl bg-gradient-to-r from-[#0B5FFF] to-[#38BDF8] text-white font-bold text-xs shadow-lg shadow-sky-500/25 hover:brightness-105 transition-all hover:-translate-y-0.5 flex items-center space-x-2 cursor-pointer"
            >
              <span>Open 3D Live Risk Map</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/scenario-analysis')}
              className="group px-5 py-3.5 rounded-2xl bg-white text-[#0B5FFF] border border-sky-200 font-bold text-xs shadow-md hover:bg-sky-50 transition-all hover:-translate-y-0.5 flex items-center space-x-2 cursor-pointer"
            >
              <span>Open Scenario Analysis</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>
        </div>
      </div>

      {/* Count-Up Stat Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {[
          {
            title: 'Bengaluru Road Network',
            val: animRoads.toLocaleString(),
            sub: 'Uniform street-level coverage',
            accent: 'from-[#0B5FFF] to-[#38BDF8]',
            badgeBg: 'bg-sky-100 text-[#0B5FFF]',
            icon: Route,
          },
          {
            title: 'Drainage Channels',
            val: animDrains.toLocaleString(),
            sub: 'Primary, Secondary & Tertiary',
            accent: 'from-[#14B8A6] to-[#38BDF8]',
            badgeBg: 'bg-teal-100 text-teal-700',
            icon: Droplets,
          },
          {
            title: 'Emergency Facilities',
            val: animHospitals.toLocaleString(),
            sub: 'Hospitals, Clinics & Fire Stations',
            accent: 'from-[#7C3AED] to-[#0B5FFF]',
            badgeBg: 'bg-violet-100 text-violet-700',
            icon: Activity,
          },
          {
            title: 'Manually Blocked Roads',
            val: animBlocked.toLocaleString(),
            sub: 'Synced live to Driver Map',
            accent: 'from-[#EF4444] to-[#F59E0B]',
            badgeBg: 'bg-red-100 text-red-600',
            icon: ShieldAlert,
          },
        ].map((card, i) => {
          const Icon = card.icon;
          return (
            <div
              key={i}
              className="glass-panel rounded-2xl p-5 hover:-translate-y-1 transition-transform duration-200"
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-500">{card.title}</p>
                  <p className="text-3xl font-extrabold text-slate-900 mt-1.5 tracking-tight">
                    {card.val}
                  </p>
                </div>
                <div
                  className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${card.accent} flex items-center justify-center text-white shadow-md`}
                >
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500">{card.sub}</span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${card.badgeBg}`}>
                  Live
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Current Weather Details + Trained AI Model Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Current Weather Details with 3-Hour Forecast */}
        <div className="lg:col-span-5 glass-panel-strong rounded-3xl p-6 flex flex-col justify-between space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#38BDF8] to-[#0B5FFF] flex items-center justify-center text-white shadow-md">
                <CloudRain className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Current Weather Details</h3>
                <p className="text-[11px] font-medium text-slate-500">
                  Bengaluru Live Telemetry &amp; 3-Hour Forecast
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={loadWeather}
              disabled={refreshingWeather}
              className="p-2 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[#0B5FFF] transition-colors cursor-pointer"
              title="Refresh live weather"
            >
              <RefreshCw className={`w-4 h-4 ${refreshingWeather ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {weather ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-sky-50/90 p-4 rounded-2xl border border-sky-100">
                  <div className="text-[11px] text-slate-500 font-bold">Current Rainfall</div>
                  <div className="text-2xl font-extrabold text-[#0B5FFF] mt-1">
                    {weather.current_rainfall_mm} mm
                  </div>
                  <div className="text-[11px] font-semibold text-slate-600 mt-0.5">
                    {weather.condition}
                  </div>
                </div>
                <div className="bg-teal-50/90 p-4 rounded-2xl border border-teal-100">
                  <div className="text-[11px] text-slate-500 font-bold">Next 3h Predicted</div>
                  <div className="text-2xl font-extrabold text-teal-700 mt-1">
                    {weather.next_3h_total_mm} mm
                  </div>
                  <div className="text-[11px] font-semibold text-slate-600 mt-0.5">
                    Cumulative forecast
                  </div>
                </div>
              </div>

              <div className="bg-white/90 p-4 rounded-2xl border border-slate-100 space-y-2.5">
                <div className="flex items-center space-x-1.5 text-xs font-extrabold text-slate-800">
                  <Clock className="w-3.5 h-3.5 text-[#0B5FFF]" />
                  <span>Predicted Rainfall (Next 3 Hours)</span>
                </div>
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  {weather.next_3h_hourly.map((h, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-100"
                    >
                      <div className="text-[11px] font-bold text-slate-500">{h.time}</div>
                      <div className="text-sm font-extrabold text-[#0B5FFF] mt-0.5">
                        {h.rain_mm} mm
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-xs">
                <div className="bg-white/90 p-3 rounded-xl border border-slate-100 flex items-center space-x-2">
                  <Thermometer className="w-4 h-4 text-[#EF4444]" />
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500">Temp</div>
                    <div className="font-extrabold text-slate-900">{weather.temperature_c}°C</div>
                  </div>
                </div>
                <div className="bg-white/90 p-3 rounded-xl border border-slate-100 flex items-center space-x-2">
                  <Droplets className="w-4 h-4 text-[#38BDF8]" />
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500">Humidity</div>
                    <div className="font-extrabold text-slate-900">{weather.humidity_pct}%</div>
                  </div>
                </div>
                <div className="bg-white/90 p-3 rounded-xl border border-slate-100 flex items-center space-x-2">
                  <Wind className="w-4 h-4 text-[#14B8A6]" />
                  <div>
                    <div className="text-[10px] font-semibold text-slate-500">Wind</div>
                    <div className="font-extrabold text-slate-900">{weather.wind_kmh} km/h</div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="text-xs text-slate-500">Weather data unavailable.</div>
          )}
        </div>

        {/* Trained AI Model Metrics with Animated Radial Gauges */}
        <div className="lg:col-span-7 glass-panel-strong rounded-3xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#7C3AED] to-[#0B5FFF] flex items-center justify-center text-white shadow-md">
                <Cpu className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Trained AI Model Metrics
                </h3>
                <p className="text-[11px] font-medium text-slate-500">
                  Computed from {metrics.test_samples.toLocaleString()} held-out test samples
                </p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-teal-50 text-teal-700 border border-teal-200 text-[11px] font-bold flex items-center space-x-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#14B8A6]" />
              <span>Verified</span>
            </span>
          </div>

          <div className="space-y-4">
            {/* XGBoost Active */}
            <div className="p-4 rounded-2xl bg-sky-50/75 border border-sky-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-900">
                  XGBoost Classifier (Active)
                </span>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#0B5FFF] text-white">
                  Primary Predictor
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <RadialGauge label="Accuracy" pct={xgb.accuracy * 100} color="#0B5FFF" />
                <RadialGauge label="Precision" pct={xgb.precision * 100} color="#38BDF8" />
                <RadialGauge label="Recall" pct={xgb.recall * 100} color="#14B8A6" />
                <RadialGauge label="F1-Score" pct={xgb.f1_score * 100} color="#7C3AED" />
              </div>
            </div>

            {/* Random Forest Benchmark */}
            <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-slate-900">
                  Random Forest Benchmark
                </span>
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-700">
                  Baseline Comparison
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <RadialGauge label="Accuracy" pct={rf.accuracy * 100} color="#0B5FFF" />
                <RadialGauge label="Precision" pct={rf.precision * 100} color="#38BDF8" />
                <RadialGauge label="Recall" pct={rf.recall * 100} color="#14B8A6" />
                <RadialGauge label="F1-Score" pct={rf.f1_score * 100} color="#F59E0B" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
