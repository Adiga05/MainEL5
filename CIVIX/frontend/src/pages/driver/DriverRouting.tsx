import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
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
    setRoutingStarted(true);
    setFlyTo({
      center: [(origin.lon + dest.lon) / 2, (origin.lat + dest.lat) / 2],
      zoom: 12.2,
    });
  };

  const handleResetRoute = () => {
    setRoutingStarted(false);
    setRoutes([]);
  };

  useEffect(() => {
    if (routingStarted && roads.length > 0) {
      calculateRoutes();
    }
  }, [manualBlocked]);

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

  const selectedRoute = routes[selectedRouteIdx] || routes[0] || null;

  if (loading) {
    return <LoadingSpinner message="Loading Bengaluru Weather & Driver 3D Navigation..." />;
  }

  return (
    <div className="space-y-4 animate-screen-enter">
      {/* Driver Header & Live Weather Chips */}
      <div className="glass-panel-strong rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center space-x-1.5 text-[11px] font-bold text-[#14B8A6] bg-teal-50 px-2.5 py-1 rounded-full border border-teal-200 mb-1.5">
            <Navigation className="w-3 h-3" />
            <span>Driver Emergency Navigation</span>
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
            Bengaluru Flood-Safe Optimal Routing
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Select your source &amp; destination for real-time flood-avoidance navigation.
          </p>
        </div>

        {weather && (
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="px-3 py-2 rounded-2xl bg-sky-50 border border-sky-200 text-[#0B5FFF] flex items-center space-x-1.5">
              <CloudRain className="w-4 h-4" />
              <span>
                Rain: {weather.current_rainfall_mm} mm ({weather.condition})
              </span>
            </span>
            <span className="px-3 py-2 rounded-2xl bg-white border border-slate-200 text-slate-800 flex items-center space-x-1">
              <Thermometer className="w-3.5 h-3.5 text-[#EF4444]" />
              <span>{weather.temperature_c}°C</span>
            </span>
            <span className="px-3 py-2 rounded-2xl bg-white border border-slate-200 text-slate-800 flex items-center space-x-1">
              <Droplets className="w-3.5 h-3.5 text-[#38BDF8]" />
              <span>{weather.humidity_pct}%</span>
            </span>
            <span className="px-3 py-2 rounded-2xl bg-white border border-slate-200 text-slate-800 flex items-center space-x-1">
              <Wind className="w-3.5 h-3.5 text-[#14B8A6]" />
              <span>{weather.wind_kmh} km/h</span>
            </span>
          </div>
        )}
      </div>

      {syncAlert && (
        <div
          role="status"
          className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950 font-bold flex items-center justify-between shadow-sm"
        >
          <span className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0" />
            <span>{syncAlert}</span>
          </span>
          <button
            type="button"
            onClick={() => setSyncAlert(null)}
            className="text-xs underline font-extrabold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Mobile-Friendly Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Navigation Panel with Large Touch Targets */}
        <div className="lg:col-span-4 space-y-4">
          <div className="glass-panel-strong rounded-3xl p-4 sm:p-5 space-y-4 text-xs">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-extrabold text-slate-800">Source Location</label>
                <button
                  type="button"
                  onClick={handleUseCurrentLocation}
                  disabled={gpsLoading}
                  className="px-3 py-1.5 rounded-xl bg-sky-100 hover:bg-sky-200 text-[#0B5FFF] font-extrabold flex items-center space-x-1 transition-colors cursor-pointer"
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                  <span>{gpsLoading ? 'Locating...' : 'Current Location'}</span>
                </button>
              </div>
              <LocationSearchInput
                value={origin}
                onChange={(loc) => {
                  setOrigin(loc);
                  setFlyTo({ center: [loc.lon, loc.lat], zoom: 13.5 });
                }}
                placeholder="Type source road, area, or landmark..."
                presets={DRIVER_ORIGINS}
                roads={roads}
                facilities={hospitals}
              />
              {gpsStatus && <p className="text-[11px] font-semibold text-[#0B5FFF]">{gpsStatus}</p>}
            </div>

            <div className="space-y-1.5">
              <label className="font-extrabold text-slate-800 block">Destination</label>
              <LocationSearchInput
                value={dest}
                onChange={(loc) => {
                  setDest(loc);
                  setFlyTo({ center: [loc.lon, loc.lat], zoom: 13.5 });
                }}
                placeholder="Type hospital, road, or destination..."
                presets={destinationPresets}
                roads={roads}
                facilities={hospitals}
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={calculateRoutes}
                className="flex-1 min-h-[46px] py-3 px-4 rounded-2xl bg-gradient-to-r from-[#14B8A6] to-[#0B5FFF] hover:brightness-105 text-white font-extrabold text-sm flex items-center justify-center space-x-2 shadow-lg shadow-teal-500/25 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Start Routing</span>
              </button>
              {routingStarted && (
                <button
                  type="button"
                  onClick={handleResetRoute}
                  className="min-h-[46px] px-4 py-3 rounded-2xl bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center space-x-1 border border-slate-200 cursor-pointer"
                  title="Clear routes & show live blocked roads"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>

          {/* Turn-by-Turn Style Route Summary & Options */}
          {routingStarted && (
            <div className="glass-panel-strong rounded-3xl p-4 sm:p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-slate-900">
                  Optimal Routes ({routes.length})
                </h3>
                <span className="text-[11px] font-bold text-[#14B8A6]">
                  Live Flood-Safe
                </span>
              </div>

              {routes.length === 0 ? (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 font-bold">
                  No safe route found. Lower the rainfall or choose another destination.
                </div>
              ) : (
                <>
                  {selectedRoute && (
                    <div className="p-3.5 rounded-2xl bg-sky-50/90 border border-sky-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-extrabold text-[#0B5FFF] uppercase tracking-wide">
                          Active Route Summary
                        </span>
                        <span className="inline-flex items-center space-x-1 text-[11px] font-bold text-teal-700">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#14B8A6]" />
                          <span>Flood-Cleared</span>
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="bg-white rounded-xl p-2 border border-sky-100">
                          <div className="text-[10px] text-slate-500 font-semibold">Distance</div>
                          <div className="text-sm font-extrabold text-slate-900">
                            {selectedRoute.distanceKm} km
                          </div>
                        </div>
                        <div className="bg-white rounded-xl p-2 border border-sky-100">
                          <div className="text-[10px] text-slate-500 font-semibold">ETA</div>
                          <div className="text-sm font-extrabold text-[#0B5FFF]">
                            {selectedRoute.durationMin} min
                          </div>
                        </div>
                        <div className="bg-white rounded-xl p-2 border border-sky-100">
                          <div className="text-[10px] text-slate-500 font-semibold">Avoided</div>
                          <div className="text-sm font-extrabold text-red-600">
                            {selectedRoute.blockedAvoidedCount}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    {routes.map((rt, idx) => (
                      <button
                        type="button"
                        key={rt.id}
                        onClick={() => setSelectedRouteIdx(idx)}
                        className={`w-full min-h-[56px] text-left p-3.5 rounded-2xl border-2 transition-all cursor-pointer ${
                          idx === selectedRouteIdx
                            ? 'border-[#0B5FFF] bg-sky-50/85 shadow-sm'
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
                        <div className="flex items-center space-x-4 text-[11px] font-semibold text-slate-600">
                          <span className="flex items-center">
                            <RouteIcon className="w-3.5 h-3.5 mr-1 text-[#0B5FFF]" />
                            {rt.distanceKm} km
                          </span>
                          <span className="flex items-center">
                            <Clock className="w-3.5 h-3.5 mr-1 text-[#14B8A6]" />
                            {rt.durationMin} min
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right: 3D Navigation Map */}
        <div className="lg:col-span-8">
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
                // Before routing: show roads & blocked roads; once routing starts: show only routes!
                showRoadNetwork={!routingStarted}
                showEmergencyCenters={true}
                dimRoads={true}
                manualBlocked={!routingStarted ? manualBlocked : new Set()}
                uniformRainMm={!routingStarted ? currentRainMm : 0}
                rainVisualMm={currentRainMm}
                routes={routingStarted ? routes : []}
                selectedRouteIdx={selectedRouteIdx}
                sourceMarker={{ lat: origin.lat, lon: origin.lon, label: origin.name }}
                destMarker={{ lat: dest.lat, lon: dest.lon, label: dest.name }}
              />
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
};
