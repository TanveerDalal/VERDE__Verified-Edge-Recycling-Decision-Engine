import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, test } from 'node:test';
import { SAFETY_REPLY, ANSWER_UNKNOWN } from '../src/facts';
import { HANDOFF_PHONE_MODE_REPLY, PHOTO_PHONE_MODE_REPLY } from '../src/replies';
import { type Ctx, handle } from '../src/router';
import { ENV, type FakeHub, fakeHub } from './fakes';

const sign = (body: string) => 'sha256=' + createHmac('sha256', ENV.WHATSAPP_APP_SECRET).update(body).digest('hex');
const call = (id: string, from: string, type: string, text = '') =>
  JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ value: { messages: [{ id, from, type, ...(type === 'text' ? { text: { body: text } } : {}) }] } }] }],
  });

let hub: FakeHub;
let fetched: { url: string; body: unknown }[] = [];
let logged: string[] = [];
let pending: Promise<unknown>[] = [];
const ctx: Ctx = { waitUntil: (p) => void pending.push(p) };
const realFetch = globalThis.fetch;
const realLog = console.log;

beforeEach(() => {
  hub = fakeHub('phone');
  fetched = [];
  logged = [];
  pending = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    fetched.push({ url: u, body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body });
    return new Response(u.endsWith('/health') ? '{"status":"ok"}' : '{}', { status: 200 });
  }) as typeof fetch;
  console.log = (...a: unknown[]) => void logged.push(a.join(' '));
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.log = realLog;
});

const deliver = async (body: string, env = ENV) => {
  const res = await handle(
    new Request('https://sb.example.test/webhook', { method: 'POST', body, headers: { 'x-hub-signature-256': sign(body) } }),
    env,
    ctx,
    hub,
  );
  await Promise.all(pending);
  return res;
};
const graphSends = () => fetched.filter((f) => f.url.startsWith('https://graph.facebook.com/')).map((f) => (f.body as { to: string; text: { body: string } }));
const toPi = () => fetched.filter((f) => f.url === ENV.PI_WEBHOOK_URL);
const api = (path: string, init: RequestInit = {}, key: string | null = ENV.DEVICE_TOKEN) =>
  handle(new Request(`https://sb.example.test${path}`, { ...init, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(init.headers as object) } }), ENV, ctx, hub);

test('phone mode: a question with a checked fact goes to the phone and nothing goes to the Pi', async () => {
  const res = await deliver(call('m1', '447700900001', 'text', 'Where do batteries go?'));
  assert.equal(res.status, 200);
  assert.equal(hub.asked.length, 1);
  assert.equal(hub.asked[0]!.sender, '447700900001');
  assert.match(hub.asked[0]!.fact, /Special collection point/);
  assert.equal(toPi().length, 0);
});

test('phone mode never calls the Pi, whatever the message is', async () => {
  for (const [i, m] of [['text', 'hi'], ['text', 'I want to die'], ['image', ''], ['text', 'My scan: Z8T24G'], ['audio', ''], ['text', 'glass jar']].entries()) {
    await deliver(call(`n${i}`, '447700900001', m![0]!, m![1]));
  }
  assert.equal(toPi().length, 0);
  assert.ok(!fetched.some((f) => f.url.includes('pi.example.test')));
});

test('phone mode: safety words are answered at once and never reach the phone', async () => {
  await deliver(call('m2', '447700900001', 'text', 'I want to die'));
  assert.deepEqual(graphSends(), [{ messaging_product: 'whatsapp', to: '447700900001', type: 'text', text: { body: SAFETY_REPLY } }]);
  assert.equal(hub.asked.length, 0);
});

test('phone mode: greetings and unknown questions are answered here even with the phone off', async () => {
  hub.connected = false;
  await deliver(call('m3', '447700900001', 'text', 'what is the meaning of life'));
  assert.equal(graphSends()[0]!.text.body, ANSWER_UNKNOWN);
  assert.equal(hub.asked.length, 0);
});

