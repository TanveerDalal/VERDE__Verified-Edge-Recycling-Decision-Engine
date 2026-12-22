import assert from 'node:assert/strict';
import { test } from 'node:test';
import { greeting } from '../src/logic/greeting';

test('the greeting follows the hour of the day', () => {
  assert.equal(greeting(0), 'Good morning');
  assert.equal(greeting(11), 'Good morning');
  assert.equal(greeting(12), 'Good afternoon');
  assert.equal(greeting(14), 'Good afternoon');
  assert.equal(greeting(17), 'Good afternoon');
  assert.equal(greeting(18), 'Good evening');
  assert.equal(greeting(23), 'Good evening');
});
