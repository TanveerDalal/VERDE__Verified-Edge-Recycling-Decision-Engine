// The phone side of "Use my location". expo-location is a native module, so it is only there in a build that includes it.
// Everything here works without it: the button simply does not show, and the map keeps working by tapping.
// Nothing is sent anywhere. The position is used on the phone to find the nearest bins.

import type { LatLon } from '../logic/geo';
import type { PermissionState } from '../logic/locationFlow';

const WAIT_MS = 15000;

type Perm = { status?: string; canAskAgain?: boolean };
interface LocationModule {
  getForegroundPermissionsAsync: () => Promise<Perm>;
  requestForegroundPermissionsAsync: () => Promise<Perm>;
  getCurrentPositionAsync: (o: { accuracy: number }) => Promise<{ coords: { latitude: number; longitude: number } }>;
  Accuracy: { Balanced: number };
}

let cached: LocationModule | null | undefined;

function load(): LocationModule | null {
  if (cached !== undefined) return cached;
  try {
    // In a try on purpose: in a build without the native module this throws, and we carry on without it.
    const m = require('expo-location') as LocationModule;
    cached = m && typeof m.requestForegroundPermissionsAsync === 'function' ? m : null;
  } catch {
    cached = null;
  }
  return cached;
}

export function locationAvailable(): boolean {
  return load() !== null;
}

function toState(p: Perm): PermissionState {
  if (p.status === 'granted') return 'granted';
  if (p.status === 'undetermined') return 'undetermined';
  return p.canAskAgain === false ? 'blocked' : 'denied';
}

export async function permissionNow(): Promise<PermissionState> {
  const m = load();
  if (!m) return 'blocked';
  try {
    return toState(await m.getForegroundPermissionsAsync());
  } catch {
    return 'blocked';
  }
}

/** Shows the phone's own permission box. */
export async function askPermission(): Promise<PermissionState> {
  const m = load();
  if (!m) return 'blocked';
  try {
    return toState(await m.requestForegroundPermissionsAsync());
  } catch {
    return 'blocked';
  }
}

/** Where the phone says you are, or null if it can't tell within about 15 seconds. */
export async function currentPosition(): Promise<LatLon | null> {
  const m = load();
  if (!m) return null;
  try {
    const here = await Promise.race([
      m.getCurrentPositionAsync({ accuracy: m.Accuracy.Balanced }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), WAIT_MS)),
    ]);
    return here ? { lat: here.coords.latitude, lon: here.coords.longitude } : null;
  } catch {
    return null;
  }
}
