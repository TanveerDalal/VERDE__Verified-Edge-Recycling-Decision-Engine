// Llama 3.1 8B on the Pi (llama_server.py, port 5001).
//   GET  /health                  no token
//   POST /ask {question, fact?}   needs the X-Token header; answers 429 if busy
// The server answers ONLY from the fact we send, so we always send our checked fact.

import type { Engine } from '../state/settings';
import { fetchJson, PiError } from './http';
import { builtInAnswer, factFor } from '../logic/knowledge';
import { safetyReply } from '../logic/safety';

const LLAMA_PORT = 5001;

export interface LlamaHealth {
  status?: string;
  model_found?: boolean;
  llama_found?: boolean;
  busy?: boolean;
  warm?: boolean;
  fast_runner_found?: boolean;
}

export interface AskAnswer {
  text: string;
  /** Where the answer came from, shown under the bubble as proof for the demo. */
  source: string;
  kind: 'llama' | 'phone' | 'builtin' | 'safety';
}

export async function llamaHealth(address: string): Promise<LlamaHealth | null> {
  if (!address) return null;
  try {
    return await fetchJson<LlamaHealth>(`http://${address}:${LLAMA_PORT}/health`, { method: 'GET', timeoutMs: 4000 });
  } catch {
    return null;
  }
}

interface AskReply {
  answer?: string;
  device?: string;
  engine?: string;
}

/**
 * Free question (Ask tab).
 * 1. A safety check runs first: if someone may be in danger we never send recycling advice.
 * 2. Engine 'pi' -> Llama 3.1 8B on the Pi. If the Pi can't answer, fall back to the built-in
 *    checked answer and say so (never an empty bubble).
 * 3. Engine 'phone' -> Llama 3.2 1B running on this phone (opts.local). It only rewrites a checked
 *    fact; with no checked fact, or if the model isn't ready, the built-in answer is used.
 * 4. Engine 'builtin' -> the checked answers stored in the app.
 */
export interface AskOptions {
  engine: Engine;
  piAddress: string;
  token: string;
  local?: (question: string, fact: string) => Promise<string>;
}

export async function ask(question: string, opts: AskOptions): Promise<AskAnswer> {
  const danger = safetyReply(question);
  if (danger) return { text: danger, source: 'Safety reply', kind: 'safety' };

  if (opts.engine === 'builtin') {
    return { text: builtInAnswer(question), source: 'Built-in checked answers · on this phone', kind: 'builtin' };
  }

  if (opts.engine === 'phone') {
    const fact = factFor(question);
    if (fact === null) return { text: builtInAnswer(question), source: 'Built-in checked answers · on this phone', kind: 'builtin' };
    try {
      if (!opts.local) throw new Error('not available');
      const text = (await opts.local(question, fact)).trim();
      if (!text) throw new Error('empty');
      return { text, source: '🦙 Llama 3.2 1B · ExecuTorch · running on this phone', kind: 'phone' };
    } catch (e) {
      const why = e instanceof Error && e.message ? e.message : 'Llama 3.2 1B is not ready.';
      return { text: fact, source: `${why} Showing the checked answer instead.`, kind: 'builtin' };
    }
  }

  try {
    if (!opts.piAddress) throw new PiError('Set the Pi address in Settings first.', 'not_set');
    const reply = await fetchJson<AskReply>(`http://${opts.piAddress}:${LLAMA_PORT}/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Token': opts.token },
      body: JSON.stringify({ question, fact: factFor(question) }),
      timeoutMs: 120000, // an 8B model on a Pi 5 writes a few words per second
    });
    const text = (reply.answer ?? '').trim();
    if (!text) throw new PiError('Llama returned an empty answer.', 'server');
    return {
      text,
      source: `🦙 ${reply.device ?? 'Raspberry Pi'} · ${reply.engine ?? 'ExecuTorch'} (on your Wi-Fi)`,
      kind: 'llama',
    };
  } catch (e) {
    const why = e instanceof PiError ? e.message : 'Llama is not available.';
    return {
      text: builtInAnswer(question),
      source: `${why} Showing the built-in answer instead.`,
      kind: 'builtin',
    };
  }
}

/**
 * Llama 3.2 1B on the phone changed the checked advice in 5 of 10 tests (wrong bin, or two answers that contradict
 * each other; SCRUM-47). It is therefore only ever shown as a second, labelled bubble under the checked answer, with a
 * line telling people to trust the checked answer if the two differ. Set this to false to hide it and show only the
 * checked answer in phone mode.
 */
export const PHONE_REWRITES_FACTS = true;
export const PHONE_CAUTION = 'Small model: if it differs from the checked answer, trust the checked answer.';

export const CHECKED_LABEL = 'Checked answer';
export const CHECKED_SOURCE = "From Verde's checked UK recycling facts";
export const LLAMA_UNAVAILABLE = "Llama isn't available right now. The checked answer above is the answer.";

/** One thing the Ask screen should show, in order. */
export type AskStep =
  | { kind: 'answer'; answer: AskAnswer; label?: string; extras: boolean }
  | { kind: 'working'; text: string }
  | { kind: 'note'; text: string };

/**
 * The Ask flow (SCRUM-49). When Verde has a checked fact, it is shown at once as its own "Checked answer" bubble.
 * Llama then writes the same advice in simpler words and arrives as a second, labelled bubble. It never replaces
 * the checked one, and if Llama is busy or fails the checked answer simply stands. With no checked fact (or the
 * built-in engine) there is nothing to show first, so the single answer is shown when it is ready, as before.
 * `send` is the real ask() and can be replaced in tests.
 */
export async function askSteps(
  question: string,
  opts: AskOptions,
  emit: (step: AskStep) => void,
  send: (question: string, opts: AskOptions) => Promise<AskAnswer> = ask,
): Promise<void> {
  const danger = safetyReply(question);
  if (danger) {
    emit({ kind: 'answer', answer: { text: danger, source: 'Safety reply', kind: 'safety' }, extras: false });
    return;
  }

  const fact = factFor(question);
  if (fact === null || opts.engine === 'builtin') {
    emit({ kind: 'answer', answer: await send(question, opts), extras: true });
    return;
  }

  emit({
    kind: 'answer',
    answer: { text: fact, source: CHECKED_SOURCE, kind: 'builtin' },
    label: CHECKED_LABEL,
    extras: true,
  });
  if (opts.engine === 'phone' && !PHONE_REWRITES_FACTS) return;

  const onPi = opts.engine === 'pi';
  emit({
    kind: 'working',
    text: onPi
      ? 'Llama on your Pi is writing it in simpler words…'
      : 'Llama 3.2 1B is writing it in simpler words on this phone…',
  });
  const reply = await send(question, opts);
  if (reply.kind === 'llama' || reply.kind === 'phone') {
    emit({
      kind: 'answer',
      answer: reply.kind === 'phone' ? { ...reply, source: `${reply.source} · ${PHONE_CAUTION}` } : reply,
      label: onPi ? 'In simpler words · Llama on your Pi' : 'In simpler words · Llama 3.2 1B on this phone',
      extras: false,
    });
  } else {
    emit({ kind: 'note', text: LLAMA_UNAVAILABLE });
  }
}
