// Phone mode, step by step, for each WhatsApp message. Nothing here ever hands a message to the Pi.
//  - safety words and questions Verde has no checked fact for are answered right here
//  - a question with a checked fact goes to the phone's Llama, which rewrites it
//  - if the phone is not connected, the person is told so (never quietly sent somewhere else)

import { GREETINGS, builtInAnswer, factFor, safetyReply, topicAndFact, words } from './facts';
import { type Claim, topicOf } from './core';
import { parseCode } from './handoff';
import { scanReply } from './scanReply';
import type { Mode } from './core';
import type { PhotoResult } from './graph';
import {
  BAD_CODE_REPLY,
  FAILED_REPLY,
  HANDOFF_SCAN_FOOTER,
  OTHER_TYPE_REPLY,
  PHOTO_DOWNLOAD_REPLY,
  PHOTO_FORMAT_REPLY,
  PHOTO_TOO_BIG_REPLY,
  TOO_MANY_CODES_REPLY,
  chatPickedUp,
} from './replies';
import type { Incoming } from './parse';

export interface Hub {
  getMode(): Promise<Mode>;
  seen(id: string): Promise<boolean>;
  ask(job: { sender: string; question: string; fact: string }): Promise<'sent' | 'not_connected'>;
  scan(job: { sender: string; mime: string; image: string }): Promise<'sent' | 'not_connected'>;
  claim(sender: string, code: string): Promise<Claim>;
  getSession(sender: string): Promise<{ topic: string; fact: string } | null>;
  setSession(sender: string, topic: string, fact: string): Promise<void>;
}

export interface FlowDeps {
  hub: Pick<Hub, 'seen' | 'ask' | 'scan' | 'claim' | 'getSession' | 'setSession'>;
  fetchPhoto: (mediaId: string) => Promise<PhotoResult>;
  send: (to: string, body: string) => Promise<boolean>;
  sendImage: (to: string, base64: string, mime: string, caption: string) => Promise<boolean>;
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
  const code = parseCode(m.text);
  if (code) return void (await handoff(m, code, d));

  const danger = safetyReply(m.text);
  if (danger) return void (await d.send(m.from, danger));

  let fact = factFor(m.text);
  let asked = m.text.trim().slice(0, MAX_QUESTION_CHARS);
  if (fact === null && ![...words(m.text)].some((w) => GREETINGS.has(w))) {
    // A follow-up with no item of its own ("what about the lid?"): use the checked fact for the topic we were on.
    const session = await d.hub.getSession(m.from);
    if (session) {
      fact = session.fact;
      asked = `${m.text.trim().slice(0, 240)} (We are talking about: ${session.topic}.)`;
    }
  }
  if (fact === null) return void (await d.send(m.from, builtInAnswer(m.text)));

  await d.hub.ask({ sender: m.from, question: asked, fact });
  const now = topicAndFact(m.text);
  if (now) await d.hub.setSession(m.from, now.topic, now.fact); // the person moved on to another item
}

/** "My scan: CODE": hand back what the app left, then forget it. */
async function handoff(m: Incoming, code: string, d: FlowDeps): Promise<void> {
  const claim = await d.hub.claim(m.from, code);
  if (claim.status === 'blocked') return void (await d.send(m.from, TOO_MANY_CODES_REPLY));
  if (claim.status === 'bad') return void (await d.send(m.from, BAD_CODE_REPLY));
  const { payload, photo } = claim;
  if (payload.kind === 'scan') {
    const text = scanReply(payload.result, HANDOFF_SCAN_FOOTER);
    if (!payload.result.uncertain) await d.hub.setSession(m.from, ...topicOf(payload.result.label));
    let sent = false;
    if (photo) {
      const cut = text.indexOf('\n\n'); // the headline goes under the picture, the steps follow
      const head = cut === -1 ? text : text.slice(0, cut);
      const rest = cut === -1 ? '' : text.slice(cut + 2);
      if (await d.sendImage(m.from, photo.base64, photo.mime, head)) {
        sent = true;
        if (rest) await d.send(m.from, rest);
      }
    }
    if (!sent) await d.send(m.from, text); // no photo, or Meta refused it: the words still go out
    return;
  }
  for (const line of [...payload.messages].reverse()) {
    const t = line.from === 'user' ? topicAndFact(line.text) : null;
    if (t) {
      await d.hub.setSession(m.from, t.topic, t.fact);
      break;
    }
  }
  const last = [...payload.messages].reverse().find((l) => l.from === 'verde')?.text ?? null;
  await d.send(m.from, chatPickedUp(last));
}

async function photo(m: Incoming, d: FlowDeps): Promise<void> {
  const got = m.mediaId ? await d.fetchPhoto(m.mediaId) : ({ ok: false, why: 'download' } as const);
  if (!got.ok) {
    const reply = got.why === 'format' ? PHOTO_FORMAT_REPLY : got.why === 'too_big' ? PHOTO_TOO_BIG_REPLY : PHOTO_DOWNLOAD_REPLY;
    return void (await d.send(m.from, reply));
  }
  await d.hub.scan({ sender: m.from, mime: got.mime, image: got.base64 });
}
