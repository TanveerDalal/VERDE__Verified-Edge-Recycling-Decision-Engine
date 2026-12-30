import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type BinDaysSetup, makeSetup, skipCollection } from '../src/logic/binDays';
import { binList, HOLIDAY_NOTE, holidayNote, homeBinCard, tileBin } from '../src/logic/homeBinDay';

const D = (year: number, month: number, day: number) => ({ year, month, day });
// Thursday collections, black bin first on Thursday 31 December 2026, food caddy every week.
const SETUP: BinDaysSetup = makeSetup(4, 'black', D(2026, 12, 31), true);

test('bins are listed in plain words', () => {
  assert.equal(binList(['black']), 'black bin');
  assert.equal(binList(['black', 'food']), 'black bin and food caddy');
  assert.equal(binList(['blue', 'green', 'food']), 'blue bin, green bin and food caddy');
  assert.equal(binList([]), '');
});

test('the Christmas note shows from 15 December to 10 January only', () => {
  assert.equal(holidayNote(D(2026, 12, 14)), null);
  assert.equal(holidayNote(D(2026, 12, 15)), HOLIDAY_NOTE);
  assert.equal(holidayNote(D(2027, 1, 10)), HOLIDAY_NOTE);
  assert.equal(holidayNote(D(2027, 1, 11)), null);
  assert.equal(holidayNote(D(2026, 7, 1)), null);
});

test('not set up: the card asks to set up and opens Bin days', () => {
  const c = homeBinCard(null, D(2026, 12, 30));
  assert.equal(c.state, 'setup');
  assert.equal(c.kicker, 'BIN DAYS');
  assert.equal(c.title, 'Set up your bin days');
  assert.equal(c.sub, 'Tell Verde your collection day.');
  assert.equal(c.first, null);
});

test('set up: tomorrow\'s bins, the one after, and the Christmas note', () => {
  const c = homeBinCard(SETUP, D(2026, 12, 30));
  assert.equal(c.state, 'next');
  assert.equal(c.kicker, 'TOMORROW');
  assert.equal(c.title, 'Black bin and food caddy go out');
  assert.match(c.sub, /^After that: blue bin.*food caddy, Thursday 7 January$/);
  assert.equal(c.note, HOLIDAY_NOTE);
  assert.equal(c.first, 'black');
});

test('one bin goes out; a later date is written out in full', () => {
  const plain = makeSetup(4, 'black', D(2026, 6, 4), false);
  const c = homeBinCard(plain, D(2026, 6, 1));
  assert.equal(c.kicker, 'THURSDAY 4 JUNE');
  assert.equal(c.title, 'Black bin goes out');
  assert.equal(c.note, null);
  assert.equal(homeBinCard(plain, D(2026, 6, 4)).kicker, 'TODAY');
});

test('a skipped collection is passed over', () => {
  const skipped = skipCollection(SETUP, D(2026, 12, 31));
  const c = homeBinCard(skipped, D(2026, 12, 30));
  assert.equal(c.kicker, 'THURSDAY 7 JANUARY');
  assert.match(c.title, /^Blue bin/);
  assert.equal(c.first, 'blue');
});

test('tile colours: black is general waste, blue is recycling, green and food use the food/garden colour', () => {
  assert.equal(tileBin('black'), 'general');
  assert.equal(tileBin('blue'), 'recycling');
  assert.equal(tileBin('green'), 'food');
  assert.equal(tileBin('food'), 'food');
});
