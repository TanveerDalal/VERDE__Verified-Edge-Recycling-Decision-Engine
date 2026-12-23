import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildChatPayload,
  buildScanPayload,
  cleanWhatsAppNumber,
  showNumber,
  whatsappLink,
} from '../src/logic/handoff';

test('a scan payload carries what the Result screen shows, in the shape the Pi expects', () => {
  const p = buildScanPayload({
    label: 'Glass',
    confidence: 0.88,
    uncertain: false,
    bin: 'Glass recycling',
    steps: ['Rinse the jar.', 'Take the lid off, then use a glass bank.'],
    warnings: [],
    why: 'Glass can be recycled again and again.',
  });
  assert.deepEqual(p, {
    kind: 'scan',
    result: {
      label: 'Glass',
      confidence: 0.88,
      uncertain: false,
      bin: 'Glass recycling',
      steps: ['Rinse the jar.', 'Take the lid off, then use a glass bank.'],
      warnings: [],
      why_it_matters: 'Glass can be recycled again and again.',
    },
  });
});

test('a scan payload leaves out confidence and why when there is none (type picked by hand)', () => {
  const p = buildScanPayload({ label: 'Metal', confidence: null, steps: ['Rinse it.'], why: '  ' });
  assert.equal('confidence' in p.result, false);
  assert.equal('why_it_matters' in p.result, false);
  assert.deepEqual(p.result.warnings, []);
});

test('a scan payload keeps to the Pi limits', () => {
  const long = 'x'.repeat(500);
  const p = buildScanPayload({
    label: long,
    confidence: 1.7,
    steps: [long, ' ', 'b', 'c', 'd', 'e', 'f'],
    warnings: ['1', '2', '3', '4'],
    why: long,
  });
  assert.equal(p.result.label.length, 80);
  assert.equal(p.result.confidence, 1);
  assert.equal(p.result.steps.length, 5);
  assert.equal(p.result.steps[0]!.length, 300);
  assert.equal(p.result.warnings.length, 3);
  assert.equal(p.result.why_it_matters!.length, 400);
});

test('a chat payload sends the last six messages and needs at least one question from the person', () => {
  assert.equal(buildChatPayload([{ from: 'verde', text: 'Hi! I am Verde.' }]), null);
  const lines = Array.from({ length: 9 }, (_, i) => ({
    from: (i % 2 === 0 ? 'user' : 'verde') as 'user' | 'verde',
    text: `m${i}`,
  }));
  const p = buildChatPayload(lines)!;
  assert.equal(p.messages.length, 6);
  assert.equal(p.messages[0]!.text, 'm3');
  assert.equal(p.messages[5]!.text, 'm8');
});

test('a chat payload drops empty messages and clips long ones', () => {
  const p = buildChatPayload([
    { from: 'user', text: 'Glass jars?' },
    { from: 'verde', text: '   ' },
    { from: 'verde', text: 'y'.repeat(900) },
  ])!;
  assert.equal(p.messages.length, 2);
  assert.equal(p.messages[1]!.text.length, 400);
});

test('phone numbers are turned into the digits WhatsApp wants', () => {
  assert.equal(cleanWhatsAppNumber('07700 900123'), '447700900123');
  assert.equal(cleanWhatsAppNumber('+44 7700 900123'), '447700900123');
  assert.equal(cleanWhatsAppNumber('0044 7700 900123'), '447700900123');
  assert.equal(cleanWhatsAppNumber('+44 (0)7700 900123'), '447700900123');
  assert.equal(cleanWhatsAppNumber('+1 (415) 555-0132'), '14155550132');
  assert.equal(cleanWhatsAppNumber('15551234567'), '15551234567');
});

test('things that are not phone numbers are refused', () => {
  assert.equal(cleanWhatsAppNumber(''), null);
  assert.equal(cleanWhatsAppNumber('hello'), null);
  assert.equal(cleanWhatsAppNumber('12345'), null);
  assert.equal(cleanWhatsAppNumber('1234567890123456789'), null);
});

test('the WhatsApp link has the number and the ready-to-send message', () => {
  assert.equal(whatsappLink('447700900123', 'Z8T24G'), 'https://wa.me/447700900123?text=My%20scan%3A%20Z8T24G');
});

test('numbers are laid out for reading', () => {
  assert.equal(showNumber('447700900123'), '+44 7700 900123');
  assert.equal(showNumber('14155550132'), '+14155550132');
});
