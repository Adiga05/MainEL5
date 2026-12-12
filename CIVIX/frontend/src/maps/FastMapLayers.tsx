import React, { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { CompactRoad, HospitalFacility } from '../services/dataStore';

interface FastRoadCanvasLayerProps {
  roads: CompactRoad[];
  visible: boolean;
  manualBlocked: Set<number>;
  getRoadRainMm: (road: CompactRoad) => number;
  manualBlockMode: boolean;
  onToggleBlock: (roadId: number) => void;
  dimmed?: boolean;
}

const sharedRenderer = L.canvas({ padding: 0.5 });

export const FastRoadCanvasLayer: React.FC<FastRoadCanvasLayerProps> = React.memo(
  ({
    roads,
    visible,
    manualBlocked,
    getRoadRainMm,
    manualBlockMode,
    onToggleBlock,
    dimmed = false,
  }) => {
    const map = useMap();
    const groupRef = useRef<L.LayerGroup | null>(null);
    const onToggleRef = useRef(onToggleBlock);
    const blockModeRef = useRef(manualBlockMode);

    onToggleRef.current = onToggleBlock;
    blockModeRef.current = manualBlockMode;

    useEffect(() => {
      if (!groupRef.current) {
        groupRef.current = L.layerGroup().addTo(map);
      }
      const group = groupRef.current;
      group.clearLayers();

      if (!visible || roads.length === 0) return;

      for (let i = 0; i < roads.length; i++) {
        const r = roads[i];
        const isMan = manualBlocked.has(r.id);
        const rain = getRoadRainMm(r);
        const isRain = !isMan && rain > 0.5 && rain >= r.th;
        const isBlocked = isMan || isRain;

        const color = isBlocked
          ? '#dc2626'
          : dimmed
          ? '#94a3b8'
          : r.t === 'motorway' || r.t === 'trunk' || r.t === 'primary'
          ? '#2563eb'
          : '#10b981';

        const weight = isBlocked
          ? 4
          : dimmed
          ? 1.2
          : r.t === 'primary' || r.t === 'trunk'
          ? 2.4
          : 1.4;

        const latlngs = r.c.map(([lon, lat]) => [lat, lon] as [number, number]);
        const line = L.polyline(latlngs, {
          renderer: sharedRenderer,
          color,
          weight,
          opacity: isBlocked ? 0.95 : dimmed ? 0.45 : 0.72,
        });

        line.on('click', (e: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e);
          if (blockModeRef.current) {
            onToggleRef.current(r.id);
            return;
          }

          let confidenceStr = '';
          let reasonStr = '';
          let riskScore = 0;
          const roadWeight =
            r.t === 'motorway' || r.t === 'trunk' || r.t === 'primary'
              ? 20
              : r.t === 'secondary' || r.t === 'tertiary'
              ? 12
              : 5;

          if (isMan) {
            riskScore = 100;
            confidenceStr = '100.0% (Authority Override)';
            reasonStr = 'Manually marked as blocked by Flood Control Authority.';
          } else if (isRain) {
            const excessRatio = Math.min(1, (rain - r.th) / Math.max(10, r.th * 0.5));
            riskScore = Math.min(100, Math.round(45 + 35 * excessRatio + roadWeight));
            const conf = Math.min(99.4, Math.max(52.0, 50 + 49 * (1 / (1 + Math.exp(-(rain - r.th) / 4.5)))));
            confidenceStr = `${conf.toFixed(1)}%`;
            if (r.th <= 32) {
              reasonStr = `Low-lying / flood-prone terrain & primary Raja Kaluva drain overflow risk; rainfall (${rain} mm) exceeds ${r.th} mm capacity.`;
            } else if (r.th <= 48) {
              reasonStr = `Stormwater drain saturation & backflow risk; rainfall (${rain} mm) exceeds ${r.th} mm threshold.`;
            } else {
              reasonStr = `Heavy rainfall (${rain} mm) exceeds road surface drainage capacity (${r.th} mm threshold).`;
            }
          } else {
            riskScore = Math.max(0, Math.round(35 * (rain / Math.max(1, r.th))));
            const passConf = Math.min(99.0, Math.max(55.0, 50 + 49 * (1 / (1 + Math.exp(-(r.th - rain) / 6.0)))));
            confidenceStr = `${passConf.toFixed(1)}% (Passable)`;
            reasonStr = `Current rainfall (${rain} mm) is below road flooding threshold (${r.th} mm).`;
          }

          const container = document.createElement('div');
          container.className = 'text-xs space-y-1.5 min-w-[230px] max-w-[270px]';
          container.innerHTML = `
            <div style="font-weight:800;color:#0f172a;font-size:13px;">${r.n}</div>
            <div style="color:#475569;">Type: <span style="text-transform:capitalize;">${r.t.replace('_', ' ')}</span> • Threshold: <b>${r.th} mm</b></div>
            <div style="font-weight:800;color:${isBlocked ? '#dc2626' : '#059669'};">
              ${isMan ? 'BLOCKED (Manual)' : isRain ? 'BLOCKED (AI Model)' : 'PASSABLE'}
            </div>
            <div style="background:${isBlocked ? '#fef2f2' : '#f0fdf4'};border:1px solid ${isBlocked ? '#fecaca' : '#bbf7d0'};border-radius:8px;padding:6px 8px;color:#1e293b;">
              <div><b>Risk Score:</b> ${riskScore} / 100</div>
              <div><b>Model Confidence:</b> ${confidenceStr}</div>
              <div style="margin-top:3px;"><b>Reason:</b> ${reasonStr}</div>
            </div>
          `;
          if (blockModeRef.current) {
            const btn = document.createElement('button');
            btn.textContent = isMan ? 'Unblock Road' : 'Mark Road as Blocked';
            btn.style.cssText = `width:100%;margin-top:6px;padding:6px 8px;border-radius:8px;border:none;color:white;font-weight:700;font-size:11px;cursor:pointer;background:${
              isMan ? '#059669' : '#dc2626'
            };`;
            btn.onclick = () => {
              onToggleRef.current(r.id);
              map.closePopup();
            };
            container.appendChild(btn);
          }

          L.popup().setLatLng(e.latlng).setContent(container).openOn(map);
        });

        group.addLayer(line);
      }
    }, [map, roads, visible, manualBlocked, getRoadRainMm, dimmed]);

    useEffect(() => {
      return () => {
        if (groupRef.current) {
          groupRef.current.clearLayers();
          groupRef.current.remove();
          groupRef.current = null;
        }
      };
    }, []);

    return null;
  }
);

