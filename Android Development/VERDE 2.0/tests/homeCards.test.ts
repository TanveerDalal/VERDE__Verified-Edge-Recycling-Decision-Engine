import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapCardText, pinsForCard, scansTile, streakTile } from '../src/logic/homeCards';
import { parseLastSpot } from '../src/logic/lastSpot';
import type { MapBin } from '../src/logic/mapData';

const BOX = [52.15, 0.05, 52.25, 0.2];
const bin = (id: string, lat: number, lon: number, name?: string): MapBin => ({
  id, lat, lon, kinds: ['glass'], name, centre: false, node: 0, nodeMetres: 0,
});
const at = (d: number, h = 12) => new Date(2026, 11, d, h).getTime();
const NOW = at(30, 14);

test('map card without a spot: pins and a Find nearest button, no made-up distance', () => {
  const t = mapCardText(null);
  assert.equal(t.heading, 'Recycling points near you');
  assert.equal(t.button, 'Find nearest');
  assert.equal(t.detail, undefined);
  assert.match(t.line, /Tell the map where you are/);
});

test('map card with a spot: the nearest point, a real walk text and Go', () => {
  const t = mapCardText({ bin: bin('a', 52.2, 0.12, "Sainsbury's car park"), metres: 350 });
  assert.equal(t.heading, 'Nearest recycling point');
  assert.equal(t.line, "Sainsbury's car park");
  assert.equal(t.detail, '350 m · 4 min walk');
  assert.equal(t.button, 'Go');
  assert.equal(mapCardText({ bin: bin('b', 52.2, 0.12), metres: 900 }).line, 'Recycling point');
});

test('the little map shows only the pins closest to its middle', () => {
  const bins = [bin('far', 52.24, 0.19), bin('near', 52.2, 0.12), bin('mid', 52.21, 0.13)];
  assert.deepEqual(pinsForCard(bins, { lat: 52.2, lon: 0.12 }, 2).map((b) => b.id), ['near', 'mid']);
  assert.equal(pinsForCard(bins, { lat: 52.2, lon: 0.12 }, 10).length, 3);
});

test('a saved spot is used only when it is a real place inside the map area', () => {
  assert.deepEqual(parseLastSpot({ lat: 52.2, lon: 0.12 }, BOX), { lat: 52.2, lon: 0.12 });
  assert.equal(parseLastSpot({ lat: 51, lon: 0.12 }, BOX), null);
  assert.equal(parseLastSpot({ lat: '52.2', lon: 0.12 }, BOX), null);
  assert.equal(parseLastSpot({ lat: NaN, lon: 0.12 }, BOX), null);
  assert.equal(parseLastSpot(null, BOX), null);
  // Home reads it before the map data is loaded, so the box check is left for later.
  assert.deepEqual(parseLastSpot({ lat: 51, lon: 0.12 }), { lat: 51, lon: 0.12 });
  assert.equal(parseLastSpot('x', BOX), null);
});

test('scans tile uses the real month count and says what to do with none', () => {
  assert.deepEqual(scansTile({ total: 0, thisMonth: 0 }), { big: '0', unit: 'scans this month', small: 'Scan an item to start' });
  assert.deepEqual(scansTile({ total: 5, thisMonth: 1 }), { big: '1', unit: 'scan this month', small: 'Tap to see them' });
  assert.equal(scansTile({ total: 20, thisMonth: 14 }).big, '14');
});

test('streak tile: starts, keeps going, or asks for a scan today', () => {
  assert.equal(streakTile([], { total: 0, streak: 0 }, NOW).small, 'Scan an item to start your streak');
  const old = [{ at: at(20) }];
  assert.equal(streakTile(old, { total: 1, streak: 0 }, NOW).small, 'Scan today to start a new streak');
  const yesterday = [{ at: at(29) }, { at: at(28) }];
  const y = streakTile(yesterday, { total: 2, streak: 2 }, NOW);
  assert.equal(y.big, '2');
  assert.equal(y.small, 'Scan today to keep it going');
  const today = [{ at: at(30, 9) }, { at: at(29) }];
  assert.equal(streakTile(today, { total: 2, streak: 2 }, NOW).small, 'You scanned today');
});
