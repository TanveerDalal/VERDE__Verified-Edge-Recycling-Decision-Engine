// Saves and loads the last spot set on the Map tab (AsyncStorage). Stays on this phone.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { LatLon } from '../logic/geo';
import { parseLastSpot } from '../logic/lastSpot';

const KEY = 'verde.lastSpot.v1';

export function saveLastSpot(p: LatLon): void {
  AsyncStorage.setItem(KEY, JSON.stringify({ lat: p.lat, lon: p.lon })).catch(() => {});
}

export async function loadLastSpot(box?: readonly number[]): Promise<LatLon | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? parseLastSpot(JSON.parse(raw), box) : null;
  } catch {
    return null;
  }
}
