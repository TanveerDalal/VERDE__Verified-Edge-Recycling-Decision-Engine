import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS, MODES_VERSION, migrateSettings } from '../src/logic/settingsDefaults';

test('a fresh install starts with the phone doing everything', () => {
  assert.equal(DEFAULTS.cameraSource, 'phone');
  assert.equal(DEFAULTS.modelSource, 'phone');
  assert.equal(DEFAULTS.engine, 'phone');
  assert.equal(DEFAULTS.whatsappBrain, 'phone');
});

test('settings saved by the first build keep the address, token and theme but move to the phone once', () => {
  const old = { piAddress: '10.0.0.9', llamaToken: 'abc', engine: 'pi', whatsappBrain: 'pi', photoScan: 'auto', themeMode: 'dark' } as const;
  const next = migrateSettings(old);
  assert.equal(next.piAddress, '10.0.0.9');
  assert.equal(next.llamaToken, 'abc');
  assert.equal(next.themeMode, 'dark');
  assert.equal(next.engine, 'phone');
  assert.equal(next.whatsappBrain, 'phone');
  assert.equal(next.cameraSource, 'phone');
  assert.equal(next.modelSource, 'phone');
  assert.equal(next.modesVersion, MODES_VERSION);
  assert.equal(next.relaySynced, false);
  assert.equal('photoScan' in next, false);
});

test('version 2 had one scan mode, which becomes both the camera and the model', () => {
  const v2: Parameters<typeof migrateSettings>[0] = { ...DEFAULTS, modesVersion: 2, scanMode: 'pi', engine: 'pi', relaySynced: true };
  const next = migrateSettings(v2);
  assert.equal(next.cameraSource, 'pi');
  assert.equal(next.modelSource, 'pi');
  assert.equal(next.engine, 'pi');
  assert.equal(next.relaySynced, true);
  assert.equal('scanMode' in next, false);
  assert.equal(next.modesVersion, MODES_VERSION);
});

test('current settings are kept as they are, including a mixed camera and model', () => {
  const next = migrateSettings({ ...DEFAULTS, cameraSource: 'pi', modelSource: 'phone', engine: 'pi', relaySynced: true });
  assert.equal(next.cameraSource, 'pi');
  assert.equal(next.modelSource, 'phone');
  assert.equal(next.engine, 'pi');
  assert.equal(next.relaySynced, true);
});

test('a fresh install has Llama running (not stopped), and no name or email', () => {
  assert.equal(DEFAULTS.phoneStopped, false);
  assert.equal(DEFAULTS.userName, '');
  assert.equal(DEFAULTS.userEmail, '');
});

test('settings saved by the last build get the new fields and keep what they had', () => {
  const saved: Parameters<typeof migrateSettings>[0] = { ...DEFAULTS, piAddress: '10.0.0.9', themeMode: 'light' };
  delete (saved as Record<string, unknown>).phoneStopped;
  delete (saved as Record<string, unknown>).userName;
  const next = migrateSettings(saved);
  assert.equal(next.phoneStopped, false);
  assert.equal(next.userName, '');
  assert.equal(next.piAddress, '10.0.0.9');
  assert.equal(next.themeMode, 'light');
});

test('a Stop pressed on the notification and a saved name survive a restart', () => {
  const next = migrateSettings({ ...DEFAULTS, phoneStopped: true, userName: 'Tanveer', whatsappBrain: 'phone' });
  assert.equal(next.phoneStopped, true);
  assert.equal(next.userName, 'Tanveer');
  assert.equal(next.whatsappBrain, 'phone');
});
