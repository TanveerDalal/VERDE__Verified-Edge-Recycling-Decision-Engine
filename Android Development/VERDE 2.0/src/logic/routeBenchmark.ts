// A fair race between A* and Dijkstra on the real street map: many trips between recycling points, each run both ways.
// Used in development builds only, to put numbers in the project report. Not part of what people see.

import { shortestPath } from './routing';
import type { MapGraph } from './mapData';

export interface BenchmarkResult {
  trips: number;
  astarMs: number;
  dijkstraMs: number;
  astarJunctions: number;
  dijkstraJunctions: number;
  longestMetres: number;
  /** Trips where the two methods gave different route lengths. Must be 0. */
  disagreements: number;
}

export function routeBenchmark(g: MapGraph, nodes: number[], trips: number, now: () => number, seed = 20261223): BenchmarkResult {
  const out: BenchmarkResult = { trips: 0, astarMs: 0, dijkstraMs: 0, astarJunctions: 0, dijkstraJunctions: 0, longestMetres: 0, disagreements: 0 };
  if (nodes.length < 2) return out;
  let s = seed;
  const next = (m: number) => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s % m;
  };
  for (let i = 0; i < trips; i++) {
    const a = nodes[next(nodes.length)];
    const b = nodes[next(nodes.length)];
    if (a === b) continue;
    const t0 = now();
    const astar = shortestPath(g, a, b, true);
    const t1 = now();
    const dijkstra = shortestPath(g, a, b, false);
    const t2 = now();
    if (!astar || !dijkstra) continue;
    out.trips++;
    out.astarMs += t1 - t0;
    out.dijkstraMs += t2 - t1;
    out.astarJunctions += astar.expanded;
    out.dijkstraJunctions += dijkstra.expanded;
    out.longestMetres = Math.max(out.longestMetres, astar.metres);
    if (Math.abs(astar.metres - dijkstra.metres) > 0.01) out.disagreements++;
  }
  return out;
}

export function describeBenchmark(r: BenchmarkResult): string {
  if (r.trips === 0) return '[map] benchmark: no trips';
  const avg = (x: number) => (x / r.trips).toFixed(2);
  const times = r.astarJunctions > 0 ? (r.dijkstraJunctions / r.astarJunctions).toFixed(1) : '-';
  return (
    `[map] benchmark, ${r.trips} bin-to-bin trips, longest ${Math.round(r.longestMetres)} m. ` +
    `A*: ${avg(r.astarMs)} ms and ${Math.round(r.astarJunctions / r.trips)} junctions per trip. ` +
    `Dijkstra: ${avg(r.dijkstraMs)} ms and ${Math.round(r.dijkstraJunctions / r.trips)} junctions per trip. ` +
    `Dijkstra looks at ${times}x more junctions. Different answers: ${r.disagreements}.`
  );
}
