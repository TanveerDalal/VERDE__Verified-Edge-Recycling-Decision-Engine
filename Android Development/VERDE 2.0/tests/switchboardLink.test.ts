import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PiError } from '../src/api/http';
import {
  createSwitchboardLink,
  DEAD_AFTER_MS,
  type LinkDeps,
  PING_MS,
  POLL_WAIT_MS,
  type SocketLike,
} from '../src/logic/switchboardLink';

class FakeSocket implements SocketLike {
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  send(d: string) { this.sent.push(d); }
  close() { this.closed = true; }
  open() { this.onopen?.(); }
  receive(data: unknown) { this.onmessage?.({ data }); }
  drop() { this.onclose?.(); }
}

function setup(opts: { check?: () => Promise<void>; autoOpen?: boolean } = {}) {
  let clock = 0;
  const sockets: FakeSocket[] = [];
  const timeouts = new Map<number, { fn: () => void; ms: number }>();
  const intervals = new Map<number, () => void>();
  let id = 0;
  const deps: LinkDeps = {
    check: opts.check ?? (async () => {}),
    open: () => {
      const s = new FakeSocket();
      sockets.push(s);
      if (opts.autoOpen !== false) queueMicrotask(() => s.open());
      return s;
    },
    now: () => clock,
    setTimeout: (fn, ms) => (timeouts.set(++id, { fn, ms }), id),
    clearTimeout: (t) => void timeouts.delete(t as number),
    setInterval: (fn) => (intervals.set(++id, fn), id),
    clearInterval: (t) => void intervals.delete(t as number),
  };
  return {
    link: createSwitchboardLink(deps),
    sockets,
    advance: (ms: number) => void (clock += ms),
    fireTimeout: (ms: number) => { for (const [k, t] of [...timeouts]) if (t.ms === ms) { timeouts.delete(k); t.fn(); } },
    fireInterval: () => { for (const fn of [...intervals.values()]) fn(); },
    intervalCount: () => intervals.size,
  };
}
const tick = () => new Promise((r) => setImmediate(r));
const ask = (id: string) => JSON.stringify({ type: 'ask', id, question: 'Where do batteries go?', fact: 'Batteries \u2192 Special collection point.' });

test('a question sent down the line comes out of poll, and the answer goes back up', async () => {
  const t = setup();
  const p = t.link.poll();
  await tick();
  t.sockets[0]!.receive(ask('j1'));
  assert.deepEqual(await p, { id: 'j1', question: 'Where do batteries go?', fact: 'Batteries \u2192 Special collection point.' });
  assert.equal(await t.link.reply('j1', 'Take them to a shop.'), true);
  assert.deepEqual(JSON.parse(t.sockets[0]!.sent[0]!), { type: 'answer', id: 'j1', text: 'Take them to a shop.' });
  assert.equal(t.sockets.length, 1);
});

test('questions that arrive together are handed out one at a time, in order', async () => {
  const t = setup();
  const p1 = t.link.poll();
  await tick();
  t.sockets[0]!.receive(ask('a'));
  t.sockets[0]!.receive(ask('b'));
  assert.equal((await p1)!.id, 'a');
  assert.equal((await t.link.poll())!.id, 'b');
});

test('a refused key stops before any connection is opened', async () => {
  const t = setup({ check: async () => { throw new PiError('no', 'auth'); } });
  await assert.rejects(t.link.poll(), (e: PiError) => e.kind === 'auth');
  assert.equal(t.sockets.length, 0);
});

test('a line that cannot be opened is an offline error and is cleaned up', async () => {
  const t = setup({ autoOpen: false });
  const p = t.link.poll();
  await tick();
  t.sockets[0]!.onerror?.();
  await assert.rejects(p, (e: PiError) => e.kind === 'offline');
  assert.equal(t.sockets[0]!.closed, true);
});

test('a quiet 25 seconds gives null, and the line stays open', async () => {
  const t = setup();
  const p = t.link.poll();
  await tick();
  t.fireTimeout(POLL_WAIT_MS);
  assert.equal(await p, null);
  assert.equal(t.sockets[0]!.closed, false);
});

