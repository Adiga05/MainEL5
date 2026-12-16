import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CompactRoad,
  dataStore,
  filterMajorEmergencyCenters,
  HospitalFacility,
  SubsegmentData,
} from '../../services/dataStore';
import { clientRouter, ComputedRoute } from '../../services/clientRouter';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import {
  Play,
  Pause,
  RotateCcw,
  Navigation,
  AlertTriangle,
  Layers,
  FastForward,
  Route as RouteIcon,
  Clock,
  MapPin,
  Search,
} from 'lucide-react';

const CityMap3D = lazy(() =>
  import('../../maps/CityMap3D').then((m) => ({ default: m.CityMap3D }))
);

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
  const [subsegments, setSubsegments] = useState<SubsegmentData[]>([]);
  const [hospitals, setHospitals] = useState<HospitalFacility[]>([]);
  const [loading, setLoading] = useState(true);

  const [origin, setOrigin] = useState<Loc>(ORIGIN_PRESETS[0]);
  const [dest, setDest] = useState<Loc>(DEST_PRESETS[0]);
  const [clickMode, setClickMode] = useState<'none' | 'origin' | 'dest'>('none');
  const [flyTo, setFlyTo] = useState<{ center: [number, number]; zoom?: number } | null>(null);

  const [rainfallMm, setRainfallMm] = useState<number>(10);
  const [rainDurationHr, setRainDurationHr] = useState<number>(1);
  const [scenarioBlocked] = useState<Set<number>>(new Set());

  const [showRoadNetwork, setShowRoadNetwork] = useState<boolean>(true);
  const [showEmergencyCenters, setShowEmergencyCenters] = useState<boolean>(false);

  const majorHospitalsCount = useMemo(
    () => filterMajorEmergencyCenters(hospitals).length,
    [hospitals]
  );

  const [routes, setRoutes] = useState<ComputedRoute[]>([]);
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState<number>(0);

  const [progress, setProgress] = useState<number>(0);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [isMoving, setIsMoving] = useState<boolean>(false);
  const [rerouteNotice, setRerouteNotice] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    async function init() {
      const [rds, subs, hosps] = await Promise.all([
        dataStore.getRoads(),
        dataStore.getSubsegments(),
        dataStore.getHospitals(),
      ]);
      setRoads(rds);
      setSubsegments(subs);
      setHospitals(hosps);
      setLoading(false);
    }
    init();
  }, []);

  const computeEffectiveRain = useCallback((rawMm: number, durHr: number) => {
    if (rawMm <= 0) return 0;
    return Number((rawMm * Math.pow(Math.max(0.25, durHr), 0.35)).toFixed(1));
  }, []);

  const effectiveRainfallMm = useMemo(
    () => computeEffectiveRain(rainfallMm, rainDurationHr),
    [rainfallMm, rainDurationHr, computeEffectiveRain]
  );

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
      setHasSearched(true);
      setSelectedRouteIdx(0);
      setProgress(0);
      if (reason) setRerouteNotice(reason);
    },
    [roads, dest]
  );

  const handleShowRoutes = () => {
    setIsMoving(false);
    setRerouteNotice(null);
    computeRouteFrom(origin, effectiveRainfallMm, scenarioBlocked);
    setFlyTo({
      center: [(origin.lon + dest.lon) / 2, (origin.lat + dest.lat) / 2],
      zoom: 12.2,
    });
  };

  const handleStartJourney = () => {
    let activeList = routes;
    if (activeList.length === 0 && roads.length > 0) {
      activeList = clientRouter.findRoutes(
        roads,
        origin,
        dest,
        scenarioBlocked,
        effectiveRainfallMm
      );
      setRoutes(activeList);
      setHasSearched(true);
    }
    if (activeList.length > 0) {
      setSelectedRouteIdx(0);
      if (progress >= 1) setProgress(0);
      setIsMoving(true);
    }
  };

  const activeRoute = routes[selectedRouteIdx] || routes[0];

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
    const effRain = computeEffectiveRain(newRain, rainDurationHr);
    if (routes.length > 0) {
      const currentPos = { lat: vehicleCoord[0], lon: vehicleCoord[1] };
      computeRouteFrom(
        currentPos,
        effRain,
        scenarioBlocked,
        `Flooded road ahead — rainfall updated to ${newRain} mm (${rainDurationHr}h → ${effRain} mm effective), optimal route recalculated from vehicle position.`
      );
    }
  };

  const handleDurationChange = (newDur: number) => {
    const clampedDur = Math.max(0.25, Math.min(24, newDur));
    setRainDurationHr(clampedDur);
    const effRain = computeEffectiveRain(rainfallMm, clampedDur);
    if (routes.length > 0) {
      const currentPos = { lat: vehicleCoord[0], lon: vehicleCoord[1] };
      computeRouteFrom(
        currentPos,
        effRain,
        scenarioBlocked,
        `Duration updated to ${clampedDur} hrs (${rainfallMm} mm → ${effRain} mm effective) — optimal route recalculated!`
      );
    }
  };

  const handleReset = () => {
    setIsMoving(false);
    setRerouteNotice(null);
    if (routes.length > 0) {
      computeRouteFrom(origin, effectiveRainfallMm, scenarioBlocked);
    }
  };

  const blockedRainCount = useMemo(() => {
    if (effectiveRainfallMm <= 0) return 0;
    return roads.filter((r) => effectiveRainfallMm >= r.th).length;
  }, [roads, effectiveRainfallMm]);

  if (loading) {
    return <LoadingSpinner message="Loading 3D Bengaluru Scenario Engine..." />;
  }

  return (
    <div className="space-y-4 animate-screen-enter">
      {/* Source & Destination Selection Bar ABOVE the Map */}
      <div className="glass-panel-strong rounded-3xl p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end text-xs">
        <div className="lg:col-span-5 space-y-1">
          <div className="flex items-center justify-between">
            <label className="font-bold text-slate-800 flex items-center">
              <MapPin className="w-3.5 h-3.5 mr-1 text-[#14B8A6]" /> Source Location
            </label>
            <button
              type="button"
              onClick={() => setClickMode(clickMode === 'origin' ? 'none' : 'origin')}
              className={`text-[11px] px-2.5 py-0.5 rounded-lg font-bold cursor-pointer ${
                clickMode === 'origin'
                  ? 'bg-[#14B8A6] text-white'
                  : 'bg-teal-50 text-teal-700 border border-teal-200'
              }`}
            >
              {clickMode === 'origin' ? 'Click 3D Map Now...' : 'Pick on Map'}
            </button>
          </div>
          <select
            value={origin.name}
            onChange={(e) => {
              const found = ORIGIN_PRESETS.find((o) => o.name === e.target.value);
              if (found) {
                setOrigin(found);
                setFlyTo({ center: [found.lon, found.lat], zoom: 13.5 });
              }
            }}
            className="w-full p-2.5 border border-slate-200 rounded-xl bg-white text-slate-900 font-semibold"
          >
            {!ORIGIN_PRESETS.some((o) => o.name === origin.name) && (
              <option value={origin.name}>{origin.name}</option>
            )}
            {ORIGIN_PRESETS.map((o) => (
              <option key={o.name} value={o.name}>
                {o.name}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-5 space-y-1">
          <div className="flex items-center justify-between">
            <label className="font-bold text-slate-800 flex items-center">
              <MapPin className="w-3.5 h-3.5 mr-1 text-[#EF4444]" /> Destination Location
            </label>
            <button
              type="button"
              onClick={() => setClickMode(clickMode === 'dest' ? 'none' : 'dest')}
              className={`text-[11px] px-2.5 py-0.5 rounded-lg font-bold cursor-pointer ${
                clickMode === 'dest'
                  ? 'bg-[#EF4444] text-white'
                  : 'bg-red-50 text-red-600 border border-red-200'
              }`}
            >
              {clickMode === 'dest' ? 'Click 3D Map Now...' : 'Pick on Map'}
            </button>
          </div>
          <select
            value={dest.name}
            onChange={(e) => {
              const found = DEST_PRESETS.find((d) => d.name === e.target.value);
              if (found) {
                setDest(found);
                setFlyTo({ center: [found.lon, found.lat], zoom: 13.5 });
              }
            }}
            className="w-full p-2.5 border border-slate-200 rounded-xl bg-white text-slate-900 font-semibold"
          >
            {!DEST_PRESETS.some((d) => d.name === dest.name) && (
              <option value={dest.name}>{dest.name}</option>
            )}
            {DEST_PRESETS.map((d) => (
              <option key={d.name} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-2">
          <button
            type="button"
            onClick={handleShowRoutes}
            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#0B5FFF] to-[#38BDF8] hover:brightness-105 text-white font-extrabold text-xs flex items-center justify-center space-x-1.5 shadow-md shadow-sky-500/20 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Show Routes</span>
          </button>
        </div>
      </div>

      {rerouteNotice && (
        <div
          role="status"
          className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-950 flex items-center space-x-2.5 shadow-sm animate-screen-enter"
        >
          <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0" />
          <span>{rerouteNotice}</span>
        </div>
      )}

      {/* Left Controls + Right 3D Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 space-y-4">
          <div className="glass-panel-strong rounded-3xl p-4 space-y-3.5 text-xs">
            <h3 className="font-extrabold text-slate-900 flex items-center space-x-1.5">
              <Navigation className="w-4 h-4 text-[#14B8A6]" />
              <span>Vehicle Journey Controls</span>
            </h3>

            <button
              type="button"
              onClick={handleStartJourney}
              disabled={isMoving}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#14B8A6] to-[#0B5FFF] hover:brightness-105 disabled:opacity-50 text-white font-extrabold text-xs flex items-center justify-center space-x-2 shadow-md cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>Start Journey (Best Route)</span>
            </button>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsMoving((m) => !m)}
                disabled={!activeRoute}
                className="flex-1 py-2 px-3 rounded-xl bg-[#F59E0B] hover:brightness-105 disabled:opacity-40 text-white font-bold flex items-center justify-center space-x-1 cursor-pointer"
              >
                {isMoving ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isMoving ? 'Pause' : 'Resume'}</span>
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="py-2 px-3 rounded-xl bg-white hover:bg-slate-50 text-slate-700 font-bold flex items-center space-x-1 border border-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            <div className="flex items-center justify-between bg-sky-50/80 p-2.5 rounded-xl border border-sky-100">
              <span className="font-bold text-slate-700 flex items-center">
                <FastForward className="w-3.5 h-3.5 mr-1.5 text-[#0B5FFF]" />
                Speed
              </span>
              <div className="flex items-center space-x-1">
                {[1, 2, 4].map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setSpeedMultiplier(spd)}
                    className={`px-2.5 py-1 rounded-lg font-extrabold transition-all cursor-pointer ${
                      speedMultiplier === spd
                        ? 'bg-[#0B5FFF] text-white shadow-2xs'
                        : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>
            </div>

            {/* Mid-Journey Rainfall Intensity & Duration Controls */}
            <div className="p-3.5 rounded-2xl bg-sky-50/90 border border-sky-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-slate-900">Rainfall Intensity</span>
                <div className="flex items-center space-x-1">
                  <input
                    type="number"
                    min={0}
                    max={300}
                    step={1}
                    value={rainfallMm}
                    onChange={(e) =>
                      handleRainfallChange(
                        Math.max(0, Math.min(300, Number(e.target.value) || 0))
                      )
                    }
                    className="w-14 px-1.5 py-0.5 rounded-lg border border-sky-300 bg-white text-slate-900 font-extrabold text-xs text-center"
                  />
                  <span className="text-[11px] font-bold text-[#0B5FFF]">mm</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.min(100, rainfallMm)}
                onChange={(e) => handleRainfallChange(Number(e.target.value))}
                className="w-full accent-[#0B5FFF] cursor-pointer"
              />
              <div className="flex items-center justify-between pt-1.5 border-t border-sky-200/80">
                <span className="font-bold text-slate-800 flex items-center">
                  <Clock className="w-3.5 h-3.5 mr-1 text-[#0B5FFF]" />
                  Duration
                </span>
                <div className="flex items-center space-x-1">
                  <input
                    type="number"
                    min={0.5}
                    max={24}
                    step={0.5}
                    value={rainDurationHr}
                    onChange={(e) =>
                      handleDurationChange(
                        Math.max(0.25, Math.min(24, Number(e.target.value) || 1))
                      )
                    }
                    className="w-14 px-1.5 py-0.5 rounded-lg border border-sky-300 bg-white text-slate-900 font-extrabold text-xs text-center"
                  />
                  <span className="text-[11px] font-bold text-[#0B5FFF]">hrs</span>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-600 font-semibold">
                <span>{blockedRainCount.toLocaleString()} roads flooded</span>
                <span>
                  Effective: <strong>{effectiveRainfallMm} mm</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Computed Routes */}
          <div className="glass-panel-strong rounded-3xl p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-slate-900">Routes ({routes.length})</h3>
              <span className="text-[11px] font-extrabold text-[#14B8A6]">
                Progress: {Math.round(progress * 100)}%
              </span>
            </div>

            {routes.length === 0 ? (
              <p className="text-slate-600 leading-relaxed">
                {hasSearched
                  ? 'No safe route found. Lower the rainfall or choose another destination.'
                  : 'Select source & destination above and click Show Routes.'}
              </p>
            ) : (
              <div className="space-y-2">
                {routes.map((rt, idx) => (
                  <button
                    type="button"
                    key={rt.id}
                    onClick={() => {
                      setSelectedRouteIdx(idx);
                      setProgress(0);
                      setIsMoving(false);
                    }}
                    className={`w-full text-left p-3 rounded-2xl border-2 transition-all cursor-pointer ${
                      idx === selectedRouteIdx
                        ? 'border-[#0B5FFF] bg-sky-50/90 shadow-sm'
                        : 'border-slate-200 bg-white/80 hover:border-sky-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-extrabold text-slate-900">{rt.name}</span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-extrabold text-white"
                        style={{ backgroundColor: idx === 0 ? '#16A34A' : '#64748B' }}
                      >
                        {rt.badge}
                      </span>
                    </div>
                    <div className="flex items-center space-x-3 text-[11px] text-slate-600 font-semibold">
                      <span className="flex items-center">
                        <RouteIcon className="w-3 h-3 mr-1 text-[#0B5FFF]" />
                        {rt.distanceKm} km
                      </span>
                      <span className="flex items-center">
                        <Clock className="w-3 h-3 mr-1 text-[#14B8A6]" />
                        {rt.durationMin} min
                      </span>
                      {rt.blockedAvoidedCount > 0 && (
                        <span className="text-red-600 font-bold">
                          Avoided {rt.blockedAvoidedCount}
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: 3D Map */}
        <div className="lg:col-span-8 space-y-3">
          <div className="glass-panel rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center space-x-2 font-bold text-slate-700">
              <Layers className="w-4 h-4 text-[#0B5FFF]" />
              <span>3D Map Layers:</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center space-x-1.5 px-3 py-1 rounded-xl bg-sky-50 border border-sky-200 cursor-pointer font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={showRoadNetwork}
                  onChange={(e) => setShowRoadNetwork(e.target.checked)}
                  className="accent-[#0B5FFF]"
                />
                <span>Accurate Roads</span>
              </label>
              <label className="flex items-center space-x-1.5 px-3 py-1 rounded-xl bg-violet-50 border border-violet-200 cursor-pointer font-bold text-slate-800">
                <input
                  type="checkbox"
                  checked={showEmergencyCenters}
                  onChange={(e) => setShowEmergencyCenters(e.target.checked)}
                  className="accent-[#7C3AED]"
                />
                <span>Hospitals &amp; Large Clinics ({majorHospitalsCount.toLocaleString()})</span>
              </label>
            </div>
          </div>

          <div className="rounded-3xl overflow-hidden shadow-2xl border border-sky-200/90 bg-sky-100">
            <Suspense fallback={<div className="h-[640px] w-full bg-sky-100 animate-pulse" />}>
              <CityMap3D
                heightClassName="h-[640px]"
                interactive={true}
                pitch={62}
                bearing={-18}
                center={[77.5946, 12.9716]}
                zoom={14.1}
                flyTo={flyTo}
                roads={roads}
                subsegments={subsegments}
                hospitals={hospitals}
                showRoadNetwork={showRoadNetwork}
                showEmergencyCenters={showEmergencyCenters}
                dimRoads={true}
                manualBlocked={scenarioBlocked}
                uniformRainMm={effectiveRainfallMm}
                rainVisualMm={rainfallMm}
                routes={routes}
                selectedRouteIdx={selectedRouteIdx}
                vehicleCoord={activeRoute ? vehicleCoord : null}
                sourceMarker={{ lat: origin.lat, lon: origin.lon, label: origin.name }}
                destMarker={{ lat: dest.lat, lon: dest.lon, label: dest.name }}
                onMapClick={(lat, lon) => {
                  if (clickMode === 'origin') {
                    setOrigin({
                      name: `Custom (${lat.toFixed(3)}, ${lon.toFixed(3)})`,
                      lat,
                      lon,
                    });
                    setClickMode('none');
                  } else if (clickMode === 'dest') {
                    setDest({
                      name: `Custom (${lat.toFixed(3)}, ${lon.toFixed(3)})`,
                      lat,
                      lon,
                    });
                    setClickMode('none');
                  }
                }}
              />
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
};
