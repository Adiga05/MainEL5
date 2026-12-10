import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMapEvents } from 'react-leaflet';
import {
  CompactRoad,
  dataStore,
  HospitalFacility,
  SubsegmentData,
  SegmentWeather,
} from '../../services/dataStore';
import { FastRoadCanvasLayer, FastEmergencyCentersLayer } from '../../maps/FastMapLayers';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import {
  CloudRain,
  RefreshCw,
  ShieldAlert,
  Thermometer,
  Droplets,
  Wind,
  Lock,
  Unlock,
  Sliders,
  Layers,
  MapPin,
} from 'lucide-react';

const MapLocationClicker: React.FC<{
  enabled: boolean;
  onSelectLocation: (lat: number, lon: number) => void;
}> = ({ enabled, onSelectLocation }) => {
  useMapEvents({
    click(e) {
      if (enabled) {
        onSelectLocation(e.latlng.lat, e.latlng.lng);
      }
    },
  });
  return null;
};

export const LiveRiskMap: React.FC = () => {
  const [subsegments, setSubsegments] = useState<SubsegmentData[]>([]);
  const [roads, setRoads] = useState<CompactRoad[]>([]);
  const [hospitals, setHospitals] = useState<HospitalFacility[]>([]);
  const [selectedLoc, setSelectedLoc] = useState<{ lat: number; lon: number }>({
    lat: 12.971,
    lon: 77.594,
  });
  const [weatherByZone, setWeatherByZone] = useState<Record<number, SegmentWeather>>({});
  const [rainOverrides, setRainOverrides] = useState<Record<number, number>>({});
  const [manualBlocked, setManualBlocked] = useState<Set<number>>(new Set());
  const [manualBlockMode, setManualBlockMode] = useState<boolean>(false);
  const [fetchingWeather, setFetchingWeather] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  // Map Display Layer Toggles (Initially ONLY Road Network is displayed)
  const [showRoadNetwork, setShowRoadNetwork] = useState<boolean>(true);
  const [showEmergencyCenters, setShowEmergencyCenters] = useState<boolean>(false);

  useEffect(() => {
    async function init() {
      const [subs, rds, hosps] = await Promise.all([
        dataStore.getSubsegments(),
        dataStore.getRoads(),
        dataStore.getHospitals(),
      ]);
      setSubsegments(subs);
      setRoads(rds);
      setHospitals(hosps);
      setManualBlocked(dataStore.getManualBlockedRoadIds());
      setRainOverrides(dataStore.getSegmentRainfallMap());
      setLoading(false);

      const initialZone = dataStore.findSubsegmentAt(subs, 12.971, 77.594);
      if (initialZone) {
        loadZoneWeather(initialZone);
      }
    }
    init();

    return dataStore.subscribeSync(() => {
      setManualBlocked(dataStore.getManualBlockedRoadIds());
      setRainOverrides(dataStore.getSegmentRainfallMap());
    });
  }, []);

  const loadZoneWeather = async (zone: SubsegmentData) => {
    setFetchingWeather(true);
    const w = await dataStore.fetchSegmentLiveWeather({
      id: zone.id,
      code: '',
      name: '',
      color: '',
      bbox: zone.bbox,
      center: zone.center,
      road_count: zone.road_count,
      drain_count: zone.drain_count,
      hotspot_count: zone.hotspot_count,
      elevation_index: zone.elevation_index,
      drainage_capacity_index: zone.drainage_capacity_index,
      rainfall_threshold_mm: zone.rainfall_threshold_mm,
    });
    setWeatherByZone((prev) => ({ ...prev, [zone.id]: w }));
    setFetchingWeather(false);
  };

  const activeZone = useMemo(
    () => dataStore.findSubsegmentAt(subsegments, selectedLoc.lat, selectedLoc.lon),
    [subsegments, selectedLoc]
  );

  const handleSelectMapLocation = useCallback(
    (lat: number, lon: number) => {
      setSelectedLoc({ lat, lon });
      const zone = dataStore.findSubsegmentAt(subsegments, lat, lon);
      if (zone && !weatherByZone[zone.id]) {
        loadZoneWeather(zone);
      }
    },
    [subsegments, weatherByZone]
  );

  const handleToggleRoadBlock = useCallback((roadId: number) => {
    const updated = dataStore.toggleManualBlockedRoad(roadId);
    setManualBlocked(new Set(updated));
  }, []);

  const getRoadRainMm = useCallback(
    (r: CompactRoad) => {
      if (rainOverrides[r.s] !== undefined) return rainOverrides[r.s];
      return weatherByZone[r.s]?.rainfall_mm ?? 0;
    },
    [rainOverrides, weatherByZone]
  );

  const currentWeather = activeZone ? weatherByZone[activeZone.id] : undefined;
  const activeRainMm =
    activeZone && rainOverrides[activeZone.id] !== undefined
      ? rainOverrides[activeZone.id]
      : currentWeather?.rainfall_mm ?? 0;

  const { blockedByRainCount, manualCount } = useMemo(() => {
    let rainCnt = 0;
    let manCnt = 0;
    for (const r of roads) {
      if (manualBlocked.has(r.id)) {
        manCnt++;
      } else {
        const zRain = getRoadRainMm(r);
        if (zRain > 0 && zRain >= r.th) {
          rainCnt++;
        }
      }
    }
    return { blockedByRainCount: rainCnt, manualCount: manCnt };
  }, [roads, manualBlocked, getRoadRainMm]);

  if (loading) {
    return <LoadingSpinner message="Loading Bengaluru Street Network..." />;
  }

  return (
    <div className="space-y-4">
      {/* Top Controls */}
      <div className="bg-white/95 rounded-2xl p-4 shadow-md border border-sky-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Live Risk Map — Bengaluru Street Network
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Click anywhere on the map to inspect live rainfall &amp; local flooding threshold, or click a road to manually block it (syncs to Driver Map).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setManualBlockMode((v) => !v)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-all shadow-xs ${
              manualBlockMode
                ? 'bg-rose-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
            }`}
          >
            {manualBlockMode ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            <span>{manualBlockMode ? 'Manual Block Mode: ON (Click road)' : 'Manual Block Mode: OFF'}</span>
          </button>

          <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
            Blocked: {manualCount} manual • {blockedByRainCount} by rainfall
          </div>
        </div>
      </div>

      {/* Selected Location Live Rainfall & Threshold Panel */}
      {activeZone && (
        <div className="bg-white/95 rounded-2xl p-4 shadow-sm border border-sky-200 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-4 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 flex items-center">
                <MapPin className="w-3.5 h-3.5 mr-1 text-sky-600" />
                Selected Map Location
              </span>
              <button
                onClick={() => loadZoneWeather(activeZone)}
                disabled={fetchingWeather}
                className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 text-sky-700 hover:bg-sky-50"
                title="Refresh live rainfall"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${fetchingWeather ? 'animate-spin' : ''}`} />
              </button>
            </div>
            <div className="text-[11px] font-mono text-slate-600">
              {selectedLoc.lat.toFixed(4)}° N, {selectedLoc.lon.toFixed(4)}° E
            </div>
            {currentWeather && (
              <div className="flex items-center space-x-3 text-[11px] text-slate-600 pt-1">
                <span className="flex items-center"><Thermometer className="w-3 h-3 mr-1 text-rose-500" />{currentWeather.temperature_c}°C</span>
                <span className="flex items-center"><Droplets className="w-3 h-3 mr-1 text-sky-500" />{currentWeather.humidity_pct}%</span>
                <span className="flex items-center"><Wind className="w-3 h-3 mr-1 text-teal-500" />{currentWeather.wind_kmh} km/h</span>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 grid grid-cols-3 gap-2 text-xs">
            <div className="bg-sky-50/80 p-2.5 rounded-xl border border-sky-100">
              <div className="text-[10px] text-slate-500 flex items-center">
                <CloudRain className="w-3 h-3 mr-1 text-sky-600" /> Live Rain
              </div>
              <div className="text-sm font-extrabold text-sky-700">
                {currentWeather ? `${currentWeather.rainfall_mm} mm` : '...'}
              </div>
            </div>
            <div className="bg-amber-50/80 p-2.5 rounded-xl border border-amber-100">
              <div className="text-[10px] text-slate-500 flex items-center">
                <ShieldAlert className="w-3 h-3 mr-1 text-amber-600" /> Threshold
              </div>
              <div className="text-sm font-extrabold text-amber-700">
                {activeZone.rainfall_threshold_mm} mm
              </div>
            </div>
            <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              <div className="text-[10px] text-slate-500">Status</div>
              <div
                className={`text-xs font-extrabold mt-0.5 ${
                  activeRainMm >= activeZone.rainfall_threshold_mm
                    ? 'text-rose-600'
                    : 'text-emerald-600'
                }`}
              >
                {activeRainMm >= activeZone.rainfall_threshold_mm ? 'EXCEEDED' : 'Normal'}
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 flex items-center space-x-2 text-xs bg-sky-50/60 p-3 rounded-xl border border-sky-100">
            <Sliders className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span className="text-[11px] font-semibold text-slate-700 whitespace-nowrap">
              Test Rain: <strong>{activeRainMm} mm</strong>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={activeRainMm}
              onChange={(e) => {
                const val = Number(e.target.value);
                dataStore.setSegmentRainfall(activeZone.id, val);
                setRainOverrides((prev) => ({ ...prev, [activeZone.id]: val }));
              }}
              className="w-full accent-sky-600 cursor-pointer"
            />
          </div>
        </div>
      )}

      {/* Map Layer Selector Bar */}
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
            <span>Road Network ({roads.length.toLocaleString()})</span>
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

      {/* Interactive Map */}
      <div className="bg-white rounded-2xl overflow-hidden shadow-lg border border-sky-100">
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

          <MapLocationClicker
            enabled={!manualBlockMode}
            onSelectLocation={handleSelectMapLocation}
          />

          <Marker position={[selectedLoc.lat, selectedLoc.lon]}>
            <Popup>
              <div className="text-xs font-bold">
                Live Rain: {currentWeather ? `${currentWeather.rainfall_mm} mm` : '...'}
                <br />
                Threshold: {activeZone?.rainfall_threshold_mm ?? 50} mm
              </div>
            </Popup>
          </Marker>

          <FastRoadCanvasLayer
            roads={roads}
            visible={showRoadNetwork}
            manualBlocked={manualBlocked}
            getRoadRainMm={getRoadRainMm}
            manualBlockMode={manualBlockMode}
            onToggleBlock={handleToggleRoadBlock}
          />

          <FastEmergencyCentersLayer
            facilities={hospitals}
            visible={showEmergencyCenters}
          />
        </MapContainer>
      </div>
    </div>
  );
};
