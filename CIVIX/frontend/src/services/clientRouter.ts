import { CompactRoad } from './dataStore';

interface Edge {
  to: number;
  roadId: number;
  roadName: string;
  lenM: number;
  timeS: number;
  thresholdMm: number;
  coords: [number, number][];
}

export interface ComputedRoute {
  id: string;
  name: string;
  badge: string;
  color: string;
  distanceKm: number;
  durationMin: number;
  coords: [number, number][]; // [lon, lat]
  blockedAvoidedCount: number;
  avgRiskScore: number;
}

class MinHeap {
  private data: [number, number][] = [];
  push(cost: number, node: number) {
    this.data.push([cost, node]);
    let i = this.data.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.data[p][0] <= this.data[i][0]) break;
      [this.data[p], this.data[i]] = [this.data[i], this.data[p]];
      i = p;
    }
  }
  pop(): [number, number] | undefined {
    if (this.data.length === 0) return undefined;
    const top = this.data[0];
    const last = this.data.pop()!;
    if (this.data.length > 0) {
      this.data[0] = last;
      let i = 0;
      const n = this.data.length;
      while (true) {
        let best = i;
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        if (l < n && this.data[l][0] < this.data[best][0]) best = l;
        if (r < n && this.data[r][0] < this.data[best][0]) best = r;
        if (best === i) break;
        [this.data[i], this.data[best]] = [this.data[best], this.data[i]];
        i = best;
      }
    }
    return top;
  }
  get size() {
    return this.data.length;
  }
}

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

class ClientRoadGraph {
  private nodeCoords: [number, number][] = []; // [lon, lat]
  private nodeKeyToId = new Map<string, number>();
  private adj: Edge[][] = [];
  private mainComponentNodes: number[] = [];
  private built = false;

  private getOrCreateNode(lon: number, lat: number): number {
    const key = `${lon.toFixed(4)},${lat.toFixed(4)}`;
    let id = this.nodeKeyToId.get(key);
    if (id === undefined) {
      id = this.nodeCoords.length;
      this.nodeKeyToId.set(key, id);
      this.nodeCoords.push([lon, lat]);
      this.adj.push([]);
    }
    return id;
  }

