import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distanceMetres, formatDistance, fromWorldPixel, walkingMinutes, walkText, worldPixel } from '../src/logic/geo';
import { MinHeap } from '../src/logic/heap';
import { binMatchesChip, parseMapData, type RawBin, type RawEdge, type RawMapData } from '../src/logic/mapData';
import { nearestBins, pathCoordinates, shortestPath, snapToGraph } from '../src/logic/routing';

// A small town: an N x N grid of junctions 0.001 degrees apart, every neighbour joined by a street piece.
function gridMap(n: number, bins: RawBin[] = []): RawMapData {
  const scale = 100000;
  const lat0 = 52.2;
  const lon0 = 0.1;
  const nodes: number[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) nodes.push(Math.round((lat0 + r * 0.001) * scale), Math.round((lon0 + c * 0.001) * scale));
  }
  const edges: RawEdge[] = [];
  const id = (r: number, c: number) => r * n + c;
  const len = (a: number, b: number) =>
    Math.round(distanceMetres(nodes[2 * a] / scale, nodes[2 * a + 1] / scale, nodes[2 * b] / scale, nodes[2 * b + 1] / scale) * 10) / 10;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (c + 1 < n) edges.push([id(r, c), id(r, c + 1), len(id(r, c), id(r, c + 1))]);
      if (r + 1 < n) edges.push([id(r, c), id(r + 1, c), len(id(r, c), id(r + 1, c))]);
    }
  }
  return { v: 1, credit: '(c) OpenStreetMap contributors', licence: 'x', dataDate: '2026-12-22T21:21:12Z', box: [52, 0, 53, 1], scale, nodes, edges, bins };
}

const bin = (id: string, la: number, lo: number, k: string[], nn: number, nd: number, extra: Partial<RawBin> = {}): RawBin => ({
  id, la, lo, k, nn, nd, ...extra,
});

test('distance, walking time and wording', () => {
  // One degree of latitude is about 111.2 km.
  assert.ok(Math.abs(distanceMetres(52, 0, 53, 0) - 111195) < 100);
  assert.equal(distanceMetres(52.2, 0.1, 52.2, 0.1), 0);
  assert.equal(walkingMinutes(350), 4);
  assert.equal(walkingMinutes(5), 1);
  assert.equal(walkingMinutes(5000), 60);
  assert.equal(formatDistance(347), '350 m');
  assert.equal(formatDistance(42), '40 m');
  assert.equal(formatDistance(1234), '1.2 km');
  assert.equal(formatDistance(15200), '15 km');
  assert.equal(walkText(350), '350 m · 4 min walk');
});

test('map tile maths goes there and back', () => {
  for (const zoom of [3, 12, 17]) {
    const p = worldPixel(52.2053, 0.1218, zoom);
    const back = fromWorldPixel(p.x, p.y, zoom);
    assert.ok(Math.abs(back.lat - 52.2053) < 1e-6);
    assert.ok(Math.abs(back.lon - 0.1218) < 1e-6);
  }
  // At zoom 0 the whole world is one 256-pixel tile, and the middle of it is latitude 0, longitude 0.
  const mid = worldPixel(0, 0, 0);
  assert.equal(Math.round(mid.x), 128);
  assert.equal(Math.round(mid.y), 128);
});

test('the heap hands back the smallest first', () => {
  const h = new MinHeap();
  const input = [5, 3, 9, 1, 7, 3, 8, 2];
  input.forEach((p, i) => h.push(p, i));
  assert.equal(h.size, input.length);
  const out: number[] = [];
  for (let e = h.pop(); e; e = h.pop()) out.push(e.priority);
  assert.deepEqual(out, [...input].sort((a, b) => a - b));
  assert.equal(h.pop(), undefined);
});

test('the map file is read into streets and bins', () => {
  const raw = gridMap(3, [bin('n1', 52.2, 0.1, ['glass', 'other'], 0, 12, { n: 'Test bank', y: 2025, c: 1 }), bin('n2', 52.201, 0.101, [], 4, 3)]);
  const data = parseMapData(raw);
  assert.equal(data.graph.count, 9);
  // The middle junction has four neighbours, a corner has two.
  assert.equal(data.graph.start[5] - data.graph.start[4], 4);
  assert.equal(data.graph.start[1] - data.graph.start[0], 2);
  assert.equal(data.bins[0].name, 'Test bank');
  assert.equal(data.bins[0].centre, true);
  assert.deepEqual(data.bins[1].kinds, []);
  assert.equal(data.bins[1].centre, false);
});

test('chips: points that do not say what they take only show under Recycling', () => {
  const data = parseMapData(
    gridMap(3, [
      bin('a', 52.2, 0.1, ['glass'], 0, 1),
      bin('b', 52.2, 0.1, ['batteries', 'textiles'], 0, 1),
      bin('c', 52.2, 0.1, [], 0, 1),
      bin('d', 52.2, 0.1, ['other'], 0, 1),
    ]),
  );
  const names = (chip: 'recycling' | 'glass' | 'batteries' | 'textiles') => data.bins.filter((b) => binMatchesChip(b, chip)).map((b) => b.id);
  assert.deepEqual(names('recycling'), ['a', 'b', 'c', 'd']);
  assert.deepEqual(names('glass'), ['a']);
  assert.deepEqual(names('batteries'), ['b']);
  assert.deepEqual(names('textiles'), ['b']);
});

