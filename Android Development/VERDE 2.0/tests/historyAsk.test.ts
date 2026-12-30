// The questions offered on a scan's page must get a checked answer from Verde's knowledge, or "ask again" would
// send people to a vague reply. Every item type is tried.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { historyQuestions } from '../src/logic/history';
import { factFor } from '../src/logic/knowledge';
import { CLASSES } from '../src/logic/waste';

test('the first question for every kind of item finds a checked answer (general waste has none and is answered by Llama)', () => {
  const missing: string[] = [];
  for (const c of Object.values(CLASSES)) {
    const q = historyQuestions({ label: c.label, bin: c.bin.id })[0];
    if (!factFor(q)) missing.push(q);
  }
  assert.deepEqual(missing, ['Where does general waste go?']);
});
