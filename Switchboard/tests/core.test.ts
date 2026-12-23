import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANSWER_WAIT_MS, HubCore, MAX_PENDING, MAX_SEEN, ONLINE_WINDOW_MS, type PhoneSocket } from '../src/core';
import { NOT_CONNECTED_REPLY, PHONE_FOOTER, TIMEOUT_NOTE } from '../src/replies';

function setup() {
  const store = new Map<string, unknown>();
  let alarm: number | null = null;
  let clock = 1_000_000;
  const sent: { to: string; body: string }[] = [];
  const wire: string[] = [];
  let socketSeen = clock;
  let sockets = true;
  let n = 0;
  const socket: PhoneSocket = { send: (d) => void wire.push(d), lastSeen: () => socketSeen };
  const core = new HubCore({
    storage: {
      get: async <T>(k: string) => store.get(k) as T | undefined,
      put: async (k, v) => void store.set(k, JSON.parse(JSON.stringify(v))),
      setAlarm: async (at) => void (alarm = at),
    },
    sockets: () => (sockets ? [socket] : []),
    send: async (to, body) => (sent.push({ to, body }), true),
    now: () => clock,
    newId: () => `job${++n}`,
  });
  return {
    core, store, sent, wire,
    alarm: () => alarm,
    tick: (ms: number) => void (clock += ms),
    ping: () => void (socketSeen = clock),
    dropSocket: () => void (sockets = false),
  };
}
const JOB = { sender: '447700900001', question: 'Where do batteries go?', fact: 'Batteries \u2192 Special collection point. Take them to a shop.' };

test('mode starts as pi, can be set, and is remembered', async () => {
  const t = setup();
  assert.equal(await t.core.getMode(), 'pi');
  await t.core.setMode('phone');
  assert.equal(await t.core.getMode(), 'phone');
});

test('a question goes to the phone and the phone\'s answer goes to the person with the phone footer', async () => {
  const t = setup();
  assert.equal(await t.core.ask(JOB), 'sent');
  const ask = JSON.parse(t.wire[0]!);
  assert.deepEqual(ask, { type: 'ask', id: 'job1', question: JOB.question, fact: JOB.fact });
  assert.ok(t.alarm()! > 0);
  await t.core.onPhoneMessage(JSON.stringify({ type: 'answer', id: 'job1', text: ' Take them to a shop. ' }));
  assert.deepEqual(t.sent, [{ to: JOB.sender, body: 'Take them to a shop.' + PHONE_FOOTER }]);
});

test('an answer is used once, and an unknown or late id does nothing', async () => {
  const t = setup();
  await t.core.ask(JOB);
  await t.core.onPhoneMessage(JSON.stringify({ type: 'answer', id: 'job1', text: 'first' }));
  await t.core.onPhoneMessage(JSON.stringify({ type: 'answer', id: 'job1', text: 'again' }));
  await t.core.onPhoneMessage(JSON.stringify({ type: 'answer', id: 'nope', text: 'x' }));
  await t.core.onPhoneMessage('not json');
  await t.core.onPhoneMessage(JSON.stringify({ type: 'hello' }));
  assert.equal(t.sent.length, 1);
});

test('an empty answer from the phone sends the checked fact with an honest note', async () => {
  const t = setup();
  await t.core.ask(JOB);
  await t.core.onPhoneMessage(JSON.stringify({ type: 'answer', id: 'job1', text: '   ' }));
  assert.equal(t.sent[0]!.body, `${JOB.fact}\n\n${TIMEOUT_NOTE}`);
});

test('no connected phone: the person is told, nothing is queued, nothing goes anywhere else', async () => {
  const t = setup();
  t.dropSocket();
  assert.equal(await t.core.ask(JOB), 'not_connected');
  assert.deepEqual(t.sent, [{ to: JOB.sender, body: NOT_CONNECTED_REPLY }]);
  assert.equal(t.alarm(), null);
  assert.equal(t.store.has('pending'), false);
});

test('a phone that stopped pinging counts as gone after the window', async () => {
  const t = setup();
  assert.equal(t.core.phoneConnected(), true);
  t.tick(ONLINE_WINDOW_MS - 1);
  assert.equal(t.core.phoneConnected(), true);
  t.tick(2);
  assert.equal(t.core.phoneConnected(), false);
  assert.equal(await t.core.ask(JOB), 'not_connected');
  t.ping();
  assert.equal(t.core.phoneConnected(), true);
});

test('a question the phone never answers gets the checked fact and a note when the alarm fires', async () => {
  const t = setup();
  await t.core.ask(JOB);
  t.tick(ANSWER_WAIT_MS - 1000);
  t.ping();
  await t.core.onAlarm();
  assert.equal(t.sent.length, 0);
  assert.ok(t.alarm()! > 0);
  t.tick(2000);
  await t.core.onAlarm();
  assert.deepEqual(t.sent, [{ to: JOB.sender, body: `${JOB.fact}\n\n${TIMEOUT_NOTE}` }]);
  await t.core.onPhoneMessage(JSON.stringify({ type: 'answer', id: 'job1', text: 'too late' }));
  assert.equal(t.sent.length, 1);
});

test('a send that fails on the socket tells the person and clears the job', async () => {
  const t = setup();
  const bad = new HubCore({
    storage: { get: async (k) => t.store.get(k) as never, put: async (k, v) => void t.store.set(k, v), setAlarm: async () => {} },
    sockets: () => [{ send: () => { throw new Error('closed'); }, lastSeen: () => 1_000_000 }],
    send: async (to, body) => (t.sent.push({ to, body }), true),
    now: () => 1_000_000,
  });
  assert.equal(await bad.ask(JOB), 'not_connected');
  assert.equal(t.sent[0]!.body, NOT_CONNECTED_REPLY);
  assert.deepEqual(t.store.get('pending'), {});
});