test('snapping finds the nearest junction', () => {
  const g = parseMapData(gridMap(5)).graph;
  const s = snapToGraph(g, 52.2021, 0.1031);
  assert.ok(s);
  // Row 2, column 3 of a 5 x 5 grid is junction 13.
  assert.equal(s.node, 13);
  assert.ok(s.metres < 30);
});

test('nearest bins are ordered by walking distance, including the last bit to the bin', () => {
  const g = parseMapData(
    gridMap(5, [
      bin('far', 52.204, 0.104, ['glass'], 24, 0),
      bin('near', 52.2, 0.101, ['glass'], 1, 0),
      bin('nearButOffStreet', 52.2, 0.1015, ['glass'], 1, 400), // close on the map but a long way from the street
      bin('wrongKind', 52.2, 0.1, ['textiles'], 0, 0),
    ]),
  );
  const hits = nearestBins(g.graph, 0, g.bins, (b) => binMatchesChip(b, 'glass'), 3);
  assert.deepEqual(hits.map((h) => g.bins[h.index].id), ['near', 'nearButOffStreet', 'far']);
  assert.ok(hits[0].metres > 60 && hits[0].metres < 80, 'one block east is about 68 m');
  assert.ok(Math.abs(hits[1].metres - (hits[0].metres + 400)) < 0.001);
  // The start offset (you are standing 25 m from the junction) is added to everything.
  const shifted = nearestBins(g.graph, 0, g.bins, (b) => binMatchesChip(b, 'glass'), 1, 25);
  assert.ok(Math.abs(shifted[0].metres - (hits[0].metres + 25)) < 0.001);
  assert.deepEqual(nearestBins(g.graph, 0, g.bins, (b) => binMatchesChip(b, 'batteries'), 3), []);
});

test('A* finds the same shortest route as Dijkstra, looking at fewer junctions', () => {
  const g = parseMapData(gridMap(20)).graph;
  let seed = 12345;
  const next = (m: number) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % m;
  };
  let astarTotal = 0;
  let dijkstraTotal = 0;
  for (let i = 0; i < 40; i++) {
    const a = next(400);
    const b = next(400);
    const astar = shortestPath(g, a, b, true);
    const dijk = shortestPath(g, a, b, false);
    assert.ok(astar && dijk);
    assert.ok(Math.abs(astar.metres - dijk.metres) < 0.01, `route ${a} to ${b}`);
    assert.equal(astar.nodes[0], a);
    assert.equal(astar.nodes[astar.nodes.length - 1], b);
    astarTotal += astar.expanded;
    dijkstraTotal += dijk.expanded;
  }
  assert.ok(astarTotal < dijkstraTotal, `A* looked at ${astarTotal}, Dijkstra at ${dijkstraTotal}`);
  const same = shortestPath(g, 7, 7);
  assert.ok(same);
  assert.equal(same.metres, 0);
  assert.deepEqual(same.nodes, [7]);
  assert.equal(shortestPath(g, 0, 999), null);
});

test('no route when the streets do not join up', () => {
  const raw = gridMap(2);
  raw.edges = raw.edges.filter((e) => !(e[0] === 0 || e[1] === 0)); // cut junction 0 off
  const g = parseMapData(raw).graph;
  assert.equal(shortestPath(g, 0, 3), null);
  assert.deepEqual(nearestBins(g, 0, [], () => true, 3), []);
});

test('a route is drawn along the bends of each street piece, in the right order either way', () => {
  const raw: RawMapData = {
    v: 1, credit: '', licence: '', dataDate: '', box: [], scale: 100000,
    nodes: [5220000, 10000, 5220000, 10200], // junction 0 and junction 1, 0.002 degrees apart
    // one bend on the way: 0.0005 degrees north and 0.001 east of the first junction
    edges: [[0, 1, 150, [50, 100]]],
    bins: [],
  };
  const g = parseMapData(raw).graph;
  const there = pathCoordinates(g, [0, 1]);
  assert.equal(there.length, 3);
  assert.ok(Math.abs(there[1].lat - 52.2005) < 1e-9 && Math.abs(there[1].lon - 0.101) < 1e-9);
  const back = pathCoordinates(g, [1, 0]);
  assert.equal(back.length, 3);
  assert.deepEqual(back[1], there[1]);
  assert.deepEqual(back[0], there[2]);
  assert.deepEqual(back[2], there[0]);
  assert.deepEqual(pathCoordinates(g, []), []);
});

import { describeBenchmark, routeBenchmark } from '../src/logic/routeBenchmark';

test('the benchmark runs both methods on the same trips and they always agree', () => {
  const g = parseMapData(gridMap(15)).graph;
  let clock = 0;
  const r = routeBenchmark(g, [0, 14, 100, 150, 224, 77, 33], 30, () => (clock += 1));
  assert.ok(r.trips > 0 && r.trips <= 30);
  assert.equal(r.disagreements, 0);
  assert.ok(r.astarJunctions < r.dijkstraJunctions);
  assert.equal(r.astarMs, r.trips); // the fake clock ticks once per call: one tick per method per trip
  assert.ok(r.longestMetres > 500);
  assert.match(describeBenchmark(r), /^\[map\] benchmark, \d+ bin-to-bin trips/);
  assert.equal(describeBenchmark(routeBenchmark(g, [3], 10, () => 0)), '[map] benchmark: no trips');
});
