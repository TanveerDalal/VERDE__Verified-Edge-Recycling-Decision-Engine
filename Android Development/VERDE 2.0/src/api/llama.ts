// Llama 3.1 8B on the Pi (llama_server.py, port 5001).
//   GET  /health                  no token
//   POST /ask {question, fact?}   needs the X-Token header; answers 429 if busy
// The server answers ONLY from the fact we send, so we always send our checked fact.

import { Engine } from '../state/settings';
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
  kind: 'llama' | 'builtin' | 'safety';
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
 * 3. Engine 'builtin' -> the checked answers stored in the app.
 */
export async function ask(
  question: string,
  opts: { engine: Engine; piAddress: string; token: string },
): Promise<AskAnswer> {
  const danger = safetyReply(question);
  if (danger) return { text: danger, source: 'Safety reply', kind: 'safety' };

  if (opts.engine === 'builtin') {
    return { text: builtInAnswer(question), source: 'Built-in checked answers · on this phone', kind: 'builtin' };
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