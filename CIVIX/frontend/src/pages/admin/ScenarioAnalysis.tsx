import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Polyline, Marker, Popup, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { CompactRoad, dataStore, HospitalFacility } from '../../services/dataStore';
import { clientRouter, ComputedRoute } from '../../services/clientRouter';
import { FastRoadCanvasLayer, FastEmergencyCentersLayer } from '../../maps/FastMapLayers';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import {
  Play,
  Pause,
  RotateCcw,
  CloudRain,
  Lock,
  Unlock,
  Navigation,
  AlertTriangle,
  Layers,
  FastForward,
  Route as RouteIcon,
  Clock,
} from 'lucide-react';

interface Loc {
  name: string;
  lat: number;
  lon: number;
}

const ORIGIN_PRESETS: Loc[] = [
  { name: 'Bommanahalli Junction', lat: 12.898, lon: 77.625 },
  { name: 'Yelahanka New Town', lat: 13.099, lon: 77.584 },
  { name: 'Kengeri Satellite Town', lat: 12.907, lon: 77.483 },
  { name: 'Hebbal Flyover', lat: 13.035, lon: 77.597 },
  { name: 'Majestic Bus Stand', lat: 12.977, lon: 77.572 },
  { name: 'Whitefield ITPL', lat: 12.985, lon: 77.736 },
];

const DEST_PRESETS: Loc[] = [
  { name: 'Sakra World Hospital (Bellandur)', lat: 12.933, lon: 77.688 },
  { name: 'Victoria Hospital (City Market)', lat: 12.963, lon: 77.573 },
  { name: 'Electronic City Phase 1', lat: 12.845, lon: 77.660 },
  { name: 'Aster CMI Hospital (Hebbal)', lat: 13.054, lon: 77.591 },
  { name: 'Manipal Hospital (Whitefield)', lat: 12.960, lon: 77.718 },
  { name: 'BGS Global Hospital (Kengeri)', lat: 12.901, lon: 77.497 },
];

