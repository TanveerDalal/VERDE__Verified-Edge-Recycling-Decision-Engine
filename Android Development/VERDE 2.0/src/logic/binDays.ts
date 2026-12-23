// Bin days: the person says their collection weekday and which bins go out on their next collection day, once.
// The app works out the rest from the council's pattern: the black bin one week, the blue (and green) bins the next,
// the food caddy every week if they have it. Or they paste the "Your next ..." lines from the council's own page and
// the app reads the exact dates from those. People can skip or move single collections.
// It all happens on the phone. Holiday changes are not known here unless the person edits them in: the screen says
// so and links to the council. Dates are plain calendar days (year, month, day), so the clocks changing can never
// move a collection.

export type Weekday = 1 | 2 | 3 | 4 | 5; // Monday to Friday, as JavaScript counts them (Sunday is 0)
/** 'black' is a black-bin week, 'blueGreen' is a blue-bin week (the green bin may go out with it). */
export type BinSet = 'black' | 'blueGreen';
export type BinKind = 'black' | 'blue' | 'green' | 'food';

export interface CalendarDay {
  year: number;
  month: number; // 1 to 12
  day: number;
}

/** A change the person made to one collection. It is keyed by the day the pattern says it would be. */
export type Change = { date: CalendarDay; action: 'skip' } | { date: CalendarDay; action: 'move'; to: CalendarDay };

export interface BinDaysSetup {
  weekday: Weekday;
  /** What goes out on the first collection (the collection on the anchor day). */
  firstBin: BinSet;
  /** The calendar day of that first collection. */
  anchor: CalendarDay;
  /** Is there a food caddy collection every week? */
  foodWeekly: boolean;
  /** A day the council said the green bin goes out. Without one we do not show the green bin. */
  greenAnchor: CalendarDay | null;
  /**
   * Bins that go out on a different weekday from `weekday`, as days before (negative) or after (positive) it.
   * A bin that is not listed goes out on `weekday`.
   */
  dayOffsets: Partial<Record<BinKind, number>>;
  changes: Change[];
}

export interface Collection {
  /** The day the bins go out (after any move). */
  date: CalendarDay;
  bins: BinSet;
  kinds: BinKind[];
  /** 0 is today, 1 is tomorrow. */
  daysAway: number;
  skipped: boolean;
  changed: boolean;
  /** The day the pattern says, which is what a change is keyed by. */
  original: CalendarDay;
}

export const COUNCIL_URL = 'https://www.cambridge.gov.uk/check-when-your-bin-will-be-emptied';

export const BIN_DAYS_TEXT = {
  eachBinTitle: 'Each bin',
  greenUnknown: 'paste the council dates to see it',
  setupTitle: 'Set up your bin days',
  setupBody: 'Tell Verde your collection day and which bins go out next. It works out the rest. This stays on your phone.',
  questionDay: 'Which day are your bins collected?',
  questionBins: 'What goes out on your next collection day?',
  questionFood: 'Is your food caddy collected every week?',
  yes: 'Yes',
  no: 'No',
  showButton: 'Show my bin days',
  putOut: 'Put bins out by 6am on the day, or after 6pm the night before.',
  greenWinter:
    'In winter (usually December to February) the green bin goes out only every four weeks. Check the council page for your weeks.',
  holidays: 'Christmas and bank holiday changes aren’t included here. Check the council page for the exact dates.',
  councilButton: 'Check on the council page',
  changeButton: 'Change my bin day',
  later: 'After that',
  pasteButton: 'Paste from the council page',
  pasteTitle: 'Paste your council dates',
  pasteBody:
    'On the council page, select the lines that start “Your next …”, copy them, and paste them here. Verde reads the dates on your phone. Nothing is sent anywhere.',
  pasteRead: 'Read my dates',
  pasteDone: 'Done. Your bin days now follow the council’s dates.',
  pasteNothing: 'I couldn’t find any dates in that. Copy the lines that say “Your next blue bin …” and try again.',
  pasteMixedDays: 'Those dates don’t fit together, so I can’t use them. Copy the lines again and try once more.',
  editTitle: 'Change this collection',
  editSkip: 'Skip this collection',
  editMove: 'Move it to another day',
  editPutBack: 'Put it back as normal',
  changedByYou: 'Changed by you',
  skippedLabel: 'Skipped',
} as const;

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const WEEKDAYS: { id: Weekday; short: string }[] = [
  { id: 1, short: 'Mon' },
  { id: 2, short: 'Tue' },
  { id: 3, short: 'Wed' },
  { id: 4, short: 'Thu' },
  { id: 5, short: 'Fri' },
];