test('if the line drops while waiting, poll says offline, and the next poll opens a fresh line', async () => {
  const t = setup();
  const p = t.link.poll();
  await tick();
  t.sockets[0]!.drop();
  await assert.rejects(p, (e: PiError) => e.kind === 'offline');
  const p2 = t.link.poll();
  await tick();
  assert.equal(t.sockets.length, 2);
  t.sockets[1]!.receive(ask('again'));
  assert.equal((await p2)!.id, 'again');
});

test('replying on a dead line is an offline error, never a silent success', async () => {
  const t = setup();
  const p = t.link.poll();
  await tick();
  t.sockets[0]!.drop();
  await assert.rejects(p);
  await assert.rejects(t.link.reply('x', 'y'), (e: PiError) => e.kind === 'offline');
});

test('it pings, takes pongs as proof of life, and drops a line that has gone quiet', async () => {
  const t = setup();
  const p = t.link.poll();
  await tick();
  const s = t.sockets[0]!;
  t.advance(PING_MS);
  t.fireInterval();
  assert.deepEqual(s.sent, ['ping']);
  s.receive('pong');
  t.advance(DEAD_AFTER_MS - 1000);
  t.fireInterval();
  assert.equal(s.closed, false);
  t.advance(DEAD_AFTER_MS + 1);
  t.fireInterval();
  assert.equal(s.closed, true);
  await assert.rejects(p, (e: PiError) => e.kind === 'offline');
});

test('an abort ends the wait quietly, and close() stops everything for good', async () => {
  const t = setup();
  const c = new AbortController();
  const p = t.link.poll(c.signal);
  await tick();
  c.abort();
  assert.equal(await p, null);
  t.link.close();
  assert.equal(t.sockets[0]!.closed, true);
  assert.equal(t.intervalCount(), 0);
  await assert.rejects(t.link.poll(), (e: PiError) => e.kind === 'offline');
});

test('messages that are not questions are ignored', async () => {
  const t = setup();
  const p = t.link.poll();
  await tick();
  t.sockets[0]!.receive('not json');
  t.sockets[0]!.receive(JSON.stringify({ type: 'ask', id: 5 }));
  t.sockets[0]!.receive(new ArrayBuffer(4));
  t.fireTimeout(POLL_WAIT_MS);
  assert.equal(await p, null);
});

// ---- photos ----
const photoMsg = (id: string) => JSON.stringify({ type: 'scan', id, mime: 'image/jpeg', image: '/9j/4AAQ' });

test('a photo sent down the line comes out of poll as a scan job, and the result goes back up', async () => {
  const t = setup();
  const p = t.link.poll();
  await tick();
  t.sockets[0]!.receive(photoMsg('s1'));
  const job = await p;
  assert.deepEqual(job, { id: 's1', image: '/9j/4AAQ' });
  const report = { label: 'Glass', confidence: 0.9, uncertain: false, bin: 'Glass recycling', steps: ['Rinse it'], warnings: [], why_it_matters: 'Glass is endlessly recyclable.' };
  assert.equal(await t.link.replyScan('s1', report), true);
  assert.deepEqual(JSON.parse(t.sockets[0]!.sent[0]!), { type: 'scanned', id: 's1', result: report });
});

test('when the phone could not scan, it says so (null report)', async () => {
  const t = setup();
  const p = t.link.poll();
  await tick();
  t.sockets[0]!.receive(photoMsg('s2'));
  await p;
  await t.link.replyScan('s2', null);
  assert.deepEqual(JSON.parse(t.sockets[0]!.sent[0]!), { type: 'scan_failed', id: 's2' });
});

test('a scan message without a picture or an id is ignored', async () => {
  const t = setup();
  const p = t.link.poll();
  await tick();
  t.sockets[0]!.receive(JSON.stringify({ type: 'scan', id: 's3' }));
  t.sockets[0]!.receive(JSON.stringify({ type: 'scan', image: 'abc' }));
  t.fireTimeout(POLL_WAIT_MS);
  assert.equal(await p, null);
});

test('replying with a scan result on a dead line is an offline error', async () => {
  const t = setup();
  const p = t.link.poll();
  await tick();
  t.sockets[0]!.drop();
  await assert.rejects(p);
  await assert.rejects(t.link.replyScan('x', null), (e: PiError) => e.kind === 'offline');
});
