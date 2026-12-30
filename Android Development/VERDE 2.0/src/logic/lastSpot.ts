// The last spot the person told the Map they were at, kept so Home can show the nearest recycling point.
// Pure parsing here; the saving is in map/lastSpot.ts.

import type { LatLon } from './geo';
import { insideBox } from './locationFlow';

/** A saved spot is only used if it looks right and, when the map's box is known, sits inside the Cambridge map area. */
export function parseLastSpot(raw: unknown, box?: readonly number[]): LatLon | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const { lat, lon } = o;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const p = { lat, lon };
  return !box || insideBox(p, box) ? p : null;
}
