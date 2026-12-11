import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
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
  AlertTriangle,
  Wrench,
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

interface PriorityRoadItem {
  road: CompactRoad;
  priority: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  confidence: string;
  reason: string;
  action: string;
  isManual: boolean;
  score: number;
}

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

  const mapRef = useRef<L.Map | null>(null);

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

  const { blockedByRainCount, manualCount, priorityList } = useMemo(() => {
    let rainCnt = 0;
    let manCnt = 0;
    const candidates: PriorityRoadItem[] = [];

    const roadTypeWeight = (t: string) =>
      t === 'motorway' || t === 'trunk' || t === 'primary'
        ? 30
        : t === 'secondary' || t === 'tertiary'
        ? 18
        : 8;

    for (const r of roads) {
      const isMan = manualBlocked.has(r.id);
      const zRain = getRoadRainMm(r);
      const isRain = !isMan && zRain > 0 && zRain >= r.th;

      if (isMan) {
        manCnt++;
        candidates.push({
          road: r,
          priority: 'CRITICAL',
          confidence: '100.0%',
          reason: 'Manually marked as blocked by Flood Control Authority.',
          action: 'Enforce road barricade, deploy traffic diversion & field inspection team.',
          isManual: true,
          score: 1000 + roadTypeWeight(r.t),
        });
      } else if (isRain) {
        rainCnt++;
        const excess = zRain - r.th;
        const conf = Math.min(99.4, Math.max(52.0, 50 + 49 * (1 / (1 + Math.exp(-excess / 4.5)))));
        const isArterial = r.t === 'motorway' || r.t === 'trunk' || r.t === 'primary';
        const priority: 'CRITICAL' | 'HIGH' | 'MEDIUM' =
          isArterial || excess >= 15 ? 'CRITICAL' : excess >= 5 ? 'HIGH' : 'MEDIUM';
        const reason =
          r.th <= 32
            ? `Low-lying terrain & primary drain overflow risk (${zRain} mm ≥ ${r.th} mm).`
            : `Stormwater drain saturation (${zRain} mm ≥ ${r.th} mm threshold).`;
        const action =
          priority === 'CRITICAL'
            ? 'Deploy dewatering pumps, barricade carriageway & divert arterial traffic.'
            : priority === 'HIGH'
            ? 'Clear stormwater drain inlets, post waterlogging warning & reroute traffic.'
            : 'Inspect roadside drainage grates & monitor water accumulation.';

        candidates.push({
          road: r,
          priority,
          confidence: `${conf.toFixed(1)}%`,
          reason,
          action,
          isManual: false,
          score: excess * 3 + roadTypeWeight(r.t),
        });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    return {
      blockedByRainCount: rainCnt,
      manualCount: manCnt,
      priorityList: candidates.slice(0, 15),
    };
  }, [roads, manualBlocked, getRoadRainMm]);

  const focusOnRoad = (r: CompactRoad) => {
    if (mapRef.current && r.c.length > 0) {
      const mid = r.c[Math.floor(r.c.length / 2)];
      mapRef.current.setView([mid[1], mid[0]], 16, { animate: true });
    }
  };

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
            Click anywhere on the map for live rainfall &amp; threshold, or click any red road to view blockage reason &amp; model confidence.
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

      {/* Map + Quick Action Priority List */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white rounded-2xl overflow-hidden shadow-lg border border-sky-100">
          <MapContainer
            center={[12.971, 77.594]}
            zoom={11}
            preferCanvas={true}
            ref={mapRef}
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

        {/* Priority List of Roads Needing Quick Action */}
        <div className="lg:col-span-4 bg-white/95 rounded-2xl p-4 shadow-lg border border-rose-100 flex flex-col h-[580px]">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 flex items-center space-x-1.5">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span>Quick Action Priority List</span>
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold">
              Top {priorityList.length}
            </span>
          </div>

          {priorityList.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-4 text-xs text-slate-500">
              <ShieldAlert className="w-8 h-8 text-emerald-500 mb-2" />
              <p className="font-semibold text-slate-700">No roads currently require urgent action.</p>
              <p className="mt-1">
                When rainfall exceeds a road&apos;s threshold or a road is manually blocked, priority actions appear here.
              </p>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto space-y-2.5 pt-3 pr-1 text-xs">
              {priorityList.map((item, idx) => (
                <div
                  key={item.road.id}
                  onClick={() => focusOnRoad(item.road)}
                  className="p-3 rounded-xl border border-rose-200 bg-rose-50/40 hover:bg-rose-50 cursor-pointer transition-colors space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 truncate">
                      {idx + 1}. {item.road.n}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                        item.priority === 'CRITICAL'
                          ? 'bg-rose-600 text-white'
                          : item.priority === 'HIGH'
                          ? 'bg-amber-500 text-white'
                          : 'bg-sky-600 text-white'
                      }`}
                    >
                      {item.priority}
                    </span>
                  </div>

                  <div className="text-[11px] text-slate-600">
                    <strong>Confidence:</strong> {item.confidence} • <strong>Threshold:</strong> {item.road.th} mm
                  </div>
                  <div className="text-[11px] text-slate-700">
                    <strong>Reason:</strong> {item.reason}
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-amber-200 text-[11px] text-amber-900 flex items-start space-x-1.5">
                    <Wrench className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Required Action:</strong> {item.action}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
