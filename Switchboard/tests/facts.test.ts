import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { builtInAnswer, classFromLabel, factFor, findItem, safetyReply } from '../src/facts';

// Made from the Pi's own code (Pi/whatsapp_webhook.py). The Pi tests read the same file, so the two copies cannot drift apart.
const shared = JSON.parse(readFileSync(join(__dirname, '..', '..', 'tests', 'shared-questions.json'), 'utf8')) as {
  questions: { q: string; safety: string | null; fact: string | null; answer: string }[];
  labels: { label: string | null; class: string }[];
};

test('the switchboard gives the same safety reply, fact and answer as the Pi for every shared question', () => {
  assert.ok(shared.questions.length > 400);
  for (const c of shared.questions) {
    assert.equal(safetyReply(c.q), c.safety, `safety: ${JSON.stringify(c.q)}`);
    assert.equal(factFor(c.q), c.fact, `fact: ${JSON.stringify(c.q)}`);
    assert.equal(builtInAnswer(c.q), c.answer, `answer: ${JSON.stringify(c.q)}`);
  }
});

test('photo labels map to the same classes as on the Pi', () => {
  for (const c of shared.labels) assert.equal(classFromLabel(c.label), c.class, String(c.label));
});

test('the most specific phrase wins, and the safety words are caught', () => {
  assert.equal(findItem('can I recycle a wine glass')?.id !== findItem('glass')?.id, true);
  assert.ok(safetyReply('I want to die'));
  assert.ok(safetyReply('I don\u2019t want to live any more'));
  assert.equal(safetyReply('where do batteries go?'), null);
});
