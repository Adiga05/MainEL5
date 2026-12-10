import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Polyline, Marker, Popup } from 'react-leaflet';
import { CompactRoad, dataStore, HospitalFacility } from '../../services/dataStore';
import { clientRouter, ComputedRoute } from '../../services/clientRouter';
import { FastRoadCanvasLayer, FastEmergencyCentersLayer } from '../../maps/FastMapLayers';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import {
  Navigation,
  AlertTriangle,
  ShieldAlert,
  LocateFixed,
  Play,
  Clock,
  Route as RouteIcon,
  Layers,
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

  // Map Layer Display Toggles
  const [showRoadNetwork, setShowRoadNetwork] = useState<boolean>(false);
  const [showEmergencyCenters, setShowEmergencyCenters] = useState<boolean>(true);

  const getRoadRainMm = useCallback(
    (r: CompactRoad) => rainOverrides[r.s] ?? 0,
    [rainOverrides]
  );

  useEffect(() => {
    async function init() {
      const [rds, hosps] = await Promise.all([
        dataStore.getRoads(),
        dataStore.getHospitals(),
      ]);
      setRoads(rds);
      setHospitals(hosps);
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
      setSyncAlert('Authority updated blocked roads — optimal route automatically recalculated!');
    });
  }, []);

  const calculateRoutes = () => {
    if (roads.length === 0) return;
    const maxRain = Math.max(0, ...Object.values(rainOverrides));
    const computed = clientRouter.findRoutes(roads, origin, dest, manualBlocked, maxRain);
    setRoutes(computed);
    setSelectedRouteIdx(0);
    setRoutingStarted(true);
  };

  // If routing has started and Authority updates blocked roads, auto-recalculate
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
        // Clamp / check if within Bengaluru; if outside, inform user cleanly
        const inBlr = lat >= 12.80 && lat <= 13.20 && lon >= 77.40 && lon <= 77.85;
        if (inBlr) {
          setOrigin({ name: `Current Location (${lat}, ${lon})`, lat, lon });
          setGpsStatus(`GPS locked: ${lat}, ${lon}`);
        } else {
          // Use Bengaluru city center fallback if user is outside Bengaluru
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

  const blockedRoadsList = useMemo(
    () => roads.filter((r) => manualBlocked.has(r.id)),
    [roads, manualBlocked]
  );

  if (loading) {
    return <LoadingSpinner message="Loading Bengaluru Driver Navigation & Live Blockages..." />;
  }

  return (
    <div className="space-y-4">
      <div className="bg-gradient-to-r from-rose-500 via-amber-500 to-pink-500 rounded-2xl p-4 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold flex items-center space-x-2">
            <Navigation className="w-4 h-4" />
            <span>Driver Live Optimal Emergency Navigation (Bengaluru-Wide)</span>
          </h2>
          <p className="text-xs text-white/90 mt-0.5">
            Select your current location or preset source, choose a destination, and click Start Routing.
          </p>
        </div>
        <div className="px-3 py-1.5 rounded-xl bg-black/20 text-xs font-bold">
          {blockedRoadsList.length} Authority-Blocked Roads Bypassed
        </div>
      </div>

      {syncAlert && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900 flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{syncAlert}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Panel: Controls + Separate Route Cards */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white/95 rounded-2xl p-4 shadow-sm border border-rose-100 space-y-3.5 text-xs">
            {/* Source + Current Location Button */}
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

            {/* Destination */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Emergency Destination ({hospitals.length} Hospitals/Clinics/Fire Stations)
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

            {/* Start Routing Button */}
            <button
              type="button"
              onClick={calculateRoutes}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-sky-600 hover:from-emerald-600 hover:to-sky-700 text-white font-bold text-xs flex items-center justify-center space-x-2 shadow-md transition-all"
            >
              <Play className="w-4 h-4" />
              <span>Start Routing</span>
            </button>
          </div>

          {/* Separate Route Cards Alongside Map */}
          <div className="bg-white/95 rounded-2xl p-4 shadow-sm border border-sky-100 space-y-3 text-xs">
            <h3 className="font-bold text-slate-900 flex items-center space-x-1.5">
              <RouteIcon className="w-4 h-4 text-sky-600" />
              <span>Available Routes ({routes.length})</span>
            </h3>

            {!routingStarted ? (
              <p className="text-slate-500">
                Click <strong>Start Routing</strong> above to compute routes and view distance &amp; time for each route.
              </p>
            ) : routes.length === 0 ? (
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

            {/* Blocked Roads Alert List */}
            <div className="border-t border-slate-100 pt-3">
              <div className="font-bold text-slate-700 mb-1.5 flex items-center space-x-1">
                <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                <span>Blocked Roads from Authority ({blockedRoadsList.length})</span>
              </div>
              {blockedRoadsList.length === 0 ? (
                <p className="text-slate-400">No manual road closures active.</p>
              ) : (
                <div className="max-h-28 overflow-y-auto space-y-1">
                  {blockedRoadsList.map((r) => (
                    <div key={r.id} className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                      🚫 {r.n}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Panel: Layer Toggles + Map */}
        <div className="lg:col-span-8 space-y-3">
          <div className="bg-white/95 rounded-2xl px-4 py-2.5 shadow-xs border border-rose-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center space-x-2 font-bold text-slate-700">
              <Layers className="w-4 h-4 text-rose-600" />
              <span>Map Display Layers:</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center space-x-1.5 px-3 py-1 rounded-xl bg-sky-50 border border-sky-200 cursor-pointer font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={showRoadNetwork}
                  onChange={(e) => setShowRoadNetwork(e.target.checked)}
                  className="accent-sky-600"
                />
                <span>Road Network ({roads.length.toLocaleString()})</span>
              </label>
              <label className="flex items-center space-x-1.5 px-3 py-1 rounded-xl bg-pink-50 border border-pink-200 cursor-pointer font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={showEmergencyCenters}
                  onChange={(e) => setShowEmergencyCenters(e.target.checked)}
                  className="accent-pink-600"
                />
                <span>Emergency Centers ({hospitals.length.toLocaleString()})</span>
              </label>
            </div>
          </div>

          <div className="bg-white rounded-2xl overflow-hidden shadow-lg border border-rose-100">
            <MapContainer
              center={[12.971, 77.594]}
              zoom={11}
              preferCanvas={true}
              style={{ height: '580px', width: '100%' }}
            >
              <TileLayer
                attribution="&copy; OpenStreetMap contributors"
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              <FastRoadCanvasLayer
                roads={roads}
                visible={showRoadNetwork}
                manualBlocked={manualBlocked}
                getRoadRainMm={getRoadRainMm}
                manualBlockMode={false}
                onToggleBlock={() => {}}
                dimmed={true}
              />

              <FastEmergencyCentersLayer
                facilities={hospitals}
                visible={showEmergencyCenters}
                onSelectDestination={(f) => setDest({ name: f.name, lat: f.lat, lon: f.lon })}
              />

              {/* Blocked Roads Highlighted in Red */}
              {blockedRoadsList.map((r) => (
                <Polyline
                  key={`blk-${r.id}`}
                  positions={r.c.map(([lon, lat]) => [lat, lon] as [number, number])}
                  pathOptions={{ color: '#dc2626', weight: 6, opacity: 0.95 }}
                >
                  <Popup>BLOCKED BY AUTHORITY: {r.n}</Popup>
                </Polyline>
              ))}

              {/* Draw all computed routes, highlighting the selected one */}
              {routes.map((rt, idx) => {
                const isSel = idx === selectedRouteIdx;
                return (
                  <Polyline
                    key={rt.id}
                    positions={rt.coords.map(([lon, lat]) => [lat, lon] as [number, number])}
                    pathOptions={{
                      color: rt.color,
                      weight: isSel ? 7 : 4,
                      dashArray: isSel ? undefined : '7 7',
                      opacity: isSel ? 0.95 : 0.65,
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
    </div>
  );
};
