import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BIN_DAYS_TEXT,
  binsText,
  type CalendarDay,
  dateText,
  dayNumber,
  eachBin,
  fromDayNumber,
  kindsLines,
  makeSetup,
  moveCollection,
  moveOptions,
  nextCollections,
  nextWeekday,
  parseCouncilText,
  parseSetup,
  partialText,
  putBack,
  shortDateText,
  skipCollection,
  weekdayOf,
  whenText,
} from '../src/logic/binDays';

const d = (year: number, month: number, day: number): CalendarDay => ({ year, month, day });
const text = (c: CalendarDay) => dateText(c);

// What the council page says for one address (lines copied from its results page).
const COUNCIL = `Your next food caddy (food waste) collection is on Thursday 24 December 2026
Your next blue bin (recycling) collection is on Thursday 24 December 2026
Your next black bin (rubbish) collection is on Thursday 31 December 2026
Your next green bin (garden) collection is on Thursday 7 January 2027`;

test('weekdays are right for known dates', () => {
  assert.equal(weekdayOf(d(2026, 12, 23)), 3);
  assert.equal(weekdayOf(d(2026, 12, 24)), 4);
  assert.equal(weekdayOf(d(2028, 2, 29)), 2);
});

test('day numbers round-trip, across leap days and year ends', () => {
  for (const x of [d(2026, 12, 31), d(2027, 1, 1), d(2028, 2, 29), d(2027, 3, 28), d(2027, 10, 31)]) {
    assert.deepEqual(fromDayNumber(dayNumber(x)), x);
  }
  assert.equal(dayNumber(d(2027, 1, 1)) - dayNumber(d(2026, 12, 31)), 1);
});

test('the next weekday counts today when today is that day', () => {
  assert.deepEqual(nextWeekday(3, d(2026, 12, 23)), d(2026, 12, 23));
  assert.deepEqual(nextWeekday(4, d(2026, 12, 23)), d(2026, 12, 24));
  assert.deepEqual(nextWeekday(2, d(2026, 12, 23)), d(2026, 12, 29));
});

test('Thursday collection, black bin first: black, then blue, alternating', () => {
  const setup = makeSetup(4, 'black', d(2026, 12, 23));
  const got = nextCollections(setup, d(2026, 12, 23), 5);
  assert.deepEqual(
    got.map((c) => [text(c.date), c.bins]),
    [
      ['Thursday 24 December', 'black'],
      ['Thursday 31 December', 'blueGreen'],
      ['Thursday 7 January', 'black'],
      ['Thursday 14 January', 'blueGreen'],
      ['Thursday 21 January', 'black'],
    ],
  );
});

test('tomorrow and today are written as words, later days as a date', () => {
  const setup = makeSetup(4, 'black', d(2026, 12, 23));
  const [first, second] = nextCollections(setup, d(2026, 12, 23), 2);
  assert.equal(whenText(first), 'Tomorrow');
  assert.equal(whenText(second), 'Thursday 31 December');
  const [onTheDay] = nextCollections(setup, d(2026, 12, 24), 1);
  assert.equal(whenText(onTheDay), 'Today');
  assert.equal(onTheDay.daysAway, 0);
});

test('setting up on the collection day itself makes today the first collection', () => {
  const setup = makeSetup(3, 'blueGreen', d(2026, 12, 23));
  assert.deepEqual(setup.anchor, d(2026, 12, 23));
  const [first, second] = nextCollections(setup, d(2026, 12, 23), 2);
  assert.equal(first.bins, 'blueGreen');
  assert.equal(whenText(first), 'Today');
  assert.equal(second.bins, 'black');
});

test('weeks later the pattern keeps alternating, with the right bins on the right week', () => {
  const setup = makeSetup(4, 'black', d(2026, 12, 23));
  const [a] = nextCollections(setup, d(2027, 1, 8), 1);
  assert.equal(text(a.date), 'Thursday 14 January');
  assert.equal(a.bins, 'blueGreen');
  const [b] = nextCollections(setup, d(2027, 1, 14), 1);
  assert.equal(b.daysAway, 0);
  assert.equal(b.bins, 'blueGreen');
  const [c] = nextCollections(setup, d(2027, 1, 15), 1);
  assert.equal(text(c.date), 'Thursday 21 January');
  assert.equal(c.bins, 'black');
});

