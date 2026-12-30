import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, migrateSettings } from '../src/logic/settingsDefaults';
import { ADDRESS_TEXT, formatPostcode, hasAddress, isUkPostcode } from '../src/logic/personalAddress';

test('postcodes are tidied to the usual form', () => {
  assert.equal(formatPostcode('cb11aa'), 'CB1 1AA');
  assert.equal(formatPostcode('  cb1   1aa '), 'CB1 1AA');
  assert.equal(formatPostcode('CB1 1AA'), 'CB1 1AA');
  assert.equal(formatPostcode('m11ae'), 'M1 1AE');
  assert.equal(formatPostcode('sw1a2aa'), 'SW1A 2AA');
  assert.equal(formatPostcode('cb1'), 'CB1');
  assert.equal(formatPostcode(''), '');
});

test('real-looking UK postcodes pass, others get the note', () => {
  for (const ok of ['CB1 1AA', 'cb2 8pq', 'M1 1AE', 'SW1A 2AA', 'EC1A 1BB', 'W1A 0AX', 'B33 8TH', 'GIR 0AA', 'cb11aa']) {
    assert.equal(isUkPostcode(ok), true, ok);
  }
  for (const bad of ['', '12345', 'CB1', 'CB1 1A', 'CB1 1AAA', 'hello', 'ABC DEF', '1AA CB1']) {
    assert.equal(isUkPostcode(bad), false, bad);
  }
});

test('the wording for the address is the approved wording', () => {
  assert.equal(ADDRESS_TEXT.line1Hint, 'House number and street');
  assert.equal(ADDRESS_TEXT.postcodeHint, 'e.g. CB1 1AA');
  assert.equal(ADDRESS_TEXT.postcodeBad, "That doesn't look like a UK postcode. Check it and try again.");
  assert.equal(ADDRESS_TEXT.privacy, 'Your address is kept on this phone only. Verde does not send it anywhere.');
});

test('an address counts as filled when any part has something in it', () => {
  const empty = { line1: '', line2: '', town: '', county: '', postcode: '' };
  assert.equal(hasAddress(empty), false);
  assert.equal(hasAddress({ ...empty, line1: '  ' }), false);
  assert.equal(hasAddress({ ...empty, postcode: 'CB1 1AA' }), true);
  assert.equal(hasAddress({ ...empty, county: 'Cambridgeshire' }), true);
});

test('settings start with an empty address, and older saved settings load with one', () => {
  assert.equal(DEFAULTS.addressLine1, '');
  assert.equal(DEFAULTS.addressPostcode, '');
  const old = { ...DEFAULTS, userName: 'Tan' } as Record<string, unknown>;
  for (const k of ['addressLine1', 'addressLine2', 'addressTown', 'addressCounty', 'addressPostcode']) delete old[k];
  const next = migrateSettings(old as Parameters<typeof migrateSettings>[0]);
  assert.equal(next.userName, 'Tan');
  assert.equal(next.addressTown, '');
  assert.equal(next.addressPostcode, '');
});
