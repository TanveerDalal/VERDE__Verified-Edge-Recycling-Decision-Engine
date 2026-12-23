// Loads the bundled Cambridge map data once, the first time the Map tab needs it.
// The file is made by tools/map/build_map_data.py and kept in src/data/cambridge-map.json.

import { type MapData, parseMapData, type RawMapData } from './mapData';

let cached: MapData | null = null;

export function getMapData(): MapData {
  if (!cached) {
    // require, not import: the file is large, so we only read it when the Map tab opens.
    const raw = require('../data/cambridge-map.json') as RawMapData;
    cached = parseMapData(raw);
  }
  return cached;
}