interface FastEmergencyCentersLayerProps {
  facilities: HospitalFacility[];
  visible: boolean;
  onSelectDestination?: (f: HospitalFacility) => void;
}

export const FastEmergencyCentersLayer: React.FC<FastEmergencyCentersLayerProps> = React.memo(
  ({ facilities, visible, onSelectDestination }) => {
    const map = useMap();
    const groupRef = useRef<L.LayerGroup | null>(null);
    const onSelectRef = useRef(onSelectDestination);
    onSelectRef.current = onSelectDestination;

    useEffect(() => {
      if (!groupRef.current) {
        groupRef.current = L.layerGroup().addTo(map);
      }
      const group = groupRef.current;
      group.clearLayers();

      if (!visible || facilities.length === 0) return;

      for (let i = 0; i < facilities.length; i++) {
        const f = facilities[i];
        const cat = (f.category || 'hospital').toLowerCase();
        const color =
          cat === 'fire_station'
            ? '#f59e0b'
            : cat === 'clinic'
            ? '#0ea5e9'
            : '#ec4899';

        const marker = L.circleMarker([f.lat, f.lon], {
          renderer: sharedRenderer,
          radius: cat === 'fire_station' ? 6 : 4.5,
          color: '#ffffff',
          weight: 1.2,
          fillColor: color,
          fillOpacity: 0.9,
        });

        marker.on('click', (e: L.LeafletMouseEvent) => {
          L.DomEvent.stopPropagation(e);
          const container = document.createElement('div');
          container.className = 'text-xs space-y-1 min-w-[170px]';
          container.innerHTML = `
            <div style="font-weight:700;color:#0f172a;">${f.name}</div>
            <div style="color:#475569;text-transform:capitalize;">Type: <b>${cat.replace('_', ' ')}</b></div>
          `;
          if (onSelectRef.current) {
            const btn = document.createElement('button');
            btn.textContent = 'Set as Destination';
            btn.style.cssText =
              'width:100%;margin-top:6px;padding:5px 8px;border-radius:8px;border:none;color:white;font-weight:700;font-size:11px;cursor:pointer;background:#0284c7;';
            btn.onclick = () => {
              onSelectRef.current?.(f);
              map.closePopup();
            };
            container.appendChild(btn);
          }
          L.popup().setLatLng(e.latlng).setContent(container).openOn(map);
        });

        group.addLayer(marker);
      }
    }, [map, facilities, visible]);

    useEffect(() => {
      return () => {
        if (groupRef.current) {
          groupRef.current.clearLayers();
          groupRef.current.remove();
          groupRef.current = null;
        }
      };
    }, []);

    return null;
  }
);
