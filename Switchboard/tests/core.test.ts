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
      delete: async (k) => store.delete(k),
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
    storage: { get: async (k) => t.store.get(k) as never, put: async (k, v) => void t.store.set(k, v), delete: async (k) => t.store.delete(k), setAlarm: async () => {} },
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

// ---- Continue on WhatsApp (handoffs) and chat topics ----
import { HANDOFF_TTL_MS, MAX_PHOTO_BASE64, newCode, parseCode, validateHandoff } from '../src/handoff';
import { MAX_HANDOFFS, MAX_WRONG, SESSION_TTL_MS, WRONG_WINDOW_MS } from '../src/core';

const SCAN_ITEM = {
  payload: { kind: 'scan' as const, result: { label: 'Glass', confidence: 0.9, uncertain: false, bin: 'Glass recycling', steps: ['Rinse it'], warnings: [], why: '' } },
  photo: { base64: '/9j/4AAQSkZJRgABAQ', mime: 'image/jpeg' as const },
};

test('a handoff gets a code, works once, and the photo is deleted the moment it is used', async () => {
  const t = setup();
  const { code, expiresIn } = await t.core.createHandoff(SCAN_ITEM);
  assert.match(code, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(expiresIn, 1800);
  assert.ok(t.store.has(`h:${code}`));
  const first = await t.core.claimHandoff('447700900001', code);
  assert.equal(first.status, 'ok');
  assert.deepEqual((first as { payload: unknown }).payload, SCAN_ITEM.payload);
  assert.ok(!t.store.has(`h:${code}`)); // the photo is gone
  assert.equal((await t.core.claimHandoff('447700900001', code)).status, 'bad'); // once only
});

test('a handoff nobody uses is deleted after 30 minutes, by the alarm even if nobody asks', async () => {
  const t = setup();
  const { code } = await t.core.createHandoff(SCAN_ITEM);
  assert.ok(t.alarm()! >= 1_000_000 + HANDOFF_TTL_MS);
  t.tick(HANDOFF_TTL_MS + 1500);
  await t.core.onAlarm();
  assert.ok(!t.store.has(`h:${code}`));
  assert.deepEqual(t.store.get('hidx'), {});
  assert.equal((await t.core.claimHandoff('447700900001', code)).status, 'bad');
});

test('an expired code is refused even before the alarm runs', async () => {
  const t = setup();
  const { code } = await t.core.createHandoff(SCAN_ITEM);
  t.tick(HANDOFF_TTL_MS + 1);
  assert.equal((await t.core.claimHandoff('447700900001', code)).status, 'bad');
  assert.ok(!t.store.has(`h:${code}`));
});

test('only 10 handoffs wait at once; the oldest is dropped with its photo', async () => {
  const t = setup();
  const first = await t.core.createHandoff(SCAN_ITEM);
  for (let i = 0; i < MAX_HANDOFFS; i++) {
    t.tick(1000);
    await t.core.createHandoff(SCAN_ITEM);
  }
  assert.ok(!t.store.has(`h:${first.code}`));
  assert.equal(Object.keys(t.store.get('hidx') as object).length, MAX_HANDOFFS);
  assert.equal([...t.store.keys()].filter((k) => k.startsWith('h:')).length, MAX_HANDOFFS);
});

test('guessing codes: five wrong ones and the sender is paused, a right code clears the count, and the pause ends', async () => {
  const t = setup();
  for (let i = 0; i < MAX_WRONG; i++) assert.equal((await t.core.claimHandoff('447700900001', 'AAAAAA')).status, 'bad');
  const { code } = await t.core.createHandoff(SCAN_ITEM);
  assert.equal((await t.core.claimHandoff('447700900001', code)).status, 'blocked'); // even the right code, while paused
  assert.equal((await t.core.claimHandoff('447700900002', 'AAAAAA')).status, 'bad'); // someone else is not paused
  t.tick(WRONG_WINDOW_MS + 1);
  assert.equal((await t.core.claimHandoff('447700900001', code)).status, 'ok');
  assert.equal((await t.core.claimHandoff('447700900001', 'AAAAAA')).status, 'bad');
  assert.deepEqual((t.store.get('wrong') as Record<string, number[]>)['447700900001']!.length, 1);
});

test('a question time-out alarm is not lost when a handoff is created later', async () => {
  const t = setup();
  await t.core.ask(JOB); // alarm for its time-out
  const q = t.alarm()!;
  await t.core.createHandoff(SCAN_ITEM); // its alarm is later, the earlier one must stay
  assert.equal(t.alarm(), q);
});

test('chat topics: kept per person, forgotten after two quiet hours, and refreshed by asking', async () => {
  const t = setup();
  assert.equal(await t.core.getSession('a'), null);
  await t.core.setSession('a', 'Glass', 'Glass fact');
  assert.deepEqual(await t.core.getSession('a'), { topic: 'Glass', fact: 'Glass fact' });
  t.tick(SESSION_TTL_MS - 1000);
  assert.ok(await t.core.getSession('a')); // asking kept it alive
  t.tick(SESSION_TTL_MS - 1000);
  assert.ok(await t.core.getSession('a'));
  t.tick(SESSION_TTL_MS + 1);
  assert.equal(await t.core.getSession('a'), null);
  assert.ok(!JSON.stringify(t.store.get('sessions')).includes('"a"'));
});

test('a scanned photo starts a chat topic, an unsure one does not', async () => {
  const t = setup();
  await t.core.scan(PHOTO);
  await t.core.onPhoneMessage(scanned('job1'));
  assert.equal((await t.core.getSession('447700900001'))!.topic, 'Batteries or electricals');
  const u = setup();
  await u.core.scan(PHOTO);
  await u.core.onPhoneMessage(scanned('job1', { ...RESULT, uncertain: true }));
  assert.equal(await u.core.getSession('447700900001'), null);
});

test('codes: "My scan: CODE" is recognised, random codes use only readable characters', () => {
  assert.equal(parseCode('My scan: z8t24g'), 'Z8T24G');
  assert.equal(parseCode('  my scan - Z8T24G!  '), 'Z8T24G');
  assert.equal(parseCode('My scan: Z8T24'), null);
  assert.equal(parseCode('My scan: Z8T240'), null); // 0 is not in the alphabet
  assert.equal(parseCode('hello My scan: Z8T24G'), null);
  for (let i = 0; i < 200; i++) assert.match(newCode(), /^[A-HJKMNP-Z2-9]{6}$/);
  // bytes that would favour the first characters are skipped, not wrapped round
  let calls = 0;
  const biased = newCode((b) => {
    calls += 1;
    b.fill(calls === 1 ? 255 : 0);
  });
  assert.equal(biased, 'AAAAAA');
  assert.equal(calls, 2);
});

test('what the app sends is checked: kinds, sizes, photo type by its first bytes', () => {
  const ok = validateHandoff({ kind: 'scan', result: { label: 'Glass', steps: ['Rinse'] } }, '/9j/4AAQSkZJRgABAQ');
  assert.ok(!('error' in ok) && ok.photo?.mime === 'image/jpeg');
  const png = validateHandoff({ kind: 'scan', result: { label: 'Glass' } }, 'iVBORw0KGgoAAAANSUhEUgAA');
  assert.ok(!('error' in png) && png.photo?.mime === 'image/png');
  assert.deepEqual(validateHandoff({ kind: 'scan', result: { label: 'Glass' } }, 'AAAAAAAAAAAAAAAAAAAA'), { error: 'the photo must be a JPEG or PNG' });
  assert.deepEqual(validateHandoff({ kind: 'scan', result: { label: 'Glass' } }, 'A'.repeat(MAX_PHOTO_BASE64 + 4)), { error: 'the photo is too big' });
  assert.deepEqual(validateHandoff({ kind: 'scan', result: { label: 'Glass' } }, ''), { error: 'the photo is empty' });
  assert.deepEqual(validateHandoff({ kind: 'scan', result: {} }, null), { error: 'the scan result needs a label' });
  assert.deepEqual(validateHandoff({ kind: 'nope' }, null), { error: 'kind must be scan or chat' });
  assert.deepEqual(validateHandoff(null, null), { error: 'payload must be an object' });
  const chat = validateHandoff({ kind: 'chat', messages: [{ from: 'user', text: ' hi ' }, { from: 'verde', text: 'x'.repeat(900) }] }, null);
  assert.ok(!('error' in chat) && chat.payload.kind === 'chat' && chat.payload.messages[0]!.text === 'hi' && chat.payload.messages[1]!.text.length === 400);
  assert.deepEqual(validateHandoff({ kind: 'chat', messages: [] }, null), { error: 'messages must be a list of 1 to 6 messages' });
  assert.deepEqual(validateHandoff({ kind: 'chat', messages: [{ from: 'bot', text: 'x' }] }, null), { error: 'each message needs from: user or verde' });
  assert.deepEqual(validateHandoff({ kind: 'chat', messages: [{ from: 'user', text: 'hi' }] }, '/9j/4AAQSkZJRgABAQ'), { error: 'a chat handoff has no photo' });
});
