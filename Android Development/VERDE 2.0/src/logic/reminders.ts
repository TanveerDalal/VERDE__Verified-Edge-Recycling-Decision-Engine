// Bin day reminders: "the evening before each collection". This file only works out what to remind about and when.
// It does not touch the phone, so it can be tested. The phone side is src/reminders/notifications.ts.
// Dates are plain calendar days, so the clocks changing can never move a reminder to the wrong day.

import {
  type BinDaysSetup,
  type CalendarDay,
  dateText,
  dayNumber,
  fromDayNumber,
  kindLabel,
  nextCollections,
} from './binDays';

export type ReminderMinute = 0 | 15 | 30 | 45;

export interface ReminderSettings {
  enabled: boolean;
  /** The time the day before, on the 24 hour clock: from 12:00 (noon) to 23:45. */
  hour: number;
  minute: ReminderMinute;
}

/** The quick choices. */
export const REMINDER_PRESETS: { hour: number; label: string }[] = [
  { hour: 18, label: '6pm' },
  { hour: 19, label: '7pm' },
  { hour: 20, label: '8pm' },
];

export const REMINDER_MINUTES: ReminderMinute[] = [0, 15, 30, 45];
/** 12pm, 1pm ... 11pm, for the hour chips. */
export const REMINDER_PICK_HOURS: number[] = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];

export const DEFAULT_REMINDERS: ReminderSettings = { enabled: false, hour: 19, minute: 0 };

/** "7pm", "7:30pm", "12pm". */
export function timeText(hour: number, minute: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const suffix = hour < 12 ? 'am' : 'pm';
  return minute === 0 ? `${h12}${suffix}` : `${h12}:${String(minute).padStart(2, '0')}${suffix}`;
}

export function hourLabel(hour: number): string {
  return timeText(hour, 0);
}

export function minuteLabel(minute: number): string {
  return `:${String(minute).padStart(2, '0')}`;
}

/** True when the time is one of the quick choices (6pm, 7pm or 8pm on the dot). */
export function isPreset(s: Pick<ReminderSettings, 'hour' | 'minute'>): boolean {
  return s.minute === 0 && REMINDER_PRESETS.some((p) => p.hour === s.hour);
}

export const REMINDER_TEXT = {
  title: 'Reminders',
  line: 'Get a reminder the evening before each collection.',
  on: 'On',
  off: 'Off',
  blocked: 'Reminders are off because notifications are blocked. You can turn them on in your phone’s settings.',
  notificationTitle: 'Bins out tonight',
  pick: 'Pick a time',
  pickTitle: 'Reminder time',
  testButton: 'Send a test reminder',
  noneSet: 'No reminder is set yet.',
} as const;

export interface PlannedReminder {
  /** One id per collection day, so a reminder is replaced, never doubled. */
  id: string;
  /** The evening it goes off. */
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  title: string;
  body: string;
}

/** "Reminder at 7:30pm, the day before each collection." */
export function reminderSummary(hour: number, minute: number): string {
  return `Reminder at ${timeText(hour, minute)}, the day before each collection.`;
}

export const REMINDER_ID_PREFIX = 'verde-bin-';

export function reminderBody(kinds: Parameters<typeof kindLabel>[0][]): string {
  return `Tomorrow: ${kinds.map(kindLabel).join(', ')}. Put them out after 6pm tonight, or by 6am.`;
}

/**
 * The reminders to set, one for each of the next collections that still has an evening to come.
 * `nowMinutes` is minutes since midnight on the phone's clock today, so a reminder whose time has passed is left out.
 * Skipped collections get none; a moved one is reminded the evening before its new day.
 */
export function planReminders(
  setup: BinDaysSetup,
  settings: ReminderSettings,
  today: CalendarDay,
  nowMinutes: number,
  count = 8,
): PlannedReminder[] {
  if (!settings.enabled) return [];
  const out: PlannedReminder[] = [];
  const todayN = dayNumber(today);
  for (const c of nextCollections(setup, today, count + 2)) {
    if (c.skipped) continue;
    const eveningN = dayNumber(c.date) - 1;
    if (eveningN < todayN) continue; // the evening before has gone (this includes a collection today)
    if (eveningN === todayN && nowMinutes >= settings.hour * 60 + settings.minute) continue; // tonight's time has passed
    const e = fromDayNumber(eveningN);
    out.push({
      id: `${REMINDER_ID_PREFIX}${c.date.year}-${c.date.month}-${c.date.day}`,
      year: e.year,
      month: e.month,
      day: e.day,
      hour: settings.hour,
      minute: settings.minute,
      title: REMINDER_TEXT.notificationTitle,
      body: reminderBody(c.kinds),
    });
    if (out.length >= count) break;
  }
  return out;
}

/** Checks what was read back from storage. Anything odd means the defaults (off). */
export function parseReminderSettings(raw: unknown): ReminderSettings {
  if (!raw || typeof raw !== 'object') return DEFAULT_REMINDERS;
  const r = raw as Record<string, unknown>;
  const okHour = typeof r.hour === 'number' && Number.isInteger(r.hour) && r.hour >= 12 && r.hour <= 23;
  // Saves from before the time could be picked have an hour and no minute.
  const okMinute = r.minute === 0 || r.minute === 15 || r.minute === 30 || r.minute === 45;
  const minute = okMinute ? (r.minute as ReminderMinute) : r.minute === undefined ? 0 : DEFAULT_REMINDERS.minute;
  return { enabled: r.enabled === true, hour: okHour ? (r.hour as number) : DEFAULT_REMINDERS.hour, minute };
}

/** "Next reminder: Wednesday 23 December at 8pm." or "No reminder is set yet." */
export function nextReminderText(plan: PlannedReminder[]): string {
  const p = plan[0];
  if (!p) return REMINDER_TEXT.noneSet;
  return `Next reminder: ${dateText({ year: p.year, month: p.month, day: p.day })} at ${timeText(p.hour, p.minute)}.`;
}
