import assert from 'node:assert/strict';
import { test } from 'node:test';
import { base64ToBytes } from '../src/logic/base64';
import { buildLocalResult } from '../src/logic/localAdvice';
import { toScanReport } from '../src/logic/scanReport';

test('the report holds only what the WhatsApp reply needs', () => {
  const full = buildLocalResult('special', 0.94, { special: 0.94, general: 0.06 });
  const report = toScanReport(full);
  assert.deepEqual(Object.keys(report).sort(), ['bin', 'confidence', 'label', 'steps', 'uncertain', 'warnings', 'why_it_matters']);
  assert.equal(report.label, 'Batteries or electricals');
  assert.equal(report.bin, 'Special collection point');
  assert.equal(report.uncertain, false);
  assert.ok(report.steps.length > 0 && report.steps.length <= 5);
});

test('an unsure result is passed on as unsure', () => {
  assert.equal(toScanReport(buildLocalResult('glass', 0.4, { glass: 0.4 })).uncertain, true);
});

test('empty or missing parts become empty text, never null or undefined strings', () => {
  const r = toScanReport({});
  assert.deepEqual(r, { label: '', confidence: null, uncertain: false, bin: '', steps: [], warnings: [], why_it_matters: '' });
});

test('base64 turns back into the same bytes', () => {
  assert.deepEqual([...base64ToBytes('/9j/4AAQ')], [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  assert.deepEqual([...base64ToBytes('')], []);
});