test('the waiting list and the seen list are capped', async () => {
  const t = setup();
  for (let i = 0; i < MAX_PENDING + 5; i++) await t.core.ask(JOB);
  assert.equal(Object.keys(t.store.get('pending') as object).length, MAX_PENDING);
  for (let i = 0; i < MAX_SEEN + 50; i++) await t.core.seen(`m${i}`);
  assert.equal((t.store.get('seen') as string[]).length, MAX_SEEN);
  assert.equal(await t.core.seen('m249'), true);
  assert.equal(await t.core.seen('m0'), false);
});

test('Meta retries are recognised', async () => {
  const t = setup();
  assert.equal(await t.core.seen('wamid.1'), false);
  assert.equal(await t.core.seen('wamid.1'), true);
});

// ---- photos ----
import { SCAN_FAILED_REPLY, SCAN_TIMEOUT_REPLY } from '../src/replies';
import { SCAN_FOOTER } from '../src/scanReply';

const PHOTO = { sender: '447700900001', mime: 'image/jpeg', image: 'AAAA' };
const RESULT = {
  label: 'Batteries or electricals',
  confidence: 0.94,
  uncertain: false,
  bin: 'Special collection point',
  steps: ['Do not put it in household recycling', 'Take batteries to a shop'],
  warnings: ['Tape the terminals'],
  why_it_matters: 'Batteries contain hazardous materials.',
};
const scanned = (id: string, result: unknown = RESULT) => JSON.stringify({ type: 'scanned', id, result });

test('a photo goes to the phone, is not kept, and the scan result goes to the person with the phone footer', async () => {
  const t = setup();
  assert.equal(await t.core.scan(PHOTO), 'sent');
  assert.deepEqual(JSON.parse(t.wire[0]!), { type: 'scan', id: 'job1', mime: 'image/jpeg', image: 'AAAA' });
  assert.ok(!JSON.stringify([...t.store.entries()]).includes('AAAA')); // the picture is never written down
  await t.core.onPhoneMessage(scanned('job1'));
  assert.equal(t.sent.length, 1);
  assert.equal(t.sent[0]!.to, '447700900001');
  assert.ok(t.sent[0]!.body.startsWith('\u267B\uFE0F Batteries or electricals (94% sure)\nPut it in: Special collection point'));
  assert.ok(t.sent[0]!.body.endsWith(SCAN_FOOTER));
  await t.core.onPhoneMessage(scanned('job1')); // used once
  assert.equal(t.sent.length, 1);
});

test('photo with no phone connected: the person is told, nothing is queued or kept', async () => {
  const t = setup();
  t.dropSocket();
  assert.equal(await t.core.scan(PHOTO), 'not_connected');
  assert.deepEqual(t.sent.map((s) => s.body), [NOT_CONNECTED_REPLY]);
  assert.equal(t.store.get('pending'), undefined);
});

test('the phone saying it could not scan, or sending rubbish, gets an honest reply (never a guess)', async () => {
  const t = setup();
  await t.core.scan(PHOTO);
  await t.core.onPhoneMessage(JSON.stringify({ type: 'scan_failed', id: 'job1' }));
  await t.core.scan(PHOTO);
  await t.core.onPhoneMessage(scanned('job2', { nothing: true }));
  await t.core.scan(PHOTO);
  await t.core.onPhoneMessage(scanned('job3', 'not an object'));
  assert.deepEqual(t.sent.map((s) => s.body), [SCAN_FAILED_REPLY, SCAN_FAILED_REPLY, SCAN_FAILED_REPLY]);
});

test('a question can only be answered by an answer, and a photo only by a scan result', async () => {
  const t = setup();
  await t.core.ask(JOB); // job1
  await t.core.scan(PHOTO); // job2
  await t.core.onPhoneMessage(scanned('job1')); // scan result for a question
  await t.core.onPhoneMessage(JSON.stringify({ type: 'answer', id: 'job2', text: 'hello' })); // answer for a photo
  assert.equal(t.sent.length, 0);
  await t.core.onPhoneMessage(JSON.stringify({ type: 'answer', id: 'job1', text: 'Take them to a shop.' }));
  await t.core.onPhoneMessage(scanned('job2'));
  assert.equal(t.sent.length, 2);
});

test('a photo the phone never scans gets an honest note when the alarm fires, and no checked fact is invented', async () => {
  const t = setup();
  await t.core.scan(PHOTO);
  t.tick(ANSWER_WAIT_MS + 2000);
  await t.core.onAlarm();
  assert.deepEqual(t.sent.map((s) => s.body), [SCAN_TIMEOUT_REPLY]);
  await t.core.onPhoneMessage(scanned('job1')); // too late: ignored
  assert.equal(t.sent.length, 1);
});

test('the scan result is trimmed to plain, sensible text', async () => {
  const t = setup();
  await t.core.scan(PHOTO);
  await t.core.onPhoneMessage(scanned('job1', { ...RESULT, label: 'L'.repeat(500), steps: Array.from({ length: 20 }, (_, i) => `step ${i}`), confidence: 7 }));
  const body = t.sent[0]!.body;
  assert.ok(body.length < 1500);
  assert.ok(body.includes('(100% sure)'));
  assert.ok(!body.includes('6. step'));
});
