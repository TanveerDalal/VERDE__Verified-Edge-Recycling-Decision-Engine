import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, test } from 'node:test';
import { SAFETY_REPLY, ANSWER_UNKNOWN } from '../src/facts';
import { HANDOFF_PHONE_MODE_REPLY, PHOTO_DOWNLOAD_REPLY, PHOTO_FORMAT_REPLY, PHOTO_TOO_BIG_REPLY } from '../src/replies';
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
const graphSends = () =>
  fetched.filter((f) => f.url.startsWith('https://graph.facebook.com/') && f.body).map((f) => f.body as { to: string; text: { body: string } });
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

test('phone mode: a scan code gets an honest "not in phone mode yet" and does not go to the Pi', async () => {
  await deliver(call('m5', '447700900001', 'text', 'My scan: Z8T24G'));
  assert.deepEqual(graphSends().map((s) => s.text.body), [HANDOFF_PHONE_MODE_REPLY]);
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