test('the clocks changing do not move a collection', () => {
  const setup = makeSetup(4, 'black', d(2027, 3, 25));
  const got = nextCollections(setup, d(2027, 3, 25), 4);
  assert.deepEqual(got.map((c) => text(c.date)), [
    'Thursday 25 March',
    'Thursday 1 April',
    'Thursday 8 April',
    'Thursday 15 April',
  ]);
  const back = makeSetup(4, 'black', d(2027, 10, 21));
  const after = nextCollections(back, d(2027, 10, 21), 4);
  assert.deepEqual(after.map((c) => text(c.date)), [
    'Thursday 21 October',
    'Thursday 28 October',
    'Thursday 4 November',
    'Thursday 11 November',
  ]);
});

test('the pattern crosses a leap day', () => {
  const setup = makeSetup(2, 'blueGreen', d(2028, 2, 22));
  const got = nextCollections(setup, d(2028, 2, 22), 3);
  assert.deepEqual(got.map((c) => text(c.date)), ['Tuesday 22 February', 'Tuesday 29 February', 'Tuesday 7 March']);
  assert.deepEqual(got.map((c) => c.bins), ['blueGreen', 'black', 'blueGreen']);
});

test('a setup from before today still works, and one in the future does too', () => {
  const old = makeSetup(1, 'black', d(2026, 6, 1));
  const [c] = nextCollections(old, d(2026, 12, 23), 1);
  assert.equal(text(c.date), 'Monday 28 December');
  assert.equal(c.bins, 'black');
  const future = makeSetup(5, 'blueGreen', d(2026, 12, 23));
  const [f] = nextCollections(future, d(2026, 12, 20), 1);
  assert.equal(text(f.date), 'Friday 25 December');
  assert.equal(f.bins, 'blueGreen');
});

test('the bins are named in words, one per line', () => {
  assert.deepEqual(kindsLines(['blue', 'green', 'food']), [
    'Blue bin (recycling)',
    'Green bin (garden)',
    'Food caddy (food waste)',
  ]);
  assert.equal(binsText(['black']), 'Black bin (general waste)');
});

test('no green bin is shown until the council has given a green date', () => {
  const setup = makeSetup(4, 'blueGreen', d(2026, 12, 23));
  const got = nextCollections(setup, d(2026, 12, 23), 6);
  assert.ok(got.every((c) => !c.kinds.includes('green')));
});

test('a food caddy every week is added to every collection when the person has one', () => {
  const setup = makeSetup(4, 'black', d(2026, 12, 23), true);
  const got = nextCollections(setup, d(2026, 12, 23), 4);
  assert.ok(got.every((c) => c.kinds.includes('food')));
  assert.deepEqual(got[0].kinds, ['black', 'food']);
  assert.deepEqual(got[1].kinds, ['blue', 'food']);
});

test('reading the council page: weekday, first bins, green date and weekly food', () => {
  const r = parseCouncilText(COUNCIL);
  assert.equal(r.kind, 'ok');
  if (r.kind !== 'ok') return;
  assert.equal(r.setup.weekday, 4);
  assert.deepEqual(r.setup.anchor, d(2026, 12, 24));
  assert.equal(r.setup.firstBin, 'blueGreen'); // blue comes before black
  assert.equal(r.setup.foodWeekly, true);
  assert.deepEqual(r.setup.greenAnchor, d(2027, 1, 7));
  assert.deepEqual(r.missing, []);
  assert.equal(partialText(r.found, r.missing), null);
});

test('the pasted dates give the same list the council table showed', () => {
  const r = parseCouncilText(COUNCIL);
  assert.equal(r.kind, 'ok');
  if (r.kind !== 'ok') return;
  const got = nextCollections(r.setup, d(2026, 12, 23), 8);
  assert.deepEqual(
    got.map((c) => `${text(c.date)}: ${c.kinds.join('+')}`),
    [
      'Thursday 24 December: blue+food',
      'Thursday 31 December: black+food',
      'Thursday 7 January: blue+green+food',
      'Thursday 14 January: black+food',
      'Thursday 21 January: blue+food',
      'Thursday 28 January: black+food',
      'Thursday 4 February: blue+green+food',
      'Thursday 11 February: black+food',
    ],
  );
});

