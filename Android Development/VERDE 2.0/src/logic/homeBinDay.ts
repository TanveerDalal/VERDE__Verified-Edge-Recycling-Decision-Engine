// The Bin day card on Home: the real next collection from the Bin days tab's saved setup, in plain words.
// Pure, so the wording is tested. Holidays aren't known here, so around Christmas the card says so.

import type { BinId } from './waste';
import {
  type BinDaysSetup,
  type BinKind,
  type CalendarDay,
  nextCollections,
  whenText,
} from './binDays';

/** Where the Bin days tab keeps its setup (the same key as BinDaysScreen). */
export const BIN_DAYS_KEY = 'verde.bindays.v1';

export const HOLIDAY_NOTE = 'Christmas changes may apply. Check the council page.';

const NAMES: Record<BinKind, string> = { black: 'black bin', blue: 'blue bin', green: 'green bin', food: 'food caddy' };

/** "black bin", "black bin and food caddy", "blue bin, green bin and food caddy". */
export function binList(kinds: BinKind[]): string {
  const names = kinds.map((k) => NAMES[k]);
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Christmas and New Year collections often move, and this app can't see the council's changes. */
export function holidayNote(today: CalendarDay): string | null {
  const inWindow = (today.month === 12 && today.day >= 15) || (today.month === 1 && today.day <= 10);
  return inWindow ? HOLIDAY_NOTE : null;
}

/** The tile colour follows the first bin going out. The green bin and the food caddy both use the green food/garden colour. */
export function tileBin(kind: BinKind): BinId {
  return kind === 'black' ? 'general' : kind === 'blue' ? 'recycling' : 'food';
}

export interface BinDayCard {
  state: 'setup' | 'next';
  kicker: string;
  title: string;
  sub: string;
  note: string | null;
  /** The first bin going out, for the tile colour. */
  first: BinKind | null;
}

export function homeBinCard(setup: BinDaysSetup | null, today: CalendarDay): BinDayCard {
  const upcoming = setup ? nextCollections(setup, today, 3).filter((c) => !c.skipped) : [];
  const next = upcoming[0];
  if (!setup || !next) {
    return { state: 'setup', kicker: 'BIN DAYS', title: 'Set up your bin days', sub: 'Tell Verde your collection day.', note: null, first: null };
  }
  const after = upcoming[1];
  return {
    state: 'next',
    kicker: whenText(next).toUpperCase(),
    title: `${capital(binList(next.kinds))} ${next.kinds.length === 1 ? 'goes' : 'go'} out`,
    sub: after ? `After that: ${binList(after.kinds)}, ${whenText(after)}` : '',
    note: holidayNote(today),
    first: next.kinds[0] ?? null,
  };
}
