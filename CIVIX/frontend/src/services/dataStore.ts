export interface SegmentData {
  id: number;
  code: string;
  name: string;
  color: string;
  bbox: { min_lat: number; max_lat: number; min_lon: number; max_lon: number };
  center: { lat: number; lon: number };
  road_count: number;
  drain_count: number;
  hotspot_count: number;
  elevation_index: number;
  drainage_capacity_index: number;
  rainfall_threshold_mm: number;
}

export interface SubsegmentData {
  id: number;
  segment_id: number;
  bbox: { min_lat: number; max_lat: number; min_lon: number; max_lon: number };
  center: { lat: number; lon: number };
  road_count: number;
  drain_count: number;
  hotspot_count: number;
  elevation_index: number;
  drainage_capacity_index: number;
  rainfall_threshold_mm: number;
}

export interface CompactRoad {
  id: number;
  s: number; // subsegment_id (1..81)
  n: string; // road_name
  t: string; // road_type
  l: number; // length_m
  tm: number; // travel_time_sec
  th: number; // threshold_mm
  c: [number, number][]; // [[lon, lat], ...]
}

export interface HospitalFacility {
  id: number;
  name: string;
  category: string;
  lat: number;
  lon: number;
  segment_id: number;
  address: string;
}

export interface ModelMetricEntry {
  name: string;
  use?: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1_score: number;
  roc_auc: number;
  confusion_matrix: number[][];
}

export interface ModelMetrics {
  version: string;
  trained_at: string;
  total_samples: number;
  train_samples: number;
  test_samples: number;
  blocked_samples: number;
  passable_samples: number;
  active_model: string;
  models: {
    random_forest: ModelMetricEntry;
    xgboost: ModelMetricEntry;
    [key: string]: ModelMetricEntry;
  };
  feature_importances: { feature: string; importance: number }[];
}

export function filterMajorEmergencyCenters(facilities: HospitalFacility[]): HospitalFacility[] {
  return facilities.filter((f) => {
    if (f.category === 'hospital') return true;
    if (f.category === 'clinic') {
      return /multi|special|centre|center|polyclinic|institute|medical|care|health|nursing|diagnostic|maternity|eye|dental|ortho/i.test(
        f.name
      );
    }
    return false;
  });
}

export interface SegmentWeather {
  segmentId: number;
  rainfall_mm: number;
  temperature_c: number;
  humidity_pct: number;
  wind_kmh: number;
  condition: string;
  updated_at: string;
  source: string;
}

export interface BengaluruWeatherForecast {
  temperature_c: number;
  humidity_pct: number;
  wind_kmh: number;
  current_rainfall_mm: number;
  condition: string;
  next_3h_total_mm: number;
  next_3h_hourly: { time: string; rain_mm: number }[];
  updated_at: string;
}

const BLOCKED_STORAGE_KEY = 'civix_manual_blocked_roads';
const SEGMENT_RAIN_STORAGE_KEY = 'civix_segment_rainfall_overrides';
const SYNC_CHANNEL_NAME = 'civix_live_sync';

let _segmentsCache: SegmentData[] | null = null;
let _subsegmentsCache: SubsegmentData[] | null = null;
let _roadsCache: CompactRoad[] | null = null;
let _hospitalsCache: HospitalFacility[] | null = null;
let _metricsCache: ModelMetrics | null = null;

