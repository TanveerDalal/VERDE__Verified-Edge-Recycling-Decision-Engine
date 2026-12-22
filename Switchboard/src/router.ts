// The switchboard's front door. Stage 1: Meta's calls are checked and handed to the Pi bot unchanged.
// Nothing about a message (text, sender, photo) is ever written to the log, only status codes.

import { challengeReply, signatureOk } from './meta';

export interface Env {
  WHATSAPP_VERIFY_TOKEN: string; // the same words that are typed in the Meta dashboard
  WHATSAPP_APP_SECRET: string; // Meta app secret, signs every call
  PI_WEBHOOK_URL: string; // the Pi bot's public webhook address (its ngrok address + /webhook)
}

export interface Ctx {
  waitUntil(promise: Promise<unknown>): void;
}

export const MAX_BODY_BYTES = 1_000_000; // a WhatsApp text or photo notice is a few KB; anything bigger is not Meta
const FORWARD_TIMEOUT_MS = 20_000;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** Pass Meta's call on to the Pi bot byte for byte, with Meta's own signature, so the Pi can check it again. */
export async function forwardToPi(env: Env, body: ArrayBuffer, signature: string): Promise<number | null> {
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

export async function handle(req: Request, env: Env, ctx: Ctx): Promise<Response> {
  const url = new URL(req.url);

  if (req.method === 'GET' && url.pathname === '/health') return json({ status: 'ok' });

  if (url.pathname === '/webhook') {
    if (!env.WHATSAPP_APP_SECRET || !env.WHATSAPP_VERIFY_TOKEN) return json({ error: 'not configured' }, 500);

    if (req.method === 'GET') return challengeReply(url, env.WHATSAPP_VERIFY_TOKEN);

    if (req.method === 'POST') {
      const declared = Number(req.headers.get('content-length') ?? '0');
      if (declared > MAX_BODY_BYTES) return json({ error: 'too large' }, 413);
      const body = await req.arrayBuffer();
      if (body.byteLength > MAX_BODY_BYTES) return json({ error: 'too large' }, 413);

      const signature = req.headers.get('x-hub-signature-256');
      if (!(await signatureOk(body, signature, env.WHATSAPP_APP_SECRET))) return json({ error: 'forbidden' }, 403);

      // Meta wants a quick 200. The hand-over to the Pi carries on after the answer is sent.
      ctx.waitUntil(
        (async () => {
          const status = env.PI_WEBHOOK_URL ? await forwardToPi(env, body, signature as string) : null;
          console.log(`forward to pi: ${status === null ? 'not reachable' : `HTTP ${status}`}`);
        })(),
      );
      return json({ ok: true });
    }
  }

  return json({ error: 'not found' }, 404);
}
