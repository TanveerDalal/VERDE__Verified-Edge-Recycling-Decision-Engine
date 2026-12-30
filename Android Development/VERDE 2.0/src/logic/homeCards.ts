// The words and numbers on Home's map card and its two stat tiles. Everything here comes from real data: the Map's
// last spot and the scan history. Pure, so the tests can check the wording.

import { distanceMetres, type LatLon, walkText } from './geo';
import type { MapBin } from './mapData';
import { binTitle } from './mapText';
import type { ScanRecord, Stats } from './history';

export interface MapCardText {
  heading: string;
  line: string;
  detail?: string;
  button: string;
}

/** `nearest` is the closest recycling point and the walking distance to it, when the Map knows where you are. */
export function mapCardText(nearest: { bin: MapBin; metres: number } | null): MapCardText {
  if (!nearest) {
    return {
      heading: 'Recycling points near you',
      line: 'Tell the map where you are to see the nearest one.',
      button: 'Find nearest',
    };
  }
  return { heading: 'Nearest recycling point', line: binTitle(nearest.bin), detail: walkText(nearest.metres), button: 'Go' };
}

/** The pins on the little map: the ones closest to the middle, so a busy city doesn't turn into a wall of dots. */
export function pinsForCard(bins: MapBin[], centre: LatLon, limit: number): MapBin[] {
  return bins
    .map((b) => ({ b, d: distanceMetres(centre.lat, centre.lon, b.lat, b.lon) }))
    .sort((x, y) => x.d - y.d)
    .slice(0, limit)
    .map((x) => x.b);
}

export interface Tile {
  big: string;
  unit: string;
  small: string;
}

export function scansTile(stats: Pick<Stats, 'total' | 'thisMonth'>): Tile {
  const n = stats.thisMonth;
  return {
    big: String(n),
    unit: n === 1 ? 'scan this month' : 'scans this month',
    small: stats.total === 0 ? 'Scan an item to start' : 'Tap to see them',
  };
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function streakTile(scans: Pick<ScanRecord, 'at'>[], stats: Pick<Stats, 'total' | 'streak'>, nowMs: number): Tile {
  const now = new Date(nowMs);
  const today = scans.some((s) => sameDay(new Date(s.at), now));
  const n = stats.streak;
  if (n === 0) {
    return { big: '0', unit: 'day streak', small: stats.total === 0 ? 'Scan an item to start your streak' : 'Scan today to start a new streak' };
  }
  return { big: String(n), unit: 'day streak', small: today ? 'You scanned today' : 'Scan today to keep it going' };
}
