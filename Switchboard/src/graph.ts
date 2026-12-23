// Sending a WhatsApp text through Meta's Graph API. The access token only ever comes from a Worker secret.

export interface GraphEnv {
  WHATSAPP_ACCESS_TOKEN: string;
  WHATSAPP_PHONE_NUMBER_ID: string;
  GRAPH_VERSION?: string;
}

export async function sendText(env: GraphEnv, to: string, body: string): Promise<boolean> {
  if (!env.WHATSAPP_ACCESS_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) {
    console.log('send: not configured');
    return false;
  }
  const version = env.GRAPH_VERSION || 'v23.0';
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: body.slice(0, 4000) } }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) {
      console.log(`send: Meta answered HTTP ${res.status}`);
      return false;
    }
    return true;
  } catch {
    console.log('send: could not reach Meta');
    return false;
  }
}

export const MAX_PHOTO_BYTES = 3_000_000; // WhatsApp photos are a few hundred KB; this is a generous ceiling

export type PhotoResult =
  | { ok: true; mime: string; base64: string }
  | { ok: false; why: 'download' | 'format' | 'too_big' };

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * Fetches one photo from Meta with the Worker's own token. The picture is passed straight on and never stored.
 * Only normal JPEG photos are accepted (what the phone's scan model reads).
 */
export async function fetchPhoto(env: GraphEnv, mediaId: string): Promise<PhotoResult> {
  if (!env.WHATSAPP_ACCESS_TOKEN || !/^[0-9]{1,40}$/.test(mediaId)) return { ok: false, why: 'download' };
  const version = env.GRAPH_VERSION || 'v23.0';
  const auth = { authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` };
  try {
    const info = await fetch(`https://graph.facebook.com/${version}/${mediaId}`, { headers: auth, signal: AbortSignal.timeout(15_000) });
    if (!info.ok) {
      console.log(`photo: Meta answered HTTP ${info.status}`);
      return { ok: false, why: 'download' };
    }
    const meta = (await info.json()) as { url?: unknown; mime_type?: unknown; file_size?: unknown };
    if (meta.mime_type !== 'image/jpeg') return { ok: false, why: 'format' };
    if (typeof meta.file_size === 'number' && meta.file_size > MAX_PHOTO_BYTES) return { ok: false, why: 'too_big' };
    if (typeof meta.url !== 'string' || !meta.url.startsWith('https://')) return { ok: false, why: 'download' };
    const file = await fetch(meta.url, { headers: auth, signal: AbortSignal.timeout(20_000) });
    if (!file.ok) {
      console.log(`photo: file download HTTP ${file.status}`);
      return { ok: false, why: 'download' };
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length > MAX_PHOTO_BYTES) return { ok: false, why: 'too_big' };
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return { ok: false, why: 'format' };
    return { ok: true, mime: 'image/jpeg', base64: toBase64(bytes) };
  } catch {
    console.log('photo: could not reach Meta');
    return { ok: false, why: 'download' };
  }
}

/** Sends a picture with a caption: uploads it to Meta first, then sends an image message. True if sent. */
export async function sendImage(env: GraphEnv, to: string, base64: string, mime: string, caption: string): Promise<boolean> {
  if (!env.WHATSAPP_ACCESS_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) return false;
  const version = env.GRAPH_VERSION || 'v23.0';
  const auth = { authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` };
  try {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', mime);
    form.append('file', new Blob([bytes], { type: mime }), mime === 'image/png' ? 'photo.png' : 'photo.jpg');
    const up = await fetch(`https://graph.facebook.com/${version}/${env.WHATSAPP_PHONE_NUMBER_ID}/media`, {
      method: 'POST',
      headers: auth,
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    if (!up.ok) {
      console.log(`send image: upload HTTP ${up.status}`);
      return false;
    }
    const id = ((await up.json()) as { id?: unknown }).id;
    if (typeof id !== 'string' || !id) return false;
    const res = await fetch(`https://graph.facebook.com/${version}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'image', image: { id, caption: caption.slice(0, 1000) } }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) console.log(`send image: Meta answered HTTP ${res.status}`);
    return res.ok;
  } catch {
    console.log('send image: could not reach Meta');
    return false;
  }
}
