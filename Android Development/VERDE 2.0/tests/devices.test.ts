import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addDevice,
  defaultName,
  homeDeviceTarget,
  isValidCode,
  MAX_DEVICES,
  MAX_NAME,
  normaliseCode,
  prettyCode,
  removeDevice,
  sanitizeDevices,
} from '../src/logic/devices';

const T = 1_800_000_000_000;

test('codes ignore case, spaces and dashes', () => {
  assert.equal(normaliseCode(' ab-cd 12 34 '), 'ABCD1234');
  assert.equal(prettyCode('abcd1234'), 'ABCD-1234');
  assert.equal(prettyCode('abcd12345'), 'ABCD-1234-5');
});

test('code length: 8 to 16 letters and digits', () => {
  assert.equal(isValidCode('ABCD123'), false);
  assert.equal(isValidCode('ABCD-1234'), true);
  assert.equal(isValidCode('A'.repeat(16)), true);
  assert.equal(isValidCode('A'.repeat(17)), false);
  assert.equal(isValidCode('----  ----'), false);
});

test('adding a device keeps it, trims the name and gives a default name when empty', () => {
  const a = addDevice([], 'abcd-1234', '  Kitchen   bin ', T);
  assert.ok(a.ok);
  if (!a.ok) return;
  assert.equal(a.device.name, 'Kitchen bin');
  assert.equal(a.device.code, 'ABCD1234');
  const b = addDevice(a.devices, 'WXYZ-5678', '', T + 1);
  assert.ok(b.ok);
  if (b.ok) {
    assert.equal(b.device.name, 'Verde bin');
    assert.equal(b.devices.length, 2);
    assert.notEqual(b.devices[0].id, b.devices[1].id);
  }
});

test('names are cut at the limit and default names count up', () => {
  const r = addDevice([], 'ABCD1234', 'x'.repeat(80), T);
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.device.name.length, MAX_NAME);
  const first = addDevice([], 'ABCD1234', '', T);
  assert.ok(first.ok);
  if (first.ok) assert.equal(defaultName(first.devices), 'Verde bin 2');
});

test('bad code, same code twice and too many devices are refused', () => {
  assert.deepEqual(addDevice([], '123', '', T), { ok: false, reason: 'invalid-code' });
  const a = addDevice([], 'ABCD1234', '', T);
  assert.ok(a.ok);
  if (!a.ok) return;
  assert.deepEqual(addDevice(a.devices, 'abcd 1234', '', T + 1), { ok: false, reason: 'duplicate' });
  let list = a.devices;
  for (let i = 0; i < MAX_DEVICES - 1; i++) {
    const r = addDevice(list, `CODE${String(i).padStart(4, '0')}`, '', T + 2 + i);
    assert.ok(r.ok);
    if (r.ok) list = r.devices;
  }
  assert.equal(list.length, MAX_DEVICES);
  assert.deepEqual(addDevice(list, 'LAST9999', '', T + 99), { ok: false, reason: 'full' });
});

test('a device can be removed', () => {
  const a = addDevice([], 'ABCD1234', '', T);
  assert.ok(a.ok);
  if (!a.ok) return;
  assert.deepEqual(removeDevice(a.devices, a.device.id), []);
  assert.equal(removeDevice(a.devices, 'nope').length, 1);
});

test('the Home plug button: hidden with none, straight to the device with one, the list with more', () => {
  assert.equal(homeDeviceTarget([]), null);
  const a = addDevice([], 'ABCD1234', '', T);
  assert.ok(a.ok);
  if (!a.ok) return;
  assert.deepEqual(homeDeviceTarget(a.devices), { screen: 'Device', id: a.device.id });
  const b = addDevice(a.devices, 'WXYZ5678', '', T + 1);
  assert.ok(b.ok);
  if (b.ok) assert.deepEqual(homeDeviceTarget(b.devices), { screen: 'MyDevices' });
});

test('saved data that is damaged is dropped, not crashed on', () => {
  assert.deepEqual(sanitizeDevices(null), []);
  assert.deepEqual(sanitizeDevices('x'), []);
  const good = { id: 'a', name: 'Kitchen bin', code: 'ABCD1234', addedAt: T };
  const out = sanitizeDevices([good, good, { id: 'b', name: 'Bad', code: '12' }, 7, null, { id: 'c', name: 5, code: 'ABCD9999' }]);
  assert.deepEqual(out, [good]);
});