test('phone mode: photos and scan codes get an honest "not in phone mode yet" and do not go to the Pi', async () => {
  await deliver(call('m4', '447700900001', 'image'));
  await deliver(call('m5', '447700900001', 'text', 'My scan: Z8T24G'));
  assert.deepEqual(graphSends().map((s) => s.text.body), [PHOTO_PHONE_MODE_REPLY, HANDOFF_PHONE_MODE_REPLY]);
});

test('phone mode: a repeat of the same message id is handled once', async () => {
  const body = call('same', '447700900001', 'text', 'where do batteries go');
  await deliver(body);
  await deliver(body);
  assert.equal(hub.asked.length, 1);
});

test('phone mode: only allowed numbers are answered when a list is set', async () => {
  const env = { ...ENV, WHATSAPP_ALLOWED_NUMBERS: '447700900002, 447700900003' };
  await deliver(call('a1', '447700900001', 'text', 'hi'), env);
  await deliver(call('a2', '447700900002', 'text', 'hi'), env);
  assert.deepEqual(graphSends().map((s) => s.to), ['447700900002']);
});

test('phone mode: if the hub cannot be asked for the mode, Meta is told to retry and nobody is guessed for', async () => {
  hub.down = true;
  const res = await deliver(call('d1', '447700900001', 'text', 'where do batteries go'));
  assert.equal(res.status, 503);
  assert.equal(toPi().length, 0);
  assert.equal(graphSends().length, 0);
});

test('pi mode: calls go to the Pi and the phone path is not used', async () => {
  hub.mode = 'pi';
  await deliver(call('p1', '447700900001', 'text', 'where do batteries go'));
  assert.equal(toPi().length, 1);
  assert.equal(hub.asked.length, 0);
  assert.equal(graphSends().length, 0);
});

test('phone mode: nothing private is logged', async () => {
  await deliver(call('l1', '447700900001', 'text', 'where do batteries go'));
  await deliver(call('l2', '447700900001', 'text', 'I want to die'));
  assert.ok(!logged.join(' ').match(/batter|447700|die/i));
});

test('api: no key or a wrong key is refused', async () => {
  assert.equal((await api('/api/status', {}, null)).status, 403);
  assert.equal((await api('/api/status', {}, 'wrong')).status, 403);
  assert.equal((await api('/api/mode', { method: 'PUT', body: '{"mode":"phone"}' }, 'wrong')).status, 403);
  assert.equal((await api('/api/ws', { headers: { upgrade: 'websocket' } }, 'wrong')).status, 403);
  assert.equal(hub.connects, 0);
});

test('api: status reports the mode, the phone, and (in Pi mode only) whether the Pi answers', async () => {
  hub.mode = 'phone';
  assert.deepEqual(await (await api('/api/status')).json(), { mode: 'phone', phoneConnected: true, piReachable: null });
  assert.equal(fetched.length, 0);
  hub.mode = 'pi';
  assert.deepEqual(await (await api('/api/status')).json(), { mode: 'pi', phoneConnected: true, piReachable: true });
  assert.equal(fetched[0]!.url, 'https://pi.example.test/health');
});

test('api: the mode can be set to pi or phone and nothing else', async () => {
  assert.equal((await api('/api/mode', { method: 'PUT', body: '{"mode":"pi"}' })).status, 200);
  assert.equal(hub.mode, 'pi');
  assert.equal((await api('/api/mode', { method: 'PUT', body: '{"mode":"phone"}' })).status, 200);
  assert.equal(hub.mode, 'phone');
  for (const bad of ['{"mode":"cloud"}', '{}', 'nope']) assert.equal((await api('/api/mode', { method: 'PUT', body: bad })).status, 400);
  assert.equal(hub.mode, 'phone');
});

test('api: the phone connection needs the key and a websocket upgrade', async () => {
  assert.equal((await api('/api/ws')).status, 426);
  assert.equal((await api('/api/ws', { headers: { upgrade: 'websocket' } })).status, 200);
  assert.equal(hub.connects, 1);
});

test('missing device key setting refuses everything on /api', async () => {
  const res = await handle(new Request('https://sb.example.test/api/status', { headers: { authorization: 'Bearer ' } }), { ...ENV, DEVICE_TOKEN: '' }, ctx, hub);
  assert.equal(res.status, 403);
});
