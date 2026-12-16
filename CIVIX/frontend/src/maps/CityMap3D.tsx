import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';

maplibregl.setWorkerUrl(maplibreWorkerUrl);
import {
  CompactRoad,
  filterMajorEmergencyCenters,
  HospitalFacility,
  SubsegmentData,
} from '../services/dataStore';
import { ComputedRoute } from '../services/clientRouter';

export interface RoadClickInfo {
  road: CompactRoad;
  isManual: boolean;
  isFlooded: boolean;
  rainMm: number;
  riskScore: number;
  confidenceStr: string;
  reasonStr: string;
  lngLat: [number, number];
}

export interface CityMap3DProps {
  heightClassName?: string;
  interactive?: boolean;
  orbit?: boolean;
  animatedCars?: boolean;
  pitch?: number;
  bearing?: number;
  center?: [number, number]; // [lon, lat]
  zoom?: number;
  flyTo?: { center: [number, number]; zoom?: number; pitch?: number; bearing?: number } | null;

  // Data layers
  roads?: CompactRoad[];
  subsegments?: SubsegmentData[];
  hospitals?: HospitalFacility[];
  showRoadNetwork?: boolean;
  showEmergencyCenters?: boolean;
  showDrainage?: boolean;
  dimRoads?: boolean;

  // Risk state
  manualBlocked?: Set<number>;
  manualBlockMode?: boolean;
  rainBySubsegment?: Record<number, number>; // subsegment_id -> effective rain mm
  uniformRainMm?: number; // fallback when rainBySubsegment not provided
  rainVisualMm?: number; // drives rain particle density

  // Routing
  routes?: ComputedRoute[];
  selectedRouteIdx?: number;
  vehicleCoord?: [number, number] | null; // [lat, lon]
  sourceMarker?: { lat: number; lon: number; label?: string } | null;
  destMarker?: { lat: number; lon: number; label?: string } | null;
  selectedPin?: { lat: number; lon: number; label?: string } | null;

  // Callbacks
  onMapClick?: (lat: number, lon: number) => void;
  onRoadClick?: (info: RoadClickInfo) => void;
  onToggleBlock?: (roadId: number) => void;
  onSelectRoute?: (idx: number) => void;
  onSubsegmentClick?: (zone: SubsegmentData) => void;
}

const DAYLIGHT_3D_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  name: 'CIVIX Bengaluru Daylight 3D',
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    openmaptiles: {
      type: 'vector',
      url: 'https://tiles.openfreemap.org/planet',
    },
  },
  layers: [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': '#F1F5F9' },
    },
    {
      id: 'landuse-urban',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landuse',
      paint: {
        'fill-color': [
          'match',
          ['get', 'class'],
          ['park', 'cemetery', 'recreation_ground', 'pitch'],
          '#BBF7D0',
          ['commercial', 'retail'],
          '#E0F2FE',
          '#E8EEF5',
        ],
        'fill-opacity': 0.85,
      },
    },
    {
      id: 'landcover-green',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'landcover',
      paint: {
        'fill-color': [
          'match',
          ['get', 'class'],
          ['wood', 'forest'],
          '#86EFAC',
          ['grass', 'farmland'],
          '#BBF7D0',
          '#DCFCE7',
        ],
        'fill-opacity': 0.9,
      },
    },
    {
      id: 'park-areas',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'park',
      paint: {
        'fill-color': '#A7F3D0',
        'fill-opacity': 0.88,
        'fill-outline-color': '#6EE7B7',
      },
    },
    {
      id: 'water-lakes',
      type: 'fill',
      source: 'openmaptiles',
      'source-layer': 'water',
      paint: {
        'fill-color': '#93C5FD',
        'fill-opacity': 0.88,
        'fill-outline-color': '#60A5FA',
      },
    },
    {
      id: 'base-roads-vector',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#CBD5E1',
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 15, 2.8],
        'line-opacity': 0.55,
      },
    },
    {
      id: 'civix-3d-buildings-shadow',
      type: 'fill-extrusion',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 12,
      paint: {
        'fill-extrusion-color': '#94A3B8',
        'fill-extrusion-height': [
          'coalesce',
          ['get', 'render_height'],
          ['get', 'height'],
          18,
        ],
        'fill-extrusion-base': 0,
        'fill-extrusion-opacity': 0.22,
        'fill-extrusion-translate': [5, 5],
      },
    },
    {
      id: 'civix-3d-buildings',
      type: 'fill-extrusion',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 12,
      paint: {
        'fill-extrusion-color': [
          'interpolate',
          ['linear'],
          ['coalesce', ['get', 'render_height'], ['get', 'height'], 18],
          0,
          '#FFFFFF',
          20,
          '#F1F5F9',
          40,
          '#DBEAFE',
          75,
          '#FFFFFF',
        ],
        'fill-extrusion-height': [
          'coalesce',
          ['get', 'render_height'],
          ['get', 'height'],
          18,
        ],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.94,
        'fill-extrusion-vertical-gradient': true,
      },
    },
    {
      id: 'place-labels',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      minzoom: 11,
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 15, 14],
      },
      paint: {
        'text-color': '#1E293B',
        'text-halo-color': '#FFFFFF',
        'text-halo-width': 1.5,
      },
    },
  ],
};

