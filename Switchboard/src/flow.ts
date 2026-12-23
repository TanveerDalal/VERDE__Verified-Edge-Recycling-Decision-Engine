// Phone mode, step by step, for each WhatsApp message. Nothing here ever hands a message to the Pi.
//  - safety words and questions Verde has no checked fact for are answered right here
//  - a question with a checked fact goes to the phone's Llama, which rewrites it
//  - if the phone is not connected, the person is told so (never quietly sent somewhere else)

import { builtInAnswer, factFor, safetyReply } from './facts';
import type { Mode } from './core';
import type { PhotoResult } from './graph';
import {
  FAILED_REPLY,
  HANDOFF_PHONE_MODE_REPLY,
  OTHER_TYPE_REPLY,
  PHOTO_DOWNLOAD_REPLY,
  PHOTO_FORMAT_REPLY,
  PHOTO_TOO_BIG_REPLY,
  looksLikeScanCode,
} from './replies';
import type { Incoming } from './parse';

export interface Hub {
  getMode(): Promise<Mode>;
  seen(id: string): Promise<boolean>;
  ask(job: { sender: string; question: string; fact: string }): Promise<'sent' | 'not_connected'>;
  scan(job: { sender: string; mime: string; image: string }): Promise<'sent' | 'not_connected'>;
}

export interface FlowDeps {
  hub: Pick<Hub, 'seen' | 'ask' | 'scan'>;
  fetchPhoto: (mediaId: string) => Promise<PhotoResult>;
  send: (to: string, body: string) => Promise<boolean>;
  allowed: Set<string>;
}

export const MAX_QUESTION_CHARS = 500;

export const parseAllowed = (value: string | undefined): Set<string> =>
  new Set((value ?? '').split(',').map((n) => n.trim()).filter(Boolean));

export async function phoneFlow(messages: Incoming[], d: FlowDeps): Promise<void> {
  for (const m of messages) {
    try {
      if (await d.hub.seen(m.id)) continue;
      if (d.allowed.size > 0 && !d.allowed.has(m.from)) {
        console.log('ignored a message from a number that is not allowed');
        continue;
      }
      await one(m, d);
    } catch {
      console.log('message failed');
      await d.send(m.from, FAILED_REPLY);
    }
  }
}

async function one(m: Incoming, d: FlowDeps): Promise<void> {
  if (m.type === 'image') return void (await photo(m, d));
  if (m.type !== 'text') return void (await d.send(m.from, OTHER_TYPE_REPLY));
  if (looksLikeScanCode(m.text)) return void (await d.send(m.from, HANDOFF_PHONE_MODE_REPLY));

  const danger = safetyReply(m.text);
  if (danger) return void (await d.send(m.from, danger));

  const fact = factFor(m.text);
  if (fact === null) return void (await d.send(m.from, builtInAnswer(m.text)));

  await d.hub.ask({ sender: m.from, question: m.text.trim().slice(0, MAX_QUESTION_CHARS), fact });
}

async function photo(m: Incoming, d: FlowDeps): Promise<void> {
  const got = m.mediaId ? await d.fetchPhoto(m.mediaId) : ({ ok: false, why: 'download' } as const);
  if (!got.ok) {
    const reply = got.why === 'format' ? PHOTO_FORMAT_REPLY : got.why === 'too_big' ? PHOTO_TOO_BIG_REPLY : PHOTO_DOWNLOAD_REPLY;
    return void (await d.send(m.from, reply));
  }
  await d.hub.scan({ sender: m.from, mime: got.mime, image: got.base64 });
}
