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
