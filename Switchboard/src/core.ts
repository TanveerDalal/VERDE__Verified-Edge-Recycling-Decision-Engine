// The switchboard's memory and phone connection, as plain logic. The Durable Object (hub.ts) is a thin shell around
// this, so everything important is tested without Cloudflare.

import { NOT_CONNECTED_REPLY, PHONE_FOOTER, SCAN_FAILED_REPLY, SCAN_TIMEOUT_REPLY, TIMEOUT_NOTE } from './replies';
import { cleanScanResult, scanReply } from './scanReply';

export type Mode = 'pi' | 'phone';

export interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  setAlarm(at: number): Promise<void>;
}

export interface PhoneSocket {
  send(data: string): void;
  /** When the phone last proved it was there (a ping or a message), in ms. */
  lastSeen(): number;
}

export interface Pending {
  sender: string;
  fact: string;
  at: number;
  /** A photo waiting to be scanned. The photo itself is never kept here, only who to answer. */
  kind?: 'scan';
}

export interface Job {
  sender: string;
  question: string;
  fact: string;
}

export interface ScanJob {
  sender: string;
  mime: string;
  /** The photo, base64. Passed straight to the phone and forgotten. */
  image: string;
}

export const ANSWER_WAIT_MS = 60_000; // how long the phone has to answer one question
export const ONLINE_WINDOW_MS = 75_000; // the phone pings every 25 s; three missed pings and it counts as gone
export const MAX_SEEN = 200;
export const MAX_PENDING = 20;
export const MAX_ANSWER_CHARS = 1500;

interface Deps {
  storage: Storage;
  sockets: () => PhoneSocket[];
  send: (to: string, body: string) => Promise<boolean>;
  now?: () => number;
  newId?: () => string;
}

export class HubCore {
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(private readonly d: Deps) {
    this.now = d.now ?? Date.now;
    this.newId = d.newId ?? (() => crypto.randomUUID());
  }

  async getMode(): Promise<Mode> {
    return (await this.d.storage.get<Mode>('mode')) === 'phone' ? 'phone' : 'pi';
  }

  async setMode(mode: Mode): Promise<void> {
    await this.d.storage.put('mode', mode);
  }

  phoneConnected(): boolean {
    const now = this.now();
    return this.d.sockets().some((s) => now - s.lastSeen() < ONLINE_WINDOW_MS);
  }

  async status(): Promise<{ mode: Mode; phoneConnected: boolean }> {
    return { mode: await this.getMode(), phoneConnected: this.phoneConnected() };
  }

  /** True if Meta has already delivered this message id (Meta retries), and remembers it if not. */
  async seen(id: string): Promise<boolean> {
    const list = (await this.d.storage.get<string[]>('seen')) ?? [];
    if (list.includes(id)) return true;
    list.push(id);
    await this.d.storage.put('seen', list.slice(-MAX_SEEN));
    return false;
  }

  /** Hand one question to the phone. 'not_connected' means nothing was sent and the person has been told. */
  async ask(job: Job): Promise<'sent' | 'not_connected'> {
    const now = this.now();
    const live = this.d
      .sockets()
      .filter((s) => now - s.lastSeen() < ONLINE_WINDOW_MS)
      .sort((a, b) => b.lastSeen() - a.lastSeen())[0];
    if (!live) {
      await this.d.send(job.sender, NOT_CONNECTED_REPLY);
      return 'not_connected';
    }
    const pending = (await this.d.storage.get<Record<string, Pending>>('pending')) ?? {};
    // Never let the list grow without end: the oldest questions have already timed out in the person's eyes.
    const ids = Object.keys(pending).sort((a, b) => pending[a]!.at - pending[b]!.at);
    while (ids.length >= MAX_PENDING) delete pending[ids.shift()!];
    const id = this.newId();
    pending[id] = { sender: job.sender, fact: job.fact, at: now };
    await this.d.storage.put('pending', pending);
    await this.d.storage.setAlarm(now + ANSWER_WAIT_MS + 1000);
    try {
      live.send(JSON.stringify({ type: 'ask', id, question: job.question, fact: job.fact }));
    } catch {
      delete pending[id];
      await this.d.storage.put('pending', pending);
      await this.d.send(job.sender, NOT_CONNECTED_REPLY);
      return 'not_connected';
    }
    return 'sent';
  }

