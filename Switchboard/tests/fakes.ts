import type { Mode } from '../src/core';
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
    async connect() {
      h.connects += 1;
      return new Response('upgraded', { status: 200 });
    },
  };
  return h;
}