  build(roads: CompactRoad[]) {
    if (this.built) return;
    const grid = new Map<string, number[]>();

    for (const r of roads) {
      if (r.c.length < 2) continue;
      const start = r.c[0];
      const end = r.c[r.c.length - 1];
      const u = this.getOrCreateNode(start[0], start[1]);
      const v = this.getOrCreateNode(end[0], end[1]);
      if (u === v) continue;

      this.adj[u].push({
        to: v,
        roadId: r.id,
        roadName: r.n,
        lenM: r.l,
        timeS: r.tm,
        thresholdMm: r.th,
        coords: r.c,
      });
      this.adj[v].push({
        to: u,
        roadId: r.id,
        roadName: r.n,
        lenM: r.l,
        timeS: r.tm,
        thresholdMm: r.th,
        coords: [...r.c].reverse(),
      });
    }

    // Spatial grid index (~150m cells) to bridge small OSM endpoint gaps
    for (let i = 0; i < this.nodeCoords.length; i++) {
      const [lon, lat] = this.nodeCoords[i];
      const gk = `${Math.floor(lat / 0.0014)},${Math.floor(lon / 0.0014)}`;
      if (!grid.has(gk)) grid.set(gk, []);
      grid.get(gk)!.push(i);
    }

    for (let u = 0; u < this.nodeCoords.length; u++) {
      if (this.adj[u].length > 1) continue;
      const [lon, lat] = this.nodeCoords[u];
      const gy = Math.floor(lat / 0.0014);
      const gx = Math.floor(lon / 0.0014);
      let bestV = -1;
      let bestD = 180;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cell = grid.get(`${gy + dy},${gx + dx}`);
          if (!cell) continue;
          for (const v of cell) {
            if (v === u) continue;
            const d = haversineM(lat, lon, this.nodeCoords[v][1], this.nodeCoords[v][0]);
            if (d < bestD) {
              bestD = d;
              bestV = v;
            }
          }
        }
      }
      if (bestV !== -1) {
        const t = Math.max(1, bestD / 10);
        const c1: [number, number] = this.nodeCoords[u];
        const c2: [number, number] = this.nodeCoords[bestV];
        this.adj[u].push({ to: bestV, roadId: -1, roadName: 'Connector', lenM: bestD, timeS: t, thresholdMm: 80, coords: [c1, c2] });
        this.adj[bestV].push({ to: u, roadId: -1, roadName: 'Connector', lenM: bestD, timeS: t, thresholdMm: 80, coords: [c2, c1] });
      }
    }

    // Compute largest connected component so every origin/dest snaps to a mutually reachable road
    const n = this.nodeCoords.length;
    const visited = new Uint8Array(n);
    let bestComp: number[] = [];
    for (let i = 0; i < n; i++) {
      if (visited[i] || this.adj[i].length === 0) continue;
      const comp: number[] = [];
      const queue: number[] = [i];
      visited[i] = 1;
      for (let q = 0; q < queue.length; q++) {
        const u = queue[q];
        comp.push(u);
        for (const e of this.adj[u]) {
          if (!visited[e.to]) {
            visited[e.to] = 1;
            queue.push(e.to);
          }
        }
      }
      if (comp.length > bestComp.length) {
        bestComp = comp;
      }
    }
    this.mainComponentNodes = bestComp;
    this.built = true;
  }

  private findNearestNode(lon: number, lat: number): number {
    const candidates = this.mainComponentNodes.length > 0 ? this.mainComponentNodes : null;
    let best = candidates ? candidates[0] : 0;
    let bestD = Infinity;
    if (candidates) {
      for (let k = 0; k < candidates.length; k++) {
        const i = candidates[k];
        const d = (this.nodeCoords[i][0] - lon) ** 2 + (this.nodeCoords[i][1] - lat) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    } else {
      for (let i = 0; i < this.nodeCoords.length; i++) {
        const d = (this.nodeCoords[i][0] - lon) ** 2 + (this.nodeCoords[i][1] - lat) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    return best;
  }

  private runDijkstra(
    startNode: number,
    endNode: number,
    manualBlockedIds: Set<number>,
    rainfallMm: number,
    riskWeight: number,
    penalizeEdgeIds?: Set<number>
  ): { edges: Edge[]; totalTimeS: number; totalDistM: number } | null {
    const n = this.nodeCoords.length;
    const dist = new Float64Array(n).fill(Infinity);
    const prevNode = new Int32Array(n).fill(-1);
    const prevEdge: (Edge | null)[] = new Array(n).fill(null);

    dist[startNode] = 0;
    const heap = new MinHeap();
    heap.push(0, startNode);

    while (heap.size > 0) {
      const top = heap.pop()!;
      const [d, u] = top;
      if (u === endNode) break;
      if (d > dist[u]) continue;

      for (const e of this.adj[u]) {
        if (e.roadId > 0 && manualBlockedIds.has(e.roadId)) {
          continue; // Strictly bypass manually blocked roads
        }
        let w = e.timeS;
        if (rainfallMm > 0 && rainfallMm >= e.thresholdMm && e.roadId > 0) {
          // Road threshold exceeded -> heavy flood penalty
          const excess = 1 + (rainfallMm - e.thresholdMm) / 10;
          w *= 1 + riskWeight * 4.0 * excess;
        } else if (rainfallMm > 0 && e.roadId > 0) {
          const ratio = rainfallMm / Math.max(e.thresholdMm, 1);
          w *= 1 + 0.15 * ratio;
        }
        if (penalizeEdgeIds && e.roadId > 0 && penalizeEdgeIds.has(e.roadId)) {
          w *= 4.0;
        }
        const nd = d + w;
        if (nd < dist[e.to]) {
          dist[e.to] = nd;
          prevNode[e.to] = u;
          prevEdge[e.to] = e;
          heap.push(nd, e.to);
        }
      }
    }

    if (dist[endNode] === Infinity) return null;

    const pathEdges: Edge[] = [];
    let cur = endNode;
    let totalDistM = 0;
    let totalTimeS = 0;
    while (cur !== startNode && prevNode[cur] !== -1) {
      const e = prevEdge[cur]!;
      pathEdges.push(e);
      totalDistM += e.lenM;
      totalTimeS += e.timeS;
      cur = prevNode[cur];
    }
    pathEdges.reverse();
    return { edges: pathEdges, totalTimeS, totalDistM };
  }

  findRoutes(
    roads: CompactRoad[],
    origin: { lat: number; lon: number },
    dest: { lat: number; lon: number },
    manualBlockedIds: Set<number>,
    rainfallMm: number
  ): ComputedRoute[] {
    this.build(roads);
    const startNode = this.findNearestNode(origin.lon, origin.lat);
    const endNode = this.findNearestNode(dest.lon, dest.lat);

    const routes: ComputedRoute[] = [];

    const toCoords = (edges: Edge[]): [number, number][] => {
      const pts: [number, number][] = [[origin.lon, origin.lat]];
      for (const e of edges) {
        for (const c of e.coords) {
          const last = pts[pts.length - 1];
          if (Math.abs(last[0] - c[0]) > 1e-5 || Math.abs(last[1] - c[1]) > 1e-5) {
            pts.push(c);
          }
        }
      }
      pts.push([dest.lon, dest.lat]);
      return pts;
    };

    const addIfDistinct = (
      res: { edges: Edge[]; totalTimeS: number; totalDistM: number } | null,
      id: string,
      name: string,
      badge: string,
      color: string
    ) => {
      if (!res) return;
      const coords = toCoords(res.edges);
      const distKm = Math.round((res.totalDistM / 1000) * 100) / 100;
      const durMin = Math.round((res.totalTimeS / 60) * 10) / 10;
      const isDup = routes.some(
        (r) =>
          Math.abs(r.distanceKm - distKm) < 0.05 &&
          r.coords.length === coords.length
      );
      if (isDup) return;
      const floodCount = res.edges.filter(
        (e) => rainfallMm > 0 && rainfallMm >= e.thresholdMm
      ).length;
      routes.push({
        id,
        name,
        badge,
        color,
        distanceKm: distKm,
        durationMin: durMin,
        coords,
        blockedAvoidedCount: manualBlockedIds.size,
        avgRiskScore: Math.round((floodCount / Math.max(1, res.edges.length)) * 100) / 100,
      });
    };

    // 1. Optimal Flood-Aware Route
    const rec = this.runDijkstra(startNode, endNode, manualBlockedIds, rainfallMm, 3.0);
    addIfDistinct(rec, 'route-optimal', 'Optimal Flood-Aware Route', 'Recommended', '#2563eb');

    // 2. Direct Shortest Route (ignoring rainfall risk)
    const shortest = this.runDijkstra(startNode, endNode, manualBlockedIds, 0, 0.0);
    addIfDistinct(shortest, 'route-shortest', 'Direct Shortest Route', 'Shortest Path', '#f59e0b');

    // 3. High-Ground Bypass (avoiding edges from Route 1)
    if (rec) {
      const used1 = new Set(rec.edges.map((e) => e.roadId).filter((id) => id > 0));
      const alt1 = this.runDijkstra(startNode, endNode, manualBlockedIds, rainfallMm, 4.0, used1);
      addIfDistinct(alt1, 'route-alt-1', 'High-Ground Bypass Route', 'Bypass 1', '#06b6d4');

      // 4. Outer Arterial Bypass (avoiding edges from Routes 1 & 3)
      if (alt1) {
        const used2 = new Set(used1);
        alt1.edges.forEach((e) => { if (e.roadId > 0) used2.add(e.roadId); });
        const alt2 = this.runDijkstra(startNode, endNode, manualBlockedIds, rainfallMm, 4.5, used2);
        addIfDistinct(alt2, 'route-alt-2', 'Outer Arterial Bypass', 'Bypass 2', '#8b5cf6');
      }
    }

    return routes;
  }
}

export const clientRouter = new ClientRoadGraph();
