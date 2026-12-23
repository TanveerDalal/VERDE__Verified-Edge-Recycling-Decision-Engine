// Walking routes on the street network.
//   * snapToGraph      finds the street junction nearest to where you are (or to a tapped spot).
//   * nearestBins      Dijkstra: spreads out from you along the streets and stops once it has the closest few bins.
//   * shortestPath     A* (or plain Dijkstra) from you to one chosen bin. A* leans towards the goal using the straight-line
//                      distance, so it looks at far fewer junctions. Both give the same shortest route.
// Distances are metres along the streets, not as the crow flies.

import { distanceMetres, type LatLon } from './geo';
import { MinHeap } from './heap';
import type { MapBin, MapGraph } from './mapData';

export interface Snap {
  node: number;
  /** Straight-line distance from the point to that junction, metres. */
  metres: number;
}

export function snapToGraph(g: MapGraph, lat: number, lon: number): Snap | null {
  if (g.count === 0) return null;
  const cos = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  let bestNode = -1;
  for (let i = 0; i < g.count; i++) {
    const dLat = g.lat[i] - lat;
    const dLon = (g.lon[i] - lon) * cos;
    const d = dLat * dLat + dLon * dLon;
    if (d < best) {
      best = d;
      bestNode = i;
    }
  }
  return { node: bestNode, metres: distanceMetres(lat, lon, g.lat[bestNode], g.lon[bestNode]) };
}

export interface BinHit {
  /** Index into the bins array. */
  index: number;
  /** Walking distance in metres: to the junction, along the streets, and the last bit to the bin. */
  metres: number;
}

/**
 * The `k` closest bins by walking distance. `accept` says which bins count (for example only glass).
 * `startMetres` is the walk from where you stand to the starting junction.
 */
export function nearestBins(
  g: MapGraph,
  source: number,
  bins: MapBin[],
  accept: (bin: MapBin) => boolean,
  k: number,
  startMetres = 0,
): BinHit[] {
  const atNode = new Map<number, number[]>();
  bins.forEach((b, index) => {
    if (!accept(b)) return;
    const list = atNode.get(b.node);
    if (list) list.push(index);
    else atNode.set(b.node, [index]);
  });
  if (atNode.size === 0 || k <= 0) return [];

  const dist = new Float64Array(g.count).fill(Infinity);
  const heap = new MinHeap();
  const found: BinHit[] = [];
  dist[source] = 0;
  heap.push(0, source);

  for (;;) {
    const top = heap.pop();
    if (!top) break;
    const { priority: d, value: u } = top;
    if (d > dist[u]) continue;
    // Anything found from here on is at least d metres away, so once we hold k bins that are no further, we are done.
    if (found.length >= k) {
      found.sort((a, b) => a.metres - b.metres);
      if (found[k - 1].metres <= d + startMetres) break;
    }
    const here = atNode.get(u);
    if (here) {
      for (const index of here) found.push({ index, metres: d + bins[index].nodeMetres + startMetres });
    }
    for (let j = g.start[u]; j < g.start[u + 1]; j++) {
      const v = g.to[j];
      const nd = d + g.len[j];
      if (nd < dist[v]) {
        dist[v] = nd;
        heap.push(nd, v);
      }
    }
  }
  found.sort((a, b) => a.metres - b.metres);
  return found.slice(0, k);
}

export interface PathResult {
  /** Length along the streets, metres (junction to junction). */
  metres: number;
  /** Junctions from start to end. */
  nodes: number[];
  /** How many junctions were looked at. Handy for comparing A* with Dijkstra. */
  expanded: number;
}

/** Shortest walking route between two junctions. `useHeuristic` false gives plain Dijkstra. */
export function shortestPath(g: MapGraph, from: number, to: number, useHeuristic = true): PathResult | null {
  if (from < 0 || to < 0 || from >= g.count || to >= g.count) return null;
  const goalLat = g.lat[to];
  const goalLon = g.lon[to];
  // 0.999 keeps the guess safely below the true distance despite street lengths being rounded to 0.1 m.
  const guess = (n: number) => (useHeuristic ? 0.999 * distanceMetres(g.lat[n], g.lon[n], goalLat, goalLon) : 0);

  const best = new Float64Array(g.count).fill(Infinity);
  const previous = new Int32Array(g.count).fill(-1);
  const heap = new MinHeap();
  best[from] = 0;
  heap.push(guess(from), from);
  let expanded = 0;

  for (;;) {
    const top = heap.pop();
    if (!top) return null;
    const u = top.value;
    // A stale entry: we already found a cheaper way to this junction.
    if (top.priority - guess(u) > best[u] + 1e-9) continue;
    expanded++;
    if (u === to) {
      const nodes: number[] = [];
      for (let n = to; n !== -1; n = previous[n]) nodes.push(n);
      nodes.reverse();
      return { metres: best[to], nodes, expanded };
    }
    for (let j = g.start[u]; j < g.start[u + 1]; j++) {
      const v = g.to[j];
      const nd = best[u] + g.len[j];
      if (nd < best[v]) {
        best[v] = nd;
        previous[v] = u;
        heap.push(nd + guess(v), v);
      }
    }
  }
}

/** Points to draw for a route: every junction and the bends of each street piece in between. */
export function pathCoordinates(g: MapGraph, nodes: number[]): LatLon[] {
  if (nodes.length === 0) return [];
  const out: LatLon[] = [{ lat: g.lat[nodes[0]], lon: g.lon[nodes[0]] }];
  for (let i = 0; i + 1 < nodes.length; i++) {
    const u = nodes[i];
    const v = nodes[i + 1];
    // If two street pieces join the same junctions, take the shorter one (that is the one the route used).
    let pick = -1;
    for (let j = g.start[u]; j < g.start[u + 1]; j++) {
      if (g.to[j] === v && (pick === -1 || g.len[j] < g.len[pick])) pick = j;
    }
    if (pick !== -1) {
      const e = g.edges[g.edge[pick]];
      const deltas = e.length === 4 ? e[3] : [];
      const bends: LatLon[] = [];
      let la = Math.round(g.lat[e[0]] * g.scale);
      let lo = Math.round(g.lon[e[0]] * g.scale);
      for (let d = 0; d + 1 < deltas.length; d += 2) {
        la += deltas[d];
        lo += deltas[d + 1];
        bends.push({ lat: la / g.scale, lon: lo / g.scale });
      }
      if (e[0] !== u) bends.reverse();
      out.push(...bends);
    }
    out.push({ lat: g.lat[v], lon: g.lon[v] });
  }
  return out;
}
