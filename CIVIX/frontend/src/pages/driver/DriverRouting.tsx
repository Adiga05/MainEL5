import React, { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Polyline, Marker, Popup } from 'react-leaflet';
import {
  BengaluruWeatherForecast,
  CompactRoad,
  dataStore,
  HospitalFacility,
} from '../../services/dataStore';
import { clientRouter, ComputedRoute } from '../../services/clientRouter';
import { FastEmergencyCentersLayer } from '../../maps/FastMapLayers';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import {
  Navigation,
  AlertTriangle,
  ShieldAlert,
  LocateFixed,
  Play,
  Clock,
  Route as RouteIcon,
  CloudRain,
  Thermometer,
  Droplets,
  Wind,
  RotateCcw,
} from 'lucide-react';

const DRIVER_ORIGINS = [
  { name: 'Bommanahalli Junction', lat: 12.898, lon: 77.625 },
  { name: 'Majestic / City Railway Station', lat: 12.977, lon: 77.572 },
  { name: 'Yelahanka New Town', lat: 13.099, lon: 77.584 },
  { name: 'Hebbal Flyover', lat: 13.035, lon: 77.597 },
  { name: 'Whitefield ITPL', lat: 12.985, lon: 77.736 },
  { name: 'Kengeri Satellite Town', lat: 12.907, lon: 77.483 },
  { name: 'Electronic City Phase 1', lat: 12.845, lon: 77.660 },
];