test('the green bin goes out every blue week outside winter, once a month inside it', () => {
  const r = parseCouncilText(COUNCIL);
  if (r.kind !== 'ok') return assert.fail('should read');
  const spring = nextCollections(r.setup, d(2027, 3, 8), 4); // after 5 March
  // 11 March is a black week (11 weeks after the first blue collection), then blue weeks have the green bin every time
  assert.deepEqual(spring.map((c) => c.bins), ['black', 'blueGreen', 'black', 'blueGreen']);
  assert.deepEqual(spring.map((c) => c.kinds.includes('green')), [false, true, false, true]);
});

test('a green date given outside winter does not guess the winter round', () => {
  const text2 = `Your next blue bin (recycling) collection is on Thursday 1 July 2027
Your next black bin (rubbish) collection is on Thursday 8 July 2027
Your next green bin (garden) collection is on Thursday 1 July 2027`;
  const r = parseCouncilText(text2);
  if (r.kind !== 'ok') return assert.fail('should read');
  const summer = nextCollections(r.setup, d(2027, 6, 30), 2);
  assert.ok(summer[0].kinds.includes('green'));
  const winter = nextCollections(r.setup, d(2028, 1, 4), 4).filter((c) => c.bins === 'blueGreen');
  assert.ok(winter.every((c) => !c.kinds.includes('green')));
});

test('copied text that is broken across lines is still read', () => {
  const messy = `Your next blue bin
(recycling) collection is on
Thursday 24 December
2026

Your next black bin (rubbish)
collection is on Thursday 31
December 2026`;
  const r = parseCouncilText(messy);
  assert.equal(r.kind, 'ok');
  if (r.kind !== 'ok') return;
  assert.deepEqual(r.setup.anchor, d(2026, 12, 24));
  assert.equal(r.setup.foodWeekly, false);
  assert.equal(r.setup.greenAnchor, null);
  assert.deepEqual(r.missing, ['green']);
  assert.equal(
    partialText(r.found, r.missing),
    'I found the blue bin and black bin dates, but not the green bin. I’ll use what I found.',
  );
});

test('only one of blue or black is enough: the other is the alternate week', () => {
  const r = parseCouncilText('Your next black bin (rubbish) collection is on Friday 8 January 2027');
  assert.equal(r.kind, 'ok');
  if (r.kind !== 'ok') return;
  assert.equal(r.setup.firstBin, 'black');
  assert.equal(r.setup.weekday, 5);
  const [a, b] = nextCollections(r.setup, d(2027, 1, 4), 2);
  assert.deepEqual([a.bins, b.bins], ['black', 'blueGreen']);
});

test('text with no council lines, nonsense dates, or blue and black in the same week is not used', () => {
  assert.deepEqual(parseCouncilText(''), { kind: 'none' });
  assert.deepEqual(parseCouncilText('hello there'), { kind: 'none' });
  assert.deepEqual(parseCouncilText('Your next blue bin (recycling) collection is on Thursday 31 February 2027'), { kind: 'none' });
  assert.deepEqual(
    parseCouncilText(`Your next blue bin (recycling) collection is on Thursday 24 December 2026
Your next black bin (rubbish) collection is on Friday 25 December 2026`),
    { kind: 'mixedDays' }, // blue and black both in the same week can't be alternate weeks
  );
  assert.deepEqual(parseCouncilText('Your next blue bin (recycling) collection is on Sunday 27 December 2026'), { kind: 'none' });
});

test('skipping a collection keeps it in the list, marked, and the next ones stay in step', () => {
  const setup = skipCollection(makeSetup(4, 'black', d(2026, 12, 23)), d(2026, 12, 24));
  const got = nextCollections(setup, d(2026, 12, 23), 3);
  assert.deepEqual(got.map((c) => [text(c.date), c.skipped]), [
    ['Thursday 24 December', true],
    ['Thursday 31 December', false],
    ['Thursday 7 January', false],
  ].concat([['Thursday 14 January', false]]));
  assert.equal(got[1].bins, 'blueGreen');
});

test('moving a collection puts it on the new day and marks it changed', () => {
  const base = makeSetup(4, 'black', d(2026, 12, 23));
  const setup = moveCollection(base, d(2026, 12, 31), d(2027, 1, 2)); // Friday 1 January is a bank holiday, move to Saturday 2nd
  const got = nextCollections(setup, d(2026, 12, 23), 3);
  assert.deepEqual(got.map((c) => text(c.date)), ['Thursday 24 December', 'Saturday 2 January', 'Thursday 7 January']);
  assert.equal(got[1].changed, true);
  assert.deepEqual(got[1].original, d(2026, 12, 31));
  assert.equal(got[1].bins, 'blueGreen');
  assert.equal(got[0].changed, false);
});

