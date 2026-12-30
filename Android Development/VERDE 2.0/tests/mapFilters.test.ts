import assert from 'node:assert/strict';
import { test } from 'node:test';
import { binMatchesChip, type BinKind, type MapBin } from '../src/logic/mapData';
import {
  buttonText,
  FILTERS,
  filterCounts,
  isFiltered,
  isOpenToEveryone,
  matchesFilter,
} from '../src/logic/mapFilters';

let n = 0;
function bin(kinds: BinKind[], extra: Partial<MapBin> = {}): MapBin {
  n += 1;
  return { id: `b${n}`, lat: 52.2, lon: 0.12, kinds, centre: false, node: 0, nodeMetres: 0, ...extra };
}

const BINS = [
  bin(['glass']),
  bin(['glass', 'textiles']),
  bin(['textiles'], { access: 'customers' }),
  bin(['batteries']),
  bin(['other']),
  bin(['other', 'glass'], { access: 'private' }),
  bin([], {}), // does not say what it takes
  bin(['other'], { centre: true, name: 'Milton tip' }),
];

test('the choices are the six we promised, in order', () => {
  assert.deepEqual(FILTERS.map((f) => f.id), ['recycling', 'glass', 'textiles', 'batteries', 'other', 'centres']);
  assert.equal(FILTERS[0].label, 'All recycling points');
  assert.equal(new Set(FILTERS.map((f) => f.id)).size, FILTERS.length);
});

test('each kind shows only the points that take it; All shows everything, even points that do not say', () => {
  const ids = (chip: Parameters<typeof binMatchesChip>[1]) => BINS.filter((b) => binMatchesChip(b, chip)).length;
  assert.equal(ids('recycling'), 8);
  assert.equal(ids('glass'), 3);
  assert.equal(ids('textiles'), 2);
  assert.equal(ids('batteries'), 1);
  assert.equal(ids('other'), 3);
  assert.equal(ids('centres'), 1);
});

test('"open to everyone only" hides points with an access tag', () => {
  assert.equal(isOpenToEveryone(bin(['glass'])), true);
  assert.equal(isOpenToEveryone(bin(['glass'], { access: 'customers' })), false);
  assert.equal(isOpenToEveryone(bin(['glass'], { access: 'permit' })), false);
  const textilesPublic = BINS.filter((b) => matchesFilter(b, 'textiles', true));
  assert.equal(textilesPublic.length, 1);
  assert.equal(BINS.filter((b) => matchesFilter(b, 'recycling', true)).length, 6);
});

test('counts follow the switch', () => {
  const all = filterCounts(BINS, false);
  assert.deepEqual(all, { recycling: 8, glass: 3, textiles: 2, batteries: 1, other: 3, centres: 1 });
  const pub = filterCounts(BINS, true);
  assert.deepEqual(pub, { recycling: 6, glass: 2, textiles: 1, batteries: 1, other: 2, centres: 1 });
});

test('the corner button says what is chosen', () => {
  assert.equal(isFiltered('recycling', false), false);
  assert.equal(buttonText('recycling', false), 'Filter');
  assert.equal(buttonText('textiles', false), 'Filter: Textiles');
  assert.equal(buttonText('centres', false), 'Filter: Recycling centres');
  assert.equal(buttonText('recycling', true), 'Filter: Open to everyone');
  assert.equal(buttonText('glass', true), 'Filter: Glass, public');
  assert.equal(isFiltered('glass', false), true);
});
