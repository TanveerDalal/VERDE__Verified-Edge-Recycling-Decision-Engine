import type { Claim, Mode } from '../src/core';
import type { HandoffItem } from '../src/handoff';
import type { HubApi } from '../src/hubclient';
import type { Env } from '../src/router';

export const ENV: Env = {
  WHATSAPP_VERIFY_TOKEN: 'verify-words-for-tests',
  WHATSAPP_APP_SECRET: 'app-secret-for-tests',
  PI_WEBHOOK_URL: 'https://pi.example.test/webhook',
  DEVICE_TOKEN: 'device-key-for-tests',
  WHATSAPP_ACCESS_TOKEN: 'access-for-tests',
  WHATSAPP_PHONE_NUMBER_ID: '111',
  HUB: { idFromName: () => 'x', get: () => ({ fetch: async () => new Response('no') }) },
};

export interface FakeHub extends HubApi {
  mode: Mode;
  connected: boolean;
  down: boolean;
  asked: { sender: string; question: string; fact: string }[];
  scanned: { sender: string; mime: string; image: string }[];
  claims: Claim[]; // what the next claims will answer, first in first out
  claimed: { sender: string; code: string }[];
  sessions: Record<string, { topic: string; fact: string }>;
  created: HandoffItem[];
  seenIds: Set<string>;
  connects: number;
}

export function fakeHub(mode: Mode = 'pi'): FakeHub {
  const h: FakeHub = {
    mode,
    connected: true,
    down: false,
    asked: [],
    scanned: [],
    claims: [],
    claimed: [],
    sessions: {},
    created: [],
    seenIds: new Set(),
    connects: 0,
    async getMode() {
      if (h.down) throw new Error('hub down');
      return h.mode;
    },
    async setMode(m) {
      h.mode = m;
    },
    async status() {
      return { mode: h.mode, phoneConnected: h.connected };
    },
    async seen(id) {
      if (h.seenIds.has(id)) return true;
      h.seenIds.add(id);
      return false;
    },
    async ask(job) {
      h.asked.push(job);
      return h.connected ? 'sent' : 'not_connected';
    },
    async scan(job) {
      h.scanned.push(job);
      return h.connected ? 'sent' : 'not_connected';
    },
    async claim(sender, code) {
      h.claimed.push({ sender, code });
      return h.claims.shift() ?? { status: 'bad' };
    },
    async getSession(sender) {
      return h.sessions[sender] ?? null;
    },
    async setSession(sender, topic, fact) {
      h.sessions[sender] = { topic, fact };
    },
    async createHandoff(item) {
      h.created.push(item);
      return { code: 'ABC234', expiresIn: 1800 };
    },
    async connect() {
      h.connects += 1;
      return new Response('upgraded', { status: 200 });
    },
  };
  return h;
}
