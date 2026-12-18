// The Pi's phone relay (whatsapp_webhook.py, port 8081, home network only).
// In "phone" mode the Pi hands each WhatsApp question to this app, and the app answers with
// Llama 3.2 1B running on the phone.
//   GET  /phone/mode            {mode, phone_online}
//   PUT  /phone/mode            {mode: 'pi' | 'phone'}
//   GET  /phone/next?wait=25    waits for the next question: 200 {id, question, fact} or 204
//   POST /phone/reply           {id, answer}; 404 means the question already timed out
// Every call needs the same X-Token as Llama.

import type { WhatsAppBrain } from '../state/settings';
import { PiError } from './http';

const RELAY_PORT = 8081;
const WAIT_SECONDS = 25;

export interface RelayJob {
  id: string;
  question: string;
  fact: string;
}

export interface RelayMode {
  mode: WhatsAppBrain;
  phone_online: boolean;
}

interface CallInit {
  method: 'GET' | 'PUT' | 'POST';
  token: string;
  body?: unknown;
  timeoutMs: number;
  signal?: AbortSignal;
}

const url = (address: string, path: string) => `http://${address}:${RELAY_PORT}${path}`;

async function call(target: string, init: CallInit): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, init.timeoutMs);
  const stop = () => controller.abort();
  init.signal?.addEventListener('abort', stop);
  try {
    const res = await fetch(target, {
      method: init.method,
      headers: {
        'X-Token': init.token,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: controller.signal,
    });
    if (res.status === 401 || res.status === 403) {
      throw new PiError('The Pi did not accept the Llama token.', 'auth');
    }
    return res;
  } catch (e) {
    if (e instanceof PiError) throw e;
    if (init.signal?.aborted) throw e; // the caller stopped us on purpose
    if (timedOut) throw new PiError('The Pi took too long to answer.', 'timeout');
    throw new PiError("Can't reach the Pi. Is it on, and are you on the same Wi-Fi?", 'offline');
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener('abort', stop);
  }
}

/** Which brain WhatsApp is using right now, or null if the Pi can't be reached. */
export async function getRelayMode(address: string, token: string): Promise<RelayMode | null> {
  if (!address || !token) return null;
  try {
    const res = await call(url(address, '/phone/mode'), { method: 'GET', token, timeoutMs: 4000 });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<RelayMode>;
    if (data.mode !== 'pi' && data.mode !== 'phone') return null;
    return { mode: data.mode, phone_online: !!data.phone_online };
  } catch {
    return null;
  }
}

/** Tell the Pi which brain answers WhatsApp. Throws a PiError with a readable message. */
export async function setRelayMode(address: string, token: string, mode: WhatsAppBrain): Promise<void> {
  if (!address) throw new PiError('Set the Pi address first.', 'not_set');
  if (!token) throw new PiError('Set the Llama token first.', 'auth');
  const res = await call(url(address, '/phone/mode'), { method: 'PUT', token, body: { mode }, timeoutMs: 5000 });
  if (!res.ok) throw new PiError(`The Pi answered with an error (${res.status}).`, 'server');
}

/** Wait for the next WhatsApp question. Resolves null when nothing arrived in time. */
export async function pollNext(address: string, token: string, signal?: AbortSignal): Promise<RelayJob | null> {
  try {
    const res = await call(url(address, `/phone/next?wait=${WAIT_SECONDS}`), {
      method: 'GET',
      token,
      timeoutMs: (WAIT_SECONDS + 10) * 1000,
      signal,
    });
    if (res.status === 204) return null;
    if (!res.ok) throw new PiError(`The Pi answered with an error (${res.status}).`, 'server');
    const job = (await res.json()) as Partial<RelayJob>;
    if (typeof job.id !== 'string' || typeof job.question !== 'string' || typeof job.fact !== 'string') return null;
    return { id: job.id, question: job.question, fact: job.fact };
  } catch (e) {
    if (e instanceof PiError && e.kind === 'timeout') return null; // a quiet minute is normal
    throw e;
  }
}

/** Send the phone's answer back. Returns false if the Pi had already given up on that question. */
export async function postReply(address: string, token: string, id: string, answer: string): Promise<boolean> {
  const res = await call(url(address, '/phone/reply'), {
    method: 'POST',
    token,
    body: { id, answer },
    timeoutMs: 8000,
  });
  if (res.status === 404) return false;
  if (!res.ok) throw new PiError(`The Pi answered with an error (${res.status}).`, 'server');
  return true;
}