import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  CompactRoad,
  dataStore,
  filterMajorEmergencyCenters,
  HospitalFacility,
  SubsegmentData,
} from '../../services/dataStore';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import {
  Sliders,
  Clock,
  Lock,
  Unlock,
  Layers,
  AlertTriangle,
  Wrench,
  Trash2,
} from 'lucide-react';

const CityMap3D = lazy(() =>
  import('../../maps/CityMap3D').then((m) => ({ default: m.CityMap3D }))
);

interface PriorityRoadItem {
  road: CompactRoad;
  priority: 'CRITICAL' | 'HIGH';
  riskScore: number;
  confidence: string;
  reason: string;
  action: string;
  isManual: boolean;
}

export const TestingRoadBlocks: React.FC = () => {
  const [subsegments, setSubsegments] = useState<SubsegmentData[]>([]);
  const [roads, setRoads] = useState<CompactRoad[]>([]);
  const [hospitals, setHospitals] = useState<HospitalFacility[]>([]);
  const [flyTo, setFlyTo] = useState<{ center: [number, number]; zoom?: number } | null>(null);
  const [testRainMm, setTestRainMm] = useState<number>(35);
  const [rainDurationHr, setRainDurationHr] = useState<number>(1);
  const [manualBlocked, setManualBlocked] = useState<Set<number>>(new Set());
  const [manualBlockMode, setManualBlockMode] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  const [showRoadNetwork, setShowRoadNetwork] = useState<boolean>(true);
  const [showEmergencyCenters, setShowEmergencyCenters] = useState<boolean>(false);

  const majorHospitalsCount = useMemo(
    () => filterMajorEmergencyCenters(hospitals).length,
    [hospitals]
  );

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
      setLoading(false);
    }
    init();

    return dataStore.subscribeSync(() => {
      setManualBlocked(dataStore.getManualBlockedRoadIds());
    });
  }, []);

  const handleToggleRoadBlock = useCallback((roadId: number) => {
    const updated = dataStore.toggleManualBlockedRoad(roadId);
    setManualBlocked(new Set(updated));
  }, []);

  const handleClearManualBlocks = () => {
    const empty = new Set<number>();
    dataStore.setManualBlockedRoadIds(empty);
    setManualBlocked(empty);
  };

  const effectiveRainMm = useMemo(() => {
    if (testRainMm <= 0) return 0;
    return Number((testRainMm * Math.pow(Math.max(0.25, rainDurationHr), 0.35)).toFixed(1));
  }, [testRainMm, rainDurationHr]);

  const { blockedByRainCount, manualCount, priorityList } = useMemo(() => {
    let rainCnt = 0;
    let manCnt = 0;
    const candidates: PriorityRoadItem[] = [];

    const roadWeight = (t: string) =>
      t === 'motorway' || t === 'trunk' || t === 'primary'
        ? 20
        : t === 'secondary' || t === 'tertiary'
        ? 12
        : 5;

    for (const r of roads) {
      const isMan = manualBlocked.has(r.id);
      const isRain = !isMan && effectiveRainMm > 0.5 && effectiveRainMm >= r.th;
      const pumpStationNo = `PS-${String(((r.s - 1) % 27) + 1).padStart(2, '0')}`;

      if (isMan) {
        manCnt++;
        candidates.push({
          road: r,
          priority: 'CRITICAL',
          riskScore: 100,
          confidence: '100.0%',
          reason: 'Manually marked as blocked by Flood Control Authority.',
          action: `Alert Pumping Station #${pumpStationNo}; enforce road barricade, deploy traffic diversion & field inspection team.`,
          isManual: true,
        });
      } else if (isRain) {
        rainCnt++;
        const excessRatio = Math.min(1, (effectiveRainMm - r.th) / Math.max(10, r.th * 0.5));
        const riskScore = Math.min(100, Math.round(45 + 35 * excessRatio + roadWeight(r.t)));

        if (riskScore >= 65) {
          const conf = Math.min(
            99.4,
            Math.max(52.0, 50 + 49 * (1 / (1 + Math.exp(-(effectiveRainMm - r.th) / 4.5))))
          );
          const priority: 'CRITICAL' | 'HIGH' = riskScore >= 80 ? 'CRITICAL' : 'HIGH';
          const reason =
            r.th <= 32
              ? `Low-lying terrain & primary drain overflow risk (${effectiveRainMm} mm ≥ ${r.th} mm).`
              : `Stormwater drain saturation (${effectiveRainMm} mm ≥ ${r.th} mm threshold).`;
          const action =
            priority === 'CRITICAL'
              ? `Activate Pumping Station #${pumpStationNo} dewatering pumps, barricade carriageway & divert arterial traffic.`
              : `Dispatch Pumping Station #${pumpStationNo} crew to clear stormwater drain inlets & post waterlogging warning.`;

          candidates.push({
            road: r,
            priority,
            riskScore,
            confidence: `${conf.toFixed(1)}%`,
            reason,
            action,
            isManual: false,
          });
        }
      }
    }

    candidates.sort((a, b) => b.riskScore - a.riskScore);
    return {
      blockedByRainCount: rainCnt,
      manualCount: manCnt,
      priorityList: candidates.slice(0, 15),
    };
  }, [roads, manualBlocked, effectiveRainMm]);

  const focusOnRoad = (r: CompactRoad) => {
    if (r.c.length > 0) {
      const mid = r.c[Math.floor(r.c.length / 2)];
      setFlyTo({ center: [mid[0], mid[1]], zoom: 16 });
    }
  };

  if (loading) {
    return <LoadingSpinner message="Loading Road Block Stress-Testing Sandbox..." />;
  }

  const rainColorClass =
    effectiveRainMm > 30
      ? 'text-[#DC2626]'
      : effectiveRainMm >= 10
      ? 'text-[#D97706]'
      : 'text-[#0F766E]';
  const rainDotColor =
    effectiveRainMm > 30
      ? 'bg-[#EF4444]'
      : effectiveRainMm >= 10
      ? 'bg-[#F59E0B]'
      : 'bg-[#14B8A6]';

  return (
    <div className="space-y-4 animate-screen-enter">
      {/* Full-Screen 3D Map with Corner-Anchored Frosted Glass Cards */}
      <div className="relative rounded-[24px] overflow-hidden shadow-[0_18px_48px_rgba(11,95,255,0.16)] border border-white/70 bg-sky-100">
        <Suspense
          fallback={
            <div className="h-[calc(100vh-9.5rem)] min-h-[620px] w-full bg-sky-100 animate-pulse" />
          }
        >
          <CityMap3D
            heightClassName="h-[calc(100vh-9.5rem)] min-h-[620px]"
            interactive={true}
            pitch={62}
            bearing={-18}
            center={[77.5946, 12.9716]}
            zoom={14.3}
            flyTo={flyTo}
            roads={roads}
            subsegments={subsegments}
            hospitals={hospitals}
            showRoadNetwork={showRoadNetwork}
            showEmergencyCenters={showEmergencyCenters}
            manualBlocked={manualBlocked}
            manualBlockMode={manualBlockMode}
            uniformRainMm={effectiveRainMm}
            rainVisualMm={testRainMm}
            onToggleBlock={handleToggleRoadBlock}
          />
        </Suspense>

        {/* TOP-LEFT: Rainfall Stress-Test Glass Card */}
        <div className="lg:absolute lg:top-4 lg:left-4 z-20 p-3 lg:p-0 pointer-events-none">
          <div className="pointer-events-auto glass-panel glass-card-hover p-4 w-full lg:w-[295px] space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${rainDotColor} ${
                    testRainMm > 0.5 ? 'animate-pulse' : ''
                  }`}
                />
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B2A4A]">
                  Rainfall Stress Test
                </span>
              </div>
              <span className={`text-sm font-extrabold ${rainColorClass}`}>
                {effectiveRainMm} mm eff.
              </span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#0B2A4A] flex items-center space-x-1">
                  <Sliders className="w-3.5 h-3.5 text-[#0B5FFF]" />
                  <span>Test Rain</span>
                </span>
                <div className="flex items-center space-x-1">
                  <input
                    type="number"
                    min={0}
                    max={300}
                    step={1}
                    value={testRainMm}
                    onChange={(e) =>
                      setTestRainMm(Math.max(0, Math.min(300, Number(e.target.value) || 0)))
                    }
                    className="w-16 px-2 py-1 rounded-xl border border-white/80 bg-white/80 text-[#0B2A4A] font-extrabold text-xs text-center"
                  />
                  <span className="text-[11px] font-bold text-slate-600">mm</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.min(100, testRainMm)}
                onChange={(e) => setTestRainMm(Number(e.target.value))}
                className="w-full accent-[#0B5FFF] cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-white/70">
              <span className="font-bold text-[#0B2A4A] flex items-center space-x-1">
                <Clock className="w-3.5 h-3.5 text-[#0B5FFF]" />
                <span>Duration</span>
              </span>
              <div className="flex items-center space-x-1">
                <input
                  type="number"
                  min={0.5}
                  max={24}
                  step={0.5}
                  value={rainDurationHr}
                  onChange={(e) =>
                    setRainDurationHr(Math.max(0.25, Math.min(24, Number(e.target.value) || 1)))
                  }
                  className="w-16 px-2 py-1 rounded-xl border border-white/80 bg-white/80 text-[#0B2A4A] font-extrabold text-xs text-center"
                />
                <span className="text-[11px] font-bold text-slate-600">hrs</span>
              </div>
            </div>
          </div>
        </div>

        {/* TOP-RIGHT: Blocked-Roads Pill */}
        <div className="lg:absolute lg:top-4 lg:right-4 z-20 px-3 pb-3 lg:p-0 pointer-events-none">
          <div className="pointer-events-auto glass-pill-danger glass-card-hover px-4 py-2.5 text-xs font-extrabold flex items-center justify-center space-x-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444] animate-pulse" />
            <span>
              Blocked: {manualCount} manual • {blockedByRainCount.toLocaleString()} by test rain
            </span>
          </div>
        </div>

        {/* BOTTOM-LEFT: Legend + Layer & Block Toggles */}
        <div className="lg:absolute lg:bottom-4 lg:left-4 z-20 px-3 pb-3 lg:p-0 flex flex-col gap-2.5 pointer-events-none">
          <div className="pointer-events-auto glass-panel glass-card-hover p-3.5 w-full lg:w-[240px] space-y-2 text-xs">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B2A4A]">
              Risk Levels
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5 text-[11px] font-bold text-[#0B2A4A]">
              <div className="flex items-center space-x-2">
                <span className="w-4 h-1.5 rounded-full bg-[#14B8A6]" />
                <span>Clear / Safe</span>
              </div>
              <div className="flex items-center space-x-2">
                <span className="w-4 h-1.5 rounded-full bg-[#F59E0B]" />
                <span>At Risk (Moderate)</span>
              </div>
              <div className="flex items-center space-x-2">
                <span className="w-4 h-1.5 rounded-full bg-[#EF4444]" />
                <span>Flooded / Blocked</span>
              </div>
            </div>
          </div>

          <div className="pointer-events-auto glass-panel glass-card-hover p-3 flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setManualBlockMode((v) => !v)}
              className={`px-3 py-1.5 rounded-xl font-bold flex items-center space-x-1.5 transition-all cursor-pointer ${
                manualBlockMode
                  ? 'bg-[#EF4444] text-white shadow-md'
                  : 'bg-white/80 text-[#0B2A4A] hover:bg-white border border-white/80'
              }`}
            >
              {manualBlockMode ? (
                <Lock className="w-3.5 h-3.5" />
              ) : (
                <Unlock className="w-3.5 h-3.5" />
              )}
              <span>{manualBlockMode ? 'Manual Block: ON' : 'Manual Block: OFF'}</span>
            </button>

            {manualCount > 0 && (
              <button
                type="button"
                onClick={handleClearManualBlocks}
                className="px-2.5 py-1.5 rounded-xl bg-white/85 hover:bg-red-50 text-red-600 font-bold flex items-center space-x-1 border border-red-200 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear ({manualCount})</span>
              </button>
            )}

            <label className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl bg-white/80 border border-white/80 cursor-pointer font-bold text-[#0B2A4A]">
              <input
                type="checkbox"
                checked={showRoadNetwork}
                onChange={(e) => setShowRoadNetwork(e.target.checked)}
                className="accent-[#0B5FFF]"
              />
              <Layers className="w-3.5 h-3.5 text-[#0B5FFF]" />
              <span>Roads</span>
            </label>

            <label className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl bg-white/80 border border-white/80 cursor-pointer font-bold text-[#0B2A4A]">
              <input
                type="checkbox"
                checked={showEmergencyCenters}
                onChange={(e) => setShowEmergencyCenters(e.target.checked)}
                className="accent-[#7C3AED]"
              />
              <span>Hospitals ({majorHospitalsCount.toLocaleString()})</span>
            </label>
          </div>
        </div>
      </div>

      {/* Quick Action Priority List */}
      {priorityList.length > 0 && (
        <div className="glass-panel p-5 space-y-4 border border-red-200/80">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/60">
            <div>
              <h3 className="text-sm font-extrabold text-[#0B2A4A] flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 text-[#EF4444]" />
                <span>Simulated High-Risk Blocked Roads</span>
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Showing {priorityList.length} highest-risk roads at {effectiveRainMm} mm effective
                rainfall. Click any card to fly to that road.
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-red-100 text-red-700 text-xs font-extrabold">
              {priorityList.length} High-Risk
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {priorityList.map((item, idx) => (
              <button
                type="button"
                key={item.road.id}
                onClick={() => focusOnRoad(item.road)}
                className="glass-card-hover text-left p-3.5 rounded-2xl border border-red-200/80 bg-white/75 cursor-pointer transition-all space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-[#0B2A4A] truncate">
                    {idx + 1}. {item.road.n}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                      item.priority === 'CRITICAL'
                        ? 'bg-[#EF4444] text-white'
                        : 'bg-[#F59E0B] text-white'
                    }`}
                  >
                    {item.priority}
                  </span>
                </div>

                <div className="text-[11px] text-slate-700 flex items-center justify-between">
                  <span>
                    <strong>Risk Score:</strong>{' '}
                    <span className="text-red-600 font-extrabold">{item.riskScore}/100</span>
                  </span>
                  <span>
                    <strong>Confidence:</strong> {item.confidence}
                  </span>
                </div>

                <div className="text-[11px] text-slate-700">
                  <strong>Reason:</strong> {item.reason}
                </div>

                <div className="p-2.5 rounded-xl bg-amber-50/90 border border-amber-200 text-[11px] text-amber-950 flex items-start space-x-1.5">
                  <Wrench className="w-3.5 h-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                  <span>
                    <strong>Action:</strong> {item.action}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
