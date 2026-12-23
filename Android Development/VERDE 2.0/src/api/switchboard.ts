// Talking to Verde's cloud switchboard (the Cloudflare Worker): which side answers WhatsApp, and the phone's live line.
// Every call carries this phone's key. The address and key are typed on the phone and never stored in the repo.

import type { WhatsAppBrain } from '../state/settings';
import { createSwitchboardLink } from '../logic/switchboardLink';
import { httpUrl, type ServerStatus, wsUrl } from '../logic/switchboard';
import { PiError } from './http';

const OFFLINE = "Can't reach Verde's switchboard. Is this phone online?";
const AUTH = "The switchboard didn't accept the key.";

async function request(host: string, key: string, path: string, init: { method: 'GET' | 'PUT'; body?: unknown }): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(httpUrl(host, path), {
      method: init.method,
      headers: { Authorization: `Bearer ${key}`, ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: controller.signal,
    });
    if (res.status === 401 || res.status === 403) throw new PiError(AUTH, 'auth');
    if (!res.ok) throw new PiError(`The switchboard answered with an error (${res.status}).`, 'server');
    return res;
  } catch (e) {
    if (e instanceof PiError) throw e;
    throw new PiError(OFFLINE, 'offline');
  } finally {
    clearTimeout(timer);
  }
}

/** Which side answers WhatsApp, whether this phone is connected, and (in Pi mode) whether the Pi answers. */
export async function getStatus(host: string, key: string): Promise<ServerStatus> {
  const data = (await (await request(host, key, '/api/status', { method: 'GET' })).json()) as Partial<ServerStatus>;
  if (data.mode !== 'pi' && data.mode !== 'phone') throw new PiError('The switchboard sent something unexpected.', 'server');
  return { mode: data.mode, phoneConnected: !!data.phoneConnected, piReachable: typeof data.piReachable === 'boolean' ? data.piReachable : null };
}

/** Tell the switchboard which side answers WhatsApp. Throws a PiError with a readable message. */
export async function setMode(host: string, key: string, mode: WhatsAppBrain): Promise<void> {
  await request(host, key, '/api/mode', { method: 'PUT', body: { mode } });
}

/** The phone's live line, for phone mode. See logic/switchboardLink.ts. */
export function openLink(host: string, key: string) {
  return createSwitchboardLink({
    check: async () => void (await getStatus(host, key)),
    open: () => {
      // React Native lets the third argument carry headers, so the key is not put in the web address.
      const WS = WebSocket as unknown as new (url: string, protocols: string[] | null, options: { headers: Record<string, string> }) => WebSocket;
      return new WS(wsUrl(host), null, { headers: { Authorization: `Bearer ${key}` } }) as never;
    },
  });
}
