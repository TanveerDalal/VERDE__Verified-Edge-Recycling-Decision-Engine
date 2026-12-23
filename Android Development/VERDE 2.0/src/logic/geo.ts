// Distances, walking time and map-tile maths for the Map tab. Nothing here touches the phone or the network.

export interface LatLon {
  lat: number;
  lon: number;
}

const EARTH_RADIUS_METRES = 6371000;

/** Straight-line distance between two points on the ground (haversine), in metres. */
export function distanceMetres(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const p1 = (aLat * Math.PI) / 180;
  const p2 = (bLat * Math.PI) / 180;
  const dp = p2 - p1;
  const dl = ((bLon - aLon) * Math.PI) / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_RADIUS_METRES * Math.asin(Math.sqrt(h));
}

/** Walking speed used everywhere: 5 km/h. */
export const WALK_METRES_PER_MINUTE = 5000 / 60;

/** Whole minutes to walk this far, never less than 1. */
export function walkingMinutes(metres: number): number {
  return Math.max(1, Math.round(metres / WALK_METRES_PER_MINUTE));
}

/** "350 m", "1.2 km". Short distances are rounded so we don't pretend to be exact. */
export function formatDistance(metres: number): string {
  if (metres < 1000) {
    const rounded = metres < 100 ? Math.round(metres / 5) * 5 : Math.round(metres / 10) * 10;
    return `${Math.max(rounded, 5)} m`;
  }
  const km = metres / 1000;
  return km < 10 ? `${(Math.round(km * 10) / 10).toFixed(1)} km` : `${Math.round(km)} km`;
}

/** "350 m · 4 min walk" */
export function walkText(metres: number): string {
  return `${formatDistance(metres)} · ${walkingMinutes(metres)} min walk`;
}

// Map tiles (OpenStreetMap's standard 256-pixel squares). World pixels run from the top-left of the whole world map.
export const TILE_SIZE = 256;

export function worldPixel(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * 2 ** zoom;
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((lon + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

export function fromWorldPixel(x: number, y: number, zoom: number): LatLon {
  const scale = TILE_SIZE * 2 ** zoom;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  return {
    lat: (180 / Math.PI) * Math.atan(Math.sinh(n)),
    lon: (x / scale) * 360 - 180,
  };
}
