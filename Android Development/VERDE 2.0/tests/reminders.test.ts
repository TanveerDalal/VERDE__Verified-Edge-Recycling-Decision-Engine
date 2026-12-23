import assert from 'node:assert/strict';
import test from 'node:test';
import { type CalendarDay, makeSetup, moveCollection, parseCouncilText, skipCollection } from '../src/logic/binDays';
import {
  DEFAULT_REMINDERS,
  hourLabel,
  isPreset,
  minuteLabel,
  parseReminderSettings,
  planReminders,
  REMINDER_TEXT,
  reminderSummary,
  type ReminderSettings,
  timeText,
} from '../src/logic/reminders';

const d = (year: number, month: number, day: number): CalendarDay => ({ year, month, day });
const on = (hour = 19, minute: 0 | 15 | 30 | 45 = 0): ReminderSettings => ({ enabled: true, hour, minute });
const COUNCIL = `Your next food caddy (food waste) collection is on Thursday 24 December 2026
Your next blue bin (recycling) collection is on Thursday 24 December 2026
Your next black bin (rubbish) collection is on Thursday 31 December 2026
Your next green bin (garden) collection is on Thursday 7 January 2027`;
function council() {
  const r = parseCouncilText(COUNCIL);
  if (r.kind !== 'ok') throw new Error('expected ok');
  return r.setup;
}
const when = (p: { year: number; month: number; day: number; hour: number; minute: number }) =>
  `${p.year}-${p.month}-${p.day} ${p.hour}:${String(p.minute).padStart(2, '0')}`;

test('reminders are off until they are switched on', () => {
  assert.deepEqual(DEFAULT_REMINDERS, { enabled: false, hour: 19, minute: 0 });
  assert.deepEqual(planReminders(council(), DEFAULT_REMINDERS, d(2026, 12, 23), 0), []);
});

test('each reminder is the evening before the collection, at the chosen hour', () => {
  const plan = planReminders(council(), on(19), d(2026, 12, 23), 15 * 60, 4);
  assert.deepEqual(plan.map(when), ['2026-12-23 19:00', '2026-12-30 19:00', '2027-1-6 19:00', '2027-1-13 19:00']);
  assert.equal(planReminders(council(), on(18), d(2026, 12, 23), 0, 1)[0].hour, 18);
  assert.equal(planReminders(council(), on(20), d(2026, 12, 23), 0, 1)[0].hour, 20);
});

test('a picked time with minutes is used, and tonight counts down to the minute', () => {
  const plan = planReminders(council(), on(21, 30), d(2026, 12, 23), 15 * 60, 2);
  assert.deepEqual(plan.map(when), ['2026-12-23 21:30', '2026-12-30 21:30']);
  assert.equal(when(planReminders(council(), on(19, 30), d(2026, 12, 23), 19 * 60 + 29, 1)[0]), '2026-12-23 19:30');
  assert.equal(when(planReminders(council(), on(19, 30), d(2026, 12, 23), 19 * 60 + 30, 1)[0]), '2026-12-30 19:30');
  assert.equal(when(planReminders(council(), on(12, 0), d(2026, 12, 20), 0, 1)[0]), '2026-12-23 12:00');
  assert.equal(when(planReminders(council(), on(23, 45), d(2026, 12, 20), 0, 1)[0]), '2026-12-23 23:45');
});

test('times are written the way people say them', () => {
  assert.equal(timeText(19, 0), '7pm');
  assert.equal(timeText(19, 30), '7:30pm');
  assert.equal(timeText(12, 0), '12pm');
  assert.equal(timeText(12, 15), '12:15pm');
  assert.equal(timeText(23, 45), '11:45pm');
  assert.equal(hourLabel(13), '1pm');
  assert.equal(minuteLabel(0), ':00');
  assert.equal(minuteLabel(45), ':45');
  assert.equal(reminderSummary(19, 30), 'Reminder at 7:30pm, the day before each collection.');
  assert.equal(isPreset({ hour: 19, minute: 0 }), true);
  assert.equal(isPreset({ hour: 19, minute: 15 }), false);
  assert.equal(isPreset({ hour: 21, minute: 0 }), false);
});

test('the text names the bins going out the next day, one of each', () => {
  const plan = planReminders(council(), on(), d(2026, 12, 23), 15 * 60, 3);
  assert.equal(plan[0].title, 'Bins out tonight');
  assert.equal(plan[0].body, 'Tomorrow: Blue bin (recycling), Food caddy (food waste). Put them out after 6pm tonight, or by 6am.');
  assert.equal(plan[1].body, 'Tomorrow: Black bin (general waste), Food caddy (food waste). Put them out after 6pm tonight, or by 6am.');
  assert.equal(
    plan[2].body,
    'Tomorrow: Blue bin (recycling), Green bin (garden), Food caddy (food waste). Put them out after 6pm tonight, or by 6am.',
  );
});

