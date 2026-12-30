// The Map's Filter (top right of the map): which kind of point to show, and whether to hide the ones that are not open
// to everyone. The choices and their wording live here so a test can check them. Only filters the data can really answer
// are offered: "open now" is left out because only a handful of points have opening hours in OpenStreetMap.

import { binMatchesChip, type Chip, type MapBin } from './mapData';

export interface FilterChoice {
  id: Chip;
  label: string;
  /** Short name for the button in the map's corner. */
  short: string;
}

export const FILTERS: FilterChoice[] = [
  { id: 'recycling', label: 'All recycling points', short: 'All' },
  { id: 'glass', label: 'Glass', short: 'Glass' },
  { id: 'textiles', label: 'Textiles', short: 'Textiles' },
  { id: 'batteries', label: 'Batteries', short: 'Batteries' },
  { id: 'other', label: 'Other recycling', short: 'Other recycling' },
  { id: 'centres', label: 'Household recycling centres', short: 'Recycling centres' },
];

export const FILTER_TEXT = {
  button: 'Filter',
  title: 'What to show',
  publicOnly: 'Open to everyone only',
  publicOnlyHint: 'Hides private, customers-only and permit-only points.',
  done: 'Done',
  reset: 'Reset',
} as const;

/** OpenStreetMap only records an access tag when a point is not open to everyone. */
export function isOpenToEveryone(bin: MapBin): boolean {
  return !bin.access;
}

export function matchesFilter(bin: MapBin, chip: Chip, publicOnly: boolean): boolean {
  return binMatchesChip(bin, chip) && (!publicOnly || isOpenToEveryone(bin));
}

/** How many points each choice would show, with the "open to everyone" switch as it is now. */
export function filterCounts(bins: MapBin[], publicOnly: boolean): Record<Chip, number> {
  const counts = {} as Record<Chip, number>;
  for (const f of FILTERS) counts[f.id] = bins.filter((b) => matchesFilter(b, f.id, publicOnly)).length;
  return counts;
}

export function isFiltered(chip: Chip, publicOnly: boolean): boolean {
  return chip !== 'recycling' || publicOnly;
}

/** The text on the corner button: "Filter" until something is chosen, then "Filter: Textiles". */
export function buttonText(chip: Chip, publicOnly: boolean): string {
  if (!isFiltered(chip, publicOnly)) return FILTER_TEXT.button;
  const short = FILTERS.find((f) => f.id === chip)?.short ?? 'All';
  if (chip === 'recycling') return `${FILTER_TEXT.button}: Open to everyone`;
  return `${FILTER_TEXT.button}: ${short}${publicOnly ? ', public' : ''}`;
}
