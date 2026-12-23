import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, test } from 'node:test';
import { SAFETY_REPLY, ANSWER_UNKNOWN } from '../src/facts';
import { BAD_CODE_REPLY, HANDOFF_SCAN_FOOTER, PHOTO_DOWNLOAD_REPLY, PHOTO_FORMAT_REPLY, PHOTO_TOO_BIG_REPLY, TOO_MANY_CODES_REPLY } from '../src/replies';
import type { Claim } from '../src/core';
import { type Ctx, handle } from '../src/router';
import { ENV, type FakeHub, fakeHub } from './fakes';

const sign = (body: string) => 'sha256=' + createHmac('sha256', ENV.WHATSAPP_APP_SECRET).update(body).digest('hex');
const call = (id: string, from: string, type: string, text = '', mediaId: string | null = '5550001') =>
  JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            value: {
              messages: [
                {
                  id,
                  from,
                  type,
                  ...(type === 'text' ? { text: { body: text } } : {}),
                  ...(type === 'image' && mediaId ? { image: { id: mediaId } } : {}),
                },
              ],
            },
          },
        ],
      },
    ],
  });

let hub: FakeHub;
let fetched: { url: string; body: unknown; auth: string | null }[] = [];
// What Meta's media endpoints answer in each test (changed per test).
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
let media: { info: Response; file: Response };
const goodMedia = () => ({
  info: new Response(JSON.stringify({ url: 'https://lookaside.test/photo', mime_type: 'image/jpeg', file_size: 8 }), { status: 200 }),
  file: new Response(JPEG, { status: 200 }),
});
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
  media = goodMedia();
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    fetched.push({
      url: u,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body,
      auth: (init?.headers as Record<string, string> | undefined)?.authorization ?? null,
    });
    if (/^https:\/\/graph\.facebook\.com\/v23\.0\/\d+$/.test(u)) return media.info;
    if (u === 'https://lookaside.test/photo') return media.file;
    return new Response(u.endsWith('/health') ? '{"status":"ok"}' : u.endsWith('/media') ? '{"id":"media1"}' : '{}', { status: 200 });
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
const graphSends = () =>
  fetched.filter((f) => f.url.startsWith('https://graph.facebook.com/') && (f.body as { type?: string } | undefined)?.type === 'text').map((f) => f.body as { to: string; text: { body: string } });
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

const RESULT = { label: 'Glass', confidence: 0.9, uncertain: false, bin: 'Glass recycling', steps: ['Rinse it', 'Take the lid off'], warnings: ['Wrap broken glass'], why: 'Glass recycles forever.' };
const scanClaim = (photo = true): Claim => ({
  status: 'ok',
  payload: { kind: 'scan', result: RESULT },
  ...(photo ? { photo: { base64: '/9j/4AAQ', mime: 'image/jpeg' as const } } : {}),
});
const sentBodies = () => graphSends().map((s) => s.text.body);
const images = () => fetched.filter((f) => f.url.endsWith('/media') || (f.body && (f.body as { type?: string }).type === 'image'));

test('phone mode: "My scan: CODE" claims the handoff from the hub, never the Pi, and a typo\'d code is just text', async () => {
  hub.claims.push({ status: 'bad' });
  await deliver(call('c1', '447700900001', 'text', 'My scan: z8t24g'));
  assert.deepEqual(hub.claimed, [{ sender: '447700900001', code: 'Z8T24G' }]);
  assert.deepEqual(sentBodies(), [BAD_CODE_REPLY]);
  assert.equal(toPi().length, 0);
  await deliver(call('c2', '447700900001', 'text', 'My scan: 0OIL1')); // not made of code characters: ordinary text
  assert.equal(hub.claimed.length, 1);
});

test('phone mode: too many wrong codes gets a pause message', async () => {
  hub.claims.push({ status: 'blocked' });
  await deliver(call('c3', '447700900001', 'text', 'My scan: Z8T24G'));
  assert.deepEqual(sentBodies(), [TOO_MANY_CODES_REPLY]);
});

