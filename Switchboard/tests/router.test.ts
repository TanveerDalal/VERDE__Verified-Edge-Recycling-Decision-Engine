import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, test } from 'node:test';
import { challengeReply, signatureOk } from '../src/meta';
import { type Ctx, type Env, handle, MAX_BODY_BYTES } from '../src/router';

// Made-up values, never real ones.
const ENV: Env = {
  WHATSAPP_VERIFY_TOKEN: 'verify-words-for-tests',
  WHATSAPP_APP_SECRET: 'app-secret-for-tests',
  PI_WEBHOOK_URL: 'https://pi.example.test/webhook',
};

const sign = (body: string, secret = ENV.WHATSAPP_APP_SECRET) =>
  'sha256=' + createHmac('sha256', secret).update(body).digest('hex');

const BODY = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ text: { body: 'Where do batteries go?' } }] } }] }] });

let forwarded: { url: string; init: RequestInit }[] = [];
let logged: string[] = [];
let pending: Promise<unknown>[] = [];
const ctx: Ctx = { waitUntil: (p) => void pending.push(p) };
const realFetch = globalThis.fetch;
const realLog = console.log;

beforeEach(() => {
  forwarded = [];
  logged = [];
  pending = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    forwarded.push({ url: String(url), init: init ?? {} });
    return new Response('ok', { status: 200 });
  }) as typeof fetch;
  console.log = (...a: unknown[]) => void logged.push(a.join(' '));
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.log = realLog;
});

const post = (body: string, headers: Record<string, string> = {}) =>
  new Request('https://sb.example.test/webhook', { method: 'POST', body, headers });
const settle = () => Promise.all(pending);

test('a correctly signed call is answered 200 and handed to the Pi byte for byte', async () => {
  const res = await handle(post(BODY, { 'x-hub-signature-256': sign(BODY) }), ENV, ctx);
  await settle();
  assert.equal(res.status, 200);
  assert.equal(forwarded.length, 1);
  assert.equal(forwarded[0]!.url, ENV.PI_WEBHOOK_URL);
  const sent = forwarded[0]!.init;
  assert.equal(new TextDecoder().decode(sent.body as ArrayBuffer), BODY);
  assert.equal((sent.headers as Record<string, string>)['x-hub-signature-256'], sign(BODY));
});

test('a call with a wrong, missing or malformed signature is refused and goes nowhere', async () => {
  const badHeaders: Record<string, string>[] = [
    { 'x-hub-signature-256': sign(BODY, 'some-other-secret') },
    {},
    { 'x-hub-signature-256': 'sha256=zzzz' },
    { 'x-hub-signature-256': 'md5=abcd' },
    { 'x-hub-signature-256': 'sha256=' },
  ];
  for (const headers of badHeaders) {
    const res = await handle(post(BODY, headers), ENV, ctx);
    assert.equal(res.status, 403);
  }
  await settle();
  assert.equal(forwarded.length, 0);
});

test('a body changed after signing is refused', async () => {
  const res = await handle(post(BODY + ' ', { 'x-hub-signature-256': sign(BODY) }), ENV, ctx);
  assert.equal(res.status, 403);
});

test('an oversize body is refused before it is read', async () => {
  const big = 'x'.repeat(MAX_BODY_BYTES + 1);
  const res = await handle(post(big, { 'x-hub-signature-256': sign(big), 'content-length': String(big.length) }), ENV, ctx);
  assert.equal(res.status, 413);
  assert.equal(forwarded.length, 0);
});

test('nothing about the message reaches the log, only the status', async () => {
  await handle(post(BODY, { 'x-hub-signature-256': sign(BODY) }), ENV, ctx);
  await settle();
  assert.deepEqual(logged, ['forward to pi: HTTP 200']);
  assert.ok(!logged.join(' ').includes('batteries'));
});

test('if the Pi cannot be reached, Meta still gets its 200 and the log says so', async () => {
  globalThis.fetch = (async () => {
    throw new TypeError('connection refused');
  }) as typeof fetch;
  const res = await handle(post(BODY, { 'x-hub-signature-256': sign(BODY) }), ENV, ctx);
  await settle();
  assert.equal(res.status, 200);
  assert.deepEqual(logged, ['forward to pi: not reachable']);
});

test('missing secrets mean the switchboard refuses to work, never to accept unsigned calls', async () => {
  const res = await handle(post(BODY, { 'x-hub-signature-256': sign(BODY) }), { ...ENV, WHATSAPP_APP_SECRET: '' }, ctx);
  assert.equal(res.status, 500);
  const res2 = await handle(new Request('https://sb.example.test/webhook'), { ...ENV, WHATSAPP_VERIFY_TOKEN: '' }, ctx);
  assert.equal(res2.status, 500);
});

test('Meta can verify the address once: right token gets the challenge back, wrong token does not', async () => {
  const ok = await handle(
    new Request('https://sb.example.test/webhook?hub.mode=subscribe&hub.verify_token=verify-words-for-tests&hub.challenge=12345'),
    ENV,
    ctx,
  );
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), '12345');
  for (const q of [
    'hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1',
    'hub.mode=unsubscribe&hub.verify_token=verify-words-for-tests&hub.challenge=1',
    'hub.mode=subscribe&hub.verify_token=verify-words-for-tests',
  ]) {
    const res = await handle(new Request('https://sb.example.test/webhook?' + q), ENV, ctx);
    assert.equal(res.status, 403);
  }
});

test('health works, unknown paths and methods are 404', async () => {
  assert.equal((await handle(new Request('https://sb.example.test/health'), ENV, ctx)).status, 200);
  assert.equal((await handle(new Request('https://sb.example.test/nope'), ENV, ctx)).status, 404);
  assert.equal((await handle(new Request('https://sb.example.test/webhook', { method: 'DELETE' }), ENV, ctx)).status, 404);
});

test('signatureOk and challengeReply on their own', async () => {
  const buf = new TextEncoder().encode(BODY).buffer as ArrayBuffer;
  assert.equal(await signatureOk(buf, sign(BODY), ENV.WHATSAPP_APP_SECRET), true);
  assert.equal(await signatureOk(buf, sign(BODY), ''), false);
  assert.equal(challengeReply(new URL('https://x.test/?hub.mode=subscribe&hub.verify_token=a&hub.challenge=c'), '').status, 403);
});