const vehicleIcon = L.divIcon({
  className: 'custom-vehicle-marker',
  html: `<div style="width:28px;height:28px;border-radius:9999px;background:linear-gradient(135deg,#f43f5e,#f59e0b);border:3px solid white;box-shadow:0 4px 12px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;color:white;font-size:14px;">🚑</div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const MapClickSetter: React.FC<{
  mode: 'none' | 'origin' | 'dest';
  onPick: (lat: number, lon: number) => void;
}> = ({ mode, onPick }) => {
  useMapEvents({
    click(e) {
      if (mode !== 'none') {
        onPick(e.latlng.lat, e.latlng.lng);
      }
    },
  });
  return null;
};

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export const ScenarioAnalysis: React.FC = () => {
  const [roads, setRoads] = useState<CompactRoad[]>([]);
  const [hospitals, setHospitals] = useState<HospitalFacility[]>([]);
  const [loading, setLoading] = useState(true);

  const [origin, setOrigin] = useState<Loc>(ORIGIN_PRESETS[0]);
  const [dest, setDest] = useState<Loc>(DEST_PRESETS[0]);
  const [clickMode, setClickMode] = useState<'none' | 'origin' | 'dest'>('none');

  const [rainfallMm, setRainfallMm] = useState<number>(10);
  const [scenarioBlocked, setScenarioBlocked] = useState<Set<number>>(new Set());
  const [manualBlockMode, setManualBlockMode] = useState<boolean>(false);

  // Layer Display Toggles
  const [showRoadNetwork, setShowRoadNetwork] = useState<boolean>(true);
  const [showEmergencyCenters, setShowEmergencyCenters] = useState<boolean>(false);

  const [routes, setRoutes] = useState<ComputedRoute[]>([]);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState<number>(0);

  // Distance-normalized vehicle progress [0..1] + speed multiplier (1x, 2x, 4x)
  const [progress, setProgress] = useState<number>(0);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [isMoving, setIsMoving] = useState<boolean>(false);
  const [rerouteNotice, setRerouteNotice] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    async function init() {
      const [rds, hosps] = await Promise.all([
        dataStore.getRoads(),
        dataStore.getHospitals(),
      ]);
      setRoads(rds);
      setHospitals(hosps);
      setScenarioBlocked(dataStore.getManualBlockedRoadIds());
      setLoading(false);
    }
    init();
  }, []);

  const computeRouteFrom = useCallback(
    (
      startPt: { lat: number; lon: number },
      rain: number,
      blockedSet: Set<number>,
      reason?: string
    ) => {
      if (roads.length === 0) return;
      const computed = clientRouter.findRoutes(roads, startPt, dest, blockedSet, rain);
      setRoutes(computed);
      setSelectedRouteIdx(0);
      setProgress(0);
      if (reason) setRerouteNotice(reason);
    },
    [roads, dest]
  );

  useEffect(() => {
    if (!loading && roads.length > 0) {
      setIsMoving(false);
      setRerouteNotice(null);
      computeRouteFrom(origin, rainfallMm, scenarioBlocked);
    }
  }, [loading, origin, dest]);

  const activeRoute = routes[selectedRouteIdx] || routes[0];

  // Build cumulative distance profile along activeRoute.coords for smooth, distance-proportional motion
  const routeProfile = useMemo(() => {
    if (!activeRoute || activeRoute.coords.length < 2) {
      return { cumDist: [0], totalDistKm: 0 };
    }
    const cum: number[] = [0];
    let total = 0;
    for (let i = 1; i < activeRoute.coords.length; i++) {
      const [lon1, lat1] = activeRoute.coords[i - 1];
      const [lon2, lat2] = activeRoute.coords[i];
      total += haversineKm(lat1, lon1, lat2, lon2);
      cum.push(total);
    }
    return { cumDist: cum, totalDistKm: Math.max(total, 0.01) };
  }, [activeRoute]);

  const vehicleCoord: [number, number] = useMemo(() => {
    if (!activeRoute || activeRoute.coords.length === 0) {
      return [origin.lat, origin.lon];
    }
    if (progress <= 0 || activeRoute.coords.length === 1) {
      const [lon, lat] = activeRoute.coords[0];
      return [lat, lon];
    }
    if (progress >= 1) {
      const [lon, lat] = activeRoute.coords[activeRoute.coords.length - 1];
      return [lat, lon];
    }
    const targetDist = progress * routeProfile.totalDistKm;
    const { cumDist } = routeProfile;
    for (let i = 1; i < cumDist.length; i++) {
      if (cumDist[i] >= targetDist) {
        const segLen = cumDist[i] - cumDist[i - 1];
        const frac = segLen > 0 ? (targetDist - cumDist[i - 1]) / segLen : 0;
        const [lon1, lat1] = activeRoute.coords[i - 1];
        const [lon2, lat2] = activeRoute.coords[i];
        return [lat1 + (lat2 - lat1) * frac, lon1 + (lon2 - lon1) * frac];
      }
    }
    const [lon, lat] = activeRoute.coords[activeRoute.coords.length - 1];
    return [lat, lon];
  }, [activeRoute, progress, routeProfile, origin]);

  // Optimal distance-scaled duration: ~9s for short 2km routes up to ~24s for 35km cross-city routes at 1x
  useEffect(() => {
    if (!isMoving || !activeRoute || activeRoute.coords.length <= 1) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      return;
    }
    const distKm = routeProfile.totalDistKm;
    const baseDurationSec = Math.max(9, Math.min(24, 8 + distKm * 0.45));
    const tickMs = 50;
    const step = (tickMs / 1000 / baseDurationSec) * speedMultiplier;

    timerRef.current = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + step;
        if (next >= 1) {
          setIsMoving(false);
          return 1;
        }
        return next;
      });
    }, tickMs);

    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [isMoving, activeRoute, routeProfile.totalDistKm, speedMultiplier]);

  const handleRainfallChange = (newRain: number) => {
    setRainfallMm(newRain);
    const currentPos = { lat: vehicleCoord[0], lon: vehicleCoord[1] };
    computeRouteFrom(
      currentPos,
      newRain,
      scenarioBlocked,
      `Rainfall updated to ${newRain} mm — map updated & optimal route recalculated from vehicle's current position!`
    );
  };

  const handleToggleScenarioRoadBlock = useCallback(
    (roadId: number) => {
      setScenarioBlocked((prev) => {
        const next = new Set(prev);
        const action = next.has(roadId) ? 'unblocked' : 'blocked';
        if (next.has(roadId)) next.delete(roadId);
        else next.add(roadId);
        dataStore.setManualBlockedRoadIds(next);

        const currentPos = { lat: vehicleCoord[0], lon: vehicleCoord[1] };
        const computed = clientRouter.findRoutes(roads, currentPos, dest, next, rainfallMm);
        setRoutes(computed);
        setSelectedRouteIdx(0);
        setProgress(0);
        setRerouteNotice(`Road #${roadId} manually ${action} — all routes recalculated!`);
        return next;
      });
    },
    [roads, dest, rainfallMm, vehicleCoord]
  );

  const getRoadRainMm = useCallback(() => rainfallMm, [rainfallMm]);

  const handleReset = () => {
    setIsMoving(false);
    setRerouteNotice(null);
    computeRouteFrom(origin, rainfallMm, scenarioBlocked);
  };

  const blockedRainCount = useMemo(() => {
    if (rainfallMm <= 0) return 0;
    return roads.filter((r) => rainfallMm >= r.th).length;
  }, [roads, rainfallMm]);

  if (loading) {
    return <LoadingSpinner message="Loading Bengaluru Scenario Simulation Engine..." />;
  }

  return (
    <div className="space-y-4">
      <div className="bg-white/95 rounded-2xl p-4 shadow-md border border-sky-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Scenario Analysis — Dynamic Vehicle Routing &amp; Midway Rerouting
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Shows all routes between source &amp; destination. Start moving, adjust speed/fast-forward, or increase rainfall mid-journey.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              if (progress >= 1) setProgress(0);
              setIsMoving((m) => !m);
            }}
            disabled={!activeRoute}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center space-x-1.5 shadow-sm"
          >
            {isMoving ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isMoving ? 'Pause Journey' : progress > 0 && progress < 1 ? 'Resume Journey' : 'Start Moving'}</span>
          </button>

          {/* Fast-Forward Speed Controls */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
            <FastForward className="w-3.5 h-3.5 text-sky-600 mx-1.5" />
            {[1, 2, 4].map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => setSpeedMultiplier(spd)}
                className={`px-2.5 py-1 rounded-lg font-bold transition-all ${
                  speedMultiplier === spd
                    ? 'bg-sky-600 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>

          <button
            onClick={handleReset}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center space-x-1.5 border border-slate-200"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>

          <button
            onClick={() => setManualBlockMode((v) => !v)}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 border ${
              manualBlockMode
                ? 'bg-rose-600 text-white border-transparent'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {manualBlockMode ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            <span>{manualBlockMode ? 'Block Road Mode: ON' : 'Block Road Mode: OFF'}</span>
          </button>
        </div>
      </div>

      {rerouteNotice && (
        <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs font-semibold text-amber-900 flex items-center space-x-2 shadow-xs">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{rerouteNotice}</span>
        </div>
      )}

      {/* Map Layer Display Bar */}
      <div className="bg-white/95 rounded-2xl px-4 py-2.5 shadow-xs border border-sky-100 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center space-x-2 font-bold text-slate-700">
          <Layers className="w-4 h-4 text-sky-600" />
          <span>Map Display Layers:</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 cursor-pointer font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={showRoadNetwork}
              onChange={(e) => setShowRoadNetwork(e.target.checked)}
              className="accent-sky-600"
            />
            <span>Road Network</span>
          </label>
          <label className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-pink-50 border border-pink-200 cursor-pointer font-semibold text-slate-800">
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white/95 rounded-2xl p-4 shadow-sm border border-sky-100 space-y-3.5">
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <label className="font-bold text-slate-700">Source Location</label>
                <button
                  onClick={() => setClickMode(clickMode === 'origin' ? 'none' : 'origin')}
                  className={`text-[10px] px-2 py-0.5 rounded-md font-bold ${
                    clickMode === 'origin' ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {clickMode === 'origin' ? 'Click Map Now...' : 'Pick on Map'}
                </button>
              </div>
              <select
                value={origin.name}
                onChange={(e) => {
                  const found = ORIGIN_PRESETS.find((o) => o.name === e.target.value);
                  if (found) setOrigin(found);
                }}
                className="w-full p-2 border border-slate-200 rounded-xl bg-slate-50 text-slate-800"
              >
                {!ORIGIN_PRESETS.some((o) => o.name === origin.name) && (
                  <option value={origin.name}>{origin.name}</option>
                )}
                {ORIGIN_PRESETS.map((o) => (
                  <option key={o.name} value={o.name}>{o.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <label className="font-bold text-slate-700">Destination</label>
                <button
                  onClick={() => setClickMode(clickMode === 'dest' ? 'none' : 'dest')}
                  className={`text-[10px] px-2 py-0.5 rounded-md font-bold ${
                    clickMode === 'dest' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {clickMode === 'dest' ? 'Click Map Now...' : 'Pick on Map'}
                </button>
              </div>
              <select
                value={dest.name}
                onChange={(e) => {
                  const found = DEST_PRESETS.find((d) => d.name === e.target.value);
                  if (found) setDest(found);
                }}
                className="w-full p-2 border border-slate-200 rounded-xl bg-slate-50 text-slate-800"
              >
                {!DEST_PRESETS.some((d) => d.name === dest.name) && (
                  <option value={dest.name}>{dest.name}</option>
                )}
                {DEST_PRESETS.map((d) => (
                  <option key={d.name} value={d.name}>{d.name}</option>
                ))}
              </select>
            </div>

            <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 flex items-center">
                  <CloudRain className="w-4 h-4 mr-1.5 text-sky-600" />
                  Rainfall Intensity (Mid-Journey)
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-sky-600 text-white font-bold">
                  {rainfallMm} mm
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={rainfallMm}
                onChange={(e) => handleRainfallChange(Number(e.target.value))}
                className="w-full accent-sky-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-600">
                <span>{blockedRainCount} roads flooded</span>
                <span>{scenarioBlocked.size} manual blocks</span>
              </div>
            </div>
          </div>

          {/* All Routes Between Source & Destination */}
          <div className="bg-white/95 rounded-2xl p-4 shadow-sm border border-sky-100 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 flex items-center space-x-1.5">
                <Navigation className="w-4 h-4 text-sky-600" />
                <span>All Routes ({routes.length})</span>
              </h3>
              <span className="text-[11px] font-bold text-emerald-700">
                Progress: {Math.round(progress * 100)}% ({speedMultiplier}x)
              </span>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {routes.map((rt, idx) => {
                const isSel = idx === selectedRouteIdx;
                return (
                  <button
                    key={rt.id}
                    type="button"
                    onClick={() => {
                      setSelectedRouteIdx(idx);
                      setProgress(0);
                    }}
                    className={`w-full text-left p-3 rounded-xl border-2 transition-all ${
                      isSel
                        ? 'bg-sky-50 border-sky-500 shadow-xs'
                        : 'bg-slate-50 border-slate-200 hover:border-sky-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-slate-900 flex items-center space-x-1.5">
                        <span
                          className="w-3 h-3 rounded-full inline-block"
                          style={{ backgroundColor: rt.color }}
                        />
                        <span>{rt.name}</span>
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                        style={{ backgroundColor: rt.color }}
                      >
                        {rt.badge}
                      </span>
                    </div>
                    <div className="flex items-center space-x-4 text-[11px] text-slate-600 font-semibold">
                      <span className="flex items-center"><RouteIcon className="w-3 h-3 mr-1 text-sky-600" />{rt.distanceKm} km</span>
                      <span className="flex items-center"><Clock className="w-3 h-3 mr-1 text-emerald-600" />{rt.durationMin} min</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 bg-white rounded-2xl overflow-hidden shadow-lg border border-sky-100">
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
            <MapClickSetter
              mode={clickMode}
              onPick={(lat, lon) => {
                if (clickMode === 'origin') {
                  setOrigin({ name: `Custom Origin (${lat.toFixed(3)}, ${lon.toFixed(3)})`, lat, lon });
                } else if (clickMode === 'dest') {
                  setDest({ name: `Custom Dest (${lat.toFixed(3)}, ${lon.toFixed(3)})`, lat, lon });
                }
                setClickMode('none');
              }}
            />

            <FastRoadCanvasLayer
              roads={roads}
              visible={showRoadNetwork}
              manualBlocked={scenarioBlocked}
              getRoadRainMm={getRoadRainMm}
              manualBlockMode={manualBlockMode}
              onToggleBlock={handleToggleScenarioRoadBlock}
              dimmed={true}
            />

            <FastEmergencyCentersLayer
              facilities={hospitals}
              visible={showEmergencyCenters}
              onSelectDestination={(f) => setDest({ name: f.name, lat: f.lat, lon: f.lon })}
            />

            {/* Draw ALL routes between source & destination */}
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
                    opacity: isSel ? 0.95 : 0.72,
                  }}
                >
                  <Popup>
                    <div className="text-xs font-bold">
                      {rt.name}: {rt.distanceKm} km • {rt.durationMin} min
                    </div>
                  </Popup>
                </Polyline>
              );
            })}

            <Marker position={[dest.lat, dest.lon]}>
              <Popup>Destination: {dest.name}</Popup>
            </Marker>

            <Marker position={vehicleCoord} icon={vehicleIcon}>
              <Popup>
                <div className="text-xs font-bold">
                  Emergency Vehicle ({isMoving ? `Moving ${speedMultiplier}x` : 'Stopped'})
                </div>
              </Popup>
            </Marker>
          </MapContainer>
        </div>
      </div>
    </div>
  );
};
