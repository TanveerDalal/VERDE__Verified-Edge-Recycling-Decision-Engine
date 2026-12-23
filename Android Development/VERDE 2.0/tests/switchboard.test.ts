import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULTS } from '../src/logic/settingsDefaults';
import { cleanSwitchboardAddress, describeWhatsApp, httpUrl, type WhatsAppInput, wsUrl } from '../src/logic/switchboard';

test('the switchboard address is cleaned to a host name', () => {
  assert.equal(cleanSwitchboardAddress('verde-switchboard.someone.workers.dev'), 'verde-switchboard.someone.workers.dev');
  assert.equal(cleanSwitchboardAddress('  HTTPS://Verde-Switchboard.Someone.workers.dev/health?x=1 '), 'verde-switchboard.someone.workers.dev');
  assert.equal(cleanSwitchboardAddress('https://a.b.workers.dev/webhook'), 'a.b.workers.dev');
  for (const bad of ['', '   ', 'localhost', 'not a host', 'https://', '-bad.example.com', 'a..b.com', 'exa mple.com', 'x'.repeat(260) + '.com']) {
    assert.equal(cleanSwitchboardAddress(bad), null, bad);
  }
});

test('urls are built from the host only', () => {
  assert.equal(httpUrl('a.b.workers.dev', '/api/status'), 'https://a.b.workers.dev/api/status');
  assert.equal(wsUrl('a.b.workers.dev'), 'wss://a.b.workers.dev/api/ws');
});

test('a fresh install has no switchboard saved', () => {
  assert.equal(DEFAULTS.switchboardAddress, '');
  assert.equal(DEFAULTS.switchboardKey, '');
});

const phoneOk: WhatsAppInput = {
  brain: 'phone',
  configured: true,
  server: { mode: 'phone', phoneConnected: true, piReachable: null },
  llmReady: true,
  llmMessage: 'Llama 3.2 1B is ready on this phone.',
  phoneStopped: false,
  link: 'waiting',
};
const piOk: WhatsAppInput = { ...phoneOk, brain: 'pi', server: { mode: 'pi', phoneConnected: false, piReachable: true }, link: 'stopped' };

test('phone selected and working: green, and the Pi is said to be not needed', () => {
  const v = describeWhatsApp(phoneOk);
  assert.equal(v.tone, 'good');
  assert.equal(v.title, 'Ready on this phone');
  assert.match(v.text, /Pi is not needed and can be off/);
});

test('Pi selected and working: green, and the phone is said to be not needed', () => {
  const v = describeWhatsApp(piOk);
  assert.equal(v.tone, 'good');
  assert.equal(v.title, 'Pi is answering');
  assert.match(v.text, /phone is not needed and can be off/);
});

test('the phone not connected is orange, says so, retries, and never offers the Pi as a quiet substitute', () => {
  for (const link of ['offline', 'stopped'] as const) {
    const v = describeWhatsApp({ ...phoneOk, link });
    assert.equal(v.tone, 'warn');
    assert.equal(v.retry, true);
    assert.match(v.text, /will not be answered/);
    assert.match(v.text, /will not switch to the Pi on its own/);
  }
});

test('the Pi not answering is orange and says it will not switch to the phone on its own', () => {
  const v = describeWhatsApp({ ...piOk, server: { mode: 'pi', phoneConnected: false, piReachable: false } });
  assert.equal(v.tone, 'warn');
  assert.equal(v.retry, true);
  assert.match(v.text, /will not switch to this phone on its own/);
});

test('the Pi being off does not matter in phone mode, and the phone being off does not matter in Pi mode', () => {
  assert.equal(describeWhatsApp({ ...phoneOk, server: { mode: 'phone', phoneConnected: true, piReachable: false } }).tone, 'good');
  assert.equal(describeWhatsApp({ ...piOk, link: 'offline', llmReady: false, server: { mode: 'pi', phoneConnected: false, piReachable: true } }).tone, 'good');
});

test('missing set-up, a refused key and an unreachable switchboard each say what to do', () => {
  assert.equal(describeWhatsApp({ ...phoneOk, configured: false }).title, 'Switchboard not set up');
  assert.match(describeWhatsApp({ ...phoneOk, server: 'auth' }).text, /Account → Switchboard/);
  assert.equal(describeWhatsApp({ ...phoneOk, link: 'auth_error' }).title, "The switchboard didn't accept the key");
  const v = describeWhatsApp({ ...phoneOk, server: 'unreachable' });
  assert.equal(v.retry, true);
  assert.equal(v.title, "Can't reach the switchboard");
});

test('a stopped or still-loading model is explained in phone mode', () => {
  assert.equal(describeWhatsApp({ ...phoneOk, phoneStopped: true }).title, 'Stopped');
  const v = describeWhatsApp({ ...phoneOk, llmReady: false, llmMessage: 'Loading Llama 3.2 1B…' });
  assert.equal(v.title, 'Getting ready');
  assert.equal(v.text, 'Loading Llama 3.2 1B…');
});

test('before the first check it says it is checking, and while joining it says connecting', () => {
  assert.equal(describeWhatsApp({ ...phoneOk, server: null }).tone, 'info');
  assert.equal(describeWhatsApp({ ...phoneOk, server: { mode: 'phone', phoneConnected: false, piReachable: null } }).title, 'Connecting…');
});
