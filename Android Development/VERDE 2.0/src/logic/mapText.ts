// The words on the Map tab's cards. Kept here, apart from the screen, so the wording is tested and can't drift.

import { openStatus } from './openingHours';
import type { BinKind, MapBin } from './mapData';

const KIND_WORDS: Record<BinKind, string> = {
  glass: 'glass',
  textiles: 'textiles',
  batteries: 'batteries',
  other: 'other recycling',
};

export const CREDIT = '© OpenStreetMap contributors';
export const BATTERY_NOTE = 'Batteries never go in a household bin. Check this one is open to the public.';
export const SET_SPOT_HINT = 'Tap the map to show where you are.';

export function binTitle(bin: MapBin): string {
  return bin.name ? bin.name : bin.centre ? 'Recycling centre' : 'Recycling point';
}

/** "Glass, textiles", or an honest "What it takes isn't recorded." */
export function takesText(bin: MapBin): string {
  if (bin.kinds.length === 0) return "What it takes isn't recorded.";
  const words = bin.kinds.map((k) => KIND_WORDS[k]);
  const text = words.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function sourceText(bin: MapBin): string {
  return bin.year ? `From OpenStreetMap · last updated ${bin.year}` : 'From OpenStreetMap';
}

/** Only said when OpenStreetMap says the point is not open to everyone. */
export function accessText(bin: MapBin): string | undefined {
  switch (bin.access) {
    case 'customers':
      return 'Customers only';
    case 'private':
      return 'Private, not open to the public';
    case 'permit':
      return 'Permit holders only';
    case 'no':
      return 'Not open to the public';
    default:
      return undefined;
  }
}

export function batteryNote(bin: MapBin): string | undefined {
  return bin.kinds.includes('batteries') ? BATTERY_NOTE : undefined;
}

/** "Open now, closes 4 pm" when we understand the hours; the hours as written when we don't; nothing when there are none. */
export function hoursText(bin: MapBin, now: Date): string | undefined {
  if (!bin.hours) return undefined;
  const status = openStatus(bin.hours, now);
  return status.state === 'unknown' ? `Hours: ${bin.hours}` : status.text;
}

/** Opens OpenStreetMap at the bin, where anyone can add a note about a missing or wrong bin. */
export function reportUrl(bin: MapBin): string {
  return `https://www.openstreetmap.org/?mlat=${bin.lat}&mlon=${bin.lon}#map=19/${bin.lat}/${bin.lon}`;
}
