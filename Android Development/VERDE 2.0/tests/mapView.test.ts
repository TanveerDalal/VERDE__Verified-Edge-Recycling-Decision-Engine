import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldPixel } from '../src/logic/geo';
import { parseMapData, type RawMapData } from '../src/logic/mapData';
import { MAX_DRAWN_EDGES, streetPath } from '../src/logic/mapLines';
import { clampZoom, fromScreen, panned, tilesFor, tileUrl, toScreen, type MapView } from '../src/logic/mapView';

const view: MapView = { lat: 52.2053, lon: 0.1218, zoom: 15, width: 400, height: 600 };

test('the centre of the map is in the middle of the map area', () => {
  const c = toScreen(view, view.lat, view.lon);
  assert.ok(Math.abs(c.x - 200) < 1e-6 && Math.abs(c.y - 300) < 1e-6);
  const back = fromScreen(view, 123, 456);
  const again = toScreen(view, back.lat, back.lon);
  assert.ok(Math.abs(again.x - 123) < 1e-6 && Math.abs(again.y - 456) < 1e-6);
});

test('north is up and east is right', () => {
  const north = toScreen(view, view.lat + 0.001, view.lon);
  const east = toScreen(view, view.lat, view.lon + 0.001);
  assert.ok(north.y < 300 && Math.abs(north.x - 200) < 1e-6);
  assert.ok(east.x > 200 && Math.abs(east.y - 300) < 1e-6);
});

test('dragging the map moves what is under your finger by the same amount', () => {
  const before = toScreen(view, 52.206, 0.123);
  const c = panned(view, 100, -40);
  const after = toScreen({ ...view, lat: c.lat, lon: c.lon }, 52.206, 0.123);
  assert.ok(Math.abs(after.x - (before.x + 100)) < 1e-6);
  assert.ok(Math.abs(after.y - (before.y - 40)) < 1e-6);
});

test('zoom stays inside the allowed range', () => {
  assert.equal(clampZoom(3, 14, 18), 14);
  assert.equal(clampZoom(25, 14, 18), 18);
  assert.equal(clampZoom(15.4, 14, 18), 15);
});

test('the map pictures cover the map area and a margin, with no gaps', () => {
  const tiles = tilesFor(view, 256);
  assert.equal(new Set(tiles.map((t) => t.key)).size, tiles.length);
  assert.ok(tiles.length >= 20 && tiles.length <= 40, `got ${tiles.length}`);
  // The picture holding the centre point is there, and the centre falls inside it.
  const c = worldPixel(view.lat, view.lon, view.zoom);
  const cx = Math.floor(c.x / 256);
  const cy = Math.floor(c.y / 256);
  const hit = tiles.find((t) => t.x === cx && t.y === cy);
  assert.ok(hit);
  assert.ok(hit.left <= 200 && 200 < hit.left + 256);
  assert.ok(hit.top <= 300 && 300 < hit.top + 256);
  // Neighbouring pictures sit exactly 256 pixels apart.
  const right = tiles.find((t) => t.x === cx + 1 && t.y === cy);
  assert.ok(right);
  assert.ok(Math.abs(right.left - hit.left - 256) < 1e-6);
  // The pictures reach past every edge of the map area.
  assert.ok(Math.min(...tiles.map((t) => t.left)) <= -256 + 1e-6 + 0);
  assert.ok(Math.max(...tiles.map((t) => t.left + 256)) >= 400 + 256 - 1e-6);
  assert.ok(Math.min(...tiles.map((t) => t.top)) <= -256 + 1e-6);
  assert.ok(Math.max(...tiles.map((t) => t.top + 256)) >= 600 + 256 - 1e-6);
});

test('tile addresses are filled in', () => {
  assert.equal(tileUrl('https://tile.openstreetmap.org/{z}/{x}/{y}.png', 15, 16384, 10900), 'https://tile.openstreetmap.org/15/16384/10900.png');
});

function gridRaw(n: number): RawMapData {
  const scale = 100000;
  const nodes: number[] = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) nodes.push(Math.round((52.2 + r * 0.001) * scale), Math.round((0.1 + c * 0.001) * scale));
  const edges: RawMapData['edges'] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (c + 1 < n) edges.push([r * n + c, r * n + c + 1, 68]);
      if (r + 1 < n) edges.push([r * n + c, (r + 1) * n + c, 111]);
    }
  }
  return { v: 1, credit: '', licence: '', dataDate: '', box: [], scale, nodes, edges, bins: [] };
}

test('the Lines view draws the streets in view, and nothing when the map is looking elsewhere', () => {
  const g = parseMapData(gridRaw(4)).graph;
  const here: MapView = { lat: 52.2015, lon: 0.1015, zoom: 17, width: 400, height: 600 };
  const d = streetPath(g, here, 256, 256);
  assert.equal((d.match(/M/g) ?? []).length, g.edges.length);
  assert.ok(d.startsWith('M'));
  const away: MapView = { ...here, lat: 52.3, lon: 0.4 };
  assert.equal(streetPath(g, away, 256, 256), '');
  // The offset shifts every coordinate.
  const a = streetPath(g, here, 256, 0).match(/-?\d+\.\d/g) ?? [];
  const b = streetPath(g, here, 256, 10).match(/-?\d+\.\d/g) ?? [];
  assert.equal(a.length, b.length);
  assert.ok(Math.abs(Number(b[0]) - Number(a[0]) - 10) < 0.11);
});

test('a street piece with a bend is drawn through the bend', () => {
  const raw = gridRaw(2);
  raw.edges = [[0, 1, 90, [30, 40]]];
  const g = parseMapData(raw).graph;
  const d = streetPath(g, { lat: 52.2, lon: 0.1005, zoom: 17, width: 400, height: 600 }, 256, 0);
  assert.equal((d.match(/L/g) ?? []).length, 2); // the bend, then the far end
  assert.ok(MAX_DRAWN_EDGES >= 5000);
});

import { fitView } from '../src/logic/mapView';

test('fitting two points picks a zoom where both are on screen', () => {
  const a = { lat: 52.2, lon: 0.1 };
  const b = { lat: 52.204, lon: 0.108 };
  const f = fitView([a, b], 400, 600, 40, 14, 18);
  for (const p of [a, b]) {
    const s = toScreen({ ...f, width: 400, height: 600 }, p.lat, p.lon);
    assert.ok(s.x >= 40 && s.x <= 360 && s.y >= 40 && s.y <= 560);
  }
  // One zoom closer would push a point off the edge.
  if (f.zoom < 18) {
    const closer = { ...f, zoom: f.zoom + 1, width: 400, height: 600 };
    const off = [a, b].some((p) => {
      const s = toScreen(closer, p.lat, p.lon);
      return s.x < 40 || s.x > 360 || s.y < 40 || s.y > 560;
    });
    assert.ok(off);
  }
  // Two points very far apart fall back to the widest zoom, and one point gives the closest.
  assert.equal(fitView([a, { lat: 52.5, lon: 0.5 }], 400, 600, 40, 14, 18).zoom, 14);
  assert.equal(fitView([a], 400, 600, 40, 14, 18).zoom, 18);
});
