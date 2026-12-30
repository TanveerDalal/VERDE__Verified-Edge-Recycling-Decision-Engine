// Scan history, the numbers on the Activity score page, and the "Wrong answer?" and feedback notes.
// Everything here is kept on the phone only. No React Native in this file, so the tests can run it.

import type { ScanOutcome } from '../api/pi';
import { BinId, classFromLabel, WasteClassId } from './waste';

export const MAX_SCANS = 200;
export const MAX_NOTES = 100;

export interface ScanRecord {
  id: string;
  at: number; // when it was scanned (ms since 1970)
  classId: WasteClassId;
  label: string; // "Plastic"
  bin: BinId;
  confidence: number | null; // 0..1
  uncertain: boolean;
  source: 'phone' | 'pi'; // who worked out the answer
  photoUri?: string; // only a photo that lives on this phone
}

/** The person says a scan was wrong. A hint for the VERDE team, never a label by itself. */
export interface WrongReport {
  id: string;
  at: number;
  scanId: string;
  suggested: WasteClassId | 'unsure'; // what they think it should have been
  note: string;
}

export interface FeedbackNote {
  id: string;
  at: number;
  text: string;
  kind?: string; // 'idea' | 'problem' | 'like' | 'other'. Old notes have none and show as Other.
  part?: string; // old notes: one part of the app
  parts?: string[]; // which parts of the app the note is about, see logic/feedback.ts
  ratings?: Record<string, number>; // part id -> 1..10, only the parts the person rated
}

export interface Activity {
  scans: ScanRecord[];
  reports: WrongReport[];
  feedback: FeedbackNote[];
}

export const EMPTY_ACTIVITY: Activity = { scans: [], reports: [], feedback: [] };

