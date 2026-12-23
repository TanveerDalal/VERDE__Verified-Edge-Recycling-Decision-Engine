// "Continue on WhatsApp" in phone mode: what the app hands over, and the one-time code that claims it.
// Same rules as the Pi's version (Pi/handoff.py): a code works once, lasts 30 minutes, and only checked, plain
// text of a sensible size is accepted. The photo (if any) is held until the code is used or 30 minutes pass.

import { type PhoneScanResult, cleanScanResult } from './scanReply';

// No 0/O/1/I/L, so a code can be read out loud without mix-ups. Same alphabet as the Pi.
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
export const HANDOFF_TTL_MS = 30 * 60 * 1000;
export const MAX_PHOTO_BYTES = 1_000_000; // the app sends a 1024 px JPEG, about 100 to 200 KB
export const MAX_PHOTO_BASE64 = Math.ceil(MAX_PHOTO_BYTES / 3) * 4;

const CODE_RE = new RegExp(`^\\s*my\\s+scan\\s*[:\\-]?\\s*([${CODE_ALPHABET}]{${CODE_LENGTH}})\\s*[.!]?\\s*$`, 'i');

/** The code in a "My scan: CODE" message (upper case), or null for any other text. */
export const parseCode = (text: string): string | null => CODE_RE.exec(text)?.[1]!.toUpperCase() ?? null;

/** A random code, with no bias towards any character. */
export function newCode(fill: (bytes: Uint8Array) => void = (b) => void crypto.getRandomValues(b)): string {
  const limit = 256 - (256 % CODE_ALPHABET.length); // bytes at or above this would favour the first characters
  let out = '';
  const buf = new Uint8Array(32);
  while (out.length < CODE_LENGTH) {
    fill(buf);
    for (const b of buf) {
      if (b < limit && out.length < CODE_LENGTH) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
    }
  }
  return out;
}

export interface ChatLine {
  from: 'user' | 'verde';
  text: string;
}

export type HandoffPayload = { kind: 'scan'; result: PhoneScanResult } | { kind: 'chat'; messages: ChatLine[] };
export interface HandoffPhoto {
  base64: string;
  mime: 'image/jpeg' | 'image/png';
}
export interface HandoffItem {
  payload: HandoffPayload;
  photo?: HandoffPhoto;
}

const clip = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function photoType(base64: string): HandoffPhoto['mime'] | null {
  if (base64.length < 16 || base64.length > MAX_PHOTO_BASE64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
  let head: string;
  try {
    head = atob(base64.slice(0, 16));
  } catch {
    return null;
  }
  const b = [...head].map((c) => c.charCodeAt(0));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  return null; // the file name or label is never trusted, only the first bytes
}

/** Checks what the app sent. Returns the clean item, or a short reason that is fine to show the app. */
export function validateHandoff(rawPayload: unknown, photoBase64: unknown): HandoffItem | { error: string } {
  if (!rawPayload || typeof rawPayload !== 'object') return { error: 'payload must be an object' };
  const p = rawPayload as { kind?: unknown; result?: unknown; messages?: unknown };
  let photo: HandoffPhoto | undefined;
  if (photoBase64 !== undefined && photoBase64 !== null) {
    if (typeof photoBase64 !== 'string' || photoBase64 === '') return { error: 'the photo is empty' };
    if (photoBase64.length > MAX_PHOTO_BASE64) return { error: 'the photo is too big' };
    const mime = photoType(photoBase64);
    if (!mime) return { error: 'the photo must be a JPEG or PNG' };
    photo = { base64: photoBase64, mime };
  }
  if (p.kind === 'scan') {
    const result = cleanScanResult(p.result);
    if (!result) return { error: 'the scan result needs a label' };
    return photo ? { payload: { kind: 'scan', result }, photo } : { payload: { kind: 'scan', result } };
  }
  if (p.kind === 'chat') {
    if (photo) return { error: 'a chat handoff has no photo' };
    if (!Array.isArray(p.messages) || p.messages.length < 1 || p.messages.length > 6) return { error: 'messages must be a list of 1 to 6 messages' };
    const messages: ChatLine[] = [];
    for (const m of p.messages as { from?: unknown; text?: unknown }[]) {
      if (!m || (m.from !== 'user' && m.from !== 'verde')) return { error: 'each message needs from: user or verde' };
      const text = clip(m.text, 400);
      if (text) messages.push({ from: m.from, text });
    }
    if (!messages.length) return { error: 'messages are empty' };
    return { payload: { kind: 'chat', messages } };
  }
  return { error: 'kind must be scan or chat' };
}
