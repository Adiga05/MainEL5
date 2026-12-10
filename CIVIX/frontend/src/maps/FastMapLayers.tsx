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
        const isRain = rain > 0 && rain >= r.th;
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
          const container = document.createElement('div');
          container.className = 'text-xs space-y-1.5 min-w-[180px]';
          container.innerHTML = `
            <div style="font-weight:700;color:#0f172a;">${r.n}</div>
            <div style="color:#475569;">Flooding Threshold: <b>${r.th} mm</b></div>
            <div style="font-weight:700;color:${isBlocked ? '#dc2626' : '#059669'};">
              ${isMan ? 'MANUALLY BLOCKED' : isRain ? `BLOCKED (${rain}mm ≥ ${r.th}mm)` : 'PASSABLE'}
            </div>
          `;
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