function newId(at: number): string {
  return `${at.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Turns what a scan returned into one history entry. */
export function recordFromOutcome(outcome: ScanOutcome, at: number): ScanRecord {
  const cls = classFromLabel(outcome.result.label);
  const uri = outcome.photoUri;
  return {
    id: newId(at),
    at,
    classId: cls.id,
    label: cls.label,
    bin: cls.bin.id,
    confidence: typeof outcome.result.confidence === 'number' ? outcome.result.confidence : null,
    uncertain: outcome.result.uncertain === true,
    source: outcome.source === 'phone' ? 'phone' : 'pi',
    // The Pi's "last scan" address always shows its newest photo, so it would be wrong for an old entry.
    photoUri: uri && !/^https?:/i.test(uri) ? uri : undefined,
  };
}

/** Newest first, and never more than MAX_SCANS. */
export function addScan(list: ScanRecord[], record: ScanRecord): ScanRecord[] {
  return [record, ...list].slice(0, MAX_SCANS);
}

export function makeReport(scanId: string, suggested: WrongReport['suggested'], note: string, at: number): WrongReport {
  return { id: newId(at), at, scanId, suggested, note: note.trim() };
}

export function makeFeedback(
  text: string,
  at: number,
  kind?: string,
  parts?: string[],
  ratings?: Record<string, number>,
): FeedbackNote {
  const note: FeedbackNote = { id: newId(at), at, text: text.trim() };
  if (kind) note.kind = kind;
  if (parts && parts.length > 0) note.parts = [...parts];
  if (ratings && Object.keys(ratings).length > 0) note.ratings = { ...ratings };
  return note;
}

/** Saved ratings can be half written. Keep only whole numbers from 1 to 10. */
function cleanSavedRatings(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 10) out[k] = v;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function addNote<T>(list: T[], note: T): T[] {
  return [note, ...list].slice(0, MAX_NOTES);
}

// ---------------------------------------------------------------------------------------------------
// Activity score

export interface Stats {
  total: number;
  thisMonth: number;
  streak: number; // days in a row with at least one scan, up to today (or up to yesterday if you haven't scanned yet today)
  keptOutOfGeneral: number | null; // share 0..1 of scans whose answer was not general waste (null with no scans)
  last7: number[]; // scans per day, oldest first, the last entry is today
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function daysAgo(now: Date, n: number): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - n);
  return d;
}

export function computeStats(scans: ScanRecord[], nowMs: number): Stats {
  const now = new Date(nowMs);
  const perDay = new Map<string, number>();
  let thisMonth = 0;
  let notGeneral = 0;
  for (const s of scans) {
    const d = new Date(s.at);
    perDay.set(dayKey(d), (perDay.get(dayKey(d)) ?? 0) + 1);
    if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) thisMonth += 1;
    if (s.bin !== 'general') notGeneral += 1;
  }

  const last7: number[] = [];
  for (let i = 6; i >= 0; i--) last7.push(perDay.get(dayKey(daysAgo(now, i))) ?? 0);

  // The streak is still alive if you scanned yesterday but not yet today.
  let streak = 0;
  let offset = perDay.has(dayKey(daysAgo(now, 0))) ? 0 : 1;
  while (perDay.has(dayKey(daysAgo(now, offset)))) {
    streak += 1;
    offset += 1;
  }

  return {
    total: scans.length,
    thisMonth,
    streak,
    keptOutOfGeneral: scans.length ? notGeneral / scans.length : null,
    last7,
  };
}

export function removeScan(list: ScanRecord[], id: string): ScanRecord[] {
  return list.filter((s) => s.id !== id);
}

export function findScan(list: ScanRecord[], id: string | undefined): ScanRecord | undefined {
  return list.find((s) => s.id === id);
}

/**
 * The questions offered on a scan's detail page ("Ask Verde about it"). They name the item the way Ask's checked
 * answers know it ("Where does glass go?"). A trip to a drop-off point makes no sense for general waste, so it
 * gets two questions, everything else gets three.
 */
export function historyQuestions(scan: Pick<ScanRecord, 'label' | 'bin'>): string[] {
  const item = scan.label.trim().toLowerCase() || 'this item';
  const out = [`Where does ${item} go?`, `How do I get ${item} ready for the bin?`];
  if (scan.bin !== 'general') out.push(`Where is the nearest place to take ${item}?`);
  return out;
}

/** "Today 14:05", "Yesterday 09:30", or "21 Dec 18:12". */
export function formatWhen(atMs: number, nowMs: number): string {
  const at = new Date(atMs);
  const now = new Date(nowMs);
  const hh = String(at.getHours()).padStart(2, '0');
  const mm = String(at.getMinutes()).padStart(2, '0');
  if (dayKey(at) === dayKey(now)) return `Today ${hh}:${mm}`;
  if (dayKey(at) === dayKey(daysAgo(now, 1))) return `Yesterday ${hh}:${mm}`;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${at.getDate()} ${months[at.getMonth()]} ${hh}:${mm}`;
}

/** Saved data from storage can be old, half written or empty. Keep only what looks right. */
export function sanitizeActivity(raw: unknown): Activity {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<Activity>;
  const scans = Array.isArray(o.scans)
    ? o.scans.filter((s): s is ScanRecord => !!s && typeof s.id === 'string' && typeof s.at === 'number' && typeof s.label === 'string')
    : [];
  const reports = Array.isArray(o.reports)
    ? o.reports.filter((r): r is WrongReport => !!r && typeof r.id === 'string' && typeof r.scanId === 'string')
    : [];
  const feedback = Array.isArray(o.feedback)
    ? o.feedback
        .filter((f): f is FeedbackNote => !!f && typeof f.id === 'string' && typeof f.text === 'string')
        .map((f) => ({
          id: f.id,
          at: typeof f.at === 'number' ? f.at : 0,
          text: f.text,
          ...(typeof f.kind === 'string' ? { kind: f.kind } : {}),
          ...(typeof f.part === 'string' ? { part: f.part } : {}),
          ...(Array.isArray(f.parts) && f.parts.every((x) => typeof x === 'string') && f.parts.length > 0 ? { parts: f.parts } : {}),
          ...(cleanSavedRatings(f.ratings) ? { ratings: cleanSavedRatings(f.ratings) } : {}),
        }))
    : [];
  return { scans: scans.slice(0, MAX_SCANS), reports: reports.slice(0, MAX_NOTES), feedback: feedback.slice(0, MAX_NOTES) };
}