export const DriverRouting: React.FC = () => {
  const [roads, setRoads] = useState<CompactRoad[]>([]);
  const [hospitals, setHospitals] = useState<HospitalFacility[]>([]);
  const [manualBlocked, setManualBlocked] = useState<Set<number>>(new Set());
  const [rainOverrides, setRainOverrides] = useState<Record<number, number>>({});
  const [weather, setWeather] = useState<BengaluruWeatherForecast | null>(null);
  const [loading, setLoading] = useState(true);

  const [origin, setOrigin] = useState(DRIVER_ORIGINS[0]);
  const [dest, setDest] = useState<{ name: string; lat: number; lon: number }>({
    name: 'Victoria Hospital',
    lat: 12.963,
    lon: 77.573,
  });

  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  const [routes, setRoutes] = useState<ComputedRoute[]>([]);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState<number>(0);
  const [routingStarted, setRoutingStarted] = useState<boolean>(false);
  const [syncAlert, setSyncAlert] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      const [rds, hosps, w] = await Promise.all([
        dataStore.getRoads(),
        dataStore.getHospitals(),
        dataStore.fetchBengaluruWeatherForecast(),
      ]);
      setRoads(rds);
      setHospitals(hosps);
      setWeather(w);
      setManualBlocked(dataStore.getManualBlockedRoadIds());
      setRainOverrides(dataStore.getSegmentRainfallMap());
      setLoading(false);
    }
    init();

    return dataStore.subscribeSync(() => {
      const latestBlocked = dataStore.getManualBlockedRoadIds();
      const latestRain = dataStore.getSegmentRainfallMap();
      setManualBlocked(new Set(latestBlocked));
      setRainOverrides({ ...latestRain });
      setSyncAlert('Authority updated blocked roads — route recalculated!');
    });
  }, []);

  const currentRainMm = weather?.current_rainfall_mm ?? 0;

  // Blocked roads for current rainfall + authority manual blocks (shown BEFORE starting journey)
  const currentBlockedRoads = useMemo(() => {
    const out: CompactRoad[] = [];
    for (const r of roads) {
      if (manualBlocked.has(r.id)) {
        out.push(r);
      } else {
        const zRain = rainOverrides[r.s] !== undefined ? rainOverrides[r.s] : currentRainMm;
        if (zRain > 0 && zRain >= r.th) {
          out.push(r);
        }
      }
    }
    return out;
  }, [roads, manualBlocked, rainOverrides, currentRainMm]);

  const calculateRoutes = () => {
    if (roads.length === 0) return;
    const effectiveRain = Math.max(currentRainMm, ...Object.values(rainOverrides), 0);
    const computed = clientRouter.findRoutes(roads, origin, dest, manualBlocked, effectiveRain);
    setRoutes(computed);
    setSelectedRouteIdx(0);
    setRoutingStarted(true);
  };

  const handleResetRoute = () => {
    setRoutingStarted(false);
    setRoutes([]);
  };

  // Auto-recalculate if Authority updates blocks while route is active
  useEffect(() => {
    if (routingStarted && roads.length > 0) {
      calculateRoutes();
    }
  }, [manualBlocked, rainOverrides]);

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation is not supported by your browser.');
      return;
    }
    setGpsLoading(true);
    setGpsStatus('Detecting current GPS location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 100000) / 100000;
        const lon = Math.round(pos.coords.longitude * 100000) / 100000;
        const inBlr = lat >= 12.80 && lat <= 13.20 && lon >= 77.40 && lon <= 77.85;
        if (inBlr) {
          setOrigin({ name: `Current Location (${lat}, ${lon})`, lat, lon });
          setGpsStatus(`GPS locked: ${lat}, ${lon}`);
        } else {
          setOrigin({ name: `Current Location (Bengaluru Center)`, lat: 12.9716, lon: 77.5946 });
          setGpsStatus(`GPS outside Bengaluru (${lat}, ${lon}) — snapped to Bengaluru Center.`);
        }
        setGpsLoading(false);
      },
      () => {
        setOrigin({ name: `Current Location (Bengaluru Center)`, lat: 12.9716, lon: 77.5946 });
        setGpsStatus('GPS permission denied — using Bengaluru Center.');
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  if (loading) {
    return <LoadingSpinner message="Loading Bengaluru Weather & Driver Navigation..." />;
  }

  return (
    <div className="space-y-4">
      {/* Top Banner + Current Weather Summary */}
      <div className="bg-gradient-to-r from-rose-500 via-amber-500 to-pink-500 rounded-2xl p-4 text-white shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold flex items-center space-x-2">
            <Navigation className="w-4 h-4" />
            <span>Driver Emergency Navigation (Bengaluru-Wide)</span>
          </h2>
          <p className="text-xs text-white/90 mt-0.5">
            {routingStarted
              ? 'Showing optimal routes between your source and destination.'
              : 'Showing current weather and blocked roads for current rainfall. Click Start Routing to view routes.'}
          </p>
        </div>

        {weather && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="px-3 py-1.5 rounded-xl bg-black/20 font-bold flex items-center space-x-1.5">
              <CloudRain className="w-3.5 h-3.5" />
              <span>Rain: {weather.current_rainfall_mm} mm ({weather.condition})</span>
            </div>
            <div className="px-2.5 py-1.5 rounded-xl bg-black/20 font-semibold flex items-center space-x-1">
              <Thermometer className="w-3.5 h-3.5" />
              <span>{weather.temperature_c}°C</span>
            </div>
            <div className="px-2.5 py-1.5 rounded-xl bg-black/20 font-semibold flex items-center space-x-1">
              <Droplets className="w-3.5 h-3.5" />
              <span>{weather.humidity_pct}%</span>
            </div>
            <div className="px-2.5 py-1.5 rounded-xl bg-black/20 font-semibold flex items-center space-x-1">
              <Wind className="w-3.5 h-3.5" />
              <span>{weather.wind_kmh} km/h</span>
            </div>
          </div>
        )}
      </div>

      {syncAlert && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900 flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{syncAlert}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Panel */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white/95 rounded-2xl p-4 shadow-sm border border-rose-100 space-y-3.5 text-xs">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-bold text-slate-700">Source Location</label>
                <button
                  type="button"
                  onClick={handleUseCurrentLocation}
                  disabled={gpsLoading}
                  className="flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold border border-sky-200 transition-colors"
                >
                  <LocateFixed className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
                  <span>{gpsLoading ? 'Locating...' : 'Use Current Location'}</span>
                </button>
              </div>
              <select
                value={origin.name}
                onChange={(e) => {
                  const f = DRIVER_ORIGINS.find((o) => o.name === e.target.value);
                  if (f) setOrigin(f);
                }}
                className="w-full p-2 border border-slate-200 rounded-xl bg-slate-50"
              >
                {!DRIVER_ORIGINS.some((o) => o.name === origin.name) && (
                  <option value={origin.name}>{origin.name}</option>
                )}
                {DRIVER_ORIGINS.map((o) => (
                  <option key={o.name} value={o.name}>{o.name}</option>
                ))}
              </select>
              {gpsStatus && (
                <p className="text-[11px] text-sky-700 mt-1 font-medium">{gpsStatus}</p>
              )}
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Emergency Destination ({hospitals.length} Facilities)
              </label>
              <select
                value={dest.name}
                onChange={(e) => {
                  const f = hospitals.find((h) => h.name === e.target.value);
                  if (f) setDest({ name: f.name, lat: f.lat, lon: f.lon });
                }}
                className="w-full p-2 border border-slate-200 rounded-xl bg-slate-50"
              >
                {!hospitals.some((h) => h.name === dest.name) && (
                  <option value={dest.name}>{dest.name}</option>
                )}
                {hospitals.slice(0, 300).map((h) => (
                  <option key={h.id} value={h.name}>
                    {h.name} ({h.category})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={calculateRoutes}
                className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-sky-600 hover:from-emerald-600 hover:to-sky-700 text-white font-bold text-xs flex items-center justify-center space-x-2 shadow-md transition-all"
              >
                <Play className="w-4 h-4" />
                <span>Start Routing</span>
              </button>
              {routingStarted && (
                <button
                  type="button"
                  onClick={handleResetRoute}
                  className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center space-x-1 border border-slate-200"
                  title="Clear routes & show blocked roads"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Before routing: show blocked roads for current rainfall. After routing: show route cards */}
          {!routingStarted ? (
            <div className="bg-white/95 rounded-2xl p-4 shadow-sm border border-rose-100 space-y-2.5 text-xs">
              <div className="font-bold text-slate-900 flex items-center justify-between">
                <span className="flex items-center space-x-1.5">
                  <ShieldAlert className="w-4 h-4 text-rose-600" />
                  <span>Blocked Roads (Current Rainfall: {currentRainMm} mm)</span>
                </span>
                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[10px]">
                  {currentBlockedRoads.length}
                </span>
              </div>
              {currentBlockedRoads.length === 0 ? (
                <p className="text-emerald-700 font-medium bg-emerald-50 p-3 rounded-xl border border-emerald-200">
                  No roads blocked at current rainfall ({currentRainMm} mm). All routes are clear!
                </p>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-1.5">
                  {currentBlockedRoads.slice(0, 50).map((r) => (
                    <div key={r.id} className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                      🚫 {r.n} {manualBlocked.has(r.id) ? '(Authority Blocked)' : `(Threshold ${r.th}mm)`}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white/95 rounded-2xl p-4 shadow-sm border border-sky-100 space-y-3 text-xs">
              <h3 className="font-bold text-slate-900 flex items-center space-x-1.5">
                <RouteIcon className="w-4 h-4 text-sky-600" />
                <span>Available Routes ({routes.length})</span>
              </h3>
              {routes.length === 0 ? (
                <div className="p-3 rounded-xl bg-rose-50 text-rose-700 font-bold">
                  No passable route found.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {routes.map((rt, idx) => {
                    const isSel = idx === selectedRouteIdx;
                    return (
                      <button
                        key={rt.id}
                        type="button"
                        onClick={() => setSelectedRouteIdx(idx)}
                        className={`w-full text-left p-3.5 rounded-2xl border-2 transition-all ${
                          isSel
                            ? 'bg-gradient-to-br from-sky-50 to-emerald-50 border-sky-500 shadow-md'
                            : 'bg-slate-50 border-slate-200 hover:border-sky-300'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-bold text-slate-900 flex items-center space-x-1.5">
                            <span
                              className="w-3 h-3 rounded-full inline-block"
                              style={{ backgroundColor: rt.color }}
                            />
                            <span>
                              Route {idx + 1}: {rt.name}
                            </span>
                          </span>
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                            style={{ backgroundColor: rt.color }}
                          >
                            {rt.badge}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="bg-white p-2 rounded-xl border border-slate-200 flex items-center space-x-1.5">
                            <RouteIcon className="w-3.5 h-3.5 text-sky-600" />
                            <div>
                              <div className="text-[10px] text-slate-500">Distance</div>
                              <div className="font-extrabold text-slate-900">{rt.distanceKm} km</div>
                            </div>
                          </div>
                          <div className="bg-white p-2 rounded-xl border border-slate-200 flex items-center space-x-1.5">
                            <Clock className="w-3.5 h-3.5 text-emerald-600" />
                            <div>
                              <div className="text-[10px] text-slate-500">Time Taken</div>
                              <div className="font-extrabold text-slate-900">{rt.durationMin} min</div>
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Panel: Map */}
        <div className="lg:col-span-8 bg-white rounded-2xl overflow-hidden shadow-lg border border-rose-100">
          <MapContainer
            center={[12.971, 77.594]}
            zoom={11}
            preferCanvas={true}
            style={{ height: '600px', width: '100%' }}
          >
            <TileLayer
              attribution="&copy; OpenStreetMap contributors"
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />

            <FastEmergencyCentersLayer
              facilities={hospitals}
              visible={!routingStarted}
              onSelectDestination={(f) => setDest({ name: f.name, lat: f.lat, lon: f.lon })}
            />

            {/* Show blocked roads ONLY BEFORE a route is calculated */}
            {!routingStarted &&
              currentBlockedRoads.slice(0, 1500).map((r) => (
                <Polyline
                  key={`blk-${r.id}`}
                  positions={r.c.map(([lon, lat]) => [lat, lon] as [number, number])}
                  pathOptions={{ color: '#dc2626', weight: 5, opacity: 0.9 }}
                >
                  <Popup>
                    <div className="text-xs font-bold text-rose-700">
                      BLOCKED: {r.n}
                    </div>
                  </Popup>
                </Polyline>
              ))}

            {/* Once a route is given between 2 points, ONLY show the routes */}
            {routingStarted &&
              routes.map((rt, idx) => {
                const isSel = idx === selectedRouteIdx;
                return (
                  <Polyline
                    key={rt.id}
                    positions={rt.coords.map(([lon, lat]) => [lat, lon] as [number, number])}
                    pathOptions={{
                      color: rt.color,
                      weight: isSel ? 7 : 4,
                      dashArray: isSel ? undefined : '7 7',
                      opacity: isSel ? 0.95 : 0.72,
                    }}
                  >
                    <Popup>
                      <div className="text-xs font-bold">
                        Route {idx + 1}: {rt.name} ({rt.distanceKm} km, {rt.durationMin} min)
                      </div>
                    </Popup>
                  </Polyline>
                );
              })}

            <Marker position={[origin.lat, origin.lon]}>
              <Popup>Source: {origin.name}</Popup>
            </Marker>
            <Marker position={[dest.lat, dest.lon]}>
              <Popup>Destination: {dest.name}</Popup>
            </Marker>
          </MapContainer>
        </div>
      </div>
    </div>
  );
};
