import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CompactRoad, HospitalFacility } from '../services/dataStore';
import { Search, MapPin } from 'lucide-react';

export interface SearchableLocation {
  name: string;
  lat: number;
  lon: number;
  subtitle?: string;
}

interface LocationSearchInputProps {
  value: SearchableLocation;
  onChange: (loc: SearchableLocation) => void;
  placeholder?: string;
  presets: SearchableLocation[];
  roads: CompactRoad[];
  facilities: HospitalFacility[];
}

export const LocationSearchInput: React.FC<LocationSearchInputProps> = ({
  value,
  onChange,
  placeholder = 'Type a Bengaluru location, road, or hospital...',
  presets,
  roads,
  facilities,
}) => {
  const [query, setQuery] = useState(value.name);
  const [open, setOpen] = useState(false);
  const [osmResults, setOsmResults] = useState<SearchableLocation[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(value.name);
  }, [value.name]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  // Build deduplicated local index of named roads once
  const namedRoadsIndex = useMemo(() => {
    const seen = new Set<string>();
    const out: SearchableLocation[] = [];
    for (const r of roads) {
      const n = r.n.trim();
      const lower = n.toLowerCase();
      if (
        !n ||
        lower.endsWith(' road') &&
          (lower.startsWith('residential') ||
            lower.startsWith('service') ||
            lower.startsWith('unclassified') ||
            lower.startsWith('tertiary') ||
            lower.startsWith('secondary'))
      ) {
        continue;
      }
      if (seen.has(lower)) continue;
      seen.add(lower);
      const mid = r.c[Math.floor(r.c.length / 2)];
      if (mid) {
        out.push({ name: n, lat: mid[1], lon: mid[0], subtitle: `Road (${r.t.replace('_', ' ')})` });
      }
      if (out.length >= 12000) break;
    }
    return out;
  }, [roads]);

  // Debounced Nominatim search bounded to Bengaluru for any landmark / area / address
  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 3 || q === value.name) {
      setOsmResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const url =
          `https://nominatim.openstreetmap.org/search?format=json&limit=5&bounded=1` +
          `&viewbox=77.460,13.144,77.780,12.834&q=${encodeURIComponent(q + ', Bengaluru')}`;
        const res = await fetch(url);
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data)) {
          setOsmResults(
            data.map((item: any) => ({
              name: String(item.display_name || q).split(',').slice(0, 2).join(', '),
              lat: Number(item.lat),
              lon: Number(item.lon),
              subtitle: 'Bengaluru Place',
            }))
          );
        }
      } catch {
        // ignore offline geocoder errors
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [query, open, value.name]);

  const localMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return presets.slice(0, 8);
    }
    const results: SearchableLocation[] = [];
    const seen = new Set<string>();

    const pushIfMatch = (item: SearchableLocation) => {
      const k = item.name.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      results.push(item);
    };

    for (const p of presets) {
      if (p.name.toLowerCase().includes(q)) pushIfMatch(p);
    }
    for (const f of facilities) {
      if (f.name.toLowerCase().includes(q)) {
        pushIfMatch({
          name: f.name,
          lat: f.lat,
          lon: f.lon,
          subtitle: f.category.replace('_', ' '),
        });
        if (results.length >= 10) break;
      }
    }
    if (results.length < 12) {
      for (const rd of namedRoadsIndex) {
        if (rd.name.toLowerCase().includes(q)) {
          pushIfMatch(rd);
          if (results.length >= 12) break;
        }
      }
    }
    return results;
  }, [query, presets, facilities, namedRoadsIndex]);

  const combinedResults = useMemo(() => {
    const seen = new Set(localMatches.map((m) => m.name.toLowerCase()));
    const extra = osmResults.filter((o) => !seen.has(o.name.toLowerCase()));
    return [...localMatches, ...extra].slice(0, 12);
  }, [localMatches, osmResults]);

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-xl bg-slate-50 text-slate-800 text-xs focus:outline-hidden focus:ring-2 focus:ring-sky-400"
        />
      </div>

      {open && combinedResults.length > 0 && (
        <div className="absolute z-50 mt-1 w-full max-h-56 overflow-y-auto bg-white rounded-xl shadow-xl border border-slate-200 divide-y divide-slate-100">
          {combinedResults.map((item, idx) => (
            <button
              key={`${item.name}-${idx}`}
              type="button"
              onClick={() => {
                onChange(item);
                setQuery(item.name);
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2 hover:bg-sky-50 transition-colors flex items-start space-x-2"
            >
              <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-800 truncate">{item.name}</div>
                {item.subtitle && (
                  <div className="text-[10px] text-slate-500 capitalize">{item.subtitle}</div>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
