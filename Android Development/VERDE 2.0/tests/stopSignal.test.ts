import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onStopRequest, requestStop } from '../src/phone/stopSignal';

test('pressing Stop reaches everyone listening, and says someone heard it', () => {
  let a = 0;
  let b = 0;
  const offA = onStopRequest(() => (a += 1));
  const offB = onStopRequest(() => (b += 1));
  assert.equal(requestStop(), true);
  assert.deepEqual([a, b], [1, 1]);
  offA();
  assert.equal(requestStop(), true);
  assert.deepEqual([a, b], [1, 2]);
  offB();
});

test('with nobody listening, Stop reports that nobody heard it', () => {
  assert.equal(requestStop(), false);
});
