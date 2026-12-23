// One colour per kind of bin, taken from the app's bin colours so the map matches the rest of the app.

import type { BinKind, Chip, MapBin } from '../logic/mapData';
import { binColour, type Palette } from '../theme/colors';

export function pinColour(bin: MapBin, chip: Chip, palette: Palette): string {
  const kind: BinKind | null =
    chip === 'glass' || chip === 'textiles' || chip === 'batteries'
      ? chip
      : bin.kinds.includes('batteries')
        ? 'batteries'
        : bin.kinds.includes('glass')
          ? 'glass'
          : bin.kinds.includes('textiles')
            ? 'textiles'
            : bin.kinds.includes('other')
              ? 'other'
              : null;
  switch (kind) {
    case 'glass':
      return binColour('glass', palette);
    case 'textiles':
      return binColour('textile', palette);
    case 'batteries':
      return binColour('special', palette);
    case 'other':
      return binColour('recycling', palette);
    default:
      return binColour('general', palette); // does not say what it takes
  }
}
