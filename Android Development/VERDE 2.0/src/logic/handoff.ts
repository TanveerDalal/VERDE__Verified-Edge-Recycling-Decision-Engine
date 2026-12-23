// "Continue on WhatsApp": what the app sends the Pi and how it opens WhatsApp afterwards.
// No React Native in here, so tests can run it.
//
// The Pi side is Pi/handoff.py (POST /phone/handoff on the phone relay). It cuts long text down by itself, but we
// keep to the same limits so nothing is lost by surprise.

export const HANDOFF_MINUTES = 30; // how long a scan code works on the Pi

/** What the Result screen is showing right now (after any "Not right? Maybe ..." switch). */
export interface ScanSummary {
  label: string;
  confidence?: number | null; // 0..1; leave out when the person switched the type by hand
  uncertain?: boolean | null;
  bin?: string | null;
  steps?: string[] | null;
  warnings?: string[] | null;
  why?: string | null;
}

export interface ScanPayload {
  kind: 'scan';
  result: {
    label: string;
    confidence?: number;
    uncertain?: boolean;
    bin?: string;
    steps: string[];
    warnings: string[];
    why_it_matters?: string;
  };
}

export interface ChatLine {
  from: 'user' | 'verde';
  text: string;
}

export interface ChatPayload {
  kind: 'chat';
  messages: ChatLine[];
}

export type HandoffPayload = ScanPayload | ChatPayload;

const clip = (text: string, max: number) => text.trim().slice(0, max);

function cleanList(list: string[] | null | undefined, count: number, max: number): string[] {
  if (!list) return [];
  return list
    .filter((s) => typeof s === 'string' && s.trim() !== '')
    .slice(0, count)
    .map((s) => clip(s, max));
}

export function buildScanPayload(s: ScanSummary): ScanPayload {
  const result: ScanPayload['result'] = {
    label: clip(s.label, 80),
    steps: cleanList(s.steps, 5, 300),
    warnings: cleanList(s.warnings, 3, 300),
  };
  if (typeof s.confidence === 'number' && Number.isFinite(s.confidence)) {
    result.confidence = Math.min(1, Math.max(0, s.confidence));
  }
  if (typeof s.uncertain === 'boolean') result.uncertain = s.uncertain;
  if (s.bin && s.bin.trim()) result.bin = clip(s.bin, 80);
  if (s.why && s.why.trim()) result.why_it_matters = clip(s.why, 400);
  return { kind: 'scan', result };
}

/**
 * The last few messages of the Ask chat. Returns null when the person has not asked anything yet
 * (there is nothing to carry on), so the sheet can say so instead of sending an empty chat.
 */
export function buildChatPayload(lines: ChatLine[]): ChatPayload | null {
  const kept = lines
    .map((l) => ({ from: l.from, text: clip(l.text, 400) }))
    .filter((l) => l.text !== '');
  if (!kept.some((l) => l.from === 'user')) return null;
  return { kind: 'chat', messages: kept.slice(-6) };
}

/**
 * Turns whatever was typed into the digits WhatsApp wants (country code first, no plus sign), or null if it
 * can't be a phone number. A number starting with a single 0 is taken as a UK number: 07700 900123 -> 447700900123.
 */
export function cleanWhatsAppNumber(input: string): string | null {
  let digits = input.replace(/[^\d+]/g, '');
  const hadPlus = digits.startsWith('+');
  digits = digits.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (!hadPlus && digits.startsWith('0')) digits = '44' + digits.slice(1);
  if (digits.startsWith('440')) digits = '44' + digits.slice(3); // +44 (0)7700 ...
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

/** The link that opens WhatsApp on Verde's number with "My scan: CODE" ready to send. */
export function whatsappLink(number: string, code: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(`My scan: ${code}`)}`;
}

/** The number laid out for reading, e.g. +44 7700 900123 (UK numbers) or +<digits> for the rest. */
export function showNumber(number: string): string {
  if (number.startsWith('44') && number.length === 12) {
    return `+44 ${number.slice(2, 6)} ${number.slice(6)}`;
  }
  return `+${number}`;
}