test('putting a collection back removes the change, and moving it to its own day does too', () => {
  const base = makeSetup(4, 'black', d(2026, 12, 23));
  const moved = moveCollection(base, d(2026, 12, 31), d(2027, 1, 2));
  assert.deepEqual(putBack(moved, d(2026, 12, 31)).changes, []);
  assert.deepEqual(moveCollection(moved, d(2026, 12, 31), d(2026, 12, 31)).changes, []);
  const twice = moveCollection(moved, d(2026, 12, 31), d(2027, 1, 3));
  assert.equal(twice.changes.length, 1);
});

test('move options are seven days around the collection, never the day itself or the past', () => {
  const opts = moveOptions(d(2026, 12, 31), d(2026, 12, 23));
  assert.equal(opts.length, 7);
  assert.deepEqual(opts.map(shortDateText), ['Mon 28 Dec', 'Tue 29 Dec', 'Wed 30 Dec', 'Fri 1 Jan', 'Sat 2 Jan', 'Sun 3 Jan', 'Mon 4 Jan']);
  const nearToday = moveOptions(d(2026, 12, 24), d(2026, 12, 23)); // Wednesday the 23rd is today, nothing before it
  assert.ok(nearToday.every((x) => dayNumber(x) >= dayNumber(d(2026, 12, 23))));
  assert.ok(!nearToday.some((x) => dayNumber(x) === dayNumber(d(2026, 12, 24))));
});

test('saved set-ups are checked before use, and old saves still load', () => {
  const good = makeSetup(4, 'black', d(2026, 12, 23), true);
  assert.deepEqual(parseSetup(JSON.parse(JSON.stringify(good))), good);
  const old = { weekday: 4, firstBin: 'black', anchor: d(2026, 12, 24) }; // saved before food, green and changes existed
  assert.deepEqual(parseSetup(old), { ...old, foodWeekly: false, greenAnchor: null, dayOffsets: {}, changes: [] });
  assert.equal(parseSetup(null), null);
  assert.equal(parseSetup({}), null);
  assert.equal(parseSetup({ ...good, weekday: 6 }), null);
  assert.equal(parseSetup({ ...good, weekday: 3 }), null);
  assert.equal(parseSetup({ ...good, firstBin: 'red' }), null);
  assert.equal(parseSetup({ ...good, anchor: d(2026, 2, 30) }), null);
  assert.equal(parseSetup({ ...good, greenAnchor: { year: 'x', month: 1, day: 1 } }), null);
  const withBad = parseSetup({ ...good, changes: [{ date: d(2026, 12, 31), action: 'move', to: d(2026, 2, 30) }, { date: d(2027, 1, 7), action: 'skip' }, 'junk'] });
  assert.deepEqual(withBad?.changes, [{ date: d(2027, 1, 7), action: 'skip' }]);
});

test('the wording is the approved wording', () => {
  assert.equal(BIN_DAYS_TEXT.setupTitle, 'Set up your bin days');
  assert.equal(BIN_DAYS_TEXT.questionFood, 'Is your food caddy collected every week?');
  assert.equal(BIN_DAYS_TEXT.pasteButton, 'Paste from the council page');
  assert.equal(BIN_DAYS_TEXT.pasteTitle, 'Paste your council dates');
  assert.equal(BIN_DAYS_TEXT.pasteRead, 'Read my dates');
  assert.equal(BIN_DAYS_TEXT.pasteDone, 'Done. Your bin days now follow the council’s dates.');
  assert.equal(BIN_DAYS_TEXT.editTitle, 'Change this collection');
  assert.equal(BIN_DAYS_TEXT.editSkip, 'Skip this collection');
  assert.equal(BIN_DAYS_TEXT.editMove, 'Move it to another day');
  assert.equal(BIN_DAYS_TEXT.editPutBack, 'Put it back as normal');
  assert.match(BIN_DAYS_TEXT.holidays, /^Christmas and bank holiday changes/);
});

// ---- each bin on its own day ----

