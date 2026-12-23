import assert from 'node:assert/strict';
import test from 'node:test';
import { type CalendarDay, nextCollections, parseCouncilText, skipCollection } from '../src/logic/binDays';
import { CALENDAR_TEXT, canAddToCalendar, eventTitle, googleCalendarUrl } from '../src/logic/calendarLink';
import { nextReminderText, planReminders, REMINDER_TEXT } from '../src/logic/reminders';

const d = (year: number, month: number, day: number): CalendarDay => ({ year, month, day });
const COUNCIL = `Your next food caddy (food waste) collection is on Thursday 24 December 2026
Your next blue bin (recycling) collection is on Thursday 24 December 2026
Your next black bin (rubbish) collection is on Thursday 31 December 2026
Your next green bin (garden) collection is on Thursday 7 January 2027`;
function setup() {
  const r = parseCouncilText(COUNCIL);
  if (r.kind !== 'ok') throw new Error('expected ok');
  return r.setup;
}
const at7: { hour: number; minute: 0 | 15 | 30 | 45 } = { hour: 19, minute: 0 };

test('the event is the evening before, at the reminder time, for 15 minutes', () => {
  const [c] = nextCollections(setup(), d(2026, 12, 23), 1); // Thursday 24 December
  const u = new URL(googleCalendarUrl(c, { hour: 19, minute: 30 as const }));
  assert.equal(u.origin + u.pathname, 'https://calendar.google.com/calendar/render');
  assert.equal(u.searchParams.get('action'), 'TEMPLATE');
  assert.equal(u.searchParams.get('dates'), '20261223T193000/20261223T194500');
});

test('the title and details name the bins, with the same words as the reminder', () => {
  const [c] = nextCollections(setup(), d(2026, 12, 23), 1);
  assert.equal(CALENDAR_TEXT.button, 'Add to Google Calendar');
  assert.equal(eventTitle(c), 'Bins out tonight: Blue bin (recycling), Food caddy (food waste)');
  const u = new URL(googleCalendarUrl(c, at7));
  assert.equal(u.searchParams.get('text'), eventTitle(c));
  assert.equal(
    u.searchParams.get('details'),
    'Tomorrow: Blue bin (recycling), Food caddy (food waste). Put them out after 6pm tonight, or by 6am.',
  );
});

test('the evening before a Monday is the Sunday, across a month end', () => {
  const r = parseCouncilText('Your next black bin (rubbish) collection is on Monday 1 February 2027');
  if (r.kind !== 'ok') return assert.fail('expected ok');
  const [c] = nextCollections(r.setup, d(2027, 1, 26), 1);
  assert.equal(new URL(googleCalendarUrl(c, at7)).searchParams.get('dates'), '20270131T190000/20270131T191500');
});

test('the link is safe to open: special characters in the text are encoded', () => {
  const [c] = nextCollections(setup(), d(2026, 12, 23), 1);
  const url = googleCalendarUrl(c, at7);
  assert.ok(!/\s/.test(url));
  assert.equal((url.match(/\?/g) ?? []).length, 1);
  assert.ok(url.includes('text=Bins%20out%20tonight%3A%20Blue%20bin%20(recycling)'));
});

test('no button for a skipped collection, or when its evening has already gone', () => {
  const [c] = nextCollections(setup(), d(2026, 12, 23), 1);
  assert.equal(canAddToCalendar(c, at7, d(2026, 12, 23), 15 * 60), true);
  assert.equal(canAddToCalendar(c, at7, d(2026, 12, 23), 19 * 60), false); // 7pm has passed
  assert.equal(canAddToCalendar(c, at7, d(2026, 12, 23), 18 * 60 + 59), true);
  assert.equal(canAddToCalendar(c, at7, d(2026, 12, 24), 8 * 60), false); // collection day itself
  const skipped = nextCollections(skipCollection(setup(), d(2026, 12, 24)), d(2026, 12, 20), 3).find((x) => x.skipped);
  assert.ok(skipped);
  assert.equal(canAddToCalendar(skipped!, at7, d(2026, 12, 20), 0), false);
});

test('the next reminder is written out, or says none is set', () => {
  const on = { enabled: true, hour: 20, minute: 0 as const };
  assert.equal(nextReminderText(planReminders(setup(), on, d(2026, 12, 23), 15 * 60)), 'Next reminder: Wednesday 23 December at 8pm.');
  assert.equal(
    nextReminderText(planReminders(setup(), { ...on, minute: 30 }, d(2026, 12, 23), 20 * 60 + 30)),
    'Next reminder: Wednesday 30 December at 8:30pm.',
  );
  assert.equal(nextReminderText([]), 'No reminder is set yet.');
  assert.equal(REMINDER_TEXT.testButton, 'Send a test reminder');
});
