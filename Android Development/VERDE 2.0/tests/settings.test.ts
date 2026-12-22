import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, MODES_VERSION, migrateSettings } from '../src/logic/settingsDefaults';

test('a fresh install starts in Phone mode everywhere', () => {
  assert.equal(DEFAULTS.scanMode, 'phone');
  assert.equal(DEFAULTS.engine, 'phone');
  assert.equal(DEFAULTS.whatsappBrain, 'phone');
});

test('settings saved by an older build keep the address, token and theme but move to Phone mode', () => {
  const old = { piAddress: '10.0.0.9', llamaToken: 'abc', engine: 'pi', whatsappBrain: 'pi', photoScan: 'auto', themeMode: 'dark' } as const;
  const next = migrateSettings(old);
  assert.equal(next.piAddress, '10.0.0.9');
  assert.equal(next.llamaToken, 'abc');
  assert.equal(next.themeMode, 'dark');
  assert.equal(next.engine, 'phone');
  assert.equal(next.whatsappBrain, 'phone');
  assert.equal(next.scanMode, 'phone');
  assert.equal(next.modesVersion, MODES_VERSION);
  assert.equal(next.relaySynced, false);
  assert.equal('photoScan' in next, false);
});

test('after the reset, a choice of Pi mode is kept', () => {
  const next = migrateSettings({ ...DEFAULTS, scanMode: 'pi', engine: 'pi', whatsappBrain: 'pi', relaySynced: true });
  assert.equal(next.scanMode, 'pi');
  assert.equal(next.engine, 'pi');
  assert.equal(next.whatsappBrain, 'pi');
  assert.equal(next.relaySynced, true);
});