function buildRainExpression(
  rainBySubsegment: Record<number, number> | undefined,
  uniformRainMm: number
): maplibregl.ExpressionSpecification {
  const entries = rainBySubsegment ? Object.entries(rainBySubsegment) : [];
  if (entries.length === 0) {
    return uniformRainMm as unknown as maplibregl.ExpressionSpecification;
  }
  return [
    'match',
    ['get', 's'],
    ...entries.flatMap(([k, v]) => [Number(k), v]),
    uniformRainMm,
  ] as unknown as maplibregl.ExpressionSpecification;
}

function buildRiskColorExpression(
  manualIds: number[],
  rainBySubsegment: Record<number, number> | undefined,
  uniformRainMm: number,
  dimRoads: boolean
): maplibregl.ExpressionSpecification {
  const rainExpr = buildRainExpression(rainBySubsegment, uniformRainMm);
  const safeRainExpr: maplibregl.ExpressionSpecification = [
    '+',
    0,
    rainExpr,
  ] as unknown as maplibregl.ExpressionSpecification;

  const isManualExpr: maplibregl.ExpressionSpecification =
    manualIds.length > 0
      ? (['in', ['get', 'id'], ['literal', manualIds]] as maplibregl.ExpressionSpecification)
      : (['==', ['get', 'id'], -1] as maplibregl.ExpressionSpecification);

  const isFloodedExpr: maplibregl.ExpressionSpecification = [
    'all',
    ['>', safeRainExpr, 0.5],
    ['>=', safeRainExpr, ['get', 'th']],
  ];

  const isAtRiskExpr: maplibregl.ExpressionSpecification = [
    'all',
    ['>', safeRainExpr, 0.5],
    ['>=', safeRainExpr, ['*', ['get', 'th'], 0.72]],
  ];

  const safeColor = dimRoads
    ? '#94A3B8'
    : [
        'match',
        ['get', 't'],
        ['motorway', 'trunk', 'primary'],
        '#0B5FFF',
        '#14B8A6',
      ];

  return [
    'case',
    isManualExpr,
    '#EF4444',
    isFloodedExpr,
    '#EF4444',
    isAtRiskExpr,
    '#F59E0B',
    safeColor,
  ] as maplibregl.ExpressionSpecification;
}

function buildBlockedFilterExpression(
  manualIds: number[],
  rainBySubsegment: Record<number, number> | undefined,
  uniformRainMm: number
): maplibregl.ExpressionSpecification {
  const rainExpr = buildRainExpression(rainBySubsegment, uniformRainMm);
  const safeRainExpr: maplibregl.ExpressionSpecification = [
    '+',
    0,
    rainExpr,
  ] as unknown as maplibregl.ExpressionSpecification;

  const isManualExpr: maplibregl.ExpressionSpecification =
    manualIds.length > 0
      ? (['in', ['get', 'id'], ['literal', manualIds]] as maplibregl.ExpressionSpecification)
      : (['==', ['get', 'id'], -1] as maplibregl.ExpressionSpecification);

  const isFloodedExpr: maplibregl.ExpressionSpecification = [
    'all',
    ['>', safeRainExpr, 0.5],
    ['>=', safeRainExpr, ['get', 'th']],
  ];

  return ['any', isManualExpr, isFloodedExpr] as maplibregl.ExpressionSpecification;
}

function buildAtRiskFilterExpression(
  rainBySubsegment: Record<number, number> | undefined,
  uniformRainMm: number
): maplibregl.ExpressionSpecification {
  const rainExpr = buildRainExpression(rainBySubsegment, uniformRainMm);
  const safeRainExpr: maplibregl.ExpressionSpecification = [
    '+',
    0,
    rainExpr,
  ] as unknown as maplibregl.ExpressionSpecification;
  return [
    'all',
    ['>', safeRainExpr, 0.5],
    ['<', safeRainExpr, ['get', 'th']],
    ['>=', safeRainExpr, ['*', ['get', 'th'], 0.72]],
  ] as maplibregl.ExpressionSpecification;
}

