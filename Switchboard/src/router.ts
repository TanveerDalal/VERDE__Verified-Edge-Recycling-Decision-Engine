// The switchboard's front door.
//  - Meta's calls are checked (signature) and then go one of two ways, depending on the mode the app chose:
//      pi    -> handed to the Pi bot unchanged
//      phone -> answered here (safety check, checked facts) with the phone's Llama writing the answer
//    Neither mode ever falls back to the other. If the chosen side is down, the person is told.
//  - The VERDE app talks to /api/* with its own device key.
// Nothing about a message (text, sender, photo) is ever written to the log, only status codes.

import { challengeReply, safeEqual, signatureOk } from './meta';
import { fetchPhoto, sendImage, sendText } from './graph';
import { MAX_PHOTO_BASE64, validateHandoff } from './handoff';
import { type Hub, parseAllowed, phoneFlow } from './flow';
import { type HubApi, type HubNamespace, hubClient } from './hubclient';
import { parseIncoming } from './parse';
import type { Mode } from './core';

export interface Env {
  WHATSAPP_VERIFY_TOKEN: string; // the same words that are typed in the Meta dashboard
  WHATSAPP_APP_SECRET: string; // Meta app secret, signs every call
  PI_WEBHOOK_URL: string; // the Pi bot's public webhook address (its ngrok address + /webhook)
  DEVICE_TOKEN: string; // the VERDE app's key to /api/*
  WHATSAPP_ACCESS_TOKEN: string; // to send replies in phone mode
  WHATSAPP_PHONE_NUMBER_ID: string;
  WHATSAPP_ALLOWED_NUMBERS?: string; // optional: only answer these numbers (digits, comma separated)
  GRAPH_VERSION?: string;
  HUB: HubNamespace;
}

export interface Ctx {
  waitUntil(promise: Promise<unknown>): void;
}

export const MAX_BODY_BYTES = 1_000_000; // a WhatsApp text or photo notice is a few KB; anything bigger is not Meta
const FORWARD_TIMEOUT_MS = 20_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Pass Meta's call on to the Pi bot byte for byte, with Meta's own signature, so the Pi can check it again. */
export async function forwardToPi(env: Pick<Env, 'PI_WEBHOOK_URL'>, body: ArrayBuffer, signature: string): Promise<number | null> {
  try {
    const res = await fetch(env.PI_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signature,
        'ngrok-skip-browser-warning': '1',
      },
      body,
      signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
    });
    return res.status;
  } catch {
    return null; // the Pi or its tunnel is not reachable
  }
}

/** Is the Pi bot answering? Asks its /health, the same server that gets the forwarded calls. */
export async function piReachable(env: Pick<Env, 'PI_WEBHOOK_URL'>): Promise<boolean> {
  try {
    const url = new URL(env.PI_WEBHOOK_URL);
    url.pathname = '/health';
    url.search = '';
    const res = await fetch(url.toString(), { headers: { 'ngrok-skip-browser-warning': '1' }, signal: AbortSignal.timeout(4000) });
    return res.ok;
  } catch {
    return false;
  }
}

async function deviceOk(req: Request, env: Env): Promise<boolean> {
  const header = req.headers.get('authorization') ?? '';
  if (!env.DEVICE_TOKEN || !header.startsWith('Bearer ')) return false;
  return safeEqual(header.slice('Bearer '.length), env.DEVICE_TOKEN);
}

async function webhook(req: Request, env: Env, ctx: Ctx, hub: HubApi): Promise<Response> {
  const url = new URL(req.url);
  if (!env.WHATSAPP_APP_SECRET || !env.WHATSAPP_VERIFY_TOKEN) return json({ error: 'not configured' }, 500);

  if (req.method === 'GET') return challengeReply(url, env.WHATSAPP_VERIFY_TOKEN);
  if (req.method !== 'POST') return json({ error: 'not found' }, 404);

  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_BYTES) return json({ error: 'too large' }, 413);
  const body = await req.arrayBuffer();
  if (body.byteLength > MAX_BODY_BYTES) return json({ error: 'too large' }, 413);

  const signature = req.headers.get('x-hub-signature-256');
  if (!(await signatureOk(body, signature, env.WHATSAPP_APP_SECRET))) return json({ error: 'forbidden' }, 403);

  let mode: Mode;
  try {
    mode = await hub.getMode();
  } catch {
    // We can't tell which side should answer. Say so to Meta (it retries), rather than guess.
    console.log('mode unknown: hub not reachable');
    return json({ error: 'try again' }, 503);
  }

  // Meta wants a quick 200. The real work carries on after the answer is sent.
  if (mode === 'pi') {
    ctx.waitUntil(
      (async () => {
        const status = env.PI_WEBHOOK_URL ? await forwardToPi(env, body, signature as string) : null;
        console.log(`forward to pi: ${status === null ? 'not reachable' : `HTTP ${status}`}`);
      })(),
    );
  } else {
    const messages = parseIncoming(new TextDecoder().decode(body));
    ctx.waitUntil(
      phoneFlow(messages, {
        hub,
        send: (to, text) => sendText(env, to, text),
        fetchPhoto: (id) => fetchPhoto(env, id),
        sendImage: (to, b64, mime, caption) => sendImage(env, to, b64, mime, caption),
        allowed: parseAllowed(env.WHATSAPP_ALLOWED_NUMBERS),
      }).catch(() =>
        console.log('phone flow failed'),
      ),
    );
  }
  return json({ ok: true });
}

async function api(req: Request, env: Env, hub: HubApi, path: string): Promise<Response> {
  if (!(await deviceOk(req, env))) return json({ error: 'forbidden' }, 403);

  if (path === '/api/status' && req.method === 'GET') {
    const s = await hub.status();
    return json({ ...s, piReachable: s.mode === 'pi' ? await piReachable(env) : null });
  }
  if (path === '/api/mode' && req.method === 'PUT') {
    const { mode } = ((await req.json().catch(() => ({}))) as { mode?: unknown });
    if (mode !== 'pi' && mode !== 'phone') return json({ error: 'mode must be pi or phone' }, 400);
    await hub.setMode(mode);
    return json({ mode });
  }
  if (path === '/api/ws' && req.method === 'GET') {
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'expected websocket' }, 426);
    return hub.connect(req);
  }
  if (path === '/api/handoff' && req.method === 'POST') {
    const declared = Number(req.headers.get('content-length') ?? '0');
    if (declared > MAX_PHOTO_BASE64 + 20_000) return json({ error: 'too large' }, 413);
    const text = await req.text();
    if (text.length > MAX_PHOTO_BASE64 + 20_000) return json({ error: 'too large' }, 413);
    let body: { payload?: unknown; photo?: unknown };
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      return json({ error: 'body must be JSON' }, 400);
    }
    const item = validateHandoff(body?.payload, body?.photo);
    if ('error' in item) return json({ error: item.error }, 400);
    const made = await hub.createHandoff(item);
    return json({ code: made.code, expires_in: made.expiresIn });
  }
  return json({ error: 'not found' }, 404);
}

export async function handle(req: Request, env: Env, ctx: Ctx, hub: HubApi = hubClient(env.HUB)): Promise<Response> {
  const path = new URL(req.url).pathname;
  try {
    if (req.method === 'GET' && path === '/health') return json({ status: 'ok' });
    if (path === '/webhook') return await webhook(req, env, ctx, hub);
    if (path.startsWith('/api/')) return await api(req, env, hub, path);
    return json({ error: 'not found' }, 404);
  } catch {
    console.log('request failed');
    return json({ error: 'something went wrong' }, 500);
  }
}

export type { Hub };
