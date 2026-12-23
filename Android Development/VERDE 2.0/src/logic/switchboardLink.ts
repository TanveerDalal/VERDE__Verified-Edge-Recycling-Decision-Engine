// The phone's live line to the switchboard. The switchboard sends a question down it, the phone's Llama answers,
// and the answer goes back up. No React Native in here, so tests can run it with a pretend socket.
//
// It plugs into the same worker loop as before: poll() waits for the next question, reply() sends the answer.
// If the line drops, poll() throws, the worker backs off, and the next poll() opens a fresh line.

import { PiError } from '../api/http';

export interface SocketLike {
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
}

export interface Job {
  id: string;
  question: string;
  fact: string;
}

/** A photo someone sent on WhatsApp, for the scan model on this phone. `image` is the JPEG as base64. */
export interface ScanJob {
  id: string;
  image: string;
}

/** What the phone found, trimmed to the parts the WhatsApp reply needs. */
export interface ScanReport {
  label: string;
  confidence: number | null;
  uncertain: boolean;
  bin: string;
  steps: string[];
  warnings: string[];
  why_it_matters: string;
}

export const isScanJob = (job: Job | ScanJob): job is ScanJob => 'image' in job;

export interface LinkDeps {
  /** Throws a PiError('auth') for a refused key and a PiError('offline') if the switchboard can't be reached. */
  check: () => Promise<void>;
  open: () => SocketLike;
  now?: () => number;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (id: unknown) => void;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (id: unknown) => void;
}

export const PING_MS = 25_000;
export const DEAD_AFTER_MS = 70_000; // no pong for this long: the line is dead even if the socket still says open
export const OPEN_TIMEOUT_MS = 10_000;
export const POLL_WAIT_MS = 25_000;

const OFFLINE = "Can't reach Verde's switchboard. Is this phone online?";

export function createSwitchboardLink(d: LinkDeps) {
  const now = d.now ?? Date.now;
  const setI = d.setInterval ?? ((f, ms) => setInterval(f, ms));
  const clearI = d.clearInterval ?? ((id) => clearInterval(id as never));
  const setT = d.setTimeout ?? ((f, ms) => setTimeout(f, ms));
  const clearT = d.clearTimeout ?? ((id) => clearTimeout(id as never));

  let socket: SocketLike | null = null;
  let isOpen = false;
  let pinger: unknown = null;
  let lastPong = 0;
  const queue: (Job | ScanJob)[] = [];
  let wake: (() => void) | null = null;
  let closedForGood = false;

  const poke = () => {
    const w = wake;
    wake = null;
    w?.();
  };

  function drop() {
    if (pinger !== null) clearI(pinger);
    pinger = null;
    const s = socket;
    socket = null;
    isOpen = false;
    if (s) {
      s.onopen = s.onmessage = s.onclose = s.onerror = null;
      try {
        s.close();
      } catch {
        /* already closed */
      }
    }
    poke();
  }

  function onMessage(data: unknown) {
    if (typeof data !== 'string') return;
    if (data === 'pong') {
      lastPong = now();
      return;
    }
    try {
      const m = JSON.parse(data) as Partial<Job> & { type?: unknown; image?: unknown };
      if (m.type === 'ask' && typeof m.id === 'string' && typeof m.question === 'string' && typeof m.fact === 'string') {
        queue.push({ id: m.id, question: m.question, fact: m.fact });
        poke();
      } else if (m.type === 'scan' && typeof m.id === 'string' && typeof (m as { image?: unknown }).image === 'string') {
        queue.push({ id: m.id, image: (m as { image: string }).image });
        poke();
      }
    } catch {
      /* not for us */
    }
  }

  async function ensureOpen(): Promise<void> {
    if (closedForGood) throw new PiError('Stopped.', 'offline');
    if (socket && isOpen) return;
    drop();
    await d.check();
    const s = d.open();
    socket = s;
    await new Promise<void>((resolve, reject) => {
      const timer = setT(() => reject(new PiError(OFFLINE, 'offline')), OPEN_TIMEOUT_MS);
      s.onopen = () => {
        clearT(timer);
        resolve();
      };
      s.onerror = s.onclose = () => {
        clearT(timer);
        reject(new PiError(OFFLINE, 'offline'));
      };
    }).catch((e) => {
      drop();
      throw e;
    });
    isOpen = true;
    lastPong = now();
    s.onmessage = (e) => onMessage(e.data);
    s.onclose = s.onerror = () => drop();
    pinger = setI(() => {
      if (now() - lastPong > DEAD_AFTER_MS) return drop();
      try {
        s.send('ping');
      } catch {
        drop();
      }
    }, PING_MS);
  }

  return {
    /** The next question, or null after a quiet 25 seconds. Throws a PiError if the line is down. */
    async poll(signal?: AbortSignal): Promise<Job | ScanJob | null> {
      await ensureOpen();
      if (queue.length === 0) {
        await new Promise<void>((resolve) => {
          const timer = setT(resolve, POLL_WAIT_MS);
          const done = () => {
            clearT(timer);
            signal?.removeEventListener('abort', done);
            resolve();
          };
          wake = done;
          signal?.addEventListener('abort', done);
        });
      }
      const job = queue.shift();
      if (job) return job;
      if (!isOpen && !closedForGood) throw new PiError(OFFLINE, 'offline');
      return null;
    },
    /** Send the phone's answer up the line. */
    async reply(id: string, text: string): Promise<boolean> {
      return send({ type: 'answer', id, text });
    },
    /** Send what the phone found in a photo, or null if it couldn't scan it. */
    async replyScan(id: string, report: ScanReport | null): Promise<boolean> {
      return send(report ? { type: 'scanned', id, result: report } : { type: 'scan_failed', id });
    },
    close() {
      closedForGood = true;
      queue.length = 0;
      drop();
    },
  };

  async function send(message: object): Promise<boolean> {
    if (!socket || !isOpen) throw new PiError(OFFLINE, 'offline');
    try {
      socket.send(JSON.stringify(message));
    } catch {
      drop();
      throw new PiError(OFFLINE, 'offline');
    }
    return true;
  }
}
