// Everything about Verde's cloud switchboard that needs no React Native: the address, and what the WhatsApp answers
// screen should say. The words here are the ones in the design you approved.

import type { WhatsAppBrain } from './settingsDefaults';

const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/** The switchboard's host name from whatever was typed or pasted ("https://x.workers.dev/health" gives "x.workers.dev"). */
export function cleanSwitchboardAddress(input: string): string | null {
  let t = input.trim().toLowerCase();
  t = t.replace(/^[a-z]+:\/\//, '');
  t = t.split(/[/?#]/)[0] ?? '';
  return t.length > 0 && t.length <= 253 && HOST.test(t) ? t : null;
}

export const httpUrl = (host: string, path: string) => `https://${host}${path}`;
export const wsUrl = (host: string) => `wss://${host}/api/ws`;

export interface ServerStatus {
  mode: WhatsAppBrain;
  phoneConnected: boolean;
  piReachable: boolean | null;
}

export type LinkState = 'stopped' | 'waiting' | 'answering' | 'offline' | 'auth_error';

export interface WhatsAppInput {
  brain: WhatsAppBrain;
  configured: boolean;
  /** null = not checked yet. */
  server: ServerStatus | 'unreachable' | 'auth' | null;
  llmReady: boolean;
  llmMessage: string;
  phoneStopped: boolean;
  link: LinkState;
}

export interface WhatsAppView {
  tone: 'good' | 'warn' | 'info';
  title: string;
  text: string;
  /** Show "Try again". */
  retry: boolean;
}

const KEY_PROBLEM: WhatsAppView = {
  tone: 'warn',
  title: "The switchboard didn't accept the key",
  text: 'Check the key in Account → Switchboard. WhatsApp questions will not be answered until it matches.',
  retry: false,
};

export function describeWhatsApp(i: WhatsAppInput): WhatsAppView {
  if (!i.configured) {
    return {
      tone: 'warn',
      title: 'Switchboard not set up',
      text: 'Add the switchboard address and key in Account → Switchboard. WhatsApp questions will not be answered until then.',
      retry: false,
    };
  }
  if (i.server === 'auth') return KEY_PROBLEM;
  if (i.server === 'unreachable') {
    return {
      tone: 'warn',
      title: "Can't reach the switchboard",
      text: "Check this phone's internet. WhatsApp questions will not be answered until it is back.",
      retry: true,
    };
  }
  if (i.server === null) return { tone: 'info', title: 'Checking…', text: 'Asking the switchboard how things are.', retry: false };

  if (i.brain === 'phone') {
    if (i.phoneStopped) {
      return {
        tone: 'warn',
        title: 'Stopped',
        text: 'Llama was stopped from the notification. Choose "This phone" again to start it.',
        retry: false,
      };
    }
    if (!i.llmReady) return { tone: 'warn', title: 'Getting ready', text: i.llmMessage, retry: false };
    if (i.link === 'auth_error') return KEY_PROBLEM;
    if (i.link === 'offline' || i.link === 'stopped') {
      return {
        tone: 'warn',
        title: 'Not connected right now',
        text: 'No internet, or the model is not loaded. WhatsApp questions will not be answered until it is back. Verde will not switch to the Pi on its own.',
        retry: true,
      };
    }
    if (i.server.phoneConnected) {
      return {
        tone: 'good',
        title: 'Ready on this phone',
        text: 'Llama 3.2 1B answers here. The Raspberry Pi is not needed and can be off.',
        retry: false,
      };
    }
    return { tone: 'info', title: 'Connecting…', text: 'Joining the switchboard.', retry: false };
  }

  if (i.server.piReachable === true) {
    return {
      tone: 'good',
      title: 'Pi is answering',
      text: 'Llama 3.1 8B answers on the Pi. This phone is not needed and can be off.',
      retry: false,
    };
  }
  if (i.server.piReachable === false) {
    return {
      tone: 'warn',
      title: "The Pi isn't answering right now",
      text: 'WhatsApp questions will not be answered until it is back. Verde will not switch to this phone on its own.',
      retry: true,
    };
  }
  return { tone: 'info', title: 'Checking…', text: 'Asking the switchboard how things are.', retry: false };
}