test('phone mode: a scan handoff sends the photo with the headline, then the steps, and starts the chat topic', async () => {
  hub.claims.push(scanClaim());
  await deliver(call('c4', '447700900001', 'text', 'My scan: Z8T24G'));
  const caption = (fetched.find((f) => (f.body as { type?: string })?.type === 'image')!.body as { image: { caption: string } }).image.caption;
  assert.ok(caption.startsWith('\u267B\uFE0F Glass (90% sure)\nPut it in: Glass recycling'));
  assert.ok(!caption.includes('What to do'));
  const rest = sentBodies().filter((b) => b.includes('What to do'));
  assert.equal(rest.length, 1);
  assert.ok(rest[0]!.endsWith(HANDOFF_SCAN_FOOTER));
  assert.equal(hub.sessions['447700900001']!.topic, 'Glass');
});

test('phone mode: if Meta refuses the picture, the words still go out in one message', async () => {
  hub.claims.push(scanClaim());
  const before = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) =>
    String(url).endsWith('/media') ? new Response('no', { status: 400 }) : before(url, init)) as typeof fetch;
  await deliver(call('c5', '447700900001', 'text', 'My scan: Z8T24G'));
  const bodies = sentBodies();
  assert.equal(bodies.length, 1);
  assert.ok(bodies[0]!.startsWith('\u267B\uFE0F Glass') && bodies[0]!.includes('What to do') && bodies[0]!.endsWith(HANDOFF_SCAN_FOOTER));
});

test('phone mode: a scan handoff with no photo is sent as one text message', async () => {
  hub.claims.push(scanClaim(false));
  await deliver(call('c6', '447700900001', 'text', 'My scan: Z8T24G'));
  assert.equal(sentBodies().length, 1);
  assert.equal(images().length, 0);
});

test('phone mode: a chat handoff picks up the chat and remembers the last item asked about', async () => {
  hub.claims.push({
    status: 'ok',
    payload: { kind: 'chat', messages: [{ from: 'user', text: 'Where do batteries go?' }, { from: 'verde', text: 'To a shop.' }] },
  });
  await deliver(call('c7', '447700900001', 'text', 'My scan: Z8T24G'));
  assert.deepEqual(sentBodies(), ['Picked up your chat from the VERDE app.\n\nMy last answer was:\nTo a shop.\n\nWhat would you like to ask next?']);
  assert.ok(hub.sessions['447700900001']);
});

test('phone mode: a follow-up with no item of its own uses the chat topic, and moving on changes the topic', async () => {
  hub.sessions['447700900001'] = { topic: 'Glass', fact: 'Glass \u2192 Glass recycling. Rinse it.' };
  await deliver(call('f1', '447700900001', 'text', 'tell me more please'));
  assert.equal(hub.asked.length, 1);
  assert.equal(hub.asked[0]!.fact, 'Glass \u2192 Glass recycling. Rinse it.');
  assert.ok(hub.asked[0]!.question.includes('(We are talking about: Glass.)'));
  await deliver(call('f2', '447700900001', 'text', 'Where do batteries go?'));
  assert.equal(hub.sessions['447700900001']!.topic !== 'Glass', true);
});

test('phone mode: a greeting is not a follow-up, and with no topic an unknown question gets the built-in answer', async () => {
  hub.sessions['447700900001'] = { topic: 'Glass', fact: 'Glass fact' };
  await deliver(call('f3', '447700900001', 'text', 'hello'));
  assert.equal(hub.asked.length, 0);
  assert.equal(sentBodies().length, 1);
  hub.sessions = {};
  await deliver(call('f4', '447700900001', 'text', 'tell me more please'));
  assert.equal(hub.asked.length, 0);
});

