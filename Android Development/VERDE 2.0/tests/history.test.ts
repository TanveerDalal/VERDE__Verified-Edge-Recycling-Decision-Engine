import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addNote,
  addScan,
  computeStats,
  formatWhen,
  makeReport,
  MAX_NOTES,
  MAX_SCANS,
  findScan,
  historyQuestions,
  recordFromOutcome,
  removeScan,
  sanitizeActivity,
  type ScanRecord,
} from '../src/logic/history';

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m, d, h, min).getTime();

function scan(when: number, bin: ScanRecord['bin'] = 'recycling'): ScanRecord {
  return { id: String(when), at: when, classId: 'plastic', label: 'Plastic', bin, confidence: 0.9, uncertain: false, source: 'phone' };
}

test('a scan result becomes one history entry with its class and bin', () => {
  const rec = recordFromOutcome(
    { result: { label: 'Glass', confidence: 0.83, uncertain: false }, roundTripMs: 400, photoUri: 'file:///cache/p.jpg', source: 'phone' },
    1000,
  );
  assert.equal(rec.classId, 'glass');
  assert.equal(rec.bin, 'glass');
  assert.equal(rec.confidence, 0.83);
  assert.equal(rec.source, 'phone');
  assert.equal(rec.photoUri, 'file:///cache/p.jpg');
});

test("the Pi's last-scan address is not kept, because it always shows the newest photo", () => {
  const rec = recordFromOutcome({ result: { label: 'Metal' }, roundTripMs: 1, photoUri: 'http://pi/last_scan?t=1' }, 1000);
  assert.equal(rec.photoUri, undefined);
  assert.equal(rec.source, 'pi');
  assert.equal(rec.confidence, null);
});

test('history keeps the newest first and never more than the limit', () => {
  let list: ScanRecord[] = [];
  for (let i = 0; i < MAX_SCANS + 5; i++) list = addScan(list, scan(i));
  assert.equal(list.length, MAX_SCANS);
  assert.equal(list[0]!.at, MAX_SCANS + 4);
  const notes = Array.from({ length: MAX_NOTES + 3 }).reduce<number[]>((acc, _, i) => addNote(acc, i), []);
  assert.equal(notes.length, MAX_NOTES);
});

test('a report keeps what the person suggested and trims the note', () => {
  const r = makeReport('abc', 'glass', '  it is a jar  ', 5);
  assert.equal(r.scanId, 'abc');
  assert.equal(r.suggested, 'glass');
  assert.equal(r.note, 'it is a jar');
});

test('the streak counts days in a row, and stays alive until the end of the next day', () => {
  const now = at(2026, 11, 22, 14);
  const scans = [scan(at(2026, 11, 22, 9)), scan(at(2026, 11, 21, 20)), scan(at(2026, 11, 20, 8)), scan(at(2026, 11, 18, 8))];
  assert.equal(computeStats(scans, now).streak, 3);
  // not scanned today yet: yesterday's run still counts
  assert.equal(computeStats(scans.slice(1), now).streak, 2);
  // nothing for two days: the streak is over
  assert.equal(computeStats([scan(at(2026, 11, 19, 8))], now).streak, 0);
  assert.equal(computeStats([], now).streak, 0);
});

test('the numbers on the Activity score page', () => {
  const now = at(2026, 11, 22, 14);
  const scans = [scan(now), scan(at(2026, 11, 22, 8)), scan(at(2026, 11, 20, 8), 'general'), scan(at(2026, 10, 30, 8))];
  const s = computeStats(scans, now);
  assert.equal(s.total, 4);
  assert.equal(s.thisMonth, 3);
  assert.equal(s.keptOutOfGeneral, 0.75);
  assert.deepEqual(s.last7, [0, 0, 0, 0, 1, 0, 2]);
  assert.equal(computeStats([], now).keptOutOfGeneral, null);
});

test('times read as Today, Yesterday, or a date', () => {
  const now = at(2026, 11, 22, 14);
  assert.equal(formatWhen(at(2026, 11, 22, 9, 5), now), 'Today 09:05');
  assert.equal(formatWhen(at(2026, 11, 21, 18, 30), now), 'Yesterday 18:30');
  assert.equal(formatWhen(at(2026, 10, 3, 7, 0), now), '3 Nov 07:00');
});

test('saved history that is empty or damaged does not break the app', () => {
  assert.deepEqual(sanitizeActivity(null), { scans: [], reports: [], feedback: [] });
  assert.deepEqual(sanitizeActivity('nonsense'), { scans: [], reports: [], feedback: [] });
  const ok = scan(1);
  const cleaned = sanitizeActivity({ scans: [ok, { nope: true }, null], reports: 'x', feedback: [{ id: 'f', at: 1, text: 'hi' }, 7] });
  assert.deepEqual(cleaned.scans, [ok]);
  assert.deepEqual(cleaned.reports, []);
  assert.equal(cleaned.feedback.length, 1);
});

test('a scan can be found and deleted by id, and the rest stay in order', () => {
  const list = [scan(at(2026, 11, 30, 9)), scan(at(2026, 11, 29, 9)), scan(at(2026, 11, 28, 9))];
  assert.equal(findScan(list, list[1].id)?.id, list[1].id);
  assert.equal(findScan(list, 'nope'), undefined);
  assert.equal(findScan(list, undefined), undefined);
  assert.deepEqual(removeScan(list, list[1].id).map((s) => s.id), [list[0].id, list[2].id]);
  assert.equal(removeScan(list, 'nope').length, 3);
});

test('questions on a scan: three for most items, two for general waste', () => {
  assert.deepEqual(historyQuestions({ label: 'Glass', bin: 'glass' }), [
    'Where does glass go?',
    'How do I get glass ready for the bin?',
    'Where is the nearest place to take glass?',
  ]);
  assert.equal(historyQuestions({ label: 'Paper or cardboard', bin: 'recycling' })[0], 'Where does paper or cardboard go?');
  const general = historyQuestions({ label: 'General waste', bin: 'general' });
  assert.equal(general.length, 2);
  assert.ok(!general.some((q) => q.includes('nearest')));
});
