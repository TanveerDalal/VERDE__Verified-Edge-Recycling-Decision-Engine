// The Feedback page: kinds, parts of the app, the character limit, and the text we hand to the share sheet.
// No React Native in this file, so the tests can run it. Notes stay on the phone until the person shares one.

import { formatWhen, type FeedbackNote } from './history';

export const MAX_FEEDBACK_CHARS = 500;

export interface Option {
  id: string;
  label: string;
}

export const KINDS: Option[] = [
  { id: 'idea', label: 'Idea' },
  { id: 'problem', label: 'Something is wrong' },
  { id: 'like', label: 'Something I like' },
  { id: 'other', label: 'Other' },
];

export const PARTS: Option[] = [
  { id: 'scan', label: 'Scan' },
  { id: 'ask', label: 'Ask Verde' },
  { id: 'map', label: 'Map' },
  { id: 'bindays', label: 'Bin days' },
  { id: 'shop', label: 'Shop and devices' },
  { id: 'other', label: 'Other' },
];

export const MAX_RATING = 10;

/** The parts that get their own 1 to 10 rating ("Other" is only for the written note). */
export const RATING_PARTS: Option[] = PARTS.filter((p) => p.id !== 'other');

export type Ratings = Record<string, number>;

export const FEEDBACK_TEXT = {
  ratingsHint: 'Rate it from 1 to 10 if you like. Tap the same star again to clear it.',
  noText: 'No written note',
  intro: 'What works, what doesn\'t, what would you add?',
  privacy: 'Please don\'t include passwords, your address or other private details. Notes stay on this phone until you share them.',
  placeholder: 'Type here',
  savedTitle: 'Saved. Thank you.',
  savedBody: 'Your note is on this phone. Open it from the list below to share it with the VERDE team.',
  listTitle: 'Your feedback',
  listEmpty: 'Notes you save will show up here.',
};

/** "Idea". Notes saved before kinds existed, or with an unknown kind, are "Other". */
export function kindLabel(id: string | undefined): string {
  return KINDS.find((k) => k.id === id)?.label ?? 'Other';
}

/** "Map", or null when the person did not pick a part. */
export function partLabel(id: string | undefined): string | null {
  return PARTS.find((p) => p.id === id)?.label ?? null;
}

/** The parts a note is about, in screen order. Notes saved with a single `part` still work. */
export function noteParts(note: Pick<FeedbackNote, 'part' | 'parts'>): string[] {
  const ids = note.parts ?? (note.part ? [note.part] : []);
  return PARTS.filter((p) => ids.includes(p.id)).map((p) => p.id);
}

/** "Scan, Map", or null when no part was picked. */
export function partsLabel(ids: string[]): string | null {
  const labels = PARTS.filter((p) => ids.includes(p.id)).map((p) => p.label);
  return labels.length > 0 ? labels.join(', ') : null;
}

/**
 * Taps a part chip. Picking it adds it, tapping it again removes it together with its rating.
 * Only parts that are picked keep a rating.
 */
export function togglePart(parts: string[], ratings: Ratings, id: string): { parts: string[]; ratings: Ratings } {
  if (!PARTS.some((p) => p.id === id)) return { parts, ratings };
  if (parts.includes(id)) {
    const rest = { ...ratings };
    delete rest[id];
    return { parts: parts.filter((x) => x !== id), ratings: rest };
  }
  const next = PARTS.filter((p) => p.id === id || parts.includes(p.id)).map((p) => p.id);
  return { parts: next, ratings };
}

/** Parts that show a rating row: the picked ones, minus Other, in screen order. */
export function ratingRows(parts: string[]): Option[] {
  return RATING_PARTS.filter((p) => parts.includes(p.id));
}

/** Ratings to save: only for parts that are still picked. */
export function ratingsToSave(parts: string[], ratings: Ratings): Ratings {
  const out: Ratings = {};
  for (const p of ratingRows(parts)) if (typeof ratings[p.id] === 'number') out[p.id] = ratings[p.id];
  return out;
}

/** Keeps the box at the limit even if text is pasted in. */
export function clampText(text: string): string {
  return text.length > MAX_FEEDBACK_CHARS ? text.slice(0, MAX_FEEDBACK_CHARS) : text;
}

export function counterText(text: string): string {
  return `${text.length} / ${MAX_FEEDBACK_CHARS}`;
}

/** A note needs some text or at least one rating. The text may not go over the limit. */
export function canSave(text: string, ratings: Ratings = {}): boolean {
  return text.length <= MAX_FEEDBACK_CHARS && (text.trim().length > 0 || hasRatings(ratings));
}

export function hasRatings(ratings: Ratings | undefined): boolean {
  return !!ratings && Object.keys(ratings).length > 0;
}

/** Sets one part's rating. Tapping the rating it already has clears it. Values outside 1 to 10 are ignored. */
export function setRating(ratings: Ratings, partId: string, value: number): Ratings {
  if (!RATING_PARTS.some((p) => p.id === partId)) return ratings;
  if (!Number.isInteger(value) || value < 1 || value > MAX_RATING) return ratings;
  const next = { ...ratings };
  if (next[partId] === value) delete next[partId];
  else next[partId] = value;
  return next;
}

/** "7/10" or "Not rated". */
export function ratingLabel(value: number | undefined): string {
  return typeof value === 'number' ? `${value}/${MAX_RATING}` : 'Not rated';
}

/** "Scan 8 · Map 6" in the order of the screen, or null when nothing was rated. */
export function ratingsLine(note: Pick<FeedbackNote, 'ratings'>): string | null {
  const r = note.ratings ?? {};
  const bits = RATING_PARTS.filter((p) => typeof r[p.id] === 'number').map((p) => `${p.label} ${r[p.id]}`);
  return bits.length > 0 ? bits.join(' · ') : null;
}

/** "Idea · Scan, Map", or just "Idea". */
export function noteTag(note: Pick<FeedbackNote, 'kind' | 'part' | 'parts'>): string {
  const parts = partsLabel(noteParts(note));
  return parts ? `${kindLabel(note.kind)} · ${parts}` : kindLabel(note.kind);
}

/** First line of a note for the list, cut at about 80 characters. */
export function notePreview(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return FEEDBACK_TEXT.noText;
  return flat.length > 80 ? `${flat.slice(0, 77).trimEnd()}...` : flat;
}

/** What goes into the share sheet. Plain text, no device details, no address. */
export function shareText(note: FeedbackNote, nowMs: number): string {
  const ids = noteParts(note);
  const lines = ['VERDE feedback', `Kind: ${kindLabel(note.kind)}`];
  if (ids.length > 0) lines.push(`${ids.length > 1 ? 'Parts' : 'Part'}: ${partsLabel(ids)}`);
  lines.push(`Saved: ${formatWhen(note.at, nowMs)}`);
  const r = note.ratings ?? {};
  const rated = RATING_PARTS.filter((p) => typeof r[p.id] === 'number').map((p) => `${p.label} ${r[p.id]}/${MAX_RATING}`);
  if (rated.length > 0) lines.push(`Ratings: ${rated.join(', ')}`);
  if (note.text.trim()) lines.push('', note.text.trim());
  return lines.join('\n');
}

export function removeFeedback(list: FeedbackNote[], id: string): FeedbackNote[] {
  return list.filter((n) => n.id !== id);
}