  /** Hand one photo to the phone to scan. Same rules as ask(): never anywhere else if the phone isn't there. */
  async scan(job: ScanJob): Promise<'sent' | 'not_connected'> {
    const now = this.now();
    const live = this.d
      .sockets()
      .filter((s) => now - s.lastSeen() < ONLINE_WINDOW_MS)
      .sort((a, b) => b.lastSeen() - a.lastSeen())[0];
    if (!live) {
      await this.d.send(job.sender, NOT_CONNECTED_REPLY);
      return 'not_connected';
    }
    const pending = (await this.d.storage.get<Record<string, Pending>>('pending')) ?? {};
    const ids = Object.keys(pending).sort((a, b) => pending[a]!.at - pending[b]!.at);
    while (ids.length >= MAX_PENDING) delete pending[ids.shift()!];
    const id = this.newId();
    pending[id] = { sender: job.sender, fact: '', at: now, kind: 'scan' };
    await this.d.storage.put('pending', pending);
    await this.d.storage.setAlarm(now + ANSWER_WAIT_MS + 1000);
    try {
      live.send(JSON.stringify({ type: 'scan', id, mime: job.mime, image: job.image }));
    } catch {
      delete pending[id];
      await this.d.storage.put('pending', pending);
      await this.d.send(job.sender, NOT_CONNECTED_REPLY);
      return 'not_connected';
    }
    return 'sent';
  }

  /** A message from the phone: an answer to a question, or the result of a scan. */
  async onPhoneMessage(raw: string): Promise<void> {
    let msg: { type?: unknown; id?: unknown; text?: unknown; result?: unknown };
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (typeof msg?.id !== 'string') return;
    const type = msg.type;
    if (type !== 'answer' && type !== 'scanned' && type !== 'scan_failed') return;
    const pending = (await this.d.storage.get<Record<string, Pending>>('pending')) ?? {};
    const job = pending[msg.id];
    if (!job) return; // already timed out, answered, or never asked
    // A question can only be answered with an answer, and a photo only with a scan result.
    if ((type === 'answer') === (job.kind === 'scan')) return;
    delete pending[msg.id];
    await this.d.storage.put('pending', pending);
    if (type === 'scan_failed') return void (await this.d.send(job.sender, SCAN_FAILED_REPLY));
    if (type === 'scanned') {
      const result = cleanScanResult(msg.result);
      return void (await this.d.send(job.sender, result ? scanReply(result) : SCAN_FAILED_REPLY));
    }
    const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, MAX_ANSWER_CHARS) : '';
    await this.d.send(job.sender, text ? text + PHONE_FOOTER : `${job.fact}\n\n${TIMEOUT_NOTE}`);
  }

  /** The alarm: anyone whose question the phone did not answer in time gets the checked fact and an honest note. */
  async onAlarm(): Promise<void> {
    const now = this.now();
    const pending = (await this.d.storage.get<Record<string, Pending>>('pending')) ?? {};
    const due = Object.entries(pending).filter(([, p]) => now - p.at >= ANSWER_WAIT_MS);
    for (const [id, p] of due) {
      delete pending[id];
      await this.d.send(p.sender, p.kind === 'scan' ? SCAN_TIMEOUT_REPLY : `${p.fact}\n\n${TIMEOUT_NOTE}`);
    }
    await this.d.storage.put('pending', pending);
    const rest = Object.values(pending);
    if (rest.length) await this.d.storage.setAlarm(Math.min(...rest.map((p) => p.at)) + ANSWER_WAIT_MS + 1000);
  }
}
