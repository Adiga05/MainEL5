import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  BengaluruWeatherForecast,
  CompactRoad,
  dataStore,
  HospitalFacility,
  SubsegmentData,
} from '../../services/dataStore';
import { clientRouter, ComputedRoute } from '../../services/clientRouter';
import { LocationSearchInput } from '../../components/LocationSearchInput';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import {
  AlertTriangle,
  LocateFixed,
  Play,
  Pause,
  FastForward,
  Clock,
  Route as RouteIcon,
  CloudRain,
  Thermometer,
  Droplets,
  Wind,
  RotateCcw,
  ShieldCheck,
  Navigation,
} from 'lucide-react';

const CityMap3D = lazy(() =>
  import('../../maps/CityMap3D').then((m) => ({ default: m.CityMap3D }))
);

const DRIVER_ORIGINS = [
  { name: 'Bommanahalli Junction', lat: 12.898, lon: 77.625 },
  { name: 'Majestic / City Railway Station', lat: 12.977, lon: 77.572 },
  { name: 'Yelahanka New Town', lat: 13.099, lon: 77.584 },
  { name: 'Hebbal Flyover', lat: 13.035, lon: 77.597 },
  { name: 'Whitefield ITPL', lat: 12.985, lon: 77.736 },
  { name: 'Kengeri Satellite Town', lat: 12.907, lon: 77.483 },
  { name: 'Electronic City Phase 1', lat: 12.845, lon: 77.660 },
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

export const DriverRouting: React.FC = () => {
  const [roads, setRoads] = useState<CompactRoad[]>([]);
  const [subsegments, setSubsegments] = useState<SubsegmentData[]>([]);
  const [hospitals, setHospitals] = useState<HospitalFacility[]>([]);
  const [manualBlocked, setManualBlocked] = useState<Set<number>>(new Set());
  const [weather, setWeather] = useState<BengaluruWeatherForecast | null>(null);
  const [loading, setLoading] = useState(true);

  const [origin, setOrigin] = useState(DRIVER_ORIGINS[0]);
  const [dest, setDest] = useState<{ name: string; lat: number; lon: number }>({
    name: 'Victoria Hospital',
    lat: 12.963,
    lon: 77.573,
  });
  const [flyTo, setFlyTo] = useState<{ center: [number, number]; zoom?: number } | null>(null);

  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  const [routes, setRoutes] = useState<ComputedRoute[]>([]);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState<number>(0);
  const [routingStarted, setRoutingStarted] = useState<boolean>(false);
  const [syncAlert, setSyncAlert] = useState<string | null>(null);

  // Vehicle movement simulation state
  const [progress, setProgress] = useState<number>(0);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1);
  const [isMoving, setIsMoving] = useState<boolean>(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    async function init() {
      const [rds, subs, hosps, w] = await Promise.all([
        dataStore.getRoads(),
        dataStore.getSubsegments(),
        dataStore.getHospitals(),
        dataStore.fetchBengaluruWeatherForecast(),
      ]);
      setRoads(rds);
      setSubsegments(subs);
      setHospitals(hosps);
      setWeather(w);
      setManualBlocked(dataStore.getManualBlockedRoadIds());
      setLoading(false);
    }
    init();

    return dataStore.subscribeSync(() => {
      const latestBlocked = dataStore.getManualBlockedRoadIds();
      setManualBlocked(new Set(latestBlocked));
      setSyncAlert('Authority updated blocked roads — route recalculated!');
    });
  }, []);

  const currentRainMm = weather?.current_rainfall_mm ?? 0;

  const calculateRoutes = () => {
    if (roads.length === 0) return;
    const computed = clientRouter.findRoutes(roads, origin, dest, manualBlocked, currentRainMm);
    setRoutes(computed);
    setSelectedRouteIdx(0);
    setProgress(0);
    setIsMoving(false);
    setRoutingStarted(true);
    setFlyTo({
      center: [(origin.lon + dest.lon) / 2, (origin.lat + dest.lat) / 2],
      zoom: 12.5,
    });
  };

  const handleStartJourney = () => {
    if (routes.length === 0 && roads.length > 0) {
      const computed = clientRouter.findRoutes(roads, origin, dest, manualBlocked, currentRainMm);
      setRoutes(computed);
      setSelectedRouteIdx(0);
      setRoutingStarted(true);
      if (computed.length > 0) {
        setProgress(0);
        setIsMoving(true);
      }
      return;
    }
    if (routes.length > 0) {
      if (progress >= 1) setProgress(0);
      setIsMoving(true);
    }
  };

  const handleResetRoute = () => {
    setIsMoving(false);
    setProgress(0);
    setRoutingStarted(false);
    setRoutes([]);
  };

  useEffect(() => {
    if (routingStarted && roads.length > 0) {
      calculateRoutes();
    }
  }, [manualBlocked]);

  const activeRoute = routes[selectedRouteIdx] || routes[0] || null;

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

  const vehicleCoord: [number, number] | null = useMemo(() => {
    if (!routingStarted || !activeRoute || activeRoute.coords.length === 0) {
      return null;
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
  }, [routingStarted, activeRoute, progress, routeProfile]);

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
        const inBlr = lat >= 12.8 && lat <= 13.2 && lon >= 77.4 && lon <= 77.85;
        if (inBlr) {
          setOrigin({ name: `Current Location (${lat}, ${lon})`, lat, lon });
          setFlyTo({ center: [lon, lat], zoom: 14 });
          setGpsStatus(`GPS locked: ${lat}, ${lon}`);
        } else {
          setOrigin({ name: `Current Location (Bengaluru Center)`, lat: 12.9716, lon: 77.5946 });
          setFlyTo({ center: [77.5946, 12.9716], zoom: 13.5 });
          setGpsStatus(`GPS outside Bengaluru (${lat}, ${lon}) — snapped to Bengaluru Center.`);
        }
        setGpsLoading(false);
      },
      () => {
        setOrigin({ name: `Current Location (Bengaluru Center)`, lat: 12.9716, lon: 77.5946 });
        setFlyTo({ center: [77.5946, 12.9716], zoom: 13.5 });
        setGpsStatus('GPS permission denied — using Bengaluru Center.');
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const destinationPresets = useMemo(
    () => [
      { name: 'Victoria Hospital', lat: 12.963, lon: 77.573, subtitle: 'City Market' },
      { name: 'Sakra World Hospital', lat: 12.933, lon: 77.688, subtitle: 'Bellandur' },
      { name: 'Aster CMI Hospital', lat: 13.054, lon: 77.591, subtitle: 'Hebbal' },
      { name: 'Manipal Hospital', lat: 12.960, lon: 77.718, subtitle: 'Whitefield' },
      { name: 'BGS Global Hospital', lat: 12.901, lon: 77.497, subtitle: 'Kengeri' },
      { name: 'St. Johns Hospital', lat: 12.929, lon: 77.620, subtitle: 'Koramangala' },
      ...hospitals.slice(0, 60).map((h) => ({
        name: h.name,
        lat: h.lat,
        lon: h.lon,
        subtitle: h.category,
      })),
    ],
    [hospitals]
  );

  if (loading) {
    return <LoadingSpinner message="Loading Bengaluru Weather & Driver 3D Navigation..." />;
  }

  const rainColorClass =
    currentRainMm > 30
      ? 'text-[#DC2626]'
      : currentRainMm >= 10
      ? 'text-[#D97706]'
      : 'text-[#0F766E]';
  const rainDotColor =
    currentRainMm > 30 ? 'bg-[#EF4444]' : currentRainMm >= 10 ? 'bg-[#F59E0B]' : 'bg-[#14B8A6]';

  return (
    <div className="animate-screen-enter">
      {/* Full-Screen 3D Navigation Map with Floating Frosted-Glass Cards */}
      <div className="relative rounded-[24px] overflow-hidden shadow-[0_18px_48px_rgba(11,95,255,0.16)] border border-white/70 bg-sky-100">
        <Suspense
          fallback={
            <div className="h-[calc(100vh-8.5rem)] min-h-[640px] w-full bg-sky-100 animate-pulse" />
          }
        >
          <CityMap3D
            heightClassName="h-[calc(100vh-8.5rem)] min-h-[640px]"
            interactive={true}
            pitch={62}
            bearing={-18}
            center={[77.5946, 12.9716]}
            zoom={14.1}
            flyTo={flyTo}
            roads={roads}
            subsegments={subsegments}
            hospitals={hospitals}
            // Before routing: show roads & blocked roads; once routing starts: show only routes!
            showRoadNetwork={!routingStarted}
            showEmergencyCenters={true}
            dimRoads={true}
            manualBlocked={!routingStarted ? manualBlocked : new Set()}
            uniformRainMm={!routingStarted ? currentRainMm : 0}
            rainVisualMm={currentRainMm}
            routes={routingStarted ? routes : []}
            selectedRouteIdx={selectedRouteIdx}
            vehicleCoord={vehicleCoord}
            sourceMarker={{ lat: origin.lat, lon: origin.lon, label: origin.name }}
            destMarker={{ lat: dest.lat, lon: dest.lon, label: dest.name }}
          />
        </Suspense>

        {/* TOP-LEFT: Floating Source / Destination & Vehicle Journey Controls */}
        <div className="lg:absolute lg:top-4 lg:left-4 z-20 p-3 lg:p-0 w-full lg:w-[340px] space-y-3 pointer-events-none">
          <div className="pointer-events-auto glass-panel glass-card-hover p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B2A4A] flex items-center space-x-1.5">
                <Navigation className="w-3.5 h-3.5 text-[#0B5FFF]" />
                <span>Driver Navigation</span>
              </span>
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={gpsLoading}
                className="px-2.5 py-1 rounded-xl bg-sky-100/90 hover:bg-sky-200 text-[#0B5FFF] font-extrabold flex items-center space-x-1 cursor-pointer text-[11px]"
              >
                <LocateFixed className="w-3 h-3" />
                <span>{gpsLoading ? 'Locating...' : 'Current GPS'}</span>
              </button>
            </div>

            <div className="space-y-1">
              <label className="font-bold text-[#0B2A4A] text-[11px]">Source</label>
              <LocationSearchInput
                value={origin}
                onChange={(loc) => {
                  setOrigin(loc);
                  setFlyTo({ center: [loc.lon, loc.lat], zoom: 13.8 });
                }}
                placeholder="Type source road, area, or landmark..."
                presets={DRIVER_ORIGINS}
                roads={roads}
                facilities={hospitals}
              />
              {gpsStatus && <p className="text-[10px] font-semibold text-[#0B5FFF]">{gpsStatus}</p>}
            </div>

            <div className="space-y-1">
              <label className="font-bold text-[#0B2A4A] text-[11px]">Destination</label>
              <LocationSearchInput
                value={dest}
                onChange={(loc) => {
                  setDest(loc);
                  setFlyTo({ center: [loc.lon, loc.lat], zoom: 13.8 });
                }}
                placeholder="Type hospital, road, or destination..."
                presets={destinationPresets}
                roads={roads}
                facilities={hospitals}
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={calculateRoutes}
                className="flex-1 min-h-[42px] py-2.5 px-4 rounded-2xl bg-gradient-to-r from-[#14B8A6] to-[#0B5FFF] hover:brightness-105 text-white font-extrabold text-xs flex items-center justify-center space-x-1.5 shadow-lg cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Start Routing</span>
              </button>
              {routingStarted && (
                <button
                  type="button"
                  onClick={handleResetRoute}
                  className="min-h-[42px] px-3.5 py-2.5 rounded-2xl bg-white/85 hover:bg-white text-[#0B2A4A] font-bold text-xs flex items-center space-x-1 border border-white/80 cursor-pointer"
                  title="Clear routes & show live blocked roads"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {/* Vehicle Movement Controls once route is active */}
            {routingStarted && activeRoute && (
              <div className="pt-2.5 border-t border-white/70 space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-extrabold text-[#0B2A4A]">Vehicle Simulation</span>
                  <span className="font-extrabold text-[#16A34A]">
                    {Math.round(progress * 100)}%
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => (isMoving ? setIsMoving(false) : handleStartJourney())}
                    className="flex-1 min-h-[38px] py-2 px-3 rounded-xl bg-[#16A34A] hover:brightness-105 text-white font-extrabold text-xs flex items-center justify-center space-x-1.5 cursor-pointer shadow-sm"
                  >
                    {isMoving ? (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pause Vehicle</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>{progress > 0 && progress < 1 ? 'Resume' : 'Move Vehicle'}</span>
                      </>
                    )}
                  </button>
                  <div className="flex items-center space-x-1 bg-white/75 p-1 rounded-xl border border-white/80">
                    <FastForward className="w-3 h-3 text-[#0B5FFF] ml-1" />
                    {[1, 2, 4].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => setSpeedMultiplier(spd)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                          speedMultiplier === spd
                            ? 'bg-[#0B5FFF] text-white'
                            : 'text-[#0B2A4A] hover:bg-white'
                        }`}
                      >
                        {spd}x
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* TOP-RIGHT: Live Weather Card & Sync Alert */}
        <div className="lg:absolute lg:top-4 lg:right-4 z-20 px-3 pb-3 lg:p-0 flex flex-col items-stretch lg:items-end gap-2.5 pointer-events-none">
          {weather && (
            <div className="pointer-events-auto glass-panel glass-card-hover p-3.5 w-full lg:w-[270px] space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${rainDotColor} ${
                      currentRainMm > 0.5 ? 'animate-pulse' : ''
                    }`}
                  />
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B2A4A]">
                    Live Weather
                  </span>
                </div>
                <span className={`text-lg font-extrabold ${rainColorClass}`}>
                  {currentRainMm} mm
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#0B2A4A]">
                <span className="px-2 py-1 rounded-xl bg-white/75 border border-white/80 flex items-center space-x-1">
                  <CloudRain className="w-3 h-3 text-[#0B5FFF]" />
                  <span>{weather.condition}</span>
                </span>
                <span className="px-2 py-1 rounded-xl bg-white/75 border border-white/80 flex items-center space-x-1">
                  <Thermometer className="w-3 h-3 text-[#EF4444]" />
                  <span>{weather.temperature_c}°C</span>
                </span>
                <span className="px-2 py-1 rounded-xl bg-white/75 border border-white/80 flex items-center space-x-1">
                  <Droplets className="w-3 h-3 text-[#38BDF8]" />
                  <span>{weather.humidity_pct}%</span>
                </span>
                <span className="px-2 py-1 rounded-xl bg-white/75 border border-white/80 flex items-center space-x-1">
                  <Wind className="w-3 h-3 text-[#14B8A6]" />
                  <span>{weather.wind_kmh} km/h</span>
                </span>
              </div>
            </div>
          )}

          {syncAlert && (
            <div
              role="status"
              className="pointer-events-auto glass-pill-danger p-3 text-xs font-bold flex items-center justify-between gap-2 max-w-[300px]"
            >
              <span className="flex items-center space-x-1.5">
                <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0" />
                <span>{syncAlert}</span>
              </span>
              <button
                type="button"
                onClick={() => setSyncAlert(null)}
                className="underline font-extrabold cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>

        {/* BOTTOM-LEFT: Active Route Summary & Route Options */}
        {routingStarted && (
          <div className="lg:absolute lg:bottom-4 lg:left-4 z-20 px-3 pb-3 lg:p-0 w-full lg:w-[340px] pointer-events-none">
            <div className="pointer-events-auto glass-panel glass-card-hover p-4 space-y-2.5 text-xs max-h-[260px] overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-[#0B2A4A]">
                  Optimal Routes ({routes.length})
                </span>
                <span className="inline-flex items-center space-x-1 text-[11px] font-bold text-[#16A34A]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Flood-Cleared</span>
                </span>
              </div>

              {routes.length === 0 ? (
                <div className="p-3 rounded-xl bg-red-50/90 border border-red-200 text-red-700 font-bold">
                  No safe route found. Lower the rainfall or choose another destination.
                </div>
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
                          ? 'border-[#16A34A] bg-white/90 shadow-sm'
                          : 'border-white/70 bg-white/60 hover:bg-white/85'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-extrabold text-[#0B2A4A]">{rt.name}</span>
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-extrabold text-white"
                          style={{ backgroundColor: idx === 0 ? '#16A34A' : '#64748B' }}
                        >
                          {rt.badge}
                        </span>
                      </div>
                      <div className="flex items-center space-x-3 text-[11px] font-semibold text-slate-700">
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
        )}
      </div>
    </div>
  );
};
