// The switchboard's memory and phone connection, as plain logic. The Durable Object (hub.ts) is a thin shell around
// this, so everything important is tested without Cloudflare.

import { NOT_CONNECTED_REPLY, PHONE_FOOTER, SCAN_FAILED_REPLY, SCAN_TIMEOUT_REPLY, TIMEOUT_NOTE } from './replies';
import { classFromLabel, CLASSES, describeClass } from './facts';
import { HANDOFF_TTL_MS, type HandoffItem, newCode } from './handoff';
import { cleanScanResult, scanReply } from './scanReply';

export type Mode = 'pi' | 'phone';

export interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<unknown>;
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
export const MAX_HANDOFFS = 10; // scans waiting for their code; the oldest goes first
export const MAX_WRONG = 5; // wrong codes allowed per person ...
export const WRONG_WINDOW_MS = 10 * 60 * 1000; // ... in this long
export const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // a quiet chat forgets its topic after this
export const MAX_SESSIONS = 100;

export interface Session {
  topic: string;
  fact: string;
  at: number;
}
export type Claim = ({ status: 'ok' } & HandoffItem) | { status: 'bad' } | { status: 'blocked' };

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
    await this.rearm();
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
    await this.rearm();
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
      if (result && !result.uncertain) await this.setSession(job.sender, ...topicOf(result.label)); // follow-ups are about this item
      return void (await this.d.send(job.sender, result ? scanReply(result) : SCAN_FAILED_REPLY));
    }
    const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, MAX_ANSWER_CHARS) : '';
    await this.d.send(job.sender, text ? text + PHONE_FOOTER : `${job.fact}\n\n${TIMEOUT_NOTE}`);
  }

  /** The alarm: anyone whose question the phone did not answer in time gets the checked fact and an honest note,
   *  and any handoff nobody claimed within 30 minutes is deleted (photo included). */
  async onAlarm(): Promise<void> {
    const now = this.now();
    const pending = (await this.d.storage.get<Record<string, Pending>>('pending')) ?? {};
    const due = Object.entries(pending).filter(([, p]) => now - p.at >= ANSWER_WAIT_MS);
    for (const [id, p] of due) {
      delete pending[id];
      await this.d.send(p.sender, p.kind === 'scan' ? SCAN_TIMEOUT_REPLY : `${p.fact}\n\n${TIMEOUT_NOTE}`);
    }
    await this.d.storage.put('pending', pending);
    await this.purgeHandoffs();
    await this.rearm();
  }

  /** Set the alarm for whichever is due first: a question's time-out or a handoff's 30 minutes. */
  private async rearm(): Promise<void> {
    const pending = (await this.d.storage.get<Record<string, Pending>>('pending')) ?? {};
    const index = (await this.d.storage.get<Record<string, number>>('hidx')) ?? {};
    const times = [...Object.values(pending).map((p) => p.at + ANSWER_WAIT_MS + 1000), ...Object.values(index).map((e) => e + 1000)];
    if (times.length) await this.d.storage.setAlarm(Math.min(...times));
  }

  // ---- Continue on WhatsApp: scans and chats the app hands over -------------------------------------

  /** Delete handoffs past their 30 minutes, photo included. Returns what is left in the index. */
  private async purgeHandoffs(): Promise<Record<string, number>> {
    const now = this.now();
    const index = (await this.d.storage.get<Record<string, number>>('hidx')) ?? {};
    let changed = false;
    for (const [code, expires] of Object.entries(index)) {
      if (expires > now) continue;
      await this.d.storage.delete(`h:${code}`);
      delete index[code];
      changed = true;
    }
    if (changed) await this.d.storage.put('hidx', index);
    return index;
  }

  /** Keep a scan or chat for 30 minutes (or until its code is used) and return the one-time code. */
  async createHandoff(item: HandoffItem): Promise<{ code: string; expiresIn: number }> {
    const index = await this.purgeHandoffs();
    const codes = Object.keys(index).sort((a, b) => index[a]! - index[b]!);
    while (codes.length >= MAX_HANDOFFS) {
      const oldest = codes.shift()!;
      await this.d.storage.delete(`h:${oldest}`);
      delete index[oldest];
    }
    let code = newCode();
    while (index[code] !== undefined) code = newCode();
    const expires = this.now() + HANDOFF_TTL_MS;
    await this.d.storage.put(`h:${code}`, item);
    index[code] = expires;
    await this.d.storage.put('hidx', index);
    await this.rearm();
    return { code, expiresIn: HANDOFF_TTL_MS / 1000 };
  }

  /** Use a code. It works once: the handoff, photo included, is deleted before this returns. */
  async claimHandoff(sender: string, code: string): Promise<Claim> {
    const now = this.now();
    const wrong = (await this.d.storage.get<Record<string, number[]>>('wrong')) ?? {};
    const recent = (wrong[sender] ?? []).filter((t) => now - t < WRONG_WINDOW_MS);
    if (recent.length >= MAX_WRONG) return { status: 'blocked' };
    const index = await this.purgeHandoffs();
    const item = index[code] !== undefined ? await this.d.storage.get<HandoffItem>(`h:${code}`) : undefined;
    if (!item) {
      recent.push(now);
      wrong[sender] = recent;
      const senders = Object.keys(wrong);
      while (senders.length > 100) delete wrong[senders.shift()!]; // never grow without limit
      await this.d.storage.put('wrong', wrong);
      return { status: 'bad' };
    }
    await this.d.storage.delete(`h:${code}`);
    delete index[code];
    await this.d.storage.put('hidx', index);
    if (wrong[sender]) {
      delete wrong[sender];
      await this.d.storage.put('wrong', wrong);
    }
    return { status: 'ok', ...item };
  }

  // ---- what a chat is about (topic and checked fact only, never the messages) ------------------------

  async setSession(sender: string, topic: string, fact: string): Promise<void> {
    const all = (await this.d.storage.get<Record<string, Session>>('sessions')) ?? {};
    delete all[sender];
    all[sender] = { topic, fact, at: this.now() };
    const senders = Object.keys(all);
    while (senders.length > MAX_SESSIONS) delete all[senders.shift()!];
    await this.d.storage.put('sessions', all);
  }

  /** The topic this person is on, or null if there is none or it went quiet. Asking keeps it alive. */
  async getSession(sender: string): Promise<{ topic: string; fact: string } | null> {
    const all = (await this.d.storage.get<Record<string, Session>>('sessions')) ?? {};
    const s = all[sender];
    if (!s) return null;
    const now = this.now();
    if (now - s.at >= SESSION_TTL_MS) {
      delete all[sender];
      await this.d.storage.put('sessions', all);
      return null;
    }
    s.at = now;
    await this.d.storage.put('sessions', all);
    return { topic: s.topic, fact: s.fact };
  }
}

/** The chat topic for a scanned item: its material name and the checked fact for it. */
export function topicOf(label: string): [topic: string, fact: string] {
  const key = classFromLabel(label);
  return [CLASSES[key]![0], describeClass(key)];
}
