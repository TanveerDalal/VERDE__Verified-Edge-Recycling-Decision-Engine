// "Use my location" on the Map tab: what to do at each step, and what to say. No phone code in here, so it can be tested.
// Your location stays on the phone: it is used to work out the nearest bins and the walk, and is never sent anywhere.
// Tapping the map to say where you are always stays available.

import type { LatLon } from './geo';

/** What the phone says about location permission. 'denied' can still be asked again; 'blocked' only from phone settings. */
export type PermissionState = 'granted' | 'undetermined' | 'denied' | 'blocked';

export const LOCATION_TEXT = {
  explainTitle: 'Find recycling points near you',
  explainBody:
    'Verde uses your location to work out which bins are closest and how far you’d walk. Your location stays on this phone. It is never sent anywhere.',
  explainYes: 'Use my location',
  explainNo: 'Not now, I’ll tap the map',
  button: 'Use my location',
  declined: 'No problem. Tap the map to show where you are.',
  blocked: 'Location is off for Verde. You can turn it on in your phone’s settings, or tap the map instead.',
  unavailable: 'Can’t find you right now. Tap the map to show where you are.',
  outside: 'You’re outside the Cambridge area this map covers. Tap the map to pick a spot instead.',
} as const;

export type FirstStep = 'locate' | 'explain' | 'blocked';

/** What happens when the person taps "Use my location". */
export function firstStep(permission: PermissionState): FirstStep {
  if (permission === 'granted') return 'locate';
  if (permission === 'blocked') return 'blocked';
  return 'explain'; // undetermined, or said no once before: explain again, then ask
}

export type AfterAsk = 'locate' | 'declined' | 'blocked';

/** What happens after the phone's own permission box. */
export function afterAsk(permission: PermissionState): AfterAsk {
  if (permission === 'granted') return 'locate';
  if (permission === 'blocked') return 'blocked';
  return 'declined';
}

export type Box = readonly number[]; // south, west, north, east

export function insideBox(p: LatLon, box: Box): boolean {
  const [south, west, north, east] = box;
  return p.lat >= south && p.lat <= north && p.lon >= west && p.lon <= east;
}

export type Located = { kind: 'ok'; at: LatLon } | { kind: 'unavailable' } | { kind: 'outside' };

/** What to do with the phone's answer. A missing or nonsense position counts as "can't find you". */
export function judgePosition(p: LatLon | null, box: Box): Located {
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return { kind: 'unavailable' };
  return insideBox(p, box) ? { kind: 'ok', at: p } : { kind: 'outside' };
}
