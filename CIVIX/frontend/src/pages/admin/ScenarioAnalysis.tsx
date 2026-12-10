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
  const [vehicleIdx, setVehicleIdx] = useState<number>(0);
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
      setVehicleIdx(0);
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

  const activeRoute = routes[0];
  const vehicleCoord: [number, number] = useMemo(() => {
    if (!activeRoute || activeRoute.coords.length === 0) {
      return [origin.lat, origin.lon];
    }
    const idx = Math.min(vehicleIdx, activeRoute.coords.length - 1);
    const [lon, lat] = activeRoute.coords[idx];
    return [lat, lon];
  }, [activeRoute, vehicleIdx, origin]);

  useEffect(() => {
    if (!isMoving || !activeRoute || activeRoute.coords.length <= 1) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      return;
    }
    timerRef.current = window.setInterval(() => {
      setVehicleIdx((prev) => {
        if (prev >= activeRoute.coords.length - 1) {
          setIsMoving(false);
          return prev;
        }
        return prev + 1;
      });
    }, 150);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [isMoving, activeRoute]);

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
        setVehicleIdx(0);
        setRerouteNotice(`Road #${roadId} manually ${action} — optimal route recalculated!`);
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
            Animate the vehicle along the route. Increase rainfall midway or manually block a road to see live rerouting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setIsMoving((m) => !m)}
            disabled={!activeRoute}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center space-x-1.5 shadow-sm"
          >
            {isMoving ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isMoving ? 'Pause Vehicle' : 'Start Vehicle'}</span>
          </button>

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
        <div className="lg:col-span-4 bg-white/95 rounded-2xl p-4 shadow-sm border border-sky-100 space-y-4">
          <div className="space-y-2 text-xs">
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

          <div className="space-y-2 text-xs">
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
                Rainfall Intensity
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

          {activeRoute && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-1.5 text-xs">
              <div className="font-bold text-emerald-900 flex items-center justify-between">
                <span className="flex items-center"><Navigation className="w-3.5 h-3.5 mr-1.5" />{activeRoute.name}</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px]">
                  {Math.round((vehicleIdx / Math.max(1, activeRoute.coords.length - 1)) * 100)}%
                </span>
              </div>
              <div className="flex justify-between text-slate-700 font-semibold">
                <span>Distance: {activeRoute.distanceKm} km</span>
                <span>ETA: {activeRoute.durationMin} min</span>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-8 bg-white rounded-2xl overflow-hidden shadow-lg border border-sky-100">
          <MapContainer
            center={[12.971, 77.594]}
            zoom={11}
            preferCanvas={true}
            style={{ height: '560px', width: '100%' }}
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

            {routes[1] && (
              <Polyline
                positions={routes[1].coords.map(([lon, lat]) => [lat, lon] as [number, number])}
                pathOptions={{ color: '#06b6d4', weight: 4, dashArray: '6 6', opacity: 0.75 }}
              />
            )}

            {activeRoute && (
              <Polyline
                positions={activeRoute.coords.map(([lon, lat]) => [lat, lon] as [number, number])}
                pathOptions={{ color: '#2563eb', weight: 6, opacity: 0.95 }}
              />
            )}

            <Marker position={[dest.lat, dest.lon]}>
              <Popup>Destination: {dest.name}</Popup>
            </Marker>

            <Marker position={vehicleCoord} icon={vehicleIcon}>
              <Popup>
                <div className="text-xs font-bold">
                  Emergency Vehicle ({isMoving ? 'In Transit' : 'Stopped'})
                </div>
              </Popup>
            </Marker>
          </MapContainer>
        </div>
      </div>
    </div>
  );
};
