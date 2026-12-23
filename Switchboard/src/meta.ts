// What Meta (WhatsApp Cloud API) expects from a webhook address. Pure functions, no secrets in this file.

const encoder = new TextEncoder();

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/**
 * Meta signs every call: header X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(app secret, raw body) in hex.
 * crypto.subtle.verify compares in constant time. A missing or malformed header, or an empty secret, is a no.
 */
export async function signatureOk(rawBody: ArrayBuffer, header: string | null, secret: string): Promise<boolean> {
  if (!secret || !header || !header.startsWith('sha256=')) return false;
  const sig = hexToBytes(header.slice('sha256='.length));
  if (!sig) return false;
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'verify',
  ]);
  return crypto.subtle.verify('HMAC', key, sig, rawBody);
}

/** Meta checks the address once, when it is saved in the dashboard: echo hub.challenge if the verify token matches. */
export function challengeReply(url: URL, verifyToken: string): Response {
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge');
  if (verifyToken && mode === 'subscribe' && token === verifyToken && challenge !== null) {
    return new Response(challenge, { status: 200, headers: { 'content-type': 'text/plain' } });
  }
  return new Response('forbidden', { status: 403 });
}

/** Compare two secrets without leaking, by timing, how many leading characters matched. */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all(
    [a, b].map(async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(s)))),
  );
  let diff = a.length === b.length ? 0 : 1;
  for (let i = 0; i < x!.length; i++) diff |= x![i]! ^ y![i]!;
  return diff === 0;
}
