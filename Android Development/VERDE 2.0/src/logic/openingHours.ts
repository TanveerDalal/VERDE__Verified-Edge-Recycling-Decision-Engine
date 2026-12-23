// Reads the simple kind of OpenStreetMap opening hours ("24/7", "Mo-Su 09:00-16:00", "Mo-Fr 08:00-18:00; Sa 09:00-13:00")
// and says whether a place is open now. Anything it does not fully understand comes back as "unknown", so the app
// shows the hours as written and never claims "open" or "closed" on a guess. Uses the phone's clock (UK time for our users).

export type OpenState = 'open' | 'closed' | 'unknown';

export interface OpenStatus {
  state: OpenState;
  /** "Open now, closes 4 pm", "Closed, opens 9 am", "Open 24 hours". Empty when the state is unknown. */
  text: string;
}

const UNKNOWN: OpenStatus = { state: 'unknown', text: '' };
const DAY_CODES = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

type Interval = [number, number]; // minutes from midnight; the end may run past 1440 (into the next day)

/** Days a day-selector covers, as 0 (Monday) .. 6 (Sunday), or null if we do not understand it. */
function parseDays(spec: string): number[] | null {
  const days = new Set<number>();
  let coversAll = false;
  for (const part of spec.split(',')) {
    const p = part.trim();
    if (p === 'PH') continue; // public holidays: only safe to ignore if the other days already cover the whole week
    const range = /^([A-Z][a-z])(?:-([A-Z][a-z]))?$/.exec(p);
    if (!range) return null;
    const from = DAY_CODES.indexOf(range[1]);
    const to = range[2] ? DAY_CODES.indexOf(range[2]) : from;
    if (from < 0 || to < 0) return null;
    for (let d = from; ; d = (d + 1) % 7) {
      days.add(d);
      if (d === to) break;
    }
  }
  if (days.size === 7) coversAll = true;
  if (spec.split(',').some((p) => p.trim() === 'PH') && !coversAll) return null;
  return days.size > 0 ? [...days] : null;
}

function parseTime(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || (h === 24 && min !== 0)) return null;
  return h * 60 + min;
}

function parseTimes(spec: string): Interval[] | 'off' | null {
  if (spec.trim() === 'off' || spec.trim() === 'closed') return 'off';
  const out: Interval[] = [];
  for (const part of spec.split(',')) {
    const m = /^\s*(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\s*$/.exec(part);
    if (!m) return null;
    const a = parseTime(m[1]);
    const b = parseTime(m[2]);
    if (a === null || b === null) return null;
    if (a === b) out.push([0, 1440]); // 00:00-00:00 means all day
    else out.push([a, b > a ? b : b + 1440]); // 22:00-02:00 runs past midnight
  }
  return out;
}

/** Opening intervals for each weekday (0 = Monday), or null if the hours are not in a form we understand. */
export function parseHours(hours: string): Interval[][] | null {
  const text = hours.trim();
  const week: Interval[][] = [[], [], [], [], [], [], []];
  if (text === '24/7') {
    for (let d = 0; d < 7; d++) week[d] = [[0, 1440]];
    return week;
  }
  const spill: Interval[][] = [[], [], [], [], [], [], []];
  for (const rule of text.split(';')) {
    const r = rule.trim();
    if (!r) continue;
    const m = /^((?:[A-Z][a-z](?:-[A-Z][a-z])?|PH)(?:\s*,\s*(?:[A-Z][a-z](?:-[A-Z][a-z])?|PH))*)?\s*(.*)$/.exec(r);
    if (!m) return null;
    const days = m[1] ? parseDays(m[1]) : [0, 1, 2, 3, 4, 5, 6];
    if (!days) return null;
    const times = parseTimes(m[2]);
    if (times === null) return null;
    for (const d of days) {
      if (times === 'off') {
        week[d] = [];
        continue;
      }
      week[d] = times.map((t) => [t[0], Math.min(t[1], 1440)] as Interval);
      for (const t of times) if (t[1] > 1440) spill[(d + 1) % 7].push([0, t[1] - 1440]);
    }
  }
  for (let d = 0; d < 7; d++) week[d] = week[d].concat(spill[d]);
  return week;
}

/** "9 am", "4:30 pm", "midday", "midnight". */
export function clockText(minutes: number): string {
  const m = minutes % 1440;
  if (m === 0) return 'midnight';
  if (m === 720) return 'midday';
  const h = Math.floor(m / 60);
  const min = m % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${min ? `:${String(min).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}

export function openStatus(hours: string | undefined, now: Date): OpenStatus {
  if (!hours) return UNKNOWN;
  const week = parseHours(hours);
  if (!week) return UNKNOWN;
  if (week.every((day) => day.length === 1 && day[0][0] === 0 && day[0][1] === 1440)) {
    return { state: 'open', text: 'Open 24 hours' };
  }

  const today = (now.getDay() + 6) % 7; // JavaScript: 0 = Sunday. Ours: 0 = Monday.
  const minute = now.getHours() * 60 + now.getMinutes();

  for (const [from, to] of week[today]) {
    if (minute >= from && minute < to) {
      // If it runs on to the end of the day and tomorrow starts at midnight, it really closes later: look ahead.
      let end = to;
      let day = today;
      while (end === 1440) {
        day = (day + 1) % 7;
        const next = week[day].find((i) => i[0] === 0);
        if (!next || day === today) break;
        end = next[1];
        if (end !== 1440) break;
      }
      return { state: 'open', text: end === 1440 ? 'Open now' : `Open now, closes ${clockText(end)}` };
    }
  }

  for (let ahead = 0; ahead < 7; ahead++) {
    const day = (today + ahead) % 7;
    const starts = week[day]
      .map((i) => i[0])
      .filter((s) => ahead > 0 || s > minute)
      .sort((a, b) => a - b);
    if (starts.length > 0) {
      const when = ahead === 0 ? '' : ahead === 1 ? 'tomorrow ' : `${DAY_NAMES[day]} `;
      return { state: 'closed', text: `Closed, opens ${when}${clockText(starts[0])}` };
    }
  }
  return { state: 'closed', text: 'Closed' };
}
