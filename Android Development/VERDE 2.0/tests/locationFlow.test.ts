import assert from 'node:assert/strict';
import test from 'node:test';
import { afterAsk, firstStep, insideBox, judgePosition, LOCATION_TEXT, type Box } from '../src/logic/locationFlow';

const CAMBRIDGE: Box = [52.15, 0.05, 52.26, 0.21];

test('already allowed: go straight to finding you', () => {
  assert.equal(firstStep('granted'), 'locate');
});

test('never asked, or said no once: explain first, then ask', () => {
  assert.equal(firstStep('undetermined'), 'explain');
  assert.equal(firstStep('denied'), 'explain');
});

test('blocked in phone settings: say so, do not ask', () => {
  assert.equal(firstStep('blocked'), 'blocked');
});

test('after the phone box: allowed locates, no is declined, blocked stays blocked', () => {
  assert.equal(afterAsk('granted'), 'locate');
  assert.equal(afterAsk('denied'), 'declined');
  assert.equal(afterAsk('undetermined'), 'declined');
  assert.equal(afterAsk('blocked'), 'blocked');
});

test('the Cambridge box includes its edges and excludes the rest', () => {
  assert.ok(insideBox({ lat: 52.2053, lon: 0.1218 }, CAMBRIDGE));
  assert.ok(insideBox({ lat: 52.15, lon: 0.05 }, CAMBRIDGE));
  assert.ok(insideBox({ lat: 52.26, lon: 0.21 }, CAMBRIDGE));
  assert.ok(!insideBox({ lat: 51.5074, lon: -0.1278 }, CAMBRIDGE)); // London
  assert.ok(!insideBox({ lat: 52.2, lon: 0.3 }, CAMBRIDGE));
});

test('a position inside Cambridge is used', () => {
  const r = judgePosition({ lat: 52.2, lon: 0.12 }, CAMBRIDGE);
  assert.deepEqual(r, { kind: 'ok', at: { lat: 52.2, lon: 0.12 } });
});

test('a position outside Cambridge is not used', () => {
  assert.deepEqual(judgePosition({ lat: 51.5, lon: -0.12 }, CAMBRIDGE), { kind: 'outside' });
});

test('no position, or nonsense, means we cannot find you', () => {
  assert.deepEqual(judgePosition(null, CAMBRIDGE), { kind: 'unavailable' });
  assert.deepEqual(judgePosition({ lat: NaN, lon: 0.1 }, CAMBRIDGE), { kind: 'unavailable' });
});

test('the wording is the approved wording', () => {
  assert.equal(LOCATION_TEXT.explainTitle, 'Find recycling points near you');
  assert.match(LOCATION_TEXT.explainBody, /stays on this phone\. It is never sent anywhere\.$/);
  assert.equal(LOCATION_TEXT.explainYes, 'Use my location');
  assert.equal(LOCATION_TEXT.declined, 'No problem. Tap the map to show where you are.');
});
