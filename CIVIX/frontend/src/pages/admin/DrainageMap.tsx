import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { CompactRoad, dataStore, SubsegmentData } from '../../services/dataStore';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import { Droplets, Layers, AlertTriangle, Gauge } from 'lucide-react';

const CityMap3D = lazy(() =>
  import('../../maps/CityMap3D').then((m) => ({ default: m.CityMap3D }))
);

export const DrainageMap: React.FC = () => {
  const [subsegments, setSubsegments] = useState<SubsegmentData[]>([]);
  const [roads, setRoads] = useState<CompactRoad[]>([]);
  const [selectedLoc, setSelectedLoc] = useState<{ lat: number; lon: number }>({
    lat: 12.9716,
    lon: 77.5946,
  });
  const [showRoadsOverlay, setShowRoadsOverlay] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    async function init() {
      const [subs, rds] = await Promise.all([
        dataStore.getSubsegments(),
        dataStore.getRoads(),
      ]);
      setSubsegments(subs);
      setRoads(rds);
      setLoading(false);
    }
    init();
  }, []);

  const activeZone = useMemo(
    () => dataStore.findSubsegmentAt(subsegments, selectedLoc.lat, selectedLoc.lon),
    [subsegments, selectedLoc]
  );

  const stats = useMemo(() => {
    const totalDrains = subsegments.reduce((acc, s) => acc + s.drain_count, 0);
    const totalHotspots = subsegments.reduce((acc, s) => acc + s.hotspot_count, 0);
    const lowCapZones = subsegments.filter((s) => s.drainage_capacity_index < 0.42).length;
    return { totalDrains, totalHotspots, lowCapZones };
  }, [subsegments]);

  if (loading) {
    return <LoadingSpinner message="Loading Bengaluru Drainage & Elevation Map..." />;
  }

  const capLabel = activeZone
    ? activeZone.drainage_capacity_index >= 0.62
      ? { text: 'High Capacity', cls: 'bg-teal-100 text-teal-800' }
      : activeZone.drainage_capacity_index >= 0.42
      ? { text: 'Moderate Capacity', cls: 'bg-amber-100 text-amber-800' }
      : { text: 'Low-Lying Bottleneck', cls: 'bg-red-100 text-red-700' }
    : null;

  return (
    <div className="space-y-4 animate-screen-enter">
      <div className="relative rounded-[24px] overflow-hidden shadow-[0_18px_48px_rgba(11,95,255,0.16)] border border-white/70 bg-sky-100">
        <Suspense
          fallback={
            <div className="h-[calc(100vh-9.5rem)] min-h-[620px] w-full bg-sky-100 animate-pulse" />
          }
        >
          <CityMap3D
            heightClassName="h-[calc(100vh-9.5rem)] min-h-[620px]"
            interactive={true}
            pitch={58}
            bearing={-14}
            center={[77.5946, 12.9716]}
            zoom={12.6}
            roads={roads}
            subsegments={subsegments}
            showRoadNetwork={showRoadsOverlay}
            showDrainage={true}
            dimRoads={true}
            selectedPin={{ lat: selectedLoc.lat, lon: selectedLoc.lon }}
            onMapClick={(lat, lon) => setSelectedLoc({ lat, lon })}
          />
        </Suspense>

        {/* TOP-LEFT: Drainage Overview Card */}
        <div className="lg:absolute lg:top-4 lg:left-4 z-20 p-3 lg:p-0 pointer-events-none">
          <div className="pointer-events-auto glass-panel glass-card-hover p-4 w-full lg:w-[290px] space-y-3 text-xs">
            <div className="flex items-center space-x-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#14B8A6] to-[#0B5FFF] flex items-center justify-center text-white shadow-md">
                <Droplets className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#0B2A4A]">
                  Stormwater Drainage
                </h2>
                <p className="text-[11px] text-slate-600">
                  Click any zone to inspect capacity
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-white/70 p-2 rounded-xl border border-white/80">
                <div className="text-[10px] font-bold text-slate-600">Drains</div>
                <div className="text-sm font-extrabold text-[#0B5FFF]">
                  {stats.totalDrains.toLocaleString()}
                </div>
              </div>
              <div className="bg-white/70 p-2 rounded-xl border border-white/80">
                <div className="text-[10px] font-bold text-slate-600">Hotspots</div>
                <div className="text-sm font-extrabold text-[#D97706]">
                  {stats.totalHotspots}
                </div>
              </div>
              <div className="bg-white/70 p-2 rounded-xl border border-white/80">
                <div className="text-[10px] font-bold text-slate-600">Bottlenecks</div>
                <div className="text-sm font-extrabold text-[#DC2626]">
                  {stats.lowCapZones}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* TOP-RIGHT: Selected Zone Inspector */}
        {activeZone && (
          <div className="lg:absolute lg:top-4 lg:right-4 z-20 px-3 pb-3 lg:p-0 pointer-events-none">
            <div className="pointer-events-auto glass-panel glass-card-hover p-4 w-full lg:w-[270px] space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-[#0B2A4A] flex items-center space-x-1">
                  <Gauge className="w-3.5 h-3.5 text-[#0B5FFF]" />
                  <span>Selected Zone</span>
                </span>
                {capLabel && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${capLabel.cls}`}
                  >
                    {capLabel.text}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="bg-white/75 p-2 rounded-xl border border-white/80">
                  <div className="text-slate-600 font-semibold">Drain Channels</div>
                  <div className="font-extrabold text-[#0B2A4A]">{activeZone.drain_count}</div>
                </div>
                <div className="bg-white/75 p-2 rounded-xl border border-white/80">
                  <div className="text-slate-600 font-semibold flex items-center space-x-1">
                    <AlertTriangle className="w-3 h-3 text-[#F59E0B]" />
                    <span>Hotspots</span>
                  </div>
                  <div className="font-extrabold text-[#0B2A4A]">{activeZone.hotspot_count}</div>
                </div>
                <div className="bg-white/75 p-2 rounded-xl border border-white/80">
                  <div className="text-slate-600 font-semibold">Capacity Index</div>
                  <div className="font-extrabold text-[#0B5FFF]">
                    {(activeZone.drainage_capacity_index * 100).toFixed(0)}%
                  </div>
                </div>
                <div className="bg-white/75 p-2 rounded-xl border border-white/80">
                  <div className="text-slate-600 font-semibold">Elevation Index</div>
                  <div className="font-extrabold text-[#14B8A6]">
                    {(activeZone.elevation_index * 100).toFixed(0)}%
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* BOTTOM-LEFT: Legend & Road Overlay Toggle */}
        <div className="lg:absolute lg:bottom-4 lg:left-4 z-20 px-3 pb-3 lg:p-0 flex flex-col gap-2 pointer-events-none">
          <div className="pointer-events-auto glass-panel glass-card-hover p-3.5 space-y-1.5 text-[11px] font-bold text-[#0B2A4A]">
            <div className="uppercase tracking-wider mb-1">Drainage Capacity</div>
            <div className="flex items-center space-x-2">
              <span className="w-3.5 h-3.5 rounded-sm bg-[#14B8A6]" />
              <span>High Capacity (≥ 0.62)</span>
            </div>
            <div className="flex items-center space-x-2">
              <span className="w-3.5 h-3.5 rounded-sm bg-[#F59E0B]" />
              <span>Moderate (0.42 – 0.62)</span>
            </div>
            <div className="flex items-center space-x-2">
              <span className="w-3.5 h-3.5 rounded-sm bg-[#EF4444]" />
              <span>Low-Lying Bottleneck (&lt; 0.42)</span>
            </div>
          </div>

          <label className="pointer-events-auto glass-panel glass-card-hover flex items-center space-x-2 px-3.5 py-2 cursor-pointer text-xs font-bold text-[#0B2A4A] w-fit">
            <input
              type="checkbox"
              checked={showRoadsOverlay}
              onChange={(e) => setShowRoadsOverlay(e.target.checked)}
              className="accent-[#0B5FFF]"
            />
            <Layers className="w-3.5 h-3.5 text-[#0B5FFF]" />
            <span>Overlay Accurate Roads</span>
          </label>
        </div>
      </div>
    </div>
  );
};
