// "Add to Google Calendar": builds the link that opens Google Calendar's own add-event screen with the details filled in.
// The person taps Save there, in their own calendar. Verde never sees their Google account, and nothing is sent anywhere.
// The event is a short one the evening before the collection, at the reminder time, so Google Calendar can alert them too.

import { type CalendarDay, type Collection, dayNumber, fromDayNumber, kindLabel } from './binDays';
import { reminderBody, type ReminderSettings } from './reminders';

export const CALENDAR_TEXT = {
  button: 'Add to Google Calendar',
  eventTitle: 'Bins out tonight',
} as const;

const EVENT_MINUTES = 15;

const two = (n: number) => String(n).padStart(2, '0');

/** Google's date form for a time on the phone's clock: 20261223T190000 (no Z, so it uses the calendar's own time zone). */
function stamp(d: CalendarDay, minutesIntoDay: number): string {
  return `${d.year}${two(d.month)}${two(d.day)}T${two(Math.floor(minutesIntoDay / 60))}${two(minutesIntoDay % 60)}00`;
}

/** Is there still an evening to add? Not for a skipped collection, nor one whose evening before has gone. */
export function canAddToCalendar(c: Collection, settings: Pick<ReminderSettings, 'hour' | 'minute'>, today: CalendarDay, nowMinutes: number): boolean {
  if (c.skipped) return false;
  const evening = dayNumber(c.date) - 1;
  const todayN = dayNumber(today);
  if (evening < todayN) return false;
  return !(evening === todayN && nowMinutes >= settings.hour * 60 + settings.minute);
}

export function eventTitle(c: Collection): string {
  return `${CALENDAR_TEXT.eventTitle}: ${c.kinds.map(kindLabel).join(', ')}`;
}

/** The link to open. */
export function googleCalendarUrl(c: Collection, settings: Pick<ReminderSettings, 'hour' | 'minute'>): string {
  const evening = fromDayNumber(dayNumber(c.date) - 1);
  const start = settings.hour * 60 + settings.minute;
  const end = start + EVENT_MINUTES; // the picker stops at 11:45pm, so this stays on the same evening
  const params: [string, string][] = [
    ['action', 'TEMPLATE'],
    ['text', eventTitle(c)],
    ['details', reminderBody(c.kinds)],
    ['dates', `${stamp(evening, start)}/${stamp(evening, end)}`],
  ];
  return 'https://calendar.google.com/calendar/render?' + params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}
