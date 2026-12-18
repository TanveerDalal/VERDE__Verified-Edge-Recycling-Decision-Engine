// The eight classes of the VERDE model and the UK bins they go in.

export type BinId = 'recycling' | 'glass' | 'food' | 'special' | 'textile' | 'general';

export interface Bin {
  id: BinId;
  label: string; // "Mixed recycling bin"  (Result screen)
  shortLabel: string; // "Mixed recycling"   (chips, history)
  isRecycling: boolean;
}

export const BINS: Record<BinId, Bin> = {
  recycling: { id: 'recycling', label: 'Mixed recycling bin', shortLabel: 'Mixed recycling', isRecycling: true },
  glass: { id: 'glass', label: 'Glass recycling', shortLabel: 'Glass recycling', isRecycling: true },
  food: { id: 'food', label: 'Food or garden bin', shortLabel: 'Food / garden', isRecycling: false },
  special: { id: 'special', label: 'Special collection point', shortLabel: 'Special collection', isRecycling: false },
  textile: { id: 'textile', label: 'Textile bank', shortLabel: 'Textile bank', isRecycling: false },
  general: { id: 'general', label: 'General waste', shortLabel: 'General waste', isRecycling: false },
};

export type WasteClassId =
  | 'paper_card'
  | 'plastic'
  | 'metal'
  | 'glass'
  | 'food_garden'
  | 'textile'
  | 'special'
  | 'general';

export interface WasteClass {
  id: WasteClassId;
  label: string;
  bin: Bin;
  advice: string;
  similar: WasteClassId; // the class it is most often confused with ("Not right? It's …")
}

export const CLASSES: Record<WasteClassId, WasteClass> = {
  paper_card: {
    id: 'paper_card',
    label: 'Paper or cardboard',
    bin: BINS.recycling,
    advice:
      'Remove tape and plastic parts and flatten boxes. Keep it clean and dry. Greasy or wet paper and card cannot be recycled.',
    similar: 'general',
  },
  plastic: {
    id: 'plastic',
    label: 'Plastic',
    bin: BINS.recycling,
    advice: 'Empty, rinse and put the lid back on. Soft plastic film and bags often need a supermarket drop-off point.',
    similar: 'metal',
  },
  metal: {
    id: 'metal',
    label: 'Metal',
    bin: BINS.recycling,
    advice: 'Empty and rinse cans and tins. Scrunch clean foil into a ball. Empty aerosols are usually accepted.',
    similar: 'plastic',
  },
  glass: {
    id: 'glass',
    label: 'Glass',
    bin: BINS.glass,
    advice: 'Rinse bottles and jars and take the lids off. No drinking glasses, Pyrex or window glass.',
    similar: 'plastic',
  },
  food_garden: {
    id: 'food_garden',
    label: 'Food or garden waste',
    bin: BINS.food,
    advice:
      'Scrape food into your food caddy, lined with a compostable bag, never plastic. Garden waste goes in the garden bin or compost. No soil, stones or plastic pots.',
    similar: 'general',
  },
  textile: {
    id: 'textile',
    label: 'Textile',
    bin: BINS.textile,
    advice: 'Not for household recycling. Donate wearable items, or take worn-out fabric to a textile bank.',
    similar: 'general',
  },
  special: {
    id: 'special',
    label: 'Batteries or electricals',
    bin: BINS.special,
    advice:
      'Never put batteries or electricals in any bin. Take batteries to a shop or council collection point, and electricals to a retailer take-back or your recycling centre.',
    similar: 'metal',
  },
  general: {
    id: 'general',
    label: 'General waste',
    bin: BINS.general,
    advice: 'This cannot be recycled at home. Bag it and put it in your general waste bin.',
    similar: 'plastic',
  },
};

/** Same order as the bin guide. */
export const CLASS_ORDER: WasteClassId[] = [
  'paper_card',
  'plastic',
  'metal',
  'glass',
  'food_garden',
  'textile',
  'special',
  'general',
];

/**
 * Turns the Pi's label into a class. The Pi sends its display name
 * ("Paper or cardboard", "Batteries or electricals"), so we match on keywords.
 * Anything unrecognised becomes general waste.
 */
export function classFromLabel(label: string | null | undefined): WasteClass {
  const t = (label ?? '').trim().toLowerCase();
  if (t.includes('batter') || t.includes('electric') || t.includes('special')) return CLASSES.special;
  if (t.includes('food') || t.includes('garden')) return CLASSES.food_garden;
  if (t.includes('paper') || t.includes('card')) return CLASSES.paper_card;
  if (t.includes('plastic')) return CLASSES.plastic;
  if (t.includes('glass')) return CLASSES.glass;
  if (t.includes('metal')) return CLASSES.metal;
  if (t.includes('textile') || t.includes('cloth') || t.includes('fabric')) return CLASSES.textile;
  return CLASSES.general;
}