test('tonight is left out once its time has passed, and kept before it', () => {
  const before = planReminders(council(), on(19), d(2026, 12, 23), 18 * 60 + 59, 2);
  assert.equal(when(before[0]), '2026-12-23 19:00');
  const after = planReminders(council(), on(19), d(2026, 12, 23), 19 * 60, 2);
  assert.equal(when(after[0]), '2026-12-30 19:00');
});

test('on the collection day itself there is no reminder for it', () => {
  const plan = planReminders(council(), on(), d(2026, 12, 24), 8 * 60, 2);
  assert.equal(when(plan[0]), '2026-12-30 19:00'); // the 24th's reminder was last night
});

test('a Monday collection is reminded on Sunday evening, across a month end', () => {
  const setup = makeSetup(1, 'black', d(2026, 12, 28));
  const plan = planReminders(setup, on(), d(2026, 12, 28), 9 * 60, 2);
  assert.deepEqual(plan.map(when), ['2027-1-3 19:00', '2027-1-10 19:00']);
});

test('a skipped collection gets no reminder, a moved one is reminded before its new day', () => {
  const skipped = skipCollection(council(), d(2026, 12, 24));
  assert.equal(when(planReminders(skipped, on(), d(2026, 12, 20), 0, 1)[0]), '2026-12-30 19:00');
  const moved = moveCollection(council(), d(2026, 12, 24), d(2026, 12, 28));
  const plan = planReminders(moved, on(), d(2026, 12, 20), 0, 2);
  assert.equal(when(plan[0]), '2026-12-27 19:00');
  assert.equal(plan[0].id, 'verde-bin-2026-12-28');
});

test('bins on their own weekdays each get their own reminder', () => {
  const r = parseCouncilText(`Your next blue bin (recycling) collection is on Thursday 24 December 2026
Your next black bin (rubbish) collection is on Friday 1 January 2027
Your next food caddy (food waste) collection is on Wednesday 23 December 2026`);
  if (r.kind !== 'ok') return assert.fail('expected ok');
  const plan = planReminders(r.setup, on(), d(2026, 12, 20), 0, 4);
  assert.deepEqual(plan.map((p) => `${when(p)} ${p.body.split('. ')[0]}`), [
    '2026-12-22 19:00 Tomorrow: Food caddy (food waste)',
    '2026-12-23 19:00 Tomorrow: Blue bin (recycling)',
    '2026-12-29 19:00 Tomorrow: Food caddy (food waste)',
    '2026-12-31 19:00 Tomorrow: Black bin (general waste)',
  ]);
});

test('a reminder id is the collection day, so the same collection is never doubled', () => {
  const a = planReminders(council(), on(18), d(2026, 12, 20), 0, 5);
  const b = planReminders(council(), on(20), d(2026, 12, 22), 0, 5);
  assert.deepEqual(new Set(a.map((p) => p.id)).size, a.length);
  assert.deepEqual(a.map((p) => p.id), b.map((p) => p.id));
});

test('the count is respected', () => {
  assert.equal(planReminders(council(), on(), d(2026, 12, 20), 0, 8).length, 8);
  assert.equal(planReminders(council(), on(), d(2026, 12, 20), 0, 3).length, 3);
});

test('saved reminder settings are checked before use', () => {
  assert.deepEqual(parseReminderSettings({ enabled: true, hour: 20 }), { enabled: true, hour: 20, minute: 0 }); // saved before minutes existed
  assert.deepEqual(parseReminderSettings({ enabled: true, hour: 21, minute: 30 }), { enabled: true, hour: 21, minute: 30 });
  assert.deepEqual(parseReminderSettings({ enabled: 'yes', hour: 7 }), { enabled: false, hour: 19, minute: 0 });
  assert.deepEqual(parseReminderSettings({ enabled: true, hour: 11, minute: 0 }).hour, 19); // before noon is not offered
  assert.deepEqual(parseReminderSettings({ enabled: true, hour: 24, minute: 0 }).hour, 19);
  assert.deepEqual(parseReminderSettings({ enabled: true, hour: 19.5, minute: 0 }).hour, 19);
  assert.equal(parseReminderSettings({ enabled: true, hour: 19, minute: 7 }).minute, 0);
  assert.deepEqual(parseReminderSettings(null), DEFAULT_REMINDERS);
  assert.deepEqual(parseReminderSettings('x'), DEFAULT_REMINDERS);
});

test('the reminder wording is the approved wording', () => {
  assert.equal(REMINDER_TEXT.title, 'Reminders');
  assert.equal(REMINDER_TEXT.line, 'Get a reminder the evening before each collection.');
  assert.equal(REMINDER_TEXT.pick, 'Pick a time');
  assert.equal(REMINDER_TEXT.pickTitle, 'Reminder time');
  assert.equal(
    REMINDER_TEXT.blocked,
    'Reminders are off because notifications are blocked. You can turn them on in your phone’s settings.',
  );
});
