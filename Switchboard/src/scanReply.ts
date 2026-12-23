// The WhatsApp message for a photo the phone has scanned. Same layout as the Pi's photo_reply (Pi/whatsapp_webhook.py),
// but it ends with a line that says the phone did the scanning. The phone's result is checked before it is used:
// it comes over the network, so only plain text of a sensible size gets through.

export const SCAN_FOOTER = '\u{1F4F1} Scanned by the VERDE scan model, running on your phone';

export interface PhoneScanResult {
  label: string;
  confidence: number | null;
  uncertain: boolean;
  bin: string;
  steps: string[];
  warnings: string[];
  why: string;
}

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const list = (v: unknown, count: number, max: number): string[] =>
  Array.isArray(v) ? v.map((x) => text(x, max)).filter(Boolean).slice(0, count) : [];

/** Plain, bounded copy of whatever the phone sent, or null if it isn't a usable result. */
export function cleanScanResult(raw: unknown): PhoneScanResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const label = text(r.label, 60);
  if (!label) return null;
  const c = typeof r.confidence === 'number' && Number.isFinite(r.confidence) ? Math.min(1, Math.max(0, r.confidence)) : null;
  return {
    label,
    confidence: c,
    uncertain: r.uncertain === true,
    bin: text(r.bin, 80),
    steps: list(r.steps, 5, 200),
    warnings: list(r.warnings, 3, 200),
    why: text(r.why_it_matters, 300),
  };
}

export function scanReply(r: PhoneScanResult, footer: string = SCAN_FOOTER): string {
  const pct = r.confidence === null ? null : `${Math.round(r.confidence * 100)}%`;
  if (r.uncertain) {
    return (
      "I'm not very sure what this is" +
      (pct ? ` (my best guess is ${r.label}, ${pct})` : '') +
      '.\n\nTry again with the item filling the photo, in good light. Or tell me what it is and I\'ll tell you the bin.' +
      `\n\n${footer}`
    );
  }
  const lines = [`\u267B\uFE0F ${r.label}${pct ? ` (${pct} sure)` : ''}`];
  if (r.bin) lines.push(`Put it in: ${r.bin}`);
  if (r.steps.length) lines.push('', 'What to do:', ...r.steps.map((s, i) => `${i + 1}. ${s}`));
  if (r.warnings.length) lines.push('', 'Watch out:', ...r.warnings.map((w) => `\u2022 ${w}`));
  if (r.why) lines.push('', r.why);
  lines.push('', 'Ask me a question about it, or send another photo.', '', footer);
  return lines.join('\n');
}
