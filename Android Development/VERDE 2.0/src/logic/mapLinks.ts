// Where the app offers the Map tab: the "Show on map" tile on a scan result, the green "Open map" chip in Ask Verde,
// and the little map card under a reply. The app decides this from the kind of item, never from what Llama says,
// so the small model cannot forget a card or invent one.
//
// Only things that go somewhere outside the house get a map option: glass banks, textile banks and battery drop-offs.
// Food, garden and general waste have their bin at home. Paper, plastic and metal go in the mixed recycling bin at home.

import { findItem } from './knowledge';
import type { Chip } from './mapData';
import type { BinId, WasteClassId } from './waste';

export interface MapOption {
  /** The Map tab chip to switch on. */
  chip: Chip;
  /** What the tile or card calls what it finds. */
  title: string;
  /** The bin colour to draw it in (same colours as the rest of the app). */
  bin: BinId;
}

const GLASS: MapOption = { chip: 'glass', title: 'Nearest glass banks', bin: 'glass' };
const TEXTILES: MapOption = { chip: 'textiles', title: 'Nearest textile banks', bin: 'textile' };
const BATTERIES: MapOption = { chip: 'batteries', title: 'Nearest battery drop-offs', bin: 'special' };

/** The eight camera classes. */
const BY_CLASS: Partial<Record<WasteClassId, MapOption>> = {
  glass: GLASS,
  textile: TEXTILES,
  special: BATTERIES,
};

/** The checked items in knowledge.json. Many items share the "special" bin (paint, medicines, bulbs...), so we go by item. */
const BY_ITEM: Record<string, MapOption> = {
  glass_container: GLASS,
  textiles: TEXTILES,
  batteries: BATTERIES,
};

export function mapOptionForClass(id: WasteClassId): MapOption | null {
  return BY_CLASS[id] ?? null;
}

export function mapOptionForItem(itemId: string): MapOption | null {
  return BY_ITEM[itemId] ?? null;
}

/** The map card for a question in Ask Verde, or null when the question is not about one of those items. */
export function mapOptionForQuestion(question: string): MapOption | null {
  const item = findItem(question);
  return item ? mapOptionForItem(item.id) : null;
}

/** The green chip in Ask Verde: opens the Map tab with every bin type on. */
export const OPEN_MAP_LABEL = 'Open map';
export const OPEN_MAP_CHIP: Chip = 'recycling';

/** What the tile says under its title on the scan result. */
export const SHOW_ON_MAP_LABEL = 'Show on map';

export function mapCardLabel(option: MapOption): string {
  return `${option.title}. Opens the map.`;
}

/**
 * For things that have no map option, a line telling the person they need no trip: the bin is at home.
 * Mixed recycling, food or garden, and general waste. Everything else (special collection, glass, textiles) has no home bin.
 */
const HOME_NOTE: Partial<Record<BinId, string>> = {
  recycling: 'No trip needed. This goes in your mixed recycling bin at home.',
  food: 'No trip needed. This goes in your food or garden bin at home.',
  general: 'No trip needed. This goes in your general waste bin at home.',
};

export function homeBinNote(bin: BinId): string | null {
  return HOME_NOTE[bin] ?? null;
}

/** The same line for a question in Ask Verde, from the checked item it is about. */
export function homeBinNoteForQuestion(question: string): string | null {
  const item = findItem(question);
  return item ? homeBinNote(item.bin) : null;
}
