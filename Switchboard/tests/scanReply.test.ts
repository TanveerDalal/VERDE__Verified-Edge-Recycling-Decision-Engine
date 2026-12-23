import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SCAN_FOOTER, cleanScanResult, scanReply } from '../src/scanReply';

// This is the text the Pi's photo_reply() makes for the same result (checked against Pi/whatsapp_webhook.py),
// with the phone's footer and follow-up line.
const RESULT = {
  label: 'Batteries or electricals',
  confidence: 0.94,
  uncertain: false,
  bin: 'Special collection point',
  steps: ['Do not put it in household recycling or general waste', 'Take batteries to a shop or council battery collection point'],
  warnings: ['Damaged or lithium batteries can cause fires, so tape the terminals and keep them dry'],
  why_it_matters: 'Batteries and electronics contain hazardous and valuable materials that need specialist recycling.',
};

test('a sure scan has the same layout as the Pi\'s, ending with the phone footer', () => {
  const r = cleanScanResult(RESULT)!;
  assert.equal(
    scanReply(r),
    [
      '\u267B\uFE0F Batteries or electricals (94% sure)',
      'Put it in: Special collection point',
      '',
      'What to do:',
      '1. Do not put it in household recycling or general waste',
      '2. Take batteries to a shop or council battery collection point',
      '',
      'Watch out:',
      '\u2022 Damaged or lithium batteries can cause fires, so tape the terminals and keep them dry',
      '',
      'Batteries and electronics contain hazardous and valuable materials that need specialist recycling.',
      '',
      'Send another photo, or ask me where something goes.',
      '',
      SCAN_FOOTER,
    ].join('\n'),
  );
});

test('an unsure scan says so, offers the best guess, and still ends with the footer', () => {
  const r = cleanScanResult({ ...RESULT, confidence: 0.41, uncertain: true })!;
  const text = scanReply(r);
  assert.ok(text.startsWith("I'm not very sure what this is (my best guess is Batteries or electricals, 41%)."));
  assert.ok(text.endsWith(SCAN_FOOTER));
  assert.ok(!text.includes('Put it in'));
});

test('results that are not usable are refused', () => {
  assert.equal(cleanScanResult(null), null);
  assert.equal(cleanScanResult('x'), null);
  assert.equal(cleanScanResult({ confidence: 0.9 }), null);
  assert.equal(cleanScanResult({ label: '   ' }), null);
});

test('missing optional parts are left out instead of printed as "undefined"', () => {
  const text = scanReply(cleanScanResult({ label: 'Glass' })!);
  assert.ok(!text.includes('undefined') && !text.includes('null') && !text.includes('NaN'));
  assert.ok(text.startsWith('\u267B\uFE0F Glass\n'));
});