test('each bin can go out on its own weekday, and bins on the same day are listed together', () => {
  const r = parseCouncilText(`Your next blue bin (recycling) collection is on Thursday 24 December 2026
Your next black bin (rubbish) collection is on Friday 1 January 2027
Your next food caddy (food waste) collection is on Wednesday 23 December 2026
Your next green bin (garden) collection is on Thursday 7 January 2027`);
  assert.equal(r.kind, 'ok');
  if (r.kind !== 'ok') return;
  assert.equal(r.setup.weekday, 4);
  assert.deepEqual(r.setup.dayOffsets, { black: 1, food: -1 });
  const list = nextCollections(r.setup, d(2026, 12, 22), 8);
  const line = (c: { date: CalendarDay; kinds: string[] }) => `${text(c.date)}: ${c.kinds.join('+')}`;
  assert.deepEqual(list.slice(0, 6).map(line), [
    'Wednesday 23 December: food',
    'Thursday 24 December: blue',
    'Wednesday 30 December: food',
    'Friday 1 January: black',
    'Wednesday 6 January: food',
    'Thursday 7 January: blue+green',
  ]);
});

test('with one shared day nothing changes: every bin on the same date is one collection', () => {
  const r = parseCouncilText(COUNCIL);
  if (r.kind !== 'ok') return assert.fail('expected ok');
  assert.deepEqual(r.setup.dayOffsets, {});
  const list = nextCollections(r.setup, d(2026, 12, 23), 3);
  assert.deepEqual(list.map((c) => c.kinds), [['blue', 'food'], ['black', 'food'], ['blue', 'green', 'food']]);
});

test('a bin that goes out the day before the other bins is found even when today is between them', () => {
  const r = parseCouncilText(`Your next blue bin (recycling) collection is on Friday 25 December 2026
Your next black bin (rubbish) collection is on Thursday 31 December 2026`);
  if (r.kind !== 'ok') return assert.fail('expected ok');
  assert.deepEqual(r.setup.dayOffsets, { black: -1 });
  const list = nextCollections(r.setup, d(2026, 12, 28), 3);
  assert.deepEqual(list.map((c) => text(c.date)), ['Thursday 31 December', 'Friday 8 January', 'Thursday 14 January']);
  assert.deepEqual(list.map((c) => c.kinds), [['black'], ['blue'], ['black']]);
});

test('each bin: the next date for every bin, green only when the council gave a date', () => {
  const r = parseCouncilText(COUNCIL);
  if (r.kind !== 'ok') return assert.fail('expected ok');
  const rows = eachBin(r.setup, d(2026, 12, 23));
  assert.deepEqual(rows.map((b) => [b.kind, b.next ? text(b.next.date) : null]), [
    ['black', 'Thursday 31 December'],
    ['blue', 'Thursday 24 December'],
    ['green', 'Thursday 7 January'],
    ['food', 'Thursday 24 December'],
  ]);
  const plain = makeSetup(4, 'black', d(2026, 12, 23), false);
  const rows2 = eachBin(plain, d(2026, 12, 23));
  assert.deepEqual(rows2.map((b) => b.kind), ['black', 'blue', 'green']); // no food row without a food caddy
  assert.equal(rows2[2].next, null);
});

test('each bin skips a collection the person skipped', () => {
  const r = parseCouncilText(COUNCIL);
  if (r.kind !== 'ok') return assert.fail('expected ok');
  const skipped = skipCollection(r.setup, d(2026, 12, 24));
  const rows = eachBin(skipped, d(2026, 12, 23));
  assert.equal(text(rows[1].next!.date), 'Thursday 7 January'); // blue moves on to the next blue week
});

test('saved bin days keep each bin on its own day, and bad offsets are dropped', () => {
  const good = { ...makeSetup(4, 'black', d(2026, 12, 23), true), dayOffsets: { food: -1 } };
  assert.deepEqual(parseSetup(JSON.parse(JSON.stringify(good))), good);
  const bad = parseSetup({ ...good, dayOffsets: { food: 9, blue: 1.5, black: 'x', green: 2 } });
  assert.deepEqual(bad?.dayOffsets, { green: 2 });
});

test('the Each bin wording is the approved wording', () => {
  assert.equal(BIN_DAYS_TEXT.eachBinTitle, 'Each bin');
  assert.equal(BIN_DAYS_TEXT.greenUnknown, 'paste the council dates to see it');
});