export const dataStore = {
  async getSegments(): Promise<SegmentData[]> {
    if (!_segmentsCache) {
      const res = await fetch('/data/segments.json');
      _segmentsCache = await res.json();
    }
    return _segmentsCache!;
  },

  async getSubsegments(): Promise<SubsegmentData[]> {
    if (!_subsegmentsCache) {
      const res = await fetch('/data/subsegments.json');
      _subsegmentsCache = await res.json();
    }
    return _subsegmentsCache!;
  },

  findSubsegmentAt(subsegments: SubsegmentData[], lat: number, lon: number): SubsegmentData | undefined {
    return (
      subsegments.find(
        (sub) =>
          lat >= sub.bbox.min_lat &&
          lat <= sub.bbox.max_lat &&
          lon >= sub.bbox.min_lon &&
          lon <= sub.bbox.max_lon
      ) || subsegments[0]
    );
  },

  async getRoads(): Promise<CompactRoad[]> {
    if (!_roadsCache) {
      const res = await fetch('/data/roads.json');
      _roadsCache = await res.json();
    }
    return _roadsCache!;
  },

  async getHospitals(): Promise<HospitalFacility[]> {
    if (!_hospitalsCache) {
      const res = await fetch('/data/hospitals.json');
      _hospitalsCache = await res.json();
    }
    return _hospitalsCache!;
  },

  async getModelMetrics(): Promise<ModelMetrics> {
    if (!_metricsCache) {
      const res = await fetch('/data/model_metrics.json');
      _metricsCache = await res.json();
    }
    return _metricsCache!;
  },

  // ── Manual Road Blocking (Synced between Authority Live Map & Driver Map) ──
  getManualBlockedRoadIds(): Set<number> {
    try {
      const raw = localStorage.getItem(BLOCKED_STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set<number>(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set<number>();
    }
  },

  setManualBlockedRoadIds(ids: Set<number>) {
    const arr = Array.from(ids);
    localStorage.setItem(BLOCKED_STORAGE_KEY, JSON.stringify(arr));
    try {
      const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.postMessage({ type: 'blocked_roads_updated', ids: arr });
      ch.close();
    } catch {
      // BroadcastChannel unsupported fallback
    }
  },

  toggleManualBlockedRoad(roadId: number): Set<number> {
    const current = this.getManualBlockedRoadIds();
    if (current.has(roadId)) {
      current.delete(roadId);
    } else {
      current.add(roadId);
    }
    this.setManualBlockedRoadIds(current);
    return current;
  },

  // ── Per-Segment Rainfall Overrides (optional simulation / live sync) ──
  getSegmentRainfallMap(): Record<number, number> {
    try {
      const raw = localStorage.getItem(SEGMENT_RAIN_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  },

  setSegmentRainfall(segmentId: number, rainfallMm: number) {
    const map = this.getSegmentRainfallMap();
    map[segmentId] = rainfallMm;
    localStorage.setItem(SEGMENT_RAIN_STORAGE_KEY, JSON.stringify(map));
    try {
      const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.postMessage({ type: 'segment_rainfall_updated', map });
      ch.close();
    } catch {
      // ignore
    }
  },

  subscribeSync(callback: () => void): () => void {
    const onStorage = (e: StorageEvent) => {
      if (e.key === BLOCKED_STORAGE_KEY || e.key === SEGMENT_RAIN_STORAGE_KEY) {
        callback();
      }
    };
    window.addEventListener('storage', onStorage);

    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.onmessage = () => callback();
    } catch {
      ch = null;
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      if (ch) ch.close();
    };
  },

  // ── Bengaluru City-Wide Current Weather + Next 3 Hours Forecast (Open-Meteo) ──
  async fetchBengaluruWeatherForecast(): Promise<BengaluruWeatherForecast> {
    try {
      const url =
        'https://api.open-meteo.com/v1/forecast?latitude=12.971&longitude=77.594' +
        '&current=precipitation,rain,temperature_2m,relative_humidity_2m,wind_speed_10m' +
        '&hourly=precipitation&forecast_hours=4&timezone=Asia%2FKolkata';
      const res = await fetch(url);
      if (!res.ok) throw new Error('Forecast unavailable');
      const data = await res.json();
      const cur = data.current || {};
      const currRain = Math.round(Number(cur.rain ?? cur.precipitation ?? 0) * 10) / 10;

      const times: string[] = data.hourly?.time || [];
      const precips: number[] = data.hourly?.precipitation || [];
      // Take the next 3 upcoming hours
      const next3 = times.slice(1, 4).map((t, idx) => {
        const dt = new Date(t);
        const label = isNaN(dt.getTime())
          ? `+${idx + 1}h`
          : dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        return {
          time: label,
          rain_mm: Math.round(Number(precips[idx + 1] ?? 0) * 10) / 10,
        };
      });
      const total3h = Math.round(next3.reduce((s, h) => s + h.rain_mm, 0) * 10) / 10;

      return {
        temperature_c: Number(cur.temperature_2m ?? 26.5),
        humidity_pct: Number(cur.relative_humidity_2m ?? 70),
        wind_kmh: Number(cur.wind_speed_10m ?? 11.0),
        current_rainfall_mm: currRain,
        condition: currRain >= 15 ? 'Heavy Rain' : currRain > 0.5 ? 'Light Showers' : 'Partly Cloudy',
        next_3h_total_mm: total3h,
        next_3h_hourly: next3,
        updated_at: new Date().toLocaleTimeString(),
      };
    } catch {
      return {
        temperature_c: 26.2,
        humidity_pct: 68,
        wind_kmh: 10.5,
        current_rainfall_mm: 0,
        condition: 'Clear / Offline Telemetry',
        next_3h_total_mm: 0,
        next_3h_hourly: [
          { time: '+1h', rain_mm: 0 },
          { time: '+2h', rain_mm: 0 },
          { time: '+3h', rain_mm: 0 },
        ],
        updated_at: new Date().toLocaleTimeString(),
      };
    }
  },

  // ── Live Segment Rainfall via Open-Meteo (100% Client-Side) ──
  async fetchSegmentLiveWeather(segment: SegmentData): Promise<SegmentWeather> {
    try {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${segment.center.lat}&longitude=${segment.center.lon}` +
        `&current=precipitation,rain,temperature_2m,relative_humidity_2m,wind_speed_10m&timezone=Asia%2FKolkata`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Open-Meteo unavailable');
      const data = await res.json();
      const cur = data.current || {};
      const rain = Number(cur.rain ?? cur.precipitation ?? 0);
      return {
        segmentId: segment.id,
        rainfall_mm: Math.round(rain * 10) / 10,
        temperature_c: Number(cur.temperature_2m ?? 26.5),
        humidity_pct: Number(cur.relative_humidity_2m ?? 72),
        wind_kmh: Number(cur.wind_speed_10m ?? 11.4),
        condition: rain >= 15 ? 'Heavy Rain' : rain > 0.5 ? 'Light Showers' : 'Partly Cloudy',
        updated_at: new Date().toLocaleTimeString(),
        source: 'Open-Meteo Live Telemetry',
      };
    } catch {
      return {
        segmentId: segment.id,
        rainfall_mm: 0,
        temperature_c: 26.2,
        humidity_pct: 70,
        wind_kmh: 10.5,
        condition: 'Clear / Offline Telemetry',
        updated_at: new Date().toLocaleTimeString(),
        source: 'Local Fallback Telemetry',
      };
    }
  },
};
