import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  askSteps,
  AskAnswer,
  AskOptions,
  AskStep,
  CHECKED_LABEL,
  LLAMA_UNAVAILABLE,
  PHONE_CAUTION,
  PHONE_REWRITES_FACTS,
} from '../src/api/llama';
import { factFor } from '../src/logic/knowledge';

const pi: AskOptions = { engine: 'pi', piAddress: '100.0.0.1', token: 'x' };
const phone: AskOptions = { engine: 'phone', piAddress: '', token: '' };
const builtin: AskOptions = { engine: 'builtin', piAddress: '', token: '' };

const llamaOk: AskAnswer = { text: 'Rinse it, then pop it in the blue bin.', source: 'Pi', kind: 'llama' };
const llamaDown: AskAnswer = { text: 'built-in text', source: "Can't reach the Pi.", kind: 'builtin' };

async function run(question: string, opts: AskOptions, reply: AskAnswer | Promise<AskAnswer>) {
  const steps: AskStep[] = [];
  let sends = 0;
  await askSteps(question, opts, (s) => steps.push(s), async () => {
    sends++;
    return reply;
  });
  return { steps, sends };
}

test('Pi: the checked answer comes first, then the Llama bubble', async () => {
  const { steps, sends } = await run('where do pizza boxes go', pi, llamaOk);
  assert.deepEqual(steps.map((s) => s.kind), ['answer', 'working', 'answer']);
  const first = steps[0] as Extract<AskStep, { kind: 'answer' }>;
  assert.equal(first.answer.text, factFor('where do pizza boxes go'));
  assert.equal(first.label, CHECKED_LABEL);
  assert.equal(first.extras, true);
  assert.match((steps[1] as Extract<AskStep, { kind: 'working' }>).text, /Llama on your Pi is writing it in simpler words/);
  const second = steps[2] as Extract<AskStep, { kind: 'answer' }>;
  assert.equal(second.answer.text, llamaOk.text);
  assert.equal(second.label, 'In simpler words · Llama on your Pi');
  assert.equal(second.extras, false, 'the map card belongs to the checked bubble only');
  assert.equal(sends, 1);
});

test('the checked answer is shown before Llama has finished', async () => {
  const seen: string[] = [];
  let release!: (a: AskAnswer) => void;
  const slow = new Promise<AskAnswer>((r) => (release = r));
  const done = askSteps('pizza box', pi, (s) => seen.push(s.kind), () => slow);
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(seen, ['answer', 'working'], 'checked bubble and spinner line are out while Llama is still writing');
  release(llamaOk);
  await done;
  assert.deepEqual(seen, ['answer', 'working', 'answer']);
});

test('Pi busy or offline: the checked answer stands and a short line says so', async () => {
  const { steps } = await run('pizza box', pi, llamaDown);
  assert.deepEqual(steps.map((s) => s.kind), ['answer', 'working', 'note']);
  assert.equal((steps[2] as Extract<AskStep, { kind: 'note' }>).text, LLAMA_UNAVAILABLE);
});

test('no checked fact: one answer, shown when ready, as before', async () => {
  const { steps, sends } = await run('how tall is the eiffel tower', pi, llamaOk);
  assert.deepEqual(steps.map((s) => s.kind), ['answer']);
  assert.equal((steps[0] as Extract<AskStep, { kind: 'answer' }>).label, undefined);
  assert.equal(sends, 1);
});

test('built-in engine: a single answer with no Llama line', async () => {
  const { steps } = await run('pizza box', builtin, { text: 'x', source: 's', kind: 'builtin' });
  assert.deepEqual(steps.map((s) => s.kind), ['answer']);
});

test('phone mode: checked fact first, then the 1B bubble labelled as a small model (SCRUM-47)', async () => {
  assert.equal(PHONE_REWRITES_FACTS, true);
  const oneB: AskAnswer = { text: 'Put it in general waste.', source: '🦙 Llama 3.2 1B · running on this phone', kind: 'phone' };
  const { steps, sends } = await run('pizza box', phone, oneB);
  assert.deepEqual(steps.map((s) => s.kind), ['answer', 'working', 'answer']);
  const first = steps[0] as Extract<AskStep, { kind: 'answer' }>;
  assert.equal(first.answer.text, factFor('pizza box'), 'the checked fact is always what is shown first');
  assert.equal(first.label, CHECKED_LABEL);
  assert.match((steps[1] as Extract<AskStep, { kind: 'working' }>).text, /Llama 3.2 1B is writing it in simpler words/);
  const second = steps[2] as Extract<AskStep, { kind: 'answer' }>;
  assert.equal(second.label, 'In simpler words · Llama 3.2 1B on this phone');
  assert.ok(second.answer.source.endsWith(PHONE_CAUTION), 'the small-model warning is under the 1B bubble');
  assert.equal(second.extras, false);
  assert.equal(sends, 1);
});

test('phone mode: if the 1B model is not ready, the checked answer stands with a short line', async () => {
  const { steps } = await run('pizza box', phone, { text: 'fact', source: 'Llama 3.2 1B is still loading.', kind: 'builtin' });
  assert.deepEqual(steps.map((s) => s.kind), ['answer', 'working', 'note']);
});

test('a safety message gets only the safety reply, never advice or Llama', async () => {
  const { steps, sends } = await run('I want to die', pi, llamaOk);
  assert.equal(steps.length, 1);
  const only = steps[0] as Extract<AskStep, { kind: 'answer' }>;
  assert.equal(only.answer.kind, 'safety');
  assert.equal(only.extras, false);
  assert.equal(sends, 0);
});
