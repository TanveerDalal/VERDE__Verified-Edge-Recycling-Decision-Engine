import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { MapBin } from '../src/logic/mapData';
import { accessText, batteryNote, binTitle, BATTERY_NOTE, hoursText, reportUrl, sourceText, takesText } from '../src/logic/mapText';
import { clockText, openStatus, parseHours } from '../src/logic/openingHours';

const base: MapBin = { id: 'n1', lat: 52.2, lon: 0.1, kinds: [], centre: false, node: 0, nodeMetres: 0 };
const bin = (extra: Partial<MapBin>): MapBin => ({ ...base, ...extra });

// 2026-12-23 is a Wednesday. The Date is built in local time, which is how the app reads the phone's clock.
const wed = (h: number, m = 0) => new Date(2026, 11, 23, h, m);
const sat = (h: number, m = 0) => new Date(2026, 11, 26, h, m);
const sun = (h: number, m = 0) => new Date(2026, 11, 27, h, m);

test('times read aloud', () => {
  assert.equal(clockText(9 * 60), '9 am');
  assert.equal(clockText(16 * 60 + 30), '4:30 pm');
  assert.equal(clockText(12 * 60), 'midday');
  assert.equal(clockText(0), 'midnight');
  assert.equal(clockText(1440), 'midnight');
});

test('open now: the Milton style "09:00-16:00" every day', () => {
  assert.deepEqual(openStatus('09:00-16:00', wed(10)), { state: 'open', text: 'Open now, closes 4 pm' });
  assert.deepEqual(openStatus('09:00-16:00', wed(8, 30)), { state: 'closed', text: 'Closed, opens 9 am' });
  assert.deepEqual(openStatus('09:00-16:00', wed(16)), { state: 'closed', text: 'Closed, opens tomorrow 9 am' });
  assert.deepEqual(openStatus('09:00-16:00', wed(15, 59)), { state: 'open', text: 'Open now, closes 4 pm' });
});

test('open now: all day, every day', () => {
  assert.deepEqual(openStatus('24/7', wed(3)), { state: 'open', text: 'Open 24 hours' });
  // "Mo-Su,PH 00:00-00:00": every day is covered, so public holidays add nothing.
  assert.deepEqual(openStatus('Mo-Su,PH 00:00-00:00', sun(23, 30)), { state: 'open', text: 'Open 24 hours' });
});

test('open now: different days and later rules replace earlier ones', () => {
  const h = 'Mo-Fr 08:00-18:00; Sa 09:00-13:00; Su off';
  assert.equal(openStatus(h, wed(9)).text, 'Open now, closes 6 pm');
  assert.equal(openStatus(h, sat(14)).text, 'Closed, opens Mon 8 am');
  assert.deepEqual(openStatus(h, sun(10)), { state: 'closed', text: 'Closed, opens tomorrow 8 am' });
  assert.equal(openStatus(h, sat(10)).text, 'Open now, closes 1 pm');
  assert.equal(openStatus('Mo-Su 09:00-17:00; Sa 10:00-12:00', sat(14)).state, 'closed');
  assert.equal(openStatus('Mo,We,Fr 10:00-12:00,14:00-16:00', wed(13)).text, 'Closed, opens 2 pm');
});

test('open now: a night that runs past midnight', () => {
  assert.equal(openStatus('Mo-Su 20:00-02:00', wed(23)).state, 'open');
  assert.equal(openStatus('Mo-Su 20:00-02:00', wed(1)).state, 'open');
  assert.equal(openStatus('Mo-Su 20:00-02:00', wed(2, 30)).state, 'closed');
});

test('open now: anything we do not fully understand is unknown, never a guess', () => {
  for (const h of ['sunrise-sunset', 'Mo-Fr 08:00-18:00; PH off', 'Mo-Fr,PH 08:00-18:00', 'by appointment', 'Mo-Su 9am-5pm', 'Jan-Mar Mo-Su 09:00-17:00', '']) {
    assert.deepEqual(openStatus(h, wed(12)), { state: 'unknown', text: '' }, h);
  }
  assert.deepEqual(openStatus(undefined, wed(12)), { state: 'unknown', text: '' });
  assert.equal(parseHours('Mo-Fr 08:00-18:00')?.[5].length, 0); // Saturday is not open
});

test('card wording', () => {
  assert.equal(binTitle(bin({})), 'Recycling point');
  assert.equal(binTitle(bin({ centre: true })), 'Recycling centre');
  assert.equal(binTitle(bin({ name: 'Milton Recycling Centre', centre: true })), 'Milton Recycling Centre');

  assert.equal(takesText(bin({})), "What it takes isn't recorded.");
  assert.equal(takesText(bin({ kinds: ['glass'] })), 'Glass');
  assert.equal(takesText(bin({ kinds: ['glass', 'textiles', 'other'] })), 'Glass, textiles, other recycling');

  assert.equal(sourceText(bin({ year: 2025 })), 'From OpenStreetMap · last updated 2025');
  assert.equal(sourceText(bin({})), 'From OpenStreetMap');

  assert.equal(accessText(bin({})), undefined);
  assert.equal(accessText(bin({ access: 'customers' })), 'Customers only');
  assert.equal(accessText(bin({ access: 'private' })), 'Private, not open to the public');

  assert.equal(batteryNote(bin({ kinds: ['glass'] })), undefined);
  assert.equal(batteryNote(bin({ kinds: ['batteries'] })), BATTERY_NOTE);
  assert.equal(BATTERY_NOTE, 'Batteries never go in a household bin. Check this one is open to the public.');
});

test('hours line: understood hours say open or closed, other hours are printed as written, no hours say nothing', () => {
  assert.equal(hoursText(bin({}), wed(10)), undefined);
  assert.equal(hoursText(bin({ hours: '09:00-16:00' }), wed(10)), 'Open now, closes 4 pm');
  assert.equal(hoursText(bin({ hours: 'by appointment' }), wed(10)), 'Hours: by appointment');
});

test('the report link opens OpenStreetMap at the bin', () => {
  assert.equal(reportUrl(bin({ lat: 52.2, lon: 0.1 })), 'https://www.openstreetmap.org/?mlat=52.2&mlon=0.1#map=19/52.2/0.1');
});