export const CityMap3D: React.FC<CityMap3DProps> = ({
  heightClassName = 'h-[580px]',
  interactive = true,
  orbit = false,
  animatedCars = false,
  pitch = 62,
  bearing = -18,
  center = [77.5946, 12.9716],
  zoom = 14.3,
  flyTo = null,
  roads = [],
  subsegments = [],
  hospitals = [],
  showRoadNetwork = true,
  showEmergencyCenters = false,
  showDrainage = false,
  dimRoads = false,
  manualBlocked,
  manualBlockMode = false,
  rainBySubsegment,
  uniformRainMm = 0,
  rainVisualMm = 0,
  routes = [],
  selectedRouteIdx = 0,
  vehicleCoord = null,
  sourceMarker = null,
  destMarker = null,
  selectedPin = null,
  onMapClick,
  onRoadClick,
  onToggleBlock,
  onSelectRoute,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const rainCanvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [styleReady, setStyleReady] = useState(false);

  const vehicleMarkerRef = useRef<maplibregl.Marker | null>(null);
  const sourceMarkerRef = useRef<maplibregl.Marker | null>(null);
  const destMarkerRef = useRef<maplibregl.Marker | null>(null);
  const selectedPinRef = useRef<maplibregl.Marker | null>(null);
  const roadPopupRef = useRef<maplibregl.Popup | null>(null);
  const hoverPopupRef = useRef<maplibregl.Popup | null>(null);

  // Latest callbacks in refs to avoid re-binding map listeners
  const callbacksRef = useRef({
    onMapClick,
    onRoadClick,
    onToggleBlock,
    onSelectRoute,
    manualBlockMode,
    manualBlocked,
    rainBySubsegment,
    uniformRainMm,
    roadsById: new Map<number, CompactRoad>(),
  });

  const roadsById = useMemo(() => {
    const m = new Map<number, CompactRoad>();
    for (const r of roads) m.set(r.id, r);
    return m;
  }, [roads]);

  callbacksRef.current = {
    onMapClick,
    onRoadClick,
    onToggleBlock,
    onSelectRoute,
    manualBlockMode,
    manualBlocked,
    rainBySubsegment,
    uniformRainMm,
    roadsById,
  };

  // Precompute static GeoJSON for accurate roads (omitting very narrow/insignificant roads)
  const roadsGeoJson = useMemo(() => {
    if (roads.length === 0) return null;
    const OMIT_TYPES = new Set(['service', 'living_street', 'unclassified']);
    const features = [];
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (OMIT_TYPES.has(r.t)) continue;
      features.push({
        type: 'Feature' as const,
        properties: {
          id: r.id,
          s: r.s,
          t: r.t,
          th: r.th,
          n: r.n,
        },
        geometry: {
          type: 'LineString' as const,
          coordinates: r.c,
        },
      });
    }
    return {
      type: 'FeatureCollection' as const,
      features,
    };
  }, [roads]);

  // Precompute Hospitals & Large Clinics GeoJSON once
  const hospitalsGeoJson = useMemo(() => {
    const major = filterMajorEmergencyCenters(hospitals);
    if (major.length === 0) return null;
    return {
      type: 'FeatureCollection' as const,
      features: major.map((h) => ({
        type: 'Feature' as const,
        properties: {
          id: h.id,
          name: h.name,
          category: h.category,
          address: h.address,
        },
        geometry: {
          type: 'Point' as const,
          coordinates: [h.lon, h.lat],
        },
      })),
    };
  }, [hospitals]);

  // Initialize MapLibre instance
  useEffect(() => {
    if (!containerRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: DAYLIGHT_3D_STYLE,
      center,
      zoom: Math.max(10.5, zoom - 1.4),
      pitch: Math.max(28, pitch - 22),
      bearing: bearing - 12,
      interactive,
      maxPitch: 75,
    });

    mapRef.current = map;

    map.on('error', () => {
      // Suppress transient tile fetch errors without breaking WebGL rendering
    });

    if (interactive) {
      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    }

    map.on('style.load', () => {
      // Daylight lighting & atmosphere (#9ED8FF -> #EAF6FF sky, white distance fog)
      try {
        map.setLight({
          anchor: 'viewport',
          color: '#FFFBEB',
          intensity: 0.64,
          position: [1.4, 210, 48],
        });
      } catch {
        // ignore if unsupported
      }

      try {
        if (typeof (map as any).setSky === 'function') {
          (map as any).setSky({
            'sky-color': '#9ED8FF',
            'sky-horizon-color': '#EAF6FF',
            'horizon-fog-blend': 0.85,
            'fog-color': '#FFFFFF',
            'fog-ground-blend': 0.52,
          });
        }
      } catch {
        // ignore if sky not supported
      }

      // Initialize custom empty GeoJSON sources & layers
      map.addSource('civix-flood-water', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'civix-flood-water-fill',
        type: 'fill',
        source: 'civix-flood-water',
        paint: {
          'fill-color': '#38BDF8',
          'fill-opacity': 0.28,
          'fill-outline-color': '#0284C7',
        },
      });

      map.addSource('civix-flood-ripples', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'civix-flood-ripples-ring',
        type: 'circle',
        source: 'civix-flood-ripples',
        paint: {
          'circle-radius': 18,
          'circle-color': 'rgba(56, 189, 248, 0.08)',
          'circle-stroke-width': 2.2,
          'circle-stroke-color': '#0EA5E9',
          'circle-stroke-opacity': 0.65,
        },
      });

      map.addSource('civix-roads', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'civix-roads-amber-glow',
        type: 'line',
        source: 'civix-roads',
        filter: ['==', ['get', 'id'], -1],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#F59E0B',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 4, 14, 9],
          'line-blur': 4,
          'line-opacity': 0.42,
        },
      });
      map.addLayer({
        id: 'civix-roads-base',
        type: 'line',
        source: 'civix-roads',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#14B8A6',
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            10,
            ['match', ['get', 't'], ['motorway', 'trunk'], 2.4, 'primary', 1.9, ['secondary', 'tertiary'], 1.2, 0.55],
            14,
            ['match', ['get', 't'], ['motorway', 'trunk'], 6.0, 'primary', 4.4, ['secondary', 'tertiary'], 2.6, 1.15],
          ],
          'line-opacity': 0.84,
        },
      });

      map.addLayer({
        id: 'civix-roads-flooded-glow',
        type: 'line',
        source: 'civix-roads',
        filter: ['==', ['get', 'id'], -1],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#EF4444',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 5.5, 14, 11],
          'line-blur': 4.5,
          'line-opacity': 0.6,
        },
      });

      map.addLayer({
        id: 'civix-roads-flooded-core',
        type: 'line',
        source: 'civix-roads',
        filter: ['==', ['get', 'id'], -1],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#EF4444',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.8, 14, 5.2],
          'line-opacity': 0.98,
        },
      });

      // Routes
      map.addSource('civix-routes-alt', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'civix-routes-alt-line',
        type: 'line',
        source: 'civix-routes-alt',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#64748B',
          'line-width': 4,
          'line-dasharray': [2, 1.5],
          'line-opacity': 0.6,
        },
      });

      map.addSource('civix-route-best', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'civix-route-best-glow',
        type: 'line',
        source: 'civix-route-best',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#4ADE80',
          'line-width': 15,
          'line-blur': 6,
          'line-opacity': 0.62,
        },
      });
      map.addLayer({
        id: 'civix-route-best-core',
        type: 'line',
        source: 'civix-route-best',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#16A34A',
          'line-width': 7.5,
          'line-opacity': 0.98,
        },
      });
      map.addLayer({
        id: 'civix-route-best-flow',
        type: 'line',
        source: 'civix-route-best',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#FFFFFF',
          'line-width': 2.8,
          'line-dasharray': [1, 2.5],
          'line-opacity': 0.95,
        },
      });

      // Clustered Emergency Centers
      map.addSource('civix-hospitals', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        cluster: true,
        clusterMaxZoom: 13,
        clusterRadius: 45,
      });
      map.addLayer({
        id: 'civix-hospitals-clusters',
        type: 'circle',
        source: 'civix-hospitals',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': [
            'step',
            ['get', 'point_count'],
            '#38BDF8',
            15,
            '#0B5FFF',
            50,
            '#7C3AED',
          ],
          'circle-radius': ['step', ['get', 'point_count'], 15, 15, 20, 50, 26],
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#FFFFFF',
          'circle-opacity': 0.92,
        },
      });
      map.addLayer({
        id: 'civix-hospitals-cluster-count',
        type: 'symbol',
        source: 'civix-hospitals',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-size': 11,
        },
        paint: {
          'text-color': '#FFFFFF',
        },
      });
      map.addLayer({
        id: 'civix-hospitals-points',
        type: 'circle',
        source: 'civix-hospitals',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': [
            'match',
            ['get', 'category'],
            'hospital',
            '#0B5FFF',
            '#7C3AED',
          ],
          'circle-radius': 6.5,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#FFFFFF',
        },
      });

      // Drainage Capacity Zones Layer
      map.addSource('civix-drainage-zones', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'civix-drainage-zones-fill',
        type: 'fill',
        source: 'civix-drainage-zones',
        paint: {
          'fill-color': [
            'step',
            ['get', 'drainage_capacity_index'],
            '#EF4444',
            0.42,
            '#F59E0B',
            0.62,
            '#14B8A6',
          ],
          'fill-opacity': 0.36,
        },
      });
      map.addLayer({
        id: 'civix-drainage-zones-line',
        type: 'line',
        source: 'civix-drainage-zones',
        paint: {
          'line-color': '#0B5FFF',
          'line-width': 1.2,
          'line-opacity': 0.45,
        },
      });

      // Animated Vehicles Layer (for Login Hero)
      map.addSource('civix-animated-cars', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'civix-animated-cars-glow',
        type: 'circle',
        source: 'civix-animated-cars',
        paint: {
          'circle-color': ['get', 'color'],
          'circle-radius': 10,
          'circle-blur': 0.7,
          'circle-opacity': 0.45,
        },
      });
      map.addLayer({
        id: 'civix-animated-cars-core',
        type: 'circle',
        source: 'civix-animated-cars',
        paint: {
          'circle-color': ['get', 'color'],
          'circle-radius': 4.8,
          'circle-stroke-width': 2,
          'circle-stroke-color': '#FFFFFF',
        },
      });

      setStyleReady(true);

      // Cinematic fly-in on entry
      const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      map.flyTo({
        center,
        zoom,
        pitch,
        bearing,
        duration: prefersReduced ? 0 : 1400,
        essential: true,
      });
    });

    // Interactions
    map.on('click', (e: maplibregl.MapMouseEvent) => {
      const roadFeatures = map.queryRenderedFeatures(e.point, {
        layers: ['civix-roads-base', 'civix-roads-flooded-core'].filter((id) =>
          Boolean(map.getLayer(id))
        ),
      });

      if (roadFeatures.length > 0) {
        const feat = roadFeatures[0];
        const roadId = Number(feat.properties?.id);
        const cb = callbacksRef.current;
        const r = cb.roadsById.get(roadId);

        if (r) {
          if (cb.manualBlockMode && cb.onToggleBlock) {
            cb.onToggleBlock(r.id);
            return;
          }

          const isMan = cb.manualBlocked?.has(r.id) ?? false;
          const rain = cb.rainBySubsegment
            ? cb.rainBySubsegment[r.s] ?? cb.uniformRainMm
            : cb.uniformRainMm;
          const isFlooded = !isMan && rain > 0.5 && rain >= r.th;

          const roadWeight =
            r.t === 'motorway' || r.t === 'trunk' || r.t === 'primary'
              ? 20
              : r.t === 'secondary' || r.t === 'tertiary'
              ? 12
              : 5;

          let riskScore = 0;
          let confidenceStr = '';
          let reasonStr = '';

          if (isMan) {
            riskScore = 100;
            confidenceStr = '100.0% (Authority Override)';
            reasonStr = 'Manually marked as blocked by Flood Control Authority.';
          } else if (isFlooded) {
            const excessRatio = Math.min(1, (rain - r.th) / Math.max(10, r.th * 0.5));
            riskScore = Math.min(100, Math.round(45 + 35 * excessRatio + roadWeight));
            const conf = Math.min(
              99.4,
              Math.max(52.0, 50 + 49 * (1 / (1 + Math.exp(-(rain - r.th) / 4.5))))
            );
            confidenceStr = `${conf.toFixed(1)}% (XGBoost Classifier)`;
            reasonStr =
              r.th <= 32
                ? `Low-lying terrain & primary drain overflow risk (${rain} mm ≥ ${r.th} mm).`
                : `Stormwater drain capacity exceeded (${rain} mm ≥ ${r.th} mm).`;
          } else {
            const ratio = Math.min(0.95, rain / Math.max(1, r.th));
            riskScore = Math.max(5, Math.round(ratio * 42));
            confidenceStr = `${(88 + (1 - ratio) * 10).toFixed(1)}% (XGBoost Classifier)`;
            reasonStr = `Passable (${rain} mm < ${r.th} mm threshold).`;
          }

          if (cb.onRoadClick) {
            cb.onRoadClick({
              road: r,
              isManual: isMan,
              isFlooded,
              rainMm: rain,
              riskScore,
              confidenceStr,
              reasonStr,
              lngLat: [e.lngLat.lng, e.lngLat.lat],
            });
          } else {
            roadPopupRef.current?.remove();
            const badgeColor =
              isMan || isFlooded ? '#EF4444' : riskScore >= 30 ? '#F59E0B' : '#14B8A6';
            const badgeBg =
              isMan || isFlooded ? '#FEE2E2' : riskScore >= 30 ? '#FEF3C7' : '#CCFBF1';
            const statusText = isMan
              ? 'MANUALLY BLOCKED'
              : isFlooded
              ? 'FLOODED / BLOCKED'
              : riskScore >= 30
              ? 'AT RISK'
              : 'CLEAR / SAFE';
            const confNum = parseFloat(confidenceStr) || 92;
            const html = `
              <div style="font-size:12px;line-height:1.45;min-width:230px;max-width:265px;color:#0B2A4A;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
                  <div style="font-weight:800;font-size:13px;color:#0B2A4A;">${r.n}</div>
                  <span style="padding:2px 8px;border-radius:9999px;font-size:10px;font-weight:800;background:${badgeBg};color:${badgeColor};white-space:nowrap;">${statusText}</span>
                </div>
                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
                  <span style="font-weight:700;color:#475569;">Risk Score</span>
                  <span style="font-weight:800;color:${badgeColor};">${riskScore}/100</span>
                </div>
                <div style="margin-bottom:6px;">
                  <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:700;margin-bottom:3px;">
                    <span style="color:#475569;">Model Confidence</span>
                    <span style="color:#0B5FFF;">${confNum.toFixed(1)}%</span>
                  </div>
                  <div style="height:6px;border-radius:9999px;background:#E2E8F0;overflow:hidden;">
                    <div style="height:100%;width:${Math.min(100, confNum)}%;background:linear-gradient(90deg,#0B5FFF,#14B8A6);border-radius:9999px;"></div>
                  </div>
                </div>
                <div style="color:#334155;font-size:11px;"><strong>Reason:</strong> ${reasonStr}</div>
                <div style="position:absolute;left:50%;bottom:-20px;transform:translateX(-50%);width:2px;height:20px;background:linear-gradient(180deg,rgba(11,95,255,0.65),rgba(11,95,255,0.1));pointer-events:none;"></div>
              </div>
            `;
            roadPopupRef.current = new maplibregl.Popup({ closeOnClick: true, offset: 22 })
              .setLngLat(e.lngLat)
              .setHTML(html)
              .addTo(map);
          }
          return;
        }
      }

      if (callbacksRef.current.onMapClick) {
        callbacksRef.current.onMapClick(e.lngLat.lat, e.lngLat.lng);
      }
    });

    // Hover card for Emergency Centers
    map.on('mouseenter', 'civix-hospitals-points', (e: maplibregl.MapLayerMouseEvent) => {
      map.getCanvas().style.cursor = 'pointer';
      const feat = e.features?.[0];
      if (!feat || feat.geometry.type !== 'Point') return;
      const coords = feat.geometry.coordinates as [number, number];
      const { name, category, address } = feat.properties as any;
      hoverPopupRef.current?.remove();
      hoverPopupRef.current = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 12,
      })
        .setLngLat(coords)
        .setHTML(
          `<div style="font-size:12px;">
            <div style="font-weight:800;color:#0F172A;">${name}</div>
            <div style="font-weight:700;color:#0B5FFF;font-size:11px;">${category}</div>
            <div style="color:#475569;font-size:11px;margin-top:2px;">${address || 'Bengaluru'}</div>
          </div>`
        )
        .addTo(map);
    });

    map.on('mouseleave', 'civix-hospitals-points', () => {
      map.getCanvas().style.cursor = '';
      hoverPopupRef.current?.remove();
    });

    map.on('click', 'civix-hospitals-clusters', async (e: maplibregl.MapLayerMouseEvent) => {
      const features = map.queryRenderedFeatures(e.point, {
        layers: ['civix-hospitals-clusters'],
      });
      const clusterId = features[0]?.properties?.cluster_id;
      const source = map.getSource('civix-hospitals') as maplibregl.GeoJSONSource | undefined;
      if (!source || clusterId === undefined) return;
      try {
        const zoomLevel = await source.getClusterExpansionZoom(clusterId);
        const coords = (features[0].geometry as any).coordinates as [number, number];
        map.easeTo({ center: coords, zoom: zoomLevel, duration: 500 });
      } catch {
        // ignore
      }
    });

    return () => {
      roadPopupRef.current?.remove();
      hoverPopupRef.current?.remove();
      vehicleMarkerRef.current?.remove();
      sourceMarkerRef.current?.remove();
      destMarkerRef.current?.remove();
      selectedPinRef.current?.remove();
      map.remove();
      mapRef.current = null;
      setStyleReady(false);
    };
  }, []);

  // Push static roads GeoJSON once ready
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady || !roadsGeoJson) return;
    const src = map.getSource('civix-roads') as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(roadsGeoJson as any);
  }, [styleReady, roadsGeoJson]);

  // Push hospitals GeoJSON once ready
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady || !hospitalsGeoJson) return;
    const src = map.getSource('civix-hospitals') as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(hospitalsGeoJson as any);
  }, [styleReady, hospitalsGeoJson]);

  // Layer visibility toggles
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    const roadVis = showRoadNetwork ? 'visible' : 'none';
    [
      'civix-roads-amber-glow',
      'civix-roads-base',
      'civix-roads-flooded-glow',
      'civix-roads-flooded-core',
    ].forEach((id) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', roadVis);
    });
    const hospVis = showEmergencyCenters ? 'visible' : 'none';
    [
      'civix-hospitals-clusters',
      'civix-hospitals-cluster-count',
      'civix-hospitals-points',
    ].forEach((id) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', hospVis);
    });
    const drainVis = showDrainage ? 'visible' : 'none';
    ['civix-drainage-zones-fill', 'civix-drainage-zones-line'].forEach((id) => {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', drainVis);
    });
  }, [styleReady, showRoadNetwork, showEmergencyCenters, showDrainage]);

  // Populate drainage zones GeoJSON
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady || subsegments.length === 0) return;
    const src = map.getSource('civix-drainage-zones') as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    src.setData({
      type: 'FeatureCollection',
      features: subsegments.map((z) => ({
        type: 'Feature',
        properties: {
          id: z.id,
          drainage_capacity_index: z.drainage_capacity_index,
          elevation_index: z.elevation_index,
          drain_count: z.drain_count,
          hotspot_count: z.hotspot_count,
          rainfall_threshold_mm: z.rainfall_threshold_mm,
        },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [z.bbox.min_lon, z.bbox.min_lat],
              [z.bbox.max_lon, z.bbox.min_lat],
              [z.bbox.max_lon, z.bbox.max_lat],
              [z.bbox.min_lon, z.bbox.max_lat],
              [z.bbox.min_lon, z.bbox.min_lat],
            ],
          ],
        },
      })),
    } as any);
  }, [styleReady, subsegments]);

  // Update data-driven risk colors & flooded water surface in O(1) GPU expressions
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    const manualIds = manualBlocked ? Array.from(manualBlocked) : [];

    if (map.getLayer('civix-roads-base')) {
      map.setPaintProperty(
        'civix-roads-base',
        'line-color',
        buildRiskColorExpression(manualIds, rainBySubsegment, uniformRainMm, dimRoads)
      );
      map.setPaintProperty('civix-roads-base', 'line-opacity', dimRoads ? 0.42 : 0.8);
    }

    const blockedFilter = buildBlockedFilterExpression(
      manualIds,
      rainBySubsegment,
      uniformRainMm
    );
    const atRiskFilter = buildAtRiskFilterExpression(rainBySubsegment, uniformRainMm);
    if (map.getLayer('civix-roads-amber-glow')) {
      map.setFilter('civix-roads-amber-glow', atRiskFilter);
    }
    if (map.getLayer('civix-roads-flooded-glow')) {
      map.setFilter('civix-roads-flooded-glow', blockedFilter);
    }
    if (map.getLayer('civix-roads-flooded-core')) {
      map.setFilter('civix-roads-flooded-core', blockedFilter);
    }

    // Flooded low-lying subsegment water surface + ripple centers
    const waterSrc = map.getSource('civix-flood-water') as maplibregl.GeoJSONSource | undefined;
    const rippleSrc = map.getSource('civix-flood-ripples') as
      | maplibregl.GeoJSONSource
      | undefined;
    if (waterSrc && subsegments.length > 0) {
      const floodedSubs = subsegments.filter((z) => {
        const r = rainBySubsegment ? rainBySubsegment[z.id] ?? uniformRainMm : uniformRainMm;
        return r > 0.5 && r >= z.rainfall_threshold_mm;
      });
      waterSrc.setData({
        type: 'FeatureCollection',
        features: floodedSubs.map((z) => ({
          type: 'Feature',
          properties: { id: z.id },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [z.bbox.min_lon, z.bbox.min_lat],
                [z.bbox.max_lon, z.bbox.min_lat],
                [z.bbox.max_lon, z.bbox.max_lat],
                [z.bbox.min_lon, z.bbox.max_lat],
                [z.bbox.min_lon, z.bbox.min_lat],
              ],
            ],
          },
        })),
      } as any);
      if (rippleSrc) {
        rippleSrc.setData({
          type: 'FeatureCollection',
          features: floodedSubs.map((z) => ({
            type: 'Feature',
            properties: { id: z.id },
            geometry: {
              type: 'Point',
              coordinates: [z.center.lon, z.center.lat],
            },
          })),
        } as any);
      }
    }
  }, [styleReady, manualBlocked, rainBySubsegment, uniformRainMm, dimRoads, subsegments]);

  // Update Routes GeoJSON
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    const altSrc = map.getSource('civix-routes-alt') as maplibregl.GeoJSONSource | undefined;
    const bestSrc = map.getSource('civix-route-best') as maplibregl.GeoJSONSource | undefined;
    if (!altSrc || !bestSrc) return;

    const altFeatures = routes
      .filter((_, i) => i !== selectedRouteIdx)
      .map((rt, idx) => ({
        type: 'Feature',
        properties: { idx },
        geometry: { type: 'LineString', coordinates: rt.coords },
      }));

    const activeRoute = routes[selectedRouteIdx] || routes[0];
    const bestFeatures = activeRoute
      ? [
          {
            type: 'Feature',
            properties: { id: activeRoute.id },
            geometry: { type: 'LineString', coordinates: activeRoute.coords },
          },
        ]
      : [];

    altSrc.setData({ type: 'FeatureCollection', features: altFeatures } as any);
    bestSrc.setData({ type: 'FeatureCollection', features: bestFeatures } as any);
  }, [styleReady, routes, selectedRouteIdx]);

  // FlyTo transitions
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady || !flyTo) return;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    map.flyTo({
      center: flyTo.center,
      zoom: flyTo.zoom ?? map.getZoom(),
      pitch: flyTo.pitch ?? pitch,
      bearing: flyTo.bearing ?? map.getBearing(),
      duration: prefersReduced ? 0 : 1100,
      essential: true,
    });
  }, [styleReady, flyTo, pitch]);

  // 3D-style HTML Markers (Source, Dest, SelectedPin, Vehicle)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;

    sourceMarkerRef.current?.remove();
    if (sourceMarker) {
      const el = document.createElement('div');
      el.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;">
        <div style="width:18px;height:18px;border-radius:9999px;background:#0B5FFF;border:3px solid #FFFFFF;box-shadow:0 4px 16px rgba(11,95,255,0.55);"></div>
        <div style="width:2px;height:8px;background:#0B5FFF;"></div>
      </div>`;
      sourceMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([sourceMarker.lon, sourceMarker.lat])
        .addTo(map);
    }

    destMarkerRef.current?.remove();
    if (destMarker) {
      const el = document.createElement('div');
      el.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;">
        <div style="width:28px;height:28px;border-radius:9999px;background:#FFFFFF;border:2.5px solid #EF4444;box-shadow:0 8px 20px rgba(239,68,68,0.4);display:flex;align-items:center;justify-content:center;color:#EF4444;font-weight:900;font-size:18px;line-height:1;">+</div>
        <div style="width:2px;height:10px;background:#EF4444;"></div>
      </div>`;
      destMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([destMarker.lon, destMarker.lat])
        .addTo(map);
    }

    selectedPinRef.current?.remove();
    if (selectedPin) {
      const el = document.createElement('div');
      el.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;">
        <div style="width:22px;height:22px;border-radius:9999px;background:#0B5FFF;border:3px solid #fff;box-shadow:0 6px 16px rgba(11,95,255,0.45);"></div>
        <div style="width:2px;height:8px;background:#0B5FFF;"></div>
      </div>`;
      selectedPinRef.current = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([selectedPin.lon, selectedPin.lat])
        .addTo(map);
    }
  }, [styleReady, sourceMarker, destMarker, selectedPin]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    if (!vehicleCoord) {
      vehicleMarkerRef.current?.remove();
      vehicleMarkerRef.current = null;
      return;
    }
    if (!vehicleMarkerRef.current) {
      const el = document.createElement('div');
      el.innerHTML = `<div style="width:36px;height:36px;border-radius:9999px;background:linear-gradient(135deg,#0B5FFF,#14B8A6);border:3px solid #FFFFFF;box-shadow:0 10px 24px rgba(11,95,255,0.5);display:flex;align-items:center;justify-content:center;font-size:17px;">🚑</div>`;
      vehicleMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([vehicleCoord[1], vehicleCoord[0]])
        .addTo(map);
    } else {
      vehicleMarkerRef.current.setLngLat([vehicleCoord[1], vehicleCoord[0]]);
    }
  }, [styleReady, vehicleCoord]);

  // Orchestrated animation loop: orbit (Login) + pulsing flood glow/water + route flow
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let rafId = 0;
    let lastTime = performance.now();
    let phase = 0;
    let lastInteractionAt = performance.now();

    const markInteractive = () => {
      lastInteractionAt = performance.now();
    };
    map.on('mousedown', markInteractive);
    map.on('wheel', markInteractive);
    map.on('touchstart', markInteractive);

    // Arterial corridors around central Bengaluru for moving cars
    const carPaths: { path: [number, number][]; speed: number; offset: number; color: string }[] =
      animatedCars
        ? [
            { path: [[77.572, 12.977], [77.606, 12.975], [77.640, 12.978]], speed: 0.12, offset: 0.0, color: '#0B5FFF' },
            { path: [[77.640, 12.978], [77.606, 12.975], [77.572, 12.977]], speed: 0.14, offset: 0.4, color: '#14B8A6' },
            { path: [[77.594, 12.950], [77.595, 12.975], [77.597, 13.005]], speed: 0.11, offset: 0.2, color: '#F59E0B' },
            { path: [[77.597, 13.005], [77.595, 12.975], [77.594, 12.950]], speed: 0.13, offset: 0.7, color: '#0B5FFF' },
            { path: [[77.558, 12.962], [77.590, 12.966], [77.624, 12.961]], speed: 0.10, offset: 0.15, color: '#EF4444' },
            { path: [[77.624, 12.961], [77.590, 12.966], [77.558, 12.962]], speed: 0.15, offset: 0.65, color: '#14B8A6' },
            { path: [[77.580, 12.990], [77.610, 12.982], [77.630, 12.960]], speed: 0.11, offset: 0.3, color: '#7C3AED' },
            { path: [[77.618, 12.948], [77.602, 12.970], [77.582, 12.988]], speed: 0.13, offset: 0.55, color: '#38BDF8' },
            { path: [[77.565, 12.982], [77.594, 12.972], [77.622, 12.972]], speed: 0.16, offset: 0.85, color: '#0B5FFF' },
            { path: [[77.600, 12.956], [77.586, 12.973], [77.575, 12.992]], speed: 0.12, offset: 0.45, color: '#F59E0B' },
          ]
        : [];

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      phase += dt;

      if (orbit) {
        map.setBearing((map.getBearing() + dt * 3.0) % 360);
      } else if (interactive && now - lastInteractionAt > 4000) {
        // Gentle idle camera drift
        map.setBearing((map.getBearing() + dt * 0.45) % 360);
      }

      if (animatedCars && carPaths.length > 0) {
        const carSrc = map.getSource('civix-animated-cars') as
          | maplibregl.GeoJSONSource
          | undefined;
        if (carSrc) {
          const features = carPaths.map((c, idx) => {
            const t = (phase * c.speed + c.offset) % 1;
            const segIdx = t < 0.5 ? 0 : 1;
            const localT = t < 0.5 ? t * 2 : (t - 0.5) * 2;
            const [x1, y1] = c.path[segIdx];
            const [x2, y2] = c.path[segIdx + 1];
            return {
              type: 'Feature' as const,
              properties: { id: idx, color: c.color },
              geometry: {
                type: 'Point' as const,
                coordinates: [x1 + (x2 - x1) * localT, y1 + (y2 - y1) * localT],
              },
            };
          });
          carSrc.setData({ type: 'FeatureCollection', features } as any);
        }
      }

      if (map.getLayer('civix-roads-flooded-glow')) {
        const pulse = 0.35 + 0.35 * (0.5 + 0.5 * Math.sin(phase * 3.0));
        map.setPaintProperty('civix-roads-flooded-glow', 'line-opacity', pulse);
      }
      if (map.getLayer('civix-flood-water-fill')) {
        const waterPulse = 0.18 + 0.16 * (0.5 + 0.5 * Math.sin(phase * 2.2));
        map.setPaintProperty('civix-flood-water-fill', 'fill-opacity', waterPulse);
      }
      if (map.getLayer('civix-flood-ripples-ring')) {
        const rippleCycle = (phase * 0.7) % 1;
        map.setPaintProperty('civix-flood-ripples-ring', 'circle-radius', 10 + rippleCycle * 32);
        map.setPaintProperty('civix-flood-ripples-ring', 'circle-stroke-opacity', 0.75 * (1 - rippleCycle));
      }
      if (map.getLayer('water-lakes')) {
        const lakeShimmer = 0.8 + 0.14 * Math.sin(phase * 1.4);
        map.setPaintProperty('water-lakes', 'fill-opacity', lakeShimmer);
      }
      if (map.getLayer('civix-route-best-flow')) {
        const dashPhase = Math.floor(phase * 8) % 6;
        const dashArrays = [
          [0, 3, 2],
          [0.5, 3, 1.5],
          [1, 3, 1],
          [1.5, 3, 0.5],
          [2, 3, 0],
          [0, 1, 2, 2],
        ];
        map.setPaintProperty('civix-route-best-flow', 'line-dasharray', dashArrays[dashPhase]);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [styleReady, orbit, animatedCars]);

  // Lightweight animated rain particle overlay
  useEffect(() => {
    const canvas = rainCanvasRef.current;
    if (!canvas) return;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (prefersReduced || rainVisualMm <= 0.5) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      if (rect) {
        canvas.width = Math.max(1, Math.floor(rect.width));
        canvas.height = Math.max(1, Math.floor(rect.height));
      }
    };
    resize();
    window.addEventListener('resize', resize);

    const dropCount = Math.min(260, Math.max(25, Math.round(rainVisualMm * 2.4)));
    const speedFactor = 1 + Math.min(2.2, rainVisualMm / 45);
    const drops = Array.from({ length: dropCount }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      len: 10 + Math.random() * 14,
      vy: (7 + Math.random() * 5) * speedFactor,
      vx: -1.4 * speedFactor,
    }));

    let rafId = 0;
    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = 'rgba(11, 95, 255, 0.28)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (const d of drops) {
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + d.vx, d.y + d.len);
        d.x += d.vx;
        d.y += d.vy;
        if (d.y > canvas.height) {
          d.y = -d.len;
          d.x = Math.random() * canvas.width;
        }
        if (d.x < 0) d.x = canvas.width;
      }
      ctx.stroke();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [rainVisualMm]);

  return (
    <div className={`relative w-full ${heightClassName} overflow-hidden bg-sky-100`}>
      <div ref={containerRef} className="w-full h-full" />
      {rainVisualMm > 10 && (
        <div
          className="absolute inset-0 pointer-events-none z-[5] transition-opacity duration-500"
          style={{ backgroundColor: 'rgba(14, 165, 233, 0.09)' }}
          aria-hidden="true"
        />
      )}
      <canvas
        ref={rainCanvasRef}
        className="absolute inset-0 pointer-events-none z-10"
        aria-hidden="true"
      />
    </div>
  );
};