export const BIN_SET_LABEL: Record<BinSet, string> = {
  black: 'Black bin',
  blueGreen: 'Blue and green bins',
};

/** Days since 1 January 1970 for a calendar day. Counting whole days keeps summer time out of the sums. */
export function dayNumber(d: CalendarDay): number {
  return Math.round(Date.UTC(d.year, d.month - 1, d.day) / 86400000);
}

export function fromDayNumber(n: number): CalendarDay {
  const t = new Date(n * 86400000);
  return { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

export function weekdayOf(d: CalendarDay): number {
  return new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay();
}

/** Today as a calendar day on this phone's clock. */
export function calendarDay(now: Date): CalendarDay {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

export function sameDay(a: CalendarDay, b: CalendarDay): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day;
}

/** The next time this weekday comes round, counting today if it is that day. */
export function nextWeekday(weekday: Weekday, from: CalendarDay): CalendarDay {
  const ahead = (weekday - weekdayOf(from) + 7) % 7;
  return fromDayNumber(dayNumber(from) + ahead);
}

export function makeSetup(weekday: Weekday, firstBin: BinSet, today: CalendarDay, foodWeekly = false): BinDaysSetup {
  return { weekday, firstBin, anchor: nextWeekday(weekday, today), foodWeekly, greenAnchor: null, dayOffsets: {}, changes: [] };
}

/**
 * The council says the green bin goes out once every four weeks from the Christmas period to the end of February
 * and fortnightly after that. The exact start changes each year; 19 December to 5 March is the 2023 range, so we use it
 * as "winter" and the screen says "usually".
 */
export function inGreenWinter(d: CalendarDay): boolean {
  return (d.month === 12 && d.day >= 19) || d.month === 1 || d.month === 2 || (d.month === 3 && d.day <= 5);
}

/** Does the green bin go out on this blue-bin day? Only when the council gave us a green date to count from. */
function greenOn(setup: BinDaysSetup, dayN: number): boolean {
  const g = setup.greenAnchor;
  if (!g) return false;
  const d = fromDayNumber(dayN);
  if (!inGreenWinter(d)) return true; // fortnightly: every blue-bin week
  if (!inGreenWinter(g)) return false; // we can't tell where in the four-week round a winter week falls
  const weeks = (dayN - dayNumber(g)) / 7;
  return Number.isInteger(weeks) && ((weeks % 4) + 4) % 4 === 0;
}

function changeFor(setup: BinDaysSetup, original: CalendarDay): Change | undefined {
  return setup.changes.find((c) => sameDay(c.date, original));
}

/** The next collections, starting today if today is a collection day. Skipped ones are listed too, so they can be put back. */
export function nextCollections(setup: BinDaysSetup, today: CalendarDay, count: number): Collection[] {
  const anchor = dayNumber(setup.anchor);
  const now = dayNumber(today);
  const startWeek = Math.ceil((now - anchor) / 7) - 2; // a couple of weeks back: a bin can go out a few days before the anchor day, or be moved
  const all: Collection[] = [];
  for (let i = 0; i < count + 8; i++) {
    const week = startWeek + i;
    const n = anchor + week * 7;
    const even = ((week % 2) + 2) % 2 === 0;
    const bins: BinSet = even ? setup.firstBin : setup.firstBin === 'black' ? 'blueGreen' : 'black';
    // Which bins go out this week, and on which day. Bins that share a day are listed together.
    const kindsThisWeek: BinKind[] = bins === 'black' ? ['black'] : ['blue'];
    const byDay = new Map<number, BinKind[]>();
    const add = (k: BinKind) => {
      const day = n + (setup.dayOffsets[k] ?? 0);
      byDay.set(day, [...(byDay.get(day) ?? []), k]);
    };
    for (const k of kindsThisWeek) add(k);
    if (bins === 'blueGreen' && greenOn(setup, n + (setup.dayOffsets.green ?? 0))) add('green');
    if (setup.foodWeekly) add('food');
    for (const [dayN, kinds] of byDay) {
      const original = fromDayNumber(dayN);
      const change = changeFor(setup, original);
      let date = original;
      let skipped = false;
      if (change?.action === 'skip') skipped = true;
      if (change?.action === 'move') date = change.to;
      const daysAway = dayNumber(date) - now;
      if (daysAway < 0) continue;
      all.push({ date, bins, kinds, daysAway, skipped, changed: !!change, original });
    }
  }
  all.sort((a, b) => dayNumber(a.date) - dayNumber(b.date));
  const out: Collection[] = [];
  let shown = 0;
  for (const c of all) {
    if (shown >= count) break;
    out.push(c);
    if (!c.skipped) shown++;
  }
  return out;
}

export interface EachBin {
  kind: BinKind;
  /** The next collection that includes this bin, or null if we can't tell (the green bin without a council date). */
  next: Collection | null;
}

/** One line per bin: when that bin goes out next. The green bin is only worked out when the council gave us a green date. */
export function eachBin(setup: BinDaysSetup, today: CalendarDay): EachBin[] {
  const list = nextCollections(setup, today, 12);
  const kinds: BinKind[] = ['black', 'blue', 'green'];
  if (setup.foodWeekly) kinds.push('food');
  return kinds.map((kind) => ({ kind, next: list.find((c) => !c.skipped && c.kinds.includes(kind)) ?? null }));
}

/** "Today", "Tomorrow", or "Thursday 8 January". */
export function whenText(c: Collection): string {
  if (c.daysAway === 0) return 'Today';
  if (c.daysAway === 1) return 'Tomorrow';
  return dateText(c.date);
}

export function dateText(d: CalendarDay): string {
  return `${DAY_NAMES[weekdayOf(d)]} ${d.day} ${MONTH_NAMES[d.month - 1]}`;
}

/** "Fri 25 Dec", for the chips when moving a collection. */
export function shortDateText(d: CalendarDay): string {
  return `${DAY_NAMES[weekdayOf(d)].slice(0, 3)} ${d.day} ${MONTH_NAMES[d.month - 1].slice(0, 3)}`;
}

export function kindLabel(k: BinKind): string {
  switch (k) {
    case 'black':
      return 'Black bin (general waste)';
    case 'blue':
      return 'Blue bin (recycling)';
    case 'green':
      return 'Green bin (garden)';
    case 'food':
      return 'Food caddy (food waste)';
  }
}

/** What goes out, in words, one bin per line. */
export function kindsLines(kinds: BinKind[]): string[] {
  return kinds.map(kindLabel);
}

export function binsText(kinds: BinKind[]): string {
  return kindsLines(kinds).join(', ');
}

// ---- changing single collections ----

function without(changes: Change[], original: CalendarDay): Change[] {
  return changes.filter((c) => !sameDay(c.date, original));
}

export function skipCollection(setup: BinDaysSetup, original: CalendarDay): BinDaysSetup {
  return { ...setup, changes: [...without(setup.changes, original), { date: original, action: 'skip' }] };
}

export function moveCollection(setup: BinDaysSetup, original: CalendarDay, to: CalendarDay): BinDaysSetup {
  if (sameDay(original, to)) return putBack(setup, original);
  return { ...setup, changes: [...without(setup.changes, original), { date: original, action: 'move', to }] };
}

export function putBack(setup: BinDaysSetup, original: CalendarDay): BinDaysSetup {
  return { ...setup, changes: without(setup.changes, original) };
}

/** Seven days to move a collection to: from three days before to four days after, not the day itself, none in the past. */
export function moveOptions(original: CalendarDay, today: CalendarDay): CalendarDay[] {
  const o = dayNumber(original);
  const t = dayNumber(today);
  const out: CalendarDay[] = [];
  for (let off = -3; off <= 4; off++) {
    if (off === 0 || o + off < t) continue;
    out.push(fromDayNumber(o + off));
  }
  return out;
}

// ---- pasting the council's text ----

export type PasteResult =
  | { kind: 'ok'; setup: BinDaysSetup; found: BinKind[]; missing: BinKind[] }
  | { kind: 'none' }
  | { kind: 'mixedDays' };

const MONTH_INDEX: Record<string, number> = Object.fromEntries(MONTH_NAMES.map((m, i) => [m.toLowerCase(), i + 1]));

const LINE = new RegExp(
  'your next (food caddy|blue bin|black bin|green bin)[^.]{0,60}?collection is on\\s+' +
    '(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+' +
    '(january|february|march|april|may|june|july|august|september|october|november|december)\\s+(\\d{4})',
  'gi',
);

const KIND_OF: Record<string, BinKind> = {
  'food caddy': 'food',
  'blue bin': 'blue',
  'black bin': 'black',
  'green bin': 'green',
};

/**
 * Reads the council page's "Your next blue bin (recycling) collection is on Thursday 24 December 2026" lines.
 * From the next blue and black dates we get the weekday and which bins go first. The green date and the food caddy line
 * are used if they are there.
 */
export function parseCouncilText(text: string): PasteResult {
  const flat = text.replace(/\s+/g, ' ');
  const dates: Partial<Record<BinKind, CalendarDay>> = {};
  for (const m of flat.matchAll(LINE)) {
    const kind = KIND_OF[m[1].toLowerCase()];
    const date = { year: Number(m[4]), month: MONTH_INDEX[m[3].toLowerCase()], day: Number(m[2]) };
    const back = fromDayNumber(dayNumber(date));
    if (back.year !== date.year || back.month !== date.month || back.day !== date.day) continue; // not a real day
    if (!dates[kind]) dates[kind] = date; // the first line for each bin is its next collection
  }
  const found = (Object.keys(dates) as BinKind[]).sort();
  const blue = dates.blue;
  const black = dates.black;
  if (!blue && !black) return { kind: 'none' };

  const first = blue && black ? (dayNumber(blue) <= dayNumber(black) ? 'blue' : 'black') : blue ? 'blue' : 'black';
  const anchor = (first === 'blue' ? blue : black) as CalendarDay;
  const weekday = weekdayOf(anchor);
  if (weekday < 1 || weekday > 5) return { kind: 'none' };

  // Each bin may go out on its own weekday. The council collects Monday to Friday only.
  const dayOffsets: Partial<Record<BinKind, number>> = {};
  for (const k of Object.keys(dates) as BinKind[]) {
    const date = dates[k] as CalendarDay;
    const wd = weekdayOf(date);
    if (wd < 1 || wd > 5) return { kind: 'none' };
    if (wd !== weekday) dayOffsets[k] = wd - weekday;
  }
  // Blue and black go out on alternate weeks. If both fall in the same week the dates can't be used.
  if (blue && black) {
    const other = first === 'blue' ? black : blue;
    const otherKind: BinKind = first === 'blue' ? 'black' : 'blue';
    const weeks = (dayNumber(other) - (dayOffsets[otherKind] ?? 0) - dayNumber(anchor)) / 7;
    if (Math.abs(weeks % 2) !== 1) return { kind: 'mixedDays' };
  }

  const setup: BinDaysSetup = {
    weekday: weekday as Weekday,
    firstBin: first === 'blue' ? 'blueGreen' : 'black',
    anchor,
    foodWeekly: !!dates.food,
    greenAnchor: dates.green ?? null,
    dayOffsets,
    changes: [],
  };
  const missing = (['blue', 'black', 'green'] as BinKind[]).filter((k) => !dates[k]);
  return { kind: 'ok', setup, found, missing };
}

/** "I found the blue bin and black bin dates, but not the green bin. I’ll use what I found." or null if nothing is missing. */
export function partialText(found: BinKind[], missing: BinKind[]): string | null {
  if (missing.length === 0) return null;
  const name = (k: BinKind) => (k === 'food' ? 'food caddy' : `${k} bin`);
  const got = (['blue', 'black', 'green', 'food'] as BinKind[]).filter((k) => found.includes(k)).map(name);
  const joined = got.length <= 1 ? got.join('') : `${got.slice(0, -1).join(', ')} and ${got[got.length - 1]}`;
  return `I found the ${joined} dates, but not the ${missing.map(name).join(' or ')}. I’ll use what I found.`;
}

// ---- reading back what was saved ----

function parseDay(raw: unknown): CalendarDay | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  if (typeof a.year !== 'number' || typeof a.month !== 'number' || typeof a.day !== 'number') return null;
  if (!Number.isInteger(a.year) || !Number.isInteger(a.month) || !Number.isInteger(a.day)) return null;
  if (a.month < 1 || a.month > 12 || a.day < 1 || a.day > 31 || a.year < 2000 || a.year > 2200) return null;
  const d = { year: a.year, month: a.month, day: a.day };
  const back = fromDayNumber(dayNumber(d));
  return back.year === d.year && back.month === d.month && back.day === d.day ? d : null;
}

/** Checks what was read back from storage. Anything odd means "not set up yet". Older saves without the newer parts still load. */
export function parseSetup(raw: unknown): BinDaysSetup | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const weekday = r.weekday;
  const firstBin = r.firstBin;
  if (typeof weekday !== 'number' || ![1, 2, 3, 4, 5].includes(weekday)) return null;
  if (firstBin !== 'black' && firstBin !== 'blueGreen') return null;
  const anchor = parseDay(r.anchor);
  if (!anchor || weekdayOf(anchor) !== weekday) return null; // the anchor must fall on the chosen weekday
  const greenAnchor = r.greenAnchor === undefined || r.greenAnchor === null ? null : parseDay(r.greenAnchor);
  if (r.greenAnchor !== undefined && r.greenAnchor !== null && !greenAnchor) return null;
  const dayOffsets: Partial<Record<BinKind, number>> = {};
  if (r.dayOffsets && typeof r.dayOffsets === 'object') {
    for (const k of ['black', 'blue', 'green', 'food'] as BinKind[]) {
      const v = (r.dayOffsets as Record<string, unknown>)[k];
      if (typeof v === 'number' && Number.isInteger(v) && v >= -4 && v <= 4 && v !== 0) dayOffsets[k] = v;
    }
  }
  const changes: Change[] = [];
  if (Array.isArray(r.changes)) {
    for (const c of r.changes) {
      const date = parseDay((c as { date?: unknown })?.date);
      const action = (c as { action?: unknown })?.action;
      if (!date) continue;
      if (action === 'skip') changes.push({ date, action });
      else if (action === 'move') {
        const to = parseDay((c as { to?: unknown }).to);
        if (to) changes.push({ date, action, to });
      }
    }
  }
  return { weekday: weekday as Weekday, firstBin, anchor, foodWeekly: r.foodWeekly === true, greenAnchor, dayOffsets, changes };
}
