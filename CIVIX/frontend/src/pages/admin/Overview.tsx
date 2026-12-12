import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BengaluruWeatherForecast,
  dataStore,
  ModelMetrics,
} from '../../services/dataStore';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import {
  Map,
  Layers,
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

  if (loading || !metrics) {
    return <LoadingSpinner message="Loading Bengaluru Command Overview..." />;
  }

  const xgb = metrics.models.xgboost;
  const rf = metrics.models.random_forest;

  return (
    <div className="space-y-7 pb-8" style={{ perspective: '1400px' }}>
      {/* Hero 3D Banner */}
      <div
        className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-indigo-700 via-purple-700 to-cyan-600 p-7 text-white shadow-2xl border border-white/20 transition-transform duration-300 hover:-translate-y-1"
        style={{ transform: 'rotateX(1deg)' }}
      >
        <div className="absolute -right-12 -top-12 w-64 h-64 rounded-full bg-fuchsia-400/20 blur-2xl pointer-events-none" />
        <div className="absolute -left-12 -bottom-12 w-64 h-64 rounded-full bg-cyan-300/20 blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-xs font-semibold mb-3 border border-white/20">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Bengaluru City-Wide AI Flood &amp; Routing Command</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Flood risk prediction and routing
            </h2>
            <p className="text-sm text-cyan-100 mt-1.5 max-w-2xl">
              Monitor city-wide Bengaluru street networks, inspect live rainfall &amp; drainage-calibrated flooding thresholds, or launch dynamic emergency routing simulations.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => navigate('/admin/live-risk-map')}
              className="group px-5 py-3.5 rounded-2xl bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 font-bold text-xs shadow-xl hover:shadow-cyan-400/40 transition-all hover:-translate-y-1 flex items-center space-x-2"
            >
              <Map className="w-4 h-4" />
              <span>Open Live Risk Map</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
            <button
              onClick={() => navigate('/admin/scenario-analysis')}
              className="group px-5 py-3.5 rounded-2xl bg-gradient-to-br from-amber-300 to-rose-500 text-slate-950 font-bold text-xs shadow-xl hover:shadow-rose-400/40 transition-all hover:-translate-y-1 flex items-center space-x-2"
            >
              <Layers className="w-4 h-4" />
              <span>Open Scenario Analysis</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>
        </div>
      </div>

      {/* 3D Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {[
          {
            title: 'Bengaluru Road Network',
            val: roadCount.toLocaleString(),
            sub: 'Uniform street-level coverage',
            grad: 'from-blue-500 to-cyan-500',
            icon: Route,
          },
          {
            title: 'Drainage Channels',
            val: '6,767',
            sub: 'Primary, Secondary & Tertiary',
            grad: 'from-emerald-500 to-teal-500',
            icon: Droplets,
          },
          {
            title: 'Emergency Facilities',
            val: hospitalCount.toLocaleString(),
            sub: 'Hospitals, Clinics & Fire Stations',
            grad: 'from-purple-500 to-fuchsia-500',
            icon: Activity,
          },
          {
            title: 'Manually Blocked Roads',
            val: manualBlockedCount.toString(),
            sub: 'Synced live to Driver Map',
            grad: 'from-rose-500 to-amber-500',
            icon: ShieldAlert,
          },
        ].map((card, i) => {
          const Icon = card.icon;
          return (
            <div
              key={i}
              className={`relative rounded-2xl bg-gradient-to-br ${card.grad} p-5 text-white shadow-lg transition-all duration-300 hover:-translate-y-2 hover:shadow-2xl`}
              style={{ transformStyle: 'preserve-3d' }}
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold text-white/90">{card.title}</span>
                <div className="w-9 h-9 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <div className="text-3xl font-extrabold">{card.val}</div>
              <div className="text-[11px] text-white/85 mt-1">{card.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Current Weather Details (Left) + Trained AI Model Metrics (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Current Weather Details & Next 3 Hours Predicted Rainfall */}
        <div className="lg:col-span-5 bg-gradient-to-br from-sky-100/90 via-cyan-50/90 to-emerald-100/80 rounded-3xl p-6 shadow-xl border border-sky-200 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-2.5">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-r from-sky-500 to-emerald-500 flex items-center justify-center text-white shadow-md">
                  <CloudRain className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Current Weather Details</h3>
                  <p className="text-[11px] text-slate-500">
                    Bengaluru Live Telemetry &amp; 3-Hour Rainfall Forecast
                  </p>
                </div>
              </div>
              <button
                onClick={loadWeather}
                disabled={refreshingWeather}
                className="p-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 hover:bg-sky-100 transition-colors"
                title="Refresh weather forecast"
              >
                <RefreshCw className={`w-4 h-4 ${refreshingWeather ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {weather && (
              <>
                <div className="grid grid-cols-2 gap-3 mb-4">
                  <div className="p-3.5 rounded-2xl bg-gradient-to-br from-sky-50 to-cyan-50 border border-sky-200">
                    <div className="text-[11px] text-slate-500 flex items-center">
                      <CloudRain className="w-3.5 h-3.5 mr-1 text-sky-600" /> Current Rainfall
                    </div>
                    <div className="text-2xl font-extrabold text-sky-700 mt-1">
                      {weather.current_rainfall_mm} mm
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">{weather.condition}</div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200">
                    <div className="text-[11px] text-slate-500 flex items-center">
                      <Clock className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Next 3h Predicted
                    </div>
                    <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                      {weather.next_3h_total_mm} mm
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5">Cumulative forecast</div>
                  </div>
                </div>

                {/* Next 3 Hours Hourly Breakdown */}
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 mb-4">
                  <div className="text-[11px] font-bold text-slate-700 mb-2">
                    Predicted Rainfall (Next 3 Hours)
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {weather.next_3h_hourly.map((hr, idx) => (
                      <div key={idx} className="bg-white rounded-xl p-2.5 border border-sky-100 shadow-2xs">
                        <div className="text-[10px] font-semibold text-slate-500">{hr.time}</div>
                        <div className="text-sm font-extrabold text-sky-700 mt-0.5">
                          {hr.rain_mm} mm
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-100 flex items-center space-x-2">
                    <Thermometer className="w-4 h-4 text-rose-500 shrink-0" />
                    <div>
                      <div className="text-[10px] text-slate-500">Temp</div>
                      <div className="font-bold text-slate-800">{weather.temperature_c}°C</div>
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-100 flex items-center space-x-2">
                    <Droplets className="w-4 h-4 text-sky-500 shrink-0" />
                    <div>
                      <div className="text-[10px] text-slate-500">Humidity</div>
                      <div className="font-bold text-slate-800">{weather.humidity_pct}%</div>
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-teal-50/70 border border-teal-100 flex items-center space-x-2">
                    <Wind className="w-4 h-4 text-teal-500 shrink-0" />
                    <div>
                      <div className="text-[10px] text-slate-500">Wind</div>
                      <div className="font-bold text-slate-800">{weather.wind_kmh} km/h</div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {weather && (
            <div className="text-[10px] text-slate-400 text-right">
              Updated at {weather.updated_at}
            </div>
          )}
        </div>

        {/* Real Computed ML Model Metrics (No ROC-AUC, No pgAdmin text) */}
        <div className="lg:col-span-7 bg-gradient-to-br from-indigo-100/80 via-purple-50/90 to-pink-100/80 rounded-3xl p-6 shadow-xl border border-purple-200 flex flex-col justify-center space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-500 flex items-center justify-center text-white shadow-md">
                <Cpu className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Trained AI Model Metrics</h3>
                <p className="text-[11px] text-slate-500">
                  Computed from {metrics.test_samples.toLocaleString()} test samples
                </p>
              </div>
            </div>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
              <CheckCircle2 className="w-3 h-3 mr-1" />
              Verified
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-gradient-to-br from-sky-50 to-emerald-50 border border-sky-200">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-bold text-slate-900">{xgb.name} (Active)</span>
            </div>
            <div className="grid grid-cols-4 gap-2.5 text-center">
              {[
                { label: 'Accuracy', val: xgb.accuracy },
                { label: 'Precision', val: xgb.precision },
                { label: 'Recall', val: xgb.recall },
                { label: 'F1-Score', val: xgb.f1_score },
              ].map((m) => (
                <div key={m.label} className="bg-white rounded-xl p-2.5 shadow-xs border border-sky-100">
                  <div className="text-[10px] text-slate-500 font-medium">{m.label}</div>
                  <div className="text-sm font-extrabold text-sky-700">
                    {(m.val * 100).toFixed(2)}%
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-gradient-to-br from-pink-50 to-amber-50 border border-pink-200">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-bold text-slate-900">{rf.name}</span>
            </div>
            <div className="grid grid-cols-4 gap-2.5 text-center">
              {[
                { label: 'Accuracy', val: rf.accuracy },
                { label: 'Precision', val: rf.precision },
                { label: 'Recall', val: rf.recall },
                { label: 'F1-Score', val: rf.f1_score },
              ].map((m) => (
                <div key={m.label} className="bg-white rounded-xl p-2.5 shadow-xs border border-pink-100">
                  <div className="text-[10px] text-slate-500 font-medium">{m.label}</div>
                  <div className="text-sm font-extrabold text-rose-700">
                    {(m.val * 100).toFixed(2)}%
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