test('phone mode: a photo is fetched with the Worker\'s own token and handed to the phone, nothing is sent yet', async () => {
  await deliver(call('p1', '447700900001', 'image'));
  assert.equal(hub.scanned.length, 1);
  assert.equal(hub.scanned[0]!.sender, '447700900001');
  assert.equal(hub.scanned[0]!.mime, 'image/jpeg');
  assert.equal(hub.scanned[0]!.image, Buffer.from(JPEG).toString('base64'));
  assert.deepEqual(graphSends(), []); // the reply comes when the phone has scanned it
  assert.ok(fetched.filter((f) => f.url.includes('5550001') || f.url.includes('lookaside')).every((f) => f.auth === `Bearer ${ENV.WHATSAPP_ACCESS_TOKEN}`));
  assert.equal(toPi().length, 0);
});

test('phone mode: a photo that is not a JPEG, is too big, or can\'t be downloaded gets a plain reply and is not scanned', async () => {
  media.info = new Response(JSON.stringify({ url: 'https://lookaside.test/photo', mime_type: 'image/png', file_size: 8 }));
  await deliver(call('p2', '447700900001', 'image'));
  media = goodMedia();
  media.info = new Response(JSON.stringify({ url: 'https://lookaside.test/photo', mime_type: 'image/jpeg', file_size: 9_000_000 }));
  await deliver(call('p3', '447700900001', 'image'));
  media = goodMedia();
  media.info = new Response('no', { status: 404 });
  await deliver(call('p4', '447700900001', 'image'));
  await deliver(call('p5', '447700900001', 'image', '', null)); // a photo notice with no picture id
  assert.deepEqual(graphSends().map((s) => s.text.body), [PHOTO_FORMAT_REPLY, PHOTO_TOO_BIG_REPLY, PHOTO_DOWNLOAD_REPLY, PHOTO_DOWNLOAD_REPLY]);
  assert.equal(hub.scanned.length, 0);
});

test('phone mode: a file that says JPEG but is not one is refused', async () => {
  media.file = new Response(new Uint8Array([1, 2, 3, 4, 5]));
  await deliver(call('p6', '447700900001', 'image'));
  assert.deepEqual(graphSends().map((s) => s.text.body), [PHOTO_FORMAT_REPLY]);
});

test('the log never holds a photo id or a sender', async () => {
  await deliver(call('p7', '447700900001', 'image'));
  assert.ok(!logged.join('\n').includes('5550001'));
  assert.ok(!logged.join('\n').includes('447700900001'));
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

const post = (body: unknown, key: string | null = ENV.DEVICE_TOKEN) =>
  api('/api/handoff', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }, key);

test('the app hands over a scan: it needs the device key, is checked, and gets a code back', async () => {
  const item = { payload: { kind: 'scan', result: { label: 'Glass', steps: ['Rinse it'] } }, photo: '/9j/4AAQSkZJRgABAQ' };
  assert.equal((await post(item, null)).status, 403);
  assert.equal((await post(item, 'wrong-key')).status, 403);
  assert.equal(hub.created.length, 0);
  const res = await post(item);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { code: 'ABC234', expires_in: 1800 });
  assert.equal(hub.created.length, 1);
  assert.equal(hub.created[0]!.photo?.mime, 'image/jpeg');
});

test('the app hands over a chat', async () => {
  const res = await post({ payload: { kind: 'chat', messages: [{ from: 'user', text: 'Where do batteries go?' }] } });
  assert.equal(res.status, 200);
  assert.equal(hub.created[0]!.payload.kind, 'chat');
});

test('rubbish, bad photos and huge bodies are refused with a short reason', async () => {
  assert.equal((await post('not json')).status, 400);
  const bad = await post({ payload: { kind: 'scan', result: { label: 'Glass' } }, photo: 'AAAAAAAAAAAAAAAAAAAA' });
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: 'the photo must be a JPEG or PNG' });
  const big = await post(JSON.stringify({ payload: { kind: 'scan', result: { label: 'Glass' } }, photo: 'A'.repeat(1_500_000) }));
  assert.equal(big.status, 413);
  assert.equal(hub.created.length, 0);
});

test('handoffs work in either mode (the app decides where WhatsApp answers come from)', async () => {
  hub.mode = 'pi';
  assert.equal((await post({ payload: { kind: 'chat', messages: [{ from: 'user', text: 'hi' }] } })).status, 200);
});
